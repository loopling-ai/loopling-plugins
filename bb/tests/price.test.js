// @ts-check
/** The person says yes to a price before anything is spent. */
import assert from 'node:assert/strict'
import { inBb, NO, YES } from './host.js'
import { EMPTY_KEY, KEY } from './standin.js'

inBb('asks with price, prompt, model, length and size, and spends after a yes', async (host) => {
  const { text } = await host.make({ seconds: 5, resolution: '720p', aspect_ratio: '9:16' })
  assert.match(text, /is saved as clips\/a-red-fox-runs-through-fresh-snow\.mp4\. \$0\.40 was charged/)
  const [asked] = host.questions
  assert.equal(asked.threadId, 'thread-1')
  assert.equal(asked.rendererId, 'price')
  assert.equal(asked.title, 'Make this clip for $0.40?')
  const { id, ...shown } = asked.payload
  assert.match(id, /^[-\da-f]{36}$/)
  assert.deepEqual(shown, { price: '$0.40', prompt: 'A red fox runs through fresh snow', facts: 'HappyWan · 5 s · 720p · 9:16', notes: '' })
  assert.deepEqual(asked.row, { detail: 'HappyWan · 5 s · 720p · 9:16\n\nA red fox runs through fresh snow' })
  assert.deepEqual(host.api.seen.bodies, [{
    model: 'happywan', prompt: 'A red fox runs through fresh snow', duration: 5, resolution: '720p', aspect_ratio: '9:16', metadata: { client: 'bb' },
  }])
})

inBb('sends nothing before the answer', async (host) => {
  await host.picture('fox.png')
  host.answers = [() => {
    assert.equal(host.api.seen.submits + host.api.seen.uploads, 0)
    return YES
  }]
  await host.make({ first_frame: 'fox.png' })
  assert.equal(host.api.seen.submits, 1)
  assert.equal(host.api.seen.bodies[0].first_frame_url, [...host.api.uploads.keys()][0])
  assert.equal(host.questions[0].payload.facts, 'HappyWan · 5 s · 480p · 1 picture')
})

for (const [how, answer, words] of /** @type {[string, any, RegExp][]} */ ([
  ['a no', NO, /The person said no to \$0\.20 for this clip\. .* Nothing was sent and nothing was charged\./],
  ["a yes that was not pressed on bb's page", { outcome: 'submitted', value: { yes: true } }, /did not come from the button in the form on bb's page, so it is not the person's yes to \$0\.20\./],
  ['a day without an answer', { outcome: 'cancelled', reason: 'timeout' }, /Nobody said within a day whether to spend \$0\.20/],
  ['a question taken back', { outcome: 'cancelled', reason: 'server-restarted' }, /was taken back before an answer/],
])) {
  inBb(`spends nothing after ${how}`, async (host) => {
    await host.picture('fox.png')
    host.answers = [answer]
    const { text, failed } = await host.make({ first_frame: 'fox.png' })
    assert.match(text, words)
    assert.equal(failed, false, 'bb would drop an answer marked as an error when the agent is not at work')
    assert.equal(host.api.seen.submits + host.api.seen.uploads, 0)
    assert.deepEqual(await host.kept(), [])
  })
}

inBb('takes the button for a yes only while its question is open, and only for that question', async (host) => {
  const { pressedYes } = host.plugin.rpc.handlers
  host.answers = [NO, () => {
    pressedYes({ id: host.questions[0].payload.id })
    pressedYes({ id: 'nobody-asked-this' })
    return { ...YES }
  }]
  await host.make()
  assert.match((await host.make()).text, /is not the person's yes/)
  assert.equal(host.questions[1].row.title, "No yes to $0.20 from bb's page")
  assert.equal(host.api.seen.submits, 0)
})

inBb('spends nothing when the thread is stopped at the question', async (host) => {
  /** @type {any} */
  let call
  host.answers = [() => call.stop('thread-stopped')]
  call = host.make()
  await assert.rejects(call, (cause) => cause === 'thread-stopped')
  assert.equal(host.api.seen.submits, 0)
  assert.deepEqual(await host.kept(), [])
})

inBb('asks again when the price went up while the question was open, and not when it went down', async (host) => {
  const rates = host.api.models[0].pricing.usd_payg_per_second
  const to = (/** @type {number} */ rate, /** @type {any} */ answer) => () => {
    rates['480p'] = rate
    return answer
  }
  host.answers = [to(0.1, YES), to(0.02, YES)]
  await host.make({ resolution: '480p' })
  assert.deepEqual(host.questions.map((asked) => asked.title), ['Make this clip for $0.20?', 'Make this clip for $0.50?'])
  assert.equal(host.api.seen.submits, 1)
  assert.equal((await host.kept())[0].charged, 0.1)
})

inBb("asks for the account's own price", async (host) => {
  host.api.accounts[KEY].tier = 'large'
  assert.match((await host.make({ resolution: '720p' })).text, /\$0\.30 was charged/)
  assert.equal(host.questions[0].payload.price, '$0.30')
})

inBb('says what else bears on the answer: pictures, no sound, a low balance, another clip, the same clip', async (host) => {
  await host.picture('fox.png')
  await host.make({ first_frame: 'fox.png', sound: false })
  host.api.case.render = 60_000
  void host.make({ prompt: 'Another one' })
  await host.until(() => host.making().length)
  host.api.accounts[KEY].usd = 0.05
  host.answers = [NO]
  await host.make({ first_frame: 'fox.png', sound: false })
  assert.equal(host.questions[2].payload.facts, 'HappyWan · 5 s · 480p · 1 picture · no sound')
  assert.equal(host.questions[2].payload.notes, 'Your loopling balance is $0.05. 1 other clip is still being made here. The same clip was saved before as clips/a-red-fox-runs-through-fresh-snow.mp4.')
})

inBb("says that a key's own spending limit is raised on the keys page, and not by a top-up", async (host) => {
  host.api.case.refuse = ['keyLimit']
  const { text, failed } = await host.make()
  assert.equal(text, 'This key has reached its spending limit. Raise it at https://loopling.ai/developers/keys, or use another key. Nothing was charged. A top-up does not lift it.')
  assert.equal(failed, false)
  assert.deepEqual(await host.kept(), [])
})

inBb("passes on loopling's own words and its link when the account is empty", async (host) => {
  host.settings.apiKey = EMPTY_KEY
  const { text, failed } = await host.make()
  assert.equal(text, 'This needs $0.20 and the balance is $0.00. Nothing was charged. Top up: https://loopling.ai/developers/billing')
  assert.equal(failed, false)
  assert.equal(host.questions[0].payload.notes, 'Your loopling balance is $0.00.')
  assert.deepEqual(await host.kept(), [])
})

for (const [what, args, words] of /** @type {[string, any, RegExp][]} */ ([
  ['a length its model does not make', { seconds: 90 }, /makes clips of 2 to 45 whole seconds, not 90/],
  ['a size its model does not make', { resolution: '8k' }, /not 8k/],
  ['a model nobody has', { model: 'nothing-1' }, /has no video model called nothing-1/],
  ['a picture that is not there', { first_frame: 'none.png' }, /There is no picture at none\.png/],
  ['a file to save that is no MP4', { save_as: 'fox.mov' }, /end fox\.mov in \.mp4/],
])) {
  inBb(`refuses ${what} before any question`, async (host) => {
    const { text, failed } = await host.make(args)
    assert.match(text, words)
    assert.equal(failed, true)
    assert.equal(host.questions.length, 0)
    assert.equal(host.api.seen.submits + host.api.seen.uploads, 0)
  })
}

inBb('says where a key is made and saved when there is none, and that another one is needed when it is refused', async (host) => {
  host.settings.apiKey = ''
  const none = await host.make()
  assert.match(none.text, /bb has no loopling API key yet\. .*https:\/\/loopling\.ai\/developers\/keys .*bb's settings, under Installed plugins, loopling/)
  host.settings.apiKey = 'two words'
  assert.match((await host.make()).text, /is not one/)
  host.settings.apiKey = 'lpl_revoked_1234'
  const refused = await host.make()
  assert.match(refused.text, /The API key is invalid, revoked or expired\. \(\*\*\*\) Nothing was charged\. loopling did not accept the API key saved in bb\./)
  assert.ok(![none, refused].some(({ text }) => text.includes('lpl_revoked_1234')))
  assert.equal(host.questions.length, 0)
})
