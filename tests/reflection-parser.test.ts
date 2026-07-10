import { describe, expect, test } from "bun:test";
import { parseReflection } from "../src/stages/05-reflection/reflector.ts";

describe("parseReflection", () => {
  test("解析 pass", () => {
    const r = parseReflection('{"verdict":"pass","score":9}');
    expect(r.verdict).toBe("pass");
    expect(r.score).toBe(9);
  });

  test("解析 revise 并取出改进意见", () => {
    const r = parseReflection(
      '{"verdict":"revise","feedback":"漏了非字母字符的处理","score":5}',
    );
    expect(r.verdict).toBe("revise");
    expect(r.feedback).toBe("漏了非字母字符的处理");
    expect(r.score).toBe(5);
  });

  test("被文字包裹的 JSON 也能解析", () => {
    const r = parseReflection('评估如下：\n{"verdict": "revise", "feedback": "改这里"}\n完毕。');
    expect(r.verdict).toBe("revise");
    expect(r.feedback).toBe("改这里");
  });

  test("未知/缺失 verdict 退化为 pass", () => {
    expect(parseReflection('{"verdict":"xxx"}').verdict).toBe("pass");
    expect(parseReflection("没有 JSON").verdict).toBe("pass");
  });

  test("空 feedback 归一化为 undefined", () => {
    const r = parseReflection('{"verdict":"revise","feedback":"   "}');
    expect(r.verdict).toBe("revise");
    expect(r.feedback).toBeUndefined();
  });

  test("非法 score 被忽略", () => {
    expect(parseReflection('{"verdict":"pass","score":"高"}').score).toBeUndefined();
  });
});
