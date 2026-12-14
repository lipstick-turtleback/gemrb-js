// SPDX-License-Identifier: GPL-2.0-or-later
// port-filesystem-audit.test.js — pins the matching law `docs/engine/filesystem-audit.md` states.
//
// The page's central claim is a rule: "A GemRB `.cpp` is **ported** when the engine has a `.js` at
// the same relative path (case-insensitive, `.cpp` → `.js`), or else one with the same base name —
// anywhere under `core/` for a core source, and inside `plugins/<Dir>/` for a plugin source."
// `matchCpp` is that rule, and `indexEngine` is the scope it is given. Both are pure, so the cases
// below are synthetic fixtures: no game data, no oracle, no writes (the audit only writes when it is
// the program being run).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { indexEngine, matchCpp } from "./port-filesystem-audit.mjs";

test("the same relative path wins, and answers with the engine's own spelling", () => {
	const idx = indexEngine(["GUI/Button.js", "Button.js"]);
	assert.deepEqual(matchCpp("GUI/Button.cpp", idx), ["GUI/Button.js"]);
	// A `.js` elsewhere with the same stem does not shadow the path match — and the answer is the
	// engine's path, not the input re-spelled: `Core/Widget.cpp` must not report `Core/Widget.js`
	// when the file is `core/widget.js` (a link to a file that does not exist).
	assert.deepEqual(matchCpp("Core/Widget.cpp", indexEngine(["Widget.js", "core/widget.js"])), [
		"core/widget.js",
	]);
});

test("case is irrelevant on both sides of the comparison", () => {
	const idx = indexEngine(["Core/GameScript/gamescript.js"]);
	assert.deepEqual(matchCpp("core/GameScript/GameScript.cpp", idx), [
		"Core/GameScript/gamescript.js",
	]);
	const stemOnly = indexEngine(["core/foliage.js"]);
	assert.deepEqual(matchCpp("core/Foliage.cpp", stemOnly), ["core/foliage.js"]);
});

test("the base-name fallback returns every hit in the index it was given", () => {
	const idx = indexEngine(["a/Shared.js", "b/shared.js"]);
	assert.deepEqual(matchCpp("plugins/Thing/Shared.cpp", idx), ["a/Shared.js", "b/shared.js"]);
});

test("the scope is the index the caller builds, and the audit's plugin scope is one directory", () => {
	// The page's sentence is "inside `plugins/<Dir>/`", and that is the *caller's* job: the loop over
	// plugin sources indexes only `plugins/<Dir>/` before calling `matchCpp`. A stem that exists only
	// in another plugin directory is therefore no match; the same stem inside the directory is.
	const own = indexEngine(["MVEPlayer/MVEPlayer.js"]);
	assert.deepEqual(matchCpp("MVEPlayer/MVEPlayer.cpp", own), ["MVEPlayer/MVEPlayer.js"]);
	assert.equal(matchCpp("MVEPlayer/BIKPlayer.cpp", own), null, "not another directory's module");
	// A whole-core index spans every depth — that asymmetry is the page's too.
	const core = indexEngine(["GUI/Button.js", "Streams/File.js"]);
	assert.deepEqual(matchCpp("Streams/File.cpp", core), ["Streams/File.js"]);
	assert.equal(matchCpp("DataFile.cpp", core), null);
});

test("a source with no counterpart answers null rather than an empty list", () => {
	assert.equal(matchCpp("core/Nowhere.cpp", indexEngine(["core/Other.js"])), null);
	assert.equal(matchCpp("core/Nowhere.cpp", indexEngine([])), null);
});

test("the page's two ported tables obey its own rule, one row per source", () => {
	const page = readFileSync(new URL("../docs/engine/filesystem-audit.md", import.meta.url), "utf8");
	/** Rows of the table under `## <heading>`, as [gemrb, engine] code-span paths. */
	const table = (heading) => {
		const lines = page.split("\n");
		const start = lines.indexOf(`## ${heading}`);
		assert.notEqual(start, -1, `${heading} exists`);
		const rows = [];
		for (let i = start + 1; i < lines.length && !lines[i].startsWith("## "); i++) {
			const m = /^\|\s*`([^`]+)`\s*\|(.*)\|\s*$/u.exec(lines[i]);
			if (m) rows.push([m[1], [...m[2].matchAll(/`([^`]+)`/gu)].map((x) => x[1])]);
		}
		return rows;
	};
	for (const [heading, area] of [
		["Ported core .cpp → engine .js", "core"],
		["Ported plugin .cpp → engine .js", "plugins"],
	]) {
		const rows = table(heading);
		assert.ok(rows.length > 50, `${heading} lists ${rows.length} rows`);
		const seen = new Set();
		for (const [cpp, js] of rows) {
			assert.ok(cpp.startsWith(`${area}/`), `${cpp} is in ${area}/`);
			assert.ok(!seen.has(cpp), `${cpp} is listed once`);
			seen.add(cpp);
			assert.ok(js.length > 0, `${cpp} names its counterpart`);
			for (const engine of js) {
				assert.ok(engine.startsWith(`${area}/`), `${engine} stays in ${area}/`);
				const base = (p) =>
					p
						.split("/")
						.at(-1)
						.replace(/\.(cpp|js)$/u, "")
						.toLowerCase();
				// Same path, or the same base name — the only two ways the audit claims a port.
				const samePath = engine.toLowerCase() === cpp.replace(/\.cpp$/u, ".js").toLowerCase();
				assert.ok(
					samePath || base(engine) === base(cpp),
					`${cpp} → ${engine} is one of the two steps`,
				);
			}
		}
	}
	// Both missed lists are empty, so the page must not explain tags no row carries.
	assert.match(page, /No missed row falls in the deferred categories/u);
	const tagLines = page.split("\n").filter((line) => /🎬|🔊/u.test(line));
	assert.equal(tagLines.length, 1, "the tags appear on one line only");
	assert.match(tagLines[0], /deferred categories/u, "and that line is the sentence naming them");
});
