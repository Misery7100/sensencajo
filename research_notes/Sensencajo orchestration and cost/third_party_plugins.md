# Third-party DSH plugins for orchestration, cost visibility and project management: what sensencajo should borrow, integrate or skip

Scope: installed plugins in the `web` profile (`/home/misery7100/.dsh/profiles/web/package.json` lists dsh-expert-orchestrator ^3.0.2, dsh-context 0.95.3, @kangyishuai/dsh-projects 0.12.4, @pkc278/dsh-balance ^0.3.2, dsh-perf-boost ^0.2.5, @lornatang/dsh-github 0.1.16, @chenkai114/dsh-daemon ^0.1.42, @krtclcdy/tersio ^2.25.30, plus sensencajo and telltale), the uninstalled swarm orchestrator, and the DSH host packages they build on. All reads were local file reads, `npm search`/`npm view`, and jsDelivr/raw GitHub fetches piped to stdout. Nothing was installed or written apart from this file. No credentials were printed.

## 1. dsh-expert-orchestrator: preset, skill, protocol, DSH primitives, model choice and cost control

### Takeaway
The orchestrator's main contribution is protocol, not machinery. It adds a "delegate-only" agent preset and a long skill that tells the orchestrator how to triage, plan, delegate, review and save lessons. On top of that it adds three summon tools that run one-shot DSH subagents with injected personas and per-expert models. Its cost control has three parts: dispatch-size rules, prompts ordered for cache hits, and an opt-in budget warning. The warning is based on character-count estimates, not metered usage. Its own A/B test found a small gain that was not statistically significant.

### Cited Findings
**Identity and packaging**
- Package `dsh-expert-orchestrator` v3.0.2, MIT, repo github.com/mario841859784/dsh-expert-orchestrator. Its description: "triage → PM planning → delegate implementation to domain experts via a merged roster (summon_expert), native planning tree & shared tasks, tiered delivery gates, experience pooling" — [package.json](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/package.json)
- The preset is declared inline in the bundle patch as row `preset-expert-orchestrator` (`@deepseek-ai/dsh-agent-preset`, id `expert-orchestrator`, name 专家编排模式). Since DSH 0.1.7-alpha the legacy `~/.dsh/.agent-presets/expert-orchestrator/` directory "is no longer read by anything" as a preset. It remains the runtime data root for skills, experts, lessons and sources — [README.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/README.md); [cordis.patch.yml lines 71–76](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/cordis.patch.yml)
- The preset composition includes persona, agent-instructions, bash/pwsh, fs and fs-search, jobs, skill-filesystem, the skill tool, goal, plan-mode, compaction (basic + tool-result-pruner) and a delegation group. The delegation group holds `subagent` (`maxDepth: 1`, `modelSelectionSettings: true`), `subagent_fork` (`maxDepth: 1`), `subagent_codex`, `subagent_claude_code`, `workflow-ptc`, `workflow`, `ralph` and subagent-control/list-agents. The composition also includes ask-user, todo and web — [cordis.patch.yml lines 80–263](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/cordis.patch.yml)
- Persona prefix (zh): "You are an Expert Orchestrator… implementation changes are always delegated to experts; you triage, ask PM to plan, delegate, re-plan at checkpoints, verify and integrate." It also sets four shared iron rules: verify read-only before asserting, check the worktree before writes, report others' uncommitted changes and never overwrite them, and write full output to files while replying with a summary only — [cordis.patch.yml lines 80–101](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/cordis.patch.yml)

**Skill `skills/expert-orchestration/`**
- The skill contains SKILL.md (234 lines, Chinese), routing.md (task type → preferred/fallback expert table), roster-aliases.json (28 alias mappings), source-registry.json (4 MIT upstream expert packs, sha256-pinned), lessons.md (global lesson pool) and `experts/` (11 bundled core personas: project-manager, backend/frontend engineer, code-reviewer, devops, qa-test, security-auditor, data-analyst, product-designer, tech-writer, generalist). A separate `skills/expert-gestures/` folder holds 11 `/expert-<name>` skills with `modelInvocable:false`. The host injects these deterministically with "zero model invocations" — [file listing](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/); [README.md "Zero-token expert gestures"](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/README.md)
- The skill is loaded only on turns that involve implementation or delegation. Read-only follow-ups do not load it ("只读追问无需加载") — [SKILL.md frontmatter](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)

**Protocol (SKILL.md §0–§8)**
- Per-message triage in five steps:
  1. Check the current state with native tools (`timeline_pull`, `team_task_list`), not from memory.
  2. Classify the message: large / small implementation / read-only / continue.
  3. Read-only and continue messages do not restart the flow.
  4. Implementation requests or context changes restart it: PM plan → native board → user approval → delegate.
  5. A user correction immediately voids the matching briefs.

  Before dispatch the orchestrator runs a "five anchors" self-check (review / converge / anti-drift / collaborate / resources) — [SKILL.md §0](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Tiers:
  - Large: ≥2 domains, ≥3 deliverables, or a vague goal. These get a PM plan first.
  - Small: ≤3 files. No PM, but one implementing expert is still delegated and the orchestrator only accepts the result.
  - Read-only: the orchestrator does it itself.

  Scale discipline:
  - Trivial: no subagent.
  - Simple: 1 expert, ≤10 calls.
  - Medium: 2–4 experts, 10–15 calls each.
  - Complex: ≤8 experts, writers serialized, plus a mandatory independent reviewer.
  - "Every added expert must bring a heterogeneous domain or perspective."

  — [SKILL.md §1](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Three-phase gate: the PM plan becomes native shared tasks (`team_task_create` with `blocked_by` and `write_scopes`) plus a timeline tree. There is "zero spawn before approval". Approval relayed by an agent is not trusted, and an action the user refused must not be retried through another agent. Since 3.0.0 this is "discipline only, no tool enforcement" — [SKILL.md §2](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Execution rules (SKILL.md §3):
  - The read/write split is "the first dispatch judgment". Write-type work goes serially to a single agent. Only read-type items, marked `readOnly: true`, fan out in parallel. "The benefit domain of multi-agent = read-only decomposable tasks."
  - Implementation writes, including git commit, are never done by the orchestrator itself.
  - Parallel experts write full output to workspace files, reply with ≤10 lines, and relay to each other through native `send_message` instead of through the orchestrator.
  - One writer per repo at a time. An opt-in per-cwd write lock (`DSH_EXPERT_CWD_LOCK=1`) rejects a second writer.

  — [SKILL.md §3](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- One-shot subagent discipline: each child is used once, and the next subtask gets a fresh child with a self-contained brief. Prior results pass by file path. Wait discipline: after a background dispatch the turn ends and waits for the completion notification, with no sleep or polling. The orchestrator also does not use the goal tools, because "goal forced-continue turns only burn tokens while waiting (measured: ~5 of 13 rounds in v2.4.0 were pure waiting)" — [SKILL.md §3.1](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Delivery gate: an independent reviewer from a different domain than the implementer, with a verdict of agree / partly agree / disagree plus required changes. Rework is capped at 2 rounds and then escalates to the user. A PM checkpoint follows for large tasks. Before a commit the orchestrator checks the DoD manually — [SKILL.md §4](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Brief template (SKILL.md §5):
  - Five fixed lines come first, copied verbatim: verify / red line / write output to files / signature / persona.
  - The variable sections come after them: goal, context, lessons, requirements, budget ("expected tool calls ≤N; over budget → write out what you have and report"), deliverable, DoD.
  - Rationale: the upstream implicit prefix cache only hits when "the request start is byte-identical". Timestamps and random ids are banned from the front of a brief.
  - Material is passed as path pointers, not paraphrased.
  - The required reply has four elements: conclusion, evidence, confidence, artifact path.

  — [SKILL.md §5](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Lesson pool: at most 3 new lessons per task, kept in three tiers: project `.expert-lessons.md`, global `lessons.md`, and per-expert `expert-lessons/<slug>.md`. The per-expert tier is auto-appended to that expert's future briefs, capped at 2000 chars. Soft caps are 15 global and 3 per expert; old entries are archived, not deleted — [SKILL.md §8](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)

**DSH primitives used**
- Own tools: `list_experts`, `summon_expert` (8K-char task cap) and `summon_experts` (batch ≤8, concurrency 4, partial success, optional `stagger: true`). Children get a deny list of 6 tools (list_experts, summon_expert, summon_experts, subagent, subagent_fork, workflow), so there is only one level of delegation. An "origin chain" marker on each brief rejects repeated (expert, cwd) hops. There are warnings for A→B→A oscillation and for 3 consecutive summon failures — [README.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/README.md); [SKILL.md §3, §9](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- On DSH ≥0.2.1-alpha.3, persona and tool restriction for children go through a dynamically registered Agent Preset per summon (`ctx.agentPresets.register`, request `agentPreset=<id>`). The delegation group is omitted from the child composition. Presets are deduplicated by sha256 and ref-counted — [lib/summon-preset.js header](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/lib/summon-preset.js)
- Host-native tools named in the protocol:
  - `timeline_tree/tasks/pull/read/reply` (planning tree)
  - `team_task_create/list/get/update`, with CAS through `expected_revision` and root-only `reassign`
  - `send_message`, `list_agents`, `wait_agent`, `interrupt_agent`

  Team tasks "persist at the session-tree root = session-scoped, not across sessions" — [SKILL.md §9](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md); [README.md "How it works"](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/README.md)
- `routing.md`: git write tasks should use `create_worktree` isolation when that tool is registered (the official plugin needs DSH ≥0.2.1-alpha.2). Otherwise they fall back to the main checkout with a stricter write mutex — [routing.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/routing.md)

**Model choice**
- `~/.dsh/expert-profiles.json` (global) and `<session-cwd>/.dsh/expert-profiles.json` (project) hold per-expert `model`, `effort`, `tools.allow/deny`, `skills` and `mcp`, plus `groups` and `defaults`. The file is re-read at every summon. Precedence: "summon explicit `model` param > per-expert > group > defaults > unset = main session model" — [SKILL.md §6](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md). The owner's own file has top-level keys `defaults` (model) and `experts` (all 11 core experts) — [~/.dsh/expert-profiles.json](/home/misery7100/.dsh/expert-profiles.json) (keys only inspected)
- Three-level preference: `defaults.modelByPref` {quality, balanced, cost} plus env `DSH_EXPERT_ROUTE_PREF`. It applies only when no per-expert or group model is set. There is "no automatic fallback in the plugin"; the orchestrator walks the quality→balanced→cost cascade manually and logs it — [SKILL.md §3](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)

**Cost control**
- `DSH_EXPERT_TOKEN_BUDGET=<k tokens>`: once the session's summed estimate crosses the threshold, summon results get a `[ESCALATION|cost|breaker]` line. It is advisory and never blocks. The estimate is `CJK × 0.75 + other × 0.25` tokens per character over the brief plus the answer, kept in memory per session — [lib/cost.js](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/lib/cost.js)
- From the cost.js header: "the host settlement watcher yields {stopReason, output, lastAssistantMessage}, no token/usage field — real prompt_cache_hit/miss tokens are not collectable at the current host seam". Telemetry rows in `<cwd>/.expert-routing/samples.jsonl` always have `usage: null` — [lib/cost.js](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/lib/cost.js); [lib/route-telemetry.js](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/lib/route-telemetry.js)
- The author's research summary concludes that "cost is a first-class orchestration decision, and cache hit rate is the single highest-leverage variable". It cites DeepSeek cache-hit pricing at "only 2–3.3% of miss, and it must be prefix-identical from token 0". It cites Anthropic's multi-agent system as using ≈15× tokens (single agent ≈4×), and says layout can pull that back to "~2–4× effective". Its prioritised checklist: (1) cache-ordered brief layout, (2) read/write split, (3) hard-coded effort tiers, and later a hit-rate metric plus a budget breaker — [docs/research/orchestration-economics/00-overview.md](https://raw.githubusercontent.com/mario841859784/dsh-expert-orchestrator/main/docs/research/orchestration-economics/00-overview.md) (secondary synthesis; the underlying pricing claims were not re-verified here)
- Author's A/B test (2026-10-19, v2.9.8, glm-5.3-flash only, 18 scenarios × 3 repeats × on/off = 108 tasks, ~$11.55 total): accuracy went from 86.7% to 93.3% (+6.7pp, "did not reach the +20pp bar… CI lower bound 0"). Cost per solved task was $0.0766 vs $0.0887 ("not significant"). No regressions, and 0 unsafe verdicts with the plugin on — [README.md "What our evaluation shows"](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/README.md)

### Inferences
- The orchestrator's cost model has no real metering. It estimates from characters because the subagent settlement seam lacks usage. Session logs do carry usage, though (see §3), so a plugin that reads `assistant/message` events per session gets exact numbers. sensencajo's threads are full sessions, so it can do this where the orchestrator cannot.
- Ideas worth copying cost nothing at runtime: the read/write split, the scale table, the fixed-prefix brief template with path pointers, the 4-element ≤10-line return, one-shot children, the no-polling wait rule, and an independent reviewer with ≤2 rework rounds. They fit sensencajo's coordinator brief (0010 row 18) and the thread spawn prompt.
- Its delegation runs inside one session tree, with subagents at depth 1 and team tasks scoped to the root session. sensencajo's threads are top-level sessions, so the native `team_task_*` and `send_message` tools would not span coordinator ↔ threads. sensencajo's turn-end report remains the cross-session channel.
- Skip: the expert roster and source packs, the gestures, the origin chain and the oscillation and fail-loop detectors. sensencajo's spawn tool already fixes the depth, and its presets play the role of personas.
- Weak points: the protocol is heavy. A 234-line skill loads on every implementing turn, and since 3.0.0 most of it is enforced only by discipline. Its gains are not statistically proven.

### Gaps
- No measured data on how much context or cost the skill itself adds per turn.
- Whether `team_task_*`/`timeline_*` are mounted in the owner's DSH 0.3.0-rc.2 default composition was not verified; only the plugin's references to them were read.

## 2. The swarm orchestrator: package, topology, execution model, valuable parts

### Takeaway
The plugin is `dsh-swarm-orchestrator` (linkbag, npm v0.6.40). Its default storage dir is exactly `$DSH_HOME/storages/swarm`, which matches the leftover empty folder. It runs a fixed pipeline: an architect review produces PLAN.md, parallel builder waves follow a task DAG, reviewer loops or a human gate check the work, and an integrator produces the run report. Workers are in-process one-shot subagents with a model pinned per role through a "duty table". Its most transferable ideas are the per-role duty table, evidence contracts, completion-report adoption, notices delivered by steer, and a request ledger built on the native `llm/stream` hook.

### Cited Findings
**Identification**
- `npm search "dsh swarm"` returns `dsh-swarm-orchestrator 0.6.40`: "Role-based AI swarm orchestration for DeepSeek Harness: duty-table model pinning per role, parallel task DAG with review loops, and a live Swarm dashboard tab in the web GUI", repo github.com/linkbag/dsh-swarm-orchestrator. It was created 2026-09-03 and last modified 2026-12-16 — `npm view dsh-swarm-orchestrator` ([npm](https://www.npmjs.com/package/dsh-swarm-orchestrator))
- Its config defaults `storageDir` to `join(home, 'storages', 'swarm')` ("Directory for the swarm event log and duty table ($DSH_HOME/storages/swarm by default)") — [lib/config.js lines 12–15](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/lib/config.js). Locally, `/home/misery7100/.dsh/storages/swarm` exists, is empty, and was created 15 Dec 18:54. The package is not in the web profile's dependencies — [profile package.json](/home/misery7100/.dsh/profiles/web/package.json)
- Other swarm-type DSH packages found on npm (descriptions only, not analysed): dsh-swarm-board (coordinator plus named workers on a shared mention board), @joekytc/dsh-swarm (six governed specialist agents), @ailunsin/dsh-swarm (hive, task market, worktree isolation, review gates, three-level budget), dsh-kimicode-swarm (batch-parallel subagents, per-item models), dsh-safe-swarm (MVCC/OCC, worktree isolation, depth-2 delegation), dsh-hive-swarm/dsh-hive-runner/dsh-hive-panel (task-card supervisor), @tigaly/dsh-whale-pod, dsh-agy-swarm, @dsh-plugin/dsh-nexus, and dsh-swarm (name reserved, "hard budget caps", unreleased) — `npm search --json "dsh swarm"`

**Topology**
- Pipeline: the user's chat agent calls `swarm_dispatch` with a task DAG. An architect-review step turns the proposal into PLAN.md. Parallel builder waves follow, with "one model per role, fallback chains, advisory write scopes". Reviewers or a human gate come next, and rejections loop back with feedback. The integrator "merges, verifies, ships", and a run report closes the run — [README.md](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- Four built-in roles (architect, builder, reviewer, integrator) plus custom roles. Per role you can set: model from the live DSH catalog, ordered fallback chain, effort ladder (automatic retries step effort down), concurrency cap, spawn timeout, agent preset or tool filter, and persona. There is a "Lock roster and enforce pinned model chains" switch that blocks child requests outside the pinned chain — [README.md "Assign models to roles"](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- Tasks carry `blockedBy`, `reviewBy`, `reviewGate: "human"`, `model`, `evidence {files, commands, artifacts}` and `writes`. Independent tasks run at once. `reviewLoops: 3`, `maxRetries: 2`, and `requireArchitectReview: true` by default — [README.md "Talking to it", "Configuration"](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- No voting or debate. Members cannot message each other: "Task agents can report progress to the dispatcher; they cannot message each other. Coordination happens through the DAG" — [README.md "Known limits"](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)

**Execution model**
- Host half: "a `SwarmService` — duty-table store, append-only JSONL event store, projection fold, the dispatcher (parallel one-shot subagents behind a service-owned anchor agent), review loop, watchdog, pause/resume, and `/swarm/*` HTTP + SSE routes" — [README.md "Under the hood"](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- Limits:
  - `maxConcurrent` 50 per run and `maxTotalConcurrentAgents` 100 globally ("agents run in-process and share the host Node heap"; the README recommends at most 2 concurrent runs).
  - `adaptiveConcurrency`, `spawnStaggerMs` 750.
  - Retry backoff 5 s × 2^n, and a circuit breaker at 3 failures in 30 s.
  - `maxSubagentDepth: 1`, because "one task spawned 12 such hidden helpers while the board showed a single task".

  — [README.md](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- Restart safety:
  - Every task agent writes `.dsh-swarm/task-<id>.json` as its final action. After a restart the dispatcher adopts that report instead of re-running the task, but only when the report's attempt identity matches and it claims "completed".
  - `spawnTimeoutSeconds` is a heartbeat-renewed liveness window, and `maxAttemptSeconds` (3600) is a hard ceiling on model-work time.

  — [README.md "Reliability notes"](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- Notices to the dispatching chat: "idle → one ordinary turn, busy → `steer`, which the running turn consumes at its next step". Notices are marked as plugin notices, not user messages. `swarm_wait` waits with a durable cursor and has modes such as `meaningful` and `terminal` — [README.md 0.6.32, 0.6.33](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- Evidence contracts: `commands` must exit 0 (a mandatory gate). `files`/`artifacts` are advisory, or held when the policy is `evidence: "required"`. The default write-scope `writes` is advisory and not enforced. `isolation: "strict"` is refused, and "Workflows, Agent Teams, CWD and a read-only tool mask do not supply that boundary" — [README.md 0.6.33](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)

**Cost model**
- "Known child provider attempts produce durable reserved/sent/settled records through the native `llm/stream` hook… Missing usage and cost remain unknown, never zero. `budget: { mode: "advisory", maxRequests: N }` gates observed run reservations… token/cost limits are advisory only… All hard budgets are refused." — [README.md 0.6.33](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- The ledger's usage keys are `inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens`, and its attribution keys are `runId, taskId, attemptId, sessionId, phase`. The summary returns `cost: { usd: null }`, meaning it does not price — [lib/request-ledger.js](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/lib/request-ledger.js)
- Run reports list per-task summaries, models used, and fallback/retry/review stats — [README.md "Read the report"](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)

**Size and complexity**
- 760 KB unpacked. `lib/service.js` is 164 KB and `lib/client.js` 205 KB. It has an event store with an exclusive owner marker and its own protocol version ("Do not downgrade a protocol-3 store") — [jsDelivr file list](https://data.jsdelivr.com/v1/packages/npm/dsh-swarm-orchestrator@0.6.40?structure=flat); [README.md "Storage upgrade"](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)

### Inferences
- What fits a coordinator-plus-threads design:
  1. A per-role duty table (model + fallback + effort ladder). sensencajo's presets could carry this, replacing a fixed model per thread.
  2. Evidence commands that must exit 0 before a thread counts as "done".
  3. Steer-when-busy delivery, so reports reach the coordinator mid-turn.
  4. Advisory per-thread request counts and token usage, reported as "unknown, never zero".
  5. An optional architect or reviewer step for multi-thread goals.
- What to skip: the event-sourced store, the SSE dashboard, in-process waves of up to 100 agents, and the adaptive concurrency machinery. Threads in worktrees already isolate writes better than swarm's advisory `writes`. The DAG concept can live in the coordinator's plan and in spec phases rather than a scheduler.
- Swarm workers are hidden one-shot subagents inside one host process. sensencajo's threads are visible, steerable, persistent sessions. These are complementary, not competing: a swarm suits bulk fan-out such as "one task per package", and threads suit long-lived work.

### Gaps
- Whether the owner's "swarm orchestrator" is this exact package is inferred from the storage path; another plugin could also default to `storages/swarm`. The source of the other swarm packages was not read.
- How `llm/stream` hook registration looks in code was not extracted (the grep on the minified service.js failed). Only the README and request-ledger.js describe it.

## 3. dsh-context: what it measures, where the data comes from, reuse for per-project and per-thread cost

### Takeaway
dsh-context folds DSH's durable session logs through registered session projections. From them it shows billed tokens, estimated cost (models.dev list prices, DeepSeek peak at 2×), cache-hit rate, context composition and pressure, timing, tools and commands, per session and for a whole subagent family. Cross-session views are grouped by DSH `workspaceRegistry` entries. The raw usage it relies on is in the `assistant/message` event that sensencajo already handles. sensencajo can therefore count per-thread and per-project tokens with a few lines of its own code, without depending on dsh-context.

### Cited Findings
- `dsh-context` v0.95.3 by bowenliang123, Apache-2.0 (bundle header), repo github.com/bowenliang123/dsh-context. README: "Officially recommended by DeepSeek Harness" — [package.json](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/package.json); [README_en.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/README_en.md)
- Surfaces: Context Insights page (cross-session KPI band, 7-day token/cost chart, 8-week heatmap, skill/tool/command tallies, composition ring, session cards "grouped by workspace"), Context tab, Fleet tab, right-sidebar Context panel, `/context` command, and a preferences card — [README_en.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/README_en.md)
- Measurements:
  - "Billed tokens, estimated cost, cache-hit rate and turns". Cost is "estimated from the models.dev list prices… only DeepSeek splits peak/off-peak: its listed rates are the off-peak tier, and peak windows bill at 2×".
  - Token Stats split System Prompt, Tool Schemas, User Messages, Injected Context, Skill Injections, Tool Calls, Reasoning and Answers.
  - Occupancy reads "the same official token-meter projections as the chat composer's context ring (`contextPressure` / `contextBreakdown`)".

  — [README_en.md "The Context tab"](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/README_en.md)
- Fleet tab: "the current agent, its parents, and every subagent", with live context size, composition, run time and steps per agent. The Agent Network cell shows "billed tokens and estimated cost of the whole family". It includes Teamwork Tasks (team tasks + subagent delegations) and Event Inspection, which "reads the family's session logs automatically" — [README_en.md "The Fleet tab"](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/README_en.md)
- Estimates vs actuals: "category figures use dsh's own fixed-density heuristic… the Token card pairs its ≈-estimated composition shares with the provider-exact billed total". Only a compact per-session summary is checkpointed into dsh's projection cache, and details are refolded from the durable log on demand — [README_en.md "Good to know"](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/README_en.md)
- Data source (host bundle):
  - It calls `ctx.sessionProjections.register(...)` for projections named `contextTimeline`, `contextHeaders` and `contextActivity`, declared via `declare module '@deepseek-ai/dsh-session-projection/types'`.
  - Usage is read from `assistant/message` events (`a?.usage` → `inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens`) and bucketed per provider, then per model, then into peak or off-peak (`{uncached, cacheRead, cacheWrite, output}`).

  — [lib/index.js](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/lib/index.js); [lib/index.d.ts lines 140–150, 436–444](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/lib/index.d.ts)
- Its storage `/home/misery7100/.dsh/storages/dsh-context/` holds `price-book.v1.json` (≈1.37 MB, the models.dev price cache), `recoms.v1.json` and `overview-cache.v3/` — [directory listing](/home/misery7100/.dsh/storages/dsh-context/)
- Session grouping: the overview reads `ctx.get('workspaceRegistry').list()` and maps each entry's `sessionIds` to its `title`, so the Insights groups are DSH workspaces — [lib/index.js function `qs`](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/lib/index.js)
- Raw log shape, confirmed on one local session: sessions are stored as `~/.dsh/sessions/<cwd-slug>/<session-id>/session.v4.jsonl.zstd`. `assistant/message` events have `data.{turn, step, message, usage, stream}` with `usage = {inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, totalTokens}`. The model comes from separate `model/selection` events. Worktree sessions sit in their own cwd-slug directories (for example `--home-misery7100-GitLibrary-Morze-.dsh-worktrees-dotdash-prj_mxowd8kkdzepskqd-1--`) — [~/.dsh/sessions/](/home/misery7100/.dsh/sessions/) (event types and usage keys only inspected)
- sensencajo already subscribes to `ctx.on('session/event', (session, event) => …)` and handles `event.type === 'assistant/message'` for threads, currently to capture the last text — [sensencajo/index.js lines 685–708](/home/misery7100/GitLibrary/Misery7100/sensencajo/index.js)
- dsh-projects (§4) already does the same thing: it sums `event.data.message.usage ?? event.data.usage` per project per day from the same event and counts coordinator sessions too — [@kangyishuai/dsh-projects/lib/service.js lines 744–776](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/service.js)
- DSH workspace rule: "A session joins the project of the directory it runs in… A session can only belong to one project. A new session must have a recorded directory that resolves to the project's directory." The registry is "invisible to the model, so it adds no token or request cost" — [@deepseek-ai/dsh-workspace README.md line 75](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-workspace/README.md)

### Inferences
- **Per-thread and per-project cost:** the cheapest path is to add a usage accumulator in sensencajo's existing `session/event` handler. On each `assistant/message`, add `inputTokens / cacheReadTokens / cacheWriteTokens / outputTokens` to the thread record and to the coordinator's project, with day buckets if budgets are wanted. Then show it in the panel and put the turn's tokens in each report to the coordinator. Pricing can come later through a small rate table. Reading dsh-context's private `price-book.v1.json` is possible but couples to an internal format.
- **Do not budget on `totalTokens`.** It includes cache reads (19,584 of 21,812 in the sampled message), and the expert-orchestrator research puts DeepSeek cache hits at 2–3.3% of the miss price. A token cap on `totalTokens` (dsh-projects' approach) would overstate DeepSeek spend many times over. Keep the four buckets separate.
- **Integration with dsh-context for free:** because Insights groups by `workspaceRegistry`, project cost appears there automatically for any sessions that share a DSH workspace. sensencajo already creates or attaches each session to the workspace of its creation folder (0010 rows 2–4). Threads in worktree folders therefore land in separate workspaces per worktree, and the project total is split across them.
- **Owner's dream #2 (one workspace per project, with threads in other folders):** this conflicts with the DSH registry rule that a new session's recorded directory must resolve to the workspace's directory. Grouping a whole project in one DSH workspace would only work if every session ran in that one directory. That is incompatible with per-thread worktrees unless worktrees live under it and the registry accepts subdirectories. The README wording ("resolves to the project's directory") suggests it does not.
- dsh-context's Fleet tab already shows coordinator subagent families. Coordinator→thread links are not parent/child in DSH, so they would not appear there.

### Gaps
- Whether `workspaceRegistry.attachSession` accepts a session whose cwd is a subdirectory of the workspace directory was not tested. The README wording suggests exact resolution, but this needs a live check.
- Whether another plugin can read dsh-context's projections (`ctx.sessionProjections` get API) was not checked. dsh-context exports only types, not a documented API.
- How dsh-context attributes cost to peak vs off-peak hours (which clock or zone) was not extracted.

## 4. The other installed plugins: dsh-balance, dsh-perf-boost, dsh-projects, dsh-github, dsh-daemon, tersio

### Takeaway
@kangyishuai/dsh-projects is the important one. It is a mature, already-installed plugin with nearly the same concept as sensencajo: projects, worktree threads, a coordinator woken per thread turn, budgets, autonomy levels and approvals. Its design choices and its known pitfalls apply directly. tersio offers prompt and shell-output token savers plus an offline usage dashboard. dsh-balance shows account balance only. dsh-daemon keeps `dsh web` alive. dsh-github provides GitHub MCP tools. dsh-perf-boost is a client rendering tweak with no orchestration relevance.

### Cited Findings
**@kangyishuai/dsh-projects 0.12.4** — "Project-level context for DeepSeek Harness: group sessions into projects, inject instructions and memory, run isolated parallel threads, and coordinate them with an optional auditable coordinator" ([package.json](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/package.json); repo github.com/kangyishuai/dsh-plugins).
- **Data and directories.** Data lives in `$DSH_HOME/projects/projects.json`, written by atomic replace. Threads get a worktree under `<repoParent>/.dsh-worktrees/<repo>/<projectId>-<n>`, and the plugin "degrades to a shared directory with an explicit warning" when the folder is not git. Projects without a folder run in `<dataRoot>/workspaces/<id>`. Project folders and the coordinator workspace are added to `ctx.workspaceRegistry` — [README.md "Side effects & risks"](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/README.md)
- **Coordinator.** "When a thread finishes a turn, a structured wake envelope (carrying the thread's actual result) is delivered to the project's coordinator session, at most once per turn. User input is routed by flat rules first (`{when, action}`); the model only proposes when no rule matches."
  - Autonomy levels: L0 observe, L1 propose (default), L2 may start threads, L3 full.
  - The coordinator gets four `project_*` tools and "no shell, file writing, deletion, push or merge". Dangerous actions go to an approval queue and also need danger switches, which are off by default.

  — [README.md "What it does"](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/README.md); [lib/routing.js](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/routing.js)
- **Wake rules.** `decideWake` skips when `turn <= lastWakeTurn` or a dedupe guard fires. On startup, `pendingWakes` re-sends missed wakes for threads in done/failed/waiting-user state. Without a coordinator, the "wake skipped" audit is rate-limited to once per project per 6 h — [lib/wake.js lines 211–241](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/wake.js); [lib/coordinator-wake.js](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/coordinator-wake.js)
- **Known DSH limitation.** "The host's per-session runtime context is not delivered to the coordinator session, so project rules, the memory index and the persona travel inside the wake envelope instead" (DSH 0.2.2-rc.3) — [README.md note](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/README.md)
- **Budgets.** `DEFAULT_BUDGET` = dailyTokens null, weeklyTokens null, plus thread and step caps. The owner's live project shows `{maxThreadsPerDay: 20, maxConcurrent: 2, maxStepsPerThread: 60}`. The thread gate refuses on paused, archived, per-day or concurrent limits, and the token gate auto-pauses the project.
  - `tokensOf` uses `usage.totalTokens` (else input+output), bucketed per project per local day.
  - Comment: "token default null = unlimited (no price API, token limits only when the user sets them)".
  - Coordinator spend is counted, because otherwise "the budget gate would never apply to that part of the spend".

  — [lib/budget.js](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/budget.js); [lib/service.js lines 744–833](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/service.js); [~/.dsh/projects/projects.json](/home/misery7100/.dsh/projects/projects.json) (budget field and key names only)
- **Other features.** Per-thread model and effort via `session/selectModel`, project instructions and MEMORY.md injection (16,000-char cap), Overview with six states and a 7-day token sparkline, routines over the host `schedule` service (the README warns they spend tokens), opt-in push/PR/merge behind approvals, and pause that also stops host schedules. Test claims include "825 unit tests… 270-assertion web end-to-end smoke" — [README.md](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/README.md)
- **Size.** `lib/` has ~70 modules, and `lib/service.js` exceeds 4,500 lines (remote method declarations around line 4501) — [lib/](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/)

**@pkc278/dsh-balance 0.3.2** — a client plugin that shows the DeepSeek account or API balance as a card in the composer dock. It only queries `deepseek-official` and `deepseek-account`, takes credentials from `ctx.deepseekAuth.authorize` (no stored credentials), refreshes after every turn and on click, and caches for 5 minutes keyed by a SHA-256 fingerprint. Relevance: it shows account-level spend only as a running balance, with no per-session or per-thread attribution. The balance before and after a turn is a sanity check, not an attribution source — [README.md](/home/misery7100/.dsh/profiles/web/node_modules/@pkc278/dsh-balance/README.md). dsh-context also has a "Balance source" setting for its own balance pill — [dsh-context README_en.md "Settings"](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/README_en.md)

**dsh-perf-boost 0.2.5** — "client-side rendering optimizations for DSH Desktop". It applies `content-visibility: auto` to long chat lists, stops frame scheduling when the window is hidden, drops to 30 fps after 20 s idle, and has an opt-in background memory reclaim. All changes are in the renderer only. Relevance: none to orchestration or cost; it may help when many long thread sessions are open — [README.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-perf-boost/README.md)

**@lornatang/dsh-github 0.1.16** — bridges GitHub's hosted MCP server into DSH sessions. Auth options are browser device flow, an existing `gh auth`, or a PAT stored encrypted in the profile; headless setups can use `credentialSource: env|gh`. It provides tools for repo files, issues, PRs and Actions, with write approval and a settings page. Relevance: threads in a multi-repo project could open PRs and check CI through MCP tools instead of shelling out to `gh`. There is no orchestration logic of its own — [README.md](/home/misery7100/.dsh/profiles/web/node_modules/@lornatang/dsh-github/README.md)

**@chenkai114/dsh-daemon 0.1.42** — "register the DeepSeek Harness web server (dsh web) as an auto-start, self-healing background service (LaunchAgent / systemd / cron + watchdog)". It probes `/health` (20 s budget, 5 misses before a restart, 5-minute startup grace) and supports auto-update and restart from settings. "The daemon touches only three dsh interfaces: web launch flags, the `/health` probe, and the injected `shell`/`fs` services". Relevance: long-running coordinators and threads survive host crashes, so sensencajo's reporting must be restart-safe. dsh-projects (`pendingWakes`) and the swarm (completion-report adoption) both handle this — [README.en.md](/home/misery7100/.dsh/profiles/web/node_modules/@chenkai114/dsh-daemon/README.en.md)

**@krtclcdy/tersio 2.25.30** — "Token saver & usage tracker for coding agents".
- **DSH integration.** Its modes are injected as "always-on system-prompt sections": Caveman (shorter replies), Ponytail (leaner code), pstack, Headroom, and CodeGraph (on by default). RTK rewrites shell commands to condense their output by intercepting `tools/execute`. A stdio MCP server `tersio` exposes usage, sessions, modes and headroom tools as `mcp__tersio__*`.

  — [README.md](/home/misery7100/.dsh/profiles/web/node_modules/@krtclcdy/tersio/README.md); [extensions/dsh/index.ts](/home/misery7100/.dsh/profiles/web/node_modules/@krtclcdy/tersio/extensions/dsh/index.ts); [extensions/dsh/cordis.patch.yml](/home/misery7100/.dsh/profiles/web/node_modules/@krtclcdy/tersio/extensions/dsh/cordis.patch.yml)
- **Usage dashboard.** A local page on port 3456 covers spend per model and per day plus Projects, Costs and Requests pages. It reads DSH usage offline by walking `~/.dsh/sessions` and decompressing the `.zstd` transcripts ("an older Node skips these sessions") — [extensions/shared/usage-ledger.ts lines 247–260](/home/misery7100/.dsh/profiles/web/node_modules/@krtclcdy/tersio/extensions/shared/usage-ledger.ts)
- **Benchmarks.** The author's results use GLM-5.3-Flash only, 5 runs per prompt:
  - Caveman `ultra`: replies −15.1%, quality 12/15 vs a 11/15 base.
  - Caveman `lite`/`full`: replies −10.9%/−8.4%, but quality 8/15.
  - RTK: find output −79.5%, but "Agentic Δ +152.3%" and wall time +108.5 s.

  — [README.md "Benchmarks"](/home/misery7100/.dsh/profiles/web/node_modules/@krtclcdy/tersio/README.md)

### Inferences
- **dsh-projects vs sensencajo:** they are direct competitors with near-identical concepts. Ideas worth borrowing:
  1. Count usage for the coordinator as well as threads.
  2. Re-send missed reports after a restart (`pendingWakes`).
  3. A concurrent-thread cap, and a per-thread step cap enforced by skipping wakes beyond N steps.
  4. Flat rules before the model for routing user input.
  5. A coordinator with a minimal tool basket (no shell or writes).
  6. A project pause that stops all spend.

  Avoid its pitfalls: budgets on `totalTokens`, and a very large surface (approvals, danger switches, routines, PR flow). Running both plugins on the same repository would create two worktree trees and two coordinators listening to the same sessions. Keep them on separate projects.
- tersio's system-prompt modes add tokens on every request for every agent. Their benefit is model-dependent, and the published quality numbers are mixed. Treat them as optional per-preset add-ons, not a default for threads. Its offline transcript ledger is a second, independent source to cross-check sensencajo's numbers.
- dsh-balance and dsh-daemon need no integration. Note them as operational context only.

### Gaps
- The dsh-projects README describes 0.10.x–0.11.x, while the installed version is 0.12.4; changes since are not covered.
- The cost-attribution logic of tersio's Projects page (by cwd, by workspace or otherwise) was not checked.

## 5. Ideas sensencajo should adopt for delegation, communication, cost transparency and project-scoped views

### Takeaway
Borrow cheap protocol and measurement ideas, not heavy machinery:
- Exact per-thread and per-project usage taken from `assistant/message` events, kept in four buckets.
- Thread briefs ordered for prefix caching, with a structured short return.
- Read/write split and sizing rules for when the coordinator should use subagents versus threads.
- Per-preset model, fallback and effort settings, replacing a fixed model per thread.
- Restart-safe and mid-turn report delivery.

Skip rosters, swarm schedulers and approval and danger-switch systems.

### Cited Findings
- The usage is in the event sensencajo already handles (`assistant/message.data.usage` with input, output, cacheRead, cacheWrite and total) — [~/.dsh/sessions log sample](/home/misery7100/.dsh/sessions/); [sensencajo/index.js lines 685–708](/home/misery7100/GitLibrary/Misery7100/sensencajo/index.js)
- dsh-projects attributes coordinator usage to its project too — [dsh-projects service.js lines 752–762](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/service.js)
- Read/write split, scale table, one-shot children and no polling — [expert-orchestration SKILL.md §1, §3, §3.1](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Cache-ordered brief with fixed prefix and variable tail, pointers instead of paraphrase, and a 4-element ≤10-line return — [SKILL.md §5](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Per-role model, fallback chain, effort ladder and roster lock — [dsh-swarm-orchestrator README](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md); per-expert model, group and default precedence — [SKILL.md §6](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)
- Steer-when-busy notices; completion reports adopted after a restart; evidence commands gating completion — [dsh-swarm-orchestrator README 0.6.32/0.6.33, Reliability notes](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)
- `pendingWakes` after restart; thread caps and step caps — [dsh-projects wake.js, budget.js](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/)
- The DSH `subagent` tool can be mounted in a preset with `maxDepth: 1` and `modelSelectionSettings: true` — [expert-orchestrator cordis.patch.yml lines 206–213](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/cordis.patch.yml)
- Workspace grouping drives dsh-context Insights, and workspace membership is tied to the session directory — [dsh-context lib/index.js `qs`](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/lib/index.js); [dsh-workspace README line 75](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-workspace/README.md)

### Inferences
Recommended, in priority order:
1. **Cost transparency (integrate with data, not with plugins).**
   - Accumulate `inputTokens / cacheReadTokens / cacheWriteTokens / outputTokens` per thread, with the model taken from `model/selection`.
   - Roll it up to project totals, coordinator included.
   - Show the totals in the panel, and add "this turn: N in / M cached / K out" to each report line so the coordinator sees spend as it decides.
   - Price later with a rate table. Use dsh-context and tersio as cross-checks rather than as dependencies.
2. **Budgets.**
   - Start with advisory limits, as the swarm and expert-orchestrator do: a per-project daily or weekly token or cost warning in reports, a concurrent-thread cap, and a per-thread step or turn warning.
   - Add an automatic pause later, as dsh-projects does. Base it on cost or on uncached tokens, never on `totalTokens`.
3. **Delegation rules for the coordinator brief.**
   - Read-only research, search or review: use the DSH `subagent` tool inside the coordinator (depth 1, a cheap model, ≤10-line structured return, results written to files).
   - Write work: a thread, meaning its own worktree, writes serialized per repository.
   - Use the sizing table (trivial = do it yourself; simple = 1; medium = 2–4; complex = ≤8 plus an independent reviewer thread) and allow at most 2 rework rounds.
4. **Model routing.** Replace "fixed model per thread" with per-preset model + fallback list + effort, plus an optional explicit model in the spawn call. This mirrors the swarm duty table and the expert-profiles precedence (spawn arg > preset > project default > global default). A quality / balanced / cost preference knob is optional.
5. **Thread brief layout.** Put a stable fixed preamble (rules, report format) first and the variable task last. Pass file pointers, not pasted content. Ask threads for a closing block of conclusion, evidence, confidence and artifact paths, which makes coordinator reports short and cheap.
6. **Communication robustness.** Deliver reports with `steer` when the coordinator is mid-turn (the swarm pattern). Re-send missed reports at startup. An optional evidence command per thread (tests must exit 0) can gate "done".
7. **Project-scoped views.** DSH workspace membership follows the session directory, so "one DSH workspace per project with threads in other folders" is not supported by the registry as documented. sensencajo's own panel, with per-project cost totals, is the place for the project view. dsh-context will continue to show per-folder or per-worktree groups.
8. **Skip:** the expert roster and source packs, gesture skills, origin-chain and oscillation detectors, the swarm's event store, SSE dashboard and 100-agent waves, and dsh-projects' approval queue and danger switches. Also skip tersio modes as a default; consider them only per preset after measuring.

### Gaps
- No cross-plugin measurement exists of the multi-agent token multiplier on DeepSeek models. The ≈15× and ≈4× figures come from Anthropic via the expert-orchestrator research summary and were not verified here.
- Whether sensencajo's coordinator preset currently mounts the DSH `subagent` tool, and at what depth, was not checked in this pass.
- How exactly `steer` delivery is called from a plugin (API name and signature) was not extracted from the swarm source.
