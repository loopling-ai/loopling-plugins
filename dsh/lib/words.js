// @ts-check
/**
 * What the agent is told about a clip and about anything that went wrong. It passes this on in the person's language, so
 * each text says where the clip stands, what was charged, and what to do next, if there is anything to do.
 */
import { ApiError, PAGES } from './api.js'
import { dollars } from './models.js'

/** @typedef {import('./records.js').ClipRecord} ClipRecord */

const clock = (/** @type {number} */ seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** How far along a clip is, in figures alone, so that it reads the same in every language: "1:20 / ~2:00". */
export function progressOf(/** @type {ClipRecord} */ record) {
  const passed = clock(Math.max(0, Date.now() - (record.began ?? record.asked)) / 1000)
  return record.estimate ? `${passed} / ~${clock(record.estimate)}` : passed
}

function about(/** @type {number | undefined} */ seconds) {
  if (!seconds) return 'a few minutes'
  const minutes = Math.round(seconds / 60)
  return minutes < 1 ? 'less than a minute' : `about ${minutes} minute${minutes === 1 ? '' : 's'}`
}

/** What a clip cost. Silent while that is not known: an unknown charge is not a charge of zero. */
function chargeOf(/** @type {ClipRecord} */ record) {
  if (record.charged === undefined) return ''
  return record.charged > 0 ? ` ${dollars(record.charged)} was charged.` : ' Nothing was charged.'
}

/**
 * Where a clip stands, in words.
 * @param {ClipRecord} record
 * @param {boolean} followed whether a job of this session follows it
 */
export function words(record, followed) {
  const id = `Clip ${record.clip ?? record.id}`
  const what = [record.model, record.seconds && `${record.seconds} s`, record.resolution].filter(Boolean).join(', ')
  switch (record.state) {
    case 'sending':
      return `${id} (${what}): its request got no clear answer${record.why ? ` (${record.why.replace(/\.$/, '')})` : ''}, so nobody can say yet whether it is being made. Call loopling_get_clip with this id to find out: the same request goes out again, and one clip is never charged twice.`
    case 'making':
      return `${id} (${[what, record.usd !== undefined && dollars(record.usd)].filter(Boolean).join(', ')}) is being made. One like it takes ${about(record.estimate)}. ${followed
        ? `It will be saved as ${record.place}, and a message about it comes here by itself. Tell the person, then end your turn: do not wait for it and do not ask for it again.`
        : `No job follows it, so call loopling_get_clip with this id after that time to save it as ${record.place}. That costs nothing.`}`
    case 'made':
      return `${id} (${what}) is finished but not saved here yet.${chargeOf(record)} ${followed
        ? `It is being saved as ${record.place}, and a message about it comes here by itself.`
        : 'Call loopling_get_clip with this id to save it. That costs nothing.'}`
    case 'saved': {
      const link = record.link && Date.parse(record.linkEnds ?? '') > Date.now() ? ` Anyone with this link can open it until ${record.linkEnds?.slice(0, 10)}: ${record.link}` : ''
      return `${id} (${what}) is saved as ${record.file}.${chargeOf(record)}${link}`
    }
    case 'cancelled':
      return `${id} (${what}) was cancelled before its render began. Nothing was charged.`
    default:
      return `${id} (${what}) ended without a file. ${record.why ?? ''}${chargeOf(record)}`
  }
}

/**
 * A clip as the tools give it back.
 * @typedef {object} ClipView
 * @property {string} id
 * @property {ClipRecord['state']} state
 * @property {string} [clip]
 * @property {string} [model]
 * @property {number} [seconds]
 * @property {string} [resolution]
 * @property {number} [price_usd]
 * @property {number} [charged_usd]
 * @property {string} [file]
 * @property {string} [link]
 * @property {string} [link_ends]
 * @property {string} [why]
 */

/**
 * @param {ClipRecord} record
 * @returns {ClipView}
 */
export function viewOf(record) {
  const view = {
    id: record.id,
    clip: record.clip,
    state: record.state,
    model: record.model,
    seconds: record.seconds,
    resolution: record.resolution,
    price_usd: record.usd,
    charged_usd: record.charged,
    file: record.file,
    link: record.link,
    link_ends: record.linkEnds,
    why: record.why,
  }
  // dsh turns an answer away that has an empty field in it.
  return /** @type {any} */ (Object.fromEntries(Object.entries(view).filter(([, value]) => value != null)))
}

/** What helps against something loopling said no to, beside its own words. */
function helpFor(/** @type {unknown} */ cause) {
  if (!(cause instanceof ApiError)) return ''
  if (cause.status === 401 || cause.status === 403) {
    return ` loopling did not accept the API key saved in dsh. The person can save another one on dsh's Plugins page, under loopling. Keys are made at ${PAGES.keys}`
  }
  if (cause.status === 402 && cause.code === 'key_ink_limit_reached') {
    // The key's own limit is raised on the keys page. Money on the account does not lift it.
    return `${cause.message.includes(PAGES.keys) ? '' : ` It is raised at ${PAGES.keys}.`} A top-up does not lift it.`
  }
  if (cause.status === 402) {
    const link = typeof cause.detail.top_up_url === 'string' ? cause.detail.top_up_url : PAGES.billing
    return cause.message.includes(link) ? '' : ` Top up: ${link}`
  }
  return cause.retryAfter ? ` Try again in ${Math.ceil(cause.retryAfter)} seconds.` : ''
}

const saidBy = (/** @type {any} */ cause) => String(cause?.message ?? cause)

/** What went wrong, and what helps. */
export const problem = (/** @type {unknown} */ cause) => saidBy(cause) + helpFor(cause)

/** The same where no request for a clip had gone out, or loopling turned it down. */
export const unpaid = (/** @type {unknown} */ cause) => `${saidBy(cause)} Nothing was charged.${helpFor(cause)}`

/**
 * What a look at all clips says when it has none to show. A saved clip whose file is gone is left out, but not kept
 * quiet about: it is saved again when it is asked for by its id.
 * @param {ClipRecord[]} all every clip of this workspace
 * @param {string} place where the clips belong
 */
export function noneLeft(all, place) {
  const gone = all.filter((one) => one.state === 'saved').map((one) => one.clip ?? one.id)
  if (!gone.length) return `No clip was made in this ${place} yet.`
  return gone.length === 1
    ? `No clip is being made in this ${place}, and the file of the one saved here is gone. It is saved again when it is asked for by its id, ${gone[0]}.`
    : `No clip is being made in this ${place}, and the files of the ${gone.length} saved here are gone. Each is saved again when it is asked for by its id: ${gone.slice(-5).join(', ')}.`
}
