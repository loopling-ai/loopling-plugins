# loopling for Antigravity

Ask the agent for a video: a launch video for the project you have open, an ad, an episode of a short drama. [loopling](https://loopling.ai) writes the script, shows you the exact price, and films it once you say yes: every shot, the voices, the music and the edit, in one video from 15 seconds to 15 minutes.

- **Launch videos and ads:** the agent tells loopling what your project does and who it is for. Add a logo or product photos and they appear in it.
- **Short dramas:** episode after episode in 9:16, with the same faces, voices and places. Paste your script, or just the idea.
- **One clip or picture** from a model you name, such as Seedance, Kling, HappyWan or MAGI-2.

## Install

```bash
agy plugin install https://github.com/loopling-ai/loopling-plugins/tree/main/antigravity
```

Then sign in to your loopling account, in your own browser:

- **Antigravity app:** Plugins → Installed → loopling → **Sign in**
- **Antigravity CLI:** start `agy`, open `/plugin`, expand loopling under Installed and choose **Sign in**

If Antigravity asks for a code, paste the one from the page you signed in on. No account yet? You can make one there. No API key is needed.

## Try it

> Read this project's README and write a 30-second launch video for it. Show me the script and the price before you film anything.

> Write episode 1 of a vertical short drama: a night nurse inherits a hotel nobody ever leaves. 60 seconds. Show me the script and the price before you film anything.

A script takes about 10 minutes and costs nothing. Change it as often as you like. A 30-second film is usually ready about 40 minutes after your yes, a longer one later.

## What it costs

The plugin is free. A film costs $0.45 a second at 1080p or $0.30 at 720p, paid from your prepaid loopling balance: [prices of films and of every model](https://loopling.ai/developers/pricing). You see the exact price first, and nothing is made before your yes. A film that fails is not charged.

## What it sends

The plugin is one remote server, `https://loopling.ai/mcp`, and one skill. It installs no program and runs no hooks. What you ask loopling to make goes to loopling, with what the agent tells it about your project and the pictures you add, and on to the AI providers that make the pictures, voices and video. More in the [privacy policy](https://loopling.ai/legal/privacy).

## Help

[hello@loopling.ai](mailto:hello@loopling.ai) · [Issues](https://github.com/loopling-ai/loopling-plugins/issues)
