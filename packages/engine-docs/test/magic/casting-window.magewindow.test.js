// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/magic/casting-window.md, the last "line-claim": InitMageWindow's
// contingencies button (GUIMG.py:61–78) — control **55** classic, **59** on the EEs, and the
// CountEffects arm that hides or disables it.
//   Button = MageWindow.GetControl(55); if IsAnyEE(): Button = MageWindow.GetControl(59)
//   OnPress(OpenContingenciesWindow)
//   if CountEffects(pc, "CastSpellOnCondition", -1, -1) + CountEffects(pc, "Sequencer:Store", -1, -1) == 0:
//       EE      → SetVisible(False)
//       classic → SetState(IE_GUI_BUTTON_DISABLED), SetText(None)
//   else: SetState(IE_GUI_BUTTON_ENABLED), SetText(34586); EE → SetVisible(True)
// Mapping to the port (GUIScripts/GUIMG.js:131–162): `InitMageWindow`↔`initMageWindow`, `GetControl`↔
// `window.getControl`, `IsAnyEE`↔`isAnyEE` (GameCheck.js), `CountEffects`↔`countEffects`
// (plugins/GUIScript/GUIScript.js, the same binding casting-window.test.js drives), `SetVisible`↔
// `setVisible`, `SetState`↔`setState`, `SetText`↔`setText` through `setTextRef`.
// The scene is the port's own GUI core, not a stub: a real `Window` with two real `Button`s at ids
// 55 and 59, and a real `Actor` whose `EffectQueue` holds the effects — so the count that decides
// the branch comes from the real queue, and the state asserted is the real button's. Only the game
// seam (id → actor) and the string table are fixtures, exactly as in casting-window.test.js.
// `initMageWindow` runs on to `updateMageWindow` with no pc book to page through (no controls 3–14
// or 27+, no PCStats), which is why the pc here carries an empty spellbook.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, buildFxOpcodes, Effect, EffectQueue, OpcodeRegistry } from "@gemrb-js/engine";
import { Button, ButtonState } from "@gemrb-js/engine/core/GUI/Button.js";
import { Window } from "@gemrb-js/engine/core/GUI/Window.js";
import { initMageWindow } from "@gemrb-js/engine/GUIScripts/GUIMG.js";
import { Region } from "@gemrb-js/formats/core/Region.js";

/** An actor whose queue holds [opcode, Parameter2] rows in the two counted effects. */
function actorWith(rows) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({ 232: "CastSpellOnCondition", 274: "Sequencer:Store" });
	const services = {
		opcodeFlags: (op) => reg.getOpcodeFlags(op),
		getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
		resolveEffect: (ref) => reg.resolveEffect(ref),
		roll: () => 1,
		getGameTime: () => 0,
	};
	const actor = new Actor(services);
	actor.fxqueue = new EffectQueue(services);
	actor.fxqueue.setOwner(actor);
	for (const [opcode, parameter2] of rows) {
		actor.fxqueue.addEffect(
			Object.assign(new Effect(), {
				Opcode: opcode,
				Parameter1: 0,
				Parameter2: parameter2,
				TimingMode: 0,
				Duration: 100,
				Power: 0,
				CasterID: 0,
			}),
		);
	}
	// updateMageWindow pages the pc's book; an empty book keeps it to the nine level buttons
	actor.spellbook = {
		getMemorizableSpellsCount: () => 0,
		getMemorizedSpellsCount: () => 0,
		getMemorizedSpell: () => null,
		getKnownSpellsCount: () => 0,
		getKnownSpell: () => null,
	};
	return actor;
}

/**
 * A real window carrying only the given control ids. The two packs share no id: the EE window has
 * the contingencies button at 59 and its level radios at 61–69, the classic one has 55 and 56–64 —
 * so a window holding both 55 and 59 is *not* a classic window (59 would be the level radio at
 * 56 + 3, and `initMageWindow` would select it). Each test builds the window its game has.
 */
function windowWith(ids) {
	const win = new Window(new Region(0, 0, 640, 480));
	const buttons = new Map();
	for (const id of ids) {
		const button = new Button(new Region(0, 0, 20, 20));
		button.controlId = id;
		win.addSubview(button);
		buttons.set(id, button);
	}
	return { win, buttons };
}

/** The GUIScript seam: game family, selected pc, id lookups and the string table. */
function services(gameType, pc) {
	const game = {
		getSelectedPCSingle: () => pc,
		findPC: () => pc,
		getActorByGlobalID: () => pc,
	};
	const gs = {
		getGame: () => game,
		getString: (ref) => `#${ref}`,
		gameData: { loadTable: () => null, getFactoryResource: () => null, getSpell: () => null },
	};
	return {
		gameType,
		game,
		gs,
		gameData: gs.gameData,
		getVar: () => 0,
		SetToken: () => {},
		getString: (ref) => `#${ref}`,
	};
}

test("the EE takes control 59 and hides it when no contingency or sequencer effect is live", () => {
	const pc = actorWith([]);
	const { win, buttons } = windowWith([55, 59, 69]);
	initMageWindow(win, services("bg2ee", pc));
	const c59 = buttons.get(59);
	assert.equal(c59.isVisible(), false, "CountEffects sum 0 hides the EE button (GUIMG.py:69–72)");
	// control 55 is in the same window and is *not* the one the EE code touches
	const c55 = buttons.get(55);
	assert.equal(c55.isVisible(), true, "55 is the classic id; the EE branch never reads it");
	assert.equal(c55.state, ButtonState.ENABLED);
});

test("the EE shows control 59 with string 34586 once one sequencer effect exists", () => {
	const pc = actorWith([[274, 5]]);
	const { win, buttons } = windowWith([55, 59, 69]);
	initMageWindow(win, services("bg2ee", pc));
	const c59 = buttons.get(59);
	assert.equal(c59.isVisible(), true);
	assert.equal(c59.state, ButtonState.UNPRESSED, "IE_GUI_BUTTON_ENABLED is state 0");
	assert.equal(c59.queryText(), "#34586", "SetText(34586) resolves through the string table");
});

test("the classic engine disables and blanks control 55 instead of hiding it", () => {
	const pc = actorWith([]);
	const { win, buttons } = windowWith([55]);
	initMageWindow(win, services("bg2", pc));
	const c55 = buttons.get(55);
	assert.equal(c55.state, ButtonState.DISABLED, "SetState(IE_GUI_BUTTON_DISABLED) is 3");
	assert.equal(c55.queryText(), "", "SetText(None) empties the caption");
	assert.equal(c55.isVisible(), true, "the classic arm never calls SetVisible");
});

test("one CastSpellOnCondition record enables control 55 on a classic engine", () => {
	const pc = actorWith([[232, 7]]);
	const { win, buttons } = windowWith([55]);
	initMageWindow(win, services("bg2", pc));
	const c55 = buttons.get(55);
	assert.equal(c55.state, ButtonState.UNPRESSED);
	assert.equal(c55.queryText(), "#34586");
});

test("BG1:EE has the button at 55, as the classic window, and its own number for the text", () => {
	const pc = actorWith([[274, 5]]);
	const { win, buttons } = windowWith([55]);
	initMageWindow(win, services("bgee", pc));
	const c55 = buttons.get(55);
	assert.equal(c55.isVisible(), true);
	assert.equal(c55.queryText(), "#24195", "34586 is another text in that game (BGEE-TEXT-1)");
});

test("IWDPLACE-1: the mage uses all three prepared rows and four known rows per page", () => {
	const { win, buttons } = windowWith([20, 51, 58, 59, 69]);
	initMageWindow(win, services("iwdee", actorWith([])));
	assert.equal(buttons.get(20).varName, "Memorized");
	assert.equal(buttons.get(20).getValue(), 17);
	for (const id of [51, 58]) {
		assert.ok(win.getControl(id));
		assert.equal(buttons.get(id).state, ButtonState.LOCKED);
	}
	assert.equal(buttons.get(59).isVisible(), false);
});
