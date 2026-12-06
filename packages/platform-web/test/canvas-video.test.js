// Canvas video driver (src/canvas-video.js): the GL shader law of RenderCopyShaded
// (Shaders/BlitRGBA.glsl), the blend-mode table (SDL20Video.cpp:590–611) and the
// driver wiring, against a recording canvas.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	BlitFlags as F,
	Font,
	OverHeadText,
	Point,
	Region,
	ScriptableType,
	Sprite2D,
} from "@grb/engine";
import {
	blitAlpha,
	compositeOp,
	createCanvasVideo,
	paletteToRGBA,
	shadeRGBA,
	stencilChannel,
	stencilMaskRGBA,
} from "../src/canvas-video.js";
import { driverSeams } from "../src/video-driver-seams.js";

test("shadeRGBA: COLOR_MOD multiplies by the tint, alpha untouched", () => {
	const out = shadeRGBA(new Uint8ClampedArray([200, 100, 50, 77]), F.COLOR_MOD, {
		r: 255,
		g: 128,
		b: 0,
	});
	assert.deepEqual([...out], [200, 50, 0, 77]);
});

test("shadeRGBA: GREY is the channel mean; SEPIA lifts red 21 and drops blue 32 (BlitRGBA.glsl:43–48)", () => {
	const px = new Uint8ClampedArray([90, 60, 30, 255]); // mean 60
	assert.deepEqual([...shadeRGBA(px, F.GREY)], [60, 60, 60, 255]);
	assert.deepEqual([...shadeRGBA(px, F.SEPIA)], [81, 60, 28, 255]);
	assert.deepEqual(
		[...shadeRGBA(new Uint8ClampedArray([9, 9, 9, 255]), F.SEPIA)],
		[30, 9, 0, 255],
		"blue floors at 0",
	);
	assert.deepEqual([...shadeRGBA(px, F.GREY | F.SEPIA)], [60, 60, 60, 255], "GREY overrides SEPIA");
});

test("shadeRGBA: COLOR_MOD applies before GREY", () => {
	const out = shadeRGBA(new Uint8ClampedArray([255, 255, 255, 255]), F.COLOR_MOD | F.GREY, {
		r: 255,
		g: 0,
		b: 0,
	});
	assert.deepEqual([...out], [85, 85, 85, 255]);
});

test("blitAlpha: ALPHA_MOD takes the tint alpha, HALFTRANS halves it (SDL20Video.cpp:565–573)", () => {
	assert.equal(blitAlpha(0), 1);
	assert.equal(blitAlpha(F.ALPHA_MOD, { a: 102 }), 102 / 255);
	assert.equal(blitAlpha(F.HALFTRANS), 127 / 255);
	assert.equal(blitAlpha(F.ALPHA_MOD | F.HALFTRANS, { a: 100 }), 50 / 255);
});

test("compositeOp follows SetTextureBlendMode's precedence (SDL20Video.cpp:590–611)", () => {
	assert.equal(compositeOp(F.ADD | F.BLENDED), "lighter");
	assert.equal(compositeOp(F.MOD), "multiply");
	assert.equal(compositeOp(F.ONE_MINUS_DST | F.BLENDED), "screen");
	assert.equal(compositeOp(F.BLENDED), "source-over");
	assert.equal(compositeOp(F.HALFTRANS), "source-over");
	assert.equal(compositeOp(0), "source-over");
});

test("stencilChannel: RED/GREEN/BLUE pick r/g/b, everything else alpha (SDL20Video.cpp:490–497)", () => {
	assert.equal(stencilChannel(F.STENCIL_RED | F.STENCIL_DITHER), 0);
	assert.equal(stencilChannel(F.STENCIL_GREEN), 1);
	assert.equal(stencilChannel(F.STENCIL_BLUE), 2);
	assert.equal(stencilChannel(F.STENCIL_ALPHA), 3);
});

test("stencilMaskRGBA: without dither the cut is the channel value; with dither a checkerboard", () => {
	// 2x2 stencil: red 0xff, 0x80, 0, 0xff
	const s = new Uint8ClampedArray([255, 0, 0, 0, 128, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0]);
	const plain = stencilMaskRGBA(s, 2, 2, 0, false);
	assert.deepEqual([plain[3], plain[7], plain[11], plain[15]], [255, 128, 0, 255]);
	const dith = stencilMaskRGBA(s, 2, 2, 0, true);
	// covered pixels are cut where x + y is even, kept where odd; uncovered stay
	assert.deepEqual([dith[3], dith[7], dith[11], dith[15]], [255, 0, 0, 255]);
	const shifted = stencilMaskRGBA(s, 2, 2, 0, true, 1, 0);
	assert.deepEqual(
		[shifted[3], shifted[7], shifted[11], shifted[15]],
		[0, 255, 0, 0],
		"parity follows screen x",
	);
});

// --- the driver against a recording canvas ---

globalThis.ImageData ??= class {
	constructor(data, w, h) {
		this.data = data;
		this.width = w;
		this.height = h;
	}
};

function fakeCanvas(w, h, log) {
	const state = { globalAlpha: 1, globalCompositeOperation: "source-over" };
	const ctx = {
		...state,
		imageSmoothingEnabled: true,
		fillStyle: "",
		strokeStyle: "",
		lineWidth: 1,
		save: () => log.push(["save"]),
		restore: () => log.push(["restore"]),
		translate: (...a) => log.push(["translate", ...a]),
		scale: (...a) => log.push(["scale", ...a]),
		beginPath() {},
		rect() {},
		clip: () => log.push(["clip"]),
		clearRect: (...a) => log.push(["clearRect", ...a]),
		fillRect: (...a) => log.push(["fillRect", ...a]),
		strokeRect() {},
		moveTo() {},
		lineTo() {},
		closePath() {},
		stroke() {},
		ellipse() {},
		arc() {},
		putImageData() {},
		readbacks: 0,
		getImageData(x, y, gw, gh) {
			this.readbacks++;
			return { data: new Uint8ClampedArray(gw * gh * 4).fill(255) };
		},
		drawImage(img, ...a) {
			log.push(["drawImage", img.tag, ctx.globalAlpha, ctx.globalCompositeOperation, ...a]);
		},
	};
	const canvas = {
		width: w,
		height: h,
		style: {}, // setGamma writes CSS filters here
		tag: `canvas${w}x${h}`,
		getContext(_type, options) {
			if (!("contextOptions" in canvas)) canvas.contextOptions = options;
			return ctx;
		},
		ctx,
	};
	return canvas;
}

function driver() {
	const log = [];
	const screen = fakeCanvas(320, 200, log);
	const canvases = [screen];
	let n = 0;
	const video = createCanvasVideo(screen, {
		createCanvas: (w, h) => {
			const c = fakeCanvas(w, h, log);
			c.tag = `off${n++}`;
			canvases.push(c);
			return c;
		},
		getMilliseconds: () => 0,
	});
	return { video, log, screen, canvases };
}

test("overhead text renders glyphs through the live canvas video contract", () => {
	const { video, log } = driver();
	const font = new Font(null, 14, 7, false);
	font.createGlyphForCharSprite(97, {
		Frame: { w: 8, h: 14, y: 7 },
		pixels: new Uint8Array(8 * 14 * 4).fill(255),
	});
	const overhead = new OverHeadText(
		{ Type: ScriptableType.ST_ACTOR, circleSize: 0, Pos: new Point(160, 50) },
		{
			game: { gameTime: 10 },
			time: { ticksPerSec: 15, defaultTicksPerSec: 15, ticks2Ms: (t) => t },
			hasFeature: () => false,
			video,
			getTextFont: () => font,
		},
	);
	overhead.setText("a");
	overhead.draw();
	assert.ok(
		log.some(([op]) => op === "drawImage"),
		"glyph reaches the canvas driver",
	);
});

const spr = (w = 8, h = 8) => {
	const s = new Sprite2D(
		new Region(0, 0, w, h),
		new Uint8Array(w * h * 4),
		{ Amask: 0xff000000 },
		w * 4,
	);
	return s;
};

test("driver: the display buffer wraps the canvas at its size", () => {
	const { video } = driver();
	assert.equal(video.display.canvas.tag, "canvas320x200");
	assert.deepEqual(video.getScreenSize(), { w: 320, h: 200 });
	video.resize(640, 400);
	assert.equal(video.display.size().w, 640);
});

test("driver: display, buffer, and shaded-sprite readbacks opt into CPU canvases", () => {
	const { video, screen, canvases } = driver();
	assert.deepEqual(screen.contextOptions, { willReadFrequently: true });
	const buffer = video.createBuffer(new Region(0, 0, 2, 2), 0);
	assert.deepEqual(buffer.canvas.contextOptions, { willReadFrequently: true });
	video.pushDrawingBuffer(video.display);
	video.blitGameSprite(spr(2, 2), new Point(0, 0), F.GREY);
	const shadedBase = canvases.find((canvas) => canvas.ctx.readbacks > 0);
	assert.ok(shadedBase, "shading reads a sprite base");
	assert.deepEqual(shadedBase.contextOptions, { willReadFrequently: true });
});

test("driver: resize() follows a grown display and reopens the full screen clip", () => {
	// Law the message-window host relies on: when the pane canvas grows
	// (SetMWSize small→large, MessageWindow.py:133–155) and this canvas *is* the
	// Video display, resize() must update screenSize and reset screenClip
	// (setScreenClip(null) = full screen, Video.cpp:148–158), else everything
	// below the old height is silently clipped (View blits hit an empty rect).
	const { video, log } = driver();
	assert.deepEqual(video.screenClip, new Region(0, 0, 320, 200));
	video.resize(1024, 237);
	assert.deepEqual(video.screenClip, new Region(0, 0, 1024, 237));
	// A button blit in the grown area must survive the clip (not w=h=0).
	const r = video.clippedDrawingRect(new Region(725, 177, 22, 22));
	assert.deepEqual({ w: r.w, h: r.h }, { w: 22, h: 22 });
	video.pushDrawingBuffer(video.display);
	log.length = 0;
	video.blitSprite(spr(), new Point(725, 177), null, 0);
	assert.ok(
		log.some((c) => c[0] === "drawImage"),
		"blit must reach the display ctx",
	);
});

test("driver: a mirrored, half-transparent blit flips around the destination", () => {
	const { video, log } = driver();
	video.pushDrawingBuffer(video.display);
	log.length = 0;
	video.blitGameSprite(spr(), new Point(10, 20), F.MIRRORX | F.HALFTRANS | F.BLENDED);
	assert.ok(
		log.some((c) => c[0] === "translate" && c[1] === 18 && c[2] === 20),
		"x + w for MIRRORX",
	);
	assert.ok(log.some((c) => c[0] === "scale" && c[1] === -1 && c[2] === 1));
	const draw = log.find((c) => c[0] === "drawImage");
	assert.equal(draw[2], 127 / 255);
	assert.equal(draw[3], "source-over");
});

test("driver: ONE_MINUS_DST draws with 'screen'", () => {
	const { video, log } = driver();
	video.pushDrawingBuffer(video.display);
	video.blitGameSprite(spr(), new Point(10, 10), F.ONE_MINUS_DST);
	assert.equal(
		log.find((c) => c[0] === "drawImage" && c[1] !== undefined && c[3] === "screen")?.[3],
		"screen",
	);
});

test("driver: a stencil blit goes through the scratch canvas and a channel mask", () => {
	const { video, log } = driver();
	video.pushDrawingBuffer(video.display);
	const stencil = video.createBuffer(new Region(0, 0, 320, 200), 1);
	video.setStencilBuffer(stencil);
	log.length = 0;
	video.blitGameSprite(spr(), new Point(10, 10), F.STENCIL_RED | F.BLENDED);
	const ops = log.filter((c) => c[0] === "drawImage").map((c) => c[3]);
	assert.deepEqual(ops, ["source-over", "destination-out", "source-over"], "draw, cut, copy");
});

test("driver: a NONE fill replaces the pixels (clear then fill), BLENDED blends over them", () => {
	const { video, log } = driver();
	video.pushDrawingBuffer(video.display);
	log.length = 0;
	video.drawRect(new Region(1, 2, 3, 4), { r: 0, g: 0, b: 255, a: 128 }, true, 0);
	assert.deepEqual(
		log.filter((c) => c[0] === "clearRect" || c[0] === "fillRect").map((c) => c[0]),
		["clearRect", "fillRect"],
	);
	log.length = 0;
	video.drawRect(new Region(1, 2, 3, 4), { r: 0, g: 0, b: 255, a: 128 }, true, F.BLENDED);
	assert.deepEqual(
		log.filter((c) => c[0] === "clearRect" || c[0] === "fillRect").map((c) => c[0]),
		["fillRect"],
	);
});

test("driver: a filled polygon is drawn as its rasterized spans (SDL20Video.cpp:703–715)", () => {
	const { video, log } = driver();
	video.pushDrawingBuffer(video.display);
	log.length = 0;
	const poly = {
		BBox: new Region(100, 50, 10, 3),
		rasterData: [[{ start: 0, end: 4 }], [{ start: 2, end: 9 }]],
	};
	video.drawPolygon(poly, new Point(7, 8), { r: 255, g: 0, b: 0, a: 255 }, true, F.BLENDED);
	const fills = log.filter((c) => c[0] === "fillRect").map((c) => c.slice(1));
	assert.deepEqual(fills, [
		[7, 8, 5, 1],
		[9, 9, 8, 1],
	]);
});

test("paletteToRGBA: indices look up the palette; the colour key is transparent (Paletted8Bit)", () => {
	const palette = {
		colors: [
			{ r: 0, g: 255, b: 0, a: 255 },
			{ r: 10, g: 20, b: 30, a: 128 },
			{ r: 200, g: 100, b: 50, a: 255 },
		],
	};
	// 2x2, pitch 3 (one pad byte per row)
	const out = paletteToRGBA(new Uint8Array([1, 2, 99, 0, 2, 99]), 2, 2, 3, palette, 0);
	assert.deepEqual([...out], [10, 20, 30, 128, 200, 100, 50, 255, 0, 0, 0, 0, 200, 100, 50, 255]);
});

test("driver: a CreateLight sprite (Paletted8Bit, 1 byte a pixel) blits without a short RGBA read", async () => {
	// the browser's ImageData throws when data.length !== 4*w*h; the fake above does not check
	const lax = globalThis.ImageData;
	globalThis.ImageData = class extends lax {
		constructor(data, w, h) {
			if (data.length !== 4 * w * h) throw new RangeError(`IndexSizeError ${data.length}`);
			super(data, w, h);
		}
	};
	try {
		const { createLight } = await import("@grb/engine");
		const { video, log } = driver();
		const light = createLight({ w: 24, h: 16, center: () => new Point(12, 8) }, 128, {
			videoDriver: video,
		});
		assert.equal(light.pitch, 24, "SDLVideo CreateSprite: pitch = w * Bpp (1)");
		video.pushDrawingBuffer(video.display);
		log.length = 0;
		video.blitGameSprite(light, new Point(40, 40), F.BLENDED);
		assert.ok(log.some((c) => c[0] === "drawImage"));
	} finally {
		globalThis.ImageData = lax;
	}
});

test("driver: BlitVideoBuffer draws at the buffer's own origin plus the offset (SDL20Video.cpp:443–452)", () => {
	const { video, log } = driver();
	const buffer = video.createBuffer(new Region(131, 80, 20, 10), 0);
	video.pushDrawingBuffer(video.display);
	log.length = 0;
	video.blitVideoBuffer(buffer, new Point(), F.BLENDED);
	video.blitVideoBuffer(buffer, new Point(5, -3), F.BLENDED);
	const draws = log.filter((entry) => entry[0] === "drawImage" && entry[1] === buffer.canvas.tag);
	assert.deepEqual(
		draws.map((entry) => entry.slice(-2)),
		[
			[131, 80],
			[136, 77],
		],
	);
});

// The engine's Video driver contract (core/Video/Video.js #host names, Video.h:118–198).
// A driver that omits a seam is silently refused by Video#host, which is how the canvas
// backend lost blitVideoBufferFully (scaled windows never composited) and the text-input
// trio (r1709, wave-13 S1-14).
const VIDEO_DRIVER_SEAMS = [
	"newVideoBuffer",
	"createDriverDisplay",
	"setFullscreenMode",
	"init",
	"setWindowTitle",
	"toggleGrabInput",
	"captureMouse",
	"startTextInput",
	"stopTextInput",
	"inTextInput",
	"touchInputEnabled",
	"configurePointer",
	"setGamma",
	"createSprite",
	"blitSpriteNativeClipped",
	"blitVideoBuffer",
	"blitVideoBufferScaled",
	"blitVideoBufferFully",
	"drawCircleImp",
	"drawEllipseImp",
	"drawLineImp",
	"drawLinesImp",
	"drawPointImp",
	"drawPointsImp",
	"drawPolygonImp",
	"drawRectImp",
	"drawRawGeometry",
	"getDisplayRefreshRate",
	"getMilliseconds",
	"getVirtualRefreshCap",
	"swapBuffersImp",
	"wait",
	"pollEvents",
];

test("the canvas driver supplies every Video driver seam (Video.h contract)", () => {
	const { video } = driver();
	const missing = VIDEO_DRIVER_SEAMS.filter((name) => typeof video.services[name] !== "function");
	assert.deepEqual(missing, [], "no engine call falls through to the missing-seam log");
});

test("init answers 0 and keeps a display (Video.h:118)", () => {
	const { video } = driver();
	assert.equal(video.init(), 0);
	assert.ok(video.display, "the display survives Init");
});

test("the text-input trio reports the field state (Video.h:140–142)", () => {
	const { video } = driver();
	assert.equal(video.inTextInput(), false);
	video.startTextInput();
	assert.equal(video.inTextInput(), true);
	video.stopTextInput();
	assert.equal(video.inTextInput(), false);
});

test("setGamma applies SDL's multipliers as CSS filters (SDL20Video.cpp:1071–1076)", () => {
	const { video, screen } = driver();
	video.setGamma(100, 4);
	assert.equal(screen.style.filter, `brightness(${1 + 100 * 0.0015}) contrast(${1 + 4 * 0.05})`);
});

test("blitVideoBufferFully composites the whole buffer onto the drawing buffer (SDL20Video.cpp:454–458)", () => {
	const { video, log } = driver();
	const buf = video.createBuffer(new Region(0, 0, 320, 200), 32);
	assert.ok(buf, "a buffer is created");
	log.length = 0;
	video.blitVideoBufferFully(buf, 0, null);
	const draws = log.filter((e) => e[0] === "drawImage");
	assert.equal(draws.length, 1, "the scaled-window composite reaches the canvas");
});

test("drawRawGeometry refuses once and canDrawRawGeometry stays false (Video.h:185–189)", () => {
	const { video } = driver();
	assert.equal(video.canDrawRawGeometry(), false);
	video.drawRawGeometry([], [], 0);
	video.drawRawGeometry([], [], 0);
	assert.equal(video.canDrawRawGeometry(), false, "the engine keeps using the software path");
});

test("the shared adapter seams answer the Video.h contract (one home, both backends)", () => {
	const lines = [];
	const seams = driverSeams({
		canvas: { style: {}, requestPointerLock: () => {} },
		warn: (m) => lines.push(m),
	});
	for (const name of [
		"setWindowTitle",
		"toggleGrabInput",
		"startTextInput",
		"stopTextInput",
		"inTextInput",
		"touchInputEnabled",
		"configurePointer",
		"setGamma",
		"drawRawGeometry",
		"canDrawRawGeometry",
	]) {
		assert.equal(typeof seams[name], "function", `${name} is a seam`);
	}
	assert.equal(seams.toggleGrabInput(), true, "grab toggles on");
	assert.equal(seams.toggleGrabInput(), false, "and off");
	assert.equal(seams.canDrawRawGeometry(), false, "software backends cannot draw raw geometry");
	seams.configurePointer(1, 1, 0, 0);
	seams.configurePointer(1, 1, 0, 0);
	assert.equal(lines.length, 1, "an unsupported capability is logged once (rule 12)");
});
