// Section 3 and Table D1: a constant compute elasticity.

import test from 'node:test';
import assert from 'node:assert/strict';
import { C, PAPER, fit, simulate, scenario, closedForm } from '../public/model.js';
import { assertMonth, assertNear, assertWithin, toYearMonth, SLOPE_TOL } from './helpers.mjs';

for (const [sK, rows] of Object.entries(PAPER.tableD1)) {
  test(`Table D1, sK = ${sK}: b, RMSE and the long run`, () => {
    for (const [lambda, a, bTilde, rmse, tInfinity, pace] of rows) {
      const label = `sK ${sK}, lambda ${lambda}`;
      const f = fit({ mode: 'constant', lambda, sK: Number(sK) });
      const s = simulate(f);
      assert.ok(f.converged, `${label}: fit converged`);
      assertNear(f.a, a, 0.006, `${label}: a`);
      assertNear(f.bTilde, bTilde, 0.001, `${label}: b`);
      assertNear(f.rmse, rmse, 0.03, `${label}: RMSE`);
      if (tInfinity != null) {
        assert.equal(s.explosive, true, `${label}: explodes`);
        assert.equal(s.longRunPace, Infinity);
        assertMonth(s.tInfinity, toYearMonth(tInfinity), `${label}: date of infinity`);
      } else {
        assert.equal(s.explosive, false, `${label}: does not explode`);
        assert.equal(s.tInfinity, null);
        assertWithin(s.longRunPace, pace, SLOPE_TOL, `${label}: long-run points a year`);
        assertNear(s.longRunPace, -f.a / f.bTilde, 1e-9, `${label}: equals -a / b`);
      }
    }
  });
}

test('Table D1: at lambda = 0.5 the pace settles at 5.2 years of 2025 progress a year', () => {
  const f = fit({ mode: 'constant', lambda: 0.5, sK: 0.75 });
  assertWithin(f.longRunPace / C.PACE_2025, PAPER.fig5.lambdaHalfYears2025, SLOPE_TOL, 'years of 2025 progress');
});

test('Section 3.2: b changes sign near lambda = 0.35 at sK = 0.75', () => {
  let lo = 0.1;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    if (fit({ mode: 'constant', lambda: mid, sK: 0.75 }).bTilde > 0) lo = mid;
    else hi = mid;
  }
  assertNear(lo, PAPER.fig5.thresholdLambda, 0.03, 'threshold lambda');
  assert.equal(fit({ mode: 'constant', lambda: lo - 0.01, sK: 0.75 }).explosive, true);
  assert.equal(fit({ mode: 'constant', lambda: lo + 0.01, sK: 0.75 }).explosive, false);
});

test('Figure 6: the AECI reaches 300 between November 2027 and February 2030', () => {
  let earliest = Infinity;
  let latest = -Infinity;
  for (let sK = 0.5; sK <= 1.0001; sK += 0.05) {
    for (let lambda = 0; lambda <= 1.0001; lambda += 0.05) {
      const { t300 } = scenario({ mode: 'constant', lambda, sK });
      assert.ok(Number.isFinite(t300), `sK ${sK}, lambda ${lambda}`);
      earliest = Math.min(earliest, t300);
      latest = Math.max(latest, t300);
    }
  }
  assertMonth(earliest, [2027, 11], 'earliest date');
  assertMonth(latest, [2030, 2], 'latest date');
  // "Even the slowest case is a few months ahead of the 2026 trend line."
  assert.ok(latest < PAPER.fig1.trend2026T300);
});

test('a higher lambda or sK gives a later date', () => {
  const t = (lambda, sK) => scenario({ mode: 'constant', lambda, sK }).t300;
  assert.ok(t(0.25, 0.75) < t(0.5, 0.75) && t(0.5, 0.75) < t(1, 0.75));
  assert.ok(t(0.5, 0.5) < t(0.5, 0.75) && t(0.5, 0.75) < t(0.5, 0.9));
});

test('the closed form of eq. 10 matches the integrator to 0.05 points', () => {
  for (const sK of [0.5, 0.75, 0.9]) {
    for (const lambda of [0.1, 0.25, 0.5, 1]) {
      const f = fit({ mode: 'constant', lambda, sK });
      const s = simulate(f, { tEnd: 2031, cap: 400 });
      let worst = 0;
      s.t.forEach((t, i) => {
        worst = Math.max(worst, Math.abs(s.aeci[i] - closedForm(f, t)));
      });
      assert.ok(s.t.length > 100);
      assert.ok(worst < 0.05, `sK ${sK}, lambda ${lambda}: worst gap ${worst.toExponential(2)} points`);
      // The dates agree too.
      if (s.explosive) {
        const exact = C.T0 + Math.log(1 + f.a / (f.bTilde * f.D0)) / f.a;
        assertNear(s.tInfinity, exact, 1e-6, `sK ${sK}, lambda ${lambda}: date of infinity (footnote 8)`);
      }
    }
  }
});

test('the scale factor c does not matter at a constant elasticity', () => {
  const a = fit({ mode: 'constant', lambda: 0.5, sK: 0.75, c: 4 });
  const b = fit({ mode: 'constant', lambda: 0.5, sK: 0.75, c: 8 });
  assertNear(a.bTilde, b.bTilde, 1e-7, 'b');
  assertNear(simulate(a).t300, simulate(b).t300, 1e-5, 'date of 300');
  assertNear(a.beta, 0.5 * 0.75 - 4 * a.bTilde, 1e-12, 'beta = lambda sK - c b');
});
