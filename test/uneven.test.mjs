// Section 5, Appendix C and Figure 11: uneven progress across two groups of tasks.

import test from 'node:test';
import assert from 'node:assert/strict';
import { C, PAPER, fit, simulate, scenario, researchInput, longRun } from '../public/model.js';
import { assertMonth, assertNear, assertWithin, toYearMonth } from './helpers.mjs';

const BASE = { mode: 'rising', lambda: 0.5, sK0: 0.75, c: 6, sigma: 1.1 };
const F11 = PAPER.fig11;
const uneven = (slowShare, thetaSlow = 0.5, sigmaTau = 0.5) => ({ uneven: { slowShare, thetaSlow, sigmaTau } });
const POINTS_TOL = 10; // tolerance on AECI levels in Figure 11
const PEAK_TOL = 0.15; // and on its paces

test('Figure 11: with no slow tasks the AECI reaches infinity in April 2028', () => {
  const s = scenario(BASE, uneven(0));
  assert.equal(s.explosive, true);
  assertMonth(s.tInfinity, toYearMonth(F11.noSlow.tInfinity), 'date of infinity');
  assert.equal(s.aeciEnd2028, Infinity);
});

test('Figure 11: 2 percent slow tasks: 335 at the end of 2028, peak pace 6.3', () => {
  const s = scenario(BASE, { ...uneven(0.02), tEnd: 2040 });
  assert.equal(s.explosive, false);
  assert.equal(s.tInfinity, null);
  assertNear(s.aeciEnd2028, F11.slow2.end2028, POINTS_TOL, 'AECI at end-2028');
  assertWithin(s.peakPace / C.PACE_2025, F11.slow2.peakYears2025, PEAK_TOL, 'peak pace, years of 2025 progress');
  assertWithin(s.longRunPace / C.PACE_2025, F11.longRunYears2025, PEAK_TOL, 'long-run pace');
  assertNear(s.aeciEnd2028 - s.valueAt(2027), F11.slow2.gain2027and2028, POINTS_TOL, 'gain over 2027 and 2028');
  assert.ok(s.t300 < C.END_2028, 'reaches 300 by the end of 2028 (the "1 of 3" of Figure 2)');
});

test('Figure 11: 10 percent slow tasks: 290 at the end of 2028, peak pace 3.7', () => {
  const s = scenario(BASE, { ...uneven(0.1), tEnd: 2040 });
  assert.equal(s.explosive, false);
  assertNear(s.aeciEnd2028, F11.slow10.end2028, POINTS_TOL, 'AECI at end-2028');
  assertWithin(s.peakPace / C.PACE_2025, F11.slow10.peakYears2025, PEAK_TOL, 'peak pace, years of 2025 progress');
  assertWithin(s.longRunPace / C.PACE_2025, F11.longRunYears2025, PEAK_TOL, 'long-run pace');
  assert.ok(s.t300 > C.END_2028, 'does not reach 300 by the end of 2028');
});

test('Figure 11: a surge, then a slowdown towards the long-run pace of eq. 16', () => {
  for (const share of [0.02, 0.1]) {
    const s = scenario(BASE, { ...uneven(share), tEnd: 2060, cap: Infinity });
    const lr = longRun({ lambda: 0.5, beta: s.beta, c: 6, theta: 0.5, mode: 'rising' });
    assertNear(s.longRunPace, lr.pace, 1e-9, 'long run is c lambda gK / (beta - lambda theta)');
    assert.ok(s.tPeakPace > 2027 && s.tPeakPace < 2029, `peak in ${s.tPeakPace}`);
    assert.ok(s.peakPace > 1.5 * s.longRunPace);
    assertWithin(s.pace.at(-1), s.longRunPace, 0.1, `share ${share}: pace in 2060`);
    // The elasticity rises to one and theta-bar falls from one to the slow tasks' 0.5.
    assert.ok(s.sK.at(-1) > 0.99);
    assertNear(s.thetaBar.at(-1), 0.5, 0.03, 'theta-bar in 2060');
  }
});

test('both paths beat the 2026 trend line of 254 at the end of 2028', () => {
  for (const share of [0.02, 0.1]) {
    assert.ok(scenario(BASE, uneven(share)).aeciEnd2028 > PAPER.fig1.trend2026End2028);
  }
});

test('the uneven path starts on 21 April 2026 from the rising fit', () => {
  const f = fit(BASE);
  const plain = simulate(f);
  const slow = simulate(f, uneven(0.1));
  const i0 = plain.t.findIndex((t) => t >= C.T0);
  for (let i = 0; i < i0; i++) assert.equal(slow.aeci[i], plain.aeci[i]);
  assertNear(slow.aeci[i0], plain.aeci[i0], 0.01, 'first point after the start');
  assert.ok(slow.aeci.at(-1) < 400 && plain.cappedAt < slow.cappedAt);
  assert.equal(slow.beta, f.beta);
});

test('theta = 1 on the slow tasks is the rising case, for any share and sigma-tau', () => {
  const plain = scenario(BASE);
  for (const [share, sigmaTau] of [[0.02, 0.5], [0.3, 0.2], [0.6, 0.9]]) {
    const s = scenario(BASE, uneven(share, 1, sigmaTau));
    assert.equal(s.kind, 'uneven');
    assertNear(s.t300, plain.t300, 1e-7, 'date of 300');
    assertNear(s.tInfinity, plain.tInfinity, 1e-5, 'date of infinity');
    assert.equal(s.aeci.length, plain.aeci.length);
    s.aeci.forEach((a, i) => assertNear(a, plain.aeci[i], 1e-6, `AECI at ${s.t[i]}`));
  }
});

test('the nested CES of Appendix C: equal to the CES at Q = 1, with the right derivatives', () => {
  const ces = researchInput(BASE);
  for (const [share, theta, sigmaTau] of [[0.02, 0.5, 0.5], [0.1, 0.5, 0.5], [0.4, 0.1, 0.3], [0.25, 0, 0.8]]) {
    const R = researchInput(BASE, { slowShare: share, thetaSlow: theta, sigmaTau });
    const thetaFast = (1 - share * theta) / (1 - share);
    // At Q = 1 the two groups cost the same and R is the CES of Appendix B, whatever K and L are.
    for (const [k, l] of [[0, 0], [1.5, 0.4], [-2, -1], [4, 0]]) {
      const a = R(0, k, l);
      const b = ces(0, k, l);
      assertNear(a.lnR, b.lnR, 1e-10, 'lnR at Q = 1');
      assertNear(a.sK, b.sK, 1e-10, 'sK at Q = 1');
      assertNear(a.thetaBar, 1, 1e-10, 'theta-bar at Q = 1');
    }
    // Envelope theorem (eq. 14): d lnR / d lnQ = sK theta-bar and d lnR / d lnK = sK.
    for (const [q, k, l] of [[0.5, 0.3, 0.1], [3, 1, 0.5], [12, 4, 2], [-1, -0.5, -0.2], [40, 6, 3]]) {
      const h = 1e-5;
      const at = R(q, k, l);
      assertNear((R(q + h, k, l).lnR - R(q - h, k, l).lnR) / (2 * h), at.sK * at.thetaBar, 1e-6, `d lnR / d lnQ at q = ${q}`);
      assertNear((R(q, k + h, l).lnR - R(q, k - h, l).lnR) / (2 * h), at.sK, 1e-6, `d lnR / d lnK at q = ${q}`);
      assert.ok(at.thetaBar <= thetaFast + 1e-12 && at.thetaBar >= theta - 1e-12);
      assert.ok(at.lnR <= ces(q, k, l).lnR + 1e-9 || theta > 1, 'slow tasks cannot raise R when Q > 1 on average');
    }
    // In the long run spending moves to the slow group: sK -> 1 and theta-bar -> theta.
    // (With theta = 0 the slow tasks never get cheaper for AI, so their elasticity rises only with K / L.)
    const far = R(4000, 10, 4);
    if (theta > 0) {
      assertNear(far.sK, 1, 1e-3, 'sK in the long run');
      assertNear(far.thetaBar, theta, 0.02, 'theta-bar in the long run');
    }
  }
});

/** Maximum of a concave function on (0, 1) by golden-section search. */
function maximise(fn) {
  const g = (Math.sqrt(5) - 1) / 2;
  let lo = 1e-12;
  let hi = 1 - 1e-12;
  let x1 = hi - g * (hi - lo);
  let x2 = lo + g * (hi - lo);
  let f1 = fn(x1);
  let f2 = fn(x2);
  for (let i = 0; i < 80; i++) {
    if (f1 < f2) {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + g * (hi - lo);
      f2 = fn(x2);
    } else {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - g * (hi - lo);
      f1 = fn(x1);
    }
  }
  return Math.max(f1, f2);
}

test('the cost dual gives the same R as maximising eq. 27 over the split of K and L directly', () => {
  const sK0 = 0.75;
  const sigma = 1.1;
  const rho = 1 - 1 / sigma;
  for (const [pi1, theta1, sigmaTau] of [[0.02, 0.5, 0.5], [0.1, 0.5, 0.5], [0.3, 0.2, 0.7]]) {
    const theta2 = (1 - pi1 * theta1) / (1 - pi1);
    const power = (sigmaTau - 1) / sigmaTau;
    // ln R of eq. 27 with the lab's best split, in units where K0^rho = sK0 / (1 - sK0) and L0 = 1.
    const primal = (q, dK, dL) => {
      const K = Math.exp(Math.log(sK0 / (1 - sK0)) / rho + dK);
      const L = Math.exp(dL);
      const group = (theta, k, l) => ((Math.exp(theta * q) * k) ** rho + l ** rho) ** (1 / rho);
      const total = (a, b) =>
        Math.log(pi1 ** (1 / sigmaTau) * group(theta1, a * K, b * L) ** power
          + (1 - pi1) ** (1 / sigmaTau) * group(theta2, (1 - a) * K, (1 - b) * L) ** power) / power;
      return maximise((a) => maximise((b) => total(a, b)));
    };
    const dual = researchInput(BASE, { slowShare: pi1, thetaSlow: theta1, sigmaTau });
    const zero = primal(0, 0, 0);
    for (const [q, dK, dL] of [[0, 0, 0], [0, 1, 0.3], [1, 0.5, 0.2], [4, 1.5, 0.6], [10, 3, 1.2], [-1.5, -2, -1]]) {
      assertNear(dual(q, dK, dL).lnR, primal(q, dK, dL) - zero, 1e-6, `share ${pi1}, theta ${theta1}: lnR at q = ${q}`);
    }
  }
});

test('eq. 15: growth explodes if and only if lambda theta > beta', () => {
  const { beta } = fit(BASE); // about 0.40, so the threshold theta is about 0.81
  const below = scenario(BASE, uneven(0.1, beta / 0.5 - 0.05));
  const above = scenario(BASE, uneven(0.1, beta / 0.5 + 0.05));
  assert.equal(below.explosive, false);
  assert.equal(below.tInfinity, null);
  assert.ok(Number.isFinite(below.longRunPace));
  assert.equal(above.explosive, true);
  assert.equal(above.longRunPace, Infinity);
  assert.ok(above.tInfinity > scenario(BASE).tInfinity, 'later than with no slow tasks');
});

test('Figure 12: at theta = 0.75 every case reaches 300 by October 2029; a low theta and a high lambda push it into the 2030s', () => {
  for (const share of [0.02, 0.1]) {
    for (let lambda = 0.05; lambda <= 1.0001; lambda += 0.05) {
      const s = scenario({ ...BASE, lambda }, uneven(share, 0.75));
      assert.ok(s.t300 < 2029 + 10 / 12, `share ${share}, lambda ${lambda}: ${s.t300}`);
    }
    assert.ok(scenario({ ...BASE, lambda: 1 }, uneven(share, 0.25)).t300 > 2030);
  }
});

test('a larger slow share, or a lower theta, slows the path', () => {
  const end = (share, theta) => scenario(BASE, uneven(share, theta)).aeciEnd2028;
  assert.ok(end(0.02, 0.5) > end(0.05, 0.5) && end(0.05, 0.5) > end(0.1, 0.5) && end(0.1, 0.5) > end(0.3, 0.5));
  assert.ok(end(0.1, 0.7) > end(0.1, 0.5) && end(0.1, 0.5) > end(0.1, 0.2));
});

test('the published numbers for the dashed "hardest tasks" line are exposed, not simulated', () => {
  assert.deepEqual(F11.hardest2, { end2028: 260, peakYears2025: 3.5, t300Year: 2030 });
});
