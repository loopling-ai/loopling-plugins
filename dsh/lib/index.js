// @ts-check
/**
 * loopling as a plugin of dsh: three tools for the agent, the settings they use, and what the browser half reads. This
 * file only plugs these into dsh; a clip's way from the wish to the file is in clips.js.
 */
import z from '@deepseek-ai/schemastery'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { Clips } from './clips.js'
import { routes } from './routes.js'
import { tools } from './tools.js'

export const name = 'loopling'

/** Without these no clip can be made. Approvals, questions, jobs and the web connection are used where dsh has them. */
export const inject = ['tools', 'fs', 'credentials', 'workingDirectory']

export const Config = z.object({
  apiKeyEnv: z.string().role('credential-ref').default('LOOPLING_API_KEY').description('The credential that holds the loopling API key. The key itself is never in this file.').volatile(),
  defaultModel: z.string().default('happywan').description('The model a clip is made with when nobody names one.').volatile(),
  folder: z.string().default('clips').description('The workspace folder clips are saved in.').volatile(),
})

export function apply(/** @type {any} */ ctx, /** @type {any} */ config) {
  const clips = new Clips(ctx, {
    folder: dshHomePath('data', 'dsh-plugin-loopling', 'clips'),
    key: async () => (await ctx.credentials.resolve(credentialRef(config.apiKeyEnv.get())))?.value,
    usual: () => config.defaultModel.get(),
    saveTo: () => config.folder.get(),
  })
  ctx.effect(() => () => clips.close(), 'loopling: the clips being followed')
  for (const tool of tools(clips)) ctx.tools.register(tool)
  ctx.inject(['connection'], (/** @type {any} */ web) => {
    for (const route of routes(clips)) web.connection.fetch.register(route)
  })
}
