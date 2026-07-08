import type { LLMClient } from "../../core/llm/client.ts";
import type { ToolRegistry } from "../../core/tools/registry.ts";

/**
 * 从模型输出中解析出步骤列表。
 *
 * 优先解析 JSON 数组（planner 被要求输出 JSON）；解析失败则退化为
 * 按行提取带编号/符号的条目。导出为纯函数以便单测。
 */
export function parsePlan(text: string): string[] {
  const arr = extractJsonArray(text);
  if (arr) {
    return arr
      .filter((s): s is string => typeof s === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  // 退化：逐行去掉 "1. " / "1、" / "- " 之类前缀。
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d+[.、)]|[-*])\s*/, "").trim())
    .filter(Boolean);
}

function extractJsonArray(text: string): unknown[] | null {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1 || end < start) return null;
  try {
    const value = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * 规划器：给定目标与可用工具，一次性产出有序步骤清单。
 * 这是 Plan-and-Execute 与 ReAct 的核心差异——先想清全局，再动手。
 */
export class Planner {
  constructor(
    private readonly client: LLMClient,
    private readonly tools: ToolRegistry,
  ) {}

  async plan(goal: string, context?: string): Promise<string[]> {
    const system = [
      "你是一个任务规划器。给定用户目标和可用工具，把目标拆解成有序、可独立执行的步骤。",
      "规则：",
      "- 只输出一个 JSON 数组，每个元素是一句话的步骤描述（中文）。",
      "- 步骤要具体、可执行，数量控制在 2-6 步，不要过度拆分。",
      "- 不要输出 JSON 以外的任何解释文字。",
      "",
      "可用工具：",
      this.tools.describe(),
    ].join("\n");

    const user = [
      context ? `已知上下文：\n${context}\n` : "",
      `目标：${goal}`,
      "",
      '请输出步骤 JSON 数组，例如：["第一步……", "第二步……"]',
    ]
      .filter(Boolean)
      .join("\n");

    const { message } = await this.client.chat({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0,
    });

    const steps = parsePlan(message.content ?? "");
    if (steps.length === 0) {
      // 兜底：至少把整个目标当作一步。
      return [goal];
    }
    return steps;
  }
}
