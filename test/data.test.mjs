// The AECI data and the simple relationships of Sections 1 and 3.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/model.js';
import { assertMonth, assertNear, assertWithin, SLOPE_TOL } from './helpers.mjs';

const { C, PAPER } = M;

test('the module exports the agreed API', () => {
  for (const name of ['C', 'FRONTIER', 'BELOW_FRONTIER', 'PAPER']) assert.ok(M[name], name);
  for (const name of ['inputGrowth', 'horizonHours', 'formatHorizon', 'formatMonth', 'dateToT', 'tToDate', 'trendLines',
    'fit', 'simulate', 'scenario', 'feedbackRatio', 'longRun', 'delay', 'stopThreshold', 'gridCases']) {
    assert.equal(typeof M[name], 'function', name);
  }
  for (const key of ['T0', 'BREAK_T', 'POLICY_START', 'END_2028', 'PACE_2025', 'PACE_2026', 'ACCEL', 'GK', 'GL',
    'AECI_TODAY', 'T_TODAY', 'HORIZON_HOURS_AT_186']) {
    assert.equal(typeof C[key], 'number', key);
  }
  assert.equal(M.FRONTIER.length, 18);
  assert.equal(M.BELOW_FRONTIER.length, 3);
  assert.equal(C.AECI_TODAY, 186.32);
});

test('dates: decimal years round-trip and print as months', () => {
  assertNear(M.dateToT('2026-04-21'), 2026 + 110 / 365, 1e-9, '21 Apr 2026');
  assertNear(C.T0, 2026.30137, 1e-5, 'T0');
  assertNear(M.dateToT('2025-10-03'), C.BREAK_T, 1e-9, 'break date');
  assertNear(M.dateToT('2024-02-29'), 2024.1612, 1e-4, 'leap-year point');
  for (const p of M.FRONTIER) assertNear(M.dateToT(p.date), p.t, 6e-5, p.name);
  assert.equal(M.tToDate(C.T0).toISOString().slice(0, 10), '2026-04-21');
  assert.equal(M.formatMonth(2028 + 4.5 / 12), 'May 2028');
  assert.equal(M.formatMonth(2029), 'Jan 2029');
  assert.equal(M.formatMonth(null), '');
});

test('Figure 1: the slope is 15.3 before 3 Oct 2025 and 32.3 after', () => {
  const { twoSlope } = M.trendLines();
  assertWithin(twoSlope.preSlope, PAPER.data.pace2025, 0.005, 'slope before');
  assertWithin(twoSlope.postSlope, PAPER.data.pace2026, 0.005, 'slope after');
  assertNear(twoSlope.slopeRatio, PAPER.data.slopeRatio, 0.05, 'factor by which the slope rises');
  assertNear(twoSlope.hinge.rmse, PAPER.fig4.rmseOneSlopeChange, 0.02, 'RMSE of one slope change');
});

test('Figure 2: the 2026 trend line reaches 254 at the end of 2028 and 300 in June 2030', () => {
  const { pace2025, pace2026 } = M.trendLines();
  assert.equal(pace2025.slope, 15.3);
  assert.equal(pace2026.slope, 32.3);
  assert.equal(pace2025.t0, C.BREAK_T);
  assert.equal(pace2026.t0, C.T_TODAY);
  assertNear(pace2026.a0 + pace2026.slope * (C.END_2028 - pace2026.t0), PAPER.fig1.trend2026End2028, 1.5, 'trend at end-2028');
  assertMonth(pace2026.t0 + (300 - pace2026.a0) / pace2026.slope, [2030, 6], 'trend reaches 300', 1);
  assert.ok(pace2026.a0 < C.AECI_TODAY, 'the newest model lies above the trend');
});

test('Section 3.2: the average acceleration is about 0.48 a year', () => {
  const fits = M.dataFits();
  assertWithin(fits.exponential.a, PAPER.data.acceleration, 0.05, 'exponential-slope fit');
  assertWithin(fits.acceleration.all, PAPER.data.acceleration, 0.05, 'average along the free fit');
  assertNear(Math.exp(fits.exponential.a), 1.62, 0.03, 'slope growth factor a year');
  // Before and after October 2025 the paper reports 0.53 and 0.44. It does not say how they are
  // computed; the average along the free fit gives 0.51 and 0.46.
  assertWithin(fits.acceleration.before, PAPER.data.accelerationBefore, SLOPE_TOL, 'before October 2025');
  assertWithin(fits.acceleration.after, PAPER.data.accelerationAfter, SLOPE_TOL, 'after October 2025');
});

test('Figure 4: best fit a = 0.57 with a slightly negative b, RMSE 1.66 like the exponential', () => {
  const { free, exponential } = M.dataFits();
  assertNear(free.a, PAPER.fig4.bestFitA, 0.03, 'best-fit a');
  assertNear(free.bTilde, PAPER.fig4.bestFitB, 0.001, 'best-fit b');
  assertNear(free.rmse, PAPER.fig4.rmseEquation10, 0.01, 'RMSE of eq. 10');
  assertNear(exponential.rmse, PAPER.fig4.rmseExponential, 0.01, 'RMSE of the exponential');
});

test('input growth: 1.38 at sK = 0.75, 1.15 at 0.5, 1.52 at 0.9', () => {
  assertNear(M.inputGrowth(0.75), 1.38, 0.005, 'sK 0.75');
  assertNear(M.inputGrowth(0.5), 1.15, 0.005, 'sK 0.5');
  assertNear(M.inputGrowth(0.9), 1.52, 0.005, 'sK 0.9');
  assertNear(M.inputGrowth(0.3, 2, 1), 1.3, 1e-12, 'custom growth rates');
});

test('time horizon: a week at 186, doubling every 5 points, over 100,000 years at 300', () => {
  assert.equal(M.horizonHours(186), 40);
  assertNear(M.horizonHours(191) / M.horizonHours(186), 2, 1e-12, 'five points double it');
  assert.equal(M.formatHorizon(M.horizonHours(186)), 'about 1 week');
  assert.equal(M.formatHorizon(2), 'about 2 hours');
  assert.equal(M.formatHorizon(120), 'about 3 weeks');
  assert.equal(M.formatHorizon(M.horizonHours(300)), '140,000 years');
  assert.ok(M.horizonHours(300) / 2080 > PAPER.horizon.at300Years);
  // GPT-2's two seconds is 16 doublings, 80 points, below today (footnote 3).
  assertNear(Math.log2(M.horizonHours(186) * 3600 / 2), 16, 0.2, 'doublings since GPT-2');
});

test('feedback ratio and long run (eq. 1, 8, 16, 26)', () => {
  assertNear(M.feedbackRatio({ lambda: 0.5, sK: 0.75, beta: 0.25 }), 1.5, 1e-12, 'ratio');
  assertNear(M.feedbackRatio({ lambda: 0.5, sK: 0.75, theta: 0.5, beta: 0.25 }), 0.75, 1e-12, 'ratio with theta');
  assert.equal(M.feedbackRatio({ lambda: 0.5, sK: 0.75, beta: -0.1 }), Infinity);
  const constant = M.longRun({ lambda: 0.5, beta: 0.5, c: 6, mode: 'constant', sK: 0.75 });
  assertNear(constant.pace, (6 * 0.5 * M.inputGrowth(0.75)) / 0.125, 1e-9, 'eq. 8 in AECI points');
  assert.equal(M.longRun({ lambda: 0.5, beta: 0.3, mode: 'constant', sK: 0.75 }).explosive, true);
  const rising = M.longRun({ lambda: 0.5, beta: 0.6, c: 6, mode: 'rising' });
  assertNear(rising.pace, (6 * 0.5 * Math.log(5)) / 0.1, 1e-9, 'eq. 26');
  assert.equal(M.longRun({ lambda: 0.5, beta: 0.4, mode: 'rising' }).explosive, true);
  const uneven = M.longRun({ lambda: 0.5, beta: 0.4, c: 6, theta: 0.5, mode: 'rising' });
  assert.equal(uneven.explosive, false);
  assertNear(uneven.pace, (6 * 0.5 * Math.log(5)) / 0.15, 1e-9, 'eq. 16');
});
