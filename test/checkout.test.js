import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply } from '../index.js'
import { CRITERIA, fakeCtx, tmp, wait } from './helpers.js'

const sh = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@x', '-c', 'commit.gpgsign=false', '-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const commit = (cwd, file, text = file) => {
  writeFileSync(join(cwd, file), `${text}\n`)
  sh(cwd, 'add', file)
  sh(cwd, 'commit', '-qm', `${file} ${text}`)
  return sh(cwd, 'rev-parse', 'HEAD')
}

/** A remote, the owner's checkout of it, and a colleague who merges into it. */
function repositories() {
  const remote = tmp()
  sh(remote, 'init', '-q', '--bare', '-b', 'main')
  const colleague = tmp()
  sh(colleague, 'clone', '-q', remote, '.')
  sh(colleague, 'checkout', '-qb', 'main')
  commit(colleague, 'a.txt')
  sh(colleague, 'push', '-q', 'origin', 'main')
  const mine = tmp()
  sh(mine, 'clone', '-q', remote, '.')
  const merge = (file, text) => {
    const sha = commit(colleague, file, text)
    sh(colleague, 'push', '-q', 'origin', 'main')
    return sha
  }
  return { remote, mine, merge }
}

/** sensencajo on `dirs`, with a coordinator; each worktree is made at `from`, or at the folder's HEAD, as DSH does. */
async function project(dirs, { root = tmp(), ...more } = {}) {
  const made = []
  const tools = []
  const said = []
  const warns = []
  let command
  let hub
  let source
  const services = {
    commands: { register: (def) => { command = def; return () => {} } },
    tools: {},
    agents: {
      create: async (options) => {
        hub ??= options.sessionId
        const agent = {
          id: options.sessionId, session: { id: options.sessionId, header: {} }, inject: () => {}, model: { select: () => {} },
          followup: (m) => said.push([options.sessionId, m.source.kind, m.content[0].text]),
          steer(m) { this.followup(m) },
          ctx: { effect: (fn) => fn(), systemPrompt: { section: () => () => {} }, tools: { register: (tool) => { tools.push([options.sessionId, tool]); return () => {} }, restrict: () => () => {} } },
        }
        services.live.set(agent.id, agent)
        await options.setup?.({}, agent)
        await ctx.listeners['agent/created']({ agent, source: 'startup' })
        return { agent, dispose: async () => {} }
      },
      get: (id) => services.live.get(id),
    },
    live: new Map(),
    sessionController: { resolveAgent: async (id) => ({ agent: services.live.get(id) }) },
    modelController: { catalog: async () => ({ groups: [{ id: 'p', models: [{ id: 'm' }] }] }) },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) },
    workingDirectory: { get: () => source, set: async (_agent, dir) => { source = dir } },
    worktrees: {
      create: async (_agent, options) => {
        made.push(options)
        const baseCommit = existsSync(join(source, '.git')) && !options.from?.startsWith('sensencajo/') ? sh(source, 'rev-parse', options.from ?? 'HEAD') : 'e'.repeat(40)
        return { path: `/w/${options.name}`, branch: options.name, baseCommit, repositoryRoot: source }
      },
    },
    ...more,
  }
  const ctx = fakeCtx(services)
  ctx.logger = { warn: (m) => warns.push(m), info: () => {} }
  apply(ctx, { root, maxOpenThreads: 8 })
  await wait(0)
  const run = async (rawInput) => { const r = await command.handler({ agent: { id: 'user' }, rawInput }); assert.equal(r.kind, 'success', r.text); return r.text }
  await run(`project add Dot ${dirs.join(' ')}`)
  await run('project coordinator dot')
  const tool = (name) => tools.find(([id, t]) => id === hub && t.name === name)[1]
  const start = async (args = {}) => {
    const reply = await tool('sensencajo_spawn_thread').execute({ dir: dirs[0], title: 'T', task: 't', criteria: CRITERIA, ...args }, { agent: { id: hub } })
    // Closed at once, so the project never reaches its cap of open threads.
    await run(`thread resolve ${reply.split(' ')[1]}`)
    return { reply, tail: /\(base [0-9a-f]{12}\) on p\/m · default(.*)$/s.exec(reply)[1], base: /\(base ([0-9a-f]{12})\)/.exec(reply)[1], from: made.at(-1).from }
  }
  return { ctx, run, tool, start, said, warns, made }
}

const head = (dir) => sh(dir, 'rev-parse', 'HEAD')

test('checkout: before each new thread its folder is fetched and fast-forwarded, never over local work (0046 rows 1-3, 5)', async (t) => {
  // Git's reasons reach a model, so they are in English whatever the owner's language (where Git has it installed).
  const { LC_ALL, LANGUAGE } = process.env
  Object.assign(process.env, { LC_ALL: 'ru_RU.UTF-8', LANGUAGE: 'ru' })
  t.after(() => { for (const [k, v] of Object.entries({ LC_ALL, LANGUAGE })) if (v === undefined) delete process.env[k]; else process.env[k] = v })
  const { remote, mine, merge } = repositories()
  const { ctx, run, start, warns, made } = await project([mine])
  const level = async (sha, args) => {
    const { tail, base, from } = await start(args)
    assert.deepEqual([tail, base, from, head(mine)], ['', sha.slice(0, 12), undefined, sha])
  }
  // The thread starts from the fetched commit while the checkout stays at `at`; the reply and the log say why.
  const behind = async (sha, at, why) => {
    const { tail, base, from } = await start()
    const line = `${mine} stays behind origin/main: ${why}. New threads start from origin/main (${sha.slice(0, 7)}).`
    assert.deepEqual([tail, base, from, head(mine)], [`. ${line}`, sha.slice(0, 12), sha, at])
    assert.equal(warns.at(-1), `sensencajo: ${line}`)
  }

  await level(head(mine))
  await level(merge('b.txt'))
  assert.equal(readFileSync(join(mine, 'b.txt'), 'utf8'), 'b.txt\n')
  // By command too, and two starts at once.
  const third = merge('c.txt')
  await run('thread dot by hand')
  assert.equal(head(mine), third)
  const fourth = merge('d.txt')
  await Promise.all([level(fourth), level(fourth)])
  assert.deepEqual(warns, [])

  // Local changes the merge does not touch stay, staged or not, whatever the owner's merge settings.
  sh(mine, 'config', 'merge.autoStash', 'true')
  sh(mine, 'config', 'merge.ff', 'false')
  sh(mine, 'config', 'branch.main.mergeOptions', '--squash')
  writeFileSync(join(mine, 'a.txt'), 'my edit\n')
  writeFileSync(join(mine, 'b.txt'), 'my staged edit\n')
  sh(mine, 'add', 'b.txt')
  writeFileSync(join(mine, 'notes.txt'), 'my note\n')
  const status = () => execFileSync('git', ['-C', mine, 'status', '--porcelain'], { encoding: 'utf8' })
  const mineBefore = status()
  assert.equal(mineBefore, ' M a.txt\nM  b.txt\n?? notes.txt\n')
  const fifth = merge('e.txt')
  await level(fifth)
  assert.equal(status(), mineBefore)

  // One in the way: the checkout, its files and the stash stay as they are, and the thread has the merge all the same.
  await behind(merge('a.txt', 'theirs'), fifth, 'Your local changes to the following files would be overwritten by merge')
  assert.deepEqual([status(), readFileSync(join(mine, 'a.txt'), 'utf8'), sh(mine, 'stash', 'list')], [mineBefore, 'my edit\n', ''])
  sh(mine, 'checkout', '-q', '--', 'a.txt')
  await behind(merge('notes.txt', 'theirs'), fifth, 'The following untracked working tree files would be overwritten by merge')
  assert.equal(readFileSync(join(mine, 'notes.txt'), 'utf8'), 'my note\n')
  rmSync(join(mine, 'notes.txt'))
  sh(mine, 'reset', '-q', '--hard')
  // An ignored one too, which Git's own default overwrites without a word.
  await start()
  const ignoredAt = head(mine)
  writeFileSync(join(mine, '.git', 'info', 'exclude'), 'local.cfg\n')
  writeFileSync(join(mine, 'local.cfg'), 'my settings\n')
  await behind(merge('local.cfg', 'theirs'), ignoredAt, 'The following untracked working tree files would be overwritten by merge')
  assert.equal(readFileSync(join(mine, 'local.cfg'), 'utf8'), 'my settings\n')
  rmSync(join(mine, 'local.cfg'))

  // A hook a thread could have left there does not run.
  for (const hook of ['post-merge', 'reference-transaction']) {
    writeFileSync(join(mine, '.git', 'hooks', hook), `#!/bin/sh\ntouch ${join(remote, 'ran')}\n`)
    chmodSync(join(mine, '.git', 'hooks', hook), 0o755)
  }
  const seventh = merge('f.txt')
  await level(seventh)
  assert.equal(existsSync(join(remote, 'ran')), false)
  for (const hook of ['post-merge', 'reference-transaction']) rmSync(join(mine, '.git', 'hooks', hook))

  // The owner's own commits: threads start from them, and a diverged branch is left alone.
  const own = commit(mine, 'own.txt')
  await level(own)
  merge('g.txt')
  const warned = warns.length
  const { tail, base, from } = await start()
  assert.deepEqual([tail, base, from, head(mine)],
    [`. ${mine} has commits of its own and lacks some of origin/main, so it stays as it is; new threads start from main.`, own.slice(0, 12), undefined, own])
  assert.equal(warns.length, warned + 1)

  // An escalation starts at the failed branch, and leaves the folder alone.
  sh(mine, 'reset', '-q', '--hard', seventh)
  await start({ escalates: 'sensencajo/dot-1', provider: 'p', model: 'm' })
  assert.deepEqual([made.at(-1).from, head(mine)], ['sensencajo/dot-1', seventh])

  // The owner switches to a branch of their own while it fetches: that branch stays where it is. The fetch waits here for
  // its upload-pack, which switches the checkout.
  sh(mine, 'branch', '-q', 'old', 'HEAD~2')
  const oldAt = sh(mine, 'rev-parse', 'old')
  const slow = join(tmp(), 'upload-pack')
  writeFileSync(slow, `#!/bin/sh\n[ -e ${slow}.once ] || { touch ${slow}.once; env -u GIT_DIR git -C ${mine} checkout -q old; }\nexec git-upload-pack "$@"\n`)
  chmodSync(slow, 0o755)
  sh(mine, 'config', 'remote.origin.uploadpack', slow)
  const switched = await start()
  assert.ok(existsSync(`${slow}.once`))
  assert.deepEqual([switched.tail, switched.base, switched.from, head(mine), sh(mine, 'rev-parse', 'main')], ['', oldAt.slice(0, 12), undefined, oldAt, seventh])
  // Starts that wait together share one fetch: the one that runs, and one for the rest.
  sh(mine, 'checkout', '-q', 'main')
  writeFileSync(slow, `#!/bin/sh\necho x >> ${slow}.count\nexec git-upload-pack "$@"\n`)
  await Promise.all([1, 2, 3, 4, 5].map(() => start()))
  assert.equal(readFileSync(`${slow}.count`, 'utf8'), 'x\nx\n')
  sh(mine, 'config', '--unset', 'remote.origin.uploadpack')
  const newest = head(mine)
  assert.equal(newest, sh(remote, 'rev-parse', 'main'))

  // A remote that is gone never refuses a start.
  renameSync(remote, `${remote}-gone`)
  const gone = await start()
  assert.match(gone.tail, new RegExp(`^\\. ${mine} could not be brought up to date: '${remote}' does not appear to be a git repository\\. New threads start from main as it is\\.$`))
  assert.deepEqual([gone.base, gone.from], [newest.slice(0, 12), undefined])
  renameSync(`${remote}-gone`, remote)

  // Nothing to follow: a detached HEAD, a branch with no upstream or with one in the same repository.
  const quietly = async () => {
    const before = [head(mine), warns.length]
    const { tail, from } = await start()
    assert.deepEqual([tail, from, head(mine), warns.length], ['', undefined, ...before])
  }
  sh(mine, 'checkout', '-q', '--detach')
  await quietly()
  sh(mine, 'checkout', '-q', '-b', 'alone', 'HEAD~1')
  await quietly()
  sh(mine, 'branch', '-q', '--set-upstream-to=main')
  await quietly()
  ctx.dispose()
})

test('checkout: a merge brings every folder up to date before the coordinator hears of it (0046 rows 4-5)', async () => {
  const [api, web] = [repositories(), repositories()]
  const plain = tmp()
  // Two folders of one repository, as in a monorepo: neither gets in the other's way.
  const sub = join(api.mine, 'sub')
  mkdirSync(sub)
  const watched = new Map()
  const repository = { forge: 'github', host: 'github.com', owner: 'o', name: 'r' }
  const url = (n) => `https://github.com/o/r/pull/${n}`
  const forge = {
    changeRequestFromUrl: (u) => ({ repository, number: Number(u.split('/').at(-1)) }),
    repositoryFromRemote: () => repository,
    watch: (ref, fn) => { watched.set(ref.number, fn); return () => watched.delete(ref.number) },
    latest: () => undefined,
  }
  const root = tmp()
  const { ctx, tool, said, warns } = await project([api.mine, sub, web.mine, plain], { root, forge })
  const settle = async (n, state) => {
    await tool('sensencajo_watch_pull_request').execute({ url: url(n) })
    watched.get(n)({ snapshot: { state, checksRollup: 'success', checks: [], updatedAt: new Date().toISOString(), unresolvedThreads: 0, reviewDecision: 'approved', mergeability: 'unknown', headSha: 'abcdef1234567' } })
    for (let i = 0; i < 200 && watched.has(n); i++) await wait(10)
    return said.at(-1)[2]
  }
  const told = (n, why) => `Pull request #${n} (${url(n)}) ${why}: checks success, 0 unresolved review threads, review approved, unknown, head abcdef1.`

  const old = head(api.mine)
  const merged = api.merge('b.txt')
  // A close moves nothing.
  assert.equal(await settle(1, 'closed'), told(1, 'was closed'))
  assert.equal(head(api.mine), old)
  const webAt = head(web.mine)
  assert.equal(await settle(2, 'merged'), `${told(2, 'was merged')} ${api.mine} is at main ${merged.slice(0, 7)} and has all of origin/main. ${sub} is at main ${merged.slice(0, 7)} and has all of origin/main. ${web.mine} is at main ${webAt.slice(0, 7)} and has all of origin/main.`)
  assert.deepEqual([head(api.mine), warns], [merged, []])
  // One that has to stay behind is named, and the message still goes out.
  writeFileSync(join(api.mine, 'a.txt'), 'my edit\n')
  const next = api.merge('a.txt', 'theirs')
  const stays = (dir) => `${dir} stays behind origin/main: Your local changes to the following files would be overwritten by merge. New threads start from origin/main (${next.slice(0, 7)}).`
  assert.equal(await settle(3, 'merged'), `${told(3, 'was merged')} ${stays(api.mine)} ${stays(sub)} ${web.mine} is at main ${webAt.slice(0, 7)} and has all of origin/main.`)
  assert.equal(head(api.mine), merged)
  await wait(300)
  ctx.dispose()

  // A thread's own pull request that merges brings its folder up to date, and only that one; a folder that left the
  // project, or whose project is archived, is not touched.
  sh(api.mine, 'checkout', '-q', '--', 'a.txt')
  const webNext = web.merge('c.txt')
  const file = JSON.parse(readFileSync(join(root, 'store.json'), 'utf8'))
  file.threads = { t1: { projectId: 'dot', dir: web.mine, task: 't', branch: 'sensencajo/dot-1', worktree: join(web.mine, 'w1'), createdAt: 1, state: 'resolved', resolvedAt: Date.now(), pr: { state: 'open', url: url(4), number: 4 } } }
  const left = repositories()
  const leftAt = head(left.mine)
  left.merge('b.txt')
  file.threads.t2 = { ...file.threads.t1, dir: left.mine, branch: 'sensencajo/dot-2', worktree: join(left.mine, 'w2'), pr: { state: 'open', url: url(5), number: 5 } }
  file.projects.old = { ...file.projects.dot, id: 'old', name: 'Old', dirs: [left.mine], archivedAt: 1 }
  file.threads.t3 = { ...file.threads.t2, projectId: 'old', branch: 'sensencajo/old-1', pr: { state: 'open', url: url(6), number: 6 } }
  writeFileSync(join(root, 'store.json'), JSON.stringify(file))
  watched.clear()
  const again = fakeCtx({ commands: { register: () => () => {} }, tools: {}, agents: { get: () => undefined }, forge })
  apply(again, { root })
  for (const n of [5, 6]) watched.get(n)({ snapshot: { state: 'merged' } })
  watched.get(4)({ snapshot: { state: 'merged' } })
  for (let i = 0; i < 200 && head(web.mine) !== webNext; i++) await wait(10)
  assert.deepEqual([head(web.mine), head(api.mine), head(left.mine)], [webNext, merged, leftAt])
  again.dispose()
})
