// @ts-check
/**
 * What a picture, a link and a file name have to look like. Nothing here touches the disk or the network.
 */
import { Refusal } from './models.js'

export const MAX_PICTURE_BYTES = 20 * 1024 * 1024
const MAX_LINK_LENGTH = 2048
/** Hosts only this machine or its network can reach: loopling could not fetch a picture from there. */
const LOCAL_HOST = /^(localhost|.*\.(localhost|local|internal|lan)|0\..*|10\..*|127\..*|169\.254\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|\[.*\])$/i

/** A text on one line, cut to a length. */
export function short(/** @type {string} */ text, length = 80) {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > length ? `${line.slice(0, length - 3)}...` : line
}

/** The kind of a picture by its first bytes, because a file's name proves nothing. Refused when loopling takes none of it. */
export function pictureType(/** @type {Uint8Array} */ bytes, /** @type {string} */ path) {
  const head = Buffer.from(bytes.subarray(0, 12)).toString('latin1')
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (head.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (head.startsWith('RIFF') && head.endsWith('WEBP')) return 'image/webp'
  if (head.startsWith('GIF8')) return 'image/gif'
  if (/^ftyp(hei[cxms]|hev[cx]|mif1|msf1)$/.test(head.slice(4))) return 'image/heic'
  throw new Refusal(`${short(path)} is not a picture loopling takes: PNG, JPEG, WebP, GIF or HEIC.`)
}

/** A public https link to a picture, as it was given; undefined when the text is a path instead. */
export function linkOf(/** @type {string} */ text) {
  const url = URL.parse(text)
  if (!url || /^[a-z]:$/i.test(url.protocol)) return undefined
  if (url.protocol !== 'https:') throw new Refusal(`${short(text)}: a picture is a file in the workspace or a public https link.`)
  if (url.username || url.password || LOCAL_HOST.test(url.hostname) || text.length > MAX_LINK_LENGTH) {
    throw new Refusal(`${short(url.origin + url.pathname)} is not a link loopling can open. Save the picture in the workspace and give its path.`)
  }
  return text
}

/** A file name from the first words of a prompt, in whatever script they are written. */
export function nameFrom(/** @type {string} */ prompt) {
  const words = prompt.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  let name = ''
  for (const word of words) {
    const longer = name ? `${name}-${word}` : word
    if ([...longer].length > 40) break
    name = longer
  }
  name ||= [...(words[0] ?? 'clip')].slice(0, 40).join('')
  return /^(con|prn|aux|nul|com\d|lpt\d)$/.test(name) ? `clip-${name}` : name
}

/**
 * The path a clip is to be saved at: the one someone asked for, or one named after the prompt.
 * @param {string | undefined} asked
 * @param {string} folder
 * @param {string} prompt
 */
export function clipPath(asked, folder, prompt) {
  let path = asked?.trim() || `${folder.trim() || '.'}/`
  if (/[\\/]$/.test(path)) path += nameFrom(prompt)
  const extension = /\.([a-z\d]{1,5})$/i.exec(path)?.[1].toLowerCase()
  if (extension === undefined) return `${path}.mp4`
  if (extension !== 'mp4') throw new Refusal(`A clip is an MP4 file: end ${short(path)} in .mp4.`)
  return path
}

/** The same path for the next copy: name-2.mp4, name-3.mp4 and so on, so that no file is ever written over. */
export const copyPath = (/** @type {string} */ path, /** @type {number} */ copy) => (copy === 1 ? path : path.replace(/\.mp4$/i, `-${copy}$&`))
