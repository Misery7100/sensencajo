# Multi-agent orchestration topologies for LLM coding agents: evidence on performance and cost

Scope note: these notes cover topologies (orchestrator-workers, pipelines, evaluator-optimizer, hierarchical, best-of-n, map-reduce, debate/vote, blackboard, swarms/handoffs), when multi-agent helps or hurts, topology optimization, SWE-specific practice, and communication mechanisms. They are written for a coordinator-plus-worker-sessions system (sensencajo on DSH: one coordinator per project, threads in their own git worktrees, hub-and-spoke reports after every thread turn, no thread-to-thread messaging). Research date: 2026-12-16. Dates are given for every source; non-coding results are flagged.

## 1. What did Anthropic report about its multi-agent research system, and what does "Building effective agents" recommend?

### Takeaway
Anthropic's orchestrator-worker research system (Opus 4 lead, Sonnet 4 subagents) beat single-agent Opus 4 by 90.2% on an internal research eval, but used about 15x the tokens of a chat (agents alone use about 4x). It pays off for breadth-first, parallelizable, high-value tasks. Anthropic names most coding tasks as a poor fit because they need shared context and have many dependencies. "Building effective agents" says to start with the simplest pattern and add complexity only when it measurably helps.

### Cited Findings
**Multi-agent research system (published 2025-06-13)**
- Multi-agent system (Claude Opus 4 lead, Claude Sonnet 4 subagents) outperformed single-agent Claude Opus 4 by 90.2% on Anthropic's internal research eval. — [Anthropic, How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- On BrowseComp, three factors explained 95% of performance variance. Token usage alone explained 80%, and number of tool calls and model choice were the other two. In effect, multi-agent works largely because it spends more tokens in parallel, separate context windows. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Token multipliers: agents use about 4x the tokens of chat interactions, and multi-agent systems about 15x. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Model upgrade beat brute-force tokens: upgrading to Claude Sonnet 4 gave a larger gain than doubling the token budget on Claude Sonnet 3.7. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- When it pays off: heavy parallelization, information that exceeds one context window, many complex tools, breadth-first queries. It only makes sense when the task's value justifies the higher token cost. Poor fit: tasks that need shared context, have many inter-agent dependencies or need real-time coordination, and Anthropic cites "most coding tasks" as an example. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Effort scaling rules embedded in the lead's prompt: simple fact-finding uses 1 agent with 3–10 tool calls; direct comparisons use 2–4 subagents with 10–15 calls each; complex research uses more than 10 subagents with clearly divided responsibilities. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Delegation prompt contents: every subagent task needs an objective, an output format, guidance on tools and sources, and clear task boundaries. Vague delegation caused duplicated work: one subagent explored the 2021 chip crisis while two others both covered 2025 supply chains. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Parallelism: the lead spins up 3–5 subagents in parallel, and each subagent uses 3+ tools in parallel. Together this cut research time by up to 90% for complex queries. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Early failure modes: spawning 50 subagents for simple queries, endless searching for nonexistent sources, excessive updates that distracted other agents, and overinvestment in simple queries. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Tool design: a tool-testing agent that rewrote flawed MCP tool descriptions cut later task completion time by 40%. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Evaluation: start with about 20 real queries, since small samples suffice when effect sizes are large (e.g. 30%→80%). Use a single LLM-judge prompt that outputs a 0.0–1.0 score plus pass/fail against a rubric (factual accuracy, citation accuracy, completeness, source quality, tool efficiency). Judge the end state, not the path. Human testing still caught issues automation missed. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Communication: subagents write outputs to external storage (filesystem-style artifacts) and pass lightweight references back. This avoids a "game of telephone" and cuts token overhead. The research plan is saved to external memory because context beyond 200,000 tokens gets truncated. Near context limits, the system spawns fresh subagents with clean contexts. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)
- Execution: lead agents run subagents synchronously, which is simpler to coordinate but creates bottlenecks. Asynchronous execution adds result-coordination, state-consistency and error-propagation problems. Because agents are stateful and errors compound, the system resumes from checkpoints instead of restarting. — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)

**Building effective agents (published 2024-12-19)**
- Core rule: "we recommend finding the simplest solution possible, and only increasing complexity when needed". Agents trade latency and cost for performance. — [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- Patterns and when to use each:
  - Prompt chaining: fixed sequential subtasks, with programmatic gates between them.
  - Routing: classify the input and send it to a specialized handler, e.g. easy queries to smaller models.
  - Parallelization: *sectioning* runs independent subtasks; *voting* runs the same task several times for confidence.
  - Orchestrator-workers: subtasks can't be predicted in advance. The guide's own example is "multi-file code changes".
  - Evaluator-optimizer: evaluation criteria are clear and iteration measurably helps.

  — [Anthropic](https://www.anthropic.com/engineering/building-effective-agents)
- Three principles: keep the design simple, make planning steps transparent, and engineer the agent-computer interface (tool docs and tests). In Anthropic's SWE-bench work, the team spent more time on tools than on the overall prompt. For example, it required absolute filepaths after relative ones caused errors. — [Anthropic](https://www.anthropic.com/engineering/building-effective-agents)
- On coding agents: automated tests verify functionality, but "human review remains crucial for ensuring solutions align with broader system requirements." — [Anthropic](https://www.anthropic.com/engineering/building-effective-agents)

**Context engineering (published 2025-09-29)**
- Sub-agents work with clean context windows and each "returns only a condensed, distilled summary of its work", often 1,000–2,000 tokens. Compaction suits long back-and-forth. Structured note-taking (NOTES.md, to-do lists) "excels for iterative development with clear milestones". Multi-agent suits "complex research and analysis where parallel exploration pays dividends". — [Anthropic, Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)

### Inferences
- The 80%-of-variance-is-tokens finding means multi-agent is mostly a way to spend more tokens productively in parallel, isolated contexts. If a task can't use more tokens productively (sequential, tightly coupled), adding workers adds cost without benefit.
- Effort-scaling rules and the four-part delegation template are directly portable into a coordinator's role brief. Without them, the documented failure modes (50 subagents for a simple query, duplicated work) are likely.
- "Excessive updates that distracted other agents" is a warning for a design where every thread reports after every turn. Turn-level reports should be compact and structured, with details left on disk.

### Gaps
- Anthropic did not publish absolute token counts or dollar costs per research query, only multipliers.
- No Anthropic figure isolates the gain from the multi-agent structure itself versus simply spending more tokens. The 80% variance finding suggests much of it is tokens.

## 2. What does Cognition's "Don't build multi-agents" argue, and how does it square with orchestrator-worker success?

### Takeaway
Cognition (2025-06-12) argued that parallel agents make conflicting implicit decisions because they don't share full context, so the default should be a single-threaded agent. Its 2026-04-22 follow-up keeps that view for parallel *writers*, but says multi-agent works when "writes stay single-threaded": read-only subagents, a fresh-context reviewer in a generator-verifier loop, a "smart friend" advisor, and a manager splitting work into child sessions. This matches the orchestrator-worker successes, which mostly involve read-only or cleanly partitioned work.

### Cited Findings
- Two principles: "Share context, and share full agent traces, not just individual messages", and "Actions carry implicit decisions, and conflicting decisions carry bad results." — [Cognition, Don't Build Multi-Agents (2025-06-12)](https://cognition.com/blog/dont-build-multi-agents)
- Flappy Bird example: the task is split into a background subagent and a bird subagent. One builds a Super Mario-like background, and the bird doesn't match the style. Even with shared context, the subagents' unstated assumptions diverged. — [Cognition 2025](https://cognition.com/blog/dont-build-multi-agents)
- Recommended defaults: a single-threaded linear agent, and for long tasks a context-compression model that condenses history into key details, events and decisions. Cognition fine-tuned smaller models for this compression. — [Cognition 2025](https://cognition.com/blog/dont-build-multi-agents)
- On Claude Code (as of June 2025): its subagents don't work in parallel with the main agent and mostly answer well-defined questions rather than write code. Their main benefit is keeping investigative work out of the main history. — [Cognition 2025](https://cognition.com/blog/dont-build-multi-agents)
- Follow-up thesis: parallel-writer swarms still lack meaningful adoption, and unstructured swarms are "mostly a distraction". What works is a narrower class where "writes stay single-threaded" and other agents add intelligence. — [Cognition, Multi-Agents: What's Actually Working (2026-04-22)](https://cognition.com/blog/multi-agents-working)
- Generator-verifier review: Devin and Devin Review iterate so most bugs are fixed before a human opens the PR. Devin Review catches "an average of 2 bugs per PR," and "roughly 58% are severe." The reviewer starts with clean context and sees only the diff. Its findings are then filtered against the coder's broader context (user instructions, decisions) to avoid loops and out-of-scope work. — [Cognition 2026](https://cognition.com/blog/multi-agents-working)
- Smart Friend (advisor model): a small, fast primary model calls a larger model as a tool and shares "a fork of the full context". It underperformed with SWE-1.5 as primary ("too wide in exactly the places that mattered") but "works today when both models are strong." — [Cognition 2026](https://cognition.com/blog/multi-agents-working)
- Manager of Devins: a manager splits the task, spawns child Devins and coordinates them through an internal MCP ("map-reduce-and-manage"). Observed problems: managers trained on small-scope delegation are over-prescriptive, agents assume shared state with children, and cross-agent messaging doesn't happen by default. — [Cognition 2026](https://cognition.com/blog/multi-agents-working)
- Secondary, unverified against the primary page: Devin CLI docs reportedly say subagents improved coding performance and reduced cost in Cognition's measurements, while nested subagents can sharply raise cost. — [Devin docs, subagents (via search snippet)](https://docs.devin.ai/cli/subagents.md)

### Inferences
- Reconciliation: orchestrator-worker succeeds where workers are read-only (research, search, review) or own disjoint deliverables against an explicit spec, and where a single integrator holds the decisions. It fails when several writers make overlapping, unstated design decisions. The spec is the tool for turning implicit decisions into explicit shared context.
- For sensencajo, one writer per worktree, with the coordinator holding decisions and the spec, fits Cognition's "single-threaded writes". The lack of thread-to-thread messaging is a feature here, not a gap, provided each thread's scope is disjoint.
- Cognition's review-filtering step (reviewer findings checked against the writer's context and instructions) is a concrete mitigation for the reviewer-always-finds-something problem (see section 5).

### Gaps
- Cognition gives no cost figures for the manager pattern or the review loop, only qualitative warnings ("an explosion of costs").

## 3. What does the MAST taxonomy ("Why Do Multi-Agent LLM Systems Fail?") find?

### Takeaway
Across 1,600+ traces from 7 open-source multi-agent frameworks, failure rates ranged from 41% to 86.7%. Failures split roughly 44% system design and specification, 32% inter-agent misalignment, and 24% task verification. The most common single modes are step repetition, reasoning-action mismatch, being unaware of termination conditions, and disobeying the task spec. Tactical fixes (better role prompts, an added verifier) help moderately (+9.4% to +15.6% on ChatDev) but don't solve the problem.

### Cited Findings
- Dataset and method: MAST-Data has 1,600+ annotated traces across 7 MAS frameworks (MetaGPT, ChatDev, HyperAgent, AppWorld, AG2/MathChat, Magentic-One, OpenManus). The taxonomy was built from 150 traces with inter-annotator kappa = 0.88. It has 14 failure modes in 3 categories, and an LLM-as-judge annotator is released. Submitted 2025-03-17, revised 2025-10-26 (v3). — [Cemri et al., arXiv 2503.13657](https://arxiv.org/abs/2503.13657)
- "Our empirical analysis reveals 41% to 86.7% failure rate on 7 state-of-the-art (SOTA) open-source MAS." — [arXiv 2503.13657 (HTML)](https://arxiv.org/html/2503.13657)
- Prevalence per mode, of 1,642 traces in the v3 HTML. Category totals are summed from the per-mode figures by me, not stated in the paper.
  - **FC1 System design (≈44.2%)**: FM-1.1 disobey task specification 11.8%; FM-1.2 disobey role specification 1.5%; FM-1.3 step repetition 15.7%; FM-1.4 loss of conversation history 2.8%; FM-1.5 unaware of termination conditions 12.4%.
  - **FC2 Inter-agent misalignment (≈32.4%)**: FM-2.1 conversation reset 2.2%; FM-2.2 fail to ask for clarification 6.8%; FM-2.3 task derailment 7.4%; FM-2.4 information withholding 0.85%; FM-2.5 ignored other agent's input 1.9%; FM-2.6 reasoning-action mismatch 13.2%.
  - **FC3 Task verification (≈23.5%)**: FM-3.1 premature termination 6.2%; FM-3.2 no or incomplete verification 8.2%; FM-3.3 incorrect verification 9.1%.

  — [arXiv 2503.13657 (HTML)](https://arxiv.org/html/2503.13657)
- Interventions (ChatDev, GPT-4o): role and workflow changes such as giving the CEO agent the final say gave +9.4% task success. Adding a high-level verification step gave +15.6% on ProgramDev, the largest improvement reported. The authors conclude that tactical fixes are "not consistent" and that "task completion rates still remain low", so structural redesign is needed. — [arXiv 2503.13657 (HTML)](https://arxiv.org/html/2503.13657)
- Abstract framing: "performance gains on popular benchmarks are often minimal". The failures studied cover coding, math and general-agent tasks with GPT-4, Claude 3, Qwen2.5 and CodeLlama. — [arXiv 2503.13657](https://arxiv.org/abs/2503.13657)

### Inferences
- About 44% of failures trace to specification and system design: disobeying the task spec, unclear termination, and looping. That makes the coordinator's spec and task brief the highest-leverage cost control. A precise brief with a definition of done and stop conditions targets FM-1.1, FM-1.3 and FM-1.5 directly.
- About 24% are verification failures, so an independent verification step (tests plus a fresh-context reviewer) is the second lever, consistent with the +15.6% ChatDev result and Cognition's review loop.
- FM-2.2 "fail to ask for clarification" (6.8%) argues for a thread report format that surfaces open questions and blocking ambiguities to the coordinator, rather than workers guessing.
- MAST traces come mostly from 2024-era models and conversational MAS frameworks. Absolute failure rates are likely lower with 2026 models, but the category distribution is still the best available guide.

### Gaps
- The per-framework failure rates (Figure 5) and the AG2 intervention numbers were not in the retrieved text.
- No MAST analysis targets worktree-isolated coding sessions specifically.

## 4. What did GPTSwarm, G-Designer, AgentPrune, MacNet, Mixture-of-Agents, "More agents is all you need", AFlow and recent scaling studies find about topology, scale and cost?

### Takeaway
Topology matters, and most communication is redundant. Learned or pruned topologies match or beat dense ones while cutting tokens by 28–95% (AgentPrune, G-Designer), and searched workflows let small models beat GPT-4o at about 4.6% of the cost (AFlow). Plain sampling and voting scale reliably ("More agents"), and voting explains most of the gains attributed to debate. The largest controlled study (Google/MIT, 2025–26) finds multi-agent helps on decomposable tasks (+80.8%) and hurts on sequential ones (up to −70%). It also finds centralized hub-and-spoke contains error amplification far better than independent agents (4.4x vs 17.2x). Almost all of these results come from non-SWE or small-function benchmarks.

### Cited Findings
**Controlled scaling study (most directly relevant)**
- "Towards a Science of Scaling Agent Systems" (arXiv v1 2025-12-09; v3 2026): five architectures (single, independent, centralized, decentralized, hybrid), three LLM families, standardized tools, prompts and compute. Relative change versus single agent ranges "from +80.8% on decomposable financial reasoning to -70.0% on sequential planning". Coordination yields diminishing returns once the single-agent baseline exceeds a certain level ("capability saturation"). Tool-heavy tasks incur multi-agent overhead. Architectures without centralized verification propagate errors more. The fitted model picks the best architecture for 87% of held-out configurations. — [Kim et al., arXiv 2512.08296](https://arxiv.org/abs/2512.08296)
- Version discrepancy: the v3 abstract reports 260 configurations over six benchmarks with cross-validated R²=0.373. The Google Research blog (2026-01-28) reports 180 configurations over four benchmarks (Finance-Agent, BrowseComp-Plus, PlanCraft, Workbench) with R²=0.513. — [arXiv 2512.08296](https://arxiv.org/abs/2512.08296); [Google Research blog](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/)
- Error amplification: independent multi-agent systems reach 17.2x, while centralized systems contain it to 4.4x because the orchestrator acts as a "validation bottleneck". Every multi-agent variant degraded sequential planning (PlanCraft) by 39–70%. Coordination overhead grows disproportionately with tool count; the blog cites a coding agent with 16+ tools. — [Google Research blog, 2026-01-28](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/)
- Caveat: search excerpts of the paper distinguish a task-level amplification factor (≈1.1–1.3) from a trace-level factor (≈4–17). The 17.2x/4.4x figures appear to be trace-level, i.e. extra wasted work rather than 17x more wrong answers. I could not confirm this from the primary text. — [arXiv 2512.08296 HTML v1](https://arxiv.org/html/2512.08296v1)

**Topology optimization and communication pruning**
- GPTSwarm (2024-02-26, ICML 2024): models agents as computational graphs and optimizes node prompts and edge connectivity, i.e. which agents talk to which. Its abstract gives no headline numbers, and I did not retrieve them. — [Zhuge et al., arXiv 2402.16823](https://arxiv.org/abs/2402.16823)
- G-Designer (2024-10-15): a graph auto-encoder designs a task-adaptive communication topology. It reaches 84.50% on MMLU and 89.90% pass@1 on HumanEval, cuts token consumption by up to 95.33% on HumanEval, and loses only 0.3% accuracy under agent adversarial attack. Results are on MMLU, GSM8K and HumanEval-style benchmarks, not repo-level SWE. — [Zhang et al., arXiv 2410.11782](https://arxiv.org/abs/2410.11782)
- AgentPrune (2024-10-03): identifies "communication redundancy" and prunes the spatial-temporal message graph in one shot. It matches state-of-the-art topologies at $5.6 versus their $43.7, reduces tokens by 28.1%–72.8% when plugged into existing frameworks, and gains 3.5%–10.8% under adversarial agents. — [Zhang et al., arXiv 2410.02506](https://arxiv.org/abs/2410.02506)
- AFlow (2024-10-14; ICLR 2025): uses Monte Carlo Tree Search over code-represented workflows. It improves 5.7% on average over state-of-the-art baselines across six benchmarks, and "enables smaller models to outperform GPT-4o on specific tasks at 4.55% of its inference cost in dollars." — [Zhang et al., arXiv 2410.10762](https://arxiv.org/abs/2410.10762)

**Scale**
- MacNet (2024-06-11): organizes agents as DAGs and supports collaboration among over a thousand agents. "Irregular topologies outperform regular ones". Performance follows a logistic ("collaborative scaling law") curve, i.e. saturates, as agents are added. Evidence comes from ChatDev-style software and reasoning tasks, not repo-level issue resolution. — [Qian et al., arXiv 2406.07155](https://arxiv.org/abs/2406.07155)
- "More Agents Is All You Need" (2024-02-03): "simply via a sampling-and-voting method, the performance of large language models (LLMs) scales with the number of agents instantiated." It is orthogonal to other methods, and the gain correlates with task difficulty. — [Li et al., arXiv 2402.05120](https://arxiv.org/abs/2402.05120)
- Mixture-of-Agents (2024-06-07): layers of LLMs, each seeing all outputs of the previous layer. Open-source-only MoA scored 65.1% on AlpacaEval 2.0 versus 57.5% for GPT-4o. This is a chat-quality benchmark, not coding, and every layer multiplies calls. — [Wang et al., arXiv 2406.04692](https://arxiv.org/abs/2406.04692)

**Debate versus voting (2025–2026; reasoning and NLP benchmarks, not coding)**
- "Majority Voting alone accounts for most of the performance gains typically attributed to MAD [multi-agent debate]". Debate induces a martingale over beliefs, so it "does not improve expected correctness" unless biased toward correction. "Simple ensembling methods remain strong and more reliable alternatives." — [Choi et al., Debate or Vote, arXiv 2508.17536 (2025-08)](https://arxiv.org/abs/2508.17536)
- Voting protocols improve reasoning tasks by 13.2% and consensus protocols improve knowledge tasks by 2.8% over other decision protocols. More agents help, but "more discussion rounds before voting reduce" performance. — [Kaesberg et al., arXiv 2502.19130 (2025-02)](https://arxiv.org/abs/2502.19130)
- In a controlled logic-puzzle debate study, intrinsic reasoning strength and group diversity drive success, and "majority pressure suppresses independent correction". — [Wu et al., arXiv 2511.07784 (2025-11)](https://arxiv.org/abs/2511.07784)
- Because LLM errors are correlated, roughly 1 in 4 divergent cases had the minority correct (three heterogeneous LLMs, six benchmarks). — [He et al., Minority Sentinel, arXiv 2606.29270 (2026-06)](https://arxiv.org/abs/2606.29270)

### Inferences
- A good topology, per this evidence: sparse and centralized, meaning a hub that validates (contains error amplification), with workers that don't chatter, and as few edges as the task allows. Pruning results (28–95% token cuts at equal accuracy) suggest that most messages in dense multi-agent chats are waste. Sensencajo's no-thread-to-thread rule already enforces sparsity.
- Choose topology by task structure, not by default. Parallelize only when the work decomposes. Keep sequential, tightly dependent work in one session. Where a single strong agent already does well (capability saturation), extra agents add mostly cost.
- For selection among parallel outputs, voting or test-based selection beats debate on reliability and cost. Debate helps mainly with diverse models and a correction-biased protocol.
- Transfer caution: G-Designer, AgentPrune, AFlow, MoA and "More agents" were measured on short-answer or function-level benchmarks (MMLU, GSM8K, HumanEval, AlpacaEval). Token-reduction percentages will not carry over directly to long-horizon repo work.

### Gaps
- Headline numbers for GPTSwarm and the token/cost data for MoA and "More agents" were not retrieved.
- I found no topology-optimization paper evaluated on SWE-bench-style multi-file, multi-session work.

## 5. For coding, what do Agentless, SWE-agent, OpenHands, Claude Code subagents and agent teams, Codex, Devin and practitioners report about parallel attempts, selection, review agents, context isolation and many agents in worktrees?

### Takeaway
On SWE-bench, the reliable multi-agent win is parallel sampling plus selection: generate N independent attempts, discard those that fail visible tests, and pick with a learned critic or scoring model. This adds about 6–8 points on SWE-bench Verified at roughly N times the cost. Simple fixed pipelines (Agentless) and good tool interfaces (SWE-agent) matter as much as autonomy. In practice (Claude Code, Cognition, Cursor, Anthropic's C compiler), the working recipe is: one writer per isolated checkout with disjoint files, fresh-context read-only reviewers, a planner-worker hierarchy rather than flat swarms, tests as the oracle, and human review as the bottleneck.

### Cited Findings
**Pipelines, interfaces and sampling with selection**
- Agentless (2024-07-01) uses a fixed three-phase pipeline (localization → repair → patch validation) without letting the LLM choose next actions. It reached 32.00% on SWE-bench Lite (96 fixes) at $0.70 per issue, the best among open-source agents at the time. Its patch validation samples candidates and filters them with regression and reproduction tests. — [Xia et al., arXiv 2407.01489](https://arxiv.org/abs/2407.01489)
- SWE-agent (2024-05-06): a custom agent-computer interface (ACI) for editing, navigation and testing reached 12.5% pass@1 on SWE-bench and 87.7% on HumanEvalFix. Interface design drives agent behaviour. — [Yang et al., arXiv 2405.15793](https://arxiv.org/abs/2405.15793)
- CodeMonkeys (2025-01-24) scales "serial" compute (iterations per trajectory) and "parallel" compute (trajectories per issue). Selection combines voting over model-generated tests with a final selection trajectory. It reached 57.4% on SWE-bench Verified with a budget of about $2,300. Selecting over an ensemble of edits from top submissions reached 66.2%, beating the best single member. — [Ehrlich et al., arXiv 2501.14723](https://arxiv.org/abs/2501.14723)
- Claude 4 launch (2025-05-22): SWE-bench Verified was 72.5% (Opus 4) and 72.7% (Sonnet 4) standard, and 79.4% and 80.2% with "parallel test-time compute". The method: "We sample multiple parallel attempts"; "We discard patches that break the visible regression tests in the repository, similar to the rejection sampling approach adopted by Agentless"; "We then use an internal scoring model to select the best candidate". — [Anthropic, Introducing Claude 4](https://www.anthropic.com/news/claude-4)
- OpenHands (2025-04): Claude 3.7 Sonnet at temperature 1.0 with a trained critic (Qwen2.5-Coder-32B fine-tuned on SWE-Gym rollouts) choosing among attempts improved log-linearly from 60.6% (single rollout) to 66.4% (5 attempts) on SWE-bench Verified. A later critic work (2026-03) reports critic-guided Best@8 of 73.8% versus 57.9% random selection on the mixed-outcome subset, and critic rubrics adding up to 15.9 points. These numbers come from search excerpts of the OpenHands blog and paper. — [OpenHands blog](https://openhands.dev/blog/sota-on-swe-bench-verified-with-inference-time-scaling-and-critic-model); [OpenHands 2026 blog](https://openhands.dev/blog/20260305-learning-to-verify-ai-generated-code); [arXiv 2603.03800](https://arxiv.org/abs/2603.03800)

**Claude Code subagents and agent teams (docs, retrieved 2026-12)**
- Subagents report results back to the caller, with summarized results and lower token cost. Agent teams are fully independent sessions that message each other and share a task list, at higher cost. Agent teams "use significantly more tokens than a single session" and "work best when teammates can operate independently. For sequential tasks, same-file edits, or work with many dependencies, a single session or subagents are more effective." — [Claude Code docs, agent teams](https://code.claude.com/docs/en/agent-teams)
- Sizing: "Start with 3-5 teammates for most workflows… Three focused teammates often outperform five scattered ones." 5–6 tasks per teammate. Tasks that are too small cost more in coordination than they gain; tasks that are too large run too long without check-ins. "Token costs scale linearly." — [Claude Code docs, agent teams](https://code.claude.com/docs/en/agent-teams)
- Recommended first uses are research and review, not parallel implementation: "Two teammates editing the same file leads to overwrites. Break the work so each teammate owns a different set of files." Quality gates use hooks (TeammateIdle, TaskCreated, TaskCompleted, where exit code 2 blocks the action and sends feedback). Teams can't nest. — [Claude Code docs, agent teams](https://code.claude.com/docs/en/agent-teams)
- Cost: "Agent teams use approximately 7x more tokens than standard sessions when teammates run in plan mode." The docs recommend cheaper models for teammates, small teams and focused spawn prompts. Enterprise average spend is about $13 per developer per active day ($150–250 per month), under $30 per active day for 90% of users. Subagent prompt cache lasts 5 minutes by default. — [Claude Code docs, costs](https://code.claude.com/docs/en/costs)
- Best-practices guidance:
  - "Handing the same task to a subagent doesn't make the answer any better. A fresh reviewer does help, because it hasn't seen your reasoning."
  - A fresh subagent "first has to gather context your conversation already had, so it can end up slower".
  - Use `model: haiku` for simple subagent jobs.
  - A read-only reviewer is one with only `tools: Read, Grep, Glob`.
  - Review against SPEC.md with "skip style", because "A reviewer that's asked to find problems will always find something".
  - Interview the user, write SPEC.md, then "start a fresh session to build from it".
  - Parallel sessions each get their own worktree; `/batch` splits a big mechanical change into 5–30 units, each in its own worktree.

  — [Claude Code docs, best practices](https://code.claude.com/docs/en/best-practices)

**Large parallel coding runs (practitioner and lab reports, 2025–2026)**
- Anthropic C compiler (2026-02-05, Nicholas Carlini): 16 parallel Claude instances, nearly 2,000 Claude Code sessions over two weeks, just under $20,000 in API cost, 2B input and 140M output tokens (Opus 4.6). The output was a 100,000-line Rust C compiler that builds Linux 6.9 on x86, ARM and RISC-V, with about 99% pass on the GCC torture suite.
  - Coordination: no orchestrator. Each agent had its own Docker container and clone of a bare git upstream. Tasks were claimed via lock files in `current_tasks/`. Merge conflicts were "frequent" but handled by Claude.
  - Lessons: the verifier must be nearly perfect, or agents solve the wrong problem. Use CI to stop regressions. Avoid context pollution (short output, details logged to files, grep-able ERROR lines). Add a `--fast` 1%/10% deterministic test sample because agents are "time blind". When everyone collided on one giant task (the kernel), GCC was used as a known-good oracle so different agents could fix different files. Agents kept READMEs and progress files because each started fresh.
  - Specialized roles: dedup, performance, codegen efficiency, Rust design critique, docs.
  - Limit: new features often broke existing functionality.

  — [Anthropic, Building a C compiler with a team of parallel Claudes](https://www.anthropic.com/engineering/building-c-compiler)
- Cursor, scaling long-running autonomous coding (2026-01-14, Wilson Lin), with hundreds of concurrent agents on one project:
  - Flat peers with a lock-guarded shared file failed: "Twenty agents would slow down to the effective throughput of two or three". Optimistic concurrency was simpler but left agents "risk-averse", avoiding hard tasks.
  - What worked: planners, which spawn sub-planners recursively, create tasks. Workers finish tasks without coordinating with anyone, and a judge decides each cycle whether to continue, with fresh restarts against drift.
  - An integrator/reviewer role "created more bottlenecks than it solved" and was removed.
  - GPT-5.2 outperformed Opus 4.5 on extended autonomous work ("Opus 4.5 tends to stop earlier and take shortcuts"); the team picks a model per role. "The harness and models matter, but the prompts matter more."
  - Outputs: a browser with over 1M LoC in about a week, and a Solid→React migration over 3 weeks (+266K/−193K).

  — [Cursor, Scaling long-running autonomous coding](https://cursor.com/blog/scaling-agents)
- Cursor, Towards self-driving codebases (2026-02-05):
  - Structure: a root planner does no coding. Sub-planners own slices. Workers write one handoff per task ("notes, concerns, deviations, findings, thoughts, and feedback") delivered to the requesting planner as a follow-up message.
  - Throughput: peak of "~1,000 commits per hour across 10M tool calls" in a week, with several hundred agents.
  - Error policy: they accept a small, constant error rate, because requiring 100% correctness before each commit serialized everything; a final green branch or fixup pass may be needed.
  - Prompting: use constraints rather than instructions ("No TODOs, no partial implementations") and concrete ranges ("Generate 20-100 tasks").
  - Failure modes: an over-loaded continuous executor claimed premature completion; disk I/O became the bottleneck; agents rewrote `scratchpad.md` instead of appending.

  — [Cursor, Towards self-driving codebases](https://cursor.com/blog/self-driving-codebases)
- Simon Willison (2025-10-05): "the natural bottleneck on all of this is how fast I can review the results". Work that parallelizes well: research and proofs of concept, codebase questions, small low-stakes maintenance, and "directed work" from his own detailed spec, which is easier to review. He uses fresh checkouts rather than worktrees and lands only one significant change at a time. — [Simon Willison, Embracing the parallel coding agent lifestyle](https://simonwillison.net/2025/Oct/5/parallel-coding-agents/)
- Cognition (2026-04): Devin plus Devin Review (fresh context, diff only, findings filtered against the coder's context) catches about 2 bugs per PR, about 58% severe (see section 2). — [Cognition](https://cognition.com/blog/multi-agents-working)
- OpenAI's agent guide distinguishes a "manager" pattern (one agent calls specialists as tools and keeps control) from decentralized "handoffs" (peers transfer control), and advises growing incrementally from a single agent. This is based on secondary summaries plus OpenAI's current orchestration docs; the PDF was not read directly. — [OpenAI, A practical guide to building agents (PDF)](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf); [OpenAI docs, orchestration and handoffs](https://developers.openai.com/api/docs/guides/agents/orchestration)

### Inferences
- Best-of-N with test-filtering and critic selection is the best-evidenced way to buy SWE accuracy with parallel compute: about +6–7 points at N≈5 (60.6→66.4 OpenHands; 72.5→79.4 Claude Opus 4). Costs scale roughly linearly with N, and gains are log-linear, so it is worth it only for hard, high-value tasks that have a test oracle. Sensencajo's worktree-per-thread model maps naturally to this: N threads on the same spec, a coordinator or judge selects, the losers are archived.
- Isolation by worktree solves file collisions but not semantic collisions. The Cursor, Carlini and Claude Code reports all converge on disjoint ownership (files or modules), a planner that partitions the work, and frequent integration against tests.
- Integrator or reviewer roles placed *in the critical path* of a large swarm become bottlenecks (Cursor). Reviewers work best as an asynchronous gate per deliverable (Cognition, Claude Code `/code-review`), not as a central merge funnel.
- Model choice per role is a stronger lever than one fixed model everywhere. Evidence: Anthropic used an Opus lead with Sonnet workers, Cursor picks a model per role, Claude Code recommends Haiku for simple subagents, and Anthropic found a better model beat 2x tokens.

### Gaps
- OpenAI Codex: I did not retrieve a primary source on Codex's parallel or best-of-N task attempts or their measured effect.
- Devin's manager-of-Devins has no published success or cost metrics.
- No controlled study compares worktree-parallel implementation against a single sequential agent on the same multi-feature backlog for quality and cost. The evidence is case reports (Cursor, Carlini).
- A secondary headline ("Cursor's agent swarm suggests cheaper models can handle most coding when frontier models plan the work", [The Decoder](https://the-decoder.com/cursors-agent-swarm-suggests-cheaper-models-can-handle-most-coding-when-frontier-models-plan-the-work/)) was not verified against Cursor's own text.

## 6. What patterns does the evidence suggest for (a) spec-writing by a coordinator, (b) delegating implementation, (c) independent review, (d) research fan-out and (e) swarm runs, including communication mechanisms?

### Takeaway
Use the hub-and-spoke coordinator as the single owner of decisions and specs. Delegate only decomposable work with a four-part brief and a definition of done. Keep one writer per worktree on disjoint files. Add fresh-context, read-only, spec-anchored reviewers. Fan out read-only research 3–5 wide on cheaper models. Reserve swarms and best-of-N for tasks with a strong automated oracle and explicit budgets. Communicate through files and structured handoffs, not transcripts or peer chatter.

### Cited Findings
**(a) Spec-writing by the coordinator**
- Interview the user until a spec can be written, save it to SPEC.md, then "start a fresh session to build from it, so the build begins with a clean context and a written definition of done". The same file anchors later review. — [Claude Code docs, best practices](https://code.claude.com/docs/en/best-practices)
- GitHub Spec Kit (2025-09) puts the spec at the centre: spec → plan → tasks, with changes made by editing the spec and regenerating the plan. It works with Copilot, Claude Code and Gemini CLI. — [GitHub blog, Spec-driven development with AI](https://github.blog/ai-and-ml/generative-ai/spec-driven-development-with-ai-get-started-with-a-new-open-source-toolkit/); [Spec Kit](https://github.github.com/spec-kit/)
- Agents follow initial instructions strictly, good or bad, so invest heavily in them. An initial spec produced an architecture unfit for a full browser. — [Cursor, self-driving codebases](https://cursor.com/blog/self-driving-codebases)
- Spec and role violations plus unclear termination account for about 44% of MAS failures. — [MAST](https://arxiv.org/html/2503.13657)

**(b) Delegating implementation**
- Orchestrator-workers fits when subtasks can't be predicted in advance, e.g. multi-file changes. — [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- Each task gets an objective, output format, tools and sources guidance, and boundaries. — [Anthropic research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- Each teammate owns a different set of files. Tasks are self-contained units with a clear deliverable. Sequential or same-file work stays in one session. — [Claude Code agent teams](https://code.claude.com/docs/en/agent-teams)
- Sequential tasks degrade by 39–70% under multi-agent; centralized coordination contains errors. — [Google Research](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/)
- Give each worker a verification target (tests, expected output). — [Claude Code costs](https://code.claude.com/docs/en/costs)
- Write directed work from a detailed spec to make review feasible. — [Willison](https://simonwillison.net/2025/Oct/5/parallel-coding-agents/)
- Managers can be over-prescriptive, and children assume shared state that doesn't exist. — [Cognition 2026](https://cognition.com/blog/multi-agents-working)

**(c) Independent review**
- The reviewer starts from clean context and sees only the diff. Its findings are filtered against the writer's context to avoid loops and scope creep. Result: about 2 bugs per PR, about 58% severe. — [Cognition 2026](https://cognition.com/blog/multi-agents-working)
- A fresh reviewer helps because "it hasn't seen your reasoning". Make it read-only via tool restriction. Review against the spec and "skip style". — [Claude Code best practices](https://code.claude.com/docs/en/best-practices)
- Adding a verification step gave +15.6% on ChatDev. Verification failures are about 23.5% of MAS failures. — [MAST](https://arxiv.org/html/2503.13657)
- Split review into distinct lenses (security, performance, tests) so they don't overlap, and have the lead synthesize. — [Claude Code agent teams](https://code.claude.com/docs/en/agent-teams)
- Evaluator-optimizer fits when criteria are clear and iteration measurably helps. — [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)

**(d) Research fan-out**
- Use 3–5 parallel subagents, each with 3+ parallel tool calls; this cut time by up to 90%. Scale effort to complexity (1 agent; 2–4; 10+). Outputs go to files, with references passed back. — [Anthropic research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- Read-only subagents are where multi-agent works first. — [Cognition 2026](https://cognition.com/blog/multi-agents-working)
- Start agent teams with research and review. — [Claude Code agent teams](https://code.claude.com/docs/en/agent-teams)
- Use Haiku for simple subagent jobs. — [Claude Code best practices](https://code.claude.com/docs/en/best-practices)
- Competing-hypothesis debugging: teammates try to disprove each other's theories to avoid anchoring. — [Claude Code agent teams](https://code.claude.com/docs/en/agent-teams)
- Counterweight: majority pressure suppresses correction, and voting explains most debate gains. — [arXiv 2508.17536](https://arxiv.org/abs/2508.17536); [arXiv 2511.07784](https://arxiv.org/abs/2511.07784)

**(e) Swarm runs**
- Flat lock-based swarms collapse (20 agents at the throughput of 2–3). A planner, sub-planner and worker hierarchy with a judge and fresh restarts works. Integrators bottleneck. — [Cursor 2026-01](https://cursor.com/blog/scaling-agents)
- Workers send handoffs to the requesting planner. A small constant error rate is accepted, followed by a fixup pass. Concrete task-count ranges in prompts. Watch infrastructure limits such as disk I/O and timeouts. — [Cursor 2026-02](https://cursor.com/blog/self-driving-codebases)
- 16 agents with lock files and no orchestrator worked because there was a near-perfect test oracle. Monolithic tasks had to be split with an oracle (GCC) so agents wouldn't collide. Cost was about $20k over 2 weeks. — [Anthropic C compiler](https://www.anthropic.com/engineering/building-c-compiler)
- Parallel-writer swarms still lack adoption, and unstructured swarms are "mostly a distraction". — [Cognition 2026](https://cognition.com/blog/multi-agents-working)
- Best-of-N on one task gives about +6–8 points on SWE-bench Verified with test-filtering and critic selection. — [Anthropic Claude 4](https://www.anthropic.com/news/claude-4); [OpenHands](https://openhands.dev/blog/sota-on-swe-bench-verified-with-inference-time-scaling-and-critic-model)

**Communication mechanisms**
- Summaries versus transcripts: subagents return condensed 1,000–2,000-token summaries. — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Write artifacts to the filesystem and pass references, to avoid a "game of telephone". — [Anthropic research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- Cognition's counter-position: share full traces, because summaries lose implicit decisions. Its 2026 smart-friend pattern shares "a fork of the full context". — [Cognition 2025](https://cognition.com/blog/dont-build-multi-agents); [Cognition 2026](https://cognition.com/blog/multi-agents-working)
- Shared files: progress files and READMEs for fresh agents. — [Carlini](https://www.anthropic.com/engineering/building-c-compiler)
- Rewriting a shared scratchpad and contending on a shared coordination file both failed at scale. — [Cursor 2026-02](https://cursor.com/blog/self-driving-codebases)
- A shared task list with file-locked claiming and dependency blocking; mailbox messaging. — [Claude Code agent teams](https://code.claude.com/docs/en/agent-teams)
- Pruning studies show most inter-agent messages are redundant (28–95% token reduction at equal accuracy on non-SWE benchmarks). — [AgentPrune](https://arxiv.org/abs/2410.02506); [G-Designer](https://arxiv.org/abs/2410.11782)

### Inferences
These are synthesis recommendations for sensencajo, derived from the findings above rather than stated by any single source.

- **Topology choice.** Sensencajo's hub-and-spoke with no thread-to-thread messaging matches the best-supported topology, both for error containment (centralized 4.4x vs independent 17.2x) and for Cognition's "single-threaded writes". Don't add peer messaging. Add a validation role at the hub instead: the coordinator reviews or dispatches a reviewer before accepting a thread's result.
- **Per-turn reports.** Because threads report after every turn, the coordinator's context is the scarce resource. Use a fixed, short handoff schema modeled on Cursor's handoff and Anthropic's 1–2k summaries: what was done, deviations from the spec, open questions or blockers, verification status (tests run and results), and file and commit references. Keep full transcripts and logs on disk for on-demand reading. This also counters the "excessive updates distracted other agents" failure.
- **Model routing instead of one fixed model per thread.** The strongest model goes to the coordinator, spec-writing and planning. Mid-tier models implement well-specified tasks with tests. The cheapest models do read-only lookups, log triage and simple research. A strong reviewer is worth it where bugs are costly. This follows Anthropic (Opus lead, Sonnet workers), Cursor (model per role), Claude Code docs (Haiku for simple subagents) and AFlow (small models at about 4.6% of cost on searched workflows). Expect routing to lower cost more than it lowers quality, provided the spec is good. That is a hypothesis to measure, not an established result.
- **Cost envelope per pattern** (multipliers relative to a single session):
  - Research fan-out runs about 3–5x the tokens, consistent with Anthropic's 15x-vs-chat versus 4x-for-a-single-agent.
  - Agent-team-style parallel implementation runs about 7x (Claude Code's plan-mode figure).
  - Best-of-N runs about N times the cost.
  - Swarms are bounded by explicit budgets; the reference point is about $20k for 2 weeks with 16 agents.

  The coordinator should apply Anthropic-style effort-scaling rules and refuse to fan out for simple tasks.
- **Pattern defaults:**
  - Spec: the coordinator interviews the owner and writes the spec. Implementation starts in a fresh thread.
  - Implementation: one writer thread per disjoint module or worktree, with a test-based definition of done.
  - Review: a fresh read-only reviewer thread or subagent sees the diff and the spec, with "skip style", and its findings are filtered by the coordinator.
  - Research: 3–5 read-only cheap workers writing files.
  - Swarm and best-of-N: only with a strong test oracle, a planner partition, a budget cap, periodic fresh restarts, and a final fixup or green-branch pass.
- **Unexplored lever.** Most of the topology-optimization literature points to one cheap lever that sensencajo has not exploited yet: pruning what the coordinator receives and forwards.

### Gaps
- No primary study measures the cost and quality of per-turn reporting versus end-of-task reporting in a coordinator-worker coding system.
- No controlled evidence on mixed-model routing for repo-level coding (strong planner with cheap implementers). Support is anecdotal (Cursor) or from non-SWE benchmarks (AFlow).
- No public data on how many parallel worktree threads a single human reviewer can sustain. Willison and Claude Code both name review as the bottleneck, but neither gives a number.
