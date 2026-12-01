// Shared fakes for the provider tests. Nothing here touches the network: every transport is a
// captured closure and every response a plain record exposing just the Response surface the
// provider reads (`ok`, `status`, `json`).
import assert from "node:assert/strict";
import { WebError } from "@deepseek-ai/dsh-web";

/**
 * Build a fake fetch Response carrying a JSON body.
 * @param status - the HTTP status to report.
 * @param payload - the value `json()` resolves with; a function may throw to emulate an
 *   unparseable body.
 * @returns a Response-like record.
 */
export function jsonResponse(status, payload) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => typeof payload === "function" ? payload() : payload
	};
}

/**
 * Build a fetch implementation that records every dispatch and answers from `respond`.
 * @param respond - maps (endpoint, init) to a Response-like record, or throws to emulate a
 *   transport failure.
 * @returns the fake transport and its call log.
 */
export function capturingFetch(respond) {
	const calls = [];
	const fetchImpl = async (endpoint, init) => {
		calls.push({ endpoint, init });
		return await respond(endpoint, init);
	};
	return { fetchImpl, calls };
}

/**
 * Assert that an operation rejects as a WebError with the given code and message fragments.
 * @param promise - the operation expected to fail.
 * @param code - the machine-routable WebError code to require.
 * @param fragments - texts the human-readable message must carry.
 */
export async function assertWebError(promise, code, ...fragments) {
	await assert.rejects(promise, (error) => {
		if (!(error instanceof WebError)) throw new assert.AssertionError({ message: `expected a WebError, got ${error?.constructor?.name}: ${String(error)}` });
		if (error.code !== code) throw new assert.AssertionError({ message: `expected code ${code}, got ${error.code}: ${error.message}` });
		for (const fragment of fragments) if (!error.message.includes(fragment)) throw new assert.AssertionError({ message: `expected message to include ${JSON.stringify(fragment)}, got: ${error.message}` });
		return true;
	});
}
