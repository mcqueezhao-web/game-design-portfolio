import {mkdir,open,writeFile,readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {newRun} from '../dist/src/core/engine.js';
import {makeRuntime} from './balance/runtime.mjs';
import {simulate} from './balance/simulation.mjs';
import {describe,nextCommand,strategies} from './global/policy.mjs';
import {globalObserver} from './global/observe.mjs';
import {aggregate} from './global/statistics.mjs';
const count=Number(process.argv[2]??100),start=Number(process.argv[3]??1),selected=(process.argv[4]??'combined').split(','),tag=process.argv[5]??'pilot';
if(!Number.isInteger(count)||count<1||!selected.every(s=>strategies.includes(s))||!/^[a-z0-9-]+$/.test(tag))throw Error('Invalid run arguments');
const dir=`artifacts/global/${tag}`;await mkdir(dir,{recursive:true});const {engine,hash}=await makeRuntime(`${dir}/runtime`),data={baseline:'formal-A1',engineHash:hash,count,start,tag,strategies:{}};
try{const previous=JSON.parse(await readFile(`docs/Global_${tag}.json`,'utf8'));if(previous.count===count&&previous.start===start&&previous.engineHash===hash)data.strategies=previous.strategies;}catch(e){if(e.code!=='ENOENT')throw e;}
for(const strategy of selected){const raw=await open(`${dir}/${strategy}.jsonl.gz`,'w'),runs=[];
 try{for(let seed=start;seed<start+count;seed++){
  const observer=globalObserver(),r=simulate(engine,newRun(seed,['base'],true),strategy,false,observer.command,{...observer,lastNight:5,stepLimit:10000,describe,nextCommand});
  if(r.truncated||r.global.nights.some(n=>n.solverContradictions))throw Error(`Unreliable diagnostic run ${strategy}/${seed}`);
  await raw.write(gzipSync(JSON.stringify(r)+'\n'));delete r.events;delete r.periods;runs.push(r);
  if((seed-start+1)%25===0)console.log(tag,strategy,seed-start+1);
 }}finally{await raw.close();}
 data.strategies[strategy]=aggregate(runs);
}
await writeFile(`docs/Global_${tag}.json`,JSON.stringify(data,null,2));console.log('Saved',tag);
