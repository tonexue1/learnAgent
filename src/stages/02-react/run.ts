import { LLMClient } from "../../core/llm/client.ts";
import { ToolRegistry } from "../../core/tools/registry.ts";
import { builtinTools } from "../../core/tools/builtin/index.ts";
import { startRepl } from "../../core/cli/repl.ts";
import { logger } from "../../core/logger.ts";
import { ReActAgent } from "./agent.ts";

/**
 * 阶段 02 集成入口：把本阶段的 ReActAgent 接到 core 的通用 REPL 上。
 *
 *   bun run src/stages/02-react/run.ts             # 交互式，一直输入
 *   bun run src/stages/02-react/run.ts "你的问题"   # 一次性问答后退出
 */
async function main() {
  const agent = new ReActAgent({
    client: new LLMClient(),
    tools: new ToolRegistry(builtinTools),
  });

  const question = process.argv.slice(2).join(" ").trim();
  if (question) {
    logger.info(`问题: ${question}`);
    await agent.run(question);
    return;
  }

  await startRepl({
    title: "阶段 02 · ReAct",
    modes: [{ name: "react", label: "ReAct", agent }],
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
