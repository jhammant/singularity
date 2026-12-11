// "Weak links": the long-run pace over lambda and theta (the paper's Figure 10) and the
// surge-then-slowdown paths (Figure 11).
import { Plot, h, s, yearTicks, numTicks, valueAt, legend } from '../lib/chart.js';
import { COL, dial, frame, fmt, loadGrid, betaFromTable, longRunPace } from '../lib/ui.js';
import { PINS, describeDial } from '../lib/explain.js';
import { aeciPlot, seriesOf, outcome } from '../lib/aeciplot.js';
import * as M from '../model.js';

const { C } = M;
const BASE = { mode: 'rising', lambda: 0.5, sK0: 0.75, c: 6, sigma: 1.1 };
const CLASSES = [
  { max: 1, label: 'Below the 2025 pace', color: COL.unevenRamp[0] },
  { max: 2.1, label: 'Below the recent pace', color: COL.unevenRamp[1] },
  { max: 5, label: 'Up to 5× the 2025 pace', color: COL.unevenRamp[2] },
  { max: Infinity, label: 'More than 5×', color: COL.unevenRamp[3] },
];
const EXPLODE = { label: 'Explosion', color: '#f2a650' };
const DARK_TEXT = [false, true, true, true]; // which class fills are light enough to need dark labels

export function init(section) {
  const v = { slow: 2, theta: 0.5 };
  let heat = null;
  surge(section, v, () => heat?.render());
  loadGrid().then((grid) => { heat = longRun(section.querySelector('#fig-longrun'), grid, v); }).catch((err) => console.error(err));
}

function longRun(fig, grid, v) {
  const NX = 100, NY = 80;
  const cells = [];
  for (let j = 0; j < NY; j++) {
    const lambda = (j + 0.5) / NY;
    const beta = betaFromTable(grid, 0.75, 6, lambda);
    for (let i = 0; i < NX; i++) {
      const theta = (i + 0.5) / NX;
      const pts = beta == null ? null : longRunPace({ lambda, beta, c: 6, gK: C.GK, gL: C.GL, theta, mode: 'rising', sK: 1 });
      const pace = pts == null ? null : pts / C.PACE_2025;
      const cls = pace == null ? -2 : !Number.isFinite(pace) || pace < 0 ? -1 : CLASSES.findIndex((k) => pace < k.max);
      cells.push({ i, j, lambda, theta, pace, cls });
    }
  }
  const cv = document.createElement('canvas');
  cv.width = NX; cv.height = NY;
  const ctx = cv.getContext('2d');
  for (const cell of cells) {
    if (cell.cls === -2) continue;
    ctx.fillStyle = cell.cls === -1 ? EXPLODE.color : CLASSES[cell.cls].color;
    ctx.fillRect(cell.i, NY - 1 - cell.j, 1, 1);
  }
  const bitmap = cv.toDataURL();
  const cellAt = (theta, lambda) => cells[Math.min(NY - 1, Math.max(0, Math.floor(lambda * NY))) * NX + Math.min(NX - 1, Math.max(0, Math.floor(theta * NX)))];

  const plot = new Plot(fig.querySelector('[data-plot]'), {
    x: [0, 1], y: [0, 1],
    label: 'Heat map of the long-run pace of AI progress for each combination of lambda and theta',
    height: (w) => (w < 520 ? 320 : 400),
    margin: { t: 22, r: 14, b: 36, l: 40 },
    yTitle: 'Returns to research, λ',
    xTitle: 'Improvement on the slowest tasks, θ',
    yTicks: () => numTicks(0, 1, 0.25, (x) => String(x)).map((t) => ({ ...t, noGrid: true })),
    xTicks: () => numTicks(0, 1, 0.25, (x) => String(x)),
    draw(p) {
      // the cells are painted one pixel each on a canvas and stretched, so there are no seams
      s('image', { href: bitmap, x: p.x(0), y: p.y(1), width: p.x(1) - p.x(0), height: p.y(0) - p.y(1), preserveAspectRatio: 'none', style: { 'image-rendering': 'pixelated' } }, p.g);
      const ink = (k) => (k === -1 || DARK_TEXT[k] ? 'note on-light' : 'note on-dark');
      // name each region at its centre of mass, if it is big enough to hold the label
      if (p.w > 480) {
        for (let k = -1; k < CLASSES.length; k++) {
          const mine = cells.filter((cl) => cl.cls === k);
          if (mine.length < 440) continue;
          const mx = mine.reduce((a, cl) => a + cl.theta, 0) / mine.length;
          const my = mine.reduce((a, cl) => a + cl.lambda, 0) / mine.length;
          if (Math.abs(mx - v.theta) < 0.22 && Math.abs(my - BASE.lambda) < 0.1) continue; // the marker's own label is there
          p.text(mx, my, k === -1 ? EXPLODE.label : CLASSES[k].label, { anchor: 'middle', cls: ink(k), dy: 4, halo: false });
        }
      }
      // the setting in the chart below
      const cx = p.x(v.theta), cy = p.y(BASE.lambda);
      const here = cellAt(v.theta, BASE.lambda);
      const light = here && (here.cls === -1 || DARK_TEXT[here.cls]);
      s('circle', { cx, cy, r: 7, 'stroke-width': 2, style: { fill: 'none', stroke: light ? '#05060b' : '#fff' } }, p.gTop);
      p.text(v.theta, BASE.lambda, 'the chart below', { anchor: v.theta > 0.7 ? 'end' : 'start', dx: v.theta > 0.7 ? -13 : 13, dy: 4, cls: here ? ink(here.cls) : 'note on-dark', halo: false });
    },
    hover: {
      snap(xv, yv) {
        const cell = cellAt(xv, yv);
        if (!cell || cell.cls === -2) return null;
        return {
          x: cell.theta, y: cell.lambda, r: 6,
          title: `λ = ${cell.lambda.toFixed(2)}, θ = ${cell.theta.toFixed(2)}`,
          rows: [cell.cls === -1
            ? { value: 'Explodes', label: 'no steady pace' }
            : { value: fmt.n(cell.pace, cell.pace < 10 ? 1 : 0), label: 'years of 2025 progress per year' }],
        };
      },
      keys(key, cur) {
        const step = { ArrowLeft: [-1 / NX, 0], ArrowRight: [1 / NX, 0], ArrowUp: [0, 1 / NY], ArrowDown: [0, -1 / NY] }[key];
        if (!step) return null;
        const c0 = cur || { x: 0.5, y: 0.5 };
        return { x: Math.min(0.99, Math.max(0.01, c0.x + step[0])), y: Math.min(0.99, Math.max(0.01, c0.y + step[1])) };
      },
    },
  });
  legend(fig.querySelector('[data-legend]'), [...CLASSES, EXPLODE].map((k) => ({ label: k.label, color: k.color, swatch: true })));
  return plot;
}

function surge(section, v, onChange) {
  const fig = section.querySelector('#fig-surge');
  const readouts = fig.querySelector('[data-readouts]');
  const chart = aeciPlot(fig, { label: 'Line chart of the AECI with and without slow research tasks', tableCaption: 'AECI with and without slow tasks, every six months' });
  const none = M.scenario(BASE, { tEnd: 2031 });
  let mine = null;

  const pace = new Plot(fig.querySelector('[data-plot2]'), {
    x: [2024, 2031], y: [0, 10],
    label: 'Line chart of the pace of progress over time, in years of 2025 progress per year',
    height: (w) => (w < 520 ? 220 : 250),
    margin: (w) => ({ t: 14, r: w < 520 ? 10 : 18, b: 30, l: 38 }),
    yTicks: () => numTicks(0, 10, 2),
    xTicks: (p) => yearTicks(p),
    draw(p) {
      p.hline(C.PACE_2026 / C.PACE_2025, { color: COL.ref, dash: '1 5' });
      p.text(2031, C.PACE_2026 / C.PACE_2025, 'recent pace', { anchor: 'end', dx: -4, dy: 13, cls: 'note dimmer' });
      p.hline(1, { color: COL.ref, dash: '1 5' });
      p.text(2031, 1, '2025 pace', { anchor: 'end', dx: -4, dy: 13, cls: 'note dimmer' });
      p.line(none.t.map((t, i) => [t, none.pace[i] / C.PACE_2025]), { color: COL.risingRamp[2], width: 2 });
      if (mine) {
        p.line(mine.t.map((t, i) => [t, mine.pace[i] / C.PACE_2025]), { color: COL.you, width: 2.5, halo: true });
        if (mine.tPeakPace != null && mine.tPeakPace < 2031 && mine.peakPace / C.PACE_2025 <= 10) p.dot(mine.tPeakPace, mine.peakPace / C.PACE_2025, { r: 4.5, color: COL.you, hollow: true });
      }
    },
    hover: {
      keyStep: 1 / 12,
      snap(xv) {
        const t = Math.round(xv * 12) / 12;
        const rows = []; const marks = [];
        const add = (sim, color, label) => {
          const val = sim && valueAt(sim.t, sim.pace, t);
          if (val == null) return;
          const yrs = val / C.PACE_2025;
          rows.push({ color, label, value: yrs > 10 ? 'above 10' : fmt.n(yrs, 1) });
          if (yrs <= 10) marks.push({ y: yrs, color });
        };
        add(mine, COL.you, 'your setting');
        add(none, COL.risingRamp[2], 'no slow tasks');
        return rows.length ? { x: t, title: M.formatMonth(t + 0.01), rows, marks } : null;
      },
    },
  });

  const cell = (label, value, sub) => h('div', { class: 'readout' }, h('div', { class: 'readout-label', text: label }), h('div', { class: 'readout-value', text: value }), sub ? h('div', { class: 'readout-sub', text: sub }) : null);
  const run = frame(() => {
    const uneven = v.slow > 0 && v.theta < 0.995 ? { slowShare: v.slow / 100, thetaSlow: v.theta, sigmaTau: 0.5 } : null;
    mine = M.scenario(BASE, { uneven, tEnd: 2040 });
    const marks = uneven && mine.tPeakPace != null && mine.tPeakPace < 2031 ? [{ t: mine.tPeakPace, aeci: valueAt(mine.t, mine.aeci, mine.tPeakPace) }].filter((m) => m.aeci != null) : [];
    chart.set([
      seriesOf(none, { label: 'No slow tasks', color: COL.risingRamp[2], value: outcome(none) }),
      seriesOf(mine, { label: uneven ? `${v.slow}% of tasks at θ = ${v.theta.toFixed(2)}` : 'Your setting (no slow tasks)', color: COL.you, width: 2.5, halo: true, value: outcome(mine), marks }),
    ]);
    pace.render();
    const end = mine.aeciEnd2028;
    readouts.replaceChildren(
      cell('Peak pace', mine.explosive ? 'No peak' : `${fmt.pace(mine.peakPace)}×`, mine.explosive ? 'growth keeps accelerating' : `the 2025 pace${mine.tPeakPace != null ? `, in ${fmt.month(mine.tPeakPace)}` : ''}`),
      cell('Long-run pace', mine.explosive ? 'Explodes' : `${fmt.pace(mine.longRunPace)}×`, mine.explosive ? (mine.tInfinity != null ? `∞ in ${fmt.month(mine.tInfinity)}` : '') : 'the 2025 pace'),
      cell('AECI at the end of 2028', end == null ? '–' : !Number.isFinite(end) || end > 400 ? 'Above 400' : fmt.n(end), end != null && Number.isFinite(end) && end <= 400 ? `tasks of about ${fmt.horizon(end)}` : 'off the chart'),
      cell('Reaches 300', mine.t300 != null ? fmt.month(mine.t300) : 'Not by 2040', mine.t300 != null && mine.t300 < C.END_2028 ? 'before the end of 2028' : 'after 2028'),
    );
    onChange();
  });

  // the slow share's line quotes theta, so it repaints when theta moves
  const slow = dial({ id: 'wl-slow', label: 'Share of research tasks that are slow', min: 0, max: 30, step: 1, value: v.slow, format: (x) => `${x}%`, lo: 'none', hi: 'nearly a third', paper: PINS.slow, explain: (x) => describeDial('slow', x, { theta: v.theta }) }, (x) => { v.slow = x; run(); });
  fig.querySelector('[data-controls]').append(
    slow.el,
    dial({ id: 'wl-theta', sym: 'θ', label: 'How fast the slow tasks improve', min: 0, max: 1, step: 0.05, value: v.theta, format: (x) => x.toFixed(2), say: (x) => `${x.toFixed(2)}: slow tasks improve at ${Math.round(x * 100)}% of the average rate`, lo: 'not at all', hi: 'as fast as the rest', paper: PINS.theta, explain: (x) => describeDial('theta', x) }, (x) => { v.theta = x; slow.set(v.slow); run(); }).el,
    h('p', { class: 'dial-note', text: 'The share is the slow tasks’ part of research spending in April 2026. θ is their improvement when AI improves 1% on average.' }),
  );
  run();
}
