/** Host half of sensencajo: project registry, memory injection and write-back, worktree threads, and per-project coordinators. */
import { randomUUID } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { catalogRejects, cutMemory, datedLine, memoryPath, nextThreadName, openStore, parseCommand, projectForCwd, reportText, slugify, writeAtomic } from './store.js'

// A locally linked bundle may not resolve DSH packages; apply() applies the same defaults without the schema.
let z
try {
  z = (await import('@deepseek-ai/schemastery')).default
} catch {}
// Adds the model-switch notice core sessions carry; a thread works without it when the package does not resolve.
let installModelSelection
try {
  ({ installModelSelection } = await import('@deepseek-ai/dsh-agent'))
} catch {}

const DEFAULTS = { root: join(homedir(), '.dsh', 'sensencajo'), memoryMaxChars: 8000, refreshMs: 5000, wakeSummaryChars: 2000 }

export const Config = z?.object({
  root: z.string().default(DEFAULTS.root).description('Directory holding store.json and per-project memory files.'),
  memoryMaxChars: z.natural().default(DEFAULTS.memoryMaxChars).description('Longest project memory injected into a session, in characters; longer files are cut.'),
  refreshMs: z.natural().default(DEFAULTS.refreshMs).description('How often the open panel re-reads projects and threads, in milliseconds.'),
  wakeSummaryChars: z.natural().default(DEFAULTS.wakeSummaryChars).description('Longest thread result, and longest task, a coordinator receives in one report, in characters; longer text is cut.'),
})

export const inject = ['agents']

/** Sources whose context lacks the memory: a new session, or one whose history was cleared or compacted. */
const MEMORY_SOURCES = new Set(['startup', 'clear', 'compact'])

const SPAWN_TOOL = 'sensencajo_spawn_thread'
const MEMORY_TOOL = 'sensencajo_memory_append'
const STRING_OUTPUT = Object.freeze({ schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] })

/** A frozen user-role message, the shape agent.inject() and agent.followup() take. */
function userMessage(text, kind) {
  return Object.freeze({ id: randomUUID(), role: 'user', content: [{ type: 'text', text }], source: { kind } })
}

export function apply(ctx, config) {
  const cfg = { ...DEFAULTS, ...config }
  const store = openStore(cfg.root)
  ctx.effect(() => () => store.flush(), 'sensencajo: store flush')

  /** The session's current directory, as the working-directory service records it. */
  const cwdOf = (session) => ctx.get('workingDirectory')?.get(session) ?? session.header?.cwd

  async function memoryText(project) {
    let text
    try {
      text = await readFile(memoryPath(cfg.root, project), 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined
      throw error
    }
    text = text.trim()
    if (text === '') return undefined
    text = cutMemory(text, cfg.memoryMaxChars)
    return `<project-memory project="${project.name}">\n${text}\n</project-memory>`
  }

  // Memory goes in once per fresh context; a resumed session already holds it in its log.
  ctx.on('agent/created', async ({ agent, source }) => {
    if (!MEMORY_SOURCES.has(source)) return
    const project = projectForCwd(store.data.projects, cwdOf(agent.session))
    if (project === undefined) return
    try {
      const text = await memoryText(project)
      if (text !== undefined) agent.inject(userMessage(text, 'sensencajo-memory'))
    } catch (error) {
      ctx.logger?.warn?.(`sensencajo: memory of ${project.id} not injected into ${agent.id}: ${error?.message ?? error}`)
    }
  })

  function addProject({ name, dirs, options }) {
    const id = slugify(name)
    if (id === '') throw new Error(`project name "${name}" has no letters or digits`)
    if (store.data.projects[id] !== undefined) throw new Error(`project ${id} already exists`)
    const canonical = dirs.map((dir) => {
      if (!isAbsolute(dir)) throw new Error(`dir must be absolute: ${dir}`)
      if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`not a directory: ${dir}`)
      return realpathSync(dir)
    })
    const now = Date.now()
    store.data.projects[id] = {
      id,
      name,
      dirs: canonical,
      repos: options.repos ? options.repos.split(',').filter(Boolean) : [],
      memory: options.memory ?? 'memory/MEMORY.md',
      threadDefaults: { provider: options.provider ?? '', model: options.model ?? '', reasoningEffort: options.effort ?? '' },
      preset: options.preset ?? '',
      createdAt: now,
      updatedAt: now,
    }
    store.save()
    return `project ${id} added; memory: ${memoryPath(cfg.root, store.data.projects[id])}`
  }

  function listProjects() {
    const projects = Object.values(store.data.projects)
    if (projects.length === 0) return 'no projects'
    return projects.map((p) => {
      const model = p.threadDefaults.model === '' ? 'inherit' : `${p.threadDefaults.provider}/${p.threadDefaults.model}`
      return `${p.id}  ${p.dirs.join(', ')}  preset=${p.preset || 'default'} model=${model}`
    }).join('\n')
  }

  /** Change the named fields of a project; every other field, and the id, stays. */
  async function editProject({ id, options }) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    if (options.name === '') throw new Error('name cannot be empty')
    if (options.memory === '') throw new Error('memory path cannot be empty')
    const named = Object.fromEntries([['provider', options.provider], ['model', options.model], ['reasoningEffort', options.effort]]
      .filter(([, value]) => value !== undefined))
    if (Object.keys(named).length > 0) {
      const before = project.threadDefaults
      let wanted = { ...before, ...named }
      if (wanted.model === '') {
        if (named.provider || named.reasoningEffort) throw new Error('provider and effort apply only with a model; name model=<id> too')
        wanted = { provider: '', model: '', reasoningEffort: '' }
      }
      // Validated as a spawn would use it; a rejected override writes nothing.
      if (wanted.model !== '') await modelOptions(project, wanted)
      if (project.threadDefaults !== before) throw new Error(`project ${id} changed while this edit was checked; run it again`)
      project.threadDefaults = wanted
    }
    if (options.name !== undefined) project.name = options.name
    if (options.preset !== undefined) project.preset = options.preset
    if (options.memory !== undefined) project.memory = options.memory
    project.updatedAt = Date.now()
    store.save()
    const moved = options.memory === undefined ? '' : `; memory is now read from ${memoryPath(cfg.root, project)}, and no file was moved`
    return `project ${id} updated: ${Object.keys(options).join(', ')}${moved}`
  }

  function projectOf(id) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    return project
  }

  function setMemory(project, text) {
    const file = memoryPath(cfg.root, project)
    writeAtomic(file, `${cutMemory(text, cfg.memoryMaxChars)}\n`)
    const cut = text.length > cfg.memoryMaxChars ? `, cut at ${cfg.memoryMaxChars} characters` : ''
    return `memory of ${project.id} replaced at ${file}${cut}`
  }

  /** Read and write in one synchronous step, so appends in this process never interleave. */
  function appendMemory(project, text) {
    const file = memoryPath(cfg.root, project)
    let current = ''
    try {
      current = readFileSync(file, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
    const next = `${current}${current === '' || current.endsWith('\n') ? '' : '\n'}${datedLine(text)}\n`
    writeAtomic(file, next)
    const length = next.trim().length
    const over = length <= cfg.memoryMaxChars ? '' : `; the file is ${length} characters, past memoryMaxChars (${cfg.memoryMaxChars}): sessions receive only its first ${cfg.memoryMaxChars}, so the newest lines are not injected until a user condenses it with /sensencajo memory set`
    return `appended to the memory of ${project.id} at ${file}${over}`
  }

  function removeProject(id) {
    if (store.data.projects[id] === undefined) throw new Error(`unknown project ${id}`)
    delete store.data.projects[id]
    store.save()
    return `project ${id} removed; its threads' sessions and worktrees are left in place`
  }

  /**
   * AgentOptions for `wanted`: the live default when it names no model, else its validated override.
   * @param {{ id: string }} project @param {{ provider: string, model: string, reasoningEffort: string }} wanted
   * @returns {Promise<object | undefined>}
   */
  async function modelOptions(project, wanted) {
    if (wanted.model === '') {
      const defaults = ctx.get('agentDefaultModel')
      if (defaults === undefined) return undefined
      // Getters, as the session controller uses: a session that records no selection follows default changes.
      return {
        get provider() { return defaults.currentSelection().provider },
        get model() { return defaults.currentSelection().model },
        get reasoningEffort() { return defaults.currentSelection().reasoningEffort },
      }
    }
    if (wanted.provider === '') throw new Error(`project ${project.id} sets model "${wanted.model}" without a provider`)
    const controller = ctx.get('modelController')
    if (controller === undefined) throw new Error(`project ${project.id} overrides the model, but no model catalog is available to validate it`)
    const selection = { provider: wanted.provider, model: wanted.model, reasoningEffort: wanted.reasoningEffort || undefined }
    const reason = catalogRejects(await controller.catalog(), selection)
    if (reason !== undefined) throw new Error(`project ${project.id} model override rejected: ${reason}`)
    return selection
  }

  /**
   * Everything agents.create needs for a session on `wanted`'s model and `presetId` (empty: the configured default).
   * As the session controller composes a session: resolve the preset first, mount it before publication.
   */
  async function compose(project, wanted, presetId) {
    const agentOptions = await modelOptions(project, wanted)
    const presets = ctx.get('agentPresets')
    const preset = presets === undefined ? undefined : (await presets.resolve(presetId || undefined)).id
    if (preset === undefined && presetId) throw new Error(`project ${project.id} sets preset "${presetId}", but no preset registry is available`)
    return {
      ...(agentOptions === undefined ? {} : { agentOptions }),
      preset,
      setup: async (agentCtx) => {
        installModelSelection?.(agentCtx)
        if (preset !== undefined) await presets.mount(agentCtx, preset)
      },
    }
  }

  async function spawnThread(caller, { projectId, dir, task }) {
    const project = store.data.projects[projectId]
    if (project === undefined) throw new Error(`unknown project ${projectId}`)
    const worktrees = ctx.get('worktrees')
    if (worktrees === undefined) throw new Error('ctx.worktrees is unavailable; mount @deepseek-ai/dsh-experimental-worktree')
    const source = dir === undefined ? project.dirs[0] : realpathSync(dir)
    if (!project.dirs.includes(source)) throw new Error(`${dir} is not a dir of project ${project.id}: ${project.dirs.join(', ')}`)
    const { preset, ...composed } = await compose(project, project.threadDefaults, project.preset)

    // Reserve the name before the first await on creation, so concurrent spawns never pick the same branch.
    const sessionId = `session-${randomUUID()}`
    const name = `sensencajo/${nextThreadName(store.data.threads, project.id)}`
    const createdAt = Date.now()
    store.data.threads[sessionId] = { projectId: project.id, dir: source, branch: name, task, createdAt }
    let handle
    try {
      handle = await ctx.agents.create({
        sessionId,
        meta: { cwd: source, parentSession: caller.id, ...(preset === undefined ? {} : { agentPreset: preset }) },
        ...composed,
      })
      const worktree = await worktrees.create(handle.agent, { name })
      store.data.threads[sessionId] = {
        projectId: project.id,
        dir: source,
        branch: worktree.branch,
        worktree: worktree.path,
        baseCommit: worktree.baseCommit,
        task,
        createdAt,
      }
    } catch (error) {
      delete store.data.threads[sessionId]
      await handle?.dispose().catch(() => {})
      throw error
    }
    store.save()
    handle.agent.followup(userMessage(task, 'user'))
    const t = store.data.threads[sessionId]
    return `thread ${sessionId} started on ${t.branch} at ${t.worktree} (base ${t.baseCommit.slice(0, 12)})`
  }

  /** Projects whose skipped wake was already logged this host run. */
  const skipLogged = new Set()

  async function createCoordinator(caller, { id, options }) {
    const project = store.data.projects[id]
    if (project === undefined) throw new Error(`unknown project ${id}`)
    if (project.coordinatorSessionId !== undefined) {
      const ignored = Object.keys(options).length === 0 ? '' : `; ${Object.keys(options).join(', ')} not applied`
      return `project ${id} already has coordinator ${project.coordinatorSessionId}${ignored}`
    }
    const defaults = { preset: options.preset ?? '', provider: options.provider ?? '', model: options.model ?? '', reasoningEffort: options.effort ?? '' }
    // Recorded before the first await: a concurrent command sees it and creates nothing,
    // and the agent/created listener already knows the session as this project's coordinator.
    const sessionId = `session-${randomUUID()}`
    project.coordinatorSessionId = sessionId
    project.coordinatorDefaults = defaults
    try {
      const { preset, ...composed } = await compose(project, defaults, defaults.preset)
      await ctx.agents.create({
        sessionId,
        meta: { cwd: project.dirs[0], parentSession: caller.id, ...(preset === undefined ? {} : { agentPreset: preset }) },
        ...composed,
      })
    } catch (error) {
      if (project.coordinatorSessionId === sessionId) {
        delete project.coordinatorSessionId
        delete project.coordinatorDefaults
      }
      throw error
    }
    project.updatedAt = Date.now()
    skipLogged.delete(id)
    store.save()
    return `coordinator ${sessionId} created for project ${id} in ${project.dirs[0]}; its threads now report to it`
  }

  /** The project `sessionId` coordinates, if any. */
  const coordinatedProject = (sessionId) => Object.values(store.data.projects).find((p) => p.coordinatorSessionId === sessionId)

  /** The tool a coordinator starts follow-up threads with: hub and spokes, so threads never get it. */
  function spawnTool(project) {
    return {
      name: SPAWN_TOOL,
      description: `Start a worktree thread for project ${project.name}: a new session that works on the task on its own git branch, in a worktree of one of the project's repositories. Each turn the thread finishes is reported back to you as a <thread-report>. Start one thread per repository a change touches.`,
      parameters: {
        type: 'object',
        properties: {
          dir: { type: 'string', enum: project.dirs, description: 'Repository the thread works in.' },
          task: { type: 'string', description: 'What the thread should do. The thread sees only this text and the project memory.' },
        },
        required: ['dir', 'task'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args, exec) {
        if (typeof args?.task !== 'string' || args.task.trim() === '') throw new Error('task must be a non-empty string')
        if (typeof args.dir !== 'string') throw new Error(`dir must be one of: ${project.dirs.join(', ')}`)
        return spawnThread(exec.agent ?? { id: project.coordinatorSessionId }, { projectId: project.id, dir: args.dir, task: args.task.trim() })
      },
    }
  }

  /** The coordinator's write half of project memory: append only, so no agent can erase it. */
  function memoryTool(project) {
    return {
      name: MEMORY_TOOL,
      description: `Append one dated line to the memory of project ${project.name}, which every new session in the project receives. Record durable facts later threads need, such as decisions and conventions, not progress.`,
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'The fact to record, as one line; line breaks become spaces.' } },
        required: ['text'],
        additionalProperties: false,
      },
      output: STRING_OUTPUT,
      async execute(args) {
        if (typeof args?.text !== 'string' || args.text.trim() === '') throw new Error('text must be a non-empty string')
        return appendMemory(projectOf(project.id), args.text)
      },
    }
  }

  // Per-agent registrations live on agent.ctx; their disposers are also kept here, so unloading the plugin removes them.
  const toolDisposers = new Map()
  ctx.effect(() => () => {
    for (const dispose of toolDisposers.values()) dispose()
    toolDisposers.clear()
  }, 'sensencajo: coordinator tools')
  /** Coordinators get the spawn tool; threads lose the host's session_send_message, so no thread can reach another session. */
  function equip(agent) {
    if (toolDisposers.has(agent.id) || ctx.get('tools') === undefined) return
    const project = coordinatedProject(agent.id)
    if (project !== undefined) {
      toolDisposers.set(agent.id, agent.ctx.effect(() => {
        const disposers = [agent.ctx.tools.register(spawnTool(project)), agent.ctx.tools.register(memoryTool(project))]
        return () => disposers.forEach((dispose) => dispose())
      }, 'sensencajo: coordinator tools'))
    } else if (store.data.threads[agent.id] !== undefined) {
      toolDisposers.set(agent.id, agent.ctx.effect(() => agent.ctx.tools.restrict({ deny: ['session_send_message'] }), 'sensencajo: thread isolation'))
    }
  }
  ctx.on('agent/created', ({ agent }) => equip(agent))
  ctx.on('agent/disposed', ({ agent }) => toolDisposers.delete(agent.id))
  for (const sessionId of [...Object.values(store.data.projects).map((p) => p.coordinatorSessionId), ...Object.keys(store.data.threads)]) {
    const live = sessionId === undefined ? undefined : ctx.agents.get?.(sessionId)
    if (live !== undefined) equip(live)
  }

  /** The current turn's last non-empty assistant text, per live thread session. */
  const lastText = new Map()
  ctx.on('session/event', (session, event) => {
    const thread = store.data.threads[session.id]
    if (thread === undefined) return
    if (event.type === 'turn/start') lastText.delete(session.id)
    if (event.type === 'assistant/message') {
      const text = event.data.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('')
      if (text.trim() !== '') lastText.set(session.id, text)
    }
    if (event.type === 'turn/end') {
      const summary = lastText.get(session.id)
      lastText.delete(session.id)
      wake(session.id, thread, event.data, summary).catch((error) => {
        ctx.logger?.warn?.(`sensencajo: report of ${session.id} turn ${event.data.turn} not delivered: ${error?.message ?? error}`)
      })
    }
  })

  /** Report one finished thread turn to its project's coordinator, at most once per turn. */
  async function wake(sessionId, thread, { turn, reason }, summary) {
    const project = store.data.projects[thread.projectId]
    if (project?.coordinatorSessionId === undefined) {
      if (project !== undefined && !skipLogged.has(project.id)) {
        skipLogged.add(project.id)
        ctx.logger?.info?.(`sensencajo: ${project.id} has no coordinator; thread reports are skipped`)
      }
      return
    }
    if (turn <= (thread.lastReportedTurn ?? 0)) return
    thread.lastReportedTurn = turn
    store.save()
    store.flush()
    const resolver = ctx.get('sessionController')
    if (resolver === undefined) throw new Error('the sessionController service is unavailable to wake the coordinator')
    const resolved = await resolver.resolveAgent(project.coordinatorSessionId)
    if (resolved.error !== undefined) throw resolved.error
    const text = reportText({ sessionId, projectId: project.id, turn, reason: reason?.kind ?? String(reason), dir: thread.dir, branch: thread.branch, task: thread.task }, summary, cfg.wakeSummaryChars)
    resolved.agent.followup(userMessage(text, 'sensencajo-report'))
  }

  async function run(agent, command) {
    switch (command.action) {
      case 'thread': return spawnThread(agent, command)
      case 'project-coordinator': return createCoordinator(agent, command)
      case 'project-edit': return editProject(command)
      case 'memory-set': return setMemory(projectOf(command.projectId), command.text)
      case 'memory-append': return appendMemory(projectOf(command.projectId), command.text)
      case 'project-add': return addProject(command)
      case 'project-list': return listProjects()
      case 'project-rm': return removeProject(command.id)
      default:
        if (command.error === undefined) return command.usage
        throw new Error(`${command.error}\n${command.usage}`)
    }
  }

  /** One read of everything the panel shows; live fields come from the agent registry and token meter. */
  function panelState() {
    const label = (s) => (s?.model ? `${s.provider}/${s.model}` : undefined)
    /** What the registry and token meter say about one session right now. */
    const liveFields = (sessionId) => {
      const agent = ctx.agents.get(sessionId)
      const pressure = agent === undefined ? undefined : ctx.get('tokenMeter')?.contextPressure(agent.session)
      return {
        state: agent?.status === 'running' ? 'working' : 'idle',
        live: agent !== undefined,
        model: label(agent?.model.current()),
        tokens: pressure === undefined ? undefined : { used: pressure.pressureTokens, window: pressure.contextWindow },
      }
    }
    const threads = Object.entries(store.data.threads).map(([sessionId, thread]) => ({
      sessionId,
      projectId: thread.projectId,
      branch: thread.branch,
      worktree: thread.worktree,
      task: thread.task,
      createdAt: thread.createdAt,
      ...liveFields(sessionId),
    }))
    const projects = Object.values(store.data.projects).map((p) => ({
      id: p.id,
      name: p.name,
      dirs: p.dirs,
      preset: p.preset,
      model: label(p.threadDefaults),
      coordinator: p.coordinatorSessionId === undefined ? undefined : { sessionId: p.coordinatorSessionId, ...liveFields(p.coordinatorSessionId) },
      threads: threads.filter((t) => t.projectId === p.id).sort((a, b) => b.createdAt - a.createdAt),
    }))
    return { refreshMs: cfg.refreshMs, projects }
  }

  ctx.inject(['webServer'], (ctx) => {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: '/sensencajo/state',
      resource: async () => Response.json(panelState(), { headers: { 'cache-control': 'no-store' } }),
    }), 'sensencajo: state route')
  })

  ctx.inject(['commands'], (ctx) => {
    ctx.effect(() => ctx.commands.register({
      name: 'sensencajo',
      description: 'Manage sensencajo projects, coordinators and project memory, and spawn worktree threads',
      input: { hint: 'project add|list|edit|rm|coordinator …, thread <projectId> <task>, memory set|append <projectId> <text>' },
      handler: async ({ agent, rawInput }) => {
        try {
          return { kind: 'success', text: await run(agent, parseCommand(rawInput)) }
        } catch (error) {
          return { kind: 'error', text: `sensencajo: ${error?.message ?? error}` }
        }
      },
    }), 'sensencajo: command')
  })
}
