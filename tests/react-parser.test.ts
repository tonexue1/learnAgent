import { describe, expect, test } from "bun:test";
import { parseReActStep } from "../src/stages/02-react/parser.ts";

describe("parseReActStep", () => {
  test("解析 Action + Action Input", () => {
    const text = [
      "Thought: 我需要先计算",
      "Action: calculator",
      'Action Input: {"expression": "123*456"}',
    ].join("\n");
    const step = parseReActStep(text);
    expect(step.kind).toBe("action");
    if (step.kind === "action") {
      expect(step.thought).toBe("我需要先计算");
      expect(step.tool).toBe("calculator");
      expect(step.actionInput).toBe('{"expression": "123*456"}');
    }
  });

  test("解析 Final Answer", () => {
    const text = ["Thought: 我已经知道答案", "Final Answer: 结果是 56088"].join("\n");
    const step = parseReActStep(text);
    expect(step.kind).toBe("final");
    if (step.kind === "final") {
      expect(step.answer).toBe("结果是 56088");
    }
  });

  test("Final Answer 优先于 Action", () => {
    const text = [
      "Thought: 综合已有 Observation",
      "Final Answer: 最终就是它",
    ].join("\n");
    const step = parseReActStep(text);
    expect(step.kind).toBe("final");
  });

  test("中文冒号也能解析", () => {
    const text = ["Action：datetime", "Action Input：{}"].join("\n");
    const step = parseReActStep(text);
    expect(step.kind).toBe("action");
    if (step.kind === "action") {
      expect(step.tool).toBe("datetime");
      expect(step.actionInput).toBe("{}");
    }
  });

  test("无合法字段返回 invalid", () => {
    const step = parseReActStep("我随便说点什么，没有格式");
    expect(step.kind).toBe("invalid");
  });

  test("多行 Action Input 能取到完整 JSON", () => {
    const text = [
      "Thought: 需要参数",
      "Action: calculator",
      "Action Input: {",
      '  "expression": "1+2"',
      "}",
    ].join("\n");
    const step = parseReActStep(text);
    expect(step.kind).toBe("action");
    if (step.kind === "action") {
      expect(JSON.parse(step.actionInput)).toEqual({ expression: "1+2" });
    }
  });
});
