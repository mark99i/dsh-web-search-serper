# dsh-web-search-serper

English | [Русский](README.ru.md)

Search the web through the [Serper](https://serper.dev) Google SERP API with your own API key. The bundle registers the `serper` search provider into the `ctx.web` seam of `@deepseek-ai/dsh-web`, so the existing `web_search` tool (from `dsh-tool-web`) runs its searches through Serper: one direct HTTPS POST per search, authenticated with an `X-API-KEY` header, with no auxiliary model request.

## Install

Install the bundle from this workspace directory through the Harness plugin manager — `plugin_manager install_bundle` with the absolute package directory, or the Plugins page → install from path. Installing links this directory rather than copying it, so changes to the code take effect only after a Harness restart.

## Configuration

All fields are live: the provider reads its settings once per search, so a change applies to the next operation.

| Field | Default | Meaning |
|---|---|---|
| `apiKey` | omitted | Literal Serper API key; prefer the `apiKeyEnv` credential reference |
| `apiKeyEnv` | `SERPER_API_KEY` | Credential reference resolved for each search through `ctx.credentials`, or the launch environment |
| `baseURL` | `https://google.serper.dev` | Serper API base; the provider appends `/search` |
| `num` | `10` | Results requested per search, an integer from 1 to 100; a smaller `maxResults` on the request wins |
| `gl` | omitted | Country code sent to Serper (for example `us`, `de`) |
| `hl` | omitted | Language code sent to Serper (for example `en`, `ru`) |

The bundle's `cordis.patch.yml` overrides the `web` row to pin the provider and inserts the plugin row:

```yaml
- id: web
  name: '@deepseek-ai/dsh-web'
  config:
    searchProvider: serper
    fetchProvider: http

- insert:
    - id: web-search-serper
      name: 'dsh-web-search-serper'
      config:
        apiKeyEnv: SERPER_API_KEY
        num: 20
```

### Settings page

The bundle's browser half registers a row configuration page: **Plugins → Serper web search → the `web-search-serper` row → Configure**. The form edits `baseURL`, `num`, `gl`, and `hl` with its own Save control (writes go through the config editor, so volatile fields apply to the next search), and the **Serper API key** block stores the key itself in the credential store under the configured reference — paste, Store key, done; the page also shows whether a key is stored and its source, and can remove it. A **Check budget** button in the same block calls the plugin's host RPC (`serperAccount/account` over the `/api` channel), which asks Serper's free `/account` endpoint for the remaining credits and rate limit. Nobody edits profile YAML or `.credentials.yaml` to rotate a key. The credential reference name (`apiKeyEnv`, default `SERPER_API_KEY`) is not edited on the page; it stays deployment configuration in the row's `cordis.patch.yml`.

## Authentication

Get an API key at <https://serper.dev> — the free tier includes 2,500 queries. Store it as the credential reference `SERPER_API_KEY` (in the credential store or the environment), or set the literal `apiKey` field; a non-empty literal key wins. Without a credential the provider reports not ready, so the `web_search` tool is withheld from model requests while this provider is selected. A key stored later applies from the next model step; readiness is checked for every step.

## Results and failures

Each search maps Serper's organic Google results to citeable sources: title, URL, snippet, and the publication date when the API reports an absolute one. Relative dates such as "3 days ago" are dropped rather than guessed. The Google answer box or knowledge-graph description, when present, becomes the optional provider answer text; the tool layer labels it external and untrusted. A search with no organic results is a success.

Failures use structured `WebError` codes:

- `WEB_PROVIDER_CREDENTIAL_MISSING` — no key resolved for the search.
- `WEB_PROVIDER_ERROR` — transport and HTTP failures, a rejected key (HTTP 401/403), exhausted rate or credits (HTTP 429), or a malformed response.
- `WEB_ABORTED` — the search was cancelled.

`num` is capped by the tool's own result limit: the provider requests `min(configured num, the request's maxResults)`, and the seam truncates the source list to `maxResults` regardless.

## Costs

Each search costs Serper credits — roughly $1 per 1,000 simple searches. To save credits, `num` is sent as `min(configured num, the tool's maxResults)`. One `web_search` call may fan out up to 4 queries (the tool's `searchMaxQueries`, 4 by default), and every query is one credited Serper search.

## Reverting

Disable the bundle, or edit the `web` row back to `searchProvider: deepseek-official`; the shipped DeepSeek search providers take over from the next operation.

## Known limitations

- Search only: the bundle registers no Serper fetch provider, so `web_fetch` stays on the shipped HTTP provider.
- `gl` and `hl` are static configuration applied to every search, not per-request arguments.
- Serper result dates are often relative ("3 days ago"); such dates are omitted.
- The shipped Web search and fetch settings page lists every registered provider, so `serper` appears there as a selectable provider (under the title "Serper"); the provider's own fields (endpoint, result count, country, language) stay on this bundle's row settings page under Plugins.

## Development

Tested with DSH 0.2.2-rc.5 and 0.3.0-rc.2. The manifest places no constraint on the DSH version (`engines.dsh` is `*`), and `@deepseek-ai/schemastery` is declared without a pinned version; imports under `@deepseek-ai/dsh-*` are supplied by the harness.

Run `npm test` in the project directory (`node --import=./test/loader.mjs --test test/`). The loader shim maps `@deepseek-ai/*` imports to the DSH installation; plain `node --test` cannot resolve them from this directory. Set `DSH_MODULES` to another installation's `node_modules` to test against it, for example `DSH_MODULES=/path/to/dsh/node_modules npm test`.

Module resolution at runtime: the profile links this package from the workspace, so the harness imports `index.js` at its real workspace path and Node resolves `@deepseek-ai/*` from there. The project's `node_modules/@deepseek-ai/*` are symlinks into the running DSH installation (`/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai`) — the same module instances the harness itself uses. Without them the plugin fails to activate with `ERR_MODULE_NOT_FOUND`. Recreate them if the links are lost or the installation moves:

```sh
mkdir -p node_modules/@deepseek-ai
for p in schemastery dsh-web dsh-credentials dsh-launch-environment dsh-typert-protocol; do
  ln -sfn /usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/$p node_modules/@deepseek-ai/$p
done
```
