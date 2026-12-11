// Section 6: pacing the frontier. Figures 14 and 15 and Table D4.

import test from 'node:test';
import assert from 'node:assert/strict';
import { C, PAPER, fit, simulate, scenario, delay, stopThreshold, stopDecline, halvingTime } from '../public/model.js';
import { assertMonth, assertNear, assertWithin, toYearMonth, SLOPE_TOL } from './helpers.mjs';

const BASE = { mode: 'rising', lambda: 0.5, sK0: 0.75, c: 6, sigma: 1.1 };
const F14 = PAPER.fig14;
const F15 = PAPER.fig15;
const index = (s, t) => Math.round((t - s.t[0]) * 48);

test('the baseline of Figures 14 and 15 reaches 300 in January 2028', () => {
  const s = scenario(BASE);
  assertMonth(s.t300, toYearMonth(F14.baseline300), 'baseline');
  assertNear(s.t300, 2028.0, 0.15, 'about 2028.0');
  assertWithin((s.t300 - C.POLICY_START) * 12, 13, 0.1, 'months after the policy date');
});

test('Figure 14: a 50 percent cut and a freeze put 300 in May 2029, 15 months later', () => {
  const s = scenario(BASE, { policy: { type: 'cut', declinePct: 0 }, tEnd: 2033 });
  assertMonth(s.t300, toYearMonth(F14.cutFreeze300), 'cut and freeze');
  assertWithin(delay(BASE, {}, { type: 'cut', declinePct: 0 }), F14.cutFreezeDelayMonths, SLOPE_TOL, 'delay in months');
  assert.equal(s.explosive, true, 'a blue path: it still reaches infinity');
});

test('Figure 14: the cut and a 40 percent yearly decline put 300 in August 2030', () => {
  const s = scenario(BASE, { policy: { type: 'cut', declinePct: 40 }, tEnd: 2033 });
  assertMonth(s.t300, toYearMonth(F14.cut40_300), 'cut, then shrink 40% a year');
  assert.equal(s.explosive, true);
  assert.ok(s.tInfinity > s.t300);
});

test('Figure 14: the cut and a 75 percent yearly decline level off near 246', () => {
  const s = scenario(BASE, { policy: { type: 'cut', declinePct: 75 }, tEnd: 2033 });
  assert.equal(s.explosive, false);
  assert.equal(s.t300, null);
  assert.equal(s.tInfinity, null);
  assert.equal(s.longRunPace, 0);
  assertNear(s.levelsOff, F14.cut75LevelsOff, 3, 'level at which it flattens');
  assertNear(s.aeci.at(-1), F14.cut75LevelsOff, 3, 'AECI in 2033');
  assert.ok(s.pace.at(-1) < 1, 'nearly flat by 2033');
});

test('Figure 14: the decline that stops the explosion is about 46 percent a year', () => {
  const pct = stopThreshold(BASE);
  assertNear(pct, F14.thresholdPct, 2, 'threshold, percent a year');
  assert.equal(scenario(BASE, { policy: { type: 'cut', declinePct: pct - 1 } }).explosive, true);
  assert.equal(scenario(BASE, { policy: { type: 'cut', declinePct: pct + 1 } }).explosive, false);
  assertNear(stopDecline(BASE).halvingTime, halvingTime(pct), 1e-9, 'halving time');
});

test('halving both inputs cuts the slope by a factor of 2^lambda', () => {
  for (const lambda of [0.1, 0.5, 1]) {
    for (const params of [{ mode: 'rising', lambda, sK0: 0.75, c: 6 }, { mode: 'constant', lambda, sK: 0.75 }]) {
      const before = scenario(params);
      const cut = scenario(params, { policy: { type: 'cut', declinePct: 0 } });
      const i = index(cut, C.POLICY_START);
      assertNear(cut.aeci[i], before.aeci[i], 1e-6, 'the level does not jump');
      assertNear(cut.pace[i] / before.pace[i], 2 ** -lambda, 1e-5, `${params.mode}, lambda ${lambda}: slope ratio`);
      assertNear(cut.sK[i], before.sK[i], 1e-5, 'the elasticity does not jump');
    }
  }
});

test('Figure 15: waits of 1, 2, 3, 6 and 12 months postpone 300 by 5, 8, 11, 17 and 27 months', () => {
  for (const [months, paper] of Object.entries(F15.delayMonths)) {
    const policy = { type: 'wait', waitMonths: Number(months) };
    // The figure prints whole months. Ours must be within a month of them (and within 12 percent).
    const ours = delay(BASE, {}, policy);
    assertNear(ours, paper, Math.max(1, SLOPE_TOL * paper), `wait of ${months} months`);
    const s = scenario(BASE, { policy });
    assert.equal(s.tInfinity, null, 'no finite-time infinity under a wait (footnote 13)');
    assert.equal(s.explosive, false);
    assert.equal(s.waitUnbounded, true);
    assert.equal(s.longRunPace, null);
  }
  assertMonth(scenario(BASE, { policy: { type: 'wait', waitMonths: 12 } }).t300, toYearMonth(F15.year300), '1-year wait');
});

test('Figure 15: the delay is longer than the wait, with diminishing returns', () => {
  const d = [1, 2, 3, 6, 12].map((m) => delay(BASE, {}, { type: 'wait', waitMonths: m }));
  [1, 2, 3, 6, 12].forEach((m, i) => assert.ok(d[i] > m, `wait ${m}: delay ${d[i]}`));
  for (let i = 1; i < d.length; i++) assert.ok(d[i] > d[i - 1]);
  assert.ok(d[0] / 1 > d[2] / 3 && d[2] / 3 > d[4] / 12, 'delay per month of wait falls');
});

test('Figure 15: with an infinite wait the AECI still reaches 300, in 2034', () => {
  const s = scenario(BASE, { policy: { type: 'wait', waitMonths: Infinity } });
  assert.equal(Math.floor(s.t300), F15.infiniteWaitYear);
  assert.equal(s.explosive, false);
  assert.equal(s.waitUnbounded, false);
  // Research by the January 2027 model forever: semi-endogenous growth at c lambda gK / beta.
  assertNear(s.longRunPace, (6 * 0.5 * C.GK) / s.beta, 1e-9, 'long-run pace');
});

test('Figure 15: the one-year curve flattens during 2027', () => {
  const s = scenario(BASE, { policy: { type: 'wait', waitMonths: 12 } });
  const pace = (t) => s.pace[index(s, t)];
  assert.ok(pace(2027.9) < pace(2027.02), 'slower at the end of 2027 than at its start');
  assert.ok(pace(2028.5) > pace(2027.9), 'and faster again in 2028');
});

test('a wait changes nothing before the policy date and is continuous at it', () => {
  const base = scenario(BASE);
  const wait = scenario(BASE, { policy: { type: 'wait', waitMonths: 3 } });
  const i = index(base, C.POLICY_START);
  for (let k = 0; k <= i; k++) assertNear(wait.aeci[k], base.aeci[k], 1e-9, `AECI at ${base.t[k]}`);
  assertNear(wait.pace[i], base.pace[i], 1e-4, 'pace on the policy date');
  assert.ok(wait.aeci[i + 24] < base.aeci[i + 24]);
});

test('footnote 13: under a wait the pace eventually multiplies by the feedback ratio every waiting period', () => {
  const params = { mode: 'constant', lambda: 0.25, sK: 0.75, c: 6 };
  const f = fit(params);
  const ratio = (0.25 * 0.75) / f.beta;
  assert.ok(f.beta > 0 && ratio > 1);
  const s = simulate(f, { policy: { type: 'wait', waitMonths: 6 }, tEnd: 2060, cap: Infinity, step: 1 / 48 });
  const n = s.pace.length - 1;
  assertWithin(s.pace[n] / s.pace[n - 24], ratio, 0.15, 'pace now over pace one wait ago');
  assert.equal(s.tInfinity, null);
});

test('footnote 13: when ideas get easier to find (beta < 0) a wait does not remove the singularity', () => {
  const params = { mode: 'rising', lambda: 0.1, sK0: 0.5, c: 6 };
  assert.ok(fit(params).beta < 0);
  const s = scenario(params, { policy: { type: 'wait', waitMonths: 3 } });
  assert.equal(s.explosive, true);
  assert.equal(s.waitUnbounded, false);
  assert.ok(s.tInfinity > scenario(params).tInfinity);
});

test('a freeze postpones an explosion but cannot prevent one (eq. 17)', () => {
  for (const params of [BASE, { mode: 'constant', lambda: 0.25, sK: 0.75 }, { mode: 'rising', lambda: 1, sK0: 0.75, c: 6 }]) {
    const base = scenario(params);
    const frozen = scenario(params, { policy: { type: 'freeze' } });
    assert.equal(base.explosive, true);
    assert.equal(frozen.explosive, true);
    assert.ok(frozen.tInfinity > base.tInfinity);
    assert.ok(frozen.t300 > base.t300);
  }
  const transition = scenario({ mode: 'constant', lambda: 0.5, sK: 0.75 }, { policy: { type: 'freeze' } });
  assert.equal(transition.explosive, false);
  assert.equal(transition.longRunPace, 0, 'with no input growth the semi-endogenous pace falls to zero');
});

test('a freeze and a wait together delay 300 by more than either alone', () => {
  const both = delay(BASE, {}, { type: 'freezeWait', waitMonths: 3 });
  assert.ok(both > delay(BASE, {}, { type: 'freeze' }));
  assert.ok(both > delay(BASE, {}, { type: 'wait', waitMonths: 3 }));
});

// Table D4 prints short delays in whole months and long ones in years to one decimal. Ours must be
// within 12 percent, or within three weeks where the printed value is that coarse.
const d4Close = (oursYears, paperYears, label) => {
  const tol = Math.max(SLOPE_TOL * paperYears, 0.75 / 12);
  assertNear(oursYears, paperYears, tol, `${label} (years)`);
};

for (const [sK, rows] of Object.entries(PAPER.tableD4)) {
  test(`Table D4, sK0 = ${sK}: delays from a freeze and the halving time that stops an explosion`, () => {
    for (const [lambda, cInf, c100, cHalf, rInf, r100, rHalf] of rows) {
      const cases = [
        ['constant', { mode: 'constant', lambda, sK: Number(sK) }, cInf, c100, cHalf],
        ['rising', { mode: 'rising', lambda, sK0: Number(sK), c: 6 }, rInf, r100, rHalf],
      ];
      for (const [name, params, paperInf, paper100, paperHalf] of cases) {
        const label = `${name}, sK0 ${sK}, lambda ${lambda}`;
        const base = scenario(params);
        const frozen = scenario(params, { policy: { type: 'freeze' } });
        if (paperInf == null) {
          assert.equal(base.explosive, false, `${label}: no infinity without the freeze`);
          assert.equal(frozen.explosive, false, `${label}: nor with it`);
        } else {
          d4Close(frozen.tInfinity - base.tInfinity, paperInf, `${label}: delay of infinity`);
        }
        d4Close(delay(params, {}, { type: 'freeze' }, { abovePolicyStart: 100 }) / 12, paper100, `${label}: delay of 100 points`);
        const stop = stopDecline(params);
        if (paperHalf == null) assert.equal(stop, null, `${label}: nothing to stop`);
        else d4Close(stop.halvingTime, paperHalf, `${label}: halving time`);
      }
    }
  });
}

test('Section 6: 100 points above the AECI on 1 January 2027 is about 292', () => {
  assertNear(scenario(BASE).aeciAtPolicyStart + 100, 292, 6, 'rising baseline');
  assertNear(scenario({ mode: 'constant', lambda: 0.5, sK: 0.75 }).aeciAtPolicyStart + 100, 292, 6, 'constant baseline');
});

test('at a constant elasticity the stopping decline is exact: delta = b x slope just after the cut / lambda', () => {
  const params = { mode: 'constant', lambda: 0.25, sK: 0.75, c: 6 };
  const f = fit(params);
  const cut = simulate(f, { policy: { type: 'cut', declinePct: 0 } });
  const slopeAfter = cut.pace[index(cut, C.POLICY_START)];
  assertNear(stopDecline(params).rate, (f.bTilde * slopeAfter) / 0.25, 2e-3, 'delta');
});

test('policies also apply to uneven progress', () => {
  const opts = { uneven: { slowShare: 0.1, thetaSlow: 0.5 } };
  for (const policy of [{ type: 'freeze' }, { type: 'wait', waitMonths: 3 }, { type: 'cut', declinePct: 20 }, { type: 'freezeWait', waitMonths: 3 }]) {
    const d = delay(BASE, opts, policy);
    assert.ok(d > 0, `${policy.type}: delay ${d}`);
  }
});

test('the policy date can be moved; an unknown policy type is an error', () => {
  const early = scenario(BASE, { policy: { type: 'freeze', start: 2027 } });
  const late = scenario(BASE, { policy: { type: 'freeze', start: 2027.5 } });
  assert.ok(late.t300 < early.t300);
  assert.throws(() => scenario(BASE, { policy: { type: 'pause' } }), /Unknown policy type/);
});
