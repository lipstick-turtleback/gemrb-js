// SPDX-License-Identifier: GPL-2.0-or-later
// r2107 — round 17 pins (audit: docs/engine/archive/audits/audit-round17-virts-stores-thieving-2026-12-16.md).
//
// Four defects that were invisible from inside their own function:
//   R17-TH-01  a `services.roll` die the live map path never supplied, so every trap detect and
//              disarm rolled a constant 0 (Highlightable.cpp:231,281,288; bash :143).
//   VIRTS17-F1 `Window::SizeChanged` was missing; four `setFrameSize` call sites kept the old
//              back buffer (Window.cpp:121–124).
//   R17-TH-03  `GemRB.Roll` re-implemented only the looping arm of `Interface::Roll`
//              (Interface.cpp:2250–2265).
//   STORE17-F1 `GameSetPartyGold` was reached as `Game::AddGold` (GUISTORE.py:1084/1131/1822).
//   STORE17-F9 `GemRB.GetStore` omitted the four service rates (GUIScript.cpp:7170–7173).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { roll } from "@gemrb-js/formats/core/RNG.js";
import { buildTlk } from "@gemrb-js/formats/testing/fixtures";
import { bootEngine } from "../src/boot.js";
import { setCurrentStore } from "../src/core/Interface.js";
import { Highlightable } from "../src/core/Scriptable/Highlightable.js";
import { Store } from "../src/core/Store.js";
import { Video } from "../src/core/Video/Video.js";
import { WindowFlags, WindowManager } from "../src/index.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

async function bootTiny() {
	const filesystem = new MemoryFilesystem()
		.addFile(
			"dialog.tlk",
			buildTlk({ strings: [{ text: "" }, { text: "" }], encode: () => Uint8Array.of(0x41) }),
		)
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n");
	return bootEngine({ filesystem, config: { gameType: "bg2" }, logger: quiet });
}

/** A map-shaped Highlightable: a trapped container with scripts, and a detective who exists. */
function trapped(feedback, extra = {}) {
	const actor = { getAbilityBonus: () => 0 };
	const h = new Highlightable(1, {
		hasFeature: () => false,
		game: { getActorByGlobalID: () => actor },
		displaymsg: {
			displayRollStringName: (...args) => feedback.push(args),
			displayMsgAtLocation: (...args) => feedback.push(args),
		},
		...extra,
	});
	h.TrapDetectionDiff = 30;
	h.Trapped = 1;
	h.Scripts = [{}, null];
	return h;
}

test("R17-TH-01: the trap/lock die is the difference between detection and a constant zero", () => {
	// Highlightable.cpp:231 — `check = skill/2 + core->Roll(1, skill/2, 0)`. Skill 60 gives
	// 30 + a die against difficulty 30: without the seam the check is exactly 30 and the trap
	// is never found; with the live seam (the boot supplies `core->Roll`) it is 60 and it is.
	const silent = trapped([]);
	silent.detectTrap(60, 7);
	assert.equal(silent.TrapDetected, 0, "no die ⇒ 30 + 0 is not > 30");
	const loud = trapped([], { roll: (dice, size, add) => roll(dice, size, add) });
	loud.services.roll = () => 30; // a maximal die; the seam itself is what is on trial
	loud.detectTrap(60, 7);
	assert.equal(loud.TrapDetected, 1, "the supplied die makes the same check succeed");
});

test("R17-TH-01 wiring: the live map-services literal supplies roll (boot.js)", () => {
	// The defect was absence in the one production bag, not in the call sites — a boot with no
	// area cannot reach it, so the pin is on the literal that builds it. Removing the key must
	// fail here rather than silently returning every trap check to 0.
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const literal = boot.match(
		/mapServices: \{[\s\S]{0,4000}?roll: \(dice, size, add\) => interfaceRoll/,
	);
	assert.ok(
		literal,
		"mapServices must supply core->Roll: Highlightable.cpp:231 (,281 ,288) reads it",
	);
});

test("VIRTS17-F1: Window#setFrameSize recreates the back buffer, not only setFrame", () => {
	const destroyed = [];
	const video = new Video({
		newVideoBuffer: (r) => ({ r, setOrigin() {} }),
		destroyVideoBuffer: (b) => destroyed.push(b),
	});
	const manager = new WindowManager({});
	const win = manager.createWindow(0, new Region(0, 0, 200, 90));
	win.video = video;
	win.recreateBuffer();
	const first = win.backBuffer;
	assert.equal(first.r.h, 90);
	// View.cpp:631 fires SizeChanged from SetFrameSize itself (Window.cpp:121–124).
	win.setFrameSize({ w: 200, h: 40, equals: (s) => s.w === 200 && s.h === 40 });
	assert.equal(win.frame.h, 40);
	assert.deepEqual(destroyed, [first], "the old 200×90 buffer is released");
	assert.equal(win.backBuffer.r.h, 40, "frame 200×40 over a 200×40 buffer");
	manager.dispose();
	video.dispose();
});

test("R17-TH-03: core->Roll's four arms (Interface.cpp:2250–2265)", () => {
	// dice < 1 and size < 1 answer Add untouched (no RNG consumed)
	assert.equal(roll(0, 6, 3), 3);
	assert.equal(roll(1, 0, 7), 7);
	// dice > 100 answers Add + dice*size/2, not 100+ samples
	assert.equal(roll(200, 6, 1), 601);
	assert.equal(roll(101, 11, 0), Math.trunc((101 * 11) / 2));
	// the ordinary arm stays in [dice + add, dice*size + add]
	for (let i = 0; i < 50; i++) {
		const v = roll(3, 6, 2);
		assert.ok(v >= 5 && v <= 20, `roll(3,6,2) out of range: ${v}`);
	}
	// The binding must BE this function, not a second implementation of one arm
	// (GUIScript.cpp:4572–4577 calls core->Roll; the port had its own loop).
	const bindings = readFileSync(
		new URL("../src/plugins/GUIScript/GUIScript.js", import.meta.url),
		"utf8",
	);
	assert.match(bindings, /Roll: \(_gs, dice, size, add\) => roll\(dice, size, add\)/);
});

test("STORE17-F1: party gold is assigned through the session, never AddGold", async () => {
	const { StoreSession } = await import("../src/core/StoreSession.js");
	const game = { partyGold: 1000, addGold() {} };
	const session = Object.create(StoreSession.prototype);
	session.game = game;
	// GUISCRIPT.py reaches `GameSetPartyGold(GetPartyGold()+X)` — an assignment with no
	// GotGold/LostGold float and no clamp (Game::AddGold does all three).
	// ieDword storage (rule 26): the negative sum is the bit pattern, never a JS negative
	session.setPartyGold(1000 - 2500);
	assert.equal(game.partyGold, -1500 >>> 0, "assigned, not clamped at 0");
	assert.equal(game.partyGold | 0, -1500, "and it reads back as the signed total");
	// and the GUI script's three money sites use it
	const src = readFileSync(new URL("../src/GUIScripts/GUISTORE.js", import.meta.url), "utf8");
	assert.equal(/\.game\??\.addGold|Inner\.game\?\.addGold/.test(src), false, "no AddGold site");
	assert.ok(
		(src.match(/setPartyGold\(/g) ?? []).length >= 3,
		"the three money sites go through it",
	);
});

test("STORE17-F9: GemRB.GetStore publishes the four service rates", async () => {
	const eng = await bootTiny();
	const store = new Store();
	store.StoreName = "TESTSTORE";
	store.Type = 0;
	store.DepreciationRate = 20;
	store.SellMarkup = 50;
	store.BuyMarkup = 100;
	store.StealFailureChance = 15;
	setCurrentStore("TESTSTO", 0, { gamedata: { getStore: () => store } });
	const svc = eng.guiScriptSvc();
	const dict = svc.GetStore(null, 0);
	assert.equal(dict.Depreciation, 20);
	assert.equal(dict.SellMarkup, 50);
	assert.equal(dict.BuyMarkup, 100);
	assert.equal(dict.StealFailure, 15);
});

// Keep the import used even if the store test is skipped by an earlier throw.
void WindowFlags;
