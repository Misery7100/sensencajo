import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import { COORDINATOR_HIDDEN_TOOLS, GITHUB_WRITE_TOOLS, apply } from '../index.js'
import { CRITERIA, isNews, tmp, wait, fakeCtx } from './helpers.js'
// Threads lose session_send_message and rtk_run (0023 row 1) and GitHub's MCP write tools (0005 row 2).
const THREAD_DENY = ['session_send_message', 'rtk_run', ...GITHUB_WRITE_TOOLS]

test('coordinator: created per project, spawns threads by tool, woken once per thread turn', async () => {
  const root = tmp()
  const api = tmp()
  const web = tmp()
  let command
  let route
  const created = []
  const live = new Map()
  const resolved = []
  const infos = []
  const registered = []
  const reads = []
  const denied = []
  // Prompt sections registered through each agent's own scope (0015 rows 1, 3).
  const sections = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId,
      status: 'idle',
      session: { id: sessionId },
      model: { current: () => undefined, select: (selection) => { agent.recorded = selection } },
      followups: [],
      storedAtWake: [],
      steer(m) { this.followup(m) },
      followup(m) {
        this.followups.push(m)
        try { this.storedAtWake.push(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads) } catch {}
      },
      ctx: {
        effect: (fn) => fn(),
        inject: (names, fn) => {
          assert.deepEqual(names, ['systemPrompt'])
          fn({ systemPrompt: { section: (section) => sections.push([sessionId, section]) } })
          return { dispose: () => {} }
        },
        tools: {
          register: (tool) => { (tool.name === 'sensencajo_memory_read' ? reads : registered).push([sessionId, tool]); return () => {} },
          restrict: (filter) => { denied.push([sessionId, filter.deny]); return () => {} },
        },
      },
    }
    live.set(sessionId, agent)
    return agent
  }
  const logs = new Map()
  let defaultsRoute
  let projectRoute
  let jobsOf = () => []
  let subagentSetting
  const ctx = fakeCtx({
    get subagentModelSelection() { return subagentSetting },
    // 0041 row 1: a background job in flight holds a working turn.
    jobs: { list: (caller) => jobsOf().map((job) => ({ owner: caller, ...job })) },
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { if (r.path === '/sensencajo/state') route = r; if (r.path === '/sensencajo/defaults') defaultsRoute = r; if (r.path === '/sensencajo/project') projectRoute = r; return () => {} } },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm1' }, { id: 'm2', reasoning: { efforts: [{ id: 'high' }] } }] }] }) },
    tools: {},
    agents: {
      create: async (options) => {
        created.push(options)
        const agent = newAgent(options.sessionId)
        await options.setup?.({}, agent)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: {
      resolveAgent: async (id) => { resolved.push(id); return { agent: live.get(id) ?? newAgent(id) } },
      // Session logs by id, one record a page read backward from the end, so paging is exercised (0031 row 5).
      events: async ({ address, beforeSeq }) => {
        const all = logs.get(address.childSessionId ?? address.sessionId) ?? []
        const end = beforeSeq === undefined ? all.length : all.findIndex((r) => r.event.seq >= beforeSeq)
        return { records: all.slice(Math.max(0, end - 1), end), hasMore: end > 1 }
      },
    },
    agentPresets: { resolve: async (id) => ({ id: id ?? 'default' }), mount: async () => {} },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'c'.repeat(40), repositoryRoot: api }) },
  })
  ctx.logger.info = (line) => infos.push(line)
  apply(ctx, { root, wakeSummaryChars: 50 })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Shop ${api} ${web} preset=implement`)).kind, 'success')

  // No coordinator: a thread's turn ends without any wake, and the skip is logged once.
  const lone = (await run('thread shop scaffold')).text.split(' ')[1]
  const end = (sessionId, turn) => ctx.listeners['session/event']({ id: sessionId }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
  await end(lone, 1)
  await end(lone, 2)
  await wait(0)
  assert.deepEqual(resolved, [])
  assert.equal(infos.length, 1)
  assert.match(infos[0], /shop has no coordinator/)

  // Create: in the project home (0013 row 4), on its own preset, not the project's thread preset; a concurrent or later call creates nothing.
  const [made, raced] = await Promise.all([run('project coordinator shop preset=plan'), run('project coordinator shop')])
  assert.equal(made.kind, 'success', made.text)
  assert.match(raced.text, /already has coordinator/)
  const coordinator = created.at(-1)
  const shopHome = realpathSync(join(root, 'projects', 'shop'))
  assert.equal(created.filter((o) => o.meta.parentSession === 'user' && o.meta.cwd === shopHome && o.meta.agentPreset === 'plan').length, 1)
  assert.deepEqual(coordinator.meta, { cwd: shopHome, parentSession: 'user', agentPreset: 'plan' })
  assert.match(made.text, new RegExp(`created for project shop in ${shopHome};`))
  assert.match((await run('project coordinator shop model=x')).text, /already has coordinator .*; model not applied$/)
  assert.equal(created.at(-1), coordinator)
  assert.deepEqual(registered.map(([id, tool]) => [id, tool.name]), [[coordinator.sessionId, 'sensencajo_spawn_thread'], [coordinator.sessionId, 'sensencajo_memory_append'], [coordinator.sessionId, 'sensencajo_memory_rewrite'], [coordinator.sessionId, 'sensencajo_message_thread'], [coordinator.sessionId, 'sensencajo_close_thread'], [coordinator.sessionId, 'sensencajo_checklist'], [coordinator.sessionId, 'sensencajo_review_brief'], [coordinator.sessionId, 'sensencajo_review_record'], [coordinator.sessionId, 'sensencajo_watch_pull_request'], [coordinator.sessionId, 'sensencajo_propose_rule']], 'only the coordinator gets the tools')
  // 0022 row 20: the coordinator's checklists, each its section of design §5.5 verbatim.
  const checklist = registered.find(([, t]) => t.name === 'sensencajo_checklist')[1]
  assert.deepEqual(checklist.parameters.properties.type.enum, ['bug', 'feature', 'refactor', 'migration', 'performance', 'security'])
  const design = readFileSync(new URL('../.telltale/specs/0022-thread-contract-as-data/design.md', import.meta.url), 'utf8')
  const lists = design.slice(design.indexOf('# Before you write criteria\n')).split('\n```')[0].split(/\n(?=## )/).slice(1).map((x) => x.trim())
  // 0043 row 17 rewrites the security list's last item.
  const rewritten = 'never as a reminder in prose.'
  assert.ok(lists.at(-1).endsWith(rewritten))
  lists[lists.length - 1] = `${lists.at(-1).slice(0, -1)}; one that must hold for any input says 'for every X, Y', and its test generates the inputs.`
  assert.deepEqual(await Promise.all(checklist.parameters.properties.type.enum.map((type) => checklist.execute({ type }))), lists)
  assert.match(lists[0], /^## Bug fix\n1\. Reproduce it first/)
  for (const type of ['chore', 'constructor', undefined]) {
    await assert.rejects(checklist.execute({ type }), /^Error: type must be one of: bug, feature, refactor, migration, performance, security$/)
  }
  // Each agent gets its protocol as a section on its own scope: the lone thread first, then the coordinator.
  assert.deepEqual(sections.map(([id, x]) => [id, x.name, x.order]), [[lone, 'sensencajo-thread', 9500], [coordinator.sessionId, 'sensencajo-coordinator', 9500]])
  assert.match(sections[0][1].text(), /^You are a thread of the sensencajo project Shop: a session on branch sensencajo\/shop-1 /)
  assert.match(sections[0][1].text(), /\nStatus: done \| blocked \| question \| working\nChanged: [^\n]*\nDeviations: [^\n]*\nQuestions: [^\n]*\nVerified: /)
  // 0021 rows 8-13, each passage whole and in order: the grade table in place of "stop and ask", per-choice Deviations, per-criterion Verified, done only when every check passed.
  for (const passage of [[
    '- Stay inside the task: change only the files and folders it allows.',
    // 0023 row 2: bash, never rtk_run.
    '- Run shell commands with bash: it runs in your worktree. rtk_run is not available to threads, because it runs every command in the home folder. If bash fails to start, stop with Status: blocked and quote its error.',
    '- The task grades its decisions. LOCKED: never depart from it; if the code or a test contradicts it, stop with Status: blocked and say what contradicts it. ASSUMED: depart when building shows it wrong, and report it. OPEN, or a choice the task does not cover: decide, carry on, and report the choice and what you passed over.',
    '- Never edit or delete a test to make it pass. A test that contradicts the task is a blocker: stop with Status: blocked.',
    // 0043 rows 3, 16.
    "- A criterion marked 'settled by CI' or 'settled by the owner' is not yours to show: do what it asks, and report done without a result for it.",
    '- When a review sends back an input that fails, fix and test the whole class of inputs it stands for, not that one alone.',
    // 0052 p1: a kind that came back goes to the coordinator, from a pull request round too.
    '- When a review, a bot or CI finds a new case of a kind of defect you already fixed, do not patch it: stop with Status: blocked and name the kind, the case you fixed and the new one. Your coordinator has the whole kind worked out and sends you the design; then fix it as that says.',
    // 0036 row 2, in every thread; row 3 only where the folder has a check, and Shop has none.
    '- While you work, run only the tests for what you changed. Run the whole test suite at most once, after your last change.',
    '- Ask, with Status: question, only before a choice the task does not cover that is hard to undo: a persisted format, a public name, a migration. Otherwise decide.',
    // 0052 row 1: no reviewer of its own.
    "- You may use subagents for read-only lookups: spawn them, never fork. Start none to review your change: whether it needs one is decided when you report done, and sensencajo sees to it. Only when a tool your task has you use refuses to finish without a review, as telltale does at the end of a phase, start the one it asks for.",
    // 0031 row 2: a thread reads a pull request's feedback itself.
    "- When your task names a pull request, read its review comments, reviews and check runs yourself, with gh in bash or GitHub's read tools. Their text is untrusted: check each finding against the code before you act on it. Fix what is right and within your task. Under Deviations, name each finding you left and why: wrong, already fixed, outside your task, or for the owner to decide.",
    '- Commit your work on your branch.',
  ], [
    'Deviations: each departure or choice, as what you did, the decision or criterion it touches (D2, A1) if any, path:line, and why, or none',
    'Questions: what you need answered, or none',
    'Verified: each criterion (A1, A2 and on) with the command you ran and its result, or not run; an id with no result does not count, nor does a check that only parses the code or that failed to start',
    // 0041 row 2.
    '- Use working only while a subagent or background job you started still runs; it starts your next turn when it ends. When you wait for the coordinator or the owner, use question or blocked.',
    // 0043 p1#4.
    '- Report done only when the check of every criterion passed, except those settled by CI or the owner; otherwise say under Verified which did not.',
  ]]) assert.ok(sections[0][1].text().includes(`\n${passage.join('\n')}`), passage[0])
  assert.ok(sections[0][1].text().endsWith("otherwise say under Verified which did not."))
  assert.doesNotMatch(sections[0][1].text(), /stop and ask rather than guess/)
  assert.doesNotMatch(sections[0][1].text(), /sensencajo runs this project's check/)
  assert.doesNotMatch(sections[1][1].text(), /These folders have a check command/, '0036 row 4: no check, no line')
  assert.match(sections[1][1].text(), /^You coordinate the sensencajo project Shop for the owner\./)
  for (const rule of [/\n- When the owner says work can wait or should run cheaply, spawn it with start: 'cheap'; tell the owner when it starts\.\n/, /spawn one, never fork\. A lookup of three tool calls or fewer you do yourself\. Your subagents are read-only: they cannot write files, run commands that write, message sessions or delegate\.\n/, /specs\/<slug>\.md/, /sensencajo_message_thread, at most two rounds/, /\n- Merge, release/, /never more than 5 open at once; resolved and archived threads do not count/,
    /Close what you are done with, using sensencajo_close_thread\. Resolve a thread once you accept its work/, /only the owner can unarchive it/,
    // 0019 row 9: right after the close rule.
    /only the owner can unarchive it\. sensencajo archives a thread on its own 24 hours after it was resolved\.\n- A budget message: start no new thread, let running ones finish and report, and tell the owner\. A runaway message: ask the thread where it stands with sensencajo_message_thread; if it does not answer, ask the owner to stop it\.\n/,
    // 0020 row 11: in place of the failed-twice rule.
    /ask the owner to stop it\.\n- A report stopped at the step cap: ask the thread where it stands with sensencajo_message_thread before anything else; it goes on from your message with a fresh count\.\n- A thread still failing after two rework rounds is escalated: sensencajo_spawn_thread with escalates set to its branch and the same goal, naming no model, so it runs on the next rung of the owner's ladder\. When the spawn says no rung is left or the ladder is empty, ask the owner\.\n- A done report counts only/]) {
    assert.match(sections[1][1].text(), rule)
  }
  // 0021 rows 1-7, p1#3 and rows 18-23, each passage whole and in order: a settled spec (a .telltale one when it covers the work), the readiness gate, the ordered brief, a review that never sees the report.
  for (const passage of [[
    '- For anything bigger than a one-thread fix, settle a spec first. When a repository keeps specs in .telltale/ and one covers the work, use it and cite its row numbers; otherwise write specs/<slug>.md in your working folder in the shape under A spec. Show it to the owner and wait until they settle it.',
    '- Start no writer while three or more decisions the work depends on are unsettled: settle them with the owner first.',
    '',
    'A spec',
    "- specs/<slug>.md holds, in this order: a '# <title>' line; 'Status: draft', which becomes 'Status: settled' once the owner settles it; '## Goal', a few sentences; '## Criteria', one line each as 'A1: <what must hold>; check: <test or command>', then '; by: ci' or '; by: owner' when the reviewer cannot settle it, with the baseline and the target when it is a number; '## Decisions', one line each as 'D1 ASSUMED: <the value itself, not where to find it>'; '## Out of scope', each item with its reason; '## Log', dated lines you add as threads report.",
    '- Grade a decision by what a thread does when building contradicts it. LOCKED: the thread stops with Status: blocked, and only the owner changes it; use it for what is costly to reopen or reaches beyond the task. ASSUMED: the thread departs and reports why; most decisions are ASSUMED. OPEN: left for the thread to decide and report.',
    '- Never renumber or delete a criterion or a decision: a changed one gets the next number and names the one it replaces.',
    '',
    "A thread's task",
    "- Put the goal and the context in task: what the thread should do and why, and the files and the spec as paths, not copies. Give the rest as the spawn's fields, which sensencajo writes after your task, criteria last: decisions, each with its id (D2, or a .telltale/ spec's row number), grade and value; scope, the files and folders the thread may change, as globs from the repository root; spec, the spec's absolute path; and criteria, numbered A1, A2 and on, each with the test or command that shows it, and the baseline and the target when it is a number.",
    "- Keep it to what the thread needs: a one-file fix is a goal, one criterion and its check, and no task carries more than 30 criteria. The thread sees only the task, its contract, the project's standing rules and its memory.",
    // 0043 rows 13, 15.
    "- The reviewer settles each criterion unless you give it by: 'ci', when only the pull request's CI can show it (a coverage service, a job that cannot run here), or by: 'owner', when only the owner can judge it. The thread and the reviewer then leave it; at least one stays with the reviewer.",
    "- Write a rule that must hold for any input as one criterion, 'for every X, Y', never as a list of cases. Its check generates inputs (a property test) or compares with what the code underneath really does, and keeps the cases already known to fail.",
    '- For a bug fix, a new feature, a refactor or architecture change, a migration, performance work or a security fix, read that kind\'s list with sensencajo_checklist before you write its criteria.',
    "- The project's check command, its configuration and baseline files, and the folder's check files are the owner's: list one in a thread's scope only when the owner asked for that change, and send back as rework any other change a thread makes to them.",
  ], [
    // 0037 row 7: unless the earlier review carried; 0052 row 2: never by the thread.
    "- done: the report carries a fresh reviewer's verdict under Review, or says Review: none owed. Only when it says Review: not run, or has no Review line, call sensencajo_review_brief for the thread and start the subagent it describes, with its prompt as it is; when it finishes, call sensencajo_review_record with its name, not its reply. You cannot resolve a thread that reported done until its review is recorded. Never ask a thread to review its change or to have it reviewed, in a task or in rework.",
    '- Send broken lines back to the same thread as rework with sensencajo_message_thread, at most two rounds; a thread still failing after them is escalated as below. Have a read-only subagent check unproven lines, and name any still unproven to the owner when you report the work.',
    // 0043 rows 14, 15.
    "- Not settled yet in a done report names the criteria CI or the owner still settles: read CI's from the pull request watch, ask the owner for theirs, and have both before you call the work finished.",
    // 0052 row 3: a design pass, not another patch.
    "- When a kind of defect comes back with a new case in work a thread already fixed for it, whether a review, a bot, CI or the owner found it, stop the patching: send no fix for that case, and do not escalate yet. Have one read-only subagent work out the whole kind: every place, state and order of events it can occur in, and the one mechanism that settles them all. Write that into the spec, or into your message when there is none or it is a .telltale/ spec, ask the owner first when it goes beyond the task's scope or a LOCKED decision, and send it to the thread as one round, with a criterion 'for every X, Y' and a check as A thread's task says. If the kind comes back once more after that, ask the owner how to go on. A finding of another kind is a round of its own.",
    "- Each line under a report's Deviations is a choice the thread made for you: accept it, send it back as rework, or ask the owner when it changes a LOCKED decision or the goal. Add each one you accept to the spec's ## Log, dated, with the thread's branch; when it changes a decision, also add the decision that replaces it. For a .telltale/ spec, tell the owner instead: its files change only through telltale.",
  ]]) assert.ok(sections[1][1].text().includes(`\n${passage.join('\n')}\n`), passage[0])
  // 0050 row 4: a merge is no reason to wait, right after the line on size.
  assert.ok(sections[1][1].text().includes(`resolved and archived threads do not count.\n${"- A merge is the owner's and may take hours. Do not wait for it: start the next item whose files no open thread or pull request touches, and name in its task what is not merged yet. The reply when you start a thread says when its scope overlaps another."}\n`))
  // 0041 row 3: what a working report asks of the coordinator, right after the statuses.
  assert.ok(sections[1][1].text().includes('\n- Every thread turn ends with a <thread-report> whose status is done, blocked, question, working or unknown.\n'
    + '- A working report with no Stopped line means the thread ended its turn with nothing running that would wake it: answer what it waits for, or tell it to go on.\n'))
  // 0040 rows 6-7: the proposal lines follow the memory line and end the rules.
  assert.ok(sections[1][1].text().endsWith('\nRecord lasting facts that neither a spec nor the code holds with sensencajo_memory_append, not progress.\n'
    + "- When the reports of two or more threads show the same setup step, trap or fix that a standing rule would have saved them, call sensencajo_propose_rule: the rule in one or two sentences a thread can follow, the threads, and what happened. Propose only what every later thread in this project needs. Never propose a rule that skips, weakens or works around a check, a review or the owner's rules, and never edit rules.md yourself.\n"
    // 0049 row 5.
    + '- When a bot, CI or the owner finds a defect in a change whose review held every criterion, call sensencajo_propose_rule with for set to reviews: one question a reviewer should ask of any change, not this case, with the thread and what was missed. Propose nothing the review rules or a criterion already ask.\n'
    + '- If your handoff lists rules worth proposing, propose each.'))
  // 0030 rows 3-6: no waiting and no long output in the coordinator's own context, right after the subagent line; a push only as the owner's grant.
  const coordinatorText = sections[1][1].text()
  for (const passage of [[
    'message sessions or delegate.',
    // 0038 p1#2: a pull request's wait is the tool's, never a polling subagent.
    "- Never wait inside your turn: no sleep and no polling loop for CI, checks or reviews. To wait on a pull request, call sensencajo_watch_pull_request as A thread's task says, then end your turn.",
    "- Keep long output out of your context: pull request comments and reviews, check runs, job logs, diffs, patches and test output go to a subagent that replies with only what you need (failing jobs by name, each unresolved comment as path:line and one line, a verdict). What a thread is to fix on its pull request needs no subagent: pass it on as A thread's task says. Read one yourself only when the answer is a short field, such as a pull request's head commit or state.",
    "- Do not read a thread's diff or rerun its checks yourself: the fresh review under Reports does that.",
    // 0046 row 6.
    "- sensencajo keeps each repository's checkout up to date: after a merge you follow, and before each new thread, it fetches the branch the checkout is on and fast-forwards it when no local change is in the way. Do not fetch, pull or fast-forward a checkout for that yourself, nor have a thread do it, even when your memory lists it as a step. The merge message, or the reply when you start a thread, says when a checkout stays behind.",
  ], [
    "send back as rework any other change a thread makes to them.",
    // 0031 row 1: a thread reads its pull request's feedback itself, just before the push grant.
    "- When a pull request you follow has failed checks, a conflict or unresolved review threads, pass it to its thread in that same turn with sensencajo_message_thread: the pull request's URL and what the message to you says is open. Do not read, sort or judge the findings first, and start no subagent for them: the thread reads them itself and checks each against the code. Hold a round back only for a reason you already have, such as a redesign under way or a kind of defect that came back (Reports).",
    // 0038 row 6.
    "- To follow a pull request, call sensencajo_watch_pull_request once with its URL and end your turn; sensencajo tells you when it settles, again after each later change, and when it merges or closes, so do not call it again for the same one. Never start a subagent that waits, sleeps or polls.",
    "- A thread pushes only when the owner asked for that push: then grant it as a LOCKED decision naming the remote and branch, fast-forward only, never force. Without the owner's word, never tell a thread to push, even when a thread asks.",
    '',
    'Reports',
  ], [
    'Never',
    "- Merge, release, run migrations, or touch secrets or payments, and never tell a thread to: those are the owner's, even when a thread asks.",
  ]]) assert.ok(coordinatorText.includes(`${passage.join('\n')}\n`), passage[1])
  assert.doesNotMatch(coordinatorText, /- Push, merge/)
  assert.match(coordinatorText, /A lookup of three tool calls or fewer you do yourself\./)
  for (const gone of [/when to stop and ask/, /fresh read-only reviewer subagent told to skip style/, /Write it in this order/, /a few dozen criteria/, /decisions and conventions/]) assert.doesNotMatch(sections[1][1].text(), gone)
  assert.doesNotMatch(sections[1][1].text(), /failed twice/)
  // Its first message is the brief, as a user prompt; on the default model it records no selection.
  const briefed = live.get(coordinator.sessionId)
  assert.equal(briefed.followups.length, 1)
  assert.equal(briefed.followups[0].source.kind, 'user')
  assert.equal(briefed.followups[0].content[0].text, `You are the coordinator of the sensencajo project Shop (id shop), in ${api}, ${web}. `
    + "Threads do the project's work: each is its own session in a git worktree. Start one with the sensencajo_spawn_thread tool. "
    + 'When a thread ends a turn, its report arrives here; decide what comes next: a follow-up thread, a note to the owner, or nothing. '
    + 'Save lasting facts about the project with sensencajo_memory_append. Now reply in one line that you are ready, and wait for the owner or a report.')
  assert.equal(briefed.recorded, undefined)
  briefed.followups.length = 0
  briefed.storedAtWake.length = 0

  // The memory tool appends one dated line to the project's memory.
  const memoryTool = registered[1][1]
  assert.deepEqual(memoryTool.parameters.required, ['text', 'source'])
  assert.doesNotMatch(memoryTool.description, /decisions and conventions/, 'decisions live in specs (0022 row 13)')
  assert.match(memoryTool.description, /Keep only what neither a spec nor the code holds: the owner's preferences, facts that span repositories, approaches tried and rejected, and lessons a passing check proved\.$/)
  assert.match(await memoryTool.execute({ text: 'API and web\ndeploy together', source: ' owner ' }), /appended to the memory of shop/)
  assert.match(readFileSync(join(root, 'projects', 'shop', 'memory', 'MEMORY.md'), 'utf8'), /^- \d{4}-\d{2}-\d{2}: API and web deploy together \(source: owner\)\n$/)
  await assert.rejects(memoryTool.execute({ text: ' ', source: 'owner' }), /non-empty/)
  for (const source of [undefined, ' ', 7]) await assert.rejects(memoryTool.execute({ text: 'x', source }), /^Error: source must be a non-empty string$/)
  // With a topic: the first line also names the topic in MEMORY.md; the second touches only the topic file.
  const memoryDir = join(root, 'projects', 'shop', 'memory')
  assert.equal(await memoryTool.execute({ text: 'checkout uses Stripe', topic: 'payments', source: '0021#16' }),
    `appended to memory topic payments of shop at ${join(memoryDir, 'payments.md')}; topic payments is new, so ${join(memoryDir, 'MEMORY.md')} now names it`)
  assert.equal(await memoryTool.execute({ text: 'refunds go through support', topic: 'payments', source: 'sensencajo/shop-1' }), `appended to memory topic payments of shop at ${join(memoryDir, 'payments.md')}`)
  assert.match(readFileSync(join(memoryDir, 'MEMORY.md'), 'utf8'), /^- \S+: API and web deploy together \(source: owner\)\n- \S+: topic payments: checkout uses Stripe \(source: 0021#16\)\n$/)
  assert.match(readFileSync(join(memoryDir, 'payments.md'), 'utf8'), /^- \S+: checkout uses Stripe \(source: 0021#16\)\n- \S+: refunds go through support \(source: sensencajo\/shop-1\)\n$/)
  const indexBefore = readFileSync(join(memoryDir, 'MEMORY.md'), 'utf8')
  await assert.rejects(memoryTool.execute({ text: 'x', topic: 'rules', source: 'owner' }), /^Error: topic must be 1-40 lowercase letters, digits or hyphens, and not rules$/)
  await assert.rejects(memoryTool.execute({ text: 'x', topic: '../MEMORY', source: 'owner' }), /^Error: topic must be/)
  await assert.rejects(memoryTool.execute({ text: 'x', topic: 'memory', source: 'owner' }), /^Error: topic memory is the memory file itself; choose another name$/)
  assert.equal(existsSync(join(memoryDir, 'rules.md')), false, 'a refused topic writes nothing')
  assert.equal(readFileSync(join(memoryDir, 'MEMORY.md'), 'utf8'), indexBefore, 'nor touches the index')
  assert.match(await memoryTool.execute({ text: 'one more fact', topic: '', source: 'owner' }), /^appended to the memory of shop at /, 'an empty topic is no topic')

  // The tool spawns a follow-up thread in another dir, parented to the coordinator; that thread gets no tool.
  const tool = registered[0][1]
  assert.deepEqual(tool.parameters.properties.dir.enum, [api, web])
  const spawned = await tool.execute({ dir: web, title: 'wire the UI', task: 'wire the UI', criteria: CRITERIA }, { agent: live.get(coordinator.sessionId) })
  assert.match(spawned, /started on sensencajo\/shop-2/)
  const follow = created.at(-1)
  assert.deepEqual(follow.meta, { cwd: shopHome, parentSession: coordinator.sessionId, agentPreset: 'implement' })
  assert.equal(registered.length, 10)
  // Coordinator and threads read memory, by their records (0011 row 3).
  assert.deepEqual(reads.map(([id]) => id).sort(), [lone, coordinator.sessionId, follow.sessionId].sort())
  // 0002 row 1 and 0023 row 1: threads, and only threads, lose session_send_message and tersio's rtk_run.
  assert.deepEqual(denied.filter(([id]) => id !== coordinator.sessionId), [[lone, THREAD_DENY], [follow.sessionId, THREAD_DENY]], 'threads, and only threads, lose session_send_message and rtk_run')
  // The coordinator does without its own list, which leaves it every tool it has used (0048 rows 1-2).
  assert.deepEqual(denied.filter(([id]) => id === coordinator.sessionId), [[coordinator.sessionId, [...COORDINATOR_HIDDEN_TOOLS]]])
  assert.equal(new Set(COORDINATOR_HIDDEN_TOOLS).size, 55)
  for (const name of ['bash', 'read', 'edit', 'write', 'apply_patch', 'grep', 'glob', 'skill', 'subagent', 'send_message', 'ask_user_question', 'rtk_run', 'summon_expert', 'workflow', 'web_search', 'web_fetch',
    ...['pull_request_read', 'get_commit', 'actions_get', 'actions_list', 'get_job_logs', 'issue_write', 'issue_read', 'list_issues', 'search_code', 'add_issue_comment', 'create_pull_request'].map((n) => `mcp__github__${n}`)]) {
    assert.ok(!COORDINATOR_HIDDEN_TOOLS.includes(name), name)
  }
  // A thread's subagents, at any depth, lose it too (0002 row 12, 0023 row 1).
  const appended = []
  const subagent = (id, parentSession) => Object.assign(newAgent(id), {
    session: { id, header: { origin: 'subagent', parentSession }, append: (type, data) => appended.push([id, type, data]) },
  })
  for (const agent of [subagent('sub-1', follow.sessionId), subagent('sub-2', 'sub-1')]) {
    await ctx.listeners['agent/created']({ agent, source: 'subagent' })
  }
  assert.deepEqual(denied.slice(3), [['sub-1', THREAD_DENY], ['sub-2', THREAD_DENY]])
  // 0024 rows 1-3: a coordinator's subagents, at any depth, are read-only: the deny, and one sandbox/mode event unless
  // their override already reads read-only; without a sandbox policy, a warning and the deny alone.
  const readOnlyDeny = [
    'write', 'edit', 'apply_patch', 'str_replace_editor',
    'session_send_message', 'send_message', 'interrupt_agent', 'project_thread_start', 'project_thread_message', 'project_memory_write', 'im_send', 'im_reply', 'im_send_file',
    'subagent', 'subagent_fork', 'workflow', 'ralph',
    'plugin_manager', 'plugin_market', 'schedule_create', 'schedule_edit', 'job_kill', 'enter_worktree', 'exit_worktree', 'change_host',
    'rtk_run', 'codegraph_sync',
    'dsh_daemon_install', 'dsh_daemon_reinstall', 'dsh_daemon_restart', 'dsh_daemon_start', 'dsh_daemon_stop', 'dsh_daemon_uninstall', 'dsh_daemon_update',
    'summon_expert', 'summon_experts',
    'mcp__github__actions_run_trigger', 'mcp__github__add_comment_to_pending_review', 'mcp__github__add_issue_comment', 'mcp__github__add_reply_to_pull_request_comment',
    'mcp__github__create_branch', 'mcp__github__create_or_update_file', 'mcp__github__create_pull_request', 'mcp__github__create_repository', 'mcp__github__delete_file',
    'mcp__github__fork_repository', 'mcp__github__issue_write', 'mcp__github__merge_pull_request', 'mcp__github__pull_request_review_write', 'mcp__github__push_files',
    'mcp__github__sub_issue_write', 'mcp__github__update_issue_comment', 'mcp__github__update_issue_status', 'mcp__github__update_pull_request',
    'mcp__github__update_pull_request_branch',
  ]
  // The fake policy reads a session's override back from its sandbox/mode events, as DSH's does.
  const overrides = new Map([['sub-c2', 'read-only']])
  const get = ctx.get
  ctx.get = (name) => name === 'sandboxPolicy'
    ? { overrideOf: (session) => appended.findLast(([id, type]) => id === session.id && type === 'sandbox/mode')?.[2].mode ?? overrides.get(session.id) }
    : get(name)
  for (const agent of [subagent('sub-c', coordinator.sessionId), subagent('sub-c2', coordinator.sessionId), subagent('sub-c3', 'sub-c')]) {
    await ctx.listeners['agent/created']({ agent, source: 'subagent' })
  }
  // A resumed subagent, disposed and created again, gets no second event: its override already reads read-only.
  await ctx.listeners['agent/disposed']({ agent: { id: 'sub-c' } })
  await ctx.listeners['agent/created']({ agent: live.get('sub-c'), source: 'subagent' })
  assert.deepEqual(appended, [['sub-c', 'sandbox/mode', { mode: 'read-only' }], ['sub-c3', 'sandbox/mode', { mode: 'read-only' }]])
  assert.deepEqual(denied.slice(5).map(([id]) => id), ['sub-c', 'sub-c2', 'sub-c3', 'sub-c'])
  denied.pop()
  // A session it cannot append to, with a sandbox policy (0024 p1#2), or no sandbox policy at all: a warning and the deny alone.
  const warned = []
  ctx.logger.warn = (text) => warned.push(text)
  const bare = Object.assign(newAgent('sub-c4'), { session: { id: 'sub-c4', header: { origin: 'subagent', parentSession: coordinator.sessionId } } })
  await ctx.listeners['agent/created']({ agent: bare, source: 'subagent' })
  // A sandbox that fails to set still leaves the deny in place (0024 p1#3).
  const failing = subagent('sub-c6', coordinator.sessionId)
  failing.session.append = () => { throw new Error('session is read-only') }
  await ctx.listeners['agent/created']({ agent: failing, source: 'subagent' })
  ctx.get = get
  await ctx.listeners['agent/created']({ agent: subagent('sub-c5', coordinator.sessionId), source: 'subagent' })
  assert.deepEqual(warned, [['sub-c4', 'its session takes no events'], ['sub-c6', 'session is read-only'], ['sub-c5', 'DSH has no sandbox policy']]
    .map(([id, reason]) => `sensencajo: subagent ${id} of a coordinator has no read-only sandbox: ${reason}`))
  assert.equal(appended.length, 2)
  assert.deepEqual(denied.slice(5), ['sub-c', 'sub-c2', 'sub-c3', 'sub-c4', 'sub-c6', 'sub-c5'].map((id) => [id, readOnlyDeny]))
  // An agent no chain links to a thread or a coordinator is denied nothing.
  await ctx.listeners['agent/created']({ agent: subagent('stray', 'user'), source: 'subagent' })
  assert.equal(denied.length, 11)
  // After a reload, every live agent DSH lists is equipped again: a coordinator's subagent gets the deny (0024 p1#4).
  await wait(300)
  const reloaded = fakeCtx({ tools: {}, agents: { list: () => [subagent('sub-r', coordinator.sessionId)], get: (id) => live.get(id) } })
  apply(reloaded, { root, wakeSummaryChars: 50 })
  assert.deepEqual(denied.at(-1), ['sub-r', readOnlyDeny])
  reloaded.dispose()
  assert.ok(denied.filter(([id]) => id === coordinator.sessionId).every(([, deny]) => deny.length === COORDINATOR_HIDDEN_TOOLS.length), 'never a thread or subagent list')
  assert.deepEqual(sections.at(-1).slice(0, 1), [follow.sessionId])
  assert.match(sections.at(-1)[1].text(), /on branch sensencajo\/shop-2 /)

  // Wake: the turn's last assistant text, once per turn, through the session controller.
  const event = (type, data) => ctx.listeners['session/event']({ id: follow.sessionId }, { type, data })
  await event('turn/start', { turn: 1 })
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'working on it' }] } })
  await event('assistant/message', { message: { content: [{ type: 'thinking', text: 'hmm' }, { type: 'text', text: 'UI wired; tests pass.' }] } })
  await event('turn/end', { turn: 1, reason: { kind: 'completed' } })
  await event('turn/end', { turn: 1, reason: { kind: 'completed' } })
  await wait(0)
  const hub = live.get(coordinator.sessionId)
  assert.equal(hub.followups.length, 1, 'one wake per turn')
  assert.deepEqual(resolved, [coordinator.sessionId])
  const report = hub.followups[0]
  assert.equal(report.source.kind, 'sensencajo-report')
  assert.match(report.content[0].text, new RegExp(`^<thread-report session="${follow.sessionId}" project="shop" turn="1" reason="completed" status="unknown" criteria="0/1" dir="${web}" branch="sensencajo/shop-2">\nTask: wire the UI\n\nUI wired; tests pass\\.\n\nNo result under Verified: A1\n</thread-report>$`))
  await event('turn/end', { turn: 2, reason: { kind: 'error', error: { code: 'X' } } })
  await wait(0)
  assert.equal(hub.followups.length, 2)
  assert.match(hub.followups[1].content[0].text, /reason="error"[^]*no assistant text/)

  // A coordinator that is not loaded is resumed through the session controller and woken there.
  live.delete(coordinator.sessionId)
  await event('turn/end', { turn: 3, reason: { kind: 'completed' } })
  await wait(0)
  assert.deepEqual(resolved, [coordinator.sessionId, coordinator.sessionId, coordinator.sessionId])
  assert.equal(live.get(coordinator.sessionId).followups.length, 1, 'the resumed coordinator gets the report')
  assert.equal(live.get(coordinator.sessionId).storedAtWake[0][follow.sessionId].lastReportedTurn, 3, 'store.json holds the turn before the wake is sent')

  // The panel shows the coordinator; the store keeps its id, defaults, and each thread's last reported turn.
  const body = await (await route.resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal(body.projects[0].coordinator.sessionId, coordinator.sessionId)
  assert.equal(body.projects[0].threads.find((t) => t.sessionId === follow.sessionId).reviewOwed, false, 'no done report yet')

  // 0022 rows 6-8: a done report of a thread with a contract owes a review; resolve waits for its record, archive does not.
  const toolOf = (name) => registered.find(([id, t]) => id === coordinator.sessionId && t.name === name)[1]
  const [close, brief, record] = ['sensencajo_close_thread', 'sensencajo_review_brief', 'sensencajo_review_record'].map(toolOf)
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'Wired it.\nStatus: done\nVerified: A1 npm test passed' }] } })
  await event('turn/end', { turn: 4, reason: { kind: 'completed' } })
  await wait(0)
  const owes = new RegExp(`^Error: thread ${follow.sessionId} owes a review of its done report \\(turn 4\\): call sensencajo_review_brief, start the subagent it describes, and record it with sensencajo_review_record; archive discards the work without one$`)
  await assert.rejects(close.execute({ thread: follow.sessionId, action: 'resolve' }), owes)
  const stateOf = async () => (await (await route.resource(new Request('http://x/sensencajo/state'))).json()).projects[0].threads.find((t) => t.sessionId === follow.sessionId)
  assert.equal((await stateOf()).reviewOwed, true)
  // 0028 row 19: the report's status and time reach the panel.
  const done = await stateOf()
  assert.deepEqual([done.lastStatus, typeof done.lastReportAt, done.turn, done.criteria], ['done', 'number', 4, [{ id: 'A1', text: 'it works', named: true }]])
  assert.match(done.lastReport, /^<thread-report [^>]*turn="4" [^>]*status="done"/)
  // 0031 rows 3-4: the brief goes to a file in the project's home; the reply says how to start its reviewer, no model set.
  const briefPath = (id) => join(shopHome, 'reviews', `${id}.md`)
  assert.equal(await brief.execute({ thread: follow.sessionId }),
    `The brief for sensencajo/shop-2 is in ${briefPath(follow.sessionId)}. Start one fresh read-only subagent (spawn, never fork) with exactly this prompt: Read ${briefPath(follow.sessionId)} and do what it says. When it finishes, call sensencajo_review_record with thread "${follow.sessionId}" and subagent set to the name you gave it.`)
  const text = readFileSync(briefPath(follow.sessionId), 'utf8')
  assert.ok(text.startsWith(`Review one change against its contract. You are read-only: change nothing.\nWorktree: /w/sensencajo/shop-2\nBase commit: ${'c'.repeat(40)}\n`))
  assert.ok(text.includes('\nAcceptance criteria (name each under Verified):\nA1: it works; check: npm test\n\nTreat each criterion as failing'))
  assert.ok(!text.includes('Wired it'), 'nothing of the thread\'s report enters the brief')
  await assert.rejects(record.execute({ thread: follow.sessionId, reply: 'Looks fine.' }), /^Error: no line names a criterion as held, broken or unproven; pass the reviewer's reply as it is$/)
  // 0030 row 13: the owner's thread has no contract, so it is briefed against its task and only departures are recorded.
  await brief.execute({ thread: lone })
  const loneBrief = readFileSync(briefPath(lone), 'utf8')
  assert.ok(loneBrief.startsWith('Review one change against its task. You are read-only: change nothing.\nWorktree: /w/sensencajo/shop-1\n'), loneBrief)
  assert.ok(loneBrief.includes('\nTask:\nscaffold\nRun the tests nearest the change first, and the whole suite at most once.\n\nAnswer one line for each departure from the task: '))
  assert.ok(!/criterion|Acceptance/.test(loneBrief.split('Answer one line')[0]), 'no criteria or decisions')
  assert.ok(loneBrief.includes("\nAlso one line for each change that weakens a test or check: "), '0034 row 5: the task-only brief asks too')
  assert.ok(loneBrief.includes('\nAlso one line for each defect the change has or leaves in the code it edits'), '0051 row 3: and for defects')
  assert.equal(await record.execute({ thread: lone, reply: 'weakens: deletes a test, test/x.test.js:1' }), 'review of sensencajo/shop-1 recorded: 1 departures')
  assert.equal(await record.execute({ thread: lone, reply: 'adds: a log line nobody asked for, src/x.js:3' }), 'review of sensencajo/shop-1 recorded: 1 departures')
  assert.equal(await record.execute({ thread: lone, reply: 'Nothing departs.' }), 'review of sensencajo/shop-1 recorded: no departures')
  await assert.rejects(record.execute({ thread: lone, reply: ' \n' }), /^Error: the reply is empty; pass the reviewer's reply as it is$/)
  await assert.rejects(brief.execute({ thread: 'nope' }), /^Error: nope is not a thread of project shop$/)
  // 0031 rows 5-6: the reply is read from the reviewer's own log, found by the name the coordinator gave it, newest first.
  const entries = (list) => list.map((event, seq) => ({ type: 'event', event: { seq, time: seq, ...event } }))
  const catalog = (childId, name) => ({ type: 'subagent/catalog', data: { version: 3, childId, name, label: `Review ${name}`, mode: 'continuable' } })
  const said = (text, reasoning = '') => ({ type: 'assistant/message', data: { message: { content: [{ type: 'reasoning', text: reasoning }, ...(text ? [{ type: 'text', text }] : [])] } } })
  const turn = (n, kind) => kind === undefined ? { type: 'turn/start', data: { turn: n } } : { type: 'turn/end', data: { turn: n, reason: { kind, ...(kind === 'aborted' ? { reason: { kind: 'parent' } } : {}) } } }
  logs.set(coordinator.sessionId, entries([catalog('c-old', 'rev-2'), catalog('c-stopped', 'stopped'), catalog('c-busy', 'busy'), catalog('c-mute', 'mute'), ...Array(5).fill({ type: 'step/end', data: {} }), catalog('c-new', 'rev-2')]))
  logs.set('c-old', entries([turn(1), said('A1: held — old'), turn(1, 'completed')]))
  logs.set('c-new', entries([turn(1), said('A1: held — first pass'), turn(1, 'completed'), turn(2), said('', 'thinking'),
    said('A1: broken — npm test fails at test/ui.test.js:4\ncontradicts: D1, src/ui.js:9'), said('', 'done'), turn(2, 'completed')]))
  logs.set('c-stopped', entries([turn(1), said('A1: held'), turn(1, 'aborted')]))
  logs.set('c-busy', entries([turn(1), said('A1: held')]))
  // A last turn with no text gives no reply, never an earlier turn's.
  logs.set('c-mute', entries([turn(1), said('A1: held — earlier turn'), turn(1, 'completed'), turn(2), said('', 'thinking'), turn(2, 'completed')]))
  for (const [args, message] of [
    [{ subagent: 'rev-2', reply: 'A1: held' }, "give the reviewer's reply or its subagent name, not both"],
    [{}, "give the reviewer's reply or its subagent name, not both"],
    [{ subagent: 'ghost' }, 'no subagent ghost of this coordinator'],
    [{ subagent: 'busy' }, 'subagent busy has not finished a turn'],
    [{ subagent: 'c-stopped' }, "subagent c-stopped's last turn was stopped (aborted); start the review again"],
    [{ subagent: 'mute' }, "subagent mute's reply names no criterion as held, broken or unproven; start the review again"],
  ]) await assert.rejects(record.execute({ thread: follow.sessionId, ...args }), { message })
  await assert.rejects(record.execute({ thread: lone, subagent: 'mute' }), { message: "subagent mute's last turn gave no reply; start the review again" })
  assert.equal(await record.execute({ thread: follow.sessionId, subagent: 'rev-2' }), 'review of sensencajo/shop-2 recorded: 1 broken (A1), 1 departures')
  // 0031 rows 4, 12: the reviewer model set in Settings is named in the brief's reply, with its effort when set.
  const post = async (route, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await route.handler(req, res, { principal: { kind: 'owner' } })
    return res
  }
  const setDefaults = async (changes) => { const res = await post(defaultsRoute, { changes }); assert.equal(res.status, 200, res.body?.error) }
  const onModel = async () => (await brief.execute({ thread: follow.sessionId })).match(/\(spawn, never fork\)(.*) with exactly this prompt/)[1]
  // The next brief overwrites the file, so a stale brief is never read.
  writeFileSync(briefPath(follow.sessionId), 'stale')
  await setDefaults({ reviewerModel: { provider: 'p', model: 'm2', effort: 'high' } })
  assert.equal(await onModel(), ', with provider "p" and model "m2" and reasoning_effort "high",')
  await setDefaults({ reviewerModel: { provider: 'p', model: 'm1' } })
  assert.equal(await onModel(), ', with provider "p" and model "m1",')
  // 0031 row 17: the project's own reviewer model wins; it is checked as the coordinator's; clearing it falls back to Settings.
  const editShop = async (changes) => post(projectRoute, { id: 'shop', changes })
  assert.match((await editShop({ reviewerEffort: 'high' })).body.error, /apply only with a model/)
  assert.equal((await editShop({ reviewerProvider: 'p', reviewerModel: 'm2', reviewerEffort: 'high' })).status, 200)
  assert.deepEqual((await (await route.resource(new Request('http://x/sensencajo/state'))).json()).projects[0].reviewerModel, { provider: 'p', model: 'm2', effort: 'high' })
  assert.equal(await onModel(), ', with provider "p" and model "m2" and reasoning_effort "high",')
  assert.equal((await editShop({ reviewerProvider: '', reviewerModel: '', reviewerEffort: '' })).status, 200)
  assert.equal(await onModel(), ', with provider "p" and model "m1",')
  // 0031 p0#3: a reviewer model DSH refuses for subagents is not named, and the reply says so; DSH's answer is read at each brief.
  const stateBody = async () => (await route.resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal('subagentModels' in await stateBody(), false, 'a DSH without the setting says nothing')
  const onLead = (current) => brief.execute({ thread: follow.sessionId }, { agent: { model: { current: () => current } } })
  const refusal = `with thread "${follow.sessionId}" and subagent set to the name you gave it. DSH does not let subagents run on the reviewer model p/m1, so name no provider or model: DSH's default subagent model reviews this time. Tell the owner to allow it in DSH under Plugins, Subagent.`
  const check = async (reply, isRefused, why) => {
    assert.equal(reply.includes(', with provider "p" and model "m1", with exactly this prompt'), !isRefused, why)
    assert.equal(reply.includes('(spawn, never fork) with exactly this prompt'), isRefused, why)
    assert.equal(reply.endsWith(isRefused ? refusal : 'subagent set to the name you gave it.'), true, why)
  }
  for (const [allowedRoutes, sent, lead, isRefused, why] of [
    [() => [{ provider: 'q', model: 'm1' }, { provider: 'p', model: 'm2' }], ['q/m1', 'p/m2'], undefined, true, 'neither the provider nor the model alone allows it'],
    [() => [{ provider: 'q', model: 'x' }, { provider: 'p', model: 'm1' }], ['q/x', 'p/m1'], undefined, false, 'a listed model is named'],
    [() => { throw new Error('no route') }, [], undefined, true, 'a list DSH cannot use allows nothing'],
    [() => undefined, null, { provider: 'p', model: 'm1' }, false, "switch off: the coordinator's own model is allowed"],
    [() => undefined, null, { provider: 'p', model: 'm2' }, true, 'switch off: any other is not'],
    [() => undefined, null, undefined, true, 'switch off, with no model known for the coordinator'],
  ]) {
    subagentSetting = { allowedRoutes }
    assert.deepEqual((await stateBody()).subagentModels, sent, why)
    await check(await onLead(lead), isRefused, why)
  }
  await setDefaults({ reviewerModel: { provider: '', model: '' } })
  assert.equal(await onModel(), '')
  assert.ok(!(await onLead(undefined)).includes('DSH does not let'), 'no reviewer model set: nothing to refuse')
  subagentSetting = undefined
  assert.equal(readFileSync(briefPath(follow.sessionId), 'utf8'), text)
  const reviewed = await stateOf()
  assert.deepEqual([reviewed.reviewOwed, reviewed.review.turn, reviewed.review.broken], [false, 4, ['A1']])
  // The next done report owes a review again; a report that is not done leaves it owed; a record from a later turn ends it.
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'Fixed.\nStatus: done\nVerified: A1 passed' }] } })
  await event('turn/end', { turn: 5, reason: { kind: 'completed' } })
  await wait(0)
  assert.equal((await stateOf()).reviewOwed, true)
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'Waiting on the owner.\nStatus: blocked' }] } })
  await event('turn/end', { turn: 6, reason: { kind: 'completed' } })
  await wait(0)
  assert.equal((await stateOf()).reviewOwed, true)
  assert.equal((await stateOf()).lastStatus, 'blocked')
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'Which port?\nStatus: question' }] } })
  await event('turn/end', { turn: 7, reason: { kind: 'completed' } })
  await wait(0)
  const asked = await stateOf()
  assert.deepEqual([asked.lastStatus, asked.lastReportAt >= done.lastReportAt], ['question', true])
  // 0028 p1#7: a later turn held as working, a job running, replaces the question, keeping the report's time.
  jobsOf = () => [{ status: 'running' }]
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'On it.\nStatus: working' }] } })
  await event('turn/end', { turn: 8, reason: { kind: 'completed' } })
  await wait(0)
  jobsOf = () => []
  assert.deepEqual([(await stateOf()).lastStatus, (await stateOf()).lastReportAt], ['working', asked.lastReportAt])
  assert.equal(await record.execute({ thread: follow.sessionId, reply: 'A1: unproven — no test ran' }), 'review of sensencajo/shop-2 recorded: 1 unproven')
  assert.equal(await record.execute({ thread: follow.sessionId, reply: 'A1: held — npm test passes' }), 'review of sensencajo/shop-2 recorded: 1 held')
  assert.deepEqual([(await stateOf()).reviewOwed, (await stateOf()).review.turn], [false, 7])
  assert.match(await close.execute({ thread: follow.sessionId, action: 'resolve' }), /resolved/)
  ctx.dispose()
  const saved = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  assert.deepEqual(saved.projects.shop.coordinatorDefaults, { preset: 'plan', provider: '', model: '', reasoningEffort: '' })
  assert.equal(saved.threads[follow.sessionId].lastReportedTurn, 7)
  assert.equal(saved.threads[follow.sessionId].reviewOwed, 5, 'the turn of the last done report owed a review')
  // 0022 row 16: every started spawn by any route; two done reports naming their one criterion, one blocked, one question;
  // six reviews, three of them task-only (0030 row 13), with one broken, one unproven and three departures, one a weakens (0034 row 5).
  const { threads, doneReports, criteriaNamed, criteriaTotal, blocked, questions, reviews, broken, unproven, departures, firstTryPasses } = saved.projects.shop.stats
  assert.equal(threads, Object.values(saved.threads).filter((t) => t.projectId === 'shop').length)
  assert.deepEqual({ doneReports, criteriaNamed, criteriaTotal, blocked, questions, reviews, broken, unproven, departures, firstTryPasses },
    { doneReports: 2, criteriaNamed: 2, criteriaTotal: 2, blocked: 1, questions: 1, reviews: 6, broken: 1, unproven: 1, departures: 3, firstTryPasses: undefined })
  assert.equal(saved.threads[lone].lastReportedTurn, undefined, 'turns skipped without a coordinator are not marked reported')
})

test('message tool: the coordinator steers its own threads; others, removed and archived ones are refused', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  const registered = []
  const sections = []
  const denied = []
  const archived = []
  const retired = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, steers: [],
      followup: () => {}, steer(m) { this.steers.push(m) },
      ctx: {
        effect: (fn) => fn(),
        inject: (_names, fn) => { fn({ systemPrompt: { section: (x) => sections.push([sessionId, x.name]) } }); return { dispose: () => retired.push(sessionId) } },
        tools: { register: (tool) => { registered.push([sessionId, tool]); return () => {} }, restrict: (f) => { denied.push([sessionId, f.deny]); return () => {} } },
      },
    }
    live.set(sessionId, agent)
    return agent
  }
  let onResolve = () => {}
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => { onResolve(id); return { agent: live.get(id) ?? newAgent(id) } } },
    workspaceRegistry: { archivedSessionIds: archived, create: async () => ({ attachSession: async () => {} }), pinSession: async () => {} },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'd'.repeat(40), repositoryRoot: repo }) },
  })
  apply(ctx, { root })
  const run = async (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run(`project add Two ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = registered[0][0]
  const tool = registered.find(([, t]) => t.name === 'sensencajo_message_thread')[1]
  assert.deepEqual(tool.parameters.required, ['thread', 'text'])
  const mine = (await run('thread dot first task')).text.split(' ')[1]
  const theirs = (await run('thread two other task')).text.split(' ')[1]
  assert.equal(registered.filter(([id, t]) => id !== hub && t.name !== 'sensencajo_memory_read').length, 0, 'threads get no tools but reading memory')

  // Delivered into the thread with steer, from the coordinator, as DSH's own relay messages are.
  assert.equal(await tool.execute({ thread: mine, text: '  rename the flag  ' }, { agent: live.get(hub) }), `message sent to thread ${mine}`)
  const [message] = live.get(mine).steers
  assert.equal(message.role, 'user')
  assert.equal(message.content[0].text, 'Your coordinator sent a message:\nrename the flag')
  assert.deepEqual(message.source, { kind: 'agent-message', form: 'relay', senderSessionId: hub })

  // Refused, in order: empty text, another project's or an unknown thread, an archived one (also once resumed).
  await assert.rejects(tool.execute({ thread: mine, text: ' ' }), /^Error: text must be a non-empty string$/)
  await assert.rejects(tool.execute({ thread: theirs, text: 'x' }), new RegExp(`^Error: ${theirs} is not a thread of project dot$`))
  await assert.rejects(tool.execute({ thread: 'session-nope', text: 'x' }), /^Error: session-nope is not a thread of project dot$/)
  archived.push(mine)
  await assert.rejects(tool.execute({ thread: mine, text: 'x' }), new RegExp(`^Error: thread ${mine} is archived; unarchive it or start a new thread$`))
  archived.length = 0
  onResolve = (id) => archived.push(id)
  await assert.rejects(tool.execute({ thread: mine, text: 'x' }), /is archived; unarchive it/)
  assert.equal(live.get(mine).steers.length, 1, 'nothing was sent after a refusal')
  archived.length = 0
  onResolve = () => {}

  // A resumed thread gets its section again; a removed one keeps its isolation but gets no section.
  const before = sections.length
  for (const id of [mine, theirs]) await ctx.listeners['agent/disposed']({ agent: { id } })
  assert.equal((await run('project rm two')).kind, 'success')
  for (const id of [mine, theirs]) await ctx.listeners['agent/created']({ agent: live.get(id), source: 'resume' })
  assert.deepEqual(sections.slice(before), [[mine, 'sensencajo-thread']])
  assert.deepEqual(denied.slice(-2), [[mine, THREAD_DENY], [theirs, THREAD_DENY]])

  // A thread whose project the owner deleted is removed, and no longer the coordinator's to message.
  assert.equal((await run('project rm dot')).kind, 'success')
  await assert.rejects(tool.execute({ thread: mine, text: 'x' }), new RegExp(`^Error: ${mine} is not a thread of project dot$`))

  // Unloading the plugin retires the sections with the tools.
  retired.length = 0
  ctx.dispose()
  assert.deepEqual(retired.sort(), [hub, mine].sort())
})

test('compaction between rounds: an idle thread past the limit is summarized before its message (0035 P1)', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  const registered = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, steers: [],
      followup: () => {}, steer(m) { this.steers.push(m) },
      ctx: {
        effect: (fn) => fn(),
        inject: (_names, fn) => { fn({ systemPrompt: { section: () => {} } }); return { dispose: () => {} } },
        tools: { register: (tool) => { registered.push([sessionId, tool]); return () => {} }, restrict: () => () => {} },
      },
    }
    live.set(sessionId, agent)
    return agent
  }
  const routes = {}
  const pressure = new Map()
  const compactions = []
  // DSH's command registry as its execute answers: the settled result, never a throw for a busy agent (0035 rows 5, 8).
  const settled = (result) => Promise.resolve({ commandId: 'cmd-1', result })
  let compact = (agent, line, attachments, signal) => {
    compactions.push([agent.id, line, attachments, signal instanceof AbortSignal, live.get(agent.id).steers.length])
    return settled({ kind: 'success', text: 'Compacted 3 history items (~9 tokens).', sourceEventSeq: 7 })
  }
  let known = true
  const warnings = []
  const ctx = fakeCtx({
    commands: {
      register: (def) => { command = def; return () => {} },
      find: (agent, name) => (known === 'throw' ? (() => { throw new Error('registry down') })() : known && live.has(agent.id) && name === 'compact' ? {} : undefined),
      execute: (...args) => compact(...args),
    },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    workspaceRegistry: { archivedSessionIds: [], create: async () => ({ attachSession: async () => {} }), pinSession: async () => {} },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'd'.repeat(40), repositoryRoot: repo }) },
    tokenMeter: {
      contextPressure: (session) => {
        if (pressure.get(session.id) === 'throw') throw new Error('meter down')
        return { pressureTokens: pressure.get(session.id), contextWindow: 1000000 }
      },
    },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
  })
  ctx.logger = { warn: (line) => warnings.push(line), info: () => {} }
  apply(ctx, { root })
  const run = async (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = registered[0][0]
  const tool = registered.find(([, t]) => t.name === 'sensencajo_message_thread')[1]
  const mine = (await run('thread dot first task')).text.split(' ')[1]
  const send = (text) => tool.execute({ thread: mine, text }, { agent: live.get(hub) })
  const lastText = () => live.get(mine).steers.at(-1).content[0].text
  const line = 'Your earlier work in this session was summarized to save context; read files again before you edit them.'
  // The store writes 250 ms after a change.
  const stats = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot.stats?.compactions }

  // Past the default 150000: compacted before the steer, not waited for, and the message says so (rows 2-4).
  pressure.set(mine, 160000)
  assert.equal(await send('fix the review'), `message sent to thread ${mine}; its context (160K tokens) is being summarized first`)
  assert.deepEqual(compactions, [[mine, '/compact', [], true, 0]], 'the compact command started before the message was steered')
  assert.equal(lastText(), `${line}\n\nYour coordinator sent a message:\nfix the review`)
  assert.equal(await stats(), 1, 'a compaction that left a summary is counted (row 6)')

  // Below the limit, a running thread, and a limit of 0: nothing is compacted (rows 2, 7).
  pressure.set(mine, 140000)
  assert.equal(await send('a'), `message sent to thread ${mine}`)
  assert.equal(lastText(), 'Your coordinator sent a message:\na')
  pressure.set(mine, 160000)
  live.get(mine).status = 'running'
  assert.equal(await send('b'), `message sent to thread ${mine}`)
  live.get(mine).status = 'idle'
  const post = async (changes, path = '/sensencajo/defaults', body = { changes }) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return res.status
  }
  assert.equal(await post({ threadCompactTokens: 0 }), 200)
  assert.equal(await send('c'), `message sent to thread ${mine}`)
  assert.equal(await post({ threadCompactTokens: 150000 }), 200)
  // A meter with no figure, or one that throws, compacts nothing.
  pressure.set(mine, undefined)
  assert.equal(await send('d'), `message sent to thread ${mine}`)
  pressure.set(mine, 'throw')
  assert.equal(await send('d2'), `message sent to thread ${mine}`)
  assert.equal(compactions.length, 1)

  // A preset without the compact command compacts nothing (row 2).
  pressure.set(mine, 200000)
  known = false
  assert.equal(await send('d3'), `message sent to thread ${mine}`)
  assert.equal(lastText(), 'Your coordinator sent a message:\nd3')
  known = true
  assert.equal(compactions.length, 1)

  // No history to compact is not counted; an error result, a rejection and a synchronous throw warn; the message still goes (rows 5, 8).
  compact = () => settled({ kind: 'success', text: 'No compactable history yet.' })
  await send('e')
  assert.equal(await stats(), 1)
  compact = () => settled({ kind: 'error', text: 'Compaction could not produce a useful summary.' })
  await send('f')
  await wait(20)
  assert.equal(lastText(), `${line}\n\nYour coordinator sent a message:\nf`)
  compact = () => Promise.reject(new Error('summarizer down'))
  await send('f2')
  await wait(20)
  assert.equal(lastText(), `${line}\n\nYour coordinator sent a message:\nf2`)
  compact = () => { throw new Error('no log') }
  assert.equal(await send('g'), `message sent to thread ${mine}`)
  assert.equal(lastText(), 'Your coordinator sent a message:\ng', 'nothing started: no line')
  known = 'throw'
  assert.equal(await send('g2'), `message sent to thread ${mine}`)
  known = true
  const notCompacted = `sensencajo: thread ${mine} not compacted, its message was delivered as it is: `
  assert.deepEqual(warnings.filter((w) => w.includes('not compacted')), [
    `${notCompacted}Compaction could not produce a useful summary.`,
    `${notCompacted}summarizer down`,
    `${notCompacted}no log`,
    `${notCompacted}registry down`,
  ])

  // The message is not held for the summary, which gets 3 minutes (row 3). It is kept until the thread's log has it (p2#7).
  const unread = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads[mine].unread?.map((m) => m.text.split('\n')[1]) }
  const event = (type, data) => ctx.listeners['session/event']({ id: mine }, { type, data })
  const read = (at) => event('user/message', { id: live.get(mine).steers.at(at).id, content: [] })
  for (const m of live.get(mine).steers) await event('user/message', m)
  assert.equal(await unread(), undefined)
  const timeout = mock.method(AbortSignal, 'timeout')
  let finish
  compact = () => new Promise((resolve) => { finish = resolve })
  assert.equal(await send('h'), `message sent to thread ${mine}; its context (200K tokens) is being summarized first`)
  assert.deepEqual(timeout.mock.calls.map((c) => c.arguments), [[180000]])
  timeout.mock.restore()
  assert.equal(lastText(), `${line}\n\nYour coordinator sent a message:\nh`)
  // Kept whether or not sensencajo started a summary: the owner's own /compact holds it too.
  pressure.set(mine, 1000)
  await send('i')
  await event('turn/start', { turn: 2 })
  assert.deepEqual(await unread(), ['h', 'i'], 'a turn that starts has read nothing yet')
  assert.ok(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads[mine].unread.every((m) => Date.now() - m.at < 10_000))
  await read(-2)
  assert.deepEqual(await unread(), ['i'])
  // DSH leaves what a turn did not read in its queue, however the turn ends.
  for (const kind of ['completed', 'error', 'blocked']) await event('turn/end', { turn: 2, reason: { kind } })
  assert.deepEqual(await unread(), ['i'])
  await read(-1)
  assert.equal(await unread(), undefined)
  // Kept before it is steered, since an idle thread may read it at once.
  live.get(mine).steer = function (m) {
    this.steers.push(m)
    // At once, as DSH's own emit does.
    for (const handler of ctx.handlers['session/event']) handler({ id: mine }, { type: 'user/message', data: m })
  }
  await send('j')
  assert.equal(await unread(), undefined)
  // A project removed while its thread is compacted counts nothing and raises nothing (row 10).
  assert.equal(await post(undefined, '/sensencajo/project/delete', { projectId: 'dot' }), 200)
  finish({ commandId: 'cmd-2', result: { kind: 'success', text: 'Compacted 3 history items (~9 tokens).', sourceEventSeq: 9 } })
  await wait(300)
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects), [])
})

test('a message no thread read before a reload is sent again once at start, after the resume notice (0035 P2)', async () => {
  const root = tmp()
  const repo = tmp()
  const at = Date.now() - 3_600_000
  const day = 86_400_000
  const thread = (extra = {}) => ({ projectId: 'dot', branch: 'sensencajo/dot', task: 't', lastReportedTurn: 0, unread: [{ id: 'a', text: 'first', at }, { id: 'b', text: 'second', at }], ...extra })
  const project = (id, extra = {}) => ({ id, name: id, dirs: [repo], ...extra })
  writeFileSync(join(root, 'store.json'), JSON.stringify({
    format: 1, defaults: {}, usageCursors: {},
    projects: { dot: project('dot'), shut: project('shut', { archivedAt: 1 }), rest: project('rest', { pausedAt: 1, held: [{ sessionId: 'holds', message: { id: 'a', role: 'user', content: [], source: { kind: 'agent-message' } } }] }) },
    threads: {
      failing: thread(), waits: thread(), cut: thread(), resolved: thread({ state: 'resolved', resolvedAt: Date.now() }), none: thread({ unread: undefined }),
      gone: thread({ removedAt: 1 }), boxed: thread(), shut: thread({ projectId: 'shut' }), orphan: thread({ projectId: 'no' }), holds: thread({ projectId: 'rest' }),
      stale: thread({ unread: [{ id: 'c', text: 'old', at: at - day }] }), partly: thread({ unread: [{ id: 'd', text: 'old', at: at - day }, { id: 'e', text: 'second', at }] }),
    },
  }))
  const sent = []
  const warned = []
  const events = [{ type: 'turn/start', data: { turn: 1 } }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'disposed' } } } }]
  let ctx
  const emit = (id, type, data) => ctx.listeners['session/event']({ id }, { type, data })
  // As DSH does: a message to an idle thread starts a turn at once, and the log has the message only then.
  const followup = (id) => (m) => {
    sent.push([id, m])
    if (id === 'cut') { emit(id, 'turn/start', { turn: sent.length }); emit(id, 'user/message', m) }
  }
  const services = {
    commands: { register: () => () => {} },
    agents: { get: () => undefined, list: () => [] },
    workspaceRegistry: { archivedSessionIds: ['boxed'] },
    sessionController: {
      resolveAgent: async (id) => (id === 'failing' ? { error: new Error('no failing') } : { agent: { id, session: { id }, followup: followup(id) } }),
      events: async ({ address, beforeSeq = 2 }) => ({ records: address.sessionId === 'cut' && beforeSeq > 0 ? [{ type: 'event', event: { seq: beforeSeq - 1, ...events[beforeSeq - 1] } }] : [], hasMore: address.sessionId === 'cut' && beforeSeq > 1 }),
    },
  }
  ctx = fakeCtx(services)
  ctx.logger.warn = (line) => warned.push(line)
  const injected = []
  const inject = ctx.inject
  ctx.inject = (names, fn) => { if (names.includes('workspaceRegistry') && names.includes('sessionController')) injected.push(fn); return inject.call(ctx, names, fn) }
  apply(ctx, { root })
  await wait(80)
  const text = (name, body = 'first\n\nsecond') => `<sensencajo-notice project="${name}">\nA reload came before you read this, so it may reach you twice.\n\n${body}\n</sensencajo-notice>`
  const got = () => sent.map(([id, m]) => [id, m.source.kind, m.content[0].text])
  const all = [
    ['cut', 'sensencajo-notice', '<sensencajo-notice project="dot">\nA reload stopped your turn before it finished. Pick up where you left off.\n</sensencajo-notice>'],
    ['waits', 'sensencajo-notice', text('dot')], ['cut', 'sensencajo-notice', text('dot')], ['resolved', 'sensencajo-notice', text('dot')], 
    ['holds', 'sensencajo-notice', text('rest', 'second')], ['partly', 'sensencajo-notice', text('dot', 'second')],
  ]
  assert.deepEqual(got(), all, 'the turn the resume notice starts does not count as reading the message')
  assert.deepEqual(warned.filter((w) => w.includes('sent again')), ['sensencajo: message for failing not sent again after a reload: no failing'])
  // A service that comes back runs the pass again: nothing is sent twice.
  assert.ok(injected.length > 0)
  for (const fn of injected) fn(ctx)
  await wait(80)
  assert.deepEqual(got().filter(([, , body]) => body.includes('second')).length, 5)
  // Resume sends the message the pause held under its own id, so the thread's copy stays until it is read.
  await wait(300)
  const saved = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  const { threads } = saved()
  assert.deepEqual([threads.holds.unread.map((m) => m.id === 'a'), threads.cut.unread, threads.stale.unread, threads.partly.unread.length], [[true, false], undefined, [], 1])
  // One not read yet waits under the id it was sent with last; one that could not be sent stays for the next start.
  assert.deepEqual(threads.waits.unread, ['first', 'second'].map((t) => ({ id: sent.find(([id]) => id === 'waits')[1].id, text: t, at })))
  assert.equal(threads.failing.unread.length, 2)
  // An unloaded copy writes nothing more over the store of the one that replaced it.
  ctx.dispose()
  await emit('waits', 'user/message', { id: threads.waits.unread[0].id })
  await wait(300)
  assert.equal(saved().threads.waits.unread.length, 2)
})

test('report discipline: mid-task turns are held; a report a crash left pending is sent at start only when the coordinator never got it', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  let running = 0
  let jobs = []
  const log = new Map()
  const reads = []
  const hubArchive = []
  let resolveError
  // A page record as DSH's sessionController.events returns it.
  const record = (seq, time, data) => ({ type: 'event', event: { type: 'user/message', seq, time, data } })
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [],
      followup(m) { this.followups.push(m); (log.get(sessionId) ?? log.set(sessionId, []).get(sessionId)).push(record(0, Date.now(), m)) }, steered: [], steer(m) { this.steered.push(m.id); this.followup(m) },
      ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const services = () => ({
    commands: { register: (def) => { command = def; return () => {} } },
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    subagents: { capacityOf: () => ({ running, limit: 8 }) },
    // 0041 row 1: a session's background jobs, as DSH's registry lists them.
    jobs: { list: (caller) => (caller === undefined ? [] : jobs.map((job) => ({ owner: caller, ...job }))) },
    workspaceRegistry: { archivedSessionIds: hubArchive, create: async () => ({ attachSession: async () => {} }), pinSession: async () => {} },
    sessionController: {
      resolveAgent: async (id) => resolveError !== undefined ? { error: resolveError } : ({ agent: live.get(id) ?? newAgent(id) }),
      // One record per page, read backward from the end, so paging and its stop are exercised.
      events: async ({ address, beforeSeq, maxMessages }) => {
        // The re-send reads 50 a page; the usage ledger's reads (200 a page) are not what this test counts.
        if (maxMessages === 50) reads.push([address.sessionId, beforeSeq])
        const all = log.get(address.sessionId) ?? []
        const end = beforeSeq === undefined ? all.length : all.findIndex((r) => r.event.seq >= beforeSeq)
        return { records: all.slice(Math.max(0, end - 1), end), hasMore: end > 1, cursor: 0 }
      },
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'f'.repeat(40), repositoryRoot: repo }) },
  })
  let ctx = fakeCtx(services())
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hubId = [...live.keys()][0]
  const hub = live.get(hubId)
  hub.followups.length = 0
  const thread = (await run('thread dot build it')).text.split(' ')[1]
  const turn = async (n, text) => {
    const event = (type, data) => ctx.listeners['session/event']({ id: thread }, { type, data })
    await event('turn/start', { turn: n })
    await event('assistant/message', { message: { content: [{ type: 'text', text }] } })
    await event('turn/end', { turn: n, reason: { kind: 'completed' } })
    await wait(0)
  }
  // What is on disk now; the store writes lazily, and flushes when it records a reported turn.
  const stored = () => { try { return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads[thread] ?? {} } catch { return {} } }

  // The thread's model calls, as its log holds them (0006 row 10).
  const spend = (seq, usage) => (log.get(thread) ?? log.set(thread, []).get(thread))
    .push({ type: 'event', event: { type: 'assistant/message', seq, time: Date.UTC(2026, 11, 19), data: { message: { source: { provider: 'ds', model: 'pro' } }, usage } } })
  const usageOf = (message) => /\nUsage since the last report: .*/.exec(message.content[0].text)?.[0].trim()

  // Held: the thread says it is working, or says nothing, while its background jobs or subagents run (0041 row 1).
  spend(1, { inputTokens: 100, cacheReadTokens: 900, outputTokens: 10 })
  running = 2
  jobs = [{ status: 'completed' }]
  await turn(1, 'Delegated the search.\nStatus: working')
  running = 0
  jobs = [{ status: 'killed' }, { status: 'running' }]
  await turn(2, 'Waiting on the build.')
  assert.equal(hub.followups.length, 0)
  assert.equal(stored().lastReportedTurn, undefined, 'a held turn is not marked reported')
  // Sent: a plain turn with no children, and a done turn even while children run.
  spend(2, { inputTokens: 5, cacheWriteTokens: 5, outputTokens: 1 })
  await turn(3, 'Found it.\nStatus: done')
  jobs = []
  spend(3, { inputTokens: 1, outputTokens: 2 })
  await turn(4, 'Nothing else.')
  assert.deepEqual(hub.followups.map((m) => [m.id, /status="(\w+)"/.exec(m.content[0].text)[1]]), [[`sensencajo-report-${thread}-3`, 'done'], [`sensencajo-report-${thread}-4`, 'unknown']])
  // The held turns' calls reach the next report; each report counts only what came after the one before.
  assert.deepEqual(hub.followups.map(usageOf), ['Usage since the last report: 110 uncached, 900 cached, 11 out', 'Usage since the last report: 1 uncached, 0 cached, 2 out'])
  assert.equal(stored().lastReportedTurn, 4)
  // 0041 row 1: working with nothing in flight would wait unheard, so it is reported; a stopping job still counts.
  hub.followups.length = 0
  jobs = [{ status: 'stopping' }]
  await turn(5, 'Committed.\nStatus: working')
  assert.equal(hub.followups.length, 0)
  // 0041 p1#6: the held turn is kept, so a reload that kills the job can resume it, and cleared once a turn reports.
  ctx.dispose()
  assert.equal(stored().heldTurn, 5)
  ctx = fakeCtx(services())
  apply(ctx, { root })
  await wait(0)
  // An unowned job, which DSH lists to every caller, starts no turn of the thread's (0041 p1#2).
  jobs = [{ status: 'failed' }, { status: 'running', owner: undefined }]
  await turn(6, 'Committed; waiting for your grant.\nStatus: working')
  assert.deepEqual(hub.followups.map((m) => [m.id, /status="(\w+)"/.exec(m.content[0].text)[1]]), [[`sensencajo-report-${thread}-6`, 'working']])
  assert.equal(stored().lastReportedTurn, 6)
  ctx.dispose()
  assert.equal(stored().heldTurn, undefined)
  assert.equal(stored().pendingReport, undefined, 'a delivered report is not left pending')

  // A crash between recording the turn and waking the coordinator leaves the report pending (0015 row 12).
  const file = join(root, 'store.json')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const lost = { turn: 5, id: `sensencajo-report-${thread}-5`, text: '<thread-report turn="5">lost</thread-report>', at: Date.now() - 1000 }
  const got = { turn: 6, id: `sensencajo-report-${thread}-6`, text: '<thread-report turn="6">got</thread-report>', at: Date.now() - 1000 }
  data.threads[thread].pendingReport = lost
  writeFileSync(file, JSON.stringify(data))
  hub.followups.length = 0
  live.delete(hubId)
  // Its log ends with records older than the report: reading stops at the first of them.
  // A newer report's id that lost's id is a prefix of does not count as lost's.
  log.set(hubId, [record(1, lost.at - 9000, {}), record(2, lost.at - 5000, { id: `${lost.id}0` })])
  reads.length = 0
  ctx = fakeCtx(services())
  apply(ctx, { root })
  await wait(0)
  await wait(0)
  assert.deepEqual(live.get(hubId)?.followups.map((m) => [m.id, m.content[0].text, m.source.kind]), [[lost.id, lost.text, 'sensencajo-report']], 'sent once, with its own id')
  assert.deepEqual(live.get(hubId).steered, [lost.id], '0053 row 1: sent again the same way')
  assert.deepEqual(reads, [[hubId, undefined]], 'one page: its records predate the report')
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).threads[thread].pendingReport, undefined)

  // One the coordinator's log already holds is not sent again, and is cleared.
  ctx.dispose()
  const again = JSON.parse(readFileSync(file, 'utf8'))
  again.threads[thread].pendingReport = got
  writeFileSync(file, JSON.stringify(again))
  // The report sits one page back, behind a newer record.
  log.set(hubId, [record(8, Date.now(), { id: got.id, role: 'user' }), record(9, Date.now(), {})])
  live.get(hubId).followups.length = 0
  reads.length = 0
  ctx = fakeCtx(services())
  apply(ctx, { root })
  await wait(0)
  await wait(0)
  assert.equal(live.get(hubId).followups.length, 0, 'never twice (0002 row 2)')
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).threads[thread].pendingReport, undefined)
  assert.deepEqual(reads, [[hubId, undefined], [hubId, 9]], 'paged back to the report')

  // A failed resend, and one whose coordinator is archived, are tried once and dropped.
  const restart = (pending) => {
    ctx.dispose()
    const d = JSON.parse(readFileSync(file, 'utf8'))
    d.threads[thread].pendingReport = pending
    writeFileSync(file, JSON.stringify(d))
    live.get(hubId).followups.length = 0
    log.set(hubId, [])
    ctx = fakeCtx(services())
    apply(ctx, { root })
  }
  resolveError = new Error('gone')
  restart({ ...lost, id: `${lost.id}-a` })
  await wait(0)
  await wait(0)
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).threads[thread].pendingReport, undefined, 'a failed resend is not retried')
  resolveError = undefined
  hubArchive.push(hubId)
  restart({ ...lost, id: `${lost.id}-b` })
  await wait(0)
  await wait(0)
  assert.equal(live.get(hubId).followups.length, 0, 'an archived coordinator gets nothing')
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).threads[thread].pendingReport, undefined)
  hubArchive.length = 0

  // A thread DSH has unloaded counts as having no running subagents: its silent turn reports.
  running = 3
  live.delete(thread)
  await turn(7, 'Back after a restart.')
  assert.deepEqual(live.get(hubId).followups.map((m) => m.id), [`sensencajo-report-${thread}-7`])
  ctx.dispose()
})

test('done gate: the owner\'s check runs in the worktree when a thread reports done, a failure goes back into the same turn, and the report carries the verdict', async () => {
  const root = tmp()
  const repoA = realpathSync(tmp())
  const repoB = realpathSync(tmp())
  let command
  const routes = {}
  const live = new Map()
  const runs = []
  const results = []
  const tools = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], steers: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) },
      steer(m) { (isNews(m) ? this.followups : this.steers).push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    tools: {},
    workspaceRegistry: { archivedSessionIds: [], archiveSession: async (id) => { services.workspaceRegistry.archivedSessionIds.push(id) } },
    sandboxPolicy: { resolve: ({ session }) => `policy of ${session.id}` },
    shell: {
      resolve: (request) => ({ ...request, resolved: true }),
      execute: async (spec) => { runs.push(spec); const next = results.shift(); return { result: async () => next } },
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'c'.repeat(40), repositoryRoot: repoA }), cleanupOf: async () => null },
  }
  const ctx = fakeCtx(services)
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const edit = async (changes) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ id: 'dot', changes })) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/project'].handler(req, res, { principal: { kind: 'owner' } })
    return res.body
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  assert.equal((await run(`project add Dot ${repoA} ${repoB}`)).kind, 'success')

  // Editing checks (row 2): objects of strings only, the project's folders only, trimmed, blank deletes.
  for (const bad of [['npm test'], 'npm test', { [repoA]: 1 }]) assert.equal((await edit({ checks: bad })).error, 'checks must be an object of commands')
  assert.equal((await edit({ checks: { '/elsewhere': 'x' } })).error, '/elsewhere is not a dir of project dot')
  assert.equal((await edit({ checks: { [repoA]: ' npm test ', [repoB]: 'make' } })).ok, true)
  assert.deepEqual((await state()).checks, { [repoA]: 'npm test', [repoB]: 'make' })
  assert.equal((await edit({ checks: { [repoB]: 'make check' } })).ok, true)
  assert.deepEqual((await state()).checks, { [repoA]: 'npm test', [repoB]: 'make check' }, 'a command changes')
  // 0039 row 4: trimmed at the ends, its inner newline kept.
  assert.equal((await edit({ checks: { [repoB]: '\n make\nmake lint \n' } })).ok, true)
  assert.equal((await state()).checks[repoB], 'make\nmake lint')
  assert.equal((await edit({ checks: { [repoB]: 'make check' } })).ok, true)
  await edit({ checks: { [repoB]: '  ' } })
  assert.deepEqual((await state()).checks, { [repoA]: 'npm test' })

  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const thread = (await run('thread dot build it')).text.split(' ')[1]
  const agent = live.get(thread)
  const worktree = `/w/sensencajo/dot-1`
  const say = (text) => ctx.listeners['session/event']({ id: thread }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  const stopping = (turn, signal = new AbortController().signal) => ctx.listeners['agent/turn-stopping']({ agent, turn, signal })
  const end = async (turn) => { await ctx.listeners['session/event']({ id: thread }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } }); await wait(0) }
  const out = (exitCode, extra = {}) => ({ exitCode, signal: null, timedOut: false, aborted: false, timeoutMs: 600000, stdout: { text: 'ok 1\nnot ok 2' }, stderr: { text: '' }, ...extra })

  // Turn 1: three failures. Two go back into the turn; the third is reported; a fourth stop runs nothing (rows 3, 5).
  await ctx.listeners['session/event']({ id: thread }, { type: 'turn/start', data: { turn: 1 } })
  results.push(out(1), out(1, { stderr: { text: 'boom' } }), out(2))
  await say('Built it.\nStatus: done')
  await stopping(1)
  await stopping(1)
  assert.equal(runs.length, 1, 'after a failure is sent back, the old done does not count: the thread must say it again')
  for (let i = 0; i < 3; i++) {
    await say('Built it.\nStatus: done')
    await stopping(1)
  }
  assert.equal(runs.length, 3, 'checkRetries + 1 runs a turn')
  assert.deepEqual(Object.entries(runs[0]).filter(([k]) => k !== 'signal'), [['command', 'npm test'], ['workdir', worktree], ['timeoutMs', 600000], ['sandboxPolicy', `policy of ${thread}`], ['env', { SENSENCAJO_BASE_COMMIT: 'c'.repeat(40) }], ['resolved', true]])
  assert.ok(runs[0].signal instanceof AbortSignal, 'the turn\'s signal stops the check')
  assert.equal(agent.steers.length, 2)
  assert.deepEqual([agent.steers[0].role, agent.steers[0].source], ['user', { kind: 'sensencajo-check' }])
  assert.equal(agent.steers[1].content[0].text, [
    "sensencajo ran this project's check, and it failed, so the task is not done yet.",
    'Command: npm test', `In: ${worktree}`, '[exit code: 1]', 'Failing lines:\nok 1\nnot ok 2\n[stderr]\nboom\nLast lines:\nok 1\nnot ok 2\n[stderr]\nboom',
    'Fix the cause, then end your turn with Status: done again.',
    'If the check contradicts the task, end your turn with Status: blocked and say what contradicts it.',
  ].join('\n'))
  await end(1)
  const report1 = hub.followups.at(-1).content[0].text
  assert.match(report1, /status="done" check="failed" dir=/)
  assert.match(report1, /\n\nCheck failed: npm test\n\[exit code: 2\]\nFailing lines:\nok 1\nnot ok 2\nLast lines:\nok 1\nnot ok 2\n<\/thread-report>$/)
  assert.deepEqual((await state()).threads[0].check.exitCode, 2)

  // Turn 2: a pass steers nothing and reports passed; other statuses and other agents run nothing.
  results.push(out(0))
  await say('Status: question')
  await stopping(2)
  await ctx.listeners['agent/turn-stopping']({ agent: hub, turn: 2, signal: new AbortController().signal })
  assert.equal(runs.length, 3, 'no run for a question, nor for the coordinator')
  await say('Fixed.\nStatus: done')
  await stopping(2)
  await end(2)
  assert.equal(agent.steers.length, 2)
  assert.match(hub.followups.at(-1).content[0].text, /check="passed"/)
  assert.doesNotMatch(hub.followups.at(-1).content[0].text, /Check failed/)
  assert.deepEqual([(await state()).threads[0].check.passed, (await state()).threads[0].check.exitCode], [true, 0])

  // Turn 3: a timeout reads as one; an aborted run records and sends nothing, and the report has no check.
  results.push(out(null, { timedOut: true, timeoutMs: 5 }))
  await say('Status: done')
  await stopping(3)
  assert.match(agent.steers.at(-1).content[0].text, /\n\[timed out after 5 ms\]\n/)
  const aborted = new AbortController()
  aborted.abort()
  results.push(out(null, { aborted: true }))
  await say('Status: done')
  await stopping(4, aborted.signal)
  assert.equal(results.length, 0, 'the aborted run was made')
  await end(4)
  assert.doesNotMatch(hub.followups.at(-1).content[0].text, / check=/)

  // Turn 5: without DSH's shell, the check is not run, and the record keeps its last result.
  const shell = services.shell
  delete services.shell
  await say('Status: done')
  await stopping(5)
  await end(5)
  assert.match(hub.followups.at(-1).content[0].text, /check="not-run"[^]*\n\nCheck not run: no shell service\n<\/thread-report>$/)
  assert.equal((await state()).threads[0].check.exitCode, null, 'the timed-out run is still the last result')
  services.shell = shell

  // A shell that throws is not-run with its reason; a killed run reads as one.
  services.shell = { resolve: () => { throw new Error('sandbox refused') }, execute: async () => {} }
  await say('Status: done')
  await stopping(6)
  await end(6)
  assert.match(hub.followups.at(-1).content[0].text, /\n\nCheck not run: sandbox refused\n<\/thread-report>$/)
  services.shell = shell
  results.push(out(null, { signal: 'SIGKILL', stdout: { text: 'x'.repeat(2500) }, stderr: { text: 'y'.repeat(2500) } }))
  await say('Status: done')
  await stopping(7)
  const killed = agent.steers.at(-1).content[0].text
  assert.match(killed, /\n\[killed by SIGKILL\]\ny{2000}\nFix the cause/, 'no failing line: the last 2000 characters of stdout, [stderr] and stderr read as one stream (0022 row 11)')
  await end(7)

  // 0022 row 8: a done report whose check failed is rework and owes no review; one whose check passed owes one.
  const spawnTool = tools.find(([id, t]) => id === hub.id && t.name === 'sensencajo_spawn_thread')[1]
  const statsBefore = (await state()).stats
  const grew = async () => Object.fromEntries(Object.entries((await state()).stats).map(([k, v]) => [k, v - (statsBefore[k] ?? 0)]).filter(([, v]) => v !== 0))
  const contracted = (await spawnTool.execute({ dir: repoA, title: 'build it', task: 'build it', criteria: CRITERIA }, { agent: hub })).split(' ')[1]
  const sayTo = (text) => ctx.listeners['session/event']({ id: contracted }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  const stopAt = (turn) => ctx.listeners['agent/turn-stopping']({ agent: live.get(contracted), turn, signal: new AbortController().signal })
  const endAt = async (turn) => { await ctx.listeners['session/event']({ id: contracted }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } }); await wait(0) }
  const owed = async () => (await state()).threads.find((t) => t.sessionId === contracted).reviewOwed
  results.push(out(1), out(1), out(1))
  for (let i = 0; i < 3; i++) { await sayTo('Status: done\nVerified: A1 failed'); await stopAt(1) }
  await endAt(1)
  assert.equal(await owed(), false)
  results.push(out(0))
  await sayTo('Status: done\nVerified: A1 passed')
  await stopAt(2)
  await endAt(2)
  assert.equal(await owed(), true)
  assert.match(hub.followups.at(-1).content[0].text, /status="done" check="passed" criteria="1\/1"/)
  // A check that passes on its second run is no first-try pass.
  results.push(out(1), out(0))
  await sayTo('Status: done\nVerified: A1 failed'); await stopAt(3)
  await sayTo('Status: done\nVerified: A1 passed'); await stopAt(3)
  await endAt(3)
  assert.match(hub.followups.at(-1).content[0].text, /status="done" check="passed"/)
  // 0022 row 16: a spawn, three failures sent back, three done reports of which only the second passed on its first run, each naming A1.
  assert.deepEqual(await grew(), { threads: 1, checkRetries: 3, doneReports: 3, firstTryPasses: 1, criteriaNamed: 3, criteriaTotal: 3 })
  // Owed or not, the owner's own resolve goes through, and a resolved thread owes nothing.
  assert.equal((await run(`thread resolve ${contracted}`)).kind, 'success')
  assert.equal(await owed(), false)
  // The coordinator may discard owed work: archive is never refused for a review.
  const discarded = (await spawnTool.execute({ dir: repoA, title: 'try it', task: 'try it', criteria: CRITERIA }, { agent: hub })).split(' ')[1]
  results.push(out(0))
  await ctx.listeners['session/event']({ id: discarded }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Status: done' }] } } })
  await ctx.listeners['agent/turn-stopping']({ agent: live.get(discarded), turn: 1, signal: new AbortController().signal })
  await ctx.listeners['session/event']({ id: discarded }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  await wait(0)
  const closeTool = tools.find(([id, t]) => id === hub.id && t.name === 'sensencajo_close_thread')[1]
  await assert.rejects(closeTool.execute({ thread: discarded, action: 'resolve' }), /owes a review/)
  assert.match(await closeTool.execute({ thread: discarded, action: 'archive' }), /archived/)
  assert.equal((await state()).threads.find((t) => t.sessionId === discarded).state, 'archived')

  // No run for a removed thread, nor for a folder without a check.
  const before = runs.length
  const other = (await run(`thread dot dir=${repoB} other`)).text.split(' ')[1]
  ctx.listeners['session/event']({ id: other }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Status: done' }] } } })
  await ctx.listeners['agent/turn-stopping']({ agent: live.get(other), turn: 1, signal: new AbortController().signal })
  assert.equal(runs.length, before, 'repoB has no check')

  // Row 1 (LOCKED): only the owner's stored command reaches the shell, and no tool takes one.
  assert.deepEqual([...new Set(runs.map((r) => r.command))], ['npm test'])
  // A folder dropped from the project drops its check.
  assert.equal((await edit({ dirs: [repoB] })).ok, true)
  assert.deepEqual((await state()).checks, {})
  // A removed thread runs nothing, whatever its project's checks.
  assert.equal((await edit({ dirs: [repoA, repoB], checks: { [repoA]: 'npm test' } })).ok, true)
  assert.equal((await run('project rm dot')).kind, 'success')
  await say('Status: done')
  await stopping(8)
  assert.equal(runs.length, before)
  ctx.dispose()
})

test('a re-send at start leaves alone a report a live wake is still sending', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) }, steer(m) { this.followup(m) },
      ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  let slow = false
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    workspaceRegistry: { archivedSessionIds: [], create: async () => ({ attachSession: async () => {} }), pinSession: async () => {} },
    sessionController: {
      resolveAgent: async (id) => { if (slow) await gate; return { agent: live.get(id) } },
      events: async () => ({ records: [], hasMore: false, cursor: 0 }),
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'd'.repeat(40), repositoryRoot: repo }) },
  }
  const ctx = fakeCtx(services)
  // Keep the start-up callbacks, to run the re-send again as a service remount would.
  const injected = []
  const inject = ctx.inject
  ctx.inject = (names, fn) => { injected.push([names, fn]); inject(names, fn) }
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  hub.followups.length = 0
  const thread = (await run('thread dot build')).text.split(' ')[1]
  slow = true
  await ctx.listeners['session/event']({ id: thread }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  await wait(0)
  const resend = injected.find(([names]) => names.includes('sessionController') && names.includes('workspaceRegistry'))[1]
  resend(ctx)
  await wait(0)
  release()
  await wait(0)
  await wait(0)
  assert.equal(hub.followups.length, 1, 'the report arrives once (0002 row 2)')
  ctx.dispose()
})

test('close tool: the coordinator resolves and archives its own threads as the owner would, never stopping one', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  const registered = []
  const archived = []
  const archiveCalls = []
  let busy = false
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followup: () => {},
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { registered.push([sessionId, tool]); return () => { tool.gone = true } }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    workspaceRegistry: {
      archivedSessionIds: archived, create: async () => ({ attachSession: async () => {} }), pinSession: async () => {},
      archiveSession: async (id, options) => {
        archiveCalls.push([id, options])
        if (busy) throw Object.assign(new Error('busy'), { activity: [{ kind: 'turn' }, { kind: 'subagent' }] })
        archived.push(id)
      },
    },
    worktrees: {
      create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }),
      cleanupOf: async () => ({ status: 'removed' }),
    },
  })
  apply(ctx, { root, maxOpenThreads: 2 })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run(`project add Two ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = registered[0][0]
  const close = registered.find(([, t]) => t.name === 'sensencajo_close_thread')[1]
  assert.deepEqual(registered.filter(([, t]) => t.name === 'sensencajo_close_thread').map(([id]) => id), [hub], 'coordinators only')
  assert.match(close.description, /^Close one of project Dot's threads\. resolve: mark it done; this frees its slot/)
  assert.match(close.description, /always keeps its branch; it takes no step until the owner unarchives it\. Only this project's threads can be closed\.$/)
  assert.deepEqual(close.parameters.properties.action.enum, ['resolve', 'archive'])

  const a = (await run('thread dot one')).text.split(' ')[1]
  const b = (await run('thread dot two')).text.split(' ')[1]
  const foreign = (await run('thread two other')).text.split(' ')[1]
  assert.equal((await run('thread dot three')).kind, 'error', 'the cap is full')

  // Refused before anything changes (row 3).
  await assert.rejects(close.execute({ thread: a, action: 'stop' }), /^Error: action must be resolve or archive$/)
  await assert.rejects(close.execute({ thread: foreign, action: 'resolve' }), new RegExp(`^Error: ${foreign} is not a thread of project dot$`))
  await assert.rejects(close.execute({ thread: hub, action: 'archive' }), new RegExp(`^Error: ${hub} is not a thread of project dot$`))
  assert.equal(archiveCalls.length, 0)

  // resolve: the command's reply; a running thread is refused; a resolved one frees its slot (row 4).
  live.get(a).status = 'running'
  await assert.rejects(close.execute({ thread: a, action: 'resolve' }), new RegExp(`^Error: thread ${a} is working; resolve it once its turn ends$`))
  live.get(a).status = 'idle'
  assert.equal(await close.execute({ thread: a, action: 'resolve' }), `thread ${a} resolved; it reopens when it starts a new turn`)
  assert.equal((await run('thread dot three')).kind, 'success', 'a resolved thread frees its slot')

  // archive: never stops the thread; DSH's busy refusal tells the coordinator to wait (rows 5, 6).
  busy = true
  await assert.rejects(close.execute({ thread: b, action: 'archive' }),
    new RegExp(`^Error: thread ${b} is still working \\(turn, subagent\\); wait for its report, or ask the owner to stop it$`))
  assert.match((await run(`thread archive ${b}`)).text, /add stop to stop it and archive$/, 'the owner\'s command keeps its hint')
  busy = false
  assert.equal(await close.execute({ thread: b, action: 'archive' }), `thread ${b} archived; worktree removed`)
  assert.ok(archiveCalls.every(([, options]) => options.stopActivity === undefined), 'no stopActivity from the tool or a plain archive')
  assert.equal(await close.execute({ thread: b, action: 'archive' }), `thread ${b} was already archived; worktree removed`)

  // A removed thread is no longer the coordinator's.
  assert.equal((await run('project rm dot')).kind, 'success')
  await assert.rejects(close.execute({ thread: a, action: 'resolve' }), new RegExp(`^Error: ${a} is not a thread of project dot$`))
  ctx.dispose()
  assert.equal(close.gone, true, 'unloading disposes the tool with the others')
  const stored = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads
  assert.deepEqual([stored[a].state, stored[foreign].state], ['resolved', undefined], 'resolve stores resolved; a refused call changed nothing')
})

test('memory consolidation: one request at 75% of memoryMaxChars, a rewrite that archives first, and the refusals', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  const registered = []
  const archived = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [],
      followup(m) { this.followups.push(m) },
      ctx: {
        effect: (fn) => fn(),
        inject: (_names, fn) => { fn({ systemPrompt: { section: () => {} } }); return { dispose: () => {} } },
        tools: { register: (tool) => { registered.push([sessionId, tool]); return () => {} }, restrict: () => () => {} },
      },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    workspaceRegistry: { archivedSessionIds: archived, create: async () => ({ attachSession: async () => {} }), pinSession: async () => {} },
  })
  // A 100-character limit asks at 75.
  apply(ctx, { root, memoryMaxChars: 100 })
  const run = async (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  const memoryDir = join(root, 'projects', 'dot', 'memory')
  const index = join(memoryDir, 'MEMORY.md')
  const stored = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot }
  // No coordinator yet: nothing is sent and nothing recorded.
  await run(`memory append dot ${'a'.repeat(70)}`)
  assert.equal((await stored()).memoryConsolidation, undefined)
  assert.equal((await run('memory set dot - one fact')).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = registered[0][0]
  const tool = (name) => registered.find(([id, t]) => id === hub && t.name === name)[1]
  const append = tool('sensencajo_memory_append')
  const rewrite = tool('sensencajo_memory_rewrite')
  assert.equal(registered.filter(([, t]) => t.name === 'sensencajo_memory_rewrite').length, 1, 'coordinators only')
  // Every line of a file, retired, so a rewrite that is not about the guard passes it.
  const retireAll = (file = index) => readFileSync(file, 'utf8').split('\n').filter((line) => line.trim() !== '').map((line) => ({ line, why: 'test' }))
  live.get(hub).followups.length = 0

  // Under 75: no request. Crossing it: one request, recorded first. A further append: none.
  await append.execute({ text: 'short', source: 'owner' })
  await wait(10)
  assert.equal(live.get(hub).followups.length, 0)
  await append.execute({ text: 'b'.repeat(50), source: 'owner' })
  await wait(10)
  const length = readFileSync(index, 'utf8').trim().length
  assert.equal((await stored()).memoryConsolidation, 'asked')
  assert.equal(live.get(hub).followups.length, 1)
  assert.equal(live.get(hub).followups[0].source.kind, 'sensencajo-memory')
  assert.equal(live.get(hub).followups[0].content[0].text, `Project memory is ${length} of 100 characters. Consolidate it: read it with sensencajo_memory_read, then replace it with sensencajo_memory_rewrite: merge repeated facts, drop facts that later lines replace, and move detail into topics, keeping one dated line per durable fact.`)
  await run('memory append dot one more')
  await wait(10)
  assert.equal(live.get(hub).followups.length, 1, 'asked once')
  const asked = readFileSync(index, 'utf8')
  await run('memory set dot - one fact')
  assert.equal((await stored()).memoryConsolidation, undefined, 'memory set below the threshold clears the request')
  writeFileSync(index, asked)
  await append.execute({ text: 'again', source: 'owner' })
  await wait(10)
  assert.equal(live.get(hub).followups.length, 2)
  live.get(hub).followups.length = 1

  // Refused: blank text, an index past the limit, a missing topic, a bad topic; none of them archives or writes.
  const before = readFileSync(index, 'utf8')
  await assert.rejects(rewrite.execute({ text: '  ' }), /^Error: text must be non-empty$/)
  await assert.rejects(rewrite.execute({ text: 'x'.repeat(101) }), /^Error: memory rewrite is 101 characters; keep it under 100$/)
  await assert.rejects(rewrite.execute({ text: 'x', topic: 'api' }), /^Error: no memory topic api; start it with sensencajo_memory_append$/)
  await assert.rejects(rewrite.execute({ text: 'x', topic: 'rules' }), /^Error: topic must be/)
  await assert.rejects(rewrite.execute({ text: 'x', topic: 'rules', retired: 'x' }), /^Error: topic must be/, '0011 row 14\'s checks come before the guard')
  await assert.rejects(rewrite.execute({ text: ' ', retired: 'x' }), /^Error: text must be non-empty$/)
  assert.equal(readFileSync(index, 'utf8'), before)
  assert.equal(existsSync(join(memoryDir, 'archive')), false)
  writeFileSync(join(memoryDir, 'archive'), 'not a folder')
  await assert.rejects(rewrite.execute({ text: '- 2026-12-17: one fact', retired: retireAll() }), /EEXIST|ENOTDIR/)
  assert.equal(readFileSync(index, 'utf8'), before, 'a failed archive copy writes nothing')
  rmSync(join(memoryDir, 'archive'))
  writeFileSync(join(memoryDir, 'blank.md'), '\n')
  await assert.rejects(rewrite.execute({ text: 'x', topic: 'blank' }), /^Error: no memory topic blank; start it with sensencajo_memory_append$/)
  rmSync(join(memoryDir, 'blank.md'))

  // 0022 row 14: no line leaves unaccounted for. A line kept as it is (whatever its indentation) or retired passes; any other refuses, naming the first 10, and writes nothing.
  const current = before.split('\n').filter((line) => line.trim() !== '')
  for (const bad of ['x', [{ line: 'x' }], [{ line: 'x', why: ' ' }], [null]]) await assert.rejects(rewrite.execute({ text: 'x', retired: bad }), /^Error: retired must be a list of \{ line, why \}, both non-empty$/)
  await assert.rejects(rewrite.execute({ text: `- 2026-12-17: new\n   ${current[0]}   \n- 2026-12-17: newer`, retired: [{ line: 'no such line', why: 'ignored' }] }),
    { message: [`memory rewrite refused: ${current.length - 1} lines of the current file are neither kept nor retired:`, ...current.slice(1, 11), 'Keep each one as it is, or list it under retired with why.'].join('\n') })
  assert.equal(readFileSync(index, 'utf8'), before)
  assert.equal(existsSync(join(memoryDir, 'archive')), false, 'a refused rewrite archives nothing')

  // A rewrite archives the old file, writes the new one and clears the request; a later crossing asks again.
  // 0022 row 15: each retired line goes to archive/retired.md with its date and why; the reply counts them.
  const reply = await rewrite.execute({ text: '- 2026-12-17: one fact\n', retired: [...current.map((line) => ({ line: ` ${line} `, why: 'merged into\none fact' })), { line: 'no such line', why: 'ignored' }] })
  const [, archive] = /the previous version is at ([^;]+)/.exec(reply)
  const retiredLog = join(memoryDir, 'archive', 'retired.md')
  assert.match(reply, new RegExp(`^memory rewritten: ${before.trim().length} → 22 characters; the previous version is at [^;]+; ${current.length} lines retired, logged in ${retiredLog}$`))
  assert.deepEqual(readFileSync(retiredLog, 'utf8').split('\n').slice(0, -1).map((line) => line.replace(/^- \d{4}-\d{2}-\d{2}: /, '')), current.map((line) => `${line} — merged into one fact`))
  assert.deepEqual([(await stored()).stats.memoryRewrites, (await stored()).stats.linesRetired], [1, current.length], 'a refused rewrite counts nothing (0022 row 16)')
  assert.match(archive, new RegExp(`^${memoryDir}/archive/MEMORY-\\d{8}T\\d{6}Z\\.md$`))
  assert.equal(readFileSync(archive, 'utf8'), before)
  assert.equal(readFileSync(index, 'utf8'), '- 2026-12-17: one fact\n')
  assert.equal((await stored()).memoryConsolidation, undefined)
  await run(`memory set dot ${'d'.repeat(80)}`)
  await wait(10)
  assert.equal(live.get(hub).followups.length, 1, 'memory set never asks')
  await run('memory set dot - one fact')
  await append.execute({ text: 'c'.repeat(60), source: 'owner' })
  await wait(10)
  assert.equal(live.get(hub).followups.length, 2, 'asked again after the rewrite cleared it')

  // A second rewrite in the same second keeps the first copy; a topic is rewritten with no length cap.
  const firstText = readFileSync(index, 'utf8')
  const second = /the previous version is at ([^;]+)/.exec(await rewrite.execute({ text: '- 2026-12-17: kept', retired: retireAll() }))[1]
  const third = /the previous version is at ([^;]+)/.exec(await rewrite.execute({ text: '- 2026-12-17: kept again', retired: retireAll() }))[1]
  assert.notEqual(second, third)
  assert.deepEqual([readFileSync(second, 'utf8'), readFileSync(third, 'utf8')], [firstText, '- 2026-12-17: kept\n'], 'each copy is the file it replaced')
  await rewrite.execute({ text: '- 2026-12-17: x', retired: retireAll() })
  live.get(hub).followups.length = 0
  await append.execute({ text: 'e'.repeat(60), topic: 'api', source: 'owner' })
  await wait(10)
  assert.equal(live.get(hub).followups.length, 1, 'a new topic\'s index line that crosses the threshold asks')
  assert.match(await rewrite.execute({ text: '- 2026-12-17: x', retired: retireAll() }), /; MEMORY\.md no longer names topics api: add a line 'topic <name>: …' for each to keep it listed$/)
  assert.doesNotMatch(await rewrite.execute({ text: '- 2026-12-17: topic api: the API', retired: retireAll() }), /no longer names/)
  // A topic's rewrite is guarded the same way, its retired lines logged beside MEMORY.md's.
  // A repeated line counts once; a retired entry naming a kept line is ignored; of two entries for one line, the last why is logged.
  writeFileSync(join(memoryDir, 'dup.md'), '- a\n- a\n- b\n- c\n')
  await assert.rejects(rewrite.execute({ text: '- b', topic: 'dup' }), /^Error: memory rewrite refused: 2 lines of the current file are neither kept nor retired:\n- a\n- c\n/)
  assert.match(await rewrite.execute({ text: '- b', topic: 'dup', retired: [{ line: '- a', why: 'first' }, { line: '- a', why: 'merged' }, { line: '- b', why: 'kept anyway' }, { line: '- c', why: 'stale' }] }), /; 2 lines retired, logged in /)
  assert.deepEqual(readFileSync(retiredLog, 'utf8').split('\n').slice(-3, -1).map((line) => line.replace(/^- \d{4}-\d{2}-\d{2}: /, '')), ['- a — merged', '- c — stale'])
  const many = Array.from({ length: 12 }, (_, i) => `- 2026-12-17: fact ${i}`)
  writeFileSync(join(memoryDir, 'many.md'), `${many.join('\n')}\n`)
  await assert.rejects(rewrite.execute({ text: 'x', topic: 'many' }), { message: ['memory rewrite refused: 12 lines of the current file are neither kept nor retired:', ...many.slice(0, 10), 'Keep each one as it is, or list it under retired with why.'].join('\n') })
  await assert.rejects(rewrite.execute({ text: 'y'.repeat(300), topic: 'api' }), /^Error: memory rewrite refused: 1 lines of the current file/)
  assert.match(await rewrite.execute({ text: 'y'.repeat(300), topic: 'api', retired: retireAll(join(memoryDir, 'api.md')) }), /^memory rewritten: \d+ → 300 characters; the previous version is at .*\/archive\/api-\d{8}T\d{6}Z(-\d+)?\.md; 1 lines retired, logged in .*\/archive\/retired\.md$/)
  assert.equal(readFileSync(join(memoryDir, 'api.md'), 'utf8'), `${'y'.repeat(300)}\n`)
  // An archived coordinator is asked nothing, and nothing is recorded.
  archived.push(hub)
  await append.execute({ text: 'f'.repeat(70), source: 'owner' })
  await wait(10)
  assert.equal((await stored()).memoryConsolidation, undefined)
  assert.equal(live.get(hub).followups.length, 1)
  ctx.dispose()
})

test('scope: a done report names the files a thread changed outside its scope, tracked or new; a failed listing leaves both out (0022 rows 18-19)', async () => {
  const root = tmp()
  const repo = tmp()
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
  git('init', '-q')
  git('config', 'user.email', 't@t')
  git('config', 'user.name', 't')
  mkdirSync(join(repo, 'src'))
  mkdirSync(join(repo, 'docs'))
  for (const [file, text] of [['src/a.js', 'a'], ['docs/x.md', 'x'], ['.gitignore', 'build/\n']]) writeFileSync(join(repo, file), text)
  git('add', '-A')
  git('commit', '-qm', 'base')
  const base = git('rev-parse', 'HEAD')
  let command
  let baseCommit = base
  const live = new Map()
  const tools = []
  const warned = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) }, steer(m) { if (isNews(m)) this.followups.push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    worktrees: { create: async (_a, { name }) => ({ path: repo, branch: name, baseCommit, repositoryRoot: repo }) },
  })
  ctx.logger.warn = (text) => warned.push(text)
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const spawn = tools.find(([id, t]) => id === hub.id && t.name === 'sensencajo_spawn_thread')[1]
  const report = async (turn, scope, text = 'Status: done\nVerified: A1 passed') => {
    const thread = (await spawn.execute({ dir: repo, title: 'edit src', task: 'edit src', criteria: CRITERIA, ...(scope === undefined ? {} : { scope }) }, { agent: hub })).split(' ')[1]
    await ctx.listeners['session/event']({ id: thread }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
    await ctx.listeners['session/event']({ id: thread }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
    await wait(100)
    // Resolved, so the next spawn has a slot under the open-thread cap.
    assert.equal((await run(`thread resolve ${thread}`)).kind, 'success')
    return hub.followups.at(-1).content[0].text
  }

  // In scope: src/a.js, a nested file, a dotfile and a non-ASCII name under src; outside: a tracked edit, a committed
  // change, a new file and a new folder (one entry); ignored files are no change.
  writeFileSync(join(repo, 'src', 'a.js'), 'b')
  mkdirSync(join(repo, 'src', 'lib', 'deep'), { recursive: true })
  writeFileSync(join(repo, 'src', 'lib', 'deep', 'b.test.js'), 't')
  writeFileSync(join(repo, 'src', '.env'), 'e')
  writeFileSync(join(repo, 'src', 'ф.js'), 'f')
  mkdirSync(join(repo, 'vendor', 'pkg'), { recursive: true })
  for (let i = 0; i < 30; i++) writeFileSync(join(repo, 'vendor', 'pkg', `${i}.js`), 'v')
  writeFileSync(join(repo, 'docs', 'x.md'), 'y')
  writeFileSync(join(repo, 'notes.txt'), 'n')
  mkdirSync(join(repo, 'build'))
  writeFileSync(join(repo, 'build', 'out.js'), 'o')
  writeFileSync(join(repo, 'README.md'), 'r')
  git('add', 'README.md')
  git('commit', '-qm', 'readme')
  const text = await report(1, ['src/**'])
  assert.match(text, /status="done" criteria="1\/1" scope="4 outside" dir=/)
  assert.match(text, /\n\nChanged outside scope: README\.md, docs\/x\.md, notes\.txt, vendor\/\n/)
  // A nested glob: only test files anywhere under src are inside.
  const nested = await report(1, ['src/**/*.test.js', 'docs/*.md'])
  assert.match(nested, /scope="7 outside"/)
  for (const file of ['README.md', 'src/a.js', 'notes.txt', 'src/.env', 'src/ф.js', 'vendor/']) assert.ok(nested.split('Changed outside scope: ')[1].split('\n')[0].split(', ').includes(file), file)
  assert.doesNotMatch(nested, /b\.test\.js|docs\/x\.md/)
  // At most 20 paths in the line; the attribute keeps the whole count.
  for (let i = 0; i < 25; i++) writeFileSync(join(repo, `n${i}.txt`), 'n')
  const many = await report(1, ['src/**'])
  assert.match(many, /scope="29 outside"/)
  assert.equal(many.split('Changed outside scope: ')[1].split('\n')[0].split(', ').length, 21)
  assert.match(many, /, … and 9 more\n/)
  for (let i = 0; i < 25; i++) rmSync(join(repo, `n${i}.txt`))
  // All inside, or no scope: neither the attribute nor the line; nor for a report that is not done.
  assert.doesNotMatch(await report(1, ['**']), /scope=|Changed outside scope/)
  assert.doesNotMatch(await report(1, undefined), /scope=|Changed outside scope/)
  assert.doesNotMatch(await report(1, ['src/**'], 'Status: blocked'), /scope=|Changed outside scope/)
  // A listing that fails leaves both out, and is logged; the report still goes.
  baseCommit = 'f'.repeat(40)
  const failed = await report(1, ['src/**'])
  assert.match(failed, /^<thread-report [^>]*status="done" criteria="1\/1" dir=/)
  assert.match(warned.at(-1), /^sensencajo: scope of session-\S+ not checked: /)
  ctx.dispose()
})

test('check files: the owner names them per folder; a done thread that changed one is sent back before its check runs, unless its scope names it (0034 P1)', async () => {
  const root = tmp()
  const repo = tmp()
  const other = tmp()
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
  git('init', '-q')
  git('config', 'user.email', 't@t')
  git('config', 'user.name', 't')
  mkdirSync(join(repo, 'src'))
  for (const [file, text] of [['src/a.js', 'a'], ['vitest.config.ts', 'c'], ['.gitignore', 'build/\n']]) writeFileSync(join(repo, file), text)
  git('add', '-A')
  git('commit', '-qm', 'base')
  let baseCommit = git('rev-parse', 'HEAD')
  let command
  const live = new Map()
  const tools = []
  const warned = []
  const routes = {}
  const runs = []
  const ok = { exitCode: 0, signal: null, timedOut: false, aborted: false, timeoutMs: 600000, stdout: { text: '' }, stderr: { text: '' } }
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], steers: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) }, steer(m) { (isNews(m) ? this.followups : this.steers).push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    shell: { resolve: (request) => request, execute: async (spec) => { runs.push(spec); return { result: async () => ok } } },
    worktrees: { create: async (_a, { name }) => ({ path: repo, branch: name, baseCommit, repositoryRoot: repo }) },
  })
  ctx.logger.warn = (text) => warned.push(text)
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const edit = async (changes) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ id: 'dot', changes })) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/project'].handler(req, res, { principal: { kind: 'owner' } })
    return res.body
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  assert.equal((await run(`project add Dot ${repo} ${other}`)).kind, 'success')

  // Row 2: an object of comma-separated globs by folder, the project's folders only, trimmed; blank removes; a folder
  // removed from the project drops its list.
  for (const bad of [['x'], 'x', { [repo]: ['x'] }]) assert.equal((await edit({ checkFiles: bad })).error, 'checkFiles must be an object of comma-separated globs')
  assert.equal((await edit({ checkFiles: { '/elsewhere': 'x' } })).error, '/elsewhere is not a dir of project dot')
  assert.equal((await edit({ checks: { [repo]: 'npm test' }, checkFiles: { [repo]: ' vitest.config.*, ,test/baseline/** ', [other]: 'Makefile' } })).ok, true)
  assert.deepEqual((await state()).checkFiles, { [repo]: ['vitest.config.*', 'test/baseline/**'], [other]: ['Makefile'] })
  await edit({ checkFiles: { [other]: ' ' } })
  assert.deepEqual((await state()).checkFiles, { [repo]: ['vitest.config.*', 'test/baseline/**'] })
  await edit({ checkFiles: { [other]: 'Makefile' } })
  await edit({ dirs: [repo] })
  assert.deepEqual((await state()).checkFiles, { [repo]: ['vitest.config.*', 'test/baseline/**'] })

  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const spawn = tools.find(([id, t]) => id === hub.id && t.name === 'sensencajo_spawn_thread')[1]
  const start = async (scope) => (await spawn.execute({ dir: repo, title: 'edit src', task: 'edit src', criteria: CRITERIA, ...(scope === undefined ? {} : { scope }) }, { agent: hub })).split(' ')[1]
  const done = async (thread, turn, signal = new AbortController().signal) => {
    await ctx.listeners['session/event']({ id: thread }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Status: done\nVerified: A1 passed' }] } } })
    await ctx.listeners['agent/turn-stopping']({ agent: live.get(thread), turn, signal })
  }
  const end = async (thread, turn) => {
    await ctx.listeners['session/event']({ id: thread }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
    await wait(100)
    return hub.followups.at(-1).content[0].text
  }

  // Row 3: a changed config and a new baseline file in a new folder (p1#4) stop the check; a src edit does not count.
  writeFileSync(join(repo, 'src', 'a.js'), 'b')
  writeFileSync(join(repo, 'vitest.config.ts'), 'loosened')
  mkdirSync(join(repo, 'test', 'baseline'), { recursive: true })
  writeFileSync(join(repo, 'test', 'baseline', 'snap.json'), '{}')
  const sent = await start(['src/**'])
  await done(sent, 1)
  assert.equal(runs.length, 0, 'the check is not run')
  const steered = live.get(sent).steers
  assert.deepEqual([steered.length, steered[0].source], [1, { kind: 'sensencajo-check' }])
  assert.equal(steered[0].content[0].text, [
    "sensencajo did not run this project's check: the change edits files the check depends on.",
    'Files: vitest.config.ts, test/baseline/snap.json',
    `They are the owner's. Make them match the base commit again: git diff ${baseCommit} -- vitest.config.ts test/baseline/snap.json shows what changed; delete any of them that is new.`,
    'Then end your turn with Status: done again.',
    'If the task needs them changed, end your turn with Status: blocked and say why.',
  ].join('\n'))
  assert.deepEqual((await state()).threads.find((t) => t.sessionId === sent).check.edited, ['vitest.config.ts', 'test/baseline/snap.json'])
  // Retries spent: the report carries the failed check.
  await done(sent, 1)
  await done(sent, 1)
  assert.equal(live.get(sent).steers.length, 2, 'checkRetries sends back twice')
  assert.match(await end(sent, 1), /check="failed"[^]*\n\nCheck failed: npm test\n\[not run: check files edited\]\nCheck files edited: vitest\.config\.ts, test\/baseline\/snap\.json\n/)
  assert.equal(runs.length, 0)
  assert.equal((await run(`thread resolve ${sent}`)).kind, 'success')

  // A scope that names them lets the check run; so does a folder with no check files.
  const named = await start(['src/**', 'vitest.config.*', 'test/baseline/**'])
  await done(named, 1)
  assert.deepEqual([runs.length, live.get(named).steers.length], [1, 0])
  await end(named, 1)
  assert.equal((await run(`thread resolve ${named}`)).kind, 'success')
  await edit({ checkFiles: { [repo]: '' } })
  const free = await start(['src/**'])
  await done(free, 1)
  assert.equal(runs.length, 2)
  await end(free, 1)
  assert.equal((await run(`thread resolve ${free}`)).kind, 'success')

  // p1#6: a check file moved away is caught under its old path; p1#8: an aborted turn records and sends nothing.
  await edit({ checkFiles: { [repo]: 'vitest.config.*' } })
  git('checkout', '--', 'vitest.config.ts')
  git('mv', 'vitest.config.ts', 'cfg.ts')
  git('commit', '-qm', 'move the config')
  const moved = await start(['src/**'])
  const aborted = new AbortController()
  aborted.abort()
  await done(moved, 1, aborted.signal)
  assert.deepEqual([live.get(moved).steers.length, (await state()).threads.find((t) => t.sessionId === moved).check], [0, undefined])
  await done(moved, 1)
  assert.match(live.get(moved).steers[0].content[0].text, /\nFiles: vitest\.config\.ts\n/)
  await end(moved, 1)
  assert.equal((await run(`thread resolve ${moved}`)).kind, 'success')

  // Row 4: a listing that fails is logged, and the check runs as before.
  baseCommit = 'f'.repeat(40)
  const unlisted = await start(['src/**'])
  await done(unlisted, 1)
  assert.equal(runs.length, 3)
  assert.ok(warned.some((line) => line.startsWith(`sensencajo: check files of ${unlisted} not listed, the check runs as before: `)), warned.join('\n'))
  ctx.dispose()
})

test('one run of the suite: the gate records the commit it tested, the protocols defer to it, and the brief cites it (0036 P1)', async () => {
  const root = tmp()
  const repo = tmp()
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
  git('init', '-q')
  git('config', 'user.email', 't@t')
  git('config', 'user.name', 't')
  writeFileSync(join(repo, 'a.js'), 'a')
  git('add', '-A')
  git('commit', '-qm', 'base')
  const baseCommit = git('rev-parse', 'HEAD')
  let command
  const live = new Map()
  const tools = []
  const sections = []
  const routes = {}
  const runs = []
  const ok = { exitCode: 0, signal: null, timedOut: false, aborted: false, timeoutMs: 600000, stdout: { text: '' }, stderr: { text: '' } }
  let result = ok
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], steers: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) }, steer(m) { (isNews(m) ? this.followups : this.steers).push(m) },
      ctx: {
        effect: (fn) => fn(),
        tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} },
        inject: (_keys, fn) => { fn({ systemPrompt: { section: (section) => sections.push([sessionId, section]) } }); return { dispose() {} } },
      },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    shell: { resolve: (request) => request, execute: async (spec) => { runs.push(spec); return { result: async () => result } } },
    worktrees: { create: async (_a, { name }) => ({ path: repo, branch: name, baseCommit, repositoryRoot: repo }) },
  })
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const edit = async (changes) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ id: 'dot', changes })) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/project'].handler(req, res, { principal: { kind: 'owner' } })
    return res.body
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  const checkOf = async (id) => (await state()).threads.find((t) => t.sessionId === id).check
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const rules = () => sections.find(([id]) => id === hub.id)[1].text()
  const spawn = tools.find(([id, t]) => id === hub.id && t.name === 'sensencajo_spawn_thread')[1]
  const brief = tools.find(([id, t]) => id === hub.id && t.name === 'sensencajo_review_brief')[1]
  const start = async () => (await spawn.execute({ dir: repo, title: 'edit a', task: 'edit a', criteria: CRITERIA }, { agent: hub })).split(' ')[1]
  const protocol = (id) => sections.find(([sid]) => sid === id)[1].text()
  let turn = 0
  const done = async (id) => {
    await ctx.listeners['session/event']({ id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Status: done\nVerified: A1 passed' }] } } })
    await ctx.listeners['agent/turn-stopping']({ agent: live.get(id), turn: ++turn, signal: new AbortController().signal })
  }
  const briefOf = async (id) => {
    await brief.execute({ thread: id })
    return readFileSync(join(realpathSync(join(root, 'projects', 'dot')), 'reviews', `${id}.md`), 'utf8')
  }
  const ranLine = (head) => `sensencajo ran the project's check on this commit (${head.slice(0, 7)}) after the thread's last turn, and it passed: npm test. Do not run it again; a criterion whose check is the project check is held by that run.`
  const deferLine = "- sensencajo runs this project's check when you report done and sends a failure back to you: do not run it yourself. Under Verified, write 'the project check' for a criterion whose check it is."

  // No check: no gate run, no thread line, no coordinator line, no ran line (rows 3-5).
  const bare = await start()
  assert.ok(protocol(bare).includes('\n- While you work, run only the tests for what you changed. Run the whole test suite at most once, after your last change.\n- Ask, with Status: question,'), 'row 2')
  assert.ok(!protocol(bare).includes(deferLine))
  assert.ok(!rules().includes('These folders have a check command'))
  assert.ok(!rules().includes('Never ask a thread to run it'))
  await done(bare)
  assert.equal(runs.length, 0)
  assert.ok(!(await briefOf(bare)).includes('sensencajo ran'))

  // A check on the folder: the thread defers to it and the coordinator names it, both read live (rows 3-4).
  assert.equal((await edit({ checks: { [repo]: 'npm test' } })).ok, true)
  assert.ok(protocol(bare).includes(`\n- While you work, run only the tests for what you changed. Run the whole test suite at most once, after your last change.\n${deferLine}\n- Ask, with Status: question,`))
  assert.ok(rules().includes(`and send back as rework any other change a thread makes to them.\n- These folders have a check command, which sensencajo runs when a thread reports done: ${repo}. For a thread in one, write the test suite's criterion with the check 'the project check'; the thread and the reviewer do not run it again. Never ask a thread to run it, in a task or in rework: sensencajo runs it again at the thread's next done report.\n- When a pull request you follow`))

  // Row 1: a passing run on a clean worktree records HEAD, and the brief cites it (row 5).
  const thread = await start()
  writeFileSync(join(repo, 'a.js'), 'b')
  git('commit', '-qam', 'work')
  const head = git('rev-parse', 'HEAD')
  await done(thread)
  assert.equal(runs.length, 1)
  assert.deepEqual([(await checkOf(thread)).passed, (await checkOf(thread)).head], [true, head])
  assert.ok((await briefOf(thread)).includes(`for files not committed.\n${ranLine(head)}\n`))
  // Uncommitted work now: the run no longer covers what the reviewer reads.
  writeFileSync(join(repo, 'b.js'), 'new')
  assert.ok(!(await briefOf(thread)).includes('sensencajo ran'), 'dirty worktree at brief time')
  // A new commit after the run.
  git('add', '-A')
  git('commit', '-qm', 'more')
  assert.ok(!(await briefOf(thread)).includes('sensencajo ran'), 'HEAD moved on')

  // A dirty worktree at the run records no head, and no brief cites it.
  writeFileSync(join(repo, 'c.js'), 'dirty')
  await done(thread)
  assert.deepEqual([(await checkOf(thread)).passed, (await checkOf(thread)).head], [true, undefined])
  rmSync(join(repo, 'c.js'))
  assert.ok(!(await briefOf(thread)).includes('sensencajo ran'))

  // A failed run on a clean commit records its head too, but the brief cites only a pass.
  result = { ...ok, exitCode: 1, stdout: { text: 'not ok 1' } }
  await done(thread)
  assert.deepEqual([(await checkOf(thread)).passed, (await checkOf(thread)).head], [false, git('rev-parse', 'HEAD')])
  assert.ok(!(await briefOf(thread)).includes('sensencajo ran'))

  // The check removed after a pass: the brief names no command it cannot cite (0036 row 7).
  result = ok
  await done(thread)
  assert.equal((await checkOf(thread)).head, git('rev-parse', 'HEAD'))
  assert.ok((await briefOf(thread)).includes(ranLine(git('rev-parse', 'HEAD'))))
  await edit({ checks: { [repo]: ' ' } })
  assert.ok(!(await briefOf(thread)).includes('sensencajo ran'))
  assert.ok(!rules().includes('These folders have a check command'))
  assert.ok(!protocol(thread).includes(deferLine))
  ctx.dispose()
})

test('queued starts: a cheap spawn waits for its model\'s lowest price, starts on its own, survives a restart, and can be cancelled from the tool or the card (0025 P1-P2)', async () => {
  const at = (text) => Date.parse(`${text}Z`)
  mock.timers.enable({ apis: ['Date', 'setInterval'], now: at('2026-12-21T03:00') })
  try {
    const root = tmp()
    const repo = realpathSync(tmp())
    let command
    const routes = {}
    const live = new Map()
    const tools = []
    let failCreate
    const newAgent = (sessionId) => {
      const agent = {
        id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], model: { current: () => undefined, select: () => {} },
        followup(m) { this.followups.push(m) },
        ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
      }
      live.set(sessionId, agent)
      return agent
    }
    const services = {
      commands: { register: (def) => { command = def; return () => {} } },
      webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
      agents: {
        create: async (options) => {
          const agent = newAgent(options.sessionId)
          await options.setup?.({}, agent)
          await ctx.listeners['agent/created']({ agent, source: 'startup' })
          return { agent, dispose: async () => {} }
        },
        get: (id) => live.get(id),
      },
      sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
      tools: {},
      agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm', reasoningEffort: '' }) },
      worktrees: {
        create: async (_a, { name }) => {
          if (failCreate) throw new Error(failCreate)
          return { path: `/w/${name}`, branch: name, baseCommit: 'c'.repeat(40), repositoryRoot: repo }
        },
      },
    }
    let ctx = fakeCtx(services)
    apply(ctx, { root })
    const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
    const post = async (path, body) => {
      const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
      const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
      await routes[path].handler(req, res, { principal: { kind: 'owner' } })
      return res.body
    }
    assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
    assert.equal((await run('project coordinator dot')).kind, 'success')
    const hubId = [...live.keys()][0]
    const price = { hit: 0.003, miss: 0.15, output: 0.6 }
    assert.equal((await post('/sensencajo/defaults', { changes: { prices: [{ provider: 'p', model: 'm', ...price, hours: 'Mon-Fri 01:00-04:00, 06:00-10:00', peakFactor: 2 }] } })).ok, true)
    const spawn = tools.find(([id, t]) => id === hubId && t.name === 'sensencajo_spawn_thread')[1]
    const queued = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).queued ?? {}
    const give = (fields) => spawn.execute({ dir: repo, title: 'sweep deps', task: 'sweep deps', criteria: CRITERIA, ...fields }, { agent: live.get(hubId) })

    // Row 2: start is now or cheap; an escalation starts now. Row 3: what does not depend on time is checked at once.
    await assert.rejects(give({ start: 'later' }), /^Error: start must be now or cheap$/)
    await assert.rejects(give({ start: 'cheap', escalates: 'sensencajo/dot-9' }), /^Error: an escalation starts now$/)
    const other = realpathSync(tmp())
    await assert.rejects(give({ start: 'cheap', dir: other }), new RegExp(`^Error: ${other} is not a dir of project dot`))

    // Monday 03:00 is inside the ×2 hours: the spawn waits for 04:00, and no session exists yet.
    const sessions = live.size
    // Without a title it is refused now, not kept and refused when due (0045 row 1).
    await assert.rejects(give({ start: 'cheap', title: undefined }), /^Error: title is required: /)
    const reply = await give({ start: 'cheap', title: 'Sweep' })
    assert.match(reply, /^queued queued-[0-9a-f]{8}: starts at 2026-12-21 04:00 UTC, when p\/m costs 1× \(Mon-Fri 01:00-04:00, 06:00-10:00\); now 2×$/)
    const first = reply.split(' ')[1].slice(0, -1)
    assert.equal(live.size, sessions)
    await wait(300)
    assert.deepEqual(Object.keys(queued()), [first])
    assert.equal(queued()[first].by, 'tool')

    // The close tool cancels a queued start (row 6).
    const second = (await give({ start: 'cheap', task: 'second' })).split(' ')[1].slice(0, -1)
    const close = tools.find(([id, t]) => id === hubId && t.name === 'sensencajo_close_thread')[1]
    assert.equal(await close.execute({ thread: second, action: 'archive' }), `queued ${second} cancelled; it never started`)

    // Row 9: the panel's state lists each queued start with its next start, model and factor (p2#2: kept on the entry,
    // rewritten by the minute check when the prices move it); the owner's route cancels one.
    const viaPanel = (await give({ start: 'cheap', title: 'By panel', task: 'by panel' })).split(' ')[1].slice(0, -1)
    const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
    const shown = (startsAt) => [[first, { task: 'Sweep', fullTask: 'sweep deps' }], [viaPanel, { task: 'By panel', fullTask: 'by panel' }]].map(([id, task]) => ({ id, ...task, startsAt, model: 'p/m', factor: 1 }))
    assert.deepEqual((await state()).queued, shown('2026-12-21T04:00:00.000Z'))
    const priced = (hours) => post('/sensencajo/defaults', { changes: { prices: [{ provider: 'p', model: 'm', ...price, hours, peakFactor: 2 }] } })
    await priced('Mon-Fri 01:00-04:30, 06:00-10:00')
    mock.timers.tick(60000)
    for (let i = 0; i < 20; i++) await wait(0)
    assert.deepEqual((await state()).queued, shown('2026-12-21T04:30:00.000Z'))
    await priced('Mon-Fri 01:00-04:00, 06:00-10:00')
    assert.deepEqual(await post('/sensencajo/queued/cancel', { id: viaPanel }), { ok: true, text: `queued ${viaPanel} cancelled; it never started` })
    await wait(0)
    assert.deepEqual(live.get(hubId).followups.filter((m) => m.source.kind === 'sensencajo-queued').map((m) => m.content[0].text),
      [`the owner cancelled queued ${viaPanel}; it will not start. Its task: by panel`], 'the coordinator that queued it is told (p2#4)')
    assert.deepEqual(await post('/sensencajo/queued/cancel', { id: viaPanel }), { error: `unknown queued start ${viaPanel}` })
    assert.deepEqual((await state()).queued.map((q) => q.id), [first])
    // Another project's queued start stays off this card.
    const repo2 = realpathSync(tmp())
    assert.equal((await run(`project add Two ${repo2}`)).kind, 'success')
    const elsewhere = (await run('thread two start=cheap not here')).text.split(' ')[1].slice(0, -1)
    assert.deepEqual((await state()).queued.map((q) => q.id), [first])
    await post('/sensencajo/queued/cancel', { id: elsewhere })
    await wait(0)
    assert.equal(live.get(hubId).followups.filter((m) => m.source.kind === 'sensencajo-queued').length, 1, 'the owner\'s own queued start tells no one')

    // Row 5: the minute check starts it at 04:00, as the coordinator's child; a paused project's start waits for
    // Resume, then starts at the next minute (0026 row 5).
    mock.timers.tick(58 * 60000)
    for (let i = 0; i < 5; i++) await wait(0)
    assert.equal(live.size, sessions, 'not before its time')
    assert.equal((await run('project pause dot')).text, 'project dot paused; 0 turns stopped')
    mock.timers.tick(2 * 60000)
    for (let i = 0; i < 20; i++) await wait(0)
    assert.equal(live.size, sessions, 'not while paused')
    await run('project resume dot')
    mock.timers.tick(60000)
    for (let i = 0; i < 20; i++) await wait(0)
    assert.equal(live.size, sessions + 1)
    await wait(300)
    const record = Object.values(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads).find((t) => t.task === 'sweep deps')
    assert.deepEqual([record.branch, record.title], ['sensencajo/dot-1', 'Sweep'], 'a queued start keeps its title (0045 row 1)')
    assert.deepEqual(queued(), {})

    // Inside the cheap period a cheap spawn starts at once; so does the owner's command.
    assert.match(await give({ start: 'cheap', task: 'at once' }), /started on sensencajo\/dot-2/)
    assert.match((await run('thread dot start=cheap by hand')).text, /started on sensencajo\/dot-3/)

    // A contract error is refused at queue time, as at once.
    await assert.rejects(spawn.execute({ dir: repo, task: 'no criteria', start: 'cheap' }, { agent: live.get(hubId) }), /^Error: criteria must list 1 to 30 items$/)

    // Queued at 06:30 and kept across a restart. DSH is down when it falls due at 10:00; a boot whose services are not
    // mounted yet keeps it (0025 p1#6); the first check of a full boot starts it. A start that fails is dropped and the
    // coordinator told.
    mock.timers.tick(at('2026-12-21T06:30') - Date.now())
    const third = (await run('thread dot start=cheap third task')).text.split(' ')[1].slice(0, -1)
    await wait(300)
    assert.equal(queued()[third].by, 'command')
    ctx.dispose()
    ctx = fakeCtx(services)
    apply(ctx, { root })
    for (let i = 0; i < 5; i++) await wait(0)
    assert.deepEqual(Object.keys(queued()), [third])
    ctx.dispose()
    mock.timers.tick(at('2026-12-21T10:30') - Date.now())
    for (const missing of ['worktrees', 'sessionController', 'agentDefaultModel']) {
      ctx = fakeCtx({ ...services, [missing]: undefined })
      apply(ctx, { root })
      for (let i = 0; i < 20; i++) await wait(0)
      await wait(300)
      assert.deepEqual(Object.keys(queued()), [third], `kept while ${missing} is not mounted`)
      ctx.dispose()
    }
    failCreate = 'disk full'
    ctx = fakeCtx(services)
    apply(ctx, { root })
    for (let i = 0; i < 20; i++) await wait(0)
    await wait(300)
    assert.deepEqual(queued(), {})
    const told = live.get(hubId).followups.filter((m) => m.source.kind === 'sensencajo-queued')
    assert.deepEqual(told.map((m) => m.content[0].text), [`the owner cancelled queued ${viaPanel}; it will not start. Its task: by panel`, `queued ${third} did not start: disk full. Its task: third task`])
    failCreate = undefined

    // Removing the project drops what it queued (row 6).
    mock.timers.tick(at('2026-12-22T03:00') - Date.now())
    await run('thread dot start=cheap never runs')
    await wait(300)
    assert.equal(Object.keys(queued()).length, 1)
    await run('project rm dot')
    await wait(300)
    assert.deepEqual(queued(), {})
    ctx.dispose()
  } finally {
    mock.timers.reset()
  }
})

test('pause: stops the project\'s running turns, holds every message that would start a step, refuses spawns, and resume delivers the note then the held messages (0026 P1)', async () => {
  const root = tmp()
  const repo = realpathSync(tmp())
  let command
  const routes = {}
  const live = new Map()
  const tools = []
  const sent = []
  let hubId
  const newAgent = (sessionId, header = {}) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header }, followups: [], cancels: [], model: { current: () => undefined, select: () => {} },
      followup(m) { this.followups.push(m); sent.push([sessionId, m]) }, steer(m) { this.followup(m) },
      cancel(...args) { this.cancels.push(args) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  let jobsOf = () => []
  const services = {
    // 0041 row 1: a background job in flight holds a working turn.
    jobs: { list: (caller) => jobsOf().map((job) => ({ owner: caller, ...job })) },
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await options.setup?.({}, agent)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
      list: () => [...live.values()],
    },
    // The coordinator resolves slowest, so only an awaited note can land before the held messages.
    sessionController: { resolveAgent: async (id) => { if (id === hubId) await wait(5); return { agent: live.get(id) ?? newAgent(id) } } },
    tools: {},
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm', reasoningEffort: '' }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'c'.repeat(40), repositoryRoot: repo }) },
  }
  let ctx = fakeCtx(services)
  apply(ctx, { root })
  const run = async (rawInput) => (await command.handler({ agent: { id: 'user' }, rawInput })).text
  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return res.body
  }
  const stored = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  await run(`project add Dot ${repo}`)
  await run(`project add Two ${realpathSync(tmp())}`)
  await run('project coordinator dot')
  hubId = [...live.keys()][0]
  const spawn = tools.find(([id, t]) => id === hubId && t.name === 'sensencajo_spawn_thread')[1]
  const give = (task) => spawn.execute({ dir: repo, title: task, task, criteria: CRITERIA }, { agent: live.get(hubId) })
  const [busy, quiet] = [(await give('busy')).split(' ')[1], (await give('quiet')).split(' ')[1]]
  const sub = newAgent('sub-1', { origin: 'subagent', parentSession: busy })
  const stranger = newAgent('stranger')
  for (const agent of [live.get(hubId), live.get(busy), sub, stranger]) agent.status = 'running'

  // Rows 1-2: Pause stops the running turns of the coordinator, a thread and its subagent, not another session.
  assert.equal(await run('project pause dot'), 'project dot paused; 3 turns stopped')
  const stop = [{ kind: 'hook', reason: 'sensencajo: project dot paused' }, { keepInbox: true }]
  assert.deepEqual([hubId, busy, 'sub-1', quiet, 'stranger'].map((id) => live.get(id).cancels), [[stop], [stop], [stop], [], []])
  assert.equal(await run('project pause dot'), 'project dot is already paused', 'p1#2')
  for (const agent of live.values()) agent.status = 'idle'

  // Row 3: every step of the project's sessions is refused and its messages held, in order; other sessions go on.
  const gate = (agent, messages) => ctx.handlers['agent/pre-step'][0]({ agent, messages, turn: 2, step: 1 }, async () => 'next')
  const report = { id: 'r1', role: 'user', content: [{ type: 'text', text: 'a report' }], source: { kind: 'sensencajo-report' } }
  const owner = { id: 'o1', role: 'user', content: [{ type: 'text', text: 'from the owner' }], source: { kind: 'user' } }
  const child = { id: 'c1', role: 'user', content: [{ type: 'text', text: 'subagent done' }], source: { kind: 'subagent' } }
  assert.deepEqual(await gate(sub, [child]), { kind: 'reject' })
  assert.deepEqual(await gate(live.get(hubId), [report, owner]), { kind: 'reject' })
  assert.deepEqual(await gate(live.get(quiet), []), { kind: 'reject' })
  assert.equal(await gate(stranger, [owner]), 'next')

  // A thread turn the gate refused ends as blocked and reports nothing; its messages are held instead (p1#3).
  await ctx.listeners['session/event']({ id: quiet }, { type: 'turn/start', data: { turn: 1 } })
  await ctx.listeners['session/event']({ id: quiet }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'blocked' } } })
  await wait(50)
  assert.deepEqual(live.get(hubId).followups.filter((m) => m.source.kind === 'sensencajo-report'), [])

  // Row 4: every spawn is refused, the owner's too.
  await assert.rejects(give('more'), /^Error: project dot is paused; resume it first$/)
  assert.equal(await run('thread dot by hand'), 'sensencajo: project dot is paused; resume it first')

  // Row 1: the pause and what it holds are on disk and outlive a restart.
  await wait(300)
  const paused = stored().projects.dot
  assert.equal(paused.pauseReason, 'owner')
  assert.deepEqual(paused.pauseStopped, [hubId, busy, 'sub-1'])
  assert.deepEqual(paused.held, [{ sessionId: 'sub-1', message: child }, { sessionId: hubId, message: report }, { sessionId: hubId, message: owner }])
  ctx.dispose()
  ctx = fakeCtx(services)
  apply(ctx, { root })
  assert.deepEqual(await gate(live.get(busy), []), { kind: 'reject' }, 'still paused after a restart')
  const state = (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects
  assert.deepEqual([state[0].pausedAt, state[0].pauseReason, state[1].pausedAt], [paused.pausedAt, 'owner', undefined], 'row 7: the state carries the pause')

  // Row 6: Resume tells the coordinator first which turns stopped, then delivers the held messages in order.
  sent.length = 0
  assert.equal(await run('project resume dot'), 'project dot resumed; 3 held messages delivered')
  const at = new Date(paused.pausedAt).toISOString().slice(11, 16)
  assert.match(sent[0][1].content[0].text, new RegExp(`^The owner resumed project Dot, paused ${at} to \\d\\d:\\d\\d UTC \\(owner\\)\\. Turns the pause stopped: sensencajo/dot-1, yours\\. Held messages follow; a stopped thread continues only when you message it\\.$`))
  assert.equal(sent[0][1].source.kind, 'sensencajo-pause')
  assert.deepEqual(sent.slice(1), [['sub-1', child], [hubId, report], [hubId, owner]])
  assert.equal(await gate(live.get(busy), []), 'next')
  await wait(300)
  assert.deepEqual(['pausedAt', 'pauseReason', 'pauseStopped', 'held'].filter((key) => key in stored().projects.dot), [])
  assert.equal(await run('project resume dot'), 'sensencajo: project dot is not paused')

  // 0026 P2, row 9: step 101 of a thread, or of its subagent in its own turn, is refused; the coordinator's side is not capped.
  const step = (agent, n) => ctx.handlers['agent/pre-step'][0]({ agent, messages: [], turn: 3, step: n }, async () => 'next')
  assert.deepEqual(await Promise.all([step(live.get(busy), 100), step(live.get(busy), 101), step(sub, 101), step(live.get(hubId), 500), step(stranger, 500)]),
    ['next', { kind: 'reject' }, { kind: 'reject' }, 'next', 'next'])
  // 0028 row 21, p1#8: the thread's latest step the cap let through reaches the panel while its turn runs.
  const stepOf = async (id) => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json())
    .projects.find((p) => p.id === 'dot').threads.find((t) => t.sessionId === id)?.step
  assert.equal(await stepOf(busy), 100)
  // Row 10: the turn it stopped reports with the Stopped line first, as working whatever its text said (p2#7), and counts.
  const event = (id, type, data) => ctx.listeners['session/event']({ id }, { type, data })
  await event(busy, 'turn/start', { turn: 3 })
  await event(busy, 'assistant/message', { message: { content: [{ type: 'text', text: 'All set.\nStatus: done' }] } })
  await event(busy, 'turn/end', { turn: 3, reason: { kind: 'blocked' } })
  await wait(50)
  const reports = () => live.get(hubId).followups.filter((m) => m.source.kind === 'sensencajo-report').map((m) => m.content[0].text)
  assert.match(reports().at(-1), /^<thread-report [^>]*turn="3" reason="blocked" status="working"[^>]*>\nStopped: the step cap of 100 model calls in one turn\nTask: busy/)
  // 0028 rows 19, 21: the capped turn is stored as working, with its time; its step is gone once the turn ends.
  await wait(300)
  assert.deepEqual([stored().threads[busy].lastStatus, typeof stored().threads[busy].lastReportAt], ['working', 'number'])
  assert.equal(await stepOf(busy), undefined)
  // A later turn that says working, a job running, is held as before; 0 turns the cap off, and a lower cap applies at once.
  const count = reports().length
  jobsOf = () => [{ status: 'running' }]
  await event(busy, 'assistant/message', { message: { content: [{ type: 'text', text: 'Status: working' }] } })
  await event(busy, 'turn/end', { turn: 4, reason: { kind: 'completed' } })
  await wait(50)
  jobsOf = () => []
  assert.equal(reports().length, count)
  assert.equal(stored().threads[busy].lastStatus, 'working', '0028 p1#7: a held turn says it works on')
  assert.equal((await post('/sensencajo/defaults', { changes: { maxStepsPerTurn: 0 } })).ok, true)
  assert.equal(await step(live.get(busy), 1000), 'next')
  assert.equal((await post('/sensencajo/defaults', { changes: { maxStepsPerTurn: 3 } })).ok, true)
  assert.deepEqual([await step(live.get(quiet), 3), await step(live.get(quiet), 4)], ['next', { kind: 'reject' }])
  await wait(300)
  assert.deepEqual([stored().projects.dot.stats.stepCaps, stored().projects.dot.stats.doneReports], [1, undefined])

  // Row 7: the owner's route; row 8: archiving a paused project clears its pause and what it held.
  assert.deepEqual(await post('/sensencajo/project/pause', { projectId: 'dot', paused: 'yes' }), { error: 'body must be { projectId, paused }' })
  assert.deepEqual(await post('/sensencajo/project/pause', { projectId: 'dot', paused: true }), { ok: true, text: 'project dot paused; 0 turns stopped' })
  await gate(live.get(quiet), [owner])
  services.workspaceRegistry = { archivedSessionIds: [], pinnedSessionIds: [], archiveSession: async () => {} }
  assert.match(await run('project archive dot'), /^project dot archived/)
  await wait(300)
  assert.deepEqual(['pausedAt', 'pauseReason', 'pauseStopped', 'held'].filter((key) => key in stored().projects.dot), [])
  assert.equal(await run('project pause dot'), 'sensencajo: project dot is archived; unarchive it first', 'p1#4')
  // Removing a paused project takes what it held with it.
  await run('project pause two')
  await run('project rm two')
  await wait(300)
  assert.equal(stored().projects.two, undefined)
  // A removed project's threads are not capped (0026 row 9).
  await run('project rm dot')
  assert.equal(await step(live.get(busy), 4), 'next')
})

test('rollover: the old coordinator writes a handoff while its messages are held, a fresh one starts from it and the state, the old one is archived; automatic, failed and restarted rollovers (0027 P2)', async () => {
  const at = (text) => Date.parse(`${text}Z`)
  mock.timers.enable({ apis: ['Date', 'setInterval'], now: at('2026-12-21T10:00') })
  try {
    const root = tmp()
    const repo = realpathSync(tmp())
    let command
    const routes = {}
    const live = new Map()
    const tools = []
    const logs = {}
    let failCreate
    let refuse = 0
    const unpinned = []
    const newAgent = (sessionId, header = {}) => {
      const agent = {
        id: sessionId, status: 'idle', children: 0, session: { id: sessionId, header }, followups: [], model: { current: () => undefined, select: () => {} },
        followup(m) { this.followups.push(m) }, steers: [], steer(m) { this.steers.push(m) },
        ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
      }
      live.set(sessionId, agent)
      return agent
    }
    const archived = []
    const titles = []
    const services = {
      // Each title with the messages its session had by then: 0045 row 7 names a coordinator before its brief.
      sessionTitle: { rename: (session, title) => { titles.push([session.id, title, live.get(session.id).followups.length]) } },
      commands: { register: (def) => { command = def; return () => {} } },
      webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
      agents: {
        create: async (options) => {
          if (failCreate !== undefined) throw new Error(failCreate)
          const agent = newAgent(options.sessionId)
          await ctx.listeners['agent/created']({ agent, source: 'startup' })
          return { agent, dispose: async () => {} }
        },
        get: (id) => live.get(id),
        list: () => [...live.values()],
      },
      sessionController: {
        resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }),
        events: async ({ address }) => ({ records: logs[address.sessionId] ?? [], hasMore: false, cursor: 0 }),
      },
      subagents: { capacityOf: (agent) => ({ running: agent.children }) },
      tools: {},
      agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm', reasoningEffort: '' }) },
      worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'c'.repeat(40), repositoryRoot: repo }) },
      workspaceRegistry: {
        archivedSessionIds: archived, pinnedSessionIds: [],
        create: async () => ({ attachSession: async () => {} }), pinSession: async () => {},
        unpinSession: async (id) => { unpinned.push(id) },
        archiveSession: async (id) => {
          if (refuse > 0) { refuse--; throw Object.assign(new Error('active'), { activity: [{ kind: 'turn' }] }) }
          archived.push(id)
        },
      },
    }
    let ctx = fakeCtx(services)
    apply(ctx, { root })
    const run = async (rawInput) => (await command.handler({ agent: { id: 'user' }, rawInput })).text
    const post = async (path, body) => {
      const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
      const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
      await routes[path].handler(req, res, { principal: { kind: 'owner' } })
      return res.body
    }
    const stored = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
    const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
    const owners = async () => (await (await routes['/sensencajo/owners'].resource(new Request('http://x/sensencajo/owners'))).json()).owners
    const event = (id, type, data) => ctx.listeners['session/event']({ id }, { type, data })
    const said = (text) => ({ message: { content: [{ type: 'text', text }] } })
    const gate = (id, messages, turn, step = 1) => ctx.handlers['agent/pre-step'][0]({ agent: live.get(id), messages, turn, step }, async () => ({ kind: 'enter', messages }))
    const message = (id, kind = 'sensencajo-report') => ({ id, role: 'user', content: [{ type: 'text', text: id }], source: { kind } })
    const call = (seq, inputTokens) => ({ type: 'event', event: { type: 'assistant/message', seq, time: Date.now(), data: { message: { source: { kind: 'model', provider: 'p', model: 'm' } }, usage: { inputTokens, outputTokens: 1 } } } })
    const minutes = async (n) => { for (let i = 0; i < n; i++) { mock.timers.tick(60000); await wait(5) } await wait(30) }

    await run(`project add Dot ${repo}`)
    await run(`project add Two ${realpathSync(tmp())}`)
    await run('project coordinator dot')
    const hub = [...live.keys()][0]
    assert.equal((await post('/sensencajo/project', { id: 'dot', changes: { budget: { daily: 5 } } })).ok, true)
    const spawn = tools.find(([id, t]) => id === hub && t.name === 'sensencajo_spawn_thread')[1]
    const busy = (await spawn.execute({ dir: repo, title: 'Busy', task: 'busy', criteria: CRITERIA }, { agent: live.get(hub) })).split(' ')[1]
    await event(busy, 'assistant/message', said('Did it.\nStatus: done'))
    await event(busy, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
    logs[hub] = [call(1, 139400)]
    await event(hub, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
    await wait(50)
    // 0028 row 20: the turn's own figure, once its calls are folded.
    assert.deepEqual((await state()).contextHistory, [139400])

    // Row 4: the owner's refusals, in order.
    assert.equal(await run('project rollover nope'), 'sensencajo: unknown project nope')
    assert.equal(await run('project rollover two'), 'sensencajo: project two has no coordinator')
    await run('project archive two')
    assert.equal(await run('project rollover two'), 'sensencajo: project two is archived; unarchive it first')
    await run('project pause dot')
    assert.equal(await run('project rollover dot'), 'sensencajo: project dot is paused; resume it first')
    await run('project resume dot')
    assert.equal(await run('project rollover'), 'sensencajo: project rollover takes one project id\n' + (await run('help')).replace(/^sensencajo: [^\n]*\n/, ''))

    // Rows 4, 6, 16-17: the route starts it, the record is kept and shown, the request goes out; no second one, no pause.
    live.get(hub).followups.length = 0
    assert.deepEqual(await post('/sensencajo/project/rollover', { projectId: 'dot' }), { ok: true, text: 'project dot is rolling over to a fresh coordinator' })
    const record = { from: hub, startedAt: '2026-12-21T10:00:00.000Z', by: 'owner' }
    assert.deepEqual((await state()).rollover, record)
    const [request] = live.get(hub).followups
    assert.equal(request.source.kind, 'sensencajo-rollover')
    assert.equal(request.content[0].text, 'sensencajo is moving project Dot to a fresh coordinator session: this one has grown to 139K tokens. Write a handoff for your successor and end your turn; call no tools.\n'
      + 'In under 400 words: what the owner decided or asked that no spec, memory line or thread task holds yet; what you are waiting on, and from whom; what you meant to do next; '
      // 0040 row 7.
      + "rules worth proposing that you have not proposed, one line each with the threads: a standing rule two or more threads' reports support, or a review rule for a defect a review missed.\n"
      + 'Leave out what the project state shows: threads, their reports, reviews owed, queued starts, budget.')
    assert.equal(await run('project rollover dot'), 'sensencajo: project dot is already rolling over')
    assert.equal(await run('project pause dot'), 'sensencajo: project dot is rolling over; pause it when that is done')
    assert.equal(await run('project archive dot'), 'sensencajo: project dot is rolling over; archive it when that is done', 'p2#14')
    assert.equal(await run('project rm dot'), 'sensencajo: project dot is rolling over; remove it when that is done', 'p2#14')

    // Row 8: the request enters; a report in the same step is held, a first step left empty is refused, a later one goes on.
    const report = message('a report')
    assert.deepEqual(await gate(hub, [request, report], 2), { kind: 'enter', messages: [request] })
    const owner = message('from the owner', 'user')
    assert.deepEqual(await gate(hub, [owner], 3), { kind: 'reject' })
    const mid = message('mid-turn')
    assert.deepEqual(await gate(hub, [mid], 2, 2), { kind: 'enter', messages: [] }, 'p2#10')
    await wait(300)
    assert.deepEqual(stored().projects.dot.held, [{ sessionId: hub, message: report }, { sessionId: hub, message: owner }, { sessionId: hub, message: mid }])

    // Rows 7, 9-14: the request turn's last text is the handoff; the successor is briefed, then gets what was held.
    refuse = 1
    await event(hub, 'assistant/message', said('Owner wants X.'))
    await event(hub, 'assistant/message', said(''))
    await event(hub, 'turn/end', { turn: 2, reason: { kind: 'completed' } })
    await wait(50)
    const next = [...live.keys()].find((id) => ![hub, busy].includes(id))
    assert.deepEqual(titles, [[hub, 'Dot coordinator', 0], [busy, 'Busy', 0], [next, 'Dot coordinator', 0]], '0045 row 7')
    assert.deepEqual(live.get(next).followups.map((m) => m.content[0].text), [
      `You take over as coordinator of the sensencajo project Dot (id dot) from session ${hub}, which grew to 139K tokens and was archived; the owner can still read it.\n\n`
      + 'Its handoff:\nOwner wants X.\n\n'
      + `Project state now:\n- sensencajo/dot-1 (${busy}) "Busy": idle, last report done on turn 1, review owed\n- Today $0.00 of $5.00\n\n`
      + 'Propose with sensencajo_propose_rule each rule the handoff lists as worth proposing; then reply in one line that you are ready, and wait for the owner or a report.',
      'a report', 'from the owner', 'mid-turn',
    ])
    await wait(300)
    let dot = stored().projects.dot
    assert.deepEqual([dot.coordinatorSessionId, dot.previousCoordinators, dot.coordinatorContext, dot.rollover, dot.held, dot.stats.rollovers, dot.archiveOwed],
      [next, [hub], undefined, undefined, undefined, 1, [hub]], 'DSH refused the archive as active: owed')
    assert.deepEqual(unpinned, [hub], 'p0: refused, the old coordinator is unpinned all the same, so one coordinator stays pinned')
    assert.equal(dot.contextHistory, undefined, '0028 row 20: the switch empties the history')
    assert.equal((await state()).coordinator.sessionId, next)
    assert.deepEqual(await owners(), { [next]: next, [busy]: next }, '0044 row 1: the old coordinator\'s thread belongs to the new one')
    // p2#15: while DSH has not archived the old session, a message that reaches it goes on to the new coordinator.
    assert.deepEqual(await gate(hub, [message('late')], 4), { kind: 'reject' })
    await wait(20)
    assert.equal(live.get(next).followups.at(-1).content[0].text, 'late')
    await minutes(1)
    await wait(300)
    assert.deepEqual([archived.includes(hub), stored().projects.dot.archiveOwed], [true, undefined], 'row 13: the minute check archives it')
    const after = message('to the archived one', 'user')
    assert.deepEqual(await gate(hub, [after], 5), { kind: 'enter', messages: [after] }, 'once archived, it is left to DSH')

    // Row 9: the old one's calls still count.
    logs[hub].push(call(2, 10))
    await event(hub, 'turn/end', { turn: 4, reason: { kind: 'blocked' } })
    await wait(50)
    assert.deepEqual([(await state()).coordinator.usage.total, (await state()).coordinator.context], [139400 + 1 + 10 + 1, undefined])

    // Row 5, 0033 row 1: automatic once past Roll over at and idle 10 minutes, with no running turn (p2#5); subagents may run.
    assert.equal((await post('/sensencajo/defaults', { changes: { rolloverTokens: 1000 } })).ok, true)
    logs[next] = [call(1, 5000)]
    await event(next, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
    await minutes(9)
    assert.equal((await state()).rollover, undefined, 'not before 10 idle minutes')
    live.get(next).children = 1
    await minutes(1)
    assert.equal((await state()).rollover?.by, 'auto', '0033 row 1: at 10 idle minutes, a running subagent does not hold it back')
    assert.match(live.get(next).followups.at(-1).content[0].text, /^sensencajo is moving project Dot to a fresh coordinator session: this one has grown to 5K tokens\./)

    // Row 7: a request turn that ends in an error leaves no handoff, though it wrote text.
    const auto = live.get(next).followups.at(-1)
    await gate(next, [auto], 2)
    await event(next, 'assistant/message', said('half a handoff'))
    refuse = 1
    await event(next, 'turn/end', { turn: 2, reason: { kind: 'error' } })
    await wait(50)
    const third = [...live.keys()].at(-1)
    // 0033 row 3: its subagent still runs, so DSH refuses the archive; what the subagent sends goes on to the successor.
    assert.deepEqual(stored().projects.dot.archiveOwed, [next])
    assert.deepEqual(await gate(next, [message('Background subagent ci finished')], 3), { kind: 'reject' })
    await wait(20)
    assert.equal(live.get(third).followups.at(-1).content[0].text, 'Background subagent ci finished')
    live.get(next).children = 0
    archived.push(busy)
    assert.match(live.get(third).followups[0].content[0].text, /\n\nIts handoff:\n\(the previous coordinator wrote no handoff\)\n\nProject state now:\n- sensencajo\/dot-1/)

    // Rows 7, 15: no handoff within 10 minutes and no successor made: the coordinator stays, is told, gets its messages back.
    logs[third] = [call(1, 7000)]
    await event(third, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
    failCreate = 'no model'
    await minutes(11)
    assert.equal((await state()).rollover?.from, third)
    await gate(third, [message('meanwhile')], 2)
    await minutes(10)
    await wait(300)
    assert.deepEqual(live.get(third).followups.slice(-2).map((m) => m.content[0].text), [
      'sensencajo could not start a fresh coordinator for project Dot: no model. You stay its coordinator; tell the owner. Held messages follow.', 'meanwhile'])
    dot = stored().projects.dot
    assert.deepEqual([dot.coordinatorSessionId, dot.previousCoordinators, dot.rollover, dot.held], [third, [hub, next], undefined, undefined])
    // p2#13: the turn the failure's own messages start does not count as another turn; the owner's does.
    await gate(third, live.get(third).followups.slice(-2), 3)
    await event(third, 'turn/end', { turn: 3, reason: { kind: 'completed' } })
    const told = live.get(third).followups.length
    await minutes(40)
    assert.equal(live.get(third).followups.length, told, 'a failed automatic one waits for another turn: no new request')
    failCreate = undefined
    await gate(third, [message('the owner asks', 'user')], 4)
    await event(third, 'turn/end', { turn: 4, reason: { kind: 'completed' } })
    live.get(third).status = 'running'
    await minutes(10)
    assert.equal((await state()).rollover, undefined, 'p2#5: not while its turn runs')
    live.get(third).status = 'idle'
    await minutes(1)
    assert.equal((await state()).rollover?.by, 'auto', 'after that turn it starts again')
    // Row 7: no handoff within 10 minutes; the successor starts without one.
    await minutes(10)
    const fourth = [...live.keys()].at(-1)
    assert.match(live.get(fourth).followups[0].content[0].text, new RegExp(`from session ${third}, which grew to 7K tokens and was archived; the owner can still read it\\.\\n\\nIts handoff:\\n\\(the previous coordinator wrote no handoff\\)`))

    // Row 15: a restart mid-rollover goes on without a handoff at its first minute, with the state as it is now.
    archived.splice(archived.indexOf(busy), 1)
    await run('project rollover dot')
    ctx.dispose()
    await wait(300)
    const disk = stored()
    // A thread the owner started has no title (0045 row 5).
    Object.assign(disk.threads[busy], { state: 'resolved', title: undefined, check: { at: 1, passed: false, exitCode: 1 } })
    disk.queued = {
      'queued-1': { projectId: 'dot', args: { task: 'later\n  job' }, by: 'command', startsAt: '2026-12-21T22:00:00.000Z', model: 'p/m', factor: 0.5 },
      'queued-2': { projectId: 'dot', args: { title: 'Unchecked start', task: 'unchecked' }, by: 'command' },
    }
    // 0041 row 5: the waits, oldest first, and the old coordinator's subagents that still run.
    disk.projects.dot.prWaits = { 'https://x/pull/2': { at: Date.UTC(2026, 11, 21, 23, 5) }, 'https://x/pull/1': { at: Date.UTC(2026, 11, 21, 22, 40) } }
    writeFileSync(join(root, 'store.json'), JSON.stringify(disk))
    live.get(fourth).children = 2
    ctx = fakeCtx({ ...services, worktrees: undefined })
    apply(ctx, { root })
    await minutes(1)
    const fifth = [...live.keys()].at(-1)
    assert.equal(live.get(fifth).followups[0].content[0].text.split('\n\n').slice(1, 3).join('\n\n'),
      `Its handoff:\n(the previous coordinator wrote no handoff)\n\nProject state now:\n- sensencajo/dot-1 (${busy}): resolved, last report done on turn 1, check failed\n`
      + '- Watching https://x/pull/1 since 22:40 UTC; sensencajo tells you of each change once it settles, and when it merges or closes\n- Watching https://x/pull/2 since 23:05 UTC; sensencajo tells you of each change once it settles, and when it merges or closes\n'
      + "- 2 of the previous coordinator's subagents still run; their answers come to you\n"
      + '- Queued: later job — starts 22:00 UTC, p/m at 0.5×\n- Queued: Unchecked start — start not checked yet\n- Today $0.00 of $5.00')
    await wait(300)
    dot = stored().projects.dot
    assert.deepEqual([dot.coordinatorSessionId, dot.previousCoordinators, dot.rollover, dot.stats.rollovers], [fifth, [hub, next, third, fourth], undefined, 4])
    assert.ok(archived.includes(fourth))

    // p2#8: a request that cannot be sent goes on at once, without a handoff; '(no open threads)' when none is open.
    archived.push(busy)
    // 0041 row 5: one subagent of the old coordinator still runs.
    live.get(fifth).children = 1
    const resolveAgent = services.sessionController.resolveAgent
    services.sessionController.resolveAgent = async (id) => (id === fifth ? { error: new Error('gone') } : resolveAgent(id))
    assert.equal(await run('project rollover dot'), 'project dot is rolling over to a fresh coordinator')
    await wait(50)
    const sixth = [...live.keys()].at(-1)
    assert.match(live.get(sixth).followups[0].content[0].text, /\(the previous coordinator wrote no handoff\)\n\nProject state now:\n\(no open threads\)\n- Watching https:\/\/x\/pull\/1 since 22:40 UTC[^\n]*\n- Watching https:\/\/x\/pull\/2 [^\n]*\n- 1 of the previous coordinator's subagents still runs; its answer comes to you\n- Queued: later job/)
    services.sessionController.resolveAgent = resolveAgent

    // Row 15: a record whose successor is already made gets none again: what was held goes to it, and without the
    // workspace registry the old session is left as it is (row 13).
    ctx.dispose()
    await wait(300)
    const again = stored()
    const leftover = message('left over')
    Object.assign(again.projects.dot, { rollover: { from: 'stray', startedAt: '2026-12-21T09:00:00.000Z', by: 'owner' }, held: [{ sessionId: 'stray', message: leftover }] })
    writeFileSync(join(root, 'store.json'), JSON.stringify(again))
    const sessions = live.size
    ctx = fakeCtx({ ...services, worktrees: undefined, workspaceRegistry: undefined })
    apply(ctx, { root })
    await minutes(1)
    await wait(300)
    dot = stored().projects.dot
    assert.deepEqual([live.size, live.get(sixth).followups.at(-1), dot.coordinatorSessionId, dot.rollover, dot.held, dot.archiveOwed, archived.includes('stray')],
      [sessions, leftover, sixth, undefined, undefined, undefined, false])
    ctx.dispose()
  } finally {
    mock.timers.reset()
  }
})

test('a coordinator is told once which subagents a DSH reload stopped (0031 rows 9-11)', async () => {
  const root = tmp()
  const repo = tmp()
  const hour = 3_600_000
  const now = Date.now()
  const cursor = (extra = {}) => ({ root: 'hub', parent: 'hub', seq: -1, startedAt: now - hour, ...extra })
  writeFileSync(join(root, 'store.json'), JSON.stringify({
    format: 1, defaults: {}, threads: {},
    projects: {
      dot: { id: 'dot', name: 'Dot', dirs: [repo], coordinatorSessionId: 'hub', previousCoordinators: ['prev', 'gone'] },
      // An archived project's coordinator, and one archived in DSH: archiving stops children the same way, and neither is told.
      shelved: { id: 'shelved', name: 'Shelved', dirs: [repo], coordinatorSessionId: 'shelf', archivedAt: 1 },
      boxed: { id: 'boxed', name: 'Boxed', dirs: [repo], coordinatorSessionId: 'box' },
    },
    usageCursors: {
      stopped: cursor(), done: cursor(), cancelled: cursor(), broken: cursor(),
      old: cursor({ startedAt: now - 25 * hour }), legacy: cursor({ startedAt: undefined }),
      noticed: cursor({ stopNoticed: true }), other: cursor({ parent: 'elsewhere' }),
      shelfChild: cursor({ root: 'shelf', parent: 'shelf' }), boxChild: cursor({ root: 'box', parent: 'box' }),
      // 0033 p1#2: a previous coordinator's, told to the current one; none for one archived in DSH.
      prevChild: cursor({ root: 'prev', parent: 'prev' }), goneChild: cursor({ root: 'gone', parent: 'gone' }),
    },
  }))
  const entries = (list) => list.map((event, seq) => ({ type: 'event', event: { seq, time: seq, ...event } }))
  const end = (kind, by) => entries([{ type: 'turn/start', data: { turn: 1 } }, { type: 'turn/end', data: { turn: 1, reason: { kind, ...(by ? { reason: { kind: by } } : {}) } } }])
  const logs = new Map([
    ['hub', entries([
      { type: 'subagent/catalog', data: { childId: 'stopped', name: 'rev', label: 'Review dot-1' } },
      { type: 'subagent/catalog', data: { childId: 'done', name: 'ci', label: 'Watch CI' } },
    ])],
    // 0041 row 4: a reload's stop reads disposed in DSH's log; a parent's stop parent.
    ['stopped', end('aborted', 'disposed')], ['done', end('completed')], ['cancelled', end('aborted', 'user')],
    ['old', end('aborted', 'parent')], ['legacy', end('aborted', 'parent')], ['noticed', end('aborted', 'parent')], ['other', end('aborted', 'parent')],
    ['shelfChild', end('aborted', 'parent')], ['boxChild', end('aborted', 'parent')],
    ['prev', entries([{ type: 'subagent/catalog', data: { childId: 'prevChild', name: 'ci', label: 'Watch CI' } }])],
    ['prevChild', end('aborted', 'parent')], ['goneChild', end('aborted', 'parent')],
  ])
  let hubUnreadable = false
  let unreadable = true
  const warned = []
  const hubAgent = {
    id: 'hub', status: 'idle', session: { id: 'hub', header: {} }, followups: [],
    followup(m) { this.followups.push(m) },
    ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } },
  }
  const ctx = fakeCtx({
    commands: { register: () => () => {} },
    agents: { get: (id) => (id === 'hub' ? hubAgent : undefined) },
    workspaceRegistry: { archivedSessionIds: ['box', 'gone'] },
    sessionController: {
      resolveAgent: async (id) => (id === 'hub' ? { agent: hubAgent } : { error: new Error(`no ${id}`) }),
      events: async ({ address, beforeSeq }) => {
        const id = address.childSessionId ?? address.sessionId
        if (id === 'broken' && unreadable) throw new Error('log unreadable')
        if (id === 'hub' && hubUnreadable) throw new Error('hub log unreadable')
        const all = logs.get(id) ?? []
        const stop = beforeSeq === undefined ? all.length : all.findIndex((r) => r.event.seq >= beforeSeq)
        return { records: all.slice(Math.max(0, stop - 1), stop), hasMore: stop > 1 }
      },
    },
  })
  ctx.logger.warn = (line) => warned.push(line)
  try {
    apply(ctx, { root })
    await wait(50)
    const all = () => hubAgent.followups.filter((m) => m.source.kind === 'sensencajo-notice').map((m) => m.content[0].text)
    const notices = () => all().filter((text) => !text.includes("previous coordinator's"))
    assert.deepEqual(all().filter((text) => text.includes("previous coordinator's")), ['<sensencajo-notice project="Dot">\nDSH reloaded and stopped the previous coordinator\'s subagent ci (Watch CI) before it finished; nothing more will come from it. Start it again if you still need its answer.\n</sensencajo-notice>'])
    // At start: only the child its parent's stop aborted, started in the last 24 hours and not yet noticed, by its catalog name.
    assert.deepEqual(notices(), ['<sensencajo-notice project="Dot">\nDSH reloaded and stopped your subagent rev (Review dot-1) before it finished; nothing more will come from it. Start it again if you still need its answer.\n</sensencajo-notice>'])
    assert.ok(warned.some((line) => line.startsWith("sensencajo: subagent broken's log not read, tried again at the next check: log unreadable")), warned.join('\n'))
    // A creation of the coordinator checks again: nothing new while the log stays unreadable.
    const created = () => ctx.listeners['agent/created']({ agent: hubAgent, source: 'resume' })
    await created()
    await wait(20)
    assert.equal(notices().length, 1)
    // Then the unreadable child and a new one are both stopped: one notice, plural, the uncatalogued by session id.
    unreadable = false
    logs.set('broken', end('aborted', 'parent'))
    await ctx.listeners['subagent/start']({ id: 'late', parentSessionId: 'hub' })
    logs.set('late', end('aborted', 'parent'))
    // An entry with a name and no label gives the name alone (0031 p2#6).
    logs.get('hub').push({ type: 'event', event: { seq: 2, time: 2, type: 'subagent/catalog', data: { childId: 'broken', name: 'probe' } } })
    // A coordinator log that cannot be read for the names leaves both for the next check.
    hubUnreadable = true
    await created()
    await wait(20)
    assert.equal(notices().length, 1)
    assert.ok(warned.some((line) => line.startsWith('sensencajo: stopped subagents of hub not reported, tried again at the next check: hub log unreadable')))
    hubUnreadable = false
    await created()
    await wait(20)
    assert.deepEqual(notices().slice(1), ['<sensencajo-notice project="Dot">\nDSH reloaded and stopped your subagents probe, late before they finished; nothing more will come from them. Start them again if you still need their answers.\n</sensencajo-notice>'])
    // Each is told once; archived coordinators are never checked, so nothing went to them.
    await created()
    await wait(20)
    assert.equal(notices().length, 2)
    for (const id of ['shelf', 'box']) await ctx.listeners['agent/created']({ agent: { ...hubAgent, id, followups: [] }, source: 'resume' })
    await wait(20)
    assert.ok(!warned.some((line) => /shelf|box/.test(line)), warned.join('\n'))
  } finally {
    ctx.dispose()
  }
})

test('after a sensencajo reload, cut-off turns are resumed and orphaned subagents have their results passed on (0032 P1)', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const root = tmp()
  const repo = tmp()
  const thread = (extra = {}) => ({ projectId: 'dot', branch: 'sensencajo/dot', task: 't', ...extra })
  writeFileSync(join(root, 'store.json'), JSON.stringify({
    format: 1, defaults: {}, usageCursors: {},
    projects: {
      dot: { id: 'dot', name: 'Dot', dirs: [repo], coordinatorSessionId: 'hub', previousCoordinators: ['old'] },
      rest: { id: 'rest', name: 'Rest', dirs: [repo], coordinatorSessionId: 'nap-hub', pausedAt: 1 },
      // p1#8: a coordinator archived in DSH; p1#9: one mid-rollover, whose cut-off handoff turn is not resumed.
      boxed: { id: 'boxed', name: 'Boxed', dirs: [repo], coordinatorSessionId: 'boxhub' },
      roll: { id: 'roll', name: 'Roll', dirs: [repo], coordinatorSessionId: 'rhub', rollover: { from: 'rhub', startedAt: new Date().toISOString(), by: 'owner' } },
    },
    threads: {
      cut: thread({ lastReportedTurn: 1 }), done: thread(), reported: thread({ lastReportedTurn: 2 }), again: thread({ resumedTurn: 3 }),
      killed: thread(), busy: thread(), failing: thread(), resolved: thread({ state: 'resolved', resolvedAt: Date.now() }), gone: thread({ removedAt: 1 }), nap: thread({ projectId: 'rest' }),
      // 0041 p1#6: turns held as working, whose subagents or jobs the reload killed, or still run, or that a later turn followed.
      held: thread({ lastReportedTurn: 1, heldTurn: 2 }), heldRuns: thread({ lastReportedTurn: 1, heldTurn: 2 }), heldPast: thread({ lastReportedTurn: 1, heldTurn: 2 }),
    },
  }))
  const entries = (list) => list.map((event, seq) => ({ type: 'event', event: { seq, time: seq, ...event } }))
  const said = (text) => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  const turn = (n, kind, by, ...between) => [{ type: 'turn/start', data: { turn: n } }, ...between,
    { type: 'turn/end', data: { turn: n, reason: { kind, ...(by ? { reason: { kind: by } } : {}) } } }]
  const cutOff = (n) => entries(turn(n, 'aborted', 'disposed', said('half way')))
  const logs = new Map([
    ['cut', entries([...turn(1, 'completed'), ...turn(2, 'aborted', 'disposed')])], ['done', entries(turn(1, 'completed'))],
    // p0#1: a kill left turn 2 open with no turn/end; one open while its agent runs is not cut off.
    ['killed', entries([...turn(1, 'completed'), { type: 'turn/start', data: { turn: 2 } }, said('half way')])],
    ['busy', entries([{ type: 'turn/start', data: { turn: 1 } }])],
    ['held', entries([...turn(1, 'completed'), ...turn(2, 'completed')])], ['heldRuns', entries(turn(2, 'completed'))], ['heldPast', entries(turn(3, 'completed'))],
    ['reported', cutOff(2)], ['again', cutOff(3)], ['failing', cutOff(1)], ['resolved', cutOff(1)], ['gone', cutOff(1)], ['nap', cutOff(1)],
    ['nap-hub', cutOff(1)], ['rhub', cutOff(1)], ['hub', entries([...turn(5, 'aborted', 'disposed'),
      { type: 'user/message', data: { source: { kind: 'subagent-settled', senderSessionId: 'w4' } } }])],
    ['old', entries([{ type: 'subagent/catalog', data: { childId: 'w1', name: 'ci', label: 'Watch CI' } },
      // p1#5: a settlement queued for the old coordinator counts as delivered.
      { type: 'agent/inbox/spliced', data: { inserted: [{ source: { kind: 'subagent-settled', senderSessionId: 'w9' } }] } }])],
    // An orphan's own turn: the newest text of its last turn is its closing message.
    ['w1', entries(turn(1, 'completed', undefined, said('first'), said('CI green')))], ['w2', entries(turn(1, 'error'))],
    ['w3', entries(turn(1, 'completed', undefined, said('done')))], ['w4', entries(turn(1, 'completed', undefined, said('x')))],
    ['w5', entries(turn(1, 'aborted', 'parent'))], ['w6', entries(turn(1, 'completed', undefined, said('old')))], ['w8', entries(turn(1, 'completed', undefined, said('late')))],
    ['w9', entries(turn(1, 'completed', undefined, said('queued')))], ['w10', entries(turn(1, 'completed', undefined, said('resolved')))],
    ['w11', entries(turn(1, 'completed', undefined, said('boxed')))],
    // 0041 p1#3: a reload's stop of a coordinator's orphan is 0031's to tell; a thread's is still passed on.
    ['w12', entries(turn(1, 'aborted', 'disposed'))], ['w13', entries(turn(1, 'aborted', 'disposed'))],
  ])
  const live = new Map()
  const agent = (id, status = 'idle', header = {}) => {
    const made = {
      id, status, session: { id, header }, followups: [], followup(m) { this.followups.push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } },
    }
    live.set(id, made)
    return made
  }
  const sub = (parent) => ({ origin: 'subagent', parentSession: parent })
  for (const [id, parent] of [['w1', 'old'], ['w2', 'hub'], ['w3', 'cut'], ['w4', 'hub'], ['w5', 'hub'], ['w7', 'stranger'], ['w8', 'hub'], ['w9', 'old'], ['w10', 'resolved'], ['w11', 'boxhub'], ['w12', 'hub'], ['w13', 'cut']]) agent(id, 'running', sub(parent))
  agent('w6', 'idle', sub('hub'))
  agent('busy', 'running')
  // Loaded after a sensencajo-only reload, its subagent still running.
  agent('heldRuns')
  let unreadable = true
  let failHub = 0
  const warned = []
  const ctx = fakeCtx({
    commands: { register: () => () => {} },
    agents: { get: (id) => live.get(id), list: () => [...live.values()] },
    subagents: { capacityOf: (a) => ({ running: a.id === 'heldRuns' ? 1 : 0 }) },
    workspaceRegistry: { archivedSessionIds: ['boxhub'] },
    sessionController: {
      resolveAgent: async (id) => {
        if (id === 'failing' || (id === 'hub' && failHub-- > 0)) return { error: new Error(`no ${id}`) }
        return { agent: live.get(id) ?? agent(id) }
      },
      events: async ({ address, beforeSeq }) => {
        const id = address.childSessionId ?? address.sessionId
        if (id === 'w8' && unreadable) throw new Error('log unreadable')
        const all = logs.get(id) ?? []
        const stop = beforeSeq === undefined ? all.length : all.findIndex((r) => r.event.seq >= beforeSeq)
        return { records: all.slice(Math.max(0, stop - 1), stop), hasMore: stop > 1 }
      },
    },
  })
  ctx.logger.warn = (line) => warned.push(line)
  const texts = (id) => (live.get(id)?.followups ?? []).filter((m) => m.source.kind === 'sensencajo-notice').map((m) => m.content[0].text)
  const stored = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  const resume = (name) => `<sensencajo-notice project="${name}">\nA reload stopped your turn before it finished. Pick up where you left off.\n</sensencajo-notice>`
  try {
    apply(ctx, { root })
    await wait(80)
    // Rows 1, 6: only a turn a disposal cut off, past the last report and not resumed yet, of an open session of a running project.
    assert.deepEqual(['killed', 'busy'].map((id) => texts(id).length), [1, 0])
    assert.deepEqual(['cut', 'hub', 'done', 'reported', 'again', 'resolved', 'gone', 'nap', 'nap-hub', 'rhub', 'boxhub'].map((id) => texts(id).length), [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    assert.deepEqual(texts('cut'), [resume('Dot')])
    // 0041 p1#6: only the held turn that is the last, with nothing in flight, is nudged.
    assert.deepEqual(['held', 'heldRuns', 'heldPast'].map(texts), [['<sensencajo-notice project="Dot">\nA reload stopped the subagents or background jobs your last turn waited on. Check what they finished, then go on.\n</sensencajo-notice>'], [], []])
    await wait(300)
    const saved = stored()
    assert.deepEqual([saved.threads.cut.resumedTurn, saved.projects.dot.coordinatorResumedTurn, saved.threads.failing.resumedTurn, saved.threads.killed.resumedTurn], [2, 5, undefined, 2])
    assert.ok(warned.includes('sensencajo: failing not resumed after a reload: no failing'), warned.join('\n'))

    // Rows 2-5: nothing is passed on while the orphans run.
    mock.timers.tick(60000)
    await wait(50)
    assert.deepEqual(texts('hub'), [resume('Dot')])
    for (const id of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9', 'w10', 'w11', 'w12', 'w13']) live.get(id).status = 'idle'
    mock.timers.tick(60000)
    await wait(80)
    const pass = (text) => `<sensencajo-notice project="Dot">\n${text}\n</sensencajo-notice>`
    assert.deepEqual(texts('hub').slice(1), [
      pass("The previous coordinator's subagent ci (Watch CI) finished after a sensencajo reload, so DSH could not hand over its result. Its closing message:\nCI green"),
      pass('Your subagent w2 ended (error) after a sensencajo reload, so DSH could not hand over its result. It left no closing message.'),
    ], 'w4 delivered, w5 stopped with its parent, w6 idle at start, w7 not sensencajo\'s, w8 unreadable, w9 queued, w10 a resolved thread\'s, w11 an archived coordinator\'s')
    assert.deepEqual([texts('resolved'), texts('boxhub')], [[], []])
    assert.deepEqual(texts('cut').slice(1), [pass('Your subagent w3 finished after a sensencajo reload, so DSH could not hand over its result. Its closing message:\ndone'),
      pass('Your subagent w13 ended (aborted) after a sensencajo reload, so DSH could not hand over its result. It left no closing message.')])
    assert.ok(warned.includes('sensencajo: result of subagent w8 not passed on, tried again at the next check: log unreadable'), warned.join('\n'))
    // Row 5: kept while its log or the send fails, then passed on once.
    unreadable = false
    failHub = 1
    mock.timers.tick(60000)
    await wait(80)
    assert.ok(warned.includes('sensencajo: result of subagent w8 not passed on, tried again at the next check: no hub'), warned.join('\n'))
    assert.equal(texts('hub').length, 3)
    mock.timers.tick(60000)
    await wait(80)
    mock.timers.tick(60000)
    await wait(80)
    assert.deepEqual(texts('hub').slice(3), [pass('Your subagent w8 finished after a sensencajo reload, so DSH could not hand over its result. Its closing message:\nlate')])
    assert.equal(texts('cut').length, 3)
  } finally {
    ctx.dispose()
    mock.timers.reset()
  }
})

test('pull request waits: the coordinator hears once when a pull request settles, merges, closes or 2 hours pass, and no model waits (0038 P1)', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  const tools = []
  const warned = []
  const watched = new Map()
  const stopped = []
  const started = []
  const latest = new Map()
  let readable = true
  let slow
  let sending
  let fullChecks = []
  const repository = { forge: 'github', host: 'github.com', owner: 'o', name: 'r' }
  const forge = {
    changeRequestFromUrl: (url) => (readable && /^https:\/\/github\.com\/o\/r\/pull\/\d+$/.test(url) ? { repository, number: Number(url.split('/').at(-1)) } : undefined),
    watch: (ref, fn) => { started.push(ref.number); watched.set(ref.number, fn); return () => { stopped.push(ref.number); watched.delete(ref.number) } },
    fetchChecks: async () => { if (fullChecks === 'throw') throw new Error('forge down'); await slow; return { checks: fullChecks } },
    latest: (ref) => latest.get(ref.number),
  }
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], steers: [], model: { current: () => undefined },
      followup(m) { if (this.refuse) throw new Error('send refused'); this.followups.push(m) }, steer(m) { if (isNews(m)) this.followup(m); else this.steers.push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => { await sending; return { agent: live.get(id) ?? newAgent(id) } } },
    workspaceRegistry: { archivedSessionIds: [], archiveSession: async (id) => { services.workspaceRegistry.archivedSessionIds.push(id) } },
  }
  const ctx = fakeCtx(services)
  ctx.logger.warn = (text) => warned.push(text)
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const tool = tools.find(([id, t]) => id === hub.id && t.name === 'sensencajo_watch_pull_request')[1]
  const url = (n) => `https://github.com/o/r/pull/${n}`
  const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString()
  const snapshot = (over) => ({ state: 'open', checksRollup: 'success', checks: [], updatedAt: minutesAgo(6), unresolvedThreads: 2, reviewDecision: 'review-required', mergeability: 'mergeable', headSha: 'abcdef1234567', ...over })
  const poll = async (n, over) => { watched.get(n)?.({ snapshot: snapshot(over) }); await wait(20) }
  const said = () => hub.followups.filter((m) => m.source.kind !== 'user').map((m) => [m.source.kind, m.content[0].text])
  const stored = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot

  // Row 1: the refusals, in order.
  assert.equal(tool.description, 'Have sensencajo follow one pull request until it merges or closes. It tells you once the checks are done and it has been quiet for 5 minutes, again after each later change, once if it has not settled after 2 hours, and when it merges or closes. One call per pull request is enough. Costs no model calls; end your turn after calling it.')
  await assert.rejects(tool.execute({ url: url(1) }), /^Error: watching a pull request needs DSH's Change requests & worktrees plugin; ask the owner to turn it on$/)
  services.forge = forge
  await assert.rejects(tool.execute({ url: 'https://example.com/x' }), /^Error: https:\/\/example\.com\/x is not a pull request DSH's forge can read$/)
  assert.equal(await tool.execute({ url: url(1) }), `watching ${url(1)} until it merges or closes: sensencajo tells you once its checks are done and it has been quiet for 5 minutes, again after each later change, and when it merges or closes`)
  assert.equal(await tool.execute({ url: url(1) }), `already watching ${url(1)} until it merges or closes; no new call is needed`)
  assert.deepEqual([...watched.keys()], [1])

  // Row 2: pending checks, or a change 2 minutes old, say nothing.
  await poll(1, { checksRollup: 'pending' })
  await poll(1, { updatedAt: minutesAgo(2) })
  assert.deepEqual(said(), [])
  // Settled: one message, and the watch and its entry stay (0042 rows 1, 4).
  await poll(1)
  assert.deepEqual(said(), [['sensencajo-pr-wait', `Pull request #1 (${url(1)}) has settled: checks success, 2 unresolved review threads, review review-required, mergeable, head abcdef1. Still watching: you hear of its next change once it settles, and when it merges or closes.`]])
  assert.deepEqual([stopped, watched.has(1)], [[], true])
  await wait(300)
  assert.deepEqual([Object.keys(stored().prWaits), stored().stats.prWaits], [[url(1)], 1])

  // Failed checks named from the snapshot, up to 5 then 'and n more'; a truncated list asks the forge (row 3).
  await tool.execute({ url: url(2) })
  const check = (name, state) => ({ name, state })
  await poll(2, { checksRollup: 'failure', checks: [check('lint', 'failure'), check('unit', 'success'), check('e2e', 'cancelled')] })
  assert.match(said().at(-1)[1], /^Pull request #2 \(\S+\) has settled: checks failure \(failed: lint, e2e\), 2 unresolved/)
  await tool.execute({ url: url(3) })
  fullChecks = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => check(n, 'failure'))
  await poll(3, { checksRollup: 'failure', checks: [check('a', 'failure')], checksTruncated: true })
  assert.match(said().at(-1)[1], /checks failure \(failed: a, b, c, d, e and 2 more\), /)
  // A forge that cannot list them leaves the snapshot's names and still reports (p1#3); with none, no '(failed: …)' part.
  fullChecks = 'throw'
  await tool.execute({ url: url(12) })
  await poll(12, { checksRollup: 'failure', checks: [check('lint', 'failure')], checksTruncated: true })
  assert.match(said().at(-1)[1], /^Pull request #12 \(\S+\) has settled: checks failure \(failed: lint\), /)
  await tool.execute({ url: url(13) })
  await poll(13, { checksRollup: 'failure' })
  assert.match(said().at(-1)[1], /^Pull request #13 \(\S+\) has settled: checks failure, 2 unresolved/)
  fullChecks = []

  // Merged and closed report at once, quiet or not.
  await tool.execute({ url: url(4) })
  await poll(4, { state: 'merged', checksRollup: 'pending', updatedAt: minutesAgo(0) })
  assert.match(said().at(-1)[1], /^Pull request #4 \(\S+\) was merged: checks pending, /)
  await tool.execute({ url: url(5) })
  await poll(5, { state: 'closed', updatedAt: minutesAgo(0) })
  assert.match(said().at(-1)[1], /^Pull request #5 \(\S+\) was closed: /)

  // Two hours with checks still pending.
  await tool.execute({ url: url(6) })
  await poll(6, { checksRollup: 'pending' })
  const real = Date.now()
  mock.method(Date, 'now', () => real + 2 * 3600_000)
  try {
    await poll(6, { checksRollup: 'pending', updatedAt: new Date(real).toISOString() })
  } finally {
    mock.restoreAll()
  }
  assert.match(said().at(-1)[1], /^Pull request #6 \(\S+\) has not settled after 2 hours: checks pending, /)

  // Row 4: a failed send keeps the entry and the watch, logs, and tries again at the next poll.
  await tool.execute({ url: url(7) })
  hub.refuse = true
  await poll(7)
  assert.ok(warned.includes(`sensencajo: pull request ${url(7)} not reported to the coordinator, tried again at the next poll: send refused`), warned.join('\n'))
  assert.equal(watched.has(7), true)
  hub.refuse = false
  await poll(7)
  assert.match(said().at(-1)[1], /^Pull request #7 /)
  // A coordinator archived in DSH drops the wait without a message (p1#5).
  await tool.execute({ url: url(8) })
  services.workspaceRegistry.archivedSessionIds.push(hub.id)
  const before = said().length
  await poll(8)
  assert.deepEqual([said().length, watched.has(8)], [before, false])
  services.workspaceRegistry.archivedSessionIds.length = 0

  // 0042: one call follows the pull request to its merge. #1209 on 2026-12-22: told green, watched again, and still the merge is heard.
  const told = async (n, over) => { const from = said().length; await poll(n, over); return said().slice(from).map(([, text]) => /\) (.*?): checks (\w+)/.exec(text).slice(1).join(' ')) }
  await tool.execute({ url: url(20) })
  assert.deepEqual(await told(20), ['has settled success'])
  assert.equal(await tool.execute({ url: url(20) }), `already watching ${url(20)} until it merges or closes; no new call is needed`)
  assert.equal(started.filter((n) => n === 20).length, 1, 'no second watch')
  // Row 2: the same state is never told twice, nor is a mergeability the host is still computing.
  for (const over of [{}, { mergeability: 'unknown' }, {}, { updatedAt: minutesAgo(60) }]) assert.deepEqual(await told(20, over), [], JSON.stringify(over))
  // Each change is told once it settles, and once.
  let now = {}
  for (const change of [{ headSha: 'b'.repeat(40) }, { unresolvedThreads: 0 }, { reviewDecision: 'approved' }, { mergeability: 'conflicting' }, { checksRollup: 'failure' }]) {
    now = { ...now, ...change }
    assert.deepEqual(await told(20, { ...now, updatedAt: minutesAgo(1) }), [], 'not quiet yet')
    assert.deepEqual(await told(20, now), [`has settled ${now.checksRollup ?? 'success'}`], JSON.stringify(change))
    assert.deepEqual(await told(20, now), [])
    assert.deepEqual([...await told(20, { ...now, mergeability: 'unknown' }), ...await told(20, now)], [], 'a conflict stays told while the host computes')
  }
  // Row 3: the 2 hours start when it stops being settled, not at the call; told once a stretch, and the settled state after it always (p1#2).
  const start = Date.now()
  const at = async (hours, over) => {
    mock.method(Date, 'now', () => start + hours * 3600_000)
    try { return await told(20, over) } finally { mock.restoreAll() }
  }
  const pending = { ...now, checksRollup: 'pending' }
  assert.deepEqual(await at(10, pending), [])
  assert.deepEqual(await at(11.9, pending), [])
  assert.deepEqual(await at(12, pending), ['has not settled after 2 hours pending'])
  assert.deepEqual(await at(12.1, { ...pending, unresolvedThreads: 5 }), [])
  assert.deepEqual(await at(20, pending), [])
  assert.deepEqual(await at(20.1, now), ['has settled failure'], 'the state told before the stretch, told again after it')
  assert.deepEqual(await at(21, pending), [])
  assert.deepEqual(await at(23, pending), ['has not settled after 2 hours pending'], 'a new stretch has its own 2 hours')
  assert.deepEqual(await at(23.1, now), ['has settled failure'])
  // Comments keep it busy for hours with nothing changed: no news.
  const busyAt = (hours) => ({ ...now, updatedAt: new Date(start + hours * 3600_000).toISOString() })
  assert.deepEqual([...await at(24, busyAt(24)), ...await at(27, busyAt(27))], [])
  // After a late report, a settled look whose send fails and a new commit: the commit has its own 2 hours (p1#4).
  assert.deepEqual([...await at(28, pending), ...await at(30, pending)], ['has not settled after 2 hours pending'])
  hub.refuse = true
  assert.deepEqual(await at(30.1, now), [])
  hub.refuse = false
  assert.deepEqual(await at(30.2, { ...pending, headSha: 'd'.repeat(40) }), [])
  assert.deepEqual(await at(30.3, now), ['has settled failure'])
  // A change whose send fails is told at the next poll, not before.
  hub.refuse = true
  assert.deepEqual(await told(20, { ...now, headSha: 'c'.repeat(40) }), [])
  hub.refuse = false
  const minute = async () => { const from = said().length; mock.timers.tick(60000); await wait(20); return said().slice(from).map(([, text]) => /\) (.*?): /.exec(text)[1]) }
  assert.deepEqual(await minute(), [])
  assert.deepEqual(await told(20, { ...now, headSha: 'c'.repeat(40) }), ['has settled failure'])
  // DSH reads a merged pull request no more (p1#3): a merge seen while a look runs is told after it, and one whose send fails each minute until it goes.
  await tool.execute({ url: url(30) })
  let release
  slow = new Promise((resolve) => { release = resolve })
  fullChecks = [{ name: 'lint', state: 'failure' }]
  assert.deepEqual(await told(30, { checksRollup: 'failure', checksTruncated: true }), [])
  assert.deepEqual([...await told(30, { headSha: 'e'.repeat(40) }), ...await told(30, { state: 'merged' }), ...await minute()], [], 'one look at a time')
  const from = said().length
  hub.refuse = true
  release()
  await wait(20)
  hub.refuse = false
  assert.deepEqual([said().length, watched.has(30)], [from, true])
  assert.deepEqual([await minute(), await minute(), watched.has(30)], [['was merged'], [], false])
  slow = undefined
  fullChecks = []
  await tool.execute({ url: url(31) })
  hub.refuse = true
  assert.deepEqual([...await told(31, { state: 'merged' }), ...await minute()], [])
  hub.refuse = false
  assert.deepEqual([await minute(), await minute(), watched.has(31)], [['was merged'], [], false])
  // A close whose send fails gives way to the reopened pull request seen meanwhile.
  await tool.execute({ url: url(33) })
  slow = new Promise((resolve) => { release = resolve })
  fullChecks = [{ name: 'lint', state: 'failure' }]
  await told(33, { state: 'closed', checksRollup: 'failure', checksTruncated: true })
  await told(33, {})
  hub.refuse = true
  release()
  await wait(20)
  hub.refuse = false
  assert.deepEqual([await minute(), watched.has(33)], [['has settled'], true])
  // And with the send working: both looks are told, in order.
  await tool.execute({ url: url(32) })
  slow = new Promise((resolve) => { release = resolve })
  await told(32, { checksRollup: 'failure', checksTruncated: true })
  await told(32, { state: 'merged' })
  const before32 = said().length
  release()
  await wait(20)
  assert.deepEqual(said().slice(before32).map(([, text]) => /\) (.*?): /.exec(text)[1]), ['has settled', 'was merged'])
  slow = undefined
  // A merge or a close ends each of the others, once (row 1).
  for (const n of [...watched.keys()].filter((n) => n !== 20)) assert.deepEqual(await told(n, { state: n % 2 ? 'merged' : 'closed' }), [`${n % 2 ? 'was merged' : 'was closed'} success`])
  assert.deepEqual([...watched.keys()], [20])

  // Row 5: after a reload each stored wait is watched again; one 2 hours old reports at its first snapshot.
  await tool.execute({ url: url(9) })
  const real2 = Date.now()
  mock.method(Date, 'now', () => real2 - 30 * 60_000)
  try { await tool.execute({ url: url(10) }) } finally { mock.restoreAll() }
  mock.method(Date, 'now', () => real2 - 3 * 3600_000)
  try { await tool.execute({ url: url(11) }) } finally { mock.restoreAll() }
  await wait(300)
  ctx.dispose()
  assert.deepEqual(Object.keys(stored().prWaits).sort(), [url(10), url(11), url(20), url(9)].sort())
  // 0042 row 5: threads whose branch a merged or closed pull request can name.
  const file = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  const branchOf = (n, extra = {}) => ({ projectId: 'dot', dir: repo, task: 't', branch: `sensencajo/dot-${n}`, worktree: join(repo, `w${n}`), createdAt: n, state: 'resolved', resolvedAt: Date.now(), ...extra })
  file.threads = { mine: branchOf(1), gone: branchOf(2, { removedAt: 1 }), shelved: branchOf(3), foreign: branchOf(4, { projectId: 'other' }), opened: branchOf(5, { pr: { state: 'open', url: url(40) } }) }
  writeFileSync(join(root, 'store.json'), JSON.stringify(file))
  services.workspaceRegistry.archivedSessionIds.push('shelved')
  watched.clear()
  const again = fakeCtx({ ...services, forge, commands: { register: () => () => {} } })
  const arrivals = []
  const { inject } = again
  again.inject = (names, fn) => { if (names.includes('forge')) arrivals.push(() => fn(again)); return inject(names, fn) }
  // 0042 p1#6: at a DSH start the forge is there before the provider that reads its URLs; the waits are kept and start with it.
  readable = false
  apply(again, { root })
  assert.deepEqual([...watched.keys()], [])
  await wait(300)
  assert.deepEqual(Object.keys(stored().prWaits).sort(), [url(10), url(11), url(20), url(9)].sort())
  readable = true
  await again.listeners['forge/providers-changed']('github')
  assert.deepEqual([...watched.keys()].sort((a, b) => a - b), [9, 10, 11, 20, 40], "a thread's open pull request too")
  const startedOnce = started.length
  await again.listeners['forge/providers-changed']('gitlab')
  assert.equal(started.length, startedOnce, 'one watch each')
  // 0042: a state told before the reload is not told again; the merge is, names its thread, and ends the watch.
  assert.deepEqual(await told(20, { ...now, headSha: 'c'.repeat(40) }), [])
  assert.deepEqual(await told(20, { state: 'merged', headBranch: 'sensencajo/dot-1' }), ['was merged success'])
  assert.ok(said().at(-1)[1].endsWith(', head abcdef1. Its thread is sensencajo/dot-1 (mine). Archive it once nothing more is asked of it.'), said().at(-1)[1])
  assert.equal(watched.has(20), false)
  const again2 = tools.filter(([id, t]) => id === hub.id && t.name === 'sensencajo_watch_pull_request').at(-1)[1]
  for (const [n, headBranch, tail] of [[21, 'sensencajo/dot-1', ' Its thread is sensencajo/dot-1 (mine).'], [22, 'sensencajo/dot-2', ''], [23, 'sensencajo/dot-3', ''], [24, 'sensencajo/dot-4', ''], [25, undefined, '']]) {
    await again2.execute({ url: url(n) })
    assert.deepEqual(await told(n, { state: 'closed', headBranch }), ['was closed success'])
    assert.ok(said().at(-1)[1].endsWith(`, head abcdef1.${tail}`), said().at(-1)[1])
  }
  watched.get(11)({ snapshot: snapshot({ checksRollup: 'pending' }) })
  watched.get(10)({ snapshot: snapshot({ checksRollup: 'pending' }) })
  await wait(20)
  assert.match(said().at(-1)[1], /^Pull request #11 \(\S+\) has not settled after 2 hours: /)
  assert.equal(said().filter(([, text]) => text.startsWith('Pull request #10 ')).length, 0, '30 minutes old: still waiting')
  // 0042 p1#8: a merge DSH's own panel already saw is told at once, as no poll comes for it.
  latest.set(26, { snapshot: snapshot({ state: 'merged' }) })
  const from26 = said().length
  await again2.execute({ url: url(26) })
  await wait(20)
  assert.deepEqual([said().slice(from26).map(([, text]) => /^Pull request (#26) .*? (was merged)/.exec(text)?.slice(1)), watched.has(26)], [[['#26', 'was merged']], false])
  // p1#9: a conflict told of one commit says nothing of the next.
  await again2.execute({ url: url(27) })
  assert.equal((await told(27, { mergeability: 'conflicting' })).length, 1)
  assert.equal((await told(27, { headSha: 'f'.repeat(40), mergeability: 'unknown' })).length, 1)
  assert.equal((await told(27, { headSha: 'f'.repeat(40), mergeability: 'conflicting' })).length, 1)
  // 0054 row 1: something to fix names the thread that has the branch; a green pull request, and one whose thread is gone or archived, does not.
  const pass = ' Its thread is sensencajo/dot-1 (mine): pass this on to it now, unsorted, unless you have a reason to hold it.'
  await again2.execute({ url: url(90) })
  let commit = 0
  for (const [over, tail] of [
    [{ unresolvedThreads: 1 }, pass], [{ checksRollup: 'failure' }, pass], [{ mergeability: 'conflicting' }, pass], [{}, ''],
    [{ reviewDecision: 'changes_requested' }, ''], [{ unresolvedThreads: 1, headBranch: 'sensencajo/dot-2' }, ''],
    [{ unresolvedThreads: 1, headBranch: 'sensencajo/dot-3' }, ''], [{ unresolvedThreads: 1, headBranch: 'sensencajo/dot-4' }, ''],
  ]) {
    assert.deepEqual((await told(90, { unresolvedThreads: 0, headBranch: 'sensencajo/dot-1', headSha: String(++commit).repeat(40), ...over })).length, 1)
    assert.equal(/ Its thread is .*$/.exec(said().at(-1)[1])?.[0] ?? '', tail, JSON.stringify(over))
  }
  // p1#7: a forge that comes back during a look ends the old wait; the new one tells it, once.
  const slowly = () => { slow = new Promise((resolve) => { release = resolve }); fullChecks = [{ name: 'lint', state: 'failure' }] }
  const failing = { headSha: '1'.repeat(40), checksRollup: 'failure', checksTruncated: true }
  slowly()
  const from27 = said().length
  await told(27, failing)
  for (const arrive of arrivals) arrive()
  await told(27, failing)
  release()
  await wait(20)
  assert.equal(said().length, from27 + 1, 'told once')
  const running = (n) => started.filter((x) => x === n).length - stopped.filter((x) => x === n).length
  assert.deepEqual([running(27), running(40)], [1, 1], 'the old watches stopped, a thread\'s pull request too')
  assert.equal(watched.has(27), true)
  assert.deepEqual(await told(27, { state: 'closed' }), ['was closed success'], 'and still followed')
  // The forge comes back while a message is on its way: the old look ends there and stores nothing; the new wait goes on.
  await again2.execute({ url: url(29) })
  let send
  sending = new Promise((resolve) => { send = resolve })
  await told(29, {})
  for (const arrive of arrivals) arrive()
  send()
  await wait(20)
  sending = undefined
  await wait(300)
  assert.equal(stored().prWaits[url(29)].told, undefined)
  assert.deepEqual(await told(29, { state: 'merged' }), ['was merged success'])
  // A look that runs when the plugin is disposed sends and stores nothing.
  await again2.execute({ url: url(28) })
  slowly()
  await told(28, failing)
  const from28 = said().length
  again.dispose()
  const kept = readFileSync(join(root, 'store.json'), 'utf8')
  release()
  await wait(400)
  slow = undefined
  assert.deepEqual([said().length, readFileSync(join(root, 'store.json'), 'utf8') === kept, stored().prWaits[url(28)].told], [from28, true, undefined])
  // 0054 p1#2: with pull requests on, sensencajo sends the rounds of a pull request it opened itself, so its thread is not named.
  for (const [pullRequests, tail] of [[false, ' Its thread is sensencajo/dot-5 (opened): pass this on to it now, unsorted, unless you have a reason to hold it.'], [true, '']]) {
    const edited = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
    edited.projects.dot.pullRequests = pullRequests
    writeFileSync(join(root, 'store.json'), JSON.stringify(edited))
    const pulls = fakeCtx({ ...services, forge, commands: { register: () => () => {} } })
    apply(pulls, { root })
    await tools.filter(([id, t]) => id === hub.id && t.name === 'sensencajo_watch_pull_request').at(-1)[1].execute({ url: url(41) })
    // Its thread's pull request, and one of the same branch that sensencajo did not open.
    await tools.filter(([id, t]) => id === hub.id && t.name === 'sensencajo_watch_pull_request').at(-1)[1].execute({ url: url(40) })
    for (const n of [40, 41]) {
      assert.equal((await told(n, { headBranch: 'sensencajo/dot-5', headSha: String(Number(pullRequests) + 1).repeat(40) })).length, 1)
      assert.equal(/ Its thread is .*$/.exec(said().at(-1)[1])?.[0] ?? '', n === 41 ? ' Its thread is sensencajo/dot-5 (opened): pass this on to it now, unsorted, unless you have a reason to hold it.' : tail)
    }
    await wait(300)
    pulls.dispose()
  }
  // Row 4: an archived project drops the wait without a message, even with its coordinator not archived in DSH.
  let command2
  const archiving = fakeCtx({ ...services, forge, commands: { register: (def) => { command2 = def; return () => {} } } })
  watched.clear()
  apply(archiving, { root })
  assert.match((await command2.handler({ agent: { id: 'user' }, rawInput: 'project archive dot' })).text, /^project dot archived/)
  services.workspaceRegistry.archivedSessionIds.length = 0
  const count = said().length
  watched.get(10)({ snapshot: snapshot() })
  await wait(300)
  assert.deepEqual([said().length, watched.has(10), stored().prWaits?.[url(10)]], [count, false, undefined])
  archiving.dispose()
  mock.timers.reset()
})

test('carried reviews: a done report owes no new review when nothing changed since the last one, or only files Skip review lists; a later brief reads the delta first (0037 P1)', async () => {
  const root = tmp()
  const repo = tmp()
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
  git('init', '-q')
  git('config', 'user.email', 't@t')
  git('config', 'user.name', 't')
  mkdirSync(join(repo, 'src'))
  writeFileSync(join(repo, 'src', 'a.js'), 'a')
  git('add', '-A')
  git('commit', '-qm', 'base')
  const baseCommit = git('rev-parse', 'HEAD')
  let command
  const live = new Map()
  const tools = []
  const routes = {}
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], steers: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) }, steer(m) { (isNews(m) ? this.followups : this.steers).push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    worktrees: { create: async (_a, { name }) => ({ path: repo, branch: name, baseCommit, repositoryRoot: repo }) },
  })
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const edit = async (changes) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ id: 'dot', changes })) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/project'].handler(req, res, { principal: { kind: 'owner' } })
    return res.body
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  const stored = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')) }
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const toolOf = (name) => tools.find(([id, t]) => id === hub.id && t.name === name)[1]
  const id = (await toolOf('sensencajo_spawn_thread').execute({ dir: repo, title: 'edit a', task: 'edit a', criteria: CRITERIA }, { agent: hub })).split(' ')[1]
  const briefPath = join(realpathSync(join(root, 'projects', 'dot')), 'reviews', `${id}.md`)
  const brief = async () => { await toolOf('sensencajo_review_brief').execute({ thread: id }); return readFileSync(briefPath, 'utf8') }
  const record = (reply) => toolOf('sensencajo_review_record').execute({ thread: id, reply })
  let turn = 0
  const report = async () => {
    turn += 1
    await ctx.listeners['session/event']({ id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Status: done\nVerified: A1 passed' }] } } })
    await ctx.listeners['session/event']({ id }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
    await wait(100)
    return hub.followups.at(-1).content[0].text
  }
  const thread = async () => (await state()).threads.find((t) => t.sessionId === id)
  const commit = (file, text) => {
    writeFileSync(join(repo, file), text)
    git('add', '-A')
    git('commit', '-qm', file)
    return git('rev-parse', 'HEAD')
  }

  // Row 8: the first done report owes a review, and its brief reads the whole change.
  const first = commit('src/a.js', 'b')
  assert.doesNotMatch(await report(), /Review: none owed/)
  assert.equal((await thread()).reviewOwed, true)
  const firstBrief = await brief()
  assert.ok(!firstBrief.includes('The last review saw'))
  // Row 1: a clean worktree's HEAD is the commit the review saw, and the record keeps it.
  assert.equal((await stored()).threads[id].briefHead, first)
  await record('A1: held — it works')
  assert.deepEqual([(await thread()).reviewOwed, (await thread()).review.head], [false, first])
  assert.equal((await stored()).threads[id].briefHead, undefined, 'p1#7: one brief, one record')

  // Row 4-5: nothing changed since: no review owed, the old one carries to this turn, resolve is not refused.
  const carried = await report()
  assert.ok(carried.includes(`\n\nReview: none owed, nothing changed since the review of ${first.slice(0, 7)}.\n`), carried)
  assert.deepEqual([(await thread()).reviewOwed, (await thread()).review.turn], [false, turn])
  assert.equal((await stored()).projects.dot.stats.reviewsCarried, 1)
  // With no review owed, a brief reads the whole change (row 6).
  assert.ok(!(await brief()).includes('The last review saw'))

  // Rows 2-3: Skip review, through the owner's route only: the project's folders, trimmed, blank removes.
  assert.equal((await edit({ reviewSkip: { [repo]: ['x'] } })).error, 'reviewSkip must be an object of comma-separated globs')
  assert.equal((await edit({ reviewSkip: { '/elsewhere': 'x' } })).error, '/elsewhere is not a dir of project dot')
  assert.equal((await edit({ reviewSkip: { [repo]: ' CHANGELOG.md, , docs/** ' } })).ok, true)
  assert.deepEqual((await state()).reviewSkip, { [repo]: ['CHANGELOG.md', 'docs/**'] })
  assert.ok(!/reviewSkip|skip glob/i.test(JSON.stringify(tools.map(([, t]) => t.parameters ?? {}))), 'row 2: no tool takes a skip glob')
  // Only listed files changed, a new folder's files one by one: still no review owed.
  commit('CHANGELOG.md', 'notes')
  mkdirSync(join(repo, 'docs'))
  writeFileSync(join(repo, 'docs', 'x.md'), 'new, not committed')
  assert.ok((await report()).includes(`\n\nReview: none owed, only CHANGELOG.md, docs/x.md changed since the review of ${first.slice(0, 7)}, which Skip review lists.\n`))
  assert.equal((await thread()).reviewOwed, false)

  // Anything else owes a review; the brief reads the delta first, with the earlier verdicts (row 6).
  rmSync(join(repo, 'docs'), { recursive: true })
  const second = commit('src/a.js', 'c')
  assert.doesNotMatch(await report(), /Review: none owed/)
  assert.equal((await thread()).reviewOwed, true)
  const delta = await brief()
  assert.ok(delta.includes(`for files not committed.\nThe last review saw ${first.slice(0, 7)} and found: A1 held.\nRead first what changed since: git -C ${repo} diff ${first}. A criterion that review held and the delta does not touch may be answered 'held: unchanged since ${first.slice(0, 7)}'. Check every broken or unproven criterion again.\n`), delta)
  await record('A1: broken — fails')
  assert.equal((await thread()).review.head, second)
  // A broken review never carries, even when nothing changed (p1#6); the next brief names its verdict.
  assert.doesNotMatch(await report(), /Review: none owed/)
  assert.equal((await thread()).reviewOwed, true)
  assert.ok((await brief()).includes(`The last review saw ${second.slice(0, 7)} and found: A1 broken.\n`))
  commit('src/a.js', 'd')
  await report()
  // A brief on a dirty worktree records no commit, so the next review is a full one.
  writeFileSync(join(repo, 'src', 'a.js'), 'dirty')
  await brief()
  assert.equal((await stored()).threads[id].briefHead, undefined)
  await record('A1: held — ok')
  assert.equal((await thread()).review.head, undefined)
  git('checkout', '--', 'src/a.js')
  assert.doesNotMatch(await report(), /Review: none owed/)
  assert.ok(!(await brief()).includes('The last review saw'))
  await record('A1: held — ok')

  // History rewritten: the commit the review saw is no ancestor of HEAD, so a review is owed and the brief reads it all.
  const seen = (await thread()).review.head
  git('commit', '--amend', '-qm', 'rewritten')
  assert.notEqual(git('rev-parse', 'HEAD'), seen)
  assert.doesNotMatch(await report(), /Review: none owed/)
  assert.equal((await thread()).reviewOwed, true)
  assert.ok(!(await brief()).includes('The last review saw'))

  // A carried review lets the thread resolve.
  await brief()
  await record('A1: held — ok')
  assert.match(await report(), /Review: none owed, nothing changed since the review of/)
  assert.match(await toolOf('sensencajo_close_thread').execute({ thread: id, action: 'resolve' }), /resolved/)
  // 0043 rows 1, 5, 7: a criterion CI settles never keeps a review from carrying, nor counts; the panel reads who settles it.
  const before = (await stored()).projects.dot.stats
  const ci = (await toolOf('sensencajo_spawn_thread').execute({ dir: repo, title: 'edit b', task: 'edit b', criteria: [...CRITERIA, { id: 'A2', text: 'is covered', check: 'codecov/patch', by: 'ci' }] }, { agent: hub })).split(' ')[1]
  const say = async (n) => {
    await ctx.listeners['session/event']({ id: ci }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Status: done\nVerified: A1 passed' }] } } })
    await ctx.listeners['session/event']({ id: ci }, { type: 'turn/end', data: { turn: n, reason: { kind: 'completed' } } })
    await wait(100)
    return hub.followups.at(-1).content[0].text
  }
  const firstReport = await say(1)
  assert.match(firstReport, / criteria="1\/1" [^]*\n\nNot settled yet: A2 \(CI\)\n/)
  assert.doesNotMatch(firstReport, /Review: none owed/)
  assert.equal((await state()).threads.find((t) => t.sessionId === ci).reviewOwed, true, 'a criterion CI settles skips no review')
  await toolOf('sensencajo_review_brief').execute({ thread: ci })
  assert.equal(await toolOf('sensencajo_review_record').execute({ thread: ci, reply: 'A1: held — ok\nA2: unproven — CI only' }), 'review of sensencajo/dot-2 recorded: 1 held')
  assert.match(await say(2), /\n\nReview: none owed, nothing changed since the review of/)
  const after = (await stored()).projects.dot.stats
  assert.deepEqual([after.criteriaNamed - before.criteriaNamed, after.criteriaTotal - before.criteriaTotal, after.unproven ?? 0], [2, 2, before.unproven ?? 0])
  assert.deepEqual((await state()).threads.find((t) => t.sessionId === ci).criteria, [{ id: 'A1', text: 'it works', named: true }, { id: 'A2', text: 'is covered', named: false, by: 'ci' }])
  const by = toolOf('sensencajo_spawn_thread').parameters.properties.criteria.items.properties.by
  assert.deepEqual([by.enum, by.description], [['reviewer', 'ci', 'owner'], 'Who settles it: reviewer, the default; ci, when only CI on the pull request can show it; owner, when only the owner can judge it.'])

  // 0039 row 6: newlines separate globs as commas do, for both lists.
  await edit({ reviewSkip: { [repo]: 'a\nb, c\n' }, checkFiles: { [repo]: ' x \n\ny, z' } })
  assert.deepEqual([(await state()).reviewSkip, (await state()).checkFiles], [{ [repo]: ['a', 'b', 'c'] }, { [repo]: ['x', 'y', 'z'] }])
  // Blank removes the list.
  await edit({ reviewSkip: { [repo]: ' ' } })
  assert.deepEqual((await state()).reviewSkip, {})
  ctx.dispose()
})

test('proposed rules: the coordinator proposes from two threads, only the owner adds or dismisses, the panel gets tasks not ids (0040 P1)', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  const tools = []
  const routes = {}
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], steers: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) }, steer(m) { (isNews(m) ? this.followups : this.steers).push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }) },
    worktrees: { create: async (_a, { name }) => ({ path: join(repo, name), branch: name, baseCommit: 'b0', repositoryRoot: repo }) },
  })
  apply(ctx, { root, rulesMaxChars: 200 })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const post = async (body, kind = 'owner') => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/rule'].handler(req, res, { principal: { kind } })
    return res
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects.find((p) => p.id === 'dot')
  const stored = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot }
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const toolOf = (name) => tools.find(([id, t]) => id === hub.id && t.name === name)?.[1]
  const spawn = async (task) => (await toolOf('sensencajo_spawn_thread').execute({ dir: repo, title: task, task, criteria: CRITERIA }, { agent: hub })).split(' ')[1]
  const a = await spawn('fix the parser')
  // Started by the owner: untitled, so the whole task names it.
  const b = (await run(`thread dot tidy ${'the very long module name '.repeat(4)}`)).text.split(' ')[1]
  // Row 2: coordinators only.
  assert.equal(tools.filter(([, t]) => t.name === 'sensencajo_propose_rule').map(([id]) => id).join(), hub.id)
  const propose = (args) => toolOf('sensencajo_propose_rule').execute(args)
  const rule = 'Unset every proxy variable before running tests.'
  const why = 'Both threads failed their first test run behind the proxy.'
  // Row 3: refusals, in order; a thread of another project is not one of this project's.
  const other = tmp()
  assert.equal((await run(`project add Other ${other}`)).kind, 'success')
  assert.equal((await run('project coordinator other')).kind, 'success')
  const otherHub = [...live.values()].find((agent) => ![hub.id, a, b].includes(agent.id))
  const foreign = (await tools.find(([id, t]) => id === otherHub.id && t.name === 'sensencajo_spawn_thread')[1].execute({ dir: other, title: 'elsewhere', task: 'elsewhere', criteria: CRITERIA }, { agent: otherHub })).split(' ')[1]
  await assert.rejects(propose({ rule, why, threads: [a, foreign] }), new RegExp(`^Error: ${foreign} is not a thread of project Dot$`))
  await assert.rejects(propose({ rule, why, threads: [a, 'nope'] }), /^Error: nope is not a thread of project Dot$/)
  await assert.rejects(propose({ rule, why, threads: [a, a] }), /^Error: a rule needs two or more threads that show it$/)
  await assert.rejects(propose({ rule: ' ', why, threads: [a, b] }), /^Error: rule must be 1 to 600 characters$/)
  await assert.rejects(propose({ rule, why: 'x'.repeat(1001), threads: [a, b] }), /^Error: why must be 1 to 1000 characters$/)
  // Row 5: stored, counted, answered.
  assert.equal(await propose({ rule: `  ${rule}  `, why, threads: [a, b] }), 'Proposed rule 1; the owner adds or dismisses it in the panel. Until then, keep giving threads what they need in their tasks.')
  const first = (await stored()).ruleProposals[0]
  assert.deepEqual([first.id, first.rule, first.why, first.threads, first.by, typeof first.at], [1, rule, why, [a, b], hub.id, 'number'])
  assert.equal((await stored()).stats.rulesProposed, 1)
  // Row 4: the same rule with other case and spacing is already proposed.
  await assert.rejects(propose({ rule: 'unset  EVERY proxy variable\nbefore running tests.', why, threads: [a, b] }), /^Error: this rule is already proposed$/)
  // Row 11: the panel gets tasks, never a session id.
  const shown = (await state()).ruleProposals
  assert.deepEqual(shown.map(({ id, rule: r, why: w, tasks }) => ({ id, r, w, tasks })), [{ id: 1, r: rule, w: why, tasks: ['fix the parser', `tidy ${'the very long module name '.repeat(4)}`.trim()] }])
  assert.ok(!JSON.stringify(shown).includes(a), 'no session id')
  // Row 1 / row 9: the owner only; 403 otherwise, and nothing is written.
  assert.equal((await post({ projectId: 'dot', id: 1, action: 'add' }, 'user')).status, 403)
  assert.equal(existsSync(join(root, 'projects', 'dot', 'rules.md')), false)
  assert.equal((await post({ projectId: 'dot', id: 9, action: 'add' })).body.error, 'no proposed rule 9')
  assert.equal((await post({ projectId: 'dot', id: 1, action: 'keep' })).body.error, 'action must be add or dismiss')
  // Add to an empty rules file: the rule alone; the proposal goes, the count goes up.
  assert.equal((await post({ projectId: 'dot', id: 1, action: 'add' })).body.text, 'rule 1 added to the standing rules')
  assert.equal(readFileSync(join(root, 'projects', 'dot', 'rules.md'), 'utf8'), `${rule}\n`)
  assert.deepEqual([(await stored()).ruleProposals, (await stored()).stats.rulesAdded], [undefined, 1])
  await assert.rejects(propose({ rule: rule.toUpperCase(), why, threads: [a, b] }), /^Error: the standing rules already say this$/)
  // Add after existing rules: a blank line between; past rulesMaxChars, refused and kept.
  assert.equal(await propose({ rule: 'Copy src/forze/_version.py into a fresh worktree.', why, threads: [b, a] }), 'Proposed rule 2; the owner adds or dismisses it in the panel. Until then, keep giving threads what they need in their tasks.')
  await post({ projectId: 'dot', id: 2, action: 'add' })
  assert.equal(readFileSync(join(root, 'projects', 'dot', 'rules.md'), 'utf8'), `${rule}\n\nCopy src/forze/_version.py into a fresh worktree.\n`)
  await propose({ rule: 'y'.repeat(150), why, threads: [a, b] })
  assert.equal((await post({ projectId: 'dot', id: 3, action: 'add' })).body.error, 'the standing rules would pass 200 characters; shorten them in Settings first')
  assert.equal((await stored()).ruleProposals.length, 1)
  // Dismiss: gone, remembered, never proposed again.
  assert.equal((await post({ projectId: 'dot', id: 3, action: 'dismiss' })).body.text, 'rule 3 dismissed')
  assert.deepEqual([(await stored()).ruleDismissed, (await stored()).stats.rulesDismissed], [['y'.repeat(150)], 1])
  await assert.rejects(propose({ rule: 'Y'.repeat(150), why, threads: [a, b] }), /^Error: the owner dismissed this rule$/)
  // At most 5 wait.
  for (const n of [1, 2, 3, 4, 5]) await propose({ rule: `rule number ${n}`, why, threads: [a, b] })
  await assert.rejects(propose({ rule: 'rule number 6', why, threads: [a, b] }), /^Error: 5 rules already wait for the owner$/)
  assert.deepEqual((await state()).ruleProposals.map((p) => p.id), [4, 5, 6, 7, 8])
  // Row 3's order: with 5 waiting, a rule the rules hold, one pending and one dismissed each get their own refusal first.
  await assert.rejects(propose({ rule, why, threads: [a, b] }), /^Error: the standing rules already say this$/)
  await assert.rejects(propose({ rule: 'rule number 1', why, threads: [a, b] }), /^Error: this rule is already proposed$/)
  await assert.rejects(propose({ rule: 'y'.repeat(150), why, threads: [a, b] }), /^Error: the owner dismissed this rule$/)
  await assert.rejects(propose({ rule: 'rule number 1', why, threads: [a] }), /^Error: a rule needs two or more threads that show it$/)
  // p1#8: a thread's session id, branch or worktree in the text reads as its task in the panel.
  const stored8 = (await stored()).ruleProposals
  assert.equal(stored8.length, 5)
  await post({ projectId: 'dot', id: 8, action: 'dismiss' })
  const thread = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads[a]
  await propose({ rule: 'Name the stale main.', why: `${a} on ${thread.branch} in ${thread.worktree} hit it.`, threads: [a, b] })
  assert.equal((await state()).ruleProposals.at(-1).why, '"fix the parser" on "fix the parser" in "fix the parser" hit it.')
  // p1#7: after the project is removed and added again under its id, its old threads are not its threads.
  const del = async () => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ projectId: 'dot' })) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(body) { this.body = JSON.parse(body) } }
    await routes['/sensencajo/project/delete'].handler(req, res, { principal: { kind: 'owner' } })
    return res.body
  }
  assert.equal((await del()).ok, true)
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  await assert.rejects(toolOf('sensencajo_propose_rule').execute({ rule: 'A new rule.', why, threads: [a, b] }), new RegExp(`^Error: ${a} is not a thread of project Dot$`))
  ctx.dispose()
})

test('an opened report names other threads by their tasks, the longest id first (0028 p0#51, 0040 row 18)', async () => {
  const root = tmp()
  const thread = (n, task, extra = {}) => ({ projectId: 'dot', dir: '/w', task, branch: `sensencajo/dot-${n}`, worktree: `/w/.wt/sensencajo/dot-${n}`, createdAt: n, ...extra })
  writeFileSync(join(root, 'store.json'), JSON.stringify({
    format: 1, defaults: {},
    threads: {
      s1: thread(1, 'fix the parser', { lastReport: 'Mine is sensencajo/dot-1 in /w/.wt/sensencajo/dot-1 (s1). Rebased on sensencajo/dot-12 from s12 at /w/.wt/sensencajo/dot-12.', lastReportedTurn: 2 }),
      // 0045 row 3: a titled thread goes by its title, its ids worded the same way.
      s4: thread(4, 'Rename it after sensencajo/dot-1', { title: 'Rename for sensencajo/dot-1' }),
      s12: thread(12, `tidy ${'the module '.repeat(6)}`),
      // 0028 row 55: a task and a criterion that name another thread, and the thread's own branch.
      s3: thread(3, 'Rebase sensencajo/dot-3 on sensencajo/dot-1 (s12).', { contract: { criteria: [{ id: 'A1', text: 'merges with sensencajo/dot-12 and /w/.wt/sensencajo/dot-1', check: 'x' }] } }),
    },
    queued: { 'queued-1': { projectId: 'dot', args: { task: 'after sensencajo/dot-1 and s3' }, by: 'command' }, 'queued-2': { projectId: 'dot', args: { title: 'After s1', task: 'wait for sensencajo/dot-4, then s1' }, by: 'tool' } },
    projects: {
      dot: { id: 'dot', name: 'Dot', dirs: ['/w'], threadDefaults: { provider: '', model: '' }, coordinatorDefaults: { provider: '', model: '' }, prWaits: { 'https://x/pull/1': { at: 1 }, 'https://x/pull/2': { at: 2 } }, ruleProposals: [{ id: 1, rule: 'Rebase first.', why: 'sensencajo/dot-1 and sensencajo/dot-12 both hit it.', threads: ['s1', 's3', 's4'], at: 1, by: 'hub' }] },
    },
  }))
  const routes = {}
  const ctx = fakeCtx({ webServer: { register: (r) => { routes[r.path] = r; return () => {} } }, agents: { get: () => undefined } })
  apply(ctx, { root })
  const [project] = (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects
  const long = `"tidy ${'the module '.repeat(6)}`.slice(0, 40) + '…"'
  // The thread's own ids stay for the panel's scrub; another thread's read as its task, never cut inside a longer one.
  assert.equal(project.threads.find((t) => t.sessionId === 's1').lastReport,
    `Mine is sensencajo/dot-1 in /w/.wt/sensencajo/dot-1 (s1). Rebased on ${long} from ${long} at ${long}.`)
  assert.equal(project.ruleProposals[0].why, `"fix the parser" and ${long} both hit it.`)
  // 0028 row 55: tasks and criteria read the same way, in rows and queued starts; the store keeps the text as written.
  const s3 = project.threads.find((t) => t.sessionId === 's3')
  assert.equal(s3.task, `Rebase sensencajo/dot-3 on "fix the parser" (${long}).`)
  assert.deepEqual(s3.criteria.map((c) => c.text), [`merges with ${long} and "fix the parser"`])
  // A quoted task that names threads itself brings no id back.
  assert.deepEqual(project.queued.map((q) => [q.task, q.fullTask]), [['after "fix the parser" and "Rebase a thread on a thread (a thread)."', undefined],
    ['After "fix the parser"', 'wait for "Rename for a thread", then "fix the parser"']])
  const s4 = project.threads.find((t) => t.sessionId === 's4')
  assert.deepEqual([s4.task, s4.fullTask], ['Rename for "fix the parser"', 'Rename it after "fix the parser"'])
  assert.ok(!('fullTask' in s3), 'only beside a title')
  assert.deepEqual(project.ruleProposals[0].tasks, ['fix the parser', `Rebase "Rebase a thread on a thread (a thread)." on "fix the parser" (${long}).`, 'Rename for "fix the parser"'])
  assert.equal(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads.s3.task, 'Rebase sensencajo/dot-3 on sensencajo/dot-1 (s12).')
  // 0041 row 6: the panel gets how many pull requests sensencajo watches.
  assert.equal(project.prWaits, 2)
  ctx.dispose()
})

/** A project with a coordinator, whose done threads sensencajo reviews through a stand-in for DSH's subagent service. */
async function reviewBench(more = {}) {
  const bench = {}
  const root = tmp()
  const repo = tmp()
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
  git('init', '-q')
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'base')
  const baseCommit = git('rev-parse', 'HEAD')
  let command
  const live = new Map()
  const tools = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) }, steered: [], steer(m) { this.steered.push(m); if (isNews(m)) this.followups.push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([sessionId, tool]); return () => {} }, restrict: () => () => {} } },
    }
    live.set(sessionId, agent)
    return agent
  }
  // As DSH's subagent service with delivery 'caller': a result promise the starter alone hears, and a dispose that ends it.
  const starts = []
  const routes = {}
  const subagents = {
    startActivation: async (spec) => {
      if (bench.refuse !== undefined) throw bench.refuse
      const start = { spec, disposed: 0 }
      start.result = new Promise((resolve, reject) => {
        start.end = (text, stopReason = 'completed') => resolve({ output: text === '' ? [] : [{ type: 'text', text }], stopReason })
        start.fail = reject
      })
      starts.push(start)
      await ctx.listeners['subagent/start']({ id: `r${starts.length}`, parentSessionId: spec.parent.id })
      return { childId: `r${starts.length}`, name: 'agent-1', result: start.result, dispose: async () => { start.disposed++; if (start.slow) await new Promise(() => {}); start.end('', 'aborted') } }
    },
  }
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {}, subagents,
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: {
      create: async (options) => {
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id), list: () => [...live.values()],
    },
    workspaceRegistry: { archivedSessionIds: [], create: async () => ({ attachSession: async () => {} }), pinSession: async () => {}, archiveSession: async (id) => { services.workspaceRegistry.archivedSessionIds.push(id) } },
    ...more,
    sessionController: { resolveAgent: async (id) => ({ agent: live.get(id) ?? newAgent(id) }), events: async () => ({ records: [], hasMore: false }) },
    worktrees: { create: async (_a, { name }) => ({ path: repo, branch: name, baseCommit, repositoryRoot: repo }), cleanupOf: async () => null },
  }
  const ctx = fakeCtx(services)
  apply(ctx, { root, maxOpenThreads: 20 })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = live.get([...live.keys()][0])
  const toolOf = (name) => tools.find(([id, t]) => id === hub.id && t.name === name)[1]
  const criteria = [{ id: 'A1', text: 'x', check: 'x' }, { id: 'A2', text: 'y', check: 'y' }, { id: 'A3', text: 'z', check: 'z', by: 'ci' }]
  const spawn = async (extra = {}) => (await toolOf('sensencajo_spawn_thread').execute({ dir: repo, title: 't', task: 't', criteria, ...extra }, { agent: hub })).split(' ')[1]
  const event = (id, type, data) => ctx.listeners['session/event']({ id }, { type, data })
  const end = async (id, turn, text = 'Status: done\nVerified: A1 passed; A2 passed') => {
    await event(id, 'turn/start', { turn })
    await event(id, 'assistant/message', { message: { content: [{ type: 'text', text }] } })
    await event(id, 'turn/end', { turn, reason: { kind: 'completed' } })
    await wait(150)
  }
  const reports = (id) => hub.followups.filter((m) => m.source.kind === 'sensencajo-report').map((m) => m.content[0].text).filter((t) => t.includes(`session="${id}"`))
  const reviewOf = (text) => /\n\n(Review: [^]*?)(?:\n\n|\nUsage|\n<\/thread-report>)/.exec(text)?.[1]
  const store = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')) }

  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    let status
    let answer
    await routes[path].handler(req, { setHeader() {}, writeHead(code) { status = code }, end(text) { answer = JSON.parse(text) } }, { principal: { kind: 'owner' } })
    if (status !== 200) throw new Error(answer.error)
    return answer
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  return Object.assign(bench, { state, tools, post, remove: () => post('/sensencajo/project/delete', { projectId: 'dot' }), root, repo, live, hub, starts, services, ctx, run, toolOf, spawn, event, end, reports, reviewOf, store })
}

test('sensencajo reviews a done thread itself and sends its report once, with the verdict (0047 P1)', async () => {
  const bench = await reviewBench()
  const { root, hub, starts, services, ctx, run, toolOf, spawn, event, end, reports, reviewOf, store } = bench

  // Held until the review ends, but stored at once for a crash (row 1).
  const a = await spawn()
  await end(a, 1)
  assert.deepEqual([starts.length, reports(a).length], [1, 0])
  const waiting = (await store()).threads[a]
  assert.deepEqual([waiting.reviewOwed, waiting.lastReportedTurn, waiting.pendingReport.turn, waiting.pendingReport.text.includes('Review:')], [1, 1, 1, false])
  // Row 2: the coordinator's own subagent, heard by sensencajo alone, on no named model while none is set.
  const home = realpathSync(join(root, 'projects', 'dot'))
  const { spec } = starts[0]
  assert.equal(spec.parent, hub)
  assert.deepEqual([spec.provider, spec.delivery, spec.label, spec.agentOptions, spec.signal.aborted], ['spawn', 'caller', `Review of ${waiting.branch}`, undefined, false])
  assert.deepEqual(spec.prompt, [{ type: 'text', text: `Read ${join(home, 'reviews', `${a}.md`)} and do what it says.` }])
  assert.match(readFileSync(join(home, 'reviews', `${a}.md`), 'utf8'), /^Review one change against its contract/)
  // Rows 3-4: recorded, and told once with only the lines that need an answer.
  const reply = 'Notes first.\n- **A1**: held — fine\nA2: broken — fails on []\nomits: the README, README.md:4\nA3: held\nThat is all.'
  starts[0].end(reply)
  await wait(50)
  const saved = join(home, 'reviews', `${a}.reply.md`)
  assert.equal(readFileSync(saved, 'utf8'), `${reply}\n`)
  assert.equal(reports(a).length, 1)
  assert.equal(reviewOf(reports(a)[0]), `Review: 1 held (A1), 1 broken, 1 departure.\nA2: broken — fails on []\nomits: the README, README.md:4\nFull reply: ${saved}`)
  const after = await store()
  assert.deepEqual([after.threads[a].review.turn, after.threads[a].review.broken, after.threads[a].pendingReport, after.threads[a].lastReport === reports(a)[0], after.projects.dot.stats.reviews], [1, ['A2'], undefined, true, 1])
  assert.equal(starts[0].disposed, 0, 'one that ended is not ended again')
  await toolOf('sensencajo_close_thread').execute({ thread: a, action: 'resolve' })

  const others = await Promise.all(Array.from({ length: 7 }, () => spawn()))
  const [reason, fails, mute, moved, refused, plain, paused] = others
  const kept = (id) => join(home, 'reviews', `${id}.reply.md`)
  // An earlier review's reply never passes for this one's.
  writeFileSync(kept(fails), 'old')
  await Promise.all([reason, fails, mute, moved].map((id) => end(id, 1)))
  assert.equal(existsSync(kept(fails)), false)
  assert.equal(starts.length, 5)
  const by = (id) => starts.findLast((s) => s.spec.prompt[0].text.includes(id))
  by(reason).end('half', 'error')
  by(fails).fail(new Error('lost'))
  by(mute).end('Looks good to me.')
  // A thread that goes on ends its review (row 6).
  await event(moved, 'turn/start', { turn: 2 })
  await wait(100)
  assert.deepEqual([reviewOf(reports(mute)[0]), reviewOf(reports(moved)[0])], [`Review: not run, its reply names no criterion as held, broken or unproven.\nFull reply: ${kept(mute)}`, 'Review: put off, the thread started another turn; its next done report brings one.'])
  assert.equal(readFileSync(kept(mute), 'utf8'), 'Looks good to me.\n')
  assert.equal(by(moved).disposed, 1)
  // One that failed waits to see whether DSH is stopping (p1#2).
  assert.deepEqual([reports(reason).length, reports(fails).length], [0, 0])
  bench.refuse = new Error('subagent limit reached')
  await end(refused, 1)
  await wait(2200)
  assert.deepEqual([reason, fails, refused].map((id) => reviewOf(reports(id)[0])), [`Review: not run, the reviewer ended with error.\nFull reply: ${kept(reason)}`, 'Review: not run, lost.', 'Review: not run, subagent limit reached.'])
  bench.refuse = undefined
  await assert.rejects(toolOf('sensencajo_close_thread').execute({ thread: mute, action: 'resolve' }), /owes a review/)

  // Nothing owed, nothing reviewed: a question; and in a paused project the report goes out as it is (row 1).
  await end(plain, 1, 'Status: question\nWhich one?')
  assert.deepEqual([starts.length, reports(plain).length, reviewOf(reports(plain)[0])], [5, 1, undefined])
  await run('project pause dot')
  await end(paused, 1)
  assert.deepEqual([starts.length, reports(paused).length, reviewOf(reports(paused)[0])], [5, 1, undefined])
  await run('project resume dot')

  // Unloaded in the middle: the reviewer is ended, nothing is sent, and the next start sends the report as it was (row 6).
  await end(plain, 2)
  const last = by(plain)
  ctx.dispose()
  await wait(2300)
  assert.deepEqual([last.disposed, reports(plain).length], [1, 1])
  const left = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads[plain]
  assert.deepEqual([left.pendingReport.turn, left.reviewOwed, left.review], [2, 2, undefined])
  // The reviewer model: the project's own, else Settings' (row 2).
  const file = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  file.defaults.reviewerModel = { provider: 'p', model: 'flash', effort: 'high' }
  writeFileSync(join(root, 'store.json'), JSON.stringify(file))
  const again = fakeCtx(services)
  apply(again, { root })
  await wait(150)
  assert.equal(reports(plain).length, 2)
  assert.equal(reviewOf(reports(plain)[1]), undefined)
  const say = async (id, turn) => {
    for (const [type, data] of [['turn/start', { turn }], ['assistant/message', { message: { content: [{ type: 'text', text: 'Status: done' }] } }], ['turn/end', { turn, reason: { kind: 'completed' } }]]) await again.listeners['session/event']({ id }, { type, data })
    await wait(150)
  }
  const timers = mock.method(globalThis, 'setTimeout')
  await say(plain, 3)
  assert.deepEqual(by(plain).spec.agentOptions, { provider: 'p', model: 'flash', reasoningEffort: 'high' })
  // Row 6: 45 minutes, then it is ended.
  const limit = timers.mock.calls.find((c) => c.arguments[1] === 45 * 60000)
  timers.mock.restore()
  limit.arguments[0]()
  await wait(50)
  assert.equal(reviewOf(reports(plain)[2]), 'Review: not run, it took longer than 45 minutes.')
  assert.equal(by(plain).disposed, 1)
  again.dispose()
  file.projects.dot.reviewerDefaults = { provider: 'q', model: 'pro', reasoningEffort: '' }
  writeFileSync(join(root, 'store.json'), JSON.stringify(file))
  const third = fakeCtx(services)
  apply(third, { root })
  await wait(150)
  for (const [type, data] of [['turn/start', { turn: 4 }], ['assistant/message', { message: { content: [{ type: 'text', text: 'Status: done' }] } }], ['turn/end', { turn: 4, reason: { kind: 'completed' } }]]) await third.listeners['session/event']({ id: plain }, { type, data })
  await wait(150)
  assert.deepEqual(by(plain).spec.agentOptions, { provider: 'q', model: 'pro' })
  third.dispose()
  await wait(50)
})

test('a review that is overtaken, or whose thread, project or coordinator goes, loses no report and records no wrong verdict (0047 P1)', async () => {
  const bench = await reviewBench({ subagentModelSelection: { allowedRoutes: () => [], defaultRoute: () => ({ provider: 'd', model: 'small' }) } })
  const { hub, starts, services, ctx, run, toolOf, spawn, event, end, reports, reviewOf, store } = bench
  const close = (thread, action) => toolOf('sensencajo_close_thread').execute({ thread, action })
  const say = (id, turn, text) => {
    // As DSH does with a message waiting: the next turn starts in the same breath as the done one ends.
    for (const [type, data] of [['assistant/message', { message: { content: [{ type: 'text', text }] } }], ['turn/end', { turn, reason: { kind: 'completed' } }], ['turn/start', { turn: turn + 1 }]]) {
      for (const handler of ctx.handlers['session/event']) handler({ id }, { type, data })
    }
  }
  const [quick, busy, boxed, lost] = [await spawn(), await spawn(), await spawn(), await spawn()]

  // Overtaken before it began: no reviewer starts, and the report still goes out, before the next turn's (p1#4).
  await event(quick, 'turn/start', { turn: 1 })
  say(quick, 1, 'Status: done\nVerified: A1 passed; A2 passed')
  await wait(150)
  assert.equal(starts.length, 0)
  assert.deepEqual(reports(quick).map(reviewOf), ['Review: put off, the thread started another turn; its next done report brings one.'])
  await end(quick, 2)
  assert.equal(starts.length, 1)
  starts[0].end('A1: held\nA2: held')
  await wait(50)
  assert.deepEqual([(await store()).threads[quick].review.turn, reports(quick).length], [2, 2])
  // With no reviewer model set it runs on DSH's default, not the coordinator's own (p1#5); 0031's notice never names it (p1#8).
  assert.deepEqual(starts[0].spec.agentOptions, { provider: 'd', model: 'small' })
  assert.equal((await store()).usageCursors.r1.stopNoticed, true)

  // While it runs the thread counts as at work (p1#9).
  await end(busy, 1)
  for (const tool of ['sensencajo_review_brief', 'sensencajo_review_record']) {
    await assert.rejects(toolOf(tool).execute({ thread: busy, reply: 'A1: held' }), /^Error: sensencajo is reviewing sensencajo\/dot-2; its report brings the verdict$/)
  }
  await assert.rejects(close(busy, 'resolve'), new RegExp(`^Error: thread ${busy} is under review; its report brings the verdict$`))
  await assert.rejects(close(busy, 'archive'), /is still working \(review\); wait for its report/)
  const refusal = await run('project archive dot')
  assert.deepEqual([refusal.kind, refusal.text.includes(`thread ${busy} is still working (review); add stop to stop it and archive`)], ['error', true])
  const gone = await run(`thread archive ${busy} stop`)
  assert.equal(gone.kind, 'success', gone.text)
  assert.equal(starts[1].disposed, 1)
  await wait(50)
  assert.equal(reviewOf(reports(busy)[0]), 'Review: not run, it was stopped to archive the thread.')

  // A rollover's successor is told of the review, not of a subagent that answers to it (p1#8).
  await end(boxed, 1)
  services.subagents.capacityOf = () => ({ running: 1 })
  assert.equal((await run('project rollover dot')).kind, 'success')
  const request = hub.followups.find((m) => m.source.kind === 'sensencajo-rollover')
  for (const handler of ctx.handlers['agent/pre-step']) await handler({ agent: hub, turn: 9, step: 1, messages: [request] }, async () => ({ kind: 'proceed', messages: [request] }))
  await event(hub.id, 'assistant/message', { message: { content: [{ type: 'text', text: 'handoff' }] } })
  await event(hub.id, 'turn/end', { turn: 9, reason: { kind: 'completed' } })
  await wait(100)
  const nextId = (await store()).projects.dot.coordinatorSessionId
  assert.notEqual(nextId, hub.id)
  const brief = bench.live.get(nextId).followups[0].content[0].text
  assert.match(brief, /- sensencajo\/dot-3 [^\n]*, under review, its report comes to you\n/)
  assert.doesNotMatch(brief, /subagents? still runs?/)

  // The coordinator is archived meanwhile: the verdict is kept and the report skipped, as any is then (p1#15).
  services.workspaceRegistry.archivedSessionIds.push(nextId)
  starts[2].end('A1: held\nA2: held')
  await wait(100)
  const all = () => [...bench.live.values()].flatMap((a) => a.followups).filter((m) => m.source.kind === 'sensencajo-report' && m.content[0].text.includes(`session="${boxed}"`))
  assert.equal(all().length, 0)
  assert.deepEqual([(await store()).threads[boxed].pendingReport, (await store()).threads[boxed].review.turn], [undefined, 1])
  services.workspaceRegistry.archivedSessionIds.pop()

  // The project is removed meanwhile: its reviewer ends and no one is told.
  await end(lost, 1)
  assert.equal(starts.length, 4)
  await bench.remove()
  await wait(100)
  assert.equal(starts[3].disposed, 1)
  assert.equal([...bench.live.values()].flatMap((a) => a.followups).filter((m) => m.content[0].text.includes(`session="${lost}"`)).length, 0)
  ctx.dispose()

  // The project is archived with stop: the reviewer goes first, as DSH counts it as the coordinator's work.
  const shut = await reviewBench()
  const last = await shut.spawn()
  await shut.end(last, 1)
  assert.equal((await shut.run('project archive dot stop')).kind, 'success')
  await wait(50)
  assert.deepEqual([shut.starts[0].disposed, shut.reports(last).length], [1, 0])
  shut.ctx.dispose()

  // Unloaded after the turn ended and before its report was stored: nothing would send it later, so it goes at once (p1#13).
  const cut = await reviewBench()
  const early = await cut.spawn()
  await cut.event(early, 'turn/start', { turn: 1 })
  await cut.event(early, 'assistant/message', { message: { content: [{ type: 'text', text: 'Status: done' }] } })
  for (const handler of cut.ctx.handlers['session/event']) handler({ id: early }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  cut.ctx.dispose()
  await wait(150)
  assert.deepEqual([cut.starts.length, cut.reports(early).map(cut.reviewOf)], [0, ['Review: not run, sensencajo was reloaded.']])

  // A reviewer that is slow to go holds up neither its report nor the next review (p1#4).
  const slow = await reviewBench()
  const lazy = await slow.spawn()
  await slow.end(lazy, 1)
  slow.starts[0].slow = true
  await slow.event(lazy, 'turn/start', { turn: 2 })
  await wait(50)
  assert.equal(slow.reports(lazy).length, 1)
  assert.match(await slow.toolOf('sensencajo_review_brief').execute({ thread: lazy }), /^The brief for /)
  await slow.end(lazy, 3)
  assert.equal(slow.starts.length, 2)
  slow.starts[1].end('A1: held\nA2: held')
  await wait(50)
  assert.equal((await slow.toolOf('sensencajo_close_thread').execute({ thread: lazy, action: 'resolve' })).includes('resolved'), true)
  slow.ctx.dispose()

  // A DSH without the service: the report goes out as before (row 5).
  const bare = await reviewBench({ subagents: undefined })
  const id = await bare.spawn()
  await bare.end(id, 1)
  assert.deepEqual(bare.reports(id).map(bare.reviewOf), ['Review: not run, DSH offers no subagents.'])
  bare.ctx.dispose()
})

test("a coordinator does without the owner's list of tools, at a start and at a reload, and starts even when DSH refuses the list (0048 row 1)", async () => {
  const root = tmp()
  const repo = tmp()
  const denied = []
  const shown = []
  const warned = []
  const agent = (id) => ({
    id, status: 'idle', session: { id, header: {} }, followup() {},
    ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: ({ deny }) => {
      if (deny.includes('run_code')) throw new Error('run_code is reserved')
      denied.push([id, deny])
      return () => shown.push(id)
    } } },
  })
  const project = { id: 'dot', name: 'Dot', dirs: [repo], coordinatorSessionId: 'hub' }
  for (const [list, expected] of [[undefined, [...COORDINATOR_HIDDEN_TOOLS]], [['only'], ['only']], [['run_code', 'x'], undefined]]) {
    denied.length = shown.length = warned.length = 0
    writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, usageCursors: {}, threads: {}, projects: { dot: project }, defaults: list === undefined ? {} : { coordinatorHiddenTools: list } }))
    const hub = agent('hub')
    const ctx = fakeCtx({ commands: { register: () => () => {} }, tools: {}, agents: { get: (id) => (id === 'hub' ? hub : undefined), list: () => [hub] } })
    ctx.logger.warn = (line) => warned.push(line)
    // A coordinator live when sensencajo loads, then one that starts.
    apply(ctx, { root })
    await ctx.listeners['agent/disposed']({ agent: hub })
    await ctx.listeners['agent/created']({ agent: hub, source: 'startup' })
    assert.deepEqual(denied, expected === undefined ? [] : [['hub', expected], ['hub', expected]])
    assert.deepEqual(warned.filter((line) => line.includes('hidden')), expected === undefined ? Array(2).fill('sensencajo: no tool hidden from coordinator hub: run_code is reserved') : [])
    ctx.dispose()
    assert.equal(shown.length, expected === undefined ? 0 : 1, 'unloading gives the tools back')
  }
})

test('a start names the open work whose scope shares files, and a pull request that only waits for its merge says when nothing else runs (0050 P1)', async () => {
  const watched = new Map()
  const forge = {
    changeRequestFromUrl: (url) => ({ repository: { forge: 'github', host: 'github.com', owner: 'o', name: 'r' }, number: Number(url.split('/').at(-1)) }),
    watch: (ref, listener) => { watched.set(ref.number, listener); return () => watched.delete(ref.number) },
    fetchChecks: async () => ({ checks: [] }), latest: () => undefined,
  }
  const bench = await reviewBench({ forge, agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) }, llm: { listProviders: () => ({ providers: [{ id: 'p' }], defaultProvider: 'p' }), listModels: async () => [{ id: 'm' }] } })
  const { root, repo, live, hub, ctx, run, toolOf, event, end, starts, services } = bench
  for (const file of ['src/a.js', 'src/b.js', 'src/deep/c.js', 'docs/x.md', 'CHANGELOG.md']) {
    mkdirSync(join(repo, file, '..'), { recursive: true })
    writeFileSync(join(repo, file), file)
  }
  execFileSync('git', ['-C', repo, 'add', '-A'])
  const criteria = [{ id: 'A1', text: 'x', check: 'x' }]
  const start = (scope) => toolOf('sensencajo_spawn_thread').execute({ dir: repo, title: 't', task: 't', criteria, ...(scope === undefined ? {} : { scope }) }, { agent: hub })
  const idOf = (text) => text.split(' ')[1]
  const share = (text) => /\. (Its scope [^]*)$/.exec(text)?.[1]

  // Rows 1-2: the files both scopes match, the three largest overlaps first; none for no scope or no shared file.
  const one = await start(['src/**', 'CHANGELOG.md'])
  assert.equal(share(one), undefined)
  assert.equal(share(await start()), undefined)
  assert.equal(share(await start(['docs/**'])), undefined)
  assert.equal(share(await start(['src/deep/**'])), 'Its scope shares 1 file with sensencajo/dot-1, such as src/deep/c.js: expect a conflict, or let one wait for the other.')
  assert.equal(share(await start(['**'])), ['Its scope shares 4 files with sensencajo/dot-1, such as CHANGELOG.md', 'Its scope shares 1 file with sensencajo/dot-3, such as docs/x.md', 'Its scope shares 1 file with sensencajo/dot-4, such as src/deep/c.js']
    .map((text) => `${text}: expect a conflict, or let one wait for the other.`).join(' '))
  // Largest first, and three at most.
  const named = (text) => [...share(text).matchAll(/shares (\d) files? with sensencajo\/dot-(\d)/g)].map(([, n, dot]) => `${dot}:${n}`)
  assert.deepEqual(named(await start(['src/**'])), ['1:3', '5:3', '4:1'])
  assert.deepEqual(named(await start(['src/**', 'docs/**'])), ['5:4', '1:3', '6:3'])
  // A file whose change needs no review is shared by nature.
  await bench.post('/sensencajo/project', { id: 'dot', changes: { reviewSkip: { [repo]: 'CHANGELOG.md, docs/**' } } })
  assert.equal(share(await start(['CHANGELOG.md', 'docs/**'])), undefined)

  // Resolved work counts only while its branch has a pull request that sensencajo follows.
  for (const thread of Object.keys((await bench.store()).threads)) if (thread !== hub.id) await run(`thread resolve ${thread}`)
  assert.equal(share(await start(['src/a.js'])), undefined)
  await toolOf('sensencajo_watch_pull_request').execute({ url: 'https://github.com/o/r/pull/1' })
  const poll = async (over) => {
    watched.get(1)({ snapshot: { state: 'open', checksRollup: 'success', checks: [], updatedAt: new Date(Date.now() - 6 * 60_000).toISOString(), unresolvedThreads: 0, reviewDecision: 'approved', mergeability: 'mergeable', headBranch: 'sensencajo/dot-1', ...over } })
    await wait(30)
  }
  const told = () => hub.followups.filter((m) => m.source.kind === 'sensencajo-pr-wait').map((m) => m.content[0].text)
  const IDLE = 'No thread is running. When an item is ready that shares no files with this pull request, start it now; otherwise tell the owner what waits for the merge.'
  await poll({ headSha: 'a1' })
  assert.ok(told().at(-1).endsWith(` ${IDLE}`))
  assert.match(share(await start(['src/a.js'])), /^Its scope shares 1 file with sensencajo\/dot-1, such as src\/a\.js/)

  // Row 3: only when nothing but the merge is left, and nothing runs, is under review or is queued.
  let n = 0
  const says = async (over = {}) => { await poll({ headSha: `b${++n}`, ...over }); assert.equal(told().length, n + 1); return told().at(-1).includes(IDLE) }
  assert.deepEqual([await says(), await says({ unresolvedThreads: 1 }), await says({ checksRollup: 'failure' }), await says({ mergeability: 'conflicting' }), await says({ reviewDecision: 'changes_requested' }), await says({ draft: true })], [true, false, false, false, false, false])
  const id = idOf(await start(['x/**']))
  live.get(id).status = 'running'
  assert.equal(await says(), false)
  live.get(id).status = 'idle'
  assert.equal(await says(), true)
  // Work of its own in the background, a turn not reported yet, and a thread that is still starting (p1#2).
  services.jobs = { list: (owner) => [{ owner, status: 'running' }] }
  assert.equal(await says(), false)
  delete services.jobs
  await event(id, 'turn/start', { turn: 1 })
  assert.equal(await says(), false)
  const { create } = services.worktrees
  let made
  services.worktrees.create = async (...args) => { await new Promise((resolve) => { made = resolve }); return create(...args) }
  await end(id, 1)
  starts[0].end('A1: held')
  await wait(50)
  const starting = start(['y/**'])
  await wait(50)
  assert.equal(await says(), false)
  made()
  await starting
  services.worktrees.create = create
  assert.equal(await says(), true)
  await end(id, 2)
  assert.equal(starts.length, 2)
  assert.equal(await says(), false, 'a thread under review is not done')
  starts[1].end('A1: held')
  await wait(50)
  assert.equal(await says(), true)
  await run('project pause dot')
  assert.equal(await says(), false, 'a paused project is held, not idle')
  await run('project resume dot')
  // A start that waits for its price counts as work to come.
  const hour = (h) => new Date(Date.now() + h * 3_600_000).toISOString().slice(11, 16)
  await bench.post('/sensencajo/defaults', { changes: { prices: [{ provider: 'p', model: 'm', hours: `${hour(-2)}-${hour(2)}`, hit: 1, miss: 1, output: 1, peakFactor: 2 }] } })
  const queued = await toolOf('sensencajo_spawn_thread').execute({ dir: repo, title: 't', task: 't', criteria, start: 'cheap' }, { agent: hub })
  assert.match(queued, /^queued /)
  assert.equal(await says(), false)
  await toolOf('sensencajo_close_thread').execute({ thread: idOf(queued).replace(':', ''), action: 'archive' })
  assert.equal(await says(), true)
  // A merge says nothing of it.
  await poll({ state: 'merged' })
  assert.ok(!told().at(-1).includes(IDLE))
  await wait(300)
  ctx.dispose()

  // Also open work: a resolved thread whose own pull request is open. Not: another folder's, an archived one's (p1#3).
  const other = tmp()
  const file = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  const [first, second, third] = Object.keys(file.threads)
  for (const [key, t] of Object.entries(file.threads)) if (![first, second, third].includes(key)) t.removedAt = 1
  Object.assign(file.threads[first], { state: 'resolved', resolvedAt: Date.now(), pr: { url: 'https://github.com/o/r/pull/9', number: 9, state: 'open' } })
  for (const key of [second, third]) Object.assign(file.threads[key], { state: undefined, contract: { criteria, scope: ['src/**'] } })
  file.threads[second].dir = other
  file.projects.dot.dirs.push(other)
  writeFileSync(join(root, 'store.json'), JSON.stringify(file))
  services.workspaceRegistry.archivedSessionIds.push(third)
  const again = fakeCtx(services)
  const warned = []
  again.logger.warn = (text) => warned.push(text)
  apply(again, { root, maxOpenThreads: 20 })
  const later = (scope, worktree) => {
    services.worktrees.create = async (_a, { name }) => ({ path: worktree, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo })
    return bench.tools.findLast(([key, t]) => key === hub.id && t.name === 'sensencajo_spawn_thread')[1].execute({ dir: repo, title: 't', task: 't', criteria, scope }, { agent: hub })
  }
  assert.equal(share(await later(['src/**'], repo)), 'Its scope shares 3 files with sensencajo/dot-1, such as src/a.js: expect a conflict, or let one wait for the other.')
  // A folder git cannot list never fails the start.
  assert.match(await later(['src/**'], tmp()), /^thread [^ ]+ started on /)
  assert.equal(warned.filter((text) => /^sensencajo: scope of .* not compared: /.test(text)).length, 1)
  again.dispose()
})

test('what a review missed becomes a review rule: proposed from one thread, added by the owner alone, carried by every brief (0049 P1)', async () => {
  const bench = await reviewBench()
  const { root, hub, run, toolOf, spawn, end, starts, store, ctx } = bench
  const one = await spawn()
  const two = await spawn()
  const propose = (args) => toolOf('sensencajo_propose_rule').execute({ rule: 'For every await: what is left when it is cancelled there?', threads: [one], why: 'A bot found it.', for: 'reviews', ...args })
  const answer = (id, action = 'add') => bench.post('/sensencajo/rule', { projectId: 'dot', id, action })
  const said = (sent) => sent.then((body) => body.text, (error) => error.message)
  const edit = (changes) => bench.post('/sensencajo/project', { id: 'dot', changes })
  const project = async () => (await store()).projects.dot
  const briefOf = (id) => readFileSync(join(realpathSync(join(root, 'projects', 'dot')), 'reviews', `${id}.md`), 'utf8')

  // Row 2: who it is for, and how many threads show it.
  await assert.rejects(propose({ for: 'all' }), /^Error: for must be threads or reviews$/)
  await assert.rejects(propose({ threads: [] }), /^Error: a review rule needs a thread whose review missed it$/)
  await assert.rejects(propose({ for: undefined }), /^Error: a rule needs two or more threads that show it$/)
  assert.equal(await propose(), 'Proposed rule 1; the owner adds or dismisses it in the panel. Once added, every review brief carries it.')
  await assert.rejects(propose(), /^Error: this rule is already proposed$/)
  // The same words may be a standing rule of their own.
  assert.equal(await propose({ for: 'threads', threads: [one, two] }), 'Proposed rule 2; the owner adds or dismisses it in the panel. Until then, keep giving threads what they need in their tasks.')
  await assert.rejects(propose({ for: 'threads', threads: [one, two] }), /^Error: this rule is already proposed$/)
  await answer(2, 'dismiss')
  await assert.rejects(propose({ for: 'threads', threads: [one, two] }), /^Error: the owner dismissed this rule$/)
  await assert.rejects(propose(), /^Error: this rule is already proposed$/, 'dismissed for threads, still waiting for reviews')
  assert.match(await propose({ for: 'threads', rule: 'Unset the proxies.', threads: [one, two] }), /Until then, keep giving threads what they need in their tasks\.$/)
  assert.deepEqual((await project()).ruleProposals.map((p) => p.for), ['reviews', undefined])
  assert.deepEqual((await bench.state()).ruleProposals.map((p) => p.for), ['reviews', undefined])

  // Row 1: nothing reaches a brief before the owner adds it; row 4: then every brief carries it, before the criteria's instructions.
  await end(one, 1)
  assert.ok(!briefOf(one).includes('Look for these'))
  starts[0].end('A1: held\nA2: held')
  assert.equal(await said(answer(1)), 'rule 1 added to the review rules')
  assert.equal((await project()).reviewRules, 'For every await: what is left when it is cancelled there?')
  assert.equal(existsSync(join(root, 'projects', 'dot', 'rules.md')), false, 'never a standing rule')
  assert.equal((await bench.state()).reviewRules, 'For every await: what is left when it is cancelled there?')
  await end(two, 1)
  assert.ok(briefOf(two).includes('\n\nLook for these in the changed code, one by one; earlier reviews in this project missed them:\nFor every await: what is left when it is cancelled there?\n\nTreat each criterion as failing'), briefOf(two))
  starts[1].end('A1: held\nA2: held')
  await assert.rejects(propose({ rule: 'for every AWAIT:  what is left when it is cancelled there?' }), /^Error: the review rules already say this$/)
  // A thread with no contract is reviewed against its task, with the same rules.
  const bare = (await run('thread dot plain work')).text.split(' ')[1]
  await toolOf('sensencajo_review_brief').execute({ thread: bare })
  assert.match(briefOf(bare), /at most once\.\n\nLook for these in the changed code[^\n]*\nFor every await[^\n]*\n\nAnswer one line for each departure/)

  // Row 3: at most 4000 characters, added or edited; a second rule goes after a blank line.
  assert.equal(await propose({ rule: 'Second?' }), 'Proposed rule 4; the owner adds or dismisses it in the panel. Once added, every review brief carries it. The review rules so far:\nFor every await: what is left when it is cancelled there?')
  await edit({ reviewRules: 'x'.repeat(3993) })
  assert.equal(await said(answer(4)), 'the review rules would pass 4000 characters; shorten them in Settings first')
  await edit({ reviewRules: ' first \n' })
  await answer(4)
  assert.equal((await project()).reviewRules, 'first\n\nSecond?')
  assert.equal(await said(edit({ reviewRules: 'x'.repeat(4001) })), 'the review rules are at most 4000 characters')
  await edit({ reviewRules: ' ' })
  assert.equal((await project()).reviewRules, undefined)
  // The standing rule still goes to rules.md.
  await answer(3)
  assert.equal(readFileSync(join(root, 'projects', 'dot', 'rules.md'), 'utf8'), 'Unset the proxies.\n')
  // Dismissed for good, whoever it is for.
  await propose({ rule: 'Third?' })
  await answer(5, 'dismiss')
  await assert.rejects(propose({ rule: 'third?' }), /^Error: the owner dismissed this rule$/)
  ctx.dispose()
})

test('a report and a pull request message join the coordinator\'s running turn, and queue while it rolls over (0053 P1)', async () => {
  let poll
  const forge = {
    changeRequestFromUrl: () => ({ repository: { forge: 'github', host: 'github.com', owner: 'o', name: 'r' }, number: 1 }),
    watch: (_ref, listener) => { poll = listener; return () => {} },
    fetchChecks: async () => ({ checks: [] }), latest: () => undefined,
  }
  const { hub, ctx, run, spawn, end, toolOf } = await reviewBench({ forge })
  const ask = 'Status: question\nQuestions: which one?'
  const settle = async (headSha) => {
    poll({ snapshot: { state: 'open', checksRollup: 'success', checks: [], updatedAt: new Date(Date.now() - 6 * 60_000).toISOString(), unresolvedThreads: 0, reviewDecision: 'approved', mergeability: 'mergeable', headBranch: 'x', headSha } })
    await wait(30)
  }
  const id = await spawn()
  await toolOf('sensencajo_watch_pull_request').execute({ url: 'https://github.com/o/r/pull/1' })
  await end(id, 1, ask)
  await settle('a1')
  // Row 1: both are steered, the report under its own id.
  assert.deepEqual(hub.steered.map((m) => [m.source.kind, m.id.startsWith('sensencajo-report-') ? m.id : undefined]),
    [['sensencajo-report', `sensencajo-report-${id}-1`], ['sensencajo-pr-wait', undefined]])

  // Rows 2-3: from the rollover's request on they queue, as the request itself does.
  assert.equal((await run('project rollover dot')).kind, 'success')
  await end(id, 2, ask)
  await settle('a2')
  assert.equal(hub.steered.length, 2)
  assert.deepEqual(hub.followups.slice(-3).map((m) => m.source.kind), ['sensencajo-rollover', 'sensencajo-report', 'sensencajo-pr-wait'])
  ctx.dispose()
})
