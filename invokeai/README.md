# loopling Video for InvokeAI

[loopling](https://loopling.ai/developers) video generation as a node in [InvokeAI](https://github.com/invoke-ai/InvokeAI)'s workflow editor.

The pack adds one node, **loopling Video**. It makes a clip from a prompt or from a first frame, saves it in the gallery and passes it on as a video, so InvokeAI's own `Frame from Video` and `Concatenate Videos` take it.

loopling is a paid service. The clips are made at loopling.ai, not on your machine, and the loopling account behind your API key pays for each one.

![The example workflow in InvokeAI's editor. The first shot's last frame starts the second shot, and Concatenate Videos joins the two.](assets/two-shots-joined.webp)

## Requirements

- InvokeAI 7.0 or later.
- A loopling API key from <https://loopling.ai/developers/keys>. You can create one after your first top-up.

The pack uses only Python packages that InvokeAI already has.

## Install

1. Open **Nodes** in InvokeAI's Launchpad, click **Add Nodes**, paste `https://github.com/loopling-ai/loopling-plugins` as the Git URL and click **Install**. In multi-user mode only an administrator can. The rest of the repository is for other apps and does nothing in InvokeAI.
2. Give it your API key in one of two ways:
   - set the environment variable `LOOPLING_API_KEY` where InvokeAI starts, or
   - save the key, alone on one line, as `nodes/loopling-plugins/invokeai/api_key.txt` in InvokeAI's root folder. It is read at every run, so there is nothing to restart.
3. In the workflow editor, add the node `loopling Video`, or open the workflow *Two Shots Joined - loopling Video* that came with the pack.

To update, run `git pull` in the pack's folder and restart InvokeAI. Uninstalling the pack deletes its folder, with `api_key.txt` and the node's record of your clips. The clips stay in your gallery.

## The node

| Field | What it takes |
|---|---|
| Prompt | What happens in the clip. |
| Model | One of loopling's video models. |
| Resolution | `480p` to `4k`. Each model renders some of these. |
| Duration (Seconds) | Whole seconds. Each model has its own shortest and longest clip. |
| Aspect Ratio | Auto takes the shape of the first frame, or 16:9 without one. |
| First Frame, Last Frame | Pictures the clip starts and ends on. A last frame needs a first one. Some models take no last frame, or no frames. |
| Sound | On by default. Some models cannot leave it out. |

When a model does not take what you asked for, the node says what it does take, before anything is sent.

The models and their limits come from <https://loopling.ai/v1/models>, read when InvokeAI starts and again while it runs. When the list cannot be read, the one in the pack is used. A new model appears in the menu after a restart.

## What is charged

Prices are per second of video: <https://loopling.ai/developers/pricing>. InvokeAI's log shows each clip's id (`vgen_…`) and what loopling says it charged.

- **Refused or failed:** nothing is charged.
- **The same inputs again:** the node hands back the clip they made before, as long as it is in your gallery, and nothing is bought. For another take, change an input or delete that clip.
- **Canceled:** a clip loopling has not sent to be rendered yet is canceled there too and costs nothing. After that it cannot be stopped: it is made to its end and charged if it succeeds. The log says which it was.
- **Cut off** by a lost connection, a crash, a restart or a cancel that came too late: press *Retry* on the run in the queue. The node collects the clip it already asked for and hands back the finished ones of the same workflow, instead of paying again.

The node knows this from a record in the pack's folder. It cannot keep the promise when that folder was deleted, moved or cannot be written, when InvokeAI was switched to multi-user mode in between, or when the API key was replaced before loopling had answered.

## Your key and your data

- The API key is never a field of the node, because InvokeAI writes fields into workflows and into the files made with them. It goes to loopling.ai and nowhere else, and it is not logged.
- Everyone who may run workflows on your InvokeAI spends from the account behind the key.
- Sent to loopling.ai: the prompt, the settings and the frames. Frames are sent as plain pixels, without the workflow InvokeAI stores in its images. Each request also carries `"metadata": {"client": "invokeai"}`, which says which program asked and nothing about you.
- Kept on your disk, in `invokeai/clips.json` in the pack's folder: for each of the last 2,000 clips a digest of its inputs, its `Idempotency-Key`, its id at loopling and its name in your gallery.

## Development

The tests run offline against a stand-in for the API and need InvokeAI installed in the same environment:

```sh
pytest tests
```

## License

MIT. See [LICENSE](LICENSE).
