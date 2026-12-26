// @ts-check
/** The person's key and balance, and the one place requests go to. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { inDsh } from './host.js'
import { EMPTY_KEY, KEY } from './standin.js'

inDsh('says where a key comes from when there is none, and sends nothing with it', async (host) => {
  host.key = undefined
  await assert.rejects(host.make(), /no loopling API key yet\. The person makes one at https:\/\/loopling\.ai\/developers\/keys and saves it on dsh's Plugins page/)
  host.key = '   '
  await assert.rejects(host.make(), /no loopling API key yet/)
  assert.equal(host.questions.length, 0)
  assert.deepEqual([host.api.seen.accounts, host.api.seen.submits], [0, 0])
})

inDsh("passes on loopling's words about a key it does not know, without the key", async (host) => {
  host.key = 'lpl_wrong_0123456789'
  await assert.rejects(host.make(), (/** @type {Error} */ cause) => {
    assert.match(cause.message, /The API key is invalid, revoked or expired\. \(\*\*\*\) Nothing was charged\. loopling did not accept the API key saved in dsh\./)
    assert.ok(!cause.message.includes('lpl_wrong'))
    return true
  })
  assert.equal(host.questions.length, 0)
  assert.equal(host.api.seen.submits, 0)
})

inDsh('refuses something that is no key without sending it', async (host) => {
  host.key = 'my key – from the page'
  await assert.rejects(host.make(), (/** @type {Error} */ cause) => {
    assert.match(cause.message, /What dsh has as the loopling API key is not one/)
    assert.ok(!cause.message.includes('from the page'))
    return true
  })
  assert.equal(host.api.log.filter((entry) => entry.what !== 'models').length, 0)
})

inDsh("shows loopling's own words and its top-up link when the balance is too low", async (host) => {
  host.key = EMPTY_KEY
  await assert.rejects(host.make(), /This needs \$0\.20 and the balance is \$0\.00\. Nothing was charged\. Top up: https:\/\/loopling\.ai\/developers\/billing$/)
  assert.match(host.questions[0].reason, /your loopling balance is \$0\.00/)
  assert.deepEqual(await host.kept(), [])
})

inDsh("says that a key's own spending limit is raised on the keys page, and not by a top-up", async (host) => {
  host.api.case.refuse = ['keyLimit']
  await assert.rejects(host.make(), /: This key has reached its spending limit\. Raise it at https:\/\/loopling\.ai\/developers\/keys, or use another key\. Nothing was charged\. A top-up does not lift it\.$/)
  assert.deepEqual(await host.kept(), [])
})

inDsh('reads the key again while a clip is being made', async (host) => {
  host.api.case.render = 60_000
  await host.make()
  host.key = undefined
  assert.match((await host.ended()).result, /no loopling API key yet/)
  host.key = KEY
  host.api.finish()
  assert.equal((await host.get()).clips[0].state, 'saved')
  assert.equal(host.api.seen.submits, 1)
})

inDsh('works out what a model does not take without a key', async (host) => {
  host.key = undefined
  await assert.rejects(host.make({ model: 'test-pictures', first_frame: 'fox.png' }), /Test Pictures takes no first frame; it takes up to 1 reference picture\./)
  assert.equal(host.api.seen.accounts, 0)
})

inDsh('does not follow a request to another address', async (host) => {
  host.api.case.refuse = [307, 307, 307]
  assert.equal((await host.make()).clips[0].state, 'sending')
  assert.equal(host.api.seen.submits, 3)
  assert.equal(host.api.seen.reads, 0, 'nothing arrived there')
})

inDsh('sends only the clip and the word dsh', async (host) => {
  await host.make()
  assert.deepEqual(Object.keys(host.api.seen.bodies[0]).sort(), ['aspect_ratio', 'duration', 'metadata', 'model', 'prompt', 'resolution'])
  assert.deepEqual(host.api.seen.bodies[0].metadata, { client: 'dsh' })
})

test('names one address for its requests, and no price', () => {
  const folder = new URL('../lib/', import.meta.url)
  const sources = readdirSync(folder).map((name) => readFileSync(new URL(name, folder), 'utf8'))
  const all = sources.join('\n')
  assert.equal(all.match(/BASE = '/g)?.length, 1)
  assert.ok(all.includes("export const BASE = 'https://loopling.ai'\n"))
  for (const [address] of all.matchAll(/https?:\/\/[^\s'"`)]+/g)) assert.match(address, /^https:\/\/loopling\.ai(\/developers\/(keys|pricing|billing|usage|\{page\}(\?lang=zh)?))?$/)
  assert.doesNotMatch(all, /\$\d/)
})
