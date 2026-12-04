import type { ClueMode } from '../config/rules.js';

export type Identity = 'safe' | 'threat';
export type Color = 'green' | 'red' | 'blue' | 'yellow';
export type Stage = 1 | 2 | 3;
export type CardZone = 'board' | 'field' | 'hand' | 'draw' | 'discard';
export type Effect = 'mark' | 'inspect' | 'kill' | 'banish' | 'recruit' | 'protect' | 'schedule' | 'draw' | 'swap' | 'recover' | 'purge' | 'block' | 'drawBonus' | 'refill' | 'retire'
  | 'heal' | 'refillDraw' | 'discardDraw' | 'yellowToTop' | 'doubleNext';
export type TargetPolicy = 'any' | 'unknown' | 'known' | 'safe' | 'threat' | 'marked';
export interface CardDefinition {
  id: string; name: string; color: Color; effect: Effect; target: TargetPolicy;
  description: string; markNeighbors?: boolean; inspectAndMark?: boolean;
  recruitDraw?: number; recruitedToHand?: boolean; bonusDraw?:number; bonusMark?:number;
 bonusOnThreat?: number;
  timing?: 'use' | 'field' | 'continuous'; drawCount?: number; neighborCount?: number;
  repeatInspect?: boolean; deathrattle?: boolean; arrivalCount?: number; knight?: boolean;
  /** 查验揭示身份后：若为威胁，立即击杀（联锁信息→处理，2-in-1 动作） */
  killAfterInspect?: boolean;
  targetZones?: CardZone[];
  version?: Stage; count?: number; upto?: boolean; all?: boolean; active?: boolean;
  cost?: number; scoreBonus?: number; targetColor?: Color; clueBelow?: number; clueAbove?: number;
  swapAdjacent?: boolean; arrival?: 'revealSafe'|'exchange'|'draw'|'mark'|'markAny'|'threat'|'expel'|'revealSafeNeighbors'|'safeify';
  trigger?: 'safeInspect'|'recruit'|'protect'|'refill'|'draw'|'roundEnd';
  triggerLimit?: number; modes?:Effect[];
 triggerScope?: 'night'|'round';
  // ── R6 新牌表用到的字段 ──
  killAfterSwap?: number; pairAdjacent?: boolean; bottomAfterDraw?: number; extraAllDraw?: number;
  healCount?: number; healOnAllSafe?: number; repeatOnThreat?: boolean; requireKilledThisClock?: boolean;
  nonAdjacent?: boolean; /** 标记“本回合击杀位置”的八邻（驯兽师） */ neighborsOfLastKill?: boolean; adjacentOnly?: boolean; ifAllMarked?: 'inspect' | 'draw'; notColor?: Color;
  triggerSameTarget?: boolean; recruitFailBlock?: number; recruitFailExpelSelf?: boolean; recruitThreshold?: number;
  fieldUsesPerClock?: number; timesCount?: number; expelHandOther?: number; expelNextStage?: Stage;
}
export interface PersonTemplate { id: string; name: string; color: Color; cardId: string; art?: string; rarity?: 'common' | 'elite' | 'legend'; }
export interface History { dead: boolean; exits: number; missed: number; tags: string[]; stage: Stage; nextStage?: Stage; }
export interface DepartureRecord { personId:string; known:Identity|null; marked:boolean; protected:boolean; resistance:number; stage:Stage; reason:string; }
export interface Cell {
  id: string; x: number; y: number; personId: string; identity: Identity | null;
  known: Identity | null; present: boolean; marked: boolean; protected: boolean;
  leaveReason: string | null; record?:DepartureRecord;
  stage?: Stage; resistance?: number;
}
export interface CardInstance { id: string; definitionId: string; personId?: string; identity?: Identity; known?: Identity | null; marked?: boolean; version?: Stage; resistance?: number; }
export type Phase =
  | { kind: 'playing' }
  | { kind: 'opening'; step:'establish'|'arrival'; task?:Task }
  | { kind: 'target'; cardId: string }
  | { kind: 'choice'; prompt: string; options: string[]; selected: string[]; max: number; min: number; task: Task }
  | { kind: 'retire'; newCardId: string }
  | { kind: 'discard'; intent: 'round' | 'night'; chosen: string[] }
  | { kind: 'maintenance'; chosen: string[] }
  | { kind: 'regionSelect'; options: string[] }
  | { kind: 'day' }
  | { kind: 'result' }
  | { kind: 'growth' }
  | { kind: 'complete' }
  | { kind: 'failed'; reason: string };
export interface ScoreLine { label: string; amount: number; }
export interface NightResult { night: number; score: number; target: number | null; passed: boolean; lines: ScoreLine[]; expelled?: string[]; gold?: number; }
/** 白天阶段（面试版 v1，见 项目同步/建模/白天阶段_设计_v1.md） */
export interface DayState {
  gold: number;                       // 夜末发放的金币
  actionPoints: number;               // 白天行动点（事件消耗）
  eventsTaken: string[];              // 已触发的事件 id
  relics: string[];                   // 持有的证物 id
  buildingsUsed: Record<string, number>; // 建筑使用次数（每 Run 累计）
  recruitLevel?: 1 | 2 | 3;          // 招募处建筑等级（L1/L2/L3）
  recruitSlots?: string[];           // 当前招募槽位（'模板id:阶段'，如 'assassin:1'）
  sales?: Record<string, boolean>;   // 本日折扣（market/recruit/archive）
  region?: string;                   // 本日选择的地区（决定事件池）
}
export interface Task { presented?:boolean; sourceName?:string; kind: string; source?: string; target?: string; ids?: string[]; count?: number; color?: Color;
  ability?: CardDefinition; effect?: Effect; extra?: string[]; optional?: boolean; intent?: 'round'|'night'; }
export type FeedbackKind='kill'|'recruit'|'banish'|'protect'|'inspect'|'mark'|'arrival'|'retire'|'risk';
export interface ActionFeedback {kind:FeedbackKind; target:string; name:string; source:string; detail?:string;}
export interface RunState {
  presentation?:boolean; effectSource?:string; feedback?:ActionFeedback[]; debugLog?:string[];
  lifecycleCommittedNight?: number;
  schemaVersion?: number; dataVersion?: string; catalogHash?: string;
  drawEvents?: number; pendingDrawBonus?: number; triggerDepth?:number;
  roundKills?: number; /** 本回合击杀过的位置（给“驯兽师”这类看击杀位置的牌用） */ roundKillCells?: string[]; roundRecruits?: number; roundSafeInspected?: string[]; pendingDouble?: { count: number; times: number }; fieldUses?: Record<string, number>; /** 本钟已打出手牌数（统计/自动玩家用，规则不限次数） */ playsThisRound?: number;
 triggerCounts?: Record<string,number>;
  /** 本夜处理计数（白天金币结算用） */
  nightKills?: number; nightBanishes?: number; nightRecruits?: number; nightProtects?: number;
  /** P5 评级统计 */
  totalThreats?: number; totalHandled?: number; allClearNights?: number; finalRating?: string | null; finalEnding?: string;
  /** 白天状态（面试版 v1） */
  day?: DayState;
  /** 局外成长（P4）：本局生效的天赋与难度档 */
  meta?: { talents: string[]; difficulty: string };
  /** 下夜修饰符（白天事件写入，startNight 消费） */
  nightMods?: { extraMark?: number; startHealthLoss?: number; skipFirstDraw?: boolean; crossClue?: boolean; killDraw?: number; killRecover?: boolean; killRecoverUsed?: boolean };
  /** 本局已购证物（Run 内永久生效） */
  relics?: string[];
  /** 证物每夜一次性标记（startNight 重置） */
  relicWhistleUsed?: boolean; relicWatchUsed?: boolean; relicCharmUsed?: boolean;
  relicHawkUsed?: number; relicBloodClock?: number; relicMedalClock?: number; relicExileClock?: number;
  /** 本夜首次击杀后的抽牌（动员事件） */
  nightKillDraw?: number;
  lastPlayedColor?: Color; playBlockedRound?: number; nightProtection?: number;
  diagnostics?: { night:number; populationTarget:number; threatTarget:number; candidates:number;
    locked:number; dead:number; averageWeight:number; selected:{personId:string;stage:Stage;identity:Identity}[] }[];
  expansions: string[];
  seed: number; rng: number; nextId: number; night: number; round: number;
  health: number; maxHealth: number; maxRounds: number; deckLimit: number;
  totalScore: number; score: number; misKills: number; kills: number;
  draw: string[]; hand: string[]; discard: string[]; field: string[];
  cards: Record<string, CardInstance>; history: Record<string, History>;
  board: Cell[]; phase: Phase; clueMode: ClueMode; log: string[];
  results: NightResult[]; lastResult: NightResult | null;
  commands: Command[];
  tasks: Task[]; resolving: string | null; usedField: Record<string,number>; guardRound: Record<string,number>; blocks: number;
}
export type Command =
  | { type:'advanceOpening' }
  | { type: 'play'; cardId: string }
  | { type: 'target'; targetId: string }
  | { type: 'confirmChoice' }
  | { type: 'activate'; cardId: string }
  | { type: 'cancel' }
  | { type: 'endRound' }
  | { type: 'endNight' }
  | { type: 'discard'; cardId: string }
  | { type: 'retire'; cardId: string }
  | { type: 'continue' }
  | { type: 'expelDeck'; cardId: string }
  | { type: 'endMaintenance' }
  | { type: 'pickRegion'; region: string }
  | { type: 'buyRelic'; relicId: string }
  | { type: 'refreshRecruit' }
  | { type: 'upgradeRecruit' }
  | { type: 'devJumpDay' }
  | { type: 'devGold' }
  | { type: 'recruitDirected'; slotIndex: number }
  | { type: 'archiveUpgrade'; cardId: string }
  | { type: 'healBuilding' }
  | { type: 'useEvent'; eventId: string }
  | { type: 'endDay' }
  | { type: 'grow'; choice: 'deck' | 'round' | 'health' | 'block' };
