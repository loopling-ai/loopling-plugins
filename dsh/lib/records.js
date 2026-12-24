// @ts-check
/**
 * What this plugin remembers about each clip, one file per clip. A record is on the disk before its request goes out, so
 * whatever dies in between (the turn, the conversation, the app, the machine), the clip can be found again and is never
 * paid for twice.
 */
import { mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

/**
 * sending: the request may or may not have arrived. making: loopling has it. made: finished there, not saved here yet.
 * saved, failed and cancelled are the ends.
 * @typedef {'sending' | 'making' | 'made' | 'saved' | 'failed' | 'cancelled'} State
 *
 * @typedef {object} ClipRecord
 * @property {string} id this record's name, and the Idempotency-Key its request carries
 * @property {State} state
 * @property {string} [body] the request, exactly as it was sent: a second sending has to be the same to the letter
 * @property {string} [digest] what was asked for, to know the same request again
 * @property {string} [keyId] loopling's id of the API key the request went out with; never the key
 * @property {string} workspace
 * @property {string} prompt its beginning
 * @property {string} [model] the model's name
 * @property {number} [seconds]
 * @property {string} [resolution]
 * @property {number} [usd] the price the person said yes to
 * @property {string} place where to save it, from the workspace folder
 * @property {number} asked when, by this computer's clock
 * @property {string} [clip] loopling's id for it
 * @property {number} [began] when loopling took it
 * @property {number} [estimate] seconds one like it usually takes
 * @property {number} [until] when loopling has ended it at the latest
 * @property {string} [file] where it was saved, from the workspace folder
 * @property {number} [charged] US dollars
 * @property {string} [link]
 * @property {string} [linkEnds]
 * @property {string} [why] why it ended without a file, or why its request got no clear answer
 */

const NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export class Records {
  constructor(/** @type {string} */ folder) {
    this.folder = folder
  }

  /**
   * Writes a record and returns it. It is on the disk, not only on its way there, when this returns.
   * @param {ClipRecord} record
   */
  async put(record) {
    await mkdir(this.folder, { recursive: true, mode: 0o700 })
    const file = path.join(this.folder, `${record.id}.json`)
    const temporary = `${file}.${randomBytes(4).toString('hex')}.tmp`
    const handle = await open(temporary, 'wx', 0o600)
    try {
      await handle.writeFile(JSON.stringify(record))
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temporary, file)
    return record
  }

  /** @returns {Promise<ClipRecord | undefined>} */
  async get(/** @type {string} */ id) {
    if (!NAME.test(id)) return undefined
    try {
      const record = JSON.parse(await readFile(path.join(this.folder, `${id}.json`), 'utf8'))
      return record?.id === id ? record : undefined
    } catch {
      return undefined
    }
  }

  /** Forgets a clip loopling turned down: there is nothing to find again. */
  async drop(/** @type {string} */ id) {
    await rm(path.join(this.folder, `${id}.json`), { force: true })
  }

  /** Every clip asked for in one workspace, newest first. */
  async of(/** @type {string} */ workspace) {
    const names = await readdir(this.folder).catch(() => /** @type {string[]} */ ([]))
    const all = await Promise.all(names.filter((name) => name.endsWith('.json')).map((name) => this.get(name.slice(0, -'.json'.length))))
    return all.flatMap((record) => (record?.workspace === workspace ? [record] : [])).sort((a, b) => b.asked - a.asked)
  }
}

export const isOver = (/** @type {ClipRecord} */ record) => ['saved', 'failed', 'cancelled'].includes(record.state)
