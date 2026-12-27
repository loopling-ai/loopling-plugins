# loopling for DeepSeek Harness

English | [中文](README.zh.md)

Ask for a video clip in a [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (dsh) conversation. dsh shows you its price, you say yes, and the clip is saved in your workspace.

![A clip that was made in a dsh conversation, playing under the answer](screenshots/clip.png)

[loopling](https://loopling.ai/developers) makes video clips from words and pictures, through an API that you pay for as you use it. The clips are made on your own loopling account, and its balance pays for each one. The plugin is made by loopling too.

## Set up

1. Add the plugin in a terminal:

   ```sh
   dsh plugin --profile web add github:loopling-ai/loopling-plugins#path:/dsh
   ```

   Or on dsh's web page: open **Plugins → Add plugin**, enter `github:loopling-ai/loopling-plugins#path:/dsh`, press **Install** and then **Enable now**. Both ways need [pnpm](https://pnpm.io/installation) on your computer, and neither needs a restart.
2. Make an API key at https://loopling.ai/developers/keys. You can create one after your first top-up, and give it a spending limit there.
3. In dsh, open **Plugins → loopling**, put the key in and press **Save**. The page tells you at once whether the key works and what is left on the account.

A key in the environment works as well, as `LOOPLING_API_KEY`.

## Use

Say what you want to see:

- Make a 5-second clip: a red fox runs through fresh snow at dawn.
- Make hero.png move: she looks up and smiles.
- Use front.png and side.png, and show her crossing a wet street at night. 9:16, 8 seconds.
- Which video models are there, and what do they cost?
- Where is my clip?

A picture is a file in the workspace or a public https link. It can be the first frame, the last frame, or a reference for how someone or something looks.

What you leave open is chosen for you: 5 seconds, 16:9, with sound, the model HappyWan at its lowest-priced resolution. You can set another default model and another folder on the plugin's page.

## What it costs

A clip costs its seconds times the model's price per second at that resolution. The plugin reads the prices from loopling each time. To see them before you have a key, ask "Which video models are there, and what do they cost?", or look at https://loopling.ai/developers/pricing.

Before each clip dsh asks you, with the price in dollars, the model, the length and the resolution. Your prompt and your pictures go to loopling only after your yes. No setting turns this question off, and it also comes when dsh runs with full access. Where dsh cannot show you the question, as in an editor that runs dsh over ACP, no clip is made, and the agent is told why.

A clip that fails, or that you cancel in time, is not charged.

## While it is being made

A clip takes some minutes, so it runs as one of dsh's background jobs and you can go on with something else. When it is finished, it is saved in the folder `clips`, or where you said, never over a file that is there. It plays under the answer, with what was charged and a link that anyone can open for 7 days.

To cancel a clip, stop its background job; dsh asks you to press stop a second time. Before the render begins, that cancels the clip. After that, the clip is finished, saved and charged all the same.

## When something goes wrong

- **loopling turns a request down** (no balance, a key at its spending limit, too many at once, a prompt its content check refuses): you see its own message, and nothing is charged. What a model does not take is said before anything is sent.
- **dsh is closed or crashes while a clip is being made**: ask "Where is my clip?" in any conversation of the same workspace. It is picked up where it was, and that costs nothing.
- **A request gets no clear answer**, because the connection broke or dsh was killed at that moment: ask for the clip. After your yes to its price, the same request goes out again under the same `Idempotency-Key`, so one clip is never charged twice.
- **The download fails, or you deleted the file**: ask for the clip by its id, and it is saved again; "Where is my clip?" tells you the id. loopling keeps each clip until you delete it there ([how long clips are kept](https://loopling.ai/developers/docs/results#sec-retention)).

## The tools

| Tool | What it does | Costs |
| --- | --- | --- |
| `loopling_make_clip` | Makes one clip, after your yes to its price | The price in the question |
| `loopling_get_clip` | Says where a clip stands, and saves it once it is finished | Nothing; a request that got no clear answer goes out again only after your yes, and is charged once at most |
| `loopling_models` | Lists the video models, what a second costs, and what each one takes | Nothing |

## What is sent, and what stays with you

- To `loopling.ai` go your prompt, the settings, the pictures you name, your key, and `"metadata": {"client": "dsh"}`, which says that the request came from this plugin and nothing about you. The finished file is fetched from the link in loopling's answer, without your key. The plugin talks to nobody else.
- dsh keeps the key with its other credentials, not in the settings file, the conversation or a log.
- A small file for each clip stays in `data/dsh-plugin-loopling/clips` under dsh's own folder, so that a clip can be found again.

## Versions

Tried with dsh 0.2.1-rc.2, 0.2.2-rc.5, 0.3.0-rc.4, 0.3.0-rc.5 and 0.4.0-alpha.1, on its web page and over ACP. Not tried in dsh's desktop app.

## Develop

`npm test` runs the tests against a stand-in for loopling's API: no key, no network, nothing to install. The plugin is plain JavaScript with its types in comments, so there is no build. A coding agent helped to write it.

MIT
