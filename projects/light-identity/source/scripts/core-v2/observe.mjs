import {createHash} from 'node:crypto';
import {definition,targetsFor,publicBoard} from '../../dist/src/core/queries.js';
import {inferPublic} from '../global/solver.mjs';
import {tick} from '../balance/policy.mjs';
import {rules} from '../../dist/src/config/rules.js';

export const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const add=(o,k,n=1)=>o[k]=(o[k]??0)+n;
const unique=(a,x)=>{if(!a.includes(x))a.push(x);};
export function opportunity(s,desc,queries={definition,targetsFor}){
 const known=s.board.filter(c=>c.present&&c.known==='threat');
 const owned=Object.keys(s.cards).filter(id=>queries.definition(s,id).effect==='kill');
 const accessible=desc.actions.filter(a=>a.d.effect==='kill'&&(a.field||!['field','continuous'].includes(a.d.timing)));
 const legal=accessible.filter(a=>a.legal);
 const coverage=known.filter(c=>legal.some(a=>queries.targetsFor(s,queries.definition(s,a.id),a.id).includes(c.id)));
 const reasons={};
 for(const c of known){
  let why;
  if(c.protected)why='protected';
  else if(!owned.length)why='noOwnedKillSupply';
  else if(!accessible.length)why='notInHandOrActiveField';
  else if(!legal.length)why='blockedUsedOrNoLegalTarget';
  else if(!coverage.includes(c))why='identityColorOrOtherTargetRestriction';
  else why='legalKillAvailable';
  add(reasons,why);
 }
 return {known:known.map(c=>c.id),owned,accessible:accessible.map(a=>a.id),legal:legal.map(a=>a.id),coverage:coverage.map(c=>c.id),reasons};
}
export function coreObserver(queries={definition,targetsFor}){
 const nights={},cards={},periods={},confirmed=new Set(),lastDraw=new Map();
 let commandHashes=[],rngTimeline=[],lastObserved=null,currentSource=null,pendingThreatDepartures=0;const marked=new Set();
 const n=s=>nights[s.night+1]??={night:s.night+1,startThreat:0,confirmed:0,convertedToThreat:0,convertedFromThreat:0,netNewThreat:0,
  killThreat:0,killSafe:0,banishThreat:0,banishSafe:0,protectedThreat:0,remaining:0,
  newCards:0,drawnIds:[],usedIds:[],killOwnedIds:[],killDrawIds:[],killUseIds:[],killCoveredIds:[],
  draws:0,uses:0,decisions:0,readyButDeferred:0,readyAtEnd:0,reasonAtEnd:{},
  multiUses:0,multiNominalSlots:0,multiActualKills:0,killAttempts:0,resistanceBlocks:0,
  killPoints:0,recruitPoints:0,directCardPoints:0,awardLabels:{},functions:{},periods:[]};
 const card=(s,id)=>{
  if(!s.cards[id])return cards[id];const d=queries.definition(s,id);
  return cards[id]??={id,definition:d.id,name:d.name,stage:d.version??1,effect:d.effect,timing:d.timing,person:!!s.cards[id].personId,
   acquiredNight:s.night+1,acquiredRound:s.round,draws:[],uses:[],contributions:[],drawIntervals:[],byNight:{},legalDecisions:0,illegalReasons:{}};
 };
 const fn=(s,effect)=>n(s).functions[effect]??={draws:0,uses:0,effectiveEvents:0};
 const contribution=(s,source,kind,amount=1)=>{
  const c=source&&card(s,source);if(c){c.contributions.push({night:s.night+1,round:s.round,tick:tick(s),kind,amount});fn(s,c.effect).effectiveEvents++;}
 };
 const checkKnown=s=>{for(const c of s.board)if(c.present&&c.known==='threat'){
  const key=s.night+':'+c.id;if(!confirmed.has(key)){confirmed.add(key);n(s).confirmed++;}
 }};
 const drawn=(s,id)=>{const c=card(s,id);if(!c)return;const a=n(s);a.draws++;unique(a.drawnIds,id);c.draws.push({night:s.night+1,round:s.round,tick:tick(s)});fn(s,c.effect).draws++;
  if(lastDraw.has(id))c.drawIntervals.push(tick(s)-lastDraw.get(id));lastDraw.set(id,tick(s));if(c.effect==='kill')unique(a.killDrawIds,id);
 };
 return {
  nights,cards,periods,
  night(s){const a=n(s);a.startDeck=Object.keys(s.cards).length;a.startThreat=s.board.filter(c=>c.present&&c.identity==='threat').length;a.startRng=s.rng;
   for(const id of Object.keys(s.cards))card(s,id);for(const c of s.board)if(c.marked)marked.add(s.night+':'+c.id);if(s.night===0)for(const id of s.hand)drawn(s,id);checkKnown(s);
  },
  observe(s,type,d,ctx){const a=n(s),source=ctx.source;currentSource=source;
   if(type==='draw'){drawn(s,d.id);contribution(s,source,'draw');}
   if(type==='transferHand')contribution(s,source,'recover');
   if(type==='use'||type==='deploy'){
    const c=card(s,d.id);if(c){a.uses++;unique(a.usedIds,d.id);c.uses.push({night:s.night+1,round:s.round,tick:tick(s),kind:type});fn(s,c.effect).uses++;
     if(c.effect==='kill'&&type==='use'){unique(a.killUseIds,d.id);const ability=queries.definition(s,d.id);if((ability.count??1)>1){a.multiUses++;a.multiNominalSlots+=ability.count;}}
    }
   }
   if(type==='recruited'){a.newCards++;card(s,d.id);}
   if(type==='attempt')a.recruitPoints+=d.success?rules.score.recruitSafe:rules.score.recruitThreat;
   if(type==='award'){a.directCardPoints+=d.amount;add(a.awardLabels,d.label,d.amount);if(d.amount>0)contribution(s,source,'positiveScore',d.amount);}
   if(type==='feedback'&&d.kind==='mark'){const key=s.night+':'+d.target;if(!marked.has(key)){contribution(s,source,'newMark');marked.add(key);}}
   if(type==='event'&&['inspect','recruit','protect'].includes(d.kind))contribution(s,source,d.kind);
   if(type==='leave'){
    const threat=d.cell.identity==='threat';
    if(threat)pendingThreatDepartures++;
    if(d.reason==='击杀'){a[threat?'killThreat':'killSafe']++;a.killPoints+=threat?rules.score.killThreat:rules.score.killSafe;if(threat){contribution(s,source,'killThreat');if(source&&s.cards[source]&&queries.definition(s,source).count>1)a.multiActualKills++;}}
    if(d.reason==='驱逐'){a[threat?'banishThreat':'banishSafe']++;if(threat)contribution(s,source,'banishThreat');}
    if(d.reason==='保护'&&threat)a.protectedThreat++;
    if(d.reason==='自然离场'&&threat)a.remaining++;
   }
   if(type!=='leave')checkKnown(s);
  },
  decision(s,desc){const a=n(s),o=opportunity(s,desc,queries);a.decisions++;
   for(const action of desc.actions){const c=card(s,action.id);if(action.legal)c.legalDecisions++;else add(c.illegalReasons,action.reason??'unknown');}
   for(const id of o.owned)unique(a.killOwnedIds,id);for(const id of o.coverage)unique(a.killCoveredIds,id);
   const key=tick(s),p=periods[key]??={night:s.night+1,round:s.round,knownSeen:[],coveredSeen:[],last:null};
   for(const id of o.known)unique(p.knownSeen,id);for(const id of o.coverage)unique(p.coveredSeen,id);p.last=o;
   lastObserved={tick:key,opportunity:o};
  },
  command(before,cmd,after){const a=n(before);commandHashes.push(digest(cmd));rngTimeline.push(after.rng);
   // A shuffle followed by a departure in the SAME chain defeats per-survivor diffs.
   // Account against full before/after counts plus independently traced departures.
   if(before.night===after.night)a.netNewThreat+=after.board.filter(c=>c.present&&c.identity==='threat').length-before.board.filter(c=>c.present&&c.identity==='threat').length+pendingThreatDepartures;
   pendingThreatDepartures=0;
   const ready=lastObserved?.tick===tick(before)?lastObserved.opportunity:null;
   if(before.phase.kind==='playing'&&ready?.coverage.length){
    const d=cmd.cardId&&queries.definition(before,cmd.cardId);
    if(!d||d.effect!=='kill')a.readyButDeferred++;
   }
   if(before.phase.kind==='playing'&&['endRound','endNight'].includes(cmd.type)){
    if(ready){for(const [k,v]of Object.entries(ready.reasons))add(a.reasonAtEnd,k,v);a.readyAtEnd+=ready.coverage.length;}
    const inferred=inferPublic(publicBoard(before),before.clueMode).inferred;
    add(a.reasonAtEnd,'unconfirmedTrueThreat',before.board.filter(c=>c.present&&c.identity==='threat'&&!c.known).length);
    add(a.reasonAtEnd,'inferredButNotRevealedThreat',before.board.filter(c=>c.present&&!c.known&&inferred[c.id]==='threat').length);
   }
   for(const c of before.board.filter(c=>c.present)){
    const next=after.board.find(x=>x.id===c.id);if(next?.present){if(c.identity!=='threat'&&next.identity==='threat')a.convertedToThreat++;if(c.identity==='threat'&&next.identity!=='threat')a.convertedFromThreat++;
     if((c.resistance??0)>(next.resistance??0))a.resistanceBlocks++;
    }
   }
   if(before.phase.kind==='choice'&&['reorderDraw','exchangeApply'].includes(before.phase.task.kind)&&JSON.stringify(before.draw)!==JSON.stringify(after.draw))contribution(before,before.phase.task.source??currentSource,'fifoChanged');
   if((after.phase.kind==='result'||(after.phase.kind==='failed'&&after.lastResult))&&before.phase.kind!=='result'){
    a.result=after.lastResult;a.endDeck=Object.keys(after.cards).length;a.endHealth=after.health;
    const action=after.lastResult.lines.find(l=>l.label==='本夜行动得分').amount;
    a.otherActionPoints=action-a.killPoints-a.recruitPoints-a.directCardPoints;
   }
   checkKnown(after);
  },
  finishState(s,r){for(const p of Object.values(periods))nights[p.night].periods.push(p);
   for(const a of Object.values(nights)){a.failed=s.phase.kind==='failed'&&a.night===s.night+1;a.completed=!!a.result;}
   r.core={nights:Object.values(nights),cards:Object.values(cards),commandHashes,rngTimeline,finalHash:digest(s),initialRule:'A1'};
  }
 };
}
