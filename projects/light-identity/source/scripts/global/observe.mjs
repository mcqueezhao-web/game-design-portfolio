import {personById} from '../../dist/src/content/cards.js';
import {definition,publicBoard} from '../../dist/src/core/queries.js';
import {tick} from '../balance/policy.mjs';
import {inferPublic} from './solver.mjs';
import {cardValue} from './policy.mjs';
const time=s=>({night:s.night+1,round:s.round,tick:tick(s)}),inc=(o,k,n=1)=>o[k]=(o[k]??0)+n;
export function globalObserver(){
 const nights={},investments=[],acquired=new Map(),inferences=new Set(),protectedBy=new Map();let current=1,lastSource=null;
 const night=s=>nights[s.night+1]??={night:s.night+1,actions:{},outcomes:{},scoreComponents:{},stages:{Base:0,R1:0,R2:0},seenAdvanced:0,inferredSafe:0,inferredThreat:0,informationUsed:0,inspectionsAvoided:0,fifoChanges:0,legalSum:0,decisions:0,capRestricted:0,checkpoints:[]};
 return {
  nights,investments,
  night(s){current=s.night+1;const n=night(s);n.startHealth=s.health;n.startDeck=Object.keys(s.cards).length;n.startRng=s.rng;
   for(const c of s.board.filter(c=>c.present)){
    inc(n.stages,['Base','R1','R2'][(c.stage??1)-1]);if(c.stage>1)n.seenAdvanced++;
    for(const inv of investments.filter(i=>i.personId===c.personId&&!i.returned&&i.night<current))inv.returned={...time(s),stage:c.stage};
   }
   n.population=s.board.filter(c=>c.present).length;n.diagnostic=s.diagnostics?.at(-1);
  },
  observe(s,type,d,ctx){
   const n=night(s);lastSource=ctx.source;
   if(type==='recruited'){
    const c=s.cards[d.id];acquired.set(d.id,{stage:c.version??1,personId:c.personId});
    for(const inv of investments.filter(i=>i.personId===c.personId&&i.returned&&!i.recruited&&i.returned.night===s.night+1))inv.recruited={...time(s),cardId:d.id,stage:c.version};
   }
   if(type==='attempt'){inc(n.outcomes,d.success?'recruitSafe':'recruitThreat');inc(n.scoreComponents,'recruit',d.success?5:-5);}
   if(type==='event'&&d.kind==='inspect')inc(n.outcomes,'inspect');
   if(type==='event'&&d.kind==='protect')protectedBy.set(s.night+':'+d.target,!!s.cards[ctx.source]);
   if(type==='feedback'&&d.kind==='mark')inc(n.outcomes,'mark');
   if(type==='leave'){
    const c=d.cell,key=d.reason==='击杀'?(c.identity==='threat'?'killThreat':'killSafe'):d.reason==='保护'?(c.identity==='safe'?'protectSafe':'protectThreat'):d.reason==='驱逐'?'banish':d.reason==='自然离场'?'natural':null;
    if(key)inc(n.outcomes,key);
    if(d.reason==='击杀')inc(n.scoreComponents,'kill',c.identity==='threat'?15:-15);
    if(['保护','驱逐'].includes(d.reason))investments.push({...time(s),personId:c.personId,stage:c.stage??1,reason:d.reason,player:d.reason==='保护'?protectedBy.get(s.night+':'+c.id)===true:!!s.cards[ctx.source],source:s.effectSource,returned:null,recruited:null});
   }
  },
  decision(s,desc,ctx){
   const n=night(s);n.decisions++;n.legalSum+=desc.actions.filter(a=>a.legal).length;
   n.capRestricted+=desc.actions.filter(a=>a.legal&&(ctx.uses?.[a.id]??0)>=4).length;
   const knowledge=desc.knowledge??inferPublic(publicBoard(s),s.clueMode);if(knowledge.contradiction)inc(n,'solverContradictions');
   for(const [id,identity]of Object.entries(knowledge.inferred)){const c=s.board.find(c=>c.id===id),key=s.night+':'+c.personId+':'+identity;if(!inferences.has(key)){inferences.add(key);inc(n,identity==='safe'?'inferredSafe':'inferredThreat');}}
  },
  command(before,cmd,after){
   const n=night(before);
   if(['play','activate'].includes(cmd.type)){const d=definition(before,cmd.cardId);inc(n.actions,d.timing==='field'&&cmd.type==='play'?'deploy':d.effect);}
   if(cmd.type==='discard')inc(n.actions,'discardOrder');
   if(before.phase.kind==='choice'&&['reorderDraw','exchangeApply'].includes(before.phase.task.kind)&&JSON.stringify(before.draw)!==JSON.stringify(after.draw))n.fifoChanges++;
   if(cmd.type==='target'){
    const c=before.board.find(c=>c.id===cmd.targetId),p=before.phase;
    const d=p.kind==='target'?definition(before,p.cardId):p.kind==='choice'?p.task.ability:null;
    if(c&&!c.known&&d&&['recruit','kill','protect','banish'].includes(d.effect)&&inferPublic(publicBoard(before),before.clueMode).inferred[c.id]){n.informationUsed++;n.inspectionsAvoided++;}
   }
   if((after.phase.kind==='result'||(after.phase.kind==='failed'&&after.lastResult))&&before.phase.kind!=='result'){
    n.result=after.lastResult;n.endHealth=after.health;n.endDeck=Object.keys(after.cards).length;n.held=Object.values(after.cards).filter(c=>c.personId).length;
    n.zones=Object.fromEntries(['hand','draw','discard','field'].map(z=>[z,after[z].length]));
    n.remainingThreat=-(after.lastResult.lines.find(l=>l.label==='活动威胁生还')?.amount??0)/20;n.cleared=n.remainingThreat===0;n.completed=true;
   }
  },
  finishState(s,r){
   const n=night(s);n.endHealth=s.health;n.endDeck=Object.keys(s.cards).length;n.held=Object.values(s.cards).filter(c=>c.personId).length;
   n.zones??=Object.fromEntries(['hand','draw','discard','field'].map(z=>[z,s[z].length]));n.failed=s.phase.kind==='failed';n.failureReason=r.failureReason;
   n.completed??=false;
   for(const c of r.cards){const meta=acquired.get(c.id);Object.assign(c,meta);for(const inv of investments.filter(i=>i.recruited?.cardId===c.id)){inv.drawn=c.drawn;inv.effective=c.effective;}}
   for(const inv of investments){inv.censored=!inv.effective;inv.futureNightAvailable=inv.night<5;inv.stopReason=s.phase.kind==='failed'?'death':'night5-horizon';}
   r.global={nights:Object.values(nights),investments};
  }
 };
}
