// 卡牌价值表与评估函数（bot 的"游戏理解"层）
//
// 参考卡牌游戏 AI 的通用做法（如炉石/杀戮尖塔类 AI 的启发式评估）：
//  1) 每张牌有一个"分值价值"，由效果 × 数量 × 回归阶段决定；
//  2) 牌组质量 = 每次抽到牌的平均价值（牌组越厚，垃圾越多，质量越低）；
//  3) 决策时把每种动作换算成"期望分"，包括误杀扣分与掉血的代价；
//  4) 构筑时只看边际价值：抽到的牌比牌组平均更好才要，否则宁可删。

import { definition } from '../../dist/src/core/queries.js';

// 各效果的基础价值（单位：分；按分数经济粗略折算）
export const VALUE = {
  kill: 26,
  banish: 18,
  inspect: 15,
  mark: 16,
  recruit: 18,
  protect: 14,
  draw: 12,
  drawBonus: 10,
  schedule: 9,
  purge: 12,
  refill: 8,
  recover: 7,
  block: 6,
  swap: 7,
  retire: 0,
};

export const STAGE_MULT = [0, 1.0, 1.35, 1.8]; // Base / R1 / R2
export const HP_VALUE = 18; // 1 点生命的分数当量（越低血越值钱，见 hpValue）

export function hpValue(state) {
  const missing = Math.max(0, state.maxHealth - state.health);
  return HP_VALUE * (1 + missing * 0.5);
}

/** 一张牌在给定阶段的价值（数量越多越值，但有递减） */
export function cardValue(state, cardId) {
  const def = definition(state, cardId);
  if (!def) return 0;
  const base = VALUE[def.effect] ?? 6;
  const version = state.cards[cardId]?.version ?? 1;
  const count = def.count ?? 1;
  const stage = STAGE_MULT[Math.min(3, Math.max(0, version))] ?? 1;
  const multi = def.effect === 'kill' || def.effect === 'mark' || def.effect === 'inspect' || def.effect === 'recruit'
    ? 1 + 0.45 * (count - 1)
    : 1;
  return base * multi * stage;
}

/** 牌组质量：平均每张牌值多少分（牌组厚度惩罚体现在这里） */
export function deckQuality(state) {
  const all = [...state.draw, ...state.discard, ...state.hand, ...state.field];
  const seen = new Map();
  for (const id of all) {
    const def = definition(state, id);
    if (!def) continue;
    const key = `${def.id}:${state.cards[id]?.version ?? 1}`;
    if (!seen.has(key)) seen.set(key, cardValue(state, id));
  }
  const values = [...seen.values()];
  if (!values.length) return { mean: 0, n: 0, values };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return { mean, n: values.length, values };
}

/** 击杀一个格子的期望分：命中威胁得分，误杀扣分 + 掉血 */
export function killEV(p, state) {
  return p * VALUE.kill - (1 - p) * (Math.abs(-10) + hpValue(state));
}

/** 招募一个格子的期望分：p = 该格是威胁的概率；安全才赚，威胁要扣分掉血 */
export function recruitEV(p, state, cardVal) {
  return (1 - p) * (VALUE.recruit + (cardVal ?? 15)) - p * (Math.abs(-6) + hpValue(state));
}

/** 保护一个格子的期望分：p = 该格是威胁的概率；安全才赚，威胁要扣分掉血 */
export function protectEV(p, state) {
  return (1 - p) * VALUE.protect - p * (Math.abs(-6) + hpValue(state));
}
