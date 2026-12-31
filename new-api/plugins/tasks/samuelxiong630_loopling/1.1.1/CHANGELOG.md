---
changelogVersion: 1
plugin: "samuelxiong630_loopling"
version: "1.1.1"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [1.1.1]

### Changed

- The description names the main models and image to video. The Chinese page says how an account can be topped up. The plugin works as in 1.1.0.

## [1.1.0]

### Added

- MAGI-2.5 (`magi-2.5`): 1080p with sound, 4 to 30 seconds, from text or from up to 70 references. Set a price for it before you offer it.

## [1.0.0]

### Added

- Make clips from text, from a first frame, from a first and a last frame, or from reference pictures, clips and sounds, on fourteen models.
- Take requests at `POST /v1/videos`, as JSON or as a form with files, and at `POST /v1/responses`, with `stream`, with `background` or as one answer.
- Charge by seconds and resolution, and by the presence of a reference clip on the models whose price depends on it. The final charge follows the seconds loopling reports, and a clip that fails or is cancelled is refunded.
- Refuse what a model cannot take before anything is sent, with a sentence that says what to send instead.
- Send a submission again after a lost answer without starting a second clip, because each gateway task has its own idempotency key.
- Show the balance of the loopling account in the channel list.
