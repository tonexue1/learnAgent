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
import { ReflectionAgent } from "./agent.ts";

/**
 * 阶段 05 集成入口：把 ReflectionAgent 接到 core 的通用 REPL 上。
 *
 *   bun run src/stages/05-reflection/run.ts             # 交互式
 *   bun run src/stages/05-reflection/run.ts "你的问题"   # 一次性问答后退出
 */

const tools = new ToolRegistry([
  calculatorTool,
  datetimeTool,
  bashTool,
  readFileTool,
  writeFileTool,
  editFileTool,
]);

async function main() {
  const agent = new ReflectionAgent({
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
    title: "阶段 05 · Reflection",
    modes: [{ name: "reflection", label: "Reflection", agent }],
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
