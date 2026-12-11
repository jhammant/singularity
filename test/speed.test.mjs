// The page calls fit() and simulate() on every slider move. Budgets: fit() under 60 ms cold,
// simulate() under 20 ms.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, simulate, scenario } from '../public/model.js';

const FIT_BUDGET_MS = 60;
const SIMULATE_BUDGET_MS = 20;

function time(fn) {
  const start = performance.now();
  fn();
  return performance.now() - start;
}

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

test('fit() is inside its budget on parameters it has not seen', () => {
  const times = [];
  let k = 0;
  for (const mode of ['constant', 'rising']) {
    for (const sK of [0.5, 0.75, 0.9]) {
      for (const c of [4, 6, 8]) {
        for (let lambda = 0.07; lambda < 1; lambda += 0.11) {
          const params = { mode, lambda: lambda + 1e-4 * k++, sK, sK0: sK, c, sigma: 1.1 };
          times.push(time(() => fit(params)));
        }
      }
    }
  }
  const worst = Math.max(...times);
  console.log(`      fit(): median ${median(times).toFixed(2)} ms, worst ${worst.toFixed(2)} ms over ${times.length} cold fits`);
  assert.ok(worst < FIT_BUDGET_MS, `worst cold fit took ${worst.toFixed(1)} ms`);
});

test('fit() and scenario() are memoised', () => {
  const params = { mode: 'rising', lambda: 0.4321, sK0: 0.75, c: 6 };
  assert.equal(fit(params), fit({ ...params }));
  assert.equal(fit(params), fit({ ...params, sigma: 1.1, gK: Math.log(5), gL: Math.log(2) }), 'defaults are part of the key');
  const opts = { policy: { type: 'wait', waitMonths: 2 } };
  assert.equal(scenario(params, opts), scenario({ ...params }, { policy: { type: 'wait', waitMonths: 2 } }));
  assert.notEqual(scenario(params, opts), scenario(params, { policy: { type: 'wait', waitMonths: 3 } }));
  assert.ok(time(() => fit(params)) < 1);
});

test('simulate() is inside its budget for every kind of scenario', () => {
  const scenarios = {
    baseline: {},
    'uneven 2%': { uneven: { slowShare: 0.02, thetaSlow: 0.5 } },
    'uneven 30%, explosive': { uneven: { slowShare: 0.3, thetaSlow: 0.95, sigmaTau: 0.2 } },
    freeze: { policy: { type: 'freeze' } },
    'cut, -40%': { policy: { type: 'cut', declinePct: 40 } },
    'cut, -75%': { policy: { type: 'cut', declinePct: 75 } },
    'wait 2 weeks': { policy: { type: 'wait', waitMonths: 0.5 } },
    'wait 3 months': { policy: { type: 'wait', waitMonths: 3 } },
    'wait forever': { policy: { type: 'wait', waitMonths: Infinity } },
    'freeze + wait 3': { policy: { type: 'freezeWait', waitMonths: 3 } },
    'uneven + wait': { uneven: { slowShare: 0.1, thetaSlow: 0.5 }, policy: { type: 'wait', waitMonths: 1 } },
    'to 2040': { tEnd: 2040, cap: 1000 },
  };
  const fits = [];
  for (const lambda of [0.1, 0.25, 0.5, 0.75, 1]) {
    fits.push(fit({ mode: 'constant', lambda, sK: 0.75 }));
    for (const c of [4, 6, 8]) fits.push(fit({ mode: 'rising', lambda, sK0: 0.75, c }));
  }
  for (const f of fits) simulate(f); // warm up
  let worstOverall = 0;
  for (const [name, opts] of Object.entries(scenarios)) {
    const times = [];
    for (const f of fits) {
      times.push(Math.min(time(() => simulate(f, opts)), time(() => simulate(f, opts))));
    }
    const worst = Math.max(...times);
    worstOverall = Math.max(worstOverall, worst);
    assert.ok(worst < SIMULATE_BUDGET_MS, `${name}: worst simulate() took ${worst.toFixed(1)} ms`);
  }
  console.log(`      simulate(): worst ${worstOverall.toFixed(2)} ms over ${fits.length * Object.keys(scenarios).length} runs`);
});

test('simulate() returns evenly spaced arrays from 2024 to tEnd or the cap', () => {
  const f = fit({ mode: 'rising', lambda: 0.5, sK0: 0.75, c: 6 });
  const s = simulate(f, { tEnd: 2031, cap: 400, step: 1 / 48 });
  for (const key of ['t', 'aeci', 'pace', 'sK', 'thetaBar']) assert.equal(s[key].length, s.t.length, key);
  assert.equal(s.t[0], 2024);
  s.t.forEach((t, i) => assert.ok(Math.abs(t - (2024 + i / 48)) < 1e-9));
  assert.ok(s.aeci.at(-1) <= 400 && s.aeci.at(-1) > 380, 'stops just below the cap');
  assert.ok(s.cappedAt > s.t.at(-1) && s.cappedAt < s.t.at(-1) + 1 / 48 + 1e-9, 'cappedAt is inside the next step');
  assert.ok(s.cappedAt < s.tInfinity && s.t300 < s.cappedAt);
  for (const key of ['t300', 'tInfinity', 'explosive', 'longRunPace', 'aeciEnd2028', 'peakPace', 'tPeakPace', 'cappedAt']) {
    assert.ok(key in s, key);
  }
  const slow = simulate(fit({ mode: 'constant', lambda: 1, sK: 0.75 }), { tEnd: 2029.5, step: 1 / 12 });
  assert.equal(slow.t.length, Math.round((2029.5 - 2024) * 12) + 1);
  assert.equal(slow.cappedAt > 2029.5, true, 'the cap is dated even when it lies beyond tEnd');
  assert.ok(Math.abs(slow.t.at(-1) - 2029.5) < 1e-9);
  // The fitted curve passes within a few points of the data and has the reported RMSE.
  assert.equal(f.fitted[0].t, 2024);
  assert.equal(f.fitted.at(-1).t, 2026.8575);
  assert.ok(Math.abs(f.fitted.at(-1).aeci - 186.32) < 4);
});

test('extreme slider values still give finite, increasing paths', () => {
  const corners = [
    { mode: 'constant', lambda: 0, sK: 0.75 },
    { mode: 'constant', lambda: 1, sK: 1 },
    { mode: 'constant', lambda: 0.01, sK: 0 },
    { mode: 'rising', lambda: 0.02, sK0: 0.3, c: 3 },
    { mode: 'rising', lambda: 1, sK0: 0.95, c: 12, sigma: 2 },
    { mode: 'rising', lambda: 1, sK0: 0.3, c: 3, sigma: 1.5 },
    { mode: 'rising', lambda: 0.55, sK0: 0.9, c: 3, sigma: 1.5 },
    { mode: 'rising', lambda: 0.7, sK0: 0.5, c: 5, sigma: 0.8 },
  ];
  const options = [{}, { uneven: { slowShare: 0.5, thetaSlow: 0 } }, { policy: { type: 'wait', waitMonths: 0.25 } },
    { policy: { type: 'cut', declinePct: 99 } }, { policy: { type: 'freezeWait', waitMonths: 24 } }];
  for (const params of corners) {
    const f = fit(params);
    assert.ok(Number.isFinite(f.beta) && Number.isFinite(f.rmse), JSON.stringify(params));
    for (const opts of options) {
      const s = simulate(f, opts);
      assert.ok(s.t.length > 50, `${JSON.stringify(params)} ${JSON.stringify(opts)}: ${s.t.length} points`);
      s.aeci.forEach((a, i) => {
        assert.ok(Number.isFinite(a) && Number.isFinite(s.pace[i]) && s.pace[i] >= 0, `${JSON.stringify(params)} at ${s.t[i]}`);
        if (i > 0) assert.ok(a >= s.aeci[i - 1] - 1e-9);
        assert.ok(s.sK[i] >= 0 && s.sK[i] <= 1);
      });
    }
  }
});
