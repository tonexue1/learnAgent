import { LLMClient } from "../../core/llm/client.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";
import { type Tile, renderTile, renderHand } from "./tiles.ts";
import { MahjongGame } from "./game.ts";
import { Player, PERSONAS } from "./player.ts";

export interface MahjongTableOptions {
  client: LLMClient;
  /** 随机种子，给定则整局可复现。 */
  seed?: number;
  /** 回合硬上限，防止一局跑太久/成本过高。 */
  maxTurns?: number;
}

type ClaimOutcome =
  | { type: "none" }
  | { type: "win"; seat: number }
  | { type: "pong"; seat: number };

/**
 * 阶段 07：Multi-Agent（麻将桌场景）。
 *
 * 一套确定性的简化麻将引擎（{@link MahjongGame}）充当"环境"，负责出牌顺序与
 * 摸/打/碰/胡的合法性判定；四个性格各异的玩家 agent（{@link Player}）在其中
 * 轮流做决策（打哪张 / 碰不碰 / 胡不胡）并在桌上互怼。
 *
 * 与前几个阶段最大的不同：回合由【环境】而非某个 LLM 主持人驱动——这正是真实
 * 多 agent 系统的常见结构（多个智能体在受规则约束的共享环境里交互）。协调来自
 * 共享的牌局状态，对话来自每次行动附带的台词。
 */
export class MahjongTableAgent implements Agent {
  private readonly client: LLMClient;
  private readonly players: Player[];
  private readonly names: string[];
  private readonly maxTurns: number;
  private readonly seed?: number;

  constructor(opts: MahjongTableOptions) {
    this.client = opts.client;
    this.names = PERSONAS.map((p) => p.name);
    this.players = PERSONAS.map((p) => new Player(opts.client, p, this.names));
    this.maxTurns = opts.maxTurns ?? 40;
    this.seed = opts.seed;
  }

  reset(): void {
    // 每局都是独立的；无需保留跨局状态。
  }

  async run(question: string): Promise<string> {
    return this.send(question);
  }

  /** input 可含一个整数作为随机种子（便于复现）；否则随机开局。 */
  async send(input: string): Promise<string> {
    const parsedSeed = parseSeed(input);
    const seed = parsedSeed ?? this.seed;
    const game = new MahjongGame({ seed });

    logger.step(1, "开局发牌");
    logger.info(
      `四家就座：${this.names.map((n, i) => `${n}(${PERSONAS[i]!.trait})`).join("、")}`,
    );
    logger.info(`牌墙剩余 ${game.wallRemaining()} 张，${this.names[0]} 坐庄先摸。${seed !== undefined ? `（种子 ${seed}）` : ""}`);

    let seat = game.current;
    let skipDraw = false;
    let turn = 0;

    while (!game.isOver() && turn < this.maxTurns) {
      turn++;
      const name = this.names[seat]!;

      let drawn: Tile | null = null;
      if (!skipDraw) {
        drawn = game.drawFor(seat);
        if (drawn === null) {
          game.declareDraw();
          break;
        }
        logger.step(turn + 1, `${name} 的回合`);
        logger.info(`${name} 摸到 ${renderTile(drawn)}｜手牌：${renderHand(game.seats[seat]!.hand)}`);

        if (game.canSelfWin(seat)) {
          logger.info(`${name}「自摸！这把稳了。」`);
          game.declareWin(seat, drawn, true);
          break;
        }
      } else {
        logger.step(turn + 1, `${name} 碰后出牌`);
        logger.info(`${name} 手牌：${renderHand(game.seats[seat]!.hand)}`);
      }
      skipDraw = false;

      // 出牌决策
      const decision = await this.players[seat]!.decideTurn(game.viewFor(seat), drawn);
      game.discardFrom(seat, decision.discard);
      logger.info(`${name} 打出 ${renderTile(decision.discard)}　「${decision.say}」`);

      // 他家响应：胡 > 碰
      const outcome = await this.resolveClaims(game, seat);
      if (outcome.type === "win") break;
      if (outcome.type === "pong") {
        seat = outcome.seat;
        skipDraw = true;
        continue;
      }

      seat = game.nextSeat(seat);
      game.current = seat;
    }

    if (!game.isOver()) game.declareDraw();

    const recap = this.recap(game);
    logger.final(recap);
    return recap;
  }

  /** 处理一张弃牌后的响应：先问所有可胡者，再问可碰者。 */
  private async resolveClaims(game: MahjongGame, discardSeat: number): Promise<ClaimOutcome> {
    const last = game.last;
    if (!last) return { type: "none" };
    const order = this.seatsAfter(discardSeat, game.seatCount);

    // 1) 点炮胡（优先级最高）
    for (const seat of order) {
      if (!game.canWinOnDiscardBy(seat)) continue;
      const dec = await this.players[seat]!.decideClaim(game.viewFor(seat), "win");
      logger.info(`${this.names[seat]}「${dec.say}」`);
      if (dec.claim) {
        game.declareWin(seat, last.tile, false, last.seat);
        return { type: "win", seat };
      }
    }

    // 2) 碰
    for (const seat of order) {
      if (!game.canPongBy(seat)) continue;
      const dec = await this.players[seat]!.decideClaim(game.viewFor(seat), "pong");
      logger.info(`${this.names[seat]}「${dec.say}」`);
      if (dec.claim) {
        game.pongBy(seat);
        logger.info(`${this.names[seat]} 碰！亮出 ${renderTile(last.tile)} 刻子。`);
        return { type: "pong", seat };
      }
    }

    return { type: "none" };
  }

  /** 从 discardSeat 的下家开始的座位顺序（不含 discardSeat 自己）。 */
  private seatsAfter(discardSeat: number, count: number): number[] {
    const order: number[] = [];
    for (let i = 1; i < count; i++) order.push((discardSeat + i) % count);
    return order;
  }

  private recap(game: MahjongGame): string {
    const r = game.result!;
    if (r.kind === "draw") {
      return `本局流局：牌墙摸尽或达到回合上限，无人胡牌。`;
    }
    const winner = this.names[r.seat]!;
    const how = r.selfDraw
      ? `自摸 ${renderTile(r.tile)}`
      : `点炮胡（${renderTile(r.tile)}，来自 ${r.from !== undefined ? this.names[r.from] : "他家"}）`;
    const melds = game.seats[r.seat]!.melds;
    const meldText = melds.length ? `，明牌：${melds.map((m) => `碰${renderTile(m.tile)}`).join(" ")}` : "";
    return `本局结束：${winner} ${how} 胡牌！手牌：${renderHand(game.seats[r.seat]!.hand)}${meldText}`;
  }
}

/** 从输入里提取一个整数作为种子；没有则返回 undefined。 */
function parseSeed(input: string): number | undefined {
  const m = /-?\d+/.exec(input ?? "");
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : undefined;
}
