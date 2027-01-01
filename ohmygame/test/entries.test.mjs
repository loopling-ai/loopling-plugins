// node --test: no key, no network. The answers have the shape loopling's API gives.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import entries from "../entries.mjs";

const API = "https://loopling.ai/v1";
const JOBS = `${API}/video/generations`;
const CLIP = "https://files.example/clip.mp4?signature=x";
const queued = {
  id: "vgen_1", object: "video.generation", status: "queued", model: "pixverse-v7", created_at: "2026-12-23T08:00:00.000Z", ink_reserved: 14, usd_payg_reserved: 0.14,
  request: {}, seed: 7, estimated_seconds: 40, deadline_at: "2026-12-23T08:30:00.000Z", running_late: false,
};
const running = { ...queued, status: "running", progress: 40 };
const done = {
  ...queued, status: "succeeded", completed_at: "2026-12-23T08:01:30.000Z", deadline_at: undefined, ink_charged: 14, usd_payg_charged: 0.14,
  video: { url: CLIP, expires_at: "2026-12-30T08:01:30.000Z", content_type: "video/mp4", duration_seconds: 5, resolution: "480p", aspect_ratio: "16:9", size_bytes: 3 },
};
const failed = { ...queued, status: "failed", ink_charged: 0, usd_payg_charged: 0, error: { code: "provider_failed", message: "The provider didn't finish the render. Nothing was charged.", retryable: true } };
const json = (body, status = 200) => Response.json(body, { status });
const refusal = (status, type, code, message) => json({ error: { type, code, message, param: null, request_id: "req_1" } }, status);
const gateway = () => new Response("<html>502 Bad Gateway</html>", { status: 502 });
const clip = () => new Response(new Uint8Array([1, 2, 3]));
/** The whole path without a hitch; a test puts its own answer in front. */
const usual = (url, init) => {
  if (url === `${API}/files`) return json({ id: "file_1" }, 201);
  if (url === JOBS && init.method === "POST") return json(queued, 202);
  return url === CLIP ? clip() : json(done);
};

// Waits take no time: the clock moves on by as much instead.
const real = { setTimeout, now: Date.now };
let clock;
beforeEach(() => {
  clock = real.now();
  Date.now = () => clock;
  globalThis.setTimeout = (run, ms) => ((clock += ms), real.setTimeout(run, 0));
});
afterEach(() => {
  globalThis.setTimeout = real.setTimeout;
  Date.now = real.now;
});

const folder = () => mkdtemp(path.join(os.tmpdir(), "loopling-plugin-"));
const kept = async (data) => (await readdir(path.join(data, "pending-tasks")).catch(() => [])).filter((file) => file.endsWith(".json"));

/** Runs the video entry with a host that answers as `answer` says (undefined: as usual), and records what was sent. */
async function make(input, answer = () => undefined, { data, signal = new AbortController().signal, save } = {}) {
  data ??= await folder();
  const sent = [];
  const saved = [];
  const progress = [];
  const host = {
    signal, data, project: "/game",
    progress: (message, fraction) => progress.push([message, fraction]),
    read: async (file) => new TextEncoder().encode(file),
    save: save ?? (async (file, bytes) => saved.push([file, Buffer.from(bytes)])),
    fetch: async (url, init = {}) => {
      if (init.signal) init.signal.throwIfAborted();
      const body = init.body instanceof FormData ? init.body.get("file") : init.body && JSON.parse(init.body);
      const request = { url, method: init.method ?? "GET", headers: new Headers(init.headers), body, init };
      sent.push(request);
      return (await answer(url, init, sent)) ?? usual(url, init);
    },
  };
  const result = await entries[0].run({ prompt: "The ship lands", ...input }, host).catch((cause) => cause);
  const to = (url, method = "GET") => sent.filter((request) => request.url === url && request.method === method);
  return { data, result, saved, progress, sent, to, submits: to(JOBS, "POST"), failed: result instanceof Error ? result.message : undefined };
}

test("text to video: submit once, poll, download without the key, say the charge", async () => {
  let polls = 0;
  const made = await make({}, (url) => (url === `${JOBS}/vgen_1` && polls++ === 0 ? json(running) : undefined));
  assert.equal(made.failed, undefined);
  assert.equal(made.submits.length, 1);
  assert.deepEqual(made.submits[0].body, { model: "pixverse-v7", prompt: "The ship lands", resolution: "480p", duration: 5, metadata: { client: "ohmygame" } });
  assert.match(made.submits[0].headers.get("idempotency-key"), /^[0-9a-f-]{36}$/);
  assert.equal(made.submits[0].headers.get("authorization"), "Bearer {{secret:apiKey}}");
  assert.equal(made.to(CLIP)[0].headers.get("authorization"), null);
  assert.ok(made.progress.some(([message, fraction]) => message === "loopling is making the video" && fraction === 0.4));
  assert.match(made.saved[0][0], /^pixverse-v7-\d+\.mp4$/);
  assert.deepEqual([...made.saved[0][1]], [1, 2, 3]);
  assert.deepEqual(made.result, { text: "Made it with PixVerse V7 ($0.14):", data: { model: "pixverse-v7", task: "vgen_1", usdCharged: 0.14 } });
  assert.deepEqual(await kept(made.data), []);
});

test("pictures go up one at a time, as frames or as references", async () => {
  let up = 0;
  let most = 0;
  const files = async (url, init) => {
    if (url !== `${API}/files`) return undefined;
    most = Math.max(most, ++up);
    await new Promise((resolve) => real.setTimeout(resolve, 5));
    up--;
    return json({ id: `file_${await init.body.get("file").text()}` }, 201);
  };
  const [frames, first, looks, only] = await Promise.all([
    make({ model: "seedance-2.6", images: ["a.png", "b.jpg"], seconds: 8, resolution: "4K" }, files),
    make({ model: "muse-video-2", images: ["a.png"] }, files),
    make({ model: "kling-4.0", images: ["a.png", "b.webp", "c.png"], imagesAs: "reference", aspectRatio: "9:16" }, files),
    make({ model: "magi-2", images: ["a.png"] }, files),
  ]);
  assert.equal(most, 1);
  const body = (made) => (assert.equal(made.failed, undefined), made.submits[0].body);
  assert.deepEqual(body(frames), { model: "seedance-2.6", prompt: "The ship lands", resolution: "4k", duration: 8, aspect_ratio: "adaptive", first_frame_url: "file_a.png", last_frame_url: "file_b.jpg", metadata: { client: "ohmygame" } });
  assert.equal(frames.to(`${API}/files`, "POST")[1].body.type, "image/jpeg");
  // No "adaptive" on this model: with no shape sent, the video takes the one nearest the frame.
  assert.deepEqual(body(first), { model: "muse-video-2", prompt: "The ship lands", resolution: "720p", duration: 5, first_frame_url: "file_a.png", metadata: { client: "ohmygame" } });
  assert.deepEqual(body(looks), { model: "kling-4.0", prompt: "The ship lands", resolution: "720p", duration: 5, aspect_ratio: "9:16", reference_image_urls: ["file_a.png", "file_b.webp", "file_c.png"], metadata: { client: "ohmygame" } });
  assert.deepEqual(body(only).reference_image_urls, ["file_a.png"]);

  const refused = async (input) => {
    const made = await make(input);
    assert.equal(made.sent.length, 0);
    return made.failed;
  };
  assert.equal(await refused({ images: ["a.png", "b.png"] }), "PixVerse V7 takes a first frame; use imagesAs reference for more pictures");
  assert.equal(await refused({ model: "kling-4.5", images: ["a.png"], imagesAs: "reference" }), "Kling 4.5 takes no reference pictures");
  assert.equal(await refused({ images: ["a.gif"] }), "loopling takes PNG, JPEG or WebP pictures here, not a.gif");
});

test("a refusal in loopling's own words is final: one request, nothing kept, a new key next time", async () => {
  const data = await folder();
  const keys = [];
  for (const [status, type, code] of [[400, "invalid_request_error", "invalid_duration"], [402, "insufficient_ink_error", "insufficient_ink"], [429, "rate_limit_error", "concurrency_limit"], [503, "provider_error", "provider_unavailable"]]) {
    const made = await make({}, (url) => (url === JOBS ? refusal(status, type, code, `No:\n${"x".repeat(900)}`) : undefined), { data });
    assert.equal(made.submits.length, 1);
    assert.match(made.failed, /^loopling: No: x+$/);
    assert.equal(made.failed.length, "loopling: ".length + 300);
    assert.deepEqual(await kept(data), []);
    keys.push(made.submits[0].headers.get("idempotency-key"));
  }
  assert.equal(new Set(keys).size, 4);
  const key = await make({}, () => refusal(401, "authentication_error", "invalid_api_key", "This API key is not valid."));
  assert.equal(key.failed, "loopling: This API key is not valid. Check loopling in Settings → Providers.");
});

test("a failed or cancelled video is final and says why", async () => {
  for (const [job, message] of [[failed, "loopling: The provider didn't finish the render. Nothing was charged."], [{ ...queued, status: "cancelled" }, "loopling: the video was cancelled"]]) {
    const made = await make({}, (url) => (url === `${JOBS}/vgen_1` ? json(job) : undefined));
    assert.equal(made.failed, message);
    assert.equal(made.submits.length, 1);
    assert.deepEqual(await kept(made.data), []);
  }
});

test("no clear answer to a submit: the same body goes again with the same key, in this run and the next", async () => {
  const answers = [gateway, () => refusal(500, "api_error", "internal_error", "Something went wrong."), () => { throw new Error("Couldn't reach loopling.ai (directly): socket hang up"); }];
  const lost = await make({ images: ["a.png"] }, (url, init, sent) => (url === JOBS ? answers[sent.filter((request) => request.url === JOBS).length - 1]() : undefined));
  assert.equal(lost.submits.length, 3);
  assert.equal(lost.failed, "Couldn't reach loopling.ai (directly): socket hang up. The video may have been started: run the same request again to pick it up without paying twice.");
  assert.equal((await kept(lost.data)).length, 1);

  // A refusal met on the way says nothing about the one sent before.
  const refused = [];
  for (const status of [401, 402, 422, 429, 503]) {
    const made = await make({ images: ["a.png"] }, (url) => (url === JOBS ? refusal(status, "api_error", "no", "Not now.") : undefined), { data: lost.data });
    assert.match(made.failed, /^loopling: Not now\. .*may have been started/);
    assert.equal(made.submits.length, 1);
    refused.push(...made.submits);
  }

  const again = await make({ images: ["a.png"] }, undefined, { data: lost.data });
  assert.equal(again.failed, undefined);
  assert.equal(again.to(`${API}/files`, "POST").length, 0);
  const sent = [...lost.submits, ...refused, ...again.submits];
  assert.equal(new Set(sent.map((request) => request.headers.get("idempotency-key"))).size, 1);
  assert.equal(new Set(sent.map((request) => request.init.body)).size, 1);
  assert.deepEqual(await kept(lost.data), []);
});

test("a repeat that is turned down in the same run keeps the key too", async () => {
  const lost = await make({}, (url, init, sent) => (url === JOBS ? (sent.filter((request) => request.url === JOBS).length === 1 ? gateway() : refusal(503, "provider_error", "provider_unavailable", "Busy.")) : undefined));
  assert.equal(lost.submits.length, 2);
  assert.equal(lost.failed, "loopling: Busy. The video may have been started: run the same request again to pick it up without paying twice.");
  const again = await make({}, undefined, { data: lost.data });
  assert.equal(again.failed, undefined);
  assert.equal(new Set([...lost.submits, ...again.submits].map((request) => request.headers.get("idempotency-key"))).size, 1);
});

test("the key is kept before the job is sent", async () => {
  const data = await folder();
  const made = await make({}, async (url, init) => {
    if (url !== JOBS) return undefined;
    const [file] = await kept(data);
    assert.equal(JSON.parse(await readFile(path.join(data, "pending-tasks", file), "utf8")).key, init.headers["idempotency-key"]);
    return undefined;
  }, { data });
  assert.equal(made.failed, undefined);
});

test("polls until deadline_at and a minute, through polls that get no answer", async () => {
  const start = real.now();
  const late = { ...running, deadline_at: "2026-12-23T09:30:00.000Z" };
  const slow = await make({}, (url) => (url !== `${JOBS}/vgen_1` ? undefined : clock - start < 20 * 60_000 ? gateway() : clock - start < 80 * 60_000 ? json(late) : undefined));
  assert.equal(slow.failed, undefined);

  const from = clock;
  const stuck = await make({}, (url) => (url === `${JOBS}/vgen_1` ? json(running) : undefined));
  assert.match(stuck.failed, /hasn't finished the video in the time it gave/);
  assert.ok(clock - from > 31 * 60_000 && clock - from < 32 * 60_000);
  assert.equal((await kept(stuck.data)).length, 1);
});

test("a download that fails is collected by the next run without a second job", async () => {
  const lost = await make({}, (url) => (url === CLIP ? new Response("", { status: 503 }) : undefined));
  assert.equal(lost.failed, "The video is made, but downloading it failed (HTTP 503). Run the same request again to download it without paying twice.");
  const again = await make({}, undefined, { data: lost.data });
  assert.equal(again.failed, undefined);
  assert.equal(again.submits.length, 0);
  assert.equal(again.saved.length, 1);
  assert.deepEqual(await kept(lost.data), []);
});

test("an earlier job that came to nothing gives way to a new one", async () => {
  for (const gone of [json(failed), refusal(404, "invalid_request_error", "generation_not_found", "No such generation.")]) {
    let polls = 0;
    const data = await folder();
    const first = await make({}, (url) => (url === CLIP ? new Response("", { status: 503 }) : undefined), { data });
    const again = await make({}, (url) => (url === `${JOBS}/vgen_1` && polls++ === 0 ? gone : undefined), { data });
    assert.equal(again.failed, undefined);
    assert.equal(again.submits.length, 1);
    assert.notEqual(again.submits[0].headers.get("idempotency-key"), first.submits[0].headers.get("idempotency-key"));
  }
});

test("the same request twice at once is two videos", async () => {
  const data = await folder();
  const both = await Promise.all([make({}, undefined, { data }), make({}, undefined, { data })]);
  assert.deepEqual(both.map((made) => made.submits.length), [1, 1]);
  assert.notEqual(both[0].submits[0].headers.get("idempotency-key"), both[1].submits[0].headers.get("idempotency-key"));
});

test("stopping takes the job off the queue; one already being made is kept for the next run", async () => {
  for (const [answer, left] of [[json({ ...queued, status: "cancelled" }), 0], [refusal(409, "conflict_error", "not_cancellable", "It has started."), 1]]) {
    const stop = new AbortController();
    const made = await make({}, (url) => {
      if (url === `${JOBS}/vgen_1`) return stop.abort(new Error("Cancelled")), json(running);
      return url === `${JOBS}/vgen_1/cancel` ? answer : undefined;
    }, { signal: stop.signal });
    assert.equal(made.failed, "Cancelled");
    assert.equal(made.to(`${JOBS}/vgen_1/cancel`, "POST").length, 1);
    assert.equal((await kept(made.data)).length, left);
  }
});

test("a file over what host.fetch takes comes in parts", async () => {
  const size = 150 * 1024 * 1024;
  const file = Buffer.alloc(size, 7);
  const made = await make({}, (url, init) => {
    if (url === `${JOBS}/vgen_1`) return json({ ...done, video: { ...done.video, size_bytes: size } });
    if (url !== CLIP) return undefined;
    const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(init.headers.range);
    return new Response(file.subarray(Number(from), Number(to) + 1), { status: 206 });
  });
  assert.equal(made.to(CLIP).length, 3);
  assert.ok(made.saved[0][1].equals(file));
});
