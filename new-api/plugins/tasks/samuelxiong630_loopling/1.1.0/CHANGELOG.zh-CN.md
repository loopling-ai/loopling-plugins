---
changelogVersion: 1
plugin: "samuelxiong630_loopling"
version: "1.1.0"
locale: "zh-CN"
---
# Changelog

## [1.1.0]

### Added

- 新增 MAGI-2.5（`magi-2.5`）：1080p，带声音，4 到 30 秒，支持文生视频，或使用最多 70 个参考素材。开放前请先为它设置价格。

## [1.0.0]

### Added

- 支持十四个模型的文生视频、首帧生视频、首尾帧生视频，以及用参考图片、参考视频和参考音频生成视频。
- 支持 `POST /v1/videos`（JSON 或带文件的表单）和 `POST /v1/responses`（`stream`、`background` 或一次性返回）。
- 按秒数和分辨率计费，部分模型还区分是否带有参考视频。最终按 loopling 返回的秒数结算，失败或被取消的视频会退款。
- 模型不支持的请求会在发送前被拒绝，并说明应该怎样填写。
- 提交后没有收到响应时可以安全重试，每个网关任务有自己的幂等键，不会重复生成视频。
- 在渠道列表里显示 loopling 账户的余额。
