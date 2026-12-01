// mapSerperResponse is a pure projection from untrusted Serper JSON to the web service's
// search result; these tests pin its filtering, dedup, date, and answer-text behavior.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapSerperResponse } from "../index.js";
import { assertWebError } from "./helpers.mjs";

test("maps a full organic payload with answer box", () => {
	const result = mapSerperResponse({
		searchParameters: { q: "serper.dev", num: 10 },
		organic: [
			{ position: 1, title: "First", link: "https://a.example/1", snippet: "Snippet A", date: "3 days ago" },
			{ position: 2, title: "Second", link: "https://b.example/2", snippet: "Snippet B", date: "2024-02-20T12:34:56Z" },
			{ position: 3, link: "https://a.example/1", title: "Duplicate of first" },
			{ position: 4, title: "No link" },
			"not a record",
			null,
			{ position: 5, link: "https://c.example/3" }
		],
		answerBox: { answer: "42", snippet: "box snippet", title: "Query" },
		peopleAlsoAsk: [],
		relatedSearches: [],
		credits: 1
	});
	assert.deepEqual(result.sources, [
		// "3 days ago" is relative and carries no anchor instant, so publishedAt is dropped.
		{ url: "https://a.example/1", title: "First", snippet: "Snippet A" },
		{ url: "https://b.example/2", title: "Second", snippet: "Snippet B", publishedAt: "2024-02-20T12:34:56.000Z" },
		// No title or snippet strings: only the citable URL survives.
		{ url: "https://c.example/3" }
	]);
	assert.equal(result.content, "42");
	assert.equal(result.truncated, false);
});

test("missing organic is a successful empty search", () => {
	const result = mapSerperResponse({ searchParameters: { q: "x" }, credits: 1 });
	assert.deepEqual(result, { sources: [], truncated: false });
	assert.equal("content" in result, false);
});

test("empty organic is a successful empty search", () => {
	const result = mapSerperResponse({ organic: [] });
	assert.deepEqual(result, { sources: [], truncated: false });
});

test("drops relative dates instead of guessing a timestamp", () => {
	const result = mapSerperResponse({ organic: [{ link: "https://a.example/1", date: "3 days ago" }] });
	assert.deepEqual(result.sources, [{ url: "https://a.example/1" }]);
});

test("converts an absolute date to an ISO timestamp", () => {
	const result = mapSerperResponse({ organic: [{ link: "https://a.example/1", date: "2024-03-05" }] });
	assert.equal(result.sources[0].publishedAt, "2024-03-05T00:00:00.000Z");
});

test("deduplicates URLs keeping the first occurrence", () => {
	const result = mapSerperResponse({
		organic: [
			{ link: "https://a.example/1", title: "First hit" },
			{ link: "https://a.example/1", title: "Same URL again" },
			{ link: "https://b.example/2", title: "Second hit" }
		]
	});
	assert.deepEqual(result.sources, [
		{ url: "https://a.example/1", title: "First hit" },
		{ url: "https://b.example/2", title: "Second hit" }
	]);
});

test("content falls back from answerBox.answer to answerBox.snippet", () => {
	const result = mapSerperResponse({ organic: [], answerBox: { snippet: "box snippet" } });
	assert.equal(result.content, "box snippet");
});

test("content falls back to the knowledge graph description", () => {
	const result = mapSerperResponse({ organic: [], knowledgeGraph: { description: "graph description" } });
	assert.equal(result.content, "graph description");
});

test("content is omitted when no answer text is present", () => {
	const result = mapSerperResponse({ organic: [{ link: "https://a.example/1" }], answerBox: {}, knowledgeGraph: {} });
	assert.equal("content" in result, false);
});

test("non-record answer boxes are ignored rather than failing", () => {
	const result = mapSerperResponse({ organic: [], answerBox: "junk", knowledgeGraph: 7 });
	assert.equal("content" in result, false);
});

test("rejects payloads that are not response objects", async () => {
	await assertWebError(Promise.resolve().then(() => mapSerperResponse(null)), "WEB_PROVIDER_ERROR", "Serper returned an invalid response body");
	await assertWebError(Promise.resolve().then(() => mapSerperResponse("nope")), "WEB_PROVIDER_ERROR", "Serper returned an invalid response body");
	await assertWebError(Promise.resolve().then(() => mapSerperResponse([1, 2])), "WEB_PROVIDER_ERROR", "Serper returned an invalid response body");
});

test("rejects a non-array organic field", async () => {
	await assertWebError(Promise.resolve().then(() => mapSerperResponse({ organic: "no" })), "WEB_PROVIDER_ERROR", "Serper returned an invalid response body");
});
