import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mock, test } from 'node:test'
import { hookRuntime, nodes, textOf, settle, pillClick, pills, menuItems, layoutStub } from './helpers.js'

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
    inject: () => {},
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
    layout: layoutStub(),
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
    { sessionId: 's1', branch: 'sensencajo/dot-1', worktree: '/w/s1', task: 'fix it', state: 'working', live: true, model: 'p/m1', tokens: { used: 1234, window: 128000 } },
  ] }] } }
  const text = render(Page({ t }))
  // 0028: the dashboard lists every open thread with its project, and the project in the table.
  for (const expected of ['Dot', 'fix it', 'stateWorking', 'threadList', 'projectsTitle']) assert.ok(text.includes(expected), expected)
  panelState.data.projects[0].coordinator = { sessionId: 'c1', state: 'idle', live: false }
  const withHub = render(Page({ t }))
  // Row 13: no session id, model, branch or path is printed.
  for (const hidden of ['c1', 's1', 'p/m1', 'sensencajo/dot-1', '/w/s1']) assert.ok(!withHub.includes(hidden), hidden)
  panelState = { error: 'HTTP 503' }
  assert.match(render(Page({ t })), /loadFailed/)
})

test('session owners: read only while the sidebar has the service, set at each read, kept over a failure, cleared at the end (0044 rows 3-4)', async () => {
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const start = (service) => {
    const disposers = []
    const ctx = {
      effect: (fn) => { disposers.push(fn()) },
      locale: { register: () => () => {}, bind: () => (key) => key },
      slots: { inject: (_owner, fn) => fn(), register: () => {} },
      layout: layoutStub(),
      inject: (names, fn) => { if (names.every((n) => n === 'sessionOwners' && service !== undefined)) fn({ ...ctx, sessionOwners: service }) },
    }
    mod.factory(() => hookRuntime().React).apply(ctx)
    return () => disposers.forEach((dispose) => dispose?.())
  }
  const saved = globalThis.fetch
  const reads = []
  let reply = async () => ({ ok: true, status: 200, json: async () => ({ refreshMs: 50, owners: { t1: 'c1', c1: 'c1' } }) })
  globalThis.fetch = (url, init) => { reads.push([url, init.signal]); return reply() }
  const logged = mock.method(console, 'error', () => {})
  mock.timers.enable({ apis: ['setTimeout'] })
  const next = async (ms) => { mock.timers.tick(ms); await settle() }
  try {
    start(undefined)()
    assert.equal(reads.length, 0, 'nothing is asked without the service')

    const said = []
    const stop = start({ set: (source, owners) => { said.push([source, owners]); return () => said.push('cleared') } })
    await settle()
    assert.deepEqual([reads.map(([url]) => url), said], [['/sensencajo/owners'], [['sensencajo', { t1: 'c1', c1: 'c1' }]]], 'at once, with no panel open')

    reply = async () => ({ ok: true, status: 200, json: async () => ({ refreshMs: 50, owners: { t1: 'c2', c2: 'c2' } }) })
    await next(49)
    assert.equal(reads.length, 1)
    await next(1)
    assert.deepEqual(said.at(-1), ['sensencajo', { t1: 'c2', c2: 'c2' }], 'again every refreshMs')

    reply = async () => ({ ok: false, status: 503, json: async () => ({}) })
    await next(50)
    assert.deepEqual([reads.length, said.length], [3, 2], 'a failed read keeps the last map')
    assert.deepEqual(logged.mock.calls.map(({ arguments: [text, error] }) => [text, error.message]), [['sensencajo: session owners not set:', 'HTTP 503']])
    await next(4999)
    assert.equal(reads.length, 3)
    let answer
    reply = () => new Promise((resolve) => { answer = resolve })
    await next(1)
    assert.equal(reads.length, 4, 'tried again after 5 seconds')

    stop()
    assert.deepEqual([said.length, said.at(-1), reads.at(-1)[1].aborted], [3, 'cleared', true])
    answer({ ok: true, status: 200, json: async () => ({ refreshMs: 50, owners: { t1: 'c3' } }) })
    await settle()
    await next(5000)
    assert.deepEqual([said.length, reads.length], [3, 4], 'a read that ends late sets nothing, and none follows')

    reply = async () => ({ ok: true, status: 200, json: async () => ({ refreshMs: 50, owners: {} }) })
    start({ set: () => { throw new Error('changed') } })
    await settle()
    assert.equal(logged.mock.calls.at(-1).arguments[1].message, 'changed', 'an error of the service itself is not lost')
  } finally {
    mock.timers.reset()
    logged.mock.restore()
    globalThis.fetch = saved
  }
})

test('panel state: a read its own reload or unmount aborted shows no error', async () => {
  const runtime = hookRuntime()
  const sets = []
  const React = { ...runtime.React, useState: (initial) => { const [value, set] = runtime.React.useState(initial); return [value, (next) => { sets.push(next); set(next) }] } }
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  let Page
  mod.factory(() => React).apply({
    effect: (fn) => fn(), inject: () => {},
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { if (options.name === 'main') Page = component } },
    layout: layoutStub(),
  })
  const saved = globalThis.fetch
  globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  try {
    runtime.render(Page, { t: (key) => key })
    runtime.unmount()
    await settle()
    assert.deepEqual(sets, [])
  } finally {
    globalThis.fetch = saved
  }
})

test('settings modal: gear opens it prefilled, dropdowns from the catalog, text fallback, saves only what changed', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  mod.factory(() => runtime.React).apply({
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    inject: () => {},
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
    layout: layoutStub(),
  })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/r', '/s'], preset: 'implement', memory: 'MEMORY.md', model: 'p/m1', home: '/h/dot',
    threadModel: { provider: 'p', model: 'm1' }, coordinatorModel: { provider: '', model: '' }, threads: [], checks: { '/r': 'npm test', '/s': 'make' },
    checkFiles: { '/r': ['jest.config.js'], '/s': ['Makefile'] },
    reviewSkip: { '/s': ['CHANGELOG.md', 'NEWS.md'] },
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
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, forge: true, subagentModels: ['p/m1', 'q/flash'], projects: [project] })
    if (url === '/sensencajo/models') return reply(200, [{ provider: 'p', model: 'm1' }, { provider: 'p', model: 'flash', efforts: ['high', 'max'] }])
    if (url === '/sensencajo/presets') return reply(503, { error: 'no preset registry is available' })
    if (url === '/sensencajo/pulls?project=dot') return reply(200, { items: [] })
    if (url === '/sensencajo/project') {
      posted.push(JSON.parse(init.body))
      const body = { ok: true, text: 'updated', ...(warning === undefined ? {} : { warning }) }
      warning = undefined
      return reply(200, body)
    }
    return reply(404, {})
  }
  try {
    // 0037 row 3's label carries its folder; every other key reads as itself.
    const t = (key) => key
    const Page = registered.main.component
    runtime.render(Page, { t })
    await settle()
    let tree = runtime.render(Page, { t })
    // Settings lives on the project page (0028 row 15).
    nodes(tree).find((n) => n.props['aria-label'] === 'openOf').props.onClick()
    tree = runtime.render(Page, { t })
    const gear = nodes(tree).find((n) => n.props['aria-label'] === 'settingsOf')
    assert.ok(gear, 'the project page has a gear')
    gear.props.onClick()
    runtime.render(Page, { t })
    await settle()
    tree = runtime.render(Page, { t })
    const dialog = nodes(tree).find((n) => n.props.role === 'dialog')
    assert.equal(dialog.props['aria-modal'], 'true')
    const text = textOf(dialog)
    for (const expected of ['models', 'projectGroup', 'threadModel', 'coordinatorModel', 'presetLabel', 'coordinatorPresetLabel', 'projectFolder', 'projectFolderHint', '/h/dot', 'memoryPath', 'memoryHint', 'dirsLabel', '/r', '/s', 'remove', 'addDir', 'checksReviewsTitle', 'checksReviewsHint', 'checksHint']) {
      assert.ok(text.includes(expected), expected)
    }
    assert.ok(text.includes('presetsUnavailable'), 'an unavailable preset list falls back to a text field')
    const memoryRow = nodes(dialog).find((n) => n.props.className === 'sensencajo-srow' && textOf(n).includes('memoryPath'))
    assert.deepEqual([textOf(memoryRow).includes('memoryHint'), nodes(memoryRow).some((n) => n.type === 'input' && n.props.value === 'MEMORY.md')], [true, true],
      'a settings row holds its label, its hint and its control')
    assert.deepEqual(pills(dialog).map((n) => n.props['aria-label']), ['threadModel: p / m1', 'effortOf: effortDefault', 'coordinatorModel: inheritModel', 'effortOf: effortDefault', 'reviewerModel: inheritModel', 'effortOf: effortDefault'],
      'three model dropdowns, prefilled, each with its effort; an unset coordinator or reviewer model shows inherit (0031 row 17)')
    assert.deepEqual(pills(dialog).map((n) => n.props.disabled), [false, false, false, true, false, true], 'an inherited model\'s effort is not chosen here (0020 row 15)')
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

    // The project's reviewer model (0031 row 17), with its effort, goes as reviewerProvider, reviewerModel, reviewerEffort.
    assert.ok(!textOf(tree).includes('reviewerRefused'), 'no model, no warning')
    pills(tree)[4].props.onClick(pillClick)
    tree = runtime.render(Page, { t })
    menuItems(tree)[1].props.onClick()
    tree = runtime.render(Page, { t })
    assert.ok(!textOf(tree).includes('reviewerRefused'), 'a model DSH allows shows no warning')
    pills(tree)[4].props.onClick(pillClick)
    tree = runtime.render(Page, { t })
    menuItems(tree)[2].props.onClick()
    tree = runtime.render(Page, { t })
    // A model DSH keeps from agents says so before it is saved, as a note: sensencajo's own reviews use it (0047 p1#10).
    assert.equal(textOf(nodes(tree).find((n) => n.props.role === 'note')), 'reviewerRefused')
    assert.equal(nodes(tree).find((n) => n.props.role === 'alert'), undefined)
    pills(tree)[5].props.onClick(pillClick)
    tree = runtime.render(Page, { t })
    menuItems(tree).find((n) => textOf(n).trim() === 'high').props.onClick()
    tree = runtime.render(Page, { t })

    // Set the coordinator preset (a text field while the preset list is unavailable) and drop a dir, then save:
    // only those changes go out, each model with its effort.
    nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'coordinatorPresetLabel').props.onChange({ target: { value: ' review ' } })
    tree = runtime.render(Page, { t })
    // Budget (0019 row 3): the dialog's fields prefilled, a changed one sent as a number and a cleared one as null.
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
    // Pull requests (0005 row 3): unticked, and open to tick while DSH's forge is there.
    const pullsBox = () => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'pullRequests')
    assert.deepEqual([pullsBox().props.checked, pullsBox().props.disabled], [false, false])
    assert.ok(!textOf(tree).includes('pullsNeedForge'))
    pullsBox().props.onChange({ target: { checked: true } })
    tree = runtime.render(Page, { t })
    // Standing rules (0011 row 5): a prefilled multi-line field, sent trimmed when changed.
    const rulesField = () => nodes(tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === 'rulesLabel')
    assert.equal(rulesField().props.value, 'Never push.')
    rulesField().props.onChange({ target: { value: 'Never push.\nRun tests first.\n' } })
    tree = runtime.render(Page, { t })
    // Review rules under them (0049 row 6).
    const reviewRules = () => nodes(tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === 'reviewRulesLabel')
    assert.equal(reviewRules().props.value, '')
    reviewRules().props.onChange({ target: { value: ' Cancelled where?\n' } })
    tree = runtime.render(Page, { t })
    // 0039 rows 1-3: a wide dialog; one card per folder, headed by its path, holding command, check files and skip review.
    assert.equal(nodes(tree).find((n) => n.props.role === 'dialog').props['data-wide'], '')
    const cards = nodes(tree).filter((n) => n.props.className === 'sensencajo-card sensencajo-folder')
    assert.deepEqual(cards.map((card) => [textOf(nodes(card).find((n) => n.props.className === 'sensencajo-folder-path')),
      ...nodes(card).filter((n) => n.type === 'textarea').map((n) => [n.props['aria-label'], n.props['data-code'], n.props.rows, n.props.spellCheck])]), [
      ['/r', ['checkCommandLabel: /r', 'command', 3, false], ['checkFilesLabel: /r', 'globs', 2, false], ['reviewSkipLabel: /r', 'globs', 2, false]],
      ['/s', ['checkCommandLabel: /s', 'command', 3, false], ['checkFilesLabel: /s', 'globs', 2, false], ['reviewSkipLabel: /s', 'globs', 2, false]],
    ])
    // Checks: one prefilled field per folder; an edit to /r is dropped with the folder, a padded multi-line edit to /s is
    // trimmed at the ends and keeps its inner newline (0039 row 4).
    const checkInput = (dir) => nodes(tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === `checkCommandLabel: ${dir}`)
    assert.deepEqual([checkInput('/r').props.value, checkInput('/s').props.value], ['npm test', 'make'])
    checkInput('/r').props.onChange({ target: { value: 'npm run lint' } })
    tree = runtime.render(Page, { t })
    checkInput('/s').props.onChange({ target: { value: ' make check\nmake lint \n' } })
    tree = runtime.render(Page, { t })
    // 0034 row 7: check files under each check, the stored globs one per line (0039 row 5); sent as its globs once they differ (p1#9).
    const filesInput = (dir) => nodes(tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === `checkFilesLabel: ${dir}`)
    assert.deepEqual([filesInput('/r').props.value, filesInput('/s').props.value, filesInput('/s').props.placeholder], ['jest.config.js', 'Makefile', 'checkFilesPlaceholder'])
    filesInput('/r').props.onChange({ target: { value: '' } })
    tree = runtime.render(Page, { t })
    filesInput('/s').props.onChange({ target: { value: ' Makefile\n\n test/baseline/** \n' } })
    tree = runtime.render(Page, { t })
    // 0037 row 3: Skip review, one field per folder, empty by default, the stored globs one per line; sent as its globs once
    // they differ, commas and newlines alike.
    const skipInput = (dir) => nodes(tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === `reviewSkipLabel: ${dir}`)
    assert.deepEqual([skipInput('/r').props.value, skipInput('/s').props.value, skipInput('/s').props.placeholder], ['', 'CHANGELOG.md\nNEWS.md', 'reviewSkipPlaceholder'])
    skipInput('/r').props.onChange({ target: { value: 'README.md' } })
    tree = runtime.render(Page, { t })
    // Only spacing and separators change: nothing is sent for /s (0039 row 5).
    skipInput('/s').props.onChange({ target: { value: ' CHANGELOG.md ,\n\nNEWS.md,' } })
    tree = runtime.render(Page, { t })
    nodes(tree).find((n) => n.props['aria-label'] === 'removeDir').props.onClick()
    tree = runtime.render(Page, { t })
    assert.equal(checkInput('/r'), undefined, 'a folder dropped in this save loses its check row')
    await nodes(nodes(tree).find((n) => n.props.role === 'dialog')).find((n) => n.props['data-variant'] === 'primary').props.onClick()
    const change = { id: 'dot', changes: { coordinatorProvider: 'p', coordinatorModel: 'flash', coordinatorEffort: 'max', reviewerProvider: 'p', reviewerModel: 'flash', reviewerEffort: 'high', coordinatorPreset: 'review', dirs: ['/s'], checks: { '/s': 'make check\nmake lint' }, checkFiles: { '/s': 'Makefile, test/baseline/**' }, budget: { daily: 7.5, weekly: null }, maxThreadsPerDay: 2, pauseAtBudget: true, pullRequests: true, rules: 'Never push.\nRun tests first.', reviewRules: 'Cancelled where?' } }
    assert.deepEqual(posted, [change])
    tree = runtime.render(Page, { t })
    assert.ok(nodes(tree).find((n) => n.props.role === 'dialog'), 'a save the coordinator did not take stays open')
    assert.match(textOf(nodes(tree).find((n) => n.props.role === 'alert' && !textOf(n).startsWith('reviewer'))), /savedWithWarning/)
    await nodes(nodes(tree).find((n) => n.props.role === 'dialog')).find((n) => n.props['data-variant'] === 'primary').props.onClick()
    assert.deepEqual(posted, [change, change])
    tree = runtime.render(Page, { t })
    assert.equal(nodes(tree).find((n) => n.props.role === 'dialog'), undefined, 'a successful save closes the modal')
  } finally {
    runtime.unmount()
    globalThis.fetch = saved
    globalThis.document = savedDocument
  }
})

test('Settings › Sensencajo saves only the defaults that changed', async () => {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  mod.factory(() => runtime.React).apply({
    effect: (fn) => fn(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    inject: () => {},
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
    layout: layoutStub(),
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
  const defaults = { defaultThreadModel: { provider: '', model: '' }, defaultCoordinatorModel: { provider: 'p', model: 'm1' }, defaultPreset: '', threadCompactTokens: 120000, coordinatorHiddenTools: ['Artifact', 'workflow'] }
  let modelsDown = false
  let subagentModels = null
  const posted = []
  const saved = [globalThis.fetch, globalThis.document]
  globalThis.document = { activeElement: null }
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, defaults, subagentModels, projects: [project] })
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
    // The defaults live in DSH Settings › Sensencajo: no header button and no caption about them.
    assert.ok(!textOf(tree).includes('globalSettings') && !textOf(tree).includes('defaultsWhere'))
    const Section = registered['settings.section'].component
    runtime.render(Section, { t })
    await settle()
    tree = runtime.render(Section, { t })
    assert.ok(textOf(tree).includes('defaultsHint'))
    assert.deepEqual(pills(tree).map((n) => n.props['aria-label']),
      ['threadModel: inheritModel', 'effortOf: effortDefault', 'coordinatorModel: p / m1', 'effortOf: effortDefault', 'presetLabel: inheritPreset', 'coordinatorPresetLabel: inheritPreset', 'reviewerModel: inheritModel', 'effortOf: effortDefault'])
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

    // Reviewer model (0031 row 12): its own group after the defaults, saved as reviewerModel with its effort.
    assert.ok(textOf(tree).includes('reviewsTitle') && textOf(tree).includes('reviewerHint'))
    const reviewer = () => pills(tree).findIndex((n) => n.props['aria-label'].startsWith('reviewerModel: '))
    const notes = () => nodes(tree).filter((n) => n.props.role === 'note').map(textOf)
    assert.deepEqual(notes(), [])
    pills(tree)[reviewer()].props.onClick(pillClick)
    tree = runtime.render(Section, { t })
    menuItems(tree).find((n) => textOf(n).includes('p / flash')).props.onClick()
    tree = runtime.render(Section, { t })
    // DSH's switch is off: shown at once, and saving still works (0031 p0#4).
    assert.deepEqual(notes(), ['reviewerRefused'])
    pills(tree)[reviewer() + 1].props.onClick(pillClick)
    tree = runtime.render(Section, { t })
    menuItems(tree).find((n) => textOf(n).trim() === 'high').props.onClick()
    tree = runtime.render(Section, { t })
    posted.length = 0
    await save().props.onClick()
    assert.deepEqual(posted, [{ changes: { reviewerModel: { provider: 'p', model: 'flash', effort: 'high' } } }])
    tree = runtime.render(Section, { t })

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
    // The tools a coordinator does without (0048 row 4): one per line, sent as a list only when it changed.
    const hidden = () => nodes(tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === 'hiddenToolsLabel')
    assert.deepEqual([hidden().props.value, hidden().props.rows, hidden().props.spellCheck], ['Artifact\nworkflow', 6, false])
    // The names count, not the text.
    hidden().props.onChange({ target: { value: ' Artifact,\nworkflow\n\n' } })
    tree = runtime.render(Section, { t })
    assert.equal(save().props.disabled, true)
    hidden().props.onChange({ target: { value: 'Artifact\n b , c\n\n' } })
    tree = runtime.render(Section, { t })
    posted.length = 0
    await save().props.onClick()
    assert.deepEqual(posted, [{ changes: { coordinatorHiddenTools: ['Artifact', 'b', 'c'] } }])
    tree = runtime.render(Section, { t })
    // Roll over at (0027 row 2) and steps per turn (0026 row 9): in the Alerts group, prefilled with the default, sent the same way.
    const rollover = () => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'rolloverLabel')
    assert.equal(rollover().props.value, '150000')
    rollover().props.onChange({ target: { value: ' 200000 ' } })
    tree = runtime.render(Section, { t })
    posted.length = 0
    await save().props.onClick()
    assert.deepEqual(posted, [{ changes: { rolloverTokens: 200000 } }])
    tree = runtime.render(Section, { t })
    // Compact a thread at (0035 row 1): under Roll over at, prefilled with the default, sent as a number.
    const compactAt = () => nodes(tree).find((n) => n.type === 'input' && n.props['aria-label'] === 'compactLabel')
    assert.equal(compactAt().props.value, '120000', 'the stored value')
    compactAt().props.onChange({ target: { value: ' 0 ' } })
    tree = runtime.render(Section, { t })
    posted.length = 0
    await save().props.onClick()
    assert.deepEqual(posted, [{ changes: { threadCompactTokens: 0 } }])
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
    assert.equal(textOf(nodes(tree).find((n) => n.props.role === 'alert' && !textOf(n).startsWith('reviewer'))), 'saveFailed')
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

    // A DSH that does not say which models it allows gets no warning; a stored model it refuses shows one on load (0031 p0#4).
    defaults.reviewerModel = { provider: 'p', model: 'flash', effort: '' }
    for (const [allowed, shown] of [[undefined, []], [['p/m1'], ['reviewerRefused']]]) {
      runtime.unmount()
      subagentModels = allowed
      runtime.render(Section, { t })
      await settle()
      tree = runtime.render(Section, { t })
      assert.deepEqual(notes(), shown)
    }
  } finally {
    runtime.unmount()
    ;[globalThis.fetch, globalThis.document] = saved
  }
})

/** The panel's Page over a polled state: render, click by label, and what each POST sent. */
async function mountPage(state, { onPost, t = (key) => key, navigatorValue } = {}) {
  const runtime = hookRuntime()
  let mod
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))({ __ModuleLoader__: { load: (m) => { mod = m } } })
  const registered = {}
  const opened = []
  const layout = layoutStub()
  let dictionary
  mod.factory(() => runtime.React).apply({
    effect: (fn) => fn(),
    locale: { register: (_ns, d) => { dictionary = d; return () => {} }, bind: () => (key) => key },
    inject: () => {},
    slots: { inject: (_owner, fn) => fn(), register: (options, component) => { registered[options.name] = { options, component } } },
    layout,
    uiWorkspace: { openSession: (id) => opened.push(id) },
  })
  const posted = []
  const copied = []
  const saved = [globalThis.fetch, globalThis.document, Object.getOwnPropertyDescriptor(globalThis, 'navigator')]
  globalThis.document = { activeElement: null }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigatorValue ?? { clipboard: { writeText: async (text) => { copied.push(text) } } } })
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
    if (url === '/sensencajo/state') return reply(200, { refreshMs: 60000, defaults: {}, ...state })
    if (url === '/sensencajo/models' || url === '/sensencajo/presets') return reply(200, [])
    if (url.startsWith('/sensencajo/pulls?')) return state.pulls === undefined ? reply(503, { error: 'no forge' }) : reply(200, state.pulls)
    if (url.startsWith('/sensencajo/session?')) {
      const owner = state.sessions?.[new URL(url, 'http://x').searchParams.get('id')]
      return owner === undefined ? reply(404, { error: 'not a sensencajo session' }) : reply(200, owner)
    }
    const body = JSON.parse(init.body)
    posted.push([url, body])
    // onPost answers a refusal's text, extra reply fields, or nothing.
    const answer = await onPost?.(url, body)
    return typeof answer === 'string' ? reply(400, { error: answer }) : reply(200, { ok: true, text: 'thread archived; worktree kept at /w/x; it has uncommitted changes', ...answer })
  }
  const Page = registered.main.component
  // t: 'en' reads the module's own English dictionary.
  const props = { ...registered.main.options.inject(), t: t === 'en' ? (key) => dictionary.en[key] ?? key : t }
  const page = {
    Page, props, runtime, posted, copied, opened, layout, registered, dictionary, tree: undefined,
    render() { page.tree = runtime.render(Page, page.props); return page.tree },
    async refresh() { await settle(); page.render(); await settle(); return page.render() },
    find: (pred) => nodes(page.tree).find(pred),
    all: (pred) => nodes(page.tree).filter(pred),
    button: (label) => page.find((n) => n.type === 'button' && (n.props['aria-label'] === label || textOf(n).trim() === label)),
    async click(label) { await page.button(label).props.onClick(); return page.refresh() },
    unmount() {
      runtime.unmount()
      ;[globalThis.fetch, globalThis.document] = saved
      if (saved[2]) Object.defineProperty(globalThis, 'navigator', saved[2])
    },
  }
  runtime.render(Page, props)
  await settle()
  page.render()
  return page
}
const localDay = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const weekOf = (now, costs, shares = []) => costs.map((cost, i) => {
  const input = shares[i] == null ? 0 : 1000
  return { day: localDay(now - (6 - i) * 86400000), cost, cacheShare: shares[i] ?? null, hit: shares[i] == null ? 0 : shares[i] * 10, input }
})
const stateOf = (row) => textOf(nodes(row).find((n) => n.props.className === 'sensencajo-state')).trim()
const taskOf = (row) => textOf(nodes(row).find((n) => typeof n.props.className === 'string' && n.props.className.startsWith('sensencajo-task'))).trim()

test('dashboard: stat cards, then Threads with Needs you in order, then Projects needing you first, 4 a page (0028 P2)', async () => {
  const now = Date.now()
  const min = 60000
  const base = (id, name, extra = {}) => ({ id, name, dirs: [`/w/${id}`], preset: '', threads: [], days: weekOf(now, [0, 0, 0, 0, 0, 0, 0]), todayCost: 0, ...extra })
  const thread = (sessionId, task, extra = {}) => ({ sessionId, task, state: 'idle', live: true, branch: `b/${sessionId}`, worktree: `/w/${sessionId}`, createdAt: now - 99 * min, ...extra })
  const projects = [
    base('alpha', 'alpha', {
      days: weekOf(now, [2, 1, 0, 0, 0, 3, 4], [50, 60, null, null, null, 70, 80]), todayCost: 4, coordinatorToday: 1, budget: { daily: 5 },
      coordinator: { sessionId: 'hub-a', state: 'idle', context: 152000, contextHigh: true, lastTurnAt: now - 40 * min },
      threads: [
        thread('r1', 'review me', { reviewOwed: true, lastStatus: 'done', lastReportAt: now - 4 * min, usage: { total: 117000, cachedShare: 67, cost: 0.01 }, model: 'p/m1' }),
        thread('r2', 'failed check', { lastStatus: 'done', lastReportAt: now - 3 * min, check: { at: now - 2 * min, passed: false, exitCode: 1 } }),
        thread('r3', 'busy', { state: 'working', step: 14 }),
        thread('r4', 'quiet', { lastStatus: 'done', lastReportAt: now - 2 * 86400000, usage: { unpriced: ['q/secret-model'] } }),
        thread('r5', 'closed', { state: 'resolved', lastStatus: 'done', lastReportAt: now - 5 * min }),
      ],
      queued: [{ id: 'q1', task: 'later', startsAt: new Date(now + 60 * min).toISOString(), model: 'q/flash', factor: 0.5 }],
    }),
    base('bravo', 'bravo', {
      days: weekOf(now, [1, 1, 1, 1, 1, 1, 2], [null, null, null, null, null, null, 40]), todayCost: 2, budget: { daily: 3 },
      pausedAt: new Date(now - 30 * min).toISOString(), pauseReason: 'daily budget',
      threads: [
        thread('b1', 'which port', { lastStatus: 'question', lastReportAt: now - 9 * min }),
        // A question after a failed check asks the owner: the check is older than the report.
        thread('b2', 'which branch', { lastStatus: 'question', lastReportAt: now - 20 * min, check: { at: now - 30 * min, passed: false, exitCode: 1 } }),
        thread('b3', 'stuck', { lastStatus: 'blocked', lastReportAt: now - 1 * min }),
      ],
    }),
    base('charlie', 'charlie'), base('delta', 'delta'), base('echo', 'echo'),
    base('old', 'old', { archivedAt: '2026-12-01T00:00:00.000Z', threads: [thread('o1', 'gone', { state: 'archived', lastReportAt: now - 3 * 86400000 })] }),
  ]
  const texts = {
    projects: '{n} projects', needYou: '{n} need you', workingCount: '{n} working', weekLine: '{week} this week', budgetLine: 'dashed: {sum} budget',
    splitLine: 'Coordinators {c} · threads {t}', cacheRange: '7 days: {first}% to {today}%', pageRange: '{a}–{b} of {total}', archivedN: 'Archived {n}',
    filterOpen: 'Open {n}', filterHistory: 'History {n}', rolloverTask: 'Coordinator context {k}, past Roll over at {limit}', pausedFor: 'Paused: {reason} reached',
    doneAgo: 'Done {ago}', exitAgo: 'Exit {code} · {ago}', agoMin: '{n} min ago', stepN: 'Step {n}', idleAgo: 'Idle {ago}', startsAt: 'Starts {time} · {factor}×',
    projNeed: '{n} need you', projProgress: '{n} in progress', contextDue: '{k} rollover due', ofBudget: '{spent} of {budget}', openOf: 'Open {name}',
  }
  const page = await mountPage({ projects }, { t: (key) => texts[key] ?? key })
  try {
    const caption = textOf(page.find((n) => n.props.className === 'sensencajo-header')).replace(/\s+/g, ' ')
    assert.match(caption, /5 projects · 7 need you · 1 working/, 'archived projects stay out; paused and rollover-due count as needing you')
    // Rows 3-4: the header has Add project only; the cards, then Threads, then Projects.
    assert.deepEqual(page.all((n) => n.type === 'button' && nodes(page.find((m) => m.props.className === 'sensencajo-header')).includes(n)).map((n) => textOf(n).trim()), ['addProject'])
    const order = nodes(page.tree).filter((n) => n.props.className === 'sensencajo-cards' || ['threadList', 'projectsTitle'].includes(n.props['aria-label'])).map((n) => n.props['aria-label'] ?? 'cards')
    assert.deepEqual(order, ['cards', 'threadList', 'projectsTitle'])

    // Row 5: today's spend, the week and the budgets summed; spend by project; threads today; cache.
    const cards = page.find((n) => n.props.className === 'sensencajo-cards').children
    const cardText = (k) => textOf(cards[k]).replace(/\s+/g, ' ').trim()
    assert.ok(cardText(0).startsWith('spend7 $6.00 today $18.00 this week · dashed: $8.00 budget'), cardText(0))
    assert.equal(cardText(1), 'spendByProject alpha $4.00 bravo $2.00 Coordinators $1.00 · threads $5.00', 'longest first; threads are today less coordinators')
    // Done today: lastStatus done and reported today, resolved or not (r1, r2, r5; r4 was two days ago).
    const doneToday = [4, 3, 5].filter((m) => localDay(now - m * min) === localDay(now)).length
    assert.equal(cardText(2), `threadsToday ${doneToday} doneCount needYouLabel 7 workingLabel 1 queuedLabel 1`)
    // Cache: today's share over every project's input (800 + 400 of 2000), the line over the days with input.
    assert.ok(cardText(3).startsWith('cacheTitle 60% cached cacheCaption') && cardText(3).endsWith('7 days: 50% to 60%'), cardText(3))
    const columns = nodes(cards[0]).filter((n) => n.type === 'path')
    assert.equal(columns.length, 7)
    assert.deepEqual([columns[6].props['data-today'], columns[0].props['data-today']], ['', undefined], 'today is the lighter column')
    // Row 23: hovering a day highlights it and shows its date and value; leaving clears it; a day with no input shows nothing.
    const chart = (k) => nodes(page.find((n) => n.props.className === 'sensencajo-cards').children[k]).find((n) => n.type === 'svg')
    const hover = (k, i) => { nodes(chart(k)).filter((n) => n.props.className === 'sensencajo-hit')[i].props.onMouseEnter(); page.render() }
    const tipText = (k) => textOf(nodes(chart(k)).find((n) => n.props.className === 'sensencajo-tip')).trim()
    assert.equal(nodes(chart(0)).filter((n) => n.props.className === 'sensencajo-hit').length, 7)
    hover(0, 6)
    const dayName = (at, options) => new Intl.DateTimeFormat('en', options).format(new Date(at))
    const label = (at) => `${dayName(at, { weekday: 'short' })} ${new Date(at).getDate()} ${dayName(at, { month: 'short' })}`
    assert.equal(tipText(0), `${label(now)} · $6.00`)
    assert.deepEqual(nodes(chart(0)).filter((n) => n.type === 'path').map((n) => n.props['data-hover']), [undefined, undefined, undefined, undefined, undefined, undefined, ''])
    chart(0).props.onMouseLeave()
    page.render()
    assert.equal(tipText(0), '')
    hover(3, 0)
    assert.equal(tipText(3), `${label(now - 6 * 86400000)} · 50%`)
    hover(3, 2)
    assert.equal(tipText(3), '', 'no tooltip on a day without input')
    assert.ok(chart(0).props['aria-label'].endsWith(`${label(now)} $6.00`), 'the values are read out without hovering')
    assert.equal(nodes(cards[0]).filter((n) => n.props.className === 'sensencajo-budget').length, 1, 'a dashed budget line')

    // Row 6: Needs you in its zone, in order, oldest first within a state; row 7: In progress after it.
    const zone = page.find((n) => n.props.className === 'sensencajo-zone')
    const rowsIn = (box) => nodes(box).filter((n) => n.props.className === 'sensencajo-trow')
    assert.deepEqual(rowsIn(zone).map((r) => [stateOf(r), taskOf(r)]), [
      ['stateReviewOwed', 'review me'], ['stateCheckFailed', 'failed check'], ['stateAsks', 'which branch'], ['stateAsks', 'which port'], ['stateBlocked', 'stuck'],
      ['stateRolloverDue', 'Coordinator context 152k, past Roll over at 150k'], ['statePaused', 'Paused: daily budget reached'],
    ])
    assert.equal(textOf(nodes(zone).find((n) => n.props.className === 'sensencajo-count')), '7')
    const progress = page.find((n) => n.props.className === 'sensencajo-progress')
    assert.deepEqual(rowsIn(progress).map((r) => [stateOf(r), taskOf(r)]), [['stateWorking', 'busy'], ['stateIdle', 'quiet'], ['stateQueued', 'later']])
    // Row 10: each state's colour and signal; the dashboard names the project.
    const rowOf = (task) => page.all((n) => n.props.className === 'sensencajo-trow').find((r) => taskOf(r) === task)
    const cell = (task, cls) => textOf(nodes(rowOf(task)).find((n) => n.props.className === cls)).trim()
    assert.deepEqual(['review me', 'failed check', 'which port', 'busy', 'quiet'].map((task) => cell(task, 'sensencajo-signal')),
      ['Done 4 min ago', 'Exit 1 · 2 min ago', '9 min ago', 'Step 14', ''])
    assert.equal(cell('Coordinator context 152k, past Roll over at 150k', 'sensencajo-signal'), 'Idle 40 min ago')
    assert.match(cell('later', 'sensencajo-signal'), /^Starts \d\d:\d\d · 0\.5×$/)
    assert.deepEqual([cell('review me', 'sensencajo-col-project'), cell('review me', 'sensencajo-cost'), cell('quiet', 'sensencajo-cost')], ['alpha', '$0.01', '—'])
    // Row 13: the dash's tooltip names no model.
    assert.equal(nodes(rowOf('quiet')).find((n) => n.props.className === 'sensencajo-cost').props.title, 'unpriced')
    assert.deepEqual(['review me', 'failed check', 'busy', 'later'].map((task) => nodes(rowOf(task)).find((n) => n.props.className === 'sensencajo-state').props['data-tone']),
      ['red', 'amber', 'blue', 'grey'])
    assert.equal(nodes(rowOf('later')).find((n) => n.props.className === 'sensencajo-dot').props['data-ring'], '', 'a queued start has a ringed dot')
    // Row 11: one action per row, Review the only primary one.
    const actionOf = (task) => nodes(nodes(rowOf(task)).find((n) => n.props.className === 'sensencajo-action')).filter((n) => n.type === 'button')
      .map((n) => [textOf(n).trim(), n.props['data-variant']])
    assert.deepEqual(['review me', 'failed check', 'which port', 'busy', 'quiet', 'later'].map(actionOf),
      [[['review', 'primary']], [['seeFailure', 'outline']], [['openSession', 'outline']], [], [], [['cancel', 'ghost']]])
    assert.deepEqual(actionOf('Coordinator context 152k, past Roll over at 150k'), [['rollover', 'outline']])
    assert.deepEqual(actionOf('Paused: daily budget reached'), [['resume', 'outline']])
    // Row 13: no model, session id, branch, path or Message anywhere.
    const all = textOf(page.tree)
    for (const hidden of ['p/m1', 'r1', 'b/r1', '/w/r1', 'hub-a', 'message']) assert.ok(!all.includes(hidden), hidden)
    // Row 14: icons on the six actions and Open's chevron only, each before (or, for Open, after) a label.
    const iconed = page.all((n) => n.type === 'button' && n.children.some((c) => c?.type === 'svg' || typeof c?.type === 'function'))
    assert.deepEqual([...new Set(iconed.map((n) => textOf(n).trim()))].sort(), ['addProject', 'openSession', 'resume', 'rollover'])

    // Row 2: opening one row closes the other; See failure opens its row.
    const open = (task) => nodes(rowOf(task)).find((n) => n.type === 'button' && n.props.className === 'sensencajo-task')
    open('review me').props.onClick()
    page.render()
    assert.equal(open('review me').props['aria-expanded'], 'true')
    // Row 12: Review already opens the session, so the opened row does not offer Open session again.
    const detailOf = () => page.find((n) => n.props.className === 'sensencajo-detail')
    assert.equal(nodes(detailOf()).some((n) => textOf(n).trim() === 'openSession'), false)
    // A click anywhere on the row toggles it, but not one on its buttons or inside its opened part.
    // closest() as the DOM answers it for a click inside `selector`: a match only when the guard lists that selector.
    const inside = (selector) => ({ target: { closest: (s) => (s.split(',').map((x) => x.trim()).includes(selector) ? {} : null) } })
    rowOf('review me').props.onClick(inside('button'))
    rowOf('review me').props.onClick(inside('.sensencajo-detail'))
    page.render()
    assert.equal(open('review me').props['aria-expanded'], 'true')
    rowOf('review me').props.onClick({ target: { closest: () => null } })
    page.render()
    assert.equal(open('review me').props['aria-expanded'], 'false')
    assert.equal(rowOf('later').props.onClick, undefined, 'a queued start opens nothing')
    open('review me').props.onClick()
    page.render()
    nodes(rowOf('failed check')).find((n) => n.type === 'button' && textOf(n).trim() === 'seeFailure').props.onClick()
    page.render()
    assert.deepEqual([open('review me').props['aria-expanded'], open('failed check').props['aria-expanded']], ['false', 'true'])
    // History lists the closed threads.
    assert.deepEqual(page.all((n) => n.props.className === 'sensencajo-switch-item').map((n) => [textOf(n), n.props['aria-pressed']]), [['Open 10', 'true'], ['History 2', 'false']])
    page.all((n) => n.props.className === 'sensencajo-switch-item')[1].props.onClick()
    page.render()
    assert.deepEqual(page.all((n) => n.props.className === 'sensencajo-trow').map((r) => [stateOf(r), taskOf(r)]), [['stateResolved', 'closed'], ['stateArchived', 'gone']],
      'History covers archived projects too')

    // Row 8: needs you first, then by name; 4 a page; Archived switches the table.
    const tableNames = () => page.all((n) => n.props.className === 'sensencajo-prow').map((r) => textOf(nodes(r).find((n) => n.props.className === 'sensencajo-link')))
    assert.deepEqual(tableNames(), ['bravo', 'alpha', 'charlie', 'delta'])
    const prow = (name) => page.all((n) => n.props.className === 'sensencajo-prow').find((r) => textOf(r).includes(name))
    assert.ok(textOf(prow('bravo')).includes('Paused: daily budget reached'), 'a paused project shows why, in amber')
    assert.ok(textOf(prow('alpha')).includes('3 need you · 3 in progress') && textOf(prow('alpha')).includes('152k rollover due') && textOf(prow('alpha')).includes('$4.00 of $5.00'))
    assert.deepEqual(['bravo', 'alpha', 'charlie'].map((name) => textOf(nodes(prow(name)).find((n) => n.props.className === 'sensencajo-action')).trim()), ['resume', 'rollover', ''])
    assert.ok(nodes(prow('charlie')).find((n) => n.props.className === 'sensencajo-chevron'), 'no Open button: a chevron hint')
    assert.ok(page.find((n) => textOf(n) === '1–4 of 5'))
    assert.equal(page.button('previous').props.disabled, true)
    await page.click('next')
    assert.deepEqual(tableNames(), ['echo'])
    await page.click('Archived 1')
    assert.deepEqual(tableNames(), ['old'])
    await page.click('activeProjects')

    // Row 1: a click on the row (not on its buttons) or its name goes to the project page, the back link returns;
    // a project gone from the poll shows the dashboard.
    prow('bravo').props.onClick({ target: { closest: (s) => (s.split(',').map((x) => x.trim()).includes('button') ? {} : null) } })
    page.render()
    assert.equal(textOf(page.find((n) => n.type === 'h1')), 'title', 'Resume is a button: no navigation')
    prow('charlie').props.onClick({ target: { closest: () => null } })
    await page.refresh()
    assert.equal(textOf(page.find((n) => n.type === 'h1')), 'charlie')
    await page.click('title')
    assert.equal(textOf(page.find((n) => n.type === 'h1')), 'title')
    await page.click('Open charlie')
    projects.splice(projects.findIndex((p) => p.id === 'charlie'), 1)
    page.props = { ...page.props }
    page.runtime.unmount()
    page.runtime.render(page.Page, page.props)
    await page.refresh()
    assert.equal(textOf(page.find((n) => n.type === 'h1')), 'title')
  } finally {
    page.unmount()
  }
})

test('project page: no project rows or column; an opened row\'s report, criteria and copies; Resolve, Archive and its dialog; Cancel; History (0028 P2)', async () => {
  const now = Date.now()
  const thread = (sessionId, task, state, extra = {}) => ({ sessionId, task, state, live: true, branch: `sensencajo/${sessionId}`, worktree: `/w/${sessionId}`, dir: '/w/dot', createdAt: now, ...extra })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/dot'], preset: '', checks: {}, threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' },
    coordinator: { sessionId: 'c1', state: 'idle', live: true, context: 160000, contextHigh: true },
    threads: [
      thread('s1', 'busy', 'working', { step: 3 }),
      thread('s2', 'quiet', 'idle', {
        turn: 4, lastStatus: 'done', lastReportAt: now - 60000, usage: { total: 117000, cachedShare: 67, cost: 0.01 }, tokens: { used: 40000, window: 128000 },
        lastReport: '<thread-report session="s2" turn="4">\nTask: quiet\n- **Status:** done\nDid the thing in /w/s2/src on sensencajo/s2.\nTask: a line of its own\nVerified: A1\n\n \n\nMore.\n\nNot named under Verified: A2\n\nNo result under Verified: A2\n\nReview: none owed, nothing changed since the review of abcdef0.\nUsage since the last report: 1 uncached, 2 cached, 3 out\n</thread-report>',
        criteria: [{ id: 'A1', text: 'it works', named: true }, { id: 'A2', text: 'it is fast', named: false }, { id: 'A3', text: 'is covered', named: false, by: 'ci' }, { id: 'A4', text: 'reads well', named: false, by: 'owner' }],
      }),
      thread('s3', 'done', 'resolved', { lastReportAt: now - 120000 }),
      thread('s4', 'dirty', 'archived', { worktreeKept: true, lastReportAt: now - 180000 }),
    ],
    queued: [{ id: 'queued-0a1b2c3d', task: 'sweep\n  deps', startsAt: new Date(now + 3600000).toISOString(), model: 'q/flash', factor: 0.5 }, { id: 'queued-9f9f9f9f', task: 'new' }],
  }
  let refuse = false
  let dropPanel = false
  let cancelMidway = false
  const texts = {
    resolveOf: 'Resolve {task}', archiveOf: 'Archive {task}', resolveFailed: 'Not resolved: {reason}', archiveConfirm: 'Archive {task}? branch {branch} kept',
    cancelQueuedOf: 'Cancel queued {task}', openSessionOf: 'Open the session of {task}', copyBranchOf: 'Copy the branch of {task}', copyPathOf: 'Copy the path of {task}',
    copyIdOf: 'Copy the ID of {task}', turnN: 'Turn {n}', tokensLine: '{total} tokens · {share}% cached', contextK: 'context {k}', noCheck: 'no check command set',
    filterOpen: 'Open {n}', filterHistory: 'History {n}',
  }
  const page = await mountPage({ projects: [project] }, {
    t: (key) => texts[key] ?? key,
    onPost: (url, body) => {
      if (refuse) return refuse
      // As DSH does when the archived session is the one it last showed: back to the conversation, the page unmounted.
      if (dropPanel) { page.layout.set(null); page.runtime.unmount() }
      if (cancelMidway) nodes(nodes(page.tree).find((n) => n.props.role === 'dialog')).find((n) => n.type === 'button' && textOf(n) === 'cancel').props.onClick()
      if (url === '/sensencajo/thread/archive') project.threads.find((x) => x.sessionId === body.sessionId).state = 'archived'
      if (url === '/sensencajo/queued/cancel') project.queued = project.queued.filter((q) => q.id !== body.id)
    },
  })
  try {
    // Row 29: outside an archive the panel leaves DSH's choice alone.
    page.layout.set(null)
    await new Promise((resolve) => setTimeout(resolve))
    assert.deepEqual(page.layout.selected, [])
    page.layout.set('sensencajo')
    // The project's name opens its page (its table action is Roll over while due).
    page.find((n) => n.props.className === 'sensencajo-link' && textOf(n) === 'Dot').props.onClick()
    await page.refresh()
    assert.equal(textOf(page.find((n) => n.type === 'h1')), 'Dot')
    const rows = () => page.all((n) => n.props.className === 'sensencajo-trow')
    assert.deepEqual(rows().map(stateOf), ['stateWorking', 'stateIdle', 'stateQueued', 'stateQueued'], 'no rollover-due row on the project page (row 15)')
    assert.equal(page.find((n) => n.props.className === 'sensencajo-col-project'), undefined, 'no project column')
    assert.equal(page.find((n) => n.props.className === 'sensencajo-zone'), undefined, 'nothing needs the owner: no zone')
    // The coordinator line: Open session, and Roll over while due.
    await page.click('Open the session of coordinator')
    assert.deepEqual(page.opened, ['c1'])
    assert.ok(page.button('rolloverOf'))

    // Open a row: its report without tag, Task or Status lines, criteria named or not, the figures, then the copies.
    const toggle = (task) => page.find((n) => n.type === 'button' && n.props.className === 'sensencajo-task' && textOf(n) === task)
    toggle('quiet').props.onClick()
    page.render()
    const detail = () => page.find((n) => n.props.className === 'sensencajo-detail')
    assert.equal(textOf(nodes(detail()).find((n) => n.type === 'pre')), 'Did the thing in its worktree/src on its branch.\nTask: a line of its own\nVerified: A1\n\nMore.',
      'any Status form the host reads goes; only the header Task line; not the lines sensencajo appends; one blank line at most; no worktree path or branch (0028 row 13)')
    assert.deepEqual(nodes(detail()).filter((n) => n.type === 'li').map((n) => [n.props['data-named'], textOf(n).trim()]),
      [['true', 'named A1 · it works'], ['false', '– notNamed A2 · it is fast'],
        // 0043 row 8.
        ['false', '–  A3 · is covered · settledByCi'], ['false', '–  A4 · reads well · settledByOwner']])
    assert.equal(textOf(nodes(detail()).find((n) => n.props.className === 'sensencajo-caption')), 'Turn 4 · 117k tokens · 67% cached · context 40k · no check command set')
    for (const label of ['Copy the branch of quiet', 'Copy the path of quiet', 'Copy the ID of quiet']) await page.click(label)
    assert.deepEqual(page.copied, ['sensencajo/s2', '/w/s2', 's2'])
    assert.equal(textOf(page.button('Copy the ID of quiet')).trim(), 'copied')
    await page.click('Open the session of quiet')
    assert.deepEqual(page.opened, ['c1', 's2'])
    // A folder with a check command set drops the caption's note.
    project.checks = { '/w/dot': 'npm test' }
    await page.click('Resolve quiet')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/thread/resolve', { sessionId: 's2' }])
    assert.ok(!textOf(detail()).includes('no check command set'))
    refuse = 'thread s2 is working; resolve it once its turn ends'
    await page.click('Resolve quiet')
    // Row 13: the host's refusal names no session id.
    assert.equal(textOf(page.find((n) => n.props.role === 'alert')), 'Not resolved: this thread is working; resolve it once its turn ends')
    refuse = false

    // Opening busy closes quiet; a working thread offers Archive, not Resolve.
    toggle('busy').props.onClick()
    page.render()
    assert.deepEqual([toggle('quiet').props['aria-expanded'], toggle('busy').props['aria-expanded']], ['false', 'true'])
    assert.deepEqual(nodes(detail()).filter((n) => /^(Resolve|Archive) /.test(n.props['aria-label'] ?? '')).map((n) => n.props['aria-label']), ['Archive busy'])
    // Archive a working thread: the confirm text, Stop and archive, then the host's report with a single button.
    await page.click('Archive busy')
    const dialog = () => page.find((n) => n.props.role === 'dialog')
    assert.ok(textOf(dialog()).includes('Archive busy? branch sensencajo/s1 kept'))
    assert.equal(dialog().props['data-wide'], undefined, '0039 row 1: the archive dialog keeps its width')
    const buttons = () => nodes(dialog()).filter((n) => n.type === 'button' && n.props.className !== 'sensencajo-modal-close').map(textOf)
    assert.deepEqual(buttons(), ['cancel', 'stopAndArchive', 'archive'])
    await nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'stopAndArchive').props.onClick()
    await page.refresh()
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/thread/archive', { sessionId: 's1', stop: true }])
    assert.ok(!rows().some((r) => taskOf(r) === 'busy'), 'the reload moves the archived thread to History')
    assert.equal(textOf(nodes(dialog()).find((n) => n.props.role === 'status')), 'thread archived; worktree kept at /w/x; it has uncommitted changes', 'the report outlives the row')
    assert.deepEqual(buttons(), ['done'])
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'done').props.onClick()
    page.render()
    assert.equal(dialog(), undefined)

    // A queued start's Cancel posts its id; a refusal shows beside it; the reload drops it.
    refuse = 'unknown queued start queued-0a1b2c3d'
    await page.click('Cancel queued sweep deps')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/queued/cancel', { id: 'queued-0a1b2c3d' }])
    const queuedAlert = page.find((n) => n.props.role === 'alert')
    assert.deepEqual([textOf(queuedAlert), queuedAlert.props.title], ['cancelFailedShort', 'unknown queued start queued-0a1b2c3d'])
    refuse = false
    await page.click('Cancel queued sweep deps')
    assert.equal(page.button('Cancel queued sweep deps'), undefined)

    // History: closed threads newest first; an archived one offers no Resolve or Archive, a resolved one Archive on its row (0030 row 7).
    page.all((n) => n.props.className === 'sensencajo-switch-item')[1].props.onClick()
    page.render()
    assert.deepEqual(rows().map((r) => [stateOf(r), taskOf(r)]), [['stateArchived', 'busy'], ['stateResolved', 'done'], ['stateArchived', 'dirty']])
    toggle('dirty').props.onClick()
    page.render()
    assert.equal(nodes(detail()).some((n) => /^(Resolve|Archive) /.test(n.props['aria-label'] ?? '')), false)
    toggle('done').props.onClick()
    page.render()
    assert.deepEqual(nodes(detail()).filter((n) => /^(Resolve|Archive) /.test(n.props['aria-label'] ?? '')).map((n) => n.props['aria-label']), ['Archive done'])
    // And the row's own action (0030 row 7).
    assert.deepEqual(nodes(nodes(rows().find((r) => taskOf(r) === 'done')).find((n) => n.props.className === 'sensencajo-action')).filter((n) => n.type === 'button').map((n) => n.props['aria-label']), ['Archive done'])
    toggle('done').props.onClick()
    page.render()
    assert.equal(detail(), undefined, 'a second click closes the open row')

    // Row 29: DSH unmounting the page mid-archive loses neither the project page nor the dialog and its report,
    // and the panel selects itself again.
    toggle('done').props.onClick()
    page.render()
    await page.click('Archive done')
    dropPanel = true
    await nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'archive').props.onClick()
    dropPanel = false
    await new Promise((resolve) => setTimeout(resolve))
    assert.deepEqual(page.layout.selected, ['sensencajo'])
    page.runtime.render(page.Page, page.props)
    await page.refresh()
    assert.equal(textOf(page.find((n) => n.type === 'h1')), 'Dot')
    assert.equal(textOf(nodes(dialog()).find((n) => n.props.role === 'status')), 'thread archived; worktree kept at /w/x; it has uncommitted changes')
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'done').props.onClick()
    page.render()
    // DSH's update can land after the reply: within 3 s the panel still comes back; past them it stays where DSH put it.
    page.layout.selected.length = 0
    page.layout.set(null)
    await new Promise((resolve) => setTimeout(resolve))
    assert.deepEqual(page.layout.selected, ['sensencajo'])
    const realNow = Date.now
    Date.now = () => realNow() + 3001
    try {
      page.layout.set(null)
      await new Promise((resolve) => setTimeout(resolve))
    } finally {
      Date.now = realNow
    }
    assert.deepEqual(page.layout.selected, ['sensencajo'], 'the hold ran out')
    // Within the 3 s, opening a session from the panel ends the hold: DSH showing it is not undone.
    page.layout.set('sensencajo')
    await page.click('Open the session of coordinator')
    page.layout.set(null)
    await new Promise((resolve) => setTimeout(resolve))
    assert.deepEqual(page.layout.selected, ['sensencajo'], 'no pull back after Open session')
    page.layout.set('sensencajo')

    // A dialog closed while its archive runs stays closed when the reply lands.
    page.all((n) => n.props.className === 'sensencajo-switch-item')[0].props.onClick()
    page.render()
    toggle('quiet').props.onClick()
    page.render()
    await page.click('Archive quiet')
    cancelMidway = true
    await nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'archive').props.onClick()
    cancelMidway = false
    await page.refresh()
    assert.equal(dialog(), undefined)
  } finally {
    page.unmount()
  }
})

test('an opened row words which criteria are shown and who settles the others (0043 rows 8, 11)', async () => {
  const criteria = [{ id: 'A1', text: 'works', named: true }, { id: 'A2', text: 'is fast', named: false }, { id: 'A3', text: 'is covered', named: false, by: 'ci' }, { id: 'A4', text: 'reads well', named: false, by: 'owner' }]
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/dot'], preset: '', checks: {}, threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' },
    threads: [{ sessionId: 's1', task: 'build', state: 'idle', live: true, branch: 'b/s1', worktree: '/w/s1', dir: '/w/dot', createdAt: Date.now(), criteria }],
    queued: [],
  }
  const page = await mountPage({ projects: [project] }, { t: 'en' })
  try {
    page.find((n) => n.props.className === 'sensencajo-link' && textOf(n) === 'Dot').props.onClick()
    await page.refresh()
    page.find((n) => n.type === 'button' && n.props.className === 'sensencajo-task').props.onClick()
    page.render()
    const detail = page.find((n) => n.props.className === 'sensencajo-detail')
    assert.deepEqual(nodes(detail).filter((n) => n.type === 'li').map((n) => textOf(n).replace(/\s+/g, ' ').trim()),
      ['shown A1 · works', '– not shown A2 · is fast', '– A3 · is covered · settled by CI', '– A4 · reads well · settled by the owner'])
  } finally {
    page.unmount()
  }
})

test("a thread's own branch, path and id in its task and criteria are worded, as in its report (0028 row 55)", async () => {
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/dot'], preset: '', checks: {}, threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' },
    threads: [{
      sessionId: 's-own', task: 'push sensencajo/s-own', state: 'idle', live: true, branch: 'sensencajo/s-own', worktree: '/w/s-own', dir: '/w/dot', createdAt: Date.now(),
      criteria: [{ id: 'A1', text: 'built in /w/s-own by thread s-own', named: false }],
    }, {
      // 0045 row 3: a titled row reads its title, with the whole task as its tooltip.
      sessionId: 's-two', task: 'Push s-two', fullTask: 'push sensencajo/s-two, then stop', state: 'idle', live: true, branch: 'sensencajo/s-two', worktree: '/w/s-two', dir: '/w/dot', createdAt: Date.now() + 1000,
    }],
    queued: [{ id: 'queued-1', task: 'Sweep', fullTask: 'sweep the deps' }],
  }
  const page = await mountPage({ projects: [project] }, {})
  try {
    page.find((n) => n.props.className === 'sensencajo-link' && textOf(n) === 'Dot').props.onClick()
    await page.refresh()
    const task = page.find((n) => n.type === 'button' && n.props.className === 'sensencajo-task')
    assert.deepEqual([textOf(task), task.props.title], ['push its branch', 'push its branch'])
    assert.deepEqual(page.all((n) => n.props.className === 'sensencajo-task').map((n) => [textOf(n), n.props.title]).slice(1),
      [['Push this thread', 'push its branch, then stop'], ['Sweep', 'sweep the deps']])
    task.props.onClick()
    page.render()
    const detail = page.find((n) => n.props.className === 'sensencajo-detail')
    assert.deepEqual(nodes(detail).filter((n) => n.type === 'li').map((n) => textOf(n).trim()), ['– notNamed A1 · built in its worktree by this thread'])
  } finally {
    page.unmount()
  }
})

test('project page: Pause and Resume, New thread, Settings with Archive and Delete, Start coordinator and Roll over; Unarchive alone; Add project on the dashboard (0028 P2)', async () => {
  const base = { preset: '', memory: 'MEMORY.md', threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' } }
  const projects = [
    { ...base, id: 'dot', name: 'Dot', dirs: ['/w/a/app', '/w/b/app'], threads: [{ sessionId: 's1', task: 'busy', state: 'working', live: true, branch: 'b1' }] },
    { ...base, id: 'old', name: 'Old', dirs: ['/w/old'], archivedAt: '2026-12-01T00:00:00.000Z', threads: [] },
  ]
  let refuse = false
  let gate
  let warning
  let dropPanel = false
  const texts = {
    settingsOf: 'Settings for {name}', unarchiveOf: 'Unarchive {name}', openOf: 'Open {name}', archivedN: 'Archived {n}', pauseOf: 'Pause {name}', resumeOf: 'Resume {name}',
    resumeFailed: 'Not resumed: {reason}', startCoordinatorOf: 'Start a coordinator for {name}', startFailed: 'Not started: {reason}', saveFailed: 'Not saved: {reason}',
    archiveProjectConfirm: 'Archive {name}? {sessions}', deleteProjectConfirm: 'Delete {name}? all kept', sessions: '{n} sessions', sessionsOne: '{n} session',
    rolloverOf: 'Roll over {name}', openSessionOf: 'Open the session of {task}', projectCaption: '{folder} · {preset} preset · {n} threads so far',
  }
  const page = await mountPage({ projects }, {
    t: (key) => texts[key] ?? key,
    onPost: async (url, body) => {
      await gate
      // As DSH does when the archived coordinator is the session it last showed: the page unmounted mid-request.
      if (dropPanel) { page.layout.set(null); page.runtime.unmount() }
      if (refuse) return refuse
      const project = projects.find((p) => p.id === body.projectId)
      if (url === '/sensencajo/project/pause') {
        if (body.paused) Object.assign(project, { pausedAt: '2026-12-18T22:40:00.000Z', pauseReason: 'owner' })
        else { delete project.pausedAt; delete project.pauseReason }
      }
      if (url === '/sensencajo/thread' && warning) return { warning }
    },
  })
  const dialog = () => page.find((n) => n.props.role === 'dialog')
  const primary = () => nodes(dialog()).find((n) => n.props['data-variant'] === 'primary')
  const header = () => page.find((n) => n.props.className === 'sensencajo-header')
  const headerButtons = () => nodes(header()).filter((n) => n.type === 'button' && n.props.className === 'sensencajo-button').map((n) => textOf(n).trim())
  try {
    // An archived project's page offers Unarchive alone (row 15).
    await page.click('Archived 1')
    await page.click('Open Old')
    assert.deepEqual(headerButtons(), ['unarchive'])
    await page.click('Unarchive Old')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/project/archive', { projectId: 'old', archived: false }])
    await page.click('title')

    // Add project: name and dirs, Add disabled until both; Browse… opens DSH's folder picker when the host has one (0014).
    await page.click('addProject')
    assert.equal(dialog().props['data-wide'], undefined, '0039 row 1: only project Settings is wide')
    assert.equal(primary().props.disabled, true)
    nodes(dialog()).find((n) => n.props['aria-label'] === 'nameLabel').props.onChange({ target: { value: 'New' } })
    page.render()
    nodes(dialog()).find((n) => n.props['aria-label'] === 'dirPlaceholder').props.onChange({ target: { value: '/w/new' } })
    page.render()
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'addDir').props.onClick()
    page.render()
    const browse = () => nodes(dialog()).find((n) => n.type === 'button' && textOf(n).includes('browse'))
    assert.equal(browse(), undefined, 'no renderFactorySlot, no Browse…')
    const factory = []
    page.props = { ...page.props, renderFactorySlot: (name, owner, options) => { factory.push([name, owner, options]); return null } }
    page.render()
    browse().props.onClick()
    page.render()
    assert.deepEqual([factory.at(-1)[0], factory.at(-1)[1].open], ['directory.browser', true])
    const picker = () => factory.at(-1)[1]
    const pick = (act) => { browse().props.onClick(); page.render(); assert.equal(picker().open, true); act(picker()); page.render() }
    pick((p) => p.onPicked('/w/picked'))
    assert.equal(picker().open, false, 'a pick closes the picker')
    pick((p) => p.onPicked('/w/new'))
    assert.equal(nodes(dialog()).filter((n) => n.props['aria-label']?.startsWith?.('removeDir')).length, 2, 'a listed folder is not added twice')
    pick((p) => p.onCancel())
    assert.equal(picker().open, false)
    pick((p) => p.onError('denied'))
    assert.ok(nodes(dialog()).some((n) => n.props.role === 'alert' && textOf(n) === 'pickFailed'), 'a failed picker says why')
    // Escape pressed in DSH's picker, portalled out of this dialog, is the picker's: this dialog stays open.
    const outside = { key: 'Escape', target: {}, currentTarget: { contains: () => false }, preventDefault() {}, stopPropagation() {} }
    page.find((n) => n.props.className === 'sensencajo-modal-root').props.onKeyDown(outside)
    page.render()
    assert.ok(dialog(), 'the dialog stays open')
    // A host without a picker: the fallback renders, and Browse… goes away.
    page.props = { ...page.props, renderFactorySlot: (_name, _owner, options) => options.fallback }
    page.render()
    page.render()
    assert.equal(browse(), undefined, 'no picker, no Browse…')
    await primary().props.onClick()
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/projects', { name: 'New', dirs: ['/w/new', '/w/picked'] }])
    page.props = { ...page.props, renderFactorySlot: undefined }
    await page.refresh()

    // The project page: Pause, Settings and New thread, each with its icon; the caption names its folders.
    await page.click('Open Dot')
    assert.deepEqual(headerButtons(), ['pause', 'settings', 'newThread'])
    assert.ok(nodes(header()).filter((n) => n.type === 'button').every((n) => n.children.some((c) => c?.type === 'svg' || typeof c?.type === 'function')), 'each header action carries its icon')
    assert.equal(textOf(page.find((n) => n.props.className === 'sensencajo-caption' && textOf(n).includes('preset'))), 'a/app, b/app · metaDefault preset · 1 threads so far')
    // Pause posts at once; while paused Resume takes its place and New thread is hidden (0026 row 7).
    await page.click('Pause Dot')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/project/pause', { projectId: 'dot', paused: true }])
    assert.deepEqual(headerButtons(), ['resume', 'settings'])
    refuse = 'project dot is not paused'
    await page.click('Resume Dot')
    assert.equal(textOf(page.find((n) => n.props.role === 'alert')), 'Not resumed: project dot is not paused')
    refuse = false
    await page.click('Resume Dot')
    assert.deepEqual(headerButtons(), ['pause', 'settings', 'newThread'])

    // New thread: a dir dropdown for a two-dir project, Start disabled until a task is typed.
    await page.click('newThread')
    assert.equal(primary().props.disabled, true)
    assert.deepEqual([pills(dialog())[0].props['aria-label'], pills(dialog())[0].props.title], ['dirLabel: a/app', '/w/a/app'])
    pills(dialog())[0].props.onClick(pillClick)
    page.render()
    menuItems(page.tree).find((n) => textOf(n).includes('b/app')).props.onClick()
    page.render()
    nodes(dialog()).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'do it' } })
    page.render()
    await primary().props.onClick()
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/thread', { projectId: 'dot', dir: '/w/b/app', task: 'do it' }])
    await page.refresh()
    assert.equal(dialog(), undefined, 'a started thread closes the dialog')
    // Started past a budget (0019 row 6): the dialog stays open on the warning, with Start spent.
    warning = 'over budget: $3.00 of $2.00 today'
    await page.click('newThread')
    nodes(dialog()).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'more' } })
    page.render()
    await primary().props.onClick()
    page.render()
    assert.equal(textOf(nodes(dialog()).find((n) => n.props.role === 'alert')), 'savedWithWarning')
    assert.equal(primary().props.disabled, true, 'Start is spent')
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'cancel').props.onClick()
    page.render()
    warning = undefined

    // Settings › Archive project: the confirmation, a refusal, then Stop and archive.
    await page.click('Settings for Dot')
    const footer = () => nodes(nodes(dialog()).find((n) => n.props.className === 'sensencajo-modal-footer')).filter((n) => n.type === 'button').map(textOf)
    assert.deepEqual(footer(), ['archiveProject', 'deleteProject', 'cancel', 'save'])
    // Without DSH's forge the pull requests box cannot be ticked, and says why (0005 row 4).
    const pullsBox = page.find((n) => n.type === 'input' && n.props['aria-label'] === 'pullRequests')
    assert.deepEqual([pullsBox.props.checked, pullsBox.props.disabled], [false, true])
    assert.ok(textOf(dialog()).includes('pullsNeedForge'))
    await page.click('archiveProject')
    assert.ok(textOf(dialog()).includes('Archive Dot? 1 session'))
    refuse = 'project dot not archived: thread s1 is still working (turn); add stop to stop it and archive'
    // DSH unmounting the page mid-request keeps the dialog and its refusal (0028 p0#11).
    dropPanel = true
    await page.click('archive')
    dropPanel = false
    await new Promise((resolve) => setTimeout(resolve))
    assert.deepEqual(page.layout.selected, ['sensencajo'], 'the panel selects itself again')
    page.runtime.render(page.Page, page.props)
    await page.refresh()
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/project/archive', { projectId: 'dot', archived: true, stop: false }])
    assert.equal(textOf(page.find((n) => n.props.role === 'alert')), `Not saved: ${refuse}`)
    refuse = false
    await page.click('stopAndArchive')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/project/archive', { projectId: 'dot', archived: true, stop: true }])
    assert.equal(dialog(), undefined)
    // Settings › Delete project.
    await page.click('Settings for Dot')
    await page.click('deleteProject')
    assert.ok(textOf(dialog()).includes('Delete Dot? all kept'))
    await page.click('delete')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/project/delete', { projectId: 'dot' }])
    assert.equal(dialog(), undefined)

    // Start coordinator: Starting… while the post runs, a refusal beside it, then the coordinator line.
    let open
    gate = new Promise((resolve) => { open = resolve })
    refuse = 'no model'
    const pending = page.button('Start a coordinator for Dot').props.onClick()
    await settle()
    page.render()
    assert.deepEqual([textOf(page.button('Start a coordinator for Dot')), page.button('Start a coordinator for Dot').props.disabled], ['starting', true])
    open()
    gate = undefined
    await pending
    await page.refresh()
    assert.equal(textOf(page.find((n) => n.props.role === 'alert')), 'Not started: no model')
    refuse = false
    projects[0].coordinator = { sessionId: 'c1', state: 'idle', live: true, context: 152000, contextHigh: true }
    await page.click('Start a coordinator for Dot')
    assert.equal(page.button('Start a coordinator for Dot'), undefined)
    await page.click('Open the session of coordinator')
    assert.deepEqual(page.opened, ['c1'])
    // Roll over while due posts at once; while it runs the line says so and offers no second one (0027 row 17).
    await page.click('Roll over Dot')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/project/rollover', { projectId: 'dot' }])
    projects[0].rollover = { from: 'c1', startedAt: '2026-12-18T10:00:00.000Z', by: 'owner' }
    await page.refresh()
    assert.equal(page.button('Roll over Dot'), undefined)
    assert.ok(page.find((n) => textOf(n) === 'rollingOver'))
    // With a coordinator, Settings shows its preset as text.
    await page.click('Settings for Dot')
    const presetRow = nodes(dialog()).find((n) => n.props.className === 'sensencajo-srow' && textOf(n).includes('coordinatorPresetLabel'))
    assert.ok(textOf(presetRow).includes('coordinatorPresetLocked'))
  } finally {
    page.unmount()
  }
})

test('project page cards: Coordinator, Spend, then Threads, then Quality and Setup (0028 P3)', async () => {
  const now = Date.now()
  const min = 60000
  const done = (i, check) => ({
    sessionId: `d${i}`, task: `job ${i}`, state: 'resolved', live: false, branch: `b/d${i}`, worktree: `/w/d${i}`, createdAt: now - 500 * min,
    lastStatus: 'done', lastReportAt: now - (100 - i) * min, turn: i, ...(check === undefined ? {} : { check: { at: now - (99 - i) * min, passed: check, exitCode: check ? 0 : 1 } }),
  })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/app', '/w/lib'], checks: { '/w/app': 'npm test' }, preset: 'implement', budget: { daily: 5, weekly: 20 }, pauseAtBudget: true,
    maxOpenThreads: 8, threadModel: { provider: 'p', model: 'm1', effort: 'high' }, coordinatorModel: { provider: '', model: '', effort: '' },
    // Each day's coordinator part: none, all, a quarter, …, and today $1.25 of $4.50.
    days: weekOf(now, [1, 1, 1, 1, 1, 1, 4.5]).map((d, i) => ({ ...d, coordinator: [0, 1, 0.25, 0, 0, 0, 1.25][i] })), todayCost: 4.5, coordinatorToday: 1.25, contextHistory: [40000, 90000, 152000],
    stats: { rollovers: 1, firstTryPasses: 3, doneReports: 5, criteriaNamed: 7, criteriaTotal: 9, reviews: 2, broken: 1, unproven: 3 },
    coordinator: { sessionId: 'c1', state: 'idle', live: true, context: 152000, contextHigh: true, lastTurnAt: now - 12 * min, usage: { cost: 2 } },
    usage: { cost: 10 },
    // Ten done reports: the card shows the newest 8, oldest first; d9 passed, d8 failed, d7 had no check.
    threads: [...Array.from({ length: 10 }, (_, i) => done(i, i === 7 ? undefined : i !== 8)),
      // Working, though it owes its review: counted under Reviews owed all the same.
      { sessionId: 'r1', task: 'review me', state: 'working', live: true, branch: 'b/r1', worktree: '/w/r1', createdAt: now - 50 * min, reviewOwed: true }],
  }
  const page = await mountPage({ projects: [project] }, { t: 'en' })
  try {
    await page.click('Open Dot')
    const text = (node) => textOf(node).replace(/\s+/g, ' ').trim()
    const pairs = () => page.all((n) => n.props.className === 'sensencajo-pair')
    const card = (title) => page.all((n) => n.type === 'section').find((n) => textOf(nodes(n).find((c) => c.props.className === 'sensencajo-card-title')) === title)
    // Row 15: Coordinator and Spend side by side, the Threads card, then Quality and Setup side by side.
    const titles = (box) => nodes(box).filter((n) => n.props.className === 'sensencajo-card-title').map(textOf)
    assert.deepEqual(pairs().map(titles), [['Coordinator', 'Spend'], ['Quality', 'Setup']])
    assert.deepEqual(titles(page.tree), ['Coordinator', 'Spend', 'Threads', 'Quality', 'Setup'])

    // Row 16, Coordinator: state, Open session, Roll over while due; the figure against Roll over at; the last turns; the caption.
    const coordinator = card('Coordinator')
    assert.ok(text(coordinator).startsWith('Coordinator Idle 12 min ago'), text(coordinator))
    assert.ok(nodes(coordinator).some((n) => n.props['aria-label'] === 'Roll over the coordinator of Dot'))
    const value = (box) => nodes(box).find((n) => n.props.className === 'sensencajo-figure-value')
    assert.deepEqual([textOf(value(coordinator)), value(coordinator).props['data-level']], ['152k', 'soft'])
    assert.ok(text(coordinator).includes('152k of 150k context'), 'the threshold named once beside the figure')
    const svg = nodes(coordinator).find((n) => n.props.className === 'sensencajo-chart')
    assert.equal(nodes(svg).filter((n) => n.props.className === 'sensencajo-hit').length, 3, 'a point per turn')
    assert.equal(textOf(nodes(svg).find((n) => n.props.className === 'sensencajo-line-label')), 'Roll over at 150k')
    assert.ok(nodes(svg).find((n) => n.props.className === 'sensencajo-budget'), 'a dashed line at Roll over at')
    assert.equal(nodes(svg).filter((n) => n.type === 'text' && n.props.className === undefined).length, 0, 'no day axis')
    nodes(svg).filter((n) => n.props.className === 'sensencajo-hit')[2].props.onMouseEnter()
    page.render()
    assert.equal(textOf(nodes(nodes(card('Coordinator')).find((n) => n.props.className === 'sensencajo-chart')).find((n) => n.props.className === 'sensencajo-tip')).trim(), 'Turn 3 · 152k')
    assert.ok(text(card('Coordinator')).endsWith('Last 3 turns · rolled over 1 time · $1.25 today'), text(card('Coordinator')))

    // Row 16, Spend: today amber from 80% of the daily budget, the week, the budget line; p0#7: each day's column stacks
    // its coordinator part (1) under its threads' (2), 2px apart, only the top one rounded; the legend sums the 7 days.
    const spend = card('Spend')
    assert.deepEqual([textOf(value(spend)), value(spend).props['data-level']], ['$4.50', 'soft'])
    assert.ok(text(spend).startsWith('Spend $10.50 this week $4.50 of $5.00 today · dashed line: daily budget'), text(spend))
    const marks = nodes(spend).filter((n) => n.type === 'path')
    assert.deepEqual(marks.map((n) => n.props['data-part']), ['2', '1', '1', '2', '2', '2', '2', '1', '2'])
    assert.ok(marks.every((n) => n.props['data-today'] === undefined), 'stacked: no today colour, the label marks it')
    const [lower, upper] = marks.slice(2, 4).map((n) => n.props.d)
    assert.deepEqual([lower.includes('Q'), upper.includes('Q')], [false, true], 'only the top segment rounded')
    assert.equal(Number(lower.match(/V([\d.]+)/)[1]) - Number(upper.match(/^M[\d.]+,([\d.]+)/)[1]), 2, 'a 2px gap between segments')
    assert.ok(nodes(spend).find((n) => n.props.className === 'sensencajo-budget'))
    assert.equal(nodes(spend).find((n) => n.props.className === 'sensencajo-split'), undefined, 'no bar since the project began')
    assert.ok(text(spend).endsWith('Coordinator $2.50 Threads $8.00'), text(spend))
    nodes(nodes(spend).find((n) => n.props.className === 'sensencajo-chart')).filter((n) => n.props.className === 'sensencajo-hit')[6].props.onMouseEnter()
    page.render()
    const lines = nodes(nodes(card('Spend')).find((n) => n.props.className === 'sensencajo-tip')).filter((n) => n.type === 'tspan').map(textOf)
    assert.deepEqual([lines.length, lines[0].endsWith(' · $4.50'), lines[1]], [2, true, 'Coordinator $1.25 · Threads $3.25'])

    // Row 17, Quality: the newest 8 done reports oldest first, coloured by their check; first-try passes; criteria and reviews.
    const quality = card('Quality')
    const squares = nodes(quality).filter((n) => n.props.className === 'sensencajo-square')
    assert.equal(squares.length, 8)
    assert.deepEqual(squares.map((n) => n.props.title.split(':')[0]), ['job 2', 'job 3', 'job 4', 'job 5', 'job 6', 'job 7', 'job 8', 'job 9'])
    assert.deepEqual(squares.slice(-3).map((n) => [n.props['data-check'], n.props.title]),
      [['none', 'job 7: no check · turn 7'], ['failed', 'job 8: check failed · turn 8'], ['passed', 'job 9: check passed · turn 9']])
    assert.equal(textOf(nodes(quality).find((n) => n.type === 'p')).trim(), 'First-try pass 3 of 5.', 'a check is set: no note')
    const facts = (box) => {
      const list = nodes(box).find((n) => n.type === 'dl')
      const dds = nodes(list).filter((n) => n.type === 'dd')
      return nodes(list).filter((n) => n.type === 'dt').map((dt, i) => [textOf(dt), text(dds[i])])
    }
    assert.deepEqual(facts(quality), [['Criteria shown', '7 of 9 criteria'], ['Reviews owed', '1'], ['Reviews', '2 recorded · 1 broken lines · 3 unproven']])
    assert.equal(nodes(quality).find((n) => n.type === 'dd' && textOf(n) === '1').props['data-tone'], 'red', 'reviews owed in red')

    // Row 18, Setup: what the project is set to; Edit in Settings opens the Settings dialog.
    const setup = card('Setup')
    assert.deepEqual(facts(setup), [
      ['Folders', 'app, lib'], ['Preset', 'implement'], ['Check command', 'app: npm test lib: none'], ['Daily budget', '$5.00 · pause when reached: on'],
      ['Weekly budget', '$20.00'], ['Open threads', 'up to 8'], ['Roll over at', '150k'], ['Models', 'm1, high effort · coordinator DSH default'],
    ])
    assert.ok(nodes(setup).find((n) => n.props.className === 'sensencajo-muted' && textOf(n) === 'none'), "'none' in grey")
    const edit = nodes(setup).find((n) => n.type === 'button' && textOf(n).trim() === 'Edit in Settings')
    assert.equal(edit.props['data-variant'], 'ghost', 'a quiet button')
    // Row 14 on this page: icons on Settings, New thread, Pause, Open session and Roll over only, each before its label.
    const iconed = page.all((n) => n.type === 'button' && n.children.some((c) => c?.type === 'svg' || typeof c?.type === 'function'))
    assert.deepEqual([...new Set(iconed.map((n) => textOf(n).trim()))].sort(), ['New thread', 'Open session', 'Pause', 'Roll over', 'Settings'])
    await edit.props.onClick()
    await page.refresh()
    assert.ok(page.find((n) => n.props.role === 'dialog'), 'the Settings dialog opens')
    // A coordinator with no turns recorded yet: no chart, and no 'Last 0 turns'.
    project.contextHistory = []
    await page.refresh()
    assert.equal(nodes(card('Coordinator')).find((n) => n.props.className === 'sensencajo-chart'), undefined)
    assert.ok(text(card('Coordinator')).endsWith('152k of 150k context rolled over 1 time · $1.25 today'), text(card('Coordinator')))
    // 0041 row 6: the pull requests sensencajo watches, as DSH lists no job for them.
    project.prWaits = 1
    await page.refresh()
    assert.ok(text(card('Coordinator')).endsWith('rolled over 1 time · $1.25 today · Watching 1 pull request'), text(card('Coordinator')))
    project.prWaits = 3
    await page.refresh()
    assert.ok(text(card('Coordinator')).endsWith('$1.25 today · Watching 3 pull requests'), text(card('Coordinator')))

    // Red at the daily budget; the note without a check; no coordinator: its note and Start coordinator.
    Object.assign(project, { todayCost: 5, checks: {}, usage: { unpriced: ['p/m1'] } })
    project.coordinator = undefined
    await page.refresh()
    assert.equal(value(card('Spend')).props['data-level'], 'cap')
    assert.ok(textOf(nodes(card('Quality')).find((n) => n.type === 'p')).endsWith('Set one in Settings to measure it.'))
    assert.ok(text(card('Coordinator')).includes('No coordinator: thread results are not reported.'))
    assert.ok(nodes(card('Coordinator')).some((n) => n.type === 'button' && textOf(n).trim() === 'Start coordinator'))
  } finally {
    page.unmount()
  }
})

test('pull request rows: states in their groups, number, signals and actions; the Pull requests card (0005 P3)', async () => {
  const now = Date.now()
  const url = (n) => `https://github.com/o/r/pull/${n}`
  const thread = (sessionId, task, state, pr, extra = {}) => ({
    sessionId, task, state, live: true, branch: `sensencajo/${sessionId}`, worktree: `/w/${sessionId}`, dir: '/w/dot', createdAt: now, lastReportAt: now - 60000, pr, ...extra,
  })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/dot'], preset: '', checks: { '/w/dot': 'npm test' }, threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' }, pullRequests: true,
    threads: [
      thread('r1', 'ready', 'resolved', { url: url(1), number: 1, state: 'open', rounds: 0, checks: 'success', mergeReady: true, mergeability: 'mergeable' }),
      thread('r2', 'stuck', 'resolved', { url: url(2), number: 2, state: 'open', rounds: 3, stuck: 'checks', checks: 'failure' }),
      thread('r3', 'conflicted', 'resolved', { url: url(3), number: 3, state: 'open', rounds: 3, stuck: 'conflict' }),
      thread('r4', 'failed', 'resolved', { state: 'failed', error: 'Command failed: git -C /w/r4 push origin sensencajo/r4:sensencajo/r4' }),
      thread('r5', 'fixing', 'working', { url: url(5), number: 5, state: 'open', rounds: 1, round: { k: 1 }, checks: 'failure' }),
      thread('r6', 'due', 'resolved', { url: url(6), number: 6, state: 'open', rounds: 1, checks: 'failure' }),
      thread('r7', 'running', 'resolved', { url: url(7), number: 7, state: 'open', rounds: 0, checks: 'pending' }),
      thread('r8', 'waiting', 'resolved', { url: url(8), number: 8, state: 'open', rounds: 0, checks: 'success', mergeReady: false, error: 'push refused' }),
      thread('r9', 'asking', 'idle', { url: url(9), number: 9, state: 'open', rounds: 2 }, { lastStatus: 'question' }),
      thread('r10', 'merged', 'archived', { url: url(10), number: 10, state: 'merged', rounds: 0 }),
      thread('r11', 'closed', 'resolved', { url: url(11), number: 11, state: 'closed', rounds: 0 }),
      thread('r12', 'opening', 'resolved', { state: 'opening' }),
      thread('r13', 'kept', 'archived', { url: url(13), number: 13, state: 'open', rounds: 0 }),
      thread('r14', 'spent', 'resolved', { url: url(14), number: 14, state: 'open', rounds: 3, checks: 'failure' }),
    ],
  }
  const pulls = {
    items: [
      { number: 1, url: url(1), title: 'Ready thing', author: 'me', draft: false, checks: 'success', review: 'approved', thread: { sessionId: 'r1', task: 'ready\n  now' } },
      { number: 20, url: url(20), title: 'Someone else', author: 'bob', draft: true, checks: 'none', review: 'review-required' },
    ],
    errors: ['o/x: not found'],
  }
  const tabs = []
  const savedOpen = globalThis.open
  globalThis.open = (href, target, features) => tabs.push([href, target, features])
  const page = await mountPage({ forge: true, projects: [project], pulls }, { t: 'en', onPost: (path) => (path === '/sensencajo/thread/pr' ? 'thread r4 is not resolved' : undefined) })
  try {
    // p3#6: a thread working in a round counts as working.
    assert.match(textOf(page.find((n) => n.props.className === 'sensencajo-header')), /1 working/)
    page.find((n) => n.props.className === 'sensencajo-link' && textOf(n) === 'Dot').props.onClick()
    await page.refresh()
    const rows = () => page.all((n) => n.props.className === 'sensencajo-trow')
    const row = (task) => rows().find((r) => nodes(r).some((n) => n.props.className === 'sensencajo-task' && textOf(n) === task))
    const signal = (task) => textOf(nodes(row(task)).find((n) => n.props.className === 'sensencajo-signal'))
    // p3#2: Needs you, then In progress, each in its order.
    assert.deepEqual(rows().map(stateOf), ['Ready to merge', 'CI failed', 'CI failed', 'Merge conflict', 'PR not opened', 'Asks you', 'Fixing', 'Fixing', 'Opening PR', 'Checks running', 'Awaiting review'])
    assert.equal(nodes(page.find((n) => n.props.className === 'sensencajo-zone')).filter((n) => n.props.className === 'sensencajo-trow').length, 6)
    assert.equal(textOf(nodes(row('ready')).find((n) => n.props.className === 'sensencajo-prno')), '#1')
    assert.equal(nodes(row('failed')).find((n) => n.props.className === 'sensencajo-prno'), undefined, 'no number before it opens')
    // p3#6: rounds used up reads CI failed before the server marks it stuck; p3#7: no branch or worktree path in an error.
    assert.deepEqual(['stuck', 'spent', 'conflicted', 'failed', 'fixing', 'due'].map(signal),
      ['after 3 rounds', 'after 3 rounds', 'after 3 rounds', 'Command failed: git -C its worktree push origin its branch:its branch', 'Round 1 of 3', 'Round 2 of 3 due'])
    assert.ok(page.button('Open the pull request of spent'), 'not stuck yet: Open PR, not Fix again')
    // Actions: Open PR (primary when ready to merge), Fix again, Retry PR, Open session for a round's question.
    assert.equal(page.button('Open the pull request of ready').props['data-variant'], 'primary')
    await page.click('Open the pull request of ready')
    await page.click('Open the pull request of waiting')
    assert.deepEqual(tabs, [[url(1), '_blank', 'noopener'], [url(8), '_blank', 'noopener']])
    await page.click('Allow one more round for stuck')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/thread/pr/again', { sessionId: 'r2' }])
    await page.click('Retry the pull request of failed')
    assert.deepEqual(page.posted.at(-1), ['/sensencajo/thread/pr', { sessionId: 'r4' }])
    const failedAlert = nodes(row('failed')).find((n) => n.props.role === 'alert')
    assert.deepEqual([textOf(failedAlert), failedAlert.props.title], ['Not done: this thread is not resolved', 'this thread is not resolved'])
    assert.ok(nodes(row('asking')).some((n) => n.props['aria-label'] === 'Open the session of asking'))
    // An opened row: Open PR when the row's own action is not Open PR; a failed push's line.
    const open = (task) => { nodes(row(task)).find((n) => n.type === 'button' && n.props.className === 'sensencajo-task').props.onClick(); page.render() }
    open('asking')
    await page.click('Open the pull request of asking')
    assert.deepEqual(tabs.at(-1), [url(9), '_blank', 'noopener'])
    open('waiting')
    const detail = page.find((n) => n.props.className === 'sensencajo-detail')
    assert.match(textOf(nodes(detail).find((n) => n.props.className === 'sensencajo-caption')), /Last push failed: push refused/)
    assert.equal(nodes(detail).filter((n) => n.props['aria-label'] === 'Open the pull request of waiting').length, 0, 'the row already has Open PR')
    // History: Merged and PR closed.
    page.find((n) => n.props.className === 'sensencajo-switch-item' && textOf(n).startsWith('History')).props.onClick()
    page.render()
    // p3#6: an archived thread whose pull request is still open reads Archived.
    assert.deepEqual(rows().map(stateOf), ['Merged', 'PR closed', 'Archived'])
    // p3#6: with the setting off, a failed opening is Resolved and a failed check is CI failed with nothing due.
    project.pullRequests = false
    await page.refresh()
    page.find((n) => n.props.className === 'sensencajo-switch-item' && textOf(n).startsWith('Open')).props.onClick()
    page.render()
    assert.equal(row('failed'), undefined)
    assert.deepEqual([stateOf(row('due')), signal('due')], ['CI failed', ''])
    project.pullRequests = true

    // Row 16: the Pull requests card below Threads.
    const card = () => page.find((n) => n.type === 'section' && n.props['aria-label'] === 'Pull requests')
    const sections = page.all((n) => n.type === 'section').map((n) => n.props['aria-label'])
    assert.equal(sections.indexOf('Pull requests'), sections.indexOf('Threads') + 1)
    assert.deepEqual(nodes(card()).filter((n) => n.props.className === 'sensencajo-pull').map((n) => [
      textOf(nodes(n).find((m) => m.props.className === 'sensencajo-pull-title')), textOf(nodes(n).find((m) => m.props.className === 'sensencajo-caption')),
    ]), [['#1 Ready thing', 'by me · Checks passed · Approved · ready now'], ['#20 Someone else', 'by bob · Draft · Review required']])
    assert.equal(textOf(nodes(card()).find((n) => n.props.role === 'alert')), 'Not read: o/x: not found')
    await page.click('Open pull request #20')
    assert.deepEqual(tabs.at(-1), [url(20), '_blank', 'noopener'])
  } finally {
    page.unmount()
    globalThis.open = savedOpen
  }
  // Without the forge there is no card.
  const bare = await mountPage({ forge: false, projects: [project] }, { t: 'en' })
  try {
    bare.find((n) => n.props.className === 'sensencajo-link' && textOf(n) === 'Dot').props.onClick()
    await bare.refresh()
    assert.equal(bare.find((n) => n.type === 'section' && n.props['aria-label'] === 'Pull requests'), undefined)
  } finally {
    bare.unmount()
  }
})

test('way back: a session sensencajo owns shows its project in the header and leads to its page, a thread row opened (0029 P1)', async () => {
  const now = Date.now()
  const thread = (sessionId, task, state) => ({ sessionId, task, state, live: true, branch: `b/${sessionId}`, worktree: `/w/${sessionId}`, dir: '/w/dot', createdAt: now, lastReportAt: now })
  const project = {
    id: 'dot', name: 'Dot', dirs: ['/w/dot'], preset: '', checks: {}, threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' },
    threads: [thread('w1', 'working one', 'working'), thread('w2', 'other one', 'idle'), thread('r1', 'done one', 'resolved')],
  }
  const sessions = {
    w1: { projectId: 'dot', name: 'Dot', kind: 'thread' }, r1: { projectId: 'dot', name: 'Dot', kind: 'thread' }, hub: { projectId: 'dot', name: 'Dot', kind: 'coordinator' },
  }
  const page = await mountPage({ projects: [project], sessions }, { t: 'en' })
  try {
    // Row 1: DSH's session header seat, left of agent-preset's -10, given the session id.
    const seat = page.registered['conversation.session.header.actions']
    assert.deepEqual([seat.options.id, seat.options.order], ['sensencajo', -20])
    const t = (key) => page.dictionary.en[key] ?? key
    // DSH swaps the main view to the session: render the header alone, as the page goes away.
    const header = async (sessionId) => {
      const props = { ...seat.options.inject(sessionId), t }
      page.runtime.render(seat.component, props)
      await settle()
      return page.runtime.render(seat.component, props)
    }
    // Rows 2 and 4: the project's name after DSH's chevron, named in full for screen readers.
    let tree = await header('w1')
    const back = nodes(tree).find((n) => n.type === 'button')
    assert.equal(back.props['aria-label'], 'Back to Dot in Sensencajo')
    assert.equal(back.props.title, 'Back to Dot in Sensencajo')
    assert.equal(back.props['data-variant'], 'ghost')
    assert.equal(textOf(back).trim(), 'Dot')
    assert.ok(nodes(back).some((n) => n.type === 'svg'), 'the chevron icon')
    // Row 5: back selects the panel on the project's page.
    back.props.onClick()
    assert.deepEqual(page.layout.selected.at(-1), 'sensencajo')
    // Row 6: the thread's row is opened there, once the page has loaded and the card has mounted.
    const land = async () => { await page.refresh(); return page.refresh() }
    await land()
    const expanded = () => page.all((n) => n.props.className === 'sensencajo-task' && n.props['aria-expanded'] === 'true').map((n) => textOf(n).trim())
    // The project page's own back link to the dashboard marks it.
    const onProject = () => page.find((n) => n.type === 'button' && n.props.className === 'sensencajo-link sensencajo-back') !== undefined
    assert.ok(onProject(), 'the project page')
    assert.deepEqual(expanded(), ['working one'])
    // Used once: a later return through the sidebar shows the page as it was left.
    page.button('working one').props.onClick()
    await page.refresh()
    assert.deepEqual(expanded(), [])
    assert.equal(await header('stranger'), null)
    await land()
    assert.deepEqual(expanded(), [])

    // A resolved thread's row opens on History.
    tree = await header('r1')
    nodes(tree).find((n) => n.type === 'button').props.onClick()
    await land()
    assert.deepEqual(expanded(), ['done one'])
    assert.equal(textOf(page.find((n) => n.props.className === 'sensencajo-switch-item' && n.props['aria-pressed'] === 'true')).trim().split(' ')[0], 'History')

    // p1#4: a focus no card lists is dropped, not kept for a later visit.
    sessions.ghost = { projectId: 'dot', name: 'Dot', kind: 'thread' }
    tree = await header('ghost')
    nodes(tree).find((n) => n.type === 'button').props.onClick()
    await land()
    assert.deepEqual(expanded(), [])
    project.threads.push(thread('ghost', 'late one', 'idle'))
    assert.equal(await header('stranger'), null)
    await land()
    assert.deepEqual(expanded(), [])

    // A coordinator lands on the project page with no row opened.
    tree = await header('hub')
    nodes(tree).find((n) => n.type === 'button').props.onClick()
    await land()
    assert.ok(onProject())
    assert.deepEqual(expanded(), [])

  } finally {
    page.unmount()
  }
})

test('archiving resolved threads: Archive on a resolved History row, and Archive resolved over every row the card lists (0030 P2)', async () => {
  const now = Date.now()
  const long = `long ${'x'.repeat(100)}`
  const thread = (sessionId, task, state) => ({ sessionId, task, state, live: true, branch: `b/${sessionId}`, worktree: `/w/${sessionId}`, dir: '/w/dot', createdAt: now, lastReportAt: now - 60000 })
  const project = (id, threads) => ({
    id, name: id, dirs: [`/w/${id}`], preset: '', checks: {}, threadModel: { provider: '', model: '' }, coordinatorModel: { provider: '', model: '' }, threads,
  })
  const projects = [
    project('dot', [thread('r1', 'alpha', 'resolved'), thread('a1', 'gone', 'archived'), thread('w1', 'working one', 'working')]),
    project('cog', [thread('r2', long, 'resolved')]),
  ]
  const page = await mountPage({ projects }, {
    t: 'en',
    onPost: (url, body) => {
      if (url !== '/sensencajo/thread/archive') return undefined
      if (body.sessionId === 'r2') return 'thread r2 is still working (turn); add stop to stop it and archive'
      for (const p of projects) for (const x of p.threads) if (x.sessionId === body.sessionId) x.state = 'archived'
      return undefined
    },
  })
  try {
    const head = () => page.find((n) => n.props.className === 'sensencajo-card-head' && nodes(n).some((m) => m.props.className === 'sensencajo-switch'))
    const bulk = () => nodes(head()).find((n) => n.type === 'button' && textOf(n) === 'Archive resolved')
    const dialog = () => page.find((n) => n.props.role === 'dialog')
    assert.equal(bulk(), undefined, 'not on Open')
    page.all((n) => n.props.className === 'sensencajo-switch-item')[1].props.onClick()
    page.render()
    // Row 7: the resolved rows carry Archive (outline, no icon); the archived one carries nothing.
    const rows = () => page.all((n) => n.props.className === 'sensencajo-trow')
    const action = (task) => nodes(rows().find((r) => taskOf(r) === task)).find((n) => n.props.className === 'sensencajo-action')
    const archive = nodes(action('alpha')).find((n) => n.type === 'button')
    assert.deepEqual([textOf(archive), archive.props['data-variant'], archive.props['aria-label'], nodes(archive).some((n) => n.type === 'svg')], ['Archive', 'outline', 'Archive alpha', false])
    assert.equal(nodes(action('gone')).some((n) => n.type === 'button'), false)
    await archive.props.onClick()
    page.render()
    assert.match(textOf(dialog()), /Archive alpha\?/, 'the same dialog as the opened row')
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'Cancel').props.onClick()
    page.render()

    // Row 8: at the card head's right, over both projects' resolved rows.
    assert.equal(bulk().props['data-variant'], 'outline')
    await bulk().props.onClick()
    page.render()
    assert.ok(textOf(dialog()).includes('Archive resolved threads'))
    assert.ok(textOf(dialog()).includes('Archive 2 resolved threads? Each worktree is removed if it has no uncommitted changes; every branch is kept.'))
    const before = page.posted.length
    await nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'Archive').props.onClick()
    await page.refresh()
    assert.deepEqual(page.posted.slice(before), [['/sensencajo/thread/archive', { sessionId: 'r1', stop: false }], ['/sensencajo/thread/archive', { sessionId: 'r2', stop: false }]], 'one at a time, in the listed order')
    const status = nodes(dialog()).find((n) => n.props.role === 'status')
    assert.ok(textOf(status).includes('Archived 1 of 2.'))
    assert.ok(textOf(status).includes(`${long.slice(0, 79)}…: thread r2 is still working (turn); add stop to stop it and archive`), 'the task cut to 80 characters')
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'Close').props.onClick()
    page.render()
    assert.equal(dialog(), undefined)
    // One resolved thread left: singular text.
    await bulk().props.onClick()
    page.render()
    assert.ok(textOf(dialog()).includes('Archive 1 resolved thread? Its worktree is removed'))
    nodes(dialog()).find((n) => n.type === 'button' && textOf(n) === 'Cancel').props.onClick()
    // On a project page, over that project's rows only; with none resolved, no button.
    page.find((n) => n.props.className === 'sensencajo-link' && textOf(n) === 'dot').props.onClick()
    await page.refresh()
    page.all((n) => n.props.className === 'sensencajo-switch-item')[1].props.onClick()
    page.render()
    assert.equal(bulk(), undefined, 'dot has no resolved row left')
    projects[0].threads.push(thread('r3', 'beta', 'resolved'))
    await page.refresh()
    await bulk().props.onClick()
    page.render()
    assert.ok(textOf(dialog()).includes('Archive 1 resolved thread?'), "cog's resolved row is not counted")
  } finally {
    page.unmount()
  }
})

test('proposed rules: a card on the project page with Add to rules and Dismiss, and a signal on the dashboard row (0040 P1)', async () => {
  const now = Date.now()
  const base = (id, name, extra = {}) => ({ id, name, dirs: [`/w/${id}`], preset: '', threads: [], days: weekOf(now, [0, 0, 0, 0, 0, 0, 0]), todayCost: 0, ...extra })
  const proposal = (id, rule) => ({ id, rule, why: 'Both threads hit it.', at: now, tasks: ['fix the parser', 'x'.repeat(80)] })
  const projects = [
    base('aaa', 'Aaa'),
    base('dot', 'Dot', { ruleProposals: [proposal(1, 'Unset every proxy variable\nbefore tests.'), { ...proposal(2, 'Copy _version.py.'), for: 'reviews' }] }),
    base('one', 'One', { ruleProposals: [proposal(1, 'One rule.')] }),
  ]
  const page = await mountPage({ projects }, { t: 'en' })
  try {
    const rows = () => page.all((n) => n.props.className === 'sensencajo-prow')
    const text = (node) => textOf(node).replace(/\s+/g, ' ').trim()
    // Row 10: '{n} rule(s) proposed' in the Threads cell, and those projects sort with what needs the owner.
    assert.deepEqual(rows().map((r) => text(nodes(r).filter((n) => n.props.role === 'cell')[1])), ['2 rules proposed', '1 rule proposed', 'no open threads'])
    await page.click('Open Dot')
    // Row 8: between Coordinator/Spend and Threads; the rule pre-wrapped, why, the tasks cut at 60, no session id.
    const titles = page.all((n) => n.props.className === 'sensencajo-card-title').map(textOf)
    assert.deepEqual(titles.slice(0, 4), ['Coordinator', 'Spend', 'Proposed rules', 'Threads'])
    const rules = page.all((n) => n.props.className === 'sensencajo-rule')
    assert.deepEqual(rules.map((r) => textOf(nodes(r).find((n) => n.props.className === 'sensencajo-rule-text'))), ['Unset every proxy variable\nbefore tests.', 'Copy _version.py.'])
    assert.ok(text(rules[0]).includes(`Why: Both threads hit it. Seen in: fix the parser; ${'x'.repeat(59)}…`), text(rules[0]))
    // Who each is for (0049 row 6).
    assert.deepEqual(rules.map((r) => text(r).trim().split(' ').slice(0, 2).join(' ')), ['For threads', 'For reviews'])
    // Each button has an icon and its text, and posts its action.
    const button = (rule, label) => nodes(rule).find((n) => n.type === 'button' && textOf(n).trim() === label)
    assert.ok(nodes(button(rules[0], 'Add to rules')).some((n) => n.type === 'svg'))
    assert.ok(nodes(button(rules[1], 'Dismiss')).some((n) => n.type === 'svg'))
    await button(rules[0], 'Add to rules').props.onClick()
    await button(rules[1], 'Dismiss').props.onClick()
    assert.deepEqual(page.posted, [['/sensencajo/rule', { projectId: 'dot', id: 1, action: 'add' }], ['/sensencajo/rule', { projectId: 'dot', id: 2, action: 'dismiss' }]])
  } finally {
    page.unmount()
  }
  // No proposal, no card.
  const quiet = await mountPage({ projects: [base('dot', 'Dot')] }, { t: 'en' })
  try {
    await quiet.click('Open Dot')
    assert.equal(quiet.find((n) => n.props['aria-label'] === 'Proposed rules'), undefined)
  } finally {
    quiet.unmount()
  }
})
