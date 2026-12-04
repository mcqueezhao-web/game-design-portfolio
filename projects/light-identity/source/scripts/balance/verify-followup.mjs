// Cross-check the complete saved trace against the published aggregate.
import {createReadStream} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const data=JSON.parse(await readFile('docs/Night_1_2_Followup_rules.json','utf8'));
const tally={},hashes=new Map();let records=0;
for await(const line of createInterface({input:createReadStream(data.raw).pipe(createGunzip()),crlfDelay:Infinity})){
 const r=JSON.parse(line),v=r.variant;tally[v]??={runs:0,cards:0,causes:{},closed:0,oldLeaves:0,stages:{}};
 const t=tally[v];t.runs++;records++;assert.equal(r.truncated,false);assert.equal(r.capHits,0);
 if(hashes.has(r.seed))assert.equal(hashes.get(r.seed),r.initialHash);else hashes.set(r.seed,r.initialHash);
 assert.equal(r.initial.seed,r.seed);assert.equal(r.followup.commandTrace.length,r.steps);
 t.closed+=r.followup.old.filter(x=>x.closed).length;t.oldLeaves+=r.followup.oldLeaves;
 for(const c of r.cards){
  t.cards++;t.causes[c.cause]=(t.causes[c.cause]??0)+1;t.stages[c.definition+':'+c.stage]=(t.stages[c.definition+':'+c.stage]??0)+1;
  assert.ok([1,2,3].includes(c.stage));assert.ok(c.position>=1);
  for(const event of [c.window,c.drawn,c.firstHand,c.used,c.effective])if(event){assert.ok(event.tick>=c.recruited.tick);assert.ok(event.sequence>=c.recruited.sequence);}
  if(c.effective)assert.equal(c.cause,'effective');
  if(c.cause==='C1')assert.ok(!c.drawn&&!c.firstHand);
  if(c.cause==='C2')assert.ok(c.exposures.length&&!c.exposures.some(e=>e.legal)&&!c.used);
  if(c.cause==='C3')assert.ok(c.exposures.some(e=>e.legal)&&!c.used);
  if(c.cause==='C5')assert.ok(c.unsupportedLegal);
 }
}
for(const [v,t]of Object.entries(tally)){
 const g=data.groups[v];assert.equal(t.runs,data.count);assert.deepEqual(t.causes,g.causes);
 assert.equal(t.closed,g.oldDetail.closedSafe);assert.equal(t.oldLeaves,g.oldDetail.banished);
 assert.equal(t.cards,g.stages.reduce((n,s)=>n+s.n,0));for(const s of g.stages)assert.equal(t.stages[s.key],s.n);
}
assert.equal(records,data.count*3);assert.equal(hashes.size,data.count);
console.log(`Verified ${records} full traces, ${hashes.size} matched seeds, all card timelines and aggregate counts.`);
