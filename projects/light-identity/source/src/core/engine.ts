import { catalogSource } from '../content/catalog-v2.js';
import { expansions } from '../content/expansions.js';
import { rules } from '../config/rules.js';
import { lifecycleRules } from '../config/lifecycle.js';
import { people,personById,startingDeck,defFor,playablePeople,setCatalogMode } from '../content/cards.js';
import type { PersonTemplate } from './types.js';

/** 角色池切换：legacy=旧 52 模板（测试/旧诊断），r6=正式 36 模板 88 实体（游戏）。 */
let activePeople:PersonTemplate[]=people;
export function setCatalog(mode:'legacy'|'r6'):void{activePeople=mode==='r6'?playablePeople:people;setCatalogMode(mode);}
export function currentCatalog():'legacy'|'r6'{return activePeople===playablePeople?'r6':'legacy';}
import { rectangularLayout } from '../content/layout-v2.js';
import { ratingFor } from './meta.js';
import { snapshotCandidates,selectNight,commitNightSelection,recordBoardDeparture,heldTemplates,upgradeByDeckExpel,nextAppearanceStage } from './lifecycle.js';
import { collectTriggers, type GameEvent } from './events.js';
import { personStage,stageAbility } from '../content/progression.js';
import { random,shuffle } from './random.js';
import { cardName,definition,legalTargets,targetsFor } from './queries.js';
import { zoneOf } from './zones.js';
import { r6Templates, r6RarityOf } from '../content/cards-r6.js';
import { archetypeVector, topArchetypes, templateTags } from './archetypes.js';
import type { Cell,Color,Command,RunState,ScoreLine,Task,CardDefinition,Stage,Identity,FeedbackKind } from './types.js';
export function note(s:RunState,text:string):void {s.log.push(text);if(s.log.length>200)s.log.shift();}
function feedback(s:RunState,kind:FeedbackKind,target:string):void {
 const c=s.board.find(c=>c.id===target),name=c?.personId?personById[c.personId]!.name:s.cards[target]?cardName(s,target):'目标';
 const source=s.effectSource??'夜巡';
 (s.feedback??=[]).push({kind,target,name,source});
 const labels={kill:'击杀',recruit:'招募',banish:'驱逐',protect:'保护',inspect:'查验',mark:'标记',arrival:'登场',retire:'退役',risk:'持续风险'};
 note(s,`${source} → ${labels[kind]} ${name}`);
}
function mark(s:RunState,id:string):void {const c=s.board.find(c=>c.id===id);if(c?.present){c.marked=true;feedback(s,'mark',id);}}
function award(s:RunState,amount:number,label:string):void {s.score+=amount;if(amount)note(s,`${label}：${amount>0?'+':''}${amount}分。`);}
function emit(s:RunState,e:GameEvent):void {s.tasks.push(...collectTriggers(s,e));}
export function addCard(s:RunState,definitionId:string,personId?:string,version?:Stage):string {
 const id=`card-${s.nextId++}`;
 s.cards[id]={id,definitionId,personId,version:version??(personId?s.history[personId]?.stage:1)??1,
  ...(personId?{identity:'safe' as const,known:'safe' as const}:{})};return id;
}
function remove(a:string[],id:string):void {const i=a.indexOf(id);if(i>=0)a.splice(i,1);}
function neighbors(s:RunState,id:string,diagonal=false):Cell[]{
 const c=s.board.find(c=>c.id===id);if(!c)return [];
 return s.board.filter(n=>n.present&&n.id!==id&&(diagonal?Math.max(Math.abs(n.x-c.x),Math.abs(n.y-c.y))===1:Math.abs(n.x-c.x)+Math.abs(n.y-c.y)===1));
}
function roundDraw(s:RunState):number {const base=(rules.nights[s.night] as any)?.drawPerRound??rules.initial.drawPerRound;const n=base+(s.pendingDrawBonus??0);s.pendingDrawBonus=0;return n;}
export function drawCards(s:RunState,count:number):void {

 let drawn=0;
 for(let i=0;i<count;i++){
  if(!s.draw.length&&s.discard.length){s.draw.push(...s.discard);s.discard=[];note(s,'候班队列按FIFO回库，不洗牌。');emit(s,{kind:'refill'});}
  const id=s.draw.shift();if(!id)break;s.hand.push(id);drawn++;
 }
 if(drawn){s.drawEvents=(s.drawEvents??0)+1;note(s,`${s.effectSource??'抽牌阶段'} → 抽取${drawn}张（本时段第${s.drawEvents}次抽牌事件）。`);emit(s,{kind:'draw'});}
}
function discardPlayed(s:RunState,id:string):void {if(!s.hand.includes(id)&&!s.field.includes(id))return;remove(s.hand,id);remove(s.field,id);s.discard.push(id);}
function failIfNeeded(s:RunState):boolean {
 if(s.health<=0){s.health=0;s.phase={kind:'failed',reason:'生命耗尽'};return true;}return false;
}
function damage(s:RunState):void {

 if(s.blocks>0){s.blocks--;note(s,'抵挡消耗1层，本次伤害已阻止。');}else s.health--;}
/** 2026-11-12：取消阶梯，漏 1 个 Threat 扣 1 点血（rules.leakPerThreat）。 */
export function leakDamage(count:number):number {
 return count*rules.leakPerThreat;
}
/** D21-2 回血，不超过上限 */
function heal(s:RunState,amount:number):number {
 const before=s.health;s.health=Math.min(s.maxHealth,s.health+amount);return s.health-before;
}
export function recordDeparture(s:RunState,personId:string,reason:string):void {
 const reasons:Record<string,'kill'|'banish'|'protect'|'recruit'|'natural'>={'击杀':'kill','驱逐':'banish','保护':'protect','招募':'recruit','自然离场':'natural'};
 if(reasons[reason])recordBoardDeparture(s,personId,reasons[reason]!);
}
function leave(s:RunState,c:Cell,reason:string):GameEvent['departed'] {
 if(!c.present)return;
 const p=personById[c.personId]!,d=stageAbility(defFor(p.cardId)!,c.stage??1);
 recordDeparture(s,p.id,reason);
 c.record={personId:c.personId,known:c.known,marked:c.marked,protected:c.protected,resistance:c.resistance??0,stage:c.stage??1,reason};
 c.present=false;c.leaveReason=reason;c.personId='';c.identity=null;c.known=null;c.protected=false;c.resistance=0;
 if(reason==='击杀'||reason==='驱逐')return {source:c.id,ability:{...d},zone:'board',x:c.x,y:c.y};
}
function removeOwned(s:RunState,id:string,reason:string):void {
 if(!s.cards[id])return;
 const d=definition(s,id),p=s.cards[id]!.personId;
 const wasInDeck=(lifecycleRules.deckExpelZones as readonly string[]).includes(s.hand.includes(id)?'hand':s.discard.includes(id)?'discard':s.draw.includes(id)?'draw':'field');
 if(['击杀','驱逐','退役'].includes(reason))feedback(s,reason==='击杀'?'kill':reason==='驱逐'?'banish':'retire',id);
 const fieldIndex=s.field.indexOf(id);
 for(const zone of [s.hand,s.draw,s.discard,s.field])remove(zone,id);
 if(s.resolving===id)s.resolving=null;
 delete s.cards[id];delete s.usedField[id];delete s.guardRound[id];
 if(p&&reason==='击杀')recordBoardDeparture(s,p,'kill');
 // D23: 只有把"牌库里的真副本"驱逐掉才会让该牌变强；抽牌堆/站场不算。
 if(p&&reason==='驱逐'&&wasInDeck&&lifecycleRules.growthOnDeckExpel){
  const before=s.history[p]?.nextStage??1;const after=upgradeByDeckExpel(s,p);
  if(after>before)note(s,`驱逐牌库中的${d.name}，该牌回归阶段提升至${after}。`);
 }
 if(reason==='击杀'||reason==='驱逐')emit(s,{kind:reason==='击杀'?'kill':'banish',target:id,
  departed:{source:id,ability:{...d},zone:fieldIndex>=0?'field':'other',index:fieldIndex}});
 note(s,`${d.name}已${reason}。`);
}
function kill(s:RunState,id:string):boolean|null {

 const c=s.board.find(c=>c.id===id);
 if(!c){const card=s.cards[id];if(!card)return null;if((card.resistance??0)>0){card.resistance!--;return null;}removeOwned(s,id,'击杀');return false;}
 if(!c.present||c.protected)return null;
 if((c.resistance??0)>0){c.resistance!--;note(s,'角色抵抗消耗1层，阻止本次击杀。');return null;}
 feedback(s,'kill',id);
 const identity=c.identity!,threat=identity==='threat';c.known=identity;
 s.score+=threat?rules.score.killThreat:rules.score.killSafe;
 s.roundKills=(s.roundKills??0)+1;(s.roundKillCells??=[]).push(id);
 if(threat)s.kills++;else{s.misKills++;damage(s);}
 s.nightKills=(s.nightKills??0)+1;
 if(s.relics?.includes('bloodMark')&&s.relicBloodClock!==s.round){s.relicBloodClock=s.round;drawCards(s,1);note(s,'血狼印记：击杀后抽 1 张牌。');}
 if(s.nightKillDraw&&s.nightKillDraw>0){drawCards(s,s.nightKillDraw);s.nightKillDraw=0;}
 note(s,threat?'击杀威胁角色。':'误杀安全角色，受到1点伤害。');
 const departed=leave(s,c,'击杀');emit(s,{kind:'kill',target:id,identity,departed});return threat;
}
function banish(s:RunState,id:string):void {
 const c=s.board.find(c=>c.id===id);
 if(c){if(!c.present||c.protected)return;feedback(s,'banish',id);const departed=leave(s,c,'驱逐');s.nightBanishes=(s.nightBanishes??0)+1;if(s.relics?.includes('exileOrder')&&s.relicExileClock!==s.round){s.relicExileClock=s.round;drawCards(s,1);note(s,'流放令：驱逐后抽 1 张牌。');}emit(s,{kind:'banish',target:id,departed});}
 else removeOwned(s,id,'驱逐');
}
function recruit(s:RunState,id:string|undefined,target:string,d:CardDefinition):boolean {
 const c=s.board.find(c=>c.id===target);if(!c?.present||c.protected)return false;
 c.known=c.identity;
 if(c.identity==='threat'){
  s.score+=rules.score.recruitThreat;damage(s);note(s,`招募威胁失败，${rules.score.recruitThreat}分，受到1点伤害，目标留场。`);
  if(d.recruitFailBlock)s.blocks+=d.recruitFailBlock;
  if((d.recruitFailExpelSelf||d.id==='elder')&&id)removeOwned(s,id,'驱逐');return false;
 }
 const p=personById[c.personId]!,version=c.stage??1;
 feedback(s,'recruit',target);leave(s,c,'招募');s.score+=rules.score.recruitSafe;
 const newId=addCard(s,p.cardId,p.id,version);
 if(d.recruitedToHand)s.hand.push(newId);else s.discard.push(newId);
 s.roundRecruits=(s.roundRecruits??0)+1;s.nightRecruits=(s.nightRecruits??0)+1;
 note(s,`招募${p.name}成功。`);if(s.relics?.includes('ironMedal')&&s.relicMedalClock!==s.round){s.relicMedalClock=s.round;drawCards(s,1);note(s,'铁腕勋章：招募后抽 1 张牌。');}emit(s,{kind:'recruit',target,newCard:newId,identity:'safe'});return true;
}
function inspect(s:RunState,target:string):Identity|null {
 const c=s.board.find(c=>c.id===target);
 if(!c?.present||c.known)return null;
 feedback(s,'inspect',target);c.known=c.identity;note(s,`${personById[c.personId]!.name}：${c.identity==='threat'?'威胁':'安全'}。`);
 if(s.relics?.includes('hawkGlass')&&(s.relicHawkUsed??0)<2){s.relicHawkUsed=(s.relicHawkUsed??0)+1;c.marked=true;note(s,'鹰眼望远镜：查验同时标记了该格。');}
 emit(s,{kind:'inspect',target,identity:c.identity!});return c.identity;
}
function protect(s:RunState,target:string):boolean {
 const c=s.board.find(c=>c.id===target);if(!c?.present||c.protected)return false;
 feedback(s,'protect',target);c.protected=true;emit(s,{kind:'protect',target});return true;
}
function finish(s:RunState):void {
 if(s.resolving&&s.cards[s.resolving]){
  s.discard.push(s.resolving);
 }
 s.resolving=null;
}
function offer(s:RunState,t:Task,options:string[],prompt:string,max=1,min=max):void {
 if(!options.length){note(s,'后续效果没有合法目标，跳过。');return;}
 t={...t,sourceName:t.sourceName??s.effectSource};
 s.phase={kind:'choice',prompt:(t.sourceName?'来源：'+t.sourceName+' · ':'')+prompt,options,selected:[],max:Math.min(max,options.length),min:Math.min(min,options.length),task:t};
}
function canKill(s:RunState):string[]{return [...s.board.filter(c=>c.present&&!c.protected).map(c=>c.id),...s.field];}
function selectedEffect(d:CardDefinition,c:Cell):CardDefinition {
 return d.id==='butcher'&&d.version===3?{...d,effect:c.known==='safe'?'protect':'kill',target:c.known==='safe'?'safe':'threat'}:d;
}
function applyMany(s:RunState,t:Task):void {
 const d=t.ability!,ids=t.ids??[];
 const alreadyMarked=ids.length>0&&ids.every(id=>s.board.find(c=>c.id===id)?.marked);
 for(const target of ids){
  if(failIfNeeded(s))break;
  const cell=s.board.find(c=>c.id===target),ability=cell?selectedEffect(d,cell):d;
  if(!targetsFor(s,ability,t.source).includes(target))continue;
  if(!cell){
   const card=s.cards[target];if(!card)continue;
   if(ability.effect==='kill')kill(s,target);
   else if(ability.effect==='banish'||ability.effect==='purge'){
    if(d.id==='shepherd'&&card.personId&&!s.history[card.personId]!.dead)s.history[card.personId]!.nextStage=3;
    banish(s,target);
   }else if(ability.effect==='retire')removeOwned(s,target,'退役');
   else if(ability.effect==='recover'){const z=zoneOf(s,target);if(z==='draw')remove(s.draw,target);else if(z==='discard')remove(s.discard,target);s.hand.push(target);}
   else if(ability.effect==='inspect')card.known=card.identity??'safe';
   else if(ability.effect==='mark')card.marked=true;
   else if(ability.effect==='recruit'){for(const zone of [s.hand,s.draw,s.discard,s.field])remove(zone,target);s.hand.push(target);}
   continue;
  }
  switch(ability.effect){
   case 'kill':{
    const result=kill(s,target);
    if(result!==null)award(s,d.scoreBonus??0,d.name);
    if(result){award(s,d.bonusOnThreat??0,d.name);
     if(s.nightMods?.killRecover&&!s.nightMods.killRecoverUsed&&t.source){const src=s.cards[t.source];if(src&&!s.hand.includes(t.source)){remove(s.discard,t.source);s.hand.push(t.source);s.nightMods.killRecoverUsed=true;note(s,'民兵训练：击杀牌回到手牌。');}}
     if(d.repeatInspect||d.repeatOnThreat)s.tasks.unshift({kind:'repeatPrompt',source:t.source,ability:d});}break;
   }
   case 'inspect':{
    const identity=inspect(s,target);
    if(identity)s.roundSafeInspected=(s.roundSafeInspected??[]).concat(identity==='safe'?[target]:[]);
    if(identity==='threat'){
     award(s,d.bonusOnThreat??0,d.name);
     if(d.killAfterInspect)kill(s,target);
     if(d.repeatInspect)s.tasks.unshift({kind:'repeatPrompt',source:t.source,ability:d});
     if(d.id==='diviner')for(const n of neighbors(s,target))mark(s,n.id);
    }
    if(identity&&d.neighborCount)s.tasks.unshift({kind:'neighbors',target,count:d.neighborCount});break;
   }
   case 'protect':if(protect(s,target))award(s,d.scoreBonus??0,d.name);break;
   case 'recruit':if(recruit(s,t.source,target,d)){award(s,d.scoreBonus??0,d.name);}
    break;
   case 'banish':banish(s,target);break;
   case 'mark':{
    if(d.id==='survey'){s.tasks.unshift({kind:'pairSecond',target});break;}
    if(d.id==='tarot'&&cell.marked){inspect(s,target);break;}
    if(d.requireKilledThisClock&&!(s.roundKills??0)){note(s,'本回合尚未击杀角色，效果未发动。');break;}
    if(d.nonAdjacent){const prev=ids.slice(0,ids.indexOf(target));
     if(prev.some(pid=>neighbors(s,pid,true).some(n=>n.id===target))){note(s,'与已选角色相邻，跳过该目标。');break;}}
    mark(s,target);
    if(d.neighborCount)s.tasks.unshift({kind:'neighbors',target,count:d.neighborCount});
    break;}
   case 'swap':s.tasks.unshift({kind:'swapSecond',target,ability:d});break;
   case 'heal':heal(s,d.healCount??1);break;
  }
 }
 if(d.healOnAllSafe&&ids.length){
  const allSafe=ids.every(id=>s.board.find(c=>c.id===id)?.known==='safe');
  if(allSafe)heal(s,d.healOnAllSafe);
 }
 if(d.bonusDraw&&ids.length)drawCards(s,d.bonusDraw);
 if(d.bonusMark&&ids.length)for(const bid of ids.slice(0,d.bonusMark)){const bc=s.board.find(c=>c.id===bid);if(bc?.present)mark(s,bid);}
 if(d.id==='banker'&&ids.length)drawCards(s,d.drawCount??0);
 if(d.id==='cartographer'&&alreadyMarked)s.tasks.unshift({kind:'expelHandPrompt',source:t.source});
}
function beginAbility(s:RunState,id:string,d:CardDefinition):void {
 if(d.effect==='heal'){heal(s,d.healCount??1);note(s,`${d.name}：回复${d.healCount??1}点体力。`);return;}
 if(d.effect==='refillDraw'){
  if(!s.draw.length&&s.discard.length){for(const cid of s.discard)s.draw.push(cid);s.discard=[];note(s,'弃牌堆刷新回牌堆。');emit(s,{kind:'refill',target:id});}
  drawCards(s,d.drawCount??0);return;
 }
 if(d.neighborsOfLastKill){
  if(!(s.roundKills??0)||!(s.roundKillCells??[]).length){note(s,`${d.name}：本回合尚未击杀角色，效果未发动。`);return;}
  const cells=(s.roundKillCells??[]).flatMap(cid=>neighbors(s,cid,true).map(c=>c.id));
  const uniq=[...new Set(cells)].filter(cid=>s.board.find(c=>c.id===cid)?.present);
  for(const cid of uniq)mark(s,cid);
  note(s,`${d.name}：标记本回合击杀位置的${uniq.length}名相邻角色。`);
  return;
 }
 if(d.effect==='discardDraw'){offer(s,{kind:'discardDrawApply',source:id,ability:d},s.hand,'选择要弃置的手牌（可弃任意张）',s.hand.length,0);return;}
 if(d.effect==='yellowToTop'){
  const ys=s.discard.filter(cid=>definition(s,cid).color==='yellow');
  for(const cid of ys)remove(s.discard,cid);
  s.draw.unshift(...ys);
  note(s,`${d.name}：${ys.length}张黄色牌置于牌堆顶。`);return;
 }
 if(d.effect==='doubleNext'){s.pendingDouble={count:d.count??1,times:d.timesCount??2};note(s,`${d.name}：接下来${d.count??1}张牌生效${d.timesCount??2}次。`);return;}
 if(d.modes&&d.modes.length){offer(s,{kind:'modeChoice',source:id,ability:d},d.modes.map(m=>`action:${m}`),`${d.name}：选择效果`);return;}
 if(d.id==='elder'&&(d.version??1)>1){offer(s,{kind:'elderMode',source:id,ability:d},['action:recruit','action:banish'],'长老：选择招募或驱逐');return;}
 if(d.cost){offer(s,{kind:'payCost',source:id,ability:d},s.hand,'按弃牌顺序支付费用',d.cost);return;}
 if(d.effect==='draw'){
  drawCards(s,d.drawCount??0);
  if(d.id==='thief')s.tasks.unshift({kind:'discardPrompt',count:1});return;
 }
 if(d.effect==='drawBonus'){s.pendingDrawBonus=(s.pendingDrawBonus??0)+(d.drawCount??0);return;}
 if(d.id==='dispatcher'){offer(s,{kind:'reorderDraw'},s.draw.slice(0,d.count),'依次选择牌堆顶部的新顺序',Math.min(s.draw.length,d.count??0));return;}
 if(d.id==='artisan'){offer(s,{kind:'discardScore',ability:d},s.hand,'选择弃置1张手牌');return;}
 if(d.id==='judge'){offer(s,{kind:'judgeDraw'},s.hand,'按顺序选择要弃置的手牌，然后确认',s.hand.length,0);return;}
 const options=targetsFor(s,d,id);
 if(d.all){s.tasks.unshift({kind:'applyMany',source:id,ability:d,ids:options});return;}
 offer(s,{kind:'applyMany',source:id,ability:d},options,`${d.name}：选择${d.upto?'至多':''}${d.count??1}个目标`,d.count??1,d.upto?1:d.count??1);
}
function triggerEffect(s:RunState,t:Task):void {
 const d=t.ability!;
 if(['clockmaker','merchant','third','entrepreneur','priest','sister'].includes(d.id)){
  if(d.id==='sister')s.triggerDepth=(s.triggerDepth??0)+1;
  drawCards(s,d.drawCount??0);
  if(d.id==='sister')s.triggerDepth=(s.triggerDepth??0)-1;
  if(d.version===3&&d.id!=='clockmaker')s.tasks.unshift({kind:'discardPrompt',count:1});return;
 }
 if(d.id==='messenger'){
  const card=t.extra?.[0];if(card&&s.discard.includes(card)){remove(s.discard,card);s.hand.push(card);}return;
 }
 let options=targetsFor(s,d,t.source);
 if(d.recruitThreshold!==undefined&&(s.roundRecruits??0)<=d.recruitThreshold){note(s,`${d.name}：本回合招募不足，未发动。`);return;}
 if(d.triggerSameTarget&&t.target)options=options.filter(id=>id===t.target);
 if(d.effect==='heal'){heal(s,d.healCount??1);return;}
 if(d.id==='second')options=options.filter(id=>neighbors(s,t.target!).some(c=>c.id===id));
 if(d.id==='younger-sister'){options=options.filter(id=>id===t.target);s.tasks.unshift({kind:'applyMany',source:t.source,ability:d,ids:options});return;}
 offer(s,{kind:'applyMany',source:t.source,ability:d},options,`${d.name}：选择目标`,d.count??1);
}
function arrival(s:RunState,t:Task):void {
 const d=t.ability!,source=s.board.find(c=>c.id===t.source);
 if(!source?.present)return;
 const count=d.arrivalCount??0;
 feedback(s,'arrival',source.id);
 if(d.arrival==='threat')s.feedback![s.feedback!.length-1]!.detail=`登场风险：随机使周围至多${count}名未受保护人物变为威胁`;
 note(s,`${d.name}登场：${d.description.split('使用：')[0]}`);
 switch(d.arrival){
  case 'draw':drawCards(s,count);break;
  case 'revealSafeNeighbors':for(const c of shuffle(neighbors(s,source.id,true).filter(c=>c.present&&!c.known&&c.identity==='safe'),s).slice(0,count))inspect(s,c.id);break;
  case 'safeify':{const ts=shuffle(neighbors(s,source.id,true).filter(c=>c.present&&!c.protected),s).slice(0,count);
   for(const c of ts){c.identity='safe';}note(s,`${d.name}登场 → ${ts.length}名周围角色身份变为安全（未公开）。`);break;}
  case 'revealSafe':for(const c of shuffle(s.board.filter(c=>c.present&&!c.known&&c.identity==='safe'),s).slice(0,count))inspect(s,c.id);break;
  case 'mark':offer(s,{kind:'markMany'},neighbors(s,source.id).map(c=>c.id),'登场：选择相邻人物进行标记',count);break;
  case 'markAny':{
   // 登场类效果一切目标随机（用户 2026-11-12 定：登场效果的目标都是随机的）
   const pool=s.board.filter(c=>c.present);
   const ts=shuffle(pool,s).slice(0,count);
   for(const c of ts)mark(s,c.id);
   note(s,`${d.name}登场 → 随机标记${ts.length}名角色。`);break;}

  case 'threat':{
   const targets=shuffle(neighbors(s,source.id,true).filter(c=>!c.protected),s).slice(0,count);
   for(const c of targets){c.identity='threat';if(c.known)c.known='threat';}
   note(s,`${d.name}登场 → 随机使${targets.length}名周围角色变为威胁（未公开身份保持隐藏）。`);break;
  }
  case 'expel':offer(s,{kind:'purgeApply'},[...s.hand,...s.draw],'登场：可以驱逐手牌或牌库中的牌',count,0);break;
  case 'exchange':{
   const n=Math.min(count,s.hand.length,s.draw.length);
   if(n)offer(s,{kind:'exchangeDrawPrompt',count:n},s.hand,'登场：依次选择要交换的手牌',n);break;
  }
 }
}
function continuous(s:RunState,t:Task):void {
 const active=s.board.some(c=>c.id===t.source&&c.present)||s.field.includes(t.source!);
 if(!active)return;
 const d=t.ability!,count=d.count??1;
 feedback(s,'risk',t.source!);s.feedback![s.feedback!.length-1]!.detail=d.description.split('遗言')[0];
 switch(d.id){
  // A1: exclude only this inspection event's newly revealed target.
  // Keep the full permutation so existing seeded A1 diagnostics remain comparable.
  case 'old-patrol':for(const c of shuffle(s.board.filter(c=>c.present&&c.known&&!c.protected),s).filter(c=>c.id!==t.target).slice(0,count))banish(s,c.id);break;
  case 'old-noble':for(const id of shuffle(s.hand,s).slice(0,count)){note(s,`${d.name} → 随机弃置 ${cardName(s,id)}`);discardPlayed(s,id);}break;
  case 'old-charlatan':for(const c of shuffle(s.board.filter(c=>c.present&&c.id!==t.source),s).slice(0,count)){c.resistance=(c.resistance??0)+1;note(s,`${d.name} → ${personById[c.personId]!.name}获得抵抗1`);}break;
  case 'old-gentleman':{
   const targets=shuffle(s.board.filter(c=>c.present&&!c.protected),s).slice(0,count);
   const identities=shuffle(targets.map(c=>c.identity!),s);
   targets.forEach((c,i)=>{c.identity=identities[i]!;c.known=null;});note(s,`${d.name} → 随机隐藏并重分配${targets.length}名未受保护角色的身份。`);break;
  }
 }
}
function runTasks(s:RunState):void {
 while(s.tasks.length){
  if(failIfNeeded(s)){finish(s);s.tasks=[];return;}
  const t=s.tasks.shift()!,ids=t.ids??[],d=t.ability;
  if(t.kind==='arrival'&&s.presentation&&!t.presented){s.phase={kind:'opening',step:'arrival',task:t};return;}
  s.effectSource=t.sourceName??(d?d.name+(t.kind==='arrival'?'登场':''):undefined);

  switch(t.kind){
   case 'applyMany':applyMany(s,t);break;
   case 'discardDrawApply':{
    for(const id of ids)discardPlayed(s,id);
    let n=ids.length;
    if(ids.length&&s.hand.length===0)n+=(d!.extraAllDraw??0);
    drawCards(s,n);break;
   }
   case 'beginAbility':beginAbility(s,t.source!,d!);break;
   case 'arrival':arrival(s,t);break;
   case 'continuous':continuous(s,t);break;
   case 'trigger':
    if(['priest','sister','oracle','clockmaker'].includes(d!.id))triggerEffect(s,t);
    else offer(s,{...t,kind:'triggerAccept'},['action:yes','action:no'],`${d!.name}：是否发动效果？`);
    break;
   case 'triggerAccept':if(ids[0]==='action:yes')triggerEffect(s,t);break;
   case 'repeatPrompt':if(targetsFor(s,d!,t.source).length)offer(s,{...t,kind:'repeatAccept'},['action:yes','action:no'],`${d!.name}：是否再次发动？`);break;
   case 'repeatAccept':if(ids[0]==='action:yes')beginAbility(s,t.source!,d!);break;
   case 'modeChoice':{
    const chosen=(ids[0]??'').replace('action:','') as CardDefinition['effect'];
    const ability={...d!,effect:chosen};
    const options=targetsFor(s,ability,t.source);
    if(ability.all){s.tasks.unshift({kind:'applyMany',source:t.source,ability,ids:options});break;}
    offer(s,{kind:'applyMany',source:t.source,ability},options,`${d!.name}：选择目标`,ability.count??1,ability.upto?1:ability.count??1);break;
   }
   case 'elderMode':{
    const ability={...d!,effect:ids[0]==='action:banish'?'banish' as const:'recruit' as const};
    offer(s,{kind:'applyMany',source:t.source,ability},targetsFor(s,ability,t.source),'长老：选择目标');break;
   }
   case 'payCost':
    if(ids.length!==(d!.cost??0)||ids.some(id=>!s.hand.includes(id))){note(s,'费用不足，未发动。');break;}
    for(const id of ids)discardPlayed(s,id);
    offer(s,{kind:'applyMany',source:t.source,ability:d},targetsFor(s,d!,t.source),'选择保护目标',d!.count??1,1);break;
   case 'randomKill':{const options=canKill(s);if(options.length)kill(s,options[Math.floor(random(s)*options.length)]!);break;}
   case 'stopPlaying':s.playBlockedRound=s.round;note(s,'遗言：本时段不能再打出手牌。');break;
   case 'killMany':for(const id of ids){if(failIfNeeded(s))break;kill(s,id);}break;
   case 'neighbors':offer(s,{kind:'markMany'},neighbors(s,t.target!).map(c=>c.id),`选择${t.count}名相邻人物进行标记`,t.count);break;
   case 'markMany':for(const id of ids)mark(s,id);break;
   case 'pairSecond':{
    const adj=neighbors(s,t.target!).map(c=>c.id);
    if(!adj.length){mark(s,t.target!);note(s,'没有相邻人物可选，只标记这一名。');break;}
    offer(s,{kind:'pairMark',target:t.target},adj,'可选：再标记一名与第一名相邻的人物（也可以直接确认）',1,0);break;}
   case 'pairMark':for(const id of [t.target!,...ids])mark(s,id);break;
   case 'swapSecond':{
    const targets=d!.swapAdjacent?neighbors(s,t.target!):s.board.filter(c=>c.present&&c.id!==t.target);
    offer(s,{kind:'swapApply',target:t.target,ability:d},targets.filter(c=>!c.protected).map(c=>c.id),'选择交换身份的第二名角色');break;
   }
   case 'swapApply':{
    const a=s.board.find(c=>c.id===t.target),b=s.board.find(c=>c.id===ids[0]);
    if(!a?.present||!b?.present||a.protected||b.protected)break;
    [a.identity,b.identity]=[b.identity,a.identity];if(a.known)a.known=a.identity;if(b.known)b.known=b.identity;
    offer(s,{kind:'killMany'},[a.id,b.id],'击杀交换身份的其中1名角色');break;
   }
   case 'discardPrompt':offer(s,{kind:'discardSelected'},s.hand,'选择手牌，按选择顺序弃置',t.count??1);break;
   case 'discardSelected':for(const id of ids)discardPlayed(s,id);break;
   case 'discardScore':for(const id of ids)discardPlayed(s,id);if(ids.length)award(s,d!.scoreBonus??0,d!.name);break;
   case 'judgeDraw':for(const id of ids)discardPlayed(s,id);drawCards(s,ids.length);break;
   case 'reorderDraw':{
    const valid=ids.filter(id=>s.draw.includes(id));s.draw=[...valid,...s.draw.filter(id=>!valid.includes(id))];break;
   }
   case 'expelHandPrompt':offer(s,{kind:'purgeApply'},s.hand.filter(id=>id!==t.source),'选择驱逐1张其他手牌');break;
   case 'purgeApply':for(const id of ids)banish(s,id);break;
   case 'makeThreat':for(const id of ids){const c=s.board.find(c=>c.id===id);if(c?.present&&!c.protected){c.identity='threat';if(c.known)c.known='threat';}}break;
   case 'exchangeDrawPrompt':offer(s,{kind:'exchangeApply',extra:ids},s.draw,'依次选择牌库中的牌，与刚才的手牌一一交换',t.count);break;
   case 'exchangeApply':ids.forEach((id,i)=>{const h=t.extra?.[i],hi=h?s.hand.indexOf(h):-1,di=s.draw.indexOf(id);if(hi>=0&&di>=0){s.hand[hi]=id;s.draw[di]=h!;}});break;
   case 'endPeriod':emit(s,{kind:'roundEnd'});s.tasks.push({kind:t.intent==='night'?'protectAtEnd':'prepareDiscard',intent:t.intent});break;
   case 'protectAtEnd':
    for(const c of s.board)if(c.present&&c.protected){
     const safe=c.identity==='safe',amount=safe?rules.score.protectSafe:rules.score.protectThreat;
     c.known=c.identity;s.score+=amount;s.nightProtection=(s.nightProtection??0)+amount;
     note(s,safe?`保护安全：+${amount}分，人物离场。`:`保护威胁：${amount}分，目标留在原地并参与本夜生还清算。`);
     if(safe){leave(s,c,'保护');s.nightProtects=(s.nightProtects??0)+1;}else c.protected=false;
     if(failIfNeeded(s))break;
    }
    s.tasks.push({kind:'prepareDiscard',intent:'night'});break;
   case 'prepareDiscard':
    if(s.hand.length||(t.intent==='night'&&s.field.length))s.phase={kind:'discard',intent:t.intent!,chosen:[]};
    else completeDiscard(s,t.intent!);break;
  }
  for(const queued of s.tasks)if(!queued.ability&&!queued.sourceName)queued.sourceName=s.effectSource;
  if(s.phase.kind==='choice'||s.phase.kind==='discard'||s.phase.kind==='opening')return;
 }
 finish(s);if(!failIfNeeded(s)&&s.phase.kind!=='result'&&s.phase.kind!=='complete')s.phase={kind:'playing'};
}
function resolveTarget(s:RunState,id:string,target:string):void {
 s.tasks.unshift({kind:'applyMany',source:id,ability:{...definition(s,id)},ids:[target]});runTasks(s);
}
function consume(s:RunState,id:string,d:CardDefinition):void {
 if(s.field.includes(id)){if(d.id!=='boss'){s.usedField[id]=s.round;s.fieldUses??={};s.fieldUses[id]=(s.fieldUses[id]??0)+1;}}
 else{remove(s.hand,id);s.resolving=id;s.lastPlayedColor=d.color;}
}
function hasImmediateAbility(d:CardDefinition):boolean {
 return ['draw','drawBonus','schedule','discardDraw','yellowToTop','doubleNext','heal','refillDraw'].includes(d.effect)||!!d.all||!!d.cost||(d.count??1)>1||(d.id==='elder'&&(d.version??1)>1)||!!(d.modes&&d.modes.length);
}
export function startNight(s:RunState):void {
 const diff=rules.meta.difficulties[(s.meta?.difficulty as 'n0')??'n0']??rules.meta.difficulties.n0;
 const hasT=(id:string)=>s.meta?.talents.includes(id)===true;
 const baseConfig=rules.nights[s.night]!;
 const config={...baseConfig,
  threatMin:Math.max(1,baseConfig.threatMin+diff.threatDelta),
  threatMax:Math.max(1,baseConfig.threatMax+diff.threatDelta),
  rounds:Math.max(4,baseConfig.rounds+diff.roundsDelta)};
 const selection=selectNight(s,snapshotCandidates(s,activePeople),config);commitNightSelection(s,selection);
 s.totalThreats=(s.totalThreats??0)+selection.threatTarget;
 s.diagnostics??=[];
 const candidates=selection.snapshot.candidates;
 s.diagnostics.push({night:s.night+1,populationTarget:selection.populationTarget,threatTarget:selection.threatTarget,
  candidates:candidates.length,locked:heldTemplates(s).size,dead:activePeople.filter(p=>s.history[p.id]!.dead).length,
  averageWeight:candidates.length?candidates.reduce((sum,p)=>sum+p.weight,0)/candidates.length:0,
  selected:structuredClone(selection.characters)});
 s.debugLog??=[];s.debugLog.push(...selection.debug);
 const layout=rectangularLayout(config.columns,config.rows,selection.characters.length,s);
 const chosen=shuffle(selection.characters,s);let i=0;
 s.board=layout.map(c=>{const p=c.occupied?chosen[i++]:undefined;return {
  id:c.id,x:c.x,y:c.y,personId:p?.personId??'',identity:p?.identity??null,stage:p?.stage??1,
  known:null,present:!!p,marked:false,protected:false,resistance:0,leaveReason:null,
 };});
 s.effectSource=undefined;
 s.maxRounds=config.rounds;s.round=1;s.score=0;s.misKills=0;s.kills=0;s.lastResult=null;s.playsThisRound=0;s.roundKillCells=[];
 s.nightKills=0;s.nightBanishes=0;s.nightRecruits=0;s.nightProtects=0;
 s.phase={kind:'playing'};s.usedField={};s.guardRound={};s.triggerCounts={};s.drawEvents=0;
 s.lastPlayedColor=undefined;s.playBlockedRound=undefined;s.nightProtection=0;
 s.relicWhistleUsed=false;s.relicWatchUsed=false;s.relicCharmUsed=false;
 const nm=s.nightMods??{};
 if(nm.startHealthLoss)for(let i=0;i<nm.startHealthLoss;i++){if(s.health>1)damage(s);}
 s.nightKillDraw=nm.killDraw??0;
 s.clueMode=nm.crossClue?'cross':rules.clueMode;
 const extraMark=(nm.extraMark??0)+(s.relics?.includes('oldMap')?2:0);
 if(extraMark){const cand=s.board.filter(c=>c.present&&!c.marked);for(const c of shuffle(cand,s).slice(0,extraMark))c.marked=true;}
 const skipFirst=nm.skipFirstDraw===true;
 s.nightMods=undefined;
 drawCards(s,skipFirst?0:roundDraw(s));
 const clueCount=Math.min(Math.max(1,(rules.initialCluesByNight?.[s.night]??rules.initialClues)+diff.clueDelta+(hasT('eye')?rules.meta.talents.eye.extraClue:0)),8);
 if(clueCount>0){
  // 初始能力：随机公开 clueCount 个角色的数字，且两两不相邻（八邻）。
  // 同奇偶类 (x%2,y%2) 的格子天然互不相邻，因此先按随机奇偶类挑，再退化到贪心。
  const slots=s.board.filter(c=>c.present);
  const classes:Cell[][]=[[],[],[],[]];
  for(const c of slots)classes[(c.x%2)*2+(c.y%2)]!.push(c);
  const order=[0,1,2,3].sort(()=>random(s)-0.5);
  const picked:Cell[]=[];
  const far=(a:Cell)=>!picked.some(b=>Math.abs(a.x-b.x)<=1&&Math.abs(a.y-b.y)<=1);
  for(const k of order){
   for(const c of shuffle(classes[k]!,s)){
    if(picked.length>=clueCount)break;
    if(rules.initialCluesNonAdjacent&&!far(c))continue;
    picked.push(c);
   }
   if(picked.length>=clueCount)break;
  }
  if(picked.length<clueCount){
   for(const c of shuffle(slots,s)){
    if(picked.length>=clueCount)break;
    if(picked.includes(c))continue;
    if(rules.initialCluesNonAdjacent&&!far(c))continue;
    picked.push(c);
   }
  }
  for(const c of picked)c.marked=true;
 }
 for(const c of s.board)if(c.present){const d=stageAbility(defFor(personById[c.personId]!.cardId)!,c.stage??1);if(d.arrival)s.tasks.push({kind:'arrival',source:c.id,ability:{...d}});}
 note(s,`第${s.night+1}夜开始。威胁范围${config.threatMin}–${config.threatMax}人。`);
 if(s.presentation)s.phase={kind:'opening',step:'establish'};else runTasks(s);
}
export function newRun(seed=Date.now()>>>0,enabledExpansions:string[]=['base'],presentation=false,deckOverride?:string[],metaSnapshot?:{talents:string[];difficulty:string}):RunState {
  if(enabledExpansions.some(id=>!expansions.some(e=>e.id===id&&e.available)))throw new Error('所选扩展尚未接入。');
  const selected=[...new Set(['base',...enabledExpansions])];
  const m=metaSnapshot??{talents:[],difficulty:'n0'};
  const diff=rules.meta.difficulties[m.difficulty as 'n0']??rules.meta.difficulties.n0;
  const hasT=(id:string)=>m.talents.includes(id);
  const hp=diff.health+(hasT('veteran')?rules.meta.talents.veteran.healthBonus:0);
  const s:RunState={presentation,feedback:[],debugLog:[],schemaVersion:2,dataVersion:catalogSource.version,catalogHash:catalogSource.sha256,expansions:selected,seed:seed>>>0,rng:seed>>>0,nextId:1,night:0,round:1,health:hp,maxHealth:hp,maxRounds:rules.initial.maxRounds,deckLimit:rules.initial.deckLimit,totalScore:0,score:0,misKills:0,kills:0,draw:[],hand:[],discard:[],field:[],cards:{},history:{},board:[],phase:{kind:'playing'},clueMode:rules.clueMode,log:[],results:[],lastResult:null,commands:[],tasks:[],resolving:null,usedField:{},guardRound:{},blocks:0,meta:{talents:m.talents,difficulty:m.difficulty},relics:[]};
  for(const p of [...people,...playablePeople])s.history[p.id]={dead:false,exits:0,missed:0,tags:[],stage:1};
  const deck=(deckOverride??startingDeck).slice();
  if(hasT('spareAmmo'))for(let i=0;i<rules.meta.talents.spareAmmo.extraKillCards;i++)deck.push('verdict');
  s.draw=shuffle(deck.map(id=>addCard(s,id)),s);startNight(s);return s;
}
/** D21：夜末 = 结算伤害与分数（无门槛），死亡在结算后判定。 */
function settle(s:RunState):void {
  const lines:ScoreLine[]=[];
  lines.push({label:'本夜行动得分',amount:s.score-(s.nightProtection??0)});
  lines.push({label:'保护结算',amount:s.nightProtection??0});
  if(failIfNeeded(s))return;
  const remaining=s.board.filter(c=>c.present&&c.identity==='threat').length;
  const leakCap=s.meta?.talents.includes('nightPatrol')?rules.meta.talents.nightPatrol.leakCap:Infinity;
  const leaked=Math.min(leakDamage(remaining),leakCap);
  if(leaked>0){
    for(let i=0;i<leaked;i++){if(s.health<=0)break;damage(s);}
    lines.push({label:`漏 Threat ${remaining} 人：受到 ${leaked} 点伤害`,amount:0});
    note(s,`夜末清点：仍有${remaining}名威胁在场，受到${leaked}点伤害。`);
  }
  if(remaining===0&&s.health>0){
    const healed=heal(s,rules.clearHeal);
    if(healed>0){lines.push({label:`全清：回复 ${healed} 点生命`,amount:0});note(s,`本夜清场，回复${healed}点生命。`);}
  }
  const actionScore=lines[0]!.amount+(s.nightProtection??0);
  const timeCap=Math.max(0,actionScore)*rules.score.remainingRoundMaxShare;
  const timeScore=Math.min((s.maxRounds-s.round)*rules.score.remainingRound,Math.floor(timeCap));
  lines.push({label:'活动威胁生还',amount:remaining===0?0:remaining*rules.score.survivingThreat},
    {label:'剩余钟声',amount:timeScore},
    {label:'剩余生命',amount:Math.max(0,s.health)*rules.score.remainingHealth});
  s.score=lines.reduce((a,l)=>a+l.amount,0);s.totalScore+=s.score;
  const dead=failIfNeeded(s)||s.health<=0;
  s.lastResult={night:s.night+1,score:s.score,target:null,passed:!dead,lines,expelled:[]};
  if(!dead){
   const handled=(s.nightKills??0)+(s.nightBanishes??0)+(s.nightRecruits??0)+(s.nightProtects??0);
    s.totalHandled=(s.totalHandled??0)+handled;
    if(remaining===0)s.allClearNights=(s.allClearNights??0)+1;
   const informant=s.meta?.talents.includes('informant')?rules.meta.talents.informant.dayGoldBonus:0;
   s.lastResult.gold=rules.day.goldBase+informant+rules.day.goldPerHandle*handled;
  }
  s.results.push(s.lastResult);
  for(const c of s.board)if(c.present)leave(s,c,'自然离场');
  for(const c of Object.values(s.cards))c.resistance=0;
  s.finalEnding=dead?(s.night>=2?'ending_betrayed':'ending_lost'):undefined;s.phase=dead?{kind:'failed',reason:'生命耗尽'}:{kind:'result'};
  note(s,dead?'生命耗尽，夜巡失败。':`本夜结算：${s.score}分，存活。`);
}
function completeDiscard(s:RunState,intent:'round'|'night'):void {
 if(intent==='night'||s.round>=s.maxRounds){settle(s);return;}
 if(s.relics?.includes('hourglass')&&s.hand.length>0&&s.hand.length>1){const keep=s.hand[Math.floor(random(s)*s.hand.length)]!;for(const hid of [...s.hand])if(hid!==keep)s.discard.push(hid);s.hand=[keep];note(s,'沙漏：钟末保留 1 张手牌。');}
 s.round++;s.drawEvents=0;s.lastPlayedColor=undefined;s.playsThisRound=0;s.phase={kind:'playing'};drawCards(s,roundDraw(s));runTasks(s);note(s,`钟声响起，第${s.round}/${s.maxRounds}回合。`);
}
// 出牌撤销：打出牌那一刻保存快照；在还没选完目标前可以整体回滚（取消打出）。
let undoSnapshot: RunState | null = null;

function weightedPickTemplate(s:RunState,weights:Record<string,number>,used:Set<string>):string|null {
 const ids=Object.keys(weights).filter(id=>!used.has(id));
 if(!ids.length)return null;
 let total=0;for(const id of ids)total+=weights[id]!;
 let r=random(s)*total;
 for(const id of ids){r-=weights[id]!;if(r<=0){used.add(id);return id;}}
 used.add(ids[ids.length-1]!);return ids[ids.length-1]!;
}
/** 招募处名单：流派保底 + 随机槽；阶段上限随建筑等级 */
function generateRecruitSlots(s:RunState,level:1|2|3):string[] {
 const cap=rules.day.recruit.stageCaps[level-1]??1;
 const count=rules.day.recruit.slots[level-1]??3;
 const pool=r6Templates.map(t=>t.id);
 const vec=archetypeVector(s.cards,(t)=>r6RarityOf[t]??'common');
 const tops=topArchetypes(vec);
 const weights:Record<string,number>={};
 for(const id of pool){
  const tag=templateTags[id];let w=1;
  if(tag){for(const k of tops.slice(0,2))if(tag[k]>0)w+=rules.day.recruit.archetypeBias;}
  weights[id]=w;
 }
 const slots:string[]=[];const used=new Set<string>();let guard=0;
 while(slots.length<count&&guard++<count*20){
  const id=weightedPickTemplate(s,weights,used);if(!id)break;
  const person=playablePeople.find(pp=>pp.cardId===id&&!s.history[pp.id]?.dead);
  if(!person)continue;
  const stage=1+Math.floor(random(s)*cap);
  slots.push(`${person.id}:${stage}`);
 }
 return slots;
}
export function dispatch(state:RunState,command:Command):{state:RunState;error?:string}{
 const s=structuredClone(state);s.feedback=[];s.effectSource=undefined;
 try{
  const phase=s.phase;
  switch(command.type){
   case 'advanceOpening':
    if(phase.kind!=='opening')throw new Error('当前不在开场演出。');
    if(phase.task)s.tasks.unshift({...phase.task,presented:true});
    s.phase={kind:'playing'};runTasks(s);break;
   case 'play':{
    if(phase.kind!=='playing'||!s.hand.includes(command.cardId))throw new Error('当前不能打出这张牌。');
    undoSnapshot=structuredClone(state);
    if(s.playBlockedRound===s.round)throw new Error('本时段受到遗言影响，不能再打出手牌。');
    const id=command.cardId,d=definition(s,id);
    s.playsThisRound=(s.playsThisRound??0)+1;
    if(d.timing==='field'||d.timing==='continuous'){remove(s.hand,id);s.field.push(id);s.lastPlayedColor=d.color;note(s,`${d.name}进入站场区。`);break;}
    if(!['draw','drawBonus','schedule','discardDraw','yellowToTop','doubleNext','heal','refillDraw'].includes(d.effect)&&!targetsFor(s,d,id).length)throw new Error('没有合法目标。');
    if(d.id==='artisan'&&s.hand.length<2)throw new Error('没有可弃置的其他手牌。');
    if(hasImmediateAbility(d)){consume(s,id,d);beginAbility(s,id,d);if(s.phase.kind!=='choice')runTasks(s);}
    else s.phase={kind:'target',cardId:id};break;
   }
   case 'activate':{
    if(phase.kind!=='playing'||!s.field.includes(command.cardId))throw new Error('当前不能发动站场能力。');
    undoSnapshot=structuredClone(state);
    const id=command.cardId,d=definition(s,id);
    if(!d.active)throw new Error('这张牌自动触发，无需手动发动。');
    const usesPerClock=d.fieldUsesPerClock??1;
    if(d.id!=='boss'&&(s.fieldUses?.[id]??0)>=usesPerClock)throw new Error('本时段已发动。');
    if(d.cost&&s.hand.length<d.cost)throw new Error('手牌不足以支付弃牌费用。');
    if(!targetsFor(s,d,id).length)throw new Error('没有合法目标。');
    if(hasImmediateAbility(d)){consume(s,id,d);beginAbility(s,id,d);if(s.phase.kind!=='choice')runTasks(s);}
    else s.phase={kind:'target',cardId:id};break;
   }
   case 'target':{
    if(phase.kind==='target')undoSnapshot=null;
    if(phase.kind==='choice'){
     if(!phase.options.includes(command.targetId))throw new Error('请选择高亮目标。');
     const i=phase.selected.indexOf(command.targetId);if(i>=0)phase.selected.splice(i,1);else phase.selected.push(command.targetId);
     if(phase.selected.length===phase.max){s.tasks.unshift({...phase.task,ids:[...phase.selected]});s.phase={kind:'playing'};runTasks(s);}break;
    }
    if(phase.kind!=='target'||!legalTargets(s,phase.cardId).includes(command.targetId))throw new Error('目标不合法。');
    const id=phase.cardId;s.phase={kind:'playing'};
    consume(s,id,definition(s,id));
    resolveTarget(s,id,command.targetId);break;
   }
   case 'confirmChoice':
    if(phase.kind!=='choice'||phase.selected.length<phase.min)throw new Error('尚未选足目标。');
    s.tasks.unshift({...phase.task,ids:[...phase.selected]});s.phase={kind:'playing'};runTasks(s);break;
   case 'cancel':{
    if(phase.kind==='target'){s.phase={kind:'playing'};undoSnapshot=null;break;}
    // 多选/选择阶段：只要还没选任何东西，就把整张牌退回手牌
    if(phase.kind==='choice'&&undoSnapshot){
     const back=structuredClone(undoSnapshot);back.feedback=[];undoSnapshot=null;return {state:back};
    }
    throw new Error('已开始结算，不能撤销。');
   }
   case 'endRound':case 'endNight':{
    if(phase.kind!=='playing')throw new Error('请先完成当前选择。');
    const intent=command.type==='endNight'||s.round>=s.maxRounds?'night':'round';
    s.tasks.push({kind:'endPeriod',intent});runTasks(s);break;
   }
   case 'discard':{
    if(phase.kind!=='discard'||(!s.hand.includes(command.cardId)&&!(phase.intent==='night'&&s.field.includes(command.cardId))))throw new Error('只能选择待弃置的手牌或夜末站场牌。');
    discardPlayed(s,command.cardId);phase.chosen.push(command.cardId);
    if(!s.hand.length&&(phase.intent!=='night'||!s.field.length))completeDiscard(s,phase.intent);break;
   }
   case 'expelDeck':{
    if(phase.kind!=='maintenance')throw new Error('当前不在维护阶段。');
    const id=command.cardId;
    const inDeck=s.hand.includes(id)||s.draw.includes(id)||s.discard.includes(id);
    if(!inDeck)throw new Error('只能驱逐牌库（手牌/抽牌堆/弃牌堆）里的牌。');
    const d=definition(s,id);
    const deckSize=s.hand.length+s.draw.length+s.discard.length;
    if(deckSize-1<rules.deckMinSize)throw new Error(`牌组不能少于 ${rules.deckMinSize} 张。`);
    banish(s,id);phase.chosen.push(id);if(s.lastResult)s.lastResult.expelled=[...phase.chosen];
    note(s,`维护：驱逐牌库中的${d.name}。`);
    break;
   }
   case 'endMaintenance':{
    if(phase.kind!=='maintenance')throw new Error('当前不在维护阶段。');
    s.phase={kind:'regionSelect',options:[...rules.day.regions]};
    note(s,'选择今晚巡防的地区（决定白天事件池）。');break;
   }
   case 'pickRegion':{
    if(phase.kind!=='regionSelect'||!rules.day.regions.includes(command.region))throw new Error('无效的地区。');
    const gold=s.lastResult?.gold??rules.day.goldBase;
    s.day={gold,actionPoints:rules.day.actionPoints,eventsTaken:[],relics:s.relics?.slice()??[],buildingsUsed:s.day?.buildingsUsed??{},recruitLevel:s.day?.recruitLevel??1,recruitSlots:s.day?.recruitSlots??generateRecruitSlots(s,1),region:command.region};
    note(s,`白天开始：巡逻 ${command.region}，持有 ${gold} 金币。`);
    s.phase={kind:'day'};break;
   }
   case 'devJumpDay':{
    if(phase.kind==='day'||phase.kind==='failed'||phase.kind==='complete')throw new Error('无法跳转。');
    let gold=s.lastResult?.gold;
    if(gold===undefined){
     if(phase.kind!=='result')settle(s);
     gold=s.lastResult?.gold??rules.day.goldBase;
    }
    s.day={gold,actionPoints:rules.day.actionPoints,eventsTaken:[],relics:s.relics?.slice()??[],buildingsUsed:s.day?.buildingsUsed??{},recruitLevel:s.day?.recruitLevel??1,recruitSlots:s.day?.recruitSlots??generateRecruitSlots(s,1),region:'北区'};
    s.phase={kind:'day'};
    note(s,`【开发者】直接跳到白天：巡逻 北区，持有 ${gold} 金币。`);break;
   }
   case 'devGold':{
    if(phase.kind!=='day'||!s.day)throw new Error('当前不在白天阶段。');
    s.day.gold+=100;note(s,'【开发者】金币 +100。');break;
   }
   case 'buyRelic':{
    if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
    const price=Math.round((rules.day.relicPrices[command.relicId as keyof typeof rules.day.relicPrices]??0)*(s.day!.sales?.market?0.8:1));
    if(price===undefined)throw new Error('没有这件证物。');
    const shopCost=(s.day!.eventsTaken.includes('marketDay')?Math.floor(price*0.8):price);
    if(s.day!.gold<shopCost)throw new Error(`金币不足（需要 ${shopCost}）。`);
    if(s.day!.relics.includes(command.relicId))throw new Error('同名证物最多持有 1 件。');
    s.day!.gold-=shopCost;s.day!.relics.push(command.relicId);(s.relics??=[]).push(command.relicId);
    if(command.relicId==='lifeTalisman'){s.maxHealth+=1;s.health=Math.min(s.health+1,s.maxHealth);note(s,'命符：生命上限 +1 并回复 1 点生命。');}
    if(command.relicId==='mayorWrit')s.day!.actionPoints+=1;
    note(s,`商店：购得证物（${command.relicId}），花费 ${shopCost} 金币。`);break;
   }
   case 'recruitDirected':{
    if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
    const cost=Math.round(rules.day.recruit.slotPrice*(s.day!.sales?.recruit?0.8:1));
    if(s.day!.gold<cost)throw new Error(`金币不足（需要 ${cost}）。`);
    const slots=s.day!.recruitSlots??[];const entry=slots[command.slotIndex];if(!entry)throw new Error('该招募槽位没有角色。');const tid=entry.split(':')[0]!;const stage=Number(entry.split(':')[1]??1)||1;const p=playablePeople.find(p=>p.id===tid);
    if(!p)throw new Error('没有这位人物。');
    const h=s.history[p.id];if(h?.dead)throw new Error('该人物已死亡，本局无法招募。');
    s.day!.gold-=cost;s.day!.buildingsUsed.recruit=(s.day!.buildingsUsed.recruit??0)+1;
    const version=(Math.min(Math.max(stage,1),3)) as 1|2|3;
    const gainedId=addCard(s,p.cardId,p.id,version);
    s.discard.push(gainedId);
     (s.day!.recruitSlots??=[])[command.slotIndex]='';
    note(s,`招募处：招募${p.name}（阶段${version}），加入弃牌堆顶。`);break;
    }
    case 'refreshRecruit':{
     if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
     const cost=rules.day.recruit.refreshCost;
     if(s.day!.gold<cost)throw new Error(`金币不足（需要 ${cost}）。`);
     s.day!.gold-=cost;
     s.day!.recruitSlots=generateRecruitSlots(s,s.day!.recruitLevel??1);
     note(s,`招募处：刷新了招募名单（${s.day!.recruitSlots.join('、')}）。`);break;
    }
    case 'upgradeRecruit':{
     if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
     const level=s.day!.recruitLevel??1;
     if(level>=3)throw new Error('招募处已满级。');
     const cost=rules.day.recruit.upgradeCosts[level-1]!;
     if(s.day!.gold<cost)throw new Error(`金币不足（需要 ${cost}）。`);
     s.day!.gold-=cost;
     s.day!.recruitLevel=(level+1) as 1|2|3;
     s.day!.recruitSlots=generateRecruitSlots(s,s.day!.recruitLevel);
     note(s,`招募处：升到 L${level+1}，槽位 ${rules.day.recruit.slots[level]} 个。`);break;
    }
   case 'archiveUpgrade':{
    if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
    const base=s.meta?.talents.includes('archiveDeal')?rules.meta.talents.archiveDeal.archiveCost:rules.day.buildings.archive.cost;const cost=Math.round(base*(s.day!.sales?.archive?0.8:1));
    if(s.day!.gold<cost)throw new Error(`金币不足（需要 ${cost}）。`);
    const card=s.cards[command.cardId];
    if(!card||!(s.hand.includes(command.cardId)||s.draw.includes(command.cardId)||s.discard.includes(command.cardId)||s.field.includes(command.cardId)))throw new Error('目标必须是牌库中的牌。');
    const h=card.personId?s.history[card.personId]:undefined;
    if(!h||h.dead)throw new Error('该模板无法升级。');
    if(nextAppearanceStage(h)>=lifecycleRules.stageCap)throw new Error('该模板已到最高回归阶段。');
    s.day!.gold-=cost;s.day!.buildingsUsed.archive=(s.day!.buildingsUsed.archive??0)+1;
    const pid=card.personId!;
    upgradeByDeckExpel(s,pid);
    note(s,`档案馆：${personById[pid]!.name} 升阶（现在 ${s.history[pid]!.stage} 阶）。`);break;
   }
   case 'healBuilding':{
    if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
    const cost=rules.day.buildings.heal.cost;
    if(s.day!.gold<cost)throw new Error(`金币不足（需要 ${cost}）。`);
    s.day!.gold-=cost;s.day!.buildingsUsed.heal=(s.day!.buildingsUsed.heal??0)+1;
    const healed=heal(s,rules.day.buildings.heal.healAmount+(s.meta?.talents.includes('bandage')?rules.meta.talents.bandage.healBonus:0));
    note(s,`医务室：回复 ${healed} 点生命。`);break;
   }
   case 'useEvent':{
    if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
    const ev=rules.day.events[command.eventId as keyof typeof rules.day.events];
    if(!ev)throw new Error('没有这件事件。');
    if(s.day!.eventsTaken.length>=rules.day.eventsMaxTaken)throw new Error('白天事件最多触发 2 件。');
    if(s.day!.actionPoints<ev.cost)throw new Error('行动点不足。');
    s.day!.actionPoints-=ev.cost;s.day!.eventsTaken.push(command.eventId);
    s.nightMods??={};
    if(command.eventId==='westInformant')s.nightMods.extraMark=(s.nightMods.extraMark??0)+1;
    if(command.eventId==='watcherMeet')s.nightMods.extraMark=(s.nightMods.extraMark??0)+2;
    if(command.eventId==='northHunters')s.nightMods.killDraw=(s.nightMods.killDraw??0)+1;
    if(command.eventId==='militiaDrill')s.nightMods.killRecover=true;
    if(command.eventId==='eastMarket')(s.day!.sales??={}).market=true;
    if(command.eventId==='southFriend')(s.day!.sales??={}).recruit=true;
    if(command.eventId==='archiveOpen')(s.day!.sales??={}).archive=true;
    if(command.eventId==='bonfire')heal(s,2);
    if(command.eventId==='luckyCharm')s.day!.gold+=10;
    if(command.eventId==='centralNews'){const ids=Object.keys(rules.day.relicPrices).filter(id=>!(s.day!.relics.includes(id)));const rid=ids[Math.floor(s.rng*ids.length)%ids.length];if(rid){s.day!.relics.push(rid);(s.relics??=[]).push(rid);}s.rng=(s.rng*1664525+1013904223)>>>0;}
    note(s,`事件：${ev.label}。`);break;
   }
   case 'endDay':{
    if(phase.kind!=='day')throw new Error('当前不在白天阶段。');
    s.day=undefined;s.night++;startNight(s);break;
   }
   case 'retire':throw new Error('本版本已取消牌组上限。');/* @deprecated 死命令占位 */
   case 'continue':
    if(phase.kind!=='result'||!s.lastResult)throw new Error('当前没有结算。');
    if(!s.lastResult.passed)s.phase={kind:'failed',reason:'生命耗尽'};
    else if(s.night===rules.nights.length-1){const boost=s.meta?.talents.includes('prestige')?rules.meta.talents.prestige.ratingBoost:0;s.finalRating=ratingFor(s.night+1,(s.allClearNights??0)>=rules.nights.length,boost);s.finalEnding=(s.allClearNights??0)>=rules.nights.length?'ending_clear':'ending_survive';s.phase={kind:'complete'};}
    else s.phase={kind:'maintenance',chosen:[]};break;
   case 'grow':throw new Error('每夜增益尚未设置。');/* @deprecated 死命令占位 */
  }
  failIfNeeded(s);assertInvariants(s);s.commands.push(structuredClone(command));return{state:s};
 }catch(e){return{state,error:e instanceof Error?e.message:'操作失败'};}
}
/** 这张牌现在能不能打；不能就给出人话原因（UI 用来把牌变灰并解释）。 */
export function playIssue(state:RunState,cardId:string):string|null{
 if(!state.hand.includes(cardId))return '不在手牌';
 if(state.phase.kind!=='playing')return '当前不能出牌';
 if(state.playBlockedRound===state.round)return '本时段受到遗言影响，不能出手牌';
 const d=definition(state,cardId);
 if(d.timing==='field'||d.timing==='continuous')return null;
 if(['draw','drawBonus','schedule','discardDraw','yellowToTop','doubleNext','heal','refillDraw'].includes(d.effect)||d.all||d.cost||d.modes)return null;
 if(targetsFor(state,d).length)return null;
 const spec=d.description.includes('：')?d.description.split('：').slice(1).join('：'):d.description;
 return `没有符合条件的角色（${spec}）`;
}

export function assertInvariants(s:RunState):void {
 const ids=[...s.hand,...s.draw,...s.discard,...s.field,...(s.resolving?[s.resolving]:[])];
 if(new Set(ids).size!==ids.length)throw new Error('内部错误：卡牌同时出现在多个牌区。');
 if(ids.length!==Object.keys(s.cards).length||ids.some(id=>!s.cards[id]))throw new Error('内部错误：卡牌与牌区不一致。');
 if(s.health<0||s.health>s.maxHealth)throw new Error('内部错误：生命越界。');
 if(s.round<1||s.round>s.maxRounds)throw new Error('内部错误：钟声越界。');
}
