import {describe as originalDescribe,nextCommand as originalNext,orderCards,targetScore,cardValue} from '../global/policy.mjs';
import {definition,targetsFor,publicBoard} from '../../dist/src/core/queries.js';
import {cardDefinitions,personById} from '../../dist/src/content/cards.js';
import {stageAbility} from '../../dist/src/content/progression.js';
import {inferPublic} from '../global/solver.mjs';

const identity=(s,id,k)=>s.board.find(c=>c.id===id)?.known??k[id];
const boardDef=c=>stageAbility(cardDefinitions[personById[c.personId].cardId],c.stage??1);
export function strongerTarget(s,d,id,k){
 const c=s.board.find(c=>c.id===id);if(!c)return targetScore(s,d,id,'combined',k);
 if(d.effect==='inspect'){
  if(c.known)return -100;
  const killers=Object.keys(s.cards).filter(i=>definition(s,i).effect==='kill').map(i=>definition(s,i));
  // Known-only killers need revelation; unknown-only inquisitor must retain its targets.
  const needs=killers.some(x=>x.target!=='unknown'&&(!x.targetColor||boardDef(c).color===x.targetColor));
  return k[id]==='threat'?(needs?120:5):targetScore(s,d,id,'combined',k);
 }
 if(d.effect==='recruit'&&identity(s,id,k)==='safe'){
  const a=boardDef(c);return targetScore(s,d,id,'combined',k)+(a.effect==='kill'?65:a.effect==='banish'&&!a.targetZones?30:0);
 }
 return targetScore(s,d,id,'combined',k);
}
// Public surrogate simulation of TWO draw windows, not a hidden-state rollout.
function queueValue(s,order){
 let queue=[...s.draw,...s.discard,...order],known=s.board.filter(c=>c.present&&c.known).length;
 const k=inferPublic(publicBoard(s),s.clueMode).inferred;
 let threats=s.board.filter(c=>c.present&&(c.known??k[c.id])==='threat').length;
 let safe=s.board.filter(c=>c.present&&(c.known??k[c.id])==='safe').length;
 let score=0,inspectCredit=0;
 for(let window=0;window<2;window++){
  let budget=3,visited=0;
  while(budget>0&&queue.length&&visited++<18){
   const id=queue.shift(),d=definition(s,id);budget--;let gain=0;
   if(d.effect==='draw'){budget+=d.drawCount??0;gain=2;}
   else if(d.effect==='inspect'){inspectCredit+=d.count??1;known+=d.count??1;gain=3;}
   else if(d.effect==='kill'&&threats>0&&(d.target!=='threat'||known>0)){const n=Math.min(threats,d.count??1);gain=18*n;threats-=n;}
   else if(d.effect==='recruit'&&(safe>0||inspectCredit>0)){gain=7;safe=Math.max(0,safe-1);inspectCredit=Math.max(0,inspectCredit-1);}
   else if(d.effect==='mark')gain=2;
   else if(d.timing==='field')gain=3;
   score+=gain/(window+1);
  }
 }
 return score;
}
export function plannedOrder(s,ids){
 if(ids.length<2)return [...ids];
 let best=orderCards(s,ids,'combined'),value=queueValue(s,best);
 // Deterministic pair-swap local search; capped, exact identity/queue order retained.
 for(let pass=0;pass<2;pass++){
  let improved=false;
  for(let i=0;i<Math.min(best.length,16);i++)for(let j=i+1;j<Math.min(best.length,16);j++){
   const next=[...best];[next[i],next[j]]=[next[j],next[i]];const v=queueValue(s,next);
   if(v>value){best=next;value=v;improved=true;}
  }
  if(!improved)break;
 }
 return best;
}
function loopTarget(s,d,id,k){
 const c=s.board.find(c=>c.id===id);
 if(!c){const a=s.cards[id]&&definition(s,id);if(!a)return -100;
  if(['banish','purge'].includes(d.effect))return ['sister','nomad','travelling-merchant','logistics','thief','banker','officer','reporter','shepherd'].includes(a.id)?-100:70;
  return targetScore(s,d,id,'combined',k);
 }
 const a=boardDef(c),who=identity(s,id,k);
 if(d.effect==='protect'&&a.id==='sister'&&who==='safe'&&(c.stage??1)===1&&s.night<4)return 200;
 if(d.effect==='recruit'&&who==='safe'){
  if(a.id==='sister')return (c.stage??1)>1?200:-100;
  if(['nomad','travelling-merchant','thief','banker','officer','reporter','shepherd','judge'].includes(a.id))return 120;
  return -100;
 }
 if(d.effect==='inspect')return !c.known?(['sister','nomad','travelling-merchant','banker','officer','reporter','shepherd'].includes(a.id)?100:20):-100;
 return targetScore(s,d,id,'combined',k);
}
export function policy(mode='baseline',strategy='combined'){
 const rank=(s,d,id,k)=>mode==='loop'?loopTarget(s,d,id,k):mode==='late'&&s.night>=3?strongerTarget(s,d,id,k):targetScore(s,d,id,strategy,k);
 function describe(s,unused,ctx={}){
  const out=originalDescribe(s,strategy,ctx);
  if(mode==='loop'||mode==='late'&&s.night>=3){
   for(const a of out.actions){
    if(!a.legal||(ctx.uses?.[a.id]??0)>=4)continue;
    if(a.targets.length)a.value=Math.max(-100,...a.targets.map(id=>rank(s,a.d,id,out.knowledge.inferred)));
    if(mode==='late'&&s.night>=3&&a.value>0&&a.d.effect==='kill')a.value+=150;
    if(mode==='loop'&&!a.field&&a.d.timing==='field')a.value=100;
   }
  }
  out.actionable=out.actions.some(a=>a.value>0);return out;
 }
 function nextCommand(s,unused,ctx={},desc){
  const p=s.phase;
  if(mode==='fifo'&&p.kind==='discard')return {type:'discard',cardId:plannedOrder(s,[...s.hand,...(p.intent==='night'?s.field:[])])[0]};
  if((mode==='loop'||mode==='late'&&s.night>=3)&&['target','choice'].includes(p.kind)){
   const k=inferPublic(publicBoard(s),s.clueMode).inferred;
   const d=p.kind==='target'?definition(s,p.cardId):p.task.ability;
   if(d&&(p.kind==='target'||p.task.kind==='applyMany')){
    const ids=p.kind==='target'?targetsFor(s,d,p.cardId):p.options.filter(id=>!p.selected.includes(id));
    const rs=ids.map(id=>({id,v:rank(s,d,id,k)})).sort((a,b)=>b.v-a.v||a.id.localeCompare(b.id));
    if(p.kind==='target')return rs[0]?.v>0?{type:'target',targetId:rs[0].id}:{type:'cancel'};
    if(p.selected.length>=p.min&&(!rs.length||rs[0].v<0))return {type:'confirmChoice'};
    return {type:'target',targetId:rs[0]?.id??ids[0]};
   }
  }
  return originalNext(s,strategy,ctx,desc);
 }
 return {describe,nextCommand};
}
