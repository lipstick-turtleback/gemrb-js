// Batch 78 — Scriptable CanCast + Actor CheckSilenced/ConcentrationCheck
// (round 545). Pins Scriptable.cpp:1099–1180, Actor.cpp:4215–4221 and
// Actor.cpp:11582–11619, including the InternalFlags dead-magic quirk and
// the chance=1000 miscast default.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	Feat,
	GFFlags,
	GUIColors,
	HCStrings,
	IE,
	IE_SPL,
	ieStrRef,
	OpcodeParams,
	Point,
	Scriptable,
	ScriptableType,
	SPL_FLAGS,
	SpecialSpell,
} from "../src/index.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

const is3ed = (f) => f === GFFlags.RULES_3ED;

function mkArea({ internal = 0, areaType = AREA_TYPE.OUTDOOR, neighbours = [] } = {}) {
	return {
		getInternalFlag: () => internal,
		AreaType: areaType,
		getAllActorsInRadius: () => neighbours,
	};
}

function mkCaster({
	spl = { Flags: 0, SpellType: IE_SPL.WIZARD, SpellLevel: 3, Name: "SPWI304" },
	third = false,
	services = {},
} = {}) {
	const calls = [];
	const displaymsg = {
		displayConstantStringName: (str, color, target) => calls.push({ str, color, target }),
		displayRollStringName: (...args) => calls.push({ roll: args }),
	};
	const actor = new Actor({
		hasFeature: third ? is3ed : () => false,
		getSpell: () => spl,
		displaymsg,
		...services,
	});
	actor.setPos(new Point(0, 0));
	actor.area = mkArea();
	actor.luckyRoll = () => 50; // deterministic d100/d20
	return { actor, calls, spl };
}

test("CanCast: missing spell aborts and resets the header (Scriptable.cpp:1101–1106)", () => {
	const { actor } = mkCaster({ services: { getSpell: () => null } });
	actor.SpellHeader = 2;
	assert.equal(actor.canCast("SPWI999"), 0);
	assert.equal(actor.SpellHeader, -1);
});

test("CanCast: non-actors pass after the area checks (Scriptable.cpp:1121–1123)", () => {
	const door = new Scriptable(ScriptableType.ST_DOOR, { getSpell: () => ({ Flags: 0 }) });
	door.area = mkArea();
	assert.equal(door.canCast("SPWI304"), 1);
});

test("CanCast: NOT_INDOORS needs an outdoor area (Scriptable.cpp:1115–1118)", () => {
	const { actor, calls } = mkCaster({
		spl: { Flags: SPL_FLAGS.NOT_INDOORS, SpellType: IE_SPL.WIZARD, Name: "x" },
	});
	actor.area = mkArea({ areaType: 0 });
	assert.equal(actor.canCast("x"), 0);
	assert.equal(calls[0].str, HCStrings.IndoorFail);
	actor.area = mkArea({ areaType: AREA_TYPE.OUTDOOR });
	assert.equal(actor.canCast("x"), 1);
});

test("CanCast: area dead-magic reads InternalFlags, not AreaFlags (quirk, Scriptable.cpp:1110)", () => {
	const { actor, calls } = mkCaster();
	actor.area = mkArea({ internal: 4 }); // AF_DEADMAGIC on InternalFlags
	assert.equal(actor.canCast("SPWI304"), 0);
	assert.equal(calls[0].str, HCStrings.DeadmagicFail);
	// the real importer sets AreaFlags — upstream's CanCast never sees it
	actor.area = { getInternalFlag: () => 0, AreaFlags: 4, AreaType: AREA_TYPE.OUTDOOR };
	assert.equal(actor.canCast("SPWI304"), 1, "AreaFlags alone does not block");
	// HLA bypasses dead magic
	actor.area = mkArea({ internal: 4 });
	const hla = mkCaster({ spl: { Flags: SPL_FLAGS.HLA, SpellType: IE_SPL.INNATE, Name: "x" } });
	hla.actor.area = mkArea({ internal: 4 });
	assert.equal(hla.actor.canCast("x"), 1);
});

test("CanCast: silence gate + escape hatches (Scriptable.cpp:1127–1135)", () => {
	const { actor } = mkCaster();
	actor.Modified[IE.IE_STATE_ID] |= IE.STATE_SILENCED;
	assert.equal(actor.canCast("SPWI304"), 0, "silenced wizard fails");
	const ignores = mkCaster({
		spl: { Flags: SPL_FLAGS.IGNORES_SILENCE, SpellType: IE_SPL.WIZARD, Name: "x" },
	});
	ignores.actor.Modified[IE.IE_STATE_ID] |= IE.STATE_SILENCED;
	assert.equal(ignores.actor.canCast("x"), 1, "SF_IGNORES_SILENCE");
	const special = mkCaster({
		services: { gameData: { getSpecialSpell: () => SpecialSpell.Silence } },
	});
	special.actor.Modified[IE.IE_STATE_ID] |= IE.STATE_SILENCED;
	assert.equal(special.actor.canCast("SPWI304"), 1, "speldesc Silence special");
	const subvocal = mkCaster();
	subvocal.actor.Modified[IE.IE_STATE_ID] |= IE.STATE_SILENCED;
	subvocal.actor.hasFeat = (f) => f === Feat.SubvocalCasting;
	assert.equal(subvocal.actor.canCast("SPWI304"), 1, "Subvocal Casting feat");
});

test("CanCast: personal dead magic, HLA bypass (Scriptable.cpp:1138–1141)", () => {
	const { actor, calls } = mkCaster();
	actor.Modified[IE.IE_DEADMAGIC] = 1;
	assert.equal(actor.canCast("SPWI304"), 0);
	assert.equal(calls[0].str, HCStrings.DeadmagicFail);
	const hla = mkCaster({ spl: { Flags: SPL_FLAGS.HLA, SpellType: IE_SPL.INNATE, Name: "x" } });
	hla.actor.Modified[IE.IE_DEADMAGIC] = 1;
	assert.equal(hla.actor.canCast("x"), 1);
});

test("CanCast: miscast roll, chance=1000 default quirk, 3ed roll string (Scriptable.cpp:1143–1172)", () => {
	const fail = mkCaster();
	fail.actor.Modified[IE.IE_SPELLFAILUREMAGE] = 60; // 60 >= roll 50
	assert.equal(fail.actor.canCast("SPWI304"), 0);
	assert.equal(fail.calls.at(-1).str, HCStrings.MiscastMagic);
	const ok = mkCaster();
	ok.actor.Modified[IE.IE_SPELLFAILUREMAGE] = 10; // 10 < 50
	assert.equal(ok.actor.canCast("SPWI304"), 1);
	// non-priest/wizard/innate types keep chance=1000 → always miscast
	const item = mkCaster({ spl: { Flags: 0, SpellType: IE_SPL.ITEM, Name: "x" } });
	assert.equal(item.actor.canCast("x"), 0, "chance=1000 default");
	// verbose + 3ed logs the ROLL21 check
	const verbose = mkCaster({ third: true });
	verbose.actor.Modified[IE.IE_SPELLFAILUREMAGE] = 10;
	verbose.actor.canCast("SPWI304", true);
	const rs = verbose.calls.find((c) => c.roll);
	assert.deepEqual(rs.roll, [ieStrRef.ROLL21, GUIColors.LIGHTGREY, verbose.actor, 50, 10]);
	verbose.calls.length = 0;
	verbose.actor.canCast("SPWI304", false);
	assert.equal(verbose.calls.filter((c) => c.roll).length, 0, "verbose=false silent");
});

test("CheckSilenced: state + feat + vocalize spell state (Actor.cpp:4215–4221)", () => {
	const a = new Actor();
	assert.equal(a.checkSilenced(), false);
	a.Modified[IE.IE_STATE_ID] |= IE.STATE_SILENCED;
	assert.equal(a.checkSilenced(), true);
	a.hasFeat = (f) => f === Feat.SubvocalCasting;
	assert.equal(a.checkSilenced(), false, "SubvocalCasting");
	a.hasFeat = () => false;
	a.spellStates[OpcodeParams.SS_VOCALIZE >> 5] |= 1 << (OpcodeParams.SS_VOCALIZE & 31);
	assert.equal(a.checkSilenced(), false, "SS_VOCALIZE");
});

test("ConcentrationCheck: gates and the d20 roll (Actor.cpp:11582–11619)", () => {
	const enemy = { Pos: new Point(1, 0) };
	const mk = (o = {}) => {
		const calls = [];
		const a = new Actor({
			hasFeature: is3ed,
			getSpell: () => ({ SpellLevel: 3 }),
			displaymsg: { displayRollStringName: (...args) => calls.push(args) },
			...o,
		});
		a.luckyRoll = () => 10;
		a.getSkill = () => 5;
		a.area = mkArea({ neighbours: [enemy] });
		return { a, calls };
	};
	const bg2 = mk();
	bg2.a.third = false;
	assert.equal(bg2.a.concentrationCheck(), true, "non-3ed auto-pass");
	const driven = mk();
	driven.a.Modified[IE.IE_SPECFLAGS] |= IE.SPECF_DRIVEN;
	assert.equal(driven.a.concentrationCheck(), true, "driven auto-pass");
	const alone = mk();
	alone.a.area = mkArea({ neighbours: [] });
	assert.equal(alone.a.concentrationCheck(), true, "no enemies nearby");
	// 10 + 5 = 15 < 15 + 3 → fail; party logs ROLL4
	const fail = mk();
	fail.a.InParty = true;
	assert.equal(fail.a.concentrationCheck(), false);
	assert.deepEqual(fail.calls[0], [ieStrRef.ROLL4, GUIColors.LIGHTGREY, fail.a, 15, 18, 0]);
	// non-party failure logs the argument-less ROLL5
	const enemyFail = mk();
	assert.equal(enemyFail.a.concentrationCheck(), false);
	assert.deepEqual(enemyFail.calls[0], [ieStrRef.ROLL5, GUIColors.LIGHTGREY, enemyFail.a]);
	// Combat Casting +4 turns 15 into 19 >= 18 → success, party logs ROLL3
	const win = mk();
	win.a.InParty = true;
	win.a.hasFeat = (f) => f === Feat.CombatCasting; // HasFeat (Actor.cpp:10442–10451)
	assert.equal(win.a.concentrationCheck(), true);
	assert.deepEqual(win.calls[0], [ieStrRef.ROLL3, GUIColors.LIGHTGREY, win.a, 15, 18, 4]);
	// no spell loaded → pass
	const nospl = mk({ getSpell: () => null });
	assert.equal(nospl.a.concentrationCheck(), true);
});

test("CanCast: concentration failure blocks the cast (Scriptable.cpp:1175–1177)", () => {
	const { actor } = mkCaster({ third: true });
	actor.Modified[IE.IE_SPELLFAILUREMAGE] = 0;
	actor.area = mkArea({ neighbours: [{ Pos: new Point(1, 0) }] });
	actor.luckyRoll = () => 10; // d20 for concentration
	actor.getSkill = () => 0; // 10 + 0 < 18
	assert.equal(actor.canCast("SPWI304"), 0);
});
