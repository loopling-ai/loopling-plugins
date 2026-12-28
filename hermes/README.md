# hermes-loopling

[loopling](https://loopling.ai/developers) video generation for [Hermes Agent](https://github.com/NousResearch/hermes-agent).

The plugin registers one video backend with the provider id `loopling`. Once it is selected, Hermes's own `video_generate` tool makes videos on your loopling account. It adds no tools, hooks, commands or UI.

## What it supports

- Text-to-video.
- Image-to-video from a first frame, and a last frame on the models that take one.
- Reference images on the models that take them.
- Length, resolution, aspect ratio, sound and seed.

Local images are uploaded; web addresses are passed on as they are.

Not supported: reference videos and audio, video editing and extension, negative prompts, image generation.

## Requirements

- Hermes Agent 1.1.0 or later.
- A loopling API key from <https://loopling.ai/developers/keys>.

The plugin has no Python dependencies of its own.

## Install

```sh
hermes plugins install hermes-loopling --enable
hermes config set video_gen.provider loopling
```

Hermes's own catalog lists the plugin, so this installs the version reviewed there. The newest one comes straight from this repository: `hermes plugins install loopling-ai/loopling-plugins/hermes --enable`. Hermes then says that the source is not its catalog.

You would rather sign in than use a key? See [`agent-plugin`](../agent-plugin/README.md).

Hermes asks for `LOOPLING_API_KEY` during the install and keeps it with its other secrets. `hermes tools` offers the same choices under Video Generation. Restart Hermes after installing.

## Configuration

| Setting | Where | Meaning |
|---|---|---|
| `LOOPLING_API_KEY` | Hermes secrets (`.env`) | The API key. Required. There is no other place the plugin looks for one. |
| `video_gen.model` | `config.yaml` | The model id. Without it, `seedance-2.5-flash`. |
| `timeouts.tools.sequential_call` | `config.yaml` | How long Hermes lets one tool call run, 420 seconds by default. See below. |

`hermes tools` lists the models on sale with their lengths, resolutions and price per second. The list is read live from `https://loopling.ai/v1/models`.

Models differ in what they take. Hermes offers the agent every resolution and ratio that any model has, and asks for 720p when the agent names none. When the configured model cannot do what was asked, loopling refuses the request, says what the model takes, and charges nothing.

## Long videos

A long video can take longer than the time Hermes gives one tool call. The generation goes on at loopling, and the same call again collects it. To wait longer in the first place, raise the limit:

```sh
hermes config set timeouts.tools.sequential_call 1800
```

## One request, one video

Until its video is delivered, a request stands for that one video. Asking again collects it and never pays for another, also after a timeout, a stop or a restart of Hermes.

- **The same request** is the same API key, the same model and exactly the same arguments. A local image counts by its content (the SHA-256 of its bytes), an image on the web by its address. The plugin works this out before it uploads anything.
- **loopling has accepted it:** the plugin follows the id it stored. It uploads nothing and sends no other request.
- **No clear answer to the request** (a lost connection, a gateway's error page, HTTP 409 or 500): loopling may have accepted it. The plugin sends it again, with the ids of the files it already uploaded, up to twice in the same call and again in the next one, always under the same `Idempotency-Key`. loopling makes one video for a key, also when two requests with it arrive together, and [keys never expire](https://loopling.ai/developers/docs/idempotency#sec-replay).
- **Two calls at once:** in one Hermes process they share the video. That includes the call an agent repeats while Hermes has given up on the first one and it has not ended yet.
- **The limit:** two Hermes processes that make the same request at the same moment, before either has stored its key, get a video each, and both are paid.

For another version of a video, change the seed or the prompt. Once a video is delivered or has failed, the same request is a new one.

## Billing

Each video is billed to the loopling account that owns the API key. Hermes does not ask for approval before a generation. The result carries `cost_usd`, the amount loopling says it charged, and leaves it out when loopling did not say.

- **Refused** (a bad value, no balance, a rate limit): final, shown in loopling's own words, not charged.
- **Failed or cancelled while rendering**: final, not charged. The next request is a new generation.
- **A failed status check** says nothing about the video. The plugin asks again until a minute past the deadline loopling gives for it.
- **The finished file could not be saved**: the result carries its link, which works for a limited time, and the same request collects the file again at no cost.

## What the plugin does on your machine

- Network: HTTPS to `loopling.ai` with the API key (image upload, the request, its status), the public model list without the key, and one download of the finished video from the link loopling returns, also without the key. The address is fixed in the code. Prompts, settings and input images are sent to loopling.
- Each request carries `"metadata": {"client": "hermes-agent"}`, so loopling can tell which program sent it. It says nothing about you.
- Credentials: the key is read through Hermes for each request. It is not stored or logged.
- Files: the finished video in the Hermes media cache. For a video not yet delivered, the plugin's Hermes state holds its `Idempotency-Key`, its id, a SHA-256 digest of the request, and the SHA-256 and file id of each local image. It drops them once the video is saved or has failed.
- Nothing else: no telemetry, shell commands, background processes or self-update.

## Development

The tests run offline against a stand-in for the API and need a Hermes Agent checkout installed in the same environment:

```sh
pytest tests
hermes plugins validate . --require-sdk
```

## License

MIT. See [LICENSE](LICENSE).
