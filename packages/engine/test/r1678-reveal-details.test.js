// r1678 — BG2:EE "Reveal Details": the right-pane magnifier and Tab keep the
// container/door highlights on.
//
// Oracle + deviation: GemRB has no persistent highlight toggle. The same flag pair it
// uses for the ALT modifier (GameControl.cpp:587–590) and for a two-finger touch
// (:1569–1572, cleared on touch-up unless ALT, :1591–1595) is what the EE scene draws
// from, through Map::DrawHighlightables (Map.cpp:728–771) reading
// DEBUG_SHOW_CONTAINERS / DEBUG_SHOW_DOORS. The port adds the two EE entry points on
// top of that law — the authored sidebar button (tooltip strref 74260) and Tab held —
// so this file pins both, plus the flags the host asks a frame to draw with.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MOD, setModState } from "../src/core/GUI/EventMgr.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { bindRevealDetails } from "../src/GUIScripts/PortraitWindow.js";

const CONTAINERS = 0x02; // GameControl.h DEBUG_SHOW_CONTAINERS
const DOORS = 0x04; // GameControl.h DEBUG_SHOW_DOORS

/** A GameControl with the minimum services these paths read. */
function control(services = {}) {
	GameControl.DebugFlags = 0;
	setModState(GEM_MOD.ALT, false);
	const gc = new GameControl(new Region(0, 0, 1024, 768), {
		displayHeadHPNames: () => {},
		...services,
	});
	// GameControl.cpp:689 — `if (!window || window->IsDisabled() || (Flags() & IgnoreEvents))
	// return false;`: the gate reads the *game window* (Interface.cpp:879 attaches the control
	// to it with `attachGameControl`), not the control's own flag. r1694e removed the port's
	// `services.ignoreEvents` stand-in, so the pin has to give the control a live window.
	gc.window ??= { isDisabled: () => false };
	return gc;
}

test("toggleRevealDetails flips the container/door pair the ALT modifier uses", () => {
	const gc = control();
	assert.equal(gc.revealDetails, false, "off until the button is pressed");
	assert.equal(gc.mapDebugFlags(), 0);

	assert.equal(gc.toggleRevealDetails(), true, "first press turns it on");
	assert.ok(gc.mapDebugFlags() & CONTAINERS, "containers highlighted");
	assert.ok(gc.mapDebugFlags() & DOORS, "doors highlighted");

	assert.equal(gc.toggleRevealDetails(), false, "second press turns it off");
	assert.equal(gc.mapDebugFlags(), 0, "no highlight flags left");
});

test("mapDebugFlags is DrawSelf's expression: DebugFlags plus ModState(GEM_MOD_ALT) (GameControl.cpp:587–590)", () => {
	const gc = control();
	assert.equal(gc.mapDebugFlags(), 0);
	setModState(GEM_MOD.ALT, true);
	assert.equal(gc.mapDebugFlags(), CONTAINERS | DOORS, "Alt alone highlights");
	gc.toggleRevealDetails();
	setModState(GEM_MOD.ALT, false);
	assert.equal(gc.mapDebugFlags(), CONTAINERS | DOORS, "the toggle survives Alt going up");
	setModState(GEM_MOD.ALT, false);
});

test("Tab takes the highlight flags while held and gives them back on release", () => {
	const gc = control();
	// the upstream gate: no window, a disabled window, or the control's own IgnoreEvents all
	// refuse the key (GameControl.cpp:689)
	{
		const bare = new GameControl(new Region(0, 0, 10, 10), {});
		assert.equal(bare.dispatchEvent({ keycode: GEM_KEY.TAB }), false, "no window → refused");
	}
	{
		const disabled = control();
		disabled.window = { isDisabled: () => true };
		assert.equal(
			disabled.dispatchEvent({ keycode: GEM_KEY.TAB }),
			false,
			"a disabled game window (a top window is open) refuses",
		);
	}
	// press: unlike GemRB (names only, GameControl.cpp:687–701) the EE key also reveals
	assert.equal(gc.dispatchEvent({ keycode: GEM_KEY.TAB }), true);
	assert.equal(gc.tabReveal, true, "taken transiently");
	assert.equal(gc.mapDebugFlags(), CONTAINERS | DOORS);

	assert.equal(gc.onKeyRelease({ keycode: GEM_KEY.TAB }), true);
	assert.equal(gc.tabReveal, false);
	assert.equal(gc.mapDebugFlags(), 0, "released: nothing highlighted");
});

test("releasing Tab never clears a highlight the sidebar button switched on", () => {
	const gc = control();
	gc.toggleRevealDetails(); // permanent
	gc.dispatchEvent({ keycode: GEM_KEY.TAB });
	assert.equal(gc.tabReveal, true, "the held state also applies while the toggle is on");
	assert.equal(gc.onKeyRelease({ keycode: GEM_KEY.TAB }), true);
	assert.equal(gc.revealDetails, true, "the permanent state survives Tab");
	assert.equal(gc.mapDebugFlags(), CONTAINERS | DOORS);
});

test("EE reveal inputs preserve the underlying GemRB door flags", () => {
	const gc = control();
	GameControl.DebugFlags = DOORS;
	try {
		gc.dispatchEvent({ keycode: GEM_KEY.TAB });
		gc.toggleRevealDetails();
		// GameControl.cpp:1155–1157 tests the modifier *before* the key switch, so a CTRL+TAB
		// release is the cheat machine's and never reaches `DisplayHeadHPNames(false)`: the held
		// Tab reveal therefore stays up until a plain Tab release (upstream's own quirk, W19-S5-07).
		assert.equal(gc.onKeyRelease({ keycode: GEM_KEY.TAB }, GEM_MOD.CTRL), false);
		assert.equal(gc.tabReveal, true, "the cheat release leaves the held reveal alone");
		assert.equal(gc.mapDebugFlags(), CONTAINERS | DOORS);
		assert.equal(gc.onKeyRelease({ keycode: GEM_KEY.TAB }), true);
		assert.equal(gc.tabReveal, false);
		gc.toggleRevealDetails();
		assert.equal(gc.mapDebugFlags(), DOORS, "the authored DebugFlags survive both reveals");
	} finally {
		GameControl.DebugFlags = 0;
	}
});

test("the authored right-pane magnifier is bound on EE and drives the toggle", () => {
	const bound = [];
	const control9 = {
		setTooltip: (t) => bound.push(["tooltip", t]),
		setAction: (kind, fn) => bound.push([kind, fn]),
		setState: (state) => {
			control9.state = state;
		},
	};
	const control10 = {
		setVisible: (visible) => {
			control10.visible = visible;
		},
	};
	const win = { getControl: (id) => ({ 9: control9, 10: control10 })[id] ?? null };
	let on = false;
	const svc = {
		isEE: true,
		gs: { getString: (ref) => (ref === 74260 ? "Highlight" : "") },
		isRevealingDetails: () => on,
		toggleRevealDetails: () => {
			on = !on;
			return on;
		},
	};
	assert.equal(bindRevealDetails(win, svc), true, "the EE magnifier is bound");
	assert.deepEqual(bound[0], ["tooltip", "Highlight"], "authored tooltip strref 74260");
	const click = bound.find(([kind]) => kind === ControlAction.Click)[1];
	assert.equal(control10.visible, false, "the touch screen's selection button is not shown");
	assert.equal(control9.state, ButtonState.UNPRESSED, "dark while the mode is off");
	click();
	assert.equal(on, true, "the button flips the engine state");
	assert.equal(control9.state, ButtonState.SELECTED, "and stays lit");
	control9.state = ButtonState.UNPRESSED;
	bindRevealDetails(win, svc);
	assert.equal(control9.state, ButtonState.SELECTED, "a pane built anew shows the same state");
	click();
	assert.deepEqual([on, control9.state], [false, ButtonState.UNPRESSED], "a second click ends it");

	// Classic BG2 has no such control in the pack: nothing is bound (no invention).
	const skipped = [];
	assert.equal(
		bindRevealDetails(
			{ getControl: () => ({ setTooltip() {}, setAction: () => skipped.push(1) }) },
			{ isEE: false, gs: {} },
		),
		false,
		"non-EE leaves the control alone",
	);
	assert.deepEqual(skipped, []);
});
