import { LLMClient } from "../../core/llm/client.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";
// 复用阶段 03 的规划器与单步执行器：Replan = Plan-and-Execute + 每步重规划。
import { Planner } from "../03-plan-and-execute/planner.ts";
import { Executor, type StepResult } from "../03-plan-and-execute/executor.ts";
import { Replanner } from "./replanner.ts";

export interface ReplanAgentOptions {
  client: LLMClient;
  tools: ToolRegistry;
  /** 每个步骤内部允许的最大工具调用轮数。 */
  maxStepsPerTask?: number;
  /** 整体最多执行多少步（含重规划新增的步骤），防止无限循环。 */
  maxIterations?: number;
}

/**
 * 阶段 04：Replan（动态重规划）。
 *
 * 相对阶段 03 的关键差异：计划不是一次定死的。
 *   1. Plan     —— 先给出初始计划；
 *   2. Execute  —— 执行当前步骤；
 *   3. Replan   —— 每步之后根据最新结果判断：继续 / 改写剩余计划 / 提前结束；
 *   4. Synthesize —— 汇总产出最终答案。
 *
 * 这解决了 Plan-and-Execute "计划可能过时" 的问题：执行中发现失败或新信息，
 * 可以即时调整后续步骤，更贴近真实 Agent 的鲁棒性需求。
 */
export class ReplanAgent implements Agent {
  private readonly client: LLMClient;
  private readonly planner: Planner;
  private readonly executor: Executor;
  private readonly replanner: Replanner;
  private readonly maxIterations: number;
  private history: { question: string; answer: string }[] = [];

  constructor(opts: ReplanAgentOptions) {
    this.client = opts.client;
    this.planner = new Planner(opts.client, opts.tools);
    this.executor = new Executor(opts.client, opts.tools, opts.maxStepsPerTask);
    this.replanner = new Replanner(opts.client);
    this.maxIterations = opts.maxIterations ?? 12;
  }

  reset(): void {
    this.history = [];
  }

  /** 一次性问答：重置记忆后处理，适合脚本入口 (run.ts)。 */
  async run(question: string): Promise<string> {
    this.reset();
    return this.send(question);
  }

  async send(question: string): Promise<string> {
    const context =
      this.history.length > 0
        ? this.history.map((h) => `Q: ${h.question}\nA: ${h.answer}`).join("\n---\n")
        : undefined;

    // 1) 初始规划
    logger.step(1, "初始规划 (Plan)");
    let remaining = await this.planner.plan(question, context);
    remaining.forEach((s, i) => logger.info(`  计划步骤 ${i + 1}: ${s}`));

    // 2) 执行 + 每步重规划
    const completed: StepResult[] = [];
    let stepNo = 2;
    let iter = 0;

    while (remaining.length > 0 && iter < this.maxIterations) {
      iter++;
      const step = remaining.shift()!;

      logger.step(stepNo++, `执行 (Execute) 步骤 ${iter}`);
      logger.thought(step);
      const result = await this.executor.execute({
        goal: question,
        plan: [...completed.map((c) => c.step), step, ...remaining],
        index: completed.length,
        step,
        previous: completed,
      });
      logger.observation(result);
      completed.push({ step, result });

      // 3) 重规划决策
      const decision = await this.replanner.decide({ goal: question, completed, remaining });
      if (decision.action === "finish") {
        logger.info(`  重规划：提前结束${decision.reason ? `（${decision.reason}）` : ""}`);
        break;
      }
      if (decision.action === "replan" && decision.remainingSteps) {
        logger.info(
          `  重规划：调整剩余计划${decision.reason ? `（${decision.reason}）` : ""}`,
        );
        remaining = decision.remainingSteps;
        remaining.forEach((s, i) => logger.info(`    新步骤 ${i + 1}: ${s}`));
      } else if (decision.reason) {
        logger.info(`  重规划：继续（${decision.reason}）`);
      }
    }

    if (iter >= this.maxIterations && remaining.length > 0) {
      logger.info(`  已达到最大迭代数 ${this.maxIterations}，进入综合。`);
    }

    // 4) 综合
    logger.step(stepNo, "综合 (Synthesize)");
    const answer = await this.synthesize(question, completed);
    logger.final(answer);

    this.history.push({ question, answer });
    return answer;
  }

  private async synthesize(goal: string, results: StepResult[]): Promise<string> {
    const stepsText = results
      .map((r, i) => `步骤${i + 1}：${r.step}\n结果：${r.result}`)
      .join("\n\n");

    const { message } = await this.client.chat({
      messages: [
        {
          role: "system",
          content:
            "你要根据总目标与各步骤的执行结果，给出面向用户的最终回答。简洁、准确、直接回应目标，不要复述执行过程。",
        },
        {
          role: "user",
          content: `总目标：${goal}\n\n各步骤执行结果：\n${stepsText}\n\n请给出最终回答。`,
        },
      ],
      temperature: 0,
    });

    return message.content?.trim() || "(未能生成最终回答)";
  }
}
