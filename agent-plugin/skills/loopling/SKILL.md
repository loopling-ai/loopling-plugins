---
name: loopling
description: "Only when the user names loopling: clips, images, films. Makes them on the user's own loopling account, with loopling's tools. Also when the user picks one of these tools, or changes or builds on something quoted or made there earlier in this chat. Any other video or image is for video_generate and image_generate. Made by loopling, a paid service; not part of Hermes or Nous Research."
license: MIT
---

# loopling in Hermes

## When to use it

Only when the user chose loopling: they name it, pick one of its tools, or change or build on something quoted or made there earlier in this chat. Any other video or image goes to `video_generate` or `image_generate`, also in a chat where loopling was used before.

## How

The tools begin with `mcp__loopling__`. Their own descriptions say what each takes and what comes next: go by them. These rules always hold:

1. **No tools?** Then the user has not signed in yet. Ask them to run `hermes mcp login loopling` in a terminal, sign in in their own browser and start a new chat. If they already did, `hermes mcp test loopling` says what is wrong.
2. **Price first.** `clip_quote` prices a clip or an image, `write_script` a film; both are free. Where the user left the model or size open, offer the cheapest that fits. Tell them the price and what it buys (model, length, size), and make nothing before a yes to that price. A question or a change is not a yes, and a change needs a new price.
3. **Make it once.** When `clip_make` or `start_filming` gives no clear answer, send the same call again with exactly the same arguments: nothing is made or charged twice. If that gives no answer either, tell the user and stop. Send it again later only if they still want it.
4. **Their files.** A file on the user's computer goes to loopling only when they named that very file or said yes to it. If they leave the choice to you, name the one you would take and ask. Upload a picture with `attach` before you quote.
5. **Nobody there?** In a scheduled run nobody can say yes to a price. Make nothing there, and say so when the user asks for such a schedule.
