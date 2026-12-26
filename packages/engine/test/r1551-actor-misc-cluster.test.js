// r1551 — verify CheckPuppet/HasBodyHeat/IsBehind/IsKitInactive in Actor.js against
// upstream Actor.cpp: CheckPuppet (:2638–2668, simulacrum type 1 / projected image
// type 2 with InterruptCasting dispel, ERROR on unknown type, PUPPETTYPE/PUPPETID tail),
// HasBodyHeat (:8554–8560, animation-override fx Parameter1, dead/frozen/petrified,
// AV_NO_BODY_HEAT), IsBehind (:10970–10980, target orientation within ±2 of ours),
// IsKitInactive (:11684–11695, active class's kit id list).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { getOrient, nextOrientation } from "@gemrb-js/formats/core/Orientation.js";
import { PI } from "../src/includes/opcode_params.js";
import { Actor, IE } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1551: CheckPuppet — type 1 simulacrum, type 2 projimage + dispel, unknown type (:2638–2668)", () => {
	const mk = (pstflags = false) => {
		const a = mkActor({}, { [IE.IE_STATE_ID]: 0 });
		a.svc = () => ({ stateInvisible: 0x1000, pstflags });
		const icons = [];
		a.addPortraitIcon = (i) => icons.push(i);
		a._icons = icons;
		return a;
	};
	const puppet = {
		Modified: { [IE.IE_STATE_ID]: 0 },
		destroyed: 0,
		destroySelf() {
			this.destroyed++;
		},
		getGlobalID: () => 7, // ieDword (Actor.cpp:2667)
	};

	// null / dead puppet → nothing
	let a = mk();
	a.checkPuppet(null, 1);
	a.checkPuppet({ Modified: { [IE.IE_STATE_ID]: IE.STATE_DEAD }, getGlobalID: () => "X" }, 1);
	assert.equal(
		a.Modified[IE.IE_PUPPETTYPE],
		0,
		"null/dead puppet → return before anything (:2641–2642)",
	);

	// type 1: stateInvisible + INVIS2 (non-pst)
	a = mk(false);
	a.checkPuppet(puppet, 1);
	assert.equal(a.Modified[IE.IE_STATE_ID] & 0x1000, 0x1000, "|= CFGCache.stateInvisible (:2646)");
	assert.ok(
		a.Modified[IE.IE_STATE_ID] & IE.STATE_INVIS2,
		"|= STATE_INVIS2 when !pstflags (:2648–2650)",
	);
	assert.equal(a.Modified[IE.IE_PUPPETTYPE], 1);
	assert.equal(a.Modified[IE.IE_PUPPETID], 7, "tail: PUPPETTYPE/PUPPETID (:2666–2667)");

	// type 1 pst → no INVIS2
	a = mk(true);
	a.checkPuppet(puppet, 1);
	assert.equal(a.Modified[IE.IE_STATE_ID] & IE.STATE_INVIS2, 0, "pst → no STATE_INVIS2 (:2648)");

	// type 2 with InterruptCasting → dispel puppet, early return (no PUPPETTYPE)
	a = mk();
	a.InterruptCasting = true;
	a.checkPuppet(puppet, 2);
	assert.equal(puppet.destroyed, 1, "InterruptCasting → puppet->DestroySelf (:2654–2657)");
	assert.equal(a.Modified[IE.IE_PUPPETTYPE], 0, "early return skips the tail");

	// type 2 normal → HELD + PROJIMAGE icon + HELPLESS + tail
	puppet.destroyed = 0;
	a = mk();
	a.checkPuppet(puppet, 2);
	assert.equal(a.Modified[IE.IE_HELD], 1, "IE_HELD = 1 (:2659)");
	assert.deepEqual(a._icons, [PI.PROJIMAGE], "AddPortraitIcon(PI::PROJIMAGE) (:2660)");
	assert.ok(a.Modified[IE.IE_STATE_ID] & IE.STATE_HELPLESS, "|= STATE_HELPLESS (:2661)");
	assert.equal(a.Modified[IE.IE_PUPPETTYPE], 2);
	assert.equal(puppet.destroyed, 0);

	// unknown type → ERROR log, tail still set
	a = mk();
	a.checkPuppet(puppet, 7);
	assert.equal(a.Modified[IE.IE_PUPPETTYPE], 7, "default: log ERROR, tail still runs (:2662–2667)");
});

test("r1551: HasBodyHeat — fx Parameter1, dead/frozen/petrified, AV_NO_BODY_HEAT (:8554–8560)", () => {
	const mk = (fx, state = 0, animFlags = 0) => {
		const a = mkActor(
			{ fxAnimationOverrideDataRef: "AnimOverrideData" },
			{ [IE.IE_STATE_ID]: state },
		);
		a.fxqueue = {
			hasEffectWithParam: (ref, p) => (ref === "AnimOverrideData" && p === 1 ? fx : null),
		};
		a.getAnims = () => ({ getFlags: () => animFlags });
		return a;
	};
	assert.equal(mk({ Parameter1: 1 }).hasBodyHeat(), true, "fx present → Parameter1 (:8556–8557)");
	assert.equal(mk({ Parameter1: 0 }).hasBodyHeat(), false);
	assert.equal(mk(null).hasBodyHeat(), true, "no fx, alive, anim ok → true (:8560)");
	assert.equal(mk(null, IE.STATE_DEAD).hasBodyHeat(), false, "STATE_DEAD → false (:8558)");
	assert.equal(mk(null, IE.STATE_FROZEN).hasBodyHeat(), false);
	assert.equal(mk(null, IE.STATE_PETRIFIED).hasBodyHeat(), false);
	assert.equal(mk(null, 0, 1).hasBodyHeat(), false, "AV_NO_BODY_HEAT anim flag → false (:8559)");
});

test("r1551: IsBehind — target orientation within ±2 orientations of ours (:10970–10980)", () => {
	const a = mkActor({}, {});
	a.Pos = { x: 0, y: 0 };
	const target = { Pos: { x: 16, y: 0 }, getOrientation: () => tarOrient };
	let tarOrient = 0;
	const myOrient = getOrient(a.Pos, target.Pos); // facing east
	tarOrient = nextOrientation(myOrient, 2);
	assert.equal(
		a.isBehind(target),
		true,
		"tarOrient == myOrient+2 → in the ±2 window (:10976–10978)",
	);
	tarOrient = nextOrientation(myOrient, -2);
	assert.equal(a.isBehind(target), true, "myOrient-2 → true");
	tarOrient = nextOrientation(myOrient, 3);
	assert.equal(a.isBehind(target), false, "myOrient+3 → outside the window");
	tarOrient = nextOrientation(myOrient, 0);
	assert.equal(a.isBehind(target), true, "same orientation → in window");
});

test("r1551: IsKitInactive — third/dual guards, active class kit ids (:11684–11695)", () => {
	const mk = () => {
		const a = mkActor(
			{ class2kits: { 1: { ids: [0x1, 0x2], indices: [1, 2] } } },
			{ [IE.IE_KIT]: 0x4001 },
		);
		a.getActiveClass = () => 1;
		return a;
	};
	let a = mk();
	a.third = true;
	a.isDualInactive = () => true;
	assert.equal(a.isKitInactive(), false, "third → false (:11686)");
	a = mk();
	a.third = false;
	a.isDualInactive = () => false;
	assert.equal(a.isKitInactive(), false, "not dual-inactive → false (:11687)");
	a.isDualInactive = () => true;
	assert.equal(a.isKitInactive(), false, "kit row 1 belongs to class 1 → active (:11692)");
	a.BaseStats[IE.IE_KIT] = 0x8000;
	a.Modified[IE.IE_KIT] = 0x8000;
	assert.equal(a.isKitInactive(), true, "kit not in the active class's ids → inactive (:11694)");
});
