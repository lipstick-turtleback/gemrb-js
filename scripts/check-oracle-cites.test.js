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
		run: () => spawnSync(process.execPath, [SCRIPT, "--root", root], { encoding: "utf8" }),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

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
	"}",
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
