---
name: magi-2-prompt
description: "Write, fit or repair a video prompt for MAGI-2. Use when someone names MAGI-2. Also when no model is named and no other video-prompt skill is installed, for an idea, a script or a photo to turn into an AI video, or a clip that did not do what its prompt said. Covers text, image and reference to video."
license: MIT
---

# MAGI-2 prompt

Turn what the person wants into one prompt that MAGI-2 can follow in the seconds it has, or repair one it did not follow.

## 1. Start

Write first, ask later. Take what they gave you and make up the rest. Ask one question only when there is no idea at all.

- **When nobody says:** MAGI-2, 10 seconds, 1080p, 16:9 (9:16 for a phone feed).
- **One take or several shots.** One take when it all happens in one place or along one path: a joke, a mood, an ad for one product. Several shots when places or times jump: how a thing is made, before and after, a story.
- **"Make me a video" may mean the clip.** Show the prompt first. Make the clip once they say yes and know its price (step 8).
- **Language.** Talk to the person in theirs. Write the prompt in English, the language these were tried in. A spoken line stays in the language it is to be heard in: `She says in Spanish, "…"`

## 2. One take

Write it in this order:

1. **The kind of film, and the take.** "Coffee shop ad, one continuous take."
2. **Who, where, when.** One thing to know each one by: "a barista in a mustard apron". Their own picture is named here: "the sneaker in image 1".
3. **The light and the look.** Where the light comes from, its colour, what it falls on: "one lantern behind the rain, wet black stone". Say so if it is to look drawn or modelled, not filmed. Words like cinematic, epic, stunning and 8K show nothing; leave them out.
4. **What happens, in order.** Only what a camera can see: "taps it once with a spoon", not "a tense moment". What must stay the same is named again where it could get lost: "dives back into the same white cup".
5. **A spoken line,** if there is one. Who says it, how, then the words: `She says, flat and slow, "Use a fork,"`
6. **The camera.** One path: where it starts, how it moves, where it ends. Or it stays: "The camera is fixed."
7. **The sound.** What is heard first, and what after. Then the music, or none. Where the sounds are the point (a pour, a voice, a joke), write "No music." Where the picture makes little sound of its own, say which music: "slow piano, soft".

Written by these steps, for MAGI-2, 8 seconds, 16:9:

```text
Samurai film, one continuous take. Rainy night, stone courtyard, one lantern behind the rain. Two samurai face each other, one in a straw hat, one in white, hands on their swords. A red maple leaf falls between them. The one in the straw hat draws, cuts once and is still; then the leaf parts into two halves. The camera follows the leaf slowly from their faces down to the wet stones. Sound: steady rain, one ring of steel. No music.
```

It came on the first try, in this order and in one take. On the stones the two halves lay as two small leaves.

## 3. Several shots

One line for each shot, in their order: what is seen, one or two actions, that shot's camera. Before them the place and the light, after them what stays the same throughout and the sound. For MAGI-2, lay them out in time, each with its start and its end, and make them add up to the clip's length, or the plan is squeezed to fit ([checklist](https://sand.ai/resource/magi-2-prompt-guide/#essential-tips)).

Written that way, for MAGI-2, 10 seconds, 9:16:

```text
Ramen shop ad in three shots: one bowl comes together and is served under the shop's sign. A small ramen counter at night. Warm lamps hang low over dark wood and light up the steam and a deep black bowl; the room behind is dim.
[0-3s] Shot 1: close, just above the rim of the empty black bowl. A cook's hands, in rolled-up indigo sleeves, pour golden broth from a ladle, then lower thin noodles into it with long chopsticks. The camera is fixed.
[3-6s] Shot 2: straight down on the same bowl. Two slices of browned pork already lie on the noodles. The same hands set half a soft egg with an orange yolk beside them, and chopped green onion falls over it. The camera sinks slowly toward the bowl.
[6-10s] Shot 3: from the guest's side of the counter. The same hands slide the finished bowl toward us and let go. The camera starts close on the steaming bowl, pulls back until the lit sign on the wall above it is in the frame too, and rests there. The sign reads "KUMO" in plain white capitals.
It is the same black bowl and the same cook throughout. Sound: broth running into the bowl, the slap of noodles, the patter of onion, then the bowl sliding over wood. Music: upright bass and brushed drums, slow and soft.
```

It came on the first try: cuts at about 3 and 6 seconds, one bowl throughout, and the sign spelled right. Inside each of the first two shots it jumped once, from the broth to the noodles and from the egg to the onion: one action a shot would have been safer.

## 4. How much fits

Count actions by the time they take. A tap or a look is one; pouring a cup, crossing a room or a spoken sentence is two or three. Light, look and material take none.

| Seconds | Actions in one take | Or shots |
| --- | --- | --- |
| 5 | one action and its end | – |
| 8 to 10 | up to seven | two or three |
| 15 | up to ten | three or four |
| 30 | – | six to eight |

Speech runs at two or three words a second. Let it fill half the clip at most. Too little for the seconds, and the model makes things up; too much, and it hurries, cuts or leaves things out.

**When they bring too much,** a whole script or a list: keep the end, and every spoken word that fits. Show what came before as things already there: flour on her arms, a broom in the corner. Say what you left out, and offer the longer film in shots.

Stop when every step has its sentence.

## 5. Their own pictures, clips and sounds

- It takes no first or last frame. Send the picture as a **reference** and say where it belongs: "the clip opens on image 1".
- Call a file by its kind and its place in the list: `image 1`, `video 1`, `audio 1`. For each, say what it gives and what may change ([basic prompts](https://sand.ai/resource/magi-2-prompt-guide/#basic-prompts)).
- One photo shows one side. Stay on that side, or the model makes up the others; more photos help.
- A name on a sign or a product: a short word in quotes, as it should read. A logo or a price that must be exact goes on top of the finished clip.

## 6. Check it, then hand it over

- One camera path a shot, one speaker at a time, no more actions than step 4 allows.
- There is no field for a negative prompt. Say what should be there; "no" works for music, sounds, subtitles, faces and cuts.
- Say who or what carries the camera, where it stands and how fast it goes ([advanced](https://sand.ai/resource/magi-2-prompt-guide/#advanced-prompts)).
- Write a steady sound once, and a single sound at its moment ([advanced](https://sand.ai/resource/magi-2-prompt-guide/#advanced-prompts)).
- Put the words on a poster or a product in quotes, as they should read ([checklist](https://sand.ai/resource/magi-2-prompt-guide/#essential-tips)).
- What it takes at loopling; another service may take less:

|  | MAGI-2 |
| --- | --- |
| Seconds | 4 to 30 |
| Sizes | 1080p |
| First and last frame | no |
| References | 10 pictures, 5 clips, 5 sounds |
| Sound | always on |

Hand over the prompt in one code block. Under it, in the person's language, four short points at most: what it shows; what you made up or left out, and what of theirs would make it truer, such as a photo of their own sign; model, seconds, shape and size; how to make it. If the prompt hangs on something MAGI-2 is weak at, say so. It did all three prompts of our [Arena](https://loopling.ai/arena); in the clip of step 2 the two halves of the leaf came to rest as two small leaves.

## 7. When a clip did not do it

**A prompt you wrote:** find the first moment that went wrong, and change the words for that moment only.

**A prompt somebody else wrote:** write it new by step 2 or 3. Keep what they wanted to see and hear, as far as step 4 lets you, and turn a word like "epic music" into something to hear: "drums and horns, rising". What you give up first is how the camera gets there. Say in one line what you changed and why.

| In the clip | Try |
| --- | --- |
| A cut or a dissolve where the place changes | Say what carries the camera across: "the camera follows him through the door". If it fails again, make two clips. |
| A cut anywhere else in one take | Say "one continuous take" at the front, and take an action out. |
| Something changes or is gone | Name it once more at the moment it must still be there, with "the same". |
| Actions are hurried or missing | Take one out, or add seconds. |
| Things nobody asked for | Too little happens for the seconds. Say what happens there, or take fewer seconds. |
| Another camera move | Say where the camera starts and where it ends, and nothing else about it. |
| Music or subtitles nobody asked for | End with "No music." and "No subtitles." |
| The wrong one speaks | Put what you know them by right before the line: `The man in the grey coat says, "…"` |

## 8. Make the clip

The prompt works wherever MAGI-2 runs, so use what the person has. At loopling, in a browser, with the price beside the button: https://loopling.ai/developers/playground/magi-2. From an assistant, its MCP server `https://loopling.ai/mcp` or the skill `npx skills add https://loopling.ai` gives the exact price first and tells the assistant to ask for a yes. Prices per second, to read without a key: https://loopling.ai/v1/models.

loopling makes this skill. It is an independent service, not Sand.ai. Read for it: Sand.ai's [prompt guide](https://sand.ai/resource/magi-2-prompt-guide/). More prompts beside their clips: https://loopling.ai/developers/guides/magi-2-prompt-guide
