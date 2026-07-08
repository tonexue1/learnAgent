import type { Tool } from "../types.ts";

/**
 * 返回当前日期时间。演示一个无参数、有副作用（读取系统时钟）的工具。
 */
export const datetimeTool: Tool<{ timezone?: string }> = {
  name: "datetime",
  description: "获取当前的日期和时间。可选传入 IANA 时区名，如 Asia/Shanghai。",
  parameters: {
    type: "object",
    properties: {
      timezone: {
        type: "string",
        description: "IANA 时区名，例如 Asia/Shanghai。不传则用系统默认时区。",
      },
    },
    required: [],
  },
  execute({ timezone }) {
    const now = new Date();
    try {
      const formatted = new Intl.DateTimeFormat("zh-CN", {
        dateStyle: "full",
        timeStyle: "long",
        timeZone: timezone || undefined,
      }).format(now);
      return formatted;
    } catch {
      return `无效时区 "${timezone}"，当前 UTC 时间: ${now.toISOString()}`;
    }
  },
};
