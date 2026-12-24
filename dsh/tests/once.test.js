// @ts-check
/** One paid request per clip, whatever breaks off in between. */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { inDsh } from './host.js'
import { KEY, OTHER_KEY } from './standin.js'

inDsh('writes a clip down, with the key of its request, before the request goes out', async (host) => {
  /** @type {any[]} */
  const kept = []
  host.api.onSubmit = () => {
    for (const name of readdirSync(host.records)) kept.push(JSON.parse(readFileSync(path.join(host.records, name), 'utf8')))
  }
  await host.make()
  assert.equal(kept.length, 1)
  assert.equal(kept[0].state, 'sending')
  assert.deepEqual(host.api.seen.keys, [kept[0].id])
  assert.deepEqual(JSON.parse(kept[0].body), host.api.seen.bodies[0])
})

inDsh('sends nothing when it cannot be written down', async (host) => {
  host.clips.records.put = async () => { throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }) }
  await assert.rejects(host.make(), /no space left/)
  assert.equal(host.api.seen.submits, 0)
})

inDsh('sends nothing when the turn is stopped at the last moment, and forgets the clip', async (host) => {
  const turn = new AbortController()
  const { put } = host.clips.records
  host.clips.records.put = async (record) => {
    turn.abort()
    return put.call(host.clips.records, record)
  }
  await assert.rejects(host.make({}, host.exec(turn.signal)), { name: 'AbortError' })
  assert.equal(host.api.seen.submits, 0)
  assert.deepEqual(await host.kept(), [])
})

for (const [name, trouble] of /** @type {[string, (number | string)[]][]} */ ([
  ['409', [409]],
  ['500', [500]],
  ['a page of something in between', ['page']],
  ['no answer at all, twice', ['drop', 'drop']],
])) {
  inDsh(`sends the same request again after ${name}`, async (host) => {
    host.api.case.refuse = [...trouble]
    const { clips } = await host.make()
    assert.equal(clips[0].state, 'making')
    const { submits, keys, bodies, clips: made } = host.api.seen
    assert.equal(submits, trouble.length + 1)
    assert.equal(keys.length, 1)
    assert.equal(made, 1)
    for (const body of bodies) assert.deepEqual(body, bodies[0])
    assert.equal(host.questions.length, 1)
  })
}

inDsh('gets the same clip back when the answer to its request was lost', async (host) => {
  host.api.case.lose = 2
  const { clips } = await host.make()
  await host.ended()
  assert.equal(clips[0].clip, [...host.api.clips.keys()][0])
  assert.equal(host.api.seen.submits, 3)
  assert.equal(host.api.seen.clips, 1)
  assert.equal(host.api.seen.charged, 1)
})

for (const [status, words] of /** @type {[number, RegExp][]} */ ([
  [429, /Too many requests\. Nothing was charged\. Try again in 7 seconds\./],
  [503, /The model is busy right now\. Nothing was charged\. Try again in 7 seconds\./],
  [422, /The content check refused the prompt\. Nothing was charged\./],
  [400, /model isn't a listed ID\. Nothing was charged\./],
])) {
  inDsh(`takes a ${status} for the end, and forgets the clip`, async (host) => {
    host.api.case.refuse = [status]
    await assert.rejects(host.make(), words)
    assert.equal(host.api.seen.submits, 1)
    assert.deepEqual(await host.kept(), [])
  })
}

inDsh('keeps a clip nobody confirmed, says so, and never says it cost nothing', async (host) => {
  host.api.case.lose = 3
  const { clips, text } = await host.make()
  assert.equal(clips[0].state, 'sending')
  assert.equal(clips[0].charged_usd, undefined)
  assert.match(text, /no clear answer \(loopling could not be reached \(\w+\)\), so nobody can say yet/)
  assert.doesNotMatch(text, /[Nn]othing was charged/)
  assert.equal((await host.kept())[0].state, 'sending')

  host.clips = host.dsh()
  await host.get()
  assert.equal(host.questions.length, 1, 'asking where clips stand asks nothing about money')
  assert.equal(host.jobs.length, 0, 'there is nothing to follow yet')

  const again = await host.get(clips[0].id)
  assert.equal(host.questions[1].reason, 'Send the request for this clip again, for $0.20? HappyWan · 5 s · 480p · 16:9 · the first try got no clear answer; one clip is never charged twice')
  assert.equal(host.questions[1].displayReason.zh, '重新发送这段视频的请求，费用 $0.20？HappyWan · 5 秒 · 480p · 16:9 · 第一次请求没有得到明确答复；同一段视频不会重复扣费')
  assert.equal(again.clips[0].clip, [...host.api.clips.keys()][0])
  await host.ended()
  assert.equal(host.api.seen.keys.length, 1)
  assert.equal(host.api.seen.clips, 1)
  assert.equal((await host.kept())[0].state, 'saved')
})

inDsh('keeps an unconfirmed clip when the person does not want it sent again', async (host) => {
  host.api.case.refuse = ['drop', 'drop', 'drop']
  const { clips } = await host.make()
  host.answers = ['rejected']
  assert.match((await host.get(clips[0].id)).text, /said no/)
  assert.equal(host.api.seen.submits, 3)
  assert.equal((await host.kept())[0].state, 'sending')
})

inDsh('asks for the same request again with the same key, even when it comes as a new wish', async (host) => {
  host.api.case.lose = 3
  await host.make()
  await host.make()
  assert.match(host.questions[1].reason, /^Send the request for this clip again/)
  assert.equal(host.api.seen.keys.length, 1)
  assert.equal(host.api.seen.clips, 1)
})

inDsh('does not send an unconfirmed clip again with another API key', async (host) => {
  host.api.case.lose = 3
  const { clips } = await host.make()
  host.key = OTHER_KEY
  await assert.rejects(host.get(clips[0].id), /asked for with another API key/)
  assert.equal(host.api.seen.submits, 3)
  assert.equal(host.questions.length, 1)
})

inDsh('knows which refusals settle an unconfirmed request and which say nothing about it', async (host) => {
  host.api.case.refuse = ['drop', 'drop', 'drop']
  const { clips: [{ id }] } = await host.make()
  Object.assign(host.api.case, { refuse: [400, 429, 503], wait: 0 })
  assert.equal((await host.get(id)).clips[0].state, 'sending')
  assert.equal(host.api.seen.submits, 6)
  host.api.accounts[KEY].usd = 0
  await assert.rejects(host.get(id), /This needs \$0\.20 and the balance is \$0\.00\..*Nothing was charged\./)
  assert.deepEqual(await host.kept(), [])
})

inDsh('goes on with a request that is out when the turn is stopped', async (host) => {
  const turn = new AbortController()
  const answer = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers())
  host.api.case.hold = answer.promise
  const made = host.make({}, host.exec(turn.signal))
  await host.until(() => host.api.seen.submits === 1)
  turn.abort()
  await assert.rejects(made, { name: 'AbortError' })
  assert.equal((await host.kept())[0].state, 'sending')
  answer.resolve()
  await host.until(() => host.jobs.length)
  await host.ended()
  assert.equal((await host.kept())[0].state, 'saved')
  assert.equal(host.api.seen.submits, 1)
})

for (const [how, ask] of /** @type {[string, (host: import('./host.js').Host) => Promise<any>][]} */ ([
  ['the same wish', (host) => host.make()],
  ['a look at all clips', (host) => host.get()],
  ['a look at this one', async (host) => host.get((await host.kept())[0].id)],
])) {
  inDsh(`waits for a request that is out instead of sending another: ${how}`, async (host) => {
    const turn = new AbortController()
    const answer = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers())
    host.api.case.hold = answer.promise
    const made = host.make({}, host.exec(turn.signal))
    await host.until(() => host.api.seen.submits === 1)
    turn.abort()
    await assert.rejects(made, { name: 'AbortError' })
    const asked = ask(host)
    setTimeout(answer.resolve, 30)
    const { clips } = await asked
    assert.ok(clips[0].clip)
    assert.equal(host.api.seen.submits, 1)
    assert.equal(host.questions.length, 1)
  })
}

inDsh('gives back the clip that is being made when the same one is asked for again', async (host) => {
  host.api.case.render = 60_000
  const first = await host.make()
  const second = await host.make()
  assert.equal(second.clips[0].clip, first.clips[0].clip)
  assert.match(second.text, /asked for before and is not over yet, so nothing new was sent or charged/)
  assert.equal(host.questions.length, 1)
  assert.equal(host.api.seen.submits, 1)
  assert.equal(host.jobs.length, 1)

  await host.make({ take: 2 })
  assert.equal(host.questions.length, 2)
  assert.equal(host.api.seen.clips, 2)
})

inDsh('gives it back too when the same clip was asked for while the question was open', async (host) => {
  host.api.case.render = 60_000
  host.answers = [async () => {
    host.answers = ['allowed-once']
    await host.make({}, host.exec(undefined, 'session-2'))
    return 'allowed-once'
  }, 'allowed-once']
  const { text } = await host.make()
  assert.match(text, /asked for before and is not over yet/)
  assert.equal(host.questions.length, 2)
  assert.equal(host.api.seen.clips, 1)
})

inDsh('makes a new clip when the one before is over', async (host) => {
  await host.make()
  await host.ended()
  await host.make()
  await host.ended()
  assert.equal(host.questions.length, 2)
  assert.equal(host.api.seen.clips, 2)
  assert.deepEqual(await host.files(), ['clips/a-red-fox-runs-through-fresh-snow-2.mp4', 'clips/a-red-fox-runs-through-fresh-snow.mp4'])
})

inDsh('is found again after dsh was killed while its request was out', async (host) => {
  // The request went out and arrived; dsh died before it could write down the answer.
  const { put } = host.clips.records
  host.clips.records.put = async (record) => (record.state === 'sending' ? put.call(host.clips.records, record) : new Promise(() => {}))
  void host.make()
  await host.until(() => host.api.seen.clips === 1)

  host.clips = host.dsh()
  const listed = await host.get()
  assert.equal(listed.clips[0].state, 'sending')
  const { clips } = await host.get(listed.clips[0].id)
  assert.equal(clips[0].clip, [...host.api.clips.keys()][0])
  await host.ended()
  assert.equal(host.api.seen.clips, 1)
  assert.equal(host.api.seen.keys.length, 1)
  assert.deepEqual(await host.files(), ['clips/a-red-fox-runs-through-fresh-snow.mp4'])
})

inDsh('takes nothing back when a late answer comes for a request a new start sent again and saw through', async (host) => {
  const answer = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers())
  host.api.case.hold = answer.promise
  const turn = new AbortController()
  const first = host.make({}, host.exec(turn.signal))
  await host.until(() => host.api.seen.submits === 1)
  turn.abort()
  await assert.rejects(first, { name: 'AbortError' })

  // dsh starts the plugin again while that request is out, and the new start sends it again after a new yes.
  const old = host.clips
  host.clips = host.dsh()
  host.api.case.hold = undefined
  const [{ id }] = await host.kept()
  await host.get(id)
  await host.ended()
  assert.equal((await host.kept())[0].state, 'saved')

  // The answer to the first request comes now: the same clip, which is saved already.
  const late = [...old.sending.values()]
  answer.resolve()
  await Promise.allSettled(late)
  await host.ended()
  assert.equal(host.api.seen.replays, 1)
  assert.equal((await host.kept())[0].state, 'saved')
  assert.deepEqual(await host.files(), ['clips/a-red-fox-runs-through-fresh-snow.mp4'])
  assert.deepEqual([host.api.seen.keys.length, host.api.seen.clips, host.api.seen.charged], [1, 1, 1])
})

inDsh('is found again after dsh was killed while it was being made', async (host) => {
  host.api.case.render = 60_000
  const { clips: [{ clip }] } = await host.make()
  host.jobs[0].cancel('jobs service disposed')
  await host.ended()
  assert.equal(host.api.seen.cancels, 0)

  host.clips = host.dsh()
  const { text } = await host.get()
  assert.match(text, new RegExp(`${clip} .*is being made.*a message about it comes here by itself`))
  host.api.finish()
  await host.ended()
  assert.equal(host.api.seen.submits, 1)
  assert.equal(host.questions.length, 1)
  assert.deepEqual(await host.files(), ['clips/a-red-fox-runs-through-fresh-snow.mp4'])
})

inDsh('is found again by the same wish, in another conversation, after dsh was killed', async (host) => {
  host.api.case.render = 60_000
  await host.make()
  host.jobs[0].cancel('owner disposed')
  await host.ended()
  host.clips = host.dsh()
  await host.make({}, host.exec(undefined, 'session-2'))
  host.api.finish()
  assert.equal((await host.ended()).status, 'completed')
  assert.equal(host.api.seen.submits, 1)
  assert.equal(host.questions.length, 1)
})

inDsh('keeps its records where only their owner can read them, without the API key', async (host) => {
  const { statSync } = await import('node:fs')
  await host.make()
  await host.ended()
  assert.equal(statSync(host.records).mode & 0o777, 0o700)
  for (const name of readdirSync(host.records)) {
    assert.equal(statSync(path.join(host.records, name)).mode & 0o777, 0o600)
    assert.ok(!readFileSync(path.join(host.records, name), 'utf8').includes(KEY))
  }
})
