import { LLMClient } from "../../core/llm/client.ts";
import type { Message } from "../../core/llm/types.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";

export interface FunctionCallAgentOptions {
  client: LLMClient;
  tools: ToolRegistry;
  systemPrompt?: string;
  /** 最大循环步数，防止无限调用工具。 */
  maxSteps?: number;
}

/**
 * 阶段 01：原生 Function Call 循环。
 *
 * 思路（最简单的 Agent 形态）：
 *   1. 把用户问题 + tools schema 发给模型；
 *   2. 如果模型返回 tool_calls，就本地执行每个工具，把结果作为 role:"tool" 消息回填；
 *   3. 再次请求模型；如此往复，直到模型不再要求调用工具，输出最终文本答案。
 *
 * 这里的关键在于：工具的"要不要调用/调用哪个/传什么参数"完全由模型决定，
 * 我们只负责执行并回填结果。
 */
export class FunctionCallAgent implements Agent {
  private readonly client: LLMClient;
  private readonly tools: ToolRegistry;
  private readonly systemPrompt: string;
  private readonly maxSteps: number;
  /** 会话历史，跨多轮 send() 保留，实现连续对话。 */
  private history: Message[];

  constructor(opts: FunctionCallAgentOptions) {
    this.client = opts.client;
    this.tools = opts.tools;
    this.systemPrompt =
      opts.systemPrompt ??
      "你是一个善于使用工具的助手。当需要计算或获取实时信息时，请调用合适的工具，不要凭空编造。";
    this.maxSteps = opts.maxSteps ?? 8;
    this.history = [{ role: "system", content: this.systemPrompt }];
  }

  /** 清空会话历史，回到只有 system 提示的初始状态。 */
  reset(): void {
    this.history = [{ role: "system", content: this.systemPrompt }];
  }

  /** 一次性问答：重置历史后提问，适合脚本入口 (run.ts)。 */
  async run(question: string): Promise<string> {
    this.reset();
    return this.send(question);
  }

  /** 多轮对话：在保留历史的基础上追加一条用户消息并跑完循环。 */
  async send(question: string): Promise<string> {
    const messages = this.history;
    messages.push({ role: "user", content: question });
    const toolSpecs = this.tools.toToolSpecs();

    for (let step = 1; step <= this.maxSteps; step++) {
      logger.step(step, "调用模型");
      const { message } = await this.client.chat({
        messages,
        tools: toolSpecs,
      });

      // 把 assistant 这条消息（可能含 tool_calls）加入历史。
      messages.push(message);

      const toolCalls = message.tool_calls ?? [];
      if (toolCalls.length === 0) {
        // 没有工具调用，说明模型给出了最终答案。
        const answer = message.content ?? "(空回复)";
        logger.final(answer);
        return answer;
      }

      // 依次执行每个工具调用，并把结果回填。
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

    const msg = `已达到最大步数 ${this.maxSteps}，仍未得到最终答案。`;
    logger.info(msg);
    return msg;
  }
}
