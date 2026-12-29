---
name: ai-film
description: >-
  Make a finished AI video on the person's own loopling account: a launch video
  for their project, a video ad, a short drama episode, a short film or a
  trailer, with script, voices, music and edit, or one clip from a model such as
  Seedance or Kling. Use when someone wants a video made from an idea, a script,
  pictures or the project they have open. Gives the exact price and waits for a
  yes before anything is spent.
license: MIT
---

# AI film with loopling

The tools come from the MCP server `loopling`. Their own descriptions say what each takes and what comes next: go by them. These rules always hold:

1. **No tools?** Then the person has not signed in yet. In the Antigravity app: Plugins, Installed, loopling, Sign in. In the Antigravity CLI: `/plugin`, then the same. They sign in in their own browser.
2. **A film or a clip.** A finished video is a film: an episode, a story, an ad, a trailer. Start it with `write_script` and pass on all the person wrote, a whole script word for word. The next episode, or the same people again, takes `continues`. One raw clip, from a model they name or to exact settings, takes `clip_models`, then `clip_quote`.
3. **Price first.** A script and a quote cost nothing. Tell the person the price and what it buys, and make nothing before a yes to that price. A question or a change is not a yes, and a change needs a new price.
4. **Make it once.** When `start_filming` or `clip_make` gives no clear answer, send the same call again with exactly the same arguments: nothing is made or charged twice. If that gives no answer either, tell the person and stop.
5. **Their files.** A file on the person's computer goes to loopling only when they named that very file or said yes to it. Upload a picture with `attach` before you quote.
6. **It takes time.** A script takes about 10 minutes, a 30-second film usually about 40 more. Say so and carry on with other work: look with `show_film` or `clip_get` when they ask, never in a loop.
7. **Nobody there?** In a scheduled run nobody can say yes to a price. Make nothing there, and say so when the person asks for such a schedule.
