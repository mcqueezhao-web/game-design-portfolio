// Diagnostics only. The policy is unchanged; observations never select actions.
import {definition,targetsFor} from '../../dist/src/core/queries.js';
import {personById} from '../../dist/src/content/cards.js';
import {describe,tick,available} from './policy.mjs';
import {distribution,proportion,summarize} from './statistics.mjs';
const time=s=>({night:s.night+1,round:s.round,tick:tick(s)});
const bump=(o,k)=>o[k]=(o[k]??0)+1;
const unsupported=d=>d.id==='judge'||['swap','schedule','purge','retire'].includes(d.effect)||d.effect==='banish'&&d.targetZones?.every(z=>z!=='board')||d.effect==='kill'&&d.target==='unknown';
export function targetConstraints(s,a){
 const d=a.d,board=s.board.filter(c=>c.present),facts=[];
 if(a.legal)return facts;
 if(s.playBlockedRound===s.round)facts.push('本时段禁止出牌');
 if(!a.targetCount){
  facts.push(`目标要求:${d.target??'any'};区域:${(d.targetZones??['board']).join('+')}`);
  const matches=board.filter(c=>d.target==='unknown'?!c.known:d.target==='known'?!!c.known:d.target==='safe'?c.known==='safe':d.target==='threat'?c.known==='threat':true);
  if(!(d.targetZones??['board']).includes('board'))facts.push('指定牌区内无符合身份/颜色条件的其他牌');
  else if(!matches.length)facts.push(`场上没有${d.target??'any'}身份条件的人物`);
  else if(['recruit','kill','banish','protect','swap'].includes(d.effect)&&matches.every(c=>c.protected))facts.push('身份匹配人物全部受保护');
  if(d.clueBelow!==undefined||d.clueAbove!==undefined)facts.push(`要求已标记且线索${d.clueBelow!==undefined?'<'+d.clueBelow:'>'+d.clueAbove}`);
  if(d.targetColor)facts.push('还要求人物颜色:'+d.targetColor);
  if(d.swapAdjacent)facts.push('还要求相邻交换搭档');
 }
 return facts;
}
export function classifyContribution(c){
 if(c.effective)return 'effective';
 if(!c.drawn&&!c.firstHand)return 'C1';
 if(c.unsupportedLegal)return 'C5';
 if(!c.exposures.length||c.futureOnlyAtHorizon)return 'C6';
 if(c.used)return 'C4';
 if(c.exposures.some(e=>e.legal))return 'C3';
 return 'C2';
}
export function counterplay(s,desc){
 const old=s.board.filter(c=>c.present&&personById[c.personId]?.cardId==='old-patrol');
 const categories=new Set();
 for(const a of desc.actions.filter(a=>a.legal)){
  if(!a.field&&['field','continuous'].includes(a.d.timing))continue;
  for(const id of a.targets){
   const c=s.board.find(c=>c.id===id);if(!c)continue;
   if(old.some(o=>o.id===id)&&(a.effect==='banish'||a.effect==='recruit'&&c.known==='safe'||a.effect==='kill'&&c.known==='threat'&&!c.resistance))categories.add('remove');
   if(a.effect==='recruit'&&c.known==='safe')categories.add('alternateGrowth');
   if(a.effect==='protect'&&c.known==='safe')categories.add('preserveInformation');
   if(a.effect==='mark'&&!c.marked)categories.add('information');
  }
  if(a.effect==='draw'&&s.draw.length+s.discard.length>0)categories.add('resourceSearch');
  if(a.effect==='recover'&&a.targets.length)categories.add('recover');
 }
 return {categories:[...categories],direct:categories.has('remove')||categories.has('alternateGrowth'),broad:categories.size>0};
}
export function collector(){
 const cards=new Map(),publicSafe=new Map(),decisions=[],old=[],commandTrace=[];
 let source=null,sequence=0,destructive=false,oldLeaves=0,oldSafeLeaves=0;
 const registerSafe=s=>{for(const c of s.board)if(c.present&&c.known==='safe'){
  const key=s.night+':'+c.personId;if(!publicSafe.has(key))publicSafe.set(key,{...time(s),personId:c.personId,recruited:false});
 }};
 return {
  observe(s,type,d,context){
   source=context.source;sequence=context.sequence;
   // Exclude an identity exposed only by the recruit/kill resolution itself.
   if(type==='event'&&d.kind==='inspect'||type==='feedback'&&d.kind==='inspect')registerSafe(s);
   if(type==='attempt'&&d.known==='safe')registerSafe(s);
   if(type==='recruited'){
    const card=s.cards[d.id],def=definition(s,d.id);
    cards.set(d.id,{stage:card.version??1,name:def.name,effect:def.effect,timing:def.timing,exposures:[],reasons:{},constraints:{},unsupportedLegal:false});
    const entry=publicSafe.get(s.night+':'+card.personId);if(entry)entry.recruited=true;
   }
   if(type==='bonusScheduled'&&cards.has(d.id))cards.get(d.id).scheduledAt=time(s);
   if(type==='leave'&&d.reason==='驱逐'&&s.effectSource==='老巡警'){
    oldLeaves++;if(d.cell.known==='safe')oldSafeLeaves++;
   }
   if(type==='oldPatrol'){
    // Counterfactual immediate post-chain action legality, not a player action mid-chain.
    const probe={...s,phase:{kind:'playing'},tasks:[],resolving:null,discard:[...s.discard,...(s.resolving?[s.resolving]:[])]};
    const checked=[...s.hand,...s.field].filter(id=>definition(s,id).effect==='recruit').map(id=>available(probe,id,s.field.includes(id)));
    if(checked.some(a=>a.reason?.startsWith('内部错误')))throw Error('Invalid diagnostic legality probe: '+checked.find(a=>a.reason?.startsWith('内部错误')).reason);
    const recruiters=checked.filter(a=>a.legal&&(a.field||!['field','continuous'].includes(a.d.timing)));
    const targets=[...new Set(recruiters.flatMap(a=>a.targets))];
    const safeTargets=targets.filter(id=>s.board.some(c=>c.id===id&&c.known==='safe'));
    const lost=targets.filter(id=>d.targets.includes(id)),lostSafe=safeTargets.filter(id=>d.targets.includes(id));
    const closed=safeTargets.length>0&&lostSafe.length===safeTargets.length;
    const closedAll=targets.length>0&&lost.length===targets.length;
    old.push({...time(s),sequence,rng:s.rng,selected:d.targets,knownSafeSelected:d.targets.filter(id=>s.board.find(c=>c.id===id)?.known==='safe').length,targets,safeTargets,lost,lostSafe,closed,closedAll,
     preDestruction:!destructive,priorDecisionCount:decisions.filter(x=>x.night===s.night+1&&x.oldPresent).length});
    if(lostSafe.length)destructive=true;
   }
  },
  decision(s,desc){
   registerSafe(s);
   const oldPresent=s.board.some(c=>c.present&&personById[c.personId]?.cardId==='old-patrol');
   if(oldPresent)decisions.push({...time(s),sequence,oldPresent,beforeFirstDestruction:!destructive,...counterplay(s,desc)});
   for(const a of desc.actions){const c=cards.get(a.id);if(!c)continue;
    const deployment=!a.field&&['field','continuous'].includes(a.d.timing);
    const targetlessAllowed=deployment||['draw','drawBonus','schedule'].includes(a.effect);
    const usable=a.legal&&(targetlessAllowed||a.targetCount>0);
    const assessed=usable?a:{...a,legal:false,reason:a.reason??'可空结算，但没有合法效果目标'};
    const facts=targetConstraints(s,assessed),e={...time(s),sequence,legal:usable,engineAccepts:a.legal,reason:assessed.reason,constraints:facts,targetCount:a.targetCount,value:a.value,field:a.field};
    c.exposures.push(e);if(!usable)bump(c.reasons,assessed.reason??'unknown');
    for(const fact of facts)bump(c.constraints,fact);
    if(usable&&unsupported(a.d))c.unsupportedLegal=true;
   }
  },
  command(before,cmd,after){commandTrace.push({...time(before),command:cmd,rng:after.rng,phase:after.phase.kind});},
  finish(r){
   for(const c of r.cards){Object.assign(c,cards.get(c.id));
    c.useDelay=c.used?c.used.tick-c.recruited.tick:null;
    c.futureOnlyAtHorizon=!!(c.scheduledAt&&c.scheduledAt.tick===r.endTick&&!c.effective&&r.outcome==='result');
    c.cause=classifyContribution(c);
    c.horizonCensored=!c.effective&&c.censorReason==='night2-horizon';
   }
   r.followup={old,oldLeaves,oldSafeLeaves,decisions,publicSafe:[...publicSafe.values()],commandTrace};return r;
  }
 };
}
export function stageSummary(runs){
 const groups=new Map();
 for(const r of runs)for(const c of r.cards){const key=c.definition+':'+c.stage;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(c);}
 return [...groups.entries()].map(([key,cs])=>{
  const causes={},reasons={},constraints={};for(const c of cs){bump(causes,c.cause);for(const [k,n]of Object.entries(c.reasons))reasons[k]=(reasons[k]??0)+n;for(const [k,n]of Object.entries(c.constraints??{}))constraints[k]=(constraints[k]??0)+n;}
  return {key,name:cs[0].name,stage:cs[0].stage,n:cs.length,draw:proportion(cs.filter(c=>c.drawn).length,cs.length),use:proportion(cs.filter(c=>c.used).length,cs.length),effective:proportion(cs.filter(c=>c.effective).length,cs.length),
   drawDelay:distribution(cs.map(c=>c.drawDelay)),useDelay:distribution(cs.map(c=>c.useDelay)),effectiveDelay:distribution(cs.map(c=>c.effectiveDelay)),causes,reasons,constraints,small:cs.length<30};
 }).sort((a,b)=>a.key.localeCompare(b.key));
}
export function followupSummary(runs){
 const base=summarize(runs),old=runs.flatMap(r=>r.followup.old),states=runs.flatMap(r=>r.followup.decisions),pre=states.filter(s=>s.beforeFirstDestruction),safe=runs.flatMap(r=>r.followup.publicSafe);
 const causes={};for(const r of runs)for(const c of r.cards)bump(causes,c.cause);
 const counter=xs=>({n:xs.length,available:proportion(xs.filter(x=>x.broad).length,xs.length),none:proportion(xs.filter(x=>!x.broad).length,xs.length),direct:proportion(xs.filter(x=>x.direct).length,xs.length),categories:Object.fromEntries(['remove','alternateGrowth','preserveInformation','information','resourceSearch','recover'].map(k=>[k,xs.filter(x=>x.categories.includes(k)).length]))});
 const destructiveRuns=runs.filter(r=>r.followup.old.some(t=>t.lostSafe.length));
 const hadOpportunity=r=>{const first=r.followup.old.find(t=>t.lostSafe.length);return r.followup.decisions.some(d=>d.sequence<first.sequence&&d.broad);};
 return {...base,knownSafeAtPeriodStart:distribution(runs.flatMap(r=>r.periods.filter(p=>p.decisions.length).map(p=>p.decisions[0].knownSafe))),
  publicSafeConversion:proportion(safe.filter(s=>s.recruited).length,safe.length),
  oldDetail:{triggers:old.length,banished:runs.reduce((n,r)=>n+r.followup.oldLeaves,0),banishedSafe:runs.reduce((n,r)=>n+r.followup.oldSafeLeaves,0),lostRecruitable:old.reduce((n,t)=>n+t.lost.length,0),lostRecruitableSafe:old.reduce((n,t)=>n+t.lostSafe.length,0),closedSafe:old.filter(t=>t.closed).length,closedAll:old.filter(t=>t.closedAll).length,
   closePerTrigger:proportion(old.filter(t=>t.closed).length,old.length),runsClosed:proportion(runs.filter(r=>r.followup.old.some(t=>t.closed)).length,runs.length),
   counterBeforeFirstDamage:proportion(destructiveRuns.filter(hadOpportunity).length,destructiveRuns.length),noDecisionBeforeDamage:destructiveRuns.filter(r=>!r.followup.decisions.some(d=>d.sequence<r.followup.old.find(t=>t.lostSafe.length).sequence)).length},
  counterplay:counter(states),counterplayBeforeDamage:counter(pre),causes,stages:stageSummary(runs)};
}
