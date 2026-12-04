import type { CardDefinition, Color, Effect, PersonTemplate } from '../core/types.js';
import { characterCatalog } from './catalog-v2.js';
import { characterAbility } from './abilities.js';
import { whiteModelCards } from './white-model.js';
import { r6CardDefinitions, r6People } from './cards-r6.js';
export const startingDeck=['verdict','detective','survey','recruitment','logistics'];
export const cardDefinitions:Record<string,CardDefinition>={
 verdict:{id:'verdict',name:'警长决断',color:'red',effect:'kill',target:'any',modes:['kill','protect'],description:'使用：选择击杀或保护1名角色。'},
 patrol:{id:'patrol',name:'警卫',color:'red',effect:'protect',target:'known',description:'使用：保护1名已知角色。'},
 detective:{id:'detective',name:'警探',color:'green',effect:'inspect',target:'unknown',description:'使用：查验1名角色。'},
 survey:{id:'survey',name:'调查警员',color:'green',effect:'mark',target:'any',description:'使用：标记2名相邻角色。'},
 recruitment:{id:'recruitment',name:'便衣警察',color:'blue',effect:'recruit',target:'known',description:'使用：招募1名已知角色。'},
 logistics:{id:'logistics',name:'后勤辅警',color:'yellow',effect:'draw',target:'any',drawCount:2,description:'使用：抽2张牌。'},
 ...whiteModelCards,
 ...Object.fromEntries(characterCatalog.map(p=>[p.cardId,characterAbility(p.cardId,1)])),
};
let catalogMode:'legacy'|'r6'='legacy';
export function setCatalogMode(mode:'legacy'|'r6'):void{catalogMode=mode;}
export function catalogModeNow():'legacy'|'r6'{return catalogMode;}
/** 按当前角色池解析卡牌定义：R6 优先（游戏），否则旧 52 模板（测试/旧诊断）。 */
export function defFor(id:string):CardDefinition|undefined{
 return catalogMode==='r6'?(r6CardDefinitions[id]??cardDefinitions[id]):cardDefinitions[id];
}
export const people:PersonTemplate[]=characterCatalog.map(({id,name,color,cardId})=>({id,name,color,cardId}));
/** 正式对局使用的角色池（R6 牌表：36 模板 / 88 实体）。`people` 仅保留给旧测试与旧诊断。 */
export const playablePeople:PersonTemplate[]=r6People;
export const personById=Object.fromEntries([...people,...playablePeople].map(p=>[p.id,p])) as Record<string,PersonTemplate>;
export const colorNames:Record<Color,string>={green:'调查',red:'处置',blue:'招募',yellow:'运营'};
export const effectNames:Record<Effect,string>={heal:'回复',refillDraw:'刷新并抽牌',discardDraw:'弃牌换抽',yellowToTop:'黄牌置顶',doubleNext:'效果翻倍',mark:'标记',inspect:'查验',kill:'击杀',banish:'驱逐',recruit:'招募',protect:'保护',schedule:'调度',draw:'抽牌',swap:'交换身份',recover:'回收',purge:'驱逐卡牌',block:'抵挡',drawBonus:'抽牌增益',refill:'回库抽牌',retire:'退役'};
export const timingNames={use:'使用',field:'站场',continuous:'持续'};
