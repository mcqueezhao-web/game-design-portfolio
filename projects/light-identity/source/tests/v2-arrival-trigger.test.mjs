import test from 'node:test';
import assert from 'node:assert/strict';
import { addCard, startNight } from '../dist/src/core/engine.js';
import { cardDefinitions,people } from '../dist/src/content/cards.js';
import { rules } from '../dist/src/config/rules.js';
import { fixture,act,drain,discard,play,putField } from './helpers.mjs';

function arrivalFixture(cardId,version){
 const s=fixture(),p=people.find(p=>p.cardId===cardId);
 const others=people.filter(p=>p.cardId!==cardId&&!cardDefinitions[p.cardId].arrival&&!cardDefinitions[p.cardId].deathrattle).slice(0,8);
 const candidates=new Set([p.id,...others.map(p=>p.id)]);
 for(const [id,h] of Object.entries(s.history))h.dead=!candidates.has(id);
 s.history[p.id].stage=s.history[p.id].nextStage=version;s.lifecycleCommittedNight=undefined;
 for(let i=0;i<20;i++)s.draw.push(addCard(s,'detective'));
 const config=rules.nights[0],saved={...config};
 Object.assign(config,{peopleMin:9,peopleMax:9,threatMin:0,threatMax:0});
 try{startNight(s);}finally{Object.assign(config,saved);}
 return s;
}
function acceptKeepingActions(s){
 while(s.phase.kind==='choice'){
  const p=s.phase;
  const id=p.options.includes('action:yes')?'action:yes':p.options.find(id=>s.cards[id]?.definitionId==='logistics')??p.options.find(id=>!p.selected.includes(id));
  s=act(s,{type:'target',targetId:id});
 }
 return s;
}
for(const version of [1,2,3]){
 test(`浪人登场 ${version}：直接揭露安全，数量按版本，普通标记不额外泄露`,()=>{
  const s=arrivalFixture('ronin',version);assert.equal(s.board.filter(c=>c.known==='safe').length,version);
  assert.equal(s.board.filter(c=>c.marked).length,2);assert.equal(s.hand.length,3);
 });
 test(`流浪商人登场 ${version}：先抽初始3，再抽1/3/5，是两次事件`,()=>{
  const s=arrivalFixture('travelling-merchant',version);assert.equal(s.hand.length,3+[1,3,5][version-1]);assert.equal(s.drawEvents,2);
 });
 test(`游牧人登场 ${version}：依选择次序交换原位置，不算抽牌事件`,()=>{
  let s=arrivalFixture('nomad',version);const hand=[...s.hand],draw=[...s.draw];
  for(const id of hand.slice(0,version))s=act(s,{type:'target',targetId:id});
  const picks=draw.slice(-version).reverse();for(const id of picks)s=act(s,{type:'target',targetId:id});
  picks.forEach((id,i)=>{assert.equal(s.hand[i],id);assert.equal(s.draw[draw.indexOf(id)],hand[i]);});assert.equal(s.drawEvents,1);
 });
 test(`巡警登场 ${version}：可跳过；按数量驱逐手牌/牌库，不标死亡`,()=>{
  let s=arrivalFixture('constable',version);const initial=Object.keys(s.cards).length;
  const selected=[...s.hand,...s.draw].slice(0,version);
  for(const id of selected)s=act(s,{type:'target',targetId:id});assert.equal(Object.keys(s.cards).length,initial-version);
  s=arrivalFixture('constable',version);s=act(s,{type:'confirmChoice'});assert.equal(Object.keys(s.cards).length,initial);
 });
 test(`演说家登场 ${version}：目标限周围八格，按版本改变身份`,()=>{
  let s=arrivalFixture('speaker',version);const source=s.board.find(c=>c.personId===people.find(p=>p.cardId==='speaker').id);
  const options=s.board.filter(c=>c.present&&c.id!==source.id&&Math.max(Math.abs(c.x-source.x),Math.abs(c.y-source.y))===1).map(c=>c.id);
  assert.notEqual(s.phase.kind,'choice');const count=Math.min(version,options.length);assert.equal(s.board.filter(c=>c.identity==='threat').length,count);assert.ok(s.board.filter(c=>c.identity==='threat').every(c=>options.includes(c.id)&&c.known===null));
 });
 test(`驯兽师登场 ${version}：目标限四邻，不能选空格，不查验身份`,()=>{
  let s=arrivalFixture('tamer',version);const source=s.board.find(c=>c.personId===people.find(p=>p.cardId==='tamer').id);
  const options=s.board.filter(c=>c.present&&Math.abs(c.x-source.x)+Math.abs(c.y-source.y)===1).map(c=>c.id);
  if(options.length){assert.deepEqual(s.phase.options,options);assert.equal(s.phase.max,Math.min([1,2,4][version-1],options.length));}
  s=drain(s);assert.ok(s.board.every(c=>!c.known));
 });
 test(`老三 ${version}：仅查验安全触发，第一夜/每时段首次限制`,()=>{
  let s=fixture(['detective','detective','detective']);putField(s,'third',version);
  for(let i=0;i<12;i++)s.draw.push(addCard(s,'logistics'));
  s.board[0].identity='threat';s=play(s,'detective',s.board[0].id);assert.equal(s.drawEvents,0);
  s=acceptKeepingActions(play(s,'detective',s.board[1].id));assert.equal(s.drawEvents,1);
  s=acceptKeepingActions(play(s,'detective',s.board[2].id));assert.equal(s.drawEvents,1);
 });
 test(`企业家 ${version}：只成功招募触发，失败不消耗首次成功额度`,()=>{
  let s=fixture(['councillor','councillor','councillor']);putField(s,'entrepreneur',version);
  for(let i=0;i<12;i++)s.draw.push(addCard(s,'logistics'));
  s.board[0].identity='threat';s=play(s,'councillor',s.board[0].id);assert.equal(s.drawEvents,0);
  s=acceptKeepingActions(play(s,'councillor',s.board[1].id));assert.equal(s.drawEvents,1);
  s=acceptKeepingActions(play(s,'councillor',s.board[2].id));assert.equal(s.drawEvents,1);
 });
 test(`妹妹 ${version}：每时段1次/2次/每次安全查验后可招募`,()=>{
  let s=fixture(['detective','detective','detective']);putField(s,'younger-sister',version);
  for(let i=0;i<3;i++)s=drain(play(s,'detective',s.board[i].id),true);
  assert.equal(s.score,rules.score.recruitSafe*version);
 });
 test(`护卫 ${version}：安全查验触发可选保护，按夜/时段限制`,()=>{
  let s=fixture(['detective','detective']);putField(s,'protector',version);
  s=drain(play(s,'detective',s.board[0].id),true);s=drain(play(s,'detective',s.board[1].id),true);
  assert.equal(s.board.filter(c=>c.protected).length,1);
  s=discard(act(s,{type:'endRound'}));
  const inspectId=addCard(s,'detective');s.hand.push(inspectId);
  s=drain(play(s,'detective',s.board[2].id),true);assert.equal(s.board.filter(c=>c.protected).length,version===1?1:2);
 });
}

test('已经入队的站场触发在来源被驱逐后仍结算，持续来源离开即停止',()=>{
 let s=fixture(['detective']);
 const third=putField(s,'third'),noble=putField(s,'old-noble');
 s.draw.push(addCard(s,'logistics'));s=play(s,'detective',s.board[0].id);assert.equal(s.phase.kind,'choice');
 // Simulate the source leaving during an earlier queued event, without replacing queued work.
 s.field=s.field.filter(id=>id!==third);delete s.cards[third];
 s=drain(s,true);assert.equal(s.hand.length,1);
 assert.ok(s.cards[noble]);
});
