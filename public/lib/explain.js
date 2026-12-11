// Plain-English explanations: what a dial's value means, what a change does and why, and the paper's
// own examples. Pure: no DOM, and nothing imported but the engine, so it runs under node:test.
import * as M from '../model.js';

const { C } = M;

/** The page's starting scenario (a copy of DEFAULTS in ui.js, plus the policy start date). */
const BASE = { mode: 'rising', lambda: 0.5, sK: 0.75, c: 6, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2, policy: 'none', wait: 3, cut: 0, start: C.POLICY_START };
export const KEYS = Object.keys(BASE);
const PACING_KEYS = ['policy', 'wait', 'cut', 'start'];

/* ---------- small formatters ---------- */

const num = (v, d = 0) => v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const two = (v) => v.toFixed(2);
const trim = (v, d = 2) => String(Number(v.toFixed(d)));
const pct = (v) => `${Math.round(v * 100)}%`;
const month = (t) => M.formatMonth(t);
const times = (x) => (x >= 10 ? num(x) : num(x, 1));
const cap = (str) => str.charAt(0).toUpperCase() + str.slice(1);
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen'];

/** "July 2027" for a decimal year (nudged, so a date on a month boundary reads as the month it starts). */
function monthLong(t) {
  const d = M.tToDate(t + 0.01);
  return `${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** A span of months in words: "0.7 months", "1 month", "26.6 months", "4.8 years". */
export function monthsText(m) {
  const a = Math.abs(m);
  if (a >= 36) return `${num(a / 12, 1)} years`;
  const shown = Number(a.toFixed(1));
  return `${num(shown, Number.isInteger(shown) ? 0 : 1)} month${shown === 1 ? '' : 's'}`;
}
const waitText = (m) => (Math.abs(m - 0.5) < 1e-9 ? '2 weeks' : `${trim(m, 1)} month${m === 1 ? '' : 's'}`);
function halvingText(declinePct) {
  const years = M.halvingTime(declinePct);
  return years < 2 ? `${num(years * 12)} months` : `${num(years, years < 10 ? 1 : 0)} years`;
}

/* ---------- from a page state to the engine ---------- */

const full = (st) => ({ ...BASE, ...(st || {}) });
const near = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b);
const startOf = (st) => (Number.isFinite(st.start) ? st.start : C.POLICY_START);
const usesWait = (st) => st.policy === 'wait' || st.policy === 'freezeWait';
const isUneven = (st) => st.mode === 'rising' && st.theta < 0.995;

function paramsOf(st) {
  const p = { mode: st.mode, lambda: st.lambda, c: st.c, sigma: st.sigma, gK: Math.log(st.gK), gL: Math.log(st.gL) };
  if (st.mode === 'constant') p.sK = st.sK; else p.sK0 = st.sK;
  return p;
}
function unevenOf(st) {
  return isUneven(st) ? { slowShare: st.slow / 100, thetaSlow: st.theta, sigmaTau: 0.5 } : null;
}
function policyOf(st) {
  const start = startOf(st);
  if (st.policy === 'freeze') return { type: 'freeze', start };
  if (st.policy === 'cut') return { type: 'cut', declinePct: st.cut, start };
  if (st.policy === 'wait') return { type: 'wait', waitMonths: st.wait, start };
  if (st.policy === 'freezeWait') return { type: 'freezeWait', waitMonths: st.wait, start };
  return null;
}
const ratio = (top, beta) => (beta > 0 ? top / beta : Infinity);

/**
 * The headline numbers of a page state, from the engine: the fitted beta, the date of 300, the date of
 * infinity or the long-run pace, the AECI at the end of 2028, the feedback ratio today and in the long
 * run, and the same for the paced path if a policy is set (`paced`, otherwise null).
 */
export function outcomeOf(state) {
  const st = full(state);
  const params = paramsOf(st);
  const uneven = unevenOf(st);
  const fit = M.fit(params);
  const sim = M.scenario(params, { uneven, tEnd: 2040 });
  const pick = (run) => ({ t300: run.t300 ?? null, tInfinity: run.tInfinity ?? null, explosive: !!run.explosive, longRunPace: run.longRunPace ?? null, end2028: run.aeciEnd2028 ?? null, levelsOff: run.levelsOff ?? null });
  const out = {
    ...pick(sim),
    beta: fit.beta,
    ratioToday: ratio(st.lambda * st.sK, fit.beta),
    ratioLater: ratio(st.lambda * (st.mode === 'constant' ? st.sK : 1) * (uneven ? st.theta : 1), fit.beta),
    paced: null,
  };
  const policy = policyOf(st);
  if (policy) out.paced = pacedSummary(sim, M.scenario(params, { uneven, policy, tEnd: 2040 }));
  return out;
}

/** The paced run beside the unpaced one: its date of 300, the delay in months, and where it levels off. */
export function pacedSummary(base, paced) {
  return {
    t300: paced.t300 ?? null, tInfinity: paced.tInfinity ?? null, explosive: !!paced.explosive, longRunPace: paced.longRunPace ?? null,
    end2028: paced.aeciEnd2028 ?? null, levelsOff: paced.levelsOff ?? null,
    delayMonths: base.t300 == null ? null : paced.t300 == null ? Infinity : (paced.t300 - base.t300) * 12,
  };
}

/* ---------- the values the paper itself uses, as pins for the dials ---------- */

/** Per state key: [{ value, label, short }]. `label` finishes the sentence "Set λ to 0.5, …". */
export const PINS = {
  lambda: [
    { value: 0.1, label: 'the bottom of the paper’s range' },
    { value: 0.25, label: 'a value in the paper’s tables (D1 to D3)' },
    { value: 0.5, label: 'the paper’s worked example (Figures 14 and 15)' },
    { value: 1, label: 'the top of the paper’s range' },
  ],
  sK: [
    { value: 0.5, label: 'the paper’s low case' },
    { value: 0.75, label: 'the paper’s baseline, the top of a range estimated from OpenAI’s 2024 budget' },
    { value: 0.9, label: 'the paper’s high case' },
  ],
  c: [
    { value: 4, label: 'the paper’s low value' },
    { value: 6, label: 'the paper’s middle value, used in its worked example' },
    { value: 8, label: 'the paper’s high value' },
  ],
  sigma: [{ value: 1.1, label: 'the paper’s baseline in every section' }],
  theta: [
    { value: 0.5, label: 'the slow tasks in the paper’s Figure 11' },
    { value: 1, label: 'the setting in the paper’s main cases (Sections 3, 4 and 6)' },
  ],
  slow: [
    { value: 2, short: '2%', label: 'the smaller share in the paper’s Figure 11: with θ at 0.5, an AECI of 335 at the end of 2028' },
    { value: 10, short: '10%', label: 'the larger share in the paper’s Figure 11: with θ at 0.5, an AECI of 290 at the end of 2028' },
  ],
  gK: [{ value: 5, short: '5×', label: 'Epoch AI’s estimate for frontier training compute since 2020, which the paper adopts' }],
  gL: [{ value: 2, short: '2×', label: 'a round number in the paper: headcounts at the frontier labs grew 1.8× to 2.8× a year' }],
  wait: [
    { value: 0.5, short: '2 wk', label: 'about the 14-day trial Anthropic has announced' },
    { value: 1, label: 'a 1-month wait in the paper’s Figure 15: 300 arrives 5 months later' },
    { value: 2, label: 'a 2-month wait in the paper’s Figure 15: 300 arrives 8 months later' },
    { value: 3, label: 'a 3-month wait in the paper’s Figure 15: 300 arrives 11 months later' },
    { value: 6, label: 'a 6-month wait in the paper’s Figure 15: 300 arrives 17 months later' },
    { value: 12, label: 'a 1-year wait in the paper’s Figure 15: 300 arrives 27 months later' },
  ],
  cut: [
    { value: 0, label: 'the paper’s “cut and freeze” (Figure 14): 300 in May 2029' },
    { value: 40, label: 'the paper’s Figure 14: 300 in August 2030' },
    { value: 46, label: 'the paper’s threshold that stops the explosion in its worked example' },
    { value: 75, label: 'the paper’s Figure 14: the AECI levels off at 246' },
  ],
  start: [{ value: C.POLICY_START, short: '2027', label: 'the date every policy starts in the paper' }],
};

/* ---------- one sentence on what a dial's value means ---------- */

const POLICY_NAMES = { none: 'no pacing', freeze: 'a freeze on inputs', cut: 'a cut, then shrinking inputs', wait: 'a waiting period', freezeWait: 'a freeze and a waiting period' };
const startText = (st) => (near(startOf(st), C.POLICY_START) ? '1 January 2027' : monthLong(startOf(st)));

/**
 * One short, concrete sentence (sometimes two) on what `value` means for the dial `key`. `st` is the
 * rest of the page state; any part of it may be missing. Keys: every page state key, plus `beta` (the
 * engine section's brake) and `b` (the take-off toy's net feedback).
 */
export function describeDial(key, value, state) {
  const st = { ...full(state), [key]: value };
  const v = value;
  const knowsMode = key === 'mode' || (state != null && state.mode != null);
  const constant = st.mode === 'constant';
  switch (key) {
    case 'mode':
      return constant
        ? `AI’s share of research stays at ${two(st.sK)} for good, as in Section 3 of the paper.`
        : `AI’s share of research climbs from ${two(st.sK)} today towards 1 as AI improves, as in Section 4 of the paper.`;
    case 'lambda': {
      const base = v >= 0.995
        ? 'Doubling compute and researchers doubles the pace of progress: no crowding at all.'
        : `Doubling compute and researchers makes progress ${two(2 ** v)} times as fast.`;
      if (!constant) return base;
      const tip = C.ACCEL / M.inputGrowth(st.sK, Math.log(st.gK), Math.log(st.gL));
      if (!(tip > 0.05 && tip < 1)) return base;
      const explodes = M.fit(paramsOf(st)).bTilde > 0;
      return `${base} With a fixed share of ${trim(st.sK)} the tipping point is λ ≈ ${two(tip)}: ${explodes ? 'below it the loop wins' : 'above it the brake wins'}.`;
    }
    case 'sK': {
      const share = Math.round(v * 100);
      return `Compute does ${share}% of research today and people ${100 - share}%: a 1% better AI lifts research output by ${trim(v)}%.${!knowsMode ? '' : constant ? ' The share stays there.' : ' The share then climbs towards 1.'}`;
    }
    case 'c':
      return `At the 2025 pace, capability (in the model’s units) grows about ${times(Math.exp(C.PACE_2025 / v))} times a year.${constant ? ' With a fixed share this only matters for waiting periods.' : ''}`;
    case 'sigma': {
      if (constant) return 'With a fixed share σ plays no part: the share never moves.';
      const odds = (st.sK / (1 - st.sK)) * 10 ** (1 - 1 / v);
      const line = `When AI-run compute per researcher grows tenfold, compute’s share of research rises from ${two(st.sK)} to ${two(odds / (1 + odds))}.`;
      if (Math.abs(v - 1.1) < 0.005) return `${line} The paper’s Figure 9 also tries values down to σ = 1, where the share stays put.`;
      return `${line} ${v < 1.1 ? 'The paper’s Figure 9 goes down to σ = 1, where the share stays put.' : 'The paper’s Figure 9 goes up to 1.5: a higher σ brings the dates earlier.'}`;
    }
    case 'theta': {
      const tail = constant ? ' Weak links are only modelled when AI’s share rises.' : '';
      if (v >= 0.995) return `Every research task improves at the same rate: no weak links.${tail}`;
      if (v <= 0.0001) return `The hardest tasks do not improve at all, however good AI gets on average.${tail}`;
      return `When AI improves 1% on average, it improves ${trim(v)}% on the hardest tasks.${tail}`;
    }
    case 'slow': {
      if (v <= 0) return 'No slow tasks: every research task improves at the same rate.';
      if (st.theta >= 0.995) return `${trim(v)}% of today’s research spending is on the hard tasks. It only matters once θ is below 1.`;
      return `${trim(v)}% of today’s research spending is on tasks that improve at ${pct(st.theta)} of the average rate. That share grows as AI gets better at everything else.`;
    }
    case 'gK': {
      if (near(v, 5)) return 'Compute grows 5× a year, the paper’s assumption.';
      return `Compute grows ${trim(v, 1)}× a year, ${v > 5 ? 'faster' : 'slower'} than the paper’s 5×. The model applies this to the past as well, so the fit changes.`;
    }
    case 'gL': {
      if (near(v, 2)) return 'Researchers double each year, the paper’s assumption.';
      if (v <= 1.0001) return 'No hiring: the number of researchers stays flat. The paper assumes it doubles each year.';
      return `Researchers grow ${v.toFixed(1)}× a year, ${v > 2 ? 'faster' : 'slower'} than the paper’s 2×. The model applies this to the past as well, so the fit changes.`;
    }
    case 'policy': {
      const from = `From ${startText(st)}`;
      if (v === 'freeze') return `${from}, compute and researchers stop growing.`;
      if (v === 'cut') return `${from}, compute and researchers are halved, then ${st.cut > 0 ? `shrink ${trim(st.cut)}% a year` : 'frozen'}.`;
      if (v === 'wait') return `${from}, labs wait ${waitText(st.wait)} before using each new model for AI research.`;
      if (v === 'freezeWait') return `${from}, compute and researchers stop growing and labs wait ${waitText(st.wait)} before using each new model for AI research.`;
      return 'No pacing: the scenario runs on its own.';
    }
    case 'wait': {
      const behind = (pace) => trim((v / 12) * pace, 1);
      return `At today’s 32 points a year, the lab works with a model about ${behind(C.PACE_2026)} points behind; at 120 points a year, ${behind(120)} points behind.`;
    }
    case 'cut': {
      if (v <= 0) return 'After the halving, compute and researchers are frozen at half their size.';
      const line = `After the halving, compute and researchers shrink ${trim(v)}% a year, halving again every ${halvingText(v)}.`;
      return near(v, 46) ? `${line} Our engine puts the paper’s 46% threshold at 46.3% for the worked example, so 46 falls just short: try 47.` : line;
    }
    case 'start': {
      if (near(v, C.POLICY_START)) return 'Pacing starts on 1 January 2027.';
      return `Pacing starts in ${monthLong(v)}, ${monthsText((v - C.POLICY_START) * 12)} ${v > C.POLICY_START ? 'later' : 'earlier'} than in the paper.`;
    }
    case 'beta':
      return `Each doubling of capability cuts the flow of new ideas by ${pct(1 - 2 ** -v)}, other things equal. The fit behind the paper’s worked example needs about 0.40.`;
    case 'b':
      if (v > 0.005) return 'Above zero the loop adds more than the brake takes away, so faster growth feeds itself.';
      if (v < -0.005) return 'Below zero the brake takes away more than the loop adds, so growth rises for a while and then levels off.';
      return 'Exactly zero is the knife edge between the two cases.';
    default:
      return '';
  }
}

/* ---------- what a change does, and why ---------- */

const NAMES = {
  lambda: () => 'λ', c: () => 'c', sigma: () => 'σ', theta: () => 'θ',
  sK: (st) => (st.mode === 'constant' ? 'compute’s share of research' : 'compute’s starting share of research'),
  slow: () => 'the hard share of research', gK: () => 'compute growth', gL: () => 'researcher growth',
  wait: () => 'the wait', cut: () => 'the yearly shrink', start: () => 'the start of pacing',
};
const SHOW = {
  lambda: two, sK: two, c: (v) => trim(v, 1), sigma: two, theta: two,
  slow: (v) => `${trim(v)}%`, gK: (v) => `${trim(v, 1)}× a year`, gL: (v) => `${v.toFixed(1)}× a year`,
  wait: waitText, cut: (v) => `${trim(v)}%`, start: (v) => (near(v, C.POLICY_START) ? '1 January 2027' : monthLong(v)),
};

const d300 = (o) => (o.t300 != null ? month(o.t300) : 'not by 2040');
function thenText(o) {
  if (o.explosive) return o.tInfinity != null ? `∞ in ${month(o.tInfinity)}` : 'keeps accelerating past 2040';
  if (o.longRunPace == null) return 'keeps speeding up, never infinite';
  if (!Number.isFinite(o.longRunPace)) return 'no steady pace';
  if (o.longRunPace < 0.05 * C.PACE_2025) return 'slows towards a standstill';
  const y = o.longRunPace / C.PACE_2025;
  return `settles at ${y >= 100 ? num(y) : num(y, 1)}× the 2025 pace`;
}
const endText = (o) => (o.end2028 == null ? 'unknown' : Number.isFinite(o.end2028) && o.end2028 <= 400 ? num(o.end2028) : 'above 400');
const ratioNum = (x) => (Number.isFinite(x) ? (x >= 10 ? num(x) : x.toFixed(2)) : '∞');
const ratioText = (o) => (Math.abs(o.ratioToday - o.ratioLater) < 0.005 || (!Number.isFinite(o.ratioToday) && !Number.isFinite(o.ratioLater)) ? ratioNum(o.ratioLater) : `${ratioNum(o.ratioToday)} today, ${ratioNum(o.ratioLater)} in the long run`);

/** The paced path in words: "300 in May 2029, 15.5 months later" or "levels off at 246, never reaching 300". */
export function pacedText(o) {
  const p = o.paced;
  if (!p) return 'no pacing';
  if (p.t300 == null) return p.levelsOff != null && p.levelsOff < C.AECI_TARGET ? `levels off at ${num(p.levelsOff)}, never reaching 300` : 'not by 2040';
  if (p.delayMonths == null || !Number.isFinite(p.delayMonths)) return `300 in ${month(p.t300)}`;
  if (Math.abs(p.delayMonths) < 0.05) return `300 in ${month(p.t300)}, no later`;
  return `300 in ${month(p.t300)}, ${monthsText(p.delayMonths)} ${p.delayMonths > 0 ? 'later' : 'earlier'}`;
}

function shift(t0, t1) {
  if (t0 == null || t1 == null) return '';
  const m = (t1 - t0) * 12;
  return Math.abs(m) < 0.05 ? '' : `${monthsText(m)} ${m > 0 ? 'later' : 'earlier'}`;
}

function effectsOf(oa, ob) {
  const row = (key, label, before, after, note = '') => ({ key, label, before, after, changed: before !== after, note });
  const rows = [
    row('t300', 'The AECI reaches 300', d300(oa), d300(ob), shift(oa.t300, ob.t300)),
    row('then', 'After that', thenText(oa), thenText(ob), oa.explosive && ob.explosive ? shift(oa.tInfinity, ob.tInfinity) : ''),
    row('end2028', 'AECI at the end of 2028', endText(oa), endText(ob)),
    row('ratio', 'Feedback ratio', ratioText(oa), ratioText(ob)),
  ];
  if (oa.paced || ob.paced) rows.push(row('paced', 'With pacing', pacedText(oa), pacedText(ob)));
  return rows;
}

/** "AI's share of research rising from 0.75, λ = 0.50, c = 6, σ = 1.10". */
export function describeScenario(state) {
  const st = full(state);
  const rising = st.mode === 'rising';
  const parts = [`AI’s share of research ${rising ? 'rising from' : 'fixed at'} ${two(st.sK)}`, `λ = ${two(st.lambda)}`];
  if (rising) parts.push(`c = ${trim(st.c, 1)}`, `σ = ${two(st.sigma)}`);
  if (isUneven(st)) parts.push(`${trim(st.slow)}% of research improving at ${pct(st.theta)} of the average rate`);
  if (!near(st.gK, 5) || !near(st.gL, 2)) parts.push(`compute growing ${trim(st.gK, 1)}× and researchers ${st.gL.toFixed(1)}× a year`);
  if (st.policy !== 'none') parts.push(`with ${POLICY_NAMES[st.policy]}`);
  return parts.join(', ');
}

function betaMove(oa, ob) {
  const from = two(oa.beta), to = two(ob.beta);
  if (from === to) return null;
  return { from, to, up: ob.beta > oa.beta, negative: ob.beta <= 0 };
}
/** "…a stronger brake: β (ideas getting harder to find) rises from 0.40 to 0.61." */
function refit(oa, ob, lead) {
  const mv = betaMove(oa, ob);
  if (!mv) return `The model is re-fitted to the same 18 data points, and β (ideas getting harder to find) stays at ${two(ob.beta)}.`;
  const tail = mv.negative ? ' Below zero means the fit needs ideas to get easier to find, not harder.' : '';
  return `${lead} a ${mv.up ? 'stronger' : 'weaker'} brake: β (ideas getting harder to find) ${mv.up ? 'rises' : 'falls'} from ${mv.from} to ${mv.to}.${tail}`;
}
const PINNED = 'The data pin down the net effect of loop and brake, so the re-fit pairs it with';

function netOf(oa, ob) {
  if (oa.explosive !== ob.explosive) {
    return ob.explosive
      ? 'That tips the balance: the loop now beats the brake in the long run, so the path runs to infinity instead of settling.'
      : 'That tips the balance: the brake now beats the loop in the long run, so growth settles instead of running to infinity.';
  }
  if (oa.t300 != null && ob.t300 != null) {
    const moved = shift(oa.t300, ob.t300);
    return moved ? `Net effect here: the AECI reaches 300 ${moved}.` : 'Net effect here: the date of 300 does not move.';
  }
  if (oa.t300 != null) return 'Net effect here: the AECI no longer reaches 300 by 2040.';
  if (ob.t300 != null) return `Net effect here: the AECI now reaches 300, in ${month(ob.t300)}.`;
  return 'Either way the AECI stays below 300 to 2040.';
}

function whyOf(key, a, b, oa, ob) {
  const up = typeof b[key] === 'number' && b[key] > a[key];
  const rising = b.mode === 'rising';
  switch (key) {
    case 'lambda':
      return `Extra compute and researchers now count for ${up ? 'more' : 'less'}, so growing budgets explain ${up ? 'more' : 'less'} of the speed-up seen so far and the loop has to explain ${up ? 'less' : 'more'}. ${refit(oa, ob, PINNED)}`;
    case 'sK':
      if (!rising) return `The loop’s strength is λ × the share, so it is ${up ? 'stronger' : 'weaker'}. Budgets also count for ${up ? 'more' : 'less'}, because compute grows faster than headcount. ${refit(oa, ob, PINNED)}`;
      return `This is where the share starts in April 2026; it still climbs towards 1, so the loop ends up just as strong. A ${up ? 'higher' : 'lower'} start leaves it ${up ? 'less' : 'more'} room to rise. ${refit(oa, ob, PINNED)}`;
    case 'c': {
      if (!rising) return 'With a fixed share, c only rescales capability: nothing on this chart moves. It matters once the share rises or a waiting period applies.';
      const grow = (c) => times(Math.exp(C.PACE_2025 / c));
      const mv = betaMove(oa, ob);
      return `Each AECI point now stands for a ${up ? 'smaller' : 'bigger'} step in capability: at the 2025 pace it grows ${grow(b.c)} times a year, not ${grow(a.c)}. AI-run compute then outgrows the researchers ${up ? 'more slowly' : 'faster'}, so AI’s share of research climbs ${up ? 'later' : 'sooner'}.${mv ? ` The re-fit moves β from ${mv.from} to ${mv.to}.` : ''}`;
    }
    case 'sigma': {
      if (!rising) return 'With a fixed share, σ plays no part: nothing on this chart moves.';
      const mv = betaMove(oa, ob);
      return `AI-run compute now stands in for researchers ${up ? 'more' : 'less'} easily, so compute’s share of research climbs towards 1 ${up ? 'faster' : 'more slowly'} as AI improves.${mv ? ` The re-fit moves β from ${mv.from} to ${mv.to}.` : ''}`;
    }
    case 'theta': {
      if (!rising) return 'Weak links are only modelled when AI’s share of research rises, so nothing on this chart moves.';
      const kept = `The fit to the past does not change (β stays ${two(ob.beta)}).`;
      if (b.theta >= 0.995) return `Every task now improves at the same rate, so the weak links are gone and the loop’s long-run strength is back to λ. ${kept}`;
      const long = `In the long run the loop’s strength is λ × θ = ${two(b.lambda * b.theta)}${a.theta >= 0.995 ? `, not λ = ${two(b.lambda)}` : `, was ${two(a.lambda * a.theta)}`}, against the same brake.`;
      if (a.theta >= 0.995) return `${trim(b.slow)}% of research now improves at only ${pct(b.theta)} of the average rate, and spending drifts towards those slow tasks. ${long} ${kept}`;
      return `The hard ${trim(b.slow)}% of research now improves at ${pct(b.theta)} of the average rate, was ${pct(a.theta)}. ${long} ${kept}`;
    }
    case 'slow':
      if (!rising) return 'Weak links are only modelled when AI’s share of research rises, so nothing on this chart moves.';
      if (b.theta >= 0.995) return 'With θ at 1 there are no slow tasks, so this share has no effect. Lower θ first.';
      return `${up ? 'More' : 'Less'} of today’s research is slow to improve, so the weak links bite ${up ? 'sooner and the surge before them is smaller' : 'later and the surge before them is bigger'}. The long-run pace is the same: it depends on θ, however small the slow share.`;
    case 'gK':
    case 'gL': {
      const what = key === 'gK' ? 'compute growth' : 'hiring';
      return `The model uses this rate for the past as well as the future. ${up ? 'Faster' : 'Slower'} ${what} explains ${up ? 'more' : 'less'} of the speed-up seen so far, leaving ${up ? 'less' : 'more'} for the loop. ${refit(oa, ob, PINNED)}`;
    }
    case 'mode': {
      const fixed = two(b.lambda * b.sK);
      const lead = 'The model is re-fitted to the same 18 data points, which gives';
      return b.mode === 'constant'
        ? `AI’s share of research now stays at ${two(b.sK)} instead of climbing towards 1, so the loop’s long-run strength is λ × ${two(b.sK)} = ${fixed}, not λ = ${two(b.lambda)}. ${refit(oa, ob, lead)}`
        : `AI’s share of research now climbs from ${two(b.sK)} towards 1 as AI improves, so the loop’s long-run strength grows from λ × ${two(b.sK)} = ${fixed} to λ = ${two(b.lambda)}. ${refit(oa, ob, lead)}`;
    }
    case 'policy': {
      const drop = pct(1 - 2 ** -b.lambda);
      const first = describeDial('policy', b.policy, b);
      if (b.policy === 'freeze') return `${first} That removes the push from growing budgets but leaves the loop alone, so a freeze can postpone an explosion but not prevent one.`;
      if (b.policy === 'cut') return `${first} Halving both cuts the pace at once by ${drop} (at λ = ${two(b.lambda)}), and shrinking inputs keep dragging on it.`;
      if (b.policy === 'wait') return `${first} Ideas keep getting harder to find straight away while the help from better AI arrives late, so the wait weakens the loop itself.`;
      if (b.policy === 'freezeWait') return `${first} The freeze removes the push from growing budgets and the wait weakens the loop itself.`;
      return 'Pacing is off, so the dashed line is gone and the scenario runs on its own.';
    }
    case 'wait': {
      if (!usesWait(b)) return 'The wait only applies when a waiting policy is switched on in the pacing section.';
      const behind = (m) => trim((m / 12) * C.PACE_2026, 1);
      return `At today’s pace labs now work with a model about ${behind(b.wait)} points behind the frontier, was ${behind(a.wait)}, and the gap widens as progress speeds up. Each extra month of waiting buys a little less than the one before.`;
    }
    case 'cut': {
      if (b.policy !== 'cut') return 'The shrink rate only applies when the “halve, then shrink” policy is switched on in the pacing section.';
      const line = b.cut > 0 ? `After the halving, inputs now shrink ${trim(b.cut)}% a year, halving again every ${halvingText(b.cut)}.` : 'After the halving, inputs are now frozen.';
      if (!ob.explosive) return `${line} The scenario settles even without pacing, so there is no explosion to stop.`;
      const stop = M.stopThreshold(paramsOf(b), { uneven: unevenOf(b), start: startOf(b) });
      return stop == null ? line : `${line} In this scenario the explosion stops once the shrink passes about ${num(stop, 1)}% a year.`;
    }
    case 'start':
      if (b.policy === 'none') return 'The start date only applies once a pacing policy is switched on.';
      return `Pacing now starts ${near(b.start, C.POLICY_START) ? 'on' : 'in'} ${SHOW.start(b.start)}. The ${b.start > a.start ? 'later' : 'earlier'} it starts, the ${b.start > a.start ? 'further the loop has already run' : 'less the loop has run'} by then.`;
    default:
      return '';
  }
}

function headlineOf(key, a, b) {
  if (key === 'mode') return b.mode === 'constant' ? `You fixed AI’s share of research at ${two(b.sK)}` : `You let AI’s share of research rise from ${two(b.sK)}`;
  if (key === 'policy') return b.policy === 'none' ? 'You turned pacing off' : `You chose a pacing policy: ${POLICY_NAMES[b.policy]}`;
  const up = b[key] > a[key];
  const verb = key === 'wait' ? (up ? 'lengthened' : 'shortened') : key === 'start' ? 'moved' : up ? 'raised' : 'lowered';
  return `You ${verb} ${NAMES[key](b)} from ${SHOW[key](a[key])} to ${SHOW[key](b[key])}`;
}

/**
 * Explains the step from one page state to another.
 * Returns { headline, why, effects, changed }: `headline` says what moved, `why` gives the mechanism and
 * the net result in plain sentences, `effects` is [{ key, label, before, after, changed, note }] for the
 * date of 300, what follows it, the AECI at the end of 2028 and the feedback ratio (plus the paced path
 * when a policy is set), and `changed` lists the state keys that differ.
 */
export function explainChange(before, after) {
  const a = full(before);
  const b = full(after);
  const changed = KEYS.filter((k) => !near(a[k], b[k]));
  if (!changed.length) return { headline: 'Nothing has changed', why: 'Both sets of dials describe the same scenario.', effects: [], changed };
  const oa = outcomeOf(a);
  const ob = outcomeOf(b);
  const effects = effectsOf(oa, ob);
  const pacingOnly = changed.every((k) => PACING_KEYS.includes(k));
  const net = pacingOnly ? 'The path without pacing is unchanged.' : netOf(oa, ob);

  if (changed.length === 1) {
    const key = changed[0];
    return { headline: headlineOf(key, a, b), why: `${whyOf(key, a, b, oa, ob)} ${net}`.trim(), effects, changed };
  }
  if (pacingOnly) {
    return { headline: b.policy === 'none' ? 'You turned pacing off' : `You changed the pacing policy: ${POLICY_NAMES[b.policy]}`, why: `${describeDial('policy', b.policy, b)} ${net}`, effects, changed };
  }
  const mv = betaMove(oa, ob);
  const fitLine = mv ? ` The re-fit puts β (ideas getting harder to find) at ${mv.to}, was ${mv.from}.` : '';
  return {
    headline: `You changed ${WORDS[changed.length] ?? changed.length} settings at once`,
    why: `Now: ${describeScenario(b)}.${fitLine} ${net}`,
    effects,
    changed,
  };
}

/* ---------- the paper's own examples ---------- */

const ym = (year, mon) => year + (mon - 0.5) / 12; // the middle of a month
const WORKED = { mode: 'rising', lambda: 0.5, sK: 0.75, c: 6, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2, policy: 'none' };
const PACED = { start: C.POLICY_START };

/**
 * One-click scenarios from the paper. `set` is a patch for the page state. `paper` holds the published
 * result (checked against the paper's text and against PAPER in model.js by the tests); `show` names
 * the numbers to print for both the paper and our engine, in order:
 *   t300 | tInfinity | pace (points a year) | end2028 | paced300 | delay (months) | levelsOff
 */
export const EXAMPLES = [
  {
    id: 'worked', kind: 'Rising share', ref: 'Figures 14 and 15, Table D2', title: 'The worked example',
    blurb: 'AI’s share of research rises from 0.75, with λ = 0.5 and c = 6.',
    story: 'AI’s share of research rises from 0.75, with λ = 0.5 and c = 6. The paper tests its pacing policies on this case, and the page starts here.',
    variants: [{ id: 'worked', label: 'Load this example', set: { ...WORKED }, show: ['t300', 'tInfinity'], paper: { t300: ym(2028, 1), tInfinity: ym(2028, 4) } }],
  },
  {
    id: 'fastest', kind: 'Rising share', ref: 'Table D3', title: 'The fastest case in the tables',
    blurb: 'AI does half of research today, λ = 1 and c = 4: the most room for its share to rise.',
    story: 'AI does only half of research today, so its share has the most room to rise, and each AECI point is a big step in capability (c = 4, λ = 1). It is the earliest date of infinity in the paper’s tables.',
    variants: [{ id: 'fastest', label: 'Load this example', set: { ...WORKED, sK: 0.5, c: 4, lambda: 1 }, show: ['tInfinity'], paper: { tInfinity: ym(2027, 3) } }],
  },
  {
    id: 'settles', kind: 'Rising share', ref: 'Table D3', title: 'AI takes over research, yet growth settles',
    blurb: 'Compute already does 90% of research and λ = 1: the fitted brake beats the loop.',
    story: 'Compute already does 90% of research and λ = 1. Budgets then explain so much of the speed-up that the fitted brake beats the loop, even once AI does all the research.',
    variants: [{ id: 'settles', label: 'Load this example', set: { ...WORKED, sK: 0.9, lambda: 1 }, show: ['pace'], paper: { pace: 75 } }],
  },
  {
    id: 'crowded', kind: 'Fixed share', ref: 'Figure 5, Table D1', title: 'Crowded research, and an explosion',
    blurb: 'The share stays at 0.75 and λ = 0.25, below the tipping point of about 0.35.',
    story: 'AI’s share of research stays at 0.75 and λ = 0.25, below the tipping point of about 0.35. Budgets explain only part of the speed-up, so the loop must supply the rest.',
    variants: [{ id: 'crowded', label: 'Load this example', set: { ...WORKED, mode: 'constant', lambda: 0.25 }, show: ['tInfinity'], paper: { tInfinity: ym(2029, 7) } }],
  },
  {
    id: 'transition', kind: 'Fixed share', ref: 'Figure 5, Table D1', title: 'A speed-up that settles',
    blurb: 'The same fixed share with λ = 0.5, above the tipping point.',
    story: 'The same fixed share of 0.75 with λ = 0.5, above the tipping point. Growth speeds up for a while, then settles at a steady pace.',
    variants: [{ id: 'transition', label: 'Load this example', set: { ...WORKED, mode: 'constant', lambda: 0.5 }, show: ['pace'], paper: { pace: 80 } }],
  },
  {
    id: 'weak', kind: 'Weak links', ref: 'Figure 11', title: 'A surge, then a slowdown',
    blurb: 'The worked example, but a slice of research improves at half the average rate (θ = 0.5).',
    story: 'The worked example, but a slice of research improves at half the average rate (θ = 0.5). In the paper both versions settle at 2.1 years of 2025 progress per year; the surge before that differs.',
    variants: [
      { id: 'weak2', label: '2% slow tasks', set: { ...WORKED, theta: 0.5, slow: 2 }, show: ['end2028'], paper: { end2028: 335 } },
      { id: 'weak10', label: '10% slow tasks', set: { ...WORKED, theta: 0.5, slow: 10 }, show: ['end2028'], paper: { end2028: 290 } },
    ],
  },
  {
    id: 'cut', kind: 'Pacing', ref: 'Figure 14', title: 'Halve the inputs, then shrink them', pacing: true,
    blurb: 'The worked example, with compute and researchers cut in half on 1 January 2027.',
    story: 'The worked example, with compute and researchers cut in half on 1 January 2027, then frozen or shrinking. Without pacing it reaches 300 in January 2028. In the paper a shrink of 46% a year is what stops the explosion.',
    variants: [
      { id: 'cut0', label: 'Cut and freeze', set: { ...WORKED, ...PACED, policy: 'cut', cut: 0 }, show: ['paced300', 'delay'], paper: { paced300: ym(2029, 5), delay: 15 } },
      { id: 'cut40', label: 'Shrink 40% a year', set: { ...WORKED, ...PACED, policy: 'cut', cut: 40 }, show: ['paced300'], paper: { paced300: ym(2030, 8) } },
      { id: 'cut75', label: 'Shrink 75% a year', set: { ...WORKED, ...PACED, policy: 'cut', cut: 75 }, show: ['levelsOff'], paper: { levelsOff: 246 } },
    ],
  },
  {
    id: 'wait', kind: 'Pacing', ref: 'Figure 15', title: 'Wait before using new models', pacing: true,
    blurb: 'The worked example, but labs wait before using each new model for AI research.',
    story: 'The worked example, but from 1 January 2027 labs wait before using each new model for AI research. The delay is longer than the wait, and in the paper no path with a wait reaches infinity.',
    variants: [
      { id: 'wait3', label: 'A 3-month wait', set: { ...WORKED, ...PACED, policy: 'wait', wait: 3 }, show: ['delay'], paper: { delay: 11 } },
      { id: 'wait12', label: 'A 1-year wait', set: { ...WORKED, ...PACED, policy: 'wait', wait: 12 }, show: ['delay', 'paced300'], paper: { delay: 27, paced300: ym(2030, 4) } },
    ],
  },
];

const PRINT = {
  t300: (v) => (v == null ? 'not by 2040' : `300 in ${month(v)}`),
  tInfinity: (v) => (v == null ? 'no ∞' : `∞ in ${month(v)}`),
  pace: (v) => (v == null || !Number.isFinite(v) ? 'no steady pace' : `no ∞, settles at ${num(v)} points a year (${num(v / C.PACE_2025, 1)}× the 2025 pace)`),
  end2028: (v) => (v == null || !Number.isFinite(v) || v > 400 ? 'above 400 at the end of 2028' : `AECI ${num(v)} at the end of 2028`),
  paced300: (v) => (v == null ? 'not by 2040' : `300 in ${month(v)}`),
  delay: (v, ours) => (v == null ? 'no delay to measure' : !Number.isFinite(v) ? 'never reaches 300' : `${ours ? `${num(v, 1)} months` : `${num(v)} months`} later`),
  levelsOff: (v) => (v == null ? 'does not level off' : `levels off at ${num(v)}`),
};

/** Our engine's numbers for one example variant, under the same names as `variant.paper`. */
export function exampleNumbers(variant) {
  const o = outcomeOf(variant.set);
  const p = o.paced;
  return {
    t300: o.t300,
    tInfinity: o.explosive ? o.tInfinity : null,
    pace: o.explosive ? null : o.longRunPace,
    end2028: o.end2028,
    paced300: p ? p.t300 : null,
    delay: p ? p.delayMonths : null,
    levelsOff: p ? p.levelsOff : null,
  };
}

/** The paper's result and ours for one example variant, as two matching phrases. */
export function exampleResult(variant) {
  const ours = exampleNumbers(variant);
  return {
    paper: variant.show.map((k) => PRINT[k](variant.paper[k], false)).join(', '),
    ours: variant.show.map((k) => PRINT[k](ours[k], true)).join(', '),
    numbers: ours,
  };
}

/** The example variant (with its example) that a page state matches exactly, or null. */
export function matchExample(state) {
  const st = full(state);
  for (const example of EXAMPLES) {
    for (const variant of example.variants) {
      if (Object.entries(variant.set).every(([k, v]) => near(st[k], v))) return { example, variant };
    }
  }
  return null;
}

/** What to say when an example is loaded: { headline, why, paper, ours, differs, pacing }. */
export function describeExample(example, variant = example.variants[0]) {
  const res = exampleResult(variant);
  const lower = (str) => (/^[A-Z](?![A-Z])/.test(str) ? str.charAt(0).toLowerCase() + str.slice(1) : str);
  const which = example.variants.length > 1 ? ` (${lower(variant.label)})` : '';
  const differs = res.paper !== res.ours;
  return {
    headline: example.ref.includes(',') ? `From the paper (${example.ref}): ${lower(example.title)}${which}` : `${example.ref} of the paper: ${lower(example.title)}${which}`,
    why: `${example.story}${differs ? ' Our numbers differ a little because we read the 18 data points off the paper’s chart.' : ''}`,
    paper: cap(res.paper),
    ours: cap(res.ours),
    differs,
    pacing: !!example.pacing,
  };
}
