// SPDX-License-Identifier: GPL-2.0-or-later
// A real game from its boot to its end through @gemrb-js/host, on SDL's software renderer: no page, and nothing of
// apps/game. Any program with a canvas can do the same.
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, isBG2OrEE } from "@gemrb-js/engine";
import { returnToStart } from "@gemrb-js/engine/GUIScripts/GUICommonWindows.js";
import {
	createGameClock,
	createSDLVideo,
	enterGame,
	gameConfig,
	gameFrame,
	mountEngine,
	runMenus,
} from "@gemrb-js/host";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { arrangeDebugParty, devEntryRecipe, startArea } from "@gemrb-js/scenarios";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const FRAME_MS = 20;

/** The little of a browser that a canvas needs: events, and pictures one after the other when the test asks. */
function fakeBrowser(t) {
	const waiting = new Map();
	let last = 0;
	let now = 0;
	const parts = {
		window: new EventTarget(),
		document: Object.assign(new EventTarget(), { hasFocus: () => true }),
		requestAnimationFrame: (callback) => {
			waiting.set(++last, callback);
			return last;
		},
		cancelAnimationFrame: (id) => waiting.delete(id),
	};
	for (const [name, value] of Object.entries(parts)) {
		const before = Object.getOwnPropertyDescriptor(globalThis, name);
		Object.defineProperty(globalThis, name, { configurable: true, value });
		t.after(() => {
			if (before) Object.defineProperty(globalThis, name, before);
			else Reflect.deleteProperty(globalThis, name);
		});
	}
	return {
		waiting,
		canvas: Object.assign(new EventTarget(), {
			width: 0,
			height: 0,
			style: {},
			getContext: () => null,
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 1366, height: 768 }),
			setPointerCapture() {},
			focus() {},
		}),
		/** One picture of the display, and time for what waits on files. */
		async frame() {
			now += FRAME_MS;
			const due = [...waiting.values()];
			waiting.clear();
			for (const callback of due) callback(now);
			await new Promise((resolve) => setImmediate(resolve));
		},
	};
}

test("a game runs on a bare canvas, from the boot to its end", { skip }, async (t) => {
	const browser = fakeBrowser(t);
	const { canvas } = browser;
	const frame = gameFrame(null);
	const life = new AbortController();
	const { signal } = life;
	const clock = createGameClock();
	const video = await createSDLVideo(canvas, {
		backend: "software",
		width: frame.w,
		height: frame.h,
	});
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(gameFolder("Baldur's Gate II Enhanced Edition/")),
		compression: nodeCompression,
		config: gameConfig({ frame }),
		video,
		getMilliseconds: clock.now,
		logger: quiet,
	});
	assert.ok(isBG2OrEE(eng));

	const mounted = mountEngine(eng, video, { canvas, frame, compression: nodeCompression, signal });
	const area = startArea(eng);
	eng.armDevStart(devEntryRecipe(eng, { debugMode: true, startArea: area }));
	let entry = null;
	const menus = runMenus(mounted, { signal }).then((result) => {
		entry = result;
	});
	for (let i = 0; i < 400 && !entry; i++) await browser.frame();
	await menus;
	assert.equal(browser.waiting.size, 0, "the menus have stopped drawing");

	const seen = { drawn: 0, ticked: 0, failed: [], ended: [] };
	let waits = false;
	const game = await enterGame(mounted, {
		clock,
		start: { area, leader: entry.pc, saved: false, arrange: (map) => arrangeDebugParty(eng, map) },
		page: {
			waits: () => waits,
			drawn: () => seen.drawn++,
			ticked: () => seen.ticked++,
			failed: (error) => seen.failed.push(error),
			ended: (exit) => seen.ended.push(exit),
		},
	});
	assert.equal(game.area, area.toUpperCase());
	assert.equal(eng.game.selected.length, eng.game.pcs.length, "a new party is selected");
	const spots = eng.game.pcs.map(({ Pos }) => `${Pos.x},${Pos.y}`);
	assert.equal(new Set(spots).size, spots.length, "nobody stands on somebody else");

	assert.equal(game.hud, null);
	const services = { saves: null, saveOperation() {}, onLoadGame() {}, saveConfig() {} };
	assert.equal(await game.openWindows(services), game.hud);
	assert.ok(game.hud, "the windows of the game are open");

	game.draw();
	assert.equal(seen.drawn, 1, "the first picture comes before the loop");
	game.run();
	const real = clock.now;
	for (let i = 0; i < 10; i++) {
		await browser.frame();
		await new Promise((resolve) => setTimeout(resolve, FRAME_MS));
	}
	assert.equal(seen.drawn, 11);
	assert.ok(seen.ticked > 0, "the engine goes on");
	assert.deepEqual(seen.failed, []);

	const { width, height } = canvas;
	Object.assign(canvas, { width: 2 * width, height: 2 * height }); // a finer canvas (AUTOSAVEPIC-1)
	const picture = game.preview();
	Object.assign(canvas, { width, height });
	assert.deepEqual(
		[picture.Frame.w, picture.Frame.h],
		[frame.w, frame.h].map((size) => Math.floor(size / 5)),
	);
	let lit = 0;
	for (let x = picture.Frame.w >> 1; x < picture.Frame.w; x++)
		for (let y = picture.Frame.h >> 1; y < picture.Frame.h; y++) {
			const { r, g, b } = picture.getPixel({ x, y });
			if (r + g + b) lit++;
		}
	assert.ok(lit > 100, `the lower right quarter is drawn too, ${lit} pixels of it`);

	waits = true;
	const { ticked } = seen;
	await browser.frame();
	const stopped = real();
	await new Promise((resolve) => setTimeout(resolve, 2 * FRAME_MS));
	await browser.frame();
	assert.equal(real(), stopped, "the clock stands still while the page is busy");
	assert.equal(seen.ticked, ticked);
	assert.equal(seen.drawn, 13, "and the picture is still drawn");
	waits = false;

	// "Quit" in the game's own menu: the page hears of it once, and nothing is drawn any more
	returnToStart(eng.guiScriptSvc());
	await browser.frame();
	await browser.frame();
	assert.deepEqual(seen.ended, [false], "to the main menu, not out of the program");
	assert.equal(browser.waiting.size, 0, "the loop has stopped");

	const { drawn } = seen;
	const dispose = t.mock.method(eng, "dispose", () => {
		assert.deepEqual(mounted.windows.manager.windows, [], "the windows go before the engine");
	});
	life.abort();
	game.close();
	assert.equal(
		dispose.mock.callCount(),
		1,
		"the engine lets go of the game (Interface.cpp:676–699)",
	);
	await browser.frame();
	assert.equal(seen.drawn, drawn);
});
