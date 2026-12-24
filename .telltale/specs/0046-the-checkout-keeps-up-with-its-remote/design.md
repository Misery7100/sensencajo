# Spec 0046 — The checkout keeps up with its remote

- **Status:** ✅ Implemented — phase 1 built 2026-12-24: after each merge the coordinator follows and before each new thread, sensencajo fetches the branch a project's checkout is on and fast-forwards it when no local work is in the way; otherwise the checkout stays as it is and the coordinator is told why. Seen live on forze the same day, with #1250.
- **Scope:** after a merge sensencajo sees, and before each new thread, it
  fetches the branch a project folder has checked out and fast-forwards that
  checkout, when Git can do so without touching a changed file. When it cannot,
  the thread starts from the fetched commit instead. The coordinator is told to
  stop doing this itself. It touches `index.js`, `README.md` and tests.
  Contract changes: sensencajo now moves the owner's own checkout forward
  without asking; a merge's message and a start's reply may end with a sentence
  about a folder. Not covered: a setting to turn it off, folders of other
  projects, a schedule.
- **Related:**
  - 0005 rows 1 and 2 (what sensencajo may push, and how it runs Git), row 13
    (a thread's merged pull request); 0042 rows 1 and 5 (the merge message);
    0013 row 5 (how a thread's worktree is made); 0020 row 8 (an escalation
    starts at the failed branch).
  - DSH's `dsh-experimental-worktree` (`worktrees.create`, its `from`).

---

## 1. Summary

A project folder's checkout follows its remote branch without a model or an
approval. New threads start from the newest commit even when the checkout has
to stay where it is.

## 2. Motivation

DSH makes a thread's worktree from the folder's `HEAD`. After a merge on
GitHub the local branch is behind, so the next thread starts from old code.
forze's coordinator met this at least five times by 2026-12-21 and wrote down a
remedy: fast-forward the main checkout after every merge. Its sandbox does not
include that checkout, so each time DSH asks the owner to run the command with
full access. From 2026-12-21 to 2026-12-24 this step caused all seven of the
coordinators' sandbox prompts. One waited ten hours; one failed unanswered and
was asked again. The owner asked on 2026-12-24 to settle it properly.

## 3. Current state

- `index.js::spawnThread` calls `worktrees.create(agent, { name })`, or with
  `from: <failed branch>` for an escalation. Without `from`, DSH uses `HEAD`.
- `worktrees.create` can fetch by itself (`fetch: true`), under the session's
  sandbox. forze's coordinator found that ssh fails there: `~/.ssh/config`
  belongs to root, reads as nobody's inside the sandbox, and ssh refuses it.
- `index.js::quiet` runs git and gh outside the sandbox with `execFile`, no
  shell and no prompts, for pull requests: a push, and a fetch in a thread's
  worktree. `git ls-remote` reaches forze's remote that way, also from an empty
  environment.
- `index.js::lookAtWait` tells the coordinator of a merge;
  `index.js::settlePullRequest` handles a merge of a thread's own pull request.

## 4. Goals / Non-goals

**Goals**

- No approval and no model step to keep a project's checkout current.
- A new thread starts from the newest commit of the branch the folder is on.
- Nothing the owner has changed or committed there is ever touched.

**Non-goals**

- Merging, rebasing or resolving anything in the checkout: only a fast-forward.
- Following a branch the folder does not have checked out.

## 5. Design

### 5.1 `freshen(dir)`

One function in `apply`, next to `quiet`, which it runs Git through:

1. `symbolic-ref HEAD`, then `for-each-ref` for that branch's upstream: its
   tracking ref, its remote and the branch's name there. No Git, a detached
   `HEAD`, no upstream, or an upstream in the same repository: nothing to do,
   and nothing said.
2. `fetch --no-tags --no-recurse-submodules --no-write-fetch-head
   --no-auto-maintenance <remote> +<remote branch>:<tracking ref>`, for at most
   30 seconds. These are the flags DSH's own worktree fetch uses. Only the
   tracking ref moves.
3. `rev-list --left-right --count HEAD...<tracking ref>` tells the four cases
   apart:

| Local commits | Remote commits | What happens |
|---|---|---|
| any | none | nothing: the checkout has everything |
| none | some | `merge --ff-only --no-autostash <commit>`; when Git refuses, the thread starts from that commit |
| some | some | nothing: threads start from the local branch, as before |

Every command gets `-c core.hooksPath=/dev/null -c core.fsmonitor=false`: a
thread can write the repository's Git directory (DSH grants it so it can
commit), and a hook it left there would otherwise run outside the sandbox.

Git itself refuses the fast-forward when a changed or untracked file is in the
way, and leaves the checkout as it was. `--no-autostash` keeps an owner's
`merge.autoStash` from stashing their work. Calls for one folder run one after
another. `freshen` never throws.

### 5.2 Where it runs

- `spawnThread`, right before `worktrees.create`, for every start but an
  escalation: by tool, by command, from the panel or from the queue.
- `lookAtWait`, for a merge, over every folder of the project, before the
  message is sent.
- `settlePullRequest`, for a merge, over the thread's own folder.

### 5.3 What is said

`freshen` gives one sentence per folder. The merge message always carries it;
a start's reply only when the folder is not up to date. The words are in row 5.

### 5.4 The coordinator's rules

One line under "Who does what" says sensencajo does this and that the
coordinator should not, even when its memory lists it as a step: forze's does.

## 6. Tests

- With real repositories: a remote, a clone and a second clone that pushes.
  Behind, level, ahead, diverged, a changed file in the way, a changed file not
  in the way, an untracked file in the way, no upstream, detached, no Git, a
  remote that is gone.
- A planted `post-merge` hook does not run; `merge.autoStash` does not stash.
- A start passes `from` only when the checkout stays behind; an escalation is
  left alone; a failed fetch never refuses a start.
- The merge message and a start's reply, word for word. The rule's line.
- Not in the suite: ssh. `git ls-remote` was checked by hand, see §3.

## 7. Out of scope

- A setting to turn it off. The owner asked for this step to stop needing
  them; an owner who wants the checkout left alone would change that.
- DSH's own `fetch: true` on `worktrees.create`: see §3. It would also leave
  the checkout, which the coordinator and its subagents read, behind.
- Letting the coordinator write there, through DSH's writable folders or full
  access: the first opens the checkout to every thread, the second drops the
  prompt for every command.
- Answering DSH's approval request for this command: sensencajo would have to
  recognise a command a model wrote and give it full access.

## 8. Risks

- Files in the owner's checkout change while they have it open. Only files
  without local changes do, and only to what is already merged.
- A program named in the repository's own Git configuration, such as an ssh
  command or a filter, still runs outside the sandbox, as it does for 0005's
  push and for the owner's own Git commands. Accepted: overriding these would
  break repositories that need them.
- An unreachable remote delays a start by up to 30 seconds. It starts from the
  local branch and says so.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The checkout keeps up.** All rows. Waits on nothing.
