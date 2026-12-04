import { characterCatalog } from './catalog-v2.js';
import type { CardDefinition, Stage } from '../core/types.js';

// Executable parameters are explicit; card text is never interpreted as code.
export function characterAbility(id: string, version: Stage): CardDefinition {
 const p=characterCatalog.find(p=>p.cardId===id);
 if(!p)throw new Error(`未知人物定义：${id}`);
 const n=version-1;
 const d:CardDefinition={id,name:p.name,color:p.color,description:p.texts[n]!.text,
  version,effect:'mark',target:'any',timing:'use',count:1};
 const field=(active=false)=>{d.timing='field';d.active=active;};
 const trigger=(event:NonNullable<CardDefinition['trigger']>,limit?:number,scope:'night'|'round'='round')=>{
  field();d.trigger=event;d.triggerLimit=limit;d.triggerScope=scope;
 };
 switch(id){
  case 'assassin':d.effect='swap';d.swapAdjacent=version===1;break;
  case 'soldier':d.effect='protect';d.target=version===3?'any':'known';d.count=2;d.upto=true;break;
  case 'hunter':d.effect='kill';d.deathrattle=true;if(version>1)field(true);break;
  case 'bodyguard':d.effect='protect';d.clueAbove=2;d.bonusDraw=1;break; // 去得分：保护成功→摸1张
  case 'watch':d.effect='protect';d.target='safe';d.all=true;break;
  case 'warrior':d.effect='kill';d.targetColor='red';d.bonusDraw=1;break; // 去得分：击杀后→摸1张
  case 'butcher':d.effect=version===2?'recruit':'kill';d.target=version===2?'safe':version===1?'threat':'known';break;
  case 'inquisitor':d.effect='kill';d.target='unknown';d.bonusMark=1;break; // 去得分：击杀后标记该格邻域
  case 'boss':field(true);d.effect='protect';d.cost=version===3?1:2;d.count=version===1?1:2;d.upto=true;break;
  case 'bounty-hunter':d.effect='kill';d.target='threat';d.count=version===3?2:1;d.upto=true;if(version>1)field(true);break;
  case 'protector':trigger('safeInspect',1,version===1?'night':'round');d.effect='protect';break;
  case 'ronin':d.effect='protect';d.target='known';d.arrival='revealSafe';d.arrivalCount=version;break;
  case 'old-patrol':case 'old-noble':case 'old-charlatan':case 'old-gentleman':
   d.timing='continuous';d.count=id==='old-gentleman'?version+1:version;d.deathrattle=true;
   if(id==='old-patrol')d.description=d.description.replace('遗言：','不驱逐本次查验事件刚公开身份的目标。遗言：');
   break;
  case 'thief':d.effect='draw';d.drawCount=version===1?2:3;break;
  case 'porter':d.effect='drawBonus';d.drawCount=2;break;
  case 'clockmaker':trigger('refill');d.effect='draw';d.drawCount=version===1?1:2;break;
  case 'driver':d.effect='recover';d.targetZones=['discard'];break;
  case 'banker':d.effect='banish';d.targetZones=['hand'];d.drawCount=version-1;break;
  case 'dispatcher':d.effect='schedule';d.count=version+2;break;
  case 'artisan':d.effect='schedule';d.count=1;d.bonusDraw=1;break; // 去得分：重排后→摸1张
  case 'merchant':trigger('protect');d.effect='draw';d.drawCount=version===3?2:1;break;
  case 'third':trigger('safeInspect',1,version===1?'night':'round');d.effect='draw';d.drawCount=version===3?2:1;
   d.description=d.description.replace('查验成功','查验安全');break;
  case 'entrepreneur':trigger('recruit',1,version===1?'night':'round');d.effect='draw';d.drawCount=version===3?2:1;break;
  case 'nomad':d.effect='draw';d.drawCount=1;d.arrival='exchange';d.arrivalCount=version;break;
  case 'travelling-merchant':d.effect='draw';d.drawCount=1;d.arrival='draw';d.arrivalCount=[1,3,5][n];break;
  case 'ranger':d.effect='inspect';d.target='unknown';d.clueBelow=2;d.count=version===1?2:3;d.upto=true;break;
  case 'oracle':trigger('roundEnd');d.effect='mark';d.count=version;break; // 去得分：钟末→标记N格
  case 'diviner':d.effect='inspect';d.target='unknown';break;
  case 'tarot':d.effect='mark';d.count=version;if(version===3)field(true);break;
  case 'assistant':d.effect='mark';d.neighborCount=version+1;break;
  case 'cartographer':d.effect='mark';d.count=2;break;
  case 'prophet':d.effect='inspect';d.target='unknown';d.neighborCount=2;break;
  case 'investigator':d.effect='inspect';d.target='unknown';d.bonusMark=1;break; // 去得分：查验后标记该格数字
  case 'priest':trigger('safeInspect');d.effect='draw';d.drawCount=1;break; // 去得分：查验到安全→摸1张
  case 'sister':trigger('draw');d.effect='draw';d.drawCount=version===3?2:1;break; // 去得分：抽牌时额外摸牌
  case 'second':trigger('protect');d.effect='inspect';d.target='unknown';d.count=version===1?1:2;break;
  case 'tamer':d.effect='inspect';d.target='unknown';d.arrival='mark';d.arrivalCount=[1,2,4][n];break;
  case 'judge':d.effect='schedule';break;
  case 'shepherd':d.effect='banish';d.targetZones=['hand'];d.count=version;break;
  case 'villager':d.effect='recruit';d.target='unknown';d.bonusDraw=1;break; // 去得分：招募后→摸1张
  case 'reporter':d.effect='purge';d.targetZones=['discard'];d.count=version===1?1:2;d.upto=version>1;break;
  case 'councillor':d.effect='recruit';break;
  case 'gang-leader':d.effect='recruit';d.target='unknown';d.count=2;d.upto=true;break;
  case 'officer':d.effect='banish';d.targetZones=['draw'];if(version>1)field(true);break;
  case 'speaker':d.effect='banish';d.target='threat';d.count=2;d.arrival='threat';d.arrivalCount=version;break;
  case 'younger-sister':trigger('safeInspect',version===3?undefined:version);d.effect='recruit';d.target='safe';break;
  case 'messenger':trigger('recruit');d.effect='recover';break;
  case 'elder':field(true);d.effect='recruit';break;
  case 'constable':d.effect='recruit';d.arrival='expel';d.arrivalCount=version;break;
  default:throw new Error(`尚未映射人物：${id}`);
 }
 return d;
}
export const stageDefinitions=Object.fromEntries(characterCatalog.map(p=>[p.cardId,{
  2:characterAbility(p.cardId,2),3:characterAbility(p.cardId,3),
}]));
