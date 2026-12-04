// v3 引擎（白模）：新规则的最小可玩实现
// 契约：项目同步/接口契约_v1.md；规则：项目同步/RULES_v3.0_真源.md + 决策记录 D01–D27
//
// v3.0 简化（已知，W3 前会补齐）：
//  - 目标型动作（check/mark/kill/protect/recruit/expel）自带目标，引擎自动消耗手牌中第一张同类卡
//    （完整版是"选牌 → 选目标"两段式，UI 阶段再拆）
//  - 招募从白模固定三类里取，尚未接 122 slot 实体池（v3.1）
//  - 同名锁定 U01、证物、白天阶段未实现
import { DECK, LEAK_DAMAGE_TIERS, RUN, SCORING } from '../../config/v3-params.js';
import {
  buildBoard, markInitialClues, neighbors8, occupiedCount, recomputeClues, removeEntity, threatCount,
} from './board.js';
import { CARD_BY_ID, DECK_BAL, RARITY_POWER, RECRUITABLE } from './content.js';
import { createRng, randInt, shuffle, type Rng } from './rng.js';
import type {
  Action, CardDef, CardInstance, EngineEvent, RunState, Stage, Zones,
} from './types.js';

export interface Ctx {
  rng: Rng;
}

let uidCounter = 1;
function makeCard(defId: string): CardInstance {
  return { uid: uidCounter++, defId };
}

function defOf(card: CardInstance): CardDef {
  const def = CARD_BY_ID.get(card.defId);
  if (!def) throw new Error(`未知卡牌：${card.defId}`);
  return def;
}

export function stageOf(state: RunState, defId: string): Stage {
  return state.stage[defId] ?? 0;
}

export function powerOf(state: RunState, card: CardInstance): number {
  const def = defOf(card);
  const stage = stageOf(state, def.id);
  const raw = def.stages[stage] ?? 1;
  return Math.max(1, Math.round(raw * RARITY_POWER[def.rarity]));
}

function emptyZones(): Zones {
  return { draw: [], discard: [], hand: [], field: [], pendingDraw: 0, reshuffles: 0, drawnTotal: 0 };
}

export function createRun(seed: number, deckIds: ReadonlyArray<string> = DECK_BAL): { state: RunState; ctx: Ctx } {
  const ctx: Ctx = { rng: createRng(seed) };
  const z = emptyZones();
  z.draw = shuffle(ctx.rng, deckIds.map(makeCard));
  const state: RunState = {
    seed, night: 1, clock: 0, phase: 'clock',
    cols: 0, rows: 0, cells: [],
    hp: RUN.healthStart, hpMax: RUN.healthMax, score: 0, dead: false,
    zones: z, stage: {}, slots: new Array(DECK.slotCount).fill(0) as Stage[],
    log: [], nightStats: [],
  };
  startNight(state, ctx);
  return { state, ctx };
}

// ── 夜与钟 ───────────────────────────────────────────────────────────────
function startNight(state: RunState, ctx: Ctx): void {
  const board = buildBoard(ctx.rng, state.night);
  state.cols = board.cols;
  state.rows = board.rows;
  state.cells = board.cells;
  markInitialClues(state.cells, ctx.rng, RUN.initialClues);
  state.clock = 0;
  state.phase = 'clock';
  state.log.push({
    type: 'NIGHT_STARTED', night: state.night,
    cols: board.cols, rows: board.rows, threat: board.threatStart, population: board.population,
  });
  drawForClock(state, ctx);
}

function drawOne(state: RunState): CardInstance | null {
  const z = state.zones;
  if (z.draw.length === 0) {
    // D14：洗牌 = 弃牌堆整堆倒转（FIFO 保序），不限次数
    z.draw = z.discard.slice().reverse();
    z.discard = [];
    z.reshuffles++;
  }
  const card = z.draw.shift() ?? null;
  if (card) z.drawnTotal++;
  return card;
}

function standDrawBonus(state: RunState): number {
  return state.zones.field.reduce((n, c) => n + powerOf(state, c), 0);
}

function drawForClock(state: RunState, ctx: Ctx): void {
  void ctx;
  const z = state.zones;
  const total = RUN.drawPerRound + z.pendingDraw + standDrawBonus(state);
  z.pendingDraw = 0;
  for (let i = 0; i < total; i++) {
    const card = drawOne(state);
    if (card) z.hand.push(card);
  }
}

function endClock(state: RunState, ctx: Ctx): void {
  const z = state.zones;
  // 站场·重排：钟末把弃牌堆顶部若干张移回抽牌堆顶
  for (const card of z.field) {
    const def = defOf(card);
    if (def.kind !== 'reorder') continue;
    const n = powerOf(state, card);
    const moved = z.discard.splice(Math.max(0, z.discard.length - n), n).reverse();
    z.draw.unshift(...moved);
  }
  // 钟末弃光手牌
  z.discard.push(...z.hand);
  z.hand = [];

  state.clock++;
  if (state.clock >= RUN.roundsPerNight[state.night - 1]!) {
    endNight(state, ctx);
  } else {
    drawForClock(state, ctx);
  }
}

function endNight(state: RunState, ctx: Ctx): void {
  const z = state.zones;
  z.discard.push(...z.field);
  z.field = [];

  const leaked = threatCount(state.cells);
  const tier = LEAK_DAMAGE_TIERS.find(([cap]) => leaked <= cap) ?? [Infinity, 3];
  const damage = tier[1];
  const hpBefore = state.hp;
  state.hp -= damage;
  if (damage > 0) state.log.push({ type: 'HP_CHANGED', from: hpBefore, to: state.hp, reason: `漏 Threat ${leaked}` });
  const cleared = leaked === 0;
  if (cleared) {
    const healed = Math.min(state.hpMax, state.hp + 1);
    if (healed !== state.hp) {
      state.log.push({ type: 'HP_CHANGED', from: state.hp, to: healed, reason: '全清回血' });
      state.hp = healed;
    }
  }
  const delta = leaked * SCORING.survivingThreat + (cleared ? SCORING.clear : 0);
  state.score += delta;
  state.log.push({ type: 'SCORE_CHANGED', delta, reason: `夜${state.night}结算` });
  state.log.push({ type: 'NIGHT_ENDED', night: state.night, leaked, damage, cleared });

  const removed = state.cells.reduce((n, c) => n + (c.state === 'CLEARED' ? 1 : 0), 0);
  state.nightStats.push({ night: state.night, threatStart: 0, removed, leaked, damage, hpAfter: state.hp, cleared });
  state.phase = 'nightEnd';

  if (state.hp <= 0) {
    state.dead = true;
    finishRun(state);
    return;
  }
  if (state.night >= RUN.nights) {
    finishRun(state);
    return;
  }
  state.night++;
  startNight(state, ctx);
}

function finishRun(state: RunState): void {
  if (!state.dead) state.score += state.hp * SCORING.remainingHealth;
  state.phase = 'finished';
  state.log.push({ type: 'RUN_FINISHED', survived: !state.dead, score: state.score });
}

// ── 动作 ─────────────────────────────────────────────────────────────────
function firstCardOfKind(state: RunState, kind: CardDef['kind']): CardInstance | null {
  const z = state.zones;
  for (let i = 0; i < z.hand.length; i++) {
    const card = z.hand[i];
    if (!card) continue;
    if (defOf(card).kind === kind) return card;
  }
  return null;
}

/** 玩家指定的牌优先（UI 两段式选择）；未指定时退回该类型的第一张（命令行/代理） */
function pickCard(state: RunState, uid: number | undefined, kind: CardDef['kind']): CardInstance | null {
  if (uid === undefined) return firstCardOfKind(state, kind);
  const card = state.zones.hand.find((c) => c.uid === uid);
  if (!card) return null;
  if (defOf(card).kind !== kind) return null;
  return card;
}

function takeCard(state: RunState, card: CardInstance): void {
  const z = state.zones;
  const i = z.hand.indexOf(card);
  if (i >= 0) z.hand.splice(i, 1);
  const def = defOf(card);
  if (def.kind === 'standDraw') z.field.push(card);
  else z.discard.push(card);
}

export function legalActions(state: RunState): Action[] {
  if (state.phase !== 'clock') return [];
  const acts: Action[] = [{ kind: 'endClock' }];
  const occupied = state.cells.filter((c) => c.state === 'OCCUPIED').map((c) => c.idx);
  if (firstCardOfKind(state, 'revealCell')) for (const idx of occupied) acts.push({ kind: 'check', target: idx });
  if (firstCardOfKind(state, 'markCell')) for (const idx of occupied) acts.push({ kind: 'mark', target: idx });
  if (firstCardOfKind(state, 'killBoard')) for (const idx of occupied) acts.push({ kind: 'kill', target: idx });
  if (firstCardOfKind(state, 'protectBoard')) for (const idx of occupied) acts.push({ kind: 'protect', target: idx });
  if (firstCardOfKind(state, 'recruitBoard')) for (const idx of occupied) acts.push({ kind: 'recruit', target: idx });
  if (firstCardOfKind(state, 'expelBoard')) for (const idx of occupied) acts.push({ kind: 'expel', target: idx });
  for (const card of state.zones.hand) {
    const kind = defOf(card).kind;
    if (kind === 'drawNext' || kind === 'reclaim' || kind === 'reorder' || kind === 'expelDeck' || kind === 'standDraw') {
      acts.push({ kind: 'play', uid: card.uid });
    }
  }
  return acts;
}

export function apply(state: RunState, action: Action, ctx: Ctx): EngineEvent[] {
  const before = state.log.length;
  if (state.phase !== 'clock' && action.kind !== 'endClock') return [];

  switch (action.kind) {
    case 'endClock': {
      endClock(state, ctx);
      break;
    }
    case 'play': {
      const card = state.zones.hand.find((c) => c.uid === action.uid);
      if (!card) break;
      playEffect(state, card);
      break;
    }
    case 'check':
    case 'mark': {
      const kind = action.kind === 'check' ? 'revealCell' : 'markCell';
      const card = pickCard(state, action.uid, kind);
      if (!card) break;
      resolveInfo(state, card, action.target);
      break;
    }
    default: {
      const kindMap: Record<string, CardDef['kind']> = {
        kill: 'killBoard', protect: 'protectBoard', recruit: 'recruitBoard', expel: 'expelBoard',
      };
      const kind = kindMap[action.kind];
      if (!kind) break;
      const card = pickCard(state, action.uid, kind);
      if (!card) break;
      resolveProcess(state, card, action.kind, action.target, ctx);
      break;
    }
  }
  return state.log.slice(before);
}

function playEffect(state: RunState, card: CardInstance): void {
  const def = defOf(card);
  const n = powerOf(state, card);
  const z = state.zones;
  state.log.push({ type: 'CARD_PLAYED', uid: card.uid, defId: def.id, stage: stageOf(state, def.id) });
  takeCard(state, card);

  if (def.kind === 'drawNext') { z.pendingDraw += n; return; }
  if (def.kind === 'reclaim') {
    const got: CardInstance[] = [];
    for (let i = z.discard.length - 1; i >= 0 && got.length < n; i--) {
      const c = z.discard[i];
      if (!c || c.uid === card.uid) continue;
      if (defOf(c).color === 'yellow') continue;
      got.push(c);
      z.discard.splice(i, 1);
    }
    z.hand.push(...got);
    return;
  }
  if (def.kind === 'reorder') {
    const moved = z.discard.splice(Math.max(0, z.discard.length - n), n).reverse();
    z.draw.unshift(...moved);
    return;
  }
  if (def.kind === 'expelDeck') {
    // D23：升级唯一路径 —— 驱逐牌库；D27：slot 换 record
    const stage = stageOf(state, def.id);
    if (stage < 2) state.stage[def.id] = (stage + 1) as Stage;
    const slot = state.slots.findIndex((s) => s === stage);
    if (slot >= 0) state.slots[slot] = Math.min(2, stage + 1) as Stage;
    return;
  }
  // standDraw 已在 takeCard 里放进 field
}

function resolveInfo(state: RunState, card: CardInstance, target: number): void {
  const def = defOf(card);
  const n = powerOf(state, card);
  state.log.push({ type: 'CARD_PLAYED', uid: card.uid, defId: def.id, stage: stageOf(state, def.id) });
  takeCard(state, card);
  const cell = state.cells[target];
  if (!cell || cell.state !== 'OCCUPIED') return;
  if (def.kind === 'revealCell') {
    cell.revealed = cell.threat ? 'T' : 'S';
  } else if (def.kind === 'markCell') {
    // 标记 = 公开该格数字（旧版语义：标记显示数字，查验只揭露身份）
    cell.marked = true;
    if (cell.clue === 0) cell.revealed = 'S';
  }
  if (n > 1) {
    // 高阶段（R1/R2）查验/标记可覆盖邻域
    for (const idx of neighbors8(target, state.cols, state.rows).slice(1, n)) {
      const other = state.cells[idx];
      if (!other || other.state !== 'OCCUPIED') continue;
      if (def.kind === 'revealCell') other.revealed = other.threat ? 'T' : 'S';
      else {
        other.marked = true;
        if (other.clue === 0) other.revealed = 'S';
      }
    }
  }
}

function resolveProcess(state: RunState, card: CardInstance, kind: Action['kind'], target: number, ctx: Ctx): void {
  const def = defOf(card);
  const power = powerOf(state, card);
  state.log.push({ type: 'CARD_PLAYED', uid: card.uid, defId: def.id, stage: stageOf(state, def.id) });
  takeCard(state, card);

  let t = target;
  for (let k = 0; k < power; k++) {
    const cell = state.cells[t];
    if (!cell || cell.state !== 'OCCUPIED') {
      // 目标已空：就近找一个（八邻里第一个有人的）
      const alt = neighbors8(t, state.cols, state.rows).find((idx) => state.cells[idx]?.state === 'OCCUPIED');
      if (alt === undefined) break;
      t = alt;
    }
    const cur = state.cells[t];
    if (!cur || cur.state !== 'OCCUPIED') break;
    const wasThreat = cur.threat;
    const changes = removeEntity(state.cells, state.cols, state.rows, t);
    for (const ch of changes) state.log.push({ type: 'CLUE_CHANGED', idx: ch.idx, from: ch.from, to: ch.to });
    state.log.push({ type: 'ENTITY_REMOVED', idx: t, wasThreat, by: kind });

    if (kind === 'kill') {
      if (wasThreat) addScore(state, SCORING.killThreat, '击杀 Threat');
      else { addScore(state, SCORING.killSafe, '误杀 Safe'); damageRider(state, '误杀'); }
    } else if (kind === 'protect' || kind === 'recruit' || kind === 'expel') {
      if (wasThreat) {
        // 保护/招募/驱逐 Threat：夜末/当场仍会伤人（D22）
        addScore(state, SCORING.hurtOnThreat, `${kind} 目标为 Threat`);
        damageRider(state, `${kind} Threat`);
      } else {
        const s = kind === 'protect' ? SCORING.protectSafe : kind === 'recruit' ? SCORING.recruitSafe : SCORING.expelBoardSafe;
        addScore(state, s, `${kind} Safe`);
        if (kind === 'recruit') {
          const pick = RECRUITABLE[randInt(ctx.rng, 0, RECRUITABLE.length - 1)] ?? 'R-KILL';
          state.zones.discard.push(makeCard(pick));
        }
      }
    }
  }
}

// 简易伤害挂载：误杀/误伤 -1 HP
function damageRider(state: RunState, reason: string): void {
  const before = state.hp;
  state.hp -= 1;
  state.log.push({ type: 'HP_CHANGED', from: before, to: state.hp, reason });
}

function addScore(state: RunState, delta: number, reason: string): void {
  state.score += delta;
  state.log.push({ type: 'SCORE_CHANGED', delta, reason });
}

// ── 查询 ─────────────────────────────────────────────────────────────────
export function occupied(state: RunState): number { return occupiedCount(state.cells); }
export function leakedThreats(state: RunState): number { return threatCount(state.cells); }
export { recomputeClues };
