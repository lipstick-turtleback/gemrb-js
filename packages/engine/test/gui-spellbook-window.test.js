// Round 1062: the mage spellbook window — GUIScripts/GUIMG.py (the GUIMG winpack).
// Pins InitMageWindow (:49–141), UpdateMageWindow (:143–233), the level buttons
// (:255–281), the spell-info window (:283–312) and the memorize path (:314–333),
// plus GUICommon.py:99–116/734–739 as they gate the book window.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Animation } from "../src/core/Animation.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { BitOp } from "../src/core/globals.js";
import { CREKnownSpell, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/core/Spellbook.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	initMageWindow,
	mageNextLevelPress,
	magePrevLevelPress,
	onMageMemorizeSpell,
	openMageSpellInfoWindow,
	refreshMageLevel,
	updateMageWindow,
} from "../src/GUIScripts/GUIMG.js";

/** A control that records what the script asked it to do (a CHUI stand-in). */
function makeControl(id) {
	return {
		id,
		frame: { x: 10, y: 20, w: 32, h: 32 },
		value: null,
		flags: 0,
		state: 0,
		text: null,
		tooltip: null,
		actions: new Map(),
		binds: [],
		borders: [],
		hotkeys: [],
		disabled: false,
		removed: false,
		modal: null,
		setAction(action, handler) {
			this.actions.set(action, handler);
		},
		// View::SetFlags (View.cpp:346–352) through the port's BitOp.
		setFlags(flag, op) {
			if (op === BitOp.SET) this.flags = flag;
			else if (op === BitOp.OR) this.flags |= flag;
			else if (op === BitOp.NAND) this.flags &= ~flag;
			else if (op === BitOp.XOR) this.flags ^= flag;
		},
		setState(state) {
			this.state = state;
		},
		setValue(v) {
			this.value = v;
		},
		getValue() {
			return this.value;
		},
		setText(t) {
			this.text = t;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		setBorder(index, color, map, locked) {
			this.borders.push({ index, alpha: color?.a, locked });
		},
		enableBorder(index, on) {
			this.borders.push({ enabled: Boolean(on), index });
		},
		// Control::BindDictVariable (Control.cpp:179–196) sets the value first,
		// which is how the memorized slots know their own index for btn.Value.
		bindDictVariable(name, value) {
			this.setValue(value);
			this.binds.push({ name, value });
		},
		setHotKey(key, modifiers, global) {
			this.hotkeys.push({ key, modifiers, global });
		},
		setFrameOrigin(point) {
			this.frame.x = point.x;
			this.frame.y = point.y;
		},
		setPicture(pic) {
			this.picture = pic;
		},
		setImage(which, pic) {
			this.images ??= {};
			this.images[which] = pic;
		},
		setAnimation(anim) {
			this.animation = anim;
		},
		removeFromSuperview() {
			this.removed = true;
		},
		setDisabled(disable) {
			this.disabled = disable;
		},
	};
}

function makeWindow(id) {
	const controls = new Map();
	return {
		id,
		controls,
		disabledState: null,
		// AdjustWindowVisibility (GUICommon.py:736–738) disables the book in place.
		setDisabled(disable) {
			this.disabledState = disable;
		},
		getControl(cid) {
			if (!controls.has(cid)) controls.set(cid, makeControl(cid));
			return controls.get(cid);
		},
	};
}

const SPELLS = {
	SPWI112: { SpellName: 11200, SpellDesc: 11201, SpellResRef: "SPWI112" },
	SPWI113: { SpellName: 11300, SpellDesc: 11301, SpellResRef: "SPWI113" },
	SPWI114: { SpellName: 11400, SpellDesc: 11401, SpellResRef: "SPWI114" },
};

/** The svc a CHUI window script is called with (gs = the GUIScript context). */
function makeSvc({ gameType = "bg2", pc = null, strings = {} } = {}) {
	const vars = new Map();
	const tokens = new Map();
	const getString = (ref) => strings[ref] ?? `S${ref}`;
	const sounds = [];
	const loaded = [];
	const bam = {
		cycles: [{ FramesCount: 1 }],
		fps: 10,
		getFrame: (cycle, frame) => ({ cycle, frame }),
		getCycle: () => new Animation(),
	};
	const svc = {
		gameType,
		vars,
		tokens,
		sounds,
		loaded,
		pc,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		setToken: (name, value) => tokens.set(name, value),
		getString,
		playSound: (resref) => sounds.push(resref),
		loadWindow: (id, pack) => {
			const win = makeWindow(`${pack}:${id}`);
			win.displayModal = (shadow) => {
				win.modal = shadow;
			};
			win.close = () => {
				win.closed = true;
			};
			loaded.push(win);
			return win;
		},
		gs: {
			getString,
			gameData: {
				getSpell: (resref) => SPELLS[String(resref).toUpperCase()] ?? null,
				getFactoryResource: (resref) => (resref ? bam : null),
				getSpecialSpell: () => 0,
			},
			hasFeature: () => false,
		},
		game: {
			getSelectedPCSingle: () => pc,
		},
	};
	return svc;
}

/** A wizard whose book knows the resrefs at level `level` (in that order). */
function makeWizard(knownRefs, memorized = [], slots = null) {
	const spellbook = new Spellbook();
	for (const ref of knownRefs)
		spellbook.addKnownSpell(new CREKnownSpell(ref, 0, IE_SPELL_TYPE_WIZARD));
	const sm = spellbook.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = slots ?? Math.max(knownRefs.length, memorized.length, 1);
	for (const [ref, flags] of memorized) {
		sm.memorizedSpells.push({ SpellResRef: ref, Flags: flags });
	}
	return {
		spellbook,
		getName: () => "Jaheira",
		getStat: () => 1, // IE_CLASS; the CLSSKILL fake keys off the row name
		validTarget: () => true,
	};
}

/** CommonTables with a mage row that can cast and a monk row that cannot. */
function loadFakeTables(svc) {
	resetCommonTables();
	return loadCommonTables({
		...svc,
		// ClassText is optional in CommonTables.py:50–51 but required by GetClassRowName.
		hasResource: (name) => name === "clastext",
		loadTable: (name) => {
			if (name === "clskills") {
				return {
					queryField: (row, column) => {
						if (column === "MAGESPELL") return row === "MONK" ? "*" : "5";
						if (column === "BOOKTYPE") return row === "SORCERER" ? "2" : "1";
						return "0";
					},
				};
			}
			if (name === "classes") return { queryField: () => "0" };
			// getClassRowName (GUICommon.py:305–314) reads both halves off ClassText.
			if (name === "clastext")
				return {
					findTableValue: (column, classId) => (column === "CLASSID" ? classId : 0),
					getRowName: (i) => (i === 2 ? "MONK" : "MAGE"),
				};
			if (name === "spldisp") return { queryFieldUnsigned: () => 0 };
			return { queryField: () => "0", queryFieldSigned: () => 0, queryFieldUnsigned: () => 0 };
		},
	});
}

/** Park the book at spell level 0 the way the UI does: dict write + refresh. */
function initBook(svc, win) {
	initMageWindow(win, svc);
	svc.setVar("MageSpellLevel", 0);
	refreshMageLevel(svc);
	return win;
}

test("InitMageWindow arms the level buttons, radios, slots and book buttons (GUIMG.py:49–141)", () => {
	const svc = makeSvc({ gameType: "bg2", pc: makeWizard(["SPWI112"]) });
	loadFakeTables(svc);
	const win = initBook(svc, makeWindow("GUIMG:2"));

	// prev / next level with the arrow keys (:53–59)
	const prev = win.getControl(1);
	assert.equal(prev.actions.get(ControlAction.Click) instanceof Function, true);
	assert.deepEqual(prev.hotkeys, [{ key: GEM_KEY.LEFT, modifiers: 0, global: true }]);
	assert.deepEqual(win.getControl(2).hotkeys, [{ key: GEM_KEY.RIGHT, modifiers: 0, global: true }]);

	// nine level radios bound to the MageSpellLevel dictionary (:80–93), BG2 offset 56
	for (let i = 0; i < 9; i++) {
		const radio = win.getControl(56 + i);
		assert.equal(radio.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, `radio ${i}`);
		assert.deepEqual(radio.binds, [{ name: "MageSpellLevel", value: i }]);
	}
	assert.equal(win.getControl(56).state, ButtonState.SELECTED);
	assert.notEqual(win.getControl(57).state, ButtonState.SELECTED);

	// twelve memorized slots: locked, SPELFRAM frame, "Memorized" dict binding (:95–104)
	for (let i = 0; i < 12; i++) {
		const slot = win.getControl(3 + i);
		assert.equal(slot.state, ButtonState.LOCKED, `slot ${i}`);
		assert.equal(slot.animation, null, `slot ${i} animation`);
		assert.deepEqual(slot.binds, [{ name: "Memorized", value: i }]);
		assert.deepEqual(slot.borders[0], { index: 0, alpha: 64, locked: true });
	}

	// book buttons start picture-less and locked, carrying their index (:133–138)
	const book = win.getControl(27);
	assert.equal(book.flags, ButtonFlags.NO_IMAGE);
	assert.equal(book.state, ButtonState.LOCKED);
	assert.equal(book.value, 0);
	assert.equal(win.getControl(46).value, 19, "BG2 packs 20 book buttons");
});

test("UpdateMageWindow fills the slots by depletion and clears the rest (:167–191)", () => {
	// four memorizable slots, two of them filled (one spent, one ready)
	const pc = makeWizard(
		["SPWI112"],
		[
			["SPWI112", 1], // spent
			["SPWI112", 0], // ready
		],
		4,
	);
	const svc = makeSvc({ gameType: "bg2", pc });
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);
	updateMageWindow(win, svc);

	const spent = win.getControl(3);
	const ready = win.getControl(4);
	assert.equal(spent.tooltip, "S11200", "the spell name becomes the tooltip");
	// Flags != 0 → the unmemorize confirmation; Flags == 0 → straight unmemorize
	assert.notEqual(spent.actions.get(ControlAction.Click), null);
	ready.actions.get(ControlAction.Click)();
	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1);
	// EnableBorder(0, ms['Flags'] == 0) — the ready slot is the framed one (:181)
	assert.deepEqual(ready.borders.at(-1), { enabled: true, index: 0 });
	assert.deepEqual(spent.borders.at(-1), { enabled: false, index: 0 });

	// the empty slots: usable below the memorizable count, picture-less beyond (:183–191)
	const empty = win.getControl(5);
	assert.equal(empty.flags, 0); // IE_GUI_BUTTON_NORMAL
	assert.equal(empty.actions.get(ControlAction.Click), null);
	assert.equal(empty.tooltip, "");
	assert.deepEqual(empty.borders.at(-1), { enabled: false, index: 0 });
	assert.equal(win.getControl(11).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);

	// the page caption and the name label (:151–161)
	assert.equal(win.getControl(0x10000032).text, "S10345");
	assert.equal(svc.tokens.get("SPELLLEVEL"), "1");
	assert.equal(win.getControl(0x10000035).text, "Jaheira");
});

test("UpdateMageWindow sorts the book spells but keeps the book index (:200–231)", () => {
	const pc = makeWizard(["SPWI114", "SPWI112", "SPWI113"]); // Zeta, Alpha, Mid by name
	const svc = makeSvc({
		gameType: "bg2",
		pc,
		strings: { 11200: "Zeta", 11300: "Mid", 11400: "Alpha" },
	});
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);
	updateMageWindow(win, svc);

	// displayed sorted by name, each button carrying the book index for RemoveSpell
	assert.deepEqual(
		[27, 28, 29].map((id) => win.getControl(id).value),
		[0, 2, 1],
	);
	assert.deepEqual(
		[27, 28, 29].map((id) => win.getControl(id).tooltip),
		["Alpha", "Mid", "Zeta"],
	);
	// the unused book buttons past the count are cleared (:222–231)
	assert.equal(win.getControl(30).actions.get(ControlAction.Click), null);
	assert.equal(win.getControl(30).tooltip, "");
});

test("the book window is disabled for a class that cannot cast (GUICommon.py:99–110, 734–739)", () => {
	const pc = makeWizard([]);
	const svc = makeSvc({ gameType: "bg2", pc });
	loadFakeTables(svc);

	// a mage may browse the book (:736)
	const mageWin = makeWindow("GUIMG:2");
	initMageWindow(mageWin, svc);
	assert.equal(mageWin.disabledState, false);

	// the fake CLSSKILL marks the MONK row MAGESPELL = "*" (:104–110)
	pc.getStat = () => 2;
	const monkWin = makeWindow("GUIMG:2");
	initMageWindow(monkWin, svc);
	assert.equal(monkWin.disabledState, true);
});

test("level navigation clamps and repages (GUIMG.py:255–281)", () => {
	const svc = makeSvc({ gameType: "bg2", pc: makeWizard(["SPWI112"]) });
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);

	svc.setVar("MageSpellLevel", 0);
	magePrevLevelPress(svc); // already at level 0
	assert.equal(svc.getVar("MageSpellLevel"), 0, "no write below level 0");

	mageNextLevelPress(svc);
	assert.equal(svc.getVar("MageSpellLevel"), 1);
	refreshMageLevel(svc);
	assert.equal(win.getControl(57).state, ButtonState.SELECTED);

	for (let i = 0; i < 20; i++) mageNextLevelPress(svc);
	assert.equal(svc.getVar("MageSpellLevel"), 8, "clamped at the ninth level");
});

test("memorizing from the book fills a slot, plays and flashes (:314–333)", () => {
	const pc = makeWizard(["SPWI112"]);
	const svc = makeSvc({ gameType: "bg2", pc });
	loadFakeTables(svc);
	const win = makeWindow("GUIMG:2");
	initBook(svc, win);

	const bookButton = win.getControl(27);
	assert.equal(bookButton.getValue(), 0);
	onMageMemorizeSpell(bookButton, svc);

	assert.equal(pc.spellbook.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1);
	assert.deepEqual(svc.sounds, ["GAM_24"]);
	assert.notEqual(bookButton.animation, null, "FLASH plays once on the pressed button");

	// the flash callback repages: the slot now carries the spell's icon and tooltip
	const complete = bookButton.actions.get(ControlAction.EndReached);
	complete();
	assert.equal(win.getControl(3).tooltip, "S11200");
});

test("the spell-info window is modal, and erase only applies to book spells (:283–312)", () => {
	const svc = makeSvc({ gameType: "bg2", pc: makeWizard(["SPWI112"]) });
	loadFakeTables(svc);
	const spell = SPELLS.SPWI112;

	const info = openMageSpellInfoWindow({ ...spell, CurrentIndex: 0 }, null, svc);
	assert.equal(svc.loaded.at(-1).id, "GUIMG:3");
	assert.equal(info.modal, ModalShadow.Gray);
	assert.equal(info.getControl(0x0fffffff).text, "S11200");
	assert.equal(info.getControl(3).text, "S11201");
	assert.equal(info.getControl(5).text, "S15416"); // Back
	// erase is live for a known spell (:297–299)
	assert.equal(info.getControl(6).text, "S63668");
	assert.notEqual(info.getControl(6).actions.get(ControlAction.Click), null);

	// and inert for a memorized one (:294–296)
	const memo = openMageSpellInfoWindow(spell, "Memorized", svc);
	assert.equal(memo.getControl(6).actions.get(ControlAction.Click), null);
	assert.equal(memo.getControl(6).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
});

test("BG2:EE stock GUIMG opens, repages on selection and restores the HUD", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const {
		bindActionsWindow,
		bootEngine,
		CHUImporter,
		createWindowFromChu,
		EventMgr,
		extToType,
		getScriptingView,
		parseChu,
		selectionChanged,
		setCurrentDateTokens,
		SV_HEIGHT,
		SV_WIDTH,
		toggleSpellWindow,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
	} = await import("../src/index.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	resetCommonTables();
	try {
		const tables = loadCommonTables({
			gameType: eng.gameType,
			loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
			hasResource: (name, type) => eng.gameData.exists(name, type, true),
		});
		assert.ok(tables.Classes && tables.ClassSkills && tables.ClassText);

		const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
		manager.setEventMgr(events);
		viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
		manager.setGUIFactory(
			new CHUImporter({
				windowManager: manager,
				getString: (ref) => eng.getString(ref),
				getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
				getButtonFont: () => eng.getButtonFont?.() ?? null,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
				scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
				hasFeature: eng.gameData.services.hasFeature,
				getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
			}),
		);

		const pack = "GUIW10";
		const bytes = eng.scheduler.getBytesSync(pack, extToType("chu"));
		assert.ok(bytes, "stock BG2:EE GUIW10 is mounted");
		const chu = parseChu(bytes, pack);
		const createHudWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: (ref) => eng.getString(ref),
					getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
					getButtonFont: () => eng.getButtonFont?.() ?? null,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
					scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
					hasFeature: eng.gameData.services.hasFeature,
				},
			);
		const menu = createHudWindow(0);
		const actions = createHudWindow(3);
		const messages = createHudWindow(12);
		menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
		actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
		messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
		menu.setFlags(WindowFlags.Borderless, BitOp.OR);
		actions.setFlags(WindowFlags.Borderless, BitOp.OR);
		messages.setFlags(WindowFlags.Borderless, BitOp.OR);
		viewAddAlias(menu, "OPTWIN", 0, true);
		viewAddAlias(actions, "ACTWIN", 0, true);
		viewAddAlias(messages, "MSGWIN", 0, true);
		const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

		const mage = eng.createPartyMember({ classId: 1, level: 5, name: "MAGE" });
		const sorcerer = eng.createPartyMember({ classId: 19, level: 5, name: "SORCERER" });
		mage.spellbook.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
		eng.game.joinParty(mage);
		eng.game.joinParty(sorcerer);
		assert.equal(eng.game.selectActor(mage, true, 1 /* SELECT_REPLACE */), true);
		assert.equal(eng.game.selectPCSingle(mage.InParty), true);
		bindActionsWindow(actions, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: true,
			getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
			getString: (ref) => eng.getString(ref),
			gc: eng.control,
			vars: eng.dictionary,
			pressQuickWeapon: () => false,
			spellCast: () => false,
			useItem: () => false,
			playSound: () => false,
		});

		const gamePause = (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			const on = mode === 2 ? !eng.isPaused() : mode === 1;
			eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		};
		const getSingleSelection = () => eng.game.getSelectedPCSingle();
		const svc = {
			gs: eng.guiScript,
			game: eng.game,
			gameData: eng.gameData,
			gameType: eng.gameType,
			isEE: true,
			getVar: (name) => eng.guiScript.getVar(name),
			setVar: (name, value) => eng.guiScript.setVar(name, value),
			setToken: (name, value) => eng.guiScript.setToken(name, value),
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
			getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
			getView: (name) => views[name] ?? null,
			loadWindow: (id, packName, pos) => manager.loadWindow(id, packName, pos),
			gameControl: eng.control,
			gamePause,
			gameGetSelectedPCSingle: getSingleSelection,
			gameGetFirstSelectedPC: () => eng.game.getFirstSelectedPC(),
			gameSelectPCSingle(selection) {
				return eng.game.selectPCSingle(Number.isInteger(selection) ? selection : selection.InParty);
			},
			getSingleSelection,
			getGameTime: () => eng.game.gameTime,
			setGamedaysAndHourToken() {
				const pc = getSingleSelection();
				if (!pc?.PCStats) return false;
				setCurrentDateTokens(pc.PCStats, eng.game, eng.time, (ref) => eng.getString(ref));
				return true;
			},
			updatePortraitWindow: () => false,
			closeContainerWindow: () => false,
			playSound: () => false,
		};
		let selectionEvents = 0;
		eng.guiHooks.selectionChanged = () => {
			selectionEvents++;
			selectionChanged(svc);
		};

		assert.equal(gamePause(3, 1), 0, "query does not unpause");
		assert.equal(eng.isPaused(), false);
		eng.guiScript.setVar("MageSpellLevel", 0);
		const mageButton = menu.getControl(5);
		toggleSpellWindow(mageButton, svc);
		const book = getScriptingView("WIN_TOP", 0);
		assert.equal(book.windowId, 2, "mage page");
		assert.equal(eng.isPaused(), true);
		assert.equal(manager.gameWin.isDisabled(), true);
		assert.equal(actions.isVisible(), false);
		assert.equal(messages.isVisible(), false);
		assert.equal(mageButton.state, ButtonState.SELECTED);
		assert.equal(eng.guiScript.getVar("OPTBTN"), 5);
		assert.equal(book.getControl(61).value, 0, "EE level-radio offset");
		assert.equal(book.getControl(3).frame.x, 100, "EE memorized-slot layout");
		assert.equal(book.getControl(3).frame.y, 644);
		assert.notEqual(
			book.getControl(27).actions.get(ControlAction.Click),
			null,
			"known spell is live",
		);
		assert.equal(
			book.getControl(27).tooltip,
			eng.getString(eng.guiScript.gameData.getSpell("SPWI112", true).SpellName),
		);

		book.getControl(27).performAction(ControlAction.RightClick);
		const info = manager.modalWindow();
		assert.equal(info.windowId, 3, "spell information page");
		assert.equal(info.modalShadow, ModalShadow.Gray);
		info.close();

		assert.equal(eng.game.selectPCSingle(sorcerer.InParty), true);
		eng.updateGameLoop();
		assert.equal(selectionEvents, 1, "selection event reaches the GUI");
		assert.equal(eng.game.getSelectedPCSingle(), sorcerer);
		assert.equal(
			getScriptingView("WIN_TOP", 0).windowId,
			8,
			"selection event swaps to sorcerer page",
		);
		assert.equal(eng.isPaused(), true);
		assert.equal(actions.isVisible(), false, "sorcerer repage stays decluttered");
		assert.equal(messages.isVisible(), false, "sorcerer repage stays decluttered");
		assert.equal(eng.game.selectPCSingle(mage.InParty), true);
		eng.updateGameLoop();
		assert.equal(
			getScriptingView("WIN_TOP", 0).windowId,
			2,
			"selection event swaps back to mage page",
		);
		assert.equal(actions.isVisible(), false, "mage repage stays decluttered");
		assert.equal(messages.isVisible(), false, "mage repage stays decluttered");

		getScriptingView("WIN_TOP", 0).close();
		assert.equal(getScriptingView("WIN_TOP", 0), null);
		assert.equal(eng.isPaused(), false, "prior pause state restored");
		assert.equal(manager.gameWin.isDisabled(), false);
		assert.equal(actions.isVisible(), true);
		assert.equal(messages.isVisible(), true);
		assert.equal(mageButton.state, ButtonState.UNPRESSED);
		assert.ok(eng.getTokenDictionary().has("GAMEDAYS"));
		assert.ok(eng.getTokenDictionary().has("HOUR"));
	} finally {
		resetCommonTables();
	}
});
