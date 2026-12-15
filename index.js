/** Host half of sensencajo: project registry, memory injection, and worktree threads. */
import { randomUUID } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { memoryPath, openStore, parseCommand, projectForCwd, slugify } from './store.js'

// A locally linked bundle may not resolve DSH packages; apply() applies the same defaults without the schema.
let z
try {
  z = (await import('@deepseek-ai/schemastery')).default
} catch {}

const DEFAULTS = { root: join(homedir(), '.dsh', 'sensencajo'), memoryMaxChars: 8000 }

export const Config = z?.object({
  root: z.string().default(DEFAULTS.root).description('Directory holding store.json and per-project memory files.'),
  memoryMaxChars: z.natural().default(DEFAULTS.memoryMaxChars).description('Longest project memory injected into a session, in characters; longer files are cut.'),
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

  async function run(agent, command) {
    switch (command.action) {
      case 'project-add': return addProject(command)
      case 'project-list': return listProjects()
      case 'project-rm': return removeProject(command.id)
      default:
        if (command.error === undefined) return command.usage
        throw new Error(`${command.error}\n${command.usage}`)
    }
  }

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
