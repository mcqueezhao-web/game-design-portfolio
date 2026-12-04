import test from 'node:test';
import assert from 'node:assert/strict';
import {newRun,dispatch,addCard,drawCards,startNight,assertInvariants} from '../dist/src/core/engine.js';
import {definition,legalTargets,clue,publicBoard} from '../dist/src/core/queries.js';
import {people,cardDefinitions,startingDeck} from '../dist/src/content/cards.js';
import {characterAbility} from '../dist/src/content/abilities.js';
import {rules} from '../dist/src/config/rules.js';
import {portrait} from '../dist/src/ui/icons.js';
import {fixture,act,drain,discard,play,putField} from './helpers.mjs';

test('真实入口：86种卡、52个独立模板、5初始牌各1、棋盘=规则表、可复现且不泄露隐藏身份',()=>{
 const s=newRun(42);assert.deepEqual(s,newRun(42));assert.equal(Object.keys(cardDefinitions).length,86);assert.equal(people.length,52);
 assert.equal(s.board.length,rules.nights[0].columns*rules.nights[0].rows);assert.equal(new Set(s.board.filter(c=>c.present).map(c=>c.personId)).size,s.board.filter(c=>c.present).length);
 assert.ok(publicBoard(s).every(c=>!('identity' in c)));assert.equal(startingDeck.length,5);
 assert.equal(new Set(people.map(p=>portrait(p.name))).size,52,'每种职业必须有不同图案');
});
test('普通查验不标记，标记不查验；中心和八邻实时计数；空格不能用人物标记牌选中',()=>{
 let s=fixture(['detective','assistant']);s.board[0].identity='threat';s=play(s,'detective',s.board[0].id);
 assert.equal(s.board[0].known,'threat');assert.equal(s.board[0].marked,false);assert.equal(clue(s,s.board[0]),1);
 const assistant=s.hand[0];assert.ok(!legalTargets(s,assistant).includes(s.board[15].id));s=drain(play(s,'assistant',s.board[1].id));
 assert.ok(s.board[1].marked);assert.equal(s.board[1].known,null);
});
test('取消目标不耗牌，非法指令事务回滚',()=>{let s=fixture(['detective']);const hand=[...s.hand];s=play(s,'detective');s=act(s,{type:'cancel'});assert.deepEqual(s.hand,hand);const r=dispatch(s,{type:'target',targetId:'invalid'});assert.ok(r.error);assert.deepEqual(r.state,s);});
test('新版警卫只保护已知人物；保护不可重复，也不可击杀、驱逐、招募或交换',()=>{
 let s=fixture(['patrol','hunter','councillor','assassin','detective']);assert.equal(legalTargets(s,s.hand[0]).length,0);s.board[0].known='safe';s=play(s,'patrol',s.board[0].id);
 for(const id of s.hand.filter(id=>definition(s,id).effect!=='inspect'))assert.ok(!legalTargets(s,id).includes(s.board[0].id));
 s.board[0].known=null;assert.ok(legalTargets(s,s.hand.find(id=>definition(s,id).id==='detective')).includes(s.board[0].id));
});
test('击杀威胁按规则计分；击杀安全按规则扣分和1伤；保留标记空格、坐标且死亡排除',()=>{
 let s=fixture(['hunter']);const id=s.board[0].personId;s.board[0].identity='threat';s.board[0].marked=true;const coords=s.board.map(c=>[c.x,c.y]);s=play(s,'hunter',s.board[0].id);
 assert.equal(s.score,rules.score.killThreat);assert.equal(s.health,3);assert.equal(s.board[0].personId,'');assert.equal(s.board[0].identity,null);assert.ok(s.board[0].marked);assert.equal(clue(s,s.board[0]),0);assert.ok(s.history[id].dead);assert.deepEqual(s.board.map(c=>[c.x,c.y]),coords);
 s=fixture(['hunter']);s.misKills=20;s=play(s,'hunter',s.board[0].id);assert.equal(s.score,rules.score.killSafe);assert.equal(s.health,2);assert.equal(s.phase.kind,'playing');
});
test('招募安全+5进入FIFO且版本冻结；威胁−5和1伤、留场揭露',()=>{
 let s=fixture(['councillor']);const id=s.board[0].personId;s.board[0].stage=2;s=play(s,'councillor',s.board[0].id);
 const card=Object.values(s.cards).find(c=>c.personId===id);assert.equal(card.version,2);assert.equal(s.score,rules.score.recruitSafe);assert.equal(s.discard[0],card.id);s.history[id].stage=3;assert.equal(definition(s,card.id).version,2);assert.equal(s.history[id].nextStage,1);
 s=fixture(['councillor']);s.board[0].identity='threat';s=play(s,'councillor',s.board[0].id);assert.equal(s.score,rules.score.recruitThreat);assert.equal(s.health,2);assert.ok(s.board[0].present);assert.equal(s.board[0].known,'threat');
});
test('保护威胁夜末留场并参与生还清算（D29），不再离场伤人',()=>{
 let s=fixture(['patrol']);const id=s.board[0].personId;s.board[0].identity='threat';s.board[0].known='threat';s=play(s,'patrol',s.board[0].id);s=discard(act(s,{type:'endNight'}));
 assert.equal(s.phase.kind,'result');assert.equal(s.health,s.maxHealth-1,'留场威胁计入漏人伤害');assert.equal(s.history[id].nextStage,1,'D23：保护离场不升级');assert.equal(s.lastResult.lines.find(l=>l.label==='保护结算').amount,rules.score.protectThreat);
 assert.equal(s.lastResult.lines.find(l=>l.label==='活动威胁生还').amount,rules.score.survivingThreat,'该威胁仍在场参与生还');assert.ok(!s.lastResult.lines.find(l=>l.label.startsWith('全清')));
});
test('保护安全夜末+5，自然离场不升级；致死保护优先失败',()=>{
 let s=fixture(['patrol']);s.board[0].known='safe';const a=s.board[0].personId,b=s.board[1].personId;s=play(s,'patrol',s.board[0].id);s=discard(act(s,{type:'endNight'}));assert.equal(s.history[a].nextStage,1,'D23：保护离场不升级');assert.equal(s.history[b].nextStage,1);assert.equal(s.lastResult.lines.find(l=>l.label==='保护结算').amount,rules.score.protectSafe);
 s=fixture(['patrol']);s.health=1;s.board[0].identity=s.board[0].known='threat';s=play(s,'patrol',s.board[0].id);s=act(s,{type:'endNight'});assert.equal(s.phase.kind,'failed');assert.equal(s.health,0);
});
test('调查警员为使用牌，标记两名四邻人物，完成后弃置不站场',()=>{
 let s=fixture(['survey']);s=play(s,'survey',s.board[0].id);assert.equal(s.phase.kind,'choice');assert.ok(!s.phase.options.includes(s.board[5].id));s=act(s,{type:'target',targetId:s.board[1].id});assert.equal(s.board.filter(c=>c.marked).length,2);assert.equal(s.field.length,0);assert.equal(s.discard.length,1);
});
test('卫兵至多2可选1后确认；招募第一个失败不取消第二个',()=>{
 let s=fixture(['soldier']);s.board[0].known=s.board[1].known='safe';s=play(s,'soldier');s=act(s,{type:'target',targetId:s.board[0].id});s=act(s,{type:'confirmChoice'});assert.equal(s.board.filter(c=>c.protected).length,1);
 s=fixture(['gang-leader']);s.board[0].identity='threat';s=play(s,'gang-leader');s=act(s,{type:'target',targetId:s.board[0].id});s=act(s,{type:'target',targetId:s.board[1].id});assert.equal(s.score,rules.score.recruitThreat+rules.score.recruitSafe);assert.equal(s.health,2);assert.ok(s.board[0].present);assert.ok(!s.board[1].present);
});
test('老大重复支付手牌费用；其他主动站场每时段一次，夜末按序回收',()=>{
 let s=fixture([['boss',3],'detective','detective']);s=play(s,'boss');const id=s.field[0];
 for(let i=0;i<2;i++){s=act(s,{type:'activate',cardId:id});s=act(s,{type:'target',targetId:s.hand[0]});s=act(s,{type:'target',targetId:s.board[i].id});s=act(s,{type:'confirmChoice'});}
 assert.equal(s.board.filter(c=>c.protected).length,2);assert.ok(dispatch(s,{type:'activate',cardId:id}).error);
 s=fixture([['hunter',2]]);s.board[0].identity='threat';s=play(s,'hunter');const h=s.field[0];s=act(s,{type:'activate',cardId:h});s=act(s,{type:'target',targetId:s.board[0].id});assert.ok(dispatch(s,{type:'activate',cardId:h}).error);s=act(s,{type:'endRound'});assert.equal(s.field[0],h);assert.equal(s.round,2);
});
test('FIFO不重洗、抽牌效果不会回收自身、搬运工仅下次抽牌阶段+2',()=>{
 let s=fixture(['logistics']);const ids=['detective','survey','recruitment'].map(id=>addCard(s,id));s.discard.push(...ids);s=play(s,'logistics');assert.deepEqual(s.hand,ids.slice(0,2));assert.deepEqual(s.draw,ids.slice(2));assert.equal(definition(s,s.discard[0]).id,'logistics');
 s=fixture(['porter']);s=play(s,'porter');for(let i=0;i<12;i++)s.draw.push(addCard(s,'detective'));s=act(s,{type:'endRound'});assert.equal(s.hand.length,5);s=discard(act(s,{type:'endRound'}));assert.equal(s.hand.length,3);
});
test('钟表匠回库是独立抽牌事件；姊姊不再得分，改为按触发次数额外摸牌',()=>{
 let s=fixture(['logistics']);putField(s,'clockmaker');putField(s,'sister');for(let i=0;i<5;i++)s.discard.push(addCard(s,'detective'));s=drain(play(s,'logistics'));assert.equal(s.drawEvents,3);assert.equal(s.score,0);assert.equal(s.hand.length,4);
 for(const version of [1,2]){
  s=fixture(['logistics','logistics','logistics']);putField(s,'sister',version);
  for(let i=0;i<8;i++)s.draw.push(addCard(s,'detective'));
  s=drain(play(s,'logistics'));assert.equal(s.hand.length,4);
  s=drain(play(s,'logistics'));assert.equal(s.hand.length,6);
  s=drain(play(s,'logistics'));assert.equal(s.hand.length,version===1?7:8);assert.equal(s.score,0);
  assert.equal(s.drawEvents,version===1?4:5);
 }
 s=fixture(['logistics','logistics','logistics']);putField(s,'sister',3);
 for(let i=0;i<8;i++)s.draw.push(addCard(s,'detective'));
 s=drain(play(s,'logistics'));assert.equal(s.hand.length,4);s=drain(play(s,'logistics'));assert.equal(s.hand.length,6);assert.equal(s.score,0);
});
test('实际抽0不计事件；抽2只计1次；每时段重置，正常抽牌阶段计1次',()=>{
 const s=fixture();drawCards(s,3);assert.equal(s.drawEvents,0);for(let i=0;i<4;i++)s.draw.push(addCard(s,'detective'));drawCards(s,2);assert.equal(s.drawEvents,1);
 let r=discard(act(s,{type:'endRound'}));assert.equal(r.round,2);assert.equal(r.drawEvents,1);
});
test('盗贼基础抽2弃1；记者基础1/进阶至多2；蓝色牌不可驱逐',()=>{
 let s=fixture(['thief']);s.draw.push(addCard(s,'detective'),addCard(s,'survey'));s=play(s,'thief');const chosen=s.hand[1];s=act(s,{type:'target',targetId:chosen});assert.equal(s.hand.length,1);assert.equal(s.discard[0],chosen);
 s=fixture([['reporter',2]]);const b=addCard(s,'recruitment'),r=addCard(s,'patrol'),g=addCard(s,'detective');s.discard.push(b,r,g);s=play(s,'reporter');assert.ok(!s.phase.options.includes(b));s=act(s,{type:'target',targetId:r});s=act(s,{type:'confirmChoice'});assert.ok(!s.cards[r]);assert.ok(s.cards[g]);
});
test('调度员按选择顺序重排牌顶；法官弃任意数量后抽等量；车手回收非黄',()=>{
 let s=fixture(['dispatcher']);const ids=['detective','survey','patrol','recruitment'].map(d=>addCard(s,d));s.draw.push(...ids);s=play(s,'dispatcher');for(const id of [ids[2],ids[0],ids[1]])s=act(s,{type:'target',targetId:id});assert.deepEqual(s.draw,[ids[2],ids[0],ids[1],ids[3]]);
 s=fixture(['judge','detective','survey']);const draws=[addCard(s,'patrol'),addCard(s,'logistics')];s.draw.push(...draws);s=play(s,'judge');for(const id of [...s.hand])s=act(s,{type:'target',targetId:id});assert.deepEqual(s.hand,draws);
 s=fixture(['driver']);const yellow=addCard(s,'logistics'),green=addCard(s,'detective');s.discard.push(yellow,green);assert.deepEqual(legalTargets(s,s.hand[0]),[green]);s=play(s,'driver',green);assert.ok(s.hand.includes(green));
});
test('银行家驱逐手牌后抽牌；牧童例外直接赋予回归2；普通移除不升级',()=>{
 let s=fixture([['banker',3]]);const p=people.find(p=>p.cardId==='elder'),id=addCard(s,'elder',p.id);s.hand.push(id);s.draw.push(addCard(s,'detective'),addCard(s,'patrol'));s=play(s,'banker',id);assert.equal(s.hand.length,2);assert.equal(s.history[p.id].nextStage,2,'D23：驱逐手牌=驱逐牌库 → +1 阶');
 s=fixture(['shepherd']);const owned=addCard(s,'elder',p.id);s.hand.push(owned);s=play(s,'shepherd',owned);assert.equal(s.history[p.id].nextStage,3);assert.equal(s.history[p.id].dead,false);
});
test('卫队只保护已知安全；护林人按公开标记数字筛选，不读取隐藏身份',()=>{
 let s=fixture(['watch']);s.board[0].known='safe';s=play(s,'watch');assert.equal(s.board.filter(c=>c.protected).length,1);
 s=fixture(['ranger']);s.board[0].marked=true;s.board[0].identity='threat';const id=s.hand[0];assert.deepEqual(legalTargets(s,id),[s.board[0].id]);s.board[0].identity='safe';assert.deepEqual(legalTargets(s,id),[s.board[0].id]);
});
test('刺客基础要求相邻，进阶不要求；交换保留公开状态并只能击杀其中之一',()=>{
 let s=fixture([['assassin',2]]);s.board[0].known='safe';s.board[11].identity='threat';s=play(s,'assassin',s.board[0].id);assert.ok(s.phase.options.includes(s.board[11].id));s=act(s,{type:'target',targetId:s.board[11].id});assert.equal(s.board[0].known,'threat');assert.equal(s.board[11].known,null);assert.deepEqual(s.phase.options,[s.board[0].id,s.board[11].id]);s=act(s,{type:'target',targetId:s.board[0].id});assert.equal(s.score,rules.score.killThreat);
});
test('侦探查验后标记该格（去得分化）；已知目标不再被查验',()=>{
 let s=fixture(['investigator']);s.board[0].identity='threat';s=play(s,'investigator',s.board[0].id);assert.equal(s.score,0);assert.equal(s.board[0].known,'threat');assert.equal(s.board[0].marked,true);assert.equal(s.phase.kind,'playing');
 s=fixture([['investigator',3]]);s.board[0].identity='threat';s=play(s,'investigator',s.board[0].id);assert.equal(s.score,0);assert.equal(s.board[0].marked,true);assert.equal(s.phase.kind,'playing');
});
test('猎人棋盘死亡和弃牌驱逐均随机遗言，无目标选择；死亡不自动删已有牌',()=>{
 let s=fixture(['hunter']);const p=people.find(p=>p.cardId==='hunter');s.board[0].personId=p.id;s.board[0].identity='threat';const owned=addCard(s,'hunter',p.id);s.draw.push(owned);s=play(s,'hunter',s.board[0].id);assert.ok(s.history[p.id].dead);assert.ok(s.cards[owned]);assert.equal(s.phase.kind,'playing');assert.equal(s.board.filter(c=>c.present).length,10);
 s=fixture(['reporter']);const h=addCard(s,'hunter',p.id);s.discard.push(h);s=play(s,'reporter',h);assert.ok(!s.cards[h]);assert.equal(s.history[p.id].dead,false);assert.equal(s.board.filter(c=>c.present).length,11);
});
test('抵抗只阻止一次击杀，留场不揭露、不计分；第二次击杀才死亡',()=>{
 let s=fixture(['hunter','hunter']);const id=s.board[0].personId;s.board[0].identity='threat';s.board[0].resistance=1;s=play(s,'hunter',s.board[0].id);assert.equal(s.score,0);assert.equal(s.board[0].known,null);assert.ok(s.board[0].present);assert.equal(s.board[0].resistance,0);assert.ok(!s.history[id].dead);s=play(s,'hunter',s.board[0].id);assert.equal(s.score,rules.score.killThreat);assert.ok(s.history[id].dead);
});
test('神父、老三、妹妹、信使连锁：查验安全得分/抽牌/招募/新牌入手',()=>{
 let s=fixture(['detective']);putField(s,'priest');putField(s,'third');putField(s,'younger-sister');putField(s,'messenger');s.draw.push(addCard(s,'logistics'));
 const p=s.board[0].personId;s=drain(play(s,'detective',s.board[0].id),true);assert.equal(s.score,rules.score.recruitSafe);assert.ok(!s.board[0].present);assert.ok(s.hand.some(id=>s.cards[id].personId===p));assert.equal(s.hand.length,2);
});
test('保护触发商人抽牌和老二相邻查验；来源离场后已入队站场触发保留',()=>{
 let s=fixture(['patrol']);putField(s,'merchant');putField(s,'second');s.board[0].known='safe';s.draw.push(addCard(s,'detective'));s=drain(play(s,'patrol',s.board[0].id),true);assert.equal(s.hand.length,1);assert.ok(s.board[1].known||s.board[4].known);
});
test('老巡警/老贵族/老神棍/老绅士负面持续可触发，离场停止持续，遗言禁止本时段打牌',()=>{
 let s=fixture(['detective','logistics']);putField(s,'old-patrol');putField(s,'old-noble');s.board[1].known='safe';s=play(s,'detective',s.board[0].id);assert.ok(s.board[0].present);assert.ok(!s.board[1].present);assert.equal(s.hand.length,0);
 s=fixture(['councillor']);putField(s,'old-charlatan',3);s=play(s,'councillor',s.board[0].id);assert.equal(s.board.filter(c=>c.resistance===1).length,3);
 s=fixture(['hunter']);putField(s,'old-gentleman',3);s.board.forEach(c=>{if(c.present)c.known='safe';});s.board[0].identity=s.board[0].known='threat';s.board[1].protected=true;s=play(s,'hunter',s.board[0].id);assert.equal(s.board.filter(c=>c.present&&!c.known).length,4);assert.equal(s.board[1].known,'safe');
 s=fixture(['reporter','logistics']);const old=addCard(s,'old-noble');s.discard.push(old);s=play(s,'reporter',old);assert.ok(dispatch(s,{type:'play',cardId:s.hand[0]}).error);s=discard(act(s,{type:'endRound'}));assert.notEqual(s.playBlockedRound,s.round);
});
test('神谕人夜末仍在场时先结算，再自选手牌/站场回收顺序',()=>{
 let s=fixture(['detective','logistics']);const oracle=putField(s,'oracle',3);s=play(s,'detective',s.board[0].id);s=drain(act(s,{type:'endNight'}));assert.equal(s.phase.kind,'discard');const hand=s.hand[0];s=act(s,{type:'discard',cardId:oracle});s=act(s,{type:'discard',cardId:hand});assert.equal(s.phase.kind,'result');assert.deepEqual(s.discard.slice(-2),[oracle,hand]);assert.equal(s.score,s.lastResult.score);
});
test('五夜真实入口走通：尺寸/钟声/无门槛、自然离场、生命与FIFO跨夜；指令可重放',()=>{
 // D21：通过条件=活到第五夜结束；被动挨打的打法会被漏 Threat 阶梯伤害耗死，因此这里同时接受 complete 与 failed 两种终局，
 // 只要求"能走到终局 + 结构正确 + 指令可重放"，胜负交给技能水平与数值（见 tests/core-balance-v2.test.mjs）。
 let terminal=0,completed=false,failedRuns=0;
 for(let seed=1;seed<=30;seed++){
  let s=drain(newRun(seed));
  for(let night=0;night<5&&s.phase.kind!=='failed';night++){
   assert.equal(s.board.length,rules.nights[night].columns*rules.nights[night].rows);assert.equal(s.maxRounds,rules.nights[night].rounds);
   s=drain(act(s,{type:'endNight'}));s=discard(s);if(s.phase.kind==='failed')break;
   assert.equal(s.lastResult.target,null);assert.ok(s.board.every(c=>!c.present));
   const before=s.history;assert.ok(Object.keys(before).length>0);
   s=drain(act(s,{type:'continue'}));
   // 2026-11-12：夜末先进入维护阶段（自选驱逐牌库），再开下一夜。
   if(s.phase.kind==='maintenance')s=drain(act(s,{type:'endMaintenance'}));
    if(s.phase.kind==='regionSelect')s=drain(act(s,{type:'pickRegion',region:'北区'}));
    if(s.phase.kind==='day')s=drain(act(s,{type:'endDay'}));
  }
  assert.ok(s.phase.kind==='complete'||s.phase.kind==='failed','seed '+seed+' 未到终局');
  terminal++;
  if(s.phase.kind==='failed'){failedRuns++;assert.ok(s.phase.reason.includes('生命'));}
  if(s.phase.kind==='complete'&&!completed){
   completed=true;let replay=newRun(seed);for(const cmd of s.commands)replay=act(replay,cmd);assert.deepEqual(replay,s);assert.equal(s.results.length,5);
  }
 }
 assert.equal(terminal,30);assert.ok(failedRuns>0,'被动打法应当至少死一次（漏 Threat 阶梯伤害生效）');
});
test('设置扩展仍禁用未实现内容；不提供旧版成长选项',()=>{assert.throws(()=>newRun(1,['identities']));const s=fixture();assert.ok(dispatch(s,{type:'grow',choice:'health'}).error);assert.deepEqual(newRun(1,[]).expansions,['base']);});

for(const person of people)for(const version of [1,2,3])test(`卡牌执行覆盖：${person.name} · ${version}`,()=>{
 let s=fixture([[person.cardId,version],'detective','survey','logistics','patrol']);s.health=s.maxHealth=100;
 for(let i=0;i<8;i++){s.draw.push(addCard(s,i%2?'detective':'patrol'));s.discard.push(addCard(s,i%2?'survey':'logistics'));}
 const d=characterAbility(person.cardId,version);
 for(const c of s.board.filter(c=>c.present)){
  c.marked=d.clueBelow!==undefined||d.clueAbove!==undefined;
  if(d.target==='known'||d.target==='safe')c.known='safe';
  if(d.target==='threat'){c.identity=c.known='threat';}
 }
 if(d.clueAbove!==undefined)s.board.filter(c=>c.present).forEach(c=>c.identity='threat');
 s=play(s,person.cardId);
 if(s.phase.kind==='target')s=act(s,{type:'target',targetId:legalTargets(s,s.phase.cardId)[0]});
 s=drain(s,true);
 if(d.active&&s.phase.kind==='playing'){
  const id=s.field.find(id=>definition(s,id).id===person.cardId);s=act(s,{type:'activate',cardId:id});
  if(s.phase.kind==='target')s=act(s,{type:'target',targetId:legalTargets(s,s.phase.cardId)[0]});s=drain(s,true);
 }
 assert.equal(s.phase.kind,'playing');assertInvariants(s);
});
