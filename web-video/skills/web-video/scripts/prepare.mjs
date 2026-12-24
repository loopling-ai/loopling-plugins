/** A video, or a GIF, turned into files for a page by the ffmpeg of this computer. The file it starts from stays as it is. */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { HOW, fileFindings, posix, size } from './check.mjs'
import { readVideo } from './files.mjs'

/** Something the person has to know or decide, not a fault of this program. */
export class Stop extends Error {}

function run(program, args) {
  const done = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 1 << 26 })
  if (done.error?.code === 'ENOENT') throw new Stop(`${program} is not on this computer. It comes with ffmpeg: brew install ffmpeg (macOS), sudo apt install ffmpeg (Debian, Ubuntu), winget install ffmpeg (Windows). Ask before installing it.`)
  if (done.status !== 0) throw new Stop(`${program} stopped: ${(done.stderr || done.error?.message || 'no reason given').trim().split('\n').slice(-3).join(' ')}`)
  return done.stdout
}

// Only files on this disk: a playlist that calls itself a video must not make ffmpeg fetch anything.
const LOCAL = ['-protocol_whitelist', 'file']

/** Phones film in HDR; without this step the colours come out grey on a page. */
function normalColour(picture) {
  if (!['smpte2084', 'arib-std-b67'].includes(picture.color_transfer)) return []
  if (!/ zscale /.test(run('ffmpeg', ['-hide_banner', '-filters']))) throw new Stop('This video is HDR, and this ffmpeg cannot turn it into normal colour (it has no zscale). Export it as SDR first, or use an ffmpeg that has zscale.')
  return ['zscale=t=linear:npl=100', 'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=tonemap=hable:desat=0', 'zscale=t=bt709:m=bt709:r=tv']
}

export function prepare(input, { out, width = 1280, fps, quality = 23, loop = false, webm = false, jsx = false, force = false, posterAt = 0 } = {}) {
  if (!out) throw new Stop('Say where the new files go: --out public/video/hero (without an ending).')
  if (!statSync(input, { throwIfNoEntry: false })?.isFile()) throw new Stop(`${input} is not a file.`)
  const base = out.replace(/\.(mp4|webm|jpe?g)$/i, '')
  const target = { mp4: `${base}.mp4`, jpg: `${base}.jpg`, webm: `${base}.webm` }
  for (const path of [target.mp4, target.jpg, ...(webm ? [target.webm] : [])]) {
    if (!existsSync(path)) continue
    if (realpathSync(path) === realpathSync(input)) throw new Stop(`${path} is the file you start from. Give the new one another name.`)
    if (!force) throw new Stop(`${path} is there already. Give another name, or add --force to write over it.`)
  }

  const from = resolve(input)
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', ...LOCAL, '-show_streams', '-of', 'json', from]))
  const picture = probe.streams?.find((stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic)
  if (!picture) throw new Stop('There is no picture in this file.')
  const sound = !loop && probe.streams.some((stream) => stream.codec_type === 'audio')
  const rgb = /^(pal8|gray|gbr|a?rgb|a?bgr|rgba|bgra)/.test(picture.pix_fmt ?? '')
  const filters = [
    ...normalColour(picture),
    `scale=w='trunc(min(${width},iw)/2)*2':h=-2:flags=lanczos${rgb ? ':out_color_matrix=bt709' : ''}`,
    'setsar=1',
    ...(fps ? [`fps=${fps}`] : []),
    'format=yuv420p',
  ].join(',')
  // One stream of pictures, the sound if there is any, and nothing else the file carries: no place, no name of a phone.
  const streams = ['-map', `0:${picture.index}`, ...(sound ? ['-map', '0:a:0'] : []), '-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn', '-vf', filters, ...(rgb ? ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'] : [])]
  const make = (path, args) => {
    const part = join(dirname(resolve(path)), `.${basename(path, extname(path))}.part${extname(path)}`)
    try {
      run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...LOCAL, ...args, part])
      renameSync(part, path)
    } finally {
      rmSync(part, { force: true })
    }
  }

  mkdirSync(dirname(resolve(base)), { recursive: true })
  const was = statSync(input).size
  make(target.mp4, ['-i', from, ...streams, '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', String(quality), ...(sound ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : []), '-movflags', '+faststart'])
  const made = readVideo(target.mp4)
  const at = Math.min(posterAt, Math.max(0, (made.seconds ?? 0) - 0.05))
  make(target.jpg, ['-ss', String(at), '-i', resolve(target.mp4), '-frames:v', '1', '-update', '1', '-q:v', '3'])

  const files = [target.mp4, target.jpg]
  const notes = []
  if (webm) {
    make(target.webm, ['-i', from, ...streams, '-c:v', 'libvpx-vp9', '-crf', String(quality + 11), '-b:v', '0', '-row-mt', '1', '-cpu-used', '2', ...(sound ? ['-c:a', 'libopus', '-b:a', '96k'] : [])])
    const bytes = statSync(target.webm).size
    if (bytes < made.bytes * 0.9) files.push(target.webm)
    else {
      rmSync(target.webm)
      notes.push(`The WebM came out at ${size(bytes)}, hardly smaller than the MP4, so it was not kept.`)
    }
  }
  for (const [level, rule, text] of fileFindings(made, { byItself: loop, silent: loop })) if (level !== 'look') notes.push(`Still ${level}: ${text} ${HOW[rule]}`)
  if (loop && made.video.fps > 31) notes.push(`${made.video.fps} pictures a second: --fps 30 makes a loop smaller, and few people see the difference.`)
  return { was, made, files, notes, tag: tagFor(target, files, made.video, { loop, jsx }) }
}

function tagFor(target, files, { width, height }, { loop, jsx }) {
  // The folder a site serves from is not part of the address.
  const served = (path) => posix(path).replace(/^.*?(?:^|\/)(?:public|static|wwwroot)\//, '/')
  const end = jsx ? ' />' : '>'
  const number = (n) => (jsx ? `{${n}}` : `"${n}"`)
  const [autoplay, playsinline] = jsx ? ['autoPlay', 'playsInline'] : ['autoplay', 'playsinline']
  return [
    `<video ${loop ? `${autoplay} muted loop ${playsinline}` : `controls ${playsinline} preload="metadata"`} width=${number(width)} height=${number(height)} poster="${served(target.jpg)}">`,
    ...(files.includes(target.webm) ? [`  <source src="${served(target.webm)}" type="video/webm"${end}`] : []),
    `  <source src="${served(target.mp4)}" type="video/mp4"${end}`,
    '</video>',
  ].join('\n')
}
