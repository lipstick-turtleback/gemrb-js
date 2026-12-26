// Pins for GUI Control (value/action responder) + Window (close destroy vs hide, focus),
// Control.cpp / Window.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { Control, ControlAction, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { EventMgr, EventType, GEM_KEY, GEM_MB, GEM_MOD } from "../src/core/GUI/EventMgr.js";
import {
	registerScriptableControl,
	registerScriptableWindow,
} from "../src/core/GUI/GUIScriptInterface.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { Window, WindowAction, WindowFlags } from "../src/core/GUI/Window.js";
import { SCR } from "../src/core/Scriptable/Scriptable.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { updateMageSchool } from "../src/GUIScripts/GUICommon.js";
import { updateActorDescription } from "../src/GUIScripts/GUIREC.js";

test("Control: setValue fires ValueChange; action responder", () => {
	const c = new Control(new Region(0, 0, 10, 10));
	let changed = 0;
	c.setAction(ControlAction.ValueChange, () => changed++);
	assert.equal(c.supportsAction(ControlAction.ValueChange), true);
	c.setValue(5);
	assert.equal(c.value, 5);
	assert.equal(changed, 1);
	c.setAction(ControlAction.ValueChange, null);
	assert.equal(c.supportsAction(ControlAction.ValueChange), false);
	c.setValue(6);
	assert.equal(changed, 1);
});

test("Ordinary buttons activate on primary release over the control under the cursor", () => {
	const window = new Window(new Region(0, 0, 100, 100));
	const button = new Button(new Region(10, 10, 40, 20));
	window.addSubview(button);
	let clicks = 0;
	button.setAction(ControlAction.Click, () => clicks++);
	const pointer = (down, x = 20, mod = 0, key = GEM_MB.ACTION) =>
		window.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(x, 20), key, down, mod));

	pointer(true);
	assert.equal(button.state, ButtonState.PRESSED);
	assert.equal(clicks, 0);
	pointer(false, 90);
	assert.equal(button.state, ButtonState.UNPRESSED);
	assert.equal(clicks, 0);

	pointer(true);
	window.cancelPointerTracking();
	// DispatchMouseUp (Window.cpp:415–417): with no tracking view the release is
	// handed to the target under the cursor, and Control::OnMouseUp (Control.cpp
	// :270–284) fires the key it computes — it never asks whether a press was seen.
	pointer(false);
	assert.equal(button.state, ButtonState.UNPRESSED);
	assert.equal(clicks, 1);

	pointer(true, 20, GEM_MOD.CTRL);
	pointer(false, 20, GEM_MOD.CTRL);
	pointer(true, 20, 0, GEM_MB.MENU);
	pointer(false, 20, 0, GEM_MB.MENU);
	pointer(true);
	button.setDisabled(true);
	// A tracked control that became disabled is still reset, not clicked.
	pointer(false);
	assert.equal(button.state, ButtonState.UNPRESSED);
	assert.equal(button.isDisabled(), true);
	assert.equal(clicks, 1);

	button.setState(ButtonState.LOCKED);
	// SetState re-enables the control: `SetDisabled(state == DISABLED)`
	// (Button.cpp:322), so this press/release pair is an ordinary click.
	pointer(true);
	assert.equal(button.state, ButtonState.LOCKED_PRESSED);
	pointer(false);
	assert.equal(button.state, ButtonState.LOCKED);
	assert.equal(clicks, 2);
});

test("Window: DestroyOnClose -> manager.closeWindow; else hide + orderBack", () => {
	const calls = [];
	const mgr = {
		closeWindow: (w) => calls.push(["close", w]),
		orderBack: (w) => calls.push(["back", w]),
	};
	const destroy = new Window(new Region(), mgr);
	// Window.cpp:29–31 fires onclose only while the window still has a scripting
	// ref, so alias it the way every CHU-loaded window is (GUIFactory.cpp:14–22).
	assert.ok(registerScriptableWindow(destroy, "WCLOSEPACK", 3));
	let closed = 0;
	destroy.setEventHandler(WindowAction.Closed, () => closed++);
	destroy.close();
	assert.equal(closed, 1);
	assert.equal(destroy.firstScriptingRef(), null, "destroy clears every alias");
	assert.equal(calls[0][0], "close");
	const keep = new Window(new Region(), mgr);
	keep.setFlags(WindowFlags.DestroyOnClose, BitOp.NAND);
	keep.close();
	assert.equal(calls[1][0], "back");
	assert.equal(keep.isVisible(), false);
});

test("Window: focus gained/lost handlers; modal not draggable", () => {
	// TrySetFocus (Window.cpp:293–314) only tells the views (DidFocus/DidUnFocus);
	// window-level handlers belong to the manager's focus transitions (FocusLost
	// and FocusGained, Window.cpp:55–66), so setFocused must not fire them.
	const w = new Window(new Region());
	let gained = 0;
	let lost = 0;
	w.setEventHandler(WindowAction.GainedFocus, () => gained++);
	w.setEventHandler(WindowAction.LostFocus, () => lost++);
	const v = { didFocus: () => {} };
	w.setFocused(v);
	assert.equal(w.focusedView(), v);
	assert.equal(gained, 0);
	assert.equal(lost, 0);
	w.focusGained();
	w.focusLost();
	assert.equal(gained, 1);
	assert.equal(lost, 1);
	w.setFlags(WindowFlags.Modal, BitOp.OR);
	assert.equal(w.isDraggable(), false);
});

test("Window: Focus suppresses reentrant focus callbacks (Window.cpp:212–219)", () => {
	const w = new Window(new Region());
	const manager = { getFocusWindow: () => w, focusWindow: () => {} };
	w.manager = manager;
	let gained = 0;
	w.setEventHandler(WindowAction.GainedFocus, () => {
		gained++;
		w.focus();
	});
	w.focus();
	assert.equal(gained, 1, "the active response handler blocks the nested Focus");
	w.focus();
	assert.equal(gained, 2, "a later Focus still fires");
});

test("Window Escape and proxy fallback respect IgnoreEvents", () => {
	const win = new Window(new Region(0, 0, 100, 80));
	let closed = 0;
	let proxied = 0;
	assert.ok(registerScriptableWindow(win, "WIGNOREPACK", 1));
	win.setEventHandler(WindowAction.Closed, () => closed++);
	win.eventProxy = {
		onKeyPress: () => {
			proxied++;
			return true;
		},
	};
	win.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	const escapeKey = EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true);
	assert.equal(win.dispatchEvent(escapeKey), false);
	assert.equal(closed, 0);
	assert.equal(proxied, 0);
	assert.equal(win.isVisible(), true);

	win.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
	const returnKey = EventMgr.createKeyEvent(GEM_KEY.RETURN, true);
	assert.equal(win.dispatchEvent(returnKey), true);
	assert.equal(proxied, 1);
	assert.equal(closed, 0);

	assert.equal(win.dispatchEvent(escapeKey), true);
	assert.equal(closed, 1);
});

test("Window sends wheel, tracked thumb drag and outside release to nested scrolling controls", () => {
	const win = new Window(new Region(30, 40, 100, 100));
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	const area = new TextArea(new Region(15, 10, 50, 66), font);
	win.addSubview(area);
	const sprite = new Sprite2D(new Region(0, 0, 8, 4));
	const bar = new ScrollBar(new Region(65, 10, 8, 66), Array(6).fill(sprite));
	area.setScrollbar(bar);
	area.setText("A\n".repeat(20));
	assert.equal(bar.max, 134);
	// Direct dispatch carries screen-space positions (Window.cpp:515 converts once).
	const wheel = (x, y) =>
		win.dispatchEvent({
			type: EventType.MouseScroll,
			pos: new Point(30 + x, 40 + y),
			deltaX: 0,
			deltaY: -1,
		});
	const mouse = (type, x, y, buttonStates = 1) =>
		win.dispatchEvent({ type, pos: new Point(30 + x, 40 + y), buttonStates });
	assert.equal(wheel(30, 26), true);
	assert.equal(bar.value, 10);
	assert.equal(wheel(67, 25), true);
	assert.equal(bar.value, 20);
	// Window.cpp:541–545 — outside-frame screen events are ABSORBED (return true)
	assert.equal(wheel(110, 25), true);
	// AxisPosFromValue is a Point (ScrollBar.cpp:71–84); the thumb draw/click paths
	// read .y unconditionally — upstream's own FIXME at :162.
	const thumbCenter = 10 + 4 + bar.axisPosFromValue().y + 2;
	assert.equal(mouse(EventType.MouseDown, 67, thumbCenter), true);
	assert.equal(win.focusedView(), bar);
	mouse(EventType.MouseMove, 68, thumbCenter + 10);
	assert.equal(bar.value, 20, "motion inside the drag radius is not a drag");
	assert.equal(mouse(EventType.MouseMove, 130, 140), true);
	assert.equal(bar.value, bar.max);
	assert.equal(mouse(EventType.MouseUp, 130, 140, 0), true);
	assert.equal(win.trackingView, null);
	assert.equal(bar.state, 0);

	mouse(EventType.MouseDown, 67, 10);
	assert.equal(bar.value, 124);
	assert.notEqual(bar.state, 0);
	bar.setDisabled(true);
	mouse(EventType.MouseUp, 130, 140, 0);
	assert.equal(bar.state, 0);
	wheel(67, 25);
	assert.equal(area.scrollview.scrollOffset().y, -124);
	bar.setDisabled(false);
	mouse(EventType.MouseDown, 67, 10);
	win.cancelPointerTracking();
	assert.equal(win.trackingView, null);
	assert.equal(bar.state, 0);
});

test("Window getControl resolves scripting aliases and never the default margin bar", () => {
	const sprites = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	const template = new ScrollBar(new Region(), sprites);
	const win = new Window(new Region(0, 0, 100, 80), null, template);
	// The ScrollView's own SBGLOB clone is tracked in Window::Controls
	// (Window.cpp:79–85, ScrollView.cpp:111–146) but has no scripting alias, so
	// a script lookup for id 0 must not resolve to it (Python GetControl is the
	// alias lookup, GUIScriptInterface.cpp:38–42).
	assert.ok([...win.controls].includes(win.vscroll));
	assert.equal(win.getControl(0), null);
	// Hand-built windows (headless hosts) register no aliases; the tracked
	// control ids still resolve, minus the margin bars.
	const authored = new Control(new Region(0, 0, 10, 10));
	authored.controlId = 0;
	win.addSubview(authored);
	assert.equal(win.getControl(0), authored);
	// With an alias both branches agree; the alias wins over a later impostor.
	registerScriptableWindow(win, "WINCTRL", 1);
	registerScriptableControl(authored, 0);
	const impostor = new Control(new Region(0, 0, 10, 10));
	impostor.controlId = 0;
	win.addSubview(impostor);
	assert.equal(win.getControl(0), authored);
});

test("Record description renders the full localized combat and stat overview", () => {
	const frame = new Region(0, 0, 280, 130);
	const font = new Font(null, 10, 8);
	for (let code = 32; code < 127; code++)
		font.createGlyphForCharSprite(code, { Frame: { w: 5, h: 8, y: 8 } });
	font.createGlyphForCharSprite(189, { Frame: { w: 5, h: 8, y: 8 } });
	const win = new Window(frame);
	const area = new TextArea(frame, font);
	area.controlId = 45;
	win.addSubview(area);
	const stats = new Map([
		[IE.IE_LORE, -3],
		[IE.IE_SAVEVSDEATH, 12],
		[IE.IE_RESISTFIRE, -20],
		[IE.IE_PROFICIENCYBASTARDSWORD, 2],
	]);
	const actor = {
		PCStats: { getStateString: () => "B" },
		getStat: (stat) => stats.get(stat) ?? 0,
		getBase: () => 0,
		getScript(slot) {
			assert.equal(slot, SCR.CLASS);
			return "customai";
		},
	};
	const stateDescriptions = new Table("2DA V1.0\n*\nDESCRIPTION\n0 8000");
	const profs = new Table(
		`2DA V1.0\n*\nSTAT NAME\n${Array.from(
			{ length: 9 },
			(_, i) => `WEAPON${i} ${IE.IE_PROFICIENCYBASTARDSWORD} 9000`,
		).join("\n")}`,
	);
	updateActorDescription(win, actor, {
		gameType: "bg2ee",
		getString: (ref) => `(${ref})`,
		GetCombatDetails: () => ({ APR: 3, ToHitStats: { Base: 20, Total: 16 } }),
		gameData: {
			loadTable: (name) => ({ weapprof: profs, statdesc: stateDescriptions })[name] ?? null,
		},
	});
	assert.ok(area.text.includes(`(9458): 1${String.fromCharCode(189)}`));
	assert.ok(area.text.includes("(9459): 0"));
	assert.ok(area.text.includes("(17380): 12 (12)"));
	assert.ok(area.text.includes("(9000) ++"));
	assert.ok(area.text.includes("B%(8000)"), "effect icon and its localized description");
	assert.ok(area.text.includes("(2078): customai"));
	assert.ok(area.text.includes("(32213): -20%"));
	assert.ok(!area.text.includes("(32214)"), "zero resistance is omitted");
	assert.ok(area.text.indexOf("(9458)") < area.text.indexOf("(9459)"));
	assert.ok(area.text.indexOf("(9459)") < area.text.indexOf("(17380)"));
});

test("The Record refresh sets MAGESCHOOL from a mage kit and resets it for other classes", (t) => {
	t.after(resetCommonTables);
	const kits = new Table("2DA V1.0\n*\nROWNAME\n0 NONE\n1 ILLUSIONIST");
	const schools = new Table("2DA V1.0\n*\nNAME\nGENERALIST 100\nILLUSIONIST 101");
	loadCommonTables({ hasResource: (name) => name === "kitlist", loadTable: () => kits });
	let classId = 1;
	const updates = [];
	const actor = { getStat: (stat) => (stat === IE.IE_CLASS ? classId : 0x4001) };
	const svc = {
		gameData: {
			loadTable(name, silent) {
				assert.equal(name, "magesch");
				assert.equal(silent, true);
				return schools;
			},
		},
		setVar: (name, value) => updates.push([name, value]),
	};
	updateMageSchool(actor, svc);
	classId = 2;
	updateMageSchool(actor, svc);
	assert.deepEqual(updates, [
		["MAGESCHOOL", 0],
		["MAGESCHOOL", 1],
		["MAGESCHOOL", 0],
	]);
});

test("Window routes keys through hotkeys, focused view proxies and the Escape fallback", () => {
	const win = new Window(new Region(0, 0, 100, 80));
	const control = new Control(new Region(0, 0, 20, 20));
	win.addSubview(control);
	assert.equal(win.focusedView(), control);
	const next = new View(new Region(20, 0, 20, 20));
	win.addSubview(next);
	control.canUnlockFocus = () => false;
	assert.equal(win.setFocused(next), control);
	delete control.canUnlockFocus;
	const events = [];
	control.setAction(ControlAction.Click, () => events.push("activate"));
	const key = (code, down = true, mod = 0) =>
		win.dispatchEvent(EventMgr.createKeyEvent(code, down, mod));
	const hotkey = () => {
		events.push("hotkey");
		return false;
	};
	assert.equal(win.registerHotKeyCallback(hotkey, 1), false);
	assert.equal(win.registerHotKeyCallback(hotkey, GEM_KEY.RETURN), true);
	assert.equal(key(GEM_KEY.RETURN), false);
	assert.deepEqual(events, ["hotkey"]);
	assert.equal(
		win.unRegisterHotKeyCallback(() => true, GEM_KEY.RETURN),
		false,
	);
	assert.equal(win.unRegisterHotKeyCallback(hotkey, GEM_KEY.RETURN), true);
	assert.equal(key(GEM_KEY.RETURN), true);
	assert.deepEqual(events, ["hotkey", "activate"]);
	const proxy = new View();
	proxy.onKeyRelease = (event, mod) => {
		assert.equal(event.keycode, GEM_KEY.UP);
		assert.equal(mod, GEM_MOD.SHIFT);
		return true;
	};
	const intermediate = new View();
	const delegate = new View();
	intermediate.setEventProxy(delegate);
	delegate.setEventProxy(proxy);
	control.setEventProxy(intermediate);
	assert.equal(key(GEM_KEY.UP, false, GEM_MOD.SHIFT), true);
	assert.equal(key(GEM_KEY.ESCAPE, true, GEM_MOD.CTRL), false);
	assert.equal(win.isVisible(), true);
	control.setDisabled(true);
	assert.equal(control.performAction(ControlAction.Click), false);
	assert.equal(key(GEM_KEY.RETURN), false);
	assert.equal(win.focusedView(), null);
	assert.equal(win.setFocused(control), null, "disabled controls do not take focus");
	proxy.onKeyPress = () => {
		events.push("window proxy");
		return true;
	};
	win.setEventProxy(proxy);
	assert.equal(key(97), true);
	win.setFlags(WindowFlags.DestroyOnClose, BitOp.NAND);
	// Window.cpp:29–31 — onclose fires only for a window that still has a ref.
	assert.ok(registerScriptableWindow(win, "WKEYPACK", 7));
	win.setEventHandler(WindowAction.Closed, () => events.push("close"));
	assert.equal(key(GEM_KEY.ESCAPE), true);
	assert.deepEqual(events, ["hotkey", "activate", "window proxy", "close"]);
	assert.equal(win.isVisible(), false);
});

test("Arrow keys use the focused text pane's pixel step or the scrollbar's line step", () => {
	const win = new Window(new Region(0, 0, 100, 100));
	const font = new Font(null, 13, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	const area = new TextArea(new Region(0, 0, 60, 66), font);
	win.addSubview(area);
	const bar = new ScrollBar(new Region(60, 0, 8, 66));
	area.setScrollbar(bar);
	area.setText("A\n".repeat(12));
	const key = (code) => win.dispatchEvent(EventMgr.createKeyEvent(code, true));
	assert.equal(win.focusedView(), area);
	assert.equal(key(GEM_KEY.DOWN), true);
	assert.equal(bar.value, 10);
	assert.equal(key(GEM_KEY.UP), true);
	assert.equal(bar.value, 0);
	win.setFocused(bar);
	assert.equal(key(GEM_KEY.DOWN), true);
	assert.equal(bar.value, font.LineHeight);
	assert.equal(key(GEM_KEY.LEFT), true);
	assert.equal(bar.value, font.LineHeight);
	bar.onMouseDown(new Point(4, 0));
	assert.equal(key(GEM_KEY.DOWN), false);
	assert.equal(bar.value, 0);
	bar.onMouseUp();
	assert.equal(key(GEM_KEY.DOWN), true);
	assert.equal(bar.value, font.LineHeight);
});

test("Window scrolls its root content without moving its template bar or window frame", () => {
	const sprites = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	const template = new ScrollBar(new Region(), sprites);
	const win = new Window(new Region(35, 25, 80, 50), null, template);
	const bar = win.vscroll;
	assert.notEqual(bar, template);
	assert.equal(bar.frames, template.frames);
	assert.equal(bar.isVisible(), false);
	// Window.cpp:88–89 `if (focusView == NULL) TrySetFocus(view);` has no
	// visibility gate: the template bar attached during construction holds
	// the initial focus even while invisible.
	assert.equal(win.focusedView(), bar);
	const body = new View(new Region(0, 0, 80, 105));
	win.addSubview(body);
	assert.equal(win.focusedView(), bar);
	assert.equal(bar.isVisible(), true);
	assert.equal(bar.max, 55);
	assert.deepEqual(win.contentRegion(), new Region(0, 0, 72, 50));
	assert.equal(win.subviewAt(new Point(75, 5), false, true), bar);
	win.setFocused(body); // root content gets the keys, not the template bar
	assert.equal(win.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.DOWN, true)), true);
	// ToWindow/FromWindow terminate at the null superView, i.e. window-local
	// (View.cpp:320–336); the window origin rides on its back buffer at
	// composition (Window.cpp:170–179). Body scrolled 10 px up, vscroll at (72,0).
	assert.deepEqual(body.convertPointToWindow(new Point()), new Point(0, -10));
	assert.deepEqual(bar.convertPointToWindow(new Point()), new Point(72, 0));
	win.dispatchEvent({
		type: EventType.MouseScroll,
		pos: new Point(35, 25), // screen space; Window converts once
		deltaX: 0,
		deltaY: -1,
	});
	assert.equal(bar.value, 11);
	win.setFrameSize({ w: 100, h: 60 });
	assert.deepEqual(bar.frame, new Region(92, 0, 8, 60));
	assert.deepEqual(win.frame.origin, new Point(35, 25));
	// the template bar is never scrolled: it keeps the Control.h:218 unset default
	assert.equal(template.value, INVALID_VALUE);
});

test("Window tracks controls and releases focus and pointer capture when a subtree leaves", () => {
	const win = new Window(new Region(0, 0, 120, 90));
	const other = new Window(new Region(0, 0, 120, 90));
	const group = new View(new Region(10, 15, 40, 50));
	const bar = new ScrollBar(new Region(30, 0, 8, 50));
	bar.controlId = 78;
	group.addSubview(bar);
	win.addSubview(group);
	const button = new Control(new Region(65, 0, 15, 16));
	button.controlId = 57;
	win.addSubview(button);
	// Window.cpp:80–84 — SubviewAdded registers only the individually added view,
	// and only if it is a Control; a control nested in a plain View is NOT in the
	// window's Controls (CHUImporter adds every control directly to the window).
	assert.equal(win.getControl(78), null, "nested control is not registered");
	assert.equal(win.getControl(57), button, "directly added control is registered");
	assert.equal(bar.window, win);
	assert.equal(group.containsView(group), true);
	win.dispatchEvent({ type: EventType.MouseDown, pos: new Point(42, 15), buttonStates: 1 });
	assert.equal(win.focusedView(), bar);
	assert.notEqual(bar.state, 0);
	other.addSubview(group);
	assert.equal(win.trackingView, null);
	assert.equal(win.focusedView(), button);
	assert.equal(win.getControl(78), null);
	// the nested bar followed the group but was never in either window's Controls
	assert.equal(other.getControl(78), null);
	assert.equal(bar.state, 0);
	assert.equal(bar.window, other);
	other.removeSubview(group);
	// RemovedFromView (View.cpp:486–489) only clears the removed view; descendants
	// keep the stale window pointer until they are re-added (upstream quirk).
	assert.equal(group.window, null);
	assert.equal(bar.window, other);
	assert.equal(group.getWindow(), null);
});

test("A release reaches the tracked control whose ancestors do not receive events (Window.cpp:410–412)", () => {
	// DispatchMouseUp (Window.cpp:404–419) carries no visibility/ReceivingEvents
	// test: it asks only `trackingView == target || trackingView->TracksMouseDown()`
	// and dispatches. An earlier port tested `tracking.isReceivingEvents()` (and
	// `isDisabled()`) *before* dispatching, which is a deviation: View::IsReceivingEvents
	// (View.cpp:153–160) walks the whole superView chain, so any Disabled ancestor
	// made the release vanish — the control kept its pressed state and its Click
	// action never ran. View::HitTest (View.cpp:500–504) only skips IgnoreEvents and
	// Invisible ancestors, so such a control is still hit and tracked, and only the
	// identity test can save its release.
	const window = new Window(new Region(0, 0, 100, 100));
	const group = new View(new Region(0, 0, 100, 100));
	group.setFlags(ViewFlags.Disabled, BitOp.OR);
	window.addSubview(group);
	const radio = new Button(new Region(10, 10, 40, 20));
	radio.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	group.addSubview(radio);
	let clicks = 0;
	radio.setAction(ControlAction.Click, () => clicks++);
	const pointer = (down) =>
		window.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(20, 20), GEM_MB.ACTION, down, 0));

	// the shape the old guard keyed on: the control itself is enabled and hit, but
	// its subtree does not receive events, and a radio does not track the press
	// (Control.h:141 — only a repeating control does).
	assert.equal(radio.isReceivingEvents(), false);
	assert.equal(radio.tracksMouseDown(), false);

	pointer(true);
	assert.equal(radio.state, ButtonState.PRESSED);
	assert.equal(window.trackingView, radio);
	pointer(false);
	assert.equal(
		clicks,
		1,
		"the release fires the tracked control's Click regardless of IsReceivingEvents",
	);
	assert.equal(window.trackingView, null);
});
