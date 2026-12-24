// @ts-check
/**
 * What loopling's video models take and what a second of each costs, read from its live list whenever it is needed. No
 * price, length or limit is written in this package, so a new model or price needs no new version of it.
 */

/** Something this plugin will not send, said before anything is sent or charged. */
export class Refusal extends Error {
  constructor(/** @type {string} */ message) {
    super(message)
    this.name = 'LooplingRefusal'
    this.code = 'LOOPLING_REFUSED'
  }
}

/** The length asked for when nobody named one. A model whose shortest clip is longer gets that instead. */
export const SECONDS = 5

/**
 * One model, as the rest of the plugin reads it.
 * @typedef {object} Model
 * @property {string} id
 * @property {string} name
 * @property {Record<string, number>} rates US dollars a second by resolution, for the resolutions open now, lowest price first
 * @property {string[]} closed resolutions it has that take no new clips right now
 * @property {[number, number]} seconds shortest and longest clip
 * @property {string[]} ratios
 * @property {string[]} adaptiveNeedsFrame resolutions at which the ratio "adaptive" needs a first frame
 * @property {0 | 1 | 2} frames 0: none, 1: a first frame, 2: a first and a last frame
 * @property {number} references how many reference pictures it takes
 * @property {boolean} alwaysSound it cannot leave the sound out
 * @property {number} promptLength longest prompt, in characters
 */

const numbers = (/** @type {unknown} */ value) =>
  Object.entries(value && typeof value === 'object' ? value : {}).filter((entry) => typeof entry[1] === 'number' && entry[1] >= 0)

/** Reads one entry of the list, at the prices of an account's volume tier when it has one. */
function modelOf(/** @type {any} */ entry, /** @type {string | undefined} */ tier) {
  const limits = entry.constraints ?? {}
  const pricing = entry.pricing ?? {}
  const own = tier && pricing.volume_tiers?.find?.((/** @type {any} */ line) => line.tier === tier)
  const open = (/** @type {string} */ resolution) => entry.available !== false && entry.availability?.resolutions?.[resolution] !== false
  const rates = numbers({ ...pricing.usd_payg_per_second, ...own?.usd_payg_per_second }).sort((a, b) => a[1] - b[1])
  return /** @type {Model} */ ({
    id: entry.id,
    name: typeof entry.label === 'string' ? entry.label : entry.id,
    rates: Object.fromEntries(rates.filter(([resolution]) => open(resolution))),
    closed: rates.map(([resolution]) => resolution).filter((resolution) => !open(resolution)),
    seconds: [limits.duration_seconds?.min ?? 1, limits.duration_seconds?.max ?? 60],
    ratios: limits.aspect_ratios ?? [],
    adaptiveNeedsFrame: limits.adaptive_needs_first_frame ?? [],
    frames: limits.frames === false ? 0 : limits.last_frame === false ? 1 : 2,
    references: limits.references?.images ?? 0,
    alwaysSound: limits.sound_always === true,
    promptLength: limits.max_prompt_chars ?? Infinity,
  })
}

/**
 * The video models of the live list.
 * @param {any[]} list
 * @param {string} [tier] the account's volume tier
 */
export const videoModels = (list, tier) =>
  list.filter((entry) => entry?.type === 'video' && typeof entry.id === 'string').map((entry) => modelOf(entry, tier))

const isOpen = (/** @type {Model} */ model) => Object.keys(model.rates).length > 0
const plain = (/** @type {string} */ name) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const amount = (/** @type {number} */ count, /** @type {string} */ thing) => `${count} ${thing}${count === 1 ? '' : 's'}`
const either = (/** @type {string[]} */ names) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : (names[0] ?? '')

/** Dollars for a clip, rounded up to the cent as loopling bills it. */
export const priceOf = (/** @type {number} */ rate, /** @type {number} */ seconds) =>
  Math.ceil(Number((rate * seconds * 100).toFixed(6))) / 100

export const dollars = (/** @type {number} */ usd) => `$${usd.toFixed(2)}`
const perSecond = (/** @type {number} */ usd) => `$${Number(usd.toFixed(4))}`

const find = (/** @type {Model[]} */ list, /** @type {string} */ name) =>
  list.find((model) => plain(model.id) === plain(name) || plain(model.name) === plain(name))

/** The model used when nobody names one: the one that was set, or the lowest-priced while that takes no new clips. */
export function usualOf(/** @type {Model[]} */ list, /** @type {string} */ usual) {
  const open = list.filter(isOpen)
  return find(open, usual) ?? open.sort((a, b) => Object.values(a.rates)[0] - Object.values(b.rates)[0]).at(0)
}

/** The model someone named by its id or its name, or the usual one. */
export function pick(/** @type {Model[]} */ list, /** @type {string | undefined} */ wanted, /** @type {string} */ usual) {
  if (wanted) {
    const open = list.filter(isOpen)
    const found = find(list, wanted)
    if (!found) throw new Refusal(`loopling has no video model called ${wanted}. It has ${either(open.map((model) => model.id))}.`)
    if (!isOpen(found)) throw new Refusal(`${found.name} takes no new clips right now. Open now: ${either(open.map((model) => model.id))}.`)
    return found
  }
  const found = usualOf(list, usual)
  if (!found) throw new Refusal('loopling takes no new clips right now. Try again later.')
  return found
}

/** What a model takes, in one line. */
export function takes(/** @type {Model} */ model) {
  const prices = Object.entries(model.rates).map(([resolution, rate]) => `${resolution} ${perSecond(rate)}/s`)
  const pictures = [['a first frame', 'a first and a last frame'][model.frames - 1], model.references && `up to ${amount(model.references, 'reference picture')}`]
  return [
    prices.join(', ') || 'takes no new clips right now',
    `${model.seconds[0]} to ${model.seconds[1]} seconds`,
    model.ratios.join(' '),
    pictures.filter(Boolean).join(', or ') || 'text only',
    model.alwaysSound ? 'always with sound' : 'with or without sound',
  ].filter(Boolean).join('; ')
}

/**
 * A clip as someone asked for it. What they left out is absent.
 * @typedef {object} Wish
 * @property {string} prompt
 * @property {number} [seconds]
 * @property {string} [resolution]
 * @property {string} [ratio]
 * @property {boolean} [sound]
 * @property {boolean} first has a first frame
 * @property {boolean} last has a last frame
 * @property {number} references how many reference pictures it has
 */

/**
 * Settles a wish on one model: every setting a value the model takes, and the price. Refuses, with what the model does
 * take, anything it does not: all of it at once, so that one more try is enough.
 * @param {Model} model
 * @param {Wish} wish
 */
export function settle(model, wish) {
  const [shortest, longest] = model.seconds
  const seconds = wish.seconds ?? Math.min(Math.max(SECONDS, shortest), longest)
  const resolution = wish.resolution?.toLowerCase() ?? Object.keys(model.rates)[0]
  const ratio = wish.ratio?.toLowerCase()
  /** @type {string[]} */
  const wrong = []
  if (!wish.prompt.trim()) wrong.push('The prompt is empty.')
  if (wish.prompt.length > model.promptLength) wrong.push(`The prompt has ${wish.prompt.length} characters; ${model.name} takes up to ${model.promptLength}.`)
  if (model.closed.includes(resolution)) wrong.push(`${model.name} takes no new ${resolution} clips right now. Open now: ${either(Object.keys(model.rates))}.`)
  else if (!(resolution in model.rates)) wrong.push(`${model.name} makes ${either(Object.keys(model.rates))}, not ${wish.resolution}.`)
  if (!Number.isInteger(seconds) || seconds < shortest || seconds > longest) wrong.push(`${model.name} makes clips of ${shortest} to ${longest} whole seconds, not ${seconds}.`)
  if (ratio && !model.ratios.includes(ratio)) wrong.push(`${model.name} makes the aspect ratios ${either(model.ratios)}, not ${wish.ratio}.`)
  else if (ratio === 'adaptive' && !wish.first && model.adaptiveNeedsFrame.includes(resolution)) wrong.push(`At ${resolution}, ${model.name} follows a first frame's shape only when it gets one: give a first frame or a fixed aspect ratio.`)
  if (wish.last && !wish.first) wrong.push('A last frame needs a first frame.')
  if ((wish.first || wish.last) && wish.references) wrong.push('A clip starts from frames or from reference pictures, not from both.')
  else if (wish.first && model.frames === 0) wrong.push(`${model.name} takes no first frame${model.references ? `; it takes up to ${amount(model.references, 'reference picture')}` : ''}.`)
  else if (wish.last && model.frames === 1) wrong.push(`${model.name} takes a first frame, but no last frame.`)
  else if (wish.references && !model.references) wrong.push(`${model.name} takes no reference pictures.`)
  else if (wish.references > model.references) wrong.push(`${model.name} takes up to ${amount(model.references, 'reference picture')}, not ${wish.references}.`)
  if (wish.sound === false && model.alwaysSound) wrong.push(`${model.name} always makes sound.`)
  if (wrong.length) throw new Refusal(`${wrong.join(' ')} loopling_models lists what each model takes. Nothing was sent and nothing was charged.`)
  return { seconds, resolution, ratio, usd: priceOf(model.rates[resolution], seconds) }
}
