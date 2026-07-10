import { LLMClient } from "../../core/llm/client.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";
import { Actor } from "./actor.ts";
import { Reflector } from "./reflector.ts";

export interface ReflectionAgentOptions {
  client: LLMClient;
  tools: ToolRegistry;
  /** 最多反思-修订多少轮（不含初稿）。 */
  maxIterations?: number;
  /** 执行体内部单轮允许的最大工具调用轮数。 */
  maxStepsPerAttempt?: number;
}

const ACTOR_SYSTEM_PROMPT = [
  "你是一个认真负责的助手。针对用户目标给出尽可能正确、完整的答案。",
  "需要计算、查时间、执行命令或读写文件时，请调用合适的工具，不要凭空编造。",
  "当收到审稿意见时，请在你上一版答案的基础上，针对性地改进，而不是从零重写。",
  "输出面向用户的最终答案本身，简洁直接，不要复述你的修改过程。",
].join("\n");

/**
 * 阶段 05：Reflection（自我反思修正）。
 *
 * 控制流：
 *   1. Draft   —— 执行体先给出初稿（可用工具）；
 *   2. Reflect —— 批评器扮演审稿人，判定 pass / revise 并给出改进意见；
 *   3. Revise  —— 若 revise，执行体带着自己的记忆 + 审稿意见改出新版；
 *   回到 2，直到 pass 或达到迭代上限。
 *
 * 相对前几个模式的新增点：把"自我审视"显式拆成独立角色（Reflector）。
 * 生成者容易对自己的答案盲目自信，引入一个独立的批评视角，能显著提升
 * 复杂/易错任务上的质量。执行体（Actor）复用了阶段 01 的 Function Call 循环，
 * 只是把记忆保留下来以便逐版改进。
 */
export class ReflectionAgent implements Agent {
  private readonly actor: Actor;
  private readonly reflector: Reflector;
  private readonly maxIterations: number;

  constructor(opts: ReflectionAgentOptions) {
    this.actor = new Actor(
      opts.client,
      opts.tools,
      ACTOR_SYSTEM_PROMPT,
      opts.maxStepsPerAttempt,
    );
    this.reflector = new Reflector(opts.client);
    this.maxIterations = opts.maxIterations ?? 3;
  }

  reset(): void {
    this.actor.reset();
  }

  /** 一次性问答：重置记忆后处理，适合脚本入口 (run.ts)。 */
  async run(question: string): Promise<string> {
    this.reset();
    return this.send(question);
  }

  async send(question: string): Promise<string> {
    // 1) 初稿
    logger.step(1, "初稿 (Draft)");
    let answer = await this.actor.respond(question);
    logger.info(`初稿：${answer}`);

    let stepNo = 2;
    for (let iter = 1; iter <= this.maxIterations; iter++) {
      // 2) 反思
      logger.step(stepNo++, `反思 (Reflect) 第 ${iter} 轮`);
      const reflection = await this.reflector.critique(question, answer);
      const scoreText = reflection.score !== undefined ? `，评分 ${reflection.score}/10` : "";

      if (reflection.verdict === "pass") {
        logger.info(`审稿：通过${scoreText}`);
        break;
      }

      logger.info(`审稿：需修订${scoreText} —— ${reflection.feedback ?? "(未给出具体意见)"}`);

      // 3) 修订
      logger.step(stepNo++, `修订 (Revise) 第 ${iter} 轮`);
      const revisePrompt = [
        "审稿人对你上一版答案的意见如下：",
        reflection.feedback ?? "(无具体意见，请自行找出并修复问题)",
        "",
        `请据此改进，重新给出面向"${question}"的完整答案。`,
      ].join("\n");
      answer = await this.actor.respond(revisePrompt);
      logger.info(`修订稿：${answer}`);

      if (iter === this.maxIterations) {
        logger.info(`已达到最大反思轮数 ${this.maxIterations}，交付当前版本。`);
      }
    }

    logger.final(answer);
    return answer;
  }
}
