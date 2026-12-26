import assert from 'node:assert/strict'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply } from '../index.js'
import { localDay, openStore } from '../store.js'
import { CRITERIA, tmp, wait, fakeCtx } from './helpers.js'

test('budgets: spend per local day, the coordinator refused at a budget, the owner warned past it (0019 P1)', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const routes = {}
  const created = []
  const tools = []
  const logs = {}
  const now = Date.now()
  const call = (seq, time, tokens) => ({ type: 'event', event: { type: 'assistant/message', seq, time, data: { message: { source: { provider: 'ds', model: 'pro' } }, usage: { inputTokens: tokens, outputTokens: 0 } } } })
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        created.push(options.sessionId)
        const agent = {
          id: options.sessionId, followup: () => {}, session: { header: {} },
          ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push(tool); return () => {} }, restrict: () => () => {} } },
        }
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: () => undefined,
    },
    sessionController: { events: async ({ address }) => ({ records: logs[address.sessionId] ?? [], hasMore: false, cursor: 0 }) },
    workspaceRegistry: { archivedSessionIds: [], create: async () => ({ attachSession: async () => {} }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }) },
  })
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return [res.status, res.body]
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  const budget = (changes) => post('/sensencajo/project', { id: 'dot', changes: { budget: changes } })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = created.at(-1)
  // ds/pro at $1000 per 1M uncached: 3000 tokens today cost $3; a call 20 days ago is outside every period and pruned.
  const price = { provider: 'ds', model: 'pro', hit: 0, miss: 1000, output: 0, hours: '' }
  assert.equal((await post('/sensencajo/defaults', { changes: { prices: [price] } }))[0], 200)
  const today = new Date(now)
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12).getTime()
  // Yesterday's call costs nothing, so the figures below hold on any weekday; it only adds a day key.
  logs[hub] = [call(1, now - 20 * 864e5, 9000), call(2, yesterday, 0), call(3, now, 3000)]
  await ctx.listeners['session/event']({ id: hub }, { type: 'turn/end', data: { turn: 1 } })
  await wait(20)

  // Budget edits (row 3): numbers above 0, null removes one; no budget, no spend in the state.
  assert.deepEqual([(await state()).budget, (await state()).spend], [{}, undefined])
  for (const [changes, error] of [
    [{ daily: 0 }, 'budget.daily must be a number above 0, or null to remove it'],
    [{ daily: -1 }, 'budget.daily must be a number above 0, or null to remove it'],
    [{ weekly: '5' }, 'budget.weekly must be a number above 0, or null to remove it'],
    [{ monthly: 1 }, 'unknown budget monthly; it is daily or weekly'],
    [5, 'budget must be { daily?, weekly? }'],
  ]) assert.deepEqual(await budget(changes), [400, { error }], JSON.stringify(changes))
  assert.equal((await budget({ daily: 5, weekly: 3 }))[0], 200)
  assert.deepEqual([(await state()).budget, (await state()).spend], [{ daily: 5, weekly: 3 }, { today: { cost: 3, unpriced: [] }, week: { cost: 3, unpriced: [] } }])

  // The coordinator's spawn is refused at a reached budget, before any session (row 5).
  const spawn = tools.find((tool) => tool.name === 'sensencajo_spawn_thread')
  const before = created.length
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), title: 'one', task: 'one', criteria: CRITERIA }, {}),
    /^Error: project dot has spent \$3\.00 of its \$3\.00 weekly budget; new threads wait until Monday or until the owner raises it$/)
  assert.equal((await budget({ daily: 2, weekly: null }))[0], 200)
  assert.deepEqual((await state()).budget, { daily: 2 }, 'null removes a budget')
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), title: 'one', task: 'one', criteria: CRITERIA }, {}),
    /^Error: project dot has spent \$3\.00 of its \$2\.00 daily budget; new threads wait until tomorrow or until the owner raises it$/)
  assert.equal(created.length, before)

  // The owner's spawns go ahead with a warning (row 6).
  const [status, reply] = await post('/sensencajo/thread', { projectId: 'dot', task: 'two' })
  assert.deepEqual([status, reply.warning], [200, 'over budget: $3.00 of $2.00 today'])
  assert.equal((await budget({ weekly: 1 }))[0], 200)
  assert.match((await run('thread dot three')).text, /; over budget: \$3\.00 of \$2\.00 today; over budget: \$3\.00 of \$1\.00 this week$/)
  assert.equal(created.length, before + 2)

  // A recount rebuilds the days (row 1); an unpriced model counts $0 and is named (row 2).
  assert.equal((await post('/sensencajo/defaults', { changes: { prices: [{ ...price, hours: 'Sat 00:00-01:00' }] } }))[0], 200)
  await wait(20)
  assert.equal((await state()).spend.today.cost, 3)
  assert.equal((await post('/sensencajo/defaults', { changes: { prices: [] } }))[0], 200)
  await wait(20)
  assert.deepEqual((await state()).spend.today, { cost: 0, unpriced: ['ds/pro'] })
  await spawn.execute({ dir: realpathSync(repo), title: 'four', task: 'four', criteria: CRITERIA }, {})
  assert.equal(created.length, before + 3, 'nothing priced, nothing reached')
  ctx.dispose()
  await wait(50)
  const file = join(root, 'store.json')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  assert.deepEqual(Object.keys(data.projects.dot.spend).sort(), [localDay(yesterday), localDay(now)], 'one key per local day; older days are pruned')

  // A store folded before spend per day existed is recounted once at start, so its spend is whole (row 1).
  delete data.spendCounted
  delete data.projects.dot.spend
  writeFileSync(file, JSON.stringify(data))
  const again = fakeCtx({
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: { get: () => undefined },
    sessionController: { events: async ({ address }) => ({ records: logs[address.sessionId] ?? [], hasMore: false, cursor: 0 }) },
  })
  apply(again, { root })
  await wait(50)
  assert.deepEqual(Object.keys((await state()).spend), ['today', 'week'])
  again.dispose()
  await wait(50)
  const recounted = JSON.parse(readFileSync(file, 'utf8'))
  assert.deepEqual([recounted.spendCounted, Object.keys(recounted.projects.dot.spend).sort()], [true, [localDay(yesterday), localDay(now)]])
  assert.equal(openStore(root).data.spendCounted, true, 'the flag survives a load, so the recount is not repeated')
})

test('budget alerts: the coordinator told once at 80% and at the cap, and once of a runaway thread (0019 P2)', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const routes = {}
  const created = []
  const logs = {}
  const messages = []
  const archived = []
  let seq = 0
  const call = (time, tokens) => ({ type: 'event', event: { type: 'assistant/message', seq: ++seq, time, data: { message: { source: { provider: 'ds', model: 'pro' } }, usage: { inputTokens: tokens, outputTokens: 0 } } } })
  let jobs = []
  const services = () => ({
    // 0041 row 1: a background job in flight holds a working turn.
    jobs: { list: (caller) => jobs.map((job) => ({ owner: caller, ...job })) },
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        created.push(options.sessionId)
        const agent = { id: options.sessionId, followup: () => {}, session: { header: {} }, ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } } }
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: () => undefined,
    },
    sessionController: {
      events: async ({ address }) => ({ records: logs[address.sessionId ?? address.childSessionId] ?? [], hasMore: false, cursor: 0 }),
      resolveAgent: async () => ({ agent: { followup: (m) => messages.push(m.content[0].text), steer(m) { this.followup(m) } } }),
    },
    workspaceRegistry: { archivedSessionIds: archived, create: async () => ({ attachSession: async () => {} }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }) },
  })
  let ctx = fakeCtx(services())
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return res.status
  }
  // $1 per 1000 uncached tokens: the coordinator's calls fold at its turn's end; a thread's through its subagent's end,
  // so no report is sent.
  const spend = async (id, tokens) => {
    ;(logs[id] ??= []).push(call(Date.now(), tokens))
    if (id === hub) await ctx.listeners['session/event']({ id }, { type: 'turn/end', data: { turn: 1 } })
    else await ctx.listeners['subagent/end']({ id })
    await wait(20)
  }
  const told = () => messages.splice(0)
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  let hub
  hub = created.at(-1)
  assert.equal(await post('/sensencajo/defaults', { changes: { prices: [{ provider: 'ds', model: 'pro', hit: 0, miss: 1000, output: 0, hours: '' }], runawayUsd: 2 } }), 200)
  assert.equal(await post('/sensencajo/project', { id: 'dot', changes: { budget: { daily: 5 } } }), 200)

  // Daily: nothing under 80%; one message at 80%, none more until the cap, one at the cap (row 7).
  await spend(hub, 3000)
  assert.deepEqual(told(), [])
  await spend(hub, 1000)
  assert.deepEqual(told(), ['Budget: project Dot has spent $4.00 of its $5.00 daily budget (80%). Finish what is running and start nothing new without asking the owner.'])
  await spend(hub, 100)
  assert.deepEqual(told(), [])
  await spend(hub, 1000)
  assert.deepEqual(told(), ['Budget: project Dot has reached its $5.00 daily budget ($5.10). New threads are refused until tomorrow; running threads go on. Tell the owner.'])
  // A recount and a restart send nothing twice.
  assert.equal(await post('/sensencajo/defaults', { changes: { prices: [{ provider: 'ds', model: 'pro', hit: 0, miss: 1000, output: 0, hours: 'Sat 00:00-00:01' }] } }), 200)
  await wait(50)
  ctx.dispose()
  await wait(20)
  ctx = fakeCtx(services())
  apply(ctx, { root })
  await wait(50)
  await spend(hub, 10)
  assert.deepEqual(told(), [], 'recorded levels are not sent again')
  // Weekly at 80% while the coordinator is archived: nothing, and nothing recorded, so it comes once it is back.
  assert.equal(await post('/sensencajo/project', { id: 'dot', changes: { budget: { weekly: 6 } } }), 200)
  archived.push(hub)
  await spend(hub, 10)
  assert.deepEqual(told(), [])
  archived.length = 0
  await spend(hub, 10)
  assert.deepEqual(told(), ['Budget: project Dot has spent $5.13 of its $6.00 weekly budget (85%). Finish what is running and start nothing new without asking the owner.'])
  // Lowered under the spend: the cap follows.
  assert.equal(await post('/sensencajo/project', { id: 'dot', changes: { budget: { weekly: 5 } } }), 200)
  await spend(hub, 10)
  assert.deepEqual(told(), ['Budget: project Dot has reached its $5.00 weekly budget ($5.14). New threads are refused until Monday; running threads go on. Tell the owner.'])

  // Runaway (row 8): a thread past runawayUsd without a report is named once; its next report rearms it.
  assert.equal((await run('thread dot loop')).kind, 'success')
  const loop = created.at(-1)
  await ctx.listeners['subagent/start']({ id: 'kid', parentSessionId: loop })
  await spend('kid', 1500)
  assert.deepEqual(told(), [])
  await spend('kid', 1000)
  assert.deepEqual(told(), [`Thread sensencajo/dot-1 (${loop}) has spent $2.50 since its last report without reporting. Check on it with sensencajo_message_thread; if it does not answer, ask the owner to stop it.`])
  await spend('kid', 1000)
  assert.deepEqual(told(), [])
  const report = async (turn) => {
    await ctx.listeners['session/event']({ id: loop }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
    await wait(20)
    return told()
  }
  assert.match((await report(1)).join('\n'), /^<thread-report /)
  // A turn that is reported is not a runaway, however much it spent.
  logs[loop] = [call(Date.now(), 3000)]
  const turnTwo = await report(2)
  assert.equal(turnTwo.length, 1)
  assert.match(turnTwo[0], /^<thread-report [^]*Usage since the last report: 3000 uncached/)
  await spend('kid', 2100)
  assert.equal(told().length, 1, 'rearmed by the report')
  await report(3)
  // A turn held as working, its job running, has not reported: its spend is checked when it ends.
  logs[loop].push(call(Date.now(), 2500))
  const event = (type, data) => ctx.listeners['session/event']({ id: loop }, { type, data })
  jobs = [{ status: 'running' }]
  await event('turn/start', { turn: 4 })
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'Still going.\nStatus: working' }] } })
  await event('turn/end', { turn: 4, reason: { kind: 'completed' } })
  await wait(20)
  jobs = []
  assert.deepEqual(told(), [`Thread sensencajo/dot-1 (${loop}) has spent $2.50 since its last report without reporting. Check on it with sensencajo_message_thread; if it does not answer, ask the owner to stop it.`])
  // Off at 0, and never sent to an archived coordinator.
  await report(5)
  assert.equal(await post('/sensencajo/defaults', { changes: { runawayUsd: 0 } }), 200)
  await spend('kid', 3000)
  assert.deepEqual(told(), [])
  assert.equal(await post('/sensencajo/defaults', { changes: { runawayUsd: 1 } }), 200)
  archived.push(hub)
  await spend('kid', 3000)
  assert.deepEqual(told(), [])
  ctx.dispose()
})

test('usage ledger: each call counted once per model and period, subagents into their root, removed threads skipped (0006 P1)', async () => {
  const root = tmp()
  const repo = tmp()
  const sat = Date.UTC(2026, 11, 19, 12) // Saturday noon UTC: off-peak
  const mon = Date.UTC(2026, 11, 14, 2, 30) // Monday 02:30 UTC: peak
  const call = (seq, time, provider, model, usage) => ({ type: 'event', event: { type: 'assistant/message', seq, time, data: { message: { source: { kind: 'model', provider, model } }, usage } } })
  const other = (seq) => ({ type: 'event', event: { type: 'user/message', seq, time: sat, data: {} } })
  const logs = {
    th: [other(1), call(2, sat, 'ds', 'pro', { inputTokens: 100, outputTokens: 10, cacheReadTokens: 900, cacheWriteTokens: 0 }), call(3, mon, 'qw', 'max', { inputTokens: 50, outputTokens: 5 })],
    hub: [call(1, mon, 'ds', 'pro', { inputTokens: 10, outputTokens: 1, cacheReadTokens: 90 })],
    gone: [call(1, sat, 'ds', 'pro', { inputTokens: 999, outputTokens: 999 })],
    kid: [call(1, sat, 'ds', 'flash', { inputTokens: 20, outputTokens: 2, cacheReadTokens: 180 })],
  }
  const addresses = []
  let route
  const routes = {}
  const reports = []
  // Only qw/max has a price line with hours: its calls split by them, every other model's are off-peak (0006 row 5).
  const qwen = { provider: 'qw', model: 'max', hit: 0, miss: 1, output: 1, hours: 'Mon-Fri 01:00-04:00', peakFactor: 2 }
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, defaults: { prices: [qwen] },
    projects: { dot: { id: 'dot', name: 'Dot', dirs: [repo], preset: '', threadDefaults: { provider: '', model: '' }, coordinatorSessionId: 'hub', previousCoordinators: ['old'] } },
    threads: {
      th: { projectId: 'dot', dir: repo, branch: 'b', worktree: '/w/th', task: 't', createdAt: 1 },
      done: { projectId: 'dot', dir: repo, branch: 'd', worktree: '/w/done', task: 'd', createdAt: 2, state: 'resolved' },
      gone: { projectId: 'dot', dir: repo, branch: 'g', worktree: '/w/g', task: 'g', createdAt: 0, removedAt: 5 },
    } }))
  const ctx = fakeCtx({
    commands: { register: () => () => {} },
    webServer: { register: (r) => { routes[r.path] = r; if (r.path === '/sensencajo/state') route = r; return () => {} } },
    agents: { get: () => undefined },
    sessionController: {
      resolveAgent: async () => ({ agent: { followup: (m) => reports.push(/^Usage since the last report: .*$/m.exec(m.content[0].text)?.[0]), steer(m) { this.followup(m) } } }),
      // Two records a page, read backward from the end, so paging and the stop at the cursor are exercised.
      events: async ({ address, beforeSeq }) => {
        addresses.push(address)
        const all = logs[address.kind === 'session' ? address.sessionId : address.childSessionId] ?? []
        const end = beforeSeq === undefined ? all.length : all.findIndex((r) => r.event.seq >= beforeSeq)
        return { records: all.slice(Math.max(0, end - 2), end), hasMore: end > 2, cursor: 0 }
      },
    },
  })
  apply(ctx, { root })
  await wait(20)
  const stored = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))

  // 0029 row 3: whose session it is, for the way back in DSH's session header.
  const owner = async (id) => {
    const response = await routes['/sensencajo/session'].resource(new Request(`http://x/sensencajo/session?id=${id}`))
    return [response.status, await response.json()]
  }
  assert.deepEqual(await owner('th'), [200, { projectId: 'dot', name: 'Dot', kind: 'thread' }])
  assert.deepEqual(await owner('done'), [200, { projectId: 'dot', name: 'Dot', kind: 'thread' }], 'a closed thread')
  assert.deepEqual(await owner('hub'), [200, { projectId: 'dot', name: 'Dot', kind: 'coordinator' }])
  assert.deepEqual(await owner('old'), [200, { projectId: 'dot', name: 'Dot', kind: 'coordinator' }], 'a previous coordinator')
  for (const id of ['gone', 'kid', 'nope', '']) assert.deepEqual(await owner(id), [404, { error: 'not a sensencajo session' }], id || 'no id')
  await wait(300)
  let data = stored()
  assert.deepEqual(data.threads.th.usage, {
    'ds/pro': { offPeak: { miss: 100, hit: 900, write: 0, out: 10, calls: 1 } },
    'qw/max': { peak: { miss: 50, hit: 0, write: 0, out: 5, calls: 1 } },
  }, 'per model and period; absent cache counts are 0')
  assert.deepEqual(data.projects.dot.coordinatorUsage, { 'ds/pro': { offPeak: { miss: 10, hit: 90, write: 0, out: 1, calls: 1 } } }, 'the coordinator is a root, its ledger on the project; no hours, no peak')
  assert.equal(data.threads.gone.usage, undefined, 'a removed thread is never caught up')
  assert.deepEqual(data.usageCursors.th, { root: 'th', seq: 3 })

  // A subagent of the thread counts toward it, read through its parent; a second catch-up adds nothing.
  await ctx.listeners['subagent/start']({ id: 'kid', parentSessionId: 'th' })
  await ctx.listeners['subagent/end']({ id: 'kid' })
  await ctx.listeners['session/event']({ id: 'th' }, { type: 'turn/end', data: { turn: 1 } })
  await wait(20)
  assert.deepEqual(addresses.find((a) => a.kind === 'subagent'), { kind: 'subagent', parentSessionId: 'th', childSessionId: 'kid', mode: 'unknown' })
  const body = await (await route.resource(new Request('http://x/sensencajo/state'))).json()
  const [project] = body.projects
  // th: 100 + 900 + 10 + 50 + 5 + kid 20 + 180 + 2 = 1267 tokens, 1080 of 1250 input cached.
  assert.deepEqual(project.threads.find((t) => t.sessionId === 'th').usage, { total: 1267, cachedShare: 86, unpriced: ['ds/flash', 'ds/pro'] })
  assert.deepEqual(project.coordinator.usage, { total: 101, cachedShare: 90, unpriced: ['ds/pro'] })
  assert.deepEqual(project.usage, { total: 1368, cachedShare: 86, unpriced: ['ds/flash', 'ds/pro'] }, 'the project sums its coordinator and listed threads')
  // 0027 row 1: the coordinator's context is its newest call's prompt, shown while DSH's meter has none; not yet due.
  assert.deepEqual([data.projects.dot.coordinatorContext, project.coordinator.context, project.coordinator.tokens, project.coordinator.contextHigh], [100, 100, { used: 100 }, false])
  // A coordinator subagent's call counts in its ledger but is not the coordinator's context.
  logs.scout = [call(1, sat, 'ds', 'flash', { inputTokens: 5, outputTokens: 1 })]
  await ctx.listeners['subagent/start']({ id: 'scout', parentSessionId: 'hub' })
  await ctx.listeners['subagent/end']({ id: 'scout' })
  await wait(20)
  const scouted = (await (await route.resource(new Request('http://x/sensencajo/state'))).json()).projects[0].coordinator
  assert.deepEqual([scouted.context, scouted.usage.total], [100, 107])

  // New hours for ds/pro recount every log from the start (0006 row 11): the Monday call moves to peak, none doubles.
  const post = async (changes) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ changes })) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/defaults'].handler(req, res, { principal: { kind: 'owner' } })
    return res.status
  }
  const pro = { provider: 'ds', model: 'pro', hit: 0, miss: 1, output: 1, hours: 'Mon 00:00-24:00', peakFactor: 2 }
  assert.equal(await post({ prices: [qwen, pro] }), 200)
  await wait(50)
  const readsBefore = addresses.length
  assert.equal(await post({ prices: [qwen, { ...pro, miss: 2 }] }), 200)
  await wait(50)
  assert.equal(addresses.length, readsBefore, 'a price change alone recounts nothing')

  // Reports count what the thread's tree used since the one before (0006 row 10): the first carries the subagent's calls;
  // after a recount moves a past call to another bucket, the next carries only the new call, priced.
  assert.deepEqual(reports, ['Usage since the last report: 170 uncached, 1080 cached, 17 out'])
  // The new call is folded before the recount, so the recount must not count it twice.
  logs.th.push(call(4, sat, 'qw', 'max', { inputTokens: 7000, outputTokens: 3000 }))
  await ctx.listeners['subagent/end']({ id: 'th' })
  await wait(20)
  assert.equal(await post({ prices: [{ ...qwen, hours: '' }, { ...pro, miss: 2 }] }), 200)
  await ctx.listeners['session/event']({ id: 'th' }, { type: 'turn/end', data: { turn: 2 } })
  await wait(50)
  assert.equal(reports[1], 'Usage since the last report: 7000 uncached, 0 cached, 3000 out, $0.0100')
  // Amber at the rollover threshold (0027 p1#2), never at 0.
  const high = async () => (await (await route.resource(new Request('http://x/sensencajo/state'))).json()).projects[0].coordinator.contextHigh
  assert.equal(await post({ rolloverTokens: 100 }), 200)
  assert.equal(await high(), true)
  assert.equal(await post({ rolloverTokens: 0 }), 200)
  assert.equal(await high(), false)
  assert.equal(project.threads.find((t) => t.sessionId === 'gone'), undefined)
  ctx.dispose()
  await wait(300)
  data = stored()
  assert.equal(data.threads.th.usage['ds/flash'].offPeak.calls, 1, 'the subagent call is counted once, read again through its parent')
  assert.deepEqual(data.threads.th.usage['ds/pro'], { offPeak: { miss: 100, hit: 900, write: 0, out: 10, calls: 1 } }, 'the Saturday call stays off-peak')
  assert.deepEqual(data.projects.dot.coordinatorUsage, { 'ds/pro': { peak: { miss: 10, hit: 90, write: 0, out: 1, calls: 1 } }, 'ds/flash': { offPeak: { miss: 5, hit: 0, write: 0, out: 1, calls: 1 } } }, 'the Monday call is peak now; the scout\'s call counted once')
  assert.equal(data.projects.dot.coordinatorContext, 100, 'a recount keeps the coordinator\'s own figure')
  assert.deepEqual(data.threads.th.usage['qw/max'], { offPeak: { miss: 7050, hit: 0, write: 0, out: 3005, calls: 2 } }, 'no hours now: both calls off-peak')
  assert.equal(data.threads.th.unreported, undefined, 'a report spends what it counted')
})

test('usage cost reaches the panel state from the stored prices (0006 rows 8-9)', async () => {
  const root = tmp()
  let route
  const bucket = (miss, hit, out) => ({ miss, hit, write: 0, out, calls: 1 })
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1,
    defaults: { prices: [{ provider: 'ds', model: 'pro', hit: 0.02, miss: 0.6, output: 2, peakFactor: 2 }] },
    projects: { dot: { id: 'dot', name: 'Dot', dirs: ['/r'], preset: '', threadDefaults: { provider: '', model: '' }, coordinatorSessionId: 'hub',
      coordinatorUsage: { 'ds/pro': { peak: bucket(1e6, 0, 0) } } } },
    threads: {
      a: { projectId: 'dot', dir: '/r', branch: 'a', worktree: '/w/a', task: 'a', createdAt: 2, usage: { 'ds/pro': { offPeak: bucket(1e6, 0, 1e6) } } },
      b: { projectId: 'dot', dir: '/r', branch: 'b', worktree: '/w/b', task: 'b', createdAt: 1, usage: { 'qw/max': { offPeak: bucket(10, 0, 0) } } },
    } }))
  const ctx = fakeCtx({
    commands: { register: () => () => {} },
    webServer: { register: (r) => { if (r.path === '/sensencajo/state') route = r; return () => {} } },
    agents: { get: () => undefined },
  })
  apply(ctx, { root })
  const body = await (await route.resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal(body.defaults.prices[0].hours, 'Mon-Fri 01:00-04:00, 06:00-10:00', 'a line stored without hours keeps the old global window (0006 row 5)')
  const [project] = body.projects
  const byId = Object.fromEntries(project.threads.map((t) => [t.sessionId, t.usage]))
  assert.ok(Math.abs(byId.a.cost - 2.6) < 1e-9, 'off-peak: 1M * 0.6 + 1M * 2')
  assert.deepEqual(byId.b.unpriced, ['qw/max'])
  assert.ok(Math.abs(project.coordinator.usage.cost - 1.2) < 1e-9, 'peak: 1M * 0.6 * 2')
  assert.deepEqual([project.usage.cost, project.usage.unpriced], [undefined, ['qw/max']], 'one unpriced model hides the project cost')
  ctx.dispose()
})

test('caps: pause at budget pauses without a live coordinator, threads per day refuse the coordinator and warn the owner (0026 P2)', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const routes = {}
  const created = []
  const tools = []
  const logs = {}
  const told = []
  const now = Date.now()
  const call = (seq, tokens) => ({ type: 'event', event: { type: 'assistant/message', seq, time: now, data: { message: { source: { provider: 'ds', model: 'pro' } }, usage: { inputTokens: tokens, outputTokens: 0 } } } })
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        created.push(options.sessionId)
        const agent = {
          id: options.sessionId, followup: () => {}, session: { header: {} },
          ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push(tool); return () => {} }, restrict: () => () => {} } },
        }
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: () => undefined,
      list: () => [],
    },
    sessionController: { events: async ({ address }) => ({ records: logs[address.sessionId] ?? [], hasMore: false, cursor: 0 }), resolveAgent: async () => ({ agent: { followup: (m) => told.push(m.content[0].text), steer(m) { this.followup(m) } } }) },
    workspaceRegistry: { archivedSessionIds: [], create: async () => ({ attachSession: async () => {} }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }) },
  })
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return [res.status, res.body]
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  const edit = (changes) => post('/sensencajo/project', { id: 'dot', changes })
  await run(`project add Dot ${repo}`)
  assert.equal((await post('/sensencajo/defaults', { changes: { prices: [{ provider: 'ds', model: 'pro', hit: 0, miss: 1000, output: 0, hours: '' }] } }))[0], 200)
  assert.equal((await edit({ budget: { daily: 2 } }))[0], 200)
  // The owner's thread, with no coordinator to report to: its $3 call folds into the project's day (0019 row 1).
  await post('/sensencajo/thread', { projectId: 'dot', task: 'one' })
  const thread = created.at(-1)
  const fold = async (records) => {
    logs[thread] = records
    await ctx.listeners['session/event']({ id: thread }, { type: 'turn/end', data: { turn: records.length } })
    await wait(20)
  }

  // Row 12: a boolean, off by default; off, a reached budget pauses nothing.
  assert.deepEqual(await edit({ pauseAtBudget: 'yes' }), [400, { error: 'pauseAtBudget must be true or false' }])
  await fold([call(1, 3000)])
  assert.deepEqual([(await state()).pauseAtBudget, (await state()).pausedAt], [false, undefined])
  // On, the next fold past the budget pauses the project, though it has no coordinator.
  assert.equal((await edit({ pauseAtBudget: true }))[0], 200)
  await fold([call(1, 3000), call(2, 0)])
  assert.deepEqual([(await state()).pauseAtBudget, (await state()).pauseReason], [true, 'daily budget'])
  // It stays paused until the owner resumes it, and a resume still over budget is paused again at the next fold.
  assert.match((await run('project resume dot')).text, /^project dot resumed/)
  assert.equal((await state()).pausedAt, undefined)
  await fold([call(1, 3000), call(2, 0), call(3, 0)])
  assert.equal((await state()).pauseReason, 'daily budget')
  assert.equal((await edit({ pauseAtBudget: false }))[0], 200)
  await run('project resume dot')
  await fold([call(1, 3000), call(2, 0), call(3, 0), call(4, 0)])
  assert.deepEqual([(await state()).pauseAtBudget, (await state()).pausedAt], [false, undefined], 'false turns it off')
  assert.equal((await edit({ budget: { daily: null } }))[0], 200)

  // Row 11: a whole number >= 1, null removes it; the coordinator is refused at it, the owner warned past it.
  for (const value of [0, 1.5, '2']) {
    assert.deepEqual(await edit({ maxThreadsPerDay: value }), [400, { error: 'maxThreadsPerDay must be a whole number >= 1, or null to remove it' }], JSON.stringify(value))
  }
  assert.equal((await edit({ maxThreadsPerDay: 1 }))[0], 200)
  assert.equal((await state()).maxThreadsPerDay, 1)
  await run('project coordinator dot')
  const spawn = tools.find((tool) => tool.name === 'sensencajo_spawn_thread')
  const before = created.length
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), title: 'two', task: 'two', criteria: CRITERIA }, {}),
    /^Error: project dot has started 1 threads today, its cap of 1; new threads wait until tomorrow or until the owner raises it$/)
  assert.equal(created.length, before)
  const [status, reply] = await post('/sensencajo/thread', { projectId: 'dot', task: 'two' })
  assert.deepEqual([status, reply.warning], [200, 'over the daily thread cap: 2 of 1'])
  assert.match((await run('thread dot three')).text, /; over the daily thread cap: 3 of 1$/)
  // At the cap is not past it: the owner's fourth thread under a cap of 4 gets no warning.
  assert.equal((await edit({ maxThreadsPerDay: 4 }))[0], 200)
  assert.equal((await post('/sensencajo/thread', { projectId: 'dot', task: 'four' }))[1].warning, undefined)
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), title: 'five', task: 'five', criteria: CRITERIA }, {}), /has started 4 threads today, its cap of 4;/)
  assert.equal((await edit({ maxThreadsPerDay: null }))[0], 200)
  assert.equal((await state()).maxThreadsPerDay, undefined, 'null removes it')
  await spawn.execute({ dir: realpathSync(repo), title: 'five', task: 'five', criteria: CRITERIA }, {})
  // With a coordinator, the budget message at the cap says the project is paused, not that running threads go on (p2#9).
  told.length = 0
  assert.equal((await edit({ budget: { daily: 2 }, pauseAtBudget: true }))[0], 200)
  await fold([call(1, 3000), call(2, 0), call(3, 0), call(4, 0), call(5, 0)])
  assert.equal((await state()).pauseReason, 'daily budget')
  assert.deepEqual(told.filter((text) => text.startsWith('Budget')), ['Budget: project Dot has reached its $2.00 daily budget ($3.00). The project is paused until the owner resumes it. Tell the owner.'])
  ctx.dispose()
})

test('coordinator context: DSH\'s meter shown while loaded, the stored figure deciding the amber (0027 P1)', async () => {
  const root = tmp()
  let route
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, defaults: {},
    projects: { dot: { id: 'dot', name: 'Dot', dirs: ['/r'], preset: '', threadDefaults: { provider: '', model: '' }, coordinatorSessionId: 'hub', coordinatorContext: 160000 } },
    threads: {} }))
  const hub = { id: 'hub', status: 'idle', session: { header: {} }, model: { current: () => undefined } }
  const ctx = fakeCtx({
    commands: { register: () => () => {} },
    webServer: { register: (r) => { if (r.path === '/sensencajo/state') route = r; return () => {} } },
    agents: { get: (id) => (id === 'hub' ? hub : undefined) },
    tokenMeter: { contextPressure: () => ({ pressureTokens: 40000, contextWindow: 1000000 }) },
  })
  apply(ctx, { root })
  const { coordinator } = (await (await route.resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  assert.deepEqual([coordinator.tokens, coordinator.context, coordinator.contextHigh], [{ used: 40000, window: 1000000 }, 160000, true])
  ctx.dispose()
})

test("coordinators' past spend by day: counted once from their logs up to each cursor (0028 p0#10)", async () => {
  const root = tmp()
  const now = Date.now()
  const daysAgo = (n) => now - n * 86400000
  const call = (seq, time, tokens) => ({ type: 'event', event: { type: 'assistant/message', seq, time, data: { message: { source: { provider: 'ds', model: 'pro' } }, usage: { inputTokens: tokens, outputTokens: 0 } } } })
  // The current coordinator folded up to seq 2, its predecessor up to 1; seq 3 is a call the cursor has not reached.
  const logs = {
    hub: [call(1, daysAgo(1), 10), call(2, now, 20), call(3, now, 40)],
    old: [call(0, daysAgo(20), 1000), call(1, daysAgo(3), 5)],
    lone: [call(1, now, 7000)],
  }
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, spendCounted: true,
    projects: { dot: { id: 'dot', name: 'Dot', dirs: ['/r'], coordinatorSessionId: 'hub', previousCoordinators: ['old'], spend: {},
      // Counted since 0028 P1 shipped: recounted, not added to.
      coordinatorSpend: { [localDay(now)]: { 'ds/pro': { offPeak: { miss: 20, hit: 0, write: 0, out: 0, calls: 1 } } } } } },
    threads: { lone: { projectId: 'dot', dir: '/r', branch: 'b', worktree: '/w', task: 't', createdAt: 1 } },
    usageCursors: { hub: { root: 'hub', seq: 2 }, old: { root: 'old', seq: 1 }, lone: { root: 'lone', seq: 1 } } }))
  const start = () => {
    const ctx = fakeCtx({
      agents: { get: () => undefined },
      sessionController: { events: async ({ address }) => ({ records: logs[address.sessionId] ?? [], hasMore: false, cursor: 0 }) },
    })
    apply(ctx, { root })
    return ctx
  }
  const misses = () => {
    const days = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot.coordinatorSpend
    return Object.fromEntries(Object.entries(days).map(([day, models]) => [day, models['ds/pro'].offPeak.miss]))
  }
  const first = start()
  await wait(50)
  first.dispose()
  await wait(50)
  // Both coordinators by day, the predecessor's too; the call past its window left out; a thread's never; seq 3 once, by foldNew.
  const expected = { [localDay(daysAgo(3))]: 5, [localDay(daysAgo(1))]: 10, [localDay(now)]: 60 }
  assert.deepEqual(misses(), expected)
  assert.equal(openStore(root).data.coordinatorSpendCounted, true)
  // A second start counts nothing again: a figure a recount would reset stays, and only a new call is added.
  const file = join(root, 'store.json')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  data.projects.dot.coordinatorSpend[localDay(daysAgo(1))]['ds/pro'].offPeak.miss = 999
  writeFileSync(file, JSON.stringify(data))
  logs.hub.push(call(4, now, 80))
  const second = start()
  await wait(50)
  second.dispose()
  await wait(50)
  assert.deepEqual(misses(), { ...expected, [localDay(daysAgo(1))]: 999, [localDay(now)]: 140 }, 'counted once')
})
