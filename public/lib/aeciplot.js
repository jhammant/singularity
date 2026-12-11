// The standard chart on this page: the AECI over time, with the frontier models, the two
// trend lines, the end of 2028 and the horizon at 300.
import { Plot, yearTicks, numTicks, valueAt, legend, dataTable } from './chart.js';
import { COL, fmt } from './ui.js';
import * as M from '../model.js';

const { C } = M;

export function paceLines() {
  const tl = M.trendLines();
  const line = (p, t1) => [[p.t0, p.a0], [t1, p.a0 + p.slope * (t1 - p.t0)]];
  return { tl, at: (p, t) => (t < p.t0 ? null : p.a0 + p.slope * (t - p.t0)), line };
}

/**
 * host: a .figure element containing [data-plot], and optionally [data-legend] and [data-table].
 * cfg: {x, y, label, height, pace, dots, end2028, horizonLabel, tableCaption}
 * Returns {set(series), plot}. series: [{label, color, t, aeci, width, dash, halo, cappedAt, value, note, end}]
 */
export function aeciPlot(host, cfg = {}) {
  const plotHost = host.querySelector('[data-plot]');
  const legendHost = host.querySelector('[data-legend]');
  const tableHost = host.querySelector('[data-table]');
  const x = cfg.x || [2024, 2031];
  const y = cfg.y || [120, 400];
  const pl = paceLines();
  let series = [];

  const plot = new Plot(plotHost, {
    x, y,
    label: cfg.label,
    height: cfg.height || ((w) => (w < 520 ? 330 : w < 800 ? 400 : 460)),
    margin: (w) => ({ t: 20, r: w < 520 ? 10 : 18, b: 30, l: 38 }),
    yTitle: 'AECI (points)',
    yTicks: () => numTicks(Math.ceil(y[0] / 50) * 50, y[1], 50),
    xTicks: (p) => yearTicks(p),
    draw(p) {
      if (cfg.end2028 !== false && x[1] > C.END_2028) {
        p.vline(C.END_2028, { color: 'var(--axis)', dash: '2 4' });
        p.text(C.END_2028, y[0], 'End of 2028', { anchor: 'end', dx: -6, dy: -8, cls: 'note dimmer' });
      }
      if (cfg.pace !== false) {
        const { pace2025, pace2026 } = pl.tl;
        p.line(pl.line(pace2025, x[1]), { color: COL.ref, width: 1.25, dash: '1 5' });
        p.line(pl.line(pace2026, x[1]), { color: COL.ref, width: 1.25, dash: '1 5' });
        const lab = (pp, text) => {
          const yy = pp.a0 + pp.slope * (x[1] - pp.t0);
          if (yy < y[1]) p.text(x[1], yy, text, { anchor: 'end', dx: -4, dy: -6, cls: 'note dimmer' });
          else p.text(pp.t0 + (y[1] - pp.a0) / pp.slope, y[1], text, { anchor: 'end', dx: -8, dy: 14, cls: 'note dimmer' });
        };
        lab(pace2025, '2025 pace');
        lab(pace2026, '2026 pace');
      }
      if (cfg.horizon !== false && y[1] >= 300) p.horizon(300, cfg.horizonLabel ?? 'AECI 300');
      for (const sr of series) {
        const pts = sr.t.map((t, i) => [t, sr.aeci[i]]);
        p.line(pts, { color: sr.color, width: sr.width || 2, dash: sr.dash, halo: sr.halo, opacity: sr.opacity ?? 1 });
        if (sr.end && sr.t.length) {
          const i = sr.t.length - 1;
          const offTop = sr.aeci[i] > y[1] - 12 || sr.cappedAt != null;
          const tx = Math.min(sr.t[i], x[1]);
          p.text(tx, Math.min(sr.aeci[i], y[1]), sr.end, { anchor: tx > x[0] + (x[1] - x[0]) * 0.72 ? 'end' : 'start', dx: tx > x[0] + (x[1] - x[0]) * 0.72 ? -8 : 8, dy: offTop ? 14 : -8, cls: 'note strong' });
        }
        for (const mk of sr.marks || []) p.dot(mk.t, mk.aeci, { r: 4.5, color: sr.color, hollow: true });
      }
      if (cfg.dots !== false) {
        for (const d of M.FRONTIER) if (d.t >= x[0]) p.dot(d.t, d.aeci, { r: p.w < 520 ? 2.6 : 3.2, color: COL.dot, ring: false, top: false });
      }
      cfg.after?.(p);
    },
    hover: {
      keyStep: 1 / 12,
      snap(xv) {
        const t = Math.round(xv * 12) / 12;
        if (t < x[0] || t > x[1]) return null;
        const rows = [];
        const marks = [];
        for (const sr of series) {
          const v = valueAt(sr.t, sr.aeci, t);
          const off = sr.cappedAt != null && t >= sr.cappedAt;
          if (v == null && !off) continue;
          rows.push({ color: sr.color, dash: !!sr.dash, label: sr.label, value: off || v > y[1] ? `above ${y[1]}` : fmt.n(v) });
          if (v != null && v <= y[1]) marks.push({ y: v, color: sr.color });
        }
        if (cfg.pace !== false) {
          const v26 = pl.at(pl.tl.pace2026, t);
          if (v26 != null) rows.push({ color: COL.ref, dash: true, label: 'at the 2026 pace', value: fmt.n(v26) });
        }
        if (!rows.length) return null;
        return { x: t, title: M.formatMonth(t + 0.01), rows, marks };
      },
    },
  });

  function paintExtras() {
    if (legendHost) {
      const items = series.filter((sr) => !sr.noLegend).map((sr) => ({ label: sr.label, color: sr.color, dash: !!sr.dash, value: sr.value }));
      if (cfg.dots !== false) items.push({ label: 'Frontier models', color: COL.dot, dot: true });
      if (cfg.pace !== false) items.push({ label: '2025 and 2026 pace, extended', color: COL.ref, dotted: true });
      legend(legendHost, items);
    }
    if (tableHost) {
      const dates = [];
      for (let t = Math.max(2026, x[0]); t <= x[1] + 1e-9; t += 0.5) dates.push(t);
      dataTable(tableHost, {
        caption: cfg.tableCaption || 'AECI on each path, every six months',
        cols: ['Date', ...series.map((sr) => sr.label)],
        rows: dates.map((t) => [M.formatMonth(t + 0.01), ...series.map((sr) => {
          const v = valueAt(sr.t, sr.aeci, t);
          if (sr.cappedAt != null && t >= sr.cappedAt) return `above ${y[1]}`;
          return v == null ? '–' : fmt.n(v);
        })]),
      });
    }
  }

  return {
    plot,
    set(next) { series = next; plot.render(); paintExtras(); },
  };
}

/** Build a series from an engine result. */
export function seriesOf(sim, extra = {}) {
  return { t: sim.t, aeci: sim.aeci, cappedAt: sim.cappedAt ?? null, ...extra };
}

/** One-line outcome of a run: "∞ in May 2028" or "settles at 5.2× the 2025 pace". */
export function outcome(sim) {
  if (sim.explosive && sim.tInfinity != null) return `∞ in ${fmt.month(sim.tInfinity)}`;
  if (sim.explosive) return 'explodes after 2031';
  if (sim.longRunPace == null) return 'keeps speeding up, never infinite';
  if (!Number.isFinite(sim.longRunPace)) return 'explodes';
  if (sim.longRunPace < 0.05 * C.PACE_2025) return 'slows towards a standstill';
  return `settles at ${fmt.pace(sim.longRunPace)}× the 2025 pace`;
}
