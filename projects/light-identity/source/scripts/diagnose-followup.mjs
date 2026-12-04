import {mkdir,writeFile,open} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {newRun} from '../dist/src/core/engine.js';
import {makeRuntime} from './balance/runtime.mjs';
import {simulate} from './balance/simulation.mjs';
import {collector,followupSummary} from './balance/followup.mjs';
import {classifyPriorSafe,distribution} from './balance/statistics.mjs';
const count=Number(process.argv[2]??1000),start=Number(process.argv[3]??1),strategy=process.argv[4]??'rules';
if(!Number.isInteger(count)||count<1||count>10000||!Number.isInteger(start)||!['rules','growth','information'].includes(strategy))throw Error('Usage: node scripts/diagnose-followup.mjs [count] [startSeed] [rules|growth|information]');
const dir=`artifacts/balance-followup/${strategy}`;await mkdir(dir,{recursive:true});
const variants=['A0','A1','A2'],runtimes={},groups=Object.fromEntries(variants.map(v=>[v,[]])),pairs=[];
for(const v of variants)runtimes[v]=await makeRuntime(`${dir}/${v}`,{variant:v});
const raw=await open(`${dir}/runs.jsonl.gz`,'w');
try{
 for(let seed=start;seed<start+count;seed++){
  const initial=newRun(seed,['base'],true),initialHash=createHash('sha256').update(JSON.stringify(initial)).digest('hex'),paired={};
  for(const v of variants){
   const c=collector(),r=c.finish(simulate(runtimes[v].engine,initial,strategy,false,c.command,c));
   r.variant=v;r.initialHash=initialHash;r.safe=classifyPriorSafe(r);paired[v]=r;
   await raw.write(gzipSync(JSON.stringify({...r,initial})+'\n'));
  }
  for(const v of ['A1','A2']){
   const a=paired.A0,b=paired[v],at=a.followup.commandTrace,bt=b.followup.commandTrace;
   const firstCommand=at.findIndex((t,i)=>JSON.stringify(t.command)!==JSON.stringify(bt[i]?.command));
   const firstRng=at.findIndex((t,i)=>t.rng!==bt[i]?.rng);
   pairs.push({seed,variant:v,initialIdentical:a.initialHash===b.initialHash,firstCommandDivergence:firstCommand<0?null:firstCommand,firstRngDivergence:firstRng<0?null:firstRng,
    rngDiverged:firstRng>=0,firstRngClock:firstRng>=0?{night:at[firstRng].night,round:at[firstRng].round}:null,
    n1RecruitDelta:Number(b.cards.some(c=>c.recruited.night===1))-Number(a.cards.some(c=>c.recruited.night===1)),n2GrowthDelta:b.nights[2]&&a.nights[2]?b.nights[2].endHeld-a.nights[2].endHeld:null,
    healthDelta:b.health-a.health,scoreDelta:b.settledScore-a.settledScore});
  }
  for(const v of variants){const r=paired[v];delete r.events;delete r.followup.commandTrace;
   r.periods=r.periods.map(p=>({...p,decisions:p.decisions.map(({sequence,legal,actionable,growth,safeGrowth,knownSafe,blocked,departedSafe})=>({sequence,legal,actionable,growth,safeGrowth,knownSafe,blocked,departedSafe}))}));
   for(const c of r.cards)c.exposures=[];groups[v].push(r);
  }
  if((seed-start+1)%100===0)console.log(strategy,seed-start+1,'triplets complete');
 }
}finally{await raw.close();}
const output={schema:1,date:'2026-10-16',engineHash:runtimes.A0.hash,strategy,count,seedStart:start,raw:`${dir}/runs.jsonl.gz`,groups:Object.fromEntries(variants.map(v=>[v,followupSummary(groups[v])])),paired:{}};
for(const v of ['A1','A2']){const xs=pairs.filter(p=>p.variant===v);output.paired[v]={n:xs.length,identicalInitial:xs.every(p=>p.initialIdentical),rngDiverged:xs.filter(p=>p.rngDiverged).length,n1RecruitDelta:distribution(xs.map(p=>p.n1RecruitDelta)),n2GrowthDelta:distribution(xs.map(p=>p.n2GrowthDelta)),healthDelta:distribution(xs.map(p=>p.healthDelta)),scoreDelta:distribution(xs.map(p=>p.scoreDelta)),examples:xs.filter(p=>p.rngDiverged).slice(0,10)};}
await writeFile(`docs/Night_1_2_Followup_${strategy}.json`,JSON.stringify(output,null,2));
await writeFile(`${dir}/paired.json`,JSON.stringify(pairs,null,2));
console.log('Saved followup data for',strategy);
