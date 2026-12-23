// r1694 pins — the six P0 findings of the 2026-12-02 truthfulness sweep
// (docs/engine/archive/audits/audit-truthfulness-sweep-2026-12-02.md), each of which was a real
// behavioural divergence from the oracle:
//   1. Actor.displayCombatFeedback compared `hitter?.type` (the property is `Type`)
//      so `damager` was always null: the "from <DAMAGER>" variants and the
//      DR_IMMUNE-with-damager branch were dead (Actor.cpp:4583–4680).
//   2. Game.getPC(onlyAlive) let a dead PC consume a slot (Game.cpp:222–239).
//   3. GameControl.onControllerButtonDown compared numeric ControllerButton values
//      against the strings "Y"/"X"/"BACK", and its default arm dropped the View's
//      own handling (GameControl.cpp:2491–2504).
//   4. The store windows never bound their top-index/index dictionary variables
//      (SetupScrollBar / SetVarAssoc, GUISTORE.py:104–109,346,355) and the heal
//      window's ValueChange binding was overwritten by a later `update`.
//   5. bindItemSlotActions used slot truthiness, so 0-based slot 0 (the helmet)
//      got no press/right/shift handlers (InventoryCommon.py:806–813).
//   6. DualClass learned the new priest spells before the core seam stripped the
//      old class's casting (DualClass.py:167–182,214) — the spells vanished; and
//      LUProfsSelection ignored the kit's own weapprof column
//      (LUProfsSelection.py:228–241).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { ControllerButton, EventType, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { BitOp } from "../src/core/globals.js";
import { attachGameControl, setGameControl, setWindowManager } from "../src/core/Interface.js";
import { SLOT } from "../src/core/Inventory.js";
import { Region } from "../src/core/Region.js";
import { Actor, DR_IMMUNE } from "../src/core/Scriptable/Actor.js";
import { StoreType } from "../src/core/Store.js";
import {
	bindStoreHealWindow,
	bindStoreIdentifyWindow,
	bindStoreSession,
	bindStoreShoppingWindow,
} from "../src/GUIScripts/GUISTORE.js";
import { bindItemSlotActions } from "../src/GUIScripts/InventoryCommon.js";
import { IE } from "../src/includes/ie_stats.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

// ---------- 1. Actor.displayCombatFeedback's `<DAMAGER>` (Actor.cpp:4583–4680) ----------

function mkFeedbackActor(overrides = {}) {
	const calls = { constStr: [], strName: [], tokens: new Map() };
	const a = new Actor({ hasPCStats: true });
	a.Name = "DEFENDER";
	a.services = {
		gameControl: { inDialog: () => false },
		// the detailed ("how"/"iwd2") branch: DamageDetail1 exists
		hasStringReference: (ref) => ref === HCStrings.DamageDetail1,
		damageInfo: () => new Map([[1, { strref: 42 }]]),
		getTokenDictionary: () => calls.tokens,
		hasFeedback: () => true,
		hasFeature: () => false,
		getString: (ref) => `str${ref}`,
		getHCString: (ref) => `hc${ref}`,
		displaymsg: {
			displayConstantStringName: (ref, color, who) => calls.constStr.push([ref, color, who]),
			displayStringName: (msg, color, who) => calls.strName.push([msg, color, who]),
			getColor: (c) => c,
		},
		getResDataINI: () => null,
		...overrides,
	};
	a.overHead = { setText: () => {} };
	a.playHitSound = () => {};
	a._calls = calls;
	return a;
}

test("r1694 P0-1: a hitter actor fills the DAMAGER token (ScriptableType.Type, Actor.cpp:4633)", () => {
	const victim = mkFeedbackActor();
	const hitter = new Actor({ hasPCStats: true });
	hitter.Name = "HITTER";
	victim.displayCombatFeedback(7, 0, 1, hitter);
	assert.equal(victim._calls.constStr.length, 1, "one feedback line");
	const [strref] = victim._calls.constStr[0];
	assert.equal(strref, HCStrings.DamageDetail1, "the with-damager detail string");
	assert.equal(
		victim._calls.tokens.get("DAMAGER"),
		hitter.getName(),
		"the damager name reaches the token",
	);

	// without a damager upstream falls back to the damage-only variant (strref - offset)
	const trap = mkFeedbackActor({ getHCString: () => "Takes <AMOUNT> <TYPE> damage" });
	trap.displayCombatFeedback(7, 0, 1, null);
	assert.equal(trap._calls.constStr[0][0], HCStrings.Damage1);

	// BG2:EE's text for it has no amount, so the port adds one (DAMAGE-AMOUNT-1)
	const said = [];
	const poisoned = mkFeedbackActor({ getHCString: () => "Damage Taken" });
	poisoned.svc().displaymsg.displayStringName = (text) => said.push(text);
	poisoned.displayCombatFeedback(7, 0, 1, null);
	assert.deepEqual(said, ["Damage Taken (7)"]);
});

test("r1694 P0-1: DR_IMMUNE with a damager reports the immunity (Actor.cpp:4658)", () => {
	const victim = mkFeedbackActor({ hasFeedback: () => false });
	const hitter = new Actor({ hasPCStats: true });
	hitter.Name = "HITTER";
	victim.displayCombatFeedback(0, DR_IMMUNE, 1, hitter);
	assert.equal(victim._calls.constStr.length, 1, "the immunity line is shown");
	assert.equal(victim._calls.constStr[0][0], HCStrings.DamageImmunity);
});

// ---------- 2. Game.getPC(onlyAlive) (Game.cpp:222–239) ----------

const alive = () => ({ getStat: () => 0 });
const dead = () => ({ getStat: () => IE.STATE_DEAD });

test("r1694 DISPROVEN: getPC(onlyAlive) indexes the array, the dead consume a slot (Game.cpp:222–239)", () => {
	// The sweep claimed upstream "skips dead PCs without consuming a slot". Re-reading
	// Game.cpp:229–236 shows `--slot;` *outside* the IsAlive test, i.e. the slot is the
	// array position; a dead occupant makes the call return null rather than shifting.
	// This pin keeps the port on the oracle.
	const game = new Game({});
	const a = alive();
	const b = dead();
	const c = alive();
	game.pcs = [a, b, c];
	assert.equal(game.getPC(0), a, "indexed read keeps the raw slot");
	assert.equal(game.getPC(1), b);
	assert.equal(game.getPC(0, true), a, "a living slot 0");
	assert.equal(game.getPC(1, true), null, "a dead slot 1 yields nothing");
	assert.equal(game.getPC(2, true), c, "slot 2 is still the third party position");
	assert.equal(game.getPC(9, true), null, "out of range");
	assert.equal(game.getPC(9), null, "out of range");
});

// ---------- 2b. Game.getGlobalTint reads core->Time (Game.cpp:2205–2212) ----------

test("r1694 W11-WORLD-P0-1: the day/night tint resolves the hour through core->Time", () => {
	const make = (hour) => {
		const g = new Game({ time: { getHour: () => hour } });
		g.area = {
			AreaFlags: 0,
			AreaType: AREA_TYPE.OUTDOOR | AREA_TYPE.DAYNIGHT,
		};
		return g;
	};
	// the Game services bag never carried a getHour, so this used to be hour 0 for every
	// call: NIGHT tint at noon and DUSK unreachable.
	const rgba = (tint) => [tint.r, tint.g, tint.b, tint.a];
	assert.equal(make(12).getGlobalTint(), null, "noon carries no tint");
	assert.deepEqual(rgba(make(23).getGlobalTint()), [0x80, 0x80, 0xe0, 0x40], "night is bluish");
	assert.deepEqual(rgba(make(21).getGlobalTint()), [0xe0, 0x80, 0x80, 0x40], "dusk is reddish");
	assert.deepEqual(rgba(make(3).getGlobalTint()), [0xe0, 0x80, 0x80, 0x40], "03:00 is still dusk");
});

// ---------- 3. GameControl controller buttons (GameControl.cpp:2491–2504) ----------

test("r1694 P0-3: BACK sets the action flag, and Y/X/A/START delegate like GameControl::OnControllerButtonDown (GameControl.cpp:2491–2504)", () => {
	const gc = new GameControl();
	const flags = [];
	gc.services = { setEventFlag: (f) => flags.push(f) };
	assert.equal(gc.onControllerButtonDown({ button: ControllerButton.BACK }), true);
	assert.equal(flags.length, 1, "EF_ACTION|EF_RESETTARGET was requested");
	// before the fix the string cases never matched and the default returned false,
	// so every A/B/stick/START press (and their pause/text-input handling) was dropped
	assert.equal(gc.onControllerButtonDown({ button: ControllerButton.START }), true, "START pauses");
	assert.equal(
		gc.onControllerButtonDown({ button: ControllerButton.GUIDE }),
		true,
		"GUIDE starts text input",
	);
});

// ---------- 4. Button state (Button.cpp:315–331, GUIDefines.py:115) ----------

test("r1694 P0-4d: ButtonState.ENABLED is the GUIDefines alias, and an invalid state is refused", () => {
	assert.equal(ButtonState.ENABLED, ButtonState.UNPRESSED, "IE_GUI_BUTTON_ENABLED == 0");
	const btn = new Button(new Region(0, 0, 20, 20));
	btn.setState(ButtonState.ENABLED);
	assert.equal(btn.state, ButtonState.UNPRESSED);
	btn.setState(ButtonState.SELECTED);
	btn.setState(undefined); // used to slip through the range guard
	assert.equal(
		btn.state,
		ButtonState.SELECTED,
		"an undefined state no longer corrupts ButtonState",
	);
	btn.setState(99);
	assert.equal(btn.state, ButtonState.SELECTED, "out of range is refused (Button.cpp:317)");
});

// ---------- 5. bindItemSlotActions and slot 0 (InventoryCommon.py:806–813) ----------

test("r1694 P0-5b: slot 0 (helmet) gets its press/right/shift handlers", () => {
	const gs = { gameData: {} };
	const svc = { gs, GameGetSelectedPCSingle: () => null };
	const helmet = new Button(new Region(0, 0, 20, 20));
	bindItemSlotActions(svc, helmet, 0, "inventory", true);
	for (const action of [
		ControlAction.Click,
		ControlAction.RightClick,
		ControlAction.ShiftClick,
		ControlAction.DragDropCreate,
		ControlAction.DragDropDest,
	])
		assert.ok(helmet.supportsAction(action), `slot 0 binds ${action}`);

	// an empty slot keeps the drop destination but no press handlers
	const empty = new Button(new Region(0, 0, 20, 20));
	bindItemSlotActions(svc, empty, 0, "inventory", false);
	assert.ok(empty.supportsAction(ControlAction.DragDropDest));
	assert.equal(empty.supportsAction(ControlAction.Click), false);
});

// ---------- 6. Store dictionary variables (GUISTORE.py:104–109,346,355) ----------

function addControl(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

function mkShoppingWindow(windows) {
	const win = windows.createWindow(2, new Region(0, 0, 640, 480));
	const button = (id) => addControl(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [0, 1, 2, 3, 44, 50, 0x10000003, 0x1000002a, 0x1000002b, 0x1000002c, 0x1000002e])
		button(id);
	for (const id of [11, 12]) addControl(win, id, new ScrollBar(new Region(0, id, 10, 80)));
	for (let i = 0; i < 6; i++) {
		button(5 + i);
		button(13 + i);
		addControl(win, 0x10000012 + i, new Label(new Region()));
		addControl(win, 0x1000001e + i, new Label(new Region()));
		addControl(win, 0x10000043 + i, new Label(new Region()));
	}
	return win;
}

function mkIdentifyWindow(windows) {
	const win = windows.createWindow(4, new Region(0, 0, 640, 480));
	const button = (id) => addControl(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [5, 0x10000001, 0x10000003, 0x10000005, 0x10000000, 23]) button(id);
	addControl(win, 7, new ScrollBar(new Region(0, 7, 10, 80)));
	for (let i = 0; i < 6; i++) {
		button(8 + i);
		addControl(win, 0x1000000c + i, new Label(new Region()));
	}
	return win;
}

function mkStore() {
	const stock = Array.from({ length: 20 }, (_, i) => ({
		ItemResRef: `ITEM000${i}`,
		Usages: [1],
		Flags: 0,
		AmountInStock: 3,
	}));
	return {
		Name: "SHOP05",
		StoreName: 100,
		Type: StoreType.Store,
		Flags: 3,
		items: stock,
		IDPrice: 100,
		isBag: () => false,
		getRealStockSize: () => stock.length,
		Capacity: 0,
	};
}

function mkSvc(vars = new Map()) {
	const pc = {
		inventory: { getSlotItem: () => null },
		getName: () => "CHARNAME",
		getStat: () => 40,
		getMaxEncumbrance: () => 400,
	};
	return {
		vars,
		isEE: true,
		getString: String,
		GameGetSelectedPCSingle: () => pc,
		GetSlots: (pc, _slotType, flag = 1) =>
			[].filter((index) => {
				const item = pc?.inventory?.getSlotItem?.(index) ?? null;
				return flag === 0 ? true : flag > 0 ? Boolean(item) : !item;
			}),
		getFont: () => null,
		playDefaultSound: () => {},
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		SetToken: () => {},
		gs: {
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: (ref) => ({
					extHeaders: [], // a real Item always carries its headers
					Name: ref,
					ItemIcon: ref,
					DescriptionIcon: ref,
					MaxStackAmount: 1,
					UsabilityBitmask: 0,
					getItemName: () => 100,
				}),
				getAnySprite: () => null,
				getFactoryResource: () => null,
				exists: () => false,
			},
			setVar: (name, value) => vars.set(name, value),
			getVar: (name) => vars.get(name) ?? 0,
			itemTypes: { checkItemType: () => false, canUseItemType: () => SLOT.ANY },
		},
		loadWindow: () => null,
	};
}

test("r1694 P0-4a: shopping rows carry LeftIndex (GUISTORE.py:346) / RightIndex (GUISTORE.py:355)", () => {
	const windows = new WindowManager();
	const win = mkShoppingWindow(windows);
	const session = {
		store: mkStore(),
		game: { partyGold: 100 },
		sv: { getItem: () => null },
		// Store::GetRealStockSize/GetItem(idx, true) (Store.cpp:65–77, :162–180): no
		// conditional stock here, so the trigger-aware view is the whole list.
		stockView() {
			return this.store.items;
		},
		purchasePrice: () => 10,
		salePrice: () => 5,
		saleQuote: () => 5,
		isValidStoreItem: () => 3,
	};
	bindStoreSession(session); // GUISTORE.py:195 — the store is the module global (r2101)
	bindStoreShoppingWindow(win, null, mkSvc());
	for (let i = 0; i < 6; i++) {
		assert.equal(win.getControl(5 + i).varName, "LeftIndex", `LBTN${i} binds LeftIndex`);
		assert.equal(win.getControl(5 + i).value, i, `LBTN${i} carries its row index`);
		assert.equal(win.getControl(13 + i).varName, "RightIndex", `RBTN${i} binds RightIndex`);
	}
	// OpenBag reads the pressed row back through the variable (GUISTORE.py:1146)
	win.getControl(13 + 3).performAction(ControlAction.Click);
	assert.equal(win.getControl(13 + 3).value, 3);
});

test("r1694 P0-4c: the store scrollbars bind LeftTopIndex (GUISTORE.py:446) / RightTopIndex (GUISTORE.py:455)", () => {
	const windows = new WindowManager();
	const win = mkShoppingWindow(windows);
	const vars = new Map();
	const session = {
		store: mkStore(),
		game: { partyGold: 100 },
		sv: { getItem: () => null },
		// Store::GetRealStockSize/GetItem(idx, true) (Store.cpp:65–77, :162–180): no
		// conditional stock here, so the trigger-aware view is the whole list.
		stockView() {
			return this.store.items;
		},
		purchasePrice: () => 10,
		salePrice: () => 5,
		saleQuote: () => 5,
		isValidStoreItem: () => 3,
	};
	bindStoreSession(session); // GUISTORE.py:195 — the store is the module global (r2101)
	const svc = mkSvc(vars);
	bindStoreShoppingWindow(win, null, svc);
	const left = win.getControl(11);
	const right = win.getControl(12);
	assert.equal(left.varName, "LeftTopIndex");
	assert.equal(right.varName, "RightTopIndex");
	// Control::SetValue writes the bound variable (Control.cpp:179–200)
	left.setValue(5);
	assert.equal(getGuiDictionary().get("LeftTopIndex"), 5, "scrolling writes the top index");
	assert.equal(left.value, 5);
	// the value survives the next focus update, because SetupScrollBar re-reads GetVar
	bound_again();
	function bound_again() {
		bindStoreShoppingWindow(win, null, svc);
		assert.equal(left.value, 5, "LeftTopIndex survives the re-bind");
	}
});

test("r1694 P0-4c: the identify window's scrollbar binds TopIndex (GUISTORE.py:529)", () => {
	const windows = new WindowManager();
	const win = mkIdentifyWindow(windows);
	const vars = new Map();
	const session = {
		store: mkStore(),
		game: { partyGold: 100 },
		sv: { getItem: () => null },
		isValidStoreItem: () => 0,
	};
	bindStoreSession(session); // GUISTORE.py:195 — the store is the module global (r2101)
	const pc = { inventory: { getSlotItem: () => ({ ItemResRef: "SW1H01" }) } };
	const svc = {
		...mkSvc(vars),
		GameGetSelectedPCSingle: () => pc,
		GetSlots: (pc, _slotType, flag = 1) =>
			[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((index) => {
				const item = pc?.inventory?.getSlotItem?.(index) ?? null;
				return flag === 0 ? true : flag > 0 ? Boolean(item) : !item;
			}),
	};
	bindStoreIdentifyWindow(win, null, svc);
	const bar = win.getControl(7);
	assert.equal(bar.varName, "TopIndex", 'SetupScrollBar(…, "TopIndex", …)');
	bar.setValue(2);
	assert.equal(getGuiDictionary().get("TopIndex"), 2);
});

test("r1694 P0-4b: the heal window's scrollbar keeps its TopIndex sync (GUISTORE.py:743)", () => {
	const windows = new WindowManager();
	const win = windows.createWindow(5, new Region(0, 0, 640, 480));
	const button = (id) => addControl(win, id, new Button(new Region(0, id, 20, 20)));
	for (const id of [5, 23, 0x10000000, 0x10000001, 0x10000003]) button(id);
	addControl(win, 7, new ScrollBar(new Region(0, 7, 10, 80)));
	for (let i = 0; i < 6; i++) {
		button(8 + i);
		addControl(win, 0x1000000c + i, new Label(new Region()));
	}
	const vars = new Map();
	const store = {
		...mkStore(),
		CuresCount: 12,
		StoreName: -1,
		getCure: () => null,
	};
	const session = { store, game: { partyGold: 100 }, sv: { getItem: () => null } };
	bindStoreSession(session); // GUISTORE.py:195 — the store is the module global (r2101)
	bindStoreHealWindow(win, null, mkSvc(vars));
	const bar = win.getControl(7);
	assert.equal(bar.varName, "TopIndex");
	bar.setValue(3);
	assert.equal(getGuiDictionary().get("TopIndex"), 3, "a scroll still updates TopIndex");
});

test("r1694 GUI-6b: MakeEscape keeps one hotkey slot and ESC runs the button, not the window close", () => {
	// LevelUp.py:76–79 presses Done with MakeDefault() *and* MakeEscape(); Button::SetHotKey
	// (Button.cpp:690–711) starts with UnregisterHotKey(), so the button keeps a single
	// binding — ESC — and RETURN leaves the window's hotkey table. Window::DispatchKey
	// (Window.cpp:463–483) consults that table before OnKeyPress, so ESC then runs the
	// button instead of Window.cpp:681–683's Close(): that is LevelUp's "so we don't stack
	// upgrades" guard. RETURN still activates a *focused* control through
	// Control::OnKeyPress (Control.cpp:326–333), which is how Done stays keyboard-usable.
	const windows = new WindowManager();
	const win = windows.createWindow(3, new Region(0, 0, 640, 480));
	const done = addControl(win, 0, new Button(new Region(0, 0, 20, 20)));
	let presses = 0;
	done.setAction(ControlAction.Click, () => {
		presses++;
	});
	done.makeDefault();
	assert.deepEqual(done.hotKey, { key: GEM_KEY.RETURN, mod: 0, global: false });
	done.makeEscape();
	assert.deepEqual(done.hotKey, { key: GEM_KEY.ESCAPE, mod: 0, global: false }, "one slot");
	assert.equal(win.hotKeys.has(GEM_KEY.RETURN), false, "MakeEscape dropped the RETURN entry");
	assert.equal(typeof win.hotKeys.get(GEM_KEY.ESCAPE), "function", "ESC is the live entry");
	let closes = 0;
	const realClose = win.close.bind(win);
	win.close = () => {
		closes++;
		return realClose();
	};
	win.dispatchEvent({ type: EventType.KeyDown, keycode: GEM_KEY.ESCAPE, mod: 0 });
	assert.equal(presses, 1, "ESC runs the button");
	assert.equal(closes, 0, "ESC did not reach Window::OnKeyPress's Close()");
	// the un-hotkeyed RETURN still reaches the focused control (Control.cpp:326–333)
	win.dispatchEvent({ type: EventType.KeyDown, keycode: GEM_KEY.RETURN, mod: 0 });
	assert.equal(presses, 2, "RETURN activates the control through Control::OnKeyPress");
	assert.equal(closes, 0, "and still never closes the window behind it");
});

test("r1694e: attachGameControl ports Interface.cpp:879–882 and unlocks the control's event gate", () => {
	// The enter-game step the port never had:
	//   gamewin->AddSubviewInFrontOfView(gc); SetDisabled(false); SetVisible(true); Focus();
	// Without it `gc.window` stayed null, so GameControl.cpp:689/1672
	// (`!window || window->IsDisabled() || (Flags() & IgnoreEvents)`) could not be evaluated
	// and the port read a host-invented `services.ignoreEvents` flag instead.
	const windows = new WindowManager();
	const gameWin = windows.getGameWindow();
	gameWin.setFlags(ViewFlags.Disabled | ViewFlags.Invisible, BitOp.SET);
	let heads = 0;
	const gc = new GameControl(new Region(0, 0, 640, 480), { displayHeadHPNames: () => heads++ });
	setWindowManager(windows);
	setGameControl(gc);
	try {
		assert.equal(gc.window, null, "not attached yet");
		assert.equal(gc.dispatchEvent({ keycode: GEM_KEY.TAB }), false, "a detached control refuses");
		assert.equal(attachGameControl(), true);
		assert.equal(gc.window, gameWin, "the control is a subview of the game window");
		assert.equal(gameWin.isDisabled(), false, "SetDisabled(false)");
		assert.equal(
			Boolean(gameWin.flags & ViewFlags.Invisible),
			false,
			"SetVisible(true) clears the Invisible flag",
		);
		// `Window` is a ScrollView: the control lands in its contentView, and `window` walks up
		assert.ok(gc.superView, "AddSubviewInFrontOfView");
		// now the gate is the window's state, exactly as upstream
		assert.equal(gc.dispatchEvent({ keycode: GEM_KEY.TAB }), true, "TAB reaches the control");
		assert.equal(heads, 1);
		gameWin.setFlags(ViewFlags.Disabled, BitOp.OR);
		assert.equal(
			gc.dispatchEvent({ keycode: GEM_KEY.TAB }),
			false,
			"a disabled game window (a top window is open) blocks the control",
		);
	} finally {
		setGameControl(null);
		setWindowManager(null);
	}
});
