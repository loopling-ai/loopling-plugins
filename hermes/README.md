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

`hermes-loopling` is its name in the Hermes catalog. From this repository, install it with `hermes plugins install loopling-ai/loopling-plugins/hermes --enable`.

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

A long video can take longer than the time Hermes gives one tool call. The generation goes on at loopling, and the plugin remembers it: the same request, with exactly the same arguments, collects that video instead of paying for a second one. To wait longer in the first place, raise the limit:

```sh
hermes config set timeouts.tools.sequential_call 1800
```

## Billing

Each video is billed to the loopling account that owns the API key. Hermes does not ask for approval before a generation. The result carries `cost_usd`, the amount loopling says it charged, and leaves it out when loopling did not say.

- **Refused** (a bad value, no balance, a rate limit): final, shown in loopling's own words, not charged.
- **Failed or cancelled while rendering**: final, not charged. The next request is a new generation.
- **No clear answer to a request** (a lost connection, a gateway's error page, HTTP 409 or 500): the video may have been accepted. The plugin repeats the same request up to twice under the same `Idempotency-Key`, which never starts a second video. If there is still no answer, the key is kept and the same request later goes out under it again.
- **A failed status check** says nothing about the video. The plugin asks again until a minute past the deadline loopling gives for it.
- **The finished file could not be saved**: the result carries its link, which works for a limited time, and the same request collects the file again at no cost.

## What the plugin does on your machine

- Network: HTTPS to `loopling.ai` with the API key (image upload, the request, its status), the public model list without the key, and one download of the finished video from the link loopling returns, also without the key. The address is fixed in the code. Prompts, settings and input images are sent to loopling.
- Each request carries `"metadata": {"client": "hermes-agent"}`, so loopling can tell which program sent it. It says nothing about you.
- Credentials: the key is read through Hermes for each request. It is not stored or logged.
- Files: the finished video in the Hermes media cache. For a video not yet delivered, the plugin's Hermes state holds its `Idempotency-Key`, its id and a SHA-256 digest of the request, and drops them once the video is saved or has failed.
- Nothing else: no telemetry, shell commands, background processes or self-update.

## Development

The tests run offline against a stand-in for the API and need a Hermes Agent checkout installed in the same environment:

```sh
pytest tests
hermes plugins validate . --require-sdk
```

## License

MIT. See [LICENSE](LICENSE).
