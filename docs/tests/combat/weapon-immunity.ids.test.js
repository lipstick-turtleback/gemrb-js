// SPDX-License-Identifier: GPL-2.0-or-later
// Pins weapon-immunity.md §"op 120 Protection:Weapons" against the shipped tables:
// the opcode number is not a constant in the code at all — GemRB resolves the
// effect by NAME (`EffectQueue.cpp:178`), and every one of its eight
// `unhardcoded/<game>/effects.ids` tables binds `Protection:Weapons` to 0x78,
// which is why the page can call it "op 120" without the port ever storing 120.
// Also settles the 189/192 question: those ids are CastingSpeedModifier and
// FindFamiliar, not weapon immunity.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

const ORACLE = "../../../_blobs_/gemrb-master/gemrb/unhardcoded";
const GAMES = ["bg1", "bg2", "bg2ee", "bgee", "how", "iwd", "iwd2", "pst"];

/** Parse an effects.ids into a Map of lowercase name -> opcode number. */
function table(game) {
	const text = readFileSync(new URL(`${ORACLE}/${game}/effects.ids`, import.meta.url), "latin1");
	const rows = new Map();
	for (const line of text.split("\n")) {
		const match = /^(0x[0-9a-f]+)\s+(\S+)/i.exec(line.trim());
		if (!match) continue;
		rows.set(match[2].toLowerCase(), Number.parseInt(match[1], 16));
	}
	return rows;
}

test("every shipped effects.ids binds Protection:Weapons to 0x78 exactly once", () => {
	for (const game of GAMES) {
		const rows = table(game);
		assert.equal(rows.get("protection:weapons"), 0x78, `${game} Protection:Weapons`);
		// No second spelling (an alias would mean the name lookup is ambiguous).
		const aliases = [...rows].filter(([, opcode]) => opcode === 0x78);
		assert.equal(aliases.length, 1, `${game} has ${aliases.length} rows at 0x78`);
	}
	// The same integer is not the same effect across profiles: 0xbd is the
	// casting-speed modifier in the BG/IWD family, PlayBAM3 in PST, and 0xc0 is
	// FindFamiliar only in the BG family (absent from IWD2, TransferHP in PST).
	// That is exactly why the port never stores the number (rule 15).
	const bg2ee = table("bg2ee");
	assert.equal(bg2ee.get("castingspeedmodifier"), 0xbd);
	assert.equal(bg2ee.get("findfamiliar"), 0xc0);
	assert.equal(table("iwd2").get("castingspeedmodifier"), 0xbd);
	assert.equal(table("iwd2").get("findfamiliar"), undefined, "IWD2 has no FindFamiliar row");
	const pst = table("pst");
	assert.equal(pst.get("playbam3"), 0xbd);
	assert.equal(pst.get("transferhp"), 0xc0);
	assert.equal(pst.get("protection:weapons"), 0x78, "the weapon opcode itself does not move");
});

test("the port registers the handler by name and leaves the number unresolved", () => {
	const entries = buildFxOpcodes({});
	const entry = entries.find((desc) => desc.name === "Protection:Weapons");
	assert.ok(entry, "Protection:Weapons is registered");
	// Globals::Init fills this in from effects.ids (EffectQueue.cpp:108–118);
	// a port that hard-coded 120 would already have an opcode here.
	assert.equal(entry.opcode, -1);
	// The whole table is name-keyed: no handler is bound to a numeric name.
	assert.deepEqual(
		entries.filter((desc) => /^\d+$/.test(String(desc.name))).map((desc) => desc.name),
		[],
	);
	// 189 and 192 are other effects' business; nothing in this table claims them.
	assert.equal(
		entries.filter((desc) => desc.name === "CastingSpeedModifier" || desc.name === "FindFamiliar")
			.length,
		2,
	);
});
