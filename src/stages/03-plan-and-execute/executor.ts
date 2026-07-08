import type { LLMClient } from "../../core/llm/client.ts";
import type { Message } from "../../core/llm/types.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";
import { logger } from "../../core/logger.ts";

/** 一个已执行步骤及其结果。 */
export interface StepResult {
  step: string;
  result: string;
}

export interface ExecuteParams {
  goal: string;
  plan: string[];
  index: number;
  step: string;
  previous: StepResult[];
}

/**
 * 执行器：负责执行计划中的【单个】步骤。
 *
 * 每个步骤内部跑一个小的原生 Function Call 循环——它可以调用工具，
 * 直到给出该步骤的文字结果。与规划分离，是本模式的关键。
 */
export class Executor {
  constructor(
    private readonly client: LLMClient,
    private readonly tools: ToolRegistry,
    private readonly maxStepsPerTask = 6,
  ) {}

  async execute(params: ExecuteParams): Promise<string> {
    const { goal, plan, index, step, previous } = params;

    const planText = plan.map((s, i) => `${i + 1}. ${s}`).join("\n");
    const doneText =
      previous.length > 0
        ? previous.map((p, i) => `步骤${i + 1}(${p.step}) 结果：${p.result}`).join("\n")
        : "（暂无）";

    const system = [
      "你正在执行一个更大计划中的某一个步骤。",
      "只专注完成【当前步骤】；如需计算、查时间、执行命令或读写文件，请调用工具。",
      "完成后用简洁的一两句话给出该步骤的结果（不要复述整个计划）。",
    ].join("\n");

    const user = [
      `总目标：${goal}`,
      `完整计划：\n${planText}`,
      `已完成步骤及结果：\n${doneText}`,
      `当前步骤（第 ${index + 1} 步）：${step}`,
    ].join("\n\n");

    const messages: Message[] = [
      { role: "system", content: system },
      { role: "user", content: user },
    ];
    const toolSpecs = this.tools.toToolSpecs();

    for (let i = 0; i < this.maxStepsPerTask; i++) {
      const { message } = await this.client.chat({ messages, tools: toolSpecs });
      messages.push(message);

      const toolCalls = message.tool_calls ?? [];
      if (toolCalls.length === 0) {
        return message.content?.trim() || "(该步骤无输出)";
      }

      for (const call of toolCalls) {
        logger.action(call.function.name, call.function.arguments);
        const observation = await this.tools.run(
          call.function.name,
          call.function.arguments,
        );
        logger.observation(observation);
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          name: call.function.name,
          content: observation,
        });
      }
    }

    return "(步骤执行达到工具调用上限，未能明确完成)";
  }
}
