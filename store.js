/** sensencajo store: store.json persistence and the pure helpers the host uses. */
import { chmodSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, sep } from 'node:path'

export const FORMAT = 1
const SAVE_DELAY_MS = 250

/**
 * Write `text` to `file` whole or not at all: a temporary file beside it, then a rename.
 * A symlink is followed, so the link stays and its target gets the text; an existing file keeps its mode.
 */
export function writeAtomic(file, text) {
  let target = file
  let mode
  try {
    target = realpathSync(file)
    mode = statSync(target).mode & 0o7777
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  mkdirSync(dirname(target), { recursive: true })
  const tmp = `${target}.${process.pid}.tmp`
  writeFileSync(tmp, text)
  if (mode !== undefined) chmodSync(tmp, mode)
  renameSync(tmp, target)
}

/**
 * Load `<root>/store.json` and return it with a coalescing writer.
 * @param {string} root - plugin data directory.
 */
export function openStore(root) {
  const file = join(root, 'store.json')
  let data = { format: FORMAT, projects: {}, threads: {}, defaults: {}, usageCursors: {} }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed?.format !== FORMAT) throw new Error(`sensencajo: ${file} has format ${parsed?.format}, expected ${FORMAT}`)
    data = {
      format: FORMAT, projects: parsed.projects ?? {}, threads: parsed.threads ?? {}, defaults: parsed.defaults ?? {}, usageCursors: parsed.usageCursors ?? {},
      // The one-time spend recount is done (0019 row 1).
      ...(parsed.spendCounted === true ? { spendCounted: true } : {}),
      // And the one-time count of coordinators' past spend by day (0028 p0#10).
      ...(parsed.coordinatorSpendCounted === true ? { coordinatorSpendCounted: true } : {}),
      // Starts waiting for their model's cheapest period, kept across restarts (0025 row 4).
      ...(parsed.queued && typeof parsed.queued === 'object' ? { queued: parsed.queued } : {}),
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  let timer
  let closed = false
  const write = () => {
    clearTimeout(timer)
    timer = undefined
    writeAtomic(file, JSON.stringify(data, null, 2) + '\n')
  }
  return {
    data,
    /** Schedule one write; calls within 250 ms share it. */
    save() {
      if (!closed) timer ??= setTimeout(write, SAVE_DELAY_MS)
    },
    /** Write now if a write is pending. */
    flush() {
      if (timer !== undefined) write()
    },
    /** Write now if a write is pending, and nothing after: the copy a reload starts owns the file (0035 p2#8). */
    close() {
      this.flush()
      closed = true
    },
  }
}

/** DeepSeek's peak windows, in UTC: the default peak hours (0006 row 5). */
export const DEFAULT_PEAK_HOURS = 'Mon-Fri 01:00-04:00, 06:00-10:00'

/** A standing rule's text as compared: lower case, every run of whitespace one space, trimmed (0040 row 4). */
export const normalizeRule = (text) => String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
/** A proposed rule's words together with who reads it, so the same words may wait once for threads and once for reviews (0049 p1). */
export const ruleKey = (proposal) => `${proposal.for === 'reviews' ? 'reviews\n' : ''}${normalizeRule(proposal.rule)}`
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * Hours as { days, ranges }: days a Set of UTC weekdays (0 is Sunday), ranges [from, to) in minutes of the UTC day, a
 * range whose end is not after its start crossing midnight; undefined when `text` does not parse. Grammar: an optional
 * day range ('Mon-Fri' or 'Sat'; absent is every day), then comma-separated HH:MM-HH:MM ranges (0006 row 5). Days are
 * checked against each minute's own day.
 */
export function parsePeakHours(text) {
  const match = /^\s*(?:([A-Z][a-z]{2})(?:-([A-Z][a-z]{2}))?\s+)?(\S.*)$/.exec(String(text ?? ''))
  if (match === null) return undefined
  const from = match[1] === undefined ? 0 : DAYS.indexOf(match[1])
  const to = match[1] === undefined ? 6 : DAYS.indexOf(match[2] ?? match[1])
  if (from < 0 || to < 0) return undefined
  const days = new Set()
  for (let day = from; ; day = (day + 1) % 7) {
    days.add(day)
    if (day === to) break
  }
  const ranges = []
  for (const part of match[3].split(',')) {
    const range = /^\s*(\d\d):([0-5]\d)-(\d\d):([0-5]\d)\s*$/.exec(part)
    const start = range && Number(range[1]) * 60 + Number(range[2])
    const end = range && Number(range[3]) * 60 + Number(range[4])
    if (range === null || start >= 1440 || end > 1440) return undefined
    ranges.push([start, end])
  }
  return { days, ranges }
}

/** Whether epoch-ms `time` falls inside parsed peak hours. */
export function isPeak(time, peak) {
  const date = new Date(time)
  const minute = date.getUTCHours() * 60 + date.getUTCMinutes()
  return peak.days.has(date.getUTCDay()) && peak.ranges.some(([start, end]) => (start < end ? minute >= start && minute < end : minute >= start || minute < end))
}

/** The factor a price pays at `time`: its peakFactor inside its hours, 1 outside them or without hours. */
export function priceFactor(price, time) {
  const hours = price?.hours ? parsePeakHours(price.hours) : undefined
  return hours !== undefined && isPeak(time, hours) ? price.peakFactor : 1
}

/**
 * The first minute from `now` on at which `price` pays its lowest factor (0025 row 1): `now` when every minute costs
 * the same (no price, no hours, peakFactor 1) or when `now` is already in the cheapest period; otherwise the start of
 * the next such minute within 8 days, and `now` when none comes within them.
 */
export function cheapestStart(price, now) {
  const hours = price?.hours ? parsePeakHours(price.hours) : undefined
  if (hours === undefined || price.peakFactor === 1) return now
  const cheap = (time) => isPeak(time, hours) === price.peakFactor < 1
  if (cheap(now)) return now
  // isPeak only changes at a UTC midnight or where a range starts or ends, so only those minutes are checked (0025 p0#3).
  const edges = [0, ...hours.ranges.flat()]
  const midnight = Math.floor(now / 86400000) * 86400000
  const times = []
  for (let day = 0; day <= 8; day += 1) for (const minute of edges) times.push(midnight + day * 86400000 + minute * 60000)
  return times.filter((time) => time > now && time <= now + 8 * 86400000).sort((a, b) => a - b).find(cheap) ?? now
}

const tokenCount = (n) => (Number.isFinite(n) && n > 0 ? n : 0)

/**
 * Add one model call's DSH TokenUsage to a ledger { '<provider>/<model>': { offPeak, peak } }: inputTokens is the
 * uncached input, cache counts absent count 0 (0006 rows 1, 3).
 */
export function foldUsage(ledger, model, period, usage) {
  const bucket = ((ledger[model] ??= {})[period] ??= { miss: 0, hit: 0, write: 0, out: 0, calls: 0 })
  bucket.miss += tokenCount(usage.inputTokens)
  bucket.hit += tokenCount(usage.cacheReadTokens)
  bucket.write += tokenCount(usage.cacheWriteTokens)
  bucket.out += tokenCount(usage.outputTokens)
  bucket.calls += 1
}

/** { total, cachedShare } over ledgers, cachedShare in whole percent of input; undefined when nothing was spent (0006 row 6). */
export function usageSummary(...ledgers) {
  let miss = 0, hit = 0, write = 0, out = 0
  for (const ledger of ledgers) {
    for (const periods of Object.values(ledger ?? {})) {
      for (const bucket of Object.values(periods)) {
        miss += bucket.miss
        hit += bucket.hit
        write += bucket.write
        out += bucket.out
      }
    }
  }
  const input = miss + hit + write
  return input + out === 0 ? undefined : { total: input + out, cachedShare: input === 0 ? 0 : Math.floor((100 * hit) / input) }
}

/**
 * Check a price list from Settings: [{ provider, model, hit, miss, output, hours, peakFactor }], USD per 1M tokens, every
 * number >= 0, peakFactor 1 when absent, hours '' (no window) or parseable and `legacyHours` when absent, one entry per
 * provider/model (0006 rows 5, 7). Returns the stored list.
 */
export function checkPrices(list, legacyHours = DEFAULT_PEAK_HOURS) {
  if (!Array.isArray(list)) throw new Error('prices must be a list of { provider, model, hit, miss, output, hours, peakFactor }')
  const seen = new Set()
  return list.map((entry) => {
    const { provider, model } = entry ?? {}
    if (typeof provider !== 'string' || provider === '' || typeof model !== 'string' || model === '') throw new Error('each price names a provider and a model')
    const name = `${provider}/${model}`
    if (seen.has(name)) throw new Error(`two prices for ${name}`)
    seen.add(name)
    const hours = entry.hours === undefined ? legacyHours : entry.hours
    if (typeof hours !== 'string' || (hours.trim() !== '' && parsePeakHours(hours) === undefined)) throw new Error(`price for ${name}: hours must look like ${DEFAULT_PEAK_HOURS}`)
    const price = { provider, model, hours: hours.trim() }
    for (const field of ['hit', 'miss', 'output', 'peakFactor']) {
      // Only an absent multiplier means 1; an emptied field arrives as null and is refused like the others.
      const value = entry[field] === undefined && field === 'peakFactor' ? 1 : entry[field]
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`price for ${name}: ${field} must be a number >= 0`)
      price[field] = value
    }
    return price
  })
}

/**
 * The cost of ledgers in USD: per bucket (miss + write) * miss + hit * hit + out * output per 1M tokens, the peak
 * bucket times peakFactor (0006 row 8). { cost } when every model is priced, else { unpriced: ['<provider>/<model>'] }.
 */
export function usageCost(prices, ...ledgers) {
  const { cost, unpriced } = pricedCost(prices, ...ledgers)
  return unpriced.length > 0 ? { unpriced } : { cost }
}

/** The cost of the priced models alone, and the sorted names of the others: a budget counts those as $0 (0019 row 2). */
export function pricedCost(prices, ...ledgers) {
  const byName = new Map((prices ?? []).map((price) => [`${price.provider}/${price.model}`, price]))
  const unpriced = new Set()
  let cost = 0
  for (const ledger of ledgers) {
    for (const [name, periods] of Object.entries(ledger ?? {})) {
      const price = byName.get(name)
      if (price === undefined) {
        unpriced.add(name)
        continue
      }
      for (const [period, b] of Object.entries(periods)) {
        const usd = ((b.miss + b.write) * price.miss + b.hit * price.hit + b.out * price.output) / 1e6
        cost += period === 'peak' ? usd * price.peakFactor : usd
      }
    }
  }
  return { cost, unpriced: [...unpriced].sort() }
}

/** A time's calendar day on this machine, as 'YYYY-MM-DD' (0019 row 1). */
export function localDay(time) {
  const date = new Date(time)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Today's day key, the week's (the latest Monday through today), and the oldest day kept, 13 days before today (0019 rows 1, 2). */
export function periodDays(now) {
  const date = new Date(now)
  const day = (offset) => localDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset))
  const sinceMonday = (date.getDay() + 6) % 7
  return { today: day(0), week: Array.from({ length: sinceMonday + 1 }, (_, i) => day(i - sinceMonday)), oldest: day(-13) }
}

/** Lowercase slug usable in a branch name. */
export function slugify(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/**
 * The project whose dir, or home folder (0013 row 6), equals or contains `cwd`; the longest one wins.
 * @param {Record<string, any>} projects
 * @param {string | undefined} cwd - absolute, canonical directory.
 * @param {(project: any) => string} [homeOf] - a project's home folder, canonical.
 */
export function projectForCwd(projects, cwd, homeOf) {
  if (typeof cwd !== 'string' || cwd === '') return undefined
  let best
  let bestLength = -1
  for (const project of Object.values(projects)) {
    for (const dir of homeOf === undefined ? project.dirs : [...project.dirs, homeOf(project)]) {
      if ((cwd === dir || cwd.startsWith(dir.endsWith(sep) ? dir : dir + sep)) && dir.length > bestLength) {
        best = project
        bestLength = dir.length
      }
    }
  }
  return best
}

/** `<projectId>-<n>` with n one past the largest n any recorded thread of the project used. */
export function nextThreadName(threads, projectId) {
  let max = 0
  const prefix = `${projectId}-`
  for (const thread of Object.values(threads)) {
    if (thread.projectId !== projectId) continue
    const tail = thread.branch.slice(thread.branch.lastIndexOf('/') + 1)
    if (!tail.startsWith(prefix)) continue
    const n = Number(tail.slice(prefix.length))
    if (Number.isInteger(n) && n > max) max = n
  }
  return `${projectId}-${max + 1}`
}

/**
 * A project's home folder, `<root>/projects/<id>/`: every session sensencajo creates for it starts there, in its
 * DSH workspace (0013 row 1). Derived from the id, which never changes, so it never moves.
 * @param {string} root @param {{ id: string }} project
 */
export function projectHome(root, project) {
  return join(root, 'projects', project.id)
}

/**
 * Resolve a project's memory file: absolute as is, relative under its home folder.
 * @param {string} root @param {{ id: string, memory: string }} project
 */
export function memoryPath(root, project) {
  return isAbsolute(project.memory) ? project.memory : join(projectHome(root, project), project.memory)
}

const USAGE = [
  'Usage:',
  '  /sensencajo project add <name> <dir> [<dir>...] [memory=<path>] [preset=<id>] [provider=<id>] [model=<id>] [effort=<id>] [repos=<owner/repo,...>]',
  '  /sensencajo project list',
  '  /sensencajo project rm <projectId>',
  '  /sensencajo project archive <projectId> [stop]',
  '  /sensencajo project unarchive <projectId>',
  '  /sensencajo project pause <projectId>',
  '  /sensencajo project resume <projectId>',
  '  /sensencajo project rollover <projectId>',
  '  /sensencajo project edit <projectId> [name=<text>] [provider=<id>] [model=<id>] [effort=<id>] [preset=<id>] [memory=<path>] [pullRequests=on|off]',
  '  /sensencajo project coordinator <projectId> [preset=<id>] [provider=<id>] [model=<id>] [effort=<id>]',
  '  /sensencajo memory set <projectId> <text>',
  '  /sensencajo memory append <projectId> [topic=<topic>] <text>',
  '  /sensencajo rules set <projectId> [<text>]',
  '  /sensencajo thread <projectId> [dir=<dir>] [preset=<id>] [provider=<id> model=<id>] [effort=<id>] [escalates=<branch>] [start=cheap] <task>',
  '  /sensencajo thread resolve <sessionId>',
  '  /sensencajo thread archive <sessionId> [stop]',
  'A name, folder or value with spaces goes in double quotes: dir="/path/with spaces".',
].join('\n')

/**
 * The input's words, each { text, at }: whitespace splits them except inside "double quotes", which join a word and are
 * dropped from its text, so dir="/a b" reads dir=/a b; a lone " stays as written. at is where the word starts.
 */
function words(input) {
  return [...input.matchAll(/(?:[^\s"]+|"[^"]*"|")+/g)].map((match) => ({ text: match[0].replace(/"([^"]*)"/g, '$1'), at: match.index }))
}

/**
 * Parse the /sensencajo command's raw input into one action. A value with spaces is written in double quotes.
 * @param {string} rawInput
 * @returns {{ action: string, [key: string]: any } | { action: 'usage', error?: string, usage: string }}
 */
export function parseCommand(rawInput) {
  // Memory text is taken from the raw input as written, so its line breaks survive.
  const memory = /^\s*memory\s+(set|append)(?:\s+(\S+))?(?:\s+([^]*))?$/.exec(String(rawInput))
  if (memory !== null) {
    const [, verb, projectId, rest = ''] = memory
    // Only append files under a topic, named right after the project id (0011 row 6).
    const filed = verb === 'append' ? /^topic=(\S*)(?:\s+([^]*))?$/.exec(rest) : null
    const [topic, text] = filed === null ? [undefined, rest] : [filed[1], filed[2] ?? '']
    if (projectId === undefined || text.trim() === '') return { action: 'usage', error: `memory ${verb} needs a project id and text`, usage: USAGE }
    return { action: `memory-${verb}`, projectId, text: text.trim(), ...(topic === undefined ? {} : { topic }) }
  }
  // Rules text likewise; no text removes the rules (0011 row 7).
  const rules = /^\s*rules\s+set(?:\s+(\S+))?(?:\s+([^]*))?$/.exec(String(rawInput))
  if (rules !== null) {
    const [, projectId, text = ''] = rules
    if (projectId === undefined) return { action: 'usage', error: 'rules set needs a project id', usage: USAGE }
    return { action: 'rules-set', projectId, text: text.trim() }
  }
  const raw = String(rawInput)
  const split = words(raw)
  const tokens = split.map((word) => word.text)
  const usage = (error) => ({ action: 'usage', error, usage: USAGE })
  const [group, verb, ...rest] = tokens
  if (group === 'project' && verb === 'list' && rest.length === 0) return { action: 'project-list' }
  if (group === 'project' && verb === 'rm') {
    return rest.length === 1 ? { action: 'project-rm', id: rest[0] } : usage('project rm takes one project id')
  }
  if (group === 'project' && verb === 'rollover') {
    return rest.length === 1 ? { action: 'project-rollover', id: rest[0] } : usage('project rollover takes one project id')
  }
  if (group === 'project' && (verb === 'pause' || verb === 'resume')) {
    return rest.length === 1 ? { action: 'project-pause', id: rest[0], paused: verb === 'pause' } : usage(`project ${verb} takes one project id`)
  }
  if (group === 'project' && (verb === 'archive' || verb === 'unarchive')) {
    const [id, flag, ...extra] = rest
    if (id === undefined || extra.length > 0 || (flag !== undefined && (verb === 'unarchive' || flag !== 'stop'))) {
      return usage(verb === 'archive' ? 'project archive takes one project id and an optional stop' : 'project unarchive takes one project id')
    }
    return { action: 'project-archive', id, archived: verb === 'archive', stop: flag === 'stop' }
  }
  if (group === 'project' && verb === 'add') {
    const [name, ...args] = rest
    if (name === undefined) return usage('project add needs a name and at least one dir')
    const parsed = keyValues(args, ['memory', 'preset', 'provider', 'model', 'effort', 'repos'])
    if (parsed.error !== undefined) return usage(parsed.error)
    if (parsed.positional.length === 0) return usage('project add needs at least one dir')
    return { action: 'project-add', name, dirs: parsed.positional, options: parsed.options }
  }
  if (group === 'project' && verb === 'edit') {
    const [id, ...args] = rest
    if (id === undefined) return usage('project edit needs a project id')
    const parsed = keyValues(args, ['name', 'provider', 'model', 'effort', 'preset', 'memory', 'pullRequests'])
    if (parsed.error !== undefined) return usage(parsed.error)
    if (parsed.positional.length > 0) return usage(`project edit takes only key=value options, not ${parsed.positional[0]}`)
    if (Object.keys(parsed.options).length === 0) return usage('project edit needs at least one key=value option')
    const { pullRequests } = parsed.options
    if (pullRequests !== undefined && pullRequests !== 'on' && pullRequests !== 'off') return usage('pullRequests is on or off')
    const options = pullRequests === undefined ? parsed.options : { ...parsed.options, pullRequests: pullRequests === 'on' }
    return { action: 'project-edit', id, options }
  }
  if (group === 'project' && verb === 'coordinator') {
    const [id, ...args] = rest
    if (id === undefined) return usage('project coordinator needs a project id')
    const parsed = keyValues(args, ['preset', 'provider', 'model', 'effort'])
    if (parsed.error !== undefined) return usage(parsed.error)
    if (parsed.positional.length > 0) return usage(`project coordinator takes only key=value options, not ${parsed.positional[0]}`)
    return { action: 'project-coordinator', id, options: parsed.options }
  }
  // resolve and archive are verbs here, so a project with either id gets no threads through the command.
  if (group === 'thread' && verb === 'resolve') {
    return rest.length === 1 ? { action: 'thread-resolve', sessionId: rest[0] } : usage('thread resolve takes one session id')
  }
  if (group === 'thread' && verb === 'archive') {
    const [sessionId, flag, ...extra] = rest
    if (sessionId === undefined || extra.length > 0 || (flag !== undefined && flag !== 'stop')) return usage('thread archive takes one session id and an optional stop')
    return { action: 'thread-archive', sessionId, stop: flag === 'stop' }
  }
  if (group === 'thread' && verb !== undefined) {
    // Leading dir=, preset=, provider=, model=, effort=, escalates= and start= tokens, in any order; the rest is the task.
    const routing = {}
    let args = rest
    while (/^(dir|preset|provider|model|effort|escalates|start)=/.test(args[0] ?? '')) {
      const at = args[0].indexOf('=')
      routing[args[0].slice(0, at)] = args[0].slice(at + 1)
      args = args.slice(1)
    }
    if (Boolean(routing.provider) !== Boolean(routing.model)) return usage(`thread takes provider= and model= together; ${routing.provider ? 'model' : 'provider'}= is missing`)
    // The task as written, quotes and spacing kept: quoting only groups the options before it.
    const task = args.length === 0 ? '' : raw.slice(split[tokens.length - args.length].at).trim()
    if (task === '') return usage('thread needs a task')
    // An empty value is unset, dir= included: an empty dir would resolve to the host's working directory.
    return { action: 'thread', projectId: verb, dir: routing.dir || undefined, task, preset: routing.preset || undefined, provider: routing.provider || undefined, model: routing.model || undefined, effort: routing.effort || undefined, escalates: routing.escalates || undefined, start: routing.start || undefined }
  }
  return usage(tokens.length === 0 ? undefined : `unknown command: ${tokens.slice(0, 2).join(' ')}`)
}

/** Split tokens into key=value options, limited to `allowed`, and the remaining positional tokens. */
function keyValues(tokens, allowed) {
  const positional = []
  const options = {}
  for (const token of tokens) {
    const eq = token.indexOf('=')
    if (eq === -1) {
      positional.push(token)
      continue
    }
    const key = token.slice(0, eq)
    if (!allowed.includes(key)) return { error: `unknown option ${key}` }
    options[key] = token.slice(eq + 1)
  }
  return { positional, options }
}

/** `text` cut at `max` characters, with a marker naming the cut. */
function cut(text, max, what) {
  return text.length > max ? `${text.slice(0, max)}\n[${what} cut at ${max} characters]` : text
}

/** Memory or rules text cut at `max` characters with the marker injection and memory set share. */
export function cutMemory(text, max, what = 'memory') {
  return text.length > max ? `${text.slice(0, max)}\n\n[${what} cut at ${max} characters]` : text
}

/**
 * Memory as injected: the newest whole lines that fit in `max`, after a count of the older ones left out; a single line
 * longer than `max` is cut at its end (0011 row 2).
 */
export function newestMemory(text, max) {
  const lines = text.split('\n')
  let start = 0
  let length = text.length
  while (length > max && start < lines.length - 1) length -= lines[start++].length + 1
  while (start > 0 && start < lines.length - 1 && lines[start].trim() === '') start++
  const omitted = lines.slice(0, start).filter((line) => line.trim() !== '').length
  const rest = cutMemory(lines.slice(start).join('\n'), max)
  return omitted === 0 ? rest : `[${omitted} older lines omitted; read them with sensencajo_memory_read]\n${rest}`
}

/** A memory topic name: 1-40 lowercase letters, digits or hyphens, never `rules` (0011 row 4). */
export function checkTopic(topic) {
  if (typeof topic !== 'string' || !/^[a-z0-9-]{1,40}$/.test(topic) || topic === 'rules') {
    throw new Error('topic must be 1-40 lowercase letters, digits or hyphens, and not rules')
  }
  return topic
}

/** One memory line: `- YYYY-MM-DD: text`, UTC date, the text's line breaks joined by spaces. */
export function datedLine(text, date = new Date()) {
  return `- ${date.toISOString().slice(0, 10)}: ${text.trim().split(/\s*\n\s*/).join(' ')}`
}

const attr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/**
 * The wake envelope a coordinator receives when one of its project's threads ends a turn.
 * @param {{ sessionId: string, projectId: string, turn: number, reason: string, dir: string, branch: string, task: string }} report
 * @param {string | undefined} summary - the turn's last assistant text.
 * @param {number} max - longest task and summary, in characters.
 */
export function reportText(report, summary, max) {
  const all = report.contract?.criteria ?? []
  const named = criteriaNamed(all, summary)
  // What CI or the owner settles is not the thread's to show (0043 row 7).
  const criteria = all.filter((c) => c.by === undefined)
  const open = reportStatus(summary) === 'done' && report.stepCap === undefined ? all.filter((c) => c.by !== undefined) : []
  // Files changed outside the contract's scope are told, never refused (0022 row 19).
  const outside = report.outside ?? []
  const fields = { ...report, status: report.stepCap === undefined ? reportStatus(summary) : 'working', criteria: `${named.length}/${criteria.length}`, scope: `${outside.length} outside` }
  const check = report.check
  const head = ['session', 'project', 'turn', 'reason', 'status', ...(check === undefined ? [] : ['check']), ...(criteria.length === 0 ? [] : ['criteria']), ...(outside.length === 0 ? [] : ['scope']), 'dir', 'branch']
    .map((key) => `${key}="${attr(key === 'check' ? check.status : fields[key === 'session' ? 'sessionId' : key === 'project' ? 'projectId' : key])}"`)
    .join(' ')
  const body = summary?.trim() ? cutSummary(summary.trim(), max) : '(the turn produced no assistant text)'
  // What the Verified line gives no result for is told, not hidden in a count (0022 row 4, 0043 row 10).
  const missing = criteria.filter((c) => !named.includes(c.id)).map((c) => c.id)
  const unnamed = (missing.length === 0 ? '' : `\n\nNo result under Verified: ${missing.join(', ')}`)
    + (open.length === 0 ? '' : `\n\nNot settled yet: ${open.map((c) => `${c.id} (${SETTLERS[c.by]})`).join(', ')}`)
    + (outside.length === 0 ? '' : `\n\nChanged outside scope: ${outside.slice(0, 20).join(', ')}${outside.length > 20 ? `, … and ${outside.length - 20} more` : ''}`)
  // The done gate's verdict follows the summary (0016 row 6).
  const verdict = check?.status === 'failed' ? `\n\nCheck failed: ${check.command}\n${check.exit}\n${check.output}`
    : check?.status === 'not-run' ? `\n\nCheck not run: ${check.reason}` : ''
  // Right after the opening tag, so the coordinator reads why the turn ended first (0026 row 10).
  const stopped = report.stepCap === undefined ? '' : `Stopped: the step cap of ${report.stepCap} model calls in one turn\n`
  // An earlier review that stands for this report (0037 row 5).
  const review = report.reviewLine === undefined ? '' : `\n\n${report.reviewLine}`
  return `<thread-report ${head}>\n${stopped}Task: ${cut(report.task, max, 'task')}\n\n${body}${unnamed}${verdict}${review}${usageLine(report.usage, report.prices)}\n</thread-report>`
}

/**
 * The review brief for a thread with a contract (0022 row 6): where the change is, the contract as the thread got it,
 * and how to answer. Nothing of the thread's reports enters it.
 * @param {{ worktree: string, baseCommit: string, contract: { spec?: string, decisions?: readonly object[], scope?: readonly string[], criteria: readonly object[] } }} thread
 * @param {{ command: string, head: string }} [ran] sensencajo's passing check on the commit under review
 * @param {{ head: string, held?: readonly string[], broken?: readonly string[] }} [last] the earlier review, when its commit is an ancestor of HEAD
 * @param {string} [rules] the project's review rules, which only the owner writes (0049 row 4)
 */
export function reviewBrief(thread, ran, last, rules = '') {
  const { worktree, baseCommit, contract, task } = thread
  // A later review reads what changed since the last one first; only a review with criteria has verdicts to carry (0037 row 6).
  const verdict = (id) => (last.held?.includes(id) ? 'held' : last.broken?.includes(id) ? 'broken' : 'unproven')
  const delta = last === undefined || contract === undefined ? [] : [
    `The last review saw ${last.head.slice(0, 7)} and found: ${contract.criteria.filter((c) => c.by === undefined || last.broken?.includes(c.id)).map((c) => `${c.id} ${verdict(c.id)}`).join(', ')}.`,
    `Read first what changed since: git -C ${worktree} diff ${last.head}. A criterion that review held and the delta does not touch may be answered 'held: unchanged since ${last.head.slice(0, 7)}'. Check every broken or unproven criterion again.`,
  ]
  // One full run of the suite per reviewer at most (0036 row 6).
  const targeted = 'Run the tests nearest the change first, and the whole suite at most once.'
  const missed = rules === '' ? [] : ['Look for these in the changed code, one by one; earlier reviews in this project missed them:', rules, '']
  // A thread with no contract is reviewed against its task alone (0030 row 13).
  const against = contract === undefined
    ? ['Review one change against its task. You are read-only: change nothing.']
    : ['Review one change against its contract. You are read-only: change nothing.']
  return [
    ...against,
    `Worktree: ${worktree}`,
    `Base commit: ${baseCommit}`,
    `Read the change with: git -C ${worktree} diff ${baseCommit}, and git -C ${worktree} status for files not committed.`,
    ...delta,
    // sensencajo's own passing run of the check on this commit (0036 row 5); never the thread's claim (0022 row 6).
    ...(ran === undefined ? [] : [`sensencajo ran the project's check on this commit (${ran.head.slice(0, 7)}) after the thread's last turn, and it passed: ${ran.command}. Do not run it again; a criterion whose check is the project check is held by that run.`]),
    ...(contract === undefined
      ? [`Task:\n${task}`, targeted, '', ...missed]
      : [
          ...(contract.spec ? [`Spec: ${contract.spec}`] : []),
          contractText({ ...contract, spec: undefined }),
          '',
          ...missed,
          `Treat each criterion as failing until evidence shows otherwise; run its check when your tools allow it. ${targeted}`,
          "Answer one line per criterion: 'A1: held | broken | unproven — evidence'. A broken line cites a failing check, an input that fails, or the spec line and the code line that disagree; a broken line without one does not count.",
          ...(contract.criteria.some((c) => c.by !== undefined) ? ['Give no verdict on a criterion settled by CI or the owner, unless you can show it broken.'] : []),
          "A criterion that says 'for every' is not held by the listed cases alone: try inputs beyond them. When an input breaks a criterion, name the whole class it belongs to, not only that input.",
        ]),
    `${contract === undefined ? 'Answer one line for each departure from the task' : 'Then one line for each departure no criterion covers'}: 'contradicts | omits | adds | settles: what, path:line'. contradicts: the change goes against a decision. omits: it leaves out what the task or the spec requires. adds: it does what nothing asked for. settles: it decides an OPEN decision, or a choice no decision covers, without saying so.`,
    "Also one line for each change that weakens a test or check: a test deleted, skipped or loosened, or a test script, check configuration or baseline changed: 'weakens: what, path:line'.",
    // In a replay of twelve reviews this line raised the known defects found from 9% to 29% at the same cost (0051 row 3).
    "Also one line for each defect the change has or leaves in the code it edits, whether or not a criterion names it: 'defect: what goes wrong and when, path:line'.",
    'Finding nothing is a valid answer. Skip style.',
  ].join('\n')
}

// A line's first word with the Markdown a reviewer may put around it: indent, quote, bullet or number, emphasis, code.
const LEAD = String.raw`^[\s>]*(?:[-*+][ \t]+|\d+[.)][ \t]+)?[*_\x60]*`
// 'defect: none' reports nothing, but 'defect: None is passed ...' does: only the whole text counts as none (0051 p1#2).
const DEPARTURE_LINE = new RegExp(String.raw`${LEAD}(contradicts|omits|adds|settles|weakens|defect)[*_\x60]*[ \t]*:(?![\s*_\x60]*none(?: found)?[\s.;*_\x60]*$)`, 'i')
/** A line that gives one of these criteria its verdict: the id, then the verdict. */
const verdictLine = (criteria) => {
  // Built from the contract's own ids, which may hold any character but whitespace (0022 row 1).
  const alternatives = criteria.map((c) => c.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  return new RegExp(String.raw`${LEAD}(${alternatives})[*_\x60]*[ \t]*:[\s*_\x60]*(held|broken|unproven)\b`, 'i')
}

/**
 * A reviewer's reply read line by line (0022 row 7): each criterion's verdict from the first line that names it, the
 * criteria no line names, and how many lines report a departure. Undefined when no line names a criterion.
 * One CI or the owner settles counts only when it is shown broken (0043 row 5).
 * @param {string} reply
 * @param {readonly { id: string, by?: string }[]} criteria
 */
export function parseReview(reply, criteria) {
  const ids = new Set(criteria.map((c) => c.id))
  const VERDICT_LINE = verdictLine(criteria)
  // A held or unproven on what CI or the owner settles is no verdict: it neither stands nor hides a later broken one (0043 row 5).
  const own = new Set(criteria.filter((c) => c.by === undefined).map((c) => c.id))
  const verdicts = new Map()
  let departures = 0
  for (const line of String(reply).split('\n')) {
    const verdict = VERDICT_LINE.exec(line)
    if (verdict !== null && !own.has(verdict[1]) && verdict[2].toLowerCase() !== 'broken') continue
    if (verdict !== null && ids.has(verdict[1]) && !verdicts.has(verdict[1])) verdicts.set(verdict[1], verdict[2].toLowerCase())
    else if (DEPARTURE_LINE.test(line)) departures += 1
  }
  // With no criteria (a thread with no contract) the departures are the whole review (0030 row 13).
  if (verdicts.size === 0 && ids.size > 0) return undefined
  const named = (kind) => [...ids].filter((id) => verdicts.get(id) === kind)
  return { held: named('held'), broken: named('broken'), unproven: named('unproven'), missing: [...own].filter((id) => !verdicts.has(id)), departures }
}

/**
 * The Review part of a done report sensencajo had reviewed (0047 row 4): the counts, then the reply's lines that need an
 * answer, as the reviewer wrote them, then where the whole reply is.
 * @param {string} reply @param {ReturnType<typeof parseReview>} review @param {readonly { id: string }[]} criteria @param {string} path
 */
export function reviewLines(reply, review, criteria, path) {
  const counts = [
    review.held.length && `${review.held.length} held (${review.held.join(', ')})`,
    review.broken.length && `${review.broken.length} broken`,
    review.unproven.length && `${review.unproven.length} unproven`,
    review.departures && `${review.departures} departure${review.departures === 1 ? '' : 's'}`,
    review.missing.length && `not named: ${review.missing.join(', ')}`,
  ].filter(Boolean).join(', ')
  const verdict = verdictLine(criteria)
  const open = String(reply).split('\n').filter((line) => {
    const said = verdict.exec(line)?.[2].toLowerCase()
    return said === undefined ? DEPARTURE_LINE.test(line) : said !== 'held'
  }).map((line) => line.trim()).join('\n')
  return [`Review: ${counts}.`, ...(open === '' ? [] : [open.length > 4000 ? `${open.slice(0, 4000)} […]` : open]), `Full reply: ${path}`].join('\n')
}

// A line that reports a failure in common test runners' output (0022 row 11).
const FAILING_LINE = /\b(not ok|fail(ed|ure|s)?|error|assert\w*|expected|actual|received)\b|[✗✖×]/i

/**
 * A failed check's output in at most 2000 characters (0022 row 11): its failing lines, each with the line before and
 * the two after, then its last 15 lines; the failing lines give way first. Stdout, a '[stderr]' line and stderr are
 * read as one stream; with no failing line it is that stream's last 2000 characters.
 * @param {string} stdout
 * @param {string} stderr
 */
export function failurePacket(stdout, stderr) {
  const text = `${stdout}${stderr === '' ? '' : `\n[stderr]\n${stderr}`}`
  const lines = text.replace(/\n+$/, '').split('\n')
  const picked = new Set()
  lines.forEach((line, i) => {
    if (FAILING_LINE.test(line)) for (let j = i - 1; j <= i + 2; j++) if (j >= 0 && j < lines.length) picked.add(j)
  })
  if (picked.size === 0) return text.slice(-2000)
  const failing = [...picked].sort((a, b) => a - b).slice(0, 40).map((i) => lines[i].slice(0, 200))
  const last = `Last lines:\n${lines.slice(-15).join('\n').slice(-1988)}`
  while (failing.length > 0 && `Failing lines:\n${failing.join('\n')}\n${last}`.length > 2000) failing.pop()
  return failing.length === 0 ? last : `Failing lines:\n${failing.join('\n')}\n${last}`
}

// The report's Verified line, with the Markdown STATUS_LINE tolerates.
const VERIFIED_LINE = /^[ \t]*(?:[-*>][ \t]+)?[*_]{0,2}Verified[*_]{0,2}:/gim

// Not \b: Markdown's _not run_ has no word boundary at its underscores.
const NOT_RUN = /(?<!\p{L})(?:can)?not[ -]run(?!\p{L})/iu

/**
 * Ids of the thread's own criteria the summary's Verified section gives a result for (0043 rows 7, 9): the text from its
 * last Verified line to its end, where each id, a whole word (A1 is not A10), is answered by the text up to the next id.
 * @param {readonly { id: string, by?: string }[]} criteria
 * @param {string | undefined} text - the turn's last assistant text.
 */
export function criteriaNamed(criteria, text) {
  const line = [...String(text ?? '').matchAll(VERIFIED_LINE)].at(-1)
  if (line === undefined || criteria.length === 0) return []
  const section = text.slice(line.index + line[0].length)
  if (/^[^\p{L}\p{N}]*not[ -]run(?!\p{L})/iu.test(section)) return []
  // The longest id first, so an id that begins another never cuts it short.
  const any = criteria.map((c) => c.id).sort((a, b) => b.length - a.length).map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const found = [...section.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${any})(?![\\p{L}\\p{N}_])`, 'gu'))]
  const shown = new Set()
  let result = false
  for (let i = found.length - 1; i >= 0; i--) {
    const said = section.slice(found[i].index + found[i][0].length, found[i + 1]?.index)
    // Ids in a row (A1/A2/A3 pass) share the answer after the last of them.
    if (/[\p{L}\p{N}]/u.test(said.replace(/\b(?:and|to)\b/gi, ''))) {
      // Its first clause answers for it, or a later one that opens with 'not run'; other prose may say it of something else
      // (p1#5). A quoted command is one word: its own ';' ends no clause.
      const [answer, ...later] = said.replace(/`[^`\n]*`/g, 'command').replace(/^[^\p{L}\p{N}]+/u, '').split(/[;\n]|\.(?=\s|$)/)
      const notRun = NOT_RUN.test(answer) || later.some((clause) => /^[^\p{L}\p{N}]*(?:(?:was|did|could) )?(?:can)?not[ -]run(?!\p{L})/iu.test(clause))
      // sensencajo runs the project's check, not the thread (0036 row 3).
      result = !notRun || /project check/i.test(answer)
    }
    if (result) shown.add(found[i][0])
  }
  return criteria.filter((c) => c.by === undefined && shown.has(c.id)).map((c) => c.id)
}

const GRADES = ['LOCKED', 'ASSUMED', 'OPEN']

// Who settles a criterion the reviewer does not, by criteria[].by (0043 row 1).
const SETTLERS = Object.freeze({ ci: 'CI', owner: 'the owner' })

/**
 * A spawn's contract fields, checked (0022 row 1): only the fields given, so an escalation can replace some of a
 * failed thread's; undefined when none is given. An empty spec is unset.
 * @param {{ spec?: unknown, decisions?: unknown, scope?: unknown, criteria?: unknown }} args
 * @returns {{ spec?: string, decisions?: { id: string, grade: string, text: string }[], scope?: string[], criteria?: { id: string, text: string, check: string, by?: 'ci' | 'owner' }[] } | undefined}
 */
export function checkContract({ spec, decisions, scope, criteria }) {
  const contract = {}
  if (spec !== undefined && spec !== '') {
    if (typeof spec !== 'string' || spec.trim() === '') throw new Error('spec must be a path')
    contract.spec = spec.trim()
  }
  if (decisions !== undefined) {
    if (!Array.isArray(decisions)) throw new Error('decisions must be a list')
    contract.decisions = items(decisions, 'decision', (d, id) => {
      if (!GRADES.includes(d.grade)) throw new Error(`decision ${id} needs a grade of LOCKED, ASSUMED or OPEN`)
      if (!filled(d.text)) throw new Error(`decision ${id} needs its text`)
      return { id, grade: d.grade, text: d.text.trim() }
    })
  }
  if (scope !== undefined) {
    if (!Array.isArray(scope) || !scope.every(filled)) throw new Error('scope must be a list of globs')
    contract.scope = scope.map((glob) => glob.trim())
  }
  if (criteria !== undefined) {
    if (!Array.isArray(criteria) || criteria.length < 1 || criteria.length > 30) throw new Error('criteria must list 1 to 30 items')
    contract.criteria = items(criteria, 'criteria', (c, id) => {
      if (!filled(c.text) || !filled(c.check)) throw new Error(`criteria ${id} needs text and a check`)
      if (![undefined, '', 'reviewer', 'ci', 'owner'].includes(c.by)) throw new Error(`criteria ${id}: by must be reviewer, ci or owner`)
      return { id, text: c.text.trim(), check: c.check.trim(), ...(c.by === 'ci' || c.by === 'owner' ? { by: c.by } : {}) }
    })
    if (contract.criteria.every((c) => c.by !== undefined)) throw new Error('criteria must leave at least one to the reviewer')
  }
  return Object.keys(contract).length === 0 ? undefined : contract
}

const filled = (value) => typeof value === 'string' && value.trim() !== ''

/** A list's entries, each with a non-empty id without whitespace, unique in the list, then shaped by `entry`. */
function items(list, kind, entry) {
  const seen = new Set()
  return list.map((item) => {
    const id = typeof item?.id === 'string' ? item.id : ''
    if (id === '' || /\s/.test(id)) throw new Error(`${kind} id must be non-empty, without spaces`)
    if (seen.has(id)) throw new Error(`${kind} id ${id} is used twice`)
    seen.add(id)
    return entry(item, id)
  })
}

/**
 * The contract as the thread's first message gives it after the task, criteria last (0022 row 2); '' without one.
 * @param {{ spec?: string, decisions?: readonly { id: string, grade: string, text: string }[], scope?: readonly string[], criteria?: readonly { id: string, text: string, check: string, by?: string }[] } | undefined} contract
 */
export function contractText(contract) {
  if (contract === undefined) return ''
  return [
    contract.decisions?.length ? ['Decisions:', ...contract.decisions.map((d) => `${d.id} ${d.grade}: ${d.text}`)].join('\n') : '',
    contract.scope?.length ? `Change only: ${contract.scope.join(', ')}` : '',
    contract.spec ? `Spec: ${contract.spec}` : '',
    contract.criteria?.length ? ['Acceptance criteria (name each under Verified):', ...contract.criteria.map((c) => `${c.id}: ${c.text}; check: ${c.check}${c.by === undefined ? '' : `; settled by ${SETTLERS[c.by]}`}`)].join('\n') : '',
  ].filter(Boolean).join('\n')
}

/** The report's usage line for a ledger delta, or '' when it counts nothing (0006 row 10). */
function usageLine(delta, prices) {
  let uncached = 0, hit = 0, out = 0
  for (const periods of Object.values(delta ?? {})) {
    for (const b of Object.values(periods)) {
      uncached += b.miss + b.write
      hit += b.hit
      out += b.out
    }
  }
  if (uncached + hit + out === 0) return ''
  const { cost } = usageCost(prices, delta)
  return `\nUsage since the last report: ${uncached} uncached, ${hit} cached, ${out} out${cost === undefined ? '' : `, $${cost.toFixed(4)}`}`
}

/** A summary cut to `max`, keeping its report block whole: the prose before the last Status line is what gives way. */
function cutSummary(text, max) {
  const at = text.length > max ? [...text.matchAll(STATUS_LINE)].at(-1)?.index : undefined
  if (at === undefined) return cut(text, max, 'summary')
  const block = text.slice(at)
  const room = max - block.length
  // A block that alone fills the bound is cut like any summary, so a report never grows past it.
  if (room <= 0) return cut(block, max, 'summary')
  const prose = text.slice(0, at).trimEnd()
  return prose === '' ? block : `${cut(prose, room, 'summary')}\n${block}`
}

// Tolerates the Markdown a model may wrap the line in: indent, bullet or quote, emphasis, code.
const STATUS_LINE = /^[ \t]*(?:[-*>][ \t]+)?[*_]{0,2}Status:[*_]{0,2}[ \t]*[*_`]{0,2}(done|blocked|question|working)\b/gim

/**
 * A report as the owner reads it: no tag lines, not the header's Task line, no Status line, no lines sensencajo
 * appended, one blank line at most between paragraphs (0028 row 12); client.js keeps the same for the opened row.
 */
export function reportBody(text) {
  const lines = String(text ?? '').split('\n')
    .filter((line) => !/^<\/?thread-report\b/.test(line) && !new RegExp(STATUS_LINE.source, 'i').test(line) && !/^(No result under Verified|Not named under Verified|Usage since the last report): /.test(line))
  const task = lines.findIndex((line) => line.startsWith('Task: '))
  return lines.filter((_, i) => i !== task).join('\n').replace(/\n\s*\n(\s*\n)+/g, '\n\n').trim()
}

/** A thread's or a pull request's title: the text's first non-empty line, whitespace collapsed, 72 characters at most (0005 row 6, 0045 row 1). */
export function prTitle(text) {
  const line = String(text ?? '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).find((l) => l !== '') ?? ''
  return line.length > 72 ? `${line.slice(0, 71)}…` : line
}

/**
 * A pull request's body: the last report as the opened row shows it, the criteria ticked where named, and where it came
 * from (0005 rows 6, 17).
 * @param {{ branch: string, lastReport?: string, lastNamed?: string[], contract?: { criteria: { id: string, text: string, by?: string }[] } }} thread
 */
export function prBody(projectName, thread) {
  const parts = [reportBody(thread.lastReport)]
  if (thread.contract !== undefined) {
    parts.push(['Criteria', ...thread.contract.criteria.map((c) => `- [${thread.lastNamed?.includes(c.id) ? 'x' : ' '}] ${c.text}${c.by === undefined ? '' : ` (settled by ${SETTLERS[c.by]})`}`)].join('\n'))
  }
  parts.push(`Opened by sensencajo for thread ${thread.branch} of project ${projectName}.`)
  return parts.filter((part) => part !== '').join('\n\n')
}

/** What every reply sensencajo posts to a review thread starts with, before the thread's branch (0005 row 11). */
export const REPLY_PREFIX = 'sensencajo (thread '

/** A review thread a round answers: unresolved, and its last comment, pending ones left out, not sensencajo's reply (0005 row 9). */
export function unanswered(thread) {
  const last = thread.comments.filter((c) => !c.pending).at(-1)
  return !thread.resolved && last !== undefined && !last.body.startsWith(REPLY_PREFIX)
}

/**
 * A round's message to the thread (0005 row 10): failed checks, the conflict's base branch, and each unanswered review
 * thread under its short id, comments cut to 1,500 characters.
 * @param {{ url: string, round: number, limit: number, checks?: { name: string, workflow: string | null, state: string, url: string | null }[],
 *   base?: string, threads?: { rid: string, path: string, line?: number, comments: { author: string, body: string }[] }[] }} round
 */
export function roundText({ url, round, limit, checks = [], base, threads = [] }) {
  const lines = [`<pr-feedback pr="${url}" round="${round}" of="${limit}">`]
  if (checks.length > 0) lines.push('Failed checks:', ...checks.map((c) => `- ${c.name}${c.workflow ? ` (${c.workflow})` : ''}: ${c.state}${c.url ? `, ${c.url}` : ''}`))
  if (base !== undefined) lines.push(`Merge conflict with ${base}: merge origin/${base} into your branch and resolve it.`)
  if (threads.length > 0) lines.push('Review threads:')
  for (const t of threads) {
    lines.push(`[${t.rid}] ${t.path}${t.line ? `:${t.line}` : ''}`)
    for (const c of t.comments) lines.push(`  ${c.author}: ${c.body.length > 1500 ? `${c.body.slice(0, 1499)}…` : c.body}`)
  }
  lines.push(`Fix what is right and commit on your branch; do not push.${threads.length > 0
    ? ' In your report, under "Replies:", give one line per review thread: [R<n>] what you changed, or why not.' : ''}`, '</pr-feedback>')
  return lines.join('\n')
}

/** A round's report's 'Replies:' lines, '[R<n>] text', by id; the first line for an id wins (0005 row 11). */
export function prReplies(text) {
  const lines = String(text ?? '').split('\n')
  const at = lines.findIndex((line) => /^\s*(?:[-*]\s+)?[*_]{0,2}Replies:/i.test(line))
  const replies = new Map()
  for (const line of at < 0 ? [] : lines.slice(at + 1)) {
    const m = /^\s*(?:[-*]\s+)?\[(R\d+)\]\s*(\S.*)$/.exec(line)
    if (m !== null && !replies.has(m[1])) replies.set(m[1], m[2].trim())
  }
  return replies
}

/**
 * The status a thread's report block gives: the last `Status:` line's value, or 'unknown' (0015 row 5).
 * @param {string | undefined} text - the turn's last assistant text.
 */
export function reportStatus(text) {
  const matches = [...String(text ?? '').matchAll(STATUS_LINE)]
  return matches.length === 0 ? 'unknown' : matches.at(-1)[1].toLowerCase()
}

/**
 * Check a model override against the catalog's provider groups.
 * @param {{ groups: readonly { id: string, models: readonly { id: string, reasoning?: { efforts: readonly { id: string }[] } }[] }[] }} catalog
 * @param {{ provider: string, model: string, reasoningEffort?: string }} selection
 * @returns {string | undefined} the reason it is rejected, or undefined when the catalog lists it.
 */
export function catalogRejects(catalog, selection) {
  const group = catalog.groups.find((g) => g.id === selection.provider)
  const failure = catalog.failures?.find((f) => f.id === selection.provider)
  if (group === undefined && failure !== undefined) {
    return `provider "${selection.provider}" could not list its models: ${failure.message}`
  }
  if (group === undefined) {
    return `unknown provider "${selection.provider}"; available: ${catalog.groups.map((g) => g.id).join(', ') || 'none'}`
  }
  const model = group.models.find((m) => m.id === selection.model)
  if (model === undefined) {
    return `unknown model "${selection.model}" for provider "${selection.provider}"; available: ${group.models.map((m) => m.id).join(', ') || 'none'}`
  }
  const efforts = model.reasoning?.efforts?.map((e) => e.id) ?? []
  if (selection.reasoningEffort && !efforts.includes(selection.reasoningEffort)) {
    return `unknown reasoning effort "${selection.reasoningEffort}" for ${selection.provider}/${selection.model}; available: ${efforts.join(', ') || 'none'}`
  }
  return undefined
}
