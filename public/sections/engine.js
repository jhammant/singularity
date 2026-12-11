// "The engine": the loop diagram, four faders and the feedback-ratio gauge.
import { h, s, clamp } from '../lib/chart.js';
import { dial, fmt, frame, ratioOf, reducedMotion } from '../lib/ui.js';
import { PINS, describeDial } from '../lib/explain.js';

export function init(section) {
  const host = section.querySelector('[data-loop]');
  const v = { lambda: 0.5, sK: 0.75, theta: 1, beta: 0.4 };
  const paint = frame(render);
  const two = (x) => x.toFixed(2);

  const controls = h('div', { class: 'controls' },
    dial({ id: 'loop-lambda', sym: 'λ', label: 'Returns to research', min: 0.05, max: 1, step: 0.01, value: v.lambda, format: two, lo: 'crowded', hi: 'every extra hand counts', paper: PINS.lambda, explain: (x) => describeDial('lambda', x) }, (x) => { v.lambda = x; paint(); }).el,
    dial({ id: 'loop-sk', sym: 'sK', label: 'Share of research run on compute', min: 0.3, max: 1, step: 0.01, value: v.sK, format: two, lo: 'mostly people', hi: 'all machines', paper: PINS.sK, explain: (x) => describeDial('sK', x) }, (x) => { v.sK = x; paint(); }).el,
    dial({ id: 'loop-theta', sym: 'θ', label: 'Progress on the hardest tasks', min: 0.05, max: 1, step: 0.01, value: v.theta, format: two, lo: 'weak links lag', hi: 'even progress', paper: PINS.theta, explain: (x) => describeDial('theta', x) }, (x) => { v.theta = x; paint(); }).el,
    dial({ id: 'loop-beta', sym: 'β', label: 'Ideas get harder to find', min: 0.05, max: 1.5, step: 0.01, value: v.beta, format: two, lo: 'gentle brake', hi: 'hard brake', explain: (x) => describeDial('beta', x) }, (x) => { v.beta = x; paint(); }).el,
  );

  /* ---- the loop and the gauge, drawn at the real pixel width so the text never scales ---- */
  const loopBox = h('div', { class: 'loop-box' });
  const gaugeBox = h('div', {});
  const num = h('span', { class: 'gauge-num' });
  const word = h('span', { class: 'gauge-word' });
  const text = h('p', { class: 'gauge-text' });
  const view = h('div', { class: 'loop-view' }, loopBox,
    h('div', { class: 'gauge' }, gaugeBox, h('div', { class: 'gauge-read', 'aria-live': 'polite' }, h('span', { class: 'readout-label', text: 'Feedback ratio' }), num, word), text));
  host.append(controls, view);

  let d = null; // the current drawing: geometry and the parts that move
  const gpos = (r, x0, x1) => x0 + ((Math.log2(clamp(r, 0.25, 4)) + 2) / 4) * (x1 - x0);

  function build() {
    const avail = Math.max(260, Math.round(view.clientWidth) || 560);
    const side = avail >= 500; // the brake presses from the right, or from below on narrow screens
    const nodeW = side ? 136 : 128;
    const R = side ? 100 : clamp(Math.floor((avail / 2 - nodeW / 2 - 2) / 0.866), 66, 96);
    const W = side ? Math.min(avail, 560) : avail;
    const cx = side ? 16 + nodeW / 2 + R * 0.866 : W / 2;
    const cy = 22 + R;
    const H = side ? cy + R + 34 : cy + R + 118;
    const pt = (deg, r = R) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'loop-svg', role: 'img' });
    const ringGlow = s('circle', { cx, cy, r: R, class: 'ring', style: { stroke: 'var(--horizon)' } }, svg);
    const ring = s('circle', { cx, cy, r: R, class: 'ring', style: { stroke: 'var(--ink)' } }, svg);
    // arrowheads on the open stretches of the ring, clockwise
    for (const deg of [-24, 68, 197]) {
      const [x, y] = pt(deg);
      s('path', { d: 'M-6,-5.5 L6,0 L-6,5.5 Z', transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${deg + 90})`, style: { fill: 'var(--ink)', stroke: 'var(--deep)', 'stroke-width': '1' } }, svg);
    }
    const pulse = s('circle', { r: 5, class: 'pulse' }, svg);
    const node = (deg, line, sub) => {
      const [x, y] = pt(deg);
      const hh = sub ? 46 : 34;
      s('rect', { x: x - nodeW / 2, y: y - hh / 2, width: nodeW, height: hh, rx: 5, class: 'node' }, svg);
      s('text', { x, y: y + (sub ? -3 : 4.5), 'text-anchor': 'middle', text: line }, svg);
      if (sub) {
        const t = s('text', { x, y: y + 13, 'text-anchor': 'middle', class: 'small' }, svg);
        for (const part of sub) s('tspan', part.sub ? { dy: 3, 'font-size': 9, text: part.sub } : { dy: part.after ? -3 : 0, text: part.t }, t);
      }
    };
    node(-90, 'Better AI');
    node(30, 'More research done', [{ t: 'scaled by s' }, { sub: 'K' }, { t: ' and θ', after: true }]);
    node(150, 'More new ideas', [{ t: 'scaled by λ' }]);
    const brake = s('path', { class: 'brake', style: { stroke: 'var(--ash)' } }, svg);
    const brakeHead = s('path', { style: { fill: 'var(--ash)' } }, svg);
    if (side) {
      const lx = cx + R + 30;
      s('text', { x: lx, y: cy - 44, class: 'small', text: 'The brake' }, svg);
      s('text', { x: lx, y: cy - 26, text: 'Ideas get harder to find (β)' }, svg);
    } else {
      s('text', { x: cx, y: H - 24, 'text-anchor': 'middle', class: 'small', text: 'The brake' }, svg);
      s('text', { x: cx, y: H - 7, 'text-anchor': 'middle', text: 'Ideas get harder to find (β)' }, svg);
    }
    loopBox.replaceChildren(svg);

    /* the gauge: log scale from 1/4 to 4, tipping at 1 */
    const GW = Math.min(avail, 640), GH = 70, x0 = 6, x1 = GW - 6;
    const tight = GW < 400;
    const gauge = s('svg', { viewBox: `0 0 ${GW} ${GH}`, width: GW, height: GH, class: 'gauge-svg', role: 'img' });
    const gg = s('linearGradient', { id: 'gauge-hot', x1: 0, x2: 1, y1: 0, y2: 0 }, s('defs', {}, gauge));
    s('stop', { offset: 0, 'stop-color': 'var(--glow)', 'stop-opacity': 0.25 }, gg);
    s('stop', { offset: 1, 'stop-color': 'var(--glow)', 'stop-opacity': 0.85 }, gg);
    const mid = gpos(1, x0, x1);
    s('rect', { x: x0, y: 28, width: mid - x0 - 1, height: 10, rx: 3, style: { fill: 'var(--axis)' } }, gauge);
    s('rect', { x: mid + 1, y: 28, width: x1 - mid - 1, height: 10, rx: 3, fill: 'url(#gauge-hot)' }, gauge);
    for (const r of [0.25, 0.5, 1, 2, 4]) {
      const x = gpos(r, x0, x1);
      s('line', { x1: x, x2: x, y1: 42, y2: 48, style: { stroke: 'var(--axis)' } }, gauge);
      const lab = r === 0.25 ? (tight ? '¼' : '¼ or less') : r === 0.5 ? '½' : r === 4 ? (tight ? '4+' : '4 or more') : String(r);
      s('text', { x, y: 62, 'text-anchor': r === 0.25 ? 'start' : r === 4 ? 'end' : 'middle', text: lab }, gauge);
    }
    s('text', { x: mid - 9, y: 18, 'text-anchor': 'end', text: 'Growth settles' }, gauge);
    s('text', { x: mid + 9, y: 18, 'text-anchor': 'start', text: 'Growth explodes' }, gauge);
    s('line', { x1: mid, x2: mid, y1: 6, y2: 44, style: { stroke: 'var(--horizon)', 'stroke-width': '1.5' } }, gauge);
    const needle = s('g', {}, gauge);
    s('rect', { x: -4, y: 21, width: 8, height: 24, rx: 2, style: { fill: 'var(--ink)', stroke: 'var(--deep)', 'stroke-width': '2' } }, needle);
    gaugeBox.replaceChildren(gauge);

    d = { side, cx, cy, R, W, H, pt, svg, ring, ringGlow, pulse, brake, brakeHead, gauge, needle, x0, x1 };
  }

  let ratio = 1;
  function render() {
    ratio = ratioOf(v);
    const { cx, cy, R } = d;
    const loopStrength = v.lambda * v.sK * v.theta;
    const lw = 2 + loopStrength * 12;
    d.ring.setAttribute('stroke-width', lw.toFixed(1));
    d.ringGlow.setAttribute('stroke-width', (lw + 12).toFixed(1));
    d.ringGlow.setAttribute('opacity', ratio >= 1 ? 0.3 : 0.1);
    const bw = 2 + (v.beta / 1.5) * 14;
    const gap = R + lw / 2 + 9; // from the centre to the tip of the brake
    if (d.side) {
      const tip = cx + gap;
      d.brake.setAttribute('d', `M${Math.min(d.W - 12, tip + 150)},${cy} L${tip + 12},${cy}`);
      d.brakeHead.setAttribute('d', `M${tip + 14},${cy - bw / 2 - 5} L${tip},${cy} L${tip + 14},${cy + bw / 2 + 5} Z`);
    } else {
      const tip = cy + gap;
      d.brake.setAttribute('d', `M${cx},${d.H - 46} L${cx},${tip + 12}`);
      d.brakeHead.setAttribute('d', `M${cx - bw / 2 - 5},${tip + 14} L${cx},${tip} L${cx + bw / 2 + 5},${tip + 14} Z`);
    }
    d.brake.setAttribute('stroke-width', bw.toFixed(1));
    d.needle.setAttribute('transform', `translate(${gpos(ratio, d.x0, d.x1).toFixed(1)},0)`);
    const shown = Number.isFinite(ratio) ? (ratio >= 10 ? fmt.n(ratio) : ratio.toFixed(2)) : '∞';
    num.textContent = shown;
    const explodes = ratio >= 1;
    word.textContent = explodes ? 'The loop wins' : 'The brake wins';
    word.style.color = explodes ? 'var(--horizon)' : 'var(--ash)';
    text.textContent = explodes
      ? 'Each gain in capability brings the next one sooner than ideas get harder. In the model, growth keeps accelerating and capability reaches infinity on a finite date.'
      : `Growth settles at a steady pace. The loop still amplifies it: progress runs about ${fmt.n(1 / (1 - ratio), 1)} times faster than growing budgets alone would deliver.`;
    const desc = `Feedback ratio ${shown}: ${explodes ? 'the loop wins and growth explodes' : 'the brake wins and growth settles'}.`;
    d.svg.setAttribute('aria-label', `Diagram of the feedback loop: better AI leads to more research being done, which leads to more new ideas, which leads to better AI. Ideas getting harder to find acts as a brake. ${desc}`);
    d.gauge.setAttribute('aria-label', `Gauge. ${desc}`);
    place();
  }

  /* ---- a pulse circling the loop, faster as the ratio rises ---- */
  let angle = -90, last = 0, visible = false, raf = 0;
  function place() { const [x, y] = d.pt(angle); d.pulse.setAttribute('cx', x.toFixed(1)); d.pulse.setAttribute('cy', y.toFixed(1)); }
  build();
  render();
  let lastW = Math.round(view.clientWidth);
  new ResizeObserver(() => { const w = Math.round(view.clientWidth); if (w && w !== lastW) { lastW = w; build(); render(); } }).observe(view);
  if (!reducedMotion()) {
    const tick = (now) => {
      raf = 0;
      if (!visible) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      angle = (angle + dt * 60 * clamp(ratio, 0.15, 4)) % 360;
      place();
      raf = requestAnimationFrame(tick);
    };
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }).observe(view);
  }
}
