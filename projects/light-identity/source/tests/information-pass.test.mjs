import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,play,act,discard,putField} from './helpers.mjs';
import {dispatch,addCard} from '../dist/src/core/engine.js';
import {publicBoard,legalTargets,targetsFor} from '../dist/src/core/queries.js';
import {cardDefinitions,people} from '../dist/src/content/cards.js';
import {actionPrompt,promptText} from '../dist/src/ui/prompts.js';
import {riskInfo} from '../dist/src/ui/risks.js';
import {stageBadge} from '../dist/src/ui/card-copy.js';
for(const [name,card,known,identity,reason] of [
 ['招募','councillor',null,'safe','招募'],['击杀','hunter',null,'threat','击杀'],
 ['已知驱逐','speaker','threat','threat','驱逐'],['未知驱逐','elder',null,'safe','驱逐'],
 ['安全保护','patrol','safe','safe','保护'],['威胁保护','patrol','threat','threat','保护']]){
 test(`离场记录：${name}保留公开信息，不保存隐藏真相`,()=>{
  let s=fixture([card]);s.board[0].known=known;s.board[0].identity=identity;s.board[0].marked=true;
  const id=s.board[0].id,person=s.board[0].personId;
  if(name==='未知驱逐'){const field=putField(s,'elder',2);s=act(s,{type:'activate',cardId:field});s=act(s,{type:'target',targetId:'action:banish'});s=act(s,{type:'target',targetId:id});}
  else {s=play(s,card,id);if(s.phase.kind==='choice'){s=act(s,{type:'target',targetId:id});if(s.phase.kind==='choice')s=act(s,{type:'target',targetId:s.phase.options.find(x=>x!==id)});}}
  if(reason==='保护')s=discard(act(s,{type:'endNight'}));
  const c=s.board[0],pub=publicBoard(s)[0];
  if(name==='威胁保护'){ // D29：保护威胁夜末留场参与生还清算，随后才被结算清场（不再以"保护"名义离场）
   assert.equal(c.present,false,'结算阶段清场');
   assert.equal(pub.known,'threat');
   assert.ok(pub.record && pub.record.personId===person);
   assert.equal(pub.record.reason,'自然离场','保护威胁不产生"保护"离场记录');
   return;
  }
  assert.equal(c.present,false);assert.equal(c.identity,null);assert.equal(c.personId,'');
  assert.equal(pub.record.personId,person);assert.equal(pub.record.reason,reason);assert.equal(pub.marked,true);assert.equal(pub.record.marked,true);
  assert.equal(pub.known,name==='未知驱逐'?null:identity);assert.ok(!('identity' in pub.record));
 });
}
test('所有普通标记牌的query和命令均拒绝空格，拒绝时不耗牌',()=>{
 for(const card of ['survey','assistant','cartographer','tarot']){
  let s=fixture([card]),id=s.hand[0],empty=s.board.find(c=>!c.present).id;
  assert.ok(!targetsFor(s,cardDefinitions[card],id).includes(empty));assert.ok(!legalTargets(s,id).includes(empty));
  s=act(s,{type:'play',cardId:id});const before=structuredClone(s),r=dispatch(s,{type:'target',targetId:empty});assert.ok(r.error);assert.deepEqual(r.state,before);
 }
});
test('离场记录不重新成为标记目标，已有数字随活动威胁变化',()=>{
 let s=fixture(['hunter','assistant']);s.board[0].identity='threat';s.board[0].marked=true;s=play(s,'hunter',s.board[0].id);
 assert.equal(publicBoard(s)[0].number,0);assert.ok(!legalTargets(s,s.hand[0]).includes(s.board[0].id));
});
test('跨区域交换提示包含来源、区域、数量和步骤',()=>{
 let s=fixture(['detective']);s.draw.push(addCard(s,'logistics'));
 for(const [kind,ids,zone,step] of [['exchangeDrawPrompt',s.hand,'HAND','1/2'],['exchangeApply',s.draw,'DRAW PILE','2/2']]){
  s.phase={kind:'choice',prompt:'旧提示',options:ids,selected:[],min:1,max:1,task:{kind,sourceName:'游牧人登场'}};
  const p=actionPrompt(s);assert.match(promptText(p),new RegExp(zone));assert.match(promptText(p),new RegExp(step));assert.equal(p.source,'游牧人登场');
 }
});
test('护卫保护提示描述已知动作和目标，不只是选择目标',()=>{
 const s=fixture();s.phase={kind:'choice',prompt:'护卫：选择目标',options:[s.board[0].id],selected:[],min:1,max:1,task:{kind:'applyMany',ability:cardDefinitions.protector}};
 const text=promptText(actionPrompt(s));assert.match(text,/护卫｜保护/);assert.match(text,/未受保护/);assert.match(text,/棋盘/);
});
test('风险按实际时机分类，普通人物无风险标记；阶段徽标不依赖颜色',()=>{
 assert.equal(riskInfo(cardDefinitions['old-patrol']).timing,'持续风险');assert.equal(riskInfo(cardDefinitions.speaker).timing,'登场风险');assert.equal(riskInfo(cardDefinitions.investigator),null);
 assert.equal(stageBadge(1),'');assert.match(stageBadge(2),/R1/);assert.match(stageBadge(3),/R2/);
});
test('A1正式规则：老巡警保留本次查验的唯一已知安全人物，便衣仍有目标',()=>{
 let s=fixture(['detective','recruitment']);const old=people.find(p=>p.cardId==='old-patrol');s.board[11].personId=old.id;
 s=play(s,'detective',s.board[0].id);assert.equal(s.board[0].present,true);assert.equal(s.board[0].known,'safe');assert.equal(legalTargets(s,s.hand[0]).length,1);
 assert.equal(s.history[s.board[0].personId].dead,false);assert.ok(s.feedback.some(e=>e.kind==='risk'&&e.source==='老巡警'));
});
