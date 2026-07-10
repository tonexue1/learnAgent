import { describe, expect, test } from "bun:test";
import {
  resolvePermission,
  isToolExposed,
  type PermissionTable,
} from "../src/stages/agent-mode/permission.ts";
import { buildProfile, planProfile } from "../src/stages/agent-mode/profile.ts";

describe("resolvePermission", () => {
  const table: PermissionTable = {
    default: "allow",
    rules: { bash: "deny", write_file: "ask" },
  };

  test("命中 rules 时取 rules 的值", () => {
    expect(resolvePermission(table, "bash")).toBe("deny");
    expect(resolvePermission(table, "write_file")).toBe("ask");
  });

  test("未命中 rules 时取 default", () => {
    expect(resolvePermission(table, "read_file")).toBe("allow");
    expect(resolvePermission({ default: "deny" }, "anything")).toBe("deny");
  });
});

describe("isToolExposed", () => {
  test("deny 的工具不暴露，其余暴露", () => {
    const table: PermissionTable = { default: "allow", rules: { bash: "deny" } };
    expect(isToolExposed(table, "bash")).toBe(false);
    expect(isToolExposed(table, "read_file")).toBe(true);
  });

  test("ask 也算暴露（会由门控进一步处理）", () => {
    expect(isToolExposed({ default: "ask" }, "read_file")).toBe(true);
  });
});

describe("内置档案", () => {
  test("build 全部放行", () => {
    for (const name of ["read_file", "write_file", "edit_file", "bash", "calculator"]) {
      expect(resolvePermission(buildProfile.permission, name)).toBe("allow");
    }
  });

  test("plan 禁用改动类工具，放行只读类", () => {
    expect(resolvePermission(planProfile.permission, "bash")).toBe("deny");
    expect(resolvePermission(planProfile.permission, "write_file")).toBe("deny");
    expect(resolvePermission(planProfile.permission, "edit_file")).toBe("deny");
    expect(resolvePermission(planProfile.permission, "read_file")).toBe("allow");
    expect(resolvePermission(planProfile.permission, "calculator")).toBe("allow");
    expect(resolvePermission(planProfile.permission, "datetime")).toBe("allow");
  });
});
