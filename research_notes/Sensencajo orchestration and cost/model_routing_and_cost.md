# Model routing, caching, effort and cost observability for a coordinator + threads system (DeepSeek-centric, as of 2026-12-16)

## 1. Routing and cascade research: savings vs quality, and what transfers to multi-step coding agents

### Takeaway
The classic single-query routers and cascades (2023–2024) report 2x to 50x cost cuts at matched quality, but they route on the prompt alone, which 2026 work shows has a hard error floor for agentic coding. The work that applies to coding agents (2026) routes on a partial trajectory or uses a plain "small model first, escalate when needed" cascade, and finds that the simple cascade comes close to an oracle router.

### Cited Findings
**Single-query routers and cascades (older, 2023–2024):**
- FrugalGPT (May 2023): a learned LLM cascade "can match the performance of the best individual LLM (e.g. GPT-4) with up to 98% cost reduction or improve the accuracy over GPT-4 by 4% with the same cost." — [arXiv 2305.05176](https://arxiv.org/abs/2305.05176)
- RouteLLM (June 2024): routers trained on human preference data choose between a strong and a weak model and cut cost "by over 2 times in certain cases" without hurting quality. The routers still work when the strong and weak models are swapped at test time. — [arXiv 2406.18665](https://arxiv.org/abs/2406.18665)
- Hybrid LLM (April 2024): a difficulty-predicting router makes "up to 40% fewer calls to the large model, with no drop in response quality," and the quality level can be tuned at test time. — [arXiv 2404.14618](https://arxiv.org/abs/2404.14618)
- AutoMix (Oct 2023): a small model checks its own answer with few-shot self-verification, and a POMDP router escalates when confidence is low. It cuts cost "by over 50% for comparable performance" across 5 models and 5 datasets. — [arXiv 2310.12963](https://arxiv.org/abs/2310.12963)
- Cascade routing (Oct 2024): unifies routing and cascading into one strategy with proofs of optimality. It finds that "good quality estimators" are "the critical factor for the success of model selection paradigms." — [arXiv 2410.10347](https://arxiv.org/abs/2410.10347)
- 2025 survey: routing can happen before or after generation, and is implemented as similarity-based, supervised, RL-based or generative. It lists open problems such as standardising experiments and accounting for non-financial costs. — [arXiv 2502.00409](https://arxiv.org/abs/2502.00409)

**Agentic and coding-specific routing (2026):**
- SWE-Router (June 2026, ICML 2026): routers that read only the task description hit "an information-theoretic Bayes-error floor in agentic settings: a similar issue can hide either a localized typo or a multi-module refactor." SWE-Router lets the cheap model run K exploratory turns (K=3 in the headline curves), then a value head chooses between continuing cheaply and escalating. — [arXiv 2607.00053](https://arxiv.org/abs/2607.00053); [ICML page](https://icml.cc/virtual/2026/82794)
  - Full-run baselines on SWE-bench Verified (mini-SWE-agent, 75 steps, 500 instances): deepseek-v3.2 resolved 62.4% for $22.6; gemini-3-pro-preview resolved 70.4% for $391.3; gpt-5-mini resolved 55.6% for $16.6. That is about 17x the cost for +8 pp. — [arXiv 2607.00053 HTML](https://arxiv.org/html/2607.00053)
  - Route-AUC for deepseek-v3.2→gemini: 0.780 with trajectory conditioning (K=2), against 0.627 for the same router without it (K=0) and 0.476 for the best embedding baseline. Escalation restarts the strong model from the original prompt, because conditioning it on the weak model's reasoning "has been seen to bias m2 toward m1's mistakes." The paper gives no single cost-reduction percentage. — [arXiv 2607.00053 HTML](https://arxiv.org/html/2607.00053)
- Timeout Cascades (Nov 2026): the authors evaluate 36 open-weight models on SWE-bench Verified. The gap between small and large models is "highly concentrated around hard tasks," and small models do "remarkably good" on easy and medium tasks. Trying the small model first and escalating gives "up to 33% reduction in total GPU-hour costs and 16.4% on all tasks from SWE-bench Verified, without sacrificing accuracy." The simple cascade "nearly matches an oracle-style task router." — [arXiv 2611.24324](https://arxiv.org/abs/2611.24324)
- TwinRouterBench (May 2026): existing router benchmarks are one-shot. This one routes per step on SWE-bench and other suites (970 router-visible prefixes from 520 instances) and adds a live SWE-bench Verified track that measures realised API spend. — [arXiv 2605.18859](https://arxiv.org/abs/2605.18859). A search snippet also says a frontier model used as the router does poorly on SWE-bench steps; I did not verify this in the paper. — [arXiv 2605.18859 HTML](https://arxiv.org/html/2605.18859)
- Triage (April 2026): routes SWE-bench Lite tasks across light, standard and heavy tiers using code-health metrics. It derives two conditions for routing to pay off: "the light-tier pass rate on healthy code must exceed the inter-tier cost ratio," and code health must separate the tiers with at least a small effect size (p̂ ≥ 0.56). — [arXiv 2604.07494](https://arxiv.org/abs/2604.07494)
- TurnCost (Oct 2026) on 600 coding-agent trajectories: "Delegation increases cost in half of the evaluated settings." It also cites AgentRouter, which routes each step across 4 tiers and claims a 71.8% cost cut, but notes those trajectories are short LangGraph/CrewAI workflows, not coding agents. — [arXiv 2610.15093](https://arxiv.org/abs/2610.15093)
- Fireworks (Aug 26, 2026, vendor blog): an *oracle* routing between DeepSeek V4 Pro and Fable 5 over 409 tasks cost $0.279 per task against Fable 5's $4.510, at 92.4% accuracy against 86.6% for Fable 5 alone, with 86.3% of tasks routed to V4 Pro. This is an upper bound, since an oracle knows the outcome in advance. — [Fireworks](https://fireworks.ai/blog/deepseek-v4-pro-vs-fable-5-benchmarks.md)

### Inferences
- For sensencajo, routing the *task* to a model once, at spawn, from the description alone is the weakest form, because the prompt cannot tell a typo from a refactor. Stronger and cheaper to build: (a) a fixed cheap default plus escalation when the thread fails, or (b) a decision after a few exploratory turns.
- The cascade-routing result (quality estimators are the crux) means the cascade is only as good as its failure signal. In coding work, tests, builds and lint are cheap and reliable estimators, and these threads already have them.
- Commercial routers (Martian, NotDiamond) and learned routers are not worth building or integrating now: the 2026 coding evidence shows a simple cascade comes close to the oracle.

### Gaps
- I did not fetch Martian or NotDiamond material, or the "mixture-of-models / mixture-of-agents" literature, so I have no cited numbers for them.
- SWE-Router reports Route-AUC but no headline cost-saving percentage.
- I found no published cascade results for the DeepSeek V4/V4.1 Flash→Pro pair specifically.

## 2. Per-role model heuristics ("strong planner, cheap executors") and how major tools split models

### Takeaway
The tools and evidence lean toward a strong model for planning and coordination and cheaper models for scoped execution, exploration and editing. Mainstream tools now let you set the model per role but default to *inheriting* the parent's model. The evidence for "strong planner, cheap executor" is real but dated (2024–2025). The 2026 DeepSeek numbers show that for SWE-style implementation Flash is close to Pro, and the gap opens on long-horizon terminal work and browsing.

### Cited Findings
- Anthropic multi-agent research system (June 13, 2025): a Claude Opus 4 lead with Sonnet 4 subagents "outperformed single-agent Claude Opus 4 by 90.2%" on an internal research eval. Agents use about 4x the tokens of chat, and multi-agent systems about 15x. On BrowseComp, token usage alone explained 80% of the performance variance, and tool calls and model choice explained most of the rest (95% together). Upgrading the model beat doubling the token budget. "Most coding tasks have fewer parallelizable parts than research." — [Anthropic Engineering](https://www.anthropic.com/engineering/multi-agent-research-system)
- Aider architect/editor mode (Sept 26, 2024, old): an Architect model describes the solution and an Editor model turns it into edits. o1-preview as Architect with o1-mini or DeepSeek as Editor scored 85.0%, against 79.7% for o1-preview alone. Sonnet with Sonnet scored 80.5% against Sonnet's 77.4% baseline. Sonnet as Architect with DeepSeek as Editor scored 78.9%. DeepSeek "performed well as an Editor." — [Aider blog](https://aider.chat/2024/09/26/architect.html)
- Claude Code (current docs, Dec 2026): `opusplan` "uses `opus` during plan mode, then switches to `sonnet` for execution." Docs describe `sonnet` as suited to "lighter, well-scoped tasks" and `haiku` to "simple tasks." Default effort is `medium` for Opus 5.5, Sonnet 5.5 and Haiku 5.5, with levels low/medium/high/xhigh/max. — [Claude Code model config](https://code.claude.com/docs/en/model-config)
- Claude Code subagents: custom subagents take a `model` field (alias, full id, or `inherit`). The model is resolved per-invocation param > definition > `CLAUDE_CODE_SUBAGENT_MODEL` > parent. Built-in Explore now runs on the Opus model; claude-code-guide and web-fetch run on Haiku. Docs say to "Control costs by routing tasks to faster, lower-cost models like Haiku." They also warn that "running many subagents that each return detailed results can consume significant context," and recommend the main conversation when phases "share significant context." — [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- OpenAI Codex (current docs): built-in roles are `default`, `worker` (implementation) and `explorer` (read-heavy). Unless set, subagents inherit the parent's model and reasoning effort. Custom agents set `model` and `model_reasoning_effort`. The examples put the small `gpt-6-luna` model at `high` effort on read-only explorer agents and call Luna right for "lighter, lower-cost work." The docs note "Subagent workflows consume more tokens than comparable single-agent runs," that "Higher reasoning effort increases response time and token usage," and recommend returning "summaries from subagents instead of raw intermediate output." — [Codex subagents docs](https://learn.chatgpt.com/docs/agent-configuration/subagents.md)
- Codex community reports (July–Sept 2026, unofficial) say per-spawn model and effort control broke after a GPT-5.6 change, so subagents inherited the parent's settings. — [OpenAI community thread](https://community.openai.com/t/codex-cli-can-no-longer-spawn-subagents-with-specific-models-or-reasoning/1386290); [feature request](https://community.openai.com/t/feature-request-per-worker-model-and-reasoning-effort-controls-for-codex-subagents/1386418)
- DeepSeek V4 tech report (Table 7, V4 launch models, April 2026). At High effort, Flash vs Pro:
  - SWE Verified: 78.6 vs 79.4
  - SWE Pro: 52.3 vs 54.4
  - SWE Multilingual: 70.2 vs 74.1
  - Terminal Bench 2.0: 56.6 vs 63.3
  - Toolathlon: 43.5 vs 49.0
  - MCPAtlas: 67.4 vs 74.2
  - BrowseComp: 53.5 vs 80.4
  - At Max effort, BrowseComp is 73.2 vs 83.4.
  - The report says Flash-Max "matches the performance of DeepSeek-V4-Pro-Max on several" agent benchmarks but "still trails its larger counterpart on more complex, high-difficulty tasks" and in knowledge.
  - [arXiv 2606.19348](https://arxiv.org/html/2606.19348)
- Timeout Cascades: the small/large gap is concentrated in hard tasks, and small models do well on easy and medium ones. — [arXiv 2611.24324](https://arxiv.org/abs/2611.24324)

### Inferences
Suggested role mapping for sensencajo, based on the DeepSeek V4 table and the tool patterns above:
- **Coordinator (plans, writes specs, routes work): Pro.** Its output is small, and its long cached context is cheap even on Pro (see section 5).
- **Implementer threads on scoped coding tasks: Flash at High.** The SWE Verified gap is only 0.8 pp, at roughly 1/3 to 1/7 the price.
- **Threads doing long terminal or ops work, heavy tool chains, or web research: Pro.** These are the tasks where the gap is 6.7 to 27 pp.
- **Explorers and searchers: Flash.** This matches Codex's small-model explorer and Anthropic's cheaper subagents.
- **Reviewers: Flash by default, Pro for security- or architecture-critical reviews.** No cited evidence covers reviewers specifically.
- Claude Code moving Explore *up* to Opus is a counter-signal: exploration that feeds planning may be worth a strong model when the planner trusts its output. I treat that as a judgment call, not evidence.

### Gaps
- I did not research Cursor's model split by role.
- I found no controlled study of "cheap planner, strong executor" (the reverse pattern).
- The Table 7 numbers are for the April 2026 V4 models, not the current V4.1-Flash-1214 or V4-Pro-0813.

## 3. Escalation patterns: start cheap, escalate on failure

### Takeaway
"Cheap first, escalate on a failing test" holds up for coding: it beats retrying fast and nearly matches an oracle router. Escalating by restarting in a fresh conversation works as well as or better than continuing the failed one, and it avoids carrying the cheap model's mistakes forward.

### Cited Findings
- Timeout Cascades (Nov 2026): small model first, escalate "only when needed" gives up to 33% lower GPU-hour cost (16.4% across all SWE-bench Verified tasks) "without sacrificing accuracy," and "nearly matches an oracle-style task router... without complex learned task routers." — [arXiv 2611.24324](https://arxiv.org/abs/2611.24324)
- Escalate on Failure (Nov 2026, preliminary and in-sample): one coder model tries in fast mode and switches to reasoning mode after a failing test run. On Aider Polyglot (225 exercises), escalation runs solved 215–222, against 205 (91.1%) for ten fast tries. A second model was not needed: the two-model cascade solved 219. Running the reasoning tries "in a fresh conversation solved 222 and 219, against 215 to 217 with the conversation kept." Escalating earlier, after 2 or 3 fast tries, gave no gain beyond noise. The cost is wall clock: 2h17m to 5h00m against 2h07m. — [arXiv 2611.38055](https://arxiv.org/abs/2611.38055)
- SWE-Router escalates by restarting the strong model from the original prompt, not by continuing the weak trajectory. — [arXiv 2607.00053 HTML](https://arxiv.org/html/2607.00053)
- AutoMix escalates on the small model's self-verification confidence: >50% cost cut at comparable performance (single queries, 2023). — [arXiv 2310.12963](https://arxiv.org/abs/2310.12963)
- TurnCost: switching models in-band (mid-conversation) "forces a cold prefill of the entire context," because a different model cannot reuse the old model's prefix cache. — [arXiv 2610.15093 HTML](https://arxiv.org/html/2610.15093)

### Inferences
Escalation ladder for a sensencajo thread:
1. Flash at High.
2. On a failed test or build, or no progress after N turns, Flash at Max, or Pro at High, in a **fresh** thread or conversation with a compact brief: the task, what was tried, the failing output.

Switching the model of a long thread in place pays the full cache-miss price on its whole context and inherits its mistakes. "Escalate on Failure" suggests the effort escalation (same model, more thinking) captures much of the gain before a model switch is needed.

### Gaps
- I found no measured escalation results for DeepSeek Flash→Pro, or Flash High→Max, on SWE-bench.
- I found no data on the best "no progress" trigger (turn count, token budget, repeated identical errors).

## 4. Reasoning effort and thinking budgets

### Takeaway
On DeepSeek V4, going from no thinking to High is worth about +5 pp on SWE Verified. High to Max adds only 0.4–1.2 pp on SWE but more on terminal, browse and tool benchmarks, at the cost of much longer reasoning. Thinking with tools also adds `reasoning_content` that must be resent on every later request of the turn.

### Cited Findings
- DeepSeek API: thinking is on by default with effort `high`. Control is `{"thinking": {"type": "enabled|disabled"}}` plus `reasoning_effort` low/high/max (OpenAI format), or `reasoning.effort` none/low/high/max (Anthropic format). Requested values are mapped: minimal and low → low; medium, high and xhigh → high; max and ultra → max. Thinking mode ignores temperature and the penalty parameters. — [DeepSeek Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode)
- With tools, "the `reasoning_content` must be fully passed back to the API in all subsequent requests." Otherwise the API returns 400. Without tools, earlier reasoning is ignored. — [DeepSeek Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode)
- A third-party summary says deepseek-v4-pro has no distinct low tier (low → high, xhigh → max) and that Think Max needs a context of at least 384K tokens in vLLM. Not checked against official docs. — [vLLM recipe, DeepSeek V4 Pro](https://recipes.vllm.ai/deepseek-ai/DeepSeek-V4-Pro)
- DeepSeek V4 Table 7 (April 2026), Non-Think → High → Max:

  | Benchmark | Flash | Pro |
  |---|---|---|
  | SWE Verified | 73.7 → 78.6 → 79.0 | 73.6 → 79.4 → 80.6 |
  | Terminal Bench 2.0 | 49.1 → 56.6 → 56.9 | 59.1 → 63.3 → 67.9 |
  | Toolathlon | 40.7 → 43.5 → 47.8 | 46.3 → 49.0 → 51.8 |
  | LiveCodeBench | 55.2 → 88.4 → 91.6 | 56.8 → 89.8 → 93.5 |

  RL-training context windows per mode were 8K (Non-think), 128K (High) and 384K (Max), which shows how much longer Max reasoning can run. The report also recommends non-think models for agent frameworks that simulate tool calls through user messages. — [arXiv 2606.19348](https://arxiv.org/html/2606.19348)
- DeepSeek prices thinking and non-thinking output the same: there is one output rate per model. — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing). Artificial Analysis lists V4 Pro (High) as "somewhat verbose." — [Artificial Analysis](https://artificialanalysis.ai/models/deepseek-v4-pro-high)
- Codex docs: "Higher reasoning effort increases response time and token usage." Start subagents at the parent's effort and raise or lower it for deep work or quick scans. — [Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents.md)
- Anthropic: changing thinking parameters "always invalidates message blocks" in the prompt cache, and changing `output_config.effort` can too, unless it is set explicitly to the model default. — [Anthropic prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Escalate on Failure: fast mode first, then reasoning mode on a failing test, beat ten fast tries (see section 3). — [arXiv 2611.38055](https://arxiv.org/abs/2611.38055)

### Inferences
- Output tokens dominate DeepSeek cost once input is cached: Flash output is $0.60/M against $0.003/M for cached input, a 200x ratio. So effort, which mostly drives output length, is a first-order cost knob.
- Suggested effort policy: High as default; Max only as an escalation step or for terminal and long-horizon work; Non-think for mechanical work (renames, formatting, summarising a report, writing a commit message), where LiveCodeBench-style reasoning gains are irrelevant.
- An effort change mid-thread may cost a cache rebuild, as on Anthropic. DeepSeek does not document this.

### Gaps
- I found no published per-effort output-token counts for DeepSeek V4 or V4.1.
- DeepSeek does not say whether changing thinking on/off or effort mid-conversation invalidates the prefix cache.

## 5. Prompt caching: DeepSeek specifics and how agent loops maximise hits (other providers briefly)

### Takeaway
DeepSeek caching is automatic, on disk, matches prefixes, has no write surcharge, and lasts hours to days. A cache hit costs 1/50 (Flash) or 1/30 (Pro) of a miss. In real coding-agent loops, 98.6% of input tokens can be cache hits, so cache hygiene (stable prefix, append-only history, no in-band model switches) is the biggest single cost lever.

### Cited Findings
**DeepSeek:**
- Caching is "enabled by default for all users" and needs no code changes. A hit requires that the request "fully matches a cache prefix unit." Units are stored at request boundaries (end of user input, end of model output), when a common prefix is detected across requests, and at fixed token intervals for long inputs or outputs.
- Multi-turn `A+B` then `A+B+C` hits on `A+B`. If round 2 is `A+C`, it misses, then `A` is stored for later requests.
- For a long shared document, the first two requests miss and the third hits.
- An unused cache is "automatically cleared, usually within a few hours to a few days." Usage reports `prompt_cache_hit_tokens` and `prompt_cache_miss_tokens`.
- Caching is best-effort ("does not guarantee a 100% cache hit rate"), and Sliding Window Attention changed how prefixes are stored compared with earlier versions.
- [DeepSeek KV cache guide](https://api-docs.deepseek.com/guides/kv_cache)
- Price ratios from the current pricing page: Flash hit $0.003 vs miss $0.15 off-peak (50x); Pro hit $0.022 vs miss $0.66 (30x). Only hit and miss input rates are listed, with no separate cache-write rate. — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- Apidog worked example on V4.1-Flash at peak: 1,000 agent calls, each with a 20K-token stable system prompt, 2K fresh input and 1K output, cost $1.93 (hits $0.12, misses $0.61, output $1.20). The same run costs $0.96 off-peak and $7.51 on V4-Pro at peak. — [Apidog](https://apidog.com/blog/deepseek-v4-1-flash-pricing/)

**Coding-agent loops:**
- TurnCost (Oct 2026; 600 trajectories, OpenHands and SWE-agent, Qwen3.5-122B and MiniMax-M2.5):
  - "98.6% of input tokens are served from a prefix cache."
  - Flat input pricing overestimates loop cost by a mean of 7.1x (6.5–7.8x). The overestimate falls to 4.0x at a 90% hit rate, 2.4x at 75% and 1.45x at 50%.
  - Median observations are 118–286 tokens. Turn count explains 84% of the variance in log trajectory cost, against 4% for observation size.
  - Truncating observations matched or beat delegating their compression to a weak model in all 20 settings. Truncation with recovery guidance led agents to narrower follow-up queries 76.9% of the time, against 44.0% for bare truncation.
  - [arXiv 2610.15093](https://arxiv.org/html/2610.15093)
- TurnCost break-even rule: delegating to a weaker model pays only when the remaining turns exceed (weak model's *uncached* input price) / (strong model's *cached-read* price), because the delegate starts without a cache. — [arXiv 2610.15093 HTML](https://arxiv.org/html/2610.15093)

**Anthropic:**
- Cache writes cost 1.25x base input (5-minute TTL) or 2x (1-hour). Reads cost 0.1x by default, 0.05x for Opus/Sonnet 5.5 and 0.025x for Fable/Mythos 5.x.
- The minimum cacheable length is 512 tokens on current models. Up to 4 breakpoints are allowed, and automatic caching is available.
- Changing tool definitions invalidates everything, and changing thinking params invalidates the message cache.
- [Anthropic prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)

**OpenAI:**
- Caching is automatic, with a minimum of 1,024 tokens on GPT-5.6+.
- Reads cost 0.1x or 0.05x of input. Writes cost 1.25x (30-minute TTL) or 2.5x (12-hour TTL) on GPT-5.6+.
- Its guidance: "Put stable content first," "Append new messages rather than rewriting earlier turns, and keep tool definitions and their order stable," and use a stable `prompt_cache_key`.
- [OpenAI prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)

### Inferences
**DeepSeek break-even.** Plugging DeepSeek prices into TurnCost's break-even rule, my arithmetic:
- Pro→Flash: $0.15 / $0.022 ≈ 6.8 remaining turns before delegation pays.
- Flash→Flash: $0.15 / $0.003 = 50 turns.

DeepSeek's very cheap cache hits make it rarely worth spinning off a fresh-context helper *to save money*. Use subagents for context isolation (keeping verbose output out of a long-lived context), not for cost.

**Coordinator cost model.** My arithmetic, at off-peak prices:
- A coordinator that receives N reports of r tokens rereads an ever-growing prefix, so cached reads total about r·N²/2.
- For N=200 and r=2K tokens that is about 40M cached tokens: about $0.88 on Pro or $0.12 on Flash.
- The same 40M tokens at miss prices would be $26 (Pro) or $6 (Flash).
- So a long-lived coordinator is cheap *only if* its history stays append-only and cache-hot.
- Context-window limits and quality, not cost, become the binding constraint.

**Cache-hygiene rules for DSH and sensencajo:**
- Keep the system prompt and tool list byte-stable across a thread's life.
- Append reports; never edit earlier messages.
- Put volatile data (timestamps, status) at the end.
- Avoid model or effort switches inside a long thread.
- Compact rarely, and only at phase boundaries, because a rewritten history is a full miss.

### Gaps
- DeepSeek publishes no prefix-unit size, minimum cacheable length or exact TTL.
- I found no measured DeepSeek cache-hit rates for DSH or other agent harnesses.

## 6. Context management: subagent isolation, summaries vs transcripts, compaction, coordinator inbox cost

### Takeaway
Every source converges on the same pattern: isolated worker contexts return condensed summaries plus references to artifacts, and the lead keeps a plan in external memory. The cost risk for a coordinator is the slow growth of everything appended to it, and the cache-busting rewrites done to keep that growth in check.

### Cited Findings
- Anthropic: subagents "act as filters," searching iteratively and returning condensed findings. For some outputs they "store work in external systems and pass lightweight references back," avoiding information loss and token overhead. The lead saves its plan to memory because context beyond 200K tokens gets truncated. Agents summarise finished phases and can spawn fresh subagents with clean contexts. Effort scaling: simple tasks get 1 agent and 3–10 tool calls; comparisons get 2–4 subagents with 10–15 calls each; complex tasks get 10+ subagents. — [Anthropic Engineering](https://www.anthropic.com/engineering/multi-agent-research-system)
- Claude Code: "Each subagent starts with a fresh, isolated context window." Use one "when a side task would flood your main conversation with search results, logs, or file contents you won't reference again." Many subagents returning detailed results "can consume significant context." — [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- Codex: return "summaries from subagents instead of raw intermediate output." Prompts should specify what summary to return, and full threads stay inspectable. — [Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents.md)
- TurnCost: AgentDiet keeps cache reuse by changing only a recent part of the trajectory, and switching backends loses reuse. Turns, not observation size, drive cost. — [arXiv 2610.15093 HTML](https://arxiv.org/html/2610.15093)
- DeepSeek V4: 1M context for both models. At 1M context Pro needs 27% of V3.2's per-token FLOPs and 10% of its KV cache, and Flash about 10% and 7%. The agent RL used up to 500 steps and 512K context. — [arXiv 2606.19348](https://arxiv.org/html/2606.19348); [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)

### Inferences
- **Report discipline.** Sensencajo threads report to the coordinator after *every turn*. Report size is multiplied by every later coordinator turn, so it should be a short structured summary: status, decision needed, a pointer to a diff, file or log. The coordinator pulls details on demand.
- **Suppress no-news reports.** Turn reports with nothing new should be collapsed or skipped, since turns drive cost.
- **Coordinator compaction.** When it is needed, do it at a phase boundary and write the plan to a file the new context reads, as Anthropic does with its memory. Expect one full cache-miss prefill each time.

### Gaps
- I found no published measurements of coordinator-inbox token growth in a production multi-thread system.
- I found no study comparing per-turn vs end-of-task reporting cost.

## 7. Budgets and observability (per thread and per project)

### Takeaway
The standard building blocks are:
- per-call usage capture: hit, miss, output and reasoning tokens;
- a price table applied at ingest, with tiers;
- aggregation by session, agent and project;
- soft alerts below hard caps.

OpenTelemetry's GenAI conventions now name the exact token metrics, cache reads included, but are still in "Development" status.

### Cited Findings
- OpenTelemetry GenAI semantic conventions have moved to a dedicated repo, and the old opentelemetry.io page is no longer maintained. — [opentelemetry.io notice](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-spans/); [semantic-conventions-genai repo](https://github.com/open-telemetry/semantic-conventions-genai)
- The client-inference operation (status: Development) defines these metrics:
  - `gen_ai.client.inference.usage.input_tokens`
  - `gen_ai.client.inference.usage.output_tokens`
  - `gen_ai.client.inference.usage.cache_read.input_tokens` (described as "a subset of" input_tokens)
  - `gen_ai.client.inference.usage.cache_write.input_tokens`
  - `gen_ai.client.inference.usage.reasoning.output_tokens`

  The agent-invocation operation defines `gen_ai.invoke_agent.inference_calls`, `gen_ai.invoke_agent.tool_calls` and `gen_ai.invoke_agent.duration`. — [client-inference.md](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/client-inference.md); [cache_read metric](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/registry/metrics/gen_ai.client.inference.usage.cache_read.input_tokens.md); [invoke-agent.md](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/invoke-agent.md)
- Langfuse:
  - Usage buckets are `input`, `output`, `cache_read_input_tokens` and `output_reasoning_tokens`, and they must not overlap.
  - "Ingested costs take priority" over costs Langfuse infers from model price definitions.
  - Custom model prices can be set per project or organisation, with *pricing tiers* whose conditions can use usage, model parameters or metadata.
  - Dashboards and a Metrics API aggregate by model, user or tags. Alerts fire when spend "crosses a threshold." There are no hard caps.
  - [Langfuse cost tracking](https://langfuse.com/docs/observability/features/token-and-cost-tracking)
- LiteLLM proxy:
  - Team budgets have `max_budget` (USD), `budget_duration` (e.g. `1mo`; without it "the budget never resets") and `soft_budget`, an alert threshold that "never blocks."
  - Once over budget, "every request scoped to the team fails until the budget resets."
  - The hierarchy is org > team > member/project/key, each checked independently. Prometheus exports `litellm_remaining_team_budget_metric`.
  - [LiteLLM team budgets](https://docs.litellm.ai/docs/proxy/team_budgets)
- Usage fields per provider:
  - DeepSeek: `prompt_cache_hit_tokens` and `prompt_cache_miss_tokens`. — [DeepSeek KV cache](https://api-docs.deepseek.com/guides/kv_cache)
  - Anthropic: `cache_read_input_tokens` and `cache_creation_input_tokens`. — [Anthropic](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
  - OpenAI: `usage.input_tokens_details.cached_tokens`. — [OpenAI](https://developers.openai.com/api/docs/guides/prompt-caching)
- TurnCost: list-price estimates overstate cost about 7x when caching is good. Price the cache before optimising. — [arXiv 2610.15093](https://arxiv.org/html/2610.15093)

### Inferences
**Minimal ledger for sensencajo** (no new dependency):
- Record per API call: thread id, project id, model, effort, timestamp, hit/miss/output tokens.
- Price each call with a small table: model × {hit, miss, output} × {peak, off-peak}, chosen by the call's UTC time.
- Sum per thread and per project. Show three numbers: cost, cache-hit ratio (the leading indicator of waste) and output share.
- Soft alert at a percentage of a per-project budget. Hard stop, refusing new spawns rather than killing running threads, at the cap.

**Reuse existing names.** Use the OTel metric names for any export, so Langfuse or other OTel backends can read the data later. Langfuse's metadata-conditioned pricing tiers could model DeepSeek's peak/off-peak pricing, though Langfuse does not document this use.

### Gaps
- I did not fetch Helicone or LangSmith docs.
- I did not check the OTel attribute keys for conversation or session id and agent name/id in this pass.
- I found no source on whether DSH itself exposes per-call usage. Check that in the DSH codebase.

## 8. DeepSeek models and pricing as of December 2026

### Takeaway
DeepSeek's two current API models:
- `deepseek-flash` = DeepSeek-V4.1-Flash-1214: 284B total / 13B active parameters at V4 launch, 1M context, vision.
- `deepseek-v4-pro` = DeepSeek-V4-Pro-0813: 1.6T total / 49B active, 1M context, no vision.

Both have thinking on by default at High. Since Aug 16, 2026 prices have peak and off-peak rates, and off-peak is half price. Current off-peak rates per 1M tokens (hit / miss / output):
- Flash: $0.003 / $0.15 / $0.60
- Pro: $0.022 / $0.66 / $1.98

### Cited Findings
**Current lineup and prices** (official pricing page, read 2026-12-16; no "last updated" date shown):

| Model id | Version | Thinking | Context | Max output | Concurrency | Vision |
|---|---|---|---|---|---|---|
| `deepseek-flash` | DeepSeek-V4.1-Flash-1214 | both, thinking default | 1M | 384K | 2500 | yes |
| `deepseek-v4-pro` | DeepSeek-V4-Pro-0813 | both, thinking default | 1M | 384K | 500 | no |

| Price per 1M tokens (off-peak / peak) | Cache hit | Cache miss | Output |
|---|---|---|---|
| Flash | $0.003 / $0.006 | $0.15 / $0.30 | $0.60 / $1.20 |
| Pro | $0.022 / $0.044 | $0.66 / $1.32 | $1.98 / $3.96 |

- Peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday to Friday, excluding Chinese public holidays. All other hours, weekends included, are off-peak.
- The legacy names `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` are retired but still served by V4.1-Flash at the Flash price.
- From Nov 18, 2026, server-side search and fetch tool results are billed as input tokens, not as tool calls.
- [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)

**Price history:**
- InfoWorld (Aug 13, 2026): effective Aug 16, 2026, Flash went from $0.14 to $0.22/$0.44 (miss, off-peak/peak) and from $0.28 to $0.66/$1.32 (output). Pro went from $0.435 to $0.66/$1.32 (miss) and from $0.87 to $1.98/$3.96 (output). Cache-hit prices rose "52% to 1,100%." The cause given was demand outpacing compute; that explanation is analysts', not DeepSeek's. An analyst counted 17 of 24 weekday hours as off-peak. — [InfoWorld](https://www.infoworld.com/article/4209439/deepseek-raises-some-v4-prices-by-more-than-10x-as-ai-demand-strains-capacity.html)
- Apidog: V4.1-Flash reached GA on Sept 10, 2026 "with a price cut." Against V4-Flash's Aug 21 rates ($0.007 hit, $0.22 miss, $0.66 output, off-peak), hit fell 57%, miss 32% and output 9%. Apidog quotes DeepSeek as saying V4.1-Flash "has comprehensively surpassed V4 Pro in performance, cost, speed, and total time" (not verified). It also says that from Sept 14, 2026 `deepseek-v4-pro` requests were served by V4.1-Flash at Flash rates. — [Apidog](https://apidog.com/blog/deepseek-v4-1-flash-pricing/)
  - **Conflict:** the current official page lists `deepseek-v4-pro` as V4-Pro-0813 with its own Pro prices. Trust the official page. The reroute was either temporary or misreported.
- Launch-era (April 2026) prices from third-party sources:
  - V4-Flash: $0.0028 hit / $0.14 miss / $0.28 output. — [DeepSeek platform page, per search snippet](https://www.deepseek.com/en/platform/)
  - V4-Pro launch: $0.145 / $1.74 / $3.48. — [DEV, V4 pricing](https://dev.to/hassann/deepseek-v4-api-pricing-2j8f)
  - V4-Pro after its 75% discount became permanent: $0.003625 / $0.435 / $0.87. — [DEV, Pro price cut](https://dev.to/hassann/deepseek-v4-pro-75-price-cut-is-now-permanent-what-it-means-for-developers-2026-5dfn); [Substack](https://karozieminski.substack.com/p/deepseek-v4-pricing-verified-discrepancy-2026)
  - These are superseded by the current page.
- V4.1-Flash-1214 (Dec 14, 2026): an update with "API calls remain unchanged." It claims a better performance vs wall-clock trade-off on DeepSWE v1.1 and Terminal-Bench 4.1, stronger agentic ability through parallel tool calls, and better computer use. Its numbers are only in images. It says "a gap remains with leading proprietary models." — [DeepSeek news 261214](https://api-docs.deepseek.com/news/news261214)

**Architecture and benchmarks:**
- V4 tech report: Pro is 1.6T total / 49B active and Flash 284B / 13B, both 1M context, with hybrid compressed-sparse and heavily-compressed attention. V4-Pro-Max scores:
  - SWE Verified 80.6, against 80.8 for Opus-4.6 Max and 80.6 for Gemini-3.1-Pro.
  - Terminal Bench 2.0: 67.9, against GPT-5.4 xHigh 75.1.
  - SWE Pro: 55.4, against 57.3–58.6 for peers.
  - "All these open models still lag behind their closed-source counterparts" on code-agent tasks.
  - [arXiv 2606.19348](https://arxiv.org/html/2606.19348)
- Third-party V4-Pro-0813 results vary widely by harness:
  - Fireworks: 95.2% SWE-bench Verified, 76.4% Terminal-Bench 2.1, $0.309 per SWE task against Fable 5's $0.808. Fireworks notes DeepSeek's own runs use the "DeepSeek Harness (dsh)." — [Fireworks](https://fireworks.ai/blog/deepseek-v4-pro-vs-fable-5-benchmarks.md)
  - Vals.ai: 96.4% SWE-bench Verified and 54.68% Terminal-Bench 2.1, calling terminal work a weak area. — [Vals.ai](https://www.vals.ai/models/deepseek_deepseek-v4-pro-0813)
  - MindStudio: 87.9 on Terminal-Bench 2.1. — [MindStudio](https://www.mindstudio.ai/blog/deepseek-v4-pro-0813-benchmarks/)

### Inferences
- The owner's "deepseek flash" and "deepseek pro" almost certainly map to `deepseek-flash` (V4.1-Flash-1214) and `deepseek-v4-pro` (V4-Pro-0813).
- Pro/Flash price ratios: 7.3x on cache hits, 4.4x on misses, 3.3x on output.
- The newer Flash (V4.1, updated twice since Pro-0813) may have closed some of the April-2026 gap. That is DeepSeek's claim and is unverified, which strengthens the case for Flash as the default worker model.
- Scheduling swarm and batch runs outside 01–04 and 06–10 UTC on weekdays, or on weekends, halves cost with no quality change.

### Gaps
- I found no official V4.1-Flash-1214 or V4-Pro-0813 benchmark numbers in text; the model cards were not fetched.
- Third-party SWE-bench numbers (95–96%) conflict with DeepSeek's own V4-Pro figure (80.6%), probably because of different harnesses or benchmark versions.
- I found no per-task token counts for DeepSeek on agent benchmarks.

## 9. Ranked levers for sensencajo (coordinator + worktree threads on DeepSeek)

### Takeaway
In order of expected savings per unit of effort:
1. Cache hygiene and a visible cache-hit ratio.
2. Flash as the default worker with Pro reserved for the coordinator and hard tasks.
3. Escalate on failure by spawning a fresh thread.
4. Effort policy.
5. Off-peak scheduling of swarm and batch runs.
6. Compact reports to the coordinator.
7. A per-thread and per-project cost ledger with soft and hard budgets.

Skip learned or commercial routers for now.

### Cited Findings
- Cache hits cost 1/50 (Flash) or 1/30 (Pro) of a miss. — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- Agent loops can reach 98.6% cache hits, and costs inflate 2.4x to 4x when the hit rate drops to 75–90%. — [TurnCost](https://arxiv.org/html/2610.15093)
- In-band model switches force a cold prefill. — [TurnCost](https://arxiv.org/html/2610.15093)
- Flash High vs Pro High is 78.6 vs 79.4 on SWE Verified, but 56.6 vs 63.3 on Terminal Bench 2.0. — [arXiv 2606.19348](https://arxiv.org/html/2606.19348)
- A simple small-first cascade gives 16–33% savings without accuracy loss and nearly matches an oracle. — [arXiv 2611.24324](https://arxiv.org/abs/2611.24324)
- A fresh-conversation escalation does as well as or better than continuing. — [arXiv 2611.38055](https://arxiv.org/abs/2611.38055); [SWE-Router](https://arxiv.org/html/2607.00053)
- Off-peak pricing is 50% of peak. — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- Turn count explains 84% of cost variance. — [TurnCost](https://arxiv.org/abs/2610.15093)
- A strong lead with cheaper workers outperformed the single strong model by 90.2% in research tasks (2025). — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Prompt-only routers hit an error floor on agentic SWE. — [SWE-Router](https://arxiv.org/abs/2607.00053)
- Quality estimators are the crux of routing. — [arXiv 2410.10347](https://arxiv.org/abs/2410.10347)

### Inferences
1. **Cache hygiene and measurement (highest leverage, low effort).**
   - Keep each thread's system prompt and tools byte-stable.
   - Append-only history; volatile content last.
   - Never switch a running thread's model or effort.
   - Show each thread's `prompt_cache_hit_tokens / (hit + miss)` in the UI.
   - A thread under about 90% hits is the alarm.
2. **Per-role defaults instead of one fixed model per thread.**
   - Coordinator: Pro at High.
   - Implementer, explorer and reviewer threads: Flash at High.
   - Allow a Pro preset for threads tagged terminal/ops, long-horizon or research.
   - The current preset system already carries model per spawn, so this is preset content more than code.
3. **Escalate on failure, as a new thread.**
   - On failing tests or builds, or no progress after N turns, re-spawn with a compact brief (goal, attempts, failing output).
   - Escalate first to Flash at Max, then to Pro at High or Max.
   - The coordinator decides, using the test result as the quality signal.
4. **Effort policy.**
   - Non-think for mechanical tasks and for coordinator housekeeping, such as summarising reports.
   - High by default.
   - Max only as an escalation step.
   - Output is 200x (Flash) or 90x (Pro) the price of a cached input token, so trimming reasoning output is the next biggest knob after caching.
5. **Off-peak scheduling.** Queue swarm or batch spawns to start outside 01–04 and 06–10 UTC on weekdays: a flat 50% cut.
6. **Report discipline.**
   - Short structured reports with links to artifacts.
   - Drop "no change" turn reports.
   - Keeps the coordinator's growth (roughly quadratic cached reads) small and delays compaction, and each compaction costs a full miss.
7. **Ledger and budgets.**
   - Per call, record thread, project, model, effort, hit/miss/output tokens and a peak flag.
   - Price, aggregate per thread and project, show in the UI.
   - Soft alert at about 80% of a project budget; at the cap, refuse new spawns.
   - Name the fields after the OTel GenAI metrics so Langfuse or other backends can ingest them later.
8. **Do not build now:**
   - learned or commercial routers;
   - per-turn model routing inside a thread, which breaks the cache;
   - weak-model observation compression: with DeepSeek's cache prices, delegation breaks even only after about 7 (Pro→Flash) to 50 (Flash→Flash) remaining turns, and plain truncation matched it.

   Revisit trajectory-conditioned routing in the style of SWE-Router only if the escalation logs show many wasted cheap runs.

### Gaps
- None of these levers has been measured on sensencajo itself. The expected savings are extrapolated from benchmarks and from other harnesses.
- The first step is to log hit/miss/output per thread for a week to get a baseline.
