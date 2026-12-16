window.__ModuleLoader__.load({
  id: 'sensencajo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sensencajo'
    const EN = {
      title: 'Sensencajo',
      summary: '{projects} · {threads} · {working} working',
      projects: '{n} projects',
      projectsOne: '{n} project',
      threads: '{n} threads',
      threadsOne: '{n} thread',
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
      settings: 'Settings',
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
      globalSettings: 'Global settings',
      defaults: 'Defaults for new projects',
      defaultsHint: 'New projects copy these values; existing projects keep their own.',
      threadSummary: '{threads} · {working} working · {idle} idle',
      threadList: 'Threads',
      archived: 'Archived ({count})',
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
.sensencajo-icon-button { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px 0 8px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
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
.sensencajo-header { display: flex; align-items: center; gap: 8px; }
.sensencajo-toggle { display: flex; align-items: center; gap: 6px; width: 100%; padding: 8px 16px; border: 0; border-top: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.sensencajo-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sensencajo-toggle:focus-visible { outline: 2px solid var(--dsw-alias-border-selected); outline-offset: -2px; }
.sensencajo-toggle::before { content: '▸'; display: inline-block; transition: transform var(--ds-transition-duration, 0.15s); }
.sensencajo-toggle[aria-expanded="true"]::before { transform: rotate(90deg); }
@media (prefers-reduced-motion: reduce) { .sensencajo-toggle::before { transition: none; } }
`

    const fill = (template, vars) => String(template).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
    /** `{n} <noun>` from `key` or `keyOne`; the locale service has no plural rules, so the page language picks. */
    const plural = (t, key, n) => {
      const one = new Intl.PluralRules(globalThis.document?.documentElement?.lang || 'en').select(n) === 'one'
      return fill(t(one ? `${key}One` : key), { n })
    }
    const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n))

    function Icon(props) {
      const size = props?.size ?? 16
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' },
        h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2 }),
        h('path', { d: 'M5 6v4.5M5 8c0-1.5 1.5-2 3-2h3M5 8c2 0 4 0 6 2.5' }))
    }

    /** The host's settings-outline artwork (dsh-client-ui-primitives icons/artwork.ts). */
    function GearIcon() {
      return h('svg', { viewBox: '.5 .5 15 15', width: 16, height: 16, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 },
        h('path', { vectorEffect: 'non-scaling-stroke', d: 'M8 9.75C8.97 9.75 9.75 8.97 9.75 8C9.75 7.03 8.97 6.25 8 6.25C7.03 6.25 6.25 7.03 6.25 8C6.25 8.97 7.03 9.75 8 9.75Z' }),
        h('path', {
          vectorEffect: 'non-scaling-stroke', strokeMiterlimit: 10,
          d: 'M13.01 7.79C12.95 7.89 12.92 7.94 12.92 8C12.92 8.05 12.95 8.1 13.01 8.21L13.98 9.83C14.05 9.93 14.08 9.98 14.08 10.04C14.08 10.09 14.05 10.14 13.98 10.24L13 11.88C12.95 11.97 12.92 12.02 12.87 12.05C12.83 12.07 12.77 12.07 12.66 12.07H10.67C10.56 12.07 10.5 12.07 10.46 12.1C10.41 12.12 10.38 12.17 10.33 12.27L9.34 13.91C9.28 14.01 9.25 14.06 9.21 14.08C9.16 14.11 9.11 14.11 9 14.11H7C6.89 14.11 6.84 14.11 6.79 14.08C6.75 14.06 6.72 14.01 6.66 13.91L5.67 12.27C5.62 12.17 5.59 12.12 5.54 12.1C5.5 12.07 5.44 12.07 5.33 12.07H3.34C3.23 12.07 3.17 12.07 3.13 12.05C3.08 12.02 3.05 11.97 3 11.88L2.02 10.24C1.96 10.14 1.93 10.09 1.93 10.04C1.93 9.98 1.96 9.93 2.02 9.83L2.99 8.21C3.05 8.1 3.08 8.05 3.08 8C3.08 7.94 3.05 7.89 2.99 7.79L2.02 6.17C1.96 6.07 1.93 6.02 1.93 5.96C1.93 5.91 1.96 5.86 2.02 5.76L3 4.12C3.05 4.03 3.08 3.98 3.13 3.95C3.17 3.93 3.23 3.93 3.34 3.93H5.33C5.44 3.93 5.5 3.93 5.54 3.9C5.59 3.88 5.62 3.83 5.67 3.73L6.66 2.09C6.72 1.99 6.75 1.94 6.79 1.92C6.84 1.89 6.89 1.89 7 1.89H9C9.11 1.89 9.16 1.89 9.21 1.92C9.25 1.94 9.28 1.99 9.34 2.09L10.33 3.73C10.38 3.83 10.41 3.88 10.46 3.9C10.5 3.93 10.56 3.93 10.67 3.93H12.66C12.77 3.93 12.83 3.93 12.87 3.95C12.92 3.98 12.95 4.03 13 4.12L13.98 5.76C14.05 5.86 14.08 5.91 14.08 5.96C14.08 6.02 14.05 6.07 13.98 6.17L13.01 7.79Z',
        }))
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

    /** The model catalog and preset list for the dropdowns; each is { error } when its route fails. */
    function useChoices() {
      const [models, setModels] = React.useState(undefined)
      const [presets, setPresets] = React.useState(undefined)
      React.useEffect(() => {
        getJson('/sensencajo/models').then(setModels, (e) => setModels({ error: String(e?.message ?? e) }))
        getJson('/sensencajo/presets').then(setPresets, (e) => setPresets({ error: String(e?.message ?? e) }))
      }, [])
      return { models, presets }
    }

    /** POST `body(changes)` to `url`: closes on success, stays open on a failure or a warning so the reason is seen. */
    function useSave(url, onSaved, onClose) {
      const [saving, setSaving] = React.useState(false)
      const [error, setError] = React.useState(undefined)
      const save = async (changes, body) => {
        if (Object.keys(changes).length === 0) return onClose()
        setSaving(true)
        setError(undefined)
        try {
          const response = await fetch(url, {
            method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
          })
          const reply = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(reply.error ?? `HTTP ${response.status}`)
          onSaved()
          if (reply.warning !== undefined) {
            setError({ warning: reply.warning })
            setSaving(false)
            return
          }
          onClose()
        } catch (e) {
          setError(String(e?.message ?? e))
          setSaving(false)
        }
      }
      return { saving, error, save }
    }

    function Footer({ saving, error, onClose, onSave, t }) {
      return [
        error && h('div', { key: 'error', className: 'sensencajo-error', role: 'alert' },
          error.warning === undefined ? fill(t('saveFailed'), { reason: error }) : fill(t('savedWithWarning'), { warning: error.warning })),
        h('div', { key: 'actions', className: 'sensencajo-actions' },
          h('button', { type: 'button', className: 'sensencajo-button', onClick: onClose }, t('cancel')),
          h('button', { type: 'button', className: 'sensencajo-button', 'data-primary': '', disabled: saving, onClick: onSave }, saving ? t('saving') : t('save'))),
      ]
    }

    function SettingsModal({ project: polled, onClose, onSaved, t }) {
      // The project as the modal opened: a later poll must not turn an edit made elsewhere into a change of ours.
      const [project] = React.useState(polled)
      const { models, presets } = useChoices()
      const [form, setForm] = React.useState(() => ({
        threadModel: project.threadModel, coordinatorModel: project.coordinatorModel, preset: project.preset, memory: project.memory, dirs: project.dirs, newDir: '',
      }))
      const { saving, error, save } = useSave('/sensencajo/project', onSaved, onClose)
      const set = (patch) => setForm((previous) => ({ ...previous, ...patch }))
      const addDir = () => {
        const dir = form.newDir.trim()
        if (dir !== '' && !form.dirs.includes(dir)) set({ dirs: [...form.dirs, dir], newDir: '' })
      }
      const onSave = () => {
        const changes = changesOf(project, form)
        return save(changes, { id: project.id, changes })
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
        h(Footer, { saving, error, onClose, onSave, t }))
    }

    /** The values new projects copy; existing projects keep theirs. */
    function DefaultsModal({ defaults: polled, onClose, onSaved, t }) {
      const [defaults] = React.useState(polled)
      const { models, presets } = useChoices()
      const [form, setForm] = React.useState(() => ({ ...defaults }))
      const { saving, error, save } = useSave('/sensencajo/defaults', onSaved, onClose)
      const set = (patch) => setForm((previous) => ({ ...previous, ...patch }))
      const onSave = () => {
        const changes = Object.fromEntries(Object.entries(form).filter(([key, value]) =>
          (key === 'defaultPreset' ? value !== defaults[key] : !sameModel(value, defaults[key]))))
        return save(changes, { changes })
      }
      return h(Modal, { titleId: 'sensencajo-defaults', title: t('defaults'), onClose },
        h('span', { className: 'sensencajo-hint' }, t('defaultsHint')),
        h(ModelField, { label: t('threadModel'), value: form.defaultThreadModel, models, onChange: (defaultThreadModel) => set({ defaultThreadModel }), t }),
        h(ModelField, { label: t('coordinatorModel'), value: form.defaultCoordinatorModel, models, onChange: (defaultCoordinatorModel) => set({ defaultCoordinatorModel }), t }),
        h(PresetField, { value: form.defaultPreset, presets, onChange: (defaultPreset) => set({ defaultPreset }), t }),
        h(Footer, { saving, error, onClose, onSave, t }))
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

    const ARCHIVED = new Set(['resolved', 'archived'])

    /** A button that shows or hides the list after it; collapsed until clicked. */
    function Collapsible({ label, children }) {
      const [open, setOpen] = React.useState(false)
      return [
        h('button', { key: 'toggle', type: 'button', className: 'sensencajo-toggle', 'aria-expanded': String(open), onClick: () => setOpen(!open) }, label),
        open && h('div', { key: 'list' }, children),
      ]
    }

    function Project({ project, reload, t }) {
      const [editing, setEditing] = React.useState(false)
      // Resolved and archived threads (spec 0004 sets these states) stay out of the counts and the main list.
      const archived = project.threads.filter((thread) => ARCHIVED.has(thread.state))
      const threads = project.threads.filter((thread) => !ARCHIVED.has(thread.state))
      const working = threads.filter((thread) => thread.state === 'working').length
      return h('section', { className: 'sensencajo-project' },
        h('div', { className: 'sensencajo-project-head' },
          h('span', { className: 'sensencajo-project-name' }, project.name),
          h('span', { className: 'sensencajo-caption' }, project.dirs.join(', ')),
          h('span', { className: 'sensencajo-chip' }, project.preset ? fill(t('preset'), { value: project.preset }) : t('presetDefault')),
          h('span', { className: 'sensencajo-chip' }, project.model ?? t('modelInherit')),
          h('span', { className: 'sensencajo-caption' }, fill(t('threadSummary'), { threads: plural(t, 'threads', threads.length), working, idle: threads.length - working })),
          h('button', {
            type: 'button', className: 'sensencajo-icon-button', 'aria-label': fill(t('settingsOf'), { name: project.name }),
            'aria-haspopup': 'dialog', onClick: () => setEditing(true),
          }, h(GearIcon), t('settings'))),
        editing && h(SettingsModal, { project, onClose: () => setEditing(false), onSaved: reload, t }),
        project.coordinator
          ? h(Thread, { thread: { ...project.coordinator, task: t('coordinator') }, t })
          : h('div', { className: 'sensencajo-empty-threads' }, fill(t('noCoordinator'), { id: project.id })),
        threads.length === 0
          ? h('div', { className: 'sensencajo-empty-threads' }, fill(t('noThreads'), { id: project.id }))
          : h(Collapsible, { label: t('threadList') },
            threads.map((thread) => h(Thread, { key: thread.sessionId, thread, t }))),
        archived.length > 0 && h(Collapsible, { label: fill(t('archived'), { count: archived.length }) },
          archived.map((thread) => h(Thread, { key: thread.sessionId, thread, t }))))
    }

    function Page({ t }) {
      const { data, error, loading, reload } = usePanelState()
      const [editingDefaults, setEditingDefaults] = React.useState(false)
      const projects = data?.projects ?? []
      const threads = projects.flatMap((p) => p.threads).filter((thread) => !ARCHIVED.has(thread.state))
      return h('div', { className: 'sensencajo-page' },
        h('style', null, CSS),
        h('div', { className: 'sensencajo-header' },
          h('h1', null, t('title')),
          data && h('button', {
            type: 'button', className: 'sensencajo-icon-button', 'aria-haspopup': 'dialog', onClick: () => setEditingDefaults(true),
          }, h(GearIcon), t('globalSettings'))),
        editingDefaults && h(DefaultsModal, { defaults: data.defaults, onClose: () => setEditingDefaults(false), onSaved: reload, t }),
        data && h('div', { className: 'sensencajo-caption' }, fill(t('summary'), {
          projects: plural(t, 'projects', projects.length), threads: plural(t, 'threads', threads.length), working: threads.filter((x) => x.state === 'working').length,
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
