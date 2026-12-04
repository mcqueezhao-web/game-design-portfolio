// 流派值系统（白天系统重构 v2 · R1）
// 依据：项目同步/建模/白天系统_重构_v2.md §1
export const ARCHETYPES = ['K', 'G', 'I', 'R', 'E'] as const;
export type Archetype = typeof ARCHETYPES[number];
export type Tag = Record<Archetype, number>;

export const ZERO_TAG: Tag = { K: 0, G: 0, I: 0, R: 0, E: 0 };

/** 36 模板 Base 值标签（K击杀/G保护/I信息/R招募/E运营） */
export const templateTags: Record<string, Tag> = {
  // 红
  assassin: { K: 2, G: 0, I: 1, R: 0, E: 0 },
  watchman: { K: 0, G: 3, I: 0, R: 0, E: 0 },
  guardcrew: { K: 0, G: 3, I: 0, R: 0, E: 0 },
  bodyguard: { K: 0, G: 3, I: 0, R: 0, E: 0 },
  butcher: { K: 4, G: 0, I: 0, R: 0, E: 0 },
  inquisitor: { K: 3, G: 0, I: 1, R: 0, E: 0 },
  ronin: { K: 0, G: 2, I: 1, R: 0, E: 0 },
  doctor: { K: 0, G: 2, I: 0, R: 0, E: 0 },
  sheriff: { K: 0, G: 3, I: 2, R: 0, E: 0 },
  // 黄
  thief: { K: 0, G: 0, I: 0, R: 0, E: 3 },
  porter: { K: 0, G: 0, I: 0, R: 0, E: 3 },
  merchant: { K: 0, G: 0, I: 0, R: 0, E: 3 },
  gambler: { K: 0, G: 0, I: 0, R: 0, E: 2 },
  entrepreneur: { K: 0, G: 0, I: 0, R: 1, E: 2 },
  dispatcher: { K: 0, G: 0, I: 0, R: 0, E: 4 },
  clockmaker: { K: 0, G: 0, I: 0, R: 0, E: 3 },
  performer: { K: 0, G: 0, I: 0, R: 0, E: 4 },
  nobleman: { K: 0, G: 0, I: 0, R: 0, E: 4 },
  // 绿
  diviner: { K: 0, G: 0, I: 3, R: 0, E: 0 },
  prophet: { K: 0, G: 0, I: 4, R: 0, E: 0 },
  assistant: { K: 0, G: 0, I: 3, R: 0, E: 0 },
  tarotist: { K: 0, G: 0, I: 3, R: 0, E: 0 },
  priest: { K: 0, G: 0, I: 3, R: 0, E: 0 },
  cartographer: { K: 0, G: 0, I: 3, R: 0, E: 0 },
  nurse: { K: 0, G: 1, I: 2, R: 0, E: 0 },
  beastmaster: { K: 1, G: 0, I: 2, R: 0, E: 0 },
  detective6: { K: 0, G: 0, I: 5, R: 0, E: 0 },
  // 蓝
  newsboy: { K: 0, G: 0, I: 0, R: 3, E: 0 },
  gangboss: { K: 0, G: 0, I: 0, R: 4, E: 0 },
  villager6: { K: 0, G: 0, I: 0, R: 3, E: 0 },
  courier: { K: 0, G: 0, I: 0, R: 3, E: 0 },
  shepherd: { K: 0, G: 0, I: 0, R: 2, E: 1 },
  orator: { K: 0, G: 0, I: 0, R: 2, E: 1 },
  gentleman: { K: 0, G: 0, I: 0, R: 3, E: 0 },
  councilor: { K: 0, G: 0, I: 1, R: 3, E: 0 },
  mayor: { K: 0, G: 0, I: 2, R: 4, E: 0 },
};

export const RARITY_WEIGHT: Record<'common' | 'elite' | 'legend', number> = { common: 1, elite: 2, legend: 4 };

export function stageMul(stage: number): number {
  return stage <= 1 ? 1 : stage === 2 ? 1.3 : 1.6;
}

/** 模板标签 × 阶段 × 稀有度（返回 null 表示非 R6 模板） */
export function weightedTag(templateId: string, stage: number, rarity: 'common' | 'elite' | 'legend'): Tag | null {
  const base = templateTags[templateId];
  if (!base) return null;
  const m = stageMul(stage) * (RARITY_WEIGHT[rarity] ?? 1);
  const out = { ...ZERO_TAG };
  for (const k of ARCHETYPES) out[k] = Math.round(base[k] * m * 10) / 10;
  return out;
}

export function addTag(a: Tag, b: Tag): Tag {
  const out = { ...a };
  for (const k of ARCHETYPES) out[k] = a[k] + b[k];
  return out;
}

/** 牌组流派向量：手牌/牌库/弃牌堆/站场全部牌之和 */
export function archetypeVector(cards: Record<string, { definitionId: string; version?: number }>, rarityOf: (t: string) => 'common' | 'elite' | 'legend'): Tag {
  let v = { ...ZERO_TAG };
  for (const c of Object.values(cards)) {
    const t = weightedTag(c.definitionId, c.version ?? 1, rarityOf(c.definitionId));
    if (t) v = addTag(v, t);
  }
  return v;
}

/** 从高到低返回流派序 */
export function topArchetypes(v: Tag): Archetype[] {
  return [...ARCHETYPES].sort((a, b) => v[b] - v[a]);
}

export const ARCHETYPE_NAMES: Record<Archetype, string> = { K: '击杀流', G: '保护流', I: '信息流', R: '招募流', E: '运营流' };

/** 证物 → 流派标签（白天系统重构 v2 §3：商店按流派暗推） */
export const RELIC_TAGS: Record<string, Archetype[]> = {
  bloodMark: ['K'],
  ironMedal: ['R'],
  hawkGlass: ['I'],
  oldMap: ['I'],
  mayorWrit: ['E'],
  exileOrder: ['E'],
  hourglass: ['E'],
  pigeon: ['E'],
  lifeTalisman: ['K', 'G', 'I', 'R', 'E'],
};

/** 白天事件 → 流派标签 */
export const EVENT_ARCH: Record<string, Archetype[]> = {
  centralNews: ['R', 'E'],
  northHunters: ['K'],
  eastMarket: ['E'],
  southFriend: ['R'],
  westInformant: ['I'],
  bonfire: ['K', 'G', 'I', 'R', 'E'],
  militiaDrill: ['K'],
  archiveOpen: ['R'],
  watcherMeet: ['I'],
  luckyCharm: ['E'],
};

/** 事件/证物与牌组流派向量的匹配度（0–1） */
export function archScore(v: Tag, tags?: Archetype[]): number {
  if (!tags || !tags.length) return 0;
  let s = 0;
  for (const t of tags) s += v[t] ?? 0;
  const total = ARCHETYPES.reduce((a, k) => a + (v[k] ?? 0), 0);
  return total > 0 ? s / (total * Math.min(2, tags.length)) : 0;
}
