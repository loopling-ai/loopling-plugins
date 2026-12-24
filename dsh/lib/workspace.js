// @ts-check
/**
 * The session's workspace as this plugin touches it: pictures are read from inside it and clips are saved inside it,
 * both through dsh's own file service, so its sandbox rules hold here too. A link that leads out of the workspace is
 * outside it.
 */
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { clipPath, copyPath, MAX_PICTURE_BYTES, pictureType, short } from './files.js'
import { Refusal } from './models.js'

/** @typedef {{ bytes: Uint8Array, type: string, digest: string }} Picture */

export class Workspace {
  /**
   * @param {any} ctx
   * @param {any} agent
   * @param {string} root
   * @param {any} rootTarget
   */
  constructor(ctx, agent, root, rootTarget) {
    this.ctx = ctx
    this.agent = agent
    this.root = root
    this.rootTarget = rootTarget
  }

  /** The workspace of an agent's session. */
  static async of(/** @type {any} */ ctx, /** @type {any} */ agent, /** @type {AbortSignal | undefined} */ signal) {
    const root = await ctx.workingDirectory.ensure(agent, signal)
    return new Workspace(ctx, agent, root, await ctx.fs.resolve(root, { signal }))
  }

  /** What this session may write, or undefined in a dsh without a sandbox policy. */
  get policy() {
    return this.ctx.get('sandboxPolicy')?.resolve({ session: this.agent.session })
  }

  /** The file a path leads to, refused when that is outside the workspace. */
  async inside(/** @type {string} */ path, /** @type {AbortSignal | undefined} */ signal) {
    const target = await this.ctx.fs.resolve(path, { cwd: this.root, signal })
    if (!this.ctx.fs.contains(this.rootTarget, target)) throw new Refusal(`${short(path)} is outside the workspace.`)
    return target
  }

  /** A file's path from the workspace folder, as a person would write it. */
  shown(/** @type {any} */ target) {
    const full = this.ctx.fs.processPath(target)
    const root = this.ctx.fs.processPath(this.rootTarget)
    return full.startsWith(root) ? full.slice(root.length).replace(/^[\\/]+/, '').replaceAll('\\', '/') : full
  }

  /** @returns {Promise<Picture>} */
  async picture(/** @type {string} */ path, /** @type {AbortSignal} */ signal) {
    const target = await this.inside(path, signal)
    const info = await this.ctx.fs.stat(target, signal)
    if (info?.type !== 'file') throw new Refusal(`There is no picture at ${short(path)} in the workspace.`)
    if (info.size > MAX_PICTURE_BYTES) throw new Refusal(`${short(path)} is over 20 MB, the most loopling takes for a picture.`)
    const bytes = await this.ctx.fs.readBytes(target, signal, MAX_PICTURE_BYTES)
    return { bytes, type: pictureType(bytes, path), digest: createHash('sha256').update(bytes).digest('hex') }
  }

  /**
   * Where a clip is to be saved: the path someone asked for, or one named after the prompt. Checked before anything is
   * paid for, so that a finished clip has a place to go.
   * @param {string | undefined} asked
   * @param {{ folder: string, prompt: string, signal: AbortSignal }} usual
   */
  async placeFor(asked, { folder, prompt, signal }) {
    if (this.policy?.mode === 'read-only') throw new Refusal('This session may not write files, so a finished clip could not be saved. Let it write to the workspace, then ask again.')
    return this.shown(await this.inside(clipPath(asked, folder, prompt), signal))
  }

  /** Saves a clip at a path, or beside it as name-2.mp4, name-3.mp4 and so on: never over a file that is there. */
  async save(/** @type {string} */ path, /** @type {Uint8Array} */ bytes, /** @type {AbortSignal | undefined} */ signal) {
    for (let copy = 1; ; copy++) {
      const target = await this.inside(copyPath(path, copy), signal)
      try {
        await this.#create(target, bytes, signal)
        return this.shown(target)
      } catch (cause) {
        if (!['FS_NOT_OBSERVED', 'EEXIST'].includes(/** @type {any} */ (cause)?.code) || copy === 999) throw cause
      }
    }
  }

  /** Writes a new file, and fails when there is one of that name. */
  async #create(/** @type {any} */ target, /** @type {Uint8Array} */ bytes, /** @type {AbortSignal | undefined} */ signal) {
    const { fs } = this.ctx
    if (fs.writeBytes) return fs.writeBytes(target, bytes, { kind: 'createIfAbsent' }, signal, this.policy)
    // Before 0.3, dsh's file service writes text alone.
    const path = fs.processPath(target)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, bytes, { flag: 'wx' })
  }

  /** Whether a file this plugin saved is still where it was put. */
  async has(/** @type {string} */ path, /** @type {AbortSignal | undefined} */ signal) {
    try {
      return (await this.ctx.fs.stat(await this.inside(path, signal), signal))?.type === 'file'
    } catch {
      return false
    }
  }
}
