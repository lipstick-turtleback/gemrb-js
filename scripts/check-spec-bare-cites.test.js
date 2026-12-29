// SPDX-License-Identifier: GPL-2.0-or-later
// check-spec-bare-cites.test.js — pins the spec bare-cite attribution gate.
//
// The hole this gate closes: `check-spec-cites.mjs` resolves only cites that name their file
// (`Map.cpp:472`), and `check-bare-cites.mjs` scans only `packages/engine/src`. The specs wrote
// 1 187 bare `:NNNN` spans with no gate at all, and the first measurement found 96 that no
// candidate file could satisfy — 68 past the end of every file named nearby and 28 that landed on
// a blank line, i.e. arithmetic drift, the same failure family r2162 found in code comments.
// These cases reproduce each shape against a throwaway oracle, plus the three ways a markdown
// scanner can lie: inventing a cite out of link syntax, losing one that is glued to a code span,
// and finding nothing at all (the floor).

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import {
	ANNOTATION,
	CEILING,
	FILE_FLOOR,
	FLOOR,
	fileSuspects,
	indexOracle,
	indexPort,
	MENTION,
	mentionKind,
	pageStats,
	phantomNames,
	portAttributed,
	proseLines,
	SPEC_MENTION,
	treeSuspects,
	verdict,
} from "./check-spec-bare-cites.mjs";

/**
 * A throwaway checkout under _tmp_ (rule 16): `{ "core/Map.cpp": ["one", "two"] }`. Port sources
 * join the same index through `indexPort`, exactly as `buildIndex` merges them in the real tree —
 * `indexOracle` only ever sees the oracle's four extensions.
 */
function fixture(files) {
	mkdirSync("_tmp_", { recursive: true });
	const root = mkdtempSync(join("_tmp_", "spec-bare-cites-"));
	for (const [rel, lines] of Object.entries(files)) {
		const path = join(root, rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, lines.join("\n"));
	}
	return {
		root,
		index: indexPort(root, root, indexOracle(root)),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

test("a bare span inside a file named in the same paragraph is attributed, not flagged", () => {
	const { index, cleanup } = fixture({ "core/Map.cpp": ["a", "b", "c", "d", "e"] });
	try {
		const text = "The clamp (`core/Map.cpp` names it) is the third line (:3).\n";
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("a run that names another file keeps the file named before it as a candidate", () => {
	const { index, cleanup } = fixture({
		"core/Interface.cpp": Array.from({ length: 4000 }, (_, i) => `l${i}`),
		"Inventory.h": ["a", "b"],
	});
	try {
		// The item-icons-and-trade.md shape: the heading names Interface.cpp, the list's own
		// parenthetical names Inventory.h, and the span belongs to the former. A reader keeps both;
		// before r2219 the carry was overwritten first and all 11 spans "overran" Inventory.h.
		const text = [
			"## Sanitization",
			"",
			"**SanitizeItem (Interface.cpp:3298–3356)** — makes a slot valid:",
			"",
			"- Clears the flags first (:3305, before any lookup); the steel bit is `Inventory.h:74`.",
			"",
			"## Later",
			"",
			"- The next paragraph still says (:3000).",
			"",
		].join("\n");
		const flagged = fileSuspects(text, index);
		// Only the second span; the first is satisfied by the Interface.cpp the bullet list's own
		// parenthetical briefly overshadowed. And the carry is one name, not a growing set: the last
		// paragraph resolves through Inventory.h, so a span only Interface.cpp could satisfy is not
		// silently excused either.
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].line, 9);
		assert.equal(flagged[0].kind, "overrun");
		assert.match(flagged[0].cite, /^Inventory\.h:3000/);
	} finally {
		cleanup();
	}
});

test("the carry is the last *occurrence* in a run, not the last first-seen name", () => {
	const { index, cleanup } = fixture({
		"plugins/MVEPlayer/MVEPlayer.cpp": Array.from({ length: 400 }, (_, i) => `l${i}`),
		"plugins/MVEPlayer/gstmvedemux.h": Array.from({ length: 30 }, (_, i) => `m${i}`),
	});
	try {
		// The movies.md shape: the sentence opens with `MVEPlayer.cpp`, lists `gstmvedemux.h` after it,
		// and closes by naming `MVEPlayer.cpp` again for the table that follows. A reader takes the
		// last name written before the table; so must the gate (a Set keeps the first-seen order).
		const text = [
			"**MVE** — `MVEPlayer.cpp` (448 lines) plus `gstmvedemux.h` (the GST read macros).",
			"Every span in the table below is `MVEPlayer.cpp`:",
			"",
			"| Law | Where |",
			"| --- | --- |",
			"| `ProcessChunk` reads a chunk | `:203–235` |",
			"",
		].join("\n");
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("the last file named before a paragraph carries into it", () => {
	const { index, cleanup } = fixture({ "core/Map.cpp": ["a", "b", "c", "d"] });
	try {
		const text = "LoadArea lives in core/Map.cpp.\n\nThe tail is the same law (:4).\n";
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("a span past the last line of every candidate is an overrun", () => {
	const { index, cleanup } = fixture({ "core/Map.cpp": ["a", "b", "c"] });
	try {
		const flagged = fileSuspects("Per `core/Map.cpp`, the tail (:3–4).\n", index);
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].kind, "overrun");
		assert.equal(flagged[0].cite, "Map.cpp:3–4");
		assert.match(flagged[0].detail, /max 3/);
	} finally {
		cleanup();
	}
});

test("a span that lands on a blank oracle line is flagged (the `:2837`-for-`:2838` shape)", () => {
	const { index, cleanup } = fixture({ "Actor.cpp": ["int f()", "", "return 1;"] });
	try {
		const flagged = fileSuspects("The haste block starts at `Actor.cpp` (:2).\n", index);
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].kind, "blank");
	} finally {
		cleanup();
	}
});

test("a range is checked by its end, and may span blank lines", () => {
	const { index, cleanup } = fixture({ "Actor.cpp": ["one", "", "three"] });
	try {
		assert.deepEqual(fileSuspects("Actor.cpp covers the gap (:1–3).\n", index), []);
		const flagged = fileSuspects("Actor.cpp covers the gap (:2–4).\n", index);
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].kind, "overrun");
	} finally {
		cleanup();
	}
});

test("a range whose first OR last line is blank is flagged on that edge", () => {
	const { index, cleanup } = fixture({
		"Actor.cpp": ["int f()", "", "return 1;", "}", "", "int g()"],
	});
	try {
		// The block is 1–3; a range that starts on the gap (2) or ends on it (2) is drift.
		const startEdge = fileSuspects("Actor.cpp opens on the gap (:2–3).\n", index);
		assert.equal(startEdge.length, 1);
		assert.equal(startEdge[0].kind, "blank");
		assert.equal(startEdge[0].detail, "edge");
		assert.equal(startEdge[0].cite, "Actor.cpp:2–3");
		const endEdge = fileSuspects("Actor.cpp ends on the gap (:1–2).\n", index);
		assert.equal(endEdge.length, 1);
		assert.equal(endEdge[0].kind, "blank");
		assert.equal(endEdge[0].detail, "edge");
		assert.equal(endEdge[0].cite, "Actor.cpp:1–2");
	} finally {
		cleanup();
	}
});

test("an interior blank line inside a range is not a suspect", () => {
	const { index, cleanup } = fixture({ "Actor.cpp": ["int f()", "", "return 1;"] });
	try {
		// Both edges name real code; the gap at 2 is inside the block the range bounds.
		assert.deepEqual(fileSuspects("Actor.cpp's body (:1–3).\n", index), []);
	} finally {
		cleanup();
	}
});

test("a span with no oracle file named anywhere is not invented into a defect", () => {
	const { index, cleanup } = fixture({ "core/Map.cpp": ["a"] });
	try {
		const text = "The engine's own rule (:12) holds for every caller.\n";
		assert.deepEqual(fileSuspects(text, index), []);
		assert.equal(pageStats(text, index).orphan, 1, "but it is counted, not silently dropped");
	} finally {
		cleanup();
	}
});

test("the page's own named source is its lead, and later prose resolves through it", () => {
	const { index, cleanup } = fixture({
		"core/Interface.cpp": Array.from({ length: 9 }, (_, i) => `l${i}`),
	});
	try {
		// The lead names the oracle; the paragraph after the first `## ` heading names nothing.
		const text = "Oracle: `core/Interface.cpp`.\n\n## Later\n\nThe arm is at (:7).\n";
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("markdown link destinations, autolinks and HTML comments hold no cites", () => {
	const { index, cleanup } = fixture({ "core/Map.cpp": ["a", "b", "c", "d"] });
	try {
		const text = [
			"Notes: [the tail](notes.md#tail) and <https://example.invalid/x> say `core/Map.cpp` (:3).",
			"<!-- Map.cpp:99 is prose about a comment, not a cite (:99) -->",
		].join("\n");
		assert.deepEqual(fileSuspects(text, index), []);
		const masked = proseLines(text);
		assert.doesNotMatch(masked[0], /notes\.md#tail/);
		assert.doesNotMatch(masked[1], /Map\.cpp/);
	} finally {
		cleanup();
	}
});

test("heading text is prose, while its marker and a table's alignment row invent nothing", () => {
	const { index, cleanup } = fixture({ "core/Map.cpp": ["a", "b", "c"] });
	try {
		// 17 live spans sit in headings (`### 3.5 Entrance (:1567, 104 B)`), so headings are scanned;
		// a span there past the end is a real defect, and `|:--|--:|` is not a cite at all.
		const flagged = fileSuspects("Oracle: `Map.cpp`.\n\n### 3.5 Entrance (:4000, 104 B)\n", index);
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].kind, "overrun");
		assert.match(flagged[0].text, /Entrance/);
		assert.deepEqual(
			[...proseLines("| a | b |\n|:---|---:|\n")[1].matchAll(/(?<![A-Za-z0-9_./]):\d/g)],
			[],
		);
	} finally {
		cleanup();
	}
});

test("a number glued to a closed code span is a frame cycle, not an oracle line", () => {
	const { index, cleanup } = fixture({ "core/Orientation.h": ["a", "b"] });
	try {
		const text = "WALK `G11`:0 · READY `G1`:9 · DAMAGE `G13`:27 (per `core/Orientation.h`).\n";
		const page = pageStats(text, index);
		assert.deepEqual(fileSuspects(text, index), []);
		assert.equal(page.spans, 0, "none of the three is a cite");
		assert.equal([...text.matchAll(ANNOTATION)].length, 3);
		// The spaced form is the real cite (`\`SetModal\` :6557`), so it must stay countable.
		assert.equal(
			pageStats("`SetModal` :6557 in `core/Orientation.h` says otherwise.\n", index).spans,
			1,
		);
	} finally {
		cleanup();
	}
});

test("a suspect record carries the page, the line, the span and the reader-facing text", () => {
	const { index, cleanup } = fixture({ "core/Map.cpp": ["a"] });
	try {
		const [flagged] = fileSuspects(
			"para\n\nPer `core/Map.cpp` the tail (:9) is late.\n",
			index,
			"docs/x.md",
		);
		assert.deepEqual(
			{ file: flagged.file, line: flagged.line, cite: flagged.cite },
			{ file: "docs/x.md", line: 3, cite: "Map.cpp:9" },
		);
		assert.match(flagged.text, /the tail \(:9\) is late/);
	} finally {
		cleanup();
	}
});

test("the tree walk finds every page and reports suspects per file", () => {
	const { root, index, cleanup } = fixture({ "core/Map.cpp": ["a", "b", "c"] });
	try {
		mkdirSync(join(root, "docs", "world"), { recursive: true });
		writeFileSync(join(root, "docs", "clean.md"), "Per `core/Map.cpp` this is line two (:2).\n");
		writeFileSync(join(root, "docs", "world", "late.md"), "Per `core/Map.cpp` the tail (:9).\n");
		writeFileSync(join(root, "docs", "notes.txt"), "not a page (:99)\n");
		const { stats, suspects, byFile } = treeSuspects(index, [join(root, "docs")]);
		assert.equal(stats.files, 2, "the .txt file is not a spec page");
		assert.equal(stats.spans, 2);
		assert.equal(suspects.length, 1);
		assert.equal(suspects[0].kind, "overrun");
		assert.match(byFile[0].file, /late\.md$/);
	} finally {
		cleanup();
	}
});

test("the floor guard fires when the scan stops seeing cites (a clean tree cannot be faked)", () => {
	const healthy = verdict({ files: FILE_FLOOR, spans: FLOOR }, 0);
	assert.equal(healthy.failed, false);
	const fewSpans = verdict({ files: FILE_FLOOR, spans: FLOOR - 1 }, 0);
	assert.equal(fewSpans.failed, true);
	assert.match(fewSpans.errors[0], /scanner is broken, not the tree clean/);
	const fewFiles = verdict({ files: FILE_FLOOR - 1, spans: FLOOR * 2 }, 0);
	assert.equal(fewFiles.failed, true);
	assert.match(fewFiles.errors[0], /file\(s\)/);
});

test("the ratchet fails only above the ceiling, and only under --check", () => {
	const stats = { files: FILE_FLOOR, spans: FLOOR };
	assert.equal(verdict(stats, CEILING, { check: true }).failed, false);
	const over = verdict(stats, CEILING + 1, { check: true });
	assert.equal(over.failed, true);
	assert.match(over.errors[0], /exceed the ceiling/);
	assert.equal(
		verdict(stats, CEILING + 1, { check: false }).failed,
		false,
		"a report run never fails",
	);
});

test("the ratchet's numbers are the measured ones, and the floors are not vacuous", () => {
	// Measured on the whole tree after the two attribution fixes and the page pass: 1 142 spans in
	// 92 pages, 0 suspects and 0 orphans. Lowering this is a bug report; raising it needs a page that
	// no visible oracle file can satisfy, which means a wrong cite, not a busy tree.
	assert.equal(CEILING, 0, "the ceiling is the measured remainder, never a guess");
	assert.ok(
		FLOOR > 800 && FLOOR <= 1_109,
		"the span floor guards a scanner that stops seeing cites",
	);
	assert.ok(FILE_FLOOR >= 80, "the file floor guards a walk that stops finding pages");
});

// ---------------------------------------------------------------------------------------------------
// Wave 13: the port's own sources are candidates. A page cites `AmbientMgr.js` as readily as a C++
// file, and `MENTION` (the sibling's law) never saw it — so a `.js` span was judged against whatever
// C++ file happened to be named nearby. These cases pin the repair and, just as importantly, its
// limit: the nearest-mention *reading* is advisory only, because enforcing it raised 55 false
// suspects on the real tree (test files and module mentions alternate with oracle cites).

test("SPEC_MENTION is the sibling's MENTION plus the port's extensions, not a second law", () => {
	const cases = [
		"Map.cpp",
		"Interface.h",
		"skip.py",
		"x.mly",
		"actions.ids",
		"AmbientMgr.js",
		"check-spec-bare-cites.mjs",
	];
	for (const name of cases) {
		const mine = [...`see ${name} here`.matchAll(SPEC_MENTION)].map((m) => m[1]);
		const theirs = [...`see ${name} here`.matchAll(MENTION)].map((m) => m[1]);
		assert.deepEqual(mine, [name], `${name} is visible to the spec gate`);
		// The superset relation: every name the sibling gate sees, this gate sees too.
		assert.deepEqual(mine.slice(0, theirs.length), theirs);
	}
	// And nothing else: a number, a word and a path fragment are not files. A member access such as
	// `picture.Frame.h` does match (the sibling's law takes any `.h`), which is why the phantom
	// advisory filters by extension rather than trusting the regex to mean "a file".
	assert.deepEqual(
		[..."4.5 fps in 2 files".matchAll(SPEC_MENTION)].map((m) => m[1]),
		[],
	);
	assert.deepEqual(
		[..."`picture.Frame.h`".matchAll(SPEC_MENTION)].map((m) => m[1]),
		["picture.Frame.h"],
	);
});

test("a .js file is a candidate and the span is checked against its real length", () => {
	const { index, cleanup } = fixture({
		"plugins/MVEPlayer/MVEPlayer.cpp": Array.from({ length: 900 }, (_, i) => `oracle ${i}`),
		"packages/engine/src/core/Audio/AmbientMgr.js": Array.from(
			{ length: 368 },
			(_, i) => `port ${i}`,
		),
	});
	try {
		// The AmbientMgr shape: the page says the tick is `AmbientMgr.js` … `:337–368`. Before this
		// wave the name was invisible, the span was attributed to the C++ file named above and either
		// "passed" a wrong number or reported an overrun against the wrong file.
		const good = "`tick` is the background ambient driver (`AmbientMgr.js`) at `:337–368`.\n";
		assert.deepEqual(fileSuspects(good, index), []);
		const overrun = "`tick` is the background ambient driver (`AmbientMgr.js`) at `:337–373`.\n";
		const found = fileSuspects(overrun, index);
		assert.equal(found.length, 1);
		assert.equal(found[0].kind, "overrun");
		assert.match(found[0].detail, /max 368/, "the port file's own length, not the C++ file's");
	} finally {
		cleanup();
	}
});

test("the nearest name being a .js file is an advisory, never the verdict", () => {
	const { index, cleanup } = fixture({
		"core/Actors.cpp": Array.from({ length: 9000 }, (_, i) => `oracle ${i}`),
		"packages/engine/src/core/Scriptable/FixtureActor.js": Array.from(
			{ length: 700 },
			(_, i) => `port ${i}`,
		),
	});
	try {
		// `feats.md`'s real shape: the paragraph names the port module and quotes an oracle span whose
		// C++ file was named a paragraph earlier. It fits the oracle, so it is not a defect — and the
		// advisory still shows the reader the nearest-name reading and that it does not fit.
		const text = [
			"**IWD2 only.** The only reader is `CREImporter::GetActorIWD2` (`Actors.cpp:1522–1524`).",
			"",
			"The port keeps the same loop in `packages/engine/src/core/Scriptable/FixtureActor.js`.",
			"",
			"Its second branch is `:8800`.",
		].join("\n");
		assert.deepEqual(fileSuspects(text, index), []);
		const advisory = portAttributed(text, index);
		assert.equal(advisory.length, 1, "the `:8800` after the FixtureActor.js mention");
		assert.equal(advisory[0].cite, "FixtureActor.js:8800");
		assert.deepEqual(advisory[0].fits, [], "advisory: it does not fit the port file");
		assert.equal(advisory[0].max, 700);
	} finally {
		cleanup();
	}
});

test("a .js mention cannot evict the oracle file a following span was written against", () => {
	const { index, cleanup } = fixture({
		"core/Map.cpp": Array.from({ length: 4000 }, (_, i) => `oracle ${i}`),
		"packages/engine-docs/test/presentation/movies.test.js": Array.from(
			{ length: 182 },
			(_, i) => `t ${i}`,
		),
	});
	try {
		// The wave-13 measurement: `map-rendering.md` and `movies.md` name their own test file in one
		// paragraph and quote the oracle in the next. A single carry let the `.js` name evict `Map.cpp`
		// and reported 7 false suspects (max 182 against `Map.cpp:2357`).
		const text = [
			"The law is pinned by `movies.test.js`.",
			"",
			"`Map::DrawArea` (`Map.cpp`) then rasterises the stencil.",
			"",
			"The stencil itself is `:2357–2387`.",
		].join("\n");
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("a named .js file that exists in no index is an advisory, not a missing-file suspect", () => {
	const { index, cleanup } = fixture({
		"core/Map.cpp": ["a", "b", "c"],
		"plugins/FXOpcodes/handlers.js": ["a", "b"],
	});
	try {
		const text = "The switch is `handlers.js`; the alias `doors.js` is older prose (`:2`).";
		// `doors.js` names nothing — but the span resolves against the C++ file, so it is not a defect
		// this gate may claim; the phantom list is what asks a page pass to reword.
		assert.deepEqual(fileSuspects(text, index), []);
		const phantoms = phantomNames(text, index).map((p) => p.name);
		assert.deepEqual(phantoms, ["doors.js"]);
		// A member access is not a file: `MENTION`'s bare `h` extension matches `picture.Frame.h`.
		assert.deepEqual(phantomNames("`picture.Frame.h` and `frame.h`", index), []);
	} finally {
		cleanup();
	}
});

test("mentionKind separates the two halves of the pool by extension alone", () => {
	assert.equal(mentionKind("AmbientMgr.js"), "port");
	assert.equal(mentionKind("packages/engine-docs/test/resources/cre-v1.test.js"), "port");
	assert.equal(mentionKind("check-spec-bare-cites.mjs"), "port");
	assert.equal(mentionKind("Map.cpp"), "oracle");
	assert.equal(mentionKind("Interface.h"), "oracle");
	assert.equal(mentionKind("versions.jsx"), "oracle", "only the two port extensions");
});
