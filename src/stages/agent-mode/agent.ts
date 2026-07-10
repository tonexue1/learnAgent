import type { LLMClient } from "../../core/llm/client.ts";
import type { Message, ToolSpec } from "../../core/llm/types.ts";
import { ToolRegistry } from "../../core/tools/registry.ts";
import type { Tool } from "../../core/tools/types.ts";
import { toToolSpec } from "../../core/tools/types.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";
import type { AgentProfile } from "./profile.ts";
import { resolvePermission } from "./permission.ts";

export interface AgentModeOptions {
  client: LLMClient;
  /** 完整工具目录：由 profile 的权限档案决定实际暴露/放行哪些。 */
  tools: Tool[];
  /** 该 agent 的档案（系统提示词 + 权限）。 */
  profile: AgentProfile;
}

/**
 * "Agent 模式"：同一个执行循环，套上不同的档案（profile）。
 *
 * 借鉴 opencode 的核心洞见——build / plan 并不是两套推理代码，而是一套循环 +
 * 两份「系统提示词 + 工具权限」。差异完全由 {@link AgentProfile} 声明式地决定：
 *
 *   1. 系统提示词：塑造该 agent 的角色与边界；
 *   2. 工具权限：`deny` 的工具连 schema 都不喂给模型（源头杜绝），
 *      `allow` 的正常执行，`ask` 预留（本阶段按 deny 兜底）。
 *
 * 循环本身与阶段 01 的原生 Function Call 完全一致——这正是要传达的点。
 */
export class AgentModeAgent implements Agent {
  private readonly client: LLMClient;
  private readonly profile: AgentProfile;
  private readonly maxSteps: number;
  /** 仅包含"未被 deny"的工具，即真正会暴露给模型的工具。 */
  private readonly registry: ToolRegistry;
  private readonly toolSpecs: ToolSpec[];
  private history: Message[];

  constructor(opts: AgentModeOptions) {
    this.client = opts.client;
    this.profile = opts.profile;
    this.maxSteps = opts.profile.maxSteps ?? 10;

    // 关键：按权限过滤工具。deny 的工具既不进注册表，也不进给模型的 schema。
    const exposed = opts.tools.filter(
      (t) => resolvePermission(opts.profile.permission, t.name) !== "deny",
    );
    this.registry = new ToolRegistry(exposed);
    this.toolSpecs = exposed.map(toToolSpec);

    this.history = [{ role: "system", content: this.profile.prompt }];
    this.logProfile(opts.tools);
  }

  reset(): void {
    this.history = [{ role: "system", content: this.profile.prompt }];
  }

  /** 一次性问答：重置历史后提问，适合脚本入口 (run.ts)。 */
  async run(question: string): Promise<string> {
    this.reset();
    return this.send(question);
  }

  async send(question: string): Promise<string> {
    const messages = this.history;
    messages.push({ role: "user", content: question });

    for (let step = 1; step <= this.maxSteps; step++) {
      logger.step(step, `调用模型（${this.profile.label}）`);
      const { message } = await this.client.chat({
        messages,
        tools: this.toolSpecs,
      });
      messages.push(message);

      const toolCalls = message.tool_calls ?? [];
      if (toolCalls.length === 0) {
        const answer = message.content ?? "(空回复)";
        logger.final(answer);
        return answer;
      }

      for (const call of toolCalls) {
        const name = call.function.name;
        logger.action(name, call.function.arguments);
        const observation = await this.runGated(name, call.function.arguments);
        logger.observation(observation);
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          name,
          content: observation,
        });
      }
    }

    const msg = `已达到最大步数 ${this.maxSteps}，仍未得到最终答案。`;
    logger.info(msg);
    return msg;
  }

  /**
   * 带权限门控地执行一次工具调用。
   * 正常情况下 deny 工具不会被模型看到；这里再兜一层，防止越权调用漏网。
   */
  private async runGated(name: string, argsJson: string): Promise<string> {
    const perm = resolvePermission(this.profile.permission, name);
    if (perm === "deny") {
      return `[权限:deny] 工具 "${name}" 在「${this.profile.label}」档案下被禁用，未执行。`;
    }
    if (perm === "ask") {
      // 本阶段聚焦 allow/deny 两档；ask 暂按拒绝兜底，仅保留语义占位。
      return `[权限:ask] 工具 "${name}" 需人工确认，当前演示未接入交互确认，已跳过执行。`;
    }
    return this.registry.run(name, argsJson);
  }

  private logProfile(all: Tool[]): void {
    const allowed = all
      .filter((t) => resolvePermission(this.profile.permission, t.name) !== "deny")
      .map((t) => t.name);
    const denied = all
      .filter((t) => resolvePermission(this.profile.permission, t.name) === "deny")
      .map((t) => t.name);
    logger.info(
      `启用档案「${this.profile.label}」：可用工具 [${allowed.join(", ") || "无"}]` +
        (denied.length ? `；已禁用 [${denied.join(", ")}]` : ""),
    );
  }
}
