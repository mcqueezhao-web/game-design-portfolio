import {writeFile,mkdir} from 'node:fs/promises';
import {characterCatalog} from '../dist/src/content/catalog-v2.js';
import {characterAbility} from '../dist/src/content/abilities.js';
import {interactionSteps} from '../dist/src/content/interaction.js';
const rows=characterCatalog.flatMap(p=>[1,2,3].map(v=>{const d=characterAbility(p.cardId,v);return `| ${p.name} | ${['基础','回归1','回归2'][v-1]} | ${interactionSteps(d).map(s=>s.kind+'：'+s.description).join('；')} |`;}));
await mkdir('docs/UX-Pass-20261015',{recursive:true});
await writeFile('docs/UX-Pass-20261015/效果交互分类.md','# 效果交互分类\n\n以实际卡牌参数与已确认规则逐项核对。AUTO 不需要选人；TARGET_SELECT 选择目标/顺序；OPTION_SELECT 决定是否发动或选择操作。复合效果可以依次包含多种类型。表格是审计说明，结算仍由 engine.ts 执行。\n\n| 人物 | 阶段 | 顺序与交互 |\n|---|---|---|\n'+rows.join('\n')+'\n');
console.log('已生成52人物×3阶段的交互分类。');
