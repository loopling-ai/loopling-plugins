// @ts-check
/**
 * The three tools as the agent reads them. What they say is all the agent knows of loopling, so each one says what it is
 * for, what it costs, and what to do with its answer.
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ApiError } from './api.js'
import { Refusal, SECONDS } from './models.js'
import { problem } from './words.js'

/** @typedef {import('./clips.js').Clips} Clips */

const text = (/** @type {string} */ description) => /** @type {const} */ ({ type: 'string', description })
const say = (/** @type {string} */ words) => [{ type: /** @type {const} */ ('text'), text: words }]

const PICTURE = 'a path in the workspace, or a public https link'

const CLIP = /** @type {const} */ ({
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true, description: 'Finds this clip again with loopling_get_clip.' },
    clip: { type: 'string', description: "loopling's own id for it, once it has one." },
    state: { type: 'string', required: true, enum: ['sending', 'making', 'made', 'saved', 'failed', 'cancelled'] },
    model: { type: 'string' },
    seconds: { type: 'number' },
    resolution: { type: 'string' },
    price_usd: { type: 'number', description: 'The price the person said yes to.' },
    charged_usd: { type: 'number', description: 'What was charged, once that is known.' },
    file: { type: 'string', description: 'Where it is saved, from the workspace folder.' },
    link: { type: 'string', description: 'A link anyone can open until link_ends.' },
    link_ends: { type: 'string' },
    why: { type: 'string', description: 'Why there is no file.' },
  },
})

/** What the two clip tools give back. The ids also go to dsh's browser page, which shows each clip where it was made. */
const CLIPS = {
  schema: /** @type {const} */ ({
    type: 'object',
    additionalProperties: false,
    properties: {
      clips: { type: 'array', required: true, items: CLIP },
      text: { type: 'string', required: true },
    },
  }),
  render: (/** @type {any} */ _args, /** @type {any} */ value) => say(value.text),
  presentationMeta: (/** @type {any} */ _args, /** @type {any} */ value) => ({ loopling: value.clips.map((/** @type {any} */ clip) => clip.id) }),
}

/**
 * Runs a tool for the conversation it was called in, and puts what loopling said into words the agent can pass on.
 * @template A, V
 * @param {(args: A, exec: any) => Promise<V>} run
 * @returns {(args: A, exec: any) => Promise<V>}
 */
const told = (run) => async (args, exec) => {
  if (!exec.agent) throw new Refusal('A clip is made for a conversation, and this call came from none.')
  try {
    return await run(args, exec)
  } catch (cause) {
    exec.signal.throwIfAborted()
    throw cause instanceof ApiError ? new Refusal(problem(cause)) : cause
  }
}

export const tools = (/** @type {Clips} */ clips) => [
  defineTool({
    name: 'loopling_make_clip',
    description: `Makes one short video clip with loopling, from a text alone or with pictures, and saves it in the workspace as an MP4 file. A clip costs money. dsh shows the person its price and asks them before anything is spent, so call this as soon as you know what they want and do not ask about the price yourself. The clip is made in the background and takes some minutes: tell the person, then end your turn. A message comes by itself once it is saved. One call makes one clip. When a call broke off without an answer, do not repeat it: loopling_get_clip knows what became of it. Keep everything the person asked for; choose the rest yourself, and say what you chose.`,
    parameters: {
      prompt: { type: 'string', required: true, description: 'What the clip shows, written as one shot: who or what is in it, what happens, where, the light, the camera, and what is heard.' },
      model: text('An id or name from loopling_models. Leave it out unless the person wants a certain model or something that only some models take.'),
      seconds: { type: 'integer', description: `Its length. Left out: ${SECONDS}.` },
      resolution: text("Such as 480p, 720p or 1080p. Left out: the model's lowest-priced one. The price rises with it."),
      aspect_ratio: text('Such as 16:9, 9:16 or 1:1. Left out: 16:9, or the shape of the first frame.'),
      first_frame: text(`A picture the clip begins with: ${PICTURE}.`),
      last_frame: text(`A picture the clip ends with, together with a first frame: ${PICTURE}.`),
      reference_pictures: { type: 'array', items: { type: 'string' }, description: `Pictures of the people, things or places the clip should show, each ${PICTURE}. The prompt calls them image 1, image 2 and so on, in this order. Not together with frames.` },
      sound: { type: 'boolean', description: 'false makes a clip without sound. Left out: with sound.' },
      save_as: text('Where to save it in the workspace, such as clips/fox.mp4. Left out: named after the prompt. A file that is there is never replaced.'),
      take: { type: 'integer', description: 'Only to make the very same clip again while the first is not finished: 2 for the second, 3 for the third.' },
    },
    output: CLIPS,
    execute: told((args, exec) => clips.make(args, exec)),
  }),
  defineTool({
    name: 'loopling_get_clip',
    description: 'Says where a loopling clip stands, and takes it up again when nothing follows it any more, for example after dsh was closed: it is saved in the workspace once it is finished. This costs nothing, with one exception: a request that got no clear answer is sent again only after the person says yes to its price, and it is charged once at most. Use it when the person asks about a clip, or when an answer or message tells you to, not to wait for a clip: a message comes by itself.',
    parameters: {
      id: text('The id of a clip, from an earlier answer. Left out: every clip of this workspace that is not finished, and the last ones that are saved.'),
    },
    output: CLIPS,
    execute: told((args, exec) => clips.get(args, exec)),
  }),
  defineTool({
    name: 'loopling_models',
    description: 'Lists the video models loopling has now: what a second costs in US dollars, which lengths, resolutions and aspect ratios each one makes, and which pictures it takes. This costs nothing. Call it when the person asks about models or prices, or wants something a model may not take.',
    parameters: {},
    output: {
      schema: /** @type {const} */ ({
        type: 'object',
        additionalProperties: false,
        properties: {
          models: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                name: { type: 'string', required: true },
                takes: { type: 'string', required: true, description: 'What a second costs, and what the model takes.' },
                usual: { type: 'boolean', required: true, description: 'Whether a clip is made with it when nobody names a model.' },
              },
            },
          },
        },
      }),
      render: (_args, { models }) => say(models.map((model) => `- ${model.id} (${model.name}${model.usual ? ', used when nobody names a model' : ''}): ${model.takes}`).join('\n')),
    },
    host: 'independent',
    isConcurrencySafe: () => true,
    execute: async (_args, exec) => {
      try {
        return { models: await clips.models(exec.signal) }
      } catch (cause) {
        exec.signal.throwIfAborted()
        throw cause instanceof ApiError ? new Refusal(problem(cause)) : cause
      }
    },
  }),
]
