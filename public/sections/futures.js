// "216 futures": fan charts from the precomputed grid (the paper's Figure 2) and the
// measurement range from Section 7.
import { Plot, h, s, yearTicks, numTicks, legend, dataTable } from '../lib/chart.js';
import { COL, PAPER, fmt, loadGrid } from '../lib/ui.js';
import { paceLines } from '../lib/aeciplot.js';
import * as M from '../model.js';

const { C } = M;
const TOP = 300;
const PANELS = [
  { mode: 'constant', color: COL.constant, title: 'AI’s share of research stays fixed' },
  { mode: 'rising', color: COL.rising, title: 'AI’s share of research rises' },
];

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Per-month median, quartiles and range across cases. Values past a path's end count as off the chart. */
function bands(grid, mode) {
  const cases = grid.cases.filter((c) => c.mode === mode);
  const lastIdx = cases.map((c) => { let i = c.aeci.length - 1; while (i >= 0 && c.aeci[i] == null) i--; return i; });
  const out = [];
  grid.months.forEach((t, i) => {
    const vals = [];
    cases.forEach((c, k) => {
      const val = c.aeci[i];
      if (val != null) vals.push(val);
      else if (i > lastIdx[k] && lastIdx[k] >= 0) vals.push(1e6); // the path has left the chart
    });
    if (vals.length < cases.length * 0.9) return;
    vals.sort((a, b) => a - b);
    out.push({ t, min: vals[0], q1: quantile(vals, 0.25), med: quantile(vals, 0.5), q3: quantile(vals, 0.75), max: vals[vals.length - 1] });
  });
  return { n: cases.length, rows: out };
}

export function init(section) {
  ci(section.querySelector('[data-ci]'));
  loadGrid().then((grid) => fans(section.querySelector('#fig-fan'), grid)).catch((err) => {
    console.error(err);
    section.querySelector('#fig-fan').append(h('p', { class: 'figure-note', text: 'The grid of cases could not be loaded.' }));
  });
}

function fans(fig, grid) {
  const pl = paceLines();
  const data = {};
  for (const panel of PANELS) {
    const host = fig.querySelector(`[data-panel="${panel.mode}"]`);
    const b = bands(grid, panel.mode);
    data[panel.mode] = b;
    const sum = grid.summary?.[panel.mode] || {};
    const sw = h('span', { class: 'sw' });
    sw.style.background = panel.color;
    host.querySelector('[data-stat]').append(
      h('div', { class: 'fan-pct', text: sum.share2028 != null ? fmt.pct(sum.share2028) : '–' }),
      h('div', { class: 'fan-text' }, h('strong', {}, sw, document.createTextNode(panel.title)), document.createTextNode(`of ${b.n} cases reach 300 by the end of 2028. Median date: ${sum.median300 != null && Number.isFinite(sum.median300) ? fmt.month(sum.median300) : 'after 2031'}.`)),
    );
    const cap = (val) => Math.min(val, TOP + 40);
    const show = (val) => (val > TOP ? 'above 300' : fmt.n(val));
    new Plot(host.querySelector('[data-plot]'), {
      x: [2024, 2031], y: [120, TOP],
      label: `Fan chart of AECI paths, ${panel.title.toLowerCase()}: median, middle half and full range of ${b.n} cases`,
      height: (w) => (w < 420 ? 300 : 360),
      margin: { t: 22, r: 8, b: 30, l: 36 },
      yTitle: 'AECI (points)',
      yTicks: () => numTicks(150, 250, 50),
      xTicks: (p) => yearTicks(p),
      draw(p) {
        p.vline(C.END_2028, { color: 'var(--axis)', dash: '2 4' });
        p.text(C.END_2028, 120, 'End of 2028', { anchor: 'end', dx: -6, dy: -8, cls: 'note dimmer' });
        p.line(pl.line(pl.tl.pace2025, 2031), { color: COL.ref, width: 1.25, dash: '1 5' });
        p.line(pl.line(pl.tl.pace2026, 2031), { color: COL.ref, width: 1.25, dash: '1 5' });
        p.text(2031, pl.at(pl.tl.pace2025, 2031), '2025 pace', { anchor: 'end', dx: -4, dy: -6, cls: 'note dimmer' });
        const rows = b.rows;
        p.area(rows.map((r) => [r.t, cap(r.max)]), rows.map((r) => [r.t, cap(r.min)]), { color: panel.color, opacity: 0.2 });
        p.area(rows.map((r) => [r.t, cap(r.q3)]), rows.map((r) => [r.t, cap(r.q1)]), { color: panel.color, opacity: 0.42 });
        p.line(rows.map((r) => [r.t, cap(r.med)]), { color: panel.color, width: 2.5 });
        for (const dd of M.FRONTIER) p.dot(dd.t, dd.aeci, { r: 2.6, color: COL.dot, ring: false, top: false });
        // the horizon is the top edge of this chart
        s('line', { x1: p.m.l, x2: p.w - p.m.r, y1: p.y(TOP), y2: p.y(TOP), class: 'horizon-glow' }, p.gTop);
        s('line', { x1: p.m.l, x2: p.w - p.m.r, y1: p.y(TOP), y2: p.y(TOP), class: 'horizon-line' }, p.gTop);
        p.text(2024, TOP, 'AECI 300', { dx: 6, dy: 16, cls: 'note horizon-label' });
        s('text', { x: p.m.l - 8, y: p.y(TOP) + 4, 'text-anchor': 'end', class: 'tick', text: '300' }, p.gTop);
      },
      hover: {
        keyStep: 1 / 12,
        snap(xv) {
          const row = b.rows.reduce((a, r) => (Math.abs(r.t - xv) < Math.abs(a.t - xv) ? r : a), b.rows[0]);
          if (!row) return null;
          return {
            x: row.t, title: M.formatMonth(row.t + 0.01),
            rows: [
              { color: panel.color, label: 'median case', value: show(row.med) },
              { color: panel.color, label: 'middle half of cases', value: `${show(row.q1)} to ${show(row.q3)}` },
              { color: panel.color, label: 'all cases', value: `${show(row.min)} to ${show(row.max)}` },
            ],
            marks: row.med <= TOP ? [{ y: row.med, color: panel.color }] : [],
          };
        },
      },
    });
  }
  legend(fig.querySelector('[data-legend]'), [
    { label: 'Median case', color: 'var(--ink)' },
    { label: 'Middle half of cases', color: 'var(--ink)', band: true },
    { label: 'All cases', color: 'var(--ink)', band: true, faint: true },
    { label: 'Frontier models', color: COL.dot, dot: true },
    { label: '2025 and 2026 pace, extended', color: COL.ref, dotted: true },
  ]);
  const dates = [2026.5, 2027, 2027.5, 2028, 2028.5, 2029, 2029.5, 2030];
  const at = (mode, t, k) => { const r = data[mode].rows.find((row) => Math.abs(row.t - t) < 0.02); return r ? (r[k] > TOP ? 'above 300' : fmt.n(r[k])) : '–'; };
  dataTable(fig.querySelector('[data-table]'), {
    caption: 'AECI across the grid of cases: median, and the middle half',
    cols: ['Date', 'Fixed share: median', 'Fixed share: middle half', 'Rising share: median', 'Rising share: middle half'],
    rows: dates.map((t) => [M.formatMonth(t + 0.01), at('constant', t, 'med'), `${at('constant', t, 'q1')} to ${at('constant', t, 'q3')}`, at('rising', t, 'med'), `${at('rising', t, 'q1')} to ${at('rising', t, 'q3')}`]),
  });
}

/** Section 7: how the headline share moves across the confidence interval of the slope change. */
function ci(host) {
  const rows = [
    { label: 'All 216 cases', color: 'var(--ink)', ...PAPER.measurement.all },
    { label: 'Fixed share (108 cases)', color: COL.constant, ...PAPER.measurement.constant },
    { label: 'Rising share (108 cases)', color: COL.rising, ...PAPER.measurement.rising },
  ];
  const draw = () => {
    const W = Math.max(300, Math.round(host.clientWidth) || 640);
    const narrow = W < 560;
    const lx = narrow ? 34 : 200, rx = W - (narrow ? 44 : 22), rowH = narrow ? 78 : 48, top = 30;
    const H = top + rows.length * rowH + 26;
    const x = (pct) => lx + (pct / 100) * (rx - lx);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'ci-svg', role: 'img', 'aria-label': 'Range chart: share of cases reaching 300 by the end of 2028 at the low end, baseline and high end of the measured change in slope. All cases: 39%, 69%, 96%. Fixed share: 6%, 44%, 92%. Rising share: 71%, 94%, 100%.' });
    for (const t of [0, 25, 50, 75, 100]) {
      s('line', { x1: x(t), x2: x(t), y1: top - 8, y2: H - 22, style: { stroke: 'var(--line)' } }, svg);
      s('text', { x: x(t), y: H - 6, 'text-anchor': 'middle', text: `${t}%` }, svg);
    }
    rows.forEach((r, i) => {
      const y = top + i * rowH + (narrow ? 44 : 18);
      s('text', { x: 0, y: narrow ? y - 34 : y + 4, class: 'lab', text: r.label }, svg);
      s('line', { x1: x(r.low), x2: x(r.high), y1: y, y2: y, 'stroke-width': 2, 'stroke-linecap': 'round', style: { stroke: r.color } }, svg);
      for (const [k, val] of [['low', r.low], ['high', r.high]]) {
        s('circle', { cx: x(val), cy: y, r: 5, 'stroke-width': 2, style: { fill: 'var(--deep)', stroke: r.color } }, svg);
        s('text', { x: x(val) + (k === 'low' ? -10 : 10), y: y + 4, 'text-anchor': k === 'low' ? 'end' : 'start', text: `${val}%` }, svg);
      }
      s('circle', { cx: x(r.base), cy: y, r: 6, 'stroke-width': 2, style: { fill: r.color, stroke: 'var(--deep)' } }, svg);
      s('text', { x: x(r.base), y: y - 11, 'text-anchor': 'middle', class: 'lab', text: `${r.base}%` }, svg);
    });
    const lg = h('div', {});
    legend(lg, [
      { label: 'Baseline: slope rose 2.1×', color: 'var(--ink)', dot: true },
      { label: 'Ends of the 95% interval: 1.7× (left) and 2.6× (right)', color: 'var(--ink)', dot: true, hollow: true },
    ]);
    host.replaceChildren(lg, svg);
  };
  let lastW = 0;
  new ResizeObserver(() => { const w = Math.round(host.clientWidth); if (w && w !== lastW) { lastW = w; draw(); } }).observe(host);
  draw();
}
