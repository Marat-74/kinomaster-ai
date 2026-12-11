# Story AI providers

KinoMaster's story director calls a provider-neutral interpreter. The director,
character-library context, screenplay schema, and screenplay validation do not
depend on a specific model vendor.

## Current default

With no additional environment variables, the Worker uses Cloudflare Workers AI:

- Provider: `cloudflare-workers-ai`
- Model: `@cf/qwen/qwen3.8-27b`
- Runtime binding: `AI`

This preserves the current deployment. Do not remove the `AI` binding while
Cloudflare is the active provider.

## Compatible self-hosted models

The provider selector also supports an OpenAI Chat Completions-compatible server.
This includes Ollama and vLLM when configured to expose the compatible
`/v1/chat/completions` endpoint.

Set these variables on the server/Worker only:

| Variable | Purpose |
| --- | --- |
| `STORY_AI_PROVIDER` | Set to `openai-compatible` |
| `STORY_AI_BASE_URL` | API prefix, usually ending in `/v1` |
| `STORY_AI_MODEL` | Model identifier understood by that server |
| `STORY_AI_API_KEY` | Optional bearer token; keep it server-side |

For example, an Ollama server commonly uses an API prefix such as
`http://127.0.0.1:11434/v1` and a model identifier such as `qwen3:8b`.
These are examples, not settings to apply to the currently deployed Worker.

**Important network limitation:** `127.0.0.1` refers to the machine running the
KinoMaster backend. A deployed Cloudflare Worker cannot reach Ollama running
only on a personal laptop or home network. To use a self-hosted model from the
deployed Worker, the inference server must be reachable through a secured,
network-accessible endpoint. Alternatively, when KinoMaster's backend is moved
to our own host, the model server and backend can communicate over that host's
private network.

## Migration rule

Keep provider selection behind `core/story-interpreter-provider.js`. New
director features should depend on the `interpret` function, not on
Cloudflare bindings, Ollama URLs, or vendor-specific request formats.

Changing `STORY_AI_PROVIDER` is an operational switch and must be tested
before it is applied to production. Cloudflare remains the active provider
until a separate, explicitly approved migration.
