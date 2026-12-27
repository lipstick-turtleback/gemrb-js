// SPDX-License-Identifier: GPL-2.0-or-later
// AREAFILM-1: the water, mist and light films of the Enhanced Edition areas

import assert from "node:assert/strict";
import { test } from "node:test";
import { setAnimationFreezeProbe } from "@gemrb-js/formats/core/Animation.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import {
	ANI_PRI_BACKGROUND,
	AreaAnimation,
	AreaAnimationFlags,
} from "../src/core/AreaAnimation.js";
import { AreaFilms, filmScale } from "../src/core/AreaFilm.js";
import { AnimationObjectType, AreaMap as GameMap, selectObject } from "../src/core/Map.js";

setAnimationFreezeProbe(() => false); // the engine starts paused

const WATER =
	AreaAnimationFlags.Active |
	AreaAnimationFlags.NoShadow |
	AreaAnimationFlags.Background |
	AreaAnimationFlags.Film;
/** A picture without transparency, or with one clear pixel. */
const picture = (value, clear = false) => {
	const pixels = new Uint8Array(960 * 448 * 4).fill(value);
	for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
	if (clear) pixels[7] = 0;
	return { width: 960, height: 448, pixels };
};

function makeSource(...pictures) {
	const source = { asked: [], closed: 0 };
	source.read = (moving) => {
		source.asked.push(moving);
		return pictures.shift() ?? null;
	};
	source.close = () => source.closed++;
	return source;
}

function makeVideo() {
	const video = { blits: [], sprites: 0 };
	video.createSprite = (Frame, pixels) => {
		video.sprites++;
		return {
			Frame,
			pixels,
			uploads: 0,
			lockSprite: () => pixels,
			unlockSprite() {
				this.uploads++;
			},
		};
	};
	video.blitSpriteScaled = (sprite, scale, dst, flags) =>
		video.blits.push({ scale, first: sprite.pixels[0], dst: [dst.x, dst.y, dst.w, dst.h], flags });
	return video;
}

function makeRiver(films, flags = WATER, options = {}) {
	const river = new AreaAnimation(null, { films, ...options });
	Object.assign(river, { BAM: "RIVER", flags, unknown48: 1920 | (896 << 16) });
	[river.Pos.x, river.Pos.y] = [100, 1536];
	river.initAnimation();
	return river;
}

test("a film is drawn at the size the area gives, over the still water, with black as clear", () => {
	const source = makeSource(null, picture(7), null, picture(9));
	const video = makeVideo();
	const river = makeRiver(
		new AreaFilms(
			() => source,
			() => true,
		),
		WATER,
		{ videoDriver: video },
	);
	const view = new Region(40, 1500, 800, 600);
	const draw = (flags = 0) => river.draw(view, new Color(255, 255, 255, 255), flags);
	draw();
	assert.equal(video.blits.length, 0, "nothing is decoded yet");
	for (let i = 0; i < 3; i++) draw();
	assert.deepEqual(
		video.blits.map((blit) => blit.first),
		[7, 7, 9],
		"the last picture stays",
	);
	assert.deepEqual(video.blits[0].dst, [60, 36, 1920, 896]);
	assert.deepEqual(video.blits[0].scale, { x: 2, y: 2 }, "stored at half the size");
	assert.ok(video.blits[0].flags & BlitFlags.ONE_MINUS_DST);
	assert.equal(video.sprites, 1, "one sprite for all pictures");
	draw(BlitFlags.GREY);
	assert.deepEqual(
		source.asked,
		[true, true, true, true, false],
		"water stands while time is stopped",
	);
});

test("a film is doubled and cut, or fills the size that the area gives", () => {
	const scale = (w, h, sw, sh) => {
		const { x, y } = filmScale({ w, h }, { w: sw, h: sh });
		return [x, y];
	};
	assert.deepEqual(scale(960, 448, 1920, 896), [2, 2], "the river of OH4200");
	assert.deepEqual(
		scale(288, 448, 548, 836),
		[2, 2],
		"the mist of OH5200, with 28 and 60 of filling",
	);
	assert.deepEqual(scale(1024, 512, 1024, 512), [1, 1], "the chasm of BD0120");
	assert.deepEqual(scale(256, 256, 192, 256), [0.75, 1], "the smoke of BD1200");
});

test("a film with transparency is laid on by it; without, its black is clear only where the area says so", () => {
	const drawn = (pixels, flags) => {
		const video = makeVideo();
		const films = new AreaFilms(
			() => makeSource(pixels),
			() => true,
		);
		const river = makeRiver(films, flags, { videoDriver: video });
		river.draw(new Region(0, 0, 9, 9), new Color(255, 255, 255, 255), 0);
		return video.blits[0]?.flags;
	};
	const plain = WATER & ~AreaAnimationFlags.NoShadow;
	assert.equal(drawn(picture(7), WATER), BlitFlags.ONE_MINUS_DST);
	assert.equal(drawn(picture(7), plain | AreaAnimationFlags.BlendBlack), BlitFlags.ONE_MINUS_DST);
	assert.equal(drawn(picture(7), plain), 0, "BD2100: a floor that is painted over the map's");
	assert.equal(drawn(picture(7, true), WATER), BlitFlags.BLENDED, "BD0120: the dust of a chasm");
	const ripples = plain | AreaAnimationFlags.Stenciled;
	assert.equal(
		drawn(picture(7), ripples),
		undefined,
		"BD5100: ripples without a mask of the water",
	);
});

test("the bit alone makes no film: PST uses it for something else", () => {
	const asked = [];
	const films = new AreaFilms(
		() => null,
		() => false,
	);
	const river = makeRiver(films, WATER, { getFactoryResource: (ref) => void asked.push(ref) });
	assert.equal(river.isFilm, false);
	assert.deepEqual(asked, ["RIVER"], "it is looked up as a BAM");
});

test("a copy, which is what the map keeps and saves, has the size of the film", () => {
	const films = new AreaFilms(
		() => makeSource(),
		() => true,
	);
	const copy = new AreaAnimation(makeRiver(films), { films });
	assert.equal(copy.isFilm, true);
	const { w, h } = copy.drawingRegion();
	assert.deepEqual([w, h], [1920, 896]);
});

test("only so many films are open; the one not used the longest ends", () => {
	const sources = {};
	const films = new AreaFilms(
		(ref) => (sources[ref] = makeSource()),
		() => true,
		2,
	);
	for (const ref of ["A", "B", "A", "C"]) films.get(ref);
	assert.deepEqual([sources.A.closed, sources.B.closed, sources.C.closed], [0, 1, 0]);
	for (let i = 0; i < 100; i++) films.get(`X${i}`);
	assert.equal(films.films.size, 2);
	films.close();
	assert.equal(sources.X99.closed, 1);
});

test("a film that does not open is asked for once", () => {
	let opened = 0;
	const films = new AreaFilms(
		() => (opened++, null),
		() => true,
	);
	assert.equal(films.get("BAD"), null);
	assert.equal(films.get("BAD"), null);
	assert.equal(opened, 1);
});

test("walls hide a stenciled film that stands behind them, not the one that lies on the ground", () => {
	const films = new AreaFilms(
		() => makeSource(),
		() => true,
	);
	const seen = [];
	const map = Object.create(GameMap.prototype);
	map.services = {};
	map.wallsIntersectingRegion = (_box, _all, foot) => {
		seen.push([foot.x, foot.y]);
		return { first: [{}], second: [] };
	};
	map.setDrawingStencilForObject = () => {};
	const view = new Region(0, 1400, 800, 600);
	const flags = (more) =>
		map.setDrawingStencilForAreaAnimation(makeRiver(films, WATER | more), view);
	assert.equal(flags(0), BlitFlags.NONE);
	assert.equal(flags(AreaAnimationFlags.Stenciled), BlitFlags.STENCIL_GREEN);
	assert.deepEqual(seen[1], [100 + 960, 1536 + 896], "it stands on its lower edge");
});

test("a film shows as soon as its hour comes, also where its corners are unexplored", () => {
	const films = new AreaFilms(
		() => makeSource(),
		() => true,
	);
	const river = makeRiver(films);
	const map = Object.create(GameMap.prototype);
	map.animations = [river];
	map.isExplored = () => false;
	map.isVisible = () => false;
	river.appearance = 0;
	assert.equal(map.getNextAreaAnimation(0, 0).animation, null);
	river.appearance = 0xffffff;
	assert.equal(map.getNextAreaAnimation(0, 0).animation, river);
});

test("mist covers who stands in it, and water lies under everyone", () => {
	const films = new AreaFilms(
		() => makeSource(),
		() => true,
	);
	const mist = makeRiver(films, WATER & ~AreaAnimationFlags.Background);
	const first = (y) =>
		selectObject({ Pos: { x: 0, y }, getStat: () => 0 }, 0, mist, null, null, null, null);
	assert.equal(first(1536 + 800), AnimationObjectType.ACTOR);
	assert.equal(first(1536 + 900), AnimationObjectType.AREA);
	assert.equal(makeRiver(films).getHeight(), ANI_PRI_BACKGROUND);
});
