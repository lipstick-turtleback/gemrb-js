// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB.GameSwapPCs (GUIScript.cpp:5988–5998) and GemRB.GameControlToggleAlwaysRun
// (:3278–3285) — the two bindings GUICommonWindows calls when a portrait is
// dragged onto another (:306) and when the Always Run key fires (:389). Neither
// was supplied before r1496, so both were silent no-ops.
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import {
	buttonDragDestHandler,
	buttonDragSourceHandler,
	toggleAlwaysRun,
} from "../src/GUIScripts/GUICommonWindows.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

async function booted() {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	return bootEngine({ filesystem, logger: quiet });
}

test("GameSwapPCs swaps two party slots through Game::SwapPCs", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.gameSwapPCs, "function");
	const a = new Actor();
	a.InParty = 1;
	a.LongName = "Ann";
	const b = new Actor();
	b.InParty = 2;
	b.LongName = "Bob";
	eng.game.pcs.push(a, b);
	svc.gameSwapPCs(1, 2);
	assert.deepEqual(
		eng.game.pcs.map((pc) => [pc.LongName, pc.InParty]),
		[
			["Ann", 2],
			["Bob", 1],
		],
		"Game.cpp:1634–1652 swaps the InParty ids",
	);
	// An unknown party id is a no-op, not a throw (findPlayer returns -1).
	svc.gameSwapPCs(1, 9);
	assert.equal(eng.game.pcs[0].InParty, 2);
	// And back again.
	svc.gameSwapPCs(2, 1);
	assert.equal(a.InParty, 1);
});

test("a portrait dragged onto another swaps party order (GUICommonWindows.py:306)", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	const a = new Actor();
	a.InParty = 1;
	const b = new Actor();
	b.InParty = 2;
	eng.game.pcs.push(a, b);
	// View::controlValue reads the control's bound Value (`portrait` association).
	const portrait = (value) => ({ varName: "portrait", getValue: () => value });
	// ButtonDragSourceHandler (:312–314) records the dragged portrait;
	// ButtonDragDestHandler (:315–329) swaps when both ends are portraits.
	buttonDragSourceHandler(portrait(1));
	buttonDragDestHandler(portrait(2), svc);
	assert.equal(a.InParty, 2, "the drop ran GemRB.GameSwapPCs(1, 2)");
	assert.equal(b.InParty, 1);
	// The module clears DragButton, so a second drop with no source changes nothing.
	buttonDragDestHandler(portrait(2), svc);
	assert.equal(a.InParty, 2);
});

test("GameControlToggleAlwaysRun flips the live GameControl's AlwaysRun flag", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.gameControlToggleAlwaysRun, "function");
	const gc = eng.control ?? eng.guiScriptSvc().gameControl;
	assert.ok(gc, "boot created a GameControl");
	const before = gc.AlwaysRun;
	svc.gameControlToggleAlwaysRun();
	assert.equal(gc.AlwaysRun, !before, "GameControl.cpp:2887–2891");
	svc.gameControlToggleAlwaysRun();
	assert.equal(gc.AlwaysRun, before);
	// GUICommonWindows.ToggleAlwaysRun is the authored caller (:404–405).
	toggleAlwaysRun(svc);
	assert.equal(gc.AlwaysRun, !before);
});
