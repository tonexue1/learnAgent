import type { LLMClient } from "../../core/llm/client.ts";

/**
 * 反思结论：
 * - pass  ：当前答案已足够好，可以交付，无需再改。
 * - revise：还不够好，附上可执行的改进意见，交给执行体去修订。
 */
export interface Reflection {
  verdict: "pass" | "revise";
  /** 需要改进时的具体、可操作意见。 */
  feedback?: string;
  /** 可选的质量自评分（0-10），仅用于观察。 */
  score?: number;
}

/** 从模型输出中解析反思结论。纯函数，便于单测。 */
export function parseReflection(text: string): Reflection {
  const obj = extractJsonObject(text);
  // 解析失败时倾向于 pass，避免陷入无意义的反复修订（迭代次数另有上限兜底）。
  if (!obj) return { verdict: "pass" };

  const rawVerdict = typeof obj.verdict === "string" ? obj.verdict.toLowerCase() : "";
  const verdict: Reflection["verdict"] = rawVerdict === "revise" ? "revise" : "pass";

  const feedback = typeof obj.feedback === "string" ? obj.feedback.trim() : undefined;
  const score =
    typeof obj.score === "number" && Number.isFinite(obj.score) ? obj.score : undefined;

  return { verdict, feedback: feedback || undefined, score };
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

/**
 * 批评器（Reflector）：扮演严格的审稿人，对执行体的答案挑毛病并判定是否达标。
 * 这是 Reflection 相对前几个模式的新增环节——把"自我审视"显式拆成独立一步。
 */
export class Reflector {
  constructor(private readonly client: LLMClient) {}

  async critique(goal: string, answer: string): Promise<Reflection> {
    const system = [
      "你是一个严格但务实的审稿人。针对【总目标】评估【候选答案】是否可以交付。",
      "评估维度：是否真正、完整地满足目标；事实/计算/代码是否正确；有无遗漏、错误或明显可改进之处。",
      "",
      "只输出一个 JSON 对象，不要任何解释文字，也不要 Markdown 代码块围栏。字段：",
      '- verdict: "pass" | "revise"',
      "- feedback: 字符串，仅当 verdict=\"revise\" 时提供；给出具体、可操作的改进意见（指出问题 + 怎么改），不要泛泛而谈。",
      "- score: 数字 0-10，对答案质量的整体评分。",
      "",
      "判断准则：",
      "- 达标就 pass：不要吹毛求疵，答案已正确且满足目标即可通过，避免无意义的反复修订。",
      "- 确有实质问题才 revise：如答案错误、跑题、缺关键部分、或有明显更优解。",
      "- feedback 要对症：针对具体问题给修改方向，而不是笼统地说'可以更好'。",
    ].join("\n");

    const user = [
      `总目标：${goal}`,
      `候选答案：\n${answer}`,
      "请输出你的评估 JSON。",
    ].join("\n\n");

    const { message } = await this.client.chat({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0,
    });

    return parseReflection(message.content ?? "");
  }
}
