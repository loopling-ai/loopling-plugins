# The job, in code

A worked example in JavaScript and Postgres. It was run against a stand-in of the API: a double press, two workers, a worker that dies at any step, a lost answer, a refusal after a lost answer, 429, 500, 502, 503, 422, 402, clips that fail once and three times, a webhook that comes twice and one that never comes, a disk that fails. Each time one payment or none, and one file. Carry it over to their language, database and storage; keep the order of the steps and the conditions in each `update`.

```sql
create table clips (
  id uuid primary key,
  user_id text not null,
  request jsonb not null,
  usd numeric not null,
  attempt int not null default 1,
  state text not null default 'new',
  generation_id text,
  file text,
  error text,
  next_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on clips (next_at) where state in ('new', 'waiting', 'saving');
```

`state` runs `new` → `waiting` → `saving` → `done`, or ends in `failed`. `next_at` is when somebody has to look again, in every state.

```js
// One row is one clip and one payment, whatever is pressed twice, retried or restarted.
// sql: a tagged template that returns rows. save(path, response): puts the file in your storage and returns where it is.
import crypto from 'node:crypto'

const at = (seconds) => new Date(Date.now() + seconds * 1000)

export function clips({ key, sql, save, webhookUrl, api = 'https://loopling.ai/v1' }) {
  const call = (path, init = {}) =>
    fetch(api + path, { ...init, signal: AbortSignal.timeout(30_000), headers: { Authorization: `Bearer ${key}`, ...init.headers } })

  // What a request costs, before it is sent.
  async function price({ model, resolution, duration }) {
    const res = await fetch(`${api}/models/${encodeURIComponent(model)}`)
    if (!res.ok) throw new Error(`no price for ${model}`)
    const { available, availability, pricing } = await res.json()
    if (!available || !availability.resolutions[resolution]) throw new Error(`${model} at ${resolution} cannot be had right now`)
    return Math.ceil(Number((duration * pricing.usd_payg_per_second[resolution] * 100).toFixed(6))) / 100
  }

  // The press. `id` is made in the browser when the form opens, so a double press is one row.
  async function ask({ id, userId, request, shownUsd }) {
    const usd = await price(request)
    if (!(usd <= shownUsd)) return { usd } // it went up, or none was shown: show this one and ask again
    await sql`insert into clips (id, user_id, request, usd, next_at)
      values (${id}, ${userId}, ${{ ...request, user: String(userId), webhook_url: webhookUrl }}, ${usd}, ${at(0)}) on conflict (id) do nothing`
    await submit(id)
    return { id }
  }

  async function submit(id) {
    // The update is the claim: one worker sends. If it dies, the row is free again in a minute.
    const [row] = await sql`update clips set next_at = ${at(60)} where id = ${id} and state = 'new' and next_at <= ${at(0)} returning *`
    if (!row) return
    const age = (Date.now() - new Date(row.created_at)) / 1000
    const later = (seconds) => sql`update clips set next_at = ${at(seconds || Math.min(600, Math.max(5, age)))} where id = ${id} and state = 'new'`
    let res, body
    try {
      res = await call('/video/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `${row.id}:${row.attempt}` },
        body: JSON.stringify({ ...row.request, metadata: { clip: row.id, attempt: row.attempt } }),
      })
      body = await res.json()
    } catch {
      return later() // No answer is not a no: it may be rendering. The same key finds it.
    }
    if (res.status === 202) {
      const first = Math.max(5, (body.estimated_seconds ?? 60) / 2)
      await sql`update clips set state = 'waiting', generation_id = ${body.id}, next_at = ${at(first)} where id = ${id} and state = 'new' and attempt = ${row.attempt}`
      return finish(body) // a repeat can be over already
    }
    const { code } = body.error
    const wait = Number(res.headers.get('retry-after'))
    const keep = [429, 500].includes(res.status) || (res.status === 402 && wait) || ['idempotency_conflict', 'rate_limiter_unavailable'].includes(code)
    // A refusal speaks for this request alone; an earlier one under the same key may still become a clip. So the key stays, for an hour.
    // If a generation that failed holds it, the repeat answers 202 with that failure, and finish() opens the next attempt.
    const again = (body.error.retryable ?? res.status >= 502) && age < 3600
    if (keep || again) return later(wait)
    return fail(row.id, row.attempt, { ...body.error, retryable: false })
  }

  // A generation that has ended, from the webhook, the sweep or a repeat. Twice is the same as once.
  async function finish(g) {
    const { clip, attempt } = g.request?.metadata ?? {}
    if (g.status === 'failed' || g.status === 'cancelled') return fail(clip, attempt, g.error ?? { code: g.status })
    if (g.status !== 'succeeded') return
    const [row] = await sql`update clips set state = 'saving', generation_id = ${g.id}, next_at = ${at(300)} where id = ${clip}
      and (state in ('new', 'waiting', 'failed') or (state = 'saving' and next_at <= ${at(0)})) returning *`
    if (!row) return
    const res = await fetch(g.video.url)
    if (!res.ok) throw new Error(`the file of ${g.id} answered ${res.status}`)
    const file = await save(`clips/${clip}.mp4`, res)
    await sql`update clips set state = 'done', file = ${file}, usd = ${g.usd_payg_charged}, error = null where id = ${clip}`
  }

  // Nothing was paid. A new attempt is a new key; the old one would only answer with the old failure.
  async function fail(id, attempt, { code, reason, retryable, retry_after_seconds: wait }) {
    const again = retryable === true && attempt < 3
    await sql`update clips set state = ${again ? 'new' : 'failed'}, attempt = ${attempt + (again ? 1 : 0)}, next_at = ${at(wait || 0)}, error = ${reason ?? code}
      where id = ${id} and attempt = ${attempt} and state in ('new', 'waiting')`
  }

  // Every minute, from a cron or a queue: whatever a crash, a lost answer or a lost webhook left behind.
  async function sweep() {
    for (const row of await sql`select * from clips where state in ('new', 'waiting', 'saving') and next_at <= ${at(0)} order by next_at limit 20`) {
      try {
        if (row.state === 'new') { await submit(row.id); continue }
        if (row.state === 'waiting') await sql`update clips set next_at = ${at(20)} where id = ${row.id} and state = 'waiting'`
        const res = await call(`/video/generations/${row.generation_id}`)
        if (res.ok) await finish(await res.json())
      } catch (error) {
        console.error(row.id, error)
      }
    }
  }

  return { price, ask, submit, finish, sweep }
}

// raw: the body exactly as it came in, before any JSON parser. headers: a plain object; from a Headers object, Object.fromEntries(request.headers).
export function signed(raw, headers, secret) {
  const id = headers['webhook-id'], time = headers['webhook-timestamp']
  const key = Buffer.from(secret.slice('whsec_'.length), 'base64')
  if (!key.length) return false // a setting left empty: anybody could sign with that
  const want = crypto.createHmac('sha256', key).update(`${id}.${time}.${raw}`).digest()
  return Math.abs(Date.now() / 1000 - Number(time)) <= 300 && String(headers['webhook-signature']).split(' ').some((one) => {
    const got = Buffer.from(one.split(',')[1] ?? '', 'base64')
    return one.startsWith('v1,') && got.length === want.length && crypto.timingSafeEqual(got, want)
  })
}
```

What holds it together:

- **The row is there before the request,** with the whole body that will be sent, and the key is made from the row. So a worker that starts again sends the same thing under the same key.
- **`metadata` carries the row's id.** A webhook that is faster than the `202`, or the only thing that arrives after a lost answer, still finds its row.
- **Every step takes the row with an `update … where state = …`.** Who gets no row back does nothing. That is what makes a double webhook, two workers and a sweep at the same moment harmless.
- **A new key only once a generation has failed.** Silence is no failure. Nor is a refusal: while the repeat is turned away, the first request may still be reading its pictures, for up to three minutes, and then become a clip.

Around it:

- **The webhook route** reads the raw body, checks `signed(…)`, answers `204`, then calls `finish(data)` in the background (a queue, `waitUntil`, `after`). Should the work die, the sweep does it.
- **The page** asks its own server for the row, every few seconds, and shows `state`, the file or one of three sentences for `error`, only to its owner: the text or the picture cannot be used; it did not work, it cost nothing, try again; it cannot be done right now (the balance, the key or the request: alert whoever runs the app). Where no cron runs every minute, let that same route look after the row when `next_at` has passed.
- **A limit for everybody together** is checked where the row is written, in one transaction under a lock: what was spent and is being held today plus this clip, or no row. Two presses at the same moment otherwise both get through. A spending limit on the API key stands behind it.

To test it, give `clips` another `api` address or replace `fetch`, and go through the list at the top. None of it needs a key.
