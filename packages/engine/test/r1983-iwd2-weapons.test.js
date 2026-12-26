// SPDX-License-Identifier: GPL-2.0-or-later
// r1983 — iwd2/GUIREC.py:490–808: the weapons page (CascadeToHit, ToHitOfHand, WeaponOfHand,
// DisplayWeapons), plus the FA-3 pin: the combat report's damage dict carries `NumDice`.

import assert from "node:assert/strict";
import test from "node:test";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { getCombatDetailsReport } from "../src/core/CombatDetails.js";
import {
	cascadeToHit,
	displayWeapons,
	pythonTitleCase,
	toHitOfHand,
	weaponOfHand,
} from "../src/GUIScripts/iwd2/GUIREC.js";
import { FEAT } from "../src/includes/ie_feats.js";
import { EXTRASETTINGS, PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

/** Collect the engine's log lines while `fn` runs (rule 12: refusals must be visible). */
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
	setMainLogLevel(LogLevel.INTERNAL); // the chattiest gate: capture every level
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

/* ---------------------------------------------------------------- fixtures */

/** The strrefs the page prints, so an assertion reads like the record sheet does. */
const STR = {
	733: "OffHand",
	734: "MainHand",
	9457: "Attack Roll Modifiers",
	9458: "Number of Attacks",
	31353: "Base",
	32560: "Weapon",
	32561: "Proficiency",
	33547: "Ability",
	33548: "Other",
	33553: "Armor Class",
	11766: "Armor Class Modifiers",
	11767: "Missile",
	11768: "Slashing",
	11769: "Piercing",
	11770: "Bludgeoning",
	11997: "Armor",
	6347: "Shield",
	33551: "Deflection",
	33552: "Generic",
	1151: "Dexterity",
	39431: "Monk Wisdom Bonus: [number] to AC",
	1145: "Strength",
	39518: "Damage",
	39816: "Armor Penalty",
	39822: "Shield Penalty",
	39817: "Power Attack",
	41119: "Weapon Statistics",
	41120: "Damage Potential",
	41121: "Unidentified - Details Unknown",
	41122: "Critical Hit",
	41123: "Ranged",
	41390: "Casting Failure",
	41391: "Arcane Spell Failure",
	41408: "Launcher",
	17379: "Saving Throws",
	17380: "Fortitude",
	17381: "Reflex",
	17382: "Will",
	36352: "Armored Arcana",
	// item names, as GetItem's ItemName / ItemNameIdentified strrefs resolve
	400: "Long Sword",
	401: "Long Sword +1",
	500: "Long Bow",
	501: "Long Bow +1",
	600: "Arrow",
	601: "Arrow +1",
	700: "Crushing",
};

const strings = (ref) => STR[ref] ?? `#${ref}`;

/** An append-only stand-in for the record's text area (GUIREC.py's `RecordsTextArea`). */
function area() {
	return {
		text: "",
		appendText(chunk) {
			this.text += chunk;
		},
	};
}

/**
 * The GemRB facade the page uses. `stats` is keyed by stat id, `combat` by hand (0/1), and the
 * slot table is `{ [slot]: CREItem }` with the items themselves keyed by resref.
 */
function fakeSvc({
	stats = {},
	combat = {},
	slotItems = {},
	items = {},
	dual = false,
	ammo = -1,
	spellFailure = { Total: 0, Armor: 0, Shield: 0 },
	feats = {},
} = {}) {
	const pc = { Tag: "PC" };
	const tokens = {};
	const svc = {
		// the real binding (GUIScript.cpp:1381–1397), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		pc,
		tokens,
		GetString: (ref) => strings(ref),
		getPlayerStat: (_actor, stat) => stats[stat] ?? 0,
		GetCombatDetails: (_actor, hand) => combat[hand] ?? combat[0] ?? {},
		IsDualWielding: () => dual,
		GetSlotItem: (_actor, slot) => slotItems[slot] ?? null,
		getItem: (ref) => items[ref] ?? null,
		GetEquippedAmmunition: () => ammo,
		SetToken: (name, value) => {
			tokens[name] = value;
		},
		GetSpellFailure: () => spellFailure,
		HasFeat: (_actor, feat) => feats[feat] ?? 0,
		GameGetSelectedPCSingle: () => pc,
	};
	return svc;
}

/** A GetCombatDetails report (GUIScript.cpp:12118–12178) with every modifier at zero. */
function report(over = {}) {
	return {
		Slot: 2,
		Flags: 0,
		APR: 4,
		CriticalRange: 19,
		CriticalMultiplier: 2,
		ProfDmgBon: 0,
		LauncherDmgBon: 0,
		WeaponStrBonus: 0,
		HitHeaderNumDice: 2,
		HitHeaderDiceSides: 6,
		HitHeaderDiceBonus: 0,
		AC: {
			Total: 5,
			Natural: 5,
			Armor: 0,
			Shield: 0,
			Deflection: 0,
			Generic: 0,
			Dexterity: 0,
			Wisdom: 0,
		},
		ToHitStats: {
			Total: 15,
			Base: 12,
			Armor: 0,
			Shield: 0,
			Proficiency: 0,
			Generic: 0,
			Ability: 0,
			Weapon: 0,
		},
		DamageOpcodes: [],
		...over,
	};
}

/* ------------------------------------------------------------ CascadeToHit */

test("GUIREC.py:490–507 — CascadeToHit drops the attacks that fall to zero or below", () => {
	const svc = fakeSvc();
	// 15/10/5 for three attacks
	assert.equal(cascadeToHit(svc, 15, { Wisdom: 0 }, 3, 2), "+15/+10/+5");
	// 3 - 5 < 0, so a low base with four attacks still shows only one
	assert.equal(cascadeToHit(svc, 3, { Wisdom: 0 }, 4, 2), "+3");
	// a negative total keeps upstream's leading entry (PlusMinusStat of a negative)
	assert.equal(cascadeToHit(svc, -2, { Wisdom: 0 }, 1, 2), "-2");
	// apr 0 (an engine APR of 0-1) prints just the total, exactly like range(1, 0)
	assert.equal(cascadeToHit(svc, 15, { Wisdom: 0 }, 0, 2), "+15");
});

test("GUIREC.py:492–493 — an unarmed monk (Wisdom AC, fist slot 10) loses three per attack", () => {
	const svc = fakeSvc();
	assert.equal(cascadeToHit(svc, 12, { Wisdom: 4 }, 3, 10), "+12/+9/+6");
	// the same numbers on a normal slot step by five (12, 7, 2 — all still positive)
	assert.equal(cascadeToHit(svc, 12, { Wisdom: 4 }, 3, 2), "+12/+7/+2");
	// the Wisdom bonus only matters with the fist slot: a zero Wisdom keeps the five step
	assert.equal(cascadeToHit(svc, 13, { Wisdom: 0 }, 3, 10), "+13/+8/+3");
	assert.equal(cascadeToHit(svc, 12, { Wisdom: 0 }, 3, 10), "+12/+7/+2");
});

test("GUIREC.py:501–504 — rapid shot moves the extra attack to the max base", () => {
	const rapid = { [EXTRASETTINGS + 7]: 1 };
	const svc = fakeSvc({ stats: rapid });
	// ranged style (flags & 15 == 2) + the rapid-shot stat: +15/+10/+5 → +15/+15/+10
	assert.equal(cascadeToHit(svc, 15, { Wisdom: 0 }, 3, 2, 2), "+15/+15/+10");
	// the stat alone is not enough: a melee style (flags 0) keeps the plain cascade
	assert.equal(cascadeToHit(svc, 15, { Wisdom: 0 }, 3, 2, 0), "+15/+10/+5");
	// and the style alone is not enough either
	const noFeat = fakeSvc();
	assert.equal(cascadeToHit(noFeat, 15, { Wisdom: 0 }, 3, 2, 2), "+15/+10/+5");
	// a one-attack cascade rotates onto itself (insert + pop of the same head)
	assert.equal(cascadeToHit(svc, 15, { Wisdom: 0 }, 1, 2, 2), "+15");
});

/* -------------------------------------------------------------- ToHitOfHand */

test("GUIREC.py:508–545 — the main hand halves the APR and prints each non-zero modifier", () => {
	const svc = fakeSvc();
	const a = area();
	const cd = report({
		ToHitStats: {
			Total: 15,
			Base: 12,
			Armor: -2,
			Shield: -1,
			Proficiency: 1,
			Generic: 2,
			Ability: 3,
			Weapon: 4,
		},
	});
	toHitOfHand(svc, cd, false, 0, a);
	assert.equal(
		a.text,
		"[p]MainHand: +15/+10[/p]" +
			"   [p]Base: +12/+7[/p]" +
			"   [p]Weapon: +4[/p]" +
			"   [p]Proficiency: +1[/p]" +
			"   [p]Armor Penalty: -2[/p]" +
			"   [p]Shield Penalty: -1[/p]" +
			"   [p]Ability: +3[/p]" +
			"   [p]Other: +2[/p]" +
			"\n",
		"indented rows in upstream's order, each closed by a newline",
	);
});

test("GUIREC.py:514–521 — a dual wielder's main hand loses the off-hand attack; the off hand shows one", () => {
	const svc = fakeSvc();
	const cd = report({ APR: 4 });
	const main = area();
	// apr = APR//2 - 1 = 1 → a single value, not a cascade
	toHitOfHand(svc, cd, true, 0, main);
	assert.match(main.text, /\[p\]MainHand: \+15\[\/p\]/);

	const off = area();
	const offCd = report({ Slot: 11, ToHitStats: { ...report().ToHitStats, Total: 9, Base: 7 } });
	toHitOfHand(svc, offCd, true, 1, off);
	assert.match(off.text, /\[p\]OffHand: \+9\[\/p\]/, "the off hand always has exactly one attack");
	assert.match(
		off.text,
		/\[p\]Base: \+7\[\/p\]/,
		"the off hand's base keeps the same single value",
	);
});

test("GUIREC.py:527–544 — zero modifiers print no row at all", () => {
	const svc = fakeSvc();
	const a = area();
	toHitOfHand(svc, report(), false, 0, a);
	assert.equal(a.text, "[p]MainHand: +15/+10[/p]   [p]Base: +12/+7[/p]\n");
});

/* ------------------------------------------------------------- WeaponOfHand */

test("GUIREC.py:556–668 — WeaponOfHand prints the weapon, its damage rows and the potential", () => {
	const item = { ItemName: 400, ItemNameIdentified: 401 };
	const svc = fakeSvc({
		slotItems: { 2: { ItemResRef: "SW1H01", Flags: 1 } },
		items: { SW1H01: item },
	});
	const a = area();
	const cd = report({
		HitHeaderDiceBonus: 1,
		WeaponStrBonus: 3,
		ProfDmgBon: 2,
		DamageOpcodes: [{ TypeName: "fire", NumDice: 1, DiceSides: 6, DiceBonus: 0, Chance: 100 }],
	});
	weaponOfHand(svc, svc.pc, cd, false, 0, a);
	// the identified name, the dice, the opcode row (title-cased, no chance at 100 %)
	assert.ok(a.text.startsWith("[p]MainHand - Long Sword +1[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Damage: 2d6+1[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Fire: +1d6[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Strength: +3[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Proficiency: +2[/p]"), a.text);
	// wmin = 2+1+3+2+0+(1+0) = 9, wmax = 2*6+1+3+2+0+(1*6+0) = 24
	assert.ok(a.text.includes("   [p]Damage Potential: 9-24[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Critical Hit: 19-20 / x2[/p]"), a.text);
	// a main hand that is not dual wielding prints no trailing newline (:666–667)
	assert.ok(a.text.endsWith("[/p]"), a.text);
});

test("GUIREC.py:611–620 — a chance below 100 % prints in brackets and leaves the minimum alone", () => {
	const svc = fakeSvc({
		slotItems: { 2: { ItemResRef: "SW1H01", Flags: 1 } },
		items: { SW1H01: { ItemName: 400, ItemNameIdentified: 401 } },
	});
	const a = area();
	const cd = report({
		DamageOpcodes: [{ TypeName: "cold", NumDice: 0, DiceSides: 0, DiceBonus: 2, Chance: 50 }],
	});
	weaponOfHand(svc, svc.pc, cd, false, 0, a);
	assert.ok(a.text.includes("   [p]Cold: +2 (50%)[/p]"), a.text);
	// ddice 0 → no dice part; dosmin is not touched, dosmax adds the flat bonus
	// wmin = 2+0+0+0+0+0 = 2, wmax = 2*6+0+…+(0*0+2) = 14
	assert.ok(a.text.includes("   [p]Damage Potential: 2-14[/p]"), a.text);
});

test("GUIREC.py:585–590 — an unidentified item gets its unknown name and no statistics", () => {
	const svc = fakeSvc({
		slotItems: { 2: { ItemResRef: "SW1H01", Flags: 0 } },
		items: { SW1H01: { ItemName: 400, ItemNameIdentified: 401 } },
	});
	const a = area();
	const cd = report({ DamageOpcodes: [] });
	weaponOfHand(svc, svc.pc, cd, false, 0, a);
	// the unidentified name (400), the "Details Unknown" row and nothing else
	assert.equal(a.text, "[p]MainHand - Long Sword[/p]   [p]Unidentified - Details Unknown[/p]");
});

test("GUIREC.py:564–583 — a ranged main hand shows the ammunition instead of the launcher", () => {
	const svc = fakeSvc({
		slotItems: {
			2: { ItemResRef: "BOW01", Flags: 1 },
			5: { ItemResRef: "ARRW01", Flags: 1 },
		},
		items: {
			BOW01: { ItemName: 500, ItemNameIdentified: 501 },
			ARRW01: { ItemName: 600, ItemNameIdentified: 601 },
		},
		ammo: 5,
	});
	const a = area();
	// flags & 15 == 2 is the ranged weapon style
	const cd = report({ Flags: 2, DamageOpcodes: [], HitHeaderDiceSides: 6 });
	weaponOfHand(svc, svc.pc, cd, false, 0, a);
	assert.ok(a.text.startsWith("[p]Ranged - Arrow +1[/p]"), a.text);

	// the off hand never looks for ammunition (only the main hand can be ranged)
	const off = area();
	weaponOfHand(svc, svc.pc, report({ Slot: 2, Flags: 2, DamageOpcodes: [] }), true, 1, off);
	assert.ok(off.text.startsWith("[p]OffHand - Long Bow +1[/p]"), off.text);
});

test("GUIREC.py:558–561 — a hand with no slot item is logged with its slot number", () => {
	const svc = fakeSvc();
	const lines = captureLogs(() => {
		const a = area();
		weaponOfHand(svc, svc.pc, report({ Slot: 7 }), false, 0, a);
		assert.equal(a.text, "", "nothing is appended for a hand without an item");
	});
	assert.match(
		lines.join("\n"),
		/WeaponOfHand: no slot item at slot 7/,
		`rule 12: the refusal names the slot — got ${JSON.stringify(lines)}`,
	);
});

/* ------------------------------------------------------------- DisplayWeapons */

test("GUIREC.py:669–699 — the attack section covers both hands and the attack count", () => {
	const svc = fakeSvc({
		dual: true,
		combat: {
			0: report({ APR: 4 }),
			1: report({ Slot: 11, ToHitStats: { ...report().ToHitStats, Total: 9, Base: 7 } }),
		},
	});
	const a = area();
	displayWeapons(svc, svc.pc, a);
	assert.ok(a.text.startsWith("[color=ffff00]Attack Roll Modifiers[/color]\n"), a.text);
	assert.ok(a.text.includes("[p]MainHand: +15[/p]"), "dual-wielded main hand = APR//2-1 attacks");
	assert.ok(a.text.includes("[p]OffHand: +9[/p]"), "the off hand gets its own chain");
	// APR 4 → 4//2-1 = 1, displayed as 1+1
	assert.ok(a.text.includes("[p]Number of Attacks: 1+1[/p]"), a.text);
});

test("GUIREC.py:691–698 — a single wielder shows the plain half-APR", () => {
	const svc = fakeSvc({ combat: { 0: report({ APR: 5 }) } });
	const a = area();
	displayWeapons(svc, svc.pc, a);
	assert.ok(a.text.includes("[p]Number of Attacks: 2[/p]"), a.text);
});

test("GUIREC.py:700–730 — the AC block prints its components and the monk Wisdom token", () => {
	const svc = fakeSvc({
		stats: { [IE.IE_ARMORCLASS]: 3 },
		combat: {
			0: report({
				AC: {
					Total: 3,
					Natural: 10,
					Armor: -2,
					Shield: -1,
					Deflection: -3,
					Generic: 1,
					Dexterity: -4,
					Wisdom: 2,
				},
			}),
		},
	});
	const a = area();
	displayWeapons(svc, svc.pc, a);
	assert.ok(a.text.includes("[color=ffff00]Armor Class[/color]\n[p]Armor Class: 3[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Base: 10[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Armor: -2[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Shield: -1[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Deflection: -3[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Generic: +1[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Dexterity: -4[/p]"), a.text);
	assert.ok(a.text.includes("Monk Wisdom Bonus: [number] to AC"), a.text);
	assert.equal(svc.tokens.number, "+2", "the Wisdom bonus lands in the [number] token");
});

test("GUIREC.py:731–784 — the class modifiers and arcane failure blocks appear only when they apply", () => {
	const quiet = fakeSvc({ combat: { 0: report() } });
	const quietArea = area();
	displayWeapons(quiet, quiet.pc, quietArea);
	assert.equal(
		quietArea.text.includes("Armor Class Modifiers"),
		false,
		"all four modifiers are zero",
	);
	assert.equal(quietArea.text.includes("Arcane Spell Failure"), false, "no casting class");

	const svc = fakeSvc({
		stats: {
			[IE.IE_ARMORCLASS]: 2,
			[IE.IE_ACMISSILEMOD]: -1,
			[IE.IE_ACSLASHINGMOD]: 0,
			[IE.IE_ACPIERCINGMOD]: 2,
			[IE.IE_ACCRUSHINGMOD]: 0,
			[IE.IE_LEVELMAGE]: 5,
		},
		combat: { 0: report() },
		// total 25 from 5 armour + 5 shield = 10, minus 5 armored arcana eaten into misc
		spellFailure: { Total: 25, Armor: 1, Shield: 1 },
		// GUIREC.py:765 asks `HasFeat(pc, FEAT_ARMORED_ARCANA)` — the *feat index* (ie_feats.h:4),
		// not the stat id `IE_FEAT_ARMORED_ARCANA` (102), which HasFeat reads as a row and
		// answers −1 for (found-issues PST-SAVE-1).
		feats: { [FEAT.FEAT_ARMORED_ARCANA]: 1 },
	});
	const a = area();
	displayWeapons(svc, svc.pc, a);
	assert.ok(a.text.includes("[color=ffff00]Armor Class Modifiers[/color]\n"), a.text);
	assert.ok(a.text.includes("   [p]Missile: -1[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Piercing: +2[/p]"), a.text);
	assert.equal(a.text.includes("Slashing"), false, "zero rows stay silent");
	assert.ok(a.text.includes("[color=ffff00]Arcane Spell Failure[/color]\n"), a.text);
	assert.ok(a.text.includes("[p]Casting Failure: 25%[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Armor Penalty: +5%[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Shield Penalty: +5%[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Armored Arcana: -5%[/p]"), a.text);
	// other = (5+5) - 5 = 5 → total - other = 20
	assert.ok(a.text.includes("   [p]Other: +20%[/p]"), a.text);
});

test("GUIREC.py:759–784 — a negative casting failure prints 0 % and the misc row falls back", () => {
	const svc = fakeSvc({
		stats: { [IE.IE_LEVELSORCERER]: 1 },
		combat: { 0: report() },
		// -3 total, no armour/shield penalties: other < 0 → other = total
		spellFailure: { Total: -3, Armor: 0, Shield: 0 },
	});
	const a = area();
	displayWeapons(svc, svc.pc, a);
	assert.ok(a.text.includes("[p]Casting Failure: 0%[/p]"), a.text);
	assert.ok(a.text.includes("   [p]Other: -3%[/p]"), a.text);
	assert.equal(a.text.includes("Armor Penalty"), false, "no armour penalty rows at zero");
});

test("GUIREC.py:699–704 — a missing report still prints the AC heading and the saving throws", () => {
	const svc = fakeSvc({ combat: { 0: {} }, stats: { [IE.IE_ARMORCLASS]: 7 } });
	const a = area();
	displayWeapons(svc, svc.pc, a);
	assert.ok(a.text.includes("[color=ffff00]Armor Class[/color]\n[p]Armor Class: 7[/p]"), a.text);
	assert.ok(a.text.includes("Weapon Statistics"), "the weapon section heading always prints");
	assert.ok(a.text.includes("Saving Throws"), a.text);
	assert.equal(a.text.includes("Damage Potential"), false, "no weapon rows without a report");
});

test("GUIREC.py:786–799 — the weapon statistics section closes with the saving throws", () => {
	const svc = fakeSvc({
		slotItems: { 2: { ItemResRef: "SW1H01", Flags: 1 } },
		items: { SW1H01: { ItemName: 400, ItemNameIdentified: 401 } },
		combat: { 0: report() },
	});
	const a = area();
	displayWeapons(svc, svc.pc, a);
	const weapons = a.text.indexOf("[color=ffff00]Weapon Statistics[/color]");
	const saves = a.text.indexOf("Saving Throws");
	assert.ok(weapons >= 0 && saves > weapons, "the saving throws come after the weapon block");
	assert.ok(a.text.includes("[p]Damage Potential: 2-12[/p]"), a.text);
});

/* ------------------------------------------------------------------- misc */

test("GUIREC.py:629 — `str.title()` title-cases the damage type name", () => {
	assert.equal(pythonTitleCase("fire"), "Fire");
	assert.equal(pythonTitleCase("magic fire"), "Magic Fire");
	assert.equal(pythonTitleCase("ACID"), "Acid");
	assert.equal(pythonTitleCase(""), "");
});

/* ------------------------------------------------------- FA-3 regression pin */

test("FA-3: the combat report's damage dict carries NumDice, not the C++ field name", () => {
	// GUIScript.cpp:12170–12178 builds the dict; Item.cpp:279–289 owns the `DiceThrown` field.
	const item = new Item();
	const header = { DiceThrown: 1, DiceSides: 6, DamageBonus: 0, features: [] };
	item.extHeaders = [header];
	item.ItemName = 500;
	item.ItemNameIdentified = 501;
	// an fx_damage effect on the header, so the tuple is not empty
	const damageFx = {
		Opcode: 12,
		DiceThrown: 1,
		DiceSides: 6,
		Parameter1: 2,
		Parameter2: 2 << 16,
		ProbabilityRangeMin: 0,
		ProbabilityRangeMax: 100,
	};
	header.features = [damageFx];

	const actor = {
		getStat: () => 0,
		getName: () => "Tester",
		weaponInfo: [{ slot: 2, wflags: 0, extHeader: header, item }],
		getCombatDetails: () => ({ ok: true, damageBonus: 0, speed: 0, criticalBonus: 0, style: 0 }),
		getNumberOfAttacks: () => 2,
		weaponDamageBonus: () => 0,
		isDualWielding: () => false,
		services: {
			resolveEffect: () => 12,
			damageInfo: () => new Map([[2, { strref: 700 }]]),
			getString: (ref) => strings(ref),
		},
		AC: {
			GetTotal: () => 5,
			GetNatural: () => 5,
			GetArmorBonus: () => 0,
			GetShieldBonus: () => 0,
			GetDeflectionBonus: () => 0,
			GetGenericBonus: () => 0,
			GetDexterityBonus: () => 0,
			GetWisdomBonus: () => 0,
		},
		ToHit: {
			GetTotal: () => 15,
			GetBase: () => 12,
			GetArmorBonus: () => 0,
			GetShieldBonus: () => 0,
			GetProficiencyBonus: () => 0,
			GetGenericBonus: () => 0,
			GetFxBonus: () => 0,
			GetAbilityBonus: () => 0,
			GetWeaponBonus: () => 0,
		},
	};
	const report1 = getCombatDetailsReport(actor, 0);
	assert.equal(report1.DamageOpcodes.length, 1);
	const dos = report1.DamageOpcodes[0];
	assert.equal(dos.NumDice, 1, "the dict key the scripts read (GUIScript.cpp:12176)");
	assert.equal(dos.DiceSides, 6);
	assert.equal(dos.DiceBonus, 2);
	assert.equal(dos.Chance, 100);
	assert.equal("DiceThrown" in dos, false, "the C++ struct field name never leaks into the dict");
});
