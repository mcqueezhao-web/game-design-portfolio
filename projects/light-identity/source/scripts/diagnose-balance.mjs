import {mkdir,writeFile,open} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {newRun} from '../dist/src/core/engine.js';
import {makeRuntime} from './balance/runtime.mjs';
import {simulate} from './balance/simulation.mjs';
import {summarizeGroups,classifyPriorSafe} from './balance/statistics.mjs';
import {strategies} from './balance/policy.mjs';
const count=Number(process.argv[2]??1000),start=Number(process.argv[3]??1);
if(!Number.isInteger(count)||count<1||count>10000||!Number.isInteger(start))throw Error('Usage: node scripts/diagnose-balance.mjs [count 1..10000] [firstSeed]');
await mkdir('artifacts/balance',{recursive:true});await mkdir('docs',{recursive:true});
const {engine,hash}=await makeRuntime('artifacts/balance/runtime',{variant:'A0'});
const raw=await open('artifacts/balance/runs.jsonl.gz','w');
const output={schema:1,engineHash:hash,seedStart:start,count,strategies:{},raw:'artifacts/balance/runs.jsonl.gz'};
try{
 for(const strategy of strategies){
  const groups={A:[],B:[]};
  for(let seed=start;seed<start+count;seed++){
   const initial=newRun(seed,['base'],true),initialHash=createHash('sha256').update(JSON.stringify(initial)).digest('hex');
   for(const group of ['A','B']){
    const r=simulate(engine,initial,strategy,group==='B');r.initialHash=initialHash;r.safe=classifyPriorSafe(r);
    await raw.write(gzipSync(JSON.stringify({...r,initial})+'\n'));
    // Keep metrics in memory, but the complete trace only in the compressed raw artifact.
    const {events,...compact}=r;
    compact.periods=r.periods.map(p=>({...p,decisions:p.decisions.map(({sequence,legal,actionable,growth,safeGrowth,knownSafe,blocked,departedSafe})=>({sequence,legal,actionable,growth,safeGrowth,knownSafe,blocked,departedSafe}))}));
    groups[group].push(compact);
   }
   if((seed-start+1)%100===0)console.log(strategy,seed-start+1,'paired seeds');
  }
  output.strategies[strategy]=summarizeGroups(groups);
 }
}finally{await raw.close();engine.configure(null);}
await writeFile('docs/Night_1_2_Balance_Data.json',JSON.stringify(output,null,2));
console.log('Saved docs/Night_1_2_Balance_Data.json and '+output.raw);
