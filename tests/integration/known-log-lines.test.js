// SPDX-License-Identifier: GPL-2.0-or-later
// r2116 pin: every warning/error a real BG2:EE boot prints is a `known-issues.md` family.
//
// `known-issues.md` says "If a log line matches an entry here, it is accepted — do not re-dig it."
// That promise only holds while the file and the engine agree, and nothing checked that they did:
// a round could add a new WARNING (or lose a documented one) and the doc kept reading as if the boot
// were clean. This test boots the real install, records every warning/error, and requires each to
// match one of the accepted families below. Each family names the doc entry it stands for — the
// second assertion checks the doc still carries it, so the list cannot drift away from the prose.
//
// The logger contract matters here: `logTo` hands a logger `(owner, "{}", message)` for a duck-typed
// double, and `(level, owner, data, "{}", message)` for the structured one. The placeholder is
// skipped when the message is rebuilt, so the patterns match what a player sees.
//
// Gated on GRB_TEST_EE like every real-data suite; it boots to the campaign template, not a map, so
// it stays under a second and never touches the save path.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");
const DOC = new URL("../../docs/engine/verification/known-issues.md", import.meta.url);

/**
 * The accepted families a campaign-template boot may print, each with the `known-issues.md` text
 * that documents it (`null` = the doc lists it by a different spelling, checked below by hand).
 */
const ACCEPTED = [
	{ match: /ResolveCase failed for/u, doc: "ResolveCase failed" },
	{ match: /DirExists failed for/u, doc: "DirExists failed" },
	{ match: /Invalid path given: /u, doc: "Invalid path given" },
	{ match: /No Audio Driver Available/u, doc: "No Audio Driver Available" },
	{ match: /No Video Driver Available/u, doc: "No Video Driver Available" },
	{ match: /Couldn't find PRO '/u, doc: "Couldn't find PRO" },
	{ match: /Bad signature \(/u, doc: "Bad signature" },
	{ match: /Couldn't assign function to action: /u, doc: "Couldn't assign function" },
	{ match: /Couldn't assign function to override action: /u, doc: "Couldn't assign function" },
	// r2126 (PARTY-AI-ACTIONS-2): an id the table leaves unbound is answered by the instant-flag and
	// actsleep passes with one line each; documented in the same known-issues row as the assignment
	// failures, which is where the unbound name comes from.
	{
		match: /(?:instant|actsleep) action \d+ \(.*\) doesn't exist, ignoring/u,
		doc: "doesn't exist, ignoring",
	},
	{ match: /Ignoring key /u, doc: "Ignoring key" },
];

/** Rebuild a log line from the logger's arguments, dropping the `"{}"` placeholder. */
function messageOf(args) {
	return args
		.filter((arg) => arg !== "{}")
		.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg)))
		.join(" ")
		.replace(/\s+/gu, " ")
		.trim();
}

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("@gemrb-js/engine/boot.js");
	const seen = [];
	const record =
		(level) =>
		(...args) =>
			seen.push({ level, text: messageOf(args) });
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: record("warning"),
			error: record("error"),
			message: () => {},
			debug() {},
			once() {},
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	await engine.loadCampaignTemplate();
	return seen;
}

test("every warning and error a real boot prints is a documented family", { skip }, async () => {
	const seen = await boot();
	const bad = seen.filter((line) => line.level === "warning" || line.level === "error");
	// A boot that logged nothing would pass vacuously; a real BG2:EE campaign load prints this many.
	assert.ok(bad.length >= 20, `the boot printed its warnings (${bad.length})`);
	const unknown = bad.filter((line) => !ACCEPTED.some((family) => family.match.test(line.text)));
	assert.deepEqual(
		unknown.map((line) => `${line.level}: ${line.text}`),
		[],
		"an undocumented log line — audit it against the oracle and add it to known-issues.md (then here)",
	);
	// Nothing accepted may be *missing*: a family the boot no longer prints is a stale doc row.
	const printed = new Set(bad.map((line) => line.text));
	const absent = ACCEPTED.filter((family) => ![...printed].some((text) => family.match.test(text)));
	assert.deepEqual(
		absent.map((family) => family.doc),
		[],
		"a documented family no longer appears — the code was fixed (drop the row) or the data changed",
	);
});

test("each accepted family still has its known-issues.md entry", () => {
	const doc = readFileSync(DOC, "utf8");
	for (const family of ACCEPTED) {
		assert.ok(doc.includes(family.doc), `known-issues.md still documents "${family.doc}"`);
	}
});
