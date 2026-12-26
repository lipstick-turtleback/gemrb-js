// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Color, Palette, PixelFormat, Region, Sprite2D } from "@gemrb-js/engine";
import { createIconShadows } from "../src/drawing/icon-shadow.js";
import { contentName, installWindowArt, joinHalves } from "../src/drawing/window-art.js";
import { fitting } from "../src/making/window-scale.js";

const paint = (w, h, color, format = PixelFormat.rgba32Bit()) => {
	const pixels = new Uint8Array(w * h * 4);
	for (let i = 0; i < pixels.length; i += 4) pixels.set(color, i);
	return Object.assign(new Sprite2D(new Region(3, 4, w, h), pixels, format), { dispose() {} });
};

/** The driver and its switch; `card.ready` says whether the network is done. */
function stage() {
	const drawn = [];
	const twins = [];
	const video = {
		density: 2,
		blitSprite: (sprite, at) => drawn.push([sprite, at]),
		blitGameSprite: (sprite, at) => drawn.push([sprite, at]),
		swapBuffers: () => 7,
		setDensePixels: () => {},
		spriteFit: (sprite, w) =>
			sprite.Frame.w > w ? paint(w, w, [...sprite.pixels.subarray(0, 4)]) : sprite,
		createSprite: (frame, pixels, format) => {
			const twin = Object.assign(new Sprite2D(frame, pixels, format), {
				dispose: () => {
					twin.gone = true;
				},
			});
			twins.push(twin);
			return twin;
		},
	};
	const card = { ready: false, begun: 0 };
	const scale = (rgba, ...size) => {
		card.begun++;
		card.size = size;
		return () =>
			card.ready ? new Uint8Array(rgba.length * 4) : card.ready === false ? null : undefined;
	};
	const large = { begun: 0 };
	const iconScale = (rgba, ...size) => {
		large.begun++;
		large.size = size;
		return () => new Uint8Array(rgba.length * 4);
	};
	/** The engine's class, as far as pictures go. */
	class Button {
		constructor(w, h) {
			this.frame = { w, h };
			this.pictureList = [];
		}
		setPicture(picture) {
			this.picture = picture;
		}
		stackPicture(picture) {
			this.pictureList.push(picture);
		}
	}
	/** Its cursor over a disabled button. */
	class WindowManager {
		drawCursor(driver, sprite) {
			driver.blitGameSprite(sprite, "cursor", "gray");
		}
	}
	const choice = { art: true };
	let arrived = 0;
	const restore = installWindowArt(video, choice, () => arrived++, {
		scale,
		iconScale,
		Button,
		WindowManager,
		// looking for shadows takes nothing from the time for twins here
		shadows: createIconShadows(video, contentName, undefined, {
			allows: () => true,
			run: (work) => work(),
		}),
	});
	/** Draw `sprite` in the next picture; which one was it? Two pictures are told apart by time. */
	const show = async (sprite) => {
		await new Promise((done) => setTimeout(done, 14));
		assert.equal(video.swapBuffers(), 7);
		video.blitSprite(sprite, "here");
		const [shown, at] = drawn.at(-1);
		assert.equal(at, "here");
		return shown === sprite ? "original" : "twin";
	};
	return {
		video,
		card,
		large,
		drawn,
		WindowManager,
		Button,
		choice,
		twins,
		show,
		restore,
		arrived: () => arrived,
	};
}

test("the original shows until its twin is there, which asks for the windows to be drawn again", async () => {
	const { video, card, show, arrived, twins } = stage();
	const art = paint(20, 10, [90, 80, 70, 255]);
	assert.equal(await show(art), "original");
	assert.equal(arrived(), 0);
	card.ready = true;
	await new Promise((done) => setTimeout(done, 14));
	video.swapBuffers(); // a window that nothing changes in is not drawn, only the picture ends
	assert.equal(arrived(), 1);
	assert.equal(await show(art), "twin");
	assert.deepEqual({ ...twins[0].Frame }, { ...art.Frame });
	assert.equal(await show(paint(20, 10, [90, 80, 70, 255])), "twin", "the window is opened again");
	assert.equal(card.begun, 1, "enlarged once");
	await show(paint(20, 10, [90, 80, 71, 255]));
	assert.equal(card.begun, 2, "other art");
});

test("the switch works at once, and gives the memory back", async () => {
	const { video, card, choice, show, twins, restore } = stage();
	card.ready = true;
	const art = paint(20, 10, [90, 80, 70, 255]);
	assert.equal(await show(art), "twin");
	choice.art = false;
	assert.equal(await show(art), "original");
	assert.equal(twins[0].gone, true);
	choice.art = true;
	video.density = 1;
	assert.equal(await show(art), "original", "no room for more detail");
	video.density = 2;
	assert.equal(await show(art), "twin");
	assert.equal(await show(paint(1201, 1000, [1, 2, 3, 255])), "original", "too large");
	card.ready = null;
	assert.equal(await show(paint(5, 5, [9, 9, 9, 255])), "original");
	assert.equal(await show(art), "original", "without a graphics card for it, never again");
	restore();
	assert.equal(await show(art), "original");
});

test("a picture's name follows what it shows, in any part of memory", () => {
	const name = contentName(paint(5, 3, [1, 2, 3, 255]));
	assert.equal(contentName(paint(5, 3, [1, 2, 3, 255])), name);
	assert.notEqual(contentName(paint(3, 5, [1, 2, 3, 255])), name);
	const odd = new Uint8Array(10).fill(3).subarray(1);
	const last = odd.slice();
	last[8] = 4;
	const frame = new Region(0, 0, 3, 3);
	assert.notEqual(
		contentName({ pixels: odd, Frame: frame }),
		contentName({ pixels: last, Frame: frame }),
	);
});

test("icons and portraits go to their own networks, and one switch is for both", async () => {
	const { choice, card, large, Button, show, restore } = stage();
	const icon = paint(32, 32, [90, 80, 70, 255]);
	const face = paint(54, 84, [90, 80, 70, 255]);
	new Button(52, 52).setPicture(icon);
	new Button(64, 90).setPicture(face);
	card.ready = true;
	assert.equal(await show(icon), "twin");
	assert.deepEqual([large.begun, card.begun], [1, 0]);
	assert.equal(await show(face), "twin");
	assert.deepEqual([large.begun, card.begun], [1, 1]);
	choice.art = false;
	assert.deepEqual([await show(icon), await show(face)], ["original", "original"]);
	choice.art = true;
	assert.equal(await show(icon), "twin");
	const before = large.begun;
	const stacked = paint(20, 20, [5, 5, 5, 255]);
	new Button(52, 52).stackPicture(stacked);
	assert.equal(await show(stacked), "twin");
	assert.equal(large.begun, before + 1);
	restore();
});

test("an icon that was shrunk to fit its slot is made from all of its original", async () => {
	const { video, card, large, Button, show } = stage();
	const original = paint(64, 64, [90, 80, 70, 255]);
	const fitted = video.spriteFit(original, 47);
	assert.equal(await show(fitted), "original");
	assert.deepEqual(card.size, [64, 64, 94, 94], "art that is no icon as well");
	const slot = new Button(52, 52);
	slot.setPicture(fitted);
	assert.equal(await show(fitted), "twin");
	assert.deepEqual(large.size, [64, 64, 94, 94]);
	assert.equal(await show(original), "twin", "the cursor carries it");
	assert.deepEqual(large.size, [64, 64]);
});

const PALETTE = new Palette();
PALETTE.setColor(1, new Color(9, 9, 9, 255));
PALETTE.setColor(2, new Color(200, 10, 10, 255));
/** A half of a figure: "." is clear, a digit a color. `x` and `y` are the place of the point it is drawn from. */
const half = (rows, x, y, palette = PALETTE) =>
	new Sprite2D(
		new Region(x, y, rows[0].length, rows.length),
		Uint8Array.from(rows.join(""), (c) => (c === "." ? 0 : Number(c))),
		PixelFormat.paletted8Bit(palette, true, 0),
	);

test("the halves of a figure's part are joined where the engine draws them", () => {
	const whole = joinHalves(half(["12", ".2"], 0, -2), half(["111"], 1, -1));
	assert.deepEqual({ ...whole.Frame }, { ...new Region(1, -1, 3, 3) });
	assert.deepEqual([...whole.pixels], [1, 1, 1, 0, 1, 2, 0, 0, 2]);
	const other = new Palette();
	other.setColor(1, new Color(8, 9, 9, 255));
	assert.equal(joinHalves(half(["1"], 0, 0), half(["1"], 0, 0, other)), null, "other colors");
	assert.equal(joinHalves(half(["1"], 0, 0), paint(2, 2, [1, 2, 3, 255])), null, "no palette");
});

test("a figure and what it wears count as icons, and both halves are enlarged as one", async () => {
	const { video, choice, card, large, Button, show } = stage();
	const doll = new Button(128, 160);
	const [low, high] = [half(["11", "11"], 0, -2), half(["22", "22"], 0, 0)];
	doll.stackPicture(low);
	doll.stackPicture(high);
	choice.art = false;
	assert.equal(await show(low), "original");
	choice.art = true;
	assert.equal(await show(high), "original", "alone it shows as it is");
	assert.equal(large.begun, 0);
	assert.equal(await show(low), "twin");
	assert.deepEqual([large.size, large.begun, card.begun], [[2, 4], 1, 0]);
	const drawn = [];
	const { createSprite } = video;
	video.createSprite = (...args) => (drawn.push("made"), createSprite(...args));
	video.blitSprite(low, "here");
	assert.equal(video.blitSprite(high, "here"), undefined, "drawn with the first");
	assert.deepEqual(drawn, [], "both are kept");
});

test("a picture is enlarged first and then made to fit, or only made smaller", () => {
	let doubled = 0;
	const fit = fitting((rgba, w, h) => {
		doubled++;
		return () => (rgba[0] ? new Uint8Array(w * h * 16).fill(rgba[0]) : null);
	});
	const art = new Uint8Array(8 * 8 * 4).fill(200);
	assert.equal(fit(art, 8, 8)().length, 16 * 16 * 4);
	const fitted = fit(art, 8, 8, 12, 10)();
	assert.equal(fitted.length, 12 * 10 * 4);
	assert.ok(fitted.every((v) => v === 200));
	assert.equal(fit(new Uint8Array(4), 1, 1)(), null, "not ready");
	assert.equal(doubled, 2);
	assert.equal(fit(art, 8, 8, 8, 6)().length, 8 * 6 * 4);
	assert.equal(
		doubled,
		2,
		"one of them has pixels enough, and one picture is enlarged once for all sizes",
	);
	const four = (_rgba, w, h) => () => new Uint8Array(w * h * 64).fill(90);
	assert.equal(
		fitting(four, { times: 4 })(art, 8, 8)().length,
		16 * 16 * 4,
		"also from a network for four times",
	);
});

test("the gray cursor over a disabled button is as fine as the others, and nothing else changes", async () => {
	const { video, card, drawn, WindowManager, show, restore } = stage();
	card.ready = true;
	const cursor = paint(20, 10, [90, 80, 70, 255]);
	const manager = new WindowManager();
	manager.drawCursor(video, cursor);
	await show(cursor);
	manager.drawCursor(video, cursor);
	const [shown, at] = drawn.at(-1);
	assert.ok(shown !== cursor, "its twin");
	assert.equal(at, "cursor");
	video.blitGameSprite(cursor, "a creature");
	assert.equal(drawn.at(-1)[0], cursor, "the world's own drawing goes on as it was");
	restore();
	manager.drawCursor(video, cursor);
	assert.equal(drawn.at(-1)[0], cursor);
});
