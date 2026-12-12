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
	indexOracle,
	resolves,
	specFiles,
	specProblems,
} from "./check-spec-cites.mjs";

/** A throwaway oracle: `{ "core/Game.cpp": 20 }` writes a 20-line file. */
function fixture(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-spec-cites-"));
	for (const [rel, lines] of Object.entries(files)) {
		const path = join(root, rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, Array.from({ length: lines }, (_, i) => `line ${i + 1}`).join("\n"));
	}
	return {
		root,
		index: indexOracle(root),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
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

test("the cite pattern accepts ranges, en dashes and hyphenated names", () => {
	const found = [..."a (Foo-Bar.cpp:12–34), b (X.h:7), c (mly.mly:1-2)".matchAll(CITE)].map(
		(m) => m[0],
	);
	assert.deepEqual(found, ["Foo-Bar.cpp:12–34", "X.h:7", "mly.mly:1-2"]);
});

test("the real specs resolve completely and the parse is not empty", () => {
	const index = indexOracle();
	const files = specFiles();
	let cites = 0;
	const problems = [];
	for (const path of files) {
		const text = readFileSync(path, "utf8");
		cites += [...text.matchAll(CITE)].length;
		problems.push(...specProblems(text, index, path));
	}
	assert.deepEqual(
		problems.map((problem) => `${problem.file}:${problem.line} ${problem.cite}`),
		[],
		"every spec cite resolves against the vendored oracle",
	);
	assert.ok(cites >= FLOORS.cites, `only ${cites} cites parsed`);
	assert.ok(files.length >= FLOORS.files, `only ${files.length} spec files`);
});

test("the spec inventory includes nested chapters and skips non-Markdown files", () => {
	const { root, cleanup } = fixture({
		"index.md": 1,
		"magic/effects.md": 1,
		"world/areas/doors.md": 1,
		"world/areas/fixtures.json": 1,
	});
	try {
		assert.deepEqual(specFiles(root), [
			join(root, "index.md"),
			join(root, "magic", "effects.md"),
			join(root, "world", "areas", "doors.md"),
		]);
	} finally {
		cleanup();
	}
});
