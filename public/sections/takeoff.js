// "Take-off or transition?": a toy of the paper's Figure 3, in arbitrary units.
import { Plot, s, legend } from '../lib/chart.js';
import { COL, dial, choice, frame, fmt } from '../lib/ui.js';
import { describeDial } from '../lib/explain.js';

const A = 0.4;      // push from growing inputs
const G0 = 0.3;     // growth rate today
const T1 = 8, GMAX = 3, SEEN = 1.3;

// d ln g / dt = A + b g  has the closed form below; it blows up where the denominator hits zero.
function curve(b) {
  const pts = [];
  for (let i = 0; i <= 400; i++) {
    const t = (T1 * i) / 400;
    const den = (1 / G0 + b / A) * Math.exp(-A * t) - b / A;
    if (den <= 1e-6) break;
    const g = 1 / den;
    pts.push([t, g]);
    if (g > GMAX * 1.3) break;
  }
  return pts;
}
const tInf = (b) => (b > 0 ? Math.log(1 + A / (b * G0)) / A : null);

export function init(section) {
  const fig = section.querySelector('#fig-toy');
  const readout = fig.querySelector('[data-readout]');
  let b = 0.3;
  let hide = false;
  const paint = frame(() => plot.render());

  const signed = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2)}`;
  fig.querySelector('[data-controls]').append(
    dial({ id: 'toy-b', sym: 'b', label: 'Net feedback: loop minus brake', min: -1, max: 1, step: 0.02, value: b, format: signed, say: (x) => `${signed(x)}, ${x > 0 ? 'explosive' : x < 0 ? 'settles' : 'knife edge'}`, lo: 'brake wins', hi: 'loop wins', explain: (x) => describeDial('b', x) }, (x) => { b = x; paint(); }).el,
    choice({ name: 'toy-hide', legend: 'How much can you see?', value: 'all', options: [{ value: 'all', label: 'The whole path' }, { value: 'seen', label: 'Only so far' }] }, (val) => { hide = val === 'seen'; paint(); }).el,
  );

  const plot = new Plot(fig.querySelector('[data-plot]'), {
    x: [0, T1], y: [0, GMAX],
    label: 'Line chart of the growth rate of capability over time for explosive and settling cases',
    height: (w) => (w < 520 ? 280 : 340),
    margin: { t: 18, r: 14, b: 30, l: 16 },
    yTitle: 'Growth rate of capability',
    xTitle: 'Time',
    xTicks: () => [{ v: 0, label: 'Today', anchor: 'start' }],
    draw(p) {
      s('rect', { x: p.x(0), y: p.m.t, width: p.x(SEEN) - p.x(0), height: p.hgt - p.m.t - p.m.b, style: { fill: 'var(--ink)' }, opacity: 0.05 }, p.g);
      p.text(0, GMAX, 'What we have seen', { dx: 6, dy: 16, cls: 'note dimmer' });
      const mine = curve(b);
      if (hide) {
        const cut = (pts) => pts.filter((q) => q[0] <= SEEN);
        p.line(cut(curve(0.6)), { color: COL.ref, width: 1.5 });
        p.line(cut(curve(-0.6)), { color: COL.ref, width: 1.5 });
        p.line(cut(mine), { color: COL.you, width: 2.5, halo: true });
        p.text((SEEN + T1) / 2, GMAX / 2, 'Which curve are we on?', { anchor: 'middle', cls: 'note' });
        return;
      }
      p.line(curve(0.6), { color: COL.ref, width: 1.5 });
      p.line(curve(-0.6), { color: COL.ref, width: 1.5 });
      const up = curve(0.6).find((q) => q[1] >= GMAX * 0.8) || [tInf(0.6), GMAX * 0.8];
      p.text(up[0], up[1], p.w < 520 ? 'Explosive' : 'Explosive, b = +0.6', { anchor: 'end', dx: -10, dy: 4, cls: 'note dimmer' });
      p.text(T1, A / 0.6, p.w < 520 ? 'Settles' : 'Settles, b = −0.6', { anchor: 'end', dx: -6, dy: -7, cls: 'note dimmer' });
      if (b < 0) {
        p.hline(-A / b, { color: 'var(--ink)', dash: '2 4', opacity: 0.6 });
      } else if (b > 0 && tInf(b) < T1) {
        p.vline(tInf(b), { color: 'var(--horizon)', dash: '2 4' });
        p.text(tInf(b), 0, '∞ here', { anchor: tInf(b) > T1 * 0.8 ? 'end' : 'start', dx: tInf(b) > T1 * 0.8 ? -6 : 6, dy: -8, cls: 'note horizon-label' });
      }
      p.line(mine, { color: COL.you, width: 2.5, halo: true });
      p.dot(0, G0, { r: 4, color: COL.you });
    },
  });

  const say = () => {
    if (b > 0.005) {
      const t = tInf(b);
      readout.textContent = `Net feedback ${signed(b)}: growth feeds on itself and runs off to infinity ${t < T1 ? `after ${fmt.n(t, 1)} time units` : 'later than this chart shows'}. Early on it looks much like the settling curves.`;
    } else if (b < -0.005) {
      readout.textContent = `Net feedback ${signed(b)}: growth rises from ${G0} and levels off at ${fmt.n(-A / b, 2)}, ${fmt.n(-A / b / G0, 1)} times today’s rate. It speeds up for a while without ever exploding.`;
    } else {
      readout.textContent = 'Net feedback of exactly zero is the knife edge: the growth rate itself grows steadily, without a finite date of infinity.';
    }
  };
  const origRender = plot.render.bind(plot);
  plot.render = () => { origRender(); say(); };
  say();

  legend(fig.querySelector('[data-legend]'), [
    { label: 'Your setting', color: COL.you },
    { label: 'Two reference paths', color: COL.ref },
  ]);
}
