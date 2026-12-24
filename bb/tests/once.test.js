// @ts-check
/** One paid request per clip, whatever breaks off in between. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { chmod, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { inBb, NO, YES } from './host.js'
import { KEY, OTHER_KEY } from './standin.js'

inBb('writes a clip down, with the key of its request, before the request goes out', async (host) => {
  /** @type {any[]} */
  const kept = []
  host.api.onSubmit = () => {
    for (const name of readdirSync(path.join(host.records, 'clips'))) kept.push(JSON.parse(readFileSync(path.join(host.records, 'clips', name), 'utf8')))
  }
  await host.make()
  assert.equal(kept.length, 1)
  assert.equal(kept[0].state, 'sending')
  assert.deepEqual(host.api.seen.keys, [kept[0].id])
  assert.deepEqual(JSON.parse(kept[0].body), host.api.seen.bodies[0])
})

inBb('sends nothing when it cannot be written down', async (host) => {
  await mkdir(host.records)
  await chmod(host.records, 0o500)
  const { text } = await host.make()
  assert.match(text, /EACCES/)
  assert.equal(host.api.seen.submits, 0)
})

for (const [name, trouble] of /** @type {[string, (number | string)[]][]} */ ([
  ['409', [409]],
  ['500', [500]],
  ['a page of something in between', ['page']],
  ['no answer at all, twice', ['drop', 'drop']],
])) {
  inBb(`sends the same request again after ${name}`, async (host) => {
    host.api.case.refuse = [...trouble]
    assert.match((await host.make()).text, /is saved as/)
    const { submits, keys, bodies, clips } = host.api.seen
    assert.deepEqual([submits, keys.length, clips], [trouble.length + 1, 1, 1])
    for (const body of bodies) assert.deepEqual(body, bodies[0])
    assert.equal(host.questions.length, 1)
  })
}

inBb('gets the same clip back when the answer to its request was lost', async (host) => {
  host.api.case.lose = 2
  assert.match((await host.make()).text, /is saved as/)
  const { submits, clips, charged } = host.api.seen
  assert.deepEqual([submits, clips, charged], [3, 1, 1])
})

for (const [status, words] of /** @type {[number, RegExp][]} */ ([
  [429, /Too many requests\. Nothing was charged\. Try again in 7 seconds\./],
  [503, /The model is busy right now\. Nothing was charged\. Try again in 7 seconds\./],
  [422, /The content check refused the prompt\. Nothing was charged\./],
  [400, /model isn't a listed ID\. Nothing was charged\./],
])) {
  inBb(`takes a ${status} for the end, and forgets the clip`, async (host) => {
    host.api.case.refuse = [status]
    const { text, failed } = await host.make()
    assert.match(text, words)
    assert.equal(failed, false)
    assert.equal(host.api.seen.submits, 1)
    assert.deepEqual(await host.kept(), [])
  })
}

inBb('keeps a clip nobody confirmed, and sends the same request again after a new yes', async (host) => {
  host.api.case.lose = 3
  const { text } = await host.make()
  assert.match(text, /no clear answer \(loopling could not be reached \(\w+\)\), so nobody can say yet/)
  assert.doesNotMatch(text, /[Nn]othing was charged/)
  const [{ id, state }] = await host.kept()
  assert.equal(state, 'sending')

  await host.get()
  assert.equal(host.questions.length, 1, 'asking where clips stand asks nothing about money')

  host.answers = [NO]
  assert.match((await host.get(id)).text, /said no/)
  assert.equal(host.questions[1].title, 'Send the request for this clip again, for $0.20?')
  assert.equal(host.questions[1].payload.notes, 'The first try got no clear answer. One clip is never charged twice.')
  assert.equal(host.api.seen.submits, 3)
  assert.equal((await host.kept())[0].state, 'sending')

  host.answers = [YES]
  assert.match((await host.get(id)).text, /is saved as/)
  const { keys, clips, charged } = host.api.seen
  assert.deepEqual([keys, clips, charged], [[id], 1, 1])
})

inBb('asks for the same request again with the same key, even when it comes as a new wish', async (host) => {
  host.api.case.lose = 3
  await host.make()
  await host.make()
  assert.match(host.questions[1].title, /^Send the request for this clip again/)
  assert.deepEqual([host.api.seen.keys.length, host.api.seen.clips], [1, 1])
})

inBb('does not send an unconfirmed clip again with another API key', async (host) => {
  host.api.case.lose = 3
  await host.make()
  host.settings.apiKey = OTHER_KEY
  const { text, failed } = await host.get((await host.kept())[0].id)
  assert.match(text, /asked for with another API key/)
  assert.equal(failed, true)
  assert.deepEqual([host.api.seen.submits, host.questions.length], [3, 1])
})

inBb('knows which refusals settle an unconfirmed request and which say nothing about it', async (host) => {
  host.api.case.refuse = ['drop', 'drop', 'drop']
  await host.make()
  const [{ id }] = await host.kept()
  Object.assign(host.api.case, { refuse: [400, 429, 503], wait: 0 })
  assert.match((await host.get(id)).text, /no clear answer/)
  assert.equal(host.api.seen.submits, 6)
  host.api.accounts[KEY].usd = 0
  assert.match((await host.get(id)).text, /This needs \$0\.20 and the balance is \$0\.00\. Nothing was charged\./)
  assert.deepEqual(await host.kept(), [])
})

inBb('gives back the clip that is being made when the same one is asked for again', async (host) => {
  host.api.case.render = 60_000
  const first = host.make()
  await host.until(() => host.making().length)
  const { text, failed } = await host.make()
  assert.match(text, /asked for before and was not over yet, so nothing new was sent or charged\.\nClip vgen_[-\w]+ .* Another call follows it/)
  assert.equal(failed, false)
  host.api.finish()
  assert.match((await first).text, /is saved as/)
  assert.deepEqual([host.questions.length, host.api.seen.submits], [1, 1])
})

inBb('gives it back too when the same clip was asked for while the question was open', async (host) => {
  host.api.case.render = 200
  host.answers = [async () => {
    void host.make({}, 'thread-2')
    await host.until(() => host.making('thread-2').length)
    return YES
  }, YES]
  assert.match((await host.make()).text, /asked for before/)
  assert.deepEqual([host.questions.length, host.api.seen.clips], [2, 1])
})

for (const [how, again] of /** @type {[string, (host: import('./host.js').Host) => Promise<any>][]} */ ([
  ['loopling_get_clip', (host) => host.get()],
  ['the same wish, as bb tells an agent to do', (host) => host.make()],
])) {
  inBb(`picks up a clip after bb was stopped while it was made: ${how}`, async (host) => {
    host.api.case.render = 60_000
    const cut = host.make()
    await host.until(() => host.making().length)
    host.stop()
    await assert.rejects(cut, (cause) => cause === 'plugin-disposed')
    assert.equal(host.api.seen.cancels, 0, 'nobody changed their mind')

    host.start()
    host.api.finish()
    assert.match((await again(host)).text, /is saved as .*\$0\.20 was charged/)
    const { submits, clips, charged } = host.api.seen
    assert.deepEqual([submits, clips, charged, host.questions.length], [1, 1, 1, 1])
  })
}

inBb('picks up a request whose answer nobody was there to hear, and its late answer takes nothing back', async (host) => {
  const answer = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers())
  host.api.case.hold = answer.promise
  const cut = host.make()
  await host.until(() => host.api.seen.submits === 1)
  host.stop()
  await assert.rejects(cut)
  host.start()
  host.api.case.hold = undefined
  const [{ id, state }] = await host.kept()
  assert.equal(state, 'sending')
  assert.match((await host.get(id)).text, /is saved as/)
  assert.deepEqual([host.api.seen.keys, host.api.seen.clips], [[id], 1])

  // The answer to the first request comes now, from the plugin bb stopped: the same clip, which is saved already.
  answer.resolve()
  await host.until(() => host.api.seen.replays === 1)
  await sleep(200)
  assert.equal((await host.kept())[0].state, 'saved')
  assert.match((await host.get(id)).text, /is saved as/)
  assert.deepEqual(await host.files(), ['clips/a-red-fox-runs-through-fresh-snow.mp4'])
  assert.equal(host.api.seen.charged, 1)
})
