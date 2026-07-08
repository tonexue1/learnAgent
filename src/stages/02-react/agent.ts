import { LLMClient } from "../../core/llm/client.ts";
import type { Message } from "../../core/llm/types.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";
import { parseReActStep } from "./parser.ts";

export interface ReActAgentOptions {
  client: LLMClient;
  tools: ToolRegistry;
  maxSteps?: number;
}

/**
 * 阶段 02：Prompt 式 ReAct 循环。
 *
 * 与阶段 01 的区别：这里【不使用】API 的原生工具协议，而是用 System Prompt
 * 约束模型按 "Thought / Action / Action Input / Final Answer" 的文本格式输出，
 * 我们自己解析 Action 并执行工具，把 Observation 拼回对话。
 *
 * 这样能看清"没有原生 Function Call 时，Agent 是怎么手搓出来的"。
 */
export class ReActAgent implements Agent {
  private readonly client: LLMClient;
  private readonly tools: ToolRegistry;
  private readonly maxSteps: number;
  /** 会话历史，跨多轮 send() 保留，实现连续对话。 */
  private history: Message[];

  constructor(opts: ReActAgentOptions) {
    this.client = opts.client;
    this.tools = opts.tools;
    this.maxSteps = opts.maxSteps ?? 8;
    this.history = [{ role: "system", content: this.buildSystemPrompt() }];
  }

  /** 清空会话历史，回到只有 system 提示的初始状态。 */
  reset(): void {
    this.history = [{ role: "system", content: this.buildSystemPrompt() }];
  }

  private buildSystemPrompt(): string {
    return [
      "你是一个使用 ReAct 框架解决问题的助手。",
      "你可以使用以下工具：",
      this.tools.describe(),
      "",
      "请严格按照以下格式逐步输出，每次只输出一步：",
      "Thought: 你的推理",
      "Action: 工具名（必须是上面列出的之一）",
      "Action Input: 一个 JSON 对象，作为该工具的参数",
      "",
      "系统会执行工具并返回：",
      "Observation: 工具结果",
      "",
      "你可以循环 Thought/Action/Action Input/Observation 多次。",
      "当你能够回答时，输出：",
      "Thought: 我已经知道最终答案",
      "Final Answer: 给用户的最终回答",
      "",
      "注意：一次回复里不要自己编造 Observation，只输出到 Action Input 为止。",
    ].join("\n");
  }

  /** 一次性问答：重置历史后提问，适合脚本入口 (run.ts)。 */
  async run(question: string): Promise<string> {
    this.reset();
    return this.send(question);
  }

  /** 多轮对话：在保留历史的基础上追加一条用户问题并跑完 ReAct 循环。 */
  async send(question: string): Promise<string> {
    const messages = this.history;
    messages.push({ role: "user", content: `问题: ${question}` });

    for (let step = 1; step <= this.maxSteps; step++) {
      logger.step(step, "调用模型");
      const { message } = await this.client.chat({ messages, temperature: 0 });
      const text = message.content ?? "";

      const parsed = parseReActStep(text);
      if (parsed.kind !== "invalid" && parsed.thought) logger.thought(parsed.thought);

      if (parsed.kind === "final") {
        // 把这条 assistant 消息记入历史后返回。
        messages.push({ role: "assistant", content: text });
        logger.final(parsed.answer);
        return parsed.answer;
      }

      if (parsed.kind === "invalid") {
        // 模型没按格式输出，提示它纠正。
        logger.info("模型输出未包含合法的 Action 或 Final Answer，要求其纠正格式。");
        messages.push({ role: "assistant", content: text });
        messages.push({
          role: "user",
          content:
            "请严格按照 ReAct 格式输出：先 Thought，然后 Action + Action Input，或者给出 Final Answer。",
        });
        continue;
      }

      // parsed.kind === "action"
      logger.action(parsed.tool, parsed.actionInput);
      const observation = await this.tools.run(parsed.tool, parsed.actionInput);
      logger.observation(observation);

      // 记录模型这一步的输出，并把 Observation 作为下一轮输入喂回。
      messages.push({ role: "assistant", content: text });
      messages.push({ role: "user", content: `Observation: ${observation}` });
    }

    const msg = `已达到最大步数 ${this.maxSteps}，仍未得到最终答案。`;
    logger.info(msg);
    return msg;
  }
}
