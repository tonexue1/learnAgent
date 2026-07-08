import { describe, expect, test } from "bun:test";
import { ToolRegistry } from "../src/core/tools/registry.ts";
import type { Tool } from "../src/core/tools/types.ts";

const echoTool: Tool<{ text: string }> = {
  name: "echo",
  description: "原样返回输入",
  parameters: {
    type: "object",
    properties: { text: { type: "string" } },
    required: ["text"],
  },
  execute: ({ text }) => `echo: ${text}`,
};

describe("ToolRegistry", () => {
  test("注册与查询", () => {
    const reg = new ToolRegistry([echoTool as Tool]);
    expect(reg.has("echo")).toBe(true);
    expect(reg.list()).toHaveLength(1);
  });

  test("重复注册抛错", () => {
    const reg = new ToolRegistry([echoTool as Tool]);
    expect(() => reg.register(echoTool as Tool)).toThrow();
  });

  test("生成 OpenAI tools schema", () => {
    const reg = new ToolRegistry([echoTool as Tool]);
    const specs = reg.toToolSpecs();
    expect(specs[0]).toEqual({
      type: "function",
      function: {
        name: "echo",
        description: "原样返回输入",
        parameters: echoTool.parameters,
      },
    });
  });

  test("run 正常执行", async () => {
    const reg = new ToolRegistry([echoTool as Tool]);
    const out = await reg.run("echo", JSON.stringify({ text: "hi" }));
    expect(out).toBe("echo: hi");
  });

  test("run 未知工具返回错误字符串而非抛出", async () => {
    const reg = new ToolRegistry([echoTool as Tool]);
    const out = await reg.run("nope", "{}");
    expect(out).toContain("未找到工具");
  });

  test("run 非法 JSON 参数返回错误字符串", async () => {
    const reg = new ToolRegistry([echoTool as Tool]);
    const out = await reg.run("echo", "{not json}");
    expect(out).toContain("不是合法 JSON");
  });

  test("run 捕获工具执行异常", async () => {
    const boom: Tool = {
      name: "boom",
      description: "总是抛错",
      parameters: { type: "object", properties: {} },
      execute: () => {
        throw new Error("炸了");
      },
    };
    const reg = new ToolRegistry([boom]);
    const out = await reg.run("boom", "{}");
    expect(out).toContain("执行失败");
    expect(out).toContain("炸了");
  });
});
