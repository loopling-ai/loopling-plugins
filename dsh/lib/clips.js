// @ts-check
/**
 * One clip, from the wish to the file. Everything is checked before the person is asked; one request goes out after
 * their yes; then the clip is followed until it is saved. Its record is on the disk before the request leaves, so
 * whatever breaks off in between can be picked up again, and no clip is paid for twice.
 */
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import * as api from './api.js'
import { ask, question } from './consent.js'
import { linkOf, short } from './files.js'
import { dollars, pick, priceOf, Refusal, settle, takes, usualOf, videoModels } from './models.js'
import { isOver, Records } from './records.js'
import { noneLeft, problem, progressOf, unpaid, viewOf, words } from './words.js'
import { Workspace } from './workspace.js'

/** @typedef {import('./records.js').ClipRecord} ClipRecord */
/** @typedef {{ clips: import('./words.js').ClipView[], text: string }} Answer */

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
 * @property {number} [take]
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
/** What dsh says when it stops a job because the conversation or dsh itself closes. Nobody changed their mind then. */
const CLOSING = ['owner disposed', 'jobs service disposed']

const given = (/** @type {string | undefined} */ text) => text?.trim() || undefined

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

/**
 * The answer when the person did not say yes.
 * @param {'yes' | 'no' | 'stopped' | 'nobody'} answer
 * @param {number} usd
 * @param {AbortSignal} signal
 * @param {string} [said]
 * @returns {Answer}
 */
function unasked(answer, usd, signal, said) {
  signal.throwIfAborted()
  // Words in place of the button are no yes, and not always a no either: what they ask for comes first.
  const why = answer === 'no' && said
    ? `The person did not press the button for a yes to ${dollars(usd)}. They wrote: "${said}". Do what that asks; a clip needs loopling_make_clip again, and their yes on the button.`
    : answer === 'no'
      ? `The person said no to ${dollars(usd)} for this clip. Ask what they would like instead before you ask for a clip again.`
      : answer === 'nobody'
        ? `This clip costs ${dollars(usd)}, and dsh has nobody here to ask for a yes to that. The person can ask for it in a conversation on dsh's web page.`
        : `The question whether to spend ${dollars(usd)} was taken back before an answer.`
  return { clips: [], text: `${why} Nothing was sent and nothing was charged.` }
}

export class Clips {
  /**
   * @param {any} ctx
   * @param {object} options
   * @param {string} options.folder where the records are kept
   * @param {() => Promise<string | undefined>} options.key the person's API key, from dsh's credentials
   * @param {() => string} options.usual the model used when nobody names one
   * @param {() => string} options.saveTo the workspace folder clips are saved in
   * @param {typeof PACE} [options.pace]
   */
  constructor(ctx, { folder, key, usual, saveTo, pace = PACE }) {
    this.ctx = ctx
    this.records = new Records(folder)
    this.readKey = key
    this.usual = usual
    this.saveTo = saveTo
    this.pace = pace
    /** Requests that are out right now, by record. @type {Map<string, Promise<ClipRecord>>} */
    this.sending = new Map()
    /** The last look at each clip: two looks at one clip never overlap. @type {Map<string, Promise<ClipRecord>>} */
    this.looks = new Map()
    /** The jobs that follow a clip right now, as "session record". @type {Map<string, AbortController>} */
    this.jobs = new Map()
    /** Clips someone wanted back after their render had begun, by record. @type {Set<string>} */
    this.late = new Set()
  }

  /** Lets go of every clip that is being followed. They go on at loopling, and their records stay. */
  close() {
    for (const job of this.jobs.values()) job.abort()
  }

  /** The person's key. Read again each time, because it may change while a clip is being made. */
  async key() {
    const key = (await this.readKey())?.trim()
    if (!key) throw new Refusal(`dsh has no loopling API key yet. The person makes one at ${api.PAGES.keys} and saves it on dsh's Plugins page, under loopling. It does not belong in this conversation.`)
    if (!/^[\x21-\x7e]+$/.test(key)) throw new Refusal(`What dsh has as the loopling API key is not one. The person can save another on dsh's Plugins page, under loopling. Keys are made at ${api.PAGES.keys}.`)
    return key
  }

  /**
   * Makes one clip.
   * @param {Asked} args
   * @param {any} exec
   * @returns {Promise<Answer>}
   */
  async make(args, exec) {
    const workspace = await Workspace.of(this.ctx, exec.agent, exec.signal)
    let ready
    try {
      ready = await this.#prepare(workspace, args, exec)
    } catch (cause) {
      if (cause instanceof api.ApiError) throw new Refusal(unpaid(cause))
      throw cause
    }
    if ('answer' in ready) return ready.answer
    return this.#sent(exec, workspace, ready.record, this.#send(exec, workspace, ready.record, ready.key, false))
  }

  /**
   * Everything before the one request that costs money: the checks, the question, the pictures and the record. Ends in
   * an answer instead when nothing is to be sent.
   * @param {Workspace} workspace
   * @param {Asked} args
   * @param {any} exec
   * @returns {Promise<{ answer: Answer } | { record: ClipRecord, key: string }>}
   */
  async #prepare(workspace, args, exec) {
    const { signal } = exec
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
      const model = pick(videoModels(list, account?.volume_tier?.tier), given(args.model), this.usual())
      const settled = settle(model, wish)
      // Without a first frame loopling makes 16:9. Sent all the same, so that the request says what the question said.
      const ratio = settled.ratio ?? (!wish.first && model.ratios.includes('16:9') ? '16:9' : undefined)
      return { ...settled, ratio, id: model.id, model: model.name, keyId: account?.key?.id, balance: account?.ink?.usd_payg_equivalent }
    }
    // What a model does not take is said first, before a file or a key is looked at.
    await quote('')
    const place = await workspace.placeFor(args.save_as, { folder: this.saveTo(), prompt, signal })
    /** @type {{ link?: string, path?: string, digest?: string }[]} */
    const sources = []
    for (const text of pictures) {
      const link = text && linkOf(text)
      if (!text || link) sources.push({ link, digest: link })
      else sources.push({ path: text, digest: (await workspace.picture(text, signal)).digest })
    }
    const key = await this.key()

    /** @typedef {Awaited<ReturnType<typeof quote>>} Offer */
    const digestOf = (/** @type {Offer} */ offer) => createHash('sha256').update(JSON.stringify([
      offer.id, prompt, offer.seconds, offer.resolution, offer.ratio, args.sound ?? true, sources.map((one) => one.digest), args.take ?? 1,
    ])).digest('hex')
    /** The same clip, asked for before in this workspace. */
    const same = async (/** @type {Offer} */ offer) => {
      const all = (await this.records.of(workspace.root)).filter((one) => one.digest === digestOf(offer))
      return { open: all.find((one) => !isOver(one)), saved: all.find((one) => one.state === 'saved')?.file }
    }

    let offer = await quote(key)
    for (let agreed = false; !agreed;) {
      const { open, saved } = await same(offer)
      if (open) return { answer: await this.#known(exec, workspace, open) }
      const { answer, words: said } = await ask(this.ctx, exec, question({
        ...offer,
        pictures: sources.filter((one) => one.digest).length,
        silent: args.sound === false,
        others: (await this.records.of(workspace.root)).filter((one) => ['sending', 'making'].includes(one.state) && Date.now() < (one.until ?? one.asked + HOUR_MS)).length,
        saved,
      }))
      if (answer !== 'yes') return { answer: unasked(answer, offer.usd, signal, said) }
      // The question may have stood open for an hour. A yes holds for this clip, at this price or a lower one.
      const now = await quote(key)
      agreed = now.usd <= offer.usd && now.id === offer.id && now.resolution === offer.resolution && now.seconds === offer.seconds
      offer = now
    }
    const { open } = await same(offer)
    if (open) return { answer: await this.#known(exec, workspace, open) }

    /** @type {(string | undefined)[]} */
    const files = []
    for (const source of sources) {
      if (!source.path) {
        files.push(source.link)
        continue
      }
      const picture = await workspace.picture(source.path, signal)
      if (picture.digest !== source.digest) throw new Refusal(`${short(source.path)} changed while the question was open. Ask again to use it as it is now. Nothing was charged.`)
      files.push(await api.upload(key, picture, signal))
    }
    const [first, last, ...others] = files
    const record = await this.records.put({
      id: randomUUID(),
      state: 'sending',
      // Nothing about the person, the workspace or the conversation goes with a request, only that it came through dsh.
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
        metadata: { client: 'dsh' },
      }),
      digest: digestOf(offer),
      keyId: offer.keyId,
      workspace: workspace.root,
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
   * One clip by its id; without an id, every clip of this workspace that is not over and the last ones that are saved.
   * @param {{ id?: string }} args
   * @param {any} exec
   * @returns {Promise<Answer>}
   */
  async get(args, exec) {
    const { signal } = exec
    const workspace = await Workspace.of(this.ctx, exec.agent, signal)
    const all = await this.records.of(workspace.root)
    const id = given(args.id)
    if (id) {
      const found = all.find((one) => one.clip === id || one.id === id)
      const record = found ? await this.#current(found, signal) : await this.#adopt(workspace, id, signal)
      return record.state === 'sending' ? this.#sendAgain(exec, workspace, record) : this.#standing(exec, workspace, [record])
    }
    const chosen = all.filter((one) => !isOver(one) && one.asked > Date.now() - WEEK_MS)
    const room = chosen.length + 5
    for (const one of all) {
      if (chosen.length < room && one.state === 'saved' && (await workspace.has(String(one.file), signal))) chosen.push(one)
    }
    if (chosen.length) return this.#standing(exec, workspace, chosen)
    return { clips: [], text: noneLeft(all, 'workspace') }
  }

  /** The models loopling has now, at the prices this account pays. Without a key: at the public prices. */
  async models(/** @type {AbortSignal} */ signal) {
    const key = await this.key().catch(() => '')
    const [list, account] = await Promise.all([api.models(signal), key ? api.account(key, signal).catch(() => undefined) : undefined])
    const models = videoModels(list, account?.volume_tier?.tier)
    const usual = usualOf(models, this.usual())
    return models.map((model) => ({ id: model.id, name: model.name, takes: takes(model), usual: model === usual }))
  }

  /** Where a clip stands, for dsh's browser page. Read from the disk alone. */
  async stateOf(/** @type {string} */ id) {
    const record = await this.records.get(id)
    return record && { record, followed: this.sending.has(id) || [...this.jobs.keys()].some((name) => name.endsWith(` ${id}`)), late: this.late.has(id) }
  }

  /** A record as it is now. While its request is out, this waits for what comes of it. */
  async #current(/** @type {ClipRecord} */ record, /** @type {AbortSignal} */ signal) {
    const out = this.sending.get(record.id)
    return out ? during(out, signal) : ((await this.records.get(record.id)) ?? record)
  }

  /** The same clip was asked for before and is not over: that one is meant, and it is not paid for again. */
  async #known(/** @type {any} */ exec, /** @type {Workspace} */ workspace, /** @type {ClipRecord} */ record) {
    record = await this.#current(record, exec.signal)
    if (record.state === 'sending') return this.#sendAgain(exec, workspace, record)
    const answer = await this.#standing(exec, workspace, [record])
    return { ...answer, text: `This same clip was asked for before and is not over yet, so nothing new was sent or charged. For one more of the same, call again with take set to the next number.\n${answer.text}` }
  }

  /** @param {any} exec @param {ClipRecord} record @param {unknown} [cause] what went wrong on the way, if anything did */
  #words(exec, record, cause) {
    return words(record, this.jobs.has(`${exec.agent.id} ${record.id}`)) + (cause ? ` What went wrong: ${problem(cause)}` : '')
  }

  /**
   * Picks clips up and says where each one stands.
   * @param {any} exec
   * @param {Workspace} workspace
   * @param {ClipRecord[]} records
   * @returns {Promise<Answer>}
   */
  async #standing(exec, workspace, records) {
    const clips = []
    const lines = []
    for (const record of records) {
      let now = record
      let trouble
      try {
        now = await this.#current(record, exec.signal)
        // Asking where clips stand never leads to a question about money: a request without an answer waits for its id.
        if (now.state !== 'sending') now = await this.#pickUp(exec, workspace, now)
      } catch (cause) {
        exec.signal.throwIfAborted()
        now = (await this.records.get(record.id)) ?? record
        trouble = cause
      }
      clips.push(viewOf(now))
      lines.push(this.#words(exec, now, trouble))
    }
    return { clips, text: lines.join('\n') }
  }

  /**
   * Waits for a request that is out, and says what came of it.
   * @param {any} exec
   * @param {Workspace} workspace
   * @param {ClipRecord} record
   * @param {Promise<ClipRecord>} request
   * @returns {Promise<Answer>}
   */
  async #sent(exec, workspace, record, request) {
    let trouble
    record = await during(request, exec.signal)
    if (record.state === 'making' && !this.ctx.get('jobs')) {
      // A dsh without background jobs has no place to wait in but this call.
      try {
        record = await this.#follow(workspace, record, exec.signal, () => {})
      } catch (cause) {
        exec.signal.throwIfAborted()
        record = (await this.records.get(record.id)) ?? record
        trouble = cause
      }
    }
    return { clips: [viewOf(record)], text: this.#words(exec, record, trouble) }
  }

  /**
   * Sends a clip's request, and the same one again while it is not clear whether it arrived. This goes on when the turn
   * is stopped: a request that is out may cost money, so what came of it has to be written down.
   * @param {any} exec
   * @param {Workspace} workspace
   * @param {ClipRecord} record
   * @param {string} key
   * @param {boolean} unclear whether it may have arrived at an earlier try
   */
  #send(exec, workspace, record, key, unclear) {
    const request = (async () => {
      let why
      for (const wait of [...this.pace.again, 0]) {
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
        const made = (await this.#movedOn(record)) ?? (await this.records.put(seen(record, clip)))
        if (!isOver(made)) this.#watch(exec, workspace, made)
        return made
      }
      return (await this.#movedOn(record)) ?? this.records.put({ ...record, why })
    })().finally(() => this.sending.delete(record.id))
    this.sending.set(record.id, request)
    return request
  }

  /**
   * The record as it is on the disk, when it has gone past the request that is settling now. dsh may have started the
   * plugin again while that request was out, and the new start sent it again and saw the clip through: a late answer to
   * the first request must not take that back.
   * @param {ClipRecord} record
   */
  async #movedOn(record) {
    const now = await this.records.get(record.id)
    return now && now.state !== 'sending' ? now : undefined
  }

  /**
   * Sends a request again whose first try got no clear answer, once the person says yes to that.
   * @param {any} exec
   * @param {Workspace} workspace
   * @param {ClipRecord} record
   * @returns {Promise<Answer>}
   */
  async #sendAgain(exec, workspace, record) {
    const { signal } = exec
    const key = await this.key()
    const [list, account] = await Promise.all([api.models(signal), api.account(key, signal)])
    // loopling knows a repeated request by the key it came with. With another key it would be a new clip, paid for again.
    if (account.key?.id !== record.keyId) {
      throw new Refusal(`Clip ${record.id} was asked for with another API key, and only with that one can its request be repeated without paying twice. Save that key in dsh again, or see at ${api.PAGES.usage} whether the clip was made.`)
    }
    const body = JSON.parse(String(record.body))
    const rate = videoModels(list, account.volume_tier?.tier).find((model) => model.id === body.model)?.rates[body.resolution]
    const usd = rate === undefined ? Number(record.usd) : priceOf(rate, body.duration)
    const { answer, words: said } = await ask(this.ctx, exec, question({
      usd,
      model: String(record.model),
      seconds: body.duration,
      resolution: body.resolution,
      ratio: body.aspect_ratio,
      pictures: [body.first_frame_url, body.last_frame_url, ...(body.reference_image_urls ?? [])].filter(Boolean).length,
      silent: body.generate_audio === false,
      balance: account.ink?.usd_payg_equivalent,
      again: true,
    }))
    if (answer !== 'yes') return unasked(answer, usd, signal, said)
    // Another conversation may have sent it while this question was open.
    const now = await this.#current(record, signal)
    if (now.state !== 'sending') return this.#standing(exec, workspace, [now])
    const agreed = await this.records.put({ ...now, usd })
    signal.throwIfAborted()
    return this.#sent(exec, workspace, agreed, this.#send(exec, workspace, agreed, key, true))
  }

  /** A clip this workspace has no record of, by its id at loopling: made in another folder, or without dsh. */
  async #adopt(/** @type {Workspace} */ workspace, /** @type {string} */ id, /** @type {AbortSignal} */ signal) {
    if (!/^vgen_[\w-]{1,80}$/.test(id)) throw new Refusal(`There is no clip ${short(id)} in this workspace. A clip's id begins with vgen_.`)
    const clip = await api.read(await this.key(), id, signal)
    const { prompt, duration, resolution } = clip.request ?? {}
    return this.records.put(seen({
      id: randomUUID(),
      state: 'making',
      workspace: workspace.root,
      clip: id,
      prompt: short(String(prompt ?? '')),
      model: clip.model,
      seconds: duration,
      resolution,
      place: await workspace.placeFor(undefined, { folder: this.saveTo(), prompt: String(prompt || id), signal }),
      asked: Date.parse(clip.created_at) || Date.now(),
    }, clip))
  }

  /** Takes up a clip where its record left it: saves it when it is finished, follows it when it is not. */
  async #pickUp(/** @type {any} */ exec, /** @type {Workspace} */ workspace, /** @type {ClipRecord} */ record) {
    const { signal } = exec
    if (record.state === 'saved' && !(await workspace.has(String(record.file), signal))) record = await this.records.put({ ...record, state: 'made', file: undefined })
    if (record.state === 'saved') return this.#withLink(record, signal)
    if (isOver(record)) return record
    try {
      record = await this.#look(workspace, record.id, signal)
    } catch (cause) {
      signal.throwIfAborted()
      // A clip that is still being made is followed all the same: the next look may get through.
      if (!passing(cause) || (await this.records.get(record.id))?.state !== 'making') throw cause
    }
    if (!isOver(record)) this.#watch(exec, workspace, record)
    return record
  }

  /** A saved clip with a link that still opens, when loopling can be asked for one. */
  async #withLink(/** @type {ClipRecord} */ record, /** @type {AbortSignal} */ signal) {
    if (Date.parse(record.linkEnds ?? '') > Date.now()) return record
    try {
      const { video } = await api.read(await this.key(), String(record.clip), signal)
      return video?.url ? await this.records.put({ ...record, link: video.url, linkEnds: video.expires_at }) : record
    } catch {
      signal.throwIfAborted()
      return record
    }
  }

  /** Follows a clip as one of dsh's background jobs, where the person sees that it is being made and can stop it. */
  #watch(/** @type {any} */ exec, /** @type {Workspace} */ workspace, /** @type {ClipRecord} */ record) {
    const name = `${exec.agent.id} ${record.id}`
    if (this.jobs.has(name)) return
    try {
      this.ctx.get('jobs')?.start({
        kind: 'loopling',
        label: [record.model, record.seconds && `${record.seconds} s`, record.resolution].filter(Boolean).join(' · ') || 'clip',
        description: record.prompt || undefined,
        owner: exec.agent.id,
        toolCall: { callId: exec.callId, rootCallId: exec.rootCallId },
        outputLimitBytes: 2048,
        run: (/** @type {any} */ job) => this.#job(job, name, workspace, record),
      })
    } catch (cause) {
      // No room for another job, or the conversation is closing. The clip goes on, and its record says how to get it.
      if (!String(/** @type {any} */ (cause)?.code).startsWith('JOB_')) throw cause
    }
  }

  /** @param {any} job @param {string} name @param {Workspace} workspace @param {ClipRecord} record */
  #job(job, name, workspace, record) {
    const stop = new AbortController()
    let wanted = true
    let last = record
    const tell = (now = last) => {
      last = now
      job.updateProgress(this.late.has(record.id) ? `too late to cancel · ${progressOf(now)}` : progressOf(now))
    }
    this.jobs.set(name, stop)
    tell(record)
    const done = this.#follow(workspace, record, stop.signal, tell).then((end) => {
      const [status, detail] = end.state === 'saved' ? ['completed', `${end.file} · ${dollars(end.charged ?? 0)}`]
        : end.state === 'cancelled' ? ['killed', 'nothing charged']
          : ['failed', short(end.why ?? '', 120)]
      return { status, detail, result: words(end, false) }
    }, async (cause) => {
      const now = (await this.records.get(record.id)) ?? record
      if (stop.signal.aborted) return { status: 'killed', detail: 'no longer followed', result: words(now, false) }
      return { status: 'failed', detail: short(problem(cause), 120), result: `${words(now, false)} What went wrong: ${problem(cause)}` }
    }).finally(() => this.jobs.delete(name))
    return {
      done,
      cancel: (/** @type {string | undefined} */ reason) => {
        if (CLOSING.includes(String(reason))) return stop.abort()
        if (!wanted) return
        wanted = false
        // Once its render has begun, a clip cannot be taken back and is charged when it is done. Then the job goes on:
        // someone who pays for a clip should get it.
        void this.#takeBack(record).then((back) => {
          if (back) return
          this.late.add(record.id)
          if (this.jobs.has(name)) tell()
        })
      },
    }
  }

  /** Asks loopling to take a clip back. False when that is no longer possible. */
  async #takeBack(/** @type {ClipRecord} */ record) {
    for (const wait of [...this.pace.again, 0]) {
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
   * Follows a clip until it is saved or over. Trouble on the way to loopling is waited out until the clip's deadline.
   * @param {Workspace} workspace
   * @param {ClipRecord} record
   * @param {AbortSignal} signal
   * @param {(record: ClipRecord) => void} tell
   */
  async #follow(workspace, record, signal, tell) {
    for (let next = 0; ;) {
      if (Date.now() >= next) {
        let trouble = new api.ApiError('loopling has not ended this clip in time.')
        try {
          record = await this.#look(workspace, record.id, signal)
        } catch (cause) {
          signal.throwIfAborted()
          record = (await this.records.get(record.id)) ?? record
          if (record.state !== 'making' || !passing(cause)) throw cause
          trouble = /** @type {api.ApiError} */ (cause)
        }
        if (isOver(record)) return record
        if (Date.now() > (record.until ?? record.asked + HOUR_MS) + this.pace.grace) throw trouble
        next = Date.now() + Math.max(this.pace.poll, (record.estimate ?? 0) * 100, (trouble.retryAfter ?? 0) * 1000)
      }
      tell(record)
      await sleep(Math.max(1, Math.min(this.pace.poll, next - Date.now())), undefined, { signal })
      // It may have been taken back meanwhile, or saved by another conversation in this workspace.
      const now = await this.records.get(record.id)
      if (now && isOver(now)) return now
    }
  }

  /** Looks at a clip once, writes down what is new, and saves it when it is finished. */
  #look(/** @type {Workspace} */ workspace, /** @type {string} */ id, /** @type {AbortSignal} */ signal) {
    const look = (this.looks.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      signal.throwIfAborted()
      let record = await this.records.get(id)
      if (!record) throw new Refusal(`The record of clip ${id} is gone.`)
      if (record.state === 'making') record = await this.records.put(seen(record, await api.read(await this.key(), String(record.clip), signal)))
      return record.state === 'made' ? this.#save(workspace, record, signal) : record
    })
    this.looks.set(id, look)
    return during(look, signal)
  }

  /** Fetches a finished clip and saves it in the workspace. */
  async #save(/** @type {Workspace} */ workspace, /** @type {ClipRecord} */ record, /** @type {AbortSignal} */ signal) {
    for (const wait of [...this.pace.fetch, 0]) {
      try {
        // A link may have ended since it was written down, so each try reads a new one.
        const clip = await api.read(await this.key(), String(record.clip), signal)
        record = await this.records.put(seen(record, clip))
        if (record.state !== 'made') break
        const bytes = await api.download(String(record.link), { size: clip.video.size_bytes, signal })
        return await this.records.put({ ...record, state: 'saved', file: await workspace.save(record.place, bytes, signal) })
      } catch (cause) {
        signal.throwIfAborted()
        if (!(cause instanceof api.ApiError) || !wait) throw cause
        await sleep(wait, undefined, { signal })
      }
    }
    return record
  }
}
