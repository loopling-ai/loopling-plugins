// @ts-check
/**
 * One clip, from the wish to the file. Everything is checked before the person is asked; one request goes out after
 * their yes; then the call goes on until the clip is saved, and bb brings its result to the agent as a message. The
 * clip's record is on the disk before the request leaves, so whatever breaks off in between can be picked up again, and
 * no clip is paid for twice.
 */
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import * as api from './api.js'
import { Consent } from './consent.js'
import { linkOf, short } from './files.js'
import { Folder, MAX_FILE_BYTES } from './folder.js'
import { pick, priceOf, Refusal, settle, takes, usualOf, videoModels } from './models.js'
import { isOver, Records } from './records.js'
import { noneLeft, problem, unpaid, words } from './words.js'

/** @typedef {import('@get-bb/plugin-sdk').BbPluginApi} Bb */
/** @typedef {import('./records.js').ClipRecord} ClipRecord */
/** @typedef {{ threadId: string, signal: AbortSignal, asked?: boolean }} Call one call of a tool; asked: the person was */
/** @typedef {{ apiKey?: string, model: string, folder: string }} Settings */
/**
 * What follows a clip until it is saved: a call, which tells its conversation about it, or the plugin alone.
 * @typedef {{ record: ClipRecord, threadId: string, tells: boolean, late: boolean }} Follower
 */

/**
 * What the agent hands to loopling_make_clip.
 * @typedef {object} Asked
 * @property {string} prompt
 * @property {string} [model]
 * @property {number} [seconds]
 * @property {string} [resolution]
 * @property {string} [aspect_ratio]
 * @property {string} [first_frame]
 * @property {string} [last_frame]
 * @property {string[]} [reference_pictures]
 * @property {boolean} [sound]
 * @property {string} [save_as]
 */

/** Waits, in milliseconds. */
export const PACE = {
  /** Between two looks at a clip. One that takes long is looked at less often. */
  poll: 5_000,
  /** Before a request that got no clear answer goes out again. */
  again: [3_000, 8_000],
  /** Before a download that broke off is tried again. */
  fetch: [2_000, 5_000],
  /** How long past its deadline a clip is still asked about. */
  grace: 60_000,
}

const HOUR_MS = 3_600_000
const WEEK_MS = 7 * 24 * HOUR_MS
/** What bb says when a conversation is stopped or deleted. When it stops the plugin instead, nobody changed their mind. */
const STOPPED = ['thread-stopped', 'thread-deleted']

const given = (/** @type {string | undefined} */ text) => text?.trim() || undefined
const megabytes = (/** @type {number} */ bytes) => `${Math.ceil(bytes / 1024 / 1024)} MB`

/** Whether the same look can go better in a moment: no answer, too many requests, or trouble at loopling. */
const passing = (/** @type {unknown} */ cause) =>
  cause instanceof api.ApiError && (cause.type === undefined || cause.status === 429 || Number(cause.status) >= 500)

/**
 * Waits for something that goes on by itself, but not past a stop.
 * @template T
 * @param {Promise<T>} work
 * @param {AbortSignal} signal
 * @returns {Promise<T>}
 */
function during(work, signal) {
  work.catch(() => {})
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason)
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

/**
 * A record with what loopling says about its clip now.
 * @param {ClipRecord} record
 * @param {any} clip
 * @returns {ClipRecord}
 */
function seen(record, clip) {
  const now = { ...record, clip: record.clip ?? clip.id, began: Date.parse(clip.created_at) || record.asked }
  if (typeof clip.estimated_seconds === 'number') now.estimate = clip.estimated_seconds
  if (clip.deadline_at) now.until = Date.parse(clip.deadline_at)
  if (['succeeded', 'failed', 'incomplete', 'cancelled'].includes(clip.status) && typeof clip.usd_payg_charged === 'number') now.charged = clip.usd_payg_charged
  if (clip.status === 'succeeded' && clip.video?.url) {
    return { ...now, state: 'made', link: clip.video.url, linkEnds: clip.video.expires_at, seconds: clip.video.duration_seconds ?? now.seconds }
  }
  if (clip.status === 'succeeded' && clip.result_expired) return { ...now, state: 'failed', why: 'loopling made it, but its file has been deleted there.' }
  if (clip.status === 'cancelled') return { ...now, state: 'cancelled' }
  if (clip.status === 'failed' || clip.status === 'incomplete') return { ...now, state: 'failed', why: clip.error?.message ?? 'loopling gave no reason.' }
  return { ...now, state: 'making' }
}

export class Clips {
  /**
   * @param {Bb} bb
   * @param {string} folder where the records are kept
   * @param {() => Promise<Settings>} settings
   */
  constructor(bb, folder, settings) {
    this.bb = bb
    this.consent = new Consent(bb)
    this.records = new Records(folder)
    this.settings = settings
    /** Requests that are out right now, by record. @type {Map<string, Promise<ClipRecord>>} */
    this.sending = new Map()
    /** The last look at each clip: two looks at one clip never overlap. @type {Map<string, Promise<ClipRecord>>} */
    this.looks = new Map()
    /** Who follows which clip right now. @type {Set<Follower>} */
    this.followers = new Set()
    this.closing = new AbortController()
  }

  /** Lets go of every clip that is being followed. They go on at loopling, and their records stay. */
  close() {
    this.closing.abort()
  }

  /** The person's key. Read again each time, because it may change while a clip is being made. */
  async key() {
    const key = (await this.settings()).apiKey?.trim()
    if (!key) throw new Refusal(`bb has no loopling API key yet. The person makes one at ${api.PAGES.keys} and saves it in bb's settings, under Installed plugins, loopling. It does not belong in this thread.`)
    if (!/^[\x21-\x7e]+$/.test(key)) throw new Refusal(`What bb has as the loopling API key is not one. The person can save another in bb's settings, under Installed plugins, loopling. Keys are made at ${api.PAGES.keys}.`)
    return key
  }

  /**
   * Makes one clip.
   * @param {Asked} args
   * @param {Call} call
   * @returns {Promise<string>}
   */
  async make(args, call) {
    const folder = await Folder.of(this.bb.sdk, call.threadId)
    let ready
    try {
      ready = await this.#prepare(folder, args, call)
    } catch (cause) {
      if (cause instanceof api.ApiError) throw new Refusal(unpaid(cause))
      throw cause
    }
    return typeof ready === 'string' ? ready : this.#sent(folder, this.#send(ready.record, ready.key, false), call)
  }

  /**
   * Everything before the one request that costs money: the checks, the question, the pictures and the record. Ends in
   * an answer instead when nothing is to be sent.
   * @param {Folder} folder
   * @param {Asked} args
   * @param {Call} call
   * @returns {Promise<string | { record: ClipRecord, key: string }>}
   */
  async #prepare(folder, args, call) {
    const { signal } = call
    const { model: usual, folder: saveTo } = await this.settings()
    const prompt = args.prompt.trim()
    const references = (args.reference_pictures ?? []).map(given).filter((one) => one !== undefined)
    const pictures = [given(args.first_frame), given(args.last_frame), ...references]
    const wish = {
      prompt,
      seconds: args.seconds,
      resolution: given(args.resolution),
      ratio: given(args.aspect_ratio),
      sound: args.sound,
      first: Boolean(pictures[0]),
      last: Boolean(pictures[1]),
      references: references.length,
    }
    const quote = async (/** @type {string} */ key) => {
      const [list, account] = await Promise.all([api.models(signal), key ? api.account(key, signal) : undefined])
      const model = pick(videoModels(list, account?.volume_tier?.tier), given(args.model), usual)
      const settled = settle(model, wish)
      // Without a first frame loopling makes 16:9. Sent all the same, so that the request says what the question said.
      const ratio = settled.ratio ?? (!wish.first && model.ratios.includes('16:9') ? '16:9' : undefined)
      return { ...settled, ratio, id: model.id, model: model.name, keyId: account?.key?.id, balance: account?.ink?.usd_payg_equivalent }
    }
    // What a model does not take is said first, before a file or a key is looked at.
    await quote('')
    const place = folder.placeFor(args.save_as, { folder: saveTo, prompt })
    /** @type {{ link?: string, path?: string, digest?: string }[]} */
    const sources = []
    for (const text of pictures) {
      const link = text && linkOf(text)
      if (!text || link) sources.push({ link, digest: link })
      else sources.push({ path: text, digest: (await folder.picture(text, signal)).digest })
    }
    const key = await this.key()

    /** @typedef {Awaited<ReturnType<typeof quote>>} Offer */
    const digestOf = (/** @type {Offer} */ offer) => createHash('sha256').update(JSON.stringify([
      offer.id, prompt, offer.seconds, offer.resolution, offer.ratio, args.sound ?? true, sources.map((one) => one.digest),
    ])).digest('hex')
    /** The same clip, asked for before in this folder. */
    const same = async (/** @type {Offer} */ offer) => {
      const all = (await this.records.of(folder.name)).filter((one) => one.digest === digestOf(offer))
      return { open: all.find((one) => !isOver(one)), saved: all.find((one) => one.state === 'saved')?.file }
    }

    let offer = await quote(key)
    for (let agreed = false; !agreed;) {
      const { open, saved } = await same(offer)
      if (open) return this.#known(folder, open, call)
      const no = await this.consent.ask(call, {
        ...offer,
        prompt,
        pictures: sources.filter((one) => one.digest).length,
        silent: args.sound === false,
        others: (await this.records.of(folder.name)).filter((one) => ['sending', 'making'].includes(one.state) && Date.now() < (one.until ?? one.asked + HOUR_MS)).length,
        saved,
      })
      if (no) return no
      // The question may have stood open for a day. A yes holds for this clip, at this price or a lower one.
      const now = await quote(key)
      agreed = now.usd <= offer.usd && now.id === offer.id && now.resolution === offer.resolution && now.seconds === offer.seconds
      offer = now
    }
    const { open } = await same(offer)
    if (open) return this.#known(folder, open, call)

    /** @type {(string | undefined)[]} */
    const files = []
    for (const source of sources) {
      if (!source.path) {
        files.push(source.link)
        continue
      }
      const picture = await folder.picture(source.path, signal)
      if (picture.digest !== source.digest) throw new Refusal(`${short(source.path)} changed while the question was open. Ask again to use it as it is now. Nothing was charged.`)
      files.push(await api.upload(key, picture, signal))
    }
    const [first, last, ...others] = files
    const record = await this.records.put({
      id: randomUUID(),
      state: 'sending',
      // Nothing about the person, the folder or the conversation goes with a request, only that it came through bb.
      body: JSON.stringify({
        model: offer.id,
        prompt,
        duration: offer.seconds,
        resolution: offer.resolution,
        aspect_ratio: offer.ratio,
        generate_audio: args.sound,
        first_frame_url: first,
        last_frame_url: last,
        reference_image_urls: others.length ? others : undefined,
        metadata: { client: 'bb' },
      }),
      digest: digestOf(offer),
      keyId: offer.keyId,
      workspace: folder.name,
      prompt: short(prompt),
      model: offer.model,
      seconds: offer.seconds,
      resolution: offer.resolution,
      usd: offer.usd,
      place,
      asked: Date.now(),
    })
    if (signal.aborted) {
      await this.records.drop(record.id)
      throw signal.reason
    }
    return { record, key }
  }

  /**
   * One clip by its id; without an id, every clip of this folder that is not over and the last ones that are.
   * @param {{ id?: string }} args
   * @param {Call} call
   * @returns {Promise<string>}
   */
  async get(args, call) {
    const folder = await Folder.of(this.bb.sdk, call.threadId)
    const all = await this.records.of(folder.name)
    const id = given(args.id)
    if (id) {
      const found = all.find((one) => one.clip === id || one.id === id)
      const record = found ? await this.#current(found, call.signal) : await this.#adopt(folder, id, call.signal)
      return record.state === 'sending' ? this.#sendAgain(folder, record, call) : this.#standing(folder, record, call)
    }
    const chosen = all.filter((one) => !isOver(one) && one.asked > Date.now() - WEEK_MS)
    const room = chosen.length + 5
    for (const one of all.filter(isOver)) {
      // A clip whose file is gone was thrown away. It is saved again only when it is asked for by its id.
      if (chosen.length < room && (one.state !== 'saved' || (await folder.has(String(one.file), call.signal)))) chosen.push(one)
    }
    if (!chosen.length) return noneLeft(all, 'folder')
    return (await Promise.all(chosen.map((one) => this.#standing(folder, one, call)))).join('\n')
  }

  /** The models loopling has now, at the prices this account pays. Without a key: at the public prices. */
  async models(/** @type {AbortSignal} */ signal) {
    const key = await this.key().catch(() => '')
    const [list, account] = await Promise.all([api.models(signal), key ? api.account(key, signal).catch(() => undefined) : undefined])
    const models = videoModels(list, account?.volume_tier?.tier)
    const usual = usualOf(models, (await this.settings()).model)
    return models.map((model) => `- ${model.id} (${model.name}${model === usual ? ', used when nobody names a model' : ''}): ${takes(model)}`).join('\n')
  }

  /** A record as it is now. While its request is out, this waits for what comes of it. */
  async #current(/** @type {ClipRecord} */ record, /** @type {AbortSignal} */ signal) {
    const out = this.sending.get(record.id)
    return out ? during(out, signal) : ((await this.records.get(record.id)) ?? record)
  }

  /** The same clip was asked for before and is not over: that one is meant, and it is not paid for again. */
  async #known(/** @type {Folder} */ folder, /** @type {ClipRecord} */ record, /** @type {Call} */ call) {
    record = await this.#current(record, call.signal)
    if (record.state === 'sending') return this.#sendAgain(folder, record, call)
    return `This same clip was asked for before and was not over yet, so nothing new was sent or charged.\n${await this.#standing(folder, record, call)}`
  }

  /** Says where a clip stands. One that nobody follows any more is followed by this call, until it is saved. */
  async #standing(/** @type {Folder} */ folder, /** @type {ClipRecord} */ record, /** @type {Call} */ call) {
    record = await this.#current(record, call.signal)
    if (record.state === 'saved' && !(await folder.has(String(record.file), call.signal))) record = await this.records.put({ ...record, state: 'made', file: undefined })
    if (isOver(record) || record.state === 'sending') return words(record, folder)
    if ([...this.followers].some((one) => one.tells && one.record.id === record.id)) return words(record, folder, true)
    return this.#finish(folder, record, call)
  }

  /**
   * Waits for a request that is out, then for its clip.
   * @param {Folder} folder
   * @param {Promise<ClipRecord>} request
   * @param {Call} call
   */
  async #sent(folder, request, call) {
    let record
    try {
      record = await during(request, call.signal)
    } catch (cause) {
      if (call.signal.aborted) void this.#goOn(folder, request, call, true)
      throw cause
    }
    return isOver(record) || record.state === 'sending' ? words(record, folder) : this.#finish(folder, record, call, true)
  }

  /**
   * Follows a clip until it is saved or over, and says how it ended.
   * @param {Folder} folder
   * @param {ClipRecord} record
   * @param {Call} call
   * @param {boolean} [fresh] whether this call asked for it
   */
  async #finish(folder, record, call, fresh = false) {
    try {
      return words(await this.#follow(folder, { record, threadId: call.threadId, tells: true, late: false }, call.signal), folder)
    } catch (cause) {
      if (call.signal.aborted) {
        void this.#goOn(folder, Promise.resolve(record), call, fresh)
        throw call.signal.reason
      }
      return `${words((await this.records.get(record.id)) ?? record, folder)} What went wrong: ${problem(cause)}`
    }
  }

  /**
   * The call that followed a clip was cut off. The clip goes on and will be charged, so it is followed without the call
   * and saved. When it was cut off by a stop right after the yes, the clip is taken back if that is still possible, and
   * then it costs nothing.
   * @param {Folder} folder
   * @param {Promise<ClipRecord>} request
   * @param {Call} call
   * @param {boolean} fresh
   */
  async #goOn(folder, request, { threadId, signal }, fresh) {
    try {
      const record = await this.records.get((await request).id)
      if (!record || isOver(record) || record.state === 'sending') return
      const stopped = fresh && STOPPED.includes(signal.reason)
      if (stopped && (await this.#takeBack(record))) return
      await this.#follow(folder, { record, threadId, tells: false, late: stopped }, this.closing.signal)
    } catch {
      // Its record stays as it is, and loopling_get_clip takes the clip up again.
    }
  }

  /**
   * Sends a clip's request, and the same one again while it is not clear whether it arrived. This goes on when the
   * conversation is stopped: a request that is out may cost money, so what came of it has to be written down.
   * @param {ClipRecord} record
   * @param {string} key
   * @param {boolean} unclear whether it may have arrived at an earlier try
   */
  #send(record, key, unclear) {
    const request = (async () => {
      let why
      for (const wait of [...PACE.again, 0]) {
        let clip
        try {
          clip = await api.submit(key, record.id, String(record.body))
        } catch (cause) {
          if (!(cause instanceof api.ApiError)) throw cause
          // After an unclear try, a refusal at the door says nothing about that try. Only these three do: a clip that had
          // been taken would have been given back instead.
          if (unclear ? cause.type !== undefined && [402, 422, 502].includes(Number(cause.status)) : !cause.unclear) {
            const ahead = await this.#movedOn(record)
            if (ahead) return ahead
            await this.records.drop(record.id)
            throw new Refusal(unpaid(cause))
          }
          unclear = true
          why = cause.message
          if (wait) await sleep(Math.max(wait, Math.min(cause.retryAfter ?? 0, 30) * 1000))
          continue
        }
        return (await this.#movedOn(record)) ?? this.records.put(seen(record, clip))
      }
      return (await this.#movedOn(record)) ?? this.records.put({ ...record, why })
    })().finally(() => this.sending.delete(record.id))
    this.sending.set(record.id, request)
    return request
  }

  /**
   * The record as it is on the disk, when it has gone past the request that is settling now. bb may have started the
   * plugin again while that request was out, and the new start sent it again and saw the clip through: a late answer to
   * the first request must not take that back.
   * @param {ClipRecord} record
   */
  async #movedOn(record) {
    const now = await this.records.get(record.id)
    return now && now.state !== 'sending' ? now : undefined
  }

  /** Sends a request again whose first try got no clear answer, once the person says yes to that. */
  async #sendAgain(/** @type {Folder} */ folder, /** @type {ClipRecord} */ record, /** @type {Call} */ call) {
    const { signal } = call
    const key = await this.key()
    const [list, account] = await Promise.all([api.models(signal), api.account(key, signal)])
    // loopling knows a repeated request by the key it came with. With another key it would be a new clip, paid for again.
    if (account.key?.id !== record.keyId) {
      throw new Refusal(`Clip ${record.id} was asked for with another API key, and only with that one can its request be repeated without paying twice. Save that key in bb again, or see at ${api.PAGES.usage} whether the clip was made.`)
    }
    const body = JSON.parse(String(record.body))
    const rate = videoModels(list, account.volume_tier?.tier).find((model) => model.id === body.model)?.rates[body.resolution]
    const usd = rate === undefined ? Number(record.usd) : priceOf(rate, body.duration)
    const no = await this.consent.ask(call, {
      usd,
      prompt: body.prompt,
      model: String(record.model),
      seconds: body.duration,
      resolution: body.resolution,
      ratio: body.aspect_ratio,
      pictures: [body.first_frame_url, body.last_frame_url, ...(body.reference_image_urls ?? [])].filter(Boolean).length,
      silent: body.generate_audio === false,
      balance: account.ink?.usd_payg_equivalent,
      again: true,
    })
    if (no) return no
    // Another conversation may have sent it while this question was open.
    const now = await this.#current(record, signal)
    if (now.state !== 'sending') return this.#standing(folder, now, call)
    const agreed = await this.records.put({ ...now, usd })
    signal.throwIfAborted()
    return this.#sent(folder, this.#send(agreed, key, true), call)
  }

  /** A clip this folder has no record of, by its id at loopling: made in another folder, or without bb. */
  async #adopt(/** @type {Folder} */ folder, /** @type {string} */ id, /** @type {AbortSignal} */ signal) {
    if (!/^vgen_[\w-]{1,80}$/.test(id)) throw new Refusal(`There is no clip ${short(id)} in this folder. A clip's id begins with vgen_.`)
    const clip = await api.read(await this.key(), id, signal)
    const { prompt, duration, resolution } = clip.request ?? {}
    return this.records.put(seen({
      id: randomUUID(),
      state: 'making',
      workspace: folder.name,
      clip: id,
      prompt: short(String(prompt ?? '')),
      model: clip.model,
      seconds: duration,
      resolution,
      place: folder.placeFor(undefined, { folder: (await this.settings()).folder, prompt: String(prompt || id) }),
      asked: Date.parse(clip.created_at) || Date.now(),
    }, clip))
  }

  /** Asks loopling to take a clip back. False when that is no longer possible. */
  async #takeBack(/** @type {ClipRecord} */ record) {
    for (const wait of [...PACE.again, 0]) {
      try {
        const clip = await api.cancel(await this.key(), String(record.clip))
        await this.records.put(seen((await this.records.get(record.id)) ?? record, clip))
        return true
      } catch (cause) {
        if (cause instanceof api.ApiError && cause.status === 409) return false
        if (wait) await sleep(wait)
      }
    }
    return false
  }

  /**
   * The clips a conversation waits for right now, for the line above its composer.
   * @param {string} threadId
   */
  making(threadId) {
    const here = [...this.followers].filter((one) => one.threadId === threadId && !isOver(one.record))
    return here.map(({ record: { id, model, seconds, resolution, asked, began = asked, estimate = null }, late }) =>
      ({ id, what: [model, `${seconds} s`, resolution].join(' · '), began, estimate, late }))
  }

  /** The person wants a clip back that is being made. */
  async takeBack(/** @type {string} */ id) {
    const followers = [...this.followers].filter((one) => one.record.id === id)
    if (!followers.length) return
    const back = await this.#takeBack(followers[0].record)
    const record = (await this.records.get(id)) ?? followers[0].record
    for (const one of followers) {
      Object.assign(one, { record, late: !back })
      this.#news(one)
    }
  }

  /** Tells bb's page to look again at what a conversation waits for. */
  #news(/** @type {Follower} */ { threadId }) {
    try {
      this.bb.realtime.publish('making', { threadId })
    } catch {
      // The page is told nothing once bb has stopped the plugin, and no clip may fail over that.
    }
  }

  /**
   * Follows a clip until it is saved or over, and lets the conversation see it meanwhile.
   * @param {Folder} folder
   * @param {Follower} follower
   * @param {AbortSignal} signal
   */
  async #follow(folder, follower, signal) {
    this.followers.add(follower)
    this.#news(follower)
    try {
      return await this.#untilOver(folder, follower.record, signal)
    } finally {
      this.followers.delete(follower)
      this.#news(follower)
    }
  }

  /**
   * Looks at a clip until it is saved or over. Trouble on the way to loopling is waited out until the clip's deadline.
   * @param {Folder} folder
   * @param {ClipRecord} record
   * @param {AbortSignal} signal
   */
  async #untilOver(folder, record, signal) {
    for (;;) {
      let trouble = new api.ApiError('loopling has not ended this clip in time.')
      try {
        record = await this.#look(folder, record.id, signal)
      } catch (cause) {
        signal.throwIfAborted()
        record = (await this.records.get(record.id)) ?? record
        if (record.state !== 'making' || !passing(cause)) throw cause
        trouble = /** @type {api.ApiError} */ (cause)
      }
      if (isOver(record)) return record
      if (Date.now() > (record.until ?? record.asked + HOUR_MS) + PACE.grace) throw trouble
      await sleep(Math.max(PACE.poll, (record.estimate ?? 0) * 100, (trouble.retryAfter ?? 0) * 1000), undefined, { signal })
    }
  }

  /** Looks at a clip once, writes down what is new, and saves it when it is finished. */
  #look(/** @type {Folder} */ folder, /** @type {string} */ id, /** @type {AbortSignal} */ signal) {
    const look = (this.looks.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      signal.throwIfAborted()
      let record = await this.records.get(id)
      if (!record) throw new Refusal(`The record of clip ${id} is gone.`)
      if (record.state === 'making') record = await this.records.put(seen(record, await api.read(await this.key(), String(record.clip), signal)))
      return record.state === 'made' ? this.#save(folder, record, signal) : record
    })
    this.looks.set(id, look)
    return during(look, signal)
  }

  /** Fetches a finished clip and saves it in the folder. */
  async #save(/** @type {Folder} */ folder, /** @type {ClipRecord} */ record, /** @type {AbortSignal} */ signal) {
    for (const wait of [...PACE.fetch, 0]) {
      try {
        // A link may have ended since it was written down, so each try reads a new one.
        const clip = await api.read(await this.key(), String(record.clip), signal)
        record = await this.records.put(seen(record, clip))
        if (record.state !== 'made') break
        const size = clip.video.size_bytes
        if (size > MAX_FILE_BYTES) {
          throw new Refusal(`It has ${megabytes(size)}, and bb writes files of up to ${megabytes(MAX_FILE_BYTES)} for a plugin. Fetch it from its link into ${record.place} yourself, for example with curl; the link needs no key.`)
        }
        const bytes = await api.download(String(record.link), { size, signal })
        return await this.records.put({ ...record, state: 'saved', file: await folder.save(record.place, bytes) })
      } catch (cause) {
        signal.throwIfAborted()
        if (!(cause instanceof api.ApiError) || !wait) throw cause
        await sleep(wait, undefined, { signal })
      }
    }
    return record
  }
}
