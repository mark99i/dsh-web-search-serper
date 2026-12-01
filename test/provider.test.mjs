// SerperSearchProvider behavior with an injected transport: request shape, cost cap, credential
// resolution, HTTP status mapping, and cancellation. No test touches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SerperSearchProvider, SERPER_SEARCH_PROVIDER_ID, SERPER_DEFAULT_BASE_URL } from "../index.js";
import { jsonResponse, capturingFetch, assertWebError } from "./helpers.mjs";

/** Default options snapshot every test varies a field of. */
const BASE = {
	apiKey: "test-key",
	apiKeyEnv: "SERPER_API_KEY",
	baseURL: SERPER_DEFAULT_BASE_URL,
	num: 10
};

/**
 * Build a provider over one frozen options snapshot and a fake transport.
 * @param options - the settings and auth sources for every call.
 * @param fetchImpl - the injected transport.
 * @returns the provider under test.
 */
function providerWith(options, fetchImpl) {
	return new SerperSearchProvider(() => ({ ...options }), fetchImpl);
}

test("exports the stable provider identity", () => {
	assert.equal(SERPER_SEARCH_PROVIDER_ID, "serper");
	assert.equal(SERPER_DEFAULT_BASE_URL, "https://google.serper.dev");
	assert.equal(new SerperSearchProvider(() => ({})).id, "serper");
});

test("sends the documented request shape", async () => {
	const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { organic: [] }));
	const signal = new AbortController().signal;
	const result = await providerWith(BASE, fetchImpl).search({ query: "serper.dev pricing", maxResults: 5 }, signal);
	assert.deepEqual(result, { sources: [], truncated: false });
	assert.equal(calls.length, 1);
	assert.equal(calls[0].endpoint, "https://google.serper.dev/search");
	assert.equal(calls[0].init.method, "POST");
	assert.equal(calls[0].init.redirect, "error");
	assert.equal(calls[0].init.signal, signal);
	assert.deepEqual(calls[0].init.headers, {
		"X-API-KEY": "test-key",
		"content-type": "application/json",
		"accept": "application/json",
		"user-agent": "deepseek-harness/0.0.1"
	});
	assert.deepEqual(JSON.parse(calls[0].init.body), { q: "serper.dev pricing", num: 5 });
});

test("caps num at the request's maxResults to avoid paying for unused rows", async () => {
	for (const [configNum, maxResults, expected] of [[10, 3, 3], [10, 50, 10], [10, undefined, 10], [1, undefined, 1], [100, 20, 20]]) {
		const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { organic: [] }));
		await providerWith({ ...BASE, num: configNum }, fetchImpl).search({ query: "q", ...maxResults === undefined ? {} : { maxResults } });
		assert.equal(JSON.parse(calls[0].init.body).num, expected, `num(${configNum}, ${maxResults}) should ask for ${expected}`);
	}
});

test("passes gl and hl only when set", async () => {
	const withLocale = capturingFetch(() => jsonResponse(200, { organic: [] }));
	await providerWith({ ...BASE, gl: "us", hl: "en" }, withLocale.fetchImpl).search({ query: "q" });
	assert.deepEqual(JSON.parse(withLocale.calls[0].init.body), { q: "q", num: 10, gl: "us", hl: "en" });
	const withoutLocale = capturingFetch(() => jsonResponse(200, { organic: [] }));
	await providerWith({ ...BASE, gl: "", hl: "" }, withoutLocale.fetchImpl).search({ query: "q" });
	assert.deepEqual(JSON.parse(withoutLocale.calls[0].init.body), { q: "q", num: 10 });
});

test("strips a trailing slash from the configured base URL", async () => {
	const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { organic: [] }));
	await providerWith({ ...BASE, baseURL: "https://google.serper.dev/" }, fetchImpl).search({ query: "q" });
	assert.equal(calls[0].endpoint, "https://google.serper.dev/search");
});

test("sends the credential the resolver yields when no literal key is set", async () => {
	const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { organic: [] }));
	await providerWith({ ...BASE, apiKey: void 0, resolveApiKey: async () => "resolved-key" }, fetchImpl).search({ query: "q" });
	assert.equal(calls[0].init.headers["X-API-KEY"], "resolved-key");
});

test("rejects with actionable guidance when no credential source yields a key", async () => {
	const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { organic: [] }));
	await assertWebError(
		providerWith({ ...BASE, apiKey: void 0, resolveApiKey: async () => undefined }, fetchImpl).search({ query: "q" }),
		"WEB_PROVIDER_CREDENTIAL_MISSING",
		"serper.dev",
		"SERPER_API_KEY",
		"web-search-serper"
	);
	assert.equal(calls.length, 0);
});

test("maps a failing credential resolver to a provider error", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(200, { organic: [] }));
	await assertWebError(
		providerWith({ ...BASE, apiKey: void 0, resolveApiKey: async () => {
			throw new Error("store down");
		} }, fetchImpl).search({ query: "q" }),
		"WEB_PROVIDER_ERROR",
		"credential resolution failed"
	);
});

test("reports an invalid baseURL settings value before any dispatch", async () => {
	for (const baseURL of ["not a url", "ftp://google.serper.dev", ""]) {
		const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { organic: [] }));
		await assertWebError(providerWith({ ...BASE, baseURL }, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", '"baseURL"', "https://google.serper.dev");
		assert.equal(calls.length, 0);
	}
});

test("HTTP 401 says Serper rejected the key and points at the credentials", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(401, { message: "Invalid API key" }));
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "HTTP 401", "Invalid API key", "rejected the API key", "serper.dev");
});

test("HTTP 403 is treated as key rejection too", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(403, {}));
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "rejected the API key");
});

test("HTTP 429 points at the rate limit and credit balance", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(429, {}));
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "HTTP 429", "credit", "serper.dev");
});

test("other HTTP statuses name the endpoint and carry the status", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(500, { error: "boom" }));
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "HTTP 500", "boom", "https://google.serper.dev/search");
});

test("an unparseable error body is tolerated", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(502, () => {
		throw new SyntaxError("Unexpected token");
	}));
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "HTTP 502");
});

test("malformed success JSON is the stable invalid-body error", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(200, () => {
		throw new SyntaxError("Unexpected token");
	}));
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "Serper returned an invalid response body");
});

test("a non-record success payload is the stable invalid-body error", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(200, "nope"));
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "Serper returned an invalid response body");
});

test("a transport failure names the resolved endpoint", async () => {
	const { fetchImpl } = capturingFetch(() => {
		throw new TypeError("fetch failed");
	});
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_PROVIDER_ERROR", "request failed", "https://google.serper.dev/search");
});

test("an already-cancelled search never dispatches", async () => {
	const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { organic: [] }));
	const controller = new AbortController();
	controller.abort();
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }, controller.signal), "WEB_ABORTED");
	assert.equal(calls.length, 0);
});

test("a transport abort surfaces as WEB_ABORTED", async () => {
	const { fetchImpl } = capturingFetch(() => {
		throw new DOMException("The operation was aborted", "AbortError");
	});
	await assertWebError(providerWith(BASE, fetchImpl).search({ query: "q" }), "WEB_ABORTED");
});

test("a successful response is mapped through mapSerperResponse", async () => {
	const { fetchImpl } = capturingFetch(() => jsonResponse(200, {
		organic: [{ title: "Hit", link: "https://a.example/1", snippet: "Snippet" }],
		answerBox: { answer: "42" }
	}));
	const result = await providerWith(BASE, fetchImpl).search({ query: "q" });
	assert.deepEqual(result, {
		content: "42",
		sources: [{ url: "https://a.example/1", title: "Hit", snippet: "Snippet" }],
		truncated: false
	});
});
