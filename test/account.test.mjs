import assert from "node:assert/strict";
import { test } from "node:test";
import { WebError } from "@deepseek-ai/dsh-web";
import { fetchSerperAccount, SERPER_SEARCH_PROVIDER_ID } from "../index.js";
import { assertWebError, capturingFetch, jsonResponse } from "./helpers.mjs";

/** Options snapshot for one account call, with test overrides. */
function withOptions(overrides = {}) {
	return {
		apiKey: undefined,
		apiKeyEnv: "SERPER_API_KEY",
		baseURL: "https://google.serper.dev",
		num: 10,
		...overrides
	};
}

test("account reports the balance and rate limit of a successful response", async () => {
	const { fetchImpl, calls } = capturingFetch(() => jsonResponse(200, { balance: 2144, rateLimit: 5 }));
	const result = await fetchSerperAccount(withOptions({ apiKey: "key" }), fetchImpl);
	assert.deepEqual(result, { balance: 2144, rateLimit: 5 });
	assert.equal(calls.length, 1);
	assert.equal(calls[0].endpoint, "https://google.serper.dev/account");
	assert.equal(calls[0].init.method, "POST");
	assert.equal(calls[0].init.headers["X-API-KEY"], "key");
	assert.equal(calls[0].init.redirect, "error");
});

test("account omits the rate limit when Serper does not report one", async () => {
	const fetchImpl = async () => jsonResponse(200, { balance: 42 });
	const result = await fetchSerperAccount(withOptions({ apiKey: "key" }), fetchImpl);
	assert.deepEqual(result, { balance: 42 });
});

test("account without a credential fails with the credential-missing code", async () => {
	await assertWebError(
		fetchSerperAccount(withOptions({}), async () => { throw new Error("must not dispatch"); }),
		"WEB_PROVIDER_CREDENTIAL_MISSING"
	);
});

test("account with an unusable baseURL names the settings field", async () => {
	await assertWebError(
		fetchSerperAccount(withOptions({ apiKey: "key", baseURL: "ftp://google.serper.dev" }), async () => { throw new Error("must not dispatch"); }),
		"WEB_PROVIDER_ERROR", "baseURL"
	);
});

test("account maps a rejected key to key-rejected guidance", async () => {
	const fetchImpl = async () => jsonResponse(403, { message: "Invalid API key" });
	await assertWebError(
		fetchSerperAccount(withOptions({ apiKey: "wrong" }), fetchImpl),
		"WEB_PROVIDER_ERROR", "rejected the API key"
	);
});

test("account maps exhaustion to the credits guidance", async () => {
	const fetchImpl = async () => jsonResponse(429, { message: "Rate limited" });
	await assertWebError(
		fetchSerperAccount(withOptions({ apiKey: "key" }), fetchImpl),
		"WEB_PROVIDER_ERROR", "credit balance"
	);
});

test("account tolerates a non-JSON error body", async () => {
	const fetchImpl = async () => jsonResponse(502, () => { throw new Error("not json"); });
	await assertWebError(
		fetchSerperAccount(withOptions({ apiKey: "key" }), fetchImpl),
		"WEB_PROVIDER_ERROR", "HTTP 502"
	);
});

test("account rejects a malformed success payload", async () => {
	const fetchImpl = async () => jsonResponse(200, { credits: 1 });
	await assertWebError(
		fetchSerperAccount(withOptions({ apiKey: "key" }), fetchImpl),
		"WEB_PROVIDER_ERROR", "invalid response body"
	);
});

test("account rejects a non-JSON success payload", async () => {
	const fetchImpl = async () => jsonResponse(200, () => { throw new Error("not json"); });
	await assertWebError(
		fetchSerperAccount(withOptions({ apiKey: "key" }), fetchImpl),
		"WEB_PROVIDER_ERROR", "invalid response body"
	);
});

test("account transport failures name the resolved endpoint", async () => {
	const fetchImpl = async () => { throw new Error("ECONNREFUSED"); };
	await assertWebError(
		fetchSerperAccount(withOptions({ apiKey: "key" }), fetchImpl),
		"WEB_PROVIDER_ERROR", "https://google.serper.dev/account"
	);
});

test("the provider id is unchanged by the account surface", () => {
	assert.equal(SERPER_SEARCH_PROVIDER_ID, "serper");
});
