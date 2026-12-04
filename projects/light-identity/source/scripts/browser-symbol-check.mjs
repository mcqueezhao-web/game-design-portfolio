import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.argv[2]);
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{const page=await browser.newPage({viewport:{width:1280,height:1000}});await page.goto('http://127.0.0.1:4173');await page.locator('[data-action="help"]').click();assert.equal(await page.locator('.symbol-grid [data-keyword]').count(),16);await page.locator('.symbol-grid [data-keyword="站场"]').click();assert.ok(!(await page.locator('.keyword-explanation').innerText()).includes('调查警员'));await page.locator('.symbol-reference').screenshot({path:'artifacts/keyword-symbols.png'});console.log('16项符号速查与概念点击解释通过。');}finally{await browser.close();}
