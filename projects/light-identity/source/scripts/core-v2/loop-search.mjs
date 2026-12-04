import {mkdir,writeFile} from 'node:fs/promises';
import {dispatch,newRun,assertInvariants} from '../../dist/src/core/engine.js';
import {definition} from '../../dist/src/core/queries.js';
import {policy} from './policy.mjs';
import {coreRuntime} from './runtime.mjs';
import {runOne} from './run.mjs';
import {digest} from './observe.mjs';

export function loopKey(s){
 // drawEvents >= 3 are equivalent for all current draw-trigger boundaries.
 // Keep bounded trigger counts; unbounded counts have no future predicate.
 const counts=Object.fromEntries(Object.entries(s.triggerCounts??{}).filter(([key])=>{
  const id=Object.keys(s.cards).find(id=>key.includes(':'+id+':'));
  return id&&definition(s,id).triggerLimit!==undefined;
 }));
 return digest({night:s.night,round:s.round,health:s.health,rng:s.rng,board:s.board,cards:s.cards,hand:s.hand,draw:s.draw,discard:s.discard,field:s.field,
  usedField:s.usedField,guardRound:s.guardRound,counts,drawEvents:Math.min(3,s.drawEvents??0),lastPlayedColor:s.lastPlayedColor,pendingDrawBonus:s.pendingDrawBonus,
  phase:s.phase,tasks:s.tasks,resolving:s.resolving,history:s.history,playBlockedRound:s.playBlockedRound});
}
export function probe(initial,maxSteps=180){
 let s=structuredClone(initial);const seen=new Map(),commands=[],p=policy('loop');
 for(let i=0;i<maxSteps;i++){
  if(s.phase.kind==='playing'){
   const key=loopKey(s),old=seen.get(key);
   if(old&&s.score>old.score){
    const cycle=commands.slice(old.index),gain=s.score-old.score;
    // Repetition, not just a coincidental positive pass.
    let verify=s;
    for(let repeat=0;repeat<2;repeat++){
     const previous=verify.score;
     for(const c of cycle){const r=dispatch(verify,c);if(r.error)return null;verify=r.state;assertInvariants(verify);}
     if(loopKey(verify)!==key||verify.score-previous!==gain)return null;
    }
    return {prefixExtension:commands.slice(0,old.index),cycle,gain,cycleState:old.state,repeatedState:verify};
   }
   if(!old)seen.set(key,{index:commands.length,score:s.score,state:structuredClone(s)});
   const draws=s.hand.filter(id=>definition(s,id).effect==='draw').sort((a,b)=>(definition(s,b).drawCount??0)-(definition(s,a).drawCount??0)||a.localeCompare(b));
   if(!draws.length||s.playBlockedRound===s.round)return null;
   const cmd={type:'play',cardId:draws[0]},r=dispatch(s,cmd);if(r.error)return null;s=r.state;commands.push(cmd);
  }else if(['choice','target'].includes(s.phase.kind)){
   const cmd=p.nextCommand(s,'combined',{}),r=dispatch(s,cmd);if(r.error)return null;s=r.state;commands.push(cmd);
  }else return null;
 }
 return null;
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/core-v2/loop-search.mjs')){
 const count=Number(process.argv[2]??500),dir='artifacts/core-v2';await mkdir(dir,{recursive:true});
 const runtime=await coreRuntime(`${dir}/runtime-loop`);const summary={budget:count,seeds:[],eligibleStates:0,probes:0,witnesses:[]};let found=null;
 for(let seed=1;seed<=count;seed++){
  let sisterOwned=false,advanced=false,checked=new Set();
  const r=runOne(runtime,seed,'loop','combined',(before,cmd,s)=>{
   sisterOwned ||= Object.values(s.cards).some(c=>c.definitionId==='sister');
   advanced ||= Object.values(s.cards).some(c=>c.definitionId==='sister'&&(c.version??1)>1);
   if(found||s.phase.kind!=='playing'||!s.field.some(id=>definition(s,id).id==='sister'&&(definition(s,id).version??1)>1))return;
   summary.eligibleStates++;const key=loopKey(s);if(checked.has(key))return;checked.add(key);summary.probes++;
   const w=probe(s);if(!w)return;
   const prefix=[...s.commands,...w.prefixExtension];let replay=newRun(seed,['base'],true);
   for(const command of prefix){const result=dispatch(replay,command);if(result.error)throw Error('Natural replay failed: '+result.error);replay=result.state;}
   if(loopKey(replay)!==loopKey(w.cycleState))throw Error('Natural witness replay mismatch');
   found={seed,engineHash:runtime.hash,prefix,cycle:w.cycle,gain:w.gain,night:replay.night+1,round:replay.round,cycleState:w.cycleState,
    qualification:'Standard newRun and legal dispatch only; public-information targeted search. Repeat verified twice. No added cards or state edits.'};
  });
  summary.seeds.push({seed,initialHash:r.initialHash,sisterOwned,advanced,completed:r.outcome!=='failed',score:r.settledScore});
  if(seed%25===0)console.log('Loop search',seed,'advanced',summary.seeds.filter(x=>x.advanced).length,'probes',summary.probes);
  if(found){summary.witnesses.push({seed,night:found.night,round:found.round,gain:found.gain,cycleLength:found.cycle.length});break;}
 }
 summary.searched=summary.seeds.length;summary.status=found?'Confirmed natural reachability':'Uncertain: bounded search did not find a natural witness; not a proof of impossibility';
 await writeFile('docs/Core_V2_Loop_Search.json',JSON.stringify(summary,null,2));
 if(found)await writeFile('docs/Core_V2_Natural_Loop_Witness.json',JSON.stringify(found,null,2));
 console.log(summary.status);
}
