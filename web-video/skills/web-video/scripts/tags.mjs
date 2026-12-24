/**
 * The <video> tags of a site, read from its source: HTML, JSX, Vue, Svelte, Astro, Angular and the usual templates.
 * It reads what is written. What only shows when the page runs ({...props}, a value from a function) is kept as unknown,
 * so that nothing is called missing that may be there.
 */
import { basename, extname } from 'node:path'

export const SOURCES = new Set(['.html', '.htm', '.xhtml', '.jsx', '.tsx', '.js', '.ts', '.mjs', '.vue', '.svelte', '.astro', '.mdx', '.md', '.markdown',
  '.njk', '.nunjucks', '.liquid', '.hbs', '.handlebars', '.mustache', '.ejs', '.erb', '.php', '.twig', '.j2', '.jinja', '.jinja2', '.cshtml', '.razor', '.heex', '.templ'])
const SCRIPT = new Set(['.jsx', '.tsx', '.js', '.ts', '.mjs'])
const MEDIA_IN_TEXT = /[\w@$~%()[\]. /-]*?([\w@~%()[\]./-]+\.(?:mp4|m4v|mov|webm|ogv|gif))(?![\w-])/i

/** Tests, stories and finished bundles only repeat what the site's own source says. */
export const isSource = (path) => SOURCES.has(extname(path).toLowerCase()) && !/\.(test|spec|stories|min)\.\w+$/i.test(path) && !/(^|\/)(readme|changelog)[^/]*$/i.test(basename(path))

/**
 * @param {string} text  @param {string} path
 * @returns {{ line: number, jsx: boolean, spread: boolean, attrs: Map<string, Attr>, sources: Map<string, Attr>[], tracks: Map<string, Attr>[] }[]}
 * Attr: { name, value, kind } with kind 'on' (no value), 'text', 'code'.
 */
export function videoTags(text, path) {
  const end = extname(path).toLowerCase()
  const script = SCRIPT.has(end)
  const names = script || /\.(vue|svelte|astro|mdx)$/i.test(path) ? mediaNames(text) : new Map()
  const seen = withoutComments(text, end)
  const tags = []
  for (const found of seen.matchAll(/<video(?=[\s/>])/g)) {
    const tag = readTag(seen, found.index + 6, names)
    if (!tag) continue
    const jsx = end === '.mdx' || (['.jsx', '.tsx', '.js'].includes(end) && !inString(seen, found.index))
    const close = tag.closed ? -1 : seen.indexOf('</video', tag.end)
    const inner = close < 0 || close - tag.end > 20_000 ? '' : seen.slice(tag.end, close)
    const children = (name) => [...inner.matchAll(new RegExp(`<${name}(?=[\\s/>])`, 'g'))].map((m) => readTag(inner, m.index + name.length + 1, names)).filter(Boolean)
    const sources = children('source')
    // «<video>» in a sentence, not on a page.
    if (!tag.attrs.size && !tag.spread && !sources.length) continue
    tags.push({ line: lineOf(text, found.index), jsx, spread: tag.spread || /\{\s*#?each|v-for|\.map\(|\{%/.test(inner), attrs: tag.attrs, sources: sources.map((s) => s.attrs), tracks: children('track').map((t) => t.attrs) })
  }
  return tags
}

/** Pictures that move: <img src="….gif">. */
export function gifTags(text, path) {
  const end = extname(path).toLowerCase()
  const names = SCRIPT.has(end) || /\.(vue|svelte|astro|mdx)$/i.test(path) ? mediaNames(text) : new Map()
  const seen = withoutComments(text, end)
  const tags = []
  for (const found of seen.matchAll(/<(img|Image)(?=[\s/>])/g)) {
    const src = readTag(seen, found.index + found[0].length, names)?.attrs.get('src')
    if (src && /\.gif([?#]|$)/i.test(src.value)) tags.push({ line: lineOf(text, found.index), src })
  }
  return tags
}

const lineOf = (text, at) => text.slice(0, at).split('\n').length

/** HTML written as a string in a script is HTML, not JSX: a quote is open on its line, or a template string is. */
function inString(text, at) {
  const line = text.slice(text.lastIndexOf('\n', at) + 1, at)
  return (line.split("'").length % 2 === 0 && !/\w'\w/.test(line)) || line.split('"').length % 2 === 0 || text.slice(0, at).split('`').length % 2 === 0
}

/** Comments and examples of code become blanks of the same length, so every place in the file keeps its line. */
function withoutComments(text, end) {
  const blank = (m) => m.replace(/[^\n]/g, ' ')
  let out = text.replace(/<!--[\s\S]*?-->/g, blank).replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, blank)
  if (SCRIPT.has(end)) out = out.replace(/^[ \t]*\/\/.*$/gm, blank).replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, blank)
  if (['.md', '.mdx', '.markdown'].includes(end)) out = out.replace(/^[ \t]*(```+|~~~+)[\s\S]*?^[ \t]*\1/gm, blank).replace(/`[^`\n]*`/g, blank)
  return out
}

/** import hero from './hero.mp4', const hero = '/hero.mp4', new URL('./hero.mp4', import.meta.url): a name that stands for a file. */
function mediaNames(text) {
  const names = new Map()
  const file = String.raw`["'\`]([^"'\`\n]+\.(?:mp4|m4v|mov|webm|ogv|gif))(?:\?[^"'\`\n]*)?["'\`]`
  for (const m of text.matchAll(new RegExp(String.raw`import\s+(?:\*\s+as\s+)?([\w$]+)\s+from\s+${file}`, 'g'))) names.set(m[1], m[2])
  for (const m of text.matchAll(new RegExp(String.raw`(?:const|let|var)\s+([\w$]+)[^=\n]*=\s*(?:require\(|new URL\()?\s*${file}`, 'g'))) if (!names.has(m[1])) names.set(m[1], m[2])
  return names
}

const CLOSE = { '{': '}', '(': ')', '[': ']' }

/** Where the bracket that opens at `at` closes, past any strings on the way. */
function closing(text, at) {
  const open = [CLOSE[text[at]]]
  for (let i = at + 1; i < text.length && i - at < 20_000; i += 1) {
    const c = text[i]
    if (c === '"' || c === "'" || c === '`') {
      const end = text.indexOf(c, i + 1)
      if (end > 0 && (c === '`' || !text.slice(i, end).includes('\n'))) i = end
    } else if (CLOSE[c]) open.push(CLOSE[c])
    else if (c === open.at(-1)) {
      open.pop()
      if (!open.length) return i
    }
  }
  return -1
}

function readTag(text, start, names) {
  const attrs = new Map()
  let spread = false
  let i = start
  const put = (written, value, kind) => {
    const bound = /^(:|v-bind:|x-bind:|bind:|prop:|attr:|\[)/.test(written)
    const name = written.replace(/^(v-bind:|x-bind:|bind:|prop:|attr:|:|\[)/, '').replace(/\]$/, '')
    if (/^(@|on:|v-on:|\()/.test(written) || attrs.has(name.toLowerCase())) return
    attrs.set(name.toLowerCase(), code(name, value, bound ? 'code' : kind, names))
  }
  while (i < text.length) {
    const c = text[i]
    if (/\s/.test(c)) i += 1
    else if (c === '>') return { attrs, spread, closed: false, end: i + 1 }
    else if (c === '/' && text[i + 1] === '>') return { attrs, spread, closed: true, end: i + 2 }
    else if (c === '<') {
      // <?php … ?> or <% … %> in the middle of a tag: what it writes is not known here.
      const end = text.slice(i).search(/\?>|%>/)
      if (end < 0) return null
      spread = true
      i += end + 2
    } else if (c === '{') {
      const end = closing(text, i)
      if (end < 0) return null
      const inner = text.slice(i + 1, end).trim()
      if (/^[A-Za-z_$][\w$]*$/.test(inner)) put(inner, inner, 'code')
      else spread = true
      i = end + 1
    } else {
      const name = /^[^\s=>/{<]+/.exec(text.slice(i, i + 200))?.[0]
      if (!name) { i += 1; continue }
      i += name.length
      const equals = /^\s*=\s*/.exec(text.slice(i, i + 40))
      if (!equals) { put(name, '', 'on'); continue }
      i += equals[0].length
      const q = text[i]
      if (q === '"' || q === "'") {
        const end = text.indexOf(q, i + 1)
        if (end < 0) return null
        put(name, text.slice(i + 1, end), 'text')
        i = end + 1
      } else if (q === '{') {
        const end = closing(text, i)
        if (end < 0) return null
        put(name, text.slice(i + 1, end).trim(), 'code')
        i = end + 1
      } else {
        const bare = /^[^\s>]+/.exec(text.slice(i, i + 2000))?.[0] ?? ''
        put(name, bare, 'text')
        i += bare.length || 1
      }
    }
  }
  return null
}

/** A value as far as the source tells it: a file's name is taken out of the code around it where one stands there. */
function code(name, value, kind, names) {
  if (kind === 'on') return { name, value: '', kind }
  const template = /\{\{|\{%|<%|<\?|\$\{|["'] ?\+|\+ ?["']/.test(value)
  if (kind === 'text' && !template) return { name, value, kind }
  const plain = /^(["'`])([^"'`$]*)\1$/.exec(value)
  if (plain) return { name, value: plain[2], kind: 'text' }
  const known = names.get(/^([\w$]+)(\.src|\.default)?$/.exec(value)?.[1] ?? '')
  if (known) return { name, value: known, kind: 'text' }
  const inText = MEDIA_IN_TEXT.exec(value)?.[1]
  return inText && !/\$\{/.test(inText) ? { name, value: inText.replace(/^[)}\]]+/, ''), kind: 'text', guessed: true } : { name, value, kind: 'code' }
}

/** The file a tag names: `src`, or the place where a page keeps it until a script puts it there. */
export const address = (attrs) => ['src', 'data-src', 'data-lazy-src'].map((name) => attrs.get(name)).find((attr) => attr?.value)

/** 'on', 'off' or 'unknown'. In HTML an attribute is on by being there: muted="false" is on. */
export function state(tag, name) {
  const attr = tag.attrs.get(name)
  if (!attr) return tag.spread ? 'unknown' : 'off'
  if (attr.kind !== 'code') return 'on'
  return attr.value === 'true' ? 'on' : ['false', 'undefined', 'null'].includes(attr.value) ? 'off' : 'unknown'
}
