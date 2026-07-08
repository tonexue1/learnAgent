import { LLMClient } from "../../core/llm/client.ts";
import { ToolRegistry } from "../../core/tools/registry.ts";
import {
  calculatorTool,
  datetimeTool,
  readFileTool,
  writeFileTool,
  editFileTool,
} from "../../core/tools/builtin/index.ts";
import { startRepl } from "../../core/cli/repl.ts";
import { logger } from "../../core/logger.ts";
import { FunctionCallAgent } from "./agent.ts";

/**
 * 阶段 01 集成入口：把本阶段的 FunctionCallAgent 接到 core 的通用 REPL 上。
 *
 *   bun run src/stages/01-function-call/run.ts             # 交互式，一直输入
 *   bun run src/stages/01-function-call/run.ts "你的问题"   # 一次性问答后退出
 */

/** 本阶段启用的工具：从 core 的工具目录中按需挑选，可自由增减。 */
const tools = new ToolRegistry([
  calculatorTool,
  datetimeTool,
  readFileTool,
  writeFileTool,
  editFileTool,
]);

async function main() {
  const agent = new FunctionCallAgent({
    client: new LLMClient(),
    tools,
  });

  const question = process.argv.slice(2).join(" ").trim();
  if (question) {
    // 一次性模式：跑一轮就退出，方便脚本化调用。
    logger.info(`问题: ${question}`);
    await agent.run(question);
    return;
  }

  // 交互式模式：持续对话。
  await startRepl({
    title: "阶段 01 · Function Call",
    modes: [{ name: "fc", label: "Function Call", agent }],
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
