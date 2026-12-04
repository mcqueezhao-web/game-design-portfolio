// scripts/model/params.mjs — P0 对齐：从引擎 dist 生成参数快照 math/params-engine.json。
// 原则：模型参数一律从引擎读，不允许手工拷贝（审计结论：引擎是唯一权威）。
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const { rules } = await import(pathToFileURL(resolve(root, 'dist/src/config/rules.js')).href);
const { lifecycleRules } = await import(pathToFileURL(resolve(root, 'dist/src/config/lifecycle.js')).href);
const out = {
  generatedAt: new Date().toISOString(),
  source: ['dist/src/config/rules.js', 'dist/src/config/lifecycle.js'],
  rules,
  lifecycleRules,
};
const target = resolve(root, 'math/params-engine.json');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(out, null, 2));
console.log('params-engine.json written:', target);
