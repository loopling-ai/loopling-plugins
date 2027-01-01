# loopling for OhMyGame

An [OhMyGame](https://github.com/WhiteTowerAI/ohmygame) plugin that makes videos with the video models on [loopling](https://loopling.ai/developers). It is made by loopling. You bring your own loopling key, and your loopling account pays for each video.

## Set up

1. Install the plugin from the Plugins page, or run `omg plugin add loopling-ai/loopling`.
2. Make a key at https://loopling.ai/developers/keys. You can create one after your first top-up.
3. Put it in under Settings → Providers → loopling, or run `omg plugin config loopling apiKey <key>`.

OhMyGame keeps the key and puts it only into requests to `loopling.ai`. The plugin never sees it, and reads no environment variable.

## Use

```sh
omg gen video "The ship lands on the ice planet" --model loopling/seedance-2.6 --seconds 8
omg gen video "The knight looks up" --model loopling/happywan --images hero.png
omg gen video "The knight runs" --model loopling/kling-4.0 --images front.png --images back.png --options '{"imagesAs":"reference"}'
```

Pictures are the first frame and, where the model takes one, the last; with `imagesAs` set to `reference` the video keeps their look instead. Left out, the length is 5 seconds and the resolution is the model's lowest. Every video has sound.

With no default video model set, OhMyGame uses the first one it lists, and it lists plugins by name. To keep the model you use now, set it: `omg config set gen.video <plugin>/<model>`, or pick it in Settings → Providers.

| Model | Resolutions | Seconds | Frames | Reference pictures |
| --- | --- | --- | --- | --- |
| `pixverse-v7` | 480p, 720p, 1080p, 2K | 4–60 | first | 30 |
| `omni-1.2-flash` | 720p, 1080p, 4K | 3–15 | first, last | 6 |
| `seedance-2.6` | 720p, 1080p, 4K | 4–30 | first, last | 30 |
| `seedance-2.6-flash` | 480p, 720p, 1080p | 4–30 | first, last | 10 |
| `muse-video-2` | 720p | 4–30 | first | 20 |
| `kling-4.5` | 480p, 1080p | 3–45 | first, last | – |
| `kling-4.0` | 720p, 1080p | 4–30 | first, last | 10 |
| `seedance-2.0-mini` | 480p, 720p | 4–15 | first, last | 9 |
| `happywan` | 480p, 720p, 1080p | 2–45 | first, last | 50 |
| `wan-3.0` | 720p, 1080p | 4–15 | first, last | 10 |
| `magi-2.5` | 1080p | 4–30 | – | 50 |
| `magi-2` | 1080p | 4–30 | – | 10 |
| `seedance-2.5-flash` | 480p, 720p | 4–30 | first, last | 10 |
| `seedance-2.5` | 480p, 720p, 1080p, 4K | 4–30 | first, last | 30 |
| `seedance-2.0` | 480p, 720p, 1080p, 4K | 4–15 | first, last | 9 |
| `seedance-2.0-fast` | 480p, 720p | 4–15 | first, last | 9 |

The list is the one `GET https://loopling.ai/v1/models` gave on 2027-01-01. Reference video and audio, edits and extensions are not in the plugin yet.

## When something goes wrong

- **loopling turns a request down** (a wrong setting, no balance, too many at once): final and not charged. You see loopling's own message.
- **A video fails or is cancelled**: final and not charged.
- **No clear answer to a submit** (a lost connection, a gateway's error page, HTTP 409 or 500): the plugin sends the same request again with the same `Idempotency-Key`, which can't start a second video. If there is still no answer, or loopling turns a repeat down, run the same request again within 7 days and it is picked up: until a video is saved, its request stays in a small file in the plugin's data folder.
- **OhMyGame closes, or the download fails**: run the same request again within 7 days. It goes on with the video you already paid for.
- **You stop a run**: a video still in loopling's queue is cancelled and not charged. One already being made can't be stopped and is charged; the same request picks it up.

The plugin waits until the time loopling gives as the latest end of a job, plus a minute. The result names the charge when loopling reports it.

## What is sent

Your prompt, the settings and the pictures you choose, and `"metadata": {"client": "ohmygame"}`, which tells loopling the request came from this plugin and nothing about you. Pictures are uploaded under a neutral name.

## Develop

`node --test` runs the tests, without a key or a network. `omg plugin check .` checks the folder. A coding agent helped to write this plugin.

Apache-2.0. The plugin follows the shape of OhMyGame's built-in provider plugins.
