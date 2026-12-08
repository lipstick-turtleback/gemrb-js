// SPDX-License-Identifier: GPL-2.0-or-later
// r1835 (plan §7.1 step 2): the area/counter/door laws of StatTriggerLinks. Oracles:
// AreaCheckObject (Triggers.cpp:2827–2842), CurrentAreaIs (:2845–2858, ieDword format),
// AreaCheckAllegiance (:4868–4879), NumKilledByParty* (:4781–4803, GetPC(0,false)),
// NumTimesInteractedObject* (:1446–1491, LOCALS variable named by the target), OwnsFloaterMessage
// (:3057–3064), CheckDoorFlags (:3875–3887), WeaponEffectiveVs/WeaponCanDamage (:4740–4763, EE TODOs).

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { IE } from "../src/includes/ie_stats.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

const areaOf = (ref) => ({ getCurrentArea: () => ({ getScriptRef: () => ref }) });
const rt = ({ target = null, game = {}, variables = null } = {}) => ({
	matching: { getScriptableFromObject: () => target, game },
	variables,
});
const trig = (o = {}) => ({ int0Parameter: 0, string0Parameter: "", ...o });

test("AreaCheckObject compares the resolved target's area ref case-insensitively (Triggers.cpp:2827–2842)", () => {
	assert.equal(
		handlers.areacheckobject(
			null,
			trig({ string0Parameter: "ar0602" }),
			rt({ target: areaOf("ar0602") }),
		),
		1,
	);
	assert.equal(
		handlers.areacheckobject(
			null,
			trig({ string0Parameter: "AR0602" }),
			rt({ target: areaOf("Ar0602") }),
		),
		1,
	);
	assert.equal(
		handlers.areacheckobject(
			null,
			trig({ string0Parameter: "ar0700" }),
			rt({ target: areaOf("ar0602") }),
		),
		0,
	);
	assert.equal(
		handlers.areacheckobject(null, trig({ string0Parameter: "ar0602" }), rt({ target: null })),
		0,
	);
});

test("CurrentAreaIs formats a signed int, so -1 is ar-001 (Triggers.cpp:2845–2858, GameScript.h:148)", () => {
	assert.equal(
		handlers.currentareais(null, trig({ int0Parameter: 602 }), rt({ target: areaOf("ar0602") })),
		1,
	);
	assert.equal(
		handlers.currentareais(null, trig({ int0Parameter: 602 }), rt({ target: areaOf("AR0602") })),
		1,
		"the ResRef compare folds case",
	);
	// Trigger::int0Parameter is a signed `int` (GameScript.h:148), so -1 formats as "ar-001".
	// r1835's ST-2 first read this as an ieDword and was disproven against the header.
	assert.equal(
		handlers.currentareais(null, trig({ int0Parameter: -1 }), rt({ target: areaOf("ar-001") })),
		1,
		"sign-aware format: the field is a signed int",
	);
	assert.equal(handlers.currentareais(null, trig({ int0Parameter: 602 }), rt({ target: null })), 0);
});

test("AreaCheckAllegiance scans the sender's area actors for an EA match (Triggers.cpp:4868–4879)", () => {
	const sender = (eas) => ({
		getCurrentArea: () => ({ actors: eas.map((ea) => ({ getStat: () => ea })) }),
	});
	// The law is an *exact* EA compare: the cutoff id 200 is not expanded into a band here.
	assert.equal(
		handlers.areacheckallegiance(sender([4, 200]), trig({ int0Parameter: IE.EA_EVILCUTOFF })),
		1,
	);
	assert.equal(handlers.areacheckallegiance(sender([4]), trig({ int0Parameter: 255 })), 0);
	assert.equal(
		handlers.areacheckallegiance({ getCurrentArea: () => null }, trig({ int0Parameter: 255 })),
		0,
		"no area → 0",
	);
});

test("NumKilledByParty reads PC(0)'s PCStats, not the sender (Triggers.cpp:4781–4803)", () => {
	const game = (kills) => ({
		getPC: (index) => (index === 0 ? { PCStats: { KillsTotalCount: kills } } : null),
	});
	assert.equal(
		handlers.numkilledbyparty(null, trig({ int0Parameter: 12 }), rt({ game: game(12) })),
		1,
	);
	assert.equal(
		handlers.numkilledbyparty(null, trig({ int0Parameter: 11 }), rt({ game: game(12) })),
		0,
	);
	assert.equal(
		handlers.numkilledbypartylt(null, trig({ int0Parameter: 13 }), rt({ game: game(12) })),
		1,
	);
	assert.equal(
		handlers.numkilledbypartygt(null, trig({ int0Parameter: 11 }), rt({ game: game(12) })),
		1,
	);
	assert.equal(
		handlers.numkilledbyparty(
			null,
			trig({ int0Parameter: 0 }),
			rt({ game: { getPC: () => null } }),
		),
		0,
	);
});

test("NumTimesInteractedObject counts the LOCALS variable named by the target (Triggers.cpp:1446–1491)", () => {
	const seen = [];
	const variables = {
		checkVariable: (sender, name, context) => {
			seen.push([name, context]);
			return 3;
		},
	};
	const target = { Type: ScriptableType.ST_ACTOR, getScriptName: () => "minsc" };
	const sender = { Type: ScriptableType.ST_ACTOR };
	assert.equal(
		handlers.numtimesinteractedobject(
			sender,
			trig({ int0Parameter: 3 }),
			rt({ target, variables }),
		),
		1,
	);
	assert.deepEqual(seen, [["minsc", "LOCALS"]]);
	assert.equal(
		handlers.numtimesinteractedobjectgt(
			sender,
			trig({ int0Parameter: 2 }),
			rt({ target, variables }),
		),
		1,
	);
	assert.equal(
		handlers.numtimesinteractedobjectlt(
			sender,
			trig({ int0Parameter: 4 }),
			rt({ target, variables }),
		),
		1,
	);
	// The sender must be an actor: a container sender answers 0 without touching LOCALS.
	const box = { Type: ScriptableType.ST_CONTAINER };
	const before = seen.length;
	assert.equal(
		handlers.numtimesinteractedobject(box, trig({ int0Parameter: 3 }), rt({ target, variables })),
		0,
	);
	assert.equal(seen.length, before, "no LOCALS read for a non-actor sender");
});

test("OwnsFloaterMessage asks the target's overhead text, and CheckDoorFlags the door's flags (Triggers.cpp:3057–3064, 3875–3887)", () => {
	const floater = (showing) => ({ overHead: { isDisplaying: () => showing } });
	assert.equal(handlers.ownsfloatermessage(null, trig(), rt({ target: floater(true) })), 1);
	assert.equal(handlers.ownsfloatermessage(null, trig(), rt({ target: floater(false) })), 0);
	assert.equal(handlers.ownsfloatermessage(null, trig(), rt({ target: null })), 0);

	const door = (flags) => ({ Type: ScriptableType.ST_DOOR, Flags: flags });
	assert.equal(
		handlers.checkdoorflags(null, trig({ int0Parameter: 0x10 }), rt({ target: door(0x10) })),
		1,
	);
	assert.equal(
		handlers.checkdoorflags(null, trig({ int0Parameter: 0x20 }), rt({ target: door(0x10) })),
		0,
	);
	assert.equal(
		handlers.checkdoorflags(
			null,
			trig({ int0Parameter: 0x10 }),
			rt({ target: { Type: ScriptableType.ST_CONTAINER, Flags: 0x10 } }),
		),
		0,
		"a non-door never matches, even with the bit set",
	);
});

test("WeaponEffectiveVs/WeaponCanDamage stay EE TODOs: both actors, then an error log (Triggers.cpp:4740–4763)", () => {
	const logged = [];
	const runtime = (target) => ({
		matching: { getScriptableFromObject: () => target },
		log: (level, message) => logged.push([level, message]),
	});
	const actor = { Type: ScriptableType.ST_ACTOR };
	for (const name of ["weaponeffectivevs", "weaponcandamage"]) {
		logged.length = 0;
		assert.equal(handlers[name](actor, trig(), runtime(actor)), 0, `${name} never matches`);
		assert.equal(logged.length, 1, `${name} logs once`);
		assert.match(logged[0][1], /has not been implemented yet!/);
		assert.equal(
			handlers[name](actor, trig(), runtime(null)),
			0,
			`${name} answers 0 before the log when the target is missing`,
		);
		assert.equal(logged.length, 1, `${name} does not log without both actors`);
	}
});
