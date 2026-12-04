import {dispatch} from '../../dist/src/core/engine.js';
import {definition,targetsFor,clue} from '../../dist/src/core/queries.js';
import {rules} from '../../dist/src/config/rules.js';
export const strategies=['rules','growth','information'];
export const tick=s=>s.night*6+s.round-1;
export function available(s,id,field=false){
 const d=definition(s,id),deployment=!field&&['field','continuous'].includes(d.timing);
 const targets=deployment||['draw','drawBonus','schedule'].includes(d.effect)?[]:targetsFor(s,d,id);
 const result=dispatch(s,{type:field?'activate':'play',cardId:id});
 return {id,name:d.name,definition:d.id,effect:d.effect,legal:!result.error,reason:result.error??null,targets,targetCount:targets.length,field,d};
}
// Only public facts enter target ranking. Hidden identity and RNG state are never read.
export function riskEstimate(s,id){
 const c=s.board.find(c=>c.id===id);if(!c)return 1;if(c.known)return c.known==='safe'?0:1;
 const n=rules.nights[s.night];let risk=(n.threatMin+n.threatMax)/2/Math.max(1,s.board.filter(x=>x.present).length);
 for(const a of s.board.filter(x=>x.marked))if(Math.max(Math.abs(a.x-c.x),Math.abs(a.y-c.y))<=1){
  const near=s.board.filter(x=>x.present&&Math.max(Math.abs(a.x-x.x),Math.abs(a.y-x.y))<=1);
  const unknown=near.filter(x=>!x.known).length;
  if(unknown)risk=Math.min(risk,Math.max(0,(clue(s,a)-near.filter(x=>x.known==='threat').length)/unknown));
 }
 return risk; // A local heuristic, NOT a Bayesian posterior or guaranteed probability.
}
export function targetValue(s,d,id,strategy,ctx={}){
 const c=s.board.find(c=>c.id===id);
 if(!c){return d.effect==='recover'?20:-100;}
 switch(d.effect){
  case 'recruit':return c.known==='safe'?100:(!c.known&&strategy==='growth'&&s.health>=2&&!ctx.risky&&riskEstimate(s,id)<=.35?50-riskEstimate(s,id)*10:-100);
  case 'inspect':return !c.known?30-riskEstimate(s,id): -100;
  case 'mark':return !c.marked?15:d.id==='tarot'&&!c.known?30:-100;
  case 'kill':return c.known==='threat'?35:-100;
  case 'banish':return c.known==='threat'?30:-100;
  case 'protect':return c.known==='safe'&&s.round===6?10:-100;
  default:return -100;
 }
}
export function rankedTargets(s,d,ids,strategy,ctx){return ids.map(id=>({id,v:targetValue(s,d,id,strategy,ctx)})).sort((a,b)=>b.v-a.v||a.id.localeCompare(b.id));}
export function actionValue(s,a,strategy,ctx={}){
 if(!a.legal)return -100;
 const d=a.d;
 if((ctx.uses?.[a.id]??0)>=4)return -100;
 if(!a.field&&(d.timing==='field'||d.timing==='continuous'))return d.timing==='continuous'?-100:25;
 if(d.effect==='draw')return s.draw.length+s.discard.length?45:-100;
 if(d.effect==='drawBonus')return 20;
 if(d.id==='judge'||d.effect==='swap'||['schedule','purge'].includes(d.effect))return -100;
 const best=rankedTargets(s,d,a.targets,strategy,ctx)[0]?.v??-100;if(best<0)return best;
 if(d.effect==='inspect')return strategy==='information'?90:60;
 if(d.effect==='mark')return strategy==='information'?80:20;
 if(d.effect==='recruit')return strategy==='information'?70:100;
 return best;
}
export function describe(s,strategy,ctx={}){
 const hand=s.hand.map(id=>available(s,id)),field=s.field.filter(id=>definition(s,id).active).map(id=>available(s,id,true));
 const actions=[...hand,...field].map(a=>({...a,value:actionValue(s,a,strategy,ctx)}));
 const safe=s.board.filter(c=>c.present&&c.known==='safe');
 const recruiters=actions.filter(a=>a.legal&&a.d.effect==='recruit'&&(a.field||!['field','continuous'].includes(a.d.timing)));
 const canRecruit=c=>recruiters.some(a=>a.targets.includes(c.id));
 const blocked=safe.filter(c=>!canRecruit(c)).map(c=>({id:c.id,reason:c.protected?'protected':s.playBlockedRound===s.round?'playBlocked':!s.hand.some(id=>definition(s,id).effect==='recruit')&&!s.field.some(id=>definition(s,id).active&&definition(s,id).effect==='recruit')?'noRecruitCard':'otherLegality'}));
 const legalCounts=Object.fromEntries(['inspect','mark','recruit','protect','kill','banish'].map(effect=>[effect,new Set(actions.filter(a=>a.legal&&a.effect===effect).flatMap(a=>a.targets)).size]));
 return {hand:hand.map(({d,...a})=>a),field:s.field.map(id=>({id,name:definition(s,id).name})),drawSize:s.draw.length,discardSize:s.discard.length,
  knownSafe:safe.length,knownThreat:s.board.filter(c=>c.present&&c.known==='threat').length,unknown:s.board.filter(c=>c.present&&!c.known).length,
  blocked,departedSafe:s.board.filter(c=>!c.present&&c.record?.known==='safe'&&c.leaveReason!=='招募').map(c=>({id:c.id,reason:c.leaveReason})),legalCounts,
  legal:hand.some(a=>a.legal),actionable:actions.some(a=>a.value>0),growth:actions.some(a=>a.value>0&&a.d.effect==='recruit'&&(a.field||!['field','continuous'].includes(a.d.timing))),safeGrowth:safe.some(canRecruit),actions};
}
export function nextCommand(s,strategy,ctx,description){
 const p=s.phase;
 if(p.kind==='opening')return {type:'advanceOpening'};
 if(p.kind==='result')return {type:'continue'};
 if(p.kind==='maintenance')return {type:'endMaintenance'};
 if(p.kind==='regionSelect')return {type:'pickRegion',region:p.options[0]};
 if(p.kind==='day')return {type:'endDay'};
 if(p.kind==='discard')return {type:'discard',cardId:s.hand[0]??s.field[0]};
 if(p.kind==='target'){
  const ranked=rankedTargets(s,definition(s,p.cardId),targetsFor(s,definition(s,p.cardId),p.cardId),strategy,ctx);
  return ranked[0]?.v>=0?{type:'target',targetId:ranked[0].id}:{type:'cancel'};
 }
 if(p.kind==='choice'){
  const ids=p.options.filter(id=>!p.selected.includes(id)),t=p.task;
  if(ids.includes('action:no')){
   const d=t.ability;const useful=d&&(d.effect==='draw'||d.id==='messenger'||(d.scoreBonus??0)>0||rankedTargets(s,d,targetsFor(s,d,t.source),strategy,ctx).some(x=>x.v>0));
   return {type:'target',targetId:useful?'action:yes':'action:no'};
  }
  if(ids.includes('action:recruit'))return {type:'target',targetId:'action:recruit'};
  if(['purgeApply','judgeDraw'].includes(t.kind)&&p.min===0)return {type:'confirmChoice'};
  let ranked;
  if(t.ability&&t.kind==='applyMany')ranked=rankedTargets(s,t.ability,ids,strategy,ctx);
  else if(['markMany','pairMark'].includes(t.kind))ranked=rankedTargets(s,{effect:'mark'},ids,strategy,ctx);
  else if(t.kind==='killMany')ranked=rankedTargets(s,{effect:'kill'},ids,strategy,ctx);
  else ranked=ids.map(id=>({id,v:0}));
  if((!ranked.length||ranked[0].v<0)&&p.selected.length>=p.min)return {type:'confirmChoice'};
  return {type:'target',targetId:ranked[0]?.id??ids[0]};
 }
 if(p.kind==='playing'){
  const choices=(description??describe(s,strategy,ctx)).actions.filter(a=>a.value>0).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
  if(ctx.actions>=80)return {type:'endRound'};
  return choices.length?{type:choices[0].field?'activate':'play',cardId:choices[0].id}:{type:'endRound'};
 }
 throw Error('Unsupported phase '+p.kind);
}
