// SPDX-License-Identifier: GPL-2.0-or-later
// check-bare-cites.test.js — pins the bare-cite attribution gate.
//
// The r2162 finding was nine bare `:NNNN` spans in one file pointing at the wrong lines, invisible
// to `check-oracle-cites` because it requires a `File.cpp:` prefix. r2163 re-read the whole
// iwd2/Abilities.js family against the oracle and corrected 76 spans — a drift that started at +4
// and ended at −13, exactly the shape a remembered snapshot leaves behind. These cases reproduce
// each shape against a throwaway oracle, plus the two ways a scanner can lie (finding nothing, or
// seeing a comment where there is none).

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
	BARE,
	CEILING,
	commentLines,
	FLOOR,
	fileSuspects,
	indexOracle,
	MENTION,
} from "./check-bare-cites.mjs";

/** A throwaway oracle: `{ "core/Game.cpp": ["one", "two"] }` writes a two-line file. */
function fixture(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-bare-cites-"));
	for (const [rel, lines] of Object.entries(files)) {
		const path = join(root, rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, lines.join("\n"));
	}
	return {
		root,
		index: indexOracle(root),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

test("a bare span inside a named file's range is attributed, not flagged", () => {
	const { index, cleanup } = fixture({ "core/Store.cpp": ["a", "b", "c", "d"] });
	try {
		const text = "// AcceptableItemType (Store.cpp:1) — the SHOP_ID test (:3)\n";
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("a bare span past the last line is an overrun (the InterfaceConfig.js :175-for-:179 shape)", () => {
	const { index, cleanup } = fixture({
		"core/InterfaceConfig.cpp": Array.from({ length: 20 }, (_, i) => `l${i}`),
	});
	try {
		const flagged = fileSuspects("// InterfaceConfig.cpp — MaxPartySize is clamped (:24)\n", index);
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].kind, "overrun");
		assert.match(flagged[0].cite, /InterfaceConfig\.cpp:24/);
	} finally {
		cleanup();
	}
});

test("a bare span that lands on a blank line is flagged (the iwd2/Abilities.py :32-for-:28 shape)", () => {
	const { index, cleanup } = fixture({
		"Abilities.py": ["def CalcLimits():", "\tpc = GemRB.X()", ""],
	});
	try {
		const flagged = fileSuspects("// Abilities.py — the selected PC (:3)\n", index);
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].kind, "blank");
	} finally {
		cleanup();
	}
});

test("a range is checked by its end, and may span blank lines", () => {
	const { index, cleanup } = fixture({ "Abilities.py": ["one", "", "three"] });
	try {
		assert.deepEqual(fileSuspects("// Abilities.py — the two-step clamp (:1–2)\n", index), []);
		const flagged = fileSuspects("// Abilities.py — the two-step clamp (:2–4)\n", index);
		assert.equal(flagged.length, 1);
		assert.equal(flagged[0].kind, "overrun");
	} finally {
		cleanup();
	}
});

test("the file's header names the module's source, so later bare spans resolve through it", () => {
	const { index, cleanup } = fixture({
		"GUIScripts/iwd2/Abilities.py": Array.from({ length: 9 }, (_, i) => `l${i}`),
	});
	try {
		const text =
			"// GemRB port: GUIScripts/iwd2/Abilities.py — the ability window.\n\nconst x = 1; // :7\n";
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("every file named in the same comment run may satisfy the span", () => {
	const { index, cleanup } = fixture({
		"GUIOPT.py": Array.from({ length: 600 }, (_, i) => `l${i}`),
		"GUIOPTControls.py": ["x"],
	});
	try {
		// The span belongs to GUIOPT.py even though the nearest mention is GUIOPTControls.py.
		const text = "// per GUIOPT.py's LoadWindow (:214), the helper reads GUIOPTControls.py\n";
		assert.deepEqual(fileSuspects(text, index), []);
	} finally {
		cleanup();
	}
});

test("a span with no oracle file named anywhere is left alone (not invented into a defect)", () => {
	const { index, cleanup } = fixture({ "core/Store.cpp": ["a"] });
	try {
		assert.deepEqual(fileSuspects("// the engine's own rule (:12)\n", index), []);
	} finally {
		cleanup();
	}
});

test("a `//` inside a string is not a comment (no invented cites)", () => {
	const lines = commentLines('const url = "http://x/y"; // real (:3)\nconst n = 2;');
	assert.deepEqual(lines, [" real (:3)", ""]);
	assert.equal("const a = 1;".match(BARE), null, "a length index is not a cite");
});

test("MENTION reads the file name and BARE ignores the file-qualified form", () => {
	assert.deepEqual(
		[..."LoadEncoding (Interface.cpp:1620)".matchAll(MENTION)].map((m) => m[1]),
		["Interface.cpp"],
	);
	assert.deepEqual(
		[..."Interface.cpp:1620".matchAll(BARE)],
		[],
		"a named cite is not also a bare one",
	);
	assert.deepEqual(
		[..."the clamp (:179)".matchAll(BARE)].map((m) => m[1]),
		["179"],
	);
});

test("a five-digit span is read whole, not truncated to four (the :11494–11497 shape)", () => {
	const spans = [..."only As<Actor>(checker) gets it (:11494–11497)".matchAll(BARE)].map((m) => [
		m[1],
		m[2],
	]);
	assert.deepEqual(spans, [["11494", "11497"]]);
});

test("a format spec is not a cite (the `0x{:4X}` shape)", () => {
	assert.deepEqual([...'fmt::format("0x{:4X}", id)'.matchAll(BARE)], []);
	assert.deepEqual([...'printf("%d items in {:04d}")'.matchAll(BARE)], []);
});

test("the ratchet's numbers are the measured ones, and the floor is not vacuous", () => {
	assert.equal(CEILING, 44, "ceiling must be lowered as families are fixed, never raised");
	assert.ok(FLOOR > 5000, "the floor guards against a scanner that stops seeing cites");
});
