---
translations:
  zh-CN: README.zh-CN.md
---
# loopling

Makes video clips from text, an image, first and last frames or references through the loopling API. loopling is a paid API, and one key is used for all sixteen models below.

## Channel setup

1. Create an API key at https://loopling.ai/developers?src=new-api. A key starts with `lpl_`. The loopling account needs one completed top-up first.
2. On the gateway's Channels page, create a channel, choose loopling among the plugins, and paste the key. The channel type is Task Plugin (61).
3. Leave Base URL as it is, `https://loopling.ai`.
4. Choose the models to offer and set a price for each. The gateway refuses a model that has no price.
5. To check the key, choose Query Balance in the channel's menu. The gateway's own channel test does not support task plugins.

Two settings keep one customer request from becoming two clips on your loopling account:

- Use one loopling key per channel, and offer a model through one loopling channel only.
- Set the gateway's Max Retries, shown at the top of the Channels page, to 1 or more. When the answer to a submission is lost, the gateway then sends it again, and loopling returns the clip it has already started. With 0, the customer may be refunded while that clip stays on your loopling account.

This version does not work with channels of type New API (60).

## Models and endpoints

| Model | Resolutions | Seconds | Frames | Reference pictures / clips / sounds |
| --- | --- | --- | --- | --- |
| `seedance-2.6` | 720p, 1080p, 4k | 4 to 30 | first, last | 30 / 10 / 10 |
| `seedance-2.6-flash` | 480p, 720p, 1080p | 4 to 30 | first, last | 10 / 5 / 5 |
| `seedance-2.5` | 480p, 720p, 1080p, 4k | 4 to 30 | first, last | 30 / 10 / 10 |
| `seedance-2.5-flash` | 480p, 720p | 4 to 30 | first, last | 10 / 5 / 5 |
| `happywan` | 480p, 720p, 1080p | 2 to 45 | first, last | 50 / 10 / 10 |
| `wan-3.0` | 720p, 1080p | 4 to 15 | first, last | 10 / 5 / 5 |
| `magi-2.5` | 1080p | 4 to 30 | none | 50 / 10 / 10 |
| `magi-2` | 1080p | 4 to 30 | none | 10 / 5 / 5 |
| `kling-4.5` | 480p, 1080p | 3 to 45 | first, last | none |
| `kling-4.0` | 720p, 1080p | 4 to 30 | first, last | 10 / 5 / 0 |
| `pixverse-v7` | 480p, 720p, 1080p, 2k | 4 to 60 | first | 30 / 5 / 5 |
| `omni-1.2-flash` | 720p, 1080p, 4k | 3 to 15, or 3 to 10 with a last frame | first, last | 6 / 0 / 0 |
| `muse-video-2` | 720p | 4 to 30 | first | 20 / 0 / 0 |
| `seedance-2.0-mini` | 480p, 720p | 4 to 15 | first, last | 9 / 3 / 3 |
| `seedance-2.0` | 480p, 720p, 1080p, 4k | 4 to 15 | first, last | 9 / 3 / 3 |
| `seedance-2.0-fast` | 480p, 720p | 4 to 15 | first, last | 9 / 3 / 3 |

A request takes frames or references, not both. The Seedance 2.0 models take at most 12 references in all.

| Endpoint | Use |
| --- | --- |
| `POST /v1/videos` | JSON, or a form with files. Read the clip at `GET /v1/videos/{id}` and download it at `GET /v1/videos/{id}/content`. |
| `POST /v1/responses` | JSON. `input` holds the text and the pictures. Works with `stream`, with `background`, or as one answer. |

The gateway does not send requests at its older address, `POST /v1/video/generations`, to channels of type Task Plugin.

### Request fields

Each field is read at the top level or inside `metadata`.

| Field | Meaning |
| --- | --- |
| `prompt` | What the clip shows. A Seedance model also works without it when a frame, a reference picture or a reference clip is sent. |
| `seconds`, `duration` or `duration_seconds` | The length in whole seconds. Left out, it is 5. |
| `resolution` | Left out, it is 720p, or 1080p on `kling-4.5`, `magi-2.5` and `magi-2`. |
| `aspect_ratio` or `ratio` | Such as `16:9` or `9:16`. Left out, the clip takes the shape of its first frame, or 16:9. |
| `size`, or `width` with `height` | A resolution and a shape in one, such as `1280x720`. Pixels close to a frame the model renders mean that frame: `832x480` is 480p in 16:9. |
| `first_frame_url`, `last_frame_url` | The pictures a clip opens and closes on. |
| `reference_image_urls`, `reference_video_urls`, `reference_audio_urls` | Lists of references. A prompt can name them `@Image1`, `@Video1`, `@Audio1`. |
| `image`, `input_reference`, `images` | Pictures that do not say what they are for. One is the first frame, two are the first and the last frame, three or more are references. They are references too where a model takes fewer frames. `metadata.action` with `first_tail_to_video` or `reference_to_video` decides instead. |
| `generate_audio`, `seed`, `output_format`, `return_last_frame` | Sound, a repeatable result, `mp4` or `mov`, and the last frame as a picture. |

A picture, a clip or a sound is an http or https address, a data URL, or a file in a form. Seedance's own `content` list, with a role for each part, is read as well.

### Fields that change nothing

| Field | What happens |
| --- | --- |
| `fps`, `watermark`, `camera_fixed`, `cfg_scale`, `guidance_scale`, `negative_prompt` | Accepted and not used. |
| `quality` | Used when it names a resolution of the model, such as `1080p`. Any other word is not used. |
| `generate_audio: false` on `magi-2.5`, `magi-2`, `kling-4.5`, `omni-1.2-flash` and `muse-video-2` | The clip is made with sound, as every clip of these models is. |
| Any other field the plugin does not know, such as `user` or `style` | Not used and not sent. |

These are refused with HTTP 400, before anything is sent or billed: a length, a resolution, a shape or a number of references the model does not take, `n` above 1, a length in `frames` or `num_frames`, `draft`, `callback_url`, `webhook_url`, and a picture, a clip or a sound in a field the plugin does not know.

## Billing

| Usage field | What it charges for |
| --- | --- |
| `seconds` | The seconds of the clip. On the Seedance models, `happywan`, `wan-3.0`, `kling-4.0` and `pixverse-v7`, also the seconds of its reference clips. |
| `resolution` | The resolution of the clip. Models with one resolution do not have this field. On `happywan` it is `480P`, `720P` or `1080P`. |
| `video_input` | `video` when the request holds a reference clip, `none` when it does not. Only the Seedance models, `kling-4.0`, `magi-2.5` and `magi-2` have this field. |

Plugins that come with the gateway also have `happywan` and `kling-4.0`. In Model Pricing, set the prices of these two on their loopling tab.

The gateway reserves the seconds the request asks for. The length of a reference clip is known once loopling has read it, so the most it can count for is reserved until then: 45 seconds on `happywan`, 15 on `wan-3.0` and the Seedance 2.0 models, 30 on the others. When the clip is done, the gateway charges the seconds and the resolution loopling reports. Reference clips count for at least two thirds of the clip's length on the Seedance models, and for at least all of it on `kling-4.0`.

A clip that fails or is cancelled is refunded in full.

## Example

```bash
curl https://gateway.example.com/v1/videos \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model": "seedance-2.5", "prompt": "A paper lantern drifts over a night harbour", "seconds": "5", "size": "1280x720"}'
```

## Limits

- loopling limits how many clips one account runs at once: https://loopling.ai/developers/docs/rate-limits. A request above that is answered with HTTP 429.
- A picture sent inside a request may have at most 20 MB, and all files of one request at most 40 MB together. Larger files go in as addresses.
- The gateway passes loopling's own errors on to its customer. When the loopling account has too little credit for a request, that error names the credit it has left.
- The gateway fetches a finished clip from loopling each time it is downloaded. A clip deleted at loopling can no longer be downloaded.
- `GET /v1/video/generations/{task_id}` shows the gateway's customer loopling's own answer, with what the clip cost your loopling account. `GET /v1/videos/{id}` does not show that cost.
- The plugin sends loopling the fields and files of the request, the channel key, the gateway's task id as `Idempotency-Key`, and the User-Agent `loopling-new-api/1.1.2`. It sends nothing about the gateway's users.
