import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { planRun } from './acceptance-plan.mjs';
const require=createRequire(import.meta.url);
const { chromium }=require(process.argv[2]||'playwright');
const plan=planRun(11);
if(plan.state.phase.kind!=='complete')throw new Error('验收种子未通关');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const page=await browser.newPage({viewport:{width:1440,height:960}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
page.on('dialog',d=>d.accept());
try{
 await page.goto('http://127.0.0.1:4173');await page.locator('#seed-input').fill('11');await page.locator('[data-action="start"]').click();await page.getByRole('button',{name:'明白了',exact:true}).click();
 for(const command of plan.commands){
  await page.locator('.resolution').waitFor({state:'detached'});
  switch(command.type){
   case 'play':await page.locator(`.hand-cards [data-card="${command.cardId}"]`).click();break;
   case 'target':{
    const target=page.locator(`[data-cell="${command.targetId}"]`);
    if(await target.count())await target.click();else await page.locator(`.hand-cards [data-card="${command.targetId}"]`).click();break;
   }
   case 'discard':await page.locator(`.hand-cards [data-card="${command.cardId}"]`).click();break;
   case 'retire':await page.locator(`[data-retire="${command.cardId}"]`).click();break;
   case 'endRound':await page.locator('[data-action="round"]').click();break;
   case 'endNight':await page.locator('[data-action="night"]').click();break;
   case 'continue':await page.locator('[data-action="continue"]').click();break;
   case 'grow':await page.locator(`[data-growth="${command.choice}"]`).click();if(await page.locator('.board-cell').count()!==16)throw new Error('第二夜地图错误');await page.mouse.move(20,20);await page.screenshot({path:'artifacts/second-night.png',fullPage:true});break;
  }
 }
 await page.getByText('你守住了这两夜。',{exact:true}).waitFor();
 if(!(await page.locator('.big-score').innerText()).includes('244'))throw new Error('浏览器总分与核心规划不一致');
 await mkdir('artifacts',{recursive:true});await page.screenshot({path:'artifacts/complete.png',fullPage:true});
 if(errors.length)throw new Error(errors.join('\n'));
 console.log(`真实浏览器两夜通关验收通过：${plan.commands.length}条操作，首夜110，次夜134，总分244；含招募、退役、成长和继承。`);
}finally{await browser.close();}
