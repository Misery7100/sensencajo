# Spec 0044 — The sidebar nests threads under their current coordinator

- **Status:** 🚧 In progress — phase 1 built 2026-12-23: while dsh-hookah-ui 0.4.0 or later is installed, its sidebar nests every thread under its project's current coordinator, after a rollover and for threads started from the panel too, and each coordinator stays at the top level. Next: the owner's live check on forze after a DSH restart.
- **Scope:** dsh-hookah-ui 0.4.0 nests a session in DSH's sidebar under the
  owner another plugin names for it, through an optional client service,
  `sessionOwners` (its spec 0038). This spec fills that service: every thread
  belongs under its project's current coordinator. It touches `index.js` (one
  read-only route), `client.js` (one reader in `apply`), `README.md` and tests.
  Contract changes: a new route, GET /sensencajo/owners. Without dsh-hookah-ui
  nothing changes. Not covered: labels or folds in the sidebar, short thread
  titles.
- **Related:**
  - dsh-hookah-ui spec 0038 (the service, commit `b3328c6`) and 0006 (nesting).
  - 0010 row 18 (the coordinator is pinned), 0013 rows 4 and 5 (a thread is
    born in its coordinator's workspace), 0027 row 9 (the rollover).
  - 0004 row 3 (archived is DSH's archive set).

---

## 1. Summary

sensencajo's server answers which session each thread and coordinator belongs
under. While dsh-hookah-ui's service is there, sensencajo's client reads that
answer every 5 seconds and hands it over, whether or not sensencajo's panel is
open. After a rollover all threads move under the new coordinator, and threads
started from the panel nest too.

## 2. Motivation

DSH writes a session's parent once, when it creates the session, and it names
who created it. Three cases nest wrongly:

1. A coordinator rolls over. The old one is archived, and every thread it
   started goes to the sidebar's top level.
2. A thread started from the panel has no parent, so it never nests.
3. A coordinator that a chat session started has that chat as its parent.
   Nesting is one level deep, so its threads land under the chat, not under it.

The owner asked for this on 2026-12-20, after a forze rollover. Rewriting the
parent in DSH's session log was declined the same day.

## 3. Current state

- `index.js::spawnThread` creates a thread with `parentSession` set to the
  coordinator when the coordinator's tool asked for it, and with none when the
  owner did. `index.js::openCoordinator` sets it to the calling chat, if any; a
  rollover's successor has none.
- `project.coordinatorSessionId` is the current coordinator. A rollover changes
  it before the successor is created and puts it back if that fails.
- `client.js::usePanelState` reads GET /sensencajo/state every `refreshMs`
  (5000 by default), only while sensencajo's page is mounted. That answer holds
  every thread's task and last report.
- `sessionOwners.set(source, map)` replaces the source's whole map and returns
  a dispose that clears the source whatever it has set since. Setting an
  unchanged map redraws nothing. A session named as its own owner stays at the
  top level.
- A named owner takes the place of the header's parent, and an archived owner
  leaves its sessions at the top level.

## 4. Goals / Non-goals

**Goals**

- Every thread DSH's sidebar lists nests under its project's current
  coordinator, within one refresh of a rollover or a start.
- It works with sensencajo's panel closed.

**Non-goals**

- Requiring dsh-hookah-ui: DSH's own sidebar has no nesting.
- Instant moves: up to 5 seconds late is accepted.

## 5. Design

### 5.1 The route

GET /sensencajo/owners, registered like /sensencajo/state (`kind: 'exact'`,
`resource`), answers

```js
{ refreshMs: cfg.refreshMs, owners: { [coordinatorId]: coordinatorId, [threadId]: coordinatorId } }
```

For each thread in the store that has no `removedAt` and is not in DSH's
archive set, the owner is its project's `coordinatorSessionId`. Each such
coordinator is its own owner. A project without a coordinator adds nothing, so
its threads keep DSH's parent. A resolved thread is still listed in the
sidebar, so it is in the map.

### 5.2 The client

In `apply(ctx)`:

```js
ctx.inject(['sessionOwners'], (scope) => scope.effect(() => {
  // read the route now and every refreshMs; scope.sessionOwners.set(NS, owners)
}))
```

- The callback runs only while the service exists, so without dsh-hookah-ui no
  request is made.
- A read that fails keeps the last map and tries again after 5000 ms.
- The effect's dispose stops the timer, aborts a running read and clears the
  source. A read that ends after the dispose sets nothing.

## 6. Tests

- Route: a coordinator, its tool-started and panel-started threads, an
  archived, a removed and a resolved thread, a project without a coordinator, a
  second project, and the map after a rollover.
- Client: no request without the service; the map is set and set again; a
  failed read keeps it; the dispose clears it and a late read sets nothing.
- With dsh-hookah-ui's own `createSessionOwners` and `deriveGroups`, outside
  this repository's suite: the map from a real store nests as intended.

## 7. Out of scope

- A push instead of a poll. The answer is small and an unchanged one redraws
  nothing. A longer delay than 5 seconds being noticed would change that.

## 8. Risks

- One more small request every 5 seconds per open DSH tab. Accepted.
- The service's contract is dsh-hookah-ui's. If it changes, the client's
  callback may throw in its own scope; the panel is not affected.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The route and its reader.** Rows 1 to 4. Waits on nothing:
  dsh-hookah-ui 0.4.0 ships the service.
