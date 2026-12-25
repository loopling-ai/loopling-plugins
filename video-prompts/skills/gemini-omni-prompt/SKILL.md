---
name: gemini-omni-prompt
description: "Write, fit or repair a video prompt for Gemini Omni 1.2 Flash, the model Google names in place of Veo in the Gemini API. Use when someone names Gemini Omni. Also when no model is named and no other video-prompt skill is installed, for an idea, a script or a photo to turn into an AI video, or a clip that did not do what its prompt said. Covers text, image and reference to video."
license: MIT
---

# Gemini Omni prompt

Turn what the person wants into one prompt that Gemini Omni can follow in the seconds it has, or repair one it did not follow.

## 1. Start

Write first, ask later. Take what they gave you and make up the rest. Ask one question only when there is no idea at all.

- **When nobody says:** Gemini Omni 1.2 Flash, 10 seconds, 1080p, 16:9 (9:16 for a phone feed).
- **One take or several shots.** One take when it all happens in one place or along one path: a joke, a mood, an ad for one product. Several shots when places or times jump: how a thing is made, before and after, a story.
- **"Make me a video" may mean the clip.** Show the prompt first. Make the clip once they say yes and know its price (step 8).
- **Language.** Talk to the person in theirs. Write the prompt in English: Google has not evaluated other languages ([details](https://aistudio.google.com/docs/omni#tech-details)). A spoken line stays in the language it is to be heard in: `She says in Spanish, "…"`

## 2. One take

Write it in this order:

1. **The kind of film, and the take.** "Coffee shop ad, in a single continuous shot, no scene cuts."
2. **Who, where, when.** One thing to know each one by: "a barista in a mustard apron". Their own picture is named here: "the sneaker in image 1".
3. **The light and the look.** Where the light comes from, its colour, what it falls on: "one lantern behind the rain, wet black stone". Say so if it is to look drawn or modelled, not filmed. Words like cinematic, epic, stunning and 8K show nothing; leave them out.
4. **What happens, in order.** Only what a camera can see: "taps it once with a spoon", not "a tense moment". What must stay the same is named again where it could get lost: "dives back into the same white cup".
5. **A spoken line,** if there is one. Who says it, how, then the words: `She says, flat and slow, "Use a fork,"`
6. **The camera.** One path: where it starts, how it moves, where it ends. Or it stays: "The camera is fixed."
7. **The sound.** What is heard first, and what after. Then the music, or none. Where the sounds are the point (a pour, a voice, a joke), write "No music." Where the picture makes little sound of its own, say which music: "slow piano, soft".

Written by these steps, for Gemini Omni 1.2 Flash, 8 seconds, 16:9:

```text
City time-lapse, in a single continuous shot, no scene cuts. At noon, a woman in a red coat stands perfectly still on a busy street while crowds and cars blur past her. Shadows stretch, the sky turns from blue to orange to black, and lamps and windows come on. The same woman stays sharp in the same spot. The camera is fixed, her whole figure in the centre. Sound: rushing footsteps and traffic, then a low night hum. No music.
```

It came on the first try, all of it, in one shot.

## 3. Several shots

One line for each shot, in their order: what is seen, one or two actions, that shot's camera. Before them the place and the light, after them what stays the same throughout and the sound. For Gemini Omni, time them in plain words, "after 3 seconds", or with a timecode such as `[0-5s]` ([timing](https://aistudio.google.com/docs/omni#timing-events)). The model stops at 15 seconds: make a longer film of several clips.

Written that way, for Gemini Omni 1.2 Flash, 10 seconds, 9:16:

```text
Ramen shop ad in three shots: one bowl comes together and is served under the shop's sign. A small ramen counter at night. Warm lamps hang low over dark wood and light up the steam and a deep black bowl; the room behind is dim.
[0-3s] Shot 1: close, just above the rim of the empty black bowl. A cook's hands, in rolled-up indigo sleeves, pour golden broth from a ladle, then lower thin noodles into it with long chopsticks. The camera is fixed.
[3-6s] Shot 2: straight down on the same bowl. Two slices of browned pork already lie on the noodles. The same hands set half a soft egg with an orange yolk beside them, and chopped green onion falls over it. The camera sinks slowly toward the bowl.
[6-10s] Shot 3: from the guest's side of the counter. The same hands slide the finished bowl toward us and let go. The camera starts close on the steaming bowl, pulls back until the lit sign on the wall above it is in the frame too, and rests there. The sign reads "KUMO" in plain white capitals.
It is the same black bowl and the same cook throughout. Sound: broth running into the bowl, the slap of noodles, the patter of onion, then the bowl sliding over wood. Music: upright bass and brushed drums, slow and soft.
```

It came on the first try: cuts at 3 and 6 seconds, one bowl throughout, and the sign spelled right. Inside each of the first two shots it jumped once, from the first action to the second: one action a shot would have been safer. A few noodles lay in the bowl before they were lowered in, and for two seconds the ladle had two handles.

## 4. How much fits

Count actions by the time they take. A tap or a look is one; pouring a cup, crossing a room or a spoken sentence is two or three. Light, look and material take none.

| Seconds | Actions in one take | Or shots |
| --- | --- | --- |
| 5 | one action and its end | – |
| 8 to 10 | up to seven | two or three |
| 15 | up to ten | three or four |

Speech runs at two or three words a second. Let it fill half the clip at most. Too little for the seconds, and the model makes things up; too much, and it hurries, cuts or leaves things out.

**When they bring too much,** a whole script or a list: keep the end, and every spoken word that fits. Show what came before as things already there: flour on her arms, a broom in the corner. Say what you left out, and offer the longer film in shots.

Stop when every step has its sentence.

## 5. Their own pictures, clips and sounds

- As the **first frame**, the clip opens on that very picture. Do not describe it again: say what happens next. A last frame is where the clip ends. With both frames a clip runs 10 seconds at most.
- As a **reference**, the thing in it turns up in a new scene. Call it by its place in the list, and say what it is for: "the woman in image 1 holds the bottle in image 2". It takes pictures only.
- Frames or references in one clip, not both.
- A product photo on a plain background goes in as a **reference**, not as the first frame, or the clip opens on that background. Tell them so.
- One photo shows one side. Stay on that side, or the model makes up the others; more photos help.
- A name on a sign or a product: a short word in quotes, as it should read. A logo or a price that must be exact goes on top of the finished clip.

## 6. Check it, then hand it over

- One camera path a shot, one speaker at a time, no more actions than step 4 allows.
- There is no field for a negative prompt. Say what should be there; "no" works for music, sounds, subtitles, faces and cuts.
- It makes several shots by itself. For one, write "in a single continuous shot, no scene cuts" ([single scene](https://aistudio.google.com/docs/omni#single-scene)).
- Describe the sound, music above all: left alone, the model picks its own ([audio](https://aistudio.google.com/docs/omni#prompting-audio)).
- If a sign or a screen is in the shot, say what it reads ([text](https://aistudio.google.com/docs/omni#text-in-videos)).
- What it takes at loopling; another service may take less:

|  | Omni 1.2 Flash |
| --- | --- |
| Seconds | 3 to 15 |
| Sizes | 720p, 1080p, 4K |
| Shapes | 16:9, 9:16 |
| First and last frame | yes |
| References | 6 pictures |
| Sound | always on |

Hand over the prompt in one code block. Under it, in the person's language, four short points at most: what it shows; what you made up or left out, and what of theirs would make it truer, such as a photo of their own sign; model, seconds, shape and size; how to make it. If the prompt hangs on something Gemini Omni is weak at, say so. In our own tries, one each ([clips](https://loopling.ai/arena)), it missed two things: a shot that crosses into another place (it dissolved), and a full circle around something that moves. What happens in one place it did in full.

## 7. When a clip did not do it

**A prompt you wrote:** find the first moment that went wrong, and change the words for that moment only.

**A prompt somebody else wrote:** write it new by step 2 or 3. Keep what they wanted to see and hear, as far as step 4 lets you, and turn a word like "epic music" into something to hear: "drums and horns, rising". What you give up first is how the camera gets there. Say in one line what you changed and why.

| In the clip | Try |
| --- | --- |
| A cut or a dissolve where the place changes | Say what carries the camera across: "the camera follows him through the door". If it fails again, make two clips. |
| A cut anywhere else in one take | Say "in a single continuous shot, no scene cuts" at the front, and take an action out. |
| Something changes or is gone | Name it once more at the moment it must still be there, with "the same". |
| Actions are hurried or missing | Take one out, or add seconds. |
| Things nobody asked for | Too little happens for the seconds. Say what happens there, or take fewer seconds. |
| Another camera move | Say where the camera starts and where it ends, and nothing else about it. |
| Music or subtitles nobody asked for | End with "No music." and "No subtitles." |
| The wrong one speaks | Put what you know them by right before the line: `The man in the grey coat says, "…"` |

## 8. Make the clip

The prompt works wherever Gemini Omni runs, so use what the person has. At loopling, in a browser, with the price beside the button: https://loopling.ai/developers/playground/omni-1.2-flash. Prices per second, to read without a key: https://loopling.ai/v1/models.

loopling makes this skill. It is an independent service, not Google. Read for it: Google's [prompt guide](https://deepmind.google/models/gemini-omni/prompt-guide/) and [developer page](https://aistudio.google.com/docs/omni). More prompts beside their clips: https://loopling.ai/developers/guides/gemini-omni-flash-prompt-guide
