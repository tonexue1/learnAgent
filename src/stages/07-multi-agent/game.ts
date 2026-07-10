import {
  type Tile,
  buildWall,
  shuffle,
  makeRng,
  sortTiles,
  removeTile,
} from "./tiles.ts";
import { canPong, canWin, canWinOnTile } from "./rules.ts";

/** 一个已亮明的面子（v1 只有碰=刻子）。 */
export interface ExposedMeld {
  kind: "pong";
  tile: Tile;
  /** 这张牌来自哪一家的弃牌。 */
  from: number;
}

/** 一个座位的状态。 */
export interface Seat {
  /** 暗牌（不含已亮明的面子）。 */
  hand: Tile[];
  /** 已亮明的面子。 */
  melds: ExposedMeld[];
  /** 自己打出去的牌河。 */
  discards: Tile[];
}

export interface LastDiscard {
  seat: number;
  tile: Tile;
}

/** 牌局结果：有人胡 / 流局。 */
export type GameResult =
  | { kind: "win"; seat: number; tile: Tile; selfDraw: boolean; from?: number }
  | { kind: "draw" };

export interface GameOptions {
  /** 随机种子；给定则整局可复现。 */
  seed?: number;
  /** 座位数，固定 4。 */
  seatCount?: number;
  /** 起手张数，默认 13。 */
  handSize?: number;
}

/** 给某个座位看的牌局视图（只暴露它合法可见的信息）。 */
export interface SeatView {
  seat: number;
  hand: Tile[];
  /** 所有座位已亮明的面子（公开信息）。 */
  melds: ExposedMeld[][];
  /** 所有座位的牌河（公开信息）。 */
  discards: Tile[][];
  wallRemaining: number;
  last: LastDiscard | null;
}

/**
 * 麻将牌局状态机：确定性、无 LLM、可复现（注入种子）。
 *
 * 它只提供机械的原子操作与查询；"谁在什么时候做什么决策"由编排层（agent.ts）
 * 结合玩家 agent 的选择来驱动。把环境与智能体解耦，是多 agent 系统的常见结构。
 */
export class MahjongGame {
  readonly seats: Seat[];
  private wall: Tile[];
  current = 0;
  last: LastDiscard | null = null;
  result: GameResult | null = null;

  constructor(opts: GameOptions = {}) {
    const seatCount = opts.seatCount ?? 4;
    const rng = opts.seed !== undefined ? makeRng(opts.seed) : Math.random;
    this.wall = shuffle(buildWall(), rng);
    this.seats = Array.from({ length: seatCount }, () => ({
      hand: [],
      melds: [],
      discards: [],
    }));
    const handSize = opts.handSize ?? 13;
    for (let s = 0; s < seatCount; s++) {
      for (let i = 0; i < handSize; i++) this.seats[s]!.hand.push(this.wall.pop()!);
      this.seats[s]!.hand = sortTiles(this.seats[s]!.hand);
    }
  }

  get seatCount(): number {
    return this.seats.length;
  }

  wallRemaining(): number {
    return this.wall.length;
  }

  meldCount(seat: number): number {
    return this.seats[seat]!.melds.length;
  }

  nextSeat(seat: number): number {
    return (seat + 1) % this.seatCount;
  }

  /** 当前玩家从牌墙摸一张；牌墙空则返回 null（流局信号）。 */
  drawFor(seat: number): Tile | null {
    if (this.wall.length === 0) return null;
    const t = this.wall.pop()!;
    this.seats[seat]!.hand.push(t);
    this.seats[seat]!.hand = sortTiles(this.seats[seat]!.hand);
    return t;
  }

  /** 某座位打出一张牌。返回是否合法（手里确有这张）。 */
  discardFrom(seat: number, t: Tile): boolean {
    if (!removeTile(this.seats[seat]!.hand, t)) return false;
    this.seats[seat]!.discards.push(t);
    this.last = { seat, tile: t };
    return true;
  }

  /** 某座位对最近弃牌是否可以碰。 */
  canPongBy(seat: number): boolean {
    if (!this.last || this.last.seat === seat) return false;
    return canPong(this.seats[seat]!.hand, this.last.tile);
  }

  /** 某座位对最近弃牌是否可以胡（点炮）。 */
  canWinOnDiscardBy(seat: number): boolean {
    if (!this.last || this.last.seat === seat) return false;
    return canWinOnTile(this.seats[seat]!.hand, this.meldCount(seat), this.last.tile);
  }

  /** 当前座位（刚摸完牌，14 张等价）能否自摸。 */
  canSelfWin(seat: number): boolean {
    return canWin(this.seats[seat]!.hand, this.meldCount(seat));
  }

  /** 某座位碰下最近弃牌：亮明刻子，成为当前出牌人。 */
  pongBy(seat: number): boolean {
    if (!this.canPongBy(seat)) return false;
    const t = this.last!.tile;
    removeTile(this.seats[seat]!.hand, t);
    removeTile(this.seats[seat]!.hand, t);
    this.seats[seat]!.melds.push({ kind: "pong", tile: t, from: this.last!.seat });
    this.current = seat;
    this.last = null;
    return true;
  }

  /** 记为有人胡牌，结束牌局。from 为点炮者座位（自摸时省略）。 */
  declareWin(seat: number, tile: Tile, selfDraw: boolean, from?: number): void {
    this.result = { kind: "win", seat, tile, selfDraw, from };
  }

  /** 记为流局。 */
  declareDraw(): void {
    this.result = { kind: "draw" };
  }

  isOver(): boolean {
    return this.result !== null;
  }

  /** 生成给某座位的视图（编排层喂给该玩家 agent）。 */
  viewFor(seat: number): SeatView {
    return {
      seat,
      hand: sortTiles(this.seats[seat]!.hand),
      melds: this.seats.map((s) => s.melds),
      discards: this.seats.map((s) => s.discards),
      wallRemaining: this.wallRemaining(),
      last: this.last,
    };
  }
}
