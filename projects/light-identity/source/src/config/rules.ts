import { lifecycleRules } from './lifecycle.js';
export type ClueMode = 'cross' | 'neighbors8';

/**
 * 规则参数（R6：按 2026-11-12 新牌表与用户裁定）。
 *
 * 变更（相对 R1）：
 * - 漏 1 个 Threat 扣 1 点血（取消阶梯伤害）。
 * - 五夜棋盘 / 人口 / Threat 全部按新表（N1 4×5 … N5 7×6）。
 * - 初始能力：开局标记 2 个【不相邻】角色。
 * - 夜末进入"维护阶段"：可无限次驱逐牌库里的牌（每张令该模板 +1 阶），牌组下限 5、每色至少 2。
 * - 分数不在本阶段定标准（scoringEnabled=false，仅作参考统计）。
 */
export const rules = {
  scoreGateEnabled: false,
  /** 分数暂不作为设计目标（用户 2026-11-12 裁定），引擎仍记录以便日后标定 */
  scoringEnabled: false,
  deckLimitEnabled: false,
  copiesPerProfession: 1,
  initial: { health: 6, maxHealth: 6, maxRounds: 6, drawPerRound: 3, deckLimit: 10 },
  /** 牌组下限：维护阶段不能把牌组清到 5 张以下 */
  deckMinSize: 5,
  /** 每色牌组下限（TODO-P0：引擎未执行该约束，仅为未来"保底颜色"预留；当前维护阶段只校验 deckMinSize） */
  deckColorMin: 2,
  clueMode: 'neighbors8' as ClueMode,
  /** 每夜开局随机公开数字的格数（n0 递增曲线，依据《数学模型_总纲_v1》n0 参数表：2/3/4/5/6） */
  initialCluesByNight: [2, 3, 4, 5, 6],
  initialClues: 2,
  /** 初始线索两格是否必须不相邻 */
  initialCluesNonAdjacent: true,
  misKillLimit: null,
  /** 每个漏掉的 Threat 造成的伤害 */
  leakPerThreat: 1,
  /** 全清回血（D21-3b），单夜最多一次 */
  clearHeal: 1,
  /** 白天阶段（面试版 v1；Proposed 数值，全部进此表可调） */
  day: {
    goldBase: 8,
    goldPerHandle: 4,
    actionPoints: 4,
    eventsMaxTaken: 2,
    buildings: {
      shop: { cost: 30, label: '商店（买证物）' },
      recruit: { cost: 45, label: '招募处（定向招募）' },
      archive: { cost: 55, label: '档案馆（升 1 阶，D28）' },
      heal: { cost: 60, healAmount: 2, label: '医务室（回 2 血）' },
    },
    relicPrices: { bloodMark: 40, ironMedal: 50, hawkGlass: 40, oldMap: 50, mayorWrit: 40, exileOrder: 50, hourglass: 60, pigeon: 40, lifeTalisman: 60 },
    /** 招募处（白天系统重构 v2 §2）：建筑等级 + 槽位 + 刷新 */
    recruit: {
      slots: [3, 3, 4],
      refreshCost: 15,
      upgradeCosts: [50, 100],
      slotPrice: 45,
      archetypeBias: 3,
      stageCaps: [1, 2, 3],
    },
    /** 白天可选巡防地区（决定事件池；中央事件始终可用） */
    regions: ['北区', '东区', '南区', '西区'],
    events: {
      centralNews: { label: '中央 · 新闻特刊', cost: 1, region: '中央', desc: '随机获得一件尚未持有的证物。' },
      northHunters: { label: '北区 · 猎手集会', cost: 1, region: '北区', desc: '下夜首次击杀后抽 1 张牌。' },
      eastMarket: { label: '东区 · 集市日', cost: 1, region: '东区', desc: '本日商店消费 8 折。' },
      southFriend: { label: '南区 · 老友相助', cost: 1, region: '南区', desc: '本日招募处招募费 8 折。' },
      westInformant: { label: '西区 · 热心线人', cost: 1, region: '西区', desc: '下夜开局额外标记 1 格。' },
      bonfire: { label: '中央 · 篝火晚会', cost: 1, region: '中央', desc: '回复 2 点生命。' },
      militiaDrill: { label: '北区 · 民兵训练', cost: 1, region: '北区', desc: '下夜首次击杀的牌回到手牌。' },
      archiveOpen: { label: '南区 · 档案馆开架日', cost: 1, region: '南区', desc: '本日档案馆消费 8 折。' },
      watcherMeet: { label: '西区 · 巡夜者密会', cost: 1, region: '西区', desc: '下夜开局额外标记 2 格。' },
      luckyCharm: { label: '东区 · 幸运符', cost: 1, region: '东区', desc: '立即获得 10 金币。' },
    },
  },
  /** 局外成长（面试版 v1，Proposed；依据《局外成长_设计_v1.md》） */
  meta: {
    ratings: [
      { id: 'C', needNight: 3, stars: 1 },
      { id: 'B', needNight: 4, stars: 2 },
      { id: 'A', needNight: 5, stars: 3 },
      { id: 'S', needNight: 5, allClear: true, stars: 5 },
    ],
    difficulties: {
      n0: { unlockStars: 0, threatDelta: 0, roundsDelta: 0, health: 6, clueDelta: 0, density: 0.15 },
      n1: { unlockStars: 8, threatDelta: 1, roundsDelta: 0, health: 6, clueDelta: -1, density: 0.15 },
      n2: { unlockStars: 15, threatDelta: 2, roundsDelta: 0, health: 6, clueDelta: -2, density: 0.18 },
    },
    talents: {
      eye: { stars: 2, extraClue: 1 },
      veteran: { stars: 3, healthBonus: 1 },
      spareAmmo: { stars: 3, extraKillCards: 1 },
      informant: { stars: 2, dayGoldBonus: 2 },
      bandage: { stars: 3, healBonus: 1 },
      archiveDeal: { stars: 3, archiveCost: 45 },
      nightPatrol: { stars: 5, leakCap: 4 },
      prestige: { stars: 5, ratingBoost: 0.1 },
      legendFavor: { stars: 5, legendWeight: 1.5 },
    },
  },
  nights: [
    { name:'第一夜 · 村口封锁', columns:4, rows:5, rounds:6, peopleMin:11, peopleMax:13, threatMin:2, threatMax:3, colorMin:{red:2,green:2,blue:2,yellow:2}, targetScore:null, boon:null },
    { name:'第二夜 · 街区追踪', columns:5, rows:5, rounds:6, peopleMin:14, peopleMax:17, threatMin:3, threatMax:4, colorMin:{red:2,green:2,blue:2,yellow:2}, targetScore:null, boon:null },
    { name:'第三夜 · 雾中排查', columns:6, rows:5, rounds:6, peopleMin:18, peopleMax:21, threatMin:4, threatMax:5, colorMin:{red:2,green:2,blue:2,yellow:2}, targetScore:null, boon:null },
    { name:'第四夜 · 封锁扩大', columns:6, rows:6, rounds:6, peopleMin:25, peopleMax:30, threatMin:5, threatMax:6, colorMin:{red:2,green:2,blue:2,yellow:2}, targetScore:null, boon:null },
    { name:'第五夜 · 最后长夜', columns:7, rows:6, rounds:6, peopleMin:30, peopleMax:36, threatMin:7, threatMax:8, colorMin:{red:2,green:2,blue:2,yellow:2}, targetScore:null, boon:null },
  ],
  score: {
    killThreat: 22,
    killSafe: -10,
    recruitSafe: 7,
    recruitThreat: -6,
    protectSafe: 7,
    protectThreat: -6,
    /** 夜末每个生还 Threat 的扣分（参考值） */
    survivingThreat: -12,
    /** 每个剩余钟声的分值，但整夜上限为动作得分的 remainingRoundMaxShare */
    remainingRound: 20,
    remainingRoundMaxShare: 0.15,
    remainingHealth: 10,
    /** 清场不再加分，改为回血（rules.clearHeal） */
    clear: 0,
  },
  returnWeight: lifecycleRules,
};
