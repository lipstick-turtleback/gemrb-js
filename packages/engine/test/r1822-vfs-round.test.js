// r1822 — VFS.js round pins: MakeDirectories' delimiter walk, DirExists' host seam and
// the DirectoryIterator skip flags (VFS.cpp:463–478, 168–200, 655–774).
//
// The census fix that opened this round (scripts/port-depth.mjs selectBranches) is pinned
// in scripts/port-depth.test.js; these are the *behavioral* laws the round re-verified
// against the oracle. Everything here runs on a fake host filesystem so the laws are
// exercised headlessly (rule 8) with no real directory touched.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	DirectoryIterator,
	dirExists,
	makeDirectories,
	setPlatformFilesystem,
} from "../src/core/System/VFS.js";

/**
 * A host filesystem over the given directories and files, recording mkdir calls.
 * A directory's parent is a directory too, so a nested entry only has to be listed once.
 * @param {string[]} directories directories the host has
 * @param {string[]} files files the host has (never directories)
 * @param {{ refuse?: (path: string) => boolean, listable?: string[] }} [options]
 */
function fakeFilesystem(directories, files = [], { refuse = () => false, listable } = {}) {
	const made = [];
	const dirs = new Set([""]);
	for (const dir of directories) {
		const parts = dir.split("/").filter(Boolean);
		for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
	}
	return {
		made,
		dirs,
		files: new Set(files),
		existsSync: (path) => dirs.has(strip(path)) || files.includes(strip(path)),
		isDirectorySync: (path) => dirs.has(strip(path)),
		listSync: (path) => {
			const parent = strip(path);
			if (listable && !listable.includes(parent)) return [];
			const names = new Set();
			for (const dir of dirs) {
				if (dir === parent || !dir.startsWith(parent === "" ? "" : `${parent}/`)) continue;
				const rest = parent === "" ? dir : dir.slice(parent.length + 1);
				if (rest !== "" && !rest.includes("/")) names.add(rest);
			}
			for (const file of files) {
				const rest = parent === "" ? file : file.slice(parent.length + 1);
				if (!file.startsWith(parent === "" ? "" : `${parent}/`)) continue;
				if (rest !== "" && !rest.includes("/")) names.add(rest);
			}
			return [...names];
		},
		makeDirectorySync: (path) => {
			made.push(path);
			if (refuse(path)) return false;
			dirs.add(strip(path));
			return true;
		},
	};
}

const strip = (path) => path.replace(/^\/+|\/+$/g, "");

test("MakeDirectories creates every component prefix in order (VFS.cpp:463–478)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	const fs = fakeFilesystem([]);
	setPlatformFilesystem(fs);
	assert.equal(makeDirectories("save/quick/000000001"), true);
	assert.deepEqual(fs.made, ["save", "save/quick", "save/quick/000000001"]);
});

test("MakeDirectories skips the empty parts of absolute and trailing-delimiter paths", (t) => {
	t.after(() => setPlatformFilesystem(null));
	const fs = fakeFilesystem([]);
	setPlatformFilesystem(fs);
	// `/a/b`: the leading empty component is skipped, so the first prefix is `/a`
	// (upstream Explode keeps the pointer into the original string, :465–475).
	assert.equal(makeDirectories("/a/b"), true);
	assert.deepEqual(fs.made, ["/a", "/a/b"]);
	fs.made.length = 0;
	// `a/b/`: the trailing empty component makes no prefix at all.
	assert.equal(makeDirectories("a/b/"), true);
	assert.deepEqual(fs.made, ["a", "a/b"]);
	fs.made.length = 0;
	// a bare name is one prefix; the empty path makes none.
	assert.equal(makeDirectories("solo"), true);
	assert.deepEqual(fs.made, ["solo"]);
	fs.made.length = 0;
	assert.equal(makeDirectories(""), true);
	assert.deepEqual(fs.made, []);
});

test("MakeDirectories stops at the first refusal (VFS.cpp:471–473)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	const fs = fakeFilesystem([], [], { refuse: (path) => path === "a/b" });
	setPlatformFilesystem(fs);
	assert.equal(makeDirectories("a/b/c"), false, "the refusal is reported to the caller");
	assert.deepEqual(fs.made, ["a", "a/b"], "no deeper prefix is attempted");
});

test("DirExists asks the host seam whether the path is a directory (VFS.cpp:168–200)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	setPlatformFilesystem(fakeFilesystem(["save", "save/slot"], ["Chitin.key"]));
	assert.equal(dirExists("save"), true);
	assert.equal(dirExists("save/slot"), true);
	assert.equal(dirExists("Chitin.key"), false, "a file is not a directory");
	assert.equal(dirExists("missing"), false);
	// no host filesystem at all: false, and the WARNING is logged (rule 12)
	setPlatformFilesystem(null);
	assert.equal(dirExists("save"), false);
});

test("DirectoryIterator's flags drop whole classes and follow the predicate (VFS.cpp:684–760)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	const fs = fakeFilesystem(
		["Game", "Game/data"],
		["Game/Chitin.key", "Game/.hidden"],
		// `.hidden` and `data` must be listable for the All case below
		{ listable: ["Game"] },
	);
	setPlatformFilesystem(fs);
	const names = (it) => {
		const out = [];
		for (; it.valid(); it.next()) out.push(it.getName());
		return out;
	};
	// default: files and directories, hidden entries skipped (ctor sets ~(Files|Directories))
	assert.deepEqual(names(new DirectoryIterator("Game")).sort(), ["Chitin.key", "data"]);

	const filesOnly = new DirectoryIterator("Game");
	filesOnly.setFlags(DirectoryIterator.Files, true);
	assert.deepEqual(names(filesOnly), ["Chitin.key"]);

	const dirsOnly = new DirectoryIterator("Game");
	dirsOnly.setFlags(DirectoryIterator.Directories, true);
	assert.deepEqual(names(dirsOnly), ["data"]);

	const everything = new DirectoryIterator("Game");
	everything.setFlags(DirectoryIterator.All, true);
	assert.deepEqual(names(everything).sort(), [".hidden", "Chitin.key", "data"]);

	const filtered = new DirectoryIterator("Game");
	filtered.setFlags(DirectoryIterator.Files, true);
	filtered.setFilterPredicate({ test: (name) => name.endsWith(".key") });
	assert.deepEqual(names(filtered), ["Chitin.key"]);

	// a chained predicate is the conjunction of both (VFS.cpp:691–699)
	const chained = new DirectoryIterator("Game");
	chained.setFlags(DirectoryIterator.Files, true);
	chained.setFilterPredicate({ test: (name) => name.endsWith(".key") });
	chained.setFilterPredicate({ test: (name) => name.startsWith("Chitin") }, true);
	assert.deepEqual(names(chained), ["Chitin.key"]);
	chained.setFilterPredicate({ test: (name) => name.endsWith(".bam") }, false);
	assert.deepEqual(names(chained), [], "chain=false replaces the predicate instead");
});

test("DirectoryIterator's GetFullPath is PathAppend(Path, name) (VFS.cpp:712–719)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	setPlatformFilesystem(fakeFilesystem(["Game"], ["Game/Chitin.key"], { listable: ["Game"] }));
	const it = new DirectoryIterator("Game");
	assert.equal(it.getName(), "Chitin.key");
	assert.equal(it.getFullPath(), "Game/Chitin.key");
	it.next();
	assert.equal(it.valid(), false, "past the end: operator bool is false");
	assert.equal(it.getFullPath(), "Game", "GetFullPath falls back to Path");
	// a directory the host does not have yields no entries at all, not a crash
	const missing = new DirectoryIterator("NoSuchDir");
	assert.equal(missing.valid(), false);
});
