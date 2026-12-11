// "When AI does more of the research": rising compute elasticity (the paper's Figures 7 to 9).
import { Plot, yearTicks, numTicks, valueAt, legend } from '../lib/chart.js';
import { COL, dial, choice, frame, trickle, fmt, loadGrid } from '../lib/ui.js';
import { PINS, describeDial } from '../lib/explain.js';
import { aeciPlot, seriesOf, outcome } from '../lib/aeciplot.js';
import { dateByLambda } from './evidence.js';
import * as M from '../model.js';

const LAMBDAS = [0.1, 0.25, 0.5, 1];

export function init(section) {
  const v = { c: 6, sK0: 0.75, sigma: 1.1 };
  const fig = section.querySelector('#fig-rising');
  const chart = aeciPlot(fig, { label: 'Line chart of the AECI for four values of lambda when the compute share rises over time', tableCaption: 'Projected AECI with a rising compute share, every six months' });
  let sims = [];
  let cancel = null;
  let grid = null;
  let r300 = null;

  const run = () => {
    cancel?.();
    const p = { ...v };
    const next = [];
    cancel = trickle(LAMBDAS.map((lambda, i) => () => {
      const sim = M.scenario({ mode: 'rising', lambda, sK0: p.sK0, c: p.c, sigma: p.sigma });
      next[i] = sim;
      sims = next.slice();
      chart.set(sims.map((sm, k) => sm && seriesOf(sm, { label: `λ = ${LAMBDAS[k]}`, color: COL.risingRamp[k], value: outcome(sm) })).filter(Boolean));
      share.render();
    }));
  };
  const rerun = frame(run);

  const sigma = dial({ id: 'au-sigma', sym: 'σ', label: 'How easily AI replaces researchers', min: 1.02, max: 1.5, step: 0.02, value: v.sigma, format: (x) => x.toFixed(2), lo: 'barely (share rises slowly)', hi: 'easily', paper: PINS.sigma, explain: (x) => describeDial('sigma', x, { sK: v.sK0 }) }, (x) => { v.sigma = x; rerun(); });
  fig.querySelector('[data-controls]').append(
    choice({ name: 'au-c', legend: 'Scale factor c: AECI points per step of capability', value: v.c, options: [{ value: 4, label: '4' }, { value: 6, label: '6' }, { value: 8, label: '8' }] }, (x) => { v.c = +x; rerun(); }).el,
    choice({ name: 'au-sk', legend: 'Share of research run on compute today', value: v.sK0, options: [{ value: 0.5, label: '0.5' }, { value: 0.75, label: '0.75' }, { value: 0.9, label: '0.9' }] }, (x) => { v.sK0 = +x; sigma.set(v.sigma); rerun(); drawR300(); }).el,
    sigma.el,
  );

  /* ---------- the share of research done by compute ---------- */
  const share = new Plot(section.querySelector('#fig-share [data-plot]'), {
    x: [2024, 2031], y: [0.4, 1],
    label: 'Line chart of compute’s share of research over time on each path',
    height: (w) => (w < 520 ? 230 : 260),
    margin: { t: 20, r: 16, b: 30, l: 38 },
    yTitle: 'Share of research run on compute',
    yTicks: () => numTicks(0.4, 1, 0.2, (x) => x.toFixed(1)),
    xTicks: (p) => yearTicks(p),
    draw(p) {
      p.hline(1, { color: 'var(--horizon)', opacity: 0.7 });
      p.text(2024, 1, 'All of research', { dx: 6, dy: 15, cls: 'note dimmer' });
      sims.forEach((sm, k) => { if (sm) p.line(sm.t.map((t, i) => [t, sm.sK[i]]), { color: COL.risingRamp[k], width: 2 }); });
    },
    hover: {
      keyStep: 1 / 12,
      snap(xv) {
        const t = Math.round(xv * 12) / 12;
        const rows = []; const marks = [];
        sims.forEach((sm, k) => {
          const val = sm && valueAt(sm.t, sm.sK, t);
          if (val == null) return;
          rows.push({ color: COL.risingRamp[k], label: `λ = ${LAMBDAS[k]}`, value: fmt.n(val, 2) });
          marks.push({ y: val, color: COL.risingRamp[k] });
        });
        return rows.length ? { x: t, title: M.formatMonth(t + 0.01), rows, marks } : null;
      },
    },
  });

  legend(section.querySelector('#fig-share [data-legend]'), LAMBDAS.map((lambda, k) => ({ label: `λ = ${lambda}`, color: COL.risingRamp[k] })));

  /* ---------- date of 300 by lambda and c, from the grid ---------- */
  function drawR300() {
    if (!grid) return;
    const figR = section.querySelector('#fig-r300');
    const host = figR.querySelector('[data-plot]');
    host.replaceChildren();
    const groups = [4, 6, 8].map((c, i) => ({
      c, color: COL.risingRamp[[0, 2, 3][i]],
      pts: grid.cases.filter((k) => k.mode === 'rising' && Math.abs(k.sK0 - v.sK0) < 1e-6 && k.c === c && k.t300 != null).sort((a, b) => a.lambda - b.lambda).map((k) => [k.lambda, k.t300]),
    }));
    r300?.ro.disconnect();
    r300 = dateByLambda(figR, groups, (g) => `c = ${g.c}`);
  }
  loadGrid().then((g) => { grid = g; drawR300(); }).catch((err) => console.error(err));

  run();
}
