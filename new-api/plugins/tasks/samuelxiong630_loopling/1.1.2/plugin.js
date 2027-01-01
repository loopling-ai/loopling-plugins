// loopling's clip API (https://loopling.ai/developers) as a task plugin for New API.
//
// One customer request becomes one create call. The gateway then reads the clip's state until it ends, settles on the
// seconds loopling reports, and fetches the file. Every request is checked here first, so what a model cannot take is
// refused in plain words before anything is sent or billed.
//
// What leaves the gateway: the request's own fields and files, the channel key, the gateway's task id (as the
// Idempotency-Key, so a submission sent twice makes one clip) and a User-Agent that names this plugin.

export const meta = {
  apiVersion: 1,
  key: "samuelxiong630_loopling",
  name: "loopling",
  version: "1.1.2",
  author: { name: "loopling", url: "https://github.com/samuelxiong630" },
  description: {
    en: "Seedance 2.6, Kling 4.5 and 14 more models: text, image and reference to video",
    zh: "Seedance 2.6、可灵 Kling 4.5 等十六个视频模型，文生视频、图生视频、参考生视频",
  },
  website: "https://loopling.ai/developers?src=new-api",
  baseUrl: "https://loopling.ai",
  keyHint: {
    en: "A loopling API key, starting with lpl_",
    zh: "loopling 的 API 密钥，以 lpl_ 开头",
  },
  models: [
    "seedance-2.6",
    "seedance-2.6-flash",
    "seedance-2.5",
    "seedance-2.5-flash",
    "happywan",
    "wan-3.0",
    "magi-2.5",
    "magi-2",
    "kling-4.5",
    "kling-4.0",
    "pixverse-v7",
    "omni-1.2-flash",
    "muse-video-2",
    "seedance-2.0-mini",
    "seedance-2.0",
    "seedance-2.0-fast",
  ],
  fetchMode: "per_task",
  protocols: [{ name: "openai_responses", supports: ["stream", "sync", "background"] }, "openai_video"],
  // Seconds are the clip's own, plus those of the reference clips where the model bills them. Whether a reference clip
  // was sent is a fact of its own only on the models whose price per second depends on it, and a list of two, because the
  // gateway's price table has rows for lists alone.
  usageSchema: {
    seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
    resolution: {
      enum: ["480p", "720p", "1080p", "2k", "4k"],
      description: { en: "Output video resolution", zh: "输出视频分辨率" },
    },
    video_input: {
      enum: ["none", "video"],
      description: { en: "Reference video input", zh: "参考视频输入" },
      enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
    },
  },
  usageExamples: [
    { label: "720p · 5s", facts: { seconds: 5, resolution: "720p", video_input: "none" } },
    { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p", video_input: "none" } },
  ],
  usageProfiles: [
    {
      models: ["seedance-2.6"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["720p", "1080p", "4k"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
        video_input: {
          enum: ["none", "video"],
          description: { en: "Reference video input", zh: "参考视频输入" },
          enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
        },
      },
      examples: [
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p", video_input: "none" } },
        { label: "720p · 5s + 5s reference video", facts: { seconds: 10, resolution: "720p", video_input: "video" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p", video_input: "none" } },
        { label: "4k · 5s", facts: { seconds: 5, resolution: "4k", video_input: "none" } },
      ],
    },
    {
      models: ["seedance-2.6-flash"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["480p", "720p", "1080p"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
        video_input: {
          enum: ["none", "video"],
          description: { en: "Reference video input", zh: "参考视频输入" },
          enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
        },
      },
      examples: [
        { label: "480p · 5s", facts: { seconds: 5, resolution: "480p", video_input: "none" } },
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p", video_input: "none" } },
        { label: "720p · 5s + 5s reference video", facts: { seconds: 10, resolution: "720p", video_input: "video" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p", video_input: "none" } },
      ],
    },
    {
      models: ["seedance-2.5", "seedance-2.0"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["480p", "720p", "1080p", "4k"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
        video_input: {
          enum: ["none", "video"],
          description: { en: "Reference video input", zh: "参考视频输入" },
          enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
        },
      },
      examples: [
        { label: "480p · 5s", facts: { seconds: 5, resolution: "480p", video_input: "none" } },
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p", video_input: "none" } },
        { label: "720p · 5s + 5s reference video", facts: { seconds: 10, resolution: "720p", video_input: "video" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p", video_input: "none" } },
        { label: "4k · 5s", facts: { seconds: 5, resolution: "4k", video_input: "none" } },
      ],
    },
    {
      models: ["seedance-2.5-flash", "seedance-2.0-mini", "seedance-2.0-fast"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["480p", "720p"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
        video_input: {
          enum: ["none", "video"],
          description: { en: "Reference video input", zh: "参考视频输入" },
          enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
        },
      },
      examples: [
        { label: "480p · 5s", facts: { seconds: 5, resolution: "480p", video_input: "none" } },
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p", video_input: "none" } },
        { label: "720p · 5s + 5s reference video", facts: { seconds: 10, resolution: "720p", video_input: "video" } },
      ],
    },
    {
      models: ["kling-4.0"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["720p", "1080p"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
        video_input: {
          enum: ["none", "video"],
          description: { en: "Reference video input", zh: "参考视频输入" },
          enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
        },
      },
      examples: [
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p", video_input: "none" } },
        { label: "720p · 5s + 5s reference video", facts: { seconds: 10, resolution: "720p", video_input: "video" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p", video_input: "none" } },
      ],
    },
    {
      models: ["magi-2.5", "magi-2"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        video_input: {
          enum: ["none", "video"],
          description: { en: "Reference video input", zh: "参考视频输入" },
          enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
        },
      },
      examples: [
        { label: "1080p · 5s", facts: { seconds: 5, video_input: "none" } },
        { label: "1080p · 5s with a reference video", facts: { seconds: 5, video_input: "video" } },
      ],
    },
    {
      models: ["happywan"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["480P", "720P", "1080P"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
      },
      examples: [
        { label: "480P · 5s", facts: { seconds: 5, resolution: "480P" } },
        { label: "720P · 5s", facts: { seconds: 5, resolution: "720P" } },
        { label: "720P · 5s + 5s reference video", facts: { seconds: 10, resolution: "720P" } },
        { label: "1080P · 5s", facts: { seconds: 5, resolution: "1080P" } },
      ],
    },
    {
      models: ["wan-3.0"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["720p", "1080p"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
      },
      examples: [
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p" } },
        { label: "720p · 5s + 5s reference video", facts: { seconds: 10, resolution: "720p" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p" } },
      ],
    },
    {
      models: ["pixverse-v7"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["480p", "720p", "1080p", "2k"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
      },
      examples: [
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p" } },
        { label: "720p · 5s + 5s reference video", facts: { seconds: 10, resolution: "720p" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p" } },
        { label: "2k · 5s", facts: { seconds: 5, resolution: "2k" } },
      ],
    },
    {
      models: ["kling-4.5"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["480p", "1080p"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
      },
      examples: [
        { label: "480p · 5s", facts: { seconds: 5, resolution: "480p" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p" } },
      ],
    },
    {
      models: ["omni-1.2-flash"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
        resolution: {
          enum: ["720p", "1080p", "4k"],
          description: { en: "Output video resolution", zh: "输出视频分辨率" },
        },
      },
      examples: [
        { label: "720p · 5s", facts: { seconds: 5, resolution: "720p" } },
        { label: "1080p · 5s", facts: { seconds: 5, resolution: "1080p" } },
        { label: "4k · 5s", facts: { seconds: 5, resolution: "4k" } },
      ],
    },
    {
      models: ["muse-video-2"],
      schema: {
        seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
      },
      examples: [{ label: "720p · 5s", facts: { seconds: 5 } }],
    },
  ],
};

// --- What each model takes ----------------------------------------------------

// The version is the one above, written out: the gateway shows an operator what a plugin can reach only while no line
// after `meta` names it.
const USER_AGENT = "loopling-new-api/1.1.2";
const DEFAULT_SECONDS = 5;
const SIX_SHAPES = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];

// As https://loopling.ai/v1/models states it.
//   adaptive    "free": the clip may take the shape of its inputs; "frame": of a first frame only; absent: never
//   frames      how many frames it takes: none, a first, or a first and a last
//   references  the most pictures, clips and sounds, then the most in all
//   clipSeconds the most seconds of reference clips one request is billed for, reserved until the real ones are known
//   billsClips  its price per second is another one when a reference clip is sent
//   shared      a plugin that comes with New API has this model too (see intentOf)
//   capitalP    that plugin writes 720P in the price table: written the same way here, one default price fits both
const MODELS = {
  "seedance-2.6": {
    resolutions: ["720p", "1080p", "4k"], shapes: SIX_SHAPES, adaptive: "free", seconds: [4, 30], frames: 2,
    references: [30, 10, 10, 50], clipSeconds: 30, billsClips: true, promptChars: 15000, promptOptional: true,
  },
  "seedance-2.6-flash": {
    resolutions: ["480p", "720p", "1080p"], shapes: SIX_SHAPES, adaptive: "free", seconds: [4, 30], frames: 2,
    references: [10, 5, 5, 20], clipSeconds: 30, billsClips: true, promptChars: 15000, promptOptional: true,
  },
  "seedance-2.5": {
    resolutions: ["480p", "720p", "1080p", "4k"], shapes: SIX_SHAPES, adaptive: "free", seconds: [4, 30], frames: 2,
    references: [30, 10, 10, 50], clipSeconds: 30, billsClips: true, promptChars: 15000, promptOptional: true,
  },
  "seedance-2.5-flash": {
    resolutions: ["480p", "720p"], shapes: SIX_SHAPES, adaptive: "free", seconds: [4, 30], frames: 2,
    references: [10, 5, 5, 20], clipSeconds: 30, billsClips: true, promptChars: 15000, promptOptional: true,
  },
  happywan: {
    resolutions: ["480p", "720p", "1080p"], shapes: SIX_SHAPES, adaptive: "free", seconds: [2, 45], frames: 2,
    references: [50, 10, 10, 70], clipSeconds: 45, promptChars: 25000, soundNeedsPicture: true, shared: true, capitalP: true,
  },
  "wan-3.0": {
    resolutions: ["720p", "1080p"], shapes: ["16:9", "4:3", "1:1", "3:4", "9:16"], adaptive: "frame", seconds: [4, 15], frames: 2,
    references: [10, 5, 5, 20], clipSeconds: 15, promptChars: 20000, soundNeedsPicture: true,
  },
  "magi-2.5": {
    resolutions: ["1080p"], shapes: SIX_SHAPES, seconds: [4, 30], frames: 0, references: [50, 10, 10, 70], clipSeconds: 0,
    billsClips: true, promptChars: 15000, soundNeedsPicture: true, alwaysSound: true,
  },
  "magi-2": {
    resolutions: ["1080p"], shapes: SIX_SHAPES, seconds: [4, 30], frames: 0, references: [10, 5, 5, 20], clipSeconds: 0,
    billsClips: true, promptChars: 15000, soundNeedsPicture: true, alwaysSound: true,
  },
  "kling-4.5": {
    resolutions: ["480p", "1080p"], shapes: SIX_SHAPES, seconds: [3, 45], frames: 2, references: [0, 0, 0, 0],
    promptChars: 22000, alwaysSound: true,
  },
  "kling-4.0": {
    resolutions: ["720p", "1080p"], shapes: ["21:9", "16:9", "1:1", "9:16"], adaptive: "frame", seconds: [4, 30], frames: 2,
    references: [10, 5, 0, 15], clipSeconds: 30, billsClips: true, promptChars: 11000, shared: true,
  },
  "pixverse-v7": {
    resolutions: ["480p", "720p", "1080p", "2k"], shapes: ["21:9", "16:9", "3:2", "4:3", "1:1", "3:4", "2:3", "9:16"],
    adaptive: "frame", seconds: [4, 60], frames: 1, references: [30, 5, 5, 40], clipSeconds: 30, promptChars: 20000,
    soundNeedsPicture: true,
  },
  "omni-1.2-flash": {
    resolutions: ["720p", "1080p", "4k"], shapes: ["16:9", "9:16"], seconds: [3, 15], secondsWithLastFrame: 10, frames: 2,
    references: [6, 0, 0, 6], promptChars: 15000, alwaysSound: true,
  },
  "muse-video-2": {
    resolutions: ["720p"], shapes: SIX_SHAPES, seconds: [4, 30], frames: 1, references: [20, 0, 0, 20], promptChars: 10000,
    alwaysSound: true,
  },
  "seedance-2.0-mini": {
    resolutions: ["480p", "720p"], shapes: SIX_SHAPES, adaptive: "free", seconds: [4, 15], frames: 2,
    references: [9, 3, 3, 12], clipSeconds: 15, billsClips: true, promptChars: 15000, promptOptional: true,
    soundNeedsPicture: true,
  },
  "seedance-2.0": {
    resolutions: ["480p", "720p", "1080p", "4k"], shapes: SIX_SHAPES, adaptive: "free", clipsSetNoShape: true,
    seconds: [4, 15], frames: 2, references: [9, 3, 3, 12], clipSeconds: 15, billsClips: true, promptChars: 15000,
    promptOptional: true, soundNeedsPicture: true,
  },
  "seedance-2.0-fast": {
    resolutions: ["480p", "720p"], shapes: SIX_SHAPES, adaptive: "free", clipsSetNoShape: true, seconds: [4, 15], frames: 2,
    references: [9, 3, 3, 12], clipSeconds: 15, billsClips: true, promptChars: 15000, promptOptional: true,
    soundNeedsPicture: true,
  },
};

function modelOf(ctx) {
  const id = ctx.upstreamModel || ctx.model;
  return has(MODELS, id) ? MODELS[id] : null;
}

// --- Small readers ------------------------------------------------------------

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function absent(value) {
  return value === undefined || value === null || value === "";
}

// A field that is there and asks for nothing: empty, off, one clip, a new clip.
function asksNothing(name, value) {
  if (absent(value) || value === false || value === "false" || value === 0) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (isObject(value)) return Object.keys(value).length === 0;
  return (name === "n" && Number(value) <= 1) || (name === "task" && value === "generate");
}

function same(one, other) {
  if (isObject(one) || isObject(other) || Array.isArray(one) || Array.isArray(other)) return JSON.stringify(one) === JSON.stringify(other);
  return String(one).trim() === String(other).trim();
}

function orList(words) {
  return words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " or " + words[words.length - 1];
}

function jsonOf(text, name) {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(name + " is not valid JSON");
  }
}

// --- A request's fields -------------------------------------------------------

// Pictures, clips and sounds that say what they are for, and the names of a picture that does not.
const LISTS = ["reference_image_urls", "reference_video_urls", "reference_audio_urls"];
const LOOSE = ["image", "input_reference", "images"];
const READ = [
  "prompt", "seconds", "duration", "duration_seconds", "size", "width", "height", "resolution", "quality", "aspect_ratio",
  "ratio", "generate_audio", "seed", "output_format", "return_last_frame", "first_frame_url", "last_frame_url", "action",
  "content",
].concat(LISTS, LOOSE);

// What other video APIs do and this one does not. A request that asks for one of these is refused, with what to do
// instead: without it the clip would have another price, or not be the job that was asked for.
//
// Settings of taste (fps, watermark, camera_fixed, cfg_scale, guidance_scale, negative_prompt, a word for quality) pass by
// unread, as does any other field this plugin does not know: apps send them with every request, and behind a gateway the
// person who asks for a clip cannot switch them off.
const NOT_TAKEN = {
  n: "one request makes one clip",
  frames: "send seconds",
  num_frames: "send seconds",
  task: "this plugin makes new clips",
  draft: "this plugin makes finished clips",
  draft_id: "this plugin makes finished clips",
  callback_url: "read the task until it ends",
  webhook_url: "read the task until it ends",
};

const MEDIA_NAME = /image|picture|photo|frame|video|audio|sound|reference/i;
const MEDIA_ADDRESS = /^(https?:\/\/|data:|file_)/i;

function holdsMedia(value) {
  if (typeof value === "string") return MEDIA_ADDRESS.test(value.slice(0, 16));
  if (Array.isArray(value)) return value.some(holdsMedia);
  if (isObject(value)) return value.__fileRef !== undefined || Object.keys(value).some((key) => holdsMedia(value[key]));
  return false;
}

function checkUnread(name, value, inMetadata) {
  // In `metadata` a task that is none of a video API's is the customer's own note.
  if (name === "task" && inMetadata && !["edit", "extend"].includes(value)) return;
  if (has(NOT_TAKEN, name)) {
    if (!asksNothing(name, value)) throw new Error(name + " is not taken here: " + NOT_TAKEN[name]);
    return;
  }
  // A picture, a clip or a sound under a name this plugin does not know would be left out of the clip.
  if (MEDIA_NAME.test(name) && holdsMedia(value)) {
    throw new Error(name + " is not read here: send " + orList(["first_frame_url", "last_frame_url"].concat(LISTS)));
  }
}

// The fields this plugin reads, from the top level and from `metadata`, where other video plugins of the gateway take
// theirs. `metadata` may also hold the customer's own notes: those are left alone.
function fieldsOf(request) {
  if (!isObject(request)) throw new Error("the request must be a JSON object");
  const extra = typeof request.metadata === "string" && request.metadata.trim() ? jsonOf(request.metadata, "metadata") : request.metadata;
  if (!absent(extra) && !isObject(extra)) throw new Error("metadata must be an object");
  const fields = {};
  for (const source of [request, extra || {}]) {
    for (const name of Object.keys(source)) {
      const value = source[name];
      if (!READ.includes(name)) checkUnread(name, value, source !== request);
      else if (!absent(value)) {
        if (fields[name] !== undefined && !same(fields[name], value)) throw new Error(name + " is given twice with different values; send it once");
        fields[name] = value;
      }
    }
  }
  return fields;
}

// One thing that has several names. Two of them may be sent when they agree.
function oneOf(fields, names) {
  let found = null;
  for (const name of names) {
    if (fields[name] === undefined) continue;
    if (found && !same(found.value, fields[name])) throw new Error(found.name + " and " + name + " say different things; send one of them");
    if (!found) found = { name: name, value: fields[name] };
  }
  return found;
}

function wholeNumber(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : NaN;
  return typeof value === "string" && /^\s*-?\d{1,10}(\.0+)?\s*$/.test(value) ? Number(value) : NaN;
}

function flag(fields, name) {
  const value = fields[name];
  if (value === undefined || typeof value === "boolean") return value;
  if (/^\s*(true|false)\s*$/i.test(String(value))) return String(value).trim().toLowerCase() === "true";
  throw new Error(name + " must be true or false");
}

// --- Pictures, clips and sounds -------------------------------------------------

const IMAGE_BYTES = 20 * 1024 * 1024;
const INLINE_BYTES = 40 * 1024 * 1024;

// The address inside the ways a request can write one: the text itself, {url}, {image_url}, {image_url: {url}}, {file_id}.
function unwrapped(value) {
  if (isObject(value) && value.__fileRef === undefined) {
    for (const key of ["url", "image_url", "video_url", "audio_url", "file_id"]) {
      if (!absent(value[key])) return unwrapped(value[key]);
    }
  }
  return value;
}

function isInline(address) {
  return isObject(address) || /^data:/i.test(address.slice(0, 5));
}

function addressOf(value, name, files) {
  const address = unwrapped(value);
  if (isObject(address) && files.some((file) => file.ref === address.__fileRef)) {
    return { __fileRef: address.__fileRef, encoding: "dataUrl" };
  }
  const text = typeof address === "string" ? address.trim() : "";
  if (/^data:/i.test(text.slice(0, 5))) {
    if (!/^data:[^,]{0,200};base64,/i.test(text.slice(0, 220))) throw new Error(name + " is a data URL that cannot be read: send data:image/png;base64,...");
    return text;
  }
  if (/^file_[0-9a-f]{32}$/.test(text)) return text;
  const host = /^https?:\/\/([^\s/?#]+)/i.exec(text.slice(0, 2100));
  if (!host || host[1].includes("@")) throw new Error(name + " must be an http or https address, or a data URL");
  if (text.length > 2048) throw new Error(name + " is an address of more than 2048 characters");
  return text;
}

function bytesOf(address, files) {
  if (isObject(address)) return (files.find((file) => file.ref === address.__fileRef) || { size: 0 }).size;
  return isInline(address) ? Math.floor((address.length - address.indexOf(",") - 1) * 0.75) : 0;
}

// What `metadata.action` says of a request's pictures, in the words the gateway used before.
const ACTIONS = { firstTailGenerate: "first_tail_to_video", referenceGenerate: "reference_to_video", remixGenerate: "remix" };

// Every input of the request by what it is for: a first and a last frame, or references of three kinds.
function mediaOf(fields, id, model, files) {
  const media = { first: null, last: null, images: [], videos: [], audios: [] };
  const frame = (which, address) => {
    if (media[which] && !same(media[which], address)) throw new Error("this request holds two different " + which + " frames; send one");
    media[which] = address;
  };
  const listed = (name) =>
    [].concat(fields[name] === undefined ? [] : fields[name]).map((value, index) => addressOf(value, Array.isArray(fields[name]) ? name + "[" + index + "]" : name, files));

  if (fields.first_frame_url !== undefined) frame("first", addressOf(fields.first_frame_url, "first_frame_url", files));
  if (fields.last_frame_url !== undefined) frame("last", addressOf(fields.last_frame_url, "last_frame_url", files));
  media.images = listed(LISTS[0]);
  media.videos = listed(LISTS[1]);
  media.audios = listed(LISTS[2]);
  const loose = LOOSE.map(listed);

  // `content`: a list of typed parts, each with its role, as Seedance requests write their inputs.
  if (fields.content !== undefined) {
    if (!Array.isArray(fields.content)) throw new Error("content must be a list");
    const unsaid = [];
    fields.content.forEach((part, index) => {
      const name = "content[" + index + "]";
      const type = isObject(part) ? part.type : "";
      const role = isObject(part) && !absent(part.role) ? part.role : "";
      if (type === "text") return;
      if (type === "image_url" && role === "first_frame") frame("first", addressOf(part, name, files));
      else if (type === "image_url" && role === "last_frame") frame("last", addressOf(part, name, files));
      else if (type === "image_url" && role === "reference_image") media.images.push(addressOf(part, name, files));
      else if (type === "image_url" && !role) unsaid.push(addressOf(part, name, files));
      else if (type === "video_url" && (!role || role === "reference_video")) media.videos.push(addressOf(part, name, files));
      else if (type === "audio_url" && (!role || role === "reference_audio")) media.audios.push(addressOf(part, name, files));
      else throw new Error(name + " is not taken here: send text, image_url, video_url or audio_url, with the role that goes with it");
    });
    loose.push(unsaid);
  }
  placePictures(loose, has(ACTIONS, fields.action) ? ACTIONS[fields.action] : fields.action, media, frame, model);

  checkMedia(media, id, model);
  const inputs = [media.first, media.last].concat(media.images, media.videos, media.audios).filter(Boolean);
  if ([media.first, media.last].concat(media.images).some((address) => address && bytesOf(address, files) > IMAGE_BYTES)) {
    throw new Error("a picture sent inside the request may have at most 20 MB; send its address instead");
  }
  if (inputs.reduce((sum, address) => sum + bytesOf(address, files), 0) > INLINE_BYTES) {
    throw new Error("the files sent inside one request may have at most 40 MB together; send their addresses instead");
  }
  return media;
}

// Pictures that do not say what they are for go where the gateway's own video plugins put them: one opens the clip, two
// open and close it, three or more are references. They are references as well when the model takes fewer frames than
// that, and beside other references, which no model takes with a frame. `metadata.action`, when it is sent, decides.
function placePictures(loose, action, media, frame, model) {
  if (action === "remix") throw new Error("action remix is not taken here: this plugin makes new clips");
  const pictures = [];
  for (const list of loose) {
    // The same picture under two names is one picture.
    const known = pictures.concat(media.first || [], media.last || [], media.images);
    pictures.push(...list.filter((address) => !known.some((other) => same(other, address))));
  }
  const besideReferences = media.images.length + media.videos.length + media.audios.length > 0;
  if (action === "reference_to_video" || (action !== "first_tail_to_video" && (besideReferences || pictures.length > model.frames))) {
    media.images = media.images.concat(pictures);
    return;
  }
  if (pictures.length > 2) throw new Error("a first and a last frame are two pictures; this request holds " + pictures.length);
  pictures.forEach((address, index) => frame(index ? "last" : "first", address));
}

function checkMedia(media, id, model) {
  if (media.first || media.last) {
    if (model.frames === 0) throw new Error(id + " takes no first or last frame: send the picture in reference_image_urls and say in prompt where it goes");
    if (media.last && model.frames < 2) throw new Error(id + " takes a first frame and no last frame");
    if (!media.first) throw new Error("a last frame needs a first frame: send first_frame_url too");
  }
  const counts = [media.images.length, media.videos.length, media.audios.length];
  const words = ["reference pictures", "reference clips", "reference sounds"];
  counts.forEach((count, kind) => {
    const most = model.references[kind];
    if (count > most) throw new Error(id + (most ? " takes at most " + most + " " + words[kind] + "; this request holds " + count : " takes no " + words[kind]));
  });
  const all = counts[0] + counts[1] + counts[2];
  if (all > model.references[3]) throw new Error(id + " takes at most " + model.references[3] + " references in all; this request holds " + all);
  if (all && media.first) throw new Error(id + " takes frames or references, not both: send the picture in reference_image_urls, or leave the references out");
  if (counts[2] && model.soundNeedsPicture && !counts[0] && !counts[1]) {
    throw new Error(id + " takes a reference sound only beside a reference picture or a reference clip");
  }
}

// --- Length, resolution and shape ----------------------------------------------

const SHORT_SIDE = { "480p": 480, "720p": 720, "1080p": 1080, "2k": 1440, "4k": 2160 };

function secondsOf(fields, id, model, lastFrame) {
  const asked = oneOf(fields, ["seconds", "duration", "duration_seconds"]);
  if (!asked) return DEFAULT_SECONDS;
  const seconds = wholeNumber(asked.value);
  const least = model.seconds[0];
  const most = (lastFrame && model.secondsWithLastFrame) || model.seconds[1];
  if (seconds >= least && seconds <= most) return seconds;
  throw new Error(asked.name + " must be a whole number from " + least + " to " + most + " for " + id + (most !== model.seconds[1] ? " with a last frame" : ""));
}

// How far a size in pixels may be from the frame a model renders and still mean it, on its short side and in its shape:
// 832x480, 848x480 and 854x480 are all 480p in 16:9, 1920x1088 and 1792x1024 are 1080p. The frames of a model are farther
// from each other than that, so a size never fits two of them.
const SIDE_APART = 0.06;
const SHAPE_APART = 0.04;

function apart(one, other) {
  return Math.max(one / other, other / one) - 1;
}

// `size`, or `width` with `height`, as one text.
function sizeText(fields) {
  const size = fields.size === undefined ? "" : String(fields.size).toLowerCase().replace(/\s+/g, "").replace(/[×*]/, "x");
  const sides = [fields.width, fields.height].filter((side) => side !== undefined && Number(side) !== 0);
  if (!sides.length) return size === "auto" ? "" : size;
  if (sides.length < 2) throw new Error("width and height go together: send both, or size");
  const pixels = sides.map((side) => String(side).trim()).join("x");
  if (size && size !== "auto" && size !== pixels) throw new Error("size and width with height say different things; send one of them");
  return pixels;
}

// The resolution and the shape a size stands for: a width and a height in pixels, or one of the two alone. A size that is
// not near a frame of the model is refused: the clip would be another one, at another price.
function sizeOf(fields, id, model) {
  const size = sizeText(fields);
  if (!size) return {};
  if (has(SHORT_SIDE, size)) return { said: size, resolution: size };
  if (/^\d{1,2}:\d{1,2}$/.test(size)) return { said: size, shape: size };
  const sides = /^(\d{2,5})x(\d{2,5})$/.exec(size);
  if (sides) {
    const across = Number(sides[1]);
    const down = Number(sides[2]);
    const resolution = model.resolutions.find((each) => apart(Math.min(across, down), SHORT_SIDE[each]) <= SIDE_APART);
    const shape = model.shapes.find((each) => apart(across / down, each.split(":").reduce((one, other) => one / other)) <= SHAPE_APART);
    if (resolution && shape) return { said: size, resolution: resolution, shape: shape };
  }
  throw new Error(id + " has no size " + size + ": send resolution (" + orList(model.resolutions) + ") and aspect_ratio (" + orList(model.shapes) + ")");
}

// What a field of its own says and what `size` says, when they agree.
function agreed(asked, size, part) {
  if (asked && size[part] && asked.value !== size[part]) {
    throw new Error("size " + size.said + " and " + asked.name + " " + asked.value + " say different things; send one of them");
  }
  return asked ? asked.value : size[part];
}

function lowered(value) {
  return value === undefined ? undefined : String(value).trim().toLowerCase();
}

function resolutionOf(fields, id, model, size) {
  // `quality` counts when it names a resolution of the model. Any other word is a setting of taste.
  const quality = lowered(fields.quality);
  const asked = oneOf({ resolution: lowered(fields.resolution), quality: model.resolutions.includes(quality) ? quality : undefined }, ["resolution", "quality"]);
  const resolution = agreed(asked, size, "resolution") || (model.resolutions.includes("720p") ? "720p" : "1080p");
  if (!model.resolutions.includes(resolution)) throw new Error(id + " renders " + orList(model.resolutions) + ", not " + resolution);
  return resolution;
}

function shapeOf(fields, id, model, size, media) {
  const shape = agreed(oneOf({ aspect_ratio: lowered(fields.aspect_ratio), ratio: lowered(fields.ratio) }, ["aspect_ratio", "ratio"]), size, "shape");
  // Left out, the clip is 16:9, or takes the shape of its first frame.
  if (!shape) return undefined;
  if (shape !== "adaptive") {
    if (model.shapes.includes(shape)) return shape;
    throw new Error(id + " takes aspect_ratio " + orList(model.shapes) + ", not " + shape);
  }
  if (!model.adaptive) throw new Error(id + " has no adaptive shape: send aspect_ratio " + orList(model.shapes));
  if (media.first) return shape;
  if (model.adaptive === "frame") {
    throw new Error(id + " takes aspect_ratio adaptive only with a first frame: send " + orList(model.shapes));
  }
  if (model.clipsSetNoShape && media.videos.length && !media.images.length) {
    throw new Error(id + " takes no shape from a reference clip alone: send aspect_ratio " + orList(model.shapes));
  }
  return shape;
}

// --- The clip a request asks for ------------------------------------------------

function promptOf(fields, id, model, media) {
  if (fields.prompt !== undefined && typeof fields.prompt !== "string") throw new Error("prompt must be text");
  const parts = Array.isArray(fields.content) ? fields.content : [];
  const texts = [fields.prompt].concat(parts.map((part) => (isObject(part) && part.type === "text" ? part.text : "")));
  const prompt = texts.filter((text) => typeof text === "string" && text.trim()).map((text) => text.trim()).join("\n");
  if (!prompt && !(model.promptOptional && (media.first || media.images.length || media.videos.length))) {
    throw new Error("prompt is required" + (model.promptOptional ? " unless a frame, a reference picture or a reference clip is sent" : ""));
  }
  if (prompt.length > model.promptChars && Array.from(prompt).length > model.promptChars) {
    throw new Error("prompt may have at most " + model.promptChars + " characters for " + id);
  }
  return prompt;
}

// The body of a create call, checked against the model. A body it has already made reads back as itself, because the
// gateway decodes a request more than once and hands the result to every later hook.
function clipOf(ctx, request, files) {
  const id = ctx.upstreamModel || ctx.model;
  const model = modelOf(ctx);
  if (!model) throw new Error("this version of the loopling plugin does not know the model " + id);
  if (isObject(request) && typeof request.__refused === "string") throw new Error(request.__refused);
  const fields = fieldsOf(request);
  const media = mediaOf(fields, id, model, files || []);
  const size = sizeOf(fields, id, model);
  const resolution = resolutionOf(fields, id, model, size);
  const shape = shapeOf(fields, id, model, size, media);
  const sound = flag(fields, "generate_audio");

  const clip = { model: id, duration: secondsOf(fields, id, model, media.last), resolution: resolution };
  const prompt = promptOf(fields, id, model, media);
  if (prompt) clip.prompt = prompt;
  if (shape) clip.aspect_ratio = shape;
  // On a model whose clips always have sound this field changes nothing, whatever it says.
  if (sound !== undefined && !model.alwaysSound) clip.generate_audio = sound;
  if (fields.seed !== undefined) {
    clip.seed = wholeNumber(fields.seed);
    if (!(clip.seed >= -1 && clip.seed <= 2147483647)) throw new Error("seed must be a whole number from -1 to 2147483647");
  }
  if (fields.output_format !== undefined) {
    clip.output_format = String(fields.output_format).trim().toLowerCase();
    if (!["mp4", "mov"].includes(clip.output_format)) throw new Error("output_format must be mp4 or mov");
  }
  if (flag(fields, "return_last_frame")) clip.return_last_frame = true;
  if (media.first) clip.first_frame_url = media.first;
  if (media.last) clip.last_frame_url = media.last;
  if (media.images.length) clip.reference_image_urls = media.images;
  if (media.videos.length) clip.reference_video_urls = media.videos;
  if (media.audios.length) clip.reference_audio_urls = media.audios;
  return clip;
}

function actionOf(clip) {
  if (clip.last_frame_url) return "first_tail_to_video";
  if (clip.first_frame_url) return "image_to_video";
  return LISTS.some((name) => clip[name]) ? "reference_to_video" : "text_to_video";
}

// What a protocol's decoder answers. `read` turns the protocol's own form into a request.
//
// A refusal thrown here reaches the customer in the shape of the protocol. Not so on a model that a plugin of the
// gateway's own has too: the gateway leaves out the plugin that throws, goes on with the other one, and says that no
// channel has the model. There the refusal goes along with the request and buildSubmitRequest throws it: our channel is
// chosen by then, and nothing is charged or sent yet.
function intentOf(ctx, read, files) {
  try {
    const request = read();
    // A channel's own name for a model is read once the gateway says which model it stands for.
    if (!modelOf(ctx)) return { kind: "submit", model: ctx.model, requestBody: Object.assign({}, request, { model: ctx.model }) };
    const clip = clipOf(ctx, request, files);
    return { kind: "submit", model: ctx.model, action: actionOf(clip), requestBody: Object.assign({}, clip, { model: ctx.model }) };
  } catch (error) {
    const model = modelOf(ctx);
    if (!model || !model.shared) throw error;
    return { kind: "submit", model: ctx.model, requestBody: { model: ctx.model, __refused: error.message } };
  }
}

// --- Calls to loopling ----------------------------------------------------------

function apiRoot(ctx) {
  return String(ctx.baseUrl).replace(/\/+$/, "").replace(/\/v1$/, "");
}

function headersOf(ctx) {
  return { Authorization: "Bearer " + ctx.apiKey, Accept: "application/json", "User-Agent": USER_AGENT };
}

function clipUrl(ctx, taskId) {
  return apiRoot(ctx) + "/v1/video/generations/" + encodeURIComponent(taskId);
}

// A request with files inside it goes to the address that keeps them first, which names inputs in lists of parts.
function withFiles(clip) {
  const body = Object.assign({}, clip);
  const part = (type, url) => ({ type: type, [type]: { url: url } });
  const frames = [["first_frame", clip.first_frame_url], ["last_frame", clip.last_frame_url]].filter((frame) => frame[1]);
  const references = [["image_url", LISTS[0]], ["video_url", LISTS[1]], ["audio_url", LISTS[2]]]
    .map(([type, name]) => (clip[name] || []).map((url) => part(type, url)))
    .reduce((all, some) => all.concat(some), []);
  for (const name of ["first_frame_url", "last_frame_url"].concat(LISTS)) delete body[name];
  if (frames.length) body.frame_images = frames.map(([which, url]) => Object.assign(part("image_url", url), { frame_type: which }));
  if (references.length) body.input_references = references;
  return body;
}

export function buildSubmitRequest(ctx) {
  const clip = clipOf(ctx, ctx.requestBody, ctx.files);
  const inputs = [clip.first_frame_url, clip.last_frame_url].concat(...LISTS.map((name) => clip[name] || [])).filter(Boolean);
  const inline = inputs.some(isInline);
  return {
    url: apiRoot(ctx) + (inline ? "/v1/videos" : "/v1/video/generations"),
    method: "POST",
    // The gateway keeps one task id over its retries, and loopling answers a repeated key with the clip it already has.
    headers: Object.assign(headersOf(ctx), { "Content-Type": "application/json", "Idempotency-Key": ctx.publicTaskId }),
    body: inline ? withFiles(clip) : clip,
    action: actionOf(clip),
  };
}

// loopling's own words. The key they may speak of is the gateway's: its customers only send the request again.
function failureOf(body) {
  const said = isObject(body.error) ? body.error.message : body.error;
  if (typeof said === "string" && said.trim()) return said.trim().replace(/ with a new Idempotency-Key/g, "");
  return body.status === "cancelled" ? "The clip was cancelled before it was made" : "loopling could not make this clip";
}

export function parseSubmitResponse(ctx, response) {
  const body = isObject(response.body) ? response.body : {};
  if (typeof body.id !== "string" || !body.id) throw new Error("loopling answered without the id of the clip");
  const result = { taskId: body.id, taskData: { id: body.id, status: body.status, model: body.model } };
  // The answer to a repeated submission is the clip as it is now, which may have ended meanwhile.
  if (body.status === "failed" || body.status === "cancelled") result.immediate = { status: "FAILURE", progress: "100%", reason: failureOf(body) };
  return result;
}

export function buildQueryRequest(ctx) {
  return { url: clipUrl(ctx, ctx.taskId), method: "GET", headers: headersOf(ctx) };
}

export function parseTaskResult(ctx, body) {
  const clip = isObject(body) ? body : {};
  if (clip.status === "queued") return { status: "QUEUED" };
  if (clip.status === "running") {
    const progress = Number(clip.progress);
    return Number.isFinite(progress) && progress > 0 && progress < 100 ? { status: "IN_PROGRESS", progress: Math.floor(progress) + "%" } : { status: "IN_PROGRESS" };
  }
  if (clip.status === "failed" || clip.status === "cancelled") return { status: "FAILURE", progress: "100%", reason: failureOf(clip) };
  if (clip.status === "succeeded" && isObject(clip.video) && clip.video.url) return { status: "SUCCESS", progress: "100%" };
  if (clip.status === "succeeded" && clip.result_expired) return { status: "FAILURE", progress: "100%", reason: "The clip's file is no longer kept" };
  return { status: "UNKNOWN" };
}

// --- Billing --------------------------------------------------------------------

// Only the facts the model's price table has.
function factsOf(model, seconds, resolution, referenceClip) {
  const facts = {};
  if (Number.isFinite(seconds) && seconds >= 0) facts.seconds = seconds;
  if (model.resolutions.length > 1 && model.resolutions.includes(resolution)) facts.resolution = model.capitalP ? resolution.toUpperCase() : resolution;
  if (model.billsClips && referenceClip !== undefined) facts.video_input = referenceClip ? "video" : "none";
  return facts;
}

export function extractUsage(ctx) {
  if (ctx.usagePurpose === "billing_ratios") return null;
  const clip = clipOf(ctx, ctx.requestBody, ctx.files);
  const model = modelOf(ctx);
  const referenceClip = Boolean(clip.reference_video_urls);
  // How long a reference clip is, is known once loopling has read it: until then the most it can bill is reserved.
  return factsOf(model, clip.duration + (referenceClip ? model.clipSeconds || 0 : 0), clip.resolution, referenceClip);
}

export function extractUsageOnComplete(task, result, body) {
  const model = modelOf(task);
  const video = isObject(body) && isObject(body.video) ? body.video : null;
  if (!model || !video || result.status !== "SUCCESS") return null;
  const seconds = typeof video.billed_seconds === "number" ? video.billed_seconds : NaN;
  return factsOf(model, seconds, video.resolution, typeof video.input_video_seconds === "number" ? video.input_video_seconds > 0 : undefined);
}

// The channel's balance in the gateway is the loopling account's.
export function buildBalanceRequest(ctx) {
  return { url: apiRoot(ctx) + "/v1/me", method: "GET", headers: headersOf(ctx) };
}

export function parseBalance(ctx, response) {
  let body = {};
  try {
    body = JSON.parse(response.body);
  } catch (e) {
    // Not JSON: told below by its status.
  }
  if (response.status !== 200) return { error: isObject(body) && body.error ? failureOf(body) : "loopling answered " + response.status };
  const amount = isObject(body) && isObject(body.ink) ? body.ink.usd_payg_equivalent : undefined;
  return typeof amount === "number" ? { amount: amount, currency: "USD" } : { error: "loopling's answer holds no balance" };
}

// --- The finished file ------------------------------------------------------------

export function listArtifacts(task) {
  const video = isObject(task.data) && isObject(task.data.video) ? task.data.video : {};
  const artifacts = [];
  if (video.url) artifacts.push({ key: "video", type: "video", mimeType: video.content_type || "video/mp4" });
  if (video.last_frame_url) artifacts.push({ key: "last_frame", type: "image", mimeType: "image/png" });
  return artifacts;
}

export function buildContentRequest(ctx) {
  const field = ctx.artifactKey === "last_frame" ? "last_frame_url" : "url";
  let video = isObject(ctx.data) && isObject(ctx.data.video) ? ctx.data.video : {};
  // Links are signed for a time. One that has ended, or is about to, is asked for again.
  const ends = Date.parse(video.expires_at);
  if (!video[field] || !(ends - utils.unixNow() * 1000 > 60000)) {
    const read = utils.fetch({ url: clipUrl(ctx, ctx.upstreamTaskId), method: "GET", headers: headersOf(ctx) });
    video = isObject(read.body) && isObject(read.body.video) ? read.body.video : {};
  }
  if (!video[field]) throw new Error("the clip's file is no longer kept");
  // The link carries its own signature, for GET alone: the key stays behind.
  return { url: video[field], method: "GET", credentialless: true };
}

// --- The gateway's own protocols ----------------------------------------------------

// A form writes every value as text, a list as a field sent several times, and an object as a field per value.
function formRequest(body) {
  const request = {};
  const put = (name, value) => {
    const [, key, inner] = /^([^[\]]+)(?:\[(\w*)\])?$/.exec(name) || ["", name, ""];
    if (key === "metadata") request.metadata = Object.assign({}, request.metadata, inner ? { [inner]: value } : jsonOf(value, key));
    else if (LISTS.includes(key) || LOOSE.includes(key)) {
      const values = typeof value === "string" && value.trim().startsWith("[") ? jsonOf(value, key) : value;
      request[key] = (request[key] || []).concat(values);
    } else if (request[key] !== undefined) throw new Error(key + " was sent more than once");
    else request[key] = key === "content" ? jsonOf(value, key) : value;
  };
  for (const name of Object.keys(body.fields || {})) for (const value of body.fields[name]) put(name, value);
  for (const file of body.files || []) put(file.field, { __fileRef: file.ref, encoding: "dataUrl" });
  return request;
}

// The words and pictures of a Responses request: those the user sent, in order.
function responsesRequest(value) {
  const request = Object.assign({}, value);
  const texts = [];
  const images = [];
  const items = Array.isArray(value.input) ? value.input : absent(value.input) ? [] : [value.input];
  for (const item of items) {
    if (isObject(item) && !absent(item.role) && item.role !== "user") continue;
    const parts = isObject(item) && item.content !== undefined ? [].concat(item.content) : [item];
    for (const part of parts) {
      if (typeof part === "string") texts.push(part);
      else if (isObject(part) && (part.type === "input_text" || part.type === "text")) texts.push(part.text);
      else if (isObject(part) && (part.type === "input_image" || part.type === "image_url")) images.push(part);
      else throw new Error("input takes text and pictures: send clips and sounds as reference_video_urls and reference_audio_urls");
    }
  }
  delete request.input;
  const said = texts.filter((text) => typeof text === "string" && text.trim()).join("\n");
  if (said) request.prompt = absent(value.prompt) ? said : value.prompt + "\n" + said;
  if (images.length) request.images = [].concat(absent(value.images) ? [] : value.images, images);
  return request;
}

function videoTag(ctx) {
  const artifact = ctx && ctx.artifacts && ctx.artifacts.video;
  if (!artifact || !artifact.url) throw new Error("the clip's file is not available");
  const url = String(artifact.url).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return '<video controls src="' + url + '"></video>';
}

export const protocols = {
  openai_video: {
    decodeRequest: function (ctx) {
      return intentOf(ctx, () => (ctx.body.kind === "multipart" ? formRequest(ctx.body) : ctx.body.value), ctx.body.files);
    },
    // The gateway writes the id, the status, the progress and the times itself.
    render: function (ctx, task) {
      const clip = isObject(task.data) ? task.data : {};
      const asked = isObject(clip.request) ? clip.request : {};
      const video = isObject(clip.video) ? clip.video : {};
      const seconds = video.duration_seconds !== undefined ? video.duration_seconds : asked.duration;
      const output = { object: "video" };
      if (seconds !== undefined) output.seconds = String(seconds);
      if (video.resolution || asked.resolution) output.resolution = video.resolution || asked.resolution;
      if (video.aspect_ratio || asked.aspect_ratio) output.aspect_ratio = video.aspect_ratio || asked.aspect_ratio;
      if (typeof clip.seed === "number") output.seed = clip.seed;
      if (task.status === "FAILURE") {
        const code = isObject(clip.error) && clip.error.code ? clip.error.code : clip.status === "cancelled" ? "cancelled" : "task_failed";
        output.error = { code: code, message: task.fail_reason || failureOf(clip) };
      }
      return output;
    },
  },

  openai_responses: {
    decodeRequest: function (ctx) {
      return intentOf(ctx, () => responsesRequest(ctx.body.value));
    },
    renderEvents: function (ctx, task, before) {
      const status = String(task.status || "UNKNOWN");
      const progress = parseInt(task.progress, 10);
      const state = { status: status, progress: progress >= 0 && progress <= 100 ? progress : null };
      const changed = !before || before.status !== state.status || before.progress !== state.progress;
      if (status === "SUCCESS") return { events: changed ? [{ type: "output", data: videoTag(ctx) }] : [], state: state, done: true };
      if (status === "FAILURE") {
        return { events: [{ type: "error", code: "task_failed", message: task.fail_reason || "loopling could not make this clip" }], state: state, done: true };
      }
      const event = { type: "progress", message: status.toLowerCase() };
      if (state.progress !== null) event.progress = state.progress;
      return { events: changed ? [event] : [], state: state, done: false };
    },
    renderFinal: function (ctx) {
      return {
        output: [
          {
            type: "message",
            status: "completed",
            role: "assistant",
            content: [{ type: "output_text", text: videoTag(ctx), annotations: [], logprobs: [] }],
          },
        ],
      };
    },
  },
};
