// r1635 — w9-SCRIPTABLE-2: portrait status icons are PCStats state again.
//
// Upstream keeps portrait icons in `PCStats->States` and enables/disables them by
// index (`AddPortraitIcon` → `PCStats->EnableState(UnderType(icon))`,
// Actor.cpp:2604–2623); the refresh tail then raises `EF_PORTRAIT` when the set
// changed (`PCStats->States != previousStates`, :2883–2887). The port had replaced
// that with a `hasPCStats` service latch and an off-engine `Set`, so every status
// icon (DRUNK/FATIGUE/PROJIMAGE/…) was dead and no portrait refresh was ever
// requested.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { PI } from "../src/includes/opcode_params.js";
import { Actor, EffectQueue, EventFlags, IF } from "../src/index.js";

/** The portrait-icon law (Actor.cpp:2604–2613 → PCStatsStruct::EnableState). */
const hasIcon = (a, icon) =>
	Boolean(a.PCStats?.States.some((state) => state.enabled && state.state === icon));

function mkActor(services = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	a.Modified = [...a.BaseStats];
	a.fxqueue = new EffectQueue({ rand: (lo) => lo });
	a.fxqueue.setOwner(a);
	return a;
}

test("r1635 w9-SCRIPTABLE-2: icons live in PCStats and a creature without one ignores them", () => {
	const pc = mkActor();
	pc.createStats(); // Actor::CreateStats (Actor.cpp:6522–6529)
	pc.addPortraitIcon(PI.DRUNK);
	assert.ok(hasIcon(pc, PI.DRUNK), "PCStats->States carries the icon");
	// EnableState re-enables the same row instead of adding a second one (:250–262)
	pc.addPortraitIcon(PI.DRUNK);
	assert.equal(pc.PCStats.States.filter((s) => s.state === PI.DRUNK).length, 1);
	pc.disablePortraitIcon(PI.DRUNK);
	assert.ok(!hasIcon(pc, PI.DRUNK), "DisableState clears enabled");

	// a creature with no PCStatsStruct has nowhere to show an icon (Actor.cpp:2607)
	const monster = mkActor();
	assert.equal(monster.PCStats, null);
	monster.addPortraitIcon(PI.HELD);
	assert.equal(monster.PCStats, null, "no PCStats is created by the icon call");
});

test("r1635 w9-SCRIPTABLE-2: a changed icon set raises EF_PORTRAIT exactly once", () => {
	const flags = [];
	const a = mkActor({ setEventFlag: (flag) => flags.push(flag) });
	a.createStats();
	const prev = [...a.BaseStats];

	a.refreshEffects(false, prev); // nothing to report yet
	assert.deepEqual(flags, [], "an empty set matches the default snapshot");

	a.addPortraitIcon(PI.FATIGUE);
	a.refreshEffects(false, prev);
	assert.deepEqual(flags, [EventFlags.PORTRAIT], "the change raises EF_PORTRAIT");

	a.refreshEffects(false, prev);
	assert.deepEqual(flags, [EventFlags.PORTRAIT], "an unchanged set raises nothing");

	a.disablePortraitIcon(PI.FATIGUE);
	a.refreshEffects(false, prev);
	assert.deepEqual(flags, [EventFlags.PORTRAIT, EventFlags.PORTRAIT], "removal is a change");

	// ResetStats clears PCStats->States (Actor.cpp:2669–2700), so the next refresh is
	// itself a change — this is how an expired effect's icon disappears.
	a.addPortraitIcon(PI.HELD);
	a.refreshEffects(false, prev);
	a.resetStats(false);
	a.refreshEffects(false, prev);
	assert.equal(flags.length, 4, "the reset-driven removal is reported too");
});

test("r1635 w9-SCRIPTABLE-2: PROJIMAGE reaches the portrait through the same law", () => {
	// Mislead's projected image is the icon the audit found dead (Actor.cpp:5326 in
	// the port's numbering walks the same AddPortraitIcon path).
	const a = mkActor();
	a.createStats();
	a.addPortraitIcon(PI.PROJIMAGE);
	assert.ok(hasIcon(a, PI.PROJIMAGE));
});
