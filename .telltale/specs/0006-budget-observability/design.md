# Spec 0006 — Budget and observability

- **Status:** 🚧 Draft — defer until 0003 and 0004 prove the panel is the right place.
- **Scope:** Per-project and per-thread token rate and cost in the panel, reusing
  `tokenMeter.measure` and `dsh-context`. Touches `index.js`, `client.js`.
- **Related:** `tokenMeter.measure(session)`, `dsh-context` `/overview`.

---

## 1. Summary

The panel already shows `used / window` tokens per loaded thread (0001 M3). This adds
cumulative tokens and estimated cost per thread and per project, plus a small 7-day sparkline.

## 2. Current state

- 0001 M3 shows live pressure only, not cumulative spend.
- `dsh-context` already computes cost/token breakdown; reuse it rather than recomputing.

## 3. Constraints

1. Read-only; no new billing source — cost is an estimate from `dsh-context`'s price list.
2. Defer until 0003 (edit) and 0004 (lifecycle) land, so the panel's shape is stable.

## 4. Milestones + acceptance

- **M8a — cumulative tokens + estimated cost per thread and per project.** Accept: the panel
  shows totals and cost; a fresh thread starts at zero.
- **M8b — a 7-day token sparkline per project.** Accept: the sparkline reflects `dsh-context`
  history.

## 5. Verification

Same as 0001; visual: totals and sparkline match `dsh-context` within its estimate.
