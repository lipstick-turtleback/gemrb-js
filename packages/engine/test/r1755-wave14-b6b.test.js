// r1755 (wave-14 batch B6, part 2) — the font atlas law S5-05 disproved.
//
// Upstream's BlitGlyphToCanvas starts from `Point blitPoint = p + glyph.pos`
// (Font.cpp:30) and AddGlyph passes `p = Point(pageXPos - g.pos.x, (g.pos.y < 0) ? -g.pos.y : 0)`
// (:99) then maps `Region(pageXPos, (g.pos.y < 0) ? 0 : g.pos.y, …)` (:100). So the mapped row
// and the blitted row are the SAME row for both signs — the "upstream's two rows disagree"
// note the port carried (and recorded in decisions r1745) was false. The port now adds
// `glyph.pos` like upstream does.
//
// These pins fail on the pre-r1755 code: the blit ignored `glyph.pos`, and a positive
// `pos.y` mapped segment row 0 while upstream writes (and maps) row `pos.y`.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	blitGlyphToCanvas,
	Font,
	Glyph,
	GlyphAtlasPage,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { GameControl, Point, Size } from "../src/index.js";
import { parseCre } from "../src/plugins/CREImporter/CREImporter.js";

const BPP = 4; // glyph pages are RGBA

/** A `w × h` solid glyph: every pixel is [r, g, b, a]. */
function solid(w, h, pos, rgba = [17, 34, 51, 255]) {
	const pixels = new Uint8Array(w * h * BPP);
	for (let i = 0; i < w * h; i++) pixels.set(rgba, i * BPP);
	return new Glyph(new Size(w, h), pos, pixels, w, BPP);
}

/** The RGBA pixel at (x, y) of a page buffer. */
function pixelAt(buffer, pageW, x, y) {
	const off = (y * pageW + x) * BPP;
	return Array.from(buffer.subarray(off, off + BPP));
}

test("r1755 S5-05: BlitGlyphToCanvas starts at p + glyph.pos (Font.cpp:30)", () => {
	const glyph = solid(2, 2, new Point(3, 4));
	const canvas = new Uint8Array(16 * 16 * BPP);
	blitGlyphToCanvas(glyph, new Point(1, 1), canvas, new Size(16, 16));
	// p (1,1) + pos (3,4) = (4,5)
	assert.deepEqual(
		pixelAt(canvas, 16, 4, 5),
		[17, 34, 51, 255],
		"first glyph pixel lands at p+pos",
	);
	assert.deepEqual(
		pixelAt(canvas, 16, 5, 6),
		[17, 34, 51, 255],
		"the 2×2 block follows the origin",
	);
	assert.deepEqual(pixelAt(canvas, 16, 1, 1), [0, 0, 0, 0], "nothing is written at the bare p");
});

test("r1755 S5-05: a positive pos.y maps the row the blit wrote (Font.cpp:99–100)", () => {
	const page = new GlyphAtlasPage(new Size(64, 32), null);
	const glyph = solid(2, 2, new Point(0, 5));
	assert.equal(page.addGlyph(97, glyph), true);
	const segment = page.segments.get(97);
	assert.equal(segment.y, 5, "(g.pos.y < 0) ? 0 : g.pos.y — the mapped row is pos.y");
	assert.deepEqual(
		pixelAt(page.pageData, 64, 0, 5),
		[17, 34, 51, 255],
		"the bitmap is at that row",
	);
	assert.deepEqual(pixelAt(page.pageData, 64, 0, 0), [0, 0, 0, 0], "row 0 stays empty");
	// The page-local glyph the atlas hands out points at the same row.
	const local = page.glyphForChr(97);
	assert.deepEqual(Array.from(local.pixels.subarray(0, BPP)), [17, 34, 51, 255]);
});

test("r1755 S5-05: a negative pos.y still lands on row 0 (both signs agree)", () => {
	const page = new GlyphAtlasPage(new Size(64, 32), null);
	const glyph = solid(2, 2, new Point(0, -3));
	assert.equal(page.addGlyph(98, glyph), true);
	const segment = page.segments.get(98);
	assert.equal(segment.y, 0, "the folded origin is row 0");
	assert.deepEqual(pixelAt(page.pageData, 64, 0, 0), [17, 34, 51, 255]);
	assert.deepEqual(pixelAt(page.pageData, 64, 0, 3), [0, 0, 0, 0], "no stray copy at the fold row");
});

// --- S5-08 / S5-09 — GameControl's config value and GetActor's own arguments -------------

test("r1755 S5-08: EdgeScrollOffset falls back to the config default, not 0", () => {
	// GameControl.cpp:1683 reads core->config.EdgeScrollOffset; InterfaceConfig.h:79 defaults
	// it to 5. With 0 the edge mask equals the frame and no scroll vector can ever be set.
	const bare = new GameControl();
	assert.equal(bare.edgeScrollOffset, 5, "a hand-built control takes the CoreSettings default");
	const configured = new GameControl(null, { edgeScrollOffset: 9 });
	assert.equal(configured.edgeScrollOffset, 9, "boot's configured value wins");
});

test("r1755 S5-08: a real offset makes OnGlobalMouseMove set an edge scroll vector", () => {
	const gc = new GameControl(null, {
		edgeScrollOffset: 5,
		getMouseScrollSpeed: () => 20,
		setMoveViewPort: () => {},
	});
	gc.frame = { x: 0, y: 0, w: 640, h: 480 };
	gc.window = { isDisabled: () => false };
	assert.equal(gc.onGlobalMouseMove({ x: 0, y: 0 }), true);
	assert.equal(gc.vpVector.x, -20, "the top-left corner scrolls both axes (mask inset by 5)");
	assert.equal(gc.vpVector.y, -20);
	// A pointer in the middle is outside the inset mask's expanded band.
	gc.onGlobalMouseMove({ x: 320, y: 240 });
	assert.equal(gc.vpVector.x, 0);
	assert.equal(gc.vpVector.y, 0);
});

test("r1755 S5-09: PerformSelectedAction passes GetActor its own two arguments", () => {
	// Map::GetActor(const Point&, int flags, const Movable* checker = nullptr) (Map.cpp:1922);
	// GameControl.cpp:2355 passes no checker, so the main selected actor is not filtered out.
	const calls = [];
	const area = {
		getActorAt(...args) {
			calls.push(args);
			return null;
		},
	};
	const gc = new GameControl(null, { game: { getCurrentArea: () => area } });
	gc.performSelectedAction({ x: 12, y: 34 });
	assert.equal(calls.length, 1);
	assert.equal(calls[0].length, 2, "no invented third argument (the hover self-filter)");
	assert.equal(calls[0][0].x, 12);
	assert.equal(typeof calls[0][1], "number");
});

test("r1755 S5-12: StringSizeWidth's advance is an ieWord, so kerning wraps (Font.cpp:551–555)", () => {
	// `ieWord chrW = curGlyph.size.w; chrW -= GetKerningOffset(...)` — a 1px glyph with 5px of
	// left kerning advances 65532, not -4. stringSize already kept the `& 0xffff`; this pin
	// keeps the single-line width in step with it.
	const font = new Font(null, 16, 12);
	font.createGlyphForCharSprite(65, { Frame: { w: 1, h: 10, y: 0 } });
	font.kerning.set("65,65", 5);
	assert.equal(font.stringSizeWidth("A"), 1, "the first char carries no kerning");
	assert.equal(font.stringSizeWidth("AA"), 1 + 65532, "1 - 5 wraps to 65532");
});

test("r1755 S4-03: the two undecoded CRE signatures are refused by name (CREImporter.cpp:452–471)", () => {
	// The decoder reads CRE V1.0, V1.2 (EE-RES-1) and V2.2 (PST-SAVE-2, r2188); upstream's Open
	// also knows V9.0/V0.0.
	// The refusal names the versions it wants and logs, so the header's "verified" scope is enforced.
	const sig = (s) => {
		const bytes = new Uint8Array(8 + 16);
		for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
		return { name: `cre-${s.trim()}`, bytes };
	};
	for (const version of ["CRE V9.0", "CRE V0.0"]) {
		const lines = [];
		toggleLogging(true);
		addLogWriter({
			writeLogMessage(m) {
				lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
			},
			flush() {},
		});
		const previous = getMainLogLevel();
		setMainLogLevel(LogLevel.INTERNAL);
		try {
			assert.throws(
				() => parseCre(sig(version)),
				(error) =>
					error.name === "UnsupportedFormatError" &&
					error.message.includes(version) &&
					error.message.includes("CRE V1.0"),
				`${version} must be refused with the accepted signature named`,
			);
		} finally {
			setMainLogLevel(previous);
		}
		assert.ok(
			lines.some((l) => l.includes("only 'CRE V1.0', 'CRE V1.2' and 'CRE V2.2' are decoded")),
			`${version}: rule 12 wants the refusal in the console — ${lines.join(" | ")}`,
		);
	}
});
