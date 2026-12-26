// SPDX-License-Identifier: GPL-2.0-or-later
// The authored action-bar spell sub-row (Spellbook.SetupSpellIcons,
// ActionsWindow.SpellPressed) — Cast opens memorized spell icons, clicking casts.

import assert from "node:assert/strict";
import test from "node:test";
import {
	ACT,
	attachGameControl,
	ButtonState,
	bindActionsWindow,
	bootEngine,
	ControlAction,
	CREKnownSpell,
	createWindowFromChu,
	EventMgr,
	extToType,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	gemFunctionX,
	IE,
	Point,
	parseChu,
	TargetMode,
	WindowManager,
} from "@gemrb-js/engine";
import { startGameControl } from "../src/core/Interface.js";
import { IE_INV_ITEM, Inventory, SLOT } from "../src/core/Inventory.js";
import { ITEM_LOC } from "../src/core/Item.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

for (const [edition, install, env, packs] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA", ["GUIW08", "GUIW"]],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE", ["GUIW13", "GUIW10", "GUIW"]],
]) {
	test(`BG2 ${edition} action bar Cast opens the spell sub-row and casts`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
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
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu);
		const manager = new WindowManager({
			getScreenSize: () => ({ w: 1920, h: 1080 }),
			resetActionBar: () => eng.resetActionBar(),
		});
		const events = new EventMgr({ windowManager: manager });
		manager.setEventMgr(events);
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
		const binding = bindActionsWindow(win, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			gameType: eng.gameType,
			getFont: eng.cache.peekBamFont,
			gc: eng.control,
			vars: eng.dictionary,
			spellCast: (a, t, s) => {
				casts.push([t, s]);
				return eng.spellCast(a, t, s);
			},
			UseItem: (a, s, h, f) => eng.useItem(a, s, h, f),
			openSpellbook: () => {},
			openEquipment: () => {},
			playSound: () => {},
		});
		binding.refresh();
		const row = pc.getActionButtonRow(new Array(12));
		const castIdx = row.indexOf(ACT.CAST);
		assert.ok(castIdx >= 0, "the mage row carries Cast");

		// Cast switches to the spell sub-row: memorized icons with memo counts.
		win.getControl(castIdx).performAction(ControlAction.Click);
		const spellButtons = [];
		for (let i = 0; i < 12; i++) {
			const b = win.getControl(i);
			if (b.picture && b.supportsAction(ControlAction.Click)) spellButtons.push(b);
		}
		assert.equal(spellButtons.length, 2, "two usable memorized spells shown");
		assert.equal(spellButtons[0].text, "1", "memo count shown");
		const spellNames = known
			.slice(0, 2)
			.map((k) => eng.getString(eng.gameData.getSpell(k.SpellResRef, true).SpellName));
		assert.ok(
			spellNames.includes(spellButtons[0].tooltip),
			"spell-name StrRef resolved to text (SetViewTooltipFromRef)",
		);
		// empty slots are disabled and cleared
		const empty = win.getControl(2);
		assert.equal(empty.state, ButtonState.DISABLED);
		assert.equal(empty.isDisabled(), true, "a blank spell slot is disabled for input");
		assert.equal(empty.text, "");
		assert.equal(empty.supportsAction(ControlAction.Click), false);
		const emptyPosition = empty.convertPointToScreen(
			new Point(Math.floor(empty.frame.w / 2), Math.floor(empty.frame.h / 2)),
		);
		events.dispatchEvent(EventMgr.createMouseMotionEvent(emptyPosition));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(emptyPosition, GEM_MB.MENU, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(emptyPosition, GEM_MB.MENU, false));
		assert.equal(binding.refresh(), true);
		assert.equal(
			win.getControl(0).tooltip,
			eng.getString(4933),
			"right-clicking a blank slot restores Talk",
		);
		win.getControl(castIdx).performAction(ControlAction.Click);

		pc.setBase(IE.IE_CASTING, 4);
		binding.refresh();
		assert.equal(spellButtons[0].state, ButtonState.DISABLED, "wizard casting restriction");
		assert.equal(spellButtons[0].isDisabled(), true, "the restricted spell icon absorbs input");
		// ACTDIS-1: the EE darkens the normal picture; BG2 keeps the frame its table names.
		const look = (b) => [b.buttonImages[3] === b.buttonImages[0], b.borders[1].enabled];
		assert.deepEqual(look(spellButtons[0]), [edition === "EE", edition === "EE"]);
		pc.setBase(IE.IE_CASTING, 2);
		binding.refresh();
		assert.equal(
			spellButtons[0].state,
			ButtonState.UNPRESSED,
			"priest restriction leaves mage spells available",
		);
		pc.setBase(IE.IE_CASTING, 0);

		// Interface.cpp:879–882 — the engine's own enter-game attach. A detached GameControl
		// refuses every event (`!window || window->IsDisabled() || Flags() & IgnoreEvents`,
		// GameControl.cpp:689), so the ESC-reset path below needs the control to be a subview of
		// a game window, exactly as it is in the running app (r1694e).
		eng.guiHooks.windowManager = manager;
		// :867 — StartGameControl stores and aliases the control in the enter-game branch, which
		// this pregame harness skips (OPT53-7: boot no longer stores it)
		startGameControl(() => eng.control, 1024, 768);
		attachGameControl();
		eng.control.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		assert.equal(binding.refresh(), true);
		assert.equal(
			win.getControl(0).tooltip,
			eng.getString(4933),
			"Escape restores the standard row",
		);
		const talk = win.getControl(0);
		const position = talk.convertPointToScreen(
			new Point(Math.floor(talk.frame.w / 2), Math.floor(talk.frame.h / 2)),
		);
		events.dispatchEvent(EventMgr.createMouseMotionEvent(position, GEM_MOD.SHIFT));
		events.dispatchEvent(
			EventMgr.createMouseBtnEvent(position, GEM_MB.ACTION, true, GEM_MOD.SHIFT),
		);
		events.dispatchEvent(
			EventMgr.createMouseBtnEvent(position, GEM_MB.ACTION, false, GEM_MOD.SHIFT),
		);
		assert.equal(casts.length, 0, "Shift-clicking Talk cannot invoke the previous spell");
		events.dispatchEvent(EventMgr.createKeyEvent(gemFunctionX(1), true));
		assert.equal(eng.control.getTargetMode(), TargetMode.Talk, "F1 still invokes Talk");
		win.getControl(castIdx).performAction(ControlAction.Click);
		eng.control.onMouseUp({ x: 0, y: 0, button: GEM_MB.MENU }, 0);
		assert.equal(binding.refresh(), true);
		assert.equal(
			win.getControl(0).tooltip,
			eng.getString(4933),
			"world right-click cancels a sub-row",
		);
		win.getControl(castIdx).performAction(ControlAction.Click);

		// clicking a spell casts it (type mask + spellinfo index) and returns to standard
		spellButtons[0].performAction(ControlAction.Click);
		assert.deepEqual(casts[0], [1 << 1, 0], "cast the first mage spell");
		assert.equal(casts.at(-1)[0], -1, "spell list reinitialized");
		assert.equal(win.getControl(0).tooltip, eng.getString(4933), "back to the standard Talk row");

		const qs1 = row.indexOf(ACT.QSPELL1);
		win.getControl(qs1).performAction(ControlAction.RightClick);
		const other = eng.createPartyMember({ classId: 1, level: 5, name: "OTHER MAGE" });
		eng.game.joinParty(other);
		other.spellbook.setMemorizableSpellsCount(2, 1, 0);
		eng.memorizeSpell(other, 1, 0, known[0].SpellResRef);
		eng.game.selectActor(other, true, 1);
		assert.equal(binding.refresh(), true);
		assert.equal(
			win.getControl(0).tooltip,
			eng.getString(4933),
			"switching mages cancels quick-slot assignment",
		);
		win.getControl(castIdx).performAction(ControlAction.Click);
		win.getControl(0).performAction(ControlAction.Click);
		assert.equal(
			other.PCStats.QuickSpells[0],
			"",
			"normal Cast does not assign the prior actor's slot",
		);

		if (!eng.isEE) return;
		// After depletion shrinks the spell list, the Left arrow becomes a
		// spell icon again. Pan keys must not invoke that spell's action.
		const otherBook = other.spellbook;
		const level = otherBook.spells[1][0];
		otherBook.setMemorizableSpellsCount(13, 1, 0);
		for (let i = 1; i < 50 && level.memorizedSpells.length < 13; i++) {
			const ref = `SPWI${100 + i}`;
			if (level.knownSpells.some((spell) => spell.SpellResRef.toUpperCase() === ref)) continue;
			if (!eng.gameData.getSpell(ref, true)) continue;
			otherBook.addKnownSpell(new CREKnownSpell(ref, 0, 1));
			assert.ok(eng.memorizeSpell(other, 1, 0, ref));
		}
		assert.equal(level.memorizedSpells.length, 13);
		otherBook.chargeAllSpells();
		// In the ten-slot page, shift-casting a mage spell must use that
		// slot's spell index and restore the ordinary action bar.
		for (let i = 1; i <= 10; i++) {
			win.getControl(castIdx).performAction(ControlAction.Click);
			const start = casts.length;
			assert.equal(win.getControl(i).performAction(ControlAction.ShiftClick), true);
			assert.deepEqual(casts[start], [1 << 1, i - 1]);
			assert.equal(win.getControl(0).tooltip, eng.getString(4933));
		}
		win.getControl(castIdx).performAction(ControlAction.Click);
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RIGHT, true));
		assert.equal(eng.dictionary.get("TopIndex"), 10, "Right advances the spell page");
		assert.equal(
			win.getControl(11).isDisabled(),
			true,
			"the last page disables its Forward control",
		);
		assert.equal(win.getControl(11).performAction(ControlAction.Click), false);
		for (const spell of level.memorizedSpells.slice(1)) otherBook.depleteSpell(spell);
		binding.refresh();
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.LEFT, true));
		assert.equal(eng.dictionary.get("TopIndex"), 0, "Left goes back to the remaining spell");
		assert.ok(win.getControl(0).picture, "the first slot is a spell again");
		const previousCasts = casts.length;
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.LEFT, true));
		assert.equal(casts.length, previousCasts, "Left cannot invoke the spell replacing the pager");
	});

	test(`BG2 ${edition} action bar Use opens the equipment sub-row and uses items`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 1);
		// an amulet carries an identify-required equipment-location ability header
		pc.inventory.addSlotItemRes("AMUL01", 0, 0, 0, 0);
		const amulet = pc.inventory.getSlotItem(0);
		assert.equal(
			amulet.Flags & IE_INV_ITEM.IDENTIFIED,
			0,
			"LoreToID keeps the amulet unidentified",
		);
		assert.equal(pc.inventory.getEquipmentInfo([], 0, 0), false, "unidentified ability is hidden");
		amulet.Flags |= IE_INV_ITEM.IDENTIFIED;
		assert.equal(pc.inventory.getEquipmentInfo([], 0, 0), true, "equipped ability present");

		let chu = null;
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu);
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
		const uses = [];
		const binding = bindActionsWindow(win, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			gameType: eng.gameType,
			getFont: eng.cache.peekBamFont,
			gc: eng.control,
			spellCast: (a, t, s) => eng.spellCast(a, t, s),
			UseItem: (a, s, h, f) => {
				uses.push([s, h, f]);
				return eng.useItem(a, s, h, f);
			},
			openSpellbook: () => {},
			openEquipment: () => {},
			playSound: () => {},
		});
		binding.refresh();
		const row = pc.getActionButtonRow(new Array(12));
		const useIdx = row.indexOf(ACT.USE);
		assert.ok(useIdx >= 0, "the fighter row carries Use");
		assert.notEqual(
			win.getControl(useIdx).state,
			ButtonState.DISABLED,
			"Use enabled by equipped ability",
		);

		// Use switches to the equipment sub-row: an ability icon with a charge count.
		win.getControl(useIdx).performAction(ControlAction.Click);
		const itemButton = [...Array(12).keys()]
			.map((i) => win.getControl(i))
			.find((b) => b.picture && b.supportsAction(ControlAction.Click));
		assert.ok(itemButton, "an equipped ability icon is shown");
		assert.ok(itemButton.text, "charge count shown");
		assert.equal(win.getControl(11).isDisabled(), true, "the equipment row disables blank slots");

		// clicking uses the item by equipment index (UseItem slot -1) and returns to standard
		itemButton.performAction(ControlAction.Click);
		assert.deepEqual(uses[0], [-1, 0, -1], "use the first equipment ability");
		assert.equal(win.getControl(0).tooltip, eng.getString(4933), "back to the standard Talk row");

		const quickIndex = row.indexOf(ACT.QSLOT1);
		assert.ok(quickIndex >= 0);
		const [potionSlot] = eng.slotLayout().quick;
		pc.inventory.addSlotItemRes("POTN08", potionSlot, 2, 0, 0);
		pc.PCStats.setQuickItemSlot(0, potionSlot, 0);
		binding.refresh();
		const potionButton = win.getControl(quickIndex);
		assert.equal(potionButton.text, "2", "quick item shows its stack count");
		assert.ok(potionButton.picture);
		assert.equal(potionButton.performAction(ControlAction.Click), true);
		assert.deepEqual(uses.at(-1), [-2, ACT.QSLOT1, -1], "quick item dispatches its slot action");
		assert.equal(pc.getNextAction()?.int0Parameter, potionSlot, "use the displayed potion");
		pc.clearActions();
		const potion = pc.inventory.getSlotItem(potionSlot);
		potion.Usages[0] = 0;
		binding.refresh();
		assert.equal(potionButton.text, "", "the empty stack count is cleared");
		assert.equal(potionButton.performAction(ControlAction.Click), true);
		assert.equal(pc.getNextAction(), null, "an empty quick item does not queue use");
		potion.Usages[0] = 2;

		const items = [];
		pc.inventory.getEquipmentInfo(items, 0, 1);
		const item = items[0];
		let itemCount = 12;
		assert.equal(pc.spellbook.getSpellInfoSize(), 0, "the equipment pager works for noncasters");
		pc.inventory.getEquipmentInfo = (out, start, count) => {
			const remaining = Math.max(0, itemCount - start);
			out.push(...Array(Math.min(count, remaining)).fill(item));
			return remaining > count;
		};
		win.getControl(useIdx).performAction(ControlAction.Click);
		assert.ok(win.getControl(0).picture && win.getControl(11).picture, "12 abilities fit one row");
		win.getControl(0).performAction(ControlAction.Click);
		itemCount = 21;
		win.getControl(useIdx).performAction(ControlAction.Click);
		assert.equal(
			win.getControl(0).supportsAction(ControlAction.Click),
			false,
			"first page has no Back action",
		);
		win.getControl(11).performAction(ControlAction.Click);
		assert.ok(win.getControl(10).picture, "the middle page fits the next 10 abilities");
		assert.ok(win.getControl(0).supportsAction(ControlAction.Click), "middle page offers Back");
		win.getControl(11).performAction(ControlAction.Click);
		assert.equal(
			win.getControl(11).supportsAction(ControlAction.Click),
			false,
			"last page has no Next action",
		);
		win.getControl(1).performAction(ControlAction.Click);
		assert.deepEqual(
			uses.at(-1),
			[-1, 20, -1],
			"the final page dispatches the correct ability index",
		);
	});

	test(`BG2 ${edition} action bar assigns and casts a memorized quick spell`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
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
		book.setMemorizableSpellsCount(4, 1, 0);
		const magicMissile = "SPWI112";
		book.spells[1][0].memorizedSpells.length = 0;
		book.clearSpellInfo();
		for (const resref of ["SPWI102", magicMissile]) {
			if (!known.some((knownSpell) => knownSpell.SpellResRef.toUpperCase() === resref)) {
				book.addKnownSpell(new CREKnownSpell(resref, 0, 1));
			}
			assert.equal(eng.memorizeSpell(pc, 1, 0, resref, true), true);
		}
		assert.equal(book.getSpellInfo(1 << 1, 0).spellName.toUpperCase(), "SPWI102");

		let chu = null;
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu);
		const manager = new WindowManager();
		let now = 0;
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
		manager.setEventMgr(events);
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
		const binding = bindActionsWindow(win, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			gameType: eng.gameType,
			getFont: eng.cache.peekBamFont,
			gc: eng.control,
			spellCast: (a, t, s) => eng.spellCast(a, t, s),
			UseItem: (a, s, h, f) => eng.useItem(a, s, h, f),
			openSpellbook: () => {},
			openEquipment: () => {},
			playSound: () => {},
		});
		binding.refresh();
		const row = pc.getActionButtonRow(new Array(12));
		const qs1 = row.indexOf(ACT.QSPELL1);
		assert.ok(qs1 >= 0, "the mage row carries a quick spell slot");
		assert.equal(pc.PCStats.QuickSpells[0], "", "quick spell slot starts empty");

		// right-click opens the spell selection (UAW_QSPELLS)
		win.getControl(qs1).performAction(ControlAction.RightClick);
		const missileName = eng.getString(eng.gameData.getSpell(magicMissile).SpellName);
		const spellButton = [...Array(12).keys()]
			.map((i) => win.getControl(i))
			.find((b) => b.tooltip === missileName && b.supportsAction(ControlAction.Click));
		assert.ok(spellButton, "spell selection shown");

		// clicking assigns the spell to the quick slot and returns to standard
		spellButton.performAction(ControlAction.Click);
		assert.equal(pc.PCStats.QuickSpells[0], magicMissile, "the selected quick spell is assigned");
		assert.equal(pc.PCStats.QuickSpellBookType[0], 1 << 1, "mage book type stored");
		assert.equal(win.getControl(0).tooltip, eng.getString(4933), "back to the standard Talk row");

		const quick = win.getControl(qs1);
		const point = quick.convertPointToScreen(
			new Point(Math.floor(quick.frame.w / 2), Math.floor(quick.frame.h / 2)),
		);
		const clickQuick = () => {
			now += events.DCDelay + 1;
			events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
		};
		pc.PCStats.QuickSpells[0] = magicMissile.toLowerCase();
		eng.control.resetTargetMode();
		clickQuick();
		assert.equal(
			eng.control.getTargetMode(),
			TargetMode.Cast,
			"the assigned quick spell arms casting",
		);
		assert.equal(eng.control.spellName.toUpperCase(), magicMissile);
		assert.equal(eng.control.spellOrItem, 1, "casts from the wizard book");
		eng.control.tryToCast(pc, pc);
		assert.equal(pc.getNextAction()?.resref0Parameter.toUpperCase(), magicMissile);
		pc.clearActions();
		eng.control.resetTargetMode();
		assert.ok(book.haveSpell(magicMissile, 1), "spend the remaining memorized copy");
		binding.refresh();
		assert.equal(quick.state, ButtonState.LOCKED, "a depleted quick spell stays visible");
		clickQuick();
		assert.equal(
			eng.control.getTargetMode(),
			TargetMode.None,
			"a depleted quick spell cannot cast",
		);
	});

	test(`BG2 ${edition} action bar right-click weapon selects an ability header`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { Inventory } = await import("../src/core/Inventory.js");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 1);
		pc.inventory.addSlotItemRes("SW1H01", Inventory.getWeaponSlot(), 0, 0, 0);
		pc.PCStats.QuickWeaponSlots[0] = Inventory.getWeaponSlot();

		let chu = null;
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu);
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
		const binding = bindActionsWindow(win, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			gameType: eng.gameType,
			getFont: eng.cache.peekBamFont,
			getString: eng.getString,
			gc: eng.control,
			spellCast: (a, t, s) => eng.spellCast(a, t, s),
			UseItem: (a, s, h, f) => eng.useItem(a, s, h, f),
			openSpellbook: () => {},
			openEquipment: () => {},
			playSound: () => {},
		});
		binding.refresh();
		const row = pc.getActionButtonRow(new Array(12));
		const w1 = row.indexOf(ACT.WEAPON1);

		// single-header weapon: right-click resets to standard (only one choice)
		win.getControl(w1).performAction(ControlAction.RightClick);
		assert.equal(
			win.getControl(0).tooltip,
			eng.getString(4933),
			"single-header weapon stays on standard row",
		);

		const weaponSlot = Inventory.getWeaponSlot();
		const gd = eng.guiScript.gameData;
		const origGetItem = gd.getItem.bind(gd);
		if (eng.isEE) {
			// The stock returning dagger has separate ranged and melee headers.
			pc.inventory.setSlotItemRes("DAGG11", weaponSlot, 0, 0, 0);
			assert.equal(pc.inventory.getSlotItem(weaponSlot).ItemResRef, "DAGG11");
		} else {
			const base = origGetItem("SW1H01", true);
			const multi = Object.create(Object.getPrototypeOf(base));
			Object.assign(multi, base);
			multi.extHeaders = [base.extHeaders[0], { ...base.extHeaders[0] }];
			gd.getItem = (ref, silent) =>
				ref.toUpperCase() === "SW1H01" ? multi : origGetItem(ref, silent);
		}
		const slotTable = eng.game.slotTable;
		// Exercise a CHU slot mapping whose record index differs from its inventory slot.
		const nativeRow = slotTable.findSlot(weaponSlot);
		const otherRow = slotTable.findSlot(weaponSlot + 1);
		[slotTable.slots[nativeRow].slot, slotTable.slots[otherRow].slot] = [
			slotTable.slots[otherRow].slot,
			slotTable.slots[nativeRow].slot,
		];
		binding.refresh();
		win.getControl(w1).performAction(ControlAction.RightClick);
		const abilButtons = [...Array(12).keys()]
			.map((i) => win.getControl(i))
			.filter((b) => b.picture && b.supportsAction(ControlAction.Click));
		assert.equal(abilButtons.length, 2, "two ability headers shown");
		abilButtons[1].performAction(ControlAction.Click);
		assert.equal(pc.inventory.EquippedHeader, 1, "second ability header equipped");
		assert.equal(pc.PCStats.getHeaderForSlot(weaponSlot), 1, "the native weapon keeps the header");
		assert.equal(win.getControl(0).tooltip, eng.getString(4933), "back to the standard Talk row");
		gd.getItem = origGetItem;
	});

	test(`BG2 ${edition} action bar right-click ranged weapon lists quiver ammo`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 1);
		const wslot = Inventory.getWeaponSlot() + 1;
		pc.inventory.addSlotItemRes("BOW01", wslot, 0, 0, 0);
		pc.inventory.addSlotItemRes("AROW01", 11, 20, 0, 0);
		pc.inventory.addSlotItemRes("AROW02", 12, 15, 0, 0);
		assert.equal(pc.inventory.setEquippedSlot(11 - Inventory.getWeaponSlot(), 0), true);
		pc.PCStats.QuickWeaponSlots[0] = wslot;
		const slotTable = eng.game.slotTable;
		const arrowRow = slotTable.findSlot(11);
		const otherArrowRow = slotTable.findSlot(12);
		[slotTable.slots[arrowRow].slot, slotTable.slots[otherArrowRow].slot] = [
			slotTable.slots[otherArrowRow].slot,
			slotTable.slots[arrowRow].slot,
		];

		let chu = null;
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu);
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
		const binding = bindActionsWindow(win, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			gameType: eng.gameType,
			getFont: eng.cache.peekBamFont,
			getString: eng.getString,
			gc: eng.control,
			spellCast: (a, t, s) => eng.spellCast(a, t, s),
			UseItem: (a, s, h, f) => eng.useItem(a, s, h, f),
			openSpellbook: () => {},
			openEquipment: () => {},
			playSound: () => {},
		});
		binding.refresh();
		const row = pc.getActionButtonRow(new Array(12));
		const w1 = row.indexOf(ACT.WEAPON1);
		let now = 0;
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
		manager.setEventMgr(events);
		const click = (button, mouse) => {
			now += events.DCDelay + 1;
			const point = button.convertPointToScreen(
				new Point(Math.floor(button.frame.w / 2), Math.floor(button.frame.h / 2)),
			);
			events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, true));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, false));
		};
		click(win.getControl(w1), GEM_MB.MENU);
		const ammoButtons = [...Array(12).keys()]
			.map((i) => win.getControl(i))
			.filter((b) => b.picture && b.supportsAction(ControlAction.Click));
		assert.ok(ammoButtons.length >= 2, "quiver ammo types listed");
		assert.equal(ammoButtons[0].text, "15", "ammo count follows the visible slot");
		assert.equal(ammoButtons[1].state, ButtonState.SELECTED);
		assert.equal(pc.inventory.getEquippedSlot(), 11, "the other stack starts equipped");
		click(ammoButtons[0], GEM_MB.ACTION);
		assert.equal(pc.inventory.getEquippedSlot(), 12, "the displayed ammunition is equipped");
		assert.equal(pc.inventory.getSlotItem(11).Usages[0], 20);
		assert.equal(pc.inventory.getSlotItem(12).Usages[0], 15);
		assert.equal(win.getControl(0).tooltip, eng.getString(4933), "back to the standard Talk row");
	});
}
