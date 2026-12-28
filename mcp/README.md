# loopling as an MCP server

A remote MCP server, run by loopling. There is nothing to install and no key to copy: add the address, and sign in to your loopling account in the browser.

```
https://loopling.ai/mcp
```

Transport: Streamable HTTP. Sign-in: OAuth with PKCE; clients register by themselves.

Most apps take it in this form ([`mcp.json`](mcp.json)):

```json
{
  "mcpServers": {
    "loopling": {
      "type": "http",
      "url": "https://loopling.ai/mcp"
    }
  }
}
```

In Claude Code:

```sh
claude mcp add --transport http loopling https://loopling.ai/mcp
```

On a cloud machine the browser sign-in may not get back to your app. Connect with an [API key](https://loopling.ai/developers/keys) instead, sent as `Authorization: Bearer lpl_…`. Added loopling to Claude Code before? Run `claude mcp remove loopling` first. Then, with the key in `LOOPLING_API_KEY`, where every new session finds it:

```sh
claude mcp add --transport http loopling https://loopling.ai/mcp --header 'Authorization: Bearer ${LOOPLING_API_KEY}'
```

It is also in the [official MCP registry](https://registry.modelcontextprotocol.io) as `ai.loopling/ai-video-generator`.

## Tools

| Tool | What it does | What it costs |
| --- | --- | --- |
| `clip_models` | Lists the models for clips and images, their limits and their prices | Nothing |
| `clip_quote` | Prices one clip or image exactly | Nothing |
| `clip_make` | Makes the clip or image you agreed to | At most the quoted price, and only if it is made |
| `clip_get` | Reads a clip or image: its state, then its link | Nothing |
| `write_script` | Writes a film's script and its exact price | Nothing |
| `show_film` | Shows the script, how the filming is going, then the film | Nothing |
| `change_film` | Takes your notes on a script or on a finished film | Nothing. A re-shoot has a price of its own, and waits for your yes to it |
| `start_filming` | Makes the film, or the re-shoot, you agreed to | The price you said yes to |
| `cancel_film` | Stops a film | Only the seconds already filmed |
| `list_films` | Lists your films and where each one stands | Nothing |
| `exports` | Takes files out of a finished film | Nothing |
| `show_community` | Shows which of your films are on [loopling Community](https://loopling.ai/community), and what people read beside each | Nothing |
| `post_film` | Posts a finished film there when you ask for it, where anybody can watch it and read how it was made, or takes it down | Nothing |
| `check_balance` | Shows what you can spend on a film | Nothing |
| `attach` | Hands over a picture | Nothing |

**`clip_make` and `start_filming` spend, and `post_film` makes a film public.** The server tells the assistant to ask you first, but only your app can enforce that: if it can ask before a tool runs, turn that on for all three.

## Paying

- Clips, images and films are paid from your loopling balance, films from your loopling 1.1 credit first. You add to the balance in your own browser, from $10. No tool can add money.
- A quote for a clip or an image holds for 30 minutes. The same quote never makes or charges a second one, and the same yes never starts or charges a second film.

## What is sent

What your app's assistant writes to the tools: prompts, settings, and the pictures and files you choose. See the [privacy policy](https://loopling.ai/legal/privacy).
