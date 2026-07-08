# 阶段 04 · Replan（动态重规划）

## 这是什么

在阶段 03 Plan-and-Execute 的基础上，增加一个**重规划环节**：计划不再是开头一次定死的，每执行完一步，都根据最新结果决定接下来怎么走。

- **Plan**：先给出初始计划。
- **Execute**：执行当前步骤（可用工具）。
- **Replan**：每步之后判断 —— `continue`（按原计划继续）/ `replan`（改写剩余步骤）/ `finish`（信息够了，提前结束）。
- **Synthesize**：汇总产出最终答案。

## 为什么需要它

Plan-and-Execute 的软肋：计划是"开头拍脑袋"定的，一旦执行中某步失败、或冒出计划外的信息，它只会闷头把过时的计划走完。Replan 让 Agent 具备**执行期的自适应能力**，更接近真实场景的鲁棒性。

## 流程

```mermaid
flowchart TD
  goal["用户目标"] --> plan["初始规划"]
  plan --> exec["执行当前步骤(可用工具)"]
  exec --> replan{"重规划决策"}
  replan -->|"continue"| next{"还有剩余步骤?"}
  replan -->|"replan: 改写剩余步骤"| next
  replan -->|"finish"| syn["综合"]
  next -->|"是"| exec
  next -->|"否"| syn
  syn --> answer["最终答案"]
```

对应代码：编排在 [agent.ts](agent.ts)，重规划决策在 [replanner.ts](replanner.ts)（含可测的 `parseReplan`）。规划器与单步执行器**复用自阶段 03**（`Planner` / `Executor`）——这正体现了"Replan = Plan-and-Execute + 重规划"。

## 与阶段 03 的对比

| | 03 Plan-and-Execute | 04 Replan |
| --- | --- | --- |
| 计划 | 开头一次定死 | 每步后可动态调整 |
| 应对失败/新信息 | 无法调整，走完过时计划 | 即时改写剩余步骤或提前结束 |
| 代价 | 每任务 1 次规划调用 | 每步额外 1 次重规划调用 |
| 适用 | 步骤明确、环境稳定 | 环境不确定、可能出错 |

## 运行

```bash
bun run s4                                        # 交互式
bun run s4 "查一下项目测试是否全绿；如果有失败就找出是哪个用例"   # 一次性
```

上面这个例子很适合触发重规划：先跑测试，若发现失败，剩余计划会被改写成"定位失败用例"。
