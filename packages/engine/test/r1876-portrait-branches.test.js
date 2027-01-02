// §7.2 item 7, third slice (r1876): OpenPortraitWindow's control branches
// (PortraitWindow.py:255–304) and the window flags at :263. The port never applied
// `WF_BORDERLESS|IE_GUI_VIEW_IGNORE_EVENTS` to the pane, and the IWD/HOW/framed-view
// branches had no pin of their own — gui-hud only exercises the BG2 main-game path.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button } from "../src/core/GUI/Button.js";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { WindowFlags } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { bindPortraitWindow } from "../src/GUIScripts/PortraitWindow.js";

const font = { LineHeight: 10 };

/** A window stub: `controls` maps id → a Button, everything else answers null. */
const windowStub = ({ h = 480, controls = {} } = {}) => {
	const map = new Map(Object.entries(controls).map(([id, b]) => [Number(id), b]));
	const win = {
		frame: new Region(0, 0, 200, h),
		flags: 0,
		setFlags(flags, op) {
			// BitOp.OR == 1 in the engine's setBits ordering; the branch under test only ORs
			win.flags |= flags;
			return op;
		},
		assignScriptingRef: () => ({ getObject: () => win, Id: 0 }),
		removeScriptingRef: () => {},
		firstScriptingRef: () => null,
		window: null,
		getControl: (id) => map.get(id) ?? null,
		addSubview: (v) => map.set(v.controlId, v),
		// Control.bindDictVariable (Control.js:249) re-reads the variable through the window.
		redrawControls: () => {},
		created: () => [...map.values()],
	};
	return win;
};

/** A button stub that records what the binding sets on it. */
const buttonStub = () => {
	const calls = [];
	const b = new Button(new Region(0, 0, 50, 60));
	b.controlId = 0;
	b.calls = calls;
	b.setTooltip = (t) => calls.push(["tooltip", t]);
	b.setAction = (action, fn) => calls.push(["action", action, fn]);
	return b;
};

/** The service surface OpenPortraitWindow touches. */
const svcStub = (over = {}) => {
	const vars = new Map();
	const flags = { gui: 0 };
	const restarts = [];
	const sprites = [];
	const svc = {
		gs: {
			getString: (ref) => `str${ref}`,
			gameData: {
				getFactoryResource: () => ({ getFrame: () => ({}) }),
				// GemRB.GetSprite's BAM branch (GUIScript.cpp:3527–3532) — Button.SetBAM
				// (GUIClasses.py:343–344) and Button_SetSprites both land here.
				getAnySprite: (ref, cycle, frame, silent) => {
					sprites.push([ref, cycle, frame, silent]);
					return { ref, cycle, frame, Frame: { w: 50, h: 6 } };
				},
			},
		},
		getFont: () => font,
		getTarget: () => null,
		GameGetSelectedPCSingle: () => null,
		getPartySize: () => 0,
		maxPartySize: 6,
		getView: () => null,
		game: null,
		getVar: (k) => vars.get(k) ?? 0,
		setVar: (k, v) => vars.set(k, v),
		getGUIFlags: () => flags.gui,
		setGUIFlags: (f, op) => {
			restarts.push([f, op]);
			// BitOp: SET 0, AND 1, OR 2, XOR 3, NAND 4 (globals.js:175–181)
			if (op === 2) flags.gui |= f;
			else if (op === 4) flags.gui &= ~f;
			else if (op === 3) flags.gui ^= f;
		},
		runRestScripts: () => true,
		...over,
	};
	// The facade carries the game data too: GemRB.Button.SetBAM (GUIClasses.py:343–344) is
	// `GetSprite` on the GemRB module, which the port's setBAM helper reads as `gs.gameData`.
	svc.gameData = svc.gs.gameData;
	// RestPress closes the top window through GUICommonWindows.CloseTopWindow, which
	// reads WIN_TOP from the scripting registry (GemRB.GetView = getScriptingRef,
	// scoped to the facade it is handed), not from a facade member. Register a focused
	// WIN_TOP so "close the top window first" (PortraitWindow.py:258–260) is observable.
	const topWindow = {
		hasFocus: () => true,
		close: () => restarts.push(["close"]),
	};
	ScriptEngine.GUIDict.set("win_top", new Map([[0, { getObject: () => topWindow, scope: svc }]]));
	return { svc, vars, flags, sprites, calls: restarts };
};

test("bindPortraitWindow: the pane is borderless and ignores its own events (:263)", () => {
	const win = windowStub();
	bindPortraitWindow(win, svcStub().svc, 0);
	assert.ok(win.flags & WindowFlags.Borderless, "no ornate frame (Window.h:59)");
	assert.ok(win.flags & ViewFlags.IgnoreEvents, "the window itself takes no events");
	assert.equal(win.flags & WindowFlags.AlphaChannel, 0, "and nothing else was ORed in");
});

test("bindPortraitWindow: control 8 hides the pane on BG2, rests on IWD (:255–262)", () => {
	const eight = buttonStub();
	const bg2 = svcStub();
	bindPortraitWindow(windowStub({ controls: { 8: eight } }), bg2.svc, 1);
	const click = eight.calls.find((c) => c[0] === "action")?.[2];
	click();
	assert.ok(
		bg2.calls.some((c) => c[0] === 64 && c[1] === 2 /* BitOp.OR */),
		"MinimizePortraits ORs GS_PORTRAITPANE into the screen flags",
	);

	const iwdEight = buttonStub();
	const iwd = svcStub({ isIWD1: true });
	bindPortraitWindow(windowStub({ controls: { 8: iwdEight } }), iwd.svc, 1);
	const iwdClick = iwdEight.calls.find((c) => c[0] === "action")?.[2];
	iwdClick();
	assert.ok(
		iwd.calls.some((c) => c[0] === "close"),
		"IWD's control 8 is Rest (:258–260)",
	);
	assert.deepEqual(
		iwdEight.calls.find((c) => c[0] === "tooltip"),
		["tooltip", "str11942"],
	);
});

test("bindPortraitWindow: HOW builds its rest button and the control-6 placeholder (:265–276)", () => {
	const win = windowStub({ h: 480 });
	const { svc } = svcStub({ hasHOW: true, isBG2OrEE: true });
	bindPortraitWindow(win, svc, 1);
	const byId = new Map(win.created().map((c) => [c.controlId, c]));
	assert.ok(byId.get(8), "control 8 exists");
	assert.deepEqual(
		[byId.get(8).frame.x, byId.get(8).frame.y, byId.get(8).frame.w, byId.get(8).frame.h],
		[6, 480 - 37, 55, 37],
		"CreateButton(8, 6, h-37, 55, 37)",
	);
	assert.deepEqual(
		[byId.get(6).frame.x, byId.get(6).frame.y, byId.get(6).frame.w, byId.get(6).frame.h],
		[6, 480 - 74, 27, 36],
		"the placeholder sits 37px above it",
	);
});

test("bindPortraitWindow: a framed view's control 6 is Rest unless the game is IWD2 (:294–300)", () => {
	const six = buttonStub();
	const { svc, calls } = svcStub({ isBG2OrEE: true });
	bindPortraitWindow(windowStub({ controls: { 6: six } }), svc, 0);
	assert.deepEqual(
		six.calls.find((c) => c[0] === "tooltip"),
		["tooltip", "str11942"],
	);
	six.calls.find((c) => c[0] === "action")[2]();
	assert.ok(
		calls.some((c) => c[0] === "close"),
		"RestPress closes the top window first",
	);

	const iwd2Six = buttonStub();
	bindPortraitWindow(windowStub({ controls: { 6: iwd2Six } }), svcStub({ isIWD2: true }).svc, 0);
	assert.equal(
		iwd2Six.calls.some((c) => c[0] === "tooltip"),
		false,
		"IWD2's framed view binds nothing here",
	);
});

test("bindPortraitWindow: Select All binds the tooltip and the select-all press (:285–290)", () => {
	const seven = buttonStub();
	let selected = null;
	const svc = svcStub({
		game: { selectActor: (a, b) => (selected = [a, b]) },
	}).svc;
	bindPortraitWindow(windowStub({ controls: { 7: seven } }), svc, 1);
	assert.deepEqual(
		seven.calls.find((c) => c[0] === "tooltip"),
		["tooltip", "str10485"],
	);
	seven.calls.find((c) => c[0] === "action")[2]();
	assert.deepEqual(selected, [null, true], "game.selectActor(null, true)");
});

test("bindPortraitWindow: the AI branch runs InitOptionButton then AIPress(0) (:271–277)", () => {
	const six = buttonStub();
	const { svc, vars } = svcStub();
	bindPortraitWindow(windowStub({ controls: { 6: six } }), svc, 1);
	// AIPress(0) reads the current GS_PARTY_AI flag and stores the next value in "AI"
	assert.equal(vars.get("AI"), 1, "GS_PARTYAI is 1 (MenuWindow.js:20) and the flag starts clear");
});

test('SetupDamageInfo: IWD2\'s hp bar is SetBAM("GUIHITPT", band, 0), the band is the cycle (:66–71)', () => {
	// One hp bar per portrait slot, at `pc - 1 + 50` (:69).
	const bars = Array.from({ length: 6 }, (_, i) => {
		const bar = new Button(new Region(0, 0, 50, 6));
		bar.controlId = 50 + i;
		return bar;
	});
	const slots = Array.from({ length: 6 }, (_, i) => {
		const slot = buttonStub();
		slot.controlId = i;
		return slot;
	});
	const controls = Object.fromEntries([
		...slots.map((s, i) => [i, s]),
		...bars.map((b) => [b.controlId, b]),
	]);
	const actor = {
		SmallPortrait: "PORTSM",
		copyPortrait: () => null,
		getName: () => "PC1",
		getStat: (stat) => (stat === IE.IE_HITPOINTS ? 20 : stat === IE.IE_MAXHITPOINTS ? 100 : 0), // ratio 0.2 → band 4
		PCStats: { getStateString: () => "" },
	};
	const { svc, sprites } = svcStub({
		isIWD2: true,
		getPartySize: () => 1,
		game: { findPC: (id) => (id === 1 ? actor : null) },
	});

	// SetupDamageInfo resolves the bar as `Button.Window.GetControl(pc - 1 + 50)`, off the
	// PORTRAIT button's window, so the controls have to know it (a CHU window does that in
	// AddSubview).
	const win = windowStub({ controls });
	for (const c of [...slots, ...bars]) c.window = win;
	const covers = [];
	slots[0].setHorizontalOverlay = (clip, from) => covers.push([clip, from.r]);
	const bound = bindPortraitWindow(win, svc, 1);
	// RAISEDGREY-2: death covers the portrait in grey, and a raised hero takes the cover off again.
	const stat = actor.getStat;
	actor.getStat = (id) => (id === IE.IE_STATE_ID ? IE.STATE_DEAD : stat(id));
	bound.refresh();
	actor.getStat = stat;
	bound.refresh();
	assert.deepEqual(covers, [
		[1, 0],
		[0, 64],
		[1, 0],
	]);

	// hp/max = 0.2 → band 4 (PortraitWindow.py:53–54); SetBAM passes it as the cycle and
	// frame 0, through GemRB.GetSprite's silent BAM lookup (GUIClasses.py:343–344).
	assert.deepEqual(
		sprites.find(([ref]) => ref === "GUIHITPT"),
		["GUIHITPT", 4, 0, true],
		"GUIHITPT frame 4 through SetBAM",
	);
	assert.ok(bars[0].picture, "the bar received the authored frame");
	assert.equal(bars[0].clipping, 0.2, "SetPictureClipping(ratio) (:70)");

	// AddHPLabel (:231–237) is Button.CreateTextArea: the red band reaches TA_COLOR_NORMAL,
	// which the TextArea draws. The Label it replaced kept a colour it never printed
	// (char19-F3).
	const hp = slots[0].subViews.find((v) => v.controlId === 99 + 1);
	assert.ok(hp instanceof TextArea, "the HP text is a TextArea subview of the portrait");
	assert.equal(hp.frame.h, 10, 'CreateTextArea(..., 10, "NUMFONT")');
	assert.ok(hp.flags & ViewFlags.IgnoreEvents, "SetFlags(IE_GUI_VIEW_IGNORE_EVENTS, OP_OR)");
	assert.deepEqual([hp.colors.normal.r, hp.colors.normal.g, hp.colors.normal.b], [255, 0, 0]);
	assert.deepEqual(
		[
			hp.colors.background.r,
			hp.colors.background.g,
			hp.colors.background.b,
			hp.colors.background.a,
		],
		[33, 44, 44, 205],
		"ColorBlackish background (:235)",
	);
});

test("SetupDamageInfo: the BG2:EE HP label prints its severity colour (port addition)", () => {
	const slot = buttonStub();
	slot.controlId = 0;
	const actor = {
		SmallPortrait: "PORTSM",
		copyPortrait: () => null,
		getName: () => "PC1",
		getStat: (stat) => (stat === IE.IE_HITPOINTS ? 60 : stat === IE.IE_MAXHITPOINTS ? 100 : 0),
		PCStats: { getStateString: () => "" },
	};
	const { svc } = svcStub({
		isIWD1: false,
		isEE: true,
		isBG2OrEE: true,
		getPartySize: () => 1,
		game: { findPC: (id) => (id === 1 ? actor : null) },
	});
	const win = windowStub({ controls: { 0: slot } });
	slot.window = win;
	bindPortraitWindow(win, svc, 1);
	const label = slot.subViews.find((v) => v.controlId === 99 + 1);
	assert.ok(label instanceof Label);
	assert.ok(label.flags & LabelFlags.UseColor, "Label.cpp:25–33 prints colours only with UseColor");
	assert.deepEqual(
		[label.textColor.r, label.textColor.g, label.textColor.b, label.textColor.a],
		[255, 255, 0, 255],
		"ColorFromPy fills a missing alpha with 0xff (PythonConversions.cpp:28–34, COL65-1)",
	);
	// HPTEXT-1: a black copy one pixel off, behind the text
	const { shadow } = label;
	assert.equal(shadow.text, label.text);
	assert.deepEqual([shadow.frame.x - label.frame.x, shadow.frame.y - label.frame.y], [1, 1]);
	assert.equal(shadow.textColor.r, 0);
	assert.ok(slot.subViews.indexOf(shadow) < slot.subViews.indexOf(label), "drawn first");
});
