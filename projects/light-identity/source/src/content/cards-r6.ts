// R6 牌表（2026-11-12）：来自 `卡牌设计(1)(1)(1).xlsx` → 「卡牌设计（新）」
// 36 个模板：每色 5 普通（同名 3 张）+ 3 史诗（2 张）+ 1 传说（1 张），共 88 个实体。
// 牌表中带 * 的数字都是可调参数；每个模板有 基础 / 回归1 / 回归2 三段文本（阶段是模板属性，共享）。
import type { CardDefinition, Color, PersonTemplate, Stage } from '../core/types.js';

type Rarity = 'common' | 'elite' | 'legend';

interface Meta { id: string; name: string; color: Color; rarity: Rarity; copies: number }

export interface R6Template extends Meta {
  v: (stage: Stage) => CardDefinition;
}

/** 模板元信息 + 三段效果。def() 负责补齐 CardDefinition 的公共字段。 */
export const r6Meta: Record<string, Meta> = {
  // 红：伤害
  assassin: { id: 'assassin', name: '刺客', color: 'red', rarity: 'common', copies: 3 },
  watchman: { id: 'watchman', name: '卫兵', color: 'red', rarity: 'common', copies: 3 },
  guardcrew: { id: 'guardcrew', name: '卫队', color: 'red', rarity: 'common', copies: 3 },
  bodyguard: { id: 'bodyguard', name: '保镖', color: 'red', rarity: 'common', copies: 3 },
  butcher: { id: 'butcher', name: '屠夫', color: 'red', rarity: 'common', copies: 3 },
  inquisitor: { id: 'inquisitor', name: '审判官', color: 'red', rarity: 'elite', copies: 2 },
  ronin: { id: 'ronin', name: '浪人', color: 'red', rarity: 'elite', copies: 2 },
  doctor: { id: 'doctor', name: '医生', color: 'red', rarity: 'elite', copies: 2 },
  sheriff: { id: 'sheriff', name: '老巡警', color: 'red', rarity: 'legend', copies: 1 },
  // 黄：牌序与回收
  thief: { id: 'thief', name: '盗贼', color: 'yellow', rarity: 'common', copies: 3 },
  porter: { id: 'porter', name: '搬运工', color: 'yellow', rarity: 'common', copies: 3 },
  merchant: { id: 'merchant', name: '商人', color: 'yellow', rarity: 'common', copies: 3 },
  gambler: { id: 'gambler', name: '赌徒', color: 'yellow', rarity: 'common', copies: 3 },
  entrepreneur: { id: 'entrepreneur', name: '企业家', color: 'yellow', rarity: 'common', copies: 3 },
  dispatcher: { id: 'dispatcher', name: '调度员', color: 'yellow', rarity: 'elite', copies: 2 },
  clockmaker: { id: 'clockmaker', name: '钟表匠', color: 'yellow', rarity: 'elite', copies: 2 },
  performer: { id: 'performer', name: '演奏家', color: 'yellow', rarity: 'elite', copies: 2 },
  nobleman: { id: 'nobleman', name: '老贵族', color: 'yellow', rarity: 'legend', copies: 1 },
  // 绿：信息
  diviner: { id: 'diviner', name: '占卜师', color: 'green', rarity: 'common', copies: 3 },
  prophet: { id: 'prophet', name: '预言家', color: 'green', rarity: 'common', copies: 3 },
  assistant: { id: 'assistant', name: '助手', color: 'green', rarity: 'common', copies: 3 },
  tarotist: { id: 'tarotist', name: '塔罗师', color: 'green', rarity: 'common', copies: 3 },
  priest: { id: 'priest', name: '神父', color: 'green', rarity: 'common', copies: 3 },
  cartographer: { id: 'cartographer', name: '制图师', color: 'green', rarity: 'elite', copies: 2 },
  nurse: { id: 'nurse', name: '护士', color: 'green', rarity: 'elite', copies: 2 },
  beastmaster: { id: 'beastmaster', name: '驯兽师', color: 'green', rarity: 'elite', copies: 2 },
  detective6: { id: 'detective6', name: '老侦探', color: 'green', rarity: 'legend', copies: 1 },
  // 蓝：角色牌
  newsboy: { id: 'newsboy', name: '报童', color: 'blue', rarity: 'common', copies: 3 },
  gangboss: { id: 'gangboss', name: '帮派头目', color: 'blue', rarity: 'common', copies: 3 },
  villager6: { id: 'villager6', name: '守村人', color: 'blue', rarity: 'common', copies: 3 },
  courier: { id: 'courier', name: '信使', color: 'blue', rarity: 'common', copies: 3 },
  shepherd: { id: 'shepherd', name: '牧羊人', color: 'blue', rarity: 'common', copies: 3 },
  orator: { id: 'orator', name: '演说家', color: 'blue', rarity: 'elite', copies: 2 },
  gentleman: { id: 'gentleman', name: '绅士', color: 'blue', rarity: 'elite', copies: 2 },
  councilor: { id: 'councilor', name: '议员', color: 'blue', rarity: 'elite', copies: 2 },
  mayor: { id: 'mayor', name: '老村长', color: 'blue', rarity: 'legend', copies: 1 },
};

function def(id: string, stage: Stage, patch: Partial<CardDefinition>): CardDefinition {
  const m = r6Meta[id]!;
  return { id, name: m.name, color: m.color, effect: 'mark', target: 'any', description: '', version: stage, ...patch };
}

export const r6Templates: R6Template[] = [
  // ── 红 ──
  { ...r6Meta.assassin!, v: s => def('assassin', s, { effect: 'swap', count: 2, swapAdjacent: s === 1, killAfterSwap: s === 1 ? 2 : (s === 3 ? 3 : s),
    description: `使用：交换 2 名${s === 1 ? '相邻' : ''}角色的身份，并击杀其中 ${s === 1 ? 2 : s} 名角色。` }) },
  { ...r6Meta.watchman!, v: s => def('watchman', s, { effect: 'protect', count: s + 1, upto: true, pairAdjacent: s < 3,
    description: `使用：保护至多 ${s + 1} 名${s === 3 ? '' : '相邻'}角色。` }) },
  { ...r6Meta.guardcrew!, v: s => def('guardcrew', s, { effect: 'protect', count: s === 3 ? 99 : s + 1, upto: true, all: s === 3, clueAbove: s === 1 ? 2 : 1,
    description: s === 3 ? '使用：保护任意名标记数字＞1 的角色。' : `使用：保护至多 ${s + 1} 名标记数字＞${s === 1 ? 2 : 1} 的角色。` }) },
  { ...r6Meta.bodyguard!, v: s => def('bodyguard', s, { effect: 'protect', target: 'safe', count: s + 1, upto: true,
    description: `使用：保护至多 ${s + 1} 名安全角色。` }) },
  { ...r6Meta.butcher!, v: s => def('butcher', s, { effect: 'kill', target: 'threat', count: s === 1 ? 2 : s, upto: true, timing: 'field', active: true,
    description: `站场：每时段限 1 次，你可以击杀${s === 1 ? '至多 2 名威胁角色' : `至多 ${s} 名威胁角色`}。` }) },
  { ...r6Meta.inquisitor!, v: s => def('inquisitor', s, { effect: 'kill', target: s === 3 ? 'any' : 'unknown', repeatOnThreat: true,
    description: `使用：击杀 1 名${s === 3 ? '' : '未知'}角色；若为威胁，重复此流程。` }) },
  { ...r6Meta.ronin!, v: s => def('ronin', s, { effect: 'protect', timing: 'field', trigger: 'safeInspect', triggerScope: 'round', triggerLimit: 1,
    triggerSameTarget: true, count: s, upto: true, description: `站场：每时段限 1 次，查验出安全角色后，可以保护至多 ${s} 名角色。` }) },
  { ...r6Meta.doctor!, v: s => def('doctor', s, s === 3
    ? { effect: 'heal', healCount: 2, timing: 'field', active: true, description: '站场：每时段限一次，回复 2 点体力。' }
    : { effect: 'heal', healCount: 2, description: '使用：回复 2 点体力。' }) },
  { ...r6Meta.sheriff!, v: s => def('sheriff', s, { effect: 'protect', modes: ['kill', 'protect'], count: s + 1, upto: true,
    arrival: 'revealSafeNeighbors', arrivalCount: s,
    description: `登场：随机查验出 ${s} 名相邻安全角色。使用：保护/击杀至多 ${s + 1} 名角色。` }) },
  // ── 黄 ──
  { ...r6Meta.thief!, v: s => def('thief', s, { effect: 'draw', drawCount: s + 2, bottomAfterDraw: 1,
    description: `使用：抽 ${s + 2} 张牌，然后将 1 张手牌置于弃牌堆底。` }) },
  { ...r6Meta.porter!, v: s => def('porter', s, s === 3
    ? { effect: 'drawBonus', drawCount: 2, timing: 'field', active: true, description: '站场：抽牌阶段的抽牌数 +2。' }
    : { effect: 'drawBonus', drawCount: s + 2, description: `使用：下次抽牌阶段抽牌数 +${s + 2}。` }) },
  { ...r6Meta.merchant!, v: s => def('merchant', s, { effect: 'refillDraw', drawCount: s,
    description: `使用：刷新牌堆并抽 ${s} 张牌。` }) },
  { ...r6Meta.gambler!, v: s => def('gambler', s, { effect: 'discardDraw', extraAllDraw: s - 1,
    description: `使用：弃任意张手牌并抽等量牌${s > 1 ? `，若手牌全部弃置则额外抽 ${s - 1} 张` : ''}。` }) },
  { ...r6Meta.entrepreneur!, v: s => def('entrepreneur', s, { effect: 'draw', timing: 'field', trigger: 'recruit', triggerScope: 'round',
    triggerLimit: s === 3 ? undefined : 1, drawCount: s === 2 ? 2 : 1,
    description: `站场：${s === 3 ? '招募成功后' : '每时段首次招募成功后'}，可以抽 ${s === 2 ? 2 : 1} 张牌。` }) },
  { ...r6Meta.dispatcher!, v: s => def('dispatcher', s, { effect: 'yellowToTop',
    description: '使用：将所有弃牌堆中的黄色牌置于牌堆顶。' }) },
  { ...r6Meta.clockmaker!, v: s => def('clockmaker', s, { effect: 'draw', timing: 'field', trigger: 'refill', drawCount: s === 1 ? 1 : 2,
    description: `站场：每当弃牌堆刷新时，抽 ${s === 1 ? 1 : 2} 张牌。` }) },
  { ...r6Meta.performer!, v: s => def('performer', s, { effect: 'doubleNext', count: s === 3 ? 2 : 1, timesCount: s === 2 ? 3 : 2,
    description: `使用：你的下 ${s === 3 ? 2 : 1} 张牌生效 ${s === 2 ? 3 : 2} 次。` }) },
  { ...r6Meta.nobleman!, v: s => def('nobleman', s, { effect: 'recover', targetZones: ['draw'], notColor: 'yellow', count: s,
    arrival: 'draw', arrivalCount: s,
    description: `登场：抽 ${s} 张牌。使用：将至多 ${s} 张牌堆中的非黄色牌收回手牌。` }) },
  // ── 绿 ──
  { ...r6Meta.diviner!, v: s => def('diviner', s, { effect: 'mark', neighborCount: s + 2,
    description: `使用：标记 1 名角色，以及 ${s + 2} 名相邻角色。` }) },
  { ...r6Meta.prophet!, v: s => def('prophet', s, { effect: 'inspect', target: 'unknown', neighborCount: s + 1, killAfterInspect: s === 3,
    description: s === 3 ? '使用：查验 1 名角色，若为威胁，立即击杀；并标记 4 名相邻角色。' : `使用：查验 1 名角色，并标记 ${s + 1} 名相邻角色。` }) },
  { ...r6Meta.assistant!, v: s => def('assistant', s, { effect: 'mark', count: s + 2, adjacentOnly: true, ifAllMarked: 'inspect',
    description: `使用：标记 ${s + 2} 名相邻角色，若均已标记则改为查验。` }) },
  { ...r6Meta.tarotist!, v: s => def('tarotist', s, { effect: 'mark', count: s === 3 ? 4 : 3, ifAllMarked: 'draw', drawCount: s === 1 ? 2 : 3,
    description: `使用：标记 ${s === 3 ? 4 : 3} 名角色；若角色均已标记，抽 ${s === 1 ? 2 : 3} 张牌。` }) },
  { ...r6Meta.priest!, v: s => def('priest', s, { effect: 'mark', count: s + 2, upto: true, nonAdjacent: true,
    description: `使用：标记至多 ${s + 2} 名不相邻角色。` }) },
  { ...r6Meta.cartographer!, v: s => def('cartographer', s, { effect: 'inspect', target: 'unknown', count: s + 2, upto: true, clueBelow: 2,
    description: `使用：查验至多 ${s + 2} 名标记数字＜2 的角色。` }) },
  { ...r6Meta.nurse!, v: s => def('nurse', s, { effect: 'inspect', target: 'unknown', count: s === 1 ? 2 : (s === 2 ? 2 : 3), upto: s === 1,
    adjacentOnly: s === 1, healOnAllSafe: s === 3 ? 2 : 1,
    description: s === 3 ? '使用：查验 3 名角色，若均为安全，回复 2 点体力。'
      : s === 2 ? '使用：查验 2 名角色，若均为安全，回复 1 点体力。'
      : '使用：查验 2 名相邻角色，若均为安全，回复 1 点体力。' }) },
  { ...r6Meta.beastmaster!, v: s => def('beastmaster', s, { effect: 'mark', neighborsOfLastKill: true, requireKilledThisClock: true,
    description: '使用：若本回合击杀过角色，标记所有与其相邻的角色。' }) },
  { ...r6Meta.detective6!, v: s => def('detective6', s, { effect: 'inspect', target: 'unknown', repeatInspect: true, killAfterInspect: true,
    arrival: 'markAny', arrivalCount: s + 2,
    description: `登场：随机标记 ${s + 2} 名角色。使用：查验 1 名角色，若为威胁，立即击杀；否则重复此流程。` }) },
  // ── 蓝 ──
  { ...r6Meta.newsboy!, v: s => def('newsboy', s, { effect: 'recruit', target: 'marked', count: s, upto: true, timing: 'field', active: true,
    description: `站场：每时段限 1 次，若目标已标记，你可以招募至多 ${s} 名角色。` }) },
  { ...r6Meta.gangboss!, v: s => def('gangboss', s, { effect: 'recruit', target: 'unknown', count: s === 3 ? 5 : s + 1, upto: true,
    description: `使用：招募至多 ${s === 3 ? 5 : s + 1} 名未知角色。` }) },
  { ...r6Meta.villager6!, v: s => def('villager6', s, { effect: 'recruit', count: s, upto: s > 1, pairAdjacent: s > 1,
    description: s === 1 ? '使用：招募 1 名角色。' : `使用：招募至多 ${s} 名相邻角色。` }) },
  { ...r6Meta.courier!, v: s => def('courier', s, { effect: 'recruit', recruitedToHand: true,
    description: s === 1 ? '使用：招募 1 名角色，若为安全则将其直接加入手牌。' : '使用：招募 1 名角色并将其直接加入手牌。' }) },
  { ...r6Meta.shepherd!, v: s => def('shepherd', s, { effect: 'purge', targetZones: ['hand'], expelHandOther: s, expelNextStage: 3,
    description: `使用：驱逐至多 ${s} 张其他手牌，下次他会直接以回归2形态回归。` }) },
  { ...r6Meta.orator!, v: s => def('orator', s, { effect: 'purge', targetZones: ['discard'], count: 1, timing: 'field', active: true, fieldUsesPerClock: s,
    description: `站场：每时段限 ${s} 次，驱逐 1 张弃牌堆中的牌。` }) },
  { ...r6Meta.gentleman!, v: s => def('gentleman', s, { effect: 'heal', timing: 'field', trigger: 'recruit', triggerScope: 'round', triggerLimit: 1,
    healCount: s === 3 ? 2 : s, recruitThreshold: s === 3 ? 1 : 2,
    description: `站场：每时段限 1 次，若你本回合成功招募的角色数＞${s === 3 ? 1 : 2}，回复 ${s === 3 ? 2 : s} 点体力。` }) },
  { ...r6Meta.councilor!, v: s => def('councilor', s, { effect: 'recruit', timing: 'field', trigger: 'safeInspect', triggerScope: 'round',
    triggerLimit: s === 3 ? undefined : s, triggerSameTarget: true,
    description: `站场：${s === 3 ? '每次' : `每时段前 ${s} 次`}查验出安全角色后，可以招募该人物。` }) },
  { ...r6Meta.mayor!, v: s => def('mayor', s, { effect: 'recruit', timing: 'field', active: true, arrival: 'safeify', arrivalCount: s,
    recruitFailExpelSelf: s < 3, modes: s === 2 ? ['recruit', 'banish'] : undefined,
    description: `登场：随机将${s === 3 ? '所有' : ` ${s} 名`}相邻角色身份变为安全。站场：招募${s === 2 ? '/驱逐' : ''} 1 名角色${s < 3 ? '；招募失败时驱逐老村长' : ''}。` }) },
];

/** 模板 → 实体（同名 3/2/1 份）：88 个实体，id 形如 `assassin#1` */
export const r6People: PersonTemplate[] = r6Templates.flatMap(t =>
  Array.from({ length: t.copies }, (_, i) => ({ id: `${t.id}#${i + 1}`, name: t.name, color: t.color, cardId: t.id, rarity: t.rarity })));

/** 卡牌定义：key = 模板 id（基础阶段），阶段覆盖表用于 progression */
export const r6CardDefinitions: Record<string, CardDefinition> = Object.fromEntries(r6Templates.map(t => [t.id, t.v(1)]));
export const r6StageDefinitions: Record<string, Record<number, Partial<CardDefinition>>> = Object.fromEntries(
  r6Templates.map(t => [t.id, { 2: t.v(2), 3: t.v(3) }]));

export const r6RarityOf: Record<string, Rarity> = Object.fromEntries(r6Templates.map(t => [t.id, t.rarity]));
export const r6DeckCounts = { templates: r6Templates.length, entities: r6People.length };
