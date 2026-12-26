// r1560 — verify UseItem (Actor.cpp:9819–9922) and UseItemPoint (:9488–9537) in Actor.js
// against upstream. UseItem: non-actor target → UseItemPoint(slot, header, target->Pos);
// Immobile → false; AuraPolluted unless UI_NOAURA; missing slot item → false; invalid
// item resref → false + the WARNING log (Actor.cpp:9842 — restored per rule 12, the port
// had dropped it); !TryUsingMagicDevice → ChargeItem + unconditional AuraCooldown, false;
// UseCharge == CHG_DAY → false; weapon use (header < 0, !UI_MISS) builds the damage
// effect (ConvertDamageType << 16, FX_TARGET_PRESET, SourceRef/CasterID/VariableName,
// IsVariable = UI_CRITICAL or PST GetCriticalType) + ranged/melee weapon effects
// (melee param2 = 4 for monk fists, PTF_TIMELESS), attackProjectile = pro, Shake = 10 on
// UI_CRITICAL with critHitShake for a party member; UI_FAKE → true without launching;
// otherwise launch immediately at tar->GetGlobalID(). UseItemPoint: same guards, launch
// at the point, invalid-item WARNING at :9507.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { CHG } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	UI_CRITICAL,
	UI_FAKE,
	UI_MISS,
	UI_NOAURA,
	UI_NOCHARGE,
	UI_SILENT,
} from "../src/core/Scriptable/Actor.js";
import { Actor, GameData, IE } from "../src/index.js";

const UI = {
	SILENT: UI_SILENT,
	MISS: UI_MISS,
	CRITICAL: UI_CRITICAL,
	FAKE: UI_FAKE,
	NOAURA: UI_NOAURA,
	NOCHARGE: UI_NOCHARGE,
};

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function mkPro() {
	return {
		SFlags: 2, // PSF_FLYING
		Shake: 0,
		travelData: { flags: 0 },
		casters: [],
		added: [],
		setCaster(...args) {
			this.casters.push(args);
		},
		getEffects() {
			return { addEffect: (e, b) => this.added.push([e, b]) };
		},
	};
}

function mkUser({
	itemResRef = "POTN01",
	itm = null,
	aura = false,
	immobile = false,
	umd = true,
	useCharge = 0,
} = {}) {
	const charges = [];
	const weaponFx = [];
	const created = [];
	const areaPro = [];
	const orientations = [];
	const a = new Actor({
		attackRoundSize: 6,
		gameData: {
			getItem: (ref) => (ref === itemResRef ? itm : null),
			getMiscRule: () => 10, // ITEM_CASTERLEVEL
		},
	});
	const item = itemResRef ? { ItemResRef: itemResRef, Usages: [1, 1, 1] } : null;
	a.inventory = { getSlotItem: () => item, fistsEquipped: () => false };
	a.immobile = () => immobile;
	a.auraPolluted = () => aura;
	a.tryUsingMagicDevice = () => umd;
	a.chargeItem = (...args) => charges.push(args);
	a.resetCommentTime = () => {};
	a.getGlobalID = () => "SRC";
	a.getScriptName = () => "SRC";
	a.getMonkLevel = () => 0;
	a.getCriticalType = () => 7;
	a.convertDamageType = (t) => t;
	a.svc = () => ({ pstflags: false, critHitShake: true });
	a.Pos = { x: 0, y: 0 };
	a.fxqueue = {
		createEffect: (ref, dmg, p2, dur) => {
			const e = { ref, dmg, p2, dur };
			created.push(e);
			return e;
		},
		addWeaponEffects: (effs, ref, p2) => weaponFx.push([ref.name, p2]),
	};
	a.setOrientationFromPoints = (from, to, b) => orientations.push([from, to, b]);
	a.getCurrentArea = () => ({ addProjectile: (...args) => areaPro.push(args) });
	if (!itm && itemResRef) {
		// default: a usable item
	}
	const mkItm = (over = {}) => ({
		useCharge: () => useCharge,
		getProjectile: () => mkPro(),
		getWeaponHeader: (ranged) => ({ DamageType: 2, ProjectileAnimation: 55 }),
		...over,
	});
	return { a, charges, weaponFx, created, areaPro, orientations, mkItm, item };
}

const actorTarget = (over = {}) => ({
	Type: 0,
	Pos: { x: 5, y: 5 },
	getGlobalID: () => "TGT",
	InParty: 0,
	...over,
});

test("r1560: UseItem — non-actor target delegates to UseItemPoint with target->Pos (:9824–9826)", () => {
	const { a } = mkUser();
	const calls = [];
	a.useItemPoint = (...args) => {
		calls.push(args);
		return "POINT";
	};
	const pt = { Type: 1, Pos: { x: 9, y: 9 } };
	assert.equal(a.useItem(3, 0, pt, 0), "POINT");
	assert.deepEqual(calls[0], [3, 0, pt.Pos, 0]);
});

test("r1560: UseItem — immobile and aura-polluted guards, UI_NOAURA bypasses the aura (:9828–9834)", () => {
	const imm = mkUser({ immobile: true });
	assert.equal(imm.a.useItem(3, 0, actorTarget(), 0), false, "Immobile() → false (:9830)");

	const au = mkUser({ aura: true });
	const aitm = au.mkItm();
	au.a.services = { ...au.a.services, gameData: { getItem: () => aitm, getMiscRule: () => 10 } };
	assert.equal(au.a.useItem(3, 0, actorTarget(), 0), false, "AuraPolluted → false (:9833–9834)");
	assert.equal(au.areaPro.length, 0, "aura-polluted: nothing launched");
	assert.equal(
		au.a.useItem(3, 0, actorTarget(), UI.NOAURA),
		true,
		"UI_NOAURA skips the aura check and proceeds",
	);
	assert.equal(au.areaPro.length, 1, "launched despite the aura");
	assert.equal(
		au.a.AuraCooldown,
		0,
		"UI_NOAURA → AuraCooldown untouched on the launch path (:9865–9867)",
	);
});

test("r1560: UseItem — missing slot item → false; invalid resref → false + WARNING log (:9836–9843)", () => {
	const none = mkUser({ itemResRef: null });
	assert.equal(none.a.useItem(3, 0, actorTarget(), 0), false, "GetSlotItem null → false (:9837)");

	const bad = mkUser({ itemResRef: "BOGUS01", itm: null });
	let result;
	const lines = captureLogs(() => {
		result = bad.a.useItem(3, 0, actorTarget(), 0);
	});
	assert.equal(result, false);
	assert.ok(
		lines.some((l) => l.startsWith("WARNING") && l.includes("Invalid quick slot item: BOGUS01!")),
		`upstream WARNING restored (Actor.cpp:9842): ${lines.join(" | ")}`,
	);
});

test("r1560: UseItem — !TryUsingMagicDevice charges the item, sets AuraCooldown unconditionally, returns false (:9845–9849)", () => {
	const u = mkUser({ umd: false });
	const itm = u.mkItm();
	u.a.services = { ...u.a.services, gameData: { getItem: () => itm, getMiscRule: () => 10 } };
	assert.equal(u.a.useItem(3, 2, actorTarget(), UI.SILENT | UI.NOCHARGE), false);
	assert.equal(u.charges[0][0], 3);
	assert.equal(u.charges[0][1], 2);
	assert.equal(u.charges[0][2], u.item);
	assert.equal(u.charges[0][3], itm);
	assert.equal(u.charges[0][4], UI.SILENT, "flags & UI_SILENT");
	assert.equal(u.charges[0][5], false, "!(flags & UI_NOCHARGE)");
	assert.equal(
		u.a.AuraCooldown,
		6,
		"AuraCooldown = attack_round_size (:9848) — NOT gated on UI_NOAURA here",
	);
});

test("r1560: UseItem — UseCharge == CHG_DAY → false before any charge (:9851–9854)", () => {
	const u = mkUser({ useCharge: CHG.DAY });
	u.a.services = { ...u.a.services, gameData: { getItem: () => u.mkItm(), getMiscRule: () => 10 } };
	assert.equal(u.a.useItem(3, 0, actorTarget(), 0), false);
	assert.equal(u.charges.length, 0);
});

test("r1560: UseItem — weapon use (header -1) builds the attack effect and arms attackProjectile (:9862–9905)", () => {
	const u = mkUser();
	const itm = u.mkItm();
	u.a.services = { ...u.a.services, gameData: { getItem: () => itm, getMiscRule: () => 10 } };
	const tar = actorTarget();
	assert.equal(u.a.useItem(3, -1, tar, UI.CRITICAL, 42), true);
	assert.deepEqual(u.charges[0].slice(0, 4), [3, -1, u.item, itm]);
	assert.equal(u.charges[0][4], 0, "flags & UI_SILENT");
	assert.equal(u.charges[0][5], true, "!(flags & UI_NOCHARGE)");
	assert.equal(
		u.a.AuraCooldown,
		6,
		"UI_NOAURA not set → AuraCooldown = attack_round_size (:9865–9867)",
	);
	const pro = u.a.attackProjectile;
	assert.ok(pro, "attackProjectile = pro (:9900)");
	assert.equal(pro.SFlags, 0, "SFlags &= ~PSF_FLYING (:9872)");
	assert.deepEqual(pro.casters[0], ["SRC", 10], "SetCaster(GlobalID, ITEM_CASTERLEVEL) (:9871)");
	// the damage effect
	const fx = u.created[0];
	assert.equal(fx.dmg, 42);
	assert.equal(fx.p2, 2 << 16, "ConvertDamageType(DamageType) << 16 (:9876)");
	assert.equal(fx.dur, 0, "FX_DURATION_INSTANT_LIMITED");
	assert.equal(fx.Target, 2, "FX_TARGET_PRESET");
	assert.equal(fx.Parameter3, 1);
	assert.equal(fx.SourceType, 1);
	assert.equal(fx.SourceRef, "POTN01");
	assert.equal(fx.CasterID, "SRC");
	assert.equal(fx.VariableName, "SRC");
	assert.equal(
		fx.IsVariable,
		UI.CRITICAL,
		"non-PST: IsVariable = flags & UI_CRITICAL (:9886–9888)",
	);
	assert.deepEqual(pro.added[0][0], fx);
	assert.equal(pro.added[0][1], true);
	// melee: SetMeleeEffect param2 0 (no fists), PTF_TIMELESS set
	assert.deepEqual(u.weaponFx, [["SetMeleeEffect", 0]]);
	assert.ok(pro.travelData.flags & 0x4000, "PTF_TIMELESS for melee (:9896)");
	// critical + critHitShake + target not in party, self not in party → no shake
	assert.equal(pro.Shake, 0, "pm false → no Shake (:9903–9905)");
	assert.equal(u.areaPro.length, 0, "weapon use does not launch immediately");
});

test("r1560: UseItem — monk fists melee param2 = 4; ranged header -2 uses SetRangedEffect, no timestop; party critical shakes (:9890–9905)", () => {
	const u = mkUser();
	const itm = u.mkItm();
	u.a.inventory.fistsEquipped = () => true;
	u.a.getMonkLevel = () => 9;
	u.a.InParty = 1;
	u.a.services = { ...u.a.services, gameData: { getItem: () => itm, getMiscRule: () => 10 } };
	assert.equal(u.a.useItem(3, -1, actorTarget(), UI.CRITICAL), true);
	assert.deepEqual(u.weaponFx, [["SetMeleeEffect", 4]], "fists + monk level → param2 4 (:9893)");
	assert.equal(
		u.a.attackProjectile.Shake,
		10,
		"UI_CRITICAL && critHitShake && InParty → Shake = 10 (:9904)",
	);

	const r = mkUser();
	const ritm = r.mkItm();
	r.a.services = { ...r.a.services, gameData: { getItem: () => ritm, getMiscRule: () => 10 } };
	assert.equal(r.a.useItem(3, -2, actorTarget(), 0), true, "header -2 = ranged");
	assert.deepEqual(r.weaponFx, [["SetRangedEffect", undefined]], "ranged → fx_ranged_ref (:9890)");
	assert.ok(!(r.a.attackProjectile.travelData.flags & 0x4000), "no PTF_TIMELESS for ranged");
});

test("r1560: UseItem — UI_FAKE returns true without arming the projectile; non-weapon launches at the target (:9874, :9907–9911)", () => {
	const f = mkUser();
	f.a.services = { ...f.a.services, gameData: { getItem: () => f.mkItm(), getMiscRule: () => 10 } };
	assert.equal(f.a.useItem(3, 0, actorTarget(), UI.FAKE), true, "UI_FAKE → true (:9873–9874)");
	assert.equal(f.a.attackProjectile, null, "no attackProjectile armed");
	assert.equal(f.areaPro.length, 0);

	const n = mkUser();
	n.a.services = { ...n.a.services, gameData: { getItem: () => n.mkItm(), getMiscRule: () => 10 } };
	const tar = actorTarget();
	assert.equal(n.a.useItem(3, 0, tar, 0), true, "header >= 0 → launch now (:9907–9911)");
	assert.deepEqual(
		n.orientations[0],
		[n.a.Pos, tar.Pos, false],
		"SetOrientation(Pos, target->Pos, false)",
	);
	assert.deepEqual(
		n.areaPro[0],
		[n.areaPro[0][0], n.a.Pos, "TGT", false],
		"AddProjectile(pro, Pos, tar->GetGlobalID(), false)",
	);
	assert.equal(n.areaPro[0][0].SFlags, 0);
});

test("r1560: UseItemPoint — guards, immediate launch at the point, invalid-item WARNING (:9488–9537)", () => {
	const u = mkUser({ aura: true });
	u.a.services = { ...u.a.services, gameData: { getItem: () => u.mkItm(), getMiscRule: () => 10 } };
	assert.equal(
		u.a.useItemPoint(3, 0, { x: 7, y: 8 }, 0),
		false,
		"AuraPolluted → false (:9499–9500)",
	);

	const p = mkUser();
	const pitm = p.mkItm();
	p.a.services = { ...p.a.services, gameData: { getItem: () => pitm, getMiscRule: () => 10 } };
	const pt = { x: 7, y: 8 };
	assert.equal(p.a.useItemPoint(3, 0, pt, 0), true);
	assert.deepEqual(p.orientations[0], [p.a.Pos, pt, false]);
	assert.deepEqual(
		p.areaPro[0].slice(1),
		[p.a.Pos, pt],
		"AddProjectile(pro, Pos, target-point) — no global id (:9533)",
	);

	const bad = mkUser({ itemResRef: "BOGUS02", itm: null });
	let result;
	const lines = captureLogs(() => {
		result = bad.a.useItemPoint(3, 0, pt, 0);
	});
	assert.equal(result, false);
	assert.ok(
		lines.some((l) => l.includes("Invalid quick slot item: BOGUS02!")),
		"WARNING restored (Actor.cpp:9507)",
	);
});

test("AUI-1: both activation paths release the item before Use Magic Device (Actor.cpp:9504–9514,9842–9853)", () => {
	const fixture = mkUser();
	const item = fixture.mkItm();
	const gameData = new GameData();
	gameData.ItemCache.setAt("POTN01", item);
	fixture.a.services.gameData = gameData;
	const counts = [];
	fixture.a.tryUsingMagicDevice = () => {
		counts.push(gameData.ItemCache.refCount("POTN01"));
		return false;
	};

	assert.equal(fixture.a.useItem(0, 0, actorTarget(), UI.SILENT), false);
	assert.equal(fixture.a.useItemPoint(0, 0, { x: 5, y: 5 }, UI.SILENT), false);
	assert.equal(fixture.charges.length, 2, "the failed attempts still spend charges");
	assert.deepEqual(counts, [1, 1]);
	assert.equal(gameData.ItemCache.refCount("POTN01"), 1);
});
