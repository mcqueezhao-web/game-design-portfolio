// 白模牌表 v0（Proposed）
//
// 目的：把"每个颜色 × 每个稀有度 × 每种效果 × 每个回归阶段"都做成一张
// 只有数值、没有人物与文案的牌，用来跑数值与自动玩家；跑通关后再按原型回填正式 52 张。
//
// 数值来自《白模牌表 v0》（28 张 / 84 段），规则：
//   阶段倍率 Base 1.0 / R1 1.35 / R2 1.8 × 稀有度 普通 1.0 / 史诗 1.5 / 传奇 2.2，取整。
//   目标：动作账本 18 ≥ T/e + T/m 撑到 e≈1.8、m≈1.5。
//
// 注意：
//   * 引擎目前没有"回血"效果，红牌第三族用 `block`（抵挡，等价于减伤）占位，回血等新效果接入后替换；
//   * `purge` = 驱逐牌库 → D23 唯一成长路径；`recover` = 从弃牌堆检索；`schedule` = 重排牌顶。

import type { CardDefinition } from '../core/types.js';

type Rarity = '普通' | '史诗' | '传奇';

interface WhiteCard {
  id: string;
  name: string;
  color: CardDefinition['color'];
  rarity: Rarity;
  /** Base / R1 / R2 三档数值 */
  values: [number, number, number];
  effect: NonNullable<CardDefinition['effect']>;
  target?: CardDefinition['target'];
  targetZones?: CardDefinition['targetZones'];
  desc: string;
}

const TABLE: WhiteCard[] = [
  // ── 红 · 伤害（击杀 / 保护 / 抵挡） ────────────────────────────────
  { id: 'wm-kill-c', name: '白模·击杀（普通）', color: 'red', rarity: '普通', values: [1, 1, 2], effect: 'kill', target: 'any', desc: '击杀 N 名角色。' },
  { id: 'wm-kill-s', name: '白模·击杀（史诗）', color: 'red', rarity: '史诗', values: [1, 2, 2], effect: 'kill', target: 'any', desc: '击杀 N 名角色。' },
  { id: 'wm-kill-l', name: '白模·击杀（传奇）', color: 'red', rarity: '传奇', values: [2, 2, 3], effect: 'kill', target: 'any', desc: '击杀 N 名角色。' },
  { id: 'wm-prot-c', name: '白模·保护（普通）', color: 'red', rarity: '普通', values: [1, 1, 2], effect: 'protect', target: 'any', desc: '保护 N 名角色。' },
  { id: 'wm-prot-s', name: '白模·保护（史诗）', color: 'red', rarity: '史诗', values: [1, 2, 2], effect: 'protect', target: 'any', desc: '保护 N 名角色。' },
  { id: 'wm-prot-l', name: '白模·保护（传奇）', color: 'red', rarity: '传奇', values: [2, 2, 3], effect: 'protect', target: 'any', desc: '保护 N 名角色。' },
  { id: 'wm-block-c', name: '白模·抵挡（普通）', color: 'red', rarity: '普通', values: [1, 1, 2], effect: 'block', target: 'any', desc: '获得 N 层抵挡。' },
  { id: 'wm-block-l', name: '白模·抵挡（传奇）', color: 'red', rarity: '传奇', values: [2, 2, 3], effect: 'block', target: 'any', desc: '获得 N 层抵挡。' },

  // ── 绿 · 信息（标记 / 查验） ──────────────────────────────────────
  { id: 'wm-mark-c', name: '白模·标记（普通）', color: 'green', rarity: '普通', values: [3, 4, 4], effect: 'mark', target: 'any', desc: '标记 N 名角色。' },
  { id: 'wm-mark-s', name: '白模·标记（史诗）', color: 'green', rarity: '史诗', values: [3, 4, 5], effect: 'mark', target: 'any', desc: '标记 N 名角色。' },
  { id: 'wm-mark-l', name: '白模·标记（传奇）', color: 'green', rarity: '传奇', values: [4, 5, 6], effect: 'mark', target: 'any', desc: '标记 N 名角色。' },
  { id: 'wm-insp-c', name: '白模·查验（普通）', color: 'green', rarity: '普通', values: [2, 2, 3], effect: 'inspect', target: 'unknown', desc: '查验 N 名角色。' },
  { id: 'wm-insp-s', name: '白模·查验（史诗）', color: 'green', rarity: '史诗', values: [2, 3, 3], effect: 'inspect', target: 'unknown', desc: '查验 N 名角色。' },
  { id: 'wm-insp-l', name: '白模·查验（传奇）', color: 'green', rarity: '传奇', values: [3, 3, 4], effect: 'inspect', target: 'unknown', desc: '查验 N 名角色。' },

  // ── 蓝 · 角色牌（招募 / 驱逐 / 驱逐牌库=成长） ─────────────────────
  { id: 'wm-rec-c', name: '白模·招募（普通）', color: 'blue', rarity: '普通', values: [1, 1, 2], effect: 'recruit', target: 'safe', desc: '招募 N 名安全角色。' },
  { id: 'wm-rec-s', name: '白模·招募（史诗）', color: 'blue', rarity: '史诗', values: [1, 2, 2], effect: 'recruit', target: 'safe', desc: '招募 N 名安全角色。' },
  { id: 'wm-rec-l', name: '白模·招募（传奇）', color: 'blue', rarity: '传奇', values: [2, 2, 3], effect: 'recruit', target: 'safe', desc: '招募 N 名安全角色。' },
  { id: 'wm-ban-c', name: '白模·驱逐（普通）', color: 'blue', rarity: '普通', values: [1, 1, 2], effect: 'banish', target: 'any', desc: '驱逐棋盘上 N 名角色。' },
  { id: 'wm-ban-s', name: '白模·驱逐（史诗）', color: 'blue', rarity: '史诗', values: [1, 2, 2], effect: 'banish', target: 'any', desc: '驱逐棋盘上 N 名角色。' },
  { id: 'wm-ban-l', name: '白模·驱逐（传奇）', color: 'blue', rarity: '传奇', values: [2, 2, 3], effect: 'banish', target: 'any', desc: '驱逐棋盘上 N 名角色。' },
  { id: 'wm-purge-l', name: '白模·驱逐牌库（传奇）', color: 'blue', rarity: '传奇', values: [1, 2, 3], effect: 'purge', targetZones: ['hand'], desc: '驱逐 N 张手牌（该牌模板回归阶段 +1）。' },

  // ── 黄 · 运营（抽牌 / 检索 / 重排 / 驱逐牌库） ─────────────────────
  { id: 'wm-draw-c', name: '白模·抽牌（普通）', color: 'yellow', rarity: '普通', values: [2, 3, 3], effect: 'draw', desc: '抽 N 张牌。' },
  { id: 'wm-draw-s', name: '白模·抽牌（史诗）', color: 'yellow', rarity: '史诗', values: [2, 3, 4], effect: 'draw', desc: '抽 N 张牌。' },
  { id: 'wm-draw-l', name: '白模·抽牌（传奇）', color: 'yellow', rarity: '传奇', values: [3, 4, 4], effect: 'draw', desc: '抽 N 张牌。' },
  { id: 'wm-search-c', name: '白模·检索（普通）', color: 'yellow', rarity: '普通', values: [1, 1, 1], effect: 'recover', targetZones: ['discard'], desc: '从弃牌堆回收 N 张牌。' },
  { id: 'wm-search-s', name: '白模·检索（史诗）', color: 'yellow', rarity: '史诗', values: [1, 1, 2], effect: 'recover', targetZones: ['discard'], desc: '从弃牌堆回收 N 张牌。' },
  { id: 'wm-sched-s', name: '白模·重排（史诗）', color: 'yellow', rarity: '史诗', values: [3, 5, 5], effect: 'schedule', desc: '重排牌顶 N 张。' },
  { id: 'wm-purge-c', name: '白模·驱逐牌库（普通）', color: 'yellow', rarity: '普通', values: [1, 1, 2], effect: 'purge', targetZones: ['hand'], desc: '驱逐 N 张手牌（该牌模板回归阶段 +1）。' },
];

function stageValue(w: WhiteCard, version: 1 | 2 | 3): number {
  return w.values[version - 1] ?? 1;
}

function baseDef(w: WhiteCard): CardDefinition {
  const v = stageValue(w, 1);
  const def: CardDefinition = {
    id: w.id,
    name: w.name,
    color: w.color,
    effect: w.effect,
    target: w.target ?? 'any',
    description: w.desc.replace('N', String(v)),
  };
  if (w.targetZones) def.targetZones = w.targetZones;
  switch (w.effect) {
    case 'kill':
    case 'protect':
    case 'banish':
    case 'recruit':
    case 'mark':
    case 'inspect':
    case 'recover':
      def.count = v;
      break;
    case 'draw':
      def.drawCount = v;
      break;
    case 'purge':
      def.count = v;
      break;
    case 'schedule':
      def.count = v;
      break;
    case 'block':
      def.count = v;
      break;
    default:
      break;
  }
  return def;
}

/** 进入 cardDefinitions 的白模卡（Base 数值） */
export const whiteModelCards: Record<string, CardDefinition> = Object.fromEntries(
  TABLE.map((w) => [w.id, baseDef(w)]),
);

/** R1 / R2 的数值覆盖，供 progression.ts 合并进 stageAbilities */
export const whiteStageDefinitions: Record<string, Partial<Record<2 | 3, Partial<CardDefinition>>>> = Object.fromEntries(
  TABLE.map((w) => [
    w.id,
    {
      2: stageOverrides(w, 2),
      3: stageOverrides(w, 3),
    },
  ]),
);

function stageOverrides(w: WhiteCard, version: 2 | 3): Partial<CardDefinition> {
  const v = stageValue(w, version);
  const out: Partial<CardDefinition> = { description: w.desc.replace('N', String(v)) };
  switch (w.effect) {
    case 'kill':
    case 'protect':
    case 'banish':
    case 'recruit':
    case 'mark':
    case 'inspect':
    case 'recover':
    case 'purge':
    case 'schedule':
    case 'block':
      out.count = v;
      break;
    case 'draw':
      out.drawCount = v;
      break;
    default:
      break;
  }
  return out;
}

/** 白模牌组（给 bot / 数值脚本用） */
export const whiteDecks: Record<string, string[]> = {
  // 起手 5 张：击杀 / 标记 / 查验 / 招募 / 抽牌
  'wm-start': ['wm-kill-c', 'wm-mark-c', 'wm-insp-c', 'wm-rec-c', 'wm-draw-c'],
  // 均衡 10 张
  'wm-bal': [
    'wm-kill-c', 'wm-kill-c', 'wm-prot-c', 'wm-mark-c', 'wm-mark-c',
    'wm-insp-c', 'wm-insp-c', 'wm-rec-c', 'wm-ban-c', 'wm-draw-c',
  ],
  // 循环 12 张（带检索 / 重排 / 成长）
  'wm-cycle': [
    'wm-kill-c', 'wm-kill-s', 'wm-mark-s', 'wm-insp-c', 'wm-rec-c',
    'wm-ban-c', 'wm-draw-s', 'wm-draw-s', 'wm-search-c', 'wm-sched-s',
    'wm-purge-c', 'wm-purge-l',
  ],
  // 目标验收 12 张：用"史诗/传奇"档验证 e≈1.8、m≈1.5 是否够撑五夜
  'wm-target': [
    'wm-kill-s', 'wm-kill-s', 'wm-kill-l', 'wm-mark-s', 'wm-mark-s',
    'wm-insp-s', 'wm-rec-s', 'wm-ban-s', 'wm-draw-s', 'wm-draw-s',
    'wm-search-s', 'wm-purge-l',
  ],
  // 信息重 12 张：验证"瓶颈是信息转化率而不是处理数值"
  'wm-info': [
    'wm-mark-s', 'wm-mark-s', 'wm-mark-l', 'wm-insp-s', 'wm-insp-s',
    'wm-insp-l', 'wm-draw-s', 'wm-draw-s', 'wm-draw-s', 'wm-search-s',
    'wm-kill-s', 'wm-kill-s',
  ],
};

export const whiteModelMeta = {
  version: 'white-model.v0',
  status: 'Proposed',
  cards: TABLE.length,
  stages: TABLE.length * 3,
  note: '数值待 bot 实测后回填；回血效果尚未接入，红牌第三族用 block 占位。',
};
