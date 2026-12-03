// SPDX-License-Identifier: GPL-2.0-or-later
// Interface.cpp:868–874 order: Game.EnterGame runs MessageWindow.OnLoad (bg2
// Game.py:20–24) before ChangeMap loads the protagonist's area, so Game::LoadMap's
// EndLoadScreen (LoadScreen.py:61–64) appends the loading hint into MsgSys.
// Data-gated on the mounted BG2:EE install (GRB_TEST_EE=1).

import assert from "node:assert/strict";
import test from "node:test";
import {
	ButtonState,
	bootEngine,
	ControlAction,
	EventMgr,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	getDraggedItem,
	getScriptingView,
	IE_INV_ITEM,
	Inventory,
	Point,
	ProtagonistMode,
	Region,
	ScriptEngine,
	SLOT,
	Sprite2D,
} from "@grb/engine";
import { setTimerClock, updateTimers } from "../../packages/engine/src/core/Interface.js";
import { IE } from "../../packages/engine/src/includes/ie_stats.js";
import { loadHudWindows, openHudCanvas, prepareHudWindowManager } from "./gui-window.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

test("first map load after the HUD panes appends the load hint to MsgSys", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	let swaps = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		// Interface::LoadProgress (Interface.cpp:3116–3133) swaps the video buffers.
		video: { swapBuffers: () => swaps++ },
		logger: quiet,
	});
	let now = 0;
	setTimerClock(() => now);
	const previousLoadMap = eng.game.services.loadMapResource;
	try {
		const prepared = prepareHudWindowManager(eng, { getScreenSize: () => ({ w: 1024, h: 768 }) });
		const [windows, repeat] = await Promise.all([
			loadHudWindows(eng, "GUIW10", prepared),
			loadHudWindows(eng, "guiw10", prepared),
		]);
		assert.ok(repeat === windows, "concurrent loads reuse the fully bound HUD");
		// Node has no video driver: keep the real manager for LoadWindow but let
		// LoadProgress's DrawWindows pass record instead of rasterizing.
		let draws = 0;
		eng.guiHooks.windowManager = {
			setCursorFeedback: () => 0,
			drawWindows: () => draws++,
		};
		assert.ok(windows?.msgWin, "GUIW10 message pane loads");
		const log = getScriptingView("MsgSys", 0);
		assert.equal(log, windows.msgWin.getControl(1), "MessageWindow.OnLoad aliases MsgSys");
		// Record the TextArea::AppendText calls; the markup layout itself needs the
		// BAM fonts, which TextArea tests pin separately.
		const appended = [];
		const append = log.appendText.bind(log);
		log.appendText = (text) => {
			appended.push(text);
			return append(text);
		};

		// Game::LoadMap (Game.cpp:856–902): uncached map → StartLoadScreen/
		// SetLoadScreen, then LoadProgress(100) → EndLoadScreen.
		eng.game.services.loadMapResource = () => ({ getScriptRef: () => "AR0602" });
		assert.equal(eng.game.loadMap("AR0602", true), 0);
		const loadWin = getScriptingView("LOADWIN", 0);
		assert.ok(loadWin, "the guils loading window opened on the HUD manager");
		const hint = loadWin.getControl(2).queryText();
		assert.ok(hint, "the loading window carries a hint");
		// LoadScreen.py:62–63 — the same hint, in the authored markup.
		assert.deepEqual(appended, [`[p][color=f1f28d]${hint}[/color][/p]\n`]);
		assert.deepEqual([draws, swaps], [1, 1], "LoadProgress(100) drew and swapped once");
		assert.equal(loadWin.isVisible(), true, "the window closes on its 500ms timer");
		now = 500;
		updateTimers(now);
		assert.equal(getScriptingView("LOADWIN", 0), null, "the closed window drops its alias");
	} finally {
		eng.game.services.loadMapResource = previousLoadMap;
		now = 10_000;
		setTimerClock(null);
		for (const group of ["LOADWIN", "LOAD_PROG"]) {
			const ref = ScriptEngine.getScriptingRef(group, 0);
			ref?.getObject().removeScriptingRef(ref);
		}
	}
});

test("BG2:EE HUD opens scripted Record, Inventory, Store, Journal and Map windows through screen input", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async (t) => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createSDL } = await import("@grb/sdl");
	const { SDL20VideoDriver, loadGameFonts, extToType, setVideoDriver } = await import(
		"@grb/engine"
	);
	const { Verbal } = await import("../../packages/engine/src/core/Scriptable/Actor.js");
	const path = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	let now = 0;
	const SDL = createSDL({ now: () => now, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 1024, h: 768 }, 32, false, "CHU test", false), 0);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path, Width: 1024, Height: 768 },
		logger: quiet,
		video,
		getMilliseconds: () => now,
	});
	setVideoDriver(video);
	await loadGameFonts({
		loadTable: (name) => eng.gameData.loadTable(name),
		loadBam: eng.cache.peekBamFont,
		getTtfBytes: (name) => eng.scheduler.getBytesSync(name, extToType("ttf")),
		video,
	});
	await eng.loadCampaignTemplate();
	eng.game.locals.set("CHAPTER", 0);
	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "Fighter" });
	const mage = eng.createPartyMember({ classId: 1, level: 5, name: "Mage" });
	for (const pc of [fighter, mage]) eng.game.joinParty(pc);
	mage.StrRefs[Verbal.Bio] = 10645;
	mage.setBase(IE.IE_MC_FLAGS, mage.getStat(IE.IE_MC_FLAGS) | IE.MC_EXPORTABLE);
	eng.game.selectActor(fighter, true, 1);
	eng.game.selectPCSingle(fighter.InParty);

	const loadRequests = [];
	let navigation = Promise.withResolvers();
	const savedNames = [];
	let saveOutcome = Promise.withResolvers();
	let exits = 0;
	const previewSprite = new Sprite2D(new Region(0, 0, 4, 2));
	let captures = 0;
	eng.saveGame = (name, _slot, preview) => {
		savedNames.push(name);
		assert.equal(preview, previewSprite, "Options passes its captured preview to the writer");
		return 0;
	};
	const hud = await openHudCanvas(eng, "GUIW10", {
		hud: {
			getSingleSelection: () => eng.game.getSelectedPCSingle(),
			getTarget: () => eng.control.overMe,
		},
		getScreenSize: () => ({ w: 1024, h: 768 }),
		gameControl: eng.control,
		saves: {},
		saveOperation: (write) => {
			write();
			return saveOutcome.promise;
		},
		onQuitGame: () => exits++,
		onLoadGame: (slot) => {
			loadRequests.push(slot);
			return navigation.promise;
		},
	});
	assert.ok(hud);
	video.setEventMgr(hud.events);
	t.after(() => hud.manager.dispose());

	function click(window, id, button = GEM_MB.ACTION, mod = 0) {
		const control = window.getControl(id);
		assert.ok(control, `window ${window.windowId} control ${id} exists`);
		clickPoint(
			control.convertPointToScreen(
				new Point(Math.floor(control.frame.w / 2), Math.floor(control.frame.h / 2)),
			),
			button,
			mod,
		);
	}

	function clickPoint(point, button = GEM_MB.ACTION, mod = 0) {
		now += hud.events.DCDelay + 1;
		hud.events.dispatchEvent(EventMgr.createMouseMotionEvent(point, mod));
		hud.events.dispatchEvent(EventMgr.createMouseBtnEvent(point, button, true, mod));
		hud.events.dispatchEvent(EventMgr.createMouseBtnEvent(point, button, false, mod));
	}
	const key = (code) => {
		hud.events.dispatchEvent(EventMgr.createKeyEvent(code, true));
		hud.events.dispatchEvent(EventMgr.createKeyEvent(code, false));
	};

	const highlightFlags = 0x06; // Map.h:230–231 DEBUG_SHOW_CONTAINERS and DEBUG_SHOW_DOORS
	const tab = (down) => hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.TAB, down));
	tab(true);
	assert.equal(eng.control.mapDebugFlags() & highlightFlags, highlightFlags, "Tab reveals objects");
	assert.equal(eng.control.revealDetails, false, "Tab leaves the sidebar toggle off");
	click(hud.partyWin, 9);
	tab(false);
	assert.equal(eng.control.revealDetails, true, "clicking during Tab keeps the toggle on");
	tab(true);
	click(hud.partyWin, 9);
	assert.equal(eng.control.revealDetails, false, "the second click turns off the toggle");
	assert.equal(eng.control.mapDebugFlags() & highlightFlags, highlightFlags, "Tab still reveals");
	click(hud.menuWin, 4);
	const records = getScriptingView("GUIREC", 2);
	assert.equal(hud.getTopWindow(), records);
	tab(false);
	assert.equal(
		eng.control.mapDebugFlags() & highlightFlags,
		0,
		"Tab releases inside the Records page",
	);
	click(hud.partyWin, 1);
	assert.equal(eng.game.getSelectedPCSingle(), mage);
	click(records, 1);
	const info = hud.manager.modalWindow();
	assert.ok(info);
	assert.equal(info, getScriptingView("GUIREC", 4));
	assert.equal(info.getControl(0x10000000).queryText(), mage.getLongName());
	assert.match(info.getControl(0x10000006).queryText(), /hour/);
	click(info, 26);
	const biography = hud.manager.modalWindow();
	assert.equal(biography, getScriptingView("GUIREC", 12));
	assert.equal(biography.getControl(0).queryText(), eng.getString(10645));
	click(biography, 2);
	assert.equal(hud.manager.modalWindow(), info);
	click(info, 24);
	assert.equal(hud.manager.modalWindow(), null);
	click(records, 50);
	const customize = hud.manager.modalWindow();
	assert.equal(customize?.windowId, 17, "Customize opens GUIREC:17");
	click(customize, 9);
	const bioEditor = hud.manager.modalWindow();
	assert.equal(bioEditor?.windowId, 23, "Biography opens GUIREC:23");
	const bioText = bioEditor.getControl(4);
	assert.equal(bioText.queryText(), eng.getString(10645));
	assert.ok(bioText.scrollview.vscroll);
	click(bioEditor, 5);
	click(bioEditor, 4);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Mage's custom biography" } });
	assert.equal(bioText.queryText(), "Mage's custom biography");
	click(bioEditor, 1);
	assert.equal(eng.getString(mage.getVerbalConstant(Verbal.Bio)), "Mage's custom biography");
	assert.equal(hud.manager.modalWindow()?.windowId, 17);
	click(customize, 7);
	hud.closeTop();

	const slots = eng.game.slotTable;
	const backpack = slots.slots.findIndex(
		(_, slot) => slots.querySlotType(slot) & SLOT.INVENTORY && !fighter.inventory.getSlotItem(slot),
	);
	assert.ok(backpack >= 0);
	const weaponBase = Inventory.getWeaponSlot();
	const weapon = Array.from({ length: 4 }, (_, i) => weaponBase + i).find(
		(slot) => !fighter.inventory.getSlotItem(slot),
	);
	assert.ok(weapon != null);
	fighter.inventory.addSlotItemRes("AROW01", backpack, 20, 0, 0);
	fighter.inventory.addSlotItemRes("DAGG11", weapon, 0, 0, 0);
	assert.equal(fighter.inventory.getSlotItem(weapon)?.ItemResRef.toUpperCase(), "DAGG11");
	fighter.inventory.getSlotItem(weapon).Flags |= IE_INV_ITEM.IDENTIFIED;
	fighter.PCStats.QuickWeaponSlots[0] = weapon;
	fighter.inventory.setEquippedSlot(weapon - weaponBase, 0);
	eng.game.selectActor(fighter, true, 1);
	eng.game.selectPCSingle(fighter.InParty);
	click(hud.menuWin, 3);
	const inventory = hud.getTopWindow();
	assert.equal(inventory?.windowId, 2, "Inventory opens from the HUD");
	assert.ok(inventory === getScriptingView("GUIINV", 2), "the authored inventory pack is active");
	assert.ok(eng.game.getSelectedPCSingle() === fighter, "Fighter is selected for inventory");
	assert.equal(fighter.inventory.getSlotItem(backpack)?.ItemResRef.toUpperCase(), "AROW01");
	assert.equal(fighter.inventory.getSlotItem(backpack)?.Usages[0], 20);
	const stackId = slots.querySlotID(backpack);
	const stackButton = inventory.getControl(stackId);
	assert.equal(
		slots.querySlot(stackButton.value),
		backpack,
		"the stack control addresses its native slot",
	);
	assert.ok(
		stackButton.supportsAction(ControlAction.ShiftClick),
		"the stack control has a split handler",
	);
	click(inventory, stackId, GEM_MB.ACTION, GEM_MOD.SHIFT);
	const split = hud.manager.modalWindow();
	assert.equal(split?.windowId, 4, "Shift-click opens GUIINV:4");
	const count = split.getControl(6);
	assert.equal(count.queryText(), "10");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "xyz" } });
	assert.equal(count.queryText(), "10", "stack quantity rejects letters");
	key(GEM_KEY.BACKSPACE);
	key(GEM_KEY.BACKSPACE);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "3" } });
	assert.equal(count.queryText(), "3");
	click(split, 3);
	assert.equal(count.queryText(), "4");
	key(GEM_KEY.RETURN);
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(getDraggedItem(eng.gameData)?.item.Usages[0], 4);
	assert.equal(fighter.inventory.getSlotItem(backpack).Usages[0], 16);
	click(inventory, slots.querySlotID(backpack));
	assert.equal(getDraggedItem(eng.gameData), null);
	assert.equal(fighter.inventory.getSlotItem(backpack).Usages[0], 20);

	click(inventory, slots.querySlotID(weapon), GEM_MB.MENU);
	const weaponInfo = hud.manager.modalWindow();
	assert.equal(weaponInfo?.windowId, 5);
	click(weaponInfo, 8);
	const abilities = hud.manager.modalWindow();
	assert.equal(abilities?.windowId, 6);
	click(abilities, 2);
	key(GEM_KEY.RETURN);
	assert.ok(hud.manager.modalWindow() === weaponInfo, "Enter returns to the item details");
	assert.equal(fighter.PCStats.getHeaderForSlot(weapon), 1);
	assert.equal(fighter.inventory.EquippedHeader, 1, "the equipped weapon uses the melee header");
	click(weaponInfo, 8);
	const reopened = hud.manager.modalWindow();
	assert.equal(reopened?.windowId, 6);
	assert.equal(reopened.getControl(2).state, ButtonState.SELECTED);
	click(reopened, 1);
	key(GEM_KEY.ESCAPE);
	assert.ok(hud.manager.modalWindow() === weaponInfo, "Escape returns to the item details");
	assert.equal(
		fighter.PCStats.getHeaderForSlot(weapon),
		1,
		"Escape discards the changed selection",
	);
	assert.equal(fighter.inventory.EquippedHeader, 1);
	click(weaponInfo, 4);
	assert.equal(hud.manager.modalWindow(), null);
	hud.closeTop();

	const storeBar = await hud.openStore("ROGER");
	assert.ok(storeBar);
	const store = hud.getTopWindow();
	const stock = eng.gameData.getStore("ROGER").items[0];
	click(store, 5, GEM_MB.MENU);
	const itemInfo = hud.manager.modalWindow();
	assert.ok(itemInfo);
	assert.equal(itemInfo, getScriptingView("GUISTORE", 12));
	const item = eng.gameData.getItem(stock.ItemResRef);
	assert.equal(
		itemInfo.getControl(0x10000000).queryText(),
		eng.getString(item.getItemName(Boolean(stock.Flags & 1))),
	);
	assert.ok(itemInfo.getControl(5).queryText().length > 0);
	click(itemInfo, 4);
	assert.equal(hud.manager.modalWindow(), null);
	hud.closeTop();
	assert.equal(getScriptingView("WIN_STORE", 0), null);

	eng.game.locals.set("CHAPTER", 2);
	eng.guiScript.setJournalEntry("Chapter one user note", 0, 1);
	eng.guiScript.setJournalEntry("Chapter two user note", 0, 2);
	click(hud.menuWin, 2);
	const journal = getScriptingView("GUIJRNL", 2);
	assert.ok(journal);
	assert.equal(
		journal.getControl(0x1000000a).isVisible(),
		false,
		"sort caption does not overprint the chapter",
	);
	click(journal, 9);
	const noteRows = (page) => page.getControl(1).selectOptions.spans;
	const notes = (page) =>
		noteRows(page)
			.map((row) => row.text())
			.join("\n");
	assert.match(notes(journal), /Chapter two user note/);
	key(GEM_KEY.LEFT);
	assert.match(notes(journal), /Chapter one user note/);
	click(journal, 4);
	assert.match(notes(journal), /Chapter two user note/);
	click(journal, 10);
	const editor = hud.manager.modalWindow();
	assert.equal(editor, getScriptingView("GUIJRNL", 9));
	const entry = editor.getControl(0);
	assert.ok(entry.textContainer.textCursorSprite(), "the HUD supplies the configured caret");
	assert.ok(SDL.SDL_IsTextInputActive(), "opening the editable area starts text input");
	const scrollbar = entry.scrollview.vscroll;
	assert.ok(scrollbar, "the replacement text area uses the default scrollbar");
	entry.setText("Journal line\n".repeat(75));
	assert.ok(scrollbar.isVisible(), "long entries show the scrollbar");
	clickPoint(
		scrollbar.convertPointToScreen(new Point(scrollbar.frame.w / 2, scrollbar.frame.h - 2)),
	);
	assert.ok(entry.scrollview.scrollOffset().y < 0, "the down arrow scrolls the entry");
	entry.setText("");
	click(editor, 0);
	assert.ok(SDL.SDL_IsTextInputActive(), "clicking blank journal space keeps text input active");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Temporary journal entry" } });
	assert.equal(entry.queryText(), "Temporary journal entry");
	key(GEM_KEY.LEFT);
	assert.match(notes(journal), /Chapter two user note/);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "!" } });
	assert.equal(entry.queryText(), "Temporary journal entr!y", "Left moves the draft caret");
	const journalCount = eng.game.getJournalCount();
	click(editor, 1);
	assert.equal(hud.manager.modalWindow(), null, "Done closes the editor");
	assert.equal(eng.game.getJournalCount(), journalCount + 1, "Done stores one journal entry");
	const savedEntry = eng.game.getJournalEntry(journalCount);
	assert.equal(savedEntry.chapter, 2);
	assert.equal(eng.getString(savedEntry.strRef), "Temporary journal entr!y");
	assert.match(notes(journal), /Temporary journal entr!y/);
	click(journal, 10);
	const draft = hud.manager.modalWindow();
	const draftText = draft.getControl(0);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Draft to discard" } });
	assert.equal(draftText.queryText(), "Draft to discard");
	click(draft, 4);
	const discard = hud.manager.modalWindow();
	assert.equal(discard?.windowId, 8, "Delete opens the authored confirmation");
	assert.equal(discard.getControl(3).queryText(), eng.getString(57669));
	click(discard, 1);
	assert.equal(hud.manager.modalWindow(), draft, "Cancel returns to the draft");
	assert.equal(draftText.queryText(), "Draft to discard");
	assert.ok(SDL.SDL_IsTextInputActive(), "Cancel restores text input in the editor");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " after revision" } });
	assert.equal(draftText.queryText(), "Draft to discard after revision");
	click(draft, 4);
	click(hud.manager.modalWindow(), 0);
	assert.equal(hud.manager.modalWindow(), null, "confirm discards the draft and closes the editor");
	assert.equal(SDL.SDL_IsTextInputActive(), 0, "discard ends text input");
	assert.equal(eng.game.getJournalCount(), journalCount + 1);
	assert.equal(eng.getString(savedEntry.strRef), "Temporary journal entr!y");
	key(GEM_KEY.LEFT);
	click(journal, 10);
	const earlierEditor = hud.manager.modalWindow();
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Filed in chapter one" } });
	click(earlierEditor, 1);
	const earlierNote = eng.game.getJournalEntry(journalCount + 1);
	assert.equal(earlierNote.chapter, 1, "the note goes into the chapter being viewed");
	assert.equal(eng.game.locals.get("CHAPTER"), 2, "browsing keeps the campaign chapter");
	assert.match(notes(journal), /Filed in chapter one/);
	hud.closeTop();
	click(hud.menuWin, 2);
	const reopenedJournal = getScriptingView("GUIJRNL", 2);
	assert.equal(reopenedJournal.getControl(9).state, ButtonState.SELECTED);
	assert.match(notes(reopenedJournal), /Temporary journal entr!y/);
	const clickNote = (caption) => {
		const row = noteRows(reopenedJournal).find((note) => note.text().includes(caption));
		assert.ok(row, "saved note is present in the authored list");
		clickPoint(row.convertPointToScreen(new Point(8, Math.floor(row.frame.h / 2))));
	};
	const savedSnapshot = { ...savedEntry };
	clickNote("Temporary journal entr!y");
	const edit = hud.manager.modalWindow();
	assert.equal(edit?.windowId, 9);
	assert.equal(edit.getControl(0).queryText(), "Temporary journal entr!y");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " more" } });
	click(edit, 3);
	assert.equal(
		edit.getControl(0).queryText(),
		"Temporary journal entr!y",
		"Revert reloads saved text",
	);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " revised" } });
	click(edit, 1);
	assert.deepEqual(savedEntry, savedSnapshot, "editing retains the reference, date and chapter");
	assert.match(notes(reopenedJournal), /Temporary journal entr!y revised/);
	clickNote("Temporary journal entr!y revised");
	const deleteEditor = hud.manager.modalWindow();
	click(deleteEditor, 4);
	click(hud.manager.modalWindow(), 1);
	assert.equal(hud.manager.modalWindow(), deleteEditor);
	assert.equal(eng.game.getJournalCount(), journalCount + 2);
	click(deleteEditor, 4);
	click(hud.manager.modalWindow(), 0);
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(eng.game.getJournalCount(), journalCount + 1);
	assert.match(notes(reopenedJournal), /Chapter two user note/);
	assert.doesNotMatch(notes(reopenedJournal), /Temporary journal entr!y/);
	hud.closeTop();

	await eng.cache.prefetchArea("AR0601");
	eng.game.getMap("AR0601"); // preload so the loading screen does not intercept the map click
	const area = eng.game.getMap("AR0601", true);
	assert.ok(area?.SmallMap?.Frame.w, "the current area owns its original small map");
	click(hud.menuWin, 1);
	const areaWindow = getScriptingView("GUIMAP", 2);
	assert.ok(areaWindow);
	const areaMap = areaWindow.getControl(2);
	assert.equal(areaMap.MapMOS, area.SmallMap);
	area.fillExplored(true);
	hud.manager.drawWindows(video);
	const mapPosition = new Point(Math.floor(areaMap.frame.w / 2), Math.floor(areaMap.frame.h / 2));
	const screenPosition = areaMap.convertPointToScreen(mapPosition);
	const gamePosition = areaMap.convertPointToGame(mapPosition);
	assert.ok(Number.isFinite(gamePosition.x) && Number.isFinite(gamePosition.y));
	const originalNoteCount = area.getMapNoteCount();
	clickPoint(screenPosition, GEM_MB.MENU);
	const noteEditor = hud.manager.modalWindow();
	assert.equal(noteEditor?.windowId, 5, "right-click opens the authored map note editor");
	click(noteEditor, 7);
	const noteField = noteEditor.getControl(1);
	click(noteEditor, 1);
	assert.ok(SDL.SDL_IsTextInputActive(), "clicking the map note field keeps text input active");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Meet here" } });
	assert.equal(noteField.queryText(), "Meet here");
	click(noteEditor, 0);
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(area.getMapNoteCount(), originalNoteCount + 1);
	const note = area.getMapNote(originalNoteCount);
	assert.deepEqual(note.Pos, gamePosition);
	assert.equal(note.text, "Meet here");
	assert.equal(note.color, 3);
	clickPoint(screenPosition, GEM_MB.MENU);
	const editExisting = hud.manager.modalWindow();
	assert.equal(editExisting?.getControl(1)?.queryText(), "Meet here");
	click(editExisting, 9);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " soon" } });
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
	assert.equal(hud.manager.modalWindow(), null, "Enter saves the edited note");
	assert.equal(area.getMapNoteCount(), originalNoteCount + 1);
	assert.equal(area.getMapNote(originalNoteCount).text, "Meet here soon");
	assert.equal(area.getMapNote(originalNoteCount).color, 5);
	clickPoint(screenPosition, GEM_MB.MENU);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " cancelled" } });
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, false));
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(area.getMapNote(originalNoteCount).text, "Meet here soon");
	clickPoint(screenPosition, GEM_MB.MENU);
	const removeEditor = hud.manager.modalWindow();
	assert.equal(removeEditor?.getControl(1)?.queryText(), "Meet here soon");
	click(removeEditor, 3);
	assert.equal(area.getMapNoteCount(), originalNoteCount);
	click(areaWindow, 1);
	const worldWindow = getScriptingView("GUIWMAP", 0);
	assert.ok(worldWindow);
	const worldMap = worldWindow.getControl(4).worldMap();
	assert.ok(worldMap.getMapMOS()?.Frame.w, "the active WMP owns the original world-map sprite");
	assert.ok(worldMap.bam, "the active WMP owns its location icons");
	const worldControl = worldWindow.getControl(4);
	const oldX = worldControl.Pos.x;
	click(worldWindow, 12);
	assert.ok(worldControl.Pos.x > oldX, "the authored east arrow moves the map");
	hud.closeTop();

	const openSaveAndQuit = () => {
		click(hud.menuWin, 7);
		click(getScriptingView("GUIOPT", 2), 10);
		const quit = hud.manager.modalWindow();
		assert.equal(quit?.windowId, 5);
		click(quit, 0);
		return getScriptingView("GUISAVE", 0);
	};
	// The driver screenshot and scaling are tested independently. Keep this
	// screen-input test from rendering the whole real level for every draft.
	hud.manager.getScreenshotPreview = (driver) => {
		assert.equal(driver, video);
		captures++;
		return previewSprite;
	};
	click(openSaveAndQuit(), 34);
	assert.equal(eng.guiScript.getVar("QuitAfterSave"), 0, "cancel disarms Save and Quit");
	assert.equal(exits, 0);
	key(GEM_KEY.ESCAPE);
	const confirmSaveAndQuit = (name) => {
		click(openSaveAndQuit(), 26);
		const confirm = hud.manager.modalWindow();
		video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: name } });
		click(confirm, 7);
	};
	confirmSaveAndQuit("Before exiting");
	assert.equal(exits, 0, "the running session remains until the save commits");
	saveOutcome.resolve(false);
	await saveOutcome.promise;
	assert.equal(exits, 0, "a failed write keeps the session open");
	saveOutcome = Promise.withResolvers();
	confirmSaveAndQuit("After retry");
	assert.deepEqual(savedNames, ["Before exiting", "After retry"]);
	assert.equal(captures, 3, "the Options path captures a preview when the list opens");
	saveOutcome.resolve(true);
	await saveOutcome.promise;
	assert.equal(exits, 1, "successful Save and Quit returns to the start screen");

	click(hud.menuWin, 7);
	const quitOptions = getScriptingView("GUIOPT", 2);
	click(quitOptions, 10);
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(exits, 1, "Escape cancels the Quit confirmation");
	click(quitOptions, 10);
	key(GEM_KEY.RETURN);
	assert.equal(exits, 2, "Enter confirms Quit without writing a save");
	assert.equal(savedNames.length, 2);

	const loadSlots = ["Older save", "Selected save"].map((name) => ({
		getName: () => name,
		getGameDate: () => "1 day",
		getPreview: () => null,
		getPortrait: () => null,
	}));
	eng.getSaveGames = () => loadSlots;
	const loadList = hud.openLoadWindow();
	click(loadList, 27);
	const loadPrompt = hud.manager.modalWindow();
	assert.equal(loadPrompt?.windowId, 4);
	assert.equal(hud.openLoadWindow(), loadList, "the toolbar reuses the active Load list");
	assert.equal(hud.manager.modalWindow(), loadPrompt);
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.manager.modalWindow(), null);
	assert.deepEqual(loadRequests, []);
	assert.equal(hud.getTopPage(), "load");
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.getTopPage(), null, "Cancel on the list releases the suspended game loop");
	click(hud.menuWin, 7);
	const options = getScriptingView("GUIOPT", 2);
	click(options, 5);
	const fromOptions = getScriptingView("GUILOAD", 0);
	assert.ok(fromOptions, "the Options button opens the original Load list");
	assert.equal(hud.getTopPage(), "load");
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.getTopPage(), "options", "canceling Load returns to Options");
	click(options, 5);
	click(getScriptingView("GUILOAD", 0), 27);
	const retryPrompt = hud.manager.modalWindow();
	retryPrompt.setFocused(retryPrompt.getControl(1));
	key(GEM_KEY.RETURN);
	assert.deepEqual(
		loadRequests,
		[loadSlots[1]],
		"Enter loads the selected slot without ticking the game",
	);
	key(GEM_KEY.RETURN);
	assert.deepEqual(loadRequests, [loadSlots[1]], "a pending load only requests one navigation");
	navigation.resolve(false);
	await navigation.promise;
	assert.equal(hud.manager.modalWindow(), retryPrompt, "a refused load returns to confirmation");
	assert.equal(retryPrompt.getControl(0).isDisabled(), false);
	assert.equal(eng.game.getCurrentArea(), area);
	navigation = Promise.withResolvers();
	click(retryPrompt, 0);
	assert.deepEqual(loadRequests, [loadSlots[1], loadSlots[1]]);
	navigation.resolve(true);
	await navigation.promise;

	retryPrompt.close();
	key(GEM_KEY.ESCAPE);
	hud.closeTop();
	eng.setPause(false, { quiet: true, forced: true });
	eng.game.setProtagonistMode(ProtagonistMode.Yes);
	area.Scripts.fill(null);
	fighter.setBase(IE.IE_STATE_ID, fighter.getStat(IE.IE_STATE_ID) | IE.STATE_DEAD);
	for (let tick = 0; tick < 12; tick++) eng.game.updateScripts();
	const gameOver = hud.manager.modalWindow();
	assert.equal(gameOver?.windowId, 17, "the party death opens the original game-over window");
	assert.equal(gameOver.getControl(0x0fffffff).queryText(), eng.getString(16498));
	assert.equal(eng.isPaused(), true);

	click(gameOver, 1);
	const recovery = hud.manager.modalWindow();
	assert.ok(recovery && recovery === getScriptingView("GUILOAD", 0), "Load opens over game over");
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.manager.modalWindow(), gameOver, "Cancel returns to the game-over choices");
	click(gameOver, 1);
	navigation = Promise.withResolvers();
	const retryLoad = hud.manager.modalWindow();
	click(retryLoad, 27);
	assert.equal(hud.manager.modalWindow(), retryLoad, "the ended campaign skips the abandon prompt");
	assert.equal(loadRequests.at(-1), loadSlots[1]);
	assert.equal(loadRequests.length, 3);
	click(retryLoad, 27);
	assert.equal(loadRequests.length, 3, "one navigation is requested while loading");
	navigation.resolve(false);
	await navigation.promise;
	assert.equal(retryLoad.getControl(27).isDisabled(), false);
	key(GEM_KEY.ESCAPE);
	click(gameOver, 2);
	assert.equal(exits, 3, "Quit on the game-over window returns to Start");
});
