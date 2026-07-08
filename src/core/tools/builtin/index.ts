import type { Tool } from "../types.ts";
import { calculatorTool } from "./calculator.ts";
import { datetimeTool } from "./datetime.ts";
import { bashTool } from "./bash.ts";
import { readFileTool, writeFileTool, editFileTool } from "./files.ts";

export { calculatorTool } from "./calculator.ts";
export { datetimeTool } from "./datetime.ts";
export { bashTool } from "./bash.ts";
export { readFileTool, writeFileTool, editFileTool } from "./files.ts";

/**
 * 完整的内置工具目录（catalog）。
 *
 * core 只负责"提供"这些工具，至于每个 stage 启用哪些，由各 stage 的 run.ts
 * 自行从目录中挑选（见 stages/xx/run.ts）。这里的全集仅作为便捷入口/默认参考。
 */
export const toolCatalog: Tool[] = [
  calculatorTool as Tool,
  datetimeTool as Tool,
  bashTool as Tool,
  readFileTool as Tool,
  writeFileTool as Tool,
  editFileTool as Tool,
];
