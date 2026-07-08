import { resolve, relative, isAbsolute, dirname } from "node:path";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import type { Tool } from "../types.ts";

/**
 * 文件工具：读 / 写 / 编辑。
 *
 * 安全边界：所有路径都被限制在 baseDir（默认当前工作目录，即项目根目录）之内，
 * 任何越界访问（../ 穿越、绝对路径逃逸、跨盘符）都会被拒绝。
 * 这演示了"工具的能力边界"——给 Agent 文件能力的同时把它关在沙箱里。
 */

/**
 * 把 target 解析为 baseDir 内的绝对路径；越界则抛错。
 * 导出以便单测。
 */
export function resolveWithinBase(baseDir: string, target: string): string {
  if (typeof target !== "string" || target.trim() === "") {
    throw new Error("path 不能为空");
  }
  const base = resolve(baseDir);
  const abs = resolve(base, target);
  const rel = relative(base, abs);
  // rel 为空 => 就是 base 本身；以 .. 开头或为绝对路径 => 逃出了 base。
  if (rel !== "" && (rel === ".." || rel.startsWith(`..${sep()}`) || isAbsolute(rel))) {
    throw new Error(`路径越界：只能访问项目目录内的文件（${target}）`);
  }
  return abs;
}

function sep(): string {
  // node:path 的分隔符；用函数包一层避免顶层 import 平台差异。
  return process.platform === "win32" ? "\\" : "/";
}

export interface FileToolsOptions {
  /** 安全根目录，默认 process.cwd()。 */
  baseDir?: string;
  /** read_file 单次最多返回的字符数，超出截断。 */
  maxReadChars?: number;
}

export interface FileTools {
  readFileTool: Tool<{ path: string }>;
  writeFileTool: Tool<{ path: string; content: string }>;
  editFileTool: Tool<{
    path: string;
    old_string: string;
    new_string: string;
    replace_all?: boolean;
  }>;
}

export function createFileTools(options: FileToolsOptions = {}): FileTools {
  const baseDir = resolve(options.baseDir ?? process.cwd());
  const maxReadChars = options.maxReadChars ?? 50_000;

  const readFileTool: Tool<{ path: string }> = {
    name: "read_file",
    description:
      "读取项目目录内一个文本文件的内容。参数 path 为相对项目根目录的路径。仅限项目目录内。",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "相对项目根目录的文件路径，例如 src/cli.ts" },
      },
      required: ["path"],
    },
    async execute({ path }) {
      const abs = resolveWithinBase(baseDir, path);
      const info = await stat(abs).catch(() => null);
      if (!info) throw new Error(`文件不存在: ${path}`);
      if (!info.isFile()) throw new Error(`不是文件: ${path}`);
      const content = await readFile(abs, "utf8");
      if (content.length > maxReadChars) {
        return `${content.slice(0, maxReadChars)}\n...(文件过长，已截断 ${content.length - maxReadChars} 字符)`;
      }
      return content;
    },
  };

  const writeFileTool: Tool<{ path: string; content: string }> = {
    name: "write_file",
    description:
      "把内容写入项目目录内的文件（覆盖已存在文件，自动创建父目录）。参数 path 为相对项目根目录的路径。仅限项目目录内。",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "相对项目根目录的文件路径" },
        content: { type: "string", description: "要写入的完整文本内容" },
      },
      required: ["path", "content"],
    },
    async execute({ path, content }) {
      if (typeof content !== "string") throw new Error("content 必须是字符串");
      const abs = resolveWithinBase(baseDir, path);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, content, "utf8");
      return `已写入 ${path}（${Buffer.byteLength(content, "utf8")} 字节）`;
    },
  };

  const editFileTool: Tool<{
    path: string;
    old_string: string;
    new_string: string;
    replace_all?: boolean;
  }> = {
    name: "edit_file",
    description:
      "对项目目录内的文件做精确字符串替换。默认要求 old_string 在文件中唯一；如需替换全部相同片段，设 replace_all=true。仅限项目目录内。",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "相对项目根目录的文件路径" },
        old_string: { type: "string", description: "要被替换的原文（需与文件内容精确匹配）" },
        new_string: { type: "string", description: "替换后的新文本" },
        replace_all: {
          type: "boolean",
          description: "是否替换所有匹配项，默认 false（要求唯一匹配）",
        },
      },
      required: ["path", "old_string", "new_string"],
    },
    async execute({ path, old_string, new_string, replace_all }) {
      if (typeof old_string !== "string" || old_string === "") {
        throw new Error("old_string 不能为空");
      }
      if (typeof new_string !== "string") throw new Error("new_string 必须是字符串");
      if (old_string === new_string) throw new Error("new_string 不能与 old_string 相同");

      const abs = resolveWithinBase(baseDir, path);
      const info = await stat(abs).catch(() => null);
      if (!info || !info.isFile()) throw new Error(`文件不存在: ${path}`);

      const content = await readFile(abs, "utf8");
      const count = content.split(old_string).length - 1;
      if (count === 0) throw new Error(`未找到要替换的内容（old_string 未出现在 ${path}）`);
      if (count > 1 && !replace_all) {
        throw new Error(
          `old_string 在 ${path} 中出现 ${count} 次，不唯一。请提供更多上下文，或设 replace_all=true。`,
        );
      }

      let updated: string;
      if (replace_all) {
        updated = content.split(old_string).join(new_string);
      } else {
        const idx = content.indexOf(old_string);
        updated = content.slice(0, idx) + new_string + content.slice(idx + old_string.length);
      }
      await writeFile(abs, updated, "utf8");
      return `已编辑 ${path}（替换 ${replace_all ? count : 1} 处）`;
    },
  };

  return { readFileTool, writeFileTool, editFileTool };
}

/** 默认文件工具实例，安全根目录为当前工作目录。 */
export const { readFileTool, writeFileTool, editFileTool } = createFileTools();
