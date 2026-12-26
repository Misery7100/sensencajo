/** Shared stand-ins for the tests: a temp dir, a fake Cordis context, and a hook runtime for the client. */
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'sensencajo-')))
/** One criterion, as every spawn by the tool must carry (0022 row 1). */
export const CRITERIA = Object.freeze([{ id: 'A1', text: 'it works', check: 'npm test' }])
/** What sensencajo steers to a coordinator (0053 row 1); the stand-ins file it with the other messages the coordinator got. */
export const isNews = (m) => ['sensencajo-report', 'sensencajo-pr-wait'].includes(m.source.kind)
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A minimal stand-in for the Cordis context apply() receives. */
export function fakeCtx(services = {}) {
  const listeners = {}
  const handlers = {}
  const disposers = []
  const ctx = {
    logger: { warn: () => {}, info: () => {} },
    effect: (fn) => { disposers.push(fn()) },
    on: (name, fn) => {
      (handlers[name] ??= []).push(fn)
      listeners[name] ??= async (...args) => { for (const handler of handlers[name]) await handler(...args) }
    },
    get: (name) => services[name],
    inject: (names, fn) => { if (names.every((n) => services[n])) fn(ctx) },
    ...services,
    listeners,
    // Each event's handlers in order, for a waterfall such as agent/pre-step whose return value matters.
    handlers,
    dispose: () => disposers.forEach((d) => typeof d === 'function' && d()),
  }
  return ctx
}

/** React hooks per component position, enough to click through the modals; effects run once, cleanups on unmount. */
export function hookRuntime() {
  const states = new Map()
  const cleanups = new Map()
  let current
  let visited
  const slot = (init) => {
    const k = current.i++
    if (!(k in current.slots)) current.slots[k] = init()
    return k
  }
  const React = {
    // As React does, a component receives its children as props.children.
    createElement: (type, props, ...children) => ({ type, props: { ...props, children }, children: children.flat() }),
    useState: (initial) => {
      const { slots } = current
      const k = slot(() => (typeof initial === 'function' ? initial() : initial))
      return [slots[k], (v) => { slots[k] = typeof v === 'function' ? v(slots[k]) : v }]
    },
    useEffect: (fn) => {
      const id = current.id
      const k = slot(() => ({ pending: true }))
      if (current.slots[k].pending) {
        current.slots[k].pending = false
        const cleanup = fn()
        if (typeof cleanup === 'function') cleanups.set(`${id}#${k}`, cleanup)
      }
    },
    useRef: (initial = null) => current.slots[slot(() => ({ current: initial }))],
    // A context holds the last Provider value: the tree has one Provider, expanded depth first.
    createContext: (value) => {
      const context = { value }
      context.Provider = function Provider({ value: next, children }) { context.value = next; return children }
      return context
    },
    useContext: (context) => context.value,
    Fragment: function Fragment({ children }) { return children },
  }
  /** The host tree with every function component expanded, each keeping its hooks under its position. */
  const expand = (node, path) => {
    if (node === null || node === undefined || node === false || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map((child, i) => expand(child, `${path}[${child?.props?.key ?? i}]`))
    if (typeof node.type === 'function') {
      const id = `${path}/${node.type.name}`
      visited.add(id)
      if (!states.has(id)) states.set(id, [])
      const outer = current
      current = { id, slots: states.get(id), i: 0 }
      const out = node.type(node.props)
      current = outer
      return expand(out, id)
    }
    return { ...node, children: node.children.map((child, i) => expand(child, `${path}/${node.type}[${child?.props?.key ?? i}]`)) }
  }
  const unmount = (keep) => {
    for (const id of [...states.keys()].filter((id) => !keep.has(id))) {
      states.delete(id)
      for (const [key, cleanup] of cleanups) if (key.startsWith(`${id}#`)) { cleanups.delete(key); cleanup() }
    }
  }
  return {
    React,
    render: (Page, props) => {
      visited = new Set()
      const tree = expand(React.createElement(Page, props), '')
      unmount(visited)
      return tree
    },
    unmount: () => unmount(new Set()),
  }
}

export const nodes = (tree) => (tree === null || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...tree.children.flatMap(nodes)])
export const textOf = (tree) => (tree === null || tree === undefined || tree === false ? '' : typeof tree !== 'object' ? String(tree)
  : Array.isArray(tree) ? tree.map(textOf).join(' ') : tree.type === 'style' ? '' : tree.children.map(textOf).join(' '))
export const settle = () => new Promise((resolve) => setImmediate(resolve))
/** ctx.layout as the panel uses it: the selected main panel, its listeners, and every selectPanel call. */
export function layoutStub() {
  const listeners = new Set()
  const layout = {
    active: 'sensencajo', selected: [],
    panelInfo: { subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) }, getSnapshot: () => ({ activePanelId: layout.active }) },
    selectPanel: (id) => { layout.selected.push(id); layout.active = id },
    // What DSH does on its own, such as clearing an archived session it last showed.
    set: (id) => { layout.active = id; for (const fn of listeners) fn() },
  }
  return layout
}
/** A click on a dropdown pill: the menu opens under the pill's rect. */
export const pillClick = { currentTarget: { getBoundingClientRect: () => ({ bottom: 40, right: 300 }) } }
export const pills = (tree) => nodes(tree).filter((n) => n.props['aria-haspopup'] === 'menu')
export const menuItems = (tree) => nodes(tree).filter((n) => n.props.role === 'menuitemradio')
