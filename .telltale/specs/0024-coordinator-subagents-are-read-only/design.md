# Spec 0024 — Coordinator subagents are read-only

- **Status:** ✅ Implemented — phase 1 built 2026-12-18 and checked live by the owner: a coordinator's subagents are denied 55 tools that write files, reach other sessions, delegate, change the host or write to GitHub, and run in DSH's read-only sandbox, so their bash cannot write; subagents that outlive a reload are restricted again.
- **Scope:** Makes the subagents a coordinator spawns (scouts, reviewers) read-only
  when DSH creates them. sensencajo hides the tools that write files, reach other
  sessions, delegate, schedule or change the host, and puts the subagent's session in
  DSH's `read-only` sandbox, so its `bash` and file tools cannot write. The
  coordinator protocol says so. Touches `index.js` and its tests. Contract change: a
  coordinator's subagents gain a deny list and a `sandbox/mode` event in their own
  session log. No new event types (0001 row 2): `sandbox/mode` is DSH's own. No new
  wakes (0002 row 2). No shipped presets.
- **Related:** 0002 row 12 and 0023 row 1 (the deny on threads and their subagents,
  which this spec mirrors for the coordinator's subagents), 0015 (the protocol line
  that sends read-only work to subagents), 0022 row 6 (the review brief: "You are
  read-only: change nothing"), 0009 and 0012 (presets per thread and per coordinator,
  unchanged). The roadmap's step 7 in `reports/Sensencajo orchestration and cost.md`
  ("Role presets bundle"). The owner chose this runtime lock over shipped presets and
  a scout tool on 2026-12-18.

---

## 1. Summary

A coordinator's subagent can read, search, run read-only commands and fetch from the
web, and nothing else. sensencajo restricts it when DSH creates it: one deny list, the
same mechanism threads already use, plus DSH's `read-only` sandbox on its session. No
preset is shipped, so nothing has to follow DSH's `standard` preset as it changes.

## 2. Motivation

The coordinator protocol sends read-only work to subagents: finding code, gathering
facts, critiquing a draft, reviewing a thread's change (`index.js:73`), and, since
0022, the per-criterion review of every done report (`index.js:93`). The review brief
opens with "You are read-only: change nothing" (`store.js:463`). Both are prose.

A coordinator's subagent runs whatever preset its parent runs. Every sensencajo
session on the owner's machine runs DSH's `standard` preset (`store.json`:
`defaults.defaultPreset` and `defaultCoordinatorPreset` are `standard`). Its subagent
tool row allows no preset choice (`dsh-web-app/presets/standard.patch.yml:96-102`), so
the child gets the full `standard` toolset: `write`, `edit`, `apply_patch`, `bash` in
the `workspace-write` sandbox, scheduling, `session_send_message`, and the tools of
other plugins such as tersio's `rtk_run`. The child's cwd is the coordinator's, the
project's home folder, and a reviewer reads a thread's worktree by path.

What a writing subagent breaks:

- A reviewer that "fixes" what it reviews changes the thread's worktree under the
  thread, and its verdict then describes its own edit.
- A scout can write into a repository no thread owns, outside any branch's review.
- `session_send_message` lets it steer a thread directly, around the hub (0002 row 1).

No incident has been seen yet. The roadmap ranked role presets seventh, and the
owner asked for them on 2026-12-18.

## 3. Current state

- `equip` (`index.js:1403-1453`), run on `agent/created`, handles three cases:
  - a project's coordinator gets sensencajo's tools and protocol;
  - a recorded thread gets `tools.restrict({ deny: THREAD_DENIED_TOOLS })` and the
    thread protocol;
  - a subagent whose chain reaches a recorded thread (`threadRootOf`, `index.js:1455`)
    gets the same deny.

  A coordinator's subagent matches none of the three and is left as DSH made it.
- `threadRootOf` walks `session.header.parentSession` while `origin` is `subagent`,
  through `ctx.agents.get(id)`.
- DSH facts (DSH 0.3.0-rc.2):
  - A restriction on a scope filters the tools it inherits, global and ancestor; the
    scope's own registrations stay exempt (`docs/subsystems/tools.md:240`). `deny`
    accepts a name nothing offers.
  - A child's sandbox mode is the mode its session's last `sandbox/mode` event names.
    The child copies only its parent's explicit override, and "later child switches
    still win" (`dsh-subagent/src/child-agent.ts:244-275`). DSH's own write path is
    `session.append('sandbox/mode', { mode })` (`dsh-sandbox-policy/src/session-mode.ts:53-55`),
    read back with `sandboxPolicy.overrideOf(session)`.
  - `read-only` confines `bash`, `pwsh`, the file tools and terminals: writes are
    denied, only `/dev/null` stays writable (`docs/subsystems/sandbox.md:11`).
    `bwrap` is installed on the owner's machine.
  - A child's approval policy is pinned to `never`, so it cannot be granted an
    escalation (`child-agent.ts:225-230`). The Host depth limit is 1, so it has no
    working `subagent` tool.

## 4. Goals / Non-goals

**Goals**

- A coordinator's subagent cannot write a file, through any DSH tool or `bash`.
- It cannot message, start or steer another session, delegate, schedule, or change
  plugins, hosts or worktrees.
- The coordinator knows its subagents are read-only, so it sends them no write work.

**Non-goals**

- Shipped presets (`sensencajo-scout`, `sensencajo-reviewer`,
  `sensencajo-coordinator`). They would copy DSH's `standard` rows and drift from them.
  The owner chose the runtime lock (2026-12-18).
- Pinning the subagent's model. With `standard`, a subagent runs on the Host default
  model (flash) unless the coordinator names one, and 0022 row 6 asks for the review
  on the coordinator's own model.
- Network limits. `web_fetch`, `web_search` and network from `bash` stay: scouts
  gather facts from the web.
- Locking the coordinator itself. It edits no repository by protocol (0015). A
  coordinator that writes is a separate question.

## 5. Design

### 5.1 Finding a coordinator's subagent (P1)

`threadRootOf` becomes `subagentRootOf(agent)`. It does the same walk, and returns
`{ kind: 'thread', id }` at the first recorded thread or `{ kind: 'coordinator', id }`
at the first project's coordinator, whichever it meets first; otherwise `undefined`.
`equip`'s third case uses it: a thread root keeps today's deny, a coordinator root
gets §5.2 and §5.3. A thread's subagent is unchanged.

### 5.2 The deny (P1)

One frozen constant, `SUBAGENT_DENIED_TOOLS`, restricted with `tools.restrict({ deny })`
on the subagent's `ctx`:

- **Files** (the sandbox refuses them too; hiding them saves the model failed calls):
  `write`, `edit`, `apply_patch`, `str_replace_editor`.
- **Other sessions:** `session_send_message`, `send_message`, `interrupt_agent`,
  `project_thread_start`, `project_thread_message`, `project_memory_write`,
  `im_send`, `im_reply`, `im_send_file`.
- **Delegation:** `subagent`, `subagent_fork`, `workflow`, `ralph`.
- **Host:** `plugin_manager`, `plugin_market`, `schedule_create`, `schedule_edit`,
  `job_kill`, `enter_worktree`, `exit_worktree`, `change_host`.
- **Shells outside DSH's sandbox:** `rtk_run` and `codegraph_sync` (tersio's; they run
  through tersio's own process calls).

The list includes every name of `THREAD_DENIED_TOOLS`.

### 5.3 The sandbox (P1)

When it equips a coordinator's subagent, sensencajo appends
`sandbox/mode { mode: 'read-only' }` to the subagent's session, unless
`sandboxPolicy.overrideOf(agent.session)` already reads `read-only`. A resumed
subagent therefore gets no second event. The event lives in the subagent's own log,
so the mode holds across restarts. With no `sandboxPolicy` service, nothing is
appended, and sensencajo warns once per subagent:
`sensencajo: subagent <id> of a coordinator has no read-only sandbox: DSH has no sandbox policy`.
The deny still applies.

### 5.4 The protocol line (P1)

In `coordinatorProtocol`, the line that sends read-only work to a subagent gains, at
its end: "Your subagents are read-only: they cannot write files, run commands that
write, message sessions or delegate."

## 6. Tests

- `test/coordinator.test.js`, the test that records each `tools.restrict` call:
  - a coordinator's subagent, and its subagent, are denied exactly
    `SUBAGENT_DENIED_TOOLS`;
  - its session gets one `sandbox/mode` `read-only` event, and none when its override
    already reads `read-only`;
  - with no `sandboxPolicy`, the deny still applies and one warning is logged;
  - the coordinator is denied nothing, threads and their subagents keep
    `THREAD_DENIED_TOOLS`.
- The coordinator protocol test: §5.4's sentence is present, word for word.
- Not tested: DSH enforcing the sandbox. The owner's live check covers it.

## 7. Out of scope

- **An allow-list.** It would also stop tools no one has written yet, but DSH refuses
  an `allow` name the scope does not inherit, so the list would depend on what each
  machine mounts. Revisit if a new writing tool appears.
- **A setting for the deny list.** No second list is asked for.
- **Read-only checks for the reviewer.** Under `read-only`, a check that writes temp
  files fails, and the reviewer answers `unproven`. The done gate (0016) already ran
  the check in the worktree.

## 8. Risks

- **Preset tools may escape the deny.** DSH exempts a scope's own registrations from
  its restriction. If the child's preset registers `write` and `edit` on the child's
  own scope, the deny misses them. The sandbox still refuses their writes. The live
  check shows which holds.
- **No enforcing sandbox.** If the owner's DSH runs `bash` unconfined, `read-only` does
  nothing for `bash`. The live check shows it: a subagent's `touch` must fail.
- **Restriction after the first step.** `agent/created` may fire after the child's
  first model step. The window is one step. The live check asks the subagent to write
  first.
- **A new writing tool** from another plugin passes a deny list. The risk is accepted;
  see §7.
- **Reviewer checks that write** come back `unproven` (§7).

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Lock, sandbox, protocol line.** §5.1–5.4, rows 1–5. About 2 hours. Live
  check: the coordinator spawns a subagent that tries to write a file with `write`
  and with `bash`, then to message a thread; all three must fail, and a read must
  work.
