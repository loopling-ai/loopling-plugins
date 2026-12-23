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

It is also in the [official MCP registry](https://registry.modelcontextprotocol.io) as `io.github.loopling-ai/loopling`.

## Tools

| Tool | What it does | What it costs |
| --- | --- | --- |
| `clip_models` | Lists the video models, their limits and their prices | Nothing |
| `clip_quote` | Prices one clip exactly | Nothing |
| `clip_make` | Makes the clip you agreed to | At most the quoted price, and only if the clip is made |
| `clip_get` | Reads a clip: its state, then its link | Nothing |
| `say` | Talks to loopling's producer about a film: a brief, a change, a question | Nothing. A film is paid on a page in your own browser, and nothing is filmed before that |
| `updates` | Reads what is new with your films | Nothing |
| `account` | Shows your account | Nothing |
| `attach` | Hands over a picture or a file | Nothing |

**`clip_make` is the one tool that spends.** The server tells the assistant to ask you first, but only your app can enforce that: if it can ask before a tool runs, turn that on for `clip_make`.

## Paying for clips

- Clips are paid from your prepaid clip balance, which you add to in your own browser. The smallest amount is $10. No tool can add money.
- A quote holds for 30 minutes. The same quote never makes or charges a second clip.
- Assistants can spend at most $50 a day on an account, counted from 00:00 UTC.

## What is sent

What your app's assistant writes to the tools: prompts, settings, and the pictures and files you choose. See the [privacy policy](https://loopling.ai/legal/privacy).
