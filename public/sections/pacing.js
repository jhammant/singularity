// "Pacing the frontier": a policy lab on the reader's scenario, the paper's Table 1 with the dates of
// all 216 cases under each policy, and "the later the brake, the harder it has to be": the same
// policies starting on other dates (the paper only tests 1 January 2027).
import { Plot, h, s, numTicks, legend, dataTable, clamp } from '../lib/chart.js';
import { COL, PAPER, START_DATES, startLabel, dial, choice, frame, trickle, fmt, state, setState, onState, toParams, unevenOf, policyOf, loadGrid } from '../lib/ui.js';
import { aeciPlot, seriesOf, outcome } from '../lib/aeciplot.js';
import * as M from '../model.js';
import { PINS as PAPER_PINS } from '../lib/explain.js';

const { C } = M;
const POLICY_LABEL = { none: 'No pacing', freeze: 'Freeze inputs', cut: 'Halve inputs, then shrink them', wait: 'Wait before using new models', freezeWait: 'Freeze and wait' };
const WORKED = { mode: 'rising', lambda: 0.5, sK: 0.75, c: 6, sigma: 1.1, gK: 5, gL: 2 };
const PAPER_STOP = M.PAPER.fig14.thresholdPct; // 46: the yearly decline that stops the worked example, from January 2027

/* ---------- shared by the lab and the "later" figure ---------- */

const startIndex = (t) => START_DATES.reduce((best, d, i) => (Math.abs(d - t) < Math.abs(START_DATES[best] - t) ? i : best), 0);
const waitWords = (x) => (x === 0.5 ? '2 weeks' : `${x} month${x === 1 ? '' : 's'}`);
const waitAdjective = (x) => (x === 0.5 ? '2-week' : `${x}-month`);
const isWorked = (st) => Object.entries(WORKED).every(([k, v]) => st[k] === v) && !unevenOf(st);
const describe = (st) => `${st.mode === 'rising' ? 'rising share' : 'fixed share'}, λ = ${st.lambda.toFixed(2)}, compute share ${st.sK.toFixed(2)}${st.mode === 'rising' ? `, c = ${st.c}` : ''}${unevenOf(st) ? `, ${st.slow}% of tasks at θ = ${st.theta.toFixed(2)}` : ''}`;
const baseOf = (st) => M.scenario(toParams(st), { uneven: unevenOf(st), tEnd: 2040 });
function chipInto(el, st) {
  el.replaceChildren(document.createTextNode(`Your scenario: ${describe(st)}. `), h('a', { href: '#playground', text: 'Change it in the playground' }), document.createTextNode('.'));
}
/** AECI points a year on the no-pacing path at date t, or null once the path has run away. */
function paceAt(base, t) {
  const a0 = base.valueAt(t - 1 / 96);
  const a1 = base.valueAt(t + 1 / 96);
  return a0 == null || a1 == null || !Number.isFinite(a1) ? null : (a1 - a0) * 48;
}
/** "71%", with the two ends that a rounded number would hide. */
const shrinkWords = (pct) => (pct < 0.5 ? '0%' : pct > 99 ? 'more than 99%' : `${fmt.n(pct)}%`);

/* One concrete sentence under each dial (the `explain` option of dial()). */
function explainStart(t, st = state) {
  const base = baseOf(st);
  if (base.explosive && t >= base.tInfinity) return `Too late: your scenario reaches its date of infinity in ${fmt.month(base.tInfinity)}.`;
  const a = base.valueAt(t);
  const d = paceAt(base, t);
  if (a == null || d == null || !Number.isFinite(a)) return '';
  const when = t < 2027 - 1e-6 ? 'Today' : `By ${startLabel(t)}`;
  return `${when} the AECI on your path is about ${fmt.n(a)} and rising about ${fmt.n(d)} points a year.`;
}
function explainWait(x, st = state) {
  const d = paceAt(baseOf(st), st.start);
  const lead = x === 0.5 ? 'The length of Anthropic’s announced trial. ' : '';
  if (d == null) return `${lead}Research is done with a model ${waitWords(x)} old.`;
  return `${lead}At the pace on your path in ${startLabel(st.start)}, about ${fmt.n(d)} points a year, a model ${waitWords(x)} old is ${fmt.n((d * x) / 12, 1)} points behind the newest.`;
}
function explainCut(x) {
  if (x === 0) return 'Compute and staff are halved on the start date, then held there.';
  const m = M.halvingTime(x) * 12;
  const note = x === 46 ? 'The paper’s threshold for its worked example; our re-run of that example needs 46.3%, so at 46% it still runs away, in 2042 rather than 2028 (try 47%). ' : '';
  return `${note}After the first halving, compute and staff shrink ${x}% a year: they halve again every ${m < 24 ? `${fmt.n(m, 1)} months` : `${fmt.n(m / 12, m < 120 ? 1 : 0)} years`}.`;
}
/* Values the paper itself uses, pinned on each dial (the `paper` option of dial()). Dial units. */
const PINS = {
  start: [{ value: 1, short: 'Jan 2027', label: 'the date every policy starts in the paper' }],
  wait: PAPER_PINS.wait,
  cut: PAPER_PINS.cut,
};
const startDial = (id) => dial({
  id, label: 'When does pacing start?', min: 0, max: START_DATES.length - 1, step: 1, value: startIndex(state.start),
  format: (i) => startLabel(START_DATES[i]), say: (i) => (i === 0 ? 'today, 11 December 2026' : startLabel(START_DATES[i])),
  lo: 'today', hi: 'January 2029', paper: PINS.start, explain: (i) => explainStart(START_DATES[i]),
}, (i) => setState({ start: START_DATES[i] }));
const waitDial = (id) => dial({
  id, label: 'Wait before using a new model for AI research', min: 0.5, max: 12, step: 0.5, value: state.wait,
  format: waitWords, lo: 'two weeks', hi: 'a year', paper: PINS.wait, explain: (x) => explainWait(x),
}, (x) => setState({ wait: x }));

export function init(section) {
  lab(section.querySelector('#fig-policy'));
  later(section.querySelector('#fig-later'));
  loadGrid().then((grid) => {
    table1(section.querySelector('#fig-table1'), grid);
    byStartTable(section.querySelector('#fig-later [data-grid]'), grid);
  }).catch((err) => {
    console.error(err);
    for (const id of ['#fig-table1', '#fig-later']) section.querySelector(id).append(h('p', { class: 'figure-note', text: 'The grid of cases could not be loaded.' }));
  });
}

function lab(fig) {
  const readouts = fig.querySelector('[data-readouts]');
  const chip = fig.querySelector('[data-chip]');
  const chart = aeciPlot(fig, {
    x: [2025, 2034], label: 'Line chart of the AECI under your scenario with and without the chosen pacing policy',
    tableCaption: 'AECI with and without pacing, every six months',
    after(p) {
      p.vline(state.start, { color: 'var(--ash)', dash: '2 4' });
      p.text(state.start, p.y.domain[1], `Pacing starts, ${startLabel(state.start)}`, { dx: 6, dy: 14, cls: 'note dimmer' });
    },
  });

  const pol = choice({ name: 'pc-policy', legend: 'Policy', value: state.policy, options: Object.entries(POLICY_LABEL).map(([value, label]) => ({ value, label })) }, (x) => setState({ policy: x }));
  const start = startDial('pc-start');
  const wait = waitDial('pc-wait');
  const cut = dial({ id: 'pc-cut', label: 'After halving, inputs shrink each year by', min: 0, max: 90, step: 1, value: state.cut, format: (x) => (x === 0 ? '0% (frozen)' : `${x}%`), lo: 'frozen', hi: 'collapsing', paper: PINS.cut, explain: explainCut }, (x) => setState({ cut: x }));
  const stopBtn = h('button', { type: 'button', class: 'btn', text: 'Find the shrink rate that stops the explosion' });
  const stopOut = h('p', { class: 'dial-note', role: 'status' });
  stopBtn.addEventListener('click', () => {
    stopOut.textContent = 'Working it out…';
    setTimeout(() => {
      const st = state;
      const from = startLabel(st.start);
      const found = M.stopAt(toParams(st), { start: st.start, uneven: unevenOf(st) });
      if (found.status === 'none') { stopOut.textContent = 'Your scenario does not explode, so there is nothing to stop. Any shrinking slows it further.'; return; }
      if (found.status === 'late') { stopOut.textContent = `Too late. Your scenario reaches its date of infinity in ${fmt.month(found.tInfinity)}, before pacing starts in ${from}.`; return; }
      const paper = M.stopAt(toParams(st), { start: C.POLICY_START, uneven: unevenOf(st) });
      const compare = st.start === C.POLICY_START
        ? ' The paper’s worked example needs 46%.'
        : paper.status === 'stops' ? ` Starting in Jan 2027 it would be ${shrinkWords(paper.pct)}.` : '';
      stopOut.textContent = found.pct < 0.5
        ? `From ${from}, halving the inputs and then freezing them is enough to stop the explosion in this scenario.${compare}`
        : found.pct > 99
          ? `From ${from}, inputs would have to shrink by more than 99% a year (after the halving) to stop the explosion: in effect, be switched off.${compare}`
          : `From ${from}, inputs must shrink by about ${fmt.n(found.pct)}% a year (after the halving) to stop the explosion.${compare}`;
    }, 30);
  });
  const stopWrap = h('div', {}, stopBtn, stopOut);
  fig.querySelector('[data-controls]').append(pol.el, start.el, wait.el, cut.el, stopWrap);

  const cell = (label, value, sub) => h('div', { class: 'readout' }, h('div', { class: 'readout-label', text: label }), h('div', { class: 'readout-value', text: value }), sub ? h('div', { class: 'readout-sub', text: sub }) : null);
  const draw = frame(() => {
    const st = state;
    pol.set(st.policy); start.set(startIndex(st.start)); wait.set(st.wait); cut.set(st.cut);
    const usesWait = st.policy === 'wait' || st.policy === 'freezeWait';
    wait.el.hidden = !usesWait;
    cut.el.hidden = st.policy !== 'cut';
    stopWrap.hidden = st.policy !== 'cut';
    stopOut.textContent = '';

    const params = toParams(st);
    const uneven = unevenOf(st);
    const opts = { uneven, tEnd: 2040 };
    const base = M.scenario(params, opts);
    const policy = policyOf(st);
    // Pacing that starts on or after the date of infinity changes nothing: show the no-pacing path.
    const tooLate = base.explosive && st.start >= base.tInfinity;
    const paced = !policy ? null : tooLate ? base : M.scenario(params, { ...opts, policy });
    chipInto(chip, st);

    const series = [seriesOf(base, { label: 'No pacing', color: COL.you, width: 2.5, halo: true, value: outcome(base) })];
    if (paced && !tooLate) series.push(seriesOf(paced, { label: POLICY_LABEL[st.policy], color: COL.you, width: 2.25, dash: '6 5', value: outcome(paced) }));
    chart.set(series);

    const d300 = (sim) => (sim.t300 != null ? fmt.month(sim.t300) : 'Not by 2040');
    if (!paced) {
      readouts.replaceChildren(
        cell('Reaches 300 with no pacing', d300(base), outcome(base)),
        cell('With a policy', 'Pick one', `choose a policy to compare, starting in ${startLabel(st.start)}`),
      );
      return;
    }
    let months = M.delay(params, opts, policy);
    if ((months == null || Number.isNaN(months)) && base.t300 != null) months = paced.t300 != null ? (paced.t300 - base.t300) * 12 : Infinity;
    const after300 = base.t300 != null && st.start >= base.t300;
    const prevented = base.explosive && !paced.explosive;
    const perMonth = usesWait && Number.isFinite(months) && months >= 0.05 ? `${fmt.n(months / st.wait, 1)} months of delay per month of waiting` : '';
    readouts.replaceChildren(
      cell('Reaches 300 with no pacing', d300(base), outcome(base)),
      cell(`With this policy from ${startLabel(st.start)}`, d300(paced), tooLate ? 'no different: it starts too late' : outcome(paced)),
      cell('Delay to 300', base.t300 == null ? '–' : Number.isFinite(months) ? fmt.months(months) : 'Past 2040', after300 ? '300 is passed before pacing starts' : perMonth),
      tooLate
        ? cell('Explosion', 'Too late', `pacing starts after ∞ in ${fmt.month(base.tInfinity)}`)
        : cell('Explosion', !base.explosive ? 'None to prevent' : prevented ? (usesWait ? 'No date of infinity' : 'Stopped') : 'Postponed, not prevented', !base.explosive ? 'this scenario settles anyway' : prevented ? (usesWait ? 'growth can still keep speeding up' : 'growth now settles or fades') : paced.tInfinity != null ? `∞ moves to ${fmt.month(paced.tInfinity)}` : 'the loop still wins in the end'),
    );
  });
  onState(draw);
  draw();
}

function table1(fig, grid) {
  const host = fig.querySelector('[data-t1]');
  const plotHost = fig.querySelector('[data-plot]');
  const cases = grid.cases;
  const sum = grid.summary || {};
  let selected = 'baseline';
  const ours = (key) => {
    if (key === 'baseline') return { share: sum.all?.share2028 };
    const p = sum.policies?.[key] || {};
    return { share: p.share2028, all: p.medianDelayAll, explosive: p.medianDelayExplosive, transition: p.medianDelayTransition };
  };
  const num = (val, d = 1) => (val == null || !Number.isFinite(val) ? '–' : fmt.n(val, d));
  const td = (mine, paper) => h('td', {}, document.createTextNode(mine), h('span', { class: 'paper' }, h('span', { class: 'paper-word', text: 'paper: ' }), document.createTextNode(paper == null ? '–' : String(paper))));

  const rows = PAPER.table1.map((row) => {
    const o = ours(row.key);
    const btn = h('button', { type: 'button', 'aria-pressed': String(row.key === selected), text: row.label });
    const tr = h('tr', { class: row.key === selected ? 'is-on' : '' },
      h('th', { scope: 'row' }, btn),
      td(o.share == null ? '–' : fmt.pct(o.share), `${row.share}%`),
      td(num(o.all), row.all), td(num(o.explosive), row.explosive), td(num(o.transition), row.transition));
    const pick = () => { selected = row.key; rows.forEach((r) => { r.tr.classList.toggle('is-on', r.key === selected); r.btn.setAttribute('aria-pressed', String(r.key === selected)); }); plot.render(); };
    tr.addEventListener('click', pick);
    return { key: row.key, tr, btn };
  });
  host.append(h('table', {},
    h('caption', { text: 'Reaching an AECI of 300: waiting versus freezing inputs. Our recomputation, with the paper’s Table 1 in grey beneath each number.' }),
    h('thead', {},
      h('tr', {}, h('th', { scope: 'col', rowspan: 2, text: 'Policy' }), h('th', { scope: 'col', rowspan: 2, text: 'Cases at 300 by the end of 2028' }), h('th', { scope: 'colgroup', colspan: 3, class: 'grp', text: 'Median delay to 300, in months' })),
      h('tr', {}, h('th', { scope: 'col', text: 'All cases' }), h('th', { scope: 'col', text: 'Explosive' }), h('th', { scope: 'col', text: 'Transition' }))),
    h('tbody', {}, rows.map((r) => r.tr))));

  /* ---- histogram of the date each case reaches 300 under the selected policy ---- */
  const X0 = 2027, X1 = 2035, BIN = 0.25, NB = Math.round((X1 - X0) / BIN);
  const binned = () => {
    const bins = Array.from({ length: NB }, () => ({ constant: 0, rising: 0 }));
    for (const c of cases) {
      const t = selected === 'baseline' ? c.t300 : c.policies?.[selected];
      const i = t == null ? NB - 1 : Math.min(NB - 1, Math.max(0, Math.floor((t - X0) / BIN)));
      bins[i][c.mode] += 1;
    }
    return bins;
  };
  const ymax = 60;
  const plot = new Plot(plotHost, {
    x: [X0, X1], y: [0, ymax],
    label: 'Histogram of the date each of the 216 cases reaches an AECI of 300 under the selected policy',
    height: (w) => (w < 520 ? 250 : 290),
    margin: { t: 22, r: 12, b: 30, l: 34 },
    yTitle: 'Number of cases reaching 300 in each quarter',
    yTicks: () => numTicks(0, ymax, 20),
    xTicks: () => numTicks(X0, X1 - 1, 1, (t) => String(t)).concat([{ v: X1, label: '' }]),
    draw(p) {
      const bins = binned();
      const bw = Math.min(24, (p.x(X0 + BIN) - p.x(X0)) - 2);
      bins.forEach((b, i) => {
        const cx = p.x(X0 + (i + 0.5) * BIN);
        let base = 0;
        for (const mode of ['rising', 'constant']) {
          const n = b[mode];
          if (!n) continue;
          const y1 = p.y(Math.min(ymax, base + n)), y0 = p.y(base);
          const hh = Math.max(1, y0 - y1 - (base ? 2 : 0));
          s('path', { d: roundedTop(cx - bw / 2, y1, bw, hh, Math.min(3, bw / 2)), style: { fill: mode === 'rising' ? COL.rising : COL.constant } }, p.g);
          base += n;
        }
      });
      p.vline(C.END_2028, { color: 'var(--ash)', dash: '2 4' });
      p.text(C.END_2028, ymax, 'End of 2028', { dx: 6, dy: 12, cls: 'note dimmer' });
      p.text(X1, 0, '2034 or later, or never', { anchor: 'end', dx: -2, dy: -Math.max(14, p.y(0) - p.y(Math.min(ymax, bins[NB - 1].constant + bins[NB - 1].rising)) + 8), cls: 'note dimmer' });
      const label = PAPER.table1.find((r) => r.key === selected)?.label;
      p.text(X0, ymax, label, { dx: 8, dy: 12, cls: 'note strong' });
    },
    hover: {
      keyStep: BIN,
      snap(xv) {
        const i = Math.min(NB - 1, Math.max(0, Math.floor((xv - X0) / BIN)));
        const b = binned()[i];
        const t = X0 + i * BIN;
        const q = Math.round((t % 1) * 4) + 1;
        return {
          x: t + BIN / 2, title: i === NB - 1 ? '2034 or later, or never' : `${Math.floor(t)}, quarter ${q}`,
          rows: [{ color: COL.rising, label: 'rising-share cases', value: String(b.rising) }, { color: COL.constant, label: 'fixed-share cases', value: String(b.constant) }],
        };
      },
    },
  });
  legend(fig.querySelector('[data-legend]'), [
    { label: 'Rising-share cases', color: COL.rising, band: true },
    { label: 'Fixed-share cases', color: COL.constant, band: true },
  ]);
}

/* ---------- the later the brake, the harder it has to be ---------- */

/**
 * For the reader's scenario and every date pacing could start: the yearly shrink that stops the
 * explosion, and the months a freeze and the chosen wait add before 300. Each point is a handful of
 * engine runs, so they are worked out a few at a time, kept per scenario, and only while the figure is
 * near the screen. Moving the start dial only moves the marker.
 */
function later(fig) {
  const N = START_DATES.length;
  const X = [START_DATES[0] - 0.04, START_DATES[N - 1] + 0.04];
  const sayEl = fig.querySelector('[data-say]');
  const chip = fig.querySelector('[data-chip]');
  const stopPanel = fig.querySelector('[data-stop-panel]');
  const delayPanel = fig.querySelector('[data-delay-panel]');
  const noneEl = fig.querySelector('[data-none]');
  const tableHost = fig.querySelector('[data-table]');
  const start = startDial('lt-start');
  const wait = waitDial('lt-wait');
  fig.querySelector('[data-controls]').append(start.el, wait.el);

  /* ---- data, kept per scenario ---- */
  const store = new Map();
  function dataFor(st) {
    const params = toParams(st);
    const uneven = unevenOf(st);
    const key = JSON.stringify([params, uneven]);
    let d = store.get(key);
    if (d) return d;
    if (store.size >= 12) store.clear();
    const base = M.scenario(params, { uneven, tEnd: 2040 });
    const tInfinity = base.explosive ? base.tInfinity : null;
    const late = START_DATES.map((t) => tInfinity != null && t >= tInfinity);
    d = {
      params, uneven, base, tInfinity, late, t300: base.t300, explosive: base.explosive, worked: isWorked(st),
      aeci: START_DATES.map((t, i) => (late[i] ? null : base.valueAt(t))),
      stop: START_DATES.map((_, i) => (!base.explosive ? { status: 'none' } : late[i] ? { status: 'late', pct: 100 } : undefined)),
      freeze: START_DATES.map(() => undefined),
      waits: new Map(),
    };
    store.set(key, d);
    return d;
  }
  const waitsOf = (d, w) => { if (!d.waits.has(w)) d.waits.set(w, START_DATES.map(() => undefined)); return d.waits.get(w); };
  /** The runs still owed for this scenario and wait, the chosen start first. */
  function jobsFor(d, st) {
    const waits = waitsOf(d, st.wait);
    const first = startIndex(st.start);
    const order = [first, 1, ...START_DATES.keys()].filter((i, k, list) => list.indexOf(i) === k);
    const jobs = [];
    for (const i of order) {
      if (d.late[i]) continue;
      const t = START_DATES[i];
      if (d.stop[i] === undefined) jobs.push(() => { d.stop[i] = M.stopAt(d.params, { start: t, uneven: d.uneven }); });
      if (d.t300 == null) continue; // nothing to delay
      if (d.freeze[i] === undefined) jobs.push(() => { d.freeze[i] = M.delay(d.params, { uneven: d.uneven }, { type: 'freeze', start: t }); });
      if (waits[i] === undefined) jobs.push(() => { waits[i] = M.delay(d.params, { uneven: d.uneven }, { type: 'wait', waitMonths: st.wait, start: t }); });
    }
    return jobs;
  }

  /* ---- drawing ---- */
  let cur = dataFor(state);
  const xTicks = (p) => {
    const narrow = p.w < 520;
    return [2027, 2027.5, 2028, 2028.5, 2029].map((v) => ({ v, label: v % 1 ? 'Jul' : narrow ? `Jan ’${String(v).slice(2)}` : `Jan ${v}`, anchor: v === 2029 ? 'end' : v === 2027 && narrow ? 'start' : 'middle' }));
  };
  /** Shade the dates on or after the date of infinity. */
  function tooLate(p, words) {
    if (cur.tInfinity == null || cur.tInfinity >= X[1]) return;
    const x0 = p.x(cur.tInfinity);
    const x1 = p.w - p.m.r;
    s('rect', { x: x0, y: p.m.t, width: Math.max(0, x1 - x0), height: p.hgt - p.m.t - p.m.b, class: 'late-zone' }, p.g);
    p.vline(cur.tInfinity, { color: 'var(--glow)', width: 1.25 });
    if (!words) return;
    const room = x1 - x0 - 12;
    const lines = room > 205 ? ['Too late: past the date of infinity'] : room > 110 ? ['Too late: past the', 'date of infinity'] : room > 52 ? ['Too late:', 'past the', 'date of', 'infinity'] : [];
    const yMid = (p.m.t + p.hgt - p.m.b) / 2 - (lines.length - 1) * 8;
    lines.forEach((line, k) => p.text(x0 + 8, yMid + k * 16, line, { px: true, cls: 'note late-note' }));
  }
  /** The dashed line at the reader's start date, with the value of each curve there. */
  function marker(p, values, label) {
    const t = state.start;
    const span = X[1] - X[0];
    p.vline(t, { color: 'var(--ash)', dash: '2 4' });
    // The label sits in the top margin, clear of the curves.
    if (label) p.text(t, p.y.domain[1], label, { anchor: t < X[0] + span * 0.12 ? 'start' : t > X[0] + span * 0.88 ? 'end' : 'middle', dy: -7, cls: 'note dimmer' });
    const flip = t > X[0] + span * 0.6;
    for (const v of values) {
      if (v.y == null || !Number.isFinite(v.y)) continue;
      const y = Math.min(v.y, p.y.domain[1]);
      const left = v.opposite ? !flip : flip;
      p.dot(t, y, { r: 5, color: COL.you });
      p.text(t, y, v.text, { anchor: left ? 'end' : 'start', dx: left ? -10 : 10, dy: v.dy ?? -8, cls: 'note strong' });
    }
  }
  const nearest = (xv) => startIndex(clamp(xv, START_DATES[0], START_DATES[N - 1]));
  const monthsCell = (m) => (m === undefined ? '…' : m == null ? '–' : !Number.isFinite(m) ? 'never reaches 300' : fmt.n(m, 1));
  const stopCell = (st) => (st === undefined ? '…' : st.status === 'none' ? 'nothing to stop' : st.status === 'late' ? 'too late' : shrinkWords(st.pct));
  const hover = (marksFor) => ({
    snap(xv) {
      const i = nearest(xv);
      const waits = waitsOf(cur, state.wait);
      const rows = [];
      if (cur.explosive) rows.push({ color: COL.you, label: 'a year: the shrink that stops the explosion', value: stopCell(cur.stop[i]) });
      if (cur.t300 != null && !cur.late[i]) {
        rows.push({ color: COL.you, label: 'months added before 300 by a freeze', value: monthsCell(cur.freeze[i]) });
        rows.push({ color: COL.you, dash: true, label: `months added by a ${waitAdjective(state.wait)} wait`, value: monthsCell(waits[i]) });
      }
      if (cur.aeci[i] != null && Number.isFinite(cur.aeci[i])) rows.push({ label: 'the AECI by then, with no pacing', value: fmt.n(cur.aeci[i]) });
      return { x: START_DATES[i], title: i === 0 ? 'Pacing from today, 11 Dec 2026' : `Pacing from ${startLabel(START_DATES[i])}`, rows, marks: marksFor(i).filter((m) => m.y != null && Number.isFinite(m.y)) };
    },
    keys(key, cursor) {
      const i = cursor ? nearest(cursor.x) : startIndex(state.start);
      if (key === 'Enter' || key === ' ') { setState({ start: START_DATES[i] }); return { x: START_DATES[i], y: 0 }; }
      const next = key === 'ArrowRight' ? i + 1 : key === 'ArrowLeft' ? i - 1 : key === 'Home' ? 0 : key === 'End' ? N - 1 : null;
      return next == null ? null : { x: START_DATES[clamp(next, 0, N - 1)], y: 0 };
    },
  });
  /** A click or tap on either chart moves the start date there. */
  const clickToSet = (plot) => plot.svg.addEventListener('click', (ev) => {
    const r = plot.svg.getBoundingClientRect();
    setState({ start: START_DATES[nearest(plot.x.inv(((ev.clientX - r.left) / r.width) * plot.w))] });
  });
  const margin = (w) => ({ t: 22, r: w < 520 ? 10 : 16, b: 30, l: 44 });

  const stopPlot = new Plot(fig.querySelector('[data-plot]'), {
    x: X, y: [0, 100],
    label: 'Line chart: the yearly shrink in compute and staff that stops the explosion in your scenario, for each date pacing could start. Arrow keys move along the dates; Enter picks one.',
    height: (w) => (w < 520 ? 230 : 270), margin,
    yTicks: () => numTicks(0, 100, 25, (v) => `${v}%`), xTicks,
    draw(p) {
      tooLate(p, true);
      p.line(START_DATES.map((t, i) => (cur.stop[i]?.status === 'stops' ? [t, Math.min(100, cur.stop[i].pct)] : null)), { color: COL.you, width: 2.5, halo: true });
      if (cur.worked) {
        p.dot(C.POLICY_START, PAPER_STOP, { r: 5.5, color: 'var(--horizon)', hollow: true });
        if (state.start !== C.POLICY_START) p.text(C.POLICY_START, PAPER_STOP, `The paper: ${PAPER_STOP}%`, { dx: 10, dy: 16, cls: 'note' });
      }
      const here = cur.stop[startIndex(state.start)];
      marker(p, here?.status === 'stops' ? [{ y: here.pct, text: shrinkWords(here.pct), dy: here.pct > 90 ? 18 : -8 }] : [], 'Pacing starts');
    },
    hover: hover((i) => [{ y: cur.stop[i]?.status === 'stops' ? Math.min(100, cur.stop[i].pct) : null, color: COL.you }]),
  });
  let yMax = 12;
  const delayPlot = new Plot(fig.querySelector('[data-plot2]'), {
    x: X, y: [0, yMax],
    label: 'Line chart: the months a freeze and your chosen wait add before the AECI reaches 300 in your scenario, for each date pacing could start. Arrow keys move along the dates; Enter picks one.',
    height: (w) => (w < 520 ? 220 : 250), margin,
    yTicks: () => numTicks(0, yMax, yMax <= 6 ? 1 : yMax <= 12 ? 3 : yMax <= 24 ? 6 : yMax <= 60 ? 12 : 24), xTicks,
    draw(p) {
      tooLate(p, false);
      const waits = waitsOf(cur, state.wait);
      const pts = (list) => START_DATES.map((t, i) => (cur.late[i] || list[i] == null ? null : [t, Number.isFinite(list[i]) ? list[i] : yMax * 2]));
      if (cur.t300 != null && cur.t300 < X[1]) {
        p.vline(cur.t300, { color: 'var(--horizon)', dash: '2 4' });
        p.text(cur.t300, yMax, '300 reached', { anchor: 'end', dx: -6, dy: 12, cls: 'note dimmer' });
      }
      p.line(pts(cur.freeze), { color: COL.you, width: 2.5, halo: true });
      p.line(pts(waits), { color: COL.you, width: 2.25, dash: '6 5' });
      const i = startIndex(state.start);
      const f = cur.late[i] ? null : cur.freeze[i];
      const w = cur.late[i] ? null : waits[i];
      // Two values close together: the lower one is labelled on the other side of the line.
      const close = f != null && w != null && Math.abs(f - w) < yMax * 0.14;
      const tag = (m) => (m == null ? '' : m < 24 ? fmt.n(m, 1) : `${fmt.n(m / 12, 1)} years`);
      marker(p, [{ y: f, text: tag(f), opposite: close && f < w }, { y: w, text: tag(w), opposite: close && w <= f }], '');
    },
    hover: hover((i) => [{ y: cur.late[i] ? null : cur.freeze[i], color: COL.you }, { y: cur.late[i] ? null : waitsOf(cur, state.wait)[i], color: COL.you }].map((m) => (m.y != null && m.y > yMax ? { ...m, y: null } : m))),
  });
  clickToSet(stopPlot);
  clickToSet(delayPlot);

  /** The plain-English reading at the chosen start date. */
  function sentence(st) {
    const i = startIndex(st.start);
    const when = i === 0 ? 'today' : `in ${startLabel(st.start)}`;
    const stop = cur.stop[i];
    const adds = (m, tail = '') => (m === undefined ? null : !Number.isFinite(m) ? 'keeps the AECI below 300 for more than a century' : m < 0.05 ? 'does not delay 300' : `adds ${fmt.months(m)}${tail}`);
    const parts = [];
    if (!cur.explosive) parts.push('Your scenario does not explode, so there is nothing to stop.');
    else if (stop === undefined) parts.push('Working it out…');
    else if (stop.status === 'late') parts.push(`Pacing that starts ${when} comes too late: your scenario reaches its date of infinity in ${fmt.month(cur.tInfinity)}.`);
    else {
      parts.push(stop.pct < 0.5
        ? `Starting ${when}, halving compute and staff and then freezing them is enough to stop the explosion.`
        : stop.pct > 99
          ? `Starting ${when}, compute and staff would have to be halved and then shrink by more than 99% a year to stop the explosion: in effect, be switched off.`
          : `Starting ${when}, compute and staff would have to be halved and then shrink by about ${fmt.n(stop.pct)}% a year to stop the explosion.`);
      const paper = cur.stop[1];
      if (i !== 1 && paper?.status === 'stops' && Math.round(paper.pct) !== Math.round(stop.pct)) parts.push(i === 0 ? `Waiting until Jan 2027 raises that to ${shrinkWords(paper.pct)}.` : `From Jan 2027 it would have been ${shrinkWords(paper.pct)}.`);
    }
    if (cur.t300 == null) parts.push('It never reaches 300 either, so there is no date to delay.');
    else if (!cur.late[i]) {
      const f = adds(cur.freeze[i], ' before 300');
      const w = adds(waitsOf(cur, st.wait)[i]);
      if (cur.t300 <= st.start) parts.push(`300 is passed in ${fmt.month(cur.t300)}, before pacing starts, so neither a freeze nor a wait can delay it.`);
      else if (f && w) parts.push(`A freeze from ${i === 0 ? 'today' : startLabel(st.start)} ${f}; a ${waitAdjective(st.wait)} wait ${w}.`);
    }
    return parts.join(' ');
  }

  const paint = frame(() => {
    const st = state;
    const waits = waitsOf(cur, st.wait);
    chipInto(chip, st);
    sayEl.textContent = sentence(st);
    stopPanel.hidden = !cur.explosive;
    noneEl.hidden = cur.explosive;
    delayPanel.hidden = cur.t300 == null;
    const top = Math.max(0, ...[...cur.freeze, ...waits].filter((m, k) => !cur.late[k % N] && Number.isFinite(m)));
    yMax = [3, 6, 12, 18, 24, 36, 48, 60, 120].find((v) => v >= top * 1.08) ?? 120;
    if (cur.explosive) stopPlot.render();
    if (cur.t300 != null) {
      delayPlot.set({ y: [0, yMax] });
      legend(fig.querySelector('[data-legend]'), [
        { label: 'Freeze inputs', color: COL.you },
        { label: `Wait ${waitWords(st.wait)} before using each new model`, color: COL.you, dash: true },
      ]);
    }
    dataTable(tableHost, {
      caption: 'Your scenario, by the date pacing starts',
      cols: ['Pacing starts', 'AECI by then, no pacing', 'Yearly shrink that stops the explosion', 'Months added before 300 by a freeze', `Months added by a ${waitAdjective(st.wait)} wait`],
      rows: START_DATES.map((t, i) => [i === 0 ? 'Today, 11 Dec 2026' : startLabel(t), cur.aeci[i] != null && Number.isFinite(cur.aeci[i]) ? fmt.n(cur.aeci[i]) : '–', stopCell(cur.stop[i]),
        cur.late[i] || cur.t300 == null ? '–' : monthsCell(cur.freeze[i]), cur.late[i] || cur.t300 == null ? '–' : monthsCell(waits[i])]),
    });
  });

  /* ---- scheduling: only near the screen, never while a dial elsewhere is still moving ---- */
  let visible = false;
  let timer = 0;
  let cancel = null;
  function work() {
    cancel?.();
    cancel = null;
    if (!visible) return;
    const jobs = jobsFor(cur, state);
    if (jobs.length) cancel = trickle(jobs.map((job) => () => { job(); paint(); }), () => { cancel = null; paint(); });
  }
  function update() {
    start.set(startIndex(state.start));
    wait.set(state.wait);
    cur = dataFor(state);
    paint();
    cancel?.();
    cancel = null;
    clearTimeout(timer);
    timer = setTimeout(work, 140);
  }
  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) work();
  }, { rootMargin: '500px 0px' }).observe(fig);
  onState(update);
  update();
}

/** "Across all 216 cases": the same policies starting in January 2027 (the paper's experiment), July 2027 and January 2028. */
function byStartTable(host, grid) {
  const rows = grid.summary?.byStart;
  if (!rows?.length) return;
  const paperShare = Object.fromEntries(PAPER.table1.map((r) => [r.key, r.share]));
  const base = grid.summary.all?.share2028;
  const cellOf = (text, paper) => h('td', {}, document.createTextNode(text), paper == null ? null : h('span', { class: 'paper' }, h('span', { class: 'paper-word', text: 'paper: ' }), document.createTextNode(paper)));
  const policyRow = (key, label) => h('tr', {}, h('th', { scope: 'row', text: label }),
    rows.map((r, i) => cellOf(fmt.pct(r.share2028[key]), i === 0 ? `${paperShare[key]}%` : null)));
  const n = rows[0].stop.explosive;
  host.replaceChildren(h('table', {},
    h('caption', { text: `Across all 216 cases. With no pacing, ${fmt.pct(base)} of them reach 300 by the end of 2028 (the paper: ${paperShare.baseline}%).` }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Pacing starts in' }),
      rows.map((r, i) => h('th', { scope: 'col' }, document.createTextNode(startLabel(r.start)), h('span', { class: 'whose', text: i === 0 ? 'the paper’s experiment' : 'our calculation' }))))),
    h('tbody', {},
      h('tr', { class: 'grp-row' }, h('th', { scope: 'rowgroup', colspan: rows.length + 1, text: 'Cases at 300 by the end of 2028' })),
      policyRow('freeze', 'Freeze inputs'),
      policyRow('wait3', 'Wait 3 months'),
      policyRow('freezeWait3', 'Freeze and wait 3 months'),
      h('tr', { class: 'grp-row' }, h('th', { scope: 'rowgroup', colspan: rows.length + 1, text: `Among the ${n} cases that explode without pacing` })),
      h('tr', {}, h('th', { scope: 'row', text: 'Already past their date of infinity' }), rows.map((r) => cellOf(`${r.stop.pastInfinity} of ${n}`))),
      h('tr', {}, h('th', { scope: 'row', text: 'Median yearly shrink that stops the rest' }), rows.map((r) => cellOf(`${fmt.n(r.stop.medianPct)}%`))),
    )));
}

function roundedTop(x, y, w, hgt, r) {
  const rr = Math.min(r, hgt);
  return `M${x},${y + hgt} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + hgt} Z`;
}
