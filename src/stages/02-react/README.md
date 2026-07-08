# 阶段 02 · ReAct（Reason + Act）

## 这是什么

ReAct = **Reasoning + Acting**。不依赖 API 的原生 Function Call，而是用 **Prompt** 约束模型按固定文本格式，把"推理"和"行动"交替输出，我们自己解析并执行工具。

## 输出格式约定

```
Thought: 我需要先计算 (123+456)*2
Action: calculator
Action Input: {"expression": "(123+456)*2"}
```

系统执行工具后，把结果作为下一轮输入喂回：

```
Observation: 1158
```

如此循环，直到模型给出：

```
Thought: 我已经知道答案
Final Answer: 结果是 1158
```

## 循环逻辑

```
1. System Prompt 里写清格式 + 可用工具清单
2. 请求模型 -> 得到一段文本
3. 解析文本 (parser.ts):
   - Final Answer -> 结束
   - Action + Action Input -> 执行工具, 把 Observation 作为 user 消息喂回, 回到步骤 2
   - 格式不对 -> 要求模型纠正格式
4. maxSteps 兜底
```

对应代码：循环在 [agent.ts](agent.ts)，解析在 [parser.ts](parser.ts)。

## 关键点

- **控制权在我们**：工具的调用由我们解析模型文本得到，而不是 API 协议层。
- **格式脆弱性**：模型可能不按格式输出，所以需要 `invalid` 分支要求它纠正——这是 Prompt 式方案的固有成本。
- **可移植性**：即使模型/接口不支持原生工具，也能跑 ReAct，这是它的价值。

## 运行

`run.ts` 是本阶段的集成入口：构造 `ReActAgent` 并交给 core 的通用 REPL（`core/cli/repl.ts`）。

```bash
bun run s2                       # 交互式，启动后可一直输入
bun run s2 "计算 (12+3)*4 现在几点"  # 传入问题则一次性问答后退出
```

## 对照阶段 01

| 维度 | 01 Function Call | 02 ReAct |
| --- | --- | --- |
| 工具协议 | API 原生 tool_calls | 纯 Prompt 文本约定 |
| 解析 | 无需手写 | 自己写正则解析 |
| 稳定性 | 高（结构化） | 依赖模型遵守格式 |
| 适用 | 支持 FC 的模型 | 任意模型 |
