// @ts-check
/**
 * The three tools as the agent reads them. What they say is all the agent knows of loopling, so each one says what it is
 * for, what it costs, and what to do with its answer.
 */
import { Refusal, SECONDS } from './models.js'
import { problem } from './words.js'

/** @typedef {import('./clips.js').Clips} Clips */
/** @typedef {import('./clips.js').Call} Call */
/** @typedef {{ type: string, description: string, items?: { type: string } }} Field */

const PICTURE = "a path in this thread's folder, or a public https link"

const text = (/** @type {string} */ description) => ({ type: 'string', description })
const say = (/** @type {string} */ words) => [{ type: /** @type {const} */ ('text'), text: words }]
const schema = (/** @type {Record<string, Field>} */ properties, /** @type {string[]} */ required = []) =>
  ({ type: 'object', properties, required, additionalProperties: false })

/** What each type of a field is called, and whether a value is one. @type {Record<string, [string, (value: any) => boolean]>} */
const TYPES = {
  string: ['a text', (value) => typeof value === 'string'],
  integer: ['a whole number', Number.isInteger],
  boolean: ['true or false', (value) => typeof value === 'boolean'],
  array: ['a list of texts', (value) => Array.isArray(value) && value.every((one) => typeof one === 'string')],
}

/** bb hands over what the agent wrote as it is, so it is held against the tool's own schema first. */
function checked(/** @type {ReturnType<typeof schema>} */ { properties, required }, /** @type {any} */ input) {
  // An agent that has to name every field writes null where it means nothing.
  const args = Object.fromEntries(Object.entries(input ?? {}).filter(([, value]) => value !== null && value !== undefined))
  const wrong = required.filter((name) => !(name in args)).map((name) => `${name} is missing.`)
  for (const [name, value] of Object.entries(args)) {
    if (!Object.hasOwn(properties, name)) wrong.push(`There is no field ${name}.`)
    else if (!TYPES[properties[name].type][1](value)) wrong.push(`${name} has to be ${TYPES[properties[name].type][0]}.`)
  }
  if (wrong.length) throw new Refusal(`${wrong.join(' ')} Nothing was sent and nothing was charged.`)
  return args
}

/**
 * One tool for bb.
 * @param {object} tool
 * @param {string} tool.name
 * @param {string} tool.description
 * @param {[string, string]} tool.label while it runs, and after
 * @param {ReturnType<typeof schema>} tool.parameters
 * @param {(args: any, call: Call) => Promise<string>} tool.run
 */
const tool = ({ name, description, label: [pending, completed], parameters, run }) => ({
  name,
  description,
  parameters,
  presentation: { label: { pending, completed } },
  async execute(/** @type {unknown} */ input, /** @type {{ threadId: string, signal: AbortSignal }} */ { threadId, signal }) {
    /** @type {Call} */
    const call = { threadId, signal }
    try {
      return await run(checked(parameters, input), call)
    } catch (cause) {
      if (signal.aborted) throw cause
      // Once the person was asked, the answer travels as a message, and bb drops one that is marked as an error when the
      // agent is not at work. So from then on whatever went wrong is told in an ordinary answer.
      return call.asked ? problem(cause) : { content: say(problem(cause)), isError: true }
    }
  },
})

export const tools = (/** @type {Clips} */ clips) => [
  tool({
    name: 'loopling_make_clip',
    description: `Makes one short video clip with loopling, from a text alone or with pictures, and saves it as an MP4 file in this thread's folder. A clip costs money. bb shows the person its price in a form, and nothing is spent before they press yes there. Never answer that form yourself, by a command or in any other way. So call this as soon as you know what they want, and do not ask about the price yourself. Making a clip takes some minutes: tell the person, then end your turn. The result comes by itself as a message, whether they said yes or no. One call makes one clip. When a call broke off, do not repeat it: loopling_get_clip knows what became of it. Keep everything the person asked for; choose the rest yourself, and say what you chose.`,
    label: ['Preparing a clip', 'Prepared a clip'],
    parameters: schema({
      prompt: text('What the clip shows, written as one shot: who or what is in it, what happens, where, the light, the camera, and what is heard.'),
      model: text('An id or name from loopling_models. Leave it out unless the person wants a certain model or something that only some models take.'),
      seconds: { type: 'integer', description: `Its length. Left out: ${SECONDS}.` },
      resolution: text("Such as 480p, 720p or 1080p. Left out: the model's lowest-priced one. The price rises with it."),
      aspect_ratio: text('Such as 16:9, 9:16 or 1:1. Left out: 16:9, or the shape of the first frame.'),
      first_frame: text(`A picture the clip begins with: ${PICTURE}.`),
      last_frame: text(`A picture the clip ends with, together with a first frame: ${PICTURE}.`),
      reference_pictures: { type: 'array', items: { type: 'string' }, description: `Pictures of the people, things or places the clip should show, each ${PICTURE}. The prompt calls them image 1, image 2 and so on, in this order. Not together with frames.` },
      sound: { type: 'boolean', description: 'false makes a clip without sound. Left out: with sound.' },
      save_as: text("Where to save it in this thread's folder, such as clips/fox.mp4. Left out: named after the prompt. A file that is there is never replaced."),
    }, ['prompt']),
    run: (args, call) => clips.make(args, call),
  }),
  tool({
    name: 'loopling_get_clip',
    description: 'Says where a loopling clip stands. One that nothing follows any more, for example because bb was closed, is taken up again: this waits until it is finished, which can take minutes, and saves it. This costs nothing, with one exception: a request that got no clear answer is sent again only after the person says yes to its price, and it is charged once at most. Use it when the person asks about a clip, or when an answer or message tells you to, not to wait for a clip: its result comes by itself.',
    label: ['Looking after a clip', 'Looked after a clip'],
    parameters: schema({
      id: text("The id of a clip, from an earlier answer. Left out: every clip of this thread's folder that is not finished, and the last ones that are."),
    }),
    run: (args, call) => clips.get(args, call),
  }),
  tool({
    name: 'loopling_models',
    description: 'Lists the video models loopling has now: what a second costs in US dollars, which lengths, resolutions and aspect ratios each one makes, and which pictures it takes. This costs nothing. Call it when the person asks about models or prices, or wants something a model may not take.',
    label: ["Reading loopling's models", "Read loopling's models"],
    parameters: schema({}),
    run: (_args, call) => clips.models(call.signal),
  }),
]
