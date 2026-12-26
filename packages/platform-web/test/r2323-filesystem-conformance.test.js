// SPDX-License-Identifier: GPL-2.0-or-later
// r2323 (audit-platform-portability-2026-12-12): one engine, every host. The same game tree
// is served by NodeFilesystem (a real folder), MemoryFilesystem, WebFilesystem (File System
// Access handles), HttpFilesystem (the dev server's long listings) and SaveFilesystem (the
// browser's save overlay), and every GameFilesystem query must answer identically
// (UNI-1 path grammar, UNI-2 directories are not files, UNI-3 actual-case names, UNI-5
// async forms). The only accepted difference is a directory's mtime (Node: the folder's,
// elsewhere null; the contract allows null and the engine asks only for files).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { normalizeGamePath, splitGamePath } from "@gemrb-js/formats/core/Resources/game-path.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { resolveCase, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { WebFilesystem } from "../src/filesystem.js";
import { HttpFilesystem } from "../src/http-filesystem.js";
import { SaveFilesystem } from "../src/save-filesystem.js";
import { installBlobXhr } from "./helpers-blob-xhr.js";

/** path → file text, or null for an (empty) directory */
const TREE = {
	"Data/Area.BIF": "abcdef",
	"chitin.key": "KEY",
	"Override/sub/X.itm": "xy",
	empty: null,
};
const MTIME = 1_000_000;

const notFound = (name) =>
	Object.assign(new Error(`not found: ${name}`), { name: "NotFoundError" });
class MockFile {
	constructor(name, bytes) {
		this.name = name;
		this.size = bytes.length;
		this._bytes = bytes;
		this.lastModified = MTIME;
	}
	slice(a, b) {
		const s = this._bytes.slice(a, Math.min(b, this.size));
		return { _bytes: s, size: s.length, arrayBuffer: async () => s.buffer };
	}
}
class MockFileHandle {
	constructor(name, bytes) {
		this.kind = "file";
		this.name = name;
		this.bytes = bytes;
	}
	async getFile() {
		return new MockFile(this.name, this.bytes);
	}
}
class MockDir {
	constructor(name) {
		this.kind = "directory";
		this.name = name;
		this.children = new Map();
	}
	async getDirectoryHandle(name, opts) {
		if (opts?.create && !this.children.has(name)) this.children.set(name, new MockDir(name));
		const c = this.children.get(name);
		if (!(c instanceof MockDir)) throw notFound(name);
		return c;
	}
	async getFileHandle(name, opts) {
		if (opts?.create && !this.children.has(name)) {
			this.children.set(name, new MockFileHandle(name, new Uint8Array(0)));
		}
		const c = this.children.get(name);
		if (!(c instanceof MockFileHandle)) throw notFound(name);
		return c;
	}
	async *entries() {
		yield* this.children;
	}
}

function memoryTree() {
	const mem = new MemoryFilesystem();
	for (const [p, c] of Object.entries(TREE)) {
		if (c === null) mem.dirs.set(p.toLowerCase(), p);
		else mem.addFile(p, c, MTIME);
	}
	return mem;
}

function handleTree() {
	const top = new MockDir("");
	for (const [p, c] of Object.entries(TREE)) {
		const parts = p.split("/");
		const last = parts.pop();
		let d = top;
		for (const q of parts) {
			if (!d.children.has(q)) d.children.set(q, new MockDir(q));
			d = d.children.get(q);
		}
		d.children.set(
			last,
			c === null ? new MockDir(last) : new MockFileHandle(last, new TextEncoder().encode(c)),
		);
	}
	return top;
}

/** Stand-in for the dev server: `/-/ls?long=1&dir=` listings and range reads of the tree. */
function installHttpServer() {
	const mem = memoryTree();
	const prev = globalThis.XMLHttpRequest;
	globalThis.XMLHttpRequest = class {
		open(m, url, async) {
			// blob: reads belong to the File System Access host (helpers-blob-xhr.js)
			if (url.startsWith("blob:")) {
				this.blob = new prev();
				this.blob.open(m, url, async);
				return;
			}
			this.url = new URL(url, "http://host");
		}
		overrideMimeType() {}
		get responseText() {
			return this.blob ? this.blob.responseText : this.text;
		}
		set responseText(value) {
			this.text = value;
		}
		setRequestHeader(name, value) {
			if (name.toLowerCase() === "range") this.range = value;
		}
		getResponseHeader() {
			return null;
		}
		send() {
			if (this.blob) {
				this.blob.send();
				this.status = this.blob.status;
				return;
			}
			const { pathname, searchParams } = this.url;
			if (pathname === "/game/-/ls") {
				const dir = searchParams.get("dir") ?? "";
				const names = mem.isDirectorySync(dir) ? mem.listSync(dir) : [];
				const entries = names.map((name) => {
					const p = dir ? `${dir}/${name}` : name;
					const isDir = mem.isDirectorySync(p);
					return {
						name,
						dir: isDir,
						size: isDir ? 0 : mem.openSync(p).size,
						mtimeMs: isDir ? undefined : MTIME,
					};
				});
				this.status = 200;
				this.responseText = JSON.stringify(entries);
				return;
			}
			const rel = decodeURIComponent(pathname.slice("/game/".length));
			const bytes = mem.openSync(rel).bytes;
			const m = /bytes=(\d+)-(\d+)/.exec(this.range ?? "");
			const slice = m ? bytes.subarray(+m[1], +m[2] + 1) : bytes;
			this.status = m ? 206 : 200;
			this.responseText = String.fromCharCode(...slice);
		}
	};
	return () => {
		globalThis.XMLHttpRequest = prev;
	};
}

async function hosts(t) {
	const dir = mkdtempSync(join(tmpdir(), "grb-conform-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	for (const [p, c] of Object.entries(TREE)) {
		const abs = join(dir, p);
		if (c === null) mkdirSync(abs, { recursive: true });
		else {
			mkdirSync(dirname(abs), { recursive: true });
			writeFileSync(abs, c);
		}
	}
	const restoreBlob = installBlobXhr();
	t.after(restoreBlob);
	const web = new WebFilesystem(handleTree());
	await web.prepareSync();
	const save = new SaveFilesystem(memoryTree(), { root: async () => new MockDir("opfs") });
	await save.prepareSync();
	return {
		node: new NodeFilesystem(dir),
		memory: memoryTree(),
		web,
		save,
	};
}

/** What a query answered: a value, an opened file's name and size, or the error's code. */
function answer(fn) {
	try {
		const v = fn();
		if (v && typeof v === "object" && "readSync" in v) return { name: v.name, size: v.size };
		if (Array.isArray(v)) return [...v].sort();
		if (v instanceof Uint8Array) return [...v];
		return v;
	} catch (e) {
		return `throws ${e.code ?? e.name}`;
	}
}

const QUERIES = {
	"exists, any case": (f) => f.existsSync("DATA/area.bif"),
	"exists ./": (f) => f.existsSync("./Data/Area.BIF"),
	"exists ..": (f) => f.existsSync("Data/../chitin.key"),
	"exists .. above root": (f) => f.existsSync("../chitin.key"),
	"exists //": (f) => f.existsSync("Data//Area.BIF"),
	"exists trailing /": (f) => f.existsSync("Data/Area.BIF/"),
	"exists dir": (f) => f.existsSync("data"),
	"exists root": (f) => f.existsSync(""),
	"exists empty dir": (f) => f.existsSync("empty"),
	"exists missing": (f) => f.existsSync("missing"),
	"exists through a file": (f) => f.existsSync("chitin.key/x"),
	"isDirectory dir": (f) => f.isDirectorySync("data"),
	"isDirectory ./dir/": (f) => f.isDirectorySync("./override/sub/"),
	"isDirectory root": (f) => f.isDirectorySync(""),
	"isDirectory file": (f) => f.isDirectorySync("chitin.key"),
	"list root": (f) => f.listSync(""),
	"list ./override": (f) => f.listSync("./override"),
	"list empty": (f) => f.listSync("empty"),
	"list missing": (f) => f.listSync("missing"),
	"list a file": (f) => f.listSync("chitin.key"),
	"open, any case": (f) => f.openSync("data/area.bif"),
	"open ./ and ..": (f) => f.openSync("./override/sub/../../Data/AREA.bif"),
	"open missing": (f) => f.openSync("missing"),
	"open a directory": (f) => f.openSync("data"),
	"read 2@2": (f) => f.openSync("data/area.bif").readSync(2, 2),
	"read 0@EOF": (f) => f.openSync("data/area.bif").readSync(6, 0),
	"read past end": (f) => f.openSync("data/area.bif").readSync(4, 5),
	"read negative": (f) => f.openSync("data/area.bif").readSync(-1, 1),
	"mtime file": (f) => typeof f.modificationTimeSync("override/sub/x.ITM"),
	"mtime missing": (f) => f.modificationTimeSync("missing"),
};

test("UNI-1: splitGamePath drops empty and . components, .. pops and stops at the root", () => {
	assert.deepEqual(splitGamePath("./a//b/./c/"), ["a", "b", "c"]);
	assert.deepEqual(splitGamePath("a/b/../c"), ["a", "c"]);
	assert.deepEqual(splitGamePath("../../a"), ["a"]);
	assert.deepEqual(splitGamePath(""), []);
	assert.equal(normalizeGamePath("./Save/../save/000-Quick/"), "save/000-Quick");
});

test("every GameFilesystem host answers every query alike (UNI-1/2/3)", async (t) => {
	const all = await hosts(t);
	const restoreHttp = installHttpServer();
	t.after(restoreHttp);
	all.http = new HttpFilesystem("/game", { log: () => {} });
	const reference = all.memory;
	for (const [query, fn] of Object.entries(QUERIES)) {
		const want = answer(() => fn(reference));
		for (const [host, fs] of Object.entries(all)) {
			assert.deepEqual(
				answer(() => fn(fs)),
				want,
				`${query} on ${host}`,
			);
		}
	}
});

test("NAMELIST-1: a name is found alike with and without a listing", async (t) => {
	const all = await hosts(t);
	t.after(installHttpServer());
	t.after(() => setPlatformFilesystem(null));
	all.http = new HttpFilesystem("/game", { log: () => {} });
	const paths = {
		"Data/area.bif": "Data/Area.BIF",
		"Data/Area.BIF": "Data/Area.BIF",
		"CHITIN.key": "chitin.key",
		"Override/SUB/x.itm": "Override/sub/X.itm",
		"Override/sub/none.itm": "Override/sub/none.itm",
		"Data/../chitin.KEY": "Data/../chitin.KEY",
		"chitin.key/x": "chitin.key/x",
		Empty: "empty",
	};
	for (const [host, fs] of Object.entries(all)) {
		setPlatformFilesystem(fs);
		for (const [asked, stored] of Object.entries(paths))
			assert.equal(resolveCase(asked), stored, `${asked} on ${host}`);
		if (!fs.realNameSync) continue;
		assert.equal(fs.realNameSync("data/missing") ?? null, null, host);
	}
	for (const fs of [all.web, all.http]) {
		setPlatformFilesystem(fs);
		fs.listSync = () => assert.fail("a listing was built");
		assert.equal(resolveCase("Data/area.bif"), "Data/Area.BIF");
	}
});

test("UNI-5: the async forms answer like the sync ones", async (t) => {
	const { node, memory } = await hosts(t);
	for (const fs of [node, memory]) {
		assert.equal(await fs.exists("DATA"), true);
		assert.deepEqual((await fs.list("")).sort(), fs.listSync("").sort());
		await assert.rejects(fs.open("data"), { code: "ENOENT" });
		assert.equal((await fs.open("data/AREA.bif")).name, "Data/Area.BIF");
	}
});
