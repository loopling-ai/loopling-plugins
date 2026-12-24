// @ts-check
/** The person says yes to a price before anything is spent. */
import assert from 'node:assert/strict'
import { inDsh } from './host.js'
import { KEY } from './standin.js'

inDsh('asks with model, length, size and price, in English and Chinese, and spends after a yes', async (host) => {
  await host.make({ seconds: 5, resolution: '720p', aspect_ratio: '9:16' })
  const [asked] = host.questions
  assert.equal(asked.way, 'approval')
  assert.equal(asked.toolName, 'loopling_make_clip')
  assert.equal(asked.callId, 'call-1')
  assert.deepEqual(asked.displayReason, {
    en: 'Make this clip for $0.40? HappyWan · 5 s · 720p · 9:16',
    zh: '生成这段视频，费用 $0.40？HappyWan · 5 秒 · 720p · 9:16',
  })
  assert.equal(host.api.seen.submits, 1)
  assert.deepEqual(host.api.seen.bodies[0], {
    model: 'happywan', prompt: 'A red fox runs through fresh snow', duration: 5, resolution: '720p', aspect_ratio: '9:16', metadata: { client: 'dsh' },
  })
})

inDsh('sends nothing before the answer', async (host) => {
  await host.picture('fox.png')
  host.answers = [() => {
    assert.equal(host.api.seen.submits, 0)
    assert.equal(host.api.seen.uploads, 0)
    return 'allowed-once'
  }]
  await host.make({ first_frame: 'fox.png' })
  assert.equal(host.api.seen.submits, 1)
})

inDsh('spends nothing after a no', async (host) => {
  await host.picture('fox.png')
  host.answers = ['rejected']
  const { clips, text } = await host.make({ first_frame: 'fox.png' })
  assert.deepEqual(clips, [])
  assert.match(text, /said no to \$0\.20 .* nothing was charged/)
  assert.equal(host.api.seen.submits, 0)
  assert.equal(host.api.seen.uploads, 0)
  assert.deepEqual(await host.kept(), [])
})

inDsh('spends nothing when nobody can answer', async (host) => {
  host.answers = ['unavailable']
  assert.match((await host.make()).text, /has nobody here to ask/)
  delete host.services.approval
  delete host.services.userQuestions
  assert.match((await host.make()).text, /has nobody here to ask/)
  assert.equal(host.api.seen.submits, 0)
})

inDsh('spends nothing when the turn is stopped at the question', async (host) => {
  const turn = new AbortController()
  host.answers = [() => {
    turn.abort()
    return 'cancelled'
  }]
  await assert.rejects(host.make({}, host.exec(turn.signal)), { name: 'AbortError' })
  assert.equal(host.api.seen.submits, 0)
  assert.deepEqual(await host.kept(), [])
})

inDsh('spends nothing when the turn is stopped between the yes and the request', async (host) => {
  const turn = new AbortController()
  await host.picture('fox.png')
  host.answers = [() => {
    setTimeout(() => turn.abort(), 1)
    return 'allowed-once'
  }]
  const { put } = host.clips.records
  host.clips.records.put = async (record) => {
    await host.until(() => turn.signal.aborted)
    return put.call(host.clips.records, record)
  }
  await assert.rejects(host.make({}, host.exec(turn.signal)), { name: 'AbortError' })
  assert.equal(host.api.seen.submits, 0)
  assert.deepEqual(await host.kept(), [])
})

inDsh('still asks, as a plain question, when approvals are switched off', async (host) => {
  host.services.approval.config.policy = 'never'
  await host.make()
  const [asked] = host.questions
  assert.equal(asked.way, 'question')
  const [{ question, detail, options, intent }] = asked.questions
  assert.equal(question, 'Make this clip for $0.20?')
  assert.equal(detail, 'HappyWan · 5 s · 480p · 16:9')
  assert.deepEqual(options, [{ label: 'Allow' }, { label: 'Reject' }])
  assert.equal(intent.kind, 'approval')
  assert.equal(intent.display.question.zh, '生成这段视频，费用 $0.20？')
  assert.equal(host.api.seen.submits, 1)
})

inDsh('does so too when only this conversation has them switched off', async (host) => {
  host.services.approval.overrideOf = () => 'never'
  host.answers = ['rejected']
  assert.match((await host.make()).text, /said no/)
  assert.equal(host.questions[0].way, 'question')
  assert.equal(host.api.seen.submits, 0)
})

inDsh('takes only the button for a yes, and passes on what the person wrote', async (host) => {
  host.services.approval.config.policy = 'never'
  host.answers = [{ selected: ['Allow'], custom: 'yes, but make it night' }]
  assert.match((await host.make()).text, /^The person did not press the button for a yes to \$0\.20\. They wrote: "yes, but make it night"\. Do what that asks; a clip needs loopling_make_clip again, and their yes on the button\. Nothing was sent and nothing was charged\.$/)
  host.answers = [{ selected: [], custom: '' }]
  assert.match((await host.make()).text, /said no/)
  assert.equal(host.api.seen.submits, 0)
})

inDsh('takes no approval for a yes where dsh does not show its words, as over ACP', async (host) => {
  delete host.services.connection
  host.answers = [Object.assign(new Error('no answerer'), { code: 'NO_PROVIDER' }), 'allowed-once']
  assert.match((await host.make()).text, /has nobody here to ask/)
  assert.equal(host.api.seen.submits, 0)
  await host.make()
  assert.deepEqual(host.questions.map((asked) => asked.way), ['question', 'question'])
  assert.equal(host.api.seen.submits, 1)
})

for (const [code, words] of [['NO_PROVIDER', /nobody here/], ['DELEGATED_CALLER', /nobody here/], ['ASK_CANCELLED', /said no/]]) {
  inDsh(`spends nothing when the plain question ends with ${code}`, async (host) => {
    host.services.approval.config.policy = 'never'
    host.answers = [Object.assign(new Error('no'), { code })]
    assert.match((await host.make()).text, /** @type {RegExp} */ (words))
    assert.equal(host.api.seen.submits, 0)
  })
}

inDsh('asks again when the price went up while the question was open', async (host) => {
  const rates = host.api.models[0].pricing.volume_tiers[0].usd_payg_per_second
  host.answers = [() => {
    host.api.models[0].pricing.usd_payg_per_second['480p'] = 0.1
    rates['480p'] = 0.1
    return 'allowed-once'
  }, 'rejected']
  assert.match((await host.make({ resolution: '480p' })).text, /said no to \$0\.50/)
  assert.deepEqual(host.questions.map((asked) => asked.reason.slice(0, 25)), ['Make this clip for $0.20?', 'Make this clip for $0.50?'])
  assert.equal(host.api.seen.submits, 0)
})

inDsh('goes on without a second question when the price went down', async (host) => {
  host.answers = [() => {
    host.api.models[0].pricing.usd_payg_per_second['480p'] = 0.02
    return 'allowed-once'
  }]
  await host.make()
  assert.equal(host.questions.length, 1)
  assert.equal(host.api.seen.submits, 1)
})

inDsh("asks for the account's own price", async (host) => {
  host.api.accounts[KEY].tier = 'large'
  await host.make({ resolution: '720p' })
  assert.match(host.questions[0].reason, /for \$0\.30\?/)
  await host.ended()
  assert.equal((await host.kept())[0].charged, 0.3)
})

inDsh('says what else bears on the answer: pictures, no sound, a low balance, another clip being made', async (host) => {
  await host.picture('fox.png')
  host.api.case.render = 60_000
  await host.make({ prompt: 'The first one' })
  host.api.accounts[KEY].usd = 0.05
  host.answers = ['rejected']
  await host.make({ first_frame: 'fox.png', sound: false })
  assert.deepEqual(host.questions[1].displayReason, {
    en: 'Make this clip for $0.20? HappyWan · 5 s · 480p · 1 picture · no sound · your loopling balance is $0.05 · 1 other clip is still being made here',
    zh: '生成这段视频，费用 $0.20？HappyWan · 5 秒 · 480p · 1 张图片 · 无声 · 你的 loopling 余额为 $0.05 · 这里还有 1 段视频正在生成',
  })
})

inDsh('says so when the very same clip was saved before', async (host) => {
  await host.make()
  await host.ended()
  host.answers = ['rejected', 'rejected']
  await host.make()
  assert.deepEqual(host.questions[1].displayReason, {
    en: 'Make this clip for $0.20? HappyWan · 5 s · 480p · 16:9 · the same clip was saved before as clips/a-red-fox-runs-through-fresh-snow.mp4',
    zh: '生成这段视频，费用 $0.20？HappyWan · 5 秒 · 480p · 16:9 · 同样的视频之前已保存为 clips/a-red-fox-runs-through-fresh-snow.mp4',
  })
  await host.make({ seconds: 6 })
  assert.doesNotMatch(host.questions[2].reason, /saved before/)
})

inDsh('takes a low-priced default, and the lowest-priced open model when the usual one is closed', async (host) => {
  host.answers = ['rejected']
  await host.make()
  host.usual = 'test-closed'
  await host.make()
  host.usual = 'a name nobody has'
  await host.make()
  assert.deepEqual(host.questions.map((asked) => asked.reason), [
    'Make this clip for $0.20? HappyWan · 5 s · 480p · 16:9',
    'Make this clip for $0.05? Test Low · 5 s · 480p · 16:9',
    'Make this clip for $0.05? Test Low · 5 s · 480p · 16:9',
  ])
})
