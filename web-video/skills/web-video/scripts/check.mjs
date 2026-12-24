/** The videos of a project, where their files are, and what is wrong with them. Reads only. */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { readVideo } from './files.mjs'
import { address, gifTags, isSource, state, videoTags } from './tags.mjs'

const MEDIA = new Set(['.mp4', '.m4v', '.mov', '.webm', '.ogv', '.gif'])
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.output', '.svelte-kit', '.astro', '.cache', '.turbo', '.vercel', '.netlify',
  'coverage', 'vendor', 'target', '__pycache__', '__tests__', '__snapshots__', '.venv', 'venv'])
const HEAVY = 4e6 // bytes that load without a press
const FAST = 6e6 // bits a second
const LINE = 10e6 // the line the waiting times are told for
const LARGE_GIF = 5e5

export const posix = (path) => path.split(sep).join('/')
export const size = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`)
const time = (seconds) => (seconds >= 10 ? `${Math.round(seconds)} s` : `${seconds.toFixed(1)} s`)

/** How each finding is put right; said once in a report, however many places have it. */
export const HOW = {
  'empty-file': 'Copy the file again from where it was made.',
  'cut-off': 'Copy or export the file again.',
  'not-a-video': 'See what the file really is: a download that failed often saves the error page under the video\'s name.',
  codec: '`prepare` makes an H.264 file of it.',
  'ten-bit': '`prepare` encodes it in 8 bits.',
  'hevc-tag': '`repair <file>` gives it the name Safari plays (hvc1), in place; nothing is encoded.',
  'no-h264': 'Put an H.264 MP4 after it as the last <source>; `prepare` makes one.',
  'react-name': 'Write the name React knows: autoPlay, playsInline.',
  'autoplay-iphone': 'Add `playsinline` (`playsInline` in JSX).',
  'autoplay-sound': 'A silent loop: add `muted`. A video to listen to: take `autoplay` out and add `controls`.',
  'link-ends': 'Save the file in the project, or in storage of your own, and point to that.',
  'index-last': '`repair <file>` moves the index to the front, in place; nothing is encoded and no page has to change.',
  heavy: '`prepare --loop`, with --width set to what the page shows.',
  rate: '`prepare`, with --width set to what the page shows.',
  'too-large': '`prepare --width 1920` at the most.',
  'unheard-sound': '`prepare --loop` leaves the sound out; without encoding again: ffmpeg -i in.mp4 -c copy -an -movflags +faststart out.mp4',
  preload: 'preload="metadata"',
  gif: '`prepare picture.gif --loop` makes a muted loop that moves the same. Its `alt` text becomes `aria-label` on the video.',
  'lfs-pointer': '`git lfs pull` here, and see that the build does it too: otherwise the site serves the pointer.',
  colour: '`prepare` encodes it as 4:2:0.',
  mov: 'ffmpeg -i in.mov -c copy -movflags +faststart out.mp4 puts the same pictures into an MP4.',
  place: '`repair <file>` takes it out, in place. `prepare` leaves it out too.',
  'quoted-false': 'Take the word out: in HTML it is on by being there.',
  'no-pause': 'Give people a button that pauses it (WCAG 2.2.2), and show the poster alone under prefers-reduced-motion.',
  'no-start': 'Fine if a script elsewhere calls play(). Otherwise add `controls`.',
  'no-poster': 'The place stays empty until the first picture arrives. `prepare` writes a poster; for the poster alone: ffmpeg -i in.mp4 -frames:v 1 -q:v 4 poster.jpg',
  'no-size': 'Unless the CSS sets its shape, the page jumps when the video arrives: add the `width` and `height` of the file, or an aspect-ratio.',
  'no-captions': 'If anybody speaks in it, add <track kind="captions"> (WCAG 1.2.2).',
  'not-here': 'Fine if something else serves it. Otherwise the place stays empty.',
}

// The project ---------------------------------------------------------------------------------------------------------

export function projectFiles(root) {
  const skipped = (path) => path.split('/').some((part) => SKIP.has(part))
  const git = spawnSync('git', ['-C', root, 'ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 })
  if (git.status === 0 && git.stdout) return [...new Set(git.stdout.split('\0'))].filter((path) => path && !skipped(path) && statSync(join(root, path), { throwIfNoEntry: false })?.isFile()).sort()
  const files = []
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue
      if (entry.isDirectory()) walk(join(folder, entry.name))
      else if (entry.isFile()) files.push(posix(relative(root, join(folder, entry.name))))
    }
  }
  walk(root)
  return files.sort()
}

const usesReact = (root, files) => files.some((file) => {
  if (basename(file) !== 'package.json') return false
  try {
    const { dependencies, devDependencies, peerDependencies } = JSON.parse(readFileSync(join(root, file), 'utf8'))
    return Boolean({ ...dependencies, ...devDependencies, ...peerDependencies }.react)
  } catch {
    return false
  }
})

const alike = (a, b) => {
  let n = 0
  while (n < a.length && a[n] === b[n]) n += 1
  return n
}

/** The file a tag points to: next to its page, or under the folder the site serves from, whatever that one is called. */
export function locate(root, media, page, attr) {
  if (!attr || attr.kind !== 'text' || !attr.value.trim()) return { kind: 'unknown' }
  const value = attr.value.trim()
  if (/^(https?:)?\/\//i.test(value)) return { kind: 'link', url: value }
  if (/^(data|blob|file):/i.test(value)) return { kind: 'unknown' }
  let path = value.replace(/[?#].*$/, '')
  try { path = decodeURIComponent(path) } catch { /* a stray % is part of the name */ }
  if (!MEDIA.has(extname(path).toLowerCase())) return { kind: 'unknown' }
  if (!/^([/~@$]|src\/)/.test(path)) {
    const near = posix(join(dirname(page), path))
    if (media.has(near) || (!near.startsWith('..') && existsSync(join(root, near)))) return { kind: 'file', path: near }
  }
  const tail = path.replace(/^(\.{1,2}\/)+/, '').replace(/^([~@]|\$lib)?\/+/, '').replace(/^src\//, '')
  const parts = tail.split('/')
  // The first part may be the site's own address (/my-site/video/hero.mp4, PUBLIC_URL/video/hero.mp4).
  for (const end of [tail, ...(parts.length > 2 ? [parts.slice(1).join('/')] : [])]) {
    const same = [...media].filter((file) => file === end || file.endsWith(`/${end}`)).sort((a, b) => alike(b, page) - alike(a, page) || a.length - b.length)
    if (same.length) return { kind: 'file', path: same[0] }
  }
  // Files that git leaves out are not on the list, but may be on the disk.
  for (let folder = dirname(page); ; folder = dirname(folder)) {
    for (const base of ['public', 'static', 'assets', '']) {
      const there = posix(join(folder, base, tail))
      if (existsSync(join(root, there))) return { kind: 'file', path: there }
    }
    if (folder === '.' || folder === '/') break
  }
  // A name picked out of code may be half a name.
  return attr.guessed ? { kind: 'unknown' } : { kind: 'missing', elsewhere: [...media].find((file) => basename(file) === basename(path)) }
}

// The rules -----------------------------------------------------------------------------------------------------------

const NAMES = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1', vp9: 'VP9', vp8: 'VP8', mpeg4: 'MPEG-4 Part 2', prores: 'ProRes', mjpeg: 'Motion JPEG' }

export function describe(facts) {
  if (!facts || facts.problem) return { empty: 'an empty file', lfs: 'a Git LFS pointer', 'cut-off': 'cut off', 'not-a-video': 'not a video' }[facts?.problem] ?? 'not read'
  const { codec, width, height } = facts.video
  return [NAMES[codec] ?? codec, width ? `${width}×${height}` : '', facts.seconds ? time(facts.seconds) : '', size(facts.bytes), facts.audio ? 'with sound' : 'no sound'].filter(Boolean).join(', ')
}

/** What no other file on the tag makes up for. */
function reach(all) {
  if (!all.length || all.some((facts) => !facts || facts.problem || facts.video.codec === 'h264')) return []
  const has = (codec) => all.some((facts) => facts.video.codec === codec)
  if (has('vp9') || has('vp8')) return [['look', 'no-h264', 'WebM and no H.264: iPhones and iPads play it only from iOS 17.4 on.']]
  if (has('hevc')) return [['broken', 'no-h264', 'HEVC and no H.264: Chrome, Edge and Firefox play it only where the computer has a decoder for it.']]
  if (has('av1')) return [['broken', 'no-h264', 'AV1 and no H.264: iPhones before the 15 Pro and most iPads do not play it.']]
  return []
}

/** What one file says by itself. `byItself`: it loads without a press. `silent`: the tag plays it without sound. */
export function fileFindings(facts, { byItself = false, silent = false } = {}) {
  const problem = {
    empty: ['broken', 'empty-file', 'The file is empty.'],
    'cut-off': ['broken', 'cut-off', 'It has no index, so nothing plays it: the copy or the export was cut off.'],
    'not-a-video': ['broken', 'not-a-video', 'There is no video in this file.'],
    lfs: ['look', 'lfs-pointer', 'Here this is a Git LFS pointer, not the video.'],
  }[facts.problem]
  if (problem) return [problem]
  const { codec, tag, bits, chroma, width, height } = facts.video
  const out = []
  if (codec === 'prores' || codec === 'mjpeg') out.push(['broken', 'codec', `${NAMES[codec]} is for editing: Chrome and iPhones do not play it.`])
  if (codec === 'mpeg4') out.push(['broken', 'codec', 'MPEG-4 Part 2 (mp4v): Chrome does not play it.'])
  if (codec === 'hevc' && tag === 'hev1') out.push(['broken', 'hevc-tag', 'HEVC tagged hev1: iPhones and Safari do not play it.'])
  if (codec === 'h264' && bits > 8) out.push(['broken', 'ten-bit', `${bits}-bit H.264: on an iPhone it stands still.`])
  else if (codec === 'h264' && !['4:2:0', '4:0:0'].includes(chroma)) out.push(['look', 'colour', `H.264 with ${chroma} colour: more than many phones can decode.`])
  if (facts.container === 'mov' && codec === 'h264') out.push(['look', 'mov', 'A .mov: not every browser plays it.'])
  if (facts.indexLast) out.push(['slow', 'index-last', 'The index stands at the end of the file, so it starts late.'])
  if (byItself && facts.bytes > HEAVY) out.push(['slow', 'heavy', `${size(facts.bytes)} load by themselves: about ${time((facts.bytes * 8) / LINE)} on a 10 Mbit/s line.`])
  if (facts.seconds && (facts.bytes * 8) / facts.seconds > FAST) out.push(['slow', 'rate', `${((facts.bytes * 8) / facts.seconds / 1e6).toFixed(1)} Mbit/s: a 10 Mbit/s line hardly keeps up.`])
  if (Math.min(width, height) > 1080 && facts.bytes > 1e6) out.push(['slow', 'too-large', `${width}×${height}: more than a page shows.`])
  if (silent && facts.audio?.bytes > 20_000) out.push(['slow', 'unheard-sound', `${size(facts.audio.bytes)} of sound that nobody can hear.`])
  if (facts.location) out.push(['look', 'place', 'It says where it was filmed (GPS from a phone).'])
  return out
}

const SHAPED = /(^|[\s:])(aspect-|size-|h-|min-h-|inset-|absolute|fixed)|height|aspect-ratio/

const PRESS = /<button|role=["']button|\bon:?click|@click|\(click\)|["']click["']|onPress|keydown/i

/** What a tag says, with the files it names. `source` is the page's text: what its script does with the video counts too. */
export function tagFindings(tag, places, { react = false, source = '' } = {}) {
  const out = []
  const say = (name) => (tag.jsx ? { autoplay: 'autoPlay', playsinline: 'playsInline' }[name] ?? name : name)
  const is = (name) => state(tag, name)
  const known = places.map((place) => place.facts).filter((facts) => facts && !facts.problem)
  const sound = known.length ? known.some((facts) => facts.audio) : undefined
  const live = !places.length && /srcObject|getUserMedia|RTCPeer/.test(source) // a camera or a call: no file, a script hands it a stream
  const still = places.some((place) => /#t=/.test(place.named ?? '')) // «#t=0.1» shows one picture of the video in place of a poster
  const pressed = is('controls') === 'on'
  const paused = /\.pause\(/.test(source)

  if (tag.jsx && react) for (const name of ['autoplay', 'playsinline']) if (tag.attrs.get(name)?.name === name) out.push(['broken', 'react-name', `React leaves out \`${name}\`: its name there is \`${say(name)}\`.`])
  for (const name of ['autoplay', 'muted', 'loop', 'controls', 'playsinline']) {
    const attr = tag.attrs.get(name)
    if (attr?.kind === 'text' && attr.value === 'false') out.push(['look', 'quoted-false', `${attr.name}="false" turns it on.`])
  }
  if (is('autoplay') === 'on' && is('playsinline') === 'off') out.push(pressed ? ['look', 'autoplay-iphone', 'No `playsinline`: on an iPhone it does not start by itself, and a press opens it over the whole screen.'] : ['broken', 'autoplay-iphone', 'No `playsinline`: it does not start on an iPhone.'])
  if (live) return out
  if (is('autoplay') === 'on') {
    if (is('muted') === 'off' && sound !== false) {
      if (sound) out.push([pressed ? 'look' : 'broken', 'autoplay-sound', 'It has sound and no `muted`: browsers do not start it before the first press on the page.'])
      else out.push(['look', 'autoplay-sound', 'No `muted`: if the video has sound, browsers do not start it before the first press on the page.'])
    }
    if (!pressed && (is('loop') !== 'off' || !known.length || known.some((facts) => !(facts.seconds <= 5))) && !(paused && PRESS.test(source))) out.push(['look', 'no-pause', paused ? 'It moves by itself. A script pauses it, but nothing on the page lets a visitor do so.' : 'It moves by itself and nothing on the page pauses it.'])
  }
  if (is('autoplay') === 'off') {
    if (is('controls') === 'off' && !still && !tag.attrs.has('ref') && !/\.play\(/.test(source)) out.push(['look', 'no-start', 'Nothing starts it: no `controls`, and no play() on this page.'])
    if (tag.attrs.get('preload')?.value === 'auto') out.push(['slow', 'preload', 'preload="auto" loads it before anyone presses play.'])
  }
  if (is('poster') === 'off' && !still && !tag.attrs.has('data-poster')) out.push(['look', 'no-poster', 'No `poster`.'])
  if (is('width') === 'off' && is('height') === 'off' && !['class', 'classname', 'style'].some((name) => SHAPED.test(tag.attrs.get(name)?.value ?? ''))) out.push(['look', 'no-size', 'No `width` and `height`.'])
  if (sound && is('muted') === 'off' && !tag.spread && !tag.tracks.some((track) => ['captions', 'subtitles'].includes(track.get('kind')?.value ?? 'subtitles'))) out.push(['look', 'no-captions', 'It has sound and no captions.'])
  return out
}

export const finding = ([level, rule, text]) => ({ level, rule, text })
export const alone = (facts) => [...reach([facts]), ...fileFindings(facts)].map(finding)

const ENDS = /[?&](X-Amz-Signature|X-Goog-Signature|Signature|Expires|se|sig|token|exp)=/i

/** @returns {{ root: string, videos: object[], gifs: object[], count: { broken: number, slow: number, look: number } }} */
export function check(folder) {
  const root = resolve(folder)
  const files = projectFiles(root)
  const media = new Set(files.filter((file) => MEDIA.has(extname(file).toLowerCase())))
  const react = usesReact(root, files)
  const read = new Map()
  const factsOf = (path) => {
    if (!read.has(path)) {
      try { read.set(path, readVideo(join(root, path))) } catch { read.set(path, undefined) }
    }
    return read.get(path)
  }
  const videos = []
  const gifs = []
  for (const page of files) {
    if (!isSource(page) || statSync(join(root, page)).size > 1.5e6) continue
    const text = readFileSync(join(root, page), 'utf8')
    if (text.includes('<video')) for (const tag of videoTags(text, page)) {
      const own = address(tag.attrs)
      const places = (own ? [own] : tag.sources.map(address)).filter(Boolean).map((attr) => {
        const place = { ...locate(root, media, page, attr), named: attr.value }
        return place.kind === 'file' ? { ...place, facts: factsOf(place.path) } : place
      })
      const findings = tagFindings(tag, places, { react, source: text }).map(finding)
      findings.push(...reach(places.map((place) => place.facts)).map(finding))
      const byItself = state(tag, 'autoplay') === 'on' || tag.attrs.get('preload')?.value === 'auto'
      const silent = state(tag, 'muted') === 'on' && state(tag, 'controls') === 'off'
      for (const place of places) {
        if (place.kind === 'missing') findings.push(finding(['look', 'not-here', `${place.named} is not in this project${place.elsewhere ? ` (there is ${place.elsewhere})` : ''}.`]))
        if (place.kind === 'link' && ENDS.test(place.url)) findings.push(finding(['broken', 'link-ends', 'The link is signed and will end.']))
        if (place.facts) findings.push(...fileFindings(place.facts, { byItself: byItself && place === places[0], silent }).map((f) => ({ ...finding(f), file: place.path })))
      }
      videos.push({ page, line: tag.line, files: places.map((place) => (place.kind === 'file' ? { ...place, about: describe(place.facts) } : place)), findings })
    }
    if (/\.gif/i.test(text)) for (const { line, src } of gifTags(text, page)) {
      const place = locate(root, media, page, src)
      const bytes = place.kind === 'file' ? statSync(join(root, place.path), { throwIfNoEntry: false })?.size ?? 0 : 0
      if (bytes > LARGE_GIF) gifs.push({ page, line, files: [{ ...place, about: `GIF, ${size(bytes)}` }], findings: [{ ...finding(['slow', 'gif', `An animated GIF of ${size(bytes)}.`]), file: place.path }] })
    }
  }
  // A file that stands on five pages is one thing to put right, not five.
  const once = new Map([...videos, ...gifs].flatMap(({ page, line, findings }) => findings.map(({ level, text, file }) => [`${file ?? `${page}:${line}`}|${text}`, level])))
  const count = { broken: 0, slow: 0, look: 0 }
  for (const level of once.values()) count[level] += 1
  return { root, videos, gifs, count }
}
