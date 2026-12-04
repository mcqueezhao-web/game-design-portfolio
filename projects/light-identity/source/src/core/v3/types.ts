// v3 新规则类型（契约：项目同步/接口契约_v1.md）
export type Color = 'red' | 'green' | 'blue' | 'yellow';
export type Rarity = 'common' | 'epic' | 'legendary';
export type Stage = 0 | 1 | 2;
export type CardKind =
  | 'killBoard' | 'protectBoard' | 'recruitBoard' | 'expelBoard'
  | 'revealCell' | 'markCell'
  | 'drawNext' | 'standDraw' | 'reclaim' | 'reorder' | 'expelDeck';

export interface CardDef {
  id: string;
  name: string;
  color: Color;
  rarity: Rarity;
  kind: CardKind;
  /** 三个阶段的数值/个数（Base / R1 / R2） */
  stages: [number, number, number];
}

export interface CardInstance {
  uid: number;
  defId: string;
}

export type CellState = 'EMPTY' | 'OCCUPIED' | 'CLEARED';

export interface Cell {
  idx: number;
  state: CellState;
  /** 真实身份（引擎私有，不得暴露给玩家端） */
  threat: boolean;
  /** 公开颜色（有实体时可见） */
  color: Color | null;
  /** 数字线索 = 自身 + 八邻中存活 Threat 数（D03 实时重算） */
  clue: number | null;
  /** 玩家已确认的身份：'T' | 'S' | null */
  revealed: 'T' | 'S' | null;
  /** 是否已被标记（= 数字已公开；未标记的格子数字对玩家不可见） */
  marked: boolean;
}

export interface Zones {
  draw: CardInstance[];
  discard: CardInstance[];
  hand: CardInstance[];
  field: CardInstance[];
  /** 下一钟额外抽牌数（来自 Y02 一类效果） */
  pendingDraw: number;
  reshuffles: number;
  drawnTotal: number;
}

export interface RunState {
  seed: number;
  night: number;
  clock: number;
  phase: 'clock' | 'nightEnd' | 'finished';
  cols: number;
  rows: number;
  cells: Cell[];
  hp: number;
  hpMax: number;
  score: number;
  dead: boolean;
  zones: Zones;
  /** 模板当前阶段（模板级，D24/D27） */
  stage: Record<string, Stage>;
  /** slot 池：每个槽位当前阶段（0/1/2） */
  slots: Stage[];
  log: EngineEvent[];
  nightStats: NightStats[];
}

export interface NightStats {
  night: number;
  threatStart: number;
  removed: number;
  leaked: number;
  damage: number;
  hpAfter: number;
  cleared: boolean;
}

export type Action =
  | { kind: 'check'; target: number; uid?: number }
  | { kind: 'mark'; target: number; uid?: number }
  | { kind: 'kill'; target: number; uid?: number }
  | { kind: 'protect'; target: number; uid?: number }
  | { kind: 'recruit'; target: number; uid?: number }
  | { kind: 'expel'; target: number; uid?: number }
  | { kind: 'play'; uid: number }
  | { kind: 'endClock' };

export type EngineEvent =
  | { type: 'CARD_PLAYED'; uid: number; defId: string; stage: Stage }
  | { type: 'CLUE_CHANGED'; idx: number; from: number | null; to: number | null }
  | { type: 'ENTITY_REMOVED'; idx: number; wasThreat: boolean; by: Action['kind'] }
  | { type: 'HP_CHANGED'; from: number; to: number; reason: string }
  | { type: 'SCORE_CHANGED'; delta: number; reason: string }
  | { type: 'NIGHT_STARTED'; night: number; cols: number; rows: number; threat: number; population: number }
  | { type: 'NIGHT_ENDED'; night: number; leaked: number; damage: number; cleared: boolean }
  | { type: 'RUN_FINISHED'; survived: boolean; score: number };
