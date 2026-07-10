import { describe, expect, test } from "bun:test";
import { MahjongGame } from "../src/stages/07-multi-agent/game.ts";
import type { Tile } from "../src/stages/07-multi-agent/tiles.ts";

/** 统计牌局里所有可见位置的牌总数（手牌+碰+牌河+牌墙），应恒为 108。 */
function totalTiles(game: MahjongGame): number {
  let n = game.wallRemaining();
  for (const s of game.seats) {
    n += s.hand.length;
    n += s.discards.length;
    n += s.melds.length * 3; // 每个碰=3 张（2 张暗 + 1 张来牌）
  }
  return n;
}

describe("MahjongGame 引擎", () => {
  test("发牌后每家 13 张，牌墙 = 108 - 52", () => {
    const game = new MahjongGame({ seed: 7 });
    for (const s of game.seats) expect(s.hand.length).toBe(13);
    expect(game.wallRemaining()).toBe(108 - 13 * 4);
    expect(totalTiles(game)).toBe(108);
  });

  test("同一种子发牌可复现", () => {
    const a = new MahjongGame({ seed: 123 });
    const b = new MahjongGame({ seed: 123 });
    expect(a.seats[0]!.hand).toEqual(b.seats[0]!.hand);
    expect(a.seats[3]!.hand).toEqual(b.seats[3]!.hand);
  });

  test("确定性对局（总打摸到的牌，无人碰）必然终局，且牌数守恒", () => {
    const game = new MahjongGame({ seed: 42 });
    let seat = 0;
    let turns = 0;
    while (!game.isOver() && turns < 1000) {
      turns++;
      const drawn: Tile | null = game.drawFor(seat);
      if (drawn === null) {
        game.declareDraw();
        break;
      }
      if (game.canSelfWin(seat)) {
        game.declareWin(seat, drawn, true);
        break;
      }
      expect(game.discardFrom(seat, drawn)).toBe(true);
      expect(totalTiles(game)).toBe(108); // 每一步都守恒
      seat = game.nextSeat(seat);
      game.current = seat;
    }
    expect(game.isOver()).toBe(true);
    expect(totalTiles(game)).toBe(108);
  });

  test("碰牌：亮出刻子并转为当前出牌人", () => {
    const game = new MahjongGame({ seed: 1 });
    // 构造：座位 1 手里塞两张 5m，座位 0 打出 5m
    game.seats[1]!.hand.push("5m" as Tile, "5m" as Tile);
    game.discardFrom(0, game.seats[0]!.hand[0]!); // 先随便打一张以设置 last
    // 手动把 last 设为 5m 来自座位 0
    (game as unknown as { last: { seat: number; tile: Tile } }).last = { seat: 0, tile: "5m" as Tile };
    expect(game.canPongBy(1)).toBe(true);
    expect(game.pongBy(1)).toBe(true);
    expect(game.current).toBe(1);
    expect(game.meldCount(1)).toBe(1);
    expect(game.seats[1]!.melds[0]!.tile).toBe("5m");
  });
});
