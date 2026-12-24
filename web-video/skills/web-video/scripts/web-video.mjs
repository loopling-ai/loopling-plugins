#!/usr/bin/env node
/**
 * web-video: finds the videos of a site in its source, says which do not play, which are slow and what to look at,
 * and makes files that are right for a page.
 *
 *   node web-video.mjs check [folder] [--json] [--strict]
 *   node web-video.mjs info <file> [<file> …] [--json]
 *   node web-video.mjs repair <file> [<file> …] [--force]
 *   node web-video.mjs prepare <file> --out <path without an ending> [options]
 *
 * check and info only read. --strict ends with 1 when something does not play, --json gives everything as data.
 *
 * repair changes MP4 and MOV files in their place and encodes nothing: the index to the front, HEVC under the name Safari
 * plays, the place it was filmed taken out. It needs no ffmpeg. It takes only files that git holds as they stand; --force
 * takes the others too.
 *
 * prepare needs ffmpeg on this computer. It writes <out>.mp4 (H.264) and <out>.jpg, the poster, and prints the tag for them:
 *   --loop           no sound, for a loop that decorates
 *   --width <n>      the most it may be wide (1280 if you say nothing); it never makes a video larger
 *   --fps <n>        fewer pictures a second (as filmed if you say nothing); 30 suits a loop filmed at 60
 *   --quality <n>    18 looks like the original, 30 is small (23 if you say nothing)
 *   --poster-at <s>  the second the poster is taken from (the first picture if you say nothing)
 *   --webm           a WebM as well, kept only when it is clearly smaller
 *   --jsx            the tag for React
 *   --force          may write over files that are there
 *
 * Node 18 or later. Nothing to install, nothing is sent anywhere.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { HOW, alone, check, describe, size } from './check.mjs'
import { readVideo } from './files.mjs'
import { Stop, prepare } from './prepare.mjs'
import { repair } from './repair.mjs'

const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const list = (places, most = 8) => `${places.slice(0, most).join(', ')}${places.length > most ? ` and ${places.length - most} more (--json has them all)` : ''}`
const name = (file) => ({ file: `${file.path} (${file.about})`, link: `${file.url?.replace(/\?.*/, '?…')} (a link, not fetched)`, missing: `${file.named} (not here)` })[file.kind] ?? `{${file.named}}`

/** A report a person can read: each file or tag once with what is wrong, then what wants an eye, then how to put it right. */
function report({ videos, gifs, count }) {
  const all = [...videos, ...gifs]
  if (!all.length) return 'No <video> tag and no large GIF in this project.'
  const lines = []
  const said = new Set()
  for (const [level, title] of [['broken', 'DOES NOT PLAY, or not for everyone'], ['slow', 'SLOW']]) {
    const things = new Map()
    for (const video of all) for (const { level: own, rule, text, file } of video.findings) {
      if (own !== level) continue
      said.add(rule)
      const place = `${video.page}:${video.line}`
      const key = file ? name(video.files.find((f) => f.path === file)) : `${place}  ${video.files.map(name).join(' + ') || 'no file named'}`
      const thing = things.get(key) ?? { places: new Set(), texts: new Set() }
      if (file) thing.places.add(place)
      thing.texts.add(`${rule}: ${text}`)
      things.set(key, thing)
    }
    if (!things.size) continue
    lines.push(title)
    for (const [key, { places, texts }] of things) lines.push(`  ${key}`, ...(places.size ? [`    on ${list([...places])}`] : []), ...[...texts].map((text) => `    ${text}`))
    lines.push('')
  }
  const looks = new Map()
  for (const video of all) for (const { level, rule, text } of video.findings) if (level === 'look') {
    said.add(rule)
    looks.set(`${rule}: ${text}`, [...(looks.get(`${rule}: ${text}`) ?? []), `${video.page}:${video.line}`])
  }
  if (looks.size) lines.push('LOOK AT', ...[...looks].flatMap(([text, places]) => [`  ${text}`, `    ${list([...new Set(places)])}`]), '')
  if (said.size) lines.push('HOW', ...[...said].map((rule) => `  ${rule}: ${HOW[rule]}`), '')
  const fine = videos.filter((video) => !video.findings.length).length
  lines.push(`${many(videos.length, 'video tag')}${gifs.length ? ` and ${many(gifs.length, 'large GIF')}` : ''}: ${count.broken} broken, ${count.slow} slow, ${count.look} to look at, ${many(fine, 'tag')} with nothing to say.`)
  return lines.join('\n')
}

const FLAGS = { json: 'yes', strict: 'yes', loop: 'yes', webm: 'yes', jsx: 'yes', force: 'yes', out: 'path', width: 'number', fps: 'number', quality: 'number', 'poster-at': 'number' }

function options(args) {
  const named = {}
  const rest = []
  for (let i = 0; i < args.length; i += 1) {
    const [, flag, joined] = /^--([a-z-]+)(?:=(.*))?$/.exec(args[i]) ?? []
    if (!flag) { rest.push(args[i]); continue }
    const kind = FLAGS[flag]
    if (!kind) throw new Stop(`There is no option --${flag}.`)
    const value = kind === 'yes' ? true : joined ?? args[(i += 1)]
    if (value === undefined || value === '' || (kind === 'number' && !(Number(value) >= 0))) throw new Stop(`--${flag} needs a ${kind}.`)
    named[flag.replace('-at', 'At')] = kind === 'number' ? Number(value) : value
  }
  return { named, rest }
}

/** What a person can put right: our own words, or the system's, such as «no space left». Anything else is a fault of ours and shows where. */
const tellable = (error) => error instanceof Stop || Boolean(error.syscall)

const usage = () => readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*\*\n([\s\S]*?)\n \*\//)[1].replace(/^ \* ?/gm, '')

function main([command, ...args]) {
  if (!command || ['help', '--help', '-h'].includes(command) || args.some((arg) => arg === '--help' || arg === '-h')) {
    console.log(usage())
    return 0
  }
  const { named, rest } = options(args)
  if (command === 'check' && rest.length < 2) {
    const folder = rest[0] ?? '.'
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Stop(`${folder} is not a folder.`)
    const found = check(folder)
    console.log(named.json ? JSON.stringify({ ...found, how: HOW }, null, 2) : report(found))
    return named.strict && found.count.broken ? 1 : 0
  }
  if (command === 'info' && rest.length) {
    const all = rest.map((path) => {
      if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw new Stop(`${path} is not a file.`)
      const facts = readVideo(path)
      return { path, about: describe(facts), facts, findings: alone(facts) }
    })
    console.log(named.json ? JSON.stringify(all, null, 2) : all.map(({ path, about, findings }) => [`${path}  ${about}`, ...findings.map(({ level, rule, text }) => `  ${level}: ${text} ${HOW[rule]}`)].join('\n')).join('\n'))
    return 0
  }
  if (command === 'repair' && rest.length) {
    let refused = 0
    const loose = []
    for (const path of rest) {
      try {
        console.log(`${path}: ${repair(path, named).join('; ') || 'nothing to put right without encoding'}`)
      } catch (error) {
        if (!tellable(error)) throw error
        if (error.loose) loose.push(path)
        else console.error(error.message)
        refused += 1
      }
    }
    if (loose.length) console.error(`Left alone, because git does not hold ${loose.length === 1 ? 'it as it stands and the original' : 'them as they stand and the originals'} could not be had back: ${loose.join(', ')}. Commit first, or say --force.`)
    return refused ? 2 : 0
  }
  if (command === 'prepare' && rest.length === 1) {
    const { was, made, files, notes, tag } = prepare(rest[0], named)
    console.log([`${rest[0]} (${size(was)}) → ${files[0]} (${describe(made)})`, `Written: ${files.map((file) => `${file} (${size(statSync(file).size)})`).join(', ')}`, ...notes, '', tag].join('\n'))
    return 0
  }
  console.error(usage())
  return 2
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    if (!tellable(error)) throw error
    console.error(error.message)
    process.exitCode = 2
  }
}
