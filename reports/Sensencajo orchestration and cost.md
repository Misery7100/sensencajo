# Fix presets, meter tokens, then fan out

Sensencajo's biggest and cheapest wins are configuration and protocol, not new orchestration machinery. DSH 0.3.0-rc.2 already ships what the coordinator needs to delegate:

- a `subagent` tool that takes a model and effort per child;
- a pool of 8 child slots per session tree;
- role presets and schedules;
- exact per-session token logs.

But the owner's default preset, `expert-orchestrator` 3.0.2, sets up that tool with a key DSH does not read: `modelSelectionSettings` where DSH reads `modelSelection`. As a result, the Host's Flash default and per-child model choice are silently off. On top of that, sensencajo falls back to the registry default when no preset is set, so threads and coordinators without one inherit a "delegate everything" persona.

Fix that first. Then route models by role instead of fixing one model per thread:

- the coordinator on Pro at High;
- scoped implementation on Flash at High, which scores 0.8 points below Pro on SWE-bench Verified at a third to a seventh of the price;
- Pro only for work heavy on terminals, tools or browsing;
- a fresh, stronger thread when tests fail.

On DeepSeek a cache hit costs 1/50 (Flash) to 1/30 (Pro) of a miss, so cache hygiene and short reports move the bill more than model choice. The per-thread and per-project ledger the owner wants can be built from the `assistant/message` usage sensencajo already receives, priced from a small table of its own.

For the owner's "team lead" model, the span of about eight belongs at the coordinator. That means one coordinator per project with 3–5 live threads, capped at 8, each thread fanning out to its own subagents. "Eight coordinators" fits eight independent projects, not one multi-repo project.

Dropping human code review is viable only if something else does that work. The owner settles specs with acceptance criteria, test commands decide when a task is done, a fresh reviewer checks each diff against the spec, and the human still approves pushes and other irreversible actions. Specification problems account for about 44% of multi-agent failures, which is why the spec is where the human's time pays off.

One DSH workspace per project is feasible: create every project session in a project home folder, then move it into its repository or worktree. Threads still appear as flat siblings, and the design needs a live spike first.

## The default preset silently turns off cheap subagents

The owner's Web profile is set up for cheap delegation ([profile cordis.patch.yml:12-32](/home/misery7100/.dsh/profiles/web/cordis.patch.yml)):

- the session default model is `deepseek-account/deepseek-flash`;
- the subagent allowlist holds Flash and `deepseek-v4-pro`;
- the subagent `defaultModel` is Flash;
- the preset registry's default is `expert-orchestrator`.

That preset's `subagent` row sets `provider: spawn`, **`modelSelectionSettings: true`**, `backgroundMode: continuable` and `maxDepth: 1` ([expert-orchestrator cordis.patch.yml:206-221](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/cordis.patch.yml)). The 0.3.0-rc.2 tool schema has neither of the first two field names. It declares `modelSelection`, `modelDiscovery`, `agentOptions`, `agentPreset`, `allowedAgentPresets` and `maxDepth`. The code switches model selection on only when `config.modelSelection === true` ([dsh-tool-subagent src/index.ts:86-105, 167](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-subagent/src/index.ts)).

The research notes left open whether the row fails to load or only loses the setting. The installed Schemastery settles it. Its object validator copies unknown keys through in non-strict mode instead of throwing ([schemastery src/index.ts:812-822](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/schemastery/src/index.ts)). So the tool most likely loads, with `modelSelection` at its default of `false`.

The README spells out the consequences ([dsh-tool-subagent README:77-81](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-subagent/README.md); [spawn README:12](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-subagent-spawn-in-process/README.md)):

- The `subagent` tool shows no `provider`, `model` or `reasoning_effort` fields.
- The Host `defaultModel` is ignored ("tools without modelSelection ignore it").
- Each child inherits its parent's provider, model and reasoning effort.
- `list_subagent_models` is missing, because no row sets `modelDiscovery`.

A Flash session still spawns Flash children. But a coordinator or thread the owner deliberately put on Pro spawns **Pro children at Pro effort**, so the cost lands exactly where the owner chose the expensive model.

The second effect changes behaviour. Sensencajo's `compose()` calls `presets.resolve(presetId || undefined)` ([index.js:427](/home/misery7100/GitLibrary/Misery7100/sensencajo/index.js)), so a project that names no thread or coordinator preset gets the registry default, `expert-orchestrator`. That persona says implementation changes are "always delegated to experts" and that the agent only triages, plans, verifies and integrates ([expert-orchestrator cordis.patch.yml:80-101](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/cordis.patch.yml)).

- **A worker thread** on this persona hands its own writing to one-shot subagents that share its worktree. DSH tells a delegating agent to end its turn while its children run ([dsh-tool-subagent README:172-180](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-subagent/README.md)). Every such pause fires a `<thread-report>`, and each report costs the coordinator a turn.
- **A coordinator** on this persona competes with `sensencajo_spawn_thread`. Its `summon_expert` children are DSH subagents, so they write in the coordinator's own checkout (`dirs[0]`), not in a worktree.

Either way, the persona also loads a 234-line protocol skill on every implementing turn ([SKILL.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)).

The fix needs no code. Specs 0009 and 0012 already let the owner choose thread and coordinator presets per project and globally. Set both to `standard`, whose `subagent` row carries `modelSelection: true` and `modelDiscovery: true` ([standard.patch.yml:86-113](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml)). If the owner wants to keep `expert-orchestrator` for ordinary chats, patch its row by id with the documented keys instead. A user override replaces the whole child list, so the patch must restate the full config ([preset registry README:101](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-agent-preset-registry/README.md)).

Check live first: open a coordinator, confirm the `subagent` tool schema has `provider`, `model` and `reasoning_effort` fields, call `list_subagent_models`, and confirm the registry's per-user `selectedDefault` isn't sending new sessions to another preset.

## Threads write, subagents read: DSH already ships the delegation layer

Sensencajo needs no subagent runtime of its own. A thread and a DSH subagent are complementary units, and the split between them follows one question: **who writes**.

| | Thread | Spawn subagent |
|---|---|---|
| Checkout | its own git worktree and branch | shares the parent's checkout |
| Visibility | top-level session in the sidebar | hidden from the sidebar |
| Approvals | the normal approval flow | pinned to "never", so its asks are rejected |
| Schedules | can own them | cannot own them |
| Model and context | as routed at spawn | starts empty, runs on the Host default model (Flash once the preset is fixed) |
| Cost to the parent | its reports | only its final text |
| Fan-out | its own 8-slot subagent pool | none under the default depth of 1 |
| Durability | a report path that cold-restores the coordinator | lives only in process memory |

Sources: [dsh-subagent README:51-59, 205-213, 268-269](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-subagent/README.md); [child-agent.ts:216-250](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-subagent/src/child-agent.ts); [schedule tool src:298-314](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-schedule/src/index.ts).

**Use a thread** for anything that changes files, may need the owner's approval, must survive a restart, or must fan out itself. **Use a coordinator subagent** for read-only work whose answer belongs in the coordinator's context:

- locating code;
- gathering facts for a spec;
- critiquing a draft;
- reviewing a thread's diff, given its absolute worktree path;
- triaging CI output.

Because each thread is created by `ctx.agents.create`, it is the root of its own subagent tree. That gives sensencajo a free third level under DSH's default depth of 1: coordinator → thread → subagent works, while coordinator → subagent → subagent does not ([dsh-subagent README:47-49, 65](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-subagent/README.md)).

**For short tasks, subagents help with context, not cost.** TurnCost's break-even rule says delegating to a weaker model pays only when the remaining turns exceed the weak model's *uncached* input price divided by the strong model's *cached* price, because the delegate starts with a cold cache ([TurnCost](https://arxiv.org/html/2610.15093)). At DeepSeek's off-peak prices that is $0.15 / $0.022 ≈ **7 turns** from a Pro coordinator to a Flash child, and 50 turns from Flash to Flash ([DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)).

So the coordinator should delegate work that runs longer than that, or that would flood its context with search results and logs it never rereads. It should do a three-call lookup itself. When it does delegate, it should use `subagent` (spawn), never `subagent_fork`. A fork re-bills the coordinator's whole completed history, and shipped fork tools cannot change the model, because that would break reuse of the copied cache ([fork README:115-119, 144](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-subagent-fork-in-process/README.md)).

Several other primitives should stay off by default:

- **Agent Teams** adds a fixed policy section and four tool schemas to every member's request. It spans only one tree, so threads cannot join, and its members "share one checkout" ([agent-team README:12, 38](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-agent-team/README.md); [tool-agent-team README:128-137](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-agent-team/README.md)).
- **`session_send_message` between threads** would break the hub-and-spoke shape that the topology evidence below supports.
- **The `workflow` tool** has "no token-budget vocabulary" and is meant for explicit owner requests only ([dsh-workflow README:12, 129](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-workflow/README.md)). When the owner asks for a batch, give each `agent()` call a cheap `model`.
- **Goal-tool forced continuations** burned about 5 of 13 rounds on pure waiting in expert-orchestrator's own measurement ([SKILL.md §3.1](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)).

For recurring upkeep, `ctx.schedule` can deliver to the coordinator, or start a disposable session with a chosen `cwd` and a cheap preset ([schedule subsystem](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/docs/subsystems/schedule.md)).

### Where the report channel leaks

Communication is where sensencajo leaks most today. Every thread `turn/end` wakes the coordinator with up to 2,000 characters ([index.js:22, 685-731](/home/misery7100/GitLibrary/Misery7100/sensencajo/index.js)). There are four problems:

1. **Mid-task reports.** A thread that delegates ends its turn mid-task, and that pause is reported to the coordinator. Hold the report while `ctx.subagents.capacityOf(thread).running > 0`. That count includes idle resident children with parked input, so add a fallback.
2. **No-news reports.** Turn count, not observation size, explains 84% of the variance in coding-agent cost ([TurnCost](https://arxiv.org/abs/2610.15093)), so reports with nothing new should be dropped.
3. **Missed reports after a crash.** DSH subagent notices "do not restore an offline parent". Sensencajo's reports already cold-restore the coordinator, but nothing re-sends a report lost to a crash. dsh-projects' `pendingWakes` does exactly that ([dsh-projects wake.js](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/wake.js)).
4. **No way back to a thread.** The coordinator has only `sensencajo_spawn_thread` and `sensencajo_memory_append` ([index.js:650-670](/home/misery7100/GitLibrary/Misery7100/sensencajo/index.js)), and `session_send_message` is off in the Web bundle. A review finding therefore cannot go back to the thread whose cache is still warm. A `sensencajo_message_thread` tool, limited to the project's own threads, closes that gap.

Each report should be a fixed schema of about ten lines:

- status;
- what changed, as commit or file references;
- deviations from the spec;
- open questions;
- the verification run and its result;
- this turn's token usage.

The schema combines Anthropic's 1–2K-token subagent summaries ([Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)), Cursor's worker handoffs ([Cursor](https://cursor.com/blog/self-driving-codebases)) and expert-orchestrator's conclusion, evidence, confidence and artifact path. The "open questions" line targets MAST's finding that failing to ask for clarification caused 6.8% of failed multi-agent traces ([MAST](https://arxiv.org/html/2503.13657)).

## Route by role and escalate on failure, not one model per thread

A fixed model per thread is right *within* a thread and wrong as the way to *choose* it. Switching a running thread's model forces a cold prefill of its whole context ([TurnCost](https://arxiv.org/html/2610.15093)), so a thread should keep its starting model. That starting model should come from the thread's role, not from one project-wide value.

The DeepSeek V4 report shows why Flash should be the default worker ([DeepSeek V4 report, Table 7](https://arxiv.org/html/2606.19348)):

| Benchmark (High effort) | Flash | Pro |
|---|---|---|
| SWE-bench Verified | 78.6 | 79.4 |
| SWE Pro | 52.3 | 54.4 |
| Terminal Bench 2.0 | 56.6 | 63.3 |
| Toolathlon | 43.5 | 49.0 |
| BrowseComp | 53.5 | 80.4 |

Pro costs 3.3x Flash on output, 4.4x on cache misses and 7.3x on cache hits ([DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)). The gap is negligible on scoped code changes and large on long terminal sessions, heavy tool chains and browsing. Pro belongs there, and on the coordinator, whose output is small and whose long context stays cheap while it is cached.

Two caveats limit these numbers. They are April 2026 models: the live `deepseek-flash` is V4.1-Flash-1214 and `deepseek-v4-pro` is V4-Pro-0813, and no text benchmark compares those two. And no published result covers a Flash→Pro cascade.

**Choosing a model at spawn time from the task description is the weakest form of routing.** SWE-Router shows that routers which read only the prompt hit an error floor on agentic coding, because "a similar issue can hide either a localized typo or a multi-module refactor" ([SWE-Router](https://arxiv.org/abs/2607.00053)). Simple escalation does better:

- Running the small model first cut GPU-hour cost by **16.4% across SWE-bench Verified, and up to 33%, without losing accuracy**, and "nearly matches an oracle-style task router" ([Timeout Cascades](https://arxiv.org/abs/2611.24324)).
- Escalating after a failing test beat ten fast retries: 215–222 tasks solved against 205. Escalations **run in a fresh conversation** solved 222 and 219, against 215–217 when the old conversation was kept ([Escalate on Failure](https://arxiv.org/abs/2611.38055)).

In sensencajo, escalation therefore means a new thread with a compact brief: the goal, what was tried, the failing output, and the branch. Test, build and lint results are the quality signal, and the cascade-routing literature finds that signal decisive ([cascade routing](https://arxiv.org/abs/2410.10347)).

| Role | Default | Deviate when |
|---|---|---|
| Coordinator (plans, writes specs, routes) | Pro, High | never switch in place |
| Implementation thread, scoped and tested | Flash, High | tests fail → fresh thread on Flash Max, then Pro High |
| Terminal/ops, long tool chains, web research | Pro, High | Pro Max for long-horizon terminal work |
| Read-only scout or research subagent | Flash, High | low effort for plain lookups |
| Reviewer subagent | Flash, High | Pro for security- or architecture-critical diffs |
| Mechanical work (renames, formatting, commit messages, summaries) | Flash, effort `off` | — |

Effort is a first-order cost knob because it mostly drives output length, and Flash output costs **200x** a cached input token (Pro: 90x). On SWE-bench Verified, going from no thinking to High adds about 5 points. High to Max adds only 0.4 to 1.2 points there, but 4.6 points on Terminal Bench for Pro ([DeepSeek V4 report](https://arxiv.org/html/2606.19348)).

Spec 0009 routes provider and model per spawn, but sends an empty effort whenever a model is named ([index.js:457](/home/misery7100/GitLibrary/Misery7100/sensencajo/index.js)). So a coordinator cannot ask for "Flash at Max". The DSH subagent tool accepts `reasoning_effort` only together with an explicit provider and model ([dsh-tool-subagent README:81](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-subagent/README.md)). Sensencajo's spawn tool should accept the same triple.

Use the precedence that expert-orchestrator and the swarm orchestrator share: **spawn argument > role preset > project default > global default**. The swarm adds a per-role "duty table" with a fallback chain and an effort ladder ([swarm README](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)).

## Cache hits, not model choice, set the DeepSeek bill

DeepSeek caches prompt prefixes automatically. It charges nothing extra for cache writes and keeps unused entries for "a few hours to a few days" ([DeepSeek KV cache](https://api-docs.deepseek.com/guides/kv_cache)).

| Per 1M tokens, off-peak / peak | Cache hit | Cache miss | Output |
|---|---|---|---|
| `deepseek-flash` (V4.1-Flash-1214) | $0.003 / $0.006 | $0.15 / $0.30 | $0.60 / $1.20 |
| `deepseek-v4-pro` (V4-Pro-0813) | $0.022 / $0.044 | $0.66 / $1.32 | $1.98 / $3.96 |

Peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday to Friday, so **batch work started outside them costs half** ([DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)).

In real coding-agent loops, **98.6% of input tokens were served from the prefix cache**. Flat input pricing overstated cost 7.1x, and still 2.4x at a 75% hit rate ([TurnCost](https://arxiv.org/html/2610.15093)). The cache-hit ratio is therefore the leading indicator of waste.

The coordinator is cheap only while its history stays append-only and cache-hot. Receiving N reports of r tokens means rereading a growing prefix: about r·N²/2 cached tokens in total. For 200 reports of 2K tokens that is about 40M tokens:

| 40M tokens, off-peak | Pro | Flash |
|---|---|---|
| Served from cache | $0.88 | $0.12 |
| Paid at miss prices | $26 | $6 |

(Arithmetic from the off-peak prices above.) The rules follow from that:

- Keep each session's system prompt and tool list byte-stable. The coordinator's spawn tool embeds the preset roster, and a changed roster re-registers the tool ([index.js:656-665](/home/misery7100/GitLibrary/Misery7100/sensencajo/index.js)).
- Append reports; never rewrite earlier messages.
- Put the fixed brief preamble first and the variable task last ([SKILL.md §5](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)).
- Pass file paths instead of pasted content.
- Compact only at phase boundaries, after writing the plan to project memory. Each compaction re-reads the whole history at miss prices.

### Building the ledger from data DSH already records

Transparency needs no new data source. Every `assistant/message` event carries the provider's usage: input, output, cache-read, cache-write and reasoning tokens ([persistence catalog:316-334, 5446-5459](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/docs/persistence-catalog.md)). The `tokenUsage` projection folds these into four durable buckets, and `deriveTurnTokenUsage` gives exact per-turn usage together with the models used ([dsh-token-meter README:47-55](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-token-meter/README.md)).

What DSH lacks is prices ("The harness never reads pi-ai's cost metadata … no consumer reports spend", [dsh-llm-pi-ai lib:283-290](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-llm-pi-ai/lib/index.js)), project-level rollups and budget enforcement.

The installed plugins each get part of this wrong:

- **dsh-projects** budgets on `totalTokens`, which includes cache reads ([budget.js](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/lib/budget.js)). In one sampled message from the owner's logs, 19,584 of 21,812 tokens were cache reads.
- **expert-orchestrator** estimates cost from character counts, because its seam carries no usage data ([cost.js](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/lib/cost.js)).
- **dsh-context** prices from models.dev list prices and doubles DeepSeek at peak ([dsh-context README_en](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/README_en.md)). But its routes are an undocumented internal API.

Spec 0006 as drafted leans on `tokenMeter.measure`, which DSH calls "a reference figure, not a billing record", and on dsh-context's price list ([spec 0006](/home/misery7100/GitLibrary/Misery7100/sensencajo/.telltale/specs/0006-budget-observability/design.md)). It should be rewritten so that sensencajo:

1. accumulates the four buckets per session in its existing `session/event` handler;
2. includes the coordinator and every subagent descendant, or project totals undercount;
3. prices the buckets with a table of model × {hit, miss, output} × {peak, off-peak};
4. shows cost, cache-hit ratio and output share per thread and per project;
5. adds "this turn: N uncached / M cached / K out, $X" to every report.

Budgets then come in two levels: a soft alert at about 80% of a per-project budget, and at the cap a refusal to spawn new threads, without killing running ones. This mirrors LiteLLM's `soft_budget` and team-budget behaviour ([LiteLLM](https://docs.litellm.ai/docs/proxy/team_budgets)). Name exported fields after the OpenTelemetry GenAI metrics ([OTel GenAI](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/client-inference.md)).

Check live whether `deepseek-account` fills `cacheReadTokens` and reasoning tokens. The projection records missing buckets as zero.

## One workspace per project works if sessions are born in a project home

The owner's second goal is feasible, though not the way the third-party notes assumed. A DSH workspace admits a session only when the session's **immutable header `cwd`** resolves, by realpath, to exactly the workspace path, and the registry re-checks this on every read ([dsh-workspace lib:104-133, 1032-1041](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-workspace/lib/index.js)).

But the header `cwd` is not the working directory. `ctx.workingDirectory.set(agent, path)` durably moves a session's effective directory ([dsh-working-directory lib:56-66, 160-200](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-working-directory/lib/index.js)). The following all use the working directory, not the header:

- bash and file tools;
- the sandbox write boundary;
- AGENTS.md discovery;
- the terminal, the file tree and the Forge git panel.

`worktrees.create` also finds the source repository from the *current working directory* ([dsh-experimental-worktree lib:1052-1063, 1114-1120](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-experimental-worktree/lib/index.js)).

**Design A** gives each project an existing `home` folder outside any git repository and registers the workspace there.

- **The coordinator** is created with header `cwd = home`. Its project instructions become `home/AGENTS.md`, which is a natural home for cross-repo specs.
- **Each thread** is created with header `cwd = home`, moved with `workingDirectory.set` to its source repository, given a worktree with `worktrees.create` (which still lands at `<repo>/.agents/worktrees/<name>`), and joined to the `home` workspace.

The payoff:

- One sidebar section per project, with no overlap with the owner's other sessions in the same repositories.
- `archiveAllSessions(workspaceId)` archives exactly the project's sessions.
- dsh-context Insights groups sessions by workspace title, so it would show per-project cost with no sensencajo code ([dsh-context lib `qs`](/home/misery7100/.dsh/profiles/web/node_modules/dsh-context/lib/index.js)).

The costs are concrete:

- **No nesting.** Threads stay flat siblings of the coordinator: the sidebar groups only by workspace, ignores `parentSession`, and hides subagent-origin sessions ([dsh-client-ui-workspace README:14](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/README.md)).
- **No migration.** Existing sessions cannot move into the new workspace.
- **Restore needs care.** A resumed thread whose worktree was reclaimed falls back to `home`, so restore must call `workingDirectory.set` again.
- **Memory lookup must change.** `projectForCwd` must match `home`.
- **Spec 0010 must change.** Its rules on joining a workspace and not retitling it no longer hold.

**Design B** registers a parent folder and uses the sidebar's browser-local "Workspace Tree" view ([dsh-client-ui-workspace README:50-54](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/README.md)). It works only when the repositories share a parent, and it leaves analytics with N groups.

Design A is the match for the goal, but it is untested. A one-hour spike should confirm:

1. `set` plus `worktrees.create` work from a header `cwd` that is not a repository, under the owner's sandbox.
2. The sidebar lists the thread under `home`.
3. dsh-context groups the project's sessions.
4. A resumed thread lands back in its repository.

## Hub-and-spoke with single-threaded writes beats swarms for most goals

The strongest controlled evidence favours sensencajo's current shape. Google and MIT measured multi-agent setups at between **+80.8% on decomposable tasks and −70% on sequential planning**. Centralized coordination held error amplification to **4.4x, against 17.2x** for independent agents, and every multi-agent variant degraded sequential planning by 39–70% ([Kim et al.](https://arxiv.org/abs/2512.08296); [Google Research](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/)).

Anthropic's orchestrator-worker research system beat a single agent by 90.2% but used about 15x the tokens of chat. Token usage alone explained 80% of performance variance, and Anthropic calls "most coding tasks" a poor fit ([Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)). Cognition finds that multi-agent works when "writes stay single-threaded": read-only helpers, a manager splitting work, a fresh-context reviewer ([Cognition](https://cognition.com/blog/multi-agents-working)).

Three more results shape how to pick among parallel outputs:

- Majority voting explains most of the gains attributed to debate ([Debate or Vote](https://arxiv.org/abs/2508.17536)).
- Best-of-N with test filtering adds about 6–7 points on SWE-bench Verified at N≈5, at roughly N times the cost ([Anthropic, Claude 4](https://www.anthropic.com/news/claude-4); [OpenHands](https://openhands.dev/blog/sota-on-swe-bench-verified-with-inference-time-scaling-and-critic-model)).
- At swarm scale, flat peers sharing a lock file collapsed: "Twenty agents would slow down to the effective throughput of two or three". Planners feeding workers that don't coordinate with each other, plus a judge, worked ([Cursor](https://cursor.com/blog/scaling-agents)).

Anthropic's C compiler run (16 agents, about $20,000) worked only because its test oracle was nearly perfect ([Anthropic](https://www.anthropic.com/engineering/building-c-compiler)).

| Goal | Topology in sensencajo terms | Models | Gate and guardrail |
|---|---|---|---|
| Spec writing | Coordinator interviews the owner and writes the spec; 2–4 read-only scout subagents gather facts; a fresh thread implements | Pro coordinator, Flash scouts | owner settles the spec before any writer spawns |
| Implementation, one repo | one writer thread per disjoint module, brief with definition of done and stop conditions | Flash High | evidence command (tests) must exit 0 |
| Multi-repo change | one thread per repo, sequenced by the coordinator against the spec's interface contract | Flash High | per-repo tests, then coordinator integration |
| Review | fresh read-only reviewer subagent with worktree path, diff and spec, "skip style"; coordinator filters findings against the spec | Flash High, Pro for critical diffs | ≤2 rework rounds through the same thread, then the owner |
| Research | 3–5 read-only subagents write findings to files, return references | Flash | coordinator synthesizes; scale 1 / 2–4 / ≤8 by size |
| Hard, high-value fix | best-of-N: 3–5 threads on one brief, tests filter, a reviewer picks, losers archived | Flash High, mixed efforts | only with a test oracle; about N× cost |
| Swarm (bulk mechanical or large build) | coordinator partitions into disjoint files; N threads, each fanning out to subagents; a judge per cycle; a final fixup pass | Pro planner, Flash workers, off-peak | near-perfect oracle, budget cap, fresh restarts |

## Span of control belongs at the coordinator, not across eight coordinators

The owner's operating premise comes from a second-hand post that none of the research notes verify. It claims that Anthropic runs about 8 agents per developer, that 7–8 is the classic span of control for people or agents, and that Anthropic gave up human review of most agent-written code because agents write it about 10x faster than people can read. This report treats those numbers as the owner's **unverified working assumption**, not as evidence.

The direction of the premise holds up against the notes; its specific numbers do not. Simon Willison names the limit directly: "the natural bottleneck on all of this is how fast I can review the results". He parallelizes mainly research and "directed work" from his own detailed spec, and lands one significant change at a time ([Willison](https://simonwillison.net/2025/Oct/5/parallel-coding-agents/)). The notes found **no public data on how many parallel worktree threads one human can sustain**. The figure 8 is a plausible starting cap, not a measured optimum.

What the evidence does say about span is consistent and mostly smaller than 8:

| Source | What it says about how many agents to run |
|---|---|
| Claude Code agent teams ([docs](https://code.claude.com/docs/en/agent-teams)) | start with 3–5 teammates; "Three focused teammates often outperform five scattered ones"; 5–6 tasks each; token cost scales linearly |
| Anthropic's research lead ([Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)) | 1 agent for simple tasks, 2–4 for comparisons, 10+ only for complex research; 3–5 started in parallel; its early version spawned 50 subagents for simple queries |
| expert-orchestrator ([SKILL.md §1](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)) | at most 8 experts on complex work, with writers serialized |
| DSH ([dsh-subagent README:47-59](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-subagent/README.md)) | 8 concurrent children per tree, depth 1 |
| The owner's own live dsh-projects project ([projects.json](/home/misery7100/.dsh/projects/projects.json)) | 2 concurrent threads, 20 per day, 60 steps per thread |

MacNet finds performance saturating as agents are added ([MacNet](https://arxiv.org/abs/2406.07155)). Google and MIT find returns shrinking once one agent is already strong ([Kim et al.](https://arxiv.org/abs/2512.08296)). Cursor shows that *hierarchy*, not width, is how large fleets scale: a root planner that does no coding, sub-planners that own slices, and workers that report only to their planner ([Cursor](https://cursor.com/blog/self-driving-codebases)).

In sensencajo's hierarchy (human → coordinators → threads → subagents), each edge is limited by something different.

1. **Human → coordinators.** The limit is the human's attention: settling specs and open questions, approving outward actions, and checking behaviour live. It is not code.
2. **Coordinator → threads.** The limit is the coordinator's single context, because every live thread's reports append to it, and the need for consistent decisions. This edge is where the span of about eight belongs.
3. **Thread → subagents.** DSH's own 8-slot pool already caps this edge.

Running every level at its maximum would mean 8 threads × 8 subagents = 64 concurrent workers under one coordinator. That is far more than any test oracle or reviewer can absorb.

For one multi-repo project, **one coordinator with up to about 8 live threads fits; eight coordinators does not**. The coordinator is the single owner of decisions and specs. Two coordinators on one project would recreate Cognition's "conflicting implicit decisions", this time at the planning level ([Cognition 2025](https://cognition.com/blog/dont-build-multi-agents)). Sensencajo also has no channel between coordinators, so the human would become the integration bus. Cognition's manager experiments add a warning: children assume shared state that does not exist ([Cognition 2026](https://cognition.com/blog/multi-agents-working)).

"Eight coordinators" is the right shape for eight *independent* projects, or for workstreams split into separate sensencajo projects with disjoint repositories and no shared interface decisions. There, the human plays Cursor's root planner.

The recommendation:

- one coordinator per project;
- a sensencajo-enforced cap on live threads, defaulting to 5 and topping out at 8, since DSH sets no thread cap of its own;
- threads fan out to subagents only for read-only work;
- the human's "about eight" counts coordinators across projects plus their pending decisions, never diffs.

Start at 3–5 live threads, as Claude Code advises and as the owner's current cap of 2 suggests. Raise the cap only once the ledger and the done gate show threads finishing without rework.

## Specs, tests and a fresh reviewer replace reading diffs

If the human stops reading code, the work that reading did has to move elsewhere. The notes rank the replacements by evidence.

**1. Settled specifications, the strongest lever.** MAST traced about **44% of failures** across 1,600+ multi-agent traces to specification and system design ([MAST](https://arxiv.org/html/2503.13657)):

- step repetition (15.7%);
- unawareness of when to stop (12.4%);
- disobeying the task spec (11.8%).

Cursor found that agents follow initial instructions strictly, good or bad, and an early spec produced an architecture unfit for the goal ([Cursor](https://cursor.com/blog/self-driving-codebases)). Claude Code's advice is to interview the owner, write SPEC.md, and build in a fresh session, so that the same file anchors later review ([Claude Code best practices](https://code.claude.com/docs/en/best-practices)).

Anthropic's own guidance cuts against the owner's premise if taken literally. Tests verify function, but "human review remains crucial for ensuring solutions align with broader system requirements" ([Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)). The reconciliation is to keep human review but move it from diffs to requirements.

Sensencajo is already built this way. Its telltale specs carry graded decision rows: LOCKED rows halt the builder, ASSUMED rows may be departed from with a log entry, and OPEN rows are decided and logged ([spec 0012 decisions.yaml](/home/misery7100/GitLibrary/Misery7100/sensencajo/.telltale/specs/0012-coordinator-preset-in-settings/decisions.yaml)). Phase logs record each departure with its evidence and a proposal. In spec 0012 phase 1, a review found that a coordinator started while the edit awaited the registry slipped past the check. The builder departed from the row, proposed "refuse the whole request, checked last", and the owner settled it by amending the row, without reading the diff ([p1.yaml](/home/misery7100/GitLibrary/Misery7100/sensencajo/.telltale/specs/0012-coordinator-preset-in-settings/phases/p1.yaml)). After each new spec lands, earlier specs are audited against it (commit `050cb7a`). The coordinator should write project specs in the same form: graded rows plus acceptance criteria that the owner settles before any writer thread spawns.

**2. Test commands as an oracle that gates "done".** Carlini's lesson from the C compiler run: the verifier "must be nearly perfect", or agents solve the wrong problem. CI stopped regressions, and a deterministic 1%/10% fast sample served agents that are "time blind" ([Anthropic C compiler](https://www.anthropic.com/engineering/building-c-compiler)). Agentless and Claude 4's parallel runs discard patches that break visible regression tests ([Claude 4](https://www.anthropic.com/news/claude-4)). The swarm orchestrator makes evidence `commands` a mandatory exit-0 gate ([swarm README](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)). In sensencajo, a thread should not count as done until its evidence command exits 0, run by sensencajo rather than self-reported.

**3. A fresh-context reviewer against the spec.** Devin Review sees only the diff, starts clean, and catches about 2 bugs per PR, roughly 58% severe. Its findings are filtered against the writer's instructions to avoid loops ([Cognition](https://cognition.com/blog/multi-agents-working)). Claude Code says a fresh reviewer helps "because it hasn't seen your reasoning". It recommends a read-only reviewer and a review against the spec with "skip style", warning that "A reviewer that's asked to find problems will always find something" ([Claude Code best practices](https://code.claude.com/docs/en/best-practices)). In MAST, adding a verification step gave the largest measured fix, **+15.6%**, and verification failures were about 24% of all failures ([MAST](https://arxiv.org/html/2503.13657)). The reviewer should be an asynchronous gate per deliverable, capped at two rework rounds. Cursor removed its central integrator because it "created more bottlenecks than it solved".

**4. Structured reports.** Deviations and open questions surface in each report rather than hiding in a transcript. This addresses MAST's clarification failures (6.8%) and follows Cursor's handoffs listing "concerns, deviations, findings".

**5. Per-thread metrics, the weakest evidence.** Track test pass on the evidence command, rework rounds, logged deviations (drift), turns, cache-hit ratio and tokens. No source validates these as quality predictors on this workload; they are instrumentation for finding outliers. Anthropic's evaluation advice applies to calibrating them: about 20 real tasks, an LLM judge with a 0–1 score and a pass/fail rubric on the end state. Even so, "human testing still caught issues automation missed" ([Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)).

Automated quality has known ceilings. In Carlini's run, new features often broke existing functionality despite the oracle. Cursor accepts a small constant error rate plus a final fixup pass. Where tests are weak (UI, operations, data migrations), the human should check behaviour live, as the owner already does when marking sensencajo specs implemented.

**The human must still gate** irreversible or outward actions: pushes and merges, releases, database migrations, secrets and credentials, payments, and anything visible outside the machine. DSH supports this in three ways:

- Threads keep the normal approval flow.
- Subagents have approvals pinned to "never", so they cannot perform any approval-gated action at all.
- Model-side schedules require explicit user authorization ([schedule tool README:36-46](/home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-schedule/README.md)).

dsh-projects keeps push, PR and merge behind approvals and off-by-default danger switches ([dsh-projects README](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/README.md)). Expert-orchestrator distrusts approvals relayed by an agent and forbids retrying a refused action through another agent ([SKILL.md §2](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)). Sensencajo's coordinator should never push or merge.

The owner's time then goes where MAST says failures start:

- specs and acceptance criteria;
- settling proposals and open questions;
- live acceptance checks of behaviour;
- one approval per outward action.

## Borrow the protocols from four plugins, not their machinery

| Plugin | Take | Skip |
|---|---|---|
| dsh-expert-orchestrator 3.0.2 | read/write split as "the first dispatch judgment"; scale table (trivial 0, simple 1, medium 2–4, complex ≤8 plus a reviewer); cache-ordered brief (fixed lines first, then goal, context, budget "≤N tool calls", deliverable, definition of done); four-part ≤10-line return; one-shot children; no polling; a reviewer from another domain with ≤2 rework rounds; capped lessons, which fit spec 0011 | the expert roster and packs, gestures, origin-chain and oscillation detectors, the character-count cost estimate, and loading a 234-line skill on every implementing turn ([SKILL.md](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/skills/expert-orchestration/SKILL.md)) |
| dsh-swarm-orchestrator 0.6.40 (not installed; `~/.dsh/storages/swarm` is an empty leftover) | per-role duty table (model, fallback chain, effort ladder); evidence commands that must exit 0; delivering notices with steer while the target is busy; adopting completion reports after a restart; reporting unknown usage as "unknown, never zero" | the 760 KB in-process service, event store, SSE dashboard, and waves of up to 100 agents sharing the host's Node heap; its budgets are advisory only and "all hard budgets are refused" ([swarm README](https://cdn.jsdelivr.net/npm/dsh-swarm-orchestrator@0.6.40/README.md)) |
| @kangyishuai/dsh-projects 0.12.4 | count coordinator spend; re-send missed wakes at startup; caps on concurrent threads, threads per day and steps per thread; flat rules before the model; a coordinator with a minimal tool set; a pause that stops all spend | budgets on `totalTokens`; the approval queue, routines and PR flow; never run it on the same repositories as sensencajo ([dsh-projects README](/home/misery7100/.dsh/profiles/web/node_modules/@kangyishuai/dsh-projects/README.md)) |
| dsh-context 0.95.3 | a cross-check for sensencajo's ledger; under Design A, per-project analytics; the Fleet tab for subagent families | depending on its `/api/dsh-context/*` routes or private price book |

Expert-orchestrator's own A/B test raised accuracy from 86.7% to 93.3%, but the change in cost per solved task was not significant and the confidence interval's lower bound was 0 ([README](/home/misery7100/.dsh/profiles/web/node_modules/dsh-expert-orchestrator/README.md)). That argues for borrowing its rules as text rather than adopting its runtime.

tersio's always-on prompt modes add a fixed cost to every request. Its shell rewriting cut `find` output by 79.5% but raised agentic tokens by 152.3% ([tersio README](/home/misery7100/.dsh/profiles/web/node_modules/@krtclcdy/tersio/README.md)), so keep it out of worker presets. dsh-daemon keeps sessions running across host crashes, which makes restart-safe reports mandatory.

## A ranked roadmap: fourteen changes, preset fixes first

Sizes:

- **XS**: a settings change.
- **S**: one file, or one small spec phase.
- **M**: one spec of one or two phases.
- **L**: a spec of several phases.

The ranking is leverage per unit of effort. None of these levers has been measured on sensencajo itself, so the ledger (rank 6) is what proves or disproves the rest.

| Rank | Change | Size | Depends on | Check live in DSH first |
|---|---|---|---|---|
| 1 | **Fix the presets.** Set global and per-project thread and coordinator presets to `standard`, or patch `expert-orchestrator`'s `tool-subagent` row to `modelSelection: true`, `modelDiscovery: true`, restating the full config | XS | 0009, 0012 (built) | the `subagent` schema shows `provider`/`model`/`reasoning_effort`; `list_subagent_models` answers; a Pro coordinator's child runs on Flash; the per-user `selectedDefault` |
| 2 | **Rewrite the coordinator brief and add a thread preamble.** Spec first: graded rows and acceptance criteria the owner settles before writers spawn. Plus the read/write split, scale table, four-part brief with definition of done and stop conditions, fixed prefix, ~10-line report schema, reviewer gate with ≤2 rework rounds, escalation rule, "never push or merge", no fork, no Teams | S | 1 | the coordinator answers a read-only question through a Flash subagent; it writes a spec and waits for the owner before spawning; a thread's report follows the schema |
| 3 | **Span cap.** Refuse a spawn past N live (unresolved, unarchived) threads per project, default 5, maximum 8; show "live n/N" on the card | XS–S | none | which threads should count as live; the panel shows the count |
| 4 | **Report discipline.** Hold reports while `capacityOf(thread).running > 0`, with a fallback; drop no-news reports; re-send missed reports at startup; choose `steer` or `followup` for a busy coordinator | S | none | what `running` counts at `turn/end`; how `followup` behaves mid-turn |
| 5 | **Done gate.** A per-project and per-spawn evidence command that sensencajo runs in the thread's worktree when the thread claims done; exit code and output tail go in the report; "done" only on exit 0 | S–M | 2, 4 | which host service can run it in the worktree under the sandbox; time limits; a fast test sample for long suites |
| 6 | **Usage ledger and quality metrics (rewrite 0006).** Four token buckets per session, coordinator and subagent descendants included; priced with peak/off-peak; per-thread and per-project cost, cache-hit ratio, output share, evidence pass, rework rounds, deviations and turns in the panel; a usage line in each report | M | none (richer after 5) | whether `deepseek-account` fills `cacheReadTokens` and reasoning tokens; one day's totals against dsh-context and the DeepSeek usage page |
| 7 | **Role presets bundle.** `sensencajo-coordinator` (subagent with `modelSelection`, `allowedAgentPresets: [sensencajo-scout, sensencajo-reviewer]`), `sensencajo-worker`, and read-only `sensencajo-scout` and `sensencajo-reviewer` with no bash, no write tools and no delegation, pinned to Flash; fall back to these instead of the registry default | M | 1, 0009, 0012 | bundle presets install and mount; the scout and reviewer cannot write (no read-only `tool-fs` option was found); threads run in an approval mode where push and network ask the owner |
| 8 | **Per-spawn effort and escalation.** Add `effort` to `sensencajo_spawn_thread`, plus an `escalates` field linking a respawn to the failed thread and its brief | S | 0009; 6 to measure | effort reaches the session; Flash accepts `max` |
| 9 | **`sensencajo_message_thread`.** Coordinator-to-thread follow-up, limited to the project's threads, so rework stays in the thread whose cache is warm | S | 2 | the thread receives it; its next report flows; other sessions are refused |
| 10 | **Budgets.** Soft alert at ~80% of a per-project daily or weekly cost; refuse new spawns at the cap; a per-thread turn warning | S | 6 | none beyond 6 |
| 11 | **One workspace per project (Design A).** `project.home`; header `cwd = home`, then `workingDirectory.set` → `worktrees.create`; `projectForCwd` matches `home`; restore re-sets the cwd; amend 0010 | M–L | 0010; the spike | `set` plus `worktrees.create` from a header `cwd` that is not a repository; the sidebar shows the thread under `home`; dsh-context groups the project; a resumed thread lands in its repository |
| 12 | **Off-peak batches.** A "start off-peak" spawn option delivered through `ctx.schedule` | S–M | 6, 10 | delivery reaches the coordinator; timing against the UTC peak windows |
| 13 | **Best-of-N.** N threads on one brief, filtered by the done gate, picked by a reviewer subagent, losers archived | M | 3, 5, 7, 9, 10 | a reviewer subagent can read another thread's worktree under the sandbox |
| 14 | **Swarm mode.** Coordinator partitions work into disjoint files; N threads off-peak; a judge per cycle; a fixup pass; a hard spend cap. Defer, and prefer this to installing dsh-swarm-orchestrator | L | 3, 5, 6, 10, 12, 13 | DeepSeek concurrency headroom (2,500 Flash, 500 Pro); disk and git load from many worktrees |

Left out on purpose:

- learned or commercial routers;
- switching models mid-thread;
- messaging between threads;
- Agent Teams;
- the expert roster;
- the swarm event store;
- tersio modes as a default;
- multiple coordinators for one project;
- any budget measured in `totalTokens`.

## Conclusion

Sensencajo's binding constraints are not model prices. In order, they are preset correctness, the coordinator's context, and the owner's attention. The team-lead model moves that attention from diffs to decisions. It works only if each decision is written down where an agent can be held to it: a graded spec row, an acceptance criterion, an evidence command. Telltale already gives sensencajo that discipline for its own development. The next step is to make the coordinator produce the same artifacts for every project it runs, so the owner can settle rows and approve pushes without reading code.

The most expensive behaviour today is invisible: Pro sessions quietly spawning Pro children, and worker threads told to delegate their own writing. On DeepSeek's cache pricing, subagents earn their place by keeping noise out of the coordinator, not by being cheap. The span of about eight is a starting cap to check against the ledger, not a law. Until a week of per-thread data on token buckets, evidence passes and rework rounds exists, every claimed saving here is borrowed from other harnesses.
