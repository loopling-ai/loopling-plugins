// node --test web-video/tests/web-video.test.mjs
// The video files are written here byte by byte, so nothing binary lives in the repository. The last test needs ffmpeg.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { HOW, check } from '../skills/web-video/scripts/check.mjs'
import { readVideo } from '../skills/web-video/scripts/files.mjs'
import { state, videoTags } from '../skills/web-video/scripts/tags.mjs'

const COMMAND = fileURLToPath(new URL('../skills/web-video/scripts/web-video.mjs', import.meta.url))
const HERE = mkdtempSync(join(tmpdir(), 'web-video-'))
after(() => rmSync(HERE, { recursive: true }))
const run = (...args) => spawnSync(process.execPath, [COMMAND, ...args], { encoding: 'utf8' })

let folders = 0
/** A project on the disk, from { path: text or bytes }. */
function project(files) {
  const root = join(HERE, String((folders += 1)))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

// A video's header, without the pictures ------------------------------------------------------------------------------

const u16 = (...all) => Buffer.concat(all.map((n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b }))
const u32 = (...all) => Buffer.concat(all.map((n) => { const b = Buffer.alloc(4); b.writeInt32BE(n | 0); return b }))
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]) }
const AVC = { high: [1, 100, 0, 31, 0xff, 0xe0, 0, 0xfd, 0xf8, 0xf8], ten: [1, 110, 0, 31, 0xff, 0xe0, 0, 0xfd, 0xfa, 0xfa], full: [1, 244, 0, 31, 0xff, 0xe0, 0, 0xff, 0xf8, 0xf8] }

function mp4({ codec = 'avc1', config = AVC.high, width = 1280, height = 720, seconds = 10, sound = 0, indexFirst = true, turned = false, place = false, brand = 'isom', bytes = 1000, pieces = [] } = {}) {
  const clock = u32(0, 0, 0, 1000, seconds * 1000, 0)
  const track = (kind, entry, sizes) => box('trak',
    box('tkhd', u32(0), Buffer.alloc(36), turned ? u32(0, 0x10000, 0, -0x10000, 0, 0, 0, 0, 0x40000000) : u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), u32(width << 16, height << 16)),
    box('mdia', box('mdhd', clock), box('hdlr', u32(0, 0), Buffer.from(kind), Buffer.alloc(13)),
      box('minf', box('stbl', box('stsd', u32(0, 1), entry), box('stts', u32(0, 1, seconds * 30, 1000 / 30)), box('stsz', u32(0, sizes, 100)), ...(pieces.length ? [box('stco', u32(0, pieces.length, ...pieces))] : [])))))
  const picture = box(codec, Buffer.alloc(24), u16(width, height), Buffer.alloc(50), ...(codec.startsWith('avc') ? [box('avcC', Buffer.from(config))] : []), ...(codec === 'hev1' ? [box('hvcC', Buffer.alloc(22, 1), Buffer.from([3]))] : []))
  const index = box('moov', box('mvhd', clock), track('vide', picture, 0), ...(sound ? [track('soun', box('mp4a', Buffer.alloc(28)), sound / 100)] : []), ...(place ? [box('udta', box('\u00a9xyz', Buffer.from('+37.7-122.4/')))] : []))
  const media = box('mdat', Buffer.from(Array.from({ length: bytes }, (_, n) => n % 251)))
  return Buffer.concat([box('ftyp', Buffer.from(brand.padEnd(4)), u32(512)), ...(indexFirst ? [index, media] : [media, index])])
}

const element = (id, ...parts) => { const body = Buffer.concat(parts); const size = Buffer.alloc(8); size.writeBigUInt64BE((1n << 56n) | BigInt(body.length)); return Buffer.concat([Buffer.from(id, 'hex'), size, body]) }
const webm = element('1a45dfa3', Buffer.from('')).length && Buffer.concat([element('1a45dfa3'), element('18538067',
  element('1549a966', element('2ad7b1', Buffer.from([0x0f, 0x42, 0x40])), element('4489', (() => { const b = Buffer.alloc(8); b.writeDoubleBE(5000); return b })())),
  element('1654ae6b', element('ae', element('86', Buffer.from('V_VP9')), element('e0', element('b0', u16(640)), element('ba', u16(360))))))])

test('a file says what is in it', () => {
  const read = (bytes) => readVideo(join(project({ 'a.mp4': bytes }), 'a.mp4'))
  assert.deepEqual(read(mp4({ sound: 30_000 })), { bytes: read(mp4({ sound: 30_000 })).bytes, container: 'mp4', indexLast: false, seconds: 10, video: { codec: 'h264', tag: 'avc1', width: 1280, height: 720, chroma: '4:2:0', bits: 8, fps: 30.3 }, audio: { codec: 'aac', bytes: 30_000 } })
  assert.equal(read(mp4({ indexFirst: false })).indexLast, true)
  assert.equal(read(mp4({ config: AVC.ten })).video.bits, 10)
  assert.equal(read(mp4({ config: AVC.full })).video.chroma, '4:4:4')
  assert.deepEqual([read(mp4({ turned: true })).video.width, read(mp4({ turned: true })).video.height], [720, 1280])
  assert.deepEqual([read(mp4({ place: true })).location, read(mp4()).location], [true, undefined])
  assert.deepEqual([read(mp4({ brand: 'qt' })).container, read(mp4({ codec: 'hev1' })).video.codec, read(mp4({ codec: 'apcn' })).video.codec], ['mov', 'hevc', 'prores'])
  assert.deepEqual(read(webm), { bytes: webm.length, container: 'webm', seconds: 5, video: { codec: 'vp9', width: 640, height: 360 } })
})

test('a file that is no video says so', () => {
  const root = project({ 'empty.mp4': '', 'lfs.mp4': 'version https://git-lfs.github.com/spec/v1\noid sha256:0\nsize 9\n', 'page.mp4': '<!doctype html><title>404</title>', 'cut.mp4': mp4({ indexFirst: false }).subarray(0, 900), 'sound.mp4': Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('mvhd', u32(0, 0, 0, 1000, 1000)))]) })
  assert.deepEqual(['empty', 'lfs', 'page', 'cut', 'sound'].map((name) => readVideo(join(root, `${name}.mp4`)).problem), ['empty', 'lfs', 'not-a-video', 'cut-off', 'not-a-video'])
})

test('a tag is read the way each kind of page writes it', () => {
  const one = (path, text) => videoTags(text, path)[0]
  const says = (tag) => ['autoplay', 'muted', 'playsinline'].map((name) => state(tag, name))
  assert.deepEqual(says(one('a.html', '<video autoplay muted playsinline src=/a.mp4></video>')), ['on', 'on', 'on'])
  assert.deepEqual(says(one('a.tsx', '<video autoPlay muted={true} playsInline={false} src="/a.mp4" />')), ['on', 'on', 'off'])
  assert.deepEqual(says(one('a.tsx', '<video autoPlay={on} {...props} />')), ['unknown', 'unknown', 'unknown'])
  assert.deepEqual(says(one('a.vue', '<video :autoplay="true" :muted="quiet" @play="go" />')), ['on', 'unknown', 'off'])
  assert.deepEqual(says(one('a.component.html', '<video [autoplay]="true" [muted]="true" (ended)="go()"></video>')), ['on', 'on', 'off'])
  assert.deepEqual(says(one('a.svelte', '<video {autoplay} bind:this={el} muted on:click={() => { if (a > b) go() }}></video>')), ['unknown', 'on', 'off'])
  assert.deepEqual(says(one('a.erb', '<video autoplay <%= extra %> src="<%= path %>"></video>')), ['on', 'unknown', 'unknown'])
  assert.equal(state(one('a.html', '<video muted="false">'), 'muted'), 'on')
  assert.equal(one('a.jsx', "import hero from './hero.mp4'\nexport const A = () => <video src={hero} />").attrs.get('src').value, './hero.mp4')
  assert.deepEqual(one('a.tsx', 'const A = () => <video src={`${BASE}/hero.mp4`} />').attrs.get('src'), { name: 'src', value: '/hero.mp4', kind: 'text', guessed: true })
  assert.equal(one('a.tsx', 'const A = () => <video src={film.url} />').attrs.get('src').kind, 'code')
  assert.deepEqual(one('a.html', '<video><source src="a.webm"><source src="a.mp4"><track kind="captions"></video>').sources.map((s) => s.get('src').value), ['a.webm', 'a.mp4'])
  assert.equal(one('a.html', '<p>one</p>\n<!-- <video src="old.mp4"> -->\n<video src="new.mp4"></video>').line, 3)
})

test('only JSX is taken for JSX, and a tag in a sentence or an example for none', () => {
  assert.deepEqual(['<video autoplay />', "el.innerHTML = '<div><video autoplay></div>'", 'el.innerHTML = `<div>\n<video autoplay></div>`'].map((text) => videoTags(text, 'a.js')[0].jsx), [true, false, false])
  assert.equal(videoTags("return <p>Don't stop <video autoPlay /></p>", 'a.tsx')[0].jsx, true)
  assert.deepEqual(videoTags('// a <video> element\nconst a = "a <video> tag"', 'a.ts'), [])
  assert.deepEqual(videoTags('Write:\n\n```html\n<video src="a.mp4"></video>\n```\n\nor `<video src="b.mp4">`.', 'a.md'), [])
})

/** The rules a project's videos break, each once. */
const rules = (files) => [...new Set(check(project(files)).videos.flatMap((video) => video.findings.map((f) => `${f.level} ${f.rule}`)))].sort()
const REACT = JSON.stringify({ dependencies: { react: '^19.0.0' } })
const FULL = 'muted loop playsinline poster="/a.jpg" width="1280" height="720"'

test('a loop that is right has nothing to say', () => {
  assert.deepEqual(rules({ 'index.html': `<video autoplay ${FULL} src="/video/a.mp4"></video><script>stop.onclick = () => v.pause()</script>`, 'public/video/a.mp4': mp4() }), [])
})

test('what does not play', () => {
  const page = (tag) => ({ 'index.html': `<video ${tag} poster="/a.jpg" width="9" height="9"></video><script>stop.onclick = () => v.pause(); v.play()</script>` })
  assert.deepEqual(rules({ ...page('autoplay muted src="a.mp4"'), 'a.mp4': mp4() }), ['broken autoplay-iphone'])
  assert.deepEqual(rules({ ...page('autoplay playsinline src="a.mp4"'), 'a.mp4': mp4({ sound: 100 }) }), ['broken autoplay-sound', 'look no-captions'])
  assert.deepEqual(rules({ ...page('autoplay playsinline src="a.mp4"'), 'a.mp4': mp4() }), [])
  for (const [bytes, rule] of [[mp4({ codec: 'mp4v' }), 'codec'], [mp4({ codec: 'apch' }), 'codec'], [mp4({ config: AVC.ten }), 'ten-bit'], ['', 'empty-file'], ['oops', 'not-a-video']]) assert.deepEqual(rules({ ...page('controls src="a.mp4"'), 'a.mp4': bytes }), [`broken ${rule}`])
  assert.deepEqual(rules({ ...page('controls src="a.mp4"'), 'a.mp4': mp4({ codec: 'hev1' }) }), ['broken hevc-tag', 'broken no-h264'])
  assert.deepEqual(rules({ ...page('controls src="https://bucket.example/a.mp4?X-Amz-Expires=900&X-Amz-Signature=0"') }), ['broken link-ends'])
  assert.deepEqual(rules({ 'package.json': REACT, 'a.jsx': '<video autoplay muted playsinline poster="a" width={9} height={9} src={url} ref={ref} onClick={() => ref.current.pause()} />' }), ['broken react-name'])
})

test('a second file makes up for the first', () => {
  const page = { 'index.html': '<video controls poster="/a.jpg" width="9" height="9"><source src="a.hevc.mp4"><source src="a.mp4"></video>' }
  assert.deepEqual(rules({ ...page, 'a.hevc.mp4': mp4({ codec: 'hvc1' }), 'a.mp4': mp4() }), [])
  assert.deepEqual(rules({ ...page, 'a.hevc.mp4': mp4({ codec: 'hvc1' }), 'a.mp4': mp4({ codec: 'av01' }) }), ['broken no-h264'])
})

test('what is slow', () => {
  const loop = { 'index.html': `<video autoplay ${FULL} src="a.mp4"></video><script>stop.onclick = () => v.pause()</script>` }
  assert.deepEqual(rules({ ...loop, 'a.mp4': mp4({ indexFirst: false, sound: 50_000, bytes: 9e6, width: 3840, height: 2160 }) }), ['slow heavy', 'slow index-last', 'slow rate', 'slow too-large', 'slow unheard-sound'])
  assert.deepEqual(rules({ 'index.html': '<video controls preload="auto" poster="a" width="9" height="9" src="a.mp4"></video>', 'a.mp4': mp4() }), ['slow preload'])
  const gif = check(project({ 'index.html': '<img src="/big.gif"><img src="/small.gif">', 'public/big.gif': Buffer.alloc(6e5), 'public/small.gif': 'GIF89a' }))
  assert.deepEqual([gif.gifs.length, gif.gifs[0].findings[0].rule, gif.count], [1, 'gif', { broken: 0, slow: 1, look: 0 }])
})

test('what wants an eye, and what the page already takes care of', () => {
  assert.deepEqual(rules({ 'index.html': '<video autoplay muted loop playsinline src="a.mp4"></video>', 'a.mp4': mp4({ place: true }) }), ['look no-pause', 'look no-poster', 'look no-size', 'look place'])
  assert.deepEqual(rules({ 'index.html': '<video src="gone.mp4"></video>' }), ['look no-poster', 'look no-size', 'look no-start', 'look not-here'])
  assert.deepEqual(rules({ 'a.tsx': '<video ref={ref} className="aspect-video w-full" poster={p} src={url} />' }), [])
  assert.deepEqual(rules({ 'a.html': '<video id="v" autoplay muted playsinline></video><script>v.srcObject = await navigator.mediaDevices.getUserMedia({ video: true })</script>' }), [])
  assert.deepEqual(rules({ 'a.html': '<video src="a.mp4#t=0.1" width="9" height="9"></video>', 'a.mp4': mp4() }), [])
  // Stopped when it is out of sight is not stopped by a visitor.
  assert.deepEqual(rules({ 'a.html': `<video autoplay ${FULL} src="a.mp4"></video><script>new IntersectionObserver(() => v.pause()).observe(v)</script>`, 'a.mp4': mp4() }), ['look no-pause'])
  // A script puts the address in later: the file is the same.
  assert.deepEqual(rules({ 'a.html': '<video controls src="" data-poster="a" width="9" height="9"><source data-src="a.mp4"></video>', 'a.mp4': mp4({ indexFirst: false }) }), ['slow index-last'])
})

test('the file is found wherever the site serves it from', () => {
  const where = (page, src, ...files) => check(project({ [page]: `<video src="${src}">`, ...Object.fromEntries(files.map((file) => [file, mp4()])) })).videos[0].files[0]
  assert.equal(where('index.html', 'video/a.mp4', 'video/a.mp4').path, 'video/a.mp4')
  assert.equal(where('src/pages/index.astro', '/video/a.mp4?v=2', 'public/video/a.mp4').path, 'public/video/a.mp4')
  assert.equal(where('apps/web/src/App.vue', '/a.mp4', 'apps/docs/public/a.mp4', 'apps/web/public/a.mp4').path, 'apps/web/public/a.mp4')
  assert.equal(where('src/A.svelte', '$lib/media/a.mp4', 'src/lib/media/a.mp4').path, 'src/lib/media/a.mp4')
  assert.equal(where('index.html', '/my-site/video/a.mp4', 'video/a.mp4').path, 'video/a.mp4')
  assert.equal(where('index.html', '/my%20film.mp4', 'my film.mp4').path, 'my film.mp4')
  assert.deepEqual(where('index.html', '/videos/a.mp4', 'video/a.mp4'), { kind: 'missing', elsewhere: 'video/a.mp4', named: '/videos/a.mp4' })
  assert.equal(where('A.tsx', '{`${base}/video/a.mp4`}'.slice(1, -1), 'public/video/a.mp4').path, 'public/video/a.mp4')
})

test('the command: a report with each fix once, --json, --strict, and its refusals', () => {
  const root = project({ 'a.html': '<video autoplay muted src="v.mp4"></video>', 'b.html': '<video autoplay muted src="v.mp4"></video>', 'v.mp4': mp4({ indexFirst: false }), 'node_modules/x/a.html': '<video src="x.mp4"></video>' })
  const said = run('check', root)
  assert.equal(said.status, 0)
  assert.match(said.stdout, /^DOES NOT PLAY, or not for everyone\n {2}a\.html:1 {2}v\.mp4 \(H\.264, 1280×720, 10 s, \d+ kB, no sound\)\n/)
  assert.match(said.stdout, /\n {4}on a\.html:1, b\.html:1\n {4}index-last: /)
  assert.equal(said.stdout.split(HOW['index-last']).length, 2)
  assert.match(said.stdout, /\n2 video tags: 2 broken, 1 slow, /)
  assert.equal(run('check', root, '--strict').status, 1)
  assert.equal(JSON.parse(run('check', root, '--json').stdout).videos.length, 2)
  assert.match(run('check', project({ 'a.html': '<p>' })).stdout, /^No <video> tag/)
  assert.deepEqual([run('check', join(root, 'nowhere')).status, run('check', '--fix').status, run('mend').status, run('help').status, run('info', join(root, 'v.mp4')).status], [2, 2, 2, 0, 0])
  for (const video of check(root).videos) for (const { rule } of video.findings) assert.ok(HOW[rule], rule)
})

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0
const film = (path, ...args) => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1922x1082:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=duration=1', '-shortest', ...args, path])

const git = spawnSync('git', ['--version']).status === 0

test('repair changes a file in its place, and only one that git can give back', { skip: !git && 'no git here' }, () => {
  const late = mp4({ indexFirst: false, codec: 'hev1', place: true, pieces: [20, 420, 1019] })
  const root = project({ 'late.mp4': late, 'fine.mp4': mp4(), 'cut.mp4': late.subarray(0, 900) })
  const [first, ...others] = ['late.mp4', 'fine.mp4', 'cut.mp4'].map((name) => join(root, name))
  const loose = run('repair', first, ...others)
  assert.equal(loose.status, 2)
  assert.match(loose.stderr, /^Left alone, because git does not hold it .*late\.mp4\. Commit first, or say --force\.\n$/)
  assert.deepEqual(readFileSync(first), late)

  for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'as it was']]) execFileSync('git', args, { cwd: root })
  const done = run('repair', first, ...others)
  assert.equal(done.status, 0, done.stderr)
  assert.match(done.stdout, /late\.mp4: the index stands in front; called hvc1, which Safari plays; the place it was filmed is out\n.*fine\.mp4: nothing to put right.*\n.*cut\.mp4: nothing to put right/)
  const now = readFileSync(first)
  const facts = readVideo(first)
  assert.deepEqual([now.length, facts.indexLast, facts.video.tag, facts.location], [late.length, false, 'hvc1', undefined])
  const places = (file) => { const at = file.indexOf('stco') + 8; return Array.from({ length: file.readUInt32BE(at) }, (_, n) => file.readUInt32BE(at + 4 + 4 * n)) }
  assert.deepEqual(places(late), [20, 420, 1019])
  assert.ok(places(now)[0] > 20)
  assert.deepEqual(places(now).map((at) => now.subarray(at, at + 5)), places(late).map((at) => late.subarray(at, at + 5)))
  assert.match(run('repair', first).stdout, /nothing to put right/)
})

test('prepare writes a file for the page and leaves the first one alone', { skip: !ffmpeg && 'no ffmpeg here' }, () => {
  const root = project({ 'public/.keep': '' })
  const from = join(root, 'phone clip.mov')
  film(from, '-c:v', 'mpeg4', '-metadata', 'location=+37.7749-122.4194/')
  assert.equal(readVideo(from).location, true)
  const before = readFileSync(from)
  const out = join(root, 'public/video/hero')
  const loop = run('prepare', from, '--out', out, '--loop', '--jsx')
  assert.equal(loop.status, 0, loop.stderr)
  const { bytes, seconds, ...made } = readVideo(`${out}.mp4`)
  assert.deepEqual(made, { container: 'mp4', indexLast: false, video: { codec: 'h264', tag: 'avc1', width: 1280, height: 720, chroma: '4:2:0', bits: 8, fps: 30 } })
  assert.ok(readFileSync(`${out}.jpg`).subarray(0, 2).equals(Buffer.from([0xff, 0xd8])))
  assert.match(loop.stdout, /\n<video autoPlay muted loop playsInline width=\{1280\} height=\{720\} poster="\/video\/hero\.jpg">\n {2}<source src="\/video\/hero\.mp4" type="video\/mp4" \/>\n<\/video>\n$/)
  assert.deepEqual([run('prepare', from, '--out', out).status, existsSync(join(root, 'public/video/.hero.part.mp4')), before.equals(readFileSync(from))], [2, false, true])
  assert.equal(run('prepare', `${out}.mp4`, '--out', out, '--force').status, 2)
  const watch = run('prepare', from, '--out', out, '--force', '--width', '640')
  assert.match(watch.stdout, /with sound\)[\s\S]*<video controls playsinline preload="metadata" width="640" height="360"/)
})
