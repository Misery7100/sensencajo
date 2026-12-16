# Spec 0005 — GitHub right-sidebar panel

- **Status:** 🚧 Draft — not started. Depends on 0001.
- **Scope:** A read-only `sidebar.right.pane.tab` panel listing open PRs for the project's
  `repos[]`, via the installed `dsh-github` plugin and/or GitHub MCP tools. Touches `client.js`
  and a small host route or direct MCP use.
- **Related:** `sidebar.right.pane.tab` slot (keyed); `dsh-github` plugin; GitHub MCP.

---

## 1. Summary

The right sidebar shows the project's open PRs: title, repo, branch, CI state (if available),
and a link. Read-only — no merge, no CI polling.

## 2. Current state

- The project stores `repos[]` (`owner/repo`) but nothing consumes it.
- `dsh-github` and GitHub MCP are installed but only reachable from the chat, not a panel.

## 3. Constraints

1. Read-only panel; no auto-merge, no CI polling, no new credentials.
2. Data comes from the existing GitHub source (`dsh-github` or GitHub MCP); do not add a
   new client or token.

## 4. Milestones + acceptance

- **M7a — register `sidebar.right.pane.tab` key `sensencajo-github`.** Accept: the tab
  appears in the right sidebar for a project.
- **M7b — list open PRs per `repos[]`.** Accept: open PRs show with repo, branch, link; an
  empty repo shows "no open PRs".

## 5. Verification

Same as 0001; visual: the right-sidebar tab lists the project's open PRs.
