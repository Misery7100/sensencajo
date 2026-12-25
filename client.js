window.__ModuleLoader__.load({
  id: 'sensencajo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sensencajo'
    const EN = {
      title: 'Sensencajo',
      projects: '{n} projects',
      projectsOne: '{n} project',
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
      copyId: 'Copy ID',
      copyIdOf: 'Copy the session ID of {task}',
      copied: 'Copied',
      copyFailed: 'Copy failed',
      resolved: 'resolved',
      archived: 'archived',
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
      cancelQueuedOf: 'Cancel queued {task}',
      archive: 'Archive',
      archiveOf: 'Archive {task}',
      archiveTitle: 'Archive thread',
      archiveConfirm: 'Archive {task}? Its worktree is removed if it has no uncommitted changes; the branch {branch} is kept. Ignored files in the worktree, such as node_modules or .env, are deleted with it.',
      archiving: 'Archiving…',
      archiveResolved: 'Archive resolved',
      archiveResolvedTitle: 'Archive resolved threads',
      archiveResolvedConfirm: 'Archive {n} resolved threads? Each worktree is removed if it has no uncommitted changes; every branch is kept. Ignored files in the worktrees, such as node_modules or .env, are deleted with them.',
      archiveResolvedConfirmOne: 'Archive {n} resolved thread? Its worktree is removed if it has no uncommitted changes; its branch is kept. Ignored files in the worktree, such as node_modules or .env, are deleted with it.',
      archivedKofN: 'Archived {k} of {n}.',
      archiveRefused: '{task}: {reason}',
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
      unpriced: 'No price for this thread\'s model; add one under Settings › Prices',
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
      reviewRulesLabel: 'Review rules',
      reviewRulesHint: 'Every review brief in this project carries these. Only you write them; leave empty for none.',
      projectFolder: 'Project folder',
      projectFolderHint: 'Its DSH workspace holds the project\'s coordinator and threads.',
      memoryHint: 'A relative path is kept in this project\'s sensencajo data folder.',
      dirsLabel: 'Directories',
      alertsTitle: 'Alerts',
      hiddenToolsLabel: 'Tools the coordinator does without',
      hiddenToolsHint: 'One name per line. Each tool costs tokens in every request. New coordinators follow this list. Empty: the default list.',
      reviewsTitle: 'Reviews',
      reviewerModel: 'Reviewer model',
      reviewerHint: "The model sensencajo reviews finished threads on, for projects that set none of their own. Empty: DSH's default subagent model.",
      reviewerRefused: "DSH does not let an agent pick this model for a subagent. sensencajo's own reviews use it all the same; a review the coordinator has to start itself runs on DSH's default subagent model.",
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
      pullsLabel: 'Pull requests',
      pullRequests: 'Open a pull request when a thread is resolved',
      pullsNeedForge: 'Needs Change requests & worktrees, on DSH\'s Plugins page',
      stepsLabel: 'Steps per turn',
      stepsHint: 'Stop a thread\'s turn after this many model calls; it goes on when its coordinator messages it. 0 for no limit.',
      rolloverLabel: 'Roll over at (tokens)',
      rolloverHint: 'Start a fresh coordinator session once its context passes this many tokens and it has been idle 10 minutes. 0 for never.',
      compactLabel: 'Compact a thread at (tokens)',
      compactHint: 'Before an idle thread past this many tokens of context gets a new message, DSH summarizes its history. 0 for never.',
      checksHint: 'Runs in a thread\'s worktree when the thread reports done. It must exit 0; with several lines, the last line\'s exit code counts.',
      checksReviewsTitle: 'Checks and reviews',
      checksReviewsHint: 'What sensencajo runs and skips in each folder. Only you set these.',
      checkCommandLabel: 'Check command',
      checkPlaceholder: 'npm test',
      checkFilesLabel: 'Check files',
      checkFilesHint: 'Files the check depends on, one glob per line. A thread that changes one is sent back before its check runs, unless its scope names the file.',
      checkFilesPlaceholder: 'vitest.config.*\ntest/baseline/**',
      reviewSkipLabel: 'Skip review',
      reviewSkipPlaceholder: 'CHANGELOG.md\ndocs/**',
      reviewSkipHint: 'Files whose changes alone owe no new review once a thread has had one, one glob per line.',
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
      threadList: 'Threads',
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
      needYou: '{n} need you',
      workingCount: '{n} working',
      spend7: 'Spend, last 7 days',
      today: 'today',
      weekLine: '{week} this week',
      budgetLine: 'dashed: {sum} budget',
      spendByProject: 'Spend by project, today',
      noSpendToday: 'Nothing spent today.',
      splitLine: 'Coordinators {c} · threads {t}',
      threadsToday: 'Threads today',
      doneCount: 'done',
      needYouLabel: 'Need you',
      workingLabel: 'Working',
      queuedLabel: 'Queued',
      cacheTitle: 'Cache',
      cached: 'cached',
      cacheCaption: 'of input tokens, today',
      cacheRange: '7 days: {first}% to {today}%',
      filterOpen: 'Open {n}',
      filterHistory: 'History {n}',
      allProjects: 'All projects',
      needsYou: 'Needs you',
      inProgress: 'In progress',
      noOpen: 'No open threads.',
      noHistory: 'No resolved or archived threads.',
      stateReviewOwed: 'Review owed',
      stateCheckFailed: 'Check failed',
      stateAsks: 'Asks you',
      stateBlocked: 'Blocked',
      stateRolloverDue: 'Rollover due',
      statePaused: 'Paused',
      stateWorking: 'Working',
      stateIdle: 'Idle',
      stateQueued: 'Queued',
      stateResolved: 'Resolved',
      stateArchived: 'Archived',
      stateReadyToMerge: 'Ready to merge',
      stateCiFailed: 'CI failed',
      stateMergeConflict: 'Merge conflict',
      stateReviewNotSettled: 'Review not settled',
      statePrFailed: 'PR not opened',
      stateFixing: 'Fixing',
      statePrOpening: 'Opening PR',
      stateChecksRunning: 'Checks running',
      stateAwaitingReview: 'Awaiting review',
      stateMerged: 'Merged',
      statePrClosed: 'PR closed',
      prNumber: '#{n}',
      afterRounds: 'after {n} rounds',
      roundOf: 'Round {k} of {limit}',
      roundDue: 'Round {k} of {limit} due',
      openPr: 'Open PR',
      openPrOf: 'Open the pull request of {task}',
      retryPr: 'Retry PR',
      retryPrOf: 'Retry the pull request of {task}',
      fixAgain: 'Fix again',
      fixAgainOf: 'Allow one more round for {task}',
      prActionFailed: 'Not done: {reason}',
      pushFailed: 'Last push failed: {error}',
      pullList: 'Pull requests',
      noPulls: 'No open pull requests.',
      pullsLoading: 'Reading pull requests…',
      pullsNotRead: 'Not read: {reason}',
      byAuthor: 'by {author}',
      draft: 'Draft',
      prChecksSuccess: 'Checks passed',
      prChecksFailure: 'Checks failed',
      prChecksPending: 'Checks running',
      reviewApproved: 'Approved',
      reviewChangesRequested: 'Changes requested',
      reviewReviewRequired: 'Review required',
      openPrNumber: 'Open pull request #{n}',
      agoNow: '<1 min ago',
      agoMin: '{n} min ago',
      agoHour: '{n} h ago',
      agoDay: '{n} d ago',
      doneAgo: 'Done {ago}',
      exitAgo: 'Exit {code} · {ago}',
      stepN: 'Step {n}',
      startsAt: 'Starts {time} · {factor}×',
      startsUnchecked: 'Start not checked yet',
      idleAgo: 'Idle {ago}',
      since: 'Since {time}',
      rolloverTask: 'Coordinator context {k}, past Roll over at {limit}',
      pausedByYou: 'Paused by you',
      pausedFor: 'Paused: {reason} reached',
      review: 'Review',
      reviewOf: 'Review {task}',
      seeFailure: 'See failure',
      openSession: 'Open session',
      openSessionOf: 'Open the session of {task}',
      backTo: 'Back to {name} in Sensencajo',
      copyBranch: 'Copy branch',
      copyBranchOf: 'Copy the branch of {task}',
      copyPath: 'Copy path',
      copyPathOf: 'Copy the worktree path of {task}',
      cancelFailedShort: 'Not cancelled',
      noReport: 'No report yet.',
      named: 'shown',
      notNamed: 'not shown',
      settledByCi: 'settled by CI',
      settledByOwner: 'settled by the owner',
      turnN: 'Turn {n}',
      tokensLine: '{total} tokens · {share}% cached',
      contextK: 'context {k}',
      noCheck: 'no check command set',
      projectsTitle: 'Projects',
      archivedProjectsTitle: 'Archived projects',
      needsYouFirst: 'needs you first',
      colProject: 'Project',
      colThreads: 'Threads',
      colContext: 'Coordinator context',
      colToday: 'Today',
      projNeed: '{n} need you',
      watchingPulls: 'Watching {n} pull requests',
      watchingPullsOne: 'Watching {n} pull request',
      projRules: '{n} rules proposed',
      projRulesOne: '{n} rule proposed',
      rulesTitle: 'Proposed rules',
      rulesCaption: 'The coordinator learned these from your threads. Added rules reach every new session, or every review.',
      ruleForThreads: 'For threads',
      ruleForReviews: 'For reviews',
      ruleWhy: 'Why: {why}',
      ruleSeenIn: 'Seen in:',
      ruleAdd: 'Add to rules',
      ruleDismiss: 'Dismiss',
      ruleFailed: 'Not saved: {reason}',
      projProgress: '{n} in progress',
      projNone: 'no open threads',
      noCoordinatorShort: 'no coordinator',
      contextOf: '{k} of {limit}',
      contextDue: '{k} rollover due',
      ofBudget: '{spent} of {budget}',
      noBudgetLine: '{spent} no budget',
      openOf: 'Open {name}',
      archivedN: 'Archived {n}',
      activeProjects: 'Active projects',
      noArchived: 'No archived projects.',
      pageRange: '{a}–{b} of {total}',
      previous: 'Previous',
      next: 'Next',
      projectCaption: '{folder} · {preset} preset · {n} threads so far',
      ofContext: 'of {limit} context',
      contextWord: 'context',
      contextChart: 'Coordinator context, last turns',
      rollsOverAt: 'Roll over at {limit}',
      lastTurns: 'Last {n} turns',
      rolledOver: 'rolled over {n} times',
      rolledOverOne: 'rolled over {n} time',
      costToday: '{cost} today',
      spendTitle: 'Spend',
      todayNoBudget: 'today · no daily budget',
      ofDaily: 'of {budget} today · dashed line: daily budget',
      legendCoordinator: 'Coordinator {cost}',
      legendThreads: 'Threads {cost}',
      qualityTitle: 'Quality',
      qualityCaption: 'last 8 done reports',
      square_passed: '{task}: check passed · turn {turn}',
      square_failed: '{task}: check failed · turn {turn}',
      square_none: '{task}: no check · turn {turn}',
      firstTry: 'First-try pass {p} of {done}.',
      firstTryNoCheck: 'No check command is set, so no report could pass one. Set one in Settings to measure it.',
      criteriaNamedLabel: 'Criteria shown',
      criteriaOf: '{named} of {total} criteria',
      reviewsOwedLabel: 'Reviews owed',
      reviewsLabel: 'Reviews',
      reviewsLine: '{reviews} recorded · {broken} broken lines · {unproven} unproven',
      setupTitle: 'Setup',
      editInSettings: 'Edit in Settings',
      none: 'none',
      folders: 'Folders',
      presetWord: 'Preset',
      checkCommand: 'Check command',
      setupDaily: 'Daily budget',
      setupWeekly: 'Weekly budget',
      pauseOn: 'pause when reached: on',
      pauseOff: 'pause when reached: off',
      openThreads: 'Open threads',
      upTo: 'up to {n}',
      rolloverAt: 'Roll over at',
      never: 'never',
      modelsWord: 'Models',
      modelsLine: '{thread}{effort} · coordinator {coordinator}',
      effortPart: ', {effort} effort',
      dshDefault: 'DSH default',
    }

    // Controls copy their host primitive (@deepseek-ai/dsh-client-ui-primitives/src/client), named under sensencajo-
    // and reading only --dsw-* tokens; no Harness Client package is loaded (0001 row 5).
    const CSS = `
.sensencajo-page { height: 100%; overflow: auto; padding: 24px 32px; box-sizing: border-box; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-size: 14px; }
.sensencajo-page { container-type: inline-size; --sensencajo-series: #257de0; --sensencajo-today: #5b9cf0; --sensencajo-series-2: #f47230; }
body[data-ds-dark-theme] .sensencajo-page { --sensencajo-series: #338ced; --sensencajo-today: #7AAAFF; --sensencajo-series-2: #e76624; }
.sensencajo-page h1 { font-size: 24px; line-height: 32px; font-weight: 600; margin: 0 0 2px; }
.sensencajo-page h1[data-size="lg"] { font-size: 30px; line-height: 38px; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensencajo-caption { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.sensencajo-attention, .sensencajo-caption .sensencajo-attention { color: var(--dsw-alias-state-error-primary); }
[data-level="soft"], .sensencajo-paused-text { color: var(--dsw-alias-state-warn-primary); }
[data-level="cap"] { color: var(--dsw-alias-state-error-primary); }
.sensencajo-note { color: var(--dsw-alias-label-secondary); margin: 16px 0; }
.sensencajo-error { color: var(--dsw-alias-state-error-primary); margin: 16px 0; }
.sensencajo-header { display: flex; align-items: center; gap: 10px; min-width: 0; }
.sensencajo-header-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.sensencajo-spacer { flex: 1; }
.sensencajo-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.sensencajo-link { padding: 0; border: none; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.sensencajo-link:hover { text-decoration: underline; }
.sensencajo-back { margin-bottom: 8px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.sensencajo-link:focus-visible, .sensencajo-task:focus-visible, .sensencajo-switch-item:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.sensencajo-panel-card { min-width: 0; box-sizing: border-box; padding: 16px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.sensencajo-panel-card > * + * { margin-top: 6px; }
.sensencajo-card-title { margin: 0; font-size: 13px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.sensencajo-hero { font-size: 28px; line-height: 34px; font-weight: 600; font-variant-numeric: tabular-nums; }
.sensencajo-cards { display: grid; grid-template-columns: 346px 296px minmax(0, 1fr) minmax(0, 1fr); gap: 12px; margin-top: 20px; }
@container (max-width: 936px) { .sensencajo-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.sensencajo-chart { display: block; overflow: visible; }
.sensencajo-chart path { fill: var(--sensencajo-series); }
.sensencajo-chart path[data-today] { fill: var(--sensencajo-today); }
.sensencajo-chart text { fill: var(--dsw-alias-label-tertiary); font-size: 10px; }
.sensencajo-chart text[data-today] { fill: var(--dsw-alias-label-primary); }
.sensencajo-budget { stroke: var(--dsw-alias-label-secondary); stroke-width: 1; stroke-dasharray: 4 3; }
.sensencajo-line { fill: none; stroke: var(--sensencajo-series); stroke-width: 2; stroke-linejoin: round; }
.sensencajo-hit { fill: transparent; }
.sensencajo-chart[data-hovering] path:not([data-hover]) { opacity: 0.5; }
.sensencajo-tip { pointer-events: none; }
.sensencajo-tip rect { fill: var(--dsw-alias-bg-layer-3); stroke: var(--dsw-alias-border-l1); stroke-width: 0.5; }
.sensencajo-chart .sensencajo-tip text { fill: var(--dsw-alias-label-primary); font-size: 11px; font-variant-numeric: tabular-nums; }
.sensencajo-end { fill: var(--sensencajo-series); stroke: var(--dsw-alias-bg-layer-1); stroke-width: 2; }
.sensencajo-bars { display: flex; flex-direction: column; gap: 6px; }
.sensencajo-bar-row { display: grid; grid-template-columns: 96px minmax(0, 1fr) 56px; align-items: center; gap: 8px; font-size: 12px; }
.sensencajo-bar-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); }
.sensencajo-bar-track { height: 8px; }
.sensencajo-bar { display: block; height: 8px; border-radius: 0 4px 4px 0; background: var(--sensencajo-series); }
.sensencajo-counts { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; margin: 8px 0 0; font-size: 13px; }
.sensencajo-counts dt { color: var(--dsw-alias-label-secondary); }
.sensencajo-counts dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.sensencajo-list-card { margin-top: 16px; padding: 0; overflow: hidden; }
.sensencajo-list-card > * + * { margin-top: 0; }
.sensencajo-card-head { display: flex; align-items: center; gap: 12px; padding: 12px 20px; }
.sensencajo-head-end { margin-left: auto; }
.sensencajo-filter { padding: 0 20px 8px; }
.sensencajo-switch { display: inline-flex; padding: 2px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); }
.sensencajo-switch-item { height: 26px; padding: 0 10px; border: none; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; }
.sensencajo-switch-item[aria-pressed="true"] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.sensencajo-zone { margin-bottom: 8px; background: rgba(242, 90, 90, 0.05); border-block: 1px solid rgba(242, 90, 90, 0.2); }
.sensencajo-progress { margin: 12px 0 8px; }
.sensencajo-group-label { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 20px; font-size: 13px; font-weight: 600; }
.sensencajo-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; box-sizing: border-box; padding: 0 7px; border-radius: 10px; background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 500; white-space: nowrap; }
.sensencajo-count[data-tone="red"] { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent); color: var(--dsw-alias-state-error-primary); }
.sensencajo-trow { display: grid; grid-template-columns: 136px minmax(0, 1fr) 160px 64px 112px; grid-template-rows: minmax(44px, auto); column-gap: 12px; align-items: center; padding: 0 20px; }
.sensencajo-rows[data-project] .sensencajo-trow { grid-template-columns: 136px minmax(0, 1fr) 112px 160px 64px 112px; }
.sensencajo-trow + .sensencajo-trow { border-top: 0.5px solid var(--dsw-alias-border-l1); }
.sensencajo-page [data-click] { cursor: pointer; }
.sensencajo-page [data-click]:not([data-open]):hover { background: var(--dsw-alias-interactive-bg-hover); }
.sensencajo-trow[data-open] > .sensencajo-task, .sensencajo-trow[data-open] > .sensencajo-task-cell > .sensencajo-task { font-weight: 600; }
.sensencajo-task { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0; border: none; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; text-align: left; }
button.sensencajo-task { cursor: pointer; }
.sensencajo-state { display: flex; align-items: center; gap: 8px; font-size: 13px; white-space: nowrap; color: var(--dsw-alias-label-secondary); }
[data-tone="red"] { color: var(--dsw-alias-state-error-primary); }
[data-tone="amber"] { color: var(--dsw-alias-state-warn-primary); }
[data-tone="blue"] { color: var(--dsw-alias-state-business-primary); }
[data-tone="green"] { color: var(--dsw-alias-state-success-primary); }
.sensencajo-task-cell { display: flex; align-items: baseline; min-width: 0; }
.sensencajo-prno { flex: none; margin-left: 8px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.sensencajo-dot { flex: none; box-sizing: border-box; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.sensencajo-dot[data-ring] { background: transparent; border: 1.5px solid currentColor; }
.sensencajo-dot[data-tone="blue"] { animation: sensencajo-pulse 1.6s ease-in-out infinite; }
@keyframes sensencajo-pulse { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .sensencajo-dot[data-tone="blue"] { animation: none; } }
.sensencajo-col-project, .sensencajo-signal { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.sensencajo-cost { text-align: right; font-size: 13px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); }
.sensencajo-action { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; min-width: 0; }
.sensencajo-detail { grid-column: 2 / -1; display: flex; flex-direction: column; gap: 8px; padding: 0 0 12px; cursor: auto; }
.sensencajo-rule { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; }
.sensencajo-rule + .sensencajo-rule { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.sensencajo-rule-text { margin: 0; white-space: pre-wrap; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); }
.sensencajo-report { max-height: 240px; overflow: auto; margin: 0; white-space: pre-wrap; font: inherit; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.sensencajo-criteria { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; font-size: 13px; }
.sensencajo-criteria li { display: flex; align-items: center; gap: 8px; }
.sensencajo-criteria li[data-named="true"] > svg { color: var(--dsw-alias-state-success-primary); }
.sensencajo-dash { width: 14px; text-align: center; color: var(--dsw-alias-label-tertiary); }
.sensencajo-detail-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sensencajo-pull { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 6px 20px; box-sizing: border-box; }
.sensencajo-pull + .sensencajo-pull { border-top: 0.5px solid var(--dsw-alias-border-l1); }
.sensencajo-pull-main { flex: 1; min-width: 0; }
.sensencajo-pull-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--dsw-alias-label-primary); }
.sensencajo-pull-note { padding: 0 20px 8px; }
.sensencajo-empty-threads { padding: 12px 20px; color: var(--dsw-alias-label-tertiary); font-size: 13px; }
.sensencajo-table { font-size: 13px; }
.sensencajo-prow { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.2fr) 160px 160px 112px; column-gap: 12px; align-items: center; min-height: 52px; padding: 0 20px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.sensencajo-prow-head { min-height: 32px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.sensencajo-pname { display: flex; flex-direction: column; min-width: 0; }
.sensencajo-pname > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensencajo-pname > .sensencajo-link { font-weight: 600; }
.sensencajo-metric { display: flex; flex-direction: column; gap: 4px; font-variant-numeric: tabular-nums; }
.sensencajo-chevron { display: inline-flex; color: var(--dsw-alias-label-tertiary); }
.sensencajo-meter { display: block; height: 4px; border-radius: 2px; background: var(--dsw-alias-bg-layer-3); overflow: hidden; }
.sensencajo-meter > span { display: block; height: 100%; border-radius: 2px; background: var(--sensencajo-series); }
.sensencajo-meter[data-level="soft"] > span { background: var(--dsw-alias-state-warn-primary); }
.sensencajo-meter[data-level="cap"] > span { background: var(--dsw-alias-state-error-primary); }
.sensencajo-table-foot { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.sensencajo-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 16px; }
.sensencajo-pair > .sensencajo-panel-card { padding: 16px 20px; }
.sensencajo-pair > .sensencajo-panel-card > * + * { margin-top: 10px; }
.sensencajo-card-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 28px; }
.sensencajo-figure-value { font-size: 22px; line-height: 28px; font-weight: 600; font-variant-numeric: tabular-nums; }
.sensencajo-chart .sensencajo-line-label { fill: var(--dsw-alias-label-secondary); }
.sensencajo-page .sensencajo-key[data-part="1"] { background: var(--sensencajo-series); }
.sensencajo-page .sensencajo-key[data-part="2"] { background: var(--sensencajo-series-2); }
.sensencajo-chart path[data-part="2"] { fill: var(--sensencajo-series-2); }
.sensencajo-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; font-size: 12px; font-variant-numeric: tabular-nums; }
.sensencajo-legend > span { display: inline-flex; align-items: center; gap: 6px; }
.sensencajo-key { width: 8px; height: 8px; border-radius: 2px; }
.sensencajo-squares { display: flex; gap: 4px; }
.sensencajo-square { width: 20px; height: 20px; border-radius: 4px; background: var(--dsw-alias-bg-layer-3); }
.sensencajo-square[data-check="passed"] { background: var(--dsw-alias-state-success-primary); }
.sensencajo-square[data-check="failed"] { background: var(--dsw-alias-state-warn-primary); }
.sensencajo-sentence { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.sensencajo-facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 16px; margin: 0; font-size: 13px; line-height: 20px; }
.sensencajo-facts dt { color: var(--dsw-alias-label-secondary); }
.sensencajo-facts dd { min-width: 0; margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.sensencajo-muted { color: var(--dsw-alias-label-tertiary); }
/* The page pads 32px a side: 936px and 656px of content are 1000px and 720px of panel (0028 row 24). */
@container (max-width: 656px) {
  .sensencajo-rows[data-project] .sensencajo-trow { grid-template-columns: 136px minmax(0, 1fr) 160px 64px 112px; }
  .sensencajo-col-project, .sensencajo-col-context { display: none; }
  .sensencajo-prow { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.2fr) 140px 112px; }
  .sensencajo-pair { grid-template-columns: minmax(0, 1fr); }
}

/* Button.module.css */
.sensencajo-button { box-sizing: border-box; display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 4px; height: 36px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-md); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; white-space: nowrap; cursor: pointer; }
.sensencajo-button[data-size="sm"] { height: 28px; padding: 0 10px; border-radius: var(--dsw-radius-sm); font-size: 12px; line-height: 18px; }
.sensencajo-back-name { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensencajo-button[data-variant="primary"] { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.sensencajo-button[data-variant="outline"] { box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l3); }
.sensencajo-button:disabled { cursor: not-allowed; opacity: 0.4; }
@media (hover: hover) {
  .sensencajo-button[data-variant="primary"]:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
  .sensencajo-button:not([data-variant="primary"]):hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.sensencajo-button[data-variant="ghost"]:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
.sensencajo-button:focus-visible, .sensencajo-selector:focus-visible, .sensencajo-modal-close:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }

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
.sensencajo-modal[data-wide] { width: min(800px, 100%); }
.sensencajo-folder { display: flex; flex-direction: column; }
.sensencajo-folder-path { margin: 0; padding: 16px 0 0; font-weight: 400; font-family: var(--dsw-font-mono, monospace); font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
textarea.sensencajo-input[data-code] { min-height: auto; font-family: var(--dsw-font-mono, monospace); font-size: 13px; line-height: 20px; field-sizing: content; }
textarea.sensencajo-input[data-code='command'] { min-height: calc(3lh + 17px); max-height: calc(12lh + 17px); }
textarea.sensencajo-input[data-code='names'] { min-height: calc(6lh + 17px); max-height: calc(12lh + 17px); }
textarea.sensencajo-input[data-code='globs'] { min-height: calc(2lh + 17px); max-height: calc(8lh + 17px); }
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

    // The six actions' icons (0028 row 14), from the same artwork.
    const PlusIcon = () => outline('0 0 16 16', 14, 'M8 2V14', 'M2 8H14')
    const OpenIcon = () => h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 },
      h('path', { stroke: 'none', fill: 'currentColor', d: 'M11.7256 2.77441C12.5538 2.77469 13.2256 3.44616 13.2256 4.27441V10.1416H12.2256V4.27441C12.2256 3.99844 12.0015 3.77469 11.7256 3.77441H5.7207V2.77441H11.7256Z' }),
      h('path', { vectorEffect: 'non-scaling-stroke', d: 'M2.77441 13.2255L12.3756 3.62427' }))
    const RefreshIcon = () => outline('0 0 16 16', 14,
      'M14.5001 8C14.5 9.28552 14.1188 10.5422 13.4045 11.611C12.6903 12.6799 11.6752 13.5129 10.4875 14.0049C9.29982 14.4968 7.99295 14.6255 6.73212 14.3747C5.4713 14.124 4.31314 13.505 3.4041 12.596C2.49514 11.687 1.87614 10.5288 1.62537 9.26798C1.37459 8.00716 1.50331 6.70028 1.99525 5.51261C2.48719 4.32494 3.32025 3.30981 4.3891 2.59557C5.45795 1.88134 6.71458 1.50008 8.0001 1.5C9.9001 1.5 11.7001 2.3 13.0001 3.6L14.5001 5.1',
      'M14.4999 1.5V5.1H10.8999')
    const CIRCLE = 'M8 14.5C11.5899 14.5 14.5 11.5899 14.5 8C14.5 4.41015 11.5899 1.5 8 1.5C4.41015 1.5 1.5 4.41015 1.5 8C1.5 11.5899 4.41015 14.5 8 14.5Z'
    const PlayIcon = () => outline('0 0 16 16', 14, CIRCLE,
      'M10.3329 7.91346C10.3996 7.95195 10.3996 8.04818 10.3329 8.08667L6.78304 10.1362C6.71638 10.1747 6.63304 10.1266 6.63304 10.0496L6.63304 5.95055C6.63304 5.87357 6.71638 5.82546 6.78304 5.86395L10.3329 7.91346Z')
    const PauseIcon = () => outline('0 0 16 16', 14, CIRCLE, 'M6.5 5V11', 'M9.5 5V11')
    const ChevronRightIcon = () => outline('1 1 14 14', 14, 'M6 12L9.29289 8.70711C9.68342 8.31658 9.68342 7.68342 9.29289 7.29289L6 4')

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

    /** Read `url` now and again every refreshMs its answer names, 5 seconds after a failure; returns the stop. */
    function poll(url, onData, onError) {
      let timer
      let stopped = false
      const controller = new AbortController()
      const load = async () => {
        let delay = 5000
        try {
          const response = await fetch(url, { credentials: 'same-origin', signal: controller.signal })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const data = await response.json()
          if (stopped) return
          delay = data.refreshMs || delay
          onData(data)
        } catch (error) {
          if (stopped) return
          onError?.(error)
        }
        if (!stopped) timer = setTimeout(load, delay)
      }
      load()
      return () => {
        stopped = true
        clearTimeout(timer)
        controller.abort()
      }
    }

    /** Fetch the host's panel state now and every refreshMs while mounted; reload() fetches again now. */
    function usePanelState() {
      const [state, setState] = React.useState({ loading: true })
      const [generation, setGeneration] = React.useState(0)
      React.useEffect(() => poll('/sensencajo/state',
        (data) => setState({ data: scrubOwn(data) }),
        (error) => setState((previous) => ({ ...previous, loading: false, error: String(error?.message ?? error) }))), [generation])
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
    function Modal({ title, onClose, footer, wide = false, children, t }) {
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
        h('div', { className: 'sensencajo-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, ref: dialog, ...(wide ? { 'data-wide': '' } : {}) },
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

    /** Under a reviewer model DSH keeps from agents (0047 p1#10); `allowed` is the state's subagentModels, null with DSH's switch off. */
    function ReviewerWarning({ value, allowed, t }) {
      if (!value?.model || allowed === undefined || allowed?.includes(`${value.provider}/${value.model}`)) return null
      return h('p', { className: 'sensencajo-caption', role: 'note' }, t('reviewerRefused'))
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
      if (!sameModel(form.reviewerModel, project.reviewerModel)) {
        Object.assign(changes, { reviewerProvider: form.reviewerModel.provider, reviewerModel: form.reviewerModel.model, reviewerEffort: form.reviewerModel.effort ?? '' })
      }
      if (form.preset !== project.preset) changes.preset = form.preset
      if (form.coordinatorPreset !== (project.coordinatorPreset ?? '')) changes.coordinatorPreset = form.coordinatorPreset
      if (form.memory.trim() !== project.memory) changes.memory = form.memory.trim()
      if (form.rules.trim() !== (project.rules ?? '')) changes.rules = form.rules.trim()
      if (form.reviewRules.trim() !== (project.reviewRules ?? '')) changes.reviewRules = form.reviewRules.trim()
      if (form.dirs.join('\n') !== project.dirs.join('\n')) changes.dirs = form.dirs
      // Only the checks that changed, of folders the save keeps (0016 row 7).
      const checks = Object.fromEntries(Object.entries(form.checks ?? {}).map(([dir, command]) => [dir, command.trim()])
        .filter(([dir, command]) => form.dirs.includes(dir) && command !== (project.checks?.[dir] ?? '')))
      if (Object.keys(checks).length > 0) changes.checks = checks
      // Check files the same way, compared as their globs (0034 row 7).
      // One glob per line or comma (0039 row 5).
      const globs = (text) => text.split(/[,\n]/).map((glob) => glob.trim()).filter((glob) => glob !== '').join(', ')
      const checkFiles = Object.fromEntries(Object.entries(form.checkFiles ?? {}).map(([dir, text]) => [dir, globs(text)])
        .filter(([dir, text]) => form.dirs.includes(dir) && text !== (project.checkFiles?.[dir] ?? []).join(', ')))
      if (Object.keys(checkFiles).length > 0) changes.checkFiles = checkFiles
      // Skip review the same way (0037 row 3).
      const reviewSkip = Object.fromEntries(Object.entries(form.reviewSkip ?? {}).map(([dir, text]) => [dir, globs(text)])
        .filter(([dir, text]) => form.dirs.includes(dir) && text !== (project.reviewSkip?.[dir] ?? []).join(', ')))
      if (Object.keys(reviewSkip).length > 0) changes.reviewSkip = reviewSkip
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
      if (form.pullRequests !== (project.pullRequests === true)) changes.pullRequests = form.pullRequests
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

    /** POST `body` as JSON to `url`: the reply, or an Error with the host's refusal. */
    async function post(url, body) {
      const response = await fetch(url, {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      })
      const reply = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(reply.error ?? `HTTP ${response.status}`)
      return reply
    }

    /**
     * What outlives the page: DSH unmounts it when it clears an archived session it last showed, and the panel then
     * selects itself again (0028 rows 1, 29). The view, the thread Archive dialog's job, and how long to hold the panel.
     */
    const kept = { view: { view: 'dashboard' }, archive: undefined, projectArchive: undefined, holdUntil: 0, notify: undefined, reload: undefined }
    /** Run an archive with the panel held while it is in flight and for 3 s after. */
    const holding = async (run) => {
      kept.holdUntil = Infinity
      try { return await run() } finally { kept.holdUntil = Date.now() + 3000 }
    }

    /** POST `body` as JSON to `url`; resolves to the reply, or undefined after a refusal, which `state.error` holds. */
    function useSave(url) {
      const [state, setState] = React.useState({ saving: false })
      const save = async (body) => {
        setState({ saving: true })
        try {
          const reply = await post(url, body)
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

    function SettingsModal({ project: polled, forge = false, subagentModels, onClose, onSaved, onDialog, t }) {
      // The project as the modal opened: a later poll must not turn an edit made elsewhere into a change of ours.
      const [project] = React.useState(polled)
      const { models, presets } = useChoices()
      const [form, setForm] = React.useState(() => ({
        threadModel: project.threadModel, coordinatorModel: project.coordinatorModel, reviewerModel: project.reviewerModel ?? { provider: '', model: '', effort: '' }, preset: project.preset, coordinatorPreset: project.coordinatorPreset ?? '',
        memory: project.memory, rules: project.rules ?? '', reviewRules: project.reviewRules ?? '', dirs: project.dirs, checks: project.checks ?? {},
        checkFiles: Object.fromEntries(Object.entries(project.checkFiles ?? {}).map(([dir, globs]) => [dir, globs.join('\n')])),
        reviewSkip: Object.fromEntries(Object.entries(project.reviewSkip ?? {}).map(([dir, globs]) => [dir, globs.join('\n')])),
        budget: Object.fromEntries(['daily', 'weekly'].map((period) => [period, String(project.budget?.[period] ?? '')])),
        maxThreadsPerDay: String(project.maxThreadsPerDay ?? ''), pauseAtBudget: project.pauseAtBudget === true,
        pullRequests: project.pullRequests === true,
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
      return h(Modal, { title: fill(t('settingsOf'), { name: project.name }), onClose, footer, wide: true, t },
        h(Group, { title: t('models') },
          h(ModelField, { label: t('threadModel'), value: form.threadModel, models, effort: true, onChange: (threadModel) => set({ threadModel }), t }),
          h(ModelField, { label: t('coordinatorModel'), value: form.coordinatorModel, models, effort: true, onChange: (coordinatorModel) => set({ coordinatorModel }), t }),
          // Empty: the reviewer model in Settings (0031 row 17).
          h(ModelField, { label: t('reviewerModel'), value: form.reviewerModel, models, effort: true, onChange: (reviewerModel) => set({ reviewerModel }), t }),
          h(ReviewerWarning, { value: form.reviewerModel, allowed: subagentModels, t })),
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
        h(Group, { title: t('reviewRulesLabel'), hint: t('reviewRulesHint') },
          h('div', { className: 'sensencajo-srow', 'data-column': '' },
            h('textarea', { className: 'sensencajo-input', rows: 4, 'aria-label': t('reviewRulesLabel'), value: form.reviewRules, onChange: (event) => set({ reviewRules: event.target.value }) }))),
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
        // Off without DSH's forge, which reads and binds the pull requests; one already on can still be turned off (0005 row 4).
        h(Group, { title: t('pullsLabel'), hint: forge ? undefined : t('pullsNeedForge') },
          h(Row, { title: t('pullRequests') },
            h('input', {
              type: 'checkbox', 'aria-label': t('pullRequests'), checked: form.pullRequests, disabled: !forge && !form.pullRequests,
              onChange: (event) => set({ pullRequests: event.target.checked }),
            }))),
        // One card per saved folder: what runs and what is skipped there; a folder added in this save gets its card once
        // saved (0039 rows 2-5).
        // Group's own markup, with a card per folder in place of its one card (0039 row 2).
        h('section', { className: 'sensencajo-group' },
          h('h3', { className: 'sensencajo-group-title' }, t('checksReviewsTitle')),
          h('p', { className: 'sensencajo-hint' }, t('checksReviewsHint')),
          project.dirs.filter((dir) => form.dirs.includes(dir)).map((dir) => {
            const field = (key, label, hint, code, placeholder, rows) => h('div', { className: 'sensencajo-srow', 'data-column': '' },
              h('div', { className: 'sensencajo-srow-text' },
                h('div', { className: 'sensencajo-srow-title' }, t(label)),
                h('p', { className: 'sensencajo-srow-desc' }, t(hint))),
              h('textarea', {
                className: 'sensencajo-input', 'data-code': code, rows, 'aria-label': `${t(label)}: ${dir}`, placeholder: t(placeholder),
                spellCheck: false, autoCorrect: 'off', autoCapitalize: 'off',
                value: form[key][dir] ?? '', onChange: (event) => set({ [key]: { ...form[key], [dir]: event.target.value } }),
              }))
            return h('div', { key: dir, className: 'sensencajo-card sensencajo-folder' },
              h('h4', { className: 'sensencajo-folder-path' }, dir),
              field('checks', 'checkCommandLabel', 'checksHint', 'command', 'checkPlaceholder', 3),
              field('checkFiles', 'checkFilesLabel', 'checkFilesHint', 'globs', 'checkFilesPlaceholder', 2),
              field('reviewSkip', 'reviewSkipLabel', 'reviewSkipHint', 'globs', 'reviewSkipPlaceholder', 2))
          })))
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
            const { prices, ladder, runawayUsd, maxStepsPerTurn, rolloverTokens, threadCompactTokens, coordinatorHiddenTools, ...rest } = data.defaults
            const defaults = {
              ...rest, runawayUsd: String(runawayUsd ?? 1), maxStepsPerTurn: String(maxStepsPerTurn ?? 100),
              rolloverTokens: String(rolloverTokens ?? 150000), threadCompactTokens: String(threadCompactTokens ?? 150000),
              coordinatorHiddenTools: (coordinatorHiddenTools ?? []).join('\n'),
            }
            setLoaded({ defaults, prices: prices ?? [], ladder: ladder ?? [], subagentModels: data.subagentModels })
            setForm(defaults)
          },
          (e) => setLoaded({ error: String(e?.message ?? e) }))
      }, [])
      const set = (patch) => setForm((previous) => ({ ...previous, ...patch }))
      const changes = form === undefined ? {} : defaultChanges(loaded.defaults, form)
      // The names count, not the text: a stray blank line must not store today's default for good (0048 row 4).
      const names = (text) => (text ?? '').split(/[\n,]/).map((name) => name.trim()).filter(Boolean)
      if (changes.coordinatorHiddenTools !== undefined && names(changes.coordinatorHiddenTools).join() === names(loaded.defaults.coordinatorHiddenTools).join()) delete changes.coordinatorHiddenTools
      const dirty = Object.keys(changes).length > 0
      const onSave = async () => {
        const saved = form
        // A number goes as one; text that is no number goes as typed, for the host to refuse.
        const number = (text) => text !== '' && Number.isFinite(Number(text)) ? Number(text) : text
        const body = { ...changes }
        for (const key of ['runawayUsd', 'maxStepsPerTurn', 'rolloverTokens', 'threadCompactTokens']) if (changes[key] !== undefined) body[key] = number(changes[key].trim())
        if (body.coordinatorHiddenTools !== undefined) body.coordinatorHiddenTools = names(body.coordinatorHiddenTools)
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
          h('div', { className: 'sensencajo-srow', 'data-column': '' },
            h('div', { className: 'sensencajo-srow-text' },
              h('div', { className: 'sensencajo-srow-title' }, t('hiddenToolsLabel')),
              h('p', { className: 'sensencajo-srow-desc' }, t('hiddenToolsHint'))),
            h('textarea', {
              className: 'sensencajo-input', 'data-code': 'names', rows: 6, 'aria-label': t('hiddenToolsLabel'),
              spellCheck: false, autoCorrect: 'off', autoCapitalize: 'off',
              value: form.coordinatorHiddenTools, onChange: (event) => set({ coordinatorHiddenTools: event.target.value }),
            })),
          h(PresetField, { label: t('presetLabel'), value: form.defaultPreset, presets, onChange: (defaultPreset) => set({ defaultPreset }), t }),
          h(PresetField, {
            label: t('coordinatorPresetLabel'), value: form.defaultCoordinatorPreset ?? '', presets,
            onChange: (defaultCoordinatorPreset) => set({ defaultCoordinatorPreset }), t,
          })),
        // Read at each review brief, never copied into projects (0031 row 12).
        form !== undefined && h(Group, { title: t('reviewsTitle'), hint: t('reviewerHint') },
          h(ModelField, { label: t('reviewerModel'), value: form.reviewerModel ?? { provider: '', model: '', effort: '' }, models, effort: true, onChange: (reviewerModel) => set({ reviewerModel }), t }),
          h(ReviewerWarning, { value: form.reviewerModel, allowed: loaded.subagentModels, t })),
        form !== undefined && h(Group, { title: t('alertsTitle') },
          h(Row, { title: t('runawayLabel'), hint: t('runawayHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('runawayLabel'), inputMode: 'decimal', value: form.runawayUsd, onChange: (event) => set({ runawayUsd: event.target.value }) })),
          h(Row, { title: t('stepsLabel'), hint: t('stepsHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('stepsLabel'), inputMode: 'numeric', value: form.maxStepsPerTurn, onChange: (event) => set({ maxStepsPerTurn: event.target.value }) })),
          h(Row, { title: t('rolloverLabel'), hint: t('rolloverHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('rolloverLabel'), inputMode: 'numeric', value: form.rolloverTokens, onChange: (event) => set({ rolloverTokens: event.target.value }) })),
          // Under Roll over at: the same problem for threads, solved by DSH's summary (0035 row 1).
          h(Row, { title: t('compactLabel'), hint: t('compactHint') },
            h('input', { className: 'sensencajo-input', 'aria-label': t('compactLabel'), inputMode: 'numeric', value: form.threadCompactTokens, onChange: (event) => set({ threadCompactTokens: event.target.value }) }))),
        form !== undefined && h(LadderGroup, { initial: loaded.ladder, models, t }),
        form !== undefined && h(PricesGroup, { initial: loaded.prices, models, t }),
        form !== undefined && h('div', { className: 'sensencajo-footer' },
          h(Button, { variant: 'primary', disabled: !dirty || state.saving, onClick: onSave }, state.saving ? t('saving') : t('save')),
          state.error !== undefined && h('p', { className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: state.error })),
          state.done && !dirty && h('p', { className: 'sensencajo-hint', role: 'status' }, t('saved'))))
    }

    /** Copies a text the views no longer print (a session id, branch or path); says so for 1.5 s, or that the browser refused (0028 row 13). */
    function CopyButton({ text, label, ariaLabel, t }) {
      const [outcome, setOutcome] = React.useState(undefined)
      React.useEffect(() => {
        if (outcome === undefined) return undefined
        const timer = setTimeout(() => setOutcome(undefined), 1500)
        return () => clearTimeout(timer)
      }, [outcome])
      const copy = async () => {
        try {
          // No clipboard outside a secure context: the TypeError lands here too.
          await navigator.clipboard.writeText(text)
          setOutcome('copied')
        } catch {
          setOutcome('copyFailed')
        }
      }
      return h(Button, { size: 'sm', 'aria-label': ariaLabel, onClick: copy }, outcome === undefined ? label : t(outcome))
    }

    /** Confirm an archive: what DSH's cleanup will do, then the host's report of what it did. */
    const setArchive = (job) => { kept.archive = job; kept.notify?.() }
    /** The thread archive, run outside the dialog so a remount mid-request keeps its outcome (0028 row 29). */
    async function runArchive(stop) {
      const { thread } = kept.archive
      setArchive({ thread, saving: true })
      try {
        const reply = await holding(() => post('/sensencajo/thread/archive', { sessionId: thread.sessionId, stop }))
        kept.reload?.()
        // Kept open so the reason a worktree was kept is read, unless the owner closed it or opened another meanwhile.
        if (kept.archive?.thread === thread) setArchive({ thread, report: reply.text })
      } catch (e) {
        if (kept.archive?.thread === thread) setArchive({ thread, error: String(e?.message ?? e) })
      }
    }

    function ArchiveModal({ job, onClose, t }) {
      const { thread, saving = false, error, report } = job
      const footer = report !== undefined
        ? [h(Button, { key: 'done', variant: 'primary', onClick: onClose }, t('done'))]
        : [
            error !== undefined && h('p', { key: 'message', className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: error })),
            h(Button, { key: 'cancel', variant: 'outline', onClick: onClose }, t('cancel')),
            // DSH also refuses a busy job or schedule, which the panel cannot see, so a refusal offers the stop too.
            (thread.state === 'working' || error !== undefined) && h(Button, { key: 'stop', variant: 'outline', disabled: saving, onClick: () => runArchive(true) }, t('stopAndArchive')),
            h(Button, { key: 'archive', variant: 'primary', disabled: saving, onClick: () => runArchive(false) }, saving ? t('archiving') : t('archive')),
          ]
      return h(Modal, { title: t('archiveTitle'), onClose, footer, t },
        report !== undefined
          ? h('p', { className: 'sensencajo-note', role: 'status' }, report)
          : h('p', { className: 'sensencajo-note' }, fill(t('archiveConfirm'), { task: thread.task, branch: thread.branch })))
    }

    const setBulkArchive = (job) => { kept.bulkArchive = job; kept.notify?.() }
    /** Archive every resolved thread a Threads card lists, one at a time, outside the dialog like the thread archive (0030 row 8). */
    async function runBulkArchive() {
      const { threads } = kept.bulkArchive
      const running = { threads, saving: true }
      setBulkArchive(running)
      const refused = []
      for (const thread of threads) {
        try {
          await holding(() => post('/sensencajo/thread/archive', { sessionId: thread.sessionId, stop: false }))
        } catch (e) {
          refused.push({ task: thread.task, reason: String(e?.message ?? e) })
        }
      }
      kept.reload?.()
      if (kept.bulkArchive === running) setBulkArchive({ threads, archived: threads.length - refused.length, refused })
    }

    function BulkArchiveModal({ job, onClose, t }) {
      const { threads, saving = false, archived, refused = [] } = job
      const short = (task) => { const one = task.replace(/\s+/g, ' ').trim(); return one.length > 80 ? `${one.slice(0, 79)}…` : one }
      const footer = archived !== undefined
        ? [h(Button, { key: 'done', variant: 'primary', onClick: onClose }, t('done'))]
        : [
            h(Button, { key: 'cancel', variant: 'outline', disabled: saving, onClick: onClose }, t('cancel')),
            h(Button, { key: 'archive', variant: 'primary', disabled: saving, onClick: runBulkArchive }, saving ? t('archiving') : t('archive')),
          ]
      return h(Modal, { title: t('archiveResolvedTitle'), onClose, footer, t },
        archived === undefined
          ? h('p', { className: 'sensencajo-note' }, plural(t, 'archiveResolvedConfirm', threads.length))
          : h('div', { role: 'status' },
            h('p', { className: 'sensencajo-note' }, fill(t('archivedKofN'), { k: archived, n: threads.length })),
            refused.map((r, i) => h('p', { key: i, className: 'sensencajo-failed' }, fill(t('archiveRefused'), { task: short(r.task), reason: r.reason })))))
    }

    const setProjectArchive = (job) => { kept.projectArchive = job; kept.notify?.() }
    /** The project archive, run outside its dialog like the thread one, so a remount mid-request keeps a refusal (0028 row 29). */
    async function runProjectArchive(stop) {
      const running = { projectId: kept.projectArchive.projectId, saving: true }
      setProjectArchive(running)
      try {
        await holding(() => post('/sensencajo/project/archive', { projectId: running.projectId, archived: true, stop }))
        kept.reload?.()
        if (kept.projectArchive === running) setProjectArchive(undefined)
      } catch (e) {
        if (kept.projectArchive === running) setProjectArchive({ projectId: running.projectId, error: String(e?.message ?? e) })
      }
    }

    /** Archive a project and, first, its sessions in DSH; Stop and archive while a thread works or after a refusal (0010 row 6). */
    function ProjectArchiveModal({ project, job, onClose, t }) {
      const { saving = false, error } = job
      const open = project.threads.filter((thread) => thread.state !== 'archived')
      const footer = [
        error !== undefined && h('p', { key: 'message', className: 'sensencajo-failed', role: 'alert' }, fill(t('saveFailed'), { reason: error })),
        h(Button, { key: 'cancel', variant: 'outline', onClick: onClose }, t('cancel')),
        (open.some((thread) => thread.state === 'working') || project.coordinator?.state === 'working' || error !== undefined)
          && h(Button, { key: 'stop', variant: 'outline', disabled: saving, onClick: () => runProjectArchive(true) }, t('stopAndArchive')),
        h(Button, { key: 'archive', variant: 'primary', disabled: saving, onClick: () => runProjectArchive(false) }, saving ? t('archiving') : t('archive')),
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
        h(Button, { key: 'unarchive', size: 'sm', variant: 'outline', 'aria-label': fill(t('unarchiveOf'), { name: project.name }), disabled: state.saving, onClick: onUnarchive }, t('unarchive')),
      ]
    }

    /** Pause, or Resume while paused (0026 row 7), each with its host icon (0028 row 14); a refusal shows beside it. */
    function PauseButton({ project, reload, t }) {
      const [state, save] = useSave('/sensencajo/project/pause')
      const paused = project.pausedAt !== undefined
      const onClick = async () => { if (await save({ projectId: project.id, paused: !paused }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t(paused ? 'resumeFailed' : 'pauseFailed'), { reason: state.error })),
        h(Button, { key: 'pause', size: 'sm', variant: 'outline', 'aria-label': fill(t(paused ? 'resumeOf' : 'pauseOf'), { name: project.name }), disabled: state.saving, onClick },
          h(paused ? PlayIcon : PauseIcon), t(paused ? 'resume' : 'pause')),
      ]
    }

    /** Roll over: a fresh coordinator from the old one's handoff (0027 row 4). */
    function RolloverButton({ project, reload, t }) {
      const [state, save] = useSave('/sensencajo/project/rollover')
      const onClick = async () => { if (await save({ projectId: project.id }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('rolloverFailed'), { reason: state.error })),
        h(Button, { key: 'rollover', size: 'sm', variant: 'outline', 'aria-label': fill(t('rolloverOf'), { name: project.name }), disabled: state.saving, onClick }, h(RefreshIcon), t('rollover')),
      ]
    }

    /** Start coordinator on a card without one (0010 row 14); a refusal shows beside it. */
    function StartCoordinator({ project, reload, t }) {
      const [state, save] = useSave('/sensencajo/project/coordinator')
      const onStart = async () => { if (await save({ projectId: project.id }) !== undefined) reload() }
      return [
        h(Button, { key: 'start', size: 'sm', variant: 'outline', 'aria-label': fill(t('startCoordinatorOf'), { name: project.name }), disabled: state.saving, onClick: onStart },
          state.saving ? t('starting') : t('startCoordinator')),
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('startFailed'), { reason: state.error })),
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

    // The Needs you states in their order, then In progress (0028 rows 6-7, 0005 p3#2); each state's colour (row 10).
    const NEEDS = ['reviewOwed', 'readyToMerge', 'ciFailed', 'mergeConflict', 'reviewNotSettled', 'prFailed', 'checkFailed', 'asks', 'blocked', 'rolloverDue', 'paused']
    const PROGRESS = ['working', 'fixing', 'prOpening', 'checksRunning', 'awaitingReview', 'idle', 'queued']
    const HISTORY = ['resolved', 'archived', 'merged', 'prClosed']
    const TONE = {
      reviewOwed: 'red', asks: 'red', blocked: 'red', prFailed: 'red', readyToMerge: 'green', checkFailed: 'amber', rolloverDue: 'amber', paused: 'amber',
      ciFailed: 'amber', mergeConflict: 'amber', reviewNotSettled: 'amber', working: 'blue', fixing: 'blue', checksRunning: 'blue',
    }
    const stateLabel = (state, t) => t(`state${state[0].toUpperCase()}${state.slice(1)}`)
    const STUCK = { checks: 'ciFailed', conflict: 'mergeConflict', review: 'reviewNotSettled' }
    const roundsLeft = (pr) => (pr.rounds ?? 0) < (pr.limit ?? 3)
    /** The state a thread's pull request gives its row; a round is shown due only while one can come (0005 p3#2, p3#3, p3#6). */
    const pullState = (pr, pulls) => (pr.state === 'merged' ? 'merged' : pr.state === 'closed' ? 'prClosed' : pr.state === 'failed' ? 'prFailed'
      : pr.state === 'opening' ? 'prOpening'
      : pr.stuck !== undefined ? STUCK[pr.stuck]
      : pr.round !== undefined ? 'fixing'
      : pr.checks === 'failure' || pr.mergeability === 'conflicting' ? (pulls && roundsLeft(pr) ? 'fixing' : pr.checks === 'failure' ? 'ciFailed' : 'mergeConflict')
      : pr.checks === 'pending' ? 'checksRunning'
      : pr.mergeReady === true ? 'readyToMerge' : 'awaitingReview')
    /** Whether a closed thread's row takes its pull request's state: an archived one only once it merged or closed (0005 p3#6). */
    const pullShown = (thread, project) => thread.pr !== undefined && (thread.state === 'archived' ? ['merged', 'closed'].includes(thread.pr.state)
      : thread.state === 'resolved' && (thread.pr.state !== 'failed' || project?.pullRequests === true))
    /** A thread's state on the views: closed, working, or what it owes the owner, in Needs you order. */
    const threadState = (thread, project) => (pullShown(thread, project) ? pullState(thread.pr, project?.pullRequests === true)
      : thread.state === 'archived' || thread.state === 'resolved' ? thread.state
      // A round's turns are the pull request's, unless the thread asks or is blocked (0005 p3#2).
      : thread.pr?.round !== undefined && thread.lastStatus !== 'question' && thread.lastStatus !== 'blocked' ? 'fixing'
      : thread.state === 'working' ? 'working'
      : thread.reviewOwed ? 'reviewOwed'
      // A failed check counts until a newer report (a question, say) supersedes it.
      : thread.check?.passed === false && thread.check.at >= (thread.lastReportAt ?? 0) ? 'checkFailed'
      : thread.lastStatus === 'question' ? 'asks'
      : thread.lastStatus === 'blocked' ? 'blocked' : 'idle')
    const ago = (at, now, t) => {
      const minutes = Math.floor((now - at) / 60000)
      return minutes < 1 ? t('agoNow') : minutes < 60 ? fill(t('agoMin'), { n: minutes })
        : minutes < 1440 ? fill(t('agoHour'), { n: Math.floor(minutes / 60) }) : fill(t('agoDay'), { n: Math.floor(minutes / 1440) })
    }
    // Local time, as the charts' days are (0028 p2#5).
    const clock = (at) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
    const money = (n) => (n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`)
    const kilo = (n) => `${Math.round(n / 1000)}k`
    const rolloverLimit = (defaults) => defaults?.rolloverTokens ?? 150000
    const contextOf = (coordinator) => coordinator?.context ?? coordinator?.tokens?.used
    const pausedText = (project, t) => (project.pauseReason === 'owner' ? t('pausedByYou') : fill(t('pausedFor'), { reason: project.pauseReason }))

    /** A row counted as working: a working thread, in a round or not (0005 p3#6). */
    const isWorking = (row) => row.state === 'working' || (row.state === 'fixing' && row.thread?.state === 'working')

    /** The rows of a Threads card: open ones (with the project rows on the dashboard) or the closed ones (0028 rows 6-7). */
    function threadRows(projects, { history, projectRows }) {
      const rows = []
      for (const project of projects) {
        for (const thread of project.threads) {
          const state = threadState(thread, project)
          if (HISTORY.includes(state) !== history) continue
          rows.push({ key: thread.sessionId, kind: 'thread', state, project, thread, at: (state === 'checkFailed' ? thread.check.at : thread.lastReportAt) ?? thread.createdAt ?? 0 })
        }
        if (history || project.archivedAt !== undefined) continue
        for (const entry of project.queued ?? []) {
          rows.push({ key: `queued:${entry.id}`, kind: 'queued', state: 'queued', project, entry, at: entry.startsAt ? Date.parse(entry.startsAt) : Infinity })
        }
        if (!projectRows) continue
        if (project.coordinator?.contextHigh && project.rollover === undefined) {
          rows.push({ key: `rollover:${project.id}`, kind: 'coordinator', state: 'rolloverDue', project, at: project.coordinator.lastTurnAt ?? 0 })
        }
        if (project.pausedAt !== undefined) rows.push({ key: `paused:${project.id}`, kind: 'paused', state: 'paused', project, at: Date.parse(project.pausedAt) })
      }
      if (history) return { history: rows.sort((a, b) => b.at - a.at) }
      const order = (row, list) => list.indexOf(row.state)
      return {
        needs: rows.filter((row) => NEEDS.includes(row.state)).sort((a, b) => order(a, NEEDS) - order(b, NEEDS) || a.at - b.at),
        progress: rows.filter((row) => PROGRESS.includes(row.state)).sort((a, b) => order(a, PROGRESS) - order(b, PROGRESS) || a.at - b.at),
      }
    }

    /** What a row's signal column says (0028 row 10). */
    function signalOf(row, now, t) {
      const { state, thread, project, entry } = row
      if (state === 'reviewOwed') return thread.lastReportAt === undefined ? '' : fill(t('doneAgo'), { ago: ago(thread.lastReportAt, now, t) })
      if (state === 'checkFailed') return fill(t('exitAgo'), { code: thread.check.exitCode, ago: ago(thread.check.at, now, t) })
      if (state === 'working') return thread.step === undefined ? '' : fill(t('stepN'), { n: thread.step })
      if (state === 'queued') return entry.startsAt === undefined ? t('startsUnchecked') : fill(t('startsAt'), { time: clock(entry.startsAt), factor: entry.factor })
      if (state === 'rolloverDue') return project.coordinator.lastTurnAt === undefined ? '' : fill(t('idleAgo'), { ago: ago(project.coordinator.lastTurnAt, now, t) })
      if (state === 'paused') return fill(t('since'), { time: clock(project.pausedAt) })
      const pr = thread?.pr
      if (state === 'fixing') return fill(t(pr.round !== undefined ? 'roundOf' : 'roundDue'), { k: pr.round?.k ?? (pr.rounds ?? 0) + 1, limit: pr.limit ?? 3 })
      if (Object.values(STUCK).includes(state)) return pr.rounds > 0 && !roundsLeft(pr) ? fill(t('afterRounds'), { n: pr.rounds }) : ''
      if (state === 'prFailed') return scrub(pr.error, thread)
      return thread?.lastReportAt === undefined || state === 'idle' ? '' : ago(thread.lastReportAt, now, t)
    }

    /** A thread's cost so far, or a dash whose tooltip says a price is missing without naming the model (0028 row 13). */
    function costCell(thread, t) {
      const usage = thread?.usage
      if (usage?.cost !== undefined) return h('span', { className: 'sensencajo-cost' }, money(usage.cost))
      return h('span', { className: 'sensencajo-cost', title: usage?.unpriced === undefined ? undefined : t('unpriced') }, '—')
    }

    /** Resolve and Archive for a thread that is not archived; Resolve only while it is open and not working. */
    function CloseActions({ thread, reload, onArchive, t }) {
      const [state, save] = useSave('/sensencajo/thread/resolve')
      const resolve = async () => { if (await save({ sessionId: thread.sessionId }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert' }, fill(t('resolveFailed'), { reason: scrub(state.error, thread) })),
        thread.state !== 'resolved' && thread.state !== 'working' && h(Button, {
          key: 'resolve', size: 'sm', variant: 'outline', 'aria-label': fill(t('resolveOf'), { task: thread.task }), disabled: state.saving, onClick: resolve,
        }, t('resolve')),
        h(Button, { key: 'archive', size: 'sm', variant: 'outline', 'aria-label': fill(t('archiveOf'), { task: thread.task }), 'aria-haspopup': 'dialog', onClick: () => onArchive(thread) }, t('archive')),
      ]
    }

    /** Cancel a start waiting for its model's cheapest period (0025 row 9). */
    function CancelQueued({ entry, reload, t }) {
      const [state, save] = useSave('/sensencajo/queued/cancel')
      const cancel = async () => { if (await save({ id: entry.id }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert', title: state.error }, t('cancelFailedShort')),
        h(Button, { key: 'cancel', size: 'sm', 'aria-label': fill(t('cancelQueuedOf'), { task: entry.task.replace(/\s+/g, ' ') }), disabled: state.saving, onClick: cancel }, t('cancel')),
      ]
    }

    const OpenSessionButton = ({ sessionId, task, openSession, t }) => h(Button, {
      size: 'sm', variant: 'outline', 'aria-label': fill(t('openSessionOf'), { task }), onClick: () => openSession(sessionId),
    }, h(OpenIcon), t('openSession'))

    /** Open a pull request on its host, in a new tab (0005 p3#5). */
    // DSH's chevron-left-outline artwork, for the way back in a session's header (0029 row 4).
    const BackIcon = () => outline('1 1 14 14', 14, 'M10 4L6.70711 7.29289C6.31658 7.68342 6.31658 8.31658 6.70711 8.70711L10 12')
    /**
     * The way back from a session sensencajo owns to its project's page, in DSH's session header (0029 rows 2-4).
     * The panel's styles are not mounted beside a session, so it brings them along.
     */
    function SessionBack({ sessionId, back, t }) {
      const [owner, setOwner] = React.useState(undefined)
      React.useEffect(() => {
        let live = true
        setOwner(undefined)
        getJson(`/sensencajo/session?id=${encodeURIComponent(sessionId)}`).then((body) => { if (live) setOwner(body) }, () => {})
        return () => { live = false }
      }, [sessionId])
      if (owner === undefined) return null
      const label = fill(t('backTo'), { name: owner.name })
      return h('span', { className: 'sensencajo-session-back' }, h('style', null, CSS),
        h(Button, { size: 'sm', 'aria-label': label, title: label, onClick: () => back({ ...owner, sessionId }) },
          h(BackIcon), h('span', { className: 'sensencajo-back-name' }, owner.name)))
    }

    const OpenPrButton = ({ url, ariaLabel, variant = 'outline', t }) => h(Button, {
      size: 'sm', variant, 'aria-label': ariaLabel, onClick: () => globalThis.open?.(url, '_blank', 'noopener'),
    }, h(OpenIcon), t('openPr'))

    /** Retry PR (0005 row 7) or Fix again (row 12): one post, then the state is read again. */
    function PullAction({ url, thread, label, ariaLabel, reload, t }) {
      const [state, save] = useSave(url)
      const run = async () => { if (await save({ sessionId: thread.sessionId }) !== undefined) reload() }
      return [
        state.error !== undefined && h('span', { key: 'failed', className: 'sensencajo-failed', role: 'alert', title: scrub(state.error, thread) }, fill(t('prActionFailed'), { reason: scrub(state.error, thread) })),
        h(Button, { key: 'run', size: 'sm', variant: 'outline', 'aria-label': ariaLabel, disabled: state.saving, onClick: run }, label),
      ]
    }
    /** A row's pull request action: Retry PR, Fix again, or Open PR for any other pull request state (0005 rows 7, 12, 15). */
    const PULL_STATES = new Set(['readyToMerge', 'ciFailed', 'mergeConflict', 'reviewNotSettled', 'prFailed', 'fixing', 'prOpening', 'checksRunning', 'awaitingReview', 'merged', 'prClosed'])
    const pullAction = ({ state, thread }) => (state === 'prFailed' ? 'retry' : thread?.pr?.stuck !== undefined && STUCK[thread.pr.stuck] === state ? 'again'
      : PULL_STATES.has(state) && thread.pr.url !== undefined ? 'open' : undefined)
    /** A pull request's error as the panel shows it: no branch or worktree path (0028 row 13, 0005 p3#7). */
    // No row shows a worktree path, a branch or a session id (0028 row 13): the host's text names them in its own words.
    const scrub = (text, thread) => (text ?? '').split(thread.worktree).join('its worktree').split(thread.branch).join('its branch')
      .split(`thread ${thread.sessionId}`).join('this thread').split(thread.sessionId).join('this thread')
    /** Word each thread's own ids in its task and criteria, in the state just read, for every place that shows them (0028 row 55). */
    const scrubOwn = (data) => {
      for (const thread of (data.projects ?? []).flatMap((p) => p.threads ?? [])) {
        thread.task = scrub(thread.task, thread)
        if (thread.fullTask !== undefined) thread.fullTask = scrub(thread.fullTask, thread)
        for (const c of thread.criteria ?? []) c.text = scrub(c.text, thread)
      }
      return data
    }

    /** A row's one action (0028 row 11). */
    function actionOf(row, ctx) {
      const { state, thread, project, entry } = row
      const { openSession, reload, onToggle, onArchive, t } = ctx
      if (state === 'reviewOwed') {
        return h(Button, { size: 'sm', variant: 'primary', 'aria-label': fill(t('reviewOf'), { task: thread.task }), onClick: () => openSession(thread.sessionId) }, t('review'))
      }
      if (state === 'checkFailed') return h(Button, { size: 'sm', variant: 'outline', onClick: onToggle }, t('seeFailure'))
      if (state === 'asks' || state === 'blocked') return h(OpenSessionButton, { sessionId: thread.sessionId, task: thread.task, openSession, t })
      if (state === 'rolloverDue') return h(RolloverButton, { project, reload, t })
      if (state === 'paused') return h(PauseButton, { project, reload, t })
      if (state === 'queued') return h(CancelQueued, { entry, reload, t })
      // 0030 row 7: a resolved row archives from the row itself, through the same dialog as the opened row.
      if (state === 'resolved') return h(Button, { size: 'sm', variant: 'outline', 'aria-label': fill(t('archiveOf'), { task: thread.task }), 'aria-haspopup': 'dialog', onClick: () => onArchive(thread) }, t('archive'))
      const action = pullAction(row)
      if (action === 'retry') return h(PullAction, { url: '/sensencajo/thread/pr', thread, label: t('retryPr'), ariaLabel: fill(t('retryPrOf'), { task: thread.task }), reload, t })
      if (action === 'again') return h(PullAction, { url: '/sensencajo/thread/pr/again', thread, label: t('fixAgain'), ariaLabel: fill(t('fixAgainOf'), { task: thread.task }), reload, t })
      if (action === 'open') {
        return h(OpenPrButton, { url: thread.pr.url, ariaLabel: fill(t('openPrOf'), { task: thread.task }), variant: state === 'readyToMerge' ? 'primary' : 'outline', t })
      }
      return null
    }

    // store.js STATUS_LINE: every form of the Status line the host reads.
    const STATUS_LINE = /^[ \t]*(?:[-*>][ \t]+)?[*_]{0,2}Status:[*_]{0,2}[ \t]*[*_`]{0,2}(done|blocked|question|working)\b/i
    // store.js appends these to a report; the opened row shows the same as its criteria and caption.
    // 0037's carried-review line names a commit, which no row shows (0036 row 11).
    const APPENDED = /^(No result under Verified: |Not named under Verified: |Usage since the last report: |Review: none owed, )/
    /**
     * The last report as the owner reads it: no tag lines, not the header's Task line (the row shows it), no Status line,
     * no lines sensencajo appended, one blank line at most between paragraphs (0028 row 12).
     */
    const reportBody = (text) => {
      const lines = (text ?? '').split('\n').filter((line) => !/^<\/?thread-report\b/.test(line) && !STATUS_LINE.test(line) && !APPENDED.test(line))
      const task = lines.findIndex((line) => line.startsWith('Task: '))
      return lines.filter((_, i) => i !== task).join('\n').replace(/\n\s*\n(\s*\n)+/g, '\n\n').trim()
    }
    // The states whose row action already opens the thread's session.
    const OPENS_SESSION = new Set(['reviewOwed', 'asks', 'blocked'])

    /** An opened thread row: its report, criteria, figures and the actions that need no room on the row (0028 rows 12-13). */
    function Detail({ row, openSession, reload, onArchive, t }) {
      const { thread, project } = row
      const usage = thread.usage
      const facts = [
        thread.turn !== undefined && fill(t('turnN'), { n: thread.turn }),
        usage !== undefined && fill(t('tokensLine'), { total: kilo(usage.total), share: usage.cachedShare }),
        thread.tokens?.used !== undefined && fill(t('contextK'), { k: kilo(thread.tokens.used) }),
        !(project.checks?.[thread.dir] ?? '').trim() && t('noCheck'),
        thread.pr?.state === 'open' && thread.pr.error !== undefined && fill(t('pushFailed'), { error: scrub(thread.pr.error, thread) }),
      ].filter(Boolean)
      return h('div', { className: 'sensencajo-detail' },
        // Scrubbed as a pull request error is: no worktree path or branch on a row (0028 row 13, p0#40).
        h('pre', { className: 'sensencajo-report' }, scrub(reportBody(thread.lastReport), thread) || t('noReport')),
        (thread.criteria ?? []).length > 0 && h('ul', { className: 'sensencajo-criteria' },
          thread.criteria.map((c) => h('li', { key: c.id, 'data-named': String(c.named) },
            c.named ? h(CheckIcon) : h('span', { className: 'sensencajo-dash', 'aria-hidden': true }, '–'),
            c.by === undefined && h('span', { className: 'sensencajo-sr' }, t(c.named ? 'named' : 'notNamed')),
            `${c.id} · ${c.text}${c.by === undefined ? '' : ` · ${t(c.by === 'ci' ? 'settledByCi' : 'settledByOwner')}`}`))),
        facts.length > 0 && h('div', { className: 'sensencajo-caption' }, facts.join(' · ')),
        h('div', { className: 'sensencajo-detail-actions' },
          !OPENS_SESSION.has(row.state) && h(OpenSessionButton, { sessionId: thread.sessionId, task: thread.task, openSession, t }),
          thread.pr?.url !== undefined && pullAction(row) !== 'open' && h(OpenPrButton, { url: thread.pr.url, ariaLabel: fill(t('openPrOf'), { task: thread.task }), t }),
          h(CopyButton, { text: thread.branch, label: t('copyBranch'), ariaLabel: fill(t('copyBranchOf'), { task: thread.task }), t }),
          h(CopyButton, { text: thread.worktree, label: t('copyPath'), ariaLabel: fill(t('copyPathOf'), { task: thread.task }), t }),
          h(CopyButton, { text: thread.sessionId, label: t('copyId'), ariaLabel: fill(t('copyIdOf'), { task: thread.task }), t }),
          h('span', { className: 'sensencajo-spacer' }),
          thread.state !== 'archived' && h(CloseActions, { thread, reload, onArchive, t })))
    }

    /** One row of a Threads card on the shared grid: state, task, (project), signal, cost, action (0028 rows 9-11). */
    function ThreadRow({ row, showProject, open, onToggle, now, defaults, openSession, reload, onArchive, t }) {
      const { state, kind, thread, project, entry } = row
      const tone = TONE[state] ?? 'grey'
      const task = kind === 'thread' ? thread.task
        : kind === 'queued' ? entry.task.replace(/\s+/g, ' ')
        : kind === 'paused' ? pausedText(project, t)
        : fill(t('rolloverTask'), { k: kilo(contextOf(project.coordinator) ?? 0), limit: kilo(rolloverLimit(defaults)) })
      // A click anywhere on a thread's row outside its buttons and its opened part opens or closes it; the task button is the keyboard's way.
      const taskButton = kind === 'thread' && h('button', { type: 'button', className: 'sensencajo-task', 'aria-expanded': String(open), title: thread.fullTask ?? thread.task, onClick: onToggle }, task)
      const onClick = kind === 'thread' ? (event) => { if (!event.target.closest?.('button, a, input, .sensencajo-detail')) onToggle() } : undefined
      return h('div', { className: 'sensencajo-trow', 'data-open': open ? '' : undefined, 'data-click': onClick && '', onClick },
        h('span', { className: 'sensencajo-state', 'data-tone': tone },
          h('span', { className: 'sensencajo-dot', 'data-tone': tone, 'data-ring': state === 'queued' ? '' : undefined }), stateLabel(state, t)),
        kind !== 'thread' ? h('span', { className: 'sensencajo-task', title: entry?.fullTask ?? task }, task)
          // A thread with a pull request is followed by its number (0005 p3#2).
          : thread.pr?.number === undefined ? taskButton
          : h('span', { className: 'sensencajo-task-cell' }, taskButton, h('span', { className: 'sensencajo-prno' }, fill(t('prNumber'), { n: thread.pr.number }))),
        showProject && h('span', { className: 'sensencajo-col-project', title: project.name }, project.name),
        h('span', { className: 'sensencajo-signal' }, signalOf(row, now, t)),
        kind === 'thread' ? costCell(thread, t) : h('span', { className: 'sensencajo-cost' }, '—'),
        h('span', { className: 'sensencajo-action' }, actionOf(row, { openSession, reload, onToggle, onArchive, t })),
        open && h(Detail, { row, openSession, reload, onArchive, t }))
    }

    /**
     * The Threads card: Open | History, then Needs you in its tinted zone and In progress, or the closed threads; one row
     * open at a time (0028 rows 2, 6, 7). On the dashboard rows name their project and the project rows join in.
     */
    function ThreadsCard({ projects, dashboard, now, defaults, openSession, reload, onArchive, t }) {
      const [history, setHistory] = React.useState(false)
      const [opened, setOpened] = React.useState(undefined)
      const open = threadRows(projects, { history: false, projectRows: dashboard })
      const closed = threadRows(projects, { history: true })
      const resolved = closed.history.filter((r) => r.state === 'resolved').map((r) => r.thread)
      // The way back from a thread's session opens its row once, on History when it is there (0029 row 6).
      React.useEffect(() => {
        const focus = kept.focus
        const inHistory = closed.history.some((r) => r.key === focus)
        if (focus === undefined) return
        kept.focus = undefined
        if (!(inHistory || [...open.needs, ...open.progress].some((r) => r.key === focus))) return
        setHistory(inHistory)
        setOpened(focus)
        setTimeout(() => globalThis.document?.querySelector?.('.sensencajo-task[aria-expanded="true"]')?.scrollIntoView?.({ block: 'center' }))
      })
      const row = (r) => h(ThreadRow, {
        key: r.key, row: r, showProject: dashboard, open: opened === r.key, onToggle: () => setOpened(opened === r.key ? undefined : r.key),
        now, defaults, openSession, reload, onArchive, t,
      })
      const switchButton = (pressed, label, onClick) => h('button', { type: 'button', className: 'sensencajo-switch-item', 'aria-pressed': String(pressed), onClick }, label)
      const group = (label, rows, tone) => h('div', { className: 'sensencajo-group-label' }, label, h('span', { className: 'sensencajo-count', 'data-tone': tone }, rows.length))
      return h('section', { className: 'sensencajo-panel-card sensencajo-list-card', 'aria-label': t('threadList') },
        h('div', { className: 'sensencajo-card-head' },
          h('h2', { className: 'sensencajo-card-title' }, t('threadList')),
          h('div', { className: 'sensencajo-switch', role: 'group' },
            switchButton(!history, fill(t('filterOpen'), { n: open.needs.length + open.progress.length }), () => setHistory(false)),
            switchButton(history, fill(t('filterHistory'), { n: closed.history.length }), () => setHistory(true))),
          // 0030 row 8: every resolved thread the card lists, archived in one go.
          history && resolved.length > 0 && h('span', { className: 'sensencajo-head-end' }, h(Button, {
            size: 'sm', variant: 'outline', 'aria-haspopup': 'dialog', onClick: () => setBulkArchive({ threads: resolved }),
          }, t('archiveResolved')))),
        dashboard && h('div', { className: 'sensencajo-caption sensencajo-filter' }, t('allProjects')),
        h('div', { className: 'sensencajo-rows', 'data-project': dashboard ? '' : undefined },
          history
            ? (closed.history.length === 0 ? h('div', { className: 'sensencajo-empty-threads' }, t('noHistory')) : closed.history.map(row))
            : [
                open.needs.length > 0 && h('div', { key: 'needs', className: 'sensencajo-zone' }, group(t('needsYou'), open.needs, 'red'), open.needs.map(row)),
                open.progress.length > 0 && h('div', { key: 'progress', className: 'sensencajo-progress' }, group(t('inProgress'), open.progress, 'grey'), open.progress.map(row)),
                open.needs.length + open.progress.length === 0 && h('div', { key: 'empty', className: 'sensencajo-empty-threads' }, t(dashboard ? 'noOpen' : 'noThreads')),
              ]))
    }

    /** The project's open pull requests the owner authored or is asked to review, read every 60 s while shown (0005 row 16). */
    function PullRequestsCard({ project, t }) {
      const [state, setState] = React.useState(undefined)
      React.useEffect(() => {
        let live = true
        const read = () => getJson(`/sensencajo/pulls?project=${encodeURIComponent(project.id)}`)
          .then((body) => { if (live) setState(body) }, (error) => { if (live) setState({ error: error.message }) })
        read()
        const timer = setInterval(read, 60_000)
        return () => { live = false; clearInterval(timer) }
      }, [project.id])
      const CHECKS = { success: 'prChecksSuccess', failure: 'prChecksFailure', pending: 'prChecksPending' }
      const REVIEW = { approved: 'reviewApproved', 'changes-requested': 'reviewChangesRequested', 'review-required': 'reviewReviewRequired' }
      const notes = [state?.error, ...(state?.errors ?? [])].filter(Boolean)
      return h('section', { className: 'sensencajo-panel-card sensencajo-list-card', 'aria-label': t('pullList') },
        h('div', { className: 'sensencajo-card-head' }, h('h2', { className: 'sensencajo-card-title' }, t('pullList'))),
        notes.map((note) => h('div', { key: note, className: 'sensencajo-failed sensencajo-pull-note', role: 'alert' }, fill(t('pullsNotRead'), { reason: note }))),
        state === undefined ? h('div', { className: 'sensencajo-empty-threads' }, t('pullsLoading'))
          : (state.items ?? []).length === 0 ? (state.error === undefined && h('div', { className: 'sensencajo-empty-threads' }, t('noPulls')))
          : h('div', { className: 'sensencajo-rows' }, state.items.map((pr) => h('div', { key: pr.url, className: 'sensencajo-pull' },
            h('div', { className: 'sensencajo-pull-main' },
              h('div', { className: 'sensencajo-pull-title', title: pr.title }, `${fill(t('prNumber'), { n: pr.number })} ${pr.title}`),
              h('div', { className: 'sensencajo-caption' }, [
                pr.author && fill(t('byAuthor'), { author: pr.author }),
                pr.draft && t('draft'),
                CHECKS[pr.checks] && t(CHECKS[pr.checks]),
                REVIEW[pr.review] && t(REVIEW[pr.review]),
                pr.thread?.task.replace(/\s+/g, ' '),
              ].filter(Boolean).join(' · '))),
            h(OpenPrButton, { url: pr.url, ariaLabel: fill(t('openPrNumber'), { n: pr.number }), t })))))
    }

    /** A rounded-top column path on a baseline (0028 row 23). */
    const column = (x, y, w, base) => {
      const r = Math.min(4, (base - y) / 2, w / 2)
      return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`
    }
    const dateText = (day, options) => new Intl.DateTimeFormat(globalThis.document?.documentElement?.lang || 'en', options)
      .format(new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))))
    const weekday = (day, style) => dateText(day, { weekday: style })
    /** 'Mon 14 Dec' for 2026-12-14. */
    const dayLabel = (day) => `${weekday(day, 'short')} ${Number(day.slice(8, 10))} ${dateText(day, { month: 'short' })}`

    /** A tooltip in the chart's own units above (x, y), kept inside its width; ~6.2 units a character at 11px (0028 row 23). */
    const tip = (W, x, y, text) => {
      const lines = [text].flat()
      const w = Math.max(...lines.map((line) => line.length)) * 6.2 + 16
      const height = 6 + 14 * lines.length
      const left = Math.max(0, Math.min(W - w, x - w / 2))
      return h('g', { className: 'sensencajo-tip' },
        h('rect', { x: left, y: y - 6 - height, width: w, height, rx: 4 }),
        h('text', { x: left + w / 2, y: y - height + 8, textAnchor: 'middle' },
          lines.map((line, i) => h('tspan', { key: i, x: left + w / 2, dy: i === 0 ? 0 : 14 }, line))))
    }
    /** One full-height hover band per day, `width` wide around center(i), over the marks; leaving the chart clears it. */
    const bands = (count, center, width, height, onHover) => Array.from({ length: count }, (_, i) => h('rect', {
      key: `h${i}`, className: 'sensencajo-hit', x: center(i) - width / 2, y: 0, width, height, onMouseEnter: () => onHover(i),
    }))

    /** The box's width in px as it changes; `fallback` until measured, or where ResizeObserver is missing. Charts draw at it. */
    function useWidth(fallback) {
      const ref = React.useRef(null)
      const watch = React.useRef({ node: null, observer: undefined })
      const [width, setWidth] = React.useState(fallback)
      // After every render, so a chart that first drew nothing is measured once its svg appears.
      React.useEffect(() => {
        const node = ref.current
        if (node === watch.current.node || typeof ResizeObserver === 'undefined') return
        watch.current.observer?.disconnect()
        const observer = node ? new ResizeObserver(([entry]) => setWidth(Math.max(120, Math.round(entry.contentRect.width)))) : undefined
        observer?.observe(node)
        watch.current = { node, observer }
      })
      React.useEffect(() => () => watch.current.observer?.disconnect(), [])
      return [ref, width]
    }

    /** Seven columns, today's lighter, a dashed line at `line` when given; hovering a day shows its value. */
    /**
     * `parts`, when given, stacks each day's column bottom up, one segment per part ({ of(day), name(cost) }) coloured
     * data-part 1, 2, …, 2px apart and only the top one rounded; its tooltip adds each part's cost.
     */
    function ColumnChart({ days, line, label, parts }) {
      const [hover, setHover] = React.useState(undefined)
      const [ref, W] = useWidth(298)
      const [H, base] = [100, 82]
      const max = Math.max(...days.map((d) => d.cost), line ?? 0, 0.01) * 1.1
      const y = (v) => base - (v / max) * (base - 4)
      const slot = W / days.length
      const width = Math.min(26, slot * 0.6)
      const top = (d) => Math.min(y(d.cost), base - 1)
      // A day's segments, bottom up, each { part, bottom, top }; a day with nothing spent keeps the 1px stub.
      const segments = (d) => {
        let sum = 0
        const drawn = (parts ?? [{ of: (day) => day.cost }]).map((part, k) => ({ part: parts && String(k + 1), from: sum, to: (sum += Math.max(0, part.of(d))) }))
          .filter((s) => s.to > s.from)
        if (drawn.length === 0) return [{ part: undefined, bottom: base, top: base - 1 }]
        return drawn.map((s, n) => {
          const bottom = n === 0 ? base : y(s.from) - 2
          return { part: s.part, bottom, top: Math.min(y(s.to), bottom - 1) }
        })
      }
      const partsLine = (d) => parts.map((part) => part.name(part.of(d))).join(' · ')
      return h('svg', {
        ref, className: 'sensencajo-chart', viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'data-hovering': hover === undefined ? undefined : '',
        'aria-label': `${label}: ${days.map((d) => `${dayLabel(d.day)} ${money(d.cost)}${parts ? ` (${partsLine(d)})` : ''}`).join(', ')}`,
        onMouseLeave: () => setHover(undefined),
      },
        days.flatMap((d, i) => {
          const x = i * slot + (slot - width) / 2
          const drawn = segments(d)
          return drawn.map((s, n) => h('path', {
            key: `${d.day}-${n}`, d: n === drawn.length - 1 ? column(x, s.top, width, s.bottom) : `M${x},${s.bottom}V${s.top}H${x + width}V${s.bottom}Z`,
            'data-part': s.part, 'data-today': !parts && i === days.length - 1 ? '' : undefined, 'data-hover': i === hover ? '' : undefined,
          }))
        }),
        line !== undefined && h('line', { className: 'sensencajo-budget', x1: 0, x2: W, y1: y(line), y2: y(line) }),
        days.map((d, i) => h('text', { key: `l${d.day}`, x: i * slot + slot / 2, y: H - 2, textAnchor: 'middle', 'data-today': i === days.length - 1 ? '' : undefined }, weekday(d.day, 'narrow'))),
        bands(days.length, (i) => i * slot + slot / 2, slot, H, setHover),
        hover !== undefined && tip(W, hover * slot + slot / 2, top(days[hover]),
          parts ? [`${dayLabel(days[hover].day)} · ${money(days[hover].cost)}`, partsLine(days[hover])] : `${dayLabel(days[hover].day)} · ${money(days[hover].cost)}`))
    }

    /**
     * A 2px line over the points with a value, ending in a ringed dot; hovering a point shows its value (0028 row 23).
     * By default the points are days with their initials under them; `line` adds a dashed threshold labelled `lineLabel`,
     * and the scale then starts at 0.
     */
    function LineChart({ points, label, format, line, lineLabel, nameOf = (p) => dayLabel(p.label), axis = true, height = 62 }) {
      const [hover, setHover] = React.useState(undefined)
      const [ref, W] = useWidth(240)
      const H = height
      const plot = axis ? H - 14 : H - 4
      const known = points.map((p, i) => ({ ...p, i })).filter((p) => p.value !== null && p.value !== undefined)
      if (known.length === 0) return null
      const values = known.map((p) => p.value)
      const [lo, hi] = line === undefined ? [Math.min(...values), Math.max(...values)] : [0, Math.max(...values, line) * 1.2]
      const x = (i) => 6 + (i * (W - 12)) / Math.max(1, points.length - 1)
      const y = (v) => (hi === lo ? plot / 2 : plot - 6 - ((v - lo) / (hi - lo)) * (plot - 12))
      const last = known.at(-1)
      const shown = known.find((p) => p.i === hover)
      return h('svg', {
        ref, className: 'sensencajo-chart', viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img',
        'aria-label': `${label}: ${known.map((p) => `${nameOf(p)} ${format(p.value)}`).join(', ')}`, onMouseLeave: () => setHover(undefined),
      },
        line !== undefined && h('line', { className: 'sensencajo-budget', x1: 0, x2: W, y1: y(line), y2: y(line) }),
        line !== undefined && lineLabel && h('text', { className: 'sensencajo-line-label', x: W, y: y(line) - 4, textAnchor: 'end' }, lineLabel),
        h('polyline', { className: 'sensencajo-line', points: known.map((p) => `${x(p.i)},${y(p.value)}`).join(' ') }),
        h('circle', { className: 'sensencajo-end', cx: x(last.i), cy: y(last.value), r: 4 }),
        axis && points.map((p, i) => h('text', { key: `l${i}`, x: x(i), y: H - 2, textAnchor: 'middle', 'data-today': i === points.length - 1 ? '' : undefined }, weekday(p.label, 'narrow'))),
        bands(points.length, x, points.length > 1 ? (W - 12) / (points.length - 1) : W, H, setHover),
        shown !== undefined && h('circle', { className: 'sensencajo-end', cx: x(shown.i), cy: y(shown.value), r: 4 }),
        shown !== undefined && tip(W, x(shown.i), y(shown.value) - 4, `${nameOf(shown)} · ${format(shown.value)}`))
    }

    /** The four stat cards (0028 row 5): spend over 7 days, spend by project today, threads today, cache. */
    function StatCards({ projects, open, t }) {
      const days = (projects[0]?.days ?? []).map((d, i) => ({
        day: d.day,
        cost: projects.reduce((sum, p) => sum + (p.days?.[i]?.cost ?? 0), 0),
        hit: projects.reduce((sum, p) => sum + (p.days?.[i]?.hit ?? 0), 0),
        input: projects.reduce((sum, p) => sum + (p.days?.[i]?.input ?? 0), 0),
      }))
      const today = days.at(-1)
      const week = days.reduce((sum, d) => sum + d.cost, 0)
      const budgets = projects.filter((p) => p.archivedAt === undefined && p.budget?.daily !== undefined)
      const budget = budgets.length === 0 ? undefined : budgets.reduce((sum, p) => sum + p.budget.daily, 0)
      const spenders = projects.filter((p) => (p.todayCost ?? 0) > 0).sort((a, b) => b.todayCost - a.todayCost)
      const coordinators = projects.reduce((sum, p) => sum + (p.coordinatorToday ?? 0), 0)
      const total = projects.reduce((sum, p) => sum + (p.todayCost ?? 0), 0)
      const todayKey = today?.day
      const done = projects.flatMap((p) => p.threads).filter((th) => th.lastStatus === 'done' && th.lastReportAt !== undefined
        && localDayOf(th.lastReportAt) === todayKey).length
      const shares = days.map((d) => ({ label: d.day, value: d.input > 0 ? Math.floor((100 * d.hit) / d.input) : null }))
      const firstShare = shares.find((s) => s.value !== null)?.value
      const share = shares.at(-1)?.value
      const counts = [['needYouLabel', open.needs.length], ['workingLabel', open.progress.filter(isWorking).length],
        ['queuedLabel', open.progress.filter((r) => r.state === 'queued').length]]
      const max = spenders[0]?.todayCost ?? 0
      return h('div', { className: 'sensencajo-cards' },
        h('section', { className: 'sensencajo-panel-card' },
          h('h2', { className: 'sensencajo-card-title' }, t('spend7')),
          h('div', null, h('span', { className: 'sensencajo-hero' }, money(today?.cost ?? 0)), ' ', h('span', { className: 'sensencajo-caption' }, t('today'))),
          h('div', { className: 'sensencajo-caption' }, [fill(t('weekLine'), { week: money(week) }), budget !== undefined && fill(t('budgetLine'), { sum: money(budget) })].filter(Boolean).join(' · ')),
          days.length > 0 && h(ColumnChart, { days, line: budget, label: t('spend7') })),
        h('section', { className: 'sensencajo-panel-card' },
          h('h2', { className: 'sensencajo-card-title' }, t('spendByProject')),
          spenders.length === 0 ? h('div', { className: 'sensencajo-caption' }, t('noSpendToday'))
            : h('div', { className: 'sensencajo-bars' }, spenders.map((p) => h('div', { key: p.id, className: 'sensencajo-bar-row', title: `${p.name}: ${money(p.todayCost)}` },
              h('span', { className: 'sensencajo-bar-name' }, p.name),
              h('span', { className: 'sensencajo-bar-track' }, h('span', { className: 'sensencajo-bar', style: { width: `${(100 * p.todayCost) / max}%` } })),
              h('span', { className: 'sensencajo-cost' }, money(p.todayCost))))),
          h('div', { className: 'sensencajo-caption' }, fill(t('splitLine'), { c: money(coordinators), t: money(Math.max(0, total - coordinators)) }))),
        h('section', { className: 'sensencajo-panel-card' },
          h('h2', { className: 'sensencajo-card-title' }, t('threadsToday')),
          h('div', null, h('span', { className: 'sensencajo-hero' }, done), ' ', h('span', { className: 'sensencajo-caption' }, t('doneCount'))),
          h('dl', { className: 'sensencajo-counts' }, counts.map(([key, n]) => [h('dt', { key: `t${key}` }, t(key)), h('dd', { key: `d${key}` }, n)]))),
        h('section', { className: 'sensencajo-panel-card' },
          h('h2', { className: 'sensencajo-card-title' }, t('cacheTitle')),
          h('div', null, h('span', { className: 'sensencajo-hero' }, share === null || share === undefined ? '—' : `${share}%`), ' ', h('span', { className: 'sensencajo-caption' }, t('cached'))),
          h('div', { className: 'sensencajo-caption' }, t('cacheCaption')),
          h(LineChart, { points: shares, label: t('cacheTitle'), format: (v) => `${v}%` }),
          firstShare !== undefined && share !== null && share !== undefined && h('div', { className: 'sensencajo-caption' }, fill(t('cacheRange'), { first: firstShare, today: share }))))
    }
    /** YYYY-MM-DD of an instant in local time, as the host's days are. */
    const localDayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

    /** A thin meter toward a limit, amber from `soft`, red at the limit. */
    const meter = (value, limit, level) => h('span', { className: 'sensencajo-meter', 'data-level': level },
      h('span', { style: { width: `${Math.min(100, (100 * value) / limit)}%` } }))

    /** The Projects table: needs you first, 4 a page, archived ones behind their own switch (0028 row 8). */
    function ProjectsCard({ projects, defaults, onOpen, reload, t }) {
      const [archived, setArchived] = React.useState(false)
      const [page, setPage] = React.useState(0)
      const counted = projects.filter((p) => (p.archivedAt !== undefined) === archived).map((p) => {
        const { needs, progress } = threadRows([p], { history: false, projectRows: true })
        // A proposed rule waits for the owner too, so it sorts with what needs them (0040 row 10).
        const rules = p.ruleProposals?.length ?? 0
        return { p, needs: needs.length, progress: progress.length, rules }
      }).sort((a, b) => b.needs + b.rules - a.needs - a.rules || a.p.name.localeCompare(b.p.name))
      const pages = Math.max(1, Math.ceil(counted.length / 4))
      const at = Math.min(page, pages - 1)
      const shown = counted.slice(at * 4, at * 4 + 4)
      const archivedCount = projects.filter((p) => p.archivedAt !== undefined).length
      const limit = rolloverLimit(defaults)
      const threadsCell = ({ p, needs, progress, rules }) => (p.pausedAt !== undefined
        ? h('span', { className: 'sensencajo-paused-text' }, pausedText(p, t))
        : h('span', null, [needs > 0 && fill(t('projNeed'), { n: needs }), progress > 0 && fill(t('projProgress'), { n: progress }),
          rules > 0 && plural(t, 'projRules', rules)].filter(Boolean).join(' · ') || t('projNone')))
      const contextCell = (p) => {
        const used = contextOf(p.coordinator)
        if (p.coordinator === undefined) return h('span', { className: 'sensencajo-caption' }, t('noCoordinatorShort'))
        if (used === undefined) return h('span', { className: 'sensencajo-caption' }, '—')
        const text = p.coordinator.contextHigh ? fill(t('contextDue'), { k: kilo(used) }) : limit > 0 ? fill(t('contextOf'), { k: kilo(used), limit: kilo(limit) }) : kilo(used)
        return h('span', { className: 'sensencajo-metric' }, h('span', { 'data-level': p.coordinator.contextHigh ? 'soft' : undefined }, text),
          limit > 0 && meter(used, limit, p.coordinator.contextHigh ? 'soft' : undefined))
      }
      const todayCell = (p) => {
        const spent = p.todayCost ?? 0
        const daily = p.budget?.daily
        if (daily === undefined) return h('span', { className: 'sensencajo-metric' }, fill(t('noBudgetLine'), { spent: money(spent) }))
        const level = spent >= daily ? 'cap' : spent >= 0.8 * daily ? 'soft' : undefined
        return h('span', { className: 'sensencajo-metric' }, h('span', { 'data-level': level }, fill(t('ofBudget'), { spent: money(spent), budget: money(daily) })), meter(spent, daily, level))
      }
      const action = (p) => (p.pausedAt !== undefined ? h(PauseButton, { project: p, reload, t })
        : p.coordinator?.contextHigh && p.rollover === undefined && p.archivedAt === undefined ? h(RolloverButton, { project: p, reload, t })
        : h('span', { className: 'sensencajo-chevron', 'aria-hidden': true }, h(ChevronRightIcon)))
      return h('section', { className: 'sensencajo-panel-card sensencajo-list-card', 'aria-label': t('projectsTitle') },
        h('div', { className: 'sensencajo-card-head' },
          h('h2', { className: 'sensencajo-card-title' }, archived ? t('archivedProjectsTitle') : t('projectsTitle')),
          h('span', { className: 'sensencajo-caption' }, t('needsYouFirst'))),
        h('div', { className: 'sensencajo-table', role: 'table' },
          h('div', { className: 'sensencajo-prow sensencajo-prow-head', role: 'row' },
            ['colProject', 'colThreads', 'colContext', 'colToday'].map((key) => h('span', { key, role: 'columnheader', className: key === 'colContext' ? 'sensencajo-col-context' : undefined }, t(key))),
            h('span', { role: 'columnheader' })),
          shown.length === 0 && h('div', { className: 'sensencajo-empty-threads' }, t(archived ? 'noArchived' : 'empty')),
          // A click anywhere on a row outside its buttons opens the project; its name is the keyboard's way (0028 rows 1, 8).
          shown.map((entry) => h('div', {
            key: entry.p.id, className: 'sensencajo-prow', role: 'row', 'data-click': '',
            onClick: (event) => { if (!event.target.closest?.('button')) onOpen(entry.p.id) },
          },
            h('span', { className: 'sensencajo-pname', role: 'cell' },
              h('button', { type: 'button', className: 'sensencajo-link', 'aria-label': fill(t('openOf'), { name: entry.p.name }), onClick: () => onOpen(entry.p.id) }, entry.p.name),
              h('span', { className: 'sensencajo-caption', title: entry.p.dirs[0] }, shortNames(entry.p.dirs)[0])),
            h('span', { role: 'cell' }, threadsCell(entry)),
            h('span', { role: 'cell', className: 'sensencajo-col-context' }, contextCell(entry.p)),
            h('span', { role: 'cell' }, todayCell(entry.p)),
            h('span', { role: 'cell', className: 'sensencajo-action' }, action(entry.p))))),
        h('div', { className: 'sensencajo-table-foot' },
          (archivedCount > 0 || archived) && h(Button, { size: 'sm', onClick: () => { setArchived(!archived); setPage(0) } },
            archived ? t('activeProjects') : fill(t('archivedN'), { n: archivedCount })),
          h('span', { className: 'sensencajo-spacer' }),
          counted.length > 0 && h('span', { className: 'sensencajo-caption' }, fill(t('pageRange'), { a: at * 4 + 1, b: at * 4 + shown.length, total: counted.length })),
          h(Button, { size: 'sm', disabled: at === 0, onClick: () => setPage(at - 1) }, t('previous')),
          h(Button, { size: 'sm', disabled: at >= pages - 1, onClick: () => setPage(at + 1) }, t('next'))))
    }

    /** The dashboard: header, stat cards, Threads, then Projects (0028 rows 3-8). */
    function Dashboard({ data, now, onOpen, onAdd, openSession, reload, onArchive, t }) {
      const projects = data.projects
      const live = projects.filter((p) => p.archivedAt === undefined)
      const open = threadRows(live, { history: false, projectRows: true })
      const working = open.progress.filter(isWorking).length
      return [
        h('div', { key: 'header', className: 'sensencajo-header' },
          h('div', null,
            h('h1', null, t('title')),
            h('div', { className: 'sensencajo-caption' },
              plural(t, 'projects', live.length),
              open.needs.length > 0 && [' · ', h('span', { key: 'need', className: 'sensencajo-attention' }, fill(t('needYou'), { n: open.needs.length }))],
              ' · ', fill(t('workingCount'), { n: working }))),
          h('div', { className: 'sensencajo-header-actions' },
            h(Button, { size: 'sm', variant: 'outline', 'aria-haspopup': 'dialog', onClick: onAdd }, h(PlusIcon), t('addProject')))),
        projects.length === 0 ? h('div', { key: 'empty', className: 'sensencajo-note' }, t('empty')) : [
          h(StatCards, { key: 'cards', projects, open, t }),
          h(ThreadsCard, { key: 'threads', projects, dashboard: true, now, defaults: data.defaults, openSession, reload, onArchive, t }),
          h(ProjectsCard, { key: 'projects', projects, defaults: data.defaults, onOpen, reload, t }),
        ],
      ]
    }

    /** A card's 22px figure and its caption; `level` turns the figure amber (soft) or red (cap). */
    const figure = (value, caption, level) => h('div', { className: 'sensencajo-figure' },
      h('span', { className: 'sensencajo-figure-value', 'data-level': level }, value), ' ', h('span', { className: 'sensencajo-caption' }, caption))
    /** A card's title row: the title, then whatever follows it on one line. */
    const cardHead = (title, ...rest) => h('div', { className: 'sensencajo-card-row' }, h('h2', { className: 'sensencajo-card-title' }, title), ...rest)

    /** The project's coordinator: state and actions, its context against Roll over at, its last turns (0028 row 16). */
    function CoordinatorCard({ project, data, now, openSession, reload, t }) {
      const coordinator = project.coordinator
      const archived = project.archivedAt !== undefined
      if (coordinator === undefined) {
        return h('section', { className: 'sensencajo-panel-card' }, cardHead(t('coordinator')),
          h('div', { className: 'sensencajo-caption' }, t('noCoordinator')),
          !archived && h('div', null, h(StartCoordinator, { project, reload, t })))
      }
      const limit = rolloverLimit(data.defaults)
      const used = contextOf(coordinator)
      const history = project.contextHistory ?? []
      const state = coordinator.state === 'working' ? t('stateWorking')
        : coordinator.lastTurnAt === undefined ? t('stateIdle') : fill(t('idleAgo'), { ago: ago(coordinator.lastTurnAt, now, t) })
      return h('section', { className: 'sensencajo-panel-card' },
        cardHead(t('coordinator'), h('span', { className: 'sensencajo-caption' }, state), h('span', { className: 'sensencajo-spacer' }),
          h(OpenSessionButton, { sessionId: coordinator.sessionId, task: t('coordinator'), openSession, t }),
          // While a rollover runs it shows so, with no second Roll over (0027 row 17).
          project.rollover !== undefined ? h('span', { className: 'sensencajo-caption' }, t('rollingOver'))
            : coordinator.contextHigh && !archived && h(RolloverButton, { project, reload, t })),
        used !== undefined && figure(kilo(used), limit > 0 ? fill(t('ofContext'), { limit: kilo(limit) }) : t('contextWord'), coordinator.contextHigh ? 'soft' : undefined),
        history.length > 0 && h(LineChart, {
          points: history.map((value, i) => ({ label: i, value })), label: t('contextChart'), format: kilo, axis: false, height: 80,
          line: limit > 0 ? limit : undefined, lineLabel: fill(t('rollsOverAt'), { limit: kilo(limit) }), nameOf: (p) => fill(t('turnN'), { n: p.i + 1 }),
        }),
        h('div', { className: 'sensencajo-caption' }, [history.length > 0 && fill(t('lastTurns'), { n: history.length }), plural(t, 'rolledOver', project.stats?.rollovers ?? 0),
          fill(t('costToday'), { cost: money(project.coordinatorToday ?? 0) }),
          // sensencajo's own waits show here, since DSH lists no job for them (0041 row 6).
          project.prWaits > 0 && plural(t, 'watchingPulls', project.prWaits)].filter(Boolean).join(' · ')))
    }

    /** The project's spend: today against its daily budget, the 7 days, and since it began, coordinator against threads (0028 row 16). */
    function SpendCard({ project, t }) {
      const days = project.days ?? []
      const today = project.todayCost ?? 0
      const daily = project.budget?.daily
      const level = daily === undefined ? undefined : today >= daily ? 'cap' : today >= 0.8 * daily ? 'soft' : undefined
      const week = days.reduce((sum, d) => sum + d.cost, 0)
      // Each day stacks its coordinator's calls under the threads'; the legend sums the same 7 days (0028 p0#7).
      const parts = [
        { of: (d) => d.coordinator ?? 0, name: (cost) => fill(t('legendCoordinator'), { cost: money(cost) }) },
        { of: (d) => Math.max(0, d.cost - (d.coordinator ?? 0)), name: (cost) => fill(t('legendThreads'), { cost: money(cost) }) },
      ]
      return h('section', { className: 'sensencajo-panel-card' },
        cardHead(t('spendTitle'), h('span', { className: 'sensencajo-spacer' }), h('span', { className: 'sensencajo-caption' }, fill(t('weekLine'), { week: money(week) }))),
        figure(money(today), daily === undefined ? t('todayNoBudget') : fill(t('ofDaily'), { budget: money(daily) }), level),
        days.length > 0 && h(ColumnChart, { days, line: daily, label: t('spend7'), parts }),
        days.length > 0 && h('div', { className: 'sensencajo-legend' }, parts.map((part, k) => h('span', { key: k },
          h('span', { className: 'sensencajo-key', 'data-part': String(k + 1) }), part.name(days.reduce((sum, d) => sum + part.of(d), 0))))))
    }

    /** The project's last 8 done reports, first-try passes, criteria and reviews (0028 row 17). */
    /** One proposed rule: its text, why, the threads' tasks, and the owner's Add to rules and Dismiss (0040 row 8). */
    function ProposedRule({ project, proposal, reload, t }) {
      const [state, save] = useSave('/sensencajo/rule')
      const answer = async (action) => { if (await save({ projectId: project.id, id: proposal.id, action }) !== undefined) reload() }
      return h('div', { className: 'sensencajo-rule' },
        h('p', { className: 'sensencajo-caption' }, t(proposal.for === 'reviews' ? 'ruleForReviews' : 'ruleForThreads')),
        h('p', { className: 'sensencajo-rule-text' }, proposal.rule),
        h('p', { className: 'sensencajo-caption' }, fill(t('ruleWhy'), { why: proposal.why })),
        h('p', { className: 'sensencajo-caption' }, `${t('ruleSeenIn')} ${proposal.tasks.map((task) => (task.length > 60 ? `${task.slice(0, 59)}…` : task)).join('; ')}`),
        h('div', { className: 'sensencajo-card-row' },
          h(Button, { size: 'sm', variant: 'outline', disabled: state.saving, onClick: () => answer('add') }, h(CheckIcon), t('ruleAdd')),
          h(Button, { size: 'sm', disabled: state.saving, onClick: () => answer('dismiss') }, h(CloseIcon), t('ruleDismiss')),
          state.error !== undefined && h('span', { className: 'sensencajo-failed', role: 'alert' }, fill(t('ruleFailed'), { reason: state.error }))))
    }

    /** The coordinator's proposed standing rules, only while one waits (0040 row 8). */
    function RulesCard({ project, reload, t }) {
      const proposals = project.ruleProposals ?? []
      if (proposals.length === 0) return null
      return h('section', { className: 'sensencajo-panel-card', 'aria-label': t('rulesTitle') },
        cardHead(t('rulesTitle'), h('span', { className: 'sensencajo-caption' }, t('rulesCaption'))),
        proposals.map((proposal) => h(ProposedRule, { key: proposal.id, project, proposal, reload, t })))
    }

    function QualityCard({ project, t }) {
      const stats = project.stats ?? {}
      const done = project.threads.filter((th) => th.lastStatus === 'done' && th.lastReportAt !== undefined)
        .sort((a, b) => b.lastReportAt - a.lastReportAt).slice(0, 8).reverse()
      const noCheck = !Object.values(project.checks ?? {}).some((command) => command.trim())
      // The route's own flag: a working thread can owe its review too, though its row shows Working (0028 row 32).
      const owed = project.threads.filter((th) => th.reviewOwed).length
      const checkOf = (th) => (th.check === undefined ? 'none' : th.check.passed ? 'passed' : 'failed')
      return h('section', { className: 'sensencajo-panel-card' },
        cardHead(t('qualityTitle'), h('span', { className: 'sensencajo-caption' }, t('qualityCaption'))),
        done.length > 0 && h('div', { className: 'sensencajo-squares' }, done.map((th) => h('span', {
          key: th.sessionId, className: 'sensencajo-square', 'data-check': checkOf(th),
          title: fill(t(`square_${checkOf(th)}`), { task: th.task, turn: th.turn ?? '?' }),
        }))),
        h('p', { className: 'sensencajo-sentence' }, fill(t('firstTry'), { p: stats.firstTryPasses ?? 0, done: stats.doneReports ?? 0 }),
          noCheck && ` ${t('firstTryNoCheck')}`),
        h('dl', { className: 'sensencajo-facts' },
          h('dt', null, t('criteriaNamedLabel')), h('dd', null, fill(t('criteriaOf'), { named: stats.criteriaNamed ?? 0, total: stats.criteriaTotal ?? 0 })),
          h('dt', null, t('reviewsOwedLabel')), h('dd', { 'data-tone': owed > 0 ? 'red' : undefined }, owed),
          h('dt', null, t('reviewsLabel')), h('dd', null, fill(t('reviewsLine'), { reviews: stats.reviews ?? 0, broken: stats.broken ?? 0, unproven: stats.unproven ?? 0 }))))
    }

    /** What the project is set to, read-only, with Edit in Settings (0028 row 18). */
    function SetupCard({ project, data, onEdit, t }) {
      const none = () => h('span', { className: 'sensencajo-muted' }, t('none'))
      const names = shortNames(project.dirs)
      const checks = project.dirs.map((dir, i) => {
        const command = (project.checks?.[dir] ?? '').trim()
        return h('div', { key: dir }, project.dirs.length > 1 && `${names[i]}: `, command || none())
      })
      const daily = project.budget?.daily
      const weekly = project.budget?.weekly
      const limit = rolloverLimit(data.defaults)
      const model = (m) => m?.model || t('dshDefault')
      const effort = project.threadModel?.effort ? fill(t('effortPart'), { effort: project.threadModel.effort }) : ''
      const facts = [
        ['folders', h('span', { title: project.dirs.join('\n') }, names.join(', '))],
        ['presetWord', project.preset || t('metaDefault')],
        ['checkCommand', checks],
        ['setupDaily', daily === undefined ? none() : `${money(daily)} · ${t(project.pauseAtBudget ? 'pauseOn' : 'pauseOff')}`],
        ['setupWeekly', weekly === undefined ? none() : money(weekly)],
        ['openThreads', project.maxOpenThreads === undefined ? none() : fill(t('upTo'), { n: project.maxOpenThreads })],
        ['rolloverAt', limit > 0 ? kilo(limit) : t('never')],
        ['modelsWord', fill(t('modelsLine'), { thread: model(project.threadModel), effort, coordinator: model(project.coordinatorModel) })],
      ]
      return h('section', { className: 'sensencajo-panel-card' },
        cardHead(t('setupTitle'), h('span', { className: 'sensencajo-spacer' }),
          h(Button, { size: 'sm', 'aria-haspopup': 'dialog', 'aria-label': fill(t('settingsOf'), { name: project.name }), onClick: onEdit }, t('editInSettings'))),
        h('dl', { className: 'sensencajo-facts' }, facts.map(([key, value]) => [h('dt', { key: `t${key}` }, t(key)), h('dd', { key: `d${key}` }, value)])))
    }

    /** The project page: header, Coordinator and Spend, Threads, then Quality and Setup (0028 rows 15-18). */
    function ProjectView({ project, data, now, onBack, openSession, reload, onArchive, t }) {
      const [dialog, setDialog] = React.useState(undefined)
      const close = () => setDialog(undefined)
      const { needs, progress } = threadRows([project], { history: false, projectRows: true })
      const archived = project.archivedAt !== undefined
      return [
        h('button', { key: 'back', type: 'button', className: 'sensencajo-link sensencajo-back', onClick: onBack }, t('title')),
        h('div', { key: 'header', className: 'sensencajo-header' },
          h('h1', { 'data-size': 'lg' }, project.name),
          needs.length > 0 && h('span', { className: 'sensencajo-count', 'data-tone': 'red' }, fill(t('needYou'), { n: needs.length })),
          progress.length > 0 && h('span', { className: 'sensencajo-count' }, fill(t('projProgress'), { n: progress.length })),
          h('div', { className: 'sensencajo-header-actions' },
            archived ? h(UnarchiveButton, { project, reload, t }) : [
              h(PauseButton, { key: 'pause', project, reload, t }),
              h(Button, { key: 'settings', size: 'sm', variant: 'outline', 'aria-label': fill(t('settingsOf'), { name: project.name }), 'aria-haspopup': 'dialog', onClick: () => setDialog('settings') },
                h(GearIcon), t('settings')),
              // A paused project starts nothing until Resume (0026 row 7).
              project.pausedAt === undefined && h(Button, { key: 'thread', size: 'sm', variant: 'primary', 'aria-haspopup': 'dialog', onClick: () => setDialog('thread') },
                h(PlusIcon), t('newThread')),
            ])),
        h('div', { key: 'caption', className: 'sensencajo-caption' }, fill(t('projectCaption'), {
          folder: shortNames(project.dirs).join(', '), preset: project.preset || t('metaDefault'), n: project.threads.length,
        })),
        h('div', { key: 'top', className: 'sensencajo-pair' },
          h(CoordinatorCard, { project, data, now, openSession, reload, t }),
          h(SpendCard, { project, t })),
        h(RulesCard, { key: 'rules', project, reload, t }),
        h(ThreadsCard, { key: 'threads', projects: [project], dashboard: false, now, defaults: data.defaults, openSession, reload, onArchive, t }),
        // Below Threads, only while DSH's forge is there (0005 row 16).
        data.forge === true && h(PullRequestsCard, { key: 'pulls', project, t }),
        h('div', { key: 'bottom', className: 'sensencajo-pair' },
          h(QualityCard, { project, t }),
          h(SetupCard, { project, data, onEdit: () => setDialog('settings'), t })),
        // Archive project runs in `kept`, like a thread's archive, so DSH unmounting the page keeps it (0028 row 29).
        dialog === 'settings' && h(SettingsModal, { key: 'settings', project, forge: data.forge === true, subagentModels: data.subagentModels, onClose: close, onSaved: reload, t,
          onDialog: (name) => (name === 'archive' ? (close(), setProjectArchive({ projectId: project.id })) : setDialog(name)) }),
        dialog === 'delete' && h(DeleteProjectModal, { key: 'delete', project, onClose: close, onSaved: reload, t }),
        dialog === 'thread' && h(NewThreadModal, { key: 'thread', project, onClose: close, onSaved: reload, t }),
      ]
    }

    /** Two views in DSH's one main slot: the dashboard and a project page (0028 row 1). */
    function Page({ t, openSession, renderFactorySlot }) {
      const { data, error, loading, reload } = usePanelState()
      const [, setTick] = React.useState(0)
      const [adding, setAdding] = React.useState(false)
      // The view and the Archive jobs live in `kept`, so DSH unmounting the page loses none of them (0028 rows 1, 29).
      kept.notify = () => setTick((n) => n + 1)
      kept.reload = reload
      const { view, archive, projectArchive, bulkArchive } = kept
      const archiving = projectArchive === undefined ? undefined : data?.projects.find((p) => p.id === projectArchive.projectId)
      const setView = (next) => { kept.view = next; kept.notify() }
      // A project gone from the poll (removed) shows the dashboard.
      const project = view.view === 'project' ? data?.projects.find((p) => p.id === view.projectId) : undefined
      const now = Date.now()
      const common = { now, openSession, reload, onArchive: (thread) => setArchive({ thread }), t }
      return h(FactoryContext.Provider, { value: renderFactorySlot }, h('div', { className: 'sensencajo-page' },
        h('style', null, CSS),
        error && h('div', { className: 'sensencajo-error', role: 'alert' }, fill(t('loadFailed'), { reason: error })),
        loading && !data && !error && h('div', { className: 'sensencajo-note' }, t('loading')),
        data && (project !== undefined
          ? h(ProjectView, { project, data, onBack: () => setView({ view: 'dashboard' }), ...common })
          : h(Dashboard, { data, onOpen: (projectId) => setView({ view: 'project', projectId }), onAdd: () => setAdding(true), ...common })),
        adding && h(AddProjectModal, { onClose: () => setAdding(false), onSaved: reload, t }),
        archive && h(ArchiveModal, { job: archive, onClose: () => setArchive(undefined), t }),
        bulkArchive && h(BulkArchiveModal, { job: bulkArchive, onClose: () => setBulkArchive(undefined), t }),
        archiving !== undefined && h(ProjectArchiveModal, { project: archiving, job: projectArchive, onClose: () => setProjectArchive(undefined), t })))
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'layout'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN }), 'sensencajo: dictionary')
        // DSH falls back to the conversation when it clears an archived session it last showed; an archive the panel
        // started selects the panel again, after DSH's own update has run (0028 row 29).
        ctx.effect(() => ctx.layout.panelInfo.subscribe(() => {
          if (ctx.layout.panelInfo.getSnapshot().activePanelId === null && Date.now() < kept.holdUntil) setTimeout(() => ctx.layout.selectPanel(NS))
        }), 'sensencajo: keep the panel through an archive')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: NS, order: 20, label: () => t('title'), locale: NS,
        }, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({
          // A row opens its session in the main view; DSH hides blank sessions, so for a new coordinator this is the only way in.
          // Opening a session ends any archive hold, so the panel does not pull the owner back (0028 row 29).
          name: 'main', key: NS, locale: NS, inject: () => ({ t, openSession: (sessionId) => { kept.holdUntil = 0; ctx.uiWorkspace.openSession(sessionId) } }),
        }, Page))
        // After the built-in pages (account -10 to remote-connection 25).
        // The way back from a session sensencajo owns: its project's page, a thread's row opened there (0029 rows 1, 5).
        const back = ({ projectId, kind, sessionId }) => {
          kept.view = { view: 'project', projectId }
          kept.focus = kind === 'thread' ? sessionId : undefined
          kept.notify?.()
          ctx.layout.selectPanel(NS)
        }
        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions', id: NS, order: -20, locale: NS, inject: (sessionId) => ({ sessionId, t, back }),
        }, SessionBack))
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: NS, order: 50, label: () => t('title'), locale: NS, inject: () => ({ t }),
        }, DefaultsSection))
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: NS }, Icon))
        // dsh-hookah-ui's optional service: its sidebar nests each thread under its project's current coordinator. Read
        // here and not in the page, which is mounted only while the panel is open (0044 rows 3-4).
        ctx.inject(['sessionOwners'], (scope) => scope.effect(() => {
          let clear
          // Only the console tells: a changed contract would otherwise look like a sidebar that does not nest.
          const stop = poll('/sensencajo/owners', ({ owners }) => { clear = scope.sessionOwners.set(NS, owners) },
            (error) => console.error('sensencajo: session owners not set:', error))
          return () => { stop(); clear?.() }
        }, 'sensencajo: session owners'))
      },
    }
  },
})
