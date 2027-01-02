# loopling plugins

[loopling](https://loopling.ai/developers) inside other people's apps, made by loopling. You bring your own loopling account, and it pays for what you make.

| For | What it adds | Install | Sign-in |
| --- | --- | --- | --- |
| [Claude Code](https://claude.com/claude-code) | The [MCP server](mcp/README.md) and the [`ai-video`](skills/ai-video/SKILL.md) skill | `claude plugin marketplace add loopling-ai/loopling-plugins && claude plugin install loopling@loopling` | In the browser |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | The MCP server and the skill | `gemini extensions install https://github.com/loopling-ai/loopling-plugins` | In the browser |
| [Google Antigravity](https://antigravity.google) | [The MCP server and a skill for films](antigravity/README.md): short dramas, ads, trailers, and clips, with the price before each | `agy plugin install https://github.com/loopling-ai/loopling-plugins/tree/main/antigravity` | In the browser |
| [Orca](https://github.com/stablyai/orca) | The MCP server | **Open in Orca** on [its plugin page](https://orca.dev/plugins/loopling-ai/loopling-plugins) | In the browser |
| [DeepChat](https://github.com/ThinkInAIXYZ/deepchat), from 1.2.1 on | The MCP server, already in its list | Under **Plugins > MCP Settings** press **Open MCP settings**, turn on MCP and then **loopling**, and press **Authenticate** | In the browser |
| Any agent that takes [skills](https://agentskills.io) | The skill, which adds the MCP server or uses the API | `npx skills add https://loopling.ai` | In the browser, or API key |
| Any app that takes a remote MCP server | [Video clips and finished films](mcp/README.md), by asking for them | Add `https://loopling.ai/mcp` | In the browser, or API key |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) | [A video backend](hermes/README.md) for its `video_generate` tool | `hermes plugins install hermes-loopling --enable` | API key |
| Hermes Agent, without a key | [The MCP server and a skill](agent-plugin/README.md): clips, images and films, with the price before each | `hermes plugins install loopling-ai/loopling-plugins/agent-plugin --enable && hermes mcp login loopling` | In the browser |
| [InvokeAI](https://github.com/invoke-ai/InvokeAI) | [A video node](invokeai/README.md) for its workflow editor | Paste `https://github.com/loopling-ai/loopling-plugins` as the Git URL in the Nodes manager | API key |
| [OhMyGame](https://github.com/WhiteTowerAI/ohmygame) | [Video models](ohmygame/README.md) for `omg gen video` | `omg plugin add loopling-ai/loopling` | API key |
| [New API](https://github.com/QuantumNous/new-api) | [Video models](new-api/README.md) for a gateway, as a task plugin | Install **loopling** under Plugins → Marketplace → Community plugins ([step by step](https://loopling.ai/developers/docs/new-api)) | API key |
| [Dify](https://github.com/langgenius/dify) | [Three video-clip tools](dify/README.md) for workflows, chatflows and agents: make a clip, get a clip, list the models | [Its marketplace](https://marketplace.dify.ai/plugin/loopling-ai/loopling), or search `loopling` there ([step by step](https://loopling.ai/developers/docs/dify)) | API key |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | [Three video-clip tools](dsh/README.md) for its agent: make a clip after your yes to its price, get a clip, list the models | `dsh plugin --profile web add github:loopling-ai/loopling-plugins#path:/dsh` | API key |
| [bb](https://github.com/get-bb/bb) | [Three video-clip tools](bb/README.md) for its agents: make a clip after your yes to its price, get a clip, list the models | `bb plugin install git:https://github.com/loopling-ai/loopling-plugins.git@main --subdirectory bb` | API key |

What the MCP server's tools do and cost is in [`mcp/README.md`](mcp/README.md).

## Already in the app

These have loopling in them: no plugin to install, only your [API key](https://loopling.ai/developers/keys).

| For | Where |
| --- | --- |
| [AI Art Engine](https://github.com/Justin-sky/ai-art-engine), from 9.2.0 on | In **Settings > Models** add **loopling**, paste your key, press **Fetch models**, and tick the ones you want |
| [Novanova Studio](https://github.com/Swayingleaves/novanova-studio), from 1.2.3 on | [A channel](https://loopling.ai/developers/docs/apps#sec-novanova-studio) |
| [open-ai-canvas (影策)](https://github.com/ddcat-ai/open-ai-canvas), from 1.9.4 on | [A channel](https://loopling.ai/developers/docs/apps#sec-open-ai-canvas), with **loopling 视频** (loopling video) as the request protocol |
| [Timeline Studio](https://github.com/MartinDelophy/ai-video-editor), the editor at [video-editor.ai-creator.top](https://video-editor.ai-creator.top) | Open **Plugins > loopling**, paste your key and press **Connect loopling** |
| [Kule (连镜)](https://github.com/zaylora/video-canvas), an AI video studio you host yourself, from 0.8.7 on | In **Admin console > Channels** add a channel: provider plugin **loopling · 视频** (loopling video), Base URL `https://loopling.ai`, your key. Set the task timeout of its models to 2 hours |
| [Synaplan](https://github.com/metadist/synaplan), an AI platform you host yourself, from 6.5.0 on | In **AI infrastructure > Providers & keys** paste your key under **loopling**. Then open **AI models** and choose HappyWan, Seedance 2.6 or PixVerse V7 for **Video generation (text → video)** |
| [VCPToolBox](https://github.com/lioensky/VCPToolBox), an AI server you host yourself, in its `main` since January 1, 2027 | In `Plugin/LooplingVideoGen` rename `plugin-manifest.json.block` to `plugin-manifest.json`, copy `config.env.example` to `config.env` and write your key there |
| [myAiVideos](https://github.com/myccarl/ai-shortVideo-pipeline), an AI video studio you host yourself, in its `main` since January 2, 2027 | In its `.env` write your key after `LOOPLING_API_KEY=` and set `VISUAL_VIDEO_PROVIDER=loopling`. It makes clips with Seedance 2.0 Mini; for another model that starts from a picture, change `LOOPLING_VIDEO_MODEL` |
| [PraisonAI Desktop](https://github.com/MervinPraison/PraisonAI/releases/latest), from 4.13.0 on | Write `LOOPLING_API_KEY=` and your key into `~/.praisonai/.env`, then pick Seedance 2.6 Flash, Kling 4.0 or HappyWan in the **Video** tab |
| [pi-video-gen and pi-image-gen](https://github.com/TGYD-helige/pi), extensions for the coding agent pi, from 0.1.50 on | `pi install npm:@amaster.ai/pi-video-gen`. In `~/.pi/agent/settings.json`, under `pi-video-gen`, set `defaultModel` to `loopling/happywan` and `providers.loopling.apiKey` to your key. For images the same with `pi-image-gen` and `loopling/seedream-5.5` |
| [3AGameFactory](https://github.com/OpenDCAI/GameFactory-3A), for a game's CG video | `LOOPLING_API_KEY`, and [`--backend loopling`](https://github.com/OpenDCAI/GameFactory-3A/blob/main/agent_skills/asset_qa/cg_video/SKILL.md#loopling-cloud-api) |
| [npcpy](https://github.com/NPC-Worldwide/npcpy), a Python library, from 2.1.32 on | `gen_video("A paper boat", model="seedance-2.6-flash", provider="loopling")`, with your key in `LOOPLING_API_KEY`. Other lengths and sizes: [its guide](https://github.com/NPC-Worldwide/npcpy/blob/main/docs/guides/image-audio-video.md#loopling) |
| [ReqLLM](https://github.com/agentjido/req_llm), an Elixir library, from 1.34.0 on | `ReqLLM.generate_video("loopling:seedance-2.5", [prompt: "A paper boat on a pond"], duration: 5, resolution: "720p")`, with your key in `LOOPLING_API_KEY`. Pictures as input and waiting for the clip: [its docs](https://hexdocs.pm/req_llm/ReqLLM.Providers.Loopling.html) |

## No plugin needed

These take our address and a key. Each app's steps say what to type where, and we made a clip with them before we wrote them down:

| For | Step by step |
| --- | --- |
| [n8n](https://github.com/n8n-io/n8n) | [AI video in n8n](https://loopling.ai/developers/docs/n8n), with workflows to paste |
| [OpenClaw](https://github.com/openclaw/openclaw) | [AI video in OpenClaw](https://loopling.ai/developers/docs/openclaw) |
| [Open WebUI](https://github.com/open-webui/open-webui) | [AI video in Open WebUI](https://loopling.ai/developers/docs/open-webui) |
| [LiteLLM](https://github.com/BerriAI/litellm)'s proxy | [AI video through LiteLLM](https://loopling.ai/developers/docs/litellm), with the lines for its config file |
| [AI SDK](https://github.com/vercel/ai), in TypeScript | [AI video with the AI SDK](https://loopling.ai/developers/docs/ai-sdk) |
| [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) | [AI video in MoneyPrinterTurbo](https://loopling.ai/developers/docs/seedance-apps#sec-moneyprinterturbo) |
| [Open Design](https://github.com/nexu-io/open-design) | [AI video in Open Design](https://loopling.ai/developers/docs/seedance-apps#sec-open-design) |
| [DeepTutor](https://github.com/HKUDS/DeepTutor) | [AI video in DeepTutor](https://loopling.ai/developers/docs/seedance-apps#sec-deeptutor) |
| [Magpie](https://github.com/yetone/magpie) | [AI video through Magpie](https://loopling.ai/developers/docs/apps#sec-magpie) |
| [OpenMAIC](https://github.com/THU-MAIC/OpenMAIC) | [AI video in OpenMAIC](https://loopling.ai/developers/docs/seedance-apps#sec-openmaic) |
| [Prompt Optimizer](https://github.com/linshenkx/prompt-optimizer) | [AI video in Prompt Optimizer](https://loopling.ai/developers/docs/seedance-apps#sec-prompt-optimizer) |
| [Huobao Drama](https://github.com/chatfire-AI/huobao-drama) | [AI video in Huobao Drama](https://loopling.ai/developers/docs/seedance-apps#sec-huobao-drama) |
| [AxonHub](https://github.com/looplj/axonhub) | [AI video through AxonHub](https://loopling.ai/developers/docs/seedance-apps#sec-axonhub) |
| [Agency Orchestrator](https://github.com/jnMetaCode/agency-orchestrator) | [AI video in Agency Orchestrator](https://loopling.ai/developers/docs/seedance-apps#sec-agency-orchestrator) |
| [Reveric](https://github.com/looplj/reveric) | [AI video in Reveric](https://loopling.ai/developers/docs/seedance-apps#sec-reveric) |
| [video-canvas](https://github.com/zaylora/video-canvas) | [AI video in video-canvas](https://loopling.ai/developers/docs/apps#sec-video-canvas) |
| [openfilm](https://github.com/openfilm/openfilm) | [AI video in openfilm](https://loopling.ai/developers/docs/apps#sec-openfilm) |
| [Agnes Harness](https://github.com/AgnesAI-Labs/agnes-harness) | [AI video in Agnes Harness](https://loopling.ai/developers/docs/apps#sec-agnes-harness) |
| [Marinara Engine](https://github.com/Pasta-Devs/Marinara-Engine) | [AI video in Marinara Engine](https://loopling.ai/developers/docs/apps#sec-marinara-engine) |
| [Pi Bot](https://github.com/pibotspace/PiBot) | [AI video in Pi Bot](https://loopling.ai/developers/docs/apps#sec-pi-bot) |
| [Jellyfish](https://github.com/Forget-C/Jellyfish) | [AI video in Jellyfish](https://loopling.ai/developers/docs/apps#sec-jellyfish) |
| [ArcReel](https://github.com/ArcReel/ArcReel) | [AI video in ArcReel](https://loopling.ai/developers/docs/apps#sec-arcreel) |
| [BeefTV](https://github.com/glanderness/BeefTV) | [AI video in BeefTV](https://loopling.ai/developers/docs/apps#sec-beeftv) |
| [infinite-canvas](https://github.com/basketikun/infinite-canvas) | [AI video in infinite-canvas](https://loopling.ai/developers/docs/infinite-canvas) |
| [infinite-canvas, tigerowo's version](https://github.com/tigerowo/infinite-canvas) | [AI video in infinite-canvas, tigerowo's version](https://loopling.ai/developers/docs/infinite-canvas#sec-tigerowo) |
| [moyin-creator](https://github.com/MemeCalculate/moyin-creator) | [AI video in moyin-creator](https://loopling.ai/developers/docs/apps#sec-moyin-creator) |
| [open-ai-canvas](https://github.com/ddcat-ai/open-ai-canvas) | [AI video in open-ai-canvas](https://loopling.ai/developers/docs/apps#sec-open-ai-canvas) |
| [AI Fusion Video](https://github.com/Stonewuu/ai-fusion-video) | [AI video in AI Fusion Video](https://loopling.ai/developers/docs/apps#sec-ai-fusion-video) |
| [ClipForge](https://github.com/xixihhhh/clipforge) | [AI video in ClipForge](https://loopling.ai/developers/docs/apps#sec-clipforge) |
| [NextCreator](https://github.com/MoonWeSif/NextCreator) | [AI video in NextCreator](https://loopling.ai/developers/docs/apps#sec-nextcreator) |
| Code written for the Sora API | [A Sora API alternative](https://loopling.ai/developers/docs/sora-alternative), or have your assistant move it: [`sora-api-migration`](#without-an-account) |
| Any app, gateway or script made for the Seedance API | [Our address, your key, and the model names it already has](https://loopling.ai/developers/docs/seedance-format) |
| Any program that reads an OpenAPI file: Open WebUI's tools, Dify, LibreChat, Postman, code generators | Give it `https://loopling.ai/openapi.json`, or `https://loopling.ai/openapi-tools.json` for an assistant |

## Without an account

- [`web-video`](web-video/README.md) finds the videos of a website in its source, says which do not play on phones, which are slow and why, and puts the code and the files right. It runs on your computer, offline.
- [`sora-api-migration`](sora-api-migration/README.md) moves code off OpenAI's closed Sora API: it finds every call, shows the services that still run, ours among them, and changes the code after your choice.
- [`video-prompts`](video-prompts/README.md) writes prompts for AI video models, fits a script into the seconds a clip has, and repairs a prompt that missed: one skill each for Seedance, Kling, Gemini Omni, MAGI-2 and HappyWan. It works wherever the model runs.
- [`loopling-video`](claude/README.md) has two more skills: `short-drama-script` writes or repairs a vertical episode of 60 to 180 seconds, shot by shot, and `video-api` writes AI video into your app, with the price before the call and retries that never pay twice. The prompt skills and `sora-api-migration` are in it too.

| For | Install |
| --- | --- |
| [Copilot CLI](https://github.com/github/copilot-cli) | `copilot plugin marketplace add loopling-ai/loopling-plugins && copilot plugin install web-video@loopling` |
| [Claude Code](https://claude.com/claude-code) | `claude plugin marketplace add loopling-ai/loopling-plugins && claude plugin install web-video@loopling` |
| Any agent that takes [skills](https://agentskills.io) | `npx skills add loopling-ai/loopling-plugins --skill web-video` |

For the others, write `sora-api-migration`, `video-prompts` or `loopling-video` where it says `web-video`. With `npx skills add` each skill goes by its own name: `short-drama-script`, `video-api`, and by model `seedance-prompt`, `kling-prompt`, `gemini-omni-prompt`, `magi-2-prompt`, `happywan-prompt`.

## Your account

- **Keys:** https://loopling.ai/developers/keys. You can create one after your first top-up.
- **Models and prices:** https://loopling.ai/developers/pricing, or as JSON at https://loopling.ai/v1/models.
- **The API behind the plugins:** https://loopling.ai/developers

For ComfyUI there is [comfyui-loopling-video](https://github.com/loopling-ai/comfyui-loopling-video), and [its steps](https://loopling.ai/developers/docs/comfyui).

## Something is wrong?

Open an issue here, with the plugin's name, the message you saw and the generation's id (`vgen_…`) if there is one. Never paste your key.

## License

MIT, except `ohmygame`, which is Apache-2.0. A coding agent helped to write and test the code.
