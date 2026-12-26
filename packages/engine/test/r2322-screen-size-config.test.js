// SPDX-License-Identifier: GPL-2.0-or-later
// r2322 — config.Width/Height must name the display. Upstream builds the display from
// them (Interface.cpp:458–466), so GemRB.GetSystemVariable(SV_WIDTH/SV_HEIGHT) is always
// the real screen. The web host built a 1024×768 display without saying so in its config,
// so SV_WIDTH/SV_HEIGHT answered 640×480. GUIOPTExtra.py:81 then shrank the full-screen
// "Hidden options" window from its authored 864×710 to 640×480, and
// ScrollView::ContentView::SizeChanged (ScrollView.cpp:15–27) scrolled the content by
// the negative delta. The title, help text and Done/Cancel ended up off screen. Boot now
// logs the mismatch (rule 12).
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";

function capturingLogger() {
	const warnings = [];
	const sink = (...args) => args.map(String).join(" ");
	return {
		warnings,
		logger: {
			warning: (...args) => warnings.push(sink(...args)),
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		},
	};
}

async function bootWith(config) {
	const { warnings, logger } = capturingLogger();
	const eng = await bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		config,
		video: { init: () => 0, screenSize: { w: 1024, h: 768 } },
		logger,
	});
	return { eng, mismatch: warnings.filter((w) => w.includes("differ from the 1024x768 display")) };
}

test("r2322 boot logs a config Width/Height that differs from the display", async () => {
	const { mismatch } = await bootWith({ Width: 640, Height: 480 });
	assert.equal(mismatch.length, 1, "the 640x480 config against a 1024x768 display is reported");
	assert.match(mismatch[0], /640x480/u);
});

test("r2322 a config naming the display (the web host's GemRB.cfg stand-in) stays quiet", async () => {
	const { mismatch } = await bootWith({ Width: 1024, Height: 768 });
	assert.deepEqual(mismatch, []);
});
