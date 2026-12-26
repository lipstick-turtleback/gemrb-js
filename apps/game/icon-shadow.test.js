// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ButtonFlags, Color, Palette, PixelFormat, Region, Sprite2D } from "@gemrb-js/engine";
import { createIconShadows, findShadow, plausible } from "./icon-shadow.js";
import { contentName, installWindowArt } from "./window-art.js";

const INK = {
	".": [0, 0, 0, 0],
	o: [200, 180, 90, 255], // the thing
	"#": [0, 0, 0, 255], // its shadow
	"+": [45, 45, 45, 255], // gray on the rim of the shadow
	"%": [0, 0, 0, 128], // the shadow of a figure
};
const paint = (rows) => Uint8Array.from([...rows.join("")].flatMap((c) => INK[c]));
const marked = (rows) => {
	const mask = findShadow(paint(rows), rows[0].length, rows.length);
	return mask && [...mask].map((v, i) => (v ? "x" : rows.join("")[i] === "." ? "." : "o")).join("");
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

test("the shadow of an item is what is black beside and below it, with the gray on its rim", () => {
	assert.equal(
		marked(ITEM),
		[
			"oooooo....",
			"ooooooxx..",
			"ooooooxxx.",
			"ooooooxxx.",
			"ooooooxx..",
			"..xxxxxx..",
			"...xxx....",
		].join(""),
	);
});

test("a black robe, a black line and a few black pixels are no shadow", () => {
	const robe = ["oooooooooooooooooooooooooo", ...Array(20).fill(`o${"#".repeat(24)}o`)];
	assert.equal(marked([...robe, robe[0]]), null, "it ends at a seam");
	assert.equal(marked(["oooo", "oo##", "oo##"]), null, "less than eight pixels");
	const large = Array.from({ length: 20 }, () => "o".repeat(20));
	assert.equal(marked([...large, `${"#".repeat(9)}${"o".repeat(11)}`]), null, "too small a share");
	assert.equal(marked(["....", "...."]), null);
	assert.equal(marked(Array(6).fill("######")), null, "all of it");
});

test("half transparent black is always the shadow of a figure, however wide", () => {
	assert.equal(marked([`oo${"%".repeat(30)}`]), `oo${"x".repeat(30)}`);
});

/** A driver that notes what is drawn, and a slot with this picture. */
function stage({ rows = ITEM, iconScale = () => () => null, find, budget } = {}) {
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

test("of what the network marks only that is taken which can be a shadow", () => {
	const [w, h] = [20, 20];
	const thing = [200, 180, 90, 255];
	/** A square of `color`, in it a part of `inner`, and a shadow to its right of `shade`. */
	const picture = (shade, inner, color = thing) => {
		const rgba = new Uint8Array(w * h * 4);
		const mask = new Uint8Array(w * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const [i, isShade] = [y * w + x, x > 15];
				const isInner = x > 5 && x < 9 && y > 5 && y < 9;
				rgba.set(isShade ? shade(i) : isInner ? inner : color, i * 4);
				mask[i] = isShade || isInner ? 1 : 0;
			}
		return plausible(mask, rgba, w, h)?.reduce((a, b) => a + b) ?? null;
	};
	const black = () => [0, 0, 0, 255];
	assert.equal(picture(black, [0, 0, 0, 255]), 89, "a shadow seen through a gap");
	assert.equal(picture(black, [12, 12, 20, 255]), 80, "the black glass of a mirror is no gap");
	assert.equal(
		picture((i) => [i % 40, i % 37, i % 31, 255], thing),
		null,
		"a dark edge of many colors",
	);
	assert.equal(
		picture(() => [80, 80, 80, 255], thing),
		80,
		"the gray shadow of a gem",
	);
	assert.equal(
		picture(() => thing, thing),
		null,
		"a sign of one color",
	);
	const few = new Uint8Array(w * h).fill(1, 0, 9);
	assert.equal(plausible(few, new Uint8Array(w * h * 4).fill(255), w, h), null, "a nibble");
});

test("a bow keeps its colored string, and a shadow its rim, also a colored one that the thing does not touch", () => {
	const [w, h] = [40, 40];
	/** A bright bar at the left, black shadow beside it, and in that a line of `color` from column `from` on. */
	const answer = (color, from, length = 12) => {
		const rgba = new Uint8Array(w * h * 4);
		const mask = new Uint8Array(w * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < 34; x++) {
				const i = y * w + x;
				rgba.set(x < 20 ? [200, 180, 90, 255] : [0, 0, 0, 255], i * 4);
				mask[i] = x < 20 ? 0 : 1;
			}
		const line = Array.from({ length }, (_, n) => (5 + n) * w + from + n);
		for (const i of line) rgba.set([...color, 255], i * 4);
		const found = plausible(mask, rgba, w, h);
		assert.equal(
			found.reduce((a, b) => a + b),
			14 * h - line.filter((i) => !found[i]).length,
			"nothing else changes",
		);
		return line.filter((i) => !found[i]).length;
	};
	const brown = [80, 47, 36];
	assert.equal(answer(brown, 20), 12, "the string is a part of the bow");
	assert.equal(answer([54, 54, 54], 20), 0, "gray");
	assert.equal(answer([14, 4, 0], 20), 0, "nearly black");
	assert.equal(answer(brown, 22), 0, "it touches only the shadow");
	assert.equal(answer(brown, 20, 5), 0, "too short to tell");
});

test("a few dark specks left in the shadow go with it, and many are a dark thing that fell apart", () => {
	const [w, h] = [40, 40];
	const answer = (specks) => {
		const rgba = new Uint8Array(w * h * 4);
		const mask = new Uint8Array(w * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const i = y * w + x;
				rgba.set(x < 25 ? [200, 180, 90, 255] : [0, 0, 0, 255], i * 4);
				mask[i] = x < 25 ? 0 : 1;
			}
		for (let n = 0; n < specks; n++) mask[(2 + 3 * (n % 12)) * w + 27 + 3 * Math.floor(n / 12)] = 0;
		return plausible(mask, rgba, w, h)?.reduce((a, b) => a + b) ?? null;
	};
	assert.equal(answer(0), 15 * h);
	assert.equal(answer(8), 15 * h, "swept away, and the thing is whole");
	assert.equal(answer(40), null, "too many to be specks");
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

/** A picture of a thing over its own shadow, which is thrown `by` to the right and down. */
function thrown(rows, by, shadow, colors) {
	const [w, h] = [rows[0].length + by[0], rows.length + by[1]];
	const rgba = new Uint8Array(w * h * 4);
	const own = new Uint8Array(w * h);
	for (const [dx, dy, over] of [
		[...by, false],
		[0, 0, true],
	])
		rows.forEach((row, y) => {
			[...row].forEach((c, x) => {
				if (c === ".") return;
				const at = (y + dy) * w + x + dx;
				rgba.set([...(over ? colors(x, y) : shadow), 255], at * 4);
				own[at] = over ? 1 : 0;
			});
		});
	const expected = own.map((is, i) => (rgba[i * 4 + 3] && !is ? 1 : 0));
	return { rgba, w, h, expected };
}
const RING = [
	"..oooooo..",
	".oooooooo.",
	"ooo....ooo",
	"oo......oo",
	"oo......oo",
	"ooo....ooo",
	".oooooooo.",
	"..oooooo..",
];
const gold = (x, y) => [180 + 4 * x, 150 + 5 * y, 40 + 3 * x];

test("a shadow is the thing itself, moved, in any one dark color, also inside a ring", () => {
	for (const color of [
		[0, 0, 0],
		[43, 22, 10],
		[60, 60, 60],
	]) {
		const { rgba, w, h, expected } = thrown(RING, [4, 3], color, gold);
		assert.deepEqual([...findShadow(rgba, w, h)], [...expected], String(color));
	}
});

test("a lighter shadow has to be gray and flat, and a thing of one color has none", () => {
	const light = thrown(RING, [4, 3], [100, 100, 105], gold);
	assert.deepEqual([...findShadow(light.rgba, light.w, light.h)], [...light.expected]);
	const blue = thrown(RING, [4, 3], [10, 100, 180], gold);
	assert.equal(findShadow(blue.rgba, blue.w, blue.h), null, "that is a second thing");
	assert.equal(findShadow(paint(Array(12).fill("+".repeat(12))), 12, 12), null);
	assert.equal(findShadow(new Uint8Array(400), 10, 10), null, "an empty picture");
});

test("the dark side of a stone, in many colors, is not a shadow", () => {
	const side = 24;
	const rgba = new Uint8Array(side * side * 4);
	for (let y = 0; y < side; y++)
		for (let x = 0; x < side; x++) {
			const lit = x + y < 34;
			const n = (x * 7 + y * 13) % 23;
			rgba.set(
				lit ? [90 + n, 110 + n, 90] : [n % 9, (n * 5) % 24, (n * 3) % 19, 255],
				(y * side + x) * 4,
			);
			rgba[(y * side + x) * 4 + 3] = 255;
		}
	assert.equal(findShadow(rgba, side, side), null);
});

test("a thin dark thing is not taken apart", () => {
	const row = (end) => `${"o".repeat(12)}${end}`;
	const arms = (tip) =>
		Array(4)
			.fill([row(`${"#".repeat(8)}${tip}`), row(".".repeat(9))])
			.flat();
	assert.equal(marked(arms("o")), null, "its hands would hang in the air");
	assert.match(marked(arms(".")), /xxxx/);
});
