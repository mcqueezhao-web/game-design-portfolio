// v3 白模内容层（A-1 白牌层，与 math/baseline-kit.v1.json 对齐）
// 说明：这是"功能等价"的最小牌组，用于跑通规则与数值；52 张真实人物牌在 v3.1 接入（D27 record 化）。
import type { CardDef } from './types.js';

export const CARD_DEFS: CardDef[] = [
  { id: 'R-KILL', name: '击杀', color: 'red', rarity: 'common', kind: 'killBoard', stages: [1, 1, 2] },
  { id: 'R-PROTECT', name: '保护', color: 'red', rarity: 'common', kind: 'protectBoard', stages: [1, 1, 2] },
  { id: 'G-CHECK', name: '查验', color: 'green', rarity: 'common', kind: 'revealCell', stages: [1, 1, 2] },
  { id: 'G-MARK', name: '标记', color: 'green', rarity: 'common', kind: 'markCell', stages: [1, 1, 2] },
  { id: 'B-RECRUIT', name: '招募', color: 'blue', rarity: 'common', kind: 'recruitBoard', stages: [1, 1, 2] },
  { id: 'B-EXPEL', name: '驱逐', color: 'blue', rarity: 'common', kind: 'expelBoard', stages: [1, 1, 2] },
  { id: 'Y-DRAW', name: '抽牌', color: 'yellow', rarity: 'common', kind: 'drawNext', stages: [2, 3, 4] },
  { id: 'Y-STAND', name: '站场·抽牌', color: 'yellow', rarity: 'legendary', kind: 'standDraw', stages: [2, 2, 3] },
  { id: 'Y-RECLAIM', name: '回收', color: 'yellow', rarity: 'epic', kind: 'reclaim', stages: [1, 1, 2] },
  { id: 'Y-REORDER', name: '重排', color: 'yellow', rarity: 'epic', kind: 'reorder', stages: [2, 3, 3] },
  { id: 'Y-EXPELD', name: '驱逐牌库', color: 'yellow', rarity: 'common', kind: 'expelDeck', stages: [1, 1, 1] },
];

export const CARD_BY_ID: ReadonlyMap<string, CardDef> = new Map(CARD_DEFS.map((c) => [c.id, c]));

export const RARITY_POWER: Record<CardDef['rarity'], number> = { common: 1.0, epic: 1.5, legendary: 2.2 };

/** 白模基准牌组（10 张，对应 math/baseline-kit.v1.json → decks.bal） */
export const DECK_BAL: ReadonlyArray<string> = [
  'R-KILL', 'R-KILL', 'R-PROTECT', 'R-PROTECT', 'G-CHECK', 'G-MARK', 'B-RECRUIT', 'B-RECRUIT', 'B-EXPEL', 'Y-DRAW',
];

/** 白模循环牌组（12 张，对应 decks.cycle） */
export const DECK_CYCLE: ReadonlyArray<string> = [
  'R-KILL', 'R-KILL', 'R-PROTECT', 'G-CHECK', 'B-RECRUIT', 'B-EXPEL',
  'Y-DRAW', 'G-MARK', 'Y-STAND', 'Y-RECLAIM', 'Y-REORDER', 'Y-EXPELD',
];

/** 招募可获得的白牌池（v3.0 白模：固定三类；v3.1 改为 122 slot 真实取牌） */
export const RECRUITABLE: ReadonlyArray<string> = ['R-KILL', 'R-PROTECT', 'B-EXPEL'];

/** 可选颜色（公开颜色用） */
export const COLORS = ['red', 'green', 'blue', 'yellow'] as const;
