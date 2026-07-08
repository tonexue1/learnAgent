import type { LLMClient } from "../../core/llm/client.ts";
import type { StepResult } from "../03-plan-and-execute/executor.ts";

/**
 * 重规划决策：
 * - continue：剩余计划仍然合适，按原计划继续。
 * - replan  ：用 remainingSteps 替换剩余计划（某步失败 / 出现新信息 / 剩余步骤不再合适时）。
 * - finish  ：已经足以达成目标，提前进入综合阶段。
 */
export interface ReplanDecision {
  action: "continue" | "replan" | "finish";
  remainingSteps?: string[];
  reason?: string;
}

/** 从模型输出中解析重规划决策。纯函数，便于单测。 */
export function parseReplan(text: string): ReplanDecision {
  const obj = extractJsonObject(text);
  if (!obj) return { action: "continue" };

  const rawAction = typeof obj.action === "string" ? obj.action.toLowerCase() : "";
  const action: ReplanDecision["action"] =
    rawAction === "replan" || rawAction === "finish" ? rawAction : "continue";

  const remainingSteps = Array.isArray(obj.remaining_steps)
    ? obj.remaining_steps
        .filter((s): s is string => typeof s === "string")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  const reason = typeof obj.reason === "string" ? obj.reason.trim() : undefined;

  return { action, remainingSteps, reason };
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) return null;
  try {
    const value = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export interface ReplanParams {
  goal: string;
  completed: StepResult[];
  remaining: string[];
}

/**
 * 重规划器：每执行完一步后，根据最新结果判断是否需要调整剩余计划。
 * 这是 Replan 相对 Plan-and-Execute 的新增环节——把"计划"从一次性变成可迭代。
 */
export class Replanner {
  constructor(private readonly client: LLMClient) {}

  async decide(params: ReplanParams): Promise<ReplanDecision> {
    const { goal, completed, remaining } = params;

    const doneText = completed
      .map((p, i) => `步骤${i + 1}(${p.step}) 结果：${p.result}`)
      .join("\n");
    const remainingText =
      remaining.length > 0 ? remaining.map((s, i) => `${i + 1}. ${s}`).join("\n") : "（无剩余步骤）";

    const system = [
      "你是 Agent 执行循环里的「重规划器」。每完成一步，你都要基于最新的执行结果，冷静判断剩余计划是否仍然成立，并决定下一步动作。",
      "",
      "你只能在以下三种决策中选择一种：",
      '- "continue"：剩余步骤依然正确且必要，无需改动，按原计划执行下一步。',
      '- "replan"：剩余步骤已不再合适（某步失败、出现计划外的信息、目标需要细化、步骤冗余或有缺失），此时用 remaining_steps 给出全新的剩余计划。',
      '- "finish"：已掌握的信息已足以达成总目标，无需再执行任何剩余步骤。',
      "",
      "输出格式：只输出一个 JSON 对象，不要任何解释文字，也不要 Markdown 代码块围栏。字段：",
      '- action: "continue" | "replan" | "finish"',
      '- remaining_steps: 字符串数组，仅当 action="replan" 时提供；只列【尚未完成】的步骤，绝不重复已完成的工作，保持精简（建议 ≤5 步）。',
      "- reason: 一句话理由，尽量引用具体的执行结果作为依据。",
      "",
      "判断准则：",
      "- 优先 continue：只有当剩余计划确实错误或已过时才 replan，避免反复推翻计划造成震荡。",
      "- replan 要对症下药：针对刚暴露的问题增删或改写步骤，而不是从头重写整个计划。",
      "- 已经完成的步骤不得再出现在 remaining_steps 中。",
      "- 若现有结果已能直接回答总目标，就果断 finish，不要为了凑够步骤而继续。",
      "",
      "示例输出：",
      '{"action":"replan","remaining_steps":["定位失败的测试用例","阅读该用例源码找出失败原因"],"reason":"上一步发现有 2 个测试失败，原计划未覆盖排查"}',
    ].join("\n");

    const user = [
      `总目标：${goal}`,
      `已完成步骤及结果：\n${doneText}`,
      `当前剩余计划：\n${remainingText}`,
      "请基于以上事实输出你的决策 JSON。",
    ].join("\n\n");

    const { message } = await this.client.chat({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0,
    });

    return parseReplan(message.content ?? "");
  }
}
