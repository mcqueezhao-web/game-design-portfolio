import { defFor, personById } from '../content/cards.js';
import { stageAbility } from '../content/progression.js';
import { definition } from './queries.js';
import type { CardDefinition, Identity, RunState, Task } from './types.js';

export interface GameEvent {
 kind:'inspect'|'recruit'|'protect'|'kill'|'banish'|'draw'|'refill'|'roundEnd';
 target?:string; identity?:Identity; newCard?:string;
 departed?:{source:string;ability:CardDefinition;zone:'board'|'field'|'other';x?:number;y?:number;index?:number};
}

/** Snapshot triggers in board reading order, then field order; new work joins the queue tail. */
export function collectTriggers(s:RunState,event:GameEvent):Task[] {
 const sources:{source:string;ability:CardDefinition;group:number;order:number;column:number;departed?:boolean}[]=[];
 for(const c of [...s.board].sort((a,b)=>a.y-b.y||a.x-b.x))if(c.present){
  const d=stageAbility(defFor(personById[c.personId]!.cardId)!,c.stage??1);
  if(d.timing==='continuous')sources.push({source:c.id,ability:d,group:0,order:c.y,column:c.x});
 }
 for(const [index,id] of s.field.entries()){
  const removed=event.departed?.zone==='field'?event.departed.index:undefined;
  sources.push({source:id,ability:definition(s,id),group:1,order:index+(removed!==undefined&&index>=removed?1:0),column:0});
 }
 if(event.departed?.ability.deathrattle){
  const p=event.departed;
  sources.push({source:p.source,ability:p.ability,departed:true,group:p.zone==='board'?0:p.zone==='field'?1:2,
   order:p.zone==='board'?p.y??0:p.index??0,column:p.x??0});
 }
 sources.sort((a,b)=>a.group-b.group||a.order-b.order||a.column-b.column);
 const tasks:Task[]=[];s.triggerCounts??={};
 for(const {source,ability:d,departed} of sources){
  if(departed){tasks.push({kind:d.id==='hunter'?'randomKill':'stopPlaying',source,ability:{...d}});continue;}
  if(d.timing==='continuous'){
   const eventFor:Record<string,string>={'old-patrol':'inspect','old-noble':'banish','old-charlatan':'recruit','old-gentleman':'kill'};
   if(eventFor[d.id]===event.kind)tasks.push({kind:'continuous',source,ability:d,target:event.target});
   continue;
  }
  if(!d.trigger)continue;
  const matches=d.trigger==='safeInspect'?event.kind==='inspect'&&event.identity==='safe':d.trigger===event.kind;
  if(!matches)continue;
  if(d.id==='sister'&&(s.triggerDepth??0)>0)continue;
  if(d.id==='sister'&&((d.version===1&&s.drawEvents!==2)||(d.version!==1&&(s.drawEvents??0)<2)))continue;
  if(d.id==='oracle'&&s.lastPlayedColor!=='green')continue;
  const key=`${s.night}:${d.triggerScope==='night'?'night':s.round}:${source}:${d.trigger}`;
  const used=s.triggerCounts[key]??0;
  if(d.triggerLimit!==undefined&&used>=d.triggerLimit)continue;
  s.triggerCounts[key]=used+1;
  tasks.push({kind:'trigger',source,ability:{...d},target:event.target,extra:event.newCard?[event.newCard]:[]});
 }
 return tasks;
}
