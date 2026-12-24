// @ts-check
/**
 * What the agent is told about a clip and about anything that went wrong. It passes this on in the person's language, so
 * each text says where the clip stands, what was charged, and what to do next, if there is anything to do.
 */
import { ApiError, PAGES } from './api.js'
import { dollars } from './models.js'

/** @typedef {import('./records.js').ClipRecord} ClipRecord */
/** @typedef {import('./folder.js').Folder} Folder */

const clock = (/** @type {number} */ seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** How far along a clip is: "for 1:20, one like it takes about 2:00". */
function progressOf(/** @type {ClipRecord} */ record) {
  const passed = clock(Math.max(0, Date.now() - (record.began ?? record.asked)) / 1000)
  return record.estimate ? `for ${passed}; one like it takes about ${clock(record.estimate)}` : `for ${passed}`
}

/** What a clip cost. Silent while that is not known: an unknown charge is not a charge of zero. */
function chargeOf(/** @type {ClipRecord} */ record) {
  if (record.charged === undefined) return ''
  return record.charged > 0 ? ` ${dollars(record.charged)} was charged.` : ' Nothing was charged.'
}

function linkOf(/** @type {ClipRecord} */ record) {
  const open = record.link && Date.parse(record.linkEnds ?? '') > Date.now()
  return open ? ` Anyone with this link can open it until ${record.linkEnds?.slice(0, 10)}: ${record.link}` : ''
}

/**
 * A file as bb links it in a message: its path in backticks, which bb turns into a link that opens the file. bb 0.52
 * draws no player for a video, and an image line for one comes out as a broken picture.
 */
export const shown = (/** @type {string} */ file) => `\`${file.replaceAll('`', '')}\``

/**
 * Where a clip stands, in words.
 * @param {ClipRecord} record
 * @param {Folder} folder
 * @param {boolean} [followed] whether another call follows it and will tell what came of it
 */
export function words(record, folder, followed) {
  const id = `Clip ${record.clip ?? record.id}`
  const what = [record.model, record.seconds && `${record.seconds} s`, record.resolution].filter(Boolean).join(', ')
  switch (record.state) {
    case 'sending':
      return `${id} (${what}): its request got no clear answer${record.why ? ` (${record.why.replace(/\.$/, '')})` : ''}, so nobody can say yet whether it is being made. Call loopling_get_clip with this id to find out: the same request goes out again, and one clip is never charged twice.`
    case 'making':
      return `${id} (${what}) has been in the making ${progressOf(record)}. ${followed
        ? `Another call follows it and saves it as ${record.place}; its result goes by itself to the thread that call came from. Do not wait for it and do not ask for it again.`
        : `loopling_get_clip with this id waits for it and saves it as ${record.place}. That costs nothing.`}`
    case 'made':
      return `${id} (${what}) is finished but not saved yet.${chargeOf(record)}${linkOf(record)}`
    case 'saved':
      return `${id} (${what}) is saved as ${record.file}.${chargeOf(record)} To show it to the person, name it in your answer as ${shown(String(record.file))}, which bb turns into a link that opens it.${linkOf(record)}${folder.goes ? ' bb made this folder for the thread and can remove it once the thread is archived: tell the person to commit the clip or copy it out if they want to keep it.' : ''}`
    case 'cancelled':
      return `${id} (${what}) was cancelled before its render began. Nothing was charged.`
    default:
      return `${id} (${what}) ended without a file. ${record.why ?? ''}${chargeOf(record)}`
  }
}

/** What helps against something loopling said no to, beside its own words. */
function helpFor(/** @type {unknown} */ cause) {
  if (!(cause instanceof ApiError)) return ''
  if (cause.status === 401 || cause.status === 403) {
    return ` loopling did not accept the API key saved in bb. The person can save another one in bb's settings, under Installed plugins, loopling. Keys are made at ${PAGES.keys}`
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
 * @param {ClipRecord[]} all every clip of this folder
 * @param {string} place where the clips belong
 */
export function noneLeft(all, place) {
  const gone = all.filter((one) => one.state === 'saved').map((one) => one.clip ?? one.id)
  if (!gone.length) return `No clip was made in this ${place} yet.`
  return gone.length === 1
    ? `No clip is being made in this ${place}, and the file of the one saved here is gone. It is saved again when it is asked for by its id, ${gone[0]}.`
    : `No clip is being made in this ${place}, and the files of the ${gone.length} saved here are gone. Each is saved again when it is asked for by its id: ${gone.slice(-5).join(', ')}.`
}
