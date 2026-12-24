import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import { apply } from '../index.js'
import { fakeCtx, settle, tmp, wait } from './helpers.js'

/** A gh on PATH that logs each call and answers from <dir>/answers.json: { default, create: 'ok' | 'exists' | 'fail' }. */
function fakeGh() {
  const dir = tmp()
  const gh = join(dir, 'gh')
  writeFileSync(gh, `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs')
const dir = ${JSON.stringify(dir)}
const args = process.argv.slice(2)
let input = ''
try { input = readFileSync(0, 'utf8') } catch {}
appendFileSync(dir + '/calls.jsonl', JSON.stringify({ args, input, cwd: process.cwd() }) + '\\n')
const answers = JSON.parse(readFileSync(dir + '/answers.json', 'utf8'))
if (args[0] === 'repo') { process.stdout.write(answers.default + '\\n'); process.exit(0) }
if (answers.create === 'exists') { process.stderr.write('a pull request for branch "x" into branch "main" already exists:\\nhttps://github.com/o/r/pull/9\\n'); process.exit(1) }
if (answers.create === 'fail') { process.stderr.write('GraphQL: Head sha can\\'t be blank\\nmore detail\\n'); process.exit(1) }
process.stdout.write('Creating pull request\\nhttps://github.com/o/r/pull/7\\n')
`)
  chmodSync(gh, 0o755)
  // A git that logs each push and runs the real one, so the test sees the exact refspec (row 1).
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim()
  writeFileSync(join(dir, 'git'), `#!/bin/sh
case " $* " in *" push "*) printf '%s\\n' "$*" >> ${JSON.stringify(join(dir, 'pushes.log'))} ;; *" fetch "*) printf '%s\\n' "$*" >> ${JSON.stringify(join(dir, 'fetches.log'))} ;; esac
exec ${JSON.stringify(realGit)} "$@"
`)
  chmodSync(join(dir, 'git'), 0o755)
  const pushes = () => (existsSync(join(dir, 'pushes.log')) ? readFileSync(join(dir, 'pushes.log'), 'utf8').trim().split('\n') : [])
  const fetches = () => (existsSync(join(dir, 'fetches.log')) ? readFileSync(join(dir, 'fetches.log'), 'utf8').trim().split('\n') : [])
  const answer = (answers) => writeFileSync(join(dir, 'answers.json'), JSON.stringify({ default: 'main', create: 'ok', ...answers }))
  answer({})
  const calls = () => (existsSync(join(dir, 'calls.jsonl')) ? readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])
  return { dir, answer, calls, pushes, fetches }
}

const sh = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim()

test('pull requests: resolve pushes the branch and opens its pull request, bound and watched; merge archives the thread (0005 P1)', async () => {
  const gh = fakeGh()
  const savedPath = process.env.PATH
  process.env.PATH = `${gh.dir}:${savedPath}`
  try {
    const root = tmp()
    const repo = tmp()
    const origin = tmp()
    const pool = tmp()
    sh(origin, 'init', '-q', '--bare')
    sh(repo, 'init', '-q', '-b', 'main')
    sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'base')
    sh(repo, 'remote', 'add', 'origin', origin)
    const routes = {}
    const created = []
    let command
    const archiveCalls = []
    const tracked = []
    const watches = []
    const sections = []
    const injected = []
    const denied = []
    const warns = []
    let refuseArchive = false
    const agents = new Map()
    let latest
    const forge = {
      repositoryFromRemote: () => ({ forge: 'github', host: 'github.com', owner: 'o', name: 'r' }),
      changeRequestFromUrl: (url) => ({ repository: { forge: 'github', host: 'github.com', owner: 'o', name: 'r' }, number: Number(url.split('/').at(-1)) }),
      watch: (ref, listener) => {
        const watch = { ref, listener, stopped: false }
        watches.push(watch)
        return () => { watch.stopped = true }
      },
      latest: () => latest,
    }
    const services = {
      webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
      commands: { register: (c) => { command = c; return () => {} } },
      agents: {
        get: () => undefined,
        create: async (options) => {
          created.push(options)
          const agent = {
            id: options.sessionId,
            followup: () => {},
            inject: (m) => injected.push([options.sessionId, m]),
            ctx: {
              effect: (fn) => fn(),
              inject: (_names, fn) => { fn({ systemPrompt: { section: (section) => sections.push([options.sessionId, section]) } }); return { dispose: () => {} } },
              tools: { register: () => () => {}, restrict: (filter) => { denied.push([options.sessionId, filter.deny]); return () => {} } },
            },
          }
          agent.session = { id: options.sessionId }
          agents.set(agent.id, agent)
          await options.setup?.({}, agent)
          await ctx.listeners['agent/created']?.({ agent })
          return { agent, dispose: async () => {} }
        },
      },
      agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) },
      sessionController: { resolveAgent: async (id) => ({ agent: { session: { id }, followup: () => {} } }) },
      worktrees: {
        create: async (_agent, { name }) => {
          const path = join(pool, name.replace('/', '-'))
          sh(repo, 'worktree', 'add', '-q', '-b', name, path)
          return { path, branch: name, baseCommit: sh(repo, 'rev-parse', 'HEAD'), repositoryRoot: repo }
        },
        cleanupOf: async () => null,
      },
      workspaceRegistry: {
        archivedSessionIds: [],
        archiveSession: async (id, options) => {
          archiveCalls.push([id, options])
          if (refuseArchive) throw Object.assign(new Error('busy'), { activity: [{ kind: 'turn' }] })
          services.workspaceRegistry.archivedSessionIds.push(id)
        },
      },
      forgeSession: { track: (session, url) => tracked.push([session.id, url]) },
      tools: {},
    }
    const ctx = fakeCtx(services)
    ctx.logger = { warn: (m) => warns.push(m), info: () => {} }
    apply(ctx, { root })
    const run = (raw) => command.handler({ agent: { id: 'user' }, rawInput: raw })
    const post = async (path, body) => {
      const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
      const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
      await routes[path].handler(req, res, { principal: { kind: 'owner' } })
      return [res.status, res.body]
    }
    const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json())
    const pr = async (id) => (await state()).projects[0].threads.find((t) => t.sessionId === id).pr
    const until = async (check) => { for (let i = 0; i < 200 && !(await check()); i++) await wait(10) }
    const commit = (id, file) => {
      const wt = join(pool, `sensencajo-dot-${created.findIndex((o) => o.sessionId === id) + 1}`)
      writeFileSync(join(wt, file), 'x')
      sh(wt, 'add', file)
      sh(wt, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', file)
    }

    // Row 4: the setting needs DSH's forge, and the state says whether it is there.
    assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
    assert.deepEqual(await run('project edit dot pullRequests=on'), { kind: 'error', text: "sensencajo: pull requests need DSH's Change requests & worktrees plugin" })
    assert.equal((await state()).forge, false)
    services.forge = forge
    assert.equal((await state()).forge, true)
    assert.match((await post('/sensencajo/project', { id: 'dot', changes: { pullRequests: 'yes' } }))[1].error, /pullRequests must be true or false/)
    assert.equal((await run('project edit dot pullRequests=on')).kind, 'success')
    assert.equal((await state()).projects[0].pullRequests, true)

    // Row 5: nothing after the base commit, nothing to open.
    for (let i = 1; i <= 5; i++) assert.equal((await run(`thread dot Task ${i}\n  second line`)).kind, 'success')
    const [a, b, c, d, e] = created.map((o) => o.sessionId)
    // 0030 rows 1-2: the rules a thread is sent as a message carry the pull request form of the push line.
    assert.match(injected.find(([id, m]) => id === a && m.source.kind === 'sensencajo-protocol')[1].content[0].text,
      /\n- Commit your work on your branch\. Never merge or release, and never touch secrets\. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise, when the coordinator accepts your work, sensencajo pushes your branch and opens its pull request; the owner merges\. Failed checks/)
    // Row 2 as amended: threads are denied GitHub's MCP write tools.
    for (const tool of ['mcp__github__create_pull_request', 'mcp__github__merge_pull_request', 'mcp__github__push_files']) assert.ok(denied.find(([id]) => id === a)[1].includes(tool), tool)
    const branch = (id) => `sensencajo/dot-${created.findIndex((o) => o.sessionId === id) + 1}`
    // p1#8: with the forge gone, resolve says no pull request opens.
    delete services.forge
    assert.deepEqual(await run(`thread resolve ${a}`), { kind: 'success', text: `thread ${a} resolved; it reopens when it starts a new turn; no pull request: DSH's Change requests & worktrees plugin is off` })
    services.forge = forge
    assert.deepEqual(await run(`thread resolve ${a}`), { kind: 'success', text: `thread ${a} resolved; it reopens when it starts a new turn; its pull request opens if its branch has new commits` })
    await until(async () => (await state()).projects[0].threads.find((t) => t.sessionId === a).pr === undefined)
    await settle()
    assert.equal(await pr(a), undefined)
    assert.deepEqual(gh.calls(), [], 'no push and no gh without commits')

    // Rows 1, 2, 5, 6, 8: push the branch itself, open with the title as one argument and the body on stdin, bind, watch.
    commit(a, 'a.txt')
    assert.equal((await run(`thread resolve ${a}`)).text.endsWith('its pull request opens if its branch has new commits'), true)
    await until(async () => (await pr(a))?.state === 'open')
    assert.equal(sh(origin, 'rev-parse', branch(a)), sh(repo, 'rev-parse', branch(a)), 'origin holds the thread branch')
    assert.deepEqual(gh.pushes(), [`-C ${join(pool, 'sensencajo-dot-1')} push origin ${branch(a)}:${branch(a)}`], 'exactly this push, never forced')
    const create = gh.calls().find((call) => call.args[0] === 'pr')
    assert.deepEqual(create.args, ['pr', 'create', '--repo=github.com/o/r', `--head=${branch(a)}`, '--title=Task 1', '--body-file', '-'])
    // p1#10: origin's repository, named for gh, not gh's own pick.
    assert.deepEqual(gh.calls()[0].args, ['repo', 'view', 'github.com/o/r', '--json', 'defaultBranchRef', '--jq', '.defaultBranchRef.name'])
    assert.equal(create.input, `Opened by sensencajo for thread ${branch(a)} of project Dot.`)
    assert.deepEqual(tracked, [[a, 'https://github.com/o/r/pull/7']])
    assert.equal(watches.length, 1)
    assert.deepEqual(watches[0].ref.number, 7)
    const opened = await pr(a)
    assert.deepEqual({ ...opened, openedAt: 0 }, { url: 'https://github.com/o/r/pull/7', number: 7, state: 'open', rounds: 0, openedAt: 0 })
    // While watched, the state carries the forge's latest reading.
    latest = { snapshot: { state: 'open', checksRollup: 'pending', reviewDecision: 'review-required', mergeability: 'mergeable', mergeReady: false, unresolvedThreads: 2 } }
    assert.deepEqual([(await pr(a)).checks, (await pr(a)).review, (await pr(a)).mergeability, (await pr(a)).mergeReady, (await pr(a)).unresolved], ['pending', 'review-required', 'mergeable', false, 2])
    latest = undefined
    // A second resolve opens nothing more.
    const callsBefore = gh.calls().length
    assert.equal((await run(`thread resolve ${a}`)).text, `thread ${a} resolved; it reopens when it starts a new turn`)
    await settle()
    assert.equal(gh.calls().length, callsBefore)

    // p1#3: a pull request the branch already has becomes the thread's.
    commit(b, 'b.txt')
    gh.answer({ create: 'exists' })
    const binder = services.forgeSession
    delete services.forgeSession
    await run(`thread resolve ${b}`)
    await until(async () => (await pr(b))?.state === 'open')
    services.forgeSession = binder
    assert.equal((await pr(b)).url, 'https://github.com/o/r/pull/9')
    // p1#8: not bound without forgeSession, and the log says so.
    assert.equal(tracked.length, 1)
    assert.ok(warns.some((w) => w.includes('pull request https://github.com/o/r/pull/9 not bound') && w.includes('no forgeSession service')))

    // Row 7: a failure keeps its first line and is not retried; the owner's retry opens it (p1#2).
    commit(c, 'c.txt')
    gh.answer({ create: 'fail' })
    await run(`thread resolve ${c}`)
    await until(async () => (await pr(c))?.state === 'failed')
    assert.equal((await pr(c)).error, "GraphQL: Head sha can't be blank")
    gh.answer({})
    assert.match((await post('/sensencajo/thread/pr', { sessionId: a }))[1].error, /already has pull request https:\/\/github\.com\/o\/r\/pull\/7/)
    assert.match((await post('/sensencajo/thread/pr', { sessionId: d }))[1].error, /is not resolved/)
    assert.deepEqual(await post('/sensencajo/thread/pr', { sessionId: c }), [200, { ok: true, text: 'pull request https://github.com/o/r/pull/7 opened' }])

    // Row 1: never the default branch.
    commit(d, 'd.txt')
    gh.answer({ default: branch(d) })
    await run(`thread resolve ${d}`)
    await until(async () => (await pr(d))?.state === 'failed')
    assert.equal((await pr(d)).error, `${branch(d)} is the repository's default branch; sensencajo pushes only a thread's own branch`)
    assert.throws(() => sh(origin, 'rev-parse', '--verify', '-q', branch(d)), 'not pushed')
    assert.ok(gh.pushes().every((line) => !line.includes(branch(d))))

    // p1#10: an origin the forge does not serve is not pushed.
    commit(e, 'e.txt')
    gh.answer({})
    forge.repositoryFromRemote = () => undefined
    await run(`thread resolve ${e}`)
    await until(async () => (await pr(e))?.state === 'failed')
    forge.repositoryFromRemote = () => ({ forge: 'github', host: 'github.com', owner: 'o', name: 'r' })
    assert.equal((await pr(e)).error, `origin ${origin} is not a repository DSH's forge serves`)

    // Row 13 and p1#5: merged archives the thread and stops watching; a refused archive is tried again a minute later.
    refuseArchive = true
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
      watches[0].listener({ key: 'k', fetchedAt: 1, snapshot: { state: 'merged' } })
      for (let i = 0; i < 20; i++) await settle()
      assert.deepEqual(archiveCalls, [[a, {}]])
      assert.ok(!services.workspaceRegistry.archivedSessionIds.includes(a))
      refuseArchive = false
      mock.timers.tick(60_000)
      for (let i = 0; i < 20; i++) await settle()
    } finally {
      mock.timers.reset()
    }
    assert.deepEqual(archiveCalls, [[a, {}], [a, {}]])
    assert.ok(services.workspaceRegistry.archivedSessionIds.includes(a))
    assert.equal((await pr(a)).state, 'merged')
    assert.equal(watches[0].stopped, true)
    assert.match((await post('/sensencajo/thread/pr', { sessionId: a }))[1].error, /pull request https:\/\/github\.com\/o\/r\/pull\/7 is merged/)
    const closing = watches.find((w) => w.ref.number === 9)
    closing.listener({ key: 'k', fetchedAt: 1, failure: { code: 'unavailable', message: 'x' } })
    closing.listener({ key: 'k', fetchedAt: 2, snapshot: { state: 'closed' } })
    await settle()
    assert.equal((await pr(b)).state, 'closed')
    assert.equal(archiveCalls.length, 2)
    assert.equal((await state()).projects[0].threads.find((t) => t.sessionId === b).state, 'resolved')

    // Row 14: both protocols say a resolve opens the pull request and rounds come back to the thread, only while the setting is on.
    assert.equal((await run('project coordinator dot')).kind, 'success')
    const text = (id) => {
      const found = sections.find(([sid]) => sid === id)
      assert.ok(found, `no section for ${id}; have ${JSON.stringify(sections.map(([sid, x]) => [sid, x.name]))}`)
      return found[1].text()
    }
    const hub = created.at(-1).sessionId
    // Equipped as a coordinator once the project names it, as after DSH reloads it.
    await ctx.listeners['agent/disposed']({ agent: agents.get(hub) })
    await ctx.listeners['agent/created']({ agent: agents.get(hub) })
    assert.match(text(c), /\n- Commit your work on your branch\. Never merge or release, and never touch secrets\. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise, when the coordinator accepts your work, sensencajo pushes your branch and opens its pull request; the owner merges\. Failed checks, conflicts and review comments may come back to you as <pr-feedback>: fix what is right, commit, and answer each review thread under "Replies:"\.\n- End every turn/)
    assert.match(text(hub), /\nIn this project, resolving a thread opens its pull request from the thread's branch\. sensencajo sends failed checks and review comments back to the thread itself\.\n/)
    delete services.forge
    assert.match(text(c), /\n- Commit your work on your branch\. Never merge or release, and never touch secrets\. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise the owner pushes\.\n/)
    assert.ok(!text(hub).includes('opens its pull request'))
    services.forge = forge
    assert.equal((await run('project edit dot pullRequests=off')).kind, 'success')
    assert.ok(!text(c).includes('<pr-feedback>') && !text(hub).includes('opens its pull request'))
    assert.equal((await state()).projects[0].pullRequests, false)
    assert.equal((await run('project edit dot pullRequests=on')).kind, 'success')

    // Row 8: at the next start, every pull request still open is watched again.
    ctx.dispose()
    assert.ok(watches.every((w) => w.stopped))
    const before = watches.length
    // p1#6 and p1#5: a restart mid-opening, and a merge whose archive never ran.
    const saved = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
    saved.threads[d].pr = { state: 'opening', openedAt: 1 }
    saved.threads[d].title = 'Keep the d file (#4)'
    saved.threads[e].pr = { url: 'https://github.com/o/r/pull/11', number: 11, state: 'merged', rounds: 0, openedAt: 1 }
    writeFileSync(join(root, 'store.json'), JSON.stringify(saved))
    const again = fakeCtx(services)
    apply(again, { root })
    assert.deepEqual(watches.slice(before).map((w) => w.ref.number), [7], 'only thread c\'s pull request is still open')
    assert.deepEqual((await pr(d)), { state: 'failed', openedAt: 1, error: 'DSH restarted while it was being opened' })
    // 0045 row 4: a thread's title is its pull request's, not its task's first line.
    gh.answer({})
    assert.equal((await post('/sensencajo/thread/pr', { sessionId: d }))[0], 200)
    assert.equal(gh.calls().at(-1).args[4], '--title=Keep the d file (#4)')
    await until(async () => services.workspaceRegistry.archivedSessionIds.includes(e))
    assert.deepEqual(archiveCalls.at(-1), [e, {}])
  } finally {
    process.env.PATH = savedPath
  }
})

test('pull requests: failed checks, a conflict and unanswered review threads go back to the thread in up to 3 rounds (0005 P2)', async () => {
  const gh = fakeGh()
  const savedPath = process.env.PATH
  process.env.PATH = `${gh.dir}:${savedPath}`
  try {
    const root = tmp()
    const repo = tmp()
    const origin = tmp()
    const pool = tmp()
    sh(origin, 'init', '-q', '--bare')
    sh(repo, 'init', '-q', '-b', 'main')
    sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'base')
    sh(repo, 'remote', 'add', 'origin', origin)
    sh(repo, 'push', '-q', 'origin', 'main')
    const routes = {}
    const created = []
    let command
    const watches = []
    const sent = []
    const replies = []
    let review = { headSha: 'h', threads: [] }
    let reads = 0
    const forge = {
      repositoryFromRemote: () => ({ forge: 'github', host: 'github.com', owner: 'o', name: 'r' }),
      changeRequestFromUrl: (url) => ({ repository: { forge: 'github', host: 'github.com', owner: 'o', name: 'r' }, number: Number(url.split('/').at(-1)) }),
      watch: (ref, listener) => { watches.push({ ref, listener }); return () => {} },
      latest: () => undefined,
      readReview: async () => { reads += 1; return review },
      fetchChecks: async () => ({ checks: [{ name: 'lint', workflow: null, state: 'failure', url: null }] }),
      writeReview: async (ref, write) => { replies.push(write); return { ok: true } },
    }
    const services = {
      webServer: { register: (r) => { routes[r.path] = r; return () => {} } },
      commands: {
        register: (c) => { command = c; return () => {} },
        find: (_agent, name) => (name === 'compact' ? {} : undefined),
        execute: (agent, line) => { compacted.push([agent.session.id, line, sent.length]); return Promise.resolve({ commandId: 'c', result: { kind: 'success', text: 'No compactable history yet.' } }) },
      },
      agents: {
        get: () => undefined,
        create: async (options) => {
          created.push(options)
          const agent = { id: options.sessionId, followup: () => {}, ctx: { effect: (fn) => fn(), inject: () => ({ dispose: () => {} }), tools: { register: () => () => {}, restrict: () => () => {} } } }
          agent.session = { id: options.sessionId }
          await options.setup?.({}, agent)
          return { agent, dispose: async () => {} }
        },
      },
      agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) },
      sessionController: { resolveAgent: async (id) => ({ agent: { session: { id }, followup: (m) => sent.push([id, m]) } }) },
      worktrees: {
        create: async (_agent, { name }) => {
          const path = join(pool, name.replace('/', '-'))
          sh(repo, 'worktree', 'add', '-q', '-b', name, path)
          return { path, branch: name, baseCommit: sh(repo, 'rev-parse', 'HEAD'), repositoryRoot: repo }
        },
        cleanupOf: async () => null,
      },
      workspaceRegistry: { archivedSessionIds: [], archiveSession: async () => {} },
      forgeSession: { track: () => {} },
      forge,
      // A thread past the limit is summarized before its round (0035 row 2).
      tokenMeter: { contextPressure: () => ({ pressureTokens: pressure, contextWindow: 1000000 }) },
      // 0041 row 1: the thread's background jobs.
      jobs: { list: (caller) => roundJobs.map((job) => ({ owner: caller, ...job })) },
    }
    let pressure
    let roundJobs = []
    const compacted = []
    const ctx = fakeCtx(services)
    apply(ctx, { root })
    const run = (raw) => command.handler({ agent: { id: 'user' }, rawInput: raw })
    const post = async (path, body) => {
      const req = { method: 'POST', headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) } }
      const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, writeHead(status) { this.status = status }, end(b) { this.body = JSON.parse(b) } }
      await routes[path].handler(req, res, { principal: { kind: 'owner' } })
      return [res.status, res.body]
    }
    const state = async () => (await (await routes['/sensencajo/state'].resource(new Request('http://x/sensencajo/state'))).json())
    const thread = async (id) => (await state()).projects[0].threads.find((t) => t.sessionId === id)
    const until = async (check) => { for (let i = 0; i < 200 && !(await check()); i++) await wait(10) }
    const wt = join(pool, 'sensencajo-dot-1')
    const commit = (file) => {
      writeFileSync(join(wt, file), 'x')
      sh(wt, 'add', file)
      sh(wt, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', file)
    }
    const old = new Date(Date.now() - 6 * 60_000).toISOString()
    const snap = (over) => ({
      state: 'open', headSha: 'h', baseBranch: 'main', updatedAt: old, checksRollup: 'success', mergeability: 'mergeable',
      checks: [], checksTruncated: false, unresolvedThreads: 0, ...over,
    })
    const rounds = () => sent.filter(([, m]) => m.source.kind === 'sensencajo-pr-feedback')
    const poll = async (over) => {
      watches.at(-1).listener({ key: 'k', fetchedAt: 1, snapshot: snap(over) })
      for (let i = 0; i < 10; i++) await settle()
    }
    let turn = 0
    const say = async (id, text) => {
      turn += 1
      await ctx.listeners['session/event']({ id }, { type: 'turn/start', data: { turn } })
      await ctx.listeners['session/event']({ id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
      await ctx.listeners['session/event']({ id }, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
      for (let i = 0; i < 20; i++) await settle()
    }

    assert.equal((await run(`project add Dot ${repo}`)).kind, 'success')
    assert.equal((await run('project edit dot pullRequests=on')).kind, 'success')
    assert.equal((await run('thread dot Task 1')).kind, 'success')
    const a = created[0].sessionId
    const branch = 'sensencajo/dot-1'
    commit('a.txt')
    await run(`thread resolve ${a}`)
    await until(async () => (await thread(a)).pr?.state === 'open')

    // Row 9: no round while reviewers are not quiet for 5 minutes, while a check is pending, or with nothing to fix.
    await poll({ checksRollup: 'failure', checks: [{ name: 'test', workflow: 'CI', state: 'failure', url: 'https://ci/1' }], updatedAt: new Date().toISOString() })
    await poll({ checksRollup: 'pending', mergeability: 'conflicting' })
    await poll({})
    assert.deepEqual(sent, [])
    // A poll with no news reads the review threads once.
    await poll({ unresolvedThreads: 1 })
    await poll({ unresolvedThreads: 1 })
    assert.equal(reads, 1)
    // Row 9 and p2#8: a thread the coordinator reopened gets no round.
    await say(a, 'Status: working')
    assert.equal((await thread(a)).state, 'idle')
    await poll({ checksRollup: 'failure', checks: [{ name: 'test', workflow: 'CI', state: 'failure', url: 'https://ci/1' }] })
    assert.deepEqual(sent, [])
    await run(`thread resolve ${a}`)
    await settle()

    // Rows 9, 10: a failed check, a conflict and one unanswered review thread make one message; answered and resolved ones are left out.
    review = {
      headSha: 'h',
      threads: [
        { id: 'PRRT_long1', path: 'src/a.js', current: { startLine: 12 }, original: null, resolved: false, comments: [
          { author: { login: 'coderabbitai[bot]' }, body: 'Rename this.', pending: false },
          { author: { login: 'owner' }, body: 'x'.repeat(1600), pending: false },
          { author: { login: 'owner' }, body: 'draft', pending: true },
        ] },
        { id: 'PRRT_answered', path: 'src/b.js', current: null, original: { startLine: 3 }, resolved: false, comments: [
          { author: { login: 'greptile' }, body: 'Why?', pending: false },
          { author: { login: 'owner' }, body: 'sensencajo (thread sensencajo/dot-1): because', pending: false },
        ] },
        { id: 'PRRT_done', path: 'src/c.js', current: null, original: null, resolved: true, comments: [{ author: null, body: 'ok', pending: false }] },
      ],
    }
    pressure = 160000
    await poll({
      checksRollup: 'failure', mergeability: 'conflicting', unresolvedThreads: 2,
      checks: [{ name: 'test', workflow: 'CI', state: 'failure', url: 'https://ci/1' }, { name: 'build', workflow: 'CI', state: 'success', url: null }],
    })
    // Sent after git fetch returns.
    await until(async () => rounds().length === 1)
    assert.equal(rounds().length, 1)
    assert.equal(sent[0][1].source.kind, 'sensencajo-pr-feedback')
    assert.deepEqual(compacted, [[a, '/compact', 0]], 'compacted before the round was sent')
    pressure = undefined
    assert.equal(sent[0][1].content[0].text, [
      'Your earlier work in this session was summarized to save context; read files again before you edit them.',
      '',
      '<pr-feedback pr="https://github.com/o/r/pull/7" round="1" of="3">',
      'Failed checks:',
      '- test (CI): failure, https://ci/1',
      'Merge conflict with main: merge origin/main into your branch and resolve it.',
      'Review threads:',
      '[R1] src/a.js:12',
      '  coderabbitai[bot]: Rename this.',
      `  owner: ${'x'.repeat(1499)}…`,
      'Fix what is right and commit on your branch; do not push. In your report, under "Replies:", give one line per review thread: [R<n>] what you changed, or why not.',
      '</pr-feedback>',
    ].join('\n'))
    assert.deepEqual(gh.fetches(), [`-C ${wt} fetch origin main`])
    assert.deepEqual([(await thread(a)).pr.rounds, (await thread(a)).pr.round.k], [1, 1])
    // One round at a time.
    await poll({ checksRollup: 'failure', checks: [{ name: 'test', workflow: 'CI', state: 'failure', url: null }] })
    assert.equal(rounds().length, 1)

    // p2#10: a question ends the round with nothing pushed; it goes to the coordinator as any report, and the thread stays open.
    const pushed = gh.pushes().length
    await say(a, 'Which name?\nStatus: question')
    assert.equal(gh.pushes().length, pushed)
    assert.equal((await thread(a)).pr.round, undefined)
    assert.deepEqual([(await thread(a)).state, (await thread(a)).lastStatus], ['idle', 'question'])
    await poll({ checksRollup: 'failure', mergeability: 'conflicting', unresolvedThreads: 2, checks: [{ name: 'test', workflow: 'CI', state: 'cancelled', url: null }] })
    assert.equal(rounds().length, 1, 'no round until it is resolved again')
    await run(`thread resolve ${a}`)
    await poll({ checksRollup: 'failure', mergeability: 'conflicting', unresolvedThreads: 2, checks: [{ name: 'test', workflow: 'CI', state: 'cancelled', url: null }] })
    await until(async () => rounds().length === 2)
    // p2#11: a cancelled check is a failed one.
    assert.match(rounds()[1][1].content[0].text, /^<pr-feedback pr="[^"]+" round="2" of="3">\nFailed checks:\n- test \(CI\): cancelled\nMerge conflict with main/)

    // Row 11: a done turn pushes, answers R1 only, and resolves the thread again.
    const reportedAt = (await thread(a)).lastReportAt
    commit('fix.txt')
    await say(a, 'Fixed.\nReplies:\n- [R1] renamed it\n- [R1] again\n[R7] not a thread\nStatus: done')
    assert.equal((await thread(a)).state, 'resolved')
    // Replies go out after the push returns.
    await until(async () => replies.length === 1)
    assert.equal(gh.pushes().length, pushed + 1)
    assert.equal(sh(origin, 'rev-parse', branch), sh(repo, 'rev-parse', branch))
    assert.deepEqual(replies, [{ headSha: sh(repo, 'rev-parse', branch), kind: 'reply', thread: 'PRRT_long1', body: 'sensencajo (thread sensencajo/dot-1): renamed it', pending: false }])
    const after = await thread(a)
    assert.equal(after.pr.round, undefined)
    assert.equal(after.lastStatus, 'done')
    assert.match(after.lastReport, /Fixed\./)
    // p3#9: not a new done report for done today or the Quality card.
    assert.equal(after.lastReportAt, reportedAt)
    // p2#10: a done round owes no review and counts nothing (the project has no coordinator, so the question counted nothing either).
    assert.equal(after.reviewOwed, false)
    await wait(300)
    assert.deepEqual(JSON.parse(readFileSync(join(root, 'store.json'), 'utf8')).projects.dot.stats, { threads: 1 })

    // Row 12: round 3, then the row is stuck and nothing more is sent until Fix again.
    review = { headSha: 'h', threads: [] }
    // Row 10: a paused project's thread waits.
    assert.equal((await run('project pause dot')).kind, 'success')
    await poll({ checksRollup: 'failure', checks: [], headSha: 'h2' })
    assert.equal(rounds().length, 2)
    assert.equal((await run('project resume dot')).kind, 'success')
    await poll({ checksRollup: 'failure', checks: [], headSha: 'h3' })
    assert.equal(rounds().length, 3)
    assert.match(rounds().at(-1)[1].content[0].text, /^<pr-feedback pr="[^"]+" round="3" of="3">\nFailed checks:\n- lint: failure\nFix what is right and commit on your branch; do not push\.\n<\/pr-feedback>$/)
    // 0041 row 1: a working end keeps the round while its job runs.
    roundJobs = [{ status: 'running' }]
    await say(a, 'Rebasing.\nStatus: working')
    assert.equal((await thread(a)).pr.round?.k, 3)
    roundJobs = []
    // p2#10: a failed push keeps its first line and ends the round.
    gh.answer({ default: branch })
    await say(a, 'Status: done')
    await until(async () => (await thread(a)).pr.error !== undefined)
    gh.answer({})
    assert.equal((await thread(a)).pr.error, `${branch} is the repository's default branch; sensencajo pushes only a thread's own branch`)
    assert.deepEqual([(await thread(a)).state, (await thread(a)).pr.round], ['resolved', undefined])
    assert.equal(replies.length, 1)
    assert.match((await post('/sensencajo/thread/pr/again', { sessionId: a }))[1].error, /has rounds left/)
    await poll({ checksRollup: 'failure', checks: [], headSha: 'h4' })
    assert.equal(rounds().length, 3)
    assert.equal((await thread(a)).pr.stuck, 'checks')
    // Nothing left to fix clears it.
    await poll({ headSha: 'h4' })
    assert.equal((await thread(a)).pr.stuck, undefined)
    await poll({ checksRollup: 'failure', checks: [], headSha: 'h4' })
    assert.equal((await thread(a)).pr.stuck, 'checks')
    assert.equal(rounds().length, 3)
    assert.deepEqual(await post('/sensencajo/thread/pr/again', { sessionId: a }), [200, { ok: true, text: `thread ${a}'s pull request gets one more round` }])
    // p2#12: no rounds while the setting is off.
    assert.equal((await run('project edit dot pullRequests=off')).kind, 'success')
    await poll({ checksRollup: 'failure', checks: [], headSha: 'h4' })
    assert.equal(rounds().length, 3)
    assert.equal((await run('project edit dot pullRequests=on')).kind, 'success')
    // p2#11: a failed rollup whose checks the forge cannot list still says where to look.
    forge.fetchChecks = async () => ({ checks: [] })
    await poll({ checksRollup: 'failure', checks: [], headSha: 'h4' })
    assert.equal(rounds().length, 4)
    assert.match(rounds().at(-1)[1].content[0].text, /round="4" of="4">\nFailed checks:\n- checks: failure, https:\/\/github\.com\/o\/r\/pull\/7\/checks\n/)
    // p2#10: a merge mid-round keeps the round; its done end resolves the thread and pushes nothing.
    const before = gh.pushes().length
    await poll({ state: 'merged' })
    assert.equal((await thread(a)).pr.round.k, 4)
    await say(a, 'Status: done')
    await wait(300)
    assert.equal(gh.pushes().length, before)
    assert.deepEqual([(await thread(a)).state, (await thread(a)).pr.state, (await thread(a)).pr.round, (await thread(a)).pr.rounds], ['resolved', 'merged', undefined, 4])

    // p2#10: a round a restart cut short is dropped and its thread resolved.
    ctx.dispose()
    const saved = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
    saved.threads[a].pr = { ...saved.threads[a].pr, state: 'open', round: { k: 5, threads: {}, at: 1 } }
    delete saved.threads[a].state
    // 0028 row 55: the Pull requests card shows no id a task names.
    saved.threads[a].task = `Task 1 of ${a}`
    // 0045 row 3: a titled thread is listed by its title.
    saved.threads.titled = { ...saved.threads[a], title: 'Tidy the logs', branch: 'b/titled', worktree: '/w/titled', state: 'resolved', pr: { url: 'https://github.com/o/r/pull/20', number: 20, state: 'merged' } }
    writeFileSync(join(root, 'store.json'), JSON.stringify(saved))
    apply(fakeCtx(services), { root })
    assert.deepEqual([(await thread(a)).state, (await thread(a)).pr.round], ['resolved', undefined])

    // Row 16 (p3#4): the project's open pull requests the owner authored or is asked to review, two reads per repository.
    const lists = []
    const item = (n, updatedAt) => ({ ref: { number: n }, url: `https://github.com/o/r/pull/${n}`, title: `T${n}`, author: { login: 'me' }, draft: false, checksRollup: 'success', reviewDecision: 'approved', updatedAt })
    let refuse = false
    forge.listForViewer = async (family, query) => {
      lists.push([family, query])
      return query.filter === 'authored' ? { viewer: 'me', items: [item(7, '2026-01-01T00:00:00Z'), item(20, '2026-01-03T00:00:00Z')], total: 2 }
        : refuse ? { code: 'unauthenticated', message: 'gh auth login first\nmore' } : { viewer: 'me', items: [item(7, '2026-01-01T00:00:00Z')], total: 1 }
    }
    const pulls = async (id) => (await routes['/sensencajo/pulls'].resource(new Request(`http://x/sensencajo/pulls?project=${id}`))).json()
    assert.deepEqual(await pulls('dot'), {
      items: [
        { number: 20, url: 'https://github.com/o/r/pull/20', title: 'T20', author: 'me', draft: false, checks: 'success', review: 'approved', thread: { sessionId: 'titled', task: 'Tidy the logs' } },
        { number: 7, url: 'https://github.com/o/r/pull/7', title: 'T7', author: 'me', draft: false, checks: 'success', review: 'approved', thread: { sessionId: a, task: 'Task 1 of "Task 1 of a thread"' } },
      ],
    }, 'listed by both reads, shown once')
    refuse = true
    assert.deepEqual((await pulls('dot')).errors, ['o/r: gh auth login first'])
    lists.splice(2)
    assert.deepEqual(lists.map(([family, q]) => [family, q.filter, q.host, q.repository, q.state, q.limit]),
      [['github', 'authored', 'github.com', { owner: 'o', name: 'r' }, 'open', 20], ['github', 'review-requested', 'github.com', { owner: 'o', name: 'r' }, 'open', 20]])
    assert.deepEqual(await pulls('nope'), { error: 'unknown project nope' })
    // p3#8: project.repos, malformed entries skipped, before any folder's origin.
    assert.equal((await run(`project add Rep ${tmp()} repos=o/a,bad`)).kind, 'success')
    lists.length = 0
    refuse = false
    await pulls('rep')
    assert.deepEqual(lists.map(([, q]) => [q.filter, q.host, q.repository]), [['authored', 'github.com', { owner: 'o', name: 'a' }], ['review-requested', 'github.com', { owner: 'o', name: 'a' }]])
    delete services.forge
    assert.match((await pulls('dot')).error, /Change requests & worktrees/)
    services.forge = forge
  } finally {
    process.env.PATH = savedPath
  }
})
