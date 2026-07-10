# Agent 模式（build / plan）

> 借鉴 [opencode](https://opencode.ai/docs/agents/) 的 agent 设计，**只搬「agent 模式」这一核心**：subagent、`@` 调用、Task 调度、session 父子树、compaction 等外围一律不引入。

## 这是什么

在 opencode 里，一个 "agent" 不是一段新的循环代码，而是一份**声明式档案（profile）**，套在**同一个**执行循环上。档案里最关键的两项是：

1. **系统提示词** —— 塑造该 agent 的角色与边界；
2. **工具权限** —— 每个工具是 `allow` / `ask` / `deny`。

内置两个 agent 就是靠这两项区分的：

| Agent | 系统提示词 | 工具权限 | 定位 |
| --- | --- | --- | --- |
| **build** | 全权限开发助手 | 全部 `allow` | 真正动手改代码 |
| **plan** | 只读分析助手 | `bash` / `write_file` / `edit_file` 设 `deny`，其余 `allow` | 探索代码、做方案而不改动 |

> 一句话本质：**循环不变，变的只是「系统提示词 + 工具权限档案」。**

## 关键设计：deny 的工具"不喂给模型"

`plan` 档案把改动类工具设为 `deny`。实现上，这些工具**连 schema 都不会传给模型**——模型根本看不到它们，也就无从调用。这是比"调用后再拒绝"更彻底的只读保证（`agent.ts` 里再兜一层 `runGated` 防漏网）。

```
buildProfile.permission = { default: "allow" }
planProfile.permission  = { default: "allow", rules: { bash: "deny", write_file: "deny", edit_file: "deny" } }
```

`ask`（执行前人工确认）在本阶段仅保留类型占位、暂按 `deny` 兜底，聚焦"只读 vs 全权限"的核心对比。

## 流程

```mermaid
flowchart TD
  profile["选择档案(build / plan)"] --> filter["按权限过滤工具<br/>deny 的不暴露给模型"]
  filter --> loop["Function Call 循环<br/>(与阶段 01 相同)"]
  loop --> call{"模型要调用工具?"}
  call -->|"否"| answer["最终答案"]
  call -->|"是"| gate{"权限门控"}
  gate -->|"allow"| exec["执行工具, 回填结果"]
  gate -->|"deny/ask"| refuse["拒绝并回填说明"]
  exec --> loop
  refuse --> loop
```

对应代码：权限模型 [permission.ts](permission.ts)（含可测的 `resolvePermission` / `isToolExposed`）、档案定义 [profile.ts](profile.ts)、执行循环 [agent.ts](agent.ts)。循环本体与[阶段 01 Function Call](../01-function-call/agent.ts) 一致——差异全在档案。

## 运行

```bash
bun run agent                                   # 交互式，默认 build 档
# 交互中用 /mode plan 切到只读档，/mode build 切回

bun run agent --plan "分析 src/cli.ts 的职责，并建议如何扩展一个新模式"   # 一次性(只读)
bun run agent "在项目根目录创建 hello.txt，内容为 hi"                    # 一次性(全权限)
```

**对照体验**：同一句"帮我把 README 里的路线图状态改一下"，`build` 会真的调 `edit_file` 改文件；`plan` 因为看不到 `edit_file`，只会给出"应该怎么改"的方案。这就是 agent 模式的价值——用一份档案约束同一个循环的能力边界。
