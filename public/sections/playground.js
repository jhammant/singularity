// The playground: every dial, presets, the path to 2031 and the headline readouts.
import { h } from '../lib/chart.js';
import { COL, dial, choice, frame, fmt, state, setState, onState, toParams, unevenOf, policyOf, shareUrl, ratioOf, DEFAULTS } from '../lib/ui.js';
import { aeciPlot, seriesOf } from '../lib/aeciplot.js';
import * as M from '../model.js';

const { C } = M;
const PRESETS = [
  { name: 'The paper’s worked example', sub: 'AI’s share of research rises; λ = 0.5', set: { mode: 'rising', lambda: 0.5, sK: 0.75, c: 6, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2 } },
  { name: 'Sceptic', sub: 'Inputs explain it all; AI’s share stays put', set: { mode: 'constant', lambda: 1, sK: 0.9, c: 6, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2 } },
  { name: 'Accelerationist', sub: 'Crowded research, lots of room for AI to take over', set: { mode: 'rising', lambda: 0.25, sK: 0.5, c: 4, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2 } },
  { name: 'Weak links bite', sub: 'A tenth of research barely improves', set: { mode: 'rising', lambda: 0.75, sK: 0.75, c: 6, sigma: 1.1, theta: 0.25, slow: 10, gK: 5, gL: 2 } },
];
const POLICY_NAMES = { freeze: 'a freeze on inputs', cut: 'a cut, then shrinking inputs', wait: 'a waiting period', freezeWait: 'a freeze and a waiting period' };

export function init(section) {
  const fig = section.querySelector('#fig-play');
  const readouts = fig.querySelector('[data-readouts]');
  const now = fig.querySelector('[data-now]');
  const chart = aeciPlot(fig, { label: 'Line chart of the AECI to 2031 under your chosen assumptions', tableCaption: 'AECI under your assumptions, every six months', height: (w) => (w < 520 ? 250 : w < 800 ? 360 : 460) });
  const two = (x) => x.toFixed(2);
  const change = (key) => (x) => setState({ [key]: x });

  /* ---------- controls ---------- */
  const mode = choice({ name: 'pg-mode', legend: 'Does AI’s share of research grow?', value: state.mode, options: [{ value: 'rising', label: 'Yes, it rises' }, { value: 'constant', label: 'No, it stays fixed' }] }, change('mode'));
  const d = {
    lambda: dial({ id: 'pg-lambda', sym: 'λ', label: 'Returns to research', min: 0.05, max: 1, step: 0.01, value: state.lambda, format: two, lo: 'crowded', hi: 'every extra hand counts' }, change('lambda')),
    sK: dial({ id: 'pg-sk', sym: 'sK', label: 'Share of research run on compute today', min: 0.3, max: 0.95, step: 0.01, value: state.sK, format: two, lo: 'mostly people', hi: 'mostly machines' }, change('sK')),
    c: dial({ id: 'pg-c', sym: 'c', label: 'AECI points per step of capability', min: 3, max: 10, step: 0.5, value: state.c, format: (x) => String(x), lo: 'big steps', hi: 'small steps' }, change('c')),
    sigma: dial({ id: 'pg-sigma', sym: 'σ', label: 'How easily AI replaces researchers', min: 1.02, max: 1.5, step: 0.02, value: state.sigma, format: two, lo: 'barely', hi: 'easily' }, change('sigma')),
    theta: dial({ id: 'pg-theta', sym: 'θ', label: 'How fast the hardest tasks improve', min: 0, max: 1, step: 0.05, value: state.theta, format: (x) => (x >= 0.995 ? '1.00, no weak links' : two(x)), lo: 'not at all', hi: 'as fast as the rest' }, change('theta')),
    slow: dial({ id: 'pg-slow', label: 'Share of research that is hard', min: 1, max: 30, step: 1, value: state.slow, format: (x) => `${x}%` }, change('slow')),
    gK: dial({ id: 'pg-gk', label: 'Compute grows each year by', min: 1.5, max: 10, step: 0.5, value: state.gK, format: (x) => `${x}×`, lo: 'slower', hi: 'faster' }, change('gK')),
    gL: dial({ id: 'pg-gl', label: 'Researchers grow each year by', min: 1, max: 4, step: 0.1, value: state.gL, format: (x) => `${x.toFixed(1)}×`, lo: 'no hiring', hi: 'quadrupling' }, change('gL')),
  };
  const group = (title, ...kids) => h('div', { class: 'control-group' }, h('h4', { text: title }), ...kids);
  const weakNote = h('p', { class: 'dial-note' });
  fig.querySelector('[data-controls]').append(
    group('The loop', mode.el, d.lambda.el, d.sK.el, d.c.el, d.sigma.el),
    group('Weak links', d.theta.el, d.slow.el, weakNote),
    group('Budgets', d.gK.el, d.gL.el),
  );

  /* ---------- presets ---------- */
  const presetHost = fig.querySelector('[data-presets]');
  const presetButtons = PRESETS.map((p) => {
    const b = h('button', { type: 'button', 'aria-pressed': 'false' }, h('strong', { text: p.name }), document.createTextNode(p.sub));
    b.addEventListener('click', () => setState({ ...p.set }));
    presetHost.append(b);
    return b;
  });
  const reset = h('button', { type: 'button' }, h('strong', { text: 'Reset' }), document.createTextNode('Back to the starting point'));
  reset.addEventListener('click', () => setState({ ...DEFAULTS }));
  presetHost.append(reset);

  /* ---------- share link ---------- */
  const copied = fig.querySelector('[data-copied]');
  fig.querySelector('[data-copy]').addEventListener('click', async () => {
    const url = shareUrl();
    try { await navigator.clipboard.writeText(url); copied.textContent = 'Link copied.'; } catch { copied.textContent = url; }
    setTimeout(() => { if (copied.textContent === 'Link copied.') copied.textContent = ''; }, 2500);
  });

  /* ---------- draw ---------- */
  const cell = (label, value, sub) => h('div', { class: 'readout' }, h('div', { class: 'readout-label', text: label }), h('div', { class: 'readout-value', text: value }), sub ? h('div', { class: 'readout-sub', text: sub }) : null);
  const draw = frame(() => {
    const st = state;
    // keep the controls in step with the state (presets, shared links)
    mode.set(st.mode);
    for (const k of Object.keys(d)) d[k].set(st[k]);
    const constant = st.mode === 'constant';
    d.c.disable(constant, 'Only matters when the share rises');
    d.sigma.disable(constant, 'Only matters when the share rises');
    d.theta.disable(constant, 'Weak links are modelled with a rising share');
    d.slow.disable(constant || st.theta >= 0.995, 'Set θ below 1 first');
    weakNote.textContent = constant ? 'Weak links are modelled only when AI’s share of research rises.' : st.theta >= 0.995 ? 'At θ = 1 every task improves at the same rate. Lower it to add weak links.' : `${st.slow}% of research improves at ${Math.round(st.theta * 100)}% of the average rate.`;
    presetButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.entries(PRESETS[i].set).every(([k, val]) => st[k] === val))));

    const params = toParams(st);
    const uneven = unevenOf(st);
    const fit = M.fit(params);
    const sim = M.simulate(fit, { uneven, tEnd: 2040 });
    const series = [seriesOf(sim, { label: 'Your scenario', color: COL.you, width: 2.75, halo: true })];
    const policy = policyOf(st);
    if (policy) {
      const paced = M.scenario(params, { uneven, policy, tEnd: 2040 });
      series.push(seriesOf(paced, { label: `With ${POLICY_NAMES[st.policy]} (set in the pacing section)`, color: COL.you, width: 2, dash: '6 5' }));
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
        : cell('Then: a steady pace', sim.longRunPace == null ? 'Unbounded' : `${fmt.pace(sim.longRunPace)}× 2025`, 'years of 2025 progress per year, in the long run'),
      cell('At the end of 2028', end == null ? '–' : endKnown ? `AECI ${fmt.n(end)}` : 'Above 400', endKnown ? `tasks that take a person about ${fmt.horizon(end)}` : 'off the scale of this chart'),
      cell('Feedback ratio', constant || Math.abs(today - later) < 0.005 ? r(later) : `${r(today)}, then ${r(later)}`, `${constant ? '' : 'today, then in the long run. '}${later >= 1 ? 'Above 1: the loop wins' : 'Below 1: the brake wins'}${fit.beta <= 0 ? ' (the fit implies ideas get easier to find)' : ''}`),
    );
  });
  onState(draw);
  draw();
}
