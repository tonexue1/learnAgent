import type { ToolSpec } from "../llm/types.ts";
import { toToolSpec, type Tool } from "./types.ts";

/**
 * 工具注册表：集中管理一组工具。
 * 负责生成 API 需要的 tools schema，以及按名称执行并做统一的异常兜底。
 */
export class ToolRegistry {
  private readonly tools = new Map<string, Tool>();

  constructor(tools: Tool[] = []) {
    for (const t of tools) this.register(t);
  }

  register(tool: Tool): this {
    if (this.tools.has(tool.name)) {
      throw new Error(`工具重复注册: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
    return this;
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): Tool[] {
    return [...this.tools.values()];
  }

  /** 生成传给 LLM 的 tools 数组。 */
  toToolSpecs(): ToolSpec[] {
    return this.list().map(toToolSpec);
  }

  /** 给 ReAct prompt 用的可读工具清单。 */
  describe(): string {
    return this.list()
      .map((t) => `- ${t.name}: ${t.description} 参数(JSON Schema): ${JSON.stringify(t.parameters)}`)
      .join("\n");
  }

  /**
   * 按名称执行工具。
   * @param name 工具名
   * @param argsJson JSON 字符串形式的参数（可能来自模型，需容错）
   * @returns 作为 observation 回填的字符串；任何错误都被捕获成字符串返回，避免中断 loop。
   */
  async run(name: string, argsJson: string): Promise<string> {
    const tool = this.tools.get(name);
    if (!tool) {
      return `错误: 未找到工具 "${name}"。可用工具: ${this.list().map((t) => t.name).join(", ")}`;
    }

    let args: Record<string, unknown> = {};
    const trimmed = (argsJson ?? "").trim();
    if (trimmed) {
      try {
        args = JSON.parse(trimmed);
      } catch {
        return `错误: 工具 "${name}" 的参数不是合法 JSON: ${argsJson}`;
      }
    }

    try {
      return await tool.execute(args);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return `错误: 工具 "${name}" 执行失败: ${msg}`;
    }
  }
}
