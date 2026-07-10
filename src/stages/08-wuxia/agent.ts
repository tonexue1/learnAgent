import { LLMClient } from "../../core/llm/client.ts";
import type { Agent } from "../../core/agent.ts";
import { logger } from "../../core/logger.ts";
import {
  type Scene,
  type Beat,
  DEFAULT_SCENE,
  renderCast,
  castNames,
} from "./scene.ts";
import { CharacterActor } from "./character.ts";
import { Director } from "./director.ts";
import { Novelist } from "./novelist.ts";

export interface WuxiaDramaOptions {
  client: LLMClient;
  /** 一幕最多演多少拍，防止太长/成本过高。 */
  maxBeats?: number;
  /**
   * 收尾方式：
   *   - true（默认）：由"执笔人"单 agent 把整幕改写成小说体正文（情节靠多 agent 涌现，文笔靠单 agent 统一）。
   *   - false：只出导演的简短收场白（章回体一两句）。
   */
  novelize?: boolean;
}

const DEFAULT_SEED = "暴雨夜，一个蒙面人踹开了荒野客栈的门。";

/**
 * 阶段 08：Multi-Agent（武侠场景 · 导演调度）。
 *
 * 与麻将桌（阶段 07）的对照，正是本阶段要讲清的点：
 *   - 麻将：环境有【硬规则】，出牌顺序由引擎确定性地决定；
 *   - 武侠：没有硬规则约束"谁何时行动"——于是"下一个谁登场"本身成了难题。
 *
 * 解法（业界成熟模式）：用一个【导演/说书人】agent 做调度者（对标 AutoGen 的
 * GroupChatManager）。它根据剧情张力、谁被点名、人物动机，逐拍决定谁行动、
 * 是否注入环境事件、何时收场。人物与背景则由导演按用户开场【动态生成】。
 */
export class WuxiaDramaAgent implements Agent {
  private readonly director: Director;
  private readonly novelist: Novelist;
  private readonly client: LLMClient;
  private readonly maxBeats: number;
  private readonly novelize: boolean;

  constructor(opts: WuxiaDramaOptions) {
    this.client = opts.client;
    this.director = new Director(opts.client);
    this.novelist = new Novelist(opts.client);
    this.maxBeats = opts.maxBeats ?? 14;
    this.novelize = opts.novelize ?? true;
  }

  reset(): void {
    // 每一幕独立，无跨幕状态。
  }

  async run(question: string): Promise<string> {
    return this.send(question);
  }

  /** input 是用户的一句开场；为空则用默认开场。 */
  async send(input: string): Promise<string> {
    const seed = input.trim() || DEFAULT_SEED;

    logger.step(1, "开场（导演生成人物与背景）");
    logger.info(`开场引子：${seed}`);
    const scene: Scene = (await this.director.openScene(seed)) ?? DEFAULT_SCENE;

    logger.info(`【背景】${scene.background}`);
    logger.info(`【登场人物】\n${renderCast(scene)}`);

    const actors = new Map<string, CharacterActor>(
      scene.characters.map((c) => [c.name, new CharacterActor(this.client, c)]),
    );
    const names = castNames(scene);
    const transcript: Beat[] = [];

    logger.step(2, "开演");
    for (let beatNo = 1; beatNo <= this.maxBeats; beatNo++) {
      const decision = await this.director.nextBeat(scene, transcript, beatNo, this.maxBeats);

      if (decision.stage) {
        transcript.push({ actor: "旁白", kind: "narration", content: decision.stage });
        logger.info(`【旁白】${decision.stage}`);
      }

      if (decision.action === "end") {
        logger.info(`（导演示意收场${decision.reason ? `：${decision.reason}` : ""}）`);
        break;
      }

      const name = decision.actor ?? this.pickFallbackActor(names, transcript);
      const actor = actors.get(name);
      if (!actor) continue;

      const content = await actor.act(scene, transcript);
      transcript.push({ actor: name, kind: "act", content });
      logger.info(`${name}：${content}`);
    }

    if (!this.novelize) {
      logger.step(3, "收场");
      const epilogue = await this.director.epilogue(scene, transcript);
      logger.final(epilogue);
      return epilogue;
    }

    // 多 agent 产情节、单 agent 出文笔：把整幕即兴记录交给执笔人统一改写成小说体。
    logger.step(3, "成文（执笔人代笔）");
    const prose = await this.novelist.write(scene, transcript, seed);
    console.log(`\n${prose}\n`);
    return prose;
  }

  /** 导演没指定行动者时的兜底：挑登场最少的人，保证轮转、避免冷场。 */
  private pickFallbackActor(names: string[], transcript: Beat[]): string {
    const counts = new Map<string, number>(names.map((n) => [n, 0]));
    for (const b of transcript) {
      if (b.kind === "act" && counts.has(b.actor)) {
        counts.set(b.actor, counts.get(b.actor)! + 1);
      }
    }
    let best = names[0]!;
    let min = Infinity;
    for (const n of names) {
      const c = counts.get(n)!;
      if (c < min) {
        min = c;
        best = n;
      }
    }
    return best;
  }
}
