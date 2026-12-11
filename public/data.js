// AECI frontier data, digitised from Figure 1 of Jones et al. (2026),
// "Recursive Self-Improvement and the Pace of AI Progress", Anthropic Institute WP 2026-04.
// Scores as of 4 Dec 2026. t is a decimal year. Accuracy about +/-0.1 point and +/-1 day.
export const FRONTIER = [
 {
  "name": "Claude 3 Opus",
  "date": "2024-02-29",
  "t": 2024.1612,
  "aeci": 124.16,
  "kind": "claude"
 },
 {
  "name": "Claude 3.5 Sonnet",
  "date": "2024-06-16",
  "t": 2024.4563,
  "aeci": 130.0,
  "kind": "claude"
 },
 {
  "name": "Claude 3.5 Sonnet (new)",
  "date": "2024-10-10",
  "t": 2024.7732,
  "aeci": 132.94,
  "kind": "claude"
 },
 {
  "name": "Claude 3.7 Sonnet",
  "date": "2025-02-19",
  "t": 2025.1342,
  "aeci": 140.47,
  "kind": "claude"
 },
 {
  "name": "Claude Opus 4",
  "date": "2025-05-19",
  "t": 2025.3781,
  "aeci": 143.49,
  "kind": "claude"
 },
 {
  "name": "Claude Sonnet 4.5",
  "date": "2025-09-22",
  "t": 2025.7233,
  "aeci": 147.97,
  "kind": "claude"
 },
 {
  "name": "Claude Opus 4.5",
  "date": "2025-11-19",
  "t": 2025.8822,
  "aeci": 151.75,
  "kind": "claude"
 },
 {
  "name": "Claude Opus 4.6",
  "date": "2026-01-24",
  "t": 2026.063,
  "aeci": 157.63,
  "kind": "claude"
 },
 {
  "name": "Mythos Preview early snapshot",
  "date": "2026-02-24",
  "t": 2026.1479,
  "aeci": 163.97,
  "kind": "claude"
 },
 {
  "name": "Claude Mythos Preview",
  "date": "2026-04-01",
  "t": 2026.2466,
  "aeci": 167.95,
  "kind": "claude"
 },
 {
  "name": "Claude Mythos 5",
  "date": "2026-06-01",
  "t": 2026.4137,
  "aeci": 169.91,
  "kind": "claude"
 },
 {
  "name": "Model 2 early",
  "date": "2026-07-10",
  "t": 2026.5205,
  "aeci": 172.05,
  "kind": "internal"
 },
 {
  "name": "Model 2",
  "date": "2026-08-07",
  "t": 2026.5973,
  "aeci": 175.75,
  "kind": "internal"
 },
 {
  "name": "Claude Opus 5.5",
  "date": "2026-09-09",
  "t": 2026.6877,
  "aeci": 177.37,
  "kind": "claude"
 },
 {
  "name": "Claude Mythos 5.2",
  "date": "2026-09-22",
  "t": 2026.7233,
  "aeci": 179.44,
  "kind": "claude"
 },
 {
  "name": "Model 4",
  "date": "2026-09-25",
  "t": 2026.7315,
  "aeci": 181.81,
  "kind": "internal"
 },
 {
  "name": "Model 6",
  "date": "2026-11-06",
  "t": 2026.8466,
  "aeci": 183.59,
  "kind": "internal"
 },
 {
  "name": "Model 7",
  "date": "2026-11-10",
  "t": 2026.8575,
  "aeci": 186.32,
  "kind": "internal"
 }
];

// Hollow points in Figure 1: below the frontier, not used in any fit.
export const BELOW_FRONTIER = [
 {
  "name": "Claude Opus 5",
  "date": "2026-07-17",
  "t": 2026.5397,
  "aeci": 170.73
 },
 {
  "name": "Claude Mythos 5.1",
  "date": "2026-08-07",
  "t": 2026.5973,
  "aeci": 174.58
 },
 {
  "name": "Model 5",
  "date": "2026-10-21",
  "t": 2026.8027,
  "aeci": 179.99
 }
];
