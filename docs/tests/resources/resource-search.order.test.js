// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/resources/resource-search.md, the laws the page states but no
// fixture held, over the real importers on a temp tree (no fake sources):
//
//  * "Earlier sources win within one format" — one resref mounted in three places resolves to
//    the FIRST mount, and the next mount takes over when that file goes (ResourceManager.cpp:
//    166–183 for the stream walk, :128–143 for membership).
//  * The descriptor loop is the OUTER loop, so a later mount's first-registered format beats an
//    earlier mount's second one (ResourceManager.cpp:185–229) — the "mod's b before the KEY's a"
//    error the page names in its runnable example.
//  * Case. A plain-directory probe builds its path with PathJoinExt, which runs ResolveCase
//    (VFS.h:92–101, VFS.cpp:349–371), so a differently-cased FILE resolves while
//    config.CaseSensitive is on; a cached directory answers from a case-insensitive name set
//    (DirectoryImporter.h:37, CString.h:56) and needs no walk at all.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { ResourceDesc } from "../../../packages/engine/src/core/ResourceDesc.js";
import {
	ResourceManager,
	RM_USE_EMPTY_SOURCE,
} from "../../../packages/engine/src/core/ResourceManager.js";
import {
	resolveCase,
	setPlatformFilesystem,
	setVFSConfig,
} from "../../../packages/engine/src/core/System/VFS.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	CachedDirectoryImporter,
	DirectoryImporter,
} from "../../../packages/engine/src/plugins/DirectoryImporter/DirectoryImporter.js";

const BAM = SClassID.IE_BAM_CLASS_ID;
const PNG = SClassID.IE_PNG_CLASS_ID;

/** A temp tree with `dirs` created; every write goes through `write`. */
function tree(t, dirs) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "grb-order-"));
	setPlatformFilesystem(new NodeFilesystem(root));
	setVFSConfig({ CaseSensitive: true });
	t.after(() => {
		setPlatformFilesystem(null);
		setVFSConfig({ CaseSensitive: true }); // module singleton: leave it as the boot sets it
		fs.rmSync(root, { recursive: true, force: true });
	});
	for (const dir of dirs) fs.mkdirSync(path.join(root, dir), { recursive: true });
	return {
		root,
		abs: (file) => path.join(root, file),
		write: (file, bytes) => fs.writeFileSync(path.join(root, file), Uint8Array.from(bytes)),
	};
}

/** The first byte a stream hands out, as a character. */
function payload(stream) {
	if (!stream) return null;
	const [first] = stream.read(1);
	stream.close?.();
	return String.fromCharCode(first);
}

/** A descriptor whose factory accepts everything, so only the search order shows. */
const format = (keyType, ext) => new ResourceDesc(0, (stream) => stream, ext, keyType);

test("three mounts of one resref: the earliest source wins, then the next one takes over", (t) => {
	const { write, abs } = tree(t, ["cache", "override", "data"]);
	// "C" is the cache, "O" the override, "D" loose data — the first three mounts of the page's table.
	write("cache/foo.bam", [67]);
	write("override/foo.bam", [79]);
	write("data/foo.bam", [68]);

	const rm = new ResourceManager({});
	rm.addSource("cache", "Cache", () => new DirectoryImporter(), RM_USE_EMPTY_SOURCE, true);
	rm.addSource("override", "Override", () => new CachedDirectoryImporter());
	rm.addSource("data", "Data", () => new CachedDirectoryImporter());
	assert.deepEqual(
		rm.searchPath.map((s) => s.getDescription()),
		["Cache", "Override", "Data"],
	);

	assert.equal(rm.exists("foo", BAM), true);
	assert.equal(payload(rm.getResourceStream("foo", BAM)), "C", "source 1 wins over 2 and 3");

	// The plain cache source stats every probe, so a removal is visible at once and the walk
	// falls through to the next mount.
	fs.rmSync(abs("cache/foo.bam"));
	assert.equal(payload(rm.getResourceStream("foo", BAM)), "O", "source 2 after 1 goes");
	// A cached source still lists the deleted name, so membership answers true while opening
	// fails; the stream walk treats that as a miss and reaches the last mount.
	fs.rmSync(abs("override/foo.bam"));
	assert.equal(payload(rm.getResourceStream("foo", BAM)), "D", "source 3 last");
	assert.equal(rm.exists("foo", BAM), true, "the snapshots still list foo.bam");
	fs.rmSync(abs("data/foo.bam"));
	assert.equal(rm.getResourceStream("foo", BAM), null, "no mount can open it any more");
});

test("the descriptor loop is outside the source loop, not inside it", (t) => {
	const { write } = tree(t, ["override", "data"]);
	// The override has only the SECOND registered format; data has the first.
	write("override/foo.bam", [79]);
	write("data/foo.png", [80]);

	const rm = new ResourceManager({});
	rm.addSource("override", "Override", () => new CachedDirectoryImporter());
	rm.addSource("data", "Data", () => new CachedDirectoryImporter());

	const pngThenBam = [format(PNG, "png"), format(BAM, "bam")];
	assert.equal(
		payload(rm.getResource("foo", pngThenBam)),
		"P",
		"the later source's png wins: descriptors are the outer loop",
	);
	// Swap the registration order and the earlier source wins again: the order is the format's.
	const bamThenPng = [format(BAM, "bam"), format(PNG, "png")];
	assert.equal(payload(rm.getResource("foo", bamThenPng)), "O");
});

test("ResolveCase rewrites to the on-disk spelling only while CaseSensitive is on", (t) => {
	const { write } = tree(t, ["disk/override"]);
	write("disk/override/Foo.BAM", [1]);

	// The walk fixes one component per call, and only after an exact prefix exists
	// (VFS.cpp:318–347), so an interior component is rewritten from the real listing.
	assert.equal(resolveCase("disk/override/foo.bam"), "disk/override/Foo.BAM", "the file");
	assert.equal(resolveCase("disk/Override/Foo.BAM"), "disk/override/Foo.BAM", "a middle dir");

	// config.CaseSensitive is the gate: off, the path is returned untouched (VFS.cpp:349–357).
	setVFSConfig({ CaseSensitive: false });
	assert.equal(resolveCase("disk/override/foo.bam"), "disk/override/foo.bam");
	assert.equal(resolveCase("disk/Override/Foo.BAM"), "disk/Override/Foo.BAM");

	// The plain directory builds every probe through PathJoinExt, which runs the same walk
	// (VFS.h:92–101), so the importer inherits whatever the walk just returned.
	setVFSConfig({ CaseSensitive: true });
	const plain = new DirectoryImporter();
	assert.equal(plain.open("disk/override", "Override"), true);
	assert.equal(plain.hasResource("foo", BAM), true, "FindIn's PathJoinExt resolves the name");
	assert.equal(plain.hasResource("foo", PNG), false, "a different extension is a different file");
});

test("a cached directory answers from its case-insensitive name set, gate or no gate", (t) => {
	const { write } = tree(t, ["override"]);
	write("override/Foo.BAM", [2]);

	const cached = new CachedDirectoryImporter();
	assert.equal(cached.open("override", "Override"), true);
	assert.equal(cached.hasResource("foo", BAM), true);
	setVFSConfig({ CaseSensitive: false });
	// ConstructFilename + a CstrLessCI set: no filesystem case walk is involved (:99–109).
	assert.equal(cached.hasResource("foo", BAM), true);
	assert.equal(cached.hasResource("FOO", BAM), true);
	assert.equal(cached.hasResource("foo", PNG), false, "the key is name + dot + extension");
});
