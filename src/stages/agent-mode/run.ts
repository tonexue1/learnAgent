import { LLMClient } from "../../core/llm/client.ts";
import type { Tool } from "../../core/tools/types.ts";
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
import { AgentModeAgent } from "./agent.ts";
import { builtinProfiles } from "./profile.ts";

/**
 * Agent 模式集成入口。
 *
 *   bun run src/stages/agent-mode/run.ts                # 交互式，/mode build|plan 切换
 *   bun run src/stages/agent-mode/run.ts "你的问题"      # 一次性问答（默认 build 档）
 *   bun run src/stages/agent-mode/run.ts --plan "问题"   # 一次性问答（plan 只读档）
 *
 * 这里给同一批工具，构造 build / plan 两个 agent——它们共享循环，只在
 * 「系统提示词 + 工具权限」上不同，正是 opencode "agent 模式" 的最小复刻。
 */

/** 本阶段提供给 agent 的完整工具目录；具体放行哪些由各档案的权限决定。 */
const tools: Tool[] = [
  calculatorTool as Tool,
  datetimeTool as Tool,
  bashTool as Tool,
  readFileTool as Tool,
  writeFileTool as Tool,
  editFileTool as Tool,
];

async function main() {
  const client = new LLMClient();

  const args = process.argv.slice(2);
  const wantPlan = args.includes("--plan");
  const wantBuild = args.includes("--build");
  const question = args.filter((a) => a !== "--plan" && a !== "--build").join(" ").trim();

  if (question) {
    const profile = wantPlan
      ? builtinProfiles.find((p) => p.name === "plan")!
      : builtinProfiles.find((p) => p.name === "build")!;
    void wantBuild;
    logger.info(`问题: ${question}`);
    const agent = new AgentModeAgent({ client, tools, profile });
    await agent.run(question);
    return;
  }

  await startRepl({
    title: "Agent 模式 · build / plan",
    modes: builtinProfiles.map((profile) => ({
      name: profile.name,
      label: profile.label,
      agent: new AgentModeAgent({ client, tools, profile }),
    })),
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
