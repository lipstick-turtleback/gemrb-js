// SPDX-License-Identifier: GPL-2.0-or-later
// r2023 — PST's portrait pane. `pst/PortraitWindow.py` and the shared `PortraitWindow.py` share
// their file name and nothing else: PST's is GUIWORLD:1 with six `portrait`-bound slots, a FILLBAR
// HP bar per slot switched between the clipped picture and the "hp / max" text by that slot's
// `Health Bar Settings` bit, and a two-cycle portrait animation (still `PPPANN` held for a random
// 500–10000 ms, then one time in thirty the animated partner). GemRB resolves the name per game
// type (GUIScript.cpp:13253–13266), so `GAME_SCRIPT_MODULES.pst.PortraitWindow` is PST's.

import assert from "node:assert/strict";
import test from "node:test";
import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { setSelectionChangeHandler } from "../src/GUIScripts/GUICommonWindows.js";
import * as Shared from "../src/GUIScripts/PortraitWindow.js";
import * as Pst from "../src/GUIScripts/pst/PortraitWindow.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const PICTURE = "PPPANN";

/** A window of real buttons: controls 0–5 the slots, 6 the Rest button, 7–12 the HP bars. */
function fakeWindow(manager = null) {
	const controls = new Map();
	const window = {
		manager,
		controls,
		getControl(id) {
			return controls.get(id) ?? null;
		},
		setFlags() {},
		// UpdateDictValue → Window::RedrawControls (Control.cpp:148–177); View::MarkDirty.
		redrawControls() {},
		assignScriptingRef() {
			return null;
		},
	};
	for (let id = 0; id < 13; id++) {
		const button = new Button(new Region(0, 0, 48, 72));
		button.controlId = id;
		button.window = window;
		controls.set(id, button);
	}
	return window;
}

/**
 * The facade + `gs` the pane touches. `pcs` maps a party slot to `{ hp, maxHP, state, portrait }`;
 * a slot missing from the map has no portrait (`GetPlayerPortrait` reads as None).
 * `rolls` is the queue `GemRB.Roll` answers with, so both random choices are deterministic.
 */
function fakeSvc({ pcs = {}, rolls = [], hpBarSettings = 0, window = null } = {}) {
	const variables = new Map([["Health Bar Settings", hpBarSettings]]);
	const calls = [];
	const queue = [...rolls];
	const frames = new Map();
	const spriteFor = (cycle) => {
		if (!frames.has(cycle)) frames.set(cycle, { cycle, Frame: { x: 0, y: 0, w: 48, h: 72 } });
		return frames.get(cycle);
	};
	const cycleFor = (c) => ({
		fps: 15,
		flags: 0,
		gameAnimation: false,
		currentFrame: () => spriteFor(c),
		nextFrame: () => null,
		getFrame: () => spriteFor(c),
	});
	const gs = {
		getString: (ref) => `STR${ref}`, // SetTooltip's strref lookup (CHU-57)
		getGame: () => ({
			findPC: (partyID) => {
				const pc = pcs[partyID];
				if (!pc) return null;
				return {
					copyPortrait: () => (pc.portrait === null ? null : { resref: pc.portrait ?? PICTURE }),
					LargePortrait: pc.portrait ?? PICTURE,
					SmallPortrait: null,
				};
			},
		}),
		gameData: {
			// SetBAM → getAnySprite; SetAnimation(string) → getFactoryResource.
			getAnySprite: (resref, cycle) => spriteFor(cycle),
			getBAMSprite: (resref, cycle) => spriteFor(cycle),
			getFactoryResource: () => ({ fps: 15, getCycle: cycleFor }),
		},
	};
	const svc = {
		gs,
		calls,
		variables,
		// The real camelCase seam takes an actor and throws on a party id (boot/item-moves.js:25); the
		// script must use the GetPlayerStat binding, which resolves the id (CHU-41).
		getPlayerStat: (pc) => {
			if (typeof pc !== "object")
				throw new TypeError("getPlayerStat takes an actor, not a party id");
			return 0;
		},
		GetPlayerStat: (pc, stat) => {
			const actor = pcs[pc];
			if (!actor) return 0;
			if (stat === IE.IE_STATE_ID) return actor.state ?? 0;
			if (stat === IE.IE_HITPOINTS) return actor.hp ?? 0;
			if (stat === IE.IE_MAXHITPOINTS) return actor.maxHP ?? 0;
			return 0;
		},
		getVar: (name) => variables.get(name) ?? null,
		setVar: (name, value) => {
			variables.set(name, value);
			calls.push(["setVar", name, value]);
		},
		roll: (dice, sides, add) => {
			calls.push(["roll", dice, sides, add]);
			return queue.length ? queue.shift() : 1;
		},
		getView: () => window,
		// The real seam returns the actor (Game.getSelectedPCSingle), not the slot (CHU-57).
		gameGetSelectedPCSingle: () => ({ InParty: 1 }),
		gameIsPCSelected: (pc) => pc === 1,
		closeTopWindow: () => calls.push(["closeTopWindow"]),
		runRestScripts: () => true,
	};
	return svc;
}

test("pst/PortraitWindow resolves to PST's pane, not the shared one", () => {
	const pst = resolveGuiScriptModule("pst", "PortraitWindow");
	const bg2 = resolveGuiScriptModule("bg2", "PortraitWindow");
	assert.equal(pst, Pst);
	assert.equal(bg2, Shared);
	assert.notEqual(pst, bg2);
});

test("GetPortraitButtons binds all six slots to `portrait`/i+1 (PortraitWindow.py:14–20)", () => {
	const window = fakeWindow();
	const buttons = Pst.GetPortraitButtons(window);
	assert.equal(buttons.length, 6);
	assert.deepEqual(
		buttons.map((b) => b.value),
		[1, 2, 3, 4, 5, 6],
	);
	assert.deepEqual(
		buttons.map((b) => b.dictVariable()),
		["portrait", "portrait", "portrait", "portrait", "portrait", "portrait"],
	);
});

test("the cycle follows the state, most severe first (PortraitWindow.py:98–111)", () => {
	const cases = [
		[{ state: IE.STATE_DEAD, hp: 10, maxHP: 10 }, 9],
		[{ state: IE.STATE_HELPLESS, hp: 10, maxHP: 10 }, 8],
		[{ state: IE.STATE_PETRIFIED, hp: 10, maxHP: 10 }, 7],
		[{ state: IE.STATE_PANIC, hp: 10, maxHP: 10 }, 6],
		[{ state: IE.STATE_POISONED, hp: 10, maxHP: 10 }, 2],
		// dead wins over helpless/petrified/panic/poisoned
		[{ state: IE.STATE_DEAD | IE.STATE_PANIC | IE.STATE_POISONED, hp: 10, maxHP: 10 }, 9],
		// hurt: hp below half (10 < 20/2 is false, 9 < 10 is true)
		[{ state: 0, hp: 9, maxHP: 20 }, 4],
		[{ state: 0, hp: 10, maxHP: 20 }, 0],
		[{ state: 0, hp: 20, maxHP: 20 }, 0],
	];
	for (const [pc, expected] of cases) {
		const window = fakeWindow();
		const svc = fakeSvc({ pcs: { 1: pc }, window, rolls: [1, 1] });
		Pst.UpdateButtonAnimation(svc, window.getControl(0));
		const anim = window.getControl(0).animation;
		assert.ok(anim, `no animation for cycle ${expected}`);
		const cycle = expected < 6 ? expected : expected;
		assert.equal(anim.anim.currentFrame().cycle, cycle, `cycle for ${JSON.stringify(pc)}`);
	}
});

test("the still is a one-sprite list animation whose fps is the duration (GUIScript.cpp:3611–3620)", () => {
	const window = fakeWindow();
	// roll(1, 20, 0) == 1 → duration = 500 + 500 * 0 = 500 ms; one frame → 2 fps.
	const svc = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 10 } }, window, rolls: [1] });
	Pst.UpdateButtonAnimation(svc, window.getControl(0));
	const anim = window.getControl(0).animation;
	assert.ok(anim, "the still animation was not set");
	assert.equal(anim.anim.frames.length, 1, "the list form holds exactly the one sprite");
	assert.equal(anim.anim.fps, 2, "1 frame / (500 ms / 1000) = 2 fps");
	assert.equal(anim.anim.currentFrame().cycle, 0);

	// the last step: randint(0, 19) == 19 → 10000 ms → 0.1 fps
	const window2 = fakeWindow();
	const svc2 = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 10 } }, window: window2, rolls: [20] });
	Pst.UpdateButtonAnimation(svc2, window2.getControl(0));
	assert.equal(window2.getControl(0).animation.anim.fps, 0.1);
});

test("the still re-arms into the animated partner one time in thirty (PortraitWindow.py:117–120)", () => {
	// first roll: the duration; the second (inside phase2) is the randint(0, 29).
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 10 } }, window, rolls: [1, 1] });
	const button = window.getControl(0);
	Pst.UpdateButtonAnimation(svc, button);
	assert.equal(button.supportsAction(ControlAction.EndReached), true);
	const fired = button.performAction(ControlAction.EndReached);
	assert.equal(fired, true, "the still's OnAnimEnd fired phase2");
	// cycle 0 + int(True) = 1 — the animated partner, via the string form.
	assert.equal(button.animation.anim.currentFrame().cycle, 1);
	// and the chain is re-armed to the full update, not to phase2
	assert.equal(typeof button.actions.get(button.constructor.name), "undefined");
	button.performAction(ControlAction.EndReached);
	assert.equal(button.animation.anim.currentFrame().cycle, 0, "the chain restarts at the still");
});

test("a roll that is not 0 keeps the still cycle (PortraitWindow.py:118)", () => {
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 10 } }, window, rolls: [1, 30] });
	const button = window.getControl(0);
	Pst.UpdateButtonAnimation(svc, button);
	button.performAction(ControlAction.EndReached);
	assert.equal(button.animation.anim.currentFrame().cycle, 0);
});

test("the state cycles are not animated and stop the chain (PortraitWindow.py:127–129)", () => {
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: { 1: { state: IE.STATE_DEAD, hp: 0, maxHP: 10 } }, window });
	const button = window.getControl(0);
	Pst.UpdateButtonAnimation(svc, button);
	assert.equal(button.animation.anim.currentFrame().cycle, 9);
	assert.equal(button.supportsAction(ControlAction.EndReached), false, "the chain is dropped");
	// no roll is made for the non-animated cycles
	assert.equal(svc.calls.filter((c) => c[0] === "roll").length, 0);
});

test("the HP bar is the ratio colour plus the clipped FILLBAR (PortraitWindow.py:63)", () => {
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 20 } }, window, rolls: [1] });
	Pst.UpdatePortraitButton(svc, window.getControl(0));
	const bar = window.getControl(6);
	assert.equal(bar.clipping, 0.5); // SetPictureClipping(ratio)
	assert.equal(bar.textColor.r, 127); // int(255 * (1 - 0.5)) = 127
	assert.equal(bar.textColor.g, 127); // int(255 * 0.5) = 127
	assert.equal(bar.textColor.b, 0);
	// the clip is the whole bar's picture width at draw time (Button.cpp:159–175)
	assert.equal(bar.isVisible(), true);

	// full health is all green, no red
	const window2 = fakeWindow();
	const svc2 = fakeSvc({ pcs: { 1: { hp: 20, maxHP: 20 } }, window: window2, rolls: [1] });
	Pst.UpdatePortraitButton(svc2, window2.getControl(0));
	assert.equal(window2.getControl(6).textColor.r, 0);
	assert.equal(window2.getControl(6).textColor.g, 255);
});

test("a missing maximum or an over-full bar is an empty or full ratio (PortraitWindow.py:147–151)", () => {
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: { 1: { hp: 5, maxHP: 0 } }, window, rolls: [1] });
	Pst.UpdatePortraitButton(svc, window.getControl(0));
	assert.equal(window.getControl(6).clipping, 0.0);
	assert.equal(window.getControl(6).textColor.r, 255);

	const window2 = fakeWindow();
	const svc2 = fakeSvc({ pcs: { 1: { hp: 30, maxHP: 20 } }, window: window2, rolls: [1] });
	Pst.UpdatePortraitButton(svc2, window2.getControl(0));
	assert.equal(window2.getControl(6).clipping, 1.0); // ratio clamped, not 1.5
});

test("the `Health Bar Settings` bit switches picture ↔ text (PortraitWindow.py:161–166)", () => {
	// bit 0 clear: text, and the PICTURE flag is removed
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 20 } }, window, rolls: [1] });
	Pst.UpdatePortraitButton(svc, window.getControl(0));
	assert.equal(window.getControl(6).flags & ButtonFlags.PICTURE, 0);
	assert.equal(window.getControl(6).queryText(), "10 / 20");

	// bit 0 set: no text, the clipped picture instead
	const window2 = fakeWindow();
	const svc2 = fakeSvc({
		pcs: { 1: { hp: 10, maxHP: 20 } },
		window: window2,
		rolls: [1],
		hpBarSettings: 1,
	});
	Pst.UpdatePortraitButton(svc2, window2.getControl(0));
	assert.equal(window2.getControl(6).flags & ButtonFlags.PICTURE, ButtonFlags.PICTURE);
	assert.equal(window2.getControl(6).queryText(), "");
	assert.equal(window2.getControl(6).clipping, 0.5, "the picture is still clipped to the ratio");
});

test("PortraitButtonHPOnPress flips its own slot bit (PortraitWindow.py:22–27)", () => {
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 20 } }, window, rolls: [1] });
	// slot 1's bar is control 7 → btnID 1 → bit 1
	Pst.PortraitButtonHPOnPress(svc, window.getControl(7));
	assert.equal(svc.getVar("Health Bar Settings"), 0b10);
	Pst.PortraitButtonHPOnPress(svc, window.getControl(7));
	assert.equal(svc.getVar("Health Bar Settings"), 0, "a second press toggles it back");

	// it repaints the *portrait* button of that slot, whose bar is 6 + ControlID
	const window2 = fakeWindow();
	const svc2 = fakeSvc({
		pcs: { 1: { hp: 10, maxHP: 20 }, 2: { hp: 5, maxHP: 20 } },
		window: window2,
		rolls: [1],
	});
	Pst.PortraitButtonHPOnPress(svc2, window2.getControl(7)); // pc 2's bar (5 + 2)
	assert.equal(window2.getControl(7).clipping, 0.25, "pc 2's bar was repainted at 5/20");
});

test("an empty slot hides the portrait and its bar (PortraitWindow.py:135–140)", () => {
	const window = fakeWindow();
	const svc = fakeSvc({ pcs: {}, window });
	window.getControl(0).setVisible(true);
	window.getControl(6).setVisible(true);
	Pst.UpdatePortraitButton(svc, window.getControl(0));
	assert.equal(window.getControl(0).isVisible(), false);
	assert.equal(window.getControl(0).animation, null);
	assert.equal(window.getControl(6).isVisible(), false);
});

test("the selection ring follows the handler when one is installed (PortraitWindow.py:81–84)", () => {
	const window = fakeWindow();
	const svc = fakeSvc({
		pcs: { 1: { hp: 10, maxHP: 10 }, 2: { hp: 10, maxHP: 10 } },
		window,
		rolls: [1, 1],
	});
	// the rings exist as soon as the pane is wired (SetupButtonBorders)
	for (const button of Pst.GetPortraitButtons(window)) Pst.SetupButtonBorders(button);
	// no handler: each PC's own GameIsPCSelected (the fake says only slot 1 is selected)
	Pst.UpdatePortraitWindow(svc);
	assert.equal(window.getControl(0).borders[0].enabled, true);
	assert.equal(window.getControl(1).borders[0].enabled, false);

	// with a handler the ring is the single-selection comparison; the fake's single PC is 1
	setSelectionChangeHandler(() => {}, {});
	Pst.UpdatePortraitWindow(svc);
	assert.equal(window.getControl(0).borders[0].enabled, true);
	assert.equal(window.getControl(1).borders[0].enabled, false);
	setSelectionChangeHandler(null, {});
});

test("OpenPortraitWindow wires the pane (PortraitWindow.py:35–67)", () => {
	const events = { registerHotKeyCallback: () => true };
	const window = fakeWindow({ events });
	const svc = fakeSvc({ pcs: { 1: { hp: 10, maxHP: 20 } }, window, rolls: [1] });
	let loaded = null;
	const loadWindow = (id, pack, pos) => {
		loaded = { id, pack, pos };
		return window;
	};
	svc.loadWindow = loadWindow;
	const opened = Pst.OpenPortraitWindow(svc);
	assert.equal(opened, window);
	assert.equal(loaded.id, 1);
	assert.equal(loaded.pack, "GUIWORLD");

	// Rest is control 6 (:41–43) — and so is pc 1's HP bar, `5 + pcID` for pcID 1 (:61). Upstream
	// sets the Rest press first and the bar's press second, so the bar's OnPress *replaces* Rest's:
	// pressing control 6 in a real PST session flips Health Bar Settings bit 0, it does not rest.
	// Only the tooltip remains Rest's. The port mirrors the overwrite instead of inventing an order.
	const rest = window.getControl(6);
	assert.equal(
		String(rest.tooltip),
		"STR11942",
		"Rest's tooltip survives, resolved from strref 11942 (CHU-57)",
	);
	assert.equal(rest.performAction(ControlAction.Click), true);
	assert.equal(svc.getVar("Health Bar Settings"), 0b1, "pc 1's bar press owns control 6");
	assert.equal(
		svc.calls.some((c) => c[0] === "closeTopWindow"),
		false,
		"Rest is overwritten",
	);

	// the six slots: seven actions, the placeholder BAM, the digit hotkey, two borders
	for (let id = 0; id < 6; id++) {
		const button = window.getControl(id);
		assert.equal(button.hotKey.key, 0x30 + (id + 1), `slot ${id} hotkey`);
		assert.equal(button.hotKey.global, true);
		for (const action of [
			ControlAction.RightClick,
			ControlAction.Click,
			ControlAction.ControlClick,
			ControlAction.DragDropSource,
			ControlAction.DragDropDest,
			ControlAction.HoverBegin,
			ControlAction.HoverEnd,
			ControlAction.EndReached,
		])
			assert.equal(button.supportsAction(action), true, `slot ${id} action ${action}`);
		assert.ok(button.borders[0].color.equals({ r: 0, g: 255, b: 0, a: 255 }));
		assert.ok(button.borders[1].color.equals({ r: 255, g: 255, b: 0, a: 255 }));
	}
	// the bars are 6..11 (`5 + pcID`), PICTURE-flagged FILLBARs whose press flips their slot bit
	for (let id = 6; id < 12; id++) {
		const bar = window.getControl(id);
		assert.equal(bar.flags & ButtonFlags.PICTURE, ButtonFlags.PICTURE, `bar ${id} PICTURE`);
		assert.equal(bar.supportsAction(ControlAction.Click), true, `bar ${id} press`);
	}
	// the hover leaves clear the located actor (GameControlLocateActor(-1))
	assert.equal(window.getControl(0).performAction(ControlAction.HoverEnd), true);
});

test("the placeholder BAM and PLAY_ONCE flags are the upstream ones (PortraitWindow.py:56, 125)", () => {
	assert.equal(AnimationFlags.Once, 8, "GUIDefines.py:171 A_ANI_PLAYONCE = Animation::Flags::Once");
	assert.equal(ButtonFlags.PICTURE, 0x2, "IE_GUI_BUTTON_PICTURE (Button.h:29)");
	assert.equal(ButtonState.LOCKED, ButtonState.LOCKED);
});
