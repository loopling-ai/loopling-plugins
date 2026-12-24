/**
 * What is inside a video file, read from its own header: no ffmpeg, no packages.
 * MP4 and MOV (ISO base media boxes) and WebM (EBML). Only the header is read, so a file of a gigabyte takes no longer
 * than one of a megabyte.
 */
import { closeSync, fstatSync, openSync, readSync } from 'node:fs'

const VIDEO_CODECS = {
  avc1: 'h264', avc3: 'h264', hvc1: 'hevc', hev1: 'hevc', dvh1: 'hevc', dvhe: 'hevc', av01: 'av1', vp09: 'vp9', vp08: 'vp8',
  mp4v: 'mpeg4', apch: 'prores', apcn: 'prores', apcs: 'prores', apco: 'prores', ap4h: 'prores', ap4x: 'prores', jpeg: 'mjpeg', mjpa: 'mjpeg',
}
const FIRST_BOXES = new Set(['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide', 'pnot', 'styp'])
const MOST_INDEX = 96 * 1024 * 1024

/**
 * @returns {{ bytes: number, problem?: 'empty' | 'lfs' | 'cut-off' | 'not-a-video', container?: 'mp4' | 'mov' | 'webm',
 *   seconds?: number, indexLast?: boolean, location?: boolean,
 *   video?: { codec: string, tag?: string, width: number, height: number, bits?: number, chroma?: string, fps?: number },
 *   audio?: { codec: string, bytes?: number } }}
 */
export function readVideo(path) {
  const fd = openSync(path, 'r')
  try {
    const bytes = fstatSync(fd).size
    const read = (at, length) => {
      const buffer = Buffer.alloc(Math.max(0, Math.min(length, bytes - at)))
      let got = 0
      while (got < buffer.length) {
        const n = readSync(fd, buffer, got, buffer.length - got, at + got)
        if (!n) break
        got += n
      }
      return buffer.subarray(0, got)
    }
    if (!bytes) return { bytes, problem: 'empty' }
    const head = read(0, 64)
    if (head.toString('latin1').startsWith('version https://git-lfs')) return { bytes, problem: 'lfs' }
    if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return { bytes, container: 'webm', ...readWebm(read(0, 4 * 1024 * 1024)) }
    if (head.length >= 8 && FIRST_BOXES.has(head.toString('latin1', 4, 8))) return { bytes, ...readMp4(read, bytes) }
    return { bytes, problem: 'not-a-video' }
  } finally {
    closeSync(fd)
  }
}

// MP4 and MOV ----------------------------------------------------------------------------------------------------------

/** The boxes that stand side by side in a stretch of a buffer. */
export function* boxes(buffer, from, to) {
  let at = from
  while (at + 8 <= to) {
    let size = buffer.readUInt32BE(at)
    let head = 8
    if (size === 1) {
      if (at + 16 > to) return
      size = Number(buffer.readBigUInt64BE(at + 8))
      head = 16
    } else if (size === 0) size = to - at
    if (size < head || at + size > to) return
    yield { type: buffer.toString('latin1', at + 4, at + 8), from: at + head, to: at + size }
    at += size
  }
}

export function inside(buffer, box, ...path) {
  let here = box
  for (const type of path) {
    let next = null
    if (here) for (const child of boxes(buffer, here.from, here.to)) if (child.type === type) { next = child; break }
    here = next
  }
  return here
}

function readMp4(read, bytes) {
  let at = 0
  let brand = ''
  let index = null
  let indexAt = -1
  let mediaAt = -1
  while (at + 8 <= bytes) {
    const head = read(at, 16)
    let size = head.readUInt32BE(0)
    const type = head.toString('latin1', 4, 8)
    let from = 8
    if (size === 1 && head.length === 16) {
      size = Number(head.readBigUInt64BE(8))
      from = 16
    } else if (size === 0) size = bytes - at
    if (size < from) break
    if (type === 'ftyp') brand = read(at + from, 4).toString('latin1')
    if (type === 'mdat' && mediaAt < 0) mediaAt = at
    if (type === 'moov' && !index && size - from <= MOST_INDEX) {
      indexAt = at
      index = read(at + from, size - from)
    }
    at += size
  }
  const container = brand.startsWith('qt') ? 'mov' : 'mp4'
  if (!index) return { container, problem: 'cut-off' }

  const all = { from: 0, to: index.length }
  const facts = { container, indexLast: mediaAt >= 0 && indexAt > mediaAt }
  const movie = inside(index, all, 'mvhd')
  if (movie) facts.seconds = clock(index, movie).seconds
  if (hasPlace(index, all)) facts.location = true
  for (const track of boxes(index, 0, index.length)) {
    if (track.type !== 'trak') continue
    const handler = inside(index, track, 'mdia', 'hdlr')
    const table = inside(index, track, 'mdia', 'minf', 'stbl')
    const entries = table && inside(index, table, 'stsd')
    if (!handler || !entries || entries.from + 16 > entries.to) continue
    const kind = index.toString('latin1', handler.from + 8, handler.from + 12)
    const entry = { tag: index.toString('latin1', entries.from + 12, entries.from + 16), from: entries.from + 16, to: entries.to }
    if (kind === 'vide' && !facts.video) facts.video = picture(index, track, table, entry)
    if (kind === 'soun' && !facts.audio) facts.audio = { codec: entry.tag === 'mp4a' ? 'aac' : entry.tag.trim().toLowerCase(), bytes: weight(index, table) }
  }
  return facts.video ? facts : { ...facts, problem: 'not-a-video' }
}

/** Where it was filmed: iPhones write it among the movie's own keys, Android phones and ffmpeg among the user data. */
function hasPlace(buffer, all) {
  const own = inside(buffer, all, 'udta')
  if (own) for (const box of boxes(buffer, own.from, own.to)) if (box.type === '\u00a9xyz' || box.type === 'loci') return true
  return [inside(buffer, all, 'meta'), own && inside(buffer, own, 'meta')].some((keys) => keys && buffer.subarray(keys.from, keys.to).includes('com.apple.quicktime.location.ISO6709'))
}

/** mvhd and mdhd carry a clock in the same shape; tkhd does not. */
function clock(buffer, box) {
  const long = buffer[box.from] === 1
  const at = box.from + (long ? 20 : 12)
  if (at + 12 > box.to) return { seconds: undefined }
  const scale = buffer.readUInt32BE(at)
  const length = long ? Number(buffer.readBigUInt64BE(at + 4)) : buffer.readUInt32BE(at + 4)
  return { scale, seconds: scale && length && length !== 0xffffffff && length < 2 ** 52 ? length / scale : undefined }
}

function picture(buffer, track, table, entry) {
  // A picture's entry: 6 reserved bytes, 2 for the data reference, 16 more, then width and height; its own boxes start 78 bytes in.
  const facts = { codec: VIDEO_CODECS[entry.tag] ?? entry.tag.trim(), tag: entry.tag, width: buffer.readUInt16BE(entry.from + 24), height: buffer.readUInt16BE(entry.from + 26) }
  const header = inside(buffer, track, 'tkhd')
  if (header) {
    const turn = header.from + (buffer[header.from] === 1 ? 52 : 40)
    // Filmed upright on a phone: the picture lies on its side in the file and this matrix turns it.
    if (turn + 20 <= header.to && buffer.readInt32BE(turn) === 0 && buffer.readInt32BE(turn + 16) === 0) [facts.width, facts.height] = [facts.height, facts.width]
  }
  for (const box of boxes(buffer, entry.from + 78, entry.to)) {
    const b = buffer.subarray(box.from, box.to)
    if (box.type === 'avcC' && b.length > 6) Object.assign(facts, h264(b))
    if (box.type === 'hvcC' && b.length > 17) Object.assign(facts, { chroma: ['4:0:0', '4:2:0', '4:2:2', '4:4:4'][b[16] & 3], bits: 8 + (b[17] & 7) })
    if (box.type === 'av1C' && b.length > 2) Object.assign(facts, { bits: b[2] & 0x40 ? (b[2] & 0x20 ? 12 : 10) : 8 })
    if (box.type === 'vpcC' && b.length > 6) Object.assign(facts, { bits: b[6] >> 4 })
  }
  const media = inside(buffer, track, 'mdia', 'mdhd')
  const times = inside(buffer, table, 'stts')
  const scale = media && clock(buffer, media).scale
  if (scale && times) {
    let frames = 0
    let ticks = 0
    for (let at = times.from + 8; at + 8 <= times.to; at += 8) {
      frames += buffer.readUInt32BE(at)
      ticks += buffer.readUInt32BE(at) * buffer.readUInt32BE(at + 4)
    }
    if (frames > 1 && ticks) facts.fps = Math.round(((frames * scale) / ticks) * 100) / 100
  }
  return facts
}

function h264(config) {
  const profile = config[1]
  const guess = { 110: { bits: 10, chroma: '4:2:0' }, 122: { bits: 10, chroma: '4:2:2' }, 244: { bits: 8, chroma: '4:4:4' } }[profile] ?? { bits: 8, chroma: '4:2:0' }
  if (profile < 100) return guess
  // Past the parameter sets a High profile says its colour outright.
  let at = 5
  for (const mask of [0x1f, 0xff]) {
    let count = config[at++] & mask
    while (count-- > 0 && at + 2 <= config.length) at += 2 + config.readUInt16BE(at)
  }
  if (at + 2 >= config.length) return guess
  return { chroma: ['4:0:0', '4:2:0', '4:2:2', '4:4:4'][config[at] & 3], bits: 8 + (config[at + 1] & 7) }
}

/** The bytes of one track, from its table of sizes; nothing for a file in fragments, which has no such table. */
function weight(buffer, table) {
  const sizes = inside(buffer, table, 'stsz')
  if (!sizes || sizes.from + 12 > sizes.to) return undefined
  const each = buffer.readUInt32BE(sizes.from + 4)
  const count = buffer.readUInt32BE(sizes.from + 8)
  if (each) return each * count || undefined
  let sum = 0
  for (let at = sizes.from + 12, n = 0; n < count && at + 4 <= sizes.to; at += 4, n += 1) sum += buffer.readUInt32BE(at)
  return sum || undefined
}

// WebM -----------------------------------------------------------------------------------------------------------------

function* elements(buffer, from, to) {
  let at = from
  while (at < to) {
    const idLength = Math.clz32(buffer[at]) - 23
    if (idLength > 4 || at + idLength >= to) return
    const id = buffer.readUIntBE(at, idLength)
    const sizeAt = at + idLength
    const sizeLength = Math.clz32(buffer[sizeAt]) - 23
    if (sizeLength > 8 || sizeAt + sizeLength > to) return
    let size = BigInt(buffer[sizeAt] & (0xff >> sizeLength))
    for (let n = 1; n < sizeLength; n += 1) size = size * 256n + BigInt(buffer[sizeAt + n])
    const start = sizeAt + sizeLength
    const open = size === (1n << BigInt(7 * sizeLength)) - 1n // «as long as it goes on», which a live recording writes
    const end = open ? to : Math.min(to, start + Number(size))
    yield { id, from: start, to: end }
    at = end
  }
}

function readWebm(buffer) {
  const facts = {}
  const number = (e) => (e.to - e.from > 6 ? 0 : buffer.readUIntBE(e.from, e.to - e.from))
  for (const top of elements(buffer, 0, buffer.length)) {
    if (top.id !== 0x18538067) continue
    for (const part of elements(buffer, top.from, top.to)) {
      if (part.id === 0x1f43b675) break // the pictures begin: everything asked for stands before them
      if (part.id === 0x1549a966) {
        let scale = 1e6
        let length = 0
        for (const e of elements(buffer, part.from, part.to)) {
          if (e.id === 0x2ad7b1) scale = number(e)
          if (e.id === 0x4489) length = e.to - e.from === 8 ? buffer.readDoubleBE(e.from) : buffer.readFloatBE(e.from)
        }
        if (length) facts.seconds = (length * scale) / 1e9
      }
      if (part.id !== 0x1654ae6b) continue
      for (const track of elements(buffer, part.from, part.to)) {
        if (track.id !== 0xae) continue
        let codec = ''
        const size = {}
        for (const e of elements(buffer, track.from, track.to)) {
          if (e.id === 0x86) codec = buffer.toString('latin1', e.from, e.to)
          if (e.id === 0xe0) for (const v of elements(buffer, e.from, e.to)) {
            if (v.id === 0xb0) size.width = number(v)
            if (v.id === 0xba) size.height = number(v)
          }
        }
        if (codec.startsWith('V_') && !facts.video) facts.video = { codec: { V_VP8: 'vp8', V_VP9: 'vp9', V_AV1: 'av1' }[codec] ?? codec, ...size }
        if (codec.startsWith('A_') && !facts.audio) facts.audio = { codec: codec.slice(2).toLowerCase().split('/')[0] }
      }
    }
  }
  return facts.video ? facts : { ...facts, problem: 'not-a-video' }
}
