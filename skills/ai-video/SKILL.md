---
name: ai-video
description: Make one AI video clip from a text prompt or a picture, on the person's own loopling account, with models such as Seedance, Kling, HappyWan and MAGI-2.5. Use when someone asks for text to video or image to video, to generate a video or a clip, or to animate a photo. Gives the exact price and waits for a yes before anything is spent.
license: MIT
compatibility: Needs a network connection and a loopling account. Uses the remote MCP server at https://loopling.ai/mcp, or loopling's HTTP API with the person's own key.
---

# AI video

You make one clip with loopling. The person's loopling account pays for it, so no clip starts without their yes to its price.

## 1. Connect

Look for the tools `clip_models`, `clip_quote`, `clip_make` and `clip_get`; your app may put a prefix before the names. If you have them, go to step 2.

If a server named loopling is there but not signed in, go to the sign-in. If it is not there, add it: `https://loopling.ai/mcp`, a remote server (Streamable HTTP, sign-in with OAuth).

| App | You add it | The person signs in |
| --- | --- | --- |
| Claude Code | `claude mcp add --transport http --scope user loopling https://loopling.ai/mcp` | `claude mcp login loopling` in a terminal |
| Codex | `codex mcp add loopling --url https://loopling.ai/mcp` | That line opens the browser itself. If the page was closed: `codex mcp login loopling` in a terminal |
| Gemini CLI | `gemini mcp add --scope user --transport http loopling https://loopling.ai/mcp` | `/mcp auth loopling` in the chat |
| Another app | Its settings for remote MCP servers | In the app |

The sign-in is theirs, in their own browser: give them the command and wait. Run from your shell it can fail. Many apps show new tools only in a new session: if the tools are still missing after the sign-in, say so and ask for a restart.

On a cloud machine that sign-in may not come back. Then the person makes an API key at https://loopling.ai/developers/keys and puts it in `LOOPLING_API_KEY` there, where every new session finds it; never ask for it in the chat. In Claude Code run `claude mcp remove loopling`, then the line above with `--header 'Authorization: Bearer ${LOOPLING_API_KEY}'` at its end, in single quotes. In Codex run the line above with `--bearer-token-env-var LOOPLING_API_KEY`.

If the app takes no remote MCP server, or the person wants code, follow [references/api.md](references/api.md) instead of the steps below.

## 2. Choose the settings

Call `clip_models`. Models, lengths, sizes and rates change: take them from its answer, never from memory.

- Keep what the person asked for. What they left open you choose, and you say what you chose: offer the cheapest that fits and one better, each with its price. A quote costs nothing.
- What one model does not take, another may. If none does, name the nearest and ask.
- Write the prompt as one shot: who or what is in it, what happens, the camera, the light, the sound. If the clip starts from a picture, write only what moves, and that the rest stays as it is: a light or a look named in the prompt can repaint the picture.
- To animate a picture, send it as `first_frame_url`. To show a person, a product or a place from pictures in a new scene, send `reference_image_urls`. A clip takes one or the other.
- A clip has sound unless `generate_audio` is false, and some models always add it. The price is the same.
- A picture is a direct https link to the file. For a file the person holds, say which one would leave their computer and ask. Then call `attach` with `for` set to `clip`: it gives a link to upload it to, and the id to send in place of a link.

## 3. Say the price and wait

Call `clip_quote` with the settings. Tell the person the price and every setting in `priced_as`, ask, and stop until they answer. Asking for a clip is not yet a yes to its price.

- `enough` is false: give them `add_funds_url` and the amount in `smallest_add_usd`. They pay in their own browser. Then quote again.
- They change something, or the quote has ended: quote again, and ask again unless the price and every setting in `priced_as` are the ones they said yes to.

## 4. Make it once

Call `clip_make` with the quote and exactly the settings you quoted.

- **No clear answer:** call `clip_make` again with the same quote and the same settings. One quote makes one clip, however often it is sent. A new quote could make and charge a second one.
- **A refusal:** nothing was charged. It says why, and what to do.

## 5. Hand it over

A clip usually takes a few minutes. Say so, then call `clip_get` with the clip's id when the person asks or comes back. While they wait with you, `wait_s` holds one call for up to 25 seconds; do not call it in a loop.

- `succeeded`: give them `video_url`, and save the file if you can. The link ends at `video_expires_at`.
- `failed`: nothing was charged. Give the reason. Change what it names, quote again, and ask again.

## Also

- What every tool does and costs: https://github.com/loopling-ai/loopling-plugins/blob/main/mcp/README.md
- For a finished film instead of one clip, use the server's film tools. Pass on all the person wrote, a whole script too. The script and its price come first; nothing is filmed before their yes.
