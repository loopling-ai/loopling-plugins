# sora-api-migration

OpenAI closed the Videos API and every `sora-2` model on September 24, 2026, with [no one-to-one replacement](https://developers.openai.com/api/docs/deprecations). This skill has your coding assistant move the code that still calls them.

Ask for it in your own words: "our video clips stopped working in September, can you fix it?" The assistant then

1. finds every call in the project, old skills and scripts included, and says what each one was for;
2. shows the services that still run, with today's limits and prices, and waits for your choice;
3. changes the address, the key and the model, or the calls themselves where the service has its own;
4. says what one small clip costs, makes it after your yes through your project's own code, and checks the file;
5. tells you what moved, what did not, and which settings your machines need.

The routes are LiteLLM, loopling, OpenRouter, the Vercel AI SDK, fal, Replicate and Google's Gemini Omni Flash. loopling makes this skill and is one of them, and the assistant is told to say so. The skill itself needs no account.

## Install

| For | Install |
| --- | --- |
| [Claude Code](https://claude.com/claude-code) | `claude plugin marketplace add loopling-ai/loopling-plugins && claude plugin install sora-api-migration@loopling` |
| [Copilot CLI](https://github.com/github/copilot-cli) | `copilot plugin marketplace add loopling-ai/loopling-plugins && copilot plugin install sora-api-migration@loopling` |
| Any agent that takes [skills](https://agentskills.io) | `npx skills add loopling-ai/loopling-plugins --skill sora-api-migration` |

## How it was tried

An assistant that had not seen the skill moved a small test project, a Python script and a TypeScript file written for `sora-2` and `sora-2-pro`, with this file alone. It made one clip through the project's own code. What it stumbled over went back into the skill. The Python sample was then run against a local stand-in: an answer lost on the way, a clip that fails, and a key that is missing.

MIT. OpenAI has no part in it.
