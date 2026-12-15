/** Host half of sensencajo: project registry, memory injection, and worktree threads. */
import { randomUUID } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { catalogRejects, memoryPath, nextThreadName, openStore, parseCommand, projectForCwd, slugify } from './store.js'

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

const DEFAULTS = { root: join(homedir(), '.dsh', 'sensencajo'), memoryMaxChars: 8000, refreshMs: 5000 }

export const Config = z?.object({
  root: z.string().default(DEFAULTS.root).description('Directory holding store.json and per-project memory files.'),
  memoryMaxChars: z.natural().default(DEFAULTS.memoryMaxChars).description('Longest project memory injected into a session, in characters; longer files are cut.'),
  refreshMs: z.natural().default(DEFAULTS.refreshMs).description('How often the open panel re-reads projects and threads, in milliseconds.'),
})

export const inject = ['agents']

/** Sources whose context lacks the memory: a new session, or one whose history was cleared or compacted. */
const MEMORY_SOURCES = new Set(['startup', 'clear', 'compact'])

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
    if (text.length > cfg.memoryMaxChars) {
      text = `${text.slice(0, cfg.memoryMaxChars)}\n\n[memory cut at ${cfg.memoryMaxChars} characters]`
    }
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

  function removeProject(id) {
    if (store.data.projects[id] === undefined) throw new Error(`unknown project ${id}`)
    delete store.data.projects[id]
    store.save()
    return `project ${id} removed; its threads' sessions and worktrees are left in place`
  }

  /**
   * The thread's AgentOptions: the live default when the project names no model, else its validated override.
   * @returns {Promise<object | undefined>}
   */
  async function threadModel(project) {
    const wanted = project.threadDefaults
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

  async function spawnThread(caller, { projectId, dir, task }) {
    const project = store.data.projects[projectId]
    if (project === undefined) throw new Error(`unknown project ${projectId}`)
    const worktrees = ctx.get('worktrees')
    if (worktrees === undefined) throw new Error('ctx.worktrees is unavailable; mount @deepseek-ai/dsh-experimental-worktree')
    const source = dir === undefined ? project.dirs[0] : realpathSync(dir)
    if (!project.dirs.includes(source)) throw new Error(`${dir} is not a dir of project ${project.id}: ${project.dirs.join(', ')}`)
    const agentOptions = await threadModel(project)
    // As the session controller composes a session: resolve the preset first, mount it before publication.
    const presets = ctx.get('agentPresets')
    const preset = presets === undefined ? undefined : (await presets.resolve(project.preset || undefined)).id
    if (preset === undefined && project.preset !== '') throw new Error(`project ${project.id} sets preset "${project.preset}", but no preset registry is available`)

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
        ...(agentOptions === undefined ? {} : { agentOptions }),
        setup: async (agentCtx) => {
          installModelSelection?.(agentCtx)
          if (preset !== undefined) await presets.mount(agentCtx, preset)
        },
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

  async function run(agent, command) {
    switch (command.action) {
      case 'thread': return spawnThread(agent, command)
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
    const threads = Object.entries(store.data.threads).map(([sessionId, thread]) => {
      const agent = ctx.agents.get(sessionId)
      const pressure = agent === undefined ? undefined : ctx.get('tokenMeter')?.contextPressure(agent.session)
      return {
        sessionId,
        projectId: thread.projectId,
        branch: thread.branch,
        worktree: thread.worktree,
        task: thread.task,
        createdAt: thread.createdAt,
        state: agent?.status === 'running' ? 'working' : 'idle',
        live: agent !== undefined,
        model: label(agent?.model.current()),
        tokens: pressure === undefined ? undefined : { used: pressure.pressureTokens, window: pressure.contextWindow },
      }
    })
    const projects = Object.values(store.data.projects).map((p) => ({
      id: p.id,
      name: p.name,
      dirs: p.dirs,
      preset: p.preset,
      model: label(p.threadDefaults),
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
      description: 'Manage sensencajo projects and spawn worktree threads',
      input: { hint: 'project add|list|rm …, thread <projectId> <task>' },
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
