import { defFor, personById } from '../content/cards.js';
import { stageAbility } from '../content/progression.js';
import { zoneTargets } from './zones.js';
import { appearanceWeight } from './lifecycle.js';
import type { CardDefinition, Cell, RunState } from './types.js';

export function definition(state:RunState,id:string):CardDefinition {
 const card=state.cards[id],def=card&&defFor(card.definitionId);
 if(!def)throw new Error('找不到卡牌定义');
 return stageAbility(def,card.version??1);
}
export function inClueRange(s:RunState,a:Cell,b:Cell):boolean {
 const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
 return s.clueMode==='neighbors8'?dx<=1&&dy<=1:dx+dy<=1;
}
export function clue(s:RunState,c:Cell):number {
 return s.board.filter(n=>n.present&&n.identity==='threat'&&inClueRange(s,c,n)).length;
}
export function targetsFor(s:RunState,d:CardDefinition,source?:string):string[] {
 const zones=d.targetZones??['board'];
 const owned=zoneTargets(s,zones.filter(z=>z!=='board')).filter(id=>{
  if(id===source)return false;
  const c=s.cards[id]!;
  if(d.effect==='recover'&&definition(s,id).color==='yellow')return false;
  if(d.notColor&&definition(s,id).color===d.notColor)return false;
  if(d.effect==='purge'&&definition(s,id).color==='blue')return false;
  return d.target==='unknown'?!c.known:d.target==='known'?!!c.known:d.target==='safe'?c.known==='safe':d.target==='threat'?c.known==='threat':true;
 });
 const board=s.board.filter(c=>{
  if(!zones.includes('board')||!c.present||d.effect==='retire')return false;
  if(c.protected&&['kill','banish','recruit','protect','swap'].includes(d.effect))return false;
  if(d.effect==='swap'&&!s.board.some(n=>n.present&&!n.protected&&n.id!==c.id&&(!d.swapAdjacent||Math.abs(n.x-c.x)+Math.abs(n.y-c.y)===1)))return false;
  // 调查警员：第一名可任意选（第二名为“可选相邻”，见 engine 的 pairSecond），
  // 所以不再要求“第一名必须有相邻者”；孤立格也可以只标记一张。
  if(d.id==='tarot'&&c.marked&&c.known)return false;
  if(d.targetColor&&personById[c.personId]!.color!==d.targetColor)return false;
  if(d.clueBelow!==undefined&&(!c.marked||clue(s,c)>=d.clueBelow))return false;
  if(d.clueAbove!==undefined&&(!c.marked||clue(s,c)<=d.clueAbove))return false;
  if(d.target==='unknown'&&c.known!==null)return false;
  if(d.target==='known'&&c.known===null)return false;
  if(d.target==='safe'&&c.known!=='safe')return false;
  if(d.target==='threat'&&c.known!=='threat')return false;
  if(d.target==='marked'&&!c.marked)return false;
  if(d.adjacentOnly&&!s.board.some(n=>n.present&&n.id!==c.id&&Math.abs(n.x-c.x)<=1&&Math.abs(n.y-c.y)<=1))return false;
  return true;
 });
 return [...owned,...board.map(c=>c.id)];
}
export function legalTargets(s:RunState,cardId:string):string[] {
 if(s.phase.kind==='choice')return s.phase.options;
 return targetsFor(s,definition(s,cardId),cardId);
}
export function returnWeight(s:RunState,personId:string):number{return appearanceWeight(s.history[personId]!);}
export function cardName(s:RunState,id:string):string{return definition(s,id).name;}
export function publicBoard(s:RunState){
 return s.board.map(c=>({id:c.id,x:c.x,y:c.y,personId:c.present?c.personId:'',known:c.present?c.known:c.record?.known??null,record:c.record,
  present:c.present,marked:c.marked,protected:c.present&&c.protected,leaveReason:c.leaveReason,
  number:c.marked?clue(s,c):null,stage:c.stage??1,dead:false,resistance:c.resistance??0}));
}
