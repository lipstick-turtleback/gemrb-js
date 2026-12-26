// SPDX-License-Identifier: GPL-2.0-or-later
// r1821 — `PulsateBorder`: the lambda inside GameControl::OnMouseOver
// (GameControl.cpp:1308–1319), which used to be an unwired host seam
// (`services.pulsateBorder` with `null` on both sides of boot) so a party
// member's portrait button never pulsed. Ported as engine code: the window is
// `GetWindow(0, "PORTWIN")` (GUIScriptInterface.cpp:39–43), the control is
// `GetControl<Button>(InParty - 1, win)` (GUIScriptInterface.cpp:38–42) and the
// law itself is `pulsatePortraitBorder`.
//
// The law, in upstream's order:
//   if (!lastActor || !lastActor->InParty) return;
//   const Window* win = GetWindow(0, "PORTWIN");            if (!win) return;
//   Button* btn = GetControl<Button>(lastActor->InParty - 1, win); if (!btn) return;
//   bool selected = lastActor->IsSelected();
//   if (!selected) btn->EnableBorder(0, enable);
//   btn->EnablePulsating(enable);

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { GameControl, pulsatePortraitBorder } from "../src/core/GUI/GameControl.js";

const button = () => {
	const btn = new Button(new Region(0, 0, 20, 20));
	// ButtonBorder[0] is upstream's selection border (Button.h:55–63): SetBorder
	// installs it, and EnableBorder toggles it.
	btn.borders[0] = { enabled: false };
	return btn;
};
const actor = (InParty, selected) => ({ InParty, isSelected: () => selected });

test("r1821 PulsateBorder: an unselected party member gets border + pulse (GameControl.cpp:1316–1318)", () => {
	const btn = button();
	pulsatePortraitBorder(actor(1, false), true, btn);
	assert.equal(btn.borders[0].enabled, true, "EnableBorder(0, true)");
	assert.equal(btn.pulseBorder, true, "EnablePulsating(true)");

	pulsatePortraitBorder(actor(1, false), false, btn);
	assert.equal(btn.borders[0].enabled, false, "hover out: EnableBorder(0, false)");
	assert.equal(btn.pulseBorder, false, "hover out: EnablePulsating(false)");
});

test("r1821 PulsateBorder: a selected member keeps its border, only the pulse toggles (:1316–1318)", () => {
	const btn = button();
	btn.borders[0].enabled = true; // already on: the selected branch must not touch it
	pulsatePortraitBorder(actor(2, true), false, btn);
	assert.equal(btn.borders[0].enabled, true, "selected → EnableBorder is skipped");
	assert.equal(btn.pulseBorder, false, "EnablePulsating still runs");
});

test("r1821 PulsateBorder: non-party actors and non-buttons are no-ops (:1309, :1314)", () => {
	const btn = button();
	btn.borders[0].enabled = true;
	pulsatePortraitBorder(actor(0, false), false, btn);
	assert.equal(btn.borders[0].enabled, true, "not in the party");
	assert.equal(btn.pulseBorder, false);
	// GetControl<Button>'s dynamic_cast fails for whatever else sits at that scripting id.
	// The port checks structurally (a Button is the only control with both methods; see
	// the cycle note on pulsatePortraitBorder), so a plain control is the non-Button case.
	const plainControl = { controlId: 1 };
	assert.doesNotThrow(() => pulsatePortraitBorder(actor(1, false), false, plainControl));
	let called = false;
	const halfButton = { enablePulsating: () => (called = true) };
	pulsatePortraitBorder(actor(1, false), false, halfButton);
	assert.equal(called, false, "a control without the border method is not a Button");
	assert.doesNotThrow(() => pulsatePortraitBorder(actor(1, false), false, null));
});

test("r1821 PulsateBorder: the method needs a window and a party actor", () => {
	const gc = new GameControl(new Region(), { game: { selected: [] } });
	assert.doesNotThrow(() => gc.pulsateBorder(null, true, {}));
	assert.doesNotThrow(() => gc.pulsateBorder(actor(0, false), true, {}));
	// no PORTWIN in a headless run: the lookup returns null and the method stops
	assert.doesNotThrow(() => gc.pulsateBorder(actor(1, false), true, null));
});
