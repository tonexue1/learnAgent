import { LLMClient } from "../../core/llm/client.ts";
import { ToolRegistry } from "../../core/tools/registry.ts";
import {
  calculatorTool,
  datetimeTool,
  bashTool,
  readFileTool,
  writeFileTool,
  editFileTool,
} from "../../core/tools/builtin/index.ts";
import { startRepl } from "../../core/cli/repl.ts";
import { logger } from "../../core/logger.ts";
import { PlanExecuteAgent } from "./agent.ts";

/**
 * 阶段 03 集成入口：把本阶段的 PlanExecuteAgent 接到 core 的通用 REPL 上。
 *
 *   bun run src/stages/03-plan-and-execute/run.ts             # 交互式，一直输入
 *   bun run src/stages/03-plan-and-execute/run.ts "你的问题"   # 一次性问答后退出
 */

/** 本阶段启用的工具：从 core 的工具目录中按需挑选，可自由增减。 */
const tools = new ToolRegistry([
  calculatorTool,
  datetimeTool,
  bashTool,
  readFileTool,
  writeFileTool,
  editFileTool,
]);

async function main() {
  const agent = new PlanExecuteAgent({
    client: new LLMClient(),
    tools,
  });

  const question = process.argv.slice(2).join(" ").trim();
  if (question) {
    logger.info(`问题: ${question}`);
    await agent.run(question);
    return;
  }

  await startRepl({
    title: "阶段 03 · Plan-and-Execute",
    modes: [{ name: "plan", label: "Plan-and-Execute", agent }],
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
