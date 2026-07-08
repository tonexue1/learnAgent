/**
 * ReAct 输出解析器。
 *
 * 约定模型按如下格式输出（每步二选一）：
 *
 *   Thought: 我需要先计算 ...
 *   Action: calculator
 *   Action Input: {"expression": "123*456"}
 *
 * 或者当它得到最终结论时：
 *
 *   Thought: 我已经知道答案
 *   Final Answer: 结果是 56088
 *
 * 解析器负责从一段文本里提取出结构化的下一步动作。
 */

export interface ReActAction {
  kind: "action";
  thought?: string;
  tool: string;
  actionInput: string;
}

export interface ReActFinal {
  kind: "final";
  thought?: string;
  answer: string;
}

/** 既没有合法 Action 也没有 Final Answer 时返回，用于提示模型纠正格式。 */
export interface ReActInvalid {
  kind: "invalid";
  raw: string;
}

export type ReActStep = ReActAction | ReActFinal | ReActInvalid;

function extractField(text: string, label: string): string | undefined {
  // 匹配 "Label: 内容"，内容取到下一个已知字段或文本结尾。
  const re = new RegExp(
    `${label}\\s*[:：]\\s*([\\s\\S]*?)(?=\\n\\s*(?:Thought|Action Input|Action|Observation|Final Answer)\\s*[:：]|$)`,
    "i",
  );
  const m = text.match(re);
  return m?.[1]?.trim();
}

export function parseReActStep(text: string): ReActStep {
  const thought = extractField(text, "Thought");

  // 优先判定 Final Answer。
  const answer = extractField(text, "Final Answer");
  if (answer !== undefined && answer !== "") {
    return { kind: "final", thought, answer };
  }

  const tool = extractField(text, "Action");
  if (tool) {
    const actionInput = extractField(text, "Action Input") ?? "";
    return { kind: "action", thought, tool, actionInput };
  }

  return { kind: "invalid", raw: text };
}
