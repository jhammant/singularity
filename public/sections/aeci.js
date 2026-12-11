// "First, the yardstick": the frontier chart (the paper's Figure 1) and the task-length ruler.
import { Plot, h, yearTicks, numTicks, legend, dataTable } from '../lib/chart.js';
import { COL, fmt, frame } from '../lib/ui.js';
import * as M from '../model.js';

const { C } = M;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

export function init(section) {
  frontier(section.querySelector('#fig-aeci'));
  ruler(section.querySelector('[data-ruler]'));
}

function frontier(fig) {
  const tl = M.trendLines();
  const brk = tl.twoSlope.breakT ?? C.BREAK_T;
  const kinkA = tl.pace2025.a0;
  const pre = (t) => kinkA + tl.twoSlope.preSlope * (t - brk);
  const post = (t) => kinkA + tl.twoSlope.postSlope * (t - brk);
  const all = [
    ...M.FRONTIER.map((d) => ({ ...d, below: false })),
    ...M.BELOW_FRONTIER.map((d) => ({ ...d, below: true })),
  ].sort((a, b) => a.t - b.t);
  const labelled = new Set(['Claude 3 Opus', 'Claude 3.7 Sonnet', 'Claude Opus 4.5', 'Claude Mythos Preview', 'Model 7']);

  new Plot(fig.querySelector('[data-plot]'), {
    x: [2024, 2027.08], y: [118, 194],
    label: 'Scatter chart of AECI scores for frontier models from March 2024 to November 2026, with two fitted trend lines meeting in October 2025',
    height: (w) => (w < 520 ? 340 : 440),
    margin: (w) => ({ t: 20, r: w < 520 ? 10 : 20, b: 30, l: 38 }),
    yTitle: 'AECI (points)',
    yTicks: () => numTicks(120, 190, 10),
    xTicks: (p) => yearTicks(p, { every: 1 }),
    draw(p) {
      const first = M.FRONTIER[0].t;
      p.vline(brk, { color: 'var(--axis)', dash: '2 4' });
      p.text(brk, 118, 'October 2025', { anchor: 'middle', dy: -8, cls: 'note dimmer' });
      p.line([[first - 0.08, pre(first - 0.08)], [brk, kinkA]], { color: COL.ref, width: 2 });
      p.line([[brk, kinkA], [C.T_TODAY + 0.06, post(C.T_TODAY + 0.06)]], { color: 'var(--horizon)', width: 2, halo: true });
      p.text(2024.95, pre(2024.95), `${fmt.n(tl.twoSlope.preSlope, 1)} points a year`, { anchor: 'start', dx: 4, dy: 24, cls: 'note' });
      p.text(2026.32, post(2026.32), `${fmt.n(tl.twoSlope.postSlope, 1)} points a year`, { anchor: 'end', dx: -12, dy: -10, cls: 'note strong' });
      for (const d of all) {
        p.dot(d.t, d.aeci, { r: p.w < 520 ? 3.4 : 4.2, color: COL.dot, hollow: d.below });
        if (!d.below && labelled.has(d.name) && (p.w > 620 || d.name === 'Claude 3 Opus' || d.name === 'Model 7')) {
          p.text(d.t, d.aeci, d.name, { anchor: d.name === 'Model 7' ? 'end' : 'start', dx: d.name === 'Model 7' ? -9 : 9, dy: d.name === 'Model 7' ? -4 : 14, cls: 'note dimmer' });
        }
      }
    },
    hover: {
      snap(xv, yv, p) {
        let best = null, bd = Infinity;
        for (const d of all) {
          const dist = Math.hypot(p.x(d.t) - p.x(xv), p.y(d.aeci) - p.y(yv));
          if (dist < bd) { bd = dist; best = d; }
        }
        if (!best) return null;
        return {
          x: best.t, y: best.aeci, title: best.name,
          rows: [
            { value: fmt.n(best.aeci, 1), label: 'AECI' },
            { value: longDate(best.date), label: best.below ? 'below the frontier' : 'internal release' },
          ],
        };
      },
      keys(key, cur) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return null;
        let i = cur ? all.findIndex((d) => d.t === cur.x && d.aeci === cur.y) : -1;
        if (key === 'Home') i = 0; else if (key === 'End') i = all.length - 1;
        else i = Math.min(all.length - 1, Math.max(0, i + (key === 'ArrowRight' ? 1 : i < 0 ? 0 : -1)));
        return { x: all[i].t, y: all[i].aeci };
      },
    },
  });

  legend(fig.querySelector('[data-legend]'), [
    { label: 'Frontier model', color: COL.dot, dot: true },
    { label: 'Below the frontier', color: COL.dot, dot: true, hollow: true },
    { label: 'Trend before October 2025', color: COL.ref },
    { label: 'Trend since', color: 'var(--horizon)' },
  ]);
  dataTable(fig.querySelector('[data-table]'), {
    caption: 'AECI score of each model, by internal release date',
    cols: ['Model', 'Internal release', 'AECI', 'On the frontier?'],
    rows: all.map((d) => [d.name, longDate(d.date), fmt.n(d.aeci, 1), d.below ? 'No' : 'Yes']),
  });
}

const STOPS = [
  { v: 106, name: 'GPT-2', sub: '2019, estimated' },
  { v: 133, name: 'Early 2024', sub: 'two years ago' },
  { v: 186, name: 'Today', sub: 'November 2026' },
  { v: 254, name: 'End of 2028', sub: 'at the 2026 pace' },
  { v: 300, name: 'The horizon', sub: 'this guide’s benchmark' },
];

function context(v) {
  if (v < 115) return 'Around GPT-2, the 2019 model that could barely string a few coherent sentences together.';
  if (v < 140) return 'The models of early 2024. Fluent, but famously unable to read a clock face or count the R’s in “strawberry”.';
  if (v < 170) return 'The frontier during 2025, when it was climbing about 15 points a year.';
  if (v < 196) return 'Today’s frontier. Claude now writes more than 90% of the code added to Anthropic’s codebase.';
  if (v < 260) return 'Beyond any model that exists. The 2026 trend alone, with no further speeding up, reaches 254 by the end of 2028.';
  if (v < 300) return 'Tasks longer than a working lifetime. No benchmark can test this; read it as a sense of scale, not a measurement.';
  return 'The horizon. As far above today as today is above GPT-2, or further. The authors call a task length like this “almost meaningless”, which is their point.';
}

function ruler(host) {
  const MIN = 100, MAX = 310;
  const input = h('input', { type: 'range', id: 'ruler-input', min: MIN, max: MAX, step: 1, value: Math.round(C.AECI_TODAY), 'aria-label': 'AECI score' });
  const score = h('strong');
  const task = h('div', { class: 'ruler-task' });
  const ctx = h('div', { class: 'ruler-context' });
  const scale = h('div', { class: 'ruler-scale', 'aria-hidden': 'true' });
  for (let v = MIN; v <= MAX; v += 10) {
    const pos = `${((v - MIN) / (MAX - MIN)) * 100}%`;
    const tick = h('i', { class: v % 50 === 0 ? 'major' : '' });
    tick.style.left = pos;
    scale.append(tick);
    if (v % 50 === 0) { const lab = h('span', { text: String(v), class: v === 300 ? 'hz' : '' }); lab.style.left = pos; scale.append(lab); }
  }
  const stops = h('div', { class: 'ruler-stops', role: 'group', 'aria-label': 'Milestones' });
  const buttons = STOPS.map((st) => {
    const b = h('button', { type: 'button', 'aria-pressed': 'false' }, h('strong', { text: `${st.name}: ${st.v}` }), document.createTextNode(st.sub));
    b.addEventListener('click', () => { input.value = st.v; paint(); });
    stops.append(b);
    return b;
  });
  host.append(
    h('div', { class: 'ruler-read', 'aria-live': 'polite' }, h('div', { class: 'ruler-score' }, document.createTextNode('At an AECI of '), score, document.createTextNode(', AI can finish tasks that take a person')), task, ctx),
    h('div', { class: 'ruler-track' }, input), scale, stops,
  );
  const paint = frame(() => {
    const v = +input.value;
    const text = fmt.horizon(v);
    score.textContent = String(v);
    task.textContent = `about ${text}`;
    ctx.textContent = context(v);
    input.style.setProperty('--fill', `${((v - MIN) / (MAX - MIN)) * 100}%`);
    input.setAttribute('aria-valuetext', `AECI ${v}: tasks that take a person about ${text}`);
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(STOPS[i].v === v)));
  });
  input.addEventListener('input', paint);
  paint();
}
