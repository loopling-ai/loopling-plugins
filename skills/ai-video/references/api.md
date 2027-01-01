# One clip over the HTTP API

For an app that takes no MCP server, or a person who wants code. The base address is `https://loopling.ai/v1`.

## The key

The person makes a key at https://loopling.ai/developers/keys, which opens after their first top-up, and sets it as `LOOPLING_API_KEY` in the environment you run in. That is their step: do not ask for the key in the chat, print it, write it to a file or put it in a command. The script below says so when it is missing.

## The price, before the yes

`GET /v1/models` needs no key. Take a model whose `available` is true, and a resolution that is true under `availability.resolutions`. `constraints` holds its lengths, ratios, frames and references.

The price is `pricing.usd_payg_per_second` for that resolution times the seconds, rounded up to a cent. A reference video costs more ([how it is billed](https://loopling.ai/developers/docs/models#sec-billing)). Tell the person the settings and the price, ask, and stop until they answer.

## Make it once

Save this as `clip.py`, fill in `NAME` and `BODY`, and run it after their yes. It needs Python 3.9 or later and nothing else. If your shell stops it, run it again: it goes on with the same clip.

```python
import json, os, pathlib, sys, time, urllib.error, urllib.request, uuid

NAME = "lantern"  # one name per clip: lantern.json remembers it, lantern.mp4 is the result
BODY = {
    "model": "happywan",
    "prompt": "A paper lantern drifts over a calm harbour at dusk, slow push-in, soft waves",
    "duration": 5,
    "resolution": "720p",
    "aspect_ratio": "16:9",
}
CLIPS = "https://loopling.ai/v1/video/generations"


def call(url, body=None, once=None):
    """The status, the answer and how long to wait. Status 0 is no clear answer."""
    request = urllib.request.Request(url, data=json.dumps(body).encode() if body else None)
    request.add_header("Authorization", "Bearer " + os.environ.get("LOOPLING_API_KEY", ""))
    if body:
        request.add_header("Content-Type", "application/json")
        request.add_header("Idempotency-Key", once)
    try:
        with urllib.request.urlopen(request, timeout=120) as answer:
            return answer.status, json.load(answer), 5
    except urllib.error.HTTPError as error:
        try:
            return error.code, json.load(error)["error"], int(error.headers.get("Retry-After") or 5)
        except (ValueError, KeyError, TypeError, OSError):
            return 0, {}, 5
    except (OSError, ValueError):
        return 0, {}, 5


if not os.environ.get("LOOPLING_API_KEY"):
    sys.exit("LOOPLING_API_KEY is not set. Ask the person to set it here themselves.")

note = pathlib.Path(NAME + ".json")
unsettled = note.exists()  # an earlier run sent it and never got its answer
job = json.loads(note.read_text()) if unsettled else {"once": str(uuid.uuid4()), "body": BODY}
if job["body"] != BODY:
    sys.exit(f"{note} belongs to another clip. Take a new NAME.")
note.write_text(json.dumps(job))  # before the first send, so a second run sends the same Idempotency-Key

stop = time.time() + 7200
while "id" not in job:
    status, answer, wait = call(CLIPS, BODY, job["once"])
    if status == 202:
        job["id"] = answer["id"]
        note.write_text(json.dumps(job))
    elif status in (0, 409, 429, 500):
        unsettled = unsettled or status != 429  # that send may still become the clip
        if time.time() > stop:
            sys.exit(f"No clear answer yet, last {status} {json.dumps(answer)}. Run this again.")
        time.sleep(wait)
    elif unsettled:  # refusing this send says nothing about the one before it
        sys.exit(f"An earlier send may still become the clip. This one: {status} {json.dumps(answer)}. Run this again in a few minutes.")
    else:
        note.unlink()
        sys.exit(f"Refused, nothing charged: {status} {json.dumps(answer)}")

while True:
    status, clip, wait = call(f"{CLIPS}/{job['id']}")
    if status == 200 and clip["status"] in ("succeeded", "failed", "cancelled"):
        break
    if status in (401, 403, 404) or time.time() > stop:
        sys.exit(f"Not read: {status} {json.dumps(clip)}. The clip is {job['id']}. Run this again.")
    time.sleep(max(wait, clip.get("estimated_seconds", 0) / 10) if status == 200 else wait)

if clip["status"] != "succeeded":
    sys.exit(f"{clip['status']}, nothing charged: {json.dumps(clip.get('error'))}")
with urllib.request.urlopen(clip["video"]["url"], timeout=600) as file:  # a signed link: it takes no key
    pathlib.Path(NAME + ".mp4").write_bytes(file.read())
print(f"{NAME}.mp4, {clip['video'].get('duration_seconds')} s, ${clip['usd_payg_charged']:.2f} charged, {job['id']}")
```

## What the answers mean

| Answer to the submit | What it means | What to do |
| --- | --- | --- |
| None, `409` or `500` | Not final: the clip may still be accepted, minutes later too | Send the same body under the same `Idempotency-Key` until it answers `202`: with that clip, never a second. What a repeat is refused for says nothing about the first send |
| `429` | Too many at once | Wait `Retry-After`, then the same again |
| `402` | The balance does not cover it | Give the person `top_up_url`, or what `message` says. Then the same again |
| Another `4xx` | Refused; `message` and `param` say why | Change that. Ask again if the price or a setting they said yes to changed |
| `502`, `503` | Not made this time | Unless `retryable` is false, wait `Retry-After`, then the same again |

A refused or failed clip is not charged. Take a new `NAME` to change anything, or to try again after a `failed` clip: the old key stays with the old request.

## Pictures and results

- `first_frame_url` starts the clip on a picture; `reference_image_urls` keeps the look of what the pictures show, up to as many as the model takes. Send one or the other. Each is a public link to the file itself, or the `file_…` id that `POST /v1/files` gives for an upload (multipart, field `file`).
- `video.url` works for 7 days, for anyone who has it. Reading the generation again gives a new one.
- Every field: https://loopling.ai/developers/docs/create-video-generation
