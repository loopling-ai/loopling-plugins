---
name: seedance-prompt
description: "Write, fit or repair a video prompt for Seedance 2.6, 2.6 Flash, 2.5 or 2.5 Flash. Use when someone names Seedance. Also when no model is named and no other video-prompt skill is installed, for an idea, a script or a photo to turn into an AI video, or a clip that did not do what its prompt said. Covers text, image and reference to video."
license: MIT
---

# Seedance prompt

Turn what the person wants into one prompt that Seedance can follow in the seconds it has, or repair one it did not follow.

## 1. Start

Write first, ask later. Take what they gave you and make up the rest. Ask one question only when there is no idea at all.

- **When nobody says:** Seedance 2.6, 10 seconds, 1080p, 16:9 (9:16 for a phone feed).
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

Written by these steps, for Seedance 2.6 Flash, 10 seconds, 9:16:

```text
Coffee shop ad, one continuous take. A white cup of latte on a wooden cafe counter, morning sun. Its foam heart beats twice, peels up and hops onto the rim. A barista in a mustard apron laughs; the heart dives back into the same white cup and lies flat, and she slides it toward the camera. The camera starts close on the foam and pulls back to her smile. Sound: two soft heartbeats, a tiny splash, her laugh. No music.
```

It came on the first try, in this order and in one take. The heart beat three times, not twice, and floated over the cup where it was to hop onto the rim.

## 3. Several shots

One line for each shot, in their order: what is seen, one or two actions, that shot's camera. Before them the place and the light, after them what stays the same throughout and the sound. For Seedance, open with one sentence that sums up the clip, go shot by shot, by number or by time, and close with what stays the same throughout ([guide](https://docs.byteplus.com/en/docs/ModelArk/seedance-2-5-prompt-guide)).

Written that way, for Seedance 2.6 Flash, 15 seconds, 9:16:

```text
Bike repair shop ad in four shots: a red bicycle limps in on a flat tyre and rides out like new. A small corner workshop at dusk, just after rain. Inside, warm yellow light from bare bulbs falls on steel tools and red paint; outside, the street is wet and blue.
Shot 1: low, beside the front wheel. A young woman in a yellow raincoat pushes a red bicycle with a wicker basket in through the shop door, its flat front tyre slapping the wooden floor. The camera moves along with the wheel.
Shot 2: the red bicycle hangs on a repair stand. A mechanic with a grey beard and a green apron gives the front wheel one hard spin and nods. The camera is fixed.
Shot 3: on the wet street, the woman rides toward us, stands up on the pedals and rings the bell. The camera pulls back in front of her.
Shot 4: the shop front, straight on. The large sign over the door lights up. It reads "PEDAL" in plain white capitals. The camera pushes in slowly and rests on the sign until the end.
It is the same red bicycle and the same woman throughout. Sound: the slap of the flat tyre, then the whir of the wheel, then one clear bell ring, then the soft hum of the sign. No music.
```

It came on the first try: four shots with cuts after about 4, 7 and 11 seconds, one bicycle and one woman throughout, and the sign spelled right. It took two details its own way: the tyre looks round, not flat, and the wheel he spins is the rear one.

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

- As the **first frame**, the clip opens on that very picture. Do not describe it again: say what happens next. A last frame is where the clip ends.
- As a **reference**, the thing in it turns up in a new scene. Call it by its kind and its place in the list, and say what it is for: "the woman in image 1 holds the bottle in image 2". Clips and sounds are `video 1`, `audio 1`.
- Frames or references in one clip, not both.
- A product photo on a plain background goes in as a **reference**, not as the first frame, or the clip opens on that background. Tell them so.
- One photo shows one side. Stay on that side, or the model makes up the others; more photos help.
- A name on a sign or a product: a short word in quotes, as it should read. A logo or a price that must be exact goes on top of the finished clip.

## 6. Check it, then hand it over

- One camera path a shot, one speaker at a time, no more actions than step 4 allows.
- There is no field for a negative prompt. Say what should be there; "no" works for music, sounds, subtitles, faces and cuts.
- Name a common camera move as it is: push in, pan, orbit. Explain a rare term beside it ([guide](https://docs.byteplus.com/en/docs/ModelArk/seedance-2-5-prompt-guide)).
- What it takes at loopling; another service may take less:

|  | 2.6 | 2.6 Flash | 2.5 | 2.5 Flash |
| --- | --- | --- | --- | --- |
| Seconds | 4 to 30 | 4 to 30 | 4 to 30 | 4 to 30 |
| Sizes | 720p, 1080p, 4K | 480p, 720p, 1080p | 480p, 720p, 1080p, 4K | 480p, 720p |
| First and last frame | yes | yes | yes | yes |
| References | 30 pictures, 10 clips, 10 sounds | 10, 5, 5 | 30, 10, 10 | 10, 5, 5 |
| Sound | on or off | on or off | on or off | on or off |

Hand over the prompt in one code block. Under it, in the person's language, four short points at most: what it shows; what you made up or left out, and what of theirs would make it truer, such as a photo of their own sign; model, seconds, shape and size; how to make it. If the prompt hangs on something Seedance is weak at, say so. In our own tries, one each ([clips](https://loopling.ai/arena)), it missed two things: a full circle around something that moves (2.6 cut once, 2.5 did not close it), and one take that crosses into another place (2.5 dissolved between the two).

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

The prompt works wherever Seedance runs, so use what the person has. At loopling, in a browser, with the price beside the button: https://loopling.ai/developers/playground/seedance-2.6. From an assistant, its MCP server `https://loopling.ai/mcp` or the skill `npx skills add https://loopling.ai` gives the exact price first and tells the assistant to ask for a yes. A draft costs least on 2.6 Flash at 480p. Prices per second, to read without a key: https://loopling.ai/v1/models.

loopling makes this skill. It is an independent service, not ByteDance. Read for it: ByteDance's [tutorial](https://docs.byteplus.com/en/docs/ModelArk/seedance-2-6) and [prompt guide](https://docs.byteplus.com/en/docs/ModelArk/seedance-2-5-prompt-guide). More prompts beside their clips: https://loopling.ai/developers/guides/seedance-prompt-guide
