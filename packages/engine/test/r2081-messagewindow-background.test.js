// r2081 pins: FA-37/FA-38/FA-39 — MWinBG's background law, GetSprite's missing half, and
// the `GetSprite` binding that resolved to nothing.
//
// MWinBG (MessageWindow.py:85–122) asks the engine two things with the *binding* names:
// `GemRB.HasResource(bg, RES_MOS)` (:108) and `GemRB.GetSprite(bg, -1, 0, 0, 1)["h"]`
// (:118) — the fifth argument makes GetSprite answer the image's dimensions rather than a
// picture (GUIScript.cpp:3533–3541). The port's scripts read an invented
// `svc.getBackgroundSprite` instead, and the ported `getSprite` helper only knew BAMs, so a
// MOS background had neither a height nor a picture; on top of that the façade never
// defined the camel seam `PY_BINDINGS.GetSprite` aliases, so `installPythonBindings`'
// `callAlias` logged "the facade has no 'getSprite' seam" and every `GemRB.GetSprite` call
// did nothing (GUIScript.js:4619–4631).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { bindMessageWindow, createWindowFromChu, extToType, parseChu } from "@gemrb-js/engine";
import { RES } from "../src/GUIScripts/ieRestype.js";
import { viewSetBackground } from "../src/plugins/GUIScript/GUIScript.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

/** MessageWindow.py:90–106 with pack "GUIW13" under IsAnyEE: the 1160-px mosaic names. */
const BG = { small: "guwbtp29", medium: "guiwdmb9", large: "guwbtp39" };

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
}

/** The GUIW13 message pane (window 12), as the CHU pack authors it. */
function loadMessageWindow(eng) {
	const chu = parseChu(eng.scheduler.getBytesSync("GUIW13", extToType("chu")), "GUIW13");
	const index = chu.windows.findIndex((w) => w.windowId === 12);
	assert.ok(index >= 0, "GUIW13 authors the message window");
	return createWindowFromChu(chu, index, {
		getString: eng.getString,
		getFont: eng.cache.peekBamFont,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
	});
}

test("MWBG-1: GetSprite answers a MOS as a picture and, with the size flag, its height", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	// FA-38: the helper used to stop after the BAM factory, so a MOS name answered null.
	const sprite = svc.getSprite(BG.medium);
	assert.ok(sprite, "the ImageMgr fallback resolves a MOS background");
	const mos = eng.cache.peekMosSprite(BG.medium);
	assert.equal(sprite.Frame.w, mos.Frame.w);
	assert.equal(sprite.Frame.h, mos.Frame.h);

	// :3533–3541 — the size dictionary. MessageWindow.py:118 reads its "h".
	const dims = svc.getSprite(BG.medium, -1, 0, 0, 1);
	assert.deepEqual(dims, { w: mos.Frame.w, h: mos.Frame.h });
	assert.ok(dims.h > 5, "a real message-window mosaic is taller than its minimized strip");

	// :3547–3549 — a resource that is not there is None (and a zero size with the flag).
	assert.equal(svc.getSprite("NOSUCHMOS"), null);
	assert.deepEqual(svc.getSprite("NOSUCHMOS", -1, 0, 0, 1), { w: 0, h: 0 });
});

test("MWBG-2: HasResource sees the MOS type the message window asks for", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	// MessageWindow.py:108 — HasResource(bg, RES_MOS).
	assert.equal(svc.hasResource(BG.medium, RES.RES_MOS), true);
	assert.equal(svc.hasResource(BG.medium, RES.RES_BAM), false, "the mosaic is not a BAM");
	assert.equal(svc.hasResource("NOSUCHMOS", RES.RES_MOS), false);
});

test("MWBG-3: the GetSprite binding resolves to the camel seam", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	// FA-39: PY_BINDINGS.GetSprite → callAlias("getSprite") → fn.apply(svc, args). Without a
	// camel seam the alias logged and returned undefined, so no script could call it at all.
	assert.equal(typeof svc.getSprite, "function", "the camel seam exists");
	assert.equal(typeof svc.GetSprite, "function", "installPythonBindings installs the name");
	assert.deepEqual(svc.GetSprite(BG.medium, -1, 0, 0, 1), svc.getSprite(BG.medium, -1, 0, 0, 1));
});

test("MWBG-4: SetMWSize takes the pane's height from GetSprite's size dictionary", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const msg = loadMessageWindow(eng);
	const binding = bindMessageWindow(msg, {
		game: eng.game,
		getWindowPack: () => "GUIW13",
		hasResource: svc.hasResource,
		getImage: svc.getImage,
		getSprite: (...args) => svc.getSprite(...args),
		isAnyEE: true,
	});
	assert.ok(binding);
	// MessageWindow.py:158–172 — expand once: compact → medium, and the height is WinSizes.
	msg.getControl(0).performAction(0); // ControlAction.Click
	assert.equal(msg.frame.h, svc.getSprite(BG.medium, -1, 0, 0, 1).h);
	// …and again: medium → large.
	msg.getControl(0).performAction(0);
	assert.equal(msg.frame.h, svc.getSprite(BG.large, -1, 0, 0, 1).h);
});

test("MWBG-5: a gradient index recolours palette entries 4..15 of a copy", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	// NORMAL is a paletted BAM font on both real data sets (the palette is what the
	// gradient rewrites; an RGBA frame has none, and upstream aborts on that too).
	const plain = svc.getSprite("NORMAL", -1, 0, 0);
	assert.ok(plain?.getPalette(), "NORMAL is a paletted BAM font");
	const before = [];
	for (let i = 0; i < 12; i++) before.push({ ...plain.getPalette().getColorAt(4 + i) });
	const tinted = svc.getSprite("NORMAL", 0, 0, 0);
	assert.ok(tinted, "the gradient answers a picture");
	const palette16 = svc.getPalette16(0);
	assert.ok(palette16?.length >= 12, "core->GetPalette16(0) yields the 16-colour palette");
	// GUIScript.cpp:3558–3561 — CopyColors(4, &pal16[0], &pal16[12]).
	for (let i = 0; i < 12; i++) {
		assert.deepEqual(
			{ ...tinted.getPalette().getColorAt(4 + i) },
			{ ...palette16[i] },
			`palette entry ${4 + i} takes the gradient colour`,
		);
	}
	// Sprite2D.cpp:45–49,100–112 — the copy owns its PixelFormat, so the cached frame the
	// caller was handed keeps its palette. Sharing the format object instead recoloured the
	// source in place (the bug this round found in `Sprite2D.copy`).
	assert.notEqual(plain.getPalette(), tinted.getPalette(), "the gradient answers a copy");
	for (let i = 0; i < 12; i++) {
		assert.deepEqual(
			{ ...plain.getPalette().getColorAt(4 + i) },
			before[i],
			`the source keeps palette entry ${4 + i}`,
		);
	}
});

test("MWBG-6: SetBackground(resref) resolves through SpriteFromPy, and None clears", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const win = loadMessageWindow(eng);
	// TextScreen.py:119 / MessageWindow.py:174 — both hand a resref to SetBackground, whose
	// binding runs it through SpriteFromPy (GUIScript.cpp:2257–2263).
	viewSetBackground(win, BG.large, svc);
	assert.ok(win.background, "the mosaic becomes the window background");
	assert.equal(win.background.Frame.h, eng.cache.peekMosSprite(BG.large).Frame.h);
	// :2252–2253 — Py_None clears it.
	viewSetBackground(win, null, svc);
	assert.equal(win.background, null);
});
