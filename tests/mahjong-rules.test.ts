import { describe, expect, test } from "bun:test";
import { canWin, canWinOnTile, canPong, waitingTiles } from "../src/stages/07-multi-agent/rules.ts";
import type { Tile } from "../src/stages/07-multi-agent/tiles.ts";

const H = (s: string): Tile[] => s.split(/\s+/).filter(Boolean) as Tile[];

describe("canWin", () => {
  test("标准胡：4 顺子 + 1 将", () => {
    // 123m 456m 789m 123s 99p
    expect(canWin(H("1m 2m 3m 4m 5m 6m 7m 8m 9m 1s 2s 3s 9p 9p"))).toBe(true);
  });

  test("刻子 + 顺子混合胡", () => {
    // 111m 999m 123s 789p 55p
    expect(canWin(H("1m 1m 1m 9m 9m 9m 1s 2s 3s 7p 8p 9p 5p 5p"))).toBe(true);
  });

  test("差一张不能胡", () => {
    expect(canWin(H("1m 2m 3m 4m 5m 6m 7m 8m 9m 1s 2s 3s 9p 5p"))).toBe(false);
  });

  test("七个孤立对子（无法凑面子）不能胡", () => {
    // 1/4/7 相隔 3，凑不出顺子，也没有刻子 → 标准牌型不能胡（v1 不含七对）
    expect(canWin(H("1m 1m 4m 4m 7m 7m 1s 1s 4s 4s 7s 7s 1p 1p"))).toBe(false);
  });

  test("连续对子其实可拆成顺子能胡（易被误判）", () => {
    // 11 22 33 44 55 66 77 = 123 123 456 456 + 77 将
    expect(canWin(H("1m 1m 2m 2m 3m 3m 4m 4m 5m 5m 6m 6m 7m 7m"))).toBe(true);
  });

  test("带一个亮明的碰（exposedMelds=1），暗牌 3 面子+将", () => {
    // 暗牌 11 张：123m 456m 789m 55p，外加已碰 1 副
    expect(canWin(H("1m 2m 3m 4m 5m 6m 7m 8m 9m 5p 5p"), 1)).toBe(true);
  });

  test("张数不匹配直接为 false", () => {
    expect(canWin(H("1m 2m 3m"))).toBe(false);
  });
});

describe("canWinOnTile", () => {
  test("点炮：差 3m 时来 3m 可胡", () => {
    const concealed = H("1m 2m 4m 5m 6m 7m 8m 9m 1s 2s 3s 9p 9p");
    expect(canWinOnTile(concealed, 0, "3m")).toBe(true);
    expect(canWinOnTile(concealed, 0, "5s")).toBe(false);
  });
});

describe("canPong", () => {
  test("手里两张相同可碰", () => {
    expect(canPong(H("5m 5m 3s"), "5m")).toBe(true);
  });
  test("只有一张不能碰", () => {
    expect(canPong(H("5m 3s 7p"), "5m")).toBe(false);
  });
});

describe("waitingTiles", () => {
  test("单钓将：听那张对子牌", () => {
    // 123m 456m 789m 123s + 单张 9p，听 9p
    const waits = waitingTiles(H("1m 2m 3m 4m 5m 6m 7m 8m 9m 1s 2s 3s 9p"));
    expect(waits).toContain("9p");
  });

  test("两面听：45m 听 3m/6m", () => {
    // 4m5m + 三副完整面子 + 将： 4m5m 111s 999s 123p 77p → 听 3m/6m
    const waits = waitingTiles(H("4m 5m 1s 1s 1s 9s 9s 9s 1p 2p 3p 7p 7p"));
    expect(new Set(waits)).toEqual(new Set(["3m", "6m"]));
  });
});
