// SPDX-License-Identifier: GPL-2.0-or-later
// The wild-surge laws of docs/engine/mechanics/magic/wild-surge.md, pinned from the page's own
// numbers rather than from the code paths (batch83-wild-surge.test.js already drives those):
//  1. the check arithmetic — `check = d100 + surgemod (+ caster level unless forcesurge == 7)`,
//     a surge only for `0 < check < 100`, and the table row is `check - 1`
//     (Scriptable.cpp:1425–1489);
//  2. the `HandleHardcodedSurge` prefix table (Scriptable.cpp:1495–1598);
//  3. the seven `EFFECT_TAMING` opcodes of the page's table, read out of the vendored BG2:EE
//     effects.ids through the real opcode registration.
import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import {
	Actor,
	EFFECT_FLAGS,
	IE,
	Point,
	ScriptableType,
	WSTC,
} from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

/**
 * An actor wired for `checkWildSurge`. `rows` records every `getSurgeSpell` index requested;
 * the surge spell is a real-looking `SPINnnn` so the "spell exists" arm can run.
 */
function caster({
	roll = 1,
	surgemod = 0,
	forcesurge = 0,
	level = 1,
	chaos = 0,
	spells = [],
} = {}) {
	const rows = [];
	const messages = [];
	const applied = [];
	const actor = new Actor({
		getSpell: (ref) =>
			ref ? { Flags: 0, SpellType: 1, SpellLevel: 1, containsTamingOpcode: () => false } : null,
		getProjectileByIndex: () => null,
		game: {
			combatCounter: 0,
			getActorByGlobalID: () => null,
			time: { round_size: 90, attack_round_size: 60 },
		},
		gameData: {
			getSurgeSpell: (index) => {
				rows.push(index);
				return { spell: `SPIN${String(index).padStart(3, "0")}`, message: 9000 + index };
			},
			getSurgeSpellExists: () => true,
			exists: (ref) => spells.includes(ref),
			getSpecialSpell: () => 0,
		},
		getHCString: () => "Wild Surge:",
		getString: (ref) => `msg${ref}`,
		displaymsg: {
			displayStringName: (text) => messages.push(text),
			displayConstantStringName: () => {},
		},
		applySpell: (...args) => applied.push(args),
		roll: () => roll,
	});
	actor.setPos(new Point(0, 0));
	actor.Type = ScriptableType.ST_ACTOR;
	actor.SpellResRef = "SPWI112";
	actor.getCasterLevel = () => level;
	actor.Modified[IE.IE_SURGEMOD] = surgemod;
	actor.Modified[IE.IE_FORCESURGE] = forcesurge;
	actor.Modified[IE.IE_CHAOSSHIELD] = chaos;
	return { actor, rows, messages, applied };
}

// [d100, surgemod, forcesurge, caster level, expected] — `null` = no surge (the roll was wasted,
// no table lookup), a number = the wildmag.2da row requested, "abort" = HandleHardcodedSurge's
// default case. Each `check` beside it is computed by hand from the page's rule.
const MATRIX = [
	// gate: roll > 5 without forcesurge never surges, whatever the modifier
	[6, 100, 0, 20, null],
	// gate: no surgemod and no forcesurge → no surge even on a 1
	[1, 0, 0, 20, null],
	// check = 1 + 10 + 1 = 12 → row 11
	[1, 10, 0, 1, 11],
	// forcesurge == 7 skips the caster-level bonus: 5 + 50 = 55 → row 54
	[5, 50, 7, 20, 54],
	// caster level counts: 1 + 5 + 0 = 6 → row 5
	[1, 5, 0, 0, 5],
	// check = 99 exactly still surges: 1 + 98 + 0 = 99 → row 98
	[1, 98, 0, 0, 98],
	// check = 100 is a normal cast: 5 + 50 + 45
	[5, 50, 0, 45, null],
	// negative check is a normal cast: 1 - 10 + 1
	[1, -10, 0, 1, null],
	// forcesurge alone opens the gate (roll 9 > 5): 9 + 0 + 3 = 12 → row 11
	[9, 0, 1, 3, 11],
];

test("the check arithmetic and the check-1 row index (Scriptable.cpp:1437–1489)", () => {
	for (const [roll, surgemod, forcesurge, level, want] of MATRIX) {
		// when a row is expected, make its spell findable so the cast continues (the row index is
		// the observation; the abort path is pinned separately below)
		const spells = want === null ? [] : [`SPIN${String(want).padStart(3, "0")}`];
		const { actor, rows } = caster({ roll, surgemod, forcesurge, level, spells });
		assert.equal(
			actor.checkWildSurge(),
			0,
			`(${roll},${surgemod},${forcesurge},${level}) continues`,
		);
		if (want === null) {
			assert.deepEqual(
				rows,
				[],
				`(${roll},${surgemod},${forcesurge},${level}) must not read wildmag.2da`,
			);
		} else {
			assert.deepEqual(rows, [want], `(${roll},${surgemod},${forcesurge},${level}) → row ${want}`);
		}
	}
});

test("a findable surge spell replaces the cast; a missing one aborts it (:1477–1488)", () => {
	// the surge spell exists → SpellResRef becomes it
	const found = caster({ roll: 1, surgemod: 10, spells: ["SPIN011"] });
	assert.equal(found.actor.checkWildSurge(), 0);
	assert.deepEqual(found.rows, [11]);
	assert.equal(found.actor.SpellResRef, "SPIN011", "the cast continues as the surge spell");

	// it does not exist → HandleHardcodedSurge gets a non-hardcoded row → the default case aborts
	const missing = caster({ roll: 1, surgemod: 10, spells: [] });
	assert.equal(missing.actor.checkWildSurge(), 1, "CheckWildSurge returns 1");
	assert.equal(missing.actor.SpellResRef, "", "the ref is reset");
});

test("chaos shield zeroes the check and consumes one counter (Scriptable.cpp:1461–1466)", () => {
	const decayed = [];
	const { actor, rows } = caster({ roll: 1, surgemod: 50, chaos: 2 });
	actor.fxqueue = {
		svc: () => ({ resolveEffect: () => 299 }),
		decreaseParam1OfEffect: (op, n) => decayed.push([op, n]),
	};
	assert.equal(actor.checkWildSurge(), 0);
	assert.deepEqual(rows, [], "check = 0 → normal cast, no table row");
	assert.deepEqual(decayed, [[299, 1]], "one Parameter1 of op 299");
});

/** Drive `handleHardcodedSurge` with one wildmag row string and return what it changed. */
function hardcoded(row, { level = 3, spells = [] } = {}) {
	const spl = { SpellType: 1, SpellLevel: 3 };
	const { actor, applied } = caster({ spells });
	actor.spellbook = {
		getTypes: () => 2,
		getKnownSpellsCount: (type, lvl) => (type === 1 && lvl === 2 ? 2 : 0),
		getKnownSpell: (type, lvl, id) => (id === 1 ? { SpellResRef: "SPWI205" } : null),
	};
	actor.wildSurgeMods = {
		num_castings: 0,
		num_wildrolls: 0,
		projectile_id: 0,
		target_change_type: 0,
		target_type: 0,
		projectile_speed_mod: 0,
		saving_throw_mod: 0,
	};
	actor.getCasterLevel = () => level;
	const ok = actor.handleHardcodedSurge(row, spl, actor);
	return { ok, actor, applied, mods: actor.wildSurgeMods };
}

test("the case-prefix table (Scriptable.cpp:1495–1598)", () => {
	// '+' — cast the named spell on the caster at the caster level, then cast normally
	const plus = hardcoded("+SPWM199", { level: 7 });
	assert.deepEqual(plus.ok, true);
	assert.deepEqual(plus.applied[0], ["SPWM199", plus.actor, plus.actor, 7]);
	// '0' — num_castings
	assert.equal(hardcoded("0.4").mods.num_castings, 4, "cast spell param1 times");
	// '1' — projectile id
	assert.equal(hardcoded("1.155").mods.projectile_id, 155, "change projectile id");
	// '2' — add a target type (WSTC_ADDTYPE = 2)
	const add = hardcoded("2.4");
	assert.equal(add.mods.target_type, 4);
	assert.equal(add.mods.target_change_type, WSTC.ADDTYPE);
	// '4' — set a target type (WSTC_SETTYPE = 1)
	const set = hardcoded("4.2");
	assert.equal(set.mods.target_type, 2);
	assert.equal(set.mods.target_change_type, WSTC.SETTYPE);
	// '5' — random target (WSTC_RANDOMIZE = 3)
	assert.equal(hardcoded("5").mods.target_change_type, WSTC.RANDOMIZE);
	// '6' — saving-throw modifier, signed
	assert.equal(hardcoded("6.-4").mods.saving_throw_mod, -4);
	// '8' — projectile speed percent
	assert.equal(hardcoded("8.150").mods.projectile_speed_mod, 150);
});

test("case '7' takes a random known spell of the same level; other prefixes abort", () => {
	// lvl = SpellLevel - 1 = 2; the stub knows two spells at that level, Roll(1, 2, -1) = id 1
	const seven = hardcoded("7");
	assert.equal(seven.ok, true);
	assert.equal(seven.actor.SpellResRef, "SPWI205", "the known-spell ref becomes the cast");
	assert.equal(seven.mods.target_change_type, 0, "case 7 sets no mod");

	// the default case: reset the ref, log, back to READY, return false
	const bad = hardcoded("Z");
	assert.equal(bad.ok, false, "the default case returns false");
	assert.equal(bad.actor.SpellResRef, "", "and resets the spell ref");
});

test("the seven EFFECT_TAMING opcodes are the page's table (EffectQueue.h:153, effects.ids)", () => {
	// The page's table, as literals: name → opcode.
	const page = {
		"Cure:Death": 0x20,
		FindFamiliar: 0xc0,
		CastFromList: 0xd6,
		CastSpellOnCondition: 0xe8,
		CreateContingency: 0xea,
		"Sequencer:Store": 0x100,
		"Sequencer:Create": 0x101,
	};
	// which registered descriptors carry the flag (FXOpcodes.cpp:448,453,477,486,548,692,693)
	const taming = buildFxOpcodes()
		.filter((desc) => desc.flags & EFFECT_FLAGS.TAMING)
		.map((desc) => desc.name)
		.sort();
	assert.deepEqual(taming, Object.keys(page).sort(), "exactly the seven, no more and no fewer");
	// and the numbers come from the vendored BG2:EE effects.ids, not from the registration order
	const ids = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids");
	for (const [name, opcode] of Object.entries(page)) {
		assert.equal(ids.valueOf(name), opcode, `${name} is 0x${opcode.toString(16)}`);
	}
});
