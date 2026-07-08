# 阶段 01 · Function Call（原生工具调用循环）

## 这是什么

最基础的 Agent 形态：利用 LLM 提供方的**原生 Function Call 能力**，让模型自己决定何时调用工具、调用哪个、传什么参数。我们只负责在本地执行工具并把结果回填。

## 循环逻辑

```
1. 发送 messages + tools schema 给模型
2. 模型返回:
   - 有 tool_calls  -> 本地执行每个工具, 把结果作为 role:"tool" 消息回填, 回到步骤 1
   - 无 tool_calls  -> 这就是最终答案, 结束
3. 用 maxSteps 兜底, 防止无限循环
```

对应代码见 [agent.ts](agent.ts) 的 `FunctionCallAgent.run()`。

## 关键点

- **控制权在模型**：要不要用工具、用哪个、参数是什么，都由模型输出的 `tool_calls` 决定。
- **消息回填格式**：工具结果必须以 `role:"tool"` + `tool_call_id`（对应模型那次调用的 id）的形式写回历史，模型才能把结果和调用对上。
- **多工具/多轮**：模型可以在一步里请求多个工具，也可以分多步逐个调用。

## 运行

`run.ts` 是本阶段的集成入口：构造 `FunctionCallAgent` 并交给 core 的通用 REPL（`core/cli/repl.ts`）。

```bash
bun run s1                       # 交互式，启动后可一直输入
bun run s1 "计算 (12+3)*4 现在几点"  # 传入问题则一次性问答后退出
```

## 与阶段 02（ReAct）的区别

本阶段依赖 API 的原生工具协议，代码干净但"黑盒"。阶段 02 用纯 Prompt 手写 ReAct 循环，自己解析模型输出的 `Action`，能看清没有原生工具支持时该怎么做。

结论：
实现正确的FC能提供必要的数据给AI
