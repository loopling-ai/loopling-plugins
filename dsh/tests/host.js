// @ts-check
/**
 * The parts of dsh the plugin talks to, small enough to test against: a workspace on the disk, credentials, the two ways
 * to ask a person, and background jobs. What dsh itself does with them is proven in a real dsh, not here.
 */
import { mkdtemp, mkdir, open, readdir, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { Clips } from '../lib/clips.js'
import { KEY, StandIn } from './standin.js'

const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(100, 1)])
const coded = (/** @type {string} */ code, /** @type {string} */ message) => Object.assign(new Error(message), { code })

// No test reaches the network, also when work of a test goes on after it: a request that is not for a stand-in on this
// computer fails as an unreachable address would.
const network = globalThis.fetch
globalThis.fetch = (url, options) => (/^http:\/\/127\.0\.0\.1:\d+\//.test(String(url))
  ? network(url, options)
  : Promise.reject(new TypeError(`fetch failed: the tests reach no network (${String(url).slice(0, 40)})`)))

/** Follows links as far as a path exists. @returns {Promise<string>} */
async function real(/** @type {string} */ file) {
  try {
    return await realpath(file)
  } catch {
    return path.join(await real(path.dirname(file)), path.basename(file))
  }
}

export class Host {
  /** A dsh with one conversation in an empty workspace, and loopling's stand-in behind its fetch. */
  static async start() {
    const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'loopling-dsh-')))
    const host = new Host(folder, await new StandIn().listen())
    await mkdir(host.workspace)
    return host
  }

  constructor(/** @type {string} */ folder, /** @type {StandIn} */ api) {
    this.folder = folder
    this.workspace = path.join(folder, 'workspace')
    this.records = path.join(folder, 'records')
    this.api = api
    /** @type {string | undefined} */
    this.key = KEY
    this.usual = 'happywan'
    this.saveTo = 'clips'
    this.mode = 'workspace-write'
    this.diskFull = false
    /** False in a dsh before 0.3. */
    this.writesBytes = true
    /** What the person answers, one after the other; the last one stays. A function is called first. @type {any[]} */
    this.answers = ['allowed-once']
    /** @type {any[]} */
    this.questions = []
    /** @type {any[]} */
    this.jobs = []
    /** @type {Record<string, any>} */
    this.services = {
      approval: { config: { policy: 'ask' }, overrideOf: () => undefined, request: (/** @type {any} */ asked) => this.#asked({ way: 'approval', ...asked }) },
      userQuestions: { ask: async (/** @type {any} */ asked) => {
        const answer = await this.#asked({ way: 'question', ...asked })
        return { answers: [{ id: 'price', ...(typeof answer === 'string' ? { selected: [answer === 'allowed-once' ? 'Allow' : 'Reject'] } : answer) }] }
      } },
      jobs: { start: (/** @type {any} */ spec) => this.#start(spec) },
      // Only dsh's web page has it.
      connection: {},
      sandboxPolicy: { resolve: () => ({ mode: this.mode }) },
    }
    this.clips = this.dsh()
    // The plugin runs as it ships, with its real address; only the wire leads to the stand-in.
    const wire = globalThis.fetch
    globalThis.fetch = (url, options) => wire(String(url).replace(/^https:\/\/(loopling\.ai|files\.example)(?=\/)/, api.origin), options)
    this.close = async () => {
      this.clips.close()
      await Promise.all(this.jobs.map((job) => job.done))
      globalThis.fetch = wire
      await api.close()
      await rm(folder, { recursive: true, force: true })
    }
  }

  /** The plugin as a freshly started dsh holds it: nothing in memory, the records of before on the disk. */
  dsh() {
    return new Clips(this.ctx(), {
      folder: this.records,
      key: async () => this.key,
      usual: () => this.usual,
      saveTo: () => this.saveTo,
      pace: { poll: 10, again: [10, 20], fetch: [10, 20], grace: 50 },
    })
  }

  async #asked(/** @type {any} */ asked) {
    this.questions.push(asked)
    let answer = this.answers.length > 1 ? this.answers.shift() : this.answers[0]
    if (typeof answer === 'function') answer = await answer(asked)
    if (answer instanceof Error) throw answer
    return answer
  }

  #start(/** @type {any} */ spec) {
    const job = { spec, progress: /** @type {string[]} */ ([]), end: /** @type {any} */ (undefined) }
    const { done, cancel } = spec.run({ id: `loopling-${this.jobs.length}`, updateProgress: (/** @type {string} */ line) => job.progress.push(line) })
    this.jobs.push(Object.assign(job, { cancel, done: done.then((/** @type {any} */ end) => (job.end = end)) }))
    return `loopling-${this.jobs.length - 1}`
  }

  ctx() {
    return {
      get: (/** @type {string} */ name) => this.services[name],
      workingDirectory: { ensure: async () => this.workspace },
      fs: {
        resolve: async (/** @type {string} */ file, /** @type {any} */ options) => ({ path: await real(path.resolve(options?.cwd ?? '/', file)) }),
        contains: (/** @type {any} */ parent, /** @type {any} */ child) => child.path === parent.path || child.path.startsWith(parent.path + path.sep),
        processPath: (/** @type {any} */ target) => target.path,
        stat: async (/** @type {any} */ target) => {
          const info = await stat(target.path).catch(() => undefined)
          return info && { type: info.isFile() ? 'file' : 'directory', size: info.size }
        },
        readBytes: async (/** @type {any} */ target) => new Uint8Array(await readFile(target.path)),
        writeBytes: this.writesBytes && (async (/** @type {any} */ target, /** @type {Uint8Array} */ bytes, /** @type {any} */ condition, /** @type {any} */ _signal, /** @type {any} */ policy) => {
          if (condition.kind !== 'createIfAbsent') throw new Error('this plugin only makes new files')
          if (policy?.mode === 'read-only') throw coded('FS_SANDBOX_DENIED', 'the sandbox does not allow writing')
          if (this.diskFull) throw coded('ENOSPC', 'no space left on device')
          await mkdir(path.dirname(target.path), { recursive: true })
          const file = await open(target.path, 'wx').catch((cause) => { throw cause.code === 'EEXIST' ? coded('FS_NOT_OBSERVED', 'the file exists') : cause })
          await file.writeFile(bytes)
          await file.close()
        }),
      },
    }
  }

  /** One tool call. Its signal is the turn's: aborting it is the person pressing stop. */
  exec(signal = new AbortController().signal, session = 'session-1') {
    return { name: 'loopling_make_clip', callId: 'call-1', rootCallId: 'call-1', agent: { id: session, session: { id: session } }, signal }
  }

  make(/** @type {any} */ args = {}, exec = this.exec()) {
    return this.clips.make({ prompt: 'A red fox runs through fresh snow', ...args }, exec)
  }

  get(/** @type {string} */ id = '', exec = this.exec()) {
    return this.clips.get({ id }, exec)
  }

  /** The end of the last job, once it is there. */
  async ended(index = this.jobs.length - 1) {
    return this.jobs[index].done
  }

  picture(/** @type {string} */ name, bytes = PNG) {
    return writeFile(path.join(this.workspace, name), bytes)
  }

  link(/** @type {string} */ name, /** @type {string} */ to) {
    return symlink(to, path.join(this.workspace, name))
  }

  /** Every file under a folder, by its path from there. */
  async files(folder = this.workspace) {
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
 * A test with a dsh of its own.
 * @param {string} name
 * @param {(host: Host) => Promise<void>} run
 */
export const inDsh = (name, run) => test(name, async (t) => {
  const host = await Host.start()
  t.after(() => host.close())
  await run(host)
})
