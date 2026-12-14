// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/interface/window-drawing.md.
//
// A "draws" claim is checkable here because the engine composes into a video
// seam: every test below drives the ported View/Window/WindowManager code with a
// recording Video stand-in and asserts the call sequence, the rects and the
// flags — never a pixel. The engine's own gui-draw/gui-windowframe tests pin the
// individual rasters; these pin the *laws the page states* that those tests do
// not: when NeedsDraw is sampled, what the window-local drawing space means, who
// occludes whom, and how the CHU panel stride is recovered from the file.

import assert from "node:assert/strict";
import test from "node:test";
import { View, ViewFlags } from "../../../packages/engine/src/core/GUI/View.js";
import { Window, WindowFlags } from "../../../packages/engine/src/core/GUI/Window.js";
import { WindowManager } from "../../../packages/engine/src/core/GUI/WindowManager.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { parseChu } from "../../../packages/engine/src/plugins/CHUImporter/CHUImporter.js";

/** Recording Video stand-in: clip history, rects (with their target buffer). */
function recordingVideo(w = 100, h = 100) {
	const video = {
		screenSize: { w, h },
		screenClip: new Region(0, 0, w, h),
		clips: [],
		rects: [],
		buffers: [],
		stack: [],
		setScreenClip(clip) {
			// Video.cpp:148–158 — null restores the whole-screen clip.
			const copy = clip ? new Region(clip) : new Region(0, 0, w, h);
			video.clips.push(copy);
			video.screenClip = copy;
		},
		blitSprite(spr, p, clip, flags) {
			video.blits ??= [];
			video.blits.push({ spr, x: p.x, y: p.y, flags });
		},
		drawRect(rgn, color, fill = false, flags = 0) {
			video.rects.push({ rgn: new Region(rgn), color, fill, flags, buffer: video.stack.at(-1) });
		},
		createBuffer(rect) {
			const buffer = {
				rect: new Region(rect),
				origin: () => new Point(buffer.rect.x, buffer.rect.y),
				setOrigin(p) {
					buffer.rect.x = p.x;
					buffer.rect.y = p.y;
				},
				clear() {},
			};
			video.buffers.push(buffer);
			return buffer;
		},
		destroyBuffer() {},
		pushDrawingBuffer(b) {
			video.stack.push(b);
		},
		popDrawingBuffer() {
			// Video.cpp: the stack never loses its last buffer.
			if (video.stack.length > 1) video.stack.pop();
		},
		blitVideoBuffer(buffer, p, flags) {
			video.composited ??= [];
			video.composited.push({ buffer, x: p.x, y: p.y, flags });
		},
	};
	return video;
}

/** A view whose animation state flips inside WillDraw, like Button's does. */
class AnimatedProbe extends View {
	constructor(frame, { animatedBefore, animatedAfter }) {
		super(frame);
		this.backgroundColor = new Color(7, 7, 7, 255);
		this.animatedBefore = animatedBefore;
		this.animatedAfter = animatedAfter;
		this.calls = [];
	}
	isAnimated() {
		return this.calls.includes("will") ? this.animatedAfter : this.animatedBefore;
	}
	willDraw() {
		this.calls.push("will"); // Button.cpp:85–93 converts an ended animation here
	}
	drawSelf() {
		this.calls.push("self");
	}
	didDraw() {
		this.calls.push("did");
	}
}

test("NeedsDraw is sampled before WillDraw, so a state change inside WillDraw waits for the next pass", () => {
	// View.cpp:252 — the sample is taken first *because* WillDraw mutates what
	// NeedsDraw() reads (Button::WillDraw drops an ended animation and stores its
	// last frame as the static Picture, Button.cpp:85–93 with SetPicture's
	// MarkDirty at :82). An animation that is active before the sample still
	// paints in this pass even though WillDraw ends it.
	const video = recordingVideo();
	const activeThenEnded = new AnimatedProbe(new Region(0, 0, 20, 20), {
		animatedBefore: true,
		animatedAfter: false,
	});
	activeThenEnded.draw(video);
	assert.deepEqual(activeThenEnded.calls, ["will", "self", "did"]);

	// The mirror image: nothing needs a draw before the sample, WillDraw starts an
	// animation — the pass skips DrawSelf. View.cpp:269 clears `dirty` at the end
	// of the same draw, so the mark left inside WillDraw only reaches the child
	// invalidation pass, never this frame's DrawSelf.
	const video2 = recordingVideo();
	const idleThenActive = new AnimatedProbe(new Region(0, 0, 20, 20), {
		animatedBefore: false,
		animatedAfter: true,
	});
	idleThenActive.dirty = false;
	idleThenActive.draw(video2);
	assert.deepEqual(idleThenActive.calls, ["will", "did"]);
	assert.deepEqual(video2.rects, [], "no DrawSelf, so no background repaint");
	// …and the next pass does paint it, because NeedsDraw sees the animation now.
	idleThenActive.draw(video2);
	assert.deepEqual(idleThenActive.calls, ["will", "did", "will", "self", "did"]);
	assert.deepEqual(
		video2.rects.map((r) => [r.rgn.x, r.rgn.y, r.color.r]),
		[[0, 0, 7]],
	);
});

test("drawing, clips and control frames are window-local; the screen conversion is the one that adds the window origin", () => {
	const video = recordingVideo(100, 100);
	const win = new Window(new Region(20, 30, 40, 50));
	const child = new View(new Region(4, 5, 20, 20));
	win.addSubview(child);

	// View.cpp:320–337 — ToWindow/FromWindow stop at the null superView, so the
	// Window's own origin never appears: CHU-authored coordinates stay as written.
	assert.deepEqual(win.convertPointToWindow(new Point(4, 5)), new Point(4, 5));
	assert.deepEqual(child.convertPointToWindow(new Point(1, 1)), new Point(5, 6));
	// View.cpp:329–336 — the root returns `p` unchanged, so a window-local point is
	// all FromWindow takes; only FromScreen adds the root frame (WPC-1, fixed).
	assert.deepEqual(child.convertPointFromWindow(new Point(5, 6)), new Point(1, 1));
	// View.cpp:338–356 — ToScreen/FromScreen apply ConvertPointToSuper at the root.
	assert.deepEqual(win.convertPointToScreen(new Point(4, 5)), new Point(24, 35));
	assert.deepEqual(child.convertPointToScreen(new Point(1, 1)), new Point(25, 36));
	assert.deepEqual(child.convertPointFromScreen(new Point(25, 36)), new Point(1, 1));

	win.draw(video);
	// The window's own clip is its buffer-local frame (0,0,40,50), not the screen
	// rect; the child's clip is that intersected with its authored frame.
	assert.deepEqual(video.clips[0], new Region(0, 0, 40, 50));
	// View.cpp:242–248 — a view's clip is exactly `clip.Intersect(DrawingFrame())`, so the
	// child's entry is the parent's buffer-local clip intersected with the authored frame:
	// one entry, at (4,5,20,20), after the parent's and before the screen restore.
	const parentClip = new Region(0, 0, 40, 50);
	const childClip = parentClip.intersect(new Region(4, 5, 20, 20));
	const hits = video.clips.flatMap((c, i) => (c.x === 4 && c.y === 5 ? [i] : []));
	assert.deepEqual(
		hits.map((i) => video.clips[i]),
		[childClip],
		"exactly one clip at the child's authored frame",
	);
	assert.ok(hits[0] > 0, "it comes after the parent's own clip");
	assert.ok(hits[0] < video.clips.length - 1, "and before the screen clip is restored");
	// Window.cpp:170–179 — the screen position rides on the back buffer instead.
	assert.deepEqual(win.backBuffer.rect, new Region(20, 30, 40, 50));
	assert.deepEqual(
		video.buffers.map((b) => [b.rect.x, b.rect.y]),
		[[20, 30]],
	);
});

test("only the front window occludes, and only an opaque, drawing, fully covered window is culled", () => {
	/** Draw `entries` (front-first) and report which windows painted. */
	const painted = (entries) => {
		const video = recordingVideo(100, 100);
		const wm = new WindowManager();
		wm.gameWin = null;
		wm.windows.push(...entries.map((e) => e.win));
		wm.drawWindows(video);
		// Each window's only fill is its own background colour (DrawBackground).
		return new Set(video.rects.filter((r) => r.fill).map((r) => r.color.r));
	};
	const make = (x, y, w, h, r) => {
		const win = new Window(new Region(x, y, w, h));
		win.backgroundColor = new Color(r, 0, 0, 255);
		return win;
	};

	// A window fully covered by the *front* window is skipped (WindowManager.cpp:676–684).
	const front = make(0, 0, 60, 60, 1);
	const back = make(10, 10, 40, 40, 2);
	assert.deepEqual(painted([{ win: front }, { win: back }]), new Set([1]));

	// The same window covered by a *middle* window is still drawn: upstream only ever
	// compares against `frontWin` (the comment at :676 says exactly that).
	const smallFront = make(0, 0, 20, 20, 1);
	const middle = make(0, 0, 60, 60, 3);
	assert.deepEqual(
		painted([{ win: smallFront }, { win: middle }, { win: back }]),
		new Set([1, 3, 2]),
	);

	// An AlphaChannel or Invisible front window culls nothing (:677).
	const alphaFront = make(0, 0, 60, 60, 1);
	alphaFront.flags |= WindowFlags.AlphaChannel;
	assert.deepEqual(
		painted([{ win: alphaFront }, { win: make(10, 10, 40, 40, 2) }]),
		new Set([1, 2]),
	);
	const hiddenFront = make(0, 0, 60, 60, 1);
	hiddenFront.flags |= ViewFlags.Invisible;
	assert.deepEqual(painted([{ win: hiddenFront }, { win: make(10, 10, 40, 40, 2) }]), new Set([2]));

	// The cull also requires the covered window to need a draw (:677 `win->NeedsDraw()`):
	// a clean window under an opaque front window is drawn anyway — harmless, and the
	// upstream quirk a "fix" would break.
	const cleanFront = make(0, 0, 60, 60, 1);
	const cleanBack = make(10, 10, 40, 40, 2);
	cleanBack.dirty = false;
	assert.deepEqual(painted([{ win: cleanFront }, { win: cleanBack }]), new Set([1, 2]));
});

/** Build a CHUI V1 pack; `panelSize` 36 prefixes each window record with its name. */
function syntheticChu(panelSize) {
	const windows = [
		{ name: "Left", id: 0, w: 64, h: 480, mos: "GUILEFT", first: 0, count: 1 },
		{ name: "Right", id: 1, w: 64, h: 480, mos: "GUIRIGHT", first: 1, count: 1 },
	];
	const windowsOffset = 20;
	const controlsOffset = windowsOffset + windows.length * panelSize;
	const controlTableEnd = controlsOffset + 2 * 8;
	const bytes = new Uint8Array(controlTableEnd + 2 * 40);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("CHUIV1  "), 0);
	dv.setUint32(8, windows.length, true);
	dv.setUint32(12, controlsOffset, true);
	dv.setUint32(16, windowsOffset, true);
	windows.forEach((w, i) => {
		let o = windowsOffset + i * panelSize;
		if (panelSize === 36) {
			bytes.set(new TextEncoder().encode(w.name), o);
			o += 8;
		}
		dv.setUint16(o, w.id, true);
		dv.setUint16(o + 8, w.w, true);
		dv.setUint16(o + 10, w.h, true);
		dv.setUint16(o + 12, 1, true); // backgroundFlag
		dv.setUint16(o + 14, w.count, true);
		bytes.set(new TextEncoder().encode(w.mos), o + 16);
		dv.setUint16(o + 24, w.first, true);
	});
	for (let i = 0; i < 2; i++) {
		// (recordOffset, recordLength) pairs from the control table.
		dv.setUint32(controlsOffset + i * 8, controlTableEnd + i * 40, true);
		dv.setUint32(controlsOffset + i * 8 + 4, 40, true);
	}
	return { bytes, controlsOffset, windowsOffset };
}

test("the CHU panel stride is recovered from the file: exactly 36 bytes per window means a name prefix", () => {
	// IESDP documents only the 28-byte record and GemRB hardcodes 0x1c
	// (CHUImporter.cpp:392–412); the shipped WORLD.CHU uses a 36-byte record whose
	// first 8 bytes are a name. The port derives it from the header gap
	// (controlsOffset − windowsOffset) === windowCount × 36 — an exact match, not
	// NearInfinity's `>= 36` clamp, and for every 28-byte pack the result is
	// byte-identical to GemRB.
	for (const panelSize of [28, 36]) {
		const { bytes, controlsOffset, windowsOffset } = syntheticChu(panelSize);
		const chu = parseChu(bytes, `SYNTH${panelSize}`);
		const gap = controlsOffset - windowsOffset;
		assert.equal(gap, chu.windows.length * panelSize, `fixture gap for ${panelSize}`);
		assert.deepEqual(
			chu.windows.map((w) => [w.windowName, w.windowId, w.backgroundMos]),
			panelSize === 36
				? [
						["Left", 0, "GUILEFT"],
						["Right", 1, "GUIRIGHT"],
					]
				: [
						["", 0, "GUILEFT"],
						["", 1, "GUIRIGHT"],
					],
			`panel stride ${panelSize}`,
		);
		// The control table is (offset, length) pairs from controlsOffset; window 0
		// owns entry 0, window 1 owns entry 1 (firstControlIndex + controlCount).
		assert.equal(chu.controls.length, 2);
	}
});
