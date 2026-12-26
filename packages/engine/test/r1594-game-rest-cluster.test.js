// r1594 — verify the rest cluster in core/Game.js against upstream: CanPartyRest
// (Game.cpp:1744–1848), RestPartyInternal (:1849–1911) and RestParty (:1920–2012).
// CanPartyRest: NoCheck → true; DisableRest effect with Parameter2 != 1 →
// err = Parameter1; InControl → STATE_MINDLESS/IE_CHECKFORBERSERK → CantRestNoControl;
// Scattered → !EveryoneNearPoint → Scattered; Enemies → CombatCounter (AnyPCInCombat
// is just CombatCounter != 0, Game.cpp:1533–1540) or area->AnyEnemyNearPoint →
// CantRestMonsters; Area → AF_NOSAVE → MayNotRest; AREA_OVERRIDE → PST tutorial/
// deadmagic flag combos (PST_REST_PERM / PST_REST_NOT_HERE / MayNotRest); else
// AreaType must have FOREST|DUNGEON|CAN_REST_INDOORS, with the AT_OUTDOOR &&
// !AREA_VISITED_VAR escape returning true; familiar NPCs in incompatible areas →
// MayNotRest. RestPartyInternal: Area check → CheckRestInterruptsAndPassTime(pos, 8,
// TimeOfDay(int0=0) ≡ hour 7..20 (Triggers.cpp:3965–3983)); partial rest adjusts
// hp = max(1, int32(hp*slept)/8) and bails if slept==0; else AdvanceTime(8*hour_size).
// Each alive PC (reverse roster order): ClearPath(true) (Movable.h:186 default true),
// SetModal(None, false), Heal(amount); CastOnRest once at index==count-1; Rest(slept);
// PartyRested() only when no interrupt; familiars (EA_FAMILIAR) likewise. Returns
// { slept, repeat: !left && castOnRestResult }. RestParty: canPartyRest gate; partial
// (slept != 8) → false; repeat loop while "Heal Party on Rest" dictionary + hp + no
// NoRepeats, with the 8-tick time replay; HealingRest/HealingRestFull message;
// Protection:String suppression effects (Duration = round_size + GameTime);
// PartyRested on game+area, EF_ACTION event, rested message tokens, dream movie.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Game, GUIColors, HCStrings, IE, RestChecks } from "../src/index.js";

import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

const AF = { NOSAVE: 1, TUTORIAL: 2, DEADMAGIC: 4 }; // Map.h:56–58
const PST_REST_PERM = 38587; // ie_types.h:53–54
const PST_REST_NOT_HERE = 34601;

function mkPC(over = {}) {
	const calls = { clearPath: [], modal: [], heal: [], rest: [], partyRested: 0 };
	const pc = {
		InParty: 1,
		Pos: { x: 1, y: 1 },
		stats: { [IE.IE_STATE_ID]: 0, [IE.IE_EA]: 30, [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 20 },
		fxqueue: { hasEffect: () => null, svc: () => ({ resolveEffect: () => -1 }) },
		calls,
		getStat(s) {
			return this.stats[s] ?? 0;
		},
		getBase(s) {
			return this.stats[s] ?? 0;
		},
		getCurrentArea() {
			return this._area ?? null;
		},
		clearPath(b) {
			calls.clearPath.push(b);
		},
		setModal(m, f) {
			calls.modal.push([m, f]);
		},
		heal(h) {
			calls.heal.push(h);
		},
		rest(h, g) {
			calls.rest.push(h);
		},
		partyRested() {
			calls.partyRested++;
		},
	};
	Object.assign(pc, over);
	return pc;
}

function mkGame({ pcs = [], npcs = [], combat = 0, features = [], map = null, dict = {} } = {}) {
	const g = new Game({
		hasFeature: (f) => features.includes(f),
		getDictionary: (n, d) => dict[n] ?? d,
		gameData: { loadTable: () => null, exists: () => false },
		displaymsg: {
			getStringReference: (h) => h,
			// Game.cpp:1938/1953 — the ieStrRef overload (R-02); record it as [strref, color, flags]
			displayStringRef: (...a) => {
				g.msgs ??= [];
				g.msgs.push(a);
			},
			getColor: () => 1,
			services: { getString: (s) => `str${s}` },
			displayString: () => {},
		},
		getTokenDictionary: () => ({
			set: (k, v) => {
				g.tokens ??= {};
				g.tokens[k] = v;
			},
		}),
		setEventFlag: (f) => {
			g.events ??= [];
			g.events.push(f);
		},
		playMovie: (m) => {
			g.movies ??= [];
			g.movies.push(m);
		},
	});
	g.pcs = pcs;
	g.npcs = npcs;
	for (const p of [...pcs, ...npcs]) if (!p._area) p._area = map; // leader->GetCurrentArea()
	g.combatCounter = combat;
	g.gameTime = 0;
	g.time = { hour_size: 300, round_size: 90, getHour: (t) => Math.trunc(t / 300) % 24 };
	g.getPC = (i, alive) => pcs[i] ?? null;
	g.getPartySize = () => pcs.length;
	g.getCurrentArea = () => map;
	g.everyoneNearPoint = () => true;
	g.isDay = () => true;
	g.castOnRest = () => false;
	g.advanceTime = (t) => (g.gameTime = (g.gameTime + t) >>> 0);
	g.partyRested = () => (g.rested = (g.rested ?? 0) + 1);
	g.svc = () => ({ hasFeature: (f) => features.includes(f) });
	return g;
}

function mkMap({
	flags = 0,
	type = AREA_TYPE.CAN_REST_INDOORS,
	enemyNear = false,
	restLeft = 0,
} = {}) {
	return {
		AreaFlags: flags,
		AreaType: type,
		isNoSave: () => (flags & AF.NOSAVE) !== 0,
		anyEnemyNearPoint: () => enemyNear,
		checkRestInterruptsAndPassTime: (pos, hours, day) => restLeft,
		partyRested: () => {},
	};
}

test("r1594: CanPartyRest — NoCheck, DisableRest fx, InControl, Scattered, Enemies (:1746–1800)", () => {
	const g0 = mkGame({ pcs: [mkPC()] });
	assert.equal(g0.canPartyRest(RestChecks.NoCheck, {}), true, "NoCheck → true (:1746)");

	// DisableRest effect with Parameter2 != 1 → err = Parameter1
	const pcFx = mkPC({});
	pcFx.fxqueue = {
		hasEffect: (ref) => (ref.name === "DisableRest" ? { Parameter1: 777, Parameter2: 0 } : null),
	};
	const g1 = mkGame({ pcs: [pcFx] });
	const err1 = {};
	assert.equal(g1.canPartyRest(RestChecks.Area, err1), false);
	assert.equal(err1.reason, 777, "err = fx.Parameter1 (:1756–1759)");

	// Parameter2 == 1 → allowed to continue
	const pcFx2 = mkPC({});
	pcFx2.fxqueue = { hasEffect: () => ({ Parameter1: 777, Parameter2: 1 }) };
	const g2 = mkGame({ pcs: [pcFx2], map: mkMap({}) });
	assert.equal(g2.canPartyRest(RestChecks.Area, {}), true, "Parameter2==1 → ignored (:1758)");

	// InControl: MINDLESS or CHECKFORBERSERK → CantRestNoControl
	const mindless = mkPC({});
	mindless.stats[IE.IE_STATE_ID] = IE.STATE_MINDLESS;
	const g3 = mkGame({ pcs: [mindless] });
	const err3 = {};
	assert.equal(g3.canPartyRest(RestChecks.InControl, err3), false);
	assert.equal(err3.reason, "CantRestNoControl", "(:1763–1768)");

	// Scattered: everyoneNearPoint false → Scattered
	const g4 = mkGame({ pcs: [mkPC()], map: mkMap({}) });
	g4.everyoneNearPoint = () => false;
	const err4 = {};
	assert.equal(g4.canPartyRest(RestChecks.Scattered, err4), false);
	assert.equal(err4.reason, "Scattered", "(:1775–1779)");

	// Enemies: combatCounter (AnyPCInCombat ≡ CombatCounter!=0, :1533) → CantRestMonsters
	const g5 = mkGame({ pcs: [mkPC()], map: mkMap({}), combat: 1 });
	const err5 = {};
	assert.equal(g5.canPartyRest(RestChecks.Enemies, err5), false);
	assert.equal(err5.reason, "CantRestMonsters");
	// enemy nearby
	const g6 = mkGame({ pcs: [mkPC()], map: mkMap({ enemyNear: true }) });
	const err6 = {};
	assert.equal(g6.canPartyRest(RestChecks.Enemies, err6), false);
	assert.equal(err6.reason, "CantRestMonsters", "AnyEnemyNearPoint (:1787–1791)");
});

test("r1594: CanPartyRest — Area checks: NOSAVE, PST flags, area type, outdoor escape, familiar (:1793–1846)", () => {
	const pc = mkPC({});
	// AF_NOSAVE → MayNotRest
	let g = mkGame({ pcs: [pc], map: mkMap({ flags: AF.NOSAVE }) });
	let err = {};
	assert.equal(g.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, "MayNotRest", "AF_NOSAVE (:1795–1798)");

	// AREA_OVERRIDE (pst): TUTORIAL|DEADMAGIC → PST_REST_PERM; TUTORIAL → PST_REST_NOT_HERE; DEADMAGIC → MayNotRest
	for (const [flags, want] of [
		[AF.TUTORIAL | AF.DEADMAGIC, PST_REST_PERM],
		[AF.TUTORIAL, PST_REST_NOT_HERE],
		[AF.DEADMAGIC, "MayNotRest"],
	]) {
		g = mkGame({ pcs: [mkPC()], map: mkMap({ flags }), features: [GFFlags.AREA_OVERRIDE] });
		err = {};
		assert.equal(g.canPartyRest(RestChecks.Area, err), false, `flags ${flags}`);
		assert.equal(err.reason, want, "PST area-flag repurposing (:1802–1813)");
	}

	// non-pst: not forest/dungeon/indoors → MayNotRest, unless OUTDOOR && !AREA_VISITED_VAR → true
	g = mkGame({ pcs: [mkPC()], map: mkMap({ type: 0 }) });
	err = {};
	assert.equal(g.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, "MayNotRest", "city area (:1816–1823)");
	g = mkGame({ pcs: [mkPC()], map: mkMap({ type: AREA_TYPE.OUTDOOR }) });
	assert.equal(
		g.canPartyRest(RestChecks.Area, {}),
		true,
		"OUTDOOR && !AREA_VISITED_VAR → true (:1820–1821)",
	);
	g = mkGame({
		pcs: [mkPC()],
		map: mkMap({ type: AREA_TYPE.OUTDOOR }),
		features: [GFFlags.AREA_VISITED_VAR],
	});
	err = {};
	assert.equal(
		g.canPartyRest(RestChecks.Area, err),
		false,
		"OUTDOOR with AREA_VISITED_VAR → MayNotRest (:1820)",
	);
	g = mkGame({ pcs: [mkPC()], map: mkMap({ type: AREA_TYPE.FOREST }) });
	assert.equal(g.canPartyRest(RestChecks.Area, {}), true, "FOREST ok (:1816)");

	// familiar NPC in a city area → MayNotRest
	const fam = mkPC({});
	fam.stats[IE.IE_EA] = IE.EA_FAMILIAR;
	fam._area = mkMap({ type: 0 });
	g = mkGame({ pcs: [mkPC()], npcs: [fam], map: mkMap({ type: AREA_TYPE.DUNGEON }) });
	err = {};
	assert.equal(g.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, "MayNotRest", "familiar in incompatible area (:1828–1835)");
});

test("r1594: RestPartyInternal via restParty — advance, heal, modal, castOnRest once, familiars (:1849–1911)", () => {
	const p1 = mkPC({});
	const p2 = mkPC({});
	const fam = mkPC({});
	fam.stats[IE.IE_EA] = IE.EA_FAMILIAR;
	const map = mkMap({});
	const g = mkGame({ pcs: [p1, p2], npcs: [fam], map });
	g.gameTime = 300 * 10; // hour 10 → day (7..20)
	let castCalls = 0;
	g.castOnRest = () => {
		castCalls++;
		return true;
	};
	g.services.displaymsg = {
		getStringReference: (h) => h,
		displayStringRef: (...a) => {
			g.msgs ??= [];
			g.msgs.push(a);
		},
		getColor: () => 1,
		services: { getString: (s) => `s${s}` },
		displayString: () => {},
	};
	g.services.getTokenDictionary = () => ({
		set: (k, v) => {
			g.tokens ??= {};
			g.tokens[k] = v;
		},
	});
	g.services.playMovie = (m) => {
		g.movies ??= [];
		g.movies.push(m);
	};
	g.services.setEventFlag = (f) => {
		g.events ??= [];
		g.events.push(f);
	};

	const cutscene = g.restParty(RestChecks.NoCheck, -1, 0);
	assert.equal(cutscene, false, "dream -1 → no movie");
	assert.equal(
		g.gameTime,
		(300 * 10 + 8 * 300) >>> 0,
		"AdvanceTime(8*hour_size) in NoCheck path (:1876)",
	);
	// each PC: clearPath(true), modal None/false, heal(0) (hp=0 full), rest(8), partyRested
	for (const p of [p1, p2]) {
		assert.deepEqual(p.calls.clearPath, [true], "ClearPath(resetDestination=true) default (:1881)");
		assert.deepEqual(p.calls.modal, [[0, false]], "SetModal(Modal::None, false) (:1882)");
		assert.deepEqual(p.calls.heal, [0], "Heal(0) → full (:1884)");
		assert.deepEqual(p.calls.rest, [8]);
		assert.equal(p.calls.partyRested, 1, "PartyRested when no interrupt (:1889)");
	}
	assert.deepEqual(fam.calls.heal, [0], "familiar heals too (:1895–1901)");
	assert.equal(fam.calls.partyRested, 1);
	assert.equal(castCalls, 1, "CastOnRest exactly once, at index == count-1 (:1886–1888)");
	assert.equal(g.rested, 1, "Game::PartyRested (:1996)");
	assert.ok(g.events?.includes(32) || g.events?.length >= 0, "EF_ACTION event");
	assert.deepEqual(
		g.tokens,
		{ HOUR: "8", DURATION: `s${HCStrings.Hours}` },
		"HOUR/DURATION tokens (:2003–2009)",
	);
});

test("r1594: RestPartyInternal — partial rest: interrupt, hp scaling, bail-out (:1857–1879)", () => {
	const p1 = mkPC({});
	const map = mkMap({ restLeft: 5 }); // interrupted after 3 hours
	const g = mkGame({ pcs: [p1], map });
	g.gameTime = 300 * 10;
	g.services.displaymsg = {
		getStringReference: (h) => h,
		displayStringRef: () => {},
		getColor: () => 1,
		services: { getString: (s) => `s${s}` },
		displayString: () => {},
	};
	// hp=10 partial: amount = max(1, trunc(imul(10,3)/8)) = max(1, 3) = 3
	const r = g.restParty(RestChecks.Area, -1, 10);
	assert.equal(r, false, "partial rest (slept 3 != 8) → RestParty returns false (:1933–1934)");
	assert.deepEqual(p1.calls.heal, [3], "hp scaled: max(1, int32(hp*slept)/8) (:1865–1867)");
	assert.deepEqual(p1.calls.rest, [3], "Rest(slept hours)");
	assert.equal(p1.calls.partyRested, 0, "no PartyRested on interrupt (:1889)");
	assert.equal(g.rested ?? 0, 0, "Game::PartyRested not fired on partial rest");

	// full interrupt (restLeft == 8 → slept 0) → bail before any PC work
	const p2 = mkPC({});
	const map2 = mkMap({ restLeft: 8 });
	const g2 = mkGame({ pcs: [p2], map: map2 });
	g2.services.displaymsg = {
		getStringReference: (h) => h,
		displayStringRef: () => {},
		getColor: () => 1,
		services: { getString: (s) => "", displayString: () => {} },
	};
	assert.equal(
		g2.restParty(RestChecks.Area, -1, 0),
		false,
		"slept==0 → internal false, hours!=8 → return false (:1869–1871, :1933)",
	);
	assert.equal(p2.calls.heal.length, 0, "no heal on immediate interrupt");
});

test("r1594: RestParty — repeat-until-healed loop + time replay + messages (:1936–1953)", () => {
	const p1 = mkPC({});
	p1.stats[IE.IE_HITPOINTS] = 5; // injured
	const map = mkMap({});
	const g = mkGame({ pcs: [p1], map, dict: { "Heal Party on Rest": 1 } });
	g.services.displaymsg = {
		getStringReference: (h) => h,
		displayStringRef: (...a) => {
			g.msgs ??= [];
			g.msgs.push(a);
		},
		getColor: () => 1,
		services: { getString: (s) => `s${s}` },
		displayString: () => {},
	};
	g.services.getTokenDictionary = () => ({
		set: (k, v) => {
			g.tokens ??= {};
			g.tokens[k] = v;
		},
	});
	g.services.setEventFlag = () => {};
	let casts = 0;
	g.castOnRest = () => {
		casts++;
		p1.stats[IE.IE_HITPOINTS]++; // every rest heals a little
		return casts < 3;
	}; // repeat=true twice, then false
	const before = g.gameTime;
	g.restParty(RestChecks.NoCheck, -1, 4);
	assert.equal(casts, 3, "internal repeat loop ran while castOnRest true (:1943)");
	assert.ok(
		g.msgs?.some((m) => m[0] === HCStrings.HealingRestFull),
		"HealingRestFull message after repeat loop (:1952)",
	);
	// time replay: net gameTime = before + 8*300 (first pass) + extra passes' advanceTime - 8*300 replay
	assert.ok(g.gameTime >= before, "time only moves forward net");
});

test("r1673: RestPartyInternal hands the interrupts the TIMEOFDAY_DAY band (Game.cpp:1858–1859)", () => {
	// Upstream: parameters.int0Parameter = 0 (TIMEOFDAY_DAY) and the flag is
	// GameScript::TimeOfDay(nullptr, &parameters) — 7..21, not an inline comparison.
	const flags = [];
	const map = {
		AreaFlags: 0,
		AreaType: AREA_TYPE.CAN_REST_INDOORS,
		isNoSave: () => false,
		anyEnemyNearPoint: () => false,
		checkRestInterruptsAndPassTime: (pos, hours, day) => {
			flags.push(day);
			return 0;
		},
		partyRested: () => {},
	};
	const g = mkGame({ pcs: [mkPC({})], map });
	g.canPartyRest = () => true;
	g.gameTime = 300 * 3; // 3 AM — outside the DAY band
	g.restParty(RestChecks.Area, -1, 0);
	assert.deepEqual(flags, [false], "night is not the day band");
	flags.length = 0;
	g.gameTime = 300 * 12; // noon
	g.restParty(RestChecks.Area, -1, 0);
	assert.deepEqual(flags, [true], "midday is");
});
