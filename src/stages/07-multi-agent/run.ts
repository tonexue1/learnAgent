import { LLMClient } from "../../core/llm/client.ts";
import { startRepl } from "../../core/cli/repl.ts";
import { logger } from "../../core/logger.ts";
import { MahjongTableAgent } from "./agent.ts";

/**
 * 阶段 07 集成入口：麻将桌多 agent。
 *
 *   bun run src/stages/07-multi-agent/run.ts          # 交互式，回车/输入即开一局
 *   bun run src/stages/07-multi-agent/run.ts 42       # 用种子 42 开一局（可复现）
 *
 * 提示：一整局会有数十次玩家决策，每次都是一次 LLM 调用；可用 maxTurns 控制时长。
 */
async function main() {
  const agent = new MahjongTableAgent({ client: new LLMClient() });

  const input = process.argv.slice(2).join(" ").trim();
  if (input) {
    logger.info(`开局参数: ${input}`);
    await agent.run(input);
    return;
  }

  await startRepl({
    title: "阶段 07 · 麻将桌（多 Agent）",
    modes: [{ name: "mahjong", label: "Mahjong", agent }],
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
