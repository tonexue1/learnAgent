import type { PermissionTable } from "./permission.ts";

/**
 * Agent 档案（profile）：一个具名 agent 的声明式定义。
 *
 * 对照 opencode：它的 agent 就是这样一份配置（name / prompt / permission / ...），
 * 套在同一个循环上。这里做最小可用子集——聚焦「系统提示词 + 工具权限」这两项差异，
 * 其余（model/temperature/subagent/task 调度等）刻意不引入。
 */
export interface AgentProfile {
  /** 唯一标识，用于 REPL 的 /mode 切换。 */
  name: string;
  /** 展示用标签。 */
  label: string;
  /** 一句话说明该 agent 的定位与适用场景。 */
  description: string;
  /** 该 agent 专属的 system 提示词。 */
  prompt: string;
  /** 工具权限档案——决定哪些工具可用、哪些被禁。 */
  permission: PermissionTable;
  /** 该 agent 的最大工具调用轮数。 */
  maxSteps?: number;
}

/**
 * build：默认的全权限开发型 agent。所有工具都 allow。
 * 对应真实开发场景——既能读也能改、能跑命令。
 */
export const buildProfile: AgentProfile = {
  name: "build",
  label: "Build（全权限）",
  description: "全权限开发型 agent：可读文件、可写/改文件、可执行命令。适合真正动手改代码。",
  prompt: [
    "你是一个全权限的开发助手（build agent）。",
    "你可以读写文件、执行 shell 命令、做计算与查时间。",
    "当需要获取信息或修改工作区时，主动调用合适的工具，不要凭空编造结果。",
    "完成后用简洁的话给出结论。",
  ].join("\n"),
  permission: { default: "allow" },
  maxSteps: 10,
};

/**
 * plan：只读的分析/规划型 agent。
 * 借鉴 opencode 的 plan agent——把"改动类"工具设为 deny：这些工具根本不会
 * 暴露给模型，从源头保证它只能观察、分析、规划，改不了任何东西。
 */
export const planProfile: AgentProfile = {
  name: "plan",
  label: "Plan（只读）",
  description: "只读分析型 agent：可读文件、可计算/查时间，但禁止写文件、改文件、执行命令。适合探索陌生代码库、做方案而不改动。",
  prompt: [
    "你是一个只读的分析与规划助手（plan agent）。",
    "你可以读取文件、做计算、查时间，但【不能】写文件、改文件或执行命令——这些能力已被禁用。",
    "你的职责是：分析现状、解释代码、给出建议或分步计划，而不是实际改动工作区。",
    "如果用户要求你修改文件或执行命令，请说明当前处于只读模式，并改为给出应当怎么做的方案。",
  ].join("\n"),
  permission: {
    default: "allow",
    rules: {
      bash: "deny",
      write_file: "deny",
      edit_file: "deny",
    },
  },
  maxSteps: 10,
};

/** 内置档案清单。 */
export const builtinProfiles: AgentProfile[] = [buildProfile, planProfile];
