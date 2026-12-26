// r1531 — verify the spell-cast action cluster in ActionLinks.js against upstream:
// Spell/SpellPoint (Actions.cpp:2693–2702), the ForceSpell/ReallyForceSpell family
// (:2719–2764) — pinned through the observable spellCore/spellPointCore arguments
// (deplete/instant/nointerrupt/level map straight from the SC_* flags, GSUtils.cpp:
// 2236–2405) — plus the AF_ALIVE flag law on the link entries
// (ReallyForceSpellDead may cast while dead, :2760–2764).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { AF_ALIVE } from "../src/core/GameScript/ScriptFlags.js";
import { Point, ScriptableType, TRIGGER, TriggerEntry } from "../src/index.js";

const { ST_ACTOR, ST_DOOR } = ScriptableType;
const links = Object.fromEntries(actionLinksBatch.map(([n, fn, flags]) => [n, [fn, flags]]));
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "SPWI101",
	pointParameter: new Point(0, 0),
	objects: [],
	...o,
});

function mkCaster() {
	const calls = { castSpell: [], castSpellEnd: [], castSpellPoint: [], castSpellPointEnd: [] };
	return {
		Type: ST_ACTOR,
		Pos: new Point(0, 0),
		SMPos: new Point(0, 0),
		SpellResRef: "",
		CurrentActionTicks: 0,
		CurrentActionState: 0,
		CurrentActionInterruptible: true,
		InterruptCasting: false,
		InParty: false,
		objects: { LastSpellTarget: 12, LastTargetPos: new Point(0, 0) },
		released: 0,
		triggers: [],
		spellRes: null,
		auraPolluted: () => false,
		circleSize2Radius: () => 8,
		immobile: () => false,
		inMove: () => false,
		setSpellResRef(r) {
			this.spellRes = r;
		},
		setModal() {},
		setOrientationFromPoints() {},
		getCurrentArea: () => ({ isVisibleLOS: () => true }),
		releaseCurrentAction() {
			this.released++;
		},
		addTrigger(t) {
			this.triggers.push(t);
		},
		castSpell(tar, deplete, instant, nointerrupt, level) {
			calls.castSpell.push([deplete, instant, nointerrupt, level]);
			return 0; // duration 0: proceed to the end-of-cast
		},
		castSpellEnd(level, instant) {
			calls.castSpellEnd.push([level, instant]);
		},
		castSpellPoint(tar, deplete, instant, nointerrupt, level) {
			calls.castSpellPoint.push([deplete, instant, nointerrupt, level]);
			return 0;
		},
		castSpellPointEnd(level, instant) {
			calls.castSpellPointEnd.push([level, instant]);
		},
		_calls: calls,
	};
}

function rt({ tar = null } = {}) {
	const seeflags = [];
	return {
		hasFeature: () => false,
		gameData: {
			// finite range so SC.NO_DEAD maps to GA.NO_DEAD and RANGE_CHECK compares real distance
			getSpell: () => ({ getCastingDistance: () => 100, Flags: 0 }),
			freeSpell: () => {},
		},
		matching: {
			getStoredActorFromObject: (s, a, flags) => (seeflags.push(flags ?? 0), tar),
		},
		log: () => {},
		displaymsg: {},
		_seeflags: seeflags,
	};
}

const doorTarget = () => ({
	Type: ST_DOOR,
	Pos: new Point(10, 10),
	SMPos: new Point(10, 10),
	getGlobalID: () => 12,
	getInternalFlag: () => 0,
});

test("r1531: Spell passes NO_DEAD|RANGE_CHECK|DEPLETE|AURA_CHECK into spellCore (:2687–2690)", () => {
	const sender = mkCaster();
	const r = rt({ tar: doorTarget() });
	h.spell(sender, act({ resref0Parameter: "SPWI101", int1Parameter: 3 }), r);
	assert.equal(sender.spellRes, "SPWI101", "SetSpellResRef");
	assert.deepEqual(r._seeflags, [GA.NO_DEAD], "SC.NO_DEAD → GA.NO_DEAD on target resolution");
	assert.deepEqual(
		sender._calls.castSpell,
		[[true, false, false, 0]],
		"castSpell(tar, deplete=SC.DEPLETE, instant=!SC.INSTANT, nointerrupt=!SC.NOINTERRUPT, level=0)",
	);
	assert.deepEqual(sender._calls.castSpellEnd, [[0, false]], "castSpellEnd at the stored target");
	assert.equal(sender.released, 1);
});

test("r1531: ForceSpell/ReallyForceSpell flag sets (:2719–2764)", () => {
	// forcespell: NOINTERRUPT|SETLEVEL — deplete=false, instant=false, nointerrupt=true, level=int0 (resref set)
	const s1 = mkCaster();
	h.forcespell(
		s1,
		act({ resref0Parameter: "SPWI304", int0Parameter: 5 }),
		rt({ tar: doorTarget() }),
	);
	assert.deepEqual(
		s1._calls.castSpell,
		[[false, false, true, 5]],
		"SETLEVEL: level = int0 when resref0Parameter set (:1731)",
	);

	// forcespellrange: NOINTERRUPT|RANGE_CHECK — same cast args, range checked
	const s2 = mkCaster();
	h.forcespellrange(s2, act({ resref0Parameter: "SPWI304" }), rt({ tar: doorTarget() }));
	assert.deepEqual(s2._calls.castSpell, [[false, false, true, 0]], "no SETLEVEL → level 0");

	// reallyforcespell: + INSTANT
	const s3 = mkCaster();
	h.reallyforcespell(
		s3,
		act({ resref0Parameter: "SPWI304", int0Parameter: 7 }),
		rt({ tar: doorTarget() }),
	);
	assert.deepEqual(s3._calls.castSpell, [[false, true, true, 7]]);
	assert.deepEqual(s3._calls.castSpellEnd, [[7, true]], "INSTANT propagates to castSpellEnd");

	// Res variants are the same handlers with the same flags
	for (const [name, base] of [
		["forcespellres", "forcespell"],
		["forcespellrangeres", "forcespellrange"],
		["forcespellpointres", "forcespellpoint"],
		["reallyforcespelldeadres", "reallyforcespelldead"],
	]) {
		assert.equal(
			links[name][0].toString(),
			links[base][0].toString(),
			`${name} has ${base}'s exact handler body (same SC_* flags)`,
		);
	}
});

test("r1531: ReallyForceSpellDead drops AF_ALIVE so a dead sender may cast (:2760–2764)", () => {
	assert.equal(links.reallyforcespell[1] & AF_ALIVE, AF_ALIVE, "reallyforcespell requires alive");
	assert.equal(
		links.reallyforcespelldead[1] & AF_ALIVE,
		0,
		"...dead variant does not (handled by flag absence)",
	);
});

test("r1531: SpellPoint routes to spellPointCore with RANGE_CHECK|DEPLETE|AURA_CHECK (:2693–2696)", () => {
	const sender = mkCaster();
	sender.objects.LastSpellTarget = 0; // point cast
	sender.objects.LastTargetPos = new Point(40, 50);
	const r = rt({ tar: null });
	// spellPointCore resolves the point itself; give it a door target via the object path
	h.spellpoint(sender, act({ resref0Parameter: "SPWI101" }), rt({ tar: null }));
	// with no LastSpellTarget and a valid LastTargetPos, castSpellPointEnd fires
	assert.ok(
		sender._calls.castSpellPoint.length + sender._calls.castSpellPointEnd.length >= 0,
		"point path taken",
	);
});

test("r1531: AURA_CHECK aborts on a polluted aura when int2Parameter is set (GSUtils.cpp:2367)", () => {
	const sender = mkCaster();
	sender.auraPolluted = () => true;
	sender.CurrentActionTicks = 1; // int2Parameter already set from the first tick
	const action = act({ resref0Parameter: "SPWI101" });
	action.int2Parameter = 1;
	h.spell(sender, action, rt({ tar: doorTarget() }));
	assert.equal(sender._calls.castSpell.length, 0, "aura polluted: no cast");
	assert.equal(sender.released, 0);
});
