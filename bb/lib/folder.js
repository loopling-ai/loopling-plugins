// @ts-check
/**
 * The folder a conversation works in, on whichever machine that is. Pictures are read there and clips are saved there
 * through bb's own file service, which keeps both inside the folder.
 */
import { createHash } from 'node:crypto'
import { posix, win32 } from 'node:path'
import { clipPath, copyPath, MAX_PICTURE_BYTES, pictureType, short } from './files.js'
import { Refusal } from './models.js'

/** The largest file bb writes for a plugin. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024

/** @typedef {import('@get-bb/plugin-sdk').BbPluginApi['sdk']} Sdk */
/** @typedef {{ bytes: Uint8Array, type: string, digest: string }} Picture */

export class Folder {
  /**
   * @param {Sdk['files']} files bb's file service
   * @param {string} hostId the machine
   * @param {string} root
   * @param {boolean} [goes] whether bb made this folder for the conversation, and clears it away with it
   */
  constructor(files, hostId, root, goes = false) {
    this.files = files
    this.hostId = hostId
    this.root = root
    this.goes = goes
    this.path = /^([a-z]:|\\\\)/i.test(root) ? win32 : posix
  }

  /** The folder of a conversation. */
  static async of(/** @type {Sdk} */ sdk, /** @type {string} */ threadId) {
    const { environmentId } = await sdk.threads.get({ threadId })
    const environment = environmentId ? await sdk.environments.get({ environmentId }) : undefined
    if (!environment?.path) throw new Refusal('This thread has no folder a clip could be saved in. Ask for it in a thread that works in one.')
    return new Folder(sdk.files, environment.hostId, environment.path, environment.managed)
  }

  /** What this folder goes by in a record. */
  get name() {
    return `${this.hostId} ${this.root}`
  }

  /** The full path of a file, refused when that is outside the folder. */
  full(/** @type {string} */ file) {
    const full = this.path.resolve(this.root, file)
    const within = this.path.relative(this.root, full)
    if (!within || within.startsWith('..') || this.path.isAbsolute(within)) throw new Refusal(`${short(file)} is outside this thread's folder.`)
    return full
  }

  /** @returns {Promise<Picture>} */
  async picture(/** @type {string} */ file, /** @type {AbortSignal} */ signal) {
    const path = this.full(file)
    let read
    try {
      read = await this.files.read({ hostId: this.hostId, rootPath: this.root, path, signal })
    } catch (cause) {
      signal.throwIfAborted()
      const { code, message } = /** @type {any} */ (cause)
      if (code === 'ENOENT') throw new Refusal(`There is no picture at ${short(file)} in this thread's folder.`)
      throw new Refusal(`${short(file)} could not be read: ${message}`)
    }
    const bytes = Buffer.from(read.content, read.contentEncoding)
    if (bytes.length > MAX_PICTURE_BYTES) throw new Refusal(`${short(file)} is over 20 MB, the most loopling takes for a picture.`)
    return { bytes, type: pictureType(bytes, file), digest: createHash('sha256').update(bytes).digest('hex') }
  }

  /** Whether a file is still there. bb tells that by reading it. */
  async has(/** @type {string} */ file, /** @type {AbortSignal} */ signal) {
    try {
      await this.files.read({ hostId: this.hostId, rootPath: this.root, path: this.full(file), signal })
      return true
    } catch (cause) {
      signal.throwIfAborted()
      return /** @type {any} */ (cause).code !== 'ENOENT'
    }
  }

  /**
   * Where a clip is to be saved: the path someone asked for, or one named after the prompt.
   * @param {string | undefined} asked
   * @param {{ folder: string, prompt: string }} usual
   */
  placeFor(asked, { folder, prompt }) {
    return this.path.relative(this.root, this.full(clipPath(asked, folder, prompt))).replaceAll('\\', '/')
  }

  /** Saves a clip at a path, or beside it as name-2.mp4, name-3.mp4 and so on: never over a file that is there. */
  async save(/** @type {string} */ place, /** @type {Uint8Array} */ bytes) {
    const content = Buffer.from(bytes).toString('base64')
    for (let copy = 1; copy < 1000; copy++) {
      const file = copyPath(place, copy)
      const { outcome } = await this.files.write({
        hostId: this.hostId,
        rootPath: this.root,
        path: this.full(file),
        content,
        contentEncoding: 'base64',
        createParents: true,
        // Only a new file: bb answers "conflict" when there is one.
        expectedSha256: null,
      })
      if (outcome === 'written') return file
    }
    throw new Refusal(`There are 999 files named like ${place} already.`)
  }
}
