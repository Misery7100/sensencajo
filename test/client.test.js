import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { hookRuntime, nodes, textOf, settle, pillClick, pills, menuItems } from './helpers.js'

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
    rules: 'Never push.',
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
    // Threads per day and pause at budget (0026 rows 11-12): blank and unticked for a project without them.
    const pauseBox = () => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'pauseAtBudget')
    assert.deepEqual([budgetInput('threadsPerDay').props.value, pauseBox().props.type, pauseBox().props.checked], ['', 'checkbox', false])
    budgetInput('threadsPerDay').props.onChange({ target: { value: ' 2 ' } })
    tree = runtime.render(Page, { t })
    pauseBox().props.onChange({ target: { checked: true } })
    tree = runtime.render(Page, { t })
    // Standing rules (0011 row 5): a prefilled multi-line field, sent trimmed when changed.
    const rulesField = () => nodes(tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === 'rulesLabel')
    assert.equal(rulesField().props.value, 'Never push.')
    rulesField().props.onChange({ target: { value: 'Never push.\nRun tests first.\n' } })
    tree = runtime.render(Page, { t })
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
    const change = { id: 'dot', changes: { coordinatorProvider: 'p', coordinatorModel: 'flash', coordinatorEffort: 'max', coordinatorPreset: 'review', dirs: ['/s'], checks: { '/s': 'make check' }, budget: { daily: 7.5, weekly: null }, maxThreadsPerDay: 2, pauseAtBudget: true, rules: 'Never push.\nRun tests first.' } }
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
    stats: { threads: 12, doneReports: 10, firstTryPasses: 0, criteriaNamed: 41, criteriaTotal: 45, reviews: 7, broken: 2, escalations: 0, checkRetries: 3, memoryRewrites: 2, linesRetired: 5 },
    threads: [
      { ...thread('dot-1', 'busy task', 'working'), model: 'p/m1', escalatedFrom: 'sensencajo/dot-0', tokens: { used: 1234, window: 128000 }, check: { at: 1, passed: false, exitCode: 1 }, reviewOwed: true, usage: { total: 2500000, cachedShare: 97, cost: 0.123 } },
      { ...thread('dot-2', 'quiet task', 'idle'), check: { at: 1, passed: true, exitCode: 0 }, reviewOwed: false, review: { turn: 1, held: ['A1'], broken: ['A2', 'A3'], unproven: [], missing: [], departures: 0 }, usage: { total: 999600, cachedShare: 0, cost: 0.004 } }, thread('dot-3', 'idle too', 'idle'), thread('dot-4', 'old task', 'resolved'),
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
      statsThreads: '{n} threads', statsFirstTry: '{passed} of {done} first', statsCriteria: 'named {named}/{total}', statsReviews: '{n} reviews: {broken} broken', statsEscalations: '{n} escalations', statsMemory: '{n} rewrites: {retired} retired',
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
    // 0022 row 17: one line of counters under the threads, a part left out while its first count is 0.
    assert.deepEqual(nodes(tree).filter((n) => n.props.className === 'sensencajo-caption sensencajo-stats').map(textOf), ['12 threads · 0 of 10 first · named 41/45 · 7 reviews: 2 broken · 2 rewrites: 5 retired'])
    assert.deepEqual(toggles().map(textOf), ['threadList', 'resolved 1'], 'no kept toggle without a kept worktree')
    assert.deepEqual(toggles().map((n) => n.props['aria-expanded']), ['false', 'false'])
    for (const hidden of ['busy task', 'quiet task', 'old task']) assert.ok(!textOf(tree).includes(hidden), `${hidden} starts hidden`)

    toggles()[0].props.onClick()
    tree = runtime.render(Page, { t })
    for (const shown of ['busy task', 'quiet task', 'working', 'p/m1', 'escalatedFrom', '1.2k / 128k tokens', 'sensencajo/dot-1', '2.5M t 97% + $0.12', '1.0M t 0% + <$0.01', 'metaUsage', '12k t 40%']) assert.ok(textOf(tree).includes(shown), shown)
    assert.equal(nodes(tree).find((n) => textOf(n) === '12k t 40%' && n.props.title !== undefined)?.props.title, 'none for q/x, q/y', 'an unpriced figure names its models')
    assert.deepEqual(nodes(tree).filter((n) => n.props.className === 'sensencajo-check').map((n) => [textOf(n), n.props['data-passed']]),
      [['checkFailed', 'false'], ['checkPassed', 'true']], 'a chip on each checked thread, none on the others')
    // 0022 row 9: review owed, or the last review's broken count; none on a thread never reviewed.
    assert.deepEqual(nodes(tree).filter((n) => n.props.className === 'sensencajo-review').map((n) => [textOf(n), n.props['data-attention']]),
      [['reviewOwed', 'true'], ['reviewedBroken', 'true']])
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
    // Roll over at (0027 row 2) and steps per turn (0026 row 9): in the Alerts group, prefilled with the default, sent the same way.
    const rollover = () => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'rolloverLabel')
    assert.equal(rollover().props.value, '150000')
    rollover().props.onChange({ target: { value: ' 200000 ' } })
    tree = runtime.render(Section, { t })
    posted.length = 0
    await save().props.onClick()
    assert.deepEqual(posted, [{ changes: { rolloverTokens: 200000 } }])
    tree = runtime.render(Section, { t })
    const steps = () => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'stepsLabel')
    assert.equal(steps().props.value, '100')
    for (const [typed, sent] of [[' 3 ', 3], ['', '']]) {
      steps().props.onChange({ target: { value: typed } })
      tree = runtime.render(Section, { t })
      posted.length = 0
      await save().props.onClick()
      assert.deepEqual(posted, [{ changes: { maxStepsPerTurn: sent } }])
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
    coordinator: { sessionId: 'c1', state: 'idle', live: false, tokens: { used: 152000 }, contextHigh: true },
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
    // 0027 row 1, p1#2: a coordinator not loaded shows its last call's context, amber past the rollover threshold.
    const context = nodes(tree).filter((n) => n.props.className === 'sensencajo-context')
    assert.deepEqual(context.map((n) => [textOf(n), n.props['data-level']]), [['152k tokens', 'soft']], 'the thread under it, not past any threshold, stays plain')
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

    // 0027 rows 4, 17: Roll over on the coordinator row posts at once; while it runs the row says so and offers no second one.
    const rollover = () => nodes(tree).find((n) => n.type === 'button' && n.props['aria-label'] === 'rolloverOf')
    await rollover().props.onClick()
    await settle()
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/rollover', { projectId: 'dot' }])
    project.rollover = { from: 'c1', startedAt: '2026-12-18T10:00:00.000Z', by: 'owner' }
    tree = runtime.render(Page, props)
    await settle()
    tree = runtime.render(Page, props)
    assert.equal(rollover(), undefined)
    assert.ok(nodes(tree).some((n) => n.props.className === 'sensencajo-caption' && textOf(n) === 'rollingOver'))
    delete project.rollover
    posted.length = 0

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
    queued: [{ id: 'queued-0a1b2c3d', task: 'sweep\n  deps', startsAt: '2026-12-21T22:00:00.000Z', model: 'q/flash', factor: 0.5 }, { id: 'queued-9f9f9f9f', task: 'new' }],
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
    if (url === '/sensencajo/queued/cancel') project.queued = project.queued.filter((q) => q.id !== JSON.parse(init.body).id)
    return reply(200, { ok: true, text: 'thread archived; worktree kept at /w/x; it has uncommitted changes' })
  }
  try {
    const texts = {
      resolveOf: 'Resolve {task}', archiveOf: 'Archive {task}', resolveFailed: 'Not resolved: {reason}',
      archiveConfirm: 'Archive {task}? branch {branch} kept', resolvedList: 'Resolved ({count})', keptList: 'Kept ({count})',
      queuedLine: 'Queued: {task} — starts {time} UTC, {model} at {factor}×', queuedUnchecked: 'Queued: {task} — start not checked yet', cancelQueuedOf: 'Cancel queued {task}', cancelFailed: 'Not cancelled: {reason}',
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
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'cancel').props.onClick()
    tree = runtime.render(Page, props)

    // A queued start shows on one line with a Cancel button that posts its id; a refusal shows on the line (0025 row 9).
    const queuedRow = () => nodes(tree).find((n) => n.props.className === 'sensencajo-thread sensencajo-queued')
    assert.deepEqual(nodes(tree).filter((n) => n.props.className === 'sensencajo-thread sensencajo-queued')
      .map((row) => textOf(nodes(row).find((n) => n.props.className === 'sensencajo-task'))),
    ['Queued: sweep deps — starts 22:00 UTC, q/flash at 0.5×', 'Queued: new — start not checked yet'], 'a start not checked yet still shows, with Cancel (p2#5)')
    assert.equal(textOf(nodes(queuedRow()).find((n) => n.props['aria-label'] === 'Cancel queued sweep deps')), 'cancel')
    refuse = 'unknown queued start queued-0a1b2c3d'
    await click('Cancel queued sweep deps')
    assert.deepEqual(posted.at(-1), ['/sensencajo/queued/cancel', { id: 'queued-0a1b2c3d' }])
    assert.equal(textOf(nodes(queuedRow()).find((n) => n.props.role === 'alert')), 'Not cancelled: unknown queued start queued-0a1b2c3d')
    refuse = false
    await click('Cancel queued sweep deps')
    await settle()
    tree = runtime.render(Page, props)
    assert.equal(nodes(tree).find((n) => n.props['aria-label'] === 'Cancel queued sweep deps'), undefined, 'the reload drops the cancelled start')
  } finally {
    runtime.unmount()
    globalThis.fetch = saved[0]
    globalThis.document = saved[1]
  }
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
  let pauseReason = 'owner'
  const saved = [globalThis.fetch, globalThis.document]
  globalThis.document = { activeElement: null }
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, defaults: {}, projects })
    if (url === '/sensencajo/models' || url === '/sensencajo/presets') return reply(200, [])
    posted.push([url, JSON.parse(init.body)])
    await gate
    if (refuse) return reply(400, { error: refuse })
    if (url === '/sensencajo/project/pause') {
      const { projectId, paused } = JSON.parse(init.body)
      const project = projects.find((p) => p.id === projectId)
      if (paused) Object.assign(project, { pausedAt: '2026-12-18T22:40:00.000Z', pauseReason })
      else { delete project.pausedAt; delete project.pauseReason }
    }
    return reply(200, { text: 'ok' })
  }
  try {
    const texts = {
      settingsOf: 'Settings for {name}', unarchiveOf: 'Unarchive {name}', archivedProjects: 'Archived projects ({count})',
      archiveProjectConfirm: 'Archive {name}? {sessions}', deleteProjectConfirm: 'Delete {name}? all kept', threads: '{n} threads', threadsOne: '{n} thread',
      sessions: '{n} sessions', sessionsOne: '{n} session',
      summary: '{projects} {threads} {working}', projects: '{n} projects', projectsOne: '{n} project', saveFailed: 'Not saved: {reason}',
      startCoordinatorOf: 'Start a coordinator for {name}', startFailed: 'Not started: {reason}',
      pauseOf: 'Pause {name}', resumeOf: 'Resume {name}', resumeFailed: 'Not resumed: {reason}',
      pausedSince: 'Paused since {time} UTC', pausedSinceWhy: 'Paused since {time} UTC ({reason})',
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
    assert.deepEqual(cardButtons('Dot'), ['newThread', 'pause', 'settings', 'startCoordinator'])

    // Pause posts at once; a paused card says since when, offers Resume, and hides New thread (0026 row 7).
    const pausedCaption = () => textOf(nodes(cardOf('Dot')).find((n) => n.props.className === 'sensencajo-caption sensencajo-paused') ?? { props: {}, children: [] })
    await click('Pause Dot')
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/pause', { projectId: 'dot', paused: true }])
    assert.deepEqual(cardButtons('Dot'), ['resume', 'settings', 'startCoordinator'])
    assert.equal(pausedCaption(), 'Paused since 22:40 UTC')
    refuse = 'project dot is not paused'
    await click('Resume Dot')
    assert.equal(textOf(nodes(cardOf('Dot')).find((n) => n.props.role === 'alert')), 'Not resumed: project dot is not paused')
    refuse = false
    await click('Resume Dot')
    assert.deepEqual(posted.at(-1), ['/sensencajo/project/pause', { projectId: 'dot', paused: false }])
    assert.deepEqual(cardButtons('Dot'), ['newThread', 'pause', 'settings', 'startCoordinator'])
    assert.equal(pausedCaption(), '')
    // A pause the project set itself names its reason.
    pauseReason = 'daily budget'
    await click('Pause Dot')
    assert.equal(pausedCaption(), 'Paused since 22:40 UTC (daily budget)')
    await click('Resume Dot')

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
