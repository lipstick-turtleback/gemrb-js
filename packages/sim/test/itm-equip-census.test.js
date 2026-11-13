// Round 308: ITM-equipping-opcode census (gap-review TODO). Scans a representative
// set of the BG2 demo disc's ITM equipping blocks, collects every opcode they use,
// and pins that each is either registered in the effect-queue handler table or in
// the documented inert set (upstream EffectQueue.cpp:1228 skips unknown opcodes as
// ABORT — the sim keeps them queued inert, exactly parity). Skipped unless
// GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

// A broad cross-section of equipable demo items: melee/ranged weapons, shields,
// armor tiers, helms, cloaks, boots, belts, rings, amulets, gauntlets, potions.
const SAMPLE_ITMS = [
	"SW1H01",
	"SW1H04",
	"SW2H10",
	"AX1H01",
	"BLUN01",
	"DAGG01",
	"HALB01",
	"BOW01",
	"BOW03",
	"XBOW01",
	"SLNG01",
	"SHLD01",
	"SHLD03",
	"LEAT01",
	"LEAT04",
	"CHAN01",
	"CHAN04",
	"PLAT01",
	"PLAT04",
	"HELM01",
	"HELM07",
	"CLOAK01",
	"CLOAK02",
	"BOOT01",
	"BOOT02",
	"BELT01",
	"BELT02",
	"RING01",
	"RING02",
	"AMUL01",
	"AMUL02",
	"BRAC01",
	"BRAC02",
	"POTN54",
	"POTN08",
	"VAMPREG",
];

// Opcodes the demo equipping blocks use that are intentionally inert (no handler
// ported — they stay queued as an upstream ABORT would). Grows/shrinks as opcodes
// land; the census fails if a NEW unregistered opcode appears outside this set.
const KNOWN_INERT = new Set([
	7, // Protection:Equipped (no-op marker in the sim's equip model)
	9, // Color:PulseRGB (presentation)
	142, // Icon:Display (portrait icon, presentation)
	145, // Disable:Rest (rest gating is host-side)
	177, // Use EFF file (nested-effect indirection)
	232, // CastSpellOnCondition (conditional trigger casting)
	272, // ApplyEffectCopy (nested-effect indirection)
	282, // Script:Script (script attachment)
	303, // Unmovable (movement constraint)
	328, // Regeneration (RPD variant)
	335, // SevenEyes (spell shield)
	341, // CriticalHitBonus (unported)
	344, // EnchantmentBonus (unported)
	346, // CastingLevelBonus (unported)
]);

test("ITM equip opcode census: every demo equipping opcode is registered or documented inert", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parseItm } = await import("@grb/core");
	const { ensureFxqueue, Scriptable } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const handlers = ensureFxqueue(new Scriptable({ scriptName: "CENSUS" })).handlers;

	const seen = new Map(); // opcode → [resrefs]
	let loaded = 0;
	for (const resref of SAMPLE_ITMS) {
		let itm;
		try {
			const bytes = new Uint8Array(await scheduler.getBytes(resref, TYPE_BY_EXT.itm));
			if (!bytes.length) continue; // not on this demo disc
			itm = parseItm({ name: resref, bytes });
		} catch {
			continue; // missing / not a real ITM on this disc
		}
		loaded++;
		for (const fx of itm.equippingEffects ?? []) {
			if (!seen.has(fx.opcode)) seen.set(fx.opcode, []);
			seen.get(fx.opcode).push(resref);
		}
	}
	assert.ok(loaded >= 20, `expected a broad sample, loaded ${loaded}`);

	const unregistered = [...seen.keys()].filter((op) => !handlers[op] && !KNOWN_INERT.has(op));
	assert.deepEqual(
		unregistered,
		[],
		`unregistered equipping opcodes (add a handler or document inert): ${unregistered
			.map((op) => `${op} (${seen.get(op).join(",")})`)
			.join("; ")}`,
	);

	// Pin the census itself: the registered coverage is non-trivial and the core
	// equip opcodes (0 AC, 1 APR-free, 18 max-HP, 144 disable-button) are present.
	const registered = [...seen.keys()].filter((op) => handlers[op]);
	assert.ok(
		registered.length >= 5,
		`expected >=5 registered equip opcodes, got ${registered.length}`,
	);
	assert.ok(seen.has(0), "op 0 (AC) is the most common equip opcode");
});
