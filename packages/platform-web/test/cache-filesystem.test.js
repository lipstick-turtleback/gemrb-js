import assert from "node:assert/strict";
import test from "node:test";
import { CachedFilesystem, cacheKey, ImportedFilesystem } from "../src/cache-filesystem.js";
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
		async getFile() {
			return mockBlob(f.bytes);
		},
		async createWritable() {
			const chunks = [];
			return {
				async write(data) {
					chunks.push(data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data);
				},
				async close() {
					f.bytes = Buffer.concat(chunks);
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
	const fs = new CachedFilesystem(inner, { namespace: "http://x/game", root: async () => root });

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
		let syncOpens = 0;
		inner.openSync = (rel) => {
			syncOpens++;
			const b = { "data/a.bif": bytes }[rel.toLowerCase()];
			return {
				name: rel,
				size: b.length,
				readSync: (o, l) => b.slice(o, o + l),
				async read(o, l) {
					return b.slice(o, o + l);
				},
			};
		};
		const fs = new CachedFilesystem(inner, { namespace: "n", root: async () => root });
		await fs.prepareSync();
		assert.deepEqual([...fs.openSync("data/a.bif").readSync(1, 2)], [11, 12]); // miss → source
		assert.equal(syncOpens, 1);
		await fs.settle(); // background copy through the source's async open
		assert.deepEqual([...fs.openSync("DATA/A.BIF").readSync(0, 4)], [10, 11, 12, 13]); // hit → OPFS
		assert.equal(syncOpens, 1, "a cached file never touches the source again");
		assert.equal(fs.stats.hits, 1);
		// a fresh session indexes the stored copy at prepareSync
		const next = new CachedFilesystem(inner, { namespace: "n", root: async () => root });
		await next.prepareSync();
		assert.deepEqual([...next.openSync("data/a.bif").readSync(3, 1)], [13]);
		assert.equal(syncOpens, 1);
	} finally {
		restore();
	}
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
