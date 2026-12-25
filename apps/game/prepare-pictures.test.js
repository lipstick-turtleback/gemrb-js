// SPDX-License-Identifier: GPL-2.0-or-later
// "Prepare pictures" on the title page (docs/engine/mechanics/presentation/rendering.md § Prepared before the game).
import assert from "node:assert/strict";
import test from "node:test";
import { PixelFormat, Region, Sprite2D } from "@grb/engine";
import { createFineFrames } from "./fine-frames.js";
import { asShown, openPrepareDialog, summary } from "./prepare-dialog.js";
import { createAsk } from "./prepare-game.js";
import { icons, preparePictures, RECENT, windowArt } from "./prepare-pictures.js";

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
		readChu: (name) => packs[name] ?? null,
		background: (name) => (name === "BACK" ? "picture" : null),
		frames: (name) => [`${name} 0`, `${name} 1`],
	});
	assert.deepEqual(
		art.map(({ name, sprites }) => [name, sprites()]),
		[
			["BACK", ["picture"]],
			["GUIBUT", ["GUIBUT 0", "GUIBUT 1"]],
			["CURSORS", ["CURSORS 0", "CURSORS 1"]],
		],
	);
});

test("an icon comes in both sizes of slots, once however many things share it, and nothing stays loaded", () => {
	const freed = [];
	const things = {
		SWORD: {
			ItemIcon: "ISW",
			DescriptionIcon: "",
			extHeaders: [{ UseIcon: "ISW" }, { UseIcon: "IUSE" }],
		},
		COPY: { ItemIcon: "isw", DescriptionIcon: "", extHeaders: [] },
		SPELL: { SpellbookIcon: "SBOOK", ext_headers: [{ memorisedIcon: "SMEM" }] },
	};
	const list = icons({
		slots: ["CDIAL"],
		items: ["SWORD", "COPY", "GONE"],
		spells: ["SPELL"],
		getItem: (name) => things[name] ?? null,
		freeItem: (_, name) => freed.push(name),
		getSpell: (name) => things[name] ?? null,
		freeSpell: (_, name) => freed.push(name),
		frame: (ref, n) => (n < 1 ? ref : null),
		fit: (icon, size) => `${icon} ${size}`,
		frames: (ref) => [0, 1, 2, 3, 4].map((n) => `${ref} ${n}`),
	});
	assert.deepEqual(
		list.map(({ sprites }) => sprites()),
		[
			["CDIAL 0", "CDIAL 1", "CDIAL 2", "CDIAL 3", "CDIAL 4"],
			["ISW 47", "ISW 37", "IUSE 47", "IUSE 37"],
			[],
			[],
			["SBOOK", "SMEM"],
		],
	);
	assert.deepEqual(freed, ["SWORD", "COPY", "SPELL"]);
});

test("a prepared icon has the very name the game asks for when it draws it", () => {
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
});

test("it works through all kinds, counts them, and shows the last few", async () => {
	const kept = {
		a: { size: 100, fresh: true, out: new Uint8Array(16) },
		b: { size: 50, fresh: false },
	};
	let time = 0;
	const state = await preparePictures(
		[kindOf("windows", "a", "b"), kindOf("icons", ..."cdefghi")],
		services({
			ask: (name) => [new Uint8Array(4), 1, 1, name],
			shadowOf: (name) => `below ${name}`,
			keep: async (_, [, , , name], show) => {
				assert.ok(show);
				return kept[name] ?? { size: 1, fresh: true, out: new Uint8Array(16) };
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
			[7, 7, 7, 7, 0, 7],
		],
	);
	assert.deepEqual(
		state.recent.map(({ name }) => name),
		[..."ihgfe"],
	);
	assert.equal(state.recent.length, RECENT);
	assert.equal(state.recent[0].shadow, "below i");
	assert.match(summary(state).text, /^9 of 9 done, 0 to go · 9 pictures, 0\.0 MB$/);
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

test("stop ends it after the pictures under way; the rest is for the next time", async () => {
	const stop = new AbortController();
	let made = 0;
	const state = await preparePictures(
		[kindOf("windows", ...Array(100).fill("x")), kindOf("icons", "y")],
		services({
			signal: stop.signal,
			keep: async () => {
				if (++made === 5) stop.abort();
				return { size: 1, fresh: true };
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

/** As much of a page as the dialog needs. */
function page() {
	const node = (tag) => ({
		tag,
		children: [],
		append(...more) {
			this.children.push(...more);
		},
		replaceChildren(...more) {
			this.children = more;
		},
		focus() {
			this.focused = true;
		},
		getContext: () => ({ putImageData() {} }),
	});
	const parts = new Map();
	const dialog = node("dialog");
	dialog.ownerDocument = { createElement: node };
	dialog.querySelector = (which) => {
		const name = /"(.+)"/.exec(which)[1];
		if (!parts.has(name)) parts.set(name, node(name));
		return parts.get(name);
	};
	dialog.showModal = () => {
		dialog.shown = true;
	};
	return { dialog, part: (name) => dialog.querySelector(`[data-prepare="${name}"]`) };
}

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

test("the dialog tells how far it is, stops once, and then offers the game", () => {
	const { dialog, part } = page();
	const [stops, closes, draws] = [[], [], []];
	const open = openPrepareDialog(
		dialog,
		{ stop: () => stops.push(1), close: (play) => closes.push(play) },
		(draw) => draws.push(draw),
	);
	assert.ok(dialog.shown && part("play").hidden);
	const kind = {
		id: "windows",
		title: "Windows",
		total: 4,
		done: 1,
		pictures: 1,
		failed: 1,
		bytes: 2e6,
	};
	const state = {
		kinds: [kind, { ...kind, id: "icons", total: 0, done: 0, bytes: 0, failed: 0 }],
		recent: [],
	};
	open.changed(state);
	open.changed(state);
	assert.equal(draws.length, 1, "once for each picture of the screen");
	draws.pop()();
	assert.equal(part("total").textContent, "1 of 4 done, 3 to go · 2 pictures, 2.0 MB");
	assert.equal(part("bar").value, 0.625, "each kind counts the same");
	const [, figures, bar] = part("kinds").children[0].children;
	assert.deepEqual([figures.textContent, bar.value], ["1 of 4 · 2.0 MB, 1 left out", 0.25]);
	let kept = false;
	dialog.oncancel({ preventDefault: () => (kept = true) });
	assert.ok(kept && part("stop").disabled, "Escape stops and does not close");
	assert.deepEqual([stops.length, closes.length], [1, 0]);
	open.end("stopped");
	assert.equal(part("title").textContent, "Stopped");
	assert.ok(part("play").focused && !part("play").hidden && !part("stop").disabled);
	part("play").onclick();
	part("stop").onclick();
	assert.deepEqual(closes, [true, false]);
	for (const end of ["done", "unable", "full", "failed"]) open.end(end);
});
