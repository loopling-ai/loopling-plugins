// build.mjs [--check]: writes the five skills in skills/ from the text they share and the facts of each model.
// The facts are those of https://loopling.ai/developers/guides/<model>-prompt-guide; what a model missed was seen at
// https://loopling.ai/arena and in the clips made with these files (README.md).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const GUIDES = 'https://loopling.ai/developers/guides'
const SEEDANCE_TUTORIAL = 'https://docs.byteplus.com/en/docs/ModelArk/seedance-2-6'
const SEEDANCE_GUIDE = 'https://docs.byteplus.com/en/docs/ModelArk/seedance-2-5-prompt-guide'
const KLING = 'https://kling.ai/document-api/api/usage-guide/kling-4-0'
const OMNI = 'https://aistudio.google.com/docs/omni'
const MAGI = 'https://sand.ai/resource/magi-2-prompt-guide/'
const WAN = 'https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-prompt-guide'

const BY_MCP = 'From an assistant, its MCP server `https://loopling.ai/mcp` or the skill `npx skills add https://loopling.ai` gives the exact price first and tells the assistant to ask for a yes'

const FRAMES = 'As the **first frame**, the clip opens on that very picture. Do not describe it again: say what happens next. A last frame is where the clip ends.'
const BOTH = 'Frames or references in one clip, not both.'
const PRODUCT = 'A product photo on a plain background goes in as a **reference**, not as the first frame, or the clip opens on that background. Tell them so.'

const MODELS = [
  {
    skill: 'seedance-prompt',
    name: 'Seedance',
    versions: 'Seedance 2.6, 2.6 Flash, 2.5 or 2.5 Flash',
    maker: 'ByteDance',
    pick: 'Seedance 2.6',
    longest: 30,
    play: 'seedance-2.6',
    size: '1080p',
    read: `ByteDance's [tutorial](${SEEDANCE_TUTORIAL}) and [prompt guide](${SEEDANCE_GUIDE})`,
    guide: `${GUIDES}/seedance-prompt-guide`,
    tried: {
      by: 'Seedance 2.6 Flash, 10 seconds, 9:16',
      words: 'Coffee shop ad, one continuous take. A white cup of latte on a wooden cafe counter, morning sun. Its foam heart beats twice, peels up and hops onto the rim. A barista in a mustard apron laughs; the heart dives back into the same white cup and lies flat, and she slides it toward the camera. The camera starts close on the foam and pulls back to her smile. Sound: two soft heartbeats, a tiny splash, her laugh. No music.',
      came: 'It came on the first try, in this order and in one take. The heart beat three times, not twice, and floated over the cup where it was to hop onto the rim.',
    },
    long: `open with one sentence that sums up the clip, go shot by shot, by number or by time, and close with what stays the same throughout ([guide](${SEEDANCE_GUIDE})).`,
    files: [
      FRAMES,
      'As a **reference**, the thing in it turns up in a new scene. Call it by its kind and its place in the list, and say what it is for: "the woman in image 1 holds the bottle in image 2". Clips and sounds are `video 1`, `audio 1`.',
      BOTH,
      PRODUCT,
    ],
    says: [
      `Name a common camera move as it is: push in, pan, orbit. Explain a rare term beside it ([guide](${SEEDANCE_GUIDE})).`,
    ],
    limits: [
      ['', '2.6', '2.6 Flash', '2.5', '2.5 Flash'],
      ['Seconds', '4 to 30', '4 to 30', '4 to 30', '4 to 30'],
      ['Sizes', '720p, 1080p, 4K', '480p, 720p, 1080p', '480p, 720p, 1080p, 4K', '480p, 720p'],
      ['First and last frame', 'yes', 'yes', 'yes', 'yes'],
      ['References', '30 pictures, 10 clips, 10 sounds', '10, 5, 5', '30, 10, 10', '10, 5, 5'],
      ['Sound', 'on or off', 'on or off', 'on or off', 'on or off'],
    ],
    weak: 'In our own tries, one each ([clips](https://loopling.ai/arena)), it missed two things: a full circle around something that moves (2.6 cut once, 2.5 did not close it), and one take that crosses into another place (2.5 dissolved between the two).',
    make: 'A draft costs least on 2.6 Flash at 480p.',
  },
  {
    skill: 'kling-prompt',
    name: 'Kling',
    versions: 'Kling 4.5 or 4.0',
    maker: 'Kuaishou',
    pick: 'Kling 4.5 (4.0 when there are references)',
    kumo: 'It came on the first try: cuts at 3 and 6 seconds, one bowl throughout, and the sign spelled right.',
    longest: 45,
    play: 'kling-4.5',
    size: '1080p',
    read: `Kling's [manual for 4.0](${KLING}) and its [page on 4.5](https://kling.ai/feature/kling-4-5-preview)`,
    guide: `${GUIDES}/kling-prompt-guide`,
    tried: {
      by: 'Kling 4.5, 8 seconds, 16:9',
      words: 'Family comedy, one continuous take. A grandmother in a pink robe opens the fridge in a dark kitchen. In its light a tiny green dragon sits in the lasagna, chewing, cheeks full. It freezes; they stare at each other. She says, flat and slow, "Use a fork," and holds one out. The camera pushes in from wide until they are face to face. Sound: fridge hum, wet chewing, then silence. No subtitles. No music.',
      came: 'It came on the first try, in this order and in one take. By the end the dragon had grown a little.',
    },
    long: `say where to cut ([Kling 4.5](https://kling.ai/feature/kling-4-5-preview)). Where the timing of an action matters, give it its second ([4.0 manual, 8.8](${KLING}#8.8-advanced-writing)).`,
    files: [
      `${FRAMES} With one, say what leads up to it ([4.0 manual, 8.5](${KLING}#8.5-first-and-last-frames-and-keyframes)).`,
      'As a **reference**, the thing in it turns up in a new scene. Only Kling 4.0 takes these. Call it by its kind and its place in the list, and say what it is for: "the woman in image 1 holds the bottle in image 2". A clip is `video 1`.',
      BOTH,
      'A product photo on a plain background goes to Kling 4.0, as a **reference**. As a first frame the clip would open on that background. Tell them so.',
    ],
    says: [
      `It may add subtitles and music by itself. End with "No subtitles. No music." and keep that list short ([4.0 manual, 8.7](${KLING}#8.7-negative-control)).`,
    ],
    limits: [
      ['', '4.5', '4.0'],
      ['Seconds', '3 to 45', '4 to 30'],
      ['Sizes', '480p, 1080p', '720p, 1080p'],
      ['First and last frame', 'yes', 'yes'],
      ['References', 'none', '10 pictures, 5 clips'],
      ['Sound', 'always on', 'on or off'],
    ],
    weak: 'In our own tries, one each ([clips](https://loopling.ai/arena)): on 4.5 a motorbike drove off without its sidecar, and one tap came out as two; on 4.0 a thing came back at another size.',
    make: 'Kling 4.0 is at https://loopling.ai/developers/playground/kling-4.0.', only: 'Kling 4.5',
  },
  {
    skill: 'gemini-omni-prompt',
    name: 'Gemini Omni',
    versions: 'Gemini Omni 1.2 Flash, the model Google names in place of Veo in the Gemini API',
    maker: 'Google',
    pick: 'Gemini Omni 1.2 Flash',
    kumo: 'It came on the first try: cuts at 3 and 6 seconds, one bowl throughout, and the sign spelled right. Inside each of the first two shots it jumped once, from the first action to the second: one action a shot would have been safer. A few noodles lay in the bowl before they were lowered in, and for two seconds the ladle had two handles.',
    longest: 15,
    take: 'in a single continuous shot, no scene cuts',
    english: `Write the prompt in English: Google has not evaluated other languages ([details](${OMNI}#tech-details)).`,
    play: 'omni-1.2-flash',
    size: '1080p',
    read: `Google's [prompt guide](https://deepmind.google/models/gemini-omni/prompt-guide/) and [developer page](${OMNI})`,
    guide: `${GUIDES}/gemini-omni-flash-prompt-guide`,
    tried: {
      by: 'Gemini Omni 1.2 Flash, 8 seconds, 16:9',
      words: 'City time-lapse, in a single continuous shot, no scene cuts. At noon, a woman in a red coat stands perfectly still on a busy street while crowds and cars blur past her. Shadows stretch, the sky turns from blue to orange to black, and lamps and windows come on. The same woman stays sharp in the same spot. The camera is fixed, her whole figure in the centre. Sound: rushing footsteps and traffic, then a low night hum. No music.',
      came: 'It came on the first try, all of it, in one shot.',
    },
    long: `time them in plain words, "after 3 seconds", or with a timecode such as \`[0-5s]\` ([timing](${OMNI}#timing-events)). The model stops at 15 seconds: make a longer film of several clips.`,
    files: [
      `${FRAMES} With both frames a clip runs 10 seconds at most.`,
      'As a **reference**, the thing in it turns up in a new scene. Call it by its place in the list, and say what it is for: "the woman in image 1 holds the bottle in image 2". It takes pictures only.',
      BOTH,
      PRODUCT,
    ],
    says: [
      `It makes several shots by itself. For one, write "in a single continuous shot, no scene cuts" ([single scene](${OMNI}#single-scene)).`,
      `Describe the sound, music above all: left alone, the model picks its own ([audio](${OMNI}#prompting-audio)).`,
      `If a sign or a screen is in the shot, say what it reads ([text](${OMNI}#text-in-videos)).`,
    ],
    limits: [
      ['', 'Omni 1.2 Flash'],
      ['Seconds', '3 to 15'],
      ['Sizes', '720p, 1080p, 4K'],
      ['Shapes', '16:9, 9:16'],
      ['First and last frame', 'yes'],
      ['References', '6 pictures'],
      ['Sound', 'always on'],
    ],
    weak: 'In our own tries, one each ([clips](https://loopling.ai/arena)), it missed two things: a shot that crosses into another place (it dissolved), and a full circle around something that moves. What happens in one place it did in full.',
    make: '', only: 'none',
  },
  {
    skill: 'magi-2-prompt',
    name: 'MAGI-2',
    versions: 'MAGI-2',
    maker: 'Sand.ai',
    pick: 'MAGI-2',
    kumo: 'It came on the first try: cuts at about 3 and 6 seconds, one bowl throughout, and the sign spelled right. Inside each of the first two shots it jumped once, from the broth to the noodles and from the egg to the onion: one action a shot would have been safer.',
    longest: 30,
    play: 'magi-2',
    size: '1080p',
    read: `Sand.ai's [prompt guide](${MAGI})`,
    guide: `${GUIDES}/magi-2-prompt-guide`,
    tried: {
      by: 'MAGI-2, 8 seconds, 16:9',
      words: 'Samurai film, one continuous take. Rainy night, stone courtyard, one lantern behind the rain. Two samurai face each other, one in a straw hat, one in white, hands on their swords. A red maple leaf falls between them. The one in the straw hat draws, cuts once and is still; then the leaf parts into two halves. The camera follows the leaf slowly from their faces down to the wet stones. Sound: steady rain, one ring of steel. No music.',
      came: 'It came on the first try, in this order and in one take. On the stones the two halves lay as two small leaves.',
    },
    long: `lay them out in time, each with its start and its end, and make them add up to the clip's length, or the plan is squeezed to fit ([checklist](${MAGI}#essential-tips)).`,
    files: [
      'It takes no first or last frame. Send the picture as a **reference** and say where it belongs: "the clip opens on image 1".',
      `Call a file by its kind and its place in the list: \`image 1\`, \`video 1\`, \`audio 1\`. For each, say what it gives and what may change ([basic prompts](${MAGI}#basic-prompts)).`,
    ],
    says: [
      `Say who or what carries the camera, where it stands and how fast it goes ([advanced](${MAGI}#advanced-prompts)).`,
      `Write a steady sound once, and a single sound at its moment ([advanced](${MAGI}#advanced-prompts)).`,
      `Put the words on a poster or a product in quotes, as they should read ([checklist](${MAGI}#essential-tips)).`,
    ],
    limits: [
      ['', 'MAGI-2'],
      ['Seconds', '4 to 30'],
      ['Sizes', '1080p'],
      ['First and last frame', 'no'],
      ['References', '10 pictures, 5 clips, 5 sounds'],
      ['Sound', 'always on'],
    ],
    weak: 'It did all three prompts of our [Arena](https://loopling.ai/arena); in the clip of step 2 the two halves of the leaf came to rest as two small leaves.',
    make: '',
  },
  {
    skill: 'happywan-prompt',
    name: 'HappyWan',
    versions: 'HappyWan',
    maker: 'Alibaba',
    pick: 'HappyWan',
    kumo: 'It came on the first try: cuts at 3 and 6 seconds, one bowl throughout, and the sign spelled right. The bowl in the last shot had a red paste on it that nobody had asked for: name what lies in it there too.',
    longest: 45,
    play: 'happywan',
    size: '1080p',
    read: `Alibaba's [prompt guide](${WAN})`,
    guide: `${GUIDES}/happywan-prompt-guide`,
    tried: {
      by: 'HappyWan, 8 seconds, 16:9, with one photo',
      words: 'Sneaker ad, one continuous take. A back street at night, just after rain. A runner, seen only from the knee down, wears the white sneaker with the red stripe from image 1 on both feet. One cold street lamp behind the runner lights up the spray and the wet black asphalt; a red neon sign shines in the puddles. The near foot slaps down in the first puddle and throws up a sheet of water. Three strides on, it bursts through the red reflection in the second. At the edge of the third it plants and stops, and water runs off the red stripe. The camera starts low beside the near foot, side on, travels along with it at the same speed, and ends close on the same white sneaker standing still, side on as in image 1. The frame stays below the knee the whole time, no faces. Sound: quick steps on wet ground, a slap and a hiss of spray as the foot hits each puddle, then, once it stops, only drops falling from the sole. No music.',
      came: 'It came on the first try, in this order and in one take.',
    },
    long: `write an overview, what each file is for, the setup, then shot by shot ([advanced formula](${WAN}#advanced-formula)). Put in each stretch of time only what its seconds can hold ([timestamps](${WAN}#storyboards-and-timestamps)).`,
    files: [
      FRAMES,
      'As a **reference**, the thing in it turns up in a new scene. Call it by its kind and its place in the list, and say what it is for: "the woman in image 1 holds the bottle in image 2". Clips and sounds are `video 1`, `audio 1`.',
      BOTH,
      PRODUCT,
    ],
    says: [
    ],
    limits: [
      ['', 'HappyWan'],
      ['Seconds', '2 to 45'],
      ['Sizes', '480p, 720p, 1080p'],
      ['First and last frame', 'yes'],
      ['References', '50 pictures, 10 clips, 10 sounds'],
      ['Sound', 'on or off'],
    ],
    weak: 'In our own tries, one each ([clips](https://loopling.ai/arena)), one thing was off: a figure made of sugar should have shattered, and folded more than it broke.',
    make: 'A draft costs least at 480p.',
  },
]

const table = ([head, ...rows]) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

const SECONDS = [
  [5, 'one action and its end', '–'],
  [10, 'up to seven', 'two or three'],
  [15, 'up to ten', 'three or four'],
  [30, '–', 'six to eight'],
]
const LABEL = { 5: '5', 10: '8 to 10', 15: '15', 30: '30' }

const PEDAL = {
  by: 'Seedance 2.6 Flash, 15 seconds, 9:16',
  words: `Bike repair shop ad in four shots: a red bicycle limps in on a flat tyre and rides out like new. A small corner workshop at dusk, just after rain. Inside, warm yellow light from bare bulbs falls on steel tools and red paint; outside, the street is wet and blue.
Shot 1: low, beside the front wheel. A young woman in a yellow raincoat pushes a red bicycle with a wicker basket in through the shop door, its flat front tyre slapping the wooden floor. The camera moves along with the wheel.
Shot 2: the red bicycle hangs on a repair stand. A mechanic with a grey beard and a green apron gives the front wheel one hard spin and nods. The camera is fixed.
Shot 3: on the wet street, the woman rides toward us, stands up on the pedals and rings the bell. The camera pulls back in front of her.
Shot 4: the shop front, straight on. The large sign over the door lights up. It reads "PEDAL" in plain white capitals. The camera pushes in slowly and rests on the sign until the end.
It is the same red bicycle and the same woman throughout. Sound: the slap of the flat tyre, then the whir of the wheel, then one clear bell ring, then the soft hum of the sign. No music.`,
  came: 'It came on the first try: four shots with cuts after about 4, 7 and 11 seconds, one bicycle and one woman throughout, and the sign spelled right. It took two details its own way: the tyre looks round, not flat, and the wheel he spins is the rear one.',
}

const KUMO = `Ramen shop ad in three shots: one bowl comes together and is served under the shop's sign. A small ramen counter at night. Warm lamps hang low over dark wood and light up the steam and a deep black bowl; the room behind is dim.
[0-3s] Shot 1: close, just above the rim of the empty black bowl. A cook's hands, in rolled-up indigo sleeves, pour golden broth from a ladle, then lower thin noodles into it with long chopsticks. The camera is fixed.
[3-6s] Shot 2: straight down on the same bowl. Two slices of browned pork already lie on the noodles. The same hands set half a soft egg with an orange yolk beside them, and chopped green onion falls over it. The camera sinks slowly toward the bowl.
[6-10s] Shot 3: from the guest's side of the counter. The same hands slide the finished bowl toward us and let go. The camera starts close on the steaming bowl, pulls back until the lit sign on the wall above it is in the frame too, and rests there. The sign reads "KUMO" in plain white capitals.
It is the same black bowl and the same cook throughout. Sound: broth running into the bowl, the slap of noodles, the patter of onion, then the bowl sliding over wood. Music: upright bass and brushed drums, slow and soft.`

export const page = (m) => {
  const take = m.take ?? 'one continuous take'
  const shots = m.name === 'Seedance' ? PEDAL : { by: `${m.pick.split(' (')[0]}, 10 seconds, 9:16`, words: KUMO, came: m.kumo }
  return `---
name: ${m.skill}
description: "Write, fit or repair a video prompt for ${m.versions}. Use when someone names ${m.name}. Also when no model is named and no other video-prompt skill is installed, for an idea, a script or a photo to turn into an AI video, or a clip that did not do what its prompt said. Covers text, image and reference to video."
license: MIT
---

# ${m.name} prompt

Turn what the person wants into one prompt that ${m.name} can follow in the seconds it has, or repair one it did not follow.

## 1. Start

Write first, ask later. Take what they gave you and make up the rest. Ask one question only when there is no idea at all.

- **When nobody says:** ${m.pick}, 10 seconds, ${m.size}, 16:9 (9:16 for a phone feed).
- **One take or several shots.** One take when it all happens in one place or along one path: a joke, a mood, an ad for one product. Several shots when places or times jump: how a thing is made, before and after, a story.
- **"Make me a video" may mean the clip.** Show the prompt first. Make the clip once they say yes and know its price (step 8).
- **Language.** Talk to the person in theirs. ${m.english ?? 'Write the prompt in English, the language these were tried in.'} A spoken line stays in the language it is to be heard in: \`She says in Spanish, "…"\`

## 2. One take

Write it in this order:

1. **The kind of film, and the take.** "Coffee shop ad, ${take}."
2. **Who, where, when.** One thing to know each one by: "a barista in a mustard apron". Their own picture is named here: "the sneaker in image 1".
3. **The light and the look.** Where the light comes from, its colour, what it falls on: "one lantern behind the rain, wet black stone". Say so if it is to look drawn or modelled, not filmed. Words like cinematic, epic, stunning and 8K show nothing; leave them out.
4. **What happens, in order.** Only what a camera can see: "taps it once with a spoon", not "a tense moment". What must stay the same is named again where it could get lost: "dives back into the same white cup".
5. **A spoken line,** if there is one. Who says it, how, then the words: \`She says, flat and slow, "Use a fork,"\`
6. **The camera.** One path: where it starts, how it moves, where it ends. Or it stays: "The camera is fixed."
7. **The sound.** What is heard first, and what after. Then the music, or none. Where the sounds are the point (a pour, a voice, a joke), write "No music." Where the picture makes little sound of its own, say which music: "slow piano, soft".

Written by these steps, for ${m.tried.by}:

\`\`\`text
${m.tried.words}
\`\`\`

${m.tried.came}

## 3. Several shots

One line for each shot, in their order: what is seen, one or two actions, that shot's camera. Before them the place and the light, after them what stays the same throughout and the sound. For ${m.name}, ${m.long}

Written that way, for ${shots.by}:

\`\`\`text
${shots.words}
\`\`\`

${shots.came}

## 4. How much fits

Count actions by the time they take. A tap or a look is one; pouring a cup, crossing a room or a spoken sentence is two or three. Light, look and material take none.

${table([['Seconds', 'Actions in one take', 'Or shots'], ...SECONDS.filter(([s]) => s <= m.longest).map(([s, a, b]) => [LABEL[s], a, b])])}

Speech runs at two or three words a second. Let it fill half the clip at most. Too little for the seconds, and the model makes things up; too much, and it hurries, cuts or leaves things out.

**When they bring too much,** a whole script or a list: keep the end, and every spoken word that fits. Show what came before as things already there: flour on her arms, a broom in the corner. Say what you left out, and offer the longer film in shots.

Stop when every step has its sentence.

## 5. Their own pictures, clips and sounds

${m.files.map((x) => `- ${x}`).join('\n')}
- One photo shows one side. Stay on that side, or the model makes up the others; more photos help.
- A name on a sign or a product: a short word in quotes, as it should read. A logo or a price that must be exact goes on top of the finished clip.

## 6. Check it, then hand it over

- One camera path a shot, one speaker at a time, no more actions than step 4 allows.
- There is no field for a negative prompt. Say what should be there; "no" works for music, sounds, subtitles, faces and cuts.
${m.says.map((x) => `- ${x}\n`).join('')}- What it takes at loopling; another service may take less:

${table(m.limits)}

Hand over the prompt in one code block. Under it, in the person's language, four short points at most: what it shows; what you made up or left out, and what of theirs would make it truer, such as a photo of their own sign; model, seconds, shape and size; how to make it. If the prompt hangs on something ${m.name} is weak at, say so. ${m.weak}

## 7. When a clip did not do it

**A prompt you wrote:** find the first moment that went wrong, and change the words for that moment only.

**A prompt somebody else wrote:** write it new by step 2 or 3. Keep what they wanted to see and hear, as far as step 4 lets you, and turn a word like "epic music" into something to hear: "drums and horns, rising". What you give up first is how the camera gets there. Say in one line what you changed and why.

| In the clip | Try |
| --- | --- |
| A cut or a dissolve where the place changes | Say what carries the camera across: "the camera follows him through the door". If it fails again, make two clips. |
| A cut anywhere else in one take | Say "${take}" at the front, and take an action out. |
| Something changes or is gone | Name it once more at the moment it must still be there, with "the same". |
| Actions are hurried or missing | Take one out, or add seconds. |
| Things nobody asked for | Too little happens for the seconds. Say what happens there, or take fewer seconds. |
| Another camera move | Say where the camera starts and where it ends, and nothing else about it. |
| Music or subtitles nobody asked for | End with "No music." and "No subtitles." |
| The wrong one speaks | Put what you know them by right before the line: \`The man in the grey coat says, "…"\` |

## 8. Make the clip

The prompt works wherever ${m.name} runs, so use what the person has. At loopling, in a browser, with the price beside the button: https://loopling.ai/developers/playground/${m.play}.${m.only === 'none' ? '' : ` ${BY_MCP}${m.only ? ` (${m.only})` : ''}.`}${m.make ? ` ${m.make}` : ''} Prices per second, to read without a key: https://loopling.ai/v1/models.

loopling makes this skill. It is an independent service, not ${m.maker}. Read for it: ${m.read}. More prompts beside their clips: ${m.guide}
`
}

const check = process.argv.includes('--check')
let stale = 0
for (const m of MODELS) {
  const file = join(HERE, 'skills', m.skill, 'SKILL.md')
  const text = page(m)
  if (check) {
    let now = ''
    try { now = readFileSync(file, 'utf8') } catch {}
    if (now !== text) { stale++; console.log(`${m.skill}: not what build.mjs writes`) }
    continue
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  console.log(m.skill, text.split('\n').length, 'lines,', text.length, 'characters')
}
if (stale) process.exit(1)
