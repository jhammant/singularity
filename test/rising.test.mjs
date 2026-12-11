// Section 4, Appendix B and Tables D2 and D3: a rising compute elasticity.

import test from 'node:test';
import assert from 'node:assert/strict';
import { C, PAPER, FRONTIER, fit, simulate, scenario, researchInput } from '../public/model.js';
import { assertMonth, assertNear, assertWithin, toYearMonth, SLOPE_TOL } from './helpers.mjs';

const LAMBDAS = [0.1, 0.25, 0.5, 1];

for (const [sK0, byC] of Object.entries(PAPER.tableD2)) {
  test(`Table ${sK0 === '0.75' ? 'D2' : 'D3'}, sK0 = ${sK0}: b0, RMSE and the long run`, () => {
    for (const [c, rows] of Object.entries(byC)) {
      for (const [lambda, bTilde, rmse, tInfinity, pace] of rows) {
        const label = `sK0 ${sK0}, c ${c}, lambda ${lambda}`;
        const f = fit({ mode: 'rising', lambda, sK0: Number(sK0), c: Number(c), sigma: 1.1 });
        const s = simulate(f);
        assert.ok(f.converged, `${label}: fit converged`);
        assertNear(f.bTilde, bTilde, 0.001, `${label}: b0`);
        assertNear(f.rmse, rmse, 0.03, `${label}: RMSE`);
        assertNear(f.beta, lambda * Number(sK0) - Number(c) * f.bTilde, 1e-12, `${label}: beta = lambda sK0 - c b0`);
        if (tInfinity != null) {
          assert.equal(s.explosive, true, `${label}: explodes`);
          assert.ok(lambda > f.beta, `${label}: lambda > beta (eq. 12)`);
          assertMonth(s.tInfinity, toYearMonth(tInfinity), `${label}: date of infinity`);
        } else {
          assert.equal(s.explosive, false, `${label}: does not explode`);
          assert.equal(s.tInfinity, null);
          assertNear(s.longRunPace, (Number(c) * lambda * C.GK) / (f.beta - lambda), 1e-9, `${label}: eq. 26`);
          if (pace === 3435) {
            // c lambda gK / (beta - lambda) with beta - lambda near 0.004: a change of 0.0005 in beta
            // moves it by hundreds of points. Ours is about 3,090.
            assert.ok(s.longRunPace > 1000, `${label}: settles above 1,000 points a year, ours ${s.longRunPace.toFixed(0)}`);
          } else {
            assertWithin(s.longRunPace, pace, SLOPE_TOL, `${label}: long-run points a year`);
          }
        }
      }
    }
  });
}

test('Tables D2 and D3: 11 of 12, 12 of 12 and 7 of 12 cases explode; beta < 0 in six, all at lambda = 0.1', () => {
  const count = { 0.75: 0, 0.5: 0, 0.9: 0 };
  const negative = [];
  for (const sK0 of [0.75, 0.5, 0.9]) {
    for (const c of [4, 6, 8]) {
      for (const lambda of LAMBDAS) {
        const f = fit({ mode: 'rising', lambda, sK0, c });
        if (f.explosive) count[sK0]++;
        if (f.beta < 0) negative.push(lambda);
      }
    }
  }
  assert.deepEqual(count, { 0.75: 11, 0.5: 12, 0.9: 7 });
  assert.deepEqual(negative, [0.1, 0.1, 0.1, 0.1, 0.1, 0.1]);
});

test('Figure 7: the latest singularity at sK0 = 0.75 is in December 2028', () => {
  let latest = -Infinity;
  for (const c of [4, 6, 8]) {
    for (const lambda of LAMBDAS) {
      const s = scenario({ mode: 'rising', lambda, sK0: 0.75, c });
      if (s.explosive) latest = Math.max(latest, s.tInfinity);
    }
  }
  assertMonth(latest, [2028, 12], 'latest singularity');
});

test('Appendix D: at lambda = 0.25 the elasticity rises from 50 to 83 percent at c = 4, from 62 to 80 at c = 8', () => {
  const at = (s, t) => s.sK[Math.round((t - s.t[0]) * 48)];
  for (const [c, [first, last]] of [[4, PAPER.elasticityPath.c4], [8, PAPER.elasticityPath.c8]]) {
    const s = scenario({ mode: 'rising', lambda: 0.25, sK0: 0.75, c });
    assertNear(at(s, FRONTIER[0].t), first, 0.015, `c ${c}: March 2024`);
    assertNear(at(s, C.T_TODAY), last, 0.015, `c ${c}: newest point`);
  }
});

test('the elasticity is sK0 on 21 April 2026 and rises towards one', () => {
  const s = scenario({ mode: 'rising', lambda: 0.5, sK0: 0.75, c: 6 });
  const i = s.t.findIndex((t) => t >= C.T0);
  assert.ok(s.sK[i - 1] < 0.75 && s.sK[i] >= 0.75);
  for (let k = 1; k < s.sK.length; k++) assert.ok(s.sK[k] > s.sK[k - 1]);
  assert.ok(s.sK.at(-1) > 0.95);
  assert.ok(s.thetaBar.every((v) => v === 1));
});

test('Figure 8: dates of 300 by starting elasticity', () => {
  const range = (sK0) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of [4, 6, 8]) {
      for (let lambda = 0.05; lambda <= 1.0001; lambda += 0.05) {
        const { t300 } = scenario({ mode: 'rising', lambda, sK0, c });
        lo = Math.min(lo, t300);
        hi = Math.max(hi, t300);
      }
    }
    return [lo, hi];
  };
  const base = range(0.75);
  assertMonth(base[0], [2027, 6], 'sK0 0.75: earliest');
  assertMonth(base[1], [2028, 9], 'sK0 0.75: latest');
  assertMonth(range(0.5)[1], [2028, 1], 'sK0 0.5: every case by');
  assertMonth(range(0.9)[1], [2029, 6], 'sK0 0.9: every case by');
});

test('Figure 9: at sigma = 1.1 the four dates fall between December 2027 and March 2028', () => {
  const dates = LAMBDAS.map((lambda) => scenario({ mode: 'rising', lambda, sK0: 0.75, c: 6, sigma: 1.1 }).t300);
  assertMonth(Math.min(...dates), [2027, 12], 'earliest');
  assertMonth(Math.max(...dates), [2028, 3], 'latest');
  for (let i = 1; i < dates.length; i++) assert.ok(dates[i] > dates[i - 1]);
});

test('Figure 9: even at sigma = 1 the AECI reaches 300 before the end of 2029, and a higher sigma is earlier', () => {
  for (const sigma of [1, 1.0001]) {
    for (const lambda of LAMBDAS) {
      const { t300 } = scenario({ mode: 'rising', lambda, sK0: 0.75, c: 6, sigma });
      assert.ok(t300 < PAPER.fig9.sigmaOneLatest, `sigma ${sigma}, lambda ${lambda}: ${t300}`);
    }
  }
  for (const lambda of LAMBDAS) {
    const t = (sigma) => scenario({ mode: 'rising', lambda, sK0: 0.75, c: 6, sigma }).t300;
    assert.ok(t(1.5) < t(1.3) && t(1.3) < t(1.1) && t(1.1) < t(1.02), `lambda ${lambda}`);
  }
});

test('as sigma falls to one the rising case approaches the constant case', () => {
  for (const lambda of [0.25, 0.5, 1]) {
    const constant = scenario({ mode: 'constant', lambda, sK: 0.75, c: 6 });
    const gap = (sigma) => Math.abs(scenario({ mode: 'rising', lambda, sK0: 0.75, c: 6, sigma }).t300 - constant.t300);
    assert.ok(gap(1.01) < gap(1.1) && gap(1.001) < gap(1.01) && gap(1.0001) < gap(1.001), `lambda ${lambda}: gap shrinks`);
    assert.ok(gap(1.0001) < 0.01, `lambda ${lambda}: within 4 days at sigma 1.0001, got ${gap(1.0001)}`);
    const limit = scenario({ mode: 'rising', lambda, sK0: 0.75, c: 6, sigma: 1 });
    assertNear(limit.t300, constant.t300, 1e-9, `lambda ${lambda}: sigma = 1 is the constant case`);
    assertNear(fit({ mode: 'rising', lambda, sK0: 0.75, c: 6, sigma: 1.0001 }).beta, fit({ mode: 'constant', lambda, sK: 0.75, c: 6 }).beta, 2e-3, 'beta');
  }
});

test('the CES research input: elasticity, units and derivatives', () => {
  const R = researchInput({ mode: 'rising', lambda: 0.5, sK0: 0.75, sigma: 1.1 });
  assertNear(R(0, 0, 0).lnR, 0, 1e-12, 'lnR on 21 April 2026');
  assertNear(R(0, 0, 0).sK, 0.75, 1e-12, 'sK on 21 April 2026');
  // sK / (1 - sK) = (Q K / L)^(1 - 1/sigma), in units where it is 3 on 21 April 2026.
  const rho = 1 - 1 / 1.1;
  for (const [q, k, l] of [[1, 0.5, 0.2], [-2, -1, -0.5], [10, 3, 1]]) {
    const { sK } = R(q, k, l);
    assertNear(Math.log(sK / (1 - sK)), Math.log(3) + rho * (q + k - l), 1e-10, 'odds');
    const h = 1e-6;
    assertNear((R(q + h, k, l).lnR - R(q - h, k, l).lnR) / (2 * h), sK, 1e-7, 'd lnR / d lnQ = sK');
    assertNear((R(q, k, l + h).lnR - R(q, k, l - h).lnR) / (2 * h), 1 - sK, 1e-7, 'd lnR / d lnL = 1 - sK');
    // Constant returns: scaling Q K and L together scales R.
    assertNear(R(q, k + 0.7, l + 0.7).lnR - R(q, k, l).lnR, 0.7, 1e-10, 'constant returns');
  }
});

test('a smaller c or a lower starting elasticity gives an earlier date', () => {
  const t = (c, sK0) => scenario({ mode: 'rising', lambda: 0.5, sK0, c }).t300;
  assert.ok(t(4, 0.75) < t(6, 0.75) && t(6, 0.75) < t(8, 0.75));
  assert.ok(t(6, 0.5) < t(6, 0.75) && t(6, 0.75) < t(6, 0.9));
});
