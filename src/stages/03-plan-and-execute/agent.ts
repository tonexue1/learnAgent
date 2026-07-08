import { LLMClient } from "../../core/llm/client.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";
import { Planner } from "./planner.ts";
import { Executor, type StepResult } from "./executor.ts";

export interface PlanExecuteAgentOptions {
  client: LLMClient;
  tools: ToolRegistry;
  /** 每个步骤内部允许的最大工具调用轮数。 */
  maxStepsPerTask?: number;
}

/**
 * 阶段 03：Plan-and-Execute。
 *
 * 控制流与 FC/ReAct 有本质不同：
 *   1. Plan   —— 先一次性把目标拆成完整的有序步骤清单；
 *   2. Execute —— 按顺序逐个执行每个步骤（每步可用工具）；
 *   3. Synthesize —— 汇总所有步骤结果，产出最终答案。
 *
 * FC/ReAct 是"走一步看一步"的单循环；这里是"先谋后动"的两段式，
 * 计划与执行解耦，便于观察/调试，也为阶段 04 的 Replan 打基础。
 */
export class PlanExecuteAgent implements Agent {
  private readonly client: LLMClient;
  private readonly planner: Planner;
  private readonly executor: Executor;
  /** 跨轮记忆：仅保留历史问答摘要，作为下一轮规划的上下文。 */
  private history: { question: string; answer: string }[] = [];

  constructor(opts: PlanExecuteAgentOptions) {
    this.client = opts.client;
    this.planner = new Planner(opts.client, opts.tools);
    this.executor = new Executor(opts.client, opts.tools, opts.maxStepsPerTask);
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

    // 1) 规划
    logger.step(1, "规划 (Plan)");
    const plan = await this.planner.plan(question, context);
    plan.forEach((s, i) => logger.info(`  计划步骤 ${i + 1}: ${s}`));

    // 2) 逐步执行
    const results: StepResult[] = [];
    for (let i = 0; i < plan.length; i++) {
      const step = plan[i]!;
      logger.step(i + 2, `执行 (Execute) 步骤 ${i + 1}/${plan.length}`);
      logger.thought(step);
      const result = await this.executor.execute({
        goal: question,
        plan,
        index: i,
        step,
        previous: results,
      });
      logger.observation(result);
      results.push({ step, result });
    }

    // 3) 综合
    logger.step(plan.length + 2, "综合 (Synthesize)");
    const answer = await this.synthesize(question, plan, results);
    logger.final(answer);

    this.history.push({ question, answer });
    return answer;
  }

  private async synthesize(
    goal: string,
    plan: string[],
    results: StepResult[],
  ): Promise<string> {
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
