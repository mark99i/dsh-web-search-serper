# Serper web search

A web search provider for DeepSeek Harness that routes the model-facing
`web_search` tool through the [Serper](https://serper.dev) Google SERP API:
one direct HTTPS request per search, authenticated with your own API key,
with no auxiliary model request. The shipped DeepSeek search providers stay
mounted; this bundle's patch repins the `web` seam's selection to `serper`,
and disabling the bundle restores the shipped selection on the next
operation.

## What it does

- **Registers the `serper` search provider** into the `ctx.web` capability
  seam, so the existing `web_search` tool (from `dsh-tool-web`) runs its
  searches through Serper without any change to the tool surface the model
  sees. `web_fetch` stays on the shipped anonymous HTTP provider.
- **One request per search**: the provider POSTs `q`, `num`, and optional
  `gl`/`hl` to `https://google.serper.dev/search` with an `X-API-KEY`
  header. Google organic results become citeable sources — title, URL,
  snippet, and the publication date when the API reports an absolute one
  (relative dates such as "3 days ago" are dropped rather than guessed).
  The Google answer box or knowledge-graph description, when present,
  becomes the optional provider answer text, which the tool layer already
  labels external and untrusted. A search with no organic results is a
  success.
- **Cost discipline**: `num` is sent as `min(configured num, the request's
  maxResults)`, so Serper is never asked for rows the caller would discard;
  the seam truncates the source list regardless. Every query of the tool's
  fan-out (up to 4 per `web_search` call) is one credited Serper search.

## Settings page

The bundle's browser half registers a row configuration page:
**Plugins → Serper web search → the `web-search-serper` row → Configure**.

- The form edits `baseURL`, `num`, `gl`, and `hl` with its own Save control;
  writes go through the config editor and volatile fields apply to the next
  search.
- The **Serper API key** block stores the key itself in the credential
  store under the configured reference — paste, Store key, done. The page
  shows whether a key is stored and its source, and can remove it. The
  reference name (`apiKeyEnv`, default `SERPER_API_KEY`) is deployment
  configuration in the row's `cordis.patch.yml`, not a page field.
- **Check budget** calls the plugin's host RPC (`serperAccount/account` over
  the `/api` channel), which asks Serper's free `/account` endpoint for the
  remaining credits and rate limit. Nobody edits profile YAML or
  `.credentials.yaml` to rotate a key.

## Authentication

Get an API key at <https://serper.dev> — the free tier includes 2,500
queries. Store it as the credential reference `SERPER_API_KEY` (in the
credential store or the environment), or set the literal `apiKey` field; a
non-empty literal key wins. Without a credential the provider reports not
ready, so `web_search` is withheld from model requests while this provider
is selected; a key stored later applies from the next model step.

## Failures

Structured `WebError` codes: `WEB_PROVIDER_CREDENTIAL_MISSING` (no key
resolved), `WEB_PROVIDER_ERROR` (transport and HTTP failures, a rejected
key — HTTP 401/403, exhausted rate or credits — HTTP 429, or a malformed
response), and `WEB_ABORTED` (cancellation). Failures after dispatch name
the resolved endpoint and the `baseURL` settings field that built it.

## Limitations

- Search only: no Serper fetch provider; `web_fetch` stays on the shipped
  HTTP provider.
- `gl` and `hl` are static configuration applied to every search, not
  per-request arguments.
- Serper result dates are often relative; such dates are omitted.
- Google may serve redirect "Google links" for operator-filtered searches
  beyond the top results (see serper.dev/google-links); rows beyond the
  real-URL prefix would carry those redirect URLs until resolved or
  filtered.

## Development

Tested with DSH 0.2.2-rc.5 and 0.3.0-rc.2. The manifest places no
constraint on the DSH version (`engines.dsh` is `*`), and
`@deepseek-ai/schemastery` is declared without a pinned version; imports
under `@deepseek-ai/dsh-*` are supplied by the harness.

Run `npm test` in the project directory
(`node --import=./test/loader.mjs --test test/`). The loader shim maps
`@deepseek-ai/*` imports to the DSH installation; set `DSH_MODULES` to
another installation's `node_modules` to test against it. The project's
`node_modules/@deepseek-ai/*` are symlinks into the running DSH
installation — the same module instances the harness itself uses; without
them the plugin fails to activate with `ERR_MODULE_NOT_FOUND`.
