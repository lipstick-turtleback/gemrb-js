// r1334 pins: the remaining Actor.cpp statics that were read as never-wired services are
// now module state (Actor.cpp:72–207, 4785–4786) filled by boot's InitActorTables passes,
// and the constant reads are inlined (ieStrRef/EXTSTATE/VOODOO/ModalFeat/DL_*/IE_ANI_PST_START).
// See decisions.md r1334; unsupplied-service report 52 -> 19 (all legit host seams).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE_SPL } from "@gemrb-js/formats/core/Spell.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	Actor,
	applyDamageTable,
	applyHitSounds,
	babClassMap,
	booksiwd2,
	csound,
	damageBlendFlags,
	damageGradients,
	damageMainResources,
	damageSparks,
	featMax,
	featStats,
	iwd2HitTable,
	raceID2Name,
	skillStatsTable,
	stat2SkillMap,
	Verbal,
	vcMap,
} from "../src/core/Scriptable/Actor.js";
import { ModalFeat } from "../src/core/Scriptable/PCStatStruct.js";
import { IE_IWD2_SPELL_WIZARD } from "../src/core/Spellbook.js";
import { gameProfile } from "../src/games/index.js";
import { DAMAGE } from "../src/includes/damages.js";
import { Feat } from "../src/includes/ie_feats.js";
import { VOODOO_EXISTENCE_DELAY_DEFAULT } from "../src/includes/voodooconst.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
}

// --- damage.2da pass (Actor.cpp:1788–1806) -------------------------------------------

test("applyDamageTable overwrites the damage statics; '*' resets a ResRef (Actor.cpp:1793–1799)", () => {
	const snapshot = [
		[...damageMainResources],
		[...damageSparks],
		[...damageGradients],
		[...damageBlendFlags],
	];
	try {
		const tm = {
			getRowName: (i) => `ROW${i}`,
			queryField: (row, col) => {
				if (row === "ROW4") return "*";
				return col === "MAIN" ? `M${row}` : `S${row}`;
			},
			queryFieldSigned: (row, col) => (col === "GRADIENT" ? 42 : 0),
			queryFieldUnsigned: (row, col) => (col === "BLEND" && row === "ROW1" ? 1 : 0),
		};
		applyDamageTable(tm);
		assert.equal(damageMainResources[0], "MROW0");
		assert.equal(damageMainResources[4], "", "'*' clears the slot (IsStar check)");
		assert.equal(damageSparks[4], "");
		assert.equal(damageGradients[0], 42);
		assert.equal(damageBlendFlags[1], true, "BLEND > 0");
		assert.equal(damageBlendFlags[0], false);
		applyDamageTable(null); // missing table is a no-op (Actor.cpp:1788 `if (tm)`)
		assert.equal(damageMainResources[0], "MROW0");
	} finally {
		damageMainResources.splice(0, damageMainResources.length, ...snapshot[0]);
		damageSparks.splice(0, damageSparks.length, ...snapshot[1]);
		damageGradients.splice(0, damageGradients.length, ...snapshot[2]);
		damageBlendFlags.splice(0, damageBlendFlags.length, ...snapshot[3]);
	}
});

test("HITSOUND-1: a hit sounds as the game says: its table, or the profile of a game without one", () => {
	const played = [];
	const victim = (size = 2, picture = "", animation = 0x6000) => ({
		BaseStats: { [IE.IE_ANIMATION_ID]: animation },
		Modified: { [IE.IE_ARMOR_TYPE]: 0 },
		circleSize: size,
		inventory: { getSlotItem: () => (picture ? { ItemResRef: "ARMOR" } : null) },
		services: {
			gameData: { getItem: () => ({ AnimationType: picture }) },
			hasFeature: () => false,
			playSound: (sound) => played.push(sound),
		},
	});
	const hit = (type, ...who) => {
		played.length = 0;
		Actor.prototype.playHitSound.call(
			who[0]?.services ? who[0] : victim(...who),
			null,
			type,
			false,
		);
		return played.join();
	};
	try {
		const sounds = { FIRE: "FIRE", COLD: "EFF_M46", SLASHING: "HIT_02", ACID: "*" };
		applyHitSounds({ queryField: (word) => sounds[word] ?? "*" }, undefined, (s) => s !== "FIRE");
		assert.equal(hit(DAMAGE.DAMAGE_COLD), "EFF_M46");
		assert.equal(hit(DAMAGE.DAMAGE_FIRE), "", "no game has the sound FIRE");
		assert.equal(hit(DAMAGE.DAMAGE_SLASHING), "HIT_02A", "a blow still tells of the armor");
		applyHitSounds(null, gameProfile({ gameType: "iwd2" }).hitSounds);
		assert.equal(hit(DAMAGE.DAMAGE_FIRE), "MISC_01C");
		assert.equal(hit(DAMAGE.DAMAGE_ACID), "EFF_M47");
		assert.match(hit(DAMAGE.DAMAGE_SLASHING, 2, "4A"), /^H_SL_PT[1-4]$/);
		assert.match(hit(DAMAGE.DAMAGE_PIERCING, 2, "2W"), /^H_PC_MM[1-4]$/, "a robe is no armor");
		assert.match(hit(DAMAGE.DAMAGE_CRUSHING, 2, "", 0x6403), /^H_BL_BN[1-3]$/, "a skeleton");
		assert.match(hit(DAMAGE.DAMAGE_MISSILE, 7), /^H_ML_ML[1-5]$/, "a giant");
		const same = victim(1);
		let last = "";
		for (let i = 0; i < 30; i++) {
			const now = hit(DAMAGE.DAMAGE_SLASHING, same);
			assert.notEqual(now, last, "never the same take twice");
			last = now;
		}
	} finally {
		applyHitSounds(null);
	}
});

test("the game's own dmgtypes.2da decides what a hit shows (DMGTYPES-1)", () => {
	const tables = [damageMainResources, damageSparks, damageGradients, damageBlendFlags];
	const snapshot = tables.map((table) => [...table]);
	try {
		const own = {
			FIRE: { ANIMATION1: "FIREH", ANIMATION2: "*" },
			COLD: { ANIMATION1: "COLDH", ANIMATION2: "COLDL" },
		};
		applyDamageTable(
			{
				getRowName: (i) => `ROW${i}`,
				queryField: (_row, col) => (col === "MAIN" ? "SPFIRIMP" : "SPBURN"),
				queryFieldSigned: () => 19,
				queryFieldUnsigned: () => 1,
			},
			{ queryField: (row, col) => own[row]?.[col] ?? "*" },
		);
		assert.deepEqual(damageMainResources.slice(3, 11), [
			...["SPFIRIMP", "FIREH", "FIREH", "FIREH"],
			...["", "", "", "COLDH"],
		]);
		assert.deepEqual(
			damageSparks.slice(4, 7),
			["", "", ""],
			"no small flames on top of each other",
		);
		assert.deepEqual(damageSparks.slice(10, 13), ["COLDL", "", ""], "what lingers is shown once");
		assert.deepEqual(damageGradients.slice(4, 13), Array(9).fill(-1), "in its own colors");
		assert.equal(damageGradients[3], 19, "blood is not in that table");
	} finally {
		for (const [i, table] of tables.entries()) table.splice(0, table.length, ...snapshot[i]);
	}
});

test("damage statics carry the upstream defaults (Actor.cpp:175–207)", () => {
	assert.equal(damageMainResources[0], "BLOODCR");
	assert.equal(damageMainResources[4], "SPFIRIMP", "fire main");
	assert.equal(damageSparks[7], "SPSPARKS", "electricity sparks");
	assert.equal(damageGradients[0], 19, "BLOOD_GRADIENT");
	assert.equal(damageGradients[10], 71, "ICE_GRADIENT");
	assert.ok(damageBlendFlags.every((f) => f === false));
	assert.equal(DAMAGE.DL_FIRE, 4, "damages.h:36 — spark levels");
	assert.equal(DAMAGE.DL_ELECTRICITY, 7);
	assert.equal(DAMAGE.DL_COLD, 10);
	assert.equal(DAMAGE.DL_ACID, 13);
});

test("playDamageAnimation uses the statics + DL_* spark levels (Actor.cpp:2435–2505)", () => {
	const added = [];
	const ctx = {
		getAnims: () => ({ getBloodColor: () => 0 }),
		svc: () => ({ pstflags: false }),
		fxqueue: { hasEffectWithParam: () => null },
		services: { hasFeature: () => false },
		addAnimation: (res, gradient, height, flags) => added.push([res, gradient, height, flags]),
		playCritDamageAnimation: () => {},
	};
	// fire, level 1 (type 5): sparkType = DL_FIRE = 4, sparks for i in 4..5
	Actor.prototype.playDamageAnimation.call(ctx, 5, true);
	assert.deepEqual(added, [
		["SPFIRIMP", 19, 22, 1], // main resource, FIRE_GRADIENT=19, AA_PLAYONCE only
		["SPBURN", 19, 22, 1],
		["SPBURN", 19, 22, 1],
	]);
	// blood (type 1): no sparks (sparkType 0), main BLOODS
	added.length = 0;
	Actor.prototype.playDamageAnimation.call(ctx, 1, true);
	assert.deepEqual(added, [["BLOODS", 19, 22, 1]]);
	// ANIMLOOK-1: the animation's own file comes before bloodclr.2da
	added.length = 0;
	const jelly = {
		...ctx,
		getAnims: () => ({ getBloodColor: () => 47 }),
		getAnimationFile: () => ({ look: { blood: 51 } }),
	};
	Actor.prototype.playDamageAnimation.call(jelly, 1, true);
	assert.deepEqual(added, [["BLOODS", 51, 22, 1]]);
	// unknown type logs and returns (Actor.cpp:2496–2497)
	added.length = 0;
	const { lines, result } = captureLogs(() =>
		Actor.prototype.playDamageAnimation.call(ctx, 40, true),
	);
	assert.equal(result, undefined);
	assert.equal(added.length, 0);
	assert.ok(
		lines.some((l) => l.includes("Unknown damage animation type")),
		"rule-12 log for the default case",
	);
});

// --- verbal sound statics (Actor.cpp:90, 93, 4785–4786) --------------------------------

test("vcMap defaults to identity; csound drives the bg1/bg2 suffix (Actor.cpp:2153–2169, 9062–9068)", () => {
	assert.equal(vcMap.length, Verbal.count);
	assert.ok(
		vcMap.every((v, i) => v === i),
		"identity remap without vcremap.2da",
	);
	const savedCsound = csound[Verbal.Damage];
	const savedVc = vcMap[Verbal.BattleCry];
	try {
		csound[Verbal.Damage] = "D";
		vcMap[Verbal.BattleCry] = 33;
		const actor = new Actor({});
		actor.PCStats = { SoundSet: "ABCDE" };
		const sound = { ref: "" };
		actor.getVerbalConstantSound(sound, Verbal.Damage, false);
		assert.equal(sound.ref, "ABCDED", "csound[idx] appended to the soundset");
		const sound2 = { ref: "" };
		actor.getVerbalConstantSound(sound2, Verbal.BattleCry, false);
		assert.equal(sound2.ref, "ABCDE33", "VCMap remap, zero-padded (icewind style)");
		const sound3 = { ref: "" };
		actor.getVerbalConstantSound(sound3, Verbal.BattleCry, true);
		assert.equal(sound3.ref, "ABCDE09", "resolved uses the raw index (Verbal.BattleCry = 9)");
	} finally {
		csound[Verbal.Damage] = savedCsound;
		vcMap[Verbal.BattleCry] = savedVc;
	}
});

test("playHitSound: IWD2 H_<dmg>_<armor> fragments from the Actor.cpp:4823–4824 statics", () => {
	const played = [];
	const ctx = {
		BaseStats: new Array(256).fill(0),
		Modified: new Array(256).fill(0),
		Pos: { x: 0, y: 0 },
		services: {
			hasFeature: (f) => f === GFFlags.IWD2_SCRIPTNAME,
			playSound: (ref, pos) => played.push(ref),
		},
	};
	ctx.Modified[IE.IE_ARMOR_TYPE] = 0; // IE_ANI_NO_ARMOR -> armor 5 -> "MM"
	Actor.prototype.playHitSound.call(ctx, null, DAMAGE.DAMAGE_PIERCING, false);
	assert.match(played[0], /^H_PC_MM[123]$/, "H_{dmg_types[0]}_{armor_types[5]}RAND(1,3)");
	// non-IWD2: HIT_0<type><armor letter><suffix>
	played.length = 0;
	ctx.services.hasFeature = () => false;
	Actor.prototype.playHitSound.call(ctx, null, DAMAGE.DAMAGE_PIERCING, true);
	assert.equal(played[0], "HIT_01A1", "type 1 piercing, armor 0 -> 'A', suffix 1");
	// fire is the odd one out: plays FIRE and returns (Actor.cpp:4876–4878)
	played.length = 0;
	Actor.prototype.playHitSound.call(ctx, null, DAMAGE.DAMAGE_FIRE, false);
	assert.deepEqual(played, ["FIRE"]);
});

// --- featreq.2da statics (Actor.cpp:78–79, 1874–1891) ----------------------------------

test("setFeatValue/getFeat use the featStats/featMax statics (Actor.cpp:10087–10105, 10423–10440)", () => {
	const idx = 0;
	const savedStat = featStats[idx];
	const savedMax = featMax[idx];
	try {
		featStats[idx] = IE.IE_STR;
		featMax[idx] = 3;
		const a = new Actor({});
		a.setFeatValue(idx, 5); // clamps to featMax = 3
		assert.equal(a.BaseStats[IE.IE_STR], 3, "value clamped to featMax and stored in the stat");
		assert.equal(a.getFeat(idx), 3, "numeric stat value, not the boolean");
		a.setFeatValue(idx, 0);
		assert.equal(a.getFeat(idx), 0, "NAND path clears the feat");
		assert.equal(a.BaseStats[IE.IE_STR], 0);
		// default max 0 clamps any value to 0 (boolean feat without a stat)
		featStats[idx] = 0;
		featMax[idx] = 0;
		const b = new Actor({});
		b.setFeatValue(idx, 1);
		assert.equal(b.getFeat(idx), 0);
	} finally {
		featStats[idx] = savedStat;
		featMax[idx] = savedMax;
	}
});

// --- skillsta.2da statics (Actor.cpp:72–73, 2168–2190) ----------------------------------

test("getSkill maps stat->skill via stat2skill and reads skillstats rows (Actor.cpp:10465–10494)", () => {
	const savedStats = skillStatsTable.splice(0, skillStatsTable.length);
	const savedMap = { ...stat2SkillMap };
	for (const k of Object.keys(stat2SkillMap)) delete stat2SkillMap[k];
	try {
		skillStatsTable[0] = [IE.IE_DEX, IE.IE_INT, 0];
		stat2SkillMap[IE.IE_DEX] = 0; // j == 0 col registers stat2skill[val] = i
		const a = new Actor({});
		a.BaseStats[IE.IE_DEX] = 12;
		a.Modified[IE.IE_DEX] = 12;
		a.getAbilityBonus = () => 0;
		assert.equal(a.getSkill(IE.IE_DEX, false), 12, "called with a stat -> stat2skill lookup");
		assert.equal(a.getSkill(0, true), 12, "called with a skill id directly");
		assert.equal(a.getSkill(50, true), -1, "out of range -> -1");
	} finally {
		skillStatsTable.splice(0, skillStatsTable.length, ...savedStats);
		for (const k of Object.keys(stat2SkillMap)) delete stat2SkillMap[k];
		Object.assign(stat2SkillMap, savedMap);
	}
});

// --- racetext.2da raceID2Name (Actor.cpp:88, 2279–2286) ---------------------------------

test("getRaceName resolves the race id through the raceID2Name static (Actor.cpp:2689–2696)", () => {
	const saved = raceID2Name[7];
	try {
		raceID2Name[7] = "DWARF";
		const a = new Actor({});
		a.BaseStats[IE.IE_RACE] = 7;
		assert.equal(a.getRaceName(), "DWARF");
		a.BaseStats[IE.IE_RACE] = 99;
		assert.equal(a.getRaceName(), "", "unknown id -> empty string");
	} finally {
		if (saved === undefined) delete raceID2Name[7];
		else raceID2Name[7] = saved;
	}
});

// --- booksiwd2 / levelslotsiwd2 (Actor.cpp:135–137, 160–162) ----------------------------

test("getBookMask uses iwd2LevelStats + booksiwd2 statics (Actor.cpp:11367–11377)", () => {
	assert.equal(booksiwd2[1], IE_IWD2_SPELL_WIZARD, "mage -> wizard book");
	const a = new Actor({});
	a.Modified[IE.IE_LEVELMAGE] = 2;
	assert.equal(a.getBookMask(), 1 << IE_IWD2_SPELL_WIZARD);
	a.Modified[IE.IE_LEVELMAGE] = 0;
	assert.equal(a.getBookMask(), 0);
});

// --- GetIWD2BoonBonus / SetLevelBAB module fns (Actor.cpp:5231–5245, 6717–6728) ---------

test("castingLevelBonus(INNATE) is the IWD2 boon bonus (Actor.cpp:5231–5245)", () => {
	const a = new Actor({});
	a.third = true;
	a.getClericLevel = () => 3;
	a.SpellResRef = "SPIN265";
	assert.equal(a.castingLevelBonus(1, IE_SPL.INNATE), 1, "SPIN263–SPIN271 cleric boon");
	a.SpellResRef = "SPIN272";
	assert.equal(a.castingLevelBonus(1, IE_SPL.INNATE), 0);
	a.SpellResRef = "SPPR101";
	assert.equal(a.castingLevelBonus(1, IE_SPL.INNATE), 0, "not a boon innate");
	a.third = false;
	a.SpellResRef = "SPIN265";
	assert.equal(a.castingLevelBonus(1, IE_SPL.INNATE), 0, "non-3ed games get nothing");
	a.third = true;
	a.getClericLevel = () => 0;
	assert.equal(a.castingLevelBonus(1, IE_SPL.INNATE), 0, "no cleric levels -> no bonus");
});

test("setBaseAPRandAB reads BABClassMap/IWD2HitTable; missing table logs (Actor.cpp:6757–6768)", () => {
	const savedRef = babClassMap[0];
	const savedTable = iwd2HitTable.get("CLSTAB");
	for (const k of Object.keys(babClassMap)) delete babClassMap[k];
	iwd2HitTable.delete("CLSTAB");
	try {
		babClassMap[0] = "CLSTAB";
		iwd2HitTable.set("CLSTAB", [
			{ level: 1, bab: 1, apr: 1 },
			{ level: 2, bab: 2, apr: 1 },
		]);
		const a = new Actor({});
		a.third = true;
		a.getClassLevel = (i) => (i === 0 ? 2 : 0);
		a.Modified[IE.IE_CLASSLEVELSUM] = 2;
		const bases = [];
		a.ToHit = { SetBase: (v) => bases.push(v), SetBABDecrement: () => {} };
		a.bAB2APR = (pBAB) => pBAB * 10;
		const ret = a.setBaseAPRandAB(true);
		assert.deepEqual(bases, [2], "SetLevelBAB(2, ISFIGHTER) = row level 2 bab");
		assert.equal(ret, 20);
		// missing table: rule-12 ERROR log, 0 bab (upstream asserts; release reads garbage)
		for (const k of Object.keys(babClassMap)) delete babClassMap[k];
		const { lines } = captureLogs(() => a.setBaseAPRandAB(true));
		assert.ok(
			lines.some((l) => l.includes("SetLevelBAB") && l.includes("no IWD2 hit table")),
			`error logged, got: ${lines.join(" | ")}`,
		);
	} finally {
		for (const k of Object.keys(babClassMap)) delete babClassMap[k];
		if (savedRef !== undefined) babClassMap[0] = savedRef;
		iwd2HitTable.delete("CLSTAB");
		if (savedTable) iwd2HitTable.set("CLSTAB", savedTable);
	}
});

// --- inlined constants -------------------------------------------------------------------

test("getHit sleep check uses the EXTSTATE_NO_WAKEUP | DOESNT_AWAKEN_ON_DAMAGE mask (Actor.cpp:4167)", () => {
	assert.equal(IE.EXTSTATE_NO_WAKEUP, 0x80000000);
	assert.equal(IE.EXTSTATE_DOESNT_AWAKEN_ON_DAMAGE, 0x08000000);
	const made = [];
	const ctx = {
		InternalFlags: 0,
		Modified: new Array(256).fill(0),
		immobile: () => true,
		hasSpellState: () => false,
		checkSpellDisruption: () => false,
		services: { fxCureSleepRef: "CureSleep" },
		fxqueue: {
			createEffect: (ref) => {
				made.push(ref);
				return null;
			},
		},
	};
	ctx.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP;
	ctx.Modified[IE.IE_EXTSTATE_ID] = IE.EXTSTATE_NO_WAKEUP;
	Actor.prototype.getHit.call(ctx, 5, false);
	assert.equal(made.length, 0, "NO_WAKEUP: no cure-sleep effect, silent return");
	ctx.Modified[IE.IE_EXTSTATE_ID] = 0;
	Actor.prototype.getHit.call(ctx, 5, false);
	assert.deepEqual(made, ["CureSleep"], "awake-able sleep gets fx_cure_sleep_ref");
});

test("voodoo existence delay default is 300 ticks, not 30 (voodooconst.h:38, Actor.cpp:3910)", () => {
	assert.equal(VOODOO_EXISTENCE_DELAY_DEFAULT, 300);
});

test("ModalFeat.POWERATTACK is the ExtraSettings slot 4 used by the damage bonus (PCStatStruct.h)", () => {
	assert.equal(ModalFeat.POWERATTACK, 4);
});
