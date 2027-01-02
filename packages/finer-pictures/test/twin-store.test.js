// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	createTwinStore,
	fingerprint,
	forgetOldStores,
	isSuper,
	PICTURE_VERSIONS,
	remembering,
} from "../src/making/twin-store.js";

/** The browser's database, as a map. */
function memoryDisk() {
	const pictures = new Map();
	const entries = new Map();
	return {
		pictures,
		entries,
		list: async () => structuredClone([...entries.values()]),
		read: async (key) => pictures.get(key),
		async change({ entries: more, bytes, gone }) {
			for (const [key, value] of bytes) pictures.set(key, value);
			for (const entry of more) entries.set(entry.key, structuredClone(entry));
			for (const key of gone) {
				pictures.delete(key);
				entries.delete(key);
			}
		},
	};
}
/** Bytes that do not pack well, so that sizes add up. */
const noise = (size, seed) => {
	let v = seed;
	return Uint8Array.from({ length: size }, () => {
		v = (Math.imul(v, 1103515245) + 12345) >>> 0;
		return v >>> 16;
	});
};

test("a picture is there on the next visit, as it was", async () => {
	const disk = memoryDisk();
	const art = noise(4000, 5);
	const first = createTwinStore(() => disk, 1e6, assert.fail);
	assert.equal(await first.get("a"), null);
	first.put("a", art);
	first.put("a", art);
	await first.written;
	const second = createTwinStore(() => disk, 1e6, assert.fail);
	assert.equal(second.has("b"), true, "nobody knows before the list is read");
	assert.deepEqual(await second.get("a"), art);
	assert.equal(second.has("b"), false);
	assert.equal(second.size, first.size);
});

test("the store keeps to its limit, and what was used last stays", async () => {
	const disk = memoryDisk();
	let day = 0;
	const now = () => day * 86_400_001;
	const store = createTwinStore(() => disk, 10_000, assert.fail, { now });
	await store.opened;
	for (; day < 9; day++) {
		store.put(`p${day}`, noise(1000, day + 1));
		await store.written;
	}
	await store.get("p0"); // looked at again, so it is not the oldest
	for (; day < 40; day++) {
		await store.get("p0");
		store.put(`p${day}`, noise(1000, day + 1));
		await store.written;
		assert.ok(store.size <= 10_000);
	}
	assert.ok(disk.pictures.has("p0") && disk.pictures.has("p39"));
	assert.equal(disk.pictures.has("p1"), false);
	assert.deepEqual([...disk.pictures.keys()].sort(), [...disk.entries.keys()].sort());
});

test("pictures that come faster than they are written do not pile up", async () => {
	const disk = memoryDisk();
	const store = createTwinStore(() => disk, 1e6, assert.fail);
	await store.opened;
	for (let i = 0; i < 1000; i++) store.put(`p${i}`, noise(10, i));
	await store.written;
	assert.equal(disk.pictures.size, 200);
});

test("a browser that refuses is heard of once, and nothing else changes", async () => {
	for (const broken of [
		() => {
			throw new Error("no room");
		},
		() => ({ list: () => Promise.reject(new Error("no room")) }),
		() => ({ ...memoryDisk(), change: () => Promise.reject(new Error("no room")) }),
	]) {
		const said = [];
		const store = createTwinStore(broken, 1e6, (why) => said.push(why));
		await store.opened;
		for (const key of ["a", "b"]) {
			store.put(key, noise(10, 1));
			await store.written;
		}
		if (!said.length) assert.fail("silent");
		assert.equal(await store.get("a"), null);
		assert.equal(store.has("a"), false);
		assert.deepEqual(said, ["no room"]);
	}
});

test("each picture is made once, whatever the visit", async () => {
	const disk = memoryDisk();
	let made = 0;
	const scale = (rgba) => {
		made++;
		return () => Uint8Array.of(...rgba, 9);
	};
	const visit = async (rgba, recipe = "1", ...rest) => {
		const store = createTwinStore(() => disk, 1e6, assert.fail);
		const finish = remembering(scale, recipe, store)(rgba, 1, 1, ...rest);
		let out = finish();
		// bound: a read is done after a few turns
		for (let i = 0; i < 100 && out === null; i++) {
			await new Promise((done) => setTimeout(done, 1));
			out = finish();
		}
		await store.written;
		return [...out];
	};
	const red = Uint8Array.of(255, 0, 0, 255);
	assert.deepEqual(await visit(red), [255, 0, 0, 255, 9]);
	assert.deepEqual(await visit(red), [255, 0, 0, 255, 9]);
	assert.equal(made, 1);
	await visit(Uint8Array.of(254, 0, 0, 255));
	await visit(red, "2");
	await visit(red, "1", 5, 5);
	assert.equal(made, 4, "another picture, another way to make it, another size");
});

test("what cannot be made is not kept", async () => {
	const disk = memoryDisk();
	const store = createTwinStore(() => disk, 1e6, assert.fail);
	await store.opened;
	assert.equal(
		remembering(() => () => undefined, "1", store)(new Uint8Array(4), 1, 1)(),
		undefined,
	);
	await store.written;
	assert.equal(disk.pictures.size, 0);
});

test("a name follows every bit of a picture, in any part of memory", () => {
	const art = noise(400, 3);
	const names = new Set([fingerprint(art)]);
	for (let bit = 0; bit < 3200; bit++) {
		const other = art.slice();
		other[bit >> 3] ^= 1 << (bit & 7);
		names.add(fingerprint(other));
	}
	for (let pixel = 1; pixel < 100; pixel++) {
		const other = art.slice(); // two changes that a simple sum would lose
		other[3] ^= 128;
		other[pixel * 4 + 3] ^= 128;
		names.add(fingerprint(other));
	}
	assert.equal(names.size, 1 + 3200 + 99);
	const moved = new Uint8Array(401);
	moved.set(art, 1);
	assert.equal(fingerprint(moved.subarray(1)), fingerprint(art));
});

test("a picture is kept before anybody shows it, once, however many wait", async () => {
	const disk = memoryDisk();
	const store = createTwinStore(() => disk, 1e6, assert.fail);
	let made = 0;
	const scale = remembering((rgba) => () => (made++, noise(rgba.length * 4, rgba[0])), "1", store);
	const wait = async (finish) => {
		for (let i = 0; i < 5000; i++) {
			const answer = finish();
			if (answer !== null) return answer;
			await new Promise((done) => setTimeout(done, 1));
		}
		return assert.fail("no answer");
	};
	const art = Array.from({ length: 300 }, (_, i) => noise(16, i + 1));
	const answers = await Promise.all(
		art.map((rgba) => wait(scale.keep({ show: false }, rgba, 2, 2))),
	);
	assert.ok(answers.every(({ size, fresh }) => size > 0 && fresh));
	assert.equal(
		disk.pictures.size,
		new Set(art.map(fingerprint)).size,
		"more than may wait in play",
	);
	const again = await wait(scale.keep({ show: false }, art[0], 2, 2));
	assert.deepEqual([again.fresh, again.pixels], [false, null]);
	const before = made;
	const shown = scale(art[0], 2, 2);
	assert.deepEqual(await wait(shown), noise(64, art[0][0]));
	assert.equal(made, before, "the game takes the one that was kept");
	const refused = createTwinStore(
		() => ({ list: () => Promise.reject(new Error("no")) }),
		1,
		() => {},
	);
	const lost = remembering(() => () => noise(64, 1), "1", refused).keep(
		{ show: false },
		art[0],
		2,
		2,
	);
	assert.equal((await wait(lost)).size, 0);
	const unable = remembering(() => () => undefined, "1", store).keep(
		{ show: false },
		noise(16, 999),
		2,
		2,
	);
	assert.equal(await wait(unable), undefined);
});

test("pictures kept before their rows had a width still open", async () => {
	const disk = memoryDisk();
	const art = noise(64, 3);
	const store = createTwinStore(() => disk, 1e6, assert.fail);
	store.put("old", art); // the opening is not over, so nothing is kept yet
	await store.opened;
	store.put("old", art);
	store.put("new", art, 4);
	await store.written;
	assert.equal(disk.entries.get("old").width, undefined);
	const next = createTwinStore(() => disk, 1e6, assert.fail);
	assert.deepEqual([await next.get("old"), await next.get("new")], [art, art]);
});

test("pictures are written in batches, and one that does not fit is not written at all", async () => {
	const disk = memoryDisk();
	const batches = [];
	const { change } = disk;
	disk.change = async (what) => {
		batches.push([what.entries.length, what.gone.length]);
		return change(what);
	};
	const store = createTwinStore(() => disk, 1e6, assert.fail);
	await store.opened;
	for (let i = 0; i < 40; i++) store.put(`k${i}`, noise(64, i + 1));
	await store.written;
	assert.ok(batches.length <= 4, `${batches.length} writes for 40 pictures`);
	assert.equal(disk.pictures.size, 40);
	assert.equal(disk.entries.size, 40, "each can be read by itself");
	const small = createTwinStore(memoryDisk, 1000, assert.fail);
	await small.opened;
	for (let i = 0; i < 40; i++) small.put(`k${i}`, noise(400, i + 1));
	await small.written;
	assert.ok(small.sizeOf("k39") > 0 && small.sizeOf("k0") === 0, "the oldest make room");
});

test("the space of what is no longer kept goes back to the player", () => {
	const gone = [];
	const said = [];
	forgetOldStores((why) => said.push(why), {
		deleteDatabase: (name) => {
			gone.push({ name, error: { message: "locked" } });
			return gone.at(-1);
		},
	});
	assert.deepEqual(
		gone.map(({ name }) => name),
		["grb-twins-creatures", "grb-twins-outlines"],
	);
	gone[0].onerror();
	assert.deepEqual(said, ["grb-twins-creatures stays on the disk: locked"]);
	forgetOldStores(assert.fail, undefined);
});

test("of two qualities one is kept, and the game shows the better", async () => {
	const disk = memoryDisk();
	const store = createTwinStore(() => disk, 1e6, assert.fail);
	const made = [];
	const way = (id) => () => () => {
		made.push(id);
		return new Uint8Array(64).fill(id);
	};
	const better = { scale: way(9), recipe: PICTURE_VERSIONS.icons.super };
	const scale = remembering(way(2), "2", store, better);
	const wait = async (finish) => {
		for (let i = 0; i < 2000; i++) {
			const answer = finish();
			if (answer !== null) return answer;
			await new Promise((done) => setTimeout(done, 1));
		}
		return assert.fail("no answer");
	};
	const art = noise(16, 3);
	const names = () => [...disk.entries.keys()].map((key) => key.split(",")[0]);
	assert.equal((await wait(scale(art, 2, 2)))[0], 2, "in play the fast one makes it");
	const prepared = await wait(scale.keep({ show: true, quality: "super" }, art, 2, 2));
	assert.deepEqual([prepared.fresh, prepared.pixels[0]], [true, 9]);
	await store.written;
	assert.deepEqual(names(), [PICTURE_VERSIONS.icons.super], "the other is off the disk");
	assert.equal(store.size, disk.entries.values().next().value.size);
	assert.equal(isSuper(prepared), true);
	assert.equal((await wait(scale(art, 2, 2)))[0], 9);
	const next = remembering(
		way(2),
		"2",
		createTwinStore(() => disk, 1e6, assert.fail),
		better,
	);
	assert.equal((await wait(next(art, 2, 2)))[0], 9, "on the next visit, before the list is read");
	assert.deepEqual(made, [2, 9], "each made once");
	const again = await wait(scale.keep({ show: false, quality: "super" }, art, 2, 2));
	assert.equal(again.fresh, false);
	await wait(scale.keep({ show: false, quality: "fast" }, art, 2, 2));
	await store.written;
	assert.deepEqual(names(), ["2"], "and back, when the player asks for it");
	assert.equal((await wait(scale(art, 2, 2)))[0], 2);
});

test("pictures made in a way that is over are deleted, the others stay", async () => {
	const disk = memoryDisk();
	const first = createTwinStore(() => disk, 1e6, assert.fail);
	const { fast, super: best } = PICTURE_VERSIONS.icons;
	for (const recipe of ["2", fast, "s1", best])
		await first.save(`${recipe},2,2,aa`, noise(64, 5), 4);
	const store = createTwinStore(() => disk, 1e6, assert.fail);
	await store.opened;
	store.only(Object.values(PICTURE_VERSIONS.icons));
	await store.written;
	assert.deepEqual([...disk.pictures.keys()], [`${fast},2,2,aa`, `${best},2,2,aa`]);
	assert.equal(
		store.size,
		[...disk.entries.values()].reduce((sum, { size }) => sum + size, 0),
	);
});

test("games share a picture, and the store remembers who has used it", async () => {
	const disk = memoryDisk();
	const open = async (game) => {
		const store = createTwinStore(() => disk, 1e6, assert.fail, { playing: () => game });
		await store.opened;
		return store;
	};
	const pixels = new Uint8Array(16).fill(7);
	const games = async () => (await disk.list()).map(({ games }) => games);
	await (await open("")).save("1,1,1,a", pixels, 2);
	assert.deepEqual(await games(), [undefined], "a page that names no game claims nothing");
	const first = await open("bg2");
	await first.get("1,1,1,a");
	await first.get("1,1,1,a");
	assert.deepEqual(await games(), [["bg2"]]);
	await (await open("bg1")).note("1,1,1,a", { name: "RING", title: null, kind: "icons" });
	assert.deepEqual(await games(), [["bg2", "bg1"]], "also when it is only found to be there");
});
