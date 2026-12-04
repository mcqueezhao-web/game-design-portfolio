// F6 · M3 白牌层模型 v0.4 —— 场上「实体池」结算 + 循环（抽牌/站场/取回/重排）+ 成长（驱逐牌库）
// 用法：node scripts/model/sim-d21.mjs [--runs 2000] [--deck bal|cycle] [--seed 1]
// 范围：只模拟夜晚阶段（白天阶段按负责人指示暂不加入）
// 约定：只读 math/baseline-kit.v1.json 与 math/params.v1.json，不读也不改游戏代码

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const kit = JSON.parse(readFileSync(path.join(repoRoot, 'math/baseline-kit.v1.json'), 'utf8'));
const params = JSON.parse(readFileSync(path.join(repoRoot, 'math/params.v1.json'), 'utf8'));

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const RUNS = Number(arg('--runs', 2000));
const SEED0 = Number(arg('--seed', 1));
const DECK = arg('--deck', 'bal');

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ri = (rand, a, b) => a + Math.floor(rand() * (b - a + 1));

const HP_MAX = params.run.health.max;
const ROUNDS = params.run.roundsPerNight[0];
const DRAW = params.run.drawPerRound;
const TIER = [[2, 0], [5, 1], [8, 2], [99, 3]];
const tieredDamage = (left) => (TIER.find(([cap]) => left <= cap)?.[1] ?? 3);

const CARD = Object.fromEntries(kit.cards.map((c) => [c.id, c]));
const RARITY = kit.multipliers.rarity;
const PRIORITY = { revealCell: 0, markCell: 0, drawNext: 1, reclaim: 1, reorder: 1, expelDeck: 1, killBoard: 2, protectBoard: 2, recruitBoard: 2, expelBoard: 2, standDraw: 3 };
// 招募获得的"角色卡"从这套里取（白牌层不自我复制，避免 招募→摸到招募 的膨胀）
const RECRUIT_POOL = ['R-KILL', 'R-PROTECT', 'B-EXPEL'];

function buildDeck(name) {
  const d = kit.decks[name];
  if (!d) throw new Error(`no deck ${name}`);
  const out = [];
  for (const [id, n] of Object.entries(d.cards)) for (let i = 0; i < n; i++) out.push(id);
  return out;
}

class Zones {
  constructor(cards) {
    this.drawPile = [...cards];
    this.discard = [];
    this.hand = [];
    this.field = [];
    this.pendingDraw = 0;
    this.drawn = 0;
    this.reshuffles = 0;
  }
  drawOne() {
    if (this.drawPile.length === 0) {
      this.drawPile = this.discard.slice().reverse(); // D14 洗牌 = 弃牌堆整堆倒转，不限次
      this.discard = [];
      this.reshuffles++;
      if (this.drawPile.length === 0) return null;
    }
    this.drawn++;
    return this.drawPile.shift();
  }
  draw(n) { for (let i = 0; i < n; i++) { const c = this.drawOne(); if (c) this.hand.push(c); } }
  playCard(idx) {
    const [c] = this.hand.splice(idx, 1);
    (CARD[c].kind === 'standDraw' ? this.field : this.discard).push(c);
    return c;
  }
  takeFromDiscard(n, excludeId) {
    const got = [];
    for (let i = this.discard.length - 1; i >= 0 && got.length < n; i--) {
      const id = this.discard[i];
      if (id === excludeId || CARD[id].color === '黄') continue; // 只能取「其他」非黄牌
      got.push(id); this.discard.splice(i, 1);
    }
    this.hand.push(...got);
    return got.length;
  }
  reorderToFront(n) {
    const moved = [];
    for (let i = 0; i < n && this.discard.length; i++) moved.push(this.discard.pop());
    this.drawPile.unshift(...moved);
    return moved.length;
  }
}

const ACC_BASE = 0.50;
const ACC_PER_INFO = 0.06;
const ACC_CAP = 0.90;

function playRun(rand, deckName) {
  const zones = new Zones(buildDeck(deckName));
  const stage = {};
  for (const id of Object.keys(CARD)) stage[id] = 0;
  const power = (id) => CARD[id].stages[stage[id]] * RARITY[CARD[id].rarity];

  let hp = HP_MAX, score = 0, dead = false;
  const nights = [];

  for (let night = 1; night <= params.run.roundsPerNight.length; night++) {
    const b = params.board.nights[night - 1];
    const T = ri(rand, b.threat[0], b.threat[1]);
    const P = ri(rand, b.population[0], b.population[1]);
    let boardLeft = P;                    // 调查区剩余实体
    let threatLeft = T;                   // 其中真 Threat（玩家不可见）
    let removedThreats = 0, safeRemoved = 0, misKill = 0, info = 0, played = 0, expels = 0;
    let acc = ACC_BASE;
    let verified = 0;          // 查验/标记获得的"确认目标"数：保护/招募只在确认过的目标上动手
    const drawnAtStart = zones.drawn;
    zones.field = [];

    for (let round = 1; round <= ROUNDS; round++) {
      let standExtra = 0;
      for (const f of zones.field) if (CARD[f].kind === 'standDraw') standExtra += Math.round(power(f));
      zones.draw(DRAW + standExtra + zones.pendingDraw);
      zones.pendingDraw = 0;

      let guard = 0;
      while (zones.hand.length && guard++ < 200) {
        let best = -1, bestP = 9;
        for (let i = 0; i < zones.hand.length; i++) {
          const p = PRIORITY[CARD[zones.hand[i]].kind] ?? 5;
          if (p < bestP) { bestP = p; best = i; }
        }
        if (best < 0) break;
        const id = zones.hand[best];
        const kind = CARD[id].kind;
        const p = power(id);
        const n = Math.max(1, Math.round(p));
        played++;
        zones.playCard(best);

        if (kind === 'revealCell' || kind === 'markCell') { info += p; acc = Math.min(ACC_CAP, ACC_BASE + ACC_PER_INFO * info); verified += n; continue; }
        if (kind === 'drawNext') { zones.pendingDraw += n; continue; }
        if (kind === 'reclaim') { zones.takeFromDiscard(n, id); continue; }
        if (kind === 'reorder') { zones.reorderToFront(n); continue; }
        if (kind === 'standDraw') { continue; }

        if (kind === 'expelDeck') {
          const hi = zones.hand.indexOf(id), di = zones.discard.lastIndexOf(id);
          if (hi >= 0) zones.hand.splice(hi, 1);
          else if (di >= 0) zones.discard.splice(di, 1);
          else continue;
          expels++; if (stage[id] < 2) stage[id]++;
          continue;
        }

        // 玩家决策：保护/招募是"动手即担责"的动作 —— 只对查验/标记确认过的目标使用，
        // 不确认就不打（宁可钟末弃掉），这才是真实玩家的打法
        let guaranteed = false;
        if (kind === 'protectBoard' || kind === 'recruitBoard') {
          if (verified <= 0) continue;
          verified--; guaranteed = true;
        }

        // 处理类：逐个结算，受场上实体数上限约束
        for (let k = 0; k < n; k++) {
          if (boardLeft <= 0) break;                       // 场上没人了 → 空放
          const aimThreat = kind === 'killBoard';          // 击杀瞄准"认为是 Threat"，其余瞄准"认为是 Safe"
          const hit = guaranteed ? true : rand() < acc;
          const targetIsThreat = aimThreat ? hit : !hit;   // 命中 = 判断正确
          boardLeft--;
          if (targetIsThreat && threatLeft > 0) {
            removedThreats++; threatLeft--;
            if (kind === 'recruitBoard' || kind === 'protectBoard') hp -= 1;  // 误招/误保 Threat 会伤人
          } else {
            safeRemoved++;
            if (targetIsThreat) { /* 真 Threat 但计数已满，按普通移出处理 */ }
            if (kind === 'killBoard') { misKill++; hp -= 1; }                              // 误杀好人
            if (kind === 'recruitBoard') zones.discard.push(RECRUIT_POOL[Math.floor(rand() * RECRUIT_POOL.length)]); // 招募 = 牌组壮大
          }
        }
      }
      for (const f of zones.field) if (CARD[f].kind === 'reorder') zones.reorderToFront(Math.round(power(f)));
      zones.discard.push(...zones.hand);
      zones.hand = [];
    }

    // 夜末：站场牌回到弃牌堆（122 实体守恒）
    zones.discard.push(...zones.field);
    zones.field = [];

    const left = threatLeft;
    const dmg = tieredDamage(left);
    hp -= dmg;
    if (left === 0) hp = Math.min(HP_MAX, hp + 1);

    score += removedThreats * 22 - misKill * 10 + left * -12 + (left === 0 ? 80 : 0);
    nights.push({ night, T, P, removed: removedThreats, left, dmg, acc: +acc.toFixed(2), hp, expels, played, drawn: zones.drawn - drawnAtStart, safeRemoved });
    if (hp <= 0) { dead = true; break; }
  }

  score += dead ? 0 : hp * 12;
  const cleared = nights.filter((n) => n.left === 0).length;
  const cov = nights.map((n) => (n.T ? n.removed / n.T : 1));
  return { hp, score, dead, cleared, avgCoverage: cov.reduce((a, b2) => a + b2, 0) / cov.length, totalExpels: nights.reduce((a, n) => a + n.expels, 0), nights };
}

const runs = [];
for (let i = 0; i < RUNS; i++) runs.push(playRun(mulberry32(SEED0 + i), DECK));
const sc = runs.map((r) => r.score).sort((a, b) => a - b);
const q = (p) => sc[Math.min(sc.length - 1, Math.floor(sc.length * p))];
const f = (n) => Math.round(n).toString();
const mean = sc.reduce((a, b) => a + b, 0) / sc.length;
const survive = runs.filter((r) => !r.dead).length / runs.length;
const fullClear = runs.filter((r) => r.cleared === 5).length / runs.length;
const cov = runs.reduce((a, r) => a + r.avgCoverage, 0) / runs.length;

console.log(`\nF6 · M3 白牌层模型 v0.4 · ${RUNS} 局 · 牌组 ${DECK}`);
console.log(`【生存】存活 ${(survive * 100).toFixed(1)}% | 五夜全清 ${(fullClear * 100).toFixed(1)}% | 平均处理率 ${(cov * 100).toFixed(1)}%`);
console.log(`【分数】均值 ${f(mean)} | p20 ${f(q(0.2))} | p50 ${f(q(0.5))} | p80 ${f(q(0.8))} | p95 ${f(q(0.95))}`);
console.log('\n夜  Threat  已处理  漏掉  掉血  准度  打出  摸牌  驱逐牌库');
for (let i = 0; i < 5; i++) {
  const at = runs.filter((r) => r.nights.length > i).map((r) => r.nights[i]);
  if (!at.length) continue;
  const avg = (k) => at.reduce((a, n) => a + n[k], 0) / at.length;
  console.log(`${i + 1}   ${avg('T').toFixed(1).padStart(4)}   ${avg('removed').toFixed(1).padStart(4)}   ${avg('left').toFixed(1).padStart(4)}   ${avg('dmg').toFixed(2).padStart(4)}   ${avg('acc').toFixed(2)}   ${avg('played').toFixed(1).padStart(4)}  ${avg('drawn').toFixed(1).padStart(4)}   ${avg('expels').toFixed(2)}`);
}
