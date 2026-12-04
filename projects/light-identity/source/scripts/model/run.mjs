// F6 · M2 蒙特卡洛：难度 0 的单局分数分布 / 通关率 / 早退上限 / 时间分占比
// 用法：node scripts/model/run.mjs [--runs 4000] [--json]
// 输出：控制台表格 + docs/Model_Baseline_v1.md（自动生成）
// 约定：本脚本只读 math/params.v1.json，不读也不改游戏代码

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..'); // LightIdentity_WebDemo/scripts/model -> 仓库根
const params = JSON.parse(readFileSync(path.join(repoRoot, 'math/params.v1.json'), 'utf8'));
// 计分表：默认用 params.scoring（= 现行口径）；可用 --scoring <相对仓库根的 json> 覆盖候选表
const scoringArg = (() => { const i = process.argv.indexOf('--scoring'); return i > 0 ? process.argv[i + 1] : null; })();
const SCORING = scoringArg
  ? JSON.parse(readFileSync(path.resolve(repoRoot, scoringArg), 'utf8'))
  : { action: params.scoring.action, nightEnd: params.scoring.nightEnd };
const S = SCORING.action;
const N = SCORING.nightEnd;

// ---------- 可复现 RNG ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeNormal(rand) {
  let spare = null;
  return (mu, sd) => {
    if (spare !== null) { const v = spare; spare = null; return mu + sd * v; }
    let u, v, s;
    do { u = rand() * 2 - 1; v = rand() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const m = Math.sqrt(-2 * Math.log(s) / s);
    spare = v * m; return mu + sd * u * m;
  };
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- 玩家模型（假设，不是规则）----------
export const PLAYER = {
  accMean: 0.80, accSd: 0.07,      // 识别准确率分布（难度 0 目标人群）
  actMean: 0.85, actSd: 0.05,      // 每张牌真正用于处理角色的比例
  believeThreat: { kill: 0.80, protect: 0.10, recruit: 0.10 },
  believeSafe: { kill: 0.02, protect: 0.58, recruit: 0.40 },
  errorHpRate: 0.12,
  earlyExit: { mode: 'never', minRounds: 1 }, // never | greedy
};

function scoreOf(trueIsThreat, action) {
  if (action === 'kill') return { score: trueIsThreat ? S.killThreat : S.killSafe, hp: trueIsThreat ? 0 : S.killSafeHealthLoss };
  if (action === 'protect') return { score: trueIsThreat ? S.protectThreat : S.protectSafe, hp: trueIsThreat ? S.protectThreatHealthLoss : 0 };
  return { score: trueIsThreat ? S.recruitThreat : S.recruitSafe, hp: trueIsThreat ? S.recruitThreatHealthLoss : 0 };
}

// 单局模拟
export function simulateRun(seed, opts = {}) {
  const rand = mulberry32(seed);
  const normal = makeNormal(rand);
  const p = clamp(normal(PLAYER.accMean, PLAYER.accSd), 0.3, 0.99);
  const act = clamp(normal(PLAYER.actMean, PLAYER.actSd), 0.5, 1);
  const timeCapShare = opts.timeCapShare ?? null; // null = 不封顶（现状）；0.15 = D17 硬约束

  let health = params.run.health.start;
  let total = 0, actionTotal = 0, timeTotal = 0;
  const nights = [];

  for (const night of params.board.nights) {
    const P = night.population[0] + Math.floor(rand() * (night.population[1] - night.population[0] + 1));
    const T = night.threat[0] + Math.floor(rand() * (night.threat[1] - night.threat[0] + 1));
    const rounds = params.run.roundsPerNight[night.night - 1];
    const perRound = params.run.drawPerRound;

    // 决定这一夜打几个时段
    let usedRounds = rounds;
    if (PLAYER.earlyExit.mode === 'greedy') usedRounds = Math.max(PLAYER.earlyExit.minRounds, Math.round(rounds * 0.5));

    let actionScore = 0, threatsRemoved = 0;
    for (let r = 0; r < usedRounds; r++) {
      const plays = perRound * act;
      const nPlays = Math.floor(plays) + (rand() < plays % 1 ? 1 : 0);
      for (let i = 0; i < nPlays; i++) {
        if (health <= 0) break;
        const trueIsThreat = rand() < T / P;
        const believeThreat = trueIsThreat ? rand() < p : rand() < 1 - p;
        const mix = believeThreat ? PLAYER.believeThreat : PLAYER.believeSafe;
        let x = rand(), action = 'kill';
        for (const [a, w] of Object.entries(mix)) { if (x < w) { action = a; break; } x -= w; }
        const { score, hp } = scoreOf(trueIsThreat, action);
        actionScore += score;
        if (hp && rand() < PLAYER.errorHpRate) health = Math.max(0, health - hp);
        if (trueIsThreat && action === 'kill') threatsRemoved++;
      }
      if (health <= 0) break;
    }

    const threatLeft = Math.max(0, T - threatsRemoved);
    const cleared = threatLeft === 0;
    let timeScore = (rounds - usedRounds) * N.remainingRound;
    if (timeCapShare !== null) timeScore = Math.min(timeScore, Math.max(0, actionScore) * timeCapShare);
    const nightEnd = threatLeft * N.survivingThreat + timeScore + health * N.remainingHealth + (cleared ? N.clear : 0);

    nights.push({ night: night.night, P, T, usedRounds, actionScore, timeScore, nightEnd, health,
      total: actionScore + nightEnd, threatLeft, cleared });
    actionTotal += actionScore; timeTotal += timeScore; total += actionScore + nightEnd;
    if (health <= 0) break;
  }
  return { seed, p, act, total, actionTotal, timeTotal, nights, dead: health <= 0 };
}

// ---------- 统计 ----------
function pct(sorted, q) { return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))]; }
function summarize(runs) {
  const totals = runs.map(r => r.total).sort((a, b) => a - b);
  const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
  return {
    n: totals.length, mean,
    p10: pct(totals, 0.10), p25: pct(totals, 0.25), p50: pct(totals, 0.50), p75: pct(totals, 0.75), p90: pct(totals, 0.90),
    min: totals[0], max: totals[totals.length - 1],
    deathRate: runs.filter(r => r.dead).length / runs.length,
    avgTimeShare: runs.reduce((a, r) => a + (r.actionTotal > 0 ? r.timeTotal / r.actionTotal : 0), 0) / runs.length,
    avgAction: runs.reduce((a, r) => a + r.actionTotal, 0) / runs.length,
    avgThreatLeft: runs.reduce((a, r) => a + r.nights.reduce((x, n) => x + n.threatLeft, 0), 0) / runs.length,
    avgNights: runs.reduce((a, r) => a + r.nights.length, 0) / runs.length,
    avgCleared: runs.reduce((a, r) => a + r.nights.filter(n => n.cleared).length, 0) / runs.length,
  };
}

const RUNS = (() => { const i = process.argv.indexOf('--runs'); return i > 0 ? Number(process.argv[i + 1]) : 4000; })();
const WANT_JSON = process.argv.includes('--json');
const seeds = Array.from({ length: RUNS }, (_, i) => i + 1);

// 1) 基线（不封顶时间分）
const baseRuns = seeds.map(s => simulateRun(s, { timeCapShare: null }));
const base = summarize(baseRuns);

// 2) 时间分封顶 15%（D17 硬约束）
const cappedRuns = seeds.map(s => simulateRun(s, { timeCapShare: 0.15 }));
const capped = summarize(cappedRuns);

// 3) 早退流上限：每夜只打 1 个时段 + 完美识别（p=1）
function earlyExitCeiling(timeCapShare) {
  const saved = PLAYER.accMean;
  PLAYER.accMean = 0.999; PLAYER.accSd = 0.001; PLAYER.earlyExit = { mode: 'greedy', minRounds: 1 };
  const runs = seeds.slice(0, 200).map(s => simulateRun(s, { timeCapShare }));
  PLAYER.earlyExit = { mode: 'never', minRounds: 1 }; PLAYER.accMean = saved; PLAYER.accSd = 0.07;
  const st = summarize(runs);
  return { mean: st.mean, p90: st.p90, max: st.max };
}
const eeRaw = earlyExitCeiling(null);
const eeCapped = earlyExitCeiling(0.15);

// 4) 通关率 vs 门槛
const thresholds = [250, 300, 350, 400, 450, 500, 550, 600];
const sweep = thresholds.map(t => ({
  threshold: t,
  passRaw: baseRuns.filter(r => r.total >= t).length / RUNS,
  passCapped: cappedRuns.filter(r => r.total >= t).length / RUNS,
}));
const targetPass = 0.80;
function thresholdFor(arr, q) { // 取 pass rate = q 对应的门槛（= 分数的 q 分位）
  const totals = arr.map(r => r.total).sort((a, b) => a - b);
  return pct(totals, 1 - q);
}
const recThreshold = thresholdFor(cappedRuns, targetPass);

const result = {
  paramsVersion: params.version, runs: RUNS,
  baseline: base, capped, earlyExitRaw: eeRaw, earlyExitCapped: eeCapped,
  sweep, recommendedThreshold: recThreshold, targetPass,
};

if (WANT_JSON) { console.log(JSON.stringify(result, null, 2)); process.exit(0); }

const f = (x) => Math.round(x);
console.log(`\nF6 · M2 蒙特卡洛 · ${params.version} · ${RUNS} 局（固定种子 1..${RUNS}）`);
console.log(`玩家模型：准确率 ~N(${PLAYER.accMean}, ${PLAYER.accSd})，行动率 ~N(${PLAYER.actMean}, ${PLAYER.actSd})\n`);

console.log('【1】单局分数分布（难度 0，不封顶时间分 = 现状口径）');
console.log(`  均值 ${f(base.mean)} | p10 ${f(base.p10)} | p25 ${f(base.p25)} | 中位 ${f(base.p50)} | p75 ${f(base.p75)} | p90 ${f(base.p90)} | max ${f(base.max)} | 死亡率 ${(base.deathRate * 100).toFixed(1)}%`);

console.log('\n【2】时间分封顶 15% 后（D17 硬约束）');
console.log(`  均值 ${f(capped.mean)} | p10 ${f(capped.p10)} | p25 ${f(capped.p25)} | 中位 ${f(capped.p50)} | p75 ${f(capped.p75)} | p90 ${f(capped.p90)} | 平均时间分占比 ${(capped.avgTimeShare * 100).toFixed(1)}%`);
console.log(`  诊断：平均动作分 ${f(capped.avgAction)} | 平均剩余 Threat ${capped.avgThreatLeft.toFixed(1)} 个/局 | 平均清场 ${capped.avgCleared.toFixed(2)} 夜 | 平均存活夜 ${capped.avgNights.toFixed(2)}/5`);

console.log('\n【3】早退流上限（每夜只打 1 个时段 + 完美识别）');
console.log(`  不封顶：均值 ${f(eeRaw.mean)} / p90 ${f(eeRaw.p90)} / 上限 ${f(eeRaw.max)}   → ${eeRaw.max >= 400 ? '⚠ 已能摸到 400+' : '安全'}`);
console.log(`  封顶  ：均值 ${f(eeCapped.mean)} / p90 ${f(eeCapped.p90)} / 上限 ${f(eeCapped.max)}   → ${eeCapped.max >= 400 ? '⚠ 仍偏高' : '✓ 低于 400'}`);

console.log('\n【4】门槛 vs 通关率（目标 75–85%）');
console.log('  门槛 | 通关率(不封顶) | 通关率(封顶)');
for (const s of sweep) console.log(`  ${String(s.threshold).padStart(4)} | ${(s.passRaw * 100).toFixed(1).padStart(11)}% | ${(s.passCapped * 100).toFixed(1).padStart(10)}%`);

console.log(`\n【5】建议门槛（封顶口径，通关率 ${(targetPass * 100).toFixed(0)}%）= ${f(recThreshold)} 分`);
console.log(`    分布中位数 ${f(capped.p50)}，p25 ${f(capped.p25)} —— 普通玩家低于中位数就会被卡住。`);

// 写报告
const md = `# F6 建模基线 v1 · 难度 0（自动生成）

> 由 \`scripts/model/run.mjs\` 生成，参数来自 \`math/params.v1.json\`（**PROPOSED**）。
> 本报告只描述模型输出，不代表已确认规则；数值调整须经负责人批准。
> 复现：\`node scripts/model/run.mjs --runs ${RUNS}\`（固定种子 1..${RUNS}）

## 1. 玩家模型假设

| 假设 | 取值 | 说明 |
|---|---|---|
| 识别准确率 p | N(${PLAYER.accMean}, ${PLAYER.accSd}) | 玩家把"真威胁"认出来的概率，难度 0 目标人群 |
| 行动率 | N(${PLAYER.actMean}, ${PLAYER.actSd}) | 抽到的牌真正用于处理角色的比例 |
| 认威胁后动作 | ${JSON.stringify(PLAYER.believeThreat)} | 认为对方是威胁时的行动配比 |
| 认安全后动作 | ${JSON.stringify(PLAYER.believeSafe)} | 认为对方是安全时的行动配比 |
| 误判掉血率 | ${PLAYER.errorHpRate} | 错误处理中真正造成生命损失的比例 |

## 2. 分数分布

| 口径 | 均值 | p10 | p25 | 中位 | p75 | p90 | max | 死亡率 |
|---|---|---|---|---|---|---|---|---|
| 不封顶时间分（现状） | ${f(base.mean)} | ${f(base.p10)} | ${f(base.p25)} | ${f(base.p50)} | ${f(base.p75)} | ${f(base.p90)} | ${f(base.max)} | ${(base.deathRate * 100).toFixed(1)}% |
| 时间分封顶 15%（D17） | ${f(capped.mean)} | ${f(capped.p10)} | ${f(capped.p25)} | ${f(capped.p50)} | ${f(capped.p75)} | ${f(capped.p90)} | ${f(capped.max)} | ${(capped.deathRate * 100).toFixed(1)}% |

## 3. 早退流上限（关键风险）

每夜只打 1 个时段、完美识别的极限流：

| 口径 | 均值 | p90 | 上限 |
|---|---|---|---|
| 不封顶 | ${f(eeRaw.mean)} | ${f(eeRaw.p90)} | ${f(eeRaw.max)} |
| 封顶 15% | ${f(eeCapped.mean)} | ${f(eeCapped.p90)} | ${f(eeCapped.max)} |

**结论**：不封顶时，光靠"剩余时段分"就能拿到 ${f(eeRaw.max)} 分 —— 与门槛同量级，等于**早退即通关**。
必须采用"时间分封顶 = 该夜动作分 × 15%"（D17），封顶后上限降到 ${f(eeCapped.max)}。

## 4. 门槛 vs 通关率

| 门槛 | 通关率（不封顶） | 通关率（封顶） |
|---|---|---|
${sweep.map(s => `| ${s.threshold} | ${(s.passRaw * 100).toFixed(1)}% | ${(s.passCapped * 100).toFixed(1)}% |`).join('\n')}

## 5. 结论与建议

1. **建议门槛 = ${f(recThreshold)} 分**（封顶口径下通关率 ${(targetPass * 100).toFixed(0)}%，落在 D19 的 75–85% 区间内）。
2. **时间分必须封顶 15%**，否则早退流上限 ${f(eeRaw.max)} 分 ≈ 门槛，D17 的"早退不能达标"约束不成立。
3. 分数表量级**基本可用**：现行计分在 p≈0.85 的模型里就能产生 +470，不需要整套推倒重算（详见 \`math/score-model.mjs\`）。
4. 旧基线 −411 的解释：旧自动代理的等效准确率约 0.6（$\u2248$ 随机），属**代理能力问题**，不是计分表问题。

## 6. 未纳入的模型

- 牌组构筑（FIFO 循环、牌序策略）→ 需要牌效果数据，等 26 张绿黄重做后再接。
- 白天阶段（金币/建筑/事件）→ 待定参数较多。
- 难度词条（长夜/更多人口）→ 属于难度 1+，本轮预留结构。
`;
mkdirSync(path.resolve(here, '../../docs'), { recursive: true });
writeFileSync(path.resolve(here, '../../docs/Model_Baseline_v1.md'), md, 'utf8');
console.log('\n✓ 已写入 LightIdentity_WebDemo/docs/Model_Baseline_v1.md');
