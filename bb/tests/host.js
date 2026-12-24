// @ts-check
/**
 * The parts of bb the plugin talks to, small enough to test against: settings, tools, the form, the file service with
 * its rules, and the calls from the page. What bb itself does with them is proven in a real bb, not here.
 */
import { mkdir, mkdtemp, open, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { PACE } from '../lib/clips.js'
import loopling from '../server.js'
import { KEY, StandIn } from './standin.js'

const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(100, 1)])
const coded = (/** @type {string} */ code, /** @type {string} */ message) => Object.assign(new Error(message), { code })
Object.assign(PACE, { poll: 10, again: [10, 20], fetch: [10, 20], grace: 50 })

// No test reaches the network, also when work of a test goes on after it: a request that is not for a stand-in on this
// computer fails as an unreachable address would.
const network = globalThis.fetch
globalThis.fetch = (url, options) => (/^http:\/\/127\.0\.0\.1:\d+\//.test(String(url))
  ? network(url, options)
  : Promise.reject(new TypeError(`fetch failed: the tests reach no network (${String(url).slice(0, 40)})`)))

/** The button on bb's page. The same value from bb's command line is another object, and no yes. */
export const YES = { outcome: 'submitted', value: { yes: true } }
export const NO = { outcome: 'cancelled', reason: 'user' }

/** Follows links as far as a path exists. @returns {Promise<string>} */
async function real(/** @type {string} */ file) {
  try {
    return await realpath(file)
  } catch {
    return path.join(await real(path.dirname(file)), path.basename(file))
  }
}

export class Host {
  /** A bb with a conversation in an empty folder, and loopling's stand-in behind its fetch. */
  static async start() {
    const home = await realpath(await mkdtemp(path.join(tmpdir(), 'loopling-bb-')))
    const host = new Host(home, await new StandIn().listen())
    await mkdir(host.folder)
    return host
  }

  constructor(/** @type {string} */ home, /** @type {StandIn} */ api) {
    this.folder = path.join(home, 'project')
    this.records = path.join(home, 'files')
    this.api = api
    /** What the person saved in the settings. @type {Record<string, string>} */
    this.settings = { apiKey: KEY }
    /** What the person answers, one after the other; the last one stays. A function is called first. @type {any[]} */
    this.answers = [YES]
    /** @type {any[]} */
    this.questions = []
    /** @type {any[]} */
    this.news = []
    /** @type {any[]} */
    this.plugins = []
    this.start()
    // The plugin runs as it ships, with its real address; only the wire leads to the stand-in.
    const wire = globalThis.fetch
    globalThis.fetch = (url, options) => wire(String(url).replace(/^https:\/\/(loopling\.ai|files\.example)(?=\/)/, api.origin), options)
    this.close = async () => {
      this.stop()
      globalThis.fetch = wire
      await api.close()
      await rm(home, { recursive: true, force: true })
    }
  }

  /** Loads the plugin, as bb does when it starts: nothing in memory, the records of before on the disk. */
  start() {
    /** @type {{ tools: Map<string, any>, rpc: any, declared: any, closing: (() => void)[], calls: Set<AbortController> }} */
    const plugin = { tools: new Map(), rpc: undefined, declared: undefined, closing: [], calls: new Set() }
    loopling(/** @type {any} */ ({
      settings: { define: (/** @type {any} */ fields) => {
        plugin.declared = fields
        return { get: async () => ({ ...Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.default])), ...this.settings }) }
      } },
      storage: { experimental_directory: () => this.records },
      onDispose: (/** @type {() => void} */ hook) => plugin.closing.push(hook),
      agents: { registerTool: (/** @type {any} */ tool) => plugin.tools.set(tool.name, tool) },
      rpc: { register: (/** @type {any} */ contract, /** @type {any} */ handlers) => { plugin.rpc = { contract, handlers } } },
      realtime: { publish: (/** @type {string} */ channel, /** @type {any} */ payload) => this.news.push({ channel, ...payload }) },
      ui: { requestInput: (/** @type {any} */ request, /** @type {any} */ options) => this.#asked(request, options.signal) },
      sdk: {
        threads: { get: async (/** @type {any} */ { threadId }) => ({ id: threadId, environmentId: threadId === 'no-folder' ? null : 'env-1' }) },
        environments: { get: async () => ({ hostId: 'host-1', path: this.folder, managed: this.managed }) },
        files: { read: (/** @type {any} */ asked) => this.#read(asked), write: (/** @type {any} */ asked) => this.#write(asked) },
      },
    }))
    this.plugins.push(plugin)
  }

  get plugin() {
    return this.plugins.at(-1)
  }

  /** Stops the plugin as bb does: first the calls that are running, then the plugin itself. */
  stop() {
    for (const call of this.plugin.calls) call.abort('plugin-disposed')
    for (const hook of this.plugin.closing) hook()
  }

  async #asked(/** @type {any} */ request, /** @type {AbortSignal} */ signal) {
    this.questions.push(request)
    let answer = this.answers.length > 1 ? this.answers.shift() : this.answers[0]
    if (typeof answer === 'function') answer = await answer(request)
    if (answer === YES) this.plugin.rpc.handlers.pressedYes({ id: request.payload.id })
    if (answer?.outcome === 'submitted') request.row = request.describeSubmission(answer.value)
    return signal.aborted ? { outcome: 'cancelled', reason: signal.reason } : answer
  }

  /** Where a path leads, by the file service's own rules. */
  async #inside(/** @type {any} */ { hostId, rootPath, path: file }) {
    if (hostId !== 'host-1' || !path.isAbsolute(file)) throw coded('invalid_path', 'Path must be absolute')
    const target = await real(file)
    if (path.relative(rootPath, target).startsWith('..')) throw coded('invalid_path', `Path is outside the root: ${file}`)
    return target
  }

  async #read(/** @type {any} */ asked) {
    const target = await this.#inside(asked)
    const bytes = await readFile(target).catch(() => { throw coded('ENOENT', `Path does not exist: ${asked.path}`) })
    return { content: bytes.toString('base64'), contentEncoding: 'base64', sizeBytes: bytes.length }
  }

  async #write(/** @type {any} */ asked) {
    if (this.diskFull) throw coded('ENOSPC', 'no space left on device')
    if (asked.expectedSha256 !== null || asked.contentEncoding !== 'base64') throw new Error('this plugin only makes new files')
    const target = await this.#inside(asked)
    if (asked.createParents) await mkdir(path.dirname(target), { recursive: true })
    const file = await open(target, 'wx').catch((cause) => { if (cause.code !== 'EEXIST') throw cause })
    if (!file) return { outcome: 'conflict' }
    await file.writeFile(Buffer.from(asked.content, 'base64'))
    await file.close()
    return { outcome: 'written' }
  }

  diskFull = false
  /** Whether bb made the folder for the conversation. */
  managed = false

  /** A tool call as an agent makes it. `stop` ends it as bb would, with bb's reason. */
  call(/** @type {string} */ name, /** @type {any} */ args, threadId = 'thread-1') {
    const { plugin } = this
    const stopper = new AbortController()
    plugin.calls.add(stopper)
    const done = (async () => {
      try {
        const answer = await plugin.tools.get(name).execute(args, { threadId, projectId: 'project-1', callId: 'call-1', signal: stopper.signal })
        return typeof answer === 'string' ? { text: answer, failed: false } : { text: answer.content.map((/** @type {any} */ part) => part.text).join('\n'), failed: answer.isError === true }
      } finally {
        plugin.calls.delete(stopper)
      }
    })()
    done.catch(() => {})
    return Object.assign(done, { stop: (/** @type {string} */ reason) => stopper.abort(reason) })
  }

  make(/** @type {any} */ args = {}, thread = 'thread-1') {
    return this.call('loopling_make_clip', { prompt: 'A red fox runs through fresh snow', ...args }, thread)
  }

  get(/** @type {string | undefined} */ id = undefined, thread = 'thread-1') {
    return this.call('loopling_get_clip', id ? { id } : {}, thread)
  }

  /** What the page shows above a conversation's composer. */
  making(threadId = 'thread-1') {
    return this.plugin.rpc.handlers.making({ threadId })
  }

  picture(/** @type {string} */ name, bytes = PNG) {
    return writeFile(path.join(this.folder, name), bytes)
  }

  /** Every file under a folder, by its path from there. */
  async files(folder = this.folder) {
    const all = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => [])
    return all.filter((entry) => entry.isFile()).map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name))).sort()
  }

  /** What is on the disk about clips. */
  async kept() {
    // A record is written beside its place first, and moved there.
    const names = (await this.files(this.records)).filter((name) => name.endsWith('.json'))
    return Promise.all(names.map(async (name) => JSON.parse(await readFile(path.join(this.records, name), 'utf8'))))
  }

  /** Waits until something holds. */
  async until(/** @type {() => any} */ holds) {
    for (let tries = 0; tries < 500; tries++) {
      if (await holds()) return
      await sleep(10)
    }
    throw new Error('it never came true')
  }
}

/**
 * A test with a bb of its own.
 * @param {string} name
 * @param {(host: Host) => Promise<void>} run
 */
export const inBb = (name, run) => test(name, async (t) => {
  const host = await Host.start()
  t.after(() => host.close())
  await run(host)
})
