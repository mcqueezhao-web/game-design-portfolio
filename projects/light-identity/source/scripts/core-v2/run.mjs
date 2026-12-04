import {mkdir,open,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {simulate} from '../balance/simulation.mjs';
import {globalObserver} from '../global/observe.mjs';
import {strategies} from '../global/policy.mjs';
import {coreRuntime} from './runtime.mjs';
import {policy} from './policy.mjs';
import {coreObserver,digest} from './observe.mjs';

export function runOne(runtime,seed,mode='baseline',strategy='combined',callback){
 const initial=runtime.engine.newRun(seed,['base'],true),a=globalObserver(),b=coreObserver(runtime.queries),p=policy(mode,strategy);
 const diagnostic={...p,lastNight:5,stepLimit:12000};
 for(const name of ['night','observe','decision','finishState'])diagnostic[name]=(...args)=>{a[name]?.(...args);b[name]?.(...args);};
 const r=simulate(runtime.engine,initial,strategy,false,(before,cmd,after)=>{a.command(before,cmd,after);b.command(before,cmd,after);callback?.(before,cmd,after);},diagnostic);
 r.initialHash=digest(initial);r.mode=mode;r.variant=runtime.variant;
 if(r.truncated)throw Error(`Truncated ${seed}/${mode}`);
 return r;
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/core-v2/run.mjs')){
 const mode=process.argv[2]??'baseline',count=Number(process.argv[3]??100),start=Number(process.argv[4]??1),strategy=process.argv[5]??'combined';
 if(!['baseline','late','fifo','capacity','penalty'].includes(mode)||!strategies.includes(strategy)||!Number.isInteger(count)||count<1)throw Error('Bad arguments');
 const dir='artifacts/core-v2';await mkdir(dir,{recursive:true});
 const runtime=await coreRuntime(`${dir}/runtime-${mode}-${strategy}`,['capacity','penalty'].includes(mode)?mode:'baseline');
 const file=await open(`${dir}/${mode}-${strategy}-${start}-${count}.jsonl.gz`,'w');
 const manifest={mode,strategy,start,count,engineHash:runtime.hash,completed:0,failed:0};
 try{for(let seed=start;seed<start+count;seed++){
  const r=runOne(runtime,seed,mode,strategy);await file.write(gzipSync(JSON.stringify(r)+'\n'));
  if(r.outcome==='failed')manifest.failed++;else manifest.completed++;
  if((seed-start+1)%25===0)console.log(mode,strategy,seed-start+1,'/',count);
 }}finally{await file.close();}
 await writeFile(`${dir}/${mode}-${strategy}-${start}-${count}.manifest.json`,JSON.stringify(manifest,null,2));
}
