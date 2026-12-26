// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISC3-5 — the shared window scripts' selection/portrait seams and their
// boolean game flags lived only in the host table (`packages/host/src/windows.js:464–492`),
// so a headless boot ran GUICommonWindows/Clock/MenuWindow with every `svc.x?.()` a
// silent no-op and every `svc.isIWD2`/`isPST`/`isBG2OrEE`/`isAnyEE` undefined.
// The engine's own facade now supplies them, derived from the same GemRB laws:
//   GameSelectPC            GUIScript.cpp:5833–5849
//   GameSelectPCSingle      GUIScript.cpp:5897–5904 → Game.cpp:535–545
//   GameIsPCSelected        GUIScript.cpp:5867–5878
//   ActOnPC                 GUIScript.cpp:6013–6027 → GameControl.cpp:2552–2648
//   GameControlSetScreenFlags GUIScript.cpp:3164–3171 → GameControl.cpp:315–320
//   UpdatePortraitWindow / Container.CloseContainerWindow
//                           GUICommonWindows.py:350–359
//   InventoryCommon.OnDropItemToPC  InventoryCommon.py:161–171
//   GameCheck.py:13–78 flags as plain fields (Clock.py:21–26, MessageWindow.py:88–90).

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

const boot = () =>
	bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		logger: quiet,
	});

/** A party member with just the surface `Game::SelectActor` touches
 * (Game.cpp:1570–1640 / Actor::Select). */
function fakePC(slot) {
	return {
		InParty: slot,
		selected: false,
		isSelected() {
			return this.selected;
		},
		select(value) {
			this.selected = Boolean(value);
		},
		validTarget: () => true,
		setOver() {},
		playSelectionSound() {},
		getStat: () => 0,
	};
}

test("W10-GUISC3-5: the facade itself now carries the shared scripts' seams", async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	for (const name of [
		"gameSelectPC",
		"gameSelectPCSingle",
		"gameIsPCSelected",
		"actOnPC",
		"gameControlSetScreenFlags",
		"updatePortraitWindow",
		"closeContainerWindow",
		"onDropItemToPC",
		"getPartySize",
		"getWindowPack",
	]) {
		assert.equal(typeof svc[name], "function", `${name} must be on the engine facade`);
	}
});

test("W10-GUISC3-5: the game-family flags are the GameCheck law, not undefined", async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const t = eng.gameType;
	const bg2OrEE = t === "bg2" || t === "bg2ee";
	// The four flags the finding named, read as plain fields by the ported scripts.
	for (const name of ["isIWD2", "isPST", "isBG2OrEE", "isAnyEE"]) {
		assert.equal(typeof svc[name], "boolean", `${name} must be a boolean, not undefined`);
	}
	assert.equal(svc.isBG2OrEE, bg2OrEE, "IsBG2OrEE (GameCheck.py:39–40)");
	assert.equal(svc.isIWD2, t === "iwd2", "IsIWD2 (GameCheck.py:27–28)");
	assert.equal(svc.isPST, t === "pst", "IsPST (GameCheck.py:15–16)");
	assert.equal(svc.isAnyEE, t === "bg2ee" || t === "bgee" || t === "pstee");
	// IsTOB (GameCheck.py:65–66) needs worldm25 AND GetVar("oldgame") == 0; an unset
	// variable is None upstream, so a bare boot must report false (not "0 == 0").
	assert.equal(svc.isTOB, false, "IsTOB must not read an unset oldgame as 0");
	assert.equal(svc.hasTOB, false, "no worldm25 in the headless fixture");
	assert.equal(svc.hasHOW, false, "no expmap in the headless fixture");
});

test("W10-GUISC3-5: the portrait seams select, report and act on party members", async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc1 = fakePC(1);
	const pc2 = fakePC(2);
	eng.game.pcs.push(pc1, pc2);
	assert.equal(svc.getPartySize(), 2, "GetPartySize (GUIScript.cpp:4754)");

	// PortraitButtonOnPress (GUICommonWindows.py:315–330): SELECT_REPLACE selects.
	svc.gameSelectPC(1, true, 0x40 /* SELECT_REPLACE */);
	assert.equal(pc1.isSelected(), true);
	assert.equal(svc.gameIsPCSelected(1), true, "GameIsPCSelected reflects the actor");
	assert.equal(svc.gameIsPCSelected(9), false, "no PC in that slot is false, not undefined");

	// PortraitButtonOnShiftPress (:331–348 shift arm): a plain toggle.
	svc.gameSelectPC(1, !svc.gameIsPCSelected(1));
	assert.equal(pc1.isSelected(), false);
	svc.gameSelectPC(1, true);
	assert.equal(pc1.isSelected(), true);

	// GameSelectPC(0, …) is the Select-All form (:112–128) and must not throw.
	svc.gameSelectPC(0, false);
	assert.equal(pc1.isSelected(), false);

	// GameSelectPCSingle (:5897–5904) — the in-window single selection.
	assert.equal(svc.gameSelectPCSingle(2), true);
	assert.equal(eng.game.selectedSingle, 2, "Game::SelectPCSingle stores the slot");

	// ActOnPC (GUIScript.cpp:6013–6027) hands the actor to GameControl.
	let actedOn = null;
	const origPerform = eng.control.performActionOn;
	eng.control.performActionOn = (actor) => {
		actedOn = actor;
	};
	svc.actOnPC(2);
	assert.equal(actedOn, pc2, "ActOnPC performs the action on that PC");
	svc.actOnPC(9); // missing slot: no action, no throw
	assert.equal(actedOn, pc2);
	eng.control.performActionOn = origPerform;
});

test("W10-GUISC3-5: GameControlSetScreenFlags drives the real screen flags", async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	eng.control.screenFlags = 0;
	const SF_CENTERONACTOR = 0; // GUIDefines.py ScreenFlags
	svc.gameControlSetScreenFlags(SF_CENTERONACTOR, BitOp.OR);
	assert.equal(eng.control.getScreenFlags() & 1, 1, "the CenterOnActor bit is set");
	svc.gameControlSetScreenFlags(SF_CENTERONACTOR, BitOp.XOR);
	assert.equal(eng.control.getScreenFlags() & 1, 0, "XOR clears it again");
});

test("W10-GUISC3-5: the module-level refresh seams are safe before any window binds", async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	// SelectionChanged (GUICommonWindows.py:350–359) runs on every selection change,
	// including before PORTWIN/Container exist: both must be callable no-ops.
	assert.equal(svc.updatePortraitWindow(), undefined);
	assert.equal(svc.closeContainerWindow(), null);

	// OnDropItemToPC (InventoryCommon.py:161–171): past the party is ignored, and a
	// valid slot with nothing on the cursor changes nothing.
	const pc = fakePC(1);
	eng.game.pcs.push(pc);
	assert.equal(svc.onDropItemToPC(5), undefined, "id past the party size returns early");
	assert.equal(svc.onDropItemToPC(1), undefined, "nothing dragged → nothing dropped");
});
