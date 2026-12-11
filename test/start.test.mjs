// Pacing that starts on a date other than the paper's 1 January 2027: the later it starts, the harder
// the brake has to be. These numbers are ours (the paper only tests January 2027), so the tests pin
// the engine's own results, anchored on the paper's 46 percent.

import test from 'node:test';
import assert from 'node:assert/strict';
import { C, PAPER, T_NOW, dateToT, scenario, delay, stopThreshold, stopAt, feedbackAt, feedbackRatio, fit } from '../public/model.js';
import { DEFAULTS, START_DATES, snapStart, startLabel, policyOf, encodeState, decodeState } from '../public/lib/ui.js';
import { assertNear } from './helpers.mjs';

const BASE = { mode: 'rising', lambda: 0.5, sK0: 0.75, c: 6, sigma: 1.1 };
const SETTLES = { mode: 'constant', lambda: 1, sK: 0.9 };

test('T_NOW is 11 December 2026, after the newest AECI point and before the paper\'s policy date', () => {
  assert.equal(T_NOW, dateToT('2026-12-11'));
  assertNear(T_NOW, 2026 + 344 / 365, 1e-12, 'decimal year');
  assert.ok(T_NOW > C.T_TODAY && T_NOW < C.POLICY_START);
});

test('worked example: the decline that stops the explosion is 46% from January 2027, 71% from July 2027, 95% or more from January 2028', () => {
  assertNear(stopThreshold(BASE, { start: 2027 }), PAPER.fig14.thresholdPct, 1, 'January 2027 (the paper: 46)');
  assertNear(stopThreshold(BASE, { start: 2027.5 }), 71, 2, 'July 2027');
  const jan2028 = stopThreshold(BASE, { start: 2028 });
  assert.ok(jan2028 >= 95 && jan2028 < 100, `January 2028: ${jan2028}`);
  assertNear(stopThreshold(BASE, { start: T_NOW }), 44, 2, 'today');
  assert.equal(stopThreshold(BASE), stopThreshold(BASE, { start: C.POLICY_START }), 'the default start is the paper\'s');
});

test('worked example: every month of delay raises the decline needed', () => {
  let last = 0;
  for (const start of START_DATES) {
    const s = stopAt(BASE, { start });
    if (s.status === 'late') break;
    assert.ok(s.pct > last, `${startLabel(start)}: ${s.pct} after ${last}`);
    last = s.pct;
  }
  assert.ok(last > 95, `the last start before infinity needs ${last}`);
});

test('stopAt() separates "nothing to stop", "too late" and a threshold', () => {
  const base = scenario(BASE);
  const open = stopAt(BASE, { start: 2027 });
  assert.equal(open.status, 'stops');
  assert.equal(open.pct, stopThreshold(BASE));
  assertNear(open.tInfinity, base.tInfinity, 1e-6, 'date of infinity');
  assert.equal(stopAt(BASE), open, 'memoised, and the default start is January 2027');

  // On or after the date of infinity (April 2028 here) no cut can come in time.
  assert.deepEqual(stopAt(BASE, { start: base.tInfinity + 0.01 }), { status: 'late', pct: 100, tInfinity: open.tInfinity });
  assert.equal(stopAt(BASE, { start: base.tInfinity - 0.01 }).status, 'stops');
  assert.equal(stopAt(BASE, { start: 2029 }).status, 'late');

  assert.deepEqual(stopAt(SETTLES, { start: 2027 }), { status: 'none', pct: null, tInfinity: null });

  // A case that only just explodes: the halving and a freeze hold it off for as long as the engine looks.
  const marginal = { mode: 'rising', lambda: 0.9625, sK0: 0.75, c: 8, sigma: 1.1 };
  assert.equal(scenario(marginal).explosive, true);
  assert.equal(stopThreshold(marginal), null);
  assert.equal(stopAt(marginal).status, 'stops');
  assert.equal(stopAt(marginal).pct, 0);

  // Weak links: a path they stop from exploding has nothing to stop; a mild one needs a little less.
  assert.equal(stopAt(BASE, { uneven: { slowShare: 0.02, thetaSlow: 0.5 } }).status, 'none');
  const mild = stopAt(BASE, { uneven: { slowShare: 0.02, thetaSlow: 0.9 } });
  assert.equal(mild.status, 'stops');
  assert.ok(mild.pct > 40 && mild.pct < open.pct, `mild weak links: ${mild.pct}`);
});

test('worked example: a freeze and a wait both buy less the later they start', () => {
  const months = (policy) => [T_NOW, 2027, 2027.25, 2027.5, 2027.75, 2028].map((start) => delay(BASE, {}, { ...policy, start }));
  const freeze = months({ type: 'freeze' });
  const wait1 = months({ type: 'wait', waitMonths: 1 });
  const wait3 = months({ type: 'wait', waitMonths: 3 });
  for (const list of [freeze, wait1, wait3]) for (let i = 1; i < list.length; i++) assert.ok(list[i] < list[i - 1], `${list}`);
  // Our runs: [today, Jan, Apr, Jul, Oct 2027, Jan 2028].
  [8.1, 7.2, 4.0, 1.8, 0.5, 0.0].forEach((m, i) => assertNear(freeze[i], m, 0.4, `freeze, start ${i}`));
  [4.8, 4.7, 4.3, 3.6, 2.6, 0.7].forEach((m, i) => assertNear(wait1[i], m, 0.4, `1-month wait, start ${i}`));
  [11.0, 10.8, 9.7, 8.2, 5.7, 1.0].forEach((m, i) => assertNear(wait3[i], m, 0.5, `3-month wait, start ${i}`));
  assertNear(wait3[1], PAPER.fig15.delayMonths[3], 0.6, 'the paper\'s +11 from January 2027');
  // Once 300 has been passed there is nothing left to delay.
  const t300 = scenario(BASE).t300;
  assert.equal(delay(BASE, {}, { type: 'freeze', start: t300 + 0.05 }), 0);
});

test('worked example: the AECI on each start date', () => {
  const base = scenario(BASE, { tEnd: 2040 });
  [[T_NOW, 189], [2027, 192], [2027.25, 205], [2027.5, 222], [2027.75, 245], [2028, 282]].forEach(([t, a]) => assertNear(base.valueAt(t), a, 1.5, `AECI at ${t}`));
});

test('feedbackAt(): the ratio of eq. 1 on a date, with the elasticity read off the path', () => {
  // On 21 April 2026 the elasticity is its starting value.
  const atT0 = feedbackAt(BASE, C.T0);
  assertNear(atT0.sK, 0.75, 1e-9, 'sK on T0');
  assertNear(atT0.ratio, feedbackRatio({ lambda: 0.5, sK: 0.75, beta: fit(BASE).beta }), 1e-9, 'ratio on T0');
  assert.ok(atT0.ratio < 1, 'the worked example starts just under one');
  // It agrees with the elasticity the simulation reports (charted every 1/48 of a year).
  const sim = scenario(BASE);
  for (const t of [2026.5, 2027, 2027.5, 2028]) assertNear(feedbackAt(BASE, t).sK, sim.sK[Math.round((t - sim.t[0]) * 48)], 1e-5, `sK at ${t}`);
  // By today the worked example has tipped over, and the ratio keeps rising.
  const now = feedbackAt(BASE);
  assert.ok(now.ratio > 1 && now.ratio < 1.05, `ratio today ${now.ratio}`);
  assert.ok(feedbackAt(BASE, 2027.5).ratio > now.ratio);
  assert.equal(feedbackAt(BASE, 2029), null, 'past the date of infinity');
  // A constant elasticity never moves; sigma = 1 is the same thing.
  const constant = { mode: 'constant', lambda: 0.2, sK: 0.75 };
  assert.equal(feedbackAt(constant).sK, 0.75);
  assert.equal(feedbackAt(constant).ratio, feedbackAt(constant, 2028).ratio);
  assertNear(feedbackAt({ ...BASE, sigma: 1 }, 2027).sK, 0.75, 1e-9, 'Cobb-Douglas');
  // Ideas getting easier to find (beta below zero) reads as an unbounded ratio.
  const easy = { mode: 'rising', lambda: 0.1, sK0: 0.5, c: 4, sigma: 1.1 };
  assert.ok(fit(easy).beta < 0);
  assert.equal(feedbackAt(easy).ratio, Infinity);
});

test('the start date in the reader\'s scenario: default, steps and policies', () => {
  assert.equal(DEFAULTS.start, C.POLICY_START);
  assert.equal(START_DATES.length, 26);
  assert.equal(START_DATES[0], T_NOW);
  assert.equal(START_DATES[1], 2027);
  assert.equal(START_DATES.at(-1), 2029);
  assert.deepEqual([T_NOW, 2027, 2027.5, 2028, 2029].map(startLabel), ['11 Dec 2026', 'Jan 2027', 'Jul 2027', 'Jan 2028', 'Jan 2029']);
  assert.deepEqual(START_DATES.slice(1, 13).map(startLabel).map((x) => x.slice(0, 3)), ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  assert.equal(snapStart(2027.49), 2027.5);
  assert.equal(snapStart(2026.99), 2027);
  assert.equal(snapStart(2026.95), T_NOW);
  assert.equal(snapStart(1999), T_NOW);
  assert.equal(snapStart(2050), 2029);

  assert.equal(policyOf({ ...DEFAULTS }), null);
  assert.deepEqual(policyOf({ ...DEFAULTS, policy: 'freeze', start: 2027.5 }), { type: 'freeze', start: 2027.5 });
  assert.deepEqual(policyOf({ ...DEFAULTS, policy: 'cut', cut: 40, start: 2028 }), { type: 'cut', declinePct: 40, start: 2028 });
  assert.deepEqual(policyOf({ ...DEFAULTS, policy: 'wait', wait: 2, start: T_NOW }), { type: 'wait', waitMonths: 2, start: T_NOW });
  assert.deepEqual(policyOf({ ...DEFAULTS, policy: 'freezeWait' }), { type: 'freezeWait', waitMonths: 3, start: 2027 });
  // A state saved before the start date existed still means January 2027.
  const { start, ...old } = { ...DEFAULTS, policy: 'freeze' };
  assert.deepEqual(policyOf(old), { type: 'freeze', start: 2027 });
  // The start date reaches the engine.
  const later = scenario(BASE, { policy: policyOf({ ...DEFAULTS, policy: 'freeze', start: 2027.5 }) });
  assert.ok(later.t300 < scenario(BASE, { policy: { type: 'freeze' } }).t300);
});

test('the start date in a shared link: encoded only when it is not January 2027, restored, clamped and snapped to a month', () => {
  assert.equal(encodeState({ ...DEFAULTS }), 'v=1');
  assert.equal(encodeState({ ...DEFAULTS, start: 2027 }), 'v=1');
  assert.equal(encodeState({ ...DEFAULTS, start: 2027.5 }), 'start=2027.5&v=1');
  assert.equal(encodeState({ ...DEFAULTS, start: 2027 + 1 / 12 }), 'start=2027.0833&v=1');
  assert.equal(encodeState({ ...DEFAULTS, start: T_NOW }), 'start=2026.9425&v=1');
  assert.equal(encodeState({ ...DEFAULTS, policy: 'cut', cut: 46, start: 2028 }), 'policy=cut&cut=46&start=2028&v=1');

  for (const start of START_DATES) {
    const back = decodeState(`#${encodeState({ ...DEFAULTS, policy: 'wait', start })}`);
    assert.equal(back.start ?? DEFAULTS.start, start, `round trip of ${startLabel(start)}`);
    assert.equal(back.policy, 'wait');
  }
  assert.equal(decodeState('#start=2027.5&v=1').start, 2027.5);
  assert.equal(decodeState('#start=2027.52&v=1').start, 2027.5, 'snapped to the month');
  assert.equal(decodeState('#start=2020&v=1').start, T_NOW, 'not before today');
  assert.equal(decodeState('#start=2035&v=1').start, 2029, 'not after January 2029');
  assert.equal('start' in decodeState('#start=soon&v=1'), false, 'not a number: ignored');
  assert.equal('start' in decodeState('#lambda=0.3&v=1'), false, 'absent: the default applies');
  // The other fields are untouched by the new one.
  assert.deepEqual(decodeState('#mode=constant&lambda=1&sK=0.9&v=1'), { mode: 'constant', lambda: 1, sK: 0.9 });
});
