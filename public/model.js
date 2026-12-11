// Numerical engine for the explainer of Jones, Hermle, Jones, Korinek, Tonetti and McCrory (2026),
// "Recursive Self-Improvement and the Pace of AI Progress" (Anthropic Institute WP 2026-04).
//
// Everything is one level equation in the AECI, A(t):
//
//   dA/dt = D0 * exp( lambda * (lnR(t) - lnR(T0)) - beta * lnQ(t) ),   lnQ = (A - A0) / c
//
// which is the paper's idea production function (eq. 2) in AECI units (eq. 9). The research input R
// depends on the case: Cobb-Douglas (Section 3), CES (Section 4, Appendix B) or a nested CES over two
// task groups (Section 5, Appendix C). Policies (Section 6) change the paths of K and L or the Q that
// does the research. ENGINE.md has the mapping to the paper's equations and every assumption.
//
// No dependencies. Runs unchanged in browsers and in Node 22.

import { FRONTIER, BELOW_FRONTIER } from './data.js';

export { FRONTIER, BELOW_FRONTIER };

// ---------------------------------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------------------------------

const MS_PER_DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (y) => (isLeap(y) ? 366 : 365);

/** Decimal year of a Date or an ISO date string: year + (day of year, from 0) / (days in the year). */
export function dateToT(dateOrIso) {
  const d = dateOrIso instanceof Date
    ? dateOrIso
    : new Date(/^\d{4}-\d{2}-\d{2}$/.test(dateOrIso) ? `${dateOrIso}T00:00:00Z` : dateOrIso);
  const y = d.getUTCFullYear();
  return y + (d.getTime() - Date.UTC(y, 0, 1)) / MS_PER_DAY / daysIn(y);
}

/** The (UTC) Date of a decimal year. */
export function tToDate(t) {
  const y = Math.floor(t);
  return new Date(Date.UTC(y, 0, 1) + Math.round((t - y) * daysIn(y) * MS_PER_DAY));
}

/** "May 2028". Returns an empty string for null, NaN or infinite input. */
export function formatMonth(t) {
  if (t == null || !Number.isFinite(t)) return '';
  const d = tToDate(t + 1e-9);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// ---------------------------------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------------------------------

const NEWEST = FRONTIER[FRONTIER.length - 1];
const T_FIRST = FRONTIER[0].t;
const T_LAST = NEWEST.t;
const T_FIT_START = 2024; // the fitted curve is drawn from here (the charts in the paper start in 2024)

export const C = Object.freeze({
  T0: 2026 + 110 / 365, // 21 Apr 2026, "the midpoint of the period since October 2025" (Appendix B)
  BREAK_T: 2025 + 275 / 365, // 3 Oct 2025, the estimated date of the slope change
  POLICY_START: 2027,
  END_2028: 2029,
  PACE_2025: 15.3, // AECI points per year before October 2025: one "year of 2025 progress"
  PACE_2026: 32.3,
  ACCEL: 0.48, // average acceleration, per year (eq. 11)
  GK: Math.log(5), // compute grows 5x a year
  GL: Math.log(2), // researchers 2x a year
  AECI_TODAY: NEWEST.aeci,
  T_TODAY: NEWEST.t,
  HORIZON_HOURS_AT_186: 40,
  AECI_TARGET: 300,
});

const T0 = C.T0;
const A_STOP = 2000; // stop integrating above this AECI ...
const D_STOP = 1e6; // ... or this pace, in points per year
const T_HORIZON = T0 + 150; // never integrate past this date
const H_FIT = 0.02; // RK4 step over the sample, in years
const H_SIM = 1 / 48; // largest RK4 step inside the charted window
const DA_FINE = 0.25; // largest move in A per step, in points

// ---------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------

const softplus = (z) => (z > 0 ? z : 0) + Math.log1p(Math.exp(-Math.abs(z)));
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const num = (x, fallback) => (typeof x === 'number' && !Number.isNaN(x) ? x : fallback);

function keyOf(value) {
  return JSON.stringify(value, (_, v) => (v === Infinity ? 'inf' : v === -Infinity ? '-inf' : v));
}

function memo(map, key, limit, make) {
  if (map.has(key)) return map.get(key);
  if (map.size >= limit) map.clear();
  const value = make();
  map.set(key, value);
  return value;
}

/** Cubic Hermite value on [t0, t1] with end values a0, a1 and end slopes d0, d1. */
function hermite(t, t0, a0, d0, t1, a1, d1) {
  const h = t1 - t0;
  if (h <= 0) return a1;
  const s = (t - t0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * a0 + (s3 - 2 * s2 + s) * h * d0 + (-2 * s3 + 3 * s2) * a1 + (s3 - s2) * h * d1;
}

/** Time at which the Hermite segment (increasing in t) passes `level`. */
function hermiteCrossing(level, t0, a0, d0, t1, a1, d1) {
  let lo = t0;
  let hi = t1;
  for (let i = 0; i < 48; i++) {
    const mid = 0.5 * (lo + hi);
    if (hermite(mid, t0, a0, d0, t1, a1, d1) < level) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** A path is a set of parallel arrays of nodes: time, AECI, pace to the left and right, sK, thetaBar. */
function newPath() {
  return { t: [], a: [], dl: [], dr: [], s: [], th: [] };
}

function pushNode(path, t, a, dl, dr, s, th) {
  path.t.push(t);
  path.a.push(a);
  path.dl.push(dl);
  path.dr.push(dr);
  path.s.push(s);
  path.th.push(th);
}

/** Index i with path.t[i] <= t <= path.t[i + 1], starting the search from `hint`. */
function locate(path, t, hint = 0) {
  const ts = path.t;
  const last = ts.length - 2;
  let i = clamp(hint, 0, Math.max(last, 0));
  while (i < last && ts[i + 1] <= t) i++;
  while (i > 0 && ts[i] > t) i--;
  return i;
}

function pathValue(path, t, i) {
  return hermite(t, path.t[i], path.a[i], path.dr[i], path.t[i + 1], path.a[i + 1], path.dl[i + 1]);
}

function pathLinear(arr0, arr1, path, t, i) {
  const h = path.t[i + 1] - path.t[i];
  const s = h > 0 ? (t - path.t[i]) / h : 1;
  return arr0[i] + s * (arr1[i + 1] - arr0[i]);
}

/** The pace between two nodes: linear in logs, since it grows roughly exponentially. */
function pathPace(path, t, i) {
  const d0 = path.dr[i];
  const d1 = path.dl[i + 1];
  if (!(d0 > 0 && d1 > 0)) return pathLinear(path.dr, path.dl, path, t, i);
  const h = path.t[i + 1] - path.t[i];
  const s = h > 0 ? (t - path.t[i]) / h : 1;
  return d0 * (d1 / d0) ** s;
}

/** First time the path reaches `level`, or null. Paths are non-decreasing in A. */
function pathCrossing(path, level) {
  const n = path.t.length;
  if (n === 0 || path.a[0] > level) return null;
  for (let i = 0; i < n - 1; i++) {
    if (path.a[i + 1] >= level) {
      return hermiteCrossing(level, path.t[i], path.a[i], path.dr[i], path.t[i + 1], path.a[i + 1], path.dl[i + 1]);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------
// Simple published relationships
// ---------------------------------------------------------------------------------------------------

/** g_kappa = sK gK + (1 - sK) gL, the growth rate of actual research inputs (eq. 6). */
export function inputGrowth(sK, gK = C.GK, gL = C.GL) {
  return sK * gK + (1 - sK) * gL;
}

/**
 * Length of task, in hours of human work, that AI completes with 50 percent success. Five AECI points
 * double it, and it is about one 40-hour week at an AECI of 186 (Section 1).
 */
export function horizonHours(aeci) {
  return C.HORIZON_HOURS_AT_186 * 2 ** ((aeci - 186) / 5);
}

function plural(n, unit) {
  return `about ${n} ${unit}${n === 1 ? '' : 's'}`;
}

function bigNumber(x) {
  const sig = Number(x.toPrecision(2));
  if (sig < 1e6) return sig.toLocaleString('en-US');
  for (const [scale, name] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']]) {
    if (sig >= scale && sig < scale * 1e6) return `${Number((sig / scale).toPrecision(2))} ${name}`;
  }
  return `10^${Math.round(Math.log10(x))}`;
}

/**
 * Words for a task length given in hours of human work. Working time, not calendar time: a day is 8
 * hours, a week 40 hours, a month 52/12 weeks and a year 52 weeks (2,080 hours). That convention gives
 * the paper's "about a week" at 186 and "more than 100,000 years" (140,000) at 300.
 */
export function formatHorizon(hours) {
  if (!Number.isFinite(hours)) return hours > 0 ? 'unbounded' : '';
  if (hours * 3600 < 1) return 'under a second';
  if (hours * 3600 < 59.5) return plural(Math.round(hours * 3600), 'second');
  if (hours * 60 < 59.5) return plural(Math.round(hours * 60), 'minute');
  if (hours < 7.5) return plural(Math.round(hours), 'hour');
  if (hours < 36) return plural(Math.round(hours / 8), 'day');
  const weeks = hours / 40;
  if (weeks < 4.2) return plural(Math.round(weeks), 'week');
  const months = weeks / (52 / 12);
  if (months < 11.5) return plural(Math.round(months), 'month');
  const years = weeks / 52;
  if (years < 99.5) return plural(Math.round(years), 'year');
  if (years < 995) return plural(Number(years.toPrecision(2)), 'year');
  return `${bigNumber(years)} years`;
}

/** lambda sK theta / beta, the feedback ratio of eq. 1. Above one means an explosion. */
export function feedbackRatio({ lambda, sK, theta = 1, beta }) {
  const top = lambda * sK * theta;
  if (beta <= 0) return top > 0 ? Infinity : 0;
  return top / beta;
}

/**
 * The long run. Constant elasticity (eq. 8): explosive if lambda sK > beta, else c lambda g_kappa /
 * (beta - lambda sK) points a year. Rising elasticity and uneven progress (eq. 12, 15, 16, 26):
 * explosive if lambda theta > beta, else c lambda gK / (beta - lambda theta).
 */
export function longRun({ lambda, beta, c = 6, gK = C.GK, gL = C.GL, theta = 1, mode = 'rising', sK }) {
  const feedback = mode === 'constant' ? lambda * sK : lambda * theta;
  const growth = mode === 'constant' ? inputGrowth(sK, gK, gL) : gK;
  if (feedback > beta) return { explosive: true, pace: Infinity };
  if (feedback === beta) return { explosive: false, pace: growth > 0 ? Infinity : 0 };
  return { explosive: false, pace: Math.max(0, (c * lambda * growth) / (beta - feedback)) };
}

// ---------------------------------------------------------------------------------------------------
// The research input R, in logs and relative to 21 April 2026
// ---------------------------------------------------------------------------------------------------

/**
 * Returns an object whose ln(q, dK, dL) gives lnR - lnR(T0), where q is ln of the capability that does
 * the research (zero at T0) and dK, dL are ln K and ln L relative to T0. After a call, .sK holds the
 * compute elasticity and .thetaBar the compute-weighted average theta.
 */
function makeResearch(kind, sK0, sigma, uneven) {
  const R = { sK: sK0, thetaBar: 1, x: 0, ln: null };
  const rho = 1 - 1 / sigma;

  if (kind === 'constant' || (kind === 'rising' && Math.abs(rho) < 1e-9)) {
    // Cobb-Douglas (Section 3), also the sigma -> 1 limit of the CES.
    R.ln = (q, dK, dL) => sK0 * (q + dK) + (1 - sK0) * dL;
    return R;
  }

  if (kind === 'rising') {
    // R = [(QK)^rho + L^rho]^(1/rho) with K0^rho = sK0 / (1 - sK0) (Appendix B). Relative to T0 that is
    // (1/rho) ln( sK0 e^{rho (q + dK)} + (1 - sK0) e^{rho dL} ).
    const l1 = Math.log(sK0);
    const l2 = Math.log(1 - sK0);
    R.ln = (q, dK, dL) => {
      const x = rho * (q + dK) + l1;
      const y = rho * dL + l2;
      const m = x > y ? x : y;
      const lse = m + Math.log(Math.exp(x - m) + Math.exp(y - m));
      R.sK = Math.exp(x - lse);
      return lse / rho;
    };
    return R;
  }

  // Two task groups (Appendix C, eq. 27-31), solved with the cost dual at w = 1. x is ln(r / r0),
  // where r0 is the price of compute at T0, so the group elasticities are sigmoid(z_j) with
  //   z_j = (1 - sigma) (x - theta_j q) + ln(sK0 / (1 - sK0)),
  // and market clearing, sK / (1 - sK) = r K / L, reads logit(sK) = x + ln(sK0 / (1 - sK0)) + dK - dL.
  const { pi1, theta1, theta2, sigmaTau } = uneven;
  const oms = 1 - sigma;
  const omt = 1 - sigmaTau;
  const odds0 = Math.log(sK0 / (1 - sK0));
  const lp1 = Math.log(pi1);
  const lp2 = Math.log(1 - pi1);
  const lnR0 = -Math.log(1 - sK0) - softplus(odds0) / oms;
  let s1 = sK0;
  let s2 = sK0;
  let e1 = pi1;
  let e2 = 1 - pi1;
  let sK = sK0;
  let nK = 1 - sK0;
  let lnp = 0;

  const solveAt = (x, q) => {
    const z1 = oms * (x - theta1 * q) + odds0;
    const z2 = oms * (x - theta2 * q) + odds0;
    s1 = sigmoid(z1);
    s2 = sigmoid(z2);
    const p1 = softplus(z1) / oms; // ln of the group's unit cost (eq. 30), up to a common constant
    const p2 = softplus(z2) / oms;
    if (Math.abs(omt) < 1e-9) {
      e1 = pi1;
      e2 = 1 - pi1;
      lnp = pi1 * p1 + (1 - pi1) * p2;
    } else {
      const w1 = lp1 + omt * p1;
      const w2 = lp2 + omt * p2;
      const m = w1 > w2 ? w1 : w2;
      const a1 = Math.exp(w1 - m);
      const a2 = Math.exp(w2 - m);
      e1 = a1 / (a1 + a2); // group shares of research spending (eq. 31)
      e2 = a2 / (a1 + a2);
      lnp = (m + Math.log(a1 + a2)) / omt; // eq. 28
    }
    const n1 = sigmoid(-z1);
    const n2 = sigmoid(-z2);
    sK = e1 * s1 + e2 * s2;
    nK = e1 * n1 + e2 * n2;
    // Slope of logit(sK) in x. It lies in [1 - sigma, 1 - sigmaTau], so excess demand below falls in x.
    const dsK = omt * (e1 * s1 * s1 + e2 * s2 * s2 - sK * sK) + oms * (e1 * s1 * n1 + e2 * s2 * n2);
    return dsK / (sK * nK);
  };

  R.ln = (q, dK, dL) => {
    const base = odds0 + dK - dL;
    let x = R.x;
    let lo = -Infinity;
    let hi = Infinity;
    for (let i = 0; i < 80; i++) {
      const slope = solveAt(x, q);
      const f = Math.log(sK / nK) - x - base;
      if (Math.abs(f) < 1e-12) break;
      if (f > 0) lo = x;
      else hi = x;
      let next = x - f / (slope - 1);
      if (!(next > lo && next < hi)) next = Number.isFinite(lo) && Number.isFinite(hi) ? 0.5 * (lo + hi) : x + f;
      if (next === x) break;
      x = next;
    }
    R.x = x;
    R.sK = sK;
    R.thetaBar = (e1 * s1 * theta1 + e2 * s2 * theta2) / sK;
    return dL - Math.log(nK) - lnp - lnR0; // R = (r K + L) / p
  };
  return R;
}

function researchFor(P, un) {
  if (!un) return makeResearch(P.mode, P.mode === 'constant' ? P.sK : P.sK0, P.sigma, null);
  // The cost dual needs sigma != 1; next to one it is indistinguishable from a hair above it.
  return makeResearch('uneven', P.sK0, Math.abs(P.sigma - 1) < 1e-3 ? 1.001 : P.sigma, un);
}

/**
 * The research input on its own, for charts and tests. Returns a function (lnQ, lnK, lnL) ->
 * { lnR, sK, thetaBar }, with every argument and lnR measured relative to 21 April 2026. `params` are
 * those of fit(); `uneven` is the option of simulate().
 */
export function researchInput(params, uneven = null) {
  const P = normParams(params);
  const R = researchFor(P, normUneven(uneven, P));
  return (lnQ, lnK = 0, lnL = 0) => {
    const lnR = R.ln(lnQ, lnK, lnL);
    return { lnR, sK: R.sK, thetaBar: R.thetaBar };
  };
}

// ---------------------------------------------------------------------------------------------------
// Parameters
// ---------------------------------------------------------------------------------------------------

function normParams(p = {}) {
  const mode = p.mode === 'constant' ? 'constant' : 'rising';
  const lambda = Math.max(0, num(p.lambda, 0.5));
  const c = Math.max(0.1, num(p.c, 6));
  const gK = num(p.gK, C.GK);
  const gL = num(p.gL, C.GL);
  if (mode === 'constant') {
    return { mode, lambda, sK: clamp(num(p.sK, num(p.sK0, 0.75)), 0, 1), c, gK, gL };
  }
  return {
    mode,
    lambda,
    sK0: clamp(num(p.sK0, num(p.sK, 0.75)), 1e-6, 1 - 1e-6),
    c,
    sigma: Math.max(0.05, num(p.sigma, 1.1)),
    gK,
    gL,
  };
}

function normUneven(u, P) {
  if (!u || P.mode !== 'rising') return null;
  const pi1 = clamp(num(u.slowShare, 0), 0, 0.999);
  const theta1 = Math.max(0, num(u.thetaSlow, 0.5));
  if (pi1 <= 0) return null; // no slow tasks: the rising case
  return { pi1, theta1, theta2: (1 - pi1 * theta1) / (1 - pi1), sigmaTau: Math.max(0.01, num(u.sigmaTau, 0.5)) };
}

function normPolicy(policy) {
  if (!policy || !policy.type) return null;
  const start = Math.max(T0, num(policy.start, C.POLICY_START));
  const tau = Math.max(0, num(policy.waitMonths, 0)) / 12;
  const wait = tau >= 1 / 1460 ? tau : 0; // a wait shorter than a quarter of a day is no wait
  switch (policy.type) {
    case 'freeze':
      return { type: 'freeze', start, freeze: true, cut: false, decline: 0, tau: 0 };
    case 'cut': {
      // declinePct is percent a year; declineRate, if given, is the continuous rate delta of eq. 18.
      const pct = clamp(num(policy.declinePct, 0), 0, 99.9999);
      const decline = Math.max(0, num(policy.declineRate, -Math.log1p(-pct / 100)));
      return { type: 'cut', start, freeze: false, cut: true, decline, tau: 0 };
    }
    case 'wait':
      return wait > 0 ? { type: 'wait', start, freeze: false, cut: false, decline: 0, tau: wait } : null;
    case 'freezeWait':
      return { type: wait > 0 ? 'freezeWait' : 'freeze', start, freeze: true, cut: false, decline: 0, tau: wait };
    default:
      throw new Error(`Unknown policy type: ${policy.type}`);
  }
}

// ---------------------------------------------------------------------------------------------------
// Least squares
// ---------------------------------------------------------------------------------------------------

/** Solves the small dense system M d = v in place. Returns null if singular. */
function solveLinear(M, v) {
  const n = v.length;
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
    if (Math.abs(M[piv][i]) < 1e-300) return null;
    [M[i], M[piv]] = [M[piv], M[i]];
    [v[i], v[piv]] = [v[piv], v[i]];
    for (let r = i + 1; r < n; r++) {
      const f = M[r][i] / M[i][i];
      for (let k = i; k < n; k++) M[r][k] -= f * M[i][k];
      v[r] -= f * v[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) v[i] -= M[i][k] * v[k];
    v[i] /= M[i][i];
  }
  return v;
}

/**
 * Levenberg-Marquardt with a forward-difference Jacobian. `resid(x)` returns the residual vector, or
 * null where the model is not defined.
 */
function leastSquares(resid, x0, maxIter = 200) {
  const n = x0.length;
  let x = x0.slice();
  let r = resid(x);
  if (!r) throw new Error('Least squares: the starting point is not valid');
  const sumSq = (v) => v.reduce((s, e) => s + e * e, 0);
  let sse = sumSq(r);
  let mu = 1e-3;
  for (let iter = 0; iter < maxIter; iter++) {
    const J = [];
    for (let j = 0; j < n; j++) {
      let h = 1e-6 * Math.max(1, Math.abs(x[j]));
      let xh = x.slice();
      xh[j] += h;
      let rh = resid(xh);
      if (!rh) {
        h = -h;
        xh = x.slice();
        xh[j] += h;
        rh = resid(xh);
        if (!rh) return { x, sse, converged: false };
      }
      J.push(rh.map((e, i) => (e - r[i]) / h));
    }
    const JtJ = J.map((a) => J.map((b) => a.reduce((s, e, i) => s + e * b[i], 0)));
    const Jtr = J.map((a) => a.reduce((s, e, i) => s + e * r[i], 0));
    let accepted = false;
    while (mu < 1e15) {
      const M = JtJ.map((row, i) => row.map((e, k) => (i === k ? e * (1 + mu) + 1e-300 : e)));
      const d = solveLinear(M, Jtr.map((e) => -e));
      const xn = d && x.map((e, i) => e + d[i]);
      const rn = xn && resid(xn);
      const ssen = rn ? sumSq(rn) : Infinity;
      if (ssen <= sse) {
        const gain = sse - ssen;
        const move = Math.max(...d.map((e, i) => Math.abs(e) / Math.max(1e-3, Math.abs(x[i]))));
        x = xn;
        r = rn;
        sse = ssen;
        mu = Math.max(mu / 10, 1e-12);
        accepted = true;
        if (gain <= 1e-13 * sse && move < 1e-7) return { x, sse, converged: true };
        break;
      }
      mu *= 10;
    }
    if (!accepted) return { x, sse, converged: true };
  }
  return { x, sse, converged: false };
}

function olsLine(points) {
  const n = points.length;
  const mt = points.reduce((s, p) => s + p.t, 0) / n;
  const ma = points.reduce((s, p) => s + p.aeci, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.t - mt) ** 2, 0);
  const sxy = points.reduce((s, p) => s + (p.t - mt) * (p.aeci - ma), 0);
  const slope = sxy / sxx;
  const intercept = ma - slope * mt;
  const sse = points.reduce((s, p) => s + (p.aeci - intercept - slope * p.t) ** 2, 0);
  return { slope, intercept, sse };
}

// ---------------------------------------------------------------------------------------------------
// Trends in the data (Figure 1, Figure 4, Section 3.2)
// ---------------------------------------------------------------------------------------------------

let trendCache = null;

/**
 * The trend lines of Figure 1 and Figure 2.
 *  - twoSlope: OLS on each side of the 3 Oct 2025 break (preSlope 15.3, postSlope 32.3), plus the
 *    continuous broken line with the same break (`hinge`), whose RMSE is the paper's 1.36.
 *  - pace2025: 15.3 points a year from the break, starting on the fitted line.
 *  - pace2026: 32.3 points a year from the date of the newest model, starting on the fitted line (which
 *    is below the newest point: that is what gives the paper's 254 at the end of 2028 and 300 in June
 *    2030). `a0Point` is the newest point itself.
 */
export function trendLines() {
  if (trendCache) return trendCache;
  const pre = FRONTIER.filter((p) => p.t < C.BREAK_T);
  const post = FRONTIER.filter((p) => p.t >= C.BREAK_T);
  const a = olsLine(pre);
  const b = olsLine(post);
  // Continuous broken line: A = k + s1 min(t - B, 0) + s2 max(t - B, 0), by the normal equations.
  const X = FRONTIER.map((p) => [1, Math.min(p.t - C.BREAK_T, 0), Math.max(p.t - C.BREAK_T, 0)]);
  const XtX = [0, 1, 2].map((i) => [0, 1, 2].map((k) => X.reduce((s, row) => s + row[i] * row[k], 0)));
  const Xty = [0, 1, 2].map((i) => X.reduce((s, row, n) => s + row[i] * FRONTIER[n].aeci, 0));
  const [k, s1, s2] = solveLinear(XtX, Xty);
  const hingeSse = FRONTIER.reduce((s, p, n) => s + (p.aeci - k - s1 * X[n][1] - s2 * X[n][2]) ** 2, 0);
  const N = FRONTIER.length;
  const hinge = { breakT: C.BREAK_T, atBreak: k, preSlope: s1, postSlope: s2, rmse: Math.sqrt(hingeSse / N) };
  const end2028 = k + s2 * (C.END_2028 - C.BREAK_T);
  trendCache = {
    pace2025: { t0: C.BREAK_T, a0: k, slope: C.PACE_2025 },
    pace2026: {
      t0: C.T_TODAY,
      a0: k + s2 * (C.T_TODAY - C.BREAK_T),
      a0Point: C.AECI_TODAY,
      slope: C.PACE_2026,
      aeciEnd2028: end2028,
      t300: C.BREAK_T + (C.AECI_TARGET - k) / s2,
    },
    twoSlope: {
      breakT: C.BREAK_T,
      preSlope: a.slope,
      postSlope: b.slope,
      preIntercept: a.intercept,
      postIntercept: b.intercept,
      rmse: Math.sqrt((a.sse + b.sse) / N),
      slopeRatio: b.slope / a.slope,
      hinge,
    },
  };
  return trendCache;
}

/** Closed form of the constant-elasticity path (eq. 10): A - A0 at s = t - T0. Null where undefined. */
function closedFormRise(s, D0, a, bt) {
  const u = D0 * (Math.abs(a) < 1e-12 ? s : Math.expm1(a * s) / a);
  const x = bt * u;
  if (Math.abs(x) < 1e-9) return u * (1 + x / 2);
  if (x >= 1) return null;
  return -Math.log1p(-x) / bt;
}

/**
 * The constant-elasticity path in closed form, for a `fit` result with mode 'constant':
 *   A(t) = A0 - (1 / b) ln(1 - (b D0 / a)(e^{a (t - T0)} - 1)).
 * Returns Infinity after the date of infinity.
 */
export function closedForm(fitResult, t) {
  const rise = closedFormRise(t - T0, fitResult.D0, fitResult.a, fitResult.bTilde);
  return rise == null ? Infinity : fitResult.A0 + rise;
}

function fitClosedForm(points, freeB) {
  const resid = (x) => {
    const D0 = Math.exp(x[0]);
    const f = [];
    for (const p of points) {
      const rise = closedFormRise(p.t - T0, D0, x[1], freeB ? x[2] : 0);
      if (rise == null || !Number.isFinite(rise)) return null;
      f.push(p.aeci - rise);
    }
    const mean = f.reduce((s, e) => s + e, 0) / f.length;
    return f.map((e) => e - mean);
  };
  const start = freeB ? [Math.log(26), 0.5, 0] : [Math.log(26), 0.5];
  const sol = leastSquares(resid, start);
  const D0 = Math.exp(sol.x[0]);
  const a = sol.x[1];
  const bTilde = freeB ? sol.x[2] : 0;
  const A0 = points.reduce((s, p) => s + p.aeci - closedFormRise(p.t - T0, D0, a, bTilde), 0) / points.length;
  return { a, bTilde, A0, D0, rmse: Math.sqrt(sol.sse / points.length), n: points.length };
}

let dataFitCache = null;

/**
 * Fits of eq. 10 that do not use the model's structure (Figure 4, Section 3.2):
 *  - free: a and b both free (the paper's best fit, a = 0.57 and a slightly negative b).
 *  - exponential: b = 0, so the slope grows at the constant rate a. That rate is the "average
 *    acceleration" of eq. 11 (0.48 a year); `before` and `after` repeat it on each side of October 2025.
 */
export function dataFits() {
  if (!dataFitCache) {
    dataFitCache = {
      free: fitClosedForm(FRONTIER, true),
      exponential: fitClosedForm(FRONTIER, false),
    };
    // Average of a + b * slope along the free fit, which is ln(slope at the end / slope at the start)
    // divided by the time between them.
    const { a, bTilde, D0 } = dataFitCache.free;
    const lnSlope = (t) => a * (t - T0) - Math.log1p(-bTilde * D0 * (Math.expm1(a * (t - T0)) / a));
    const avg = (t1, t2) => (lnSlope(t2) - lnSlope(t1)) / (t2 - t1);
    dataFitCache.acceleration = { all: avg(T_FIRST, T_LAST), before: avg(T_FIRST, C.BREAK_T), after: avg(C.BREAK_T, T_LAST) };
  }
  return dataFitCache;
}

// ---------------------------------------------------------------------------------------------------
// Fitting the model to the 18 frontier points
// ---------------------------------------------------------------------------------------------------

const fitCache = new Map();
const TIMES_AFTER = FRONTIER.map((p, i) => ({ t: p.t, i })).filter((p) => p.t >= T0);
const TIMES_BEFORE = FRONTIER.map((p, i) => ({ t: p.t, i })).filter((p) => p.t < T0).reverse();

/**
 * Fits (A0, D0, beta) by least squares on the AECI levels of the 18 frontier points, for a given
 * lambda and compute elasticity (Section 3.3, Appendix B).
 *
 * params: { mode: 'constant' | 'rising', lambda, sK (constant) | sK0 (rising), c = 6, sigma = 1.1,
 *           gK = ln 5, gL = ln 2 }
 * returns { params, mode, a, beta, bTilde, A0, D0, rmse, explosive, fitted: [{t, aeci}], ... }
 * where a = lambda g_kappa and bTilde = (lambda sK - beta) / c on 21 April 2026, A0 and D0 are the AECI
 * and its slope on that date, and `fitted` is monthly from 2024.0 plus the date of the newest point.
 */
export function fit(params) {
  const P = normParams(params);
  return memo(fitCache, keyOf(P), 2000, () => fitUncached(P));
}

function fitUncached(P) {
  const { lambda, c, gK, gL } = P;
  const sK0 = P.mode === 'constant' ? P.sK : P.sK0;
  const research = makeResearch(P.mode, sK0, P.sigma, null);
  const gKappa = inputGrowth(sK0, gK, gL);
  const a = lambda * gKappa;
  const n = FRONTIER.length;
  const rise = new Float64Array(n); // A - A0 at each data point

  // dF/dt for F = A - A0, with D0 = e^lnD0.
  let lnD0 = 0;
  let beta = 0;
  const pace = (t, F) => {
    const q = F / c;
    return Math.exp(lnD0 + lambda * research.ln(q, gK * (t - T0), gL * (t - T0)) - beta * q);
  };
  const march = (list, onNode) => {
    let t = T0;
    let F = 0;
    for (const target of list) {
      const steps = Math.max(1, Math.ceil(Math.abs(target.t - t) / H_FIT));
      const h = (target.t - t) / steps;
      for (let k = 0; k < steps; k++) {
        const k1 = pace(t, F);
        const k2 = pace(t + h / 2, F + (h / 2) * k1);
        const k3 = pace(t + h / 2, F + (h / 2) * k2);
        const k4 = pace(t + h, F + h * k3);
        F += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
        t = k === steps - 1 ? target.t : t + h;
        if (!Number.isFinite(F)) return false;
        if (onNode && onNode(t, F) === false) return false;
      }
      if (target.i >= 0) rise[target.i] = F;
    }
    return true;
  };
  const resid = (x) => {
    lnD0 = x[0];
    beta = x[1];
    if (!march(TIMES_AFTER) || !march(TIMES_BEFORE)) return null;
    let mean = 0;
    for (let i = 0; i < n; i++) mean += FRONTIER[i].aeci - rise[i];
    mean /= n;
    const r = new Array(n);
    for (let i = 0; i < n; i++) r[i] = FRONTIER[i].aeci - rise[i] - mean;
    return r;
  };

  // Start from eq. 11, 0.48 = lambda g_kappa + b * 25, and a slope of 26 on 21 April 2026. Where that
  // start is not usable (the path would reach infinity inside the sample, forward or backward), take
  // the best point of a coarse grid around it instead.
  const guess = lambda * sK0 - (c * (C.ACCEL - a)) / 25;
  const sseAt = (x) => {
    const r = resid(x);
    return r ? r.reduce((s, e) => s + e * e, 0) : Infinity;
  };
  let start = [Math.log(26), guess];
  let startSse = sseAt(start);
  if (!(startSse < 50 * n)) {
    for (const d0 of [26, 32, 20, 40, 14]) {
      for (const shift of [0, 0.01, -0.01, 0.02, -0.02, 0.04, -0.04, 0.08, 0.16, 0.32]) {
        const x = [Math.log(d0), guess + shift * c];
        const sse = sseAt(x);
        if (sse < startSse) {
          start = x;
          startSse = sse;
        }
      }
    }
  }
  if (!Number.isFinite(startSse)) throw new Error(`fit: no valid starting point for ${keyOf(P)}`);
  const sol = leastSquares(resid, start);
  resid(sol.x);
  let A0 = 0;
  for (let i = 0; i < n; i++) A0 += (FRONTIER[i].aeci - rise[i]) / n;
  const D0 = Math.exp(lnD0);

  // The fitted path from 2024.0 to the newest point, as nodes for interpolation.
  // Before the first data point nothing pins the curve down, and for extreme parameters it can dive
  // towards minus infinity there. The curve then starts where it is still sensible.
  const back = [];
  march([{ t: T_FIT_START, i: -1 }], (t, F) => {
    if (t < T_FIRST && (A0 + F < 60 || pace(t, F) > 300)) return false;
    back.push([t, F]);
    return true;
  });
  const fwd = [];
  march([{ t: T_LAST, i: -1 }], (t, F) => fwd.push([t, F]));
  const path = newPath();
  for (const [t, F] of [...back.reverse(), [T0, 0], ...fwd]) {
    const d = pace(t, F);
    pushNode(path, t, A0 + F, d, d, research.sK, 1);
  }
  const fitted = [];
  let hint = 0;
  for (let k = 0; T_FIT_START + k / 12 < T_LAST - 1e-9; k++) {
    const t = T_FIT_START + k / 12;
    if (t < path.t[0] - 1e-9) continue;
    hint = locate(path, t, hint);
    fitted.push({ t, aeci: pathValue(path, t, hint) });
  }
  fitted.push({ t: T_LAST, aeci: path.a[path.a.length - 1] });

  const bTilde = (lambda * sK0 - beta) / c;
  const lr = longRun({ lambda, beta, c, gK, gL, mode: P.mode, sK: sK0 });
  const result = {
    params: P,
    mode: P.mode,
    a,
    gKappa,
    beta,
    bTilde,
    A0,
    D0,
    rmse: Math.sqrt(sol.sse / n),
    explosive: lr.explosive,
    longRunPace: lr.pace,
    feedbackRatio: feedbackRatio({ lambda, sK: sK0, beta }),
    converged: sol.converged,
    fitted,
  };
  Object.defineProperty(result, 'path', { value: path, enumerable: false });
  return result;
}

function fitPath(fitResult) {
  return fitResult.path || fit(fitResult.params).path;
}

// ---------------------------------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------------------------------

/** Time left until infinity when d ln D / dt = a + b D holds from now on (footnote 8). */
function timeToInfinity(a, b, D) {
  if (!(b > 0)) return Infinity;
  if (Math.abs(a) < 1e-12) return 1 / (b * D);
  const arg = 1 + a / (b * D);
  return arg > 0 ? Math.log(arg) / a : Infinity;
}

/**
 * Runs a fitted model forward from 21 April 2026.
 *
 * opts: { uneven: null | { slowShare, thetaSlow, sigmaTau = 0.5 },
 *         policy: null | { type: 'freeze' | 'cut' | 'wait' | 'freezeWait', declinePct = 0, waitMonths = 0, start = 2027 },
 *         tEnd = 2031, cap = 400, step = 1/48, target = 300 }
 *
 * returns { t, aeci, pace, sK, thetaBar,   // evenly spaced by `step` from 2024.0 to tEnd or the cap
 *           t300, tInfinity, explosive, longRunPace, aeciEnd2028, peakPace, tPeakPace, cappedAt, ... }
 * See ENGINE.md for the exact meaning of each field.
 */
export function simulate(fitResult, opts = {}) {
  const P = fitResult.params;
  const { lambda, c, gK, gL } = P;
  const { beta, A0, D0 } = fitResult;
  const tEnd = num(opts.tEnd, 2031);
  const cap = num(opts.cap, 400);
  const step = num(opts.step, 1 / 48) > 0 ? num(opts.step, 1 / 48) : 1 / 48;
  const target = num(opts.target, C.AECI_TARGET);
  const un = normUneven(opts.uneven, P);
  const pol = normPolicy(opts.policy);
  const kind = un ? 'uneven' : P.mode;
  const sK0 = P.mode === 'constant' ? P.sK : P.sK0;
  const research = researchFor(P, un);
  const before = fitPath(fitResult);

  // Policy switches.
  const Tp = pol ? pol.start : Infinity;
  const tau = pol ? pol.tau : 0;
  const waiting = tau > 0;
  const dKp = gK * (Tp - T0);
  const dLp = gL * (Tp - T0);
  const jump = pol && pol.cut;
  const path = newPath();
  let on = false;
  let aPolicy = A0;
  let hint = 0;

  // Pace dA/dt at (t, A). Sets research.sK and research.thetaBar.
  const pace = (t, A) => {
    let dK;
    let dL;
    let aUsed = A;
    if (!on) {
      dK = gK * (t - T0);
      dL = gL * (t - T0);
    } else {
      if (pol.freeze) {
        dK = dKp;
        dL = dLp;
      } else if (pol.cut) {
        dK = dKp - Math.LN2 - pol.decline * (t - Tp);
        dL = dLp - Math.LN2 - pol.decline * (t - Tp);
      } else {
        dK = gK * (t - T0);
        dL = gL * (t - T0);
      }
      if (waiting) {
        // The model that does the research is the one from tau ago, and no older than the policy (eq. 19).
        const tq = t - tau;
        if (!(tq > Tp)) aUsed = aPolicy;
        else {
          hint = locate(path, tq, hint);
          aUsed = pathValue(path, tq, hint);
        }
      }
    }
    return D0 * Math.exp(lambda * research.ln((aUsed - A0) / c, dK, dL) - (beta * (A - A0)) / c);
  };

  // Long-run feedback and input growth under this scenario.
  const gKAfter = pol ? (pol.freeze ? 0 : pol.cut ? -pol.decline : gK) : gK;
  const gLAfter = pol ? (pol.freeze ? 0 : pol.cut ? -pol.decline : gL) : gL;
  const thetaLR = un ? un.theta1 : 1;
  const thetaSup = un ? un.theta2 : 1;
  const feedbackLR = lambda * (kind === 'constant' ? sK0 : thetaLR);
  const feedbackSup = lambda * (kind === 'constant' ? sK0 : thetaSup);
  const growthLR = kind === 'constant' ? inputGrowth(sK0, gKAfter, gLAfter) : gKAfter;
  const aLR = lambda * growthLR;
  const shrinking = pol && pol.cut && pol.decline > 0;
  const baselineExplosive = feedbackLR > beta;
  // Under a wait, the research over the next waiting period is done by models that already exist, so
  // there is no finite-time infinity as long as ideas get harder to find, beta > 0 (footnote 13).
  const waitUnbounded = waiting && Number.isFinite(tau) && beta > 0 && baselineExplosive;
  let willExplode = waiting ? beta < 0 : shrinking ? null : baselineExplosive; // null: decide numerically
  // With shrinking inputs (eq. 18) the explosion stops for good once the drag, lambda delta, exceeds the
  // strongest feedback the model can ever have at the current pace, (feedbackSup - beta) D / c.
  const dCrit = shrinking && feedbackSup > beta ? (lambda * pol.decline * c) / (feedbackSup - beta) : 0;
  if (shrinking && !(feedbackSup > beta)) willExplode = false;
  const closedTail = kind === 'constant' && !waiting;

  // What the run has to find.
  const tNeed = Math.max(tEnd, C.END_2028, Number.isFinite(Tp) ? Tp : 0);
  const levels = [C.AECI_TARGET, target, cap].map((L) => ({ L, t: undefined }));
  for (const lv of levels) {
    if (!(lv.L > A0)) lv.t = lv.L === A0 ? T0 : pathCrossing(before, lv.L);
    else if (!Number.isFinite(lv.L)) lv.t = null;
  }
  const hAfter = (() => {
    const g = lambda * Math.max(Math.abs(gKAfter), Math.abs(gLAfter));
    let h = g > 0 ? clamp(0.1 / g, 1 / 48, 5) : 5;
    if (!pol) h = Math.min(h, 1 / 12);
    return h;
  })();
  // Above every level of interest only the date of infinity is left to find: coarser steps will do.
  const fineTop = 25 + Math.max(C.AECI_TARGET, ...[target, cap].filter(Number.isFinite));
  const breaks = [];
  if (pol && Tp > T0) breaks.push(Tp);
  if (pol && waiting && Number.isFinite(tau)) breaks.push(Tp + tau);
  let bi = 0;
  if (pol && Tp <= T0) on = true;

  let t = T0;
  let A = A0;
  let D = pace(t, A);
  pushNode(path, t, A, D, D, research.sK, research.thetaBar);
  let peakPace = D;
  let tPeakPace = t;
  let blewUp = false;
  let tInfinity = null;
  let levelsOff = null;

  for (let guard = 0; guard < 400000; guard++) {
    if (A > A_STOP || D > D_STOP) {
      blewUp = true;
      break;
    }
    if (t >= T_HORIZON) break;
    if (willExplode === null && on && D < dCrit) willExplode = false; // the drag now outweighs feedback for good
    if (t >= tNeed) {
      if (willExplode !== false && tInfinity === null && closedTail) {
        // Constant elasticity: d ln D / dt = a + b D holds from here on, so footnote 8 is exact.
        const left = timeToInfinity(aLR, (feedbackLR - beta) / c, D);
        if (Number.isFinite(left)) {
          tInfinity = t + left;
          willExplode = true;
        } else willExplode = false;
      }
      const pending = levels.some((lv) => lv.t === undefined);
      if (willExplode === false) {
        // With shrinking inputs, run on until the path has levelled off. Otherwise stop once every
        // level has been dated.
        if (shrinking ? D < 1e-4 : !pending) break;
      } else if (tInfinity !== null && !pending) break;
    }

    // Step size.
    let h = (A > fineTop ? 1 : DA_FINE) / D;
    const hMax = t < tNeed ? H_SIM : hAfter;
    if (h > hMax) h = hMax;
    if (on && waiting && h > tau) h = tau;
    let hit = false;
    if (bi < breaks.length && t + h >= breaks[bi] - 1e-10) {
      h = breaks[bi] - t;
      hit = true;
    }

    // Classical Runge-Kutta.
    const k2 = pace(t + h / 2, A + (h / 2) * D);
    const k3 = pace(t + h / 2, A + (h / 2) * k2);
    const k4 = pace(t + h, A + h * k3);
    const An = A + (h / 6) * (D + 2 * k2 + 2 * k3 + k4);
    const tn = hit ? breaks[bi] : t + h;
    const Dl = pace(tn, An);
    let Dr = Dl;
    if (hit) {
      if (breaks[bi] === Tp) {
        on = true;
        aPolicy = An;
        if (jump || waiting) Dr = pace(tn, An);
      }
      bi++;
    }
    if (!Number.isFinite(An) || !Number.isFinite(Dr)) {
      blewUp = true;
      break;
    }
    pushNode(path, tn, An, Dl, Dr, research.sK, research.thetaBar);
    for (const lv of levels) {
      if (lv.t === undefined && An >= lv.L) lv.t = hermiteCrossing(lv.L, t, A, D, tn, An, Dl);
    }
    if (tn <= tEnd + 1e-9) {
      const d = Math.max(Dl, Dr);
      if (d > peakPace) {
        peakPace = d;
        tPeakPace = tn;
      }
    }
    t = tn;
    A = An;
    D = Dr;
  }

  // Infinity.
  if (blewUp && willExplode !== false && tInfinity === null) {
    const b = waiting ? -beta / c : (feedbackLR - beta) / c;
    const left = timeToInfinity(aLR, b, Math.min(D, 1e300));
    if (Number.isFinite(left)) tInfinity = t + left;
  }
  const explosive = tInfinity !== null;
  if (blewUp) {
    // The run stopped on the pace rather than the level. What is left of the climb takes next to no
    // time: date the remaining levels with d ln D / dt = b D if the path explodes, else at the last pace.
    const b = (feedbackLR - beta) / c;
    for (const lv of levels) {
      if (lv.t !== undefined || !Number.isFinite(lv.L)) continue;
      lv.t = explosive && b > 0 ? Math.min(tInfinity, t - Math.expm1(-b * (lv.L - A)) / (b * D)) : t + (lv.L - A) / D;
    }
  }
  if (shrinking && !explosive && D < 1e-4 && lambda > 0) levelsOff = A + D / (lambda * pol.decline);
  for (const lv of levels) if (lv.t === undefined) lv.t = null;

  // Long-run pace, in points per year.
  let longRunPace;
  if (explosive) longRunPace = Infinity;
  else if (waitUnbounded) longRunPace = null;
  else {
    const fb = waiting && !Number.isFinite(tau) ? 0 : feedbackLR;
    longRunPace = beta > fb ? Math.max(0, (c * aLR) / (beta - fb)) : null;
    if (shrinking) longRunPace = 0;
  }

  // Charted arrays, evenly spaced from the start of the fitted curve.
  const tLast = path.t[path.t.length - 1];
  const out = { t: [], aeci: [], pace: [], sK: [], thetaBar: [] };
  let ib = 0;
  let is = 0;
  for (let i = 0; ; i++) {
    const ti = T_FIT_START + i * step;
    if (ti > tEnd + 1e-9) break;
    if (ti < before.t[0] - 1e-9) continue;
    let a;
    let d;
    let s;
    let th;
    if (ti < T0) {
      ib = locate(before, ti, ib);
      a = pathValue(before, ti, ib);
      d = pathPace(before, ti, ib);
      s = pathLinear(before.s, before.s, before, ti, ib);
      th = 1;
    } else {
      if (ti > tLast + 1e-9) break;
      is = locate(path, ti, is);
      if (path.t.length < 2) {
        a = path.a[0];
        d = path.dr[0];
        s = path.s[0];
        th = path.th[0];
      } else if (ti === path.t[is + 1]) {
        // On a node (the policy date is one): report the pace just after it.
        a = path.a[is + 1];
        d = path.dr[is + 1];
        s = path.s[is + 1];
        th = path.th[is + 1];
      } else {
        a = pathValue(path, ti, is);
        d = pathPace(path, ti, is);
        s = pathLinear(path.s, path.s, path, ti, is);
        th = pathLinear(path.th, path.th, path, ti, is);
      }
    }
    if (a > cap) break;
    out.t.push(ti);
    out.aeci.push(a);
    out.pace.push(d);
    out.sK.push(s);
    out.thetaBar.push(th);
  }

  const valueAt = (tq) => {
    if (tq < T0) return tq < before.t[0] ? null : pathValue(before, tq, locate(before, tq));
    if (tq > tLast + 1e-9) return explosive || blewUp ? Infinity : null;
    return path.t.length < 2 ? path.a[0] : pathValue(path, tq, locate(path, tq));
  };
  const exploded = explosive && tInfinity <= tEnd;
  const result = {
    ...out,
    t300: levels[0].t,
    tTarget: levels[1].t,
    target,
    tInfinity,
    explosive,
    baselineExplosive,
    waitUnbounded,
    longRunPace,
    aeciEnd2028: valueAt(C.END_2028),
    aeciAtPolicyStart: valueAt(Number.isFinite(Tp) ? Tp : C.POLICY_START),
    peakPace: exploded ? Infinity : peakPace,
    tPeakPace: exploded ? tInfinity : tPeakPace,
    cappedAt: levels[2].t,
    levelsOff,
    kind,
    policy: pol ? pol.type : null,
    beta,
    thetaFast: un ? un.theta2 : null,
  };
  Object.defineProperty(result, 'valueAt', { value: valueAt, enumerable: false });
  return result;
}

const scenarioCache = new Map();

/** simulate(fit(params), opts), memoised on both arguments. */
export function scenario(params, opts = {}) {
  const P = normParams(params);
  return memo(scenarioCache, keyOf([P, opts]), 400, () => simulate(fit(P), opts));
}

/**
 * Months later that the AECI reaches `level` under `policy` than without it. `level` is a number
 * (300 by default) or { abovePolicyStart: n } for "n points above the AECI on the policy date", the
 * yardstick of Figure 13 and Table D4. Infinity if the policy keeps the AECI below the level for good
 * (or for the 150 years the engine looks ahead); null if the level is never reached even without it.
 */
export function delay(params, opts = {}, policy, level = C.AECI_TARGET) {
  const baseOpts = { ...opts, policy: null };
  let target = level;
  if (level && typeof level === 'object') {
    const start = Math.max(T0, num(policy && policy.start, C.POLICY_START));
    const atStart = scenario(params, { ...baseOpts, tEnd: Math.max(start, 2031) }).valueAt(start);
    target = atStart + level.abovePolicyStart;
  }
  const base = scenario(params, { ...baseOpts, target });
  const paced = scenario(params, { ...opts, policy, target });
  if (base.tTarget == null) return null;
  if (paced.tTarget == null) return Infinity;
  return (paced.tTarget - base.tTarget) * 12;
}

/**
 * The slowest decline in compute and researchers that stops the explosion when both are first cut in
 * half on the policy date (eq. 18, Figure 14, Table D4). Returns { rate, declinePct, halvingTime }:
 * the continuous rate delta per year, the same thing as a percent a year, and the halving time in
 * years. Null if there is no explosion to stop, even with the cut and a freeze.
 */
export function stopDecline(params, opts = {}) {
  const f = fit(params);
  const start = num(opts.start, C.POLICY_START);
  const explodes = (declineRate) =>
    simulate(f, { uneven: opts.uneven, policy: { type: 'cut', declineRate, start }, tEnd: start, cap: Infinity }).explosive;
  if (!explodes(0)) return null;
  let lo = 0;
  let hi = 0.25;
  while (explodes(hi)) {
    lo = hi;
    hi *= 2;
    if (hi > 1e4) return { rate: Infinity, declinePct: 100, halvingTime: 0 };
  }
  while (hi - lo > 1e-4 * hi) {
    const mid = 0.5 * (lo + hi);
    if (explodes(mid)) lo = mid;
    else hi = mid;
  }
  const rate = 0.5 * (lo + hi);
  return { rate, declinePct: 100 * -Math.expm1(-rate), halvingTime: Math.LN2 / rate };
}

/**
 * The smallest yearly decline, in percent, that stops the explosion after a 50 percent cut (46 for the
 * example of Figure 14), or null if there is no explosion to stop. See stopDecline for the halving time.
 */
export function stopThreshold(params, opts = {}) {
  const found = stopDecline(params, opts);
  return found ? found.declinePct : null;
}

/** Years for the inputs to halve at a decline of `declinePct` percent a year (Table D4). */
export function halvingTime(declinePct) {
  return Math.LN2 / -Math.log1p(-declinePct / 100);
}

// ---------------------------------------------------------------------------------------------------
// The 216 cases of Figure 2
// ---------------------------------------------------------------------------------------------------

/** n values that cover [lo, hi] evenly: the midpoints of n equal bins. */
const midpoints = (lo, hi, n) => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * (i + 0.5)) / n);

/**
 * The grid of footnote 1: 36 values of lambda on [0.1, 1] at three constant elasticities, and 12
 * values of lambda at three starting elasticities and three scale factors with a rising elasticity.
 * "Uniform on [0.1, 1]" is read as the midpoints of equal bins (0.1125, 0.1375, ... and 0.1375,
 * 0.2125, ...): with that reading Table 1 is reproduced almost exactly, and with end-to-end spacing
 * it is not (see ENGINE.md).
 */
export function gridCases() {
  const cases = [];
  for (const sK of [0.5, 0.75, 0.9]) {
    for (const lambda of midpoints(0.1, 1, 36)) cases.push({ mode: 'constant', lambda, sK, c: 6 });
  }
  for (const sK0 of [0.5, 0.75, 0.9]) {
    for (const c of [4, 6, 8]) {
      for (const lambda of midpoints(0.1, 1, 12)) cases.push({ mode: 'rising', lambda, sK0, c, sigma: 1.1 });
    }
  }
  return cases;
}

// ---------------------------------------------------------------------------------------------------
// Numbers published in the paper, for the page to quote and the tests to check against
// ---------------------------------------------------------------------------------------------------

const ym = (year, month) => year + (month - 0.5) / 12; // the middle of a month, as a decimal year

export const PAPER = Object.freeze({
  title: 'Recursive Self-Improvement and the Pace of AI Progress',
  authors: 'Jones, Hermle, Jones, Korinek, Tonetti and McCrory',
  series: 'The Anthropic Institute Working Paper 2026-04',
  date: '2026-12-10',
  data: { asOf: '2026-12-04', aeciToday: 186, pace2025: 15.3, pace2026: 32.3, slopeRatio: 2.1, breakDate: '2025-10-03',
    acceleration: 0.48, accelerationBefore: 0.53, accelerationAfter: 0.44, risePastTwoYears: 53 },
  fig1: { trend2026End2028: 254, trend2026T300: ym(2030, 6) },
  fig4: { rmseEquation10: 1.66, rmseExponential: 1.66, rmseOneSlopeChange: 1.36, bestFitA: 0.57, bestFitB: -0.004 },
  fig2: {
    constant: { cases: 108, share2028: 0.44, median300: ym(2029, 2) },
    rising: { cases: 108, share2028: 0.94, median300: ym(2028, 1), shareExplosive: 0.82 },
    all: { cases: 216, share2028: 0.69, median300: ym(2028, 6) },
    uneven: { reach300By2028: 1, of: 3, end2028Range: [260, 335] },
  },
  fig5: { thresholdLambda: 0.35, lambdaHalfYears2025: 5.2 },
  fig6: { earliest300: ym(2027, 11), latest300: ym(2030, 2) },
  fig8: { sK0_075: [ym(2027, 6), ym(2028, 9)], sK0_05Latest: ym(2028, 1), sK0_09Latest: ym(2029, 6) },
  fig9: { baselineRange: [ym(2027, 12), ym(2028, 3)], sigmaOneLatest: 2030 },
  fig11: {
    params: { lambda: 0.5, c: 6, sK0: 0.75, sigma: 1.1, sigmaTau: 0.5, thetaSlow: 0.5 },
    noSlow: { tInfinity: ym(2028, 4) },
    slow2: { end2028: 335, peakYears2025: 6.3, gain2027and2028: 144 },
    slow10: { end2028: 290, peakYears2025: 3.7 },
    hardest2: { end2028: 260, peakYears2025: 3.5, t300Year: 2030 }, // the dashed line, not simulated here
    longRunYears2025: 2.1,
  },
  fig14: { baseline300: ym(2028, 1), cutFreeze300: ym(2029, 5), cutFreezeDelayMonths: 15, cut40_300: ym(2030, 8),
    cut75LevelsOff: 246, thresholdPct: 46 },
  fig15: { baseline300: ym(2028, 1), delayMonths: { 1: 5, 2: 8, 3: 11, 6: 17, 12: 27 }, year300: ym(2030, 4), infiniteWaitYear: 2034 },
  table1: {
    baseline: { share2028: 0.69 },
    wait1: { share2028: 0.57, all: 3.5, explosive: 3.4, transition: 3.5 },
    wait2: { share2028: 0.47, all: 6.4, explosive: 5.9, transition: 6.5 },
    wait3: { share2028: 0.39, all: 9.0, explosive: 7.9, transition: 9.1 },
    freeze: { share2028: 0.42, all: 12.6, explosive: 3.4, transition: 67.4 },
    freezeWait3: { share2028: 0.20, all: 30.7, explosive: 15.7, transition: 95.9 },
  },
  section7: { slopeFactor: 2.1, ci: [1.7, 2.6], shareLow: 0.39, shareBase: 0.69, shareHigh: 0.96,
    medianBase: ym(2028, 6), medianLaterMonthsLow: 9, medianEarlierMonthsHigh: 7, resampleMean: 0.71, resampleInterval: [0.34, 1.0],
    lower: { constant: 0.06, rising: 0.71, medianConstant: ym(2030, 1), medianRising: ym(2028, 8), uneven: 0 },
    upper: { constant: 0.92, rising: 1.0, medianConstant: ym(2028, 5), medianRising: ym(2027, 8), uneven: 2 } },
  horizon: { pointsPerDoubling: 5, todayWords: 'about a week', at300Years: 100000 },
  // Table D1: [lambda, a, bTilde, rmse, tInfinity | null, long-run points per year | null]
  tableD1: {
    0.75: [[0.1, 0.14, 0.014, 1.69, ym(2028, 5), null], [0.25, 0.35, 0.005, 1.67, ym(2029, 7), null],
      [0.5, 0.69, -0.009, 1.66, null, 80], [1, 1.38, -0.036, 1.75, null, 38]],
    0.5: [[0.1, 0.12, 0.015, 1.69, ym(2028, 4), null], [0.25, 0.29, 0.008, 1.67, ym(2029, 1), null],
      [0.5, 0.58, -0.004, 1.66, null, 145], [1, 1.15, -0.027, 1.71, null, 42]],
    0.9: [[0.1, 0.15, 0.013, 1.69, ym(2028, 5), null], [0.25, 0.38, 0.004, 1.67, ym(2030, 1), null],
      [0.5, 0.76, -0.011, 1.67, null, 66], [1, 1.52, -0.042, 1.77, null, 36]],
  },
  // Tables D2 and D3, keyed by sK0 then c: [lambda, bTilde0, rmse, tInfinity | null, long-run points per year | null]
  tableD2: {
    0.75: {
      4: [[0.1, 0.016, 1.72, ym(2027, 11), null], [0.25, 0.009, 1.74, ym(2027, 10), null],
        [0.5, -0.001, 1.76, ym(2027, 8), null], [1, -0.023, 1.82, ym(2027, 7), null]],
      6: [[0.1, 0.015, 1.70, ym(2028, 1), null], [0.25, 0.007, 1.69, ym(2028, 2), null],
        [0.5, -0.005, 1.69, ym(2028, 4), null], [1, -0.029, 1.68, ym(2028, 7), null]],
      8: [[0.1, 0.015, 1.70, ym(2028, 2), null], [0.25, 0.007, 1.68, ym(2028, 6), null],
        [0.5, -0.006, 1.67, ym(2028, 12), null], [1, -0.032, 1.68, null, 3435]],
    },
    0.5: {
      4: [[0.1, 0.017, 1.73, ym(2027, 9), null], [0.25, 0.012, 1.77, ym(2027, 7), null],
        [0.5, 0.005, 1.84, ym(2027, 5), null], [1, -0.012, 2.02, ym(2027, 3), null]],
      6: [[0.1, 0.016, 1.71, ym(2027, 12), null], [0.25, 0.010, 1.71, ym(2027, 11), null],
        [0.5, 0.001, 1.71, ym(2027, 9), null], [1, -0.019, 1.72, ym(2027, 8), null]],
      8: [[0.1, 0.016, 1.70, ym(2028, 1), null], [0.25, 0.009, 1.70, ym(2028, 1), null],
        [0.5, -0.001, 1.69, ym(2028, 2), null], [1, -0.022, 1.68, ym(2028, 2), null]],
    },
    0.9: {
      4: [[0.1, 0.014, 1.70, ym(2028, 2), null], [0.25, 0.006, 1.69, ym(2028, 5), null],
        [0.5, -0.007, 1.68, ym(2029, 1), null], [1, -0.034, 1.68, null, 178]],
      6: [[0.1, 0.014, 1.69, ym(2028, 4), null], [0.25, 0.005, 1.68, ym(2028, 10), null],
        [0.5, -0.009, 1.67, null, 740], [1, -0.038, 1.70, null, 75]],
      8: [[0.1, 0.014, 1.69, ym(2028, 4), null], [0.25, 0.005, 1.67, ym(2029, 1), null],
        [0.5, -0.010, 1.66, null, 205], [1, -0.039, 1.73, null, 60]],
    },
  },
  // Table D4, keyed by sK0: [lambda, constant: infinity delay, 100-point delay, halving time,
  //                                  rising (c = 6): infinity delay, 100-point delay, halving time], in years; null is a dash
  tableD4: {
    0.75: [[0.1, 2 / 12, 1 / 12, 41 / 365, 1 / 12, 1 / 12, 32 / 365], [0.25, 1.6, 5 / 12, 10 / 12, 4 / 12, 2 / 12, 4 / 12],
      [0.5, null, 2.1, null, 1.0, 7 / 12, 13 / 12], [1, null, 26.2, null, 5.0, 2.0, 9.1]],
    0.5: [[0.1, 1 / 12, 1 / 12, 38 / 365, 1 / 12, 1 / 12, 27 / 365], [0.25, 9 / 12, 3 / 12, 7 / 12, 2 / 12, 1 / 12, 2 / 12],
      [0.5, null, 1.2, null, 3 / 12, 2 / 12, 6 / 12], [1, null, 11.9, null, 4 / 12, 4 / 12, 16 / 12]],
    0.9: [[0.1, 2 / 12, 1 / 12, 43 / 365, 2 / 12, 1 / 12, 38 / 365], [0.25, 2.6, 6 / 12, 14 / 12, 10 / 12, 4 / 12, 7 / 12],
      [0.5, null, 2.7, null, null, 1.5, null], [1, null, 41.8, null, null, 12.6, null]],
  },
  elasticityPath: { lambda: 0.25, sK0: 0.75, c4: [0.50, 0.83], c8: [0.62, 0.80] }, // March 2024 to the newest point
});

// ---------------------------------------------------------------------------------------------------
// Pacing that starts on another date (our extension: the paper only tests 1 January 2027)
// ---------------------------------------------------------------------------------------------------

const stopCache = new Map();

/** 11 December 2026, the day after the paper: "today" on the page, and the earliest that pacing can start. */
export const T_NOW = dateToT('2026-12-11');

/**
 * The feedback ratio of eq. 1 (with theta = 1) on date `t` of the no-policy path: { sK, beta, ratio }.
 * With a constant elasticity sK never moves. With a rising one it is read off the path, from
 * sK / (1 - sK) = (QK / L)^rho. Null if the path does not reach `t` (it is past its date of infinity).
 */
export function feedbackAt(params, t = T_NOW) {
  const P = normParams(params);
  const { beta } = fit(P);
  let sK = P.sK;
  if (P.mode !== 'constant') {
    const a = scenario(P, { tEnd: Math.max(t, 2031) }).valueAt(t);
    if (a == null || !Number.isFinite(a)) return null;
    const rho = Math.abs(P.sigma - 1) < 1e-9 ? 0 : 1 - 1 / P.sigma;
    const { A0 } = fit(P);
    sK = sigmoid(Math.log(P.sK0 / (1 - P.sK0)) + rho * ((a - A0) / P.c + (P.gK - P.gL) * (t - T0)));
  }
  return { sK, beta, ratio: feedbackRatio({ lambda: P.lambda, sK, beta }) };
}

/**
 * stopThreshold() for pacing that starts on `opts.start`, with the two cases a bare percentage hides:
 *
 *   { status: 'none' }           the scenario does not explode, so there is nothing to stop
 *   { status: 'late', pct: 100 } `start` is on or after the date of infinity: no cut can come in time
 *   { status: 'stops', pct }     the yearly decline after the 50 percent cut that stops the explosion.
 *                                Zero if the cut and a freeze already hold it off for the 150 years the
 *                                engine looks ahead.
 *
 * opts: { start = 2027, uneven }. `tInfinity` is the date of infinity without pacing. Memoised, like
 * scenario(): each threshold takes about twenty runs.
 */
export function stopAt(params, opts = {}) {
  const P = normParams(params);
  const start = Math.max(T0, num(opts.start, C.POLICY_START));
  const uneven = opts.uneven || null;
  return memo(stopCache, keyOf([P, start, uneven]), 2000, () => {
    const base = scenario(P, { uneven, tEnd: 2040 });
    if (!base.explosive) return { status: 'none', pct: null, tInfinity: null };
    if (start >= base.tInfinity) return { status: 'late', pct: 100, tInfinity: base.tInfinity };
    const pct = stopThreshold(P, { start, uneven });
    return { status: 'stops', pct: pct == null ? 0 : pct, tInfinity: base.tInfinity };
  });
}
