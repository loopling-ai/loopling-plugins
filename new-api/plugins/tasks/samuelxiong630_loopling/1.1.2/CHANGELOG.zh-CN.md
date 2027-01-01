---
changelogVersion: 1
plugin: "samuelxiong630_loopling"
version: "1.1.2"
locale: "zh-CN"
---
# Changelog

## [1.1.2]

### Added

- 新增 Wan 3.0（`wan-3.0`）：720p 和 1080p，声音可开可关，4 到 15 秒，支持文生视频、首尾帧，或使用最多 20 个参考素材。

### Fixed

- Seedance 系列使用 `aspect_ratio: "adaptive"` 时，不再要求提供首帧。
- `happywan`、`magi-2.5` 和 `magi-2` 需要参考图片或参考视频配合参考音频。只有音频的请求会在发送之前被拒绝。

### Migration

- 开放 `wan-3.0` 前，先为它设置价格。
