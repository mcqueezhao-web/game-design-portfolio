import {definition,targetsFor} from '../../dist/src/core/queries.js';
import {startingDeck,personById} from '../../dist/src/content/cards.js';
import {tick,describe,nextCommand} from './policy.mjs';
const clock=s=>({night:s.night+1,round:s.round,tick:tick(s)});
export function simulate(engine,initial,strategy,off=false,onCommand,diagnostic={}){
 let s=structuredClone(initial),source=null,sequence=0,steps=0,naturalIndex=0,naturalBonus=[],bonusQueue=[];
 const periods=new Map(),cards=[],attempts=[],safe=new Map(),events=[],used={},marks=new Set(),drawTickets=[];
 const result={seed:s.seed,strategy,group:off?'B':'A',initialHash:null,periods:[],cards,attempts,events,oldTriggers:0,oldSafe:0,closedWindows:0,oldSelections:[],nights:{},starter:{},unsupported:{},capHits:0};
 for(const id of startingDeck)result.starter[id]={draws:0,uses:0,usedDraws:0,unable:0,targetSum:0,assessed:0,reasons:{}};
 const held=state=>Object.values(state.cards).filter(c=>c.personId).length;
 function period(state){const k=tick(state);if(!periods.has(k))periods.set(k,{...clock(state),decisions:[],events:[],oldDeparted:[],closedWindows:0});return periods.get(k);}
 function remember(state){for(const c of state.board)if(c.known==='safe'&&c.present){const key=state.night+':'+c.personId;if(!safe.has(key))safe.set(key,{night:state.night+1,personId:c.personId,first:tick(state),outcome:'stillPresent'});}}
 function effective(state,kind){const c=cards.find(c=>c.id===source);if(c&&!c.effective){c.effective={...clock(state),sequence,kind};}}
 function drawn(state,id,from){
  const d=state.cards[id]?.definitionId;
  if(result.starter[d]){result.starter[d].draws++;drawTickets.push({id,definition:d,assessed:false});}
  const c=cards.find(c=>c.id===id);if(c&&!c.drawn)c.drawn={...clock(state),sequence,from};if(c&&!c.firstHand)c.firstHand={...clock(state),sequence,from:'draw'};
 }
 function observe(state,type,data){
  sequence++;remember(state);
  if(type==='source'){source=data.id;if(data.phase==='natural-draw'){naturalIndex=0;naturalBonus=bonusQueue;bonusQueue=[];}}
  if(type==='task'){if(data.task.source)source=data.task.source;else if(['endPeriod','prepareDiscard','protectAtEnd'].includes(data.task.kind))source=null;}
  if(type==='use'||type==='deploy'){
   source=data.id;used[tick(state)+':'+data.id]=(used[tick(state)+':'+data.id]??0)+1;
   const d=state.cards[data.id]?.definitionId;if(result.starter[d]){result.starter[d].uses++;const ticket=drawTickets.findLast(t=>t.id===data.id);if(ticket&&!ticket.used){ticket.used=true;result.starter[d].usedDraws++;}}
   const c=cards.find(c=>c.id===data.id);if(c&&!c.used)c.used={...clock(state),sequence,kind:type};
  }
  if(type==='bonusScheduled')bonusQueue.push({id:data.id,count:data.count});
  if(type==='draw'){
   drawn(state,data.id,source===null?'自然抽牌':state.effectSource??source);effective(state,'draw');
   if(source===null&&++naturalIndex>3){let offset=naturalIndex-4;for(const bonus of naturalBonus){if(offset<bonus.count){const old=source;source=bonus.id;effective(state,'bonus-draw-realized');source=old;break;}offset-=bonus.count;}}
  }
  if(type==='transferHand'){effective(state,'recover-to-hand');const c=cards.find(c=>c.id===data.id);if(c&&!c.firstHand)c.firstHand={...clock(state),sequence,from:'transfer'};}
  if(type==='refill')for(const c of cards)if(data.ids.includes(c.id)&&!c.window)c.window={...clock(state),sequence};
  if(type==='recruited')cards.push({id:data.id,definition:state.cards[data.id].definitionId,personId:state.cards[data.id].personId,recruited:{...clock(state),sequence},position:data.position,drawAhead:state.draw.length,window:null,drawn:null,used:null,effective:null});
  if(type==='attempt')attempts.push({...clock(state),sequence,...data});
  if(type==='event'&&data.kind==='inspect')effective(state,'inspect');
  if(type==='event'&&data.kind==='recruit')effective(state,'recruit');
  if(type==='event'&&data.kind==='protect'){
   if(state.board.find(c=>c.id===data.target)?.known==='safe')effective(state,'protect-known-safe');
  }
  if(type==='award'&&data.amount>0)effective(state,'positive-score');
  if(type==='feedback'&&data.kind==='mark'){
   const key=state.night+':'+data.target;if(!marks.has(key)){effective(state,'new-mark');marks.add(key);}
  }
  if(type==='feedback'&&['banish','kill','retire'].includes(data.kind)){const c=cards.find(c=>c.id===data.target);if(c)c.removed={...clock(state),sequence,reason:data.kind};}
  if(type==='event'&&data.kind==='kill'&&data.identity==='threat')effective(state,'kill-threat');
  if(type==='leave'){
   const c=data.cell,key=state.night+':'+c.personId;
   if(c.known==='safe'&&!safe.has(key))safe.set(key,{night:state.night+1,personId:c.personId,first:tick(state),outcome:'stillPresent'});
   const r=safe.get(key);if(r){r.outcome=data.reason;r.source=state.effectSource;r.departureTick=tick(state);}
   if(data.reason==='驱逐'&&c.known==='threat')effective(state,'banish-known-threat');
   if(data.reason==='驱逐'&&source&&state.effectSource==='老巡警'&&c.known==='safe'){
    result.oldSafe++;period(state).oldDeparted.push(c.id);
   }
  }
  if(type==='oldPatrol'){
   result.oldTriggers++;
   const recruitIds=[...state.hand,...state.field.filter(id=>definition(state,id).active&&state.usedField[id]!==state.round)].filter(id=>definition(state,id).effect==='recruit');
   const opportunities=new Set(recruitIds.filter(id=>state.field.includes(id)||state.playBlockedRound!==state.round).flatMap(id=>targetsFor(state,definition(state,id),id)).filter(id=>state.board.some(c=>c.id===id&&c.present&&c.known==='safe')));
   const closed=!off&&opportunities.size>0&&[...opportunities].every(id=>data.targets.includes(id));
   if(closed){result.closedWindows++;period(state).closedWindows++;}
   result.oldSelections.push({...clock(state),targets:data.targets,disabled:off,rng:state.rng,safeTargets:data.targets.filter(id=>state.board.find(c=>c.id===id)?.known==='safe').length,closed});
  }
  if(!['source','task'].includes(type)){
   const e={...clock(state),sequence,type,source,sourceName:state.effectSource??null,data:structuredClone(data)};events.push(e);period(state).events.push(sequence);
  }
  diagnostic.observe?.(state,type,data,{source,sequence});
 }
 engine.configure(observe,off);
 for(const c of s.board)if(c.marked)marks.add(s.night+':'+c.id);
 for(const id of s.hand){drawn(s,id,'初始正常抽牌');events.push({...clock(s),sequence:0,type:'initialDraw',data:{id},source:null});}
 remember(s);let currentTick=-1,ctx={};
 const seenNights=new Set();
 const lastNight=diagnostic.lastNight??2,stepLimit=diagnostic.stepLimit??4000;
 while(steps<stepLimit){
  if(!seenNights.has(s.night)){seenNights.add(s.night);result.nights[s.night+1]={startHeld:held(s),oldPresent:s.board.some(c=>c.present&&personById[c.personId]?.cardId==='old-patrol'),startRng:s.rng};diagnostic.night?.(s);}
  if(tick(s)!==currentTick){currentTick=tick(s);ctx={risky:false,actions:0,uses:{}};}
  if(s.phase.kind==='failed'||s.phase.kind==='complete'||s.night===lastNight-1&&s.phase.kind==='result')break;
  if(s.phase.kind==='result'||(s.phase.kind==='failed'&&s.lastResult))result.nights[s.night+1]={...result.nights[s.night+1],endHeld:held(s),health:s.health,score:s.lastResult.score,completed:s.phase.kind==='result'};
  let desc;
  if(s.phase.kind==='playing'){
   ctx.uses=Object.fromEntries([...s.hand,...s.field].map(id=>[id,used[tick(s)+':'+id]??0]));
   desc=(diagnostic.describe??describe)(s,strategy,ctx);const {actions,...row}=desc;period(s).decisions.push({...row,sequence});
   diagnostic.decision?.(s,desc,ctx);
   for(const t of drawTickets.filter(t=>!t.assessed)){
    const a=desc.hand.find(a=>a.id===t.id);const stat=result.starter[t.definition];t.assessed=true;stat.assessed++;
    if(a){stat.targetSum+=a.targetCount;if(!a.legal){stat.unable++;stat.reasons[a.reason]=(stat.reasons[a.reason]??0)+1;}}
    else{stat.unable++;stat.reasons.noActionWindow=(stat.reasons.noActionWindow??0)+1;}
   }
   for(const a of actions.filter(a=>a.legal&&a.value<0))result.unsupported[a.definition]=(result.unsupported[a.definition]??0)+1;
   if(ctx.actions>=80)result.capHits++;
  }
  const command=(diagnostic.nextCommand??nextCommand)(s,strategy,ctx,desc);
  const oldAttempts=attempts.length;
  const res=engine.dispatch(s,command);steps++;
  if(res.error)throw Error(`${strategy}/${s.seed}/${off?'B':'A'}/${steps} ${JSON.stringify(command)}: ${res.error}`);
  onCommand?.(s,command,res.state);
  s=res.state;ctx.actions++;remember(s);
  if(attempts.slice(oldAttempts).some(a=>a.known===null))ctx.risky=true;
 }
 for(const t of drawTickets.filter(t=>!t.assessed)){const a=result.starter[t.definition];a.assessed++;a.unable++;a.reasons.noActionWindow=(a.reasons.noActionWindow??0)+1;}
 for(const entry of safe.values())if(entry.outcome==='stillPresent'){
  const c=s.board.find(c=>c.personId===entry.personId);entry.outcome=c?.protected?'protectedAtStop':c?.known==='threat'?'identityChanged':'notRecruitedAtStop';
 }
 result.nights[s.night+1]={...result.nights[s.night+1],endHeld:held(s),health:s.health,score:(s.phase.kind==='result'||s.lastResult)?s.lastResult.score:null,completed:s.phase.kind==='result'};
 result.periods=[...periods.values()];result.safe=[...safe.values()];result.outcome=s.phase.kind;result.steps=steps;result.truncated=steps>=4000;result.health=s.health;
 result.truncated=steps>=stepLimit;result.failureReason=s.phase.kind==='failed'?s.phase.reason:null;
 result.settledScore=s.totalScore;result.unsettledScore=s.phase.kind==='failed'?s.score:0;result.endTick=tick(s);result.endRng=s.rng;
 for(const c of cards){c.censorTick=c.removed?.tick??tick(s);c.censorReason=c.removed?'card-'+c.removed.reason:s.phase.kind==='failed'?'death':steps>=stepLimit?'simulation-cap':`night${lastNight}-horizon`;c.drawDelay=c.drawn?c.drawn.tick-c.recruited.tick:null;c.effectiveDelay=c.effective?c.effective.tick-c.recruited.tick:null;}
 diagnostic.finishState?.(s,result);
 engine.configure(null,false);return result;
}
