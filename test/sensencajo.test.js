import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import { apply } from '../index.js'
import { reportStatus, catalogRejects, datedLine, isPeak, usageCost, localDay, periodDays, nextThreadName, openStore, parseCommand, parsePeakHours, projectForCwd, reportText } from '../store.js'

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
  const thread = (fields) => ({ action: 'thread', projectId: 'dot', dir: undefined, preset: undefined, provider: undefined, model: undefined, effort: undefined, escalates: undefined, ...fields })
  assert.deepEqual(parseCommand('thread dot dir=/a fix the bug'), thread({ dir: '/a', task: 'fix the bug' }))
  assert.deepEqual(parseCommand('thread dot model=strong preset=review-loop provider=p dir=/a review x=1'),
    thread({ dir: '/a', preset: 'review-loop', provider: 'p', model: 'strong', task: 'review x=1' }), 'leading options in any order; the rest is the task')
  assert.deepEqual(parseCommand('thread dot effort=max fix'), thread({ effort: 'max', task: 'fix' }), 'effort alone (0020 row 2)')
  assert.deepEqual(parseCommand('thread dot effort= fix').effort, undefined, 'an empty effort is unset')
  assert.deepEqual(parseCommand('thread dot escalates=sensencajo/dot-1 retry'), thread({ escalates: 'sensencajo/dot-1', task: 'retry' }), 'escalates (0020 row 6)')
  assert.equal(parseCommand('thread dot provider=p fix').error, 'thread takes provider= and model= together; model= is missing')
  assert.equal(parseCommand('thread dot model=m fix').error, 'thread takes provider= and model= together; provider= is missing')
  assert.equal(parseCommand('thread dot preset=plan').error, 'thread needs a task')
  assert.equal(parseCommand('thread dot provider=p').error, 'thread takes provider= and model= together; model= is missing', 'the lone half is named before the missing task')
  assert.equal(parseCommand('thread dot dir= fix').dir, undefined, 'an empty dir is unset')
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
  assert.deepEqual(parseCommand('thread resolve session-1'), { action: 'thread-resolve', sessionId: 'session-1' })
  assert.deepEqual(parseCommand('thread archive session-1'), { action: 'thread-archive', sessionId: 'session-1', stop: false })
  assert.deepEqual(parseCommand('thread archive session-1 stop'), { action: 'thread-archive', sessionId: 'session-1', stop: true })
  assert.equal(parseCommand('thread archive session-1 now').error, 'thread archive takes one session id and an optional stop')
  assert.equal(parseCommand('thread resolve').error, 'thread resolve takes one session id')
  assert.equal(parseCommand('thread resolve fix the bug').action, 'usage', 'resolve is a verb, not a project id')
})

test('reportText: structured attributes, task, and a summary cut at the bound', () => {
  const report = { sessionId: 's1', projectId: 'dot', turn: 3, reason: 'completed', dir: '/r', branch: 'sensencajo/dot-1', task: 'fix "it"' }
  const text = reportText(report, 'x'.repeat(30), 10)
  assert.match(text, /^<thread-report session="s1" project="dot" turn="3" reason="completed" status="unknown" dir="\/r" branch="sensencajo\/dot-1">\nTask: fix "it"\n\nx{10}\n\[summary cut at 10 characters\]\n<\/thread-report>$/)
  assert.match(reportText(report, '  ', 10), /\(the turn produced no assistant text\)/)
  // 0015 rows 4-5: the status comes from the block, and a long summary keeps its block whole.
  const block = '**Status:** done\nChanged: abc123\nDeviations: none\nQuestions: none\nVerified: npm test, 12 passed'
  const long = reportText(report, `${'y'.repeat(200)}\n${block}`, 120)
  assert.match(long, /status="done"/)
  assert.ok(long.endsWith(`\n${block}\n</thread-report>`), long)
  assert.match(long, /\n\[summary cut at \d+ characters\]\n\*\*Status/)
  // A block that alone fills the bound is cut like any summary.
  assert.match(reportText(report, `Status: done\n${'z'.repeat(300)}`, 50), /status="done"[^]*\nStatus: done\nz{37}\n\[summary cut at 50 characters\]\n<\/thread-report>$/)
  // 0006 row 10: the usage line closes the report, cache writes count as uncached, a cost only when every model is priced.
  const usage = { 'ds/pro': { offPeak: { miss: 90, hit: 900, write: 10, out: 10, calls: 1 } } }
  const price = { provider: 'ds', model: 'pro', hit: 0, miss: 10, output: 50, hours: '', peakFactor: 1 }
  assert.ok(reportText({ ...report, usage, prices: [price] }, 'ok', 10).endsWith('\nok\nUsage since the last report: 100 uncached, 900 cached, 10 out, $0.0015\n</thread-report>'))
  assert.ok(reportText({ ...report, usage, prices: [] }, 'ok', 10).endsWith('\nok\nUsage since the last report: 100 uncached, 900 cached, 10 out\n</thread-report>'))
  assert.ok(!reportText({ ...report, usage: {} }, 'ok', 10).includes('Usage'), 'nothing counted, no line')
})

test('reportStatus reads the last Status line, tolerating Markdown, else unknown', () => {
  const cases = [
    ['Status: done', 'done'], ['**Status:** working', 'working'], ['- Status: blocked', 'blocked'], ['  status: QUESTION', 'question'],
    ['> Status: `done`', 'done'], ['Status: done\nmore\nStatus: blocked', 'blocked'], ['Status: finished', 'unknown'],
    ['My Status: done', 'unknown'], ['', 'unknown'], [undefined, 'unknown'],
  ]
  for (const [text, status] of cases) assert.equal(reportStatus(text), status, JSON.stringify(text))
})

test('projectForCwd matches the dir itself and its descendants, longest dir first', () => {
  const projects = { a: { id: 'a', dirs: ['/r'] }, b: { id: 'b', dirs: ['/r/sub'] } }
  assert.equal(projectForCwd(projects, '/r')?.id, 'a')
  assert.equal(projectForCwd(projects, '/r/x')?.id, 'a')
  assert.equal(projectForCwd(projects, '/r/sub/.agents/worktrees/b-1')?.id, 'b')
  assert.equal(projectForCwd(projects, '/rx'), undefined)
  assert.equal(projectForCwd(projects, undefined), undefined)
  // 0013 row 6: with homeOf, a project's home and folders under it match too.
  const homeOf = (p) => `/h/${p.id}`
  assert.equal(projectForCwd(projects, '/h/a', homeOf)?.id, 'a')
  assert.equal(projectForCwd(projects, '/h/b/memory', homeOf)?.id, 'b')
  assert.equal(projectForCwd(projects, '/h/a', undefined), undefined, 'without homeOf, homes do not match')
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
  let failMove = false
  let disposed = 0
  const mounted = []
  const order = []
  let selection = { provider: 'p', model: 'm1' }
  const services = {
    // 0013 row 5: a thread born in the home is moved into its repository before its worktree is made.
    workingDirectory: {
      get: () => undefined,
      set: async (agent, path) => {
        order.push(['set', agent.id, path])
        if (failMove) throw new Error('working-directory: directory does not exist')
        return path
      },
    },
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
        order.push(['worktree', agent.id])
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
  const home = realpathSync(join(root, 'projects', 'dot'))
  assert.deepEqual(created[0].meta, { cwd: home, parentSession: 'caller', agentPreset: 'implement' }, 'born in the project home')
  assert.deepEqual(order, [['set', created[0].sessionId, repo], ['worktree', created[0].sessionId]], 'moved into its repository, then given its worktree')
  assert.deepEqual(mounted, [[`ctx-${created[0].sessionId}`, 'implement']], 'the preset is mounted in the create setup')
  assert.equal(created[0].agentOptions.model, 'm1')
  selection = { provider: 'p', model: 'm2' }
  assert.equal(created[0].agentOptions.model, 'm2', 'an inherited model follows the live default')
  assert.equal(followups[0].content[0].text, 'fix the bug')
  assert.match(first.text, /on sensencajo\/dot-1 at .*\.agents\/worktrees\/sensencajo\/dot-1 \(base a{12}\) on p\/m1 · default$/)

  // A catalog that fails does not refuse the spawn, and with no default model there is no selection to name (0020 rows 12, 13).
  const { modelController, agentDefaultModel } = services
  services.modelController = { catalog: async () => { throw new Error('down') } }
  delete services.agentDefaultModel
  assert.match((await run('thread dot second')).text, /sensencajo\/dot-2 at .* \(base a{12}\)$/)
  Object.assign(services, { modelController, agentDefaultModel })

  failWorktree = true
  const failed = await run('thread dot third')
  assert.equal(failed.kind, 'error')
  assert.equal(disposed, 1)
  failWorktree = false
  // A move that fails is a failed spawn: no record, the session disposed.
  failMove = true
  assert.match((await run('thread dot moved')).text, /directory does not exist/)
  assert.equal(disposed, 2)
  failMove = false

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
  assert.deepEqual(Object.keys(thread).sort(), ['baseCommit', 'branch', 'createdAt', 'dir', 'projectId', 'selection', 'task', 'worktree'])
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
  let liveModel = { provider: 'p', model: 'm1', reasoningEffort: 'high' }
  const live = {
    status: 'running',
    session: {},
    model: { current: () => liveModel },
    followup: () => {},
  }
  const ctx = fakeCtx({
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'd1' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'd1', reasoning: { efforts: [{ id: 'max' }] } }, { id: 'd2', reasoning: { efforts: [{ id: 'deep' }], defaultEffort: 'deep' } }] }] }) },
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { if (r.path === '/sensencajo/state') route = r; return () => {} } },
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
  await command.handler({ agent: { id: 'c' }, rawInput: 'thread dot effort=max three' })
  assert.equal(route.path, '/sensencajo/state')
  const body = await (await route.resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal(body.refreshMs, 2000)
  const [project] = body.projects
  assert.equal(project.id, 'dot')
  const byTask = Object.fromEntries(project.threads.map((t) => [t.task, t]))
  assert.deepEqual([byTask.one.state, byTask.one.model, byTask.one.tokens], ['working', 'p/m1 · high', { used: 1234, window: 128000 }])
  // Not loaded: the model it started on (0020 row 3).
  assert.deepEqual([byTask.two.state, byTask.two.live, byTask.two.model, byTask.two.tokens], ['idle', false, 'p/d1', undefined])
  assert.equal(byTask.three.model, 'p/d1 · max')
  // Live on its model's default effort, which DSH reports empty: the stored selection names it (0020 row 13).
  liveId = (await command.handler({ agent: { id: 'c' }, rawInput: 'thread dot provider=p model=d2 four' })).text.split(' ')[1]
  liveModel = { provider: 'p', model: 'd2', reasoningEffort: '' }
  const again = await (await route.resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal(again.projects[0].threads.find((x) => x.task === 'four').model, 'p/d2 · deep')
  ctx.dispose()
})

test('client module: one lazy factory registering the sidebar entry and the main page', () => {
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  assert.equal(mod.id, 'sensencajo')
  let panelState
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat() }, children: children.flat() }),
    // Only usePanelState starts from { loading: true }; every other hook keeps its initial value.
    useState: (initial) => [initial?.loading ? (panelState ?? initial) : initial, () => {}],
    useEffect: () => {},
    useRef: () => ({ current: null }),
    // A context holds the last Provider value: the tree has one Provider, expanded depth first.
    createContext: (value) => {
      const context = { value }
      context.Provider = function Provider({ value: next, children }) { context.value = next; return children }
      return context
    },
    useContext: (context) => context.value,
    Fragment: function Fragment({ children }) { return children },
  }
  const required = []
  const api = mod.factory((name) => { required.push(name); return React })
  assert.deepEqual(required, ['react'])
  const registered = {}
  let dictionary
  api.apply({
    effect: (fn) => fn(),
    locale: { register: (_ns, d) => { dictionary = d; return () => {} }, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
  })
  assert.equal(registered['sidebar.panellist'].options.id, 'sensencajo')
  assert.equal(registered['sidebar.panellist'].options.label(), 'title')
  assert.equal(dictionary.en.title, 'Sensencajo', 'the sidebar label reads Sensencajo')
  assert.equal(registered.main.options.key, 'sensencajo')
  const section = registered['settings.section'].options
  assert.deepEqual([section.id, section.label(), section.order > 25], ['sensencajo', 'title', true], 'a DSH Settings page after the built-in ones')
  assert.equal(registered['settings.section.icon'].options.id, 'sensencajo')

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
  for (const expected of ['Dot', 'threadSummary', 'noCoordinator']) assert.ok(text.includes(expected), expected)
  assert.ok(!text.includes('fix it'), 'threads start collapsed')
  panelState.data.projects[0].coordinator = { sessionId: 'c1', state: 'idle', live: false }
  const withHub = render(Page({ t }))
  assert.ok(withHub.includes('coordinator') && !withHub.includes('noCoordinator'))
  assert.ok(!withHub.includes('c1'), 'a session id is copied, not printed')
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
    webServer: { register: (r) => { if (r.path === '/sensencajo/state') route = r; return () => {} } },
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
  assert.deepEqual(registered.map(([id, tool]) => [id, tool.name]), [[coordinator.sessionId, 'sensencajo_spawn_thread'], [coordinator.sessionId, 'sensencajo_memory_append'], [coordinator.sessionId, 'sensencajo_message_thread'], [coordinator.sessionId, 'sensencajo_close_thread']], 'only the coordinator gets the tools')
  // Each agent gets its protocol as a section on its own scope: the lone thread first, then the coordinator.
  assert.deepEqual(sections.map(([id, x]) => [id, x.name, x.order]), [[lone, 'sensencajo-thread', 9500], [coordinator.sessionId, 'sensencajo-coordinator', 9500]])
  assert.match(sections[0][1].text(), /^You are a thread of the sensencajo project Shop: a session on branch sensencajo\/shop-1 /)
  assert.match(sections[0][1].text(), /\nStatus: done \| blocked \| question \| working\nChanged: [^\n]*\nDeviations: [^\n]*\nQuestions: [^\n]*\nVerified: /)
  assert.match(sections[1][1].text(), /^You coordinate the sensencajo project Shop for the owner\./)
  for (const rule of [/spawn one, never fork/, /specs\/<slug>\.md/, /sensencajo_message_thread, at most two rounds/, /Push, merge, release/, /never more than 5 open at once; resolved and archived threads do not count/,
    /Close what you are done with, using sensencajo_close_thread\. Resolve a thread once you accept its work/, /only the owner can unarchive it/,
    // 0019 row 9: right after the close rule.
    /only the owner can unarchive it\.\n- A budget message: start no new thread, let running ones finish and report, and tell the owner\. A runaway message: ask the thread where it stands with sensencajo_message_thread; if it does not answer, ask the owner to stop it\.\n/,
    // 0020 row 11: in place of the failed-twice rule.
    /ask the owner to stop it\.\n- A thread still failing after two rework rounds is escalated: sensencajo_spawn_thread with escalates set to its branch and the same goal, naming no model, so it runs on the next rung of the owner's ladder\. When the spawn says no rung is left or the ladder is empty, ask the owner\.\n- A done report counts only/]) {
    assert.match(sections[1][1].text(), rule)
  }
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
  assert.match(await memoryTool.execute({ text: 'API and web\ndeploy together' }), /appended to the memory of shop/)
  assert.match(readFileSync(join(root, 'projects', 'shop', 'memory', 'MEMORY.md'), 'utf8'), /^- \d{4}-\d{2}-\d{2}: API and web deploy together\n$/)
  await assert.rejects(memoryTool.execute({ text: ' ' }), /non-empty/)

  // The tool spawns a follow-up thread in another dir, parented to the coordinator; that thread gets no tool.
  const tool = registered[0][1]
  assert.deepEqual(tool.parameters.properties.dir.enum, [api, web])
  const spawned = await tool.execute({ dir: web, task: 'wire the UI' }, { agent: live.get(coordinator.sessionId) })
  assert.match(spawned, /started on sensencajo\/shop-2/)
  const follow = created.at(-1)
  assert.deepEqual(follow.meta, { cwd: shopHome, parentSession: coordinator.sessionId, agentPreset: 'implement' })
  assert.equal(registered.length, 4)
  assert.deepEqual(denied, [[lone, ['session_send_message']], [follow.sessionId, ['session_send_message']]], 'threads, and only threads, lose session_send_message')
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
  assert.match(report.content[0].text, new RegExp(`^<thread-report session="${follow.sessionId}" project="shop" turn="1" reason="completed" status="unknown" dir="${web}" branch="sensencajo/shop-2">\nTask: wire the UI\n\nUI wired; tests pass\\.\n</thread-report>$`))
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

/** React hooks per component position, enough to click through the modals; effects run once, cleanups on unmount. */
function hookRuntime() {
  const states = new Map()
  const cleanups = new Map()
  let current
  let visited
  const slot = (init) => {
    const k = current.i++
    if (!(k in current.slots)) current.slots[k] = init()
    return k
  }
  const React = {
    // As React does, a component receives its children as props.children.
    createElement: (type, props, ...children) => ({ type, props: { ...props, children }, children: children.flat() }),
    useState: (initial) => {
      const { slots } = current
      const k = slot(() => (typeof initial === 'function' ? initial() : initial))
      return [slots[k], (v) => { slots[k] = typeof v === 'function' ? v(slots[k]) : v }]
    },
    useEffect: (fn) => {
      const id = current.id
      const k = slot(() => ({ pending: true }))
      if (current.slots[k].pending) {
        current.slots[k].pending = false
        const cleanup = fn()
        if (typeof cleanup === 'function') cleanups.set(`${id}#${k}`, cleanup)
      }
    },
    useRef: () => current.slots[slot(() => ({ current: null }))],
    // A context holds the last Provider value: the tree has one Provider, expanded depth first.
    createContext: (value) => {
      const context = { value }
      context.Provider = function Provider({ value: next, children }) { context.value = next; return children }
      return context
    },
    useContext: (context) => context.value,
    Fragment: function Fragment({ children }) { return children },
  }
  /** The host tree with every function component expanded, each keeping its hooks under its position. */
  const expand = (node, path) => {
    if (node === null || node === undefined || node === false || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map((child, i) => expand(child, `${path}[${child?.props?.key ?? i}]`))
    if (typeof node.type === 'function') {
      const id = `${path}/${node.type.name}`
      visited.add(id)
      if (!states.has(id)) states.set(id, [])
      const outer = current
      current = { id, slots: states.get(id), i: 0 }
      const out = node.type(node.props)
      current = outer
      return expand(out, id)
    }
    return { ...node, children: node.children.map((child, i) => expand(child, `${path}/${node.type}[${child?.props?.key ?? i}]`)) }
  }
  const unmount = (keep) => {
    for (const id of [...states.keys()].filter((id) => !keep.has(id))) {
      states.delete(id)
      for (const [key, cleanup] of cleanups) if (key.startsWith(`${id}#`)) { cleanups.delete(key); cleanup() }
    }
  }
  return {
    React,
    render: (Page, props) => {
      visited = new Set()
      const tree = expand(React.createElement(Page, props), '')
      unmount(visited)
      return tree
    },
    unmount: () => unmount(new Set()),
  }
}

const nodes = (tree) => (tree === null || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...tree.children.flatMap(nodes)])
const textOf = (tree) => (tree === null || tree === undefined || tree === false ? '' : typeof tree !== 'object' ? String(tree)
  : Array.isArray(tree) ? tree.map(textOf).join(' ') : tree.type === 'style' ? '' : tree.children.map(textOf).join(' '))
const settle = () => new Promise((resolve) => setImmediate(resolve))
/** A click on a dropdown pill: the menu opens under the pill's rect. */
const pillClick = { currentTarget: { getBoundingClientRect: () => ({ bottom: 40, right: 300 }) } }
const pills = (tree) => nodes(tree).filter((n) => n.props['aria-haspopup'] === 'menu')
const menuItems = (tree) => nodes(tree).filter((n) => n.props.role === 'menuitemradio')

test('settings modal: gear opens it prefilled, dropdowns from the catalog, text fallback, saves only what changed', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  mod.factory(() => runtime.React).apply({
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
  })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/r', '/s'], preset: 'implement', memory: 'MEMORY.md', model: 'p/m1', home: '/h/dot',
    threadModel: { provider: 'p', model: 'm1' }, coordinatorModel: { provider: '', model: '' }, threads: [], checks: { '/r': 'npm test', '/s': 'make' },
    budget: { daily: 5, weekly: 3 }, spend: { today: { cost: 4.5, unpriced: ['q/x'] }, week: { cost: 4.5, unpriced: ['q/x'] } },
  }
  const posted = []
  let warning = 'the running coordinator keeps its model: gone'
  const saved = globalThis.fetch
  const savedDocument = globalThis.document
  globalThis.document = { activeElement: null }
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, projects: [project] })
    if (url === '/sensencajo/models') return reply(200, [{ provider: 'p', model: 'm1' }, { provider: 'p', model: 'flash', efforts: ['high', 'max'] }])
    if (url === '/sensencajo/presets') return reply(503, { error: 'no preset registry is available' })
    if (url === '/sensencajo/project') {
      posted.push(JSON.parse(init.body))
      const body = { ok: true, text: 'updated', ...(warning === undefined ? {} : { warning }) }
      warning = undefined
      return reply(200, body)
    }
    return reply(404, {})
  }
  try {
    const t = (key) => key
    const Page = registered.main.component
    runtime.render(Page, { t })
    await settle()
    let tree = runtime.render(Page, { t })
    const gear = nodes(tree).find((n) => n.props['aria-label'] === 'settingsOf')
    assert.ok(gear, 'each project card has a gear')
    gear.props.onClick()
    runtime.render(Page, { t })
    await settle()
    tree = runtime.render(Page, { t })
    const dialog = nodes(tree).find((n) => n.props.role === 'dialog')
    assert.equal(dialog.props['aria-modal'], 'true')
    const text = textOf(dialog)
    for (const expected of ['models', 'projectGroup', 'threadModel', 'coordinatorModel', 'presetLabel', 'coordinatorPresetLabel', 'projectFolder', 'projectFolderHint', '/h/dot', 'memoryPath', 'memoryHint', 'dirsLabel', '/r', '/s', 'remove', 'addDir', 'checksLabel', 'checksHint']) {
      assert.ok(text.includes(expected), expected)
    }
    assert.ok(text.includes('presetsUnavailable'), 'an unavailable preset list falls back to a text field')
    const memoryRow = nodes(dialog).find((n) => n.props.className === 'sensencajo-srow' && textOf(n).includes('memoryPath'))
    assert.deepEqual([textOf(memoryRow).includes('memoryHint'), nodes(memoryRow).some((n) => n.type === 'input' && n.props.value === 'MEMORY.md')], [true, true],
      'a settings row holds its label, its hint and its control')
    assert.deepEqual(pills(dialog).map((n) => n.props['aria-label']), ['threadModel: p / m1', 'effortOf: effortDefault', 'coordinatorModel: inheritModel', 'effortOf: effortDefault'],
      'two model dropdowns, prefilled, each with its effort; an unset coordinator model shows inherit')
    assert.deepEqual(pills(dialog).map((n) => n.props.disabled), [false, false, false, true], 'an inherited model\'s effort is not chosen here (0020 row 15)')
    assert.equal(menuItems(tree).length, 0, 'menus start closed')

    // Open the coordinator dropdown: inherit first, then the catalog, the current choice checked; picking closes it.
    pills(dialog)[2].props.onClick(pillClick)
    tree = runtime.render(Page, { t })
    assert.deepEqual(menuItems(tree).map((n) => [textOf(n).trim(), n.props['aria-checked']]), [['inheritModel', 'true'], ['p / m1', 'false'], ['p / flash', 'false']])

    // Keys in the menu: arrows wrap, Home and End jump, Escape closes back to the pill and stops there, so the dialog stays.
    const focused = []
    const fakeItems = [0, 1, 2].map((i) => ({
      focus: () => { focused.push(i); globalThis.document.activeElement = fakeItems[i] },
      click: () => focused.push(`click ${i}`),
    }))
    const menu = nodes(tree).find((n) => n.props.role === 'menu')
    menu.props.ref.current = { querySelectorAll: () => fakeItems }
    pills(tree)[2].props.ref.current = { focus: () => focused.push('pill') }
    const key = (name, shiftKey = false) => {
      const event = { key: name, shiftKey, stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true } }
      menu.props.onKeyDown(event)
      return event
    }
    globalThis.document.activeElement = fakeItems[0]
    for (const name of ['ArrowUp', 'ArrowDown', 'End', 'Home', 'ArrowDown']) key(name)
    key('Tab')
    assert.deepEqual(focused, [2, 0, 2, 0, 1, 'click 1'], 'Tab picks the focused row')
    assert.equal(key('Escape', true).stopped, false, 'Shift+Escape is not the menu\'s')
    assert.equal(key('Escape').stopped, true)
    assert.equal(focused.at(-1), 'pill')
    tree = runtime.render(Page, { t })
    assert.equal(menuItems(tree).length, 0, 'Escape closes the menu')
    assert.ok(nodes(tree).find((n) => n.props.role === 'dialog'), 'and only the menu')
    pills(tree)[2].props.onClick(pillClick)
    tree = runtime.render(Page, { t })
    nodes(tree).find((n) => n.props.role === 'menu').props.ref.current = { querySelectorAll: () => fakeItems }
    assert.equal(key('Tab', true).stopped, true)
    tree = runtime.render(Page, { t })
    assert.equal(menuItems(tree).length, 0, 'Shift+Tab closes the menu back to the pill')

    pills(tree)[2].props.onClick(pillClick)
    tree = runtime.render(Page, { t })
    menuItems(tree)[2].props.onClick()
    tree = runtime.render(Page, { t })
    assert.equal(menuItems(tree).length, 0, 'picking closes the menu')
    assert.equal(pills(tree)[2].props['aria-label'], 'coordinatorModel: p / flash')
    // Its effort (0020 row 15): Default, then the model's efforts; picked here, it goes with the model.
    assert.equal(pills(tree)[3].props.disabled, false)
    pills(tree)[3].props.onClick(pillClick)
    tree = runtime.render(Page, { t })
    assert.deepEqual(menuItems(tree).map((n) => textOf(n).trim()), ['effortDefault', 'high', 'max'])
    menuItems(tree)[2].props.onClick()
    tree = runtime.render(Page, { t })

    // Set the coordinator preset (a text field while the preset list is unavailable) and drop a dir, then save:
    // only those changes go out, each model with its effort.
    nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'coordinatorPresetLabel').props.onChange({ target: { value: ' review ' } })
    tree = runtime.render(Page, { t })
    // Budget (0019 rows 3-4): the card's line, amber from 80% and red at the cap, naming what it does not count; the
    // dialog's fields prefilled, a changed one sent as a number and a cleared one as null.
    const spendParts = nodes(tree).filter((n) => n.props.className === 'sensencajo-spend')
    assert.deepEqual(spendParts.map((n) => [textOf(n), n.props['data-level']]), [['spendToday', 'soft'], ['spendWeek', 'cap']])
    assert.ok(nodes(tree).some((n) => n.props.title === 'spendUnpriced'))
    const budgetInput = (label) => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === label)
    assert.deepEqual([budgetInput('budgetDaily').props.value, budgetInput('budgetWeekly').props.value], ['5', '3'])
    budgetInput('budgetDaily').props.onChange({ target: { value: ' 7.5 ' } })
    tree = runtime.render(Page, { t })
    budgetInput('budgetWeekly').props.onChange({ target: { value: '' } })
    tree = runtime.render(Page, { t })
    assert.equal(budgetInput('budgetDaily').props.type, undefined, 'a text field: the browser never blanks a typo')
    // Checks: one prefilled input per folder; an edit to /r is dropped with the folder, a padded edit to /s is trimmed.
    const checkInput = (dir) => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === `checksLabel: ${dir}`)
    assert.deepEqual([checkInput('/r').props.value, checkInput('/s').props.value], ['npm test', 'make'])
    checkInput('/r').props.onChange({ target: { value: 'npm run lint' } })
    tree = runtime.render(Page, { t })
    checkInput('/s').props.onChange({ target: { value: ' make check ' } })
    tree = runtime.render(Page, { t })
    nodes(tree).find((n) => n.props['aria-label'] === 'removeDir').props.onClick()
    tree = runtime.render(Page, { t })
    assert.equal(checkInput('/r'), undefined, 'a folder dropped in this save loses its check row')
    await nodes(tree).find((n) => n.props['data-variant'] === 'primary').props.onClick()
    const change = { id: 'dot', changes: { coordinatorProvider: 'p', coordinatorModel: 'flash', coordinatorEffort: 'max', coordinatorPreset: 'review', dirs: ['/s'], checks: { '/s': 'make check' }, budget: { daily: 7.5, weekly: null } } }
    assert.deepEqual(posted, [change])
    tree = runtime.render(Page, { t })
    assert.ok(nodes(tree).find((n) => n.props.role === 'dialog'), 'a save the coordinator did not take stays open')
    assert.match(textOf(nodes(tree).find((n) => n.props.role === 'alert')), /savedWithWarning/)
    await nodes(tree).find((n) => n.props['data-variant'] === 'primary').props.onClick()
    assert.deepEqual(posted, [change, change])
    tree = runtime.render(Page, { t })
    assert.equal(nodes(tree).find((n) => n.props.role === 'dialog'), undefined, 'a successful save closes the modal')
  } finally {
    runtime.unmount()
    globalThis.fetch = saved
    globalThis.document = savedDocument
  }
})

test('settings routes: catalog and presets for the dropdowns; an owner-only JSON edit of models, dirs and the live coordinator', async () => {
  const root = tmp()
  const repo = tmp()
  const other = tmp()
  const routes = {}
  const selected = []
  const coordinator = { id: 'c1', status: 'idle', model: { select: (s) => selected.push(s), current: () => selected.at(-1) } }
  const now = Date.now()
  const thread = { projectId: 'dot', dir: repo, worktree: join(repo, '.agents/worktrees/sensencajo/dot-1'), branch: 'sensencajo/dot-1', task: 't', createdAt: 1 }
  const closed = { ...thread, branch: 'sensencajo/dot-2', state: 'archived' }
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, threads: { s1: thread, s2: closed }, projects: { dot: {
    id: 'dot', name: 'Dot', dirs: [repo], repos: [], memory: 'MEMORY.md', preset: '',
    threadDefaults: { provider: 'p', model: 'flash', reasoningEffort: 'high' },
    coordinatorSessionId: 'c1', coordinatorDefaults: { preset: 'plan', provider: '', model: '', reasoningEffort: '' }, createdAt: now, updatedAt: now,
  }, bare: {
    id: 'bare', name: 'Bare', dirs: [other], repos: [], memory: 'MEMORY.md', preset: '',
    threadDefaults: { provider: '', model: '', reasoningEffort: '' }, createdAt: now, updatedAt: now,
  } } }))
  const services = {
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: { get: (id) => (id === 'c1' ? coordinator : undefined) },
    // A session with no finished turn: the meter has no counts yet.
    tokenMeter: { contextPressure: () => ({}) },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm1' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm1' }, { id: 'flash', reasoning: { efforts: [{ id: 'high' }] } }] }] }) },
    agentPresets: {
      list: async () => [{ id: 'implement', name: 'Implement' }, { id: 'plan' }, { id: 'gone', broken: 'missing file' }],
      resolve: async (id) => { if (!['implement', 'plan'].includes(id)) throw new Error(`Unknown agent preset: ${id}`); return { id } },
    },
  }
  const ctx = fakeCtx(services)
  apply(ctx, { root })
  const read = async (path) => { const r = await routes[path].resource(new Request(`http://x${path}`)); return [r.status, await r.json()] }
  assert.deepEqual(await read('/sensencajo/models'), [200, [{ provider: 'p', model: 'm1', efforts: [] }, { provider: 'p', model: 'flash', efforts: ['high'] }]], 'each model with its efforts (0020 row 5)')
  assert.deepEqual(await read('/sensencajo/presets'), [200, [{ id: 'implement', name: 'Implement' }, { id: 'plan', name: 'plan' }]])
  const project = (await read('/sensencajo/state'))[1].projects[0]
  assert.deepEqual([project.memory, project.threadModel, project.coordinatorModel, project.coordinatorPreset], ['MEMORY.md', { provider: 'p', model: 'flash', effort: 'high' }, { provider: '', model: '', effort: '' }, 'plan'], 'each model with its effort (0020 row 15)')
  assert.equal((await read('/sensencajo/state'))[1].projects[1].coordinatorPreset, '', 'no coordinator defaults: the default preset')
  assert.deepEqual(project.threads.map((x) => x.state), ['idle', 'idle'], 'a stored archived state is ignored: DSH\'s archive set decides (0004 row 3)')
  assert.equal(project.coordinator.tokens, undefined, 'no token figure before the first turn')

  const post = async (body, { method = 'POST', type = 'application/json', owner = true } = {}) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    const req = { method, headers: { 'content-type': type }, async *[Symbol.asyncIterator]() { yield Buffer.from(text) } }
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/project'].handler(req, res, { principal: { kind: owner ? 'owner' : 'guest' } })
    return [res.status, res.body]
  }
  assert.equal(routes['/sensencajo/project'].auth, 'required')
  assert.equal((await post({}, { method: 'GET' }))[0], 405)
  assert.equal((await post({ id: 'dot', changes: { name: 'X' } }, { owner: false }))[0], 403)
  assert.equal((await post({ id: 'dot', changes: { name: 'X' } }, { type: 'text/plain' }))[0], 415)
  assert.equal((await post('x'.repeat(70 * 1024)))[0], 413)
  assert.match((await post({ id: 'dot', changes: { bogus: 1 } }))[1].error, /unknown change bogus/)
  assert.match((await post({ id: 'dot', changes: { name: 'X' } }))[1].error, /unknown change name/, 'the modal does not rename')
  assert.match((await post({ id: 'dot', changes: { preset: 'gone' } }))[1].error, /Unknown agent preset: gone/)
  assert.match((await post({ id: 'dot', changes: { dirs: '/x' } }))[1].error, /dirs must be a list of paths/)
  assert.match((await post({ id: 'dot', changes: { dirs: ['rel'] } }))[1].error, /dir must be absolute: rel/)
  assert.match((await post({ id: 'dot', changes: { dirs: [join(other, 'nope')] } }))[1].error, /not a directory/)
  assert.match((await post({ id: 'dot', changes: { dirs: [] } }))[1].error, /at least one dir/)
  assert.match((await post({ id: 'dot', changes: { coordinatorProvider: 'p', coordinatorModel: 'nope', coordinatorEffort: '' } }))[1].error, /unknown model "nope"/)
  assert.deepEqual(selected, [], 'a refused model selects nothing')
  // A coordinator preset is set before the coordinator starts: DSH cannot change a running session's preset.
  assert.deepEqual(await post({ id: 'dot', changes: { coordinatorPreset: 'implement' } }), [400, { error: 'project dot already has a coordinator; its preset is set when it starts' }])
  assert.match((await post({ id: 'bare', changes: { coordinatorPreset: 'gone' } }))[1].error, /Unknown agent preset: gone/)
  assert.match((await post({ id: 'bare', changes: { coordinatorPreset: 7 } }))[1].error, /coordinatorPreset must be a string/)
  assert.equal((await post({ id: 'bare', changes: { coordinatorPreset: 'implement' } }))[0], 200)
  const bare = (await read('/sensencajo/state'))[1].projects[1]
  assert.deepEqual([bare.coordinatorPreset, bare.coordinatorModel], ['implement', { provider: '', model: '', effort: '' }], 'stored with an empty model')

  // One save: a dir added through a link and a duplicate, the coordinator on flash, the thread model back to inherit.
  const link = join(tmp(), 'link')
  symlinkSync(other, link)
  const [status, body] = await post({ id: 'dot', changes: {
    dirs: [repo, link, other], coordinatorProvider: 'p', coordinatorModel: 'flash', coordinatorEffort: '', provider: '', model: '', effort: '',
  } })
  assert.equal(status, 200, body.error)
  assert.match(body.text, /coordinator now runs p\/flash/)
  assert.deepEqual(selected, [{ provider: 'p', model: 'flash' }])
  ctx.dispose()
  const stored = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot
  assert.deepEqual(stored.dirs, [repo, other], 'canonical, duplicates dropped')
  assert.deepEqual(stored.coordinatorDefaults, { preset: 'plan', provider: 'p', model: 'flash', reasoningEffort: '' }, 'the preset stays')
  assert.deepEqual(stored.threadDefaults, { provider: '', model: '', reasoningEffort: '' })
  // Inherit on the coordinator selects the default model current at save time.
  assert.equal((await post({ id: 'dot', changes: { coordinatorProvider: '', coordinatorModel: '', coordinatorEffort: '' } }))[0], 200)
  assert.deepEqual(selected.at(-1), { provider: 'p', model: 'm1' })
  // A coordinator that cannot be reached keeps its model: saved, with a warning.
  services.agents.get = () => undefined
  const [, warned] = await post({ id: 'dot', changes: { coordinatorProvider: 'p', coordinatorModel: 'm1', coordinatorEffort: '' } })
  assert.match(warned.warning, /the running coordinator keeps its model: the session controller is unavailable/)
  // Removing a dir keeps the threads recorded under it.
  assert.equal((await post({ id: 'dot', changes: { dirs: [other], preset: 'implement' } }))[0], 200)
  ctx.dispose()
  const after = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  assert.deepEqual([after.projects.dot.dirs, after.projects.dot.preset, after.threads.s1], [[other], 'implement', thread])
  delete services.modelController
  assert.equal((await read('/sensencajo/models'))[0], 503, 'no catalog: the modal falls back to text fields')
})

test('panel: thread summary per card, collapsed lists, archived threads apart; the Settings page saves only the defaults that changed', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  mod.factory(() => runtime.React).apply({
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
  })
  const thread = (sessionId, task, state) => ({ sessionId, task, state, branch: `sensencajo/${sessionId}`, live: true })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/r'], preset: '', memory: 'MEMORY.md', threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' },
    maxOpenThreads: 5, usage: { total: 12345, cachedShare: 40, unpriced: ['q/x', 'q/y'] },
    threads: [
      { ...thread('dot-1', 'busy task', 'working'), model: 'p/m1', escalatedFrom: 'sensencajo/dot-0', tokens: { used: 1234, window: 128000 }, check: { at: 1, passed: false, exitCode: 1 }, usage: { total: 2500000, cachedShare: 97, cost: 0.123 } },
      { ...thread('dot-2', 'quiet task', 'idle'), check: { at: 1, passed: true, exitCode: 0 }, usage: { total: 999600, cachedShare: 0, cost: 0.004 } }, thread('dot-3', 'idle too', 'idle'), thread('dot-4', 'old task', 'resolved'),
    ],
  }
  const defaults = { defaultThreadModel: { provider: '', model: '' }, defaultCoordinatorModel: { provider: 'p', model: 'm1' }, defaultPreset: '' }
  let modelsDown = false
  const posted = []
  const saved = [globalThis.fetch, globalThis.document]
  globalThis.document = { activeElement: null }
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, defaults, projects: [project] })
    if (url === '/sensencajo/models') {
      return modelsDown ? reply(503, { error: 'no model catalog' }) : reply(200, [{ provider: 'p', model: 'm1', efforts: [] }, { provider: 'p', model: 'flash', efforts: ['high', 'max'] }])
    }
    if (url === '/sensencajo/presets') return reply(200, [{ id: 'plan', name: 'Plan' }])
    if (url === '/sensencajo/defaults') {
      const body = JSON.parse(init.body)
      posted.push(body)
      if (body.changes.prices?.some((p) => p.hit === null)) return reply(400, { error: 'price for p/flash: hit must be a number >= 0' })
      return reply(200, { ok: true, text: 'defaults updated' })
    }
    return reply(404, {})
  }
  try {
    const templates = {
      threadSummary: 'open {open}/{cap}, {working} working, {idle} idle', resolvedList: 'resolved {count}', keptList: 'kept {count}', usageFigure: '{total} t {share}%', usageWithCost: '{figure} + {cost}', unpriced: 'none for {models}', summary: '{projects} {threads} {working}w',
      threads: '{n} threads', threadsOne: '{n} thread', projects: '{n}p', projectsOne: '{n}p one',
    }
    const t = (key) => templates[key] ?? key
    const Page = registered.main.component
    runtime.render(Page, { t })
    await settle()
    let tree = runtime.render(Page, { t })
    const toggles = () => nodes(tree).filter((n) => n.props.className === 'sensencajo-toggle')
    const head = nodes(tree).find((n) => n.props.className === 'sensencajo-project-head')
    assert.ok(textOf(head).includes('open 3/5, 1 working, 2 idle'), 'the card header counts the open threads against the cap, resolved ones left out')
    assert.ok(textOf(tree).includes('1p one 3 threads 1w'), 'the page caption counts the same threads, singular for one')
    assert.ok(textOf(head).includes('settings'), 'the card has a labelled Settings button')
    assert.deepEqual(toggles().map(textOf), ['threadList', 'resolved 1'], 'no kept toggle without a kept worktree')
    assert.deepEqual(toggles().map((n) => n.props['aria-expanded']), ['false', 'false'])
    for (const hidden of ['busy task', 'quiet task', 'old task']) assert.ok(!textOf(tree).includes(hidden), `${hidden} starts hidden`)

    toggles()[0].props.onClick()
    tree = runtime.render(Page, { t })
    for (const shown of ['busy task', 'quiet task', 'working', 'p/m1', 'escalatedFrom', '1.2k / 128k tokens', 'sensencajo/dot-1', '2.5M t 97% + $0.12', '1.0M t 0% + <$0.01', 'metaUsage', '12k t 40%']) assert.ok(textOf(tree).includes(shown), shown)
    assert.equal(nodes(tree).find((n) => textOf(n) === '12k t 40%' && n.props.title !== undefined)?.props.title, 'none for q/x, q/y', 'an unpriced figure names its models')
    assert.deepEqual(nodes(tree).filter((n) => n.props.className === 'sensencajo-check').map((n) => [textOf(n), n.props['data-passed']]),
      [['checkFailed', 'false'], ['checkPassed', 'true']], 'a chip on each checked thread, none on the others')
    assert.ok(!textOf(tree).includes('old task'), 'a resolved thread stays under the resolved toggle')
    toggles()[1].props.onClick()
    tree = runtime.render(Page, { t })
    assert.ok(textOf(tree).includes('old task'))

    // The defaults live in DSH Settings › Sensencajo: no header button and no caption about them.
    assert.ok(!textOf(tree).includes('globalSettings') && !textOf(tree).includes('defaultsWhere'))
    const Section = registered['settings.section'].component
    runtime.render(Section, { t })
    await settle()
    tree = runtime.render(Section, { t })
    assert.ok(textOf(tree).includes('defaultsHint'))
    assert.deepEqual(pills(tree).map((n) => n.props['aria-label']),
      ['threadModel: inheritModel', 'effortOf: effortDefault', 'coordinatorModel: p / m1', 'effortOf: effortDefault', 'presetLabel: inheritPreset', 'coordinatorPresetLabel: inheritPreset'])
    assert.deepEqual(pills(tree).slice(0, 4).map((n) => n.props.disabled), [false, true, false, false], 'an inherited model has no effort to pick (0020 row 14)')
    const save = () => nodes(tree).find((n) => n.props['data-variant'] === 'primary')
    assert.equal(save().props.disabled, true, 'nothing to save yet')
    pills(tree)[0].props.onClick(pillClick)
    tree = runtime.render(Section, { t })
    assert.equal(textOf(menuItems(tree)[0]).trim(), 'inheritModel', 'inherit comes first')
    menuItems(tree).find((n) => textOf(n).includes('p / flash')).props.onClick()
    tree = runtime.render(Section, { t })
    // The default thread effort (0020 row 14): the chosen model's efforts after Default.
    pills(tree)[1].props.onClick(pillClick)
    tree = runtime.render(Section, { t })
    assert.deepEqual(menuItems(tree).map((n) => textOf(n).trim()), ['effortDefault', 'high', 'max'])
    menuItems(tree)[2].props.onClick()
    tree = runtime.render(Section, { t })
    assert.equal(pills(tree)[1].props['aria-label'], 'effortOf: max')
    // Another model starts on its default effort.
    const pickModel = (name) => {
      pills(tree)[0].props.onClick(pillClick)
      tree = runtime.render(Section, { t })
      menuItems(tree).find((n) => textOf(n).includes(name)).props.onClick()
      tree = runtime.render(Section, { t })
    }
    pickModel('p / m1')
    assert.equal(pills(tree)[1].props['aria-label'], 'effortOf: effortDefault')
    pickModel('p / flash')
    pills(tree)[1].props.onClick(pillClick)
    tree = runtime.render(Section, { t })
    menuItems(tree)[2].props.onClick()
    tree = runtime.render(Section, { t })
    pills(tree)[5].props.onClick(pillClick)
    tree = runtime.render(Section, { t })
    menuItems(tree).find((n) => textOf(n).includes('Plan')).props.onClick()
    tree = runtime.render(Section, { t })
    await save().props.onClick()
    assert.deepEqual(posted, [{ changes: { defaultThreadModel: { provider: 'p', model: 'flash', effort: 'max' }, defaultCoordinatorPreset: 'plan' } }])
    tree = runtime.render(Section, { t })
    assert.equal(save().props.disabled, true, 'a saved page has nothing left to save')
    assert.equal(textOf(nodes(tree).find((n) => n.props.role === 'status')), 'saved')

    // Runaway alert (0019 row 8): prefilled with the host's default, sent as a number, or as typed when it is no number.
    const runaway = () => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'runawayLabel')
    assert.equal(runaway().props.value, '1')
    for (const [typed, sent] of [[' 0.5 ', 0.5], ['abc', 'abc']]) {
      runaway().props.onChange({ target: { value: typed } })
      tree = runtime.render(Section, { t })
      posted.length = 0
      await save().props.onClick()
      assert.deepEqual(posted, [{ changes: { runawayUsd: sent } }])
      tree = runtime.render(Section, { t })
    }

    // Prices (0006 row 7): Add price opens a dialog; its Save posts the whole list, numbers as numbers.
    const byLabel = (label) => nodes(tree).find((n) => n.props['aria-label'] === label)
    const click = (label) => { nodes(tree).find((n) => n.type !== 'input' && textOf(n) === label && typeof n.props.onClick === 'function').props.onClick(); tree = runtime.render(Section, { t }) }
    assert.ok(textOf(tree).includes('noPrices'))
    click('addPrice')
    pills(tree).at(-1).props.onClick(pillClick)
    tree = runtime.render(Section, { t })
    menuItems(tree).find((n) => textOf(n).includes('p / flash')).props.onClick()
    tree = runtime.render(Section, { t })
    for (const [label, value] of [['priceHit', '0.003'], ['priceMiss', '0.15'], ['priceOutput', '0.6'], ['priceHours', '22:00-08:00'], ['pricePeak', '0.6']]) {
      byLabel(label).props.onChange({ target: { value } })
      tree = runtime.render(Section, { t })
    }
    posted.length = 0
    // The dialog's Save: the page's own Save stays disabled, nothing on the page changed.
    await nodes(tree).find((n) => n.props['data-variant'] === 'primary' && !n.props.disabled).props.onClick()
    tree = runtime.render(Section, { t })
    assert.deepEqual(posted, [{ changes: { prices: [{ provider: 'p', model: 'flash', hit: 0.003, miss: 0.15, output: 0.6, hours: '22:00-08:00', peakFactor: 0.6 }] } }])
    assert.equal(byLabel('priceHit'), undefined, 'the dialog closed')
    assert.ok(textOf(tree).includes('p / flash') && textOf(tree).includes('priceWindow'), 'the list shows the line and its window')
    // Edit opens the line's values; the host's refusal shows in the dialog, which stays open.
    await byLabel('editPriceOf').props.onClick()
    tree = runtime.render(Section, { t })
    assert.equal(byLabel('priceHit').props.value, '0.003')
    byLabel('priceHit').props.onChange({ target: { value: '' } })
    tree = runtime.render(Section, { t })
    await nodes(tree).find((n) => n.props['data-variant'] === 'primary' && !n.props.disabled).props.onClick()
    tree = runtime.render(Section, { t })
    assert.equal(textOf(nodes(tree).find((n) => n.props.role === 'alert')), 'saveFailed')
    assert.equal(posted.at(-1).changes.prices[0].hit, null, 'an emptied field goes as null')
    click('cancel')
    posted.length = 0
    await byLabel('removePriceOf').props.onClick()
    tree = runtime.render(Section, { t })
    assert.deepEqual(posted, [{ changes: { prices: [] } }], 'Remove posts the list without the line')
    assert.ok(textOf(tree).includes('noPrices'))

    // Escalation ladder (0020 row 5): Add rung picks a model and one of its efforts; Up, Down and Remove post the list.
    assert.ok(textOf(tree).includes('noRungs'))
    const addRung = async (model, effort) => {
      click('addRung')
      pills(tree).at(-2).props.onClick(pillClick)
      tree = runtime.render(Section, { t })
      menuItems(tree).find((n) => textOf(n).includes(model)).props.onClick()
      tree = runtime.render(Section, { t })
      if (effort !== undefined) {
        pills(tree).at(-1).props.onClick(pillClick)
        tree = runtime.render(Section, { t })
        assert.deepEqual(menuItems(tree).map((n) => textOf(n).trim()), model === 'p / flash' ? ['effortDefault', 'high', 'max'] : ['effortDefault'], 'Default, then the model\'s efforts')
        menuItems(tree).find((n) => textOf(n).trim() === effort).props.onClick()
        tree = runtime.render(Section, { t })
      }
      await nodes(tree).find((n) => n.props['data-variant'] === 'primary' && !n.props.disabled).props.onClick()
      tree = runtime.render(Section, { t })
    }
    posted.length = 0
    await addRung('p / flash', 'high')
    await addRung('p / m1')
    const one = { provider: 'p', model: 'flash', effort: 'high' }
    const two = { provider: 'p', model: 'm1', effort: '' }
    assert.deepEqual(posted, [{ changes: { ladder: [one] } }, { changes: { ladder: [one, two] } }])
    assert.ok(textOf(tree).includes('1. p/flash · high') && textOf(tree).includes('2. p/m1 · rungDefault'), 'numbered lines, default effort named')
    const buttons = (label) => nodes(tree).filter((n) => n.props['aria-label'] === label)
    assert.deepEqual([buttons('rungUpOf').map((n) => n.props.disabled), buttons('rungDownOf').map((n) => n.props.disabled)], [[true, false], [false, true]], 'the ends cannot move out')
    posted.length = 0
    await buttons('rungUpOf')[1].props.onClick()
    tree = runtime.render(Section, { t })
    await buttons('rungDownOf')[0].props.onClick()
    tree = runtime.render(Section, { t })
    await buttons('rungRemoveOf')[0].props.onClick()
    tree = runtime.render(Section, { t })
    assert.deepEqual(posted, [{ changes: { ladder: [two, one] } }, { changes: { ladder: [one, two] } }, { changes: { ladder: [two] } }])
    assert.ok(textOf(tree).includes('1. p/m1 · rungDefault') && !textOf(tree).includes('p/flash · high'))

    // Without a catalog the model is a text field, and its stored effort goes along unchanged (0020 row 15).
    runtime.unmount()
    modelsDown = true
    defaults.defaultCoordinatorModel = { provider: 'p', model: 'm1', effort: 'max' }
    runtime.render(Section, { t })
    await settle()
    tree = runtime.render(Section, { t })
    nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'coordinatorModel').props.onChange({ target: { value: 'p/flash' } })
    tree = runtime.render(Section, { t })
    posted.length = 0
    await save().props.onClick()
    assert.deepEqual(posted, [{ changes: { defaultCoordinatorModel: { provider: 'p', model: 'flash', effort: 'max' } } }])
  } finally {
    runtime.unmount()
    ;[globalThis.fetch, globalThis.document] = saved
  }
})

test('global defaults: checked like a project, copied into new projects only, never into existing ones', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const routes = {}
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: { get: () => undefined },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm1' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm1' }, { id: 'flash', reasoning: { efforts: [{ id: 'high' }, { id: 'max' }], defaultEffort: 'high' } }] }] }) },
    agentPresets: { list: async () => [], resolve: async (id) => { if (id !== 'plan') throw new Error(`Unknown agent preset: ${id}`); return { id } } },
  })
  // A key the Settings page does not edit survives its saves (0006 row 5).
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, defaults: { peakHours: 'Sat 01:00-02:00' } }))
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const post = async (changes) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ changes })) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes['/sensencajo/defaults'].handler(req, res, { principal: { kind: 'owner' } })
    return [res.status, res.body]
  }
  const state = async () => (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal(routes['/sensencajo/defaults'].auth, 'required')
  assert.deepEqual((await state()).defaults,
    { defaultThreadModel: { provider: '', model: '', effort: '' }, defaultCoordinatorModel: { provider: '', model: '', effort: '' }, defaultPreset: '', defaultCoordinatorPreset: '', prices: [], runawayUsd: 1, ladder: [] })
  // Prices and peak hours (0006 row 7): each refusal names what is wrong, and leaves the store alone.
  const price = { provider: 'p', model: 'flash', hit: 0.003, miss: 0.15, output: 0.6 }
  for (const [changes, message] of [
    [{ prices: 'cheap' }, /prices must be a list/],
    [{ prices: [{ ...price, model: '' }] }, /each price names a provider and a model/],
    [{ prices: [price, price] }, /two prices for p\/flash/],
    [{ prices: [{ ...price, hit: -1 }] }, /price for p\/flash: hit must be a number >= 0/],
    [{ prices: [{ ...price, output: null }] }, /output must be a number >= 0/],
    [{ prices: [{ ...price, peakFactor: null }] }, /peakFactor must be a number >= 0/],
    [{ prices: [{ ...price, hours: 'whenever' }] }, /price for p\/flash: hours must look like Mon-Fri 01:00-04:00, 06:00-10:00/],
    [{ peakHours: 'Mon 01:00-02:00' }, /unknown change peakHours/],
    [{ runawayUsd: -1 }, /^runawayUsd must be a number >= 0, 0 for off$/],
    [{ runawayUsd: '2' }, /^runawayUsd must be a number >= 0, 0 for off$/],
  ]) assert.match((await post(changes))[1].error, message, JSON.stringify(changes))
  assert.equal((await post({ runawayUsd: 0.5 }))[0], 200, 'the runaway alert amount (0019 row 8)')
  // The escalation ladder (0020 row 4): a whole list, each rung checked against the catalog.
  const rung = (model, effort = '') => ({ provider: 'p', model, effort })
  for (const [ladder, message] of [
    ['flash', /^ladder must be a list of \{ provider, model, effort \}$/],
    [[{ provider: 'p', model: 'flash' }], /^ladder must be a list of \{ provider, model, effort \}$/],
    [[rung('')], /^ladder must be a list of \{ provider, model, effort \}$/],
    [Array.from({ length: 7 }, () => rung('flash')), /^ladder has at most 6 rungs$/],
    [[rung('flash', 'high'), rung('m1'), rung('flash', 'high')], /^ladder rung 3 repeats rung 1$/],
    [[rung('flash'), rung('flash', 'high')], /^ladder rung 2 repeats rung 1$/, 'an empty effort is the declared default (0020 row 13)'],
    [[rung('flash', 'high'), rung('huge')], /^ladder rung 2: unknown model "huge" for provider "p"; available: m1, flash$/],
    [[rung('flash', 'low')], /^ladder rung 1: unknown reasoning effort "low" for p\/flash; available: high, max$/],
  ]) assert.match((await post({ ladder }))[1].error, message, JSON.stringify(ladder))
  assert.equal((await post({ ladder: [{ ...rung('flash', 'high'), note: 'x' }, rung('flash', 'max'), rung('m1')] }))[0], 200)
  assert.deepEqual((await state()).defaults.ladder, [rung('flash', 'high'), rung('flash', 'max'), rung('m1')], 'stored in order, other keys dropped')
  // Without a catalog no rung can be checked, but the ladder can still be cleared.
  const get = ctx.get
  ctx.get = (name) => (name === 'modelController' ? undefined : get(name))
  assert.match((await post({ ladder: [rung('m1')] }))[1].error, /^no model catalog is available to check the ladder$/)
  assert.equal((await post({ ladder: [] }))[0], 200)
  ctx.get = get
  assert.equal((await post({ ladder: [rung('flash', 'high'), rung('flash', 'max'), rung('m1')] }))[0], 200)
  // A line without hours, as saved before per-line hours, keeps the old global window (0006 row 5).
  assert.equal((await post({ prices: [price] }))[0], 200)
  assert.deepEqual((await state()).defaults.prices, [{ ...price, hours: 'Sat 01:00-02:00', peakFactor: 1 }], 'peakFactor defaults to 1; hours default to the old window')
  assert.equal((await post({ prices: [{ ...price, hours: ' 22:00-08:00 ' }] }))[0], 200)
  assert.equal((await state()).defaults.prices[0].hours, '22:00-08:00', 'hours are stored trimmed')
  await run(`project add Old ${repo}`)

  assert.match((await post({ defaultThreadModel: { provider: 'p', model: 'nope' } }))[1].error, /default thread model model override rejected: unknown model "nope"/)
  assert.match((await post({ defaultPreset: 'gone' }))[1].error, /Unknown agent preset: gone/)
  assert.match((await post({ defaultCoordinatorPreset: 'gone' }))[1].error, /Unknown agent preset: gone/)
  assert.match((await post({ defaultCoordinatorPreset: 7 }))[1].error, /defaultCoordinatorPreset must be a string/)
  assert.match((await post({ bogus: 1 }))[1].error, /unknown change bogus/)
  assert.match((await post({ defaultCoordinatorModel: 'p/m1' }))[1].error, /^defaultCoordinatorModel must be \{ provider, model, effort\? \}$/)
  // Default efforts (0020 row 14): checked with their model; none on an inherited model.
  assert.match((await post({ defaultThreadModel: { provider: '', model: '', effort: 'high' } }))[1].error, /^defaultThreadModel: an effort needs a model$/)
  assert.match((await post({ defaultThreadModel: { provider: 'p', model: 'flash', effort: 'low' } }))[1].error, /^the default thread model model override rejected: unknown reasoning effort "low" for p\/flash; available: high, max$/)
  const [status, body] = await post({ defaultThreadModel: { provider: 'p', model: 'flash' }, defaultCoordinatorModel: { provider: 'p', model: 'm1' }, defaultPreset: 'plan', defaultCoordinatorPreset: 'plan' })
  assert.equal(status, 200, body.error)
  const [one, two] = await Promise.all([post({ defaultThreadModel: { provider: 'p', model: 'm1' } }), post({ defaultThreadModel: { provider: 'p', model: 'flash' } })])
  assert.equal(one[0], 200)
  assert.match(two[1].error, /changed while this edit was checked/, 'of two overlapping saves the later is refused')
  assert.equal((await post({ defaultThreadModel: { provider: 'p', model: 'flash', effort: 'high' } }))[0], 200)
  assert.equal((await post({ defaultCoordinatorModel: { provider: 'p', model: 'flash', effort: 'max' } }))[0], 200)

  await run(`project add New ${repo}`)
  await run(`project add Own ${repo} provider=p model=m1 preset=implement`)
  assert.equal((await post({ defaultCoordinatorModel: { provider: '', model: '' } }))[0], 200)
  await run(`project add Bare ${repo}`)
  ctx.dispose()
  const stored = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  assert.deepEqual(stored.defaults, { peakHours: 'Sat 01:00-02:00', prices: [{ provider: 'p', model: 'flash', hours: '22:00-08:00', hit: 0.003, miss: 0.15, output: 0.6, peakFactor: 1 }], defaultThreadModel: { provider: 'p', model: 'flash', effort: 'high' }, defaultCoordinatorModel: { provider: '', model: '', effort: '' }, defaultPreset: 'plan', defaultCoordinatorPreset: 'plan', runawayUsd: 0.5, ladder: [{ provider: 'p', model: 'flash', effort: 'high' }, { provider: 'p', model: 'flash', effort: 'max' }, { provider: 'p', model: 'm1', effort: '' }] })
  const { old, new: fresh, own, bare } = stored.projects
  assert.deepEqual([old.threadDefaults.model, old.preset, old.coordinatorDefaults], ['', '', undefined], 'an existing project keeps its values')
  assert.deepEqual([fresh.threadDefaults, fresh.preset, fresh.coordinatorDefaults],
    [{ provider: 'p', model: 'flash', reasoningEffort: 'high' }, 'plan', { preset: 'plan', provider: 'p', model: 'flash', reasoningEffort: 'max' }], 'a new project copies them, each effort with its model (0020 row 14)')
  assert.deepEqual(bare.coordinatorDefaults, { preset: 'plan', provider: '', model: '', reasoningEffort: '' }, 'a coordinator preset alone is copied too')
  assert.deepEqual([own.threadDefaults.model, own.preset], ['m1', 'implement'], 'a value the command names wins')
  // Defaults survive a reload of the store.
  const again = fakeCtx({ webServer: { register: (r) => { routes[r.path] = r; return () => {} } }, agents: { get: () => undefined } })
  apply(again, { root })
  assert.equal((await state()).defaults.defaultPreset, 'plan')
})

test('panel routes: New thread starts a top-level thread, a blank task is refused; Add project copies the defaults', async () => {
  const root = tmp()
  const repo = tmp()
  const other = tmp()
  const routes = {}
  const created = []
  const followups = []
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, projects: {}, threads: {}, defaults: {
    defaultThreadModel: { provider: 'p', model: 'm1' }, defaultCoordinatorModel: { provider: 'p', model: 'm1' }, defaultPreset: 'plan',
  } }))
  const services = {
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: {
      get: () => undefined,
      create: async (options) => {
        created.push(options)
        const agent = { id: options.sessionId, followup: (m) => followups.push(m), model: { select: (selection) => { options.recorded = selection } } }
        await options.setup?.({}, agent)
        return { agent, dispose: async () => {} }
      },
    },
    agentPresets: { resolve: async (id) => ({ id: id ?? 'configured-default' }), mount: async () => {} },
    worktrees: { create: async (_agent, { name }) => ({ path: join(repo, '.agents/worktrees', name), branch: name, baseCommit: 'a'.repeat(40), repositoryRoot: repo }) },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm1' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm1' }] }] }) },
  }
  apply(fakeCtx(services), { root })
  const post = async (path, body, owner = true, type = 'application/json') => {
    const req = { method: 'POST', headers: { 'content-type': type }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: owner ? 'owner' : 'guest' } })
    return [res.status, res.body]
  }
  for (const path of ['/sensencajo/thread', '/sensencajo/projects']) {
    assert.equal(routes[path].auth, 'required', path)
    assert.equal((await post(path, {}, true, 'text/plain'))[0], 415, path)
  }

  assert.equal((await post('/sensencajo/projects', { name: 'Dot', dirs: [repo] }, false))[0], 403)
  assert.match((await post('/sensencajo/projects', { name: 'Dot' }))[1].error, /body must be \{ name, dirs \}/)
  assert.match((await post('/sensencajo/projects', { name: 'Dot', dirs: ['relative/dir'] }))[1].error, /absolute/, 'a bad dir is refused')
  const [status, reply] = await post('/sensencajo/projects', { name: 'Dot', dirs: [repo, other] })
  assert.equal(status, 200, reply.error)
  const state = await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()
  assert.deepEqual([state.projects[0].id, state.projects[0].dirs, state.projects[0].threadModel, state.projects[0].preset],
    ['dot', [repo, other], { provider: 'p', model: 'm1', effort: '' }, 'plan'], 'the defaults are copied into a project added from the panel')

  assert.equal((await post('/sensencajo/thread', { projectId: 'dot', task: 'x' }, false))[0], 403)
  assert.deepEqual(await post('/sensencajo/thread', { projectId: 'dot', task: '  \n ' }), [400, { error: 'task must not be empty' }])
  assert.match((await post('/sensencajo/thread', { projectId: 'dot', dir: root, task: 'x' }))[1].error, /is not a dir of project dot/)
  assert.equal(created.length, 0)
  assert.equal(state.projects[0].coordinator, undefined, 'adding a project starts no coordinator')
  const started = await post('/sensencajo/thread', { projectId: 'dot', dir: other, task: ' fix it \n' })
  assert.equal(started[0], 200, started[1].error)
  assert.deepEqual(created[0].meta, { cwd: realpathSync(join(root, 'projects', 'dot')), agentPreset: 'plan' }, 'a thread started from the panel has no parent session')
  assert.deepEqual([created[0].recorded?.provider, created[0].recorded?.model], ['p', 'm1'], 'a thread on its project\'s own model records it')
  assert.equal(followups.length, 1)
  assert.match(JSON.stringify(followups[0]), /fix it/)

  // Start coordinator: an owner-only route that runs the command's createCoordinator with no options.
  assert.equal((await post('/sensencajo/project', { id: 'dot', changes: { coordinatorPreset: 'review' } }))[0], 200)
  const coordinator = '/sensencajo/project/coordinator'
  assert.equal(routes[coordinator].auth, 'required')
  assert.equal((await post(coordinator, { projectId: 'dot' }, false))[0], 403)
  assert.deepEqual(await post(coordinator, { projectId: 7 }), [400, { error: 'body must be { projectId }' }])
  assert.deepEqual(await post(coordinator, { projectId: 'nope' }), [400, { error: 'unknown project nope' }])
  const [ok, made] = await post(coordinator, { projectId: 'dot', extra: true })
  assert.equal(ok, 200, made.error)
  assert.match(made.text, /^coordinator session-\S+ created for project dot in /)
  assert.equal(created.length, 2)
  assert.equal(created[1].meta.cwd, realpathSync(join(root, 'projects', 'dot')), 'in the project home')
  assert.equal(created[1].meta.agentPreset, 'review', 'on the coordinator preset set in Settings')
  assert.equal('parentSession' in created[1].meta, false, 'a coordinator started from the panel is a top-level session')
  assert.deepEqual([created[1].agentOptions.provider, created[1].agentOptions.model], ['p', 'm1'], 'on the coordinator model the project stored')
  assert.deepEqual([created[1].recorded?.provider, created[1].recorded?.model], ['p', 'm1'], 'recorded in the session, so DSH\'s picker shows it')
  assert.equal(followups.length, 2)
  assert.match(followups[1].content[0].text, /^You are the coordinator of the sensencajo project Dot \(id dot\)/, 'the brief starts its first turn')
  const after = await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()
  assert.equal(after.projects[0].coordinator?.sessionId, made.text.split(' ')[1])
  assert.match((await post(coordinator, { projectId: 'dot' }))[1].text, /already has coordinator/, 'a second click creates nothing')
  assert.equal(created.length, 2)
  assert.equal((await post('/sensencajo/projects', { name: 'Arc', dirs: [other] }))[0], 200)
  assert.equal((await post('/sensencajo/project/archive', { projectId: 'arc', archived: true }))[0], 200)
  assert.deepEqual(await post(coordinator, { projectId: 'arc' }), [400, { error: 'project arc is archived; unarchive it first' }])
  assert.equal(created.length, 2)
})

test('panel: two-line card, rows that open their session and copy its id, New thread and Add project dialogs', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  const opened = []
  const ctx = {
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
    uiWorkspace: { openSession: (id) => opened.push(id) },
  }
  const api = mod.factory(() => runtime.React)
  assert.ok(api.inject.includes('uiWorkspace'))
  api.apply(ctx)
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/a/app', '/w/b/app'], preset: 'plan', memory: 'MEMORY.md', model: 'p/m1',
    threadModel: { provider: 'p', model: 'm1' }, coordinatorModel: { provider: '', model: '' },
    coordinator: { sessionId: 'c1', state: 'idle', live: false },
    threads: [{ sessionId: 's1', task: 'busy task', state: 'working', live: true, branch: 'sensencajo/dot-1', model: 'p/m1', tokens: { used: 1234, window: 128000 } }],
  }
  const posted = []
  const copied = []
  let threadWarning
  const saved = [globalThis.fetch, globalThis.document, Object.getOwnPropertyDescriptor(globalThis, 'navigator')]
  globalThis.document = { activeElement: null }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (text) => { copied.push(text) } } } })
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, defaults: {}, projects: [project] })
    if (init?.method === 'POST') {
      posted.push([url, JSON.parse(init.body)])
      return reply(200, { ok: true, text: 'done', ...(url === '/sensencajo/thread' && threadWarning !== undefined ? { warning: threadWarning } : {}) })
    }
    return reply(404, {})
  }
  try {
    const t = (key) => key
    const props = { ...registered.main.options.inject(), t }
    const Page = registered.main.component
    runtime.render(Page, props)
    await settle()
    let tree = runtime.render(Page, props)
    const head = nodes(tree).find((n) => n.props.className === 'sensencajo-project-head')
    const [line1, line2] = head.children
    for (const expected of ['Dot', 'threadSummary', 'newThread', 'settings']) assert.ok(textOf(line1).includes(expected), expected)
    assert.deepEqual(nodes(line2).filter((n) => n.props.title).map((n) => [textOf(n), n.props.title]), [['a/app', '/w/a/app'], ['b/app', '/w/b/app']],
      'line 2 names each dir by the shortest tail no other dir shares, the full path as a tooltip')
    assert.deepEqual(nodes(line2).filter((n) => n.props.className === 'sensencajo-meta-label').map(textOf), ['metaFolders', 'metaPreset', 'metaModel'])
    for (const expected of ['plan', 'p/m1']) assert.ok(textOf(line2).includes(expected), expected)

    // The coordinator row: a button named Coordinator, a hollow dot when not loaded, no printed id; a click opens the session.
    const rows = () => nodes(tree).filter((n) => n.props.className === 'sensencajo-thread-open')
    assert.equal(rows()[0].props['aria-label'], 'coordinator')
    const dot = nodes(rows()[0]).find((n) => n.props.className === 'sensencajo-dot')
    assert.deepEqual([dot.props['data-live'], dot.props.title], ['false', 'notLoaded'])
    assert.ok(!textOf(tree).includes('c1'))
    rows()[0].props.onClick()
    assert.deepEqual(opened, ['c1'])

    nodes(tree).find((n) => n.props.className === 'sensencajo-toggle').props.onClick()
    tree = runtime.render(Page, props)
    const busy = rows().find((n) => n.props['aria-label'] === 'busy task')
    assert.equal(nodes(busy).find((n) => n.props.className === 'sensencajo-dot').props['data-state'], 'working')
    const busyMeta = nodes(busy).find((n) => n.props.className === 'sensencajo-meta')
    assert.equal(textOf(busyMeta.children[0]), 'working', 'the state leads line 2')
    for (const shown of ['sensencajo/dot-1', 'p/m1', '1.2k / 128k tokens']) assert.ok(textOf(busyMeta).includes(shown), shown)
    busy.props.onClick()
    assert.deepEqual(opened, ['c1', 's1'])
    await nodes(tree).filter((n) => n.props['aria-label'] === 'copyIdOf').at(-1).props.onClick()
    await settle()
    assert.deepEqual(copied, ['s1'], 'Copy ID copies the session id')
    tree = runtime.render(Page, props)
    assert.equal(textOf(nodes(tree).filter((n) => n.props['aria-label'] === 'copyIdOf').at(-1)), 'copied')
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
    await nodes(tree).filter((n) => n.props['aria-label'] === 'copyIdOf').at(-1).props.onClick()
    tree = runtime.render(Page, props)
    assert.equal(textOf(nodes(tree).filter((n) => n.props['aria-label'] === 'copyIdOf').at(-1)), 'copyFailed', 'no clipboard says so')

    // New thread: a dir dropdown for a two-dir project, Start disabled until a task is typed.
    nodes(tree).find((n) => n.type === 'button' && textOf(n) === 'newThread').props.onClick()
    tree = runtime.render(Page, props)
    const start = () => nodes(tree).find((n) => n.props['data-variant'] === 'primary')
    assert.equal(start().props.disabled, true)
    assert.ok(!nodes(nodes(tree).find((n) => n.props.role === 'dialog')).some((n) => n.type === 'h3'), 'no group heading repeats the title')
    assert.deepEqual([pills(tree)[0].props['aria-label'], pills(tree)[0].props.title], ['dirLabel: a/app', '/w/a/app'])
    pills(tree)[0].props.onClick(pillClick)
    tree = runtime.render(Page, props)
    assert.deepEqual(menuItems(tree).map((n) => [textOf(n).trim(), n.props.title]), [['a/app', '/w/a/app'], ['b/app', '/w/b/app']])
    menuItems(tree).find((n) => textOf(n).includes('b/app')).props.onClick()
    tree = runtime.render(Page, props)
    nodes(tree).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'do it' } })
    tree = runtime.render(Page, props)
    await start().props.onClick()
    assert.deepEqual(posted, [['/sensencajo/thread', { projectId: 'dot', dir: '/w/b/app', task: 'do it' }]])
    tree = runtime.render(Page, props)
    assert.equal(nodes(tree).find((n) => n.props.role === 'dialog'), undefined, 'a started thread closes the dialog')
    // Started past a budget (0019 row 6): the dialog stays open on the warning, with Start spent.
    threadWarning = 'over budget: $3.00 of $2.00 today'
    nodes(tree).find((n) => n.type === 'button' && textOf(n) === 'newThread').props.onClick()
    tree = runtime.render(Page, props)
    nodes(tree).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'more' } })
    tree = runtime.render(Page, props)
    await start().props.onClick()
    tree = runtime.render(Page, props)
    assert.equal(textOf(nodes(tree).find((n) => n.props.role === 'alert')), 'savedWithWarning')
    assert.equal(start().props.disabled, true, 'Start is spent')
    nodes(tree).find((n) => n.type === 'button' && textOf(n) === 'cancel').props.onClick()
    tree = runtime.render(Page, props)
    posted.length = 0
    threadWarning = undefined

    // Add project: name and dirs, Add disabled until both are there.
    nodes(tree).find((n) => n.type === 'button' && textOf(n) === 'addProject').props.onClick()
    tree = runtime.render(Page, props)
    assert.equal(start().props.disabled, true)
    nodes(tree).find((n) => n.props['aria-label'] === 'nameLabel').props.onChange({ target: { value: 'New' } })
    tree = runtime.render(Page, props)
    nodes(tree).find((n) => n.props['aria-label'] === 'dirPlaceholder').props.onChange({ target: { value: '/w/new' } })
    tree = runtime.render(Page, props)
    nodes(tree).find((n) => n.type === 'button' && textOf(n) === 'addDir').props.onClick()
    tree = runtime.render(Page, props)

    // Without DSH's renderFactorySlot there is no Browse…; with it, Browse… opens DSH's folder picker (0014 rows 1-3).
    const browse = () => nodes(tree).find((n) => n.type === 'button' && textOf(n).includes('browse'))
    assert.equal(browse(), undefined)
    const factory = []
    const withPicker = {
      ...props, t: (key) => (key === 'pickFailed' ? 'failed: {reason}' : key),
      renderFactorySlot: (name, owner, options) => { factory.push([name, owner, options]); return null },
    }
    const picker = () => factory.at(-1)[1]
    const pick = (act) => { browse().props.onClick(); tree = runtime.render(Page, withPicker); assert.equal(picker().open, true); act(picker()); tree = runtime.render(Page, withPicker) }
    tree = runtime.render(Page, withPicker)
    assert.deepEqual([factory.at(-1)[0], picker().open, picker().busy, factory.at(-1)[2].fallback.type.name], ['directory.browser', false, false, 'NoPicker'])
    pick((p) => p.onPicked('/w/picked'))
    assert.equal(picker().open, false, 'a pick closes the picker')
    pick((p) => p.onPicked('/w/new'))
    assert.deepEqual(nodes(tree).filter((n) => n.props['aria-label']?.startsWith?.('removeDir')).length, 2, 'a listed folder is not added twice')
    pick((p) => p.onCancel())
    assert.equal(picker().open, false)
    pick((p) => p.onError('denied'))
    assert.equal(picker().open, false)
    assert.ok(nodes(tree).some((n) => n.props.role === 'alert' && textOf(n) === 'failed: denied'), 'a failed picker says why')
    pick((p) => p.onPicked('/w/picked'))
    assert.equal(nodes(tree).some((n) => n.props.role === 'alert' && textOf(n) === 'failed: denied'), false, 'the next pick clears it')
    // Escape pressed in DSH's picker, portalled out of this dialog, is the picker's: this dialog stays open.
    const outside = { key: 'Escape', target: {}, currentTarget: { contains: () => false }, preventDefault() {}, stopPropagation() {} }
    nodes(tree).find((n) => n.props.className === 'sensencajo-modal-root').props.onKeyDown(outside)
    tree = runtime.render(Page, withPicker)
    assert.ok(nodes(tree).some((n) => n.props.role === 'dialog'), 'the dialog stays open')
    // A host without a picker: the fallback renders, and Browse… goes away.
    const noPicker = { ...props, renderFactorySlot: (_name, _owner, options) => options.fallback }
    tree = runtime.render(Page, noPicker)
    tree = runtime.render(Page, noPicker)
    assert.equal(browse(), undefined, 'no picker, no Browse…')
    await start().props.onClick()
    assert.deepEqual(posted.at(-1), ['/sensencajo/projects', { name: 'New', dirs: ['/w/new', '/w/picked'] }])
  } finally {
    runtime.unmount()
    globalThis.fetch = saved[0]
    globalThis.document = saved[1]
    if (saved[2]) Object.defineProperty(globalThis, 'navigator', saved[2])
  }
})

test('thread lifecycle: resolve reopens on the next turn; archive goes through DSH and reports what its cleanup did', async () => {
  const root = tmp()
  const repo = tmp()
  const pool = tmp()
  const routes = {}
  const created = []
  const resolvedAgents = []
  const infos = []
  let command
  const archived = []
  const busy = new Set()
  const archiveCalls = []
  const cleanups = new Map()
  const services = {
    logger: { warn: () => {}, info: (m) => infos.push(m) },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    commands: { register: (c) => { command = c; return () => {} } },
    agents: {
      get: () => undefined,
      create: async (options) => {
        created.push(options)
        return { agent: { id: options.sessionId, followup: () => {} }, dispose: async () => {} }
      },
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) },
    sessionController: { resolveAgent: async (id) => { resolvedAgents.push(id); return { agent: { followup: () => {} } } } },
    worktrees: {
      create: async (_agent, { name }) => {
        const path = join(pool, name.replace('/', '-'))
        execFileSync('git', ['init', '-q', path])
        return { path, branch: name, baseCommit: 'a'.repeat(40), repositoryRoot: repo }
      },
      cleanupOf: async (id, revision) => {
        const c = cleanups.get(id)
        if (c === undefined) return null
        return revision === null ? { revision: 1, status: 'scheduled' } : c()
      },
    },
    workspaceRegistry: {
      get archivedSessionIds() { return archived },
      archiveSession: async (id, options) => {
        archiveCalls.push([id, options])
        if (busy.has(id) && options.stopActivity !== true) {
          throw Object.assign(new Error(`cannot archive session '${id}'`), { activity: [{ kind: 'turn' }, { kind: 'job' }, { kind: 'turn' }] })
        }
        if (!archived.includes(id)) archived.push(id)
      },
    },
  }
  const ctx = fakeCtx(services)
  ctx.logger = services.logger
  apply(ctx, { root, maxOpenThreads: 8 })
  const run = (raw) => command.handler({ agent: { id: 'user' }, rawInput: raw })
  const post = async (path, body, owner = true, type = 'application/json') => {
    const req = { method: 'POST', headers: { 'content-type': type }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: owner ? 'owner' : 'guest' } })
    return [res.status, res.body]
  }
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects[0]
  const threadState = async (id) => (await state()).threads.find((t) => t.sessionId === id)

  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  for (let i = 1; i <= 7; i++) assert.equal((await run(`thread dot task ${i}`)).kind, 'success')
  const [a, b, c, d, e, f, g] = created.map((o) => o.sessionId)
  const worktree = (id) => join(pool, `sensencajo-dot-${created.findIndex((o) => o.sessionId === id) + 1}`)

  // Resolve is a stored label; the thread's next turn start clears it.
  assert.deepEqual(await run(`thread resolve ${a}`), { kind: 'success', text: `thread ${a} resolved; it reopens when it starts a new turn` })
  assert.equal((await threadState(a)).state, 'resolved')
  await ctx.listeners['session/event']({ id: a }, { type: 'turn/start', data: { turn: 1 } })
  assert.equal((await threadState(a)).state, 'idle')
  services.agents.get = (id) => (id === a ? { status: 'running', model: { current: () => undefined } } : undefined)
  assert.deepEqual(await run(`thread resolve ${a}`), { kind: 'error', text: `sensencajo: thread ${a} is working; resolve it once its turn ends` })
  services.agents.get = () => undefined

  // Only threads can be closed.
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = created.at(-1).sessionId
  assert.deepEqual(await run(`thread archive ${hub}`), { kind: 'error', text: `sensencajo: session ${hub} is a coordinator, not a thread` })
  assert.deepEqual(await run('thread resolve nope'), { kind: 'error', text: 'sensencajo: unknown thread nope' })
  const registry = services.workspaceRegistry
  delete services.workspaceRegistry
  assert.deepEqual(await run(`thread archive ${a}`), { kind: 'error', text: 'sensencajo: archiving a thread needs the workspaceRegistry service' })
  services.workspaceRegistry = registry

  // A busy thread is refused unless stop is asked for; then DSH stops it first.
  busy.add(b)
  writeFileSync(join(worktree(b), 'draft.txt'), 'wip')
  cleanups.set(b, async () => ({ revision: 1, status: 'retained' }))
  assert.deepEqual(await run(`thread archive ${b}`), { kind: 'error', text: `sensencajo: thread ${b} is still working (turn, job); add stop to stop it and archive` })
  assert.ok(!archived.includes(b))
  assert.deepEqual(await run(`thread archive ${b} stop`), { kind: 'success', text: `thread ${b} archived; worktree kept at ${worktree(b)}; it has uncommitted changes` })
  assert.deepEqual(archiveCalls.at(-1), [b, { stopActivity: true }])

  // What DSH's cleanup did, with the reason a worktree was kept.
  cleanups.set(a, async () => { rmSync(worktree(a), { recursive: true, force: true }); return { revision: 1, status: 'removed' } })
  cleanups.set(c, async () => ({ revision: 1, status: 'retained' }))
  cleanups.set(d, async () => ({ revision: 1, status: 'failed' }))
  cleanups.set(f, async () => { rmSync(worktree(f), { recursive: true }); return { revision: 1, status: 'retained' } })
  assert.equal((await run(`thread archive ${a}`)).text, `thread ${a} archived; worktree removed`)
  assert.deepEqual(archiveCalls.at(-1), [a, {}], 'no stopActivity unless asked')
  assert.equal((await run(`thread archive ${c}`)).text, `thread ${c} archived; worktree kept at ${worktree(c)}; it has no uncommitted changes; DSH kept it for another reason, such as another session using it or a locked worktree`)
  assert.equal((await run(`thread archive ${d}`)).text, `thread ${d} archived; worktree cleanup failed; branch sensencajo/dot-4 kept`)
  assert.equal((await run(`thread archive ${e}`)).text, `thread ${e} archived; worktree kept at ${worktree(e)}; DSH did not try to remove it (retainOnArchive is on, or archive cleanup is unavailable)`)
  assert.equal((await run(`thread archive ${a}`)).text, `thread ${a} was already archived; worktree removed`)
  assert.equal(archiveCalls.filter(([id]) => id === a).length, 1, 'an archived thread is not archived again')
  assert.equal((await run(`thread archive ${f}`)).text, `thread ${f} archived; worktree kept at ${worktree(f)}; its status could not be read`)

  // Routes: owner only, JSON only, shape-checked; a cleanup that outlasts 10 s is reported as still running.
  for (const path of ['/sensencajo/thread/resolve', '/sensencajo/thread/archive']) {
    assert.equal(routes[path].auth, 'required', path)
    assert.equal((await post(path, { sessionId: g }, true, 'text/plain'))[0], 415, path)
    assert.equal((await post(path, { sessionId: g }, false))[0], 403, path)
  }
  assert.deepEqual(await post('/sensencajo/thread/resolve', { id: g }), [400, { error: 'body must be { sessionId }' }])
  assert.deepEqual(await post('/sensencajo/thread/archive', { sessionId: g, stop: 'yes' }), [400, { error: 'body must be { sessionId, stop? }' }])
  assert.deepEqual(await post('/sensencajo/thread/resolve', { sessionId: g }), [200, { ok: true, text: `thread ${g} resolved; it reopens when it starts a new turn` }])
  cleanups.set(g, () => new Promise(() => {}))
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const pending = post('/sensencajo/thread/archive', { sessionId: g, stop: false })
    for (let i = 0; i < 20; i++) await new Promise(setImmediate)
    mock.timers.tick(10_000)
    assert.deepEqual(await pending, [200, { ok: true, text: `thread ${g} archived; worktree cleanup still running` }])
  } finally {
    mock.timers.reset()
  }

  // Archived is read from DSH's set, so DSH's own Unarchive reopens a thread; the disk says whether the worktree was kept.
  const shown = await state()
  const by = Object.fromEntries(shown.threads.map((t) => [t.sessionId, t]))
  assert.deepEqual([by[a].state, by[a].worktreeKept, by[b].state, by[b].worktreeKept], ['archived', false, 'archived', true])
  assert.equal(by[g].state, 'archived', 'archived wins over resolved')
  archived.splice(archived.indexOf(c), 1)
  assert.deepEqual([(await threadState(c)).state, (await threadState(c)).worktreeKept], ['idle', undefined])

  // An archived coordinator is skipped like a missing one, logged once.
  archived.push(hub)
  await ctx.listeners['session/event']({ id: c }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  await ctx.listeners['session/event']({ id: c }, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
  await wait(0)
  assert.deepEqual(resolvedAgents, [])
  assert.deepEqual(infos.filter((m) => /archived coordinator/.test(m)), ['sensencajo: dot has an archived coordinator; thread reports are skipped'])
  ctx.dispose()
  const saved = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads
  assert.deepEqual([saved[a].state, saved[g].state, saved[b].state], [undefined, 'resolved', undefined], 'only resolved is stored; archived is not')
  assert.ok(saved[b].worktree, 'an archived thread keeps its record')
})

test('panel: Resolve and Archive on thread rows, a confirm dialog that reports what the cleanup did, and archived rows say whether the worktree was kept', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  const ctx = {
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
    uiWorkspace: { openSession: () => {} },
  }
  mod.factory(() => runtime.React).apply(ctx)
  const thread = (sessionId, task, state, extra = {}) => ({ sessionId, task, state, live: true, branch: `sensencajo/${sessionId}`, ...extra })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/dot'], preset: '', memory: 'MEMORY.md', threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' },
    coordinator: { sessionId: 'c1', state: 'idle', live: true },
    threads: [
      thread('s1', 'busy', 'working'), thread('s2', 'quiet', 'idle'), thread('s3', 'done', 'resolved'),
      thread('s4', 'dirty', 'archived', { worktreeKept: true, worktree: '/w/s4' }), thread('s5', 'clean', 'archived', { worktreeKept: false }),
    ],
  }
  const posted = []
  let refuse = false
  const saved = [globalThis.fetch, globalThis.document]
  globalThis.document = { activeElement: null }
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, defaults: {}, projects: [project] })
    posted.push([url, JSON.parse(init.body)])
    if (refuse) return reply(400, { error: refuse })
    // The archive lands: the next poll shows the thread archived, so its row loses its actions.
    if (url === '/sensencajo/thread/archive') project.threads.find((x) => x.sessionId === JSON.parse(init.body).sessionId).state = 'archived'
    return reply(200, { ok: true, text: 'thread archived; worktree kept at /w/x; it has uncommitted changes' })
  }
  try {
    const texts = {
      resolveOf: 'Resolve {task}', archiveOf: 'Archive {task}', resolveFailed: 'Not resolved: {reason}',
      archiveConfirm: 'Archive {task}? branch {branch} kept', resolvedList: 'Resolved ({count})', keptList: 'Kept ({count})',
    }
    const t = (key) => texts[key] ?? key
    const props = { ...registered.main.options.inject(), t }
    const Page = registered.main.component
    runtime.render(Page, props)
    await settle()
    let tree = runtime.render(Page, props)
    for (const toggle of nodes(tree).filter((n) => n.props.className === 'sensencajo-toggle')) toggle.props.onClick()
    tree = runtime.render(Page, props)
    const labels = () => nodes(tree).map((n) => n.props['aria-label']).filter((l) => /^(Resolve|Archive) /.test(l ?? ''))
    assert.deepEqual(labels(), ['Archive busy', 'Resolve quiet', 'Archive quiet', 'Archive done'],
      'no actions on the coordinator or archived rows; no Resolve while working or once resolved')
    const metaOf = (task) => textOf(nodes(nodes(tree).find((n) => n.props['aria-label'] === task)).find((n) => n.props.className === 'sensencajo-meta'))
    assert.ok(metaOf('dirty').startsWith('archived worktreeKept /w/s4 sensencajo/s4'), metaOf('dirty'))
    assert.equal(nodes(tree).find((n) => n.props['aria-label'] === 'clean'), undefined, 'an archived thread whose worktree is gone leaves the card')
    assert.deepEqual(nodes(tree).filter((n) => n.props.className === 'sensencajo-toggle').map(textOf), ['threadList', 'Resolved (1)', 'Kept (1)'])

    // Resolve posts the session id; a refusal shows on the row.
    const click = async (label) => { await nodes(tree).find((n) => n.props['aria-label'] === label).props.onClick(); await settle(); tree = runtime.render(Page, props) }
    await click('Resolve quiet')
    assert.deepEqual(posted.at(-1), ['/sensencajo/thread/resolve', { sessionId: 's2' }])
    refuse = 'thread s2 is working; resolve it once its turn ends'
    await click('Resolve quiet')
    assert.equal(textOf(nodes(tree).find((n) => n.props.role === 'alert')), 'Not resolved: thread s2 is working; resolve it once its turn ends')
    refuse = false

    // Archive a working thread: the confirm text, Stop and archive, then the host's report with a Close button.
    await click('Archive busy')
    const dialog = () => nodes(tree).find((n) => n.props.role === 'dialog')
    assert.ok(textOf(dialog()).includes('Archive busy? branch sensencajo/s1 kept'))
    const buttons = () => nodes(dialog()).filter((n) => n.type === 'button' && n.props.className !== 'sensencajo-modal-close').map(textOf)
    assert.deepEqual(buttons(), ['cancel', 'stopAndArchive', 'archive'])
    await nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'stopAndArchive').props.onClick()
    await settle()
    tree = runtime.render(Page, props)
    await settle()
    tree = runtime.render(Page, props)
    assert.deepEqual(posted.at(-1), ['/sensencajo/thread/archive', { sessionId: 's1', stop: true }])
    assert.ok(!labels().includes('Archive busy'), 'the reload shows the thread archived, without actions')
    assert.equal(textOf(nodes(dialog()).find((n) => n.props.role === 'status')), 'thread archived; worktree kept at /w/x; it has uncommitted changes', 'the report outlives the row\'s actions')
    assert.deepEqual(buttons(), ['done'])
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'done').props.onClick()
    tree = runtime.render(Page, props)
    assert.equal(dialog(), undefined)

    // An idle thread has no Stop and archive until DSH refuses it (a job or schedule the panel cannot see); Archive asks DSH not to stop anything.
    await click('Archive quiet')
    assert.deepEqual(buttons(), ['cancel', 'archive'])
    refuse = 'thread s2 is still working (job); add stop to stop it and archive'
    await nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'archive').props.onClick()
    tree = runtime.render(Page, props)
    assert.deepEqual(posted.at(-1), ['/sensencajo/thread/archive', { sessionId: 's2', stop: false }])
    assert.deepEqual(buttons(), ['cancel', 'stopAndArchive', 'archive'], 'a refusal offers the stop')
  } finally {
    runtime.unmount()
    globalThis.fetch = saved[0]
    globalThis.document = saved[1]
  }
})

test('worker routing: the spawn tool takes a preset and a model per thread, checked like the project values', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const created = []
  const registered = []
  let presetIds = ['implement', 'review-loop']
  const mounted = []
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        created.push(options)
        const agent = {
          id: options.sessionId, followup: () => {}, session: { id: options.sessionId, header: {} },
          model: { select: (selection) => { options.recorded = selection } },
          ctx: { effect: (fn) => fn(), tools: { register: (tool) => { registered.push([options.sessionId, tool]); return () => { tool.gone = true } }, restrict: () => () => {} } },
        }
        await options.setup?.({}, agent)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: () => undefined,
    },
    agentPresets: {
      list: async () => [...presetIds.map((id) => ({ id, description: `${id} work` })), { id: 'gone', broken: 'missing file' }],
      resolve: async (id) => { if (id !== undefined && !presetIds.includes(id)) throw new Error(`Unknown agent preset: ${id}`); return { id: id ?? 'default' } },
      mount: async (_ctx, id) => { mounted.push(id) },
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'cheap' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'cheap', reasoning: { efforts: catalogEfforts.map((id) => ({ id })) } }, { id: 'strong', reasoning: { efforts: catalogEfforts.map((id) => ({ id })), defaultEffort: 'high' } }] }] }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }) },
  }
  let catalogEfforts = []
  const ctx = fakeCtx(services)
  apply(ctx, { root, maxOpenThreads: 8 })
  await wait(0)
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo} preset=implement`)).kind, 'success')
  { const r = await run('project coordinator dot'); assert.equal(r.kind, 'success', r.text) }
  const hub = created.at(-1).sessionId
  const tool = () => registered.filter(([id, t]) => id === hub && t.name === 'sensencajo_spawn_thread' && !t.gone).at(-1)[1]
  assert.deepEqual(tool().parameters.properties.preset.enum, ['implement', 'review-loop'], 'the enum is the roster, broken presets left out')
  assert.deepEqual(tool().parameters.required, ['task'])
  await assert.rejects(tool().execute({ task: 'x' }, { agent: { id: hub } }), /^Error: dir must be one of: /, 'dir is needed unless escalating')
  assert.match(tool().description, /\nPresets a thread can run on:\n- implement — implement work\n- review-loop — review-loop work$/, 'one line per preset, from the registry')
  const spawn = (args) => tool().execute({ dir: repo, task: 'x', ...args }, { agent: { id: hub } })

  // No routing argument: the project's preset and the default model, as before.
  await spawn({})
  assert.equal(created.at(-1).meta.agentPreset, 'implement')
  assert.equal(created.at(-1).agentOptions.model, 'cheap', 'the project model inherits the default')
  assert.equal(created.at(-1).recorded, undefined, 'a session on the default model records no selection, so it follows the default')

  // Routed: this thread on review-loop and the strong model; the project keeps its values.
  await spawn({ preset: 'review-loop', provider: 'p', model: 'strong' })
  assert.equal(created.at(-1).meta.agentPreset, 'review-loop')
  assert.equal(mounted.at(-1), 'review-loop', 'the routed preset is the one mounted')
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'strong', reasoningEffort: undefined })
  assert.deepEqual(created.at(-1).recorded, { provider: 'p', model: 'strong', reasoningEffort: undefined }, 'a routed model is recorded in the session, where DSH\'s picker reads it')
  assert.match((await run('project list')).text, /preset=implement model=inherit$/, 'routing never edits the project')
  await spawn({ preset: 'review-loop', provider: '', model: '' })
  assert.equal(created.at(-1).agentOptions.model, 'cheap', 'empty provider and model are unset')

  // The slash command routes the same way, and its refusals name 'thread'.
  assert.equal((await run('thread dot preset=review-loop provider=p model=strong check the diff')).kind, 'success')
  assert.deepEqual([created.at(-1).meta.agentPreset, created.at(-1).agentOptions.model], ['review-loop', 'strong'])
  assert.deepEqual(await run('thread dot provider=p model=huge x'), { kind: 'error', text: 'sensencajo: thread model override rejected: unknown model "huge" for provider "p"; available: cheap, strong' })

  // Effort (0020 rows 1, 3): alone on the default model, fixed at spawn; alone on the project's model; with a routed model.
  catalogEfforts = ['high', 'max']
  await spawn({ effort: 'max' })
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'cheap', reasoningEffort: 'max' }, 'the default model, fixed with the effort')
  assert.deepEqual(created.at(-1).recorded, { provider: 'p', model: 'cheap', reasoningEffort: 'max' })
  await spawn({ provider: 'p', model: 'strong', effort: 'high' })
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'strong', reasoningEffort: 'high' })
  assert.equal((await run('thread dot effort=high check it')).kind, 'success')
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'cheap', reasoningEffort: 'high' })
  const selections = () => Object.values(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads).map((t) => t.selection)
  await wait(300)
  assert.deepEqual(selections().slice(0, 1).concat(selections().slice(-3)), [
    { provider: 'p', model: 'cheap', reasoningEffort: '' },
    { provider: 'p', model: 'cheap', reasoningEffort: 'max' }, { provider: 'p', model: 'strong', reasoningEffort: 'high' }, { provider: 'p', model: 'cheap', reasoningEffort: 'high' },
  ], 'each thread keeps what it starts on, the default read at spawn included')
  await assert.rejects(spawn({ effort: 'huge' }), /^Error: sensencajo_spawn_thread model override rejected: unknown reasoning effort "huge" for p\/cheap; available: high, max$/)
  await assert.rejects(spawn({ effort: 3 }), /^Error: effort must be a string$/)
  assert.equal((await spawn({ effort: '' })).includes('started'), true, 'an empty effort is unset')
  assert.equal(created.at(-1).recorded, undefined, 'and the thread follows the default again')
  assert.equal(tool().parameters.properties.effort.type, 'string')
  for (const { sessionId } of created.slice(-4)) assert.equal((await run(`thread resolve ${sessionId}`)).kind, 'success')
  // Alone on a project that names its model, the effort applies to that model.
  const other = tmp()
  assert.equal((await run(`project add Two ${other} provider=p model=strong`)).kind, 'success')
  assert.equal((await run('thread two effort=max x')).kind, 'success')
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'strong', reasoningEffort: 'max' })
  // With no default model to fix, effort alone is refused before any session.
  const defaults = services.agentDefaultModel
  services.agentDefaultModel = undefined
  const count = created.length
  await assert.rejects(spawn({ effort: 'max' }), /^Error: effort needs a model, and DSH's default model is unavailable; name provider and model too$/)
  assert.equal(created.length, count)
  services.agentDefaultModel = defaults

  // Refusals happen before any session or thread exists.
  const before = created.length
  await assert.rejects(spawn({ provider: 'p' }), /provider and model go together; model is missing/)
  await assert.rejects(spawn({ model: 'strong' }), /provider and model go together; provider is missing/)
  await assert.rejects(spawn({ provider: 'p', model: 'huge' }), /sensencajo_spawn_thread model override rejected: unknown model "huge"/)
  presetIds = ['implement']
  await assert.rejects(spawn({ preset: 'review-loop' }), /sensencajo_spawn_thread preset rejected: Unknown agent preset: review-loop/)
  presetIds = []
  await assert.rejects(spawn({ provider: 'p', model: 'strong' }), /^Error: Unknown agent preset: implement$/, 'the project\'s own preset keeps the registry\'s wording')
  presetIds = ['implement']
  assert.equal(created.length, before, 'no session was created')
  assert.equal((await run(`thread dot again`)).text.match(/sensencajo\/dot-(\d+)/)[1], '9', 'no thread record was reserved: the next branch number follows the eight spawned')
  // The reply names the model and effort it got, an empty effort as the model's declared default (0020 rows 12, 13).
  assert.match(await spawn({ provider: 'p', model: 'strong' }), / \(base e{12}\) on p\/strong · high$/)
  assert.match(await spawn({}), / on p\/cheap · default$/, 'no declared default reads default')

  // A roster that changes by the next load swaps the tool; without a registry there is no preset to name.
  services.agentPresets = undefined
  await ctx.listeners['agent/disposed']({ agent: { id: hub } })
  const agent = { id: hub, session: { id: hub, header: {} }, ctx: { effect: (fn) => fn(), tools: { register: (t) => { registered.push([hub, t]); return () => { t.gone = true } } } } }
  presetIds = ['plan']
  services.agentPresets = { list: async () => [{ id: 'plan' }], resolve: async (id) => ({ id }), mount: async () => {} }
  const mark = registered.length
  await ctx.listeners['agent/created']({ agent, source: 'startup' })
  await wait(0)
  const enums = registered.slice(mark).filter(([, t]) => t.name === 'sensencajo_spawn_thread').map(([, t]) => [t.parameters.properties.preset.enum, Boolean(t.gone)])
  assert.deepEqual(enums, [[['implement', 'review-loop'], true], [['plan'], false]], 'registered at once from the cached roster, then swapped for the fresh one')
  assert.match(tool().description, /\nPresets a thread can run on:\n- plan$/, 'a preset the registry gives no description is listed by its id')
  services.agentPresets = undefined
  await ctx.listeners['agent/disposed']({ agent: { id: hub } })
  await ctx.listeners['agent/created']({ agent, source: 'startup' })
  await wait(0)
  assert.equal(tool().parameters.properties.preset, undefined)
  assert.doesNotMatch(tool().description, /Presets a thread can run on/, 'no roster, no preset section')
  await assert.rejects(spawn({ preset: 'plan' }), /sensencajo_spawn_thread sets preset "plan", but no preset registry is available/)
})

test('workspaces: sessions sensencajo creates join DSH\'s workspace at their project home, and earlier ones join at start', async () => {
  const root = tmp()
  const repo = tmp()
  const repo2 = tmp()
  // The home of project Three, whose workspace DSH refuses.
  const refused = join(root, 'projects', 'three')
  let command
  const created = []
  const routes = {}
  // Every registry call and every first message, in order.
  const calls = []
  const base = () => ({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: {
      create: async (options) => {
        created.push(options)
        const agent = { id: options.sessionId, followup: () => calls.push(['followup', options.sessionId]), session: { id: options.sessionId, header: {} }, ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } } }
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: () => undefined,
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }) },
  })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })

  // Before 0010: no registry, so nothing is attached and nothing fails.
  let ctx = fakeCtx(base())
  apply(ctx, { root })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = created.at(-1).sessionId
  assert.equal((await run('thread dot early work')).kind, 'success')
  const early = created.at(-1).sessionId
  ctx.dispose()
  const file = join(root, 'store.json')
  const stored = JSON.parse(readFileSync(file, 'utf8'))
  stored.threads['session-gone'] = { projectId: 'dot', dir: repo, branch: 'sensencajo/dot-9', task: 'deleted', createdAt: 1 }
  writeFileSync(file, JSON.stringify(stored))

  // A registry that records every call, refuses one folder and one pin, and knows no 'session-gone'.
  calls.length = 0
  const workspaces = new Map()
  const failAttach = new Set()
  const failPin = new Set()
  const workspaceRegistry = {
    archivedSessionIds: [],
    list: () => [...workspaces.values()],
    pinSession: async (id) => {
      calls.push(['pin', id])
      if (failPin.has(id)) throw new Error(`session '${id}' is archived`)
    },
    create: async (path) => {
      calls.push(['create', path])
      if (path === refused) throw new Error('not a directory')
      if (!workspaces.has(path)) {
        const ws = {
          path, sessionIds: [],
          attachSession: async (id) => {
            calls.push(['attach', path, id])
            if (id === 'session-gone') throw new Error(`cannot validate session '${id}': session persistence holds no such session`)
            if (failAttach.has(id)) throw new Error('its cwd resolves elsewhere')
            ws.sessionIds.push(id)
          },
        }
        workspaces.set(path, ws)
      }
      return workspaces.get(path)
    },
  }
  // The early thread already sits in a workspace: the backfill leaves it alone.
  workspaces.set('/elsewhere', { path: '/elsewhere', sessionIds: [early], attachSession: async () => { throw new Error('not called') } })
  // DSH's stored headers: 'session-gone' has none, as after its history was deleted.
  const sessionPersistence = { stat: async (id) => ([hub, early].includes(id) ? { header: { id, cwd: repo } } : undefined) }
  const warnings = []
  ctx = fakeCtx({ ...base(), workspaceRegistry, sessionPersistence })
  ctx.logger.warn = (m) => warnings.push(m)
  apply(ctx, { root })
  await wait(0)
  assert.deepEqual(calls, [['create', repo], ['attach', repo, hub]],
    'at start, only the unattached coordinator joins, at its stored folder; the attached thread and the deleted session are left alone')
  assert.deepEqual(warnings, [])

  // project add makes the project home and DSH's workspace there, and none at its folders (0013 rows 2-3).
  calls.length = 0
  const home2 = join(root, 'projects', 'two')
  const added = await run(`project add Two ${repo2}`)
  assert.equal(added.kind, 'success')
  assert.ok(statSync(home2).isDirectory(), 'the home folder exists')
  assert.deepEqual(calls, [['create', home2]])
  // A home workspace DSH refuses is named in the reply's warning, which the panel shows; the project is still stored.
  const addReq = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ name: 'Three', dirs: [repo2] })) } }
  const addRes = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
  await routes['/sensencajo/projects'].handler(addReq, addRes, { principal: { kind: 'owner' } })
  assert.equal(addRes.status, 200)
  assert.equal(addRes.body.warning, `DSH workspace for ${refused} not created: not a directory`)
  assert.match((await run('project list')).text, /^three /m)

  // A new thread and a new coordinator join the workspace at the project home, whatever folder the thread works on.
  calls.length = 0
  assert.equal((await run(`thread two dir=${repo2} later work`)).kind, 'success')
  const later = created.at(-1).sessionId
  assert.equal((await run('project coordinator two')).kind, 'success')
  const hub2 = created.at(-1).sessionId
  assert.deepEqual(calls, [
    ['create', home2], ['attach', home2, later], ['followup', later],
    ['create', home2], ['attach', home2, hub2], ['pin', hub2], ['followup', hub2],
  ], 'the coordinator is pinned once in its workspace, before its brief; a thread is never pinned (0013 row 9)')
  assert.ok(workspaces.get(home2).sessionIds.includes(later) && workspaces.get(home2).sessionIds.includes(hub2))

  // A refused pin is logged and the coordinator still starts (0013 row 9).
  ctx.agents.create = async (options) => { failPin.add(options.sessionId); return base().agents.create(options) }
  const unpinned = await run('project coordinator three')
  assert.equal(unpinned.kind, 'success', unpinned.text)
  assert.match(warnings.at(-1), /^sensencajo: coordinator session-\S+ not pinned: session '\S+' is archived$/)
  ctx.agents.create = base().agents.create

  // An attach failure is logged and the spawn still succeeds.
  const realCreate = base().agents.create
  ctx.agents.create = async (options) => { failAttach.add(options.sessionId); return realCreate(options) }
  const spawned = await run('thread dot fails to join')
  assert.equal(spawned.kind, 'success', spawned.text)
  assert.match(warnings.at(-1), /^sensencajo: session session-\S+ did not join the DSH workspace at .*: its cwd resolves elsewhere$/)

  // Two adds of one name at once: one is stored, the other refused, though both waited on the home folder.
  const both = await Promise.all([run(`project add Five ${repo2}`), run(`project add Five ${repo2}`)])
  assert.deepEqual(both.map((r) => r.kind).sort(), ['error', 'success'])
  assert.match(both.find((r) => r.kind === 'error').text, /project five already exists/)
  // A folder inside sensencajo's project homes is not a project folder (0013 §5.5).
  assert.match((await run(`project add Six ${home2}`)).text, /not a project folder: .* is inside sensencajo's data folder/)

  // A home folder that cannot be made fails the add, and nothing is stored (0013 row 2).
  writeFileSync(join(root, 'projects', 'four'), 'in the way')
  const blocked = await run(`project add Four ${repo2}`)
  assert.equal(blocked.kind, 'error')
  assert.match(blocked.text, new RegExp(`project four home folder ${join(root, 'projects', 'four')} not created: `))
  assert.doesNotMatch((await run('project list')).text, /^four /m)

  // The Settings modal adding a folder creates no workspace (0013 row 3).
  calls.length = 0
  const repo3 = tmp()
  const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ id: 'dot', changes: { dirs: [repo, repo3] } })) } }
  const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
  await routes['/sensencajo/project'].handler(req, res, { principal: { kind: 'owner' } })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.deepEqual(calls, [])
  assert.equal(res.body.warning, undefined)
  ctx.dispose()
})

test('project lifecycle: archive archives its sessions one by one, refuses new work, unarchives its coordinator; delete forgets the project and its threads', async () => {
  assert.deepEqual(parseCommand('project archive dot'), { action: 'project-archive', id: 'dot', archived: true, stop: false })
  assert.deepEqual(parseCommand('project archive dot stop'), { action: 'project-archive', id: 'dot', archived: true, stop: true })
  assert.deepEqual(parseCommand('project unarchive dot'), { action: 'project-archive', id: 'dot', archived: false, stop: false })
  assert.equal(parseCommand('project unarchive dot stop').error, 'project unarchive takes one project id')
  assert.equal(parseCommand('project archive dot now').error, 'project archive takes one project id and an optional stop')

  const root = tmp()
  const repo = tmp()
  let command
  const created = []
  const routes = {}
  const archivedSessionIds = []
  const archiveCalls = []
  const unarchived = []
  const pinned = []
  let busy
  let deleted
  const denied = []
  const workspaceRegistry = {
    get archivedSessionIds() { return archivedSessionIds },
    list: () => [],
    pinSession: async (id) => { pinned.push(id) },
    get pinnedSessionIds() { return pinned },
    create: async () => ({ attachSession: async () => {} }),
    archiveSession: async (id, options) => {
      archiveCalls.push([id, options])
      if (id === deleted) throw Object.assign(new Error(`unknown session ${id}`), { name: 'WorkspaceUnknownSessionError' })
      if (id === busy && !options.stopActivity) throw Object.assign(new Error('busy'), { activity: [{ kind: 'turn' }] })
      archivedSessionIds.push(id)
      // DSH's archive drops the pin.
      if (pinned.includes(id)) pinned.splice(pinned.indexOf(id), 1)
    },
    unarchiveSession: async (id) => { unarchived.push(id); archivedSessionIds.splice(archivedSessionIds.indexOf(id), 1) },
    archiveAllSessions: async () => { throw new Error('row 1: never called') },
  }
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: {
      create: async (options) => {
        created.push(options)
        const agent = { id: options.sessionId, followup: () => {}, session: { id: options.sessionId, header: {} }, ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } } }
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: () => undefined,
    },
    tools: {},
    // DSH refuses a branch that already exists, as dsh-experimental-worktree does.
    worktrees: {
      create: async (_a, { name }) => {
        if (branches.has(name)) throw new Error(`worktree branch already exists: ${name}`)
        branches.add(name)
        return { path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }
      },
      cleanupOf: async () => null,
    },
    workspaceRegistry,
  }
  const branches = new Set()
  const ctx = fakeCtx(services)
  apply(ctx, { root })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const ok = async (rawInput) => { const r = await run(rawInput); assert.equal(r.kind, 'success', r.text); return r.text }
  await ok(`project add Dot ${repo}`)
  await ok('project coordinator dot')
  const hub = created.at(-1).sessionId
  await ok('thread dot first')
  const t1 = created.at(-1).sessionId
  await ok('thread dot second')
  const t2 = created.at(-1).sessionId

  // The second thread is working: the first is archived, then the refusal names what to do; the project stays open.
  busy = t2
  assert.deepEqual(await run('project archive dot'), { kind: 'error', text: `sensencajo: project dot not archived: thread ${t2} is still working (turn); add stop to stop it and archive; 1 of its sessions were archived before it` })
  assert.match(await ok('thread dot still open'), /^thread session-/)
  const t3 = created.at(-1).sessionId
  archiveCalls.length = 0
  deleted = t3
  assert.equal(await ok('project archive dot stop'), 'project dot archived; 2 sessions archived in DSH; 1 no longer in DSH')
  assert.deepEqual(archiveCalls, [[t2, { stopActivity: true }], [t3, { stopActivity: true }], [hub, { stopActivity: true }]],
    'threads not yet archived, then the coordinator, one by one; a session deleted in DSH is skipped; never archiveAllSessions')
  assert.match(await ok('project list'), /^dot .*  archived$/m)
  assert.ok(![t1].some((id) => archiveCalls.some(([x]) => x === id)), 'an archived session is not archived again')

  // An archived project starts nothing new and says so.
  assert.deepEqual(await run('thread dot more'), { kind: 'error', text: 'sensencajo: project dot is archived; unarchive it first' })
  assert.deepEqual(await run('project coordinator dot'), { kind: 'error', text: 'sensencajo: project dot is archived; unarchive it first' })
  assert.equal(await ok('project archive dot'), 'project dot was already archived')
  const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()).projects
  assert.match((await state())[0].archivedAt, /^\d{4}-\d\d-\d\dT/)

  // Unarchive brings the coordinator back; the threads stay archived.
  assert.deepEqual(pinned, [], 'archiving dropped the coordinator\'s pin')
  assert.equal(await ok('project unarchive dot'), 'project dot unarchived, and its coordinator with it')
  assert.deepEqual(unarchived, [hub])
  assert.deepEqual(pinned, [hub], 'the coordinator, pinned when archived, is pinned again (0013 row 10)')
  assert.equal((await state())[0].archivedAt, undefined)
  assert.equal(await ok('project unarchive dot'), 'project dot is not archived')
  assert.match(await ok('thread dot after'), /sensencajo\/dot-4 /, 'an unarchived project starts threads again')
  // A coordinator the owner unpinned stays unpinned through archive and unarchive (0013 row 11).
  pinned.length = 0
  assert.match(await ok('project archive dot'), /^project dot archived;/)
  assert.equal(await ok('project unarchive dot'), 'project dot unarchived, and its coordinator with it')
  assert.deepEqual(pinned, [], 'the owner\'s unpin stands')

  // The routes: archive takes { projectId, archived, stop? }; delete takes { projectId }.
  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return [res.status, res.body]
  }
  assert.deepEqual(await post('/sensencajo/project/archive', { projectId: 'dot' }), [400, { error: 'body must be { projectId, archived, stop? }' }])
  assert.deepEqual(await post('/sensencajo/project/delete', {}), [400, { error: 'body must be { projectId }' }])

  // Delete from the panel and from the command forget the project and its threads.
  await ok(`project add Two ${repo}`)
  assert.deepEqual(await post('/sensencajo/project/delete', { projectId: 'two' }),
    [200, { ok: true, text: 'project two removed; its sessions, worktrees, branches, memory file and DSH workspaces are kept' }])
  assert.equal(await ok('project rm dot'), 'project dot removed; its sessions, worktrees, branches, memory file and DSH workspaces are kept')
  assert.equal(await ok('project list'), 'no projects')

  // Re-added under the same id: no threads shown, and branch numbers go on, since the old branches are kept.
  await ok(`project add Dot ${repo}`)
  assert.deepEqual((await state())[0].threads, [])
  assert.match(await ok('thread dot fresh'), /sensencajo\/dot-5 /)

  // A deleted project's thread, resumed, is still denied session_send_message (0002 row 1), and reports to no one.
  const restrict = (rule) => { denied.push(rule); return () => {} }
  await ctx.listeners['agent/disposed']({ agent: { id: t1 } })
  await ctx.listeners['agent/created']({ agent: { id: t1, session: { id: t1, header: {} }, ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict } } }, source: 'resume' })
  assert.deepEqual(denied, [{ deny: ['session_send_message'] }])
  ctx.dispose()
})

test('panel: Archive, Unarchive and Delete from the Settings modal, and archived projects in a collapsed section', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  const ctx = {
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
    uiWorkspace: { openSession: () => {} },
  }
  mod.factory(() => runtime.React).apply(ctx)
  const base = { dirs: ['/w/dot'], preset: '', memory: 'MEMORY.md', threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' } }
  const projects = [
    { ...base, id: 'dot', name: 'Dot', threads: [{ sessionId: 's1', task: 'busy', state: 'working', live: true, branch: 'b1' }] },
    { ...base, id: 'old', name: 'Old', archivedAt: '2026-12-01T00:00:00.000Z', threads: [{ sessionId: 's2', task: 'gone', state: 'idle', live: true, branch: 'b2' }] },
  ]
  const posted = []
  let refuse = false
  let gate
  const saved = [globalThis.fetch, globalThis.document]
  globalThis.document = { activeElement: null }
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, defaults: {}, projects })
    if (url === '/sensencajo/models' || url === '/sensencajo/presets') return reply(200, [])
    posted.push([url, JSON.parse(init.body)])
    await gate
    if (refuse) return reply(400, { error: refuse })
    return reply(200, { text: 'ok' })
  }
  try {
    const texts = {
      settingsOf: 'Settings for {name}', unarchiveOf: 'Unarchive {name}', archivedProjects: 'Archived projects ({count})',
      archiveProjectConfirm: 'Archive {name}? {sessions}', deleteProjectConfirm: 'Delete {name}? all kept', threads: '{n} threads', threadsOne: '{n} thread',
      sessions: '{n} sessions', sessionsOne: '{n} session',
      summary: '{projects} {threads} {working}', projects: '{n} projects', projectsOne: '{n} project', saveFailed: 'Not saved: {reason}',
      startCoordinatorOf: 'Start a coordinator for {name}', startFailed: 'Not started: {reason}',
    }
    const t = (key) => texts[key] ?? key
    const props = { ...registered.main.options.inject(), t }
    const Page = registered.main.component
    runtime.render(Page, props)
    await settle()
    let tree = runtime.render(Page, props)
    const find = (pred) => nodes(tree).find(pred)
    const button = (label) => find((n) => n.type === 'button' && (n.props['aria-label'] === label || textOf(n) === label))
    const click = async (label) => { await button(label).props.onClick(); await settle(); tree = runtime.render(Page, props); await settle(); tree = runtime.render(Page, props) }
    assert.equal(textOf(find((n) => n.props.className === 'sensencajo-caption')), '1 project 1 thread 1', 'the archived project stays out of the counts')
    assert.equal(button('Unarchive Old'), undefined, 'archived projects are collapsed')
    await click('Archived projects (1)')
    const cardOf = (name) => nodes(tree).find((n) => n.props.className === 'sensencajo-project' && nodes(n).some((m) => textOf(m) === name && m.props.className === 'sensencajo-project-name'))
    const cardButtons = (name) => nodes(cardOf(name)).filter((n) => n.type === 'button' && n.props.className === 'sensencajo-button').map((n) => textOf(n).trim())
    assert.deepEqual(cardButtons('Old'), ['unarchive', 'settings'], 'an archived card offers only Unarchive and Settings, not Start coordinator')
    assert.deepEqual(cardButtons('Dot'), ['newThread', 'settings', 'startCoordinator'])

    // Unarchive on the card posts at once.
    await click('Unarchive Old')
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/archive', { projectId: 'old', archived: false }])
    // So does the Settings modal's Unarchive project, which then closes.
    await click('Settings for Old')
    const footerButtons = () => nodes(nodes(find((n) => n.props.role === 'dialog')).find((n) => n.props.className === 'sensencajo-modal-footer')).filter((n) => n.type === 'button').map(textOf)
    assert.deepEqual(footerButtons(), ['unarchiveProject', 'deleteProject', 'cancel', 'save'])
    posted.length = 0
    await click('unarchiveProject')
    assert.deepEqual(posted, [['/sensencajo/project/archive', { projectId: 'old', archived: false }]])
    assert.equal(find((n) => n.props.role === 'dialog'), undefined)

    // Settings › Archive project opens the confirmation; a working thread offers Stop and archive.
    await click('Settings for Dot')
    const dialog = () => find((n) => n.props.role === 'dialog')
    const dialogButtons = () => nodes(nodes(dialog()).find((n) => n.props.className === 'sensencajo-modal-footer')).filter((n) => n.type === 'button').map(textOf)
    assert.deepEqual(dialogButtons(), ['archiveProject', 'deleteProject', 'cancel', 'save'])
    assert.equal(button('deleteProject').props['data-danger'], true)
    await click('archiveProject')
    assert.ok(textOf(dialog()).includes('Archive Dot? 1 session'), 'a project with no coordinator counts only its threads')
    assert.deepEqual(dialogButtons(), ['cancel', 'stopAndArchive', 'archive'])
    refuse = 'project dot not archived: thread s1 is still working (turn); add stop to stop it and archive'
    await click('archive')
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/archive', { projectId: 'dot', archived: true, stop: false }])
    assert.equal(textOf(find((n) => n.props.role === 'alert')), `Not saved: ${refuse}`)
    refuse = false
    await click('stopAndArchive')
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/archive', { projectId: 'dot', archived: true, stop: true }])
    assert.equal(dialog(), undefined, 'the dialog closes once archived')

    // Settings › Delete project: the dialog says what is kept; Delete posts the project id.
    await click('Settings for Dot')
    await click('deleteProject')
    assert.ok(textOf(dialog()).includes('Delete Dot? all kept'))
    assert.deepEqual(dialogButtons(), ['cancel', 'delete'])
    assert.equal(button('delete').props['data-danger'], true)
    await click('delete')
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/delete', { projectId: 'dot' }])
    assert.equal(dialog(), undefined)

    // Start coordinator posts the project id; a refusal shows beside it; once there is a coordinator the button is gone.
    // While the post runs the button reads Starting… and is disabled.
    let open
    gate = new Promise((resolve) => { open = resolve })
    refuse = 'no model'
    const pending = button('Start a coordinator for Dot').props.onClick()
    await settle()
    tree = runtime.render(Page, props)
    assert.deepEqual([textOf(button('Start a coordinator for Dot')), button('Start a coordinator for Dot').props.disabled], ['starting', true])
    open()
    gate = undefined
    await pending
    await settle()
    tree = runtime.render(Page, props)
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/coordinator', { projectId: 'dot' }])
    assert.equal(textOf(find((n) => n.props.role === 'alert')), 'Not started: no model')
    refuse = false
    projects[0].coordinator = { sessionId: 'c1', state: 'idle', live: true }
    await click('Start a coordinator for Dot')
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/coordinator', { projectId: 'dot' }])
    assert.equal(button('Start a coordinator for Dot'), undefined, 'the reloaded card has a Coordinator row instead')
    assert.ok(find((n) => n.type === 'button' && n.props['aria-label'] === 'coordinator'), 'the Coordinator row opens the new session')
    // With a coordinator, Settings shows its preset as text: DSH cannot change a running session's preset.
    await click('Settings for Dot')
    const presetRow = nodes(dialog()).find((n) => n.props.className === 'sensencajo-srow' && textOf(n).includes('coordinatorPresetLabel'))
    assert.ok(textOf(presetRow).includes('coordinatorPresetLocked') && textOf(presetRow).includes('inheritPreset'))
    assert.equal(nodes(presetRow).some((n) => n.type === 'button' || n.type === 'input'), false, 'no control')
    const before = posted.length
    await click('save')
    assert.deepEqual([posted.length, dialog()], [before, undefined], 'nothing changed: nothing is sent, and the dialog closes')
  } finally {
    [globalThis.fetch, globalThis.document] = saved
    runtime.unmount()
  }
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
  assert.equal(registered.filter(([id]) => id !== hub).length, 0, 'threads get no tools')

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
  assert.deepEqual(denied.slice(-2), [[mine, ['session_send_message']], [theirs, ['session_send_message']]])

  // A thread whose project the owner deleted is removed, and no longer the coordinator's to message.
  assert.equal((await run('project rm dot')).kind, 'success')
  await assert.rejects(tool.execute({ thread: mine, text: 'x' }), new RegExp(`^Error: ${mine} is not a thread of project dot$`))

  // Unloading the plugin retires the sections with the tools.
  retired.length = 0
  ctx.dispose()
  assert.deepEqual(retired.sort(), [hub, mine].sort())
})

test('open-thread cap: a spawn past it is refused on every path before any session; resolved and archived threads free a slot', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const routes = {}
  const created = []
  const archived = []
  const tools = []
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
    workspaceRegistry: { archivedSessionIds: archived, create: async () => ({ attachSession: async () => {} }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }) },
  })
  apply(ctx, { root, maxOpenThreads: 2 })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return [res.status, res.body]
  }
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run(`project add Two ${repo}`)).kind, 'success')
  // Two at once fill the cap; neither slips past it while the other is being composed.
  const both = await Promise.all([run('thread dot one'), run('thread dot two'), run('thread dot three')])
  assert.deepEqual(both.map((r) => r.kind).sort(), ['error', 'success', 'success'])
  const [a, b] = both.filter((r) => r.kind === 'success').map((r) => r.text.split(' ')[1])
  const full = 'project dot has 2 open threads, its cap of 2; resolve or archive one first'
  assert.equal(both.find((r) => r.kind === 'error').text, `sensencajo: ${full}`)
  const before = created.length
  assert.equal((await run('thread dot four')).text, `sensencajo: ${full}`)
  assert.deepEqual(await post('/sensencajo/thread', { projectId: 'dot', task: 'five' }), [400, { error: full }])
  assert.equal(created.length, before, 'no session was created past the cap')
  // The coordinator's spawn tool meets the same cap.
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const spawn = tools.find((tool) => tool.name === 'sensencajo_spawn_thread')
  const afterHub = created.length
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), task: 'six' }, {}), new RegExp(`^Error: ${full}$`))
  assert.equal(created.length, afterHub)
  assert.equal((await run('thread two other')).kind, 'success', 'the cap is per project')

  // A resolved thread and an archived one each free a slot.
  assert.equal((await run(`thread resolve ${a}`)).kind, 'success')
  assert.equal((await run('thread dot after resolve')).kind, 'success')
  archived.push(b)
  assert.equal((await run('thread dot after archive')).kind, 'success')
  assert.equal((await run('thread dot over')).text, `sensencajo: ${full}`)

  // The panel carries the cap; a configured value is clamped to 1-8.
  const state = await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()
  assert.deepEqual(state.projects.map((p) => p.maxOpenThreads), [2, 2])
  ctx.dispose()
  for (const [value, cap] of [[0, 1], [20, 8], [undefined, 5]]) {
    const c = fakeCtx({ webServer: { register: (r) => { routes[r.path] = r; return () => {} } }, agents: { get: () => undefined } })
    apply(c, value === undefined ? { root } : { root, maxOpenThreads: value })
    const s = await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()
    assert.equal(s.projects[0].maxOpenThreads, cap)
    c.dispose()
  }
})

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
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), task: 'one' }, {}),
    /^Error: project dot has spent \$3\.00 of its \$3\.00 weekly budget; new threads wait until Monday or until the owner raises it$/)
  assert.equal((await budget({ daily: 2, weekly: null }))[0], 200)
  assert.deepEqual((await state()).budget, { daily: 2 }, 'null removes a budget')
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), task: 'one' }, {}),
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
  await spawn.execute({ dir: realpathSync(repo), task: 'four' }, {})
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

test('escalation: a failed thread restarts on the next rung from its branch, with a handoff (0020 P3)', async () => {
  const root = tmp()
  const repo = tmp()
  const repo2 = tmp()
  let command
  const routes = {}
  const created = []
  const registered = []
  const firsts = {}
  const made = []
  const archived = []
  const running = new Set()
  const told = []
  let failCreate = false
  const rung = (model, effort) => ({ provider: 'p', model, effort })
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, defaults: { ladder: [rung('cheap', 'high'), rung('cheap', 'max'), rung('strong', '')] } }))
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        created.push(options)
        const agent = {
          id: options.sessionId, followup: (m) => { firsts[options.sessionId] ??= m.content[0].text }, session: { id: options.sessionId, header: {} }, model: { select: () => {} },
          ctx: { effect: (fn) => fn(), tools: { register: (tool) => { registered.push([options.sessionId, tool]); return () => {} }, restrict: () => () => {} } },
        }
        await options.setup?.({}, agent)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => (running.has(id) ? { status: 'running' } : undefined),
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'cheap' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'cheap', reasoning: { efforts: [{ id: 'high' }, { id: 'max' }] } }, { id: 'strong', reasoning: { efforts: [{ id: 'deep' }], defaultEffort: 'deep' } }] }] }) },
    sessionController: { events: async () => ({ records: [], hasMore: false, cursor: 0 }), resolveAgent: async () => ({ agent: { followup: (m) => told.push(m.content[0].text) } }) },
    workspaceRegistry: { archivedSessionIds: archived, create: async () => ({ attachSession: async () => {} }) },
    worktrees: {
      create: async (_a, request) => {
        if (failCreate) throw new Error('worktree failed')
        made.push(request)
        return { path: `/w/${request.name}`, branch: request.name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }
      },
    },
  })
  // One open thread at a time: an escalation still fits, since the thread it replaces does not count (row 10).
  apply(ctx, { root, maxOpenThreads: 1 })
  await wait(0)
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  const post = async (path, body) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
    const res = { setHeader() {}, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
    await routes[path].handler(req, res, { principal: { kind: 'owner' } })
    return res.status
  }
  assert.equal((await run(`project add Dot ${repo} ${repo2}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = created.at(-1).sessionId
  const tool = () => registered.filter(([id, t]) => id === hub && t.name === 'sensencajo_spawn_thread').at(-1)[1]
  assert.deepEqual(tool().parameters.required, ['task'], 'dir may be left out when escalating')
  assert.equal(tool().parameters.properties.escalates.type, 'string')
  const spawn = (args) => tool().execute({ task: 'fix it', ...args }, { agent: { id: hub } })
  const threads = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads }
  const handoff = (branch, ran, report) => `fix it\n\nEscalated from thread ${branch}, which ran on ${ran} and did not finish. Your worktree starts at its last commit; anything it left uncommitted is not here. Its last report:\n${report}`

  // A thread on the project's default model, on no rung; its report is kept for the handoff (row 9).
  await spawn({ dir: repo })
  const a = created.at(-1).sessionId
  assert.deepEqual(made.at(-1), { name: 'sensencajo/dot-1' })
  await assert.rejects(spawn({ dir: repo }), /cap of 1/)
  const event = (id, type, data) => ctx.listeners['session/event']({ id }, { type, data })
  await event(a, 'turn/start', { turn: 1 })
  await event(a, 'assistant/message', { message: { content: [{ type: 'text', text: 'Tests fail.\nStatus: blocked' }] } })
  await event(a, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
  await wait(20)
  const report = told.at(-1)
  assert.match(report, /^<thread-report [^]*Tests fail\./)

  // Refusals, in row 6's order, before any session exists.
  const before = created.length
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-9' }), /^Error: no thread sensencajo\/dot-9 in project dot$/)
  archived.push(a)
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-1' }), /^Error: thread sensencajo\/dot-1 is archived; only the owner can unarchive it$/)
  archived.length = 0
  running.add(a)
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-1', dir: repo2 }), /^Error: thread sensencajo\/dot-1 is working; escalate it once its turn ends$/)
  running.delete(a)
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-1', dir: repo2 }), new RegExp(`^Error: an escalation works in ${repo} of thread sensencajo/dot-1$`))
  // A spawn that fails leaves the failed thread open.
  failCreate = true
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-1' }), /worktree failed/)
  failCreate = false
  assert.equal((await threads())[a].state, undefined)
  assert.equal(created.length, before + 1, 'only the failed spawn made a session, and disposed it')

  // No rung: the first rung that differs from what it ran on, from its branch, told what it reported (rows 7-9).
  assert.match(await spawn({ escalates: 'sensencajo/dot-1' }), /started on sensencajo\/dot-2 .* on p\/cheap · high$/)
  const b = created.at(-1).sessionId
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'cheap', reasoningEffort: 'high' })
  assert.deepEqual(made.at(-1), { name: 'sensencajo/dot-2', from: 'sensencajo/dot-1' })
  assert.equal(firsts[b], handoff('sensencajo/dot-1', 'p/cheap · default', report))
  let stored = await threads()
  assert.deepEqual([stored[a].state, stored[a].escalatedTo, stored[b].escalatedFrom, stored[b].rung, stored[b].dir], ['resolved', b, a, 0, repo])
  assert.equal(stored[b].task, 'fix it', 'the record keeps the task as given')
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-1' }), /^Error: thread sensencajo\/dot-1 was already escalated to sensencajo\/dot-2; escalate that one$/)

  // Then rung after rung, by session id or branch, the slash command too; no report reads as such.
  assert.equal((await run(`thread dot escalates=${b} fix it`)).kind, 'success')
  const c = created.at(-1).sessionId
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'cheap', reasoningEffort: 'max' })
  assert.equal(firsts[c], handoff('sensencajo/dot-2', 'p/cheap · high', 'It sent no report.'))
  await spawn({ escalates: 'sensencajo/dot-3' })
  const d = created.at(-1).sessionId
  assert.deepEqual(created.at(-1).agentOptions, { provider: 'p', model: 'strong', reasoningEffort: undefined })
  // On strong's declared default, which its empty rung stands for too (row 13).
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-4' }), /^Error: no escalation rung after p\/strong · deep; ask the owner$/)
  // A named model wins over the ladder, and a thread started on a rung records it.
  await spawn({ escalates: 'sensencajo/dot-4', provider: 'p', model: 'cheap', effort: 'max' })
  const e = created.at(-1).sessionId
  stored = await threads()
  assert.deepEqual([stored[d].rung, stored[e].rung, stored[d].state], [2, 1, 'resolved'])
  // Two escalations of one thread at once: only the first goes on.
  const twice = await Promise.allSettled([spawn({ escalates: 'sensencajo/dot-5' }), spawn({ escalates: 'sensencajo/dot-5' })])
  assert.deepEqual(twice.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
  assert.match(String(twice.find((r) => r.status === 'rejected').reason), /^Error: thread sensencajo\/dot-5 is already being escalated$/)
  // An empty ladder is refused, naming what to do.
  assert.equal(await post('/sensencajo/defaults', { changes: { ladder: [] } }), 200)
  await assert.rejects(spawn({ escalates: 'sensencajo/dot-6' }), /^Error: the escalation ladder is empty; name provider and model, or ask the owner to set it in Settings › Sensencajo$/)

  // The panel links both ends by branch (row 10).
  const state = await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json()
  const byBranch = Object.fromEntries(state.projects[0].threads.map((t) => [t.branch, t]))
  assert.deepEqual([byBranch['sensencajo/dot-1'].escalatedTo, byBranch['sensencajo/dot-2'].escalatedFrom, byBranch['sensencajo/dot-2'].escalatedTo], ['sensencajo/dot-2', 'sensencajo/dot-1', 'sensencajo/dot-3'])
  ctx.dispose()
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
  const services = () => ({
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
      resolveAgent: async () => ({ agent: { followup: (m) => messages.push(m.content[0].text) } }),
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
  // A turn held as working has not reported: its spend is checked when it ends.
  logs[loop].push(call(Date.now(), 2500))
  const event = (type, data) => ctx.listeners['session/event']({ id: loop }, { type, data })
  await event('turn/start', { turn: 4 })
  await event('assistant/message', { message: { content: [{ type: 'text', text: 'Still going.\nStatus: working' }] } })
  await event('turn/end', { turn: 4, reason: { kind: 'completed' } })
  await wait(20)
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

test('report discipline: mid-task turns are held; a report a crash left pending is sent at start only when the coordinator never got it', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const live = new Map()
  let running = 0
  const log = new Map()
  const reads = []
  const hubArchive = []
  let resolveError
  // A page record as DSH's sessionController.events returns it.
  const record = (seq, time, data) => ({ type: 'event', event: { type: 'user/message', seq, time, data } })
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [],
      followup(m) { this.followups.push(m); (log.get(sessionId) ?? log.set(sessionId, []).get(sessionId)).push(record(0, Date.now(), m)) },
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

  // Held: the thread says it is working, or says nothing while its subagents run (0015 row 10).
  spend(1, { inputTokens: 100, cacheReadTokens: 900, outputTokens: 10 })
  await turn(1, 'Delegated the search.\nStatus: working')
  running = 2
  await turn(2, 'Waiting on two subagents.')
  assert.equal(hub.followups.length, 0)
  assert.equal(stored().lastReportedTurn, undefined, 'a held turn is not marked reported')
  // Sent: a plain turn with no children, and a done turn even while children run.
  spend(2, { inputTokens: 5, cacheWriteTokens: 5, outputTokens: 1 })
  await turn(3, 'Found it.\nStatus: done')
  running = 0
  spend(3, { inputTokens: 1, outputTokens: 2 })
  await turn(4, 'Nothing else.')
  assert.deepEqual(hub.followups.map((m) => [m.id, /status="(\w+)"/.exec(m.content[0].text)[1]]), [[`sensencajo-report-${thread}-3`, 'done'], [`sensencajo-report-${thread}-4`, 'unknown']])
  // The held turns' calls reach the next report; each report counts only what came after the one before.
  assert.deepEqual(hub.followups.map(usageOf), ['Usage since the last report: 110 uncached, 900 cached, 11 out', 'Usage since the last report: 1 uncached, 0 cached, 2 out'])
  assert.equal(stored().lastReportedTurn, 4)
  ctx.dispose()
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
  const newAgent = (sessionId) => {
    const agent = {
      id: sessionId, status: 'idle', session: { id: sessionId, header: {} }, followups: [], steers: [], model: { current: () => undefined },
      followup(m) { this.followups.push(m) },
      steer(m) { this.steers.push(m) },
      ctx: { effect: (fn) => fn(), tools: { register: () => () => {}, restrict: () => () => {} } },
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
    sandboxPolicy: { resolve: ({ session }) => `policy of ${session.id}` },
    shell: {
      resolve: (request) => ({ ...request, resolved: true }),
      execute: async (spec) => { runs.push(spec); const next = results.shift(); return { result: async () => next } },
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'c'.repeat(40), repositoryRoot: repoA }) },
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
  assert.deepEqual(Object.entries(runs[0]).filter(([k]) => k !== 'signal'), [['command', 'npm test'], ['workdir', worktree], ['timeoutMs', 600000], ['sandboxPolicy', `policy of ${thread}`], ['resolved', true]])
  assert.ok(runs[0].signal instanceof AbortSignal, 'the turn\'s signal stops the check')
  assert.equal(agent.steers.length, 2)
  assert.deepEqual([agent.steers[0].role, agent.steers[0].source], ['user', { kind: 'sensencajo-check' }])
  assert.equal(agent.steers[1].content[0].text, [
    "sensencajo ran this project's check, and it failed, so the task is not done yet.",
    'Command: npm test', `In: ${worktree}`, '[exit code: 1]', 'ok 1\nnot ok 2\n[stderr]\nboom',
    'Fix the cause, then end your turn with Status: done again.',
  ].join('\n'))
  await end(1)
  const report1 = hub.followups.at(-1).content[0].text
  assert.match(report1, /status="done" check="failed" dir=/)
  assert.match(report1, /\n\nCheck failed: npm test\n\[exit code: 2\]\nok 1\nnot ok 2\n<\/thread-report>$/)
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
  assert.match(killed, /\n\[killed by SIGKILL\]\nx{2000}\n\[stderr\]\ny{2000}\nFix the cause/, 'each stream keeps its last 2000 characters')
  await end(7)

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
      followup(m) { this.followups.push(m) },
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

test('panel: the open-threads hint shows only when a card has nothing open and nothing resolved', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  mod.factory(() => runtime.React).apply({
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
  })
  const thread = (sessionId, state, extra = {}) => ({ sessionId, task: sessionId, state, live: true, branch: `sensencajo/${sessionId}`, ...extra })
  const card = (id, threads) => ({
    id, name: id, dirs: ['/r'], preset: '', memory: 'MEMORY.md', threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' },
    maxOpenThreads: 5, threads,
  })
  const projects = [
    card('gone', [thread('g1', 'archived', { worktreeKept: false })]),
    card('done', [thread('d1', 'resolved'), thread('d2', 'archived', { worktreeKept: false })]),
  ]
  const saved = [globalThis.fetch, globalThis.document]
  globalThis.document = { activeElement: null }
  globalThis.fetch = async (url) => ({ ok: url === '/sensencajo/state', status: url === '/sensencajo/state' ? 200 : 404, json: async () => (url === '/sensencajo/state' ? { refreshMs: 60000, projects } : {}) })
  try {
    const t = (key) => key
    const Page = registered.main.component
    runtime.render(Page, { t })
    await settle()
    const tree = runtime.render(Page, { t })
    const cards = nodes(tree).filter((n) => n.props.className === 'sensencajo-project')
    const hint = (c) => nodes(c).some((n) => n.props.className === 'sensencajo-empty-threads' && textOf(n).includes('noThreads'))
    assert.deepEqual(cards.map(hint), [true, false], 'only archived threads: hint; a resolved one: none')
    assert.deepEqual(cards.map((c) => nodes(c).filter((n) => n.props.className === 'sensencajo-toggle').map(textOf)), [[], ['resolvedList']])
  } finally {
    runtime.unmount()
    ;[globalThis.fetch, globalThis.document] = saved
  }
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
    projects: { dot: { id: 'dot', name: 'Dot', dirs: [repo], preset: '', threadDefaults: { provider: '', model: '' }, coordinatorSessionId: 'hub' } },
    threads: {
      th: { projectId: 'dot', dir: repo, branch: 'b', worktree: '/w/th', task: 't', createdAt: 1 },
      gone: { projectId: 'dot', dir: repo, branch: 'g', worktree: '/w/g', task: 'g', createdAt: 0, removedAt: 5 },
    } }))
  const ctx = fakeCtx({
    commands: { register: () => () => {} },
    webServer: { register: (r) => { routes[r.path] = r; if (r.path === '/sensencajo/state') route = r; return () => {} } },
    agents: { get: () => undefined },
    sessionController: {
      resolveAgent: async () => ({ agent: { followup: (m) => reports.push(/^Usage since the last report: .*$/m.exec(m.content[0].text)?.[0]) } }),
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
  assert.equal(project.threads.find((t) => t.sessionId === 'gone'), undefined)
  ctx.dispose()
  await wait(300)
  data = stored()
  assert.equal(data.threads.th.usage['ds/flash'].offPeak.calls, 1, 'the subagent call is counted once, read again through its parent')
  assert.deepEqual(data.threads.th.usage['ds/pro'], { offPeak: { miss: 100, hit: 900, write: 0, out: 10, calls: 1 } }, 'the Saturday call stays off-peak')
  assert.deepEqual(data.projects.dot.coordinatorUsage, { 'ds/pro': { peak: { miss: 10, hit: 90, write: 0, out: 1, calls: 1 } } }, 'the Monday call is peak now')
  assert.deepEqual(data.threads.th.usage['qw/max'], { offPeak: { miss: 7050, hit: 0, write: 0, out: 3005, calls: 2 } }, 'no hours now: both calls off-peak')
  assert.equal(data.threads.th.unreported, undefined, 'a report spends what it counted')
})

test('peak hours parse the default grammar and refuse junk (0006 row 5)', () => {
  const peak = parsePeakHours('Mon-Fri 01:00-04:00, 06:00-10:00')
  assert.deepEqual([[...peak.days].sort(), peak.ranges], [[1, 2, 3, 4, 5], [[60, 240], [360, 600]]])
  assert.equal(isPeak(Date.UTC(2026, 11, 14, 3, 59), peak), true)
  assert.equal(isPeak(Date.UTC(2026, 11, 14, 4, 0), peak), false, 'the end is exclusive')
  assert.equal(isPeak(Date.UTC(2026, 11, 19, 3), peak), false, 'Saturday is off-peak')
  assert.deepEqual([...parsePeakHours('Sat-Mon 00:00-24:00').days].sort(), [0, 1, 6], 'a day range may wrap the week')
  assert.equal(parsePeakHours('22:00-23:00').days.size, 7, 'no days is every day')
  for (const junk of ['', 'Mon-Fri', 'Funday 01:00-02:00', '01:00-25:00', '24:00-02:00', '1:00-2:00']) assert.equal(parsePeakHours(junk), undefined, junk)
  // A range whose end is not after its start crosses midnight (0006 row 5): Model Studio's 22:00-08:00.
  const night = parsePeakHours('22:00-08:00')
  assert.deepEqual([22, 23, 0, 7, 8, 12].map((hour) => isPeak(Date.UTC(2026, 11, 14, hour), night)), [true, true, true, true, false, false])
  // Days are each minute's own: Mon-Fri 22:00-02:00 covers Monday 01:00 and Friday 23:00, not Saturday 01:00.
  const weeknights = parsePeakHours('Mon-Fri 22:00-02:00')
  assert.deepEqual([[14, 1], [18, 23], [19, 1]].map(([day, hour]) => isPeak(Date.UTC(2026, 11, day, hour), weeknights)), [true, true, false])
})

test('day keys: local days, the week from Monday, and the oldest day kept (0019 rows 1-2)', () => {
  const sunday = new Date(2026, 11, 20, 12).getTime()
  assert.equal(localDay(sunday), '2026-12-20')
  assert.deepEqual(periodDays(sunday), {
    today: '2026-12-20', week: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'], oldest: '2026-12-07',
  })
  assert.deepEqual(periodDays(new Date(2026, 11, 14, 0, 5).getTime()).week, ['2026-12-14'], 'Monday starts a week')
  assert.equal(periodDays(new Date(2027, 0, 2, 12).getTime()).oldest, '2026-12-20', 'across a year')
})

test('usage cost: priced per bucket with the peak multiplier, or the unpriced models named (0006 rows 8-9)', () => {
  const prices = [{ provider: 'ds', model: 'pro', hit: 0.02, miss: 0.6, output: 2, peakFactor: 2 }]
  const ledger = { 'ds/pro': {
    offPeak: { miss: 1e6, hit: 10e6, write: 1e6, out: 1e6, calls: 3 },
    peak: { miss: 1e6, hit: 0, write: 0, out: 0, calls: 1 },
  } }
  // Off-peak: (1M + 1M) * 0.6 + 10M * 0.02 + 1M * 2 = 1.2 + 0.2 + 2 = 3.4; peak: 1M * 0.6 * 2 = 1.2.
  assert.ok(Math.abs(usageCost(prices, ledger).cost - 4.6) < 1e-9, JSON.stringify(usageCost(prices, ledger)))
  assert.deepEqual(usageCost(prices, ledger, { 'qw/max': { offPeak: { miss: 1, hit: 0, write: 0, out: 0, calls: 1 } } }), { unpriced: ['qw/max'] })
  assert.deepEqual(usageCost([], {}), { cost: 0 })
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
