import { LLMClient } from "./core/llm/client.ts";
import { ToolRegistry } from "./core/tools/registry.ts";
import { toolCatalog } from "./core/tools/builtin/index.ts";
import { startRepl } from "./core/cli/repl.ts";
import { FunctionCallAgent } from "./stages/01-function-call/agent.ts";
import { ReActAgent } from "./stages/02-react/agent.ts";
import { PlanExecuteAgent } from "./stages/03-plan-and-execute/agent.ts";
import { ReplanAgent } from "./stages/04-replan/agent.ts";
import { ReflectionAgent } from "./stages/05-reflection/agent.ts";
import { MahjongTableAgent } from "./stages/07-multi-agent/agent.ts";
import { WuxiaDramaAgent } from "./stages/08-wuxia/agent.ts";

/**
 * 项目级"组合入口"（composition root）：把多个 stage 的 agent 组装到
 * core 的通用 REPL 上，用 /mode 在它们之间切换，方便同一会话对照不同实现。
 *
 * 注意：REPL 的所有机制都在 core（core/cli/repl.ts）。这里只是"接线"——
 * 每个 stage 自己也能通过各自的 run.ts 独立启动交互（bun run s1 / s2）。
 *
 *   bun run cli
 *   bun run cli --mode react
 */
function parseInitialMode(): string {
  const argv = process.argv.slice(2);
  const idx = argv.indexOf("--mode");
  return idx >= 0 ? argv[idx + 1] ?? "fc" : "fc";
}

async function main() {
  // 组合入口作为"全能力"演练场，直接启用整个工具目录；
  // 单独跑某个 stage 时，则由该 stage 的 run.ts 自行挑选工具。
  const client = new LLMClient();
  const tools = new ToolRegistry(toolCatalog);

  await startRepl({
    title: "Learn Agent",
    initialMode: parseInitialMode(),
    modes: [
      { name: "fc", label: "Function Call", agent: new FunctionCallAgent({ client, tools }) },
      { name: "react", label: "ReAct", agent: new ReActAgent({ client, tools }) },
      { name: "plan", label: "Plan-and-Execute", agent: new PlanExecuteAgent({ client, tools }) },
      { name: "replan", label: "Replan", agent: new ReplanAgent({ client, tools }) },
      { name: "reflection", label: "Reflection", agent: new ReflectionAgent({ client, tools }) },
      { name: "mahjong", label: "Mahjong 麻将桌", agent: new MahjongTableAgent({ client }) },
      { name: "wuxia", label: "Wuxia 武侠场景", agent: new WuxiaDramaAgent({ client }) },
    ],
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
