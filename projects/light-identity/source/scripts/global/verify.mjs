import {readFile,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {aggregate} from './statistics.mjs';
let total=0;const portfolio=[];
for(const tag of ['pilot','strategies','baseline']){
 const d=JSON.parse(await readFile(`docs/Global_${tag}.json`,'utf8'));
 for(const strategy of Object.keys(d.strategies)){
  const runs=[];
  for await(const line of createInterface({input:createReadStream(`artifacts/global/${tag}/${strategy}.jsonl.gz`).pipe(createGunzip()),crlfDelay:Infinity})){
   const r=JSON.parse(line);assert.equal(r.truncated,false);assert.equal(r.settledScore,r.global.nights.reduce((n,t)=>n+(t.result?.score??0),0));
   assert.ok(r.nights[5]?.completed||r.outcome==='failed');
   for(const n of r.global.nights){assert.equal(Object.values(n.stages).reduce((a,b)=>a+b,0),n.population);if(n.completed)assert.equal(n.result.lines.reduce((a,l)=>a+l.amount,0),n.result.score);assert.equal(n.solverContradictions??0,0);}
   for(const i of r.global.investments){if(i.returned)assert.ok(i.returned.night>i.night);if(i.recruited)assert.ok(i.returned);if(i.effective)assert.ok(i.recruited);}
   delete r.events;delete r.periods;runs.push(r);total++;
  }
  assert.equal(runs.length,d.count);assert.equal(new Set(runs.map(r=>r.seed)).size,d.count);
  const updated=aggregate(runs);assert.equal(updated.score.mean,d.strategies[strategy].score.mean);d.strategies[strategy]=updated;
  if(tag==='strategies')portfolio.push(...runs);
 }
 await writeFile(`docs/Global_${tag}.json`,JSON.stringify(d,null,2));
}
await writeFile('docs/Global_portfolio.json',JSON.stringify({design:'100 matched seeds x six equally weighted policies; not 600 independent seeds',summary:aggregate(portfolio)},null,2));
console.log('Validated and reaggregated',total,'five-night trajectories with early failures retained.');
