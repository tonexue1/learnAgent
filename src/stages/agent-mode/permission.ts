/**
 * 权限模型：这是 "agent 模式" 的核心。
 *
 * 借鉴 opencode 的设计——一个 agent 不是一段新的循环代码，而是一份声明式档案，
 * 其中最关键的就是「每个工具的权限」。同一个执行循环，套上不同的权限档案，
 * 就得到行为迥异的 agent（例如全权限的 build vs 只读的 plan）。
 */

/**
 * 单个工具的权限：
 * - allow：直接执行。
 * - ask  ：执行前需人工确认（本阶段为聚焦"只读 vs 全权限"，暂按 deny 处理，仅保留类型占位）。
 * - deny ：禁止执行；该工具甚至不会暴露给模型（从源头杜绝）。
 */
export type Permission = "allow" | "ask" | "deny";

/**
 * 权限表：一个默认档位 + 按工具名覆盖。
 * 例如只读档：{ default: "allow", rules: { bash: "deny", write_file: "deny", edit_file: "deny" } }
 */
export interface PermissionTable {
  /** 未在 rules 中显式列出的工具，采用此默认权限。 */
  default: Permission;
  /** 按工具名覆盖默认权限。 */
  rules?: Record<string, Permission>;
}

/** 查某个工具在给定权限表下的权限。纯函数，便于单测。 */
export function resolvePermission(table: PermissionTable, toolName: string): Permission {
  return table.rules?.[toolName] ?? table.default;
}

/** 该工具是否允许被"暴露给模型"（deny 的工具连 schema 都不喂给模型）。 */
export function isToolExposed(table: PermissionTable, toolName: string): boolean {
  return resolvePermission(table, toolName) !== "deny";
}
