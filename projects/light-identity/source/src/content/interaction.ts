import type {CardDefinition} from '../core/types.js';
export type InteractionKind='AUTO'|'TARGET_SELECT'|'OPTION_SELECT';
export interface InteractionStep {kind:InteractionKind;description:string;}
/** Audit metadata only: the engine remains the sole authority for resolving effects. */
export function interactionSteps(d:CardDefinition):InteractionStep[]{
 const steps:InteractionStep[]=[];
 if(d.arrival){
  const auto=['draw','revealSafe','revealSafeNeighbors','safeify','threat'].includes(d.arrival);
  steps.push({kind:auto?'AUTO':'TARGET_SELECT',description:'登场：'+(({draw:'抽牌',revealSafe:'随机揭露安全',revealSafeNeighbors:'直接查验相邻安全',safeify:'相邻角色身份变安全',threat:'随机改变周围身份',mark:'选择相邻标记目标',exchange:'依次选择交换双方',expel:'选择可选驱逐牌（可零张）'} as Record<string,string>)[d.arrival]??'选择目标')});
 }
 if(d.timing==='continuous')steps.push({kind:'AUTO',description:'持续触发；按已确认范围随机处理'});
 else if(d.trigger){
  if(['priest','sister','oracle','clockmaker'].includes(d.id))steps.push({kind:'AUTO',description:'满足条件时自动结算'});
  else{
   steps.push({kind:'OPTION_SELECT',description:'可以发动：选择发动或跳过'});
   if(['protector','second'].includes(d.id))steps.push({kind:'TARGET_SELECT',description:'选择合法目标'});
   else steps.push({kind:'AUTO',description:'发动后处理指定对象或抽牌'});
   if(d.version===3&&['merchant','third','entrepreneur'].includes(d.id))steps.push({kind:'TARGET_SELECT',description:'选择弃牌'});
  }
 }else{
  if(d.id==='elder'&&(d.version??1)>1)steps.push({kind:'OPTION_SELECT',description:'选择招募或驱逐'});
  if(d.cost)steps.push({kind:'TARGET_SELECT',description:'选择支付费用的手牌'});
  steps.push({kind:d.all||['draw','drawBonus'].includes(d.effect)?'AUTO':'TARGET_SELECT',description:d.all?'处理全部合法目标':['draw','drawBonus'].includes(d.effect)?'抽牌或下次抽牌增益':'选择目标、顺序或配对'});
  if(d.id==='thief')steps.push({kind:'TARGET_SELECT',description:'抽牌后选择弃牌'});
  if(d.repeatInspect)steps.push({kind:'OPTION_SELECT',description:'成功后选择是否重复'});
 }
 if(d.deathrattle)steps.push({kind:'AUTO',description:d.id==='hunter'?'遗言随机击杀':'遗言禁止本时段继续出牌'});
 return steps;
}
