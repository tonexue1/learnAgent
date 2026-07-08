import { $ } from "bun";
import type { Tool } from "../types.ts";

/**
 * 一条危险命令规则：命中 pattern 即拒绝，reason 说明原因。
 */
export interface DenyRule {
  pattern: RegExp;
  reason: string;
}

/**
 * 默认危险命令黑名单。目标是拦住"灾难性"操作，而不是所有有风险的命令，
 * 因此像 `rm -f 单个文件` 这类常见操作不拦，只拦递归删除、磁盘写入、关机、
 * 远程管道执行等真正危险的模式。可通过 createBashTool 覆盖或扩展。
 */
export const DEFAULT_DENY_RULES: DenyRule[] = [
  { pattern: /:\s*\|\s*:\s*&/, reason: "疑似 fork 炸弹" },
  { pattern: /\brm\s+-[a-zA-Z]*r/i, reason: "递归删除 (rm -r/-rf)" },
  { pattern: /\b(rd|rmdir)\s+\/s/i, reason: "Windows 递归删除目录 (rd /s)" },
  { pattern: /\bdel\s+\/[a-z]*s/i, reason: "Windows 递归删除文件 (del /s)" },
  { pattern: /\bformat\s+[a-z]:/i, reason: "格式化磁盘" },
  { pattern: /\bmkfs\b/i, reason: "创建文件系统 (mkfs)" },
  { pattern: /\bdd\b[^\n]*\bof=/i, reason: "dd 写入设备/文件" },
  { pattern: /(>|of=)\s*\/dev\/(sd|nvme|hd|disk)/i, reason: "写入原始磁盘设备" },
  { pattern: /\b(shutdown|reboot|halt|poweroff)\b/i, reason: "关机/重启" },
  { pattern: /\binit\s+[06]\b/, reason: "切换 runlevel 关机/重启" },
  {
    pattern:
      /(curl|wget|iwr|invoke-webrequest)\b[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh|iex|invoke-expression|powershell|pwsh)\b/i,
    reason: "下载并直接执行远程脚本 (管道到 shell)",
  },
  { pattern: /\bchmod\s+-R\b[^\n]*\s\/(?:\s|$)/i, reason: "对根目录递归改权限" },
  { pattern: /\bchown\s+-R\b[^\n]*\s\/(?:\s|$)/i, reason: "对根目录递归改属主" },
];

export interface CommandCheck {
  blocked: boolean;
  reason?: string;
}

/** 检查命令是否命中黑名单。命中则返回 blocked + 原因。 */
export function checkCommand(
  command: string,
  rules: DenyRule[] = DEFAULT_DENY_RULES,
): CommandCheck {
  for (const rule of rules) {
    if (rule.pattern.test(command)) {
      return { blocked: true, reason: rule.reason };
    }
  }
  return { blocked: false };
}

export interface BashToolOptions {
  /** 关闭危险命令防护（默认 false，即开启防护）。 */
  allowUnsafe?: boolean;
  /** 完全替换默认黑名单。 */
  denyRules?: DenyRule[];
  /** 在默认黑名单之外追加规则。 */
  extraDenyRules?: DenyRule[];
  /** 输出截断上限（字符数）。 */
  maxOutput?: number;
}

/**
 * 创建一个 bash 工具。默认开启危险命令防护。
 *
 * 使用 Bun 内置 Shell（`$`）执行，跨平台类 bash 语法，Windows 无需安装 bash。
 * 说明：可执行命令的工具在真实产品中应配合沙箱/白名单/人工确认，这里以黑名单
 * 做最小防护，重点是演示"工具层的安全边界"这一工程概念。
 */
export function createBashTool(options: BashToolOptions = {}): Tool<{ command: string }> {
  const maxOutput = options.maxOutput ?? 4000;
  const rules = options.denyRules ?? [
    ...DEFAULT_DENY_RULES,
    ...(options.extraDenyRules ?? []),
  ];

  const clip = (text: string): string =>
    text.length <= maxOutput
      ? text
      : `${text.slice(0, maxOutput)}\n...(输出过长，已截断 ${text.length - maxOutput} 字符)`;

  return {
    name: "bash",
    description:
      "执行一条 shell 命令并返回 stdout/stderr 与退出码。基于 Bun 内置 Shell，跨平台类 bash 语法，支持 && 与管道。例如: echo hello、ls、git status。出于安全，部分危险命令（递归删除、关机、磁盘写入、远程脚本管道执行等）会被拒绝。",
    parameters: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "要执行的完整命令行，例如 'ls -la' 或 'echo hi && echo bye'",
        },
      },
      required: ["command"],
    },
    async execute({ command }) {
      if (typeof command !== "string" || command.trim() === "") {
        throw new Error("command 不能为空");
      }

      if (!options.allowUnsafe) {
        const check = checkCommand(command, rules);
        if (check.blocked) {
          // 返回而不是抛出：把拒绝原因作为 observation 反馈给模型，让它换个安全做法。
          return `已拒绝执行：命令命中危险规则（${check.reason}）。如确需执行，请改用更安全的命令。`;
        }
      }

      const res = await $`${{ raw: command }}`.nothrow().quiet();
      const stdout = res.stdout.toString().trim();
      const stderr = res.stderr.toString().trim();

      const parts: string[] = [`exit code: ${res.exitCode}`];
      if (stdout) parts.push(`stdout:\n${clip(stdout)}`);
      if (stderr) parts.push(`stderr:\n${clip(stderr)}`);
      if (!stdout && !stderr) parts.push("(无输出)");
      return parts.join("\n");
    },
  };
}

/** 默认 bash 工具实例（开启危险命令防护）。 */
export const bashTool: Tool<{ command: string }> = createBashTool();
