import type { LLMClient } from "../../core/llm/client.ts";
import {
  type Tile,
  isTile,
  renderTile,
  renderHand,
  sortTiles,
} from "./tiles.ts";
import type { SeatView } from "./game.ts";

/**
 * 玩家人设（persona）：名字 + 性格 + 系统提示词。
 * 借鉴 agent-mode 的 profile 思路，但去掉权限，只保留"角色扮演"所需。
 * 性格差异是本场景"对话/心理战"的来源。
 */
export interface PlayerPersona {
  name: string;
  /** 一句话性格标签，用于叙事展示。 */
  trait: string;
  systemPrompt: string;
}

export const PERSONAS: PlayerPersona[] = [
  {
    name: "快枪手",
    trait: "激进冒险，抢胡施压",
    systemPrompt:
      "你是麻将玩家「快枪手」：打牌激进、爱冒险、抢着胡牌，说话张扬挑衅，喜欢给对手施加心理压力。",
  },
  {
    name: "老江湖",
    trait: "稳健防守，话少而阴",
    systemPrompt:
      "你是麻将玩家「老江湖」：打牌稳健保守、擅长防守和扣牌，话不多但阴，偶尔阴阳怪气点一句。",
  },
  {
    name: "笑面虎",
    trait: "笑里藏刀，误导试探",
    systemPrompt:
      "你是麻将玩家「笑面虎」：笑里藏刀，擅长误导对手、放假消息、试探牌路，语气热络亲切但套路很深。",
  },
  {
    name: "愣头青",
    trait: "紧张露怯，容易被带",
    systemPrompt:
      "你是麻将玩家「愣头青」：新手上路，打牌紧张、常常不确定，容易把心里话说出来，也容易被别人一句话带偏。",
  },
];

/** 出牌决策：打哪张 + 一句台词。 */
export interface TurnDecision {
  discard: Tile;
  say: string;
}

/** 响应决策（碰/胡）：要不要 + 一句台词。 */
export interface ClaimDecision {
  claim: boolean;
  say: string;
}

// ---------- 纯函数解析（可单测） ----------

function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) return null;
  try {
    const value = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * 解析出牌决策。discard 必须是手里确有的牌，否则回退：
 * 优先打刚摸到的牌（drawn），再不行打排序后的最后一张。保证永远返回合法出牌。
 */
export function parseTurnDecision(text: string, hand: Tile[], drawn: Tile | null): TurnDecision {
  const obj = extractJsonObject(text);
  const say = obj && typeof obj.say === "string" ? obj.say.trim() : "";
  const raw = obj && typeof obj.discard === "string" ? obj.discard.trim() : "";

  const fallback: Tile = drawn && hand.includes(drawn) ? drawn : sortTiles(hand).at(-1)!;
  const discard = isTile(raw) && hand.includes(raw) ? raw : fallback;
  return { discard, say: say || "(不说话)" };
}

/** 解析响应决策。claim 支持布尔或 yes/pong/hu/胡/碰 等；解析失败默认不响应。 */
export function parseClaimDecision(text: string): ClaimDecision {
  const obj = extractJsonObject(text);
  const say = obj && typeof obj.say === "string" ? obj.say.trim() : "";
  let claim = false;
  if (obj) {
    const c = obj.claim;
    if (typeof c === "boolean") claim = c;
    else if (typeof c === "string") {
      claim = /^(true|yes|y|1|碰|胡|pong|hu|要|上)$/i.test(c.trim());
    }
  }
  return { claim, say: say || "(不说话)" };
}

// ---------- 渲染牌局视图给玩家 ----------

function renderRecentDiscards(view: SeatView, names: string[]): string {
  const lines: string[] = [];
  for (let s = 0; s < view.discards.length; s++) {
    const pile = view.discards[s]!;
    const recent = pile.slice(-6).map(renderTile).join(" ") || "（空）";
    lines.push(`  ${names[s]}${s === view.seat ? "(你)" : ""} 打过：${recent}`);
  }
  return lines.join("\n");
}

function renderMelds(view: SeatView, names: string[]): string {
  const parts: string[] = [];
  for (let s = 0; s < view.melds.length; s++) {
    const ms = view.melds[s]!;
    if (ms.length === 0) continue;
    parts.push(`${names[s]} 碰了 ${ms.map((m) => renderTile(m.tile)).join("、")}`);
  }
  return parts.length ? parts.join("；") : "（暂无人碰牌）";
}

function handContext(view: SeatView, names: string[]): string {
  const compact = sortTiles(view.hand).join(" ");
  return [
    `你的暗牌：${renderHand(view.hand)}`,
    `（出牌请用紧凑写法，从这些里选一张：${compact}）`,
    `牌墙剩余：${view.wallRemaining} 张`,
    `各家亮明的碰：${renderMelds(view, names)}`,
    `各家近期弃牌：\n${renderRecentDiscards(view, names)}`,
  ].join("\n");
}

const RULE_HINT =
  "牌用「点数+门」表示：m=万、s=条、p=筒，例如 5m=五万、3p=三筒。台词要短（不超过 30 字）、符合你的人设、可以互怼或心理战。";

// ---------- 玩家决策（调用 LLM） ----------

export class Player {
  constructor(
    private readonly client: LLMClient,
    readonly persona: PlayerPersona,
    /** 桌上所有玩家的名字（按座位），用于在提示里指名道姓。 */
    private readonly names: string[],
  ) {}

  /** 轮到你出牌：给出打哪张 + 台词。drawn 为刚摸到的牌（可能为 null，如碰后出牌）。 */
  async decideTurn(view: SeatView, drawn: Tile | null): Promise<TurnDecision> {
    const drawnText = drawn ? `你刚摸到：${renderTile(drawn)}（${drawn}）` : "你刚碰完牌，需要打出一张。";
    const system = [
      this.persona.systemPrompt,
      RULE_HINT,
      '只输出一个 JSON 对象：{"discard":"要打出的牌，如 5m","say":"一句符合人设的台词"}，不要输出别的。',
    ].join("\n");
    const user = [
      "【轮到你出牌】",
      drawnText,
      handContext(view, this.names),
      "请决定打出哪一张，并说一句话。输出 JSON。",
    ].join("\n\n");

    const { message } = await this.client.chat({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.8,
    });
    return parseTurnDecision(message.content ?? "", view.hand, drawn);
  }

  /**
   * 有人打出的牌你可以响应（碰或胡）：决定要不要 + 台词。
   * @param kind "win"=可胡（点炮）, "pong"=可碰
   */
  async decideClaim(view: SeatView, kind: "win" | "pong"): Promise<ClaimDecision> {
    const incoming = view.last!;
    const action = kind === "win" ? "胡牌（点炮胡）" : "碰牌";
    const system = [
      this.persona.systemPrompt,
      RULE_HINT,
      `${this.names[incoming.seat]} 打出了 ${renderTile(incoming.tile)}，你可以选择${action}。`,
      '只输出一个 JSON 对象：{"claim":true/false,"say":"一句符合人设的台词"}，不要输出别的。',
    ].join("\n");
    const user = [
      `【你可以${action}】对方打出：${renderTile(incoming.tile)}（${incoming.tile}）`,
      handContext(view, this.names),
      kind === "win"
        ? "胡了就赢下这局。要不要胡？输出 JSON。"
        : "碰了会亮出这对刻子并轮到你出牌，也会暴露牌路。要不要碰？输出 JSON。",
    ].join("\n\n");

    const { message } = await this.client.chat({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.7,
    });
    return parseClaimDecision(message.content ?? "");
  }
}
