// Page shell: the maths switch, glossary, contents menu, and lazy start-up of each section.
import { h } from './lib/chart.js';
import { state, setState, decodeState, enableHash } from './lib/ui.js';
import { GLOSSARY } from './lib/glossary.js';

/* ---------- restore a shared scenario from the address bar ---------- */
const shared = decodeState(location.hash);
if (shared) setState(shared, { silent: true });

/* ---------- "Show the maths" ---------- */
const mathsSwitch = document.getElementById('maths-switch');
function setMaths(on) {
  mathsSwitch.setAttribute('aria-checked', String(on));
  document.documentElement.classList.toggle('maths-on', on);
  for (const el of document.querySelectorAll('[data-maths]')) el.hidden = !on;
  try { localStorage.setItem('maths', on ? '1' : '0'); } catch { /* private mode */ }
}
let mathsPref = false;
try { mathsPref = localStorage.getItem('maths') === '1'; } catch { /* private mode */ }
setMaths(mathsPref);
mathsSwitch.addEventListener('click', () => {
  const on = mathsSwitch.getAttribute('aria-checked') !== 'true';
  // keep the reader's place: panels opening above would push the page down
  const anchor = [...document.querySelectorAll('.sec')].find((s) => s.getBoundingClientRect().bottom > 80);
  const before = anchor?.getBoundingClientRect().top;
  setMaths(on);
  if (anchor) scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: 'instant' });
});

/* ---------- glossary ---------- */
/** Text with "s_K" typeset as s with a subscript K. */
function typeset(str) {
  return str.split('s_K').flatMap((part, i) => (i ? [document.createTextNode('s'), h('sub', { text: 'K' }), document.createTextNode(part)] : [document.createTextNode(part)]));
}
const pop = document.getElementById('gloss-pop');
let openTerm = null;
function showTerm(btn) {
  const g = GLOSSARY[btn.dataset.term];
  if (!g) return;
  openTerm?.setAttribute('aria-expanded', 'false');
  openTerm = btn;
  pop.replaceChildren(h('strong', {}, typeset(g.term)), ...typeset(g.def));
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-describedby', 'gloss-pop');
  const r = btn.getBoundingClientRect();
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), document.documentElement.clientWidth - pw - 8);
  const above = r.top > ph + 70;
  pop.style.left = `${left + scrollX}px`;
  pop.style.top = `${(above ? r.top - ph - 8 : r.bottom + 8) + scrollY}px`;
}
function hideTerm() {
  if (!openTerm) return;
  openTerm.setAttribute('aria-expanded', 'false');
  openTerm.removeAttribute('aria-describedby');
  openTerm = null;
  pop.hidden = true;
}
for (const btn of document.querySelectorAll('.term')) {
  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', (ev) => { ev.stopPropagation(); if (openTerm === btn) hideTerm(); else showTerm(btn); });
  btn.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); btn.click(); } });
  btn.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') showTerm(btn); });
  btn.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && document.activeElement !== btn) hideTerm(); });
  btn.addEventListener('blur', hideTerm);
}
document.addEventListener('click', hideTerm);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { hideTerm(); const toc = document.getElementById('toc'); if (toc.open) { toc.open = false; toc.querySelector('summary').focus(); } } });
addEventListener('resize', hideTerm);

const glossaryList = document.getElementById('glossary');
glossaryList.append(...Object.values(GLOSSARY).map((g) => h('div', {}, h('dt', {}, typeset(g.term)), h('dd', {}, typeset(g.def)))));

/* ---------- contents menu ---------- */
const toc = document.getElementById('toc');
toc.addEventListener('click', (ev) => { if (ev.target.closest('a')) toc.open = false; });
document.addEventListener('click', (ev) => { if (toc.open && !toc.contains(ev.target)) toc.open = false; });
const tocLinks = new Map([...toc.querySelectorAll('a')].map((a) => [a.getAttribute('href').slice(1), a]));
const spy = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    for (const a of tocLinks.values()) a.removeAttribute('aria-current');
    tocLinks.get(e.target.id)?.setAttribute('aria-current', 'true');
  }
}, { rootMargin: '-45% 0px -50% 0px' });
for (const id of tocLinks.keys()) { const el = document.getElementById(id); if (el) spy.observe(el); }

/* ---------- start each section's charts when it nears the viewport ---------- */
const SECTIONS = {
  hero: () => import('./sections/hero.js'),
  aeci: () => import('./sections/aeci.js'),
  engine: () => import('./sections/engine.js'),
  takeoff: () => import('./sections/takeoff.js'),
  evidence: () => import('./sections/evidence.js'),
  automation: () => import('./sections/automation.js'),
  'weak-links': () => import('./sections/weaklinks.js'),
  playground: () => import('./sections/playground.js'),
  futures: () => import('./sections/futures.js'),
  pacing: () => import('./sections/pacing.js'),
};
const started = new Set();
function start(id) {
  if (started.has(id) || !SECTIONS[id]) return;
  started.add(id);
  const el = document.getElementById(id);
  SECTIONS[id]().then((mod) => mod.init(el)).catch((err) => {
    console.error(`Section "${id}" failed to start`, err);
    for (const fig of el.querySelectorAll('.figure')) fig.append(h('p', { class: 'figure-note', text: 'This chart could not be drawn. Reloading the page may help.' }));
  });
}
const lazy = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { lazy.unobserve(e.target); start(e.target.id); }
}, { rootMargin: '700px 0px' });
for (const id of Object.keys(SECTIONS)) { const el = document.getElementById(id); if (el) lazy.observe(el); }

// A shared link opens at the playground.
if (shared) {
  start('playground');
  requestAnimationFrame(() => document.getElementById('playground').scrollIntoView({ behavior: 'instant', block: 'start' }));
}
enableHash();
export { state };
