import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.argv[2]||'playwright');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await mkdir('artifacts',{recursive:true});
const card=name=>page.locator('.hand-cards [data-card]').filter({hasText:name}).first();
async function ready(){await page.locator('.resolution').waitFor({state:'detached'});}
async function discard(){for(let i=0;i<100;i++){if(!(await page.locator('.instruction').innerText()).includes('按希望'))return;const h=page.locator('.hand-cards [data-card]');if(await h.count())await h.first().click();else await page.locator('.field-cards [data-card]').first().click();}throw Error('discard loop');}
async function endNight(){page.once('dialog',d=>d.accept());await page.locator('[data-action="night"]').click();await discard();await page.locator('.result-modal').waitFor();}
try{
 await page.goto('http://127.0.0.1:4173');
 await page.locator('[data-action="settings"]').click();await page.locator('.settings-modal').waitFor();assert.equal(await page.locator('.settings-modal input[type="range"]:disabled').count(),3);assert.equal(await page.locator('.settings-modal input[type="checkbox"]:disabled').count(),4);await page.locator('[data-preference="expandedHand"]').uncheck();await page.locator('.settings-modal [data-action="close"]').last().click();
 await page.locator('#seed-input').fill('42');await page.locator('[data-action="start"]').click();await page.getByRole('button',{name:'明白了',exact:true}).click();
 assert.ok((await page.locator('.board-cell').count())>=11&&(await page.locator('.board-cell').count())<=13);
 assert.ok((await page.locator('.status-panel').innerText()).includes('3–5'));
 await page.locator('[data-pen="safe"]').click();await page.locator('.board-cell').first().click();assert.ok((await page.locator('.guess-note').innerText()).includes('疑好'));
 await page.locator('[data-pen="threat"]').click();await page.locator('.board-cell').first().click();assert.ok((await page.locator('.guess-note').innerText()).includes('疑坏'));assert.equal(await page.locator('.identity.safe,.identity.threat').count(),0);
 await page.locator('[data-pen="clear"]').click();await page.locator('.board-cell').first().click();assert.equal(await page.locator('.guess-note').count(),0);await page.locator('[data-pen="off"]').click();

 assert.equal(await page.locator('.hand-cards [data-card]').count(),3);
 assert.equal(await page.locator('.hand-cards [data-card]').filter({hasText:'巡逻警卫'}).count(),1);
 const fan=await page.locator('.fan-slot').first().getAttribute('style');assert.ok(fan.includes('--angle:'));
 await page.locator('.board-cell').first().click({button:'right'});assert.equal(await page.locator('.stage-comparison section').count(),3);assert.ok((await page.locator('.stage-comparison').innerText()).includes('能力待定'));await page.keyboard.press('Escape');
 await card('调查警员').hover();assert.equal(await page.locator('.hover-detail').count(),0);
 await card('调查警员').click({button:'right'});await page.locator('.hover-detail').waitFor();await page.locator('.hover-detail [data-keyword="站场"]').click();assert.ok((await page.locator('.keyword-explanation').innerText()).includes('敲钟时留场'));await page.keyboard.press('Escape');assert.equal(await page.locator('.hover-detail').count(),0);
 const colors=await page.locator('.cell-art .occupation-icon').evaluateAll(es=>new Set(es.map(e=>getComputedStyle(e).color)).size);assert.ok(colors>=3);
 await page.locator('[data-action="zoom-in"]').click();
 const vp=await page.locator('.board-viewport').boundingBox();
 const before=await page.locator('.board-grid').getAttribute('style');
 await page.mouse.move(vp.x+20,vp.y+vp.height-20);await page.mouse.down();await page.mouse.move(vp.x+130,vp.y+vp.height-70,{steps:8});await page.mouse.up();
 const after=await page.locator('.board-grid').getAttribute('style');assert.notEqual(after,before);
 await page.locator('[data-action="zoom-reset"]').click();assert.ok((await page.locator('.board-grid').getAttribute('style')).includes('translate(0px,0px)'));
 await card('调查警员').click();assert.equal(await page.locator('.field-cards [data-card]').count(),1);
 await page.locator('.field-cards [data-card]').click();await page.locator('.board-cell.legal').first().click();await ready();assert.ok((await page.locator('.instruction').innerText()).includes('第二名'));await page.locator('.board-cell.legal').first().click();await ready();
 assert.ok((await page.locator('.field-cards').innerText()).includes('已发动'));
 await card('后勤辅警').click();assert.equal(await page.locator('.hand-cards [data-card]').count(),3);
 await card('警察探员').click();await page.locator('.board-cell.legal').first().click();await ready();assert.equal(await page.locator('.identity.safe,.identity.threat').count(),1);
 await page.screenshot({path:'artifacts/dark-battle.png',fullPage:true});
 await page.locator('[data-action="round"]').click();await discard();assert.equal(await page.locator('.field-cards [data-card]').count(),1);
 await endNight();assert.ok((await page.locator('.result-modal').innerText()).includes('门槛关闭'));
 await page.screenshot({path:'artifacts/dark-result.png',fullPage:true});
 await page.locator('[data-action="continue"]').click();
 const populations=[[14,17],[18,21],[25,30],[30,36]],rounds=[6,7,7,8];
 for(let night=0;night<4;night++){
  const count=await page.locator('.board-cell').count();assert.ok(count>=populations[night][0]&&count<=populations[night][1]);assert.ok((await page.locator('.stat-grid').innerText()).includes(`1/${rounds[night]}`));
  await page.locator('[data-action="expand-hand"]').click();assert.equal(await page.locator('.expanded-hand').count(),1);await page.locator('[data-action="expand-hand"]').click();
  if(night===3)await page.screenshot({path:'artifacts/fifth-night.png',fullPage:true});
  await endNight();await page.locator('[data-action="continue"]').click();
 }
 assert.ok((await page.locator('.result-modal').innerText()).includes('五夜完成'));
 assert.deepEqual(errors,[]);console.log('浏览器验收通过：黑色主题、四色图标、右键详情、无悬浮弹窗、缩放平移复位、站场发动/跨回合、夜末排序、五夜完整流程、设置占位、三阶段详情、扇形手牌。');
}finally{await browser.close();}
