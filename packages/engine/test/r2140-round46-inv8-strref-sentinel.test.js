// r2140 — INV-8: the "can't use this item" strref is the *unsigned* `ieStrRef::INVALID`.
//
// Oracle: `ieStrRef Actor::Disabled(...)` (`core/Scriptable/Actor.cpp:10245–10263`) answers
// `fx->Parameter1` / `fx->IsVariable` — an `ieDword` word — and `ieStrRef::INVALID` is
// `ieDword(-1)` = `0xFFFFFFFF` (`includes/ie_types.h:35–100`). `Interface::CanUseItemType`
// then tests `str != ieStrRef::INVALID` (`core/Interface.cpp:2957–2959`). The port returned a
// JS `-1` from the no-effect fallback and compared `str !== -1`, so an effect whose word is
// `0xFFFFFFFF` (the unsigned spelling) slipped through the guard and refused nothing — or,
// with the fallback spelled signed, the two spellings of "no string" disagreed.
// Reachability measured on the retail install: 0 of 35 884 item/spell effects carry opcode
// 260 (`CantUseItem`), 261 (`CantUseItemType`) or 299 (`Usability:ItemUsability`), so the
// defect is latent; the law is fixed anyway (rule 26/27).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { canUseItemType, ItemTypeTable } from "../src/core/Interface.js";
import { SLOT } from "../src/core/Inventory.js";
import { Table } from "../src/core/Table.js";
import { HCStrings } from "../src/includes/strrefs.js";

/** A 12-column itemtype.2da where type 0 is SLOT_ANY-ish and type 1 is a real slot. */
function table() {
	const header = Array.from({ length: 12 }, (_, i) => `C${i}`).join(" ");
	const row = (bits) => Array.from({ length: 12 }, (_, i) => (bits.includes(i) ? 1 : 0)).join(" ");
	return new ItemTypeTable(
		new Table(`2DA V1.0\n0\n ${header}\nANY ${row([])}\nSWORD ${row([1])}\nBOW ${row([2])}\n`),
	);
}

const ITEM = { Name: "SW1H01", ItemType: 1, Flags: 0 };
const SELF_ONLY = { disabled: () => ieStrRef.INVALID, unusable: () => HCStrings.count };

test("r2140 the sentinel is the unsigned all-ones word (ie_types.js:23)", () => {
	assert.equal(ieStrRef.INVALID, 0xffffffff, "ieDword(-1), not a JS -1");
	assert.equal(ieStrRef.INVALID >>> 0, 0xffffffff);
});

test("r2140 an INVALID answer from Disabled refuses nothing (Interface.cpp:2957–2961)", () => {
	const t = table();
	const said = [];
	// the unsigned spelling must not be read as a real string
	assert.equal(
		t.canUseItemType(SLOT.WEAPON, ITEM, SELF_ONLY, true, false, (s) => said.push(s)),
		0,
		"the slot does not hold the item type",
	);
	assert.deepEqual(said, [HCStrings.WrongItemType], "only the slot matrix's own refusal");
	// and a signed -1 (the port's old fallback) must be just as inert
	const signed = { disabled: () => -1, unusable: () => HCStrings.count };
	assert.equal(t.canUseItemType(SLOT.WEAPON, ITEM, signed), 0);
});

test("r2140 a real strref from Disabled refuses, with its text as feedback", () => {
	const t = table();
	const said = [];
	const actor = { disabled: () => 5000, unusable: () => HCStrings.count };
	// a slot the item *could* go in, so the only refusal is the Disabled string
	const anySlot = SLOT.ANY;
	assert.equal(
		t.canUseItemType(anySlot, ITEM, actor, true, false, (s) => said.push(s)),
		0,
	);
	assert.deepEqual(said, [5000], "DisplayString(str) — the effect's own strref");
});

test("r2140 an equipped item skips the Disabled arm (the `!equipped` half)", () => {
	const t = table();
	const said = [];
	const actor = { disabled: () => 5000, unusable: () => HCStrings.count };
	const bits = t.canUseItemType(SLOT.ANY, ITEM, actor, true, true, (s) => said.push(s));
	assert.deepEqual(said, [], "upstream tests `str != INVALID && !equipped`");
	assert.equal(bits, t.checkItemType(ITEM, SLOT.ANY), "the slot matrix still answers");
});
