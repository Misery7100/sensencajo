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
      empty: 'No projects yet. Add one with Add project.',
      noThreads: 'No open threads. Start one with New thread.',
      coordinator: 'Coordinator',
      noCoordinator: 'No coordinator: thread results are not reported.',
      startCoordinator: 'Start coordinator',
      startCoordinatorOf: 'Start a coordinator for {name}',
      startFailed: 'Not started: {reason}',
      loadFailed: 'Could not load projects: {reason}',
      loading: 'Loading…',
      working: 'working',
      idle: 'idle',
      notLoaded: 'Not loaded',
      copyId: 'Copy ID',
      copyIdOf: 'Copy the session ID of {task}',
      copied: 'Copied',
      copyFailed: 'Copy failed',
      resolved: 'resolved',
      archived: 'archived',
      checkPassed: 'Check passed',
      checkFailed: 'Check failed',
      reviewOwed: 'review owed',
      reviewedBroken: 'reviewed: {broken} broken',
      reviewedAllHeld: 'reviewed: all held',
      statsThreads: '{n} threads',
      statsFirstTry: '{passed} of {done} done passed first try',
      statsCriteria: 'criteria named {named}/{total}',
      statsReviews: '{n} reviews: {broken} broken',
      statsEscalations: '{n} escalations',
      statsMemory: '{n} memory rewrites: {retired} lines retired',
      worktreeKept: 'worktree kept',
      resolve: 'Resolve',
      resolveOf: 'Resolve {task}',
      resolveFailed: 'Not resolved: {reason}',
      pause: 'Pause',
      resume: 'Resume',
      pauseOf: 'Pause {name}',
      resumeOf: 'Resume {name}',
      pauseFailed: 'Not paused: {reason}',
      resumeFailed: 'Not resumed: {reason}',
      rollover: 'Roll over',
      rolloverOf: 'Roll over the coordinator of {name}',
      rollingOver: 'Rolling over…',
      rolloverFailed: 'Not rolled over: {reason}',
      pausedSince: 'Paused since {time} UTC',
      pausedSinceWhy: 'Paused since {time} UTC ({reason})',
      queuedLine: 'Queued: {task} — starts {time} UTC, {model} at {factor}×',
      queuedUnchecked: 'Queued: {task} — start not checked yet',
      cancelQueuedOf: 'Cancel queued {task}',
      cancelFailed: 'Not cancelled: {reason}',
      archive: 'Archive',
      archiveOf: 'Archive {task}',
      archiveTitle: 'Archive thread',
      archiveConfirm: 'Archive {task}? Its worktree is removed if it has no uncommitted changes; the branch {branch} is kept. Ignored files in the worktree, such as node_modules or .env, are deleted with it.',
      archiving: 'Archiving…',
      stopAndArchive: 'Stop and archive',
      done: 'Close',
      newThread: 'New thread',
      newThreadIn: 'New thread in {name}',
      dirLabel: 'Directory',
      taskLabel: 'Task',
      taskPlaceholder: 'What should this thread do?',
      start: 'Start',
      starting: 'Starting…',
      addProject: 'Add project',
      addProjectHint: 'A new project copies the defaults in Settings › Sensencajo.',
      nameLabel: 'Name',
      add: 'Add',
      adding: 'Adding…',
      metaFolders: 'Folders',
      metaPreset: 'Preset',
      metaModel: 'Model',
      metaUsage: 'Used',
      usageFigure: '{total} tokens · {share}% cached',
      usageWithCost: '{figure} · {cost}',
      unpriced: 'No price for {models}',
      pricesTitle: 'Prices',
      pricesHint: 'USD per 1M tokens, for the usage figures in the panel. A cache write costs a cache miss; the multiplier applies inside the hours.',
      noPrices: 'No prices yet: the panel shows tokens only.',
      priceSummary: '${hit} hit · ${miss} miss · ${output} out',
      priceWindow: '{summary} · ×{factor} {hours}',
      priceHours: 'Hours (UTC)',
      priceHoursHint: 'Days, then time ranges; a range may cross midnight. For example Mon-Fri 01:00-04:00, 06:00-10:00 or 22:00-08:00. Empty: no window.',
      editPrice: 'Edit',
      editPriceOf: 'Edit the price of {name}',
      priceDialog: 'Price of a model',
      priceModel: 'Model',
      priceChoose: 'Choose a model',
      priceHit: 'Cache hit',
      priceMiss: 'Cache miss',
      priceOutput: 'Output',
      pricePeak: '× inside the hours',
      addPrice: 'Add price',
      removePrice: 'Remove',
      removePriceOf: 'Remove the price of {name}',
      metaDefault: 'default',
      settings: 'Settings',
      settingsOf: 'Settings for {name}',
      close: 'Close',
      models: 'Models',
      projectGroup: 'Project',
      threadModel: 'Thread model',
      coordinatorModel: 'Coordinator model',
      inheritModel: 'Default model',
      presetLabel: 'Thread preset',
      coordinatorPresetLabel: 'Coordinator preset',
      coordinatorPresetLocked: 'The running coordinator keeps the preset it started with.',
      inheritPreset: 'Default preset',
      memoryPath: 'Memory file',
      rulesLabel: 'Standing rules',
      rulesHint: 'Every new session in this project receives these before its memory. Only you write them; leave empty for none.',
      projectFolder: 'Project folder',
      projectFolderHint: 'Its DSH workspace holds the project\'s coordinator and threads.',
      memoryHint: 'A relative path is kept in this project\'s sensencajo data folder.',
      dirsLabel: 'Directories',
      alertsTitle: 'Alerts',
      escalatedTo: 'escalated to {branch}',
      escalatedFrom: 'escalated from {branch}',
      ladderTitle: 'Escalation ladder',
      ladderHint: 'When a thread fails, the coordinator restarts its task on the next rung. Empty: the coordinator names the model itself.',
      noRungs: 'No rungs',
      rungDefault: 'default',
      rungUp: 'Up',
      rungDown: 'Down',
      rungRemove: 'Remove',
      rungUpOf: 'Move {name} up',
      rungDownOf: 'Move {name} down',
      rungRemoveOf: 'Remove {name}',
      addRung: 'Add rung',
      rungDialog: 'Add a rung',
      rungModel: 'Model',
      rungEffort: 'Effort',
      effortDefault: 'Default',
      effortOf: '{label} effort',
      effortInherited: "Follows DSH's default model and its effort",
      runawayLabel: 'Runaway alert (USD)',
      runawayHint: 'Tell a thread\'s coordinator once when the thread spends more than this without reporting. 0 turns it off.',
      budgetLabel: 'Budget',
      budgetHint: 'Spend of the coordinator and all threads, priced with Settings › Sensencajo › Prices. At the cap the coordinator can start no new threads.',
      budgetDaily: 'Daily budget (USD)',
      budgetWeekly: 'Weekly budget (USD)',
      budgetNone: 'None',
      threadsPerDay: 'Threads per day',
      pauseAtBudget: 'Pause when a budget is reached',
      stepsLabel: 'Steps per turn',
      stepsHint: 'Stop a thread\'s turn after this many model calls; it goes on when its coordinator messages it. 0 for no limit.',
      rolloverLabel: 'Roll over at (tokens)',
      rolloverHint: 'Start a fresh coordinator session once its context passes this many tokens and it has been idle 30 minutes. 0 for never.',
      contextHigh: 'Past the Roll over at threshold in Settings › Sensencajo',
      spendToday: 'Today {spent} of {budget}',
      spendWeek: 'week {spent} of {budget}',
      spendUnpriced: 'No price for {models}: not counted',
      checksLabel: 'Checks',
      checksHint: 'Runs in a thread\'s worktree when the thread reports done. It must exit 0.',
      checkPlaceholder: 'npm test',
      dirPlaceholder: '/absolute/path/to/repository',
      addDir: 'Add',
      browse: 'Browse…',
      pickFailed: 'Folder picker failed: {reason}',
      remove: 'Remove',
      removeDir: 'Remove {dir}',
      modelText: 'provider/model, empty for the default model',
      catalogUnavailable: 'Model list unavailable ({reason}); type provider/model.',
      presetsUnavailable: 'Preset list unavailable ({reason}); type a preset id.',
      notInList: '{value} (not listed)',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved.',
      cancel: 'Cancel',
      saveFailed: 'Not saved: {reason}',
      savedWithWarning: 'Saved, but {warning}.',
      defaults: 'Defaults for new projects',
      defaultsHint: 'New projects copy these values; existing projects keep their own.',
      threadSummary: 'open {open}/{cap} · {working} working · {idle} idle',
      threadList: 'Threads',
      resolvedList: 'Resolved ({count})',
      keptList: 'Kept worktrees ({count})',
      archivedProjects: 'Archived projects ({count})',
      archiveProject: 'Archive project',
      unarchiveProject: 'Unarchive project',
      unarchive: 'Unarchive',
      unarchiveOf: 'Unarchive {name}',
      unarchiveFailed: 'Not unarchived: {reason}',
      archiveProjectTitle: 'Archive {name}',
      archiveProjectConfirm: 'Archive {name}? Its {sessions} are archived in DSH, which removes clean worktrees and keeps every branch. New threads are refused until you unarchive it.',
      sessions: '{n} sessions',
      sessionsOne: '{n} session',
      deleteProject: 'Delete project',
      deleteProjectTitle: 'Delete {name}',
      deleteProjectConfirm: 'Delete {name}? Its sessions, worktrees, branches, memory file and DSH workspaces are kept; only sensencajo forgets the project.',
      delete: 'Delete',
      deleting: 'Deleting…',
    }

    // Controls copy their host primitive (@deepseek-ai/dsh-client-ui-primitives/src/client), named under sensencajo-
    // and reading only --dsw-* tokens; no Harness Client package is loaded (0001 row 5).
    const CSS = `
.sensencajo-page { height: 100%; overflow: auto; padding: 24px 32px; box-sizing: border-box; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-size: 14px; }
.sensencajo-page h1 { font-size: 20px; font-weight: 600; margin: 0 0 4px; }
.sensencajo-caption { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.sensencajo-note { color: var(--dsw-alias-label-secondary); margin: 16px 0; }
.sensencajo-error { color: var(--dsw-alias-state-error-primary); margin: 16px 0; }
.sensencajo-project { margin-top: 20px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.sensencajo-header { display: flex; align-items: center; gap: 8px; }
.sensencajo-header > .sensencajo-button { margin-left: auto; }
.sensencajo-project-head { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px 10px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sensencajo-head-line { display: flex; align-items: center; gap: 12px; min-width: 0; }
.sensencajo-head-line > .sensencajo-caption { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensencajo-project-name { flex: none; max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.sensencajo-meta { display: flex; flex-wrap: wrap; gap: 2px 12px; min-width: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.sensencajo-meta-label { margin-right: 4px; color: var(--dsw-alias-label-tertiary); }
.sensencajo-thread { display: flex; align-items: center; gap: 4px; padding-right: 12px; }
.sensencajo-thread + .sensencajo-thread { border-top: 0.5px solid var(--dsw-alias-border-l1); }
@media (hover: hover) { .sensencajo-thread:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.sensencajo-thread-open { flex: 1; min-width: 0; display: grid; grid-template-columns: 8px minmax(0, 1fr); gap: 2px 10px; align-items: center; padding: 10px 0 10px 16px; border: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; text-align: left; cursor: pointer; }
.sensencajo-thread-open:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: -2px; }
.sensencajo-thread-open > .sensencajo-meta { grid-column: 2; color: var(--dsw-alias-label-tertiary); }
.sensencajo-thread > .sensencajo-button { opacity: 0; }
.sensencajo-thread:hover > .sensencajo-button, .sensencajo-thread:focus-within > .sensencajo-button { opacity: 1; }
@media (hover: none) { .sensencajo-thread > .sensencajo-button { opacity: 1; } }
.sensencajo-task { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensencajo-queued > .sensencajo-task { flex: 1; min-width: 0; padding: 10px 0 10px 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.sensencajo-state { color: var(--dsw-alias-label-secondary); }
.sensencajo-state[data-state="working"] { color: var(--dsw-alias-state-business-primary); }
.sensencajo-check { color: var(--dsw-alias-label-secondary); }
.sensencajo-check[data-passed="false"] { color: var(--dsw-alias-state-error-primary); }
.sensencajo-review { color: var(--dsw-alias-label-secondary); }
.sensencajo-review[data-attention="true"], .sensencajo-paused[data-attention="true"] { color: var(--dsw-alias-state-error-primary); }
.sensencajo-dot { box-sizing: border-box; width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-label-tertiary); }
.sensencajo-dot[data-state="working"] { background: var(--dsw-alias-state-business-primary); animation: sensencajo-pulse 1.6s ease-in-out infinite; }
.sensencajo-dot[data-live="false"] { background: transparent; border: 1.5px solid var(--dsw-alias-label-tertiary); }
@keyframes sensencajo-pulse { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .sensencajo-dot[data-state="working"] { animation: none; } }
.sensencajo-thread > .sensencajo-failed { margin: 0 8px; font-size: 12px; }
.sensencajo-empty-threads { padding: 10px 16px; color: var(--dsw-alias-label-tertiary); font-size: 13px; }
.sensencajo-stats { padding: 8px 16px; }
.sensencajo-no-coordinator { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.sensencajo-toggle { display: flex; align-items: center; gap: 6px; width: 100%; padding: 8px 16px; border: 0; border-top: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.sensencajo-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sensencajo-toggle::before { content: '▸'; display: inline-block; transition: transform 0.15s; }
.sensencajo-toggle[aria-expanded="true"]::before { transform: rotate(90deg); }
@media (prefers-reduced-motion: reduce) { .sensencajo-toggle::before { transition: none; } }

/* Button.module.css */
.sensencajo-button { box-sizing: border-box; display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 4px; height: 36px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-md); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; white-space: nowrap; cursor: pointer; }
.sensencajo-button[data-size="sm"] { height: 28px; padding: 0 10px; border-radius: var(--dsw-radius-sm); font-size: 12px; line-height: 18px; }
.sensencajo-button[data-variant="primary"] { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.sensencajo-button[data-variant="outline"] { box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l3); }
.sensencajo-button:disabled { cursor: not-allowed; opacity: 0.4; }
@media (hover: hover) {
  .sensencajo-button[data-variant="primary"]:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
  .sensencajo-button:not([data-variant="primary"]):hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.sensencajo-button[data-variant="ghost"]:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
.sensencajo-button:focus-visible, .sensencajo-selector:focus-visible, .sensencajo-modal-close:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.sensencajo-toggle:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: -2px; }

/* settings-form/fields.module.css .input */
.sensencajo-input { box-sizing: border-box; width: 240px; min-width: 0; height: 34px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.5; }
.sensencajo-input[data-grow] { flex: 1; width: auto; }
textarea.sensencajo-input { width: 100%; height: auto; min-height: 96px; padding: 8px 12px; resize: vertical; }
.sensencajo-srow[data-column] { flex-direction: column; align-items: stretch; }
.sensencajo-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.sensencajo-input:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary); }

/* Modal.module.css */
.sensencajo-modal-root { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 24px; }
.sensencajo-modal-mask { position: absolute; inset: 0; backdrop-filter: var(--dsw-mask-blur); }
.sensencajo-modal-mask::after { content: ''; position: absolute; inset: 0; background: var(--dsw-alias-bg-mask-1); }
.sensencajo-modal { box-sizing: border-box; position: relative; z-index: 1; display: flex; flex-direction: column; gap: 20px; width: min(560px, 100%); max-height: 100%; padding: 0 0 24px; overflow: hidden; border-radius: var(--dsw-radius-panel); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-elevation-prominent); animation: sensencajo-enter 0.15s ease-in-out; }
@keyframes sensencajo-enter { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .sensencajo-modal { animation: none; } }
.sensencajo-modal-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 22px 24px 0; }
.sensencajo-modal-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
.sensencajo-modal-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
@media (hover: hover) { .sensencajo-modal-close:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.sensencajo-modal-body { display: flex; flex-direction: column; gap: 20px; min-height: 0; overflow: auto; padding: 0 24px; }
.sensencajo-modal-footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 0 24px; }
.sensencajo-modal-footer > .sensencajo-failed { flex: 1; }
.sensencajo-footer-start { display: flex; gap: 8px; margin-right: auto; }
/* Destructive actions: dsh-client-ui-connectors CustomServers.module.css (.danger, .dangerButton). */
.sensencajo-button[data-danger] { color: var(--dsw-alias-state-error-primary); --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); }
.sensencajo-button[data-danger][data-variant="outline"] { box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent); }
.sensencajo-button[data-danger][data-variant="primary"] { --dsw-alias-button-primary-fill: var(--dsw-alias-state-error-primary); --dsw-alias-button-primary-hover: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-label-primary-foreground); }

/* Settings pages: GeneralSection.module.css (section, group, card) and PermissionRow.module.css (row). */
.sensencajo-section { display: flex; flex-direction: column; gap: 28px; width: 100%; min-width: 0; padding: 8px 0; color: var(--dsw-alias-label-primary); }
.sensencajo-section-title { margin: 0 0 -4px; font-size: 18px; line-height: 28px; font-weight: 500; }
.sensencajo-group { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.sensencajo-group-title { margin: 0; font-size: 13px; line-height: 22px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.sensencajo-card { min-width: 0; padding: 0 16px; border: 0.5px solid var(--dsw-alias-settings-card-stroke); border-radius: var(--dsw-radius-xl); background: var(--dsw-alias-settings-card-fill); }
.sensencajo-srow { display: flex; align-items: center; gap: 8px; padding: 16px 0; }
.sensencajo-srow + .sensencajo-srow { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.sensencajo-price-add { padding: 12px 0; }
.sensencajo-srow-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding-right: 16px; }
.sensencajo-srow-title { font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.sensencajo-srow-desc, .sensencajo-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.sensencajo-footer { display: flex; align-items: center; gap: 8px; }
.sensencajo-spend[data-level="soft"], .sensencajo-context[data-level="soft"] { color: var(--dsw-alias-state-warn-primary); }
.sensencajo-spend[data-level="cap"] { color: var(--dsw-alias-state-error-primary); }
.sensencajo-failed { margin: 0; min-width: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }

/* PermissionRow.module.css .selector, opening Menu.module.css .list and .item */
.sensencajo-selector { display: inline-flex; flex: none; align-items: center; gap: 12px; max-width: 280px; height: 36px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; cursor: pointer; }
.sensencajo-selector > span, .sensencajo-menu-item > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
.sensencajo-selector > svg, .sensencajo-menu-item > svg { flex: none; }
@media (hover: hover) { .sensencajo-selector:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.sensencajo-menu { position: fixed; z-index: 1100; box-sizing: border-box; display: flex; flex-direction: column; min-width: 144px; max-width: min(360px, calc(100vw - 24px)); overflow: auto; padding: 4px; border-radius: var(--dsw-radius-lg); background: var(--dsw-menu-surface-fill); backdrop-filter: var(--dsw-menu-backdrop-filter); box-shadow: var(--dsw-elevation-prominent); }
.sensencajo-menu-item { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 34px; padding: 6px 8px; border: none; border-radius: var(--dsw-radius-md); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }
.sensencajo-menu-item:focus-visible { outline: none; background: var(--dsw-alias-interactive-bg-hover); }
@media (hover: hover) { .sensencajo-menu-item:hover { background: var(--dsw-alias-interactive-bg-hover); } }
`

    const fill = (template, vars) => String(template).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
    /** `{n} <noun>` from `key` or `keyOne`; the locale service has no plural rules, so the page language picks. */
    const plural = (t, key, n) => {
      const one = new Intl.PluralRules(globalThis.document?.documentElement?.lang || 'en').select(n) === 'one'
      return fill(t(one ? `${key}One` : key), { n })
    }
    const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n))
    /**
     * What a session or project has spent so far: tokens in k or M and the cached share, then the cost once every model
     * is priced, else a title naming the unpriced ones (0006 rows 6, 9). Undefined until it spent anything.
     */
    const usageNode = (usage, t) => {
      if (usage === undefined) return undefined
      // From 999,500 on, k would round to '1000k'.
      const total = usage.total >= 999500 ? `${(usage.total / 1e6).toFixed(usage.total >= 1e7 ? 0 : 1)}M` : compact(usage.total)
      const figure = fill(t('usageFigure'), { total, share: usage.cachedShare })
      const cost = usage.cost === undefined ? undefined : usage.cost > 0 && usage.cost < 0.01 ? '<$0.01' : `$${usage.cost.toFixed(2)}`
      return h('span', { key: 'usage', title: usage.unpriced === undefined ? undefined : fill(t('unpriced'), { models: usage.unpriced.join(', ') }) },
        cost === undefined ? figure : fill(t('usageWithCost'), { figure, cost }))
    }
    /** A component's children as separate arguments, so React checks no keys it would not check in JSX. */
    const kids = (children) => [].concat(children ?? [])

    function Icon(props) {
      const size = props?.size ?? 16
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' },
        h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2 }),
        h('path', { d: 'M5 6v4.5M5 8c0-1.5 1.5-2 3-2h3M5 8c2 0 4 0 6 2.5' }))
    }

    // Host artwork from dsh-client-ui-primitives icons/artwork.ts.
    const outline = (viewBox, size, ...d) => h('svg', { viewBox, width: size, height: size, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 },
      d.map((path) => h('path', { key: path, vectorEffect: 'non-scaling-stroke', d: path })))
    const CloseIcon = () => outline('0 0 16 16', 14, 'M2.5 2.5L13.5 13.5', 'M13.5 2.5L2.5 13.5')
    const ChevronIcon = () => outline('1 1 14 14', 14, 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6')
    const CheckIcon = () => outline('0 0 16 16', 14, 'M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4')
    // DSH's folder-open-outline artwork (dsh-client-ui-primitives icons/artwork.ts).
    const FolderIcon = () => outline('0 0 16 16', 14,
      'M12.3994 13.5986H2.04956C1.49728 13.5986 1.04956 13.1509 1.04956 12.5986V3.40137C1.04956 2.84908 1.49728 2.40137 2.04956 2.40137H4.76632C5.01016 2.40137 5.24561 2.49046 5.42836 2.6519L6.94088 3.98799C7.12364 4.14943 7.35908 4.23852 7.60293 4.23852H12.3994C12.9517 4.23852 13.3994 4.68624 13.3994 5.23852V7.16991',
      'M2.55911 7.93683C2.67584 7.49906 3.07229 7.19446 3.52536 7.19446H13.6491C14.3061 7.19446 14.7846 7.81725 14.6153 8.45209L13.4411 12.856C13.3244 13.2938 12.9279 13.5984 12.4748 13.5984H2.35113C1.69411 13.5984 1.21562 12.9756 1.38489 12.3407L2.55911 7.93683Z')
    /** DSH's renderFactorySlot, which every slot component receives; Page provides it so DirsGroup can open DSH's folder picker (0014 row 3). */
    const FactoryContext = React.createContext(undefined)
    const GearIcon = () => outline('.5 .5 15 15', 16,
      'M8 9.75C8.97 9.75 9.75 8.97 9.75 8C9.75 7.03 8.97 6.25 8 6.25C7.03 6.25 6.25 7.03 6.25 8C6.25 8.97 7.03 9.75 8 9.75Z',
      'M13.01 7.79C12.95 7.89 12.92 7.94 12.92 8C12.92 8.05 12.95 8.1 13.01 8.21L13.98 9.83C14.05 9.93 14.08 9.98 14.08 10.04C14.08 10.09 14.05 10.14 13.98 10.24L13 11.88C12.95 11.97 12.92 12.02 12.87 12.05C12.83 12.07 12.77 12.07 12.66 12.07H10.67C10.56 12.07 10.5 12.07 10.46 12.1C10.41 12.12 10.38 12.17 10.33 12.27L9.34 13.91C9.28 14.01 9.25 14.06 9.21 14.08C9.16 14.11 9.11 14.11 9 14.11H7C6.89 14.11 6.84 14.11 6.79 14.08C6.75 14.06 6.72 14.01 6.66 13.91L5.67 12.27C5.62 12.17 5.59 12.12 5.54 12.1C5.5 12.07 5.44 12.07 5.33 12.07H3.34C3.23 12.07 3.17 12.07 3.13 12.05C3.08 12.02 3.05 11.97 3 11.88L2.02 10.24C1.96 10.14 1.93 10.09 1.93 10.04C1.93 9.98 1.96 9.93 2.02 9.83L2.99 8.21C3.05 8.1 3.08 8.05 3.08 8C3.08 7.94 3.05 7.89 2.99 7.79L2.02 6.17C1.96 6.07 1.93 6.02 1.93 5.96C1.93 5.91 1.96 5.86 2.02 5.76L3 4.12C3.05 4.03 3.08 3.98 3.13 3.95C3.17 3.93 3.23 3.93 3.34 3.93H5.33C5.44 3.93 5.5 3.93 5.54 3.9C5.59 3.88 5.62 3.83 5.67 3.73L6.66 2.09C6.72 1.99 6.75 1.94 6.79 1.92C6.84 1.89 6.89 1.89 7 1.89H9C9.11 1.89 9.16 1.89 9.21 1.92C9.25 1.94 9.28 1.99 9.34 2.09L10.33 3.73C10.38 3.83 10.41 3.88 10.46 3.9C10.5 3.93 10.56 3.93 10.67 3.93H12.66C12.77 3.93 12.83 3.93 12.87 3.95C12.92 3.98 12.95 4.03 13 4.12L13.98 5.76C14.05 5.86 14.08 5.91 14.08 5.96C14.08 6.02 14.05 6.07 13.98 6.17L13.01 7.79Z')

    /** Button.tsx: variant primary, outline or ghost; size md or sm. */
    const Button = ({ variant = 'ghost', size, children, ...rest }) =>
      h('button', { type: 'button', className: 'sensencajo-button', 'data-variant': variant, 'data-size': size, ...rest }, ...kids(children))

    /** A settings row: the title and an optional hint on the left, the control on the right. */
    const Row = ({ title, hint, children }) => h('div', { className: 'sensencajo-srow' },
      h('div', { className: 'sensencajo-srow-text' },
        h('div', { className: 'sensencajo-srow-title' }, title),
        hint && h('p', { className: 'sensencajo-srow-desc' }, hint)),
      ...kids(children))

    /** A headed group of rows in a bordered card. */
    const Group = ({ title, hint, children }) => h('section', { className: 'sensencajo-group' },
      title && h('h3', { className: 'sensencajo-group-title' }, title),
      hint && h('p', { className: 'sensencajo-hint' }, hint),
      h('div', { className: 'sensencajo-card' }, ...kids(children)))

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

    const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), textarea:not([disabled])'

    /** Modal.tsx: title row with a close button, content, footer; focus moves in and back, Tab stays inside, Escape or the mask closes it. */
    function Modal({ title, onClose, footer, children, t }) {
      const dialog = React.useRef(null)
      React.useEffect(() => {
        const opener = document.activeElement
        dialog.current?.querySelector(`.sensencajo-modal-body :is(${FOCUSABLE})`)?.focus()
        return () => opener?.focus?.()
      }, [])
      const onKeyDown = (event) => {
        // A key from a dialog opened over this one (DSH's folder picker, portalled elsewhere) is that dialog's (0014 row 2).
        if (event.target && event.currentTarget?.contains && !event.currentTarget.contains(event.target)) return
        // As the host's modal layer: a plain Escape closes once (not on key repeat, not mid-composition) and is
        // prevented, so no document listener closes something else too.
        if (event.key === 'Escape' && !(event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent?.isComposing)) {
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) onClose()
          return
        }
        if (event.key !== 'Tab' || dialog.current === null) return
        const items = [...dialog.current.querySelectorAll(FOCUSABLE)]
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
      return h('div', { className: 'sensencajo-modal-root', role: 'presentation', onKeyDown },
        h('div', { className: 'sensencajo-modal-mask', 'aria-hidden': true, onClick: onClose }),
        h('div', { className: 'sensencajo-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, ref: dialog },
          h('div', { className: 'sensencajo-modal-header' },
            h('h2', { className: 'sensencajo-modal-title' }, title),
            h('button', { type: 'button', className: 'sensencajo-modal-close', 'aria-label': t('close'), onClick: onClose }, h(CloseIcon))),
          h('div', { className: 'sensencajo-modal-body' }, ...kids(children)),
          h('div', { className: 'sensencajo-modal-footer' }, ...kids(footer))))
    }

    /** Menu.tsx behind the host's pill selector: arrows, Home and End move, Enter or Tab picks, Escape or Shift+Tab closes back to the pill. */
    function Dropdown({ label, value, options, onChange, disabled = false }) {
      const [place, setPlace] = React.useState(null)
      const trigger = React.useRef(null)
      const list = React.useRef(null)
      const close = (refocus) => {
        setPlace(null)
        if (refocus) trigger.current?.focus()
      }
      const open = (event) => {
        // Fixed under the pill, right edges aligned: a dialog's or a settings page's scroll box cannot clip it.
        const rect = event.currentTarget.getBoundingClientRect()
        setPlace({ top: rect.bottom + 4, right: Math.max(12, window.innerWidth - rect.right), maxHeight: Math.max(120, window.innerHeight - rect.bottom - 16) })
      }
      const isOpen = place !== null
      React.useEffect(() => {
        if (!isOpen) return undefined
        ;(list.current?.querySelector('[aria-checked="true"]') ?? list.current?.querySelector('button'))?.focus()
        const away = (event) => { if (!list.current?.contains(event.target) && !trigger.current?.contains(event.target)) close(false) }
        const moved = (event) => { if (!list.current?.contains(event.target)) close(false) }
        document.addEventListener('mousedown', away, true)
        document.addEventListener('scroll', moved, true)
        window.addEventListener('resize', moved)
        return () => {
          document.removeEventListener('mousedown', away, true)
          document.removeEventListener('scroll', moved, true)
          window.removeEventListener('resize', moved)
        }
      }, [isOpen])
      const onMenuKey = (event) => {
        const items = [...list.current.querySelectorAll('[role="menuitemradio"]')]
        const at = items.indexOf(document.activeElement)
        const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key]
        if (to !== undefined) {
          event.preventDefault()
          items.at(to % items.length)?.focus()
        } else if ((event.key === 'Escape' && !event.shiftKey) || (event.key === 'Tab' && event.shiftKey)) {
          event.preventDefault()
          event.stopPropagation()
          close(true)
        } else if (event.key === 'Tab') {
          event.preventDefault()
          items[at]?.click()
        }
      }
      const current = options.find((option) => option.id === value)
      return [
        h('button', {
          key: 'pill', type: 'button', className: 'sensencajo-selector', ref: trigger, disabled,
          'aria-haspopup': 'menu', 'aria-expanded': String(isOpen), 'aria-label': `${label}: ${current?.label ?? ''}`, title: current?.title,
          onClick: (event) => (isOpen ? close(false) : open(event)),
        }, h('span', null, current?.label ?? ''), h(ChevronIcon)),
        isOpen && h('div', { key: 'menu', className: 'sensencajo-menu', role: 'menu', 'aria-label': label, ref: list, style: place, onKeyDown: onMenuKey },
          options.map((option) => h('button', {
            key: `option:${option.id}`, type: 'button', role: 'menuitemradio', 'aria-checked': String(option.id === value), tabIndex: -1, title: option.title,
            className: 'sensencajo-menu-item',
            onClick: () => {
              close(true)
              if (option.id !== value) onChange(option.id)
            },
          }, h('span', null, option.label), option.id === value && h(CheckIcon)))),
      ]
    }

    const modelKey = (selection) => (selection?.model ? JSON.stringify([selection.provider, selection.model]) : '')
    const parseModelKey = (key) => (key === '' ? { provider: '', model: '' } : (([provider, model]) => ({ provider, model }))(JSON.parse(key)))
    /** `provider/model` typed by hand; the provider is everything before the first slash. */
    const parseModelText = (text) => {
      const trimmed = text.trim()
      const slash = trimmed.indexOf('/')
      return trimmed === '' ? { provider: '', model: '' } : { provider: slash === -1 ? '' : trimmed.slice(0, slash), model: slash === -1 ? trimmed : trimmed.slice(slash + 1) }
    }

    /** A model row: a dropdown over the live catalog with an inherit option, or a text field when the catalog is unavailable. */
    /** With `effort`, an Effort select follows the model: Default, then that model's efforts (0020 rows 14, 15). */
    function ModelField({ label, value, models, onChange, effort = false, t }) {
      if (models?.error !== undefined) {
        return h(Row, { title: label, hint: fill(t('catalogUnavailable'), { reason: models.error }) },
          h('input', {
            className: 'sensencajo-input', 'aria-label': label, value: value.model ? `${value.provider}/${value.model}` : '', placeholder: t('modelText'),
            // No Effort select here: the stored effort goes along unchanged (0020 row 15).
            onChange: (event) => onChange({ ...parseModelText(event.target.value), effort: value.effort }),
          }))
      }
      const listed = Array.isArray(models) ? models : []
      const current = modelKey(value)
      const options = [{ id: '', label: t('inheritModel') }]
      if (current !== '' && !listed.some((m) => modelKey(m) === current)) options.push({ id: current, label: fill(t('notInList'), { value: `${value.provider} / ${value.model}` }) })
      for (const m of listed) options.push({ id: modelKey(m), label: `${m.provider} / ${m.model}` })
      // A new model starts on its default effort.
      const model = h(Row, { key: 'model', title: label }, h(Dropdown, { label, value: current, options, onChange: (key) => onChange({ ...parseModelKey(key), effort: '' }) }))
      if (!effort) return model
      const efforts = listed.find((m) => modelKey(m) === current)?.efforts ?? []
      const chosen = value.effort ?? ''
      const effortOptions = [{ id: '', label: t('effortDefault') }, ...efforts.map((id) => ({ id, label: id }))]
      if (chosen !== '' && !efforts.includes(chosen)) effortOptions.push({ id: chosen, label: fill(t('notInList'), { value: chosen }) })
      const effortLabel = fill(t('effortOf'), { label })
      return [model, h(Row, { key: 'effort', title: effortLabel, hint: current === '' ? t('effortInherited') : undefined },
        h(Dropdown, { label: effortLabel, value: chosen, options: effortOptions, disabled: current === '', onChange: (id) => onChange({ ...value, effort: id }) }))]
    }

    /** A preset dropdown, 'Default preset' first; `locked` (a hint) shows the value as text instead (0012 row 4). */
    function PresetField({ label, value, presets, onChange, locked, t }) {
      const listed = Array.isArray(presets) ? presets : []
      if (locked !== undefined) {
        return h(Row, { title: label, hint: locked }, h('span', null, value === '' ? t('inheritPreset') : listed.find((p) => p.id === value)?.name ?? value))
      }
      if (presets?.error !== undefined) {
        return h(Row, { title: label, hint: fill(t('presetsUnavailable'), { reason: presets.error }) },
          h('input', { className: 'sensencajo-input', 'aria-label': label, value, onChange: (event) => onChange(event.target.value.trim()) }))
      }
      const options = [{ id: '', label: t('inheritPreset') }]
      if (value !== '' && !listed.some((p) => p.id === value)) options.push({ id: value, label: fill(t('notInList'), { value }) })
      for (const p of listed) options.push({ id: p.id, label: p.name })
      return h(Row, { title: label }, h(Dropdown, { label, value, options, onChange }))
    }

    const sameModel = (a, b) => (a?.provider ?? '') === (b?.provider ?? '') && (a?.model ?? '') === (b?.model ?? '') && (a?.effort ?? '') === (b?.effort ?? '')

    /** Only what the form changed; a model goes with its effort (0020 row 15). */
    function changesOf(project, form) {
      const changes = {}
      if (!sameModel(form.threadModel, project.threadModel)) Object.assign(changes, { provider: form.threadModel.provider, model: form.threadModel.model, effort: form.threadModel.effort ?? '' })
      if (!sameModel(form.coordinatorModel, project.coordinatorModel)) {
        Object.assign(changes, { coordinatorProvider: form.coordinatorModel.provider, coordinatorModel: form.coordinatorModel.model, coordinatorEffort: form.coordinatorModel.effort ?? '' })
      }
      if (form.preset !== project.preset) changes.preset = form.preset
      if (form.coordinatorPreset !== (project.coordinatorPreset ?? '')) changes.coordinatorPreset = form.coordinatorPreset
      if (form.memory.trim() !== project.memory) changes.memory = form.memory.trim()
      if (form.rules.trim() !== (project.rules ?? '')) changes.rules = form.rules.trim()
      if (form.dirs.join('\n') !== project.dirs.join('\n')) changes.dirs = form.dirs
      // Only the checks that changed, of folders the save keeps (0016 row 7).
      const checks = Object.fromEntries(Object.entries(form.checks ?? {}).map(([dir, command]) => [dir, command.trim()])
        .filter(([dir, command]) => form.dirs.includes(dir) && command !== (project.checks?.[dir] ?? '')))
      if (Object.keys(checks).length > 0) changes.checks = checks
      // A changed budget goes as a number, a cleared one as null; text that is no number goes as typed, for the host to
      // refuse, so a typo never removes a budget (0019 row 3).
      const budget = Object.fromEntries(Object.entries(form.budget ?? {}).map(([period, text]) => [period, text.trim()])
        .filter(([period, text]) => text !== String(project.budget?.[period] ?? ''))
        .map(([period, text]) => [period, text === '' ? null : Number.isFinite(Number(text)) ? Number(text) : text]))
      if (Object.keys(budget).length > 0) changes.budget = budget
      // The same for the threads per day: blank removes the cap (0026 row 11).
      const cap = (form.maxThreadsPerDay ?? '').trim()
      if (cap !== String(project.maxThreadsPerDay ?? '')) changes.maxThreadsPerDay = cap === '' ? null : Number.isFinite(Number(cap)) ? Number(cap) : cap
      if (form.pauseAtBudget !== (project.pauseAtBudget === true)) changes.pauseAtBudget = form.pauseAtBudget
      return changes
    }

    /** The defaults that differ from `before`. */
    const defaultChanges = (before, form) => Object.fromEntries(Object.entries(form).filter(([key, value]) =>
      (typeof value === 'string' ? value !== (before[key] ?? '') : !sameModel(value, before[key]))))
    const PRICE_FIELDS = { hit: 'priceHit', miss: 'priceMiss', output: 'priceOutput', peakFactor: 'pricePeak' }
    const priceName = (price) => `${price.provider} / ${price.model}`

    /** One price in a dialog: model, three prices, hours and their multiplier; Save posts the whole list (0006 row 7). */
    function PriceDialog({ prices, index, models, onClose, onSaved, t }) {
      const stored = prices[index]
      const [price, setPrice] = React.useState(() => (stored === undefined
        ? { provider: '', model: '', hit: '', miss: '', output: '', hours: '', peakFactor: '1' }
        : { ...stored, ...Object.fromEntries(Object.keys(PRICE_FIELDS).map((k) => [k, String(stored[k])])) }))
      const [state, save] = useSave('/sensencajo/defaults')
      const set = (patch) => setPrice((previous) => ({ ...previous, ...patch }))
      // Fields edit as text; an empty one goes as null, for the host to refuse.
      const asNumbers = { ...price, ...Object.fromEntries(Object.keys(PRICE_FIELDS).map((k) => [k, price[k].trim() === '' ? null : Number(price[k])])) }
      const onSave = async () => {
        const next = index === undefined ? [...prices, asNumbers] : prices.map((p, i) => (i === index ? asNumbers : p))
        if (await save({ changes: { prices: next } }) === undefined) return
        onSaved(next)
        onClose()
      }
      const listed = Array.isArray(models) ? models : []
      const current = modelKey(price)
      const options = [{ id: '', label: t('priceChoose') }]
      if (current !== '' && !listed.some((m) => modelKey(m) === current)) options.push({ id: current, label: fill(t('notInList'), { value: priceName(price) }) })
      for (const m of listed) options.push({ id: modelKey(m), label: `${m.provider} / ${m.model}` })
      const text = (label, key, extra = {}) => h(Row, { key, title: label, hint: extra.hint },
        h('input', { className: 'sensencajo-input', 'aria-label': label, value: price[key], onChange: (event) => set({ [key]: event.target.value }), ...extra.input }))
      const number = { input: { type: 'number', min: '0', step: 'any', inputMode: 'decimal' } }
      const footer = footerOf({ state, onClose, onSubmit: onSave, idle: t('save'), busy: t('saving'), disabled: price.model === '', t })
      return h(Modal, { title: t('priceDialog'), onClose, footer, t },
        h(Group, { hint: t('pricesHint') },
          h(Row, { title: t('priceModel') }, models?.error !== undefined
            ? h('input', {
              className: 'sensencajo-input', 'aria-label': t('priceModel'), value: price.model ? `${price.provider}/${price.model}` : '', placeholder: t('modelText'),
              onChange: (event) => set(parseModelText(event.target.value)),
            })
            : h(Dropdown, { label: t('priceModel'), value: current, options, onChange: (key) => set(parseModelKey(key)) })),
          text(t('priceHit'), 'hit', number),
          text(t('priceMiss'), 'miss', number),
          text(t('priceOutput'), 'output', number),
          text(t('priceHours'), 'hours', { hint: t('priceHoursHint'), input: { placeholder: 'Mon-Fri 01:00-04:00, 06:00-10:00' } }),
          text(t('pricePeak'), 'peakFactor', number)))
    }

    /** The Prices group: one summary line per price with Edit and Remove, then Add price (0006 row 7). */
    function PricesGroup({ initial, models, t }) {
      const [prices, setPrices] = React.useState(initial)
      const [editing, setEditing] = React.useState(undefined)
      const [state, save] = useSave('/sensencajo/defaults')
      const remove = async (index) => {
        const next = prices.filter((_, i) => i !== index)
        if (await save({ changes: { prices: next } }) !== undefined) setPrices(next)
      }
      const summary = (p) => {
        const base = fill(t('priceSummary'), { hit: p.hit, miss: p.miss, output: p.output })
        return p.hours ? fill(t('priceWindow'), { summary: base, factor: p.peakFactor, hours: p.hours }) : base
      }
      return h(Group, { title: t('pricesTitle'), hint: t('pricesHint') },
        prices.length === 0 && h(Row, { title: t('noPrices') }),
        ...prices.map((p, i) => h(Row, { key: priceName(p), title: priceName(p), hint: summary(p) },
          h(Button, { size: 'sm', 'aria-label': fill(t('editPriceOf'), { name: priceName(p) }), 'aria-haspopup': 'dialog', onClick: () => setEditing({ index: i }) }, t('editPrice')),
          h(Button, { size: 'sm', 'aria-label': fill(t('removePriceOf'), { name: priceName(p) }), disabled: state.saving, onClick: () => remove(i) }, t('removePrice')))),
        h('div', { className: 'sensencajo-price-add' },
          h(Button, { size: 'sm', 'aria-haspopup': 'dialog', onClick: () => setEditing({ index: undefined }) }, t('addPrice')),
          state.error !== undefined && h('p', { className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: state.error }))),
        editing !== undefined && h(PriceDialog, { prices, index: editing.index, models, onClose: () => setEditing(undefined), onSaved: setPrices, t }))
    }

    const rungName = (rung, t) => `${rung.provider}/${rung.model} · ${rung.effort || t('rungDefault')}`

    /** One new rung: a model from the catalog and one of its efforts, or its default; Save posts the whole ladder (0020 row 5). */
    function RungDialog({ ladder, models, onClose, onSaved, t }) {
      const [rung, setRung] = React.useState({ provider: '', model: '', effort: '' })
      const [state, save] = useSave('/sensencajo/defaults')
      const onSave = async () => {
        const next = [...ladder, rung]
        if (await save({ changes: { ladder: next } }) === undefined) return
        onSaved(next)
        onClose()
      }
      const listed = Array.isArray(models) ? models : []
      const chosen = listed.find((m) => modelKey(m) === modelKey(rung))
      const footer = footerOf({ state, onClose, onSubmit: onSave, idle: t('save'), busy: t('saving'), disabled: rung.model === '', t })
      return h(Modal, { title: t('rungDialog'), onClose, footer, t },
        h(Group, { hint: t('ladderHint') },
          h(Row, { title: t('rungModel') }, models?.error !== undefined
            ? h('input', {
              className: 'sensencajo-input', 'aria-label': t('rungModel'), value: rung.model ? `${rung.provider}/${rung.model}` : '', placeholder: t('modelText'),
              onChange: (event) => setRung({ ...parseModelText(event.target.value), effort: '' }),
            })
            : h(Dropdown, {
              label: t('rungModel'), value: modelKey(rung),
              options: [{ id: '', label: t('priceChoose') }, ...listed.map((m) => ({ id: modelKey(m), label: `${m.provider} / ${m.model}` }))],
              onChange: (key) => setRung({ ...parseModelKey(key), effort: '' }),
            })),
          h(Row, { title: t('rungEffort') }, h(Dropdown, {
            label: t('rungEffort'), value: rung.effort,
            options: [{ id: '', label: t('effortDefault') }, ...(chosen?.efforts ?? []).map((id) => ({ id, label: id }))],
            onChange: (effort) => setRung((previous) => ({ ...previous, effort })),
          }))))
    }

    /** The escalation ladder: one line per rung with Up, Down and Remove, then Add rung; each change posts the list (0020 row 5). */
    function LadderGroup({ initial, models, t }) {
      const [ladder, setLadder] = React.useState(initial)
      const [adding, setAdding] = React.useState(false)
      const [state, save] = useSave('/sensencajo/defaults')
      const post = async (next) => {
        if (await save({ changes: { ladder: next } }) !== undefined) setLadder(next)
      }
      const swap = (i, j) => post(ladder.map((r, k) => (k === i ? ladder[j] : k === j ? ladder[i] : r)))
      return h(Group, { title: t('ladderTitle'), hint: t('ladderHint') },
        ladder.length === 0 && h(Row, { title: t('noRungs') }),
        ...ladder.map((rung, i) => {
          const name = rungName(rung, t)
          return h(Row, { key: name, title: `${i + 1}. ${name}` },
            h(Button, { size: 'sm', 'aria-label': fill(t('rungUpOf'), { name }), disabled: i === 0 || state.saving, onClick: () => swap(i, i - 1) }, t('rungUp')),
            h(Button, { size: 'sm', 'aria-label': fill(t('rungDownOf'), { name }), disabled: i === ladder.length - 1 || state.saving, onClick: () => swap(i, i + 1) }, t('rungDown')),
            h(Button, { size: 'sm', 'aria-label': fill(t('rungRemoveOf'), { name }), disabled: state.saving, onClick: () => post(ladder.filter((_, k) => k !== i)) }, t('rungRemove')))
        }),
        h('div', { className: 'sensencajo-price-add' },
          h(Button, { size: 'sm', 'aria-haspopup': 'dialog', disabled: ladder.length >= 6, onClick: () => setAdding(true) }, t('addRung')),
          state.error !== undefined && h('p', { className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: state.error }))),
        adding && h(RungDialog, { ladder, models, onClose: () => setAdding(false), onSaved: setLadder, t }))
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

    /** POST `body` as JSON to `url`; resolves to the reply, or undefined after a refusal, which `state.error` holds. */
    function useSave(url) {
      const [state, setState] = React.useState({ saving: false })
      const save = async (body) => {
        setState({ saving: true })
        try {
          const response = await fetch(url, {
            method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
          })
          const reply = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(reply.error ?? `HTTP ${response.status}`)
          setState({ saving: false, done: true, warning: reply.warning })
          return reply
        } catch (e) {
          setState({ saving: false, error: String(e?.message ?? e) })
          return undefined
        }
      }
      return [state, save]
    }

    /** A dialog footer: the refusal or warning of the last save, Cancel, and the action that saves. */
    function footerOf({ state, onClose, onSubmit, idle, busy, disabled = false, t }) {
      const message = state.error !== undefined ? fill(t('saveFailed'), { reason: state.error })
        : state.warning !== undefined ? fill(t('savedWithWarning'), { warning: state.warning }) : undefined
      return [
        message && h('p', { key: 'message', className: 'sensencajo-failed', role: 'alert' }, message),
        h(Button, { key: 'cancel', variant: 'outline', onClick: onClose }, t('cancel')),
        h(Button, { key: 'submit', variant: 'primary', disabled: disabled || state.saving, onClick: onSubmit }, state.saving ? busy : idle),
      ]
    }

    /**
     * Directories as a group of rows, each with Remove, closed by a row that adds a typed path or, inside DSH,
     * one picked in DSH's own folder picker (0014 rows 1-2); `min` rows always stay.
     */
    function DirsGroup({ dirs, min, onChange, t }) {
      const renderFactorySlot = React.useContext(FactoryContext)
      const [typed, setTyped] = React.useState('')
      const [picking, setPicking] = React.useState(false)
      const [pickError, setPickError] = React.useState(undefined)
      // DSH registers its picker only when the host has one; the fallback then hides Browse… (0014 row 1).
      const [noPicker, setNoPicker] = React.useState(false)
      const canPick = typeof renderFactorySlot === 'function' && !noPicker
      const append = (dir) => { if (!dirs.includes(dir)) onChange([...dirs, dir]) }
      const add = () => {
        setPickError(undefined)
        const dir = typed.trim()
        if (dir === '') return
        append(dir)
        setTyped('')
      }
      const picker = canPick && renderFactorySlot('directory.browser', {
        open: picking,
        busy: false,
        onPicked: (path) => { append(path); setPicking(false); setPickError(undefined) },
        onCancel: () => setPicking(false),
        onError: (message) => { setPicking(false); setPickError(message) },
      }, { fallback: h(NoPicker, { onMissing: () => { setNoPicker(true); setPicking(false) } }) })
      return [h(Group, { key: 'dirs', title: t('dirsLabel') },
        dirs.map((dir) => h(Row, { key: dir, title: dir },
          h(Button, {
            size: 'sm', variant: 'outline', disabled: dirs.length <= min, 'aria-label': fill(t('removeDir'), { dir }),
            onClick: () => onChange(dirs.filter((d) => d !== dir)),
          }, t('remove')))),
        h('div', { key: 'add', className: 'sensencajo-srow' },
          h('input', {
            className: 'sensencajo-input', 'data-grow': '', value: typed, placeholder: t('dirPlaceholder'), 'aria-label': t('dirPlaceholder'),
            onChange: (event) => setTyped(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); add() } },
          }),
          canPick && h(Button, { size: 'sm', variant: 'outline', 'aria-haspopup': 'dialog', onClick: () => setPicking(true) }, h(FolderIcon), t('browse')),
          h(Button, { size: 'sm', variant: 'outline', onClick: add }, t('addDir')))),
        pickError !== undefined && h('p', { key: 'pick-failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('pickFailed'), { reason: pickError })),
        picker ? h(React.Fragment, { key: 'picker' }, picker) : null]
    }

    /** Rendered only when DSH has no folder picker registered: tells DirsGroup once, shows nothing. */
    function NoPicker({ onMissing }) {
      React.useEffect(() => { onMissing() }, [])
      return null
    }

    function SettingsModal({ project: polled, onClose, onSaved, onDialog, t }) {
      // The project as the modal opened: a later poll must not turn an edit made elsewhere into a change of ours.
      const [project] = React.useState(polled)
      const { models, presets } = useChoices()
      const [form, setForm] = React.useState(() => ({
        threadModel: project.threadModel, coordinatorModel: project.coordinatorModel, preset: project.preset, coordinatorPreset: project.coordinatorPreset ?? '',
        memory: project.memory, rules: project.rules ?? '', dirs: project.dirs, checks: project.checks ?? {},
        budget: Object.fromEntries(['daily', 'weekly'].map((period) => [period, String(project.budget?.[period] ?? '')])),
        maxThreadsPerDay: String(project.maxThreadsPerDay ?? ''), pauseAtBudget: project.pauseAtBudget === true,
      }))
      const [state, save] = useSave('/sensencajo/project')
      const set = (patch) => setForm((previous) => ({ ...previous, ...patch }))
      const onSave = async () => {
        const changes = changesOf(project, form)
        if (Object.keys(changes).length === 0) return onClose()
        const reply = await save({ id: project.id, changes })
        if (reply === undefined) return undefined
        onSaved()
        // A warning (the coordinator kept its model) keeps the dialog open so it is read.
        return reply.warning === undefined ? onClose() : undefined
      }
      const [unarchiving, unarchive] = useSave('/sensencajo/project/archive')
      const onUnarchive = async () => {
        if (await unarchive({ projectId: project.id, archived: false }) === undefined) return
        onSaved()
        onClose()
      }
      // Archive and Delete open their own confirmation in place of this dialog; Unarchive needs none.
      const footer = [
        h('div', { key: 'start', className: 'sensencajo-footer-start' },
          project.archivedAt === undefined
            ? h(Button, { variant: 'outline', 'aria-haspopup': 'dialog', onClick: () => onDialog('archive') }, t('archiveProject'))
            : h(Button, { variant: 'outline', disabled: unarchiving.saving, onClick: onUnarchive }, t('unarchiveProject')),
          h(Button, { variant: 'outline', 'data-danger': true, 'aria-haspopup': 'dialog', onClick: () => onDialog('delete') }, t('deleteProject'))),
        ...footerOf({ state: unarchiving.error !== undefined ? unarchiving : state, onClose, onSubmit: onSave, idle: t('save'), busy: t('saving'), t }),
      ]
      return h(Modal, { title: fill(t('settingsOf'), { name: project.name }), onClose, footer, t },
        h(Group, { title: t('models') },
          h(ModelField, { label: t('threadModel'), value: form.threadModel, models, effort: true, onChange: (threadModel) => set({ threadModel }), t }),
          h(ModelField, { label: t('coordinatorModel'), value: form.coordinatorModel, models, effort: true, onChange: (coordinatorModel) => set({ coordinatorModel }), t })),
        h(Group, { title: t('projectGroup') },
          h(PresetField, { label: t('presetLabel'), value: form.preset, presets, onChange: (preset) => set({ preset }), t }),
          h(PresetField, {
            label: t('coordinatorPresetLabel'), value: form.coordinatorPreset, presets, onChange: (coordinatorPreset) => set({ coordinatorPreset }),
            locked: project.coordinator ? t('coordinatorPresetLocked') : undefined, t,
          }),
          project.home !== undefined && h(Row, { title: t('projectFolder'), hint: t('projectFolderHint') },
            h('span', null, project.home)),
          h(Row, { title: t('memoryPath'), hint: t('memoryHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('memoryPath'), value: form.memory, onChange: (event) => set({ memory: event.target.value }) }))),
        h(Group, { title: t('rulesLabel'), hint: t('rulesHint') },
          h('div', { className: 'sensencajo-srow', 'data-column': '' },
            h('textarea', { className: 'sensencajo-input', rows: 6, 'aria-label': t('rulesLabel'), value: form.rules, onChange: (event) => set({ rules: event.target.value }) }))),
        h(DirsGroup, { dirs: form.dirs, min: 1, onChange: (dirs) => set({ dirs }), t }),
        h(Group, { title: t('budgetLabel'), hint: t('budgetHint') },
          [['daily', 'budgetDaily'], ['weekly', 'budgetWeekly']].map(([period, label]) => h(Row, { key: period, title: t(label) },
            h('input', {
              className: 'sensencajo-input', 'aria-label': t(label), inputMode: 'decimal', placeholder: t('budgetNone'),
              value: form.budget[period], onChange: (event) => set({ budget: { ...form.budget, [period]: event.target.value } }),
            }))),
          h(Row, { title: t('threadsPerDay') },
            h('input', {
              className: 'sensencajo-input', 'aria-label': t('threadsPerDay'), inputMode: 'numeric', placeholder: t('budgetNone'),
              value: form.maxThreadsPerDay, onChange: (event) => set({ maxThreadsPerDay: event.target.value }),
            })),
          h(Row, { title: t('pauseAtBudget') },
            h('input', { type: 'checkbox', 'aria-label': t('pauseAtBudget'), checked: form.pauseAtBudget, onChange: (event) => set({ pauseAtBudget: event.target.checked }) }))),
        // One check per saved folder; a folder added in this save gets its row once saved.
        h(Group, { title: t('checksLabel'), hint: t('checksHint') },
          project.dirs.filter((dir) => form.dirs.includes(dir)).map((dir) => h(Row, { key: dir, title: dir },
            h('input', {
              className: 'sensencajo-input', 'aria-label': `${t('checksLabel')}: ${dir}`, placeholder: t('checkPlaceholder'),
              value: form.checks[dir] ?? '', onChange: (event) => set({ checks: { ...form.checks, [dir]: event.target.value } }),
            })))))
    }

    /**
     * The card's spend against its budgets: 'Today $4.10 of $5.00 · week $12.30 of $30.00', a part amber from 80% and
     * red at its cap, the title naming models not counted (0019 row 4). Nothing without a budget.
     */
    function spendNode(project, t) {
      const parts = [['daily', 'today', 'spendToday'], ['weekly', 'week', 'spendWeek']].filter(([period]) => project.budget?.[period] !== undefined && project.spend !== undefined)
      if (parts.length === 0) return null
      const unpriced = [...new Set(parts.flatMap(([, key]) => project.spend[key].unpriced))].sort()
      return h('span', { key: 'spend', title: unpriced.length === 0 ? undefined : fill(t('spendUnpriced'), { models: unpriced.join(', ') }) },
        parts.flatMap(([period, key, label], i) => {
          const spent = project.spend[key].cost
          const budget = project.budget[period]
          const level = spent >= budget ? 'cap' : spent >= 0.8 * budget ? 'soft' : undefined
          return [i > 0 && ' · ', h('span', { key, className: 'sensencajo-spend', 'data-level': level }, fill(t(label), { spent: `$${spent.toFixed(2)}`, budget: `$${budget.toFixed(2)}` }))]
        }))
    }

    /** Start a thread from the panel: a directory when the project has several, and the task. */
    function NewThreadModal({ project, onClose, onSaved, t }) {
      const [dir, setDir] = React.useState(project.dirs[0])
      const [task, setTask] = React.useState('')
      const [state, save] = useSave('/sensencajo/thread')
      const onStart = async () => {
        const reply = await save({ projectId: project.id, ...(project.dirs.length > 1 ? { dir } : {}), task })
        if (reply === undefined) return
        onSaved()
        // Started past a budget: the dialog stays open on the warning, with Start spent (0019 row 6).
        if (reply.warning === undefined) onClose()
      }
      const footer = footerOf({ state, onClose, onSubmit: onStart, idle: t('start'), busy: t('starting'), disabled: task.trim() === '' || state.done === true, t })
      return h(Modal, { title: fill(t('newThreadIn'), { name: project.name }), onClose, footer, t },
        h(Group, {},
          project.dirs.length > 1 && h(Row, { title: t('dirLabel') },
            h(Dropdown, { label: t('dirLabel'), value: dir, options: shortNames(project.dirs).map((label, i) => ({ id: project.dirs[i], label, title: project.dirs[i] })), onChange: setDir })),
          h('label', { className: 'sensencajo-srow', 'data-column': '' },
            h('span', { className: 'sensencajo-srow-title' }, t('taskLabel')),
            h('textarea', {
              className: 'sensencajo-input', rows: 5, value: task, placeholder: t('taskPlaceholder'), onChange: (event) => setTask(event.target.value),
            }))))
    }

    /** Add a project from the panel: its name and directories; the defaults are copied in by the host. */
    function AddProjectModal({ onClose, onSaved, t }) {
      const [name, setName] = React.useState('')
      const [dirs, setDirs] = React.useState([])
      const [state, save] = useSave('/sensencajo/projects')
      const onAdd = async () => {
        const reply = await save({ name, dirs })
        if (reply === undefined) return
        onSaved()
        // Added, but a folder got no DSH workspace: the dialog stays open on the warning, with Add spent.
        if (reply.warning === undefined) onClose()
      }
      const footer = footerOf({ state, onClose, onSubmit: onAdd, idle: t('add'), busy: t('adding'), disabled: name.trim() === '' || dirs.length === 0 || state.done === true, t })
      return h(Modal, { title: t('addProject'), onClose, footer, t },
        h(Group, { title: t('projectGroup'), hint: t('addProjectHint') },
          h(Row, { title: t('nameLabel') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('nameLabel'), value: name, onChange: (event) => setName(event.target.value) }))),
        h(DirsGroup, { dirs, min: 0, onChange: setDirs, t }))
    }

    /** DSH Settings › Sensencajo: the values new projects copy; existing projects keep theirs. */
    function DefaultsSection({ t }) {
      const [loaded, setLoaded] = React.useState({})
      const [form, setForm] = React.useState(undefined)
      const { models, presets } = useChoices()
      const [state, save] = useSave('/sensencajo/defaults')
      React.useEffect(() => {
        getJson('/sensencajo/state').then(
          (data) => {
            // The Prices group saves on its own (0006 row 7): the page's form leaves the list out. The runaway amount
            // edits as text (0019 row 8).
            const { prices, ladder, runawayUsd, maxStepsPerTurn, rolloverTokens, ...rest } = data.defaults
            const defaults = { ...rest, runawayUsd: String(runawayUsd ?? 1), maxStepsPerTurn: String(maxStepsPerTurn ?? 100), rolloverTokens: String(rolloverTokens ?? 150000) }
            setLoaded({ defaults, prices: prices ?? [], ladder: ladder ?? [] })
            setForm(defaults)
          },
          (e) => setLoaded({ error: String(e?.message ?? e) }))
      }, [])
      const set = (patch) => setForm((previous) => ({ ...previous, ...patch }))
      const changes = form === undefined ? {} : defaultChanges(loaded.defaults, form)
      const dirty = Object.keys(changes).length > 0
      const onSave = async () => {
        const saved = form
        // A number goes as one; text that is no number goes as typed, for the host to refuse.
        const number = (text) => text !== '' && Number.isFinite(Number(text)) ? Number(text) : text
        const body = { ...changes }
        for (const key of ['runawayUsd', 'maxStepsPerTurn', 'rolloverTokens']) if (changes[key] !== undefined) body[key] = number(changes[key].trim())
        if (await save({ changes: body }) !== undefined) setLoaded((previous) => ({ ...previous, defaults: saved }))
      }
      return h('div', { className: 'sensencajo-section' },
        h('style', null, CSS),
        h('h2', { className: 'sensencajo-section-title' }, t('title')),
        loaded.error !== undefined && h('p', { className: 'sensencajo-failed', role: 'alert' }, fill(t('loadFailed'), { reason: loaded.error })),
        loaded.error === undefined && form === undefined && h('p', { className: 'sensencajo-hint' }, t('loading')),
        form !== undefined && h(Group, { title: t('defaults'), hint: t('defaultsHint') },
          h(ModelField, { label: t('threadModel'), value: form.defaultThreadModel, models, effort: true, onChange: (defaultThreadModel) => set({ defaultThreadModel }), t }),
          h(ModelField, { label: t('coordinatorModel'), value: form.defaultCoordinatorModel, models, effort: true, onChange: (defaultCoordinatorModel) => set({ defaultCoordinatorModel }), t }),
          h(PresetField, { label: t('presetLabel'), value: form.defaultPreset, presets, onChange: (defaultPreset) => set({ defaultPreset }), t }),
          h(PresetField, {
            label: t('coordinatorPresetLabel'), value: form.defaultCoordinatorPreset ?? '', presets,
            onChange: (defaultCoordinatorPreset) => set({ defaultCoordinatorPreset }), t,
          })),
        form !== undefined && h(Group, { title: t('alertsTitle') },
          h(Row, { title: t('runawayLabel'), hint: t('runawayHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('runawayLabel'), inputMode: 'decimal', value: form.runawayUsd, onChange: (event) => set({ runawayUsd: event.target.value }) })),
          h(Row, { title: t('stepsLabel'), hint: t('stepsHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('stepsLabel'), inputMode: 'numeric', value: form.maxStepsPerTurn, onChange: (event) => set({ maxStepsPerTurn: event.target.value }) })),
          h(Row, { title: t('rolloverLabel'), hint: t('rolloverHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('rolloverLabel'), inputMode: 'numeric', value: form.rolloverTokens, onChange: (event) => set({ rolloverTokens: event.target.value }) }))),
        form !== undefined && h(LadderGroup, { initial: loaded.ladder, models, t }),
        form !== undefined && h(PricesGroup, { initial: loaded.prices, models, t }),
        form !== undefined && h('div', { className: 'sensencajo-footer' },
          h(Button, { variant: 'primary', disabled: !dirty || state.saving, onClick: onSave }, state.saving ? t('saving') : t('save')),
          state.error !== undefined && h('p', { className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: state.error })),
          state.done && !dirty && h('p', { className: 'sensencajo-hint', role: 'status' }, t('saved'))))
    }

    /** Copies a session id, which the row no longer prints; says so for 1.5 s, or that the browser refused. */
    function CopyId({ sessionId, task, t }) {
      const [outcome, setOutcome] = React.useState(undefined)
      React.useEffect(() => {
        if (outcome === undefined) return undefined
        const timer = setTimeout(() => setOutcome(undefined), 1500)
        return () => clearTimeout(timer)
      }, [outcome])
      const copy = async () => {
        try {
          // No clipboard outside a secure context: the TypeError lands here too.
          await navigator.clipboard.writeText(sessionId)
          setOutcome('copied')
        } catch {
          setOutcome('copyFailed')
        }
      }
      return h(Button, { size: 'sm', 'aria-label': fill(t('copyIdOf'), { task }), onClick: copy }, t(outcome ?? 'copyId'))
    }

    /** Confirm an archive: what DSH's cleanup will do, then the host's report of what it did. */
    function ArchiveModal({ thread, onClose, onSaved, t }) {
      const [state, save] = useSave('/sensencajo/thread/archive')
      const [report, setReport] = React.useState(undefined)
      const archive = (stop) => async () => {
        const reply = await save({ sessionId: thread.sessionId, stop })
        if (reply === undefined) return
        onSaved()
        // Kept open so the reason a worktree was kept is read.
        setReport(reply.text)
      }
      const footer = report !== undefined
        ? [h(Button, { key: 'done', variant: 'primary', onClick: onClose }, t('done'))]
        : [
            state.error !== undefined && h('p', { key: 'message', className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: state.error })),
            h(Button, { key: 'cancel', variant: 'outline', onClick: onClose }, t('cancel')),
            // DSH also refuses a busy job or schedule, which the panel cannot see, so a refusal offers the stop too.
            (thread.state === 'working' || state.error !== undefined) && h(Button, { key: 'stop', variant: 'outline', disabled: state.saving, onClick: archive(true) }, t('stopAndArchive')),
            h(Button, { key: 'archive', variant: 'primary', disabled: state.saving, onClick: archive(false) }, state.saving ? t('archiving') : t('archive')),
          ]
      return h(Modal, { title: t('archiveTitle'), onClose, footer, t },
        report !== undefined
          ? h('p', { className: 'sensencajo-note', role: 'status' }, report)
          : h('p', { className: 'sensencajo-note' }, fill(t('archiveConfirm'), { task: thread.task, branch: thread.branch })))
    }

    /** Archive a project and, first, its sessions in DSH; Stop and archive while a thread works or after a refusal (0010 row 6). */
    function ProjectArchiveModal({ project, onClose, onSaved, t }) {
      const [state, save] = useSave('/sensencajo/project/archive')
      const open = project.threads.filter((thread) => thread.state !== 'archived')
      const archive = (stop) => async () => {
        if (await save({ projectId: project.id, archived: true, stop }) === undefined) return
        onSaved()
        onClose()
      }
      const footer = [
        state.error !== undefined && h('p', { key: 'message', className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: state.error })),
        h(Button, { key: 'cancel', variant: 'outline', onClick: onClose }, t('cancel')),
        (open.some((thread) => thread.state === 'working') || project.coordinator?.state === 'working' || state.error !== undefined)
          && h(Button, { key: 'stop', variant: 'outline', disabled: state.saving, onClick: archive(true) }, t('stopAndArchive')),
        h(Button, { key: 'archive', variant: 'primary', disabled: state.saving, onClick: archive(false) }, state.saving ? t('archiving') : t('archive')),
      ]
      return h(Modal, { title: fill(t('archiveProjectTitle'), { name: project.name }), onClose, footer, t },
        h('p', { className: 'sensencajo-note' }, fill(t('archiveProjectConfirm'), {
          name: project.name, sessions: plural(t, 'sessions', open.length + (project.coordinator?.state === 'archived' || project.coordinator === undefined ? 0 : 1)),
        })))
    }

    /** Forget a project; the dialog says what stays (0010 row 10). */
    function DeleteProjectModal({ project, onClose, onSaved, t }) {
      const [state, save] = useSave('/sensencajo/project/delete')
      const onDelete = async () => {
        if (await save({ projectId: project.id }) === undefined) return
        onSaved()
        onClose()
      }
      const footer = [
        state.error !== undefined && h('p', { key: 'message', className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: state.error })),
        h(Button, { key: 'cancel', variant: 'outline', onClick: onClose }, t('cancel')),
        h(Button, { key: 'delete', variant: 'primary', 'data-danger': true, disabled: state.saving, onClick: onDelete }, state.saving ? t('deleting') : t('delete')),
      ]
      return h(Modal, { title: fill(t('deleteProjectTitle'), { name: project.name }), onClose, footer, t },
        h('p', { className: 'sensencajo-note' }, fill(t('deleteProjectConfirm'), { name: project.name })))
    }

    /** An archived card's Unarchive; a refusal shows beside it. */
    function UnarchiveButton({ project, reload, t }) {
      const [state, save] = useSave('/sensencajo/project/archive')
      const onUnarchive = async () => { if (await save({ projectId: project.id, archived: false }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('unarchiveFailed'), { reason: state.error })),
        h(Button, { key: 'unarchive', size: 'sm', 'aria-label': fill(t('unarchiveOf'), { name: project.name }), disabled: state.saving, onClick: onUnarchive }, t('unarchive')),
      ]
    }

    /** Pause, or Resume while paused (0026 row 7); a refusal shows beside it. */
    function PauseButton({ project, reload, t }) {
      const [state, save] = useSave('/sensencajo/project/pause')
      const paused = project.pausedAt !== undefined
      const onClick = async () => { if (await save({ projectId: project.id, paused: !paused }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t(paused ? 'resumeFailed' : 'pauseFailed'), { reason: state.error })),
        h(Button, { key: 'pause', size: 'sm', 'aria-label': fill(t(paused ? 'resumeOf' : 'pauseOf'), { name: project.name }), disabled: state.saving, onClick }, t(paused ? 'resume' : 'pause')),
      ]
    }

    /** Roll over on the coordinator row: a fresh coordinator from the old one's handoff (0027 row 4). */
    function RolloverButton({ project, reload, t }) {
      const [state, save] = useSave('/sensencajo/project/rollover')
      const onClick = async () => { if (await save({ projectId: project.id }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('rolloverFailed'), { reason: state.error })),
        h(Button, { key: 'rollover', size: 'sm', 'aria-label': fill(t('rolloverOf'), { name: project.name }), disabled: state.saving, onClick }, t('rollover')),
      ]
    }

    /** Start coordinator on a card without one (0010 row 14); a refusal shows beside it. */
    function StartCoordinator({ project, reload, t }) {
      const [state, save] = useSave('/sensencajo/project/coordinator')
      const onStart = async () => { if (await save({ projectId: project.id }) !== undefined) reload() }
      return [
        h(Button, { key: 'start', size: 'sm', 'aria-label': fill(t('startCoordinatorOf'), { name: project.name }), disabled: state.saving, onClick: onStart },
          state.saving ? t('starting') : t('startCoordinator')),
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('startFailed'), { reason: state.error })),
      ]
    }

    /** Resolve and Archive for a thread that is not archived; Resolve only while it is open and not working. */
    function CloseActions({ thread, reload, onArchive, t }) {
      const [state, save] = useSave('/sensencajo/thread/resolve')
      const resolve = async () => { if (await save({ sessionId: thread.sessionId }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('resolveFailed'), { reason: state.error })),
        thread.state !== 'resolved' && thread.state !== 'working' && h(Button, {
          key: 'resolve', size: 'sm', 'aria-label': fill(t('resolveOf'), { task: thread.task }), disabled: state.saving, onClick: resolve,
        }, t('resolve')),
        h(Button, { key: 'archive', size: 'sm', 'aria-label': fill(t('archiveOf'), { task: thread.task }), 'aria-haspopup': 'dialog', onClick: () => onArchive(thread) }, t('archive')),
      ]
    }

    /** A start waiting for its model's cheapest period, and Cancel (0025 row 9). */
    function Queued({ entry, reload, t }) {
      const [state, save] = useSave('/sensencajo/queued/cancel')
      const cancel = async () => { if (await save({ id: entry.id }) !== undefined) reload() }
      const task = entry.task.replace(/\s+/g, ' ')
      return h('div', { className: 'sensencajo-thread sensencajo-queued' },
        h('span', { className: 'sensencajo-task', title: entry.task },
          entry.startsAt === undefined ? fill(t('queuedUnchecked'), { task })
            : fill(t('queuedLine'), { task, time: entry.startsAt.slice(11, 16), model: entry.model, factor: entry.factor })),
        state.error !== undefined && h('span', { className: 'sensencajo-failed', role: 'alert' }, fill(t('cancelFailed'), { reason: state.error })),
        h(Button, { size: 'sm', 'aria-label': fill(t('cancelQueuedOf'), { task }), disabled: state.saving, onClick: cancel }, t('cancel')))
    }

    /** One session: a button named by its task that opens it in DSH, Copy ID, and on a thread its close actions. */
    function Thread({ thread, openSession, reload, onArchive, actions, t }) {
      const meta = [thread.branch, thread.model,
        thread.escalatedTo && fill(t('escalatedTo'), { branch: thread.escalatedTo }), thread.escalatedFrom && fill(t('escalatedFrom'), { branch: thread.escalatedFrom })]
      // Only archived threads whose worktree DSH kept reach the card; the path is what the owner needs (0018 row 2).
      if (thread.state === 'archived') meta.unshift(t('worktreeKept'), thread.worktree)
      // Without a window the figure is a coordinator's last call; amber once it is due a rollover (0027 p1#2).
      if (thread.tokens) {
        const text = thread.tokens.window === undefined ? `${compact(thread.tokens.used)} tokens` : `${compact(thread.tokens.used)} / ${compact(thread.tokens.window)} tokens`
        meta.push(thread.contextHigh ? h('span', { key: 'tokens', className: 'sensencajo-context', 'data-level': 'soft', title: t('contextHigh') }, text) : text)
      }
      meta.push(usageNode(thread.usage, t))
      return h('div', { className: 'sensencajo-thread' },
        h('button', { type: 'button', className: 'sensencajo-thread-open', 'aria-label': thread.task, onClick: () => openSession(thread.sessionId) },
          h('span', { className: 'sensencajo-dot', 'data-state': thread.state, 'data-live': String(thread.live), title: thread.live ? undefined : t('notLoaded') }),
          h('span', { className: 'sensencajo-task', title: thread.task }, thread.task),
          h('span', { className: 'sensencajo-meta' },
            h('span', { className: 'sensencajo-state', 'data-state': thread.state }, t(thread.state)),
            ...(thread.check === undefined ? [] : [h('span', { key: 'check', className: 'sensencajo-check', 'data-passed': String(thread.check.passed) },
              t(thread.check.passed ? 'checkPassed' : 'checkFailed'))]),
            // A review owed, or the last one's broken count (0022 row 9).
            ...(thread.reviewOwed ? [h('span', { key: 'review', className: 'sensencajo-review', 'data-attention': 'true' }, t('reviewOwed'))]
              : thread.review === undefined ? []
              : [h('span', { key: 'review', className: 'sensencajo-review', 'data-attention': String(thread.review.broken.length > 0) },
                thread.review.broken.length === 0 ? t('reviewedAllHeld') : fill(t('reviewedBroken'), { broken: thread.review.broken.length }))]),
            meta.filter(Boolean).map((m) => (typeof m === 'string' ? h('span', { key: m }, m) : m)))),
        h(CopyId, { sessionId: thread.sessionId, task: thread.task, t }),
        actions,
        onArchive !== undefined && thread.state !== 'archived' && h(CloseActions, { thread, reload, onArchive, t }))
    }

    const ARCHIVED = new Set(['resolved', 'archived'])

    /** A button that shows or hides the list after it; collapsed until clicked. */
    function Collapsible({ label, children }) {
      const [open, setOpen] = React.useState(false)
      return [
        h('button', { key: 'toggle', type: 'button', className: 'sensencajo-toggle', 'aria-expanded': String(open), onClick: () => setOpen(!open) }, label),
        open && h('div', { key: 'list' }, ...kids(children)),
      ]
    }

    /** Each dir by the shortest tail of its path that no other dir shares: /a/b/c and /a/d/c read b/c and d/c. */
    const shortNames = (dirs) => {
      const parts = dirs.map((dir) => dir.split('/').filter(Boolean))
      const tail = (i, k) => parts[i].slice(-k).join('/')
      return dirs.map((dir, i) => {
        for (let k = 1; k <= parts[i].length; k++) {
          if (!parts.some((_, j) => j !== i && tail(j, k) === tail(i, k))) return tail(i, k)
        }
        return dir
      })
    }

    function Project({ project, reload, openSession, t }) {
      const [dialog, setDialog] = React.useState(undefined)
      // The thread being archived, held here: its row loses the actions once the archive lands, and the report must outlive that.
      const [archiving, setArchiving] = React.useState(undefined)
      // Resolved and archived threads (spec 0004 sets these states) stay out of the counts and the main list; an archived
      // thread shows only while DSH kept its worktree, and DSH's sidebar lists the rest (0018 rows 1-2).
      const resolved = project.threads.filter((thread) => thread.state === 'resolved')
      const kept = project.threads.filter((thread) => thread.state === 'archived' && thread.worktreeKept)
      const threads = project.threads.filter((thread) => !ARCHIVED.has(thread.state))
      const working = threads.filter((thread) => thread.state === 'working').length
      const close = () => setDialog(undefined)
      const row = (thread) => h(Thread, { key: thread.sessionId, thread, openSession, reload, onArchive: setArchiving, t })
      return h('section', { className: 'sensencajo-project' },
        h('div', { className: 'sensencajo-project-head' },
          h('div', { className: 'sensencajo-head-line' },
            h('span', { className: 'sensencajo-project-name', title: project.name }, project.name),
            h('span', { className: 'sensencajo-caption' }, fill(t('threadSummary'), { open: threads.length, cap: project.maxOpenThreads, working, idle: threads.length - working })),
            project.pausedAt !== undefined && h('span', { className: 'sensencajo-caption sensencajo-paused', 'data-attention': 'true' },
              fill(t(project.pauseReason === 'owner' ? 'pausedSince' : 'pausedSinceWhy'), { time: project.pausedAt.slice(11, 16), reason: project.pauseReason })),
            // An archived project starts nothing new (0010 row 5): Unarchive takes New thread's place. A paused one
            // starts nothing either until Resume (0026 row 7).
            project.archivedAt === undefined
              ? project.pausedAt === undefined && h(Button, { size: 'sm', 'aria-haspopup': 'dialog', onClick: () => setDialog('thread') }, t('newThread'))
              : h(UnarchiveButton, { project, reload, t }),
            project.archivedAt === undefined && h(PauseButton, { project, reload, t }),
            h(Button, {
              size: 'sm', 'aria-label': fill(t('settingsOf'), { name: project.name }), 'aria-haspopup': 'dialog', onClick: () => setDialog('settings'),
            }, h(GearIcon), t('settings'))),
          h('div', { className: 'sensencajo-meta' },
            h('span', null, h('span', { className: 'sensencajo-meta-label' }, t('metaFolders')),
              shortNames(project.dirs).flatMap((name, i) => [i > 0 && ', ', h('span', { key: project.dirs[i], title: project.dirs[i] }, name)])),
            h('span', null, h('span', { className: 'sensencajo-meta-label' }, t('metaPreset')), project.preset || t('metaDefault')),
            h('span', null, h('span', { className: 'sensencajo-meta-label' }, t('metaModel')), project.model ?? t('metaDefault')),
            project.usage && h('span', null, h('span', { className: 'sensencajo-meta-label' }, t('metaUsage')), usageNode(project.usage, t)),
            spendNode(project, t))),
        dialog === 'settings' && h(SettingsModal, { project, onClose: close, onSaved: reload, onDialog: setDialog, t }),
        dialog === 'archive' && h(ProjectArchiveModal, { project, onClose: close, onSaved: reload, t }),
        dialog === 'delete' && h(DeleteProjectModal, { project, onClose: close, onSaved: reload, t }),
        dialog === 'thread' && h(NewThreadModal, { project, onClose: close, onSaved: reload, t }),
        archiving && h(ArchiveModal, { thread: archiving, onClose: () => setArchiving(undefined), onSaved: reload, t }),
        project.coordinator
          ? h(Thread, {
            thread: { ...project.coordinator, task: t('coordinator') }, openSession, t,
            // While a rollover runs it shows so, with no second Roll over (0027 row 17).
            actions: project.rollover !== undefined ? h('span', { className: 'sensencajo-caption', 'data-attention': 'true' }, t('rollingOver'))
              : project.archivedAt === undefined && h(RolloverButton, { project, reload, t }),
          })
          : h('div', { className: 'sensencajo-empty-threads sensencajo-no-coordinator' }, t('noCoordinator'),
            project.archivedAt === undefined && h(StartCoordinator, { project, reload, t })),
        threads.length > 0 ? h(Collapsible, { label: t('threadList') }, threads.map(row))
          : resolved.length === 0 && h('div', { className: 'sensencajo-empty-threads' }, t('noThreads')),
        (project.queued ?? []).map((entry) => h(Queued, { key: entry.id, entry, reload, t })),
        resolved.length > 0 && h(Collapsible, { label: fill(t('resolvedList'), { count: resolved.length }) }, resolved.map(row)),
        kept.length > 0 && h(Collapsible, { label: fill(t('keptList'), { count: kept.length }) }, kept.map(row)),
        statsLine(project.stats, t))
    }

    /** The project's counters in one line, each part left out while its first count is 0 (0022 row 17). */
    function statsLine(stats = {}, t) {
      const n = (name) => stats[name] ?? 0
      const parts = [
        n('threads') > 0 && fill(t('statsThreads'), { n: n('threads') }),
        n('doneReports') > 0 && fill(t('statsFirstTry'), { passed: n('firstTryPasses'), done: n('doneReports') }),
        n('criteriaTotal') > 0 && fill(t('statsCriteria'), { named: n('criteriaNamed'), total: n('criteriaTotal') }),
        n('reviews') > 0 && fill(t('statsReviews'), { n: n('reviews'), broken: n('broken') }),
        n('escalations') > 0 && fill(t('statsEscalations'), { n: n('escalations') }),
        // Memory rewrites last (0022 p0#8).
        n('memoryRewrites') > 0 && fill(t('statsMemory'), { n: n('memoryRewrites'), retired: n('linesRetired') }),
      ].filter(Boolean)
      return parts.length > 0 && h('div', { className: 'sensencajo-caption sensencajo-stats' }, parts.join(' · '))
    }

    function Page({ t, openSession, renderFactorySlot }) {
      const { data, error, loading, reload } = usePanelState()
      const [adding, setAdding] = React.useState(false)
      const all = data?.projects ?? []
      // Archived projects sit in their own collapsed section and stay out of the counts, as archived threads do.
      const projects = all.filter((p) => p.archivedAt === undefined)
      const archivedProjects = all.filter((p) => p.archivedAt !== undefined)
      const threads = projects.flatMap((p) => p.threads).filter((thread) => !ARCHIVED.has(thread.state))
      return h(FactoryContext.Provider, { value: renderFactorySlot }, h('div', { className: 'sensencajo-page' },
        h('style', null, CSS),
        h('div', { className: 'sensencajo-header' },
          h('h1', null, t('title')),
          h(Button, { size: 'sm', variant: 'outline', 'aria-haspopup': 'dialog', onClick: () => setAdding(true) }, t('addProject'))),
        adding && h(AddProjectModal, { onClose: () => setAdding(false), onSaved: reload, t }),
        data && h('div', { className: 'sensencajo-caption' }, fill(t('summary'), {
          projects: plural(t, 'projects', projects.length), threads: plural(t, 'threads', threads.length), working: threads.filter((x) => x.state === 'working').length,
        })),
        error && h('div', { className: 'sensencajo-error', role: 'alert' }, fill(t('loadFailed'), { reason: error })),
        loading && !data && !error && h('div', { className: 'sensencajo-note' }, t('loading')),
        data && all.length === 0 && h('div', { className: 'sensencajo-note' }, t('empty')),
        projects.map((project) => h(Project, { key: project.id, project, reload, openSession, t })),
        archivedProjects.length > 0 && h(Collapsible, { label: fill(t('archivedProjects'), { count: archivedProjects.length }) },
          archivedProjects.map((project) => h(Project, { key: project.id, project, reload, openSession, t })))))
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN }), 'sensencajo: dictionary')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: NS, order: 20, label: () => t('title'), locale: NS,
        }, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({
          // A row opens its session in the main view; DSH hides blank sessions, so for a new coordinator this is the only way in.
          name: 'main', key: NS, locale: NS, inject: () => ({ t, openSession: (sessionId) => ctx.uiWorkspace.openSession(sessionId) }),
        }, Page))
        // After the built-in pages (account -10 to remote-connection 25).
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: NS, order: 50, label: () => t('title'), locale: NS, inject: () => ({ t }),
        }, DefaultsSection))
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: NS }, Icon))
      },
    }
  },
})
