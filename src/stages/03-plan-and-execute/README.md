# 阶段 03 · Plan-and-Execute（先规划再执行）

## 这是什么

一种与 FC/ReAct **控制流本质不同**的模式：把"规划"和"执行"拆成两个阶段。

- **Plan（规划）**：先让规划器 LLM 一次性把目标拆成完整的有序步骤清单。
- **Execute（执行）**：按顺序逐个执行每个步骤，每步内部可调用工具，产出该步结果。
- **Synthesize（综合）**：汇总所有步骤结果，生成最终答案。

## 与 FC / ReAct 的关键区别

| | FC / ReAct | Plan-and-Execute |
| --- | --- | --- |
| 控制流 | 单循环，走一步看一步 | 两段式，先谋后动 |
| 何时决定"下一步" | 每次调用模型临时决定 | 开头一次性把所有步骤定好 |
| 全局视野 | 弱（容易走偏、绕圈） | 强（先有整体计划） |
| 可观察性 | 过程即结果 | 计划与执行分离，易调试 |
| 代价 | 简单 | 多一次规划调用；计划可能过时 → 见阶段 04 Replan |

这正是之前"FC 和 ReAct 看起来一样"的答案：它们本就是近亲，而 Plan-and-Execute 才是结构上真正不同的一档。

## 流程

```mermaid
flowchart TD
  goal["用户目标"] --> plan["Planner: 生成步骤清单"]
  plan --> loop["按顺序执行每个步骤"]
  loop --> exec["Executor: 单步执行(可调用工具)"]
  exec --> more{"还有步骤?"}
  more -->|"是"| loop
  more -->|"否"| syn["Synthesize: 汇总步骤结果"]
  syn --> answer["最终答案"]
```

对应代码：编排在 [agent.ts](agent.ts)，规划在 [planner.ts](planner.ts)（含可测的 `parsePlan`），单步执行在 [executor.ts](executor.ts)。

## 运行

```bash
bun run s3                                  # 交互式
bun run s3 "把 src 目录结构统计一下并写一份 summary.md"   # 一次性
```

## 局限（引出阶段 04）

计划是"开头一次性"定好的，如果执行中发现某步失败或前提变化，本模式不会改计划。**阶段 04 Replan** 会在执行中根据观察动态重新规划来解决这个问题。
