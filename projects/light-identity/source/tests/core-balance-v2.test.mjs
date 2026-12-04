import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newRun,dispatch} from '../dist/src/core/engine.js';
import {rules} from '../dist/src/config/rules.js';
import {definition} from '../dist/src/core/queries.js';
import {fixture} from './helpers.mjs';
import {coreRuntime} from '../scripts/core-v2/runtime.mjs';
import {runOne} from '../scripts/core-v2/run.mjs';
import {policy,plannedOrder} from '../scripts/core-v2/policy.mjs';
import {opportunity} from '../scripts/core-v2/observe.mjs';
import {loopKey} from '../scripts/core-v2/loop-search.mjs';

const base=await coreRuntime('artifacts/core-v2-tests/base');
test('V2 instrumentation matches formal A1 on every command and reconciles all score sources',()=>{
 for(const seed of [2,19,51]){
  const r=runOne(base,seed,'baseline','combined',(s,c,a)=>assert.deepEqual(a,dispatch(s,c).state));
  assert.ok(r.core.nights.length>=1&&r.core.nights.length<=5); // D21: run may end early
  for(const n of r.core.nights){if(!n.result)continue;assert.equal(n.otherActionPoints,0);assert.equal(n.remaining,Math.abs(n.result.lines.find(l=>l.label==='活动威胁生还').amount)/Math.abs(rules.score.survivingThreat));
   assert.equal(n.startThreat+n.netNewThreat,n.killThreat+n.banishThreat+n.protectedThreat+n.remaining);}
 }
});
test('identity redistribution plus departure within one chain preserves the threat ledger',()=>{
 const r=runOne(base,5,'fifo');for(const n of r.core.nights)assert.equal(n.startThreat+n.netNewThreat,n.killThreat+n.banishThreat+n.protectedThreat+n.remaining);
});
test('V2 test configuration is isolated and penalty preserves the complete decision sequence',async()=>{
 const penalty=await coreRuntime('artifacts/core-v2-tests/penalty','penalty');
 const capacity=await coreRuntime('artifacts/core-v2-tests/capacity','capacity');
 assert.equal(rules.score.survivingThreat,-12);assert.equal(penalty.rules.score.survivingThreat,-10);
 const s=fixture(['hunter']);assert.equal(definition(s,s.hand[0]).count,1);assert.equal(capacity.queries.definition(s,s.hand[0]).count,2);
 const a=runOne(base,9),b=runOne(penalty,9,'penalty');
 assert.deepEqual(a.core.commandHashes,b.core.commandHashes);assert.deepEqual(a.core.rngTimeline,b.core.rngTimeline);
 assert.equal(b.settledScore-a.settledScore,Math.abs(penalty.rules.score.survivingThreat-rules.score.survivingThreat)*a.core.nights.reduce((v,n)=>v+n.remaining,0));
});
test('V2 opportunities distinguish missing supply, missing draw and protected targets',()=>{
 const s=fixture(['detective']),p=policy();s.board[0].known='threat';s.board[0].identity='threat';
 assert.equal(opportunity(s,p.describe(s)).reasons.noOwnedKillSupply,1);
 s.cards[s.hand[0]].definitionId='hunter';s.draw.push(s.hand.shift());
 assert.equal(opportunity(s,p.describe(s)).reasons.notInHandOrActiveField,1);
 s.board[0].protected=true;assert.equal(opportunity(s,p.describe(s)).reasons.protected,1);
});
test('V2 stronger policies ignore hidden identities and RNG when public observations agree',()=>{
 for(const mode of ['late','fifo','loop']){
  const a=fixture(['detective','recruitment','logistics']),b=structuredClone(a);a.night=b.night=3;b.rng=123;
  for(const c of b.board)if(c.present&&!c.known)c.identity=c.identity==='safe'?'threat':'safe';
  const p=policy(mode);assert.deepEqual(p.nextCommand(a,'combined',{},p.describe(a)),p.nextCommand(b,'combined',{},p.describe(b)));
  assert.deepEqual(plannedOrder(a,a.hand),plannedOrder(b,b.hand));
 }
});
test('late treatment preserves the first three nights exactly and FIFO keeps every supplied card',()=>{
 const trajectories=[];
 for(const mode of ['baseline','late']){const commands=[];runOne(base,19,mode,'combined',(s,c,a)=>{if(s.night<3)commands.push({command:c,rng:a.rng,score:a.score});});trajectories.push(commands);}
 assert.deepEqual(trajectories[0],trajectories[1]);
 const s=fixture(['logistics','detective','recruitment','hunter']),before=structuredClone(s);
 assert.deepEqual([...plannedOrder(s,s.hand)].sort(),[...s.hand].sort());assert.deepEqual(s,before);
});
test('D21/D23 之后旧的 P0 自然循环已不可重放（规则层消除，含搜索证据）',async()=>{
 const w=JSON.parse(await readFile('docs/Core_V2_Natural_Loop_Witness.json','utf8'));
 const evidence=JSON.parse(await readFile('docs/Rules_Change_Loop_Fixed.json','utf8'));
 assert.equal(evidence.previousLoop.status,'replay-invalid-under-D21-D23');
 let s=newRun(w.seed,['base'],true),broken=false;
 for(const command of w.prefix){const r=dispatch(s,command);if(r.error){broken=true;break;}s=r.state;}
 if(!broken&&s.phase.kind==='playing'){
  if(loopKey(s)!==loopKey(w.cycleState))broken=true;
  else for(const command of w.cycle){const r=dispatch(s,command);if(r.error){broken=true;break;}s=r.state;}
 }
 // 旧循环要么指令非法、要么状态键不再回到同一处。
 assert.ok(broken,'旧见证在 D21/D23 下必须已经失效');
 assert.equal(evidence.boundedSearch.seeds,400);
 assert.equal(evidence.boundedSearch.witnessFound,false);
});
