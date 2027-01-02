// Wave 19 W19-S6-06 — seven oracle cites pointed one to three lines past their statement.
//
// Each pair below was read on both sides: the port line carrying the cite, and the oracle line it
// claims. The stale spans all landed on a blank line (or, for GUICommonWindows, inside the next
// function), which is what `check-bare-cites` reports as "blank":
//
//	ActionsWindow.js      :302        → ActionsWindow.py:301        (SetActionQWeaponPressed's arg)
//	DualClass.js          :461        → DualClass.py:464            (:461 is `global`)
//	GUICommonWindows.js   :266 / :268  → GUICommonWindows.py:121–124 / :248–250
//	GUIRECCommon.js       :102        → GUIRECCommon.py:101         (SetState(IE_GUI_BUTTON_ENABLED))
//	LUSpellSelection.js   :333        → LUSpellSelection.py:425     (GetMageSpells)
//	ActionLinks.js        :4524       → Actions.cpp:4553            (Distance(pointParameter, Sender))
//	ActionLinks.js        :5653       → Actions.cpp:5687–5693       (the MSO range arm)
//
// The gate is a ratchet over the whole tree, so a re-introduced stale span would also raise its
// suspect count; this pin names the seven so the next wave can see *which* ones drifted back.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const SRC = new URL("../src/", import.meta.url).pathname;
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

/** [file, the re-anchored text that must be there, the stale text that must not be]. */
const SITES = [
	[
		"GUIScripts/actions/weapons.js",
		"/** SelectWeaponSet (ActionsWindow.py:299–301). */",
		"ActionsWindow.py:300–302",
	],
	["GUIScripts/actions/weapons.js", "// :301 (reset = False)", "// :302 (reset = False)"],
	["GUIScripts/DualClass.js", "by `ClassName` (`:464`)", "by `ClassName` (`:461`)"],
	[
		"GUIScripts/DualClass.js",
		"// :464 — the class id is looked up again here",
		"// :461 — the class id",
	],
	[
		"GUIScripts/GUICommonWindows.js",
		"from SetSelectionChangeHandler's body (:121–124) and the preserved selection last (:248–250)",
		"from SetSelectionChangeHandler (:266)",
	],
	["GUIScripts/GUIRECCommon.js", "IE_GUI_BUTTON_ENABLED) (:101)", "IE_GUI_BUTTON_ENABLED) (:102)"],
	[
		"GUIScripts/LUSpellSelection.js",
		"// :425 — the page keeps the full level-1 list",
		"// :333 — the page keeps the full level-1 list",
	],
	[
		"core/GameScript/ActionLinks.js",
		"// Distance(point, Sender) (:4553)",
		"// Distance(point, Sender) (:4524)",
	],
	[
		"core/GameScript/ActionLinks.js",
		"// :5687–5693 — the MSO range arm",
		"// Distance(me, actor) (:5653)",
	],
];

test("the seven stale spans are re-anchored on the oracle statement they describe (W19-S6-06)", () => {
	for (const [file, fresh, stale] of SITES) {
		const text = read(file);
		assert.equal(
			text.includes(stale),
			false,
			`${file}: stale cite ${JSON.stringify(stale)} is back`,
		);
		assert.equal(text.includes(fresh), true, `${file}: missing ${JSON.stringify(fresh)}`);
	}
});
