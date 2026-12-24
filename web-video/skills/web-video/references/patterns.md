# Patterns

Change names, sizes and styles to the project's own. Each was run in Chrome 159 and in Safari on iOS 18.2.

## A loop in the background, HTML

It starts when it is on the screen and stops when it is not. A person can pause it. Where less motion is asked for it stands still, and the video is not even loaded: `preload="none"` and no `autoplay`, so the poster is all there is until `play()`. An iPhone in Low Power Mode refuses to start videos: the poster stays there too.

```html
<div class="loop">
  <video muted loop playsinline preload="none" poster="/video/hero.jpg" width="1280" height="720" aria-hidden="true">
    <source src="/video/hero.mp4" type="video/mp4">
  </video>
  <button type="button">Pause video</button>
</div>

<script type="module">
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  for (const loop of document.querySelectorAll('.loop')) {
    const video = loop.querySelector('video')
    const button = loop.querySelector('button')
    let wanted = !calm.matches
    let seen = false
    const follow = () => {
      if (wanted && seen) video.play().catch(() => {}) // empty on purpose: see below
      else video.pause()
      button.textContent = wanted ? 'Pause video' : 'Play video'
    }
    button.addEventListener('click', () => { wanted = !wanted; follow() })
    calm.addEventListener('change', () => { wanted = !calm.matches; follow() })
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; follow() }).observe(video)
    follow()
  }
</script>
```

The button stays in sight: a phone has no hover, and `opacity: 0` until then means that nobody finds it. An icon with an `aria-label` does as well as words.

The `catch` stays empty: `play()` also fails when a `pause()` comes right after it, as in a quick scroll past the video. Code that takes this for a refusal and turns `wanted` off leaves the video standing for good.

## The same, React

```jsx
import { useEffect, useRef, useState } from 'react'

export function Loop({ src, poster, width, height }) {
  const video = useRef(null)
  const [wanted, setWanted] = useState(false) // the server cannot know who asked for less motion
  const [seen, setSeen] = useState(false)

  useEffect(() => {
    setWanted(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting))
    watch.observe(video.current)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (wanted && seen) video.current.play().catch(() => {}) // empty on purpose: see above
    else video.current.pause()
  }, [wanted, seen])

  return (
    <div>
      <video ref={video} muted loop playsInline preload="none" poster={poster} width={width} height={height} aria-hidden="true">
        <source src={src} type="video/mp4" />
      </video>
      <button type="button" onClick={() => setWanted(!wanted)}>{wanted ? 'Pause video' : 'Play video'}</button>
    </div>
  )
}
```

In the Next.js app folder the file starts with `'use client'`.

## A video to watch

```html
<video controls playsinline preload="metadata" poster="/video/demo.jpg" width="1280" height="720">
  <source src="/video/demo.mp4" type="video/mp4">
  <track kind="captions" src="/video/demo.en.vtt" srclang="en" label="English" default>
</video>
```

## It fits its place, and the page does not jump

```css
video { max-width: 100%; height: auto; }              /* keeps the shape its width and height give */
.hero video { width: 100%; height: 100%; object-fit: cover; } /* fills a box that has a height of its own */
```

## A hero whose first picture is the largest thing on the page

The poster is what counts for Largest Contentful Paint: load it first.

```html
<link rel="preload" as="image" href="/video/hero.jpg" fetchpriority="high">
```

## A smaller file for phones

The browser takes the first source that fits when the page loads, and does not change it afterwards. Firefox before 120 does not know `media` here and takes the first one.

```html
<source src="/video/hero-640.mp4" type="video/mp4" media="(max-width: 640px)">
<source src="/video/hero.mp4" type="video/mp4">
```

## The file and the tag are right, and it still does not play

1. **Not on an iPhone, but on a computer:** the server has to answer a request for a part of the file. `curl -s -o /dev/null -D - -H 'Range: bytes=0-1' <address>` must say `206` and `Content-Range`. A plain `200` is the fault: some small development servers do that.
2. **The type:** the same answer must say `Content-Type: video/mp4`. Firefox does not play a file that is called something else.
3. **The address:** `404`, or an HTML page in place of the file, because the site has a base path or the file is not in the folder that gets published.
4. **The page's own rules:** a Content-Security-Policy without the video's host in `media-src`. The browser's console says so.
5. **Git LFS:** the published file is a few hundred bytes of text. `check` says so for the files here.
