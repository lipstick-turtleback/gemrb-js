// SPDX-License-Identifier: GPL-2.0-or-later
// Unit tests for TextArea/TextContainer/SpanSelector raster law (round 1102).
// Pins: (1) ContentContainer::WillDraw narrows the clip by the margins and
// TextContainer::DrawSelf prints inside that narrowed band — the pen carries
// margin.top (TextContainer.cpp:301–349), so a glyph never lands above the clip;
// (2) the dialog option selector draws its own numbered rows below the state
// text, inside the scrollview clip, never inside the container's band
// (TextArea.cpp:18–71, 687–714).

import assert from "node:assert/strict";
import { test } from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Video } from "../src/core/Video/Video.js";

/** A glyph sheet: opaque RGBA block, frame at the origin (Font.js glyphSprite). */
const sheet = (w, h) => ({
	Frame: { x: 0, y: 0, w, h },
	pixels: new Uint8Array(w * h * 4).fill(255),
	getPalette: () => null,
	hasTransparency: () => true,
});

const synthFont = () => {
	const font = new Font(null, 10, 8);
	for (const chr of "123456789. -abcdefghijklmnopqrstuvwxyz") {
		font.createGlyphForCharSprite(chr.charCodeAt(0), sheet(6, 9));
	}
	return font;
};

/** Real engine Video with a recording driver: every blit reports its final
 * destination after Video::ClippedDrawingRect, so clipping is observable. */
function recordingVideo(w = 320, h = 240) {
	const blits = [];
	const services = {
		createDriverDisplay: () => 0,
		newVideoBuffer: (r) => ({
			rect: new Region(r),
			size: () => new Size(r.w, r.h),
			setOrigin: () => {},
			clear: () => {},
		}),
		blitSpriteNativeClipped: (_spr, _src, dst) => {
			blits.push({ x: dst.x, y: dst.y, w: dst.w, h: dst.h });
		},
	};
	const video = new Video(services);
	video.createDisplay({ w, h }, 32, false, "", false);
	return { video, blits };
}

test("dialog state text prints inside the margin-narrowed clip band", () => {
	const { video, blits } = recordingVideo();
	const ta = new TextArea(new Region(0, 0, 200, 60), synthFont());
	ta.setMargins({ top: 2, right: 4, bottom: 2, left: 4 });
	ta.appendText("hello there");
	ta.markDirty();
	ta.draw(video);

	assert.ok(blits.length > 0, "state text must blit glyphs");
	const bandTop = ta.textContainer.drawingFrame().y + ta.textContainer.margin.top;
	for (const b of blits) {
		assert.ok(
			b.h > 0 && b.y >= bandTop,
			`glyph ${b.x},${b.y} must land inside the margin-narrowed band (top ${bandTop})`,
		);
	}
});

test("numbered dialog options draw below the state text, not inside it", () => {
	const { video, blits } = recordingVideo();
	const ta = new TextArea(new Region(0, 0, 200, 60), synthFont());
	ta.appendText("state line");
	ta.setSelectOptions(
		[
			{ value: 1, text: "first option" },
			{ value: 2, text: "second option" },
		],
		true,
	);
	ta.markDirty();
	ta.draw(video);

	const stateOnly = blits.filter((b) => b.y < ta.textContainer.frame.h);
	const optionRows = blits.filter((b) => b.y >= ta.textContainer.frame.h);
	assert.ok(stateOnly.length > 0, "the state line must draw");
	assert.ok(optionRows.length > 0, "the option rows must draw below the state text");
	// Two numbered rows, each fully visible (never trimmed to zero height).
	assert.ok(
		optionRows.every((b) => b.h > 0),
		"option glyphs must not be clipped away",
	);
	const first = optionRows[0];
	assert.ok(first.y >= ta.selectOptions.frame.y + ta.selectOptions.margin.top);
});

test("option tint multiplies the printed foreground without changing the background (TextContainer.cpp:253–259)", () => {
	const { video } = recordingVideo();
	const font = synthFont();
	const ta = new TextArea(new Region(0, 0, 200, 80), font);
	ta.appendText("line");
	ta.setSelectOptions([{ value: 1, text: "choice", tint: new Color(128, 255, 0, 128) }]);
	const span = ta.selectOptions.textAtIndex(0);
	span.setColors(new Color(201, 100, 77, 255), new Color(10, 11, 12, 13));
	const printed = [];
	font.print = (_region, text, _alignment, colors) => {
		if (text === "choice") printed.push(colors);
		return text.length;
	};
	ta.draw(video);
	assert.equal(printed.length, 1);
	assert.deepEqual(printed[0].fg, new Color(100, 100, 0, 128));
	assert.deepEqual(printed[0].bg, new Color(10, 11, 12, 13));
});
