# loopling, with a sign-in

AI video in chat, on your [loopling](https://loopling.ai) account: clips with Seedance, Kling, HappyWan, MAGI-2 and more, images, and finished films from a script. You sign in once in your browser; no API key is needed.

This is a package in the [Agent Plugins](https://agent-plugins.org) format. It holds loopling's hosted MCP server and one skill, and no code. loopling makes it and runs the paid service behind it. Neither is part of Hermes or Nous Research.

## Hermes Agent

```sh
hermes plugins install loopling-ai/loopling-plugins/agent-plugin --enable
hermes mcp login loopling
```

Sign in to loopling on the page that opens and allow the connection. Then ask in a new chat, and name loopling:

> Make a 5-second clip of a paper boat in the rain with loopling.

You hear the exact price first. When you do not name loopling, Hermes keeps to its own tools.

**Hermes asks before every call to loopling**, the free ones too: the package marks the server as untrusted, because some of its tools spend. For a tool that costs nothing, such as `clip_models`, `clip_quote` and `clip_get`, answer Always, and it stops asking. Keep Once for `clip_make` and `start_filming`, which spend, and for `post_film`, which makes a film public. In a scheduled run, where nobody can answer, Hermes refuses every call you have not answered with Always.

**This one or [`hermes`](../hermes)?** That one puts loopling behind Hermes's own `video_generate` tool and needs an API key. This one brings loopling's own tools: the price before each clip, images and films. You can have both.

## What it costs, what it sends

- Clips, images and films are paid from your loopling balance. A clip or an image costs at most the quoted price, and only if it is made.
- What the assistant writes to the tools goes to `loopling.ai`: prompts, scripts, settings, and the pictures and files you choose. What a clip, an image or a film needs goes on to loopling's AI providers, under their own terms; some may keep it or use it to improve their services. See the [privacy policy](https://loopling.ai/legal/privacy).
- The tools live on loopling's server and can change without a new version of this package. [What each one does](../mcp/README.md).

Something is wrong? [Open an issue](https://github.com/loopling-ai/loopling-plugins/issues) with the message you saw. Never paste a key.
