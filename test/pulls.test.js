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
case " $* " in *" push "*) printf '%s\\n' "$*" >> ${JSON.stringify(join(dir, 'pushes.log'))} ;; esac
exec ${JSON.stringify(realGit)} "$@"
`)
  chmodSync(join(dir, 'git'), 0o755)
  const pushes = () => (existsSync(join(dir, 'pushes.log')) ? readFileSync(join(dir, 'pushes.log'), 'utf8').trim().split('\n') : [])
  const answer = (answers) => writeFileSync(join(dir, 'answers.json'), JSON.stringify({ default: 'main', create: 'ok', ...answers }))
  answer({})
  const calls = () => (existsSync(join(dir, 'calls.jsonl')) ? readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])
  return { dir, answer, calls, pushes }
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

    // Row 14 as P1 builds it (p1#4): both protocols say a resolve opens the pull request, only while the setting is on.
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
    assert.match(text(c), /\n- Commit your work on your branch\. Never push, merge or release, and never touch secrets\. When the coordinator accepts your work, sensencajo pushes your branch and opens its pull request; the owner merges\.\n- End every turn/)
    assert.match(text(hub), /\nIn this project, resolving a thread opens its pull request from the thread's branch\.\n/)
    delete services.forge
    assert.match(text(c), /\n- Commit your work on your branch\. Never push, merge or release, and never touch secrets: the owner does that\.\n/)
    assert.ok(!text(hub).includes('pull request'))
    services.forge = forge
    assert.equal((await run('project edit dot pullRequests=off')).kind, 'success')
    assert.ok(!text(c).includes('pull request') && !text(hub).includes('pull request'))
    assert.equal((await state()).projects[0].pullRequests, false)
    assert.equal((await run('project edit dot pullRequests=on')).kind, 'success')

    // Row 8: at the next start, every pull request still open is watched again.
    ctx.dispose()
    assert.ok(watches.every((w) => w.stopped))
    const before = watches.length
    // p1#6 and p1#5: a restart mid-opening, and a merge whose archive never ran.
    const saved = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
    saved.threads[d].pr = { state: 'opening', openedAt: 1 }
    saved.threads[e].pr = { url: 'https://github.com/o/r/pull/11', number: 11, state: 'merged', rounds: 0, openedAt: 1 }
    writeFileSync(join(root, 'store.json'), JSON.stringify(saved))
    const again = fakeCtx(services)
    apply(again, { root })
    assert.deepEqual(watches.slice(before).map((w) => w.ref.number), [7], 'only thread c\'s pull request is still open')
    assert.deepEqual((await pr(d)), { state: 'failed', openedAt: 1, error: 'DSH restarted while it was being opened' })
    await until(async () => services.workspaceRegistry.archivedSessionIds.includes(e))
    assert.deepEqual(archiveCalls.at(-1), [e, {}])
  } finally {
    process.env.PATH = savedPath
  }
})
