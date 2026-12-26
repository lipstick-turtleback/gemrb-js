// SPDX-License-Identifier: GPL-2.0-or-later
// r1833 (plan §7.1 step 2): StatTriggerLinks' actor/area state triggers carried bare markers.
// Oracles: IsFacingSavedRotation (Triggers.cpp:3364–3375), OriginalClass (:4585–4595),
// StoryModeOn (:3562–3570), IsInGuardianMantle (:4143–4154), AreaRestDisabled (:2965–2975),
// FallenPaladin/Ranger (:3525–3543), IsPlayerNumber (:3726–3740), PCCanSeePoint (:3742–3749),
// IsCreatureAreaFlag (:3766–3778).

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { IMM } from "../src/core/EffectQueue.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

/** An actor stub: only the fields the touched laws read. */
function mkActor({ stats = {}, orientation = 0, classes = [], InParty = 0 } = {}) {
	return {
		Type: ScriptableType.ST_ACTOR,
		InParty,
		getStat: (stat) => stats[stat] ?? 0,
		getOrientation: () => orientation,
		wasClass: (id) => classes.includes(id),
		getGlobalID: () => 7,
	};
}

const rt = ({ target = null, game = {}, dictionary = null } = {}) => ({
	matching: { getScriptableFromObject: () => target, game },
	dictionary,
});

const trig = (o = {}) => ({ int0Parameter: 0, ...o });

test("IsFacingSavedRotation compares the facing against IE_SAVEDFACE (Triggers.cpp:3364–3375)", () => {
	const facing = mkActor({ orientation: 8, stats: { [IE.IE_SAVEDFACE]: 8 } });
	assert.equal(handlers.isfacingsavedrotation(null, trig(), rt({ target: facing })), 1);
	const turned = mkActor({ orientation: 4, stats: { [IE.IE_SAVEDFACE]: 8 } });
	assert.equal(handlers.isfacingsavedrotation(null, trig(), rt({ target: turned })), 0);
	assert.equal(handlers.isfacingsavedrotation(null, trig(), rt({ target: null })), 0);
});

test("OriginalClass asks wasClass(int0) (Triggers.cpp:4585–4595)", () => {
	const actor = mkActor({ classes: [2] });
	assert.equal(handlers.originalclass(null, trig({ int0Parameter: 2 }), rt({ target: actor })), 1);
	assert.equal(handlers.originalclass(null, trig({ int0Parameter: 3 }), rt({ target: actor })), 0);
});

test("StoryModeOn reads the 'Story Mode' dictionary entry, defaulting to off (Triggers.cpp:3562–3570)", () => {
	assert.equal(
		handlers.storymodeon(null, trig(), rt({ dictionary: new Map([["Story Mode", 1]]) })),
		1,
	);
	assert.equal(
		handlers.storymodeon(null, trig(), rt({ dictionary: new Map([["Story Mode", 0]]) })),
		0,
	);
	assert.equal(handlers.storymodeon(null, trig(), rt()), 0, "no dictionary → GemRB's zero default");
});

test("IsInGuardianMantle tests the GUARDIAN immunity bit (Triggers.cpp:4143–4154)", () => {
	const warded = mkActor({ stats: { [IE.IE_IMMUNITY]: IMM.GUARDIAN } });
	assert.equal(handlers.isinguardianmantle(null, trig(), rt({ target: warded })), 1);
	const other = mkActor({ stats: { [IE.IE_IMMUNITY]: 0x40000000 } });
	assert.equal(handlers.isinguardianmantle(null, trig(), rt({ target: other })), 0);
});

test("AreaRestDisabled reads AreaFlags bit 2 and answers 1 without a map (Triggers.cpp:2965–2975)", () => {
	const area = (flags) => ({ AreaFlags: flags });
	const sender = (map) => ({ getCurrentArea: () => map });
	assert.equal(handlers.arearestdisabled(sender(area(2)), trig(), rt()), 1);
	assert.equal(handlers.arearestdisabled(sender(area(1)), trig(), rt()), 0);
	assert.equal(
		handlers.arearestdisabled(sender(null), trig(), rt()),
		1,
		"upstream returns 1 when the sender has no area",
	);
});

test("FallenPaladin/Ranger read the sender's MC flags (Triggers.cpp:3525–3543)", () => {
	// Both laws read the *sender*, not the resolved target — that difference is the pin.
	const fallenPaladin = mkActor({ stats: { [IE.IE_MC_FLAGS]: IE.MC_FALLEN_PALADIN } });
	assert.equal(handlers.fallenpaladin(fallenPaladin, trig(), rt()), 1);
	assert.equal(handlers.fallenpaladin(mkActor(), trig(), rt()), 0);
	const fallenRanger = mkActor({ stats: { [IE.IE_MC_FLAGS]: IE.MC_FALLEN_RANGER } });
	assert.equal(handlers.fallenranger(fallenRanger, trig(), rt()), 1);
	assert.equal(handlers.fallenranger(mkActor(), trig(), rt()), 0);
	assert.equal(handlers.fallenpaladin(mkActor(), trig(), rt({ target: fallenPaladin })), 0);
});

test("IsPlayerNumber resolves a 1-based party slot and compares IsPlayerNumber (Triggers.cpp:3726–3740)", () => {
	const actor = mkActor({ InParty: 3 });
	const game = { getPC: (index) => (index === 2 ? { InParty: 3 } : null) };
	assert.equal(
		handlers.isplayernumber(null, trig({ int0Parameter: 3 }), rt({ target: actor, game })),
		1,
	);
	assert.equal(
		handlers.isplayernumber(null, trig({ int0Parameter: 2 }), rt({ target: actor, game })),
		0,
		"slot 2 has no PC",
	);
	assert.equal(
		handlers.isplayernumber(null, trig({ int0Parameter: 3 }), rt({ target: null, game })),
		0,
	);
});

test("PCCanSeePoint asks the current area's visibility (Triggers.cpp:3742–3749)", () => {
	const point = { x: 10, y: 20 };
	const visible = { getCurrentArea: () => ({ isVisible: (p) => p === point }) };
	assert.equal(handlers.pccanseepoint(null, { pointParameter: point }, rt({ game: visible })), 1);
	assert.equal(
		handlers.pccanseepoint(null, { pointParameter: { x: 0, y: 0 } }, rt({ game: visible })),
		0,
	);
});

test("IsCreatureAreaFlag masks the target's MC flags with int0 (Triggers.cpp:3766–3778)", () => {
	const actor = mkActor({ stats: { [IE.IE_MC_FLAGS]: IE.MC_FALLEN_PALADIN } });
	assert.equal(
		handlers.iscreatureareaflag(
			null,
			trig({ int0Parameter: IE.MC_FALLEN_PALADIN }),
			rt({ target: actor }),
		),
		1,
	);
	assert.equal(
		handlers.iscreatureareaflag(
			null,
			trig({ int0Parameter: IE.MC_FALLEN_RANGER }),
			rt({ target: actor }),
		),
		0,
	);
	assert.equal(handlers.iscreatureareaflag(null, trig(), rt({ target: null })), 0);
});
