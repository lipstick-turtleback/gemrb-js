// SPDX-License-Identifier: GPL-2.0-or-later
// check-oracle-cites.test.js — pins the W17-S1-04 early-cite gate.
//
// The wave-17 finding was 83 named cites displaced 1-9 lines EARLY: the range still covered the
// right function (or its doc comment), so the mention test accepted it, and the gate reported
// "no stale cites" over 21 137 cites while a quarter of the named ones were approximate. The gate
// now requires a name's cited START to be the definition line, and it stays quiet about a
// capitalized word the oracle file does not define (`SAV`, `INVALID` — prose, not a function).
//
// Each case runs the real script against a throwaway oracle (`--root`), so the pinned behaviour is
// the shipped one, not a copy of its logic.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const SCRIPT = new URL("./check-oracle-cites.mjs", import.meta.url).pathname;

/** A throwaway checkout: `{ "core/Foo.cpp": [...] }` under the oracle root, plus port files. */
function fixture(oracleFiles, portFiles) {
	const root = mkdtempSync(join(tmpdir(), "grb-oracle-cites-"));
	for (const [rel, lines] of Object.entries(oracleFiles)) {
		const path = join(root, "_blobs_/gemrb-master/gemrb", rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, lines.join("\n"));
	}
	for (const [rel, lines] of Object.entries(portFiles)) {
		const path = join(root, "packages/engine/src", rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, lines.join("\n"));
	}
	return {
		root,
		run: (extra = []) =>
			spawnSync(process.execPath, [SCRIPT, "--root", root, ...extra], { encoding: "utf8" }),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

// Clone spans 3-29 and Close 31-34, so a cite starting at 3 is 28 lines early — past the 1-9
// window the early category covers, which is the W19-S1-03 shape.
const LONG = [
	"// the top comment",
	"",
	"void FileStream::Clone()", // 3: definition
	"{",
	...Array.from({ length: 24 }, (_, i) => `\tstep(${i});`), // 4-27
	"\treturn OpenFile(originalfile);", // 28
	"}", // 29
	"",
	"void FileStream::Close()", // 31: definition
	"{",
	"\tstr = FileT();",
	"}", // 34
];
const CLOSE_AT = LONG.indexOf("void FileStream::Close()") + 1;

const FOO = [
	"// the top comment",
	"",
	"DataStream* FileStream::Clone() const noexcept", // 3: definition
	"{",
	"\treturn OpenFile(originalfile);",
	"}",
	"",
	"void FileStream::Close()", // 8: definition
	"{",
	"\tstr = FileT();",
	"}", // 11
	"// Close is declared above", // 12
	"", // 13
];

test("a cite one line above the definition is reported as early", () => {
	const f = fixture({ "core/Foo.cpp": FOO }, { "A.js": ["// Clone (Foo.cpp:2-5)."] });
	try {
		const out = f.run();
		assert.equal(out.status, 1, out.stderr);
		assert.match(out.stderr, /Clone .*starts 1 line\(s\) before its definition at 3/);
		assert.match(out.stderr, /displaced 1-9 lines early/);
	} finally {
		f.cleanup();
	}
});

test("the same cite moved onto its definition line passes", () => {
	const f = fixture({ "core/Foo.cpp": FOO }, { "A.js": ["// Clone (Foo.cpp:3-6)."] });
	try {
		const out = f.run();
		assert.equal(out.status, 0, out.stderr);
		assert.match(out.stdout, /no stale cites/);
	} finally {
		f.cleanup();
	}
});

test("a capitalized word the oracle file does not define is not drift", () => {
	const f = fixture({ "core/Foo.cpp": FOO }, { "A.js": ["// the SAV extractor (Foo.cpp:2)"] });
	try {
		const out = f.run();
		assert.equal(out.status, 0, out.stderr);
	} finally {
		f.cleanup();
	}
});

// W19-S1-03 — `mentions` used to accept a named cite whose range merely CONTAINED the name, so a
// cite beginning in the previous symbol passed: nine `core/` sites were one symbol early and the
// gate still printed "no stale cites". A named cite with a known declaration span must now START
// on it; the range still has to cover the name, which is what makes these cases interesting.
test("a right-range/wrong-start cite is rejected (W19-S1-03)", () => {
	// The range covers Close but starts in Clone; the row names the delta and the declaration.
	const f = fixture(
		{ "core/Foo.cpp": LONG },
		{
			"A.js": [`// Close (Foo.cpp:3-${CLOSE_AT + 3}).`],
		},
	);
	try {
		const out = f.run(["--range-ceiling", "0"]);
		assert.equal(out.status, 1, out.stderr);
		assert.match(
			out.stderr,
			new RegExp(
				`Close \\(Foo\\.cpp:3–${CLOSE_AT + 3}\\) starts ${CLOSE_AT - 3} line\\(s\\) before its declaration at ${CLOSE_AT}`,
			),
			"the row names the delta and the declaration line",
		);
		assert.match(out.stderr, /above the recorded ceiling 0/);
	} finally {
		f.cleanup();
	}
});

test("the same range starting on the declaration passes", () => {
	const f = fixture({ "core/Foo.cpp": FOO }, { "A.js": ["// Close (Foo.cpp:8-11)."] });
	try {
		const out = f.run(["--range-ceiling", "0"]);
		assert.equal(out.status, 0, out.stderr);
		assert.match(out.stdout, /0\/0 start off their declaration/);
	} finally {
		f.cleanup();
	}
});

test("a sub-line pointer inside the declaration is exempt, and counted (wave-19 decision)", () => {
	const f = fixture({ "core/Foo.cpp": FOO }, { "A.js": ["// Close (Foo.cpp:9-10)."] });
	try {
		const out = f.run(["--range-ceiling", "0"]);
		assert.equal(out.status, 0, out.stderr);
		assert.match(
			out.stdout,
			/0\/0 start off their declaration/,
			"the sub-line pointer is not drift",
		);
		assert.match(
			out.stdout,
			/1 point inside one \(exempt sub-line pointers\)/,
			"but it is counted",
		);
	} finally {
		f.cleanup();
	}
});

test("a cite that starts past its declaration is recorded as its own class", () => {
	// line 12 mentions Close, so the range covers the name but begins four lines past the span (8-11)
	const f = fixture({ "core/Foo.cpp": FOO }, { "A.js": ["// Close (Foo.cpp:12-14)."] });
	try {
		const out = f.run(["--range-ceiling", "0"]);
		assert.equal(out.status, 1, out.stderr);
		assert.match(
			out.stderr,
			/Close \(Foo\.cpp:12–14\) starts 4 line\(s\) after its declaration at 8/,
		);
		assert.match(out.stdout, /1\/0 start off their declaration \(0\/0 before it, 1 after it\)/);
	} finally {
		f.cleanup();
	}
});

// CO-3 is closed (r2206): both ceilings are 0, so the tree holds the strict rule. The ceiling
// mechanics stay pinned through the explicit `--range-ceiling` switch, which is also what a future
// reading batch would use while it drives a family down.
test("the backlog is recorded under the ceiling, not silently accepted", () => {
	const f = fixture(
		{ "core/Foo.cpp": LONG },
		{
			"A.js": [`// Close (Foo.cpp:3-${CLOSE_AT + 3}).`],
		},
	);
	try {
		const out = f.run(["--range-ceiling", "1"]);
		assert.equal(out.status, 0, out.stderr);
		assert.match(out.stdout, /1\/1 start off their declaration \(1\/1 before it, 0 after it\)/);
		assert.match(
			out.stderr,
			new RegExp(`starts ${CLOSE_AT - 3} line\\(s\\) before its declaration at ${CLOSE_AT}`),
			"and the row is named",
		);
	} finally {
		f.cleanup();
	}
});

// The two directions are counted against separate ceilings (wave-19 decision): the early class —
// "starts in the symbol above" — has its own ceiling, so the late class shrinking can never buy it
// room. Both are 0 today (CO-3 closed); the switch sets both, and the fixture is one past the early
// ceiling so only the early check can be the one that stops it.
test("the early class carries its own ceiling, so the late class cannot buy it room", () => {
	const cites = Array.from({ length: 212 }, () => `// Close (Foo.cpp:3-${CLOSE_AT + 3}).`);
	const f = fixture({ "core/Foo.cpp": LONG }, { "A.js": cites });
	try {
		const out = f.run(["--range-ceiling", "211"]);
		assert.equal(out.status, 1, out.stdout);
		assert.match(
			out.stdout,
			/212\/211 start off their declaration \(212\/211 before it, 0 after it\)/,
			"the measured numbers are printed before the failure",
		);
		assert.match(
			out.stderr,
			/212 named cite\(s\) start before their declaration span — above the recorded ceiling 211 \(the early class; 212\/211 off-start in total\)/,
			"the early ceiling is the one named",
		);
	} finally {
		f.cleanup();
	}
});

test("a named cite whose name has no declaration span is still not judged", () => {
	const f = fixture({ "core/Foo.cpp": FOO }, { "A.js": ["// PROSE (Foo.cpp:1-10)."] });
	try {
		const out = f.run(["--range-ceiling", "0"]);
		assert.equal(out.status, 0, out.stderr);
	} finally {
		f.cleanup();
	}
});

// CO-3 step 1 (r2205): a cite that lists several names for one range block is prose. The gate used
// to take the last name (`RedrawStoreStealWindow` in `Init/Update/RedrawStoreStealWindow
// (GUISTORE.py:537–630,1603–1641)`) and measure it against the FIRST range, which made 47 correct
// cites look displaced. A name preceded by `/` is counted in the summary instead of judged.
test("a multi-name cite is counted, not measured against one of its ranges", () => {
	const f = fixture(
		{ "core/Foo.cpp": LONG },
		{ "A.js": [`// Clone/Close (Foo.cpp:3-${CLOSE_AT + 3}).`] },
	);
	try {
		const out = f.run();
		assert.equal(out.status, 0, `a name list is not drift: ${out.stderr}`);
		assert.match(
			out.stdout,
			/0\/0 start off their declaration .*1 name a list/,
			"it is counted so the exemption cannot hide a family",
		);
		assert.doesNotMatch(out.stderr, /Close \(Foo\.cpp/, "and it is not listed as drift");
	} finally {
		f.cleanup();
	}
});

// ── CO-3 step 2: the span model (r2206) ──────────────────────────────────────
// Each case is a shape the audit's 324-cite backlog was made of. The fixture that would fail
// WITHOUT the rule is deliberate: a rule that only ever accepts more is indistinguishable from
// turning the check off.

const DECLS = [
	"// the top comment",
	"", // 2
	"class Foo {", // 3
	"public:", // 4
	"\tint Flag = 1;", // 5: a member declaration is a definition (CO-3 2b)
	"};", // 6
	"", // 7
	"int GetThing()", // 8
	"{", // 9
	"\treturn 1;", // 10
	"}", // 11
	"", // 12
	"typedef struct Frame {", // 13: a typedef'd struct too (CO-3 2b)
	"\tint plane[3];", // 14
	"} Frame;", // 15
	"", // 16
	"static PyObject* GemRB_GetThing(PyObject* self, PyObject* args)", // 17
	"{", // 18
	"\treturn nullptr;", // 19
	"}", // 20
	"", // 21
	"Actor* Interface::GetFirstSelectedPC(bool forced)", // 22
	"{", // 23
	"\treturn nullptr;", // 24
	"}", // 25
];

test("a variable or member declaration is the definition its cite names", () => {
	const f = fixture({ "core/Foo.cpp": DECLS }, { "A.js": ["// Flag (Foo.cpp:5)."] });
	try {
		const out = f.run();
		assert.equal(out.status, 0, `a member declaration is a definition: ${out.stderr}`);
		assert.match(out.stdout, /0\/0 start off their declaration/);
	} finally {
		f.cleanup();
	}
});

test("a typedef'd struct declaration is a definition too", () => {
	const f = fixture({ "core/Foo.cpp": DECLS }, { "A.js": ["// Frame (Foo.cpp:13-15)."] });
	try {
		const out = f.run();
		assert.equal(out.status, 0, `typedef struct is a definition: ${out.stderr}`);
	} finally {
		f.cleanup();
	}
});

test("a `GemRB.X` cite is measured against the binding `GemRB_X`, not the same-named method", () => {
	// `GemRB.GetThing` is `GemRB_GetThing` at :17; the bare `GetThing` at :8 is a different
	// function. Before CO-3 2c the binding cite was measured against :8 and reported 9 lines early.
	const f = fixture({ "core/Foo.cpp": DECLS }, { "A.js": ["// GemRB.GetThing (Foo.cpp:17-20)."] });
	try {
		const out = f.run();
		assert.equal(out.status, 0, `the binding resolves: ${out.stderr}`);
	} finally {
		f.cleanup();
	}
});

test("a cite that lists several ranges is counted, not measured against the first", () => {
	const f = fixture({ "core/Foo.cpp": DECLS }, { "A.js": ["// GetThing (Foo.cpp:3-6, 17-20)."] });
	try {
		const out = f.run();
		assert.equal(out.status, 0, `two ranges are prose: ${out.stderr}`);
		assert.match(out.stdout, /1 list several ranges/);
	} finally {
		f.cleanup();
	}
});

test("a name that only matches inside a longer identifier is not that identifier", () => {
	// `PC (` used to resolve to `GetFirstSelectedPC(` at :22 — every function whose name ENDS in
	// "PC" — and the prose cite was reported as off its declaration.
	const f = fixture({ "core/Foo.cpp": DECLS }, { "A.js": ["// PC (Foo.cpp:1)."] });
	try {
		const out = f.run();
		assert.equal(out.status, 0, `PC is prose, not GetFirstSelectedPC: ${out.stderr}`);
	} finally {
		f.cleanup();
	}
});

test("a bare file name that matches two oracle files is judged against the nearer span", () => {
	// `PortraitWindow.py` exists for BG2 and under `GUIScripts/pst/`. Taking the EARLIEST span
	// measured a BG2 cite against `pst/PortraitWindow.py:2` and reported 8 lines of drift that the
	// tree does not have (CO-3 2e).
	const bg2 = [
		"# bg2",
		...Array.from({ length: 7 }, () => ""),
		"def OpenPortraitWindow ():",
		"\tpass",
	];
	const pst = ["# pst", "def OpenPortraitWindow ():", "\tpass"];
	const f = fixture(
		{ "GUIScripts/PortraitWindow.py": bg2, "GUIScripts/pst/PortraitWindow.py": pst },
		{ "A.js": ["// OpenPortraitWindow (PortraitWindow.py:9)."] },
	);
	try {
		const out = f.run();
		assert.equal(out.status, 0, `the nearer span is the BG2 one: ${out.stderr}`);
	} finally {
		f.cleanup();
	}
});
