import z from "@deepseek-ai/schemastery";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";
import { Remote, RemoteError, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { WebError } from "@deepseek-ai/dsh-web";
//#region credential.js
/** Attribution header sent on every request. Bump with the package version. */
const USER_AGENT = "deepseek-harness/0.0.1";
/**
 * Resolve credential sources for one search without retaining secret values. Serper auth is
 * always the API key: unlike the DeepSeek providers there is no account sign-in arm, so it
 * never depends on the model route a request travels on.
 * @param ctx - Provider context with the credential service and launch environment planes.
 * @param config - Literal key and credential reference from the settings snapshot.
 * @returns Authentication sources for one search.
 */
function resolveSerperCredential(ctx, config) {
	const apiKeyEnv = credentialRef(config.apiKeyEnv);
	const literalApiKey = config.apiKey !== void 0 && config.apiKey.length > 0 ? config.apiKey : void 0;
	return {
		...literalApiKey === void 0 ? {} : { apiKey: literalApiKey },
		resolveApiKey: async () => {
			const credentials = ctx.get("credentials");
			if (credentials !== void 0) return (await credentials.resolve(apiKeyEnv))?.value;
			const ambient = launchEnvironmentOf(ctx).get(apiKeyEnv);
			return ambient !== void 0 && ambient.value.length > 0 ? ambient.value : void 0;
		},
		apiKeyEnv
	};
}
/**
 * Whether the search a model request would make has a credential, checked in the order the
 * search resolves them: the literal key first, then the credential store, then the launch
 * environment. A failed store read answers false, because the search fails on that read instead
 * of trying the next source. Only presence is checked: the key's value is not read and the
 * endpoint is not contacted, so a wrong key still counts as configured. The provider route is
 * deliberately not a parameter — Serper auth never depends on it — so this serves every
 * `llmProvider` the seam asks about.
 * @param ctx - Provider context with the credential service and launch environment planes.
 * @param config - Literal key and credential reference from the settings snapshot.
 * @returns Whether an API key is available to that search.
 */
async function serperCredentialReady(ctx, config) {
	if (config.apiKey !== void 0 && config.apiKey.length > 0) return true;
	const apiKeyEnv = credentialRef(config.apiKeyEnv);
	const credentials = ctx.get("credentials");
	if (credentials === void 0) {
		const ambient = launchEnvironmentOf(ctx).get(apiKeyEnv);
		return ambient !== void 0 && ambient.value.length > 0;
	}
	try {
		return (await credentials.describe(apiKeyEnv)).configured;
	} catch (_unreadableStore) {
		return false;
	}
}
/**
 * Check whether an authentication source exists; does not resolve credentials. The credential
 * reference counts by presence, mirroring the shipped providers: a configured name is enough to
 * stay selectable, and a missing or wrong key surfaces as a structured error at search time
 * instead of hiding the provider from selection.
 * @param options - Sources for the next search.
 * @returns Whether a literal key or a credential reference is present.
 */
function hasSerperCredential(options) {
	return (options.apiKey?.length ?? 0) > 0 || (options.apiKeyEnv?.length ?? 0) > 0;
}
//#endregion
//#region search.js
/** Stable id this provider registers under in the search registry. */
const SERPER_SEARCH_PROVIDER_ID = "serper";
/** Display name shown by provider pickers. */
const SERPER_PROVIDER_TITLE = "Serper";
/** What a provider picker tells the user about Serper. */
const SERPER_PROVIDER_DESCRIPTION = {
	en: "Google SERP API search through Serper with your own API key: one direct request per search, one credit per query, no auxiliary model request.",
	ru: "Поиск через Google SERP API сервиса Serper с вашим API-ключом: один прямой запрос на поиск, один кредит за запрос, без дополнительного запроса к модели."
};
/** Default Serper API base; `/search` is appended. */
const SERPER_DEFAULT_BASE_URL = "https://google.serper.dev";
/** Default result count, Serper's own default page size. */
const SERPER_DEFAULT_NUM = 10;
/** Narrow a remote JSON object.
 * @param value - Untrusted JSON.
 * @returns Whether readable object fields exist.
 */
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** Report malformed upstream JSON without embedding response content.
 * @returns The stable provider error.
 */
function invalidResponse() {
	return new WebError("Serper returned an invalid response body", "WEB_PROVIDER_ERROR");
}
/**
 * Parse a configured base URL, keeping only HTTP(S). Serper is reached over the network, so an
 * unparseable value or a non-HTTP scheme leaves the provider unusable rather than dispatching
 * to somewhere unexpected.
 * @param baseURL - the configured API base.
 * @returns the parsed URL, or undefined when it is not an HTTP(S) URL.
 */
function httpBaseURL(baseURL) {
	if (typeof baseURL !== "string") return void 0;
	let parsed;
	try {
		parsed = new URL(baseURL);
	} catch (_unparsable) {
		return void 0;
	}
	return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : void 0;
}
/**
 * Convert a Serper `date` to an ISO timestamp, keeping only absolute dates. Serper usually
 * returns relative strings such as "3 days ago", which carry no anchor instant (`Date.parse`
 * yields NaN) and would lie as ISO timestamps, so they are dropped rather than guessed.
 * @param date - the provider-supplied date string, when one exists.
 * @returns the ISO-8601 timestamp, or undefined when the value is not an absolute date.
 */
function absoluteDate(date) {
	if (typeof date !== "string" || date.length === 0) return void 0;
	const epoch = Date.parse(date);
	return Number.isFinite(epoch) ? new Date(epoch).toISOString() : void 0;
}
/**
 * Pick the provider-generated answer text, if any. The answer box's direct answer wins over the
 * answer box's snippet, which wins over the knowledge-graph description. Google authored none of
 * it for this conversation, but the tool layer already marks such text external and untrusted,
 * so it is passed through rather than discarded.
 * @param payload - the validated response object.
 * @returns the first string answer text, or undefined when none is present.
 */
function serperContent(payload) {
	for (const box of [payload.answerBox, payload.knowledgeGraph]) {
		if (!isRecord(box)) continue;
		for (const field of ["answer", "snippet", "description"]) {
			const value = box[field];
			if (typeof value === "string" && value.length > 0) return value;
		}
	}
	return void 0;
}
/**
 * Validate a Serper search response and project its organic results into the web service.
 * Entries that are not records or carry no citable `link` are skipped rather than failing the
 * whole search, because a partial result page is still useful; URLs are deduplicated keeping
 * the first (better-ranked) occurrence, since Serper can surface the same URL twice. The web
 * service owns the final `maxResults` truncation, so `truncated` is always `false` here. A
 * missing or empty `organic` array is a successful empty search, not an error.
 * @param payload - untrusted JSON from the search endpoint.
 * @returns sources in provider order plus the answer text, when one exists.
 * @throws {@link WebError} when the payload is not a response object.
 */
function mapSerperResponse(payload) {
	if (!isRecord(payload)) throw invalidResponse();
	if (payload.organic !== void 0 && !Array.isArray(payload.organic)) throw invalidResponse();
	const seen = /* @__PURE__ */ new Set();
	const sources = [];
	for (const item of payload.organic ?? []) {
		if (!isRecord(item) || typeof item.link !== "string" || item.link.length === 0) continue;
		if (seen.has(item.link)) continue;
		seen.add(item.link);
		const publishedAt = absoluteDate(item.date);
		sources.push({
			url: item.link,
			...typeof item.title === "string" && item.title.length > 0 ? { title: item.title } : {},
			...typeof item.snippet === "string" && item.snippet.length > 0 ? { snippet: item.snippet } : {},
			...publishedAt === void 0 ? {} : { publishedAt }
		});
	}
	const content = serperContent(payload);
	return {
		...content === void 0 ? {} : { content },
		sources,
		truncated: false
	};
}
/**
 * The Serper-backed search provider. HTTP redirects fail as `WEB_PROVIDER_ERROR`; failures
 * after dispatch name the endpoint and tell the model how the user can configure it.
 */
var SerperSearchProvider = class {
	resolveOptions;
	fetchImpl;
	id = SERPER_SEARCH_PROVIDER_ID;
	/**
	* @param resolveOptions - the options for the NEXT search, read once at each search's entry
	* so one search never mixes two settings sections. A thunk rather than a value because the
	* plugin's settings section can change between searches, and re-registering the provider to
	* carry a new endpoint would make the seam's selection observable to the user as a flicker.
	* @param fetchImpl - the transport every request is dispatched through; the global `fetch`
	* unless a caller (tests) substitutes a fake, so the provider itself never touches the
	* network indirectly.
	*/
	constructor(resolveOptions, fetchImpl = fetch) {
		this.resolveOptions = resolveOptions;
		this.fetchImpl = fetchImpl;
	}
	available() {
		const options = this.resolveOptions();
		return hasSerperCredential(options) && httpBaseURL(options.baseURL) !== void 0;
	}
	search(request, signal) {
		const options = this.resolveOptions();
		return dispatchSerperSearch(options, request, signal, this.fetchImpl);
	}
};
/**
 * Resolve one search's API key without retaining it on the provider.
 * @param options - the caller's snapshot, so the key and the request come from one section.
 * @param signal - abort signal for the surrounding search.
 * @returns the resolved key.
 * @throws {@link WebError} `WEB_PROVIDER_CREDENTIAL_MISSING` when no source yields a key.
 */
async function resolveSerperApiKey(options, signal) {
	throwIfSearchAborted(signal);
	if (options.apiKey !== void 0 && options.apiKey.length > 0) return options.apiKey;
	const { resolveApiKey } = options;
	const resolved = resolveApiKey === void 0 ? void 0 : await resolveCredential(resolveApiKey, signal);
	if (resolved !== void 0 && resolved.length > 0) return resolved;
	throw new WebError(`Serper web search has no API key for "${options.apiKeyEnv ?? "SERPER_API_KEY"}". Guide the user to get a key at https://serper.dev, then store it through the credentials service, export SERPER_API_KEY in the launching environment, or set a literal "apiKey" or "apiKeyEnv" in the web-search-serper config`, "WEB_PROVIDER_CREDENTIAL_MISSING");
}
/** Point the model at the credential store when Serper rejects the API key.
 * @param message - the status-line description of the rejection.
 * @returns the provider failure with recovery instructions.
 */
function serperKeyRejectedError(message) {
	return new WebError(`${message}\n\nSerper rejected the API key used for this web search. Guide the user to check or recreate the key at https://serper.dev, then store the new key through the credentials service, export SERPER_API_KEY in the launching environment, or set a literal "apiKey" in the web-search-serper config.`, "WEB_PROVIDER_ERROR");
}
/** Point the model at the billing balance when Serper throttles the search.
 * @param message - the status-line description of the exhaustion.
 * @returns the provider failure with recovery instructions.
 */
function serperCreditError(message) {
	return new WebError(`${message}\n\nSerper's rate limit or credit balance was exhausted for this web search. Guide the user to check the remaining credits at https://serper.dev and wait for the limit to reset or top up before retrying.`, "WEB_PROVIDER_ERROR");
}
/**
 * Add endpoint recovery instructions to failures that occur after request dispatch begins.
 * @param endpoint - the dispatched endpoint.
 * @param message - the failure description.
 * @param cause - the underlying failure, when one exists.
 * @returns the provider failure with recovery instructions.
 */
function searchEndpointError(endpoint, message, cause) {
	return new WebError(`${message}\n\nThe web request used endpoint ${JSON.stringify(endpoint)}, built from the "baseURL" setting of web-search-serper. If that endpoint is not intended, guide the user to the web-search-serper plugin settings, where they can change and save "baseURL" (default https://google.serper.dev). Only the user should choose or change the endpoint.`, "WEB_PROVIDER_ERROR", cause === void 0 ? void 0 : { cause });
}
/**
 * Run one search using a single settings and credential snapshot. The base URL is validated
 * before the credential is resolved, so a settings problem is reported as such rather than as
 * an auth failure against a garbage endpoint.
 * @param options - authentication sources and settings for this search.
 * @param request - the query and optional result limit.
 * @param signal - caller cancellation signal.
 * @param fetchImpl - the transport to dispatch through.
 * @returns the normalized search result.
 * @throws {@link WebError} `WEB_ABORTED` on cancellation, `WEB_PROVIDER_ERROR` on transport,
 *   endpoint, or response-shape failures, `WEB_PROVIDER_CREDENTIAL_MISSING` without a key.
 */
async function dispatchSerperSearch(options, request, signal, fetchImpl) {
	const base = httpBaseURL(options.baseURL);
	if (base === void 0) throw invalidBaseURLError(options.baseURL);
	const apiKey = await resolveSerperApiKey(options, signal);
	throwIfSearchAborted(signal);
	const endpoint = `${base.href.replace(/\/+$/u, "")}/search`;
	// Ask Serper for at most what the caller capped the result at: every returned row costs a
	// billed credit, and the seam truncates to maxResults regardless, so over-asking is pure cost.
	const configNum = options.num ?? SERPER_DEFAULT_NUM;
	const body = {
		q: request.query,
		num: Math.min(configNum, request.maxResults ?? configNum),
		...options.gl !== void 0 && options.gl.length > 0 ? { gl: options.gl } : {},
		...options.hl !== void 0 && options.hl.length > 0 ? { hl: options.hl } : {}
	};
	let response;
	try {
		response = await fetchImpl(endpoint, {
			method: "POST",
			redirect: "error",
			headers: {
				"X-API-KEY": apiKey,
				"content-type": "application/json",
				"accept": "application/json",
				"user-agent": USER_AGENT
			},
			body: JSON.stringify(body),
			...signal !== void 0 ? { signal } : {}
		});
	} catch (error) {
		if (signal?.aborted === true || isAbortError(error)) throw searchAborted(signal, error);
		throw searchEndpointError(endpoint, `Serper web search request failed: ${String(error)}`, error);
	}
	if (!response.ok) {
		const status = response.status;
		let message = `Serper API error (HTTP ${status})`;
		try {
			const parsed = await response.json();
			if (isRecord(parsed)) {
				const detail = typeof parsed.error === "string" ? parsed.error : isRecord(parsed.error) ? parsed.error.message : parsed.message;
				if (typeof detail === "string" && detail.length > 0) message += `: ${detail}`;
			}
		} catch (error) {
			if (signal?.aborted === true || isAbortError(error)) throw searchAborted(signal, error);
		}
		if (status === 401 || status === 403) throw serperKeyRejectedError(message);
		if (status === 429) throw serperCreditError(message);
		throw searchEndpointError(endpoint, message);
	}
	try {
		const payload = await response.json();
		throwIfSearchAborted(signal);
		return mapSerperResponse(payload);
	} catch (error) {
		if (signal?.aborted === true || isAbortError(error)) throw searchAborted(signal, error);
		throw invalidResponse();
	}
}
/** Report a settings-level endpoint problem before any network activity.
 * @param baseURL - the configured value that failed validation.
 * @returns the provider failure naming the settings field.
 */
function invalidBaseURLError(baseURL) {
	return new WebError(`Serper web search is configured with a "baseURL" that is not an HTTP(S) URL: ${JSON.stringify(baseURL)}. Guide the user to set the "baseURL" field of the web-search-serper config to Serper's endpoint (default https://google.serper.dev).`, "WEB_PROVIDER_ERROR");
}
/**
 * Run one credential resolver under the search's cancellation signal. An already-cancelled
 * search never starts the resolver.
 * @param resolve - the resolver; a synchronous throw is mapped like a rejection.
 * @param signal - abort signal for the surrounding search.
 * @returns the resolved credential, or undefined when the resolver supplied none.
 * @throws {@link WebError} `WEB_ABORTED` on cancellation, `WEB_PROVIDER_ERROR` when the resolver fails.
 */
async function resolveCredential(resolve, signal) {
	throwIfSearchAborted(signal);
	try {
		return await abortable(resolve(), signal);
	} catch (error) {
		if (signal?.aborted === true || isAbortError(error)) throw searchAborted(signal, error);
		throw new WebError(`Serper web search credential resolution failed: ${String(error)}`, "WEB_PROVIDER_ERROR", { cause: error });
	}
}
/**
 * Race a same-process asynchronous preflight against caller cancellation. The attached
 * settlement handlers keep observing an uncooperative operation after abort so a later
 * rejection cannot become unhandled.
 */
function abortable(operation, signal) {
	if (signal === void 0) return operation;
	if (signal.aborted) return Promise.reject(searchAborted(signal));
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			reject(searchAborted(signal));
		};
		signal.addEventListener("abort", onAbort, { once: true });
		operation.then((value) => {
			signal.removeEventListener("abort", onAbort);
			resolve(value);
		}, (error) => {
			signal.removeEventListener("abort", onAbort);
			reject(new Error(String(error).replace(/^Error: /u, ""), { cause: error }));
		});
	});
}
/** Throw the provider's stable cancellation error when the caller already aborted. */
function throwIfSearchAborted(signal) {
	if (signal?.aborted === true) throw searchAborted(signal);
}
/** Build the provider's stable cancellation error while retaining the caller's reason. */
function searchAborted(signal, fallback) {
	return new WebError("Serper web search aborted", "WEB_ABORTED", { cause: signal?.aborted === true ? signal.reason : fallback });
}
/** True for a fetch/`AbortSignal` abort, surfaced as `WEB_ABORTED`. */
function isAbortError(error) {
	return error instanceof DOMException && error.name === "AbortError";
}
//#endregion
//#region account.js
/**
 * Declare one direct Remote method without decorator syntax: this runtime has
 * V8 decorators switched off, so `@Remote(…)` is a hard SyntaxError here (the
 * same workaround dsh-tool-session-delete ships).
 * @param {object} Proto - Class carrying the method.
 * @param {string} method - Method name, which is also the wire export name.
 * @returns {void}
 */
function declareRemote(Proto, method) {
	const initializers = [];
	Remote(method)(void 0, {
		name: method,
		"static": false,
		private: false,
		addInitializer(initializer) {
			initializers.push(initializer);
		}
	});
	if (initializers.length !== 1) {
		throw new Error(`web-search-serper: cannot declare Remote method '${method}'`);
	}
	initializers[0].call(Object.create(Proto.prototype));
}

/**
 * Ask Serper for the account's remaining credit balance. The `/account` endpoint
 * costs no credits, so the settings page can call it freely; it shares the
 * search credential chain and endpoint validation with `search()`.
 * @param options - Authentication sources and settings for this call.
 * @param fetchImpl - the transport to dispatch through.
 * @returns the balance and, when Serper reports it, the rate limit.
 * @throws {@link WebError} with the search vocabulary: `WEB_PROVIDER_CREDENTIAL_MISSING`
 *   without a key, `WEB_PROVIDER_ERROR` on transport, HTTP, or shape failures.
 */
async function fetchSerperAccount(options, fetchImpl) {
	const base = httpBaseURL(options.baseURL);
	if (base === void 0) throw invalidBaseURLError(options.baseURL);
	const apiKey = await resolveSerperApiKey(options, void 0);
	const endpoint = `${base.href.replace(/\/+$/u, "")}/account`;
	let response;
	try {
		response = await fetchImpl(endpoint, {
			method: "POST",
			redirect: "error",
			headers: {
				"X-API-KEY": apiKey,
				"content-type": "application/json",
				"accept": "application/json",
				"user-agent": USER_AGENT
			},
			body: "{}"
		});
	} catch (error) {
		throw searchEndpointError(endpoint, `Serper account request failed: ${String(error)}`, error);
	}
	if (!response.ok) {
		const status = response.status;
		let message = `Serper API error (HTTP ${status})`;
		try {
			const parsed = await response.json();
			if (isRecord(parsed)) {
				const detail = typeof parsed.error === "string" ? parsed.error : isRecord(parsed.error) ? parsed.error.message : parsed.message;
				if (typeof detail === "string" && detail.length > 0) message += `: ${detail}`;
			}
		} catch (_unparseable) {
			// A non-JSON error body keeps the status-line message.
		}
		if (status === 401 || status === 403) throw serperKeyRejectedError(message);
		if (status === 429) throw serperCreditError(message);
		throw searchEndpointError(endpoint, message);
	}
	let payload;
	try {
		payload = await response.json();
	} catch (_unparseable) {
		throw invalidResponse();
	}
	if (!isRecord(payload) || !Number.isFinite(payload.balance)) throw invalidResponse();
	return {
		balance: payload.balance,
		...Number.isFinite(payload.rateLimit) ? { rateLimit: payload.rateLimit } : {}
	};
}

/** Map the seam's WebError codes onto stable RPC refusal codes for the browser. */
function accountRpcCode(code) {
	return code === "WEB_PROVIDER_CREDENTIAL_MISSING" ? "serper/credential-missing" : "serper/provider-error";
}

/**
 * The account RPC surface the settings page calls: one free `/account` request
 * reporting the remaining Serper credits. The Gateway auto-claims the
 * `serperAccount/account` endpoint while this service is live, and the browser
 * reaches it over the ordinary `/api` RPC channel as the owner principal.
 */
var SerperAccountService = class extends TypertRemoteService {
	resolveOptions;
	fetchImpl;
	/**
	* @param ctx - owning Cordis Context; the Service base registers `serperAccount`.
	* @param resolveOptions - settings and credential sources, read once per call.
	* @param fetchImpl - the transport, substitutable in tests.
	*/
	constructor(ctx, resolveOptions, fetchImpl = fetch) {
		super(ctx, "serperAccount");
		this.resolveOptions = resolveOptions;
		this.fetchImpl = fetchImpl;
	}
	/**
	* Report the account's remaining credits and rate limit.
	* @returns the balance facts the settings page renders.
	* @throws RemoteError `serper/credential-missing` or `serper/provider-error`.
	*/
	async account() {
		try {
			return await fetchSerperAccount(this.resolveOptions(), this.fetchImpl);
		} catch (error) {
			if (error instanceof WebError) throw new RemoteError(accountRpcCode(error.code), error.message, { code: error.code });
			throw error;
		}
	}
};
declareRemote(SerperAccountService, "account");
//#endregion
//#region index.js
/** Cordis plugin name used by loader diagnostics. */
const name = "web-search-serper";
/** The web seam this provider registers into. */
const inject = ["web"];
const Config = z.object({
	apiKey: z.string().role("secret").volatile(),
	apiKeyEnv: z.string().role("credential-ref").default("SERPER_API_KEY").volatile(),
	baseURL: z.string().default(SERPER_DEFAULT_BASE_URL).volatile(),
	num: z.number().step(1).min(1).max(100).default(SERPER_DEFAULT_NUM).volatile(),
	gl: z.string().volatile(),
	hl: z.string().volatile()
});
/**
 * Register the Serper search provider with `ctx.web`. Every field is volatile, so the settings
 * section is re-read once per operation and a change applies to the next search without
 * remounting; registration is effect-scoped to this plugin's fiber, so the seam unregisters the
 * provider on dispose and no manual cleanup is needed. The registered `ready` ignores the
 * provider route the seam asks about, because Serper auth never depends on the model route.
 * @param ctx - plugin context owning the registration.
 * @param config - live settings, read once per operation.
 */
function apply(ctx, config) {
	const keyConfig = () => ({
		apiKey: config.apiKey.get(),
		apiKeyEnv: config.apiKeyEnv.get()
	});
	const provider = new SerperSearchProvider(() => ({
		...resolveSerperCredential(ctx, keyConfig()),
		baseURL: config.baseURL.get(),
		num: config.num.get(),
		gl: config.gl.get(),
		hl: config.hl.get()
	}));
	ctx.web.registerSearchProvider({
		id: provider.id,
		title: SERPER_PROVIDER_TITLE,
		description: SERPER_PROVIDER_DESCRIPTION,
		available: () => provider.available(),
		ready: () => serperCredentialReady(ctx, keyConfig()),
		search: (request, signal) => provider.search(request, signal)
	});
	// The settings page's budget button reaches this over /api RPC; the Service
	// base registers it with this plugin's fiber, so it unloads with the plugin.
	new SerperAccountService(ctx, () => ({
		...resolveSerperCredential(ctx, keyConfig()),
		baseURL: config.baseURL.get()
	}));
}
//#endregion
export { Config, SERPER_DEFAULT_BASE_URL, SERPER_DEFAULT_NUM, SERPER_PROVIDER_DESCRIPTION, SERPER_PROVIDER_TITLE, SERPER_SEARCH_PROVIDER_ID, SerperAccountService, SerperSearchProvider, apply, fetchSerperAccount, inject, mapSerperResponse, name, resolveSerperCredential, serperCredentialReady };
