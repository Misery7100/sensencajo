import assert from 'node:assert/strict'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply } from '../index.js'
import { catalogRejects, datedLine, nextThreadName, openStore, parseCommand, projectForCwd, reportText } from '../store.js'

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'sensencajo-')))
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A minimal stand-in for the Cordis context apply() receives. */
function fakeCtx(services = {}) {
  const listeners = {}
  const handlers = {}
  const disposers = []
  const ctx = {
    logger: { warn: () => {}, info: () => {} },
    effect: (fn) => { disposers.push(fn()) },
    on: (name, fn) => {
      (handlers[name] ??= []).push(fn)
      listeners[name] ??= async (...args) => { for (const handler of handlers[name]) await handler(...args) }
    },
    get: (name) => services[name],
    inject: (names, fn) => { if (names.every((n) => services[n])) fn(ctx) },
    ...services,
    listeners,
    dispose: () => disposers.forEach((d) => typeof d === 'function' && d()),
  }
  return ctx
}

test('parseCommand covers every action and rejects junk', () => {
  assert.deepEqual(parseCommand('project add Dot Dash /a /b model=m provider=p'),
    { action: 'project-add', name: 'Dot', dirs: ['Dash', '/a', '/b'], options: { model: 'm', provider: 'p' } })
  assert.deepEqual(parseCommand('project list'), { action: 'project-list' })
  assert.deepEqual(parseCommand('project rm dot'), { action: 'project-rm', id: 'dot' })
  assert.deepEqual(parseCommand('thread dot dir=/a fix the bug'), { action: 'thread', projectId: 'dot', dir: '/a', task: 'fix the bug' })
  assert.equal(parseCommand('thread dot').action, 'usage')
  assert.equal(parseCommand('project add x /a bogus=1').error, 'unknown option bogus')
  assert.equal(parseCommand('').error, undefined)
  assert.deepEqual(parseCommand('project coordinator dot preset=plan model=m provider=p'),
    { action: 'project-coordinator', id: 'dot', options: { preset: 'plan', model: 'm', provider: 'p' } })
  assert.equal(parseCommand('project coordinator dot /a').action, 'usage')
  assert.equal(parseCommand('project coordinator dot memory=x').error, 'unknown option memory')
  assert.deepEqual(parseCommand('project edit dot model= name=Dot Two'), { action: 'usage', error: 'project edit takes only key=value options, not Two', usage: parseCommand('').usage })
  assert.deepEqual(parseCommand('project edit dot model= name=Dot2'), { action: 'project-edit', id: 'dot', options: { model: '', name: 'Dot2' } })
  assert.equal(parseCommand('project edit dot').error, 'project edit needs at least one key=value option')
  assert.equal(parseCommand('project edit dot dirs=/x').error, 'unknown option dirs')
  assert.deepEqual(parseCommand('memory set dot  # Rules\n\n- tabs  '), { action: 'memory-set', projectId: 'dot', text: '# Rules\n\n- tabs' })
  assert.deepEqual(parseCommand('memory append dot use pnpm'), { action: 'memory-append', projectId: 'dot', text: 'use pnpm' })
  assert.equal(parseCommand('memory append dot').action, 'usage')
  assert.equal(datedLine(' a\n  b ', new Date('2026-12-16T23:30:00Z')), '- 2026-12-16: a b')
})

test('reportText: structured attributes, task, and a summary cut at the bound', () => {
  const report = { sessionId: 's1', projectId: 'dot', turn: 3, reason: 'completed', dir: '/r', branch: 'sensencajo/dot-1', task: 'fix "it"' }
  const text = reportText(report, 'x'.repeat(30), 10)
  assert.match(text, /^<thread-report session="s1" project="dot" turn="3" reason="completed" dir="\/r" branch="sensencajo\/dot-1">\nTask: fix "it"\n\nx{10}\n\[summary cut at 10 characters\]\n<\/thread-report>$/)
  assert.match(reportText(report, '  ', 10), /\(the turn produced no assistant text\)/)
})

test('projectForCwd matches the dir itself and its descendants, longest dir first', () => {
  const projects = { a: { id: 'a', dirs: ['/r'] }, b: { id: 'b', dirs: ['/r/sub'] } }
  assert.equal(projectForCwd(projects, '/r')?.id, 'a')
  assert.equal(projectForCwd(projects, '/r/x')?.id, 'a')
  assert.equal(projectForCwd(projects, '/r/sub/.agents/worktrees/b-1')?.id, 'b')
  assert.equal(projectForCwd(projects, '/rx'), undefined)
  assert.equal(projectForCwd(projects, undefined), undefined)
})

test('nextThreadName counts past the highest recorded thread of the project', () => {
  const threads = {
    s1: { projectId: 'dot', branch: 'sensencajo/dot-1' },
    s2: { projectId: 'dot', branch: 'sensencajo/dot-7' },
    s3: { projectId: 'other', branch: 'sensencajo/other-9' },
  }
  assert.equal(nextThreadName(threads, 'dot'), 'dot-8')
  assert.equal(nextThreadName({}, 'dot'), 'dot-1')
})

test('catalogRejects names unknown providers and models', () => {
  const catalog = { groups: [{ id: 'p', models: [{ id: 'm' }] }] }
  assert.equal(catalogRejects(catalog, { provider: 'p', model: 'm' }), undefined)
  assert.match(catalogRejects(catalog, { provider: 'q', model: 'm' }), /unknown provider "q"/)
  assert.match(catalogRejects(catalog, { provider: 'p', model: 'x' }), /unknown model "x"/)
  assert.match(catalogRejects({ ...catalog, failures: [{ id: 'q', message: 'auth expired' }] }, { provider: 'q', model: 'm' }), /could not list its models: auth expired/)
})

test('openStore coalesces saves and writes format 1 atomically', async () => {
  const root = tmp()
  const store = openStore(root)
  store.data.projects.a = { id: 'a' }
  store.save()
  store.save()
  assert.throws(() => readFileSync(join(root, 'store.json')))
  await wait(300)
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects, { a: { id: 'a' } })
  assert.deepEqual(openStore(root).data.projects, { a: { id: 'a' } })
  writeFileSync(join(root, 'store.json'), '{"format":2}')
  assert.throws(() => openStore(root), /format 2/)
})

test('a session created inside a project dir receives its memory once', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const ctx = fakeCtx({ commands: { register: (def) => { command = def; return () => {} } } })
  apply(ctx, { root })
  const caller = { id: 'caller' }
  const add = await command.handler({ agent: caller, rawInput: `project add Dot ${repo}` })
  assert.equal(add.kind, 'success', add.text)
  mkdirSync(join(root, 'projects', 'dot', 'memory'), { recursive: true })
  writeFileSync(join(root, 'projects', 'dot', 'memory', 'MEMORY.md'), 'Use tabs.\n')

  const injected = []
  const agent = (cwd) => ({ id: 's', session: { header: { cwd } }, inject: (m) => injected.push(m) })
  await ctx.listeners['agent/created']({ agent: agent(join(repo, 'src')), source: 'startup' })
  await ctx.listeners['agent/created']({ agent: agent(join(repo, 'src')), source: 'resume' })
  await ctx.listeners['agent/created']({ agent: agent('/elsewhere'), source: 'startup' })
  assert.equal(injected.length, 1)
  assert.equal(injected[0].role, 'user')
  assert.match(injected[0].content[0].text, /<project-memory project="Dot">\nUse tabs\.\n<\/project-memory>/)

  assert.match((await command.handler({ agent: caller, rawInput: 'project list' })).text, /^dot /)
  assert.equal((await command.handler({ agent: caller, rawInput: `project add Dot ${repo}` })).kind, 'error')
  assert.equal((await command.handler({ agent: caller, rawInput: 'project rm dot' })).kind, 'success')
  ctx.dispose()
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects, {})
})

test('thread spawn: preset, inherited or validated model, worktree, recorded thread, task sent', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const created = []
  const followups = []
  let failWorktree = false
  let disposed = 0
  const mounted = []
  let selection = { provider: 'p', model: 'm1' }
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    agents: {
      create: async (options) => {
        created.push(options)
        await options.setup({ id: `ctx-${options.sessionId}` })
        return { agent: { id: options.sessionId, followup: (m) => followups.push(m) }, dispose: async () => { disposed++ } }
      },
    },
    agentPresets: {
      resolve: async (id) => {
        if (id === 'nope') throw new Error('unknown agent preset "nope"')
        return { id: id ?? 'configured-default' }
      },
      mount: async (agentCtx, id) => { mounted.push([agentCtx.id, id]) },
    },
    worktrees: {
      create: async (agent, { name }) => {
        if (failWorktree) throw new Error('WORKTREE_ALREADY_EXISTS')
        return { path: `${repo}/.agents/worktrees/${name}`, branch: name, baseCommit: 'a'.repeat(40), repositoryRoot: repo }
      },
    },
    agentDefaultModel: { currentSelection: () => selection },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm1' }, { id: 'm2', reasoning: { efforts: [{ id: 'high' }] } }] }] }) },
  }
  const ctx = fakeCtx(services)
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'caller' }, rawInput })
  assert.equal((await run(`project add Dot ${repo} preset=implement`)).kind, 'success')

  const first = await run('thread dot fix the bug')
  assert.equal(first.kind, 'success', first.text)
  assert.deepEqual(created[0].meta, { cwd: repo, parentSession: 'caller', agentPreset: 'implement' })
  assert.deepEqual(mounted, [[`ctx-${created[0].sessionId}`, 'implement']], 'the preset is mounted in the create setup')
  assert.equal(created[0].agentOptions.model, 'm1')
  selection = { provider: 'p', model: 'm2' }
  assert.equal(created[0].agentOptions.model, 'm2', 'an inherited model follows the live default')
  assert.equal(followups[0].content[0].text, 'fix the bug')
  assert.match(first.text, /on sensencajo\/dot-1 at .*\.agents\/worktrees\/sensencajo\/dot-1 \(base a{12}\)/)

  assert.match((await run('thread dot second')).text, /sensencajo\/dot-2/)

  failWorktree = true
  const failed = await run('thread dot third')
  assert.equal(failed.kind, 'error')
  assert.equal(disposed, 1)
  failWorktree = false

  assert.equal((await run(`project add Plain ${tmp()}`)).kind, 'success')
  assert.equal((await run('thread plain go')).kind, 'success')
  assert.equal(created.at(-1).meta.agentPreset, 'configured-default', 'an empty preset resolves to the configured default')
  const createsBefore = created.length
  assert.equal((await run(`project add Bad ${tmp()} preset=nope`)).kind, 'success')
  assert.match((await run('thread bad go')).text, /unknown agent preset "nope"/)
  assert.equal(created.length, createsBefore, 'an unknown preset rejects the spawn before any session is created')

  ctx.dispose()
  const saved = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  assert.deepEqual(Object.values(saved.threads).filter((t) => t.projectId === 'dot').map((t) => t.branch).sort(), ['sensencajo/dot-1', 'sensencajo/dot-2'])
  const thread = saved.threads[created[0].sessionId]
  assert.deepEqual(Object.keys(thread).sort(), ['baseCommit', 'branch', 'createdAt', 'dir', 'projectId', 'task', 'worktree'])
})

test('a model override is validated against the live catalog at spawn', async () => {
  const repo = tmp()
  const cases = [
    ['provider=p model=nope', /unknown model "nope"/],
    ['provider=q model=m1', /unknown provider "q"/],
    ['provider=p model=m2 effort=low', /unknown reasoning effort "low"/],
    ['model=m1', /without a provider/],
  ]
  for (const [options, expected] of cases) {
    let command
    let creates = 0
    const ctx = fakeCtx({
      commands: { register: (def) => { command = def; return () => {} } },
      agents: { create: async () => { creates++ } },
      worktrees: { create: async () => {} },
      modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm1' }, { id: 'm2', reasoning: { efforts: [{ id: 'high' }] } }] }] }) },
    })
    apply(ctx, { root: tmp() })
    await command.handler({ agent: { id: 'c' }, rawInput: `project add Dot ${repo} ${options}` })
    const result = await command.handler({ agent: { id: 'c' }, rawInput: 'thread dot go' })
    assert.equal(result.kind, 'error')
    assert.match(result.text, expected)
    assert.equal(creates, 0)
  }

  let command
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    agents: { create: async () => assert.fail('must not create') },
    worktrees: { create: async () => {} },
  })
  apply(ctx, { root: tmp() })
  await command.handler({ agent: { id: 'c' }, rawInput: `project add Dot ${repo} provider=p model=m1` })
  assert.match((await command.handler({ agent: { id: 'c' }, rawInput: 'thread dot go' })).text, /no model catalog/)
})

test('panel state route reports projects, threads, and live state/model/tokens', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  let route
  const live = {
    status: 'running',
    session: {},
    model: { current: () => ({ provider: 'p', model: 'm1' }) },
    followup: () => {},
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { route = r; return () => {} } },
    agents: {
      create: async (o) => ({ agent: { ...live, id: o.sessionId }, dispose: async () => {} }),
      get: (id) => (id === liveId ? live : undefined),
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'b'.repeat(40), repositoryRoot: repo }) },
    tokenMeter: { contextPressure: () => ({ pressureTokens: 1234, contextWindow: 128000 }) },
  })
  let liveId
  apply(ctx, { root, refreshMs: 2000 })
  await command.handler({ agent: { id: 'c' }, rawInput: `project add Dot ${repo}` })
  liveId = (await command.handler({ agent: { id: 'c' }, rawInput: 'thread dot one' })).text.split(' ')[1]
  await command.handler({ agent: { id: 'c' }, rawInput: 'thread dot two' })
  assert.equal(route.path, '/sensencajo/state')
  const body = await (await route.resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal(body.refreshMs, 2000)
  const [project] = body.projects
  assert.equal(project.id, 'dot')
  const byTask = Object.fromEntries(project.threads.map((t) => [t.task, t]))
  assert.deepEqual([byTask.one.state, byTask.one.model, byTask.one.tokens], ['working', 'p/m1', { used: 1234, window: 128000 }])
  assert.deepEqual([byTask.two.state, byTask.two.live, byTask.two.model, byTask.two.tokens], ['idle', false, undefined, undefined])
  ctx.dispose()
})

test('client module: one lazy factory registering the sidebar entry and the main page', () => {
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  assert.equal(mod.id, 'sensencajo')
  let panelState
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }),
    useState: (initial) => [panelState ?? initial, () => {}],
    useEffect: () => {},
  }
  const required = []
  const api = mod.factory((name) => { required.push(name); return React })
  assert.deepEqual(required, ['react'])
  const registered = {}
  api.apply({
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
  })
  assert.equal(registered['sidebar.panellist'].options.id, 'sensencajo')
  assert.equal(registered.main.options.key, 'sensencajo')

  const render = (node) => {
    if (node === null || node === undefined || node === false) return ''
    if (typeof node !== 'object') return String(node)
    if (Array.isArray(node)) return node.map(render).join(' ')
    if (typeof node.type === 'function') return render(node.type(node.props))
    return node.type === 'style' ? '' : node.children.map(render).join(' ')
  }
  const Page = registered.main.component
  const t = (key) => key
  panelState = { data: { projects: [] } }
  assert.match(render(Page({ t })), /empty/)
  panelState = { data: { projects: [{ id: 'dot', name: 'Dot', dirs: ['/r'], preset: '', model: undefined, threads: [
    { sessionId: 's1', branch: 'sensencajo/dot-1', task: 'fix it', state: 'working', live: true, model: 'p/m1', tokens: { used: 1234, window: 128000 } },
  ] }] } }
  const text = render(Page({ t }))
  for (const expected of ['Dot', 'fix it', 'working', 'p/m1', '1.2k / 128k tokens', 'sensencajo/dot-1', 'noCoordinator']) assert.ok(text.includes(expected), expected)
  panelState.data.projects[0].coordinator = { sessionId: 'c1', state: 'idle', live: false }
  const withHub = render(Page({ t }))
  assert.ok(withHub.includes('coordinator') && withHub.includes('c1') && !withHub.includes('noCoordinator'))
  panelState = { error: 'HTTP 503' }
  assert.match(render(Page({ t })), /loadFailed/)
})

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
  const denied = []
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId,
      status: 'idle',
      session: { id: sessionId },
      model: { current: () => undefined },
      followups: [],
      storedAtWake: [],
      followup(m) {
        this.followups.push(m)
        try { this.storedAtWake.push(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads) } catch {}
      },
      ctx: {
        effect: (fn) => fn(),
        tools: {
          register: (tool) => { registered.push([sessionId, tool]); return () => {} },
          restrict: (filter) => { denied.push([sessionId, filter.deny]); return () => {} },
        },
      },
    }
    live.set(sessionId, agent)
    return agent
  }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { route = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        created.push(options)
        const agent = newAgent(options.sessionId)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => live.get(id),
    },
    sessionController: { resolveAgent: async (id) => { resolved.push(id); return { agent: live.get(id) ?? newAgent(id) } } },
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

  // Create: in the first dir, on its own preset, not the project's thread preset; a concurrent or later call creates nothing.
  const [made, raced] = await Promise.all([run('project coordinator shop preset=plan'), run('project coordinator shop')])
  assert.equal(made.kind, 'success', made.text)
  assert.match(raced.text, /already has coordinator/)
  const coordinator = created.at(-1)
  assert.equal(created.filter((o) => o.meta.parentSession === 'user' && o.meta.cwd === api && o.meta.agentPreset === 'plan').length, 1)
  assert.deepEqual(coordinator.meta, { cwd: api, parentSession: 'user', agentPreset: 'plan' })
  assert.match((await run('project coordinator shop model=x')).text, /already has coordinator .*; model not applied$/)
  assert.equal(created.at(-1), coordinator)
  assert.deepEqual(registered.map(([id, tool]) => [id, tool.name]), [[coordinator.sessionId, 'sensencajo_spawn_thread'], [coordinator.sessionId, 'sensencajo_memory_append']], 'only the coordinator gets the tools')

  // The memory tool appends one dated line to the project's memory.
  const memoryTool = registered[1][1]
  assert.match(await memoryTool.execute({ text: 'API and web\ndeploy together' }), /appended to the memory of shop/)
  assert.match(readFileSync(join(root, 'projects', 'shop', 'memory', 'MEMORY.md'), 'utf8'), /^- \d{4}-\d{2}-\d{2}: API and web deploy together\n$/)
  await assert.rejects(memoryTool.execute({ text: ' ' }), /non-empty/)

  // The tool spawns a follow-up thread in another dir, parented to the coordinator; that thread gets no tool.
  const tool = registered[0][1]
  assert.deepEqual(tool.parameters.properties.dir.enum, [api, web])
  const spawned = await tool.execute({ dir: web, task: 'wire the UI' }, { agent: live.get(coordinator.sessionId) })
  assert.match(spawned, /started on sensencajo\/shop-2/)
  const follow = created.at(-1)
  assert.deepEqual(follow.meta, { cwd: web, parentSession: coordinator.sessionId, agentPreset: 'implement' })
  assert.equal(registered.length, 2)
  assert.deepEqual(denied, [[lone, ['session_send_message']], [follow.sessionId, ['session_send_message']]], 'threads, and only threads, lose session_send_message')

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
  assert.match(report.content[0].text, new RegExp(`^<thread-report session="${follow.sessionId}" project="shop" turn="1" reason="completed" dir="${web}" branch="sensencajo/shop-2">\nTask: wire the UI\n\nUI wired; tests pass\\.\n</thread-report>$`))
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
  ctx.dispose()
  const saved = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  assert.deepEqual(saved.projects.shop.coordinatorDefaults, { preset: 'plan', provider: '', model: '', reasoningEffort: '' })
  assert.equal(saved.threads[follow.sessionId].lastReportedTurn, 3)
  assert.equal(saved.threads[lone].lastReportedTurn, undefined, 'turns skipped without a coordinator are not marked reported')
})

test('project edit changes only named fields and refuses an unknown model; memory set/append feed the next session', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const created = []
  const injected = []
  let catalog = { groups: [{ id: 'p', models: [{ id: 'm1' }, { id: 'flash', reasoning: { efforts: [{ id: 'high' }] } }] }] }
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    agents: {
      create: async (o) => {
        created.push(o)
        const agent = { id: o.sessionId, session: { header: { cwd: o.meta.cwd } }, inject: (m) => injected.push([o.sessionId, m]), followup: () => {} }
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'd'.repeat(40), repositoryRoot: repo }) },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm1' }) },
    modelController: { catalog: async () => catalog },
    agentPresets: { resolve: async (id) => ({ id: id ?? 'default' }), mount: async () => {} },
  })
  apply(ctx, { root, memoryMaxChars: 60 })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo} preset=implement repos=o/r`)).kind, 'success')
  const stored = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot
  await run('thread dot warm up')
  ctx.dispose()

  // Edit: a refused model writes nothing; an accepted one reaches the next thread; unnamed fields stay.
  const refused = await run('project edit dot provider=p model=nope name=Renamed')
  assert.equal(refused.kind, 'error')
  assert.match(refused.text, /unknown model "nope"/)
  const edited = await run('project edit dot provider=p model=flash name=Dot Prime')
  assert.equal(edited.kind, 'error', 'Prime is not key=value')
  const ok = await run('project edit dot provider=p model=flash name=DotPrime memory=notes.md')
  assert.equal(ok.kind, 'success', ok.text)
  assert.match(ok.text, /no file was moved/)
  ctx.dispose()
  const project = stored()
  assert.equal(project.id, 'dot')
  assert.equal(project.name, 'DotPrime')
  assert.deepEqual(project.threadDefaults, { provider: 'p', model: 'flash', reasoningEffort: '' })
  assert.deepEqual([project.preset, project.repos, project.dirs], ['implement', ['o/r'], [repo]])
  await run('thread dot go fast')
  assert.equal(created.at(-1).agentOptions.model, 'flash')
  assert.match((await run('project edit dot effort=bogus')).text, /unknown reasoning effort "bogus"/)
  assert.match((await run('project edit dot provider=nope')).text, /unknown provider "nope"/)
  // Two edits of the model at once: the later one is refused rather than storing a pair nobody checked.
  const [first, second] = await Promise.all([run('project edit dot effort=high'), run('project edit dot model=m1')])
  assert.equal(first.kind, 'success', first.text)
  assert.match(second.text, /changed while this edit was checked/)
  // A rename alone does not re-check the model, even once the catalog drops it.
  catalog = { groups: [{ id: 'p', models: [{ id: 'm1' }] }] }
  assert.equal((await run('project edit dot name=Dotty')).kind, 'success')
  assert.match((await run('project edit dot model= effort=high')).text, /apply only with a model/)
  assert.equal((await run('project edit dot model=')).kind, 'success', 'an empty model returns to the default')
  ctx.dispose()
  assert.deepEqual(stored().threadDefaults, { provider: '', model: '', reasoningEffort: '' })
  await run('project edit dot name=DotPrime')
  await run('thread dot go default')
  assert.equal(created.at(-1).agentOptions.model, 'm1')

  // Memory: set replaces and cuts with the injection marker; append adds a dated line and warns past the bound.
  const file = join(root, 'projects', 'dot', 'notes.md')
  assert.match((await run('memory set dot # Rules\nUse tabs.')).text, /replaced at .*notes\.md$/)
  assert.equal(readFileSync(file, 'utf8'), '# Rules\nUse tabs.\n')
  const appended = await run('memory append dot prefer pnpm')
  assert.doesNotMatch(appended.text, /past memoryMaxChars/)
  assert.match(readFileSync(file, 'utf8'), /^# Rules\nUse tabs\.\n- \d{4}-\d{2}-\d{2}: prefer pnpm\n$/)
  assert.match((await run('memory append dot the build runs in CI only')).text, /past memoryMaxChars \(60\)/)
  assert.match((await run(`memory set dot ${'x'.repeat(70)}`)).text, /cut at 60 characters$/)
  assert.equal(readFileSync(file, 'utf8'), `${'x'.repeat(60)}\n\n[memory cut at 60 characters]\n`)
  await run('memory set dot Use tabs, not spaces.')
  const next = (await run('thread dot follow the rules')).text.split(' ')[1]
  const [, message] = injected.findLast(([id]) => id === next)
  assert.match(message.content[0].text, /<project-memory project="DotPrime">\nUse tabs, not spaces\.\n<\/project-memory>/, 'the next thread receives the new memory')
  assert.equal((await run('memory set nope text')).kind, 'error')

  // A memory file that is a link stays a link; its target gets the text and keeps its mode.
  const target = join(tmp(), 'MEMORY.md')
  writeFileSync(target, 'old\n')
  chmodSync(target, 0o640)
  const link = join(tmp(), 'linked.md')
  symlinkSync(target, link)
  await run(`project edit dot memory=${link}`)
  await run('memory set dot linked text')
  assert.ok(lstatSync(link).isSymbolicLink())
  assert.equal(readFileSync(target, 'utf8'), 'linked text\n')
  assert.equal(statSync(target).mode & 0o777, 0o640)
})
