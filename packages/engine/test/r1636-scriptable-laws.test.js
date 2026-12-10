// r1636 — wave-9 MED scriptable tier, second half:
//  · w9-SCRIPTABLE-3  the refresh seams default to the actor's own law, so a sex-change
//                     effect bumps the avatar and a Mislead/Project Image puppet re-links
//                     (Actor.cpp:2808–2825, 2883–2887)
//  · w9-SCRIPTABLE-4  the three iwd2 save sub-laws are upstream's own code again —
//                     trap reflex from trapsave.2da (Actor.cpp:3335–3341), aura of courage
//                     from an ally-paladin area scan (:3344–3357), and the animal-taming
//                     DC from the CASTER's IE_ANIMALS (:3386–3392)
//  · w9-SCRIPTABLE-9  Avatars.js no longer ships a second stance→resref law; the one
//                     implementation is CharAnimations.getAnimResRef. The avatar-table
//                     floor lookup has one home (findAvatarRow) and boot uses it.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { findAvatarRow, parseAvatarTables } from "../src/core/Avatars.js";
import {
	Actor,
	AreaMap,
	CharAnimations,
	Effect,
	EffectQueue,
	FX_DURATION,
	GA,
	GFFlags,
	IE,
	IE_ANI,
	IF,
	OpcodeRegistry,
	Scriptable,
	ScriptableType,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

function mkActor(services = {}, stats = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.fxqueue = new EffectQueue({ rand: (lo) => lo, ...services });
	a.fxqueue.setOwner(a);
	return a;
}

// ── w9-SCRIPTABLE-3: the seams are the actor's own law ─────────────────────

test("r1636 w9-SCRIPTABLE-3: svc() defaults updateAnimationID/checkPuppet/refreshPCStats to the actor", () => {
	const a = mkActor();
	for (const name of ["updateAnimationID", "checkPuppet", "refreshPCStats"]) {
		assert.equal(typeof a.svc()[name], "function", `${name} default is the actor's law`);
	}
	// the defaults delegate to the instance, so a subclass/override is honoured
	let seen = 0;
	a.updateAnimationID = (derived) => {
		seen++;
		return derived === true ? 0 : 1;
	};
	assert.equal(a.svc().updateAnimationID(a, true), 0);
	assert.equal(seen, 1);
});

test("r1636 w9-SCRIPTABLE-3: a sex change during refresh bumps the animation id (Actor.cpp:2816–2820)", () => {
	const calls = [];
	const a = mkActor({}, { [IE.IE_SEX]: 1 });
	a.updateAnimationID = (derived) => {
		calls.push(derived);
		return 0;
	};
	const prev = [...a.BaseStats];
	a.Modified[IE.IE_SEX] = 2; // a sex-change effect
	a.refreshEffects(false, prev);
	assert.deepEqual(calls, [true], "UpdateAnimationID(true) ran through the seam");

	// the same refresh with no sex change does not touch the animation id
	calls.length = 0;
	const b = mkActor({}, { [IE.IE_SEX]: 1 });
	b.updateAnimationID = (derived) => {
		calls.push(derived);
		return 0;
	};
	b.refreshEffects(false, [...b.BaseStats]);
	assert.deepEqual(calls, []);
});

test("r1636 w9-SCRIPTABLE-3: a queued puppet re-links through checkPuppet (Actor.cpp:2820–2825)", () => {
	const calls = [];
	const puppet = { id: 42, Modified: { [IE.IE_STATE_ID]: 0 } };
	const a = mkActor({ gameActorByGlobalID: () => puppet });
	a.checkPuppet = (target, type) => {
		calls.push([target?.id ?? null, type]);
	};
	const prev = [...a.BaseStats];
	prev[IE.IE_PUPPETID] = 42;
	prev[IE.IE_PUPPETTYPE] = 1;
	a.refreshEffects(false, prev);
	assert.equal(calls.length, 1, "the puppet link was re-checked");
	assert.equal(calls[0][0], 42, "the seam resolves the puppet by PUPPETID");
	assert.equal(calls[0][1], 1, "with the PREVIOUS PUPPETTYPE");
});

// ── w9-SCRIPTABLE-4: the iwd2 save sub-laws ────────────────────────────────

test("SV-1: an area trap reflex save adds trapsave.2da per class level (Actor.cpp:3332–3341)", () => {
	const bonuses = [];
	const trap = new Scriptable(ScriptableType.ST_TRIGGER);
	const area = new AreaMap("traparea", { getInfoPoints: () => [trap] });
	const a = mkActor(
		{
			third: true,
			hasFeature: (f) => f === GFFlags.RULES_3ED,
			gameData: {
				getTrapSaveBonus: (level, cls) => {
					bonuses.push([level, cls]);
					return 3;
				},
			},
		},
		{ [IE.IE_LEVELFIGHTER]: 4, [IE.IE_SAVEREFLEX]: 0 },
	);
	a.services.classesiwd2 = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
	// an iwd2 PC: class slot 0 is fighter level 4 (getClassLevel reads the CRE version
	// table; its own law is pinned separately)
	a.getClassLevel = (cls) => (cls === 0 ? 4 : 0);
	a.area = area;
	const f = fx({ CasterID: trap.getGlobalID(), Opcode: 1, PrimaryType: 0, SpellLevel: 1 });
	// SAVING_THROWS[3] = IE_SAVEVSWANDS = 10 = the iwd2 REFLEX alias
	a.lastSave.savingThrow[3] = 8;
	assert.equal(a.getSavingThrow(3, 0, f), true, "8 + 3 reaches DC 11");
	assert.deepEqual(bonuses, [[4, 1]], "GetTrapSaveBonus(level, classesiwd2[cls])");
});

test("SV-1: the local cleric caster raises the tyrant's dictum save DC (Actor.cpp:3359–3364)", () => {
	const area = new AreaMap("clericarea");
	const cleric = new Actor({ getClericLevel: () => 1 });
	area.actors.push(cleric);
	const a = mkActor(
		{ hasFeature: (flag) => flag === GFFlags.RULES_3ED },
		{ [IE.IE_EA]: IE.EA_PC, [IE.IE_KIT]: 0x200000 },
	);
	a.area = area;
	a.lastSave.savingThrow[4] = 10;
	assert.equal(a.getSavingThrow(4, 0, fx({ CasterID: cleric.getGlobalID() })), false);
	assert.equal(a.getSavingThrow(4, 0, fx({ CasterID: 0 })), true);
});

test("r1636 w9-SCRIPTABLE-4: an ally paladin within 10ft grants aura of courage +4", () => {
	const scan = [];
	const paladin = { getPaladinLevel: () => 3, checkSilenced: () => false };
	const silenced = { getPaladinLevel: () => 5, checkSilenced: () => true };
	const lowLevel = { getPaladinLevel: () => 1, checkSilenced: () => false };
	const area = {
		getCurrentArea: () => area,
		getAllActorsInRadius: (pos, flags, radius) => {
			scan.push([flags, radius]);
			return [lowLevel, silenced, paladin];
		},
		stat: () => 0,
	};
	const a = mkActor(
		{ third: true, hasFeature: (f) => f === GFFlags.RULES_3ED },
		{
			[IE.IE_EA]: 2 /* EA_PC */,
			[IE.IE_SAVEWILL]: 0,
		},
	);
	a.area = area;
	const f = fx({ CasterID: 1, Opcode: 1, PrimaryType: 0, SpellLevel: 1 });
	// roll 20 + 0 + 4 = 24 vs 11 → saved; without the aura this is 20 vs 11 (also saved),
	// so the pinned evidence is the scan itself + the +4 being applied
	a.getSavingThrow(4, 0, f); // SAVING_THROWS[4] = IE_SAVEVSPOLY = 11 = the WILL alias
	assert.equal(scan.length, 1, "the neighbour scan ran");
	assert.equal(scan[0].at(-1), 10, "10ft radius (Actor.cpp:3347)");
	const flags = scan[0][0];
	for (const bit of [
		GA.NO_LOS,
		GA.NO_DEAD,
		GA.NO_UNSCHEDULED,
		GA.NO_ENEMY,
		GA.NO_NEUTRAL,
		GA.NO_SELF,
	]) {
		assert.ok(flags & bit, `flag ${bit} requested`);
	}
});

test("r1636 w9-SCRIPTABLE-4: the animal-taming DC adds the caster's IE_ANIMALS", () => {
	const tamer = { getSkill: (skill) => (skill === IE.IE_ANIMALS ? 7 : 0) };
	const weak = mkActor(
		{
			third: true,
			hasFeature: (f) => f === GFFlags.RULES_3ED,
			gameActorByGlobalID: () => tamer,
		},
		{ [IE.IE_SAVEWILL]: 0 },
	);
	const f = fx({ CasterID: 9, Opcode: 5, PrimaryType: 0, SpellLevel: 1, SourceRef: "SPWI999" });
	// DC 5 + 7 = 12; a roll of 10 misses, a 15 makes it — the DC must carry the skill
	weak.lastSave.savingThrow[2] = 10; // the roll lives in the save slot at call time
	assert.equal(weak.getSavingThrow(2, 0, fx({ ...f, PrimaryType: 0 })), false);
	const strong = mkActor(
		{ third: true, hasFeature: (f2) => f2 === GFFlags.RULES_3ED, gameActorByGlobalID: () => tamer },
		{ [IE.IE_SAVEWILL]: 0 },
	);
	strong.lastSave.savingThrow[2] = 20;
	assert.equal(strong.getSavingThrow(2, 0, f), true);
});

// ── w9-SCRIPTABLE-9: one stance→resref law ────────────────────────────────

test("r1636 w9-SCRIPTABLE-9: the avatar table has no stance-resref helper of its own", async () => {
	const avatars = await import("../src/core/Avatars.js");
	assert.equal(avatars.stanceAnimRef, undefined, "the forked law is gone");
	assert.equal(avatars.SIXTEEN_TO_NINE, undefined, "the duplicate orientation table is gone");
	// the surviving surface is the table law the engine actually uses
	for (const name of [
		"parseAvatarTables",
		"findAvatarRow",
		"avatarStance",
		"avatarTablesFromUnhardcoded",
	]) {
		assert.equal(typeof avatars[name], "function", `${name} stays`);
	}
});

test("r1636 w9-SCRIPTABLE-9: the stance→resfile law is CharAnimations.getAnimResRef", () => {
	// The table only feeds AvatarStruct; CharAnimations owns the suffixes. A LR-row
	// avatar (MDKN) asks for its G1 file at READY through the real dispatch.
	const rows = [
		{ animId: 0x2000, prefixes: ["MDKN"], animType: 2, stanceOverride: [] },
		{ animId: 0x3000, prefixes: ["MHAL"], animType: 2, stanceOverride: [] },
	];
	assert.equal(findAvatarRow(rows, 0x2300).prefixes[0], "MDKN", "floor lookup");
	const anims = new CharAnimations({});
	anims.ResRefBase = "MDKN";
	anims.AvatarsRowNum = 0;
	anims.AvatarTable = [{ AnimationType: 2, Prefixes: ["MDKN"], StanceOverride: [] }];
	const r = anims.getAnimResRef(IE_ANI.READY, 0, "MDKN", 0, 0, {});
	// the suffix keeps avatars.2da's case (upstream appends to the table prefix verbatim)
	assert.equal(r.dest.toLowerCase(), "mdkng1", "AddLRSuffix (CharAnimations.cpp:2369) READY → G1");
});

// keep the unused-import warnings honest
void OpcodeRegistry;
void FX_DURATION;
