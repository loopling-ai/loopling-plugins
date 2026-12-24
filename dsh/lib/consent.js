// @ts-check
/**
 * The question between a price and a payment. On dsh's page it goes to the person through dsh's own approval service, so
 * it stands where every other question of dsh stands. No setting of this plugin turns it off.
 */
import { dollars } from './models.js'

const YES = 'Allow'
const NO = 'Reject'

/** @typedef {{ title: { en: string, zh: string }, detail: { en: string, zh: string } }} Question */

/**
 * The question itself, in both languages.
 * @param {object} clip
 * @param {number} clip.usd
 * @param {string} clip.model
 * @param {number} clip.seconds
 * @param {string} clip.resolution
 * @param {string} [clip.ratio]
 * @param {number} [clip.pictures]
 * @param {boolean} [clip.silent]
 * @param {number} [clip.balance] what is on the account, said when it is less than the price
 * @param {number} [clip.others] clips of this workspace that are still being made
 * @param {string} [clip.saved] where the very same clip was saved before
 * @param {boolean} [clip.again] its request went out before and got no clear answer
 * @returns {Question}
 */
export function question({ usd, model, seconds, resolution, ratio, pictures = 0, silent = false, balance, others = 0, saved, again = false }) {
  const price = dollars(usd)
  const low = balance !== undefined && balance < usd
  const line = (/** @type {(string | false | undefined)[]} */ ...parts) => parts.filter(Boolean).join(' · ')
  return {
    title: {
      en: again ? `Send the request for this clip again, for ${price}?` : `Make this clip for ${price}?`,
      zh: again ? `重新发送这段视频的请求，费用 ${price}？` : `生成这段视频，费用 ${price}？`,
    },
    detail: {
      en: line(
        model,
        `${seconds} s`,
        resolution,
        ratio,
        pictures > 0 && `${pictures} picture${pictures === 1 ? '' : 's'}`,
        silent && 'no sound',
        low && `your loopling balance is ${dollars(balance)}`,
        others > 0 && `${others} other clip${others === 1 ? ' is' : 's are'} still being made here`,
        saved && `the same clip was saved before as ${saved}`,
        again && 'the first try got no clear answer; one clip is never charged twice',
      ),
      zh: line(
        model,
        `${seconds} 秒`,
        resolution,
        ratio,
        pictures > 0 && `${pictures} 张图片`,
        silent && '无声',
        low && `你的 loopling 余额为 ${dollars(balance)}`,
        others > 0 && `这里还有 ${others} 段视频正在生成`,
        saved && `同样的视频之前已保存为 ${saved}`,
        again && '第一次请求没有得到明确答复；同一段视频不会重复扣费',
      ),
    },
  }
}

/**
 * Puts a question to the person and waits for the answer. "nobody" means there is no one to ask: a run without a
 * person at it, a subagent, or a client that cannot show the question.
 * @param {any} ctx
 * @param {any} exec
 * @param {Question} question
 * @returns {Promise<{ answer: 'yes' | 'no' | 'stopped' | 'nobody', words?: string }>}
 */
export async function ask(ctx, exec, { title, detail }) {
  const { agent, signal } = exec
  const approval = ctx.get('approval')
  // An approval carries its words only to dsh's own page. A client on ACP is shown "Allow once" and nothing else, and a
  // yes to that is no yes to a price.
  const page = ctx.get('connection')
  // With approvals switched off, dsh answers them "no" without asking anyone. That switch is about what the agent may do
  // by itself. A price is still the person's to accept, so it reaches them as a plain question instead.
  const off = (approval?.overrideOf?.(agent.session) ?? approval?.config?.policy) === 'never'
  if (approval && page && !off) {
    const both = { en: `${title.en} ${detail.en}`, zh: `${title.zh}${detail.zh}` }
    const outcome = await approval.request({ agent, toolName: exec.name, callId: exec.callId, reason: both.en, displayReason: both, signal })
    if (outcome === 'allowed-once') return { answer: 'yes' }
    if (outcome === 'rejected') return { answer: 'no' }
    return { answer: outcome === 'cancelled' ? 'stopped' : 'nobody' }
  }
  const questions = ctx.get('userQuestions')
  if (!questions) return { answer: 'nobody' }
  try {
    const { answers } = await questions.ask({
      agent,
      signal,
      questions: [{
        id: 'price',
        question: title.en,
        detail: detail.en,
        options: [{ label: YES }, { label: NO }],
        intent: { kind: 'approval', approve: YES, reject: NO, display: { question: title, detail } },
      }],
    })
    const given = answers.find((/** @type {any} */ one) => one.id === 'price')
    const words = given?.custom?.trim() || undefined
    // Where dsh shows this as an ordinary question, the person can write instead of choosing. Only the button is a yes.
    return given?.selected?.includes(YES) && !words ? { answer: 'yes' } : { answer: 'no', words }
  } catch (cause) {
    const code = /** @type {any} */ (cause)?.code
    if (signal.aborted || code === 'ASK_ABORTED') return { answer: 'stopped' }
    if (code === 'ASK_CANCELLED') return { answer: 'no' }
    if (['NO_PROVIDER', 'DELEGATED_CALLER', 'CALLER_NOT_LIVE'].includes(code)) return { answer: 'nobody' }
    throw cause
  }
}
