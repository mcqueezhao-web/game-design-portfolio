// Controlled decision experiment; no identity, deck, health or rule modifications.
import {writeFile,mkdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {newRun,dispatch} from '../../dist/src/core/engine.js';
import {definition,targetsFor} from '../../dist/src/core/queries.js';
import {makeRuntime} from './runtime.mjs';
import {simulate} from './simulation.mjs';
import {distribution,proportion} from './statistics.mjs';
const count=Number(process.argv[2]??1000),{engine}=await makeRuntime('artifacts/balance/snowball-runtime'),pairs=[];
for(let seed=1;seed<=count;seed++){
 let scenario=null,attempted=false;
 simulate(engine,newRun(seed,['base'],true),'information',false,(before,cmd)=>{
  if(cmd.type==='target'&&before.phase.kind==='target'&&definition(before,before.phase.cardId).effect==='recruit'){
   if(!attempted){const ids=targetsFor(before,definition(before,before.phase.cardId),before.phase.cardId),safe=ids.find(id=>before.board.find(c=>c.id===id)?.known==='safe'),threat=ids.find(id=>before.board.find(c=>c.id===id)?.known==='threat');if(safe&&threat)scenario={initial:structuredClone(before),safe,threat};}attempted=true;
  }
 });
 if(scenario){
  const pair={seed,at:{night:scenario.initial.night+1,round:scenario.initial.round,tick:scenario.initial.night*6+scenario.initial.round-1},initial:scenario.initial,branches:{}};
  for(const [label,targetId]of [['success',scenario.safe],['failure',scenario.threat]]){
   const r=dispatch(scenario.initial,{type:'target',targetId});if(r.error)throw Error(r.error);
   const tail=simulate(engine,r.state,'rules');
   pair.branches[label]={targetId,healthAfter:r.state.health,heldAfter:Object.values(r.state.cards).filter(c=>c.personId).length,tail};
  }
  pairs.push(pair);
 }
 if(seed%200===0)console.log('Controlled first attempt:',seed,'screened,',pairs.length,'eligible');
}
const summary={screened:count,eligible:pairs.length,eligibleByNight:{1:pairs.filter(p=>p.at.night===1).length,2:pairs.filter(p=>p.at.night===2).length},policy:'information until first attempt; forced Safe vs known Threat; rules afterward',seeds:pairs.map(p=>p.seed),groups:{},paired:{}};
for(const label of ['success','failure']){
 const a=pairs.map(p=>p.branches[label].tail),next=a.filter(r=>r.attempts.some(x=>x.success));
 summary.groups[label]={n:a.length,subsequentSuccess:proportion(next.length,a.length),delay:distribution(pairs.map(p=>{const r=p.branches[label].tail.attempts.find(x=>x.success);return r?r.tick-p.at.tick:null;})),n1Held:distribution(a.map(r=>r.nights[1]?.endHeld)),n2Held:distribution(a.map(r=>r.nights[2]?.endHeld)),health:distribution(a.map(r=>r.health)),score:distribution(a.map(r=>r.settledScore)),failed:proportion(a.filter(r=>r.outcome==='failed').length,a.length),truncated:a.filter(r=>r.truncated).length};
}
for(const key of ['health','settledScore'])summary.paired[key]=distribution(pairs.map(p=>p.branches.failure.tail[key]-p.branches.success.tail[key]));
summary.paired.n2Held=distribution(pairs.map(p=>{const a=p.branches.success.tail.nights[2],b=p.branches.failure.tail.nights[2];return a&&b?b.endHeld-a.endHeld:null;}));
await mkdir('docs',{recursive:true});await writeFile('docs/Night_1_2_Snowball_Data.json',JSON.stringify(summary,null,2));
await writeFile('artifacts/balance/snowball.jsonl.gz',gzipSync(pairs.map(p=>JSON.stringify(p)).join('\n')+'\n'));
console.log(JSON.stringify(summary.groups));
