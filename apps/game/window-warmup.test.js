// SPDX-License-Identifier: GPL-2.0-or-later
// Window art made ready in idle time (docs/engine/mechanics/presentation/rendering.md § First opening).
import assert from "node:assert/strict";
import test from "node:test";
import { artOfParty, artOfWindow, warmWindows } from "./window-warmup.js";

const chu = (background, ...images) => ({
	windows: [
		{ windowId: 0, firstControlIndex: 0, controlCount: 1, backgroundFlag: 0, backgroundMos: "NO" },
		{
			windowId: 2,
			firstControlIndex: 1,
			controlCount: images.length,
			backgroundFlag: 1,
			backgroundMos: background,
		},
	],
	controls: [{ image: "OTHER" }, ...images.map((image) => ({ image }))],
});

test("a window's art is its background and the pictures of its own controls, each once", () => {
	assert.deepEqual(artOfWindow(chu("BACK", "SLOT", "", "SLOT", "BUTTON"), 2), {
		backgrounds: ["BACK"],
		buttons: ["SLOT", "BUTTON"],
	});
	assert.deepEqual(artOfWindow(chu("BACK"), 0), { backgrounds: [], buttons: ["OTHER"] });
	assert.deepEqual(artOfWindow(chu("BACK"), 9), { backgrounds: [], buttons: [] });
});

test("the party's art is its slot pictures and one icon for each kind of thing it carries", () => {
	const pcs = [["SW1H01", null, "HAMM01"], ["SW1H01"]].map((refs) => ({
		inventory: { Slots: refs.map((ref) => ref && { ItemResRef: ref }) },
	}));
	const icons = { SW1H01: "ISW1H01" }; // the hammer has none
	assert.deepEqual(
		artOfParty(["STONRING", ""], pcs, (ref) => icons[ref]),
		{
			backgrounds: [],
			buttons: ["STONRING", "ISW1H01"],
		},
	);
});

function run({ spare = () => 10, stopAfter = Infinity, packs, windows, party = [] }) {
	const loaded = [];
	const logged = [];
	const queue = [];
	let turns = 0;
	const stop = warmWindows(
		{
			readChu: (pack) => packs[pack] ?? null,
			loadBackground: (ref) => loaded.push(`mos ${ref}`),
			loadButton: (ref) => {
				if (ref === "BROKEN") throw new Error("cannot read it");
				loaded.push(ref);
			},
			partyArt: () => ({ backgrounds: [], buttons: party }),
			idle: (callback) => queue.push(() => callback({ timeRemaining: () => spare(turns) })),
			later: (callback) => queue.push(callback),
			log: (text) => logged.push(text),
		},
		windows,
	);
	const before = [];
	while (queue.length && turns < 500) {
		turns++;
		const had = loaded.length;
		queue.shift()();
		before.push(loaded.length - had);
		if (turns === stopAfter) stop();
	}
	return { loaded, logged, turns, most: Math.max(...before) };
}

test("the pieces load one at a time, a broken one is named and the rest still come, and it ends", () => {
	const packs = { ONE: chu("BACK1", "SLOT", "BROKEN"), TWO: chu("BACK2", "SLOT", "BUTTON") };
	const windows = [
		["ONE", 2],
		["MISSING", 2],
		["TWO", 2],
	];
	const all = run({ packs, windows, party: ["SWORD", "SLOT"] });
	assert.deepEqual(all.loaded, ["mos BACK1", "SLOT", "SWORD", "mos BACK2", "BUTTON"]);
	assert.deepEqual(all.logged, ["BROKEN: cannot read it"]);
	assert.equal(all.most, 1);
	assert.ok(all.turns < 30, String(all.turns));
});

test("a busy game is left alone, and a game that ends stops it", () => {
	const packs = { ONE: chu("BACK", "SLOT", "BUTTON") };
	const windows = [["ONE", 2]];
	assert.deepEqual(run({ packs, windows, spare: () => 2 }).loaded, []);
	assert.deepEqual(run({ packs, windows, spare: (turn) => (turn > 50 ? 10 : 2) }).loaded.length, 3);
	const stopped = run({ packs, windows, stopAfter: 3 });
	assert.ok(stopped.loaded.length < 3 && stopped.turns < 10);
});
