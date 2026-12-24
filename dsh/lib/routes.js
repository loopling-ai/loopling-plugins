// @ts-check
/**
 * What the plugin's half in the browser reads from dsh: where a clip stands, the saved clip itself, and whether the saved
 * key works. dsh lets only the person signed in to it through to these addresses.
 */
import { open, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import * as api from './api.js'
import { progressOf } from './words.js'

/** @typedef {import('./clips.js').Clips} Clips */

const json = (/** @type {unknown} */ value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
const nothing = () => new Response(null, { status: 404 })

/** Where a clip stands, as the card under a conversation's turn shows it. */
async function clip(/** @type {Clips} */ clips, /** @type {URLSearchParams} */ query) {
  const found = await clips.stateOf(query.get('id') ?? '')
  if (!found) return nothing()
  const { record, followed, late } = found
  const { state, clip, model, seconds, resolution, prompt, usd, charged, file, why } = record
  const open = Date.parse(record.linkEnds ?? '') > Date.now() && { link: record.link, linkEnds: record.linkEnds }
  return json({ state, followed, late, clip, model, seconds, resolution, prompt, usd, charged, file, why, ...open, progress: progressOf(record) })
}

/** Opens a clip where it was saved: a plain file that is really inside its workspace. */
async function saved(/** @type {string} */ workspace, /** @type {string} */ file) {
  try {
    const root = await realpath(workspace)
    const real = await realpath(path.resolve(root, file))
    const within = path.relative(root, real)
    if (!within || within.startsWith('..') || path.isAbsolute(within) || !(await stat(real)).isFile()) return undefined
    return await open(real, 'r')
  } catch {
    return undefined
  }
}

/** The part of a file a player asks for, as [first, last]; the whole file when it asks for none or in another way. */
function partOf(/** @type {string | null} */ range, /** @type {number} */ size) {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? []
  if (!from && !to) return [0, size - 1]
  if (!from) return [Math.max(0, size - Number(to)), size - 1]
  return [Number(from), to ? Math.min(Number(to), size - 1) : size - 1]
}

/** The saved clip, whole or in the parts a player asks for. */
async function video(/** @type {Clips} */ clips, /** @type {URLSearchParams} */ query, /** @type {Request} */ request) {
  const record = (await clips.stateOf(query.get('id') ?? ''))?.record
  const file = record?.file && (await saved(record.workspace, record.file))
  if (!file) return nothing()
  const { size } = await file.stat()
  const range = request.headers.get('range')
  const [first, last] = partOf(range, size)
  const headers = { 'content-type': 'video/mp4', 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', 'cache-control': 'no-store' }
  if (first > last || request.method === 'HEAD') {
    await file.close()
    if (first > last) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } })
    return new Response(null, { headers: { ...headers, 'content-length': String(size) } })
  }
  const body = /** @type {any} */ (Readable.toWeb(file.createReadStream({ start: first, end: last })))
  return new Response(body, {
    status: range ? 206 : 200,
    headers: { ...headers, 'content-length': String(last - first + 1), ...(range ? { 'content-range': `bytes ${first}-${last}/${size}` } : {}) },
  })
}

/** What the settings page says beside the key, and the models it offers. */
async function settings(/** @type {Clips} */ clips, /** @type {Request} */ request) {
  const account = async () => {
    const key = await clips.key().catch(() => undefined)
    if (!key) return { state: 'none' }
    try {
      const { key: own, ink } = await api.account(key, request.signal)
      return { state: 'works', name: own?.name, usd: ink?.usd_payg_equivalent }
    } catch (cause) {
      const { status, message } = /** @type {api.ApiError} */ (cause)
      return status === 401 || status === 403 ? { state: 'refused' } : { state: 'unknown', why: message }
    }
  }
  const [whose, models] = await Promise.all([account(), clips.models(request.signal).catch(() => [])])
  return json({ account: whose, models })
}

/**
 * The addresses, as dsh's connection takes them.
 * @param {Clips} clips
 */
export const routes = (clips) => [
  { path: '/api/loopling/clip', methods: ['GET'], answer: (/** @type {URLSearchParams} */ query) => clip(clips, query) },
  { path: '/api/loopling/video', methods: ['GET', 'HEAD'], answer: (/** @type {URLSearchParams} */ query, /** @type {Request} */ request) => video(clips, query, request) },
  { path: '/api/loopling/settings', methods: ['GET'], answer: (/** @type {URLSearchParams} */ _query, /** @type {Request} */ request) => settings(clips, request) },
].map(({ path, methods, answer }) => ({
  path,
  methods,
  requestBody: /** @type {const} */ ('buffered'),
  fetch: (/** @type {Request} */ request) => answer(new URL(request.url).searchParams, request),
}))
