// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISA-2 / -3 / -4 — the three spell-row laws of the BG2:EE action bar. The code
// landed with the r1652 batch (ActionsWindow.py:696–724, :1074–1207, :503–536); these
// are the pins:
//   -2: a spell button's right-click opens the memorised spell's description
//       (GUIMG.OpenMageSpellInfoWindow(spell, "Memorized")) and its shift-click runs
//       the spontaneous-cast arm (SpellShiftPressed → SpellPressed);
//   -3: the row's scroll arrows page by 10 clamped to the spell count AND publish the
//       offset as the `TopIndex` GUI variable;
//   -4: the four extra action levels (UAW_ALLMAGE, UAW_2DASPELLS, UAW_BOOK,
//       UAW_SPELLS_DIRECT) build a spell row instead of falling back to STANDARD, and
//       every spell row publishes its book mask as `Type`.

import assert from "node:assert/strict";
import test from "node:test";
import {
	ACT,
	ButtonState,
	bindActionsWindow,
	bootEngine,
	ControlAction,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { UAW } from "../src/includes/ie_action.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

async function openBar() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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
	const pc = eng.createPartyMember({ classId: 1, level: 5, name: "MAGE" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);
	const book = pc.spellbook;
	const known = book.spells[1][0].knownSpells;
	assert.ok(known.length >= 2, "a level-5 mage knows level-1 spells");
	book.setMemorizableSpellsCount(4, 1, 0);
	eng.memorizeSpell(pc, 1, 0, known[0].SpellResRef);
	eng.memorizeSpell(pc, 1, 0, known[1].SpellResRef);

	let chu = null;
	for (const name of ["GUIW13", "GUIW10", "GUIW"]) {
		const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
		if (bytes) {
			chu = parseChu(bytes, name);
			break;
		}
	}
	assert.ok(chu, "the BG2:EE action-bar CHU resolves");
	const manager = new WindowManager();
	const win = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 3),
		{
			windowManager: manager,
			getString: eng.getString,
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
		},
	);
	const casts = [];
	const loads = [];
	const binding = bindActionsWindow(win, {
		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		getFont: eng.cache.peekBamFont,
		gc: eng.control,
		vars: eng.dictionary,
		spellCast: (a, t, s) => {
			casts.push([t, s]);
			return eng.spellCast(a, t, s);
		},
		useItem: (a, s, h, f) => eng.useItem(a, s, h, f),
		playSound: () => {},
		// GUIMG.OpenMageSpellInfoWindow loads window 3 of the GUIMG pack; the pin only
		// needs the request, so the fake window answers nothing.
		loadWindow: (id, pack) => {
			loads.push([id, pack]);
			return {
				getControl: () => null,
				close() {},
				displayModal() {},
				setEventProxy() {},
			};
		},
	});
	binding.refresh();
	return { eng, pc, win, binding, casts, loads, known };
}

test("the spell row's right-click opens the spell description and shift-click casts", async () => {
	const { win, pc, casts, loads, known } = await openBar();
	const row = pc.getActionButtonRow(new Array(12));
	const castIdx = row.indexOf(ACT.CAST);
	assert.ok(castIdx >= 0, "the mage row carries Cast");
	win.getControl(castIdx).performAction(ControlAction.Click);

	const spellButton = [...Array(12).keys()]
		.map((i) => win.getControl(i))
		.find((b) => b.picture && b.supportsAction(ControlAction.Click));
	assert.ok(spellButton, "a memorized spell icon is shown");
	// Spellbook.py:326,328 binds both presses on the same button.
	assert.equal(spellButton.supportsAction(ControlAction.RightClick), true, "right-click bound");
	assert.equal(spellButton.supportsAction(ControlAction.ShiftClick), true, "shift-click bound");

	spellButton.performAction(ControlAction.RightClick);
	assert.deepEqual(loads.at(-1), [3, "GUIMG"], "the description window is GUIMG:3 (GUIMG.py:283)");

	spellButton.performAction(ControlAction.ShiftClick);
	// PrepareSpontaneousCast is not ported, so the arm falls back to SpellPressed
	// (ActionsWindow.py:1091–1094) — a real cast, not a no-op.
	assert.equal(casts.length > 0, true, "shift-click casts through SpellPressed");
	assert.ok(known.length > 0);
});

test("the spell row pages by 10 and publishes TopIndex", async () => {
	const { eng, pc } = await openBar();
	const { actionLeftPressed, actionRightPressed, setActionLevel, updateActionsWindow } =
		await import("../src/GUIScripts/ActionsWindow.js");
	// The clamp reads the actor's spell count (ActionsWindow.py:696–724 →
	// GetMemorizedSpellsCount(pc, Type, -1, 1) → Spellbook::GetSpellInfoSize, which
	// with a book mask counts the matching entries); pin 13 so two pages exist.
	pc.spellbook.getSpellInfoSize = () => 13;
	setActionLevel(UAW.SPELLS);
	eng.dictionary.set("Type", (1 << 1) | (1 << 2));
	updateActionsWindow();
	// The row republishes its own mask: IE_SPELL_TYPE_PRIEST=1, WIZARD=2 → 3.
	const firstType = eng.dictionary.get("Type");

	eng.dictionary.set("TopIndex", 0);
	actionRightPressed();
	assert.equal(eng.dictionary.get("TopIndex"), 10, "one page forward stores TopIndex");
	// 10 + 10 = 20 > Max-10 = 3 → clamped to Max-10 (ActionsWindow.py:714–721).
	actionRightPressed();
	assert.equal(eng.dictionary.get("TopIndex"), 3, "clamped to Max-10 (13 spells → 3)");
	actionLeftPressed();
	assert.equal(eng.dictionary.get("TopIndex"), 0, "the left arrow floors at 0");
	// A row shorter than one page cannot page at all (Max <= 10 → 0).
	pc.spellbook.getSpellInfoSize = () => 4;
	eng.dictionary.set("Type", (1 << 1) | (1 << 2));
	actionRightPressed();
	assert.equal(eng.dictionary.get("TopIndex"), 0, "a sub-page row stays at 0");
	assert.equal(firstType, 3, "the row published its book mask");
});

test("the extra action levels build a spell row and publish Type", async () => {
	const { eng, pc, win } = await openBar();
	const { setActionLevel, updateActionsWindow } = await import(
		"../src/GUIScripts/ActionsWindow.js"
	);
	// fx_select_spell stages these levels (FXOpcodes handlers.js: the CastFromList
	// effect) — they must not fall through to the STANDARD row.
	for (const [level, type] of [
		[UAW.ALLMAGE, -1],
		[UAW.TWODASPELLS, 3],
		[UAW.BOOK, 3],
		[UAW.SPELLS_DIRECT, 3],
	]) {
		eng.dictionary.set("TopIndex", 0);
		if (level === UAW.BOOK) eng.dictionary.set("Type", type);
		setActionLevel(level);
		updateActionsWindow();
		assert.equal(eng.dictionary.get("ActionLevel"), level);
		assert.ok(
			pc.getActionButtonRow(new Array(12)).includes(ACT.CAST),
			`level ${level} re-renders a row`,
		);
		// Every spell row publishes its book mask for ActionQWeaponRightPressed (ActionsWindow.py:569).
		assert.notEqual(eng.dictionary.get("Type"), undefined, `level ${level} publishes Type`);
		if (level !== UAW.BOOK) {
			// The all-mage row (Nahal's Reckless Dweomer) is the one arm that overwrites the
			// mask: Spellbook.py:236–239 sets `Type = 3` after listing the known wizard
			// spells, which W18-S6-01 ported. The -1 this pin used to expect was the
			// pre-fix behaviour (the row ran the generic mask loop with -1).
			assert.equal(
				eng.dictionary.get("Type"),
				level === UAW.ALLMAGE ? 3 : type,
				`level ${level} Type mask`,
			);
		}
		const pictures = [...Array(12).keys()].filter((i) => win.getControl(i).picture);
		if (level === UAW.ALLMAGE) {
			// The all-mage row lists the KNOWN wizard spells (Spellbook.py:221–223), and this
			// fixture knows none: upstream's empty arm (:229–234) draws the twelve buttons
			// with no picture at all. The pre-W18-S6-01 port drew spell icons here because
			// it ran the generic mask loop with -1.
			assert.equal(pictures.length, 0, "no known spells → the empty arm, no icons");
		} else {
			assert.ok(pictures.length > 0, `level ${level} draws spell icons`);
		}
	}
});

test("the Abilities dialog uses SetupQuickItemSlot's equipped header and cache updates", async () => {
	const { openAbilitiesWindow } = await import("../src/GUIScripts/InventoryCommon.js");
	const { Button, ButtonState } = await import("@gemrb-js/engine");
	const controls = new Map();
	const make = (id) => {
		const control = new Button({ x: 0, y: 0, w: 1, h: 1 });
		controls.set(id, control);
		return control;
	};
	for (let i = 0; i <= 10; i++) make(i);
	for (let i = 0; i < 3; i++) make(0x10000003 + i);
	let closed = false;
	const window = {
		getControl: (id) => controls.get(id) ?? null,
		close() {
			closed = true;
		},
		displayModal() {},
		setFocused() {},
	};
	const writes = [];
	const pc = {
		setupQuickSlot: (...args) => writes.push(["quickSlot", ...args]),
		inventory: {
			getEquipped: () => 0,
			setEquipped: (...args) => writes.push(["setEquipped", ...args]),
			cacheAllWeaponInfo: () => writes.push(["cacheAllWeaponInfo"]),
		},
	};
	const svc = {
		getString: (ref) => String(ref),
		loadWindow: () => window,
		refresh: () => {},
		gs: {
			gameData: {
				getFactoryResource: () => null,
				getBAMSprite: () => null,
				getAnySprite: () => null,
				// AbilitiesItemWindow reads `GemRB.GetItem(...)["Tooltips"]` (InventoryCommon.py:1038–1040)
				getItem: () => {
					const it = {
						Name: "SW1H01",
						ItemType: 20,
						extHeaders: [
							{ Tooltip: 1001, Location: 1 },
							{ Tooltip: 1002, Location: 1 },
						],
					};
					it.getExtHeader = (i) => it.extHeaders[i] ?? null; // SetItemIcon's header read
					return it;
				},
				freeItem: () => {},
				exists: () => false,
			},
			itemTypes: { checkItemType: () => false },
		},
	};
	openAbilitiesWindow(svc, pc, { ItemResRef: "SW1H01", Header: 0 }, 1);
	// Pick ability #2, then Done (control 7).
	controls.get(2).performAction((await import("@gemrb-js/engine")).ControlAction.Click);
	controls.get(7).performAction((await import("@gemrb-js/engine")).ControlAction.Click);
	assert.equal(closed, true, "Done closes the dialog");
	// SetupQuickItemSlot (GUIScript.cpp:10914–10917) updates the header, slot, then cache.
	assert.deepEqual(writes, [["setEquipped", 0, 1], ["quickSlot", 0, 1, 1], ["cacheAllWeaponInfo"]]);
	// The picked row is the radio-selected one (refresh(), InventoryCommon.py:1040–1046).
	assert.equal(controls.get(2).state, ButtonState.SELECTED, "ability #2 stays picked");
	assert.equal(controls.get(1).state, ButtonState.UNPRESSED);
});
