Say what you want to see, such as "make a 5-second clip: a red fox runs through fresh snow at dawn". A form shows you the price, you press yes, and some minutes later the agent names the clip in its answer: an MP4 file in the folder the thread works in, with a link to watch it.

## What you get

- `loopling_make_clip` makes one clip from words alone, or with pictures as its first frame, last frame or references. A picture is a file in the thread's folder or a public https link.
- `loopling_get_clip` says where a clip stands, and picks it up again when bb was closed in between.
- `loopling_models` lists the video models with their prices, lengths and sizes.
- A line above the message box shows how long a clip has been in the making. Its **Cancel** stops the clip at no cost until the render begins.

## What it costs

loopling is a video API that you pay for as you use it, on your own account. You need an API key, which you can create after your first top-up. A clip costs its seconds times the model's price per second at its size, read from loopling each time.

The form names the price in dollars before each clip, and your prompt and pictures are sent only after your yes there. bb does not tell a plugin who pressed what, though, so an agent that may run any command on your computer could still find a way to say yes in your place. Give the key a spending limit: it bounds what the key can spend, whoever uses it.

## Good to know

- One clip is never charged twice, also when bb is closed or the connection breaks in the middle.
- When bb made a worktree for the thread, the clip is saved in there. Commit it or copy it out before you archive the thread.
- The plugin talks only to loopling.ai and to the address the finished file comes from.

[Keys](https://loopling.ai/developers/keys) · [Prices](https://loopling.ai/developers/pricing) · [Source](https://github.com/loopling-ai/loopling-plugins/tree/main/bb)
