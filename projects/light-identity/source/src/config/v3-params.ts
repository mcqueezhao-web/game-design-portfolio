// v3 参数（唯一真源：math/params.v1.json；此处为编译期镜像，改动须两边同步）
// 规则依据：项目同步/RULES_v3.0_真源.md、项目同步/规则重推_决策记录.md（D01–D27）

export const V3_PARAMS_VERSION = 'v3.0-params@2026-11-03';

export const RUN = {
  nights: 5,
  roundsPerNight: [6, 6, 6, 6, 6],
  drawPerRound: 3,
  /** 初始线索数：开局随机公开数字的格子数（旧版 initialClues=2；U09 的 2/4/5/6/7 待定） */
  initialClues: 2,
  healthMax: 6,
  healthStart: 6,
} as const;

export const BOARD = [
  { night: 1, cols: 4, rows: 4, population: [11, 13], threat: [3, 5] },
  { night: 2, cols: 5, rows: 4, population: [14, 17], threat: [5, 8] },
  { night: 3, cols: 5, rows: 5, population: [18, 21], threat: [8, 10] },
  { night: 4, cols: 6, rows: 5, population: [25, 30], threat: [10, 12] },
  { night: 5, cols: 6, rows: 6, population: [30, 36], threat: [12, 15] },
] as const;

export const SCORING = {
  killThreat: 22,
  killSafe: -10,
  protectSafe: 7,
  recruitSafe: 7,
  expelBoardSafe: 5,
  hurtOnThreat: -6,
  survivingThreat: -12,
  clear: 80,
  remainingHealth: 12,
} as const;

// 夜末漏 Threat 阶梯伤害（D21-3）
export const LEAK_DAMAGE_TIERS: ReadonlyArray<readonly [number, number]> = [
  [2, 0],
  [5, 1],
  [8, 2],
  [Infinity, 3],
];

export const DECK = {
  slotCount: 122,          // 当前版本快照（D27-6）：随版本扩张，勿写死在逻辑里
  stageCountPerSlot: 3,
  starterExclusiveStages: 1,
  shuffleMode: 'reverse-discard' as const,   // D14：洗牌 = 弃牌堆整堆倒转
  reshuffleLimit: Infinity,
  handLimit: Infinity,
  discardHandAtClockEnd: true,
} as const;
