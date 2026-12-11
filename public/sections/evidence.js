// "What the data can and cannot tell us": the acceleration budget, the constant-share
// projections (the paper's Figure 5) and the date of 300 by lambda (Figure 6).
import { Plot, s, numTicks, legend, clamp } from '../lib/chart.js';
import { COL, dial, choice, frame, trickle, fmt, loadGrid } from '../lib/ui.js';
import { PINS, describeDial } from '../lib/explain.js';
import { aeciPlot, seriesOf, outcome } from '../lib/aeciplot.js';
import * as M from '../model.js';

const { C } = M;
const LAMBDAS = [0.1, 0.25, 0.5, 1];

export function init(section) {
  const v = { lambda: 0.5, sK: 0.75 };
  const budgetFig = section.querySelector('#fig-budget');
  const constFig = section.querySelector('#fig-const');
  const readout = budgetFig.querySelector('[data-readout]');
  const budgetHost = budgetFig.querySelector('[data-budget]');
  const constSub = constFig.querySelector('.figure-sub');

  /* ---------- controls ---------- */
  const paintBudget = frame(budget);
  const paintMine = frame(() => { mine(); c300?.render(); });
  budgetFig.querySelector('[data-controls]').append(
    dial({ id: 'ev-lambda', sym: 'λ', label: 'Returns to research', min: 0.05, max: 1, step: 0.01, value: v.lambda, format: (x) => x.toFixed(2), lo: 'extra inputs add little', hi: 'double inputs, double progress', paper: PINS.lambda, explain: (x) => describeDial('lambda', x) }, (x) => { v.lambda = x; paintBudget(); paintMine(); }).el,
    choice({ name: 'ev-sk', legend: 'Share of research run on compute', value: v.sK, options: [{ value: 0.5, label: '0.5' }, { value: 0.75, label: '0.75, the baseline' }, { value: 0.9, label: '0.9' }] }, (x) => { v.sK = +x; paintBudget(); refs(); }).el,
  );

  /* ---------- the acceleration budget: a small waterfall, drawn at the real pixel width ---------- */
  const AMAX = 1.6;
  const svg = s('svg', { class: 'budget-svg', role: 'img' }, budgetHost);
  function budget() {
    const BW = Math.max(260, Math.round(budgetHost.clientWidth) || 640), BH = 168, bx0 = 4, bx1 = BW - 4;
    const bx = (a) => bx0 + (clamp(a, 0, AMAX) / AMAX) * (bx1 - bx0);
    const est = (str) => str.length * 6.9; // rough width of a 12px semibold label
    const gk = M.inputGrowth(v.sK);
    const a = v.lambda * gk;
    const fb = C.ACCEL - a;
    const tip = C.ACCEL / gk;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${BW} ${BH}`);
    svg.setAttribute('width', BW);
    svg.setAttribute('height', BH);
    for (const t of [0, 0.4, 0.8, 1.2, 1.6]) {
      s('line', { x1: bx(t), x2: bx(t), y1: 28, y2: 142, style: { stroke: 'var(--line)' } }, svg);
      s('text', { x: bx(t), y: 160, 'text-anchor': t === 0 ? 'start' : t === AMAX ? 'end' : 'middle', text: t === 0 ? '0' : t.toFixed(1) }, svg);
    }
    // the target: measured acceleration
    const target = `Measured acceleration, ${C.ACCEL}`;
    const tRight = bx(C.ACCEL) + 6 + est(target) <= BW;
    s('line', { x1: bx(C.ACCEL), x2: bx(C.ACCEL), y1: 6, y2: 142, style: { stroke: 'var(--horizon)', 'stroke-width': '1.5' } }, svg);
    s('text', { x: bx(C.ACCEL) + (tRight ? 6 : -6), y: 16, 'text-anchor': tRight ? 'start' : 'end', class: 'lab', text: target }, svg);
    // inputs, labelled above the bar
    s('text', { x: bx0, y: 50, class: 'lab', text: `Growing inputs explain ${a.toFixed(2)}` }, svg);
    s('rect', { x: bx(0), y: 57, width: Math.max(2, bx(a) - bx(0) - 1), height: 20, rx: 3, style: { fill: 'var(--ash)' } }, svg);
    // feedback: from the end of the inputs bar on (or back) to the target
    const lo = Math.min(bx(a), bx(C.ACCEL)), hi = Math.max(bx(a), bx(C.ACCEL));
    const pos = fb >= 0;
    const fbText = pos ? `Feedback must add ${fb.toFixed(2)}` : `Feedback must take away ${Math.abs(fb).toFixed(2)}`;
    const fits = lo + est(fbText) <= bx1;
    s('text', { x: fits ? lo + 1 : bx1, y: 106, 'text-anchor': fits ? 'start' : 'end', class: 'lab', text: fbText }, svg);
    s('rect', { x: lo + 1, y: 113, width: Math.max(2, hi - lo - 2), height: 20, rx: 3, style: { fill: pos ? 'var(--glow)' : '#6aabf1' } }, svg);
    s('line', { x1: bx(a), x2: bx(a), y1: 77, y2: 113, style: { stroke: 'var(--axis)' } }, svg);
    svg.setAttribute('aria-label', `Of the measured acceleration of ${C.ACCEL} a year, growing inputs account for ${a.toFixed(2)}, so feedback must ${pos ? 'add' : 'take away'} ${Math.abs(fb).toFixed(2)}.`);
    readout.textContent = pos
      ? `With λ = ${v.lambda.toFixed(2)}, growing inputs explain ${a.toFixed(2)} of the ${C.ACCEL}. The other ${fb.toFixed(2)} has to come from the loop, so net feedback is positive and the model explodes. The tipping point is λ ≈ ${tip.toFixed(2)}.`
      : `With λ = ${v.lambda.toFixed(2)}, growing inputs alone would give ${a.toFixed(2)}, more than the ${C.ACCEL} observed. The brake must be taking ${Math.abs(fb).toFixed(2)} away, so net feedback is negative and growth settles. The tipping point is λ ≈ ${tip.toFixed(2)}.`;
  }
  budget();
  let budgetW = Math.round(budgetHost.clientWidth);
  new ResizeObserver(() => { const w = Math.round(budgetHost.clientWidth); if (w && w !== budgetW) { budgetW = w; budget(); } }).observe(budgetHost);

  /* ---------- projections at a constant share ---------- */
  const chart = aeciPlot(constFig, { label: 'Line chart of the AECI projected to 2031 for four values of lambda at a constant compute share', tableCaption: 'Projected AECI at a constant compute share, every six months' });
  let refSeries = [];
  let mySeries = null;
  let cancel = null;
  const put = () => chart.set([...refSeries.filter(Boolean), ...(mySeries ? [mySeries] : [])]);
  function refs() {
    cancel?.();
    constSub.textContent = `The AECI projected to 2031, holding compute’s share of research at ${v.sK}. The white line is your λ from the fader above.`;
    refSeries = [];
    const sK = v.sK;
    cancel = trickle(LAMBDAS.map((lambda, i) => () => {
      const sim = M.scenario({ mode: 'constant', lambda, sK });
      refSeries[i] = seriesOf(sim, { label: `λ = ${lambda}`, color: COL.constantRamp[i], value: outcome(sim) });
      put();
    }), () => { mine(); });
  }
  function mine() {
    const sim = M.scenario({ mode: 'constant', lambda: v.lambda, sK: v.sK });
    mySeries = seriesOf(sim, { label: `Your λ = ${v.lambda.toFixed(2)}`, color: COL.you, width: 2.5, halo: true, value: outcome(sim) });
    put();
  }
  refs();

  /* ---------- date of 300 by lambda, from the grid ---------- */
  let c300 = null;
  loadGrid().then((grid) => {
    const fig = section.querySelector('#fig-c300');
    const groups = [0.5, 0.75, 0.9].map((sK, i) => ({
      sK, color: COL.constantRamp[[0, 2, 3][i]],
      pts: grid.cases.filter((c) => c.mode === 'constant' && Math.abs(c.sK - sK) < 1e-6 && c.t300 != null).sort((a, b) => a.lambda - b.lambda).map((c) => [c.lambda, c.t300]),
    }));
    c300 = dateByLambda(fig, groups, (g) => `Share of ${g.sK}`, () => v.lambda);
  }).catch((err) => { console.error(err); });
}

/** Shared by the automation section: date of AECI 300 (y) against lambda (x), one line per group. */
export function dateByLambda(fig, groups, name, yourLambda) {
  const all = groups.flatMap((g) => g.pts.map((p) => p[1]));
  const y0 = Math.floor(Math.min(...all, 2027.5) * 2) / 2 - 0.25;
  const y1 = Math.max(2029.5, Math.ceil(Math.max(...all) * 2) / 2 + 0.25);
  const plot = new Plot(fig.querySelector('[data-plot]'), {
    x: [0, 1], y: [y0, y1],
    label: 'Line chart of the date the AECI reaches 300 against lambda',
    height: (w) => (w < 520 ? 270 : 320),
    margin: { t: 22, r: 16, b: 34, l: 44 },
    yTitle: 'Date the AECI reaches 300',
    xTitle: 'Returns to research, λ',
    yTicks: () => numTicks(Math.ceil(y0), Math.floor(y1), 1, (t) => String(t)),
    xTicks: () => numTicks(0, 1, 0.25, (t) => String(t)),
    draw(p) {
      p.hline(C.END_2028, { color: 'var(--ash)', dash: '2 4' });
      p.text(0, C.END_2028, 'End of 2028', { dx: 6, dy: -6, cls: 'note dimmer' });
      const lam = yourLambda?.();
      if (lam != null) { p.vline(lam, { color: 'var(--you)', opacity: 0.55 }); p.text(lam, y1, 'your λ', { anchor: lam > 0.85 ? 'end' : 'start', dx: lam > 0.85 ? -5 : 5, dy: 12, cls: 'note' }); }
      for (const g of groups) p.line(g.pts, { color: g.color, width: 2 });
    },
    hover: {
      keyStep: 0.05,
      snap(xv) {
        const lams = groups[0]?.pts.map((q) => q[0]) || [];
        if (!lams.length) return null;
        const lam = lams.reduce((a, b) => (Math.abs(b - xv) < Math.abs(a - xv) ? b : a));
        const rows = []; const marks = [];
        for (const g of groups) {
          const hit = g.pts.reduce((a, b) => (Math.abs(b[0] - lam) < Math.abs(a[0] - lam) ? b : a), g.pts[0]);
          if (!hit || Math.abs(hit[0] - lam) > 0.03) continue;
          rows.push({ color: g.color, label: name(g), value: fmt.month(hit[1]) });
          marks.push({ y: hit[1], color: g.color });
        }
        return { x: lam, title: `λ = ${lam.toFixed(2)}`, rows, marks };
      },
    },
  });
  const lg = fig.querySelector('[data-legend]');
  if (lg) legend(lg, groups.map((g) => ({ label: name(g), color: g.color })));
  return plot;
}
