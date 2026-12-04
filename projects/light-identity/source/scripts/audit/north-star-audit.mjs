// 北极星漂移检查器 · 无依赖
// 用法：node LightIdentity_WebDemo/scripts/audit/north-star-audit.mjs
//   （从仓库根运行亦可：node scripts/audit/north-star-audit.mjs，脚本会自己往上找仓库根）
// 检查两类孤儿：
//   1) 无主条款：文档里存在、但没有任何支柱解释它为什么存在的 D 条款 / R 章
//   2) 空头支柱：支柱下一条条款都没挂（说明它被改没了）
// 退出码：0 = 通过；1 = 发现孤儿（供 CI / 提交前钩子使用）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..'); // LightIdentity_WebDemo/scripts/audit -> 仓库根
const NS_FILE = path.join(repoRoot, '项目同步', 'north-star.v1.json');
const DECISIONS = path.join(repoRoot, '项目同步', '规则重推_决策记录.md');
const RULES = path.join(repoRoot, '项目同步', 'RULES_v3.0_真源.md');

function read(p) {
  if (!fs.existsSync(p)) fail(`缺少文件：${p}`);
  return fs.readFileSync(p, 'utf8');
}
function fail(msg) { console.error(`✗ ${msg}`); process.exit(2); }

const ns = JSON.parse(read(NS_FILE));
const decisionsText = read(DECISIONS);
const rulesText = read(RULES);

const wantD = ns.clauses.decisions;    // ["D01", ...]
const wantCh = ns.clauses.rulesChapters; // {"2":"P3", ...}

// 1) 实际存在的 D 条款（heading: ## D01 xxx）与 R 章（## §2 xxx / ### 2.x）
const haveD = [...decisionsText.matchAll(/^##\s+(D\d{2})\b/gm)].map(m => m[1]);
const haveCh = [...rulesText.matchAll(/^##\s+§?(\d+)[\s.、]/gm)].map(m => m[1]);

// 2) 反向：JSON 里声明了但文档里已消失的条款（被静默删除）
const missingInDoc = wantD.filter(d => !haveD.includes(d));

// 3) 无主条款：文档有、JSON 没挂支柱
const orphans = haveD.filter(d => !wantD.includes(d));
// 元信息章节不需要挂支柱：0 使用说明 / 1 一句话 / 11 变更记录
const META_CHAPTERS = new Set(['0', '1', '11']);
const mappedChapters = Object.keys(ns.mapping.rulesChapters || {});
const orphanChapters = haveCh.filter(c => !META_CHAPTERS.has(c) && !mappedChapters.includes(c));

// 4) 空头支柱
const pillarIds = ns.pillars.map(p => p.id);
const perPillar = Object.fromEntries(pillarIds.map(id => [id, []]));
for (const [d, pid] of Object.entries(ns.mapping.decisions || {})) {
  if (perPillar[pid]) perPillar[pid].push(d); else fail(`mapping.decisions 里 ${d} 指向未知支柱 ${pid}`);
}
const emptyPillars = pillarIds.filter(id => perPillar[id].length === 0);

// 5) 输出
console.log(`\n北极星 ${ns.version} · ${ns.pillars.length} 条支柱 · D 条款 ${haveD.length} 条 · R 章 ${haveCh.length} 章\n`);
for (const p of ns.pillars) {
  const list = perPillar[p.id];
  console.log(`${list.length ? '✓' : '✗'} ${p.id} ${p.name}  [${list.length} 条] ${list.join(' ') || '（空头支柱！）'}`);
}
const problems = [];
if (orphans.length) problems.push(`无主 D 条款（有条款没支柱）：${orphans.join(', ')}`);
if (orphanChapters.length) problems.push(`无主 R 章（有章节没支柱）：§${orphanChapters.join(', §')}`);
if (missingInDoc.length) problems.push(`账本声明但文档已消失的 D 条款：${missingInDoc.join(', ')}`);
if (emptyPillars.length) problems.push(`空头支柱（有支柱没条款）：${emptyPillars.join(', ')}`);

console.log('');
if (problems.length === 0) {
  console.log('✓ 无漂移迹象：每条条款都挂在支柱上，每条支柱都有条款支撑。');
  process.exit(0);
}
console.log('⚠ 发现孤儿，逐条问一句"这条服务于哪条支柱？"：');
for (const p of problems) console.log(`  - ${p}`);
process.exit(1);
