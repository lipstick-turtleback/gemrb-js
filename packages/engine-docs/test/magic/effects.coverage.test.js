// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/magic/effects.md §"Opcode registration law" — opcode coverage, measured.
// The page states how many opcode ids the port's FX handler table actually dispatches, how many
// of those any fixture exercises, and how many any mechanics page names. This file measures all
// three, and the coverage question in the other direction (a docs sentence about an opcode the
// table does not dispatch) — which is **empty**; the two numeric mentions that look unbound are
// explained in the page (§"Opcode registration law"): 322 is `Evade Area of Effect`, deliberately
// unbound upstream (`FXOpcodes.cpp:8238`, and `unhardcoded/bg2ee/effects.ids` jumps 0x141 → 0x143),
// and 446 in `scripting/variables.md` is a BCS scripting opcode, not an effect.
// Methods, all literal and re-runnable:
//   dispatch  — `buildFxOpcodes()` descriptors, bound through the real `OpcodeRegistry.init`
//               against `unhardcoded/bg2ee/effects.ids` (hex ids; `parseIds` handles them);
//   tested    — a name match (`\bName\b`) or an id match (`op N`, `opcode N`, `Opcode: N`,
//               `0xNN`) anywhere under `packages/engine/test/**` or `packages/engine-docs/test/**`;
//   documented — the same two patterns under `packages/engine-docs/mechanics/**`, where the id form is
//               the *word* `op`/`opcode` (with a word boundary) followed by the number, or `0xNN`,
//               so a class name like `Opcode457` in prose does not count as documenting 457.
// A name match is weak on purpose (a page can say "Death" without describing op 10), which is why
// both sub-counts are pinned next to the union.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { OpcodeRegistry } from "@gemrb-js/engine/core/OpcodeRegistry.js";
import { UNHARDCODED_BG2EE } from "@gemrb-js/engine/data/unhardcoded/bg2ee.js";
import { buildFxOpcodes } from "@gemrb-js/engine/plugins/FXOpcodes/handlers.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";

const ROOT = new URL("../../../../", import.meta.url);

const walk = (dir, ext) =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return walk(path, ext);
		return path.endsWith(ext) ? [path] : [];
	});

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nameRe = (name) => new RegExp(`\\b${esc(name)}\\b`);
const idRe = (id) =>
	new RegExp(`\\b(?:op|opcode)\\b\\s*:?\\s*#?\\s*${id}\\b|\\b0x${id.toString(16)}\\b`, "i");

/** The FX table bound to BG2:EE's own `effects.ids`, exactly as `Globals::Init` does it. */
function dispatch() {
	const descs = buildFxOpcodes();
	const table = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids");
	const registry = new OpcodeRegistry();
	registry.registerOpcodes(descs);
	registry.init(new Map(table.entries.map((e) => [e.value, e.symbol])), {
		hasFeature: () => false,
	});
	const bound = [];
	registry.opcodes.forEach((desc, id) => {
		if (desc) bound.push([id, desc.name]);
	});
	return { descs, table, bound };
}

let measured;
function coverage() {
	if (measured) return measured;
	const { descs, table, bound } = dispatch();
	// A test cannot count itself: the gap list and the id literals below would "cover"
	// the very handlers they record as uncovered.
	const self = fileURLToPath(import.meta.url);
	const testText = [
		...walk(fileURLToPath(new URL("packages/engine/test/", ROOT)), ".js"),
		...walk(fileURLToPath(new URL("packages/formats/test/", ROOT)), ".js"),
		...walk(fileURLToPath(new URL("packages/engine-docs/test/", ROOT)), ".js"),
	]
		.filter((f) => f !== self)
		.map((f) => readFileSync(f, "utf8"))
		.join("\n");
	// `opcode-census.md` lists every id the shipped data uses and says in its own header that it is
	// not a description ("— is not 'not implemented'"); letting its table count as prose would
	// report 0 undocumented ids by construction. It is excluded here, and says so on the page.
	const docFiles = walk(
		fileURLToPath(new URL("packages/engine-docs/mechanics/", ROOT)),
		".md",
	).filter((f) => !f.endsWith("/magic/opcode-census.md"));
	const docText = docFiles.map((f) => readFileSync(f, "utf8")).join("\n");
	const rows = bound.map(([id, name]) => ({
		id,
		name,
		inTestByName: nameRe(name).test(testText),
		inTestById: idRe(id).test(testText),
		inDocByName: nameRe(name).test(docText),
		inDocById: idRe(id).test(docText),
	}));
	// the reverse direction: ids the docs mention numerically that the table never binds
	const mentioned = new Set();
	for (const match of docText.matchAll(/\b(?:op|opcode)\b\s*:?\s*#?\s*(\d{1,3})\b/gi))
		mentioned.add(Number(match[1]));
	for (const match of docText.matchAll(/\b0x([0-9a-f]{1,2})\b/gi))
		mentioned.add(parseInt(match[1], 16));
	const boundIds = new Set(bound.map(([id]) => id));
	measured = {
		descs,
		table,
		bound,
		rows,
		unboundNames: descs
			.filter((d) => d.opcode === -1)
			.map((d) => d.name)
			.sort(),
		docOnlyIds: [...mentioned].filter((id) => !boundIds.has(id)).sort((a, b) => a - b),
	};
	return measured;
}

test("the FX table dispatches 354 opcode ids on BG2:EE, out of 376 descriptors", () => {
	const { descs, bound, unboundNames } = coverage();
	assert.equal(
		descs.length,
		376,
		"EffectDesc rows in FXOpcodes.cpp, and Sequencer:ActivatePoint (SEQUENCER-1)",
	);
	assert.equal(bound.length, 354, "ids bound through unhardcoded/bg2ee/effects.ids");
	assert.equal(bound[0][0], 0);
	assert.equal(bound[bound.length - 1][0], 367, "0x16f MinimumBaseStats is the last symbol");
	// the 21 names the BG2:EE ids file has no symbol for: IWD/PST/EE-only names plus the
	// `Unknown` placeholder. They are dispatched only on a game whose ids file names them.
	assert.equal(unboundNames.length, 23, "376 descriptors − 353 bound names");
	assert.deepEqual(unboundNames, [
		"ACVsDamageTypeModifier2",
		"Bounce:SpellDec",
		"CastSpellOnCriticalHit",
		"CastingGlow2",
		"Color:PulseRGBGlobal",
		"Color:SetRGBGlobal",
		"Death2",
		"Death3",
		"LuckCumulative",
		"MovementRateModifier3",
		"MovementRateModifier4",
		"Protection:Opcode2",
		"Protection:SpellDec",
		"Sequencer:ActivatePoint",
		"SetConcealment",
		"SpellFocus",
		"SpellResistance",
		"State:Hold3",
		"State:HoldNoIcon2",
		"State:HoldNoIcon3",
		"State:Sleep",
		"UncannyDodge",
		"Unknown",
	]);
});

test("351 of the 354 ids are exercised by some fixture; three are not", () => {
	const { rows } = coverage();
	const byName = rows.filter((r) => r.inTestByName).length;
	const byId = rows.filter((r) => r.inTestById).length;
	const either = rows.filter((r) => r.inTestByName || r.inTestById);
	assert.equal(byName, 346, "a fixture spells the descriptor name");
	assert.equal(byId, 304, "a fixture spells the id (op N / Opcode: N / 0xNN)");
	assert.equal(either.length, 351);
	assert.deepEqual(
		rows.filter((r) => !r.inTestByName && !r.inTestById).map((r) => `${r.id}:${r.name}`),
		["312:*Crash*", "317:State:Haste2", "361:CastSpellOnCriticalMiss"],
		"the honest gap list — every other handler has a fixture that names it",
	);
});

test("255 of the 354 ids are named on a mechanics page; 99 are not", () => {
	const { rows } = coverage();
	const byName = rows.filter((r) => r.inDocByName).length;
	const byId = rows.filter((r) => r.inDocById).length;
	// 127 after `magic/effects.md` named Item:CreateMagic (2026-12-23).
	// 129 after the same page named SummonDisable and AvatarRemovalModifier (2026-12-23).
	// 130 after it named MaximumHPModifier (2026-12-23).
	// 131 after it named SevenEyes (2027-01-01).
	assert.equal(byName, 131, "a page spells the descriptor name (weak: prose words collide)");
	// 225 after `combat/resurrection.md` named FindTraps as `Op 150` (2026-12-14), 226 after
	// `magic/projectiles.md` named 0x111 (2026-12-16), 227 after `world/black-pits.md` named 295 (r2200); the id form is weak on purpose, which is
	// why the union and the gap list are pinned next to it.
	// 228 after `magic/effects.md` named the kept effects by number (2026-12-23).
	// 229 after it named opcode 271 (2026-12-23).
	// 231 after it named the sequencer at a place and the eyes (2027-01-01).
	// 232 after it named the item for a slot, 143 (2027-01-02).
	assert.equal(byId, 232, "a page spells the id (op N / opcode N / opcode: N / 0xNN, any case)");
	const undocumented = rows.filter((r) => !r.inDocByName && !r.inDocById).map((r) => r.id);
	assert.equal(undocumented.length, 99);
	assert.deepEqual(
		undocumented,
		[
			3, 15, 42, 43, 73, 79, 91, 94, 105, 107, 113, 115, 117, 122, 123, 134, 137, 153, 179, 181,
			182, 191, 194, 199, 202, 203, 205, 209, 210, 211, 217, 218, 221, 222, 223, 225, 226, 227, 229,
			230, 235, 236, 237, 239, 242, 243, 245, 246, 249, 251, 252, 253, 259, 261, 262, 264, 265, 266,
			270, 272, 274, 279, 281, 283, 285, 286, 287, 289, 290, 291, 293, 294, 297, 298, 301, 302, 303,
			304, 305, 306, 309, 311, 312, 314, 316, 325, 327, 329, 330, 331, 333, 337, 339, 340, 341, 342,
			343, 366, 367,
		],
		"the actionable list: implemented, dispatched, and never described",
	);
});

test("nothing is documented but unimplemented: the two stray ids are not effect opcodes", () => {
	const { docOnlyIds, table } = coverage();
	// 322 = `Evade Area of Effect`; upstream declines to bind it and the ids file skips it
	assert.deepEqual(docOnlyIds, [322, 446]);
	const ids = new Set(table.entries.map((e) => e.value));
	assert.equal(ids.has(322), false, "unhardcoded/bg2ee/effects.ids jumps 0x141 → 0x143");
	assert.equal(
		ids.has(446),
		false,
		"beyond MAX_EFFECTS(512)? no — absent from the file, BCS opcode",
	);
});
