// The plain-English layer: what each dial's value means, what a change does and why, and the paper's
// examples with the paper's numbers beside ours.

import test from 'node:test';
import assert from 'node:assert/strict';
import { PAPER, formatMonth } from '../public/model.js';
import {
  KEYS, PINS, EXAMPLES, describeDial, explainChange, outcomeOf, describeScenario, pacedText, pacedSummary,
  exampleNumbers, exampleResult, matchExample, describeExample,
} from '../public/lib/explain.js';
import { assertMonth, assertNear, assertWithin, toYearMonth } from './helpers.mjs';

const START = { mode: 'rising', lambda: 0.5, sK: 0.75, c: 6, sigma: 1.1, theta: 1, slow: 2, gK: 5, gL: 2, policy: 'none', wait: 3, cut: 0 };
const row = (res, key) => res.effects.find((e) => e.key === key);

/** Visible copy: a full sentence, British punctuation, no em dashes, nothing left unfilled. */
function assertCopy(text, label) {
  assert.ok(typeof text === 'string' && text.length > 20, `${label}: expected a sentence, got "${text}"`);
  assert.match(text, /[.!?]$/, `${label}: should end a sentence: "${text}"`);
  assert.doesNotMatch(text, /—/, `${label}: no em dashes: "${text}"`);
  assert.doesNotMatch(text, /undefined|NaN|null|\[object/, `${label}: unfilled value in "${text}"`);
}

/* ---------- explainChange ---------- */

test('raising lambda from 0.5 to 0.7 explains the re-fitted beta and the date of 300 moving', () => {
  const res = explainChange(START, { ...START, lambda: 0.7 });
  assert.equal(res.headline, 'You raised λ from 0.50 to 0.70');
  assert.deepEqual(res.changed, ['lambda']);
  assertCopy(res.why, 'why');
  assert.match(res.why, /β/, 'the why names beta');
  assert.match(res.why, /rises from 0\.40 to 0\.61/, 'the why gives the re-fitted beta');
  assert.match(res.why, /data pin down the net effect/);
  assert.match(res.why, /reaches 300 0\.7 months later/, 'the why gives the net result');

  const t300 = row(res, 't300');
  assert.equal(t300.before, 'Jan 2028');
  assert.equal(t300.after, 'Feb 2028');
  assert.equal(t300.changed, true);
  assert.equal(t300.note, '0.7 months later');
  assert.equal(row(res, 'then').before, '∞ in Apr 2028');
  assert.equal(row(res, 'then').after, '∞ in May 2028');
  assert.equal(row(res, 'end2028').changed, false, 'both paths are off the chart at the end of 2028');
  assert.equal(row(res, 'ratio').before, '0.93 today, 1.24 in the long run');
  assert.equal(row(res, 'ratio').after, '0.86 today, 1.14 in the long run');
  assert.deepEqual(res.effects.map((e) => e.key), ['t300', 'then', 'end2028', 'ratio']);
});

test('the beta in the explanation is the engine’s fit', () => {
  const before = outcomeOf(START);
  const after = outcomeOf({ ...START, lambda: 0.7 });
  assertNear(before.beta, 0.404, 0.002, 'beta at lambda 0.5');
  assertNear(after.beta, 0.612, 0.002, 'beta at lambda 0.7');
  assert.ok(after.t300 > before.t300, 'a higher lambda gives a later date here');
});

test('no change says so and lists no effects', () => {
  const res = explainChange(START, { ...START });
  assert.equal(res.headline, 'Nothing has changed');
  assert.deepEqual(res.effects, []);
  assert.deepEqual(res.changed, []);
  assertCopy(res.why, 'why');
  // a state that leaves keys out is filled in with the page's starting values
  assert.equal(explainChange({}, START).headline, 'Nothing has changed');
});

test('a preset that moves many dials gets a summary, not a list of every key', () => {
  const sceptic = { ...START, mode: 'constant', lambda: 1, sK: 0.9 };
  const res = explainChange(START, sceptic);
  assert.equal(res.headline, 'You changed three settings at once');
  assert.deepEqual(res.changed, ['mode', 'lambda', 'sK']);
  assertCopy(res.why, 'why');
  assert.match(res.why, /^Now: AI’s share of research fixed at 0\.90, λ = 1\.00\./);
  assert.match(res.why, /β \(ideas getting harder to find\) at 1\.15, was 0\.40/);
  assert.match(res.why, /growth settles instead of running to infinity/);
  assert.doesNotMatch(res.why, /You raised|You lowered/, 'no per-key sentences');
  assert.equal(row(res, 'then').after, 'settles at 2.4× the 2025 pace');
  assert.equal(row(res, 'ratio').after, '0.78');

  const weak = explainChange(START, { ...START, lambda: 0.75, theta: 0.25, slow: 10 });
  assert.equal(weak.headline, 'You changed three settings at once');
  assert.match(weak.why, /10% of research improving at 25% of the average rate/);
});

test('crossing the tipping point is called out', () => {
  const fixed = { ...START, mode: 'constant' };
  const down = explainChange(fixed, { ...fixed, lambda: 0.3 });
  assert.match(down.why, /falls from 0\.43 to 0\.21/);
  assert.match(down.why, /That tips the balance: the loop now beats the brake/);
  assert.equal(row(down, 'then').before, 'settles at 5.2× the 2025 pace');
  assert.match(row(down, 'then').after, /^∞ in /);
  const mode = explainChange(START, fixed);
  assert.equal(mode.headline, 'You fixed AI’s share of research at 0.75');
  assert.match(mode.why, /λ × 0\.75 = 0\.38, not λ = 0\.50/);
  assert.match(mode.why, /the brake now beats the loop/);
});

test('a single change to any key gives a headline and a plain reason', () => {
  const moves = {
    mode: 'constant', lambda: 0.25, sK: 0.5, c: 4, sigma: 1.3, theta: 0.5, slow: 10, gK: 8, gL: 1,
    policy: 'wait', wait: 6, cut: 40, start: 2027.5,
  };
  assert.deepEqual(Object.keys(moves).sort(), [...KEYS].sort(), 'every state key is covered');
  for (const [key, value] of Object.entries(moves)) {
    const res = explainChange(START, { ...START, [key]: value });
    assert.deepEqual(res.changed, [key], key);
    assert.match(res.headline, /^You /, `${key}: headline`);
    assert.doesNotMatch(res.headline, /undefined|NaN|—/, `${key}: headline "${res.headline}"`);
    assertCopy(res.why, `${key} why`);
    assert.ok(res.effects.length >= 4, `${key}: four effects`);
  }
  assert.equal(explainChange(START, { ...START, gK: 8 }).headline, 'You raised compute growth from 5× a year to 8× a year');
  assert.equal(explainChange(START, { ...START, sK: 0.9 }).headline, 'You raised compute’s starting share of research from 0.75 to 0.90');
  assert.match(explainChange(START, { ...START, theta: 0.5 }).why, /λ × θ = 0\.25, not λ = 0\.50/);
  assert.match(explainChange(START, { ...START, theta: 0.5 }).why, /β stays 0\.40/);
  assert.match(explainChange({ ...START, theta: 0.5 }, { ...START, theta: 0.5, slow: 10 }).why, /long-run pace is the same/);
});

test('pacing changes leave the unpaced path alone and report the paced one', () => {
  const cut = explainChange(START, { ...START, policy: 'cut' });
  assert.equal(cut.headline, 'You chose a pacing policy: a cut, then shrinking inputs');
  assert.match(cut.why, /cuts the pace at once by 29%/, 'the paper’s 29 percent at lambda 0.5');
  assert.match(cut.why, /The path without pacing is unchanged\.$/);
  for (const key of ['t300', 'then', 'end2028', 'ratio']) assert.equal(row(cut, key).changed, false, key);
  assert.equal(row(cut, 'paced').before, 'no pacing');
  assert.equal(row(cut, 'paced').after, '300 in May 2029, 15.5 months later');

  const shrink = explainChange({ ...START, policy: 'cut' }, { ...START, policy: 'cut', cut: 75 });
  assert.match(shrink.why, /stops once the shrink passes about 46\.3% a year/);
  assert.equal(row(shrink, 'paced').after, 'levels off at 246, never reaching 300');

  const wait = explainChange({ ...START, policy: 'wait' }, { ...START, policy: 'wait', wait: 12 });
  assert.equal(wait.headline, 'You lengthened the wait from 3 months to 12 months');
  assert.equal(row(wait, 'paced').after, '300 in Apr 2030, 26.6 months later');

  const idle = explainChange(START, { ...START, wait: 6 });
  assert.match(idle.why, /only applies when a waiting policy is switched on/);

  const both = explainChange({ ...START, policy: 'wait' }, { ...START, policy: 'freezeWait', wait: 1 });
  assert.equal(both.headline, 'You changed the pacing policy: a freeze and a waiting period');

  const later = explainChange({ ...START, policy: 'wait', start: 2027 }, { ...START, policy: 'wait', start: 2027.5 });
  assert.equal(later.headline, 'You moved the start of pacing from 1 January 2027 to July 2027');
  assert.notEqual(row(later, 'paced').before, row(later, 'paced').after, 'a later start changes the paced date');
});

/* ---------- describeDial ---------- */

test('describeDial: mode', () => {
  assert.match(describeDial('mode', 'rising', START), /climbs from 0\.75 today towards 1/);
  assert.match(describeDial('mode', 'constant', START), /stays at 0\.75 for good/);
});

test('describeDial: lambda', () => {
  assert.equal(describeDial('lambda', 0.5, START), 'Doubling compute and researchers makes progress 1.41 times as fast.');
  assert.match(describeDial('lambda', 1, START), /doubles the pace of progress/);
  // the paper's tipping point at a fixed share of 0.75 (Figure 5)
  const fixed = { ...START, mode: 'constant' };
  assert.match(describeDial('lambda', 0.25, fixed), /tipping point is λ ≈ 0\.35: below it the loop wins/);
  assert.match(describeDial('lambda', 0.5, fixed), /tipping point is λ ≈ 0\.35: above it the brake wins/);
  assertNear(PAPER.fig5.thresholdLambda, 0.35, 1e-9, 'the paper’s threshold');
});

test('describeDial: sK', () => {
  assert.match(describeDial('sK', 0.75, START), /^Compute does 75% of research today and people 25%: a 1% better AI lifts research output by 0\.75%\. The share then climbs towards 1\.$/);
  assert.match(describeDial('sK', 0.9, { ...START, mode: 'constant' }), /The share stays there\.$/);
  assert.match(describeDial('sK', 0.75), /by 0\.75%\.$/, 'with no case given it says nothing about what the share does next');
});

test('describeDial: c gives the paper’s 46, 13 and 6.8 times a year', () => {
  assert.equal(describeDial('c', 6, START), 'At the 2025 pace, capability (in the model’s units) grows about 13 times a year.');
  assert.match(describeDial('c', 4, START), /about 46 times a year/);
  assert.match(describeDial('c', 8, START), /about 6\.8 times a year/);
  assert.match(describeDial('c', 6, { ...START, mode: 'constant' }), /only matters for waiting periods/);
});

test('describeDial: sigma', () => {
  const base = describeDial('sigma', 1.1, START);
  assert.match(base, /rises from 0\.75 to 0\.79/);
  assert.match(base, /down to σ = 1, where the share stays put/, 'sigma = 1 is mentioned, since the slider stops short of it');
  assert.match(describeDial('sigma', 1.5, START), /rises from 0\.75 to 0\.87/);
  assert.match(describeDial('sigma', 1.1, { ...START, mode: 'constant' }), /plays no part/);
});

test('describeDial: theta', () => {
  assert.equal(describeDial('theta', 0.5, START), 'When AI improves 1% on average, it improves 0.5% on the hardest tasks.');
  assert.match(describeDial('theta', 1, START), /no weak links/);
  assert.match(describeDial('theta', 0, START), /do not improve at all/);
  assert.match(describeDial('theta', 0.5, { ...START, mode: 'constant' }), /only modelled when AI’s share rises/);
});

test('describeDial: slow', () => {
  assert.match(describeDial('slow', 2, START), /only matters once θ is below 1/);
  assert.match(describeDial('slow', 10, { ...START, theta: 0.5 }), /^10% of today’s research spending is on tasks that improve at 50% of the average rate\./);
  assert.match(describeDial('slow', 0, { ...START, theta: 0.5 }), /^No slow tasks/);
});

test('describeDial: gK and gL', () => {
  assert.equal(describeDial('gK', 5, START), 'Compute grows 5× a year, the paper’s assumption.');
  assert.match(describeDial('gK', 8, START), /faster than the paper’s 5×/);
  assert.match(describeDial('gK', 3, START), /slower than the paper’s 5×/);
  assert.equal(describeDial('gL', 2, START), 'Researchers double each year, the paper’s assumption.');
  assert.match(describeDial('gL', 1, START), /^No hiring/);
  assert.match(describeDial('gL', 2.7, START), /2\.7× a year, faster than the paper’s 2×/);
});

test('describeDial: policy', () => {
  assert.match(describeDial('policy', 'none', START), /^No pacing/);
  assert.equal(describeDial('policy', 'freeze', START), 'From 1 January 2027, compute and researchers stop growing.');
  assert.match(describeDial('policy', 'cut', { ...START, cut: 40 }), /halved, then shrink 40% a year/);
  assert.match(describeDial('policy', 'cut', START), /halved, then frozen/);
  assert.match(describeDial('policy', 'wait', START), /wait 3 months before using each new model/);
  assert.match(describeDial('policy', 'freezeWait', { ...START, wait: 0.5 }), /stop growing and labs wait 2 weeks/);
  assert.match(describeDial('policy', 'freeze', { ...START, start: 2027.5 }), /^From July 2027/);
});

test('describeDial: wait quotes the paper’s 2.7 and 10 points for a month', () => {
  assert.equal(describeDial('wait', 1, START), 'At today’s 32 points a year, the lab works with a model about 2.7 points behind; at 120 points a year, 10 points behind.');
  assert.match(describeDial('wait', 0.5, START), /about 1\.3 points behind/);
  assert.match(PINS.wait[0].label, /14-day trial Anthropic has announced/);
  assert.match(describeDial('wait', 12, START), /32\.3 points behind/);
});

test('describeDial: cut', () => {
  assert.match(describeDial('cut', 0, START), /frozen at half their size/);
  assert.match(PINS.cut[0].label, /“cut and freeze” \(Figure 14\)/);
  assert.match(describeDial('cut', 40, START), /shrink 40% a year, halving again every 16 months/);
  assert.match(describeDial('cut', 75, START), /halving again every 6 months/);
  // Table D4: a halving time of 13 months stops the explosion in the worked example
  assert.match(describeDial('cut', 46, START), /halving again every 13 months\. Our engine puts the paper’s 46% threshold at 46\.3%/);
  assert.equal(PAPER.fig14.thresholdPct, 46);
});

test('describeDial: start', () => {
  assert.equal(describeDial('start', 2027, START), 'Pacing starts on 1 January 2027.');
  assert.equal(describeDial('start', 2027.5, START), 'Pacing starts in July 2027, 6 months later than in the paper.');
  assert.match(describeDial('start', 2026.75, START), /October 2026, 3 months earlier/);
});

test('describeDial: every state key, the brake and the toy’s net feedback give clean copy', () => {
  const samples = {
    mode: ['rising', 'constant'], lambda: [0.05, 0.1, 0.35, 0.5, 1], sK: [0.3, 0.5, 0.75, 0.95], c: [3, 4, 6, 8, 10],
    sigma: [1.02, 1.1, 1.5], theta: [0, 0.05, 0.5, 1], slow: [1, 2, 10, 30], gK: [1.5, 5, 10], gL: [1, 2, 4],
    policy: ['none', 'freeze', 'cut', 'wait', 'freezeWait'], wait: [0.5, 1, 2, 3, 6, 12], cut: [0, 1, 40, 46, 75, 90],
    start: [2026.5, 2027, 2028], beta: [0.05, 0.4, 1.5], b: [-1, 0, 1],
  };
  for (const key of KEYS) assert.ok(samples[key], `a sample for ${key}`);
  for (const [key, values] of Object.entries(samples)) {
    for (const value of values) {
      for (const st of [START, { ...START, mode: 'constant' }, { ...START, theta: 0.5, policy: 'cut', cut: 40 }, {}, undefined]) {
        assertCopy(describeDial(key, value, st), `${key} = ${value}`);
      }
    }
  }
  assert.equal(describeDial('no-such-dial', 1, START), '');
  assert.match(describeDial('beta', 0.4), /cuts the flow of new ideas by 24%/);
});

/* ---------- pins ---------- */

test('every pin is a value the paper uses', () => {
  for (const key of Object.keys(PINS)) assert.ok(KEYS.includes(key), `${key} is a state key`);
  for (const [key, pins] of Object.entries(PINS)) {
    for (const pin of pins) {
      assert.ok(Number.isFinite(pin.value), `${key}: value`);
      assert.ok(pin.label.length > 10 && !/—/.test(pin.label), `${key} ${pin.value}: label "${pin.label}"`);
    }
  }
  const values = (key) => PINS[key].map((p) => p.value);
  assert.deepEqual(values('lambda'), PAPER.tableD1[0.75].map((r) => r[0]), 'the lambdas of Tables D1 to D3');
  assert.deepEqual(values('sK'), Object.keys(PAPER.tableD1).map(Number).sort((a, b) => a - b));
  assert.deepEqual(values('c'), Object.keys(PAPER.tableD2[0.75]).map(Number));
  assert.deepEqual(values('sigma'), [PAPER.fig11.params.sigma]);
  assert.ok(values('theta').includes(PAPER.fig11.params.thetaSlow));
  assert.deepEqual(values('slow'), [2, 10]);
  assert.deepEqual(values('wait').slice(1), Object.keys(PAPER.fig15.delayMonths).map(Number), 'the waits of Figure 15');
  for (const pin of PINS.wait.slice(1)) assert.match(pin.label, new RegExp(`${PAPER.fig15.delayMonths[pin.value]} months later`));
  assert.ok(values('cut').includes(PAPER.fig14.thresholdPct));
  assert.match(PINS.cut.find((p) => p.value === 75).label, new RegExp(String(PAPER.fig14.cut75LevelsOff)));
});

/* ---------- the paper's examples ---------- */

test('the examples quote the paper’s published numbers', () => {
  const v = Object.fromEntries(EXAMPLES.flatMap((ex) => ex.variants).map((x) => [x.id, x]));
  const d2 = (sK0, c, lambda) => PAPER.tableD2[sK0][c].find((r) => r[0] === lambda);
  const d1 = (sK, lambda) => PAPER.tableD1[sK].find((r) => r[0] === lambda);
  assert.equal(v.worked.paper.t300, PAPER.fig14.baseline300);
  assert.equal(v.worked.paper.tInfinity, d2(0.75, 6, 0.5)[3]);
  assert.equal(v.fastest.paper.tInfinity, d2(0.5, 4, 1)[3]);
  const everyInfinity = Object.values(PAPER.tableD2).flatMap((byC) => Object.values(byC).flat()).map((r) => r[3]).concat(Object.values(PAPER.tableD1).flat().map((r) => r[4])).filter((t) => t != null);
  assert.equal(v.fastest.paper.tInfinity, Math.min(...everyInfinity), 'the earliest date of infinity in Tables D1 to D3');
  assert.equal(d2(0.9, 6, 1)[3], null, 'the paper has no date of infinity here');
  assert.equal(v.settles.paper.pace, d2(0.9, 6, 1)[4]);
  assert.equal(v.crowded.paper.tInfinity, d1(0.75, 0.25)[4]);
  assert.equal(v.transition.paper.pace, d1(0.75, 0.5)[5]);
  assert.equal(v.weak2.paper.end2028, PAPER.fig11.slow2.end2028);
  assert.equal(v.weak10.paper.end2028, PAPER.fig11.slow10.end2028);
  assert.equal(v.cut0.paper.paced300, PAPER.fig14.cutFreeze300);
  assert.equal(v.cut0.paper.delay, PAPER.fig14.cutFreezeDelayMonths);
  assert.equal(v.cut40.paper.paced300, PAPER.fig14.cut40_300);
  assert.equal(v.cut75.paper.levelsOff, PAPER.fig14.cut75LevelsOff);
  assert.equal(v.wait3.paper.delay, PAPER.fig15.delayMonths[3]);
  assert.equal(v.wait12.paper.delay, PAPER.fig15.delayMonths[12]);
  assert.equal(v.wait12.paper.paced300, PAPER.fig15.year300);
});

test('our engine gives the paper’s result for every example', () => {
  for (const example of EXAMPLES) {
    for (const variant of example.variants) {
      const ours = exampleNumbers(variant);
      for (const key of variant.show) {
        const paper = variant.paper[key];
        const label = `${example.ref}, ${variant.id}, ${key}`;
        if (key === 't300' || key === 'tInfinity' || key === 'paced300') assertMonth(ours[key], toYearMonth(paper), label, 1);
        else if (key === 'pace') assertWithin(ours[key], paper, 0.02, label);
        else if (key === 'delay') assertNear(ours[key], paper, 1, label);
        else assertNear(ours[key], paper, 2, label); // end2028, levelsOff: AECI points
      }
    }
  }
  const settles = exampleNumbers(EXAMPLES.find((e) => e.id === 'settles').variants[0]);
  assert.equal(settles.tInfinity, null, 'no date of infinity at sK0 = 0.9, lambda = 1');
});

test('the paper’s line and ours are phrased alike', () => {
  const find = (id) => EXAMPLES.flatMap((ex) => ex.variants).find((x) => x.id === id);
  assert.deepEqual({ ...exampleResult(find('worked')), numbers: null }, { paper: '300 in Jan 2028, ∞ in Apr 2028', ours: '300 in Jan 2028, ∞ in Apr 2028', numbers: null });
  assert.equal(exampleResult(find('settles')).paper, 'no ∞, settles at 75 points a year (4.9× the 2025 pace)');
  assert.equal(exampleResult(find('settles')).ours, 'no ∞, settles at 75 points a year (4.9× the 2025 pace)');
  assert.equal(exampleResult(find('transition')).paper, 'no ∞, settles at 80 points a year (5.2× the 2025 pace)');
  assert.equal(exampleResult(find('cut0')).paper, '300 in May 2029, 15 months later');
  assert.equal(exampleResult(find('cut0')).ours, '300 in May 2029, 15.5 months later');
  assert.equal(exampleResult(find('cut75')).ours, 'levels off at 246');
  assert.equal(exampleResult(find('wait12')).paper, '27 months later, 300 in Apr 2030');
  assert.equal(exampleResult(find('wait12')).ours, '26.6 months later, 300 in Apr 2030');
  assert.equal(exampleResult(find('weak10')).ours, 'AECI 290 at the end of 2028');
  // the one example where the printed month differs: the engine's date falls days into August
  assert.equal(exampleResult(find('crowded')).paper, '∞ in Jul 2029');
  assert.equal(exampleResult(find('crowded')).ours, `∞ in ${formatMonth(exampleNumbers(find('crowded')).tInfinity)}`);
});

test('an example can be recognised from the page state, and described', () => {
  const ids = [];
  for (const example of EXAMPLES) {
    assert.ok(example.ref && example.title && example.kind, example.id);
    assertCopy(example.blurb, `${example.id} blurb`);
    assertCopy(example.story, `${example.id} story`);
    assert.ok(example.blurb.length <= 100, `${example.id}: the card gets one line, not ${example.blurb.length} characters`);
    for (const variant of example.variants) {
      ids.push(variant.id);
      const hit = matchExample({ ...START, ...variant.set });
      assert.equal(hit?.variant.id, variant.id, `${variant.id} is recognised`);
      const story = describeExample(example, variant);
      assert.ok(story.headline.includes(example.ref) && /the paper/.test(story.headline), story.headline);
      assertCopy(story.why, `${variant.id} story`);
      assert.equal(story.differs, story.paper !== story.ours);
      assert.equal(/Our numbers differ a little/.test(story.why), story.differs);
      assert.doesNotMatch(`${story.headline} ${story.paper} ${story.ours}`, /undefined|NaN|—/);
      assert.equal(story.pacing, !!example.pacing);
      assert.equal(variant.set.policy !== 'none', !!example.pacing, `${variant.id}: pacing examples set a policy, the rest clear it`);
    }
  }
  assert.equal(new Set(ids).size, ids.length, 'variant ids are unique');
  assert.equal(matchExample({ ...START, lambda: 0.51 }), null);
  assert.equal(matchExample(START).variant.id, 'worked', 'the page starts on the worked example');
  assert.equal(describeExample(EXAMPLES[2]).headline, 'Table D3 of the paper: AI takes over research, yet growth settles');
  assert.equal(describeExample(EXAMPLES[0]).headline, 'From the paper (Figures 14 and 15, Table D2): the worked example');
  assert.equal(describeExample(EXAMPLES[6], EXAMPLES[6].variants[0]).headline, 'Figure 14 of the paper: halve the inputs, then shrink them (cut and freeze)');
  assert.equal(describeExample(EXAMPLES[0]).differs, false);
  assert.equal(describeExample(EXAMPLES[3]).differs, true, 'the fixed-share explosion lands days into the next month');
});

test('scenario and paced-path summaries', () => {
  assert.equal(describeScenario(START), 'AI’s share of research rising from 0.75, λ = 0.50, c = 6, σ = 1.10');
  assert.equal(describeScenario({ ...START, mode: 'constant', gK: 8, policy: 'freeze' }), 'AI’s share of research fixed at 0.75, λ = 0.50, compute growing 8× and researchers 2.0× a year, with a freeze on inputs');
  assert.equal(pacedText(outcomeOf(START)), 'no pacing');
  assert.equal(pacedText(outcomeOf({ ...START, policy: 'wait', wait: 3 })), '300 in Dec 2028, 10.8 months later');
  assert.deepEqual(pacedSummary({ t300: 2028 }, { t300: 2029.5, explosive: true }).delayMonths, 18);
  assert.equal(pacedSummary({ t300: 2028 }, { t300: null, levelsOff: 246 }).delayMonths, Infinity);
  assert.equal(pacedSummary({ t300: null }, { t300: null }).delayMonths, null);
});
