// SPDX-License-Identifier: GPL-2.0-or-later
// r1891 — TryAutoIdentification's IWD2 roll-feedback branch (INV-15): knowledge arcana,
// then alchemy for potions (item type 9), then bardic lore, each printing its
// 39259–39264 message when EnableRollFeedback is on.
// Oracle: InventoryCommon.py:594–651; GetAbilityBonus GUICommon.py:95–97.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "../src/core/globals.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { formatRollFeedback, tryAutoIdentification } from "../src/GUIScripts/InventoryCommon.js";
import { IE } from "../src/includes/ie_stats.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

/**
 * `svc`/`pc` for the identify law. The stats the branch reads are the only ones the
 * fixture answers: LORE, INT (for the bonus), ALCHEMY, LEVELBARD.
 */
function harness({
	gameType = "iwd2",
	lore = 10,
	int = 18,
	alchemy = 10,
	bardLevel = 0,
	rolls = 0,
	enhancements = 0,
	persistent = new Set(),
} = {}) {
	const appended = [];
	const flags = [];
	const svc = {
		gameType,
		// the message TextArea as the real class names it (`appendText`), reached through the real
		// TextArea_Append binding (CHU-34: a fake `append` hid that the real area has none)
		getView: () => ({ appendText: (text) => appended.push(text) }),
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		getString: (ref) => `s${ref} %d/%d/%d`,
		gs: {
			getVar: (name) =>
				name === "GUIEnhancements" ? enhancements : name === "EnableRollFeedback" ? rolls : 0,
		},
	};
	const identified = new Set(persistent);
	const pc = {
		getStat: (stat) => {
			if (stat === IE.IE_LORE) return lore;
			if (stat === IE.IE_INT) return int;
			if (stat === IE.IE_ALCHEMY) return alchemy;
			if (stat === IE.IE_LEVELBARD) return bardLevel;
			return 0;
		},
		inventory: {
			changeItemFlag: (slot, flag, op) => flags.push([slot, flag, op]),
		},
	};
	return { svc, pc, appended, flags, identified };
}

function slotItem(overrides = {}) {
	return { ItemResRef: "POTN01", Flags: 0, Usages: [1, 0, 0], ...overrides };
}

test("INV-15: a successful arcana roll reports 39264 with lore, INT bonus and the DC", () => {
	const h = harness({ lore: 20, int: 18, rolls: 1 }); // bonus 18//2-5 = 4
	const item = { LoreToID: 15, ItemType: 0 };
	assert.equal(tryAutoIdentification(h.svc, h.pc, item, 4, slotItem(), true, true), true);
	assert.equal(h.appended[0], "s39264 20/4/15\n");
	assert.deepEqual(h.flags[0], [4, IE_INV_ITEM.IDENTIFIED, BitOp.OR]);
});

test("INV-15: a failed arcana roll reports 39263, and with no other roll answers false", () => {
	const h = harness({ lore: 5, int: 10, bardLevel: 0, rolls: 1 });
	const item = { LoreToID: 30, ItemType: 0 };
	assert.equal(tryAutoIdentification(h.svc, h.pc, item, 4, slotItem(), true, true), false);
	assert.equal(h.appended.length, 1, "only the arcana line");
	assert.equal(h.appended[0], "s39263 5/0/30\n"); // INT 10 → bonus 0
	assert.deepEqual(h.flags, [], "nothing was identified");
});

test("INV-15: a potion falls through to alchemy and reports 39261/39262", () => {
	const ok = harness({ lore: 5, int: 10, alchemy: 40, rolls: 1 });
	const potion = { LoreToID: 30, ItemType: 9 };
	assert.equal(tryAutoIdentification(ok.svc, ok.pc, potion, 4, slotItem(), true, true), true);
	assert.deepEqual(ok.appended, ["s39263 5/0/30\n", "s39261 40/0/30\n"]);

	const bad = harness({ lore: 5, int: 10, alchemy: 1, rolls: 1 });
	assert.equal(tryAutoIdentification(bad.svc, bad.pc, potion, 4, slotItem(), true, true), false);
	assert.deepEqual(bad.appended, ["s39263 5/0/30\n", "s39262 1/0/30\n"]);
});

test("INV-15: bardic lore is the third roll and answers the result", () => {
	const h = harness({ lore: 5, int: 18, bardLevel: 20, rolls: 1 }); // bonus 4
	const item = { LoreToID: 20, ItemType: 0 };
	assert.equal(tryAutoIdentification(h.svc, h.pc, item, 4, slotItem(), true, true), true);
	// 39259 + success: bardLevel, itemIdDC, intBon — note the different argument order.
	assert.deepEqual(h.appended, ["s39263 5/4/20\n", "s39260 20/20/4\n"]);

	// A non-bard never reaches the third role; the answer is the failed rolls' false.
	const noBard = harness({ lore: 5, int: 18, bardLevel: 0, rolls: 1 });
	assert.equal(
		tryAutoIdentification(noBard.svc, noBard.pc, item, 4, slotItem(), true, true),
		false,
	);
	assert.deepEqual(noBard.appended, ["s39263 5/4/20\n"]);
});

test("INV-15: no feedback without the EnableRollFeedback variable (or the flag)", () => {
	const off = harness({ lore: 5, int: 10, rolls: 0 });
	const item = { LoreToID: 30, ItemType: 0 };
	tryAutoIdentification(off.svc, off.pc, item, 4, slotItem(), true, true);
	assert.deepEqual(off.appended, [], "the variable is off");

	const noFlag = harness({ lore: 5, int: 10, rolls: 1 });
	tryAutoIdentification(noFlag.svc, noFlag.pc, item, 4, slotItem(), true, false);
	assert.deepEqual(noFlag.appended, [], "the caller passed feedback = false");
});

test("A non-IWD2 family keeps the plain lore check and never reaches the rolls", () => {
	const h = harness({ gameType: "bg2ee", lore: 20, rolls: 1 });
	const item = { LoreToID: 15, ItemType: 9 };
	assert.equal(tryAutoIdentification(h.svc, h.pc, item, 4, slotItem(), true, true), true);
	assert.deepEqual(h.appended, [], "no roll feedback outside IWD2");
});

test("An already identified item (or enabled=false) is a no-op", () => {
	const h = harness({ lore: 99, rolls: 1 });
	const identified = slotItem({ Flags: IE_INV_ITEM.IDENTIFIED });
	assert.equal(
		tryAutoIdentification(h.svc, h.pc, { LoreToID: 1 }, 4, identified, true, true),
		false,
	);
	assert.equal(
		tryAutoIdentification(h.svc, h.pc, { LoreToID: 1 }, 4, slotItem(), false, true),
		false,
	);
	assert.deepEqual(h.flags, []);
});

test("PERSISTENT_IDENTIFICATION short-circuits before the rolls", () => {
	const h = harness({ lore: 1, rolls: 1, enhancements: 32, persistent: new Set(["POTN01"]) });
	assert.equal(
		tryAutoIdentification(h.svc, h.pc, { LoreToID: 99 }, 4, slotItem(), true, true),
		true,
	);
	assert.deepEqual(h.flags, [[4, IE_INV_ITEM.IDENTIFIED, BitOp.OR]]);
	assert.deepEqual(h.appended, [], "no rolls were made");
});

test("formatRollFeedback substitutes %d and {} forms in argument order", () => {
	assert.equal(formatRollFeedback("a %d b %d", 1, 2), "a 1 b 2");
	assert.equal(formatRollFeedback("a {} b {}", 1, 2), "a 1 b 2");
	// Fewer arguments than placeholders leaves the rest empty rather than "undefined".
	assert.equal(formatRollFeedback("%d-%d-%d", 7), "7--");
});
