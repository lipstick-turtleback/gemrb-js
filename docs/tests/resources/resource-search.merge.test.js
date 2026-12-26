// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the language-BIFF merge of docs/engine/mechanics/resources/resource-search.md
// ("Merge" bullet) against the oracle:
//   ResourceManager::AddPathToSource (ResourceManager.cpp:102–110) calls MergeBifsFromPath on the
//   FIRST exact description match and nothing else; KEYImporter::MergeBifsFromPath
//   (plugins/KEYImporter/KEYImporter.cpp:170–195) walks the directory's *.bif files, builds
//   `data/<name>` (checkName), finds the first BIF entry whose KEY name equals it and REPLACES
//   that entry with `{ found = true, name = <bare name>, path = <dir>/<name> }`.
// So a language directory overrides an archive's path in place: the entry count and its index do
// not change, and the replacement drops the `data/` prefix stored in the KEY.
// Everything below is a synthetic KEY plus a temporary directory — no install is read.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { ResourceManager } from "../../../packages/engine/src/core/ResourceManager.js";
import { setPlatformFilesystem } from "../../../packages/engine/src/core/System/VFS.js";
import { KEYImporter } from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

/**
 * A KEY V1 file: 8-byte signature, two counts, two offsets, then the BIF table (12-byte rows
 * pointing at NUL-terminated names) and the resource table (14-byte rows). `bifs` names are the
 * ones the KEY stores, e.g. "data/foo.bif".
 * @param {string[]} bifs
 */
function buildKey(bifs) {
	const headerSize = 24;
	const bifTable = headerSize;
	const namesAt = bifTable + 12 * bifs.length;
	const resTable = namesAt + bifs.reduce((n, name) => n + Buffer.byteLength(name) + 1, 0);
	const bytes = Buffer.alloc(resTable);
	bytes.write("KEY V1  ", 0, "latin1");
	bytes.writeUInt32LE(bifs.length, 8);
	bytes.writeUInt32LE(0, 12); // no resources: this file only carries the BIF table
	bytes.writeUInt32LE(bifTable, 16);
	bytes.writeUInt32LE(resTable, 20);
	let nameAt = namesAt;
	for (let i = 0; i < bifs.length; i++) {
		const raw = bifs[i];
		bytes.write(raw, nameAt, "latin1");
		const row = bifTable + 12 * i;
		bytes.writeUInt32LE(0, row); // BifLen (upstream ignores it for lookups)
		bytes.writeUInt32LE(nameAt, row + 4);
		bytes.writeUInt16LE(raw.length + 1, row + 8); // trailing NUL included
		bytes.writeUInt16LE(i, row + 10); // BIFLocator
		nameAt += raw.length + 1;
	}
	return new Uint8Array(bytes);
}

/** A config whose paths all live under `root`; no CD, no mods. */
const configFor = (root) => ({
	GamePath: root,
	GameDataPath: "data",
	GameLanguagePath: "lang/en_US",
	GameMoviesPath: "movies",
	GamePortraitsPath: "portraits",
	GameSoundsPath: "sounds",
	GameScriptsPath: "scripts",
	GameOverridePath: "override",
	ModPath: [],
	CD: [],
});

test("a language BIFF replaces the KEY's archive path in place (KEYImporter.cpp:170–195)", (t) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "grb-merge-"));
	t.after(() => {
		setPlatformFilesystem(null);
		fs.rmSync(root, { recursive: true, force: true });
	});
	fs.mkdirSync(path.join(root, "data"), { recursive: true });
	fs.mkdirSync(path.join(root, "lang/en_US"), { recursive: true });
	const keyPath = path.join(root, "chitin.key");
	fs.writeFileSync(keyPath, buildKey(["data/foo.bif", "data/bar.bif"]));
	// The language directory holds ONE archive, matching the first KEY row only.
	fs.writeFileSync(path.join(root, "lang/en_US/foo.bif"), new Uint8Array(0));
	setPlatformFilesystem(new NodeFilesystem(root));

	const key = new KEYImporter(configFor(root));
	assert.equal(key.open(keyPath, "chitin.key"), true);
	assert.deepEqual(
		key.biffiles.map((b) => b.name),
		["data/foo.bif", "data/bar.bif"],
	);

	key.mergeBifsFromPath("lang/en_US");

	// The matched row is replaced: bare name (the `data/` prefix is gone), the language path,
	// locator 0, cd 0, found true. The unmatched row is untouched and the order is unchanged.
	assert.equal(key.biffiles.length, 2, "no entry is added");
	assert.equal(key.biffiles[0].name, "foo.bif");
	assert.equal(key.biffiles[0].path, "lang/en_US/foo.bif");
	assert.equal(key.biffiles[0].BIFLocator, 0);
	assert.equal(key.biffiles[0].cd, 0);
	assert.equal(key.biffiles[0].found, true);
	assert.equal(key.biffiles[1].name, "data/bar.bif");
	assert.notEqual(key.biffiles[1].path, "lang/en_US/bar.bif");

	// The name match is the KEY's `data/<name>` form: a directory entry with a different name
	// leaves every row alone.
	const before = key.biffiles.map((b) => b.path);
	fs.writeFileSync(path.join(root, "lang/en_US/other.bif"), new Uint8Array(0));
	key.mergeBifsFromPath("lang/en_US");
	assert.deepEqual(
		key.biffiles.map((b) => b.path),
		before,
		"an archive the KEY does not name changes nothing",
	);
});

test("AddPathToSource merges into the first description match and adds no source (ResourceManager.cpp:102–110)", (t) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "grb-merge-"));
	t.after(() => {
		setPlatformFilesystem(null);
		fs.rmSync(root, { recursive: true, force: true });
	});
	fs.mkdirSync(path.join(root, "data"), { recursive: true });
	fs.mkdirSync(path.join(root, "lang/en_US"), { recursive: true });
	const keyPath = path.join(root, "chitin.key");
	fs.writeFileSync(keyPath, buildKey(["data/foo.bif"]));
	fs.writeFileSync(path.join(root, "lang/en_US/foo.bif"), new Uint8Array(0));
	setPlatformFilesystem(new NodeFilesystem(root));

	const key = new KEYImporter(configFor(root));
	assert.equal(key.open(keyPath, "chitin.key"), true);
	const rm = new ResourceManager();
	rm.searchPath.push(key);

	// AddPathToSource is void (ResourceManager.cpp:102–110): only its effects are observable.
	rm.addPathToSource("lang/en_US", "chitin.key");
	assert.equal(rm.searchPath.length, 1, "the merge never appends a search position");
	assert.equal(rm.searchPath[0].biffiles[0].path, "lang/en_US/foo.bif");

	// A description that no source carries is a no-op: nothing merges, nothing is added.
	const untouched = rm.searchPath[0].biffiles[0].path;
	rm.addPathToSource("lang/en_US", "no-such-source");
	assert.equal(rm.searchPath.length, 1);
	assert.equal(rm.searchPath[0].biffiles[0].path, untouched);
});

test("an empty language data directory merges nothing (KEYImporter.js:385–404 vs KEYImporter.cpp:170–195)", (t) => {
	// Upstream opens the enumeration with `do { … } while (++dirIt)`, so a directory with no `.bif`
	// still runs the body once: GetName() returns "" for the null entry (core/System/VFS.cpp:706–710),
	// checkName becomes "data/", and the resized comparison matches the first `data/…` KEY name —
	// upstream rewrites that archive to an empty name. Interface.cpp:388–391 makes it reachable
	// whenever the language data directory exists and holds no archive. The port iterates only valid
	// entries, so both rows survive untouched; this test is what keeps that immunity.
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "grb-merge-"));
	t.after(() => {
		setPlatformFilesystem(null);
		fs.rmSync(root, { recursive: true, force: true });
	});
	fs.mkdirSync(path.join(root, "data"), { recursive: true });
	fs.mkdirSync(path.join(root, "lang/en_US/data"), { recursive: true });
	const keyPath = path.join(root, "chitin.key");
	fs.writeFileSync(keyPath, buildKey(["data/foo.bif", "data/bar.bif"]));
	setPlatformFilesystem(new NodeFilesystem(root));

	const key = new KEYImporter(configFor(root));
	assert.equal(key.open(keyPath, "chitin.key"), true);
	const before = key.biffiles.map((b) => ({ ...b }));

	key.mergeBifsFromPath("lang/en_US/data");

	assert.deepEqual(
		key.biffiles.map((b) => b.name),
		["data/foo.bif", "data/bar.bif"],
		"an empty directory leaves both KEY names as stored",
	);
	assert.deepEqual(
		key.biffiles.map((b) => b.path),
		before.map((b) => b.path),
		"and both paths, so no archive is pointed at an empty name",
	);
	assert.equal(key.biffiles[0].found, before[0].found);
});
