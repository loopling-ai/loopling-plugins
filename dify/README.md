# loopling

Make AI video clips in Dify workflows, chatflows and agents, paid from your own loopling balance.

This guide in other languages: [Simplified Chinese](https://github.com/loopling-ai/loopling-plugins/blob/main/dify/readme/README_zh_Hans.md) · [Japanese](https://github.com/loopling-ai/loopling-plugins/blob/main/dify/readme/README_ja_JP.md) · [Português (Brasil): geração de vídeo com IA](https://github.com/loopling-ai/loopling-plugins/blob/main/dify/readme/README_pt_BR.md)

loopling (https://loopling.ai) is a video API: one key and one balance for several video models, each priced per second of video.

The video models on 29 December 2026, with the longest clip each one makes and how many reference pictures it takes. **List video models** shows the current list with prices; https://loopling.ai/developers/pricing shows the prices without a key.

| Model and id | Resolutions | Longest | References |
| --- | --- | --- | --- |
| Seedance 2.6 `seedance-2.6` | 720p, 1080p, 4k | 30 s | 30 |
| Seedance 2.6 Flash `seedance-2.6-flash` | 480p, 720p, 1080p | 30 s | 10 |
| Seedance 2.5 `seedance-2.5` | 480p, 720p, 1080p, 4k | 30 s | 30 |
| Seedance 2.5 Flash `seedance-2.5-flash` | 480p, 720p | 30 s | 10 |
| HappyWan `happywan` | 480p, 720p, 1080p | 45 s | 50 |
| MAGI-2.5 `magi-2.5` | 1080p | 30 s | 50 |
| MAGI-2 `magi-2` | 1080p | 30 s | 10 |
| Kling 4.5 `kling-4.5` | 480p, 1080p | 45 s | none |
| Kling 4.0 `kling-4.0` | 720p, 1080p | 30 s | 10 |
| PixVerse V7 `pixverse-v7` | 480p, 720p, 1080p, 2k | 60 s | 30 |
| Gemini Omni 1.2 Flash `omni-1.2-flash` | 720p, 1080p, 4k | 15 s | 6 |
| Muse Video 2 `muse-video-2` | 720p | 30 s | 20 |
| Seedance 2.0 Mini `seedance-2.0-mini` | 480p, 720p | 15 s | 9 |
| Seedance 2.0 `seedance-2.0` | 480p, 720p, 1080p, 4k | 15 s | 9 |
| Seedance 2.0 Fast `seedance-2.0-fast` | 480p, 720p | 15 s | 9 |

Every model here but MAGI-2.5 and MAGI-2 can also start from a first frame.

**Moving from Sora 2?** OpenAI closed its Videos API on September 24, 2026. A workflow that called it can call **Make a video clip** instead: `size` becomes **Resolution** and **Aspect ratio** (`1280x720` is 720p and 16:9, `720x1280` is 720p and 9:16), `seconds` becomes **Length (seconds)**, and `input_reference` becomes **First frame**.

Source: https://github.com/loopling-ai/loopling-plugins/tree/main/dify

![The plugin in Dify](_assets/plugin-page.png)

## Tools

- **Make a video clip**: one clip from a prompt, with a first frame or reference pictures if you give them. It returns a video file and the variables `url`, `generation_id`, `status`, `seconds` and `usd_charged`.
- **Get a video clip**: a clip by its `generation_id`, when it was not ready before or its link has ended (a link works for 7 days). Reading costs nothing.
- **List video models**: every video model with its price per second and what it takes, read live.

## Setup

1. Open https://loopling.ai/developers?src=dify and press **Get API key**. Sign in, add funds, and create a key (`lpl_…`). It is shown once.
2. In Dify, open **Integrations → Tools → loopling** (**Tools → loopling** before Dify 1.15), press **API Key Authorization Configuration** and paste the key. Dify keeps it as a secret; the plugin checks it with loopling before saving it.

## Usage

### In a workflow or chatflow

Add **Make a video clip** and give it a prompt. You set the model, resolution, length, sound and wait in the node. A clip costs the model's price per second times its length, rounded up to a cent.

![The make node and its settings; the models and their prices per second are read live from loopling](_assets/node-settings.png)

*Prices on 24 December 2026; the node reads them live.*

- **Model.** From Dify 1.20 on, the list shows live prices. Before 1.20 it is a fixed list without prices. Type a model that is not on it into **Model id**.
- **Pictures.** A first frame or reference pictures, not both: Dify files or public https links. JPEG, PNG, WebP, GIF or HEIC, up to 20 MB, 300 to 6,000 px a side.
- **Result.** `files` holds the clip; `text` says what happened and what was billed. In a chatflow, put both in an Answer, and the clip comes with the reply as a video file. If `status` is `succeeded` but `files` is empty, the clip was made and billed, and its link is in `url`: this happens with a clip over 30 MB, or when the copy into Dify failed.
- **Slow clips.** A short clip takes 1 to 10 minutes; one over 15 seconds can take more than 15 minutes. The node waits up to 4 minutes (the default), up to 8 minutes (self-hosted Dify only), or not at all. If the clip is not ready by then, the node answers with its `generation_id` and the `status` `queued` or `running`. To pick the clip up in the same run, add an IF/ELSE that goes on to **Get a video clip** when `status` is `queued` or `running`. That node waits once more, and a long clip can need a second one after it. Turn on its **Retry on failure**: it fails when loopling cannot be read, reading again costs nothing, and running the whole workflow again would buy a second clip.
- **Status `unknown`.** loopling gave no clear answer: the clip may have been accepted and billed. `text` says where to look before you run it again.

![A finished clip playing in a chatflow](_assets/finished-clip.png)

### In an agent

Add **Make a video clip** and **Get a video clip**. The agent writes the prompt and can pass on a picture's https link. You set the model, resolution, length and sound in the tool's settings.

- **Model.** An Agent node lists the models without prices. An agent app shows no list: type an id from the table above into **Model id**, or leave it empty for HappyWan.
- **Price.** An agent app made in Studio keeps your settings. An Agent node, and an agent on Dify's **Agents** page, do not: if the agent's model sends another video model, resolution or length, for example because a visitor asked for it, Dify uses that. Each clip a visitor asks for is paid from your balance, in an agent app too: before you open any app to others, give its key a spending limit at https://loopling.ai/developers/keys.
- **Pictures.** A picture uploaded in the chat does not reach an agent app's tools. Use a workflow or a chatflow for those.
- **The clip.** Every agent gets the clip's link. From Dify 1.15 on, an agent app made in Studio also shows the clip as a video file. An Agent node gets the link only, never a file.
- **Time.** By default, a self-hosted Dify gives an Agent node 10 minutes for the agent's whole run. So there a call waits 4 minutes at most, and **Get a video clip** stops waiting once the clip is 8 minutes old. An Agent node also stops after 3 rounds by default, just enough for one clip: make it, get it, answer. If the agent has other tools too, raise **Maximum Iterations**. If one run may make several clips, set **Wait for the clip** to "Don't wait" in both tools: the run ends with the clips' ids, and a later run can get the clips.

## One run buys one clip

- Each run of **Make a video clip** asks loopling for one clip. If no clear answer came, it sends the same request again under the same idempotency key.
- A resolution, length, aspect ratio or number of pictures that the model does not take is refused before anything is sent.
- **Retry on failure** can stay on. When **Make a video clip** fails, nothing was billed: the request was refused, a picture could not be read or uploaded, loopling was never reached, or the clip itself failed.
- There is one exception: Dify itself can fail the node after loopling accepted the clip, for example when its disk is full or when its time limit for a plugin call is shorter than the wait. A retry then buys a second clip.
- Stopping a run in Dify does not stop a clip that loopling has accepted: it is still made and billed. Your clips are on https://loopling.ai/developers/usage.

## Connection

The plugin calls `https://loopling.ai/v1` and nothing else with your key. It reads a finished clip from loopling's file storage (`*.r2.cloudflarestorage.com`) through a signed link, without the key. A picture file is read from the address Dify gives for it: your Dify's own, or the file's link if it was added by link.

On a self-hosted Dify, the machine that runs the plugins needs outbound HTTPS to loopling's two hosts. Three settings matter:

- `FILES_URL` (or `INTERNAL_FILES_URL`) must be set, so plugins can read uploaded files.
- `PLUGIN_MAX_EXECUTION_TIMEOUT` ends a plugin call after 10 minutes by default. The 8-minute wait needs that long.
- `PLUGIN_MAX_FILE_SIZE`, in bytes, should stay at 30000000 or more. A clip over 30 MB comes as its link, because older Dify versions take no larger file from a plugin.

## Privacy

What leaves Dify, to whom, and how long it is kept: [PRIVACY.md](PRIVACY.md) and https://loopling.ai/legal/privacy.

Questions: hello@loopling.ai
