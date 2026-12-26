// SPDX-License-Identifier: GPL-2.0-or-later
// CHU-6: the web host's driver factory states the video mode and leaves Interface::InitVideo
// and CreateDisplay (Interface.cpp:458–466, 1083–1092) to boot, which runs them on it once.
import assert from "node:assert/strict";
import test from "node:test";
import { createSDLVideo } from "../src/sdl-video.js";

const fakeCanvas = () => ({
	width: 0,
	height: 0,
	style: {},
	addEventListener() {},
	removeEventListener() {},
	getContext: () => null,
});

test("createSDLVideo builds no display of its own (CHU-6)", async () => {
	const video = await createSDLVideo(fakeCanvas(), {
		backend: "software",
		width: 800,
		height: 600,
	});
	assert.deepEqual(
		{ ...video.screenSize },
		{ w: 800, h: 600 },
		"the mode boot's CreateDisplay reads",
	);
	assert.equal(video.renderer ?? null, null, "no renderer until boot creates the display");
	assert.equal(video.getStats().textures, 0, "stats are readable before boot");
	assert.equal(video.backend, "sdl-software");

	// what boot then does, once (Interface.cpp:1083–1092, 458–466)
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 800, h: 600 }, 32, false, "GemRB", false), 0);
	assert.ok(video.renderer, "the one display and renderer");
	assert.equal(video.backend, `sdl-${video.renderer.name}`);
});
