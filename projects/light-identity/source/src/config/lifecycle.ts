// V2 rules confirmed on 2026-10-15. Used by the live game engine.
export const lifecycleRules = {
  baseWeight: 100,
  returnWeight: 200,
  absenceIncrement: 40,
  maxWeight: 320,
  compensateBase: false,
  resetCompensationOnSpawn: false,
  eligibilitySnapshot: 'night-start',
  // D23: 成长只走"驱逐牌库"。棋盘离场（保护/驱逐/招募/自然）不升级。
  growthOnBoardDeparture: false,
  growthOnDeckExpel: true,
  // 只有手牌与弃牌堆里的真副本可被"驱逐牌库"；抽牌堆/站场不算。
  deckExpelZones: ['hand', 'discard'],
  stageCap: 3,
  // D22: 击杀 = 本局永久锁定该模板，且同模板阶段退回 Base。
  killLocksTemplate: true,
  killResetsTemplateStage: true,
} as const;

// D27: slot/record 牌池模型。copiesPerTemplate 现在为 1（旧牌表），R5 接入 26/18/8 稀有度后变 3/2/1 = 122 slot。
export const deckModel = {
  stageRecordsPerSlot: 3,
  starterExclusiveStages: true,
  // 起手 5 人只开放 Base：可构造记录 = slots*3 - 起手*2
} as const;

// Layout tuning is a prototype parameter, not a final balance rule.
export const layoutTestParameters = { attempts: 32 } as const;
