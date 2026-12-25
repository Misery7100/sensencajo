# sensencajo

## Checks

A project can set one check command per folder, in the project's Settings. When a
thread ends a turn with `Status: done`, sensencajo runs that folder's command in the
thread's worktree, through DSH's shell and under the thread's sandbox. A failed check
goes back into the same turn, up to `checkRetries` times. Each time, the thread gets
the check's failing lines and last lines, at most 2000 characters. The last result
goes into the thread's report to the coordinator, which counts a done report only
when its check passed or no check ran. Only the command you set ever runs; no model
can set or change one.

The check is the one full run of the suite for a done report: threads and the fresh
reviewer rely on it instead of running the suite themselves, so keep it fast enough
to finish within `checkTimeoutMs`.

### What the command gets

- Its working directory is the thread's worktree.
- `SENSENCAJO_BASE_COMMIT` holds the commit the worktree was made from. Compare
  against it, not against `main`, which moves on while the thread works.
- A new worktree has no installed dependencies: no `node_modules`, no `.venv`.
  Install them first, or call tools installed outside the worktree (`npx -y`, `uvx`,
  global installs):

  ```
  npm ci --prefer-offline --no-audit --fund=false && npm test
  uv sync --frozen -q && uv run pytest -q
  ```

### Guard the files threads must not change

Make the check fail when a thread changed the tests or the check's own configuration:

```
git diff --quiet "$SENSENCAJO_BASE_COMMIT" -- tests/acceptance .dependency-cruiser.cjs .dependency-cruiser-known-violations.json && npm test
```

Keep the files you guard out of files threads edit for their work. For example, keep
import-linter's contracts in `.importlinter`, not in `pyproject.toml`.

Or list them under **Check files** in project Settings, one glob per line. A
thread that changed one is sent back before its check runs, with the files named, unless
its scope names the file.

### Fitness checks

Each of these fails only on new violations once given a baseline, so a thread never
fails on debt it did not create.

- **Dependency cycles and layering, JS/TS:** run
  `npx depcruise src --config .dependency-cruiser.cjs --baseline` once and commit the
  baseline file it writes. Then check with
  `npx depcruise src --config .dependency-cruiser.cjs --ignore-known`.
- **Layers, boundaries and cycles, Python:** `lint-imports`, with layers, forbidden,
  protected and `acyclic_siblings` contracts, and `ignored_imports` for today's
  exceptions.
- **Coverage of changed lines:** after a test run that writes `coverage.xml`, run
  `diff-cover coverage.xml --compare-branch="$SENSENCAJO_BASE_COMMIT" --fail-under=80`.
- **Duplication, optional:** `jscpd src --threshold <today's percentage>`.

Not suggested:
- madge has no baseline mode, so it fails from day one in a repository with cycles.
- pydeps always exits 0.
- ESLint's `import-x/no-cycle` missed cycles that the tools above found.

For example, a JS/TS project:

```
npm ci --prefer-offline --no-audit --fund=false && git diff --quiet "$SENSENCAJO_BASE_COMMIT" -- .dependency-cruiser.cjs .dependency-cruiser-known-violations.json && npx depcruise src --config .dependency-cruiser.cjs --ignore-known && npx vitest run
```

And a Python project with uv:

```
uv sync --frozen -q && git diff --quiet "$SENSENCAJO_BASE_COMMIT" -- .importlinter && uv run lint-imports && uv run pytest -q --cov=src --cov-report=xml && uvx diff-cover coverage.xml --compare-branch="$SENSENCAJO_BASE_COMMIT" --fail-under=80
```

### telltale

A project that gates on telltale should name it by absolute path. DSH's `PATH` has
telltale only while telltale's DSH plugin is loaded:

```
~/.dsh/profiles/web/node_modules/@morzecrew/telltale/plugin/bin/telltale check --base "$SENSENCAJO_BASE_COMMIT"
```

## Reviews

When a thread with acceptance criteria reports done, sensencajo has a fresh reviewer read
the change before the coordinator hears of it, unless the project's check failed. The
reviewer is a read-only subagent of the coordinator. It runs on the project's Reviewer
model, else on the one in Settings, else on DSH's default subagent model.

- The coordinator gets one report with the verdict in it: the counts, every broken or
  unproven criterion and every departure in the reviewer's words, and the path of the full
  reply. What to do about it stays the coordinator's call.
- When the review cannot run, takes longer than 45 minutes, or the thread goes on with
  another turn, the report says so, and the coordinator starts a review itself. It cannot
  resolve the thread without one.
- No review runs while the project is paused, or for the rounds in which a thread answers
  its own pull request.
- When a bot, CI or you find a defect a review missed, the coordinator proposes a review
  rule: a question every later review of the project asks. It counts once you add it on the
  project page; the project's Settings hold the list.
- A report owes no new review when the last one held every criterion and nothing changed
  since, or only files your Skip review list names.

## The coordinator's tools

Every tool a session has is described in each request it makes. A coordinator starts
without the ones its job never needs, such as DSH's artifact, workflow and daemon tools and
the GitHub tools that write to a repository. The list is in Settings, under the coordinator
model: take a name off it and new coordinators have that tool again, or empty it for the default list.

## Work while a merge waits

The coordinator goes on with other work while a pull request waits for your merge, and is
reminded when one is ready and nothing else runs. When it starts a thread whose scope
shares files with other open work, sensencajo names that work, so it can wait instead.

## Your checkout

sensencajo keeps each project folder's own checkout level with its remote branch, so
new threads start from the newest code. It does this before each new thread, and when a
pull request merges that the coordinator follows or that sensencajo opened: it fetches the
branch the folder has checked out, then fast-forwards the checkout. A thread that takes over
from a failed one starts from that thread's branch instead.

- It never touches your work. When a file you changed or added is in the way, ignored files
  included, the checkout stays as it is, and the thread starts from the fetched commit
  instead.
- When your branch has commits of its own, the checkout stays as it is and threads
  start from your branch.
- It never resets, stashes, switches branch, commits or pushes there.
- A folder with no remote branch to follow is left alone.
- The repository's own Git hooks, such as `post-merge`, do not run for it: a thread can
  write them, and they would run outside its sandbox.

## Other plugins

**tersio.** Threads cannot use tersio's `rtk_run`, because it runs every command in
your home folder instead of the thread's worktree. They use DSH's `bash` instead.
While tersio's RTK mode is on, tersio sends every `bash` command through the `rtk`
binary, and without that binary every `bash` call fails with `rtk is not installed`.
Install it with `tersio doctor --fix rtk`, or turn RTK mode off; otherwise threads
have no shell and stop as blocked.

**dsh-hookah-ui.** From version 0.4.0 its sidebar nests each thread under its
project's current coordinator, also after a rollover and for threads you start from the
panel. Nothing to set up: sensencajo tells it whenever both are installed.
