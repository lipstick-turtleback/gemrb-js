// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the cached-directory law of docs/engine/mechanics/resources/resource-search.md
// ("Source operations and failure cases", the `CachedDirectoryImporter` bullet) that the chapter
// test leaves to the engine suite. Everything is read from the oracle lines, not from the port:
//   * Refresh (plugins/DirectoryImporter/DirectoryImporter.cpp:67–83) clears the name cache,
//     enumerates the directory and emplaces each name case-insensitively; a duplicate keeps the
//     FIRST spelling and logs `Duplicate '{}' files in '{}' directory` (:78, :80).
//   * ConstructFilename (:85–91) is name + "." + extension, so the cache holds names with an
//     extension and a membership test for another class misses.
//   * HasResource (:93–103) asks the snapshot; GetResource (:105–129) opens `path + *lookup`,
//     i.e. the STORED spelling, so a cached name that vanished from disk stays a member but
//     cannot be opened, and a file added after Open is invisible until Refresh.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import { ResourceDesc } from "../../../packages/engine/src/core/ResourceDesc.js";
import { ResourceManager } from "../../../packages/engine/src/core/ResourceManager.js";
import { ResourceSource, typeExt } from "../../../packages/engine/src/core/ResourceSource.js";
import { setPlatformFilesystem } from "../../../packages/engine/src/core/System/VFS.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { CachedDirectoryImporter } from "../../../packages/engine/src/plugins/DirectoryImporter/DirectoryImporter.js";

const BAM = SClassID.IE_BAM_CLASS_ID;
const SPL = SClassID.IE_SPL_CLASS_ID;

/**
 * Host filesystem over a mutable list of file paths (`files` stays shared, so a test can add or
 * remove one between Open and Refresh). Directories are implied by the paths.
 */
function fakeFilesystem(files) {
	const dirs = new Set([""]);
	for (const file of files) {
		const parts = file.split("/");
		for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
	}
	const strip = (p) => String(p).replace(/^\/+|\/+$/g, "");
	return {
		existsSync: (p) => dirs.has(strip(p)) || files.includes(strip(p)),
		isDirectorySync: (p) => dirs.has(strip(p)),
		listSync: (p) => {
			const parent = strip(p);
			const names = new Set();
			for (const entry of [...dirs, ...files]) {
				if (entry === parent || !entry.startsWith(parent === "" ? "" : `${parent}/`)) continue;
				const rest = entry.slice(parent === "" ? 0 : parent.length + 1);
				if (rest !== "" && !rest.includes("/")) names.add(rest);
			}
			return [...names];
		},
		makeDirectorySync: () => true,
	};
}

/** Capture the engine log for the duration of `fn`. */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({ writeLogMessage: (m) => lines.push(`${m.owner} ${m.message}`), flush() {} });
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

test("a case collision keeps the first spelling and logs the later one (:78, :80)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	setPlatformFilesystem(fakeFilesystem(["Game/override/Foo.bam", "Game/override/foo.bam"]));
	const dir = new CachedDirectoryImporter();
	let lines = [];
	assert.equal(dir.open("Game/override", "override"), true);
	lines = captureLogs(() => dir.refresh());

	// The cache is one case-insensitive entry; the first spelling is the one kept.
	assert.equal(dir.cache.size, 1);
	assert.equal(dir.cache.get("foo.bam"), "Foo.bam");
	assert.equal(
		lines.join("\n"),
		"CachedDirectoryImporter Duplicate 'foo.bam' files in 'Game/override' directory",
	);
	// Both spellings are members, because the comparator folds case …
	assert.equal(dir.hasResource("FOO", BAM), true);
	assert.equal(dir.hasResource("foo", BAM), true);
	// … and the extension is part of the key (:85–91), not a suffix search.
	assert.equal(dir.hasResource("Foo.bam", BAM), false);
	assert.equal(dir.hasResource("Foo", SPL), false);
});

test("the cache is a snapshot: a file added after Open needs Refresh (:69, :57–65)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	const files = ["Game/data/a.bam"];
	setPlatformFilesystem(fakeFilesystem(files));
	const dir = new CachedDirectoryImporter();
	assert.equal(dir.open("Game/data", "data"), true);
	assert.equal(dir.hasResource("a", BAM), true);
	assert.equal(dir.hasResource("b", BAM), false);

	files.push("Game/data/b.bam");
	assert.equal(dir.hasResource("b", BAM), false, "no disk poll: the snapshot is unchanged");
	dir.refresh();
	assert.equal(dir.hasResource("b", BAM), true, "Refresh re-enumerates");
	assert.equal(dir.hasResource("a", BAM), true);
});

test("a deleted file stays a member but cannot be opened (:105–129)", (t) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "grb-search-"));
	t.after(() => {
		setPlatformFilesystem(null);
		fs.rmSync(root, { recursive: true, force: true });
	});
	setPlatformFilesystem(new NodeFilesystem(root));
	const dir = new CachedDirectoryImporter();
	fs.writeFileSync(path.join(root, "lone.bam"), Uint8Array.from([1, 2, 3]));
	assert.equal(dir.open(root, "override"), true);

	// The request is upper case, the stored spelling is not: GetResource opens `path + *lookup`.
	const opened = dir.getResource("LONE", BAM);
	assert.ok(opened, "a cached member opens");
	assert.equal(opened.filename, "lone.bam");
	assert.deepEqual([...opened.read(3)], [1, 2, 3]);
	opened.close();

	fs.rmSync(path.join(root, "lone.bam"));
	assert.equal(dir.hasResource("LONE", BAM), true, "membership reads the snapshot, not the disk");
	assert.equal(dir.getResource("LONE", BAM), null, "opening goes to the disk and fails");
});

test("a membership test never runs a decoder (:112–183 vs :185–229)", () => {
	// The page's dispatch table: Exists walks descriptors and sources but stops at the first
	// positive membership answer; only GetResource hands a stream to the descriptor's factory.
	class ProbeSource extends ResourceSource {
		constructor(description, files) {
			super();
			this.description = description;
			this.files = files;
			this.asked = [];
		}
		ext(type) {
			return typeof type === "number" ? typeExt(type) : type.getExt();
		}
		open() {
			return true;
		}
		mergeBifsFromPath() {}
		hasResource(name, type) {
			this.asked.push(`${name}.${this.ext(type)}`);
			return Object.hasOwn(this.files, `${name}.${this.ext(type)}`);
		}
		getResource(name, type) {
			this.asked.push(`${name}.${this.ext(type)}`);
			const key = `${name}.${this.ext(type)}`;
			return Object.hasOwn(this.files, key) ? { payload: this.files[key] } : null;
		}
	}
	let decodes = 0;
	const counting = new ResourceDesc(
		0,
		(stream) => {
			decodes++;
			return stream.payload;
		},
		"bam",
		7,
	);
	const source = new ProbeSource("mod", { "x.bam": "payload" });
	const rm = new ResourceManager();
	rm.searchPath.push(source);

	assert.equal(rm.exists("x", [counting]), true);
	assert.equal(decodes, 0, "membership answered without the factory");
	assert.deepEqual(source.asked, ["x.bam"]);
	assert.equal(rm.getResource("x", [counting]), "payload");
	assert.equal(decodes, 1, "the read path is the one that decodes");
	// The two calls answer different questions: a positive Exists says nothing about the parse.
	assert.equal(rm.exists("gone", [counting]), false);
	assert.equal(rm.getResource("gone", [counting]), null);
});
