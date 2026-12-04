import { createRequire } from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.argv[2]||'playwright');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const page=await browser.newPage({viewport:{width:1440,height:960}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto('http://127.0.0.1:4173');await page.locator('#seed-input').fill('42');await page.locator('[data-action="start"]').click();await page.getByRole('button',{name:'明白了',exact:true}).click();
 await page.locator('.hand-cards [data-card]').filter({hasText:'后勤辅警'}).click();
 const source=page.locator('.hand-cards').getByRole('button',{name:/^警察探员：/});
 await source.dragTo(page.locator('.board-cell').first());
 await page.locator('.resolution').waitFor({state:'detached'});
 if(await page.locator('.identity.safe,.identity.threat').count()!==1)throw new Error('拖拽查验未生效');
 await page.locator('[data-action="round"]').click();
 const count=await page.locator('.hand-cards [data-card]').count();
 await page.locator('.hand-cards [data-card]').first().dragTo(page.locator('[data-drop-discard]'));
 if(await page.locator('.hand-cards [data-card]').count()!==count-1)throw new Error('拖拽弃牌未生效');
 while((await page.locator('.instruction').innerText()).includes('按希望'))await page.locator('.hand-cards [data-card]').first().click();
 if(errors.length)throw new Error(errors.join('\n'));
 console.log('原生鼠标拖拽验收通过：拖牌查验、拖入候班区排序、完成回合。');
}finally{await browser.close();}
