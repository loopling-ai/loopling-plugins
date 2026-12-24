// @ts-check
/** What dsh's browser page reads: where a clip stands, the saved clip, and the account behind the saved key. */
import assert from 'node:assert/strict'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { routes } from '../lib/routes.js'
import { inDsh } from './host.js'
import { EMPTY_KEY, KEY } from './standin.js'

/** @typedef {import('./host.js').Host} Host */

/** One request of the page, as dsh hands it on. */
function read(/** @type {Host} */ host, /** @type {string} */ address, /** @type {RequestInit} */ options = {}) {
  const request = new Request(`http://dsh.example${address}`, options)
  const route = routes(host.clips).find((one) => one.path === new URL(request.url).pathname && one.methods.includes(request.method))
  assert.ok(route, `${request.method} ${address}`)
  return route.fetch(request)
}

/** @returns {Promise<any>} */
const told = async (/** @type {Host} */ host, /** @type {string} */ address) => (await read(host, address)).json()

inDsh('tells the page where a clip stands', async (host) => {
  Object.assign(host.api.case, { render: 60_000, estimate: 125 })
  const { clips: [{ id, clip }] } = await host.make({ seconds: 5 })
  const making = await told(host, `/api/loopling/clip?id=${id}`)
  assert.match(making.progress, /^0:0\d \/ ~2:05$/)
  assert.deepEqual({ ...making, progress: '' }, {
    state: 'making', followed: true, late: false, clip, model: 'HappyWan', seconds: 5, resolution: '480p', prompt: 'A red fox runs through fresh snow', usd: 0.2, progress: '',
  })

  host.clips.close()
  await host.ended()
  host.clips = host.dsh()
  assert.equal((await told(host, `/api/loopling/clip?id=${id}`)).followed, false)

  host.api.finish()
  await host.get()
  const saved = await told(host, `/api/loopling/clip?id=${id}`)
  assert.equal(saved.state, 'saved')
  assert.equal(saved.file, 'clips/a-red-fox-runs-through-fresh-snow.mp4')
  assert.equal(saved.charged, 0.2)
  assert.match(saved.link, /^https:\/\/files\.example\/files\/vgen_/)
  assert.ok(Date.parse(saved.linkEnds) > Date.now())
})

inDsh('gives the page no link that has ended, and nothing for a clip it does not know', async (host) => {
  Object.assign(host.api.case, { linkLasts: -1000 })
  const { clips: [{ id }] } = await host.make()
  await host.ended()
  const saved = await told(host, `/api/loopling/clip?id=${id}`)
  assert.equal(saved.state, 'saved')
  assert.equal(saved.link, undefined)
  await writeFile(path.join(host.folder, 'other.json'), JSON.stringify({ id: '../other', state: 'saved', workspace: host.workspace, file: saved.file }))
  for (const other of ['', '?id=', '?id=no-such-clip', '?id=../other', '?id=../../.credentials', `?id=${encodeURIComponent('/etc/passwd')}`]) {
    assert.equal((await read(host, `/api/loopling/clip${other}`)).status, 404)
    assert.equal((await read(host, `/api/loopling/video${other}`)).status, 404)
  }
})

inDsh('plays the saved clip, whole and in the parts a player asks for', async (host) => {
  const { clips: [{ id }] } = await host.make()
  assert.equal((await read(host, `/api/loopling/video?id=${id}`)).status, 404)
  await host.ended()
  const all = host.api.clip
  const part = (/** @type {string} */ range) => read(host, `/api/loopling/video?id=${id}`, { headers: { range } })

  const whole = await read(host, `/api/loopling/video?id=${id}`)
  assert.equal(whole.status, 200)
  assert.equal(whole.headers.get('content-type'), 'video/mp4')
  assert.equal(whole.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(whole.headers.get('content-length'), String(all.length))
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), all)

  const head = await read(host, `/api/loopling/video?id=${id}`, { method: 'HEAD' })
  assert.equal(head.headers.get('content-length'), String(all.length))
  assert.equal((await head.arrayBuffer()).byteLength, 0)

  for (const [range, first, last] of /** @type {[string, number, number][]} */ ([
    ['bytes=0-99', 0, 99],
    ['bytes=100-', 100, all.length - 1],
    ['bytes=-100', all.length - 100, all.length - 1],
    ['bytes=0-999999', 0, all.length - 1],
  ])) {
    const some = await part(range)
    assert.equal(some.status, 206, range)
    assert.equal(some.headers.get('content-range'), `bytes ${first}-${last}/${all.length}`)
    assert.deepEqual(Buffer.from(await some.arrayBuffer()), all.subarray(first, last + 1))
  }
  const beyond = await part(`bytes=${all.length}-`)
  assert.equal(beyond.status, 416)
  assert.equal(beyond.headers.get('content-range'), `bytes */${all.length}`)
})

inDsh('plays nothing but that file, from inside its workspace', async (host) => {
  const { clips: [{ id }] } = await host.make({ save_as: 'fox.mp4' })
  await host.ended()
  const file = path.join(host.workspace, 'fox.mp4')
  const status = async () => (await read(host, `/api/loopling/video?id=${id}`)).status
  assert.equal(await status(), 200)

  await rename(file, path.join(host.folder, 'elsewhere.mp4'))
  assert.equal(await status(), 404)
  await host.link('fox.mp4', path.join(host.folder, 'elsewhere.mp4'))
  assert.equal(await status(), 404, 'a link that leads out of the workspace')
  await unlink(file)
  await mkdir(file)
  assert.equal(await status(), 404, 'a folder of that name')
})

inDsh('says on the settings page what the saved key is good for', async (host) => {
  const account = async () => (await told(host, '/api/loopling/settings')).account
  host.key = undefined
  assert.deepEqual(await account(), { state: 'none' })
  host.key = 'lpl_revoked_0123456789'
  assert.deepEqual(await account(), { state: 'refused' })
  host.key = EMPTY_KEY
  assert.deepEqual(await account(), { state: 'works', name: 'stand-in', usd: 0 })
  host.key = KEY
  assert.deepEqual(await account(), { state: 'works', name: 'stand-in', usd: 25 })

  host.key = undefined
  const { models } = await told(host, '/api/loopling/settings')
  assert.ok(models.length > 1)
  assert.deepEqual(models.filter((/** @type {any} */ model) => model.usual).map((/** @type {any} */ model) => model.id), ['happywan'])
})

inDsh('says so when loopling cannot be asked about the key', async (host) => {
  await host.api.close()
  const { account, models } = await told(host, '/api/loopling/settings')
  assert.equal(account.state, 'unknown')
  assert.match(account.why, /loopling/)
  assert.deepEqual(models, [])
})

inDsh('never gives the page the key', async (host) => {
  const { clips: [{ id }] } = await host.make()
  await host.ended()
  await writeFile(path.join(host.workspace, 'other.txt'), KEY)
  for (const address of ['/api/loopling/settings', `/api/loopling/clip?id=${id}`, `/api/loopling/video?id=${id}`, '/api/loopling/video?id=other.txt']) {
    assert.ok(!(await (await read(host, address)).text()).includes('lpl_'), address)
  }
  host.key = 'lpl_revoked_0123456789'
  assert.ok(!(await (await read(host, '/api/loopling/settings')).text()).includes('lpl_'))
})
