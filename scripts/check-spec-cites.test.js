// SPDX-License-Identifier: GPL-2.0-or-later
// check-spec-cites.test.js — pins the spec-cite guard.
//
// Specs are read as the law (rule 10), so their cites must resolve. The r2159 measurement
// found 21: fourteen remembered paths (`core/Game/Game.cpp`, `core/View.cpp`,
// `Scriptable/Actions.cpp`, …), three spans overrunning their file by a few lines, and one
// file that does not exist at all. The cases below reproduce each shape against a throwaway
// oracle, because a guard that cannot reproduce the defect it was written for is decoration.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
	CITE,
	FLOORS,
	firstRoot,
	indexOracle,
	indexPort,
	JS_CITE,
	quoteCued,
	RATCHET,
	ratchetErrors,
	resolves,
	specFiles,
	specProblems,
} from "./check-spec-cites.mjs";
import { lineCount } from "./line-count.mjs";

/** A throwaway oracle: `{ "core/Game.cpp": 20 }` writes a 20-line file. */
function fixture(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-spec-cites-"));
	for (const [rel, lines] of Object.entries(files)) {
		const path = join(root, rel);
		mkdirSync(dirname(path), { recursive: true });
		// A real file ends with a newline, so the fixture must too: writing without
		// one hid the +1 in `split("\n").length` that let a cite one line past EOF
		// resolve (wave 39).
		writeFileSync(path, `${Array.from({ length: lines }, (_, i) => `line ${i + 1}`).join("\n")}\n`);
	}
	return {
		root,
		index: indexOracle(root),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

/** Two throwaway roots in the shape `main()` builds: the oracle, then the port. */
function twoRoots(oracleFiles, portFiles) {
	const oracle = fixture(oracleFiles);
	const port = fixture(portFiles);
	return {
		roots: [
			{ name: "the oracle (fixture)", index: oracle.index },
			{ name: "the port (fixture)", index: port.index },
		],
		cleanup: () => {
			oracle.cleanup();
			port.cleanup();
		},
	};
}

test("a cite that resolves passes, at a line and as a range", () => {
	const { root, index, cleanup } = fixture({ "core/Game.cpp": 20 });
	try {
		assert.equal(resolves("core/Game.cpp", 5, 5, index), true);
		assert.equal(resolves("core/Game.cpp", 5, 20, index), true);
		assert.ok(root);
	} finally {
		cleanup();
	}
});

test("a remembered directory does not resolve (core/Game/Game.cpp for core/Game.cpp)", () => {
	const { index, cleanup } = fixture({ "core/Game.cpp": 20 });
	try {
		assert.equal(resolves("core/Game/Game.cpp", 5, 5, index), false);
	} finally {
		cleanup();
	}
});

test("a span that overruns the file by a few lines does not resolve", () => {
	const { index, cleanup } = fixture({ "core/GUI/GUIAnimation.cpp": 84 });
	try {
		assert.equal(resolves("core/GUI/GUIAnimation.cpp", 14, 84, index), true);
		assert.equal(resolves("core/GUI/GUIAnimation.cpp", 14, 95, index), false, "the r2159 shape");
	} finally {
		cleanup();
	}
});

test("a span that ends one line past EOF does not resolve (the +1 hole, wave 39)", () => {
	// Every oracle file ends with a newline, so `split("\n").length` reads one
	// line too many and `Tooltip.cpp:109–129` resolved in a 128-line file. The
	// fixture writes the trailing newline now, and the count is exact.
	const { index, cleanup } = fixture({ "core/GUI/Tooltip.cpp": 128 });
	try {
		assert.equal(lineCount("a\nb\n"), 2, "a final newline terminates, it does not start a line");
		assert.equal(lineCount("a\nb"), 2, "an unterminated last line still counts");
		assert.equal(lineCount(""), 0, "an empty file has no lines");
		assert.equal(resolves("core/GUI/Tooltip.cpp", 109, 128, index), true);
		assert.equal(resolves("core/GUI/Tooltip.cpp", 109, 129, index), false, "one line past EOF");
		assert.equal(
			resolves("core/GUI/Tooltip.cpp", 129, 129, index),
			false,
			"a cite on the past-EOF line",
		);
	} finally {
		cleanup();
	}
});

test("a bare filename resolves through any same-named file in the oracle", () => {
	const { index, cleanup } = fixture({
		"GUIScripts/pst/GUIJRNL.py": 4,
		"GUIScripts/GUIJRNL.py": 279,
	});
	try {
		// `GUIJRNL.py:200` only fits the big file; a basename index must find it.
		assert.equal(resolves("GUIJRNL.py", 200, 220, index), true);
		assert.equal(resolves("GUIJRNL.py", 280, 290, index), false);
	} finally {
		cleanup();
	}
});

test("a cite with a directory must match that directory as a suffix", () => {
	const { index, cleanup } = fixture({
		"GUIScripts/pst/GUIJRNL.py": 279,
		"GUIScripts/GUIJRNL.py": 279,
	});
	try {
		assert.equal(resolves("GUIScripts/pst/GUIJRNL.py", 200, 220, index), true);
		// `core/GUIScripts/...` is not a suffix of the real path.
		assert.equal(resolves("core/GUIScripts/pst/GUIJRNL.py", 200, 220, index), false);
	} finally {
		cleanup();
	}
});

test("a file the oracle does not have never resolves (misc/Globals.h)", () => {
	const { index, cleanup } = fixture({ "core/Interface.cpp": 20 });
	try {
		assert.equal(resolves("misc/Globals.h", 158, 158, index), false);
	} finally {
		cleanup();
	}
});

test("line zero is not a citation", () => {
	const { index, cleanup } = fixture({ "core/Game.cpp": 20 });
	try {
		assert.equal(resolves("core/Game.cpp", 0, 0, index), false);
		assert.equal(resolves("core/Game.cpp", 5, 4, index), false, "end before start");
	} finally {
		cleanup();
	}
});

test("specProblems reports the cite's own line in the spec file", () => {
	const { index, cleanup } = fixture({ "core/Game.cpp": 20 });
	try {
		const text = [
			"# Spec",
			"",
			"A law (`core/Game/Game.cpp:5`).",
			"Another (`core/Game.cpp:5`).",
		].join("\n");
		const problems = specProblems(text, index, "spec.md");
		assert.equal(problems.length, 1);
		assert.equal(problems[0].line, 3);
		assert.equal(problems[0].cite, "core/Game/Game.cpp:5");
	} finally {
		cleanup();
	}
});

test("a JavaScript cite resolves against the port root (CITEJS-1)", () => {
	const { roots, cleanup } = twoRoots(
		{ "core/Game.cpp": 20 },
		{ "packages/engine/src/core/GameScript/ParseBCS.js": 300 },
	);
	try {
		// The spec writes the basename-suffix form the pages use.
		assert.equal(resolves("ParseBCS.js", 232, 232, roots[1].index), true);
		assert.equal(resolves("core/GameScript/ParseBCS.js", 232, 232, roots[1].index), true);
		// It must not resolve through the oracle root, which has no .js at all.
		assert.equal(resolves("core/GameScript/ParseBCS.js", 232, 232, roots[0].index), false);
		// And the two-root search picks the port, naming it.
		assert.equal(
			firstRoot("core/GameScript/ParseBCS.js", 232, 232, roots)?.name,
			"the port (fixture)",
		);
		assert.deepEqual(specProblems("A law (`ParseBCS.js:229`).", roots), []);
	} finally {
		cleanup();
	}
});

test("a JavaScript span that overruns its file does not resolve", () => {
	const { roots, cleanup } = twoRoots({}, { "packages/engine/src/core/FixtureMap.js": 1200 });
	try {
		assert.equal(resolves("core/FixtureMap.js", 1100, 1200, roots[1].index), true);
		assert.equal(
			resolves("core/FixtureMap.js", 1100, 1201, roots[1].index),
			false,
			"one line past the end",
		);
		const problems = specProblems("(`core/FixtureMap.js:1109–1210`)", roots, "page.md");
		assert.equal(problems.length, 1);
		assert.equal(problems[0].cite, "core/FixtureMap.js:1109–1210");
	} finally {
		cleanup();
	}
});

test("a phantom JavaScript module does not resolve in either root", () => {
	const { roots, cleanup } = twoRoots(
		{ "core/Game.cpp": 20 },
		{ "packages/engine/src/core/Map.js": 40 },
	);
	try {
		// The wave-13 shape: a file deleted with the retired sim (`script-triggers.js`).
		assert.equal(firstRoot("script-triggers.js", 1, 1, roots), null);
		assert.deepEqual(
			specProblems("The sim's `script-triggers.js:1` was replaced.", roots, "page.md").map(
				(problem) => problem.cite,
			),
			["script-triggers.js:1"],
		);
		// A .cpp cite still resolves through the oracle root, unchanged.
		assert.equal(firstRoot("core/Game.cpp", 5, 9, roots)?.name, "the oracle (fixture)");
	} finally {
		cleanup();
	}
});

test("the C++ path is unchanged: an oracle extension only answers to the oracle root", () => {
	const { roots, cleanup } = twoRoots(
		{ "core/Scriptable/Actor.cpp": 12000 },
		{ "packages/engine/src/core/Scriptable/Actor.js": 9000 },
	);
	try {
		assert.equal(resolves("Scriptable/Actor.cpp", 3661, 3741, roots[0].index), true);
		assert.equal(resolves("Scriptable/Actor.cpp", 3661, 3741, roots[1].index), false);
		// Both spellings in one paragraph, each answered by its own root.
		assert.equal(
			firstRoot("Scriptable/Actor.cpp", 3661, 3741, roots)?.name,
			"the oracle (fixture)",
		);
		assert.equal(
			firstRoot("core/Scriptable/Actor.js", 7017, 7020, roots)?.name,
			"the port (fixture)",
		);
		// The JavaScript file is not a substitute for the oracle one: 3661 is past 9000? no —
		// it is inside Actor.js, but the .cpp cite never consults the port root.
		assert.equal(resolves("Scriptable/Actor.js", 3661, 3661, roots[1].index), true);
	} finally {
		cleanup();
	}
});

test("a generated copy is not a cite target: dist/ is pruned from the port index", () => {
	// The wave-14 shape: `main.js:983–989` resolved against a 272 767-line bundle while the
	// page means the 2 194-line source. A bundle's line numbers are not the source's.
	const { root, cleanup } = fixture({
		"apps/game/main.js": 12,
		"apps/game/dist/main.js": 5000,
		"apps/game/build/main.js": 5000,
	});
	try {
		const index = indexPort([{ label: "apps/", root }]);
		assert.equal(resolves("main.js", 5, 9, index), true, "the source answers");
		assert.equal(resolves("main.js", 889, 895, index), false, "neither copy is indexed");
		assert.equal(resolves("apps/game/main.js", 889, 895, index), false);
	} finally {
		cleanup();
	}
});

test("the JS half of the pattern is counted, and the floor guards it", () => {
	const text = "(`ParseBCS.js:229`), (`Actor.mjs:7`), (`Map.cpp:12`)";
	const matches = [...text.matchAll(CITE)];
	assert.equal(matches.length, 3);
	assert.deepEqual(
		matches.map((match) => match[1]).filter((cite) => JS_CITE.test(cite)),
		["ParseBCS.js", "Actor.mjs"],
	);
	// A scanner that stopped seeing JavaScript cites must not look clean (rule 21).
	assert.ok(FLOORS.portCites >= 150, "the .js floor is the r2160 measurement, not a guess");
});

test("the cite pattern accepts ranges, en dashes and hyphenated names", () => {
	const found = [..."a (Foo-Bar.cpp:12–34), b (X.h:7), c (mly.mly:1-2)".matchAll(CITE)].map(
		(m) => m[0],
	);
	assert.deepEqual(found, ["Foo-Bar.cpp:12–34", "X.h:7", "mly.mly:1-2"]);
});

test("the real specs resolve completely and the parse is not empty", () => {
	const roots = [
		{ name: "the oracle", index: indexOracle() },
		{ name: "the port", index: indexPort() },
	];
	const files = specFiles();
	let cites = 0;
	let portCites = 0;
	const problems = [];
	for (const path of files) {
		const text = readFileSync(path, "utf8");
		const matches = [...text.matchAll(CITE)];
		cites += matches.length;
		portCites += matches.filter((match) => JS_CITE.test(match[1])).length;
		problems.push(...specProblems(text, roots, path));
	}
	// The decision log is history and runs on a ratchet (it quotes past defects on purpose), so the
	// zero law covers every *other* file and the ratchet's own law covers the log.
	// `specProblems` is handed the path here and a repo-relative label in the gate, so the ratchet is
	// matched on the suffix the two forms share.
	const ratcheted = problems.filter((problem) =>
		[...RATCHET.keys()].some((file) => problem.file.endsWith(file)),
	);
	const hard = problems.filter((problem) => !ratcheted.includes(problem));
	assert.deepEqual(
		hard.map((problem) => `${problem.file}:${problem.line} ${problem.cite}`),
		[],
		"every spec cite outside the history log resolves against the vendored oracle or the port",
	);
	assert.deepEqual(
		ratchetErrors(ratcheted.map((problem) => ({ file: "docs/engine/decisions.md" }))),
		[],
		"the history log sits at or below its ratchet",
	);
	assert.ok(cites >= FLOORS.cites, `only ${cites} cites parsed`);
	assert.ok(files.length >= FLOORS.files, `only ${files.length} spec files`);
	assert.ok(portCites >= FLOORS.portCites, `only ${portCites} JavaScript cites parsed`);
});

test("the spec inventory includes nested chapters and skips non-Markdown files", () => {
	const { root, cleanup } = fixture({
		"index.md": 1,
		"magic/effects.md": 1,
		"world/areas/doors.md": 1,
		"world/areas/fixtures.json": 1,
	});
	try {
		assert.deepEqual(specFiles([root]), [
			join(root, "index.md"),
			join(root, "magic", "effects.md"),
			join(root, "world", "areas", "doors.md"),
		]);
	} finally {
		cleanup();
	}
});

test("the history ratchet allows the log's measured count and fails above it", () => {
	// The decision log quotes a past defect on purpose — a wrong cite named to be refuted, a planted
	// mutant — so rule 7's history file cannot be held to zero. Its law is "never worse".
	const file = "docs/engine/decisions.md";
	const problems = (count) => Array.from({ length: count }, () => ({ file, line: 1, cite: "x" }));
	const ratchet = new Map([[file, 3]]);
	assert.deepEqual(ratchetErrors(problems(3), ratchet), [], "at the allowance is allowed");
	assert.deepEqual(ratchetErrors(problems(0), ratchet), [], "below it is a win");
	const over = ratchetErrors(problems(4), ratchet);
	assert.equal(over.length, 1);
	assert.match(over[0], /has 4 unresolvable cite\(s\), above its ratchet of 3/u);
	assert.deepEqual(ratchetErrors([{ file: "packages/engine-docs/mechanics/x.md" }], ratchet), []);
});

test("a ratchet allowance is only for a cite that says what it quotes", () => {
	// The difference between a budget for history and slack for typos: `decisions.md` records past
	// defects on purpose, so its three allowances must each name the fault.
	assert.equal(
		quoteCued("a right number with a wrong file, three times"),
		true,
		"a line that names the fault spends an allowance",
	);
	assert.equal(quoteCued("a planted out-of-range line"), true);
	assert.equal(quoteCued("the row cited it as `GameScript.cpp:3703–3708`"), false);
	assert.equal(
		quoteCued("the constructor is at Game.cpp:12"),
		false,
		"a plain sloppy cite is a defect, never history",
	);
});
