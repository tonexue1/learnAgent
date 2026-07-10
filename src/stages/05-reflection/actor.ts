import type { LLMClient } from "../../core/llm/client.ts";
import type { Message } from "../../core/llm/types.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";
import { logger } from "../../core/logger.ts";

/**
 * 执行体（Actor）：一个能用工具、且**保留会话记忆**的应答器。
 *
 * 这就是阶段 01 的 Function Call 循环本体，但抽成可多轮调用的小对象：
 *   - 首次 `respond(goal)` 产出初稿；
 *   - 之后 `respond(反思意见)` 时，它带着"上一稿 + 工具结果"的记忆继续修订。
 *
 * 把记忆留在 Actor 里，是 Reflection 能"越改越好"的关键——修订不是从零重写，
 * 而是在自己上一版的基础上，针对批评意见做改进。日志只打 action/observation，
 * 阶段性的标题（初稿/反思/修订）交给 {@link ReflectionAgent} 统一控制。
 */
export class Actor {
  private readonly client: LLMClient;
  private readonly tools: ToolRegistry;
  private readonly systemPrompt: string;
  private readonly maxSteps: number;
  private history: Message[];

  constructor(
    client: LLMClient,
    tools: ToolRegistry,
    systemPrompt: string,
    maxSteps = 8,
  ) {
    this.client = client;
    this.tools = tools;
    this.systemPrompt = systemPrompt;
    this.maxSteps = maxSteps;
    this.history = [{ role: "system", content: this.systemPrompt }];
  }

  reset(): void {
    this.history = [{ role: "system", content: this.systemPrompt }];
  }

  /** 追加一条用户消息并跑完工具循环，返回本轮文本产出。 */
  async respond(userMessage: string): Promise<string> {
    const messages = this.history;
    messages.push({ role: "user", content: userMessage });
    const toolSpecs = this.tools.toToolSpecs();

    for (let step = 0; step < this.maxSteps; step++) {
      const { message } = await this.client.chat({ messages, tools: toolSpecs });
      messages.push(message);

      const toolCalls = message.tool_calls ?? [];
      if (toolCalls.length === 0) {
        return message.content?.trim() || "(空回复)";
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

    return "(执行体达到工具调用上限，未能给出完整结果)";
  }
}
