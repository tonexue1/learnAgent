/**
 * 麻将牌的表示与牌墙工具。纯逻辑，无 IO，便于单测与复现。
 *
 * v1 简化：只用三门数牌（万/条/筒）各 1-9，每种 4 张，共 108 张；
 * 不含字牌（东南西北中发白）与花牌。
 */

/** 花色（门）。m=万, s=条, p=筒。 */
export type Suit = "m" | "s" | "p";

export const SUITS: readonly Suit[] = ["m", "s", "p"] as const;
export const RANKS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const COPIES = 4;

/**
 * 一张牌用紧凑字符串表示：点数 + 门，例如 "5m"（五万）、"3p"（三筒）。
 * 这样既便于排序/比较，也便于喂给 LLM 与打印。
 */
export type Tile = `${number}${Suit}`;

const SUIT_NAME: Record<Suit, string> = { m: "万", s: "条", p: "筒" };

/** 构造一张牌。 */
export function tile(rank: number, suit: Suit): Tile {
  return `${rank}${suit}` as Tile;
}

/** 解析一张牌为 { rank, suit }；非法返回 null。 */
export function parseTile(t: string): { rank: number; suit: Suit } | null {
  const m = /^([1-9])([msp])$/.exec(t);
  if (!m) return null;
  return { rank: Number(m[1]), suit: m[2] as Suit };
}

/** 是否为合法牌字符串。 */
export function isTile(t: string): t is Tile {
  return parseTile(t) !== null;
}

/** 渲染成中文，如 "5m" -> "五万"。 */
const CN_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
export function renderTile(t: Tile): string {
  const p = parseTile(t);
  if (!p) return t;
  return `${CN_DIGITS[p.rank]}${SUIT_NAME[p.suit]}`;
}

/** 渲染一手牌（先排序）。 */
export function renderHand(tiles: Tile[]): string {
  return sortTiles(tiles).map(renderTile).join(" ");
}

/** 牌的排序键：先门（m<s<p）后点数。 */
export function tileKey(t: Tile): number {
  const p = parseTile(t);
  if (!p) return -1;
  return SUITS.indexOf(p.suit) * 10 + p.rank;
}

/** 返回排序后的新数组（不改原数组）。 */
export function sortTiles(tiles: Tile[]): Tile[] {
  return [...tiles].sort((a, b) => tileKey(a) - tileKey(b));
}

/** 生成一副完整牌墙（108 张，未洗）。 */
export function buildWall(): Tile[] {
  const wall: Tile[] = [];
  for (const s of SUITS) {
    for (const r of RANKS) {
      for (let i = 0; i < COPIES; i++) wall.push(tile(r, s));
    }
  }
  return wall;
}

/**
 * 一个可注入种子的伪随机数发生器（mulberry32）。
 * 用它洗牌，使整局可复现——便于调试与写测试。
 */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates 洗牌，返回新数组。rng 缺省用 Math.random。 */
export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/** 统计每种牌的张数，key 为 Tile。 */
export function countTiles(tiles: Tile[]): Map<Tile, number> {
  const counts = new Map<Tile, number>();
  for (const t of tiles) counts.set(t, (counts.get(t) ?? 0) + 1);
  return counts;
}

/** 从手牌中移除一张（第一处匹配），返回是否成功移除（原地修改）。 */
export function removeTile(hand: Tile[], t: Tile): boolean {
  const idx = hand.indexOf(t);
  if (idx === -1) return false;
  hand.splice(idx, 1);
  return true;
}
