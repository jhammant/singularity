// Shared assertions. Tolerances are the ones set for this suite: dates within 3 months, slopes within
// 12 percent, shares within 6 percentage points. Each failure message shows the paper's value and ours.

import assert from 'node:assert/strict';
import { formatMonth } from '../public/model.js';

export const DATE_TOL_MONTHS = 3;
export const SLOPE_TOL = 0.12;
export const SHARE_TOL = 0.06;

/** Months between decimal year t and the calendar month (year, month): zero if t falls inside it. */
export function monthsFrom(t, year, month) {
  const start = year + (month - 1) / 12;
  const end = year + month / 12;
  if (t >= start && t < end) return 0;
  return (t < start ? start - t : t - end) * 12;
}

/** The paper prints a date as a month. Ours must fall within `tol` months of that month. */
export function assertMonth(t, [year, month], label, tol = DATE_TOL_MONTHS) {
  assert.ok(t != null && Number.isFinite(t), `${label}: expected a date, got ${t}`);
  const off = monthsFrom(t, year, month);
  assert.ok(off <= tol, `${label}: paper ${year}-${String(month).padStart(2, '0')}, ours ${formatMonth(t)} (${t.toFixed(3)}), ${off.toFixed(1)} months off`);
}

export function assertWithin(actual, expected, relTol, label) {
  const rel = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(rel <= relTol, `${label}: paper ${expected}, ours ${Number(actual).toPrecision(5)} (${(rel * 100).toFixed(1)}% off, tolerance ${relTol * 100}%)`);
}

export function assertNear(actual, expected, absTol, label) {
  assert.ok(Math.abs(actual - expected) <= absTol, `${label}: paper ${expected}, ours ${Number(actual).toPrecision(5)} (tolerance ${absTol})`);
}

/** A decimal year from PAPER (the middle of a month) back to [year, month]. */
export function toYearMonth(t) {
  const year = Math.floor(t);
  return [year, Math.floor((t - year) * 12) + 1];
}
