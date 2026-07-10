import { type Suit, type Tile, SUITS, RANKS, parseTile, tile } from "./tiles.ts";

/**
 * 麻将规则的纯逻辑：胡牌判定、碰牌判定、听牌枚举。
 *
 * 这是本阶段最值得单测的部分——与 LLM、IO 完全解耦，给定牌型即可确定性判定。
 * v1 牌型：4 个面子（顺子/刻子）+ 1 个将（对子）。不含吃、杠、七对、番种。
 */

/** 把一手牌按门分成 rank 计数数组（index 1..9）。 */
function toSuitCounts(tiles: Tile[]): Record<Suit, number[]> {
  const counts: Record<Suit, number[]> = {
    m: new Array(10).fill(0),
    s: new Array(10).fill(0),
    p: new Array(10).fill(0),
  };
  for (const t of tiles) {
    const p = parseTile(t);
    if (p) counts[p.suit][p.rank]! += 1;
  }
  return counts;
}

/**
 * 判断单门的 rank 计数能否被【完整】拆成若干面子（顺子/刻子），不留余牌。
 * 经典回溯：取最小的非零点数，尝试作刻子或顺子的起点。
 */
function canFormAllMelds(counts: number[]): boolean {
  let i = 1;
  while (i <= 9 && counts[i] === 0) i++;
  if (i > 9) return true; // 全部用完

  // 尝试刻子
  if (counts[i]! >= 3) {
    counts[i]! -= 3;
    if (canFormAllMelds(counts)) {
      counts[i]! += 3;
      return true;
    }
    counts[i]! += 3;
  }

  // 尝试顺子（i, i+1, i+2）
  if (i + 2 <= 9 && counts[i]! >= 1 && counts[i + 1]! >= 1 && counts[i + 2]! >= 1) {
    counts[i]! -= 1;
    counts[i + 1]! -= 1;
    counts[i + 2]! -= 1;
    if (canFormAllMelds(counts)) {
      counts[i]! += 1;
      counts[i + 1]! += 1;
      counts[i + 2]! += 1;
      return true;
    }
    counts[i]! += 1;
    counts[i + 1]! += 1;
    counts[i + 2]! += 1;
  }

  return false;
}

/**
 * 判断一手【暗牌】能否胡牌。
 * @param concealed 手里的暗牌（不含已亮明的碰/杠面子）
 * @param exposedMelds 已亮明的完整面子数量（每个碰=1）
 *
 * 需要从暗牌中凑出 (4 - exposedMelds) 个面子 + 1 个将。
 */
export function canWin(concealed: Tile[], exposedMelds = 0): boolean {
  const needMelds = 4 - exposedMelds;
  if (needMelds < 0) return false;
  if (concealed.length !== needMelds * 3 + 2) return false;

  const base = toSuitCounts(concealed);

  // 依次尝试把某一门的某个点数作为「将」（对子），其余全部拆成面子。
  for (const s of SUITS) {
    for (const r of RANKS) {
      if (base[s][r]! < 2) continue;
      const clone: Record<Suit, number[]> = {
        m: [...base.m],
        s: [...base.s],
        p: [...base.p],
      };
      clone[s][r]! -= 2;
      if (SUITS.every((suit) => canFormAllMelds(clone[suit]))) {
        return true;
      }
    }
  }
  return false;
}

/** 点炮胡：暗牌 + 别人打出的这张牌能否胡。 */
export function canWinOnTile(concealed: Tile[], exposedMelds: number, incoming: Tile): boolean {
  return canWin([...concealed, incoming], exposedMelds);
}

/** 能否碰：暗牌里已有至少 2 张与打出的这张相同。 */
export function canPong(concealed: Tile[], incoming: Tile): boolean {
  let n = 0;
  for (const t of concealed) if (t === incoming) n++;
  return n >= 2;
}

/**
 * 枚举「听牌」：在当前暗牌（等待再进 1 张时）下，摸到哪些牌可以胡。
 * concealed 长度应为 needMelds*3+1。仅用于给玩家/叙事提供信息。
 */
export function waitingTiles(concealed: Tile[], exposedMelds = 0): Tile[] {
  const needMelds = 4 - exposedMelds;
  if (concealed.length !== needMelds * 3 + 1) return [];
  const waits: Tile[] = [];
  for (const s of SUITS) {
    for (const r of RANKS) {
      const candidate = tile(r, s);
      if (canWin([...concealed, candidate], exposedMelds)) waits.push(candidate);
    }
  }
  return waits;
}
