// v3 白模可玩界面（W3）
// 操作参考旧版：点牌 → 点目标格；Enter 结束本钟；Esc 取消选择。
import {
  createRun, apply, legalActions, stageOf, occupied, leakedThreats,
} from '../core/v3/engine.js';
import { CARD_BY_ID, DECK_BAL, DECK_CYCLE } from '../core/v3/content.js';
import { BOARD } from '../config/v3-params.js';
import type { Action, CardDef, CardKind, EngineEvent, RunState, Stage, Color } from '../core/v3/types.js';

interface CtxLike { rng: unknown }
const { state: initial, ctx } = createRun(Date.now() % 100000, DECK_BAL);

let state: RunState = initial;
let selectedUid: number | null = null;
let deckChoice: 'bal' | 'cycle' = 'bal';

const app = document.getElementById('v3-app') as HTMLElement;
const toastEl = document.getElementById('v3-toast') as HTMLElement;

const TARGET_KIND: Partial<Record<CardKind, Action['kind']>> = {
  revealCell: 'check',
  markCell: 'mark',
  killBoard: 'kill',
  protectBoard: 'protect',
  recruitBoard: 'recruit',
  expelBoard: 'expel',
};

const KIND_LABEL: Record<CardKind, string> = {
  killBoard: '击杀场上',
  protectBoard: '保护场上',
  recruitBoard: '招募场上',
  expelBoard: '驱逐场上',
  revealCell: '查验一格',
  markCell: '标记一格',
  drawNext: '下次抽牌 +',
  standDraw: '站场：每钟额外抽',
  reclaim: '取回弃牌',
  reorder: '重排牌库',
  expelDeck: '驱逐牌库（升阶）',
};

const COLOR_CN: Record<Color, string> = { red: '红', green: '绿', blue: '蓝', yellow: '黄' };
const RARITY_CN = { common: '普通', epic: '史诗', legendary: '传奇' } as const;
const RARITY_POWER = { common: 1, epic: 1.5, legendary: 2.2 } as const;

function defOf(uid: number): CardDef | null {
  const card = state.zones.hand.find((c) => c.uid === uid);
  if (!card) return null;
  return CARD_BY_ID.get(card.defId) ?? null;
}

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.setTimeout(() => toastEl.classList.remove('show'), 1400);
}

function describe(e: EngineEvent): string | null {
  switch (e.type) {
    case 'CARD_PLAYED': {
      const def = CARD_BY_ID.get(e.defId);
      return `出牌 ${def ? def.name : e.defId}（阶段 ${['Base', 'R1', 'R2'][e.stage]}）`;
    }
    case 'ENTITY_REMOVED':
      return `${e.wasThreat ? '清除 Threat' : '移除 Safe'} @格${e.idx}`;
    case 'HP_CHANGED':
      return `生命 ${e.from} → ${e.to}（${e.reason}）`;
    case 'SCORE_CHANGED':
      return `分数 ${e.delta >= 0 ? '+' : ''}${e.delta}（${e.reason}）`;
    case 'NIGHT_STARTED':
      return `—— 夜${e.night} 开始：${e.cols}×${e.rows}，人口 ${e.population}，Threat ${e.threat}`;
    case 'NIGHT_ENDED':
      return `—— 夜${e.night} 结束：漏 ${e.leaked}，伤害 ${e.damage}${e.cleared ? '，全清！' : ''}`;
    case 'RUN_FINISHED':
      return `—— 一局结束：${e.survived ? '存活' : '死亡'}，分数 ${e.score}`;
    default:
      return null;
  }
}

function startRun(deck: 'bal' | 'cycle'): void {
  deckChoice = deck;
  const made = createRun(Date.now() % 100000, deck === 'cycle' ? DECK_CYCLE : DECK_BAL);
  state = made.state;
  selectedUid = null;
  render();
}

function selectedKind(): CardKind | null {
  if (selectedUid === null) return null;
  const def = defOf(selectedUid);
  return def ? def.kind : null;
}

function isInstant(kind: CardKind): boolean {
  return TARGET_KIND[kind] === undefined;
}

function clickCell(idx: number): void {
  const kind = selectedKind();
  if (kind === null || selectedUid === null) return;
  const act = TARGET_KIND[kind];
  if (!act) return;
  const cell = state.cells[idx];
  if (!cell || cell.state !== 'OCCUPIED') return;
  doApply({ kind: act, target: idx, uid: selectedUid } as Action);
}

function clickCard(uid: number): void {
  const def = defOf(uid);
  if (!def) return;
  if (isInstant(def.kind)) {
    selectedUid = null;
    doApply({ kind: 'play', uid });
    return;
  }
  selectedUid = selectedUid === uid ? null : uid;
  render();
}

function doApply(action: Action): void {
  const events = apply(state, action, ctx as never);
  selectedUid = null;
  const lines = events.map(describe).filter((l): l is string => Boolean(l));
  if (lines.length === 0) showToast('这个操作没有效果');
  render();
  if (state.phase === 'finished') showEnd();
  else if (lines.length > 0) showToast(lines[lines.length - 1] as string);
}

function showEnd(): void {
  if (document.querySelector('.overlay')) return;
  const survived = !state.dead;
  const rows = state.nightStats
    .map((n) => `<tr><td>夜${n.night}</td><td>${n.removed}</td><td>${n.leaked}</td><td>${n.damage}</td><td>${n.hpAfter}</td><td>${n.cleared ? '是' : '否'}</td></tr>`)
    .join('');
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="panel">
      <h2>${survived ? '活到了黎明' : '倒在了夜里'}</h2>
      <div class="sub">分数 <b>${state.score}</b> · 存活 <b>${survived ? '是' : '否'}</b> · 牌组 ${deckChoice} · 洗牌 ${state.zones.reshuffles} 次</div>
      <table>
        <thead><tr><th>夜</th><th>处理</th><th>漏 Threat</th><th>伤害</th><th>剩余 HP</th><th>全清</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="buttons" style="margin-top:16px">
        <button class="primary" id="again">再来一局</button>
        <button id="switch">换牌组（${deckChoice === 'bal' ? 'cycle' : 'bal'}）</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  (overlay.querySelector('#again') as HTMLButtonElement).onclick = () => {
    overlay.remove();
    startRun(deckChoice);
  };
  (overlay.querySelector('#switch') as HTMLButtonElement).onclick = () => {
    overlay.remove();
    startRun(deckChoice === 'bal' ? 'cycle' : 'bal');
  };
}

function render(): void {
  const selected = selectedUid;
  const kind = selectedKind();
  const targetable = kind !== null && !isInstant(kind);

  const hpHearts = `${'♥'.repeat(Math.max(0, state.hp))}${'♡'.repeat(Math.max(0, state.hpMax - state.hp))}`;
  const cfg = BOARD[state.night - 1];
  const threatRange = cfg ? cfg.threat : ([occupied(state), occupied(state)] as const);
  const totalClocks = 6;

  const cellsHtml = state.cells.map((c) => {
    const classes = ['cell'];
    if (c.state === 'EMPTY') classes.push('empty');
    if (c.state === 'CLEARED') classes.push('cleared');
    if (targetable && c.state === 'OCCUPIED') classes.push('targetable');
    const dot = c.state === 'OCCUPIED' && c.color ? `<span class="dot ${c.color}"></span>` : '';
    const mark = c.revealed ? `<span class="mark ${c.revealed === 'T' ? 't' : 's'}">${c.revealed}</span>` : '';
    // 旧版语义：只有被"标记"的格子才公开数字；未标记只显示公开颜色
    const body = c.state === 'OCCUPIED'
      ? (c.marked ? `<span class="clue">${c.clue === null ? '·' : c.clue}</span>` : '<span class="clue unknown">?</span>')
      : (c.state === 'CLEARED' ? '×' : '');
    const title = `格 ${c.idx}${c.state === 'OCCUPIED' ? ` · 公开颜色 ${c.color ? COLOR_CN[c.color] : '?'} · ${c.marked ? `数字 ${c.clue}` : '数字未公开（需标记）'}` : ''}`;
    return `<div class="${classes.join(' ')}" data-idx="${c.idx}" title="${title}">${dot}${mark}${body}</div>`;
  }).join('');

  const handHtml = state.zones.hand.length === 0
    ? '<div class="hand-empty">手牌为空 —— 结束本钟进入下一钟</div>'
    : state.zones.hand.map((card) => {
      const def = CARD_BY_ID.get(card.defId);
      if (!def) return '';
      const stage = stageOf(state, def.id) as Stage;
      const value = def.stages[stage] * RARITY_POWER[def.rarity];
      const cls = ['card'];
      if (selected === card.uid) cls.push('selected');
      if (isInstant(def.kind)) cls.push('instant');
      return `<div class="${cls.join(' ')}" data-uid="${card.uid}" title="${KIND_LABEL[def.kind]}">
        <div class="name" style="color: var(--${def.color})">${def.name}</div>
        <div class="meta">${COLOR_CN[def.color]} · ${RARITY_CN[def.rarity]} · ${['Base', 'R1', 'R2'][stage]} → ${value}</div>
      </div>`;
    }).join('');

  const recent = state.log.slice(-14).map(describe).filter((l): l is string => Boolean(l));

  app.innerHTML = `
    <div class="hud">
      <span>夜 <b>${state.night}</b>/5</span>
      <span>钟 <b>${state.clock}</b>/${totalClocks}</span>
      <span class="hp" title="生命">${hpHearts}</span>
      <span class="score">分数 <b>${state.score}</b></span>
      <span>场上 <b>${occupied(state)}</b> · 本夜初始威胁 <b>${threatRange[0]}–${threatRange[1]}</b></span>
      <span class="spacer"></span>
      <span>牌库 ${state.zones.draw.length} · 弃 ${state.zones.discard.length} · 手 ${state.zones.hand.length}</span>
    </div>
    <div class="layout">
      <div class="board-wrap">
        <div class="board" style="grid-template-columns: repeat(${state.cols}, minmax(54px, 84px))">${cellsHtml}</div>
        <div class="hand">${handHtml}</div>
        <div class="buttons">
          <button class="primary" id="endClock">结束本钟（Enter）</button>
          <button id="restart">重开一局（R）</button>
          ${selected !== null ? '<button id="cancel">取消选择（Esc）</button>' : ''}
        </div>
      </div>
      <div class="side">
        <h3>日志</h3>
        <div class="log">${recent.map((l) => `<div>${l}</div>`).join('') || '<div>（暂无）</div>'}</div>
        <h3 style="margin-top:14px">提示</h3>
        <div class="log" style="max-height:none">
          <div>数字 = 本格 + 八邻中存活 Threat 数（实时重算）</div>
          <div>数字只在"已标记"的格子显示；未标记显示 ?（需要用标记牌公开）</div>
          <div>查验/标记 → 确认身份；确认后再击杀/保护/招募最稳</div>
          <div>夜末漏 Threat 会按阶梯扣血；全清回 1 血</div>
        </div>
      </div>
    </div>`;

  app.querySelectorAll<HTMLElement>('.cell').forEach((el) => {
    el.addEventListener('click', () => clickCell(Number(el.dataset.idx)));
  });
  app.querySelectorAll<HTMLElement>('.card').forEach((el) => {
    el.addEventListener('click', () => clickCard(Number(el.dataset.uid)));
  });
  (app.querySelector('#endClock') as HTMLButtonElement).onclick = () => doApply({ kind: 'endClock' });
  (app.querySelector('#restart') as HTMLButtonElement).onclick = () => {
    document.querySelector('.overlay')?.remove();
    startRun(deckChoice);
  };
  const cancel = app.querySelector('#cancel') as HTMLButtonElement | null;
  if (cancel) cancel.onclick = () => { selectedUid = null; render(); };
}

window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') { doApply({ kind: 'endClock' }); return; }
  if (ev.key === 'Escape') { selectedUid = null; render(); return; }
  if (ev.key === 'r' || ev.key === 'R') { startRun(deckChoice); return; }
  const n = Number(ev.key);
  if (Number.isInteger(n) && n >= 1 && n <= 9) {
    const card = state.zones.hand[n - 1];
    if (card) clickCard(card.uid);
  }
});

// 自检：命令行/测试环境（无 DOM）不执行渲染
if (app) {
  // 冒烟用的合法动作检查，避免"界面能点但引擎不认"
  const acts = legalActions(state);
  if (acts.length === 0) showToast('引擎没有给出合法动作（异常）');
  startRun('bal');
}
