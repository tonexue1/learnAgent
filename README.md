# 渐进式 Agent 学习项目

基于 **Bun + TypeScript** 的渐进式 AI Agent 学习项目。按阶段递进实现主流 Agent 设计模式，每个阶段独立可跑、带讲解，复杂度逐级叠加。所有阶段共享一套稳定的 `core`（LLM 客户端、工具抽象、日志）。

## 设计理念

- **渐进式**：从最简单的 Function Call 循环开始，一步步到 ReAct、Plan-Execute、Replan 等模式。
- **可对照**：不同模式共享同一套工具与 LLM 客户端，方便横向对比差异。
- **不过度工程化**：上下文管理、会话管理等横切复杂机制刻意留到基础 loop 跑顺后再引入。

## 阶段路线图

| 阶段 | 模式 | 状态 |
| --- | --- | --- |
| 01 | Function Call（原生工具调用循环） | 已实现 |
| 02 | ReAct（Thought/Action/Observation） | 已实现 |
| 03 | Plan & Execute（先规划再执行） | 已实现 |
| 04 | Replan（执行中动态重规划） | 已实现 |
| 05 | Reflection / Reflexion（自我反思修正） | 已实现 |
| 06 | Routing / Handoff（路由到子任务/子 Agent） | 规划中 |
| 07 | Multi-Agent（多角色协作 · 麻将桌场景） | 已实现 |
| 08 | Multi-Agent（武侠场景 · 导演调度，无固定行动规则） | 已实现 |
| 横切 | 上下文管理 / 会话管理 / 长期记忆 | 规划中 |

## 快速开始

1. 安装依赖：

```bash
bun install
```

2. 配置环境变量（复制并填写）：

```bash
cp .env.example .env
# 编辑 .env, 填入 OPENAI_BASE_URL / OPENAI_API_KEY / OPENAI_MODEL
```

3. 启动交互式命令行（推荐，类似 Claude Code，可一直输入连续对话）：

```bash
bun run cli                # 默认 Function Call 模式
bun run cli --mode react   # 以 ReAct 模式启动
```

启动后可直接输入问题，多轮对话保留上下文。支持斜杠命令：

```
/help          查看帮助
/mode fc       切换到 Function Call 模式
/mode react    切换到 ReAct 模式
/mode          查看当前模式
/clear         清空会话历史（开新话题）
/exit, /quit   退出（也可 Ctrl+C / Ctrl+D）
```

4. 或运行单阶段的一次性示例脚本：

```bash
bun run s1   # 阶段 01: Function Call
bun run s2   # 阶段 02: ReAct
bun run s3   # 阶段 03: Plan-and-Execute
bun run s4   # 阶段 04: Replan
bun run s5   # 阶段 05: Reflection
bun run s7   # 阶段 07: Multi-Agent 麻将桌 (可加种子, 如 bun run s7 42)
bun run s8   # 阶段 08: Multi-Agent 武侠场景 (可加开场, 如 bun run s8 "雨夜蒙面人踹开客栈门")
bun run agent # Agent 模式: build(全权限) / plan(只读), /mode 切换
```

5. 运行单元测试（无需 API Key）：

```bash
bun test
```

## 目录结构

```
src/
  cli.ts                # 组合入口(composition root): 把多个 stage 拼进一个多模式 REPL
  core/                 # 跨阶段复用的基础设施
    agent.ts            # Agent 接口(core 与 stage 的契约): send() / reset()
    config.ts           # 环境变量
    cli/repl.ts         # 通用交互式 REPL, 只依赖 Agent 接口, 不认识具体 stage
    llm/                # OpenAI 兼容客户端 + 类型
    tools/              # 工具抽象 / 注册表 / 内置工具
    logger.ts           # 步骤级日志
  stages/
    01-function-call/   # 原生 Function Call 循环 (agent.ts + run.ts 集成)
    02-react/           # Prompt 式 ReAct 循环 (agent.ts + parser.ts + run.ts 集成)
    03-plan-and-execute/# 先规划再执行 (planner.ts + executor.ts + agent.ts + run.ts)
    04-replan/          # 动态重规划 (replanner.ts + agent.ts, 复用 03 的 planner/executor)
    05-reflection/      # 自我反思修正 (actor.ts + reflector.ts + agent.ts)
    07-multi-agent/     # 多 agent 麻将桌: 确定性引擎(环境)+4个性格玩家 (tiles/rules/game/player/agent)
    08-wuxia/           # 多 agent 武侠场景: 导演调度(软规则)+动态生成人物 (scene/character/director/agent)
    agent-mode/         # Agent 模式: 同一循环+不同"提示词+权限档案" (借鉴 opencode 的 build/plan)
tests/                  # 纯逻辑单元测试
```

### 分层与职责

- **stage 的区别只在 agent loop 策略**：每个 stage 的 `agent.ts` 实现 `core/agent.ts` 的 `Agent` 接口（`send()` / `reset()`），差异在于循环怎么推理、怎么调工具、怎么收敛。
- **core 提供共享能力**：LLM 客户端、工具目录、日志，以及通用交互式 REPL（`core/cli/repl.ts`，只依赖 `Agent` 接口）。
- **工具能力由 stage 指定**：`core/tools/builtin` 只是"工具目录（catalog）"，提供 `calculatorTool` / `datetimeTool` / `bashTool` 等；每个 stage 的 `run.ts` 从目录中**按需挑选**要启用的工具（`new ToolRegistry([...])`），可自由增减。
- **集成在各 stage 的 `run.ts`**：由它构造自己的 agent、挑选工具并交给 core 的 REPL 启动。因此新增一个 stage 只需加 `stages/xx-*/`，通常不改动 core 与其他 stage。
- **`src/cli.ts` 是可选的组合入口**：把现有 stage 拼进一个多模式 REPL，用 `/mode` 对照切换；它是"接线"，机制都在 core。

> 各 Agent 内部保留会话历史实现连续对话；未来的"上下文管理"阶段会把这块历史管理从 agent 里抽成可替换组件。

每个阶段目录下都有独立的 `README.md` 讲解该模式。
