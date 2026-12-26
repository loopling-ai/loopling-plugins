// @ts-check
/**
 * A stand-in for loopling's API, in the shapes its public docs give. Tests run against it, so that no test needs a key
 * or costs anything. `node tests/standin.js 8792 [clip.mp4] [models.json]` serves it for a real dsh: POST /_standin/
 * sets up a case, GET /_standin/ tells what arrived.
 */
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export const KEY = 'lpl_test_works_0123456789'
export const EMPTY_KEY = 'lpl_test_empty_0123456789'
export const OTHER_KEY = 'lpl_test_other_0123456789'

const asProgram = process.argv[1] === fileURLToPath(import.meta.url)
const [, , port, clipFile, modelsFile] = asProgram ? process.argv : []
const MODELS = JSON.parse(readFileSync(modelsFile ?? new URL('./models.json', import.meta.url), 'utf8'))
/** The first bytes of an MP4 file and some more: enough for tests that never play it. */
const CLIP = Buffer.concat([Buffer.from('\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom', 'latin1'), Buffer.alloc(4000, 7)])

const later = (/** @type {number} */ ms) => new Date(Date.now() + ms).toISOString()

/** @returns {Record<string, { id: string, usd: number, tier: string | null }>} */
const accounts = () => ({
  [KEY]: { id: 'key_works', usd: 25, tier: null },
  [EMPTY_KEY]: { id: 'key_empty', usd: 0, tier: null },
  [OTHER_KEY]: { id: 'key_other', usd: 25, tier: null },
})

/** What a test can change about the next requests. A clip keeps what held when it was asked for. */
const usual = () => ({
  /** Milliseconds a clip can still be taken back, and then until it is finished. */
  queue: 0,
  render: 30,
  /** The seconds one like it is said to take, and the milliseconds until its deadline. */
  estimate: 0,
  deadline: 3_600_000,
  /** Take this many requests, but lose the answer on its way back. */
  lose: 0,
  /** Milliseconds between taking a request and answering it. */
  answer: 0,
  /** Answer the next requests for a clip like this, without taking them. */
  refuse: /** @type {(number | string)[]} */ ([]),
  /** The seconds to wait that a 429 and a 503 name. */
  wait: 7,
  /** Answer the next looks at a clip like this. */
  reads: /** @type {(number | string)[]} */ ([]),
  /** Answer the next downloads like this: a status, "drop", "short" or "junk". */
  downloads: /** @type {(number | string)[]} */ ([]),
  /** End every clip with this error. */
  fail: /** @type {any} */ (null),
  /** Answer about a finished clip with nothing but its file, and null for the rest. */
  empty: false,
  /** Name a charge of 0 while a clip is still being made. */
  early: false,
  /** Keep requests for a clip waiting until this is settled. */
  hold: /** @type {Promise<void> | undefined} */ (undefined),
})

export class StandIn {
  /** @type {any[]} */
  log = []
  /** @type {Map<string, any>} */
  clips = new Map()
  /** @type {Map<string, { clip: any, body: string }>} */
  used = new Map()
  /** @type {Map<string, Buffer>} */
  uploads = new Map()
  accounts = accounts()
  models = structuredClone(MODELS)
  case = usual()
  origin = ''
  /** Where finished files are said to be. Real ones are on another host than the API. */
  files = 'https://files.example'
  /** Called when a request for a clip arrives. @type {undefined | (() => void)} */
  onSubmit

  constructor(/** @type {{ clip?: Buffer }} */ { clip = CLIP } = {}) {
    this.clip = clip
  }

  reset() {
    Object.assign(this, { log: [], accounts: accounts(), models: structuredClone(MODELS), case: usual() })
    for (const held of [this.clips, this.used, this.uploads]) held.clear()
  }

  /** Finishes every clip that is being made. */
  finish() {
    for (const clip of this.clips.values()) Object.assign(clip, { queue: 0, render: 0 })
  }

  /** What arrived, in the numbers a test asks for. */
  get seen() {
    const of = (/** @type {string} */ what) => this.log.filter((entry) => entry.what === what)
    const clips = [...this.clips.values()]
    return {
      submits: of('submit').length,
      replays: of('replay').length,
      keys: [...new Set(of('submit').map((entry) => entry.once))],
      bodies: of('submit').map((entry) => entry.body),
      clips: clips.length,
      charged: clips.filter((clip) => this.#view(clip).status === 'succeeded').length,
      uploads: of('upload').length,
      reads: of('read').length,
      // Of its own clips: a cancel from the test before may still be on its way.
      cancels: of('cancel').filter((entry) => this.clips.has(entry.id)).length,
      downloads: of('download').length,
      accounts: of('me').length,
      keyAtFiles: this.log.some((entry) => entry.what === 'download' && entry.key),
    }
  }

  async listen(port = 0) {
    this.server = createServer((request, response) => {
      /** @type {Buffer[]} */
      const parts = []
      request.on('data', (part) => parts.push(part))
      request.on('end', () => this.#answer(request, response, Buffer.concat(parts)).catch((cause) => {
        console.error(cause)
        response.destroy()
      }))
    })
    await new Promise((resolve) => this.server?.listen(port, '127.0.0.1', () => resolve(undefined)))
    this.origin = `http://127.0.0.1:${/** @type {any} */ (this.server.address()).port}`
    return this
  }

  close() {
    this.server?.closeAllConnections()
    return new Promise((resolve) => this.server?.close(resolve))
  }

  /** @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response @param {Buffer} body */
  async #answer(request, response, body) {
    const { pathname, searchParams } = new URL(String(request.url), this.origin)
    const json = (/** @type {number} */ status, /** @type {any} */ value, headers = {}) => {
      response.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(value))
    }
    const refuse = (/** @type {number} */ status, /** @type {string} */ type, /** @type {string} */ code, /** @type {string} */ message, more = {}) => {
      const wait = /** @type {any} */ (more).retry_after_seconds
      json(status, { error: { type, code, message, ...more, request_id: `req_${randomUUID().slice(0, 12)}` } }, wait ? { 'retry-after': String(wait) } : {})
    }
    /** Answers with a trouble a case asked for. */
    const trouble = (/** @type {number | string} */ what) => {
      if (what === 'drop') return void response.destroy()
      if (what === 307) return void response.writeHead(307, { location: `${this.origin}/elsewhere` }).end()
      if (what === 'page') return void response.writeHead(502, { 'content-type': 'text/html' }).end('<html>Bad gateway</html>')
      if (what === 409) return refuse(409, 'invalid_request_error', 'idempotency_conflict', "The first request with this key can't be read yet.")
      if (what === 429) return refuse(429, 'rate_limit_error', 'rate_limit_exceeded', 'Too many requests.', { retry_after_seconds: this.case.wait })
      if (what === 503) return refuse(503, 'provider_error', 'provider_unavailable', 'The model is busy right now.', { retry_after_seconds: this.case.wait })
      if (what === 422) return refuse(422, 'invalid_request_error', 'content_rejected', 'The content check refused the prompt.', { param: 'prompt' })
      if (what === 400) return refuse(400, 'invalid_request_error', 'unknown_model', "model isn't a listed ID.", { param: 'model' })
      // In the words loopling's API uses for a key at its own spending limit.
      if (what === 'keyLimit') return refuse(402, 'insufficient_ink_error', 'key_ink_limit_reached', 'This key has reached its spending limit. Raise it at https://loopling.ai/developers/keys, or use another key.')
      return refuse(Number(what), 'server_error', 'internal_error', "Something failed on loopling's side.")
    }

    if (pathname === '/_standin/') {
      if (request.method === 'GET') return json(200, this.seen)
      const { reset, balance, ...more } = JSON.parse(String(body) || '{}')
      if (reset) this.reset()
      if (balance !== undefined) this.accounts[KEY].usd = balance
      Object.assign(this.case, more)
      return json(200, this.case)
    }
    const key = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1]
    if (pathname.startsWith('/files/')) return this.#download(request, response, pathname.slice(7), key, searchParams)
    if (pathname === '/v1/models') {
      this.log.push({ what: 'models', key })
      return json(200, { object: 'list', data: this.models })
    }
    const account = this.accounts[key ?? '']
    if (!account) {
      this.log.push({ what: 'stranger', path: pathname })
      return refuse(401, 'authentication_error', 'invalid_api_key', `The API key is invalid, revoked or expired. (${key})`)
    }
    if (pathname === '/v1/me') {
      this.log.push({ what: 'me' })
      return json(200, {
        object: 'account',
        user_id: 'user_standin',
        key: { id: account.id, prefix: key?.slice(0, 12), name: 'stand-in', ink_limit: null },
        ink: { balance: account.usd * 100, usd_payg_equivalent: account.usd },
        volume_tier: account.tier && { tier: account.tier },
      })
    }
    if (pathname === '/v1/files') {
      const file = (await new Response(new Uint8Array(body), { headers: { 'content-type': String(request.headers['content-type']) } }).formData()).get('file')
      if (!(file instanceof File)) return refuse(400, 'invalid_request_error', 'missing_file', 'Send one file in the field file.')
      const bytes = Buffer.from(await file.arrayBuffer())
      const id = `file_${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}`
      this.uploads.set(id, bytes)
      this.log.push({ what: 'upload', id, type: file.type, name: file.name })
      return json(201, { id, object: 'file', kind: 'image', content_type: file.type, bytes: bytes.length, expires_at: later(7 * 86_400_000) })
    }
    if (pathname === '/v1/video/generations') return this.#submit(request, response, String(body), account, { json, refuse, trouble })
    const [, id, action] = /^\/v1\/video\/generations\/([^/]+)(\/cancel)?$/.exec(pathname) ?? []
    this.log.push({ what: action ? 'cancel' : 'read', id })
    const next = action ? undefined : this.case.reads.shift()
    if (next !== undefined) return trouble(next)
    const clip = id && this.clips.get(id)
    if (!clip) return refuse(404, 'invalid_request_error', 'generation_not_found', 'No generation with that ID on your account.')
    if (action && !clip.cancelled) {
      if (this.#view(clip).status !== 'queued') return refuse(409, 'invalid_request_error', 'not_cancellable', 'The generation is already with the provider.')
      clip.cancelled = true
    }
    json(200, this.#view(clip))
  }

  /** @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response @param {string} text @param {any} account @param {any} say */
  async #submit(request, response, text, account, { json, refuse, trouble }) {
    const once = String(request.headers['idempotency-key'])
    const body = JSON.parse(text)
    this.log.push({ what: 'submit', once, body })
    this.onSubmit?.()
    await this.case.hold
    const next = this.case.refuse.shift()
    if (next !== undefined) return trouble(next)
    const known = this.used.get(`${account.id} ${once}`)
    if (known && known.body !== text) return refuse(409, 'invalid_request_error', 'idempotency_conflict', 'This key belongs to another request.')
    if (known && this.#lost()) return void response.destroy()
    if (known) {
      this.log.push({ what: 'replay', once })
      return json(202, this.#view(known.clip), { 'idempotent-replayed': 'true' })
    }
    const model = this.models.find((/** @type {any} */ one) => one.id === body.model)
    if (!model) return trouble(400)
    const missing = [body.first_frame_url, body.last_frame_url, ...(body.reference_image_urls ?? [])].find((one) => one?.startsWith('file_') && !this.uploads.has(one))
    if (missing) return refuse(400, 'invalid_request_error', 'file_not_found', 'No file of this account has that id.')
    const rates = { ...model.pricing.usd_payg_per_second, ...model.pricing.volume_tiers?.find((/** @type {any} */ line) => line.tier === account.tier)?.usd_payg_per_second }
    const usd = Math.ceil(Number((rates[body.resolution] * body.duration * 100).toFixed(6))) / 100
    if (account.usd < usd) {
      return refuse(402, 'billing_error', 'insufficient_balance', `This needs $${usd.toFixed(2)} and the balance is $${account.usd.toFixed(2)}.`, {
        needed_usd: usd, available_usd: account.usd, top_up_url: 'https://loopling.ai/developers/billing',
      })
    }
    account.usd -= usd
    const clip = { id: `vgen_${randomUUID()}`, body, usd, taken: Date.now(), ...this.case }
    this.clips.set(clip.id, clip)
    this.used.set(`${account.id} ${once}`, { clip, body: text })
    if (this.case.answer) await sleep(this.case.answer)
    if (this.#lost()) return void response.destroy()
    json(202, this.#view(clip))
  }

  /** Whether this answer gets lost on its way back. */
  #lost() {
    return this.case.lose > 0 && this.case.lose-- > 0
  }

  /** A clip as the API gives it back at this moment. */
  #view(/** @type {any} */ clip) {
    const age = Date.now() - clip.taken
    const failed = clip.fail ?? (clip.body.prompt.includes('[fail]') ? { code: 'content_rejected', message: 'The content check refused the video.', reason: 'content_policy', retryable: false } : null)
    const status = clip.cancelled ? 'cancelled' : age < clip.queue ? 'queued' : age < clip.queue + clip.render ? 'running' : failed ? 'failed' : 'succeeded'
    const live = status === 'queued' || status === 'running'
    const view = {
      id: clip.id,
      object: 'video.generation',
      status,
      model: clip.body.model,
      created_at: new Date(clip.taken).toISOString(),
      usd_payg_reserved: clip.usd,
      request: clip.body,
      ...(clip.estimate ? { estimated_seconds: clip.estimate } : {}),
      ...(live ? { deadline_at: new Date(clip.taken + clip.deadline).toISOString(), ...(clip.early ? { usd_payg_charged: 0 } : {}) } : { usd_payg_charged: status === 'succeeded' ? clip.usd : 0 }),
      ...(status === 'failed' ? { error: failed } : {}),
    }
    if (status !== 'succeeded') return view
    if (clip.deleted) return { ...view, result_expired: true }
    if (clip.empty) {
      return { ...view, model: null, usd_payg_charged: null, video: { url: `${this.files}/files/${clip.id}.mp4?signature=1`, expires_at: null, duration_seconds: null, size_bytes: null } }
    }
    return {
      ...view,
      video: {
        url: `${this.files}/files/${clip.id}.mp4?signature=${randomUUID()}`,
        expires_at: later(clip.linkLasts ?? 7 * 86_400_000),
        content_type: 'video/mp4',
        duration_seconds: clip.body.duration,
        billed_seconds: clip.body.duration,
        size_bytes: this.clip.length,
      },
    }
  }

  /** @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response @param {string} name @param {string | undefined} key @param {URLSearchParams} query */
  #download(request, response, name, key, query) {
    this.log.push({ what: 'download', name, key, signature: query.get('signature') })
    const next = this.case.downloads.shift()
    if (next === 'drop') return void response.destroy()
    if (next === 'short') return void response.writeHead(200, { 'content-type': 'video/mp4' }).end(this.clip.subarray(0, 1000))
    if (next === 'junk') return void response.writeHead(200, { 'content-type': 'video/mp4' }).end(Buffer.alloc(this.clip.length, 60))
    if (next !== undefined) return void response.writeHead(Number(next)).end()
    response.writeHead(200, { 'content-type': 'video/mp4', 'content-length': this.clip.length }).end(this.clip)
  }
}

if (asProgram) {
  const standIn = await new StandIn(clipFile ? { clip: readFileSync(clipFile) } : {}).listen(Number(port ?? 0))
  standIn.files = standIn.origin
  Object.assign(standIn.case, { queue: 3_000, render: 20_000, estimate: 25 })
  console.log(standIn.origin)
}
