import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, readFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFileTools, resolveWithinBase } from "../src/core/tools/builtin/files.ts";

let baseDir: string;
let tools: ReturnType<typeof createFileTools>;

beforeAll(async () => {
  baseDir = await mkdtemp(join(tmpdir(), "learnagent-files-"));
  tools = createFileTools({ baseDir });
});

afterAll(async () => {
  await rm(baseDir, { recursive: true, force: true });
});

describe("resolveWithinBase 路径安全", () => {
  test("允许目录内的相对路径", () => {
    expect(() => resolveWithinBase(baseDir, "a/b.txt")).not.toThrow();
  });

  test("拒绝 ../ 越界", () => {
    expect(() => resolveWithinBase(baseDir, "../evil.txt")).toThrow("越界");
    expect(() => resolveWithinBase(baseDir, "a/../../evil.txt")).toThrow("越界");
  });

  test("拒绝目录外的绝对路径", () => {
    const outside = process.platform === "win32" ? "C:\\Windows\\x.txt" : "/etc/passwd";
    expect(() => resolveWithinBase(baseDir, outside)).toThrow("越界");
  });

  test("空路径抛错", () => {
    expect(() => resolveWithinBase(baseDir, "")).toThrow();
  });
});

describe("write_file / read_file", () => {
  test("写入后可读回，且自动建父目录", async () => {
    const out = await tools.writeFileTool.execute({
      path: "nested/dir/hello.txt",
      content: "你好, learnAgent",
    });
    expect(out).toContain("已写入");

    const back = await tools.readFileTool.execute({ path: "nested/dir/hello.txt" });
    expect(back).toBe("你好, learnAgent");
  });

  test("读不存在的文件抛错", async () => {
    await expect(tools.readFileTool.execute({ path: "nope.txt" })).rejects.toThrow("不存在");
  });

  test("写入越界路径被拒绝", async () => {
    await expect(
      tools.writeFileTool.execute({ path: "../escape.txt", content: "x" }),
    ).rejects.toThrow("越界");
  });
});

describe("edit_file", () => {
  test("唯一匹配替换成功", async () => {
    await tools.writeFileTool.execute({ path: "edit1.txt", content: "foo bar baz" });
    const out = await tools.editFileTool.execute({
      path: "edit1.txt",
      old_string: "bar",
      new_string: "QUX",
    });
    expect(out).toContain("已编辑");
    const content = await readFile(join(baseDir, "edit1.txt"), "utf8");
    expect(content).toBe("foo QUX baz");
  });

  test("未找到 old_string 抛错", async () => {
    await tools.writeFileTool.execute({ path: "edit2.txt", content: "abc" });
    await expect(
      tools.editFileTool.execute({ path: "edit2.txt", old_string: "xyz", new_string: "1" }),
    ).rejects.toThrow("未找到");
  });

  test("多处匹配且未开 replace_all 抛错", async () => {
    await tools.writeFileTool.execute({ path: "edit3.txt", content: "a a a" });
    await expect(
      tools.editFileTool.execute({ path: "edit3.txt", old_string: "a", new_string: "b" }),
    ).rejects.toThrow("不唯一");
  });

  test("replace_all 替换全部", async () => {
    await tools.writeFileTool.execute({ path: "edit4.txt", content: "a a a" });
    const out = await tools.editFileTool.execute({
      path: "edit4.txt",
      old_string: "a",
      new_string: "b",
      replace_all: true,
    });
    expect(out).toContain("3 处");
    const content = await readFile(join(baseDir, "edit4.txt"), "utf8");
    expect(content).toBe("b b b");
  });

  test("new_string 含特殊字符 $ 不被误解析", async () => {
    await tools.writeFileTool.execute({ path: "edit5.txt", content: "price=X" });
    await tools.editFileTool.execute({
      path: "edit5.txt",
      old_string: "X",
      new_string: "$100 & $200",
    });
    const content = await readFile(join(baseDir, "edit5.txt"), "utf8");
    expect(content).toBe("price=$100 & $200");
  });
});
