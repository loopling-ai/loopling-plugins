// @ts-check
/** The plugin as bb loads it: its tools, its settings, the calls from its page, and what it says about itself. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { inBb } from './host.js'
import { KEY } from './standin.js'

const TOOLS = ['loopling_make_clip', 'loopling_get_clip', 'loopling_models']

inBb('gives bb three tools, and keeps the key a secret setting', async (host) => {
  const { tools, declared } = host.plugin
  assert.deepEqual([...tools.keys()], TOOLS)
  for (const { parameters, presentation } of tools.values()) {
    assert.equal(parameters.additionalProperties, false)
    for (const label of Object.values(presentation.label)) assert.ok(label.length <= 80)
  }
  assert.equal(declared.apiKey.secret, true)
  assert.equal(declared.apiKey.default, undefined)
})

for (const [what, args, words] of /** @type {[string, any, RegExp][]} */ ([
  ['nothing', undefined, /^prompt is missing\. Nothing was sent and nothing was charged\.$/],
  ['a field it does not have', { prompt: 'A fox', length: 5 }, /There is no field length\./],
  ['a length in words', { prompt: 'A fox', seconds: '5' }, /seconds has to be a whole number\./],
  ['one picture instead of a list', { prompt: 'A fox', reference_pictures: 'fox.png' }, /reference_pictures has to be a list of texts\./],
  ['no true or false', { prompt: 'A fox', sound: 'no', model: 7 }, /sound has to be true or false\. model has to be a text\./],
])) {
  inBb(`says what a call lacks when it gets ${what}`, async (host) => {
    const { text, failed } = await host.call('loopling_make_clip', args)
    assert.match(text, words)
    assert.equal(failed, true)
    assert.equal(host.api.log.length, 0)
  })
}

inBb('lists the models with what a second costs, with and without a key', async (host) => {
  const { text } = await host.call('loopling_models', {})
  assert.match(text, /^- happywan \(HappyWan, used when nobody names a model\): 480p \$0\.04\/s, 720p \$0\.08\/s; 2 to 45 seconds; /)
  assert.equal(text.split('\n').length, 5)
  host.settings.apiKey = ''
  assert.equal((await host.call('loopling_models', {})).text, text)
  host.api.accounts[KEY].tier = 'large'
  host.settings.apiKey = KEY
  assert.match((await host.call('loopling_models', {})).text, /720p \$0\.06\/s/)
})

inBb('shows the page only what it asks for, in shapes bb can check', async (host) => {
  const { contract } = host.plugin.rpc
  const fits = (/** @type {any} */ schema, /** @type {any} */ value) => !('issues' in schema['~standard'].validate(value))
  assert.ok(fits(contract.making.input, { threadId: 'thread-1' }) && fits(contract.making.output, host.making()))
  for (const { input, output } of [contract.takeBack, contract.pressedYes]) assert.ok(fits(input, { id: 'x' }) && fits(output, null) && !fits(output, 'x'))
  for (const wrong of [null, {}, { threadId: 1 }]) assert.ok(!fits(contract.making.input, wrong) && !fits(contract.takeBack.input, wrong))
  await host.plugin.rpc.handlers.takeBack({ id: 'nobody-has-this' })
  assert.equal(host.api.log.length, 0)
})

inBb('sends only the clip and the word bb, and shows the key to nobody', async (host) => {
  const answers = [await host.make(), await host.get(), await host.call('loopling_models', {})]
  assert.deepEqual(Object.keys(host.api.seen.bodies[0]).sort(), ['aspect_ratio', 'duration', 'metadata', 'model', 'prompt', 'resolution'])
  assert.ok(!JSON.stringify([answers, host.questions, host.news, await host.kept()]).includes(KEY))
  assert.equal(host.api.seen.keyAtFiles, false)
})

test('names one address for its requests, and no price', () => {
  const folder = new URL('../lib/', import.meta.url)
  const files = [...readdirSync(folder).map((name) => new URL(name, folder)), new URL('../server.js', import.meta.url), new URL('../app.jsx', import.meta.url)]
  const all = files.map((file) => readFileSync(file, 'utf8')).join('\n')
  assert.equal(all.match(/BASE = '/g)?.length, 1)
  assert.ok(all.includes("export const BASE = 'https://loopling.ai'\n"))
  for (const [address] of all.matchAll(/https?:\/\/[^\s'"`)]+/g)) assert.match(address, /^https:\/\/loopling\.ai(\/developers\/(keys|pricing|billing|usage))?$/)
  assert.doesNotMatch(all, /\$\d/)
})
