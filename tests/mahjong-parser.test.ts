import { describe, expect, test } from "bun:test";
import {
  parseTurnDecision,
  parseClaimDecision,
} from "../src/stages/07-multi-agent/player.ts";
import type { Tile } from "../src/stages/07-multi-agent/tiles.ts";

const H = (s: string): Tile[] => s.split(/\s+/).filter(Boolean) as Tile[];

describe("parseTurnDecision", () => {
  const hand = H("1m 5m 9m 3s 7p");

  test("正常解析打牌与台词", () => {
    const d = parseTurnDecision('{"discard":"5m","say":"打你个措手不及"}', hand, "5m");
    expect(d.discard).toBe("5m");
    expect(d.say).toBe("打你个措手不及");
  });

  test("被文字包裹的 JSON 也能解析", () => {
    const d = parseTurnDecision('好，我决定：\n{"discard":"9m","say":"稳一点"}', hand, "9m");
    expect(d.discard).toBe("9m");
  });

  test("非法/不在手里的牌回退为刚摸到的牌", () => {
    const d = parseTurnDecision('{"discard":"6p","say":"乱说"}', hand, "3s");
    expect(d.discard).toBe("3s");
  });

  test("完全无法解析时回退为手里最后一张（排序后）", () => {
    const d = parseTurnDecision("模型胡言乱语", hand, null);
    // 排序后最后一张为 7p
    expect(d.discard).toBe("7p");
    expect(d.say).toBe("(不说话)");
  });
});

describe("parseClaimDecision", () => {
  test("布尔 true", () => {
    expect(parseClaimDecision('{"claim":true,"say":"碰!"}').claim).toBe(true);
  });

  test("字符串 yes/碰/胡 视为响应", () => {
    expect(parseClaimDecision('{"claim":"碰","say":"来"}').claim).toBe(true);
    expect(parseClaimDecision('{"claim":"yes"}').claim).toBe(true);
  });

  test("false 或无法解析默认不响应", () => {
    expect(parseClaimDecision('{"claim":false}').claim).toBe(false);
    expect(parseClaimDecision("没有 JSON").claim).toBe(false);
  });
});
