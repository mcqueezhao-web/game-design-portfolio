import {actionPrompt,promptText,zoneLabels} from './prompts.js';
import {riskInfo} from './risks.js';
import {stageAbility} from '../content/progression.js';
import {detailPanel,selectDetailStage,type DetailModel} from './details.js';
import {installCardDrag} from './drag.js';
import {captureTargets,playFeedback} from './feedback.js';
import {TutorialController} from './tutorial.js';
import { readPreferences,savePreferences,settingsMarkup } from './settings.js';
import { loadMeta, saveMeta, applyRunResult, isDifficultyUnlocked } from '../core/meta.js';
import { rules } from '../config/rules.js';
import { portrait, icon } from './icons.js';
import { shortEffect, timingLabel, keywords, token, stageBadge, rarityBadge } from './card-copy.js';
import { r6RarityOf, r6Templates } from '../content/cards-r6.js';
import { archetypeVector, archScore, RELIC_TAGS, EVENT_ARCH, ARCHETYPE_NAMES } from '../core/archetypes.js';
import { catalogModeNow } from '../content/cards.js';

/** 稀有度徽章（仅 R6 牌池） */
function rarityOf(abilityId: string): string {
  return catalogModeNow() === 'r6' ? (r6RarityOf[abilityId.split('#')[0]!] ?? '') : '';
}
import { defFor, personById, playablePeople, colorNames, effectNames } from '../content/cards.js';
import { newRun, dispatch, setCatalog, playIssue } from '../core/engine.js';
setCatalog('r6'); // 正式对局使用 R6 牌表（36 模板 / 88 实体）
import { cardName, definition, legalTargets, publicBoard } from '../core/queries.js';
import type { Command, RunState, Stage } from '../core/types.js';

const app=document.querySelector<HTMLDivElement>('#app')!;
let state:RunState=(setCatalog('r6'),newRun());
type DifficultyId=keyof typeof rules.meta.difficulties;
type TalentId=keyof typeof rules.meta.talents;
let selectedDifficulty:DifficultyId='n0';
let activeTalents:TalentId[]=[];
let metaPanel:'difficulty'|'talents'|'progress'|null=null;
let metaSettled=false,settledStars=0;
let seedValue='';
const difficultyNames:Record<DifficultyId,string>={n0:'夜巡',n1:'戒严',n2:'灭绝'};
const talentCopy:Record<TalentId,[string,string]>={
  eye:['眼线',`初始线索增加 ${rules.meta.talents.eye.extraClue} 个`],
  veteran:['老练警长',`生命增加 ${rules.meta.talents.veteran.healthBonus} 点`],
  spareAmmo:['备用弹药',`起手增加 ${rules.meta.talents.spareAmmo.extraKillCards} 张裁决牌`],
  informant:['线人',`白天金币增加 ${rules.meta.talents.informant.dayGoldBonus}`],
  bandage:['绷带',`医务室额外回复 ${rules.meta.talents.bandage.healBonus} 点生命`],
  archiveDeal:['档案折扣',`档案馆费用降至 ${rules.meta.talents.archiveDeal.archiveCost} 金币`],
  nightPatrol:['夜间巡逻',`每夜漏伤上限为 ${rules.meta.talents.nightPatrol.leakCap}`],
  prestige:['威望',`评级加成 ${rules.meta.talents.prestige.ratingBoost*100}%`],
  legendFavor:['传奇青睐',`传奇权重 ×${rules.meta.talents.legendFavor.legendWeight}（已接线）`],
};
let settings=false,logs=false;
let daySub:'shop'|'recruit'|'archive'|null=null;
let preferences=readPreferences();
let started=false,help=false,queue:'draw'|'discard'|null=null,hovered:string|null=null;
let notePen:'safe'|'threat'|'clear'|null=null;
let notes:Record<string,'safe'|'threat'>={};
const noteKey=(id:string)=>`${state.night}:${id}`;
let panX=0,panY=0,suppressClick=false;
let fittedNight=-1,autoFit=true;
let toastTimer:ReturnType<typeof setTimeout>|undefined;
let zoom=1,dragging=false,busy=false;
const tutorial=new TutorialController();
let detail:DetailModel|null=null,keywordOpen:string|null=null,modalDismissed=false;
let openingTimer:ReturnType<typeof setTimeout>|undefined;
let detailTimer:ReturnType<typeof setTimeout>|undefined;
const shapes:Record<string,string>={green:'◆',red:'▲',blue:'■',yellow:'●'};
const titles=rules.nights.map(n=>n.name);
const esc=(text:string)=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
function toast(text:string):void {const el=document.querySelector<HTMLDivElement>('#toast')!;clearTimeout(toastTimer);el.textContent=text;el.classList.add('show');toastTimer=setTimeout(()=>el.classList.remove('show'),3000);}
function send(command:Command):void {
  if(busy)return;
  if(command.type==='play'||command.type==='activate')notePen=null;
  const previousStats={health:state.health,score:state.score,round:state.round,night:state.night,blocks:state.blocks,misKills:state.misKills};
  const before=captureTargets();const result=dispatch(state,command);
  if(result.error){toast(result.error);return;}
  const previousDebug=state.debugLog?.length??0;
  const previousNight=state.night;state=result.state;for(const line of state.debugLog?.slice(previousDebug)??[])console.debug(line);hovered=null;modalDismissed=false;clearDetail();
  if(previousNight!==state.night){autoFit=true;panX=0;panY=0;zoom=1;notes={};notePen=null;persistSnapshot();}
  if(state.phase.kind==='complete'||state.phase.kind==='failed')persistRun();
  render();if(previousNight!==state.night){const range=app.querySelector('[data-stat="threatRange"]');range?.classList.add('value-changed');setTimeout(()=>range?.classList.remove('value-changed'),1100);}for(const key of ['health','score','round','night','blocks','misKills'] as const){if(previousStats[key]!==state[key]){const el=app.querySelector<HTMLElement>(`[data-stat="${key}"]`);if(el){el.classList.add('value-changed');const delta=document.createElement('small');delta.className='value-delta';delta.textContent=(state[key]-previousStats[key]>0?'+':'')+(state[key]-previousStats[key]);el.append(delta);setTimeout(()=>{el.classList.remove('value-changed');delta.remove();},1100);}}}
  playFeedback(state.feedback??[],before,preferences.animations);tutorial.notify(command.type);
}
const romans=['','Ⅰ','Ⅱ','Ⅲ'];
function ownedStage(id:string):number {return state.cards[id]?.version??1;}
function showOwnedDetail(id:string):void {
 if(!state.cards[id]||document.body.classList.contains('casting'))return;
 const card=state.cards[id]!,d=definition(state,id);
 detail={baseId:card.definitionId,actual:(card.version??1),viewed:(card.version??1),name:d.name,context:state.field.includes(id)?'玩家站场':state.hand.includes(id)?'手牌':'牌组档案',fieldId:state.field.includes(id)&&d.active&&state.phase.kind==='playing'?id:undefined};mountDetail();
}
function showBoardDetail(id:string):void {
 if(document.body.classList.contains('casting'))return;
 const cell=publicBoard(state).find(c=>c.id===id),p=cell&&personById[cell.personId||cell.record?.personId||''];
 if(!cell||!p){toast('空格保留坐标；已标记线索仍实时更新。');return;}
 detail={baseId:p.cardId,actual:cell.stage,viewed:cell.stage,name:p.name,context:(cell.present?'棋盘人物':'离场记录 · '+cell.leaveReason)+' · '+(cell.known==='safe'?'安全':cell.known==='threat'?'威胁':'身份未知')+(!cell.present&&cell.record?(cell.record.protected?' · 离场前受保护':'')+(cell.record.resistance?' · 离场前抵抗×'+cell.record.resistance:''):'')};mountDetail();
}
function mountDetail():void {
 const host=document.querySelector('#detail-host');if(!host||!detail)return;
 keywordOpen=null;host.innerHTML=detailPanel(detail);host.querySelector<HTMLElement>('.close')?.focus();
}
function cardMarkup(id:string,context:'hand'|'queue'|'viewer'|'retire'|'field'):string {
  const d=definition(state,id),name=cardName(state,id),p=state.cards[id]!.personId?personById[state.cards[id]!.personId!]:undefined;
  const phase=state.phase,risk=riskInfo(d);
  const riskBadge=risk?`<span class="risk-marker" title="${esc(risk.timing+'：'+risk.text)}" aria-label="${esc(risk.timing+'：'+risk.text)}">${icon('warning')}</span>`:'';
  if(context==='field')return `<div class="field-unit ${d.color}"><button class="field-avatar" data-card="${id}" data-context="field" aria-label="查看${esc(name)}详情">${portrait(name)}<strong>${esc(name)}</strong><span>${stageBadge(ownedStage(id))}${rarityBadge(rarityOf(d.id))}${state.usedField[id]===state.round?' · 已用':''}${state.cards[id]?.resistance?' · 抵抗'+state.cards[id]!.resistance:''}</span></button>${phase.kind==='playing'&&d.active?`<button class="field-activate" data-activate="${id}">${d.id==='boss'?'付费发动':state.usedField[id]===state.round?'本时段已用':'发动'}</button>`:''}</div>`;
  const selected=phase.kind==='target'&&phase.cardId===id;
  const choiceTarget=(phase.kind==='choice'&&phase.options.includes(id))||(phase.kind==='target'&&legalTargets(state,phase.cardId).includes(id));
  const scheduleTarget=phase.kind==='target'&&definition(state,phase.cardId).effect==='schedule'&&legalTargets(state,phase.cardId).includes(id);
  const interactive=context==='hand'&&!busy&&(phase.kind==='playing'||phase.kind==='discard'||scheduleTarget);
  const issue=context==='hand'&&phase.kind==='playing'?playIssue(state,id):null;
  const data=context==='retire'?`data-retire="${id}"`:`data-card="${id}" data-context="${context}"`;
  return `<button class="playing-card ${d.color} ${issue?'no-target':''} ${selected?'selected':''} ${scheduleTarget||choiceTarget?'legal-card':''} ${phase.kind==='choice'&&phase.selected.includes(id)?'selected':''}" ${data} ${context==='hand'?'draggable="false"':''} ${context==='retire'&&phase.kind==='retire'&&phase.newCardId===id?'disabled':''} title="${issue?esc(issue):''}" aria-label="${esc(name)}：${esc(d.description)}"><span class="mini-color">${shapes[d.color]}</span>${phase.kind==='choice'&&phase.selected.includes(id)?`<span class="selection-order">${phase.selected.indexOf(id)+1}</span>`:''}${stageBadge(ownedStage(id))}${riskBadge}<div class="mini-art">${portrait(name)}</div><strong>${esc(name)}</strong><span class="mini-desc">${context==='hand'?(p?timingLabel(d):token(Object.keys(keywords).find(k=>k===effectNames[d.effect])??'使用')+' · '+(d.drawCount??d.count??1)):shortEffect(d)}</span><span class="card-foot">${timingLabel(d)}${p?' · 人物卡':' · 初始牌'}${rarityBadge(rarityOf(d.id))}</span></button>`;
}
function lockedButton(label:string,details:string):string {
  const hint=esc(`面试版占位，后续版本开放；${details}`);
  return `<span class="locked-entry" title="${hint}" tabindex="0" aria-label="${esc(label)}：${hint}"><button type="button" class="locked" disabled title="${hint}">${esc(label)}</button></span>`;
}
function metaMarkup():string {
  const meta=loadMeta();
  const title=metaPanel==='difficulty'?'难度选择':metaPanel==='talents'?'天赋':'局外成长';
  let content='';
  if(metaPanel==='difficulty')content=(Object.keys(difficultyNames) as DifficultyId[]).map(id=>{
    const unlocked=isDifficultyUnlocked(meta,id),active=selectedDifficulty===id;
    return `<button class="meta-row ${unlocked?'':'locked'} ${active?'active':''}" data-difficulty="${id}" aria-pressed="${active}" ${unlocked?'':'disabled'}><strong>${id} · ${difficultyNames[id]}</strong><span>解锁 ${rules.meta.difficulties[id].unlockStars} 星 · 当前 ${meta.stars} 星</span><b>${unlocked?(active?'已选择':'选择'):`需 ${rules.meta.difficulties[id].unlockStars} 星`}</b></button>`;
  }).join('');
  else if(metaPanel==='talents')content=`<p>达到星数即可解锁，不消耗星数；可同时激活多个天赋。</p>`+(Object.keys(talentCopy) as TalentId[]).map(id=>{
    const need=rules.meta.talents[id].stars,unlocked=meta.stars>=need,active=activeTalents.includes(id);
    return `<button class="meta-row ${unlocked?'':'locked'} ${active?'active':''}" data-talent="${id}" aria-pressed="${active}" ${unlocked?'':'disabled'}><strong>${talentCopy[id][0]}</strong><span>${talentCopy[id][1]}</span><b>需 ${need} 星 · ${unlocked?(active?'已激活':'未激活'):'未解锁'}</b></button>`;
  }).join('');
  else content=`<div class="meta-row"><span>历史最佳评级</span><strong>${esc(meta.bestRating??'无评级')}</strong></div><div class="meta-row"><span>最佳分</span><strong>${meta.bestScore}</strong></div><div class="meta-row"><span>通关 / 总局数</span><strong>${meta.wins} / ${meta.runs}</strong></div><div class="meta-row"><span>图鉴 · 角色 / 结局 / 证物</span><strong>${meta.codex.roles.length} / ${meta.codex.endings.length} / ${meta.codex.relics.length}</strong></div>${(['n1','n2'] as const).map(id=>`<div class="meta-row"><span>${id} · ${difficultyNames[id]}</span><strong>${isDifficultyUnlocked(meta,id)?'已解锁':`需 ${rules.meta.difficulties[id].unlockStars} 星`}</strong></div>`).join('')}`;
  return `<div class="modal-backdrop"><section class="modal meta-panel"><button class="close" data-action="close" aria-label="关闭局外面板">×</button><h2>${title}</h2><p>总星数 <strong>${meta.stars} ★</strong></p><div class="meta-rows">${content}</div></section></div>`;
}
function status():string {
  return `<header class="topbar"><div class="brand"><span class="brand-mark">LI</span><div><strong>LIGHT IDENTITY</strong><small>夜巡档案 / 五夜试玩</small></div></div><nav><span class="version">V4 · 面试版</span>${preferences.devMode?`<button data-action="dev-day" title="开发者：直接跳到白天">⏭ 白天</button><button data-action="dev-gold" title="开发者：金币+100">💰+100</button>`:''}<button data-action="settings" aria-label="设置与扩展">⚙</button><button data-action="help">玩法说明</button><button data-action="export">导出记录</button><button data-action="restart">重新开始</button></nav></header>`;
}
function phaseText():string {
  if(busy)return '正在结算 · 请稍候';
  const prompt=actionPrompt(state);if(prompt)return promptText(prompt)+(state.phase.kind==='choice'?`（已选 ${state.phase.selected.length}/${state.phase.max}）`:'');
  if(state.phase.kind==='maintenance')return '夜末维护：选择要驱逐的牌（无次数限制，牌组不得低于下限 '+rules.deckMinSize+' 张）';
  if(state.phase.kind==='regionSelect')return '选择今晚巡防的地区（决定白天事件池）。';
  if(state.phase.kind==='day')return '白天：花金币在镇上修整，为下一夜做准备。';
  switch(state.phase.kind){
    case 'opening':return state.phase.step==='establish'?'夜幕降临 · 正在建立棋盘':`来源：${state.phase.task?.ability?.name??'人物'} · ${state.phase.task?.ability?.description.split('使用：')[0]??'登场效果'}`;
    case 'choice':return `${state.phase.prompt}（已选${state.phase.selected.length}/${state.phase.max}）`;
    case 'playing':return '点击人物查看详情 · 点击或拖动手牌施放 · 拖动空白平移棋盘';
    case 'target':return `${cardName(state,state.phase.cardId)}：${definition(state,state.phase.cardId).effect==='schedule'?'选择另一张手牌':'选择高亮目标'}。Esc 或取消返回。`;
    case 'discard':return `按希望的再次抽取顺序逐张选择手牌，或拖入右下弃牌区。还剩 ${state.hand.length+(state.phase.intent==='night'?state.field.length:0)} 张；夜末也需按顺序弃置站场牌。`;
    case 'retire':return '牌组超过上限：选择一张旧牌退役，新招募牌不能用于本次退役。';
    default:return '本夜行动已结束，请查看结算。';
  }
}
function choiceActions():string {
 if(state.phase.kind!=='choice')return '';
 const labels:Record<string,string>={'action:yes':'发动','action:no':'跳过','action:recruit':'招募','action:banish':'驱逐'};
 return state.phase.options.filter(id=>id.startsWith('action:')).map(id=>`<button data-choice="${id}">${labels[id]??id}</button>`).join('');
}
function boardMarkup():string {
  const selected=state.phase.kind==='target'?state.phase.cardId:(hovered&&state.hand.includes(hovered)&&state.phase.kind==='playing'?hovered:null);
  const targets=new Set(state.phase.kind==='choice'?state.phase.options:selected?legalTargets(state,selected):[]);
  return publicBoard(state).map(c=>{
    const p=personById[c.personId||c.record?.personId||''];
    const risk=c.present&&p?riskInfo(stageAbility(defFor(p.cardId)!,c.stage)):null;
    if(!p)return `<button class="board-cell empty-cell" style="grid-column:${c.x+1};grid-row:${c.y+1}" data-cell="${c.id}" aria-label="空格${c.marked?'，线索'+c.number:''}">${c.marked?`<span class="clue">${c.number}</span>`:''}<span class="empty-coordinate">${c.x+1},${c.y+1}</span></button>`;
    const valid=targets.has(c.id),picking=state.phase.kind==='target'||state.phase.kind==='choice';
    return `<button class="board-cell ${p.color} ${c.present?'occupied':'archive'} ${valid?'legal':''} ${picking&&!valid?'unavailable':''} ${c.protected?'protected':''} ${state.phase.kind==='choice'&&state.phase.selected.includes(c.id)?'selected-cell':''}" style="grid-column:${c.x+1};grid-row:${c.y+1}" data-cell="${c.id}" aria-label="${esc(p.name)}，${c.known==='safe'?'已知安全':c.known==='threat'?'已知威胁':'身份未知'}${c.marked?'，线索'+c.number:''}"><span class="cell-color ${p.color}">${shapes[p.color]}</span>${risk?`<span class="risk-marker" title="${esc(risk.timing+'：'+risk.text)}" aria-label="${esc(risk.timing+'：'+risk.text)}">${icon('warning')}</span>`:''}<span class="stage-chip">${c.dead?icon('skull'):stageBadge(c.stage)}</span>${c.marked?`<span class="clue ${c.number===0?'zero':''}" title="自身及八邻有效格内的活动威胁">${c.number}</span>`:''}<div class="cell-art">${c.present?portrait(p.name):'<span class="archive-icon">▤</span>'}</div><span class="person-name">${esc(p.name)}</span><span class="identity ${c.known??'unknown'}">${c.known==='safe'?'安全':c.known==='threat'?'威胁':c.present?'身份未知':'身份未确认'}</span>${notes[noteKey(c.id)]?`<span class="guess-note" title="推理笔记，不是真实身份${c.known?'；已有查验结果可核对':''}">${notes[noteKey(c.id)]==='safe'?'○ 疑好':'× 疑坏'}</span>`:''}${c.resistance?`<span class="resistance" title="替此角色抵挡击杀">抵抗×${c.resistance}</span>`:''}${c.protected?'<span class="protection" title="受保护：本夜不能招募、击杀或驱逐">庇护</span>':''}${!c.present?`<span class="leave-label">${esc(c.leaveReason??'离场')}</span>`:''}</button>`;
  }).join('');
}
function render():void {
  document.documentElement.dataset.animations=preferences.animations?'on':'off';
  if(!started){renderTitle();return;}
  const active=state.phase.kind==='playing'&&!busy,n=rules.nights[state.night]!;
  const width=Math.max(...state.board.map(c=>c.x))+1,height=Math.max(...state.board.map(c=>c.y))+1;
  const handCount=state.hand.length,spread=Math.min(76,640/Math.max(1,handCount-1));
  const hand=state.hand.map((id,i)=>{const offset=i-(handCount-1)/2;return `<div class="fan-slot" style="--x:${offset*spread}px;--angle:${Math.max(-18,Math.min(18,offset*4))}deg;--rise:${Math.min(24,offset*offset*2)}px;--order:${i}">${cardMarkup(id,'hand')}<button class="compact-detail" data-preview="${id}" aria-label="查看${esc(cardName(state,id))}完整详情">详情</button></div>`;}).join('');
  app.innerHTML=`${status()}<main class="table-layout game-layout">
  <section class="status-panel table-status"><div class="health-block"><small>生命</small><strong data-stat="health">♡ ${state.health}<span> / ${state.maxHealth}</span></strong><small>抵挡 <b data-stat="blocks">${state.blocks}</b> · 误杀 <b data-stat="misKills">${state.misKills}</b></small></div><div class="clock-block"><span>第 <b data-stat="night">${state.night+1}</b> / 5 夜 · 钟声 <b data-stat="round">${state.round}</b> / ${state.maxRounds}</span><div class="clock-track">${Array.from({length:state.maxRounds},(_,i)=>`<span class="${i+1===state.round?'current':i+1<state.round?'past':''}" aria-label="第${i+1}声${i+1===state.round?'，当前':''}">${['I','II','III','IV','V','VI'][i]}</span>`).join('')}</div></div><div class="night-block"><strong>${titles[state.night]}</strong><div class="hud-metrics"><div><small>初始威胁范围</small><strong data-stat="threatRange">${n.threatMin}–${n.threatMax}</strong></div><div><small>牌组</small><strong data-stat="deck">${deckSize()}<span> / 下限 ${rules.deckMinSize}</span></strong></div></div><small>计分未启用 · 夜末可驱逐牌库</small></div></section>
  <section class="center-stage table-board"><div class="board-header"><h1>第${state.night+1}/5夜 · 在未知之中作出判断</h1><div class="zoom-controls"><button data-action="zoom-out" aria-label="缩小棋盘">−</button><span>${Math.round(zoom*100)}%</span><button data-action="zoom-in" aria-label="放大棋盘">＋</button><button data-action="zoom-reset">复位</button><button data-action="zoom-fit">适配</button></div></div><div class="note-tools"><span>推理笔记</span><button data-pen="safe" class="${notePen==='safe'?'active':''}">○ 好人笔</button><button data-pen="threat" class="${notePen==='threat'?'active':''}">× 坏人笔</button><button data-pen="clear">擦除</button><button data-pen="off">退出笔记</button><small>${state.board.length}个有效格 · 自身＋八邻线索</small></div><div class="board-viewport"><div class="board-grid ${state.phase.kind==='opening'&&state.phase.step==='establish'?'establishing':''}" style="grid-template-columns:repeat(${width},128px);grid-template-rows:repeat(${height},76px);transform:translate(${panX}px,${panY}px) scale(${zoom})">${boardMarkup()}</div>${state.phase.kind==='opening'?`<div class="opening-banner"><strong>${state.phase.step==='establish'?`第 ${state.night+1} 夜 · 夜幕降临`:`${esc(state.phase.task?.ability?.name??'人物')} · 登场`}</strong><span>${state.phase.step==='establish'?'建立棋盘 → 登场结算 → 玩家行动':'效果按顺序结算，随后进行必要选择'}</span></div>`:''}</div></section>
  <aside class="table-actions"><button data-action="logs">巡夜记录</button><button class="primary" data-action="round" ${active?'':'disabled'}>${state.round===state.maxRounds?'最后钟声':'敲钟'} →</button><button data-action="night" ${active?'':'disabled'}>结束本夜</button></aside>
  <section class="field-panel table-field ${state.field.length?'has-field':'empty-field'}"><div class="zone-heading"><span>${icon('tower')} 站场 ×${state.field.length}</span><small>点击头像查看 · 夜末按序回收</small></div><div class="field-cards">${state.field.map(id=>cardMarkup(id,'field')).join('')||'<p class="muted">站场区 · 部署后在这里留场</p>'}</div></section>
  <div class="instruction ${state.phase.kind!=='playing'?'choosing':''}" role="status">${esc(phaseText())}${state.phase.kind==='target'||(state.phase.kind==='choice'&&state.phase.selected.length<state.phase.max)?'<button data-action="cancel">取消出牌</button>':''}${choiceActions()}${state.phase.kind==='opening'?'<button data-action="advance-opening">跳过演出</button>':''}${modalDismissed?'<button data-action="resume-panel">展开待处理内容</button>':''}${state.phase.kind==='choice'&&state.phase.selected.length>=state.phase.min?'<button data-action="confirm-choice">完成选择</button>':''}</div>
  <button class="pile draw-pile table-draw" data-action="draw-queue" aria-label="查看抽牌堆">${icon('cards')}<strong>${state.draw.length}×</strong></button>
  <section class="hand-panel table-hand ${preferences.expandedHand?'expanded-hand':''}"><div class="zone-heading"><span>${icon('hand')} ×${handCount}</span><button data-action="expand-hand">${preferences.expandedHand?'恢复扇形':'展开全部手牌'}</button></div><div class="hand-cards">${hand||'<p class="empty-hand">手牌已用完，可以敲钟。</p>'}</div></section>
  <button class="pile discard-pile table-discard" data-action="discard-queue" data-drop-discard="true" aria-label="查看弃牌队列">${icon('archive')}<strong>${state.discard.length}×</strong></button>
  </main><div id="detail-host"></div>${managedOverlay()}`;
  const prompt=actionPrompt(state);if(prompt?.zones.length){for(const [zone,selector] of Object.entries({hand:'.table-hand',draw:'.table-draw',discard:'.table-discard',field:'.table-field',board:'.table-board'})){app.querySelector(selector)?.classList.add(prompt.zones.includes(zone as keyof typeof zoneLabels)?'active-zone':'inactive-zone');}}
  bind();if(fittedNight!==state.night){autoFit=true;fittedNight=state.night;}if(autoFit)fitBoard();scheduleOpening();tutorial.refresh();
}
function selectionGroups(ids:string[]):string {
 return (['hand','draw','discard','field'] as const).map(zone=>{const cards=ids.filter(id=>state[zone].includes(id));return cards.length?`<section class="selection-zone active-zone" data-select-zone="${zone}"><h3>${zoneLabels[zone]}</h3><div class="queue-cards">${cards.map(id=>cardMarkup(id,'queue')).join('')}</div></section>`:'';}).join('');
}
function overlayMarkup():string {
  if(settings)return settingsMarkup(preferences);
  if(logs)return `<div class="modal-backdrop"><section class="modal"><button class="close" data-action="close">×</button><h2>巡夜记录</h2><p>开局种子 ${state.seed} · 累计 ${state.totalScore}分</p><ol class="expanded-log">${state.log.map(t=>`<li>${esc(t)}</li>`).join('')}</ol></section></div>`;
  if(help)return `<div class="modal-backdrop"><section class="modal help-modal"><button class="close" data-action="close">×</button><span class="eyebrow">一分钟读懂夜巡</span><h2>数字告诉你区域，查验告诉你身份。</h2><div class="help-grid"><div><h3>01 · 调查</h3><p>数字统计自身＋八邻格内仍在场的威胁。标记显示数字；查验只揭露身份。人物离场后，数字实时更新。相邻指上下左右四格。</p></div><div><h3>02 · 处理</h3><p>击杀威胁离场；误杀安全离场并受 1 点伤害。招募安全获得卡牌，招募威胁受 1 伤并留场。保护由牌发动、夜末结算。每漏 1 名威胁夜末扣 1 点生命，全部清空回 1 点。</p></div><div><h3>03 · 牌序</h3><p>手牌与牌组均无上限。用过的牌进候班队列末尾；抽牌堆耗尽时，候班队列整堆倒转回库（先弃的先抽回），不限次数。钟声耗尽前须弃光手牌。</p></div><div><h3>04 · 跨夜</h3><p>生命、牌组和牌序继承。驱逐牌库中的牌，或白天档案馆花钱，都让该角色升 1 阶（最高回归2）；击杀锁牌且同名牌退回基础。夜末维护阶段可自由驱逐构筑。持有同名牌会锁定登场；死亡人物永久排除。</p></div></div><div class="symbol-reference detail-copy"><h3>符号速查 · 点击查看概念</h3><div class="symbol-grid">${Object.keys(keywords).map(k=>`<div>${token(k,true)}<span>${esc(k)}</span></div>`).join('')}</div></div><p class="rule-callout">生命归零即失败，误杀受伤但不按次数判负。庇护不可撤销。钟声耗尽进入结算；清场不会自动结束。白天可触发事件、购买证物、升级建筑。</p><p class="muted">操作：右键查看详情，点击手牌再点击目标；也可以拖到目标上。Esc取消出牌。滚轮缩放棋盘。弃牌排序时点击手牌或拖入候班区。</p><button class="primary" data-action="close">明白了</button></section></div>`;
  if(metaPanel)return metaMarkup();
  if(queue){const ids=state[queue];return `<div class="modal-backdrop"><section class="modal queue-modal"><button class="close" data-action="close">×</button><span class="eyebrow">牌序档案</span><h2>${queue==='draw'?'抽牌堆':'候班队列'}</h2><p>${queue==='draw'?'从左至右为接下来的抽取顺序。':'从左至右为进入队列的顺序；抽牌堆用尽后依次回库。'}</p><div class="queue-cards">${ids.map((id,i)=>`<div><span class="order">${i+1}</span>${cardMarkup(id,'viewer')}</div>`).join('')||'<p class="muted">当前为空。</p>'}</div></section></div>`;}
  if(!modalDismissed&&(state.phase.kind==='choice'&&state.phase.options.every(id=>!!state.cards[id])||(state.phase.kind==='target'&&legalTargets(state,state.phase.cardId).length>0&&legalTargets(state,state.phase.cardId).every(id=>!!state.cards[id])))){const ids=state.phase.kind==='choice'?state.phase.options:legalTargets(state,state.phase.cardId);return `<div class="modal-backdrop"><section class="modal queue-modal"><h2>${esc(phaseText())}</h2>${selectionGroups(ids)}${state.phase.kind==='choice'&&state.phase.selected.length>=state.phase.min?'<button data-action="confirm-choice">完成选择</button>':''}${state.phase.kind==='target'||(state.phase.kind==='choice'&&state.phase.selected.length<state.phase.max)?'<button data-action="cancel">取消出牌</button>':''}</section></div>`;}

  if(!modalDismissed&&state.phase.kind==='retire')return `<div class="modal-backdrop"><section class="modal queue-modal"><span class="eyebrow">编制调整 ${Object.keys(state.cards).length}/${state.deckLimit}</span><h2>留谁，退谁？</h2><p>选择一张旧牌永久退役。新招募的卡牌本次不能退役。</p><div class="queue-cards">${Object.keys(state.cards).map(id=>cardMarkup(id,'retire')).join('')}</div></section></div>`;
  if(!modalDismissed&&state.phase.kind==='regionSelect')return regionMarkup();
  if(!modalDismissed&&state.phase.kind==='maintenance')return maintenanceMarkup();
  if(!modalDismissed&&state.phase.kind==='day')return dayMarkup();
  if(!modalDismissed&&state.phase.kind==='result'&&state.lastResult){const r=state.lastResult;return `<div class="modal-backdrop"><section class="modal result-modal"><span class="eyebrow">第${r.night}夜 · 结算</span><h2>${r.passed?'黎明已至。':'这一夜，代价太重。'}</h2><div class="big-score ${r.passed?'':'danger'}">${r.score}<small> / ${rules.scoreGateEnabled?r.target+' 分':'门槛关闭'}</small></div><div class="result-lines">${r.lines.map(l=>`<div><span>${l.label}</span><b>${l.amount>0?'+':''}${l.amount}</b></div>`).join('')}</div><p>${r.passed?(rules.scoreGateEnabled?'已达到本夜门槛。':'试玩分数门槛已关闭，可以继续下一夜。'):'本夜得分未达到门槛，本次Run结束。'}</p><button class="primary" data-action="continue">${r.passed?(state.night<rules.nights.length-1?'进入下一夜':'查看最终结果'):'结束本次Run'}</button></section></div>`;}
  if(!modalDismissed&&(state.phase.kind==='failed'||state.phase.kind==='complete')){const won=state.phase.kind==='complete';
    if(!metaSettled){
      const next=applyRunResult(loadMeta(),{completedNight:state.phase.kind==='complete'?5:0,allClear:(state.allClearNights??0)>=5,score:state.totalScore??0,won:state.phase.kind==='complete',roles:[],relics:[],endings:[],talentIds:state.meta?.talents??[]});
      saveMeta(next);settledStars=next.stars;metaSettled=true;
    }
    const rating=won?state.finalRating:null;
    const earnedStars=rating?(rules.meta.ratings.find(r=>r.id===rating)?.stars??0):0;
    return `<div class="modal-backdrop"><section class="modal result-modal"><span class="eyebrow">${won?'五夜完成':'夜巡结束'}</span><h2>${won?'你守住了这五夜。':'警长，请重新部署。'}</h2><p>${won?'五夜夜巡已结束，人物经历与牌序共同留下了结局。':esc(state.phase.kind==='failed'?state.phase.reason:'')}</p><div class="big-score">${state.totalScore}<small> 累计结算分</small></div><p>本局评级：${esc(rating??'无评级')} · 获得 ${earnedStars} 星 · 总星数 ${settledStars} ★</p><p class="muted">${state.results.map(r=>`第${r.night}夜 ${r.score}分`).join(' · ')}</p><button class="primary" data-action="restart-now">再开始一次</button><button data-action="export">导出这次试玩记录</button></section></div>`;}
  return '';
}
function renderTitle():void {
  clearTimeout(openingTimer);
  app.innerHTML=`${status()}<main class="title-screen"><div class="title-copy"><span class="eyebrow">DUSTWALD · 夜巡档案</span><h1>你知道他是谁。<br>但你知道，<em>他今晚是谁吗？</em></h1><p>五个长夜，每夜六次钟声。用线索寻找威胁，用信任塑造牌组。<br>每一次处置，都会留下下一夜的回声。</p><div class="title-tags"><span>单人身份推理</span><span>FIFO牌组构筑</span><span>五夜试玩</span></div><button class="primary start-button" data-action="start">开始夜巡 <span>→</span></button><div class="locked-entries"><button data-action="meta-difficulty">难度选择 · ${difficultyNames[selectedDifficulty]}</button><button data-action="meta-talents">天赋 · ${activeTalents.length}</button><button data-action="meta-progress">局外成长</button></div><label class="seed-input">可选开局种子 <input id="seed-input" value="${esc(seedValue)}" type="number" placeholder="留空随机，用相同数字复现开局"></label><p class="muted">桌面浏览器 · 鼠标操作 · 面试版<br>36 种人物 × 三回归阶段（88 张实体），另有 5 张初始牌；特殊身份扩展暂未接入。</p></div><div class="title-art"><div class="title-grid"><span>?</span><span>2</span><span>?</span><span>1</span><span class="title-person">♟</span><span>0</span><span>?</span><span>3</span><span>?</span></div><p>身份未知。选择已在手中。</p></div></main>${help||settings||metaPanel?managedOverlay():''}<div id="detail-host"></div>`;bind();
}
function showDetail(id:string):void {showOwnedDetail(id);}
function clearDetail():void {clearTimeout(detailTimer);hovered=null;detail=null;keywordOpen=null;document.querySelector('#detail-host')?.replaceChildren();document.querySelector('.keyword-backdrop')?.remove();}
function closeTop():void {
 if(keywordOpen){keywordOpen=null;document.querySelector('.keyword-backdrop')?.remove();return;}
 if(detail){clearDetail();return;}
 if(settings||logs||help||queue){settings=false;logs=false;help=false;queue=null;render();return;}
 if(metaPanel){const action=metaPanel;metaPanel=null;render();app.querySelector<HTMLElement>(`[data-action="meta-${action==='difficulty'?'difficulty':action==='talents'?'talents':'progress'}"]`)?.focus();return;}
 if(document.querySelector('.modal-backdrop')){modalDismissed=true;render();return;}
 if(state.phase.kind==='target')send({type:'cancel'});
}
function managedOverlay():string {
 let html=overlayMarkup();
 if(!html)return '';
 html=html.replace('<section class="modal','<section role="dialog" aria-modal="true" aria-label="夜巡面板" class="modal');
 if(!html.includes('class="close"'))html=html.replace(/(<section[^>]+>)/,'$1<button class="close" data-action="close" aria-label="收起面板（保留当前结算）">×</button>');
 return html;
}
function scheduleOpening():void {
 clearTimeout(openingTimer);
 if(state.phase.kind!=='opening'||settings||help||queue||logs||detail)return;
 const phase=state.phase;
 openingTimer=setTimeout(()=>{if(state.phase===phase&&!document.querySelector('.detail-backdrop'))send({type:'advanceOpening'});},phase.step==='establish'?1100:950);
}
function chooseCard(id:string):void {
  if(state.phase.kind==='choice'){send({type:'target',targetId:id});return;}
  if(state.phase.kind==='discard'){send({type:'discard',cardId:id});return;}
  if(state.phase.kind==='target') {
    if(legalTargets(state,state.phase.cardId).includes(id))send({type:'target',targetId:id});
    else if(state.phase.cardId===id)send({type:'cancel'});
    else toast('请先完成当前出牌，或按Esc取消。');
    return;
  }
  send({type:state.field.includes(id)?'activate':'play',cardId:id});
}
function deckSize():number {return state.hand.length+state.draw.length+state.discard.length+state.field.length;}
function maintenanceMarkup():string {
  const p=state.phase as Extract<import('../core/types.js').Phase,{kind:'maintenance'}>;
  const total=deckSize();
  const counts:Record<string,number>={};
  for(const id of [...state.hand,...state.draw,...state.discard]){const c=definition(state,id).color;counts[c]=(counts[c]??0)+1;}
  const colorLine=(['green','red','blue','yellow'] as const).map(c=>`${shapes[c]}${counts[c]??0}`).join(' · ');
  const canExpel=(_id:string):boolean=>total-1>=rules.deckMinSize;
  const zoneLabel:{[k:string]:string}={hand:'手牌',draw:'抽牌堆',discard:'弃牌队列'};
  const groups=(['hand','draw','discard'] as const).map(z=>{
    const ids=state[z];
    if(!ids.length)return `<section class="selection-zone"><h3>${zoneLabel[z]} ×0</h3></section>`;
    return `<section class="selection-zone"><h3>${zoneLabel[z]} ×${ids.length}</h3><div class="queue-cards">${ids.map(id=>{const d=definition(state,id);const ok=canExpel(id);return `<button class="playing-card ${d.color} ${ok?'':'unavailable'}" data-expel="${id}" ${ok?'':'disabled'} title="${esc(d.description)}" aria-label="驱逐 ${esc(d.name)}"><span class="mini-color">${shapes[d.color]}</span><div class="mini-art">${portrait(d.name)}</div><strong>${esc(d.name)}</strong><span class="mini-desc">${shortEffect(d)}</span><span class="card-foot">${stageBadge(state.cards[id]?.version??1)} · 驱逐</span></button>`;}).join('')}</div></section>`;
  }).join('');
  return `<div class="modal-backdrop"><section class="modal queue-modal maintenance-modal"><span class="eyebrow">第${state.night+1}夜 结束 · 夜末维护</span><h2>调整你的牌组</h2><p>驱逐会移除一张真实副本，并让该人物牌回归阶段 +1（下一夜以更高阶段登场）。驱逐没有次数限制。</p><p class="muted">牌组 <b>${total}</b> / 下限 ${rules.deckMinSize} · 各色 ${colorLine} · 本夜已驱逐 ${p.chosen.length}</p>${groups}<button class="primary" data-maintenance-end>选择巡防地区 →</button><p class="muted locked-hint">白天阶段（建筑/事件/商店）为面试版占位，尚未开放</p></section></div>`;
}
function regionMarkup():string {
  const regionInfo:Record<string,string>={'北区':'红色地带 · 事件与击杀/保护相关','东区':'黄色地带 · 事件与牌组/经济相关','南区':'蓝色地带 · 事件与招募/驱逐相关','西区':'绿色地带 · 事件与标记/查验相关'};
  const cards=state.phase.kind==='regionSelect'?state.phase.options.map(r=>{
    const evs=Object.values(rules.day.events).filter(ev=>ev.region===r).map(ev=>ev.label.split('·')[1]?.trim()??ev.label).join('、');
    return `<button class="day-btn event-card" data-pick-region="${r}"><b>${r}</b><span class="event-desc">${regionInfo[r]}</span><span class="event-region">可触发事件：${evs}</span></button>`;
  }).join(''):'';
  return `<div class="modal-backdrop"><section class="modal day-modal"><span class="eyebrow">第 ${state.night+1} 夜之后 · 选择巡防地区</span><h2>今晚去哪一片？</h2><p class="muted">地区决定白天能触发的事件；中央的 2 件事件始终可用。</p><div class="day-grid">${cards}</div></section></div>`;
}
function dayMarkup():string {
  const d=state.day!;
  const day=state as unknown as {day?:{gold:number;actionPoints:number;eventsTaken:string[];relics:string[];buildingsUsed:Record<string,number>;recruitLevel?:1|2|3;recruitSlots?:string[];region?:string}};
  const dl=day.day!;
  const b=rules.day.buildings;
  const relicNames:Record<string,string>={bloodMark:'血狼印记（击杀后抽 1）',ironMedal:'铁腕勋章（招募后抽 1）',hawkGlass:'鹰眼望远镜（查验时连标记）',oldMap:'老地图（夜初多标 2 格）',mayorWrit:'镇长委任状（白天行动点 +1）',exileOrder:'流放令（驱逐后抽 1）',hourglass:'沙漏（钟末保留 1 张手牌）',pigeon:'信鸽（每夜金币 +5）',lifeTalisman:'命符（生命上限 +1 并回 1）'};
  const gold=(n:number)=>`<b class="gold">🪙${n}</b>`;
  const owned=new Set(dl.relics);
  const btn=(enabled:boolean,label:string,attr:string,extra='')=>`<button class="day-btn ${enabled?'':'disabled'}" ${attr} ${enabled?'':'disabled'}>${label}${extra}</button>`;
  let body='';
  const vec=archetypeVector(state.cards as any,(t)=>r6RarityOf[t]??'common');
  const dayEvents=Object.entries(rules.day.events).filter(([id,ev])=>ev.region==='中央'||ev.region===dl.region).map(([id,ev])=>({id,ev,score:archScore(vec,EVENT_ARCH[id])})).sort((a,b)=>b.score-a.score);
  const eventHtml=dayEvents.map(({id,ev,score})=>{const can=dl.actionPoints>0&&dl.eventsTaken.length<rules.day.eventsMaxTaken&&!dl.eventsTaken.includes(id);return `<button class="day-btn event-card ${can?'':'disabled'}" data-day-event="${id}" ${can?'':'disabled'}><b>${ev.label}</b><span class="event-region">${ev.region}</span><span class="event-desc">${ev.desc}</span><span class="event-cost">${ev.cost} 行动点</span>${score>0.4?`<span class="arch-tag">适合${(EVENT_ARCH[id]??[]).map(t=>ARCHETYPE_NAMES[t]).join('/')}</span>`:''}</button>`;}).join('');
  if(daySub==='shop'){
    // 按牌组流派排序，主流派证物排前并加标签（R6 暗中帮助 #2）
    const entries=Object.entries(rules.day.relicPrices)
      .map(([id,price])=>({id,price,score:archScore(vec,RELIC_TAGS[id])}))
      .sort((a,b)=>b.score-a.score);
    const relicHtml=entries.map(({id,price,score})=>{
      const badge=score>0.4?`<span class="arch-tag">适合${(RELIC_TAGS[id]??[]).map(t=>ARCHETYPE_NAMES[t]).join('/')}</span>`:'';
      return btn(dl.gold>=price&&!owned.has(id),`${relicNames[id]} ${gold(price)}`,'data-buy-relic="'+id+'"',(owned.has(id)?'<span class="owned">已持有</span>':'')+badge);
    }).join('');
    body=`<h3>商店 · 证物（整局持有）</h3><div class="day-grid">${relicHtml}</div><button data-action="day-back">← 返回白天</button>`;
  }else if(daySub==='recruit'){
    const rc=rules.day.recruit;const level=dl.recruitLevel??1;const slots=dl.recruitSlots??[];
    const slotHtml=slots.map((entry,i)=>{
      if(!entry)return `<div class="day-btn disabled">空槽</div>`;
      const [tid,stg]=entry.split(':');const stage=Number(stg)||1;
      const name=r6Templates.find(t=>t.id===tid)?.name??tid;
      return btn(dl.gold>=rc.slotPrice,`${name} · ${stage}阶 ${gold(rc.slotPrice)}`,`data-day-recruit="${i}"`);
    }).join('');
    const canUp=level<3&&dl.gold>=rc.upgradeCosts[level-1]!;
    body=`<h3>招募处 · L${level}（${rc.slots[level-1]!} 个槽位，阶段上限 ${rc.stageCaps[level-1]!}）</h3><div class="day-grid">${slotHtml}</div><div class="day-row">${btn(dl.gold>=rc.refreshCost,`刷新名单 ${gold(rc.refreshCost)}`,'data-day-refresh')}${btn(canUp,`升级建筑 → L${level+1} ${gold(rc.upgradeCosts[level-1]!)}`,'data-day-upgrade')}</div><button data-action="day-back">← 返回白天</button>`;
  }else if(daySub==='archive'){
    const zones:Record<string,string>={hand:'手牌',draw:'抽牌堆',discard:'弃牌队列'};
    const all=[...new Set([...state.hand,...state.draw,...state.discard])];
    body=`<h3>档案馆 · 指定一张牌升 1 阶（D28）</h3>${(['hand','draw','discard'] as const).map(z=>{const ids=state[z];if(!ids.length)return '';return `<h4>${zones[z]}</h4><div class="day-grid">${ids.map(id=>{const cd=state.cards[id];const h=cd?.personId?state.history[cd.personId]:undefined;const can=dl.gold>=b.archive.cost&&!!h&&!h.dead&&(h.stage??1)<3;return btn(can,`${cardName(state,id)} · ${cd?.version??1}阶→${Math.min(3,(h?.stage??1)+1)}阶 ${gold(b.archive.cost)}`,'data-day-archive="'+id+'"');}).join('')}</div>`;}).join('')}<button data-action="day-back">← 返回白天</button>`;
  }else{
    body=`<div class="day-grid">${btn(true,`${b.shop.label} ${gold(b.shop.cost)}`,'data-action="day-open" data-which="shop"')}${btn(true,`${b.recruit.label} ${gold(b.recruit.cost)}`,'data-action="day-open" data-which="recruit"')}${btn(true,`${b.archive.label} ${gold(b.archive.cost)}`,'data-action="day-open" data-which="archive"')}${btn(dl.gold>=b.heal.cost,`${b.heal.label} ${gold(b.heal.cost)}`,'data-action="day-heal"')}</div><h3>事件（每件消耗 1 行动点，白天最多触发 ${rules.day.eventsMaxTaken} 件）</h3><div class="day-grid event-grid">${eventHtml}</div>`;
  }
  return `<div class="modal-backdrop"><section class="modal day-modal light"><span class="eyebrow">第 ${state.night+1} 夜之后 · 白天</span><h2>黎明前的集市${dl.region?' · '+dl.region:''}</h2><p class="muted">${gold(dl.gold)} 行动点 ${dl.actionPoints} · 已触发事件 ${dl.eventsTaken.length}/${rules.day.eventsMaxTaken} · 证物 ${dl.relics.map(id=>relicNames[id]).join('、')||'无'}</p>${body}<button class="primary" data-action="day-end">结束白天，进入下一夜</button></section></div>`;
}
function exportData():Record<string,unknown> {
  let runs:unknown[]=[];
  try{runs=JSON.parse(localStorage.getItem('light-identity-runs')??'[]');}catch{runs=[];}
  return {version:'2.0.0',schemaVersion:state.schemaVersion,dataVersion:state.dataVersion,catalogHash:state.catalogHash,expansions:state.expansions,seed:state.seed,night:state.night+1,round:state.round,health:state.health,phase:state.phase.kind,results:state.results,log:state.log,commands:state.commands,debug:state.debugLog,runs};
}
function persistSnapshot():void {try{localStorage.setItem('light-identity-last',JSON.stringify(exportData()));}catch{}}
function persistRun():void {
  try{
    const key='light-identity-runs';const list:unknown[]=JSON.parse(localStorage.getItem(key)??'[]');
    list.push({at:new Date().toISOString(),seed:state.seed,outcome:state.phase.kind,health:state.health,nights:state.results.map(r=>({night:r.night,score:r.score,passed:r.passed,expelled:r.expelled??[]})),commands:state.commands.length});
    localStorage.setItem(key,JSON.stringify(list.slice(-40)));
  }catch{}
}
function exportLog():void {
  const url=URL.createObjectURL(new Blob([JSON.stringify(exportData(),null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=`LightIdentity-${state.seed}.json`;a.click();URL.revokeObjectURL(url);
}
function fitBoard():void {
 autoFit=true;
 const vp=app.querySelector<HTMLElement>('.board-viewport'),grid=app.querySelector<HTMLElement>('.board-grid');if(!vp||!grid)return;
 const width=(Math.max(...state.board.map(c=>c.x))+1)*133-5,height=(Math.max(...state.board.map(c=>c.y))+1)*81-5;
 zoom=Math.max(.2,Math.min(1.4,(vp.clientWidth-24)/width,(vp.clientHeight-24)/height));panX=0;panY=0;
 grid.style.transform=`translate(0px,0px) scale(${zoom})`;
 const label=app.querySelector('.zoom-controls>span');if(label)label.textContent=`${Math.round(zoom*100)}%`;
}
function bind():void {
  app.querySelector<HTMLInputElement>('#seed-input')?.addEventListener('input',e=>{seedValue=(e.target as HTMLInputElement).value;});
  app.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach(el=>el.addEventListener('click',()=>{
    const id=el.dataset.difficulty as DifficultyId;
    if(!isDifficultyUnlocked(loadMeta(),id))return;
    selectedDifficulty=id;render();app.querySelector<HTMLElement>(`[data-difficulty="${id}"]`)?.focus();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-talent]').forEach(el=>el.addEventListener('click',()=>{
    const id=el.dataset.talent as TalentId;
    if(loadMeta().stars<rules.meta.talents[id].stars)return;
    activeTalents=activeTalents.includes(id)?activeTalents.filter(t=>t!==id):[...activeTalents,id];
    render();app.querySelector<HTMLElement>(`[data-talent="${id}"]`)?.focus();
  }));
  app.querySelectorAll<HTMLElement>('[data-preview]').forEach(el=>el.addEventListener('click',()=>showOwnedDetail(el.dataset.preview!)));
  app.querySelectorAll<HTMLElement>('[data-choice]').forEach(el=>el.addEventListener('click',()=>send({type:'target',targetId:el.dataset.choice!}))); 
  app.querySelectorAll<HTMLElement>('[data-expel]').forEach(el=>el.addEventListener('click',()=>send({type:'expelDeck',cardId:el.dataset.expel!})));
  app.querySelectorAll<HTMLElement>('[data-maintenance-end]').forEach(el=>el.addEventListener('click',()=>send({type:'endMaintenance'})));
  app.querySelectorAll<HTMLElement>('[data-buy-relic]').forEach(el=>el.addEventListener('click',()=>send({type:'buyRelic',relicId:el.dataset.buyRelic!})));
  app.querySelectorAll<HTMLElement>('[data-day-recruit]').forEach(el=>el.addEventListener('click',()=>send({type:'recruitDirected',slotIndex:Number(el.dataset.dayRecruit!)})));
  app.querySelectorAll<HTMLElement>('[data-day-refresh]').forEach(el=>el.addEventListener('click',()=>send({type:'refreshRecruit'})));
  app.querySelectorAll<HTMLElement>('[data-day-upgrade]').forEach(el=>el.addEventListener('click',()=>send({type:'upgradeRecruit'})));
  app.querySelectorAll<HTMLElement>('[data-day-archive]').forEach(el=>el.addEventListener('click',()=>send({type:'archiveUpgrade',cardId:el.dataset.dayArchive!})));
  app.querySelectorAll<HTMLElement>('[data-day-event]').forEach(el=>el.addEventListener('click',()=>send({type:'useEvent',eventId:el.dataset.dayEvent!})));
  app.querySelectorAll<HTMLElement>('[data-pick-region]').forEach(el=>el.addEventListener('click',()=>send({type:'pickRegion',region:el.dataset.pickRegion!})));
  app.querySelectorAll<HTMLInputElement>('[data-preference]').forEach(el=>el.addEventListener('change',()=>{
    preferences[el.dataset.preference as 'animations'|'expandedHand'|'devMode']=el.checked;savePreferences(preferences);render();
    document.documentElement.dataset.animations=preferences.animations?'on':'off';
  }));
  app.querySelectorAll<HTMLElement>('[data-pen]').forEach(el=>el.addEventListener('click',()=>{
    if(state.phase.kind!=='playing'){toast('先完成当前结算，再记笔记。');return;}
    notePen=el.dataset.pen==='off'?null:el.dataset.pen as 'safe'|'threat'|'clear';clearDetail();render();
  }));
  app.querySelectorAll<HTMLElement>('[data-action]').forEach(el=>el.addEventListener('click',()=>{
    const action=el.dataset.action;
    switch(action){
      case 'start': {const input=document.querySelector<HTMLInputElement>('#seed-input')!;const meta=loadMeta();if(!isDifficultyUnlocked(meta,selectedDifficulty))selectedDifficulty='n0';activeTalents=activeTalents.filter(id=>meta.stars>=rules.meta.talents[id].stars);state=newRun(input.value?Number(input.value):undefined,['base'],true,undefined,{talents:[...activeTalents],difficulty:selectedDifficulty});metaSettled=false;metaPanel=null;started=true;help=false;modalDismissed=false;for(const line of state.debugLog??[])console.debug(line);notes={};notePen=null;fittedNight=-1;render();break;}
      case 'meta-difficulty':metaPanel='difficulty';render();break;
      case 'meta-talents':metaPanel='talents';render();break;
      case 'meta-progress':metaPanel='progress';render();break;
      case 'settings':settings=true;clearDetail();render();break;
      case 'logs':logs=true;clearDetail();render();break;
      case 'expand-hand':preferences.expandedHand=!preferences.expandedHand;savePreferences(preferences);render();break;
      case 'help':help=true;clearDetail();render();break;
      case 'close':closeTop();break;
      case 'advance-opening':send({type:'advanceOpening'});break;
      case 'resume-panel':modalDismissed=false;render();break;
      case 'round':send({type:'endRound'});break;
      case 'night':if(confirm('确定主动结束本夜？剩余手牌将先按你选择的顺序弃置，然后结算。'))send({type:'endNight'});break;
      case 'confirm-choice':send({type:'confirmChoice'});break;
      case 'cancel':send({type:'cancel'});break;
      case 'continue':send({type:'continue'});break;
      case 'draw-queue':queue='draw';clearDetail();render();break;
      case 'discard-queue':queue='discard';clearDetail();render();break;
      case 'zoom-fit':fitBoard();break;
      case 'zoom-in':autoFit=false;zoom=Math.min(2.5,zoom+0.1);render();break;
      case 'zoom-out':autoFit=false;zoom=Math.max(0.4,zoom-0.1);render();break;
      case 'zoom-reset':autoFit=false;zoom=1;panX=0;panY=0;render();break;
      case 'export':exportLog();break;
      case 'restart':if(!started||confirm('重新开始会结束当前Run，确定吗？')){started=false;help=false;queue=null;render();}break;
      case 'restart-now':started=false;help=false;queue=null;render();break;
      case 'day-open':daySub=el.dataset.which as 'shop'|'recruit'|'archive';render();break;
      case 'day-back':daySub=null;render();break;
      case 'day-heal':send({type:'healBuilding'});break;
      case 'day-end':daySub=null;send({type:'endDay'});break;
      case 'dev-day':send({type:'devJumpDay'});break;
      case 'dev-gold':send({type:'devGold'});break;
    }
  }));
  app.querySelectorAll<HTMLElement>('[data-card]').forEach(el=>{
    const id=el.dataset.card!;
    el.addEventListener('mouseenter',()=>{
      if(dragging||busy||!state.cards[id])return;
      if(el.dataset.context==='hand'&&state.phase.kind==='playing'){
        const legal=new Set(legalTargets(state,id));app.querySelectorAll<HTMLElement>('[data-cell]').forEach(c=>c.classList.toggle('legal',legal.has(c.dataset.cell!)));
      }
    });
    el.addEventListener('mouseleave',()=>{
      if(dragging)return;if(state.phase.kind==='playing')app.querySelectorAll('.board-cell.legal').forEach(c=>c.classList.remove('legal'));
    });
    el.addEventListener('contextmenu',e=>{e.preventDefault();hovered=id;showDetail(id);});
    el.addEventListener('click',()=>{clearDetail();if(el.dataset.context==='viewer'){showDetail(id);return;}if(el.dataset.context==='hand'||state.phase.kind==='choice'||state.phase.kind==='target'||state.phase.kind==='discard')chooseCard(id);else showDetail(id);});

  });
  app.querySelectorAll<HTMLElement>('[data-cell]').forEach(el=>{
    const id=el.dataset.cell!;
    el.addEventListener('click',()=>{if(suppressClick)return;clearDetail();if(notePen&&state.phase.kind==='playing'){if(!state.board.some(c=>c.id===id&&c.present))return;if(notePen==='clear')delete notes[noteKey(id)];else notes[noteKey(id)]=notePen;render();return;}if(state.phase.kind==='target'||state.phase.kind==='choice')send({type:'target',targetId:id});else showBoardDetail(id);});
    el.addEventListener('contextmenu',e=>{e.preventDefault();if(!dragging&&!busy)showBoardDetail(id);});

  });
  app.querySelectorAll<HTMLElement>('[data-retire]').forEach(el=>el.addEventListener('click',()=>{
    const id=el.dataset.retire!;if(confirm(`确定永久退役「${cardName(state,id)}」？`))send({type:'retire',cardId:id});
  }));
  app.querySelectorAll<HTMLElement>('[data-growth]').forEach(el=>el.addEventListener('click',()=>send({type:'grow',choice:el.dataset.growth as 'block'|'round'|'health'})));
  const viewport=app.querySelector<HTMLElement>('.board-viewport');
  let panStart:{x:number;y:number;px:number;py:number}|null=null;
  viewport?.addEventListener('pointerdown',e=>{
    if(e.button!==0||document.body.classList.contains('casting')||((e.target as HTMLElement).closest('[data-cell]')&&(state.phase.kind==='target'||state.phase.kind==='choice'||!!(e.target as HTMLElement).closest('.occupied,.archive'))&&!e.altKey))return;
    clearDetail();panStart={x:e.clientX,y:e.clientY,px:panX,py:panY};suppressClick=false;
    viewport.setPointerCapture(e.pointerId);viewport.classList.add('panning');e.preventDefault();
  });
  viewport?.addEventListener('pointermove',e=>{
    if(!panStart)return;
    const dx=e.clientX-panStart.x,dy=e.clientY-panStart.y;
    if(Math.abs(dx)+Math.abs(dy)>4){suppressClick=true;autoFit=false;}
    panX=panStart.px+dx;panY=panStart.py+dy;
    const grid=viewport.querySelector<HTMLElement>('.board-grid')!;
    grid.style.transform=`translate(${panX}px,${panY}px) scale(${zoom})`;
  });
  const stopPan=()=>{panStart=null;viewport?.classList.remove('panning');setTimeout(()=>suppressClick=false,0);};
  viewport?.addEventListener('pointerup',stopPan);viewport?.addEventListener('pointercancel',stopPan);
  app.querySelector('.board-viewport')?.addEventListener('wheel',e=>{
    if(e instanceof WheelEvent){e.preventDefault();autoFit=false;zoom=Math.max(0.4,Math.min(2.5,zoom+(e.deltaY<0?0.05:-0.05)));render();}
  },{passive:false});
  app.querySelectorAll<HTMLElement>('[data-activate]').forEach(el=>el.addEventListener('click',()=>send({type:'activate',cardId:el.dataset.activate!})));
  app.querySelectorAll<HTMLElement>('.modal-backdrop').forEach(el=>el.addEventListener('click',e=>{if(e.target===el)closeTop();}));
  app.querySelector<HTMLElement>('.modal-backdrop .close')?.focus();


}
function explainKeyword(target:EventTarget|null):boolean {
 const el=target instanceof Element?target.closest<HTMLElement>('[data-keyword]'):null;if(!el)return false;
 const k=el.dataset.keyword!,entry=keywords[k];if(!entry)return false;
 keywordOpen=k;document.querySelector('.keyword-backdrop')?.remove();
 const layer=document.createElement('div');layer.className='keyword-backdrop';
 layer.innerHTML=`<section class="keyword-explanation" role="dialog" aria-modal="true" aria-label="${esc(k)}释义"><button class="close" data-close-keyword aria-label="关闭关键词释义">×</button><h3>${token(k)}</h3><p>${esc(entry.help)}</p></section>`;
 layer.addEventListener('click',e=>{if(e.target===layer||(e.target as Element).closest('[data-close-keyword]'))closeTop();});document.body.append(layer);layer.querySelector<HTMLElement>('button')?.focus();return true;
}
app.addEventListener('click',e=>{
 const el=e.target as Element;
 if(explainKeyword(el)){e.stopPropagation();return;}
 if(el.closest('[data-close-detail]')||el.matches('[data-dismiss="detail"]')){closeTop();scheduleOpening();return;}
 const activate=el.closest<HTMLElement>('[data-field-activate]');if(activate){const id=activate.dataset.fieldActivate!;clearDetail();chooseCard(id);return;}
 const stage=el.closest<HTMLElement>('[data-view-stage],[data-stage]');if(stage&&detail)selectDetailStage(document.querySelector('#detail-host')!,detail,Number(stage.dataset.viewStage??stage.dataset.stage) as Stage);
});
app.addEventListener('pointerover',e=>{const el=(e.target as Element).closest<HTMLElement>('[data-stage]');if(el&&detail&&!el.contains(e.relatedTarget as Node))selectDetailStage(document.querySelector('#detail-host')!,detail,Number(el.dataset.stage) as Stage);});
app.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&explainKeyword(e.target)){e.preventDefault();e.stopPropagation();}});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.preventDefault();closeTop();tutorial.stop();scheduleOpening();}
 if(e.key==='Tab'){
  const modal=document.querySelector('.keyword-explanation')??document.querySelector('.detail-modal')??document.querySelector('.modal');if(!modal)return;
  const nodes=Array.from(modal.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]'));const first=nodes[0],last=nodes[nodes.length-1];
  if(e.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){e.preventDefault();last?.focus();}
  else if(!e.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){e.preventDefault();first?.focus();}
 }
});
installCardDrag(app,{state:()=>state,send,close:clearDetail,toast,enabled:()=>started&&!busy&&!document.querySelector('.modal-backdrop,.detail-backdrop,.keyword-backdrop')});
window.addEventListener('resize',()=>{if(started&&autoFit)fitBoard();});
render();
