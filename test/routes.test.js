import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { COORDINATOR_HIDDEN_TOOLS, apply } from '../index.js'
import { localDay } from '../store.js'
import { tmp, wait, fakeCtx } from './helpers.js'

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

test('owners route: each open thread under its project\'s current coordinator, which is its own owner (0044 rows 1-2)', async () => {
  const root = tmp()
  const repo = tmp()
  const thread = (projectId, rest) => ({ projectId, dir: '/r', worktree: '/w', branch: 'b', task: 't', createdAt: 1, ...rest })
  const project = (id, rest) => ({
    id, name: id, dirs: [repo], repos: [], memory: 'MEMORY.md', preset: '', threadDefaults: { provider: '', model: '', reasoningEffort: '' }, createdAt: 1, updatedAt: 1, ...rest,
  })
  writeFileSync(join(root, 'store.json'), JSON.stringify({
    format: 1,
    projects: { dot: project('dot', { coordinatorSessionId: 'c2', previousCoordinators: ['c1'] }), two: project('two', { coordinatorSessionId: 'c3' }), bare: project('bare') },
    threads: {
      open: thread('dot'), resolved: thread('dot', { state: 'resolved' }), removed: thread('dot', { removedAt: 5 }), archived: thread('dot'),
      other: thread('two'), hubless: thread('bare'), orphan: thread('gone'),
    },
  }))
  const routes = {}
  const created = []
  const ctx = fakeCtx({
    webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
    agents: { get: () => undefined, create: async (o) => { created.push([o.sessionId, o.meta.parentSession]); return { agent: { id: o.sessionId, followup: () => {} }, dispose: async () => {} } } },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm' }] }] }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'b'.repeat(40), repositoryRoot: repo }) },
    workspaceRegistry: { archivedSessionIds: ['c1', 'archived'], pinnedSessionIds: [] },
  })
  apply(ctx, { root, refreshMs: 2000 })
  const read = async () => { const r = await routes['/sensencajo/owners'].resource(new Request('http://x/sensencajo/owners')); return [r.status, await r.json()] }
  const owners = { c2: 'c2', c3: 'c3', open: 'c2', resolved: 'c2', other: 'c3' }
  assert.deepEqual(await read(), [200, { refreshMs: 2000, owners }])
  // A thread the owner starts from the panel has no parent in DSH, and belongs to the coordinator all the same.
  const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ projectId: 'dot', task: 'from the panel' })) } }
  await routes['/sensencajo/thread'].handler(req, { setHeader() {}, writeHead() {}, end() {} }, { principal: { kind: 'owner' } })
  const [[panel, parent]] = created
  assert.equal(parent, undefined)
  assert.deepEqual(await read(), [200, { refreshMs: 2000, owners: { ...owners, [panel]: 'c2' } }])
  ctx.dispose()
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
  // Standing rules (0011 row 5): a string, written only once every other check passed; empty removes them.
  const rulesFile = join(root, 'projects', 'dot', 'rules.md')
  assert.match((await post({ id: 'dot', changes: { rules: 7 } }))[1].error, /rules must be a string/)
  assert.match((await post({ id: 'dot', changes: { rules: 'Never push.', preset: 'gone' } }))[1].error, /Unknown agent preset: gone/)
  assert.equal(existsSync(rulesFile), false, 'a refused edit writes no rules')
  const [ruleStatus, ruleBody] = await post({ id: 'dot', changes: { rules: 'Never push.' } })
  assert.equal(ruleStatus, 200, ruleBody.error)
  assert.match(ruleBody.text, /^project dot updated: rules; rules of dot saved at .*rules\.md$/)
  assert.equal((await read('/sensencajo/state'))[1].projects[0].rules, 'Never push.', 'the modal reads them from the state')
  // An edit by hand shows at the next poll: the route reads rules.md again once its mtime or size changes.
  writeFileSync(rulesFile, 'Never push.\nAsk first.\n')
  assert.equal((await read('/sensencajo/state'))[1].projects[0].rules, 'Never push.\nAsk first.')
  assert.equal((await post({ id: 'dot', changes: { rules: '' } }))[0], 200)
  assert.equal(existsSync(rulesFile), false)
  // A rules write that fails leaves the rest of the edit unapplied.
  const presetBefore = (await read('/sensencajo/state'))[1].projects[0].preset
  mkdirSync(rulesFile)
  assert.equal((await post({ id: 'dot', changes: { rules: 'x', preset: presetBefore === 'plan' ? 'implement' : 'plan' } }))[0], 400)
  assert.equal((await read('/sensencajo/state'))[1].projects[0].preset, presetBefore)
  rmSync(rulesFile, { recursive: true })
  assert.equal((await read('/sensencajo/state'))[1].projects[0].rules, '')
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
  await wait(300)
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
  assert.deepEqual((({ coordinatorHiddenTools, ...rest }) => rest)((await state()).defaults),
    { defaultThreadModel: { provider: '', model: '', effort: '' }, defaultCoordinatorModel: { provider: '', model: '', effort: '' }, reviewerModel: { provider: '', model: '', effort: '' }, defaultPreset: '', defaultCoordinatorPreset: '', prices: [], runawayUsd: 1, maxStepsPerTurn: 100, rolloverTokens: 150000, threadCompactTokens: 150000, ladder: [] })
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
    [{ maxStepsPerTurn: 2.5 }, /^maxStepsPerTurn must be a whole number >= 0, 0 for off$/],
    [{ maxStepsPerTurn: -1 }, /^maxStepsPerTurn must be a whole number >= 0, 0 for off$/],
    [{ rolloverTokens: 1.5 }, /^rolloverTokens must be a whole number >= 0, 0 for off$/],
    [{ rolloverTokens: '150000' }, /^rolloverTokens must be a whole number >= 0, 0 for off$/],
    [{ threadCompactTokens: 1.5 }, /^threadCompactTokens must be a whole number >= 0, 0 for off$/],
    [{ threadCompactTokens: -1 }, /^threadCompactTokens must be a whole number >= 0, 0 for off$/],
  ]) assert.match((await post(changes))[1].error, message, JSON.stringify(changes))
  assert.equal((await post({ runawayUsd: 0.5 }))[0], 200, 'the runaway alert amount (0019 row 8)')
  assert.equal((await post({ threadCompactTokens: 200000 }))[0], 200, 'compact a thread at (0035 row 1)')
  assert.equal((await post({ threadCompactTokens: 150000 }))[0], 200)
  // The tools a coordinator does without (0048 row 3): the default until the owner says otherwise, and never frozen into the store.
  const hidden = async () => (await state()).defaults.coordinatorHiddenTools
  assert.deepEqual(await hidden(), [...COORDINATOR_HIDDEN_TOOLS])
  await wait(300)
  assert.equal(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).defaults.coordinatorHiddenTools, undefined)
  for (const [value, message] of [
    ['workflow', /^coordinatorHiddenTools must be a list of tool names$/], [['a', 1], /^coordinatorHiddenTools must be a list of tool names$/],
    [['a', ' sensencajo_spawn_thread '], /^sensencajo_spawn_thread is one the coordinator needs$/],
  ]) assert.match((await post({ coordinatorHiddenTools: value }))[1].error, message)
  assert.equal((await post({ coordinatorHiddenTools: [' b ', 'a', '', 'b'] }))[0], 200)
  assert.deepEqual(await hidden(), ['b', 'a'])
  // Empty is the default list again, and nothing of it is stored (p1#3).
  assert.equal((await post({ coordinatorHiddenTools: [' '] }))[0], 200)
  assert.deepEqual(await hidden(), [...COORDINATOR_HIDDEN_TOOLS])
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
  // 0031 row 12: the reviewer model is checked as the default models are.
  assert.match((await post({ reviewerModel: 'p/m1' }))[1].error, /^reviewerModel must be \{ provider, model, effort\? \}$/)
  assert.match((await post({ reviewerModel: { provider: '', model: '', effort: 'high' } }))[1].error, /^reviewerModel: an effort needs a model$/)
  assert.match((await post({ reviewerModel: { provider: 'p', model: 'nope' } }))[1].error, /^the reviewer model /)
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
  assert.deepEqual(stored.defaults, { peakHours: 'Sat 01:00-02:00', prices: [{ provider: 'p', model: 'flash', hours: '22:00-08:00', hit: 0.003, miss: 0.15, output: 0.6, peakFactor: 1 }], defaultThreadModel: { provider: 'p', model: 'flash', effort: 'high' }, defaultCoordinatorModel: { provider: '', model: '', effort: '' }, reviewerModel: { provider: '', model: '', effort: '' }, defaultPreset: 'plan', defaultCoordinatorPreset: 'plan', runawayUsd: 0.5, maxStepsPerTurn: 100, rolloverTokens: 150000, threadCompactTokens: 150000, ladder: [{ provider: 'p', model: 'flash', effort: 'high' }, { provider: 'p', model: 'flash', effort: 'max' }, { provider: 'p', model: 'm1', effort: '' }] })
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

test('panel history: 7 days of cost and cache share without a budget, today\'s coordinator part, the last 12 contexts, skipped and held statuses (0028 P1)', async () => {
  const root = tmp()
  let route
  const now = new Date()
  const day = (offset) => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset))
  const bucket = (miss, hit, write) => ({ offPeak: { miss, hit, write, out: 0, calls: 1 } })
  const price = { provider: 'p', model: 'm', hit: 1, miss: 2, output: 0, hours: '', peakFactor: 1 }
  const blank = { preset: '', threadDefaults: { provider: '', model: '' } }
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, defaults: { prices: [price] },
    projects: {
      dot: { id: 'dot', name: 'Dot', dirs: ['/r'], ...blank, coordinatorSessionId: 'hub',
        contextHistory: Array.from({ length: 12 }, (_, i) => i),
        spend: { [day(-9)]: { 'p/m': bucket(1e6, 0, 0) }, [day(-6)]: { 'p/m': bucket(1e6, 2e6, 0) }, [day(0)]: { 'p/m': bucket(5e5, 1e6, 5e5) } } },
      solo: { id: 'solo', name: 'Solo', dirs: ['/s'], ...blank },
    },
    threads: { lone: { projectId: 'solo', dir: '/s', branch: 'b', worktree: '/w/lone', task: 't', createdAt: 1 } } }))
  const logs = { hub: [] }
  const ctx = fakeCtx({
    commands: { register: () => () => {} },
    webServer: { register: (r) => { if (r.path === '/sensencajo/state') route = r; return () => {} } },
    agents: { get: () => undefined },
    sessionController: { events: async ({ address }) => ({ records: logs[address.sessionId] ?? [], hasMore: false, cursor: 0 }) },
  })
  apply(ctx, { root })
  await wait(20)
  const state = async () => (await (await route.resource(new Request('http://x/sensencajo/state'))).json()).projects
  const [before] = await state()
  // Oldest first; the day 9 back is out of the window; $2 per million missed or written, $1 per million read from cache.
  assert.deepEqual(before.days.map((d) => d.day), [day(-6), day(-5), day(-4), day(-3), day(-2), day(-1), day(0)])
  assert.deepEqual([before.days[0], before.days[1], before.days[6]],
    [{ day: day(-6), cost: 4, coordinator: 0, cacheShare: 66, hit: 2e6, input: 3e6 }, { day: day(-5), cost: 0, coordinator: 0, cacheShare: null, hit: 0, input: 0 },
      { day: day(0), cost: 3, coordinator: 0, cacheShare: 50, hit: 1e6, input: 2e6 }])
  assert.deepEqual([before.todayCost, before.coordinatorToday, before.spend, before.coordinator.lastTurnAt], [3, 0, undefined, undefined],
    'priced without a budget; the budget figure stays budget-only; no turn end seen yet')

  // A coordinator turn with a call adds its figure, the oldest falling off past 12, and counts in today's coordinator part (p1#6).
  const call = { type: 'event', event: { type: 'assistant/message', seq: 1, time: Date.now(), data: { message: { source: { kind: 'model', provider: 'p', model: 'm' } }, usage: { inputTokens: 70, outputTokens: 1, cacheReadTokens: 900 } } } }
  logs.hub = [call]
  const end = (id, turn) => ctx.listeners['session/event']({ id }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
  await end('hub', 1)
  await wait(20)
  const [after] = await state()
  assert.deepEqual(after.contextHistory, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 970])
  assert.equal(after.coordinatorToday, (70 * 2 + 900) / 1e6)
  assert.equal(after.days[6].coordinator, after.coordinatorToday, "today's column stacks the same coordinator part (0028 p0#8)")
  assert.equal(typeof after.coordinator.lastTurnAt, 'number')
  // A coordinator turn with no new call adds nothing (p1#9); nor does a thread's turn.
  await end('hub', 2)
  await end('lone', 1)
  await wait(20)
  assert.deepEqual((await state())[0].contextHistory, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 970])

  // p1#7: a project with no coordinator still keeps what its thread said.
  const say = (id, text) => ctx.listeners['session/event']({ id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  await say('lone', 'Which port?\nStatus: question')
  await end('lone', 2)
  await wait(20)
  const lone = async () => (await state())[1].threads[0]
  const asked = await lone()
  assert.deepEqual([asked.lastStatus, typeof asked.lastReportAt], ['question', 'number'])
  ctx.dispose()
})
