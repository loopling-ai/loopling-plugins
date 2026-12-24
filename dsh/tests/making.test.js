// @ts-check
/** While a clip is being made: a background job of dsh shows it, waits out trouble, and can be stopped. */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { inDsh } from './host.js'

inDsh('answers at once and follows the clip as a background job', async (host) => {
  Object.assign(host.api.case, { render: 60_000, estimate: 125 })
  const { clips, text } = await host.make({ seconds: 5 })
  assert.equal(clips[0].state, 'making')
  assert.match(text, /^Clip vgen_[-\w]+ \(HappyWan, 5 s, 480p, \$0\.20\) is being made\. One like it takes about 2 minutes\. It will be saved as clips\/a-red-fox-runs-through-fresh-snow\.mp4, and a message about it comes here by itself\./)
  const [{ spec, progress }] = host.jobs
  assert.equal(spec.kind, 'loopling')
  assert.equal(spec.label, 'HappyWan · 5 s · 480p')
  assert.equal(spec.description, 'A red fox runs through fresh snow')
  assert.equal(spec.owner, 'session-1')
  assert.deepEqual(spec.toolCall, { callId: 'call-1', rootCallId: 'call-1' })
  assert.match(progress[0], /^0:0\d \/ ~2:05$/)
})

inDsh('names no charge while the clip is still being made', async (host) => {
  Object.assign(host.api.case, { render: 60_000, early: true })
  const { clips: [{ id, charged_usd: charged }] } = await host.make()
  assert.equal(charged, undefined)
  assert.equal((await host.clips.stateOf(id))?.record.charged, undefined)
})

inDsh('ends the job with the file, what was charged and the link', async (host) => {
  await host.make()
  const end = await host.ended()
  assert.equal(end.status, 'completed')
  assert.equal(end.detail, 'clips/a-red-fox-runs-through-fresh-snow.mp4 · $0.20')
  assert.match(end.result, /is saved as clips\/a-red-fox-runs-through-fresh-snow\.mp4\. \$0\.20 was charged\. Anyone with this link can open it until \d{4}-\d\d-\d\d: https:\/\/files\.example\/files\/vgen_/)
  assert.ok(Buffer.byteLength(end.result) < 1500)
})

inDsh('says why a clip was not made, and that it cost nothing', async (host) => {
  host.api.case.fail = { code: 'content_rejected', message: 'The content check refused the video.', retryable: false }
  await host.make()
  const end = await host.ended()
  assert.equal(end.status, 'failed')
  assert.equal(end.detail, 'The content check refused the video.')
  assert.match(end.result, /ended without a file\. The content check refused the video\. Nothing was charged\./)
  assert.equal((await host.kept())[0].state, 'failed')
  assert.deepEqual(await host.files(), [])
})

inDsh('waits out trouble on the way to loopling', async (host) => {
  Object.assign(host.api.case, { reads: ['drop', 500, 'page', 503], wait: 0 })
  await host.make()
  assert.equal((await host.ended()).status, 'completed')
  assert.equal(host.api.seen.submits, 1)
})

inDsh('waits as long as loopling says when it asked too often', async (host) => {
  Object.assign(host.api.case, { reads: [429], wait: 0.3 })
  const before = Date.now()
  await host.make()
  await host.ended()
  assert.ok(Date.now() - before >= 290)
})

inDsh('stops following a clip that is past its deadline, and says how to get it', async (host) => {
  Object.assign(host.api.case, { render: 60_000, deadline: 20 })
  await host.make()
  const end = await host.ended()
  assert.equal(end.status, 'failed')
  assert.match(end.result, /is being made.*call loopling_get_clip with this id.*What went wrong: loopling has not ended this clip in time\./)
  assert.doesNotMatch(end.result, /[Nn]othing was charged/)
  assert.equal((await host.kept())[0].state, 'making')

  host.api.finish()
  assert.equal((await host.get()).clips[0].state, 'saved')
  assert.equal(host.api.seen.submits, 1)
})

inDsh('keeps a clip that cannot be asked about any more', async (host) => {
  host.api.case.render = 60_000
  const { clips: [{ clip }] } = await host.make()
  host.key = 'lpl_revoked'
  const end = await host.ended()
  assert.equal(end.status, 'failed')
  assert.match(end.result, /did not accept the API key saved in dsh/)
  assert.equal((await host.kept())[0].clip, clip)
})

inDsh('takes a clip back when its job is stopped in time', async (host) => {
  host.api.case.queue = 60_000
  await host.make()
  host.jobs[0].cancel('cancelled by the user')
  host.jobs[0].cancel('cancelled by the user')
  const end = await host.ended()
  assert.equal(end.status, 'killed')
  assert.match(end.result, /was cancelled before its render began\. Nothing was charged\./)
  assert.equal(host.api.seen.cancels, 1)
  assert.equal(host.api.seen.charged, 0)
  assert.equal((await host.kept())[0].state, 'cancelled')
})

inDsh('saves a clip it could not cancel any more, because it is charged', async (host) => {
  host.api.case.render = 60_000
  await host.make()
  host.jobs[0].cancel('no longer needed')
  await host.until(() => host.jobs[0].progress.some((/** @type {string} */ line) => line.startsWith('too late to cancel · ')))
  assert.equal(host.api.seen.cancels, 1, 'loopling said no, and is not asked again')
  assert.equal((await host.clips.stateOf((await host.kept())[0].id))?.late, true)
  host.api.finish()
  const end = await host.ended()
  assert.equal(end.status, 'completed')
  assert.match(end.result, /is saved as .*\$0\.20 was charged/)
  assert.equal((await host.files()).length, 1)
})

for (const reason of ['owner disposed', 'jobs service disposed']) {
  inDsh(`lets a clip go on when dsh stops its job with "${reason}"`, async (host) => {
    host.api.case.queue = 60_000
    await host.make()
    host.jobs[0].cancel(reason)
    const end = await host.ended()
    assert.equal(end.status, 'killed')
    assert.match(end.result, /is being made/)
    assert.equal(host.api.seen.cancels, 0)
    assert.equal((await host.kept())[0].state, 'making')
  })
}

inDsh('lets go of its clips when the plugin is unloaded', async (host) => {
  host.api.case.queue = 60_000
  await host.make()
  host.clips.close()
  assert.equal((await host.ended()).status, 'killed')
  assert.equal(host.api.seen.cancels, 0)
})

inDsh('says how to get a clip when dsh has no room for another job', async (host) => {
  host.api.case.render = 60_000
  host.services.jobs.start = () => { throw Object.assign(new Error('background job limit reached'), { code: 'JOB_LIMIT_REACHED' }) }
  const { clips, text } = await host.make()
  assert.equal(clips[0].state, 'making')
  assert.match(text, /No job follows it, so call loopling_get_clip with this id after that time/)
})

inDsh('waits in the call when dsh has no background jobs', async (host) => {
  delete host.services.jobs
  const { clips } = await host.make()
  assert.equal(clips[0].state, 'saved')

  host.api.case.render = 60_000
  const turn = new AbortController()
  const made = host.make({}, host.exec(turn.signal))
  await host.until(() => host.api.seen.clips === 2)
  turn.abort()
  await assert.rejects(made, { name: 'AbortError' })
  assert.equal(host.api.seen.cancels, 0)
  host.api.finish()
  assert.equal((await host.get()).clips[0].state, 'saved')
  assert.equal(host.api.seen.submits, 2)
})

inDsh('follows a clip once for each conversation that asks, and saves it once', async (host) => {
  host.api.case.render = 60_000
  const { clips: [{ clip }] } = await host.make()
  await host.get(clip)
  assert.equal(host.jobs.length, 1)
  await host.get(clip, host.exec(undefined, 'session-2'))
  assert.equal(host.jobs.length, 2)
  host.api.finish()
  assert.deepEqual([(await host.ended(0)).status, (await host.ended(1)).status], ['completed', 'completed'])
  assert.equal(host.api.seen.downloads, 1)
  assert.equal((await host.files()).length, 1)
})

inDsh('knows the clips of its own workspace alone', async (host) => {
  const { clips: [{ id }] } = await host.make()
  await host.ended()
  host.workspace = path.join(host.folder, 'another')
  await mkdir(host.workspace)
  assert.equal((await host.get()).text, 'No clip was made in this workspace yet.')
  await assert.rejects(host.get(id), /There is no clip .* in this workspace/)
})

inDsh('tells where every clip of the workspace stands', async (host) => {
  assert.equal((await host.get()).text, 'No clip was made in this workspace yet.')
  await host.make({ prompt: 'One' })
  await host.ended()
  host.api.case.render = 60_000
  await host.make({ prompt: 'Two' })
  host.key = undefined
  const { clips, text } = await host.get()
  assert.deepEqual(clips.map((clip) => clip.state), ['making', 'saved'])
  assert.match(text, /is being made.*What went wrong: dsh has no loopling API key yet.*\n.*is saved as clips\/one\.mp4/)
})
