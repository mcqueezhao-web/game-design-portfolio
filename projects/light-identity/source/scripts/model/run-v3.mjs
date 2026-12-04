// v3 白模 CLI：跑一局（可选打印完整日志），用于验证引擎与流程
// 用法：npm run build && node scripts/model/run-v3.mjs --seed 1 [--deck bal|cycle] [--runs 500]
import { createRun, legalActions, apply, stageOf, powerOf } from '../../dist/src/core/v3/engine.js';
import { CARD_BY_ID } from '../../dist/src/core/v3/content.js';
import { DECK_BAL, DECK_CYCLE } from '../../dist/src/core/v3/content.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = Number(arg('--seed', 1));
const RUNS = Number(arg('--runs', 1));
const DECK = arg('--deck', 'bal');
const deck = DECK === 'cycle' ? DECK_CYCLE : DECK_BAL;

function belief(state, idx) {
  const cell = state.cells[idx];
  if (!cell || cell.state !== 'OCCUPIED') return null;
  if (cell.revealed === 'T') return 1;
  if (cell.revealed === 'S') return 0;
  if (cell.clue === 0) return 0;
  const { cols, rows } = state;
  const x = idx % cols, y = Math.floor(idx / cols);
  let knownT = 0, unknown = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
    const other = state.cells[ny * cols + nx];
    if (!other || other.state !== 'OCCUPIED') continue;
    if (other.revealed === 'T') knownT++;
    else if (other.revealed !== 'S' && other.clue !== 0) unknown++;
  }
  const rest = Math.max(0, (cell.clue ?? 0) - knownT);
  return unknown === 0 ? 0 : Math.min(1, rest / unknown);
}

function handKind(state, kind) {
  return state.zones.hand.find((c) => CARD_BY_ID.get(c.defId)?.kind === kind) ?? null;
}

/** v3.0 简易代理：先确认→再击杀→再保命→再运营（仅用于冒烟，不是 L2 代理） */
function choose(state) {
  const occ = state.cells.filter((c) => c.state === 'OCCUPIED');
  const acts = legalActions(state);
  const has = (k) => acts.some((a) => a.kind === k);

  const revT = occ.find((c) => c.revealed === 'T');
  if (revT && has('kill')) return { kind: 'kill', target: revT.idx };

  const revS = occ.find((c) => c.revealed === 'S' || c.clue === 0);
  if (revS) {
    if (has('protect')) return { kind: 'protect', target: revS.idx };
    if (has('recruit')) return { kind: 'recruit', target: revS.idx };
    if (has('expel')) return { kind: 'expel', target: revS.idx };
  }

  if (has('check')) {
    const target = occ.filter((c) => c.revealed === null).sort((a, b) => (b.clue ?? 0) - (a.clue ?? 0))[0];
    if (target) return { kind: 'check', target: target.idx };
  }
  if (has('mark')) {
    const target = occ.find((c) => c.revealed === null);
    if (target) return { kind: 'mark', target: target.idx };
  }
  if (has('kill')) {
    const target = [...occ].sort((a, b) => (belief(state, b.idx) ?? 0) - (belief(state, a.idx) ?? 0))[0];
    if (target && (belief(state, target.idx) ?? 0) >= 0.5) return { kind: 'kill', target: target.idx };
  }
  for (const kind of ['drawNext', 'reclaim', 'reorder', 'expelDeck', 'standDraw']) {
    const card = handKind(state, kind);
    if (card) return { kind: 'play', uid: card.uid };
  }
  return { kind: 'endClock' };
}

function playOne(seed, verbose) {
  const { state, ctx } = createRun(seed, deck);
  let steps = 0;
  while (state.phase !== 'finished' && steps++ < 5000) {
    const action = choose(state);
    const events = apply(state, action, ctx);
    if (verbose) {
      const label = action.kind === 'play'
        ? `出牌 ${CARD_BY_ID.get(state.zones.hand.find((c) => c.uid === action.uid)?.defId ?? '')?.name ?? '?'}`
        : action.kind;
      const interesting = events.filter((e) => e.type !== 'CLUE_CHANGED');
      if (interesting.length) {
        const desc = interesting.map((e) => e.type).join(',');
        if (action.kind !== 'endClock' || true) {
          console.log(`[夜${state.night} 钟${state.clock + 1}] ${label}${'target' in action ? ` → 格${action.target}` : ''}  ${desc}`);
        }
      }
    }
    if (action.kind === 'endClock' && verbose) {
      console.log(`  ── 夜${state.night} 钟${state.clock + 1} 结束 | HP ${state.hp} | 分数 ${state.score} | 场上 ${state.cells.filter((c) => c.state === 'OCCUPIED').length} | 牌库${state.zones.draw.length} 弃${state.zones.discard.length} 手${state.zones.hand.length}`);
    }
  }
  return { state, steps };
}

const results = [];
for (let i = 0; i < RUNS; i++) {
  const { state } = playOne(SEED + i, RUNS === 1);
  results.push({ survived: !state.dead, score: state.score, hp: state.hp, nights: state.nightStats });
}
if (RUNS === 1) {
  const { state } = playOne(SEED, false);
  console.log('\n=== 总结 ===');
  for (const n of state.nightStats) {
    console.log(`夜${n.night}: 移除${n.removed} 漏${n.leaked} 伤害${n.damage} HP=${n.hpAfter} 清场=${n.cleared}`);
  }
  console.log(`结果: ${state.dead ? '死亡' : '存活'} | 分数 ${state.score} | HP ${state.hp} | 阶段 ${JSON.stringify(state.stage)} | 重洗 ${state.zones.reshuffles} 次 | 抽牌 ${state.zones.drawnTotal}`);
} else {
  const survived = results.filter((r) => r.survived).length;
  const scores = results.map((r) => r.score).sort((a, b) => a - b);
  const q = (p) => scores[Math.min(scores.length - 1, Math.floor(scores.length * p))];
  console.log(`\nv3 引擎冒烟 · ${RUNS} 局 · 牌组 ${DECK}`);
  console.log(`存活 ${(survived / RUNS * 100).toFixed(1)}% | 分数 均值 ${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)} p20 ${q(0.2)} p50 ${q(0.5)} p80 ${q(0.8)}`);
}
