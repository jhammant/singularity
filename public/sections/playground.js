// The playground: the paper's own examples, every dial with the paper's values pinned to it, the path
// to 2031, the headline readouts, and a narrator that says what each change did and why.
import { h } from '../lib/chart.js';
import { COL, dial, choice, frame, fmt, state, setState, onState, toParams, unevenOf, policyOf, shareUrl, ratioOf, DEFAULTS } from '../lib/ui.js';
import { aeciPlot, seriesOf } from '../lib/aeciplot.js';
import { PINS, EXAMPLES, describeDial, explainChange, describeExample, describeScenario, exampleResult, matchExample, pacedSummary, pacedText } from '../lib/explain.js';
import * as M from '../model.js';

const { C } = M;
// Our own starting points. They leave any pacing policy as it is.
const OWN = [
  { name: 'Sceptic', sub: 'Inputs explain it all; AI’s share stays put', set: { mode: 'constant', lambda: 1, sK: 0.9, c: 6, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2 } },
  { name: 'Accelerationist', sub: 'Crowded research, lots of room for AI to take over', set: { mode: 'rising', lambda: 0.25, sK: 0.5, c: 4, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2 } },
  { name: 'Weak links bite', sub: 'A tenth of research barely improves', set: { mode: 'rising', lambda: 0.75, sK: 0.75, c: 6, sigma: 1.1, theta: 0.25, slow: 10, gK: 5, gL: 2 } },
];
const POLICY_NAMES = { freeze: 'a freeze on inputs', cut: 'a cut, then shrinking inputs', wait: 'a waiting period', freezeWait: 'a freeze and a waiting period' };
const NARRATE_AFTER = 250; // ms without a change before the narrator speaks
const cap = (str) => str.charAt(0).toUpperCase() + str.slice(1);

export function init(section) {
  const fig = section.querySelector('#fig-play');
  const readouts = fig.querySelector('[data-readouts]');
  const pacedLine = fig.querySelector('[data-paced]');
  const now = fig.querySelector('[data-now]');
  // the chart gives up height to the narrator on shorter screens, so the readouts, the narrator and
  // the chart stay in view together while the dials scroll
  const chart = aeciPlot(fig, { label: 'Line chart of the AECI to 2031 under your chosen assumptions', tableCaption: 'AECI under your assumptions, every six months', height: (w) => (w < 520 ? Math.max(190, Math.min(250, innerHeight - 610)) : w < 800 ? 360 : Math.max(300, Math.min(460, innerHeight - (pacedLine.hidden ? 530 : 584)))) });
  const two = (x) => x.toFixed(2);
  const change = (key) => (x) => setState({ [key]: x });
  const explain = (key) => (x) => describeDial(key, x, state);

  /* ---------- controls ---------- */
  const mode = choice({ name: 'pg-mode', legend: 'Does AI’s share of research grow?', value: state.mode, options: [{ value: 'rising', label: 'Yes, it rises' }, { value: 'constant', label: 'No, it stays fixed' }] }, change('mode'));
  const modeNote = h('p', { class: 'dial-explain' });
  const d = {
    lambda: dial({ id: 'pg-lambda', sym: 'λ', label: 'Returns to research', min: 0.05, max: 1, step: 0.01, value: state.lambda, format: two, lo: 'crowded', hi: 'every extra hand counts', paper: PINS.lambda, explain: explain('lambda') }, change('lambda')),
    sK: dial({ id: 'pg-sk', sym: 'sK', label: 'Share of research run on compute today', min: 0.3, max: 0.95, step: 0.01, value: state.sK, format: two, lo: 'mostly people', hi: 'mostly machines', paper: PINS.sK, explain: explain('sK') }, change('sK')),
    c: dial({ id: 'pg-c', sym: 'c', label: 'AECI points per step of capability', min: 3, max: 10, step: 0.5, value: state.c, format: (x) => String(x), lo: 'big steps', hi: 'small steps', paper: PINS.c, explain: explain('c') }, change('c')),
    sigma: dial({ id: 'pg-sigma', sym: 'σ', label: 'How easily AI replaces researchers', min: 1.02, max: 1.5, step: 0.02, value: state.sigma, format: two, lo: 'barely', hi: 'easily', paper: PINS.sigma, explain: explain('sigma') }, change('sigma')),
    theta: dial({ id: 'pg-theta', sym: 'θ', label: 'How fast the hardest tasks improve', min: 0, max: 1, step: 0.05, value: state.theta, format: (x) => (x >= 0.995 ? '1.00, no weak links' : two(x)), lo: 'not at all', hi: 'as fast as the rest', paper: PINS.theta, explain: explain('theta') }, change('theta')),
    slow: dial({ id: 'pg-slow', label: 'Share of research that is hard', min: 1, max: 30, step: 1, value: state.slow, format: (x) => `${x}%`, paper: PINS.slow, explain: explain('slow') }, change('slow')),
    gK: dial({ id: 'pg-gk', label: 'Compute grows each year by', min: 1.5, max: 10, step: 0.5, value: state.gK, format: (x) => `${x}×`, lo: 'slower', hi: 'faster', paper: PINS.gK, explain: explain('gK') }, change('gK')),
    gL: dial({ id: 'pg-gl', label: 'Researchers grow each year by', min: 1, max: 4, step: 0.1, value: state.gL, format: (x) => `${x.toFixed(1)}×`, lo: 'no hiring', hi: 'quadrupling', paper: PINS.gL, explain: explain('gL') }, change('gL')),
  };
  const group = (title, ...kids) => h('div', { class: 'control-group' }, h('h4', { text: title }), ...kids);
  fig.querySelector('[data-controls]').append(
    group('The loop', h('div', {}, mode.el, modeNote), d.lambda.el, d.sK.el, d.c.el, d.sigma.el),
    group('Weak links', d.theta.el, d.slow.el),
    group('Budgets', d.gK.el, d.gL.el),
    h('p', { class: 'pins-key' }, h('span', { class: 'pin-swatch', 'aria-hidden': 'true' }), document.createTextNode('Pins mark values the paper itself uses. Select one to jump to it.')),
  );

  /* ---------- the narrator: what just changed, and why ---------- */
  const narrator = fig.querySelector('[data-narrator]');
  const narr = narrator.querySelector('[data-narr]');
  const undoBtn = narrator.querySelector('[data-undo]');
  const moreBtn = narrator.querySelector('[data-more]');
  const snapshot = () => ({ ...state });
  const same = (a, b) => Object.keys({ ...a, ...b }).every((k) => a[k] === b[k]);
  const history = []; // states to go back to, newest last
  let settled = snapshot(); // the state the narrator last spoke about
  let timer = 0;
  let own = false; // true while this module applies a change it narrates itself

  const line = (cls, text) => h('p', { class: cls, text });
  function effectsList(effects) {
    const moved = effects.filter((e) => e.changed);
    if (!moved.length) return line('narr-none', 'Nothing on the chart moves.');
    return h('ul', { class: 'narr-effects' }, moved.map((e) => h('li', {},
      h('span', { class: 'narr-k', text: e.label }),
      h('span', { class: 'narr-v' },
        h('span', { class: 'narr-from', text: e.before }),
        h('span', { 'aria-hidden': 'true', text: ' → ' }), h('span', { class: 'vh', text: ', now ' }),
        h('strong', { text: e.after }),
        e.note ? h('span', { class: 'narr-note', text: ` (${e.note})` }) : null))));
  }
  function say(...parts) {
    narr.replaceChildren(...parts.filter(Boolean));
    undoBtn.disabled = history.length === 0;
  }
  const sayChange = (res, headline = res.headline) => say(line('narr-headline', headline), line('narr-why', res.why), effectsList(res.effects));
  const sayExample = (story) => say(
    line('narr-headline', story.headline),
    line('narr-why', story.why),
    h('div', { class: 'narr-side' },
      h('dl', { class: 'ex-pair' }, h('div', {}, h('dt', { text: 'Paper' }), h('dd', { text: story.paper })), h('div', {}, h('dt', { text: 'Ours' }), h('dd', { text: story.ours }))),
      story.pacing ? h('p', { class: 'narr-link' }, h('a', { href: '#pacing', text: 'Try other policies in the pacing section' })) : null),
  );

  /** A change made here in one go (an example, a starting point, an undo): narrated at once. */
  function apply(patch, tell) {
    clearTimeout(timer);
    const before = snapshot();
    own = true;
    setState({ ...patch });
    own = false;
    const after = snapshot();
    if (!same(before, after)) history.push(before);
    settled = after;
    tell(before, after);
  }
  // dials here and in the pacing section: wait until the reader stops moving, then explain the step
  onState(() => {
    if (own) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const after = snapshot();
      const res = explainChange(settled, after);
      if (!res.changed.length) return;
      history.push(settled);
      settled = after;
      sayChange(res);
    }, NARRATE_AFTER);
  });
  undoBtn.addEventListener('click', () => {
    clearTimeout(timer);
    const back = history.pop();
    if (!back) return;
    own = true;
    setState({ ...back });
    own = false;
    settled = snapshot();
    say(line('narr-headline', 'Undone'), line('narr-why', `Back to: ${describeScenario(settled)}.`));
  });
  moreBtn.addEventListener('click', () => {
    const open = narrator.classList.toggle('is-open');
    moreBtn.setAttribute('aria-expanded', String(open));
    moreBtn.textContent = open ? 'Less' : 'More';
  });
  const start = matchExample(state);
  say(
    line('narr-headline', 'Move a dial or load an example'),
    line('narr-why', `This panel says what each change did to the path, and why. ${start ? `You are starting from ${start.example.id === 'worked' ? 'the paper’s worked example' : `an example from the paper (${start.example.ref})`}` : 'This link opened a saved scenario'}: ${describeScenario(state)}.`),
  );

  /* ---------- examples from the paper, and our own starting points ---------- */
  const exampleButtons = [];
  const gallery = fig.querySelector('[data-examples]');
  gallery.append(...EXAMPLES.map((ex) => h('article', { class: 'ex-card', role: 'listitem' },
    h('p', { class: 'ex-ref' }, h('span', { class: 'ex-kind', text: ex.kind }), document.createTextNode(ex.ref)),
    h('h4', { class: 'ex-title', text: ex.title }),
    h('p', { class: 'ex-blurb', text: ex.blurb }),
    ex.variants.map((variant) => {
      const res = exampleResult(variant);
      const btn = h('button', { type: 'button', class: 'ex-load', 'aria-pressed': 'false', 'aria-label': ex.variants.length > 1 ? `Load the example: ${ex.title}, ${variant.label}` : `Load the example: ${ex.title}`, 'data-example': variant.id, text: variant.label });
      btn.addEventListener('click', () => apply(variant.set, () => sayExample(describeExample(ex, variant))));
      exampleButtons.push({ btn, variant });
      return h('div', { class: 'ex-variant' }, btn,
        h('dl', { class: 'ex-pair' }, h('div', {}, h('dt', { text: 'Paper' }), h('dd', { text: cap(res.paper) })), h('div', {}, h('dt', { text: 'Ours' }), h('dd', { text: cap(res.ours) }))));
    }))));

  /* on a phone the cards sit in one swipeable row: keep the row only as tall as the cards in view,
     so a short card does not leave a blank gap the height of the tallest one */
  const fitGallery = frame(() => {
    if (gallery.scrollWidth <= gallery.clientWidth + 1) { gallery.style.height = ''; return; }
    const box = gallery.getBoundingClientRect();
    let tall = 0;
    for (const card of gallery.children) {
      const r = card.getBoundingClientRect();
      if (r.right > box.left + 8 && r.left < box.right - 8) tall = Math.max(tall, r.height);
    }
    const cs = getComputedStyle(gallery);
    if (tall) gallery.style.height = `${Math.ceil(tall + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom))}px`;
  });
  gallery.addEventListener('scroll', fitGallery, { passive: true });
  addEventListener('resize', fitGallery);
  document.fonts?.ready.then(fitGallery);
  fitGallery();

  const presetHost = fig.querySelector('[data-presets]');
  const presetButtons = OWN.map((p) => {
    const b = h('button', { type: 'button', 'aria-pressed': 'false' }, h('strong', { text: p.name }), document.createTextNode(p.sub));
    b.addEventListener('click', () => apply(p.set, (before, after) => sayChange(explainChange(before, after), `Our “${p.name}” starting point`)));
    presetHost.append(b);
    return b;
  });
  const reset = h('button', { type: 'button' }, h('strong', { text: 'Reset' }), document.createTextNode('Back to the start: the paper’s worked example, no pacing'));
  reset.addEventListener('click', () => apply(DEFAULTS, (before, after) => sayChange(explainChange(before, after), 'Reset to the paper’s worked example')));
  presetHost.append(reset);

  /* ---------- share link ---------- */
  const copied = fig.querySelector('[data-copied]');
  fig.querySelector('[data-copy]').addEventListener('click', async () => {
    const url = shareUrl();
    try { await navigator.clipboard.writeText(url); copied.textContent = 'Link copied.'; } catch { copied.textContent = url; }
    setTimeout(() => { if (copied.textContent === 'Link copied.') copied.textContent = ''; }, 2500);
  });
  // a shared link should open on its chart, not on the examples above it
  if (location.hash.includes('=')) requestAnimationFrame(() => fig.querySelector('.figure-body').scrollIntoView({ behavior: 'instant', block: 'start' }));

  /* ---------- draw ---------- */
  const cell = (label, value, sub) => h('div', { class: 'readout' }, h('div', { class: 'readout-label', text: label }), h('div', { class: 'readout-value', text: value }), sub ? h('div', { class: 'readout-sub', text: sub }) : null);
  const removePacing = h('button', { type: 'button', class: 'linklike', text: 'Remove pacing' });
  removePacing.addEventListener('click', () => setState({ policy: 'none' }));
  const draw = frame(() => {
    const st = state;
    // keep the controls in step with the state (examples, shared links)
    mode.set(st.mode);
    modeNote.textContent = describeDial('mode', st.mode, st);
    for (const k of Object.keys(d)) d[k].set(st[k]);
    const constant = st.mode === 'constant';
    d.c.disable(constant, 'Only matters when the share rises');
    d.sigma.disable(constant, 'Only matters when the share rises');
    d.theta.disable(constant, 'Weak links are modelled with a rising share');
    d.slow.disable(constant || st.theta >= 0.995, 'Set θ below 1 first');
    presetButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.entries(OWN[i].set).every(([k, val]) => st[k] === val))));
    const loaded = matchExample(st)?.variant.id;
    for (const { btn, variant } of exampleButtons) btn.setAttribute('aria-pressed', String(variant.id === loaded));

    const params = toParams(st);
    const uneven = unevenOf(st);
    const fit = M.fit(params);
    const sim = M.scenario(params, { uneven, tEnd: 2040 });
    const series = [seriesOf(sim, { label: 'Your scenario', color: COL.you, width: 2.75, halo: true })];
    const policy = policyOf(st);
    pacedLine.hidden = !policy;
    if (policy) {
      const paced = M.scenario(params, { uneven, policy, tEnd: 2040 });
      series.push(seriesOf(paced, { label: `With ${POLICY_NAMES[st.policy]} (set in the pacing section)`, color: COL.you, width: 2, dash: '6 5' }));
      pacedLine.replaceChildren(
        h('strong', { text: `With ${POLICY_NAMES[st.policy]}` }),
        document.createTextNode(` (the dashed line): ${pacedText({ paced: pacedSummary(sim, paced) })}. `),
        h('a', { href: '#pacing', text: 'Open the pacing section' }), document.createTextNode(' or '), removePacing, document.createTextNode('.'));
    }
    chart.set(series);

    const end = sim.aeciEnd2028;
    const endKnown = end != null && Number.isFinite(end) && end <= 400;
    const sKlong = constant ? st.sK : 1;
    const today = ratioOf({ lambda: st.lambda, sK: st.sK, theta: 1, beta: fit.beta });
    const later = ratioOf({ lambda: st.lambda, sK: sKlong, theta: uneven ? st.theta : 1, beta: fit.beta });
    const r = (x) => (Number.isFinite(x) ? (x >= 10 ? fmt.n(x) : x.toFixed(2)) : '∞');
    // the one-line summary that travels with the chart on a phone
    now.textContent = `${sim.t300 != null ? `Reaches 300 in ${fmt.month(sim.t300)}` : 'Does not reach 300 by 2040'}, ${sim.explosive ? (sim.tInfinity != null ? `then ∞ in ${fmt.month(sim.tInfinity)}` : 'and keeps accelerating') : sim.longRunPace == null ? 'never settling' : `${sim.t300 != null ? 'then settles' : 'settling'} at ${fmt.pace(sim.longRunPace)}× the 2025 pace`}`;
    readouts.replaceChildren(
      cell('The AECI reaches 300', sim.t300 != null ? fmt.month(sim.t300) : 'Not by 2040', sim.t300 == null ? 'the weak links or the brake hold it back' : sim.t300 < C.END_2028 ? 'before the end of 2028' : 'after the end of 2028'),
      sim.explosive
        ? cell('Then: a singularity', sim.tInfinity != null ? fmt.month(sim.tInfinity) : 'After 2040', 'where the maths runs to infinity, not a literal forecast')
        : cell('Then: a steady pace', sim.longRunPace == null ? 'Unbounded' : `${fmt.pace(sim.longRunPace)}× 2025`, `years of 2025 progress per year in the long run${Number.isFinite(sim.longRunPace) ? `: ${fmt.n(sim.longRunPace)} points a year` : ''}`),
      cell('At the end of 2028', end == null ? '–' : endKnown ? `AECI ${fmt.n(end)}` : 'Above 400', endKnown ? `tasks that take a person about ${fmt.horizon(end)}` : 'off the scale of this chart'),
      cell('Feedback ratio', constant || Math.abs(today - later) < 0.005 ? r(later) : `${r(today)}, then ${r(later)}`, `${constant ? '' : 'today, then in the long run. '}${later >= 1 ? 'Above 1: the loop wins' : 'Below 1: the brake wins'}${fit.beta <= 0 ? ' (the fit implies ideas get easier to find)' : ''}`),
    );
  });
  onState(draw);
  draw();
}
