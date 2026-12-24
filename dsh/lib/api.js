// @ts-check
/**
 * loopling's API as this plugin uses it: whose key it is, the models, pictures going up, and one clip from its request
 * to its finished file. Every request goes to BASE. The finished file comes from the signed link in loopling's answer,
 * and that download never carries the key.
 */

/** The one address this plugin sends requests to. */
export const BASE = 'https://loopling.ai'

/** Pages of ours that a message points to. */
export const PAGES = {
  keys: 'https://loopling.ai/developers/keys',
  prices: 'https://loopling.ai/developers/pricing',
  billing: 'https://loopling.ai/developers/billing',
  usage: 'https://loopling.ai/developers/usage',
}

const REQUEST_MS = 60_000
const UPLOAD_MS = 300_000
/** A download may take as long as it needs, but not stand still this long. */
const STALL_MS = 60_000
const MAX_CLIP_BYTES = 1024 ** 3

/**
 * loopling did not do what was asked. `type` is there when loopling itself said so, in its own error shape; without it
 * there was no answer, or one from something in between, and what happened is not known.
 */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, type?: string, code?: string, retryAfter?: number, detail?: Record<string, any> }} [about]
   */
  constructor(message, about = {}) {
    super(message)
    this.name = 'LooplingError'
    this.status = about.status
    this.type = about.type
    this.code = about.code
    this.retryAfter = about.retryAfter
    this.detail = about.detail ?? {}
  }

  /** Whether a paid request that got this answer may have gone through all the same. */
  get unclear() {
    return this.type === undefined || this.status === 409 || this.status === 500
  }
}

/**
 * @param {number} ms
 * @param {AbortSignal | undefined} signal
 */
const within = (ms, signal) => AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])])

/** Why there was no answer, in a word or two: a code such as ECONNREFUSED says more than "fetch failed". */
function reasonOf(/** @type {any} */ cause) {
  if (cause?.name === 'TimeoutError') return 'no answer in time'
  return cause?.cause?.code ?? cause?.cause?.message ?? cause?.message ?? 'no connection'
}

/** @param {string} text */
function parse(text) {
  try {
    const value = JSON.parse(text)
    return typeof value === 'object' && value !== null ? value : undefined
  } catch {
    return undefined
  }
}

/** loopling's own words on one line, without the key should a message ever repeat it. */
const words = (/** @type {string} */ text, /** @type {string | undefined} */ key) =>
  (key ? text.replaceAll(key, '***') : text).replace(/\s+/g, ' ').trim()

/**
 * One request to loopling.
 * @param {string} path
 * @param {{ key?: string, method?: string, body?: string | FormData, headers?: Record<string, string>, ms?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<any>}
 */
async function request(path, { key, method = 'GET', body, headers = {}, ms = REQUEST_MS, signal } = {}) {
  let response
  let text
  try {
    response = await fetch(BASE + path, {
      method,
      body,
      redirect: 'error',
      headers: { accept: 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
      signal: within(ms, signal),
    })
    text = await response.text()
  } catch (cause) {
    signal?.throwIfAborted()
    throw new ApiError(`loopling could not be reached (${words(reasonOf(cause), key)}).`)
  }
  const data = parse(text)
  if (response.ok && data) return data
  const error = data?.error
  if (typeof error?.type !== 'string' || typeof error.message !== 'string') {
    throw new ApiError(`loopling gave no clear answer (HTTP ${response.status}).`, { status: response.status })
  }
  const wait = Number(response.headers.get('retry-after') ?? error.retry_after_seconds)
  throw new ApiError(words(error.message, key), {
    status: response.status,
    type: error.type,
    code: typeof error.code === 'string' ? error.code : undefined,
    retryAfter: wait > 0 ? wait : undefined,
    detail: error,
  })
}

/** Whose key it is, what is left on the account, and the rate it pays. */
export const account = (/** @type {string} */ key, /** @type {AbortSignal} */ signal) => request('/v1/me', { key, signal })

/** Every model loopling lists, with its price and what it takes. This list is public and needs no key. */
export async function models(/** @type {AbortSignal | undefined} */ signal) {
  const { data } = await request('/v1/models', { signal })
  if (!Array.isArray(data)) throw new ApiError('loopling gave no clear answer to the question which models it has.')
  return data
}

/**
 * Puts one picture up and gives back the id a request can name it by.
 * @param {string} key
 * @param {{ bytes: Uint8Array, type: string }} picture
 * @param {AbortSignal} signal
 */
export async function upload(key, { bytes, type }, signal) {
  const form = new FormData()
  form.append('file', new Blob([/** @type {any} */ (bytes)], { type }), `picture.${type.slice('image/'.length)}`)
  const { id } = await request('/v1/files', { key, method: 'POST', body: form, ms: UPLOAD_MS, signal })
  if (typeof id !== 'string' || !id) throw new ApiError('loopling took a picture but gave it no id.')
  return id
}

/**
 * Asks for a clip: the one request here that costs money. The same `once` with the same body is the same clip, however
 * often it is sent.
 * @param {string} key
 * @param {string} once
 * @param {string} body
 */
export async function submit(key, once, body) {
  const made = await request('/v1/video/generations', {
    key,
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json', 'idempotency-key': once },
  })
  if (typeof made.id !== 'string' || !made.id) throw new ApiError('loopling answered without an id for the clip.')
  return made
}

const pathOf = (/** @type {string} */ id) => `/v1/video/generations/${encodeURIComponent(id)}`

/** A clip as it is now. */
export const read = (/** @type {string} */ key, /** @type {string} */ id, /** @type {AbortSignal | undefined} */ signal) =>
  request(pathOf(id), { key, signal })

/** Takes a clip back, which works until its render has begun: a 409 says it is too late. */
export const cancel = (/** @type {string} */ key, /** @type {string} */ id) =>
  request(`${pathOf(id)}/cancel`, { key, method: 'POST', ms: 15_000 })

/**
 * The finished file, whole, from its signed link.
 * @param {string} link
 * @param {{ size?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function download(link, { size, signal } = {}) {
  const from = URL.parse(link)
  const local = BASE.startsWith('http:') && from?.protocol === 'http:'
  if (!from || (from.protocol !== 'https:' && !local)) throw new ApiError('loopling gave no address for the finished file.')
  const stalled = new AbortController()
  let timer = setTimeout(() => stalled.abort(), STALL_MS)
  /** @type {Uint8Array[]} */
  const parts = []
  let length = 0
  try {
    const response = await fetch(from, { redirect: 'error', signal: AbortSignal.any([stalled.signal, ...(signal ? [signal] : [])]) })
    if (!response.ok || !response.body) throw new ApiError(`its download answered HTTP ${response.status}`, { status: response.status })
    for await (const part of response.body) {
      clearTimeout(timer)
      timer = setTimeout(() => stalled.abort(), STALL_MS)
      length += part.byteLength
      if (length > MAX_CLIP_BYTES) throw new ApiError('its download is over 1 GB')
      parts.push(part)
    }
  } catch (cause) {
    signal?.throwIfAborted()
    if (cause instanceof ApiError) throw cause
    throw new ApiError(`its download broke off (${stalled.signal.aborted ? 'nothing came for a minute' : reasonOf(cause)})`)
  } finally {
    clearTimeout(timer)
  }
  const bytes = Buffer.concat(parts, length)
  if (typeof size === 'number' && size !== length) throw new ApiError(`its download gave ${length} bytes instead of ${size}`)
  if (bytes.toString('latin1', 4, 8) !== 'ftyp') throw new ApiError('its download is not an MP4 file')
  return bytes
}
