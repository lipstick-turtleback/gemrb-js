// Wave 19 S5 — GameControl.js laws: the AreaTarget mask, the four names the control's bag
// never carried, the ALWAYS-RUN/CENTER options, the window-vs-control disabled test and the
// CTRL-before-TAB release order.
//
// Every case drives the real method with a synthetic `this`, the style this directory already
// uses for GameControl (gamecontrol-cursor/draw/keyscroll tests): these laws are branch
// decisions, so the pin must see the branch, not a mock of it.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { DisplayMessage } from "../src/core/DisplayMessage.js";
import { SpecialSpell } from "../src/core/GameData.js";
import { GEM_KEY, GEM_MOD } from "../src/core/GUI/EventMgr.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { ScreenFlags, TargetMode } from "../src/core/GUI/GameControlDefs.js";
import { getDictionary, resetDictionaries, setDisplayMessage } from "../src/core/Interface.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";

/** A `this` good enough for updateCursor's Cast limb (GameControl.cpp:1474–1480). */
function cursorCtx(specialSpell, { blocked = 1, targetTypes = 0 } = {}) {
	return {
		overMe: null,
		lastCursor: 0,
		lastActorID: 0,
		targetMode: TargetMode.Cast,
		targetTypes,
		spellName: "SPWI106", // Knock
		inDialog: () => false,
		services: { getSpecialSpell: () => specialSpell },
		currentArea: () => ({
			getCursor: () => IE_CURSOR.IE_CURSOR_NORMAL,
			getBlocked: () => blocked,
			getActorByGlobalID: () => null,
			getActorAt: () => null,
		}),
		gameMousePos: () => new Point(100, 100),
	};
}

test("W19-S5-01: AreaTarget (32) suppresses the grey cast cursor, Identify (1) does not", () => {
	const areaTarget = cursorCtx(SpecialSpell.AreaTarget);
	GameControl.prototype.updateCursor.call(areaTarget);
	assert.equal(
		areaTarget.lastCursor & IE_CURSOR.IE_CURSOR_GRAY,
		0,
		"a knock-class spell casts on the ground: no grey (GameControl.cpp:1477)",
	);

	const identify = cursorCtx(SpecialSpell.Identify);
	GameControl.prototype.updateCursor.call(identify);
	assert.notEqual(
		identify.lastCursor & IE_CURSOR.IE_CURSOR_GRAY,
		0,
		"Identify is not AreaTarget, so the point is still judged and greyed",
	);
});

/** A `this` for changeMap (GameControl.cpp:2759–2797). */
function changeMapCtx({ endDialogCalls = [], screenFlags = 0 } = {}) {
	const recentred = [];
	const ctx = {
		services: {
			dialogHandler: { endDialog: () => endDialogCalls.push("end") },
			game: { currentArea: "AR0600", lastMasterArea: null, getMap: () => null },
		},
		screenFlags,
		getScreenFlags: () => screenFlags,
		inDialog: () => false,
		window: null,
		overMe: null,
		setDisabled() {},
		clearMouseState() {},
		moveViewportTo(p) {
			recentred.push(p);
		},
	};
	ctx.recentred = recentred;
	return ctx;
}

test("W19-S5-03: ChangeMap ends the dialog through the handler it owns", () => {
	const calls = [];
	const ctx = changeMapCtx({ endDialogCalls: calls });
	GameControl.prototype.changeMap.call(ctx, { AreaName: "AR0601" }, true);
	assert.deepEqual(calls, ["end"], "dialoghandler->EndDialog() (GameControl.cpp:2769)");
});

test("W19-S5-03: ChangeMap does not recentre the viewport in cutscene mode", () => {
	const ctx = changeMapCtx({ screenFlags: 1 << ScreenFlags.Cutscene });
	GameControl.prototype.changeMap.call(ctx, { AreaName: "AR0601" }, true);
	assert.equal(
		ctx.screenFlags & (1 << ScreenFlags.CenterOnActor),
		0,
		"`if (!core->InCutSceneMode())` (GameControl.cpp:2780) leaves a scripted pan alone",
	);

	const plain = changeMapCtx();
	GameControl.prototype.changeMap.call(plain, { AreaName: "AR0601", Pos: { x: 1, y: 2 } }, true);
	assert.equal(plain.recentred.length, 1, "outside a cutscene the viewport recentres");
	assert.equal(
		ctx.recentred.length,
		0,
		"in a cutscene ScreenFlags::CenterOnActor is never set, so nothing recentres",
	);
});

test("W19-S5-04: the ctor reads Always Run and Center, and toggleAlwaysRun writes back", () => {
	resetDictionaries();
	try {
		const off = new GameControl(undefined, {});
		assert.equal(off.AlwaysRun, false, "the dictionary's default is 0 (GameControl.cpp:103)");
		assert.equal(
			off.screenFlags & (1 << ScreenFlags.AlwaysCenter),
			0,
			"Center is unset, so AlwaysCenter stays clear (GameControl.cpp:108–110)",
		);

		getDictionary().set("Always Run", 1);
		getDictionary().set("Center", 1);
		const on = new GameControl(undefined, {});
		assert.equal(on.AlwaysRun, true, "the ctor reads the option the GUI wrote");
		assert.notEqual(
			on.screenFlags & (1 << ScreenFlags.AlwaysCenter),
			0,
			"a set Center turns on ScreenFlags::AlwaysCenter",
		);

		on.toggleAlwaysRun();
		assert.equal(on.AlwaysRun, false);
		assert.equal(
			getDictionary().get("Always Run"),
			false,
			'`core->GetDictionary().Set("Always Run", AlwaysRun)` (GameControl.cpp:2923)',
		);
	} finally {
		resetDictionaries();
	}
});

test("W19-S5-05: DisplayString duplicates into the message window when the option is on", () => {
	resetDictionaries();
	const spoken = [];
	const dm = new DisplayMessage({});
	dm.displayString = (text) => spoken.push(text);
	setDisplayMessage(dm);
	try {
		const target = {
			overHead: {
				empty: () => false,
				isDisplaying: () => false,
				getText: () => "hello",
				display: () => {},
			},
		};
		GameControl.prototype.displayString.call({ services: {} }, target);
		assert.deepEqual(spoken, [], '"Duplicate Floating Text" defaults to 0');

		getDictionary().set("Duplicate Floating Text", 1);
		GameControl.prototype.displayString.call({ services: {} }, target);
		assert.deepEqual(spoken, ["hello"], "displaymsg->DisplayString(text) (GameControl.cpp:2752)");
	} finally {
		setDisplayMessage(null);
		resetDictionaries();
	}
});

/** A `this` for willDraw's scroll-cursor limb (GameControl.cpp:434–445). */
function willDrawCtx({ windowDisabled, controlDisabled }) {
	const cursors = [];
	return {
		cursors,
		scrollKeysActive: 0,
		scrollKeysDown: 0,
		vpVector: new Point(4, 0),
		viewport: new Point(0, 0),
		flags: controlDisabled ? 1 /* ViewFlags.Disabled */ : 0,
		screenFlags: 0,
		services: {
			setScrollCursor: (sprite) => cursors.push(sprite),
			getMouseScrollSpeed: () => 0,
		},
		window: { isDisabled: () => windowDisabled },
		moveViewportTo: () => false,
		isReceivingEvents: () => true,
		currentArea: () => null,
		updateCursor() {},
		getDialogueFlags: () => 0,
	};
}

test("W19-S5-06: WillDraw clears the scroll cursor on the window's state, not the control's", () => {
	const openTop = willDrawCtx({ windowDisabled: true, controlDisabled: false });
	GameControl.prototype.willDraw.call(openTop);
	assert.deepEqual(openTop.cursors, [], "a disabled window keeps its cursor");

	const controlOnly = willDrawCtx({ windowDisabled: false, controlDisabled: true });
	GameControl.prototype.willDraw.call(controlOnly);
	assert.deepEqual(
		controlOnly.cursors,
		[null],
		"the control's own Disabled flag is not what upstream tests (GameControl.cpp:443)",
	);
});

test("W19-S5-07: CTRL+TAB does not clear the overhead reveal", () => {
	const reveals = [];
	let cheat = 0;
	const ctx = {
		services: { displayHeadHPNames: (show) => reveals.push(show) },
		tabReveal: true,
		onCheatKeyRelease: () => {
			cheat++;
			return true;
		},
	};
	const handled = GameControl.prototype.onKeyRelease.call(
		ctx,
		{ keycode: GEM_KEY.TAB },
		GEM_MOD.CTRL,
	);
	assert.equal(handled, true);
	assert.equal(cheat, 1, "the modifier is tested before the key switch (GameControl.cpp:1162)");
	assert.deepEqual(reveals, [], "CTRL+TAB never reaches DisplayHeadHPNames(false)");
	assert.equal(ctx.tabReveal, true, "the held reveal survives a CTRL release");

	const plain = {
		services: { displayHeadHPNames: (show) => reveals.push(show) },
		tabReveal: true,
	};
	GameControl.prototype.onKeyRelease.call(plain, { keycode: GEM_KEY.TAB }, 0);
	assert.deepEqual(reveals, [false], "plain TAB release clears the names (GameControl.cpp:1168)");
	assert.equal(plain.tabReveal, false);
});

test("W19-S5-01: no GameControl site masks getSpecialSpell with a literal", () => {
	const src = readFileSync(
		join(new URL("../src/", import.meta.url).pathname, "core/GUI/GameControl.js"),
		"utf8",
	);
	// comments stripped: the wave-19 note above each mask names the constant in prose.
	const code = src
		.replaceAll(/\/\*[\s\S]*?\*\//g, "")
		.split("\n")
		.filter((line) => !line.trim().startsWith("//"))
		.join("\n");
	const literal = [...code.matchAll(/getSpecialSpell\?\.\([^)]*\)\s*&\s*(\d+)/g)].map((m) => m[1]);
	assert.deepEqual(
		literal,
		[],
		"every SpecialSpell mask names the enum constant (GameData.h:50–59), never 1/32/64",
	);
	assert.equal(
		[...code.matchAll(/& SpecialSpell\.AreaTarget\)/g)].length,
		2,
		"both AreaTarget gates (GameControl.cpp:1477 and :2368) mask with the constant",
	);
});

test("W19-S5-07: a CTRL release is the cheat machine's even with no boot config injected", () => {
	// OnKeyRelease tests the modifier first (GameControl.cpp:1162–1164) and hands CTRL releases to
	// OnCheatKeyRelease, whose first line is `core->CheatEnabled()` (:888). Upstream always has a
	// config; the port reads it through the `getConfig()` seam, so a headless game must get "off"
	// rather than a null dereference (port addition, rule 12).
	const calls = [];
	const ctx = {
		tabReveal: true,
		services: { displayHeadHPNames: (on) => calls.push(on) },
		onCheatKeyRelease: GameControl.prototype.onCheatKeyRelease,
	};
	assert.equal(
		GameControl.prototype.onKeyRelease.call(ctx, { keycode: GEM_KEY.TAB }, GEM_MOD.CTRL),
		false,
		"cheat keys are off, so the release is not consumed",
	);
	assert.deepEqual(calls, [], "and it never reaches DisplayHeadHPNames (upstream's quirk: :1161)");
	assert.equal(ctx.tabReveal, true, "the held reveal is left to a plain release");
});
