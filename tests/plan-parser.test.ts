import { describe, expect, test } from "bun:test";
import { parsePlan } from "../src/stages/03-plan-and-execute/planner.ts";

describe("parsePlan", () => {
  test("解析纯 JSON 数组", () => {
    const steps = parsePlan('["第一步 获取时间", "第二步 计算", "第三步 汇总"]');
    expect(steps).toEqual(["第一步 获取时间", "第二步 计算", "第三步 汇总"]);
  });

  test("解析被 ```json 包裹的数组", () => {
    const text = '好的，这是计划：\n```json\n["A", "B"]\n```';
    expect(parsePlan(text)).toEqual(["A", "B"]);
  });

  test("忽略数组中的非字符串项与空白项", () => {
    const steps = parsePlan('["  做事  ", 123, "", "再做一件"]');
    expect(steps).toEqual(["做事", "再做一件"]);
  });

  test("JSON 失败时退化为按行解析编号列表", () => {
    const text = "1. 读取文件\n2、计算行数\n- 生成报告";
    expect(parsePlan(text)).toEqual(["读取文件", "计算行数", "生成报告"]);
  });

  test("完全无内容返回空数组", () => {
    expect(parsePlan("   \n  ")).toEqual([]);
  });
});
