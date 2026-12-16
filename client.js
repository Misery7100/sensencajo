window.__ModuleLoader__.load({
  id: 'sensencajo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sensencajo'
    const EN = {
      title: 'Sensencajo',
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
      settings: 'Project settings',
      settingsOf: 'Settings for {name}',
      threadModel: 'Thread model',
      coordinatorModel: 'Coordinator model',
      inheritModel: 'Default model',
      presetLabel: 'Thread preset',
      inheritPreset: 'Default preset',
      memoryPath: 'Memory file',
      memoryHint: 'A relative path is kept in this project\'s sensencajo data folder.',
      dirsLabel: 'Directories',
      dirPlaceholder: '/absolute/path/to/repository',
      addDir: 'Add',
      removeDir: 'Remove {dir}',
      modelText: 'provider/model, empty for the default model',
      catalogUnavailable: 'Model list unavailable ({reason}); type provider/model.',
      presetsUnavailable: 'Preset list unavailable ({reason}); type a preset id.',
      notInList: '{value} (not listed)',
      save: 'Save',
      saving: 'Saving…',
      cancel: 'Cancel',
      saveFailed: 'Not saved: {reason}',
      savedWithWarning: 'Saved, but {warning}.',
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
.sensencajo-icon-button { margin-left: auto; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sensencajo-icon-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.sensencajo-icon-button:focus-visible, .sensencajo-button:focus-visible, .sensencajo-field input:focus-visible, .sensencajo-field select:focus-visible { outline: 2px solid var(--dsw-alias-border-selected); outline-offset: 1px; }
.sensencajo-modal-root { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-1); }
.sensencajo-modal { box-sizing: border-box; display: flex; flex-direction: column; gap: 16px; width: min(480px, 100%); max-height: 100%; overflow: auto; padding: 20px 24px 24px; border-radius: 16px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-elevation-prominent); }
.sensencajo-modal h2 { font-size: 16px; font-weight: 600; margin: 0; }
.sensencajo-field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.sensencajo-field input, .sensencajo-field select { box-sizing: border-box; height: 32px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; }
.sensencajo-hint { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.sensencajo-dir { display: flex; align-items: center; gap: 8px; color: var(--dsw-alias-label-primary); font-size: 13px; }
.sensencajo-dir span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensencajo-row { display: flex; gap: 8px; }
.sensencajo-row input { flex: 1; }
.sensencajo-actions { display: flex; justify-content: flex-end; gap: 8px; }
.sensencajo-button { height: 32px; padding: 0 14px; border: 0; border-radius: 8px; font: inherit; font-size: 14px; cursor: pointer; color: var(--dsw-alias-label-primary); background: transparent; box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l3); }
.sensencajo-button:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sensencajo-button[data-primary] { box-shadow: none; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.sensencajo-button[data-primary]:hover { background: var(--dsw-alias-button-primary-hover); }
.sensencajo-button:disabled { opacity: 0.5; cursor: default; }
`

    const fill = (template, vars) => String(template).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
    const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n))

    function Icon(props) {
      const size = props?.size ?? 16
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' },
        h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2 }),
        h('path', { d: 'M5 6v4.5M5 8c0-1.5 1.5-2 3-2h3M5 8c2 0 4 0 6 2.5' }))
    }

    function GearIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 },
        h('circle', { cx: 8, cy: 8, r: 2.2 }),
        h('path', { d: 'M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4', strokeLinecap: 'round' }))
    }

    /** Fetch the host's panel state now and every refreshMs while mounted; reload() fetches again now. */
    function usePanelState() {
      const [state, setState] = React.useState({ loading: true })
      const [generation, setGeneration] = React.useState(0)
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
      }, [generation])
      return { ...state, reload: () => setGeneration((n) => n + 1) }
    }

    async function getJson(url) {
      const response = await fetch(url, { credentials: 'same-origin' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`)
      return body
    }

    /** A modal dialog inside the page: focus moves in and back, Tab stays inside, Escape or the backdrop closes it. */
    function Modal({ titleId, title, onClose, children }) {
      const dialog = React.useRef(null)
      React.useEffect(() => {
        const opener = document.activeElement
        dialog.current?.querySelector('select, input, button')?.focus()
        return () => opener?.focus?.()
      }, [])
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
          return
        }
        if (event.key !== 'Tab' || dialog.current === null) return
        const items = [...dialog.current.querySelectorAll('button:not([disabled]), input, select')]
        if (items.length === 0) return
        const [first, last] = [items[0], items[items.length - 1]]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
      return h('div', { className: 'sensencajo-modal-root', onKeyDown, onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() } },
        h('div', { className: 'sensencajo-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, ref: dialog },
          h('h2', { id: titleId }, title),
          children))
    }

    const modelKey = (selection) => (selection?.model ? JSON.stringify([selection.provider, selection.model]) : '')
    const parseModelKey = (key) => (key === '' ? { provider: '', model: '' } : (([provider, model]) => ({ provider, model }))(JSON.parse(key)))
    /** `provider/model` typed by hand; the provider is everything before the first slash. */
    const parseModelText = (text) => {
      const trimmed = text.trim()
      const slash = trimmed.indexOf('/')
      return trimmed === '' ? { provider: '', model: '' } : { provider: slash === -1 ? '' : trimmed.slice(0, slash), model: slash === -1 ? trimmed : trimmed.slice(slash + 1) }
    }

    /** A model picker over the live catalog with an inherit option, or a text field when the catalog is unavailable. */
    function ModelField({ label, value, models, onChange, t }) {
      if (models?.error !== undefined) {
        return h('label', { className: 'sensencajo-field' }, label,
          h('input', { value: value.model ? `${value.provider}/${value.model}` : '', placeholder: t('modelText'), onChange: (event) => onChange(parseModelText(event.target.value)) }),
          h('span', { className: 'sensencajo-hint' }, fill(t('catalogUnavailable'), { reason: models.error })))
      }
      const listed = Array.isArray(models) ? models : []
      const current = modelKey(value)
      const missing = current !== '' && !listed.some((m) => modelKey(m) === current)
      return h('label', { className: 'sensencajo-field' }, label,
        h('select', { value: current, onChange: (event) => onChange(parseModelKey(event.target.value)) },
          h('option', { value: '' }, t('inheritModel')),
          missing && h('option', { value: current }, fill(t('notInList'), { value: `${value.provider} / ${value.model}` })),
          listed.map((m) => h('option', { key: modelKey(m), value: modelKey(m) }, `${m.provider} / ${m.model}`))))
    }

    function PresetField({ value, presets, onChange, t }) {
      if (presets?.error !== undefined) {
        return h('label', { className: 'sensencajo-field' }, t('presetLabel'),
          h('input', { value, onChange: (event) => onChange(event.target.value.trim()) }),
          h('span', { className: 'sensencajo-hint' }, fill(t('presetsUnavailable'), { reason: presets.error })))
      }
      const listed = Array.isArray(presets) ? presets : []
      return h('label', { className: 'sensencajo-field' }, t('presetLabel'),
        h('select', { value, onChange: (event) => onChange(event.target.value) },
          h('option', { value: '' }, t('inheritPreset')),
          value !== '' && !listed.some((p) => p.id === value) && h('option', { value }, fill(t('notInList'), { value })),
          listed.map((p) => h('option', { key: p.id, value: p.id }, p.name))))
    }

    const sameModel = (a, b) => (a?.provider ?? '') === (b?.provider ?? '') && (a?.model ?? '') === (b?.model ?? '')

    /** Only what the form changed; a changed model clears its reasoning effort, which the modal does not show. */
    function changesOf(project, form) {
      const changes = {}
      if (!sameModel(form.threadModel, project.threadModel)) Object.assign(changes, { provider: form.threadModel.provider, model: form.threadModel.model, effort: '' })
      if (!sameModel(form.coordinatorModel, project.coordinatorModel)) {
        Object.assign(changes, { coordinatorProvider: form.coordinatorModel.provider, coordinatorModel: form.coordinatorModel.model, coordinatorEffort: '' })
      }
      if (form.preset !== project.preset) changes.preset = form.preset
      if (form.memory.trim() !== project.memory) changes.memory = form.memory.trim()
      if (form.dirs.join('\n') !== project.dirs.join('\n')) changes.dirs = form.dirs
      return changes
    }

    function SettingsModal({ project: polled, onClose, onSaved, t }) {
      // The project as the modal opened: a later poll must not turn an edit made elsewhere into a change of ours.
      const [project] = React.useState(polled)
      const [models, setModels] = React.useState(undefined)
      const [presets, setPresets] = React.useState(undefined)
      const [form, setForm] = React.useState(() => ({
        threadModel: project.threadModel, coordinatorModel: project.coordinatorModel, preset: project.preset, memory: project.memory, dirs: project.dirs, newDir: '',
      }))
      const [saving, setSaving] = React.useState(false)
      const [error, setError] = React.useState(undefined)
      React.useEffect(() => {
        getJson('/sensencajo/models').then(setModels, (e) => setModels({ error: String(e?.message ?? e) }))
        getJson('/sensencajo/presets').then(setPresets, (e) => setPresets({ error: String(e?.message ?? e) }))
      }, [])
      const set = (patch) => setForm((previous) => ({ ...previous, ...patch }))
      const addDir = () => {
        const dir = form.newDir.trim()
        if (dir !== '' && !form.dirs.includes(dir)) set({ dirs: [...form.dirs, dir], newDir: '' })
      }
      const save = async () => {
        const changes = changesOf(project, form)
        if (Object.keys(changes).length === 0) return onClose()
        setSaving(true)
        setError(undefined)
        try {
          const response = await fetch('/sensencajo/project', {
            method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: project.id, changes }),
          })
          const body = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`)
          onSaved()
          // Saved, but the running coordinator kept its model: stay open so the reason is seen.
          if (body.warning !== undefined) {
            setError({ warning: body.warning })
            setSaving(false)
            return
          }
          onClose()
        } catch (e) {
          setError(String(e?.message ?? e))
          setSaving(false)
        }
      }
      return h(Modal, { titleId: `sensencajo-settings-${project.id}`, title: fill(t('settingsOf'), { name: project.name }), onClose },
        h(ModelField, { label: t('threadModel'), value: form.threadModel, models, onChange: (threadModel) => set({ threadModel }), t }),
        h(ModelField, { label: t('coordinatorModel'), value: form.coordinatorModel, models, onChange: (coordinatorModel) => set({ coordinatorModel }), t }),
        h(PresetField, { value: form.preset, presets, onChange: (preset) => set({ preset }), t }),
        h('label', { className: 'sensencajo-field' }, t('memoryPath'),
          h('input', { value: form.memory, onChange: (event) => set({ memory: event.target.value }) }),
          h('span', { className: 'sensencajo-hint' }, t('memoryHint'))),
        h('div', { className: 'sensencajo-field', role: 'group', 'aria-label': t('dirsLabel') }, t('dirsLabel'),
          form.dirs.map((dir) => h('div', { key: dir, className: 'sensencajo-dir' },
            h('span', { title: dir }, dir),
            h('button', {
              type: 'button', className: 'sensencajo-button', disabled: form.dirs.length === 1, 'aria-label': fill(t('removeDir'), { dir }),
              onClick: () => set({ dirs: form.dirs.filter((d) => d !== dir) }),
            }, '×'))),
          h('div', { className: 'sensencajo-row' },
            h('input', {
              value: form.newDir, placeholder: t('dirPlaceholder'), 'aria-label': t('dirPlaceholder'),
              onChange: (event) => set({ newDir: event.target.value }),
              onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); addDir() } },
            }),
            h('button', { type: 'button', className: 'sensencajo-button', onClick: addDir }, t('addDir')))),
        error && h('div', { className: 'sensencajo-error', role: 'alert' },
          error.warning === undefined ? fill(t('saveFailed'), { reason: error }) : fill(t('savedWithWarning'), { warning: error.warning })),
        h('div', { className: 'sensencajo-actions' },
          h('button', { type: 'button', className: 'sensencajo-button', onClick: onClose }, t('cancel')),
          h('button', { type: 'button', className: 'sensencajo-button', 'data-primary': '', disabled: saving, onClick: save }, saving ? t('saving') : t('save'))))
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

    function Project({ project, reload, t }) {
      const [editing, setEditing] = React.useState(false)
      return h('section', { className: 'sensencajo-project' },
        h('div', { className: 'sensencajo-project-head' },
          h('span', { className: 'sensencajo-project-name' }, project.name),
          h('span', { className: 'sensencajo-caption' }, project.dirs.join(', ')),
          h('span', { className: 'sensencajo-chip' }, project.preset ? fill(t('preset'), { value: project.preset }) : t('presetDefault')),
          h('span', { className: 'sensencajo-chip' }, project.model ?? t('modelInherit')),
          h('button', {
            type: 'button', className: 'sensencajo-icon-button', title: t('settings'), 'aria-label': fill(t('settingsOf'), { name: project.name }),
            'aria-haspopup': 'dialog', onClick: () => setEditing(true),
          }, h(GearIcon))),
        editing && h(SettingsModal, { project, onClose: () => setEditing(false), onSaved: reload, t }),
        project.coordinator
          ? h(Thread, { thread: { ...project.coordinator, task: t('coordinator') }, t })
          : h('div', { className: 'sensencajo-empty-threads' }, fill(t('noCoordinator'), { id: project.id })),
        project.threads.length === 0
          ? h('div', { className: 'sensencajo-empty-threads' }, fill(t('noThreads'), { id: project.id }))
          : project.threads.map((thread) => h(Thread, { key: thread.sessionId, thread, t })))
    }

    function Page({ t }) {
      const { data, error, loading, reload } = usePanelState()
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
        projects.map((project) => h(Project, { key: project.id, project, reload, t })))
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
