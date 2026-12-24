// @ts-check
/**
 * loopling for bb: three tools with which an agent makes video clips on the person's own loopling account.
 */
import path from 'node:path'
import { PAGES } from './lib/api.js'
import { Clips } from './lib/clips.js'
import { tools } from './lib/tools.js'

/** What a call from the page has to look like, in the one form bb takes: a Standard Schema. */
const shape = (/** @type {(value: any) => boolean} */ fits) => ({
  '~standard': {
    version: /** @type {const} */ (1),
    vendor: 'loopling',
    validate: (/** @type {any} */ value) => (fits(value) ? { value } : { issues: [{ message: 'not what this call takes' }] }),
  },
})

export default function loopling(/** @type {import('@get-bb/plugin-sdk').BbPluginApi} */ bb) {
  const settings = bb.settings.define({
    apiKey: {
      type: 'string',
      label: 'loopling API key',
      description: `Your loopling account pays for each clip, after you say yes to its price. Make a key at ${PAGES.keys} after your first top-up. bb keeps it on this computer, and it is sent to loopling.ai only.`,
      secret: true,
    },
    model: {
      type: 'string',
      label: 'Default model',
      description: `The model a clip is made with when nobody names one, by its id. All of them, with their prices: ${PAGES.prices}`,
      default: 'happywan',
    },
    folder: {
      type: 'string',
      label: 'Folder for clips',
      description: 'Where clips are saved, inside the folder a thread works in.',
      default: 'clips',
    },
  })
  const clips = new Clips(bb, path.join(bb.storage.experimental_directory(), 'clips'), () => settings.get())
  bb.onDispose(() => clips.close())
  for (const tool of tools(clips)) bb.agents.registerTool(tool)
  const one = shape((asked) => typeof asked?.id === 'string')
  const nothing = shape((value) => value === null)
  bb.rpc.register({
    making: { input: shape((asked) => typeof asked?.threadId === 'string'), output: shape(Array.isArray) },
    takeBack: { input: one, output: nothing },
    pressedYes: { input: one, output: nothing },
  }, {
    making: (/** @type {any} */ { threadId }) => clips.making(threadId),
    takeBack: async (/** @type {any} */ { id }) => {
      await clips.takeBack(id)
      return null
    },
    pressedYes: (/** @type {any} */ { id }) => {
      clips.consent.pressed(id)
      return null
    },
  })
}
