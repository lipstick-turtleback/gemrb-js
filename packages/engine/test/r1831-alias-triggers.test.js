// SPDX-License-Identifier: GPL-2.0-or-later
// r1831 (plan §7.1 step 2): the alias rows and three small trigger laws in StatTriggerLinks.js.
// An alias row's law is *identity* — the row must hand the canonical handler to the link table — so
// these assertions are the exact claim the markers make. Oracles: ModalState (Triggers.cpp:3910–3928),
// CalledByName (:3210–3222), AreaStartsWith (:2862–2879, used by InWatchersKeep).

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

test("the item-count and item-slot spellings are aliases of the canonical handlers (GameScript.cpp:360–383, 97/190–196)", () => {
	const aliases = [
		["objitemcounteq", "numitems"],
		["objitemcountgt", "numitemsgt"],
		["objitemcountlt", "numitemslt"],
		["partyitemcounteq", "numitemsparty"],
		["partyitemcountgt", "numitemspartygt"],
		["partyitemcountlt", "numitemspartylt"],
		["hasitemtype", "hasitem"],
		["checkitemslot", "hasitemslot"],
		["hasiteminslot", "hasitemslot"],
		["hasitemequiped", "hasitemequipped"],
		["hasitemequipedreal", "hasitemequippedreal"],
	];
	for (const [alias, canonical] of aliases) {
		assert.equal(handlers[alias], handlers[canonical], `${alias} → ${canonical}`);
	}
});

test("the area, sight, modal and name aliases share their canonical handlers (GameScript.cpp:62,122,240,261,299,292)", () => {
	const aliases = [
		["creatureinarea", "areacheck"],
		["inview", "los"],
		["modalstateobject", "modalstate"],
		["isscriptname", "calledbyname"],
		["name", "calledbyname"],
		["amiinwatcherskeeppleaseignorethelackofapostophe", "inwatcherskeep"],
	];
	for (const [alias, canonical] of aliases) {
		assert.equal(handlers[alias], handlers[canonical], `${alias} → ${canonical}`);
	}
});

/** A sender with a modal state; the trigger reads `Modal.State` (Actor.h:50). */
const mkActor = ({ modal = 0, scriptName = "" } = {}) => ({
	Type: ScriptableType.ST_ACTOR,
	Modal: { State: modal },
	getScriptName: () => scriptName,
	getGlobalID: () => 7,
});

const rt = ({ target = null } = {}) => ({
	matching: { getScriptableFromObject: () => target },
});

const trig = (o = {}) => ({
	int0Parameter: 0,
	string0Parameter: "",
	resref0Parameter: "",
	objectParameter: null,
	...o,
});

test("ModalState masks int0 to ieWord and reads the sender when the object is empty (Triggers.cpp:3910–3928)", () => {
	const sender = mkActor({ modal: 5 });
	assert.equal(handlers.modalstate(sender, trig({ int0Parameter: 5 }), rt()), 1);
	assert.equal(handlers.modalstate(sender, trig({ int0Parameter: 4 }), rt()), 0);
	// ieWord truncation: 0x10005 masks down to 5.
	assert.equal(
		handlers.modalstate(sender, trig({ int0Parameter: 0x10005 }), rt()),
		1,
		"int0 is an ieWord",
	);
	// A non-empty object resolves a target instead of reading the sender.
	const target = mkActor({ modal: 9 });
	assert.equal(
		handlers.modalstate(sender, trig({ int0Parameter: 5, objectParameter: {} }), rt({ target })),
		0,
		"the resolved target's state wins",
	);
});

test("CalledByName compares the script name case-insensitively and truncates the parameter (Triggers.cpp:3210–3222)", () => {
	const actor = mkActor({ scriptName: "Minsc" });
	assert.equal(
		handlers.calledbyname(null, trig({ string0Parameter: "minsc" }), rt({ target: actor })),
		1,
	);
	assert.equal(
		handlers.calledbyname(null, trig({ string0Parameter: "MINSC" }), rt({ target: actor })),
		1,
	);
	assert.equal(
		handlers.calledbyname(null, trig({ string0Parameter: "boo" }), rt({ target: actor })),
		0,
	);
	assert.equal(
		handlers.calledbyname(null, trig({ variable0Parameter: "minsc" }), rt({ target: actor })),
		1,
		"variable0Parameter wins over string0Parameter",
	);
	assert.equal(handlers.calledbyname(null, trig(), rt({ target: null })), 0, "no target → 0");
});

test("AreaStartsWith compares the whole ref, defaulting to ar30 — despite its name (Triggers.cpp:2862–2879)", () => {
	const area = (ref) => ({ getCurrentArea: () => ({ getScriptRef: () => ref }) });
	const watchers = rt({ target: area("AR30") });
	assert.equal(handlers.inwatcherskeep(null, trig(), watchers), 1, "the ar30 default");
	assert.equal(
		handlers.inwatcherskeep(null, trig(), rt({ target: area("AR3000") })),
		0,
		"equality, not a prefix test — upstream's own quirk",
	);
	assert.equal(
		handlers.inwatcherskeep(
			null,
			trig({ resref0Parameter: "ar2014" }),
			rt({ target: area("ar2014") }),
		),
		1,
		"an explicit ref replaces the default",
	);
	assert.equal(handlers.inwatcherskeep(null, trig(), rt({ target: null })), 0, "no target → 0");
});
