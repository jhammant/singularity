// Shared controls, formatting, the reader's scenario state, and numbers quoted from the paper.
import { h } from './chart.js';
import * as M from '../model.js';

export const COL = {
  constant: 'var(--c-constant)',
  rising: 'var(--c-rising)',
  uneven: 'var(--c-uneven)',
  you: 'var(--you)',
  ref: 'var(--ref)',
  dot: 'var(--dot)',
  // ordered light to dark, for lambda = 0.1, 0.25, 0.5, 1
  constantRamp: ['#fbd3ba', '#f5a172', '#e76624', '#ad4a14'],
  risingRamp: ['#b6d5f8', '#6aabf1', '#338ced', '#1b64be'],
  unevenRamp: ['#0b6f5c', '#00a888', '#5fd3bb', '#b5efe2'],
};

/** Numbers as published in the paper (not recomputed here). */
export const PAPER = {
  share2028: { all: 69, constant: 44, rising: 94 },
  median300: { all: 'Jun 2028', constant: 'Feb 2029', rising: 'Jan 2028' },
  risingExplosive: 82,
  measurement: {
    factor: 2.1, ci: [1.7, 2.6],
    all: { low: 39, base: 69, high: 96 },
    constant: { low: 6, base: 44, high: 92 },
    rising: { low: 71, base: 94, high: 100 },
  },
  table1: [
    { key: 'baseline', label: 'No pacing', share: 69, all: null, explosive: null, transition: null },
    { key: 'wait1', label: 'Wait 1 month', share: 57, all: 3.5, explosive: 3.4, transition: 3.5 },
    { key: 'wait2', label: 'Wait 2 months', share: 47, all: 6.4, explosive: 5.9, transition: 6.5 },
    { key: 'wait3', label: 'Wait 3 months', share: 39, all: 9.0, explosive: 7.9, transition: 9.1 },
    { key: 'freeze', label: 'Freeze inputs', share: 42, all: 12.6, explosive: 3.4, transition: 67.4 },
    { key: 'freezeWait3', label: 'Freeze and wait 3 months', share: 20, all: 30.7, explosive: 15.7, transition: 95.9 },
  ],
};

export const NOT_PROB = 'These shares reflect the paper’s grid of parameter values. They are not probabilities.';

/* ---------- formatting ---------- */

export const fmt = {
  n: (v, d = 0) => (v == null || !Number.isFinite(v) ? '–' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })),
  pct: (v) => `${Math.round(v * 100)}%`,
  month: (t) => (t == null || !Number.isFinite(t) ? '' : M.formatMonth(t)),
  years2025: (pts) => (pts / M.C.PACE_2025),
  /** "about 3 weeks" without a doubled "about". */
  horizon: (aeci) => String(M.formatHorizon(M.horizonHours(aeci))).replace(/^about\s+/i, ''),
  months: (m) => {
    if (m == null || Number.isNaN(m)) return '–';
    if (!Number.isFinite(m)) return 'never reaches 300';
    const a = Math.abs(m);
    if (a < 0.05) return 'no change';
    if (a < 24) return `${a < 10 ? fmt.n(a, 1) : fmt.n(a)} month${Math.abs(a - 1) < 0.05 ? '' : 's'}`;
    return `${fmt.n(a / 12, 1)} years`;
  },
  pace: (pts) => {
    if (pts == null) return '–';
    if (!Number.isFinite(pts)) return '∞';
    const y = pts / M.C.PACE_2025;
    return y >= 100 ? fmt.n(y) : fmt.n(y, 1);
  },
};

/* ---------- controls ---------- */

/**
 * The pins under a dial's track: one real button for each value the paper uses. A click sets the
 * slider and fires its input event, so everything downstream behaves as if the reader had dragged it.
 * One tab stop for the row; the arrow keys move between pins.
 */
function paperPins(cfg, input) {
  const list = cfg.paper.filter((p) => p.value >= cfg.min && p.value <= cfg.max).sort((a, b) => a.value - b.value);
  const format = cfg.format || ((v) => String(v));
  const name = cfg.sym && cfg.sym !== 'sK' ? cfg.sym : null;
  const TRACK = 250; // a narrow track, in px: used only to decide which value labels would collide
  const xs = list.map((p) => 8 + (TRACK - 16) * ((p.value - cfg.min) / (cfg.max - cfg.min)));
  const rowEnd = [-Infinity, -Infinity];
  let rows = 1;
  const buttons = list.map((pin, i) => {
    const text = pin.short ?? String(pin.value);
    const half = (text.length * 6.2 + 6) / 2;
    const row = rowEnd[0] <= xs[i] - half ? 0 : rowEnd[1] <= xs[i] - half ? 1 : -1;
    if (row >= 0) rowEnd[row] = xs[i] + half;
    if (row === 1) rows = 2;
    const gap = Math.min(i ? xs[i] - xs[i - 1] : Infinity, i < list.length - 1 ? xs[i + 1] - xs[i] : Infinity);
    const said = name ? `Set ${name} to ${format(pin.value)}, ${pin.label}` : `${cfg.label}: set to ${format(pin.value)}, ${pin.label}`;
    const b = h('button', { type: 'button', class: 'dial-pin', 'aria-pressed': 'false', 'aria-label': said, title: `${format(pin.value)}: ${pin.label}`, tabindex: i ? -1 : 0, 'data-value': pin.value },
      h('span', { class: 'dial-pin-mark', 'aria-hidden': 'true' }),
      row >= 0 ? h('span', { class: `dial-pin-val${row ? ' is-low' : ''}`, 'aria-hidden': 'true', text }) : null);
    b.style.setProperty('--at', ((pin.value - cfg.min) / (cfg.max - cfg.min)).toFixed(4));
    b.style.setProperty('--w', `${Math.max(12, Math.min(24, Math.floor(gap) - 1))}px`);
    b.addEventListener('click', () => {
      if (input.disabled) return;
      input.value = pin.value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return b;
  });
  const el = h('div', { class: `dial-pins${rows === 2 ? ' has-two' : ''}`, role: 'toolbar', 'aria-label': `Values the paper uses${name ? ` for ${name}` : ''}` }, buttons);
  el.addEventListener('keydown', (ev) => {
    const at = buttons.indexOf(document.activeElement);
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: buttons.length - 1 }[ev.key];
    if (at < 0 || to == null || !buttons[to]) return;
    ev.preventDefault();
    buttons.forEach((b, i) => { b.tabIndex = i === to ? 0 : -1; });
    buttons[to].focus();
  });
  const tol = Math.max(1e-9, (+cfg.step || 0) / 2 - 1e-9);
  return {
    el,
    /** Marks the pin the value sits on, if any, and returns it. */
    mark(v) {
      const on = list.findIndex((p) => Math.abs(p.value - v) < tol);
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === on)));
      if (on >= 0 && !el.contains(document.activeElement)) buttons.forEach((b, i) => { b.tabIndex = i === on ? 0 : -1; });
      return on >= 0 ? list[on] : null;
    },
    disable(flag) { for (const b of buttons) b.disabled = flag; },
  };
}

/**
 * A labelled slider ("fader"). cfg: {id, label, sym, min, max, step, value, format(v), say(v), lo, hi, marks: [values],
 *   paper: [{value, label, short}], explain(v)}
 * `paper` puts a pin under the track at each value the paper uses (see paperPins); `label` finishes the
 * sentence "Set λ to 0.5, …" and is shown under the dial while the value sits on that pin, and `short`
 * is the text under the pin (the value itself if left out). `explain` returns a line of plain English
 * for the current value, shown under the dial (class dial-explain) and repainted with the value.
 * Returns {el, input, get(), set(v)}; calls onInput(value) on change.
 */
export function dial(cfg, onInput) {
  const input = h('input', { type: 'range', id: cfg.id, min: cfg.min, max: cfg.max, step: cfg.step, value: cfg.value });
  const out = h('output', { for: cfg.id, class: 'dial-val' });
  const format = cfg.format || ((v) => String(v));
  const pins = cfg.paper?.length ? paperPins(cfg, input) : null;
  const pinNote = pins ? h('p', { class: 'dial-pin-note', id: `${cfg.id}-paper`, hidden: true }) : null;
  const explain = cfg.explain ? h('p', { class: 'dial-explain', id: `${cfg.id}-explain` }) : null;
  const described = [pinNote, explain].filter(Boolean).map((el) => el.id).join(' ');
  if (described) input.setAttribute('aria-describedby', described);
  const paint = () => {
    const v = +input.value;
    out.textContent = format(v);
    input.setAttribute('aria-valuetext', (cfg.say || format)(v));
    input.style.setProperty('--fill', `${((v - cfg.min) / (cfg.max - cfg.min)) * 100}%`);
    if (pins) {
      const on = pins.mark(v);
      pinNote.hidden = !on;
      pinNote.textContent = on ? `${on.label.charAt(0).toUpperCase()}${on.label.slice(1)}.` : '';
    }
    if (explain) explain.textContent = cfg.explain(v) || '';
  };
  input.addEventListener('input', () => { paint(); onInput?.(+input.value); });
  const label = h('label', { for: cfg.id },
    cfg.sym ? h('span', { class: 'dial-sym', 'aria-hidden': 'true' }, cfg.sym === 'sK' ? [document.createTextNode('s'), h('sub', { text: 'K' })] : document.createTextNode(cfg.sym)) : null,
    h('span', { text: cfg.label }));
  const el = h('div', { class: 'dial' },
    h('div', { class: 'dial-head' }, label, out),
    input,
    pins?.el,
    cfg.lo || cfg.hi ? h('div', { class: 'dial-ends', 'aria-hidden': 'true' }, h('span', { text: cfg.lo || '' }), h('span', { text: cfg.hi || '' })) : null,
    pinNote,
    explain,
  );
  paint();
  return {
    el, input,
    get: () => +input.value,
    set: (v) => { input.value = v; paint(); },
    disable: (flag, why) => { input.disabled = flag; pins?.disable(flag); el.classList.toggle('is-off', flag); if (why) el.title = flag ? why : ''; },
  };
}

/** A segmented choice (radio group). options: [{value, label}] */
export function choice({ name, legend: lg, options, value }, onChange) {
  const el = h('fieldset', { class: 'choice' }, h('legend', { text: lg }));
  const row = h('div', { class: 'choice-row' });
  el.append(row);
  const inputs = options.map((opt) => {
    const id = `${name}-${String(opt.value).replace(/[^a-z0-9]/gi, '')}`;
    const input = h('input', { type: 'radio', name, id, value: opt.value });
    input.checked = String(opt.value) === String(value);
    input.addEventListener('change', () => { if (input.checked) onChange?.(opt.value); });
    row.append(h('span', { class: 'choice-opt' }, input, h('label', { for: id, text: opt.label })));
    return input;
  });
  return {
    el,
    get: () => options[inputs.findIndex((i) => i.checked)]?.value,
    set: (v) => inputs.forEach((i, k) => { i.checked = String(options[k].value) === String(v); }),
  };
}

/** Run fn at most once per animation frame. */
export function frame(fn) {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fn(); });
  };
}

/** Run a list of small jobs one per frame, so sliders stay responsive. Returns a cancel function. */
export function trickle(jobs, done) {
  let live = true;
  let i = 0;
  const step = () => {
    if (!live) return;
    if (i >= jobs.length) { done?.(); return; }
    jobs[i++]();
    setTimeout(step, 0);
  };
  setTimeout(step, 0);
  return () => { live = false; };
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- the reader's scenario (shared by the playground and the pacing lab) ---------- */

/**
 * The dates pacing can start on: today (11 December 2026), then each month from January 2027, the
 * paper's date, to January 2029. Decimal years; a month is a twelfth of a year.
 */
export const START_DATES = [M.T_NOW, ...Array.from({ length: 25 }, (_, k) => 2027 + k / 12)];
/** The start date nearest to a decimal year. */
export function snapStart(t) {
  return START_DATES.reduce((best, d) => (Math.abs(d - t) < Math.abs(best - t) ? d : best));
}
/** "11 Dec 2026" for today, otherwise the month: "Jul 2027". */
export function startLabel(t) {
  return t < 2027 - 1e-6 ? '11 Dec 2026' : M.formatMonth(t + 0.01);
}

export const DEFAULTS = { mode: 'rising', lambda: 0.5, sK: 0.75, c: 6, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2, policy: 'none', wait: 3, cut: 0, start: M.C.POLICY_START };
const LIMITS = { lambda: [0.05, 1], sK: [0.3, 0.95], c: [3, 10], sigma: [1.01, 1.5], theta: [0, 1], slow: [1, 30], gK: [1.5, 10], gL: [1, 4], wait: [0.5, 12], cut: [0, 90], start: [START_DATES[0], START_DATES[START_DATES.length - 1]] };
const POLICIES = ['none', 'freeze', 'cut', 'wait', 'freezeWait'];

const listeners = new Set();
export const state = { ...DEFAULTS };

export function setState(patch, { silent = false } = {}) {
  Object.assign(state, patch);
  if (!silent) for (const fn of listeners) fn(state);
  writeHash();
}
export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function toParams(st = state) {
  const p = { mode: st.mode, lambda: st.lambda, c: st.c, sigma: st.sigma, gK: Math.log(st.gK), gL: Math.log(st.gL) };
  if (st.mode === 'constant') p.sK = st.sK; else p.sK0 = st.sK;
  return p;
}
export function unevenOf(st = state) {
  return st.mode === 'rising' && st.theta < 0.995 ? { slowShare: st.slow / 100, thetaSlow: st.theta, sigmaTau: 0.5 } : null;
}
export function policyOf(st = state) {
  const start = st.start ?? DEFAULTS.start;
  if (st.policy === 'freeze') return { type: 'freeze', start };
  if (st.policy === 'cut') return { type: 'cut', declinePct: st.cut, start };
  if (st.policy === 'wait') return { type: 'wait', waitMonths: st.wait, start };
  if (st.policy === 'freezeWait') return { type: 'freezeWait', waitMonths: st.wait, start };
  return null;
}

export function encodeState(st = state) {
  const q = new URLSearchParams();
  for (const k of Object.keys(DEFAULTS)) {
    if (st[k] == null || st[k] === DEFAULTS[k]) continue;
    q.set(k, k === 'start' ? +st.start.toFixed(4) : st[k]); // a twelfth of a year has too many decimals for a link
  }
  q.set('v', '1');
  return q.toString();
}
export function decodeState(hash) {
  const raw = hash.replace(/^#/, '');
  if (!raw.includes('=')) return null;
  const q = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of q) {
    if (k === 'mode') { if (v === 'constant' || v === 'rising') out.mode = v; }
    else if (k === 'policy') { if (POLICIES.includes(v)) out.policy = v; }
    else if (LIMITS[k]) { const n = parseFloat(v); if (Number.isFinite(n)) out[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], n)); }
  }
  if (out.start != null) out.start = snapStart(out.start);
  return out;
}
let hashTimer = 0;
let hashLive = false;
export function enableHash() { hashLive = true; }
function writeHash() {
  if (!hashLive) return;
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => {
    const enc = encodeState();
    history.replaceState(null, '', enc === 'v=1' ? location.pathname + location.search : `#${enc}`);
  }, 250);
}
export function shareUrl() {
  const enc = encodeState();
  return `${location.origin}${location.pathname}${location.search}#${enc}`;
}

/* ---------- small helpers over the engine ---------- */

/** Long-run pace in AECI points per year from the engine's longRun (tolerates a bare number). */
export function longRunPace(args) {
  const r = M.longRun(args);
  if (r == null) return null;
  if (typeof r === 'number') return r;
  if (r.explosive) return Infinity;
  return r.pace ?? r.points ?? r.pointsPerYear ?? null;
}

/** Feedback ratio, with beta <= 0 (ideas get easier to find) reading as unbounded. */
export function ratioOf({ lambda, sK, theta = 1, beta }) {
  if (!(beta > 0)) return Infinity;
  const r = M.feedbackRatio({ lambda, sK, theta, beta });
  return Number.isFinite(r) ? r : Infinity;
}

let gridPromise;
export function loadGrid() {
  gridPromise ??= fetch('./grid.json').then((r) => { if (!r.ok) throw new Error(`grid.json: ${r.status}`); return r.json(); });
  return gridPromise;
}

/** Beta for a rising-elasticity fit, interpolated over lambda from the grid's table. */
export function betaFromTable(grid, sK0, c, lambda) {
  const key = Object.keys(grid.betaTable || {}).find((k) => { const [a, b] = k.split('|').map(Number); return Math.abs(a - sK0) < 1e-6 && Math.abs(b - c) < 1e-6; });
  const rows = key && grid.betaTable[key];
  if (!rows?.length) return null;
  if (lambda <= rows[0][0]) return rows[0][1] * (lambda / rows[0][0]);
  for (let i = 1; i < rows.length; i++) {
    if (lambda <= rows[i][0]) { const [l0, b0] = rows[i - 1]; const [l1, b1] = rows[i]; return b0 + ((b1 - b0) * (lambda - l0)) / (l1 - l0); }
  }
  return rows[rows.length - 1][1];
}
