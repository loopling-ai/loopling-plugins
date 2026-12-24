/**
 * Puts an MP4 or MOV right without encoding it: the index to the front, so that it starts before it is whole; the name
 * Safari wants for HEVC; the place it was filmed taken out. Pictures and sound stay byte for byte. No ffmpeg.
 */
import { execFileSync } from 'node:child_process'
import { closeSync, constants, copyFileSync, existsSync, openSync, readSync, realpathSync, renameSync, rmSync, statSync, writeSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { boxes, inside, readVideo } from './files.mjs'
import { Stop } from './prepare.mjs'

const LARGEST = 2 ** 32

/** True when git holds the file as it stands, so that the original can be had back with `git checkout`. */
function kept(path) {
  const git = (...args) => execFileSync('git', ['--literal-pathspecs', '-C', dirname(path), ...args], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim()
  try {
    return git('ls-files', '--', basename(path)) !== '' && git('status', '--porcelain', '--', basename(path)) === ''
  } catch {
    return false // no git here, or not a repository
  }
}

/** The outermost boxes of the file: where each begins and how long it is. */
function plan(fd, bytes) {
  const all = []
  const head = Buffer.alloc(16)
  for (let at = 0; at + 8 <= bytes;) {
    readSync(fd, head, 0, 16, at)
    const type = head.toString('latin1', 4, 8)
    let size = head.readUInt32BE(0)
    const long = size === 1
    if (long) size = Number(head.readBigUInt64BE(8))
    if (size === 0) size = bytes - at
    if (size < (long ? 16 : 8) || at + size > bytes) return null
    all.push({ type, at, size, open: head.readUInt32BE(0) === 0 })
    at += size
  }
  return all
}

/** Every place in the file that the index points to, passed through `move`, which says where it stands now. */
function repoint(index, move) {
  const places = []
  for (const track of boxes(index, 0, index.length)) {
    if (track.type !== 'trak') continue
    const table = inside(index, track, 'mdia', 'minf', 'stbl')
    if (!table) continue
    for (const box of boxes(index, table.from, table.to)) {
      if (box.type !== 'stco' && box.type !== 'co64') continue
      const step = box.type === 'stco' ? 4 : 8
      const count = index.readUInt32BE(box.from + 4)
      for (let n = 0, at = box.from + 8; n < count && at + step <= box.to; n += 1, at += step) {
        const was = step === 4 ? index.readUInt32BE(at) : Number(index.readBigUInt64BE(at))
        const now = move(was)
        if (step === 4) index.writeUInt32BE(now, at)
        else index.writeBigUInt64BE(BigInt(now), at)
        places.push([was, now])
      }
    }
  }
  return places
}

/** The first bytes of some 400 pieces, the last among them: the same in both files, or something went wrong. */
function sameBytes(one, two, places, moov) {
  const [a, b] = [Buffer.alloc(32), Buffer.alloc(32)]
  const every = Math.max(1, Math.floor(places.length / 400))
  return places.every(([was, now], n) => {
    if (n % every && n !== places.length - 1) return true
    const length = was < moov.at ? Math.min(32, moov.at - was) : 32 // no further than the pictures go
    return readSync(one, a, 0, length, was) === readSync(two, b, 0, length, now) && a.equals(b)
  })
}

/** hev1 becomes hvc1, which is only true when the settings of the picture stand in the index and not among the pictures. */
function rename(index) {
  let done = false
  for (const track of boxes(index, 0, index.length)) {
    if (track.type !== 'trak') continue
    const entries = inside(index, track, 'mdia', 'minf', 'stbl', 'stsd')
    if (!entries || index.toString('latin1', entries.from + 12, entries.from + 16) !== 'hev1') continue
    const settings = [...boxes(index, entries.from + 16 + 78, entries.to)].find((box) => box.type === 'hvcC')
    if (!settings || settings.from + 22 >= settings.to || !index[settings.from + 22]) continue
    index.write('hvc1', entries.from + 12, 'latin1')
    done = true
  }
  return done
}

/** The boxes that say where it was filmed become empty space of the same length, so nothing else has to move. */
function forget(index) {
  let done = false
  const blank = (box) => {
    if (index.toString('latin1', box.from - 4, box.from) !== box.type) return
    index.write('free', box.from - 4, 'latin1')
    index.fill(0, box.from, box.to)
    done = true
  }
  const own = inside(index, { from: 0, to: index.length }, 'udta')
  if (own) for (const box of [...boxes(index, own.from, own.to)]) if (box.type === '\u00a9xyz' || box.type === 'loci') blank(box)
  for (const holder of [{ from: 0, to: index.length }, own]) {
    const keys = holder && inside(index, holder, 'meta')
    if (keys && index.subarray(keys.from, keys.to).includes('com.apple.quicktime.location.')) blank(keys)
  }
  return done
}

/**
 * Puts one file right in its own place.
 * @returns {string[]} what was done, in words; empty when there was nothing to do
 */
export function repair(path, { force = false } = {}) {
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw new Stop(`${path} is not a file.`)
  const from = realpathSync(path)
  const before = readVideo(from)
  if (before.problem || before.container === 'webm') return []
  const wants = { front: before.indexLast, tag: before.video.tag === 'hev1', place: before.location }
  if (!wants.front && !wants.tag && !wants.place) return []
  if (!force && !kept(from)) throw Object.assign(new Stop(`${path} is not committed in git as it stands.`), { loose: true })

  const cannot = (why) => new Stop(`${path} ${why}, so it was left alone. Use \`prepare\`.`)
  const bytes = statSync(from).size
  const part = join(dirname(from), `.${basename(from)}.part`)
  if (existsSync(part)) throw new Stop(`${part} is in the way. If nothing else is writing it, remove it.`)
  const fd = openSync(from, 'r')
  let out
  try {
    const top = plan(fd, bytes)
    const moov = top?.find((box) => box.type === 'moov')
    if (!moov || top.some((box) => box.type === 'moof')) throw cannot('is built in a way this cannot change')
    const whole = Buffer.alloc(moov.size)
    readSync(fd, whole, 0, moov.size, moov.at)
    const head = whole.readUInt32BE(0) === 1 ? 16 : 8
    const index = whole.subarray(head)
    // Encrypted files and files with pictures inside keep places in these tables too, and those are not moved here.
    if (['saio', 'iloc'].some((table) => index.includes(table))) throw cannot('is built in a way this cannot change')
    const done = []
    if (wants.tag && rename(index)) done.push('called hvc1, which Safari plays')
    if (wants.place && forget(index)) done.push('the place it was filmed is out')

    let order = top
    let move = (place) => place
    if (wants.front) {
      // What stands before the pictures stays there; then the index; what stood between the two moves along by its length.
      if (bytes + moov.size >= LARGEST && index.includes('stco')) throw cannot('is larger than its index can count')
      const media = top.findIndex((box) => box.type === 'mdat')
      move = (place) => (place >= top[media].at && place < moov.at ? place + moov.size : place)
      whole.writeUInt32BE(head === 16 ? 1 : moov.size, 0) // it may have said «to the end of the file»
      order = [...top.slice(0, media), moov, ...top.slice(media).filter((box) => box !== moov)]
      done.unshift('the index stands in front')
    }
    const places = repoint(index, move)
    if (!done.length) return []

    copyFileSync(from, part, constants.COPYFILE_EXCL)
    out = openSync(part, 'r+')
    const step = Buffer.alloc(4 * 1024 * 1024)
    let at = 0
    for (const box of order) {
      if (box === moov) at += writeSync(out, whole, 0, whole.length, at)
      else for (let read = 0; read < box.size;) {
        const got = readSync(fd, step, 0, Math.min(step.length, box.size - read), box.at + read)
        at += writeSync(out, step, 0, got, at)
        read += got
      }
    }

    const after = readVideo(part)
    const rest = ({ indexLast, location, video: { tag, ...video }, ...facts }) => JSON.stringify([facts, video])
    if (rest(before) !== rest(after) || after.indexLast || !sameBytes(fd, out, places, moov)) throw cannot('did not come out as it went in')
    closeSync(out)
    out = undefined
    renameSync(part, from)
    return done
  } finally {
    closeSync(fd)
    if (out !== undefined) closeSync(out)
    rmSync(part, { force: true }) // gone already when all went well
  }
}
