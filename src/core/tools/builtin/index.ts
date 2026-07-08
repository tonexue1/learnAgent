import type { Tool } from "../types.ts";
import { calculatorTool } from "./calculator.ts";
import { datetimeTool } from "./datetime.ts";

export { calculatorTool } from "./calculator.ts";
export { datetimeTool } from "./datetime.ts";

/** 所有内置工具，供各阶段直接使用。 */
export const builtinTools: Tool[] = [calculatorTool as Tool, datetimeTool as Tool];
