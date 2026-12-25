# Spec 0048 — The coordinator carries only the tools it uses

- **Status:** ✅ Implemented — phase 1 built 2026-12-25: a coordinator starts without 55 tools its job never needs, about 13,000 tokens less in each request on forze; the list is in Settings under the coordinator model, and empty means the default. Seen live on forze 2026-12-25: 59 tools instead of 114, about 22,000 tokens less at the start; the field checked by the owner.
- **Scope:** a global setting lists tools a coordinator does not get, with a
  default for tools that do not fit its job. It touches `index.js`,
  `client.js`, `README.md` and tests. Contract changes: coordinators lose the
  listed tools at their next start; `GET /sensencajo/state` and the defaults
  route carry the list. Not covered: threads and subagents, whose denied tools
  stay as they are; a list per project.
- **Related:** 0002 rows 11 and 12 and 0024 row 2 (tools denied to threads and
  subagents); 0007 and 0039 (Settings fields).

---

## 1. Summary

Every tool a session has is described in every request it makes. The
coordinator stops carrying those it never uses.

## 2. Motivation

From forze's logs, 20 to 25 December 2026: the coordinator is offered 114
tools, 129,000 characters of descriptions, about 32,000 tokens in each of its
2,192 requests. It never called 78 of them, 87,000 characters. At list prices
those cost about $3.6 in five days, 5% of everything. Some also contradict its
rules: it may not merge, run workflows or work in a worktree.

## 3. Current state

- `equip()` in `index.js` registers sensencajo's tools on a coordinator's agent
  and denies it nothing. Threads and subagents get
  `agent.ctx.tools.restrict({ deny })` with fixed lists.
- DSH leaves a denied tool out of the request. A denied name that does not
  exist is ignored, as the fixed lists already rely on.
- Settings › Sensencajo saves through `setDefaults`, which refuses unknown keys
  and wrong types.

## 4. Goals and non-goals

Goals: fewer tokens in each coordinator request; the owner can change the list
without a new version.

Non-goals: guarding against misuse. The rules and DSH's approvals do that.

## 5. Design

- **The setting** `coordinatorHiddenTools` in `store.data.defaults`: an array
  of tool names. Absent means the default list; an empty array means none.
- **The default** holds DSH's artifact, workflow, plugin, daemon, worktree,
  goal and MCP resource tools, `subagent_fork`, `present`, `todo_write`,
  `cordis_inspect`, `read_image` and `summon_experts`, and the GitHub tools
  that write to a repository or read what no coordinator asked for: 56 names.
  Searches, issues, pull requests, checks and job logs stay.
- **Applied** when `equip()` equips a coordinator, so to each coordinator that
  starts, and to a live one when sensencajo loads. Never to `sensencajo_` tools.
- **Settings:** a field in the group Defaults, under the coordinator's model:
  label `Tools the coordinator does without`, one name per line, 6 rows.

## 6. Tests

1. A coordinator is denied the default list; a thread and a subagent keep
   theirs unchanged.
2. A stored list replaces the default, and an empty one denies nothing.
3. `setDefaults` splits nothing itself: it takes an array of names, trims them,
   drops blanks and repeats, and refuses anything else and any `sensencajo_` name.
4. The field shows the list one per line and saves an array.

## 7. Out of scope

- **Hiding by pattern.** Names are what DSH takes.
- **Finding unused tools by itself.** A tool unused for five days may be the
  one an incident needs; the owner decides.

## 8. Risks

- **A coordinator misses a tool it needs.** It says so, and the owner takes the
  name off the list; the next coordinator has it. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The list, its default and the field.** All of §5.
