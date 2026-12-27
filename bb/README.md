# loopling for bb

Ask for a video clip in a [bb](https://getbb.app) thread. bb shows you its price, you say yes, and the clip is saved in the folder the thread works in.

![The price form in a bb thread: make the clip for $0.12, or no](screenshots/question.png)

[loopling](https://loopling.ai/developers) makes video clips from words and pictures, through an API that you pay for as you use it. The clips are made on your own loopling account, and its balance pays for each one. The plugin is made by loopling too.

## Set up

1. Install the plugin:

   ```sh
   bb plugin install git:https://github.com/loopling-ai/loopling-plugins.git@main --subdirectory bb
   ```

2. Make an API key at https://loopling.ai/developers/keys. You can create one after your first top-up, and give it a spending limit there.
3. In bb, open **Settings → Installed plugins → loopling** and put the key in. bb keeps it once you leave the field.

## Use

Say what you want to see:

- Make a 5-second clip: a red fox runs through fresh snow at dawn.
- Make hero.png move: she looks up and smiles.
- Use front.png and side.png, and show her crossing a wet street at night. 9:16, 8 seconds.
- Which video models are there, and what do they cost?
- Where is my clip?

A picture is a file in the thread's folder or a public https link. It can be the first frame, the last frame, or a reference for how someone or something looks.

What you leave open is chosen for you: 5 seconds, 16:9, with sound, the model HappyWan at its lowest-priced resolution. You can set another default model and another folder in the plugin's settings.

## What it costs

A clip costs its seconds times the model's price per second at that resolution. The plugin reads the prices from loopling each time. To see them before you have a key, ask "Which video models are there, and what do they cost?", or look at https://loopling.ai/developers/pricing.

Before each clip a form in the thread asks you, with the price in dollars, the model, the length and the resolution. Your prompt and your pictures go to loopling only after your yes. No setting turns this question off, and only the form's button counts as a yes: an answer to the form from bb's command line, which agents can use too, does not.

bb does not tell a plugin who pressed what, though. An agent that may run any command on your computer could still find a way to say yes in your place. Give the key a spending limit: it bounds what the key can spend, whoever uses it.

A clip that fails, or that you cancel in time, is not charged.

## While it is being made

A clip takes some minutes, and you can go on with something else. A line above the message box shows how long it has been in the making. When it is finished, it is saved in the folder `clips`, or where you said, never over a file that is there. The agent then names it in its answer, where bb makes the name a link that opens the file, with what was charged and a link that anyone can open for 7 days to watch it.

**Cancel** in that line stops the clip at no cost until the render begins. After that, the clip is finished, saved and charged all the same.

When bb made a worktree for the thread, the clip is saved in there, and bb can remove that worktree once you archive the thread. Commit the clip or copy it out to keep it.

## When something goes wrong

- **loopling turns a request down** (no balance, a key at its spending limit, too many at once, a prompt its content check refuses): you see its own message, and nothing is charged. What a model does not take is said before anything is sent.
- **bb is closed or crashes while a clip is being made**: ask "Where is my clip?". It is picked up where it was, and that costs nothing.
- **A request gets no clear answer**, because the connection broke or bb was killed at that moment: ask for the clip. After your yes to its price, the same request goes out again under the same `Idempotency-Key`, so one clip is never charged twice.
- **The download fails, or the file is gone**: ask for the clip by its id (`vgen_…`), in any thread, and it is saved again; "Where is my clip?" tells you the id. loopling keeps each clip until you delete it there ([how long clips are kept](https://loopling.ai/developers/docs/results#sec-retention)).

## The tools

| Tool | What it does | Costs |
| --- | --- | --- |
| `loopling_make_clip` | Makes one clip, after your yes to its price | The price in the question |
| `loopling_get_clip` | Says where a clip stands, and saves it once it is finished | Nothing; a request that got no clear answer goes out again only after your yes, and is charged once at most |
| `loopling_models` | Lists the video models, what a second costs, and what each one takes | Nothing |

## What is sent, and what stays with you

- To `loopling.ai` go your prompt, the settings, the pictures you name, your key, and `"metadata": {"client": "bb"}`, which says that the request came from this plugin and nothing about you. The finished file is fetched from the link in loopling's answer, without your key. The plugin talks to nobody else.
- bb keeps the key in a file of its own on the computer it runs on, not in its database, the thread or a log.
- A small file for each clip stays in the plugin's own folder under bb's data directory, so that a clip can be found again.

## Versions

Tried with bb 0.52.0.

## Develop

`npm test` runs the tests against a stand-in for loopling's API: no key, no network, nothing to install. The plugin is plain JavaScript with its types in comments, and bb builds it when it is installed. A coding agent helped to write it.

MIT
