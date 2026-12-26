// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/resources/cre-v2-2.md §1 (the dispatch row) and §3 (the item section) —
// the one number this page got backwards: `ReadInventory(act, 50)` is a SLOT COUNT, not a byte
// size, and an item entry is 20 bytes on disc. The three siblings cannot see it: cre-v2-2.test.js
// chains the page's own offsets, cre-v2-2.oracle.test.js checks eight landmarks and
// cre-v2-2.strides.test.js walks GetActorIWD2's read stream (CREImporter.cpp:1463–1681) — the
// dispatch switch at :887–905 and ReadInventory at :1088–1145 sit outside all three spans.
//
// Oracle: `CREImporter::GetActor` dispatch (`CREImporter.cpp:887–905`), `ReadInventory`
// (`:1088–1145`, the item seek at `:1125–1126`, the core read at `:1128`).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { mechanics } from "../chapters.js";

const GEMRB = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const skip = !existsSync(GEMRB) && "GemRB checkout absent";
const SOURCE = new URL("plugins/CREImporter/CREImporter.cpp", GEMRB);
const page = readFileSync(new URL("resources/cre-v2-2.md", mechanics), "utf8");

/** The oracle file's lines, 1-based so a slice reads like the cite. */
function lines() {
	const text = readFileSync(SOURCE, "utf8").split("\n");
	return { text, at: (n) => text[n - 1] ?? "" };
}

test("the version dispatch assigns 38/46/50/38 slots (CREImporter.cpp:887–905)", { skip }, () => {
	const { text } = lines();
	const body = text.slice(886, 911).join("\n"); // :887–911, the whole switch
	// Sandwiched between the case label and its `GetActor*` call, so the number cannot be mistaken
	// for the body reader's own constant.
	for (const [version, size] of [
		["V1_0", 38],
		["V1_1", 38],
		["V1_2", 46],
		["V2_2", 50],
		["V9_0", 38],
	]) {
		const pattern = new RegExp(
			`case CREVersion::${version}:[\\s\\S]{0,80}?inventorySize = (\\d+);`,
			"m",
		);
		const found = body.match(pattern);
		assert.ok(found, `the ${version} case is in the switch`);
		assert.equal(Number(found[1]), size, `${version} reads ${size} inventory slots`);
	}
	assert.equal(
		/inventorySize = GetActorGemRB\(act\)/.test(body),
		true,
		"GemRB's own flavour returns its own size",
	);
});

test("ReadInventory takes a slot count and allocates one more for the fist", { skip }, () => {
	const { at } = lines();
	assert.match(
		at(1088),
		/void CREImporter::ReadInventory\(Actor\* act, size_t slotCount\)/,
		"the parameter is a count, not a byte size",
	);
	assert.match(at(1090), /SetSlotCount\(slotCount \+ 1\);/, "the fist slot is added, not saved");
	assert.match(
		at(922),
		/ReadInventory\(act, inventorySize\)/,
		"the dispatch size is passed straight in",
	);
	// 2-byte indices, one per slot: that is why the count is also the index-array length.
	assert.match(at(1094), /std::vector<ieWord> indices\(slotCount\)/, "one u16 index per slot");
});

test("an item entry is 20 bytes on disc, whatever the slot count is", { skip }, () => {
	const { at } = lines();
	assert.match(
		at(1125),
		/20 is the size of CREItem on disc \(8\+2\+3x2\+4\)/,
		"upstream states the stride and its decomposition",
	);
	assert.match(at(1126), /ItemsOffset \+ index \* 20/, "the seek uses 20, not the slot count");
	assert.match(at(1128), /core->ReadItem\(str\)/, "and the core reads exactly that one record");
});

test("the page states slots where the oracle means slots and 20 bytes where it means bytes", () => {
	// The defect this file exists for: §1's row read "**50** bytes per item (`ReadInventory(act, 50)`)"
	// and §3 repeated it, so a reader implementing 2b would have seeked `index * 50`.
	const inventoryRow = page.split("\n").find((line) => /^\|\s*inventory size\s*\|/.test(line));
	assert.ok(inventoryRow, "§1 still has the inventory-size row");
	assert.match(inventoryRow, /50 slots/, "the 50 is a slot count");
	assert.doesNotMatch(inventoryRow, /50\*\* bytes per item/, "and is not a per-item byte size");
	assert.match(inventoryRow, /CREImporter\.cpp:902/, "the row names its oracle line");
	assert.match(inventoryRow, /:1088–1090/, "and the allocation it turns into");
	assert.match(page, /\*\*20 bytes\*\* on disc/, "§3 still states the 20-byte item entry");
	assert.match(page, /ItemsOffset \+ index × 20/, "with the oracle's own seek expression");
	// A reader must not find the retracted sentence anywhere on the page.
	assert.doesNotMatch(page, /Items are 50 bytes/);
});

test("the slot region is slotCount×2 + 4 bytes: 80 for BG2's 38, 104 for IWD2's 50", {
	skip,
}, () => {
	const { at } = lines();
	// The two scalars after the index array (CREImporter.cpp:1107–1109) are what makes it +4.
	assert.match(at(1107), /ReadScalar\(eqslot\)/, "signed equipped slot");
	assert.match(at(1109), /ReadWord\(eqheader\)/, "equipped header");
	const region = (slotCount) => slotCount * 2 + 2 + 2;
	assert.equal(region(38), 80, "classic BG2");
	assert.equal(region(50), 104, "IWD2");
	// Rule 25: the pair of CRE pages must not print two numbers for the same region.
	const v1 = readFileSync(new URL("resources/cre-v1.md", mechanics), "utf8");
	assert.match(v1, /Item slots region — exactly 80 B/, "cre-v1.md keeps the 80 B statement");
	assert.match(page, /\*\*80 B\*\* for classic BG2's 38/, "this page repeats 80 for the BG case");
	assert.match(page, /\*\*104 B\*\* for IWD2's 50/, "and states 104 for V2.2");
});
