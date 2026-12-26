// SPDX-License-Identifier: GPL-2.0-or-later
// r1836 (plan §7.1 step 2): the last cheap StatTriggerLinks laws. Oracles:
// Help (Triggers.cpp:3499–3508), HelpEX (:3440–3497, helptype.ids 1–7), AttackedBy (:3395–3403)
// and its PST AssaltedBy alias (GameScript.cpp:72), AnyPCSeesEnemy (:4107–4118),
// IsAnimationID (:3236–3248), ButtonDisabled (:4855–4866, ACT_BARDSONG remap).

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { TRIGGER } from "../src/core/Scriptable/Scriptable.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function mkActor({ id = 7, stats = {}, activeClass = 0, area = null } = {}) {
	const actor = {
		Type: ScriptableType.ST_ACTOR,
		objects: { LastMarked: 0, LastHelp: 0 },
		getGlobalID: () => id,
		getStat: (stat) => stats[stat] ?? 0,
		getActiveClass: () => activeClass,
		getCurrentArea: () => actor.area,
		area,
		matchTriggerWithObject: (triggerID, object, int0) => {
			actor.calls.push([triggerID, object, int0]);
			return actor.fired;
		},
		calls: [],
		fired: false,
	};
	return actor;
}

const rt = ({ target = null, game = {} } = {}) => ({
	matching: { getScriptableFromObject: () => target, game },
});

const trig = (o = {}) => ({ int0Parameter: 0, objectParameter: null, ...o });

test("Help requires the object event and marks the resolved target (Triggers.cpp:3499–3508)", () => {
	const sender = mkActor();
	const target = mkActor({ id: 21 });
	sender.fired = true;
	assert.equal(handlers.help(sender, trig({ objectParameter: { x: 1 } }), rt({ target })), 1);
	assert.deepEqual(sender.calls, [[TRIGGER.help, { x: 1 }, undefined]]);
	assert.equal(sender.objects.LastMarked, 21);

	const quiet = mkActor();
	assert.equal(handlers.help(quiet, trig(), rt({ target })), 0);
	assert.equal(quiet.objects.LastMarked, 0, "no mark without a match");
});

test("HelpEX compares one helptype stat of the marker against the helper (Triggers.cpp:3440–3497)", () => {
	// `actor` is the object the trigger resolved; the *helper* is that actor's LastHelp, looked up
	// in the sender's area (Triggers.cpp:3454–3458). Both stats come from those two actors.
	const helper = mkActor({ id: 31, stats: { [IE.IE_EA]: 4, [IE.IE_RACE]: 2 }, activeClass: 3 });
	const sender = mkActor();
	sender.area = { getActorByGlobalID: (id) => (id === 31 ? helper : null) };
	const marker = mkActor({ id: 41, stats: { [IE.IE_EA]: 4, [IE.IE_RACE]: 9 }, activeClass: 3 });
	marker.objects.LastHelp = 31;

	// helptype 1 = IE_EA: 4 == 4 → match and mark.
	assert.equal(handlers.helpex(sender, trig({ int0Parameter: 1 }), rt({ target: marker })), 1);
	assert.equal(sender.objects.LastMarked, 41);
	// helptype 3 = IE_RACE: 9 != 2 → no match.
	assert.equal(handlers.helpex(sender, trig({ int0Parameter: 3 }), rt({ target: marker })), 0);
	// helptype 4 = IE_CLASS uses GetActiveClass, not the stat table.
	assert.equal(handlers.helpex(sender, trig({ int0Parameter: 4 }), rt({ target: marker })), 1);
	// helptype 0/8 are outside helptype.ids → 0.
	assert.equal(handlers.helpex(sender, trig({ int0Parameter: 0 }), rt({ target: marker })), 0);
	assert.equal(handlers.helpex(sender, trig({ int0Parameter: 8 }), rt({ target: marker })), 0);

	// A marker whose LastHelp no longer resolves answers 0; a non-actor sender never runs.
	const gone = mkActor({ id: 42 });
	gone.objects.LastHelp = 99;
	assert.equal(handlers.helpex(sender, trig({ int0Parameter: 1 }), rt({ target: gone })), 0);
	assert.equal(
		handlers.helpex(
			{ Type: ScriptableType.ST_CONTAINER },
			trig({ int0Parameter: 1 }),
			rt({ target: marker }),
		),
		0,
	);
});

test("AttackedBy forwards int0 as the attacker filter and never marks the sender itself (Triggers.cpp:3395–3403)", () => {
	const sender = mkActor({ id: 5 });
	const target = mkActor({ id: 6 });
	sender.fired = true;
	assert.equal(
		handlers.attackedby(
			sender,
			trig({ objectParameter: { y: 2 }, int0Parameter: 9 }),
			rt({ target }),
		),
		1,
	);
	assert.deepEqual(sender.calls, [[TRIGGER.attackedby, { y: 2 }, 9]]);
	assert.equal(sender.objects.LastMarked, 6);

	// AssaltedBy is the PST spelling of the same handler.
	assert.equal(handlers.assaltedby, handlers.attackedby);
	const self = mkActor({ id: 7 });
	self.fired = true;
	handlers.assaltedby(self, trig(), rt({ target: self }));
	assert.equal(self.objects.LastMarked, 0, "target === sender is not marked");
});

test("AnyPCSeesEnemy walks the loaded maps from the last index down (Triggers.cpp:4107–4118)", () => {
	const seen = [];
	const game = (enemies) => ({
		getLoadedMapCount: () => enemies.length,
		getMap: (index) => {
			seen.push(index);
			return { anyPCSeesEnemy: () => enemies[index] };
		},
	});
	assert.equal(handlers.anypcseesenemy(null, trig(), rt({ game: game([false, true]) })), 1);
	assert.deepEqual(seen, [1], "stops at the first map that sees an enemy");
	seen.length = 0;
	assert.equal(handlers.anypcseesenemy(null, trig(), rt({ game: game([false, false]) })), 0);
	assert.deepEqual(seen, [1, 0], "a full scan runs last→first");
	assert.equal(
		handlers.anypcseesenemy(null, trig(), rt({ game: { getLoadedMapCount: () => 0 } })),
		0,
		"no loaded maps → 0",
	);
});

test("IsAnimationID compares the low 16 bits of IE_ANIMATION_ID (Triggers.cpp:3236–3248)", () => {
	const actor = mkActor({ stats: { [IE.IE_ANIMATION_ID]: 0x1_2345 } });
	assert.equal(
		handlers.isanimationid(null, trig({ int0Parameter: 0x2345 }), rt({ target: actor })),
		1,
	);
	assert.equal(
		handlers.isanimationid(null, trig({ int0Parameter: 0x7_2345 }), rt({ target: actor })),
		1,
		"both sides are masked to 16 bits",
	);
	assert.equal(
		handlers.isanimationid(null, trig({ int0Parameter: 0x2344 }), rt({ target: actor })),
		0,
	);
});

test("ButtonDisabled maps button 10 to ACT_BARDSONG, refuses 14 and out-of-range ids (Triggers.cpp:4855–4866)", () => {
	const disabled = (bits) => mkActor({ stats: { [IE.IE_DISABLEDBUTTON]: bits } });
	assert.equal(handlers.buttondisabled(disabled(1 << 3), trig({ int0Parameter: 3 })), 1 << 3);
	assert.equal(handlers.buttondisabled(disabled(1 << 20), trig({ int0Parameter: 10 })), 1 << 20);
	assert.equal(
		handlers.buttondisabled(disabled(1 << 10), trig({ int0Parameter: 10 })),
		0,
		"button 10 reads bard song (20), not 10",
	);
	assert.equal(
		handlers.buttondisabled(disabled(1 << 14), trig({ int0Parameter: 14 })),
		0,
		"14 is a hole",
	);
	assert.equal(
		handlers.buttondisabled(disabled(0xffffffff), trig({ int0Parameter: 32 })),
		0,
		"out of range",
	);
	assert.equal(
		handlers.buttondisabled(disabled(0xffffffff), trig({ int0Parameter: -1 })),
		0,
		"negative",
	);
	assert.equal(
		handlers.buttondisabled(
			{ Type: ScriptableType.ST_CONTAINER, getStat: () => 1 << 3 },
			trig({ int0Parameter: 3 }),
		),
		0,
		"non-actor senders answer 0",
	);
});
