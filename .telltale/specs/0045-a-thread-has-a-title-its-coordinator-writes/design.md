# Spec 0045 — A thread has a title its coordinator writes

- **Status:** 🚧 In progress — phases 1 and 2 built 2026-12-23 and 2026-12-24: the coordinator gives each thread a short title when it starts it, shown in DSH's sidebar and header, in the panel, on the pull request sensencajo opens and in the rollover brief; each new coordinator session is named after its project. Seen live 2026-12-24: forze's coordinator left the title out of its first two starts (p0#1). Next: phase 3, then the owner's live check on forze.
- **Scope:** the coordinator gives each thread a short title when it starts it.
  sensencajo sets it as the session's title in DSH and shows it in its own
  panel, as the pull request's title and in a rollover's brief. It touches
  `index.js`, `client.js` (one tooltip and one scrub), `store.js` (a comment)
  and tests. Contract changes: the spawn tool requires `title` beside `task`;
  GET /sensencajo/state and /sensencajo/pulls give a thread's title as its
  `task` when it has one, and the state route adds `fullTask`. Phase 2 gives
  each new coordinator session a fixed title. Not covered: a title field in the
  New thread dialog.
- **Related:**
  - 0005 row 6 (the pull request's title), 0027 row 11 (the rollover's thread
    lines), 0028 row 55 (how the panel's texts name threads), 0020 row 6 (what
    the spawn tool's schema requires).
  - DSH's `dsh-session-title` (the `sessionTitle` service).

---

## 1. Summary

The spawn tool asks for a `title`. sensencajo keeps it on the thread, names the
DSH session with it before the thread's first message, and uses it wherever it
showed the task as the thread's name. A thread without one reads as before.

## 2. Motivation

DSH names a session after the first five words of its first message. A
thread's first message is its whole task, so forze's sidebar shows "Prepare the
0.29.0 release of" and "Close tracker #1224 (morzecrew/forze):". sensencajo's
own rows show the start of the same task, cut by the row's width, and a pull
request it opens takes the task's first 72 characters. The owner asked for
proper titles on 2026-12-23, and proposed that the coordinator write them.

## 3. Current state

- `index.js::spawnThread` stores `task` and sends it as the session's first
  user message. Nothing sets a title.
- DSH's `sessionTitle.rename(session, title)` appends a `session/title` event
  with the source `user`. That pins it: neither the first-words fallback nor an
  optional title generator replaces it later. DSH cuts a title at 80 bytes. Its
  scheduler names the sessions it starts the same way.
- `index.js::rolloverState` lists a thread by branch, session id and state, so
  a successor cannot tell what a thread is for.
- `store.js::prTitle` makes one line of at most 72 characters of a task.

## 4. Goals / Non-goals

**Goals**

- A thread the coordinator starts reads by its title in DSH's sidebar and
  header, in sensencajo's panel and on its pull request.

**Non-goals**

- Renaming threads that exist: all of them are archived.
- Following a rename the owner makes in DSH: the panel keeps the coordinator's
  title. DSH keeps the owner's, since sensencajo sets a title only once.

## 5. Design

### 5.1 The tool

`title` joins `task` in the schema's `required`. The code still accepts a call
without it, so a missing title never costs a refused start. An escalation given
no title takes the title of the thread it replaces.

Phase 3 reverses the second sentence. On 2026-12-24 forze's coordinator had the
new schema and still left the title out of two starts in a row, as its earlier
calls in the same conversation had, and DSH does not check a tool's required
fields. A call without a title, or with a blank one, is now refused with a
message that says what to send. The refusal costs one repeated call of about
7 KB; naming the thread from its task's first line would cost none, but gives
the task's opening and not a title. An escalation may still leave it out, and
one that replaces an untitled thread stays untitled. Threads the owner starts,
in the panel or by command, need no title.

### 5.2 Naming the session

In `spawnThread`, once the worktree exists and before the first message:

```js
try { if (title) ctx.get('sessionTitle')?.rename(handle.agent.session, title) } catch { /* logged */ }
```

Naming before the first message means DSH never writes its own title first.

### 5.3 Showing it

The state and pulls routes give `title ?? task` as `task`, so every row, label,
dialog and quoted name follows without a change of its own. The full task stays
one hover away, as `fullTask`.

### 5.4 Coordinator sessions

A coordinator's first message is its brief, so DSH names it "You are the
coordinator of" or, after a rollover, "You take over as coordinator". Every
project's coordinator then reads the same in the sidebar. `openCoordinator`
makes both kinds, so it names the session '<project name> coordinator' before
it sends the brief, with the same call and the same handling of a missing or
refusing service as a thread. The title is fixed: there is one coordinator per
project, so its project says all there is to say. The owner asked for this on
2026-12-24.

## 6. Tests

- Spawn: the title is normalized, stored and set once before the first message;
  no title, a blank one, no service and a service that throws; an escalation
  inherits it; a queued start keeps it.
- Routes: state, pulls and quoted names give the title; `fullTask` only then.
- Client: the row shows the title, its tooltip the full task.
- The pull request's title and the rollover's lines, with and without a title.
- Coordinator: a new one and a rollover's successor are titled before their
  brief; no service and a service that throws still send the brief.
- Refusal: no title and a blank one are refused with row 1's message before any
  session, worktree or queued start exists; an escalation without one starts.
- With DSH's own title service, outside this repository's suite: the title
  survives the first message.

## 7. Out of scope

- A small model that writes titles. The coordinator already knows what the
  thread is for, and DSH ships an optional generator for everyone else.
- A title field in the New thread dialog and in the slash command. The owner
  can rename a session in DSH's sidebar. Threads started there often and left
  unnamed would change that.

## 8. Risks

- A coordinator may write a poor title. The parameter's description gives the
  form and an example, and the full task is still in the tooltip.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Titles everywhere a thread is named.** Rows 1 to 5. Waits on nothing.
- **P2 — Coordinator sessions.** Row 7. Waits on P1.
- **P3 — A start without a title is refused.** Row 1 as amended on 2026-12-24.
  Waits on P1.
