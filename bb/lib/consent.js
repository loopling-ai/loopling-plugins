// @ts-check
import { randomUUID } from 'node:crypto'
import { short } from './files.js'
import { dollars } from './models.js'

/** The question between a price and a payment: a form in the conversation, drawn by app.jsx. No setting turns it off. */
export class Consent {
  constructor(/** @type {import('@get-bb/plugin-sdk').BbPluginApi} */ bb) {
    this.bb = bb
    /**
     * The questions that are open, and whether the button for a yes was pressed on bb's page. bb's command line answers
     * forms too, and an agent may use it. A yes to a price is the person's, so only one from the page counts.
     * @type {Map<string, boolean>}
     */
    this.open = new Map()
  }

  /** The page says that the button for a yes was pressed. */
  pressed(/** @type {string} */ id) {
    if (this.open.has(id)) this.open.set(id, true)
  }

  /**
   * Asks whether a clip may be paid for.
   * @param {{ threadId: string, signal: AbortSignal, asked?: boolean }} call
   * @param {object} clip
   * @param {number} clip.usd
   * @param {string} clip.prompt
   * @param {string} clip.model
   * @param {number} clip.seconds
   * @param {string} clip.resolution
   * @param {string} [clip.ratio]
   * @param {number} [clip.pictures]
   * @param {boolean} [clip.silent]
   * @param {number} [clip.balance] what is on the account, said when it is less than the price
   * @param {number} [clip.others] clips in this folder that are still being made
   * @param {string} [clip.saved] where the very same clip was saved before
   * @param {boolean} [clip.again] its request went out before and got no clear answer
   * @returns {Promise<string | undefined>} what to tell the agent when the answer was not yes
   */
  async ask(call, { usd, prompt, model, seconds, resolution, ratio, pictures = 0, silent, balance, others = 0, saved, again }) {
    const price = dollars(usd)
    const facts = [
      model,
      `${seconds} s`,
      resolution,
      ratio,
      pictures > 0 && `${pictures} picture${pictures === 1 ? '' : 's'}`,
      silent && 'no sound',
    ].filter(Boolean).join(' · ')
    const notes = [
      balance !== undefined && balance < usd && `Your loopling balance is ${dollars(balance)}.`,
      others > 0 && `${others} other clip${others === 1 ? ' is' : 's are'} still being made here.`,
      saved && `The same clip was saved before as ${saved}.`,
      again && 'The first try got no clear answer. One clip is never charged twice.',
    ].filter(Boolean).join(' ')
    const id = randomUUID()
    const detail = `${facts}\n\n${short(prompt, 600)}`
    this.open.set(id, false)
    // From here on bb has answered the call, and what comes of it reaches the agent as a message.
    call.asked = true
    let result
    let pressed
    try {
      result = await this.bb.ui.requestInput({
        threadId: call.threadId,
        rendererId: 'price',
        title: again ? `Send the request for this clip again, for ${price}?` : `Make this clip for ${price}?`,
        payload: { id, price, prompt: short(prompt, 600), facts, notes },
        timeoutMs: 86_400_000,
        presentation: { label: { pending: `Asking about ${price} for a clip`, completed: `Yes to ${price} for a clip` } },
        describeSubmission: () => (this.open.get(id) ? { detail } : { title: `No yes to ${price} from bb's page`, detail }),
      }, { signal: call.signal })
    } finally {
      pressed = this.open.get(id)
      this.open.delete(id)
    }
    if (pressed && result.outcome === 'submitted' && /** @type {any} */ (result.value)?.yes === true) return undefined
    call.signal.throwIfAborted()
    const reason = result.outcome === 'submitted' ? 'elsewhere' : result.reason
    const why = reason === 'user'
      ? `The person said no to ${price} for this clip. Ask what they would like instead before you ask for a clip again.`
      : reason === 'elsewhere'
        ? `That answer did not come from the button in the form on bb's page, so it is not the person's yes to ${price}. Only they can give it, and only there.`
        : reason === 'timeout'
          ? `Nobody said within a day whether to spend ${price} on this clip.`
          : `The question whether to spend ${price} was taken back before an answer.`
    return `${why} Nothing was sent and nothing was charged.`
  }
}
