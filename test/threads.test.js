import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import { GITHUB_WRITE_TOOLS, apply } from '../index.js'
import { parseCommand } from '../store.js'
import { CRITERIA, tmp, wait, fakeCtx } from './helpers.js'
// Threads lose session_send_message and rtk_run (0023 row 1) and GitHub's MCP write tools (0005 row 2).
const THREAD_DENY = ['session_send_message', 'rtk_run', ...GITHUB_WRITE_TOOLS]

test('a session created inside a project dir receives its memory once', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const ctx = fakeCtx({ commands: { register: (def) => { command = def; return () => {} } }, tools: {} })
  apply(ctx, { root, memoryMaxChars: 15 })
  const caller = { id: 'caller' }
  const add = await command.handler({ agent: caller, rawInput: `project add Dot ${repo}` })
  assert.equal(add.kind, 'success', add.text)
  mkdirSync(join(root, 'projects', 'dot', 'memory'), { recursive: true })
  writeFileSync(join(root, 'projects', 'dot', 'memory', 'MEMORY.md'), 'Use tabs.\n')

  const injected = []
  const tools = []
  const agent = (cwd, id = 's') => ({
    id, session: { header: { cwd } }, inject: (m) => injected.push(m),
    ctx: { effect: (fn) => fn(), tools: { register: (tool) => { tools.push([id, tool]); return () => {} } } },
  })
  await ctx.listeners['agent/created']({ agent: agent(join(repo, 'src')), source: 'startup' })
  await ctx.listeners['agent/created']({ agent: agent(join(repo, 'src')), source: 'resume' })
  await ctx.listeners['agent/created']({ agent: agent('/elsewhere', 'out'), source: 'startup' })
  assert.equal(injected.length, 1)
  assert.equal(injected[0].role, 'user')
  assert.match(injected[0].content[0].text, /<project-memory project="Dot">\nUse tabs\.\n<\/project-memory>/)

  // Past the budget the newest lines go in, after a count of the older ones; any session in the project reads the
  // whole file or a topic (0011 rows 2-4).
  const memoryDir = join(root, 'projects', 'dot', 'memory')
  writeFileSync(join(memoryDir, 'MEMORY.md'), '- old one\n- old two\n- newest fact\n')
  writeFileSync(join(memoryDir, 'api.md'), '- the API is REST\n')
  await ctx.listeners['agent/created']({ agent: agent(join(repo, 'src'), 'later'), source: 'startup' })
  assert.match(injected.at(-1).content[0].text, /">\n\[2 older lines omitted; read them with sensencajo_memory_read\]\n- newest fact\n</)
  assert.deepEqual(tools.map(([id, tool]) => [id, tool.name]), [['s', 'sensencajo_memory_read'], ['later', 'sensencajo_memory_read']], 'not outside every project')
  const read = tools[0][1]
  assert.equal(await read.execute({}), '- old one\n- old two\n- newest fact\n', 'the whole file, uncapped')
  assert.equal(await read.execute({ topic: 'api' }), '- the API is REST\n')
  assert.equal(await read.execute({ topic: 'db' }), 'no memory topic db; topics: api')
  await assert.rejects(read.execute({ topic: 'rules' }), /^Error: topic must be 1-40 lowercase letters, digits or hyphens, and not rules$/)
  await assert.rejects(read.execute({ topic: 'memory' }), /^Error: topic memory is the memory file itself; choose another name$/)
  assert.match(await read.execute({ topic: '' }), /^- old one\n/, 'an empty topic is no topic')
  writeFileSync(join(memoryDir, 'db.md'), '\n')
  assert.equal(await read.execute({ topic: 'db' }), 'memory topic db is empty')
  // Sessions already running when sensencajo loads get the tool too (once the first instance's save is on disk).
  await wait(300)
  const again = fakeCtx({ tools: {}, agents: { list: () => [agent(join(repo, 'web'), 'running')], get: () => undefined } })
  apply(again, { root, memoryMaxChars: 15 })
  assert.equal(tools.at(-1)[0], 'running')
  again.dispose()
  rmSync(memoryDir, { recursive: true })
  assert.equal(await read.execute({}), 'project dot has no memory yet')
  assert.equal(await read.execute({ topic: 'api' }), 'no memory topic api; topics: none')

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
  const sent = []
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
        return { agent: { id: options.sessionId, inject: (m) => sent.push(['inject', m]), followup: (m) => { followups.push(m); sent.push(['followup', m]) } }, dispose: async () => { disposed++ } }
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
  // 0030 row 1: the rules arrive as their own message right before the task, whatever the preset does to the system prompt.
  assert.deepEqual(sent.map(([how, m]) => [how, m.source.kind]), [['inject', 'sensencajo-protocol'], ['followup', 'user']])
  const rules = sent[0][1].content[0].text
  assert.match(rules, /^You are a thread of the sensencajo project Dot: a session on branch sensencajo\/dot-1 /)
  assert.match(rules, /\nStatus: done \| blocked \| question \| working\n/)
  // 0030 row 2: with pull requests off, a push only by a LOCKED grant, else the owner's.
  assert.match(rules, /\n- Commit your work on your branch\. Never merge or release, and never touch secrets\. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise the owner pushes\.\n/)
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
      get: () => undefined,
    },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'd'.repeat(40), repositoryRoot: repo }) },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm1' }) },
    modelController: { catalog: async () => catalog },
    agentPresets: { resolve: async (id) => ({ id: id ?? 'default' }), mount: async () => {} },
  })
  apply(ctx, { root, memoryMaxChars: 60, rulesMaxChars: 30, maxOpenThreads: 8 })
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo} preset=implement repos=o/r`)).kind, 'success')
  const stored = () => JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot
  await run('thread dot warm up')
  await wait(300)

  // Edit: a refused model writes nothing; an accepted one reaches the next thread; unnamed fields stay.
  const refused = await run('project edit dot provider=p model=nope name=Renamed')
  assert.equal(refused.kind, 'error')
  assert.match(refused.text, /unknown model "nope"/)
  const edited = await run('project edit dot provider=p model=flash name=Dot Prime')
  assert.equal(edited.kind, 'error', 'Prime is not key=value')
  const ok = await run('project edit dot provider=p model=flash name=DotPrime memory=notes.md')
  assert.equal(ok.kind, 'success', ok.text)
  assert.match(ok.text, /no file was moved/)
  await wait(300)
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
  assert.match((await run('memory append dot the build runs in CI only')).text,
    /past memoryMaxChars \(60\): sessions receive its newest lines up to that length, and read the older ones with sensencajo_memory_read$/)
  assert.match((await run(`memory set dot ${'x'.repeat(70)}`)).text, /cut at 60 characters$/)
  assert.equal(readFileSync(file, 'utf8'), `${'x'.repeat(60)}\n\n[memory cut at 60 characters]\n`)
  await run('memory set dot Use tabs, not spaces.')
  const next = (await run('thread dot follow the rules')).text.split(' ')[1]
  const [, message] = injected.findLast(([id, m]) => id === next && m.source.kind === 'sensencajo-memory')
  assert.match(message.content[0].text, /<project-memory project="DotPrime">\nUse tabs, not spaces\.\n<\/project-memory>/, 'the next thread receives the new memory')
  assert.equal((await run('memory set nope text')).kind, 'error')
  // Topics through the slash command; the index's over-limit note follows the new index line.
  const api = join(root, 'projects', 'dot', 'api.md')
  assert.match((await run('memory append dot topic=api use v2')).text, /^appended to memory topic api of dot at .*api\.md; topic api is new, so .*notes\.md now names it$/)
  assert.match((await run('memory append dot topic=api auth is bearer')).text, /api\.md$/)
  assert.match(readFileSync(api, 'utf8'), /^- \S+: use v2\n- \S+: auth is bearer\n$/)
  assert.match(readFileSync(file, 'utf8'), /^Use tabs, not spaces\.\n- \S+: topic api: use v2\n$/)
  assert.match((await run('memory append dot topic=db the schema lives in db/schema.sql')).text,
    /^appended to memory topic db of dot at .*db\.md; topic db is new, so .*notes\.md now names it; the file is \d+ characters, past memoryMaxChars \(60\)/)
  const indexBefore = readFileSync(file, 'utf8')
  assert.match((await run('memory append dot topic=notes x')).text, /topic notes is the memory file itself; choose another name$/, 'the index here is notes.md')
  const badTopic = await run('memory append dot topic=Rules x')
  assert.equal(badTopic.kind, 'error')
  assert.match(badTopic.text, /topic must be 1-40 lowercase letters, digits or hyphens, and not rules/)
  assert.equal(readFileSync(file, 'utf8'), indexBefore, 'a refused topic writes nothing')

  // Standing rules (0011 rows 5, 7): only the owner's command writes them; a fresh session gets them first, cut at rulesMaxChars.
  const rules = join(root, 'projects', 'dot', 'rules.md')
  assert.equal((await run('rules set dot  Never push.\nRun tests first. ')).text, `rules of dot saved at ${rules}`)
  assert.equal(readFileSync(rules, 'utf8'), 'Never push.\nRun tests first.\n')
  const ruled = (await run('thread dot obey the rules')).text.split(' ')[1]
  const [, ruledMessage] = injected.findLast(([id, m]) => id === ruled && m.source.kind === 'sensencajo-memory')
  assert.match(ruledMessage.content[0].text, /^<project-rules project="DotPrime">\nNever push\.\nRun tests first\.\n<\/project-rules>\n\n<project-memory project="DotPrime">\n/)
  assert.match((await run(`rules set dot ${'r'.repeat(40)}`)).text, /past rulesMaxChars \(30\): sessions receive its first 30$/)
  const long = (await run('thread dot long rules')).text.split(' ')[1]
  assert.match(injected.findLast(([id, m]) => id === long && m.source.kind === 'sensencajo-memory')[1].content[0].text, new RegExp(`\\n${'r'.repeat(30)}\\n\\n\\[rules cut at 30 characters\\]\\n</project-rules>`))
  assert.equal((await run('rules set dot')).text, 'rules of dot removed')
  assert.equal(existsSync(rules), false)
  assert.equal((await run('rules set dot')).text, 'rules of dot removed', 'removing nothing is fine')
  const plain = (await run('thread dot no rules')).text.split(' ')[1]
  assert.match(injected.findLast(([id, m]) => id === plain && m.source.kind === 'sensencajo-memory')[1].content[0].text, /^<project-memory /)
  assert.match((await run('rules set nope x')).text, /unknown project nope/)
  assert.match((await run('memory append dot topic=rules x')).text, /not rules/, 'no memory topic reaches rules.md')
  // Rules alone, with no memory; unreadable rules still let the memory in; the memory path is never the rules file.
  await run('rules set dot Never push.')
  await run('project edit dot memory=none.md')
  const alone = (await run('thread dot rules alone')).text.split(' ')[1]
  assert.match(injected.findLast(([id, m]) => id === alone && m.source.kind === 'sensencajo-memory')[1].content[0].text, /^<project-rules project="DotPrime">\nNever push\.\n<\/project-rules>$/)
  await run('rules set dot')
  await run('project edit dot memory=notes.md')
  mkdirSync(rules)
  for (const id of [ruled, long, plain]) assert.equal((await run(`thread resolve ${id}`)).kind, 'success', 'frees slots under the cap')
  const unreadable = (await run('thread dot unreadable rules')).text.split(' ')[1]
  assert.match(injected.findLast(([id, m]) => id === unreadable && m.source.kind === 'sensencajo-memory')[1].content[0].text, /^<project-memory /)
  rmSync(rules, { recursive: true })
  assert.match((await run('project edit dot memory=rules.md')).text, /memory path cannot be the standing rules file$/)
  assert.match((await run(`project edit dot memory=${rules}`)).text, /memory path cannot be the standing rules file$/)
  assert.match((await run(`project add Dot2 ${repo} memory=rules.md`)).text, /memory path cannot be the standing rules file$/)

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
  assert.deepEqual(tool().parameters.required, ['title', 'task'])
  await assert.rejects(tool().execute({ task: 'x', criteria: CRITERIA }, { agent: { id: hub } }), /^Error: dir must be one of: /, 'dir is needed unless escalating')
  assert.match(tool().description, /\nPresets a thread can run on:\n- implement — implement work\n- review-loop — review-loop work$/, 'one line per preset, from the registry')
  const spawn = (args) => tool().execute({ dir: repo, title: 'x', task: 'x', criteria: CRITERIA, ...args }, { agent: { id: hub } })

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
  const agent = { id: hub, session: { id: hub, header: {} }, ctx: { effect: (fn) => fn(), tools: { restrict: () => () => {}, register: (t) => { registered.push([hub, t]); return () => { t.gone = true } } } } }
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
  assert.deepEqual(denied, [{ deny: THREAD_DENY }])
  ctx.dispose()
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
  await assert.rejects(spawn.execute({ dir: realpathSync(repo), title: 'six', task: 'six', criteria: CRITERIA }, {}), new RegExp(`^Error: ${full}$`))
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

test('escalation: a failed thread restarts on the next rung from its branch, with a handoff (0020 P3)', async () => {
  const root = tmp()
  const repo = tmp()
  const repo2 = tmp()
  let command
  const routes = {}
  const created = []
  const registered = []
  const firsts = {}
  const ruled = []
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
          id: options.sessionId, inject: (m) => { if (m.source.kind === 'sensencajo-protocol') ruled.push(options.sessionId) }, followup: (m) => { firsts[options.sessionId] ??= m.content[0].text }, session: { id: options.sessionId, header: {} }, model: { select: () => {} },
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
    sessionController: { events: async () => ({ records: [], hasMore: false, cursor: 0 }), resolveAgent: async () => ({ agent: { followup: (m) => told.push(m.content[0].text), steer(m) { this.followup(m) } } }) },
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
  assert.deepEqual(tool().parameters.required, ['title', 'task'], 'dir may be left out when escalating')
  assert.equal(tool().parameters.properties.escalates.type, 'string')
  const spawn = (args) => tool().execute({ title: 'fix it', task: 'fix it', ...(args.escalates ? {} : { criteria: CRITERIA }), ...args }, { agent: { id: hub } })
  const threads = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads }
  // 0021 p1#4: the handoff first, so the task's criteria stay last; the escalation keeps the failed thread's contract (0022 row 3).
  const handoff = (branch, ran, report) => `Escalated from thread ${branch}, which ran on ${ran} and did not finish. Your worktree starts at its last commit; anything it left uncommitted is not here. Its last report:\n${report}\n\nfix it\n\nAcceptance criteria (name each under Verified):\nA1: it works; check: npm test`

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
  // 0030 row 1: an escalation is a fresh thread, sent the rules too.
  assert.ok(ruled.includes(b))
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
  // 0022 row 16: every started spawn counts a thread, every started escalation an escalation; refused ones count nothing.
  assert.deepEqual([state.projects[0].stats.threads, state.projects[0].stats.escalations], [state.projects[0].threads.length, state.projects[0].threads.filter((t) => t.escalatedFrom !== undefined).length])
  assert.deepEqual([byBranch['sensencajo/dot-1'].escalatedTo, byBranch['sensencajo/dot-2'].escalatedFrom, byBranch['sensencajo/dot-2'].escalatedTo], ['sensencajo/dot-2', 'sensencajo/dot-1', 'sensencajo/dot-3'])
  ctx.dispose()
})

test("a session's title: a coordinator goes by its project, a thread by one line, given to DSH once, before the first message (0045 rows 1-2, 7)", async () => {
  const root = tmp()
  const repo = tmp()
  let command
  let hub
  const registered = []
  const log = []
  const warns = []
  let made = 0
  let refuse = false
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, defaults: { ladder: [{ provider: 'p', model: 'cheap', effort: 'high' }] } }))
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        const session = { id: options.sessionId, header: {} }
        made++
        hub ??= session.id
        const agent = {
          id: session.id, session, inject: () => {}, followup: (m) => log.push(['message', session, m.content[0].text.split('\n')[0]]), model: { select: () => {} },
          ctx: { effect: (fn) => fn(), tools: { register: (tool) => { registered.push([session.id, tool]); return () => {} }, restrict: () => () => {} } },
        }
        await options.setup?.({}, agent)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: () => undefined,
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'cheap' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'cheap', reasoning: { efforts: [{ id: 'high' }] } }] }] }) },
    worktrees: { create: async (_a, { name }) => { log.push(['worktree']); return { path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo } } },
    sessionTitle: { rename: (session, title) => { if (refuse) throw new Error('not live'); log.push(['title', session, title]) } },
  }
  const ctx = fakeCtx(services)
  ctx.logger = { warn: (m) => warns.push(m), info: () => {} }
  apply(ctx, { root, maxOpenThreads: 9 })
  await wait(0)
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  assert.deepEqual(log.map(([kind, session, text]) => [kind, session.id, text.slice(0, 23)]), [['title', hub, 'Dot coordinator'], ['message', hub, 'You are the coordinator']])
  const tool = registered.find(([id, t]) => id === hub && t.name === 'sensencajo_spawn_thread')[1]
  assert.equal(tool.parameters.properties.title.description, "The thread's name, at most 60 characters: what changes, with the issue or pull request number if there is one, such as 'Keep errors when stop() retries (#1233)'. The owner sees it in the sidebar and the panel, and it titles the thread's pull request.")
  const spawn = (args) => tool.execute({ dir: repo, task: 'Long task', criteria: CRITERIA, ...args }, { agent: { id: hub } })
  const last = async () => { await wait(300); return Object.entries(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads).at(-1) }

  log.length = 0
  await spawn({ title: '  Keep   errors\t(#1233) \nand more' })
  const [first, record] = await last()
  assert.equal(record.title, 'Keep errors (#1233)')
  assert.deepEqual(log.map(([kind, session, text]) => [kind, session?.id, text]), [['worktree', undefined, undefined], ['title', first, 'Keep errors (#1233)'], ['message', first, 'Long task']])
  // No title or a blank one is refused before any session exists; the owner's own thread keeps DSH's title.
  log.length = 0
  const before = made
  const untold = /^Error: title is required: name the thread in at most 60 characters, what changes, with the issue or pull request number if there is one$/
  for (const args of [{}, { title: '' }, { title: ' \n ' }, { title: ' ', escalates: '' }]) await assert.rejects(spawn(args), untold)
  assert.deepEqual([log, made, (await last())[0]], [[], before, first])
  await run('thread dot by hand')
  assert.deepEqual(log.map(([kind]) => kind), ['worktree', 'message'])
  const [byHandId, byHand] = await last()
  assert.ok(!('title' in byHand))
  // An escalation may leave its title out, or blank; one that replaces an untitled thread stays untitled.
  await spawn({ title: ' ', escalates: byHand.branch })
  const [, replaced] = await last()
  assert.deepEqual([replaced.escalatedFrom, 'title' in replaced], [byHandId, false])
  assert.ok(log.every(([kind]) => kind !== 'title'))
  for (const title of [7, null]) await assert.rejects(spawn({ title }), /^Error: title must be a string$/)
  // An escalation goes by the failed thread's title unless it is given its own.
  await spawn({ escalates: 'sensencajo/dot-1' })
  assert.deepEqual([(await last())[1].title, log.at(-2)[2]], ['Keep errors (#1233)', 'Keep errors (#1233)'])
  const [, { branch: again }] = await last()
  await spawn({ escalates: again, title: 'Second try', provider: 'p', model: 'cheap' })
  assert.equal((await last())[1].title, 'Second try')
  // DSH refusing the title, or having no title service, never stops the thread.
  refuse = true
  assert.match(await spawn({ title: 'Refused' }), /^thread session-\S+ started on /)
  const [refused] = await last()
  assert.deepEqual(warns.filter((w) => w.includes('titled')), [`sensencajo: ${refused} not titled: not live`])
  assert.equal(log.at(-1)[0], 'message')
  // Nor a coordinator: its brief still goes out (row 7).
  const coordinate = async (name) => {
    await run(`project add ${name} ${realpathSync(tmp())}`)
    const { kind, text } = await run(`project coordinator ${name.toLowerCase()}`)
    assert.equal(kind, 'success', text)
    assert.deepEqual([log.at(-1)[0], log.at(-1)[1].id], ['message', text.split(' ')[1]])
    return text.split(' ')[1]
  }
  const untitled = await coordinate('Two')
  assert.equal(warns.filter((w) => w.includes('titled')).at(-1), `sensencajo: ${untitled} not titled: not live`)
  delete services.sessionTitle
  assert.match(await spawn({ title: 'No service' }), /^thread session-\S+ started on /)
  await coordinate('Three')
  assert.equal(warns.filter((w) => w.includes('titled')).length, 2)
  ctx.dispose()
})

test('contract: the spawn tool takes it as fields, refuses a bad one before any session, sends it criteria last and keeps it (0022 rows 1-3)', async () => {
  const root = tmp()
  const repo = tmp()
  let command
  const created = []
  const registered = []
  const firsts = {}
  writeFileSync(join(root, 'store.json'), JSON.stringify({ format: 1, defaults: { ladder: [{ provider: 'p', model: 'cheap', effort: 'high' }, { provider: 'p', model: 'cheap', effort: 'max' }] } }))
  const ctx = fakeCtx({
    commands: { register: (def) => { command = def; return () => {} } },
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
      get: () => undefined,
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'cheap' }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'cheap', reasoning: { efforts: [{ id: 'high' }, { id: 'max' }] } }] }] }) },
    worktrees: { create: async (_a, { name }) => ({ path: `/w/${name}`, branch: name, baseCommit: 'e'.repeat(40), repositoryRoot: repo }) },
  })
  apply(ctx, { root, maxOpenThreads: 8 })
  await wait(0)
  const run = (rawInput) => command.handler({ agent: { id: 'user' }, rawInput })
  assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
  assert.equal((await run('project coordinator dot')).kind, 'success')
  const hub = created.at(-1).sessionId
  const tool = registered.find(([id, t]) => id === hub && t.name === 'sensencajo_spawn_thread')[1]
  assert.deepEqual(Object.keys(tool.parameters.properties).filter((k) => ['spec', 'decisions', 'scope', 'criteria'].includes(k)), ['spec', 'decisions', 'scope', 'criteria'])
  // DSH's tool-schema subset has no minItems or maxItems: the bound lives in code and in the description.
  const keywords = (node) => Object.entries(node).flatMap(([k, v]) => [k, ...(v && typeof v === 'object' ? keywords(v) : [])])
  assert.ok(!keywords(tool.parameters).some((k) => ['minItems', 'maxItems', 'minLength', 'pattern'].includes(k)))
  assert.match(tool.parameters.properties.criteria.description, /1 to 30 of them/)
  const spawn = (args) => tool.execute({ dir: repo, title: 'Add the parser', task: 'Add the parser. Context: src/parse.js', ...args }, { agent: { id: hub } })
  const threads = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads }

  // Refused before any session exists.
  const before = created.length
  await assert.rejects(spawn({}), /^Error: criteria must list 1 to 30 items$/)
  await assert.rejects(spawn({ criteria: CRITERIA, decisions: [{ id: 'D1', grade: 'SOFT', text: 'x' }] }), /^Error: decision D1 needs a grade of LOCKED, ASSUMED or OPEN$/)
  await assert.rejects(spawn({ criteria: CRITERIA, scope: 'src' }), /^Error: scope must be a list of globs$/)
  assert.equal(created.length, before)

  // The first message is the task, then the contract, criteria last; the record keeps it.
  const contract = {
    spec: '/home/o/specs/parser.md',
    decisions: [{ id: 'D1', grade: 'LOCKED', text: 'the AST shape stays' }],
    scope: ['src/parse.js', 'test/parse.test.js'],
    criteria: [{ id: 'A1', text: 'parses a + b', check: 'node --test test/parse.test.js' }],
  }
  await spawn(contract)
  const a = created.at(-1).sessionId
  assert.equal(firsts[a], [
    'Add the parser. Context: src/parse.js', '',
    'Decisions:', 'D1 LOCKED: the AST shape stays',
    'Change only: src/parse.js, test/parse.test.js',
    'Spec: /home/o/specs/parser.md',
    'Acceptance criteria (name each under Verified):', 'A1: parses a + b; check: node --test test/parse.test.js',
  ].join('\n'))
  assert.deepEqual((await threads())[a].contract, contract)

  // An escalation keeps the failed thread's contract; a field it gives replaces that field only.
  const criteria = [{ id: 'A2', text: 'parses a * b', check: 'node --test test/parse.test.js' }]
  await tool.execute({ task: 'Add the parser, again.', escalates: 'sensencajo/dot-1', criteria }, { agent: { id: hub } })
  const b = created.at(-1).sessionId
  assert.deepEqual((await threads())[b].contract, { ...contract, criteria })
  assert.ok(firsts[b].startsWith('Escalated from thread sensencajo/dot-1'))
  assert.ok(firsts[b].endsWith('Add the parser, again.\n\nDecisions:\nD1 LOCKED: the AST shape stays\nChange only: src/parse.js, test/parse.test.js\nSpec: /home/o/specs/parser.md\nAcceptance criteria (name each under Verified):\nA2: parses a * b; check: node --test test/parse.test.js'))

  // The owner's slash command spawns without a contract, and escalating such a thread with only some fields is refused.
  assert.equal((await run('thread dot look around')).kind, 'success')
  const c = created.at(-1).sessionId
  assert.equal(firsts[c], 'look around')
  assert.equal((await threads())[c].contract, undefined)
  const made = created.length
  await assert.rejects(tool.execute({ task: 'again', escalates: 'sensencajo/dot-3', scope: ['src/**'] }, { agent: { id: hub } }), /^Error: criteria must list 1 to 30 items$/)
  assert.equal(created.length, made)
})

test('resolved threads are archived 24 hours after they were resolved; a refusal waits an hour (0030 P2)', async () => {
  const at = (text) => Date.parse(`${text}Z`)
  const hour = 3_600_000
  const now0 = at('2026-12-21T12:00')
  mock.timers.enable({ apis: ['Date', 'setInterval'], now: now0 })
  let ctx
  try {
    const root = tmp()
    const repo = tmp()
    const thread = (n, extra = {}) => ({ projectId: 'dot', task: `task ${n}`, branch: `sensencajo/dot-${n}`, worktree: join(repo, `w${n}`), state: 'resolved', resolvedAt: now0 - 25 * hour, createdAt: 1, ...extra })
    writeFileSync(join(root, 'store.json'), JSON.stringify({
      format: 1, defaults: {}, usageCursors: {},
      projects: { dot: { id: 'dot', name: 'Dot', dirs: [repo] } },
      threads: {
        old: thread(1),
        fresh: thread(2, { resolvedAt: now0 - 24 * hour + 2 * 60000 }),
        legacy: thread(3, { resolvedAt: undefined }),
        prOpen: thread(4, { pr: { state: 'open', url: 'https://github.com/o/r/pull/1', number: 1 } }),
        legacyPr: thread(13, { resolvedAt: undefined, pr: { state: 'open', url: 'https://github.com/o/r/pull/3', number: 3 } }),
        prMerged: thread(5, { pr: { state: 'merged', url: 'https://github.com/o/r/pull/2', number: 2 } }),
        running: thread(6),
        refused: thread(7),
        idle: thread(8, { state: undefined }),
        gone: thread(9, { removedAt: 1 }),
        done: thread(10),
        reopened: thread(11, { state: undefined, resolvedAt: undefined }),
      },
    }))
    const archived = ['done']
    const calls = []
    const warned = []
    let refuse = true
    let command
    const busy = new Set(['running'])
    ctx = fakeCtx({
      commands: { register: (def) => { command = def; return () => {} } },
      agents: { get: (id) => (busy.has(id) ? { status: 'running', model: { current: () => undefined } } : undefined) },
      worktrees: { cleanupOf: async () => null },
      workspaceRegistry: {
        get archivedSessionIds() { return archived },
        archiveSession: async (id) => {
          calls.push(id)
          if (id === 'refused' && refuse) throw Object.assign(new Error('busy'), { activity: [{ kind: 'job' }] })
          archived.push(id)
        },
      },
    })
    ctx.logger = { info: () => {}, warn: (m) => warned.push(m) }
    apply(ctx, { root })
    const minutes = async (n) => { for (let i = 0; i < n; i++) { mock.timers.tick(60000); await wait(5) } }
    const stored = async () => { await wait(300); return JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).threads }

    await minutes(1)
    assert.deepEqual([...calls].sort(), ['old', 'prMerged', 'refused'], 'past 24 hours, not running, no open pull request; an archived one is not archived again')
    assert.match(warned.at(-1), /^sensencajo: thread refused not archived after 24 hours resolved, tried again in an hour: thread refused is still working \(job\)/)
    // Resolved before resolvedAt existed: its 24 hours start at this pass, a pull request open or not.
    const first = await stored()
    assert.deepEqual([first.legacy.resolvedAt, first.legacyPr.resolvedAt], [now0 + 60000, now0 + 60000])
    await minutes(1)
    assert.deepEqual(calls.slice(3), ['fresh'], 'exactly 24 hours after it was resolved')
    // The refusal waits an hour, kept in memory; the running one waits until its turn ends.
    refuse = false
    await minutes(57)
    assert.deepEqual(calls.slice(4), [])
    busy.delete('running')
    await minutes(1)
    assert.deepEqual(calls.slice(4), ['running'])
    await minutes(1)
    assert.deepEqual(calls.slice(5), ['refused'])
    // The owner unarchives one: not archived again at once, but 24 hours on.
    archived.splice(archived.indexOf('old'), 1)
    await minutes(1)
    assert.equal((await stored()).old.resolvedAt, Date.now())
    await minutes(10)
    assert.deepEqual(calls.slice(6), [])

    // Resolving stamps resolvedAt; the turn that reopens the thread clears it with the state.
    assert.equal((await command.handler({ agent: { id: 'user' }, rawInput: 'thread resolve reopened' })).kind, 'success')
    assert.equal((await stored()).reopened.resolvedAt, Date.now())
    await ctx.listeners['session/event']({ id: 'reopened' }, { type: 'turn/start', data: { turn: 2 } })
    const after = (await stored()).reopened
    assert.deepEqual([after.state, after.resolvedAt], [undefined, undefined])
    await minutes(24 * 60)
    assert.ok(!['reopened', 'idle', 'gone', 'prOpen', 'legacyPr'].some((id) => calls.includes(id)))
    assert.ok(calls.includes('legacy'), 'the legacy thread 24 hours after its first pass')
    assert.equal(calls.filter((id) => id === 'old').length, 2, 'the unarchived one 24 hours after it was unarchived')
  } finally {
    ctx?.dispose()
    mock.timers.reset()
  }
})
