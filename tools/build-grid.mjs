// Builds public/grid.json: the 216 cases of Figure 2 of Jones et al. (2026), with the pacing policies
// of Table 1, so the page never has to fit 216 cases live. Run with `npm run grid`.
//
// The output is a pure function of public/data.js and public/model.js: there is no timestamp in it, so
// running it twice gives the same bytes.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { C, T_NOW, fit, scenario, gridCases, formatMonth, feedbackAt, stopAt } from '../public/model.js';

export const GRID_PATH = fileURLToPath(new URL('../public/grid.json', import.meta.url));

const CAP = 400;
const T_START = 2024;
const T_END = 2031;
const POLICIES = {
  wait1: { type: 'wait', waitMonths: 1 },
  wait2: { type: 'wait', waitMonths: 2 },
  wait3: { type: 'wait', waitMonths: 3 },
  freeze: { type: 'freeze' },
  freezeWait3: { type: 'freezeWait', waitMonths: 3 },
};
// "The later, the harder": the same policies starting later than the paper's 1 January 2027.
const STARTS = [2027, 2027.5, 2028];
const START_POLICIES = ['freeze', 'wait3', 'freezeWait3'];

const round = (x, digits) => (x == null || !Number.isFinite(x) ? null : Number(x.toFixed(digits)));
const orInfinity = (x) => (x == null ? Infinity : x);

/** Median with nulls counted as "never" (the mean of the two middle values when the count is even). */
export function median(values) {
  const v = values.map(orInfinity).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = v.length >> 1;
  const m = v.length % 2 ? v[mid] : v[mid - 1] === v[mid] ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return Number.isFinite(m) ? m : null;
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (sorted[lo] === sorted[hi]) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const share = (list, test) => list.filter(test).length / list.length;
const by2028 = (t300) => t300 != null && t300 < C.END_2028;

export function buildGrid() {
  const months = [];
  for (let k = 0; k <= (T_END - T_START) * 12; k++) months.push(round(T_START + k / 12, 4));

  const cases = gridCases().map((params) => {
    const fitted = fit(params);
    const base = scenario(params, { tEnd: T_END, cap: CAP, step: 1 / 12 });
    const policies = {};
    for (const [name, policy] of Object.entries(POLICIES)) policies[name] = scenario(params, { policy }).t300;
    const elasticity = params.mode === 'constant' ? { sK: params.sK } : { sK0: params.sK0 };
    // Kept out of the file (see the destructuring at the end): only the summary needs these.
    const later = STARTS.map((start) => ({
      t300: Object.fromEntries(START_POLICIES.map((name) => [name, start === C.POLICY_START ? policies[name] : scenario(params, { policy: { ...POLICIES[name], start } }).t300])),
      stop: stopAt(params, { start }),
    }));
    return {
      mode: params.mode,
      lambda: params.lambda,
      ...elasticity,
      c: params.c,
      beta: fitted.beta,
      bTilde: fitted.bTilde,
      explosive: base.explosive,
      t300: base.t300,
      tInfinity: base.tInfinity,
      aeci: months.map((_, i) => (i < base.aeci.length ? base.aeci[i] : null)),
      full: months.map((_, i) => (i < base.aeci.length ? base.aeci[i] : Infinity)),
      policies,
      later,
      ratioNow: feedbackAt(params, T_NOW).ratio,
    };
  });

  const groups = {
    constant: cases.filter((x) => x.mode === 'constant'),
    rising: cases.filter((x) => x.mode === 'rising'),
    all: cases,
  };
  const summary = {};
  for (const [name, list] of Object.entries(groups)) {
    summary[name] = {
      cases: list.length,
      share2028: round(share(list, (x) => by2028(x.t300)), 4),
      median300: round(median(list.map((x) => x.t300)), 4),
      shareExplosive: round(share(list, (x) => x.explosive), 4),
    };
  }
  const delayMonths = (x, name) => (orInfinity(x.policies[name]) - x.t300) * 12;
  summary.policies = {};
  for (const name of Object.keys(POLICIES)) {
    const explosive = cases.filter((x) => x.explosive);
    const transition = cases.filter((x) => !x.explosive);
    summary.policies[name] = {
      share2028: round(share(cases, (x) => by2028(x.policies[name])), 4),
      medianDelayAll: round(median(cases.map((x) => delayMonths(x, name))), 2),
      medianDelayExplosive: round(median(explosive.map((x) => delayMonths(x, name))), 2),
      medianDelayTransition: round(median(transition.map((x) => delayMonths(x, name))), 2),
    };
  }

  // Pacing that starts later (our calculation; only the first column is the paper's experiment). For
  // each start: the share of all cases at 300 by the end of 2028 under three policies, and, among the
  // cases that explode without pacing, how many are already past their date of infinity and the
  // median yearly decline (after a 50 percent cut) that stops the rest.
  const explosiveCases = cases.filter((x) => x.explosive);
  summary.byStart = STARTS.map((start, i) => {
    const stops = explosiveCases.map((x) => x.later[i].stop);
    const open = stops.filter((s) => s.status === 'stops');
    return {
      start,
      share2028: Object.fromEntries(START_POLICIES.map((name) => [name, round(share(cases, (x) => by2028(x.later[i].t300[name])), 4)])),
      stop: {
        explosive: stops.length,
        pastInfinity: stops.length - open.length,
        medianPct: round(median(open.map((s) => s.pct)), 2), // among the cases not yet past infinity
        medianPctAll: round(median(stops.map((s) => s.pct)), 2), // counting a case past infinity as 100
      },
    };
  });

  // Where the cases stand today (11 December 2026): how many explode, and in how many the feedback
  // ratio of eq. 1 is already above one, with sK read off the path on that date.
  const count = (list, test) => Object.fromEntries(Object.entries(list).map(([name, group]) => [name, group.filter(test).length]));
  summary.now = {
    date: round(T_NOW, 4),
    explosive: count(groups, (x) => x.explosive),
    ratioAbove1: count(groups, (x) => x.ratioNow > 1),
    ratioAbove1Explosive: cases.filter((x) => x.ratioNow > 1 && x.explosive).length,
  };

  // The bands of Figure 2: on each date the median, the middle half and the full range of the cases.
  // A value is null once it is above the cap.
  const bands = {};
  for (const name of ['constant', 'rising']) {
    const band = { min: [], q25: [], median: [], q75: [], max: [] };
    months.forEach((_, i) => {
      const column = groups[name].map((x) => x.full[i]).sort((a, b) => a - b);
      const put = (key, value) => band[key].push(value <= CAP ? round(value, 1) : null);
      put('min', column[0]);
      put('q25', quantile(column, 0.25));
      put('median', quantile(column, 0.5));
      put('q75', quantile(column, 0.75));
      put('max', column[column.length - 1]);
    });
    bands[name] = band;
  }

  // beta from the rising fits, for the page's uneven-progress and long-run panels.
  const betaTable = {};
  for (const sK0 of [0.5, 0.75, 0.9]) {
    for (const c of [4, 6, 8]) {
      const rows = [];
      for (let k = 1; k <= 20; k++) {
        const lambda = k / 20;
        rows.push([lambda, round(fit({ mode: 'rising', lambda, sK0, c, sigma: 1.1 }).beta, 5)]);
      }
      betaTable[`${sK0}|${c}`] = rows;
    }
  }

  return {
    generated: 'model.js on the AECI scores of 4 Dec 2026 (public/data.js); rebuild with `npm run grid`',
    months,
    cases: cases.map(({ full, later, ratioNow, ...x }) => ({
      ...x,
      lambda: round(x.lambda, 4),
      beta: round(x.beta, 5),
      bTilde: round(x.bTilde, 5),
      t300: round(x.t300, 4),
      tInfinity: round(x.tInfinity, 4),
      aeci: x.aeci.map((v) => round(v, 1)),
      policies: Object.fromEntries(Object.entries(x.policies).map(([k, v]) => [k, round(v, 4)])),
    })),
    summary,
    bands,
    betaTable,
  };
}

export function serialise(grid) {
  return `${JSON.stringify(grid)}\n`;
}

function printSummary(grid, bytes) {
  const pct = (x) => `${Math.round(x * 100)}%`.padStart(4);
  const line = (...cells) => console.log(cells.join('  '));
  console.log(`Wrote ${GRID_PATH} (${grid.cases.length} cases, ${(bytes / 1024).toFixed(0)} KB)\n`);
  line('Cases'.padEnd(10), '300 by end-2028', 'Median 300', 'Explode');
  for (const name of ['constant', 'rising', 'all']) {
    const s = grid.summary[name];
    line(name.padEnd(10), pct(s.share2028).padEnd(15), formatMonth(s.median300).padEnd(10), pct(s.shareExplosive));
  }
  console.log('');
  line('Policy'.padEnd(12), '300 by end-2028', 'Median delay in months: all', 'explosive', 'transition');
  for (const [name, s] of Object.entries(grid.summary.policies)) {
    const m = (x) => (x == null ? 'never' : x.toFixed(1));
    line(name.padEnd(12), pct(s.share2028).padEnd(15), m(s.medianDelayAll).padEnd(27), m(s.medianDelayExplosive).padEnd(9), m(s.medianDelayTransition));
  }
  console.log('');
  line('Pacing from'.padEnd(12), '300 by end-2028: freeze', 'wait3', 'freezeWait3', 'Past infinity', 'Median decline that stops the rest');
  for (const s of grid.summary.byStart) {
    line(formatMonth(s.start + 0.01).padEnd(12), pct(s.share2028.freeze).padEnd(23), pct(s.share2028.wait3).padEnd(5), pct(s.share2028.freezeWait3).padEnd(11),
      `${s.stop.pastInfinity} of ${s.stop.explosive}`.padEnd(13), `${Math.round(s.stop.medianPct)}% a year`);
  }
  const { now } = grid.summary;
  console.log(`\nOn 11 Dec 2026: ${now.explosive.all} cases explode (${now.explosive.constant} constant, ${now.explosive.rising} rising); the feedback ratio is above 1 in ${now.ratioAbove1.all} (${now.ratioAbove1.constant}, ${now.ratioAbove1.rising}), of which ${now.ratioAbove1Explosive} explode`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const grid = buildGrid();
  const text = serialise(grid);
  writeFileSync(GRID_PATH, text);
  printSummary(grid, Buffer.byteLength(text));
}
