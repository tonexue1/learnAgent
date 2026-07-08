import type { ToolSpec } from "../llm/types.ts";

/**
 * 一个工具的最小抽象。
 * - parameters 用 JSON Schema 描述，既能喂给原生 Function Call，
 *   也能渲染进 ReAct 的 prompt。
 * - execute 统一返回字符串，作为回填给模型的 observation。
 */
export interface Tool<A = Record<string, unknown>> {
  name: string;
  description: string;
  parameters: object;
  execute(args: A): Promise<string> | string;
}

/** 把一个 Tool 转成传给 API 的 ToolSpec。 */
export function toToolSpec(tool: Tool): ToolSpec {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}
