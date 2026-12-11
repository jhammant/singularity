// "Pacing the frontier": a policy lab on the reader's scenario, and the paper's Table 1
// with the dates of all 216 cases under each policy.
import { Plot, h, s, numTicks, legend } from '../lib/chart.js';
import { COL, PAPER, dial, choice, frame, fmt, state, setState, onState, toParams, unevenOf, policyOf, loadGrid } from '../lib/ui.js';
import { aeciPlot, seriesOf, outcome } from '../lib/aeciplot.js';
import * as M from '../model.js';

const { C } = M;
const POLICY_LABEL = { none: 'No pacing', freeze: 'Freeze inputs', cut: 'Halve inputs, then shrink them', wait: 'Wait before using new models', freezeWait: 'Freeze and wait' };

export function init(section) {
  lab(section.querySelector('#fig-policy'));
  loadGrid().then((grid) => table1(section.querySelector('#fig-table1'), grid)).catch((err) => {
    console.error(err);
    section.querySelector('#fig-table1').append(h('p', { class: 'figure-note', text: 'The grid of cases could not be loaded.' }));
  });
}

function lab(fig) {
  const readouts = fig.querySelector('[data-readouts]');
  const chip = fig.querySelector('[data-chip]');
  const chart = aeciPlot(fig, {
    x: [2025, 2034], label: 'Line chart of the AECI under your scenario with and without the chosen pacing policy',
    tableCaption: 'AECI with and without pacing, every six months',
    after(p) { p.vline(C.POLICY_START, { color: 'var(--ash)', dash: '2 4' }); p.text(C.POLICY_START, p.y.domain[1], 'Pacing starts', { dx: 6, dy: 14, cls: 'note dimmer' }); },
  });

  const pol = choice({ name: 'pc-policy', legend: 'Policy from 1 January 2027', value: state.policy, options: Object.entries(POLICY_LABEL).map(([value, label]) => ({ value, label })) }, (x) => setState({ policy: x }));
  const wait = dial({ id: 'pc-wait', label: 'Wait before using a new model for AI research', min: 0.5, max: 12, step: 0.5, value: state.wait, format: (x) => (x === 0.5 ? '2 weeks' : `${x} month${x === 1 ? '' : 's'}`), lo: 'two weeks', hi: 'a year' }, (x) => setState({ wait: x }));
  const cut = dial({ id: 'pc-cut', label: 'After halving, inputs shrink each year by', min: 0, max: 90, step: 1, value: state.cut, format: (x) => (x === 0 ? '0% (frozen)' : `${x}%`), lo: 'frozen', hi: 'collapsing' }, (x) => setState({ cut: x }));
  const stopBtn = h('button', { type: 'button', class: 'btn', text: 'Find the shrink rate that stops the explosion' });
  const stopOut = h('p', { class: 'dial-note', role: 'status' });
  stopBtn.addEventListener('click', () => {
    stopOut.textContent = 'Working it out…';
    setTimeout(() => {
      const base = M.scenario(toParams(), { uneven: unevenOf(), tEnd: 2040 });
      if (!base.explosive) { stopOut.textContent = 'Your scenario does not explode, so there is nothing to stop. Any shrinking slows it further.'; return; }
      const th = M.stopThreshold(toParams());
      stopOut.textContent = th == null ? 'No shrink rate up to 99% a year stops it in this scenario.' : `Inputs must shrink by about ${fmt.n(th)}% a year (after the halving) to stop the explosion${unevenOf() ? ', ignoring weak links' : ''}. The paper’s worked example needs 46%.`;
    }, 30);
  });
  const stopWrap = h('div', {}, stopBtn, stopOut);
  fig.querySelector('[data-controls]').append(pol.el, wait.el, cut.el, stopWrap);

  const cell = (label, value, sub) => h('div', { class: 'readout' }, h('div', { class: 'readout-label', text: label }), h('div', { class: 'readout-value', text: value }), sub ? h('div', { class: 'readout-sub', text: sub }) : null);
  const draw = frame(() => {
    const st = state;
    pol.set(st.policy); wait.set(st.wait); cut.set(st.cut);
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
    const paced = policy ? M.scenario(params, { ...opts, policy }) : null;
    const desc = `${st.mode === 'rising' ? 'rising share' : 'fixed share'}, λ = ${st.lambda.toFixed(2)}, compute share ${st.sK.toFixed(2)}${st.mode === 'rising' ? `, c = ${st.c}` : ''}${uneven ? `, ${st.slow}% of tasks at θ = ${st.theta.toFixed(2)}` : ''}`;
    chip.replaceChildren(document.createTextNode(`Your scenario: ${desc}. `), h('a', { href: '#playground', text: 'Change it in the playground' }), document.createTextNode('.'));

    const series = [seriesOf(base, { label: 'No pacing', color: COL.you, width: 2.5, halo: true, value: outcome(base) })];
    if (paced) series.push(seriesOf(paced, { label: POLICY_LABEL[st.policy], color: COL.you, width: 2.25, dash: '6 5', value: outcome(paced) }));
    chart.set(series);

    const d300 = (sim) => (sim.t300 != null ? fmt.month(sim.t300) : 'Not by 2040');
    if (!paced) {
      readouts.replaceChildren(
        cell('Reaches 300 with no pacing', d300(base), outcome(base)),
        cell('With a policy', 'Pick one', 'choose a policy on the left to compare'),
      );
      return;
    }
    let months = M.delay(params, opts, policy);
    if ((months == null || Number.isNaN(months)) && base.t300 != null) months = paced.t300 != null ? (paced.t300 - base.t300) * 12 : Infinity;
    const prevented = base.explosive && !paced.explosive;
    readouts.replaceChildren(
      cell('Reaches 300 with no pacing', d300(base), outcome(base)),
      cell('With this policy', d300(paced), outcome(paced)),
      cell('Delay to 300', base.t300 == null ? '–' : Number.isFinite(months) ? fmt.months(months) : 'Past 2040', usesWait && Number.isFinite(months) && months > 0 ? `${fmt.n(months / st.wait, 1)} months of delay per month of waiting` : ''),
      cell('Explosion', !base.explosive ? 'None to prevent' : prevented ? (usesWait ? 'No date of infinity' : 'Stopped') : 'Postponed, not prevented', !base.explosive ? 'this scenario settles anyway' : prevented ? (usesWait ? 'growth can still keep speeding up' : 'growth now settles or fades') : paced.tInfinity != null ? `∞ moves to ${fmt.month(paced.tInfinity)}` : 'the loop still wins in the end'),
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

function roundedTop(x, y, w, hgt, r) {
  const rr = Math.min(r, hgt);
  return `M${x},${y + hgt} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + hgt} Z`;
}
