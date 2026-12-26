// SPDX-License-Identifier: GPL-2.0-or-later
// r2303 (IWE-2): IWD:EE ships GUISCRCW/GUISCRC at 4× their CHU size (64×88 vs 16×22). The
// resource cache scales those frames down once through Video::SpriteScaleDown
// (Video.cpp:217–240), so ScrollBar::Init (ScrollBar.h:70–83) no longer widens every CHU
// scrollbar to 64 px. Other games and other BAMs keep their native frames.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { AnimationFactory } from "@gemrb-js/formats/core/AnimationFactory.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { setVideoDriver, Video, VideoDriver } from "../src/core/Video/Video.js";
import { IWDEE_GUI_ART_SCALE } from "../src/data/unhardcoded/index.js";

const fmt = PixelFormat.rgba32Bit();
const makeVideo = () =>
	new Video({ createSprite: (rgn, pixels) => new Sprite2D(rgn, pixels, fmt, rgn.w * 4) });
const sprite = (w, h) =>
	new Sprite2D(new Region(0, 0, w, h), new Uint8Array(w * h * 4), fmt, w * 4);

test("AnimationFactory.scaleFramesDown replaces every frame with its downscaled copy", () => {
	const factory = new AnimationFactory("GUISCRCW", [sprite(64, 88), null, sprite(64, 88)]);
	assert.equal(factory.scaleFramesDown(4, makeVideo()), true);
	assert.deepEqual(
		factory.frames.map((f) => f && [f.Frame.w, f.Frame.h]),
		[[16, 22], null, [16, 22]],
	);
	// a refused ratio or a missing driver leaves the frames alone
	const other = new AnimationFactory("X", [sprite(8, 8)]);
	assert.equal(other.scaleFramesDown(1, makeVideo()), false);
	assert.equal(other.scaleFramesDown(4, null), false);
	assert.equal(other.frames[0].Frame.w, 8);
});

test("the IWD:EE profile lists exactly its three 4× GUI BAMs", () => {
	assert.deepEqual({ ...IWDEE_GUI_ART_SCALE }, { GUISCRCW: 4, GUISCRC: 4, ROUNDBUT: 4 });
});

for (const [game, install, expectedW] of [
	["IWD:EE", "Icewind Dale Enhanced Edition", 16],
	["BG2:EE", "Baldur's Gate II Enhanced Edition", 16],
]) {
	test(`${game}: GUISCRCW scrollbar frames are CHU-sized through the resource cache`, {
		skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
	}, async (t) => {
		const path = gameFolder(`${install}/`);
		if (!existsSync(`${path}chitin.key`)) return t.skip(`no local ${game} install`);
		const prior = VideoDriver;
		setVideoDriver(makeVideo());
		t.after(() => setVideoDriver(prior));
		const quiet = () => {};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: {
				warning: quiet,
				debug: quiet,
				message: quiet,
				error: quiet,
				once: quiet,
				getLevel: () => 0,
			},
		});
		const factory = eng.cache.peekBamFactory("GUISCRCW");
		assert.ok(factory);
		for (const frame of factory.frames.filter(Boolean))
			assert.ok(frame.Frame.w <= expectedW, `${game} GUISCRCW frame ${frame.Frame.w} px wide`);
		// a second lookup returns the same, already scaled factory (no double scaling)
		const again = eng.cache.peekBamFactory("GUISCRCW");
		assert.equal(again.frames[0].Frame.w, factory.frames[0].Frame.w);
		assert.ok(again.frames[0].Frame.w > 0);
		// r2303b: the options checkboxes match their 32×32 CHU controls
		const round = eng.cache.peekBamFactory("ROUNDBUT");
		assert.ok(round);
		for (const frame of round.frames.filter(Boolean))
			assert.deepEqual([frame.Frame.w, frame.Frame.h], [32, 32], `${game} ROUNDBUT frame`);
	});
}
