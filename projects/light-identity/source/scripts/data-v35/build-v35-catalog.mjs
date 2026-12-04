#!/usr/bin/env node
/**
 * F3 · V35/V36.1 数据契约构建器（只读源 CSV，输出规范化 JSON + 审计）
 *
 * 输入（权威源，不改动）：
 *   项目同步/inbox/2026-10-24/V36.1_验证包/01_V36_1_52人物156阶段_统一驱逐牌文.csv
 * 输出：
 *   项目同步/data/v35/catalog.v1.json   52 模板 × 3 阶段 = 156 段
 *   项目同步/data/v35/audit.v1.json     不变量校验结果
 *
 * 设计原则：本脚本只做「搬运 + 校验」，不做任何平衡裁决；冲突一律报出，不自动改。
 * 用法：node LightIdentity_WebDemo/scripts/data-v35/build-v35-catalog.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SRC = resolve(ROOT, '项目同步/inbox/2026-10-24/V36.1_验证包/01_V36_1_52人物156阶段_统一驱逐牌文.csv');
const OUT_DIR = resolve(ROOT, '项目同步/data/v35');

/** 最小 RFC4180 解析：支持引号包裹、"" 转义、CRLF */
function parseCsv(text) {
  const s = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 1; } else { inQuotes = false; }
      } else field += c;
      continue;
    }
    if (c === '"') { inQuotes = true; continue; }
    if (c === ',') { row.push(field); field = ''; continue; }
    if (c === '\r') continue;
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0].trim() !== ''));
}

const HEADER = ['ID', '颜色', '人物名', '稀有度', '单模板初始副本', '起手整名禁刷', '阶段', '本Run可获得', 'V36.1候选效果', 'V35原牌文', '设计定位', '牌文状态', '备注'];
const STAGES = ['Base', 'R1', 'R2'];
const RARITY_COPY = { 普通: 3, 史诗: 2, 传奇: 1 };
const RARITY_ORDER = ['普通', '史诗', '传奇'];

const problems = [];
const warn = (code, detail) => problems.push({ level: 'WARN', code, detail });
const fail = (code, detail) => problems.push({ level: 'ERROR', code, detail });

function main() {
  const rows = parseCsv(readFileSync(SRC, 'utf8'));
  const head = rows[0].map((h) => h.trim());
  const missing = HEADER.filter((h) => !head.includes(h));
  if (missing.length) fail('CSV_HEADER', `缺列: ${missing.join(',')}`);
  const idx = Object.fromEntries(HEADER.map((h) => [h, head.indexOf(h)]));
  const get = (row, name) => (idx[name] >= 0 ? (row[idx[name]] ?? '').trim() : '');

  const templates = new Map();
  let stageRows = 0;

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    const id = get(row, 'ID');
    if (!id) continue;
    stageRows += 1;
    const stage = get(row, '阶段');
    const rarity = get(row, '稀有度');
    const copyCap = Number(get(row, '单模板初始副本'));
    const starter = get(row, '起手整名禁刷') === '1';
    const obtainable = get(row, '本Run可获得') === '是';

    if (!STAGES.includes(stage)) fail('STAGE_NAME', `${id} 非法阶段名 "${stage}"`);
    if (!(rarity in RARITY_COPY)) fail('RARITY_NAME', `${id} 非法稀有度 "${rarity}"`);
    else if (RARITY_COPY[rarity] !== copyCap) fail('COPY_CAP', `${id} 稀有度 ${rarity} 应 ${RARITY_COPY[rarity]} 份，CSV 写 ${copyCap}`);

    if (!templates.has(id)) {
      templates.set(id, {
        id,
        name: get(row, '人物名'),
        color: get(row, '颜色'),
        rarity,
        copyCap,
        starterName: starter,
        designRole: get(row, '设计定位'),
        textStatus: get(row, '牌文状态'),
        stages: {},
      });
    }
    const t = templates.get(id);
    if (t.name !== get(row, '人物名')) fail('NAME_INCONSISTENT', `${id} 人物名不一致`);
    if (t.color !== get(row, '颜色')) fail('COLOR_INCONSISTENT', `${id} 颜色不一致`);
    if (t.starterName !== starter) fail('STARTER_INCONSISTENT', `${id} 起手标记不一致`);
    if (t.stages[stage]) fail('STAGE_DUPLICATE', `${id} 阶段 ${stage} 重复`);
    t.stages[stage] = {
      obtainable,
      effect: get(row, 'V36.1候选效果'),
      legacyText: get(row, 'V35原牌文'),
      note: get(row, '备注'),
    };
  }

  // ---- 不变量 ----
  const list = [...templates.values()].sort((a, b) => a.id.localeCompare(b.id));
  const N_TEMPLATES = list.length;
  const N_STAGES = stageRows;
  const eligible = list.flatMap((t) => STAGES.filter((s) => t.stages[s]?.obtainable).map((s) => `${t.id}:${s}`));
  const starters = list.filter((t) => t.starterName);
  const byRarity = Object.fromEntries(RARITY_ORDER.map((r) => [r, list.filter((t) => t.rarity === r)]));
  const copies = RARITY_ORDER.reduce((sum, r) => sum + byRarity[r].length * RARITY_COPY[r], 0);
  const byColor = list.reduce((m, t) => ((m[t.color] = (m[t.color] || 0) + 1), m), {});

  list.forEach((t) => {
    for (const s of STAGES) {
      if (!t.stages[s]) { fail('STAGE_MISSING', `${t.id} 缺 ${s}`); continue; }
      if (!t.stages[s].effect) fail('EFFECT_EMPTY', `${t.id}:${s} 候选效果为空`);
      if (!t.stages[s].legacyText) fail('LEGACY_EMPTY', `${t.id}:${s} 旧牌文为空`);
      if (t.starterName && s !== 'Base' && t.stages[s].obtainable) fail('STARTER_OBTAINABLE', `${t.id} 起手名却在 ${s} 标可获得`);
    }
  });

  if (N_TEMPLATES !== 52) fail('COUNT_TEMPLATES', `模板数 ${N_TEMPLATES} != 52`);
  if (N_STAGES !== 156) fail('COUNT_STAGES', `阶段数 ${N_STAGES} != 156`);
  if (eligible.length !== 146) fail('COUNT_ELIGIBLE', `可达段 ${eligible.length} != 146`);
  if (starters.length !== 5) fail('COUNT_STARTERS', `起手名 ${starters.length} != 5`);
  if (byRarity.普通.length !== 26) fail('COUNT_COMMON', `普通 ${byRarity.普通.length} != 26`);
  if (byRarity.史诗.length !== 18) fail('COUNT_EPIC', `史诗 ${byRarity.史诗.length} != 18`);
  if (byRarity.传奇.length !== 8) fail('COUNT_LEGEND', `传奇 ${byRarity.传奇.length} != 8`);
  if (copies !== 122) fail('COUNT_COPIES', `实体总数 ${copies} != 122`);
  for (const [color, n] of Object.entries(byColor)) if (n !== 13) fail('COUNT_COLOR', `${color} ${n} != 13`);
  if (Object.keys(byColor).length !== 4) fail('COUNT_COLOR_KEYS', `颜色种类 ${Object.keys(byColor).length} != 4`);

  const catalog = {
    schemaVersion: 'v35.draft.v1',
    status: 'DESIGN_APPROVED_NOT_ENGINE_VERIFIED',
    generatedFrom: '项目同步/inbox/2026-10-24/V36.1_验证包/01_...csv',
    generatedAt: new Date().toISOString(),
    notes: [
      '本文件由 build-v35-catalog.mjs 从权威 CSV 生成，禁止手改；改数据请改 CSV 后重跑。',
      'obtainable=false 仅出现在起手名模板的 R1/R2（146 段可达口径）。',
      'effect 文本含「驱逐」者需按 V36.1 三语义（棋盘/牌组/普通移除）执行，见 RULES_v3.0 真源 R-36/R-37。',
    ],
    rarityCopyCap: RARITY_COPY,
    counts: {
      templates: N_TEMPLATES,
      stageRows: N_STAGES,
      eligibleStages: eligible.length,
      starterTemplates: starters.length,
      physicalCopies: copies,
      byRarity: Object.fromEntries(RARITY_ORDER.map((r) => [r, byRarity[r].length])),
      byColor,
    },
    starterIds: starters.map((t) => t.id),
    ineligibleStages: list.flatMap((t) => STAGES.filter((s) => !t.stages[s]?.obtainable).map((s) => `${t.id}:${s}`)),
    templates: list,
  };

  const audit = {
    checkedAt: new Date().toISOString(),
    source: '01_V36_1_52人物156阶段_统一驱逐牌文.csv',
    expected: { templates: 52, stages: 156, eligible: 146, starters: 5, copies: 122, rarity: { 普通: 26, 史诗: 18, 传奇: 8 } },
    actual: catalog.counts,
    stageTextCap: 2, // D23：回归阶段当前最高 R2；未来"上限更高的牌"另行扩展，改这一个数字即可
    verdict: problems.some((p) => p.level === 'ERROR') ? 'FAIL' : 'PASS',
    problems,
  };

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(resolve(OUT_DIR, 'catalog.v1.json'), `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  writeFileSync(resolve(OUT_DIR, 'audit.v1.json'), `${JSON.stringify(audit, null, 2)}\n`, 'utf8');

  const line = (k, v) => `${k.padEnd(14, ' ')} ${v}`;
  console.log(line('templates', N_TEMPLATES));
  console.log(line('stages', N_STAGES));
  console.log(line('eligible', eligible.length));
  console.log(line('starters', starters.length));
  console.log(line('copies', copies));
  console.log(line('rarity', `普通 ${byRarity.普通.length} / 史诗 ${byRarity.史诗.length} / 传奇 ${byRarity.传奇.length}`));
  console.log(line('colors', JSON.stringify(byColor)));
  console.log(line('verdict', audit.verdict));
  for (const p of problems) console.log(`[${p.level}] ${p.code}: ${p.detail}`);
  process.exit(audit.verdict === 'PASS' ? 0 : 1);
}

main();
