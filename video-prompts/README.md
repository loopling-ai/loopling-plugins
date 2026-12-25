# video-prompts

Prompt skills for AI video models. Give your assistant an idea, a script or a picture, and it writes one prompt the model can follow in the seconds it has. Bring back a clip that missed, and it finds the words to change.

| Skill | For |
| --- | --- |
| [`seedance-prompt`](skills/seedance-prompt/SKILL.md) | Seedance 2.6, 2.6 Flash, 2.5, 2.5 Flash |
| [`kling-prompt`](skills/kling-prompt/SKILL.md) | Kling 4.5, 4.0 |
| [`gemini-omni-prompt`](skills/gemini-omni-prompt/SKILL.md) | Gemini Omni 1.2 Flash |
| [`magi-2-prompt`](skills/magi-2-prompt/SKILL.md) | MAGI-2 |
| [`happywan-prompt`](skills/happywan-prompt/SKILL.md) | HappyWan |

Each file says in which order to write, how much fits into 5, 10, 15 or 30 seconds, in one take and in several shots, how the model takes pictures, clips and sounds, where its limits are, and what to change when a clip did not follow. No account is needed: the prompts work wherever the model runs.

## Install

| For | Install |
| --- | --- |
| Any agent that takes [skills](https://agentskills.io), one skill | `npx skills add loopling-ai/loopling-plugins --skill seedance-prompt -g` |
| [Claude Code](https://claude.com/claude-code), all five | `claude plugin marketplace add loopling-ai/loopling-plugins && claude plugin install video-prompts@loopling` |
| [Copilot CLI](https://github.com/github/copilot-cli), all five | `copilot plugin marketplace add loopling-ai/loopling-plugins && copilot plugin install video-prompts@loopling` |

## Tried before it was published

Every prompt here was written by an assistant that had one of these files, in an earlier wording, and nothing else. Every clip is the first one made from its prompt.

**One prompt, four models.** «10 seconds for my ramen place, vertical, how one bowl comes together, a few shots, our sign says KUMO». The prompt was written with [Gemini Omni's file](skills/gemini-omni-prompt/SKILL.md) and went to the other three as it stood. All four changed shots at 3 and 6 seconds, as written, and spelled the sign right. Gemini Omni and MAGI-2 also jumped once inside each of the first two shots, from its first action to its second.

| Model | The clip |
| --- | --- |
| Gemini Omni 1.2 Flash | ![Broth is poured into a black bowl, noodles, egg and onion follow, a cook hands the bowl over under a sign that reads KUMO](assets/ramen-omni.jpg) |
| Kling 4.5 | ![The same steps in warm lamp light, the same bowl throughout, KUMO on the wall](assets/ramen-kling.jpg) |
| HappyWan | ![The same steps, ending in a long dining room with an upright KUMO sign](assets/ramen-happywan.jpg) |
| MAGI-2 | ![The same steps, ending on the bowl under a small lit KUMO sign](assets/ramen-magi.jpg) |

**A script that was far too long.** «Make this fit 10 seconds on Kling 4.5»: ten things to do, a line of twelve words and a knock at the window. The skill kept the end and the whole line, and showed the rest as things already there: flour on her arms, a broom in the corner.

![A baker pulls a tray of loaves from the oven, burns her thumb, laughs, speaks, and a customer knocks at the window behind her](assets/bakery.jpg)

**An ad in four shots.** «15 second vertical ad for my bike repair shop, a few shots, end on our name: PEDAL», on Seedance 2.6 Flash.

![A red bicycle comes in through the door, hangs on a stand while a mechanic watches its wheel turn, a woman in a yellow raincoat rides out, the shop sign PEDAL](assets/pedal.jpg)

**A joke in one take.** «My grandma opens the fridge and finds a tiny dragon eating the leftovers. Funny. 8 seconds.», on Kling 4.5.

![A grandmother opens a fridge, a small green dragon sits in the lasagna, and she holds a fork out to it](assets/dragon.jpg)

**One take, in Chinese.** «雨夜，两个武士对峙，一刀之后一片落叶断成两半，8 秒，要有电影感», on MAGI-2.

![Two samurai in the rain, a red leaf falls between them, a cut, and its two halves on wet stone](assets/samurai.jpg)

## Change it

The five files are written by `node build.mjs` from the text they share and the facts of each model. Change that file, never a `SKILL.md` alone; `node build.mjs --check` says whether they agree.

MIT. loopling makes these skills and also runs these models. It is an independent service; the models' makers have no part in it.
