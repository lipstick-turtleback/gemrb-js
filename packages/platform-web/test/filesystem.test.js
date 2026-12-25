// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import { WebFilesystem } from "../src/filesystem.js";
import { HttpFilesystem } from "../src/http-filesystem.js";
import { installBlobXhr } from "./helpers-blob-xhr.js";

/**
 * Minimal File System Access API mock: a tree of plain objects that
 * implements just the surface WebFilesystem touches (entries(),
 * getDirectoryHandle, getFileHandle, File.slice().arrayBuffer()).
 */
class MockFile {
	/** @param {string} name @param {Uint8Array} bytes @param {number} [lastModified] */
	constructor(name, bytes, lastModified = Date.now()) {
		this.name = name;
		this.size = bytes.length;
		this._bytes = bytes;
		this.lastModified = lastModified;
	}
	slice(start, end) {
		const bytes = this._bytes.slice(start, Math.min(end, this.size));
		const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
		return { _bytes: bytes, arrayBuffer: async () => buf };
	}
}

class NotFoundError extends Error {
	constructor(name) {
		super(`A requested file or directory could not be found: ${name}`);
		this.name = "NotFoundError";
	}
}

class MockDirectoryHandle {
	/** @param {string} name @param {Map<string, MockDirectoryHandle|MockFileHandle>} children */
	constructor(name, children = new Map()) {
		this.kind = "directory";
		this.name = name;
		this.children = children;
	}
	/** @param {string} name @param {{kind: string}} [opts] */
	async getDirectoryHandle(name, opts) {
		const child = this.children.get(name);
		if (!(child instanceof MockDirectoryHandle)) {
			if (opts?.create) throw new Error("create:true unsupported in mock");
			throw new NotFoundError(name);
		}
		return child;
	}
	async getFileHandle(name) {
		const child = this.children.get(name);
		if (!(child instanceof MockFileHandle)) throw new NotFoundError(name);
		return child;
	}
	async *entries() {
		for (const [name, child] of this.children) {
			yield [name, child];
		}
	}
}

class MockFileHandle {
	/** @param {MockFile} file */
	constructor(file) {
		this.kind = "file";
		this.name = file.name;
		this._file = file;
	}
	async getFile() {
		return this._file;
	}
}

/**
 * Build:
 *   Chitin.key (root file)
 *   data/Areas.BIF
 *   override/Helmit.BAM
 * with a deliberately mixed-case tree so resolution must be
 * case-insensitive.
 */
function mockRoot() {
	return new MockDirectoryHandle(
		"game",
		new Map([
			[
				"Chitin.key",
				new MockFileHandle(new MockFile("Chitin.key", new TextEncoder().encode("KEYKEY"))),
			],
			[
				"data",
				new MockDirectoryHandle(
					"data",
					new Map([
						[
							"Areas.BIF",
							new MockFileHandle(
								new MockFile("Areas.BIF", new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])),
							),
						],
					]),
				),
			],
			[
				"override",
				new MockDirectoryHandle(
					"override",
					new Map([
						["Helmit.BAM", new MockFileHandle(new MockFile("Helmit.BAM", new Uint8Array([9])))],
					]),
				),
			],
		]),
	);
}

test("resolves paths case-insensitively and reads positionally", async () => {
	const root = mockRoot();
	const fs = new WebFilesystem(root);
	const mtime = new Date("2025-01-01T12:34:56.000Z").getTime();
	root.children.get("data").children.get("Areas.BIF")._file.lastModified = mtime;
	await fs.prepareSync();
	assert.equal(fs.modificationTimeSync("DATA/areas.BIF"), mtime);
	assert.equal(fs.modificationTimeSync("data"), null);
	assert.equal(fs.modificationTimeSync("data/missing.bif"), null);
	assert.equal(await fs.resolve("DATA/areas.bif"), "data/Areas.BIF");
	const raf = await fs.open("Data/AREAS.BIF");
	assert.equal(raf.name, "Areas.BIF");
	assert.equal(raf.size, 8); // eager, like the Node adapter
	assert.deepEqual(Array.from(await raf.read(2, 3)), [3, 4, 5]);
	await raf.close();
});

test("open() rejects missing paths with err.code === ENOENT", async () => {
	const fs = new WebFilesystem(mockRoot());
	for (const bad of ["data/nope.bif", "nodir/file.bif", "data"]) {
		await assert.rejects(
			() => fs.open(bad),
			(err) => err.code === "ENOENT",
			bad,
		);
	}
});

test("exists() and list()", async () => {
	const fs = new WebFilesystem(mockRoot());
	assert.equal(await fs.exists("chitin.key"), true);
	assert.equal(await fs.exists("chitin.tlk"), false);
	assert.deepEqual(await fs.list("override"), ["Helmit.BAM"]);
	assert.deepEqual(await fs.list("data"), ["Areas.BIF"]);
	assert.deepEqual(await fs.list("missing-dir"), []);
});

test("HttpFilesystem reads modification times from long directory listings", (t) => {
	const previous = globalThis.XMLHttpRequest;
	const listings = {
		"": [
			{ name: "Chitin.key", dir: false, size: 3, mtimeMs: 1000 },
			{ name: "data", dir: true, size: 0 },
		],
		data: [
			{ name: "Areas.BIF", dir: false, size: 8, mtimeMs: 2000 },
			{ name: "NoTime.bin", dir: false, size: 1 },
		],
	};
	globalThis.XMLHttpRequest = class {
		open(_method, url) {
			this.url = new URL(url, "http://host");
		}
		send() {
			assert.equal(this.url.pathname, "/game/-/ls");
			assert.equal(this.url.searchParams.get("long"), "1");
			this.status = 200;
			this.responseText = JSON.stringify(
				listings[this.url.searchParams.get("dir")?.toLowerCase() ?? ""] ?? [],
			);
		}
	};
	t.after(() => {
		globalThis.XMLHttpRequest = previous;
	});
	const fs = new HttpFilesystem("/game");
	assert.equal(fs.modificationTimeSync("CHITIN.KEY"), 1000);
	assert.equal(fs.modificationTimeSync("DATA/areas.bif"), 2000);
	assert.equal(fs.modificationTimeSync("data/notime.bin"), null);
	assert.equal(fs.modificationTimeSync("data"), null);
	assert.equal(fs.modificationTimeSync("missing.bin"), null);
});

test("reads enforce bounds and reject after close", async () => {
	const fs = new WebFilesystem(mockRoot());
	const raf = await fs.open("data/areas.bif");
	await assert.rejects(() => raf.read(6, 4), RangeError);
	await raf.close();
	await assert.rejects(() => raf.read(0, 1), /after close/);
});

test("invalidate() drops the cached listing", async () => {
	const root = mockRoot();
	const fs = new WebFilesystem(root);
	assert.equal(await fs.exists("override/later.bam"), false);
	root.children
		.get("override")
		.children.set("Later.bam", new MockFileHandle(new MockFile("Later.bam", new Uint8Array([1]))));
	assert.equal(await fs.exists("override/later.bam"), false); // still cached
	fs.invalidate();
	assert.equal(await fs.exists("override/later.bam"), true);
});

test("prepareSync indexes the picked folder; *Sync resolve case-insensitively and read via blob slices", async () => {
	const restore = installBlobXhr();
	try {
		const fs = new WebFilesystem(mockRoot());
		assert.throws(() => fs.existsSync("chitin.key"), /prepareSync/);
		await fs.prepareSync();
		assert.equal(fs.existsSync("CHITIN.KEY"), true);
		assert.equal(fs.isDirectorySync("DATA"), true);
		assert.equal(fs.isDirectorySync("data/areas.bif"), false);
		assert.deepEqual(fs.listSync("Override"), ["Helmit.BAM"]);
		assert.deepEqual(fs.listSync("nope"), []);
		const f = fs.openSync("data/areas.bif");
		assert.equal(f.name, "data/Areas.BIF");
		assert.equal(f.size, 8);
		assert.deepEqual([...f.readSync(2, 3)], [3, 4, 5]);
		assert.throws(() => f.readSync(6, 5), RangeError);
		assert.throws(
			() => fs.openSync("data/missing.bif"),
			(e) => e.code === "ENOENT",
		);
	} finally {
		restore();
	}
});

test("r1698 F2: a failed sync directory listing is not cached as an empty directory", async () => {
	const { HttpFilesystem } = await import("../src/http-filesystem.js");
	const prev = globalThis.XMLHttpRequest;
	let failNext = true;
	globalThis.XMLHttpRequest = class {
		open(_m, url) {
			this.url = url;
		}
		setRequestHeader() {}
		overrideMimeType() {}
		send() {
			if (failNext) {
				failNext = false;
				this.status = 503;
				this.responseText = "";
				return;
			}
			this.status = 200;
			this.responseText = JSON.stringify([{ name: "CHITIN.KEY", dir: false, size: 4 }]);
		}
	};
	try {
		const fs = new HttpFilesystem("/game", { log: () => {} });
		assert.equal(fs.existsSync("chitin.key"), false, "the 503 makes it look missing once");
		assert.equal(fs.existsSync("chitin.key"), true, "the retry lists the directory");
	} finally {
		globalThis.XMLHttpRequest = prev;
	}
});

test("HttpFilesystem's asynchronous reads stay out of the browser's cache (HTTPLOCK-1)", async (t) => {
	const previous = globalThis.fetch;
	t.after(() => {
		globalThis.fetch = previous;
	});
	const asked = [];
	const size = 5 * 1024 * 1024;
	globalThis.fetch = async (url, init = {}) => {
		asked.push([init.method ?? "GET", url, init.headers?.Range ?? null, init.cache]);
		const [, from, to] = /bytes=(\d+)-(\d+)/.exec(init.headers?.Range ?? "") ?? [];
		const large = url.endsWith(".bif");
		return {
			ok: true,
			status: from ? 206 : 200,
			headers: new Headers({ "content-length": large ? size : 3, "accept-ranges": "bytes" }),
			arrayBuffer: async () => new ArrayBuffer(from ? to - from + 1 : 3),
			json: async () => [],
		};
	};
	const fs = new HttpFilesystem("/game");
	const archive = await fs.open("data/sfxsound.bif");
	assert.equal((await archive.read(1024, 16)).length, 16);
	await fs.open("chitin.key");
	await fs.exists("chitin.key");
	await fs.list("data");
	assert.deepEqual(
		asked.map(([method, url, range]) => [method, url, range]),
		[
			["HEAD", "/game/data/sfxsound.bif", null],
			["GET", "/game/data/sfxsound.bif", "bytes=1024-1039"],
			["HEAD", "/game/chitin.key", null],
			["GET", "/game/chitin.key", null],
			["HEAD", "/game/chitin.key", null],
			["GET", "/game/-/ls?dir=data", null],
		],
	);
	for (const [, url, , cache] of asked) assert.equal(cache, "no-store", url);
});

test("RV59-4: without a log of the host's own, warnings and errors go to the console", (t) => {
	const seen = [];
	t.mock.method(console, "warn", (...args) => seen.push(["warn", ...args]));
	t.mock.method(console, "error", (...args) => seen.push(["error", ...args]));
	const { log } = new WebFilesystem({});
	log("debug", "a probe missed");
	log("warning", "a listing failed", { path: "data" });
	log("error", "no access");
	assert.deepEqual(seen, [
		["warn", "grb: a listing failed", { path: "data" }],
		["error", "grb: no access"],
	]);
});
