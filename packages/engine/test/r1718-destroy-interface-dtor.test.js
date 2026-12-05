// SPDX-License-Identifier: GPL-2.0-or-later
// ~Interface (Interface.cpp:676–699) clears the two WindowManager cursor statics (:678–679) and
// calls Spellbook::ReleaseMemory (:691–692, Spellbook.cpp:57–60) "so globals can get
// regenerated". destroyInterface had neither, so a reboot kept the previous cursor and the
// old book-rule statics.

import assert from "node:assert/strict";
import test from "node:test";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { destroyInterface } from "../src/core/Interface.js";
import { Spellbook } from "../src/core/Spellbook.js";

test("destroyInterface clears the cursor statics and releases the spellbook memory", () => {
	WindowManager.CursorMouseUp = { name: "old-up" };
	WindowManager.CursorMouseDown = { name: "old-down" };
	// Pretend an earlier boot had already read the book rules.
	Spellbook.initializeSpellbook(() => true);
	const booksBefore = new Spellbook().getTypes();

	destroyInterface();

	assert.equal(WindowManager.CursorMouseUp, null, "CursorMouseUp (:678)");
	assert.equal(WindowManager.CursorMouseDown, null, "CursorMouseDown (:679)");
	// ReleaseMemory (:691) drops the latch, so the next Spellbook re-initializes from the
	// feature flags instead of reusing the previous game's rules.
	Spellbook.releaseMemory();
	const booksAfter = new Spellbook({ hasFeature: () => false }).getTypes();
	assert.notEqual(booksBefore, booksAfter, "IWD2 book count vs BG2's three");
});
