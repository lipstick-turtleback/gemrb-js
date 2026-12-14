// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the opcode-name table characters/conditions.md cites in its section headings:
// the vendored `effects.ids` names 0x27 `State:Helpless` (physical line 41 in every one of
// the eight packs — the page used to say line 39, which is 0x25 SaveVsSpellsModifier, and
// to call the iwd/how spelling `State:Sleep`), 0x2d `State:Stun` (line 47) and 0x2e
// `Cure:Stun` (line 48). A line number is a claim like any other, so it is read here.
import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_BG1 } from "../../../packages/engine/src/data/unhardcoded/bg1.js";
import { UNHARDCODED_BG2 } from "../../../packages/engine/src/data/unhardcoded/bg2.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { UNHARDCODED_BGEE } from "../../../packages/engine/src/data/unhardcoded/bgee.js";
import { UNHARDCODED_HOW } from "../../../packages/engine/src/data/unhardcoded/how.js";
import { UNHARDCODED_IWD } from "../../../packages/engine/src/data/unhardcoded/iwd.js";
import { UNHARDCODED_IWD2 } from "../../../packages/engine/src/data/unhardcoded/iwd2.js";
import { UNHARDCODED_PST } from "../../../packages/engine/src/data/unhardcoded/pst.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

const PACKS = {
	bg1: UNHARDCODED_BG1,
	bg2: UNHARDCODED_BG2,
	bg2ee: UNHARDCODED_BG2EE,
	bgee: UNHARDCODED_BGEE,
	how: UNHARDCODED_HOW,
	iwd: UNHARDCODED_IWD,
	iwd2: UNHARDCODED_IWD2,
	pst: UNHARDCODED_PST,
};

/** Every physical line whose first token parses to `value` (0x-prefixed hex). */
function rowsFor(text, value) {
	const rows = [];
	text.split(/\r?\n/).forEach((line, index) => {
		const [token, ...rest] = line.trim().split(/\s+/);
		if (!token || !/^0x[0-9a-f]+$/i.test(token)) return;
		if (Number.parseInt(token.slice(2), 16) === value) {
			rows.push({ line: index + 1, name: rest.join(" "), raw: line });
		}
	});
	return rows;
}

test("the vendored effects.ids puts 0x27 on line 41 as State:Helpless in all eight packs", () => {
	for (const [label, pack] of Object.entries(PACKS)) {
		const text = pack["effects.ids"];
		assert.ok(text, `${label} has no effects.ids`);
		const [row] = rowsFor(text, 0x27);
		assert.equal(row?.name, "State:Helpless", `${label} names 0x27 ${row?.name}`);
		// The page's heading cites the physical line; 41 is where the file has it.
		assert.equal(row.line, 41, `${label} moved 0x27 off line 41`);
		assert.ok(!rowsFor(text, 0x27).some((r) => /State:Sleep/i.test(r.name)));
	}
});

test("the page's two other effects.ids cites are 0x2d on 47 and 0x2e on 48", () => {
	const text = UNHARDCODED_BG2EE["effects.ids"];
	const [stun] = rowsFor(text, 0x2d);
	const [cure] = rowsFor(text, 0x2e);
	assert.deepEqual([stun.line, stun.name], [47, "State:Stun"]);
	assert.deepEqual([cure.line, cure.name], [48, "Cure:Stun"]);
	// Line 39 is the save modifier, not the sleep state: the number the page used to carry.
	const [line39] = rowsFor(text, 0x25);
	assert.deepEqual([line39.line, line39.name], [39, "SaveVsSpellsModifier"]);
});

test("the name table resolves every condition opcode the page's headings quote", () => {
	const ids = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids");
	const op = (symbol) => ids.symbolToValue.get(symbol.toUpperCase());
	assert.deepEqual(
		{
			panic: op("State:Panic"),
			helpless: op("State:Helpless"),
			stun: op("State:Stun"),
			cureStun: op("Cure:Stun"),
			feeblemind: op("State:Feeblemind"),
			cureFeeblemind: op("Cure:Feeblemind"),
			web: op("Overlay:Web"),
			hold: op("State:Hold"),
			hold2: op("State:Hold2"),
		},
		{
			panic: 24,
			helpless: 39,
			stun: 45,
			cureStun: 46,
			feeblemind: 76,
			cureFeeblemind: 77,
			web: 157,
			hold: 175,
			hold2: 185,
		},
	);
	// The reverse map is what the handlers' EffectRef names resolve through; a duplicate
	// spelling of 0x27 would make the page's `State:Sleep` claim look true.
	assert.equal(ids.valueToSymbol.get(39)?.toLowerCase(), "state:helpless");
});
