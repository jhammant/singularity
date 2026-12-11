// Hero: real frontier points, then a fan of model runs bending up to the horizon at 300.
import { Plot, s, yearTicks, pathD } from '../lib/chart.js';
import { COL, reducedMotion } from '../lib/ui.js';
import { paceLines } from '../lib/aeciplot.js';
import * as M from '../model.js';

const { C } = M;
const WORKED = { mode: 'rising', lambda: 0.5, sK0: 0.75, c: 6 };
const RUNS = [
  { p: WORKED, color: COL.rising, lead: true },
  { p: { mode: 'constant', lambda: 0.5, sK: 0.75 }, color: COL.constant },
  { p: WORKED, o: { uneven: { slowShare: 0.02, thetaSlow: 0.5, sigmaTau: 0.5 } }, color: COL.uneven },
  { p: { mode: 'constant', lambda: 1, sK: 0.75 }, color: COL.constant },
  { p: { mode: 'rising', lambda: 1, sK0: 0.75, c: 8 }, color: COL.rising },
  { p: WORKED, o: { uneven: { slowShare: 0.1, thetaSlow: 0.5, sigmaTau: 0.5 } }, color: COL.uneven },
  { p: { mode: 'constant', lambda: 0.25, sK: 0.75 }, color: COL.constant },
  { p: { mode: 'rising', lambda: 0.25, sK0: 0.75, c: 4 }, color: COL.rising },
];

export function init(section) {
  const host = section.querySelector('#hero-chart');
  const pl = paceLines();
  const paths = [];
  const still = reducedMotion();
  const Y = [116, 328];

  const plot = new Plot(host, {
    x: [2024, 2030.25], y: Y,
    label: 'AECI over time: frontier models to date, then model paths rising towards 300',
    height: () => Math.max(300, host.clientHeight),
    margin: { t: 0, r: 0, b: 26, l: 0 },
    xTicks: (p) => yearTicks(p).filter((t) => t.v > 2024 && t.v < 2030.2),
    draw(p) {
      const xEnd = p.o.x[1];
      p.line(pl.line(pl.tl.pace2025, xEnd), { color: COL.ref, width: 1, dash: '1 5', opacity: 0.7 });
      p.line(pl.line(pl.tl.pace2026, xEnd), { color: COL.ref, width: 1, dash: '1 5', opacity: 0.7 });
      section.style.setProperty('--hz-y', `${(host.offsetTop + p.y(300)).toFixed(1)}px`);
      for (const run of paths) drawRun(p, run, false);
      for (const d of M.FRONTIER) p.dot(d.t, d.aeci, { r: p.w < 700 ? 2.6 : 3.4, color: COL.dot, ring: false, top: false });
      // paths fade out above the horizon
      const id = `${p.id}-fade`;
      const grad = s('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 }, p.defs);
      s('stop', { offset: 0, 'stop-color': '#05060b', 'stop-opacity': 0.96 }, grad);
      s('stop', { offset: 1, 'stop-color': '#05060b', 'stop-opacity': 0 }, grad);
      s('rect', { x: 0, y: 0, width: p.w, height: Math.max(0, p.y(300) - 2), fill: `url(#${id})`, 'pointer-events': 'none' }, p.gTop);
      p.text(p.w - 14, p.y(300) - 9, 'The horizon: AECI 300', { anchor: 'end', px: true, cls: 'note horizon-label' });
      s('circle', { cx: p.x(C.T_TODAY), cy: p.y(C.AECI_TODAY), r: 7.5, fill: 'none', 'stroke-width': 1.5, style: { stroke: 'var(--ink)' } }, p.gTop);
      p.text(C.T_TODAY, C.AECI_TODAY, `Today: ${Math.round(C.AECI_TODAY)}`, { anchor: 'end', dx: -13, dy: -9, cls: 'note strong' });
      const y26 = pl.at(pl.tl.pace2026, 2029.6);
      if (p.w > 700) p.text(2029.6, y26, '2026 pace', { anchor: 'middle', dy: 16, cls: 'note dimmer' });
    },
  });

  function drawRun(p, run, animate) {
    const pts = [];
    for (let i = 0; i < run.sim.t.length; i++) {
      if (run.sim.t[i] < C.T_TODAY - 0.02) continue;
      pts.push([p.x(run.sim.t[i]), p.y(run.sim.aeci[i])]);
      if (run.sim.aeci[i] > Y[1] + 10) break;
    }
    const d = pathD(pts);
    const make = (width, opacity) => s('path', { d, fill: 'none', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity, class: 'hero-path', style: { stroke: run.color } }, p.g);
    const els = [make(run.lead ? 11 : 7, run.lead ? 0.2 : 0.1), make(run.lead ? 2.6 : 1.6, run.lead ? 1 : 0.78)];
    if (animate && !still) {
      for (const el of els) {
        const len = el.getTotalLength();
        el.style.strokeDasharray = `${len}`;
        el.style.strokeDashoffset = `${len}`;
        el.getBoundingClientRect();
        el.style.strokeDashoffset = '0';
      }
    }
  }

  const jobs = RUNS.map((run) => () => {
    run.sim = M.scenario(run.p, run.o || {});
    paths.push(run);
    drawRun(plot, run, true);
  });
  // let the first paint happen before the model runs, then add one path at a time
  jobs.forEach((job, i) => setTimeout(job, 80 + i * (still ? 0 : 150)));
  let lastH = host.clientHeight;
  new ResizeObserver(() => { if (Math.abs(host.clientHeight - lastH) > 1) { lastH = host.clientHeight; plot.render(); } }).observe(host);
}
