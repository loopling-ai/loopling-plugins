---
name: kling-prompt
description: "Write, fit or repair a video prompt for Kling 4.5 or 4.0. Use when someone names Kling. Also when no model is named and no other video-prompt skill is installed, for an idea, a script or a photo to turn into an AI video, or a clip that did not do what its prompt said. Covers text, image and reference to video."
license: MIT
---

# Kling prompt

Turn what the person wants into one prompt that Kling can follow in the seconds it has, or repair one it did not follow.

## 1. Start

Write first, ask later. Take what they gave you and make up the rest. Ask one question only when there is no idea at all.

- **When nobody says:** Kling 4.5 (4.0 when there are references), 10 seconds, 1080p, 16:9 (9:16 for a phone feed).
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

Written by these steps, for Kling 4.5, 8 seconds, 16:9:

```text
Family comedy, one continuous take. A grandmother in a pink robe opens the fridge in a dark kitchen. In its light a tiny green dragon sits in the lasagna, chewing, cheeks full. It freezes; they stare at each other. She says, flat and slow, "Use a fork," and holds one out. The camera pushes in from wide until they are face to face. Sound: fridge hum, wet chewing, then silence. No subtitles. No music.
```

It came on the first try, in this order and in one take. By the end the dragon had grown a little.

## 3. Several shots

One line for each shot, in their order: what is seen, one or two actions, that shot's camera. Before them the place and the light, after them what stays the same throughout and the sound. For Kling, say where to cut ([Kling 4.5](https://kling.ai/feature/kling-4-5-preview)). Where the timing of an action matters, give it its second ([4.0 manual, 8.8](https://kling.ai/document-api/api/usage-guide/kling-4-0#8.8-advanced-writing)).

Written that way, for Kling 4.5, 10 seconds, 9:16:

```text
Ramen shop ad in three shots: one bowl comes together and is served under the shop's sign. A small ramen counter at night. Warm lamps hang low over dark wood and light up the steam and a deep black bowl; the room behind is dim.
[0-3s] Shot 1: close, just above the rim of the empty black bowl. A cook's hands, in rolled-up indigo sleeves, pour golden broth from a ladle, then lower thin noodles into it with long chopsticks. The camera is fixed.
[3-6s] Shot 2: straight down on the same bowl. Two slices of browned pork already lie on the noodles. The same hands set half a soft egg with an orange yolk beside them, and chopped green onion falls over it. The camera sinks slowly toward the bowl.
[6-10s] Shot 3: from the guest's side of the counter. The same hands slide the finished bowl toward us and let go. The camera starts close on the steaming bowl, pulls back until the lit sign on the wall above it is in the frame too, and rests there. The sign reads "KUMO" in plain white capitals.
It is the same black bowl and the same cook throughout. Sound: broth running into the bowl, the slap of noodles, the patter of onion, then the bowl sliding over wood. Music: upright bass and brushed drums, slow and soft.
```

It came on the first try: cuts at 3 and 6 seconds, one bowl throughout, and the sign spelled right.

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

- As the **first frame**, the clip opens on that very picture. Do not describe it again: say what happens next. A last frame is where the clip ends. With one, say what leads up to it ([4.0 manual, 8.5](https://kling.ai/document-api/api/usage-guide/kling-4-0#8.5-first-and-last-frames-and-keyframes)).
- As a **reference**, the thing in it turns up in a new scene. Only Kling 4.0 takes these. Call it by its kind and its place in the list, and say what it is for: "the woman in image 1 holds the bottle in image 2". A clip is `video 1`.
- Frames or references in one clip, not both.
- A product photo on a plain background goes to Kling 4.0, as a **reference**. As a first frame the clip would open on that background. Tell them so.
- One photo shows one side. Stay on that side, or the model makes up the others; more photos help.
- A name on a sign or a product: a short word in quotes, as it should read. A logo or a price that must be exact goes on top of the finished clip.

## 6. Check it, then hand it over

- One camera path a shot, one speaker at a time, no more actions than step 4 allows.
- There is no field for a negative prompt. Say what should be there; "no" works for music, sounds, subtitles, faces and cuts.
- It may add subtitles and music by itself. End with "No subtitles. No music." and keep that list short ([4.0 manual, 8.7](https://kling.ai/document-api/api/usage-guide/kling-4-0#8.7-negative-control)).
- What it takes at loopling; another service may take less:

|  | 4.5 | 4.0 |
| --- | --- | --- |
| Seconds | 3 to 45 | 4 to 30 |
| Sizes | 480p, 1080p | 720p, 1080p |
| First and last frame | yes | yes |
| References | none | 10 pictures, 5 clips |
| Sound | always on | on or off |

Hand over the prompt in one code block. Under it, in the person's language, four short points at most: what it shows; what you made up or left out, and what of theirs would make it truer, such as a photo of their own sign; model, seconds, shape and size; how to make it. If the prompt hangs on something Kling is weak at, say so. In our own tries, one each ([clips](https://loopling.ai/arena)): on 4.5 a motorbike drove off without its sidecar, and one tap came out as two; on 4.0 a thing came back at another size.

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

The prompt works wherever Kling runs, so use what the person has. At loopling, in a browser, with the price beside the button: https://loopling.ai/developers/playground/kling-4.5. From an assistant, its MCP server `https://loopling.ai/mcp` or the skill `npx skills add https://loopling.ai` gives the exact price first and tells the assistant to ask for a yes (Kling 4.5). Kling 4.0 is at https://loopling.ai/developers/playground/kling-4.0. Prices per second, to read without a key: https://loopling.ai/v1/models.

loopling makes this skill. It is an independent service, not Kuaishou. Read for it: Kling's [manual for 4.0](https://kling.ai/document-api/api/usage-guide/kling-4-0) and its [page on 4.5](https://kling.ai/feature/kling-4-5-preview). More prompts beside their clips: https://loopling.ai/developers/guides/kling-prompt-guide
