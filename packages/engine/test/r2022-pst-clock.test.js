// SPDX-License-Identifier: GPL-2.0-or-later
// r2022 — PST's clock dial. The shared `Clock.py` and PST's share their function names and nothing
// else: the shared one animates CGEAR and moves a CDIAL hand over a 24-hour dial (tooltip 16041),
// PST's animates WMTIME, unpauses on press instead of pausing, and publishes a 12-hour clock as the
// CLOCK_HOUR / CLOCK_MINUTE / CLOCK_AMPM tokens. GemRB loads the name per game type
// (GUIScript.cpp:13253–13266), so `GAME_SCRIPT_MODULES.pst.Clock` is what PST resolves.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import * as Shared from "../src/GUIScripts/Clock.js";
import * as Pst from "../src/GUIScripts/pst/Clock.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/** A facade with the five seams the dial touches, over real controls. */
function fakeSvc({ time = 0, top = null } = {}) {
	const tokens = new Map();
	const calls = [];
	const actionsWindow = {
		controls: new Map(),
		getControl(id) {
			if (!this.controls.has(id)) {
				const button = new Button(new Region(0, 0, 20, 20));
				button.controlId = id;
				this.controls.set(id, button);
			}
			return this.controls.get(id);
		},
	};
	const views = new Map([["ACTWIN", actionsWindow]]);
	if (top) views.set("WIN_TOP", top);
	const frame = { Frame: { x: 0, y: 0, w: 8, h: 8 }, getPalette: () => null };
	const cycle = {
		fps: 0,
		flags: 0,
		gameAnimation: false,
		currentFrame: () => frame,
		nextFrame: () => null,
		getFrame: () => frame,
	};
	const gs = {
		getString: (ref) => `str${ref}`,
		// GUIScript.SetAnimation needs a BAM with a cycle (GUIScript.cpp:3622–3630).
		gameData: {
			getFactoryResource: () => ({ fps: 0, getCycle: () => cycle }),
		},
	};
	return {
		svc: {
			gs,
			calls,
			tokens,
			getView: (name, id = 0) => views.get(name) ?? null,
			GetGameTime: () => time,
			SetToken: (name, value) => tokens.set(name, value),
			gamePause: (mode, flag) => calls.push(["gamePause", mode, flag]),
			getString: (ref) => `str${ref}`,
		},
		actionsWindow,
	};
}

test("r2022 the pst overlay resolves PST's Clock, and the shared dial stays for the others", () => {
	assert.equal(resolveGuiScriptModule("pst", "Clock"), Pst);
	assert.equal(resolveGuiScriptModule("bg2", "Clock"), Shared);
	assert.equal(resolveGuiScriptModule("iwd2", "Clock"), Shared);
	// Same names, different laws: the shared module has no CLOCK_* token builder.
	assert.equal(typeof Shared.setPSTGamedaysAndHourToken, "undefined");
	assert.equal(typeof Pst.setPSTGamedaysAndHourToken, "function");
	assert.equal(typeof Pst.createClockButton, "function");
	assert.equal(typeof Pst.updateClock, "function");
});

test("r2022 the PST clock is a 12-hour day: hours (7200), 300-second hours, 5-second minutes", () => {
	const cases = [
		[0, "0", "00", "AM"],
		[299, "0", "59", "AM"],
		[300, "1", "00", "AM"],
		[3300, "11", "00", "AM"],
		[3600, "0", "00", "PM"], // noon folds to 0 PM, upstream's own arithmetic
		[7200, "0", "00", "AM"], // the next game day
		[7500, "1", "00", "AM"],
	];
	for (const [time, hour, minute, ampm] of cases) {
		const { svc } = fakeSvc({ time });
		const out = Pst.setPSTGamedaysAndHourToken(svc);
		assert.deepEqual(
			[svc.tokens.get("CLOCK_HOUR"), svc.tokens.get("CLOCK_MINUTE"), svc.tokens.get("CLOCK_AMPM")],
			[hour, minute, ampm],
			`t=${time}`,
		);
		assert.equal(out.hours, Number(hour));
		assert.equal(out.minutes, Number(minute));
	}
	// The minute token is '%02d' — one digit for 0–9, two for 10–59.
	const { svc } = fakeSvc({ time: 300 * 5 + 5 * 7 });
	Pst.setPSTGamedaysAndHourToken(svc);
	assert.equal(svc.tokens.get("CLOCK_MINUTE"), "07");
});

test("r2022 CreateClockButton binds WMTIME, unpauses and refreshes (:10–18)", () => {
	ScriptEngine.GUIDict.clear();
	const { svc, actionsWindow } = fakeSvc();
	const button = new Button(new Region(0, 0, 20, 20));
	button.controlId = 0;
	Pst.createClockButton(svc, button);
	// :11–13 — the animation, then LOCKED, then a plain PICTURE flag word.
	assert.equal(button.state, ButtonState.LOCKED);
	// OP_SET replaces the flag word with PICTURE alone (Button.cpp:SetFlags OP_SET), which is
	// what upstream's `SetFlags(IE_GUI_BUTTON_PICTURE, OP_SET)` means.
	assert.equal(button.flags, ButtonFlags.PICTURE);
	// :14 — the press is GamePause(2, 0), the "unpause once" mode (Interface::GamePause).
	button.performAction(ControlAction.Click);
	assert.deepEqual(svc.calls.at(-1), ["gamePause", 2, 0]);
	// :15 — hovering runs UpdateClock, which paints the tooltip from strref 65027.
	button.performAction(ControlAction.HoverBegin);
	assert.equal(actionsWindow.getControl(0).tooltipText(), "str65027");
	// :16 — the tokens exist before the first UpdateClock resolves the window.
	assert.equal(svc.tokens.get("CLOCK_AMPM"), "AM");
});

test("r2022 UpdateClock enables the way back only while a top window is up (:35–45)", () => {
	const closed = fakeSvc();
	Pst.updateClock(closed.svc);
	assert.equal(
		closed.actionsWindow.getControl(2).state,
		ButtonState.DISABLED,
		":44 no WIN_TOP → DISABLED",
	);
	const opened = fakeSvc({ top: {} });
	Pst.updateClock(opened.svc);
	assert.equal(
		opened.actionsWindow.getControl(2).state,
		ButtonState.UNPRESSED,
		":41 WIN_TOP up → ENABLED",
	);
	// Both runs publish the clock tokens as a side effect (:37).
	assert.equal(opened.svc.tokens.has("CLOCK_HOUR"), true);
	assert.equal(closed.svc.tokens.has("CLOCK_HOUR"), true);
});

test("r2022 a missing ACTWIN clock is a named refusal, not a TypeError (rule 12)", () => {
	const svc = {
		gs: { getString: (ref) => `str${ref}` },
		getView: () => null,
		GetGameTime: () => 0,
		SetToken: () => {},
	};
	assert.equal(Pst.updateClock(svc), null);
});
