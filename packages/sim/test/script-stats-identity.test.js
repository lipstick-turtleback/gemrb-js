// Semantic pins for the stat/identity/clock trigger batch and the queue
// housekeeping actions ported this arc, run against the core registry with
// synthetic ids (the ids text is just a name→value binding contract; real
// disc values are pinned by the GRB_TEST_DATA suites).
//
// Law sources, all cited in src/script-triggers.js / src/script-actions.js:
//   CheckStat family Triggers.cpp:2170-2210 — int1 = stat, int0 = value,
//     GT/LT **signed**, IE_ENCUMBRANCE (71) refuses outright (:2171).
//   XPGT/XPLT Triggers.cpp:2115/2129 — **unsigned** (ieDword) compare.
//   LevelGT Triggers.cpp:2723 + Actor::GetXPLevel Actor.cpp:5162-5190.
//   Alignment Triggers.cpp:141-153 → ID_Alignment Objects.cpp:1204-1220 —
//     two independent nibble bands, zero nibble = wildcard.
//   InParty Triggers.cpp:3190-3200; InPartySlot :336-348.
//   Time/TimeGT/TimeLT Triggers.cpp:3262-3288 on the GameCore::Schedule
//     law (globals.h:158, hour_sec=300 hour_size=4500 day_sec=7200,
//     Interface.cpp:908-911).
//   See/Detect Triggers.cpp:2381-2391 → SeeCore GSUtils.cpp:604-641 →
//     CanSee :560-599 → WithinRange Core.cpp:201-204 (Feet2Pixels ellipse
//     :175-181); Range Triggers.cpp:1535-1581 (px SquaredDistance vs
//     (int0+1)², DiffMode on int1).
//   NoAction/ClearActions/ClearAllActions Actions.cpp:3618-3659;
//   AddJournalEntry Actions.cpp:3853-3856.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PATH_MAP_FLAGS } from "@grb/core";
import { TYPE } from "../src/constants.js";
import {
	bindActionIds,
	bindTriggerIds,
	evaluateTrigger,
	isVisibleLOS,
	registerCoreActions,
	registerCoreTriggers,
} from "../src/index.js";
import { STAT } from "../src/stats.js";

const registry = {
	triggersByName: new Map(),
	triggersById: new Map(),
	actionsByName: new Map(),
	actionsById: new Map(),
};
registerCoreTriggers(registry);
registerCoreActions(registry);

// Synthetic name→id table (values unique, below the 0x4000 condition bit).
// Keys are plain names — bindTriggerIds splits on "(" so bare names bind too.
const TRIG = {
	CheckStat: 300,
	CheckStatGT: 301,
	CheckStatLT: 302,
	XPGT: 303,
	XPLT: 304,
	LevelGT: 305,
	Alignment: 306,
	InParty: 307,
	InPartySlot: 308,
	Time: 309,
	TimeGT: 310,
	TimeLT: 311,
	See: 312,
	Detect: 313,
	Range: 314,
};
const TRIG_IDS = { symbolToValue: new Map(Object.entries(TRIG)) };
const ACT = { NoAction: 400, ClearActions: 401, ClearAllActions: 402, AddJournalEntry: 403 };
const ACT_IDS = { symbolToValue: new Map(Object.entries(ACT)) };
bindTriggerIds(registry, TRIG_IDS);
bindActionIds(registry, ACT_IDS);

const passThrough = (o) => o ?? null;
const world = { scriptRegistry: registry, resolveObject: passThrough, party: [] };
const statsOf = (table) => ({ getStat: (id) => table[id] ?? 0 });
const run = (name, object, int0, owner, int1) =>
	evaluateTrigger({ id: TRIG[name] & 0x3fff, object, int0, int1, str0: "" }, owner, world);

// --- CheckStat family ------------------------------------------------------

const sender = { stats: statsOf({ 18: 27 }), x: 0, y: 0 };
const other = { stats: statsOf({ 18: 50 }), x: 0, y: 0 };

test("CheckStat compares the object operand, defaulting to the sender", () => {
	// int1 = stat id, int0 = value (Triggers.cpp:2170-2210; the text-dump
	// int0-before-int1 layout is the ParseBCS.cpp:241 quirk, not semantics).
	assert.equal(run("CheckStat", other, 50, sender, 18), 1);
	assert.equal(run("CheckStat", other, 27, sender, 18), 0);
	// Empty selector ⇒ sender (the shared GetScriptableFromObject limb).
	assert.equal(run("CheckStat", null, 27, sender, 18), 1);
	assert.equal(run("CheckStat", null, 50, sender, 18), 0);
});

test("CheckStatGT/LT compare signed, not unsigned", () => {
	const negative = { stats: statsOf({ 18: -50 }), x: 0, y: 0 };
	// Signed C++ int: −50 > 50 is false; an unsigned (ieDword) compare would
	// see 4294967246 > 50 and wrongly say true.
	assert.equal(run("CheckStatGT", negative, 50, negative, 18), 0);
	assert.equal(run("CheckStatLT", negative, 50, negative, 18), 1);
	// And signed the other way: −100 < −50.
	assert.equal(run("CheckStatGT", negative, -100, negative, 18), 1);
});

test("CheckStat refuses IE_ENCUMBRANCE outright (Triggers.cpp:2171)", () => {
	const owner = { stats: statsOf({ [STAT.ENCUMBRANCE]: 5 }), x: 0, y: 0 };
	assert.equal(run("CheckStat", owner, 5, owner, STAT.ENCUMBRANCE), 0);
});

test("XPGT/XPLT compare XP unsigned (Triggers.cpp:2115/2129)", () => {
	// A huge XP value is (ieDword) ≥ any int0: unsigned semantics.
	const huge = {
		stats: statsOf({ [STAT.XP]: 0x80000000 }),
		x: 0,
		y: 0,
	};
	assert.equal(run("XPGT", huge, 5, huge), 1);
	assert.equal(run("XPLT", huge, 5, huge), 0);
});

test("LevelGT averages the positive multiclass level slots", () => {
	// GetXPLevel (Actor.cpp:5162-5190): mean of the positive IE_LEVEL/2/3
	// entries, rounded half-up.
	const single = {
		stats: statsOf({ [STAT.LEVEL]: 3 }),
		x: 0,
		y: 0,
	};
	assert.equal(run("LevelGT", single, 2, single), 1);
	assert.equal(run("LevelGT", single, 3, single), 0);
	const dual = {
		stats: statsOf({ [STAT.LEVEL]: 1, [STAT.LEVEL2]: 3 }),
		x: 0,
		y: 0,
	};
	assert.equal(run("LevelGT", dual, 1, dual), 1); // mean 2 > 1
	assert.equal(run("LevelGT", dual, 2, dual), 0); // mean 2 !> 2
});

// --- Alignment --------------------------------------------------------------

test("Alignment matches two independent nibble bands, zero is wildcard", () => {
	// Objects.cpp:1204-1220: (param & 0x0f) vs (value & 0x0f), then
	// (param & 0xf0) vs (value & 0xf0); a **zero** nibble in the operand is
	// the wildcard — other nibbles are exact compares.
	const gridA = { stats: statsOf({ [STAT.ALIGNMENT]: 0x13 }), x: 0, y: 0 };
	const gridB = { stats: statsOf({ [STAT.ALIGNMENT]: 0x03 }), x: 0, y: 0 };
	assert.equal(run("Alignment", gridA, 0x00, gridA), 1); // all wild
	assert.equal(run("Alignment", gridA, 0x13, gridA), 1); // exact
	assert.equal(run("Alignment", gridA, 0x03, gridA), 1); // hi band wildcard
	assert.equal(run("Alignment", gridA, 0x10, gridA), 1); // lo band wildcard
	assert.equal(run("Alignment", gridA, 0x12, gridA), 0); // lo band exact miss
	assert.equal(run("Alignment", gridB, 0x13, gridB), 0); // hi band miss
	assert.equal(run("Alignment", gridA, 0x23, gridA), 0); // hi band miss
});

// --- Party membership ---------------------------------------------------------

test("InParty tests membership in the joined party", () => {
	// Triggers.cpp:3190-3200. The old body called .has() on an Array and
	// evaluated false forever — this pin holds the fix.
	const member = { x: 0, y: 0 };
	world.party = [member];
	assert.equal(run("InParty", member, 0, member), 1);
	assert.equal(run("InParty", { x: 0, y: 0 }, 0, member), 0);
	assert.equal(run("InParty", null, 0, member), 1); // empty ⇒ sender
	world.party = [];
});

test("InPartySlot tests party[int0] identity (Triggers.cpp:336-348)", () => {
	const a = { x: 0, y: 0 };
	const b = { x: 0, y: 0 };
	world.party = [a, b];
	assert.equal(run("InPartySlot", b, 1, b), 1);
	assert.equal(run("InPartySlot", b, 0, b), 0);
	assert.equal(run("InPartySlot", a, 2, a), 0); // slot ≥ size never matches
	world.party = [];
});

// --- Clock -------------------------------------------------------------------

test("Time/TimeGT/TimeLT follow the Schedule hour windows", () => {
	// Bit h−1 covers ticks [4500(h−1)+2250, 4500h+2249] (globals.h:158).
	const at = (t) => {
		world.gameTime = t;
	};
	at(2250); // hour 1 starts
	assert.equal(run("Time", null, 1, null), 1);
	assert.equal(run("Time", null, 2, null), 0);
	at(6749); // last tick of hour 1
	assert.equal(run("Time", null, 1, null), 1);
	at(6750); // hour 2 starts
	assert.equal(run("Time", null, 1, null), 0);
	assert.equal(run("Time", null, 2, null), 1);
	// hour 0 is the end-of-day alias for 24; >23 never fires.
	at(7200 * 15 - 2250); // hour 24 window
	assert.equal(run("Time", null, 0, null), 1);
	assert.equal(run("Time", null, 24, null), 0); // out of 0..23 → never
	assert.equal(run("TimeLT", null, 1, null), 1); // upstream quirk: TimeLT(1)'s
	// mask is `(0xFFFFFF >> 24) | 1 << 23` = the end-of-day bit **only**
	// (Triggers.cpp:3286), so "before hour 1" never holds during hour 1.
	at(2250);
	assert.equal(run("TimeGT", null, 1, null), 0); // hour 1: bits 1..23 miss
	assert.equal(run("TimeGT", null, 0, null), 1); // from hour 0: all bits
	assert.equal(run("TimeLT", null, 2, null), 1); // before hour 2 = hour 1
	assert.equal(run("TimeLT", null, 1, null), 0); // quirk again, outside hour 24
	assert.equal(run("TimeLT", null, 0, null), 0); // invalid h → never
	delete world.gameTime;
});

// --- See / Detect / Range ----------------------------------------------------

const mapA = { id: "A" };
const mapB = { id: "B" };

test("See/Detect resolve null, dead, cross-map, and the visual-range ellipse", () => {
	const owner = { x: 100, y: 100, map: mapA }; // no stats ⇒ 28 ft default
	const near = { x: 100 + 16 * 20, y: 100, map: mapA }; // 20 ft → inside
	const far = { x: 100 + 16 * 30, y: 100, map: mapA }; // 30 ft → outside
	const dead = { x: 100, y: 100, map: mapA, dead: true };
	const offMap = { x: 100, y: 100, map: mapB };
	assert.equal(run("See", null, 0, owner), 0); // unresolved ⇒ 0
	assert.equal(run("See", near, 0, owner), 1);
	assert.equal(run("Detect", near, 0, owner), 1); // GA_DETECT only skips the
	// unmodelled hidden filter — identical result (GSUtils.cpp:604-641).
	assert.equal(run("See", far, 0, owner), 0);
	assert.equal(run("See", dead, 0, owner), 0); // GA_NO_DEAD when int0 == 0
	assert.equal(run("See", dead, 1, owner), 1); // int0 ≠ 0 includes dead
	assert.equal(run("See", offMap, 0, owner), 0); // different map ⇒ 0
	assert.equal(run("See", { x: 100, y: 100 }, 0, owner), 0); // target off-map
	// The ellipse is (dx/16)² + (dy/12)² ≤ feet² (Core.cpp:175-181):
	// dy-only travel hits the tighter vertical band first.
	const ellipse = { x: 100, y: 100 + 12 * 28, map: mapA }; // exactly 28 ft
	const over = { x: 100, y: 100 + 12 * 29, map: mapA }; // 29 ft
	assert.equal(run("See", ellipse, 0, owner), 1);
	assert.equal(run("See", over, 0, owner), 0);
	// Modified IE_VISUALRANGE overrides the CRE-import 28 ft seed
	// (seed CREImporter.cpp:827; read Scriptable.cpp:1644–1652).
	const shortSighted = { x: 0, y: 0, map: mapA, stats: statsOf({ [STAT.VISUALRANGE]: 1 }) };
	assert.equal(run("See", { x: 16, y: 0, map: mapA }, 0, shortSighted), 1); // 1 ft
	assert.equal(run("See", { x: 17, y: 0, map: mapA }, 0, shortSighted), 0); // 1.06 ft
});

test("See applies the IsVisibleLOS limb for actor senders; area senders skip it (audit P08)", () => {
	// CanSee's final limb (GSUtils.cpp:596): map->IsVisibleLOS(target, sender)
	// — SIDEWALL cells block sight (Map.cpp:2314–2317). Non-actor senders take
	// the `los = HasFeature(RULES_3ED)` branch — false on BG2 — and return 1
	// on range alone (GSUtils.cpp:581–595, upstream's ar6102 SeeDeadMandal
	// note): area scripts see through walls.
	const losMap = {
		id: "LOS",
		searchmap: {
			// one SIDEWALL cell at (15,8) of the 16×12 px nav grid (Region.h:88–89)
			cellFlags: (cx, cy) => (cy === 8 && cx === 15 ? PATH_MAP_FLAGS.SIDEWALL : 0),
		},
		isVisibleLOS(s, d) {
			// the same delegation Map::isVisibleLOS (map.js) does
			return isVisibleLOS(this.searchmap, s, d);
		},
	};
	const sender = {
		type: TYPE.ACTOR,
		x: 100,
		y: 100,
		pos: { x: 100, y: 100 },
		map: losMap,
	}; // searchmap cell (6,8)
	const behind = {
		x: 420,
		y: 100,
		pos: { x: 420, y: 100 },
		map: losMap,
	}; // 20 ft E — inside 28 ft, the horizontal ray crosses cell (15,8)
	assert.equal(run("See", behind, 0, sender), 0); // range passes, LOS blocks
	assert.equal(run("Detect", behind, 0, sender), 0); // Detect shares the limb
	const beside = {
		x: 420,
		y: 220,
		pos: { x: 420, y: 220 },
		map: losMap,
	}; // the ray runs through rows 9–13 and misses the wall cell
	assert.equal(run("See", beside, 0, sender), 1);
	const area = {
		type: TYPE.AREA,
		x: 100,
		y: 100,
		pos: { x: 100, y: 100 },
		map: losMap,
	};
	assert.equal(run("See", behind, 0, area), 1); // non-actor sender: range only
});

test("Range is plain squared pixels against (int0+1)² with DiffMode int1", () => {
	// Triggers.cpp:1535-1581: SquaredDistance <= (int0+1)², mode on int1
	// (0 ≤, 1 ==, 2 <, 3 >, 4 ≥, 5 !=).
	const owner = { x: 0, y: 0, map: mapA }; // Range needs both actors on-map
	const d5 = { x: 3, y: 4, map: mapA }; // dist² = 25 (not an ellipse test —
	// Range is raw px, See is the ellipse; (3/16)²+(4/12)² ≪ 1 here)
	assert.equal(run("Range", d5, 4, owner, 0), 1); // 25 ≤ 25 boundary
	assert.equal(run("Range", d5, 3, owner, 0), 0); // 25 > 16
	assert.equal(run("Range", d5, 4, owner, 2), 0); // LESS_THAN: 25 < 25 false
	assert.equal(run("Range", d5, 5, owner, 2), 1); // 25 < 36 true
	assert.equal(run("Range", d5, 4, owner, 1), 1); // EQUALS 25 == 25
	assert.equal(run("Range", d5, 3, owner, 1), 0);
	assert.equal(run("Range", d5, 3, owner, 3), 1); // GREATER_THAN 25 > 16
	assert.equal(run("Range", d5, 4, owner, 4), 1); // GREATER_OR_EQUALS
	assert.equal(run("Range", d5, 5, owner, 5), 1); // NOT_EQUALS
	assert.equal(run("Range", d5, 4, owner, 5), 0);
	assert.equal(run("Range", null, 10, owner, 0), 0); // unresolved ⇒ 0
});

// --- Queue housekeeping actions -----------------------------------------------

test("NoAction releases cleanly; ClearActions/ClearAllActions stop targets", () => {
	const action = (id, ...fields) => ({
		id,
		int0: 0,
		int1: 0,
		int2: 0,
		str0: "",
		str1: "",
		objects: fields,
	});
	const stopped = [];
	const mkActor = (name) => ({ name, stop: () => stopped.push(name) });
	const owner = mkActor("owner");
	const other = mkActor("other");
	owner.map = { actors: [owner, other] };

	assert.equal(
		registry.actionsByName.get("noaction")({ action: action(400), owner, world }),
		"done",
	);
	assert.deepEqual(stopped, []);

	// Tiny stand-in resolver: selector 1 = Myself → owner; unknown ids → null.
	const w2 = {
		...world,
		resolveObject: (o) => (o === 1 ? owner : typeof o === "object" && o ? o : null),
	};
	// Empty selector defaults to the sender (Actions.cpp:3641-3649).
	assert.equal(
		registry.actionsByName.get("clearactions")({ action: action(401, 1), owner, world: w2 }),
		"done",
	);
	assert.deepEqual(stopped, ["owner"]);

	// Object operand resolves through world.resolveObject.
	registry.actionsByName.get("clearactions")({ action: action(401, other), owner, world: w2 });
	assert.deepEqual(stopped, ["owner", "other"]);

	stopped.length = 0;
	registry.actionsByName.get("clearactions")({
		action: action(401, 2),
		owner,
		world: w2,
	});
	// unresolvable operand: logged refusal, no stop, still "done"
	// (Actions.cpp:3641-3659 "Couldn't find target").
	assert.deepEqual(stopped, []);

	stopped.length = 0;
	assert.equal(
		registry.actionsByName.get("clearallactions")({ action: action(402), owner, world }),
		"done",
	);
	// Every other actor in the sender's area is stopped; the sender is not
	// (Actions.cpp:3618-3637).
	assert.deepEqual(stopped, ["other"]);
});

test("AddJournalEntry forwards (strref, section, group) to Game", () => {
	const entries = [];
	const w = { addJournalEntry: (a, b, c) => entries.push([a, b, c]) };
	registry.actionsByName.get("addjournalentry")({
		action: { id: 403, int0: 100, int1: 2, int2: 0, str0: "", str1: "", object: null },
		owner: {},
		world: w,
	});
	assert.deepEqual(entries, [[100, 2, 0]]);
});
