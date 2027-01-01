---
locale: zh-CN
---
# loopling

通过 loopling API 生成视频，支持文生视频、图生视频、首尾帧和参考生视频。loopling 是付费 API，下面十六个模型共用一个密钥。

## 渠道设置

1. 在 https://loopling.ai/developers?src=new-api&lang=zh 创建 API 密钥，密钥以 `lpl_` 开头。loopling 账户需要先完成一次充值，可用银行卡，在中国也可用微信支付。
2. 在网关的「渠道」页面创建渠道，在插件中选择 loopling，然后填入密钥。渠道类型是任务插件 (61)。
3. API 地址保持默认的 `https://loopling.ai`。
4. 选择要开放的模型，并为每个模型设置价格。没有设置价格的模型，网关会拒绝请求。
5. 在渠道菜单中选择「查询余额」，可以确认密钥是否有效。网关自带的渠道测试不支持任务插件。

下面两项设置可以避免用户的一次请求在你的 loopling 账户里生成两个视频：

- 每个渠道只填一个 loopling 密钥，同一个模型只通过一个 loopling 渠道开放。
- 把网关的「最大重试」设为 1 或更大，入口在「渠道」页面顶部。提交后没有收到响应时，网关会再发一次，loopling 会返回已经开始生成的那个视频。设为 0 时，用户可能收到退款，而那个视频仍计在你的 loopling 账户上。

本版本不能用于 New API (60) 类型的渠道。

## 模型与接口

| 模型 | 分辨率 | 时长（秒） | 首尾帧 | 参考图片 / 视频 / 音频数量上限 |
| --- | --- | --- | --- | --- |
| `seedance-2.6` | 720p、1080p、4k | 4 到 30 | 首帧、尾帧 | 30 / 10 / 10 |
| `seedance-2.6-flash` | 480p、720p、1080p | 4 到 30 | 首帧、尾帧 | 10 / 5 / 5 |
| `seedance-2.5` | 480p、720p、1080p、4k | 4 到 30 | 首帧、尾帧 | 30 / 10 / 10 |
| `seedance-2.5-flash` | 480p、720p | 4 到 30 | 首帧、尾帧 | 10 / 5 / 5 |
| `happywan` | 480p、720p、1080p | 2 到 45 | 首帧、尾帧 | 50 / 10 / 10 |
| `wan-3.0` | 720p、1080p | 4 到 15 | 首帧、尾帧 | 10 / 5 / 5 |
| `magi-2.5` | 1080p | 4 到 30 | 不支持 | 50 / 10 / 10 |
| `magi-2` | 1080p | 4 到 30 | 不支持 | 10 / 5 / 5 |
| `kling-4.5` | 480p、1080p | 3 到 45 | 首帧、尾帧 | 不支持 |
| `kling-4.0` | 720p、1080p | 4 到 30 | 首帧、尾帧 | 10 / 5 / 0 |
| `pixverse-v7` | 480p、720p、1080p、2k | 4 到 60 | 首帧 | 30 / 5 / 5 |
| `omni-1.2-flash` | 720p、1080p、4k | 3 到 15，带尾帧时 3 到 10 | 首帧、尾帧 | 6 / 0 / 0 |
| `muse-video-2` | 720p | 4 到 30 | 首帧 | 20 / 0 / 0 |
| `seedance-2.0-mini` | 480p、720p | 4 到 15 | 首帧、尾帧 | 9 / 3 / 3 |
| `seedance-2.0` | 480p、720p、1080p、4k | 4 到 15 | 首帧、尾帧 | 9 / 3 / 3 |
| `seedance-2.0-fast` | 480p、720p | 4 到 15 | 首帧、尾帧 | 9 / 3 / 3 |

首尾帧和参考素材不能在同一个请求里同时使用。Seedance 2.0 系列的参考素材合计不超过 12 个。

| 接口 | 用法 |
| --- | --- |
| `POST /v1/videos` | JSON，或带文件的表单。用 `GET /v1/videos/{id}` 查询，用 `GET /v1/videos/{id}/content` 下载。 |
| `POST /v1/responses` | JSON，文字和图片放在 `input` 里。支持 `stream`、`background` 和一次性返回。 |

网关不会把旧地址 `POST /v1/video/generations` 的请求交给任务插件渠道。

### 请求字段

每个字段都可以写在顶层，也可以写在 `metadata` 里。

| 字段 | 含义 |
| --- | --- |
| `prompt` | 视频内容。Seedance 系列在带有首帧、参考图片或参考视频时可以不填。 |
| `seconds`、`duration` 或 `duration_seconds` | 时长，整数秒。不填时为 5 秒。 |
| `resolution` | 不填时为 720p，`kling-4.5`、`magi-2.5` 和 `magi-2` 为 1080p。 |
| `aspect_ratio` 或 `ratio` | 画面比例，例如 `16:9`、`9:16`。不填时跟随首帧，没有首帧则为 16:9。 |
| `size`，或 `width` 加 `height` | 同时指定分辨率和比例，例如 `1280x720`。像素值接近模型支持的尺寸时，按那个尺寸生成：`832x480` 就是 16:9 的 480p。 |
| `first_frame_url`、`last_frame_url` | 视频的首帧和尾帧图片。 |
| `reference_image_urls`、`reference_video_urls`、`reference_audio_urls` | 参考素材列表。提示词里可以用 `@Image1`、`@Video1`、`@Audio1` 指代。 |
| `image`、`input_reference`、`images` | 没有说明用途的图片。一张作首帧，两张作首帧和尾帧，三张及以上作参考图片；模型支持的帧数不够时也作参考图片。`metadata.action` 填 `first_tail_to_video` 或 `reference_to_video` 时，以它为准。 |
| `generate_audio`、`seed`、`output_format`、`return_last_frame` | 是否生成声音、随机种子、`mp4` 或 `mov`、是否返回尾帧图片。 |

图片、视频和音频可以是 http 或 https 地址、data URL，也可以是表单里的文件。Seedance 的 `content` 列表（每一项带 `role`）同样支持。

### 不影响结果的字段

| 字段 | 处理方式 |
| --- | --- |
| `fps`、`watermark`、`camera_fixed`、`cfg_scale`、`guidance_scale`、`negative_prompt` | 可以传入，但不会使用。 |
| `quality` | 值是该模型的分辨率（例如 `1080p`）时按分辨率处理，其他值不会使用。 |
| `magi-2.5`、`magi-2`、`kling-4.5`、`omni-1.2-flash`、`muse-video-2` 上的 `generate_audio: false` | 这些模型的视频都带声音，仍会生成带声音的视频。 |
| 插件不认识的其他字段，例如 `user`、`style` | 不会使用，也不会发送给 loopling。 |

以下请求会在发送和计费之前以 HTTP 400 拒绝：模型不支持的时长、分辨率、比例或参考素材数量，大于 1 的 `n`，用 `frames` 或 `num_frames` 指定的长度，`draft`、`callback_url`、`webhook_url`，以及放在插件不认识的字段里的图片、视频或音频。

## 计费

| 用量字段 | 计费内容 |
| --- | --- |
| `seconds` | 视频的秒数。在 Seedance 系列、`happywan`、`wan-3.0`、`kling-4.0` 和 `pixverse-v7` 上，还包括参考视频的秒数。 |
| `resolution` | 视频的分辨率。只有一种分辨率的模型没有这个字段。`happywan` 的取值为 `480P`、`720P`、`1080P`。 |
| `video_input` | 请求带有参考视频时为 `video`，没有时为 `none`。只有 Seedance 系列、`kling-4.0`、`magi-2.5` 和 `magi-2` 有这个字段。 |

网关自带的插件里也有 `happywan` 和 `kling-4.0`。这两个模型请在「模型定价」中切换到 loopling 标签页，单独设置价格。

网关先按请求的秒数预扣。参考视频的长度要等 loopling 读取后才知道，所以会先按可能计入的最大值预扣：`happywan` 为 45 秒，`wan-3.0` 和 Seedance 2.0 系列为 15 秒，其他模型为 30 秒。视频完成后，网关按 loopling 返回的秒数和分辨率结算。参考视频在 Seedance 系列上至少按视频时长的三分之二计入，在 `kling-4.0` 上至少按视频时长计入。

失败或被取消的视频全额退款。

## 示例

```bash
curl https://gateway.example.com/v1/videos \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model": "seedance-2.5", "prompt": "夜晚的港口上空飘着一盏纸灯笼", "seconds": "5", "size": "1280x720"}'
```

## 限制

- loopling 对每个账户同时生成的视频数量有上限，见 https://loopling.ai/developers/docs/rate-limits?lang=zh 。超出时返回 HTTP 429。
- 请求里直接携带的图片每张不超过 20 MB，一个请求里的文件合计不超过 40 MB。更大的文件请传地址。
- 网关会把 loopling 返回的错误原样转给用户。loopling 账户余额不足时，错误信息里会写出剩余的金额。
- 每次下载视频时，网关都会向 loopling 获取文件。在 loopling 删除的视频无法再下载。
- `GET /v1/video/generations/{task_id}` 会把 loopling 的原始响应返回给网关用户，其中包括该视频在你的 loopling 账户上的费用。`GET /v1/videos/{id}` 不会显示这项费用。
- 插件发送给 loopling 的内容有：请求的字段和文件、渠道密钥、作为 `Idempotency-Key` 的网关任务 ID，以及 User-Agent `loopling-new-api/1.1.2`。不会发送任何网关用户的信息。
