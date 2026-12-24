// @ts-check
/** The folder a conversation works in: pictures come from there and clips go there, through bb and never beside it. */
import assert from 'node:assert/strict'
import { symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { linkOf, nameFrom } from '../lib/files.js'
import { Folder } from '../lib/folder.js'
import { inBb, YES } from './host.js'

inBb('sends a first and a last frame by the ids loopling gave them', async (host) => {
  await host.picture('first.png')
  await host.picture('last.jpg', Buffer.from('\xff\xd8\xff\xe0 a jpeg', 'latin1'))
  await host.make({ first_frame: 'first.png', last_frame: path.join(host.folder, 'last.jpg') })
  const [body] = host.api.seen.bodies
  const uploads = host.api.log.filter((entry) => entry.what === 'upload')
  assert.deepEqual(uploads.map((entry) => [entry.type, entry.name]), [['image/png', 'picture.png'], ['image/jpeg', 'picture.jpeg']])
  assert.deepEqual([body.first_frame_url, body.last_frame_url], uploads.map((entry) => entry.id))
  assert.equal(body.aspect_ratio, undefined, 'the clip takes the shape of its first frame')
})

inBb('sends reference pictures as files and as links, in the order they were given', async (host) => {
  await host.picture('fox.png')
  await host.make({ reference_pictures: ['https://pictures.example/snow.jpg', 'fox.png'] })
  const [body] = host.api.seen.bodies
  assert.deepEqual(body.reference_image_urls, ['https://pictures.example/snow.jpg', host.api.log.find((entry) => entry.what === 'upload').id])
  assert.equal(body.aspect_ratio, '16:9')
})

for (const [what, args, words] of /** @type {[string, any, RegExp][]} */ ([
  ['a picture outside the folder', { first_frame: '../secret.png' }, /\.\.\/secret\.png is outside this thread's folder/],
  ['a picture by its full path elsewhere', { first_frame: '/etc/hostname' }, /is outside this thread's folder/],
  ['a link in the folder that leads out of it', { reference_pictures: ['away.png'] }, /away\.png could not be read: Path is outside the root/],
  ['the folder itself', { first_frame: '.' }, /is outside this thread's folder/],
  ['a file that is no picture', { first_frame: 'notes.png' }, /is not a picture loopling takes/],
  ['a picture that is too large', { first_frame: 'huge.png' }, /over 20 MB/],
  ['a link without https', { first_frame: 'http://pictures.example/a.png' }, /a public https link/],
  ['a link to this computer', { first_frame: 'https://localhost:3080/a.png' }, /is not a link loopling can open/],
  ['a place to save outside the folder', { save_as: '../clip.mp4' }, /is outside this thread's folder/],
])) {
  inBb(`refuses ${what} before the question, and sends nothing`, async (host) => {
    const secret = path.join(host.folder, '..', 'secret.png')
    await writeFile(secret, '\x89PNG')
    await symlink(secret, path.join(host.folder, 'away.png'))
    await writeFile(path.join(host.folder, 'notes.png'), 'just words')
    if (what.includes('large')) await writeFile(path.join(host.folder, 'huge.png'), Buffer.alloc(21 * 1024 * 1024))
    const { text, failed } = await host.make(args)
    assert.match(text, words)
    assert.equal(failed, true)
    assert.deepEqual([host.questions.length, host.api.seen.uploads, host.api.seen.submits], [0, 0, 0])
  })
}

inBb('says so when bb clears the folder away with the thread', async (host) => {
  assert.doesNotMatch((await host.make()).text, /archived/)
  host.managed = true
  assert.match((await host.get()).text, /can remove it once the thread is archived: tell the person to commit the clip or copy it out/)
})

inBb('refuses a picture that changed while the question was open', async (host) => {
  await host.picture('fox.png')
  host.answers = [async () => {
    await host.picture('fox.png', Buffer.from('\x89PNG\r\n\x1a\n another one', 'latin1'))
    return YES
  }]
  assert.match((await host.make({ first_frame: 'fox.png' })).text, /changed while the question was open/)
  assert.deepEqual([host.api.seen.uploads, host.api.seen.submits], [0, 0])
})

inBb('makes no clip for a thread without a folder', async (host) => {
  const { text } = await host.make({}, 'no-folder')
  assert.match(text, /has no folder a clip could be saved in/)
  assert.equal(host.questions.length, 0)
})

inBb('saves in the folder of the settings, and gives a name an ending', async (host) => {
  host.settings.folder = 'media/generated'
  await host.make()
  await host.make({ prompt: 'Another fox', save_as: 'intro' })
  assert.deepEqual(await host.files(), ['intro.mp4', 'media/generated/a-red-fox-runs-through-fresh-snow.mp4'])
})

inBb('knows only the clips of its own folder', async (host) => {
  assert.equal((await host.get()).text, 'No clip was made in this folder yet.')
  await host.make()
  assert.match((await host.get()).text, /is saved as/)
  host.folder = path.join(host.folder, '..', 'another')
  assert.equal((await host.get()).text, 'No clip was made in this folder yet.')
})

test('works with the paths of Windows too', () => {
  const folder = new Folder(/** @type {any} */ ({}), 'host-2', 'C:\\work\\film')
  assert.equal(folder.full('clips/fox.mp4'), 'C:\\work\\film\\clips\\fox.mp4')
  assert.equal(folder.placeFor('clips\\fox', { folder: 'clips', prompt: 'A fox' }), 'clips/fox.mp4')
  for (const file of ['..\\fox.png', 'C:\\work\\filmed\\fox.png', 'D:\\fox.png']) assert.throws(() => folder.full(file), /outside/)
})

test('names a file after the first words of a prompt, in any script', () => {
  assert.equal(nameFrom('A red fox, running (fast!) through fresh snow at dawn'), 'a-red-fox-running-fast-through-fresh')
  assert.equal(nameFrom('一只狐狸在雪地里奔跑，慢镜头'), '一只狐狸在雪地里奔跑-慢镜头')
  assert.equal(nameFrom('../../etc/passwd'), 'etc-passwd')
  assert.equal(nameFrom('...'), 'clip')
  assert.equal(nameFrom('CON'), 'clip-con')
})

test('tells links from paths', () => {
  assert.equal(linkOf('pictures/fox.png'), undefined)
  assert.equal(linkOf('C:\\pictures\\fox.png'), undefined)
  assert.equal(linkOf('https://pictures.example/fox.png?size=2'), 'https://pictures.example/fox.png?size=2')
  for (const link of ['https://10.0.0.4/a.png', 'https://192.168.1.2/a.png', 'https://[::1]/a.png', 'https://nas.local/a.png', 'https://me:secret@pictures.example/a.png']) {
    assert.throws(() => linkOf(link), /is not a link loopling can open/)
  }
  assert.throws(() => linkOf('file:///etc/passwd'), /public https link/)
})
