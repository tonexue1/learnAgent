import { describe, expect, test } from "bun:test";
import { calculatorTool } from "../src/core/tools/builtin/calculator.ts";

describe("calculator", () => {
  test("基本四则运算", () => {
    expect(calculatorTool.execute({ expression: "123 * 456" })).toBe("56088");
    expect(calculatorTool.execute({ expression: "1 + 2 * 3" })).toBe("7");
    expect(calculatorTool.execute({ expression: "(1 + 2) * 3" })).toBe("9");
    expect(calculatorTool.execute({ expression: "10 / 4" })).toBe("2.5");
  });

  test("支持负号与括号嵌套", () => {
    expect(calculatorTool.execute({ expression: "-5 + 3" })).toBe("-2");
    expect(calculatorTool.execute({ expression: "((1+2)*(3+4))" })).toBe("21");
  });

  test("非法输入抛错", () => {
    expect(() => calculatorTool.execute({ expression: "" })).toThrow();
    expect(() => calculatorTool.execute({ expression: "1 + " })).toThrow();
    expect(() => calculatorTool.execute({ expression: "2 ** 3" })).toThrow();
    expect(() => calculatorTool.execute({ expression: "1 / 0" })).toThrow("除数不能为 0");
    expect(() => calculatorTool.execute({ expression: "abc" })).toThrow();
  });
});
