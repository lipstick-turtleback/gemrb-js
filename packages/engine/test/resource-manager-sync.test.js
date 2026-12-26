// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB's synchronous resource read path: ResourceManager search path (Interface.cpp:328–401)
// → CachedDirectoryImporter / KEYImporter (KEYImporter.cpp:202–240) → BIFImporter
// (BIFImporter.cpp:76–157), over the platform's sync filesystem. No prefetch: a resource is read
// the moment it is asked for.

import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { CachePath, cacheDirectory } from "@gemrb-js/formats/core/Streams/FileCache.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { setZLibCodec } from "@gemrb-js/formats/plugins/ZLibManager/ZLibManager.js";
import { buildBif, buildKey } from "@gemrb-js/formats/testing/fixtures";
import { initializeSearchPath } from "../src/core/Interface.js";
import { CoreSettings } from "../src/core/InterfaceConfig.js";
import { ResourceBytes } from "../src/core/Resources/game-sources.js";

const T2DA = SClassID.IE_2DA_CLASS_ID;
const TBCS = SClassID.IE_BCS_CLASS_ID;
const text = (s) => (s && s !== -1 ? new TextDecoder().decode(s.read(s.size)) : null);

const bootArchive = () =>
	buildBif({
		files: [
			{ locator: 0, type: T2DA, data: "2DA V1.0\nIMPORT01 from BIF" },
			{ locator: 1, type: TBCS, data: "SC\nCUTSKIP2" },
			{ locator: 2, type: T2DA, data: "2DA V1.0\nSHADOWED by override" },
		],
	});

function bootFs(extraFiles = {}) {
	const fs = new MemoryFilesystem();
	fs.addFile("data/Test.bif", bootArchive());
	fs.addFile(
		"chitin.key",
		buildKey({
			bifs: [{ name: "data\\Test.bif" }],
			resources: [
				{ ref: "IMPORT01", type: T2DA, locator: 0 },
				{ ref: "CUTSKIP2", type: TBCS, locator: 1 },
				{ ref: "SHADOW", type: T2DA, locator: 2 },
			],
		}),
	);
	fs.addFile("override/shadow.2da", "2DA V1.0\nSHADOW from override");
	for (const [p, c] of Object.entries(extraFiles)) fs.addFile(p, c);
	setPlatformFilesystem(fs);
	setZLibCodec({ inflateSync: (b) => new Uint8Array(inflateSync(b)) });
	const config = new CoreSettings();
	config.GamePath = "";
	config.GameType = "bg2";
	const rm = new ResourceManager();
	assert.equal(
		initializeSearchPath(rm, config, {
			unhardcoded: { "clastext.2da": "2DA V1.0\nvendored" },
		}),
		true,
	);
	return rm;
}

test("KEY'd resources are read synchronously on first request (no prefetch)", () => {
	const rm = bootFs();
	assert.match(text(rm.getResourceStream("import01", T2DA, true)), /IMPORT01 from BIF/);
	assert.match(text(rm.getResourceStream("CUTSKIP2", TBCS, true)), /CUTSKIP2/);
	assert.equal(rm.getResourceStream("NOPE", T2DA, true), null);
	assert.equal(rm.exists("CUTSKIP2", TBCS, true), true);
});

test("search order: Override (CachedDirectory) beats chitin.key; vendored unhardcoded is last", () => {
	const rm = bootFs({ "override/clastext.2da": "2DA V1.0\ngame override" });
	assert.match(text(rm.getResourceStream("SHADOW", T2DA, true)), /from override/);
	assert.match(text(rm.getResourceStream("CLASTEXT", T2DA, true)), /game override/);
	const descriptions = rm.searchPath.map((s) => s.getDescription());
	assert.ok(descriptions.indexOf("Override") < descriptions.indexOf("chitin.key"));
	assert.equal(descriptions.at(-1), "GemRB Unhardcoded data");
});

test("a table missing from the install falls through to the vendored unhardcoded source", () => {
	const rm = bootFs();
	assert.match(text(rm.getResourceStream("clastext", T2DA, true)), /vendored/);
});

test("BIFC V1.0 archives decompress once into the CachePath (FileCache)", () => {
	cacheDirectory.clear();
	const plain = buildBif({ files: [{ locator: 0, type: T2DA, data: "2DA V1.0\nFROM BIFC" }] });
	const half = Math.ceil(plain.length / 2);
	const chunks = [plain.subarray(0, half), plain.subarray(half)];
	const parts = [new TextEncoder().encode("BIFCV1.0"), u32(plain.length)];
	for (const c of chunks) {
		const z = new Uint8Array(deflateSync(c));
		parts.push(u32(c.length), u32(z.length), z);
	}
	const fs = new MemoryFilesystem();
	fs.addFile("data/Comp.bif", concat(parts));
	fs.addFile(
		"chitin.key",
		buildKey({
			bifs: [{ name: "data/Comp.bif" }],
			resources: [{ ref: "ZTAB", type: T2DA, locator: 0 }],
		}),
	);
	setPlatformFilesystem(fs);
	setZLibCodec({ inflateSync: (b) => new Uint8Array(inflateSync(b)) });
	const config = new CoreSettings();
	config.GamePath = "";
	const rm = new ResourceManager();
	initializeSearchPath(rm, config);
	assert.match(text(rm.getResourceStream("ZTAB", T2DA, true)), /FROM BIFC/);
	assert.ok(cacheDirectory.has(`${CachePath}/Comp.bif`));
	assert.match(text(rm.getResourceStream("ZTAB", T2DA, true)), /FROM BIFC/); // served from cache
});

/** The hints that reach the platform: [file, offset, length]. */
function listen(t) {
	const hints = [];
	const open = MemoryFilesystem.prototype.openSync;
	t.after(() => {
		MemoryFilesystem.prototype.openSync = open;
	});
	MemoryFilesystem.prototype.openSync = function (path) {
		const file = open.call(this, path);
		file.willNeed = (offset, length) => {
			hints.push([path.toLowerCase(), offset, length]);
			return Promise.resolve();
		};
		return file;
	};
	return hints;
}

test("READAHEAD-1: the hint for a resource names the very bytes that its first read takes", async (t) => {
	const hints = listen(t);
	const rm = bootFs();
	const bytes = new ResourceBytes(rm);
	await bytes.willNeed("import01", T2DA);
	const [[path, offset, length]] = hints;
	assert.match(path, /data\/test\.bif$/);
	assert.equal(
		new TextDecoder().decode(bootArchive().slice(offset, offset + length)),
		"2DA V1.0\nIMPORT01 from BIF",
	);
	await bytes.willNeed("SHADOW", T2DA);
	assert.match(
		hints[1][0],
		/override\/shadow\.2da$/,
		"the source that would be read, not the archive",
	);
	assert.deepEqual(hints[1].slice(1), [0, "2DA V1.0\nSHADOW from override".length]);
	assert.equal(bytes.willNeed("NOPE", T2DA), null);
	assert.equal(bytes.willNeed("", T2DA), null);
	assert.equal(bytes.willNeed("clastext", T2DA), null, "the port's own tables are in memory");
	assert.equal(hints.length, 2);
	assert.match(text(rm.getResourceStream("IMPORT01", T2DA, true)), /IMPORT01 from BIF/);
});

test("READAHEAD-1: a platform without the hint is left alone", () => {
	const bytes = new ResourceBytes(bootFs());
	assert.equal(bytes.willNeed("IMPORT01", T2DA), null);
	assert.equal(bytes.willNeed("SHADOW", T2DA), null);
});

function u32(n) {
	const b = new Uint8Array(4);
	new DataView(b.buffer).setUint32(0, n, true);
	return b;
}
function concat(parts) {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}
