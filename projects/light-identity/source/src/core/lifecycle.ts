import { lifecycleRules } from '../config/lifecycle.js';
import { rules } from '../config/rules.js';
import { random, shuffle } from './random.js';
import type { Color, History, Identity, PersonTemplate, RunState, Stage } from './types.js';

export interface CandidateSnapshot {
  readonly night: number;
  readonly candidates: readonly { id: string; stage: Stage; weight: number; color: Color }[];
}
export interface NightSelection {
  debug: string[];
  snapshot: CandidateSnapshot;
  populationTarget: number;
  threatTarget: number;
  characters: { personId: string; stage: Stage; identity: Identity }[];
}

/** All four owned zones lock a template; display names are never used as keys. */
export function heldTemplates(s: RunState): Set<string> {
  const held = new Set<string>();
  for (const zone of [s.hand, s.draw, s.discard, s.field]) {
    for (const id of zone) {
      const personId = s.cards[id]?.personId;
      if (personId) held.add(personId);
    }
  }
  return held;
}

export function nextAppearanceStage(h: History): Stage {
  return h.nextStage ?? h.stage;
}

export function appearanceWeight(h: History): number {
  if (h.dead) return 0;
  if (nextAppearanceStage(h) === 1) return lifecycleRules.baseWeight;
  return Math.min(lifecycleRules.maxWeight,
    lifecycleRules.returnWeight + h.missed * lifecycleRules.absenceIncrement);
}

/** Take once at night start, before arrivals or any player action change ownership. */
export function snapshotCandidates(s: RunState, templates: readonly PersonTemplate[]): CandidateSnapshot {
  const held = heldTemplates(s);
  const seen = new Set<string>();
  const candidates: CandidateSnapshot['candidates'][number][] = [];
  for (const template of templates) {
    if (seen.has(template.id)) throw new Error('人物模板ID重复。');
    seen.add(template.id);
    const h = s.history[template.id];
    if (!h) throw new Error(`缺少人物履历：${template.id}`);
    if (!h.dead && !held.has(template.id)) {
      let weight = appearanceWeight(h);
      if (s.meta?.talents.includes('legendFavor') && template.rarity === 'legend') {
        weight = Math.round(weight * rules.meta.talents.legendFavor.legendWeight);
      }
      candidates.push({ id: template.id, stage: nextAppearanceStage(h), weight, color: template.color });
    }
  }
  return { night: s.night, candidates };
}

function sampleInteger(s: RunState, min: number, max: number): number {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || min > max) {
    throw new Error('人数区间配置无效。');
  }
  return min + Math.floor(random(s) * (max - min + 1));
}

/** Selection uses the frozen eligibility/weight snapshot, even if zones change later. */
export function selectNight(s: RunState, snapshot: CandidateSnapshot, config: {
  peopleMin: number; peopleMax: number; threatMin: number; threatMax: number; colorMin?: Partial<Record<Color,number>>;
}): NightSelection {
  if (snapshot.night !== s.night) throw new Error('不能使用其他夜晚的候选快照。');
  const populationTarget = sampleInteger(s, config.peopleMin, config.peopleMax);
  const threatTarget = sampleInteger(s, config.threatMin, config.threatMax);
  const available = [...snapshot.candidates];
  const picked: typeof available = [];
  const count = Math.min(populationTarget, available.length);
  const debug:string[]=[];
  const take=(pool:typeof available)=>{
    let roll=random(s)*pool.reduce((sum,c)=>sum+c.weight,0);
    const chosen=pool.find(c=>(roll-=c.weight)<0)??pool[pool.length-1]!;
    picked.push(chosen);available.splice(available.indexOf(chosen),1);
  };
  for(const color of ['red','green','blue','yellow'] as const){
    const minimum=config.colorMin?.[color]??0;
    if(!Number.isInteger(minimum)||minimum<0)throw new Error('颜色最低数量配置无效。');
    const eligible=available.filter(c=>c.color===color).length;
    for(let i=0;i<Math.min(minimum,eligible)&&picked.length<count;i++)take(available.filter(c=>c.color===color));
    const actual=picked.filter(c=>c.color===color).length;
    if(actual<minimum)debug.push(`[颜色Min不足] 第${s.night+1}夜 ${color}：要求${minimum}，合格候选${eligible}，保底抽取${actual}；保留死亡排除与同名锁定。`);
  }
  while(picked.length<count)take(available);
  // Keep the sampled target for diagnostics; shortage never changes its interval.
  const threats = new Set(shuffle(picked, s).slice(0, threatTarget).map(c => c.id));
  return {
    debug, snapshot, populationTarget, threatTarget,
    characters: picked.map(c => ({ personId: c.id, stage: c.stage,
      identity: threats.has(c.id) ? 'threat' : 'safe' })),
  };
}

/** Called once when committing a selection; never at every daytime lock/unlock. */
export function commitNightSelection(s: RunState, selection: NightSelection): void {
  if (selection.snapshot.night !== s.night) throw new Error('候选快照夜晚不一致。');
  if (s.lifecycleCommittedNight === s.night) throw new Error('本夜人物抽取已结算。');
  const selected = new Set(selection.characters.map(c => c.personId));
  for (const candidate of selection.snapshot.candidates) {
    const h = s.history[candidate.id]!;
    if (selected.has(candidate.id)) {
      h.stage = candidate.stage;
      h.nextStage = candidate.stage;
      // Confirmed: spawning at 280 keeps 280, rather than resetting to 200.
    } else if (candidate.stage > 1) {
      const maxMisses = (lifecycleRules.maxWeight - lifecycleRules.returnWeight) / lifecycleRules.absenceIncrement;
      h.missed = Math.min(maxMisses, h.missed + 1);
    }
  }
  s.lifecycleCommittedNight = s.night;
}

/** Board lifecycle only. Removing a player card must not call this helper. */
export function recordBoardDeparture(s: RunState, personId: string,
  reason: 'kill' | 'banish' | 'protect' | 'recruit' | 'natural'): void {
  const h = s.history[personId];
  if (!h) throw new Error(`缺少人物履历：${personId}`);
  if (reason === 'kill') {
    // D22: 击杀 = 本局永久锁定该模板；D23: 阶段退回 Base。
    h.dead = true;
    if (lifecycleRules.killResetsTemplateStage) { h.stage = 1; h.nextStage = 1; }
    return;
  }
  if (h.dead) return;
  h.exits++;
  if (reason === 'banish') h.tags.push('驱逐');
  if (reason === 'protect') h.tags.push('保护');
  // D23: 棋盘离场（驱逐/保护/招募/自然）不再升级；成长只能来自"驱逐牌库"。
  if (!lifecycleRules.growthOnBoardDeparture) return;
  if (reason !== 'banish' && reason !== 'protect') return;
  h.nextStage = Math.min(lifecycleRules.stageCap, nextAppearanceStage(h) + 1) as Stage;
}

/** D23：把牌库里的一张真副本驱逐掉 → 该牌模板的阶段记录 +1（封顶 R2）。 */
export function upgradeByDeckExpel(s: RunState, personId: string): Stage {
  const h = s.history[personId];
  if (!h) throw new Error(`缺少人物履历：${personId}`);
  if (h.dead) return nextAppearanceStage(h);
  h.nextStage = Math.min(lifecycleRules.stageCap, nextAppearanceStage(h) + 1) as Stage;
  return h.nextStage;
}
