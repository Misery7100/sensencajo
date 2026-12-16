# DSH native delegation primitives (DSH 0.3.0-rc.2) and how sensencajo should use them

Sources are local files only. Path roots used in citations:
`DOCS` = /home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/docs ·
`PKG` = /home/misery7100/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai ·
`SNC` = /home/misery7100/GitLibrary/Misery7100/sensencajo ·
`PROFILE` = /home/misery7100/.dsh/profiles/web (the owner's live Web profile).
Citations are `path:line`. Every line number was checked against the installed files on 2026-12-16. Nothing was run against a live DSH.

## Q1. What do dsh-subagent*, dsh-agent-team, dsh-tool-agent-team and dsh-tool-subagent-control provide, and what does the model see?

### Takeaway
DSH has one subagent runtime, `ctx.subagents` from dsh-subagent, that hosts named providers. There are two in-process "continuable" providers: `spawn` (the child starts with an empty conversation) and `fork` (the child starts with the parent's completed turns). There are also one-shot external providers: ACP, DSH SDK, Codex and Claude Code. Models reach the runtime through these tools: `subagent`, `subagent_fork`, `list_subagent_models`, `send_message`, `list_agents`, `wait_agent` and `workflow`. `interrupt_agent` is turned off in every shipped configuration. Team mode, which each session switches on separately, adds four `team_task_*` tools over a shared task board.

A top-level session and its children form one "subagent tree". The tree has a capacity pool, 8 children by default, and a depth cap, 1 by default. Children report back through a user-role completion notice. They run with approvals pinned to "never", they share the parent's checkout, and they appear only in the Session panel, not in the sidebar. Cross-session messaging (`session_send_message`) is a separate, disabled-by-default tool for ordinary sessions only.

### Cited Findings
**Runtime and providers**
- Delegation is composed from three parts: the service (`@deepseek-ai/dsh-subagent`), a provider (`dsh-subagent-spawn-in-process` or `-fork-in-process`) and the model-facing tool (`dsh-tool-subagent`, config `provider`, `toolName`). Mounting the service alone enables no delegation — `PKG/dsh-subagent/README.md:34-45`.
- Local spawn and fork children keep durable sessions and can receive later messages. ACP, DSH SDK, Codex and Claude Code execute once — `PKG/dsh-subagent/README.md:12`; `DOCS/subsystems/subagent.md:335`.
- The provider contract declares `capabilities {agentOptions, agentPreset, outputSchema, depthLimit}`, `inheritsParentContext`, optional `agentRouteDefaults`, `continuable: true` or `start()` — `DOCS/subsystems/subagent.md:30-36, 346-384`.
- `ctx.subagents.startActivation(spec)` takes `provider, label, name?, childId?, prompt, parent (Agent), signal, delivery: 'parent'|'caller', cwd?, agentPreset?, agentOptions?, outputSchema?, maxDepth?`. It returns `{childId, name, messageId?, result: Promise<SubagentResult>, dispose()}` — `DOCS/subsystems/subagent.md:41-135, 457-469`.
- `cwd` is chosen by the host. A relative path resolves against the parent's directory. "The model-facing delegation tools pass no directory." Local child sessions keep the parent's original project — `DOCS/subsystems/subagent.md:11`; `PKG/dsh-tool-subagent/README.md:28`.
- `SubagentResult` = `{output (last non-empty assistant message), structured?, diagnostic? (≤4096 bytes), stopReason: completed|aborted|error|max-tokens|refusal}` — `DOCS/subsystems/subagent.md:255-303`.
- Events: `subagent/start` (`ctx.agents.get(info.id)` resolves during it) and `subagent/end`. Both are scoped to the tree root and are observe-only — `DOCS/subsystems/subagent.md:670-740`; `PKG/dsh-subagent/README.md:270`.

**The `subagent` / `subagent_fork` tool (dsh-tool-subagent)**
- Base schema: `description` (3-5 words, required), `name` (optional; 1–32 chars `[a-z0-9-]`, starts with a letter, not `lead`; defaults `agent-1…`) and `prompt` (required) — `DOCS/tool-catalog.md:2544-2572`; naming rules in `PKG/dsh-subagent/README.md:70-72`.
- Tool config: `provider`, `toolName`, `modelSelection` (adds `provider`, `model` and `reasoning_effort` fields), `modelDiscovery` (registers `list_subagent_models`), `agentOptions` (child `provider/model/reasoningEffort/maxTokens` defaults), `agentPreset` (default child preset, spawn only), `allowedAgentPresets` (exposes an `agent_preset` enum) and `maxDepth` (`0` forbids delegation; `'provider-managed'`) — `PKG/dsh-tool-subagent/README.md:45-54`; schema in `PKG/dsh-tool-subagent/src/index.ts:47-66`.
- A call returns `started subagent <name>` immediately and does not wait. The runtime delivers a completion notice if the caller is still online — `PKG/dsh-tool-subagent/README.md:60-62, 212-214`.
- Tool wording depends on the provider. Spawn says "does not share this conversation's context, so include everything it needs". Fork says "It already sees this conversation's completed turns … state only what is new" — `PKG/dsh-tool-subagent/src/index.ts:120-145`.
- A shared `tool:subagent` system-prompt section tells the model to "start independent delegations … together", that the concurrency limit is N, and to "end your turn instead of sleeping or polling; the next result starts a new turn". It adds a rule that the integrating agent must review the final diff — `PKG/dsh-tool-subagent/README.md:172-180`; `PKG/dsh-tool-subagent/src/index.ts:221-227`.

**Shipped compositions**
- The `standard`, `ptc` and `cordis` presets each carry a `delegation` group:
  - `tool-subagent-control` with `interrupt: false`;
  - `subagent` (spawn, `modelSelection: true`, `modelDiscovery: true`);
  - `subagent_fork` (fork, no model selection);
  - `workflow-ptc` (provider spawn) and `tool-workflow`, both disabled in `ptc`.
  — `PKG/dsh-web-app/presets/standard.patch.yml:86-113`; `PKG/dsh-web-app/presets/ptc.patch.yml:86-115`; `PKG/dsh-web-app/presets/cordis.patch.yml:82-108`.
- The `chat` and `minimal` presets have no delegation group — `PKG/dsh-web-app/presets/chat.patch.yml`, `PKG/dsh-web-app/presets/minimal.patch.yml` (row ids only: persona, tools, compaction).
- The base bundle mounts the service, spawn, fork, agent-team, tool-agent-team and the tool rows at host level — `PKG/dsh-base/cordis.patch.yml:384-426`. The Web bundle disables the host-level tool rows ("Presets select the delegation tools visible to each Agent") and enables the preset registry with `default: standard` — `PKG/dsh-web-app/cordis.patch.yml:680-714`.
- Interrupt is off in built-ins: "The base bundle and the Web standard, cordis, and ptc presets now set `config.interrupt: false`" — `DOCS/upgrade-guide/v0.2.2-rc.1/subagent-interrupt-default/guide.md`.

**Control tools (dsh-tool-subagent-control)**
- `send_message(agent, message)`: the target is in the same tree, named `lead`, by full path (`reviewer/checker`) or by Session id. A running target gets Steer input; an idle one starts a turn; a cold one is resumed. The call returns only inbox acceptance, never a reply — `PKG/dsh-tool-subagent-control/README.md:45-47, 201`.
- `interrupt_agent(agent)` stops only the target's current turn. Queued messages stay parked and descendants keep running — `PKG/dsh-tool-subagent-control/README.md:49-51`.
- `wait_agent(timeout_ms)` waits for the caller's next-step inbox. Default 30000 ms, range 10000–3600000. It returns only `{timedOut}` — `PKG/dsh-tool-subagent-control/README.md:56`.
- `list_agents` returns `{running, limit, agents[{name,status,description}]}`, where status is `running` or `inactive` — `PKG/dsh-tool-subagent-control/README.md:60-62`; `DOCS/upgrade-guide/v0.2.2-rc.5/list-agents-capacity/guide.md`.
- Every member gets `subagent:identity` runtime context. A child is told: "When you finish, use send_message to send a self-contained result to the agent that delegated you" — `PKG/dsh-tool-subagent-control/README.md:130-142`.

**Continuation, capacity, depth, permissions**
- A local child has a durable Session and at most one live activation. The manager handles cold resume and child-first disposal — `DOCS/subsystems/subagent.md:152`.
- Capacity: `maxActiveSubagents` defaults to 8 per tree. The root uses no slot. When full, creation fails with `ACTIVATION_LIMIT_REACHED`; admission does not queue. "Slots are process-local and do not constrain cumulative Session history or token usage." — `PKG/dsh-subagent/README.md:51-59`; code default in `PKG/dsh-subagent/src/index.ts:200`.
- Depth: the `subagent.maxDepth` Host setting defaults to `1` (direct children only) and is edited on **Plugins → Subagent** — `PKG/dsh-subagent/README.md:47-49`; `PKG/dsh-subagent/src/index.ts:199`.
- Delegated permissions: the child inherits the parent's explicit sandbox override and its Auto or Full-access preset. Its approval policy is pinned to `'never'`, so "its asks are rejected deterministically" — `PKG/dsh-subagent/src/child-agent.ts:216-250`. The child's prompt says "operations that require approval are rejected automatically" — `PKG/dsh-subagent/README.md:244`.
- Schedule tools refuse delegated subagents with `subagent_session` ("A delegated subagent cannot use scheduled tasks") — `PKG/dsh-tool-schedule/src/index.ts:298-314`.
- Residency is process-local. "No replay of accepted-but-unlogged messages." A notice "does not restore an offline parent" — `PKG/dsh-subagent/README.md:205, 268-269`.

**Agent Teams (dsh-agent-team + dsh-tool-agent-team)**
- Team mode adds "a durable shared task board to an existing subagent tree … Members share one checkout" — `PKG/dsh-agent-team/README.md:12`.
- It is off for new Sessions and switched on per root Session through **Use Agent Teams** in the model and reasoning menu. `defaultEnabled: true` switches it on for new roots — `PKG/dsh-agent-team/README.md:28-30`.
- Tools: `team_task_create`, `team_task_list`, `team_task_get` and `team_task_update`. Tasks have deps, compare-and-set revisions, claim, complete, release and reopen. Only the root reassigns. `write_scopes` are advisory — `PKG/dsh-tool-agent-team/README.md:53-61`; `PKG/dsh-agent-team/README.md:73-77`.
- Limits: Team "does not create isolated working directories, coordinate across processes, or automatically release task owners". Worktree isolation is only an "undecided direction" — `PKG/dsh-agent-team/README.md:38, 201, 214`.
- The `team:policy` system-prompt section is "a fixed cost on every request of every Team member", and its text says members share one working directory — `PKG/dsh-tool-agent-team/README.md:128-137`.

**Workflow, Ralph, Goal**
- The `workflow` tool runs model-written JavaScript with `agent(prompt, opts)`, `parallel()`, `pipeline()`, `phase()` and `log()`. It is meant "only when the user explicitly requests a workflow". It blocks in the foreground, or `run_in_background: true` returns a job id — `PKG/dsh-tool-workflow/README.md:12`; `PKG/dsh-workflow/README.md:36`.
- `agent()` sends "its prompt verbatim and optional model or structured-output schema" — `PKG/dsh-workflow-ptc/README.md:123`.
- Workflow children are kept out of the parent's subagent catalog and send no notices — `PKG/dsh-workflow-ptc/README.md:53`.
- `maxConcurrentAgents` is set by CPU count by default — `PKG/dsh-workflow-ptc/README.md:42`.
- Plugins can start a workflow with `ctx.workflowEngine.start({script, meta, args?, parent, signal?})` — `PKG/dsh-workflow/README.md:51`.
- "No token-budget vocabulary" — `PKG/dsh-workflow/README.md:129`.
- `ralph` runs fresh agents in rounds, only on explicit human request — `PKG/dsh-tool-ralph/README.md:12`. `dsh-goal` is one persistent objective with automatic continuation, round cap 256 — `PKG/dsh-goal/README.md:12`.
- The tool catalog lists `subagent_oar` (external Codex or Claude runtimes) — `DOCS/tool-catalog.md:2475-2518` — but no `dsh-experimental-tool-subagent-oar` package is present in this install (`ls PKG`).

**Session messaging (outside the tree)**
- `session_send_message(session_id, message)` from dsh-tool-session-control reaches "another ordinary Session" in any workspace or directory. It never waits for a reply. Subagent targets are refused (`SESSION_MESSAGE_SUBAGENT_OWNED`). The recipient sees `Session <id> sent a message:` — `PKG/dsh-tool-session-control/README.md:12-45`.
- It is disabled by default in the Web bundle — `PKG/dsh-web-app/cordis.patch.yml:132-136`. The owner's profile does not enable it (no `tool-session-control` row in `PROFILE/cordis.patch.yml`).

**UI visibility**
- Subagents appear only in the Session panel's **Subagents** section and the breadcrumb switcher. That view shows activity, token usage and duration, supports follow-up prompts and Stop, and "the ordinary sidebar omits subagent conversations" — `PKG/dsh-client-ui-subagent/README.md:12, 44, 76`.
- Team tasks render in `dsh-client-ui-agent-team`, mounted at `PKG/dsh-web-app/cordis.patch.yml:499-503`.

### Inferences
- Every coordinator and thread whose preset carries the delegation group can already delegate: `standard`, `ptc`, `cordis`, and the owner's default `expert-orchestrator` (see Q2). Sensencajo does not need to build subagent spawning. It needs to decide which preset and tools each role gets.
- Each sensencajo thread is created by `ctx.agents.create` (`SNC/index.js:471`). It is therefore an "ordinary" agent and the root of its own subagent tree, because `rootOf` resolves ordinary agents to themselves (`PKG/dsh-subagent/README.md:65`). So:
  - every thread has its own pool of 8 children and its own `lead`;
  - the coordinator and threads cannot share a Team board, `send_message` or `list_agents`.
- With the default `maxDepth: 1`, coordinator → subagent → subagent is blocked. Coordinator → thread → subagent works, because a thread is depth 0. So threads are the way to reach a third level without raising `maxDepth`.

### Gaps
- Behaviour of the external providers (ACP, Codex, Claude Code) was not traced; none is mounted in the shipped Web presets.
- I did not check whether a subagent child joins the parent's DSH workspace. A comment mentions "subagent-fork Workspace inheritance" (`PKG/dsh-base/cordis.patch.yml:160`), but no contract was found.

## Q2. How are subagent models selected? Can a parent pick a cheaper model per child? How does reasoning effort work?

### Takeaway
A child's model is fixed at creation, in this order:
1. A route the model names in the call. This needs `modelSelection: true` on the tool and must be in the live Host allowlist.
2. Otherwise, provider or tool `agentOptions` defaults.
3. Otherwise, the Host `defaultModel`. It applies only on tools with `modelSelection`.
4. Otherwise, the parent's current model and effort.

So yes, a parent can choose a cheaper model per child, and an operator can make cheap the default.

The owner's profile already allows `deepseek-flash` and `deepseek-v4-pro` and sets the default to flash. However, the owner's default preset, `expert-orchestrator` 3.0.2, configures its `subagent` row with keys that DSH 0.3.0-rc.2 does not read. That likely disables route selection and the flash default for coordinators and threads on that preset.

Reasoning effort is valid only together with an explicit provider and model. Omitting it gives the model's own default; for DeepSeek the options are off, low, high and max, default high. Fork tools never expose model selection, to protect KV-cache reuse.

### Cited Findings
- The Host setting `subagent-model-selection` has three fields: `enabled` (default false), `allowedModels[]` and `defaultModel`. It is read live: "an edit applies to the next delegation in every Session" — `PKG/dsh-tool-subagent/src/model-selection-settings.ts:24-38, 53-59`; `DOCS/upgrade-guide/v0.2.2-rc.3/subagent-model-selection-live-setting/guide.md`; UI in `PKG/dsh-client-ui-settings-subagent/README.md:28-32`.
- When the setting is disabled, explicit selection allows "only the parent Agent's current effective provider/model and its supported efforts" — `PKG/dsh-tool-subagent/README.md:77`.
- `defaultModel` "replaces parent inheritance for a call without route fields on a model-selectable delegation tool … tool-configured or provider-owned route defaults take precedence; tools without modelSelection ignore it" — `PKG/dsh-tool-subagent/README.md:79`. Code: `settingsDefaultRoute` requires `modelSelectionEnabled` and no configured provider or model — `PKG/dsh-tool-subagent/src/index.ts:200-207`.
- `modelSelectionEnabled = config.modelSelection === true` — `PKG/dsh-tool-subagent/src/index.ts:167`.
- Effort: "`reasoning_effort` requires both fields in the same call. An effort-only call rejects." An explicit pair without effort "clears configured and inherited effort … so the selected model resolves its default" — `PKG/dsh-tool-subagent/README.md:81`; `DOCS/upgrade-guide/v0.2.2-alpha.2/subagent-explicit-reasoning/guide.md`. A settings default route also clears effort (`PKG/dsh-tool-subagent/src/index.ts:306-309`).
- Spawn defaults: the child "inherits the parent's working directory, session lineage, provider, model, reasoning effort, and output-token limit unless `agentOptions` overrides them" — `PKG/dsh-subagent-spawn-in-process/README.md:12`. "A local child captures its creator's `agent.model.current()` choice once … Later creator selections do not change the child" — `PKG/dsh-subagent/README.md:81`.
- After creation: `ctx.subagents.selectModel(childId, selection, authority, signal)` (live ancestor or user) and the Remote `selectModelByUser` change a continuable child's model for later steps without touching user defaults — `DOCS/subsystems/subagent.md:553-566, 628-639`; `PKG/dsh-subagent/README.md:85-87`.
- `list_subagent_models` with no args lists authorized providers; with `provider`, its models; with `provider+model`, the efforts — `DOCS/tool-catalog.md:2522-2542`.
- Fork restriction: "Shipped fork tools do not expose child LLM route selection — they inherit the parent's provider and model so the copied history remains eligible for KV Cache reuse" — `PKG/dsh-subagent-fork-in-process/README.md:144`.
- DeepSeek efforts are `off | low | high | max`, default `high`. `off` sends `thinking.type: disabled` — `PKG/dsh-llm-deepseek/README.md:59, 111`.
- Owner's profile:
  - `subagent-model-selection-settings` `enabled: true`, `allowedModels` `deepseek-account/deepseek-flash` and `deepseek-account/deepseek-v4-pro`, `defaultModel` `deepseek-account/deepseek-flash`;
  - `agent-default-model` `deepseek-account/deepseek-flash`;
  - preset registry `default: expert-orchestrator`.
  — `PROFILE/cordis.patch.yml:12-32`.
- The owner's default preset `expert-orchestrator` (package `dsh-expert-orchestrator` 3.0.2) configures `subagent` with `modelSelectionSettings: true`, `backgroundMode: continuable` and `maxDepth: 1`, and `subagent_fork` with `backgroundMode` — `PROFILE/node_modules/dsh-expert-orchestrator/cordis.patch.yml:206-221`. Neither `modelSelectionSettings` nor `backgroundMode` is a field of the 0.3.0-rc.2 tool Config (`PKG/dsh-tool-subagent/src/index.ts:47-66`).
- Docs versus code disagreement: the tool catalog still says "The Host settings service records authorization for each new top-level Session; child Sessions inherit it. Without a recorded policy, discovery and explicit selection permit only the current parent route" — `DOCS/tool-catalog.md:48, 2574`. The v0.2.2-rc.3 upgrade guide says the opposite: no recorded policy, a live read, and earlier events ignored. So does the code at `PKG/dsh-tool-subagent/src/model-selection-settings.ts:53-59`. Trust the code.
- Workflow `agent()` takes an optional model per child — `PKG/dsh-workflow-ptc/README.md:123`.

### Inferences
- **Likely live misconfiguration.** On the `expert-orchestrator` preset, `config.modelSelection` is undefined, so the `subagent` tool shows no `provider`, `model` or `reasoning_effort` fields and ignores the Host flash `defaultModel`. Children would inherit the parent's model: a coordinator on `deepseek-v4-pro` spawns pro children. If Schemastery instead rejects unknown keys, the row fails to load and there is no `subagent` tool at all. A live check is needed: open a coordinator on that preset, look at the `subagent` schema, or call `list_subagent_models`. The fix is the documented key `modelSelection: true`, plus `modelDiscovery: true` on one instance.
- **Cheapest knobs, in order:**
  - Host `defaultModel` = flash, already set, so delegation is cheap by default.
  - Presets whose `subagent` row has `modelSelection: true`, so the coordinator can escalate one child to `deepseek-v4-pro` with an explicit `reasoning_effort` only when needed.
  - A second named delegation tool in a sensencajo preset with `agentOptions: {provider, model, reasoningEffort: low}`, for a "cheap scout" tool whose model the coordinator cannot override.
- Route authorization lives in the tool layer, which reads the Host allowlist (`PKG/dsh-tool-subagent/src/index.ts:300-305`). `startActivation` itself only validates the route against the LLM adapter (`PKG/dsh-subagent/README.md:81`). A sensencajo-owned tool calling `ctx.subagents.startActivation` can therefore apply a project-level model policy, but it must enforce any allowlist itself.
- `sensencajo_spawn_thread` routes provider and model but always uses the model's default effort (`reasoningEffort: ''` at `SNC/index.js:457`). Subagent route fields can carry an explicit effort per child.

### Gaps
- Not verified live: whether Schemastery strips or rejects the unknown keys in the expert-orchestrator rows. The installed Schemastery source was not traced.
- No local per-token price list for `deepseek-flash` and `deepseek-v4-pro` was found (see Q7).

## Q3. Do subagents share the parent's prompt cache or context? Is a fork a copy, and what does it cost?

### Takeaway
A spawn child shares nothing with its parent's conversation and has its own KV cache. It pays for its own system prompt, its tool schemas and the task.

A fork child gets a one-time copy of the parent's completed turns at fork time, without the in-flight turn. That history is billed again as input in the child's requests. It can be served from the provider prefix cache only if the child keeps the same provider and model, and that is why shipped fork tools disable model selection.

The parent pays only for its start call, a short acknowledgement and the completion notice holding the child's final text. Children's transcripts and tool output never enter the parent.

### Cited Findings
- Spawn: "The child pays for a new independent context and history, and no parent-history token is duplicated. The preset's prompt and tools determine repeated prompt, schema, and generated SDK costs." "The child's request cache is independent of the parent's" — `PKG/dsh-subagent-spawn-in-process/README.md:113-117`.
- Fork: "seeds each child with the parent's completed conversation turns … none of the in-flight one … The seed is a one-time snapshot taken at fork time: later parent turns never reach the child" — `PKG/dsh-subagent-fork-in-process/README.md:12`.
- Fork cost: "Forking duplicates retained completed history into the child's request." "The child may reuse the inherited byte-identical prefix under the same provider and model. Structured output, generated-SDK, route changes, or historical descriptor overrides on cold resume can invalidate reuse" — `PKG/dsh-subagent-fork-in-process/README.md:115-119`.
- A fork copies conversation only: "the child still gets a fresh tool scope and none of the parent's authority". A fork joins the parent's preset revision and cannot pick another preset — `PKG/dsh-subagent-fork-in-process/README.md` ("When to choose it"); `PKG/dsh-subagent/README.md:76`.
- Parent side: "Parent input grows by one data-dependent result, retained until compaction" — `PKG/dsh-subagent-spawn-in-process/README.md` (Parent tool result section).
- The notice contains only the child's final non-empty text blocks, with no reasoning or tool output, plus `Structured result: <JSON>` and a safe diagnostic. "Reaching an idle parent starts one independent model request" — `PKG/dsh-subagent/README.md:205-213`.
- The child is told "the parent does not receive your full transcript, tool output, or reasoning" — `PKG/dsh-subagent/README.md:224`.
- Fixed per-child overhead:
  - one return-guidance block in the initial task;
  - one delegation-scope statement in runtime context;
  - one identity entry.
  — `PKG/dsh-subagent/README.md:219-253`; `PKG/dsh-tool-subagent-control/README.md:146`.
- Parent-side fixed overhead: the delegation tool schemas plus the two-paragraph `tool:subagent` section on every parent request — `PKG/dsh-tool-subagent/README.md:148, 184`.
- Team mode adds the `team:policy` section and four schemas on every member's request. It is cache-stable but a fixed cost — `PKG/dsh-tool-agent-team/README.md:137-151`.
- Structured output: `outputSchema` adds a child-only `structured_output` tool. The value comes back as `SubagentResult.structured` — `DOCS/subsystems/subagent.md:122-127`; `PKG/dsh-subagent/README.md:135`.

### Inferences
- From a long-lived coordinator, `subagent_fork` re-bills the coordinator's whole completed history on each fork's first request. That cost grows with coordinator age, and only the cache-hit discount offsets it. Coordinators should prefer `subagent` (spawn) with a self-contained prompt. Use fork only when the task truly needs the conversation, for example "critique the plan we just discussed".
- A spawn child on the same preset as the parent pays the same fixed preset prompt and tool cost on each request as a sensencajo thread on that preset. Choosing a subagent over a thread saves on model choice (flash default) and on context (the parent gets only the final answer). It does not save on per-request preset overhead. A slimmer preset for children (fewer tools and skills) is the per-request lever (see Q4).

### Gaps
- DeepSeek prefix-cache pricing (cache-hit versus miss rates) is not in the installed docs; nothing beyond the KV-cache wording was found locally.

## Q4. How do agent presets work: registry, composition, built-ins? How can a preset restrict tools, add skills and set a model?

### Takeaway
A preset is a named list of Cordis plugins: a `@deepseek-ai/dsh-agent-preset` row with `id`, `plugins`, `name`, `description` and `order`. It defines everything a session's agent sees: persona, tools, skills and prompt sections. The registry chooses a default and locks a session's preset at its first turn.

A preset has no model field. A model reaches a preset indirectly, through a delegation-tool row inside it (`agentOptions` for its children), or through the session's own model selection.

Tool restriction is done by composition: leave plugins out. The per-child `toolFilter` and `persona` options were removed. Only spawn children can use a preset other than their parent's, through `agentPreset` or `allowedAgentPresets` on the tool. The shipped presets do not configure that.

### Cited Findings
- Declaration fields are `id` (required), `plugins` (required), `name`, `description` and `order`. Edits affect agents created later — `PKG/dsh-agent-preset/README.md:12, 40-46`.
- Registry: `default` gives the preset id used when none is requested. A user's `selectedDefault` overrides it for new sessions. Definitions are ordinary plugin rows; there is no directory scanning — `PKG/dsh-agent-preset-registry/README.md:28-40`.
- Lock rule: a Session's preset can change only while no turn has run under its recorded preset; otherwise `agent-preset/locked`. Changing preset on a session with turns replaces its system prompt and tools, so there is no cache reuse — `PKG/dsh-agent-preset-registry/README.md:62, 95`.
- "Presets are not security sandboxes: YAML and plugins can execute Host code. A user override replaces the complete child list" — `PKG/dsh-agent-preset-registry/README.md:101`.
- Creating a preset: write a bundle (`package.json` with `dsh.bundle.patch` and a `cordis.patch.yml` with `- insert: [ {id: preset-<id>, name: '@deepseek-ai/dsh-agent-preset', config: {id, name, description, order, plugins}} ]`) and install it with `plugin_manager action: install_bundle`. To override a shipped preset, patch by row id `preset-standard` and restate the whole config — `PKG/dsh-agent-preset/skills/dsh-doc/references/compositions.md:9-60`.
- Placement rule: host plugins supply shared services, including "model routes, and subagent backends". Preset plugins contribute "scoped tools, persona, prompt sections, and policies" — `PKG/dsh-agent-preset/skills/dsh-doc/references/compositions.md:73`.
- Built-in Web presets: `standard` (order 1), `chat` (2), `ptc` (3), `minimal` (4) and `cordis` (5) — `PKG/dsh-agent-preset/skills/dsh-doc/references/compositions.md:7`; files under `PKG/dsh-web-app/presets/`.
  - `standard` mounts persona ("You are a coding agent powered by the {{model}} model."), agent-instructions, time-context, bash/pwsh, fs, fs-search, jobs, schedule, `skill-filesystem` (with `customSkillDirs`), skill tool, goal, plan-mode, compaction with a tool-result pruner, the delegation group, ask-user, todo, web, cordis, present, document and plugin-manager — `PKG/dsh-web-app/presets/standard.patch.yml:4-136`.
  - `chat` is persona, latest-reminder, web and compaction only.
  - `minimal` is persona, fs, compaction and a persistent shell, with no schedule, as `PKG/dsh-tool-schedule/README.md` notes.
- Skills enter through the `skill-filesystem` plugin's `customSkillDirs` plus `tool-skill` — `PKG/dsh-web-app/presets/standard.patch.yml:37-43`.
- Child presets: "In-process spawn accepts an independent `agentPreset`; fork and external backends reject this option. Without a selection, a local child joins the parent's current preset revision" — `PKG/dsh-subagent/README.md:74-76`.
- The tool's `allowedAgentPresets` exposes an `agent_preset` enum of ids only, without descriptions ("Use ids that convey each candidate's purpose") — `PKG/dsh-tool-subagent/README.md:66-73, 246`.
- `persona` and `toolFilter` were removed from the subagent tool: "Presets select plugin compositions; there is no replacement per-child tool-name filter" — `DOCS/upgrade-guide/v0.2.1-alpha.1/subagent-preset-composition/guide.md`.
- Cold resume of a child re-mounts its saved preset id under the current definition — `PKG/dsh-subagent/README.md:150-154`.
- Sensencajo already composes sessions this way: `agentPresets.resolve(id)` and then `presets.mount(agentCtx, preset)` in `setup`, with `meta.agentPreset`; and `agent.model.select(...)` for the model — `SNC/index.js:422-441`.

### Inferences
- Sensencajo can ship role presets in a bundle without touching DSH: for example `sensencajo-coordinator`, `sensencajo-thread` and `sensencajo-scout`.
  - The coordinator preset would carry a `subagent` row with `modelSelection: true`, `allowedAgentPresets: [sensencajo-scout, sensencajo-reviewer]` and possibly `agentPreset: sensencajo-scout`.
  - The scout preset would be read-mostly: fs, fs-search, web, no bash and no delegation group, so it also cannot recurse.
  - A row `agentOptions: {provider: deepseek-account, model: deepseek-flash, reasoningEffort: low}` pins the scout's model.

  That gives the coordinator cheap, restricted subagents with no new runtime code.
- Spec 0009 already routes a preset per thread, so the same preset roster serves threads and subagents. Note that `agent_preset` choices carry no descriptions in the subagent tool (ids only), while `sensencajo_spawn_thread` lists descriptions (`SNC/index.js:591-600`).

### Gaps
- No documented option makes `tool-fs` read-only within a preset. Write restriction for a "scout" preset relies on leaving out write-capable plugins, or on the sandbox mode the child inherits. I did not check whether `tool-fs` can be configured read-only.

## Q5. What do dsh-schedule and jobs offer for background or recurring work?

### Takeaway
Schedule is a host-wide durable task store. It supports seven timing kinds: after, at, every, daily, weekly, cron and rrule. Delivery can go to an existing session, to one reused new session (`new_once`), or to a new session each time (`new`, with optional `cwd` and `agentPreset`). A host API (`ctx.schedule`) and four model tools manage it.

The model tools require explicit user authorization and are refused to delegated subagents. Delivery only acknowledges an inbox write.

Jobs are per-session background executions: shell or PTY, and background workflows. They come with `job_output`, `job_list` and `job_kill`, and completion notices can wake an idle owner. Neither primitive has a token budget.

### Cited Findings
- Schedule timings, targets and API:
  - `create`, `list`, `catalog`, `view`, `history`, `edit`, `deleteInactive`, `run` and `deliveryLimits`;
  - `submit(id, candidate)` for event-driven sources.
  — `DOCS/subsystems/schedule.md:5-11, 85-109`.
- Target `session` "checks … that it exists, is not archived, and is not a delegated child". "Creation values `cwd` and `agentPreset` are optional and use Host defaults. A created Session joins the Workspace registered at its directory" — `DOCS/subsystems/schedule.md:89-93`.
- Spacing: at least 60 s between deliveries per task. A reused-session task "hold[s] its execution slot until the target Agent becomes idle; intervening occurrences coalesce". "The Host must be running" — `DOCS/subsystems/schedule.md:136-140`.
- Model tools: `schedule_create(title, prompt, rrule, target)`, `schedule_list`, `schedule_view` and `schedule_edit`. Targets are `this_session`, `new_once` and `new`. A shared prompt section "requires explicit user authorization to create or modify tasks" — `PKG/dsh-tool-schedule/README.md:36-46`.
- Subagents are refused — `PKG/dsh-tool-schedule/src/index.ts:298-314`. Schedule is mounted host-side in Web (`PKG/dsh-web-app/cordis.patch.yml:153-154`); the tool is mounted in standard, ptc and cordis.
- Jobs: "Ownership is scoped to the agent session … completion arrives as an in-session notice without polling" — `PKG/dsh-jobs/README.md:12`.
- Job completion notices inline up to 2048 bytes. An idle owner "is woken with a follow-up turn". `maxConsecutiveWakes` caps self-exciting chains, and `completionDelivery: quiet` disables waking — `PKG/dsh-tool-jobs/README.md:42-60`.
- `job_output` on a subagent-backed job carries "a subagent's answer" — `PKG/dsh-tool-jobs/README.md:32`.
- `dsh-api-job-controller` is the human-side view: `job.list`, `job.follow` and `job.kill` over Remote. It "touch[es] neither the model's consuming cursor nor its completion notices" — `PKG/dsh-api-job-controller/README.md` (Summary).
- Archive integration: archiving stops a session's running turn, jobs, subagent descendants and schedule reminders through Workspace archive admission — `PKG/dsh-api-session-controller/README.md:83`.

### Inferences
- Recurring project upkeep, such as a nightly CI or PR sweep or a weekly memory condense, fits Schedule better than a sensencajo timer. Sensencajo can call `ctx.schedule.create` with target `session` = the coordinator. The coordinator is a top-level session, so it qualifies. Alternatively it can use `new` with `cwd` set to a project dir and `agentPreset` set to a cheap preset, to start a disposable session per run.
- Because model-side `schedule_*` needs explicit user authorization, a coordinator should only create schedules when the owner asks. Sensencajo-driven host calls avoid that prompt and are under plugin control.
- A coordinator subagent can never own a schedule. Any recurring work must belong to the coordinator session or to a thread.

### Gaps
- I did not check whether `ctx.schedule` reports per-delivery usage or cost. Its receipts carry only `scheduledAt`, `deliveredAt`, `messageId` and `targetSessionId` (`DOCS/subsystems/schedule.md`, "Saved delivery records").

## Q6. What can a plugin (host ctx) call, and which of these should sensencajo use?

### Takeaway
A host plugin can call the following, all documented:
- `ctx.subagents`: `startActivation` with a host-chosen `cwd`, `agentPreset`, `agentOptions`, `outputSchema`, `delivery`, `maxDepth` and `name`; plus `sendMessage`, `interrupt`, `selectModel`, `listDescendants`, `capacityOf`, `rootOf`, `namesOf`, `resolveName`, `waitForTreeWork` and `drainDescendants`;
- `ctx.workflowEngine.start`;
- `ctx.schedule`;
- `ctx.agents` create, resume and createFromData, with `seed` and `setup`;
- `ctx.sessionController` (`resolveAgent`, create, fork);
- `ctx.worktrees.create(agent)`;
- `ctx.tokenMeter` and `ctx.sessionQuery.observeSession` projections;
- per-agent `followup`, `steer` and `inject`.

Sensencajo can therefore:
- (a) run subagents on behalf of the coordinator, with structured results and a project model policy;
- (b) see when a thread is waiting on its own subagents;
- (c) roll up usage across trees.

Giving threads subagents needs nothing new; it is a preset choice.

### Cited Findings
- `ctx.subagents` surface and semantics — `DOCS/subsystems/subagent.md:445-658`.
- `capacityOf(caller)` returns `{running, limit}` for the live caller's tree. `running` counts "starting, idle resident, stopping, and external children" — `PKG/dsh-subagent/README.md:57`.
- `waitForTreeWork(root)` "join[s] progressing subagent tree work for its root" — `DOCS/subsystems/subagent.md:513-519`.
- `listDescendants(rootSessionId)` returns rows `{parentId, depth, path, mode, label …}` from parent-owned `subagentCatalog` projections — `DOCS/subsystems/subagent.md:387-405, 578-594`.
- Catalog entries record membership "at creation without execution status" — `DOCS/subsystems/subagent.md:245`.
- `delivery: 'caller'` "lets workflows await the result without a parent notice"; local parent delivery requires persistence — `PKG/dsh-subagent/README.md:63`.
- `ctx.agents.create(CreateAgentOptions)` takes `meta` (`cwd`, fork lineage, `isSeeded`, origin, delegation depth, `agentPreset`), `seed`, `parentSource`, `agentOptions`, `signal` and `setup(agentCtx, agent)` — `DOCS/subsystems/core.md:41`.
- On an agent, `followup` opens a turn, `steer` goes to the nearest step and wakes an idle agent, and `inject` queues context for the next step without waking — `DOCS/subsystems/core.md:110-136`.
- `ctx.worktrees.create(agent, {name?, from?, fetch?})` creates a branch and checkout, then moves *that agent* into it through `ctx.workingDirectory.set` — `PKG/dsh-experimental-worktree/README.md:35`.
- `ctx.sessionController.resolveAgent()` reuses a live agent or cold-restores it and keeps it resident — `PKG/dsh-tool-session-control/README.md:45`.
- `session.create` reuses a blank session and applies the requested `agentPreset` — `PKG/dsh-api-session-controller/README.md:52`.
- `ctx.workflowEngine.start({script, meta, args?, parent, signal?})` returns a holder-owned run that the caller must `dispose()` — `PKG/dsh-workflow/README.md:51-53`.
- Sensencajo today:
  - threads are created with `ctx.agents.create`, then `worktrees.create(handle.agent)`, then `followup(task)` — `SNC/index.js:449-499`;
  - coordinators get `sensencajo_spawn_thread` and `sensencajo_memory_append` through `agent.ctx.tools.register` — `SNC/index.js:650-670`;
  - threads get `agent.ctx.tools.restrict({deny: ['session_send_message']})` — `SNC/index.js:673`;
  - each thread `turn/end` wakes the coordinator with a `<thread-report>` through `sessionController.resolveAgent(...).agent.followup(...)`, at most once per turn — `SNC/index.js:685-731`.

### Inferences
- **Turn-end report interaction (concrete risk).** DSH tells a delegating agent to end its turn while children run; the next completion notice starts a new turn (`PKG/dsh-tool-subagent/README.md:177`). A thread that delegates therefore ends turns mid-task. Sensencajo reports every thread `turn/end` (`SNC/index.js:701-722`), so the coordinator receives intermediate "reports" and each one costs a coordinator turn.
  - Fix with one guard in `wake()`: skip or defer the report while `ctx.subagents.capacityOf(ctx.agents.get(threadId)).running > 0`. `capacityOf` needs a live root, and the thread is live at `turn/end`.
  - The thread's later turns, opened by child completion notices, then produce the real report.
  - Caveat: `running` also counts idle resident children holding parked input (`PKG/dsh-subagent/README.md:267`), so a stale parked child could suppress reports. A fallback is to report anyway when the turn ended with no live `running` member in `listDescendants`.
- **Coordinator-run subagents with structured results.** A sensencajo tool such as `sensencajo_ask` can call `ctx.subagents.startActivation({provider: 'spawn', parent: coordinatorAgent, label, name, prompt, agentPreset: 'sensencajo-scout', agentOptions: {provider, model, reasoningEffort}, outputSchema, delivery: 'parent', signal})`. That yields a typed `Structured result: <JSON>` in the notice. Only build this if the shipped `subagent` tool with preset and model rows (Q4) is not enough; the preset route needs no code.
- **Subagents in worktrees.** `cwd` lets the host place a child anywhere, but `ctx.worktrees.create` takes an *agent* and moves it. A child's initial prompt is admitted at `startActivation`, before the host can call `worktrees.create(childAgent)` from `subagent/start`. That is a race in which the child may act in the source checkout. Pre-creating the checkout with git and passing `cwd` avoids the race. However, it bypasses the worktree service's `plugin:worktree/created` record, so archive cleanup would not reclaim it (`PKG/dsh-experimental-worktree/README.md:43`). Inference: writing work stays on threads.
- **Workspace and UI grouping.** Subagents are hidden from the sidebar and nest under their parent in the Session panel (`PKG/dsh-client-ui-subagent/README.md:12`). Using subagents for small coordinator tasks keeps the project's sidebar and workspace to the coordinator and its threads, which are the units the owner wants to see.

### Gaps
- `startActivation` with a `cwd` pointing at another repository dir of the project was not tested. The docs say only that a relative path resolves against the parent and that "Local child Sessions retain the parent's original project" (`DOCS/subsystems/subagent.md:11`). Sandbox write permission outside the parent's workspace root was not checked.

## Q7. What does DSH record for token usage per session or subagent, for cost transparency?

### Takeaway
Provider usage is stored on each `assistant/message` event. `TokenUsage` holds `inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens` and `totalTokens`. Each session folds these into a durable `tokenUsage` projection with four buckets: uncached input, output, cache read and cache write. Retries are counted.

`deriveTurnTokenUsage(events)` gives exact per-turn usage with the provider and model routes used. `request/header` records each request's full header. `sessionStats` and `contextPressure` add time and occupancy.

The subagent UI already sums `tokenUsage` per child. DSH has no money pricing, no tree-wide or project-wide rollup, and no budget enforcement: capacity slots and workflow caps explicitly do not bound tokens.

### Cited Findings
- `assistant/message` "Carries the step's `usage` … there is no separate usage record" — `DOCS/persistence-catalog.md:316-334`.
- `TokenUsage` fields — `DOCS/persistence-catalog.md:5446-5459`.
- `request/header` is a log-only "Full header for the next request, appended inside its step before dispatch" — `DOCS/persistence-catalog.md:776-789`.
- The `tokenUsage` projection (key `tokenUsage`) folds `assistant/message` and `assistant/attempt` usage. `llm/retry-started` makes a retried attempt add to the total. The view is `{uncachedInputTokens, outputTokens, cacheReadTokens, cacheWriteTokens}` — `PKG/dsh-token-meter/src/usage-projection.ts:14-26, 105-144`; `PKG/dsh-token-meter/README.md:49`.
- Per-turn exact usage: `deriveTurnTokenUsage(events)` returns `{uncachedInputTokens, outputTokens, totalTokens, cacheReadTokens?, cacheWriteTokens?, reasoningTokens?, routes?[{provider, model}]}`, or undefined when it cannot be proven. It is exported from `@deepseek-ai/dsh-token-meter/client` — `PKG/dsh-token-meter/src/turn-usage.ts:13-27, 170-178`; `PKG/dsh-token-meter/src/client.ts:8-9`.
- `ctx.tokenMeter.contextPressure(session)` gives the latest `pressureTokens` and `contextWindow`. `measure(session)` gives a replay-based request-pressure snapshot. "Occupancy is a reference figure, not a billing record" — `DOCS/subsystems/token-meter.md:58, 104-145`; `PKG/dsh-token-meter/README.md:68`.
- `sessionStats` gives turns, steps, llmMs, toolMs, TTFT, decodeMs and decodeTokens over the whole durable log — `PKG/dsh-session-stats/README.md` ("What the figures mean"). It is mounted in Web at `PKG/dsh-web-app/cordis.patch.yml:108-109`.
- Subagent UI: "Token totals sum the four disjoint `tokenUsage` buckets", and rows show "total durable provider usage above active-turn duration" — `PKG/dsh-client-ui-subagent/README.md:44, 76`.
- Hosts read projections with `ctx.sessionQuery.observeSession(sessionId, {signal})` and then `observation.projections?.values.<key>`, released with `using` — `DOCS/subsystems/subagent.md:391`.
- No budgets:
  - capacity slots "do not constrain cumulative Session history or token usage" — `PKG/dsh-subagent/README.md:59`;
  - workflows have "No token-budget vocabulary" — `PKG/dsh-workflow/README.md:129`;
  - workflow caps "are not host-enforced security quotas or descendant token budgets" — `PKG/dsh-workflow-ptc/README.md:154`.
- Sensencajo's spec 0001 already shows `pressureTokens / contextWindow` per live thread — `SNC/.telltale/specs/0001-dsh-project-commander/decisions.yaml:123`. Spec 0006 (budget observability) cites `tokenMeter.measure` — `SNC/.telltale/specs/0006-budget-observability/design.md:5-6`.

### Inferences
- A project cost ledger is buildable from DSH data alone:
  1. For each project, collect the coordinator id and the thread ids from the store.
  2. For each, take `ctx.subagents.listDescendants(id)` to include their subagents.
  3. Read each session's `tokenUsage` projection.
  4. Attribute models from `deriveTurnTokenUsage(...).routes` on each `turn/end`, or from `request/header`.
  5. Multiply by a price table that sensencajo supplies.
- The cheap incremental path reuses sensencajo's existing `session/event` listener. Collect events per thread turn and attach `deriveTurnTokenUsage` totals to each `<thread-report>`. The coordinator then sees cost per report, and the panel can sum it.
- `tokenUsage` is a projection over the durable log, so totals survive restarts and compaction. That makes them suitable for a per-project ledger, unlike `contextPressure`.
- Budget enforcement has to be sensencajo's own: refuse `sensencajo_spawn_thread` or a sensencajo subagent tool when the project's rolled-up spend passes a cap. DSH offers no hook for this.

### Gaps
- No pricing data exists in DSH for DeepSeek routes, apart from image request pricing (`PKG/dsh-llm-deepseek/README.md:184`). Money cost needs an external price table.
- Whether `deepseek-account` (the owner's provider) reports `cacheReadTokens` and `reasoningTokens` was not verified; the projection defaults absent buckets to 0 (`PKG/dsh-token-meter/src/usage-projection.ts:21-26`).

## Q8. Subagent versus thread: where should a sensencajo coordinator use each?

### Takeaway
Threads are the right unit for anything that writes to a repository or needs a human. Each thread has:
- its own git worktree and branch;
- a top-level session in the sidebar and workspace;
- the normal approval flow;
- schedule rights;
- its own 8-slot subagent pool;
- a durable report path that cold-restores the coordinator.

Subagents are the right unit for short, read-mostly work whose answer should come back into the coordinator's context: research, spec drafting inputs, diff review, triage and summarization. They run on the cheap default model (flash), cost the parent only their final answer, stay out of the sidebar, and live inside the coordinator's tree (pool 8, depth 1, approvals auto-rejected, shared checkout).

Threads should themselves use subagents for fan-out inside their worktree. That is the only way to get three levels under the default depth.

### Cited Findings
| Dimension | Sensencajo thread | DSH subagent (spawn/fork) |
|---|---|---|
| Creation | `ctx.agents.create` + `worktrees.create` + `followup` (`SNC/index.js:449-499`) | `subagent`/`subagent_fork` tool or `ctx.subagents.startActivation` (`DOCS/subsystems/subagent.md:457-469`) |
| Filesystem | Own branch and worktree (`SNC/index.js:476`) | Parent's directory; the tool passes no `cwd` (`PKG/dsh-tool-subagent/README.md:28`). Team members "share one checkout" (`PKG/dsh-agent-team/README.md:12`) |
| Model | Project default or per-spawn provider/model; effort is the model default (`SNC/index.js:457`) | Host `defaultModel` (owner: flash) or per-call route plus effort from the allowlist; fork inherits the parent (`PKG/dsh-tool-subagent/README.md:77-81`; `PROFILE/cordis.patch.yml:21-32`) |
| Context | Fresh session; task as first message; project memory injected | Spawn: fresh; fork: copy of the parent's completed turns (`PKG/dsh-subagent-fork-in-process/README.md:12, 115`) |
| Result path | Sensencajo `<thread-report>` per `turn/end`, ≤2000 chars, cold-restores the coordinator (`SNC/index.js:22, 711-731`) | Completion notice to the parent if online; does not restore an offline parent (`PKG/dsh-subagent/README.md:205`) |
| Follow-ups | The owner or panel messages the thread; threads denied `session_send_message` (`SNC/index.js:673`) | `send_message` both ways inside the tree; cold resume (`PKG/dsh-tool-subagent-control/README.md:45-47`) |
| Approvals | Normal top-level approval flow | Pinned `never`; asks rejected (`PKG/dsh-subagent/src/child-agent.ts:220-250`) |
| Schedules | Allowed | Refused (`PKG/dsh-tool-schedule/src/index.ts:298-314`) |
| Concurrency | Unbounded by DSH; each thread is its own tree root | 8 per tree, shared across all depths (`PKG/dsh-subagent/README.md:51-59`) |
| Depth | Depth 0; can delegate | Default max depth 1: coordinator children cannot delegate (`PKG/dsh-subagent/README.md:49`) |
| UI | Sidebar and workspace rows; sensencajo panel | Hidden from the sidebar; Session panel Subagents section with tokens and duration (`PKG/dsh-client-ui-subagent/README.md:12, 44`) |
| Restart | Durable; the report path survives | Process-local residency; accepted-but-unlogged messages are not replayed (`PKG/dsh-subagent/README.md:268-269`) |
| Archive | Archiving stops the thread and reclaims a clean worktree (`SNC/index.js:754`) | Stopped with an archived ancestor (`PKG/dsh-api-session-controller/README.md:83`) |

- Spec 0001 already decided "fan-out uses core subagent/workflow" and not reimplementation — `SNC/.telltale/specs/0001-dsh-project-commander/decisions.yaml:75`.
- The coordinator runs "in the project's first dir with no worktree" — `SNC/.telltale/specs/0002-coordinator/decisions.yaml:220`.

### Inferences
**When the coordinator should use a subagent rather than a thread**
- Read-only investigation across the project's repositories: locating code, answering "how does X work", or gathering facts for a spec. Use `subagent` (spawn) on flash with a self-contained prompt.
- Drafting or critiquing a spec section, or comparing options, when the coordinator will integrate the text itself.
- Reviewing a thread's diff after its report. Give the absolute worktree path and branch in the prompt. The answer, a verdict plus findings, belongs in the coordinator's context, and no worktree is needed.
- Condensing several thread reports or logs into a decision, or triaging CI output.
- Several of these at once, started together as DSH guidance says, within the pool of 8.

**When the coordinator should use a thread rather than a subagent**
- Any change to repository files. A coordinator subagent writes in `project.dirs[0]`, the coordinator's main checkout, with no branch isolation. That conflicts with the worktree model and with threads merging back.
- Work that may need owner approval for bash, network or writes beyond the sandbox, since subagents auto-reject approvals.
- Long tasks that must survive a DSH restart or that the owner should see and steer from the sidebar or workspace.
- Work that must itself fan out: threads keep a full depth-0 tree.
- One task per repository in multi-repo changes, as spec 0002 already says.

**Threads using subagents**
- Fine, and the cheapest way to parallelize inside one repository. Children share the thread's worktree, so their writes are not isolated from each other. DSH's guidance says the integrator must review the final diff. Pair this with the `wake()` guard from Q6 so the coordinator is not woken mid-fan-out.

**Avoid by default**
- `subagent_fork` from the coordinator. It re-bills the coordinator's growing history and cannot change model (Q3).
- Team mode on the coordinator. It adds a fixed prompt and schema cost to every member's request, works only within one tree, so threads cannot join, and shares one checkout. Consider it only if the coordinator runs several cooperating subagents that need a shared task board.
- The `workflow` tool from the coordinator, unless the owner explicitly asks for a large fan-out (per its own guidance). When used, pass a cheap `model` in `agent()` options, because there is no token budget.

**Preset prerequisite**
- All of the above depends on the coordinator's preset exposing `subagent` with `modelSelection: true`. The owner's current default preset (`expert-orchestrator` 3.0.2) likely does not (Q2). A sensencajo coordinator preset, or setting `coordinatorPreset` to `standard`, avoids that.

### Gaps
- No live measurement compares thread and subagent cost for the same task. The cost comparison above is structural, from the docs, not measured.
- The `dsh-expert-orchestrator` plugin's own orchestration model (expert roster, `subagent_codex`, `subagent_claude_code`) was not analysed beyond its delegation rows. Another research thread covers it.
