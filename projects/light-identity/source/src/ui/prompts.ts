import type {RunState,CardDefinition,CardZone} from '../core/types.js';
import {definition} from '../core/queries.js';
import {effectNames} from '../content/cards.js';
export const zoneLabels:Record<CardZone,string>={board:'BOARD / 棋盘',hand:'HAND / 手牌',draw:'DRAW PILE / 牌库',discard:'DISCARD / 弃牌堆',field:'FIELD / 站场'};
export interface ActionPrompt {source:string;action:string;instruction:string;zones:CardZone[];step?:string;}
function conditions(d:CardDefinition):string {
 const labels={any:'任意',unknown:'身份未知',known:'身份已知',safe:'安全',threat:'威胁',marked:'已标记'};
 return labels[d.target]+(['kill','banish','recruit','protect','swap'].includes(d.effect)?'未受保护、':'')+
 (d.targetColor?({red:'红',green:'绿',blue:'蓝',yellow:'黄'}[d.targetColor])+'色、':'')+
 (d.clueBelow!==undefined?`已标记且数字＜${d.clueBelow}、`:'')+(d.clueAbove!==undefined?`已标记且数字＞${d.clueAbove}、`:'');
}
export function abilityPrompt(d:CardDefinition,count=d.count??1):ActionPrompt {
 const zones=d.targetZones??['board'];
 const extra=d.id==='driver'?'非黄色、':d.id==='reporter'?'非蓝色、':'';
 const unit=zones.every(z=>z==='board')?'名在场人物':'张卡牌';
 const instruction=`从${zones.map(z=>zoneLabels[z]).join(' / ')}选择${d.upto?'至多':''}${count}${unit}；条件：${conditions(d)+extra||'符合牌面范围、'}仅高亮对象可选。`;
 return {source:d.name,action:effectNames[d.effect],instruction,zones,
 step:d.effect==='swap'?'Step 1/3':d.id==='survey'||d.neighborCount?'Step 1/2':undefined};
}
export function actionPrompt(s:RunState):ActionPrompt|null {
 const p=s.phase;
 if(p.kind==='target')return abilityPrompt(definition(s,p.cardId));
 if(p.kind!=='choice')return null;
 const t=p.task,d=t.ability,base=d?abilityPrompt(d,p.max):null;
 const source=t.sourceName??d?.name??s.effectSource??'当前效果';
 const count=p.min===p.max?`${p.max}`:`${p.min}–${p.max}`;
 const zones=[...new Set(p.options.flatMap(id=>s.hand.includes(id)?['hand' as const]:s.draw.includes(id)?['draw' as const]:s.discard.includes(id)?['discard' as const]:s.field.includes(id)?['field' as const]:id.startsWith('cell-')?['board' as const]:[]))];
 const result:ActionPrompt={source,action:base?.action??'选择',instruction:base?.instruction??p.prompt,zones};
 const specs:Record<string,[string,string,string?]>={
  exchangeDrawPrompt:['交换',`从 HAND / 手牌依次选择 ${count} 张卡，与牌库卡按顺序交换原位置。`,'Step 1/2'],
  exchangeApply:['交换',`从 DRAW PILE / 牌库依次选择 ${count} 张卡，与上一阶段手牌一一交换原位置。`,'Step 2/2'],
  pairSecond:['标记',`从 BOARD / 棋盘选择 1 名在场人物，作为相邻标记对的第一名。`,'Step 1/2'],
  pairMark:['标记',`从 BOARD / 棋盘选择 1 名与第一名上下左右相邻的在场人物。`,'Step 2/2'],
  swapApply:['交换身份',`从 BOARD / 棋盘选择 1 名未受保护的另一人物${d?.swapAdjacent?'，必须与第一名上下左右相邻':''}；仅高亮对象可选。`,'Step 2/3'],
  killMany:['击杀',`从 BOARD / 棋盘选择 ${count} 名刚刚交换身份的在场人物。`,'Step 3/3'],
  markMany:['标记',`从 BOARD / 棋盘选择 ${count} 名与来源或前一步人物上下左右相邻的在场人物；不选择空格。`,t.sourceName?.includes('登场')?undefined:'Step 2/2'],
  payCost:['弃牌费用',`从 HAND / 手牌依次弃置 ${count} 张卡，支付保护费用。`,'Step 1/2'],
  discardSelected:['弃牌',`从 HAND / 手牌依次选择 ${count} 张卡，按选择顺序进入弃牌队列。`],
  discardScore:['弃牌得分',`从 HAND / 手牌选择 ${count} 张其他卡弃置，获得牌面分数。`],
  judgeDraw:['弃牌换抽',`从 HAND / 手牌依次选择 ${count} 张卡弃置，然后抽取等量牌；可选择零张。`],
  reorderDraw:['调整牌序',`从 DRAW PILE / 牌库顶部依次选择 ${count} 张卡，重排为所选顺序。`],
  purgeApply:['驱逐',`从${zones.map(z=>zoneLabels[z]).join(' / ')}选择 ${count} 张高亮卡，移出本局牌组，不视为死亡。`],
  elderMode:['选择动作','选择招募或驱逐；选择后再指定棋盘上的合法人物。','Step 1/2'],
  triggerAccept:['可选触发',`是否发动：${d?.description??p.prompt}；发动后${zones.length?'按高亮区域执行':'按牌面结算'}。`],
  repeatAccept:['再次发动',`是否再次执行：${d?.description??p.prompt}。`],
 };
 const spec=specs[t.kind];if(spec){[result.action,result.instruction,result.step]=spec;}
 if(t.kind==='applyMany'&&base){result.instruction=base.instruction.replace(`选择${d?.upto?'至多':''}${p.max}`,`选择 ${count}`);if(d?.cost||(d?.id==='elder'&&(d.version??1)>1))result.step='Step 2/2';else result.step=base.step;}
 if(t.kind==='applyMany'&&d?.effect==='swap')result.step='Step 1/3';
 return result;
}
export function promptText(p:ActionPrompt):string{return `${p.source}｜${p.action}${p.step?' · '+p.step:''}：${p.instruction}`;}
