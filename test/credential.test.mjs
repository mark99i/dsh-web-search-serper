// Credential resolution, availability, the Config schema, and the apply() registration wiring,
// all against fake contexts and a real resolved Config so no test touches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, Config, name, inject, serperCredentialReady, resolveSerperCredential, SerperSearchProvider, SERPER_SEARCH_PROVIDER_ID, SERPER_DEFAULT_BASE_URL, SERPER_DEFAULT_NUM, SERPER_PROVIDER_TITLE, SERPER_PROVIDER_DESCRIPTION } from "../index.js";

/**
 * Build a context exposing exactly the named services, like a minimal cordis Context.
 * @param services - the services `ctx.get` should return, keyed by name.
 * @returns the fake context.
 */
function ctxWith(services) {
	return { get: (serviceName) => services[serviceName] };
}

/** A credential store fake recording the references it is asked about. */
function fakeCredentials({ configured = true, value = "stored-key" } = {}) {
	const described = [];
	const resolvedRefs = [];
	return {
		described,
		resolvedRefs,
		describe: async (ref) => (described.push(ref), { configured }),
		resolve: async (ref) => (resolvedRefs.push(ref), { value })
	};
}

/** A launch environment fake exposing the given variables. */
function fakeLaunchEnvironment(values) {
	return { get: (ref) => Object.hasOwn(values, ref) ? { value: values[ref] } : undefined };
}

test("declares the plugin identity and injection", () => {
	assert.equal(name, "web-search-serper");
	assert.deepEqual(inject, ["web"]);
});

test("the Config schema defaults match the documented values", () => {
	const config = Config({});
	assert.equal(config.apiKey.get(), undefined);
	assert.equal(config.apiKeyEnv.get(), "SERPER_API_KEY");
	assert.equal(config.baseURL.get(), SERPER_DEFAULT_BASE_URL);
	assert.equal(config.num.get(), SERPER_DEFAULT_NUM);
	assert.equal(config.gl.get(), undefined);
	assert.equal(config.hl.get(), undefined);
	const custom = Config({ apiKey: "literal", apiKeyEnv: "MY_SERPER_KEY", num: 25, gl: "de", hl: "de" });
	assert.equal(custom.apiKey.get(), "literal");
	assert.equal(custom.apiKeyEnv.get(), "MY_SERPER_KEY");
	assert.equal(custom.num.get(), 25);
	assert.equal(custom.gl.get(), "de");
	assert.equal(custom.hl.get(), "de");
});

test("available() requires an HTTP(S) base URL", () => {
	const over = (options) => new SerperSearchProvider(() => ({ apiKeyEnv: "SERPER_API_KEY", ...options })).available();
	assert.equal(over({ baseURL: SERPER_DEFAULT_BASE_URL }), true);
	assert.equal(over({ baseURL: "ftp://google.serper.dev" }), false);
	assert.equal(over({ baseURL: "not a url" }), false);
	assert.equal(over({ baseURL: "" }), false);
});

test("available() requires some credential source, by presence only", () => {
	const over = (options) => new SerperSearchProvider(() => ({ baseURL: SERPER_DEFAULT_BASE_URL, ...options })).available();
	assert.equal(over({ apiKey: "literal-key" }), true);
	// A configured reference counts even though its value is never read here.
	assert.equal(over({ apiKeyEnv: "SERPER_API_KEY" }), true);
	assert.equal(over({}), false);
});

test("resolveSerperCredential passes a literal key through", async () => {
	const auth = resolveSerperCredential(ctxWith({}), { apiKey: "literal-key", apiKeyEnv: "SERPER_API_KEY" });
	assert.equal(auth.apiKey, "literal-key");
	assert.equal(auth.apiKeyEnv, "SERPER_API_KEY");
	assert.equal(await auth.resolveApiKey(), undefined);
});

test("resolveSerperCredential resolves through the credential store", async () => {
	const credentials = fakeCredentials({ value: "stored-key" });
	const auth = resolveSerperCredential(ctxWith({ credentials }), { apiKeyEnv: "SERPER_API_KEY" });
	assert.equal(auth.apiKey, undefined);
	assert.equal(await auth.resolveApiKey(), "stored-key");
	assert.deepEqual(credentials.resolvedRefs, ["SERPER_API_KEY"]);
});

test("resolveSerperCredential falls back to the launch environment", async () => {
	const auth = resolveSerperCredential(ctxWith({ launchEnvironment: fakeLaunchEnvironment({ SERPER_API_KEY: "ambient-key" }) }), { apiKeyEnv: "SERPER_API_KEY" });
	assert.equal(await auth.resolveApiKey(), "ambient-key");
	const empty = resolveSerperCredential(ctxWith({ launchEnvironment: fakeLaunchEnvironment({}) }), { apiKeyEnv: "SERPER_API_KEY" });
	assert.equal(await empty.resolveApiKey(), undefined);
});

test("serperCredentialReady answers true for a literal key without consulting any service", async () => {
	const strict = { get() {
		throw new Error("no service should be consulted for a literal key");
	} };
	assert.equal(await serperCredentialReady(strict, { apiKey: "literal-key", apiKeyEnv: "SERPER_API_KEY" }), true);
});

test("serperCredentialReady asks the credential store about the reference", async () => {
	const configured = fakeCredentials({ configured: true });
	assert.equal(await serperCredentialReady(ctxWith({ credentials: configured }), { apiKeyEnv: "SERPER_API_KEY" }), true);
	assert.deepEqual(configured.described, ["SERPER_API_KEY"]);
	const unconfigured = fakeCredentials({ configured: false });
	assert.equal(await serperCredentialReady(ctxWith({ credentials: unconfigured }), { apiKeyEnv: "SERPER_API_KEY" }), false);
});

test("serperCredentialReady answers false when the store read fails", async () => {
	const broken = { describe: async () => {
		throw new Error("store unreadable");
	} };
	assert.equal(await serperCredentialReady(ctxWith({ credentials: broken }), { apiKeyEnv: "SERPER_API_KEY" }), false);
});

test("serperCredentialReady falls back to the launch environment without a store", async () => {
	const withKey = ctxWith({ launchEnvironment: fakeLaunchEnvironment({ SERPER_API_KEY: "ambient-key" }) });
	assert.equal(await serperCredentialReady(withKey, { apiKeyEnv: "SERPER_API_KEY" }), true);
	const withoutKey = ctxWith({ launchEnvironment: fakeLaunchEnvironment({}) });
	assert.equal(await serperCredentialReady(withoutKey, { apiKeyEnv: "SERPER_API_KEY" }), false);
});

test("serperCredentialReady falls back to the inherited process environment", async () => {
	const previous = process.env.SERPER_API_KEY;
	const ctx = ctxWith({});
	try {
		process.env.SERPER_API_KEY = "ambient-key";
		assert.equal(await serperCredentialReady(ctx, { apiKeyEnv: "SERPER_API_KEY" }), true);
		delete process.env.SERPER_API_KEY;
		assert.equal(await serperCredentialReady(ctx, { apiKeyEnv: "SERPER_API_KEY" }), false);
	} finally {
		if (previous === undefined) delete process.env.SERPER_API_KEY;
		else process.env.SERPER_API_KEY = previous;
	}
});

test("apply registers the serper provider over live settings", async () => {
	const registered = [];
	const credentials = fakeCredentials({ configured: false });
	const ctx = {
		get: (serviceName) => serviceName === "credentials" ? credentials : undefined,
		web: { registerSearchProvider: (provider) => registered.push(provider) },
		// The account RPC service registers itself through ctx.reflect.provide; the
		// fake only needs the call to succeed, never the registration.
		reflect: { provide: () => {} }
	};
	apply(ctx, Config({ apiKey: "literal-key" }));
	assert.equal(registered.length, 1);
	const [provider] = registered;
	assert.equal(provider.id, SERPER_SEARCH_PROVIDER_ID);
	assert.equal(provider.title, SERPER_PROVIDER_TITLE);
	assert.deepEqual(provider.description, SERPER_PROVIDER_DESCRIPTION);
	assert.equal(typeof provider.available, "function");
	assert.equal(typeof provider.ready, "function");
	assert.equal(typeof provider.search, "function");
	assert.equal(provider.available(), true);
	// The literal key short-circuits the store, so ready stays true whatever the route.
	assert.equal(await provider.ready("deepseek-official"), true);
	assert.deepEqual(credentials.described, []);
});

test("apply reads the credential store again on every operation", async () => {
	const registered = [];
	// The store's answer flips between the two readiness checks; a stale snapshot would
	// freeze the first answer, while the volatile read picks the change up on the next call.
	let configured = false;
	const credentials = {
		describe: async () => ({ configured }),
		resolve: async () => ({ value: "stored-key" })
	};
	const ctx = {
		get: (serviceName) => serviceName === "credentials" ? credentials : undefined,
		web: { registerSearchProvider: (provider) => registered.push(provider) },
		// The account RPC service registers itself through ctx.reflect.provide; the
		// fake only needs the call to succeed, never the registration.
		reflect: { provide: () => {} }
	};
	apply(ctx, Config({}));
	const [provider] = registered;
	assert.equal(await provider.ready(), false);
	configured = true;
	assert.equal(await provider.ready("deepseek-official"), true);
});
