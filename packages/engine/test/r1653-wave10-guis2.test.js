// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUIS2-7/-8/-9 — the BG2:EE inventory window's three missing bindings:
//   -7: the two clothing-colour buttons (controls 62/63) were never bound, and the
//       COLGRAD swatch never drawn (bg2/GUIINV.py:41–52, :182–188);
//   -8: the four drag-hover handlers (InventoryCommon.py:214–245) had no JS
//       counterpart, so dragging over a slot never highlighted the target;
//   -9: the window's close hook was never registered (bg2/GUIINV.py:106 →
//       InventoryCommon.py:32–43), so a cursor-held item stayed glued to the cursor.

import assert from "node:assert/strict";
import test from "node:test";
import {
	BitOp,
	ButtonFlags,
	ButtonState,
	CHUImporter,
	ControlAction,
	createWindowFromChu,
	EventMgr,
	extToType,
	getScriptingView,
	IE,
	parseChu,
	SV_HEIGHT,
	SV_WIDTH,
	selectionChanged,
	toggleInventoryWindow,
	updateInventoryWindow,
	viewAddAlias,
	WindowFlags,
	WindowManager,
	WindowPosition,
} from "@grb/engine";
import { SLOT } from "../src/core/Inventory.js";
import {
	mouseEnterGround,
	mouseEnterSlot,
	mouseLeaveGround,
} from "../src/GUIScripts/InventoryCommon.js";
import {
	dragItem,
	getSlotItem,
	getSlotType,
	isDraggingItem,
} from "../src/plugins/GUIScript/GUIScript.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("BG2:EE GUIINV binds the colour pickers, the drag hovers and the close hook", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { bootEngine } = await import("@grb/engine");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
			getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		}),
	);
	const hudChu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const createHudWindow = (id) =>
		createWindowFromChu(
			hudChu,
			hudChu.windows.findIndex((w) => w.windowId === id),
			{
				windowManager: manager,
				getString: (ref) => eng.getString(ref),
				getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
				getButtonFont: () => null,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
				hasFeature: eng.gameData.services.hasFeature,
			},
		);
	const menu = createHudWindow(0);
	const actions = createHudWindow(3);
	const messages = createHudWindow(12);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	for (const win of [menu, actions, messages]) win.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);
	viewAddAlias(actions, "ACTWIN", 0, true);
	viewAddAlias(messages, "MSGWIN", 0, true);
	const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	assert.equal(eng.game.selectPCSingle(fighter.InParty), true);
	// Give the doll a colour to draw and the inventory an item to lift.
	fighter.setBase(IE.IE_MAJOR_COLOR, 11);
	fighter.setBase(IE.IE_MINOR_COLOR, 22);
	// Put the sword in a backpack slot (SLOT.INVENTORY) so it can be lifted.
	const slotTable = eng.game.slotTable;
	let backpackRow = -1;
	for (let row = 0; row < slotTable.slots.length && backpackRow < 0; row++) {
		if (slotTable.querySlotType(slotTable.querySlot(row)) & SLOT.INVENTORY) backpackRow = row;
	}
	assert.ok(backpackRow >= 0, "the slot table has an inventory slot");
	fighter.inventory.addSlotItemRes("SW1H01", slotTable.querySlot(backpackRow), 0, 0, 0);

	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
		return eng.isPaused() ? 1 : 0;
	};
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => views[name] ?? null,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUIINV", pos),
		gamePause,
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// bg2/GUIINV.py:100,115,195 — the real bindings; the port's invented `vars` bag is
		// gone (r2087/FA-48) and GUIINV must not read it back.
		SetVar: (name, value) => eng.dictionary.set(name, value),
		GetVar: (name) => eng.dictionary.get(name) ?? null,
		getWindow: () => getScriptingView("WIN_INV", 0),
		refresh: () => {
			const win = getScriptingView("WIN_INV", 0);
			if (win) updateInventoryWindow(win, svc);
		},
		// InventoryCommon.py:92 — the armour-switch refusal asks this trigger through
		// GemRB.EvaluateString, never a facade `inCombat` (r2095).
		evaluateString: (text) => text === "ActuallyInCombat()" && false,
		updatePortraitWindow: () => false,
		closeContainerWindow: () => false,
		playSound: () => false,
	};
	eng.guiHooks.selectionChanged = () => selectionChanged(svc);
	getScriptingView("GUIINV", 2)?.close();

	toggleInventoryWindow(svc, null);
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored inventory page");

	// -7: both colour buttons carry the INVBUT sprites, the PICTURE flag, the
	// translated tooltip and a click handler (bg2/GUIINV.py:41–52).
	for (const [id, tip] of [
		[62, 12007],
		[63, 12008],
	]) {
		const button = page.getControl(id);
		assert.ok(button, `colour button ${id} exists`);
		assert.ok(button.flags & ButtonFlags.PICTURE, `control ${id} is a picture button`);
		assert.equal(button.tooltip, eng.getString(tip), `control ${id} tooltip`);
		assert.equal(button.supportsAction(ControlAction.Click), true, `control ${id} is clickable`);
		// RefreshInventoryWindow drew the COLGRAD swatch (:182–188).
		assert.ok(button.picture, `control ${id} shows its COLGRAD swatch`);
	}

	// -8: the ground pile and the equipment slots answer hover events.
	for (let i = 0; i < 8; i++) {
		const ground = page.getControl(68 + i);
		if (!ground) continue;
		assert.equal(ground.supportsAction(ControlAction.HoverBegin), true, `ground ${i} hover`);
		assert.equal(ground.supportsAction(ControlAction.HoverEnd), true, `ground ${i} leave`);
	}

	// Lifting an item puts it on the cursor; hovering the pile then highlights it
	// (InventoryCommon.py:237–245).
	dragItem(eng.guiScript, fighter, backpackRow, 0, 0);
	assert.ok(isDraggingItem(eng.guiScript), "the item is on the cursor");
	const ground = page.getControl(68);
	mouseEnterGround(svc, ground);
	assert.equal(
		ground.state,
		ButtonState.SELECTED,
		`MouseEnterGround highlights the pile (dragging=${isDraggingItem(svc.gs)}, gsSame=${svc.gs === eng.guiScript})`,
	);
	ground.performAction(ControlAction.HoverEnd);
	assert.equal(ground.state, ButtonState.FAKEPRESSED, "MouseLeaveGround restores the drag state");

	// A slot hover re-runs UpdateSlot and then reports whether the dragged item fits:
	// SELECTED when it does, ENABLED for a plain hover (InventoryCommon.py:214–228).
	// GUIINV binds each slot button with `value = slot + 1` (GUIINV.js:121), and
	// MouseLeaveSlot/UpdateSlot read `Button.Value - 1` back as the slot-table row.
	const rowType = getSlotType(eng.guiScript, backpackRow, fighter);
	const slotButton = page.getControl(rowType.ID);
	assert.ok(slotButton, `the backpack slot's control ${rowType.ID} exists`);
	assert.equal(slotButton.value, backpackRow, "the bound slot carries its row");
	mouseEnterSlot(svc, slotButton);
	assert.equal(slotButton.state, ButtonState.SELECTED, "a fitting slot highlights the drop");
	// Converse: a slot whose type refuses the item is only a plain hover. The refusal is
	// injected through the svc's gs so the real binding stays untouched.
	mouseEnterSlot(
		{
			...svc,
			gs: {
				...eng.guiScript,
				itemTypes: { ...eng.guiScript.itemTypes, canUseItemType: () => 0 },
			},
		},
		slotButton,
	);
	assert.equal(slotButton.state, ButtonState.ENABLED, "a refusing slot is a plain hover");

	// -9: a focus pass runs UpdateInventoryWindow, which is what re-registers the
	// close hook upstream (GUICommonWindows.py:190–195); closing the window then
	// drops the cursor item back into the inventory and takes the top window down.
	page.focusGained();
	page.close();
	assert.equal(isDraggingItem(eng.guiScript), false, "the cursor item went back to the inventory");
	const recovered = [];
	for (let slot = 0; slot < 40; slot++) {
		const entry = getSlotItem(eng.guiScript, fighter, slot);
		if (entry?.ItemResRef === "SW1H01") recovered.push(slot);
	}
	assert.ok(recovered.length > 0, "the sword is back in the inventory after the close");
});
