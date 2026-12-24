---
name: web-video
description: Find and fix what is wrong with the videos of a website or web app, from its source code. Use when a video does not play or does not start by itself (above all on iPhones), when a page with video is slow or jumps, when adding a hero or background video, a product demo or a screen recording to a page, or when turning a GIF, a phone clip or a .mov into files for the web. Reads HTML, React, Next.js, Vue, Svelte, Astro, Angular and server templates, and the video files themselves.
license: MIT
compatibility: Needs Node 18 or later. Making new files also needs ffmpeg. Works offline and without any account.
---

# Web video

A script reads the project's source and the header of every video file, and lists what does not play, what is slow and what to look at. You judge the list, put the files and the code right, and look again.

`SCRIPT` below is `scripts/web-video.mjs` in this skill's own folder. It has no dependencies and sends nothing anywhere. `check` and `info` only read; `repair` and `prepare` write files. `node SCRIPT help` has every option.

## 1. Look

```
node SCRIPT check <project folder>
```

- **DOES NOT PLAY** and **SLOW** come tag by tag and file by file, with the page and the line.
- **LOOK AT** is one line for each kind of finding, with its places.
- **HOW** says once how each kind is put right.

For one file, such as a clip someone just gave you: `node SCRIPT info <file>`.

## 2. Judge

Read the code around each finding before you touch it. The script sees what is written, not the running page.

- Leave out what the project already takes care of: CSS that gives the video its shape, a script that starts or pauses it, a player component, a file that a CDN or a build step serves.
- A video that CSS hides is loaded all the same: with `autoplay`, `display: none` on a phone saves nothing, in Chrome and on iPhones. Look for `hidden`, `md:block` and media queries around each heavy one. What helps is `preload="none"` and a script that starts it once it is seen.
- `{…props}` and values worked out at run time are unknown to the script. Read those tags yourself.
- A tag used in many places is fixed once, in the component.
- Tell the person what you found in a few lines, worst first: what a visitor sees, then the cause. Then fix it. Ask first only when a fix changes what the page shows or how it sounds, such as taking sound out of a video people may want to hear.

## 3. Put the files right

**First what costs no quality.** For `index-last`, `hevc-tag` and `place`:

```
node SCRIPT repair <file> <file> …
```

It changes the files in their place in a second or two, without ffmpeg. Pictures and sound stay byte for byte, the names stay, and no page has to change. It takes only files that git holds as they stand, so the originals are never lost.

When only the sound has to go, `ffmpeg -i in.mp4 -an -c copy -movflags +faststart out.mp4` does it without encoding too.

**Then what is too heavy, too large, or does not play:**

```
node SCRIPT prepare <file> --out <path without an ending> --loop
```

It writes an H.264 MP4 that starts before it is whole, and a poster beside it, and prints the tag to use. One file at a time. The file it starts from stays as it is; nothing is written over without `--force`.

- `--loop` for a loop that decorates: no sound. Leave it out for a video to watch.
- `--width`: the widest the page shows it, up to 1920. The default is 1280. It never makes a video larger.
- `--fps 30` for a loop filmed or recorded at 60.
- `--quality`: 23 by default; 26 to 30 is smaller, and often good enough behind text or blur. Look at the result.
- `--poster-at 2.5` when the first picture is black.
- `--webm` adds a WebM and keeps it only when it is clearly smaller.
- `--jsx` prints the tag for React.

It takes the place and the phone's name out of the file, turns HDR into normal colour, and takes a GIF as well.

If `ffmpeg` is missing, say so and ask before you install it. Put the new files where the site keeps its media, point the page to them, and ask before you delete the old ones: another page, or another site, may use them.

## 4. Change the code

Two kinds of video cover nearly every page:

| | A loop that decorates | A video to watch |
| --- | --- | --- |
| Tag | `muted loop playsinline`, started by a script or by `autoplay` | `controls playsinline preload="metadata"` |
| Sound | None in the file | In the file, with captions when somebody speaks |
| Must have | A way to pause it; it stands still under `prefers-reduced-motion` | A poster that shows what it is |

Both have a `poster`, a `width` and `height`, and an H.264 MP4 as their last or only source.

[references/patterns.md](references/patterns.md) has these as code that was run in Chrome and in Safari on an iPhone: the loop in plain HTML and in React, captions, a hero that loads its first picture first, a smaller file for phones, and what to try when the file and the tag are right and it still does not play. Take the project's own components, names and styles where it has them.

In JSX the names are `autoPlay` and `playsInline`: React leaves out the lower-case ones.

## 5. Look again

1. Run `check` again: what you fixed is gone, and nothing new is there.
2. If you can open the page, do so at a phone's width too: the video starts, the button pauses it, nothing jumps, the console is quiet.
3. Tell the person what changed: for each file the size before and after, for each page what works now that did not. Say what you did not check, such as a real phone.

## What it does not see

Players from YouTube, Vimeo and the like, HLS and DASH streams, videos named only in a database or a CMS, and what a server sends with a file. A link to another site is listed, never fetched.
