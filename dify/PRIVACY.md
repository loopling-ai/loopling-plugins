# Privacy

The loopling plugin for Dify sends a clip's request to loopling and brings the clip back into Dify. Extensium Inc. runs loopling. This page says what leaves Dify, to whom, and how long it is kept. loopling's privacy policy covers the rest: https://loopling.ai/legal/privacy

## What leaves Dify

To loopling's API at `https://loopling.ai/v1`:

- **Your API key**, on every call except the model list. Dify keeps the key as a secret credential; the plugin never writes it into an answer, an error or a log.
- **The prompt and the settings** of each clip: model, resolution, length, aspect ratio and sound.
- **Pictures you give a clip**, as a first frame or as reference pictures. A Dify file is read from the address Dify gives for it (your Dify's own, or the file's link if it was added by link) and uploaded, with its file name, to your loopling account's files. A picture link is sent as it is, and loopling reads the picture behind it.
- **A tag naming this integration**, `{"client": "dify"}`, a random idempotency key for each run, and the plugin's name and version as its user agent.

The model list, with its prices, is read from https://loopling.ai/v1/models without the key.

A finished clip is read from loopling's file storage (`*.r2.cloudflarestorage.com`) through its signed link, without the key, and handed to Dify as a file. Dify then keeps it under its own settings.

The plugin sends nothing else: no Dify user, conversation, app or workflow data, and no name or email address. It stores nothing itself; it keeps loopling's public model list in memory for up to a minute.

## Who receives it

loopling receives the requests. To make a clip, loopling passes the prompt and pictures to the AI video-generation providers it works with, as its privacy policy describes; some of them may keep what they are sent, or use it to improve their services, under their own terms.

## How long it is kept

- **A clip's link** is signed and works for 7 days. Reading the clip again with "Get a video clip" gives a fresh link.
- **Uploaded pictures** stay in your loopling account's files until you delete them. Once the account is full, the files used longest ago are deleted first.
- **Clips** stay with your loopling account until you delete them, ask loopling to, or close the account.
- **Request records**, including prompts and settings, stay with your account as the record of what you were billed.
- **Request logs**, which can include short excerpts of what was sent, are kept as long as loopling needs them to run, protect and fix its service.

loopling mainly stores your account and work in Japan, and processes it in other countries too, including the US, Singapore and China. Some video-generation providers operate in China; what is sent to them to make a clip, such as prompts and pictures, can be processed and kept there for a time under their own terms.

## Your data

You can ask to see, correct, export or delete your data: hello@loopling.ai. The full policy: https://loopling.ai/legal/privacy
