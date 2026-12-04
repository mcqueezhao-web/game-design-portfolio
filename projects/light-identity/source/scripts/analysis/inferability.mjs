// R3 信息层审计：给定公开信息（已标记格的数字 + 已公开身份），棋盘上有多少身份是"唯一可确定"的。
// 判定：对每个未公开的格子，分别问"存在一个与公开信息一致、且该格是威胁的世界吗？""……且该格是安全的世界吗？"
// 只有一边成立 → 唯一确定。两边都成立或都查不清 → 未确定。
// 公开口径与引擎一致：数字 = 自身 + 八邻存活 Threat 数（src/core/queries.ts:clue），只有 marked 格可见。
import { newRun, startNight } from '../../dist/src/core/engine.js';
import { clue, publicBoard } from '../../dist/src/core/queries.js';
import { inferPublic } from '../global/solver.mjs';
import { rules } from '../../dist/src/config/rules.js';

const NODE_CAP = 30000;

const presentCells = s => s.board.filter(c => c.present);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rng) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 玩家视角：随机标记 k 格（数字公开）＋随机查验公开 m 个身份。 */
function applyPublicInfo(s, cells, k, m, rng) {
  const order = shuffle(cells, rng);
  // 开局自带的初始线索（rules.initialClues）也属于公开信息，k 是玩家额外标记的次数。
  const marked = new Set(cells.filter(c => c.marked).map(c => c.id));
  for (const cell of order) { if (marked.size >= cells.filter(c => c.marked).length + k) break; marked.add(cell.id); }
  const revealed = new Map(order.slice(0, Math.min(m, cells.length)).map(c => [c.id, c.identity]));
  const clues = new Map();
  for (const cell of cells) if (marked.has(cell.id)) clues.set(cell.id, clue(s, cell));
  return { marked, clues, revealed };
}

/**
 * 玩家视角（会玩版）：不是随机分配，而是按"信息增益"分配——
 * 标记优先选"周围未公开格最多"的格子（一个数字能约束更多未知），
 * 查验优先选"被最多已标记数字笼罩"的格子（解开它最容易连锁推出邻居）。
 */
function applyPublicInfoGreedy(s, cells, k, m) {
  const marked = new Set(cells.filter(c => c.marked).map(c => c.id));
  const target = marked.size + k;
  const neighborsOf = cell => cells.filter(o => o.id !== cell.id && Math.abs(o.x - cell.x) <= 1 && Math.abs(o.y - cell.y) <= 1);
  while (marked.size < target) {
    let best = null, bestScore = -1;
    for (const cell of cells) {
      if (marked.has(cell.id)) continue;
      const nb = neighborsOf(cell);
      const fresh = nb.filter(o => !marked.has(o.id)).length;
      // 新覆盖的未知格越多越好；同时轻微偏好邻居多（约束更强）的格子
      const score = fresh * 3 + nb.length - (marked.size - cells.filter(c => c.marked).length) * 0.1;
      if (score > bestScore) { bestScore = score; best = cell; }
    }
    if (!best) break;
    marked.add(best.id);
  }
  const clues = new Map();
  for (const cell of cells) if (marked.has(cell.id)) clues.set(cell.id, clue(s, cell));
  // 查验：优先挑被最多已标记数字覆盖的未公开格（信息枢纽）
  const pressure = cell => cells.filter(other => marked.has(other.id) && other.id !== cell.id
    && Math.abs(other.x - cell.x) <= 1 && Math.abs(other.y - cell.y) <= 1).length;
  const pool = cells.filter(c => !marked.has(c.id) || true).sort((a, b) => pressure(b) - pressure(a));
  const revealed = new Map();
  for (const cell of pool) { if (revealed.size >= m) break; revealed.set(cell.id, cell.identity); }
  return { marked, clues, revealed };
}

/**
 * 是否存在与公开信息一致的威胁配置？
 * forced: { id, value } 限定某格；threatMin/Max 来自本夜配置（玩家只知道区间）。
 */
function hasWorld(cells, clues, revealed, threatMin, threatMax, forced) {
  const n = cells.length;
  const hoods = [];
  for (const cell of cells) {
    if (!clues.has(cell.id)) continue;
    const idxs = [];
    for (let i = 0; i < n; i++) {
      const other = cells[i];
      if (Math.abs(other.x - cell.x) <= 1 && Math.abs(other.y - cell.y) <= 1) idxs.push(i);
    }
    hoods.push({ idxs, target: clues.get(cell.id) });
  }
  const hoodOf = Array.from({ length: n }, () => []);
  hoods.forEach((hood, h) => { for (const i of hood.idxs) hoodOf[i].push(h); });
  const assigned = new Int8Array(n).fill(-1);
  const hoodSum = new Int32Array(hoods.length);
  const hoodLeft = new Int32Array(hoods.length);
  let nodes = 0;
  let capped = false;

  const fits = i => {
    for (const h of hoodOf[i]) {
      if (hoodSum[h] > hoods[h].target) return false;
      if (hoodSum[h] + hoodLeft[h] < hoods[h].target) return false;
    }
    return true;
  };

  const rec = (i, placed) => {
    if (++nodes > NODE_CAP) { capped = true; return false; }
    if (i === n) return placed >= threatMin; // 总威胁数已在 limit 处锁定，这里只需满足下限
    const fixed = forced && cells[i].id === forced.id ? forced.value : revealed.get(cells[i].id);
    const options = fixed === 'threat' ? [1] : fixed === 'safe' ? [0] : [0, 1];
    for (const v of options) {
      if (v === 1 && placed + 1 > threatMax) continue;
      assigned[i] = v;
      for (const h of hoodOf[i]) { hoodSum[h] += v; hoodLeft[h]--; }
      if (fits(i) && rec(i + 1, placed + v)) return true;
      for (const h of hoodOf[i]) { hoodSum[h] -= v; hoodLeft[h]++; }
      assigned[i] = -1;
      if (capped) return false;
    }
    return false;
  };

  // 威胁总数未知（只知道区间）：从下界开始逐个试，第一个成功的 T 即可返回。
  for (let t = Math.max(0, threatMin); t <= Math.min(n, threatMax); t++) {
    nodes = 0; capped = false;
    assigned.fill(-1);
    hoodSum.fill(0);
    for (let h = 0; h < hoods.length; h++) hoodLeft[h] = hoods[h].idxs.length;
    const found = searchExact(0, 0, t);
    if (found) return { ok: true, capped: false };
    if (capped) return { ok: false, capped: true };
  }
  return { ok: false, capped: false };

  function searchExact(i, placed, limit) {
    if (++nodes > NODE_CAP) { capped = true; return false; }
    if (placed > limit) return false;
    if (i === n) {
      if (placed !== limit) return false;
      for (let h = 0; h < hoods.length; h++) if (hoodSum[h] !== hoods[h].target) return false;
      return true;
    }
    const fixed = forced && cells[i].id === forced.id ? forced.value : revealed.get(cells[i].id);
    const options = fixed === 'threat' ? [1] : fixed === 'safe' ? [0] : [0, 1];
    for (const v of options) {
      if (v === 1 && placed + 1 > limit) continue;
      assigned[i] = v;
      for (const h of hoodOf[i]) { hoodSum[h] += v; hoodLeft[h]--; }
      if (fits(i) && searchExact(i + 1, placed + v, limit)) return true;
      for (const h of hoodOf[i]) { hoodSum[h] -= v; hoodLeft[h]++; }
      assigned[i] = -1;
      if (capped) return false;
    }
    return false;
  }
}

function measure(s, k, m, rng, greedy = false) {
  const cells = presentCells(s);
  const { clues, revealed } = greedy ? applyPublicInfoGreedy(s, cells, k, m) : applyPublicInfo(s, cells, k, m, rng);
  const config = rules.nights[s.night];
  const base = hasWorld(cells, clues, revealed, config.threatMin, config.threatMax, null);
  if (!base.ok) return { ratio: NaN, cappedCount: 0, note: base.capped ? 'base-capped' : 'base-infeasible' };
  let determined = 0, cappedCount = 0, determinedThreat = 0;
  const trueThreats = cells.filter(c => c.identity === 'threat').length;
  for (const cell of cells) {
    if (revealed.has(cell.id)) { determined++; if (cell.identity === 'threat') determinedThreat++; continue; }
    const asThreat = hasWorld(cells, clues, revealed, config.threatMin, config.threatMax, { id: cell.id, value: 'threat' });
    const asSafe = hasWorld(cells, clues, revealed, config.threatMin, config.threatMax, { id: cell.id, value: 'safe' });
    if (asThreat.capped || asSafe.capped) { cappedCount++; continue; }
    if (asThreat.ok !== asSafe.ok) { determined++; if (asThreat.ok && !asSafe.ok) determinedThreat++; }
  }
  return { ratio: determined / cells.length, threatRatio: trueThreats ? determinedThreat / trueThreats : NaN, determinedThreat, trueThreats, cappedCount };
}

const seeds = Number(process.argv[2] ?? 4);
const mode = process.argv[3] ?? 'marks';
const markOptions = process.argv[4] ? process.argv[4].split(',').map(Number) : [2, 6, 10, 999];
const revealOptions = process.argv[5] ? process.argv[5].split(',').map(Number) : [0, 3];
// 可选：覆盖初始线索数（U09 杠杆 A 的对照实验），如 4 表示每夜开局公开 4 个数字。
const clueOverride = process.argv[6] ? Number(process.argv[6]) : null;
if (clueOverride && rules.initialCluesByNight) rules.initialCluesByNight = [clueOverride, clueOverride, clueOverride, clueOverride, clueOverride];

const config0 = rules.nights[0];
void config0;

if (mode === 'human') {
  // 对照：旧仓库的扫雷式“局部传播”求解器（人手一张纸能推到的程度） vs 全局精确求解（推理上界）。
  const splits = [[18, 0], [12, 6], [9, 9], [0, 18]];
  console.log(`R3 局部传播（人手推）vs 全局精确（上界）：${seeds} 种子，一夜 18 次信息动作`);
  console.log('夜 | 标记/查验 | 局部传播·可推断 | 全局精确·可推断 | 局部传播·可锁定 | 全局精确·可锁定');
  for (let night = 0; night < rules.nights.length; night++) {
    for (const [k, m] of splits) {
      const local = { ratio: [], locked: [] }, exact = { ratio: [], locked: [] };
      for (let seed = 1; seed <= seeds; seed++) {
        const make = () => { const s = newRun(seed * 7919 + night); s.night = night; s.lifecycleCommittedNight = undefined; startNight(s); return s; };
        // 局部传播：把"公开数字 + 已公开身份"喂给旧求解器
        const s1 = make();
        const { marked, clues, revealed } = applyPublicInfo(s1, presentCells(s1), k, m, mulberry32(seed * 31 + night));
        const board = publicBoard(s1).map(c => ({ ...c, marked: marked.has(c.id) && c.present, number: marked.has(c.id) && c.present ? clues.get(c.id) : null, known: revealed.get(c.id) ?? null }));
        const live = board.filter(c => c.present);
        const res = inferPublic(board);
        const inferred = Object.keys(res.inferred).length;
        const knownCount = board.filter(c => c.known).length;
        local.ratio.push((inferred + knownCount) / live.length);
        local.locked.push(live.filter(c => res.inferred[c.id] === 'threat' || c.known === 'threat').length);
        // 全局精确
        const s2 = make();
        const r2 = measure(s2, k, m, mulberry32(seed * 31 + night), false);
        if (!Number.isNaN(r2.ratio)) { exact.ratio.push(r2.ratio); exact.locked.push(r2.determinedThreat); }
      }
      const avg = list => (list.length ? list.reduce((x, y) => x + y, 0) / list.length : NaN);
      const pct = v => (Number.isNaN(v) ? '  n/a' : (v * 100).toFixed(1) + '%');
      console.log(`N${night + 1} | ${String(k).padStart(2)}/${String(m).padStart(2)} | ${pct(avg(local.ratio)).padStart(7)} | ${pct(avg(exact.ratio)).padStart(7)} | ${avg(local.locked).toFixed(1).padStart(4)} 个 | ${avg(exact.locked).toFixed(1).padStart(4)} 个`);
    }
  }
}
if (mode === 'greedy') {
  // 对照：随机分配 vs 会玩玩家（信息增益分配），总数都是 18 次信息动作。
  const splits = [[18, 0], [12, 6], [9, 9], [0, 18]];
  console.log(`R3 随机 vs 会玩（${seeds} 种子）：一夜 18 次信息动作，不同标记/查验配比`);
  console.log('夜 | 标记/查验 | 随机·可锁定 | 会玩·可锁定 | 随机·可推断 | 会玩·可推断');
  for (let night = 0; night < rules.nights.length; night++) {
    for (const [k, m] of splits) {
      const r = { locked: [], ratio: [] }, g = { locked: [], ratio: [] };
      for (let seed = 1; seed <= seeds; seed++) {
        const make = () => { const s = newRun(seed * 7919 + night); s.night = night; s.lifecycleCommittedNight = undefined; startNight(s); return s; };
        const a = measure(make(), k, m, mulberry32(seed * 31 + night), false);
        const b = measure(make(), k, m, mulberry32(seed * 31 + night), true);
        if (!Number.isNaN(a.ratio)) { r.locked.push(a.determinedThreat); r.ratio.push(a.ratio); }
        if (!Number.isNaN(b.ratio)) { g.locked.push(b.determinedThreat); g.ratio.push(b.ratio); }
      }
      const avg = list => (list.length ? list.reduce((x, y) => x + y, 0) / list.length : NaN);
      const pct = v => (Number.isNaN(v) ? '  n/a' : (v * 100).toFixed(1) + '%');
      console.log(`N${night + 1} | ${String(k).padStart(2)}/${String(m).padStart(2)} | ${pct(avg(r.ratio)).padStart(7)} | ${pct(avg(g.ratio)).padStart(7)} | ${avg(r.locked).toFixed(1).padStart(4)} 个 | ${avg(g.locked).toFixed(1).padStart(4)} 个`);
    }
  }
}
if (mode === 'budget') {
  // 信息预算模式：一夜约 18 次出牌，按 (标记 k + 查验 m) 分配，剩下的才是处理动作。
  const allocations = [[0, 0], [4, 2], [8, 4], [12, 6], [18, 0], [0, 18]];
  console.log(`R3 信息预算（每年 ${seeds} 个种子）：标记+查验占用的出牌 ÷ 一夜约 18 次`);
  console.log('夜 | 标记/查验 | 占用 | 可唯一确定 | 威胁可锁定比例 | 可锁定威胁/实际威胁 | 够活吗');
  for (let night = 0; night < rules.nights.length; night++) {
    for (const [k, m] of allocations) {
      const ratios = [], threatRatios = [], locked = [], need = [];
      for (let seed = 1; seed <= seeds; seed++) {
        const s = newRun(seed * 7919 + night);
        s.night = night;
        s.lifecycleCommittedNight = undefined;
        startNight(s);
        const result = measure(s, k, m, mulberry32(seed * 31 + night));
        if (Number.isNaN(result.ratio)) continue;
        ratios.push(result.ratio);
        threatRatios.push(result.threatRatio);
        locked.push(result.determinedThreat);
        need.push(result.trueThreats);
      }
      const avgOf = list => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN);
      const fmt = v => (Number.isNaN(v) ? '  n/a' : (v * 100).toFixed(1) + '%');
      const lockedAvg = avgOf(locked), needAvg = avgOf(need);
      const verdict = lockedAvg >= needAvg - 2 ? '够' : '不够';
      console.log(`N${night + 1} | ${String(k).padStart(2)}/${String(m).padStart(2)} | ${String(k + m).padStart(2)} | ${fmt(avgOf(ratios)).padStart(7)} | ${fmt(avgOf(threatRatios)).padStart(7)} | ${lockedAvg.toFixed(1).padStart(4)}/${needAvg.toFixed(1)} | ${verdict}`);
    }
  }
} else {
  console.log(`R3 可推断比例（每年 ${seeds} 个种子；标记数=${markOptions.map(v => (v === 999 ? '全' : v)).join('/')}；公开身份数=${revealOptions.join('/')}）`);
  console.log('夜 | 人数 | 威胁 | 标记 | 公开 | 可唯一确定 | 威胁可锁定 | 查不清');
  for (let night = 0; night < rules.nights.length; night++) {
    const config = rules.nights[night];
    for (const k of markOptions) {
      for (const m of revealOptions) {
        const ratios = [], threatRatios = [];
        let cappedSamples = 0;
        for (let seed = 1; seed <= seeds; seed++) {
          const s = newRun(seed * 7919 + night);
          s.night = night;
          s.lifecycleCommittedNight = undefined;
          startNight(s);
          const result = measure(s, k, m, mulberry32(seed * 31 + night));
          if (result.cappedCount || Number.isNaN(result.ratio)) { cappedSamples++; continue; }
          ratios.push(result.ratio);
          threatRatios.push(result.threatRatio);
        }
        const avgOf = list => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN);
        const fmt = v => (Number.isNaN(v) ? '查不清' : (v * 100).toFixed(1) + '%');
        console.log(`N${night + 1} | ${config.peopleMin}-${config.peopleMax} | ${config.threatMin}-${config.threatMax} | ${String(k === 999 ? '全' : k).padStart(3)} | ${String(m).padStart(2)} | ${fmt(avgOf(ratios)).padStart(7)} | ${fmt(avgOf(threatRatios)).padStart(7)} | ${cappedSamples}/${seeds}`);
      }
    }
  }
}
