window.__ModuleLoader__.load({
  id: 'sensencajo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sensencajo'
    const EN = {
      title: 'Projects',
      summary: '{projects} projects · {threads} threads · {working} working',
      empty: 'No projects yet. Add one in any session with /sensencajo project add <name> <dir>.',
      noThreads: 'No threads. Start one with /sensencajo thread {id} <task>.',
      coordinator: 'Coordinator',
      noCoordinator: 'No coordinator: thread results are not reported. Start one with /sensencajo project coordinator {id}.',
      loadFailed: 'Could not load projects: {reason}',
      loading: 'Loading…',
      working: 'working',
      idle: 'idle',
      notLive: 'not loaded',
      preset: 'preset {value}',
      presetDefault: 'default preset',
      modelInherit: 'default model',
    }

    const CSS = `
.sensencajo-page { height: 100%; overflow: auto; padding: 24px 32px; box-sizing: border-box; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-size: 14px; }
.sensencajo-page h1 { font-size: 20px; font-weight: 600; margin: 0 0 4px; }
.sensencajo-caption { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.sensencajo-note { color: var(--dsw-alias-label-secondary); margin: 16px 0; }
.sensencajo-error { color: var(--dsw-alias-state-error-primary); margin: 16px 0; }
.sensencajo-project { margin-top: 20px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.sensencajo-project-head { padding: 12px 16px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sensencajo-project-name { font-weight: 600; }
.sensencajo-chip { font-size: 12px; color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; padding: 1px 8px; }
.sensencajo-thread { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; gap: 4px 10px; align-items: center; padding: 10px 16px; }
.sensencajo-thread + .sensencajo-thread { border-top: 1px solid var(--dsw-alias-border-l1); }
.sensencajo-thread:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sensencajo-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-label-tertiary); }
.sensencajo-dot[data-state="working"] { background: var(--dsw-alias-state-success-primary); }
.sensencajo-task { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensencajo-meta { grid-column: 2 / 4; display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.sensencajo-state { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sensencajo-empty-threads { padding: 10px 16px; color: var(--dsw-alias-label-tertiary); font-size: 13px; }
`

    const fill = (template, vars) => String(template).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
    const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n))

    function Icon(props) {
      const size = props?.size ?? 16
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' },
        h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2 }),
        h('path', { d: 'M5 6v4.5M5 8c0-1.5 1.5-2 3-2h3M5 8c2 0 4 0 6 2.5' }))
    }

    /** Fetch the host's panel state now and every refreshMs while mounted. */
    function usePanelState() {
      const [state, setState] = React.useState({ loading: true })
      React.useEffect(() => {
        let timer
        let stopped = false
        const controller = new AbortController()
        const load = async () => {
          let delay = 5000
          try {
            const response = await fetch('/sensencajo/state', { credentials: 'same-origin', signal: controller.signal })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const data = await response.json()
            delay = data.refreshMs || delay
            setState({ data })
          } catch (error) {
            if (stopped) return
            setState((previous) => ({ ...previous, loading: false, error: String(error?.message ?? error) }))
          }
          if (!stopped) timer = setTimeout(load, delay)
        }
        load()
        return () => {
          stopped = true
          clearTimeout(timer)
          controller.abort()
        }
      }, [])
      return state
    }

    function Thread({ thread, t }) {
      const meta = [thread.branch, thread.model ?? (thread.live ? null : t('notLive'))]
      if (thread.tokens) meta.push(`${compact(thread.tokens.used)} / ${compact(thread.tokens.window)} tokens`)
      meta.push(thread.sessionId)
      return h('div', { className: 'sensencajo-thread' },
        h('span', { className: 'sensencajo-dot', 'data-state': thread.state, 'aria-hidden': true }),
        h('span', { className: 'sensencajo-task', title: thread.task }, thread.task),
        h('span', { className: 'sensencajo-state' }, t(thread.state)),
        h('div', { className: 'sensencajo-meta' }, meta.filter(Boolean).map((m) => h('span', { key: m }, m))))
    }

    function Project({ project, t }) {
      return h('section', { className: 'sensencajo-project' },
        h('div', { className: 'sensencajo-project-head' },
          h('span', { className: 'sensencajo-project-name' }, project.name),
          h('span', { className: 'sensencajo-caption' }, project.dirs.join(', ')),
          h('span', { className: 'sensencajo-chip' }, project.preset ? fill(t('preset'), { value: project.preset }) : t('presetDefault')),
          h('span', { className: 'sensencajo-chip' }, project.model ?? t('modelInherit'))),
        project.coordinator
          ? h(Thread, { thread: { ...project.coordinator, task: t('coordinator') }, t })
          : h('div', { className: 'sensencajo-empty-threads' }, fill(t('noCoordinator'), { id: project.id })),
        project.threads.length === 0
          ? h('div', { className: 'sensencajo-empty-threads' }, fill(t('noThreads'), { id: project.id }))
          : project.threads.map((thread) => h(Thread, { key: thread.sessionId, thread, t })))
    }

    function Page({ t }) {
      const { data, error, loading } = usePanelState()
      const projects = data?.projects ?? []
      const threads = projects.flatMap((p) => p.threads)
      return h('div', { className: 'sensencajo-page' },
        h('style', null, CSS),
        h('h1', null, t('title')),
        data && h('div', { className: 'sensencajo-caption' }, fill(t('summary'), {
          projects: projects.length, threads: threads.length, working: threads.filter((x) => x.state === 'working').length,
        })),
        error && h('div', { className: 'sensencajo-error', role: 'alert' }, fill(t('loadFailed'), { reason: error })),
        loading && !data && !error && h('div', { className: 'sensencajo-note' }, t('loading')),
        data && projects.length === 0 && h('div', { className: 'sensencajo-note' }, t('empty')),
        projects.map((project) => h(Project, { key: project.id, project, t })))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN }), 'sensencajo: dictionary')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: NS, order: 20, label: () => t('title'), locale: NS,
        }, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: NS, locale: NS, inject: () => ({ t }),
        }, Page))
      },
    }
  },
})
