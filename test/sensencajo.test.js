import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply } from '../index.js'
import { catalogRejects, nextThreadName, openStore, parseCommand, projectForCwd } from '../store.js'

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'sensencajo-')))
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A minimal stand-in for the Cordis context apply() receives. */
function fakeCtx(services = {}) {
  const listeners = {}
  const disposers = []
  const ctx = {
    logger: { warn: () => {} },
    effect: (fn) => { disposers.push(fn()) },
    on: (name, fn) => { listeners[name] = fn },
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
