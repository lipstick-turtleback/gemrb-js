// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BlobRandomAccessFile } from "../src/blob-sync.js";
import { blockCache } from "../src/block-cache.js";
import {
	CachedFilesystem,
	cacheKey,
	IMPORT_MANIFEST,
	ImportedFilesystem,
} from "../src/cache-filesystem.js";
import { installBlobXhr, mockBlob } from "./helpers-blob-xhr.js";

/** Minimal in-memory OPFS: directories, files, writable streams, move, removeEntry. */
function fakeDir() {
	const entries = new Map();
	const dir = {
		kind: "directory",
		map: entries,
		async *entries() {
			yield* entries;
		},
		async getDirectoryHandle(name, { create } = {}) {
			let e = entries.get(name);
			if (!e) {
				if (!create) throw new Error("NotFound");
				e = fakeDir();
				entries.set(name, e);
			}
			return e;
		},
		async getFileHandle(name, { create } = {}) {
			let e = entries.get(name);
			if (!e) {
				if (!create) throw new Error("NotFound");
				e = fakeFile(dir, name);
				entries.set(name, e);
			}
			return e;
		},
		async removeEntry(name) {
			if (!entries.delete(name)) throw new Error("NotFound");
		},
	};
	return dir;
}
function fakeFile(parent, name) {
	let curParent = parent;
	let curName = name;
	const f = {
		kind: "file",
		bytes: new Uint8Array(0),
		lastModified: 0,
		async getFile() {
			const file = mockBlob(f.bytes);
			file.lastModified = f.lastModified;
			return file;
		},
		async createWritable() {
			const chunks = [];
			return {
				async write(data) {
					chunks.push(data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data);
				},
				async close() {
					f.bytes = Buffer.concat(chunks);
					f.lastModified = Date.now();
				},
				async abort() {},
			};
		},
		async move(dest, newName) {
			curParent.map.delete(curName);
			dest.map.set(newName, f);
			curName = newName;
			curParent = dest;
		},
	};
	return f;
}

function innerFs(files) {
	const opened = [];
	return {
		opened,
		async open(rel) {
			opened.push(rel);
			const bytes = files[rel.toLowerCase()];
			if (!bytes) throw new Error("ENOENT");
			return {
				name: rel,
				size: bytes.length,
				async read(o, l) {
					return bytes.slice(o, o + l);
				},
				async close() {},
			};
		},
		async exists(rel) {
			return rel.toLowerCase() in files;
		},
		async list() {
			return Object.keys(files);
		},
	};
}

test("miss reads the inner fs and fills the cache; the next open never touches the inner fs", async () => {
	const root = fakeDir();
	const inner = innerFs({ "data/a.bif": Uint8Array.from([1, 2, 3, 4, 5]) });
	const mtime = new Date("2025-01-01T12:34:56.000Z").getTime();
	inner.modificationTimeSync = (path) => (path.toLowerCase() === "data/a.bif" ? mtime : null);
	const fs = new CachedFilesystem(inner, { namespace: "http://x/game", root: async () => root });
	assert.equal(fs.modificationTimeSync("DATA/A.BIF"), mtime);

	const first = await fs.open("data/A.bif");
	assert.deepEqual([...(await first.read(1, 3))], [2, 3, 4]);
	await fs.settle();
	assert.equal(fs.stats.misses, 1);
	assert.equal(fs.stats.storedFiles, 1);

	const second = await fs.open("DATA/a.bif");
	assert.deepEqual([...(await second.read(0, 5))], [1, 2, 3, 4, 5]);
	assert.equal(fs.stats.hits, 1);
	assert.equal(inner.opened.length, 1, "inner opened only on the miss");
});

test("cache wins over the inner fs even when the inner fs would now fail (priority: cache first)", async () => {
	const root = fakeDir();
	const bytes = Uint8Array.from([9, 9, 9]);
	const warm = new CachedFilesystem(innerFs({ "k.key": bytes }), {
		namespace: "n",
		root: async () => root,
	});
	await (await warm.open("k.key")).close();
	await warm.settle();
	const cold = new CachedFilesystem(innerFs({}), { namespace: "n", root: async () => root });
	assert.deepEqual([...(await (await cold.open("k.key")).read(0, 3))], [9, 9, 9]);
});

test("oversize files and quota-limited stores are skipped", async () => {
	const root = fakeDir();
	const inner = innerFs({ "big.bif": new Uint8Array(100), "ok.2da": new Uint8Array(10) });
	const fs = new CachedFilesystem(inner, {
		namespace: "n",
		root: async () => root,
		maxFileBytes: 50,
		estimate: async () => ({ usage: 0, quota: 1000 }),
	});
	await fs.open("big.bif");
	await fs.open("ok.2da");
	await fs.settle();
	assert.equal(fs.stats.skipped, 1);
	assert.equal(fs.stats.storedFiles, 1);

	const tight = new CachedFilesystem(innerFs({ "x.bif": new Uint8Array(100) }), {
		namespace: "t",
		root: async () => root,
		estimate: async () => ({ usage: 950, quota: 1000 }),
	});
	await tight.open("x.bif");
	await tight.settle();
	assert.equal(tight.stats.storedFiles, 0, "quota guard stops the copy");
});

test("storage unavailable behaves as a pass-through; clear() drops the namespace", async () => {
	const broken = new CachedFilesystem(innerFs({ "a.bin": Uint8Array.from([1]) }), {
		namespace: "n",
		root: async () => {
			throw new Error("no OPFS");
		},
	});
	assert.deepEqual([...(await (await broken.open("a.bin")).read(0, 1))], [1]);
	await broken.settle();

	const root = fakeDir();
	const fs = new CachedFilesystem(innerFs({ "a.bin": Uint8Array.from([1]) }), {
		namespace: "n",
		root: async () => root,
	});
	await fs.open("a.bin");
	await fs.settle();
	await fs.clear();
	await fs.open("a.bin");
	assert.equal(fs.stats.hits, 0);
});

test("cacheKey is flat, case-folded and OPFS-safe", () => {
	assert.equal(cacheKey("Data/Areas.BIF"), cacheKey("data/areas.bif"));
	assert.ok(!cacheKey("data/a b.bif").includes("/"));
	assert.ok(!cacheKey("data/a b.bif").includes("%"));
});

test("sync reads: OPFS hits come from the prepareSync index; misses read the source and fill the cache", async () => {
	const restore = installBlobXhr();
	try {
		const bytes = new Uint8Array([10, 11, 12, 13]);
		const root = fakeDir();
		const inner = innerFs({ "data/a.bif": bytes });
		let sourceReads = 0; // opening asks for size and date only
		inner.openSync = (rel) => {
			const b = { "data/a.bif": bytes }[rel.toLowerCase()];
			return {
				name: rel,
				size: b.length,
				readSync(o, l) {
					sourceReads++;
					return b.slice(o, o + l);
				},
				async read(o, l) {
					return b.slice(o, o + l);
				},
			};
		};
		const fs = new CachedFilesystem(inner, { namespace: "n", root: async () => root });
		await fs.prepareSync();
		assert.deepEqual([...fs.openSync("data/a.bif").readSync(1, 2)], [11, 12]); // miss → source
		assert.equal(sourceReads, 1);
		await fs.settle(); // background copy through the source's async open
		assert.deepEqual([...fs.openSync("DATA/A.BIF").readSync(0, 4)], [10, 11, 12, 13]); // hit → OPFS
		assert.equal(sourceReads, 1, "a cached file never reads the source again");
		assert.equal(fs.stats.hits, 1);
		// a fresh session indexes the stored copy at prepareSync
		const next = new CachedFilesystem(inner, { namespace: "n", root: async () => root });
		await next.prepareSync();
		assert.deepEqual([...next.openSync("data/a.bif").readSync(3, 1)], [13]);
		assert.equal(sourceReads, 1);
	} finally {
		restore();
	}
});

test("COPYBLOCKS-1: what was read of the original is still there when its copy takes over", async () => {
	const restore = installBlobXhr();
	try {
		const bytes = new Uint8Array([10, 11, 12, 13]);
		const root = fakeDir();
		const inner = innerFs({ "data/a.bif": bytes });
		const original = new BlobRandomAccessFile(mockBlob(bytes), "a");
		inner.openSync = () => original;
		const fs = new CachedFilesystem(inner, { namespace: "n", root: async () => root });
		await fs.prepareSync();
		await fs.openSync("data/a.bif").willNeed(0, 4);
		await fs.settle();
		const copy = fs.openSync("data/a.bif");
		assert.equal(fs.stats.hits, 1, "the copy is in use");
		const before = blockCache.stats.fetches;
		assert.equal(copy.willNeed(0, 4), null);
		assert.deepEqual([...copy.readSync(0, 4)], [...bytes]);
		assert.equal(blockCache.stats.fetches, before, "nothing is read twice");
	} finally {
		restore();
	}
});

test("COPYQUEUE-1: background copies go one at a time, and a failed one does not stop the next", async () => {
	const root = fakeDir();
	const files = { "a.bif": 1, "b.bif": 2, "c.bif": 3 };
	const inner = innerFs({});
	const [opened, logged] = [[], []];
	const waiting = new Map();
	inner.openSync = (rel) => ({ name: rel, size: 1, readSync: () => Uint8Array.of(files[rel]) });
	inner.open = (rel) => {
		opened.push(rel);
		return new Promise((resolve, reject) => waiting.set(rel, { resolve, reject }));
	};
	const fs = new CachedFilesystem(inner, {
		namespace: "q",
		root: async () => root,
		log: (level, text) => logged.push([level, text]),
	});
	await fs.prepareSync();
	const turn = () => new Promise(setImmediate);
	for (const name of ["a.bif", "b.bif", "c.bif", "a.bif"]) fs.openSync(name);
	await turn();
	assert.deepEqual(opened, ["a.bif"], "the others wait for it");
	waiting.get("a.bif").reject(new Error("no connection"));
	await turn();
	assert.deepEqual(opened, ["a.bif", "b.bif"]);
	waiting.get("b.bif").resolve({ size: 1, read: async () => Uint8Array.of(2) });
	for (let i = 0; i < 50 && opened.length < 3; i++) await turn();
	waiting.get("c.bif").resolve({ size: 1, read: async () => Uint8Array.of(3) });
	await fs.settle();
	assert.deepEqual([fs.stats.storedFiles, fs.inflight.size], [2, 0]);
	assert.ok(
		logged.some(([level, text]) => level === "warning" && /a\.bif.*no connection/.test(text)),
	);
});

test("importAll copies the whole install once; ImportedFilesystem then boots from OPFS alone", async () => {
	const restore = installBlobXhr();
	try {
		const tree = {
			"Chitin.key": new Uint8Array([1, 2]),
			"data/Areas.bif": new Uint8Array([3, 4, 5]),
			"override/Helm.bam": new Uint8Array([6]),
			"movies/intro.mve": new Uint8Array([7, 7, 7]),
		};
		const lower = Object.fromEntries(Object.entries(tree).map(([k, v]) => [k.toLowerCase(), v]));
		const inner = innerFs(lower);
		const children = (rel) => {
			const pre = rel ? `${rel}/` : "";
			const names = new Set();
			for (const k of Object.keys(tree))
				if (k.startsWith(pre)) names.add(k.slice(pre.length).split("/")[0]);
			return [...names];
		};
		inner.listSync = children;
		inner.isDirectorySync = (rel) => !(rel in tree) && children(rel).length > 0;
		const sourceMtimes = {
			"Chitin.key": new Date("2025-01-01T12:34:56.000Z").getTime(),
			"data/Areas.bif": new Date("2024-02-03T04:05:06.000Z").getTime(),
			"override/Helm.bam": new Date("2023-03-04T05:06:07.000Z").getTime(),
		};
		inner.modificationTimeSync = (rel) => sourceMtimes[rel] ?? null;
		inner.openSync = (rel) => ({
			name: rel,
			size: tree[rel].length,
			readSync: (o, l) => tree[rel].slice(o, o + l),
		});
		const root = fakeDir();
		const fs = new CachedFilesystem(inner, { namespace: "folder:BG2", root: async () => root });
		const progress = [];
		const result = await fs.importAll({ label: "BG2", onProgress: (p) => progress.push(p.done) });
		assert.equal(result.files, 3, "movies/ is excluded by default");
		assert.deepEqual(result.skipped, []);
		assert.deepEqual(progress, [1, 2, 3]);

		const listed = await ImportedFilesystem.list(async () => root);
		assert.equal(listed.length, 1);
		assert.equal(listed[0].label, "BG2");
		assert.equal(listed[0].files, 3);
		const fromList = new ImportedFilesystem(listed[0].namespace, {
			encoded: true,
			root: async () => root,
		});
		await fromList.prepareSync();
		assert.equal(fromList.existsSync("chitin.key"), true, "list() namespaces reopen as-is");

		const offline = new ImportedFilesystem("folder:BG2", { root: async () => root });
		await offline.prepareSync();
		assert.equal(offline.existsSync("CHITIN.KEY"), true);
		assert.equal(offline.modificationTimeSync("CHITIN.KEY"), sourceMtimes["Chitin.key"]);
		assert.equal(offline.modificationTimeSync("data/areas.bif"), sourceMtimes["data/Areas.bif"]);
		assert.equal(offline.modificationTimeSync("movies/intro.mve"), null);
		assert.equal(offline.isDirectorySync("DATA"), true);
		assert.deepEqual(offline.listSync("data"), ["Areas.bif"]);
		assert.equal(offline.existsSync("movies/intro.mve"), false);
		assert.deepEqual([...offline.openSync("data/areas.bif").readSync(1, 2)], [4, 5]);
		assert.throws(
			() => offline.openSync("data/nope.bif"),
			(e) => e.code === "ENOENT",
		);
	} finally {
		restore();
	}
});

test("HOST-1: a broken manifest reports through the log hook, not a TypeError", async () => {
	// r2089 HOST-1 — readManifest's catch calls the instance `log`, which the
	// constructor never set, so the diagnostic path threw `this.log is not a
	// function` and hid the real cause (rule 12).
	const root = fakeDir();
	const top = await root.getDirectoryHandle("grb-cache", { create: true });
	const dir = await top.getDirectoryHandle("broken", { create: true });
	const manifest = await dir.getFileHandle(IMPORT_MANIFEST, { create: true });
	const writer = await manifest.createWritable();
	await writer.write(new TextEncoder().encode("{not json"));
	await writer.close();

	const logged = [];
	const offline = new ImportedFilesystem("broken", {
		root: async () => root,
		log: (level, msg) => logged.push([level, msg]),
	});
	await assert.rejects(
		() => offline.prepareSync(),
		(e) => e.message.includes("No imported game") && !/this\.log/.test(e.message),
	);
	assert.ok(
		logged.some(([, msg]) => msg.includes("import manifest unreadable")),
		"the rejected manifest names its cause",
	);

	// A filesystem built without a hook still reports instead of throwing.
	const bare = new ImportedFilesystem("broken", { root: async () => root });
	await assert.rejects(() => bare.prepareSync(), /No imported game/);
});

test("ImportedFilesystem falls back to stored mtimes only when legacy manifests omit them", async () => {
	const root = fakeDir();
	const top = await root.getDirectoryHandle("grb-cache", { create: true });
	const dir = await top.getDirectoryHandle("legacy", { create: true });
	const entries = [];
	for (const [path, mtime] of [
		["data/fallback.bif", undefined],
		["data/unknown.bif", null],
	]) {
		const handle = await dir.getFileHandle(cacheKey(path), { create: true });
		const writer = await handle.createWritable();
		await writer.write(Uint8Array.from([1, 2, 3]));
		await writer.close();
		handle.lastModified = 123456789;
		entries.push({ path, dir: false, size: 3, ...(mtime === undefined ? {} : { mtime }) });
	}
	const manifest = await dir.getFileHandle(IMPORT_MANIFEST, { create: true });
	const writer = await manifest.createWritable();
	await writer.write(new TextEncoder().encode(JSON.stringify({ entries })));
	await writer.close();

	const offline = new ImportedFilesystem("legacy", { root: async () => root });
	await offline.prepareSync();
	assert.equal(offline.modificationTimeSync("data/fallback.bif"), 123456789);
	assert.equal(offline.modificationTimeSync("data/unknown.bif"), null);
});

/** A prepared source whose files can be changed: `{ path: { bytes, date } }`. */
function livingFs(files) {
	const inner = innerFs({});
	const at = (rel) => files[rel.toLowerCase()];
	inner.open = async (rel) => ({
		name: rel,
		size: at(rel).bytes.length,
		read: async (o, l) => at(rel).bytes.slice(o, o + l),
	});
	inner.openSync = (rel) => ({
		name: rel,
		size: at(rel).bytes.length,
		readSync: (o, l) => at(rel).bytes.slice(o, o + l),
	});
	inner.modificationTimeSync = (rel) => at(rel).date;
	return inner;
}

test("CACHENAME-1: two games in folders of one name do not share copies, and the first keeps its place", async () => {
	const restore = installBlobXhr();
	try {
		const root = fakeDir();
		const games = {
			bg2: { "chitin.key": Uint8Array.of(2, 2), "data/a.bif": Uint8Array.of(20, 21) },
			bg1: { "chitin.key": Uint8Array.of(1, 1), "data/a.bif": Uint8Array.of(10, 11) },
		};
		/** A visit: the bytes of the archive as the game gets them, twice, so that the second may come from a copy. */
		const visit = async (game, identity = "chitin.key") => {
			const files = Object.entries(games[game]).map(([name, bytes]) => [name, { bytes, date: 1 }]);
			const options = { namespace: "folder:game", identity, root: async () => root };
			const fs = new CachedFilesystem(livingFs(Object.fromEntries(files)), options);
			await fs.prepareSync();
			fs.openSync("chitin.key");
			const first = [...fs.openSync("data/a.bif").readSync(0, 2)];
			await fs.settle();
			const second = [...fs.openSync("data/a.bif").readSync(0, 2)];
			return { first, second, hits: fs.stats.hits, namespace: fs.namespace };
		};
		const bg2 = await visit("bg2");
		assert.equal(bg2.namespace, cacheKey("folder:game"));
		const bg1 = await visit("bg1");
		assert.deepEqual(
			[bg1.first, bg1.second],
			[
				[10, 11],
				[10, 11],
			],
		);
		assert.match(bg1.namespace, /^folder_3Agame-[0-9a-f]{16}$/);
		const again = await visit("bg2");
		assert.deepEqual([again.first, again.namespace], [[20, 21], bg2.namespace]);
		assert.equal(again.hits, 3, "all from the copies of its first visit");
		// without a key file to go by, the second game is handed the files of the first: the finding
		assert.deepEqual((await visit("bg1", null)).first, [20, 21]);
	} finally {
		restore();
	}
});

test("CACHENAME-1: a file that a mod changed is copied again, once", async () => {
	const restore = installBlobXhr();
	try {
		const root = fakeDir();
		const files = {
			"dialog.tlk": { bytes: Uint8Array.of(1, 2), date: 1 },
			"longer.bif": { bytes: Uint8Array.of(3), date: 1 },
			"same.bif": { bytes: Uint8Array.of(4), date: 1 },
		};
		const read = async () => {
			const options = { namespace: "folder:BG", root: async () => root };
			const fs = new CachedFilesystem(livingFs(files), options);
			await fs.prepareSync();
			const seen = Object.keys(files).map((name) => {
				const file = fs.openSync(name);
				return [...file.readSync(0, file.size)];
			});
			await fs.settle();
			return { seen, hits: fs.stats.hits, outdated: fs.stats.outdated };
		};
		await read();
		assert.deepEqual(await read(), { seen: [[1, 2], [3], [4]], hits: 3, outdated: 0 });

		await new Promise((resolve) => setTimeout(resolve, 5));
		files["dialog.tlk"] = { bytes: Uint8Array.of(8, 9), date: Date.now() }; // of the same size, but newer
		files["longer.bif"] = { bytes: Uint8Array.of(5, 6, 7), date: 1 }; // of an old date, but longer
		files["same.bif"].date = Date.now() + 1e9; // a date in the future says nothing
		await new Promise((resolve) => setTimeout(resolve, 5));
		const now = [[8, 9], [5, 6, 7], [4]];
		assert.deepEqual(await read(), { seen: now, hits: 1, outdated: 2 });
		assert.deepEqual(await read(), { seen: now, hits: 3, outdated: 0 });
	} finally {
		restore();
	}
});
