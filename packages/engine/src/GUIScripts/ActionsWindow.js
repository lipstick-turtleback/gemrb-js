// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py — the bottom BG2 action bar (GUIW 3).
// The single-PC and group rows, spell and equipment sub-rows, and quick slots.

import { SpecialSpell } from "../core/GameData.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { TargetMode } from "../core/GUI/GameControl.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { BitOp } from "../core/globals.js";
import { getDraggedItem } from "../core/Interface.js";
import { IE_INV_ITEM, Inventory, SLOT } from "../core/Inventory.js";
import { CHG, ITEM_LOC } from "../core/Item.js";
import { resRefEquals } from "../core/ie_types.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Color } from "../core/RGBAColor.js";
import { Modal } from "../core/Scriptable/Actor.js";
import { ACT, GUIBT_COUNT } from "../core/Scriptable/PCStatStruct.js";
import { SPL_FLAGS } from "../core/Spell.js";
import {
	IE_IWD2_SPELL_INNATE,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
} from "../core/Spellbook.js";
import { UAW } from "../includes/ie_action.js";
import { GA, IE } from "../includes/ie_stats.js";
import {
	consolidateLoot,
	dragItem,
	dropDraggedItem,
	getInventoryInfo,
	getKnownSpellsCount,
	getMemorizedSpellsCount,
	setActionIcon,
	setBAM,
	setItemIcon,
	setSpellIcon,
	setSprites,
	setupQuickItemSlot,
	setupQuickSlot,
	setupQuickSpell,
	setViewFlags,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";
import { createClockButton } from "./Clock.js";
import { getCommonTables } from "./CommonTables.js";
import { isIWD2 } from "./GameCheck.js";
import { getClassRowName } from "./GUICommon.js";
import { openMageSpellInfoWindow } from "./GUIMG.js";
import { getEquippedAmmunition } from "./InventoryCommon.js";
import { getKnownSpells } from "./Spellbook.js";

// ie_stats.py:375–386 — class-level indices for GetPlayerLevel.
const IS = {
	FIGHTER: 0,
	MAGE: 1,
	THIEF: 2,
	BARD: 4,
	CLERIC: 5,
	DRUID: 6,
	MONK: 7,
	PALADIN: 8,
	RANGER: 9,
	SORCERER: 10,
	SHAMAN: 11,
};

/** The battlesong quick-spells SetQSpellBtn draws SELECTED (ActionsWindow.py:1356). */
const BATTLESONG_QSPELLS = ["spin151", "spin144", "spin145", "spin146", "spin147", "spin148"];

/**
 * HasSpellinfoSpell (Spellbook.py:150–152) — `resRef.upper() in GemRB.GetSpelldata(pc)`: the
 * spell is in the actor's spellinfo at all, charged or depleted. SetQSpellBtn asks this for
 * "is it memorized" and GetUsableMemorizedSpells for the count, which is why a depleted slot
 * still shows no border but a 0 count (ActionsWindow.py:1346–1364).
 */
function hasSpellinfoSpell(pc, resRef) {
	const book = pc.spellbook;
	if (!book) return false;
	if (!book.spellinfo?.length) book.generateSpellInfo?.();
	return (book.spellinfo ?? []).some((seh) => resRefEquals(seh.spellName, resRef));
}

/**
 * The usable memo count SetQSpellBtn reads from GetUsableMemorizedSpells
 * (Spellbook.py:32–54, ActionsWindow.py:282–293): non-depleted memorized entries.
 * Marked port deviation: upstream builds the full list, so a memorized entry whose SPL
 * resource does not resolve is dropped and counts 0; here the slot still counts it, because
 * the action bar must draw from the stat + spellbook alone (the missing resource is already
 * logged by setSpellIcon) and a missing SPL must not blank a valid quick-spell slot.
 */
function usableMemoCount(pc, bookType, resRef) {
	let count = 0;
	for (const sm of pc.spellbook?.spells[bookType] ?? []) {
		for (const m of sm.memorizedSpells) {
			if (m.Flags && m.SpellResRef.toUpperCase() === resRef.toUpperCase()) count++;
		}
	}
	return count;
}

/** UnshiftBookType (ActionsWindow.py:1669–1670) — lowest set bit position. */
function unshiftBookType(value) {
	let v = value;
	let i = 0;
	while (v > 1) {
		v >>= 1;
		i++;
	}
	return i;
}

/** SetItemText (ActionsWindow.py:1568–1578). oneIsNone === -1 always shows the count. */
function setItemText(btn, charges, oneIsNone) {
	if (oneIsNone === -1) btn.setText(String(charges));
	else if (charges && (charges > 1 || !oneIsNone)) btn.setText(String(charges));
	else btn.setText("");
}

/** HasAnyActiveCasterLevel (ActionsWindow.py:497–509). */
function hasAnyActiveCasterLevel(pc) {
	let levels =
		pc.getClassLevel(IS.MAGE) +
		pc.getClassLevel(IS.SORCERER) +
		pc.getClassLevel(IS.BARD) +
		pc.getClassLevel(IS.CLERIC) +
		pc.getClassLevel(IS.DRUID) +
		pc.getClassLevel(IS.SHAMAN);
	levels += Number(pc.getClassLevel(IS.PALADIN) >= 4);
	levels += Number(pc.getClassLevel(IS.RANGER) >= 4);
	return levels > 0;
}

/** CanUseActionButton (ActionsWindow.py:478–495) — BG2 uses class levels. */
function canUseActionButton(pc, btnType) {
	let capability = 0;
	if (btnType === ACT.STEALTH) {
		capability =
			pc.getClassLevel(IS.THIEF) + pc.getClassLevel(IS.MONK) + pc.getClassLevel(IS.RANGER);
	} else if (btnType === ACT.THIEVING) {
		capability = pc.getClassLevel(IS.THIEF) + pc.getClassLevel(IS.BARD);
	} else if (btnType === ACT.SEARCH) {
		capability = pc.getClassLevel(IS.THIEF) + pc.getClassLevel(IS.SHAMAN);
	}
	return capability > 0;
}

let boundActionsWindow = null;
let boundVars = null;
/** The bound bar's handler table plus the service object it closed over. Upstream
 * the `Action*Pressed` defs are module level and reach `GemRB`/`CurrentWindow`
 * globals; the port keeps the same module-level surface over the binding. */
let boundBar = null;

/** Bind the GUIW action bar (OpenActionsWindowControls, ActionsWindow.py:127–131).
 * svc: { gs, game, isEE, getFont, gc, GetEquippedQuickSlot, GameControlGetTargetMode,
 *        GameControlSetTargetMode, SetEquippedQuickSlot, spellCast, useItem,
 *        vars, playSound(ref) }. */
/**
 * SetQSpellBtn (ActionsWindow.py:1336–1380) — the quick-spell slot's state, border and
 * count. Module level with `gs` passed in so the law can be pinned without a CHU window
 * (rule 8).
 * @param {object} gs the GemRB facade (gameData for the icon, isIWD2 for the book remap)
 * @returns {number} the ButtonState the bar shows
 */
export function quickSpellButton(gs, btn, pc, tmp, i) {
	if (!pc.PCStats) return ButtonState.DISABLED;
	const poi = pc.PCStats.QuickSpells[tmp].toLowerCase();
	if (poi === "") return ButtonState.LOCKED; // unset slot, waiting to be used
	setSpellIcon(gs, btn, poi, 1, 1, i + 1);
	// :1346 — "is it memorized at all" (charged or depleted), NOT the usable count below
	const memorized = hasSpellinfoSpell(pc, poi);
	// :1348–1351 — unshift the QuickSpellBookType bitfield
	let bookType = pc.PCStats.QuickSpellBookType[tmp];
	if (bookType > 0) bookType = unshiftBookType(bookType);
	// :1353–1357 — `1 << IE_IWD2_SPELL_SONG` does not fit QuickSpellBookType, so an active
	// battlesong quick-spell reads as bookType 0 and is drawn SELECTED instead.
	if (bookType === 0 && pc.Modal?.State === Modal.BattleSong && BATTLESONG_QSPELLS.includes(poi))
		return ButtonState.SELECTED;
	if (!memorized) {
		// :1361–1364 — border on, count 0, LOCKED so right-click can still rebind the slot
		btn.enableBorder(1, true);
		setItemText(btn, 0, -1);
		return ButtonState.LOCKED;
	}
	btn.enableBorder(1, false);
	// :1366–1368 — IWD2 innate/default books report as type 0 in the stat
	if (gs.isIWD2 && bookType === 0) bookType = IE_IWD2_SPELL_INNATE;
	const memorizedCount = usableMemoCount(pc, bookType, poi);
	setItemText(btn, memorizedCount, -1); // always display memo count like the EEs
	return memorizedCount ? ButtonState.UNPRESSED : ButtonState.LOCKED;
}

/**
 * ActionQWeaponPressed (ActionsWindow.py:549–567) — pressing a quick-weapon slot:
 * the already-equipped set (or the magic slot) arms attack targeting, any other set
 * equips. `reset` clamps the request to the equipped set on IWD2, whose main action
 * bar always presents the same slot (:554–556). `SelectWeaponSet` (:299–302) passes
 * `False` so a set button always equips.
 *
 * Upstream compares the magic slot against the hard-coded BG2 slot-table row 38
 * (:559, "38 is the magic slot"); the port asks the game's own slot table for that
 * row so IWD2/PST compare their own number (rule 15) — the only deviation, and
 * behaviourally identical on BG2.
 *
 * Module level with the binding surface passed in, like quickSpellButton above, so
 * the law is pinned without a CHU window (rule 8).
 * @param {object} svc the GemRB binding surface the bar is bound with
 * @param {object} pc the first selected actor (GemRB.GameGetFirstSelectedActor)
 * @param {number} which the requested quick-weapon slot (0–3)
 * @param {boolean} [reset] the IWD2 clamp (upstream's default `True`)
 */
export function actionQWeaponPressed(svc, pc, which, reset = true) {
	const qs = svc.GetEquippedQuickSlot(pc, 1);
	let slot = which;
	if (isIWD2(svc) && reset) slot = qs;
	const magicSlot = svc.getGame?.()?.slotTable?.querySlot?.(Inventory.getMagicSlot()) ?? -1;
	if ((qs === slot || qs === magicSlot) && svc.GameControlGetTargetMode() !== TargetMode.Attack) {
		svc.GameControlSetTargetMode(TargetMode.Attack, GA.NO_DEAD | GA.NO_SELF | GA.NO_HIDDEN);
	} else {
		svc.GameControlSetTargetMode(TargetMode.None);
		svc.SetEquippedQuickSlot(pc, slot, -1);
	}
}

export function bindActionsWindow(win, svc) {
	const { gs, game, isEE, getFont, gc, vars = new Map() } = svc;
	// ActionsWindow.py:125 — the alias "needs to happen before the first update or
	// it will be a noop" (Clock.py:50 and GUICommonWindows.py:215 read ACTWIN).
	viewAddAlias(win, "ACTWIN", 0, true);
	const buttons = Array.from({ length: GUIBT_COUNT }, (_, i) => win.getControl(i));
	createClockButton(win.getControl(62), svc); // ActionsWindow.py:124 — only packs with a dial
	// BG2EE GUIW control 63 opens the consolidated ground pile
	// (ActionsWindow.py:1322–1325): upstream sets OnPress only — no tooltip and no
	// border — so the earlier port's invented "Quick loot" literal is gone (rule 13;
	// found-issues 10).
	const loot = win.getControl(63);
	if (loot) loot.setAction(ControlAction.Click, () => consolidateLoot(gs));
	// UpdateActionsWindow sets the disabled overlay border and count font (ActionsWindow.py:419–436).
	const numberFont = getFont(isEE ? "NUMBER2" : "NUMBER");
	for (const btn of buttons) {
		btn.font = numberFont;
		btn.setText("");
		btn.setTooltip("");
		// BG2 disabled overlay (ActionsWindow.py:423–424): filled brown tint, border 1.
		btn.setBorder(1, new Color(50, 30, 10, 120), false, true);
	}

	const firstSelected = () => game.selected[0] ?? null;
	const setTooltip = (btn, tip) => setViewTooltip(gs, btn, tip);
	const target = (mode, flags) => {
		gc.setTargetMode(mode);
		gc.targetTypes = flags;
		refresh();
	};
	const modal = (state, sound) => {
		const pc = firstSelected();
		if (!pc) return Log(LogLevel.WARNING, "GUI", "Action bar: no actor for modal state {}", state);
		// GemRB.SetModalState (GUIScript.cpp:11122) passes force == false, so pressing the same
		// modal button again turns the state off (Actor.cpp:6605–6610).
		pc.setModal(state, false);
		if (sound) svc.playSound?.(sound);
		refresh();
	};
	const assignQuickSpell = (which) => {
		qSpellSlot = which;
		setActionLevel(UAW.QSPELLS);
		spellBookType =
			(1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD) | (1 << IE_SPELL_TYPE_INNATE);
		refresh();
	};
	const qspell = (which) => {
		const pc = firstSelected();
		if (pc) svc.spellCast?.(pc, -2, which);
		refresh();
	};
	const qitem = (action) => {
		const pc = firstSelected();
		if (pc) svc.UseItem?.(pc, -2, action, -1);
		refresh();
	};
	const qweapon = (which) => {
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "ActionQWeaponPressed: no selected actor for set {}", which);
			return;
		}
		actionQWeaponPressed(svc, pc, which);
		refresh();
	};
	const stop = () => {
		for (const actor of game.selected) actor.clearActions();
		refresh();
	};
	/** EquipMostDamagingMelee / EquipRanged (ActionsWindow.py:726–740) — upstream
	 * hands the string to `GemRB.ExecuteString(text, pc)` (GUIScript.cpp:10594), i.e.
	 * the action queue's own compiler (GameScript.cpp:1994–2018), so the equip law
	 * stays in Actions.cpp:6718–6725 instead of being re-implemented here. */
	const equipFromString = (text) => {
		const pc = game.getFirstSelectedPC(false);
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "Action bar: {} with no selected PC", text);
			return false;
		}
		if (typeof gs.executeString !== "function") {
			Log(LogLevel.WARNING, "GUI", "Action bar: {} needs GameScript.executeString", text);
			return false;
		}
		gs.executeString(pc, text);
		refresh();
		return true;
	};

	// SetActionIcon resolves `${rowName}Pressed` (GUIScript.cpp:10543–10550).
	const handlers = {
		StealthPressed: () => modal(Modal.Stealth, "act_07"),
		// ActionsWindow.py:1236–1250 applies a distinct target filter to each action.
		ThievingPressed: () =>
			target(TargetMode.Pick, GA.NO_DEAD | GA.NO_SELF | GA.NO_ENEMY | GA.NO_HIDDEN),
		CastPressed: () => {
			setActionLevel(UAW.SPELLS);
			spellBookType = (1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD);
			refresh();
		},
		QSpell1Pressed: () => qspell(0),
		QSpell2Pressed: () => qspell(1),
		QSpell3Pressed: () => qspell(2),
		QSpell1RightPressed: () => assignQuickSpell(0),
		QSpell2RightPressed: () => assignQuickSpell(1),
		QSpell3RightPressed: () => assignQuickSpell(2),
		TurnPressed: () => modal(Modal.TurnUndead, "act_06"),
		TalkPressed: () => target(TargetMode.Talk, GA.NO_DEAD | GA.NO_ENEMY | GA.NO_HIDDEN),
		UseItemPressed: () => {
			setActionLevel(UAW.EQUIPMENT);
			refresh();
		},
		QItem1Pressed: () => qitem(ACT.QSLOT1),
		QItem2Pressed: () => qitem(ACT.QSLOT2),
		QItem3Pressed: () => qitem(ACT.QSLOT3),
		QItem4Pressed: () => qitem(ACT.QSLOT4),
		QItem5Pressed: () => qitem(ACT.QSLOT5),
		QItem1RightPressed: () => selectAbility(0, UAW.QITEMS),
		QItem2RightPressed: () => selectAbility(1, UAW.QITEMS),
		QItem3RightPressed: () => selectAbility(2, UAW.QITEMS),
		QItem4RightPressed: () => selectAbility(3, UAW.QITEMS),
		QItem5RightPressed: () => selectAbility(4, UAW.QITEMS),
		InnatePressed: () => {
			setActionLevel(UAW.INNATES);
			spellBookType = 1 << IE_SPELL_TYPE_INNATE;
			refresh();
		},
		DefendPressed: () => target(TargetMode.Defend, GA.NO_SELF | GA.NO_ENEMY | GA.NO_HIDDEN),
		AttackPressed: () => target(TargetMode.Attack, GA.NO_DEAD | GA.NO_SELF | GA.NO_HIDDEN),
		QWeapon1Pressed: () => qweapon(0),
		QWeapon2Pressed: () => qweapon(1),
		QWeapon3Pressed: () => qweapon(2),
		QWeapon4Pressed: () => qweapon(3),
		QWeapon1RightPressed: () => selectAbility(0, UAW.QWEAPONS),
		QWeapon2RightPressed: () => selectAbility(1, UAW.QWEAPONS),
		QWeapon3RightPressed: () => selectAbility(2, UAW.QWEAPONS),
		QWeapon4RightPressed: () => selectAbility(3, UAW.QWEAPONS),
		// ActionOffhandRightPressed (ActionsWindow.py:586–590) — opens the weapon-set row
		OffhandRightPressed: () => {
			setActionLevel(UAW.WEAPONSETS);
			refresh();
		},
		BardSongPressed: () => modal(Modal.BattleSong, "act_01"),
		// ActionsWindow.py:726–740 — the two weapon-picking hotkeys.
		MeleePressed: () => equipFromString("EquipMostDamagingMelee()"),
		RangePressed: () => equipFromString("EquipRanged()"),
		StopPressed: stop,
		SearchPressed: () => modal(Modal.DetectTraps),
		LeftPressed: () => actionLeftPressed(),
		RightPressed: () => actionRightPressed(),
		DancePressed: () => modal(Modal.ShamanDance),
		// ActionsWindow.py:845–852 — SpellCast(pc, -3 /* innate */, 0, "spin108"), then back
		// to the standard row. The handler existed nowhere before, so the taming quick-slot
		// was assignable but dead.
		TamingPressed: () => {
			const pc = firstSelected();
			if (pc) svc.spellCast?.(pc, -3, 0, "spin108");
			setActionLevel(UAW.STANDARD);
			refresh();
		},
	};

	/** SaveActionButton (ActionsWindow.py:373–379) — configure-bar mode: assign the
	 * pressed action to the quick-slot button being set up, then leave the row. */
	function saveActionButton(actionIdx) {
		const pc = firstSelected();
		if (pc) setupQuickSlot(gs, pc, vars.get("QuickSlotButton") ?? 0, actionIdx);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	// ActionsWindow.py checks GetVar("SettingButtons") inside each configurable
	// Action*Pressed and saves the action instead of performing it (:756–1000).
	// Central wrap of the handlers map keeps the port's dispatch table intact.
	const savedActionByHandler = {
		StealthPressed: ACT.STEALTH,
		SearchPressed: ACT.SEARCH,
		ThievingPressed: ACT.THIEVING,
		TamingPressed: ACT.TAMING,
		DancePressed: ACT.DANCE,
		UseItemPressed: ACT.USE,
		CastPressed: ACT.CAST,
		InnatePressed: ACT.INNATE,
		BardSongPressed: ACT.BARDSONG,
		QSpell1Pressed: ACT.QSPELL1,
		QSpell2Pressed: ACT.QSPELL2,
		QSpell3Pressed: ACT.QSPELL3,
	};
	for (const [key, action] of Object.entries(savedActionByHandler)) {
		const orig = handlers[key];
		if (!orig) continue;
		handlers[key] = (...args) =>
			vars.get("SettingButtons") ? saveActionButton(action) : orig(...args);
	}

	/** SetQSpellBtn — module-level form (see below). */
	function setQSpellBtn(btn, pc, tmp, i) {
		return quickSpellButton(gs, btn, pc, tmp, i);
	}

	/** SetQSlotBtn (ActionsWindow.py:301–322). */
	function setQSlotBtn(btn, pc, tmp, i) {
		setBAM(gs, btn, "stonitem", 0, 0);
		if (!pc.PCStats) return ButtonState.DISABLED;
		const slot = pc.PCStats.QuickItemSlots[tmp];
		if (slot !== 0xffff) {
			const item = pc.inventory.getSlotItem(slot);
			if (item) {
				const header = pc.PCStats.QuickItemHeaders[tmp];
				const usages = item.Usages[header];
				setItemIcon(
					gs,
					btn,
					item.ItemResRef,
					header + 6,
					item.Flags & IE_INV_ITEM.IDENTIFIED ? 2 : 1,
					i + 1,
				);
				setItemText(btn, usages, false);
			}
		}
		return ButtonState.UNPRESSED;
	}

	/** SetWeaponButton (ActionsWindow.py:1580–1637). fistDrawn is per-refresh. */
	function setWeaponButton(btn, action, pc, invInfo, fistDrawnIn) {
		let fistDrawn = fistDrawnIn;
		const {
			MagicSlot: magicSlot,
			FistSlot: fistSlot,
			WeaponSlot: weaponSlot,
			UsedSlot: usedSlot,
		} = invInfo;
		setBAM(gs, btn, "stonweap", 0, 0);
		let state = ButtonState.UNPRESSED;
		const weaponNumber = action - ACT.WEAPON1;
		let slot;
		if (magicSlot === null) {
			slot = pc.PCStats ? pc.PCStats.QuickWeaponSlots[weaponNumber] : weaponSlot + weaponNumber;
		} else {
			slot = magicSlot;
			// upstream resets action to ACT_WEAPON1 here for IWD2 header indexing;
			// the BG2 path reads QuickWeaponHeaders[weaponNumber] regardless.
		}
		if (slot === 0xffff) return { state, fistDrawn };
		const item = pc.inventory.getSlotItem(slot);
		if (!item) return { state, fistDrawn };
		let item2ResRef = "";
		const launcherSlot = item.LauncherSlot;
		if (launcherSlot && launcherSlot !== fistSlot) {
			const item2 = pc.inventory.getSlotItem(launcherSlot);
			item2ResRef = item2?.ItemResRef ?? "";
		}
		if (slot === fistSlot) {
			if (fistDrawn) fistDrawn = false;
			else return { state, fistDrawn }; // empty weapon slot, already drawn
		}
		setItemIcon(
			gs,
			btn,
			item.ItemResRef,
			4,
			item.Flags & IE_INV_ITEM.IDENTIFIED ? 2 : 1,
			weaponNumber + 2,
			item2ResRef,
		);
		if (pc.PCStats) {
			setItemText(btn, item.Usages[pc.PCStats.QuickWeaponHeaders[weaponNumber]], true);
		} else {
			setItemText(btn, 0, true);
		}
		if (usedSlot === slot) {
			btn.enableBorder(0, true); // ActionsWindow.py:1631
			state =
				gc.getTargetMode() === TargetMode.Attack ? ButtonState.SELECTED : ButtonState.FAKEDISABLED;
		} else {
			btn.enableBorder(0, false); // :1637
		}
		return { state, fistDrawn };
	}

	/** SetupActionButton (ActionsWindow.py:324–547) — the BG2 branches. */
	function setupActionButton(pc, action, btn, i, invInfo, fistDrawnIn) {
		let fistDrawn = fistDrawnIn;
		let state = ButtonState.UNPRESSED;
		const modalState = pc.Modal.State;
		if (action === ACT.INNATE) {
			// GUICommon.GetClassRowName (GUICommon.py:342–356): clerics/thieves keep turning
			const clastext = gs.gameData.loadTable("clastext");
			const classRow = clastext?.findTableValue("CLASSID", pc.getStat(IE.IE_CLASS)) ?? -1;
			const extraTurning = classRow >= 0 && clastext.getRowName(classRow) === "CLERIC_THIEF";
			if (!pc.spellbook?.getSpellInfoSize(1 << IE_SPELL_TYPE_INNATE) && !extraTurning)
				state = ButtonState.DISABLED;
		} else if (action === ACT.CAST) {
			if (
				!pc.spellbook?.getSpellInfoSize((1 << IE_SPELL_TYPE_INNATE) - 1) ||
				!hasAnyActiveCasterLevel(pc)
			) {
				state = ButtonState.DISABLED;
			}
		} else if (action === ACT.WIZARD || action === ACT.CLERIC) {
			const spellType =
				action === ACT.WIZARD ? 1 << IE_SPELL_TYPE_WIZARD : 1 << IE_SPELL_TYPE_PRIEST;
			if (!pc.spellbook?.getSpellInfoSize(spellType)) state = ButtonState.DISABLED;
		} else if (action === ACT.NONE) {
			state = ButtonState.FAKEDISABLED;
		} else if (action === ACT.USE) {
			if (!invInfo.HasEquippedAbilities) state = ButtonState.DISABLED;
		} else if (action === ACT.BARDSONG) {
			if (!pc.getClassLevel(IS.BARD)) state = ButtonState.DISABLED;
			else if (modalState === Modal.BattleSong) state = ButtonState.SELECTED;
		} else if (action === ACT.TURN) {
			if (pc.getStat(IE.IE_TURNUNDEADLEVEL) < 1) state = ButtonState.DISABLED;
			else if (modalState === Modal.TurnUndead) state = ButtonState.SELECTED;
		} else if (action === ACT.STEALTH) {
			if (!canUseActionButton(pc, action)) state = ButtonState.DISABLED;
			else if (modalState === Modal.Stealth) state = ButtonState.SELECTED;
		} else if (action === ACT.SEARCH) {
			if (!canUseActionButton(pc, action)) state = ButtonState.DISABLED;
			else if (modalState === Modal.DetectTraps) state = ButtonState.SELECTED;
		} else if (action === ACT.THIEVING) {
			// ActionsWindow.py:1514–1517 — only the disabled check; no Pick-mode SELECTED.
			if (!canUseActionButton(pc, action)) state = ButtonState.DISABLED;
		} else if (action === ACT.DANCE) {
			if (modalState === Modal.ShamanDance) state = ButtonState.SELECTED;
		} else if (action === ACT.TAMING) {
			if (pc.getStat(IE.IE_ANIMALS) <= 0) state = ButtonState.DISABLED;
		} else if (action >= ACT.WEAPON1 && action <= ACT.WEAPON4) {
			const res = setWeaponButton(btn, action, pc, invInfo, fistDrawn);
			state = res.state;
			fistDrawn = res.fistDrawn;
		} else if (action >= ACT.QSPELL1 && action <= ACT.QSPELL3) {
			setBAM(gs, btn, "stonspel", 0, 0);
			state = setQSpellBtn(btn, pc, action - ACT.QSPELL1, i);
		} else if (
			action === ACT.QSLOT1 ||
			action === ACT.QSLOT2 ||
			action === ACT.QSLOT3 ||
			action === ACT.QSLOT4 ||
			action === ACT.QSLOT5
		) {
			const tmp = {
				[ACT.QSLOT1]: 0,
				[ACT.QSLOT2]: 1,
				[ACT.QSLOT3]: 2,
				[ACT.QSLOT4]: 3,
				[ACT.QSLOT5]: 4,
			}[action];
			state = setQSlotBtn(btn, pc, tmp, i);
		}
		return { state, fistDrawn };
	}

	/** SetupControls (ActionsWindow.py:1259–1321). `customBar` overrides the row
	 * (SetupButtonChoices :370–376 passes the fixed customizationBar). */
	function setupControls(pc, summons, customBar = null) {
		const actionRow = customBar ?? pc.getActionButtonRow(new Array(GUIBT_COUNT));
		const invInfo = getInventoryInfo(gs, pc);
		let fistDrawn = true;
		for (let i = 0; i < GUIBT_COUNT; i++) {
			const btn = buttons[i];
			const action = actionRow[i];
			btn.setFlags(
				ButtonFlags.NO_IMAGE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
				BitOp.SET,
			);
			setActionIcon(gs, btn, action === ACT.NONE ? -1 : action, i + 1, handlers);

			const res = setupActionButton(pc, action, btn, i, invInfo, fistDrawn);
			let state = res.state;
			fistDrawn = res.fistDrawn;

			// IE_DISABLEDBUTTON effect bits (ActionsWindow.py:1284–1300)
			const disabledButton = pc.getStat(IE.IE_DISABLEDBUTTON);
			const disablableAction =
				action <= ACT.SKILLS || (action >= ACT.QSPELL1 && action <= ACT.QSPELL3);
			let check = action;
			if (disabledButton & (1 << 10) && action === ACT.BARDSONG) check = 10;
			else if (disabledButton & (1 << 14) && action === ACT.SEARCH) check = 14;
			if (action < 0 || (disablableAction && disabledButton & (1 << check)))
				state = ButtonState.DISABLED;
			// mage quick spells disabled while casting is disabled (IE_CASTING bit 2)
			const disabledCasting = pc.getStat(IE.IE_CASTING);
			if (action >= ACT.QSPELL1 && action <= ACT.QSPELL3 && pc.PCStats && disabledCasting & 4) {
				let bookType = pc.PCStats.QuickSpellBookType[action - ACT.QSPELL1];
				if (bookType > 0) bookType = unshiftBookType(bookType);
				if (bookType === IE_SPELL_TYPE_WIZARD) state = ButtonState.DISABLED;
			}
			btn.setState(state);
			// ActionsWindow.py:1315–1317 — border 1 is written only for actions below
			// ACT_IWDQSPELL (so the IWD2 custom actions 50/60/70/80 keep their own
			// artwork) and never for the quick-spell slots (SetQSpellBtn owns those).
			if (action < ACT.IWDQSPELL && !(action >= ACT.QSPELL1 && action <= ACT.QSPELL3))
				btn.enableBorder(1, state === ButtonState.DISABLED);
		}
		if (summons) {
			// UAW_BG2SUMMONS (ActionsWindow.py:487–503): group attack, no second
			// weapon, quick spell slots disabled.
			setActionIcon(gs, buttons[1], ACT.ATTACK, 2, handlers);
			setActionIcon(gs, buttons[2], -1, 3, handlers);
			for (let i = 0; i < 3; i++) {
				setActionIcon(gs, buttons[3 + i], ACT.QSPELL1 + i, 4 + i, handlers);
				buttons[3 + i].setState(ButtonState.DISABLED);
			}
		}
	}

	/** SetOffHandButton (ActionsWindow.py:1641–1669). */
	function setOffHandButton(btn, pc, pcStats, magicSlot, usedSlot, fistSlot) {
		const offhandSlot = magicSlot == null ? usedSlot + 1 : magicSlot;
		const item = pc.inventory.getSlotItem(offhandSlot);
		let state = ButtonState.LOCKED;
		if (item && usedSlot !== fistSlot && item.LauncherSlot === 0) {
			setItemIcon(gs, btn, item.ItemResRef, 4, item.Flags & IE_INV_ITEM.IDENTIFIED ? 2 : 1, 2);
			if (pcStats && pcStats.QuickWeaponSlots.includes(offhandSlot)) {
				const qwIdx = pcStats.QuickWeaponSlots.indexOf(offhandSlot);
				setItemText(btn, item.Usages[pcStats.QuickWeaponHeaders[qwIdx]], true);
			} else {
				setItemText(btn, 0, true);
			}
			btn.enableBorder(0, true);
			state =
				gc.getTargetMode() === TargetMode.Attack ? ButtonState.SELECTED : ButtonState.FAKEDISABLED;
		} else {
			setBAM(gs, btn, "stonshil", 0, 0);
		}
		return state;
	}

	/** SelectWeaponSet (ActionsWindow.py:300–302). */
	function selectWeaponSet(setIdx) {
		setActionLevel(UAW.STANDARD);
		const pc = firstSelected();
		if (pc) actionQWeaponPressed(svc, pc, setIdx, false); // :302 (reset = False)
		refresh();
	}

	/** SelectWeaponSetAbility (ActionsWindow.py:304–309) — right-press on a set:
	 * open the weapon ability row for the set's (possibly launcher) slot. */
	function selectWeaponSetAbility(slot, fistSlot, pc) {
		let effective = slot; // local: parameters stay readonly (biome noParameterAssign)
		const item = pc.inventory.getSlotItem(gs.getGame().slotTable.querySlot(slot));
		if (item) {
			const launcherSlot = item.LauncherSlot;
			if (launcherSlot && launcherSlot !== fistSlot) effective = launcherSlot;
		}
		vars.set("Slot", effective); // ActionQWeaponRightPressedDirect (:578–585)
		setActionLevel(UAW.QWEAPONS);
		refresh();
	}

	/** SetupWeaponSets (ActionsWindow.py:312–362) — the UAW_WEAPONSETS row: each of
	 * the 4 weapon sets gets a weapon button, an offhand button, and a gap. */
	function setupWeaponSets(pc) {
		const pcStats = pc.PCStats;
		if (!pcStats) return;
		const invInfo = getInventoryInfo(gs, pc);
		const magicSlot = invInfo.MagicSlot;
		const usedSlot = invInfo.UsedSlot;
		const fistSlot = invInfo.FistSlot;
		if (usedSlot === magicSlot) return;
		for (let setIdx = 0; setIdx < 4; setIdx++) {
			const ctrlOffset = setIdx * 3;
			const slot1 = pcStats.QuickWeaponSlots[setIdx];
			const btn = buttons[ctrlOffset];
			setActionIcon(gs, btn, ACT.WEAPON1 + setIdx, ctrlOffset + 1, handlers);
			btn.setAction(ControlAction.Click, () => selectWeaponSet(setIdx));
			setWeaponButton(btn, ACT.WEAPON1 + setIdx, pc, invInfo, true);
			const btnOff = buttons[ctrlOffset + 1];
			setActionIcon(gs, btnOff, ACT.OFFHAND, ctrlOffset + 2, handlers);
			btnOff.setAction(ControlAction.Click, () => selectWeaponSet(setIdx));
			setOffHandButton(btnOff, pc, pcStats, magicSlot, slot1, fistSlot);
			if (usedSlot === slot1) {
				btn.setState(ButtonState.SELECTED);
				btn.setAction(ControlAction.RightClick, () => selectWeaponSetAbility(slot1, fistSlot, pc));
				btnOff.setState(ButtonState.SELECTED);
				btnOff.setAction(ControlAction.RightClick, () =>
					selectWeaponSetAbility(slot1, fistSlot, pc),
				);
			} else {
				btn.setState(ButtonState.UNPRESSED);
				btnOff.setState(ButtonState.UNPRESSED);
			}
			const gap = buttons[ctrlOffset + 2];
			setActionIcon(gs, gap, -1, ctrlOffset + 3, handlers);
			gap.setState(ButtonState.DISABLED);
		}
	}

	// customizationBar (ActionsWindow.py:367–369) — the UAW_CONFIGUREBAR row.
	const customizationBar = [
		ACT.SKILLS,
		ACT.CAST,
		ACT.USE,
		ACT.IWDQITEM,
		ACT.IWDQITEM + 1,
		ACT.IWDQITEM + 2,
		ACT.INNATE,
		ACT.BARDSONG,
		ACT.NONE,
		ACT.NONE,
		ACT.CLEAR,
		ACT.RESTORE,
	];

	/** SetupButtonChoices (ActionsWindow.py:370–376) — the UAW_CONFIGUREBAR row. */
	function setupButtonChoices(pc) {
		vars.set("SettingButtons", 1);
		setupControls(pc, false, customizationBar);
	}

	/** GroupControls (ActionsWindow.py:72–125) — talk/attack/stop + formations. */
	function groupControls() {
		setActionIcon(gs, buttons[0], ACT.TALK, 1, handlers); // BG2 leads with Talk (BG1: Defend)
		buttons[0].setState(ButtonState.UNPRESSED);
		setActionIcon(gs, buttons[1], ACT.ATTACK, 2, handlers);
		buttons[1].setState(ButtonState.UNPRESSED);
		setActionIcon(gs, buttons[2], ACT.STOP, 3, handlers);
		buttons[2].setState(ButtonState.UNPRESSED);
		for (let i = 3; i < 7; i++) setActionIcon(gs, buttons[i], -1, i + 1, handlers);
		const formation = game.whichFormation;
		for (let i = 0; i < 5; i++) {
			const btn = buttons[7 + i];
			const idx = game.formations[i];
			// ActionsWindow.py:101 RADIOBUTTON | IE_GUI_BUTTON_NORMAL (= SOUND 0x4, GUIDefines.py:27)
			btn.setFlags(ButtonFlags.RADIOBUTTON | ButtonFlags.SOUND, BitOp.SET);
			setSprites(gs, btn, "GUIBTBUT", 0, 0, 1, 2, 3);
			setBAM(gs, btn, `FORM${idx.toString(16)}`, 0, 0); // ActionsWindow.py:105 uses %x.
			btn.value = i;
			btn.setAction(ControlAction.Click, () => {
				game.whichFormation = btn.value; // GameSetFormation (GUIScript.cpp:4973–4975)
				refresh();
			});
			btn.setAction(ControlAction.RightClick, () => {
				vars.set("FormationPreset", i);
				refresh();
			});
			setTooltip(btn, 4935);
			btn.setState(i === formation ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		}
	}

	/** SetupFormation / SelectFormationPreset (ActionsWindow.py:50–69). */
	function setupFormation(preset) {
		for (const [i, btn] of buttons.entries()) {
			btn.setFlags(ButtonFlags.SOUND, BitOp.SET); // :63 IE_GUI_BUTTON_NORMAL
			setSprites(gs, btn, "GUIBTBUT", 0, 0, 1, 2, 3);
			setBAM(gs, btn, `FORM${i.toString(16)}`, 0, 0);
			btn.setState(ButtonState.UNPRESSED);
			btn.setTooltip(""); // ActionsWindow.py:58–69 supplies no tooltip for presets.
			btn.setAction(ControlAction.Click, () => {
				game.formations[preset] = i;
				game.whichFormation = preset;
				vars.delete("FormationPreset");
				refresh();
			});
		}
	}

	/** EmptyControls (ActionsWindow.py:28–41). */
	function emptyControls() {
		for (const btn of buttons) btn.setVisible(false);
	}

	// --- action-bar sub-rows (UAW_SPELLS / UAW_INNATES) -------------------------
	// SetActionLevel (ActionsWindow.py:1665–1668). GameControl and ResetActionBar
	// share ActionLevel through the dictionary. The row's other values stay local.
	let topIndex = 0;
	let spellBookType = 0;
	let qSpellSlot = null; // quick-spell slot being assigned (UAW_QSPELLS), else null
	let abilitySlot = 0xffff; // inventory slot for ability selection (UAW_QWEAPONS/QITEMS)
	let abilityOnly = UAW.QWEAPONS;
	/** TopIndex is a GUI-dictionary variable upstream, written by the paging
	 * handlers (:688–690, :719–720) and read back by UpdateActionsWindow (:441).
	 * Keeping it here means a re-page survives the row switch and every other
	 * module sees the same value. */
	function getTopIndex() {
		const value = Number(vars.get("TopIndex") ?? 0);
		return Number.isFinite(value) ? value : 0;
	}
	function setTopIndex(value) {
		topIndex = value;
		vars.set("TopIndex", value);
	}
	function setActionLevel(level) {
		vars.set("ActionLevel", level);
		if (level !== UAW.STANDARD) return;
		setTopIndex(0);
		qSpellSlot = null;
		abilitySlot = 0xffff;
	}

	/** GetSpelldataIndex (GUIScript.cpp:8435–8448): the spell's index in the
	 * type-filtered spellinfo list, which getSpellInfo(type, index) reads back. */
	function spellDataIndex(book, type, level, resref) {
		book.getSpellInfoSize(type); // ensure spellinfo is generated
		let idx = 0;
		for (const seh of book.spellinfo) {
			if (!((1 << seh.type) & type)) continue;
			if (seh.level === level && seh.spellName === resref) return idx;
			idx++;
		}
		return -1;
	}

	/** GetUsableMemorizedSpells (Spellbook.py:32–73): non-depleted memorized spells,
	 * deduplicated with a memo count, each carrying its spellinfo index. */
	function getUsableMemorizedSpells(pc, bookType) {
		const book = pc.spellbook;
		if (!book) return [];
		const counts = new Map();
		for (let level = 0; level < 20; level++) {
			for (const ms of book.spells[bookType]?.[level]?.memorizedSpells ?? []) {
				if (!ms.Flags) continue; // depleted
				const ref = ms.SpellResRef.toLowerCase();
				counts.set(ref, (counts.get(ref) ?? 0) + 1);
			}
		}
		const out = [];
		const seen = new Set();
		for (let level = 0; level < 20; level++) {
			for (const ms of book.spells[bookType]?.[level]?.memorizedSpells ?? []) {
				if (!ms.Flags) continue;
				const ref = ms.SpellResRef.toLowerCase();
				if (seen.has(ref)) continue;
				seen.add(ref);
				const spell = gs.gameData.getSpell(ref, true);
				if (!spell) continue;
				const index = spellDataIndex(book, 1 << bookType, level, ms.SpellResRef);
				if (index < 0) continue;
				out.push({
					resref: ref,
					name: spell.SpellName,
					memoCount: counts.get(ref),
					type: 1 << bookType,
					index,
					spellType: spell.SpellType,
					spellLevel: level,
					bookType,
					nonHostile: 0,
					spellSchool: spell.PrimaryType,
					flags: spell.Flags,
				});
			}
		}
		return out;
	}

	/** SortUsableSpells (Spellbook.py:76–95) via spldisp.2da. BG2's USE_ROW resolves
	 * to DEFAULT (keys 0), so the list stays in memorization order. */
	function sortUsableSpells(spells) {
		const tab = gs.gameData.loadTable("spldisp");
		if (!tab) return spells;
		const layout = tab.getRowName(tab.queryFieldUnsigned("USE_ROW", "ROWS"));
		const descending = tab.queryFieldUnsigned("DESCENDING", "ROWS");
		const keys = ["KEY1", "KEY2", "KEY3"]
			.map((k) => tab.queryField(layout, k))
			.filter((k) => k && k !== "0" && k !== "*");
		if (!keys.length) return spells;
		const field = (sp, k) =>
			({
				SpellType: sp.spellType,
				SpellLevel: sp.spellLevel,
				BookType: sp.bookType,
				NonHostile: sp.nonHostile,
				SpellSchool: sp.spellSchool,
			})[k] ?? 0;
		return [...spells].sort((a, b) => {
			for (const k of keys) {
				const d = field(a, k) - field(b, k);
				if (d) return descending ? -d : d;
			}
			return 0;
		});
	}

	/** ActionQWeapon/QItemRightPressed: open ability selection for a quick slot's item. */
	const selectAbility = (which, only) => {
		const pc = firstSelected();
		if (!pc?.PCStats) return;
		const slot =
			only === UAW.QITEMS ? pc.PCStats.QuickItemSlots[which] : pc.PCStats.QuickWeaponSlots[which];
		if (slot === 0xffff || slot == null) return;
		abilitySlot = slot;
		abilityOnly = only;
		setActionLevel(only);
		refresh();
	};

	/** SelectItemAbility (ActionsWindow.py:130–136): bind the chosen ability header. */
	function selectItemAbility(pc, slot, ability) {
		// The port gets its slot from PCStats, which already holds the native ID.
		setupQuickItemSlot(gs, pc, 0, slot, ability, 0);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** SetupItemAbilities (ActionsWindow.py:201–290) — the item ability-header core.
	 * Ranged ammo choices precede headers. A single choice returns to standard. */
	function setupItemAbilities(pc, slot, only) {
		const slotItem = pc.inventory.getSlotItem(slot);
		const item = slotItem && gs.gameData.getItem(slotItem.ItemResRef, true);
		if (!item) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"Action bar: {} has no item ability in slot {}",
				pc.getName(),
				slot,
			);
			return false;
		}
		const headers = item.extHeaders ?? [];
		const itemtype = gs.gameData.loadTable("itemtype");
		// EE's itemtype.2da uses numeric row names, so fall back to the stable IE type IDs.
		const rowIdx = (n, id) => {
			const i = itemtype?.getRowIndex(n);
			return i != null && i >= 0 ? i : id;
		};
		// ranged weapons list their quiver ammo first (SetupItemAbilities:212–258)
		let ammotype = 0;
		if (item.ItemType === rowIdx("BOW", 15)) ammotype = rowIdx("ARROW", 5);
		else if (item.ItemType === rowIdx("XBOW", 27)) ammotype = rowIdx("BOLT", 31);
		else if (item.ItemType === rowIdx("SLING", 18)) ammotype = rowIdx("BULLET", 14);
		let ammoSlotCount = 0;
		let currentButton = null;
		if (ammotype && only === UAW.QWEAPONS) {
			const st = gs.getGame().slotTable;
			const currentAmmo = getEquippedAmmunition({ gs }, pc);
			for (let row = 0; row < st.slots.length && ammoSlotCount < GUIBT_COUNT; row++) {
				const qslot = st.querySlot(row);
				if (st.querySlotType(qslot) !== SLOT.QUIVER) continue;
				const ammoItem = pc.inventory.getSlotItem(qslot);
				if (!ammoItem) continue;
				const ammoData = gs.gameData.getItem(ammoItem.ItemResRef, true);
				if (!ammoData || ammoData.ItemType !== ammotype) continue;
				const btn = buttons[ammoSlotCount];
				btn.setFlags(
					ButtonFlags.RADIOBUTTON | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
					BitOp.SET,
				);
				setSprites(gs, btn, "guibtbut", 0, 0, 1, 3, 5);
				setItemIcon(gs, btn, ammoItem.ItemResRef);
				btn.setText(String(ammoItem.Usages[0]));
				btn.setAction(ControlAction.Click, () => selectQuiverSlot(pc, row));
				btn.setAction(ControlAction.RightClick, () => selectQuiverSlot(pc, row));
				btn.setState(ButtonState.UNPRESSED);
				btn.enableBorder(1, false);
				const tip = ammoData.extHeaders?.[0]?.Tooltip;
				if (tip != null && tip >= 0) btn.setTooltip(svc.getString?.(tip) ?? "");
				if (currentAmmo === row) currentButton = btn;
				ammoSlotCount++;
			}
			if (currentButton) currentButton.setState(ButtonState.SELECTED);
		}
		if (ammoSlotCount === 1) ammoSlotCount = 0; // skip when there is only one choice
		// ability headers, filtered by location (SetupItemAbilities:260–290)
		const wantLoc = only === UAW.QITEMS ? ITEM_LOC.EQUIPMENT : ITEM_LOC.WEAPON;
		const abilIdx = [];
		for (let i = 0; i < headers.length; i++) {
			if (headers[i].Location === wantLoc) abilIdx.push(i);
		}
		const weaps = headers.filter((h) => h.Location === ITEM_LOC.WEAPON).length;
		const abils = headers.filter((h) => h.Location === ITEM_LOC.EQUIPMENT).length;
		let rmax = abilIdx.length;
		if (only === UAW.QWEAPONS && weaps === 1 && ammoSlotCount <= 1) rmax = 0;
		if (only === UAW.QITEMS && abils === 1) rmax = 0;
		if (only === UAW.QWEAPONS && ammoSlotCount > 1) rmax = 0; // launchers handled by ammo
		if (ammoSlotCount === 0 && rmax === 0) return false;
		for (let i = 0; i < GUIBT_COUNT - ammoSlotCount; i++) {
			const btn = buttons[i + ammoSlotCount];
			if (i >= rmax) {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE);
				btn.setText("");
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
				continue;
			}
			const hdr = abilIdx[i];
			btn.setFlags(ButtonFlags.RADIOBUTTON | ButtonFlags.SOUND, BitOp.SET); // :249 | NORMAL
			setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 5);
			setItemIcon(gs, btn, slotItem.ItemResRef, hdr + 6);
			btn.setText("");
			btn.setAction(ControlAction.Click, () => selectItemAbility(pc, slot, hdr));
			btn.setAction(ControlAction.RightClick, () => selectItemAbility(pc, slot, hdr));
			btn.setState(ButtonState.UNPRESSED);
			btn.enableBorder(1, false);
			const tip = headers[hdr].Tooltip;
			if (tip != null && tip >= 0) btn.setTooltip(`F${hdr} - ${svc.getString?.(tip) ?? ""}`);
		}
	}

	/** SelectQuiverSlot (ActionsWindow.py:139–149): drag/drop takes the CHU slot row. */
	function selectQuiverSlot(pc, slotRow) {
		if (!getDraggedItem(gs.gameData)) {
			dragItem(gs, pc, slotRow);
			dropDraggedItem(gs, pc, slotRow);
		}
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** SpellPressed (ActionsWindow.py:1129–1163) — the JS port binds each button's
	 * own (type, index) closure instead of the shared Spell/Type script vars. */
	function spellPressed(pc, type, index) {
		let target = null;
		if (qSpellSlot !== null) {
			// assigning a quick spell (SetupQuickSpell); self/none targets don't cast
			target = setupQuickSpell(gs, pc, qSpellSlot, index, type);
			qSpellSlot = null;
		}
		if (target === 5 || target === 7) {
			gc.setTargetMode(TargetMode.None);
			svc.spellCast?.(pc, -1, 0);
		} else {
			gc.setTargetMode(TargetMode.Cast);
			svc.spellCast?.(pc, type, index);
			svc.spellCast?.(pc, -1, 0); // reinit the spell list (SpellCast(pc,-1,0))
		}
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** ActionLeftPressed (ActionsWindow.py:681–694) — one page back, floor 0. */
	function actionLeftPressed() {
		const current = getTopIndex();
		setTopIndex(current > 10 ? current - 10 : 0);
		refresh();
	}

	/** ActionRightPressed (ActionsWindow.py:696–724) — one page forward, clamped to
	 * the row's own page count. `Max` is the row's spell count for the book mask it
	 * was built with (an all-mage row counts known spells, everything else counts
	 * usable memorized spells; a `Type == 3` all-mage row is the priest+wizard sum). */
	function actionRightPressed() {
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "Action bar: right-press with no selected actor");
			return false;
		}
		const level = vars.get("ActionLevel") ?? UAW.STANDARD;
		if (level === UAW.EQUIPMENT) {
			// ActionsWindow.py:696–724 clamps by spell count. The equipment row
			// uses GetEquipmentInfo's own range (GUIScript.cpp:10646–10648).
			const start = getTopIndex();
			const next = start + GUIBT_COUNT - 2;
			if (!pc.inventory.getEquipmentInfo([], start ? next : GUIBT_COUNT, 0)) {
				Log(LogLevel.DEBUG, "GUI", "Action bar: no further equipment after {}", start);
				return false;
			}
			setTopIndex(next);
			refresh();
			return true;
		}
		const type = vars.get("Type") ?? 0;
		let max;
		if (level === UAW.ALLMAGE) {
			if (type === 3) {
				max =
					getKnownSpells(pc, IE_SPELL_TYPE_PRIEST, svc).length +
					getKnownSpells(pc, IE_SPELL_TYPE_WIZARD, svc).length;
			} else {
				max = getKnownSpellsCount(gs, pc, type, -1);
			}
		} else {
			max = getMemorizedSpellsCount(gs, pc, type, -1, true);
		}
		let next = getTopIndex() + 10;
		if (next > max - 10) {
			if (max > 10) {
				if (next > max) next = max - 10;
			} else {
				next = 0;
			}
		}
		setTopIndex(next);
		refresh();
		return true;
	}

	/** SpellRightPressed (ActionsWindow.py:1177–1203) — the spell row's right-click
	 * opens the memorized spell's description. Upstream walks GetUsableMemorizedSpells
	 * for the pressed entry; the port's row is already built from exactly that list,
	 * so the closure carries the spell. The IWD2 arm (GUISPL's book info window) is
	 * outside the BG2:EE target and logs its refusal (rule 12). */
	function spellRightPressed(spell) {
		if (isIWD2(svc)) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"Action bar: IWD2 spell info window (GUISPL.OpenSpellBookSpellInfoWindow) is not ported",
			);
			return false;
		}
		const spellData = gs.gameData.getSpell(spell.resref, true) ?? null;
		if (!spellData) {
			Log(LogLevel.WARNING, "GUI", "Action bar: spell {} does not resolve", spell.resref);
			return false;
		}
		openMageSpellInfoWindow(spellData, "Memorized", svc); // GUIMG.py:283–312
		return true;
	}

	/** SpellShiftPressed (ActionsWindow.py:1074–1127) — spontaneous casting turns a
	 * memorized spell into its cure/harm counterpart: look up the class's SPONCAST
	 * table (clskills), pick the column by alignment (evil = 1, else 0), take the
	 * replacement for the spell's level, and let PrepareSpontaneousCast deplete the
	 * memorized copy and return the replacement's spellinfo index
	 * (GUIScript.cpp:11148–11169) before casting it. */
	function spellShiftPressed(pc, spell) {
		const tables = getCommonTables();
		const classRow = getClassRowName(pc, -1, tables);
		const sponCastName = tables?.ClassSkills?.queryField(classRow, "SPONCAST");
		if (!sponCastName || sponCastName === "*") {
			// :1090–1094 — no spontaneous casting for this class: as if nothing happened
			return spellPressed(pc, spell.type, spell.index);
		}
		const sponCast = gs.gameData.loadTable(sponCastName, true);
		if (!sponCast) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"SpellShiftPressed: skipping, non-existent spontaneous casting table used! ResRef: {}",
				sponCastName,
			);
			return spellPressed(pc, spell.type, spell.index);
		}
		// :1095–1099 — the alignment's column: evil is the harm one
		const cureOrHarm = pc.getStat(IE.IE_ALIGNMENT) % 16 === 3 ? 1 : 0;
		const level = spell.spellLevel + 1; // Spell['SpellLevel'] is 1-based in the spellinfo row
		const replacement = String(sponCast.queryField(level - 1, cureOrHarm) ?? "").toUpperCase();
		if (replacement && replacement !== spell.resref.toUpperCase()) {
			// `PrepareSpontaneousCast` takes the book-type *index* and shifts it itself
			// (GUIScript.cpp:11148–11172: `1 << type`); Python passed `Spell['BookType']`, which
			// ActionsWindow.py:1670–1671 set from UnshiftBookType(Type). The row's `type` is
			// already the mask for spellPressed, so hand this call the index (wave-14 S6-01).
			const index = svc.PrepareSpontaneousCast?.(
				pc,
				spell.resref,
				spell.bookType,
				level,
				replacement,
			);
			if (index >= 0) return spellPressed(pc, spell.type, index);
			Log(
				LogLevel.ERROR,
				"GUI",
				"SpellShiftPressed: {} did not resolve to a {} spellinfo row",
				replacement,
				spell.resref,
			);
		}
		return spellPressed(pc, spell.type, spell.index);
	}

	/** SetupSpellIcons (Spellbook.py:192–360) — the BG2 core path.
	 * IWD2 modal feats, cleric/thief extra turning and wild surges are pending. */
	function setupSpellIcons(pc, bookType, start) {
		// SetupSpellIcons:222–227 aggregates usable spells across the book-type mask.
		const allSpells = [];
		for (let t = 0; t < 16; t++) {
			if (bookType & (1 << t)) allSpells.push(...getUsableMemorizedSpells(pc, t));
		}
		const spells = sortUsableSpells(allSpells);
		if (!spells.length) {
			// bail back to the standard row (SetupSpellIcons:228–233)
			Log(
				LogLevel.DEBUG,
				"GUI",
				"Action bar: {} has no usable spells for book mask {}",
				pc.getName(),
				bookType,
			);
			return false;
		}
		const more = spells.length > 12 || start > 0;
		const buttonCount = GUIBT_COUNT - (more ? 2 : 0);
		if (more) {
			const btn = buttons[0];
			btn.setText("");
			if (start) {
				setActionIcon(gs, btn, ACT.LEFT, 0, handlers); // Spellbook.py:255 index 0
				btn.setState(ButtonState.UNPRESSED);
				btn.setHotKey(GEM_KEY.LEFT, 0, true); // :257 SetHotKey(GEM_LEFT, 0, True)
			} else {
				btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				btn.setState(ButtonState.DISABLED);
			}
		}
		// IE_CASTING order: item, cleric, mage, innate, class, song (Spellbook.py:262–266)
		const disabledCasting = pc.getStat(IE.IE_CASTING);
		const spellSections = [1, 4, 2, 1, 8, 1];
		for (let i = 0; i < buttonCount; i++) {
			const btn = buttons[i + (more ? 1 : 0)];
			btn.setAction(ControlAction.RightClick, null);
			const spellIdx = i + start;
			if (spellIdx >= spells.length) {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE); // Spellbook.py:294–298
				btn.setText("");
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
				continue;
			}
			const spell = spells[spellIdx];
			const section = spell.spellType > 4 ? 1 : spellSections[spell.spellType];
			// Spellbook.py:261–266,312–330 uses the SPL header type (not the book
			// index), blocks Identify here, and leaves only HLAs under the EE class bit.
			const identify =
				gs.gameData.checkSpecialSpell(spell.resref.toUpperCase(), pc) & SpecialSpell.Identify;
			const disabled =
				identify ||
				(disabledCasting === 16 ? !(spell.flags & SPL_FLAGS.HLA) : disabledCasting & section);
			if (disabled) {
				btn.setState(ButtonState.DISABLED);
			} else {
				btn.setState(ButtonState.UNPRESSED);
				btn.setAction(ControlAction.Click, () => spellPressed(pc, spell.type, spell.index));
				// Spellbook.py:326–327 binds OnRightPress(SpellRightPressed) and
				// OnShiftPress(SpellShiftPressed) on the same button.
				btn.setAction(ControlAction.RightClick, () => spellRightPressed(spell));
				btn.setAction(ControlAction.ShiftClick, () => spellShiftPressed(pc, spell));
			}
			setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 3);
			setSpellIcon(gs, btn, spell.resref, 1);
			// Spellbook.py:332–336 keeps restricted spells disabled.
			setViewFlags(btn, ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT);
			setTooltip(btn, spell.name);
			btn.setText(spell.memoCount > 0 ? String(spell.memoCount) : "");
		}
		if (more) {
			const btn = buttons[buttonCount + 1];
			setActionIcon(gs, btn, ACT.RIGHT, buttonCount, handlers); // Spellbook.py:351 index = buttonCount
			btn.setHotKey(GEM_KEY.RIGHT, 0, true); // :353 SetHotKey(GEM_RIGHT, 0, True)
			btn.setText("");
			if (spells.length - start > 10) {
				btn.setState(ButtonState.UNPRESSED);
			} else {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE); // Spellbook.py:349–359
			}
		}
	}

	/** EquipmentPressed (ActionsWindow.py:1190–1200): use the equipped ability by
	 * its equipment index (UseItem slot -1). */
	function equipmentPressed(pc, index) {
		gc.setTargetMode(TargetMode.Cast);
		svc.UseItem?.(pc, -1, index, -1);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** Window_SetupEquipmentIcons (GUIScript.cpp:10625–10710): equipped items with
	 * usable ability headers, as item icons with charge counts. */
	function setupEquipmentIcons(pc, start) {
		const items = [];
		const pageSize = GUIBT_COUNT - 2;
		const overflow = pc.inventory.getEquipmentInfo(
			items,
			start,
			start ? pageSize + 1 : GUIBT_COUNT,
		);
		// Reserve both arrow positions on paged rows, as in SetupSpellIcons
		// (Spellbook.py:246–260,346–359). GUIScript.cpp:10667,10713 can address
		// a thirteenth control on full or trailing pages of a twelve-button bar.
		const paged = start > 0 || overflow;
		const more = paged && (overflow || items.length > pageSize);
		if (paged) {
			if (start) setActionIcon(gs, buttons[0], ACT.LEFT, 1, handlers);
			else buttons[0].setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			buttons[0].setState(start ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		}
		let foundAny = false;
		const loopCount = paged ? pageSize : GUIBT_COUNT;
		for (let i = 0; i < loopCount; i++) {
			const btn = buttons[i + (paged ? 1 : 0)];
			const item = items[i];
			let picture = null;
			if (item?.UseIcon) {
				// cycle 1, falling back to cycle 0 (GUIScript.cpp:10665–10670)
				picture =
					gs.gameData.getBAMSprite(item.UseIcon, 1, 0, true) ??
					gs.gameData.getBAMSprite(item.UseIcon, 0, 0, true);
			}
			if (!picture) {
				btn.setState(ButtonState.DISABLED);
				// GUIScript.cpp:10688–10691 disables an empty equipment slot.
				// Keep the bit through the image update so Window.cpp:588–591 can
				// reset the action bar when the player right-presses the slot.
				setViewFlags(btn, ButtonFlags.NO_IMAGE);
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
			} else {
				foundAny = true;
				btn.setAction(ControlAction.Click, () => equipmentPressed(pc, start + i));
				setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 3);
				btn.setPicture(picture);
				btn.setState(ButtonState.UNPRESSED);
				btn.setFlags(
					ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
					BitOp.SET,
				);
				setTooltip(btn, item.Tooltip);
				if (item.Charges && item.Charges !== 0xffff) setItemText(btn, item.Charges, false);
				else if (!item.Charges && item.ChargeDepletion === CHG.NONE)
					btn.setState(ButtonState.DISABLED);
				btn.enableBorder(1, btn.state === ButtonState.DISABLED);
			}
		}
		if (paged) {
			const btn = buttons[GUIBT_COUNT - 1];
			if (more) setActionIcon(gs, btn, ACT.RIGHT, GUIBT_COUNT, handlers);
			else btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			btn.setState(more ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		}
		// core->ResetActionBar (GUIScript.cpp:10723): an empty row goes back to standard.
		if (!foundAny)
			Log(
				LogLevel.DEBUG,
				"GUI",
				"Action bar: {} has no equipment icons at index {}",
				pc.getName(),
				start,
			);
		return foundAny;
	}

	let lastSnapshot = [];
	let lastSelection = []; /** UpdateActionsWindow (ActionsWindow.py:384–547). */
	function refresh() {
		const selected = game.selected.length;
		const pc = selected === 1 ? firstSelected() : null;
		// GUICommonWindows.py:343–353 resets the row on selection changes, including
		// a single-PC to single-PC switch. An external ResetActionBar clears it too.
		if (
			selected !== lastSelection.length ||
			game.selected.some((actor, i) => actor !== lastSelection[i])
		) {
			setActionLevel(UAW.STANDARD);
			vars.delete("FormationPreset");
			lastSelection = [...game.selected];
		}
		if (!vars.get("ActionLevel")) setActionLevel(UAW.STANDARD);
		const actionLevel = vars.get("ActionLevel");
		// UpdateActionsWindow resets each button before redrawing (ActionsWindow.py:425–431)
		// so that artwork, borders and press handlers belong to the current row.
		for (const btn of buttons) {
			btn.setText("");
			btn.setTooltip("");
			btn.setPicture(null);
			btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			btn.enableBorder(1, false);
			btn.setAction(ControlAction.Click, null);
			btn.setAction(ControlAction.RightClick, null);
			// Spellbook.py:326–328 binds Shift on spell buttons. Each JS callback
			// closes over its spell, so discard that binding when preparing any row.
			btn.setAction(ControlAction.ShiftClick, null);
			// Spellbook.py:257,353 assigns arrows only to pagers. A spell or item
			// can take over that slot, so retire the old key (Button.cpp:690–696).
			const key = btn.hotKey?.key;
			if (key === GEM_KEY.LEFT || key === GEM_KEY.RIGHT) btn.setHotKey(0);
		}
		if (selected === 0) {
			setActionLevel(UAW.STANDARD);
			emptyControls();
		} else if (selected > 1) {
			setActionLevel(UAW.STANDARD);
			for (const btn of buttons) btn.setVisible(true);
			const preset = vars.get("FormationPreset");
			if (preset === undefined) groupControls();
			else setupFormation(preset);
		} else {
			for (const btn of buttons) btn.setVisible(true);
			// ActionsWindow.py:441 — `TopIndex = GemRB.GetVar("TopIndex") or 0`: the
			// page lives in the dictionary, so a scroll survives the redraw.
			topIndex = getTopIndex();
			let row;
			// ActionsWindow.py:458–536 — every spell row publishes its book mask as
			// GetVar("Type") for SpellPressed/SpellRightPressed/ActionRightPressed,
			// and one row (UAW_BOOK) is *driven* by that variable.
			if (actionLevel === UAW.SPELLS || actionLevel === UAW.SPELLS_DIRECT) {
				spellBookType = (1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD);
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.INNATES) {
				spellBookType = 1 << IE_SPELL_TYPE_INNATE;
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.QSPELLS) {
				spellBookType =
					(1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD) | (1 << IE_SPELL_TYPE_INNATE);
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.ALLMAGE) {
				// all known mage spells — only reachable through fx_select_spell
				// (FXOpcodes.cpp:6099–6102), mask -1 = every book
				spellBookType = -1;
				vars.set("Type", -1);
				row = setupSpellIcons(pc, -1, topIndex);
			} else if (actionLevel === UAW.TWODASPELLS) {
				// the 2da list a CastFromList effect staged (FXOpcodes.cpp:6104–6110)
				spellBookType = (1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD);
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.BOOK) {
				// the book-selection row: Type is the caller's mask (:521–523)
				spellBookType = vars.get("Type") ?? 0;
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.QWEAPONS || actionLevel === UAW.QITEMS) {
				row = setupItemAbilities(pc, abilitySlot, abilityOnly);
			} else if (actionLevel === UAW.EQUIPMENT) {
				row = setupEquipmentIcons(pc, topIndex);
			} else if (actionLevel === UAW.WEAPONSETS) {
				setupWeaponSets(pc);
			} else if (actionLevel === UAW.CONFIGUREBAR) {
				setupButtonChoices(pc);
			} else if (
				actionLevel === UAW.QSHAPES ||
				actionLevel === UAW.QSONGS ||
				actionLevel === UAW.SKILLS ||
				actionLevel === UAW.MODALFEATS
			) {
				// IWD2/PST-only rows (:443, :519–530): SetupSkillSelection/ModalFeats
				// and the song/shape books need the IWD2 spell tables. Named refusal
				// instead of silently drawing the standard row (rule 12).
				Log(
					LogLevel.WARNING,
					"GUI",
					"Action bar: action level {} has no port consumer",
					actionLevel,
				);
				row = false;
			} else {
				// BG2 summons use the group-style row (ActionsWindow.py:447–455)
				const summons = pc.getStat(IE.IE_EA) >= IE.EA_CONTROLLABLE && pc.getStat(IE.IE_SEX) !== 7;
				setupControls(pc, summons);
			}
			if (row === false) {
				setActionLevel(UAW.STANDARD);
				return refresh();
			}
		}
		const snapshot = buttons.flatMap((b) => [
			b.flags,
			b.state,
			b.text,
			b.tooltip,
			b.getStateImage(),
			b.picture,
			b.borders[1].enabled,
			b.supportsAction(ControlAction.Click),
			b.supportsAction(ControlAction.RightClick),
			b.pictureList.length,
			...b.pictureList,
		]);
		const changed =
			snapshot.length !== lastSnapshot.length ||
			snapshot.some((value, i) => value !== lastSnapshot[i]);
		lastSnapshot = snapshot;
		return changed;
	}

	refresh();
	const api = {
		refresh,
		// SetActionIcon registers the row's function key (GUIScript.cpp:10563–10564).
		pressButton(index) {
			const button = buttons[index];
			return button?.isVisible() && button.performAction(ControlAction.Click);
		},
	};
	// ActionsWindow.py binds SetActionLevel/UpdateActionsWindow as module globals;
	// the registry keeps that module-level surface for GUICommonWindows. The
	// `Action*Pressed` defs are module functions too (every keymap.2da row that
	// targets this module — unhardcoded/shared/keymap.2da:16–54 — is
	// `ActionsWindow.Action<Name>Pressed`), so the closure's handler table is
	// published under `boundBar` for the module-level wrappers below.
	boundActionsWindow = api;
	boundVars = vars;
	boundBar = { handlers, pressButton: api.pressButton };
	// SpellPressed is a module-level def upstream (ActionsWindow.py:1129), reached through
	// the `Spell`/`Type` script vars. Callers that own their buttons and decode the encoded
	// index themselves (PST's FloatMenuWindow, :398–406) get the same closure this way.
	boundSpellPress = spellPressed;
	return api;
}

/** The bound action bar's SpellPressed closure (see `pressSpell`). */
let boundSpellPress = null;

/**
 * SpellPressed (ActionsWindow.py:1129–1163) for a caller that already decoded the pair:
 * `type` is the book mask (`Spell // 1000` upstream) and `index` the spellinfo row
 * (`Spell % 1000`).
 * @param {object} pc the caster
 * @param {number} type the book-type mask
 * @param {number} index the spellinfo index inside that book
 */
export function pressSpell(pc, type, index) {
	if (!boundSpellPress) {
		Log(LogLevel.WARNING, "ActionsWindow", "SpellPressed with no bound action bar");
		return false;
	}
	return boundSpellPress(pc, type, index);
}

/** The keymap rows that target this module (unhardcoded/shared/keymap.2da:16–54). */
function pressRow(name, ...args) {
	if (!boundBar) {
		Log(LogLevel.WARNING, "ActionsWindow", "{} pressed with no bound action bar", name);
		return false;
	}
	const handler = boundBar.handlers[name];
	if (!handler) {
		Log(LogLevel.WARNING, "ActionsWindow", "{} has no port handler", name);
		return false;
	}
	return handler(...args);
}

// ActionsWindow.py module-level `Action*Pressed` defs. Upstream each one reaches the
// `GemRB` globals; here they read the bound bar's closure, which is the same state.
export const actionDefendPressed = () => pressRow("DefendPressed"); // :1242
export const actionTurnPressed = () => pressRow("TurnPressed"); // :835
export const actionBardSongPressed = () => pressRow("BardSongPressed"); // :782
export const actionCastPressed = () => pressRow("CastPressed"); // :898
export const actionUseItemPressed = () => pressRow("UseItemPressed"); // :884
export const actionTalkPressed = () => pressRow("TalkPressed"); // :1236
export const actionThievingPressed = () => pressRow("ThievingPressed"); // :1245
export const actionStealthPressed = () => pressRow("StealthPressed"); // :816
export const actionSearchPressed = () => pressRow("SearchPressed"); // :797
export const actionStopPressed = () => pressRow("StopPressed"); // :1231
export const actionAttackPressed = () => pressRow("AttackPressed"); // :1239
export const actionInnatePressed = () => pressRow("InnatePressed"); // :989
export const actionMeleePressed = () => pressRow("MeleePressed"); // :726
export const actionRangePressed = () => pressRow("RangePressed"); // :734
export const actionDancePressed = () => pressRow("DancePressed"); // :877
// The paged rows' arrows (ActionsWindow.py:681–724) — SetActionIcon binds
// `Action%sPressed` with %s = Left/Right for every overflowing row.
export const actionLeftPressed = () => pressRow("LeftPressed");
export const actionRightPressed = () => pressRow("RightPressed");
export const actionQSpell1Pressed = () => pressRow("QSpell1Pressed"); // :905
export const actionQSpell2Pressed = () => pressRow("QSpell2Pressed");
export const actionQSpell3Pressed = () => pressRow("QSpell3Pressed");
export const actionQWeapon1Pressed = () => pressRow("QWeapon1Pressed"); // :549
export const actionQWeapon2Pressed = () => pressRow("QWeapon2Pressed");
export const actionQWeapon3Pressed = () => pressRow("QWeapon3Pressed");
export const actionQWeapon4Pressed = () => pressRow("QWeapon4Pressed");
export const actionQItem1Pressed = () => pressRow("QItem1Pressed"); // :928–957
export const actionQItem2Pressed = () => pressRow("QItem2Pressed");
export const actionQItem3Pressed = () => pressRow("QItem3Pressed");
export const actionQItem4Pressed = () => pressRow("QItem4Pressed");
export const actionQItem5Pressed = () => pressRow("QItem5Pressed");

/** SetActionLevel (ActionsWindow.py:1665–1668) — module-level form: park the
 * level in the GUI dictionary for the bound bar's next refresh. */
export function setActionLevel(level) {
	if (!boundVars) {
		Log(LogLevel.WARNING, "ActionsWindow", "setActionLevel({}) with no bound action bar", level);
		return false;
	}
	boundVars.set("ActionLevel", level);
	if (level === UAW.STANDARD) boundVars.set("SettingButtons", 0);
	return true;
}

/** UpdateActionsWindow (ActionsWindow.py:384) — redraw the bound action bar. */
export function updateActionsWindow() {
	if (!boundActionsWindow) {
		Log(LogLevel.WARNING, "ActionsWindow", "updateActionsWindow with no bound action bar");
		return false;
	}
	return boundActionsWindow.refresh();
}
