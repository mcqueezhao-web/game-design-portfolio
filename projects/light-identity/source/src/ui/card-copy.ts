import type { CardDefinition } from '../core/types.js';
import { icon } from './icons.js';
export const keywords:Record<string,{icon:string;help:string}>={
 '遗言':{icon:'kw-deathrattle',help:'角色被击杀或驱逐后触发的效果；具体结果按牌面说明结算。'},
 '抵抗':{icon:'kw-resistance',help:'角色的抵抗每层阻止一次击杀；不阻止驱逐或招募，本夜结束清除。'},
 '使用':{icon:'kw-use',help:'打出时触发并结算的效果。'},
 '站场':{icon:'kw-field',help:'打出后进入玩家站场区，敲钟时留场，夜末按选择的顺序弃置。'},
 '持续':{icon:'kw-continuous',help:'在指定区域期间持续生效，离开该区域后失效。'},
 '登场':{icon:'kw-arrival',help:'角色生成并进入棋盘时触发的效果。'},
 '保护':{icon:'shield',help:'保护人物本夜不能被击杀、驱逐、招募或交换身份。夜末按身份结算并离场。'},
 '查验':{icon:'kw-inspect',help:'揭露目标的当前身份，不自动显示线索数字。'},
 '招募':{icon:'kw-recruit',help:'将安全人物纳入玩家队伍并获得对应卡牌；招募威胁会失败并受到伤害。'},
 '击杀':{icon:'kw-kill',help:'使目标死亡并离场；死亡人物本局不再回归。'},
 '退役':{icon:'kw-retire',help:'本版本已取消退役：牌组无上限，用夜末维护阶段驱逐来构筑。'},
 '驱逐':{icon:'kw-banish',help:'将目标移出当前区域，不视为死亡，也不主动揭露身份。'},
 '标记':{icon:'kw-mark',help:'显示目标格的实时线索数字，不揭露人物身份。'},
 '抽牌':{icon:'kw-draw',help:'从抽牌堆依序将指定数量的卡牌加入手牌。'},
 '弃牌':{icon:'kw-discard',help:'将指定卡牌放入弃牌队列。'},
 '身份':{icon:'kw-identity',help:'人物当下所属的隐藏身份，与职业和卡牌颜色独立。'},
 '威胁':{icon:'kw-threat',help:'属于坏人阵营的身份。'},
 '安全':{icon:'kw-safe',help:'属于好人阵营的身份。'},
 '+x分':{icon:'kw-score',help:'本版本暂停计分：分数仅作参考，胜负看生命与五夜通关。'},
};
function esc(t:string):string{return t.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
export function token(k:string,interactive=false):string{return `<span class="rule-token" title="${k}" aria-label="${k}" ${interactive?`data-keyword="${k}" role="button" tabindex="0"`:''}>${icon(keywords[k]!.icon)}<span class="keyword-label">${esc(k)}</span></span>`;}
export function timingLabel(d:CardDefinition):string{return [d.timing==='continuous'?'持续':d.timing==='field'?'站场':'使用',d.arrivalCount?'登场':''].filter(Boolean).map(k=>token(k)).join(' ')+(d.deathrattle?' · '+token('遗言'):'');}
export function shortEffect(d:CardDefinition,interactive=false):string{
 const names=Object.keys(keywords).filter(k=>k!=='+x分').sort((a,b)=>b.length-a.length);
 const pattern=new RegExp('(?:[+＋]\\s*\\d+\\s*分)|'+names.join('|'),'g');
 const text=esc(d.description)
  .replace(/(\d+)\s*[*×]\s*/g,(full,n,offset,whole)=>{
   const after=whole.slice(offset+full.length).split(/[，。；]/)[0];
   return n+(/^(?:牌|手牌|弃牌|其他手牌)/.test(after)?'张':'名');
  })
  .replace(/抽\s*(\d+)\s*张\s*牌/g,'抽牌 $1张')
  .replace(/弃(?:置)?\s*(\d+)\s*张\s*牌/g,'弃牌 $1张');
 return text.replace(pattern,k=>/^[+＋]/.test(k)?`<span class="score-token">+${k.replace(/\D/g,'')}${token('+x分',interactive).replace('>+x分<','>分<')}</span>`:token(k,interactive));
}

const rarityNames:Record<string,string>={common:'普通',elite:'史诗',legend:'传说',epic:'史诗',legendary:'传说'};
/** 稀有度徽章（只在 R6 牌池下显示） */
export function rarityBadge(rarity?:string):string{
 return rarity&&rarityNames[rarity]?`<span class="rarity-badge ${rarity}" aria-label="稀有度${rarityNames[rarity]}">${rarityNames[rarity]}</span>`:'';
}
export function stageBadge(stage:number):string{return stage>1?`<span class="return-badge" aria-label="回归${stage-1}">R${stage-1}</span>`:'';}
