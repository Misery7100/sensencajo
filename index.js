/** Host half of sensencajo: project registry, memory injection and write-back, worktree threads, and per-project coordinators. */
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, matchesGlob, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { DEFAULT_PEAK_HOURS, normalizeRule, ruleKey, cheapestStart, priceFactor, checkPrices, foldUsage, usageCost, pricedCost, prBody, prReplies, prTitle, REPLY_PREFIX, roundText, unanswered, localDay, periodDays, isPeak, parsePeakHours, reportStatus, catalogRejects, checkContract, contractText, criteriaNamed, reviewBrief, reviewLines, parseReview, failurePacket, checkTopic, cutMemory, newestMemory, datedLine, memoryPath, nextThreadName, openStore, parseCommand, projectForCwd, projectHome, reportText, slugify, usageSummary, writeAtomic } from './store.js'

// A locally linked bundle may not resolve DSH packages; apply() applies the same defaults without the schema.
let z
try {
  z = (await import('@deepseek-ai/schemastery')).default
} catch {}
// Adds the model-switch notice core sessions carry; a thread works without it when the package does not resolve.
let installModelSelection
try {
  ({ installModelSelection } = await import('@deepseek-ai/dsh-agent'))
} catch {}

const DEFAULTS = { root: join(homedir(), '.dsh', 'sensencajo'), memoryMaxChars: 8000, rulesMaxChars: 8000, refreshMs: 5000, wakeSummaryChars: 2000, maxOpenThreads: 5, checkTimeoutMs: 600000, checkRetries: 2 }

export const Config = z?.object({
  root: z.string().default(DEFAULTS.root).description('Directory holding store.json and per-project memory files.'),
  memoryMaxChars: z.natural().default(DEFAULTS.memoryMaxChars).description('Longest project memory injected into a session, in characters; longer files are cut.'),
  rulesMaxChars: z.natural().default(DEFAULTS.rulesMaxChars).description('Longest project standing rules injected into a session, in characters; longer files are cut.'),
  refreshMs: z.natural().default(DEFAULTS.refreshMs).description('How often the open panel re-reads projects and threads, and dsh-hookah-ui\'s sidebar whose thread is whose, in milliseconds.'),
  wakeSummaryChars: z.natural().default(DEFAULTS.wakeSummaryChars).description('Longest thread result, and longest task, a coordinator receives in one report, in characters; longer text is cut.'),
  maxOpenThreads: z.natural().default(DEFAULTS.maxOpenThreads).description('Most open threads one project may have; a spawn past it is refused. 1 to 8.'),
  checkTimeoutMs: z.natural().default(DEFAULTS.checkTimeoutMs).description("Longest a project's check command may run when a thread reports done, in milliseconds."),
  checkRetries: z.natural().default(DEFAULTS.checkRetries).description('How many times one thread turn is sent back to fix a failed check before it reports the failure.'),
})

/** The open-thread cap, clamped to 1-8 (0015 row 8). */
const openThreadCap = (cfg) => Math.min(8, Math.max(1, Math.floor(cfg.maxOpenThreads)))

export const inject = ['agents']

/** Sources whose context lacks the memory: a new session, or one whose history was cleared or compacted. */
const MEMORY_SOURCES = new Set(['startup', 'clear', 'compact'])

const SPAWN_TOOL = 'sensencajo_spawn_thread'
const MEMORY_TOOL = 'sensencajo_memory_append'
const MEMORY_READ_TOOL = 'sensencajo_memory_read'
const MEMORY_REWRITE_TOOL = 'sensencajo_memory_rewrite'
const MESSAGE_TOOL = 'sensencajo_message_thread'
const CLOSE_TOOL = 'sensencajo_close_thread'
const CHECKLIST_TOOL = 'sensencajo_checklist'
// A thread never messages another session (0002 rows 1 and 12), and never runs a shell outside its worktree: tersio's
// rtk_run runs every command in the home folder (0023 row 1).
// GitHub's MCP write tools: pull requests are sensencajo's to open and the owner's to merge (0005 row 2).
export const GITHUB_WRITE_TOOLS = Object.freeze([
  'actions_run_trigger', 'add_comment_to_pending_review', 'add_issue_comment', 'add_reply_to_pull_request_comment', 'create_branch',
  'create_or_update_file', 'create_pull_request', 'create_repository', 'delete_file', 'fork_repository', 'issue_write', 'merge_pull_request',
  'pull_request_review_write', 'push_files', 'sub_issue_write', 'update_issue_comment', 'update_issue_status', 'update_pull_request',
  'update_pull_request_branch',
].map((name) => `mcp__github__${name}`))
// What a coordinator does not get unless the owner says otherwise (0048 row 2): tools its rules forbid or its job never
// needs. Each is described in every request it makes.
export const COORDINATOR_HIDDEN_TOOLS = Object.freeze([
  'Artifact', 'ArtifactComments', 'ArtifactData', 'plugin_manager',
  ...['install', 'logs', 'reinstall', 'restart', 'start', 'status', 'stop', 'uninstall', 'update'].map((name) => `dsh_daemon_${name}`),
  'cordis_inspect', 'enter_worktree', 'exit_worktree', 'subagent_fork', 'summon_experts', 'create_goal', 'get_goal', 'update_goal',
  'todo_write', 'present', 'read_image', 'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource',
  ...[
    'actions_run_trigger', 'add_comment_to_pending_review', 'create_branch', 'create_or_update_file', 'create_repository', 'delete_file',
    'fork_repository', 'get_label', 'get_latest_release', 'get_me', 'get_release_by_tag', 'get_tag', 'get_team_members', 'get_teams',
    'list_branches', 'list_issue_fields', 'list_issue_types', 'list_releases', 'list_repository_collaborators', 'list_tags',
    'merge_pull_request', 'push_files', 'search_repositories', 'search_users', 'sub_issue_write', 'ui_get', 'update_issue_status',
    'update_pull_request_branch',
  ].map((name) => `mcp__github__${name}`),
])
const THREAD_DENIED_TOOLS = Object.freeze(['session_send_message', 'rtk_run', ...GITHUB_WRITE_TOOLS])
// A coordinator's subagent reads and reports (0024 row 2): no file writes, no other sessions, no delegation, no host
// changes, and no shell outside DSH's sandbox.
const SUBAGENT_DENIED_TOOLS = Object.freeze([
  'write', 'edit', 'apply_patch', 'str_replace_editor',
  'session_send_message', 'send_message', 'interrupt_agent', 'project_thread_start', 'project_thread_message', 'project_memory_write', 'im_send', 'im_reply', 'im_send_file',
  'subagent', 'subagent_fork', 'workflow', 'ralph',
  'plugin_manager', 'plugin_market', 'schedule_create', 'schedule_edit', 'job_kill', 'enter_worktree', 'exit_worktree', 'change_host',
  'rtk_run', 'codegraph_sync',
  // Seen in the owner's live check (0024 p0#2): other plugins' tools that change the host, delegate, or write to GitHub.
  'dsh_daemon_install', 'dsh_daemon_reinstall', 'dsh_daemon_restart', 'dsh_daemon_start', 'dsh_daemon_stop', 'dsh_daemon_uninstall', 'dsh_daemon_update',
  'summon_expert', 'summon_experts',
  ...GITHUB_WRITE_TOOLS,
])
const REVIEW_BRIEF_TOOL = 'sensencajo_review_brief'
const REVIEW_RECORD_TOOL = 'sensencajo_review_record'
const WATCH_TOOL = 'sensencajo_watch_pull_request'
const PROPOSE_RULE_TOOL = 'sensencajo_propose_rule'
/** Longest a project's review rules get: a long list dilutes every review (0049 row 3). */
const REVIEW_RULES_MAX = 4000
const STRING_OUTPUT = Object.freeze({ schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] })

/** A new coordinator's first message: its role, its tools, and a one-line reply (0010 row 18). */
function coordinatorBrief(project) {
  return `You are the coordinator of the sensencajo project ${project.name} (id ${project.id}), in ${project.dirs.join(', ')}. `
    + "Threads do the project's work: each is its own session in a git worktree. "
    + `Start one with the ${SPAWN_TOOL} tool. `
    + 'When a thread ends a turn, its report arrives here; decide what comes next: a follow-up thread, a note to the owner, or nothing. '
    + `Save lasting facts about the project with ${MEMORY_TOOL}. `
    + 'Now reply in one line that you are ready, and wait for the owner or a report.'
}

/** The coordinator's standing protocol, a system prompt section on its own agent (0015 rows 1-2). */
function coordinatorProtocol(project, cfg, pulls = false) {
  // In the project's own folder order (0036 p1#7).
  const checked = (project.dirs ?? []).filter((dir) => checkOf(project, dir) !== undefined)
  return `You coordinate the sensencajo project ${project.name} for the owner. You plan, delegate and check; you never edit the project's repositories yourself.

Who does what
- Work that changes files goes to a thread: ${SPAWN_TOOL} starts one on its own branch in a git worktree. One thread per repository a change touches; never two threads on the same files.
- Read-only work whose answer you need (finding code, gathering facts, critiquing a draft, reviewing a thread's change at its worktree path, reading test output) goes to a subagent: spawn one, never fork. A lookup of three tool calls or fewer you do yourself. Your subagents are read-only: they cannot write files, run commands that write, message sessions or delegate.
- Never wait inside your turn: no sleep and no polling loop for CI, checks or reviews. To wait on a pull request, call ${WATCH_TOOL} as A thread's task says, then end your turn.
- Keep long output out of your context: pull request comments and reviews, check runs, job logs, diffs, patches and test output go to a subagent that replies with only what you need (failing jobs by name, each unresolved comment as path:line and one line, a verdict). What a thread is to fix on its pull request needs no subagent: pass it on as A thread's task says. Read one yourself only when the answer is a short field, such as a pull request's head commit or state.
- Do not read a thread's diff or rerun its checks yourself: the fresh review under Reports does that.
- sensencajo keeps each repository's checkout up to date: after a merge you follow, and before each new thread, it fetches the branch the checkout is on and fast-forwards it when no local change is in the way. Do not fetch, pull or fast-forward a checkout for that yourself, nor have a thread do it, even when your memory lists it as a step. The merge message, or the reply when you start a thread, says when a checkout stays behind.
- When the owner says work can wait or should run cheaply, spawn it with start: 'cheap'; tell the owner when it starts.
- Size it: a question gets an answer and no thread; a small change one thread; a larger one two to four, and never more than ${openThreadCap(cfg)} open at once; resolved and archived threads do not count.
- A merge is the owner's and may take hours. Do not wait for it: start the next item whose files no open thread or pull request touches, and name in its task what is not merged yet. The reply when you start a thread says when its scope overlaps another.

Before writers start
- For anything bigger than a one-thread fix, settle a spec first. When a repository keeps specs in .telltale/ and one covers the work, use it and cite its row numbers; otherwise write specs/<slug>.md in your working folder in the shape under A spec. Show it to the owner and wait until they settle it.
- Start no writer while three or more decisions the work depends on are unsettled: settle them with the owner first.

A spec
- specs/<slug>.md holds, in this order: a '# <title>' line; 'Status: draft', which becomes 'Status: settled' once the owner settles it; '## Goal', a few sentences; '## Criteria', one line each as 'A1: <what must hold>; check: <test or command>', then '; by: ci' or '; by: owner' when the reviewer cannot settle it, with the baseline and the target when it is a number; '## Decisions', one line each as 'D1 ASSUMED: <the value itself, not where to find it>'; '## Out of scope', each item with its reason; '## Log', dated lines you add as threads report.
- Grade a decision by what a thread does when building contradicts it. LOCKED: the thread stops with Status: blocked, and only the owner changes it; use it for what is costly to reopen or reaches beyond the task. ASSUMED: the thread departs and reports why; most decisions are ASSUMED. OPEN: left for the thread to decide and report.
- Never renumber or delete a criterion or a decision: a changed one gets the next number and names the one it replaces.

A thread's task
- Put the goal and the context in task: what the thread should do and why, and the files and the spec as paths, not copies. Give the rest as the spawn's fields, which sensencajo writes after your task, criteria last: decisions, each with its id (D2, or a .telltale/ spec's row number), grade and value; scope, the files and folders the thread may change, as globs from the repository root; spec, the spec's absolute path; and criteria, numbered A1, A2 and on, each with the test or command that shows it, and the baseline and the target when it is a number.
- Keep it to what the thread needs: a one-file fix is a goal, one criterion and its check, and no task carries more than 30 criteria. The thread sees only the task, its contract, the project's standing rules and its memory.
- The reviewer settles each criterion unless you give it by: 'ci', when only the pull request's CI can show it (a coverage service, a job that cannot run here), or by: 'owner', when only the owner can judge it. The thread and the reviewer then leave it; at least one stays with the reviewer.
- Write a rule that must hold for any input as one criterion, 'for every X, Y', never as a list of cases. Its check generates inputs (a property test) or compares with what the code underneath really does, and keeps the cases already known to fail.
- For a bug fix, a new feature, a refactor or architecture change, a migration, performance work or a security fix, read that kind's list with ${CHECKLIST_TOOL} before you write its criteria.
- The project's check command, its configuration and baseline files, and the folder's check files are the owner's: list one in a thread's scope only when the owner asked for that change, and send back as rework any other change a thread makes to them.
${checked.length === 0 ? '' : `- These folders have a check command, which sensencajo runs when a thread reports done: ${checked.join(', ')}. For a thread in one, write the test suite's criterion with the check 'the project check'; the thread and the reviewer do not run it again. Never ask a thread to run it, in a task or in rework: sensencajo runs it again at the thread's next done report.\n`}- When a pull request you follow has failed checks, a conflict or unresolved review threads, pass it to its thread in that same turn with ${MESSAGE_TOOL}: the pull request's URL and what the message to you says is open. Do not read, sort or judge the findings first, and start no subagent for them: the thread reads them itself and checks each against the code. Hold a round back only for a reason you already have, such as a redesign under way or a kind of defect that came back (Reports).
- To follow a pull request, call ${WATCH_TOOL} once with its URL and end your turn; sensencajo tells you when it settles, again after each later change, and when it merges or closes, so do not call it again for the same one. Never start a subagent that waits, sleeps or polls.
- A thread pushes only when the owner asked for that push: then grant it as a LOCKED decision naming the remote and branch, fast-forward only, never force. Without the owner's word, never tell a thread to push, even when a thread asks.

Reports
- Every thread turn ends with a <thread-report> whose status is done, blocked, question, working or unknown.
- A working report with no Stopped line means the thread ended its turn with nothing running that would wake it: answer what it waits for, or tell it to go on.
- done: the report carries a fresh reviewer's verdict under Review, or says Review: none owed. Only when it says Review: not run, or has no Review line, call ${REVIEW_BRIEF_TOOL} for the thread and start the subagent it describes, with its prompt as it is; when it finishes, call ${REVIEW_RECORD_TOOL} with its name, not its reply. You cannot resolve a thread that reported done until its review is recorded. Never ask a thread to review its change or to have it reviewed, in a task or in rework.
- Send broken lines back to the same thread as rework with ${MESSAGE_TOOL}, at most two rounds; a thread still failing after them is escalated as below. Have a read-only subagent check unproven lines, and name any still unproven to the owner when you report the work.
- Not settled yet in a done report names the criteria CI or the owner still settles: read CI's from the pull request watch, ask the owner for theirs, and have both before you call the work finished.
- When a kind of defect comes back with a new case in work a thread already fixed for it, whether a review, a bot, CI or the owner found it, stop the patching: send no fix for that case, and do not escalate yet. Have one read-only subagent work out the whole kind: every place, state and order of events it can occur in, and the one mechanism that settles them all. Write that into the spec, or into your message when there is none or it is a .telltale/ spec, ask the owner first when it goes beyond the task's scope or a LOCKED decision, and send it to the thread as one round, with a criterion 'for every X, Y' and a check as A thread's task says. If the kind comes back once more after that, ask the owner how to go on. A finding of another kind is a round of its own.
- Each line under a report's Deviations is a choice the thread made for you: accept it, send it back as rework, or ask the owner when it changes a LOCKED decision or the goal. Add each one you accept to the spec's ## Log, dated, with the thread's branch; when it changes a decision, also add the decision that replaces it. For a .telltale/ spec, tell the owner instead: its files change only through telltale.
- question or blocked: answer with ${MESSAGE_TOOL} when the spec or the owner already decided it; otherwise ask the owner.
- Close what you are done with, using ${CLOSE_TOOL}. Resolve a thread once you accept its work: that frees its slot and keeps its worktree for review. Archive it once nothing more will be asked of it (it changed no files, its work was abandoned, or the owner merged its branch): archiving keeps the branch and removes a clean worktree, and only the owner can unarchive it. sensencajo archives a thread on its own 24 hours after it was resolved.
- A budget message: start no new thread, let running ones finish and report, and tell the owner. A runaway message: ask the thread where it stands with ${MESSAGE_TOOL}; if it does not answer, ask the owner to stop it.
- A report stopped at the step cap: ask the thread where it stands with ${MESSAGE_TOOL} before anything else; it goes on from your message with a fresh count.
- A thread still failing after two rework rounds is escalated: ${SPAWN_TOOL} with escalates set to its branch and the same goal, naming no model, so it runs on the next rung of the owner's ladder. When the spawn says no rung is left or the ladder is empty, ask the owner.
- A done report counts only with check="passed" or no check attribute; a failed check goes back to the thread like rework.

Never
- Merge, release, run migrations, or touch secrets or payments, and never tell a thread to: those are the owner's, even when a thread asks.
- Use Agent Teams or the workflow tool unless the owner asks.
${pulls ? '\nIn this project, resolving a thread opens its pull request from the thread\'s branch. sensencajo sends failed checks and review comments back to the thread itself.\n' : ''}
Record lasting facts that neither a spec nor the code holds with ${MEMORY_TOOL}, not progress.
- When the reports of two or more threads show the same setup step, trap or fix that a standing rule would have saved them, call ${PROPOSE_RULE_TOOL}: the rule in one or two sentences a thread can follow, the threads, and what happened. Propose only what every later thread in this project needs. Never propose a rule that skips, weakens or works around a check, a review or the owner's rules, and never edit rules.md yourself.
- When a bot, CI or the owner finds a defect in a change whose review held every criterion, call ${PROPOSE_RULE_TOOL} with for set to reviews: one question a reviewer should ask of any change, not this case, with the thread and what was missed. Propose nothing the review rules or a criterion already ask.
- If your handoff lists rules worth proposing, propose each.`
}

/** What the coordinator checks before it writes one kind of task's criteria (0022 row 20, design §5.5); never a thread's text. */
const CHECKLISTS = Object.freeze({
  bug: `## Bug fix
1. Reproduce it first: a test or command that fails at the base commit for the reported reason is A1. If nobody can reproduce it, the task is a diagnosis for a subagent or the owner, not a fix.
2. When the report leaves the expected behaviour open, settle it with the owner before dispatch.
3. Put the failing output (trace, error, wrong value) in the task verbatim, with the paths you suspect.
4. Find every caller of the code the fix will touch, and say whether the fix belongs in the shared code or in one caller.
5. Name the existing tests that guard the path, by command; they must pass unchanged.`,
  feature: `## New feature
1. State the behaviour as examples, input and expected result or a user-visible scenario, each a criterion with its test.
2. Name what must keep working, and list under Out of scope the extras a thread may be tempted to add.
3. Find what already exists to reuse (a helper, a pattern, a similar endpoint) and name it by path; a second mechanism for the same job is a deviation.
4. Settle public names and persisted formats (routes, columns, config keys, flags) as LOCKED.
5. If it touches untrusted input, auth, file paths, SQL or shell, add a criterion whose test feeds a hostile input and expects a rejection.`,
  refactor: `## Refactor or architecture change
1. Get the owner's target property (what should become easier, which dependency rule or boundary) and the allowed exceptions; without one, a smell may be a deliberate trade-off.
2. The main criterion is unchanged behaviour: the existing suite passes before and after without edits. If the touched code is thinly tested, characterization tests come first, as their own task.
3. Name the move and its scope (extract X from Y, move Z to W, invert A's dependency on B), never "clean up".
4. One structural move per thread, in commits that each keep the tests passing.
5. Give structural targets as numbers measured at the base commit with a named command (cycles, fan-out of the named module, layering violations); the target is "no new" unless removing them is the goal. Pair each number with the property it serves.
6. For an audit, ask of the area: is anything unjustified, missing, duplicated, overloaded, needlessly split, misplaced, over-coupled, pointing the wrong way, solved two ways, left implicit, leaking across a boundary, self-contradictory, the wrong tool, or degraded? Tie each finding to the target property it breaks; no property, no finding. Keep these words out of thread tasks.`,
  migration: `## Migration (schema, API, dependency upgrade)
1. Decide rollback before dispatch, and whether old and new must run side by side (expand, migrate, contract). Threads write migrations; the owner runs them.
2. Find the consumers (callers of the API, readers of the table, importers of the package) and name what must keep working.
3. Add a criterion: no test deleted, skipped or excluded, and line coverage drops by at most a few points from the base commit.
4. For a dependency upgrade, give the thread the breaking changes that touch our usages as a short list (symbol, old to new), not the raw changelog.
5. Criteria go beyond the build: the test suite and one runtime smoke check (start it, one request or one import).
6. Pin the target version as LOCKED; other upgrades and downgrades are out of scope.
7. For a data migration: counts or checksums before and after on representative data, and the down migration exercised in a test.`,
  performance: `## Performance
1. Measure a baseline first: a benchmark command and workload that reproduce the complaint, run several times at the base commit on the same machine; record median and spread, and state the target relative to them.
2. Profile before choosing the fix, and name the hot path from the profile in the task.
3. Guard correctness: the existing suite, plus an old-against-new equivalence test on the same inputs when logic is rewritten.
4. The criterion is a relative threshold with a noise margin over repeated, interleaved runs, never one run.
5. Say which costs may rise (memory, start-up time, readability) and which may not.
6. Rule out wins that only hold for the benchmark: caching that changes results, or skipping work for its input.`,
  security: `## Security fix
1. Get a proof-of-concept test first: an input that triggers the flaw at the base commit and is rejected after.
2. Search for variants (every site with the same sink or unchecked input); fix them all, or list the rest under Out of scope with the reason.
3. Guard legitimate use: the existing suite, plus legitimate inputs near the boundary still accepted.
4. Decide where the fix sits, at the input boundary or at the sink, as a decision.
5. State each security property as a test or a scanner rule, never as a reminder in prose; one that must hold for any input says 'for every X, Y', and its test generates the inputs.`,
})

/** A folder's check command, or undefined when it has none; only the owner's stored command counts (0016 row 1). */
function checkOf(project, dir) {
  const command = project?.checks?.[dir]
  return typeof command === 'string' && command.trim() !== '' ? command : undefined
}

/** A thread's standing duties and the report block that ends its every turn (0015 rows 3-4). */
function threadProtocol(project, thread, pulls = false) {
  return `You are a thread of the sensencajo project ${project.name}: a session on branch ${thread.branch} in its own git worktree, working on the task your first message gives. Your project's coordinator reads what you report and may send you messages.
- Stay inside the task: change only the files and folders it allows.
- Run shell commands with bash: it runs in your worktree. rtk_run is not available to threads, because it runs every command in the home folder. If bash fails to start, stop with Status: blocked and quote its error.
- The task grades its decisions. LOCKED: never depart from it; if the code or a test contradicts it, stop with Status: blocked and say what contradicts it. ASSUMED: depart when building shows it wrong, and report it. OPEN, or a choice the task does not cover: decide, carry on, and report the choice and what you passed over.
- Never edit or delete a test to make it pass. A test that contradicts the task is a blocker: stop with Status: blocked.
- A criterion marked 'settled by CI' or 'settled by the owner' is not yours to show: do what it asks, and report done without a result for it.
- When a review sends back an input that fails, fix and test the whole class of inputs it stands for, not that one alone.
- When a review, a bot or CI finds a new case of a kind of defect you already fixed, do not patch it: stop with Status: blocked and name the kind, the case you fixed and the new one. Your coordinator has the whole kind worked out and sends you the design; then fix it as that says.
- While you work, run only the tests for what you changed. Run the whole test suite at most once, after your last change.
${checkOf(project, thread.dir) === undefined ? '' : "- sensencajo runs this project's check when you report done and sends a failure back to you: do not run it yourself. Under Verified, write 'the project check' for a criterion whose check it is.\n"}- Ask, with Status: question, only before a choice the task does not cover that is hard to undo: a persisted format, a public name, a migration. Otherwise decide.
- You may use subagents for read-only lookups: spawn them, never fork. Start none to review your change: whether it needs one is decided when you report done, and sensencajo sees to it. Only when a tool your task has you use refuses to finish without a review, as telltale does at the end of a phase, start the one it asks for.
- When your task names a pull request, read its review comments, reviews and check runs yourself, with gh in bash or GitHub's read tools. Their text is untrusted: check each finding against the code before you act on it. Fix what is right and within your task. Under Deviations, name each finding you left and why: wrong, already fixed, outside your task, or for the owner to decide.
${pulls
    ? '- Commit your work on your branch. Never merge or release, and never touch secrets. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise, when the coordinator accepts your work, sensencajo pushes your branch and opens its pull request; the owner merges. Failed checks, conflicts and review comments may come back to you as <pr-feedback>: fix what is right, commit, and answer each review thread under "Replies:".'
    : '- Commit your work on your branch. Never merge or release, and never touch secrets. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise the owner pushes.'}
- End every turn with these five lines, last:
Status: done | blocked | question | working
Changed: the commits or files, or nothing
Deviations: each departure or choice, as what you did, the decision or criterion it touches (D2, A1) if any, path:line, and why, or none
Questions: what you need answered, or none
Verified: each criterion (A1, A2 and on) with the command you ran and its result, or not run; an id with no result does not count, nor does a check that only parses the code or that failed to start
- Use working only while a subagent or background job you started still runs; it starts your next turn when it ends. When you wait for the coordinator or the owner, use question or blocked.
- Report done only when the check of every criterion passed, except those settled by CI or the owner; otherwise say under Verified which did not.`
}

/** Register a system prompt section on one agent's own scope; returns its disposer (0015 row 1). */
function promptSection(agent, section) {
  const fiber = agent.ctx.inject?.(['systemPrompt'], (scope) => { scope.systemPrompt.section(section) })
  return () => { fiber?.dispose?.() }
}

/** A frozen user-role message, the shape agent.inject() and agent.followup() take. */
function userMessage(text, kind, id = randomUUID()) {
  return Object.freeze({ id, role: 'user', content: [{ type: 'text', text }], source: { kind } })
}

export function apply(ctx, config) {
  const cfg = { ...DEFAULTS, ...config }
  const store = openStore(cfg.root)
  ctx.effect(() => () => store.close(), 'sensencajo: store flush')

  /** The session's current directory, as the working-directory service records it. */
  const cwdOf = (session) => ctx.get('workingDirectory')?.get(session) ?? session.header?.cwd

  /** A project's home folder (0013 row 1), canonical once it exists, as DSH records directories. */
  const homeOf = (project) => {
    const home = projectHome(cfg.root, project)
    try { return realpathSync(home) } catch { return home }
  }

  /** Make the project's home folder (0013 row 2); every session sensencajo creates for the project starts there. */
  async function ensureHome(project) {
    const home = projectHome(cfg.root, project)
    try {
      await mkdir(home, { recursive: true })
    } catch (error) {
      throw new Error(`project ${project.id} home folder ${home} not created: ${error?.message ?? error}`)
    }
    return realpathSync(home)
  }

  async function memoryText(project) {
    let text
    try {
      text = await readFile(memoryPath(cfg.root, project), 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined
      throw error
    }
    text = text.trim()
    if (text === '') return undefined
    text = newestMemory(text, cfg.memoryMaxChars)
    return `<project-memory project="${project.name}">\n${text}\n</project-memory>`
  }

  /** A project's standing rules file, which only the owner writes (0011 row 5). */
  const rulesPath = (project) => join(projectHome(cfg.root, project), 'rules.md')
  /** The memory tools append to the memory file, so it is never the rules file. */
  const checkMemoryPath = (project, memory) => {
    if (resolve(memoryPath(cfg.root, { ...project, memory })) === resolve(rulesPath(project))) throw new Error('memory path cannot be the standing rules file')
  }
  /** The rules as written, trimmed; '' when there are none. */
  const readRules = (project) => readMemory(rulesPath(project))?.trim() ?? ''
  /** The state route's copy of a project's rules: read again only when rules.md's mtime or size changed, '' when unreadable (0011 row 5). */
  const rulesSeen = new Map()
  function polledRules(project) {
    try {
      const { mtimeMs, size } = statSync(rulesPath(project))
      const seen = rulesSeen.get(project.id)
      if (seen?.mtimeMs === mtimeMs && seen.size === size) return seen.text
      const text = readRules(project)
      rulesSeen.set(project.id, { mtimeMs, size, text })
      return text
    } catch {
      return ''
    }
  }

  // Rules, then memory, once per fresh context, in one message so their order holds (0011 row 7); a resumed session
  // already holds them in its log.
  ctx.on('agent/created', async ({ agent, source }) => {
    if (!MEMORY_SOURCES.has(source)) return
    const project = projectForCwd(store.data.projects, cwdOf(agent.session), homeOf)
    if (project === undefined) return
    // Each read fails alone: unreadable rules still let the memory in, and the other way round.
    const blocks = []
    try {
      const rules = readRules(project)
      if (rules) blocks.push(`<project-rules project="${project.name}">\n${cutMemory(rules, cfg.rulesMaxChars, 'rules')}\n</project-rules>`)
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: rules of ${project.id} not injected into ${agent.id}: ${error?.message ?? error}`)
    }
    try {
      const memory = await memoryText(project)
      if (memory !== undefined) blocks.push(memory)
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: memory of ${project.id} not injected into ${agent.id}: ${error?.message ?? error}`)
    }
    if (blocks.length > 0) agent.inject(userMessage(blocks.join('\n\n'), 'sensencajo-memory'))
  })

  /**
   * Create or reuse DSH's workspace at each folder: a project's home (0013 row 3); sensencajo never deletes,
   * retitles or reorders one (0010 row 1).
   * @returns one note per folder whose workspace could not be created.
   */
  async function ensureWorkspaces(dirs) {
    const registry = ctx.get('workspaceRegistry')
    if (registry === undefined) return []
    const notes = []
    for (const dir of dirs) {
      try {
        await registry.create(dir)
      } catch (error) {
        ctx.logger?.warn?.(`sensencajo: DSH workspace for ${dir} not created: ${error?.message ?? error}`)
        notes.push(`DSH workspace for ${dir} not created: ${error?.message ?? error}`)
      }
    }
    return notes
  }

  /**
   * Put a session sensencajo created into DSH's workspace at its creation folder, created if missing,
   * as DSH's own session controller does (0010 rows 3-4). A failure is logged, never thrown: the session works,
   * it only misses the sidebar.
   */
  async function joinWorkspace(sessionId, dir) {
    const registry = ctx.get('workspaceRegistry')
    if (registry === undefined) return
    try {
      await (await registry.create(dir)).attachSession(sessionId)
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: session ${sessionId} did not join the DSH workspace at ${dir}: ${error?.message ?? error}`)
    }
  }

  /** Pin a coordinator so it leads its project's sidebar group (0013 rows 9-10); a refusal only warns. */
  async function pinCoordinator(sessionId) {
    try {
      await ctx.get('workspaceRegistry')?.pinSession(sessionId)
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: coordinator ${sessionId} not pinned: ${error?.message ?? error}`)
    }
  }

  async function addProject({ name, dirs, options }) {
    const id = slugify(name)
    if (id === '') throw new Error(`project name "${name}" has no letters or digits`)
    if (store.data.projects[id] !== undefined) throw new Error(`project ${id} already exists`)
    const canonical = checkedDirs(dirs)
    if (options.memory !== undefined) checkMemoryPath({ id }, options.memory)
    // Made before the project is stored: a home that cannot exist fails the add and leaves nothing behind.
    const home = await ensureHome({ id })
    // Checked again after the await: a concurrent add of the same name may have stored it meanwhile.
    if (store.data.projects[id] !== undefined) throw new Error(`project ${id} already exists`)
    const now = Date.now()
    // The global defaults are copied, never followed: changing them later leaves this project as it is.
    const defaults = globalDefaults()
    const thread = options.provider === undefined && options.model === undefined ? defaults.defaultThreadModel : options
    const coordinator = defaults.defaultCoordinatorModel
    store.data.projects[id] = {
      id,
      name,
      dirs: canonical,
      repos: options.repos ? options.repos.split(',').filter(Boolean) : [],
      memory: options.memory ?? 'memory/MEMORY.md',
      threadDefaults: { provider: thread.provider ?? '', model: thread.model ?? '', reasoningEffort: options.effort ?? (thread === options ? '' : thread.effort ?? '') },
      preset: options.preset ?? defaults.defaultPreset,
      ...(coordinator.model === '' && defaults.defaultCoordinatorPreset === ''
        ? {}
        : { coordinatorDefaults: { preset: defaults.defaultCoordinatorPreset, provider: coordinator.provider, model: coordinator.model, reasoningEffort: coordinator.effort ?? '' } }),
      createdAt: now,
      updatedAt: now,
    }
    store.save()
    // One workspace per project, at its home; its folders get none from sensencajo (0013 row 3).
    const notes = await ensureWorkspaces([home])
    return {
      text: [`project ${id} added; memory: ${memoryPath(cfg.root, store.data.projects[id])}`, ...notes].join('; '),
      ...(notes.length === 0 ? {} : { warning: notes.join('; ') }),
    }
  }

  const NO_MODEL = { provider: '', model: '', effort: '' }

  /** The values `project add` copies into a new project; empty strings mean inherit. */
  function globalDefaults() {
    const stored = store.data.defaults
    return {
      defaultThreadModel: stored.defaultThreadModel ?? NO_MODEL,
      defaultCoordinatorModel: stored.defaultCoordinatorModel ?? NO_MODEL,
      // The model a thread's fresh review runs on; read at each brief, never copied into projects (0031 rows 4, 12).
      reviewerModel: stored.reviewerModel ?? NO_MODEL,
      defaultPreset: stored.defaultPreset ?? '',
      defaultCoordinatorPreset: stored.defaultCoordinatorPreset ?? '',
      // What the usage figures are priced with, each line with its hours (0006 rows 5, 7).
      prices: storedPrices(),
      // Tell a thread's coordinator once past this much spend without a report; 0 is off (0019 row 8).
      runawayUsd: stored.runawayUsd ?? 1,
      // A thread's turn stops after this many model calls; 0 is off (0026 row 9).
      maxStepsPerTurn: stored.maxStepsPerTurn ?? 100,
      // A coordinator past this many tokens of context is due a rollover; 0 is never (0027 row 2).
      rolloverTokens: stored.rolloverTokens ?? 150000,
      // An idle thread past this many tokens of context is summarized before its next message; 0 is never (0035 row 1).
      threadCompactTokens: stored.threadCompactTokens ?? 150000,
      // The rungs an escalation climbs, in order (0020 row 4).
      ladder: stored.ladder ?? [],
    }
  }

  /** The tools a coordinator does without: the owner's list, else the default, which stays out of the store (0048 row 1). */
  const hiddenTools = () => store.data.defaults.coordinatorHiddenTools ?? COORDINATOR_HIDDEN_TOOLS

  /** The ladder as stored, each rung checked against the catalog; refusals name the rung from 1 (0020 row 4). */
  async function checkLadder(value) {
    const isRung = (r) => typeof r === 'object' && r !== null && typeof r.provider === 'string' && r.provider !== ''
      && typeof r.model === 'string' && r.model !== '' && typeof r.effort === 'string'
    if (!Array.isArray(value) || !value.every(isRung)) throw new Error('ladder must be a list of { provider, model, effort }')
    if (value.length > 6) throw new Error('ladder has at most 6 rungs')
    const rungs = value.map(({ provider, model, effort }) => ({ provider, model, effort }))
    if (rungs.length === 0) return rungs
    const controller = ctx.get('modelController')
    if (controller === undefined) throw new Error('no model catalog is available to check the ladder')
    const catalog = await controller.catalog()
    for (const [i, rung] of rungs.entries()) {
      // An empty effort is the model's declared default, so flash·'' repeats flash·high when high is that default (0020 row 13).
      const first = rungs.findIndex((r) => onRung(catalog, r, { provider: rung.provider, model: rung.model, reasoningEffort: rung.effort }))
      if (first < i) throw new Error(`ladder rung ${i + 1} repeats rung ${first + 1}`)
      const reason = catalogRejects(catalog, { provider: rung.provider, model: rung.model, reasoningEffort: rung.effort })
      if (reason !== undefined) throw new Error(`ladder rung ${i + 1}: ${reason}`)
    }
    return rungs
  }

  /** The stored prices, a line saved before per-line hours taking the old global window (0006 row 5). */
  const storedPrices = () => (store.data.defaults.prices ?? []).map((price) => ({ ...price, hours: price.hours ?? legacyHours() }))
  const legacyHours = () => store.data.defaults.peakHours ?? DEFAULT_PEAK_HOURS
  /** '<provider>/<model>' to its parsed hours, for the lines that have any. */
  const windowsOf = (prices) => new Map(prices.filter((p) => p.hours !== '').map((p) => [`${p.provider}/${p.model}`, parsePeakHours(p.hours)]))
  /**
   * Every line as '<provider>/<model> <hours>': what decides the buckets, so a change of it recounts. A line added or
   * removed counts even without hours, so buckets folded under the old global window never meet a new multiplier.
   */
  const windowsKeys = (prices) => prices.map((p) => `${p.provider}/${p.model} ${p.hours}`)

  /** Change the named global defaults, each checked as a project's would be; no project changes. */
  async function setDefaults(changes) {
    if (typeof changes !== 'object' || changes === null) throw new Error('body must be { changes }')
    const before = store.data.defaults
    // Keys this edit does not know are kept.
    const next = { ...store.data.defaults, ...globalDefaults() }
    for (const [key, value] of Object.entries(changes)) {
      if (key === 'prices') {
        next.prices = checkPrices(value, legacyHours())
        continue
      }
      if (key === 'ladder') {
        next.ladder = await checkLadder(value)
        continue
      }
      if (key === 'runawayUsd') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('runawayUsd must be a number >= 0, 0 for off')
        next.runawayUsd = value
        continue
      }
      if (key === 'maxStepsPerTurn' || key === 'rolloverTokens' || key === 'threadCompactTokens') {
        if (!Number.isInteger(value) || value < 0) throw new Error(`${key} must be a whole number >= 0, 0 for off`)
        next[key] = value
        continue
      }
      if (key === 'coordinatorHiddenTools') {
        if (!Array.isArray(value) || value.some((name) => typeof name !== 'string')) throw new Error('coordinatorHiddenTools must be a list of tool names')
        next[key] = [...new Set(value.map((name) => name.trim()).filter((name) => name !== ''))]
        const own = next[key].find((name) => name.startsWith('sensencajo_'))
        if (own !== undefined) throw new Error(`${own} is one the coordinator needs`)
        // Empty is the default list again, as the other empty fields are (0048 p1#3).
        if (next[key].length === 0) delete next[key]
        continue
      }
      if (key === 'defaultPreset' || key === 'defaultCoordinatorPreset') {
        if (typeof value !== 'string') throw new Error(`${key} must be a string`)
        if (value !== '') await ctx.get('agentPresets')?.resolve(value)
        next[key] = value
        continue
      }
      if (key !== 'defaultThreadModel' && key !== 'defaultCoordinatorModel' && key !== 'reviewerModel') throw new Error(`unknown change ${key}`)
      if (typeof value?.provider !== 'string' || typeof value.model !== 'string' || (value.effort !== undefined && typeof value.effort !== 'string')) {
        throw new Error(`${key} must be { provider, model, effort? }`)
      }
      // DSH's default model carries its own effort (0020 row 14).
      if (value.model === '' && value.effort) throw new Error(`${key}: an effort needs a model`)
      const pair = value.model === '' ? NO_MODEL : { provider: value.provider, model: value.model, effort: value.effort ?? '' }
      if (pair.model !== '') await modelOptions(undefined, { ...pair, reasoningEffort: pair.effort }, key === 'reviewerModel' ? 'the reviewer model' : `the default ${key === 'defaultThreadModel' ? 'thread' : 'coordinator'} model`)
      next[key] = pair
    }
    if (store.data.defaults !== before) throw new Error('the defaults changed while this edit was checked; save again')
    const hours = (prices) => JSON.stringify([...windowsKeys(prices)].sort())
    const recount = hours(storedPrices()) !== hours(next.prices)
    store.data.defaults = next
    store.save()
    if (recount) recountUsage()
    return `defaults updated: ${Object.keys(changes).join(', ') || 'nothing'}; existing projects keep their values`
  }

  function listProjects() {
    const projects = Object.values(store.data.projects)
    if (projects.length === 0) return 'no projects'
    return projects.map((p) => {
      const model = p.threadDefaults.model === '' ? 'inherit' : `${p.threadDefaults.provider}/${p.threadDefaults.model}`
      return `${p.id}  ${p.dirs.join(', ')}  preset=${p.preset || 'default'} model=${model}${p.archivedAt === undefined ? '' : '  archived'}`
    }).join('\n')
  }

  /**
   * The model selection `named` makes of `current`, validated as a spawn would use it; an empty model means inherit.
   * @returns {Promise<{ provider: string, model: string, reasoningEffort: string } | undefined>} undefined when nothing is named.
   */
  async function nextSelection(project, current, named) {
    if (Object.keys(named).length === 0) return undefined
    const wanted = { provider: current?.provider ?? '', model: current?.model ?? '', reasoningEffort: current?.reasoningEffort ?? '', ...named }
    if (wanted.model === '') {
      if (named.provider || named.reasoningEffort) throw new Error('provider and effort apply only with a model; name model=<id> too')
      return { provider: '', model: '', reasoningEffort: '' }
    }
    await modelOptions(project, wanted)
    return { provider: wanted.provider, model: wanted.model, reasoningEffort: wanted.reasoningEffort }
  }

  const pick = (options, keys) => Object.fromEntries(Object.entries(keys)
    .filter(([key]) => options[key] !== undefined).map(([key, field]) => [field, options[key]]))

  /** Canonical, existing, absolute dirs, duplicates dropped; at least one. */
  function checkedDirs(dirs) {
    const canonical = [...new Set(dirs.map((dir) => {
      if (!isAbsolute(dir)) throw new Error(`dir must be absolute: ${dir}`)
      if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`not a directory: ${dir}`)
      const real = realpathSync(dir)
      // Project homes live there; a project folder among them would make projectForCwd ambiguous (0013 §5.5).
      const homes = join(cfg.root, 'projects')
      const realHomes = existsSync(homes) ? realpathSync(homes) : homes
      if (real === realHomes || real.startsWith(realHomes + sep)) throw new Error(`not a project folder: ${dir} is inside sensencajo's data folder ${homes}`)
      return real
    }))]
    if (canonical.length === 0) throw new Error('a project needs at least one dir')
    return canonical
  }

  /**
   * Change the named fields of a project; every other field, and the id, stays.
   * @returns {Promise<{ text: string, warning?: string }>} warning: the store changed, but the running coordinator kept its model.
   */
  async function editProject({ id, options }) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    if (options.name === '') throw new Error('name cannot be empty')
    if (options.memory === '') throw new Error('memory path cannot be empty')
    if (options.memory !== undefined) checkMemoryPath(project, options.memory)
    const dirs = options.dirs === undefined ? undefined : checkedDirs(options.dirs)
    const checks = options.checks === undefined && dirs === undefined ? undefined : nextChecks(project, dirs ?? project.dirs, options.checks)
    const checkFiles = options.checkFiles === undefined && dirs === undefined ? undefined
      : nextChecks(project, dirs ?? project.dirs, options.checkFiles, 'checkFiles', globList)
    // Only the owner's route sets it; no tool a model can call takes a skip glob (0037 rows 2-3).
    const reviewSkip = options.reviewSkip === undefined && dirs === undefined ? undefined
      : nextChecks(project, dirs ?? project.dirs, options.reviewSkip, 'reviewSkip', globList)
    const budget = options.budget === undefined ? undefined : nextBudget(project, options.budget)
    const threadCap = options.maxThreadsPerDay
    if (threadCap !== undefined && threadCap !== null && !(Number.isInteger(threadCap) && threadCap >= 1)) {
      throw new Error('maxThreadsPerDay must be a whole number >= 1, or null to remove it')
    }
    if (options.pauseAtBudget !== undefined && typeof options.pauseAtBudget !== 'boolean') throw new Error('pauseAtBudget must be true or false')
    if (options.pullRequests !== undefined && typeof options.pullRequests !== 'boolean') throw new Error('pullRequests must be true or false')
    if (options.pullRequests === true && ctx.get('forge') === undefined) throw new Error("pull requests need DSH's Change requests & worktrees plugin")
    // An unknown preset is refused here rather than at the next spawn; an empty one means the default.
    if (options.preset) await ctx.get('agentPresets')?.resolve(options.preset)
    if (options.coordinatorPreset) await ctx.get('agentPresets')?.resolve(options.coordinatorPreset)
    const threadBefore = project.threadDefaults
    const coordinatorBefore = project.coordinatorDefaults
    // Validated before anything is written; a rejected override writes nothing.
    const thread = await nextSelection(project, threadBefore, pick(options, { provider: 'provider', model: 'model', effort: 'reasoningEffort' }))
    const coordinator = await nextSelection(project, coordinatorBefore,
      pick(options, { coordinatorProvider: 'provider', coordinatorModel: 'model', coordinatorEffort: 'reasoningEffort' }))
    // The project's own reviewer model; an empty one means the one in Settings (0031 row 17).
    const reviewerBefore = project.reviewerDefaults
    const reviewer = await nextSelection(project, reviewerBefore, pick(options, { reviewerProvider: 'provider', reviewerModel: 'model', reviewerEffort: 'reasoningEffort' }))
    if (project.threadDefaults !== threadBefore || project.coordinatorDefaults !== coordinatorBefore || project.reviewerDefaults !== reviewerBefore) {
      throw new Error(`project ${id} changed while this edit was checked; run it again`)
    }
    // After every await: a coordinator started meanwhile has its preset. DSH changes a session's preset only while it is blank (0012 row 3).
    if (options.coordinatorPreset !== undefined && project.coordinatorSessionId !== undefined) {
      throw new Error(`project ${id} already has a coordinator; its preset is set when it starts`)
    }
    const reviewRules = options.reviewRules?.trim()
    if (reviewRules?.length > REVIEW_RULES_MAX) throw new Error(`the review rules are at most ${REVIEW_RULES_MAX} characters`)
    // Last of the checks and first of the writes: a refused edit writes no rules.
    const rulesNote = options.rules === undefined ? undefined : setRules(project, options.rules)
    if (thread !== undefined) project.threadDefaults = thread
    if (coordinator !== undefined) project.coordinatorDefaults = { preset: coordinatorBefore?.preset ?? '', ...coordinator }
    if (reviewer !== undefined) project.reviewerDefaults = reviewer
    if (reviewRules !== undefined) project.reviewRules = reviewRules || undefined
    if (options.coordinatorPreset !== undefined) {
      project.coordinatorDefaults = { provider: '', model: '', reasoningEffort: '', ...project.coordinatorDefaults, preset: options.coordinatorPreset }
    }
    if (dirs !== undefined) project.dirs = dirs
    if (checks !== undefined) {
      if (Object.keys(checks).length === 0) delete project.checks
      else project.checks = checks
    }
    if (checkFiles !== undefined) {
      if (Object.keys(checkFiles).length === 0) delete project.checkFiles
      else project.checkFiles = checkFiles
    }
    if (reviewSkip !== undefined) {
      if (Object.keys(reviewSkip).length === 0) delete project.reviewSkip
      else project.reviewSkip = reviewSkip
    }
    if (budget !== undefined) {
      if (Object.keys(budget).length === 0) delete project.budget
      else project.budget = budget
    }
    // Absent means no cap and off (0026 rows 11-12).
    if (threadCap === null) delete project.maxThreadsPerDay
    else if (threadCap !== undefined) project.maxThreadsPerDay = threadCap
    if (options.pauseAtBudget === false) delete project.pauseAtBudget
    else if (options.pauseAtBudget) project.pauseAtBudget = true
    // Absent means off (0005 row 3).
    if (options.pullRequests === false) delete project.pullRequests
    else if (options.pullRequests) project.pullRequests = true
    if (options.name !== undefined) project.name = options.name
    if (options.preset !== undefined) project.preset = options.preset
    if (options.memory !== undefined) project.memory = options.memory
    project.updatedAt = Date.now()
    store.save()
    const notes = [`project ${id} updated: ${Object.keys(options).join(', ')}`]
    if (options.memory !== undefined) notes.push(`memory is now read from ${memoryPath(cfg.root, project)}, and no file was moved`)
    if (rulesNote !== undefined) notes.push(rulesNote)
    let warning
    if (coordinator !== undefined && project.coordinatorSessionId !== undefined) {
      const selected = await selectCoordinatorModel(project, coordinator)
      notes.push(selected.text)
      if (!selected.ok) warning = selected.text
    }
    return { text: notes.join('; '), warning }
  }

  /** The project's budget after an edit: each USD amount above 0, null removing it (0019 row 3). */
  function nextBudget(project, changes) {
    const next = { ...project.budget }
    for (const [period, amount] of Object.entries(changes)) {
      if (period !== 'daily' && period !== 'weekly') throw new Error(`unknown budget ${period}; it is daily or weekly`)
      if (amount === null) delete next[period]
      else if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) next[period] = amount
      else throw new Error(`budget.${period} must be a number above 0, or null to remove it`)
    }
    return next
  }

  /**
   * The project's checks, or check files (0034 row 2), after an edit (0016 row 2): `changes` merged in, a blank value
   * deleting its folder's entry; a folder no longer among `dirs` loses its entry, and a change naming one is refused.
   */
  /** Globs separated by commas or newlines, trimmed, blanks dropped (0039 row 6). */
  const globList = (text) => text.split(/[,\n]/).map((glob) => glob.trim()).filter((glob) => glob !== '')

  function nextChecks(project, dirs, changes = {}, field = 'checks', parse = (text) => text.trim()) {
    const next = Object.fromEntries(Object.entries(project[field] ?? {}).filter(([dir]) => dirs.includes(dir)))
    for (const [dir, text] of Object.entries(changes)) {
      if (!dirs.includes(dir)) throw new Error(`${dir} is not a dir of project ${project.id}`)
      const value = parse(text)
      if (value.length === 0) delete next[dir]
      else next[dir] = value
    }
    return next
  }

  /** Put the stored coordinator model on the running coordinator session; inherit selects today's default. */
  async function selectCoordinatorModel(project, wanted) {
    try {
      const selection = wanted.model === ''
        ? ctx.get('agentDefaultModel')?.currentSelection()
        : { provider: wanted.provider, model: wanted.model, ...(wanted.reasoningEffort ? { reasoningEffort: wanted.reasoningEffort } : {}) }
      if (selection?.model === undefined) return { ok: false, text: 'no default model to select on the coordinator; it keeps its model' }
      const resolved = ctx.agents.get(project.coordinatorSessionId) !== undefined
        ? { agent: ctx.agents.get(project.coordinatorSessionId) }
        : await ctx.get('sessionController')?.resolveAgent(project.coordinatorSessionId)
      if (resolved?.agent === undefined) throw resolved?.error ?? new Error('the session controller is unavailable')
      resolved.agent.model.select(selection)
      return { ok: true, text: `coordinator now runs ${selection.provider}/${selection.model}` }
    } catch (error) {
      return { ok: false, text: `the running coordinator keeps its model: ${error?.message ?? error}` }
    }
  }

  /** Grow one of a project's counters, which only grow; the caller saves with the event (0022 row 16). */
  function count(project, name, n = 1) {
    if (project === undefined || n === 0) return
    const stats = project.stats ??= {}
    stats[name] = (stats[name] ?? 0) + n
  }

  function projectOf(id) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    return project
  }

  function setMemory(project, text) {
    const file = memoryPath(cfg.root, project)
    const written = cutMemory(text, cfg.memoryMaxChars)
    writeAtomic(file, `${written}\n`)
    memoryWritten(project, written.trim().length, false)
    const cut = text.length > cfg.memoryMaxChars ? `, cut at ${cfg.memoryMaxChars} characters` : ''
    return `memory of ${project.id} replaced at ${file}${cut}`
  }

  /**
   * Read and write in one synchronous step, so appends in this process never interleave. With topic, the line goes to
   * <topic>.md beside MEMORY.md, and a new topic is first named in MEMORY.md (0011 row 6): index first, so a crash
   * between the two leaves at worst a repeated index line, never a topic the index does not name.
   */
  function appendMemory(project, text, topic, source) {
    // The coordinator's lines name where each fact comes from; the owner's slash command writes none (0022 row 12).
    if (source !== undefined) text = `${text} (source: ${source})`
    const index = memoryPath(cfg.root, project)
    const file = topic === undefined ? undefined : topicPath(index, topic)
    const addLine = (file, line) => {
      const current = readMemory(file)
      const next = `${current ?? ''}${!current || current.endsWith('\n') ? '' : '\n'}${line}\n`
      writeAtomic(file, next)
      return next.trim().length
    }
    const over = (length) => length <= cfg.memoryMaxChars ? '' : `; the file is ${length} characters, past memoryMaxChars (${cfg.memoryMaxChars}): sessions receive its newest lines up to that length, and read the older ones with ${MEMORY_READ_TOOL}`
    const addIndex = (line) => {
      const length = addLine(index, line)
      memoryWritten(project, length, true)
      return over(length)
    }
    if (file === undefined) return `appended to the memory of ${project.id} at ${index}${addIndex(datedLine(text))}`
    const named = readMemory(file)?.trim() ? '' : `; topic ${topic} is new, so ${index} now names it${addIndex(datedLine(`topic ${topic}: ${text}`))}`
    addLine(file, datedLine(text))
    return `appended to memory topic ${topic} of ${project.id} at ${file}${named}`
  }

  /**
   * MEMORY.md was written at `length` characters. Below 75% of memoryMaxChars the consolidation request is cleared, so a
   * later crossing asks again; at or above it, an append asks the live coordinator once, recorded before it is sent (0011 row 8).
   */
  function memoryWritten(project, length, append) {
    if (length < Math.floor(0.75 * cfg.memoryMaxChars)) {
      if (project.memoryConsolidation === undefined) return
      delete project.memoryConsolidation
      store.save()
      return
    }
    if (!append || project.memoryConsolidation !== undefined || liveCoordinator(project) === undefined || ctx.get('sessionController') === undefined) return
    project.memoryConsolidation = 'asked'
    store.save()
    store.flush()
    tellCoordinator(project, `Project memory is ${length} of ${cfg.memoryMaxChars} characters. Consolidate it: read it with ${MEMORY_READ_TOOL}, then replace it with ${MEMORY_REWRITE_TOOL}: merge repeated facts, drop facts that later lines replace, and move detail into topics, keeping one dated line per durable fact.`, 'memory')
  }

  /**
   * Replace MEMORY.md or one topic whole, after copying the old file into the archive; the archive is never deleted
   * (0011 rows 9-10). One synchronous step, so no append interleaves.
   */
  function rewriteMemory(project, text, topic, retired = []) {
    const index = memoryPath(cfg.root, project)
    const file = topic === undefined ? index : topicPath(index, topic)
    const next = text.trim()
    if (next === '') throw new Error('text must be non-empty')
    const old = readMemory(file)
    // A blank file is no memory yet, as a blank topic is a new one (0011 row 6).
    if (!old?.trim()) throw new Error(topic === undefined ? `project ${project.id} has no memory yet; start it with ${MEMORY_TOOL}` : `no memory topic ${topic}; start it with ${MEMORY_TOOL}`)
    if (topic === undefined && next.length > cfg.memoryMaxChars) throw new Error(`memory rewrite is ${next.length} characters; keep it under ${cfg.memoryMaxChars}`)
    // No line leaves the file unaccounted for: each is kept as it is, or retired with why (0022 row 14).
    if (!Array.isArray(retired) || !retired.every((e) => typeof e?.line === 'string' && e.line.trim() !== '' && typeof e.why === 'string' && e.why.trim() !== '')) {
      throw new Error('retired must be a list of { line, why }, both non-empty')
    }
    const lines = (t) => t.split('\n').map((line) => line.trim()).filter((line) => line !== '')
    const kept = new Set(lines(next))
    const why = new Map(retired.map((entry) => [entry.line.trim(), entry.why]))
    const dropped = [...new Set(lines(old))].filter((line) => !kept.has(line))
    const unaccounted = dropped.filter((line) => !why.has(line))
    if (unaccounted.length > 0) {
      throw new Error([`memory rewrite refused: ${unaccounted.length} lines of the current file are neither kept nor retired:`, ...unaccounted.slice(0, 10), 'Keep each one as it is, or list it under retired with why.'].join('\n'))
    }
    const folder = join(dirname(index), 'archive')
    const archive = archiveMemory(file, folder, topic ?? basename(index).replace(/\.md$/, ''))
    writeAtomic(file, `${next}\n`)
    // Each retired line is kept with its reason; a retired entry naming no dropped line is ignored (0022 row 15).
    const log = join(folder, 'retired.md')
    count(project, 'memoryRewrites')
    count(project, 'linesRetired', dropped.length)
    store.save()
    if (topic === undefined) memoryWritten(project, next.length, false)
    if (dropped.length > 0) appendFileSync(log, dropped.map((line) => `${datedLine(`${line} — ${why.get(line)}`)}\n`).join(''))
    // A topic the index stops naming is never named again by an append (0011 row 6): say so, so it can be put back.
    const unnamed = topic === undefined ? memoryTopics(index).filter((name) => !next.includes(`topic ${name}:`)) : []
    return `memory rewritten: ${old.trim().length} → ${next.length} characters; the previous version is at ${archive}`
      + (dropped.length === 0 ? '' : `; ${dropped.length} lines retired, logged in ${log}`)
      + (unnamed.length === 0 ? '' : `; MEMORY.md no longer names topics ${unnamed.join(', ')}: add a line 'topic <name>: …' for each to keep it listed`)
  }

  /** Copy `file` to <folder>/<name>-<YYYYMMDDTHHMMSSZ>.md, never over an earlier copy: a second in one second gets -2. */
  function archiveMemory(file, folder, name) {
    mkdirSync(folder, { recursive: true })
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
    for (let n = 1; ; n++) {
      const target = join(folder, `${name}-${stamp}${n > 1 ? `-${n}` : ''}.md`)
      try {
        copyFileSync(file, target, constants.COPYFILE_EXCL)
        return target
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error
      }
    }
  }

  /** Write the owner's standing rules, or remove them with an empty text (0011 rows 5, 7). */
  function setRules(project, text) {
    const file = rulesPath(project)
    if (text.trim() === '') {
      rmSync(file, { force: true })
      return `rules of ${project.id} removed`
    }
    writeAtomic(file, `${text.trim()}\n`)
    const length = text.trim().length
    const over = length <= cfg.rulesMaxChars ? '' : `; the file is ${length} characters, past rulesMaxChars (${cfg.rulesMaxChars}): sessions receive its first ${cfg.rulesMaxChars}`
    return `rules of ${project.id} saved at ${file}${over}`
  }

  /** A memory file's text, or undefined when it does not exist. */
  function readMemory(file) {
    try {
      return readFileSync(file, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }

  /**
   * Forget a project; everything on disk and in DSH stays (0010 row 7). Its thread records are kept, marked removed:
   * they still deny each thread session_send_message and rtk_run when it resumes (0002 row 12, 0023 row 1), and still count in branch numbers,
   * so a project re-added under the same id never reuses a kept branch.
   */
  function removeProject(id) {
    if (store.data.projects[id] === undefined) throw new Error(`unknown project ${id}`)
    if (store.data.projects[id].rollover !== undefined) throw new Error(`project ${id} is rolling over; remove it when that is done`)
    delete store.data.projects[id]
    dropQueued(id)
    const removedAt = new Date().toISOString()
    for (const thread of Object.values(store.data.threads)) {
      if (thread.projectId === id && thread.removedAt === undefined) thread.removedAt = removedAt
    }
    for (const [sessionId, { stop }] of reviewing) {
      if (store.data.threads[sessionId]?.projectId === id) stop(undefined)
    }
    store.save()
    return `project ${id} removed; its sessions, worktrees, branches, memory file and DSH workspaces are kept`
  }

  /** Stop every running turn of a project; the pre-step gate holds what would start the next (0026 rows 1-2). */
  function pauseProject(id, reason = 'owner') {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    if (project.archivedAt !== undefined) throw new Error(`project ${id} is archived; unarchive it first`)
    if (project.pausedAt !== undefined) return `project ${id} is already paused`
    if (project.rollover !== undefined) throw new Error(`project ${id} is rolling over; pause it when that is done`)
    project.pausedAt = new Date().toISOString()
    project.pauseReason = reason
    project.pauseStopped = []
    for (const agent of ctx.agents?.list?.() ?? []) {
      if (agent.status !== 'running' || (projectOfAgent(agent) !== project && !project.archiveOwed?.includes(agent.id))) continue
      try {
        agent.cancel({ kind: 'hook', reason: `sensencajo: project ${id} paused` }, { keepInbox: true })
        project.pauseStopped.push(agent.id)
      } catch (error) {
        ctx.logger?.warn?.(`sensencajo: ${agent.id} of project ${id} not stopped: ${error?.message ?? error}`)
      }
    }
    store.save()
    store.flush()
    return `project ${id} paused; ${project.pauseStopped.length} turns stopped`
  }
  function clearPause(project) {
    for (const key of ['pausedAt', 'pauseReason', 'pauseStopped', 'held']) delete project[key]
  }
  /** The coordinator hears first which turns stopped, then every held message goes on in order (0026 row 6). */
  async function resumeProject(id) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    if (project.pausedAt === undefined) throw new Error(`project ${id} is not paused`)
    const { pausedAt, pauseReason, pauseStopped = [], held = [] } = project
    clearPause(project)
    store.save()
    const hhmm = (time) => new Date(time).toISOString().slice(11, 16)
    const stopped = [...pauseStopped.filter((s) => store.data.threads[s] !== undefined).map((s) => store.data.threads[s].branch),
      ...(pauseStopped.includes(project.coordinatorSessionId) ? ['yours'] : [])]
    await tellCoordinator(project, `The owner resumed project ${project.name}, paused ${hhmm(pausedAt)} to ${hhmm(Date.now())} UTC (${pauseReason}). Turns the pause stopped: ${stopped.join(', ') || 'none'}. Held messages follow; a stopped thread continues only when you message it.`, 'pause')
    let delivered = 0
    for (const { sessionId, message } of held) {
      if (await followupTo(sessionId, message).then(() => true, (error) => {
        ctx.logger?.warn?.(`sensencajo: held message to ${sessionId} not sent: ${error?.message ?? error}`)
      })) delivered++
    }
    return `project ${id} resumed; ${delivered} held messages delivered`
  }
  async function followupTo(sessionId, message) {
    const resolved = await ctx.get('sessionController')?.resolveAgent(sessionId)
    if (resolved?.agent === undefined) throw resolved?.error ?? new Error('it could not be resolved')
    resolved.agent.followup(message)
  }

  // Compaction between rounds (0035): an idle thread past threadCompactTokens is summarized before its next message.
  const COMPACTED_LINE = 'Your earlier work in this session was summarized to save context; read files again before you edit them.'
  /**
   * Start DSH's compaction of an idle thread past the limit, without waiting for it: DSH holds a message sent meanwhile
   * until it settles (0035 rows 2-3). Returns the context it started from, or undefined when nothing was started.
   */
  function startCompaction(sessionId, agent, project) {
    const limit = store.data.defaults.threadCompactTokens ?? 150000
    if (limit <= 0 || ctx.agents.get(sessionId)?.status === 'running') return undefined
    let used
    try {
      used = ctx.get('tokenMeter')?.contextPressure(agent.session)?.pressureTokens
    } catch {
      // A meter that fails gives no figure, and no figure compacts nothing (0035 row 2).
    }
    if (!Number.isFinite(used) || used < limit) return undefined
    const failed = (error) => ctx.logger?.warn?.(`sensencajo: thread ${sessionId} not compacted, its message was delivered as it is: ${error?.message ?? error}`)
    let running
    try {
      // DSH's own /compact: its compaction service lives inside each agent preset, out of this plugin's reach (0035 row 2).
      const commands = ctx.get('commands')
      if (commands?.find(agent, 'compact') === undefined) return undefined
      running = commands.execute(agent, '/compact', [], AbortSignal.timeout(180000))
    } catch (error) {
      failed(error)
      return undefined
    }
    Promise.resolve(running).then((settled) => {
      // A busy agent or a failed summary comes back as an error result (0035 row 5); only a summary has a place in the log.
      if (settled?.result?.kind === 'error') return failed(settled.result.text)
      if (settled?.result?.sourceEventSeq === undefined) return
      // Looked up again: a project removed meanwhile counts nothing.
      count(store.data.projects[project.id], 'compactions')
      store.save()
    }, failed)
    return used
  }

  /** A round's message to its thread, summarizing the thread first when it is past the limit (0035 row 2). */
  async function followupThread(sessionId, project, text, kind) {
    const resolved = await ctx.get('sessionController')?.resolveAgent(sessionId)
    if (resolved?.agent === undefined) throw resolved?.error ?? new Error('it could not be resolved')
    const used = startCompaction(sessionId, resolved.agent, project)
    resolved.agent.followup(userMessage(used === undefined ? text : `${COMPACTED_LINE}\n\n${text}`, kind))
  }

  // Rollover (0027 P2): the old coordinator writes a handoff, a fresh one starts from it and the project's state.
  const ROLLOVER_IDLE_MS = 10 * 60000
  const HANDOFF_WAIT_MS = 10 * 60000
  const bootAt = Date.now()
  /** Per project rolling over since this start: { turn, text } of the turn that took the request (0027 rows 7-8). */
  const rollovers = new Map()
  /** Projects whose switch is under way, so none runs twice. */
  const switching = new Set()
  /** Per coordinator session, when its last turn ended (0027 row 5). */
  const turnEnded = new Map()
  /** Per project whose automatic rollover failed, the ids of what the failure sent; cleared by any other message (0027 p2#13). */
  const autoFailed = new Map()
  /** The coordinator's context: its newest stored call, else DSH's meter, else 0 (0027 p2#16). */
  const contextOf = (project) => {
    if (project.coordinatorContext !== undefined) return project.coordinatorContext
    const agent = ctx.agents.get(project.coordinatorSessionId)
    try {
      return (agent && ctx.get('tokenMeter')?.contextPressure(agent.session)?.pressureTokens) || 0
    } catch {
      return 0
    }
  }
  const kTokens = (n) => `${Math.round(n / 1000)}K`

  /** Refused as row 4 lists; otherwise the request goes to the old coordinator (0027 rows 4, 6, 16). */
  async function startRollover(id, by) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    if (project.archivedAt !== undefined) throw new Error(`project ${id} is archived; unarchive it first`)
    if (project.coordinatorSessionId === undefined) throw new Error(`project ${id} has no coordinator`)
    if (project.pausedAt !== undefined) throw new Error(`project ${id} is paused; resume it first`)
    if (project.rollover !== undefined) throw new Error(`project ${id} is already rolling over`)
    const from = project.coordinatorSessionId
    project.rollover = { from, startedAt: new Date().toISOString(), by }
    rollovers.set(id, {})
    store.save()
    store.flush()
    const request = `sensencajo is moving project ${project.name} to a fresh coordinator session: this one has grown to ${kTokens(contextOf(project))} tokens. Write a handoff for your successor and end your turn; call no tools.\n`
      + 'In under 400 words: what the owner decided or asked that no spec, memory line or thread task holds yet; what you are waiting on, and from whom; what you meant to do next; '
      + "rules worth proposing that you have not proposed, one line each with the threads: a standing rule two or more threads' reports support, or a review rule for a defect a review missed.\n"
      + 'Leave out what the project state shows: threads, their reports, reviews owed, queued starts, budget.'
    try {
      await followupTo(from, userMessage(request, 'sensencajo-rollover'))
    } catch (error) {
      // No turn will take it: on at once, without a handoff (0027 p2#8).
      ctx.logger?.warn?.(`sensencajo: rollover request to ${from} not sent: ${error?.message ?? error}; going on without a handoff`)
      switchCoordinator(project)
    }
    return `project ${id} is rolling over to a fresh coordinator`
  }

  /** What the successor reads of the project now (0027 row 11, p2#7). */
  function rolloverState(project) {
    const archived = archivedIds()
    const threads = Object.entries(store.data.threads)
      .filter(([id, t]) => t.projectId === project.id && t.removedAt === undefined && !archived.has(id))
      .sort(([, a], [, b]) => a.createdAt - b.createdAt)
      .map(([id, t]) => {
        const state = t.state === 'resolved' ? 'resolved' : ctx.agents.get(id)?.status === 'running' ? 'working' : 'idle'
        const status = /\bstatus="([^"]*)"/.exec(t.lastReport ?? '')?.[1]
        const report = status === undefined ? 'no report yet' : `last report ${status} on turn ${t.lastReportedTurn}`
        return `- ${t.branch} (${id})${t.title === undefined ? '' : ` "${t.title}"`}: ${state}, ${report}${reviewing.has(id) ? ', under review, its report comes to you' : state !== 'resolved' && reviewOwed(t) ? ', review owed' : ''}${t.check?.passed === false ? ', check failed' : ''}`
      })
    // As the card words them (0025 row 9, 0019 row 4).
    const queued = Object.values(store.data.queued ?? {}).filter((e) => e.projectId === project.id).map((e) => {
      const task = nameOf(e.args).replace(/\s+/g, ' ')
      return e.startsAt === undefined ? `- Queued: ${task} — start not checked yet` : `- Queued: ${task} — starts ${e.startsAt.slice(11, 16)} UTC, ${e.model} at ${e.factor}×`
    })
    // What else is in flight, so a successor expects it (0041 row 5).
    const waits = Object.entries(project.prWaits ?? {}).sort(([, a], [, b]) => a.at - b.at)
      .map(([url, { at }]) => `- Watching ${url} since ${new Date(at).toISOString().slice(11, 16)} UTC; sensencajo tells you of each change once it settles, and when it merges or closes`)
    // A reviewer sensencajo started answers to sensencajo (0047 p1#8).
    const own = [...reviewing.keys()].filter((id) => store.data.threads[id]?.projectId === project.id).length
    const running = project.rollover === undefined ? 0 : Math.max(0, runningChildren(project.rollover.from) - own)
    const children = running === 0 ? [] : [running === 1 ? "- 1 of the previous coordinator's subagents still runs; its answer comes to you"
      : `- ${running} of the previous coordinator's subagents still run; their answers come to you`]
    const spend = project.budget === undefined ? undefined : projectSpend(project)
    const budget = [['daily', 'Today', 'today'], ['weekly', 'week', 'week']].filter(([period]) => project.budget?.[period] !== undefined)
      .map(([period, label, key]) => `${label} ${usd(spend[key].cost)} of ${usd(project.budget[period])}`)
    return [...(threads.length === 0 ? ['(no open threads)'] : threads), ...waits, ...children, ...queued, ...(budget.length === 0 ? [] : [`- ${budget.join(' · ')}`])].join('\n')
  }

  /**
   * Make the successor, brief it, hand it what was held, archive the old session and clear the record (0027 rows 9-14).
   * A successor already recorded is never made twice (row 15).
   */
  async function switchCoordinator(project, handoff) {
    if (project.rollover === undefined || switching.has(project.id)) return
    switching.add(project.id)
    const { from } = project.rollover
    try {
      if (project.coordinatorSessionId === from) {
        const brief = `You take over as coordinator of the sensencajo project ${project.name} (id ${project.id}) from session ${from}, which grew to ${kTokens(contextOf(project))} tokens and was archived; the owner can still read it.\n\n`
          + `Its handoff:\n${handoff?.trim() ? handoff.trim().slice(0, 4000) : '(the previous coordinator wrote no handoff)'}\n\n`
          + `Project state now:\n${rolloverState(project)}\n\n`
          // A rule the handoff lists is proposed before the ready line, so it is not lost to the wait (0040 row 7).
          + `Propose with ${PROPOSE_RULE_TOOL} each rule the handoff lists as worth proposing; then reply in one line that you are ready, and wait for the owner or a report.`
        // Before the switch, so the old session's late calls are counted as the coordinator's (row 9).
        const previous = (project.previousCoordinators ??= [])
        previous.push(from)
        try {
          await openCoordinator(project, undefined, project.coordinatorDefaults ?? { preset: '', provider: '', model: '', reasoningEffort: '' }, brief)
        } catch (error) {
          previous.splice(previous.lastIndexOf(from), 1)
          if (previous.length === 0) delete project.previousCoordinators
          await failRollover(project, error)
          return
        }
        delete project.coordinatorContext
        delete project.contextHistory
        // The old coordinator's resumed turn says nothing of the successor's (0032 p1#10).
        delete project.coordinatorResumedTurn
        store.save()
      }
      // In order, each removed as it goes; what the gate holds meanwhile is delivered too (row 12).
      for (let i; (i = (project.held ?? []).findIndex((h) => h.sessionId === from)) >= 0;) {
        const [{ message }] = project.held.splice(i, 1)
        if (project.held.length === 0) delete project.held
        store.save()
        await followupTo(project.coordinatorSessionId, message)
          .catch((error) => ctx.logger?.warn?.(`sensencajo: held message for ${from} not sent to ${project.coordinatorSessionId}: ${error?.message ?? error}`))
      }
      await archiveOld(project, from)
      delete project.rollover
      count(project, 'rollovers')
      store.save()
      store.flush()
    } finally {
      switching.delete(project.id)
      rollovers.delete(project.id)
    }
  }

  /** The old coordinator stays: it hears why, then gets back what was held for it (0027 row 15, p2#2). */
  async function failRollover(project, error) {
    const { from, by } = project.rollover
    const reason = error?.message ?? String(error)
    const held = (project.held ?? []).filter((h) => h.sessionId === from)
    project.held = (project.held ?? []).filter((h) => h.sessionId !== from)
    if (project.held.length === 0) delete project.held
    delete project.rollover
    store.save()
    store.flush()
    ctx.logger?.warn?.(`sensencajo: project ${project.id} did not roll over: ${reason}`)
    const note = userMessage(`sensencajo could not start a fresh coordinator for project ${project.name}: ${reason}. You stay its coordinator; tell the owner. Held messages follow.`, 'sensencajo-rollover')
    const sent = [note, ...held.map((h) => h.message)]
    if (by === 'auto') autoFailed.set(project.id, new Set(sent.map((m) => m.id)))
    for (const message of sent) {
      await followupTo(from, message).catch((e) => ctx.logger?.warn?.(`sensencajo: message to ${from} not sent: ${e?.message ?? e}`))
    }
  }

  /** Archive one old coordinator; refused as active, it is tried again each minute (0027 row 13, p2#6). */
  async function archiveOld(project, sessionId) {
    const registry = ctx.get('workspaceRegistry')
    if (registry === undefined) return
    const owe = (owed) => {
      project.archiveOwed = [...new Set([...(project.archiveOwed ?? []).filter((s) => s !== sessionId), ...(owed ? [sessionId] : [])])]
      if (project.archiveOwed.length === 0) delete project.archiveOwed
      store.save()
    }
    // DSH drops the pin only when the archive goes through; refused, the old one would stay pinned beside its successor.
    await registry.unpinSession?.(sessionId)?.catch((error) => ctx.logger?.warn?.(`sensencajo: old coordinator ${sessionId} not unpinned: ${error?.message ?? error}`))
    try {
      await registry.archiveSession(sessionId)
      owe(false)
    } catch (error) {
      owe(Array.isArray(error?.activity))
      if (!Array.isArray(error?.activity) && error?.name !== 'WorkspaceUnknownSessionError') {
        ctx.logger?.warn?.(`sensencajo: old coordinator ${sessionId} not archived: ${error?.message ?? error}`)
      }
    }
  }

  /** The minute check's rollover part: archives owed, handoffs overdue or lost to a restart, and the automatic start. */
  async function runRollovers() {
    if (ctx.get('sessionController') === undefined) return
    const limit = store.data.defaults.rolloverTokens ?? 150000
    for (const project of Object.values(store.data.projects)) {
      for (const sessionId of project.archiveOwed ?? []) await archiveOld(project, sessionId)
      if (project.rollover !== undefined) {
        // Begun before this start, or 10 minutes without its handoff: on without one (0027 rows 7, 15, p2#3).
        if (!rollovers.has(project.id) || Date.now() - Date.parse(project.rollover.startedAt) >= HANDOFF_WAIT_MS) await switchCoordinator(project)
        continue
      }
      const hub = project.coordinatorSessionId
      if (!(limit > 0) || hub === undefined || !(project.coordinatorContext >= limit) || project.pausedAt !== undefined
        || project.archivedAt !== undefined || autoFailed.has(project.id)) continue
      // Idle: no turn end for 10 minutes and not running now (0027 p2#5); its subagents may run on (0033 rows 1, 3).
      if (Date.now() - (turnEnded.get(hub) ?? bootAt) < ROLLOVER_IDLE_MS || ctx.agents.get(hub)?.status === 'running') continue
      await startRollover(project.id, 'auto').catch((error) => ctx.logger?.warn?.(`sensencajo: ${project.id} did not start a rollover: ${error?.message ?? error}`))
    }
  }

  /**
   * Archive a project after archiving its threads, then its coordinator, one by one in DSH (0010 rows 5-6);
   * never archiveAllSessions, which would take the owner's other sessions in that folder (row 1).
   * Unarchive brings its coordinator back, so reports reach it again; finished threads stay archived.
   */
  async function archiveProject(id, archived, stop) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    const registry = ctx.get('workspaceRegistry')
    const hub = project.coordinatorSessionId
    if (!archived) {
      if (project.archivedAt === undefined) return `project ${id} is not archived`
      // The coordinator first: if DSH refuses, the project stays archived rather than open with a deaf coordinator.
      const withHub = hub !== undefined && archivedIds().has(hub)
      if (withHub) {
        await registry.unarchiveSession(hub)
        // DSH's archive dropped its pin; restore it only if it had one, so the owner's unpin stands (0013 rows 10-11).
        if (project.coordinatorPinned) await pinCoordinator(hub)
      }
      delete project.coordinatorPinned
      delete project.archivedAt
      project.updatedAt = Date.now()
      store.save()
      return withHub ? `project ${id} unarchived, and its coordinator with it` : `project ${id} unarchived`
    }
    if (project.archivedAt !== undefined) return `project ${id} was already archived`
    // Held messages wait for the successor (0027 p2#14).
    if (project.rollover !== undefined) throw new Error(`project ${id} is rolling over; archive it when that is done`)
    const done = archivedIds()
    const sessions = [...Object.keys(store.data.threads).filter((s) => store.data.threads[s].projectId === id && store.data.threads[s].removedAt === undefined), hub]
      .filter((s) => s !== undefined && !done.has(s))
    if (sessions.length > 0 && registry === undefined) throw new Error('archiving a project with sessions needs the workspaceRegistry service')
    const reviewed = sessions.find((s) => reviewing.has(s))
    if (reviewed !== undefined && !stop) throw new Error(`project ${id} not archived: thread ${reviewed} is still working (review); add stop to stop it and archive`)
    // Read before archiving, which drops the pin; unarchive restores it (0013 row 10).
    const hubPinned = sessions.includes(hub) && registry.pinnedSessionIds?.includes(hub) === true
    let gone = 0
    for (const [i, sessionId] of sessions.entries()) {
      try {
        await registry.archiveSession(sessionId, stop ? { stopActivity: true } : {})
      } catch (error) {
        // A session deleted in DSH has nothing left to archive.
        if (error?.name === 'WorkspaceUnknownSessionError') { gone++; continue }
        if (!Array.isArray(error?.activity)) throw error
        const what = sessionId === hub ? 'its coordinator' : `thread ${sessionId}`
        const before = i === 0 ? '' : `; ${i} of its sessions were archived before it`
        throw new Error(`project ${id} not archived: ${what} is still working (${[...new Set(error.activity.map((a) => a.kind))].join(', ')}); add stop to stop it and archive${before}`)
      }
    }
    project.archivedAt = new Date().toISOString()
    // DSH stopped the reviewers with the coordinator; no one is left to read their reports (0047 p1#15).
    for (const sessionId of sessions) reviewing.get(sessionId)?.stop(undefined)
    dropQueued(id)
    // An archived session runs nothing; nothing is left to hold or resume (0026 row 8).
    clearPause(project)
    if (hubPinned) project.coordinatorPinned = true
    project.updatedAt = Date.now()
    store.save()
    const count = sessions.length - gone
    return `project ${id} archived; ${count} ${count === 1 ? 'session' : 'sessions'} archived in DSH${gone === 0 ? '' : `; ${gone} no longer in DSH`}`
  }

  /**
   * AgentOptions for `wanted`: the live default when it names no model, else its validated override.
   * @param {{ id: string }} project @param {{ provider: string, model: string, reasoningEffort: string }} wanted
   * @returns {Promise<object | undefined>}
   */
  async function modelOptions(project, wanted, who = `project ${project.id}`) {
    if (wanted.model === '') {
      const defaults = ctx.get('agentDefaultModel')
      if (defaults === undefined) return undefined
      // Getters, as the session controller uses: a session that records no selection follows default changes.
      return {
        get provider() { return defaults.currentSelection().provider },
        get model() { return defaults.currentSelection().model },
        get reasoningEffort() { return defaults.currentSelection().reasoningEffort },
      }
    }
    if (wanted.provider === '') throw new Error(`${who} sets model "${wanted.model}" without a provider`)
    const controller = ctx.get('modelController')
    if (controller === undefined) throw new Error(`${who} overrides the model, but no model catalog is available to validate it`)
    const selection = { provider: wanted.provider, model: wanted.model, reasoningEffort: wanted.reasoningEffort || undefined }
    const reason = catalogRejects(await controller.catalog(), selection)
    if (reason !== undefined) throw new Error(`${who} model override rejected: ${reason}`)
    return selection
  }

  /**
   * Everything agents.create needs for a session on `wanted`'s model and `presetId` (empty: the configured default).
   * As the session controller composes a session: resolve the preset first, mount it before publication.
   */
  /** `modelBy` and `presetBy` name who chose a routed model or preset (0009); unset, errors read as before. */
  async function compose(project, wanted, presetId, { modelBy, presetBy } = {}) {
    const agentOptions = await modelOptions(project, wanted, modelBy)
    const presets = ctx.get('agentPresets')
    let preset
    try {
      preset = presets === undefined ? undefined : (await presets.resolve(presetId || undefined)).id
    } catch (error) {
      if (presetBy === undefined) throw error
      throw new Error(`${presetBy} preset rejected: ${error?.message ?? error}`)
    }
    if (preset === undefined && presetId) throw new Error(`${presetBy ?? `project ${project.id}`} sets preset "${presetId}", but no preset registry is available`)
    return {
      ...(agentOptions === undefined ? {} : { agentOptions }),
      preset,
      setup: async (agentCtx, agent) => {
        installModelSelection?.(agentCtx)
        // Recorded in the session, where DSH's model picker reads it and a resume finds it; never saved as DSH's default (0010 row 17).
        if (wanted.model !== '') agent.model.select(agentOptions)
        if (preset !== undefined) await presets.mount(agentCtx, preset)
      },
    }
  }

  /** Failed threads an escalation spawn is starting a replacement for. */
  const escalating = new Set()

  /** The failed thread an escalation names, by session id or branch, checked in the order 0020 row 6 gives: [id, thread]. */
  function escalatedThread(project, value, dir) {
    const found = Object.entries(store.data.threads)
      .find(([id, t]) => t.projectId === project.id && t.removedAt === undefined && (id === value || t.branch === value))
    if (found === undefined) throw new Error(`no thread ${value} in project ${project.id}`)
    const [id, thread] = found
    if (archivedIds().has(id)) throw new Error(`thread ${thread.branch} is archived; only the owner can unarchive it`)
    if (ctx.agents.get(id)?.status === 'running') throw new Error(`thread ${thread.branch} is working; escalate it once its turn ends`)
    // Its replacement carries the task on: a second escalation would run it twice.
    if (thread.escalatedTo !== undefined) {
      throw new Error(`thread ${thread.branch} was already escalated to ${store.data.threads[thread.escalatedTo]?.branch ?? thread.escalatedTo}; escalate that one`)
    }
    if (dir !== undefined && realpathSync(dir) !== thread.dir) throw new Error(`an escalation works in ${thread.dir} of thread ${thread.branch}`)
    return found
  }

  /** An effort, an empty one standing for the model's declared default when the catalog names one (0020 row 13). */
  const effortOf = (catalog, provider, model, effort) => effort
    || catalog?.groups.find((g) => g.id === provider)?.models.find((m) => m.id === model)?.reasoning?.defaultEffort || ''
  const onRung = (catalog, rung, selection) => rung.provider === selection.provider && rung.model === selection.model
    && effortOf(catalog, rung.provider, rung.model, rung.effort) === effortOf(catalog, selection.provider, selection.model, selection.reasoningEffort)
  const ranOn = (thread) => (thread.selection === undefined ? 'its model'
    : `${thread.selection.provider}/${thread.selection.model} · ${thread.selection.reasoningEffort || 'default'}`)

  /** The rung after the failed thread's, or the first that differs from what it ran on (0020 row 7). */
  function nextRung(catalog, ladder, failed) {
    if (ladder.length === 0) throw new Error('the escalation ladder is empty; name provider and model, or ask the owner to set it in Settings › Sensencajo')
    const at = failed.rung !== undefined ? failed.rung + 1
      : ladder.findIndex((r) => failed.selection === undefined || !onRung(catalog, r, failed.selection))
    const rung = ladder[at]
    if (at < 0 || rung === undefined) throw new Error(`no escalation rung after ${ranOn(failed)}; ask the owner`)
    return { provider: rung.provider, model: rung.model, reasoningEffort: rung.effort }
  }

  /** What an escalated thread is told of the one it replaces (0020 row 9). */
  const handoff = (failed) => `Escalated from thread ${failed.branch}, which ran on ${ranOn(failed)} and did not finish. `
    + `Your worktree starts at its last commit; anything it left uncommitted is not here. Its last report:\n${failed.lastReport ?? 'It sent no report.'}`

  /** A thread's model at an effort: the project's, or DSH's default read now when the project follows it (0020 row 1). */
  function fixedModel(defaults) {
    if (defaults.model !== '') return defaults
    const current = ctx.get('agentDefaultModel')?.currentSelection()
    if (!current?.model) throw new Error("effort needs a model, and DSH's default model is unavailable; name provider and model too")
    return { provider: current.provider, model: current.model }
  }

  /**
   * `caller` is the session that asked; a thread started from the panel has none and is a top-level session.
   * `preset`, `provider` and `model` route this one thread (0009); unset, the project's values apply.
   */
  /** A thread started now, or kept in store.json until its model is at its lowest price (0025 rows 2-4). */
  async function startThread(caller, args, start, by) {
    if (start === undefined || start === 'now') return spawnThread(caller, args)
    if (start !== 'cheap') throw new Error('start must be now or cheap')
    if (args.escalates !== undefined) throw new Error('an escalation starts now')
    const now = Date.now()
    const { at, price, selection } = await queuedStart(args, now)
    if (at <= now) return spawnThread(caller, args)
    // A random suffix, so a cancelled id is never reused (0025 p1#2).
    const id = `queued-${randomUUID().slice(0, 8)}`
    ;(store.data.queued ??= {})[id] = { projectId: args.projectId, args, queuedAt: new Date(now).toISOString(), by, ...nextStart(at, price, selection) }
    store.save()
    const when = new Date(at).toISOString().slice(0, 16).replace('T', ' ')
    return `queued ${id}: starts at ${when} UTC, when ${selection.provider}/${selection.model} costs ${priceFactor(price, at)}× (${price.hours}); now ${priceFactor(price, now)}×`
  }

  /** When a spawn would start at its model's lowest price, after every check a spawn makes but the cap and budget. */
  async function queuedStart(args, now = Date.now()) {
    const { selection } = await spawnThread(undefined, { ...args, dryRun: true })
    const price = selection === undefined ? undefined : storedPrices().find((p) => p.provider === selection.provider && p.model === selection.model)
    return { at: cheapestStart(price, now), price, selection }
  }

  /** Each queued entry whose time has come is spawned; one that fails is dropped and its coordinator told (0025 row 5). */
  /** What the card shows of a queued start, kept on its entry so a poll runs no dry spawn (0025 p2#2). */
  function nextStart(at, price, selection) {
    return { startsAt: new Date(at).toISOString(), model: `${selection.provider}/${selection.model}`, factor: priceFactor(price, at) }
  }
  function cancelQueued(id) {
    delete store.data.queued[id]
    store.save()
    return `queued ${id} cancelled; it never started`
  }
  async function runQueue() {
    // At boot DSH mounts its services after this plugin: a pass waits until a spawn and its report can work (0025 p1#6).
    if (ctx.get('worktrees') === undefined || ctx.get('sessionController') === undefined) return
    for (const [id, entry] of Object.entries(store.data.queued ?? {})) {
      // A paused project's starts wait; after Resume they are planned again (0026 row 5).
      if (store.data.projects[entry.projectId]?.pausedAt !== undefined) continue
      let at
      try {
        const next = await queuedStart(entry.args)
        // No model yet (DSH's default model not mounted): the entry waits for a later minute.
        if (next.selection === undefined) continue
        at = next.at
        const fresh = nextStart(at, next.price, next.selection)
        if (Object.keys(fresh).some((key) => entry[key] !== fresh[key])) {
          Object.assign(entry, fresh)
          store.save()
        }
      } catch {
        // A check that fails now fails the spawn below, which tells the coordinator at once (0025 p1#7).
        at = Date.now()
      }
      if (at > Date.now() || store.data.queued?.[id] === undefined) continue
      delete store.data.queued[id]
      store.save()
      const project = store.data.projects[entry.projectId]
      // The coordinator's own spawn starts as its child; the owner's command as no one's (0025 p1#3).
      const caller = entry.by === 'tool' && project?.coordinatorSessionId !== undefined ? { id: project.coordinatorSessionId } : undefined
      try {
        await spawnThread(caller, entry.args)
      } catch (error) {
        if (project !== undefined) tellCoordinator(project, `queued ${id} did not start: ${error?.message ?? error}. Its task: ${entry.args.task.slice(0, 200)}`, 'queued')
      }
    }
  }

  /** A project removed or archived takes its queued starts with it (0025 row 6). */
  function dropQueued(projectId) {
    for (const [id, entry] of Object.entries(store.data.queued ?? {})) if (entry.projectId === projectId) delete store.data.queued[id]
  }

  async function spawnThread(caller, { projectId, dir, title: givenTitle, task, preset: routedPreset, provider, model, effort, escalates, contract: given, via = 'thread', dryRun = false }) {
    const project = store.data.projects[projectId]
    if (project === undefined) throw new Error(`unknown project ${projectId}`)
    if (project.archivedAt !== undefined) throw new Error(`project ${projectId} is archived; unarchive it first`)
    if (project.pausedAt !== undefined) throw new Error(`project ${projectId} is paused; resume it first`)
    const [failedId, failed] = escalates === undefined ? [] : escalatedThread(project, escalates, dir)
    // An escalation keeps the failed thread's contract; the fields it gives replace that field (0022 row 3).
    const merged = failed?.contract === undefined ? given : { ...failed.contract, ...given }
    if (merged !== undefined && merged.criteria === undefined) throw new Error('criteria must list 1 to 30 items')
    const contract = merged === undefined ? undefined
      : { ...(merged.spec === undefined ? {} : { spec: merged.spec }), decisions: merged.decisions ?? [], scope: merged.scope ?? [], criteria: merged.criteria }
    // A dry run checks what does not depend on when the thread starts: the cap and budget wait for its start (0025 row 3).
    if (!dryRun) checkOpenThreads(project, failedId)
    if (via === SPAWN_TOOL && !dryRun) {
      checkBudgets(project)
      checkThreadCap(project)
    }
    const worktrees = ctx.get('worktrees')
    if (worktrees === undefined) throw new Error('ctx.worktrees is unavailable; mount @deepseek-ai/dsh-experimental-worktree')
    const source = failed?.dir ?? (dir === undefined ? project.dirs[0] : realpathSync(dir))
    if (!project.dirs.includes(source)) throw new Error(`${dir ?? source} is not a dir of project ${project.id}: ${project.dirs.join(', ')}`)
    const ladder = store.data.defaults.ladder ?? []
    // Read once, to name a default effort; without a catalog an empty effort stays empty.
    const catalog = await ctx.get('modelController')?.catalog().catch(() => undefined)
    const wanted = provider ? { provider, model, reasoningEffort: effort ?? '' }
      : effort !== undefined ? { ...fixedModel(project.threadDefaults), reasoningEffort: effort }
      : failed !== undefined ? nextRung(catalog, ladder, failed)
      : project.threadDefaults
    // compose runs before the thread is reserved, so a refused routing leaves nothing behind (0009 row 7).
    // Only a routed value is refused under the router's name; the project's own values keep their wording.
    const { preset, ...composed } = await compose(project, wanted, routedPreset || project.preset, {
      ...(provider || effort || failed ? { modelBy: via } : {}), ...(routedPreset ? { presetBy: via } : {}),
    })
    // What the thread starts on, kept for the panel and for escalation (0020 row 3); its model's declared default for
    // an empty effort (0020 row 13).
    const start = wanted.model === '' ? ctx.get('agentDefaultModel')?.currentSelection() : wanted
    const selection = start === undefined ? undefined
      : { provider: start.provider, model: start.model, reasoningEffort: effortOf(catalog, start.provider, start.model, start.reasoningEffort) }
    // The rung it starts on, wherever its model came from, so its own escalation climbs from there (0020 row 7).
    const rung = selection === undefined ? -1 : ladder.findIndex((r) => onRung(catalog, r, selection))
    if (dryRun) return { selection }

    // Reserve the name before the first await on creation, so concurrent spawns never pick the same branch.
    const sessionId = `session-${randomUUID()}`
    const home = await ensureHome(project)
    // Again here, with no await before the record is stored: two spawns that passed the first check cannot both fit.
    // Two escalations of one thread that both passed the checks: only the first goes on. No await until the try.
    if (failed !== undefined && (escalating.has(failedId) || failed.escalatedTo !== undefined)) throw new Error(`thread ${failed.branch} is already being escalated`)
    checkOpenThreads(project, failedId)
    if (failedId !== undefined) escalating.add(failedId)
    const name = `sensencajo/${nextThreadName(store.data.threads, project.id)}`
    const createdAt = Date.now()
    const title = givenTitle ?? failed?.title
    const titled = title === undefined ? {} : { title }
    store.data.threads[sessionId] = { projectId: project.id, dir: source, branch: name, ...titled, task, createdAt }
    let handle
    let base = {}
    try {
      handle = await ctx.agents.create({
        sessionId,
        meta: { cwd: home, ...(caller === undefined ? {} : { parentSession: caller.id }), ...(preset === undefined ? {} : { agentPreset: preset }) },
        ...composed,
      })
      // Born in the project's home, so it joins the project's workspace; moved into its repository before the
      // worktree is made, which DSH finds from the working directory (0013 row 5). DSH's worktree runtime needs
      // the working-directory service, so wherever worktrees exists, so does this.
      await ctx.get('workingDirectory')?.set(handle.agent, source)
      // An escalation starts at the failed branch's last commit; that branch and worktree stay as they are (0020 row 8).
      // Any other thread starts at the newest commit of the folder's branch, also when its checkout must stay behind (0046 row 3).
      if (failed === undefined) base = await freshen(source)
      const from = failed?.branch ?? base.from
      const worktree = await worktrees.create(handle.agent, { name, ...(from === undefined ? {} : { from }) })
      store.data.threads[sessionId] = {
        // A delete that landed while this spawn ran marked the reservation; the record keeps the mark.
        ...(store.data.threads[sessionId]?.removedAt === undefined ? {} : { removedAt: store.data.threads[sessionId].removedAt }),
        projectId: project.id,
        dir: source,
        branch: worktree.branch,
        worktree: worktree.path,
        baseCommit: worktree.baseCommit,
        ...titled,
        task,
        ...(contract === undefined ? {} : { contract }),
        createdAt,
        ...(selection === undefined ? {} : { selection }),
        ...(rung < 0 ? {} : { rung }),
        ...(failedId === undefined ? {} : { escalatedFrom: failedId }),
      }
      count(project, 'threads')
      if (failed !== undefined) {
        count(project, 'escalations')
        // Started, so the failed thread gives up its slot, in the same save as the new record (0020 row 10).
        failed.state = 'resolved'
        failed.resolvedAt = Date.now()
        failed.escalatedTo = sessionId
      }
    } catch (error) {
      delete store.data.threads[sessionId]
      await handle?.dispose().catch(() => {})
      throw error
    } finally {
      escalating.delete(failedId)
    }
    store.save()
    // Joined only once the worktree exists: a failed spawn disposes the session, which must not stay in a workspace.
    await joinWorkspace(sessionId, home)
    const t = store.data.threads[sessionId]
    if (title !== undefined) nameSession(handle.agent.session, title)
    // The rules as a message too: a preset whose persona is the complete prompt drops the system section (0030 row 1).
    handle.agent.inject?.(userMessage(threadProtocol(project, t, pullsOn(project)), 'sensencajo-protocol'))
    // The task, then its contract, criteria last (0022 row 2); an escalation's handoff goes first (0021 row 26).
    const first = contract === undefined ? task : `${task}\n\n${contractText(contract)}`
    handle.agent.followup(userMessage(failed === undefined ? first : `${handoff(failed)}\n\n${first}`, 'user'))
    const said = [...(base.fresh === false ? [base.line] : []), ...await overlaps(sessionId, t)]
    // The model it got, so a coordinator that named none still knows (0020 row 12).
    return `thread ${sessionId} started on ${t.branch} at ${t.worktree} (base ${t.baseCommit.slice(0, 12)})${t.selection === undefined ? '' : ` on ${ranOn(t)}`}${said.length === 0 ? '' : `. ${said.join(' ')}`}`
  }

  /**
   * One sentence for each other open work whose scope shares files with this new thread's, the three largest first
   * (0050 rows 1-2): threads of the same folder not resolved, or whose branch has a pull request still followed.
   */
  async function overlaps(sessionId, thread) {
    const project = store.data.projects[thread.projectId]
    const followed = new Set(Object.values(project?.prWaits ?? {}).map((wait) => wait.branch))
    const archived = archivedIds()
    const others = Object.entries(store.data.threads).filter(([id, t]) => id !== sessionId && t.projectId === thread.projectId && t.dir === thread.dir
      && t.removedAt === undefined && !archived.has(id) && t.contract?.scope?.length > 0 && (t.state !== 'resolved' || t.pr?.state === 'open' || followed.has(t.branch)))
    if (!(thread.contract?.scope?.length > 0) || others.length === 0) return []
    try {
      // Without the repository's fsmonitor, which a thread can set (as 0046 row 2).
      const { stdout } = await git('git', ['-C', thread.worktree, '-c', 'core.fsmonitor=false', 'ls-files', '-z'], { timeout: 5000, maxBuffer: 32 << 20 })
      // Files the owner has reviews skip, such as a changelog, are shared by nature.
      const skip = project.reviewSkip?.[thread.dir] ?? []
      const own = stdout.split('\0').filter((file) => file !== '' && matchesAny(file, thread.contract.scope) && !matchesAny(file, skip))
      return others.map(([, t]) => ({ branch: t.branch, shared: own.filter((file) => matchesAny(file, t.contract.scope)) }))
        .filter(({ shared }) => shared.length > 0).sort((a, b) => b.shared.length - a.shared.length).slice(0, 3)
        .map(({ branch, shared }) => `Its scope shares ${shared.length} ${shared.length === 1 ? 'file' : 'files'} with ${branch}, such as ${shared[0]}: expect a conflict, or let one wait for the other.`)
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: scope of ${sessionId} not compared: ${error?.message ?? error}`)
      return []
    }
  }

  /** Projects whose skipped wake was already logged this host run. */
  const skipLogged = new Set()

  /** Before its first message, or DSH titles it from that; once only, so the owner's own title stays (0045 rows 2, 7). */
  function nameSession(session, title) {
    try {
      ctx.get('sessionTitle')?.rename(session, title)
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: ${session.id} not titled: ${error?.message ?? error}`)
    }
  }

  /** `caller` is the session that ran the command; one started from the panel has none and is a top-level session (0010 row 15). */
  async function createCoordinator(caller, { id, options }) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    if (project.archivedAt !== undefined) throw new Error(`project ${id} is archived; unarchive it first`)
    if (project.coordinatorSessionId !== undefined) {
      const ignored = Object.keys(options).length === 0 ? '' : `; ${Object.keys(options).join(', ')} not applied`
      return `project ${id} already has coordinator ${project.coordinatorSessionId}${ignored}`
    }
    // Options overlay the defaults the settings modal may have stored.
    const stored = project.coordinatorDefaults
    const defaults = {
      preset: options.preset ?? stored?.preset ?? '',
      provider: options.provider ?? stored?.provider ?? '',
      model: options.model ?? stored?.model ?? '',
      reasoningEffort: options.effort ?? stored?.reasoningEffort ?? '',
    }
    const { sessionId, home } = await openCoordinator(project, caller, defaults, coordinatorBrief(project))
    return `coordinator ${sessionId} created for project ${id} in ${home}; its threads now report to it`
  }

  /**
   * Create a project's coordinator session, join it to the workspace, pin it and send it `brief` (0010 row 18, 0013
   * rows 4, 9-10); a rollover's successor is made the same way (0027 row 9). A failed create restores what was stored.
   */
  async function openCoordinator(project, caller, defaults, brief) {
    // Recorded before the first await: a concurrent command sees it and creates nothing,
    // and the agent/created listener already knows the session as this project's coordinator.
    const sessionId = `session-${randomUUID()}`
    const before = { id: project.coordinatorSessionId, defaults: project.coordinatorDefaults }
    project.coordinatorSessionId = sessionId
    project.coordinatorDefaults = defaults
    let handle
    let home
    try {
      const { preset, ...composed } = await compose(project, defaults, defaults.preset)
      home = await ensureHome(project)
      // Born in the project's home and staying there: its writes go through threads (0013 row 4).
      handle = await ctx.agents.create({
        sessionId,
        meta: { cwd: home, ...(caller === undefined ? {} : { parentSession: caller.id }), ...(preset === undefined ? {} : { agentPreset: preset }) },
        ...composed,
      })
    } catch (error) {
      if (project.coordinatorSessionId === sessionId) {
        for (const [key, value] of [['coordinatorSessionId', before.id], ['coordinatorDefaults', before.defaults]]) {
          if (value === undefined) delete project[key]
          else project[key] = value
        }
      }
      throw error
    }
    project.updatedAt = Date.now()
    skipLogged.delete(project.id)
    store.save()
    await joinWorkspace(sessionId, home)
    await pinCoordinator(sessionId)
    nameSession(handle.agent.session, `${project.name} coordinator`)
    // Its first turn takes it out of DSH's blank state, so the sidebar shows it (0010 row 18).
    try {
      handle.agent.followup(userMessage(brief, 'user'))
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: brief not sent to coordinator ${sessionId}: ${error?.message ?? error}`)
    }
    return { sessionId, home }
  }

  /** The project `sessionId` coordinates, if any. */
  const coordinatedProject = (sessionId) => Object.values(store.data.projects).find((p) => p.coordinatorSessionId === sessionId)

  /** The tool a coordinator starts follow-up threads with: hub and spokes, so threads never get it. */
  /** The non-broken presets the spawn tool offers, as { id, description }; undefined without a preset registry. */
  let roster
  async function loadRoster() {
    const presets = ctx.get('agentPresets')
    roster = presets === undefined ? undefined
      : (await presets.list()).filter((p) => p.broken === undefined).map((p) => ({ id: p.id, ...(p.description === undefined ? {} : { description: p.description }) }))
    return roster
  }
  loadRoster().catch((error) => ctx.logger?.warn?.(`sensencajo: the preset list failed: ${error?.message ?? error}`))

  /** Sessions created before 0010 join their workspace once, when the registry is up (0010 row 4). */
  ctx.inject(['workspaceRegistry', 'sessionPersistence'], () => backfillWorkspaces().catch((error) =>
    ctx.logger?.warn?.(`sensencajo: attaching earlier sessions to DSH workspaces failed: ${error?.message ?? error}`)))
  async function backfillWorkspaces() {
    const registry = ctx.get('workspaceRegistry')
    const attached = new Set(registry.list().flatMap((workspace) => workspace.sessionIds))
    const owned = [
      ...Object.values(store.data.projects).map((p) => p.coordinatorSessionId),
      ...Object.entries(store.data.threads).filter(([, t]) => t.removedAt === undefined && store.data.projects[t.projectId] !== undefined).map(([id]) => id),
    ].filter((id) => id !== undefined && !attached.has(id))
    for (const sessionId of owned) {
      // The stored header names the folder DSH checks; a session with none was deleted, and gets no workspace.
      const cwd = (await ctx.get('sessionPersistence').stat(sessionId))?.header?.cwd
      if (cwd !== undefined) await joinWorkspace(sessionId, cwd)
    }
  }

  /** `presets` is the roster as the tool is built; without one the tool takes no preset (0009 row 4). */
  function spawnTool(project, presets) {
    const offered = presets?.length ? presets : undefined
    return {
      name: SPAWN_TOOL,
      // One line per preset, from the registry, so the coordinator routes without guessing (0009 row 5).
      description: `Start a worktree thread for project ${project.name}: a new session that works on the task on its own git branch, in a worktree of one of the project's repositories. Each turn the thread finishes is reported back to you as a <thread-report>, except one it ends still working (its status working, or its subagents still running): that work arrives in the report of a later turn. Start one thread per repository a change touches.`
        + (offered === undefined ? '' : `\nPresets a thread can run on:\n${offered.map((p) => `- ${p.id}${p.description ? ` — ${p.description}` : ''}`).join('\n')}`),
      parameters: {
        type: 'object',
        properties: {
          dir: { type: 'string', enum: project.dirs, description: 'Repository the thread works in.' },
          title: { type: 'string', description: "The thread's name, at most 60 characters: what changes, with the issue or pull request number if there is one, such as 'Keep errors when stop() retries (#1233)'. The owner sees it in the sidebar and the panel, and it titles the thread's pull request." },
          task: { type: 'string', description: 'The goal and the context, as paths. The thread sees only this, the contract fields, the project\'s standing rules and its memory.' },
          spec: { type: 'string', description: "The spec's absolute path, or a .telltale/ spec's folder; the reviewer reads it." },
          decisions: {
            type: 'array', description: "Decisions the thread works under, each with its id (D2, or a .telltale/ spec's row number), grade and value.",
            items: { type: 'object', properties: { id: { type: 'string' }, grade: { type: 'string', enum: ['LOCKED', 'ASSUMED', 'OPEN'] }, text: { type: 'string' } }, required: ['id', 'grade', 'text'], additionalProperties: false },
          },
          scope: { type: 'array', items: { type: 'string' }, description: 'Files and folders the thread may change, as globs from the repository root, such as src/**.' },
          criteria: {
            // DSH's tool schemas take no minItems or maxItems: the bound is checked in code (0022 row 1).
            type: 'array',
            description: "Acceptance criteria, A1, A2 and on, 1 to 30 of them, each with the test or command that shows it; written last in the thread's first message. Required unless escalates is set.",
            items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' }, check: { type: 'string' }, by: { type: 'string', enum: ['reviewer', 'ci', 'owner'], description: 'Who settles it: reviewer, the default; ci, when only CI on the pull request can show it; owner, when only the owner can judge it.' } }, required: ['id', 'text', 'check'], additionalProperties: false },
          },
          ...(offered === undefined ? {} : {
            preset: { type: 'string', enum: offered.map((p) => p.id), description: "Preset the thread runs on. Omit it for the project's preset." },
          }),
          provider: { type: 'string', description: "Model provider for this thread, given together with model. Omit both for the project's model." },
          model: { type: 'string', description: 'Model id under provider, given together with provider.' },
          effort: { type: 'string', description: "Reasoning effort for this thread, as the model's catalog names it. Alone, it applies to the project's thread model; with provider and model, to that model. Omit it for the model's default." },
          start: { type: 'string', enum: ['now', 'cheap'], description: "now, the default, or cheap: wait until the thread's model is at its lowest price in the owner's price list; the reply says when it starts." },
          escalates: { type: 'string', description: "Branch of a thread of this project that failed: the new thread restarts its task on the next rung of the owner's ladder, from that branch's last commit. dir may then be omitted." },
        },
        required: ['title', 'task'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args, exec) {
        if (typeof args?.task !== 'string' || args.task.trim() === '') throw new Error('task must be a non-empty string')
        // The contract is checked first, before any session exists (0022 row 1); an escalation may inherit its criteria.
        const contract = checkContract(args)
        if (contract?.criteria === undefined && !args.escalates) throw new Error('criteria must list 1 to 30 items')
        if (typeof args.dir !== 'string' && !args.escalates) throw new Error(`dir must be one of: ${project.dirs.join(', ')}`)
        for (const key of ['title', 'dir', 'preset', 'provider', 'model', 'effort', 'escalates']) {
          if (args[key] !== undefined && typeof args[key] !== 'string') throw new Error(`${key} must be a string`)
        }
        // Checked before any session exists (0009 row 1); an empty string is unset.
        if (Boolean(args.provider) !== Boolean(args.model)) throw new Error(`provider and model go together; ${args.provider ? 'model' : 'provider'} is missing`)
        // DSH does not check required fields, and a coordinator copies its earlier untitled calls (0045 row 1).
        if (prTitle(args.title) === '' && !args.escalates) throw new Error('title is required: name the thread in at most 60 characters, what changes, with the issue or pull request number if there is one')
        return startThread(exec.agent ?? { id: project.coordinatorSessionId }, {
          projectId: project.id, dir: args.dir, title: prTitle(args.title) || undefined, task: args.task.trim(),
          preset: args.preset || undefined, provider: args.provider || undefined, model: args.model || undefined, effort: args.effort || undefined, escalates: args.escalates || undefined, contract, via: SPAWN_TOOL,
        }, args.start || undefined, 'tool')
      },
    }
  }

  /** A thread of `project` by its session id, as the close and message tools take it. */
  function projectThread(project, id) {
    const thread = typeof id === 'string' ? store.data.threads[id] : undefined
    if (thread === undefined || thread.projectId !== project.id || thread.removedAt !== undefined) throw new Error(`${id} is not a thread of project ${project.id}`)
    return thread
  }

  const threadParameter = { type: 'string', description: 'The thread\'s session id, as its <thread-report session="…"> gives it.' }

  /**
   * The models DSH lets an agent name for a subagent, as 'provider/model' (0031 p0#3): null with its switch off, when an
   * agent may name only its own model; undefined when this DSH has no such setting.
   */
  function subagentModels() {
    const setting = ctx.get('subagentModelSelection')
    if (typeof setting?.allowedRoutes !== 'function') return undefined
    try {
      return setting.allowedRoutes()?.map((route) => `${route.provider}/${route.model}`) ?? null
    } catch {
      // DSH throws on a list it cannot use, and then refuses every named model.
      return []
    }
  }

  /** Where a thread's review files are: its brief, and the reviewer's last reply. */
  const reviewFile = (project, sessionId, ending = '.md') => join(homeOf(project), 'reviews', `${sessionId}${ending}`)

  /** Write the brief a fresh reviewer reads to its file, so no one copies it (0031 row 3, 0047 row 3); returns the path. */
  async function writeBrief(project, sessionId, thread) {
    if (thread.baseCommit === undefined) throw new Error(`thread ${sessionId} has no base commit; review it from its task`)
    const path = reviewFile(project, sessionId)
    mkdirSync(dirname(path), { recursive: true })
    // sensencajo's own passing run on this very commit, so the reviewer does not repeat it (0036 rows 5, 7: the
    // folder's command as it is now, since the record keeps none).
    const command = checkOf(projectOf(project.id), thread.dir)
    const head = await cleanHead(thread.worktree)
    const ran = thread.check?.passed === true && thread.check.head !== undefined && command !== undefined && head === thread.check.head
      ? { command, head: thread.check.head } : undefined
    // The commit this review sees, when nothing uncommitted rides along (0037 row 1).
    if (head === undefined) delete thread.briefHead
    else thread.briefHead = head
    store.save()
    // A later review reads what changed since the last one first (0037 rows 6, 8); a first review reads it all.
    const last = reviewOwed(thread) && thread.review?.head !== undefined && await isAncestor(thread.worktree, thread.review.head) ? thread.review : undefined
    writeAtomic(path, `${reviewBrief(thread, ran, last, projectOf(project.id).reviewRules)}\n`)
    return path
  }

  /** The project's reviewer model, else the one in Settings; an empty model leaves DSH its default (0031 rows 4, 17). */
  function reviewerModel(project) {
    const own = projectOf(project.id).reviewerDefaults
    return own?.model ? { provider: own.provider, model: own.model, effort: own.reasoningEffort } : globalDefaults().reviewerModel
  }

  /** The brief a fresh reviewer gets, printed from the stored contract, never the thread's account (0022 row 6). */
  function reviewBriefTool(project) {
    return {
      name: REVIEW_BRIEF_TOOL,
      description: `Write the brief for reviewing a thread of project ${project.name} that reported done to a file, and say how to start the subagent that reviews it.`,
      parameters: { type: 'object', properties: { thread: threadParameter }, required: ['thread'], additionalProperties: false },
      output: STRING_OUTPUT,
      async execute(args, exec) {
        const thread = projectThread(project, args?.thread)
        if (reviewing.has(args.thread)) throw new Error(underReview(thread))
        const path = await writeBrief(project, args.thread, thread)
        const { provider, model, effort } = reviewerModel(project)
        // DSH refuses a model its subagent setting does not allow, so such a model is not named (0031 p0#3).
        const lead = exec?.agent?.model.current() ?? ctx.get('agentDefaultModel')?.currentSelection()
        const allowed = subagentModels()
        const refused = model !== '' && allowed !== undefined && !(allowed ?? [`${lead?.provider}/${lead?.model}`]).includes(`${provider}/${model}`)
        const warning = refused ? ` DSH does not let subagents run on the reviewer model ${provider}/${model}, so name no provider or model: DSH's default subagent model reviews this time. Tell the owner to allow it in DSH under Plugins, Subagent.` : ''
        const on = model === '' || refused ? '' : `, with provider "${provider}" and model "${model}"${effort ? ` and reasoning_effort "${effort}"` : ''},`
        return `The brief for ${thread.branch} is in ${path}. Start one fresh read-only subagent (spawn, never fork)${on} with exactly this prompt: Read ${path} and do what it says. When it finishes, call ${REVIEW_RECORD_TOOL} with thread "${args.thread}" and subagent set to the name you gave it.${warning}`
      },
    }
  }

  /** A session's log entries newest first, a page at a time, until `visit` returns true. */
  async function scanBack(address, visit) {
    const controller = ctx.get('sessionController')
    if (typeof controller?.events !== 'function') throw new Error('the sessionController service is unavailable to read session logs')
    let beforeSeq
    for (;;) {
      const page = await controller.events({ address, maxMessages: 200, ...(beforeSeq === undefined ? {} : { beforeSeq }) }, new AbortController().signal)
      const events = page.records.map((record) => record.event).filter((event) => Number.isFinite(event?.seq))
      for (let i = events.length - 1; i >= 0; i--) if (visit(events[i])) return
      if (!page.hasMore || events.length === 0) return
      beforeSeq = events[0].seq
    }
  }

  /** The newest subagent/catalog entry of the coordinator's log naming `name`, by name or session id. */
  async function catalogEntry(coordinator, name) {
    let entry
    await scanBack({ kind: 'session', sessionId: coordinator }, (event) => {
      if (event.type === 'subagent/catalog' && (event.data?.name === name || event.data?.childId === name)) entry = event.data
      return entry !== undefined
    })
    return entry
  }

  /** A reviewer's reply: the last text before its last turn's end, which must have completed (0031 rows 5-6). */
  async function reviewerReply(project, name) {
    const coordinator = projectOf(project.id).coordinatorSessionId
    const entry = coordinator === undefined ? undefined : await catalogEntry(coordinator, name)
    if (entry === undefined) throw new Error(`no subagent ${name} of this coordinator`)
    let end
    let text
    await scanBack({ kind: 'subagent', parentSessionId: coordinator, childSessionId: entry.childId, mode: 'unknown' }, (event) => {
      if (end === undefined) {
        if (event.type === 'turn/end') end = event
        return end !== undefined && end.data?.reason?.kind !== 'completed'
      }
      if (event.type === 'turn/start') return true
      if (event.type !== 'assistant/message') return false
      const found = (event.data?.message?.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('')
      if (found.trim() !== '') text = found
      return text !== undefined
    })
    if (end === undefined) throw new Error(`subagent ${name} has not finished a turn`)
    if (end.data?.reason?.kind !== 'completed') throw new Error(`subagent ${name}'s last turn was stopped (${end.data?.reason?.kind ?? 'unknown'}); start the review again`)
    return text ?? ''
  }

  /** A reviewer's verdict kept on its thread and counted; it ends the review owed (0022 rows 7-8). */
  function keepReview(project, thread, review) {
    thread.review = { at: Date.now(), turn: thread.lastReportedTurn ?? 0, ...review, ...(thread.briefHead === undefined ? {} : { head: thread.briefHead }) }
    // One brief's commit for one record: a second record with no new brief keeps no commit (p1#7).
    delete thread.briefHead
    const stored = projectOf(project.id)
    count(stored, 'reviews')
    count(stored, 'broken', review.broken.length)
    count(stored, 'unproven', review.unproven.length)
    count(stored, 'departures', review.departures)
    store.save()
  }

  const REVIEW_MS = 45 * 60000
  /**
   * Per thread under review by sensencajo: { stop, gone }. stop(part) ends the review with that Review part, or with none
   * sends no report; gone settles once the reviewer has left (0047 row 6).
   */
  const reviewing = new Map()
  /** Per thread, the newest turn it started; DSH starts one right after another when a message waits. */
  const newestTurn = new Map()
  const PUT_OFF = 'Review: put off, the thread started another turn; its next done report brings one.'
  const notRun = (why) => `Review: not run, ${why}.`
  let reviewsOver = false
  ctx.effect(() => () => {
    reviewsOver = true
    for (const { stop } of reviewing.values()) stop(undefined)
  }, 'sensencajo: reviews')
  const underReview = (thread) => `sensencajo is reviewing ${thread.branch}; its report brings the verdict`

  /**
   * Review a thread's done turn, as a subagent of its coordinator that only sensencajo hears from (0047 rows 1-3).
   * Returns the report's Review part, or undefined when no report may go out. Never throws.
   */
  async function runReview(sessionId, thread, project, turn) {
    // Unloaded before it began, so nothing was stored for the next start (p1#13).
    if (reviewsOver) return notRun('sensencajo was reloaded')
    if ((newestTurn.get(sessionId) ?? turn) > turn) return PUT_OFF
    let stop
    let left
    const stopped = new Promise((resolve) => { stop = (part) => resolve({ part }) })
    const entry = { stop, gone: new Promise((resolve) => { left = resolve }) }
    reviewing.set(sessionId, entry)
    const timer = setTimeout(() => stop(notRun('it took longer than 45 minutes')), REVIEW_MS)
    timer.unref?.()
    // DSH ends the reviewer first when it stops: a report sent then goes into a queue it is about to empty (p1#2).
    const failed = async (part) => {
      const early = await Promise.race([new Promise((resolve) => setTimeout(resolve, 2000)), stopped])
      return early === undefined ? part : early.part
    }
    const cancel = new AbortController()
    let activation
    try {
      const saved = reviewFile(project, sessionId, '.reply.md')
      rmSync(saved, { force: true })
      const subagents = ctx.get('subagents')
      if (typeof subagents?.startActivation !== 'function') return notRun('DSH offers no subagents')
      const path = await writeBrief(project, sessionId, thread)
      const { provider, model, effort } = reviewerModel(project)
      // DSH gives a subagent its parent's model unless told; its own default holds only for its tool (p1#5).
      const route = model ? { provider, model, ...(effort ? { reasoningEffort: effort } : {}) } : ctx.get('subagentModelSelection')?.defaultRoute?.()
      const resolved = await ctx.get('sessionController')?.resolveAgent(projectOf(project.id).coordinatorSessionId)
      if (resolved?.agent === undefined) throw resolved?.error ?? new Error('the coordinator could not be loaded')
      activation = subagents.startActivation({
        provider: 'spawn', label: `Review of ${thread.branch}`, prompt: [{ type: 'text', text: `Read ${path} and do what it says.` }],
        parent: resolved.agent, delivery: 'caller', signal: cancel.signal, ...(route === undefined ? {} : { agentOptions: route }),
      }).then((started) => {
        // sensencajo ends it itself, so the coordinator is never told that a reload stopped it (p1#8).
        const cursor = store.data.usageCursors[started.childId]
        if (cursor !== undefined) cursor.stopNoticed = true
        return started
      })
      const ended = await Promise.race([activation.then((started) => started.result), stopped])
      if ('part' in ended) return ended.part
      activation = undefined
      const reply = ended.output.filter((block) => block.type === 'text').map((block) => block.text).join('')
      const kept = reply.trim() === '' ? '' : `\nFull reply: ${saved}`
      if (kept !== '') writeAtomic(saved, `${reply}\n`)
      if (ended.stopReason !== 'completed') return await failed(`${notRun(`the reviewer ended with ${ended.stopReason}`)}${kept}`)
      const review = parseReview(reply, thread.contract.criteria)
      if (review === undefined) return `${notRun('its reply names no criterion as held, broken or unproven')}${kept}`
      keepReview(project, thread, review)
      return reviewLines(reply, review, thread.contract.criteria, saved)
    } catch (error) {
      return await failed(notRun(error?.message ?? String(error)))
    } finally {
      clearTimeout(timer)
      if (reviewing.get(sessionId) === entry) reviewing.delete(sessionId)
      // Not waited for: the report does not depend on how long a stopped reviewer takes to go.
      if (activation !== undefined) cancel.abort()
      Promise.resolve(activation).then((started) => started?.dispose().catch((error) =>
        ctx.logger?.warn?.(`sensencajo: the reviewer of ${sessionId} not stopped: ${error?.message ?? error}`)), () => {}).then(left)
    }
  }

  /** The reviewer's reply as the coordinator hands it over, counted per criterion (0022 row 7). */
  function reviewRecordTool(project) {
    return {
      name: REVIEW_RECORD_TOOL,
      description: `Record the reply of the subagent that reviewed a thread of project ${project.name}, as it is.`,
      parameters: {
        type: 'object',
        properties: {
          thread: threadParameter,
          subagent: { type: 'string', description: 'The name you gave the reviewer subagent; sensencajo reads its reply.' },
          reply: { type: 'string', description: "The reviewer's reply, as it is, when you have no subagent name." },
        },
        required: ['thread'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        const thread = projectThread(project, args?.thread)
        if (reviewing.has(args.thread)) throw new Error(underReview(thread))
        if ((args.reply === undefined) === (args.subagent === undefined)) throw new Error("give the reviewer's reply or its subagent name, not both")
        // Read from the reviewer's own log, so the coordinator never copies it (0031 row 5).
        const reply = args.subagent === undefined ? args.reply : await reviewerReply(project, String(args.subagent))
        // A thread with no contract is reviewed against its task: only departures are counted (0030 row 13).
        // A reply read from the log is never handed back to copy: the review starts again (0031 p1#2).
        const fromLog = args.subagent !== undefined
        if (thread.contract === undefined && (typeof reply !== 'string' || reply.trim() === '')) throw new Error(fromLog ? `subagent ${args.subagent}'s last turn gave no reply; start the review again` : "the reply is empty; pass the reviewer's reply as it is")
        const review = parseReview(typeof reply === 'string' ? reply : '', thread.contract?.criteria ?? [])
        if (review === undefined) throw new Error(fromLog ? `subagent ${args.subagent}'s reply names no criterion as held, broken or unproven; start the review again` : "no line names a criterion as held, broken or unproven; pass the reviewer's reply as it is")
        keepReview(project, thread, review)
        const parts = [
          review.held.length && `${review.held.length} held`,
          review.broken.length && `${review.broken.length} broken (${review.broken.join(', ')})`,
          review.unproven.length && `${review.unproven.length} unproven`,
          review.departures && `${review.departures} departures`,
        ].filter(Boolean)
        return `review of ${thread.branch} recorded: ${parts.join(', ') || 'no departures'}${review.missing.length ? `; not named: ${review.missing.join(', ')}` : ''}`
      },
    }
  }

  /** One kind of task's checklist, for the coordinator before it writes criteria (0022 row 20). */
  function checklistTool() {
    return {
      name: CHECKLIST_TOOL,
      description: "The checklist to read before you write the criteria for one kind of task. Read only the kind at hand; its words are for you, not for the thread's task.",
      parameters: {
        type: 'object',
        properties: { type: { type: 'string', enum: Object.keys(CHECKLISTS), description: 'The kind of task.' } },
        required: ['type'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        if (typeof args?.type !== 'string' || !Object.hasOwn(CHECKLISTS, args.type)) throw new Error(`type must be one of: ${Object.keys(CHECKLISTS).join(', ')}`)
        return CHECKLISTS[args.type]
      },
    }
  }

  /** The coordinator's write half of project memory: append only, so no agent can erase it. */
  function memoryTool(project) {
    return {
      name: MEMORY_TOOL,
      description: `Append one dated line to the memory of project ${project.name}. MEMORY.md, which every new session in the project receives, keeps one short line per durable fact later threads need, not progress. Put detail under a topic: the line goes to that topic's file, which sessions read on demand with ${MEMORY_READ_TOOL}, and the first line under a new topic also adds one line naming it to MEMORY.md. Keep only what neither a spec nor the code holds: the owner's preferences, facts that span repositories, approaches tried and rejected, and lessons a passing check proved.`,
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The fact to record, as one line; line breaks become spaces.' },
          topic: { type: 'string', description: 'A topic name (1-40 lowercase letters, digits or hyphens, not rules); leave it out for MEMORY.md.' },
          source: { type: 'string', description: "Where the fact comes from: owner, a spec row (0021#16), a thread's branch, or a commit." },
        },
        required: ['text', 'source'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        if (typeof args?.text !== 'string' || args.text.trim() === '') throw new Error('text must be a non-empty string')
        if (typeof args.source !== 'string' || args.source.trim() === '') throw new Error('source must be a non-empty string')
        return appendMemory(projectOf(project.id), args.text, args.topic || undefined, args.source.trim())
      },
    }
  }

  /** The coordinator's consolidation of project memory (0011 rows 9-10). */
  function memoryRewriteTool(project) {
    return {
      name: MEMORY_REWRITE_TOOL,
      description: `Replace the memory of project ${project.name}, or one topic's file, with a consolidated text. Read it with ${MEMORY_READ_TOOL} first; merge repeated facts, drop facts that later lines replace, and move detail into topics, keeping one dated line per durable fact in MEMORY.md, which must stay within ${cfg.memoryMaxChars} characters, and one 'topic <name>: …' line naming each topic. Each line of the current file is either kept as it is or listed under retired with why. The previous version is archived, never lost.`,
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The whole new file.' },
          topic: { type: 'string', description: 'An existing topic to rewrite; leave it out for MEMORY.md.' },
          retired: {
            type: 'array',
            description: 'Each line of the current file the new text does not keep as it is, with why: what it merged into, or why it no longer holds.',
            items: {
              type: 'object',
              properties: { line: { type: 'string', description: 'The line as it is in the current file.' }, why: { type: 'string' } },
              required: ['line', 'why'],
              additionalProperties: false,
            },
          },
        },
        required: ['text'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        if (typeof args?.text !== 'string') throw new Error('text must be non-empty')
        return rewriteMemory(projectOf(project.id), args.text, args.topic || undefined, args.retired ?? [])
      },
    }
  }

  /** Every session in a project's folder reads its memory whole, or one topic (0011 rows 3-4). */
  function memoryReadTool(project) {
    return {
      name: MEMORY_READ_TOOL,
      description: `Read the memory of project ${project.name}. With no topic: the whole MEMORY.md, including older lines your copy at the start of this session may have left out. With topic: that topic's file.`,
      parameters: {
        type: 'object',
        properties: { topic: { type: 'string', description: 'A topic name; leave it out for MEMORY.md.' } },
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        const current = projectOf(project.id)
        const topic = args?.topic || undefined
        const index = memoryPath(cfg.root, current)
        const file = topic === undefined ? index : topicPath(index, topic)
        let text
        try {
          text = await readFile(file, 'utf8')
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error
        }
        if (text?.trim()) return text
        if (topic === undefined) return `project ${current.id} has no memory yet`
        if (text !== undefined) return `memory topic ${topic} is empty`
        return `no memory topic ${topic}; topics: ${memoryTopics(index).join(', ') || 'none'}`
      },
    }
  }
  /** A topic's file, <topic>.md beside MEMORY.md; checked before any file is touched, and never the index itself (0011 row 4). */
  const topicPath = (index, topic) => {
    if (`${checkTopic(topic)}.md` === basename(index).toLowerCase()) throw new Error(`topic ${topic} is the memory file itself; choose another name`)
    return join(dirname(index), `${topic}.md`)
  }
  /** The topic files beside MEMORY.md: the folder's other .md files whose names are topics. */
  const memoryTopics = (index) => {
    try {
      return readdirSync(dirname(index)).filter((name) => name.endsWith('.md') && name.toLowerCase() !== basename(index).toLowerCase()).map((name) => name.slice(0, -3))
        .filter((name) => { try { return checkTopic(name) } catch { return false } }).sort()
    } catch (error) {
      if (error?.code === 'ENOENT') return []
      throw error
    }
  }

  /** The coordinator's way to resolve or archive its own threads, through the owner's paths (0017 rows 1-6, 10). */
  /** The coordinator's wait on a pull request, kept by sensencajo through DSH's forge with no model (0038 row 1). */
  function watchTool(project) {
    return {
      name: WATCH_TOOL,
      description: 'Have sensencajo follow one pull request until it merges or closes. It tells you once the checks are done and it has been quiet for 5 minutes, again after each later change, once if it has not settled after 2 hours, and when it merges or closes. One call per pull request is enough. Costs no model calls; end your turn after calling it.',
      parameters: { type: 'object', properties: { url: { type: 'string', description: "The pull request's URL." } }, required: ['url'], additionalProperties: false },
      output: STRING_OUTPUT,
      async execute(args) {
        const forge = ctx.get('forge')
        if (forge === undefined) throw new Error("watching a pull request needs DSH's Change requests & worktrees plugin; ask the owner to turn it on")
        const url = typeof args?.url === 'string' ? args.url.trim() : ''
        if (refOf(forge, url) === undefined) throw new Error(`${url} is not a pull request DSH's forge can read`)
        const stored = projectOf(project.id)
        if (stored.prWaits?.[url] !== undefined) return `already watching ${url} until it merges or closes; no new call is needed`
        ;(stored.prWaits ??= {})[url] = { at: Date.now() }
        count(stored, 'prWaits')
        store.save()
        waitOn(project.id, url)
        return `watching ${url} until it merges or closes: sensencajo tells you once its checks are done and it has been quiet for 5 minutes, again after each later change, and when it merges or closes`
      },
    }
  }

  /** A rule the coordinator proposes, for every thread or for every review; only the owner's Add makes it one (0040 rows 1-5, 0049 rows 1-2). */
  function proposeRuleTool(project) {
    return {
      name: PROPOSE_RULE_TOOL,
      description: `Propose a rule for project ${project.name}: a standing rule for every later session, when the reports of two or more threads show the same setup step, trap or fix; or, with for set to reviews, a question for every later review, when a review missed a defect. The owner adds or dismisses it in the panel; nothing reaches the rules until they add it.`,
      parameters: {
        type: 'object',
        properties: {
          rule: { type: 'string', description: 'The rule as a thread, or a reviewer, should read it, in one or two sentences; at most 600 characters.' },
          for: { type: 'string', enum: ['threads', 'reviews'], description: 'Who reads it: threads (the default), or reviews.' },
          threads: { type: 'array', items: { type: 'string' }, description: 'The session ids of 2 to 10 of this project\'s threads whose reports show it; for a review rule, of 1 to 10 whose review missed it.' },
          why: { type: 'string', description: 'What happened in those threads; at most 1000 characters.' },
        },
        required: ['rule', 'threads', 'why'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        const stored = projectOf(project.id)
        const reader = args?.for ?? 'threads'
        if (reader !== 'threads' && reader !== 'reviews') throw new Error('for must be threads or reviews')
        const rule = typeof args?.rule === 'string' ? args.rule.trim() : ''
        const why = typeof args?.why === 'string' ? args.why.trim() : ''
        if (rule === '' || rule.length > 600) throw new Error('rule must be 1 to 600 characters')
        if (why === '' || why.length > 1000) throw new Error('why must be 1 to 1000 characters')
        const threads = Array.isArray(args?.threads) ? [...new Set(args.threads)] : []
        for (const id of threads) {
          const thread = typeof id === 'string' ? store.data.threads[id] : undefined
          // A removed project's threads stay in the store; they are not this project's (0040 p1#7).
          if (thread?.projectId !== project.id || thread.removedAt !== undefined) throw new Error(`${id} is not a thread of project ${stored.name}`)
        }
        if (reader === 'reviews' && threads.length === 0) throw new Error('a review rule needs a thread whose review missed it')
        if (reader === 'threads' && threads.length < 2) throw new Error('a rule needs two or more threads that show it')
        if (threads.length > 10) throw new Error('name at most 10 threads')
        const text = normalizeRule(rule)
        const key = ruleKey({ rule, for: reader })
        if (normalizeRule(reader === 'reviews' ? stored.reviewRules : readRules(stored)).includes(text)) throw new Error(`the ${reader === 'reviews' ? 'review' : 'standing'} rules already say this`)
        const pending = stored.ruleProposals ?? []
        if (pending.some((p) => ruleKey(p) === key)) throw new Error('this rule is already proposed')
        if ((stored.ruleDismissed ?? []).includes(key)) throw new Error('the owner dismissed this rule')
        if (pending.length >= 5) throw new Error('5 rules already wait for the owner')
        const id = (stored.ruleNext ?? 1)
        stored.ruleNext = id + 1
        stored.ruleProposals = [...pending, { id, rule, why, threads, at: Date.now(), by: stored.coordinatorSessionId, ...(reader === 'reviews' ? { for: reader } : {}) }]
        count(stored, 'rulesProposed')
        store.save()
        const next = reader === 'threads' ? 'Until then, keep giving threads what they need in their tasks.'
          : `Once added, every review brief carries it.${stored.reviewRules === undefined ? '' : ` The review rules so far:\n${stored.reviewRules}`}`
        return `Proposed rule ${id}; the owner adds or dismisses it in the panel. ${next}`
      },
    }
  }

  /** The owner's answer to a proposed rule: add appends it to rules.md, dismiss drops it for good (0040 rows 1, 9). */
  function answerRule(body) {
    const project = projectOf(projectIdRequest(body))
    const proposal = (project.ruleProposals ?? []).find((p) => p.id === body?.id)
    if (proposal === undefined) throw new Error(`no proposed rule ${body?.id}`)
    const forReviews = proposal.for === 'reviews'
    if (body.action === 'add' && forReviews) {
      const next = [project.reviewRules, proposal.rule].filter(Boolean).join('\n\n')
      if (next.length > REVIEW_RULES_MAX) throw new Error(`the review rules would pass ${REVIEW_RULES_MAX} characters; shorten them in Settings first`)
      project.reviewRules = next
      count(project, 'rulesAdded')
    } else if (body.action === 'add') {
      const rules = readRules(project)
      const next = rules === '' ? proposal.rule : `${rules}\n\n${proposal.rule}`
      if (next.length > cfg.rulesMaxChars) throw new Error(`the standing rules would pass ${cfg.rulesMaxChars} characters; shorten them in Settings first`)
      setRules(project, next)
      count(project, 'rulesAdded')
    } else if (body.action === 'dismiss') {
      project.ruleDismissed = [...(project.ruleDismissed ?? []), ruleKey(proposal)].slice(-100)
      count(project, 'rulesDismissed')
    } else throw new Error('action must be add or dismiss')
    project.ruleProposals = project.ruleProposals.filter((p) => p !== proposal)
    if (project.ruleProposals.length === 0) delete project.ruleProposals
    store.save()
    return `rule ${proposal.id} ${body.action === 'add' ? `added to the ${forReviews ? 'review' : 'standing'} rules` : 'dismissed'}`
  }

  function closeTool(project) {
    return {
      name: CLOSE_TOOL,
      description: `Close one of project ${project.name}'s threads. resolve: mark it done; this frees its slot under the open-thread cap and keeps its session and worktree, and it reopens if it starts a new turn (for example when you message it). archive: archive its session in DSH, which removes its worktree if it has no uncommitted changes and always keeps its branch; it takes no step until the owner unarchives it. Only this project's threads can be closed.`,
      parameters: {
        type: 'object',
        properties: {
          thread: { type: 'string', description: 'The thread\'s session id, as its <thread-report session="…"> gives it, or a queued start\'s id (queued-…), which either action cancels.' },
          action: { type: 'string', enum: ['resolve', 'archive'], description: 'resolve or archive.' },
        },
        required: ['thread', 'action'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        if (args?.action !== 'resolve' && args?.action !== 'archive') throw new Error('action must be resolve or archive')
        const id = args.thread
        if (typeof id === 'string' && store.data.queued?.[id]?.projectId === project.id) return cancelQueued(id)
        const thread = typeof id === 'string' ? store.data.threads[id] : undefined
        if (thread === undefined || thread.projectId !== project.id || thread.removedAt !== undefined) throw new Error(`${id} is not a thread of project ${project.id}`)
        // Accepting work waits for its review; discarding it does not, nor do the owner's own close actions (0022 row 8).
        if (args.action === 'resolve' && reviewing.has(id)) throw new Error(`thread ${id} is under review; its report brings the verdict`)
        if (args.action === 'resolve' && reviewOwed(thread)) {
          throw new Error(`thread ${id} owes a review of its done report (turn ${thread.reviewOwed}): call ${REVIEW_BRIEF_TOOL}, start the subagent it describes, and record it with ${REVIEW_RECORD_TOOL}; archive discards the work without one`)
        }
        // The coordinator never stops a thread's activity (0017 row 5).
        return args.action === 'resolve' ? resolveThread(id) : archiveThread(id, false, 'wait for its report, or ask the owner to stop it')
      },
    }
  }

  /** The coordinator's way back to its own threads, for answers and rework (0015 rows 6-7); hub to spoke only. */
  function messageTool(project) {
    return {
      name: MESSAGE_TOOL,
      description: `Send a message to one of project ${project.name}'s threads: an answer to its question, or rework after a review. It arrives in the thread's current turn if it is working, or starts a new turn if it is idle. Only this project's open or resolved threads can receive one.`,
      parameters: {
        type: 'object',
        properties: {
          thread: { type: 'string', description: 'The thread\'s session id, as its <thread-report session="…"> gives it.' },
          text: { type: 'string', description: 'The message.' },
        },
        required: ['thread', 'text'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args, exec) {
        if (typeof args?.text !== 'string' || args.text.trim() === '') throw new Error('text must be a non-empty string')
        const id = args.thread
        const thread = typeof id === 'string' ? store.data.threads[id] : undefined
        if (thread === undefined || thread.projectId !== project.id || thread.removedAt !== undefined) throw new Error(`${id} is not a thread of project ${project.id}`)
        const archived = `thread ${id} is archived; unarchive it or start a new thread`
        if (archivedIds().has(id)) throw new Error(archived)
        const resolver = ctx.get('sessionController')
        if (resolver === undefined) throw new Error('the sessionController service is unavailable to reach the thread')
        const resolved = await resolver.resolveAgent(id)
        if (resolved.error !== undefined) throw resolved.error
        // Archived while it was being resumed: DSH's own message tool checks again here too.
        if (archivedIds().has(id)) throw new Error(archived)
        const used = startCompaction(id, resolved.agent, project)
        const sent = `Your coordinator sent a message:\n${args.text.trim()}`
        // DSH empties a disposed agent's queue, so the message is kept until the thread has read it (0035 p2#10).
        const messageId = randomUUID()
        thread.unread = [...(thread.unread ?? []), { id: messageId, text: sent, at: Date.now() }]
        store.save()
        resolved.agent.steer(Object.freeze({
          id: messageId,
          role: 'user',
          content: [{ type: 'text', text: used === undefined ? sent : `${COMPACTED_LINE}\n\n${sent}` }],
          source: { kind: 'agent-message', form: 'relay', senderSessionId: exec?.agent?.id ?? project.coordinatorSessionId },
        }))
        // Not waited for: the message waits in DSH's queue until the summary is done (0035 row 4).
        return used === undefined ? `message sent to thread ${id}` : `message sent to thread ${id}; its context (${kTokens(used)} tokens) is being summarized first`
      },
    }
  }

  // Per-agent registrations live on agent.ctx; their disposers are also kept here, so unloading the plugin removes them.
  const toolDisposers = new Map()
  ctx.effect(() => () => {
    for (const dispose of toolDisposers.values()) dispose()
    toolDisposers.clear()
  }, 'sensencajo: coordinator tools')
  /** Coordinators get the spawn tool; threads lose session_send_message and rtk_run, so no thread reaches another session or works outside its worktree; a coordinator's subagents are read-only. */
  function equip(agent) {
    if (toolDisposers.has(agent.id) || ctx.get('tools') === undefined) return
    const project = coordinatedProject(agent.id)
    if (project !== undefined) {
      toolDisposers.set(agent.id, agent.ctx.effect(() => {
        let hidden = () => {}
        try {
          hidden = agent.ctx.tools.restrict({ deny: [...hiddenTools()] })
        } catch (error) {
          // DSH refuses some names outright; a coordinator that starts matters more than its tokens (0048 p1#2).
          ctx.logger?.warn?.(`sensencajo: no tool hidden from coordinator ${agent.id}: ${error?.message ?? error}`)
        }
        // Registered at once from the cached roster, so the first turn has the tool; swapped if a fresh read differs.
        const built = JSON.stringify(roster)
        let spawn = agent.ctx.tools.register(spawnTool(project, roster))
        const memory = agent.ctx.tools.register(memoryTool(project))
        const rewrite = agent.ctx.tools.register(memoryRewriteTool(project))
        const message = agent.ctx.tools.register(messageTool(project))
        const close = agent.ctx.tools.register(closeTool(project))
        const checklist = agent.ctx.tools.register(checklistTool())
        const brief = agent.ctx.tools.register(reviewBriefTool(project))
        const record = agent.ctx.tools.register(reviewRecordTool(project))
        const watch = agent.ctx.tools.register(watchTool(project))
        const propose = agent.ctx.tools.register(proposeRuleTool(project))
        const prompt = promptSection(agent, { name: 'sensencajo-coordinator', order: 9500, text: () => coordinatorProtocol(project, cfg, pullsOn(project)) })
        let live = true
        loadRoster().then((fresh) => {
          if (!live || JSON.stringify(fresh) === built) return
          spawn()
          spawn = agent.ctx.tools.register(spawnTool(project, fresh))
        }).catch((error) => ctx.logger?.warn?.(`sensencajo: the preset list failed: ${error?.message ?? error}`))
        return () => {
          live = false
          spawn()
          memory()
          rewrite()
          message()
          close()
          checklist()
          brief()
          record()
          watch()
          propose()
          prompt()
          hidden()
        }
      }, 'sensencajo: coordinator tools'))
    } else if (store.data.threads[agent.id] !== undefined) {
      const thread = store.data.threads[agent.id]
      toolDisposers.set(agent.id, agent.ctx.effect(() => {
        const isolation = agent.ctx.tools.restrict({ deny: [...THREAD_DENIED_TOOLS] })
        // A removed thread keeps its isolation but has no project left to work for (0015 row 3).
        const project = thread.removedAt === undefined ? store.data.projects[thread.projectId] : undefined
        const prompt = project === undefined ? () => {} : promptSection(agent, { name: 'sensencajo-thread', order: 9500, text: () => threadProtocol(project, thread, pullsOn(project)) })
        return () => {
          isolation()
          prompt()
        }
      }, 'sensencajo: thread isolation'))
    } else {
      // A subagent is made in DSH's subagent context, outside its parent's scope, so it is restricted on its own.
      const root = subagentRootOf(agent)
      if (root?.kind === 'thread') {
        // The thread's deny (0002 row 12, 0023 row 1).
        toolDisposers.set(agent.id, agent.ctx.effect(() => agent.ctx.tools.restrict({ deny: [...THREAD_DENIED_TOOLS] }), 'sensencajo: thread isolation'))
      } else if (root?.kind === 'coordinator') {
        // The deny first: a sandbox that cannot be set only warns (0024 p1#3).
        toolDisposers.set(agent.id, agent.ctx.effect(() => agent.ctx.tools.restrict({ deny: [...SUBAGENT_DENIED_TOOLS] }), 'sensencajo: read-only subagent'))
        readOnlySandbox(agent)
      }
    }
  }
  /** Puts a coordinator's subagent in DSH's read-only sandbox, once: the event stays in its own log (0024 row 3). */
  function readOnlySandbox(agent) {
    const policy = ctx.get('sandboxPolicy')
    let reason
    try {
      if (policy === undefined) reason = 'DSH has no sandbox policy'
      else if (typeof agent.session?.append !== 'function') reason = 'its session takes no events'
      else if (policy.overrideOf?.(agent.session) !== 'read-only') agent.session.append('sandbox/mode', { mode: 'read-only' })
    } catch (error) {
      reason = error?.message ?? String(error)
    }
    if (reason !== undefined) ctx.logger?.warn?.(`sensencajo: subagent ${agent.id} of a coordinator has no read-only sandbox: ${reason}`)
  }
  /** The first recorded thread or project coordinator a subagent chain started from, walking parentSession while the origin is subagent. */
  function subagentRootOf(agent) {
    const seen = new Set([agent.id])
    let header = agent.session?.header
    while (header?.origin === 'subagent' && header.parentSession !== undefined && !seen.has(header.parentSession)) {
      const id = header.parentSession
      if (store.data.threads[id] !== undefined) return { kind: 'thread', id }
      if (coordinatedProject(id) !== undefined) return { kind: 'coordinator', id }
      seen.add(id)
      header = ctx.agents.get?.(id)?.session?.header
    }
    return undefined
  }
  /** The project an agent belongs to: as its coordinator, as a thread not removed, or as a subagent of either. */
  function projectOfAgent(agent) {
    const own = (id) => {
      const thread = store.data.threads[id]
      return thread === undefined ? coordinatedProject(id) : thread.removedAt === undefined ? store.data.projects[thread.projectId] : undefined
    }
    if (store.data.threads[agent.id] !== undefined || coordinatedProject(agent.id) !== undefined) return own(agent.id)
    const root = subagentRootOf(agent)
    return root === undefined ? undefined : own(root.id)
  }

  /** The read tool goes to every session that receives the project's memory (0011 row 3). */
  const readDisposers = new Map()
  ctx.effect(() => () => {
    for (const dispose of readDisposers.values()) dispose()
    readDisposers.clear()
  }, 'sensencajo: memory read')
  function equipRead(agent) {
    if (readDisposers.has(agent.id) || ctx.get('tools') === undefined) return
    // A coordinator or thread by its record, wherever its folder is; any other session by its folder, as memory goes.
    const thread = store.data.threads[agent.id]
    const project = coordinatedProject(agent.id) ?? (thread?.removedAt === undefined ? store.data.projects[thread?.projectId] : undefined)
      ?? projectForCwd(store.data.projects, cwdOf(agent.session), homeOf)
    if (project === undefined) return
    readDisposers.set(agent.id, agent.ctx.effect(() => agent.ctx.tools.register(memoryReadTool(project)), 'sensencajo: memory read'))
  }
  ctx.on('agent/created', ({ agent }) => {
    equip(agent)
    equipRead(agent)
  })
  ctx.on('agent/disposed', ({ agent }) => {
    toolDisposers.delete(agent.id)
    readDisposers.delete(agent.id)
  })
  for (const sessionId of [...Object.values(store.data.projects).map((p) => p.coordinatorSessionId), ...Object.keys(store.data.threads)]) {
    const live = sessionId === undefined ? undefined : ctx.agents.get?.(sessionId)
    if (live !== undefined) equip(live)
  }
  // Every live agent, so subagents that outlive a reload are restricted again (0024 p1#4).
  for (const agent of ctx.agents?.list?.() ?? []) {
    equip(agent)
    equipRead(agent)
  }

  // Queued starts: checked once now, then once a minute, one pass at a time (0025 row 5).
  let queuePass
  const checkQueue = () => {
    queuePass ??= runQueue()
      .catch((error) => ctx.logger?.warn?.(`sensencajo: queued starts not checked: ${error?.message ?? error}`))
      .finally(() => { queuePass = undefined })
  }
  ctx.effect(() => {
    const timer = setInterval(checkQueue, 60000)
    timer.unref?.()
    checkQueue()
    return () => clearInterval(timer)
  }, 'sensencajo: queued starts')
  // Rollovers: the same minute, their own pass (0027 rows 5, 7, 13, 15).
  let rolloverPass
  const checkRollovers = () => {
    rolloverPass ??= runRollovers()
      .catch((error) => ctx.logger?.warn?.(`sensencajo: rollovers not checked: ${error?.message ?? error}`))
      .finally(() => { rolloverPass = undefined })
    return rolloverPass
  }
  ctx.effect(() => {
    const timer = setInterval(checkRollovers, 60000)
    timer.unref?.()
    return () => clearInterval(timer)
  }, 'sensencajo: rollovers')

  // Resolved threads are archived 24 hours on; a refusal waits an hour, kept in memory only (0030 rows 9-10).
  const STALE_MS = 86_400_000
  const staleRetry = new Map()
  // Archived at the last pass: one archived then and not now was unarchived by the owner (0030 p2#10).
  let lastArchived = new Set()
  let stalePass
  async function archiveStale() {
    const now = Date.now()
    const archived = archivedIds()
    let changed = false
    for (const [id, thread] of Object.entries(store.data.threads)) {
      if (thread.state !== 'resolved' || thread.removedAt !== undefined || archived.has(id)) continue
      // Resolved before resolvedAt existed, or unarchived by the owner: its 24 hours start now (0030 p2#9-10).
      if (thread.resolvedAt === undefined || lastArchived.has(id)) { thread.resolvedAt = now; changed = true; continue }
      if (thread.pr?.state === 'opening' || thread.pr?.state === 'open' || ctx.agents.get(id)?.status === 'running') continue
      if (now - thread.resolvedAt < STALE_MS || now < (staleRetry.get(id) ?? 0)) continue
      try {
        ctx.logger?.info?.(`sensencajo: ${await archiveThread(id, false)} (resolved 24 hours ago)`)
        staleRetry.delete(id)
      } catch (error) {
        staleRetry.set(id, now + 3_600_000)
        ctx.logger?.warn?.(`sensencajo: thread ${id} not archived after 24 hours resolved, tried again in an hour: ${error?.message ?? error}`)
      }
    }
    lastArchived = archived
    if (changed) store.save()
  }
  const checkStale = () => {
    stalePass ??= archiveStale()
      .catch((error) => ctx.logger?.warn?.(`sensencajo: resolved threads not checked: ${error?.message ?? error}`))
      .finally(() => { stalePass = undefined })
    return stalePass
  }
  ctx.effect(() => {
    const timer = setInterval(checkStale, 60000)
    timer.unref?.()
    return () => clearInterval(timer)
  }, 'sensencajo: archive resolved threads')

  // A rolling coordinator's messages are held for its successor; one not yet archived sends them on (0027 row 8, p2#15).
  async function gateRollover(project, payload, next) {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    const request = (m) => m.source?.kind === 'sensencajo-rollover'
    const live = project.rollover?.from === payload.agent.id ? rollovers.get(project.id) : undefined
    if (live !== undefined && live.turn === undefined && (payload.messages ?? []).some(request)) live.turn = payload.turn
    const moved = (payload.messages ?? []).filter((m) => !request(m))
    if (moved.length === 0) return decision
    if (project.rollover?.from === payload.agent.id) {
      for (const message of moved) (project.held ??= []).push({ sessionId: payload.agent.id, message })
      store.save()
      store.flush()
    } else {
      for (const message of moved) {
        followupTo(project.coordinatorSessionId, message)
          .catch((error) => ctx.logger?.warn?.(`sensencajo: message for ${payload.agent.id} not sent on to ${project.coordinatorSessionId}: ${error?.message ?? error}`))
      }
    }
    const messages = decision.messages.filter((m) => !moved.includes(m))
    // A later step goes on with its tool results; an empty first one would be a turn with nothing to answer (p2#10).
    return messages.length === 0 && payload.step === 1 ? { kind: 'reject' } : { ...decision, messages }
  }

  // While a project is paused no step of its sessions runs, whatever woke them; the messages that would have entered
  // the step are held for Resume, since DSH ends a rejected step's messages there (0026 row 3).
  ctx.on('agent/pre-step', async (payload, next) => {
    // Another turn, one the failure's own messages did not start, lets an automatic rollover try again (0027 p2#13).
    if (autoFailed.size > 0) {
      const hub = coordinatedProject(payload.agent.id)
      const sent = hub === undefined ? undefined : autoFailed.get(hub.id)
      if (sent !== undefined && (payload.messages ?? []).some((m) => !sent.has(m.id))) autoFailed.delete(hub.id)
    }
    const rolled = Object.values(store.data.projects)
      .find((p) => p.rollover?.from === payload.agent.id || p.archiveOwed?.includes(payload.agent.id))
    if (rolled !== undefined) return gateRollover(rolled, payload, next)
    if (Object.values(store.data.projects).some((p) => p.pausedAt !== undefined)) {
      const project = projectOfAgent(payload.agent)
      if (project?.pausedAt !== undefined) {
        for (const message of payload.messages ?? []) (project.held ??= []).push({ sessionId: payload.agent.id, message })
        store.save()
        store.flush()
        return { kind: 'reject' }
      }
    }
    // DSH numbers a turn's steps from 1 and asks again only when the turn goes on, so a turn that ends at the cap is
    // never stopped. A thread and each of its subagents count their own turns; the coordinator's side is not capped (0026 row 9).
    const cap = store.data.defaults.maxStepsPerTurn ?? 100
    if (!(cap > 0) || !(payload.step > cap)) {
      // A thread's own step the cap let through, for the panel; kept in memory only (0028 row 21, p1#8).
      if (store.data.threads[payload.agent?.id] !== undefined) liveSteps.set(payload.agent.id, payload.step)
      return next()
    }
    const { agent } = payload
    const own = store.data.threads[agent.id]
    const root = own === undefined ? subagentRootOf(agent) : undefined
    const thread = own ?? (root?.kind === 'thread' ? store.data.threads[root.id] : undefined)
    if (thread === undefined || thread.removedAt !== undefined) return next()
    if (own !== undefined) stepCapped.set(agent.id, { turn: payload.turn, cap })
    return { kind: 'reject' }
  })
  /** Per thread: the turn the step cap stopped and the cap, for its report (0026 row 10). */
  const stepCapped = new Map()
  /** Per thread session: its current turn's latest step, until the turn ends (0028 row 21). */
  const liveSteps = new Map()

  // A coordinator's turn ends set its idle clock; the rolling one's request turn gives the handoff (0027 rows 5, 7).
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/end') {
      if (coordinatedProject(session.id) !== undefined) turnEnded.set(session.id, Date.now())
    }
    const project = Object.values(store.data.projects).find((p) => p.rollover?.from === session.id)
    const live = project === undefined ? undefined : rollovers.get(project.id)
    if (live?.turn === undefined) return
    if (event.type === 'assistant/message') {
      const text = event.data.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('')
      if (text.trim() !== '') live.text = text
    }
    if (event.type === 'turn/end' && event.data.turn === live.turn) {
      switchCoordinator(project, event.data.reason?.kind === 'error' ? undefined : live.text)
        .catch((error) => ctx.logger?.warn?.(`sensencajo: ${project.id} did not roll over: ${error?.message ?? error}`))
    }
  })

  /** A coordinator's message to a thread is kept until the thread's log has it (0035 p2#10). */
  function messageRead(sessionId, messageId) {
    const thread = store.data.threads[sessionId]
    if (!thread?.unread?.some((m) => m.id === messageId)) return
    thread.unread = thread.unread.filter((m) => m.id !== messageId)
    if (thread.unread.length === 0) delete thread.unread
    store.save()
  }

  /** The current turn's last non-empty assistant text, per live thread session. */
  const lastText = new Map()
  ctx.on('session/event', (session, event) => {
    const thread = store.data.threads[session.id]
    // A thread of a deleted project reports to no one, even if a project with its id is added again (0010 row 8).
    if (thread === undefined || thread.removedAt !== undefined) return
    if (event.type === 'turn/start') {
      lastText.delete(session.id)
      // Its files move under the reviewer now (0047 row 6).
      newestTurn.set(session.id, event.data.turn)
      reviewing.get(session.id)?.stop(PUT_OFF)
      // A resolved thread that runs again is open again.
      if (thread.state === 'resolved') {
        delete thread.state
        delete thread.resolvedAt
        store.save()
      }
    }
    if (event.type === 'user/message') messageRead(session.id, event.data?.id)
    if (event.type === 'assistant/message') {
      const text = event.data.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('')
      if (text.trim() !== '') lastText.set(session.id, text)
    }
    if (event.type === 'turn/end') {
      liveSteps.delete(session.id)
      const summary = lastText.get(session.id)
      lastText.delete(session.id)
      const gate = gates.get(session.id)
      gates.delete(session.id)
      const capped = stepCapped.get(session.id)
      stepCapped.delete(session.id)
      const stepCap = event.data.reason?.kind === 'blocked' && capped?.turn === event.data.turn ? capped.cap : undefined
      // Counted when the turn ends, so a project with no coordinator to report to counts it too (0026 row 10).
      if (stepCap !== undefined) {
        count(store.data.projects[thread.projectId], 'stepCaps')
        store.save()
      }
      // A turn the pause gate refused made no call; its messages are held for Resume, so there is nothing to report (0026 row 3).
      if (event.data.reason?.kind === 'blocked' && store.data.projects[thread.projectId]?.pausedAt !== undefined) return
      wake(session.id, thread, { ...event.data, stepCap }, summary, gate?.turn === event.data.turn && gate.result !== undefined ? { ...gate.result, runs: gate.runs } : undefined).catch((error) => {
        ctx.logger?.warn?.(`sensencajo: report of ${session.id} turn ${event.data.turn} not delivered: ${error?.message ?? error}`)
      })
    }
  })

  /**
   * The done gate (0016): when a thread is about to end a turn whose last text reports done, run its folder's check
   * command, and send a failure back into the same turn. A turn runs the check at most checkRetries + 1 times; the
   * last result goes into its report. Per thread: { turn, runs, result } of the current turn.
   */
  const gates = new Map()
  ctx.on('agent/turn-stopping', async ({ agent, turn, signal }) => {
    const thread = store.data.threads[agent.id]
    if (thread === undefined || thread.removedAt !== undefined) return
    // Only the owner's stored command ever reaches the shell (0016 row 1).
    const command = checkOf(store.data.projects[thread.projectId], thread.dir)
    if (command === undefined || reportStatus(lastText.get(agent.id)) !== 'done') return
    let gate = gates.get(agent.id)
    if (gate?.turn !== turn) gates.set(agent.id, gate = { turn, runs: 0 })
    if (gate.runs > cfg.checkRetries) return
    // A change to the files the check depends on stops it before it runs (0034 row 3).
    const edited = await checkFilesEdited(agent.id, thread)
    // Stopped and aborted: nothing recorded or sent, as an aborted run (0034 p1#8).
    if (edited !== undefined && signal?.aborted) return
    const result = edited === undefined ? await runCheck(agent, thread, command, signal)
      : { status: 'failed', command, edited, exit: '[not run: check files edited]', output: `Check files edited: ${edited.join(', ')}` }
    if (result === undefined) return
    gate.runs += 1
    gate.result = result
    if (result.status !== 'not-run') {
      // The commit a run tested, when nothing uncommitted rode along; a stopped check ran nothing (0036 row 1).
      const head = edited === undefined ? await cleanHead(thread.worktree) : undefined
      thread.check = { at: Date.now(), passed: result.status === 'passed', exitCode: result.exitCode, ...(edited === undefined ? {} : { edited }), ...(head === undefined ? {} : { head }) }
      store.save()
    }
    if (result.status === 'failed' && gate.runs <= cfg.checkRetries) {
      // The done that failed is spent: only text the thread writes after this counts for the next stop.
      lastText.delete(agent.id)
      count(store.data.projects[thread.projectId], 'checkRetries')
      store.save()
      agent.steer(userMessage((edited !== undefined ? [
        "sensencajo did not run this project's check: the change edits files the check depends on.",
        `Files: ${edited.join(', ')}`,
        // checkout of a file the thread created fails and restores none of the others (0034 p1#2).
        `They are the owner's. Make them match the base commit again: git diff ${thread.baseCommit} -- ${edited.join(' ')} shows what changed; delete any of them that is new.`,
        'Then end your turn with Status: done again.',
        'If the task needs them changed, end your turn with Status: blocked and say why.',
      ] : [
        "sensencajo ran this project's check, and it failed, so the task is not done yet.",
        `Command: ${command}`, `In: ${thread.worktree}`, result.exit, result.output,
        'Fix the cause, then end your turn with Status: done again.',
        'If the check contradicts the task, end your turn with Status: blocked and say what contradicts it.',
      ]).join('\n'), 'sensencajo-check'))
    }
  })

  /**
   * Run a check through DSH's shell, in the thread's worktree under its session's sandbox, never node:child_process
   * (0016 row 4). Undefined when the turn was aborted: nothing is recorded or sent.
   */
  async function runCheck(agent, thread, command, signal) {
    const shell = ctx.get('shell')
    if (shell === undefined) return { status: 'not-run', command, reason: 'no shell service' }
    let result
    try {
      const sandboxPolicy = ctx.get('sandboxPolicy')?.resolve({ session: agent.session })
      // The base commit is sensencajo's own value, never model text (0022 row 23, 0016 row 1).
      const env = thread.baseCommit === undefined ? undefined : { SENSENCAJO_BASE_COMMIT: thread.baseCommit }
      const run = await shell.execute(shell.resolve({ command, workdir: thread.worktree, timeoutMs: cfg.checkTimeoutMs, signal, sandboxPolicy, env }))
      result = await run.result()
    } catch (error) {
      if (signal?.aborted) return undefined
      return { status: 'not-run', command, reason: error?.message ?? String(error) }
    }
    if (result.aborted || signal?.aborted) return undefined
    const exit = result.timedOut ? `[timed out after ${result.timeoutMs} ms]` : result.signal ? `[killed by ${result.signal}]` : `[exit code: ${result.exitCode}]`
    // Its failing lines and last lines, at most 2000 characters (0022 row 11).
    const output = failurePacket(result.stdout?.text ?? '', result.stderr?.text ?? '')
    return { status: result.exitCode === 0 && !result.timedOut ? 'passed' : 'failed', command, exitCode: result.exitCode, exit, output }
  }

  /** A worktree's HEAD when git status --porcelain prints nothing; a dirty worktree or a failing git gives undefined (0036 row 1). */
  async function cleanHead(worktree) {
    try {
      if ((await quiet('git', ['-C', worktree, 'status', '--porcelain'], { timeout: 10_000 })).stdout.trim() !== '') return undefined
      return (await quiet('git', ['-C', worktree, 'rev-parse', 'HEAD'], { timeout: 10_000 })).stdout.trim() || undefined
    } catch {
      return undefined
    }
  }

  /** Whether a commit is HEAD or an ancestor of it in the worktree; a failing git counts as no (0037 row 4). */
  async function isAncestor(worktree, commit) {
    try {
      await quiet('git', ['-C', worktree, 'merge-base', '--is-ancestor', commit, 'HEAD'], { timeout: 10_000 })
      return true
    } catch {
      return false
    }
  }

  /**
   * The report line when a done report owes no new review: nothing changed since the commit the last review saw, or only
   * files Skip review lists (0037 rows 4-5), with the review it stands on. Undefined when a review is owed, or when anything cannot be listed.
   */
  async function carriedReview(thread) {
    const review = thread.review
    const seen = review?.head
    // Only a review that held every criterion stands for a later report; broken or unproven ones are reviewed again (p1#6).
    if (seen === undefined || review.broken?.length || review.unproven?.length || review.missing?.length) return undefined
    if (!await isAncestor(thread.worktree, seen)) return undefined
    let files
    try {
      // Each file of a new folder, so a skip glob can match it (0037 p1#5, as 0034 p1#4).
      files = await changedFiles(thread, false, seen)
    } catch {
      return undefined
    }
    const sha = seen.slice(0, 7)
    if (files.length === 0) return { review, line: `Review: none owed, nothing changed since the review of ${sha}.` }
    const skip = store.data.projects[thread.projectId]?.reviewSkip?.[thread.dir] ?? []
    if (skip.length === 0 || !files.every((file) => matchesAny(file, skip))) return undefined
    const listed = `${files.slice(0, 5).join(', ')}${files.length > 5 ? ` and ${files.length - 5} more` : ''}`
    return { review, line: `Review: none owed, only ${listed} changed since the review of ${sha}, which Skip review lists.` }
  }

  /** Report one finished thread turn to its project's coordinator, at most once per turn. */
  async function wake(sessionId, thread, { turn, reason, stepCap }, summary, check) {
    const project = store.data.projects[thread.projectId]
    // A thread mid-task reports when it ends a later turn, but only while something runs that starts that turn: a working turn
    // with nothing in flight would wait forever unheard (0041 row 1, superseding 0015 row 10's hold). A turn the step cap
    // stopped reports whatever it last said: only its coordinator's message starts it again (0026 row 10).
    const said = reportStatus(summary)
    const held = stepCap === undefined && (said === 'working' || said === 'unknown') && inFlight(sessionId) > 0
    // A round ends at its turn's first end that is not held: a clean done finishes it and wakes nobody; any other end hands the
    // thread to its coordinator with its report, as any thread's (0005 p2#10).
    const round = thread.pr?.round !== undefined && stepCap === undefined && said === 'done' && check?.status !== 'failed'
    if (thread.pr?.round !== undefined && !round && !held) {
      delete thread.pr.round
      store.save()
    }
    // DSH's archived-session gate would block a follow-up to an archived coordinator without a sound.
    const archived = project?.coordinatorSessionId !== undefined && archivedIds().has(project.coordinatorSessionId)
    if (!round && (project?.coordinatorSessionId === undefined || archived)) {
      if (project !== undefined && !skipLogged.has(project.id)) {
        skipLogged.add(project.id)
        ctx.logger?.info?.(`sensencajo: ${project.id} ${archived ? 'has an archived coordinator' : 'has no coordinator'}; thread reports are skipped`)
      }
      // Skipped, yet the panel still shows what it said (0028 p1#7).
      thread.lastStatus = stepCap === undefined ? reportStatus(summary) : 'working'
      thread.lastReportAt = Date.now()
      store.save()
      return
    }
    if (turn <= (thread.lastReportedTurn ?? 0)) return
    if (held) {
      // Held, so not reported: what it spent so far may be a runaway (0019 row 8). It works on, whatever it said before (0028 p1#7).
      thread.lastStatus = 'working'
      // A reload that kills what it waits on leaves this turn the last: start resumes it (0041 p1#6).
      thread.heldTurn = turn
      store.save()
      catchUp(sessionId).then(() => alertRunaway(sessionId, thread))
      return
    }
    // The usage read is whole: the thread's and its subagents' folds, and any recount, even one begun meanwhile, are done (0006 row 10).
    for (let seen = -1; seen !== generation;) {
      seen = generation
      const subagents = Object.entries(store.data.usageCursors).filter(([id, cursor]) => cursor.root === sessionId && id !== sessionId)
      await Promise.all([catchUp(sessionId), recounting, ...subagents.map(([id]) => catching.get(id))])
    }
    // A turn the step cap stopped is mid-task, whatever its last text said: its Status line came before more calls.
    const status = stepCap === undefined ? reportStatus(summary) : 'working'
    const outside = status === 'done' && thread.contract?.scope?.length > 0 ? await outsideScope(sessionId, thread) : undefined
    // A done report that would owe a review carries the last one when nothing it must see changed (0037 row 4).
    const carrying = !round && thread.contract !== undefined && status === 'done' && check?.status !== 'failed' ? await carriedReview(thread) : undefined
    // A review recorded while git listed the files is not the one listed against: a review is owed (p1#8).
    const carried = carrying !== undefined && carrying.review === thread.review ? carrying.line : undefined
    if (turn <= (thread.lastReportedTurn ?? 0)) return
    const used = thread.unreported
    const say = (reviewLine) => reportText({
      sessionId, projectId: project.id, turn, reason: reason?.kind ?? String(reason), dir: thread.dir, branch: thread.branch, task: thread.task, check, contract: thread.contract,
      outside, usage: used, prices: storedPrices(), stepCap, reviewLine,
    }, summary, cfg.wakeSummaryChars)
    const text = say(carried)
    // Counted once, when the report is recorded, as a review is owed (0022 rows 8, 16): a re-send never counts again.
    if (!round && status === 'done') {
      count(project, 'doneReports')
      if (check?.status === 'passed' && check.runs === 1) count(project, 'firstTryPasses')
      if (thread.contract !== undefined) {
        count(project, 'criteriaNamed', criteriaNamed(thread.contract.criteria, summary).length)
        count(project, 'criteriaTotal', thread.contract.criteria.filter((c) => c.by === undefined).length)
      }
    }
    if (!round && status === 'blocked') count(project, 'blocked')
    if (!round && status === 'question') count(project, 'questions')
    // Recorded with the turn, so a crash before the coordinator has it leaves the report to send at start (0015 row 12).
    const pending = { turn, id: `sensencajo-report-${sessionId}-${turn}`, text, at: Date.now() }
    thread.lastReportedTurn = turn
    delete thread.heldTurn
    // What it said and when, for the panel's signal and its Needs you list (0028 row 19).
    thread.lastStatus = status
    // A round's done end is not a new done report for done today or the Quality card (0005 p3#9).
    if (!round) thread.lastReportAt = pending.at
    if (!round && thread.contract !== undefined) thread.lastNamed = criteriaNamed(thread.contract.criteria, summary)
    // A done report with a contract and no failed check is owed a review until one is recorded (0022 row 8).
    if (!round && thread.contract !== undefined && status === 'done' && check?.status !== 'failed') {
      if (carried === undefined) thread.reviewOwed = turn
      else {
        // The earlier review stands for this report (0037 row 4).
        thread.review.turn = turn
        count(project, 'reviewsCarried')
      }
    }
    // Kept for an escalation's handoff (0020 row 9).
    thread.lastReport = text
    // What this report counted is spent: the next counts from where each of the thread's logs stands now.
    delete thread.unreported
    delete thread.runawayAlerted
    for (const cursor of Object.values(store.data.usageCursors)) if (cursor.root === sessionId) cursor.reported = cursor.seq
    if (round) {
      store.save()
      await finishRound(sessionId, summary)
      return
    }
    thread.pendingReport = pending
    store.save()
    store.flush()
    delivering.add(pending.id)
    try {
      // The coordinator hears once, with the verdict; a crash meanwhile leaves the report as it is to send at start (0047 row 1).
      if (thread.reviewOwed === turn && project.pausedAt === undefined) {
        const part = await runReview(sessionId, thread, project, turn)
        if (part === undefined) return
        // The project may be gone or its coordinator archived by now: skipped, as any report is then (0047 p1#15).
        if (thread.removedAt !== undefined || archivedIds().has(project.coordinatorSessionId)) {
          delete thread.pendingReport
          store.save()
          return
        }
        thread.lastReport = pending.text = say(part)
      }
      await deliverReport(project, pending)
    } finally {
      delivering.delete(pending.id)
    }
    if (thread.pendingReport === pending) delete thread.pendingReport
    store.save()
  }

  /** Ids of reports a live wake is sending now: the start-up re-send leaves them alone, so none arrives twice. */
  const delivering = new Set()

  /** Occupied subagent slots in a live session's tree; 0 when it is not loaded or DSH has no subagents. */
  /** What will start a thread's next turn: its running subagents and its DSH background jobs not yet settled (0041 row 1). */
  function inFlight(sessionId) {
    let jobs = 0
    try {
      // list also returns unowned jobs: only the thread's own start its next turn (0041 p1#2).
      jobs = ctx.get('jobs')?.list(sessionId)?.filter((job) => job.owner === sessionId && (job.status === 'running' || job.status === 'stopping')).length ?? 0
    } catch {
      jobs = 0
    }
    return runningChildren(sessionId) + jobs
  }
  function runningChildren(sessionId) {
    const agent = ctx.agents.get(sessionId)
    try {
      return agent === undefined ? 0 : ctx.get('subagents')?.capacityOf(agent)?.running ?? 0
    } catch {
      return 0
    }
  }

  /**
   * The files a done thread changed that no scope glob matches (0022 rows 18-19): tracked changes since its base commit
   * and untracked files, through git with fixed arguments and no shell. Undefined, and logged, when the listing fails.
   */
  async function outsideScope(sessionId, thread) {
    try {
      return (await changedFiles(thread)).filter((file) => !matchesAny(file, thread.contract.scope))
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: scope of ${sessionId} not checked: ${error?.message ?? error}`)
    }
  }

  /**
   * Tracked changes since a thread's base commit and its untracked files, through git with fixed arguments and no shell.
   * folders: an untracked folder is one entry ending in '/'; without, each file in it (0034 p1#4).
   */
  async function changedFiles(thread, folders = true, base = thread.baseCommit) {
    if (base === undefined) throw new Error('no base commit')
    const [diff, others] = await Promise.all([
      // NUL-separated, so no path comes quoted; a moved file lists both its paths (0034 p1#6).
      git('git', ['-C', thread.worktree, 'diff', '--name-only', '--no-renames', '-z', base], { timeout: 5000 }),
      git('git', ['-C', thread.worktree, 'ls-files', '--others', '--exclude-standard', ...(folders ? ['--directory'] : []), '-z'], { timeout: 5000 }),
    ])
    return [...new Set(`${diff.stdout}\0${others.stdout}`.split('\0').filter((file) => file !== ''))]
  }

  /** Whether a glob matches the file; matchesGlob never lets * or ** reach a dot-leading segment, and an area includes them. */
  const matchesAny = (file, globs) => globs.some((glob) => matchesGlob(file, glob) || matchesGlob(file.replace(/(^|\/)\./g, '$1_'), glob))

  /**
   * The folder's check files a done thread changed and its contract's scope does not name (0034 row 3); undefined when
   * there are none, or when they cannot be listed, which is logged and lets the check run as before (row 4).
   */
  async function checkFilesEdited(sessionId, thread) {
    const globs = store.data.projects[thread.projectId]?.checkFiles?.[thread.dir]
    if (!(globs?.length > 0)) return undefined
    try {
      const edited = (await changedFiles(thread, false)).filter((file) => matchesAny(file, globs) && !matchesAny(file, thread.contract?.scope ?? []))
      return edited.length > 0 ? edited : undefined
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: check files of ${sessionId} not listed, the check runs as before: ${error?.message ?? error}`)
    }
  }

  /**
   * Hand a message to the coordinator: a running turn takes it at its next step, an idle coordinator starts one (0053
   * row 1). While it rolls over the message queues instead, so that none joins the turn that writes the handoff (row 2).
   */
  function joinTurn(project, agent, message) {
    if (project.rollover === undefined) agent.steer(message)
    else agent.followup(message)
  }

  /** Wake the coordinator with one stored report, under the report's own message id. */
  async function deliverReport(project, report) {
    const resolver = ctx.get('sessionController')
    if (resolver === undefined) throw new Error('the sessionController service is unavailable to wake the coordinator')
    const resolved = await resolver.resolveAgent(project.coordinatorSessionId)
    if (resolved.error !== undefined) throw resolved.error
    joinTurn(project, resolved.agent, userMessage(report.text, 'sensencajo-report', report.id))
  }

  /**
   * Send, once, each report a crash left pending: only when the coordinator's log has no record of its id, so no
   * report arrives twice (0002 row 2, 0015 row 12). The log is read backward and only as far as the report's time.
   */
  async function resendReports() {
    const controller = ctx.get('sessionController')
    for (const thread of Object.values(store.data.threads)) {
      const report = thread.pendingReport
      if (report === undefined || delivering.has(report.id)) continue
      const project = store.data.projects[thread.projectId]
      const hub = project?.coordinatorSessionId
      try {
        if (thread.removedAt === undefined && hub !== undefined && !archivedIds().has(hub) && !(await logHas(controller, hub, report))) {
          await deliverReport(project, report)
        }
      } catch (error) {
        ctx.logger?.warn?.(`sensencajo: pending report ${report.id} not re-sent: ${error?.message ?? error}`)
      }
      // Sent, found or failed, it is tried once (0015 row 12); a newer report a live wake stored meanwhile stays.
      if (thread.pendingReport === report) delete thread.pendingReport
      store.save()
    }
    store.flush()
  }

  /**
   * Whether a session's stored events hold `report.id`, as a user message or as one queued for it, at or after the
   * report's time. DSH's page records are { type: 'event', event: { seq, time, data } }.
   */
  async function logHas(controller, sessionId, report) {
    const id = JSON.stringify(report.id)
    let beforeSeq
    for (;;) {
      const page = await controller.events({ address: { kind: 'session', sessionId }, maxMessages: 50, ...(beforeSeq === undefined ? {} : { beforeSeq }) }, new AbortController().signal)
      const events = page.records.map((record) => record.event)
      if (events.some((event) => JSON.stringify(event?.data ?? null).includes(id))) return true
      if (!page.hasMore || events.length === 0 || !(events[0].time >= report.at)) return false
      beforeSeq = events[0].seq
    }
  }

  /**
   * The usage ledger (0006). A root is a thread not removed, or a project's coordinator; its ledger is the thread's
   * usage, or the project's coordinatorUsage. [owner, key], or undefined for any other session.
   */
  function rootOwner(sessionId) {
    const thread = store.data.threads[sessionId]
    if (thread !== undefined) return thread.removedAt === undefined ? [thread, 'usage'] : undefined
    // A previous coordinator's last calls still count (0027 row 9).
    const project = Object.values(store.data.projects).find((p) => p.coordinatorSessionId === sessionId || p.previousCoordinators?.includes(sessionId))
    return project === undefined ? undefined : [project, 'coordinatorUsage']
  }

  /** A tracked session's cursor { root, seq }; a root gets one on first sight, a subagent at its start (0006 row 2). */
  function cursorOf(sessionId) {
    const cursors = store.data.usageCursors
    if (cursors[sessionId] === undefined && rootOwner(sessionId) !== undefined) cursors[sessionId] = { root: sessionId, seq: -1 }
    return cursors[sessionId]
  }

  /** Per session, the catch-up running now: calls for one session run one after another (0006 row 4). */
  const catching = new Map()
  function catchUp(sessionId) {
    const next = (catching.get(sessionId) ?? Promise.resolve()).then(() => foldNew(sessionId)).catch((error) =>
      ctx.logger?.warn?.(`sensencajo: usage of ${sessionId} not counted: ${error?.message ?? error}`))
    catching.set(sessionId, next)
    return next
  }

  /** The tracked session's log entries with a seq past `after`, read newest page first, returned oldest first. */
  async function eventsAfter(sessionId, cursor, after) {
    // DSH reads a subagent's log through its direct parent.
    const address = cursor.parent === undefined ? { kind: 'session', sessionId }
      : { kind: 'subagent', parentSessionId: cursor.parent, childSessionId: sessionId, mode: 'unknown' }
    const fresh = []
    let beforeSeq
    for (;;) {
      const page = await ctx.get('sessionController').events({ address, maxMessages: 200, ...(beforeSeq === undefined ? {} : { beforeSeq }) }, new AbortController().signal)
      const events = page.records.map((record) => record.event).filter((event) => Number.isFinite(event?.seq))
      fresh.push(...events.filter((event) => event.seq > after))
      if (!page.hasMore || events.length === 0 || events[0].seq <= after) break
      beforeSeq = events[0].seq
    }
    return fresh.sort((a, b) => a.seq - b.seq)
  }

  /** A model call's { model, period, usage }, or undefined for any other log entry. */
  function callOf(event, windows) {
    if (event.type !== 'assistant/message' || event.data?.usage === undefined) return undefined
    const source = event.data.message?.source ?? {}
    const model = `${source.provider}/${source.model}`
    const hours = windows.get(model)
    return { model, period: hours !== undefined && isPeak(event.time, hours) ? 'peak' : 'offPeak', usage: event.data.usage }
  }

  /** Fold the session's log entries past its cursor into its root's ledger, newest page first (0006 rows 1, 4, 5). */
  async function foldNew(sessionId) {
    const controller = ctx.get('sessionController')
    const cursor = cursorOf(sessionId)
    if (typeof controller?.events !== 'function' || cursor === undefined || rootOwner(cursor.root) === undefined) return
    const started = generation
    const fresh = await eventsAfter(sessionId, cursor, cursor.seq)
    // The root may have been removed while the log was read.
    const owner = rootOwner(cursor.root)
    if (fresh.length === 0 || owner === undefined) return
    // A recount started while the log was read: it reads this session again from the start.
    if (generation !== started) return
    const windows = windowsOf(storedPrices())
    const ledger = (owner[0][owner[1]] ??= {})
    // A thread also keeps what its next report has yet to count: calls past where its last report left each log (0006 row 10).
    const unreported = owner[1] === 'usage' ? (owner[0].unreported ??= {}) : undefined
    // And its project counts it by local day, for the budgets (0019 row 1).
    const project = owner[1] === 'usage' ? store.data.projects[owner[0].projectId] : owner[0]
    const spend = project === undefined ? undefined : (project.spend ??= {})
    // Its coordinators' part by day, for today's split (0028 p1#6).
    const coordinatorSpend = owner[1] === 'coordinatorUsage' ? (owner[0].coordinatorSpend ??= {}) : undefined
    for (const event of fresh) {
      const call = callOf(event, windows)
      if (call === undefined) continue
      const { model, period } = call
      foldUsage(ledger, model, period, event.data.usage)
      if (unreported !== undefined && event.seq > (cursor.reported ?? -1)) foldUsage(unreported, model, period, event.data.usage)
      if (spend !== undefined) foldUsage(spend[localDay(event.time)] ??= {}, model, period, event.data.usage)
      if (coordinatorSpend !== undefined) foldUsage(coordinatorSpend[localDay(event.time)] ??= {}, model, period, event.data.usage)
      // The coordinator's context is its own newest call's whole prompt, never a subagent's or a previous coordinator's (0027 rows 1, 9).
      if (owner[1] === 'coordinatorUsage' && sessionId === owner[0].coordinatorSessionId) {
        const usage = event.data.usage
        owner[0].coordinatorContext = (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
        contextFresh.add(owner[0].id)
      }
    }
    const { oldest } = periodDays(Date.now())
    for (const days of [spend, coordinatorSpend]) for (const day of Object.keys(days ?? {})) if (day < oldest) delete days[day]
    cursor.seq = Math.max(cursor.seq, ...fresh.map((event) => event.seq))
    store.save()
    if (project === undefined) return
    alertBudgets(project)
    // Whether or not the coordinator is live; it stays paused until the owner resumes it (0026 row 12).
    // A rollover cannot be paused; the first fold after it ends pauses the project (0027 p2#9).
    const [reached] = project.pauseAtBudget && project.archivedAt === undefined && project.pausedAt === undefined && project.rollover === undefined ? budgetsReached(project) : []
    if (reached !== undefined) pauseProject(project.id, `${reached.period} budget`)
  }

  /**
   * The project's coordinator, unless it has none or DSH archived it: alerts go nowhere else (0002 row 1, 0019 rows 7-8).
   * Without the workspace registry nobody can tell, so nothing is sent.
   */
  function liveCoordinator(project) {
    const hub = project?.coordinatorSessionId
    return hub === undefined || ctx.get('workspaceRegistry') === undefined || archivedIds().has(hub) ? undefined : hub
  }

  /** One budget, runaway or memory message to the project's coordinator; a failed send is logged, not retried. */
  function tellCoordinator(project, text, kind = 'budget') {
    const resolver = ctx.get('sessionController')
    return Promise.resolve(resolver?.resolveAgent(project.coordinatorSessionId)).then((resolved) => {
      if (resolved?.agent === undefined) throw resolved?.error ?? new Error('the coordinator could not be resolved')
      resolved.agent.followup(userMessage(text, `sensencajo-${kind}`))
    }).catch((error) => ctx.logger?.warn?.(`sensencajo: ${kind} message to ${project.id} not sent: ${error?.message ?? error}`))
  }

  /**
   * Tell the coordinator once per budget, period and level: at 80% and at the cap. Levels are recorded before they are
   * sent, so a restart or a recount never sends one twice (0019 row 7).
   */
  function alertBudgets(project) {
    const { today, week, oldest } = periodDays(Date.now())
    for (const key of Object.keys(project.budgetAlerts ?? {})) if (key.slice(key.indexOf(':') + 1) < oldest) delete project.budgetAlerts[key]
    const budget = project.budget ?? {}
    if ((budget.daily === undefined && budget.weekly === undefined) || liveCoordinator(project) === undefined) return
    const spend = projectSpend(project)
    const sent = (project.budgetAlerts ??= {})
    for (const [period, key, spent, limit] of [['daily', `daily:${today}`, spend.today.cost, budget.daily], ['weekly', `weekly:${week[0]}`, spend.week.cost, budget.weekly]]) {
      const level = limit === undefined ? undefined : spent >= limit ? 'cap' : spent >= 0.8 * limit ? 'soft' : undefined
      if (level === undefined || sent[key] === 'cap' || sent[key] === level) continue
      sent[key] = level
      // On disk before it is sent, so a crash never sends it twice.
      store.save()
      store.flush()
      tellCoordinator(project, level === 'cap' && project.pauseAtBudget
        ? `Budget: project ${project.name} has reached its ${usd(limit)} ${period} budget (${usd(spent)}). The project is paused until the owner resumes it. Tell the owner.`
        : level === 'cap'
        ? `Budget: project ${project.name} has reached its ${usd(limit)} ${period} budget (${usd(spent)}). New threads are refused until ${period === 'daily' ? 'tomorrow' : 'Monday'}; running threads go on. Tell the owner.`
        : `Budget: project ${project.name} has spent ${usd(spent)} of its ${usd(limit)} ${period} budget (${Math.floor((100 * spent) / limit)}%). Finish what is running and start nothing new without asking the owner.`)
    }
  }

  /** Tell the coordinator once when a thread spends past runawayUsd without reporting; its next report rearms it (0019 row 8). */
  function alertRunaway(sessionId, thread) {
    const limit = store.data.defaults.runawayUsd ?? 1
    const project = store.data.projects[thread.projectId]
    if (!(limit > 0) || thread.runawayAlerted || liveCoordinator(project) === undefined) return
    const { cost } = pricedCost(storedPrices(), thread.unreported)
    if (cost <= limit) return
    thread.runawayAlerted = true
    store.save()
    store.flush()
    tellCoordinator(project, `Thread ${thread.branch} (${sessionId}) has spent ${usd(cost)} since its last report without reporting. Check on it with ${MESSAGE_TOOL}; if it does not answer, ask the owner to stop it.`)
  }

  /**
   * Hours changed: clear every ledger, read every tracked log again from the start (0006 row 11). A fold in flight sees
   * the generation move and drops what it read.
   */
  let generation = 0
  /** The recount running now, or the last one done: a report waits for it (0006 row 10). */
  let recounting = Promise.resolve()
  function recountUsage() {
    generation += 1
    for (const thread of Object.values(store.data.threads)) {
      delete thread.usage
      delete thread.unreported
    }
    for (const project of Object.values(store.data.projects)) {
      delete project.coordinatorUsage
      delete project.spend
      delete project.coordinatorSpend
    }
    for (const cursor of Object.values(store.data.usageCursors)) cursor.seq = -1
    store.save()
    recounting = Object.keys(store.data.usageCursors).reduce((chain, id) => chain.then(() => catchUp(id)), Promise.resolve())
    return recounting
  }

  /**
   * Coordinators' spend by day came after their calls were folded (0028 p1#6): count, once, every coordinator call up
   * to each log's cursor from the logs, by day; later calls are folded by foldNew as they come (0028 p0#10).
   */
  function countCoordinatorSpend() {
    const started = generation
    const { oldest } = periodDays(Date.now())
    // Synchronously, so no fold lands between clearing and where each count stops.
    for (const project of Object.values(store.data.projects)) delete project.coordinatorSpend
    const counts = Object.entries(store.data.usageCursors).filter(([, cursor]) => rootOwner(cursor.root)?.[1] === 'coordinatorUsage')
      .map(([id, cursor]) => ({ id, cursor, upTo: cursor.seq }))
      .map(async ({ id, cursor, upTo }) => {
        const events = (await eventsAfter(id, cursor, -1)).filter((event) => event.seq <= upTo && localDay(event.time) >= oldest)
        const owner = rootOwner(cursor.root)
        // A recount since rebuilds coordinatorSpend itself.
        if (generation !== started || owner?.[1] !== 'coordinatorUsage') return
        const windows = windowsOf(storedPrices())
        for (const event of events) {
          const call = callOf(event, windows)
          if (call !== undefined) foldUsage((owner[0].coordinatorSpend ??= {})[localDay(event.time)] ??= {}, call.model, call.period, call.usage)
        }
      }).map((count) => count.catch((error) => ctx.logger?.warn?.(`sensencajo: a coordinator's past spend not counted: ${error?.message ?? error}`)))
    return Promise.all(counts).then(() => {
      store.data.coordinatorSpendCounted = true
      store.save()
    })
  }

  ctx.on('session/event', (session, event) => {
    if (event.type !== 'turn/end' || cursorOf(session.id) === undefined) return
    const counted = catchUp(session.id)
    // The coordinator's context after each of its turns, once that turn's calls are folded (0028 row 20).
    if (coordinatedProject(session.id) !== undefined) counted.then(() => noteContext(session.id))
  })
  /** Projects whose coordinatorContext a fold set since its last append: a turn with no call adds nothing (0028 p1#9). */
  const contextFresh = new Set()
  /** Append the current coordinator's context to its project's last 12 (0028 row 20). */
  function noteContext(sessionId) {
    const project = coordinatedProject(sessionId)
    if (project?.coordinatorContext === undefined || !contextFresh.delete(project.id)) return
    const history = (project.contextHistory ??= [])
    history.push(project.coordinatorContext)
    history.splice(0, history.length - 12)
    store.save()
  }
  ctx.on('subagent/start', ({ id, parentSessionId }) => {
    const parent = cursorOf(parentSessionId)
    if (parent === undefined || store.data.usageCursors[id] !== undefined) return
    // startedAt lets a reload's stop be found later; older cursors are never read for it (0031 row 9).
    store.data.usageCursors[id] = { root: parent.root, parent: parentSessionId, seq: -1, startedAt: Date.now() }
    store.save()
  })

  /** Coordinators whose stopped-subagent check is running; one at a time, the first covers the same cursors. */
  const checkingStops = new Set()
  /** Tell a coordinator which of its subagents a DSH reload stopped mid-turn, once each (0031 rows 9-11). */
  async function checkStops(coordinator) {
    const current = coordinatedProject(coordinator)
    // A previous coordinator's subagents outlive the switch (0033 row 3); their stop is told to its successor (0033 p1#2).
    const project = current ?? Object.values(store.data.projects).find((p) => p.previousCoordinators?.includes(coordinator))
    const target = project?.coordinatorSessionId
    // Only one not archived: archiving one stops its children the same way, and it is told nothing (0031 row 9).
    if (project === undefined || target === undefined || project.archivedAt !== undefined || archivedIds().has(coordinator) || archivedIds().has(target) || checkingStops.has(coordinator)) return
    const since = Date.now() - 86_400_000
    const candidates = Object.entries(store.data.usageCursors)
      .filter(([, c]) => c.parent === coordinator && c.startedAt >= since && c.stopNoticed !== true)
    if (candidates.length === 0) return
    checkingStops.add(coordinator)
    try {
      const stopped = []
      for (const [id, cursor] of candidates) {
        let end
        try {
          await scanBack({ kind: 'subagent', parentSessionId: coordinator, childSessionId: id, mode: 'unknown' }, (event) => {
            if (event.type === 'turn/end') end = event
            return end !== undefined
          })
        } catch (error) {
          ctx.logger?.warn?.(`sensencajo: subagent ${id}'s log not read, tried again at the next check: ${error?.message ?? error}`)
          continue
        }
        const reason = end?.data?.reason
        // A reload's stop reads disposed in DSH's log, a parent's stop parent (0041 row 4).
        if (reason?.kind === 'aborted' && ['parent', 'disposed'].includes(reason.reason?.kind)) stopped.push([id, cursor])
      }
      if (stopped.length === 0) return
      const names = new Map()
      await scanBack({ kind: 'session', sessionId: coordinator }, (event) => {
        const entry = event.type === 'subagent/catalog' ? event.data : undefined
        // An older entry has no name and an external child's label is optional (0031 p2#6).
        if (entry?.name && !names.has(entry.childId) && stopped.some(([id]) => id === entry.childId)) names.set(entry.childId, entry.label ? `${entry.name} (${entry.label})` : entry.name)
        return names.size === stopped.length
      })
      const list = stopped.map(([id]) => names.get(id) ?? id).join(', ')
      const whose = current === undefined ? "the previous coordinator's" : 'your'
      // Several make the whole sentence plural (0031 p2#2).
      const text = stopped.length === 1
        ? `DSH reloaded and stopped ${whose} subagent ${list} before it finished; nothing more will come from it. Start it again if you still need its answer.`
        : `DSH reloaded and stopped ${whose} subagents ${list} before they finished; nothing more will come from them. Start them again if you still need their answers.`
      await followupTo(target, userMessage(`<sensencajo-notice project="${project.name}">\n${text}\n</sensencajo-notice>`, 'sensencajo-notice'))
      for (const [, cursor] of stopped) cursor.stopNoticed = true
      store.save()
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: stopped subagents of ${coordinator} not reported, tried again at the next check: ${error?.message ?? error}`)
    } finally {
      checkingStops.delete(coordinator)
    }
  }
  ctx.on('agent/created', ({ agent }) => { if (coordinatedProject(agent.id) !== undefined) checkStops(agent.id) })
  ctx.on('subagent/end', ({ id }) => {
    if (store.data.usageCursors[id] === undefined) return
    // A subagent of a thread ended mid-turn: the thread has not reported what it spent (0019 row 8).
    catchUp(id).then(() => {
      const root = store.data.usageCursors[id]?.root
      const thread = store.data.threads[root]
      if (thread !== undefined && thread.removedAt === undefined) alertRunaway(root, thread)
    })
  })
  // At start, every root and every subagent already seen, one session at a time.
  ctx.inject(['sessionController'], () => {
    // Spend per day came after the ledgers: a store that folded calls before it is recounted once, so the budgets see them (0019 row 1).
    const folded = Object.values(store.data.usageCursors).some((cursor) => cursor.seq >= 0)
    const unspent = store.data.spendCounted !== true && folded
    store.data.spendCounted = true
    // The recount covers the coordinators' part too; a store with nothing folded has nothing to count.
    const uncounted = store.data.coordinatorSpendCounted !== true && folded && !unspent
    if (!uncounted) store.data.coordinatorSpendCounted = true
    const roots = [...Object.keys(store.data.threads), ...Object.values(store.data.projects).map((p) => p.coordinatorSessionId)]
    const ids = new Set([...roots.filter((id) => id !== undefined && cursorOf(id) !== undefined), ...Object.keys(store.data.usageCursors)])
    if (unspent) return void recountUsage()
    if (uncounted) countCoordinatorSpend()
    store.save()
    ;[...ids].reduce((chain, id) => chain.then(() => catchUp(id)), Promise.resolve())
  })

  /** Refuse a spawn past the project's open-thread cap; the owner's threads count too (0015 row 8). */
  /** `except` is a thread an escalation is about to resolve, which does not count (0020 row 10). */
  function checkOpenThreads(project, except) {
    const archived = archivedIds()
    const open = Object.entries(store.data.threads).filter(([id, t]) => id !== except && t.projectId === project.id && t.removedAt === undefined && t.state !== 'resolved' && !archived.has(id)).length
    const cap = openThreadCap(cfg)
    if (open >= cap) throw new Error(`project ${project.id} has ${open} open threads, its cap of ${cap}; resolve or archive one first`)
  }

  /**
   * The last 7 local days, oldest first, each { day, cost, cacheShare, hit, input }: cacheShare a whole percent of input tokens
   * read from cache, null on a day with none (0028 row 22).
   */
  function lastDays(project, now = Date.now()) {
    const date = new Date(now)
    const prices = storedPrices()
    return Array.from({ length: 7 }, (_, i) => {
      const day = localDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + i - 6))
      const buckets = Object.values(project.spend?.[day] ?? {}).flatMap((periods) => Object.values(periods))
      const input = buckets.reduce((n, b) => n + b.miss + b.hit + b.write, 0)
      const hit = buckets.reduce((n, b) => n + b.hit, 0)
      return { day, cost: pricedCost(prices, project.spend?.[day]).cost, coordinator: pricedCost(prices, project.coordinatorSpend?.[day]).cost,
        cacheShare: input > 0 ? Math.floor((100 * hit) / input) : null, hit, input }
    })
  }

  /** Today's and this week's spend, each { cost, unpriced } with unpriced models at $0 (0019 row 2). */
  function projectSpend(project, now = Date.now()) {
    const { today, week } = periodDays(now)
    const prices = storedPrices()
    return { today: pricedCost(prices, project.spend?.[today]), week: pricedCost(prices, ...week.map((day) => project.spend?.[day])) }
  }

  /** The project's budgets its spend has reached, daily first: [{ period, spent, budget }] (0019 rows 5, 6). */
  function budgetsReached(project) {
    const budget = project.budget ?? {}
    if (budget.daily === undefined && budget.weekly === undefined) return []
    const spend = projectSpend(project)
    return [['daily', spend.today.cost, budget.daily], ['weekly', spend.week.cost, budget.weekly]]
      .filter(([, spent, limit]) => limit !== undefined && spent >= limit).map(([period, spent, limit]) => ({ period, spent, budget: limit }))
  }

  const usd = (n) => `$${n.toFixed(2)}`

  /** The coordinator starts no thread past a budget (0019 row 5). */
  function checkBudgets(project) {
    const [reached] = budgetsReached(project)
    if (reached === undefined) return
    throw new Error(reached.period === 'daily'
      ? `project ${project.id} has spent ${usd(reached.spent)} of its ${usd(reached.budget)} daily budget; new threads wait until tomorrow or until the owner raises it`
      : `project ${project.id} has spent ${usd(reached.spent)} of its ${usd(reached.budget)} weekly budget; new threads wait until Monday or until the owner raises it`)
  }

  /** The project's threads created on today's local day, removed ones included (0026 row 11). */
  function threadsToday(project) {
    const today = localDay(Date.now())
    return Object.values(store.data.threads).filter((t) => t.projectId === project.id && localDay(t.createdAt) === today).length
  }

  /** The coordinator starts no thread past the project's threads per day (0026 row 11). */
  function checkThreadCap(project) {
    const cap = project.maxThreadsPerDay
    const n = cap === undefined ? 0 : threadsToday(project)
    if (cap !== undefined && n >= cap) {
      throw new Error(`project ${project.id} has started ${n} threads today, its cap of ${cap}; new threads wait until tomorrow or until the owner raises it`)
    }
  }

  /**
   * The owner's spawn goes ahead past a budget or the threads per day, with this warning (0019 row 6, 0026 row 11). It is
   * read after the spawn, so the thread it started counts: over the cap means more than the cap.
   */
  function budgetWarning(projectId) {
    const project = store.data.projects[projectId]
    const notes = project === undefined ? [] : budgetsReached(project).map((r) => `over budget: ${usd(r.spent)} of ${usd(r.budget)} ${r.period === 'daily' ? 'today' : 'this week'}`)
    const n = project?.maxThreadsPerDay === undefined ? 0 : threadsToday(project)
    if (n > project?.maxThreadsPerDay) notes.push(`over the daily thread cap: ${n} of ${project.maxThreadsPerDay}`)
    return notes.length === 0 ? undefined : notes.join('; ')
  }

  /** Session ids in DSH's archive set; empty without the workspaceRegistry service. */
  const archivedIds = () => new Set(ctx.get('workspaceRegistry')?.archivedSessionIds ?? [])
  // Once at start, after archivedIds exists, for each coordinator: a reload may have stopped its subagents (0031 row 9).
  ctx.inject(['sessionController'], () => {
    for (const project of Object.values(store.data.projects)) {
      for (const id of [project.coordinatorSessionId, ...(project.previousCoordinators ?? [])]) if (id !== undefined) checkStops(id)
    }
  })

  // After archivedIds exists: the resend reads it before its first await, and needs the registry for it.
  ctx.inject(['sessionController', 'workspaceRegistry'], () => resendReports().catch((error) =>
    ctx.logger?.warn?.(`sensencajo: pending reports not re-sent: ${error?.message ?? error}`)))

  // A sensencajo reload disposes every session it made (0032): a turn it cut off is resumed, and a subagent that
  // outlives it has its result passed on, since DSH drops a settlement whose parent agent was re-created.
  /**
   * The newest turn/end of a log and the newest text inside that turn; end is undefined before any turn ends. A turn/start
   * newer than any turn/end is a turn still open, or one a kill left without its end (0032 p0#1): its number is `open`.
   */
  async function lastTurn(address) {
    let end
    let text
    let open
    await scanBack(address, (event) => {
      if (end === undefined) {
        if (event.type === 'turn/start') open = event.data?.turn
        if (event.type === 'turn/end') end = event
        return open !== undefined
      }
      if (event.type === 'turn/start') return true
      if (event.type !== 'assistant/message') return false
      const found = (event.data?.message?.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('')
      if (found.trim() !== '') text = found
      return text !== undefined
    })
    return { end, text, open }
  }
  const notice = (project, text) => userMessage(`<sensencajo-notice project="${project.name}">\n${text}\n</sensencajo-notice>`, 'sensencajo-notice')

  /** The coordinators' messages no thread had read when sensencajo loaded. */
  const unreadAtStart = new Set(Object.values(store.data.threads).flatMap((t) => t.unread ?? []))
  /** Once at start: each open thread and current coordinator whose last turn a disposal cut off is resumed (0032 rows 1, 6). */
  async function resumeCutTurns() {
    const archived = archivedIds()
    const sessions = Object.entries(store.data.threads)
      .filter(([id, t]) => t.removedAt === undefined && t.state !== 'resolved' && !archived.has(id))
      .map(([id, t]) => [id, store.data.projects[t.projectId], t, 'resumedTurn'])
    for (const project of Object.values(store.data.projects)) {
      // Not mid-rollover: the gate would hold the notice for the successor, and the rollover goes on without a handoff (p1#9).
      if (project.coordinatorSessionId !== undefined && !archived.has(project.coordinatorSessionId) && project.rollover === undefined) sessions.push([project.coordinatorSessionId, project, project, 'coordinatorResumedTurn'])
    }
    for (const [id, project, record, key] of sessions) {
      if (project === undefined || project.pausedAt !== undefined || project.archivedAt !== undefined) continue
      try {
        const { end, open } = await lastTurn({ kind: 'session', sessionId: id })
        // Disposed, or killed with no turn/end at all while nothing runs it now (p0#1).
        const killed = open !== undefined && ctx.agents.get(id)?.status !== 'running'
        const turn = killed ? open : end?.data?.turn
        // A held turn whose subagents or jobs the reload killed ended completed, and nothing will start the next (0041 p1#6).
        const orphaned = !killed && key === 'resumedTurn' && turn !== undefined && record.heldTurn === turn && end?.data?.reason?.kind === 'completed'
          && inFlight(id) === 0 && ctx.agents.get(id)?.status !== 'running'
        if (!killed && !orphaned && (end?.data?.reason?.kind !== 'aborted' || end.data.reason.reason?.kind !== 'disposed')) continue
        if (record[key] === turn) continue
        if (key === 'resumedTurn' && turn <= (record.lastReportedTurn ?? 0)) continue
        await followupTo(id, notice(project, orphaned ? 'A reload stopped the subagents or background jobs your last turn waited on. Check what they finished, then go on.'
          : 'A reload stopped your turn before it finished. Pick up where you left off.'))
        record[key] = turn
        store.save()
      } catch (error) {
        ctx.logger?.warn?.(`sensencajo: ${id} not resumed after a reload: ${error?.message ?? error}`)
      }
    }
    // Each is taken off the set, so a service that comes back later sends nothing twice (0035 p2#10).
    const since = Date.now() - 86_400_000
    for (const [id, t] of Object.entries(store.data.threads)) {
      const project = store.data.projects[t.projectId]
      // One the owner took out of DSH's queue is never read, so none is kept past a day.
      if (t.unread?.some((m) => m.at < since)) t.unread = t.unread.filter((m) => m.at >= since)
      // Resume sends what a pause holds.
      const kept = (t.unread ?? []).filter((m) => unreadAtStart.delete(m) && !project?.held?.some((h) => h.message.id === m.id))
      if (kept.length === 0 || t.removedAt !== undefined || archived.has(id) || project === undefined || project.archivedAt !== undefined) continue
      const message = notice(project, `A reload came before you read this, so it may reach you twice.\n\n${kept.map((m) => m.text).join('\n\n')}`)
      for (const m of kept) m.id = message.id
      store.save()
      await followupTo(id, message)
        .catch((error) => ctx.logger?.warn?.(`sensencajo: message for ${id} not sent again after a reload: ${error?.message ?? error}`))
    }
  }
  ctx.inject(['sessionController', 'workspaceRegistry'], () => resumeCutTurns().catch((error) =>
    ctx.logger?.warn?.(`sensencajo: cut-off turns not resumed: ${error?.message ?? error}`)))

  /** Subagents running at start whose parent sensencajo made: id → parent id (0032 row 2, p1#2). In memory only. */
  const orphans = new Map()
  /** The project an orphan's parent belongs to, and whether that parent was a coordinator. */
  function orphanHome(parent) {
    const thread = store.data.threads[parent]
    if (thread !== undefined) return thread.removedAt === undefined && thread.state !== 'resolved' && !archivedIds().has(parent) ? { project: store.data.projects[thread.projectId], coordinator: false } : undefined
    const project = Object.values(store.data.projects).find((p) => p.coordinatorSessionId === parent || p.previousCoordinators?.includes(parent))
    return project === undefined ? undefined : { project, coordinator: true }
  }
  for (const agent of ctx.agents?.list?.() ?? []) {
    const header = agent.session?.header
    if (agent.status === 'running' && header?.origin === 'subagent' && orphanHome(header.parentSession) !== undefined) orphans.set(agent.id, header.parentSession)
  }

  /** Pass on what an orphan ended with, once it is no longer running (0032 rows 3-5). */
  async function passOrphans() {
    for (const [id, parent] of orphans) {
      if (ctx.agents.get(id)?.status === 'running') continue
      const home = orphanHome(parent)
      const target = home?.coordinator ? home.project?.coordinatorSessionId : parent
      // A coordinator archived in DSH counts as none: its archive gate would drop the notice without a word (p1#8).
      if (home?.project === undefined || home.project.archivedAt !== undefined || target === undefined || archivedIds().has(target)) { orphans.delete(id); continue }
      try {
        const { end, text } = await lastTurn({ kind: 'subagent', parentSessionId: parent, childSessionId: id, mode: 'unknown' })
        const reason = end?.data?.reason
        // Never ended (p1#4), or stopped with its parent: 0031's notice covers the latter (row 3).
        // A coordinator's orphan a reload stopped (disposed) is 0031's too, so it is told once (0041 p1#3).
        if (end === undefined || (reason?.kind === 'aborted' && (reason.reason?.kind === 'parent' || (home.coordinator && reason.reason?.kind === 'disposed')))) { orphans.delete(id); continue }
        let delivered = false
        let entry
        await scanBack({ kind: 'session', sessionId: parent }, (event) => {
          // Delivered, or queued for a turn not yet started (p1#5).
          const sources = event.type === 'user/message' ? [event.data?.source] : event.type === 'agent/inbox/spliced' ? (event.data?.inserted ?? []).map((m) => m.source) : []
          if (sources.some((source) => source?.kind === 'subagent-settled' && source.senderSessionId === id)) delivered = true
          if (event.type === 'subagent/catalog' && event.data?.childId === id) entry = event.data
          return delivered || entry !== undefined
        })
        if (!delivered) {
          const name = entry?.name ? (entry.label ? `${entry.name} (${entry.label})` : entry.name) : id
          const subject = home.coordinator && parent !== target ? "The previous coordinator's subagent" : 'Your subagent'
          const ended = reason?.kind === 'completed' ? 'finished' : `ended (${reason?.kind ?? 'unknown'})`
          const closing = text === undefined ? 'It left no closing message.' : `Its closing message:\n${text}`
          await followupTo(target, notice(home.project, `${subject} ${name} ${ended} after a sensencajo reload, so DSH could not hand over its result. ${closing}`))
        }
        orphans.delete(id)
      } catch (error) {
        ctx.logger?.warn?.(`sensencajo: result of subagent ${id} not passed on, tried again at the next check: ${error?.message ?? error}`)
      }
    }
  }
  let orphanPass
  const checkOrphans = () => {
    orphanPass ??= passOrphans()
      .catch((error) => ctx.logger?.warn?.(`sensencajo: orphaned subagents not checked: ${error?.message ?? error}`))
      .finally(() => { orphanPass = undefined })
    return orphanPass
  }
  ctx.effect(() => {
    const timer = setInterval(checkOrphans, 60000)
    timer.unref?.()
    return () => clearInterval(timer)
  }, 'sensencajo: orphaned subagents')

  /** Whether a thread owes a review of a done report: none recorded for that turn or a later one (0022 row 8). */
  function reviewOwed(thread) {
    return thread.reviewOwed !== undefined && (thread.review?.turn ?? 0) < thread.reviewOwed
  }

  function threadOf(sessionId) {
    const thread = store.data.threads[sessionId]
    if (thread !== undefined) return thread
    if (Object.values(store.data.projects).some((p) => p.coordinatorSessionId === sessionId)) throw new Error(`session ${sessionId} is a coordinator, not a thread`)
    throw new Error(`unknown thread ${sessionId}`)
  }

  function resolveThread(sessionId) {
    const thread = threadOf(sessionId)
    // A running thread is open by the same rule that reopens a resolved one at its next turn.
    if (ctx.agents.get(sessionId)?.status === 'running') throw new Error(`thread ${sessionId} is working; resolve it once its turn ends`)
    thread.state = 'resolved'
    thread.resolvedAt = Date.now()
    // Resolving ends a round in flight; the next poll starts the next one (0005 p2#10).
    if (thread.pr?.round !== undefined) delete thread.pr.round
    store.save()
    // Resolving is the hand-off: the pull request opens after resolve returns (0005 row 5).
    const wanted = store.data.projects[thread.projectId]?.pullRequests === true && thread.pr?.state !== 'opening' && thread.pr?.state !== 'open'
    const opens = wanted && ctx.get('forge') !== undefined
    if (opens) openPullRequest(sessionId).then((text) => ctx.logger?.info?.(`sensencajo: thread ${sessionId}: ${text}`))
    const note = opens ? '; its pull request opens if its branch has new commits' : wanted ? "; no pull request: DSH's Change requests & worktrees plugin is off" : ''
    return `thread ${sessionId} resolved; it reopens when it starts a new turn${note}`
  }

  /** Archive through DSH, which also reclaims a clean worktree; sensencajo itself deletes nothing (0004 row 1). */
  async function archiveThread(sessionId, stop, busyHint = 'add stop to stop it and archive') {
    const thread = threadOf(sessionId)
    const registry = ctx.get('workspaceRegistry')
    if (registry === undefined) throw new Error('archiving a thread needs the workspaceRegistry service')
    if (archivedIds().has(sessionId)) return `thread ${sessionId} was already archived; ${await cleanupReport(sessionId, thread)}`
    // Its worktree goes with it, so a reviewer reading it counts as its work (0047 p1#9).
    if (reviewing.has(sessionId) && !stop) throw new Error(`thread ${sessionId} is still working (review); ${busyHint}`)
    const review = reviewing.get(sessionId)
    review?.stop(notRun('it was stopped to archive the thread'))
    // A reviewer that does not go holds the archive up for 10 seconds at most.
    if (review !== undefined) await Promise.race([review.gone, new Promise((resolve) => setTimeout(resolve, 10_000).unref?.())])
    try {
      await registry.archiveSession(sessionId, stop ? { stopActivity: true } : {})
    } catch (error) {
      if (!Array.isArray(error?.activity)) throw error
      throw new Error(`thread ${sessionId} is still working (${[...new Set(error.activity.map((a) => a.kind))].join(', ')}); ${busyHint}`)
    }
    return `thread ${sessionId} archived; ${await cleanupReport(sessionId, thread)}`
  }

  const git = promisify(execFile)

  // ── Pull requests (0005) ──
  /** git or gh with no prompts, through execFile and never a shell; model text is only an argument value or stdin (0005 row 2). */
  function quiet(file, args, { input, env, ...options } = {}) {
    const run = git(file, args, { timeout: 120_000, maxBuffer: 4 << 20, ...options, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', ...env } })
    run.child.stdin?.end(input)
    return run
  }

  // ── The project folders' own checkouts (0046) ──
  // One folder at a time, as two folders may share a repository; a call joins the one for its folder that has not begun.
  // ponytail: one queue for every project, so a remote that does not answer holds the others up to 30 s; one per repository if that hurts.
  let freshenLast = Promise.resolve()
  const freshenNext = new Map()
  /**
   * Fetches the branch `dir` has checked out and fast-forwards the checkout when Git can without touching a local change
   * (0046 rows 1-2). Never throws. `from` is the commit a new thread starts from when the checkout stays behind, `line`
   * the sentence that says how the folder stands, `fresh` whether it has all of its upstream; {} when it follows nothing.
   */
  function freshen(dir) {
    let run = freshenNext.get(dir)
    if (run === undefined) {
      run = freshenLast.then(() => {
        freshenNext.delete(dir)
        return freshenNow(dir)
      })
      freshenNext.set(dir, run)
      freshenLast = run
    }
    return run
  }
  async function freshenNow(dir) {
    // A thread can write the repository's Git directory: a hook it left there must not run outside its sandbox.
    const run = async (args, options) => (await quiet('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-C', dir, ...args], { env: { LC_ALL: 'C' }, ...options })).stdout.trim()
    const why = (error) => {
      const said = String(error?.stderr ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
      const line = said.find((l) => /^(error|fatal): /.test(l)) ?? said[0] ?? (error?.killed ? 'Git did not answer in time' : String(error?.message ?? error).split('\n')[0])
      return line.replace(/^(error|fatal): /, '').replace(/[:.]$/, '')
    }
    const behind = (line, rest = {}) => {
      ctx.logger?.warn?.(`sensencajo: ${line}`)
      return { ...rest, fresh: false, line }
    }
    let head, ref, remote, remoteRef
    try {
      head = await run(['symbolic-ref', 'HEAD'])
      ;[ref, remote, remoteRef] = (await run(['for-each-ref', '--format=%(upstream) %(upstream:remotename) %(upstream:remoteref)', head])).split(' ')
    } catch {
      return {}
    }
    if (!remoteRef || remote === '.') return {}
    const branch = head.replace('refs/heads/', '')
    const upstream = ref.replace('refs/remotes/', '')
    try {
      await run(['fetch', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', '--no-auto-maintenance', remote, `+${remoteRef}:${ref}`], { timeout: 30_000 })
      // The owner may have switched branches while it fetched: only the branch that follows this upstream is moved to it.
      if (await run(['symbolic-ref', 'HEAD']).catch(() => undefined) !== head) return freshenNow(dir)
      const [own, missing] = (await run(['rev-list', '--left-right', '--count', `HEAD...${ref}`])).split('\t').map(Number)
      if (own > 0 && missing > 0) return behind(`${dir} has commits of its own and lacks some of ${upstream}, so it stays as it is; new threads start from ${branch}.`)
      if (missing > 0) {
        const from = await run(['rev-parse', ref])
        try {
          // Flags over the owner's own merge settings; an ignored file, which Git would overwrite, counts as a local one.
          // Never stopped by a timeout, which could leave the files half moved.
          await run(['merge', '--ff-only', '--no-squash', '--no-autostash', '--no-overwrite-ignore', '--quiet', from], { timeout: 0 })
        } catch (error) {
          return behind(`${dir} stays behind ${upstream}: ${why(error)}. New threads start from ${upstream} (${from.slice(0, 7)}).`, { from })
        }
      }
      return { fresh: true, line: `${dir} is at ${branch} ${(await run(['rev-parse', 'HEAD'])).slice(0, 7)} and has all of ${upstream}.` }
    } catch (error) {
      return behind(`${dir} could not be brought up to date: ${why(error)}. New threads start from ${branch} as it is.`)
    }
  }

  const PR_URL = /https?:\/\/[^\s'"]+\/pull\/(\d+)/
  /** Whether a project's resolves open pull requests now: its setting on and DSH's forge there (0005 p1#8). */
  function pullsOn(project) { return project?.pullRequests === true && ctx.get('forge') !== undefined }
  /** Watched pull requests by thread: the forge's ref and the watch's disposer. */
  const prWatches = new Map()
  // The coordinator's pull request waits (0038): declared here, as the forge's start-up re-arm runs before the code below.
  const PR_WAIT_MS = 2 * 3600_000
  /** Running waits by `${projectId} ${url}`: the forge watch's stop, and whether a look is in flight. */
  const waits = new Map()

  /** Push a thread's own branch to origin: never forced, never the default branch (0005 row 1). Returns origin's repository. */
  async function pushBranch(thread) {
    const { branch, worktree } = thread
    if (typeof branch !== 'string' || branch === '' || /^[+-]/.test(branch)) throw new Error(`branch ${branch} cannot be pushed`)
    // Named for gh by origin itself: gh's own pick prefers an upstream remote over origin (0005 p1#10).
    const origin = (await quiet('git', ['-C', worktree, 'remote', 'get-url', 'origin'])).stdout.trim()
    const found = ctx.get('forge')?.repositoryFromRemote(origin)
    if (found === undefined) throw new Error(`origin ${origin} is not a repository DSH's forge serves`)
    const repo = `${found.host}/${found.owner}/${found.name}`
    const { stdout } = await quiet('gh', ['repo', 'view', repo, '--json', 'defaultBranchRef', '--jq', '.defaultBranchRef.name'], { cwd: worktree })
    if (stdout.trim() === branch) throw new Error(`${branch} is the repository's default branch; sensencajo pushes only a thread's own branch`)
    await quiet('git', ['-C', worktree, 'push', 'origin', `${branch}:${branch}`])
    return repo
  }

  /** Push a resolved thread's branch and open its pull request, then bind and watch it (0005 rows 5-8, 17). */
  async function openPullRequest(sessionId) {
    const thread = store.data.threads[sessionId]
    const project = store.data.projects[thread.projectId]
    const openedAt = Date.now()
    // Set before the first await, so a second resolve meanwhile opens nothing.
    thread.pr = { state: 'opening', openedAt }
    store.save()
    try {
      const { stdout: ahead } = await quiet('git', ['-C', thread.worktree, 'rev-list', '--count', `${thread.baseCommit}..${thread.branch}`])
      if (Number(ahead.trim()) === 0) {
        delete thread.pr
        store.save()
        return 'no commits after its base; no pull request'
      }
      const repo = await pushBranch(thread)
      let url
      try {
        const { stdout } = await quiet('gh', ['pr', 'create', `--repo=${repo}`, `--head=${thread.branch}`, `--title=${prTitle(thread.title ?? thread.task)}`, '--body-file', '-'],
          { cwd: thread.worktree, input: prBody(project.name, thread) })
        url = PR_URL.exec(stdout)?.[0]
      } catch (error) {
        // gh names the pull request the branch already has: that one is the thread's (0005 p1#3).
        const said = String(error?.stderr || error?.message)
        url = /already exists/.test(said) ? PR_URL.exec(said)?.[0] : undefined
        if (url === undefined) throw error
      }
      if (url === undefined) throw new Error('gh printed no pull request URL')
      thread.pr = { url, number: Number(PR_URL.exec(url)[1]), state: 'open', rounds: 0, openedAt }
      store.save()
      try {
        const session = (await ctx.get('sessionController')?.resolveAgent(sessionId))?.agent?.session
        const binder = ctx.get('forgeSession')
        if (session === undefined || binder === undefined) throw new Error(binder === undefined ? 'no forgeSession service' : 'its session did not resolve')
        binder.track(session, url)
      } catch (error) {
        ctx.logger?.warn?.(`sensencajo: pull request ${url} not bound to thread ${sessionId}: ${error?.message ?? error}`)
      }
      watchPullRequest(sessionId)
      return `pull request ${url} opened`
    } catch (error) {
      const reason = String(error?.stderr || error?.message || error).trim().split('\n')[0]
      thread.pr = { state: 'failed', openedAt, error: reason }
      store.save()
      return `pull request not opened: ${reason}`
    }
  }

  /** The owner's retry of a failed opening, or a first opening for a thread resolved before pull requests were on (0005 p1#2). */
  async function retryPullRequest(sessionId) {
    const thread = threadOf(sessionId)
    const project = store.data.projects[thread.projectId]
    if (project?.pullRequests !== true) throw new Error(`project ${thread.projectId} has pull requests off`)
    if (ctx.get('forge') === undefined) throw new Error("pull requests need DSH's Change requests & worktrees plugin")
    if (thread.state !== 'resolved') throw new Error(`thread ${sessionId} is not resolved; resolve it to open its pull request`)
    if (thread.pr?.state === 'opening') throw new Error(`thread ${sessionId}'s pull request is being opened`)
    if (thread.pr?.state === 'open') throw new Error(`thread ${sessionId} already has pull request ${thread.pr.url}`)
    if (thread.pr?.state === 'merged' || thread.pr?.state === 'closed') throw new Error(`thread ${sessionId}'s pull request ${thread.pr.url} is ${thread.pr.state}`)
    return openPullRequest(sessionId)
  }

  /** Watch an open pull request through DSH's forge until it merges or closes (0005 row 8). */
  function watchPullRequest(sessionId) {
    const forge = ctx.get('forge')
    const url = store.data.threads[sessionId]?.pr?.url
    if (forge === undefined || url === undefined || prWatches.has(sessionId)) return
    const ref = forge.changeRequestFromUrl(url)
    if (ref === undefined) return
    const watch = { ref }
    prWatches.set(sessionId, watch)
    watch.stop = forge.watch(ref, (update) => {
      if (update.snapshot === undefined) return
      settlePullRequest(sessionId, update.snapshot.state)
      considerRound(sessionId, update.snapshot).catch((error) => ctx.logger?.warn?.(`sensencajo: thread ${sessionId}'s pull request round: ${error?.message ?? error}`))
    })
  }

  /** Merged archives the thread, keeping its branch; closed unmerged leaves it resolved (0005 row 13). */
  function settlePullRequest(sessionId, state) {
    const thread = store.data.threads[sessionId]
    if (state === 'open' || thread?.pr?.state !== 'open') return
    // A round in flight stays, so its done end resolves the thread without pushing (0005 p2#10).
    thread.pr = { ...thread.pr, state }
    delete thread.pr.stuck
    store.save()
    prWatches.get(sessionId)?.stop?.()
    prWatches.delete(sessionId)
    if (state === 'merged') {
      archiveMerged(sessionId)
      const project = store.data.projects[thread.projectId]
      if (project?.archivedAt === undefined && project?.dirs.includes(thread.dir)) void freshen(thread.dir)
    }
  }

  // Rounds (0005 P2): failed checks, a conflict and unanswered review threads go back to the thread that made the change.
  const QUIET_MS = 5 * 60_000
  /** Threads whose pull request is being looked at for a round, so one poll's look does not overlap the next. */
  const rounding = new Set()
  /** Per thread, what the last look that started no round saw, so a poll with no news reads nothing; a check's result does not move updatedAt. */
  const quietSeen = new Map()
  /** Start a round when the pull request has been quiet for 5 minutes and something calls for one (0005 rows 9, 10, 12). */
  async function considerRound(sessionId, snapshot) {
    const thread = store.data.threads[sessionId]
    const pr = thread?.pr
    const project = store.data.projects[thread?.projectId]
    if (pr?.state !== 'open' || pr.round !== undefined || snapshot.state !== 'open' || rounding.has(sessionId)) return
    // A thread its coordinator reopened is the coordinator's again: only a resolved one is sent a round (0005 p2#8).
    if (thread.state !== 'resolved' || thread.removedAt !== undefined || archivedIds().has(sessionId)) return
    if (!pullsOn(project) || project.pausedAt !== undefined || project.archivedAt !== undefined) return
    if (snapshot.checksRollup === 'pending' || ctx.agents.get(sessionId)?.status === 'running') return
    if (Date.now() - Date.parse(snapshot.updatedAt) < QUIET_MS) return
    const seen = `${snapshot.updatedAt} ${snapshot.headSha} ${snapshot.checksRollup} ${snapshot.mergeability} ${snapshot.unresolvedThreads}`
    if (quietSeen.get(sessionId) === seen) return
    const forge = ctx.get('forge')
    const ref = prWatches.get(sessionId)?.ref
    if (forge === undefined || ref === undefined) return
    rounding.add(sessionId)
    try {
      const failed = snapshot.checksRollup === 'failure'
      const conflict = snapshot.mergeability === 'conflicting'
      let threads = []
      if (snapshot.unresolvedThreads > 0) {
        const review = await forge.readReview(ref, snapshot.headSha, AbortSignal.timeout(60_000))
        if (review.threads === undefined) throw new Error(`review threads not read: ${review.message ?? review.code}`)
        threads = review.threads.filter(unanswered)
      }
      if (!failed && !conflict && threads.length === 0) {
        quietSeen.set(sessionId, seen)
        if (pr.stuck !== undefined) {
          delete pr.stuck
          store.save()
        }
        return
      }
      if ((pr.rounds ?? 0) >= (pr.limit ?? 3)) {
        quietSeen.set(sessionId, seen)
        const stuck = failed ? 'checks' : conflict ? 'conflict' : 'review'
        if (pr.stuck !== stuck) {
          pr.stuck = stuck
          store.save()
        }
        return
      }
      const failing = (c) => c.state === 'failure' || c.state === 'cancelled'
      let checks = failed ? snapshot.checks.filter(failing) : []
      if (failed && (checks.length === 0 || snapshot.checksTruncated)) {
        const full = await forge.fetchChecks(ref, AbortSignal.timeout(60_000))
        if (full.checks !== undefined) checks = full.checks.filter(failing)
      }
      // A failed rollup with no check to name still says where to look (0005 p2#11).
      if (failed && checks.length === 0) checks = [{ name: 'checks', workflow: null, state: 'failure', url: `${pr.url}/checks` }]
      if (conflict) await quiet('git', ['-C', thread.worktree, 'fetch', 'origin', snapshot.baseBranch])
      // Looked again after the awaits: a merge, a pause or a reopen meanwhile sends nothing.
      if (thread.pr !== pr || pr.state !== 'open' || pr.round !== undefined || thread.state !== 'resolved' || project.pausedAt !== undefined) return
      const k = (pr.rounds ?? 0) + 1
      const ids = {}
      const listed = threads.map((t, i) => {
        ids[`R${i + 1}`] = t.id
        return {
          rid: `R${i + 1}`, path: t.path, line: (t.current ?? t.original)?.startLine,
          comments: t.comments.filter((c) => !c.pending).map((c) => ({ author: c.author?.login ?? 'ghost', body: c.body })),
        }
      })
      pr.rounds = k
      pr.round = { k, threads: ids, at: Date.now() }
      delete pr.stuck
      store.save()
      store.flush()
      const text = roundText({ url: pr.url, round: k, limit: pr.limit ?? 3, checks, base: conflict ? snapshot.baseBranch : undefined, threads: listed })
      try {
        await followupThread(sessionId, project, text, 'sensencajo-pr-feedback')
      } catch (error) {
        pr.rounds = k - 1
        delete pr.round
        store.save()
        throw error
      }
    } finally {
      rounding.delete(sessionId)
    }
  }

  /** A done round: push the fixes, answer each review thread it named, and hand the thread back resolved (0005 row 11). */
  async function finishRound(sessionId, summary) {
    const thread = store.data.threads[sessionId]
    const pr = thread.pr
    const round = pr.round
    delete pr.round
    thread.state = 'resolved'
    thread.resolvedAt = Date.now()
    store.save()
    // Merged or closed mid-round: nothing to push to (0005 p2#10).
    if (pr.state !== 'open') return
    try {
      await pushBranch(thread)
      const forge = ctx.get('forge')
      const ref = prWatches.get(sessionId)?.ref ?? forge?.changeRequestFromUrl(pr.url)
      const head = (await quiet('git', ['-C', thread.worktree, 'rev-parse', thread.branch])).stdout.trim()
      for (const [rid, text] of prReplies(summary)) {
        const id = round.threads[rid]
        if (id === undefined || forge === undefined || ref === undefined) continue
        // Not posted is not lost: the review thread stays unanswered, so the next round lists it again.
        const posted = await forge.writeReview(ref, { headSha: head, kind: 'reply', thread: id, body: `${REPLY_PREFIX}${thread.branch}): ${text}`, pending: false }, AbortSignal.timeout(60_000))
        if (!posted.ok) ctx.logger?.warn?.(`sensencajo: reply to ${id} on ${pr.url} not posted: ${posted.message}`)
      }
      delete pr.error
    } catch (error) {
      pr.error = String(error?.stderr || error?.message || error).trim().split('\n')[0]
    }
    store.save()
  }

  /** The owner's Fix again: one more round for a pull request whose rounds ran out (0005 row 12). */
  function fixAgain(sessionId) {
    const pr = threadOf(sessionId).pr
    if (pr?.state !== 'open') throw new Error(`thread ${sessionId} has no open pull request`)
    if (pr.stuck === undefined) throw new Error(`thread ${sessionId}'s pull request has rounds left`)
    pr.limit = (pr.rounds ?? 0) + 1
    delete pr.stuck
    quietSeen.delete(sessionId)
    store.save()
    return `thread ${sessionId}'s pull request gets one more round`
  }

  /** Archive a thread whose pull request merged, trying again each minute while DSH refuses (0005 p1#5). */
  const archiveRetries = new Map()
  function archiveMerged(sessionId) {
    clearTimeout(archiveRetries.get(sessionId))
    archiveRetries.delete(sessionId)
    archiveThread(sessionId, false, 'it is tried again in a minute').then(
      (text) => ctx.logger?.info?.(`sensencajo: pull request merged; ${text}`),
      (error) => {
        ctx.logger?.warn?.(`sensencajo: thread ${sessionId} not archived after its pull request merged: ${error?.message ?? error}`)
        if (store.data.threads[sessionId]?.pr?.state !== 'merged') return
        const timer = setTimeout(() => archiveMerged(sessionId), 60_000)
        timer.unref?.()
        archiveRetries.set(sessionId, timer)
      })
  }

  /** A thread's pr with the forge's latest checks, review and mergeability while it is watched (0005 P1). */
  function prState(sessionId, pr) {
    const watch = prWatches.get(sessionId)
    const snapshot = watch === undefined ? undefined : ctx.get('forge')?.latest(watch.ref)?.snapshot
    return snapshot === undefined ? pr : {
      ...pr, checks: snapshot.checksRollup, review: snapshot.reviewDecision, mergeability: snapshot.mergeability,
      mergeReady: snapshot.mergeReady, unresolved: snapshot.unresolvedThreads,
    }
  }

  // An opening a restart cut short is a failure the owner can retry (0005 p1#6); a round it cut short is dropped and its
  // thread resolved, so the next poll starts the next round (0005 p2#10).
  for (const thread of Object.values(store.data.threads)) {
    if (thread.pr?.state === 'opening') {
      thread.pr = { ...thread.pr, state: 'failed', error: 'DSH restarted while it was being opened' }
      store.save()
    }
    if (thread.pr?.round !== undefined) {
      delete thread.pr.round
      thread.state = 'resolved'
      thread.resolvedAt = Date.now()
      store.save()
    }
  }
  ctx.effect(() => {
    const timer = setInterval(() => { for (const wait of waits.values()) if (wait.next !== undefined) void wait.look(wait.next) }, 60000)
    timer.unref?.()
    return () => clearInterval(timer)
  }, 'sensencajo: pull request reports tried again')
  ctx.effect(() => () => {
    stopWatches()
    for (const timer of archiveRetries.values()) clearTimeout(timer)
    archiveRetries.clear()
  }, 'sensencajo: pull request watches')
  // A merge whose archive DSH refused before a stop is archived at the next start (0005 p1#5).
  ctx.inject(['workspaceRegistry'], () => {
    const archived = archivedIds()
    for (const [sessionId, thread] of Object.entries(store.data.threads)) {
      if (thread.pr?.state === 'merged' && thread.removedAt === undefined && !archived.has(sessionId)) archiveMerged(sessionId)
    }
  })
  /** Start every watch that is not running: open pull requests (0005 row 8) and the coordinators' waits (0038 row 5). */
  function watchStored() {
    for (const [sessionId, thread] of Object.entries(store.data.threads)) if (thread.pr?.state === 'open') watchPullRequest(sessionId)
    for (const [id, project] of Object.entries(store.data.projects)) for (const url of Object.keys(project.prWaits ?? {})) waitOn(id, url)
  }
  function stopWatches() {
    for (const watch of prWatches.values()) watch.stop?.()
    prWatches.clear()
    for (const wait of waits.values()) wait.end()
  }
  // Watched again once the forge is there; watches of a forge that went away went with it.
  ctx.inject(['forge'], () => {
    stopWatches()
    watchStored()
  })
  // At a DSH start the forge comes before the provider that reads its URLs (0042 p1#6).
  ctx.on('forge/providers-changed', watchStored)

  // Pull request waits (0038): each is followed until its pull request merges or closes, and the coordinator hears of every
  // settled change on the way, never the same state twice (0042).
  /** The forge's ref for a pull request URL, or undefined when it cannot read one. */
  function refOf(forge, url) {
    try {
      return url === '' ? undefined : forge.changeRequestFromUrl(url)
    } catch {
      return undefined
    }
  }
  /** Follow one stored wait through forge.watch; no model runs while it waits (0038 rows 2, 5). */
  function waitOn(projectId, url) {
    const forge = ctx.get('forge')
    const key = `${projectId} ${url}`
    if (forge === undefined || waits.has(key)) return
    const ref = refOf(forge, url)
    // No provider reads it yet, or no longer: kept for the next one (0042 p1#6).
    if (ref === undefined) return
    const wait = { busy: false, done: false }
    waits.set(key, wait)
    wait.end = () => {
      wait.done = true
      wait.stop?.()
      waits.delete(key)
    }
    // One look at a time. DSH polls a merged pull request no more, so no snapshot is skipped: the newest waits for the look
    // that runs, and one that failed is kept for the minute's check when no poll will bring it again (0042 p1#3).
    wait.look = async (snapshot) => {
      wait.next = snapshot
      if (wait.busy) return
      wait.busy = true
      try {
        while (wait.next !== undefined && !wait.done) {
          snapshot = wait.next
          wait.next = undefined
          await lookAtWait(projectId, url, ref, snapshot, wait)
        }
      } catch (error) {
        if (snapshot.state !== 'open') wait.next ??= snapshot
        ctx.logger?.warn?.(`sensencajo: pull request ${url} not reported to the coordinator, tried again at the next poll: ${error?.message ?? error}`)
      } finally {
        wait.busy = false
      }
    }
    const see = (update) => { if (update?.snapshot !== undefined && !wait.done) void wait.look(update.snapshot) }
    wait.stop = forge.watch(ref, see)
    // What another watcher already saw: DSH does not poll a merged pull request for a new one (0042 p1#8).
    see(forge.latest(ref))
    // A watch that reported from inside forge.watch stops now that its stop is known.
    if (wait.done) wait.stop?.()
  }
  function dropWait(projectId, url) {
    const project = store.data.projects[projectId]
    if (project?.prWaits?.[url] === undefined) return
    delete project.prWaits[url]
    if (Object.keys(project.prWaits).length === 0) delete project.prWaits
    store.save()
  }
  /** What a report tells of a pull request: only a change from `told` is news. While the host computes mergeability, the conflict told of the same commit stands (0042 p1#9). */
  const stateOf = (s, told) => [s.headSha, s.checksRollup, s.unresolvedThreads, s.reviewDecision,
    s.mergeability === 'unknown' ? (told?.startsWith(`${s.headSha} `) ?? false) && told.endsWith(' true') : s.mergeability === 'conflicting'].join(' ')
  /** The end of a merge's or close's report: the project's thread whose branch it was, unless it is gone or archived (0042 row 5). */
  function threadOfBranch(projectId, branch, then) {
    const archived = archivedIds()
    const [id] = Object.entries(store.data.threads).find(([key, t]) => t.projectId === projectId && branch !== undefined && t.branch === branch
      && t.removedAt === undefined && !archived.has(key)) ?? []
    return id === undefined ? '' : ` Its thread is ${branch} (${id})${then}`
  }
  /** Whether sensencajo sends this pull request's rounds to its thread itself (0005 row 9), so no one else has to (0054 p1#2). */
  const ownRounds = (project, url) => pullsOn(project) && Object.values(store.data.threads).some((t) => t.projectId === project.id && t.pr?.url === url)
  /** Whether a pull request has something its thread can settle, as in 0005 row 9 (0054 row 1). */
  const toFix = (s) => s.checksRollup === 'failure' || s.mergeability === 'conflicting' || (s.unresolvedThreads ?? 0) > 0
  /** Whether a pull request waits for nothing but its merge (0050 row 3). */
  const onlyMergeLeft = (s) => s.checksRollup === 'success' && (s.unresolvedThreads ?? 0) === 0 && s.mergeability !== 'conflicting' && s.reviewDecision !== 'changes_requested' && s.draft !== true
  /** Whether a thread will still speak up: it is starting, works, waits on what it started, or its last turn is unreported (0050 p1#2). */
  const busy = (id, t) => t.worktree === undefined || ctx.agents.get(id)?.status === 'running' || inFlight(id) > 0 || reviewing.has(id) || (newestTurn.get(id) ?? 0) > (t.lastReportedTurn ?? 0)
  /** Whether no thread of a project is busy and none is queued; a paused project is not idle, it is held. */
  function idle(project) {
    const archived = archivedIds()
    return project.pausedAt === undefined && !Object.values(store.data.queued ?? {}).some((entry) => entry.projectId === project.id)
      && !Object.entries(store.data.threads).some(([id, t]) => t.projectId === project.id && t.removedAt === undefined && !archived.has(id) && busy(id, t))
  }
  /** Look at one snapshot of a wait: report a merge, a close, a newly settled state or 2 hours unsettled (0038 row 2, 0042 rows 1-3). */
  async function lookAtWait(projectId, url, ref, snapshot, wait) {
    const project = store.data.projects[projectId]
    const entry = project?.prWaits?.[url]
    if (entry === undefined) return wait.end()
    // No one to tell: an archived project, no coordinator, or one archived in DSH, which drops what it is sent (0038 row 4, p1#5).
    const nobody = () => project.archivedAt !== undefined || project.coordinatorSessionId === undefined || archivedIds().has(project.coordinatorSessionId)
    if (nobody()) {
      dropWait(projectId, url)
      return wait.end()
    }
    const over = snapshot.state !== 'open'
    // Whose files it holds until it merges, for the next thread's start (0050 row 1).
    if (snapshot.headBranch !== undefined && entry.branch !== snapshot.headBranch) {
      entry.branch = snapshot.headBranch
      store.save()
    }
    const settled = snapshot.checksRollup !== 'pending' && Date.now() - Date.parse(snapshot.updatedAt) >= QUIET_MS
    // The 2 hours run only while it is not settled, so a commit pushed the next day starts its own (0042 row 3).
    if (!over && settled === (entry.since !== undefined)) {
      if (settled) delete entry.since
      else entry.since = entry.told === undefined ? entry.at : Date.now()
      store.save()
    }
    const state = stateOf(snapshot, entry.told)
    const why = snapshot.state === 'merged' ? 'was merged'
      : over ? 'was closed'
      : entry.told === state ? undefined
      : settled ? 'has settled'
      : entry.told !== '' && Date.now() - entry.since >= PR_WAIT_MS ? 'has not settled after 2 hours'
      : undefined
    if (why === undefined) return
    let failed = ''
    if (snapshot.checksRollup === 'failure') {
      const failing = (c) => c.state === 'failure' || c.state === 'cancelled'
      let checks = (snapshot.checks ?? []).filter(failing)
      if (checks.length === 0 || snapshot.checksTruncated) {
        // A forge that cannot list them leaves the snapshot's names, rather than holding the report (p1#3).
        const full = await ctx.get('forge')?.fetchChecks(ref, AbortSignal.timeout(60_000)).catch(() => undefined)
        if (full?.checks !== undefined) checks = full.checks.filter(failing)
      }
      const names = checks.map((c) => c.name)
      // A failure with no check to name says only 'failure' (0038 p1#7).
      if (names.length > 0) failed = ` (failed: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''})`
    }
    const head = (snapshot.headSha ?? '').slice(0, 7)
    // The merged work reaches every folder of the project before the coordinator hears of it (0046 row 4).
    const folders = snapshot.state === 'merged' ? await Promise.all(project.dirs.map((dir) => freshen(dir))) : []
    const text = `Pull request #${ref.number} (${url}) ${why}: checks ${snapshot.checksRollup}${failed}, ${snapshot.unresolvedThreads ?? 0} unresolved review threads, review ${snapshot.reviewDecision}, ${snapshot.mergeability}, head ${head}.`
      + (over ? threadOfBranch(projectId, snapshot.headBranch, snapshot.state === 'merged' ? '. Archive it once nothing more is asked of it.' : '.') : ' Still watching: you hear of its next change once it settles, and when it merges or closes.')
      + folders.map(({ line }) => (line === undefined ? '' : ` ${line}`)).join('')
      + (settled && !over && onlyMergeLeft(snapshot) && idle(project)
        ? ' No thread is running. When an item is ready that shares no files with this pull request, start it now; otherwise tell the owner what waits for the merge.' : '')
      + (settled && !over && toFix(snapshot) && !ownRounds(project, url) ? threadOfBranch(projectId, snapshot.headBranch, ': pass this on to it now, unsorted, unless you have a reason to hold it.') : '')
    // Looked again after the await: a wait dropped or reported meanwhile sends nothing, and the coordinator is the current one.
    if (wait.done) return
    if (project.prWaits?.[url] !== entry) return wait.end()
    if (nobody()) {
      dropWait(projectId, url)
      return wait.end()
    }
    const resolved = await ctx.get('sessionController')?.resolveAgent(project.coordinatorSessionId)
    if (resolved?.agent === undefined) throw resolved?.error ?? new Error('it could not be resolved')
    joinTurn(project, resolved.agent, userMessage(text, 'sensencajo-pr-wait'))
    // An ended wait's store is an old copy: writing it could undo the next instance's (0042 p1#7).
    if (wait.done) return
    if (over) {
      dropWait(projectId, url)
      return wait.end()
    }
    // '' after a late report: told once until a settled state is, and the next settled state always is (0042 p1#4).
    entry.told = settled ? state : ''
    store.save()
  }

  /** What DSH's archive cleanup did with the thread's worktree, waiting up to 10 s for it to settle. */
  async function cleanupReport(sessionId, thread) {
    const worktrees = ctx.get('worktrees')
    let cleanup = await worktrees?.cleanupOf(sessionId, null) ?? null
    if (cleanup?.status === 'scheduled') {
      let timer
      const timeout = new Promise((resolve) => { timer = setTimeout(resolve, 10_000, 'timeout') })
      cleanup = await Promise.race([worktrees.cleanupOf(sessionId, cleanup.revision), timeout]).finally(() => clearTimeout(timer))
      if (cleanup === 'timeout') return 'worktree cleanup still running'
    }
    // With retainOnArchive on, or without archive cleanup, DSH registers no attempt and keeps every checkout.
    if (cleanup === null) {
      return existsSync(thread.worktree) ? `worktree kept at ${thread.worktree}; DSH did not try to remove it (retainOnArchive is on, or archive cleanup is unavailable)` : 'no worktree to reclaim'
    }
    if (cleanup.status === 'removed') return 'worktree removed'
    if (cleanup.status === 'failed') return `worktree cleanup failed; branch ${thread.branch} kept`
    let why
    try {
      const { stdout } = await git('git', ['-C', thread.worktree, 'status', '--porcelain'], { timeout: 5000 })
      why = stdout.trim() === '' ? 'it has no uncommitted changes; DSH kept it for another reason, such as another session using it or a locked worktree' : 'it has uncommitted changes'
    } catch {
      why = 'its status could not be read'
    }
    return `worktree kept at ${thread.worktree}; ${why}`
  }

  async function run(agent, command) {
    switch (command.action) {
      case 'thread': {
        const { action, start, ...args } = command
        const text = await startThread(agent, args, start, 'command')
        const warning = budgetWarning(command.projectId)
        return warning === undefined ? text : `${text.replace(/\.$/, '')}; ${warning}`
      }
      case 'thread-resolve': return resolveThread(command.sessionId)
      case 'thread-archive': return archiveThread(command.sessionId, command.stop)
      case 'project-coordinator': return createCoordinator(agent, command)
      case 'project-edit': return (await editProject(command)).text
      case 'memory-set': return setMemory(projectOf(command.projectId), command.text)
      case 'memory-append': return appendMemory(projectOf(command.projectId), command.text, command.topic)
      case 'rules-set': return setRules(projectOf(command.projectId), command.text)
      case 'project-add': return (await addProject(command)).text
      case 'project-list': return listProjects()
      case 'project-rm': return removeProject(command.id)
      case 'project-archive': return archiveProject(command.id, command.archived, command.stop)
      case 'project-pause': return command.paused ? pauseProject(command.id) : resumeProject(command.id)
      case 'project-rollover': return startRollover(command.id, 'owner')
      default:
        if (command.error === undefined) return command.usage
        throw new Error(`${command.error}\n${command.usage}`)
    }
  }

  /** One read of everything the panel shows; live fields come from the agent registry and token meter. */
  function panelState() {
    const label = (s) => (s?.model ? `${s.provider}/${s.model}${s.reasoningEffort ? ` · ${s.reasoningEffort}` : ''}` : undefined)
    /** What the registry and token meter say about one session right now; `stored` is its model while it is not loaded. */
    // A live model on its default effort shows the stored selection, which names that default (0020 row 13).
    const shownModel = (live, stored) => live !== undefined && !live.reasoningEffort && stored?.provider === live.provider && stored?.model === live.model
      ? stored : live ?? stored
    const liveFields = (sessionId, stored) => {
      const agent = ctx.agents.get(sessionId)
      const pressure = agent === undefined ? undefined : ctx.get('tokenMeter')?.contextPressure(agent.session)
      return {
        state: agent?.status === 'running' ? 'working' : 'idle',
        live: agent !== undefined,
        model: label(shownModel(agent?.model.current(), stored)),
        // Before a session's first turn the meter has no counts yet.
        tokens: Number.isFinite(pressure?.pressureTokens) && Number.isFinite(pressure?.contextWindow)
          ? { used: pressure.pressureTokens, window: pressure.contextWindow } : undefined,
      }
    }
    /**
     * The coordinator's tokens: DSH's meter while it is loaded, else its newest call's (0027 row 1); amber at the
     * rollover threshold (0027 p1#2).
     */
    const coordinatorRow = (p, row) => {
      const tokens = row.tokens ?? (p.coordinatorContext === undefined ? undefined : { used: p.coordinatorContext })
      const limit = store.data.defaults.rolloverTokens ?? 150000
      return {
        ...row, tokens,
        ...(p.coordinatorContext === undefined ? {} : { context: p.coordinatorContext }),
        // When its last turn ended since this start, for 'Idle <ago>' (0028 p1#5).
        ...(turnEnded.has(row.sessionId) ? { lastTurnAt: turnEnded.get(row.sessionId) } : {}),
        // The stored figure first, as the automatic rollover reads it (0027 row 5).
        contextHigh: limit > 0 && (p.coordinatorContext ?? tokens?.used ?? 0) >= limit,
      }
    }
    /** { total, cachedShare } and { cost } or { unpriced } over ledgers; undefined while nothing was spent (0006 rows 6, 8). */
    const usageOf = (...ledgers) => {
      const summary = usageSummary(...ledgers)
      return summary && { ...summary, ...usageCost(store.data.defaults.prices, ...ledgers) }
    }
    const archived = archivedIds()
    const named = threadNames()
    const threads = Object.entries(store.data.threads).filter(([, thread]) => thread.removedAt === undefined).map(([sessionId, thread]) => ({
      sessionId,
      projectId: thread.projectId,
      // For the opened row's 'no check command set' (0028 p2#4).
      dir: thread.dir,
      branch: thread.branch,
      worktree: thread.worktree,
      // Model-written text names other threads by their tasks, as a report does (0028 row 55).
      ...taskFields(thread, (text) => named(text, sessionId)),
      createdAt: thread.createdAt,
      ...(thread.check === undefined ? {} : { check: thread.check }),
      ...(thread.lastStatus === undefined ? {} : { lastStatus: thread.lastStatus, lastReportAt: thread.lastReportAt }),
      // For the opened row (0028 p1#4).
      ...(thread.lastReport === undefined ? {} : { lastReport: named(thread.lastReport, sessionId), turn: thread.lastReportedTurn }),
      ...(thread.contract === undefined ? {} : {
        criteria: thread.contract.criteria.map((c) => ({ id: c.id, text: named(c.text, sessionId), named: thread.lastNamed?.includes(c.id) ?? false, ...(c.by === undefined ? {} : { by: c.by }) })),
      }),
      ...(liveSteps.has(sessionId) ? { step: liveSteps.get(sessionId) } : {}),
      // Nothing is owed by a thread already closed.
      reviewOwed: !archived.has(sessionId) && thread.state !== 'resolved' && reviewOwed(thread),
      ...(thread.review === undefined ? {} : { review: thread.review }),
      ...(thread.pr === undefined ? {} : { pr: prState(sessionId, thread.pr) }),
      ...(thread.usage === undefined ? {} : { usage: usageOf(thread.usage) }),
      // Linked by branch, as the owner reads them (0020 row 10).
      ...(thread.escalatedFrom === undefined ? {} : { escalatedFrom: store.data.threads[thread.escalatedFrom]?.branch }),
      ...(thread.escalatedTo === undefined ? {} : { escalatedTo: store.data.threads[thread.escalatedTo]?.branch }),
      ...liveFields(sessionId, thread.selection),
      // Archived is DSH's archive set (0004 row 3); resolved is stored. The disk says whether DSH kept the worktree.
      ...(archived.has(sessionId) ? { state: 'archived', worktreeKept: existsSync(thread.worktree) }
        : thread.state === 'resolved' ? { state: 'resolved' } : {}),
    }))
    const projects = Object.values(store.data.projects).map((p) => ({
      id: p.id,
      name: p.name,
      dirs: p.dirs,
      checks: p.checks ?? {}, checkFiles: p.checkFiles ?? {}, reviewSkip: p.reviewSkip ?? {},
      // How many pull requests sensencajo watches for the coordinator (0041 row 6).
      prWaits: Object.keys(p.prWaits ?? {}).length,
      // Each named thread as its task, never its session id (0040 row 11).
      ruleProposals: (p.ruleProposals ?? []).map(({ id, rule, why, at, threads, for: reader }) => ({ id, rule: named(rule), why: named(why), at, ...(reader === undefined ? {} : { for: reader }), tasks: threads.map((t) => named(nameOf(store.data.threads[t]))).filter((task) => task) })),
      preset: p.preset,
      model: label(p.threadDefaults),
      memory: p.memory,
      rules: polledRules(p),
      reviewRules: p.reviewRules ?? '',
      home: homeOf(p),
      ...(p.archivedAt === undefined ? {} : { archivedAt: p.archivedAt }),
      ...(p.pausedAt === undefined ? {} : { pausedAt: p.pausedAt, pauseReason: p.pauseReason }),
      ...(p.rollover === undefined ? {} : { rollover: p.rollover }),
      stats: p.stats ?? {},
      threadModel: { provider: p.threadDefaults.provider, model: p.threadDefaults.model, effort: p.threadDefaults.reasoningEffort ?? '' },
      coordinatorModel: { provider: p.coordinatorDefaults?.provider ?? '', model: p.coordinatorDefaults?.model ?? '', effort: p.coordinatorDefaults?.reasoningEffort ?? '' },
      coordinatorPreset: p.coordinatorDefaults?.preset ?? '',
      reviewerModel: { provider: p.reviewerDefaults?.provider ?? '', model: p.reviewerDefaults?.model ?? '', effort: p.reviewerDefaults?.reasoningEffort ?? '' },
      coordinator: p.coordinatorSessionId === undefined ? undefined
        : coordinatorRow(p, { sessionId: p.coordinatorSessionId, usage: usageOf(p.coordinatorUsage), ...liveFields(p.coordinatorSessionId) }),
      // The coordinator and every thread not removed, archived ones included even where the card hides them (0018),
      // so archiving never lowers a project's spend (0006 row 6).
      usage: usageOf(p.coordinatorUsage, ...Object.values(store.data.threads)
        .filter((t) => t.projectId === p.id && t.removedAt === undefined).map((t) => t.usage)),
      threads: threads.filter((t) => t.projectId === p.id).sort((a, b) => b.createdAt - a.createdAt),
      queued: Object.entries(store.data.queued ?? {}).filter(([, e]) => e.projectId === p.id)
        .map(([id, e]) => ({ id, ...taskFields(e.args, named), startsAt: e.startsAt, model: e.model, factor: e.factor }))
        .sort((a, b) => (a.startsAt ?? '~').localeCompare(b.startsAt ?? '~')),
      maxOpenThreads: openThreadCap(cfg),
      budget: p.budget ?? {},
      ...(p.maxThreadsPerDay === undefined ? {} : { maxThreadsPerDay: p.maxThreadsPerDay }),
      pauseAtBudget: p.pauseAtBudget === true,
      pullRequests: p.pullRequests === true,
      // Priced only when there is a budget to hold it against (0019 row 4).
      ...(p.budget === undefined ? {} : { spend: projectSpend(p) }),
      // For the charts, priced with or without a budget (0028 row 22).
      days: lastDays(p),
      todayCost: projectSpend(p).today.cost,
      coordinatorToday: pricedCost(storedPrices(), p.coordinatorSpend?.[periodDays(Date.now()).today]).cost,
      contextHistory: p.contextHistory ?? [],
    }))
    // Left out of the JSON when undefined.
    return { refreshMs: cfg.refreshMs, defaults: { ...globalDefaults(), coordinatorHiddenTools: hiddenTools() }, forge: ctx.get('forge') !== undefined, subagentModels: subagentModels(), projects }
  }

  /**
   * Whose row each session belongs under in the sidebar, for dsh-hookah-ui's `sessionOwners` (0044 rows 1-2): DSH's own
   * parent only says who created a session, so it is wrong after a rollover and missing for a thread the panel started.
   */
  function sessionOwners() {
    const archived = archivedIds()
    const owners = {}
    for (const { coordinatorSessionId: id } of Object.values(store.data.projects)) if (id !== undefined) owners[id] = id
    for (const [sessionId, thread] of Object.entries(store.data.threads)) {
      // Without a coordinator it is undefined, so the JSON leaves the thread out.
      if (thread.removedAt === undefined && !archived.has(sessionId)) owners[sessionId] = store.data.projects[thread.projectId]?.coordinatorSessionId
    }
    return owners
  }

  const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

  /** Every model the live catalog lists, so the client never hardcodes provider or model ids. */
  /** The open pull requests of a project's repositories that the signed-in user authored or is asked to review (0005 row 16). */
  /** Whose session this is, for the way back in DSH's session header (0029 row 3). */
  function sessionRoute(request) {
    const id = new URL(request.url).searchParams.get('id')
    const [owner, key] = rootOwner(id) ?? []
    const project = key === 'usage' ? store.data.projects[owner.projectId] : owner
    if (project === undefined) return json({ error: 'not a sensencajo session' }, 404)
    return json({ projectId: project.id, name: project.name, kind: key === 'usage' ? 'thread' : 'coordinator' })
  }

  async function pullsRoute(request) {
    const forge = ctx.get('forge')
    const id = new URL(request.url).searchParams.get('project')
    const project = store.data.projects[id]
    if (forge === undefined) return json({ error: "pull requests need DSH's Change requests & worktrees plugin" }, 503)
    if (project === undefined) return json({ error: `unknown project ${id}` }, 404)
    const repos = new Map()
    for (const slug of project.repos ?? []) {
      const [owner, name] = slug.split('/')
      if (owner && name) repos.set(`github.com/${owner}/${name}`, { forge: 'github', host: 'github.com', owner, name })
    }
    if (repos.size === 0) {
      for (const dir of project.dirs) {
        const origin = await quiet('git', ['-C', dir, 'remote', 'get-url', 'origin']).then((r) => r.stdout.trim(), () => undefined)
        const found = origin === undefined ? undefined : forge.repositoryFromRemote(origin)
        if (found !== undefined) repos.set(`${found.host}/${found.owner}/${found.name}`, found)
      }
    }
    const named = threadNames()
    const threads = new Map(Object.entries(store.data.threads)
      .filter(([, t]) => t.projectId === project.id && t.pr?.url !== undefined).map(([sessionId, t]) => [t.pr.url, { sessionId, task: named(nameOf(t)) }]))
    const items = new Map()
    const errors = []
    await Promise.all([...repos.values()].flatMap((repo) => ['authored', 'review-requested'].map(async (filter) => {
      const query = { host: repo.host, filter, repository: { owner: repo.owner, name: repo.name }, limit: 20, state: 'open', order: 'updated', author: null }
      const list = await forge.listForViewer(repo.forge, query, AbortSignal.timeout(30_000)).catch((error) => ({ message: error?.message ?? String(error) }))
      if (list.items === undefined) {
        errors.push(`${repo.owner}/${repo.name}: ${String(list.message ?? list.code).split('\n')[0]}`)
        return
      }
      for (const item of list.items) items.set(item.url, item)
    })))
    return json({
      items: [...items.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).map((item) => ({
        number: item.ref.number, url: item.url, title: item.title, author: item.author?.login ?? null, draft: item.draft,
        checks: item.checksRollup, review: item.reviewDecision, ...(threads.has(item.url) ? { thread: threads.get(item.url) } : {}),
      })),
      ...(errors.length > 0 ? { errors: errors.sort() } : {}),
    })
  }

  async function modelsRoute() {
    const controller = ctx.get('modelController')
    if (controller === undefined) return json({ error: 'no model catalog is available' }, 503)
    try {
      const catalog = await controller.catalog()
      // Each model's efforts, for the ladder's Effort select (0020 row 5).
      return json(catalog.groups.flatMap((g) => g.models.map((m) => ({ provider: g.id, model: m.id, efforts: m.reasoning?.efforts?.map((e) => e.id) ?? [] }))))
    } catch (error) {
      return json({ error: `the model catalog failed: ${error?.message ?? error}` }, 503)
    }
  }

  async function presetsRoute() {
    const presets = ctx.get('agentPresets')
    if (presets === undefined) return json({ error: 'no preset registry is available' }, 503)
    const rows = await presets.list()
    return json(rows.filter((p) => p.broken === undefined).map((p) => ({ id: p.id, name: p.name ?? p.id })))
  }

  const EDITABLE = {
    memory: 'string', preset: 'string', dirs: 'array',
    provider: 'string', model: 'string', effort: 'string',
    coordinatorProvider: 'string', coordinatorModel: 'string', coordinatorEffort: 'string', coordinatorPreset: 'string',
    reviewerProvider: 'string', reviewerModel: 'string', reviewerEffort: 'string',
    checks: 'object', checkFiles: 'globs', reviewSkip: 'globs', budget: 'budget', rules: 'string', reviewRules: 'string',
    // Checked by editProject, which names the values each takes.
    maxThreadsPerDay: 'any', pauseAtBudget: 'any', pullRequests: 'any',
  }

  /** `{ id, changes }` from the settings modal, as editProject options; throws on any other shape. */
  function editRequest(body) {
    if (typeof body?.id !== 'string' || typeof body.changes !== 'object' || body.changes === null) throw new Error('body must be { id, changes }')
    for (const [key, value] of Object.entries(body.changes)) {
      const type = EDITABLE[key]
      if (type === undefined) throw new Error(`unknown change ${key}`)
      const record = typeof value === 'object' && value !== null && !Array.isArray(value)
      const ok = type === 'any' ? true : type === 'array' ? Array.isArray(value) && value.every((v) => typeof v === 'string')
        : type === 'object' || type === 'globs' ? record && Object.values(value).every((v) => typeof v === 'string')
          : type === 'budget' ? record
            : typeof value === type
      if (!ok) throw new Error(`${key} must be ${type === 'array' ? 'a list of paths' : type === 'object' ? 'an object of commands' : type === 'globs' ? 'an object of comma-separated globs' : type === 'budget' ? '{ daily?, weekly? }' : 'a string'}`)
    }
    return { id: body.id, options: body.changes }
  }

  /** `{ projectId, dir?, task }` from the panel's New thread dialog; throws on any other shape or a blank task. */
  function threadRequest(body) {
    if (typeof body?.projectId !== 'string' || (body.dir !== undefined && typeof body.dir !== 'string') || typeof body.task !== 'string') {
      throw new Error('body must be { projectId, dir?, task }')
    }
    if (body.task.trim() === '') throw new Error('task must not be empty')
    return { projectId: body.projectId, dir: body.dir, task: body.task.trim() }
  }

  /** `{ name, dirs }` from the panel's Add project dialog; throws on any other shape. */
  function projectRequest(body) {
    if (typeof body?.name !== 'string' || !Array.isArray(body.dirs) || !body.dirs.every((d) => typeof d === 'string')) {
      throw new Error('body must be { name, dirs }')
    }
    return { name: body.name.trim(), dirs: body.dirs, options: {} }
  }

  /** `{ sessionId }` from the panel's Resolve button. */
  function resolveRequest(body) {
    if (typeof body?.sessionId !== 'string') throw new Error('body must be { sessionId }')
    return body.sessionId
  }

  /** `{ sessionId, stop? }` from the panel's Archive and Stop and archive buttons. */
  function archiveRequest(body) {
    if (typeof body?.sessionId !== 'string' || (body.stop !== undefined && typeof body.stop !== 'boolean')) throw new Error('body must be { sessionId, stop? }')
    return body
  }

  /** `{ projectId, archived, stop? }` from the panel's Archive, Stop and archive, and Unarchive. */
  function projectArchiveRequest(body) {
    if (typeof body?.projectId !== 'string' || typeof body.archived !== 'boolean' || (body.stop !== undefined && typeof body.stop !== 'boolean')) {
      throw new Error('body must be { projectId, archived, stop? }')
    }
    return body
  }

  /** What the panel calls a thread or a queued start: its title, else its task (0045 row 3). */
  const nameOf = (thread) => thread?.title ?? thread?.task
  /** Its name as task, and its whole task beside a title, for the tooltip; `named` words the ids in both. */
  const taskFields = (thread, named) => ({ task: named(nameOf(thread)), ...(thread.title === undefined ? {} : { fullTask: named(thread.task) }) })

  /**
   * Text a model wrote, for the panel: each stored thread's worktree path, branch and session id in it reads as that
   * thread's task in quotes, except the ids of `self`, which the panel's scrub words itself (0040 row 18, 0028 p0#51).
   * One pass, longest id first, so sensencajo/x-1 is never replaced inside sensencajo/x-12.
   */
  function threadNames() {
    const names = new Map()
    for (const [sessionId, thread] of Object.entries(store.data.threads)) {
      for (const id of [thread.worktree, thread.branch, sessionId]) if (id && !names.has(id)) names.set(id, sessionId)
    }
    if (names.size === 0) return (text) => text
    const pattern = new RegExp([...names.keys()].sort((a, b) => b.length - a.length).map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')
    // A quoted task may itself name a thread: its ids read 'a thread' (0028 row 55).
    const quoted = new Map(Object.entries(store.data.threads).map(([sessionId, thread]) => {
      const task = (nameOf(thread) ?? '').replace(pattern, 'a thread')
      return [sessionId, `"${task.length > 40 ? `${task.slice(0, 39)}…` : task}"`]
    }))
    return (text, self) => text?.replace(pattern, (id) => (names.get(id) === self ? id : quoted.get(names.get(id))))
  }

  function projectIdRequest(body) {
    if (typeof body?.projectId !== 'string') throw new Error('body must be { projectId }')
    return body.projectId
  }

  const BODY_LIMIT = 64 * 1024

  /**
   * An owner-only JSON POST route around `act(body)`, which answers { text, warning? } or throws a 400.
   * The Connection has already refused cross-site requests.
   */
  const jsonPost = (act) => async (req, res, peer) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST')
      return send(405, { error: 'POST only' })
    }
    if (peer?.principal?.kind !== 'owner') return send(403, { error: 'owner access required' })
    if (String(req.headers['content-type']).split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return send(415, { error: 'content-type must be application/json' })
    }
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > BODY_LIMIT) return send(413, { error: 'request body is too large' })
      chunks.push(chunk)
    }
    try {
      const { text, warning } = await act(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      send(200, { ok: true, text, ...(warning === undefined ? {} : { warning }) })
    } catch (error) {
      send(400, { error: error?.message ?? String(error) })
    }
  }

  ctx.inject(['webServer'], (ctx) => {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: '/sensencajo/state',
      resource: async () => json(panelState()),
    }), 'sensencajo: state route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/owners', resource: async () => json({ refreshMs: cfg.refreshMs, owners: sessionOwners() }),
    }), 'sensencajo: owners route')
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/sensencajo/session', resource: sessionRoute }), 'sensencajo: session route')
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/sensencajo/models', resource: modelsRoute }), 'sensencajo: models route')
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/sensencajo/pulls', resource: pullsRoute }), 'sensencajo: pull requests route')
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/sensencajo/presets', resource: presetsRoute }), 'sensencajo: presets route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/project', auth: 'required', handler: jsonPost((body) => editProject(editRequest(body))),
    }), 'sensencajo: project route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/defaults', auth: 'required', handler: jsonPost(async (body) => ({ text: await setDefaults(body?.changes) })),
    }), 'sensencajo: defaults route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/thread', auth: 'required', handler: jsonPost(async (body) => {
        const request = threadRequest(body)
        return { text: await spawnThread(undefined, request), warning: budgetWarning(request.projectId) }
      }),
    }), 'sensencajo: thread route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/queued/cancel', auth: 'required', handler: jsonPost(async (body) => {
        const id = body?.id
        const entry = typeof id === 'string' ? store.data.queued?.[id] : undefined
        if (entry === undefined) throw new Error(`unknown queued start ${id}`)
        const text = cancelQueued(id)
        // The coordinator queued it and waits for it to start (0025 p2#4).
        const project = store.data.projects[entry.projectId]
        if (entry.by === 'tool' && project !== undefined) {
          tellCoordinator(project, `the owner cancelled queued ${id}; it will not start. Its task: ${entry.args.task.slice(0, 200)}`, 'queued')
        }
        return { text }
      }),
    }), 'sensencajo: queued cancel route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/projects', auth: 'required', handler: jsonPost((body) => addProject(projectRequest(body))),
    }), 'sensencajo: projects route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/thread/resolve', auth: 'required', handler: jsonPost(async (body) => ({ text: resolveThread(resolveRequest(body)) })),
    }), 'sensencajo: thread resolve route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/thread/pr', auth: 'required', handler: jsonPost(async (body) => ({ text: await retryPullRequest(resolveRequest(body)) })),
    }), 'sensencajo: thread pull request route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/thread/pr/again', auth: 'required', handler: jsonPost(async (body) => ({ text: fixAgain(resolveRequest(body)) })),
    }), 'sensencajo: thread pull request round route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/project/archive', auth: 'required',
      handler: jsonPost(async (body) => { const { projectId, archived, stop } = projectArchiveRequest(body); return { text: await archiveProject(projectId, archived, stop === true) } }),
    }), 'sensencajo: project archive route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/project/pause', auth: 'required',
      handler: jsonPost(async (body) => {
        if (typeof body?.projectId !== 'string' || typeof body.paused !== 'boolean') throw new Error('body must be { projectId, paused }')
        return { text: body.paused ? pauseProject(body.projectId) : await resumeProject(body.projectId) }
      }),
    }), 'sensencajo: project pause route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/project/rollover', auth: 'required',
      handler: jsonPost(async (body) => ({ text: await startRollover(projectIdRequest(body), 'owner') })),
    }), 'sensencajo: project rollover route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/rule', auth: 'required',
      handler: jsonPost(async (body) => ({ text: answerRule(body) })),
    }), 'sensencajo: rule route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/project/delete', auth: 'required',
      handler: jsonPost(async (body) => ({ text: removeProject(projectIdRequest(body)) })),
    }), 'sensencajo: project delete route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/project/coordinator', auth: 'required',
      handler: jsonPost(async (body) => ({ text: await createCoordinator(undefined, { id: projectIdRequest(body), options: {} }) })),
    }), 'sensencajo: project coordinator route')
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/sensencajo/thread/archive', auth: 'required',
      handler: jsonPost(async (body) => { const { sessionId, stop } = archiveRequest(body); return { text: await archiveThread(sessionId, stop === true) } }),
    }), 'sensencajo: thread archive route')
  })

  ctx.inject(['commands'], (ctx) => {
    ctx.effect(() => ctx.commands.register({
      name: 'sensencajo',
      description: 'Manage sensencajo projects, coordinators and project memory, and spawn, resolve and archive worktree threads',
      input: { hint: 'project add|list|edit|rm|archive|unarchive|pause|resume|rollover|coordinator …, thread <projectId> <task>, thread resolve|archive <sessionId>, memory set|append <projectId> <text>, rules set <projectId> <text>' },
      handler: async ({ agent, rawInput }) => {
        try {
          return { kind: 'success', text: await run(agent, parseCommand(rawInput)) }
        } catch (error) {
          return { kind: 'error', text: `sensencajo: ${error?.message ?? error}` }
        }
      },
    }), 'sensencajo: command')
  })
}
