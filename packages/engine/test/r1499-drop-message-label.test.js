// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB.DropDraggedItem's opening law (GUIScript.cpp:9454–9458): with an item on
// the cursor, clear the *temporary* message-label text (not the MSGWIN history)
// before the drop runs. The port called an unsupplied `gs.clearMessageLabel`
// seam, so the label kept its content.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { dragItem, getMessageLabel, releaseDraggedItem } from "../src/core/Interface.js";
import { ASI } from "../src/core/Inventory.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { dropDraggedItem } from "../src/plugins/GUIScript/GUIScript.js";

/** A minimal game-data stub that can both drag and resolve the dropped item. */
function gameData() {
	return {
		getItem: () => ({ ItemIcon: "" }),
		getAnySprite: () => null,
		getBAMSprite: () => null,
		hasItem: () => true,
		freeItem() {},
	};
}

function gsFor(gd) {
	return {
		gameData: gd,
		getGame: () => ({ getActorByGlobalID: () => null }),
	};
}

/** Drop the MsgSys aliases this test registers so later tests see a fresh engine. */
function clearMsgSys() {
	for (const ref of [...ScriptEngine.getScriptingGroup("MsgSys").values()]) {
		ref.getObject().removeScriptingRef(ref);
	}
}

test("DropDraggedItem clears the message label (GUIScript.cpp:9454–9458)", () => {
	// Register the `MsgSys` 1 alias the engine reads (Interface::GetMessageLabel).
	const label = new Label(new Region(0, 0, 100, 10));
	viewAddAlias(label, "MsgSys", 1, true);
	const gd = gameData();
	const gs = { ...gsFor(gd), releaseDraggedItem: () => releaseDraggedItem(gd) };
	dragItem({ ItemResRef: "SW1H01" }, gd);
	try {
		assert.equal(getMessageLabel(), label, "the alias resolves to the label");
		label.setText("You cannot carry any more");
		// The dropped path then fails on the missing actor (GUIScript.cpp:9462), so the
		// label clear at :9456 is the law under test.
		assert.equal(dropDraggedItem(gs, null, -3), ASI.FAILED);
		assert.equal(label.text, "", "the temporary message-label text was cleared");
	} finally {
		releaseDraggedItem(gd);
		clearMsgSys();
	}
});

test("a missing message label is not an error (no MsgSys alias yet — `if (l)`)", () => {
	clearMsgSys();
	const gd = gameData();
	dragItem({ ItemResRef: "SW1H01" }, gd);
	try {
		assert.equal(getMessageLabel(), null);
		assert.doesNotThrow(() => dropDraggedItem(gsFor(gd), null, -3));
	} finally {
		releaseDraggedItem(gd);
	}
});
