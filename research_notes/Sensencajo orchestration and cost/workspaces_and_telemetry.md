# DSH workspaces for one project, and the usage and cost data a plugin can read

Source base for DSH paths below: `/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/` (DSH 0.3.0-rc.2, the installed build). Every `dsh-*` citation is `package/path:line` under that base. Line numbers point into the built `lib/index.js` bundles, which are the code that runs. sensencajo paths are relative to `/home/misery7100/GitLibrary/Misery7100/sensencajo/`. dsh-context paths are relative to `/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/`. Everything here comes from reading the installed code and docs. Nothing was run against a live host.

## 1. Workspace model: what a workspace is, the attach check, non-repo paths

### Takeaway
A DSH workspace is a durable record holding a canonical directory, a title and an ordered list of session ids. Membership is strict: a session can join only when its **immutable header `cwd`** resolves by realpath to exactly the workspace path. The registry re-checks this on every read of `sessionIds`. A workspace can sit on any existing directory, git repo or not, so a project home folder works.

### Cited Findings
- **Record shape**: `{ path, title, sessionIds, createdAt, updatedAt }`. No icon, groups, parent or metadata field. — [dsh-workspace/lib/index.js:215-221]
- **Registry-global state**: `initialized`, `defaultWorkspaceId?`, `workspaceIds` (the display order), `archivedSessionIds`, `pinnedSessionIds`, `pendingMutation?`. The archive and pin sets are global and **not per workspace**. "an archived session keeps its `sessionIds` slot". — [dsh-workspace/lib/index.js:234-253]
- **Registry API (`ctx.workspaceRegistry`)**: `create(path, title?)`, `initializeDefault`, `get(id)`, `list()`, `delete(id)`, `insertBefore(id, beforeId?)`, `archiveSession(id, {stopActivity?})`, `archiveAllSessions(workspaceId)`, `unarchiveSession`, `pinSession`, `unpinSession`, `resolveByPath`. **Entity API**: `setTitle`, `attachSession`, `insertSessionBefore`, `detachSession`, `status()`, `getSessionHeaders()`. — [dsh-workspace/lib/index.js:479-760 method list; lib/types/types.d.ts:63-142]
- **The attach check, quoted**:
  ```js
  async attachSession(sessionId) {
    if (!this.record.sessionIds.includes(sessionId)) {
      const header = await this.host.readSessionHeader(sessionId);
      if (header.cwd === void 0) throw new Error(`cannot attach session '${sessionId}' to workspace '${this.record.path}': its stored header carries no cwd to validate against`);
      let cwd;
      try { cwd = await realpathNormalize(header.cwd); } catch (error) { throw new Error(`... its cwd '${header.cwd}' does not resolve, so it cannot be validated`, { cause: error }); }
      if (!(await stat(cwd)).isDirectory()) throw new Error(`... its cwd '${header.cwd}' is not a directory`);
      if (cwd !== this.record.path) throw new Error(`cannot attach session '${sessionId}' to workspace '${this.record.path}': its cwd resolves to '${cwd}'`);
      this.host.rememberSessionPath(sessionId, cwd);
    }
    ...
  ```
  — [dsh-workspace/lib/index.js:117-133]
- **Membership is re-validated on every read, not only at attach**: `get sessionIds() { return this.record.sessionIds.filter((id) => this.host.candidateMatches(id, this.record.path)); }` with `candidateMatches: (id, path) => this.sessionPaths.get(id) === path || this.missingSessionPaths.has(id)`. `sessionPaths` is built from header `cwd` values. — [dsh-workspace/lib/index.js:104-106, 427, 998-1021]. Mismatches are logged and pruned: "canonical cwd '…' differs from workspace path '…'". — [dsh-workspace/lib/index.js:1032-1041]
- **The header `cwd` is the immutable original directory.** It is not the working directory. `rememberSessionPath` is documented as taking the "Canonical existing directory from the immutable header cwd". — [dsh-workspace/lib/types/entity.d.ts:54-59]. The working-directory README says: "The Session projection owns the effective directory … the header continues to identify the original project." — [dsh-working-directory/README.md:48]
- **`create()` accepts any existing, fully qualified directory, repo or not**: `const canonical = await realpathNormalize(path); if (!(await stat(canonical)).isDirectory()) throw …`. `realpathNormalize` rejects only relative paths and paths that do not exist. — [dsh-workspace/lib/index.js:50-53, 479-483]. The README says: "Create a project from any fully qualified directory that exists: filesystem roots such as `C:\` and ordinary directories are valid." — [dsh-workspace/README.md:55]
- **One record per canonical path**: "a symlink to an owned directory collides, and uniqueness is string equality of canonical paths." — [dsh-workspace/README.md:95]
- **"A session can only belong to one project."** — [dsh-workspace/README.md:75]
- **DSH never attaches a session on its own after the first bootstrap.** Bootstrap groups historical headers by canonical cwd only while the registry is uninitialized. — [dsh-workspace/lib/index.js:450-467, 879-953]. After that, only explicit `attachSession` calls add members. Callers: the session controller's `session.create` with a `workspaceId` (`const cwd = workspace?.path ?? request.cwd ?? this.defaultCwd; … await workspace.attachSession(sessionId)`) — [dsh-api-session-controller/lib/index.js:654-685]. Forks into the source's workspace, found through `parentSession` lineage — [dsh-api-session-controller/lib/index.js:806-815, 1034-1043].
- **The wire API (workspace controller) exposes no attach or move verb.** It offers create, rename, delete, reorder, `insertSessionBefore`, archive, unarchive and `archiveAllSessions`. `WorkspaceView` is `{workspaceId, path, title, sessionIds, createdAt, updatedAt}`. — [dsh-api-workspace-controller/lib/types/types.d.ts:12-24, 79-139]
- sensencajo today: `ensureWorkspaces(dirs)` calls `registry.create(dir)` per folder, and `joinWorkspace(sessionId, dir)` does `(await registry.create(dir)).attachSession(sessionId)`. — [index.js:94-121]. Threads are created with `meta: { cwd: source, parentSession? }` and joined at `source`. — [index.js:470-495]. The coordinator is created with `meta: { cwd: project.dirs[0] }` and joined there. — [index.js:529-545]

### Inferences
- "One workspace per project" requires every project session's **header** `cwd` to be the same directory. The cwd a session later moves to does not count. The header is fixed at `ctx.agents.create({ meta: { cwd } })`, so the choice has to be made at creation.
- A project home folder such as `~/projects/<name>`, holding notes, specs or nothing, is a valid workspace path. It does not need to be a repo or contain the repos.
- Sessions that already exist (headers at repo paths) can never move into a home-folder workspace: attach would reject, and a forced record would be filtered on read. Migration only covers new sessions. Older ones stay in their per-folder workspaces.

### Gaps
- I did not find a supported way to change a session's header `cwd` after creation. No API was found and the docs call it immutable. Editing the persisted log by hand is out of scope.

## 2. Working directory: can a session start in a project folder and work in a repo or worktree?

### Takeaway
Yes. `ctx.workingDirectory.set(agent, path)` durably moves a session's effective directory, which lives in a projection seeded from header `cwd`. Bash, file tools, the sandbox write boundary, AGENTS.md discovery, terminals, the file tree and the Forge git panel all follow the working directory. `worktrees.create` takes its source repo from the **current working directory** (`git rev-parse --show-toplevel` run there), not from the header. A thread can therefore be created with header `cwd = <project home>`, `set` into repo X, then `worktrees.create` from X.

### Cited Findings
- **Projection**: `init: (header) => header.cwd ?? null, apply: (state, event) => event.type === "workspace-root/change" ? event.data.cwd : state`. — [dsh-working-directory/lib/index.js:56-66]. `get(session)` returns that state or the deployment default. — [dsh-working-directory/lib/index.js:103-105]
- **`set(agent, path, signal)`** validates that the target exists and is a directory, appends a `workspace-root/change` event, and injects a model notice: "The working directory changed from … to …". — [dsh-working-directory/lib/index.js:160-171, 182-200]. The class doc says: "it is the workspace root that the write boundary, file views, and discovery follow. Only Host operations move it". — [dsh-working-directory/lib/index.js:30-36]
- **`ensure()` recovery falls back to the header**: when the current directory is gone, `const original = agent.session.header.cwd ?? this.defaultDirectory;` and the session is moved back there with the notice "The working directory … is unavailable". — [dsh-working-directory/lib/index.js:125-145]
- **Tools follow the working directory**: bash `const cwd = … await ctx.workingDirectory.ensure(exec.agent, exec.signal)` — [dsh-tool-bash/lib/index.js:1154]; fs tools, same call — [dsh-tool-fs/lib/index.js:2079]. Others: dsh-tool-fs-search, dsh-tool-terminal, dsh-tool-pwsh, dsh-tool-skill, dsh-subagent (a subagent's cwd defaults to the parent's working directory, [dsh-subagent/lib/index.js:1737]).
- **The sandbox write boundary follows the working directory**: `sessionWorkspaceRoot(session) { … const cwd = this.ctx.get("workingDirectory")?.get(session) ?? session.header.cwd; … return cwd; }`, documented as "The workspace-write boundary: the session's directory from the working-directory service". — [dsh-sandbox-policy/lib/index.js:202-212]
- **`worktrees.create` derives the repo from the working directory**:
  ```js
  async createCheckout(agent, { branch, revision, fetch }, signal, onPhase) {
    const cwd = await this.ctx.workingDirectory.ensure(agent, signal);
    const policy = this.ctx.sandboxPolicy.resolve({ session: agent.session });
    …
    const rootOutput = await run(cwd, ["rev-parse", "--show-toplevel"]);
    …
    const repositoryRoot = this.ctx.fs.processPath(rootTarget);
  ```
  At the end, `path: await this.ctx.workingDirectory.set(agent, path, signal)`. — [dsh-experimental-worktree/lib/index.js:1052-1063, 1114-1120]. The README says: "The returned `repositoryRoot` is the top-level directory of the caller's current checkout", and the pool defaults to `<current checkout root>/.agents/worktrees/<name>`. — [dsh-experimental-worktree/README.md, "Use this package"]. `exit()` returns the session to `repositoryRoot` through `workingDirectory.set`. — [dsh-experimental-worktree/lib/index.js:983-991]
- Worktree archive cleanup is keyed on session archive (`workspace/session-archived`), which is registry-global. It does not depend on which workspace holds the session. A checkout "is retained while any unarchived Session refers to it, by a recorded creation or by a working directory inside it". — [dsh-experimental-worktree/README.md; lib/index.js:105-115]
- sensencajo already reads the effective directory with `cwdOf = (session) => ctx.get('workingDirectory')?.get(session) ?? session.header?.cwd`. — [index.js:61]. It maps a cwd to a project by prefix match on `project.dirs`. — [store.js:71-84]

### Inferences
- A thread spawn for one-workspace-per-project would run: `agents.create({ meta: { cwd: HOME, parentSession } })` → `workingDirectory.set(handle.agent, sourceRepo)` → `worktrees.create(handle.agent, { name })` → `joinWorkspace(sessionId, HOME)`. `set` is a Host operation on a live agent, the same thing `worktrees.create` does internally. Running it before the first `followup` means the model's first request already sees the worktree. This is the sequence DSH's own design implies, but I have not tested it live.
- The worktree pool stays inside the source repo (`<repo>/.agents/worktrees/…`), so git behaviour is unchanged. Only the session's header and workspace change.
- **New failure mode**: if a worktree is removed (archive cleanup) and the thread is resumed, `ensure()` recovers to the **header** directory. Under this design that is the project home folder, not the source repo as today. A resumed thread could then land in a non-repo folder, and `cwdOf` would resolve it to the project only if HOME is listed as one of the project's dirs. sensencajo's restore path should call `workingDirectory.set` explicitly after `worktrees.restore`. The README says restore does not change the working directory.
- The coordinator's write boundary becomes HOME (plus any grants). Today it is `dirs[0]`. If the repos live under HOME, the coordinator can write into all of them. If they live elsewhere, it cannot write into them without `sandboxPolicy` grants.

### Gaps
- Not verified live: whether `workingDirectory.set` before the first turn interacts with the sensencajo `agent/created` memory injection. That listener runs at creation, when cwd is still HOME, so `projectForCwd(HOME)` must resolve. That needs HOME in `project.dirs`, or a new `project.home` field.
- `dsh-experimental-worktree`'s `directory` config can probably be absolute (`ctx.fs.resolve(this.config.directory, { cwd: repositoryRoot })`, [lib/index.js:1080-1083]), but it is global and `enter`/`restore` assume a per-repo pool. Not explored further.

## 3. Nesting and grouping in the web sidebar

### Takeaway
The sidebar groups sessions **only by workspace membership**. Sessions outside every workspace go under "Ungrouped". `parentSession` does **not** nest a session under another: any session that is not `subagent`- or `side`-origin is a flat top-level row. Subagent and side sessions are hidden entirely. There are no manual groups. The one clustering tool is the browser-local **"Workspace Tree"** view, which nests a workspace under the nearest *registered ancestor path*.

### Cited Findings
- **Group key**: "Unassigned Sessions trail under Ungrouped" and `UNGROUPED_KEY = ""`. `owningGroupKey(workspaces, sessionId)` returns the owning workspace id or Ungrouped. — [dsh-client-ui-workspace/lib/types/client/tree.d.ts:1-19]
- **Rows are flat**: `SessionNode` is "One top-level session row in a group or the flat list". It has no children field, only `runningSubagentCount: number // Running direct children in the loaded subagent catalog`. — [dsh-client-ui-workspace/lib/types/client/tree.d.ts:30-52]
- **Visibility filter, from the minified client**: `function sessionVisible(session,current,archived,archivedFilter){if(session.origin===`subagent`||session.origin===`side`)return false;if(session.blank&&session.id!==current)return false; …}`. — [dsh-client-ui-workspace/lib/client.js, line 4 (minified)]. The README says: "subagent- and side-origin Sessions remain hidden". — [dsh-client-ui-workspace/README.md:14]. `parentId` is used only to walk a subagent or side session up to its visible ancestor (`currentRowSessionId`). — [same client.js; tree.d.ts:22-28]
- Session list summaries carry `parentSessionId`, `origin` and the header `cwd` (`listFields`). — [dsh-api-session-controller/lib/index.js:2876-2882]. Session search also drops subagent and side origins. — [dsh-api-session-controller/lib/index.js:2761]
- **Workspace Tree**: "**View options → Group by** defaults to **WorkSpace** … Select **Workspace Tree** to nest each Workspace under its nearest registered ancestor, including Workspaces added later … Child Workspaces appear before the parent's own Sessions … Grouping and expansion are saved in the current browser". "Hierarchy uses registered canonical paths only. It does not scan for projects or resolve symlink aliases. Nesting does not change Session working directories, logs, or Workspace membership." — [dsh-client-ui-workspace/README.md:50-54]. Helper: `owningParentFolder(path, parents)` returns "the nearest registered ancestor, excluding the Workspace directory itself". — [tree.d.ts:223-229]
- Session display order inside a workspace is browser-local. Workspace order is Host-durable (`insertBefore`). — [dsh-client-ui-workspace/README.md, "Reordering and view options"]
- Blank sessions (no turn) are hidden. sensencajo already sends the coordinator a brief so it leaves the blank state. — [index.js:547-552]

### Inferences
- sensencajo threads carry `meta.parentSession = coordinator` with no `origin`, so they show as sibling top-level rows in whatever workspace they join. Nesting them visually under the coordinator is impossible with the shipped sidebar.
- Setting `origin: 'subagent'` on threads would hide them from the sidebar and give them subagent semantics. Plain prompts are refused ("subagent Sessions require their durable parent address", [dsh-api-session-controller/lib/index.js:1224-1227]), and a session under an archived subagent ancestor counts as archived. That is not a usable nesting mechanism.
- A plugin cannot create groups other than workspaces. The only levers are: which workspace a session joins, workspace titles, workspace order, and the path ancestry that the Tree view uses.

### Gaps
- I did not check whether a client plugin can contribute a custom grouping mode to the sidebar through its slots (`contract/slots.d.ts` exists, 539 lines, not read). Row actions are slot-extensible per the README, but grouping did not appear as a slot.

## 4. What breaks or changes if header `cwd` is a project home folder and the session works elsewhere

### Takeaway
Almost everything user-visible follows the **working directory**, not the header. That covers AGENTS.md and CLAUDE.md discovery, bash and fs tools, the sandbox, the terminal panel, the file tree, Forge git and turn change recording. The header `cwd` drives only workspace membership, the `cwd` in the session list summary, the recovery fallback, and a few edge features.

### Cited Findings
- **AGENTS.md / CLAUDE.md**: `const cwd = host === void 0 ? await ctx.workingDirectory.ensure(agent, signal) : host.cwd;`. — [dsh-agent-instructions/lib/index.js:1733-1747]. The README says: "Changing the Session's working directory reloads the applicable project instruction chain before the next request". The project chain runs "from the project root down to the session working directory". — [dsh-agent-instructions/README.md:30-36]. The root is the nearest `.git` marker. With none, `findProjectRoot` "returns … `cwd` when no marker exists". — [dsh-agent-instructions/lib/index.js:725-742]
- **Terminal panel**: `cwd: workingDirectory.get(agent.session)` and `await workingDirectory.ensure(agent, signal)`. — [dsh-api-terminal-controller/lib/index.js:1207, 1500, 1522]
- **File tree / workspace files**: `workspaceRoot: ctx.sandboxPolicy.resolve({ session: live }).workspaceRoot`, or for cold sessions the cached `workingDirectory` projection, then `header.cwd`. — [dsh-api-workspace-files/lib/index.js:570-579]
- **Forge (git status, PR panel)**: `const directory = ctx.workingDirectory.get(session)`. — [dsh-experimental-client-ui-forge/lib/index.js:3040, 6405, 7005]
- **Turn change recording**: `new TurnRecorder(session, ctx.get("workingDirectory")?.get(session) ?? original, …)`. — [dsh-workspace-changes/lib/index.js:1061]
- **OTel attributes** use the working directory first. — [dsh-otel/lib/index.js:416]
- **Header-only consumers**: workspace membership (§1); session-list `cwd` field — [dsh-api-session-controller/lib/index.js:2880]; `ensure()` recovery — [dsh-working-directory/lib/index.js:140]; `session.create` with an existing id refuses a cwd conflict against `header.cwd` — [dsh-api-session-controller/lib/index.js:324, 345]; creation-recommendations writes `.dsh-created-plugins` under `header.cwd` — [dsh-creation-recommendations/lib/index.js:418].
- "New Session" from a workspace row creates the session at `workspace.path`. — [dsh-api-session-controller/lib/index.js:661]

### Inferences
- With a home-folder header, a thread in a worktree still gets the worktree's AGENTS.md and CLAUDE.md, a sandbox rooted at the worktree, a terminal there and a file tree there. It loses nothing material.
- A coordinator working in the home folder gets `HOME/AGENTS.md` as its project instructions, because no `.git` means root = cwd. That is a natural place for a project-level coordinator brief or standing rules.
- The sidebar row's `cwd` (header) will show HOME for every project session. That is cosmetic.
- A "New Session" the owner starts from the project workspace begins in HOME, not in a repo. The owner (or a sensencajo command) must `cd` it.

### Gaps
- Not checked: whether the subagent-catalog or Forge "PR" features key anything on the header path beyond what is cited.

## 5. Token, cost and usage telemetry a plugin can read

### Takeaway
DSH exposes **tokens and timings per session**: `tokenUsage` totals, `contextPressure`, `contextBreakdown` and `sessionStats`. Live sessions are read through `ctx.sessionProjections` / `ctx.tokenMeter`, cold ones through `getProjectionsFromCache` / `sessionQuery.observeSession`. DSH has **no cost or price service, no per-workspace or per-project aggregation, and no USD pricing for DeepSeek models**. The harness states that it never reports spend. Cost has to be computed by a plugin from a price table, which is what dsh-context does with models.dev prices. The account wallet balance is available through `ctx.deepseekAccount.getBalance` when signed in.

### Cited Findings
- **`tokenUsage` projection** (client-visible): `{ totals: { uncachedInputTokens, outputTokens, cacheReadTokens, cacheWriteTokens }, last: { turn, step, buckets } | null }`, folded over the complete durable log. Retries add another billed attempt. — [dsh-token-meter/lib/types/usage-projection.d.ts:22-50]; [dsh-token-meter/README.md:47-50]. Totals are **not split by model or provider**.
- **`contextPressure`**: `{ pressureTokens?, projectedTokens?, contextWindow? }` from the newest `request/context`. Host read: `ctx.tokenMeter.contextPressure(session)`, synchronous. — [dsh-token-meter/README.md:49; lib/index.js:823]. sensencajo already uses it for the panel's used/window figure. — [index.js:821]
- **`contextBreakdown`**: heuristic `systemTokens`, `toolsTokens`, `messageTokens`. "approximate composition, not billing". — [dsh-token-meter/README.md:51-53]
- **`ctx.tokenMeter.measure(session)`** gives a replay-based estimate of the current request. `estimateMessage(message)` prices one message heuristically. "Occupancy is a reference figure, not a billing record". — [dsh-token-meter/README.md:34-45, 66-71]
- **`deriveTurnTokenUsage(events)`** gives exact per-attempt and per-turn usage, with route (model) values when every attempt reports them. Use it for per-model cost. — [dsh-token-meter/README.md:55]
- **`sessionStats` projection**: `turns`, `steps`, `llmMs`, `toolMs`, `ttftMs/ttftSteps`, `decodeMs/decodeTokens`, over the whole log. — [dsh-session-stats/README.md:38-48]
- **Cold reads**: `sessionProjections.getProjectionsFromCache(header, keys)` returns cached projection values "as stale as their rows, never wrong". — [dsh-session-projection/lib/types/index.d.ts:320-334]. `sessionQuery.listSessions()` and `observeSession(sessionId, options)` read sessions without activating them. — [dsh-session-query/lib/types/index.d.ts:50-76]
- **No pricing in the harness**: "The harness never reads pi-ai's cost metadata — `replay.ts` zeroes it and no consumer reports spend — so this is the absence of a fact, not a configurable rate." — [dsh-llm-pi-ai/lib/index.js:283-290]. The DeepSeek adapter's only "pricing" is request-image vision-token pricing (`priceImages`). — [dsh-llm-deepseek/lib/index.js:203-290; dsh-llm/lib/index.js:1730-1736]
- **Account balance**: service `deepseekAccount` ([dsh-deepseek-account/lib/index.js:1048]), `getBalance(client)`, "Query Platform recharge and bonus wallet balances", calls `/api/v0/users/get_user_summary` and returns `normal_wallets` and `bonus_wallets`. — [dsh-deepseek-account/lib/index.js:515-526, 1153-1160]. It also gives `usageUrl` (`/usage`) and `topUpUrl` links. — [dsh-deepseek-account/lib/index.js:1126-1130]
- **Session telemetry / OTel** exports ordered copies of session log events to a backend. It is best effort, with no aggregation. — [dsh-session-telemetry/README.md:10-12; dsh-session-telemetry-otel/README.md:10-12]
- **Experimental stats tab**: per-turn and per-step context and output tokens, cache hit rate, TTFT and timings. Its whole-session totals come "from the host stats and token-usage projections". It is client-only and registers no service. — [dsh-experimental-client-ui-stats/README.md:10-12, table row `stats-totals.ts`]
- **No per-workspace stats exist in DSH.** The workspace README says: "it adds no model-visible surface … Zero direct tokens", and it registers no stats. — [dsh-workspace/README.md:12, 153-163]
- **How dsh-context gets its numbers**:
  - It reads the official projections `["sessionStats", "tokenUsage", "contextBreakdown"]` plus its own folds over `request/context` (model, provider, contextWindow) and assistant usage. — [lib/index.js line 31 (`Xl=[`sessionStats`,`tokenUsage`,`contextBreakdown`]`), line 24 (`case`request/context``)]
  - It registers its own projections (`contextTimeline`, `contextHeaders`, `contextActivity`, …) and checkpoints "a compact per-session summary (composition, counts, cost/timing, model info) into dsh's projection cache". — [lib/index.js line 31; README_en.md:259]
  - Prices are fetched from `https://models.dev/api.json`. "cost estimated from the models.dev list prices … only DeepSeek splits peak/off-peak: its listed rates are the off-peak tier, and peak windows bill at 2×". — [lib/index.js line 24; README_en.md:111]
  - It **groups sessions by workspace**: it builds `sessionId → workspace title` from `workspaceRegistry.list()` (function `qs`: `i.set(sessionId, title)`). The Insights page's session cards are "grouped by workspace" with a "workspace-group / project breadcrumb". — [lib/index.js line 31; README_en.md:100]
  - Its Fleet tab shows "the current agent, its parents, and every subagent". It indexes header `parentSession` and `origin` separately. — [README_en.md:20, 221; lib/index.js line 31]
  - Its host routes (POST, under `/api/dsh-context/`): `overview`, `balance`, `fleet`, `facts`, `snapshot`, `history`, `detail`, `delta`, `heads`, `skills`, `commands`, `backfill`, `attachment`, `recom`, `version`. `balance` returns `{ account, api }`, combining `deepseekAccount.getBalance` and the API-key `user/balance`. — [lib/index.js lines 24-31]
- sensencajo spec 0006 (draft, deferred) already plans per-thread and per-project tokens and cost "reusing `tokenMeter.measure` and `dsh-context`". — [.telltale/specs/0006-budget-observability/design.md:1-28]

### Inferences
- **Per-project cost in sensencajo**, cheapest path: for each project session (coordinator and threads from `store.data`), read `tokenUsage.totals`, live via `sessionProjections.getProjections(session, ['tokenUsage'])` or cold via `getProjectionsFromCache(header, ['tokenUsage'])`, and multiply by a price table keyed on the session's model (from `request/context`, or the stored `threadDefaults` / routed model). This is exact for single-model sessions. For sessions that switched models, fold per-turn usage with `deriveTurnTokenUsage`, or reuse dsh-context's estimate.
- Because dsh-context groups by **workspace title**, one workspace per project would give the owner per-project cost in dsh-context's Insights page with no sensencajo code. This is inferred from the minified code, which keys groups by title string. A side effect: several workspaces sharing a title would also merge there.
- dsh-context's `/api/dsh-context/*` routes are an undocumented third-party internal API. Depending on them from sensencajo is fragile. Reading DSH's own projections is the stable seam.
- Subagents run inside a thread are separate sessions (hidden, `origin: subagent`). A per-project total must include them by walking `parentSession` lineage (`sessionQuery.traceSession`), or it undercounts. dsh-context's "family" totals already do this.

### Gaps
- Not verified: whether `tokenUsage` counts reasoning tokens inside `outputTokens`. The README lists only the four buckets.
- No DSH source for DeepSeek peak/off-peak or cache-hit prices. dsh-context's models.dev mapping doc (`docs/model-pricing-mapping.md`) is referenced but not shipped in the installed package.
- The exact semantics of dsh-context's Fleet "family" are unverified: does it include non-subagent children such as sensencajo threads that carry `parentSession`?

## 6. Feasibility verdict and designs for one workspace per project

### Takeaway
**Feasible, with one hard rule**: every project session must be **created** with header `cwd` = one project directory, and then moved into its repo or worktree with `workingDirectory.set`. Design A does exactly that. It is the only design that gives true single-workspace grouping, and DSH's working-directory and worktree services support it as shipped. Design B (per-folder workspaces folded under a common parent in the Tree view) needs no session changes but only works when the repos share a parent folder, and it does not give one analytics key. Nesting threads under the coordinator is not possible in the shipped sidebar under any design.

### Cited Findings
- Membership rule: header cwd must equal the workspace path, re-checked on read. — [dsh-workspace/lib/index.js:104-106, 117-133, 427]
- The working directory is separate from the header and drives tools and features. — [dsh-working-directory/lib/index.js:56-66, 160-171; dsh-sandbox-policy/lib/index.js:202-212; dsh-agent-instructions/lib/index.js:1747]
- `worktrees.create` resolves the repo from the working directory. — [dsh-experimental-worktree/lib/index.js:1052-1063]
- Tree view nests workspaces by registered path ancestry only. — [dsh-client-ui-workspace/README.md:50-54]
- `parentSession` does not nest rows; subagent and side origins are hidden. — [dsh-client-ui-workspace/lib/client.js `sessionVisible`; tree.d.ts:30-52]
- A workspace can be any existing directory. — [dsh-workspace/lib/index.js:479-483]

### Inferences

**Design A: project home folder as the workspace; sessions `cd` into repos (recommended).**
- Add `project.home`, an existing directory such as `~/projects/<id>/` that sensencajo creates if missing, or `dirs[0]`'s parent when the owner chooses. `ensureWorkspaces` creates the workspace there only, and could title it after the project (spec 0010 currently forbids retitling, so that is a spec change).
- Coordinator: `agents.create({ meta: { cwd: home } })` then `joinWorkspace(id, home)`. It works in `home`, where `home/AGENTS.md` can carry project-wide instructions and the specs can live. If it must edit repos, either `set` it into one repo or register sandbox grants. Today it works in `dirs[0]`.
- Thread: `agents.create({ meta: { cwd: home, parentSession } })` → `workingDirectory.set(agent, sourceRepo)` → `worktrees.create(agent, { name })` → `joinWorkspace(id, home)`. The worktree is still created at `<sourceRepo>/.agents/worktrees/<name>`, and the thread works there with the right AGENTS.md, sandbox, terminal and file tree.
- `projectForCwd` must also match `home`, so the memory listener resolves at `agent/created` while cwd is still `home`. Either add `home` to the prefix match or handle `home` explicitly.
- Pros: one sidebar section per project holding the coordinator and all threads; no overlap with the owner's unrelated sessions in those repos; dsh-context Insights groups the project automatically; archive-all for a project becomes `archiveAllSessions(workspaceId)` with no collateral, whereas today it would hit the owner's other sessions in a shared repo workspace.
- Cons and risks:
  - Threads are still flat siblings of the coordinator (no nesting).
  - The session-list `cwd` shows `home`.
  - `ensure()` recovery after a worktree is removed lands in `home`, not the repo, so the restore path must re-`set`.
  - Existing sessions cannot migrate (header is immutable), so old threads stay in per-folder workspaces until archived.
  - A "New Session" clicked in the project workspace starts in `home`.
  - A thread whose spawn fails between `set` and `worktrees.create` leaves a session in `home`. Current code already disposes on failure.
  - If `home` sits inside a git repo, AGENTS.md discovery climbs to that repo. Keep `home` outside repos, or make it the repos' parent only when that parent is not itself a repo.
- Verdict: matches the owner's "one workspace per project, sessions work in target folders" exactly. The DSH seams are public service APIs (`workingDirectory.set`, `worktrees.create`, `workspaceRegistry.create/attachSession`), with no private internals.

**Design B: keep per-folder workspaces and fold them under a parent workspace in the "Workspace Tree" view.**
- If the project's repos live under one parent folder P, sensencajo registers a workspace at P (the coordinator could live there, as in A). The owner switches **View options → Group by → Workspace Tree**, and each repo workspace nests under P. Worktree paths are under `<repo>/.agents/worktrees/`, but threads attach to the repo workspace through their header, so they appear in the repo sections.
- Pros: no change to how threads are created; works for existing sessions.
- Cons:
  - Only works when the repos share a registered ancestor. Repos in unrelated locations cannot be folded, and symlinks are not resolved for hierarchy.
  - The Tree view is a browser-local preference.
  - Unrelated workspaces under P (and the owner's other sessions in each repo workspace) are mixed in.
  - Analytics see N workspaces. dsh-context groups by title, so it would need every repo workspace retitled to the project name, which also mislabels the owner's other sessions there.
  - Archive-all per project is still impossible without collateral.

**Design C: variants and complements.**
- C1, physically co-locate: put the project's repos (clones or `git worktree`s) under one project folder P, then use A with `home = P`. The coordinator's sandbox at P then covers all repos, a deliberate trade-off. Tree view (B) also works with no extra effort.
- C2, title-only grouping for analytics: keep per-folder workspaces and give each the project's title so dsh-context merges them. This is cheap but a hack: it conflicts with spec 0010's no-retitle rule and with shared repos.
- C3, sensencajo's own panel as the grouped view: the panel already groups by project. Add per-project token and cost figures (spec 0006) from `tokenUsage` × price table, plus the account balance. This is independent of workspace design and gives cost transparency in either A or B.
- Not viable: `origin: 'subagent'` for threads (hidden, and refuses plain prompts); symlinked repo folders under a home folder (realpath canon defeats both membership and hierarchy); changing a session's header after creation (immutable).

### Gaps
- Design A is not tested live. A small spike should confirm that `workingDirectory.set` + `worktrees.create` from a non-repo header cwd works under the owner's sandbox mode. The `prepareDirectory` and git writes run under `sandboxPolicy.resolve({session})`, whose root is the source repo after `set`, so it should. The spike should also confirm that the sidebar shows the thread under the home workspace.
- Unverified: whether the owner's DSH build exposes any extension slot for custom sidebar grouping (`dsh-client-ui-workspace/lib/types/client/contract/slots.d.ts`, not read).
