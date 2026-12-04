import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {newRun,dispatch} from '../dist/src/core/engine.js';
import {people} from '../dist/src/content/cards.js';
import {fixture} from './helpers.mjs';
import {makeRuntime} from '../scripts/balance/runtime.mjs';
import {simulate} from '../scripts/balance/simulation.mjs';
import {describe,nextCommand} from '../scripts/balance/policy.mjs';
import {distribution,proportion,classifyPriorSafe} from '../scripts/balance/statistics.mjs';
const {engine}=await makeRuntime(fileURLToPath(new URL('../artifacts/balance/tests',import.meta.url)));
test('诊断A组插桩不改变正式状态：三策略×20种子逐指令对比',()=>{
 for(const strategy of ['rules','growth','information'])for(let seed=1;seed<=20;seed++){
  const r=simulate(engine,newRun(seed,['base'],true),strategy,false,(before,command,after)=>{
   const formal=dispatch(before,command);assert.equal(formal.error,undefined);assert.deepEqual(after,formal.state);
  });assert.equal(r.truncated,false);
 }
});
test('老巡警隔离仅取消驱逐，保留该次shuffle消耗；初始对象不被改变',()=>{
 let s=fixture(['detective','recruitment']);s.board[11].personId=people.find(p=>p.cardId==='old-patrol').id;
 s.board[1].known='safe';s.board[2].known='threat';s.board[2].identity='threat';const original=structuredClone(s),out=[];
 for(const off of [false,true]){engine.configure(null,off);let r=engine.dispatch(s,{type:'play',cardId:s.hand[0]}).state;r=engine.dispatch(r,{type:'target',targetId:s.board[0].id}).state;out.push(r);}
 assert.equal(out[0].rng,out[1].rng);assert.equal(out[0].board.filter(c=>c.present).length+1,out[1].board.filter(c=>c.present).length);assert.deepEqual(s,original);engine.configure(null,false);
});
test('代理不读取隐藏身份或rng：相同公开信息给出相同决策',()=>{
 const a=fixture(['detective','recruitment','survey']),b=structuredClone(a);
 b.rng=987654;b.board.forEach((c,i)=>{if(c.present)c.identity=i%2?'threat':'safe';});
 for(const strategy of ['rules','growth','information'])assert.deepEqual(nextCommand(a,strategy,{},describe(a,strategy)),nextCommand(b,strategy,{},describe(b,strategy)));
});
test('统计保留空样本与删失，不把null当零；Wilson区间边界正确',()=>{
 assert.equal(distribution([null,undefined]).mean,null);assert.equal(distribution([0,null,2]).mean,1);
 assert.equal(proportion(0,0).p,null);assert.ok(proportion(0,100).ci95[1]>0);assert.ok(proportion(100,100).ci95[0]<1);
});
test('Safe转换分母不混入盲招或击杀结算才揭露的身份',()=>{
 const run={safe:[{night:1,personId:'a',outcome:'招募'},{night:1,personId:'b',outcome:'招募'}],events:[
  {night:1,type:'event',data:{kind:'inspect',target:'cell-a',identity:'safe'}},
  {night:1,type:'leave',data:{cell:{id:'cell-a',personId:'a'}}},
  {night:1,type:'attempt',data:{target:'cell-b',known:null}},
  {night:1,type:'leave',data:{cell:{id:'cell-b',personId:'b'}}}]};
 assert.deepEqual(classifyPriorSafe(run).map(e=>e.priorPublic),[true,false]);
});
test('招募后同一时段可以FIFO回库抽到，跟踪卡ID而非净手牌差',()=>{
 const s=fixture(['recruitment','logistics']);s.board[0].known='safe';const ev=[];engine.configure((s,t,d)=>ev.push({t,d,round:s.round}));
 let r=engine.dispatch(s,{type:'play',cardId:s.hand[0]}).state;r=engine.dispatch(r,{type:'target',targetId:s.board[0].id}).state;
 r=engine.dispatch(r,{type:'play',cardId:r.hand[0]}).state;
 const acquired=ev.find(e=>e.t==='recruited');assert.ok(acquired);assert.ok(ev.some(e=>e.t==='refill'&&e.d.ids.includes(acquired.d.id)));assert.ok(ev.some(e=>e.t==='draw'&&e.d.id===acquired.d.id&&e.round===acquired.round));engine.configure(null,false);
});
