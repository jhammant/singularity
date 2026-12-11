// Figure 2 and Table 1: the 216 cases, and the grid.json that the page loads.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PAPER, gridCases, formatMonth } from '../public/model.js';
import { buildGrid, serialise, GRID_PATH } from '../tools/build-grid.mjs';
import { assertMonth, assertNear, assertWithin, toYearMonth, SHARE_TOL, SLOPE_TOL } from './helpers.mjs';

const grid = buildGrid();
const { summary } = grid;

test('the grid has 108 constant and 108 rising cases, with lambda covering [0.1, 1]', () => {
  const cases = gridCases();
  assert.equal(cases.length, 216);
  const constant = cases.filter((x) => x.mode === 'constant');
  const rising = cases.filter((x) => x.mode === 'rising');
  assert.equal(constant.length, 108);
  assert.equal(rising.length, 108);
  assert.equal(new Set(constant.map((x) => x.lambda)).size, 36);
  assert.equal(new Set(rising.map((x) => x.lambda)).size, 12);
  assert.deepEqual([...new Set(constant.map((x) => x.sK))], [0.5, 0.75, 0.9]);
  assert.deepEqual([...new Set(rising.map((x) => x.sK0))], [0.5, 0.75, 0.9]);
  assert.deepEqual([...new Set(rising.map((x) => x.c))], [4, 6, 8]);
  assert.ok(constant.every((x) => x.c === 6));
  for (const x of cases) assert.ok(x.lambda > 0.1 && x.lambda < 1);
  const mean = (list) => list.reduce((s, x) => s + x.lambda, 0) / list.length;
  assertNear(mean(constant), 0.55, 1e-12, 'mean lambda, constant');
  assertNear(mean(rising), 0.55, 1e-12, 'mean lambda, rising');
});

test('Figure 2: shares of cases at 300 by the end of 2028 are 44, 94 and 69 percent', () => {
  assertNear(summary.constant.share2028, PAPER.fig2.constant.share2028, SHARE_TOL, 'constant');
  assertNear(summary.rising.share2028, PAPER.fig2.rising.share2028, SHARE_TOL, 'rising');
  assertNear(summary.all.share2028, PAPER.fig2.all.share2028, SHARE_TOL, 'all');
});

test('Figure 2: median dates of 300 are February 2029, January 2028 and June 2028', () => {
  assertMonth(summary.constant.median300, toYearMonth(PAPER.fig2.constant.median300), 'constant');
  assertMonth(summary.rising.median300, toYearMonth(PAPER.fig2.rising.median300), 'rising');
  assertMonth(summary.all.median300, toYearMonth(PAPER.fig2.all.median300), 'all');
});

test('Section 4: growth explodes in 82 percent of the rising cases', () => {
  assertNear(summary.rising.shareExplosive, PAPER.fig2.rising.shareExplosive, SHARE_TOL, 'rising');
});

test('Table 1: share of cases at 300 by the end of 2028 under each policy', () => {
  for (const name of ['wait1', 'wait2', 'wait3', 'freeze', 'freezeWait3']) {
    assertNear(summary.policies[name].share2028, PAPER.table1[name].share2028, SHARE_TOL, name);
  }
  const shares = ['wait1', 'wait2', 'wait3'].map((name) => summary.policies[name].share2028);
  assert.ok(summary.all.share2028 > shares[0] && shares[0] > shares[1] && shares[1] > shares[2]);
});

test('Table 1: median delays in months, over all cases', () => {
  for (const name of ['wait1', 'wait2', 'wait3', 'freeze', 'freezeWait3']) {
    assertWithin(summary.policies[name].medianDelayAll, PAPER.table1[name].all, SLOPE_TOL, name);
  }
});

test('Table 1: median delays in the explosive and the transition cases', () => {
  for (const name of ['wait1', 'wait2', 'wait3', 'freeze', 'freezeWait3']) {
    assertWithin(summary.policies[name].medianDelayExplosive, PAPER.table1[name].explosive, SLOPE_TOL, `${name}, explosive`);
    assertWithin(summary.policies[name].medianDelayTransition, PAPER.table1[name].transition, SLOPE_TOL, `${name}, transition`);
  }
  // "In the explosive cases, a 1-month wait delays reaching 300 by as much as freezing ... forever."
  assertNear(summary.policies.wait1.medianDelayExplosive, summary.policies.freeze.medianDelayExplosive, 0.5, 'wait 1 vs freeze');
});

test('pacing that starts later: the January 2027 column is Table 1, and every policy does less from a later start', () => {
  const { byStart } = summary;
  assert.deepEqual(byStart.map((x) => x.start), [2027, 2027.5, 2028]);
  for (const name of ['freeze', 'wait3', 'freezeWait3']) {
    assert.equal(byStart[0].share2028[name], summary.policies[name].share2028, `${name}: the first column is the paper's experiment`);
    assert.ok(byStart[0].share2028[name] < byStart[1].share2028[name] && byStart[1].share2028[name] < byStart[2].share2028[name], `${name} rises with the start date`);
    for (const x of byStart) assert.ok(x.share2028[name] <= summary.all.share2028 + 1e-9, `${name}: pacing never adds cases`);
  }
  // Cases of 216 at 300 by the end of 2028, from our own runs (there is nothing in the paper to compare with).
  const expected = { freeze: [90, 112, 131], wait3: [85, 97, 114], freezeWait3: [43, 76, 105] };
  for (const [name, counts] of Object.entries(expected)) {
    counts.forEach((n, i) => assertNear(byStart[i].share2028[name] * 216, n, 3, `${name} from ${byStart[i].start}, cases`));
  }
});

test('pacing that starts later: the decline that stops the explosion rises, and more cases are past infinity', () => {
  const stops = summary.byStart.map((x) => x.stop);
  for (const s of stops) assert.equal(s.explosive, 121);
  [0, 10, 36].forEach((n, i) => assertNear(stops[i].pastInfinity, n, 2, `past infinity, start ${i}`));
  [68, 90.5, 95].forEach((pct, i) => assertNear(stops[i].medianPct, pct, 3, `median decline among the rest, start ${i}`));
  [68, 94, 100].forEach((pct, i) => assertNear(stops[i].medianPctAll, pct, 3, `median decline over all explosive cases, start ${i}`));
  assert.equal(stops[0].medianPct, stops[0].medianPctAll, 'no case is past infinity on 1 January 2027');
  assert.ok(stops[0].medianPct < stops[1].medianPct && stops[1].medianPct < stops[2].medianPct);
  assert.ok(stops[0].pastInfinity < stops[1].pastInfinity && stops[1].pastInfinity < stops[2].pastInfinity);
});

test('today: 121 cases explode, and the feedback ratio is already above one in about 96, all of them explosive', () => {
  const { now } = summary;
  assertNear(now.date, 2026.9425, 1e-4, '11 December 2026');
  assert.deepEqual(now.explosive, { constant: 32, rising: 89, all: 121 });
  assertNear(now.explosive.rising / 108, PAPER.fig2.rising.shareExplosive, SHARE_TOL, 'rising cases that explode');
  // At a constant elasticity "above one today" and "explodes" are the same statement (eq. 7).
  assert.equal(now.ratioAbove1.constant, now.explosive.constant);
  // With a rising elasticity the ratio is above one today in about 64 of the 89 that explode. One case
  // is within 0.1 percent of one on 11 December, so allow a case or two either way.
  assertNear(now.ratioAbove1.rising, 64, 2, 'rising cases with the ratio above one today');
  assert.equal(now.ratioAbove1.all, now.ratioAbove1.constant + now.ratioAbove1.rising);
  assert.equal(now.ratioAbove1Explosive, now.ratioAbove1.all, 'a ratio above one today always ends in an explosion');
  assert.ok(now.ratioAbove1.all < now.explosive.all, 'some cases only tip over later, as the elasticity rises');
});

test('grid.json: schema', () => {
  assert.equal(typeof grid.generated, 'string');
  assert.equal(grid.months.length, 85);
  assert.equal(grid.months[0], 2024);
  assert.equal(grid.months.at(-1), 2031);
  assert.equal(grid.cases.length, 216);
  for (const x of grid.cases) {
    assert.ok(x.mode === 'constant' ? 'sK' in x : 'sK0' in x);
    assert.equal(x.aeci.length, 85);
    assert.equal(typeof x.explosive, 'boolean');
    assert.ok(x.t300 > 2026.9 && x.t300 < 2031, `t300 ${x.t300}`);
    assert.equal(x.explosive, x.tInfinity != null);
    assert.deepEqual(Object.keys(x.policies), ['wait1', 'wait2', 'wait3', 'freeze', 'freezeWait3']);
    // Values are rounded to 0.1 point, rise over time, stop at the cap and are null after it.
    const firstNull = x.aeci.indexOf(null);
    const shown = firstNull < 0 ? x.aeci : x.aeci.slice(0, firstNull);
    assert.ok(shown.length > 36);
    assert.ok(x.aeci.slice(shown.length).every((v) => v === null));
    shown.forEach((v, i) => {
      assert.ok(v <= 400 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-6);
      if (i > 0) assert.ok(v >= shown[i - 1]);
    });
    for (const t of Object.values(x.policies)) assert.ok(t >= x.t300 - 1e-4);
  }
  for (const name of ['constant', 'rising']) {
    for (const key of ['min', 'q25', 'median', 'q75', 'max']) assert.equal(grid.bands[name][key].length, 85);
  }
  assert.equal(Object.keys(grid.betaTable).length, 9);
  for (const rows of Object.values(grid.betaTable)) {
    assert.equal(rows.length, 20);
    assertNear(rows[0][0], 0.05, 1e-12, 'first lambda');
    assert.equal(rows.at(-1)[0], 1);
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i][1] > rows[i - 1][1], 'beta rises with lambda');
  }
  // Table D2 note: beta = 0.75 lambda - c b0, here -0.005 at lambda 0.5 and c 6.
  const beta = grid.betaTable['0.75|6'].find(([lambda]) => lambda === 0.5)[1];
  assertNear((0.75 * 0.5 - beta) / 6, -0.005, 0.001, 'b0 from the beta table');
});

test('grid.json: the bands of Figure 2 are ordered and the median crosses 300 in the median month', () => {
  for (const name of ['constant', 'rising']) {
    const band = grid.bands[name];
    grid.months.forEach((t, i) => {
      const row = ['min', 'q25', 'median', 'q75', 'max'].map((key) => band[key][i]);
      for (let k = 1; k < row.length; k++) if (row[k] != null) assert.ok(row[k] >= row[k - 1], `${name} at ${t}`);
    });
    const i = band.median.findIndex((v) => v == null || v >= 300);
    assert.ok(Math.abs(grid.months[i] - summary[name].median300) < 0.2, `${name}: ${formatMonth(grid.months[i])}`);
  }
});

test('grid.json on disk is under 600 KB and is exactly what `npm run grid` builds', () => {
  assert.ok(existsSync(GRID_PATH), 'public/grid.json is missing: run `npm run grid`');
  const onDisk = readFileSync(GRID_PATH, 'utf8');
  assert.ok(Buffer.byteLength(onDisk) < 600 * 1024, `${Buffer.byteLength(onDisk)} bytes`);
  assert.equal(onDisk, serialise(grid), 'public/grid.json is stale: run `npm run grid`');
  assert.equal(serialise(buildGrid()), serialise(grid), 'two builds give the same bytes');
});
