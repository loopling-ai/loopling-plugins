// @ts-check
/** What the models take and cost is read from loopling's list, and what they do not take is refused in words. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { pick, priceOf, settle, takes, videoModels } from '../lib/models.js'
import { inBb } from './host.js'

const list = JSON.parse(readFileSync(new URL('./models.json', import.meta.url), 'utf8'))
const models = videoModels(list)
const named = (/** @type {string} */ id) => /** @type {any} */ (models.find((model) => model.id === id))
const wish = { prompt: 'A fox', first: false, last: false, references: 0 }

test('describes a model by what it costs and takes', () => {
  assert.equal(takes(named('happywan')), '480p $0.04/s, 720p $0.08/s; 2 to 45 seconds; 16:9 1:1 9:16 adaptive; a first and a last frame, or up to 50 reference pictures; with or without sound')
  assert.equal(takes(named('test-frames')), '720p $0.1/s, 4k $0.5/s; 3 to 10 seconds; 16:9 9:16 adaptive; a first frame; always with sound')
  assert.equal(takes(named('test-pictures')), '1080p $0.2/s; 6 to 12 seconds; 16:9; up to 1 reference picture; with or without sound')
  assert.match(takes(named('test-closed')), /^takes no new clips right now; /)
  assert.equal(models.length, 5, 'the image model is not one of them')
})

test('finds a model by its id or its name', () => {
  for (const name of ['happywan', 'HappyWan', 'happy wan', 'Happy-Wan']) assert.equal(pick(models, name, '').id, 'happywan')
  assert.throws(() => pick(models, 'pebble', ''), /no video model called pebble\. It has happywan, test-frames, test-pictures or test-low\./)
  assert.throws(() => pick(models, 'test-closed', ''), /Test Closed takes no new clips right now\. Open now: happywan, test-frames, test-pictures or test-low\./)
  assert.throws(() => pick([], undefined, 'happywan'), /takes no new clips right now/)
})

test('fills in what nobody asked for', () => {
  assert.deepEqual(settle(named('happywan'), wish), { seconds: 5, resolution: '480p', ratio: undefined, usd: 0.2 })
  assert.equal(settle(named('test-pictures'), wish).seconds, 6, 'its shortest clip is longer than 5 seconds')
  assert.equal(settle(named('happywan'), { ...wish, resolution: '720P' }).resolution, '720p')
})

test('rounds a price up to the cent, as loopling bills it', () => {
  assert.equal(priceOf(0.0385, 2), 0.08)
  assert.equal(priceOf(0.0385, 5), 0.2)
  assert.equal(priceOf(0.07, 3), 0.21)
  assert.equal(priceOf(0.1, 3), 0.3)
})

for (const [id, more, words] of /** @type {[string, any, RegExp][]} */ ([
  ['happywan', { seconds: 60 }, /HappyWan makes clips of 2 to 45 whole seconds, not 60\./],
  ['happywan', { seconds: 2.5 }, /HappyWan makes clips of 2 to 45 whole seconds, not 2\.5\./],
  ['happywan', { resolution: '4k' }, /HappyWan makes 480p or 720p, not 4k\./],
  ['happywan', { resolution: '1080p' }, /HappyWan takes no new 1080p clips right now\. Open now: 480p or 720p\./],
  ['happywan', { ratio: '2:1' }, /HappyWan makes the aspect ratios 16:9, 1:1, 9:16 or adaptive, not 2:1\./],
  ['happywan', { prompt: ' ' }, /The prompt is empty\./],
  ['happywan', { prompt: 'x'.repeat(2001) }, /The prompt has 2001 characters; HappyWan takes up to 2000\./],
  ['happywan', { last: true }, /A last frame needs a first frame\./],
  ['happywan', { first: true, references: 1 }, /starts from frames or from reference pictures, not from both/],
  ['happywan', { references: 51 }, /HappyWan takes up to 50 reference pictures, not 51\./],
  ['test-frames', { first: true, last: true }, /Test Frames takes a first frame, but no last frame\./],
  ['test-frames', { references: 1 }, /Test Frames takes no reference pictures\./],
  ['test-frames', { sound: false }, /Test Frames always makes sound\./],
  ['test-frames', { ratio: 'adaptive' }, /follows a first frame's shape only when it gets one/],
  ['test-pictures', { first: true }, /Test Pictures takes no first frame; it takes up to 1 reference picture\./],
])) {
  test(`refuses for ${id}: ${JSON.stringify(more).slice(0, 60)}`, () => {
    assert.throws(() => settle(named(id), { ...wish, ...more }), (/** @type {Error} */ cause) => {
      assert.match(cause.message, words)
      assert.match(cause.message, /loopling_models lists what each model takes\. Nothing was sent and nothing was charged\.$/)
      return true
    })
  })
}

inBb('refuses a clip the model cannot make before anything is sent or asked', async (host) => {
  await host.picture('fox.png')
  const { text, failed } = await host.make({ model: 'test-frames', seconds: 30, reference_pictures: ['fox.png'] })
  assert.match(text, /3 to 10 whole seconds, not 30\. Test Frames takes no reference pictures\./)
  assert.equal(failed, true)
  assert.equal(host.questions.length, 0)
  assert.deepEqual([host.api.seen.accounts, host.api.seen.uploads, host.api.seen.submits], [0, 0, 0])
})

inBb('takes empty settings for settings nobody made', async (host) => {
  await host.make({ model: '', resolution: ' ', aspect_ratio: null, first_frame: '', last_frame: '', reference_pictures: ['', ' '], save_as: '' })
  assert.equal(host.questions[0].payload.facts, 'HappyWan · 5 s · 480p · 16:9')
  assert.equal(host.api.seen.submits, 1)
})
