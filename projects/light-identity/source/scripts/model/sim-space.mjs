// A-1 · 空间层模型（sim-space v0.1）
// 契约：项目同步/接口契约_v1.md
// 范围：夜晚阶段；棋盘 + 数字线索（实时重算）+ 每格 belief + 1 步前瞻决策 + slot 池（招募/驱逐）
// 用法：node scripts/model/sim-space.mjs [--runs 500] [--deck bal|cycle] [--seed 1] [--trace <runIndex>]

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const kit = JSON.parse(readFileSync(path.join(repoRoot, 'math/baseline-kit.v1.json'), 'utf8'));
const params = JSON.parse(readFileSync(path.join(repoRoot, 'math/params.v1.json'), 'utf8'));

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const RUNS = Number(arg('--runs', 500));
const SEED0 = Number(arg('--seed', 1));
const DECK = arg('--deck', 'bal');
const TRACE = arg('--trace', null);

const mulberry32 = (a) => function () {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ri = (rand, a, b) => a + Math.floor(rand() * (b - a + 1));

const DIMS = [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6]];      // 现行五夜尺寸（rules.ts）
const HP_MAX = params.run.health.max;
const ROUNDS = params.run.roundsPerNight;
const DRAW = params.run.drawPerRound;
const TIER = [[2, 0], [5, 1], [8, 2], [99, 3]];
const tieredDamage = (left) => (TIER.find(([cap]) => left <= cap)?.[1] ?? 3);

const CARD = Object.fromEntries(kit.cards.map((c) => [c.id, c]));
const RARITY = kit.multipliers.rarity;
const POWER = (id, stage) => CARD[id].stages[Math.min(2, stage)];
const RECRUIT_POOL = ['R-KILL', 'R-PROTECT', 'B-EXPEL'];
const SLOT_COUNT = params.deck.slotCount ?? 122;              // D27-6：唯一真源

// ── 棋盘 ────────────────────────────────────────────────────────────────
function buildBoard(rand, night) {
  const [cols, rows] = DIMS[night - 1];
  const b = params.board.nights[night - 1];
  const P = ri(rand, b.population[0], b.population[1]);
  const T = ri(rand, b.threat[0], b.threat[1]);
  const n = cols * rows;
  const cells = Array.from({ length: n }, (_, idx) => ({ idx, occupied: false, threat: false, color: null, clue: null, seen: null }));
  const idxs = [...Array(n).keys()];
  for (let i = idxs.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idxs[i], idxs[j]] = [idxs[j], idxs[i]]; }
  const chosen = idxs.slice(0, Math.min(P, n));
  const threats = new Set(chosen.slice(0, Math.min(T, chosen.length)));
  for (const i of chosen) { cells[i].occupied = true; cells[i].threat = threats.has(i); }
  recomputeClues(cells, cols, rows);
  return { cols, rows, cells, threatsTotal: T, popPlaced: chosen.length };
}

function neighbors8(idx, cols, rows) {
  const x = idx % cols, y = Math.floor(idx / cols), out = [idx];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) out.push(ny * cols + nx);
  }
  return out;
}

function recomputeClues(cells, cols, rows) {
  const before = cells.map((c) => c.clue);
  for (const c of cells) {
    if (!c.occupied) { c.clue = null; continue; }
    c.clue = neighbors8(c.idx, cols, rows).filter((j) => cells[j].occupied && cells[j].threat).length;
  }
  return before;
}

// ── 玩家认知（belief）────────────────────────────────────────────────────
function belief(cells, cols, rows, idx) {
  const c = cells[idx];
  if (!c.occupied) return null;
  if (c.seen === 'T') return 1;
  if (c.seen === 'S') return 0;
  if (c.clue === 0) return 0;                                  // 数字 0 = 确定没有 Threat
  const nb = neighbors8(idx, cols, rows).map((j) => cells[j]).filter((x) => x.occupied);
  let knownT = 0, unknown = 0;
  for (const x of nb) {
    if (x.seen === 'T') knownT++;
    else if (x.seen === 'S' || x.clue === 0) { /* 已知安全 */ }
    else unknown++;
  }
  const rest = Math.max(0, c.clue - knownT);
  if (unknown === 0) return 0;
  return Math.min(1, rest / unknown);
}

// ── 牌区 ────────────────────────────────────────────────────────────────
function buildDeck(name) {
  const d = kit.decks[name];
  const out = [];
  for (const [id, n] of Object.entries(d.cards)) for (let i = 0; i < n; i++) out.push(id);
  return out;
}

class Zones {
  constructor(cards) { this.draw = [...cards]; this.discard = []; this.hand = []; this.pendingDraw = 0; this.drawn = 0; this.reshuffles = 0; }
  take() {
    if (!this.draw.length) { this.draw = this.discard.slice().reverse(); this.discard = []; this.reshuffles++; }
    if (!this.draw.length) return null;
    this.drawn++; return this.draw.shift();
  }
  fill(n) { for (let i = 0; i < n; i++) { const c = this.take(); if (c) this.hand.push(c); } }
}

// ── 一局 ────────────────────────────────────────────────────────────────
function playRun(rand, deckName, traceRun) {
  const z = new Zones(buildDeck(deckName));
  const stage = Object.fromEntries(Object.keys(CARD).map((k) => [k, 0]));
  const slotStage = new Array(SLOT_COUNT).fill(0);             // slot 池（D27）
  let hp = HP_MAX, score = 0, dead = false, freed = 0;
  const nights = [];
  const log = [];

  for (let night = 1; night <= 5; night++) {
    const B = buildBoard(rand, night);
    const { cols, rows, cells } = B;
    let threatLeft = cells.filter((c) => c.occupied && c.threat).length;
    const startThreat = threatLeft;
    let removed = 0, misKill = 0, hurt = 0, checks = 0, expels = 0;
    const drawnAtStart = z.drawn;

    for (let clock = 0; clock < ROUNDS[night - 1]; clock++) {
      // 站场加抽
      let extra = 0;
      for (const f of z.hand) if (CARD[f]?.kind === 'standDraw') extra += Math.round(POWER(f, stage[f]) * RARITY[CARD[f].rarity]);
      z.fill(DRAW + z.pendingDraw + extra);
      z.pendingDraw = 0;

      let guard = 0;
      while (z.hand.length && guard++ < 300) {
        // 枚举候选动作（L2：对每个候选算 1 步期望收益，取最大）
        let best = null;
        for (let i = 0; i < z.hand.length; i++) {
          const id = z.hand[i], def = CARD[id], kind = def.kind;
          const power = Math.max(1, Math.round(POWER(id, stage[id]) * RARITY[def.rarity]));
          if (kind === 'revealCell' || kind === 'markCell') {
            const target = pick(cells, cols, rows, 'uncertain');
            const ev = target >= 0 ? 3.0 + 0.5 * power : 0;
            if (!best || ev > best.ev) best = { i, kind, target, power, ev, id };
          } else if (kind === 'killBoard') {
            const target = pick(cells, cols, rows, 'threat');
            if (target >= 0) {
              const p = belief(cells, cols, rows, target);
              const ev = p * 22 - (1 - p) * (10 + 12);
              if (!best || ev > best.ev) best = { i, kind, target, power, ev, id };
            }
          } else if (kind === 'protectBoard' || kind === 'recruitBoard' || kind === 'expelBoard') {
            const target = pick(cells, cols, rows, 'safe');
            if (target >= 0) {
              const p = belief(cells, cols, rows, target);
              const gain = kind === 'recruitBoard' ? 6 : 7;
              const ev = (1 - p) * gain - p * (10 + 6);
              if (!best || ev > best.ev) best = { i, kind, target, power, ev, id };
            }
          } else if (kind === 'drawNext') {
            if (!best || best.ev < 5) best = { i, kind, power, ev: 5.5, id };
          } else if (kind === 'expelDeck') {
            if (!best || best.ev < 2.5) best = { i, kind, power, ev: 2.5, id };
          } else if (kind === 'standDraw' || kind === 'reclaim' || kind === 'reorder') {
            const ev = kind === 'standDraw' ? 6 : 3;
            if (!best || ev > best.ev) best = { i, kind, power, ev, id };
          }
        }
        if (!best || best.ev <= 0) break;                     // 没有正收益动作 → 剩下手牌钟末弃掉

        const { i, kind, target, power, id } = best;
        z.hand.splice(i, 1);
        if (kind === 'standDraw') { z.field = z.field || []; z.field.push(id); continue; }
        z.discard.push(id);

        if (kind === 'drawNext') { z.pendingDraw += power; continue; }
        if (kind === 'reclaim') { const got = []; for (let k = z.discard.length - 1; k >= 0 && got.length < power; k--) { if (z.discard[k] !== id) { got.push(z.discard[k]); z.discard.splice(k, 1); } } z.hand.push(...got); continue; }
        if (kind === 'reorder') { const mv = z.discard.splice(-power).reverse(); z.draw.unshift(...mv); continue; }
        if (kind === 'expelDeck') { const slot = stage[id] < 2 ? slotStage.findIndex((s, k) => s === stage[id] && k < 3) : -1; if (slot >= 0) slotStage[slot] = Math.min(2, stage[id] + 1); if (stage[id] < 2) stage[id]++; continue; }

        if (kind === 'revealCell') { cells[target].seen = cells[target].threat ? 'T' : 'S'; checks++; continue; }
        if (kind === 'markCell') { if (cells[target].clue === 0) cells[target].seen = 'S'; continue; }

        // 处理类（逐个，受场上剩余实体上限约束）
        for (let k = 0; k < power; k++) {
          const tgt = pick(cells, cols, rows, kind === 'killBoard' ? 'threat' : 'safe');
          if (tgt < 0) break;
          const p = belief(cells, cols, rows, tgt);
          const truth = cells[tgt].threat;
          const correct = kind === 'killBoard' ? truth : !truth;
          cells[tgt].occupied = false; cells[tgt].clue = null; cells[tgt].seen = null;
          recomputeClues(cells, cols, rows);
          if (truth) { removed++; threatLeft--; }
          if (kind === 'killBoard') { if (!truth) { misKill++; hp -= 1; } }
          else if (truth) { hurt++; hp -= 1; }                  // 保护/招募/驱逐 Threat 会伤人
          else if (kind === 'recruitBoard') { z.discard.push(RECRUIT_POOL[Math.floor(rand() * RECRUIT_POOL.length)]); }
          if (!truth && kind === 'expelBoard') freed++;
          void p;
        }
      }
      // 钟末：重排 + 弃光
      for (const f of z.field || []) if (CARD[f].kind === 'reorder') { const mv = z.discard.splice(-Math.round(POWER(f, stage[f]))).reverse(); z.draw.unshift(...mv); }
      z.discard.push(...z.hand); z.hand = [];
      if (traceRun) log.push(`  钟${clock + 1}: 抽${z.drawn - drawnAtStart} 累计 场上${cells.filter((c) => c.occupied).length} Threat剩${threatLeft} HP${hp}`);
    }

    z.discard.push(...(z.field || [])); z.field = [];
    const dmg = tieredDamage(threatLeft);
    hp -= dmg;
    if (threatLeft === 0) hp = Math.min(HP_MAX, hp + 1);
    score += removed * 22 - misKill * 10 + threatLeft * -12 + (threatLeft === 0 ? 80 : 0);
    nights.push({ night, startThreat, removed, left: threatLeft, dmg, hp, checks, hurt, misKill, expels, drawn: z.drawn - drawnAtStart });
    if (traceRun) log.push(`夜${night}末: Threat ${startThreat}→剩${threatLeft} 处理${removed} 查验${checks} 掉血${hp >= 0 ? '' : ''}${dmg} HP=${hp} 分数累计${score}`);
    if (hp <= 0) { dead = true; break; }
  }
  score += dead ? 0 : hp * 12;
  return { hp, score, dead, cleared: nights.filter((n) => n.left === 0).length, nights, log, removedTotal: nights.reduce((a, n) => a + n.removed, 0), threatTotal: nights.reduce((a, n) => a + n.startThreat, 0) };
}

// 选目标：uncertain = 最不确定；threat = belief 最高；safe = belief 最低
function pick(cells, cols, rows, mode) {
  let best = -1, bestV = null;
  for (const c of cells) {
    if (!c.occupied) continue;
    const p = belief(cells, cols, rows, c.idx);
    if (p === null) continue;
    let v;
    if (mode === 'threat') { if (p < 0.5) continue; v = p; if (bestV === null || v > bestV) { bestV = v; best = c.idx; } }
    else if (mode === 'safe') { if (p > 0.5) continue; v = 1 - p; if (bestV === null || v > bestV) { bestV = v; best = c.idx; } }
    else { v = 1 - Math.abs(0.5 - p) * 2; if (bestV === null || v > bestV) { bestV = v; best = c.idx; } }
  }
  return best;
}

// ── 跑批 ────────────────────────────────────────────────────────────────
const results = [];
for (let i = 0; i < RUNS; i++) {
  const r = playRun(mulberry32(SEED0 + i), DECK, TRACE !== null && Number(TRACE) === i);
  results.push(r);
}
const sc = results.map((r) => r.score).sort((a, b) => a - b);
const q = (p) => sc[Math.min(sc.length - 1, Math.floor(sc.length * p))];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const survive = results.filter((r) => !r.dead).length / RUNS;
const full = results.filter((r) => r.cleared === 5).length / RUNS;
const cov = mean(results.map((r) => r.removedTotal / Math.max(1, r.threatTotal)));

console.log(`\nA-1 空间层模型 v0.1 · ${RUNS} 局 · 牌组 ${DECK} · Threat 配置 ${params.board.nights.map((n) => n.threat.join('-')).join('/')}`);
console.log(`【存活】${(survive * 100).toFixed(1)}%  五夜全清 ${(full * 100).toFixed(1)}%  平均处理率 ${(cov * 100).toFixed(1)}%`);
console.log(`【分数】均值 ${Math.round(mean(sc))}  p20 ${q(0.2)}  p50 ${q(0.5)}  p80 ${q(0.8)}  p95 ${q(0.95)}`);
console.log('\n夜  尺寸    Threat  处理  漏  查验  误杀  掉血  牌组张数变化');
for (let i = 0; i < 5; i++) {
  const at = results.filter((r) => r.nights.length > i).map((r) => r.nights[i]);
  if (!at.length) continue;
  const a = (k) => (at.reduce((x, n) => x + n[k], 0) / at.length).toFixed(1);
  const dim = DIMS[i];
  console.log(`${i + 1}  ${dim[0]}x${dim[1]}  ${a('startThreat').padStart(4)}  ${a('removed').padStart(4)}  ${a('left').padStart(3)}  ${a('checks').padStart(4)}  ${a('misKill').padStart(4)}  ${a('dmg').padStart(4)}`);
}
const tr = results[TRACE !== null ? Number(TRACE) : 0];
if (tr) console.log(`\n── trace（第 ${TRACE ?? 0} 局）──\n` + tr.log.join('\n'));
