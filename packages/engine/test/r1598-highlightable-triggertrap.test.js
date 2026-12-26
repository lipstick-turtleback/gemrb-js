// SPDX-License-Identifier: GPL-2.0-or-later
// r1598 — Highlightable::TriggerTrap (Highlightable.cpp:53–80) pins. Audited 1:1 this
// round; batch63 pinned the Detect/Bash/Pick/Unlock/Disarm limbs but not TriggerTrap's
// gates, the bg2 "muck"/RULES_3ED one-off hack, or the entered→traptriggered ordering.
// Also pins VisibleTrap (Highlightable.cpp:248–252).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Highlightable, TRIGGER } from "../src/index.js";

const mk = ({ features = new Set(), scriptName = "trap1", resets = false } = {}) => {
	const h = new Highlightable();
	const triggers = [];
	h.services = { hasFeature: (f) => features.has(f) };
	h.svc = () => ({ hasFeature: (f) => features.has(f) });
	h.addTrigger = (t) => triggers.push(t);
	h.getGlobalID = () => 42;
	h.getScriptName = () => scriptName;
	h.trapResets = () => resets;
	h.Scripts = ["trap.bcs"];
	h.EnterWav = "";
	h.Trapped = 1;
	h.TrapDetected = 0;
	h._triggers = triggers;
	return h;
};

test("r1598 TriggerTrap gates: !Trapped → false; no script and no wav → false (:54–59)", () => {
	const h = mk();
	h.Trapped = 0;
	assert.equal(h.triggerTrap(0, 7), false);
	assert.equal(h._triggers.length, 0);
	const h2 = mk();
	h2.Scripts = [];
	h2.EnterWav = "";
	assert.equal(h2.triggerTrap(0, 7), false, "needs Scripts[0] or EnterWav");
	const h3 = mk();
	h3.Scripts = [];
	h3.EnterWav = "TRAP01";
	assert.equal(h3.triggerTrap(0, 7), true, "EnterWav alone suffices");
});

test("r1598 TriggerTrap: TrapResets → reset trigger, trap stays armed (:65–67)", () => {
	const h = mk({ resets: true });
	assert.equal(h.triggerTrap(0, 7), true);
	assert.equal(h.Trapped, 1, "resetting trap stays armed");
	assert.deepEqual(
		h._triggers.map((t) => [t.triggerID, t.param1]),
		[
			[TRIGGER.reset, 42], // own global id
			[TRIGGER.entered, 7],
			[TRIGGER.traptriggered, 7],
		],
		"reset first, then entered + traptriggered last (:72–75)",
	);
});

test("r1598 TriggerTrap: one-off (non-resetting) disarms, except bg2 'muck' without RULES_3ED (:68–71)", () => {
	const h = mk({ resets: false });
	assert.equal(h.triggerTrap(0, 7), true);
	assert.equal(h.Trapped, 0, "one-off trap disarms");
	assert.deepEqual(
		h._triggers.map((t) => t.triggerID),
		[TRIGGER.entered, TRIGGER.traptriggered],
		"no reset trigger",
	);

	// the ar1401 lava-floor hack: scriptName 'muck' keeps the trap armed in non-3ED games
	const muck = mk({ resets: false, scriptName: "muck" });
	muck.triggerTrap(0, 7);
	assert.equal(muck.Trapped, 1, "'muck' does not disarm without RULES_3ED");

	const muck3ed = mk({ resets: false, scriptName: "muck", features: new Set([GFFlags.RULES_3ED]) });
	muck3ed.triggerTrap(0, 7);
	assert.equal(muck3ed.Trapped, 0, "RULES_3ED disarms even 'muck'");
});

test("r1598 VisibleTrap: Trapped && possibleToSeeTrap && Scripts[0] && (seeAll || TrapDetected) (:248–252)", () => {
	const h = mk();
	h.possibleToSeeTrap = () => true;
	assert.equal(h.visibleTrap(false), false, "not detected yet");
	h.TrapDetected = 1;
	assert.equal(h.visibleTrap(false), true);
	assert.equal(h.visibleTrap(true), true);
	h.possibleToSeeTrap = () => false;
	assert.equal(h.visibleTrap(true), false, "seeAll does not bypass possibleToSeeTrap");
	h.possibleToSeeTrap = () => true;
	h.Scripts = [];
	assert.equal(h.visibleTrap(true), false, "no script → not a visible trap");
});
