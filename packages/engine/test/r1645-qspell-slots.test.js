// r1645 pins (report: docs/engine/archive/audits/audit-wave9-report.md, w9-GUISC-9): the quick-spell slot
// law (ActionsWindow.py:1336–1380) — "is it memorized" is HasSpellinfoSpell (Spellbook.py:
// 150–152), the count is GetUsableMemorizedSpells, an active battlesong slot is SELECTED,
// and an IWD2 bookType 0 remaps to the innate book. The port used the usable count for both
// questions and had neither branch.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { quickSpellButton } from "../src/GUIScripts/ActionsWindow.js";

/** The bar's button: border 1 is authored by the CHU, so the pin creates it. */
function makeBtn() {
	const btn = new Button(new Region(0, 0, 32, 32));
	btn.setBorder(1, null, false); // EnableBorder is a no-op without an authored border
	btn.text = "";
	return btn;
}

/** The GemRB facade slice SetSpellIcon needs; the spell itself resolves to nothing here. */
function makeGs(overrides = {}) {
	return {
		gameData: { getSpell: () => null, getFactoryResource: () => null },
		log: () => {},
		...overrides,
	};
}

/** A PC whose spellbook knows `known` and has `charged` entries of `ref`. */
function makePc({
	quick = "sppr101",
	bookType = 2,
	known = [],
	charged = [],
	modal = 0,
	third = false,
} = {}) {
	const memorized = charged.map((flags) => ({ SpellResRef: quick.toUpperCase(), Flags: flags }));
	const spellinfo = known.map((name) => ({ spellName: name }));
	return {
		Modal: { State: modal },
		third,
		PCStats: { QuickSpells: [quick], QuickSpellBookType: [bookType] },
		spellbook: {
			spellinfo,
			generateSpellInfo() {},
			spells: Array.from({ length: 16 }, (_, type) =>
				type === 1 ? [{ memorizedSpells: memorized }] : [],
			),
		},
	};
}

test("r1645 w9-GUISC-9: an unset slot is LOCKED without touching the icon", () => {
	const btn = makeBtn();
	assert.equal(quickSpellButton(makeGs(), btn, makePc({ quick: "" }), 0, 0), ButtonState.LOCKED);
});

test("r1645 w9-GUISC-9: a spell the book never knew is LOCKED, bordered, count 0 (:1359–1364)", () => {
	const btn = makeBtn();
	const pc = makePc({ known: [], charged: [] });
	assert.equal(quickSpellButton(makeGs(), btn, pc, 0, 0), ButtonState.LOCKED);
	assert.equal(btn.text, "0", "count 0 is shown like the EEs");
	assert.equal(btn.borders[1].enabled, true, "border 1 marks the unmemorized slot");
});

test("r1645 w9-GUISC-9: a memorized but depleted spell keeps the border off and shows 0", () => {
	const btn = makeBtn();
	// known to the book (spellinfo) but every memorized copy is depleted (Flags 0)
	const pc = makePc({ known: ["SPPR101"], charged: [0] });
	assert.equal(quickSpellButton(makeGs(), btn, pc, 0, 0), ButtonState.LOCKED);
	assert.equal(btn.borders[1].enabled, false, "HasSpellinfoSpell says memorized → no border");
	assert.equal(btn.text, "0", "the usable count is 0");
});

test("r1645 w9-GUISC-9: charged copies are counted and the slot is UNPRESSED", () => {
	const btn = makeBtn();
	const pc = makePc({ known: ["SPPR101"], charged: [1, 1, 0] });
	assert.equal(quickSpellButton(makeGs(), btn, pc, 0, 0), ButtonState.UNPRESSED);
	assert.equal(btn.text, "2", "two non-depleted memorizations");
	assert.equal(btn.borders[1].enabled, false);
});

test("r1645 w9-GUISC-9: an active battlesong slot is SELECTED (:1353–1357)", () => {
	for (const ref of ["spin151", "spin144", "spin148"]) {
		const btn = makeBtn();
		const pc = makePc({ quick: ref, bookType: 0, known: [ref], modal: Modal.BattleSong });
		assert.equal(quickSpellButton(makeGs(), btn, pc, 0, 0), ButtonState.SELECTED, ref);
	}
	// the same slot outside the battlesong falls through to the normal law: memorized
	// (no border) but no usable copy in the book the stat names, so the count is 0
	const btn = makeBtn();
	const pc = makePc({ quick: "spin151", bookType: 0, known: ["spin151"], modal: 0 });
	assert.equal(quickSpellButton(makeGs(), btn, pc, 0, 0), ButtonState.LOCKED);
	assert.equal(btn.borders[1].enabled, false, "memorized → the border stays off");
	// and a battlesong modal on a non-song spell is not SELECTED either
	const other = makePc({
		quick: "sppr101",
		bookType: 0,
		known: ["sppr101"],
		modal: Modal.BattleSong,
	});
	// the modal alone does not select: the count in book 0 is still 0
	assert.equal(quickSpellButton(makeGs(), makeBtn(), other, 0, 0), ButtonState.LOCKED);
});

test("r1645 w9-GUISC-9: IWD2 remaps bookType 0 to the innate book (:1366–1368)", () => {
	// the innate book (8) holds the charged copy; book type 0 holds nothing
	const pc = makePc({ quick: "spin151", bookType: 0, known: ["spin151"], charged: [] });
	const spells = Array.from({ length: 16 }, () => []);
	spells[8] = [{ memorizedSpells: [{ SpellResRef: "SPIN151", Flags: 1 }] }];
	pc.spellbook.spells = spells;
	assert.equal(
		quickSpellButton(makeGs({ isIWD2: true }), makeBtn(), pc, 0, 0),
		ButtonState.UNPRESSED,
		"IWD2 reads the innate book",
	);
	// without the IWD2 feature the same slot counts book 0 and finds nothing
	assert.equal(quickSpellButton(makeGs(), makeBtn(), pc, 0, 0), ButtonState.LOCKED);
});

test("r1645 w9-GUISC-9: no PCStats disables the slot (:1337–1338)", () => {
	const pc = makePc();
	pc.PCStats = null;
	assert.equal(quickSpellButton(makeGs(), makeBtn(), pc, 0, 0), ButtonState.DISABLED);
});
