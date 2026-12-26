// r2054 — LoadGemRBINI reads the running game's own `gemrb.ini`.
//
// Upstream never picks a table by name: `LoadGemRBINI` asks the resource manager for the
// `gemrb` resref (Interface.cpp:1499) and the mounted `unhardcoded/<GameType>` set answers
// (:388–402). The port mounted the same sets as data (r1961 for iwd2, r2032-era for pst) but
// boot's `loadGemRBINI` still chose between bg2ee and bg2 only, so an IWD2 or PST boot read
// BG2's engine setup — the wrong feature flags for the game it was booting (rule 15).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { hasFeature } from "../src/core/Interface.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

function bootFs() {
	return new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
}

/** Boot one game type with a video proxy that records its CreateDisplay call. */
async function boot(gameType, logger = quiet) {
	const calls = [];
	const video = {
		init: () => 0,
		screenSize: { w: 800, h: 600 },
		createDisplay(size, bpp, fullscreen, title, vsync) {
			calls.push({ size, bpp, fullscreen, title, vsync });
			return 0;
		},
	};
	const eng = await bootEngine({
		filesystem: bootFs(),
		config: { gameType },
		video,
		logger,
	});
	return { eng, call: calls[0] };
}

test("an IWD2 boot reads unhardcoded/iwd2/gemrb.ini, not bg2's", async () => {
	await boot("iwd2");
	// `WindowTitle = Icewind Dale 2` and `3EdRules = 1` are IWD2's own [resources] values.
	assert.equal(hasFeature(GFFlags.RULES_3ED), true);
	assert.equal(hasFeature(GFFlags.HAS_EE_EFFECTS), false); // bg2*/iwd2 all 0 — the BG2 pin below
});

test("a PST boot reads unhardcoded/pst/gemrb.ini", async () => {
	await boot("pst");
	// `PSTStateFlags = 1` in pst.js:1502 selects the PST state table (Interface.cpp:1556–1560).
	assert.equal(hasFeature(GFFlags.PST_STATE_FLAGS), true);
	assert.equal(hasFeature(GFFlags.RULES_3ED), false);
});

test("the per-game setup is the type's own table: the title proves which ini answered", async () => {
	const iwd2 = await boot("iwd2");
	assert.equal(iwd2.call.title, "GemRB.js running Icewind Dale 2");
	const pst = await boot("pst");
	assert.equal(pst.call.title, "GemRB.js running Planescape: Torment");
	const bg2 = await boot("bg2");
	assert.equal(bg2.call.title, "GemRB.js running Baldur's Gate 2");
});

test("bg2ee keeps its EE setup (the branch every other type must not inherit)", async () => {
	const ee = await boot("bg2ee");
	assert.equal(ee.call.title, "GemRB.js running Baldur's Gate 2 EE");
	assert.equal(hasFeature(GFFlags.HAS_EE_EFFECTS), true);
	assert.equal(hasFeature(GFFlags.RULES_3ED), false);
	// The BG2 pair shares the 2ED rules table.
	const bg2 = await boot("bg2");
	assert.equal(bg2.call.title, "GemRB.js running Baldur's Gate 2");
	assert.equal(hasFeature(GFFlags.HAS_EE_EFFECTS), false);
});

test("a game type with no vendored setup falls back to bg2 and says so (rule 12)", async () => {
	const warnings = [];
	const logger = { ...quiet, warning: (...args) => warnings.push(args.join(" ")) };
	// Every upstream type is keyed since wave 22 (how was the last, UNHARDCODED-HOW-1), so the
	// probe is a game id upstream does not ship: no vendored unhardcoded/iwd3 set, and the mount
	// list leaves it without `itemtype.2da`, so the boot stops further down. The ini fallback
	// happens before that and is what this pin watches.
	await bootEngine({
		filesystem: bootFs(),
		config: { gameType: "iwd3" },
		video: { init: () => 0, screenSize: { w: 800, h: 600 }, createDisplay: () => 0 },
		logger,
	}).catch(() => {});
	assert.ok(
		warnings.some((line) => line.includes("unhardcoded/iwd3/gemrb.ini")),
		`expected a fallback warning, got: ${warnings.join(" | ")}`,
	);
});
