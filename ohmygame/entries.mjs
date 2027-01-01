// loopling's video models for OhMyGame: a video from a prompt, a first frame (and a last), or reference pictures, on
// the person's own loopling account. A video is a job: pictures go up first, then submit, poll until it ends, download
// the MP4. The engine puts the key in, for loopling.ai only; the download goes without it.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const API = "https://loopling.ai/v1";
const KEY = { authorization: "Bearer {{secret:apiKey}}" };
const POLL_MS = 5000;
const REQUEST_TIMEOUT_MS = 60_000;
/** One upload, or one part of a download. */
const TRANSFER_TIMEOUT_MS = 300_000;
const SUBMIT_TRIES = 3;
/** loopling says when a job ends at the latest; it gets a minute more. */
const GRACE_MS = 60_000;
/** host.fetch takes answers up to 100 MB, and a long 4K video can be more. */
const PART_BYTES = 64 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_MESSAGE = 300;
const RECEIPT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RECEIPTS_DIR = "pending-tasks";
const IMAGE_TYPES = [[/\.png$/i, "image/png"], [/\.jpe?g$/i, "image/jpeg"], [/\.webp$/i, "image/webp"]];

const SHAPES = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
const ADAPTIVE = [...SHAPES, "adaptive"];
/**
 * What `GET /v1/models` listed as available on 2027-01-01. The first one is the default.
 * `frames`: 1 takes a first frame, 2 a last one too, 0 none. `references`: how many pictures it can keep the look of.
 */
const MODELS = {
  "pixverse-v7": { title: "PixVerse V7", resolutions: ["480p", "720p", "1080p", "2K"], seconds: [4, 60], ratios: ["21:9", "16:9", "3:2", "4:3", "1:1", "3:4", "2:3", "9:16", "adaptive"], frames: 1, references: 30 },
  "omni-1.2-flash": { title: "Gemini Omni 1.2 Flash", resolutions: ["720p", "1080p", "4K"], seconds: [3, 15], ratios: ["16:9", "9:16"], frames: 2, references: 6 },
  "seedance-2.6": { title: "Seedance 2.6", resolutions: ["720p", "1080p", "4K"], seconds: [4, 30], ratios: ADAPTIVE, frames: 2, references: 30 },
  "seedance-2.6-flash": { title: "Seedance 2.6 Flash", resolutions: ["480p", "720p", "1080p"], seconds: [4, 30], ratios: ADAPTIVE, frames: 2, references: 10 },
  "muse-video-2": { title: "Muse Video 2", resolutions: ["720p"], seconds: [4, 30], ratios: SHAPES, frames: 1, references: 20 },
  "kling-4.5": { title: "Kling 4.5", resolutions: ["480p", "1080p"], seconds: [3, 45], ratios: SHAPES, frames: 2, references: 0 },
  "kling-4.0": { title: "Kling 4.0", resolutions: ["720p", "1080p"], seconds: [4, 30], ratios: ["21:9", "16:9", "1:1", "9:16", "adaptive"], frames: 2, references: 10 },
  "seedance-2.0-mini": { title: "Seedance 2.0 Mini", resolutions: ["480p", "720p"], seconds: [4, 15], ratios: ADAPTIVE, frames: 2, references: 9 },
  happywan: { title: "HappyWan", resolutions: ["480p", "720p", "1080p"], seconds: [2, 45], ratios: ADAPTIVE, frames: 2, references: 50 },
  "wan-3.0": { title: "Wan 3.0", resolutions: ["720p", "1080p"], seconds: [4, 15], ratios: ["16:9", "4:3", "1:1", "3:4", "9:16", "adaptive"], frames: 2, references: 10 },
  "magi-2.5": { title: "MAGI-2.5", resolutions: ["1080p"], seconds: [4, 30], ratios: SHAPES, frames: 0, references: 50 },
  "magi-2": { title: "MAGI-2", resolutions: ["1080p"], seconds: [4, 30], ratios: SHAPES, frames: 0, references: 10 },
  "seedance-2.5-flash": { title: "Seedance 2.5 Flash", resolutions: ["480p", "720p"], seconds: [4, 30], ratios: ADAPTIVE, frames: 2, references: 10 },
  "seedance-2.5": { title: "Seedance 2.5", resolutions: ["480p", "720p", "1080p", "4K"], seconds: [4, 30], ratios: ADAPTIVE, frames: 2, references: 30 },
  "seedance-2.0": { title: "Seedance 2.0", resolutions: ["480p", "720p", "1080p", "4K"], seconds: [4, 15], ratios: ADAPTIVE, frames: 2, references: 9 },
  "seedance-2.0-fast": { title: "Seedance 2.0 Fast", resolutions: ["480p", "720p"], seconds: [4, 15], ratios: ADAPTIVE, frames: 2, references: 9 },
};
const DEFAULT_MODEL = Object.keys(MODELS)[0];
const DEFAULT_SECONDS = 5;

const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason ?? new Error("Cancelled"));
    const onAbort = () => (clearTimeout(timer), reject(signal.reason ?? new Error("Cancelled")));
    const timer = setTimeout(() => (signal.removeEventListener("abort", onAbort), resolve()), ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
/** loopling's own words, on one line and of a length a person reads. */
const said = (text) => (typeof text === "string" && text.trim() ? text.trim().replace(/\s+/g, " ").slice(0, MAX_MESSAGE) : undefined);
const sentence = (text) => (/[.!?。]$/.test(text) ? text : `${text}.`);
/** An error that ends a job for good: nothing is being made and nothing was charged. */
const ended = (cause) => Object.assign(cause, { ended: true });

// A receipt is kept from before a job is sent until its file is saved, so the same request picks the job up again
// instead of paying for another: { createdAt, key, body, id?, until? }.
const receiptFile = (host, name) => (typeof host.data === "string" && host.data ? path.join(host.data, RECEIPTS_DIR, `${name}.json`) : undefined);

async function loadReceipt(host, name) {
  const file = receiptFile(host, name);
  const found = file && (await readFile(file, "utf8").then(JSON.parse).catch(() => undefined));
  return found && typeof found.key === "string" && typeof found.body === "string" && Date.now() - found.createdAt <= RECEIPT_TTL_MS ? found : undefined;
}

async function saveReceipt(host, name, receipt) {
  const file = receiptFile(host, name);
  if (!file) return;
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temp, JSON.stringify(receipt));
  await rename(temp, file);
}

async function clearReceipt(host, name) {
  const file = receiptFile(host, name);
  if (file) await rm(file, { force: true }).catch(() => {});
}

/** One request. An error in loopling's own envelope carries its `status`; any other failure has none: the outcome isn't known. */
async function call(host, endpoint, init = {}) {
  const response = await host.fetch(API + endpoint, { timeoutMs: REQUEST_TIMEOUT_MS, signal: host.signal, ...init, headers: { ...KEY, ...init.headers } }).catch((cause) => {
    // The engine names the secret when there is no key to send: like a key turned down.
    throw cause.message.includes("apiKey") ? Object.assign(cause, { status: 401 }) : cause;
  });
  const body = await response.json().catch(() => undefined);
  if (response.ok && body) return body;
  const message = typeof body?.error?.type === "string" ? said(body.error.message) : undefined;
  if (!message) throw new Error(`loopling gave no clear answer (HTTP ${response.status})`);
  throw Object.assign(new Error(`loopling: ${response.status === 401 ? `${sentence(message)} Check loopling in Settings → Providers.` : message}`), { status: response.status });
}

/** A picture in the project, with its digest to match a receipt by. */
async function readPicture(host, file) {
  const type = IMAGE_TYPES.find(([pattern]) => pattern.test(file))?.[1];
  if (!type) throw new Error(`loopling takes PNG, JPEG or WebP pictures here, not ${file}`);
  const bytes = await host.read(file);
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error(`${file} is over loopling's ${MAX_IMAGE_BYTES / 1024 / 1024} MB limit`);
  return { type, bytes, sha256: sha256(bytes) };
}

let uploads = Promise.resolve();
/** Puts pictures up one at a time, across runs too, as loopling asks. The same bytes get the same id, so trying again is safe. */
function upload(host, pictures) {
  const turn = uploads.then(async () => {
    const ids = [];
    for (const { type, bytes } of pictures) {
      host.progress(`Uploading picture ${ids.length + 1} of ${pictures.length}`);
      const form = new FormData();
      form.append("file", new Blob([bytes], { type }), `picture.${type.slice("image/".length)}`);
      const { id } = await call(host, "/files", { method: "POST", body: form, timeoutMs: TRANSFER_TIMEOUT_MS, retries: 3 });
      if (typeof id !== "string" || !id) throw new Error("loopling took a picture but gave it no id");
      ids.push(id);
    }
    return ids;
  });
  uploads = turn.catch(() => {});
  return turn;
}

/**
 * Sends a receipt's job. After an answer that leaves the outcome open (409, 500, a gateway's page, a lost connection)
 * the same body goes again with the same key, which can't start a second job.
 */
async function submit(host, receipt, sentBefore) {
  for (let tries = 1; ; tries++) {
    try {
      const made = await call(host, "/video/generations", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": receipt.key }, body: receipt.body });
      if (typeof made.id !== "string" || !made.id) throw new Error("loopling answered without a job to follow");
      return made;
    } catch (cause) {
      if (host.signal.aborted) throw cause;
      // Turned down before it looked at the key: that says nothing about a job sent earlier.
      const early = [401, 403, 429].includes(cause.status);
      const open = cause.status === undefined || cause.status === 409 || cause.status === 500;
      if (!open && !(early && (sentBefore || tries > 1))) throw ended(cause);
      if (early || tries === SUBMIT_TRIES) throw new Error(`${sentence(cause.message)} The video may have been started: run the same request again to pick it up without paying twice.`);
      await wait(POLL_MS, host.signal);
    }
  }
}

/** When to stop asking about a job, by this computer's clock. */
const untilOf = (job, receipt) => (job.deadline_at ? receipt.createdAt + Date.parse(job.deadline_at) - Date.parse(job.created_at) + GRACE_MS : undefined);

/** Polls until the job ends. A poll without an answer changes nothing: the video is still being made. */
async function follow(host, receipt) {
  let until = receipt.until ?? Infinity;
  for (;;) {
    const job = await call(host, `/video/generations/${encodeURIComponent(receipt.id)}`).catch((cause) => {
      if (host.signal.aborted || [400, 401, 403].includes(cause.status)) throw cause;
      if (cause.status === 404 || cause.status === 410) throw ended(cause);
      return undefined;
    });
    if (job?.status === "succeeded") return job;
    if (["failed", "cancelled", "canceled"].includes(job?.status)) throw ended(new Error(`loopling: ${said(job.error?.message) ?? `the video ${job.status === "failed" ? "failed" : "was cancelled"}`}`));
    until = (job && untilOf(job, receipt)) ?? until;
    if (Date.now() > until) throw new Error("loopling hasn't finished the video in the time it gave. Run the same request again to pick it up without paying twice.");
    host.progress(!job ? "Waiting for loopling to answer" : job.status === "queued" ? "Waiting for its turn at loopling" : "loopling is making the video", ...(typeof job?.progress === "number" ? [job.progress / 100] : []));
    await wait(Math.max(POLL_MS, (job?.estimated_seconds ?? 0) * 100), host.signal);
  }
}

/** The finished file, from its signed address, which takes no key. */
async function download(host, { url, size_bytes: size }) {
  const get = async (headers = {}) => {
    const response = await host.fetch(url, { timeoutMs: TRANSFER_TIMEOUT_MS, retries: 3, signal: host.signal, headers });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  if (!(size > PART_BYTES)) return get();
  const parts = [];
  for (let from = 0; from < size; from += PART_BYTES) parts.push(await get({ range: `bytes=${from}-${Math.min(from + PART_BYTES, size) - 1}` }));
  const bytes = Buffer.concat(parts);
  if (bytes.byteLength !== size) throw new Error(`${bytes.byteLength} bytes came, not ${size}`);
  return bytes;
}

/** The receipts of runs going on now: the same request made twice at once is two videos, not one shared. */
const running = new Set();

export default [
  {
    name: "video",
    summary: "Make a video with loopling (Seedance, Kling, PixVerse, HappyWan and more)",
    description:
      'From a prompt alone; from a first frame, and on most models a last (the first two pictures); or, with --options \'{"imagesAs":"reference"}\', from pictures it keeps the look of. Videos have sound. Your loopling account pays per video; see the price of each model at https://loopling.ai/developers.',
    risk: "paid",
    scope: "project",
    provides: "video",
    positional: ["prompt"],
    input: {
      type: "object",
      properties: {
        prompt: { type: "string", minLength: 1, description: "What happens, and how the camera moves" },
        model: { anyOf: Object.entries(MODELS).map(([id, model]) => ({ const: id, title: model.title })), default: DEFAULT_MODEL },
        images: { type: "array", items: { type: "string", minLength: 1 }, minItems: 1, maxItems: Math.max(...Object.values(MODELS).map((model) => model.references)), description: "The first frame, then optionally the last; or reference pictures with imagesAs reference" },
        imagesAs: { enum: ["frame", "reference"], description: "frame: the pictures are the first and last frames; reference: the video keeps their look. frame when not given, except on a model that takes none" },
        seconds: { type: "integer", minimum: 2, maximum: 60, description: `${DEFAULT_SECONDS} when not given; each model has its own range` },
        resolution: { enum: ["480p", "720p", "1080p", "2K", "4K"], description: "The model's lowest when not given" },
        aspectRatio: { enum: MODELS[DEFAULT_MODEL].ratios, description: "adaptive follows the first frame" },
      },
      required: ["prompt"],
      allOf: Object.entries(MODELS).map(([id, model]) => ({
        if: { properties: { model: { const: id } }, required: ["model"] },
        // oxlint-disable-next-line unicorn/no-thenable
        then: {
          properties: {
            images: { maxItems: Math.max(model.frames, model.references) },
            imagesAs: { enum: [...(model.frames ? ["frame"] : []), ...(model.references ? ["reference"] : [])] },
            seconds: { minimum: model.seconds[0], maximum: model.seconds[1] },
            resolution: { enum: model.resolutions },
            aspectRatio: { enum: model.ratios },
          },
        },
      })),
    },
    async run(input, host) {
      const name = input.model ?? DEFAULT_MODEL;
      const model = MODELS[name];
      if (!model) throw new Error(`loopling has no model ${name} here; it has ${Object.keys(MODELS).join(", ")}`);
      const images = input.images ?? [];
      const asFrames = (input.imagesAs ?? (model.frames ? "frame" : "reference")) === "frame";
      if (asFrames && images.length > model.frames) throw new Error(`${model.title} takes ${["no frames", "a first frame", "a first and a last frame"][model.frames]}${model.references ? "; use imagesAs reference for more pictures" : ""}`);
      if (!asFrames && images.length > model.references) throw new Error(`${model.title} takes ${model.references ? `up to ${model.references}` : "no"} reference pictures`);
      const pictures = await Promise.all(images.map((file) => readPicture(host, file)));
      const ratio = input.aspectRatio ?? (images.length && asFrames && model.ratios.includes("adaptive") ? "adaptive" : undefined);
      const request = {
        model: name,
        prompt: input.prompt,
        resolution: (input.resolution ?? model.resolutions[0]).toLowerCase(),
        duration: input.seconds ?? DEFAULT_SECONDS,
        ...(ratio ? { aspect_ratio: ratio } : {}),
      };
      const asked = JSON.stringify([host.project ?? "", request, asFrames, pictures.map((picture) => picture.sha256)]);
      let slot;
      for (let copy = 0; !slot || running.has(slot); copy++) slot = sha256(`${copy} ${asked}`);
      running.add(slot);
      let receipt;
      try {
        for (;;) {
          receipt = await loadReceipt(host, slot);
          const resumed = Boolean(receipt);
          try {
            if (resumed) host.progress("Picking up the earlier video");
            else {
              const ids = await upload(host, pictures);
              const media = !ids.length ? {} : asFrames ? { first_frame_url: ids[0], ...(ids[1] ? { last_frame_url: ids[1] } : {}) } : { reference_image_urls: ids };
              receipt = { createdAt: Date.now(), key: randomUUID(), body: JSON.stringify({ ...request, ...media, metadata: { client: "ohmygame" } }) };
              await saveReceipt(host, slot, receipt);
            }
            if (!receipt.id) {
              host.progress("Sending to loopling");
              const made = await submit(host, receipt, resumed);
              receipt = { ...receipt, id: made.id, until: untilOf(made, receipt) };
              await saveReceipt(host, slot, receipt);
            }
            const job = await follow(host, receipt);
            if (typeof job.video?.url !== "string" || !job.video.url.startsWith("https://")) throw ended(new Error("loopling no longer has this video"));
            host.progress("Downloading");
            const bytes = await download(host, job.video).catch((cause) => {
              if (host.signal.aborted) throw cause;
              throw new Error(`The video is made, but downloading it failed (${cause.message}). Run the same request again to download it without paying twice.`);
            });
            await host.save(`${name}-${Date.now()}.mp4`, bytes);
            await clearReceipt(host, slot);
            const charged = typeof job.usd_payg_charged === "number" ? { usdCharged: job.usd_payg_charged } : {};
            return { text: `Made it with ${model.title}${"usdCharged" in charged ? ` ($${charged.usdCharged.toFixed(2)})` : ""}:`, data: { model: name, task: receipt.id, ...charged } };
          } catch (cause) {
            if (!cause.ended) throw cause;
            await clearReceipt(host, slot);
            // The earlier job came to nothing: this run makes its own.
            if (!resumed) throw cause;
          }
        }
      } catch (cause) {
        // Stopped here: take it off loopling's queue too, so it isn't paid for. Once it is being made it can't be, and the receipt stays.
        if (host.signal.aborted && receipt?.id && (await call(host, `/video/generations/${encodeURIComponent(receipt.id)}/cancel`, { method: "POST", signal: null, timeoutMs: 10_000 }).catch(() => undefined))) await clearReceipt(host, slot);
        throw cause;
      } finally {
        running.delete(slot);
      }
    },
  },
];
