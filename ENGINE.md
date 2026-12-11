# The engine

`public/model.js` reproduces the numbers in Jones, Hermle, Jones, Korinek, Tonetti and McCrory,
"Recursive Self-Improvement and the Pace of AI Progress" (Anthropic Institute Working Paper 2026-04,
10 December 2026), from the 18 AECI frontier points in `public/data.js`. `tools/build-grid.mjs` runs
the paper's 216 cases into `public/grid.json`. `npm test` checks both against the paper.

```bash
npm test        # 119 tests, about 15 seconds
npm run grid    # rebuilds public/grid.json and prints its summary (about 8 seconds)
```

## One equation

Write `A(t)` for the AECI, `c` for the AECI points per log point of capability `Q`, and `T0` for
21 April 2026, where `A = A0`, `dA/dt = D0` and `Q = 1`. The paper's idea production function (eq. 2)
with the AECI linear in `ln Q` (eq. 9) is

```text
dA/dt = D0 * exp( lambda * (lnR(t) - lnR(T0)) - beta * lnQ ),    lnQ = (A - A0) / c
```

This is an ordinary differential equation in `A` alone, because compute `K` and researchers `L`
follow given paths. Differentiating its log gives the paper's acceleration equations (6), (14), (17),
(18), (20) and (25). The engine integrates the level equation, so a jump in `K` and `L` (the 50
percent cut) changes the slope by the right factor without special handling.

The three cases differ only in the research input `R`:

| Case | `lnR - lnR(T0)` | Paper |
| --- | --- | --- |
| Constant elasticity | `sK (lnQ + lnK) + (1 - sK) lnL` | Section 3, eq. 7 and 10 |
| Rising elasticity | `(1/rho) ln( sK0 e^{rho (lnQ + lnK)} + (1 - sK0) e^{rho lnL} )`, `rho = 1 - 1/sigma` | Section 4, Appendix B, eq. 25 |
| Uneven progress | nested CES over a slow and a fast group, solved with the cost dual | Section 5, Appendix C, eq. 27 to 31 |

`lnK` and `lnL` are measured from `T0` and grow at `gK = ln 5` and `gL = ln 2`. The rising case is
the CES `R = [(QK)^rho + L^rho]^(1/rho)` in units where `K0^rho = sK0 / (1 - sK0)`, so the compute
elasticity is `sK0` on `T0` and `sK / (1 - sK) = (QK/L)^rho` afterwards.

**Uneven progress.** The slow group has share `pi1` of research spending on `T0` and power
`theta1`; the fast group has `theta2 = (1 - pi1 theta1) / (1 - pi1)`, so the compute-weighted
average is one on `T0`. With `x = ln(r / r0)` for the price of compute and `w = 1`:

```text
z_j   = (1 - sigma)(x - theta_j lnQ) + ln(sK0 / (1 - sK0))      sK_j = sigmoid(z_j)       (eq. 30)
ln p_j = softplus(z_j) / (1 - sigma)                             p^(1 - sigmaTau) = sum_j pi_j p_j^(1 - sigmaTau)   (eq. 28)
e_j   = pi_j (p_j / p)^(1 - sigmaTau)                            sK = sum_j e_j sK_j       (eq. 31)
logit(sK) = x + ln(sK0 / (1 - sK0)) + lnK - lnL                  (market clearing, eq. 31)
R = (r K + L) / p,   sK thetaBar = sum_j e_j sK_j theta_j
```

The market-clearing equation is solved for `x` by Newton's method inside a bracket (the slope of
`logit(sK)` in `x` lies between `1 - sigma` and `1 - sigmaTau`, so excess demand always falls in
`x`). A test maximises eq. 27 directly over the split of `K` and `L` and gets the same `R` to six
decimals.

**Fitting** (Section 3.3, Appendix B). For given `lambda`, elasticity, `c` and `sigma`, `fit()`
chooses `A0`, `D0` and `beta` to minimise the squared errors in AECI levels at the 18 points,
integrating backward and forward from `T0` (Runge-Kutta, steps of at most 0.02 years). `A0` is a pure
shift, so it is concentrated out and Levenberg-Marquardt searches over `ln D0` and `beta`. It reports
`a = lambda g_kappa` and `bTilde = (lambda sK0 - beta) / c` (the paper's b-tilde, eq. 10 and 12).

**Simulating.** `simulate()` continues the fitted curve from `T0` with Runge-Kutta steps that move
`A` by at most 0.25 points and are at most 1/48 of a year long. It stops at an AECI of 2,000 or a pace
of a million points a year and adds the time left to infinity from footnote 8. Dates of 300 are found
by inverting the cubic Hermite interpolant on the step that crosses it.

**Policies** (Section 6), from 1 January 2027 unless `start` says otherwise:

| Policy | What changes | Paper |
| --- | --- | --- |
| `freeze` | `K` and `L` stay at their values on the policy date | eq. 17 |
| `cut` | `K` and `L` halve, then decline at `delta = -ln(1 - declinePct/100)` a year | eq. 18 |
| `wait` | `R` uses `Q(max(start, t - tau))`; the `beta` term keeps today's `Q` | eq. 19 and 20 |
| `freezeWait` | both | Table 1 |

The wait makes this a delay equation: the run keeps its own history and interpolates it, and the
policy date and the date the first wait ends are step boundaries.

**Other start dates** (our extension; the paper only tests 1 January 2027). Every policy takes
`start`, a decimal year, and so do `stopDecline()` and `stopThreshold()`. Three additions at the end
of `model.js` serve the page's "the later the brake, the harder it has to be":

| Export | What it is |
| --- | --- |
| `T_NOW` | 11 December 2026 (2026.9425), the page's "today" and the earliest start it offers |
| `feedbackAt(params, t = T_NOW)` | `{ sK, beta, ratio }`: the feedback ratio of eq. 1 (θ = 1) on date `t` of the no-policy path. With a rising elasticity `sK` is read off the path, `logit(sK) = logit(sK0) + rho (lnQ + lnK - lnL)`. Null once the path is past its date of infinity |
| `stopAt(params, { start, uneven })` | `stopThreshold()` with the cases a bare percentage hides: `{ status: 'none' }` (nothing explodes), `{ status: 'late', pct: 100 }` (`start` is on or after the date of infinity) or `{ status: 'stops', pct }`. Memoised |

Why later is harder, from eq. 18: the drag `-lambda delta` does not depend on the date, while the
feedback `(lambda sK - beta) gQ` scales with the pace `gQ`, which rises until the policy starts (and
`sK` rises with it). So the smallest `delta` that stops the explosion rises with `start`, and it has
no finite value from the date of infinity on.

## Where the paper leaves a choice

1. **Data.** The 18 points were digitised from Figure 1 (about ±0.1 point and ±1 day), not taken from
   the source scores. Every difference in the tables below is of that size.
2. **Dates.** A decimal year is `year + dayOfYear / daysInYear`. "By the end of 2028" means before
   2029.0.
3. **Projections continue the fitted curve.** "From the newest AECI point" (Figure 7) is read as the
   date of that point. The paths do not restart from the observed 186.32.
4. **The λ grid is the midpoints of equal bins**, not end-to-end spacing: 0.1125, 0.1375, … (36
   values) and 0.1375, 0.2125, … (12 values). Footnote 1 only says "uniform on [0.1, 1]". With
   midpoints Table 1 comes out as 57 / 47 / 39 / 42 / 20 percent and 3.5 / 6.4 / 9.0 / 12.7 / 30.8
   months; with `linspace(0.1, 1, n)` it is 56 / 48 / 41 / 42 / 22 and the explosive medians are 0.2 to
   0.3 months too low.
5. **Medians** over an even number of cases are the mean of the two middle values. A case that never
   reaches 300 counts as "never". Table 1's "explosive" and "transition" split the cases by whether
   they explode without a policy.
6. **A wait and negative β.** Footnote 13 says a wait removes the singularity "as long as ideas get
   harder to find (β > 0)". Where the fit gives β < 0 (some cases at small λ), the engine still reports
   a date of infinity under a wait. Otherwise `tInfinity` is null and `waitUnbounded` is true.
7. **`explosive` in `simulate()`** means "reaches infinity in finite time under this scenario".
   `baselineExplosive` is the feedback condition of eq. 12 or 15 on its own.
8. **An infinite wait** is `waitMonths: Infinity`: the January 2027 model does the research forever.
9. **Uneven progress** takes `A0`, `D0` and `beta` from the rising fit with the same parameters and
   starts on `T0`; before that it is the rising fit. The dashed "2 percent, hardest tasks" line of
   Figure 11 is not simulated: its published numbers are in `PAPER.fig11.hardest2`.
10. **The 2026 trend line** starts on the fitted two-slope line at the date of the newest model
    (184.6), not on the newest point (186.3). That is what gives the paper's 254 at the end of 2028 and
    300 in June 2030. `trendLines().pace2026.a0Point` has the point itself.
11. **The average acceleration** (0.48) is the growth rate of the slope in the exponential fit
    (`b = 0`). The paper does not say how the 0.53 before and 0.44 after October 2025 are computed; the
    average of `a + b * slope` along the free fit gives 0.51 and 0.46.
12. **Table D4's "100 points"** is 100 points above the no-policy AECI on 1 January 2027.
13. **Time horizons** are in working time: 8-hour days, 40-hour weeks, 52-week years. That gives the
    paper's "about a week" at 186 and "more than 100,000 years" (140,000) at 300.
14. **Extreme slider values.** `sigma` within 1e-9 of one is Cobb-Douglas; the uneven case nudges a
    `sigma` within 0.001 of one to 1.001. The fitted curve is drawn back to 2024.0 unless it dives
    there (pace above 300 or AECI below 60 before the first data point), in which case it starts
    later. The run looks at most 150 years ahead.
15. **Later start dates.** A start "month" is a twelfth of a year (2027.5 is July 2027), as in the
    charts. A policy that starts on or after the date of infinity never switches on: the run is the
    no-policy run, except that with a wait the engine reports `tInfinity: null` (footnote 13 is
    applied before the run), so callers check `start >= tInfinity` first, as `stopAt()` does.
    `stopThreshold()` returns null when a halving and a freeze already hold the explosion off for
    the 150 years the engine looks ahead (two cases of the 216, both λ near 0.9 at c = 8);
    `stopAt()` and `summary.byStart` count that as 0 percent. A threshold above 99 percent means no
    realistic decline is enough, without the path being past infinity yet: that is 12, 36 and 35
    of the explosive cases for starts of January 2027, July 2027 and January 2028.
16. **"Today" for the feedback ratio** is 11 December 2026, a month after the newest AECI point, on
    the fitted path (AECI 189, not the newest point's 186). One rising case (λ = 0.4375, sK0 = 0.75,
    c = 8) has a ratio of 0.9994 that day and passes one about two days later, so the count of cases
    above one is 96 on the 11th and 97 from the 13th.
17. **Not reproduced:** Section 7 (resampled AECI scores, which are not public) and Figures 10, 12
    and 13 as charts. Their published numbers are in `PAPER`.

## Paper against engine

Tolerances in the tests: dates within 3 months, slopes within 12 percent, shares within 6 percentage
points, AECI levels in Figure 11 within 10 points. Nothing is outside them.

### Data and trends

| Target | Paper | Engine |
| --- | --- | --- |
| Slope before and after 3 Oct 2025 | 15.3, 32.3 | 15.29, 32.25 |
| Factor by which the slope rises | 2.1 | 2.11 |
| RMSE, one slope change | 1.36 | 1.36 |
| RMSE, eq. 10 and exponential | 1.66, 1.66 | 1.66, 1.66 |
| Best fit `a`, `b` | 0.57, slightly negative | 0.56, −0.0035 |
| Average acceleration | 0.48 | 0.48 |
| Acceleration before, after | 0.53, 0.44 | 0.51, 0.46 (see 11 above) |
| 2026 trend at end-2028; reaches 300 | 254; Jun 2030 | 253.7; Jun 2030 |

### Table D1, constant elasticity (b / RMSE / long run)

| sK | λ | Paper | Engine |
| --- | --- | --- | --- |
| 0.75 | 0.1 | 0.014 / 1.69 / ∞ May 2028 | 0.0140 / 1.69 / ∞ May 2028 |
| 0.75 | 0.25 | 0.005 / 1.67 / ∞ Jul 2029 | 0.0054 / 1.67 / ∞ Aug 2029 |
| 0.75 | 0.5 | −0.009 / 1.66 / 80 | −0.0087 / 1.66 / 80 |
| 0.75 | 1 | −0.036 / 1.75 / 38 | −0.0363 / 1.75 / 38 |
| 0.5 | 0.1 | 0.015 / 1.69 / ∞ Apr 2028 | 0.0149 / 1.69 / ∞ Apr 2028 |
| 0.5 | 0.25 | 0.008 / 1.67 / ∞ Jan 2029 | 0.0078 / 1.67 / ∞ Feb 2029 |
| 0.5 | 0.5 | −0.004 / 1.66 / 145 | −0.0040 / 1.66 / 143 |
| 0.5 | 1 | −0.027 / 1.71 / 42 | −0.0272 / 1.71 / 42 |
| 0.9 | 0.1 | 0.013 / 1.69 / ∞ May 2028 | 0.0134 / 1.69 / ∞ Jun 2028 |
| 0.9 | 0.25 | 0.004 / 1.67 / ∞ Jan 2030 | 0.0040 / 1.67 / ∞ Jan 2030 |
| 0.9 | 0.5 | −0.011 / 1.67 / 66 | −0.0115 / 1.67 / 66 |
| 0.9 | 1 | −0.042 / 1.77 / 36 | −0.0417 / 1.77 / 36 |

`b` changes sign at λ = 0.346 (paper: about 0.35). Figure 6: dates of 300 run from Nov 2027 to
Feb 2030 (paper: the same). The closed form of eq. 10 and the integrator agree to better than 0.05
points everywhere.

### Tables D2 and D3, rising elasticity, σ = 1.1 (b0 / RMSE / long run)

Each cell is paper → engine.

| sK0 | λ | c = 4 | c = 6 | c = 8 |
| --- | --- | --- | --- | --- |
| 0.75 | 0.1 | 0.016 / 1.72 / ∞ Nov 2027 → 0.0156 / 1.72 / ∞ Nov 2027 | 0.015 / 1.70 / ∞ Jan 2028 → 0.0148 / 1.70 / ∞ Jan 2028 | 0.015 / 1.70 / ∞ Feb 2028 → 0.0145 / 1.70 / ∞ Mar 2028 |
| 0.75 | 0.25 | 0.009 / 1.74 / ∞ Oct 2027 → 0.0094 / 1.74 / ∞ Oct 2027 | 0.007 / 1.69 / ∞ Feb 2028 → 0.0074 / 1.69 / ∞ Mar 2028 | 0.007 / 1.68 / ∞ Jun 2028 → 0.0067 / 1.68 / ∞ Jun 2028 |
| 0.75 | 0.5 | −0.001 / 1.76 / ∞ Aug 2027 → −0.0010 / 1.76 / ∞ Aug 2027 | −0.005 / 1.69 / ∞ Apr 2028 → −0.0048 / 1.69 / ∞ Apr 2028 | −0.006 / 1.67 / ∞ Dec 2028 → −0.0062 / 1.67 / ∞ Dec 2028 |
| 0.75 | 1 | −0.023 / 1.82 / ∞ Jul 2027 → −0.0226 / 1.82 / ∞ Jul 2027 | −0.029 / 1.68 / ∞ Jul 2028 → −0.0292 / 1.68 / ∞ Jul 2028 | −0.032 / 1.68 / 3,435 → −0.0318 / 1.68 / 3,085 |
| 0.5 | 0.1 | 0.017 / 1.73 / ∞ Sep 2027 → 0.0168 / 1.73 / ∞ Sep 2027 | 0.016 / 1.71 / ∞ Dec 2027 → 0.0159 / 1.71 / ∞ Dec 2027 | 0.016 / 1.70 / ∞ Jan 2028 → 0.0155 / 1.70 / ∞ Jan 2028 |
| 0.5 | 0.25 | 0.012 / 1.77 / ∞ Jul 2027 → 0.0123 / 1.77 / ∞ Jul 2027 | 0.010 / 1.71 / ∞ Nov 2027 → 0.0102 / 1.71 / ∞ Nov 2027 | 0.009 / 1.70 / ∞ Jan 2028 → 0.0093 / 1.70 / ∞ Jan 2028 |
| 0.5 | 0.5 | 0.005 / 1.84 / ∞ May 2027 → 0.0046 / 1.84 / ∞ May 2027 | 0.001 / 1.71 / ∞ Sep 2027 → 0.0006 / 1.71 / ∞ Sep 2027 | −0.001 / 1.69 / ∞ Feb 2028 → −0.0010 / 1.69 / ∞ Feb 2028 |
| 0.5 | 1 | −0.012 / 2.02 / ∞ Mar 2027 → −0.0119 / 2.02 / ∞ Mar 2027 | −0.019 / 1.72 / ∞ Aug 2027 → −0.0187 / 1.72 / ∞ Aug 2027 | −0.022 / 1.68 / ∞ Feb 2028 → −0.0216 / 1.68 / ∞ Feb 2028 |
| 0.9 | 0.1 | 0.014 / 1.70 / ∞ Feb 2028 → 0.0143 / 1.70 / ∞ Feb 2028 | 0.014 / 1.69 / ∞ Apr 2028 → 0.0138 / 1.69 / ∞ Apr 2028 | 0.014 / 1.69 / ∞ Apr 2028 → 0.0137 / 1.69 / ∞ Apr 2028 |
| 0.9 | 0.25 | 0.006 / 1.69 / ∞ May 2028 → 0.0062 / 1.69 / ∞ May 2028 | 0.005 / 1.68 / ∞ Oct 2028 → 0.0050 / 1.68 / ∞ Oct 2028 | 0.005 / 1.67 / ∞ Jan 2029 → 0.0047 / 1.67 / ∞ Jan 2029 |
| 0.9 | 0.5 | −0.007 / 1.68 / ∞ Jan 2029 → −0.0073 / 1.68 / ∞ Jan 2029 | −0.009 / 1.67 / 740 → −0.0095 / 1.67 / 711 | −0.010 / 1.66 / 205 → −0.0102 / 1.67 / 203 |
| 0.9 | 1 | −0.034 / 1.68 / 178 → −0.0341 / 1.68 / 177 | −0.038 / 1.70 / 75 → −0.0380 / 1.70 / 75 | −0.039 / 1.73 / 60 → −0.0394 / 1.73 / 60 |

The 3,435 is `c λ gK / (β − λ)` with `β − λ` near 0.004, so a change of 0.0005 in β moves it by
hundreds of points; the test only requires "does not explode, settles above 1,000". Counts match:
11, 12 and 7 of 12 explode, and β is negative in six cases, all at λ = 0.1. The elasticity at λ = 0.25
rises from 0.50 to 0.83 at c = 4 and from 0.61 to 0.80 at c = 8 (paper: 0.50 to 0.83, 0.62 to 0.80).

### Figures 8, 9, 11, 14, 15

| Target | Paper | Engine |
| --- | --- | --- |
| Fig 8, sK0 = 0.75: dates of 300 | Jun 2027 to Sep 2028 | Jun 2027 to Sep 2028 |
| Fig 8, sK0 = 0.5 and 0.9: latest | Jan 2028, Jun 2029 | Jan 2028, Jun 2029 |
| Fig 9, σ = 1.1: four dates | Dec 2027 to Mar 2028 | Dec 2027, Dec 2027, Jan 2028, Mar 2028 |
| Fig 9, σ = 1: latest | before end of 2029 | Dec 2029 |
| Fig 11, no slow tasks | ∞ Apr 2028 | ∞ Apr 2028 |
| Fig 11, 2% slow: end-2028, peak pace | 335, 6.3 | 335.1, 6.24 |
| Fig 11, 10% slow: end-2028, peak pace | 290, 3.7 | 289.5, 3.71 |
| Fig 11, long-run pace (years of 2025 progress) | 2.1 | 2.05 |
| Fig 11, 2% slow: gain over 2027 and 2028 | 144 | 143.3 |
| Fig 14, baseline 300 | Jan 2028 | Jan 2028 (2028.08) |
| Fig 14, cut and freeze | May 2029, +15 months | May 2029, +15.5 |
| Fig 14, cut then −40% a year | Aug 2030 | Aug 2030 |
| Fig 14, cut then −75% a year | levels off at 246 | 245.7 |
| Fig 14, decline that stops the explosion | 46% a year | 46.3% |
| Fig 15, waits of 1, 2, 3, 6, 12 months | +5, +8, +11, +17, +27 | +4.7, +8.0, +10.8, +17.3, +26.6 |
| Fig 15, infinite wait | 300 in 2034 | Nov 2034 |

### Table D4 (delay of infinity / delay of 100 points / halving time)

| sK0 | λ | Constant: paper | Constant: engine | Rising, c = 6: paper | Rising, c = 6: engine |
| --- | --- | --- | --- | --- | --- |
| 0.75 | 0.1 | 2 mo / 1 mo / 41 d | 1.7 mo / 1.0 mo / 41 d | 1 mo / 1 mo / 32 d | 1.1 mo / 0.8 mo / 32 d |
| 0.75 | 0.25 | 1.6 yr / 5 mo / 10 mo | 1.6 yr / 4.6 mo / 10.4 mo | 4 mo / 2 mo / 4 mo | 3.7 mo / 2.4 mo / 3.6 mo |
| 0.75 | 0.5 | – / 2.1 yr / – | – / 2.1 yr / – | 1.0 yr / 7 mo / 13 mo | 1.0 yr / 6.7 mo / 13.4 mo |
| 0.75 | 1 | – / 26.2 yr / – | – / 26.4 yr / – | 5.0 yr / 2.0 yr / 9.1 yr | 5.1 yr / 2.1 yr / 9.2 yr |
| 0.5 | 0.1 | 1 mo / 1 mo / 38 d | 1.2 mo / 0.8 mo / 38 d | 1 mo / 1 mo / 27 d | 0.8 mo / 0.6 mo / 27 d |
| 0.5 | 0.25 | 9 mo / 3 mo / 7 mo | 9.3 mo / 3.2 mo / 7.1 mo | 2 mo / 1 mo / 2 mo | 1.6 mo / 1.4 mo / 2.4 mo |
| 0.5 | 0.5 | – / 1.2 yr / – | – / 1.3 yr / – | 3 mo / 2 mo / 6 mo | 2.7 mo / 2.5 mo / 5.7 mo |
| 0.5 | 1 | – / 11.9 yr / – | – / 11.9 yr / – | 4 mo / 4 mo / 16 mo | 4.4 mo / 4.2 mo / 16.6 mo |
| 0.9 | 0.1 | 2 mo / 1 mo / 43 d | 2.0 mo / 1.1 mo / 43 d | 2 mo / 1 mo / 38 d | 1.6 mo / 1.0 mo / 38 d |
| 0.9 | 0.25 | 2.6 yr / 6 mo / 14 mo | 2.7 yr / 5.6 mo / 14.2 mo | 10 mo / 4 mo / 7 mo | 10.3 mo / 4.1 mo / 6.6 mo |
| 0.9 | 0.5 | – / 2.7 yr / – | – / 2.8 yr / – | – / 1.5 yr / – | – / 1.5 yr / – |
| 0.9 | 1 | – / 41.8 yr / – | – / 42.0 yr / – | – / 12.6 yr / – | – / 12.7 yr / – |

### Figure 2 and Table 1, the 216 cases

| Target | Paper | Engine |
| --- | --- | --- |
| Constant: at 300 by end-2028; median | 44%; Feb 2029 | 43.5% (47 of 108); Feb 2029 |
| Rising: at 300 by end-2028; median | 94%; Jan 2028 | 92.6% (100 of 108); Jan 2028 |
| All: at 300 by end-2028; median | 69%; Jun 2028 | 68.1% (147 of 216); 1 Jul 2028 |
| Rising cases that explode | 82% | 82.4% (89 of 108) |
| Wait 1 month: share; median delay all / explosive / transition | 57; 3.5 / 3.4 / 3.5 | 57.4; 3.5 / 3.4 / 3.5 |
| Wait 2 months | 47; 6.4 / 5.9 / 6.5 | 46.8; 6.4 / 5.9 / 6.5 |
| Wait 3 months | 39; 9.0 / 7.9 / 9.1 | 39.4; 9.0 / 7.9 / 9.1 |
| Freeze | 42; 12.6 / 3.4 / 67.4 | 41.7; 12.7 / 3.5 / 67.8 |
| Freeze and wait 3 months | 20; 30.7 / 15.7 / 95.9 | 19.9; 30.8 / 15.8 / 96.4 |

The largest remaining gap is the baseline share: 147 cases against the paper's 149 (69 percent of
216). The next three cases cross 300 on 1, 7 and 12 January 2029, so the difference is days on the
crossing date, the size of the digitising error.

### Pacing from a later start (no paper numbers: these are ours)

Only the January 2027 column has anything in the paper to check against (Figure 14's 46 percent,
Figure 15's +5 and +11 months, Table 1's 42, 39 and 20 percent). The rest is the same engine with
`start` moved, pinned by `test/start.test.mjs` and `test/grid.test.mjs`.

Worked example (rising, λ = 0.5, sK0 = 0.75, c = 6, σ = 1.1; 300 in January 2028, ∞ in April 2028):

| Pacing starts | AECI then | Pace then (points a year) | Decline that stops the explosion | Freeze delays 300 by | 1-month wait | 3-month wait |
| --- | --- | --- | --- | --- | --- | --- |
| 11 Dec 2026 | 189 | 45 | 44.0% | 8.1 months | 4.8 | 11.0 |
| Jan 2027 (the paper) | 192 | 47 | 46.3% (paper: 46) | 7.2 | 4.7 (paper: 5) | 10.8 (paper: 11) |
| Apr 2027 | 205 | 59 | 57.6% | 4.0 | 4.3 | 9.7 |
| Jul 2027 | 222 | 77 | 71.4% | 1.8 | 3.6 | 8.2 |
| Oct 2027 | 245 | 112 | 86.6% | 0.5 | 2.6 | 5.7 |
| Jan 2028 | 282 | 203 | 98.2% | 0.0 | 0.7 | 1.0 |

The 216 cases (`summary.byStart`), cases at 300 by the end of 2028 out of 216 (147 with no pacing):

| Pacing starts | Freeze | Wait 3 months | Freeze and wait 3 months | Explosive cases past infinity | Median decline that stops the rest |
| --- | --- | --- | --- | --- | --- |
| Jan 2027 (the paper: 42, 39, 20%) | 90 (41.7%) | 85 (39.4%) | 43 (19.9%) | 0 of 121 | 68% |
| Jul 2027 | 112 (51.9%) | 97 (44.9%) | 76 (35.2%) | 10 of 121 | 90% |
| Jan 2028 | 131 (60.6%) | 114 (52.8%) | 105 (48.6%) | 36 of 121 | 95% |

Today (`summary.now`): 121 of 216 cases explode (32 constant, 89 rising; the paper gives 82 percent of
the rising cases). The feedback ratio is already above one in 96 (32 constant, 64 rising), and all 96
explode. At a constant elasticity "above one" and "explodes" are the same statement; with a rising
one the other 25 tip over later, as `sK` rises.

### Equivalences

| Check | Result |
| --- | --- |
| Uneven with θ = 1 on the slow tasks equals rising | AECI paths agree to 1e-6 points |
| Nested CES at Q = 1 equals the CES | to 1e-10 |
| Cost dual equals direct maximisation of eq. 27 | to 1e-6 in `ln R` |
| Rising with σ → 1 approaches constant | date of 300 differs by 64, 7 and 0.7 days at σ = 1.01, 1.001, 1.0001 |
| Closed form of eq. 10 equals the integrator | to better than 0.05 points; date of infinity to 1e-6 years |

### Speed

On an M-series Mac under Node 22: `fit()` takes about 0.8 ms cold (worst 3.4 ms; budget 60 ms),
`simulate()` 0.5 to 1.1 ms (worst 3.6 ms; budget 20 ms). The grid builds in about eight seconds,
most of it the 317 stop thresholds of `summary.byStart` (about twenty runs each).

## `grid.json`

```text
{ generated, months: [2024, 2024 + 1/12, ... 2031],
  cases: [{ mode, lambda, sK | sK0, c, beta, bTilde, explosive, t300, tInfinity,
            aeci: [one per month, null once above 400],
            policies: { wait1, wait2, wait3, freeze, freezeWait3 } }],     // date of 300 under each
  summary: { constant | rising | all: { cases, share2028, median300, shareExplosive },
             policies: { wait1 ...: { share2028, medianDelayAll, medianDelayExplosive, medianDelayTransition } },
             byStart: [{ start,                                             // 2027, 2027.5, 2028
                         share2028: { freeze, wait3, freezeWait3 },         // of all 216 cases
                         stop: { explosive, pastInfinity, medianPct, medianPctAll } }],
             now: { date, explosive: { constant, rising, all }, ratioAbove1: { constant, rising, all },
                    ratioAbove1Explosive } },
  bands: { constant | rising: { min, q25, median, q75, max } },            // Figure 2's bands, one value per month
  betaTable: { "<sK0>|<c>": [[lambda, beta], ...] } }                      // rising fits, lambda 0.05 to 1
```

In `byStart`, `stop` covers the cases that explode without pacing: `pastInfinity` of them have a
date of infinity on or before `start`, `medianPct` is the median yearly decline (percent, after the
50 percent cut) that stops the others, and `medianPctAll` is the median over all of them with a case
past infinity counted as 100. The first entry (2027) repeats `summary.policies`; the later ones are
our calculation, not the paper's. `now` is 11 December 2026.

`generated` is a fixed description, not a timestamp, so two builds give the same bytes; a test fails
if the file on disk is not what the builder produces.
