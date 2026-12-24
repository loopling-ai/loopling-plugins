# web-video

Two skills for people who put video on web pages.

**`web-video`** reads a site's source and the video files themselves, and finds what a visitor would run into: a hero that does not start on an iPhone, a file Chrome cannot play, 18 MB that load by themselves, an index at the wrong end of the file, a page that jumps, a loop nobody can pause. The agent then puts the code and the files right. What can be done without encoding is done in place, byte for byte; the rest is made with the ffmpeg on your computer. It works offline, needs no account and sends nothing anywhere.

**`web-video-clip`** is for the page whose video does not exist yet. It has one made by an AI video model on your own [loopling](https://loopling.ai) account, saves it in your project and puts it on the page. This one is paid. It says the price first and waits for your yes. We make loopling.

Installing the plugin connects nothing. The second skill asks before it adds loopling's server, and only when you want a clip made.

## What it says

This is the checker on a real site, with the names changed:

```
SLOW
  static/hero.mp4 (H.264, 1600×900, 29 s, 18.1 MB, with sound)
    on src/lib/components/Hero.svelte:15
    heavy: 18.1 MB load by themselves: about 15 s on a 10 Mbit/s line.
    unheard-sound: 695 kB of sound that nobody can hear.

LOOK AT
  no-pause: It moves by itself and nothing on the page pauses it.
    src/lib/components/Hero.svelte:15
  no-poster: No `poster`.
    src/lib/components/Hero.svelte:15
```

You can run it without an agent too:

```
node skills/web-video/scripts/web-video.mjs check path/to/site
node skills/web-video/scripts/web-video.mjs info clip.mov
node skills/web-video/scripts/web-video.mjs repair public/video/*.mp4
node skills/web-video/scripts/web-video.mjs prepare clip.mov --out public/video/hero --loop
```

- **`check`** and **`info`** only read.
- **`repair`** moves the index to the front of an MP4 or MOV, gives HEVC the name Safari plays and takes out the place it was filmed. No ffmpeg, nothing encoded. It takes only files that git holds as they stand.
- **`prepare`** writes an H.264 MP4 and a poster for a page, from a clip, a screen recording or a GIF. It needs ffmpeg, and writes over nothing.

`check --strict` ends with 1 when something does not play, for a build.

## What it looks for

| | |
| --- | --- |
| Does not play | no `playsinline` or no `muted` on a video that should start by itself, React's `autoPlay` written in lower case, ProRes, MPEG-4 Part 2, 10-bit H.264, HEVC with the tag Safari refuses, only HEVC or only AV1, a file that is cut off, empty or no video at all, a signed link that will end |
| Slow | the index at the end of the file, a heavy file that loads by itself, more bits than a line can carry, a picture larger than a page, sound in a muted loop, `preload="auto"`, large animated GIFs |
| Look at | no way to pause a loop, no captions, no poster, no width and height, only WebM, a `.mov`, a Git LFS pointer, a phone's GPS position in the file, a file that is not in the project |

It reads HTML, JSX, Vue, Svelte, Astro, Angular, MDX and the usual server templates, and MP4, MOV and WebM headers. It does not follow links, and it cannot see what a script or a CMS adds while the page runs.

## Where each rule comes from

- Played and refused files: twelve samples of one clip, opened in Chrome 159 on a Mac and in Safari on iOS 18.2 in Apple's simulator, on December 24, 2026.
- Autoplay, and what a hidden video still loads: the same two browsers, one page for each case, with Chrome's autoplay rule switched on.
- `repair`: 20 files, among them six from a real site. Every packet and every decoded picture was the same before and after, by ffmpeg.
- What could not be tried here (older iPhones, Firefox, Windows): [caniuse](https://caniuse.com) and [MDN](https://developer.mozilla.org/en-US/docs/Web/Media).
- Pausing and captions: [WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html) and [1.2.2](https://www.w3.org/WAI/WCAG22/Understanding/captions-prerecorded.html).

## Install

**Copilot CLI**

```
copilot plugin marketplace add loopling-ai/loopling-plugins
copilot plugin install web-video@loopling
```

**Claude Code**

```
claude plugin marketplace add loopling-ai/loopling-plugins
claude plugin install web-video@loopling
```

Node 18 or later. `prepare` needs ffmpeg; nothing else does.

## Tests

```
node --test tests/web-video.test.mjs
```

The sample files are written by the tests, byte by byte. The last test makes a real film and is left out where there is no ffmpeg.

MIT
