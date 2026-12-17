import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { reportStatus, catalogRejects, checkTopic, newestMemory, datedLine, isPeak, usageCost, localDay, periodDays, nextThreadName, openStore, parseCommand, parsePeakHours, projectForCwd, reportText } from '../store.js'
import { tmp, wait } from './helpers.js'

test('injected memory keeps the newest whole lines; topic names are checked (0011 rows 2, 4)', () => {
  assert.equal(newestMemory('a\nb', 10), 'a\nb', 'under the budget: as it is')
  assert.equal(newestMemory('- one\n\n- two\n- three', 14), '[1 older lines omitted; read them with sensencajo_memory_read]\n- two\n- three', 'blank lines are not counted')
  assert.equal(newestMemory('- old\n' + 'x'.repeat(12), 10), `[1 older lines omitted; read them with sensencajo_memory_read]\n${'x'.repeat(10)}\n\n[memory cut at 10 characters]`)
  for (const ok of ['api', 'db-2', 'a'.repeat(40)]) assert.equal(checkTopic(ok), ok)
  for (const bad of ['rules', '', 'A', '../x', 'a b', 'a'.repeat(41), 7]) assert.throws(() => checkTopic(bad), /^Error: topic must be 1-40 lowercase letters, digits or hyphens, and not rules$/, String(bad))
})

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
  assert.deepEqual(parseCommand('memory append dot topic=api use v2'), { action: 'memory-append', projectId: 'dot', topic: 'api', text: 'use v2' })
  assert.equal(parseCommand('memory append dot topic=api').action, 'usage', 'a topic needs text')
  assert.deepEqual(parseCommand('rules set dot Never push.\nRun tests. '), { action: 'rules-set', projectId: 'dot', text: 'Never push.\nRun tests.' })
  assert.deepEqual(parseCommand('rules set dot'), { action: 'rules-set', projectId: 'dot', text: '' }, 'no text removes the rules')
  assert.equal(parseCommand('rules set').error, 'rules set needs a project id')
  assert.deepEqual(parseCommand('memory set dot topic=api x'), { action: 'memory-set', projectId: 'dot', text: 'topic=api x' }, 'only append files under a topic')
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
