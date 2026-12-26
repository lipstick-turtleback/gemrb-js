// SPDX-License-Identifier: GPL-2.0-or-later
// "Prepare pictures" on the title page (docs/engine/mechanics/presentation/rendering.md § Prepared before the game).
import assert from "node:assert/strict";
import test from "node:test";
import { Color, Palette, PixelFormat, Region, Sprite2D } from "@gemrb-js/engine";
import { createFineFrames } from "./fine-frames.js";
import { asShown, shareOf, summary, timeLeft } from "./prepare-dialog.js";
import { createAsk } from "./prepare-game.js";
import { COST, icons, preparePictures, RECENT, windowArt } from "./prepare-pictures.js";

const paint = (w, h, color) => {
	const pixels = new Uint8Array(w * h * 4);
	for (let i = 0; i < pixels.length; i += 4) pixels.set(color, i);
	return Object.assign(new Sprite2D(new Region(0, 0, w, h), pixels, PixelFormat.rgba32Bit()), {
		dispose() {},
	});
};
/** The engine's driver, as far as this goes. */
const video = {
	spriteFit: (sprite, w, h) =>
		sprite.Frame.w > w || sprite.Frame.h > h
			? paint(w, h, [...sprite.pixels.subarray(0, 4)])
			: sprite,
	createSprite: (frame, pixels, format) =>
		Object.assign(new Sprite2D(frame, pixels, format), { dispose() {} }),
	setDensePixels() {},
};
const kindOf = (id, ...names) => ({
	id,
	title: id,
	entries: names.map((name) => ({ name, sprites: () => [name] })),
});
const services = (more) => ({
	ask: () => [new Uint8Array(4), 1, 1],
	keep: async () => ({ size: 10, fresh: true }),
	rest: async () => {},
	log: assert.fail,
	signal: new AbortController().signal,
	now: () => 0,
	...more,
});

test("each window's background comes once and first, then the buttons, also those that scripts name", () => {
	const packs = {
		A: {
			windows: [
				{ backgroundFlag: 1, backgroundMos: "BACK" },
				{ backgroundFlag: 0, backgroundMos: "OLD" },
				{ backgroundFlag: 1, backgroundMos: "" },
			],
			controls: [{ image: "GUIBUT" }, {}, { image: "guibut" }],
		},
		B: { windows: [{ backgroundFlag: 1, backgroundMos: "back" }], controls: [] },
	};
	const art = windowArt({
		packs: ["A", "B", "LOST"],
		buttons: ["GUIBUT", "CURSORS"],
		backgrounds: ["BACK", "STATS"],
		readChu: (name) => packs[name] ?? null,
		background: (name) => (name === "BACK" || name === "STATS" ? "picture" : null),
		frames: (name) => [`${name} 0`, `${name} 1`],
	});
	assert.deepEqual(
		art.map(({ name, sprites }) => [name, sprites()]),
		[
			["BACK", ["picture"]],
			["STATS", ["picture"]],
			["GUIBUT", ["GUIBUT 0", "GUIBUT 1"]],
			["CURSORS", ["CURSORS 0", "CURSORS 1"]],
		],
	);
});

test("an icon comes in both sizes of slots, once however many things share it, and nothing stays loaded", () => {
	const freed = [];
	const things = {
		SWORD: {
			getItemName: () => 7,
			ItemIcon: "ISW",
			DescriptionIcon: "",
			extHeaders: [{ UseIcon: "ISW" }, { UseIcon: "IUSE" }],
		},
		COPY: { getItemName: () => 8, ItemIcon: "isw", DescriptionIcon: "", extHeaders: [] },
		SPELL: { SpellName: 9, SpellbookIcon: "SBOOK", ext_headers: [{ memorisedIcon: "SMEM" }] },
	};
	const list = icons({
		slots: ["CDIAL"],
		items: ["SWORD", "COPY", "GONE"],
		spells: ["SPELL"],
		getItem: (name) => things[name] ?? null,
		freeItem: (_, name) => freed.push(name),
		getSpell: (name) => things[name] ?? null,
		freeSpell: (_, name) => freed.push(name),
		titleOf: (strref) => `text ${strref}`,
		frame: (ref, n) => (n < 1 ? ref : null),
		fit: (icon, size) => `${icon} ${size}`,
		frames: (ref) => [0, 1, 2, 3, 4].map((n) => `${ref} ${n}`),
	});
	assert.deepEqual(
		list.map((entry) => entry.sprites()),
		[
			["CDIAL 0", "CDIAL 1", "CDIAL 2", "CDIAL 3", "CDIAL 4"],
			["ISW 47", "ISW 37", "IUSE 47", "IUSE 37"],
			[],
			[],
			["SBOOK", "SMEM"],
		],
	);
	assert.deepEqual(freed, ["SWORD", "COPY", "SPELL"]);
	assert.deepEqual(
		list.map(({ title }) => title),
		[undefined, "text 7", "text 8", null, "text 9"],
		"known once a thing is read",
	);
});

test("a prepared icon has the very name the game asks for when it draws it", async () => {
	const { ask, fit } = createAsk(video);
	const large = paint(64, 64, [90, 80, 70, 255]);
	const [rgba, ...size] = ask(fit(large, 47), true);
	assert.deepEqual(size, [64, 64, 94, 94], "made from all of the original");
	assert.deepEqual(rgba, large.pixels);
	const asked = [];
	const small = paint(20, 10, [1, 2, 3, 255]);
	const frames = createFineFrames(video, {
		scale: (...args) => {
			asked.push(args);
			return () => null;
		},
	});
	frames.of(small, null);
	assert.deepEqual(asked, [ask(small, true)]);
	assert.equal(
		ask(paint(1201, 1000, [1, 2, 3, 255]), false),
		null,
		"the game never enlarges it either",
	);
	assert.equal(ask(null, false), null);

	let answer = null;
	const slow = createAsk(video, () => () => answer);
	const palette = new Palette();
	palette.setColor(1, new Color(200, 180, 90, 255));
	palette.setColor(2, new Color(0, 0, 0, 255));
	const sword = new Sprite2D(
		new Region(0, 0, 20, 10),
		new Uint8Array(200).fill(1).fill(2, 0, 20),
		PixelFormat.paletted8Bit(palette, true, 0),
	);
	const waited = slow.ready(sword).then(() => answer);
	setTimeout(() => {
		answer = new Uint8Array(200).fill(1, 0, 20);
	}, 5);
	assert.ok(await waited, "it waits for the shadow");
	assert.equal(slow.ask(sword, true)[0][3], 0, "and asks for the icon without it");
});

test("it works through all kinds, counts them, and shows the last few", async () => {
	const kept = {
		a: { key: "a", size: 100, fresh: true, out: new Uint8Array(16) },
		b: { key: "b", size: 50, fresh: false },
		d: { key: "c", size: 1, fresh: false }, // the same picture as c
	};
	let time = 0;
	const state = await preparePictures(
		[kindOf("windows", "a", "b"), kindOf("icons", ..."cdefghi")],
		services({
			ask: (name) => [new Uint8Array(4), 1, 1, name],
			shadowOf: (name) => `below ${name}`,
			keep: async (kind, [, , , name], { show, about }) => {
				assert.ok(show);
				assert.deepEqual(about, { name, title: null, kind });
				return kept[name] ?? { key: name, size: 1, fresh: true, out: new Uint8Array(16) };
			},
			now: () => (time += 400),
		}),
	);
	assert.equal(state.end, "done");
	assert.deepEqual(
		state.kinds.map(({ total, done, pictures, fresh, failed, bytes }) => [
			total,
			done,
			pictures,
			fresh,
			failed,
			bytes,
		]),
		[
			[2, 2, 2, 1, 0, 150],
			[7, 7, 6, 6, 0, 6], // one that two things share counts once
		],
	);
	assert.deepEqual(
		state.recent.map(({ name }) => name),
		[..."ihgfe"],
	);
	assert.equal(state.recent.length, RECENT);
	assert.equal(state.recent[0].shadow, "below i");
	assert.match(summary(state).text, /^9 of 9 done, 0 to go · 8 pictures, 0\.0 MB$/);
	assert.equal(summary(state).part, 1);
});

test("few large pictures are under way at once, and a picture too large for the limit still goes alone", async () => {
	for (const [w, h, most] of [
		[1, 1, 12],
		[1024, 768, 2],
		[2000, 2000, 1],
	]) {
		let [under, peak] = [0, 0];
		await preparePictures(
			[kindOf("windows", ...Array(40).fill("x"))],
			services({
				ask: () => [null, w, h],
				keep: async () => {
					peak = Math.max(peak, ++under);
					await new Promise((done) => setImmediate(done));
					under--;
					return { size: 1, fresh: true };
				},
			}),
		);
		assert.equal(peak, most, `${w}x${h}`);
	}
});

test("icons are read a little ahead, so that several workers can look for their shadows, and windows are not", async () => {
	for (const [id, each, most] of [
		["icons", 1, 32],
		["icons", 300, 32], // a button may have hundreds of pictures, which wait for each other
		["windows", 1, 0],
	]) {
		let [asking, peak, read, ended] = [0, 0, 0, 0];
		const entries = Array.from({ length: 100 }, (_, i) => ({
			name: String(i),
			sprites: () => {
				read++;
				assert.ok(read - ended <= 45, "not all at once");
				return Array(each).fill(`${i}`);
			},
		}));
		const state = await preparePictures(
			[{ id, title: id, entries: each > 1 ? entries.slice(0, 2) : entries }],
			services({
				ready: async () => {
					peak = Math.max(peak, ++asking);
					await new Promise((done) => setImmediate(done));
					asking--;
				},
				keep: async (_kind, _asked, { about: { name } }) => {
					ended = Number(name);
					return { key: name, size: 1, fresh: true };
				},
			}),
		);
		assert.equal(state.end, "done");
		assert.equal(state.kinds[0].done, state.kinds[0].total);
		assert.equal(peak, most, `${id} of ${each}`);
	}
});

test("the bar counts the time that things take, in the chosen quality", async () => {
	const kinds = [
		{
			id: "windows",
			title: "",
			entries: [{ name: "w", cost: COST.background, sprites: () => [] }],
		},
		{
			id: "icons",
			title: "",
			entries: Array.from({ length: 10 }, () => ({
				name: "i",
				cost: COST.item,
				sprites: () => [],
			})),
		},
	];
	for (const [quality, icon] of [
		["fast", 9],
		["super", 44],
	]) {
		const parts = [];
		await preparePictures(
			kinds,
			services({ quality, changed: (now) => parts.push(summary(now).part) }),
		);
		assert.equal(parts[0], 420 / (420 + 10 * icon), "one window outweighs ten icons");
		assert.equal(parts.at(-1), 1);
		assert.ok(parts.every((part, i) => !i || part >= parts[i - 1]));
	}
	assert.equal(shareOf({ done: 1, total: 4 }), 0.25, "without a known cost each counts the same");
	assert.equal(shareOf({ done: 0, total: 0 }), 1);
});

test("stop ends it after the pictures under way; the rest is for the next time", async () => {
	const stop = new AbortController();
	let made = 0;
	const state = await preparePictures(
		[kindOf("windows", ...Array(100).fill("x")), kindOf("icons", "y")],
		services({
			signal: stop.signal,
			keep: async () => {
				if (++made === 5) stop.abort();
				return { key: made, size: 1, fresh: true };
			},
		}),
	);
	assert.equal(state.end, "stopped");
	assert.ok(made < 30, String(made));
	assert.equal(state.kinds[0].pictures, made, "each that was begun is counted");
	assert.equal(state.kinds[1].done, 0);
});

test("without a network or without room it ends at once and says which", async () => {
	const said = [];
	const many = [kindOf("windows", ...Array(100).fill("x"))];
	const log = (line) => said.push(line);
	const unable = await preparePictures(many, services({ log, keep: async () => undefined }));
	assert.equal(unable.end, "unable");
	assert.ok(said.length >= 5 && said.length < 30, "each is said, but not a hundred times");
	const full = await preparePictures(
		many,
		services({ keep: async () => ({ size: 0, fresh: true }) }),
	);
	assert.equal(full.end, "full");
});

test("a broken file is logged and left out", async () => {
	const said = [];
	const broken = { name: "BAD", sprites: () => assert.fail("no such cycle") };
	const kinds = [{ ...kindOf("icons", "a"), entries: [broken, ...kindOf("icons", "a").entries] }];
	const state = await preparePictures(kinds, services({ log: (line) => said.push(line) }));
	assert.deepEqual([state.end, state.kinds[0].done, state.kinds[0].failed], ["done", 2, 1]);
	assert.deepEqual(said, ["BAD: no such cycle"]);
});

test("a tile shows the enlarged picture over its soft shadow", () => {
	const rgba = Uint8Array.of(200, 100, 50, 255, 0, 0, 0, 0);
	const soft = new Uint8Array(4 * 3 * 4); // one pixel wider on each side
	for (let i = 3; i < soft.length; i += 4) soft[i] = 100;
	const made = asShown({ rgba, w: 2, h: 1, shadow: { rgba: soft, w: 4, h: 3, rim: 1 } });
	assert.deepEqual([made.w, made.h], [4, 3]);
	const at = (x, y) => [...made.rgba.subarray((y * 4 + x) * 4, (y * 4 + x) * 4 + 4)];
	assert.deepEqual(at(1, 1), [200, 100, 50, 255], "the thing covers it");
	assert.deepEqual(at(2, 1), [0, 0, 0, 100], "beside it is shadow");
	assert.equal(soft[(1 * 4 + 1) * 4], 0, "the game's own shadow stays as it was");
	assert.deepEqual([...asShown({ rgba, w: 2, h: 1, shadow: null }).rgba], [...rgba]);
});

test("a tile shows the dark line of an icon, which fades out around it", () => {
	const rgba = new Uint8Array(80 * 80 * 4).fill(255);
	const { rgba: seen, w, h } = asShown({ rgba, w: 80, h: 80, icon: true, shadow: null });
	const rim = (w - 80) / 2;
	assert.ok(rim >= 4 && w === h);
	const row = Array.from({ length: rim + 1 }, (_, x) => seen[((h / 2) * w + x) * 4 + 3]);
	assert.equal(row[0], 0);
	assert.ok(row[rim - 1] > 200, "dark beside it");
	assert.ok(
		row.every((a, i) => !i || a >= row[i - 1]),
		"darker towards it",
	);
	assert.ok(row.filter((a) => a > 0 && a < 200).length >= 2, "soft between the pixels");
	const page = asShown({ rgba: new Uint8Array(400 * 80 * 4), w: 400, h: 80, icon: true });
	assert.equal(page.w, 400, "a large picture has none");
});

test("the time that is left is said in round numbers, and not before it can be known", () => {
	const at = (seconds, part) => timeLeft(seconds * 1000, part);
	assert.match(at(2, 0.5), /^Working out/);
	assert.match(at(10, 0), /^Working out/);
	assert.equal(at(10, 0.5), "About 10 seconds to go");
	assert.equal(at(30, 0.5), "About 30 seconds to go");
	assert.equal(at(30, 0.33), "About 1 minute to go");
	assert.equal(at(60, 0.3), "About 2 minutes to go");
	assert.match(at(60, 1), /^Writing/);
});
