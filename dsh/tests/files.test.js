// @ts-check
/** The finished clip in the workspace, and pictures on their way out of it. */
import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { linkOf, nameFrom } from '../lib/files.js'
import { inDsh } from './host.js'
import { test } from 'node:test'

inDsh('answers with the path, the link, its end, the seconds and the dollars', async (host) => {
  await host.make({ seconds: 3 })
  await host.ended()
  const { clips: [clip], text } = await host.get()
  assert.deepEqual({ ...clip, id: '', clip: '', link: '', link_ends: '' }, {
    id: '', clip: '', link: '', link_ends: '', state: 'saved', model: 'HappyWan', seconds: 3, resolution: '480p',
    price_usd: 0.12, charged_usd: 0.12, file: 'clips/a-red-fox-runs-through-fresh-snow.mp4',
  })
  assert.match(String(clip.link), /^https:\/\/files\.example\/files\/vgen_/)
  assert.ok(Date.parse(String(clip.link_ends)) - Date.now() > 6.9 * 86_400_000)
  assert.ok(text.includes(String(clip.link)))
  assert.deepEqual(await readFile(path.join(host.workspace, String(clip.file))), host.api.clip)
})

for (const [dsh, writesBytes] of /** @type {[string, boolean][]} */ ([['', true], [', also in a dsh that writes text alone', false]])) inDsh(`never writes over a file${dsh}`, async (host) => {
  host.writesBytes = writesBytes
  host.clips = host.dsh()
  await mkdir(path.join(host.workspace, 'clips'))
  await writeFile(path.join(host.workspace, 'clips/fox.mp4'), 'mine')
  await writeFile(path.join(host.workspace, 'clips/fox-2.mp4'), 'mine too')
  await host.make({ save_as: 'clips/fox.mp4' })
  await host.ended()
  assert.equal((await host.get()).clips[0].file, 'clips/fox-3.mp4')
  assert.equal(await readFile(path.join(host.workspace, 'clips/fox.mp4'), 'utf8'), 'mine')
  assert.equal(await readFile(path.join(host.workspace, 'clips/fox-2.mp4'), 'utf8'), 'mine too')
  assert.deepEqual(await readFile(path.join(host.workspace, 'clips/fox-3.mp4')), host.api.clip)
  await host.make({ save_as: 'new folder/fox.mp4' })
  await host.ended()
  assert.deepEqual(await readFile(path.join(host.workspace, 'new folder/fox.mp4')), host.api.clip)
})

for (const [asked, file] of [['videos/intro', 'videos/intro.mp4'], ['videos/', 'videos/a-red-fox-runs-through-fresh-snow.mp4'], ['Intro.MP4', 'Intro.MP4']]) {
  inDsh(`saves ${asked} as ${file}`, async (host) => {
    await host.make({ save_as: asked })
    await host.ended()
    assert.deepEqual(await host.files(), [file])
  })
}

inDsh('saves in the folder of the settings', async (host) => {
  host.saveTo = 'media/generated'
  await host.make()
  await host.ended()
  assert.deepEqual(await host.files(), ['media/generated/a-red-fox-runs-through-fresh-snow.mp4'])
})

for (const [save_as, words] of /** @type {[string, RegExp][]} */ ([
  ['../outside.mp4', /is outside the workspace/],
  ['/etc/clip.mp4', /is outside the workspace/],
  ['away/clip.mp4', /is outside the workspace/],
  ['clip.mov', /A clip is an MP4 file/],
])) {
  inDsh(`refuses to save as ${save_as} before anything is asked`, async (host) => {
    await host.link('away', '/tmp')
    await assert.rejects(host.make({ save_as }), words)
    assert.equal(host.questions.length, 0)
    assert.equal(host.api.seen.submits, 0)
  })
}

inDsh('asks for no clip that could not be saved in a read-only conversation', async (host) => {
  host.mode = 'read-only'
  await assert.rejects(host.make(), /may not write files/)
  assert.equal(host.questions.length, 0)
})

for (const trouble of ['drop', 'short', 'junk', 403]) {
  inDsh(`fetches a clip again, by a new link, after a download that ended with ${trouble}`, async (host) => {
    host.api.case.downloads = [trouble]
    await host.make()
    assert.equal((await host.ended()).status, 'completed')
    const links = host.api.log.filter((entry) => entry.what === 'download').map((entry) => entry.signature)
    assert.equal(new Set(links).size, 2)
    assert.deepEqual(await readFile(path.join(host.workspace, (await host.files())[0])), host.api.clip)
  })
}

inDsh('keeps a finished clip whose download fails, says what it cost, and gets it later for nothing', async (host) => {
  host.api.case.downloads = [403, 403, 403]
  await host.make()
  const end = await host.ended()
  assert.equal(end.status, 'failed')
  assert.match(end.result, /is finished but not saved here yet\. \$0\.20 was charged\. Call loopling_get_clip with this id to save it\. That costs nothing\. What went wrong: its download answered HTTP 403/)
  const { clips } = await host.get()
  assert.equal(clips[0].state, 'saved')
  assert.equal(host.api.seen.submits, 1)
  assert.equal(host.questions.length, 1)
})

inDsh('says why when the workspace does not take the file', async (host) => {
  host.diskFull = true
  await host.make()
  assert.match((await host.ended()).result, /finished but not saved here yet.*What went wrong: no space left on device/)
  host.diskFull = false
  assert.equal((await host.get()).clips[0].state, 'saved')
  assert.equal(host.api.seen.submits, 1)
})

inDsh('never shows the API key to the host of the files', async (host) => {
  await host.make()
  await host.ended()
  assert.equal(host.api.seen.downloads, 1)
  assert.equal(host.api.seen.keyAtFiles, false)
})

inDsh('fetches a new link when the old one has ended, and leaves an ended one out', async (host) => {
  await host.make()
  await host.ended()
  const [record] = await host.kept()
  await host.clips.records.put({ ...record, linkEnds: new Date(Date.now() - 1000).toISOString() })
  const { clips: [clip] } = await host.get(record.clip)
  assert.notEqual(clip.link, record.link)
  assert.ok(Date.parse(String(clip.link_ends)) > Date.now())

  await host.clips.records.put({ ...record, linkEnds: new Date(Date.now() - 1000).toISOString() })
  host.api.case.reads = [500]
  assert.doesNotMatch((await host.get(record.clip)).text, /https/)
})

inDsh('brings a clip back by its id when its file is gone, but not when someone only asks what there is', async (host) => {
  await host.make()
  await host.ended()
  const [record] = await host.kept()
  await rm(path.join(host.workspace, record.file))
  assert.equal((await host.get()).text, `No clip is being made in this workspace, and the file of the one saved here is gone. It is saved again when it is asked for by its id, ${record.clip}.`)
  assert.equal((await host.get(record.clip)).clips[0].state, 'saved')
  assert.deepEqual(await host.files(), [record.file])
  assert.equal(host.api.seen.submits, 1)
})

inDsh('gets a clip made elsewhere by its id', async (host) => {
  host.api.case.render = 0
  await host.make()
  const [clip] = host.api.clips.keys()
  await host.ended()
  await rm(host.records, { recursive: true })
  await rm(path.join(host.workspace, 'clips'), { recursive: true })
  const { clips } = await host.get(clip)
  assert.equal(clips[0].state, 'saved')
  assert.equal(clips[0].charged_usd, 0.2)
  assert.deepEqual(await host.files(), ['clips/a-red-fox-runs-through-fresh-snow.mp4'])

  await assert.rejects(host.get('vgen_0000'), /No generation with that ID/)
  await assert.rejects(host.get('../../me'), /There is no clip \.\.\/\.\.\/me in this workspace/)
})

inDsh('says so when a finished clip was deleted at loopling', async (host) => {
  host.api.case.render = 60_000
  await host.make()
  for (const clip of host.api.clips.values()) clip.deleted = true
  host.api.finish()
  const end = await host.ended()
  assert.equal(end.status, 'failed')
  assert.match(end.result, /its file has been deleted there\. \$0\.20 was charged\./)
})

inDsh('sends a first and a last frame from the workspace by the ids loopling gave them', async (host) => {
  await host.picture('first.png')
  await host.picture('last.jpg', Buffer.from('\xff\xd8\xff\xe0 a jpeg', 'latin1'))
  await host.make({ first_frame: 'first.png', last_frame: 'last.jpg' })
  const [body] = host.api.seen.bodies
  const uploads = host.api.log.filter((entry) => entry.what === 'upload')
  assert.deepEqual(uploads.map((entry) => [entry.type, entry.name]), [['image/png', 'picture.png'], ['image/jpeg', 'picture.jpeg']])
  assert.equal(body.first_frame_url, uploads[0].id)
  assert.equal(body.last_frame_url, uploads[1].id)
  assert.equal(body.aspect_ratio, undefined, 'the clip takes the shape of its first frame')
  assert.equal(body.reference_image_urls, undefined)
})

inDsh('sends reference pictures as files and as links, in the order they were given', async (host) => {
  await host.picture('fox.png')
  await host.make({ reference_pictures: ['https://pictures.example/snow.jpg', 'fox.png'] })
  const [body] = host.api.seen.bodies
  assert.deepEqual(body.reference_image_urls, ['https://pictures.example/snow.jpg', host.api.log.find((entry) => entry.what === 'upload').id])
  assert.equal(body.aspect_ratio, '16:9')
  assert.equal(host.api.seen.uploads, 1)
})

for (const [what, args, words] of /** @type {[string, any, RegExp][]} */ ([
  ['a picture outside the workspace', { first_frame: '../secret.png' }, /is outside the workspace/],
  ['a link in the workspace that leads out of it', { reference_pictures: ['away.png'] }, /is outside the workspace/],
  ['a picture that is not there', { first_frame: 'nothing.png' }, /There is no picture at nothing\.png/],
  ['a folder', { first_frame: '.' }, /There is no picture at \./],
  ['a file that is no picture', { first_frame: 'notes.png' }, /is not a picture loopling takes/],
  ['a picture that is too large', { first_frame: 'huge.png' }, /over 20 MB/],
  ['a link without https', { first_frame: 'http://pictures.example/a.png' }, /a file in the workspace or a public https link/],
  ['a link to this computer', { first_frame: 'https://localhost:3080/a.png' }, /is not a link loopling can open/],
  ['a link with a password in it', { first_frame: 'https://me:secret@pictures.example/a.png' }, /https:\/\/pictures\.example\/a\.png is not a link/],
])) {
  inDsh(`refuses ${what} before the question, and sends nothing`, async (host) => {
    await writeFile(path.join(host.folder, 'secret.png'), '\x89PNG')
    await host.link('away.png', path.join(host.folder, 'secret.png'))
    await writeFile(path.join(host.workspace, 'notes.png'), 'just words')
    if (what.includes('large')) await writeFile(path.join(host.workspace, 'huge.png'), Buffer.alloc(21 * 1024 * 1024))
    await assert.rejects(host.make(args), words)
    assert.equal(host.questions.length, 0)
    assert.equal(host.api.seen.uploads, 0)
    assert.equal(host.api.seen.submits, 0)
  })
}

inDsh('refuses a picture that changed while the question was open', async (host) => {
  await host.picture('fox.png')
  host.answers = [async () => {
    await host.picture('fox.png', Buffer.from('\x89PNG\r\n\x1a\n another one', 'latin1'))
    return 'allowed-once'
  }]
  await assert.rejects(host.make({ first_frame: 'fox.png' }), /changed while the question was open/)
  assert.equal(host.api.seen.uploads, 0)
  assert.equal(host.api.seen.submits, 0)
})

test('names a file after the first words of a prompt, in any script', () => {
  assert.equal(nameFrom('A red fox, running (fast!) through fresh snow at dawn'), 'a-red-fox-running-fast-through-fresh')
  assert.equal(nameFrom('一只狐狸在雪地里奔跑，慢镜头'), '一只狐狸在雪地里奔跑-慢镜头')
  assert.equal(nameFrom('../../etc/passwd'), 'etc-passwd')
  assert.equal(nameFrom('...'), 'clip')
  assert.equal(nameFrom('CON'), 'clip-con')
  assert.equal(nameFrom('x'.repeat(100)), 'x'.repeat(40))
})

test('tells links from paths', () => {
  assert.equal(linkOf('pictures/fox.png'), undefined)
  assert.equal(linkOf('C:\\pictures\\fox.png'), undefined)
  assert.equal(linkOf('https://pictures.example/fox.png?size=2'), 'https://pictures.example/fox.png?size=2')
  for (const link of ['https://10.0.0.4/a.png', 'https://192.168.1.2/a.png', 'https://172.20.0.1/a.png', 'https://[::1]/a.png', 'https://nas.local/a.png']) {
    assert.throws(() => linkOf(link), /is not a link loopling can open/)
  }
  assert.throws(() => linkOf('file:///etc/passwd'), /public https link/)
  assert.throws(() => linkOf('data:image/png;base64,AAAA'), /public https link/)
})
