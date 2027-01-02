// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ButtonFlags, Color, Palette, PixelFormat, Region, Sprite2D } from "@gemrb-js/engine";
import { findShadow } from "@gemrb-js/shadow-finder";
import { createIconShadows } from "../src/drawing/icon-shadow.js";
import { contentName, installWindowArt } from "../src/drawing/window-art.js";

const INK = {
	".": [0, 0, 0, 0],
	o: [200, 180, 90, 255], // the thing
	"#": [0, 0, 0, 255], // its shadow
	"+": [45, 45, 45, 255], // gray on the rim of the shadow
	"%": [0, 0, 0, 128], // the shadow of a figure
};
const ITEM = [
	"oooooo....",
	"oooooo##..",
	"oooooo##+.",
	"oooooo##+.",
	"oooooo##..",
	"..######..",
	"...+##....",
];

/** A driver that notes what is drawn, and a slot with this picture. */
/** All the time it needs: a busy computer must not decide a test. */
const unhurried = { allows: () => true, run: (work) => work() };

function stage({ rows = ITEM, iconScale = () => () => null, find, budget = unhurried } = {}) {
	const drawn = [];
	const made = [];
	const video = {
		density: 2,
		blitSprite: (sprite) => drawn.push(sprite),
		blitGameSprite: (sprite) => drawn.push(sprite),
		swapBuffers() {},
		spriteFit: (sprite) => sprite,
		setDensePixels: (pixels, scale, dense) => made.push({ pixels, scale, dense }),
		createSprite: (frame, pixels, format) =>
			Object.assign(new Sprite2D(frame, pixels, format), { dispose() {} }),
	};
	class Button {
		constructor(picture) {
			this.frame = new Region(0, 0, 42, 42);
			this.flags = ButtonFlags.PICTURE;
			this.pictureList = [];
			this.setPicture(picture);
		}
		setPicture(picture) {
			this.picture = picture;
		}
		stackPicture() {}
		drawSelf(driver) {
			driver.blitSprite(this.picture, "here", null, 0);
		}
	}
	const palette = new Palette();
	[...Object.values(INK)].forEach(([r, g, b, a], i) => {
		palette.setColor(i, new Color(r, g, b, a));
	});
	const sprite = (at = 0) =>
		new Sprite2D(
			new Region(at, 0, rows[0].length, rows.length),
			Uint8Array.from(rows.join(""), (c) => Object.keys(INK).indexOf(c)),
			PixelFormat.paletted8Bit(palette, true, 0),
		);
	const shadows = createIconShadows(video, contentName, undefined, budget, find);
	return { video, drawn, made, Button, sprite, shadows, iconScale };
}

test("an item waits for the finder's answer, a figure does not, and the rules help when it cannot run", () => {
	let [answer, times] = [null, 0];
	const find = () => {
		times++;
		return () => answer;
	};
	const { sprite, shadows, made } = stage({ find });
	const item = sprite();
	assert.equal(shadows.of(item), undefined, "ask again");
	assert.equal(shadows.turn(), true, "and draw again");
	assert.equal(shadows.of(item), undefined);
	assert.equal(times, 1);
	answer = new Uint8Array(70);
	for (const i of [16, 17, 26]) answer[i] = 1; // fewer than the rules would say
	const { clean } = shadows.of(item);
	assert.equal(clean.pixels[16 * 4 + 3], 0);
	assert.equal(clean.pixels[27 * 4 + 3], 255);
	assert.equal(made.length, 1);

	const none = stage({ find: () => () => new Uint8Array(70) });
	assert.equal(none.shadows.of(none.sprite()), null, "it has no shadow");
	const broken = stage({ find: () => () => undefined });
	assert.equal(broken.shadows.of(broken.sprite()).clean.pixels[17 * 4 + 3], 0, "by the rules");
	const figure = stage({ rows: ["oo%%", "oo%%"], find: () => assert.fail("not asked") });
	assert.ok(figure.shadows.of(figure.sprite()));
	const large = stage({ rows: ["o".repeat(73)], find: () => assert.fail("not asked") });
	assert.equal(large.shadows.of(large.sprite()), null);
});

test("more icons than are remembered do not push each other out while they wait", () => {
	let [answer, times] = [null, 0];
	const find = () => {
		times++;
		return () => answer;
	};
	const budget = { allows: () => true, run: (work) => work() };
	const { sprite, shadows } = stage({ find, budget });
	const many = Array.from({ length: 300 }, (_, n) => {
		const one = sprite();
		for (let bit = 0; bit < 9; bit++) if ((n >> bit) & 1) one.pixels[bit < 6 ? bit : bit + 4] = 2;
		return one;
	});
	for (let round = 0; round < 3; round++)
		for (const one of many) assert.equal(shadows.of(one), undefined);
	assert.equal(times, 256, "each is asked for once, and the others wait for room");
	answer = new Uint8Array(70);
	for (const one of many) shadows.of(one);
	assert.ok(many.every((one) => shadows.of(one) === null));
	assert.equal(times, 300);
});

test("a drawing with colors of its own keeps its ink, which is black and half transparent", () => {
	const ink = Uint8Array.from({ length: 30 * 30 * 4 }, (_, i) =>
		i % 4 === 3 ? (i >> 4) % 200 : 0,
	);
	assert.ok(findShadow(ink, 30, 30), "in a picture with a palette it would be a shadow");
	const drawing = new Sprite2D(new Region(0, 0, 30, 30), ink, PixelFormat.rgba32Bit());
	assert.equal(createIconShadows({}, contentName).of(drawing), null);
});

test("the thing keeps its place and colors, and the shadow comes back with soft edges", () => {
	const { sprite, shadows, made } = stage();
	const { clean, soft } = shadows.of(sprite(5));
	assert.deepEqual({ ...clean.Frame }, { ...new Region(5, 0, 10, 7) });
	assert.deepEqual([...clean.pixels.subarray(0, 4)], INK.o);
	assert.deepEqual([...clean.pixels.subarray(16 * 4, 17 * 4)], INK["."], "cut out");
	// three pixels of room on each side, drawn from the same point
	assert.deepEqual({ ...soft.Frame }, { ...new Region(8, 3, 16, 13) });
	const [{ dense, scale }] = made;
	assert.equal(scale, 2);
	const dark = (x, y) => dense[((y + 6) * 32 + x + 6) * 4 + 3];
	assert.equal(dark(12, 6), 255, "as dark as before beside the thing");
	const edge = [15, 16, 17, 18, 19, 20, 21].map((x) => dark(x, 8));
	assert.ok(
		edge.every((v, i) => !i || v <= edge[i - 1]),
		`it fades outwards: ${edge}`,
	);
	assert.ok(edge.filter((v) => v > 0 && v < 255).length >= 3, "over several pixels");
	assert.equal(dark(21, 8), 0, "and ends inside the room it has");
	for (let i = 0; i < dense.length; i += 4)
		assert.deepEqual([...dense.subarray(i, i + 3)], [0, 0, 0]);
});

test("a picture is taken apart once, also when its window is opened again", () => {
	const { sprite, shadows, made, video } = stage();
	const first = sprite();
	const parts = shadows.of(first);
	assert.equal(shadows.of(first).clean, parts.clean);
	assert.equal(shadows.of(sprite()).soft, parts.soft, "read anew from the file");
	assert.equal(made.length, 1);
	const plain = stage({ rows: ["oooo", "oooo"] });
	const bare = plain.sprite();
	assert.equal(plain.shadows.of(bare), null);
	assert.equal(plain.shadows.of(bare), null);
	assert.equal(createIconShadows(video, contentName).of({ Frame: new Region(0, 0, 1, 1) }), null);
});

test("a full bag is spread over a few drawn pictures", () => {
	const { video, sprite, drawn, Button } = stage();
	let time = true;
	const budget = { allows: () => time, run: (work) => work() };
	const shadows = createIconShadows(video, contentName, undefined, budget);
	let again = 0;
	const lined = [];
	const line = () => lined.push(1);
	const iconScale = (_, w, h) => () => new Uint8Array(w * h * 16).fill(255);
	const parts = { Button, iconScale, shadows, line };
	const restore = installWindowArt(video, { art: true }, () => again++, parts);
	const slot = new Button(sprite());
	time = false;
	slot.drawSelf(video);
	video.swapBuffers();
	assert.deepEqual([drawn, lined, again], [[slot.picture], [], 1], "as it is, and once more");
	time = true;
	slot.drawSelf(video);
	video.swapBuffers();
	assert.deepEqual(
		[drawn.length, lined.length, again],
		[4, 0, 2],
		"its shadow, its line and itself; the twin has arrived",
	);
	restore();
});

test("until its enlarged twin is there an item shows as it is, not with a hard edge where its shadow was", () => {
	const { video, sprite, drawn, Button, shadows } = stage();
	let twin = null;
	const parts = { Button, iconScale: () => () => twin, shadows, line: () => {} };
	const restore = installWindowArt(video, { art: true }, () => {}, parts);
	const slot = new Button(sprite());
	slot.drawSelf(video);
	assert.deepEqual(drawn, [slot.picture]);
	twin = new Uint8Array(10 * 7 * 16).fill(255);
	slot.drawSelf(video);
	video.swapBuffers();
	drawn.length = 0;
	slot.drawSelf(video);
	assert.equal(drawn[0], shadows.of(slot.picture).soft);
	assert.equal(drawn.length, 3);
	restore();
});

test("an item that was shrunk to fit is cut out of all of its original", () => {
	const { sprite, shadows, video } = stage();
	const original = sprite();
	const fitted = video.createSprite(
		new Region(0, 0, 5, 4),
		new Uint8Array(5 * 4 * 4).fill(255),
		PixelFormat.rgba32Bit(),
	);
	shadows.note(fitted, original);
	const { clean, soft } = shadows.of(fitted);
	assert.deepEqual([clean.Frame.w, clean.Frame.h, soft.Frame.w, soft.Frame.h], [5, 4, 11, 10]);
	const whole = shadows.originalOf(clean);
	assert.deepEqual([whole.Frame.w, whole.Frame.h], [10, 7]);
	assert.deepEqual([...whole.pixels.subarray(16 * 4, 17 * 4)], INK["."], "without its shadow too");
});

test("the soft shadow lies under the item, whose enlarged twin is made without it", () => {
	const asked = [];
	const { video, drawn, Button, sprite, shadows } = stage();
	const iconScale = (rgba, w, h) => {
		asked.push(rgba);
		return () => new Uint8Array(w * h * 16).fill(255);
	};
	const choice = { art: true };
	const lined = [];
	const line = (icon) => lined.push(icon);
	const restore = installWindowArt(video, choice, () => {}, { Button, iconScale, shadows, line });
	const slot = new Button(sprite());
	slot.drawSelf(video);
	const { clean, soft } = shadows.of(slot.picture);
	assert.equal(drawn[0], soft);
	assert.equal(drawn.length, 3, "its shadow, its line and itself");
	const { Frame } = drawn[1];
	assert.ok(Frame.x > 0 && Frame.w === clean.Frame.w + 2 * Frame.x, "a line on all sides");
	assert.equal(drawn[2].line, drawn[1], "which belongs to the enlarged twin and goes with it");
	assert.deepEqual(lined, []);
	assert.deepEqual(asked, [clean.pixels], "no black in what the network sees");
	drawn.length = 0;
	choice.art = false;
	slot.drawSelf(video);
	assert.deepEqual(drawn, [slot.picture], "the switch gives the original back");
	assert.deepEqual(lined, [clean], "and it has a line too: around the item, not around its shadow");
	restore();
	const bare = { Button, iconScale, shadows, line: null };
	const undo = installWindowArt(video, { art: true }, () => {}, bare);
	const other = new Button(sprite());
	drawn.length = 0;
	other.drawSelf(video);
	assert.equal(drawn.length, 2, "for pictures of the plain game there is none");
	undo();
});

test("ICONRULE-1: a part of the panel has no dark line, a thing in its slot has one", () => {
	for (const shrunk of [false, true]) {
		const { video, drawn, Button, sprite, shadows, iconScale } = stage({
			iconScale: (_, w, h) => () => new Uint8Array(w * h * 16).fill(255),
		});
		const lined = [];
		const line = (icon) => lined.push(icon);
		const choice = { art: true };
		const restore = installWindowArt(video, choice, () => {}, { Button, iconScale, shadows, line });
		const [relief, thing] = [sprite(), sprite()];
		const named = shrunk ? sprite() : relief;
		if (shrunk) shadows.note(relief, named);
		named.plain = true;
		const count = (picture) => {
			const slot = new Button(picture);
			drawn.length = 0;
			lined.length = 0;
			slot.drawSelf(video);
			return drawn.length + lined.length;
		};
		for (const art of [true, false]) {
			choice.art = art;
			assert.equal(count(thing) - count(relief), 1, `shrunk ${shrunk}, finer ${art}`);
		}
		restore();
	}
});
