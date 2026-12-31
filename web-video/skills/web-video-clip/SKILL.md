---
name: web-video-clip
description: Make a short clip that a web page is missing, such as a hero loop, a moving background or a product shot, with an AI video model, then save it in the project and put it on the page. Use when a page needs a video that nobody has and nobody will film, and the person wants it generated. Paid. It says the price first and waits for a yes. Not for repairing videos that exist, which is the web-video skill.
license: MIT
compatibility: Needs a network connection and the person's own loopling account, through the remote MCP server at https://loopling.ai/mcp. Uses the web-video skill for the files.
---

# A clip for a page

The clip is made on the person's own loopling account, which pays for it. Nothing is made before they have said yes to its price.

loopling made this skill and is the service it uses. A clip the person has, films or gets elsewhere is as good: the `web-video` skill takes it from there.

## 1. Read the page before you write a prompt

- **The place:** how wide and how high it is on a computer and on a phone, what stands on top of it, which colours are around it.
- **The job:** what a visitor should understand from it. If the text beside it already says everything, a photo may be enough: say so.
- **What is there already:** a product photo, a logo, a screenshot of the app. A clip can start from a picture, and a real product should: invented products are wrong products.

Never generate a real person, a customer, a review or a place that is meant to be the real one.

## 2. Connect, once

Look for the tools `clip_models`, `clip_quote`, `clip_make` and `clip_get`; an app may put a prefix before the names. If they are missing, say what connecting means and ask. Then add the server: remote, Streamable HTTP, sign-in with OAuth.

| App | Add it |
| --- | --- |
| Copilot CLI | `copilot mcp add --transport http loopling https://loopling.ai/mcp` |
| VS Code | **MCP: Add Server** in the Command Palette, **HTTP**, `https://loopling.ai/mcp` |
| Claude Code | `claude mcp add --transport http loopling https://loopling.ai/mcp` |
| Another app | its settings for remote MCP servers |

The sign-in is the person's, in their own browser. Never ask for a password or a key. If the tools do not show after it, a new session has them.

## 3. Settings that suit a page

Call `clip_models` and take models, lengths, sizes and rates from its answer, never from memory.

- **Length:** a loop needs 4 to 6 seconds. Longer costs more and loads slower.
- **Size:** 720p is enough for a background, 1080p for a clip that fills a large screen by itself.
- **Shape:** the shape of the place. A hero that turns tall on a phone needs the main thing in the middle of the picture.
- **Prompt:** one shot. What is in it, one slow movement, a still camera or one steady move, the light, the colours of the page. For a loop, ask for a movement that ends about where it began. No text in the picture: text belongs in the HTML.
- **From a picture:** `first_frame_url`, a direct https link. For a file in the project call `attach` with `for` set to `clip`; it gives a link to upload it to, and the id to send in place of a link. Ask before you upload a picture that is not public yet.

## 4. Say the price and wait

Call `clip_quote`. Tell the person the price and the settings in `priced_as`, and stop until they answer. Asking for a video is not yet a yes to its price.

If they change something, quote again, and ask again unless the price and every setting in `priced_as` are the ones they said yes to.

## 5. Make it once

Call `clip_make` with that quote and exactly those settings. No clear answer? Call it again with the same quote: one quote makes one clip, however often it is sent. A new quote could make and charge a second one.

It takes a few minutes. Work on the page meanwhile, with a poster in its place, and call `clip_get` when you are done or the person asks. Do not call it in a loop.

- **`failed`:** nothing was charged. Say why, change what it names, quote again.
- **`succeeded`:** go on.

## 6. Keep the file, not the link

`video_url` ends at `video_expires_at`. A page that points to it goes dark.

1. Download the file into the project's folder for originals, or next to the page's other media.
2. Run `prepare` of the `web-video` skill on it, with `--loop` for a loop. This also takes out sound that nobody would hear.
3. Look at the poster and, if you can, at a few pictures of the clip: hands, faces, letters, the product's shape. If something is wrong, say so before it goes on the page. Another try costs the same again: ask.
4. Put it on the page by the `web-video` skill's patterns, then run its `check`.
5. Write down where it came from, in `clips.json` beside the file, so the next person can make another like it:

```json
{ "hero.mp4": { "made_with": "loopling", "model": "…", "prompt": "…", "clip": "vgen_…", "date": "2026-12-24" } }
```

Tell the person what it cost, which file is on which page, and that it is a generated clip. If their site or their country asks for a note that a picture is made by AI, offer to add one.
