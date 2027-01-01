---
changelogVersion: 1
plugin: "samuelxiong630_loopling"
version: "1.1.2"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [1.1.2]

### Added

- Wan 3.0 (`wan-3.0`): 720p and 1080p, sound on or off, 4 to 15 seconds, from text, a first and a last frame, or up to 20 references.

### Fixed

- `aspect_ratio: "adaptive"` no longer asks for a first frame on the Seedance models.
- A reference sound alone is refused before the request is sent on `happywan`, `magi-2.5` and `magi-2`, which need a reference picture or clip beside it.

### Migration

- Set a price for `wan-3.0` before you offer it.
