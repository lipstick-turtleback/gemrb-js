// SPDX-License-Identifier: GPL-2.0-or-later
// check-reference-cites.test.js — pins the reference-cite guard.
//
// The three blobs beside the oracle (NearInfinity, WeiDU, IESDP) were cited 111 times
// across the live specs and no gate read them, so wave 39 measured the area by hand,
// found one past-EOF IESDP span (`are_v1.htm:2473–2570` in a 2 565-line file) and wrote
// this guard. The cases below reproduce every shape the real citations use, because a
// shape the parser does not understand is a shape that silently passes.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
	citations,
	expandBraces,
	globToRegex,
	indexBlob,
	isDirectory,
	isPathLike,
	parseCite,
	resolves,
} from "./check-reference-cites.mjs";

/** A throwaway blob: `{ "src/cre.ml": 40 }` writes a 40-line file ending in a newline. */
function blob(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-ref-cites-"));
	for (const [rel, lines] of Object.entries(files)) {
		const path = join(root, rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, `${Array.from({ length: lines }, (_, i) => `line ${i + 1}`).join("\n")}\n`);
	}
	return {
		root,
		index: indexBlob(root),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

test("a span list parses into its several spans", () => {
	assert.deepEqual(parseCite("src/cre.ml:33–41").spans, [{ start: 33, end: 41 }]);
	assert.deepEqual(parseCite("TohResource.java:60–104,168–186").spans, [
		{ start: 60, end: 104 },
		{ start: 168, end: 186 },
	]);
	assert.deepEqual(parseCite("KeyFile.java:97,600").spans, [
		{ start: 97, end: 97 },
		{ start: 600, end: 600 },
	]);
	assert.deepEqual(parseCite("src/cre.ml").spans, []);
	assert.equal(parseCite("src/cre.ml:33–41").path, "src/cre.ml", "the path keeps no span");
});

test("a file resolves at a line and as a range, and a span past EOF does not", () => {
	const { index, cleanup } = blob({ "src/cre.ml": 40 });
	try {
		assert.equal(resolves(parseCite("src/cre.ml:40"), index), true);
		assert.equal(resolves(parseCite("src/cre.ml:33–40"), index), true);
		assert.equal(resolves(parseCite("src/cre.ml:33–41"), index), false, "one line past EOF");
		assert.equal(resolves(parseCite("src/cre.ml:0"), index), false, "line 0");
		assert.equal(resolves(parseCite("src/cre.ml"), index), true, "existence needs no span");
	} finally {
		cleanup();
	}
});

test("a comma list fails when any of its spans is past EOF", () => {
	const { index, cleanup } = blob({ "file_formats/ie_formats/are_v1.htm": 2565 });
	try {
		assert.equal(
			resolves(parseCite("file_formats/ie_formats/are_v1.htm:419–422,2473–2564"), index),
			true,
		);
		assert.equal(
			resolves(parseCite("file_formats/ie_formats/are_v1.htm:419–422,2473–2570"), index),
			false,
			"the wave-39 defect: the second span overruns",
		);
	} finally {
		cleanup();
	}
});

test("a brace list expands, and one alternative is enough", () => {
	assert.deepEqual(expandBraces("resource/key/{Keyfile,BIFFReader}.java"), [
		"resource/key/Keyfile.java",
		"resource/key/BIFFReader.java",
	]);
	assert.deepEqual(expandBraces("a/{x,y}/{p,q}.java").length, 4, "two groups are a product");
	assert.deepEqual(expandBraces("no/braces.java"), ["no/braces.java"]);
	assert.deepEqual(
		expandBraces("broken/{unclosed.java"),
		["broken/{unclosed.java"],
		"malformed stays literal",
	);
	const { index, cleanup } = blob({ "src/org/infinity/resource/key/Keyfile.java": 12 });
	try {
		assert.equal(resolves(parseCite("resource/key/{Keyfile,BIFFReader}.java"), index), true);
		assert.equal(resolves(parseCite("resource/key/{Missing,Nope}.java"), index), false);
	} finally {
		cleanup();
	}
});

test("a directory cite resolves against a directory, not a file", () => {
	const { index, cleanup } = blob({ "src/org/infinity/resource/cre/CreResource.java": 5 });
	try {
		assert.equal(isDirectory("resource/cre", index.dirs), true);
		assert.equal(resolves(parseCite("resource/cre"), index), true);
		assert.equal(resolves(parseCite("resource/gam"), index), false);
		assert.equal(
			isDirectory("scripting/", index.dirs),
			false,
			"a trailing slash alone proves nothing",
		);
	} finally {
		cleanup();
	}
});

test("a name pattern matches the numbered files it stands for", () => {
	const { index, cleanup } = blob({ "src/org/infinity/resource/effects/Opcode318.java": 3 });
	try {
		assert.equal(globToRegex("OpcodeNNN.java").test("/x/src/Opcode318.java"), true);
		assert.equal(
			globToRegex("OpcodeNNN.java").test("/x/src/OpcodeNNN.java"),
			false,
			"NNN is digits",
		);
		assert.equal(resolves(parseCite("OpcodeNNN.java"), index), true);
		assert.equal(globToRegex("_data/actions/*.yml").test("/x/_data/actions/12.yml"), true);
		assert.equal(
			globToRegex("_data/actions/*.yml").test("/x/_data/effects/12.yml"),
			false,
			"the directory counts",
		);
	} finally {
		cleanup();
	}
});

test("a method or a symbol in backticks is not a cite", () => {
	assert.equal(isPathLike("ChuResource.initData"), false, "a method name");
	assert.equal(isPathLike("src/cre.ml"), true);
	assert.equal(isPathLike("resource/cre"), true);
	assert.equal(isPathLike("cre_v2.2.htm"), true);
});

test("every citation in a text is found with its line number", () => {
	const text = [
		"intro",
		"NearInfinity `src/org/infinity/resource/are/RestSpawn.java:43–46`",
		"IESDP `cre_v2.2.htm`",
	].join("\n");
	const found = citations(text, "NearInfinity|WeiDU|IESDP");
	assert.deepEqual(
		found.map((entry) => [entry.label, entry.line]),
		[
			["NearInfinity", 2],
			["IESDP", 3],
		],
	);
	assert.equal(found[0].cite, "src/org/infinity/resource/are/RestSpawn.java:43–46");
});
