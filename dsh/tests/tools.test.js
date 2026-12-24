// @ts-check
/** The tools as dsh calls them. dsh turns an answer away that does not fit what a tool declared, paid for or not. */
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { inDsh } from './host.js'
import { KEY } from './standin.js'

// dsh brings this package along. All it does to a tool here is to hand it back.
registerHooks({
  resolve: (name, context, next) => (name === '@deepseek-ai/dsh-tools'
    ? { url: 'data:text/javascript,export const defineTool = (tool) => tool', format: 'module', shortCircuit: true }
    : next(name, context)),
})
const { tools } = await import('../lib/tools.js')

/** @typedef {import('./host.js').Host} Host */

/** Checks a value against what a tool declared. */
function fits(/** @type {any} */ schema, /** @type {any} */ value, at = 'the answer') {
  if (schema.type === 'array') {
    assert.ok(Array.isArray(value), at)
    return value.forEach((one, index) => fits(schema.items, one, `${at}[${index}]`))
  }
  if (schema.type !== 'object') {
    assert.equal(typeof value, schema.type, at)
    return assert.ok(!schema.enum || schema.enum.includes(value), `${at} is ${value}`)
  }
  for (const [name, one] of Object.entries(schema.properties)) {
    if (name in value) fits(one, value[name], `${at}.${name}`)
    else assert.ok(!(/** @type {any} */ (one).required), `${at}.${name} is missing`)
  }
  for (const name of Object.keys(value)) assert.ok(name in schema.properties, `${at}.${name} was not declared`)
}

/** Calls a tool, checks the answer the way dsh does, and gives back what the agent and the page get. */
async function call(/** @type {Host} */ host, /** @type {string} */ name, /** @type {any} */ args = {}, /** @type {any} */ exec = host.exec()) {
  const tool = /** @type {any} */ (tools(host.clips).find((one) => one.name === name))
  const value = await tool.execute(args, exec)
  fits(tool.output.schema, value)
  return { value, text: tool.output.render(args, value)[0].text, meta: tool.output.presentationMeta?.(args, value) }
}
const fox = { prompt: 'A red fox runs through fresh snow' }

inDsh('gives dsh three tools', async (host) => {
  assert.deepEqual(tools(host.clips).map((tool) => tool.name), ['loopling_make_clip', 'loopling_get_clip', 'loopling_models'])
})

inDsh('answers in the shape it declared, wherever a clip stands', async (host) => {
  host.answers = ['rejected', 'allowed-once']
  const no = await call(host, 'loopling_make_clip', fox)
  assert.deepEqual(no.value.clips, [])
  assert.deepEqual(no.meta, { loopling: [] })

  host.api.case.queue = 60_000
  const making = await call(host, 'loopling_make_clip', fox)
  assert.equal(making.value.clips[0].state, 'making')
  assert.deepEqual(making.meta, { loopling: [making.value.clips[0].id] })
  assert.match(making.text, /is being made/)
  host.jobs[0].cancel('cancelled by the user')
  await host.ended()
  assert.equal((await call(host, 'loopling_get_clip', { id: making.value.clips[0].id })).value.clips[0].state, 'cancelled')

  host.api.case.queue = 0
  await call(host, 'loopling_make_clip', fox)
  await host.ended()
  const { value: { clips: [saved] } } = await call(host, 'loopling_get_clip')
  assert.equal(saved.state, 'saved')
  assert.equal(saved.charged_usd, 0.2)

  const refused = await call(host, 'loopling_make_clip', { prompt: 'A fox [fail]' })
  await host.ended()
  assert.equal((await call(host, 'loopling_get_clip', { id: refused.value.clips[0].id })).value.clips[0].state, 'failed')

  host.api.case.refuse = [500, 500, 500]
  assert.equal((await call(host, 'loopling_make_clip', { prompt: 'A second fox' })).value.clips[0].state, 'sending')
})

inDsh('answers in that shape too when loopling leaves fields empty', async (host) => {
  Object.assign(host.api.case, { empty: true })
  await call(host, 'loopling_make_clip', fox)
  await host.ended()
  const { value: { clips: [saved], text } } = await call(host, 'loopling_get_clip')
  assert.equal(saved.state, 'saved')
  assert.ok(!('charged_usd' in saved), 'an unknown charge is not a charge of zero')
  assert.doesNotMatch(text, /charged/)
  assert.equal(saved.seconds, 5)
})

inDsh('puts what loopling says into words the agent can pass on, without the key', async (host) => {
  host.key = 'lpl_revoked_0123456789'
  await assert.rejects(call(host, 'loopling_make_clip', fox), (/** @type {any} */ cause) => {
    assert.match(cause.message, /Nothing was charged.*did not accept the API key saved in dsh.*https:\/\/loopling\.ai\/developers\/keys/)
    return !cause.message.includes('lpl_')
  })
  await assert.rejects(call(host, 'loopling_get_clip', { id: 'vgen_made-elsewhere' }), /did not accept the API key saved in dsh/)
  assert.equal((await call(host, 'loopling_models')).value.models[0].usual, true)
  host.key = KEY
})

inDsh('lists the models with what a second costs, and marks the usual one', async (host) => {
  const { value, text } = await call(host, 'loopling_models')
  assert.equal(value.models.filter((/** @type {any} */ model) => model.usual).length, 1)
  assert.match(text, /^- happywan \(HappyWan, used when nobody names a model\): 480p \$0\.04\/s, .*2 to 45 seconds; /m)
  assert.equal(text.split('\n').length, value.models.length)
})

inDsh('makes no clip for a call that comes from no conversation', async (host) => {
  for (const name of ['loopling_make_clip', 'loopling_get_clip']) {
    await assert.rejects(call(host, name, fox, { ...host.exec(), agent: undefined }), /this call came from none/)
  }
  assert.equal(host.api.log.length, 0)
})
