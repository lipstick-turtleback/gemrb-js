// The canvas as SDL's window, without a real page.
// SPDX-License-Identifier: Zlib
import assert from "node:assert/strict";
import test from "node:test";
import {
	canHoldEscape,
	canvasMouseCapture,
	fitCanvasToStage,
	setCanvasFullscreen,
} from "@gemrb-js/sdl/web";

test("fullscreen requests use the canvas parent and its document", async () => {
	const calls = [];
	const parent = { requestFullscreen: async () => calls.push("enter") };
	const ownerDocument = { fullscreenElement: null, exitFullscreen: async () => calls.push("exit") };
	const canvas = { parentElement: parent, ownerDocument };
	assert.equal(setCanvasFullscreen(canvas, true), true);
	ownerDocument.fullscreenElement = parent;
	assert.equal(setCanvasFullscreen(canvas, false), true);
	assert.deepEqual(calls, ["enter", "exit"]);
});

test("the full screen keeps Esc for the game where the browser allows it", async () => {
	const calls = [];
	const keyboard = {
		lock: async (keys) => calls.push(["lock", ...keys]),
		unlock: () => calls.push(["unlock"]),
	};
	const enter = async (view, requestFullscreen = async () => calls.push(["enter"])) => {
		const parentElement = { requestFullscreen };
		const ownerDocument = {
			defaultView: view,
			fullscreenElement: null,
			exitFullscreen: async () => calls.push(["exit"]),
		};
		const canvas = { parentElement, ownerDocument };
		setCanvasFullscreen(canvas, true);
		await new Promise(setImmediate);
		ownerDocument.fullscreenElement = parentElement;
		setCanvasFullscreen(canvas, false);
		await new Promise(setImmediate);
		return calls.splice(0);
	};
	const view = { navigator: { keyboard } };
	assert.ok(canHoldEscape(view));
	assert.deepEqual(await enter(view), [["enter"], ["lock", "Escape"], ["exit"], ["unlock"]]);
	// Safari and Firefox have no such call, and a refused full screen must not take the key
	assert.ok(!canHoldEscape({ navigator: {} }));
	assert.deepEqual(await enter({ navigator: {} }), [["enter"], ["exit"]]);
	const refused = await enter(view, () => Promise.reject(new Error("denied")));
	assert.ok(!refused.some(([name]) => name === "lock"));
});

test("the canvas fits the video mode into the stage, whatever its own size is yet", () => {
	// boot resizes the canvas only when it creates the display, so it still has the page's 640×480
	const canvas = { width: 640, height: 480, style: {} };
	const frame = { w: 1366, h: 768 };
	fitCanvasToStage(canvas, { clientWidth: 1400, clientHeight: 384 }, frame);
	const { width, height } = canvas.style;
	assert.deepEqual([width, height], ["683px", "384px"]);
	fitCanvasToStage(canvas, { clientWidth: 683, clientHeight: 600 }, frame);
	assert.deepEqual(canvas.style, { width: "683px", height: "384px", imageRendering: "auto" });
	assert.deepEqual([canvas.width, canvas.height], [640, 480], "the backing surface is not touched");
});

test("a canvas with more pixels than the screen is shrunk smoothly (SHARPSHRINK-1)", () => {
	const frame = { w: 1000, h: 500 };
	const rendering = (density, stageWidth, devicePixelRatio) => {
		const ownerDocument = { defaultView: { devicePixelRatio } };
		const canvas = { style: {}, ownerDocument };
		fitCanvasToStage(canvas, { clientWidth: stageWidth, clientHeight: 900 }, frame, density);
		return canvas.style.imageRendering;
	};
	assert.equal(rendering(1, 1000, 1), "pixelated");
	assert.equal(rendering(1, 1500, 1), "pixelated", "enlarged pixels stay hard");
	assert.equal(rendering(2, 1000, 1), "auto", "doubled text on a plain screen");
	assert.equal(rendering(2, 1000, 2), "pixelated", "one to one on a Retina screen");
	assert.equal(rendering(2, 1000, 1.5), "auto");
});

test("SDL_CaptureMouse maps to pointer capture of the latest press (SDL20Video.cpp:1195, EventMgr.cpp:259-274)", () => {
	const calls = [];
	const canvas = Object.assign(new EventTarget(), {
		captured: null,
		setPointerCapture(id) {
			calls.push(["set", id]);
			this.captured = id;
		},
		hasPointerCapture(id) {
			return this.captured === id;
		},
		releasePointerCapture(id) {
			calls.push(["release", id]);
			this.captured = null;
		},
	});
	const press = (type, pointerId) =>
		canvas.dispatchEvent(Object.assign(new Event(type), { pointerId }));
	const capture = canvasMouseCapture(canvas);
	assert.equal(canvasMouseCapture(canvas), capture, "one tracker per canvas, no stacked listeners");
	const warn = console.warn;
	const warnings = [];
	console.warn = (...a) => warnings.push(a.join(" "));
	try {
		assert.equal(capture(true), false, "no press yet: refused and logged");
		assert.match(warnings[0], /before any press/);
		assert.equal(capture(false), true);
		press("pointerdown", 7);
		assert.equal(capture(true), true);
		press("pointerup", 7);
		assert.equal(capture(false), true);
		// press+release inside one frame: the engine's capture arrives after the lift
		press("pointerdown", 9);
		press("pointerup", 9);
		assert.equal(capture(true), true);
		assert.equal(capture(false), true);
		canvas.setPointerCapture = () => {
			throw new Error("NotFoundError");
		};
		press("pointerdown", 11);
		assert.equal(capture(true), false, "a browser refusal is a logged failure");
		assert.match(warnings[1], /capture change failed true 11 NotFoundError/);
	} finally {
		console.warn = warn;
	}
	assert.deepEqual(calls, [
		["set", 7],
		["release", 7],
	]);
});

test("a subpixel remainder fills the stage while an ultrawide stage keeps its margins", () => {
	const canvas = { style: {} };
	const fit = (clientWidth, clientHeight) => {
		fitCanvasToStage(canvas, { clientWidth, clientHeight }, { w: 1366, h: 768 }, 2);
		return [canvas.style.width, canvas.style.height];
	};
	assert.deepEqual(fit(1920, 1080), ["1920px", "1080px"]);
	assert.deepEqual(fit(2560, 1440), ["2560px", "1440px"]);
	assert.deepEqual(fit(3840, 2160), ["3840px", "2160px"]);
	assert.deepEqual(fit(2560, 1080), ["1920px", "1080px"]);
});
