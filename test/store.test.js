import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { cheapestStart, prBody, prReplies, prTitle, unanswered, reportBody, priceFactor, checkContract, contractText, criteriaNamed, failurePacket, parseReview, reviewBrief, reviewLines, reportStatus, catalogRejects, checkTopic, newestMemory, datedLine, isPeak, usageCost, localDay, periodDays, nextThreadName, openStore, parseCommand, parsePeakHours, projectForCwd, reportText } from '../store.js'
import { tmp, wait } from './helpers.js'

test('injected memory keeps the newest whole lines; topic names are checked (0011 rows 2, 4)', () => {
  assert.equal(newestMemory('a\nb', 10), 'a\nb', 'under the budget: as it is')
  assert.equal(newestMemory('- one\n\n- two\n- three', 14), '[1 older lines omitted; read them with sensencajo_memory_read]\n- two\n- three', 'blank lines are not counted')
  assert.equal(newestMemory('- old\n' + 'x'.repeat(12), 10), `[1 older lines omitted; read them with sensencajo_memory_read]\n${'x'.repeat(10)}\n\n[memory cut at 10 characters]`)
  for (const ok of ['api', 'db-2', 'a'.repeat(40)]) assert.equal(checkTopic(ok), ok)
  for (const bad of ['rules', '', 'A', '../x', 'a b', 'a'.repeat(41), 7]) assert.throws(() => checkTopic(bad), /^Error: topic must be 1-40 lowercase letters, digits or hyphens, and not rules$/, String(bad))
})

test('parseCommand: double quotes keep spaces in a name, folder or value; the thread task stays as written (0001 p0#101)', () => {
  assert.deepEqual(parseCommand('project add "My Dot" "/w/a b" /c memory="notes/x y.md"'),
    { action: 'project-add', name: 'My Dot', dirs: ['/w/a b', '/c'], options: { memory: 'notes/x y.md' } })
  assert.deepEqual(parseCommand('project edit dot name="Dot Two"'), { action: 'project-edit', id: 'dot', options: { name: 'Dot Two' } })
  const thread = parseCommand('thread dot dir="/w/a b" effort=high Fix the "quoted" bit,  then stop')
  assert.deepEqual([thread.dir, thread.effort, thread.task], ['/w/a b', 'high', 'Fix the "quoted" bit,  then stop'])
  assert.equal(parseCommand(`thread dot Don't say "hi`).task, `Don't say "hi`, 'an apostrophe and a lone quote stay as written')
})

test('pull request title, body and the setting command (0005 rows 3, 6)', () => {
  assert.equal(prTitle('\n  Fix   the\tlogin  \nmore'), 'Fix the login')
  assert.equal(prTitle('x'.repeat(80)), `${'x'.repeat(71)}…`)
  assert.equal(prTitle('x'.repeat(72)), 'x'.repeat(72))
  const report = '<thread-report status="done">\nTask: Fix the login\n\nFixed it.\n\n\n\nAll good.\n- **Status:** done\nNo result under Verified: A2\nUsage since the last report: 3 calls\n</thread-report>'
  assert.equal(reportBody(report), 'Fixed it.\n\nAll good.')
  // 0043 row 10: stored reports keep the line's old words, which stay out too; row 7's line shows.
  assert.equal(reportBody('Fixed it.\n\nNot named under Verified: A2\n\nNot settled yet: A3 (CI)'), 'Fixed it.\n\nNot settled yet: A3 (CI)')
  const thread = { branch: 'sensencajo/dot-1', lastReport: report, lastNamed: ['A1'], contract: { criteria: [{ id: 'A1', text: 'logs in' }, { id: 'A2', text: 'logs out' }] } }
  assert.equal(prBody('Dot', thread), 'Fixed it.\n\nAll good.\n\nCriteria\n- [x] logs in\n- [ ] logs out\n\nOpened by sensencajo for thread sensencajo/dot-1 of project Dot.')
  // 0043 row 8: a criterion CI or the owner settles says so, unticked.
  assert.ok(prBody('Dot', { ...thread, contract: { criteria: [...thread.contract.criteria, { id: 'A3', text: 'is covered', by: 'ci' }, { id: 'A4', text: 'reads well', by: 'owner' }] } })
    .includes('\n- [ ] logs out\n- [ ] is covered (settled by CI)\n- [ ] reads well (settled by the owner)\n'))
  assert.equal(prBody('Dot', { branch: 'b' }), 'Opened by sensencajo for thread b of project Dot.')
  assert.deepEqual(parseCommand('project edit dot pullRequests=on'), { action: 'project-edit', id: 'dot', options: { pullRequests: true } })
  assert.deepEqual(parseCommand('project edit dot pullRequests=off name=X'), { action: 'project-edit', id: 'dot', options: { pullRequests: false, name: 'X' } })
  assert.equal(parseCommand('project edit dot pullRequests=yes').error, 'pullRequests is on or off')
})

test('parseCommand covers every action and rejects junk', () => {
  assert.deepEqual(parseCommand('project add Dot Dash /a /b model=m provider=p'),
    { action: 'project-add', name: 'Dot', dirs: ['Dash', '/a', '/b'], options: { model: 'm', provider: 'p' } })
  assert.deepEqual(parseCommand('project list'), { action: 'project-list' })
  assert.deepEqual(parseCommand('project rm dot'), { action: 'project-rm', id: 'dot' })
  // 0026 row 7.
  assert.deepEqual(parseCommand('project pause dot'), { action: 'project-pause', id: 'dot', paused: true })
  assert.deepEqual(parseCommand('project resume dot'), { action: 'project-pause', id: 'dot', paused: false })
  assert.equal(parseCommand('project resume').error, 'project resume takes one project id')
  // 0027 row 4.
  assert.deepEqual(parseCommand('project rollover dot'), { action: 'project-rollover', id: 'dot' })
  assert.equal(parseCommand('project rollover dot two').error, 'project rollover takes one project id')
  const thread = (fields) => ({ action: 'thread', projectId: 'dot', dir: undefined, preset: undefined, provider: undefined, model: undefined, effort: undefined, escalates: undefined, start: undefined, ...fields })
  assert.deepEqual(parseCommand('thread dot dir=/a fix the bug'), thread({ dir: '/a', task: 'fix the bug' }))
  // 0025 row 2: start= is one more leading token; its value is checked where the spawn is.
  assert.deepEqual(parseCommand('thread dot start=cheap dir=/a sweep deps'), thread({ dir: '/a', start: 'cheap', task: 'sweep deps' }))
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
  // 0037 row 5: a carried review's line, before the usage line.
  assert.match(reportText({ ...report, reviewLine: 'Review: none owed, nothing changed since the review of abcdef0.', usage: { 'p/m': { d: { miss: 1, write: 0, hit: 0, out: 1 } } } }, 'done', 10),
    /\n\nReview: none owed, nothing changed since the review of abcdef0\.\nUsage since the last report: 1 uncached/)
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
  // Closing writes what is pending; a save after it writes nothing, since the file is the next copy's (0035 p2#8).
  store.data.projects.b = { id: 'b' }
  store.save()
  store.close()
  store.data.projects.c = { id: 'c' }
  store.save()
  store.flush()
  await wait(300)
  assert.deepEqual(Object.keys(openStore(root).data.projects), ['a', 'b'])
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

test('contract: checked field by field, rendered criteria last, counted under Verified (0022 rows 1, 2, 4)', () => {
  const criteria = [{ id: 'A1', text: ' parses ', check: 'npm test' }, { id: 'A10', text: 'renders', check: 'npm run e2e' }]
  assert.equal(checkContract({}), undefined)
  assert.equal(checkContract({ spec: '' }), undefined, 'an empty spec is unset')
  assert.deepEqual(checkContract({ criteria }), { criteria: [{ id: 'A1', text: 'parses', check: 'npm test' }, { id: 'A10', text: 'renders', check: 'npm run e2e' }] }, 'only the fields given, trimmed')
  for (const [args, message] of [
    [{ criteria: [] }, 'criteria must list 1 to 30 items'],
    [{ criteria: Array.from({ length: 31 }, (_, i) => ({ id: `A${i}`, text: 't', check: 'c' })) }, 'criteria must list 1 to 30 items'],
    [{ criteria: 'A1' }, 'criteria must list 1 to 30 items'],
    [{ criteria: [{ id: 'A1', text: 't', check: 'c' }, { id: 'A1', text: 'u', check: 'c' }] }, 'criteria id A1 is used twice'],
    [{ criteria: [{ id: 'A1', text: 't', check: ' ' }] }, 'criteria A1 needs text and a check'],
    [{ criteria: [{ id: 'A 1', text: 't', check: 'c' }] }, 'criteria id must be non-empty, without spaces'],
    [{ criteria: [{ id: ' A1', text: 't', check: 'c' }] }, 'criteria id must be non-empty, without spaces'],
    [{ decisions: [{ id: 'D1', grade: 'FIRM', text: 't' }] }, 'decision D1 needs a grade of LOCKED, ASSUMED or OPEN'],
    [{ decisions: [{ id: 'D1', grade: 'OPEN', text: '' }] }, 'decision D1 needs its text'],
    [{ decisions: [{ id: 'D1', grade: 'OPEN', text: 't' }, { id: 'D1', grade: 'OPEN', text: 'u' }] }, 'decision id D1 is used twice'],
    [{ decisions: {} }, 'decisions must be a list'],
    [{ scope: 'src/**' }, 'scope must be a list of globs'],
    [{ scope: ['src/**', ''] }, 'scope must be a list of globs'],
    [{ spec: 7 }, 'spec must be a path'],
    // 0043 row 1.
    [{ criteria: [{ id: 'A1', text: 't', check: 'c', by: 'me' }] }, 'criteria A1: by must be reviewer, ci or owner'],
    [{ criteria: [{ id: 'A1', text: 't', check: 'c', by: 'ci' }, { id: 'A2', text: 't', check: 'c', by: 'owner' }] }, 'criteria must leave at least one to the reviewer'],
  ]) assert.throws(() => checkContract(args), { message }, message)
  assert.deepEqual(checkContract({ criteria: ['reviewer', '', undefined, 'ci', 'owner'].map((by, i) => ({ id: `A${i}`, text: 't', check: 'c', by })) }).criteria.map((c) => ['by' in c, c.by]),
    [[false, undefined], [false, undefined], [false, undefined], [true, 'ci'], [true, 'owner']], 'only ci and owner are stored')

  const contract = { spec: '/s/specs/x.md', decisions: [{ id: 'D1', grade: 'LOCKED', text: 'keep the API' }, { id: '0021#5', grade: 'ASSUMED', text: 'one table' }], scope: ['src/**', 'test/x.test.js'], criteria: checkContract({ criteria }).criteria }
  assert.equal(contractText(contract), [
    'Decisions:', 'D1 LOCKED: keep the API', '0021#5 ASSUMED: one table',
    'Change only: src/**, test/x.test.js',
    'Spec: /s/specs/x.md',
    'Acceptance criteria (name each under Verified):', 'A1: parses; check: npm test', 'A10: renders; check: npm run e2e',
  ].join('\n'))
  assert.equal(contractText({ decisions: [], scope: [], criteria: [{ id: 'A1', text: 't', check: 'c' }] }), 'Acceptance criteria (name each under Verified):\nA1: t; check: c', 'empty parts are left out')
  assert.equal(contractText(undefined), '')
  // 0043 row 2.
  assert.equal(contractText({ criteria: [{ id: 'A1', text: 't', check: 'c' }, { id: 'A2', text: 'u', check: 'codecov', by: 'ci' }, { id: 'A3', text: 'v', check: 'look', by: 'owner' }] }),
    'Acceptance criteria (name each under Verified):\nA1: t; check: c\nA2: u; check: codecov; settled by CI\nA3: v; check: look; settled by the owner')

  // Whole words in the last Verified section only: A1 is not named by A10, and an earlier Verified line does not count.
  assert.deepEqual(criteriaNamed(criteria, 'Verified: A1 ran npm test\nmore\nVerified: A10 passed'), ['A10'])
  assert.deepEqual(criteriaNamed(criteria, 'Status: done\n- **Verified:** A1: npm test passed; A10: e2e passed'), ['A1', 'A10'], 'Markdown around the line is tolerated')
  assert.deepEqual(criteriaNamed(criteria, 'A1 and A10 pass'), [], 'no Verified line names nothing')
  // 0043 row 9: a result, not a name.
  const three = ['A1', 'A2', 'A3'].map((id) => ({ id }))
  for (const [verified, ids] of [
    ['A1, A2, A3', []],
    ['A1 and A2, A3', []],
    ['A1/A2/A3 green', ['A1', 'A2', 'A3']],
    ['A1, A2 and A3: `npm test` 12 passed', ['A1', 'A2', 'A3']],
    ['A1-A3 pass', ['A1', 'A3']],
    ['\n- **A1**: 3 passed\n- A2: `npm run e2e` Not run\n- A3: exit 0', ['A1', 'A3']],
    ['A1 held; A2, A3', ['A1']],
    ['A1, A2 not-run; A3 ok', ['A3']],
    // forze-29's report.
    ['not run — no code change; A1/A2/A3 unchanged from prior round.', []],
    ['** _not run_: A1 later', []],
    ['A1 _not run_; A2 passed', ['A2']],
    ['the e2e job was not run; A1 passed', ['A1']],
    // p1#3, as forze's threads write: the project's check is sensencajo's to run, and later prose is not the answer.
    ['A1 passed; A2 the project check (not run by thread)', ['A1', 'A2']],
    ['A1 local checks passed (ruff, mypy); push not run pending grant', ['A1']],
    ['A1 3 passed. Full suite not run.', ['A1']],
    ['A1:\n  not run\nA2: v1.2 smoke not run, no host', []],
    ['A1: npm test; not run', []],
    ['A1: npm run e2e. Did not run', []],
    ['A1: npm run e2e; cannot run here', []],
    ['A1: `cd web; npm test` not run', []],
    ['A1: `cd web; npm test` 4 passed', ['A1']],
    ['A1: npm run lint:\n  (not run)', []],
    ['A1: the e2e suite cannot run here', []],
    ['A1: 12 passed. 3 not run', ['A1']],
    ['A2 not run; A2 passed on the second try', ['A2']],
    ['A1 failed, 2 of 9', ['A1']],
  ]) assert.deepEqual(criteriaNamed(three, `Status: done\nVerified: ${verified}`), ids, verified)
  assert.deepEqual(criteriaNamed([{ id: 'A1' }, { id: 'A1-b' }], 'Verified: A1-b passed'), ['A1-b'], 'an id that begins another is not named by it')
  assert.deepEqual(criteriaNamed([], 'Verified: npm test passed'), [])

  const report = { sessionId: 's', projectId: 'p', turn: 2, reason: 'completed', dir: '/r', branch: 'b', task: 't', check: { status: 'passed' }, contract: { criteria } }
  const text = reportText(report, 'Done.\nStatus: done\nVerified: A10 passed', 2000)
  assert.match(text, /^<thread-report session="s" project="p" turn="2" reason="completed" status="done" check="passed" criteria="1\/2" dir="\/r" branch="b">\n/)
  assert.match(text, /Verified: A10 passed\n\nNo result under Verified: A1\n<\/thread-report>$/)
  const failed = reportText({ ...report, check: { status: 'failed', command: 'npm test', exit: '[exit code: 1]', output: 'boom' } }, 'Status: done\nVerified: not run', 2000)
  assert.match(failed, /not run\n\nNo result under Verified: A1, A10\n\nCheck failed: npm test\n/, 'the no-result line comes before the check verdict')
  assert.doesNotMatch(reportText(report, 'Status: done\nVerified: A1, A10 pass', 2000), /No result|Not settled/)
  // 0043 row 7: what CI or the owner settles counts in neither number; only a done report names it, after the no-result line.
  const mixed = { ...report, outside: ['x.md'], contract: { criteria: [...criteria, { id: 'A2', text: 'u', check: 'codecov', by: 'ci' }, { id: 'A3', text: 'v', check: 'look', by: 'owner' }] } }
  const left = reportText(mixed, 'Status: done\nVerified: A10 passed; A2 98%', 2000)
  assert.match(left, / criteria="1\/2" /)
  assert.ok(left.includes('A2 98%\n\nNo result under Verified: A1\n\nNot settled yet: A2 (CI), A3 (the owner)\n\nChanged outside scope: x.md\n'), left)
  assert.doesNotMatch(reportText(mixed, 'Status: blocked\nVerified: A10 passed', 2000), /Not settled yet/)
  assert.doesNotMatch(reportText({ ...mixed, stepCap: 50 }, 'Status: done\nVerified: A10 passed', 2000), /Not settled yet/)
  assert.doesNotMatch(reportText({ ...report, contract: undefined }, 'Status: done', 2000), /criteria=/, 'no contract, no count')
})

test('review: the brief from the stored contract, the reply read per criterion (0022 rows 6-7)', () => {
  const contract = { spec: '/s/x.md', decisions: [{ id: 'D1', grade: 'LOCKED', text: 'keep the API' }], scope: ['src/**'], criteria: [{ id: 'A1', text: 'parses', check: 'npm test' }, { id: 'A2', text: 'renders', check: 'npm run e2e' }, { id: 'A3', text: 'logs', check: 'grep' }] }
  assert.equal(reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract }), [
    'Review one change against its contract. You are read-only: change nothing.',
    'Worktree: /w/t',
    'Base commit: b0',
    'Read the change with: git -C /w/t diff b0, and git -C /w/t status for files not committed.',
    'Spec: /s/x.md',
    'Decisions:', 'D1 LOCKED: keep the API', 'Change only: src/**',
    'Acceptance criteria (name each under Verified):', 'A1: parses; check: npm test', 'A2: renders; check: npm run e2e', 'A3: logs; check: grep',
    '',
    // 0036 row 6: one full run at most.
    'Treat each criterion as failing until evidence shows otherwise; run its check when your tools allow it. Run the tests nearest the change first, and the whole suite at most once.',
    "Answer one line per criterion: 'A1: held | broken | unproven — evidence'. A broken line cites a failing check, an input that fails, or the spec line and the code line that disagree; a broken line without one does not count.",
    // 0043 row 16.
    "A criterion that says 'for every' is not held by the listed cases alone: try inputs beyond them. When an input breaks a criterion, name the whole class it belongs to, not only that input.",
    "Then one line for each departure no criterion covers: 'contradicts | omits | adds | settles: what, path:line'. contradicts: the change goes against a decision. omits: it leaves out what the task or the spec requires. adds: it does what nothing asked for. settles: it decides an OPEN decision, or a choice no decision covers, without saying so.",
    "Also one line for each change that weakens a test or check: a test deleted, skipped or loosened, or a test script, check configuration or baseline changed: 'weakens: what, path:line'.",
    // 0051 row 3.
    "Also one line for each defect the change has or leaves in the code it edits, whether or not a criterion names it: 'defect: what goes wrong and when, path:line'.",
    'Finding nothing is a valid answer. Skip style.',
  ].join('\n'))
  assert.ok(!reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract: { ...contract, spec: undefined } }).includes('Spec:'), 'no spec, no Spec line')
  // 0036 row 5: sensencajo's passing run, right after the line that says how to read the change.
  const ranLine = "sensencajo ran the project's check on this commit (abcdef0) after the thread's last turn, and it passed: npm test. Do not run it again; a criterion whose check is the project check is held by that run."
  assert.ok(reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract }, { command: 'npm test', head: 'abcdef0123456789' })
    .includes(`status for files not committed.\n${ranLine}\nSpec: /s/x.md\n`))
  assert.ok(!reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract }).includes('sensencajo ran'), 'no run, no line')
  // 0037 row 6: the earlier review's verdicts in the contract's order, a criterion it did not name as unproven, right after
  // the read line and before the ran line; none without the earlier review, or without a contract.
  const last = { head: '1234567890ab', held: ['A1'], broken: ['A2'], unproven: [], missing: ['A3'] }
  assert.ok(reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract }, { command: 'npm test', head: 'abcdef0123456789' }, last).includes([
    'status for files not committed.',
    'The last review saw 1234567 and found: A1 held, A2 broken, A3 unproven.',
    "Read first what changed since: git -C /w/t diff 1234567890ab. A criterion that review held and the delta does not touch may be answered 'held: unchanged since 1234567'. Check every broken or unproven criterion again.",
    "sensencajo ran the project's check on this commit (abcdef0)",
  ].join('\n')))
  assert.ok(!reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract }).includes('The last review saw'))
  // 0043 rows 2, 4, 6: no verdict asked on what CI or the owner settles; the delta line names it only once broken.
  const split = { ...contract, criteria: [contract.criteria[0], { ...contract.criteria[1], by: 'ci' }, { ...contract.criteria[2], by: 'owner' }] }
  const splitBrief = reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract: split }, undefined, { ...last, broken: [], missing: [] })
  assert.ok(splitBrief.includes("\nA2: renders; check: npm run e2e; settled by CI\nA3: logs; check: grep; settled by the owner\n"))
  assert.ok(splitBrief.includes("a broken line without one does not count.\nGive no verdict on a criterion settled by CI or the owner, unless you can show it broken.\nA criterion that says 'for every'"))
  assert.ok(splitBrief.includes('The last review saw 1234567 and found: A1 held.\n'))
  assert.ok(reviewBrief({ worktree: '/w/t', baseCommit: 'b0', contract: split }, undefined, { ...last, missing: [] }).includes('and found: A1 held, A2 broken.\n'))
  assert.ok(!reviewBrief({ worktree: '/w/t', baseCommit: 'b0', task: 'tidy' }, undefined, last).includes('The last review saw'), 'no contract, no verdicts')
  // A brief without a contract: the sentence after its task (0036 row 6), and the ran line too.
  assert.ok(reviewBrief({ worktree: '/w/t', baseCommit: 'b0', task: 'tidy' }, { command: 'make', head: 'abcdef0123' })
    .includes("for files not committed.\nsensencajo ran the project's check on this commit (abcdef0) after the thread's last turn, and it passed: make. Do not run it again; a criterion whose check is the project check is held by that run.\nTask:\ntidy\nRun the tests nearest the change first, and the whole suite at most once.\n\nAnswer one line for each departure from the task: "))

  const reply = [
    'Findings:',
    '- **A1:** held — npm test passes',
    '2. A2: **Broken** — test/e2e.test.js:9 fails',
    '`A1`: broken — a later line does not change the first',
    'A9: broken — not a criterion of this thread',
    '**contradicts**: D1, src/api.js:3',
    '> omits: the docs page',
    '- weakens: skips the parse test, test/parse.test.js:4',
    'adds nothing else',
  ].join('\n')
  // 0034 row 5: a weakens line is a departure.
  assert.deepEqual(parseReview(reply, contract.criteria), { held: ['A1'], broken: ['A2'], unproven: [], missing: ['A3'], departures: 3 })
  assert.equal(parseReview('Looks good to me.', contract.criteria), undefined)
  // 0051 row 3 and p1#2: a defect is a departure, and a line whose whole text is none is not.
  const departures = (reply) => parseReview(`A1: held\n${reply}`, contract.criteria).departures
  assert.equal(departures('- **defect:** loses the last row when empty, a.js:3\nDefect: none of the handlers closes the file, a.js:9'), 2)
  assert.equal(departures('defect: `None` is passed to parse(), a.py:3\nomits: None check on x, a.py:4\ndefect: none handled when empty, a.js:3\nadds: nonexistent flag, a.js:1'), 4)
  assert.equal(departures('defect: none\nweakens: none.\n**weakens:** None found.\n- **omits**: `none`;\n**settles: none**\nadds: none  \r'), 0)
  // 0043 row 5: of what CI or the owner settles, only a broken verdict counts, and silence is no gap.
  assert.deepEqual(parseReview('A1: held\nA2: unproven — CI only\nA3: held', split.criteria), { held: ['A1'], broken: [], unproven: [], missing: [], departures: 0 })
  assert.deepEqual(parseReview('A1: held\nA2: held\nA2: broken — coverage fell', split.criteria).broken, ['A2'], 'a held on it hides no later broken')
  assert.equal(parseReview('A2: held\nA3: unproven', split.criteria), undefined, 'no verdict on a criterion the reviewer settles')
  assert.deepEqual(parseReview('A2: broken — coverage fell to 90%', split.criteria), { held: [], broken: ['A2'], unproven: [], missing: ['A1'], departures: 0 })
  // Ids are matched as the contract gives them: any character but whitespace, and exactly.
  assert.deepEqual(parseReview('A_1: held\n**x:1**: broken\na_1: broken', [{ id: 'A_1' }, { id: 'x:1' }]), { held: ['A_1'], broken: ['x:1'], unproven: [], missing: [], departures: 0 })
})

test('failure packet: failing lines with their context, then the last lines, in 2000 characters (0022 row 11)', () => {
  const tap = 'TAP version 13\nok 1 - adds\nnot ok 2 - parses\n  ---\n  expected: 3\n  actual: 4\n  ...\nok 3 - logs\n# pass 2\n# fail 1\n'
  assert.equal(failurePacket(tap, ''), [
    'Failing lines:', 'ok 1 - adds', 'not ok 2 - parses', '  ---', '  expected: 3', '  actual: 4', '  ...', 'ok 3 - logs', '# pass 2', '# fail 1',
    'Last lines:', 'TAP version 13', 'ok 1 - adds', 'not ok 2 - parses', '  ---', '  expected: 3', '  actual: 4', '  ...', 'ok 3 - logs', '# pass 2', '# fail 1',
  ].join('\n'))
  const pytest = `${'collected 200 items\n'}${'.'.repeat(80)}\n${Array.from({ length: 40 }, (_, i) => `tests/test_mod.py::test_${i} PASSED`).join('\n')}\nFAILED tests/test_mod.py::test_parse - AssertionError: assert 3 == 4\n========= 1 failed, 199 passed in 2.1s =========\n`
  const packet = failurePacket(pytest, '')
  assert.ok(packet.startsWith('Failing lines:\ntests/test_mod.py::test_39 PASSED\nFAILED tests/test_mod.py::test_parse - AssertionError: assert 3 == 4\n'))
  assert.ok(!packet.includes('collected 200 items'), 'lines far from a failure are left out of the failing lines and the last lines')
  assert.match(failurePacket('', 'FAIL src/parse.test.js\n  ● parses\n\n    Expected: 3\n    Received: 4\n'), /^Failing lines:\n\[stderr\]\nFAIL src\/parse\.test\.js\n  ● parses\n\n    Expected: 3\n    Received: 4\nLast lines:\n/, 'stderr is read after stdout as one stream')
  // Many failures: at most 40 lines, each cut to 200 characters, and the whole within 2000, the failing lines giving way first.
  const many = [...Array.from({ length: 60 }, (_, i) => `not ok ${i} ${'x'.repeat(300)}`), ...Array.from({ length: 15 }, (_, i) => `# summary ${i}`)].join('\n')
  const cut = failurePacket(many, '')
  assert.ok(cut.length <= 2000, String(cut.length))
  const [failing, last] = cut.split('\nLast lines:\n')
  assert.equal(last, Array.from({ length: 15 }, (_, i) => `# summary ${i}`).join('\n'), 'the last lines survive whole')
  assert.ok(failing.startsWith('Failing lines:\nnot ok 0 '))
  assert.ok(failing.split('\n').slice(1).every((line) => line.length <= 200) && failing.split('\n').length > 2)
  const long = failurePacket(Array.from({ length: 20 }, (_, i) => `not ok ${i} ${'x'.repeat(300)}`).join('\n'), '')
  assert.ok(long.startsWith('Last lines:\n') && long.length <= 2000, 'last lines too long for the bound leave no room for failing lines')
  assert.equal(failurePacket('x'.repeat(2500), 'all good'), `${'x'.repeat(2500)}\n[stderr]\nall good`.slice(-2000), 'no failing line: the last 2000 characters')
})

test('cheapestStart: the first minute a model pays its lowest factor, from the owner\'s price (0025 row 1)', () => {
  const at = (text) => Date.parse(`${text}Z`)
  const peak = { hours: 'Mon-Fri 01:00-04:00, 06:00-10:00', peakFactor: 2 }
  const night = { hours: '22:00-08:00', peakFactor: 0.5 }
  // A factor above 1: the hours are the expensive time. Friday evening is already cheap; Monday 03:00 waits for 04:00.
  assert.equal(cheapestStart(peak, at('2026-12-18T20:00')), at('2026-12-18T20:00'))
  assert.equal(cheapestStart(peak, at('2026-12-21T03:00:30')), at('2026-12-21T04:00'))
  assert.equal(cheapestStart(peak, at('2026-12-21T05:59')), at('2026-12-21T05:59'), 'between the two ranges is cheap')
  assert.equal(cheapestStart(peak, at('2026-12-21T09:15')), at('2026-12-21T10:00'))
  // A factor below 1: the hours are the cheap time, across midnight.
  assert.equal(cheapestStart(night, at('2026-12-21T12:00')), at('2026-12-21T22:00'))
  assert.equal(cheapestStart(night, at('2026-12-21T23:30')), at('2026-12-21T23:30'))
  assert.equal(cheapestStart(night, at('2026-12-22T07:59')), at('2026-12-22T07:59'))
  assert.equal(cheapestStart(night, at('2026-12-22T08:00')), at('2026-12-22T22:00'))
  // Every minute the same: no price, no hours, a factor of 1, or hours that cover every minute.
  const noon = at('2026-12-21T12:00')
  for (const price of [undefined, { hours: '', peakFactor: 2 }, { hours: '22:00-08:00', peakFactor: 1 }, { hours: '00:00-00:00', peakFactor: 2 }]) {
    assert.equal(cheapestStart(price, noon), noon, JSON.stringify(price))
  }
  // The same answers as a walk one minute at a time over the 8 days, for day ranges, midnight crossings and both factors.
  const walk = (price, now) => {
    const hours = price?.hours ? parsePeakHours(price.hours) : undefined
    if (hours === undefined || price.peakFactor === 1) return now
    const cheap = (time) => isPeak(time, hours) === price.peakFactor < 1
    if (cheap(now)) return now
    for (let time = Math.floor(now / 60000) * 60000 + 60000; time <= now + 8 * 86400000; time += 60000) if (cheap(time)) return time
    return now
  }
  const prices = [peak, night, { hours: 'Sat-Sun 10:00-12:30', peakFactor: 0.5 }, { hours: 'Mon 23:00-01:00', peakFactor: 0.5 }, { hours: 'Fri-Mon 07:15-07:45, 20:00-02:00', peakFactor: 3 }, { hours: 'Wed 00:00-24:00', peakFactor: 0.25 }]
  let seed = 7
  const next = () => (seed = (seed * 48271) % 2147483647)
  for (const price of prices) {
    for (let i = 0; i < 40; i += 1) {
      const now = at('2026-12-14T00:00') + (next() % (9 * 86400)) * 1000
      assert.equal(cheapestStart(price, now), walk(price, now), `${price.hours} at ${new Date(now).toISOString()}`)
    }
  }
  // The factor in effect at a time.
  assert.equal(priceFactor(peak, at('2026-12-21T03:00')), 2)
  assert.equal(priceFactor(peak, at('2026-12-21T04:00')), 1)
  assert.equal(priceFactor(night, at('2026-12-21T23:00')), 0.5)
  assert.equal(priceFactor(undefined, noon), 1)
})

test('a round report\'s replies, and which review threads are unanswered (0005 rows 9, 11)', () => {
  const replies = prReplies('Fixed it.\nR1 is not a reply yet\n**Replies:**\n- [R1] renamed it\n* [R2]   kept it: the API needs it  \n[R1] second\n[R3]\nStatus: done')
  assert.deepEqual([...replies], [['R1', 'renamed it'], ['R2', 'kept it: the API needs it']])
  assert.deepEqual([...prReplies('[R1] no heading')], [])
  const t = (resolved, ...bodies) => ({ resolved, comments: bodies.map((body) => ({ body, pending: body === 'draft' })) })
  assert.equal(unanswered(t(false, 'Rename this.')), true)
  assert.equal(unanswered(t(false, 'Rename this.', 'sensencajo (thread sensencajo/dot-1): done')), false)
  assert.equal(unanswered(t(false, 'sensencajo (thread x): done', 'Still wrong.')), true)
  assert.equal(unanswered(t(false, 'sensencajo (thread x): done', 'draft')), false, 'a pending comment is not yet posted')
  assert.equal(unanswered(t(true, 'Rename this.')), false)
  assert.equal(unanswered(t(false)), false)
})

test('the Review part counts verdicts and keeps only the lines that need an answer (0047 row 4)', () => {
  const criteria = [{ id: 'A1' }, { id: 'A2' }, { id: 'A3' }, { id: 'A.4' }]
  const part = (reply) => reviewLines(reply, parseReview(reply, criteria), criteria, '/r.md')
  assert.equal(part('A1: held\nA2: held\nA3: held\nA.4: held — ok'), 'Review: 4 held (A1, A2, A3, A.4).\nFull reply: /r.md')
  assert.equal(part('  > 1. **A1**: unproven — no way to run it\nAx4: broken\nsettles: a name, a.js:1\nadds: b, b.js:2\ndefect: none of c closes, c.js:3\nweakens: none'),
    'Review: 1 unproven, 3 departures, not named: A2, A3, A.4.\n> 1. **A1**: unproven — no way to run it\nsettles: a name, a.js:1\nadds: b, b.js:2\ndefect: none of c closes, c.js:3\nFull reply: /r.md')
  const long = part(`A1: held\nA2: broken — ${'x'.repeat(5000)}`)
  assert.equal(long.length, 'Review: 1 held (A1), 1 broken, not named: A3, A.4.'.length + 1 + 4000 + ' […]'.length + '\nFull reply: /r.md'.length)
})
