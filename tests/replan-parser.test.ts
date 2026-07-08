import { describe, expect, test } from "bun:test";
import { parseReplan } from "../src/stages/04-replan/replanner.ts";

describe("parseReplan", () => {
  test("解析 continue", () => {
    const d = parseReplan('{"action": "continue", "reason": "计划仍合适"}');
    expect(d.action).toBe("continue");
    expect(d.reason).toBe("计划仍合适");
  });

  test("解析 replan 并取出新剩余步骤", () => {
    const d = parseReplan(
      '{"action":"replan","remaining_steps":["定位失败用例","修复"],"reason":"测试有失败"}',
    );
    expect(d.action).toBe("replan");
    expect(d.remainingSteps).toEqual(["定位失败用例", "修复"]);
    expect(d.reason).toBe("测试有失败");
  });

  test("解析 finish", () => {
    expect(parseReplan('{"action":"finish"}').action).toBe("finish");
  });

  test("被文字包裹的 JSON 也能解析", () => {
    const d = parseReplan('好的：\n{"action": "finish", "reason": "够了"}\n以上。');
    expect(d.action).toBe("finish");
  });

  test("未知/缺失 action 退化为 continue", () => {
    expect(parseReplan('{"action":"xxx"}').action).toBe("continue");
    expect(parseReplan("没有 JSON").action).toBe("continue");
  });

  test("replan 的 remaining_steps 过滤非字符串与空白", () => {
    const d = parseReplan('{"action":"replan","remaining_steps":["  A ", 1, "", "B"]}');
    expect(d.remainingSteps).toEqual(["A", "B"]);
  });
});
