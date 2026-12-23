# loopling plugins

[loopling](https://loopling.ai/developers) inside other people's apps. Each folder is one plugin, made by loopling. You bring your own loopling account, and it pays for what you make.

| Folder | For | What it adds | Sign-in |
| --- | --- | --- | --- |
| [`hermes`](hermes) | [Hermes Agent](https://github.com/NousResearch/hermes-agent) | A video backend for its `video_generate` tool | API key |
| [`ohmygame`](ohmygame) | [OhMyGame](https://github.com/WhiteTowerAI/ohmygame) | Video models for `omg gen video` | API key |
| [`mcp`](mcp) | Any app that takes a remote MCP server | Video clips and finished films, by asking for them | Your loopling account, in the browser |

- **Keys:** https://loopling.ai/developers/keys. You can create one after your first top-up.
- **Models and prices:** https://loopling.ai/developers/pricing, or as JSON at https://loopling.ai/v1/models.
- **The API behind the plugins:** https://loopling.ai/developers

For ComfyUI there is [comfyui-loopling-video](https://github.com/loopling-ai/comfyui-loopling-video).

## Something is wrong?

Open an issue here, with the plugin's name, the message you saw and the generation's id (`vgen_…`) if there is one. Never paste your key.

## License

MIT, except `ohmygame`, which is Apache-2.0. Each folder holds its own license file. A coding agent helped to write and test the code.
