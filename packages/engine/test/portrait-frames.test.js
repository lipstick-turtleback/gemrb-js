// SPDX-License-Identifier: GPL-2.0-or-later
// The big portraits of BG2:EE fill their painted frames (PORTFILL-1, RECPORTRAIT-1, CGPORTRAIT-1).
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { bg2ee } from "@gemrb-js/game-profiles/bg2ee.js";
import { labelCase } from "../src/core/GUI/Label.js";
import { setVideoDriver, Video, VideoDriver } from "../src/core/Video/Video.js";
import { PORTRAIT_BORDER, setPortrait } from "../src/GUIScripts/PortraitFrames.js";

import { partyPortrait } from "../src/GUIScripts/PortraitWindow.js";

const picture = (w, h, name) => ({ name, Frame: new Region(0, 0, w, h) });
const button = () => ({
	frame: new Region(774, 171, 210, 330),
	setFrame(r) {
		this.frame = r;
	},
	setPicture(p) {
		this.picture = p;
	},
});

function withVideo(t) {
	const before = VideoDriver;
	const asked = [];
	setVideoDriver({
		spriteCover: (sprite, w, h) => {
			asked.push([sprite.name, w, h]);
			return picture(w, h, `${sprite.name}*`);
		},
	});
	t.after(() => setVideoDriver(before));
	return asked;
}

test("each frame gets the size of portrait that suits it, one pixel short of its edges", (t) => {
	const asked = withVideo(t);
	const files = {
		HALFELFL: picture(210, 330, "HALFELFL"),
		HALFELFM: picture(169, 266, "HALFELFM"),
		CUSTOMM: picture(169, 266, "CUSTOMM"),
		NOPORTMD: picture(169, 266, "NOPORTMD"),
	};
	const svc = {
		gameType: "bg2ee",
		gameData: { exists: (ref) => ref in files },
		getImage: (ref) => files[ref] ?? null,
	};
	const shown = (frame, portrait) => {
		const b = button();
		asked.length = 0;
		setPortrait(svc, b, frame, portrait, "NOPORTMD");
		const { x, y, w, h } = b.frame;
		const line = PORTRAIT_BORDER;
		assert.equal(line, 1);
		assert.deepEqual([x - line, y - line, w + 2 * line, h + 2 * line], bg2ee.portraits[frame]);
		return asked[0] ?? b.picture;
	};
	assert.deepEqual(shown("creation", "HALFELFM"), ["HALFELFL", 220, 332], "the stored name is …M");
	assert.deepEqual(shown("creation", "CUSTOMM"), ["CUSTOMM", 220, 332], "there is no other size");
	assert.deepEqual(shown("creation", "GONE"), ["NOPORTMD", 220, 332]);
	const stored = { ResRef: "HALFELFM", Sprite: files.HALFELFM };
	assert.deepEqual(shown("record", stored), ["HALFELFL", 172, 266], "shrunk, not enlarged");
	assert.equal(
		shown("dualClass", { ResRef: "", Sprite: null }),
		null,
		"nobody's portrait clears it",
	);
});

test("other games keep upstream's way: the picture as it is, in the frame of the file", (t) => {
	const asked = withVideo(t);
	const b = button();
	const sprite = picture(169, 266, "AJANTISM");
	const svc = { gameType: "bg2", getImage: () => sprite };
	setPortrait(svc, b, "record", { ResRef: "AJANTISM", Sprite: sprite });
	assert.equal(b.picture, sprite);
	assert.equal(b.frame.x, 774);
	assert.deepEqual(asked, []);
});

/** A picture whose colour depends on the column. */
const columns = (w, h, colour) =>
	new Sprite2D(
		new Region(0, 0, w, h),
		Uint8Array.from({ length: w * h * 4 }, (_, i) => colour(Math.floor(i / 4) % w)[i % 4]),
		PixelFormat.rgba32Bit(),
		w * 4,
	);
/** Darker on the left than on the right. */
const slope = (w, h) => columns(w, h, (x) => [20 + x * 4, 100, 250, 255]);

test("SpriteCover fills the room, keeps the middle and one colour one colour", () => {
	const video = new Video();
	video.createSprite = (frame, pixels, format) => ({ Frame: frame, pixels, format });
	for (const [w, h] of [
		[42, 40], // larger, cut above and below
		[20, 40], // larger and cut at the sides
		[13, 9], // smaller
	]) {
		const made = video.spriteCover(slope(40, 30), w, h);
		assert.deepEqual([made.Frame.w, made.Frame.h], [w, h]);
		assert.equal(made.pixels.length, w * h * 4);
		assert.equal(made.format.Bpp, PixelFormat.rgba32Bit().Bpp);
		const at = (x, y) => [...made.pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) assert.deepEqual(at(x, y).slice(1), [100, 250, 255]);
		const middle = (at(Math.floor((w - 1) / 2), 1)[0] + at(Math.ceil((w - 1) / 2), 1)[0]) / 2;
		assert.ok(Math.abs(middle - (20 + 19.5 * 4)) <= 1, `${w}x${h}: ${middle}`);
		for (let x = 1; x < w; x++) assert.ok(at(x, 0)[0] >= at(x - 1, 0)[0]);
	}
	const same = slope(40, 30);
	assert.equal(video.spriteCover(same, 40, 30), same);
	assert.equal(video.spriteCover(same, 50, 40), video.spriteCover(same, 50, 40), "made once");
	assert.equal(video.spriteCover(same, 0, 40), same, "no room: refused with a log line");
});

test("SpriteCover keeps what is clear and mixes no colour from it", () => {
	const video = new Video();
	video.createSprite = (frame, pixels) => ({ Frame: frame, pixels });
	const half = columns(8, 8, (x) => (x < 4 ? [0, 255, 0, 0] : [200, 0, 9, 255]));
	const { pixels } = video.spriteCover(half, 12, 12);
	assert.deepEqual([...pixels.subarray(0, 4)], [0, 0, 0, 0]);
	for (let i = 0; i < pixels.length; i += 4)
		if (pixels[i + 3] > 2)
			assert.deepEqual([pixels[i] >> 2, pixels[i + 1], pixels[i + 2]], [50, 0, 9], `at ${i / 4}`);
});

test("a page title begins with a capital (TITLECASE-1)", () => {
	assert.equal(labelCase("dual-class"), "Dual-Class");
	assert.equal(labelCase(""), "");
});

test("IWDPORT-1: only a missing small party picture needs a larger one", (t) => {
	const asked = withVideo(t);
	const frame = { w: 54, h: 84 };
	const actor = {
		SmallPortrait: "HEROS",
		copyPortrait: (which) => (which ? null : picture(169, 266, "HEROM")),
	};
	for (const gameType of ["bgee", "bg2ee"])
		assert.equal(partyPortrait(actor, frame, { gameType }), null);
	assert.equal(partyPortrait(actor, frame, { gameType: "iwdee" }).name, "HEROM*");
	actor.copyPortrait = () => picture(54, 84, "HEROS");
	assert.equal(partyPortrait(actor, frame, { gameType: "iwdee" }).name, "HEROS");
	assert.deepEqual(asked, [["HEROM", 54, 84]]);
});
