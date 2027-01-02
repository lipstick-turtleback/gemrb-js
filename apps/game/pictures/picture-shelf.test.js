// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createTwinStore, PICTURE_VERSIONS } from "@gemrb-js/finer-pictures";
import {
	bundles,
	ofGame,
	openShelf,
	qualityOf,
	samplesOf,
	search,
	totals,
} from "./picture-shelf.js";

const { fast: FAST, super: SUPER } = PICTURE_VERSIONS.icons;

/** The browser's databases in memory. */
function disks() {
	const all = new Map();
	return (name) => {
		if (!all.has(name)) {
			const [list, pictures] = [new Map(), new Map()];
			all.set(name, {
				list: async () => [...list.values()],
				read: async (key) => pictures.get(key),
				async change({ entries, bytes, gone }) {
					for (const entry of entries) list.set(entry.key, { ...entry });
					for (const [key, value] of bytes) pictures.set(key, value);
					for (const key of gone) for (const store of [list, pictures]) store.delete(key);
				},
				async clear() {
					for (const store of [list, pictures]) store.clear();
				},
			});
		}
		return all.get(name);
	};
}
const pixels = (w, h, value) => new Uint8Array(w * h * 4).fill(value);

test("the shelf has everything the browser keeps, by name, and the unnamed last", async () => {
	const open = disks();
	const store = (name) => createTwinStore(() => open(`grb-twins-${name}`), 1e6, assert.fail);
	const [windows, icons] = [store("windows"), store("icons")];
	await windows.save("2,5,4,aa", pixels(10, 8, 1), 10, {
		name: "GUIINV8",
		title: null,
		kind: "windows",
	});
	await icons.save(`${FAST},9,9,6,4,bb`, pixels(6, 4, 2), 6, {
		name: "SW1H10",
		title: "Long Sword +10",
		kind: "icons",
	});
	await icons.save(`${FAST},9,9,6,4,cc`, pixels(6, 4, 3), 6, {
		name: "SW1H04",
		title: "Long Sword +2",
		kind: "figures",
	});
	await icons.save(`${FAST},3,2,dd`, pixels(6, 4, 4), 6);
	await icons.save("2,3,2,ee", pixels(6, 4, 4), 6); // made in a way that is over
	const shelf = await openShelf(open);
	assert.deepEqual(
		shelf.entries.map(({ title, name, w, h, kind }) => [title ?? name, w, h, kind]),
		[
			["GUIINV8", 10, 8, "windows"],
			["Long Sword +2", 6, 4, "figures"],
			["Long Sword +10", 6, 4, "icons"],
			[undefined, 6, 4, "icons"],
		],
	);
	assert.deepEqual(await shelf.read(shelf.entries[1]), { rgba: pixels(6, 4, 3), w: 6, h: 4 });
	assert.deepEqual(
		[...totals(shelf.entries)].map(([id, { pictures }]) => [id, pictures]),
		[
			["windows", 1],
			["icons", 2],
			["figures", 1],
		],
	);
	const names = (kind, query) => search(shelf.entries, kind, query).map(({ name }) => name);
	assert.deepEqual(names("", "SWORD long"), ["SW1H04", "SW1H10"]);
	assert.deepEqual(names("icons", "sword"), ["SW1H10"]);
	assert.deepEqual(names("", "guiinv"), ["GUIINV8"], "by its file as well");
	assert.equal(names("icons", " ").length, 2);
	const [first] = shelf.entries;
	await shelf.clear();
	assert.equal(shelf.entries.length, 0);
	assert.equal(await shelf.read(first), null);
	assert.equal((await openShelf(open)).entries.length, 0);
});

test("a picture made while playing gets its name when it is prepared, and keeps the first", async () => {
	const open = disks();
	const icons = createTwinStore(() => open("grb-twins-icons"), 1e6, assert.fail);
	await icons.save(`${FAST},3,2,dd`, pixels(6, 4, 4), 6);
	const about = { name: "RING01", title: "Ring", kind: "icons" };
	await icons.note(`${FAST},3,2,dd`, about);
	await icons.note(`${FAST},3,2,dd`, { ...about, name: "RING02" });
	await icons.note(`${FAST},3,2,ee`, about); // not there
	const { entries, read } = await openShelf(open);
	assert.deepEqual(
		entries.map(({ name, title }) => [name, title]),
		[["RING01", "Ring"]],
	);
	assert.deepEqual((await read(entries[0])).rgba, pixels(6, 4, 4), "the picture itself stays");
});

test("the wizard goes on with the quality that most icons have", () => {
	const some = (count, key, kind) => Array.from({ length: count }, () => ({ key, kind }));
	assert.equal(qualityOf([]), "fast");
	assert.equal(qualityOf(some(9, "2,1", "windows")), "fast");
	const icons = [...some(3, `${SUPER},1`, "icons"), ...some(2, `${FAST},1`, "figures")];
	assert.equal(qualityOf([...some(9, "2,1", "windows"), ...icons]), "super");
	assert.equal(qualityOf([...icons, ...some(2, `${FAST},1`, "icons")]), "fast");
});

/** An entry of the shelf. */
const kept = (title, w, kind = "figures") => ({
	key: `${title} ${w}`,
	store: "icons",
	kind,
	title,
	w,
	h: w,
});

test("one tile stands for a thing in all its sizes, and shows the largest", () => {
	const entries = [
		kept("Dagger", 20),
		kept("Dagger", 60),
		kept("Dagger", 40),
		kept("Dagger", 90, "icons"),
		kept(undefined, 5),
		kept(undefined, 6),
	];
	assert.deepEqual(
		bundles(entries).map(({ label, entries, cover }) => [label, entries.length, cover.w]),
		[
			["Dagger", 3, 60],
			["Dagger", 1, 90],
			["", 1, 5],
			["", 1, 6],
		],
		"another kind is another thing, and so is each without a name",
	);
});

test("samples come from all over the shelf, and have names where enough of them do", () => {
	const named = Array.from("abcdefgh", (title) => kept(title, 9));
	const nameless = [kept(undefined, 1), kept(undefined, 2)];
	const titles = (entries, count) => samplesOf(entries, "figures", count).map(({ title }) => title);
	assert.deepEqual(titles([...named, ...nameless], 4), ["a", "c", "e", "g"]);
	assert.deepEqual(titles([named[0], ...nameless], 3), ["a", undefined, undefined]);
	assert.deepEqual(titles([], 4), []);
	assert.deepEqual(samplesOf(named, "windows", 4), []);
});

test("deleting the pictures of one game leaves those that another uses", async () => {
	const open = disks();
	const play = async (game, ...names) => {
		const playing = () => game;
		const store = createTwinStore(() => open("grb-twins-icons"), 1e6, assert.fail, { playing });
		await store.opened;
		for (const name of names) {
			const key = `${FAST},3,2,${name}`;
			if (!(await store.get(key))) await store.save(key, pixels(6, 4, 4), 6);
		}
	};
	await play("bg1", "both", "one");
	await play("bg2", "both", "two");
	const shelf = await openShelf(open);
	const keys = (entries) => entries.map(({ key }) => key.split(",").at(-1)).sort();
	assert.deepEqual(keys(ofGame(shelf.entries, "bg1")), ["both", "one"]);
	assert.equal(ofGame(shelf.entries, "").length, 3);
	await shelf.clear("bg1");
	assert.deepEqual(keys(shelf.entries), ["both", "two"]);
	const after = await openShelf(open);
	assert.deepEqual(keys(after.entries), ["both", "two"]);
	assert.deepEqual(ofGame(after.entries, "bg1"), []);
	assert.deepEqual(keys(ofGame(after.entries, "bg2")), ["both", "two"]);
});
