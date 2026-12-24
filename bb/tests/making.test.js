// @ts-check
/** While a clip is being made, until it is saved: the call goes on, trouble is waited out, and a stop has its limits. */
import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { inBb } from './host.js'

inBb('ends with the file, how to show it, what was charged and the link', async (host) => {
  const { text } = await host.make()
  const file = path.join(host.folder, 'clips/a-red-fox-runs-through-fresh-snow.mp4')
  assert.match(text, /^Clip vgen_[-\w]+ \(HappyWan, 5 s, 480p\) is saved as clips\/a-red-fox-runs-through-fresh-snow\.mp4\. \$0\.20 was charged\./)
  assert.ok(text.includes('name it in your answer as `clips/a-red-fox-runs-through-fresh-snow.mp4`, which bb turns into a link that opens it.'), text)
  assert.match(text, /Anyone with this link can open it until \d{4}-\d\d-\d\d: https:\/\/files\.example\/files\/vgen_/)
  assert.deepEqual(await readFile(file), host.api.clip)
  assert.equal(host.api.seen.keyAtFiles, false)
})

inBb('saves it where it was asked, and never over a file', async (host) => {
  await mkdir(path.join(host.folder, 'out put'))
  await writeFile(path.join(host.folder, 'out put/fox.mp4'), 'mine')
  await writeFile(path.join(host.folder, 'out put/fox-2.mp4'), 'mine too')
  const { text } = await host.make({ save_as: 'out put/fox.mp4' })
  assert.match(text, /is saved as out put\/fox-3\.mp4\./)
  assert.ok(text.includes('name it in your answer as `out put/fox-3.mp4`,'), 'a path with a space stands whole in backticks')
  assert.equal(await readFile(path.join(host.folder, 'out put/fox.mp4'), 'utf8'), 'mine')
})

inBb('says why a clip was not made, and that it cost nothing', async (host) => {
  host.api.case.fail = { code: 'content_rejected', message: 'The content check refused the video.', retryable: false }
  const { text, failed } = await host.make()
  assert.match(text, /ended without a file\. The content check refused the video\. Nothing was charged\./)
  assert.equal(failed, false)
  assert.deepEqual(await host.files(), [])
})

inBb('waits out trouble on the way to loopling, as long as it says', async (host) => {
  Object.assign(host.api.case, { reads: ['drop', 500, 'page', 503, 429], wait: 0.15 })
  const before = Date.now()
  assert.match((await host.make()).text, /is saved as/)
  assert.ok(Date.now() - before >= 290)
  assert.equal(host.api.seen.submits, 1)
})

inBb('stops following a clip that is past its deadline, and says how to get it', async (host) => {
  Object.assign(host.api.case, { render: 60_000, deadline: 20 })
  const { text } = await host.make()
  assert.match(text, /has been in the making .*loopling_get_clip with this id waits for it.*What went wrong: loopling has not ended this clip in time\./)
  assert.doesNotMatch(text, /[Nn]othing was charged/)
  host.api.finish()
  assert.match((await host.get()).text, /is saved as/)
  assert.equal(host.api.seen.submits, 1)
})

inBb('keeps a clip that cannot be asked about any more', async (host) => {
  host.api.case.render = 60_000
  const call = host.make()
  await host.until(() => host.making().length)
  host.settings.apiKey = 'lpl_revoked'
  assert.match((await call).text, /did not accept the API key saved in bb/)
  assert.equal((await host.kept())[0].state, 'making')
})

for (const [what, downloads] of /** @type {[string, (number | string)[]][]} */ ([
  ['an error', [500]], ['nothing', ['drop']], ['half a file', ['short']], ['something else', ['junk', 'junk']],
])) {
  inBb(`fetches a clip again when its download gave ${what}`, async (host) => {
    host.api.case.downloads = [...downloads]
    assert.match((await host.make()).text, /is saved as/)
    assert.equal(host.api.seen.downloads, downloads.length + 1)
  })
}

inBb('says that a clip is finished and charged when it cannot be fetched, and saves it at the next look', async (host) => {
  host.api.case.downloads = ['drop', 'drop', 'drop']
  const { text } = await host.make()
  assert.match(text, /is finished but not saved yet\. \$0\.20 was charged\. Anyone with this link .*What went wrong: its download broke off/)
  assert.match((await host.get()).text, /is saved as/)
  assert.equal(host.api.seen.submits, 1)
})

inBb('keeps a finished clip for later when the disk is full', async (host) => {
  host.diskFull = true
  assert.match((await host.make()).text, /is finished but not saved yet\. .*What went wrong: no space left on device/)
  host.diskFull = false
  assert.match((await host.get()).text, /is saved as/)
  assert.deepEqual([host.api.seen.submits, host.api.seen.charged], [1, 1])
})

inBb('gives the link of a clip bb would not write, and does not fetch it', async (host) => {
  host.api.clip = Buffer.alloc(26 * 1024 * 1024)
  const { text } = await host.make()
  assert.match(text, /Anyone with this link .*What went wrong: It has 26 MB, and bb writes files of up to 25 MB for a plugin\. Fetch it from its link into clips\/a-red-fox-runs-through-fresh-snow\.mp4 yourself/)
  assert.equal(host.api.seen.downloads, 0)
})

inBb('shows a thread what it waits for, and nothing once that is over', async (host) => {
  Object.assign(host.api.case, { render: 60_000, estimate: 0.05 })
  const call = host.make({ seconds: 3 })
  await host.until(() => host.making().length)
  const [{ began, id, ...line }] = host.making()
  assert.deepEqual(line, { what: 'HappyWan · 3 s · 480p', estimate: 0.05, late: false })
  assert.ok(Math.abs(Date.now() - began) < 5_000)
  assert.deepEqual(host.making('thread-2'), [])
  host.api.finish()
  await call
  assert.deepEqual(host.making(), [])
  assert.ok(host.news.length >= 2 && host.news.every((one) => one.channel === 'making' && one.threadId === 'thread-1'))
})

inBb('takes a clip back when the person asks for it in time', async (host) => {
  host.api.case.queue = 60_000
  const call = host.make()
  await host.until(() => host.making().length)
  assert.equal(await host.plugin.rpc.handlers.takeBack({ id: host.making()[0].id }), null)
  assert.deepEqual(host.making(), [])
  assert.match((await call).text, /was cancelled before its render began\. Nothing was charged\./)
  assert.deepEqual([host.api.seen.cancels, host.api.seen.charged], [1, 0])
})

inBb('goes on with a clip that cannot be cancelled any more, because it is charged', async (host) => {
  host.api.case.render = 60_000
  const call = host.make()
  await host.until(() => host.making().length)
  await host.plugin.rpc.handlers.takeBack({ id: host.making()[0].id })
  assert.equal(host.making()[0].late, true)
  assert.equal(host.api.seen.cancels, 1, 'loopling said no, and is not asked again')
  host.api.finish()
  assert.match((await call).text, /is saved as .*\$0\.20 was charged/)
})

for (const reason of ['thread-stopped', 'thread-deleted']) {
  inBb(`takes a clip back when "${reason}" ends its call in time`, async (host) => {
    host.api.case.queue = 60_000
    const call = host.make()
    await host.until(() => host.making().length)
    call.stop(reason)
    await assert.rejects(call, (cause) => cause === reason)
    await host.until(async () => (await host.kept())[0].state === 'cancelled')
    assert.deepEqual([host.api.seen.cancels, host.api.seen.charged], [1, 0])
  })
}

inBb('takes a clip back too when its request was still out at the stop', async (host) => {
  const answer = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers())
  Object.assign(host.api.case, { hold: answer.promise, queue: 60_000 })
  const call = host.make()
  await host.until(() => host.api.seen.submits === 1)
  call.stop('thread-stopped')
  await assert.rejects(call)
  assert.equal((await host.kept())[0].state, 'sending')
  answer.resolve()
  await host.until(async () => (await host.kept())[0].state === 'cancelled')
  assert.equal(host.api.seen.submits, 1)
})

inBb('saves a clip whose call was stopped too late, and says so above the composer', async (host) => {
  host.api.case.render = 60_000
  const call = host.make()
  await host.until(() => host.making().length)
  call.stop('thread-stopped')
  await assert.rejects(call)
  await host.until(() => host.making()[0]?.late)
  host.api.finish()
  await host.until(async () => (await host.files()).length)
  assert.deepEqual([host.api.seen.cancels, host.api.seen.charged], [1, 1])
})

inBb("goes on without the call when an agent's own time limit ends it", async (host) => {
  host.api.case.render = 60_000
  const call = host.make()
  await host.until(() => host.making().length)
  call.stop('request-aborted')
  await assert.rejects(call)
  host.api.finish()
  await host.until(async () => (await host.files()).length)
  assert.equal(host.api.seen.cancels, 0)
  assert.match((await host.get()).text, /is saved as/)
  assert.equal(host.api.seen.submits, 1)
})

inBb('lets a clip go on when bb stops the plugin', async (host) => {
  host.api.case.queue = 60_000
  const call = host.make()
  await host.until(() => host.making().length)
  host.stop()
  await assert.rejects(call)
  assert.equal(host.api.seen.cancels, 0)
  assert.equal((await host.kept())[0].state, 'making')
})

inBb('saves a clip again whose file was thrown away, but only when it is asked for by its id', async (host) => {
  await host.make()
  const [{ clip, file }] = await host.kept()
  await rm(path.join(host.folder, file))
  assert.equal((await host.get()).text, `No clip is being made in this folder, and the file of the one saved here is gone. It is saved again when it is asked for by its id, ${clip}.`)
  assert.deepEqual(await host.files(), [])
  assert.match((await host.get(clip)).text, /is saved as clips\/a-red-fox-runs-through-fresh-snow\.mp4\. \$0\.20 was charged/)
  assert.deepEqual(await host.files(), [file])
  assert.deepEqual([host.api.seen.submits, host.api.seen.charged], [1, 1])
})

inBb('takes up a clip that was made in another folder, by its id', async (host) => {
  await host.make({ save_as: 'one.mp4' })
  const { clip } = (await host.kept())[0]
  const { folder } = host
  host.folder = path.join(folder, '..', 'another')
  await mkdir(host.folder)
  assert.match((await host.get(clip)).text, /is saved as clips\/a-red-fox-runs-through-fresh-snow\.mp4\. \$0\.20 was charged/)
  assert.equal(host.api.seen.submits, 1)
  assert.match((await host.get('vgen_nobody-has-this')).text, /No generation with that ID/)
  assert.match((await host.get('something')).text, /There is no clip something in this folder\. A clip's id begins with vgen_\./)
})
