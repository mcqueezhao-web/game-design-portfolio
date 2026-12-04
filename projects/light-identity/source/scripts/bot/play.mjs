// 让"扫雷高手"自动玩家跑真引擎：一条命令打 N 局并汇总。
//
// 用法：
//   node scripts/bot/play.mjs 50              # 打 50 局，打印汇总
//   node scripts/bot/play.mjs 1 --trace       # 打 1 局，逐钟打印（含推理统计）
//   node scripts/bot/play.mjs 20 --deck cycle # 换牌组（base|cycle）
import { newRun, dispatch, setCatalog } from '../../dist/src/core/engine.js';
setCatalog('r6');
import { rules } from '../../dist/src/config/rules.js';
import { whiteDecks } from '../../dist/src/content/white-model.js';
import { publicBoard, definition } from '../../dist/src/core/queries.js';
import { decide } from './policy.mjs';
import { buildKnowledge } from './minesweeper.mjs';

const args = process.argv.slice(2);
const count = Number(args[0] ?? 20);
const trace = args.includes('--trace');
const deckFlag = args.indexOf('--deck');
const deck = deckFlag >= 0 ? args[deckFlag + 1] : 'base';
// 夜末维护阶段的驱逐上限（用于测"玩家需要多少次驱逐才能构筑好牌库"）
globalThis.__MAINT_BUDGET = Number(process.env.EXPEL_BUDGET ?? 99);
// 威胁曲线 A/B：THREATS='2-3,3-4,4-5,5-6,6-7'（5 段 min-max，逗号分隔）覆盖 rules.nights
const thrOv = process.env.THREATS;
if (thrOv) {
  const parts = thrOv.split(',').map(p => p.trim().split('-').map(Number));
  rules.nights.forEach((n, i) => {
    if (parts[i] && parts[i].length === 2 && parts[i].every(Number.isFinite)) {
      n.threatMin = parts[i][0]; n.threatMax = parts[i][1];
    }
  });
}

function playOne(seed) {
  // deck='base' → 引擎真实起手牌组（startingDeck）；其余 → 白模牌组 wm-<name>
  const deckIds = deck === 'base' ? undefined : (whiteDecks[`wm-${deck}`] ?? whiteDecks.wmStart);
  const metaTalents = process.env.META_TALENTS ? process.env.META_TALENTS.split(',').filter(Boolean) : [];
  const metaDifficulty = process.env.META_DIFFICULTY ?? 'n0';
  let s = newRun(seed, ['base'], false, deckIds, { talents: metaTalents, difficulty: metaDifficulty });
  const log = [];
  const stats = { seed, commands: 0, info: 0, kills: 0, recruits: 0, protects: 0, banishes: 0, plays: 0, nights: [], knowledge: [] };
  let lastNight = -1;
  let guard = 0;
  while (guard++ < 20000) {
    if (s.night !== lastNight) {
      lastNight = s.night;
      const k = buildKnowledge(publicBoard(s));
      stats.knowledge.push({ night: s.night + 1, unknown: k.unknownCount, certain: k.certainCount, contradiction: k.contradiction });
      if (trace) {
        console.log(`\n=== 第 ${s.night + 1} 夜 · 钟 ${s.round} === 生命 ${s.health}/${s.maxHealth} 场上 ${s.board.filter(c => c.present).length} 人 · 开局可确定 ${k.certainCount} 人`);
      }
    }
    const cmd = decide(s);
    if (!cmd) break;
    const before = s;
    const result = dispatch(s, cmd);
    if (result.error) {
      // 兜底：不能打的牌就弃掉/结束本钟，避免卡死
      if (trace) console.log('  ! 指令被拒：', cmd.type, result.error);
      const chain = s.phase.kind === 'target' ? [{ type: 'cancel' }]
        : s.phase.kind === 'choice' ? [{ type: 'confirmChoice' }]
        : s.phase.kind === 'discard' ? (s.hand[0] ? [{ type: 'discard', cardId: s.hand[0] }] : [{ type: 'endNight' }])
        : s.phase.kind === 'maintenance' ? [{ type: 'endMaintenance' }]
        : s.phase.kind === 'playing' ? [{ type: 'endRound' }, { type: 'endNight' }]
        : [{ type: 'continue' }];
      let advanced = false;
      for (const fb of chain) {
        const r2 = dispatch(s, fb);
        if (!r2.error) { s = r2.state; stats.commands++; advanced = true; break; }
      }
      if (!advanced) break;
      continue;
    }
    s = result.state;
    stats.commands++;
    if (cmd.type === 'play' || cmd.type === 'activate') {
      stats.plays++;
      const d = definition(s, cmd.cardId);
      if (d) {
        if (d.effect === 'mark' || d.effect === 'inspect') stats.info++;
        else if (d.effect === 'kill') stats.kills++;
        else if (d.effect === 'recruit') stats.recruits++;
        else if (d.effect === 'protect') stats.protects++;
        else if (d.effect === 'banish' || d.effect === 'purge') stats.banishes++;
      }
    }
    if (cmd.type === 'play' || cmd.type === 'activate') {
      const effect = cmd.cardId ? s.cards?.[cmd.cardId]?.definitionId ?? '' : '';
      if (trace) console.log(`  · ${cmd.type} ${cmd.cardId}`);
      if (effect) {
        if (effect.includes('mark') || effect.includes('inspect')) stats.info++;
      }
    }
    if (trace && cmd.type === 'target') console.log(`  → 目标 ${cmd.targetId}`);
    if (trace && cmd.type === 'endRound') {
      const k = buildKnowledge(publicBoard(s));
      console.log(`  [钟末] 可确定 ${k.certainCount}/${k.unknownCount + k.certainCount} · 生命 ${s.health} · 分 ${s.score}`);
    }
    log.push(cmd);
    // 记录夜末统计
    if (s.phase.kind === 'result' || s.phase.kind === 'failed') {
      const r = s.lastResult;
      const leak = r?.lines?.find((l) => l.label?.includes('漏 Threat'));
      stats.nights.push({ night: s.night + 1, score: r?.score ?? null, health: s.health, alive: s.phase.kind === 'result', leak: leak?.label ?? null,
        deck: s.hand.length + s.draw.length + s.discard.length, expelled: r?.expelled?.length ?? 0, plays: stats.plays });
      stats.plays = 0;
      if (s.phase.kind === 'failed') { stats.outcome = 'failed'; stats.reason = s.phase.reason; break; }
      if (s.night >= 4) { stats.outcome = 'complete'; break; }
    }
    if (before === s) break;
  }
  stats.outcome ??= 'truncated';
  stats.score = s.score;
  stats.nightsPlayed = s.night + 1;
  stats.expelled = stats.nights.reduce((a, n) => a + (n.expelled ?? 0), 0);
  stats.deckEnd = s.hand.length + s.draw.length + s.discard.length;
  return stats;
}

if (count === 1 && trace) {
  const r = playOne(1);
  console.log('\n结果：', r.outcome, '· 夜数', r.nightsPlayed, '· 生命', r.nights.at(-1)?.health, '· 总分', r.score);
  console.log('推理快照：', r.knowledge);
} else {
  const runs = [];
  for (let seed = 1; seed <= count; seed++) runs.push(playOne(seed));
  const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const complete = runs.filter((r) => r.outcome === 'complete').length;
  const failed = runs.filter((r) => r.outcome === 'failed');
  const deathNight = {};
  for (const r of failed) deathNight[r.nightsPlayed] = (deathNight[r.nightsPlayed] ?? 0) + 1;
  console.log(`扫雷高手 bot：${count} 局（牌组 ${deck}）`);
  console.log(`  通关（活到第五夜末）: ${complete}/${count} = ${((complete / count) * 100).toFixed(1)}%`);
  console.log(`  死亡分布（第几夜）:`, deathNight);
  console.log(`  平均存活夜数: ${avg(runs.map((r) => r.nightsPlayed)).toFixed(2)} / 5`);
  console.log(`  平均总分: ${avg(runs.map((r) => r.score)).toFixed(1)}`);
  console.log(`  平均指令数: ${avg(runs.map((r) => r.commands)).toFixed(0)}`);
  const lastHealth = runs.map((r) => r.nights.at(-1)?.health ?? 0);
  console.log(`  每夜平均生命:`, [0, 1, 2, 3, 4].map((i) => avg(runs.map((r) => r.nights[i]?.health ?? 0)).toFixed(2)).join(' / '));
  const leakOf = (i) => avg(runs.map((r) => { const m = /漏 Threat (\d+)/.exec(r.nights[i]?.leak ?? ''); return m ? Number(m[1]) : 0; }));
  console.log(`  每夜漏 Threat（均值）:`, [0, 1, 2, 3, 4].map((i) => leakOf(i).toFixed(1)).join(' / '));
  console.log(`  动作构成（均值/局）: 信息 ${avg(runs.map((r) => r.info)).toFixed(0)} · 击杀 ${avg(runs.map((r) => r.kills)).toFixed(0)} · 招募 ${avg(runs.map((r) => r.recruits)).toFixed(0)} · 保护 ${avg(runs.map((r) => r.protects)).toFixed(0)} · 驱逐 ${avg(runs.map((r) => r.banishes)).toFixed(0)}`);
  console.log(`  每夜出牌数（均值）:`, [0, 1, 2, 3, 4].map((i) => avg(runs.map((r) => Number.isFinite(r.nights[i]?.plays) ? r.nights[i].plays : 0)).toFixed(1)).join(' / '));
  console.log(`  开局可确定人数（均值）:`, [0, 1, 2, 3, 4].map((i) => avg(runs.map((r) => r.knowledge[i]?.certain ?? 0)).toFixed(1)).join(' / '));
}
