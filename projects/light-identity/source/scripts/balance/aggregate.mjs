// Recompute statistics from retained raw events without rerunning gameplay.
import {createReadStream} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {summarizeGroups,classifyPriorSafe} from './statistics.mjs';
const out=JSON.parse(await readFile('docs/Night_1_2_Balance_Data.json','utf8'));
let current=null,groups={A:[],B:[]};
for await(const line of createInterface({input:createReadStream('artifacts/balance/runs.jsonl.gz').pipe(createGunzip()),crlfDelay:Infinity})){
 const {events,initial,...r}=JSON.parse(line);
 r.safe=classifyPriorSafe({...r,events});
 if(current&&r.strategy!==current){out.strategies[current]=summarizeGroups(groups);groups={A:[],B:[]};}
 current=r.strategy;r.periods=r.periods.map(p=>({...p,decisions:p.decisions.map(({sequence,legal,actionable,growth,safeGrowth,knownSafe,blocked,departedSafe})=>({sequence,legal,actionable,growth,safeGrowth,knownSafe,blocked,departedSafe}))}));groups[r.group].push(r);
}
if(current)out.strategies[current]=summarizeGroups(groups);
await writeFile('docs/Night_1_2_Balance_Data.json',JSON.stringify(out,null,2));console.log('Aggregated raw logs; delay CI clustered by Run.');
