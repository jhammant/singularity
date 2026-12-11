# Are we at the singularity?

An interactive, plain-English guide to the economics paper
[Recursive Self-Improvement and the Pace of AI Progress](https://www.anthropic.com/research/working-papers/2026-04/recursive-self-improvement-and-the-pace-of-ai-progress.pdf)
by Charles I. Jones, Johannes Hermle, Benjamin F. Jones, Anton Korinek, Christopher Tonetti and
Peter McCrory (The Anthropic Institute Working Paper 2026-04, 10 December 2026).

Live at <https://singularity.hammantlabs.com/>.

The page walks through the paper's argument section by section and lets you change every
assumption yourself: how strong the self-improvement loop is, how much of AI research is done by
machines, how badly the hardest tasks lag, and what happens if labs deliberately slow down.

**This is an independent explainer.** It is not affiliated with, endorsed by or reviewed by
Anthropic, The Anthropic Institute or the paper's authors. Any errors in explaining or
re-implementing their work are ours.

## What is on the page

1. Hero: the frontier so far, and model paths bending up to the "horizon" at an AECI of 300
2. The yardstick: the AECI index and what a score means as a length of task
3. The engine: the feedback loop, the brake, and the feedback ratio
4. Take-off or transition: why the two look alike early on
5. What the data can and cannot tell us: the acceleration budget and constant-share projections
6. When AI does more of the research: rising compute share
7. Weak links: the slowest tasks set the pace
8. The playground: every dial in one place, the paper's own examples to load, a panel that says
   what each change did and why, and shareable links
9. The 216 futures: the paper's grid of cases, and how the headline share moves with measurement error
10. Pacing the frontier: freezing inputs versus waiting before using new models, and why a brake
    that starts later has to be harder (our extension: the paper tests one start date)
11. How could this be wrong: the authors' four caveats, plus two of ours
12. The verdict: our reading, kept separate from the authors' own bottom line
13. Sources, method and glossary

"Show the maths" in the top bar reveals the paper's equations alongside each section.

A note on the numbers: the paper's bands and percentages describe its grid of parameter values.
They are not probabilities, and the page says so wherever a share appears.

## Run it locally

No build step and no dependencies. Serve the `public` folder and open it:

```bash
python3 -m http.server -d public
```

Then visit <http://localhost:8000/>. Opening `index.html` straight from disk will not work,
because browsers block ES modules on `file://`.

Tests for the model, and the script that rebuilds the grid of 216 cases:

```bash
npm test
npm run grid
```

## How it is put together

Plain HTML, CSS and ES modules. No framework, no CDN and no trackers in this code. The live
site's host adds a cookieless page-view counter when it deploys; a copy you serve yourself has none.

The engine's equations, how they map to the paper's, and a full paper-against-engine comparison
are in [`ENGINE.md`](ENGINE.md). The tests in `test/` check the engine against the paper's
published tables and figures.

| Path | What it holds |
| --- | --- |
| `public/index.html` | All the copy, the figure shells and the equation panels |
| `public/styles.css` | The design system: colours, type, layout, controls |
| `public/app.js` | Page shell: maths switch, glossary, contents menu, lazy start-up of each section |
| `public/sections/*.js` | One module per section, loaded when it scrolls into view |
| `public/lib/chart.js` | A small hand-written SVG chart kit (axes, lines, bands, tooltips, keyboard support) |
| `public/lib/aeciplot.js` | The standard "AECI over time" chart used across sections |
| `public/lib/ui.js` | Sliders (with pins at the values the paper uses), choices, formatting, and the scenario state kept in the URL |
| `public/lib/explain.js` | The plain-English lines under each dial, the "what just changed" text, and the examples from the paper |
| `public/lib/glossary.js` | Glossary entries |
| `public/model.js` | The engine: a JavaScript re-implementation of the paper's model |
| `public/data.js`, `public/aeci-data.json` | The frontier data points, digitised from the paper's Figure 1 |
| `public/grid.json` | The 216 cases, precomputed by `npm run grid` |
| `design/og-card.html` | Source for the share image `public/og.png` (instructions are in the file) |

A scenario is stored in the URL hash (for example `#mode=constant&lambda=1&sK=0.9&v=1`), so any
link copied from the playground reopens the same settings. A pacing policy and its start date travel
the same way (`#policy=cut&cut=46&start=2027.5&v=1` is a cut from July 2027).

## Method and caveats

- **Data.** The 18 frontier points and 3 below-frontier points were digitised from the paper's
  Figure 1. None of the paper's figures or text is copied here beyond short attributed quotes;
  every chart is redrawn from data.
- **Model.** The charts run our own re-implementation of the paper's equations in the browser:
  the same fit to the 18 points, then a simulation forward. Our numbers can differ slightly from
  the published ones. Where a figure is quoted from the paper instead of recomputed, the note
  under the chart says so.
- **Task lengths.** A score of 186 is taken as one 40-hour working week, doubling every 5 points,
  as in the paper.
- **Not a forecast.** The page describes a research model. A "date of infinity" is where the
  model's maths runs away, which the authors themselves call "a mathematical feature of the
  model, not a literal prediction".

## Credits

- The paper and all of its ideas: Jones, Hermle, Jones, Korinek, Tonetti and McCrory (2026),
  linked above. Read it; it is clear and candid about its limits.
- Typeface: [Literata](https://github.com/googlefonts/literata), used under the SIL Open Font
  Licence 1.1 (`public/fonts/OFL.txt`).
- Built by [Jon Hammant](https://github.com/jhammant). Code under the MIT licence (`LICENSE`).

Corrections are welcome: please open an issue.
