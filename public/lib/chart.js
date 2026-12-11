// A small hand-written SVG chart kit. No dependencies.
const NS = 'http://www.w3.org/2000/svg';

/** Create an HTML element. Text children are added with textContent semantics. */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid);
  return el;
}

/** Create an SVG element. `style` may be an object of CSS properties (so CSS variables work). */
export function s(tag, attrs = {}, parent) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v);
  }
  if (parent) parent.append(el);
  return el;
}

export function scale(d0, d1, r0, r1) {
  const f = (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
  f.inv = (px) => d0 + ((px - r0) / (r1 - r0)) * (d1 - d0);
  f.domain = [d0, d1];
  f.range = [r0, r1];
  return f;
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function pathD(pts) {
  let d = '';
  let pen = false;
  for (const p of pts) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** Linear interpolation of ys at x over ascending xs. Returns null outside the range. */
export function valueAt(xs, ys, x) {
  const n = xs.length;
  if (!n || x < xs[0] - 1e-9 || x > xs[n - 1] + 1e-9) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
  if (ys[lo] == null || ys[hi] == null) return ys[lo] ?? ys[hi] ?? null;
  if (hi === lo) return ys[lo];
  return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo]);
}

let uid = 0;

/**
 * A responsive plot. opts:
 *   x, y: [min, max] domains          height: number | (width) => number
 *   margin: {t, r, b, l}              xTicks, yTicks: (plot) => [{v, label}]
 *   yTitle, xTitle: axis titles       label: accessible name
 *   draw(plot): paints the marks      hover: {snap(x, y) => {x, y?, title, rows} | null, keyStep}
 */
export class Plot {
  constructor(host, opts) {
    this.host = host;
    this.o = opts;
    this.id = `p${++uid}`;
    host.classList.add('plot');
    this.svg = s('svg', { role: 'img', 'aria-label': opts.label || 'Chart', class: 'plot-svg' }, host);
    this.tip = h('div', { class: 'tip', role: 'status', 'aria-live': 'off', hidden: true });
    host.append(this.tip);
    this.cursor = null;
    if (opts.hover) this.bindHover();
    this.w = 0;
    this.ro = new ResizeObserver(() => {
      const w = Math.round(host.clientWidth);
      if (w && w !== this.w) this.render();
    });
    this.ro.observe(host);
    this.render();
  }

  set(patch) {
    Object.assign(this.o, patch);
    this.render();
  }

  render() {
    const o = this.o;
    const W = Math.max(240, Math.round(this.host.clientWidth) || 600);
    const H = typeof o.height === 'function' ? o.height(W) : o.height || 380;
    const m = { t: 16, r: 16, b: 30, l: 40, ...(typeof o.margin === 'function' ? o.margin(W) : o.margin) };
    this.w = W; this.hgt = H; this.m = m;
    this.x = scale(o.x[0], o.x[1], m.l, W - m.r);
    this.y = scale(o.y[0], o.y[1], H - m.b, m.t);
    const svg = this.svg;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    const defs = s('defs', {}, svg);
    const clip = s('clipPath', { id: `${this.id}-clip` }, defs);
    s('rect', { x: m.l, y: m.t, width: Math.max(0, W - m.l - m.r), height: Math.max(0, H - m.t - m.b) }, clip);
    this.defs = defs;
    this.gAxes = s('g', { class: 'axes' }, svg);
    this.g = s('g', { 'clip-path': `url(#${this.id}-clip)` }, svg);
    this.gTop = s('g', {}, svg);
    this.gCursor = s('g', { class: 'cursor' }, svg);
    this.axes();
    if (o.draw) o.draw(this);
    if (this.cursor) this.showCursor(this.cursor.x, this.cursor.y);
  }

  axes() {
    const { o, m, w: W, hgt: H, gAxes: g } = this;
    const yt = o.yTicks ? o.yTicks(this) : [];
    for (const t of yt) {
      const y = this.y(t.v);
      if (!t.noGrid) s('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'grid' }, g);
      s('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'tick', text: t.label ?? t.v }, g);
    }
    const xt = o.xTicks ? o.xTicks(this) : [];
    for (const t of xt) {
      const x = this.x(t.v);
      s('line', { x1: x, x2: x, y1: H - m.b, y2: H - m.b + 5, class: 'axis' }, g);
      s('text', { x: t.between ? this.x(t.v + t.between / 2) : x, y: H - m.b + 19, 'text-anchor': t.anchor || 'middle', class: 'tick', text: t.label ?? t.v }, g);
    }
    s('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'axis' }, g);
    if (o.yTitle) s('text', { x: 0, y: 11, class: 'axis-title', text: o.yTitle }, g);
    if (o.xTitle) s('text', { x: W - m.r, y: H - 2, 'text-anchor': 'end', class: 'axis-title', text: o.xTitle }, g);
  }

  /** pts: [[xData, yData], ...]. Options: color, width, dash, halo, opacity, top (draw unclipped). */
  line(pts, { color = 'var(--ink)', width = 2, dash, halo = false, opacity = 1, top = false, cls } = {}) {
    const d = pathD(pts.map((p) => (p && p[1] != null ? [this.x(p[0]), this.y(p[1])] : null)));
    const parent = top ? this.gTop : this.g;
    if (halo) s('path', { d, fill: 'none', 'stroke-width': width + 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.16 * opacity, style: { stroke: color } }, parent);
    return s('path', { d, fill: 'none', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': dash, opacity, class: cls, style: { stroke: color } }, parent);
  }

  area(upper, lower, { color = 'var(--ink)', opacity = 0.12 } = {}) {
    const up = upper.map((p) => [this.x(p[0]), this.y(p[1])]);
    const lo = lower.map((p) => [this.x(p[0]), this.y(p[1])]).reverse();
    return s('path', { d: `${pathD(up)}L${pathD(lo).slice(1)}Z`, opacity, style: { fill: color } }, this.g);
  }

  dot(xv, yv, { r = 4, color = 'var(--dot)', hollow = false, ring = true, top = true, cls } = {}) {
    return s('circle', {
      cx: this.x(xv), cy: this.y(yv), r, class: cls,
      'stroke-width': hollow ? 1.5 : ring ? 2 : 0,
      style: { fill: hollow ? 'var(--deep)' : color, stroke: hollow ? color : 'var(--deep)' },
    }, top ? this.gTop : this.g);
  }

  hline(v, { color = 'var(--axis)', dash, width = 1, opacity = 1, cls } = {}) {
    const y = this.y(v);
    return s('line', { x1: this.m.l, x2: this.w - this.m.r, y1: y, y2: y, 'stroke-width': width, 'stroke-dasharray': dash, opacity, class: cls, style: { stroke: color } }, this.g);
  }

  vline(v, { color = 'var(--axis)', dash, width = 1, opacity = 1 } = {}) {
    const x = this.x(v);
    return s('line', { x1: x, x2: x, y1: this.m.t, y2: this.hgt - this.m.b, 'stroke-width': width, 'stroke-dasharray': dash, opacity, style: { stroke: color } }, this.g);
  }

  /** Text at data coordinates. opts: anchor, dx, dy, cls, px (treat x, y as pixels). */
  text(xv, yv, str, { anchor = 'start', dx = 0, dy = 0, cls = 'note', px = false, halo = true } = {}) {
    const x = (px ? xv : this.x(xv)) + dx;
    const y = (px ? yv : this.y(yv)) + dy;
    return s('text', { x, y, 'text-anchor': anchor, class: `${cls}${halo ? ' halo' : ''}`, text: str }, this.gTop);
  }

  /** The glowing horizon line at a y value (AECI 300 on most charts). */
  horizon(v = 300, label = 'AECI 300') {
    const { m, w: W } = this;
    const y = this.y(v);
    const id = `${this.id}-hz`;
    const grad = s('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 }, this.defs);
    s('stop', { offset: 0, 'stop-color': 'var(--glow)', 'stop-opacity': 0.2 }, grad);
    s('stop', { offset: 1, 'stop-color': 'var(--glow)', 'stop-opacity': 0 }, grad);
    const below = Math.min(44, this.hgt - m.b - y);
    if (below > 4) s('rect', { x: m.l, y, width: W - m.l - m.r, height: below, fill: `url(#${id})` }, this.g);
    s('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'horizon-glow' }, this.g);
    s('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'horizon-line' }, this.g);
    if (label) s('text', { x: m.l + 6, y: y - 7, class: 'note horizon-label halo', text: label }, this.gTop);
  }

  bindHover() {
    const svg = this.svg;
    svg.setAttribute('tabindex', '0');
    const at = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * this.w;
      const py = ((ev.clientY - r.top) / r.height) * this.hgt;
      this.showCursor(this.x.inv(clamp(px, this.m.l, this.w - this.m.r)), this.y.inv(clamp(py, this.m.t, this.hgt - this.m.b)));
    };
    svg.addEventListener('pointermove', at);
    svg.addEventListener('pointerdown', at);
    svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') this.hideCursor(); });
    svg.addEventListener('blur', () => this.hideCursor());
    svg.addEventListener('keydown', (ev) => {
      const step = this.o.hover.keyStep;
      if (ev.key === 'Escape') { this.hideCursor(); return; }
      if (this.o.hover.keys) {
        const next = this.o.hover.keys(ev.key, this.cursor);
        if (next) { ev.preventDefault(); this.showCursor(next.x, next.y); }
        return;
      }
      if (!step || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
      ev.preventDefault();
      const [x0, x1] = this.o.x;
      const cur = this.cursor ? this.cursor.x : (x0 + x1) / 2;
      const nx = ev.key === 'Home' ? x0 : ev.key === 'End' ? x1 : cur + (ev.key === 'ArrowRight' ? step : -step);
      this.showCursor(clamp(nx, x0, x1), this.cursor ? this.cursor.y : (this.o.y[0] + this.o.y[1]) / 2);
    });
  }

  showCursor(xv, yv) {
    const hov = this.o.hover;
    if (!hov) return;
    const hit = hov.snap(xv, yv, this);
    this.gCursor.replaceChildren();
    if (!hit) { this.tip.hidden = true; this.cursor = null; return; }
    this.cursor = { x: hit.x, y: hit.y ?? yv };
    const cx = this.x(hit.x);
    if (hit.y == null) {
      s('line', { x1: cx, x2: cx, y1: this.m.t, y2: this.hgt - this.m.b, class: 'crosshair' }, this.gCursor);
      for (const mk of hit.marks || []) s('circle', { cx, cy: this.y(mk.y), r: 4.5, 'stroke-width': 2, style: { fill: mk.color, stroke: 'var(--deep)' } }, this.gCursor);
    } else {
      s('circle', { cx, cy: this.y(hit.y), r: hit.r || 8, class: 'hit-ring' }, this.gCursor);
    }
    const tip = this.tip;
    tip.replaceChildren();
    if (hit.title) tip.append(h('div', { class: 'tip-title', text: hit.title }));
    for (const row of hit.rows || []) {
      const key = h('span', { class: `key${row.dash ? ' key-dash' : ''}${row.dot ? ' key-dot' : ''}` });
      if (row.color) key.style.setProperty('--k', row.color); else key.hidden = true;
      tip.append(h('div', { class: 'tip-row' }, key, h('strong', { text: row.value }), h('span', { class: 'tip-label', text: row.label })));
    }
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const sx = this.host.clientWidth / this.w;
    let left = cx * sx + 14;
    if (left + tw > this.host.clientWidth - 4) left = cx * sx - tw - 14;
    left = clamp(left, 4, Math.max(4, this.host.clientWidth - tw - 4));
    const anchorY = hit.y == null ? this.m.t + 8 : this.y(hit.y) - th - 12;
    tip.style.left = `${left}px`;
    tip.style.top = `${clamp(anchorY, 0, Math.max(0, this.hgt - th))}px`;
  }

  hideCursor() {
    this.cursor = null;
    this.gCursor.replaceChildren();
    this.tip.hidden = true;
  }
}

/** Year ticks for a decimal-year axis, labelled between tick marks. */
export function yearTicks(plot, { every } = {}) {
  const [t0, t1] = plot.o.x;
  const span = plot.w - plot.m.l - plot.m.r;
  const perYear = span / (t1 - t0);
  const step = every || (perYear < 34 ? 2 : 1);
  const out = [];
  for (let y = Math.ceil(t0 - 1e-9); y <= t1 + 1e-9; y++) {
    const show = (y - Math.ceil(t0)) % step === 0;
    out.push({ v: y, label: show ? (perYear < 46 && step === 1 ? `’${String(y).slice(2)}` : String(y)) : '' });
  }
  return out;
}

export function numTicks(from, to, step, fmt = (v) => String(v)) {
  const out = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push({ v: +v.toFixed(6), label: fmt(+v.toFixed(6)) });
  return out;
}

/** An HTML legend. items: [{label, color, dash, dot, hollow, value, band}] */
export function legend(host, items) {
  host.classList.add('legend');
  host.replaceChildren(...items.map((it) => {
    const key = h('span', { class: `key${it.dash ? ' key-dash' : ''}${it.dot ? ' key-dot' : ''}${it.hollow ? ' key-hollow' : ''}${it.band ? ' key-band' : ''}${it.dotted ? ' key-dotted' : ''}${it.swatch ? ' key-swatch' : ''}${it.faint ? ' key-faint' : ''}` });
    key.style.setProperty('--k', it.color || 'var(--ink)');
    return h('span', { class: 'legend-item' }, key, h('span', { text: it.label }), it.value ? h('strong', { text: it.value }) : null);
  }));
}

/** A "show the numbers" table under a chart. cols: [string], rows: [[cell, ...]] */
export function dataTable(host, { caption, cols, rows, open = false }) {
  const table = h('table', {},
    h('caption', { text: caption }),
    h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col', text: c })))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => (i === 0 ? h('th', { scope: 'row', text: c }) : h('td', { text: c })))))),
  );
  const wasOpen = host.querySelector('details')?.open ?? open;
  host.classList.add('tableview');
  host.replaceChildren(h('details', wasOpen ? { open: true } : {}, h('summary', { text: 'Show the numbers as a table' }), h('div', { class: 'table-scroll' }, table)));
}
