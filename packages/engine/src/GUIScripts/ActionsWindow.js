// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py — the bottom BG2 action bar (GUIW 3).
// The single-PC and group rows, spell and equipment sub-rows, and quick slots.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { CHG, ITEM_LOC } from "@gemrb-js/formats/core/Item.js";
import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { SPL_FLAGS } from "@gemrb-js/formats/core/Spell.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SpecialSpell } from "../core/GameData.js";
import { ButtonFlags, ButtonImage, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { TargetMode } from "../core/GUI/GameControl.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { getDraggedItem } from "../core/Interface.js";
import { IE_INV_ITEM, Inventory, SLOT } from "../core/Inventory.js";
import { Modal } from "../core/Scriptable/Actor.js";
import { ACT, GUIBT_COUNT, ModalFeat } from "../core/Scriptable/PCStatStruct.js";
import {
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_DRUID,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_PALADIN,
	IE_IWD2_SPELL_RANGER,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_SONG,
	IE_SPELL_TYPE_WIZARD,
} from "../core/Spellbook.js";
import { gameProfile } from "../games/index.js";
import { UAW } from "../includes/ie_action.js";
import {
	applyNamedEffect,
	consolidateLoot,
	dragItem,
	dropDraggedItem,
	EXTRASETTINGS,
	fitItemIcon,
	GTV,
	getInventoryInfo,
	getItemDict,
	getKnownSpellsCount,
	getMemorizedSpellsCount,
	getPlayerStat,
	getSlotItem,
	setActionIcon,
	setBAM,
	setCreatureStat,
	setItemIcon,
	setSpellIcon,
	setSprites,
	setupQuickItemSlot,
	setupQuickSlot,
	setupQuickSpell,
	setViewFlags,
	setViewTooltip,
	tableGetValue,
} from "../plugins/GUIScript/GUIScript.js";
import { createClockButton } from "./Clock.js";
import { getCommonTables } from "./CommonTables.js";
import { isAnyEE, isBG1, isBG2OrEE, isIWD1, isIWD2 } from "./GameCheck.js";
import { getClassRowName, setButtonAnchor } from "./GUICommon.js";
import { openMageSpellInfoWindow } from "./GUIMG.js";
import { getEquippedAmmunition } from "./InventoryCommon.js";
import { openSpellBookSpellInfoWindow } from "./iwd2/GUISPL.js";
import { getKnownSpells, getUsableMemorizedSpells } from "./Spellbook.js";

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

/** The battlesong quick-spells whose branch in SetupActionButton returns the selected state
 * (ActionsWindow.py:1356–1357). */
const BATTLESONG_QSPELLS = ["spin151", "spin144", "spin145", "spin146", "spin147", "spin148"];

/** ie_sounds.py:47 — CHAN_HITS. The channel *names* are the GUIScripts' own (they resolve
 * through AudioSettings' table, core/Audio/AudioSettings.js:83 → SFXChannel.HITS), exactly
 * as the DEF_* rows are inlined elsewhere (AREImporter.js:377–380). */
const CHAN_HITS = "HITS";

/** ActionBarControlOffset (ActionsWindow.py:22–24): IWD2's merged portrait+action
 * window puts the twelve slots at control ids 6–17; every other game starts at 0. */
const ACTION_BAR_CONTROL_OFFSET = 6;

/**
 * HasSpellinfoSpell (Spellbook.py:153–155) — `resRef.upper() in GemRB.GetSpelldata(pc)`: the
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
 * (Spellbook.py:32–57, ActionsWindow.py:282–293): non-depleted memorized entries.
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

/** ActionsWindow.py:1308–1314 — the state write *and* the `Disabled` flag. `Button::SetState`
 * gates the press on the flag (`Button.cpp:321–322`: `SetDisabled(state == State::DISABLED)`), so
 * the Python immediately **overrides** it after every state write. BG1 goes the other way: its
 * disabled frames in guibtbut are the pressed, saturated ones, so it draws UNPRESSED and gates the
 * press on the flag instead. The port kept only the state write, which left every slot drawn
 * DISABLED unpressed — the whole common arm (round-50 QSLOT50-1). */
export function applyActionButtonState(gs, btn, state) {
	if (isBG1(gs) && state === ButtonState.DISABLED) {
		btn.setState(ButtonState.UNPRESSED);
		btn.setDisabled(true);
	} else {
		btn.setState(state);
		btn.setDisabled(false);
	}
}

/** The shade over a disabled button: border 1, filled. ActionsWindow.py:423–424 tints it brown;
 * the original EE leaves 60/255 of the picture's brightness, which is black at alpha 195. */
const DISABLED_TINT = new Color(50, 30, 10, 120);
const DISABLED_SHADE_EE = new Color(0, 0, 0, 195);

/**
 * Draw a disabled action button as the original EE does: its normal picture, darkened. Port deviation
 * (rule 25; ACTDIS-1), measured on tests/pictures/originals/bg2-ee. The "disabled" frames that
 * guibtact.2da and Spellbook.py:334 name are the EE's yellow and green highlight frames.
 */
export function shadeDisabledButton(svc, btn) {
	if (!isAnyEE(svc)) return;
	btn.setImage(ButtonImage.Disabled, btn.buttonImages[ButtonImage.Unpressed]);
	btn.enableBorder(1, true);
}

/** UnshiftBookType (ActionsWindow.py:1670–1671) — `bin(v)[::-1].index("1")`, i.e. the position
 * of the **lowest** set bit: 0 for 0xff, 1 for 0xfe. The port counted shifts to the *highest* bit,
 * so with `QuickSpellBookType[0]` defaulting to 0xff (`PCStatStruct.h:144`) a loaded party's first
 * quick-spell slot read as a wizard slot (round-50 QSLOT50-2). */
export function unshiftBookType(value) {
	let v = value >>> 0;
	let i = 0;
	while (v && !(v & 1)) {
		v >>>= 1;
		i++;
	}
	return i;
}

/** SetItemText (ActionsWindow.py:1569–1579). oneIsNone === -1 always shows the count. */
function setItemText(btn, charges, oneIsNone) {
	if (oneIsNone === -1) btn.setText(String(charges));
	else if (charges && (charges > 1 || !oneIsNone)) btn.setText(String(charges));
	else btn.setText("");
}

/** HasAnyActiveCasterLevel (ActionsWindow.py:1429–1439). */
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

/** CanUseActionButton (ActionsWindow.py:1405–1427) — BG2 uses class levels. */
/**
 * The `Action*Pressed` handlers `ActionsWindow.py` guards with `GetVar("SettingButtons")`: in
 * configure mode they save the clicked action instead of performing it (`:756`, `:811–830`,
 * `:861–863`, `:1013–1016`, …).
 *
 * `ActionDancePressed` (`:877–882`) and `ActionQSpellPressed` (`:596–601`) are deliberately **not**
 * in this table: upstream leaves them unguarded, so in configure mode they still dance and still
 * cast, and only a quick spell's *right*-press opens the configuration (`:603–611`). Wrapping them
 * made a left click save the action instead of performing it (LC-F3).
 */
export const CONFIGURABLE_ACTION_HANDLERS = Object.freeze({
	StealthPressed: ACT.STEALTH,
	SearchPressed: ACT.SEARCH,
	ThievingPressed: ACT.THIEVING,
	TamingPressed: ACT.TAMING,
	WildernessPressed: ACT.WILDERNESS, // :861–863
	UseItemPressed: ACT.USE,
	CastPressed: ACT.CAST,
	InnatePressed: ACT.INNATE,
	BardSongPressed: ACT.BARDSONG,
	SkillsPressed: ACT.SKILLS, // :1013–1016
});

export function canUseActionButton(pc, btnType, svc = null) {
	// ActionsWindow.py:1405–1432 — the default is -1, and the two arms ask different questions.
	let capability = -1;
	if (isIWD2(svc)) {
		// IWD2 tests the *skills*, because its own GetSkill checks train them (:1408–1414);
		// everyone may search. The port asked for class levels here too, so an untrained IWD2
		// thief showed a live Stealth button and a trained non-thief showed a dead one (LC-F4).
		// Every read is `GemRB.GetPlayerStat`, which in a RULES_3ED game answers `GetSkill` for a
		// skill id (GUIScript.cpp:212–216 — "iwd2 will automatically use the GetSkill checks",
		// :1407) and narrows a bit-31 value (:6150–6154). The raw stat saw only the trained
		// ranks (RV59-1, r2153).
		const skill = (stat) => getPlayerStat(pc, stat, 0, svc?.hasFeature ?? null);
		if (btnType === ACT.STEALTH) {
			capability = skill(IE.IE_STEALTH) + skill(IE.IE_HIDEINSHADOWS);
		} else if (btnType === ACT.THIEVING) {
			capability = skill(IE.IE_LOCKPICKING) + skill(IE.IE_PICKPOCKET);
		} else if (btnType === ACT.SEARCH) {
			capability = 1; // everyone can try to search
		}
	} else if (btnType === ACT.STEALTH) {
		// levels, not skills, so an inactive dual class keeps its buttons (:1417–1425)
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
	// ActionsWindow.py:22–24 — IWD2 merged the portrait and action windows, so every
	// action-bar control there is read as `i + ActionBarControlOffset` (:42, :62,
	// :75–99, :181, :248, :292, :417). The clock (:124) and the EE loot button
	// (:1323) keep their own ids below.
	const barOffset = isIWD2(svc) ? ACTION_BAR_CONTROL_OFFSET : 0;
	const buttons = Array.from({ length: GUIBT_COUNT }, (_, i) => win.getControl(i + barOffset));
	createClockButton(win.getControl(62), svc); // ActionsWindow.py:124 — only packs with a dial
	// BG2EE GUIW control 63 opens the consolidated ground pile
	// (ActionsWindow.py:1322–1325): upstream sets OnPress only — no tooltip and no
	// border — so the earlier port's invented "Quick loot" literal is gone (rule 13;
	// found-issues 10).
	const loot = win.getControl(63);
	if (loot) loot.setAction(ControlAction.Click, () => consolidateLoot(gs));
	// UpdateActionsWindow sets the disabled overlay border and count font (ActionsWindow.py:419–436).
	// :426–430 — only BG2:EE uses NUMBER2 ("for some reason NUMBER doesn't display"); the port
	// used it on every EE (CHU-80).
	const numberFont = getFont(gameProfile(svc).countFont ?? "NUMBER");
	for (const btn of buttons) {
		btn.font = numberFont;
		btn.setText("");
		btn.setTooltip("");
		btn.setBorder(1, isAnyEE(svc) ? DISABLED_SHADE_EE : DISABLED_TINT, false, true);
	}

	const firstSelected = () => game.selected[0] ?? null;
	const setTooltip = (btn, tip) => setViewTooltip(gs, btn, tip);
	const target = (mode, flags) => {
		gc.setTargetMode(mode);
		gc.targetTypes = flags;
		refresh();
	};
	const modal = (state, sound, channel = null) => {
		const pc = firstSelected();
		if (!pc) return Log(LogLevel.WARNING, "GUI", "Action bar: no actor for modal state {}", state);
		// ActionsWindow.py:791–879 all read `GemRB.SetModalState (pc, MS_x)`, i.e. the GUIScript
		// binding (GUIScript.cpp:11132–11148), never `Actor::SetModal` directly: the binding also
		// stores the modal spell name and runs `modalSpellSkillCheck` → `ApplyModal`, so a direct
		// `setModal` left `Modal.Spell` empty and skipped the skill check for Search, Turn Undead,
		// Bard Song, Dance and Stealth (r2208, R20-S5-01). `force` is upstream's `false`
		// (:11937–11939), so pressing the same button again turns the state off (Actor.cpp:6645–6650).
		if (!svc.SetModalState) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"Action bar: no SetModalState binding for modal state {}",
				state,
			);
		}
		svc.SetModalState?.(pc, state);
		// ActionsWindow.py:825 (`GemRB.PlaySound("act_07", CHAN_HITS)`) is the one modal call
		// that names a channel; :792 and :840 pass none (GUIScript.cpp:3716–3791's
		// `playSound(ref, channel, x, y, flags)`), and search/dance play nothing at all.
		if (sound) svc.playSound?.(sound, channel);
		// ActionsWindow.py:801–806/:822–828 — every modal press ends with
		// `SetActionLevel (UAW_STANDARD)` before the redraw, so the bar returns to its first row
		// (the port left it on whatever row the button lived in; LC-F1, r2111).
		setActionLevel(UAW.STANDARD);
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
	const qitem = (action, idx) => {
		// ActionsWindow.py:928–938 — `ActionQItemPressed (action, idx)`: in configure-bar mode
		// the press *assigns* the quick-item slot (`SaveActionButton (ACT_IWDQITEM + idx)`,
		// `:931–933`) instead of using the item. Without this the IWD2 bar's configure row
		// drank the potion and left `QuickSlots[QuickSlotButton]` untouched (QSLOT23-F1).
		if (vars.get("SettingButtons")) {
			saveActionButton(ACT.IWDQITEM + idx);
			return;
		}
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
		// ActionsWindow.py:1231–1233 — `GemRB.ClearActions(i)` for every selected actor, the
		// GUIScript binding (GUIScript.cpp:10797's neighbours, `:3471` here), not `Actor::clearActions`:
		// the binding also honours IF_NOINT and resets the modal state, so a Stop press used to leave
		// Search/Turn Undead running (r2208, R20-S5-10).
		if (!svc.ClearActions)
			Log(LogLevel.WARNING, "GUI", "ActionStopPressed: no ClearActions binding");
		for (const actor of game.selected) svc.ClearActions?.(actor);
		refresh();
	};
	/** EquipMostDamagingMelee / EquipRanged (ActionsWindow.py:726–740) — upstream
	 * hands the string to `GemRB.ExecuteString(text, pc)` (GUIScript.cpp:10613), i.e.
	 * the action queue's own compiler (GameScript.cpp:2002–2026), so the equip law
	 * stays in Actions.cpp:6746–6753 instead of being re-implemented here. */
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

	// SetActionIcon resolves `${rowName}Pressed` (GUIScript.cpp:10562–10569).
	const handlers = {
		StealthPressed: () => modal(Modal.Stealth, "act_07", CHAN_HITS), // ActionsWindow.py:825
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
		QItem1Pressed: () => qitem(ACT.QSLOT1, 0),
		QItem2Pressed: () => qitem(ACT.QSLOT2, 1),
		QItem3Pressed: () => qitem(ACT.QSLOT3, 2),
		QItem4Pressed: () => qitem(ACT.QSLOT4, 3),
		QItem5Pressed: () => qitem(ACT.QSLOT5, 4),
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
		// ActionsWindow.py:768–780 — the song-row chooser (IWD2's configurable songs).
		BardSongRightPressed: () => actionBardSongRightPressed(),
		// ActionsWindow.py:742–746 — the shape row's entry point; :656–660's per-index
		// right-press setters are generated below, as upstream's do.
		ShapeChangePressed: () => actionShapeChangePressed(),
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
		// ActionsWindow.py:861–870 — `GemRB.ApplyEffect(pc, "Reveal:Tracks", 0, 0)`, then back to
		// the standard row. The IWD2 skills row drew the button with no handler (CHU-91).
		WildernessPressed: () => {
			const pc = firstSelected();
			if (pc) applyNamedEffect(pc, "Reveal:Tracks", 0, 0);
			else Log(LogLevel.WARNING, "GUI", "WildernessPressed: no selected actor");
			setActionLevel(UAW.STANDARD);
			refresh();
		},
		// ActionsWindow.py:1013–1029 — the IWD2 skills row and its right-press.
		SkillsPressed: () => actionSkillsPressed(),
		SkillsRightPressed: () => actionSkillsRightPressed(),
	};

	// GenerateButtonActions (ActionsWindow.py:616–634) — upstream execs nine
	// `ActionQShape1..9RightPressed` / `ActionQSong1..9RightPressed` defs that call the
	// base setter with their own index; guibtact.2da names the buttons after those
	// functions (`QSong1`..`QSong9`, ActionsWindow.py:56–58), and SetActionIcon
	// resolves them by name, so a missing key is a dead button.
	for (let i = 0; i < 9; i++) {
		handlers[`QShape${i + 1}RightPressed`] = () => actionQShapeRightPressed(i);
		handlers[`QSong${i + 1}RightPressed`] = () => actionQSongRightPressed(i);
	}
	// The rest of GenerateButtonActions (ActionsWindow.py:616–634): IWD2's nine-wide quick
	// spell/special/shape/song rows (guibtact rows QSpell4..9, QSpec1..9, QSong1..9) had no
	// handler, so those buttons were dead (CHU-79).
	for (let i = 0; i < 9; i++) {
		handlers[`QSpell${i + 1}Pressed`] ??= () => qspell(i); // ActionQSpellPressed (:596–601)
		handlers[`QSpec${i + 1}Pressed`] = () => qspell(i); // :636–637
		handlers[`QShape${i + 1}Pressed`] = () => qspell(i); // :653–654
		// ActionQSongPressed (:662–664) — SelectBardSong, then ActionBardSongPressed.
		handlers[`QSong${i + 1}Pressed`] = () => {
			selectBardSong(i);
			handlers.BardSongPressed();
		};
		// ActionQSpellRightPressed (:603–611) — IWD2 configures the bar instead.
		const qspellRight = handlers[`QSpell${i + 1}RightPressed`];
		handlers[`QSpell${i + 1}RightPressed`] = () =>
			isIWD2(svc) ? startBarConfiguration() : qspellRight ? qspellRight() : assignQuickSpell(i);
		// ActionQSpecRightPressed (:639–646).
		handlers[`QSpec${i + 1}RightPressed`] = () => {
			if (isIWD2(svc)) return startBarConfiguration();
			vars.set("QSpell", i);
			setTopIndex(0);
			setActionLevel(UAW.INNATES);
			refresh();
		};
	}
	// ActionQWeaponRightPressed (:569–575) — IWD2 shows the weapon-set row instead.
	for (let i = 0; i < 4; i++) {
		const direct = handlers[`QWeapon${i + 1}RightPressed`];
		handlers[`QWeapon${i + 1}RightPressed`] = () => {
			if (!isIWD2(svc)) return direct();
			setActionLevel(UAW.WEAPONSETS);
			refresh();
		};
	}
	// ActionQItemRightPressed (:960–972) — IWD2 picks an ability only in configuration mode.
	for (let i = 0; i < 5; i++) {
		const pick = handlers[`QItem${i + 1}RightPressed`];
		handlers[`QItem${i + 1}RightPressed`] = () =>
			isIWD2(svc) && !vars.get("SettingButtons") ? startBarConfiguration() : pick();
	}
	// :811–877, :1252–1255 — a skill's right-press configures the bar outside the skills row.
	for (const name of ["Search", "Stealth", "Taming", "Wilderness", "Thieving"]) {
		handlers[`${name}RightPressed`] = () => {
			if ((vars.get("ActionLevel") ?? UAW.STANDARD) !== UAW.SKILLS) startBarConfiguration();
		};
	}
	handlers.UseItemRightPressed = () => startBarConfiguration(); // :894–896
	// ActionCastRightPressed (:919–926).
	handlers.CastRightPressed = () => {
		if (vars.get("SettingButtons")) {
			setActionLevel(UAW.SPELLS);
			refresh();
			return;
		}
		startBarConfiguration();
	};
	// ActionInnateRightPressed (:1002–1011).
	handlers.InnateRightPressed = () => {
		if ((vars.get("ActionLevel") ?? UAW.STANDARD) === UAW.STANDARD) return startBarConfiguration();
		vars.set("QSpell", null);
		setTopIndex(0);
		setActionLevel(UAW.INNATES); // refresh picks the game's innate books (:477–478)
		refresh();
	};
	handlers.ClearPressed = () => saveActionButton(ACT.NONE); // :1216–1218
	// ActionRestorePressed (:1220–1225) — SetupQuickSlot(pc, -1, 0) restores the class bar.
	handlers.RestorePressed = () => {
		const pc = firstSelected();
		if (pc) setupQuickSlot(gs, pc, -1, 0);
		else Log(LogLevel.WARNING, "GUI", "ActionRestorePressed: no selected actor");
		setActionLevel(UAW.STANDARD);
		refresh();
	};
	// TypeSpellPressed / TypeSpellRightPressed (:1034–1058), generated per book (:1060–1072).
	const typeSpellShow = (bookType) => {
		setTopIndex(0);
		vars.set("Type", 1 << bookType);
		setActionLevel(UAW.BOOK);
		refresh();
	};
	for (const [name, bookType] of [
		["Bard", IE_IWD2_SPELL_BARD],
		["Cleric", IE_IWD2_SPELL_CLERIC],
		["Druid", IE_IWD2_SPELL_DRUID],
		["Paladin", IE_IWD2_SPELL_PALADIN],
		["Ranger", IE_IWD2_SPELL_RANGER],
		["Sorcerer", IE_IWD2_SPELL_SORCERER],
		["Wizard", IE_IWD2_SPELL_WIZARD],
		["Domain", IE_IWD2_SPELL_DOMAIN],
		["WildShapes", IE_IWD2_SPELL_SHAPE],
	]) {
		handlers[`${name}SpellPressed`] = () => {
			if (vars.get("SettingButtons")) {
				saveActionButton(bookType <= IE_IWD2_SPELL_DOMAIN ? bookType + ACT.BARD : ACT.INNATE);
				return;
			}
			typeSpellShow(bookType);
		};
		handlers[`${name}SpellRightPressed`] = () =>
			vars.get("SettingButtons") ? typeSpellShow(bookType) : startBarConfiguration();
	}

	/** SaveActionButton (ActionsWindow.py:376–382) — configure-bar mode: assign the
	 * pressed action to the quick-slot button being set up, then leave the row. */
	function saveActionButton(actionIdx) {
		const pc = firstSelected();
		if (pc) setupQuickSlot(gs, pc, vars.get("QuickSlotButton") ?? 0, actionIdx);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** StartBarConfiguration (ActionsWindow.py:911–917) — every right-press that has
	 * nothing of its own to configure falls through to here, and here refuses
	 * everywhere but IWD2 (`if not GameCheck.IsIWD2(): return # oops`). */
	function startBarConfiguration() {
		if (!isIWD2(svc)) return false; // :912–913 — the "oops"
		setActionLevel(UAW.CONFIGUREBAR);
		refresh();
		return true;
	}

	/** ActionQShapeRightPressed (ActionsWindow.py:656–660) — pick which shape goes in
	 * the quickspell slot being configured. No ActionLevel guard upstream. */
	function actionQShapeRightPressed(which) {
		vars.set("QSpell", which);
		setTopIndex(0);
		setActionLevel(UAW.QSHAPES);
		refresh();
	}

	/** ActionQSongRightPressed (ActionsWindow.py:666–675) — upstream re-picks a song
	 * only from *inside* the song row; anywhere else the press starts the bar
	 * configuration instead (so on BG2/BG1 this handler does nothing at all). */
	function actionQSongRightPressed(which) {
		if ((vars.get("ActionLevel") ?? UAW.STANDARD) !== UAW.QSONGS) return startBarConfiguration(); // :667–669
		vars.set("QSpell", which);
		setTopIndex(0);
		setActionLevel(UAW.QSONGS);
		refresh();
		return true;
	}

	/** ActionShapeChangePressed (ActionsWindow.py:742–746) — the ShapeChange button
	 * opens the shape row (`ActionQShapePressed` is `ActionQSpellPressed`). */
	function actionShapeChangePressed() {
		setActionLevel(UAW.QSHAPES);
		setTopIndex(0);
		refresh();
	}

	/** SelectBardSong (ActionsWindow.py:748–765) — `which` is the button's encoded
	 * `SpellIndex` (`index + 1000 * (1 << BookType)`, Spellbook.py:59/88), so the
	 * modulo takes the index back out; the two song book indices differ per game
	 * (IWD2's own `IE_IWD2_SPELL_SONG` 9, IWD1's BG-style `IE_SPELL_TYPE_SONG` 3). */
	function selectBardSong(which) {
		const songType = isIWD1(svc) ? IE_SPELL_TYPE_SONG : IE_IWD2_SPELL_SONG; // :762–765
		const idx = which % ((1 << songType) * 100); // :768
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "SelectBardSong: no selected actor for {}", which);
			return false;
		}
		if (vars.get("SettingButtons")) {
			saveActionButton(ACT.IWDQSONG + idx); // :770
			// :772 — `GemRB.SetupQuickSpell (pc, idx, idx, 1 << songType)`: also update
			// PCStats->QuickSpells, which SaveActionButton alone does not.
			setupQuickSpell(gs, pc, idx, idx, 1 << songType);
			return true;
		}
		const songs = getKnownSpells(pc, songType, svc); // :775
		const qsong = songs[idx]?.SpellResRef;
		if (!qsong) {
			Log(LogLevel.ERROR, "GUI", "SelectBardSong: song {} of {} not known", idx, songType);
			return false;
		}
		// :779 — `GemRB.ApplyEffect (pc, 'ChangeBardSong', 0, idx, qsong, "", "", "", 1)`:
		// FX_DURATION_INSTANT_PERMANENT (1) because "the effect needs to be set each tick"
		// (:777–778 are that comment).
		// applyNamedEffect is this port's ApplyEffect body (GUIScript.cpp:11810–11845) and
		// does not take the timing word yet, so it applies the binding's own default (9,
		// INSTANT_PERMANENT_AFTER_BONUSES, :11812); both are permanent and live, the
		// difference is which pass reads the effect. Recorded as a deviation for the
		// coordinator (GUIScript.js:332 needs the timing parameter).
		applyNamedEffect(pc, "ChangeBardSong", 0, idx, qsong);
		return true;
	}

	/** ActionBardSongRightPressed (ActionsWindow.py:768–780) — the row chooser: with
	 * the bar in configuration mode and more than one song known, show the song row;
	 * otherwise start the configuration. Python's `and` short-circuits, so the song
	 * list is only built in configuration mode. */
	function actionBardSongRightPressed() {
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "ActionBardSongRightPressed: no selected actor");
			return false;
		}
		if (vars.get("SettingButtons") && getKnownSpells(pc, IE_IWD2_SPELL_SONG, svc).length > 1) {
			setActionLevel(UAW.QSONGS); // :773–776
			setTopIndex(0);
			refresh();
			return true;
		}
		return startBarConfiguration(); // :778
	}

	/** ActionSkillsPressed (ActionsWindow.py:1013–1021) — the skills row; the
	 * `SettingButtons` half is the shared SaveActionButton wrap (ACT_SKILLS). */
	function actionSkillsPressed() {
		setTopIndex(0); // :1018
		setActionLevel(UAW.SKILLS);
		refresh();
	}

	/** ActionSkillsRightPressed (ActionsWindow.py:1023–1029). */
	function actionSkillsRightPressed() {
		if (vars.get("SettingButtons")) {
			setActionLevel(UAW.SKILLS); // :1025–1027
			refresh();
			return true;
		}
		return startBarConfiguration();
	}

	// ActionsWindow.py checks GetVar("SettingButtons") inside each configurable
	// Action*Pressed and saves the action instead of performing it (:756–1000).
	// Central wrap of the handlers map keeps the port's dispatch table intact.
	const savedActionByHandler = CONFIGURABLE_ACTION_HANDLERS;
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

	/** SetQSlotBtn (ActionsWindow.py:1382–1403). `action` decides the IWD2 configure-row
	 * answer: `ACT_IWDQITEM` renders disabled when the assignment is empty or its item is
	 * gone (`:1399–1402`), where the port answered UNPRESSED for both (QSLOT23-F2). */
	function setQSlotBtn(btn, pc, tmp, i, action) {
		setBAM(gs, btn, "stonitem", 0, 0);
		if (!pc.PCStats) return ButtonState.DISABLED;
		const slot = pc.PCStats.QuickItemSlots[tmp];
		if (slot !== 0xffff) {
			const item = pc.inventory.getSlotItem(slot);
			if (!item && action === ACT.IWDQITEM) return ButtonState.DISABLED; // :1399–1400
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
		} else if (action === ACT.IWDQITEM) {
			return ButtonState.DISABLED; // :1401–1402 — the empty quick-item slot
		}
		return ButtonState.UNPRESSED;
	}

	/** SetWeaponButton (ActionsWindow.py:1581–1638). fistDrawn is per-refresh. */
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
		// GemRB.GetSlotItem's dict, not the stored item: only the dict has `LauncherSlot`, so without
		// it a bow was missing under the drawn arrows and IWD2's off hand stayed empty (OFFHAND-1).
		const item = getSlotItem(gs, pc, slot, true);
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
			setItemText(btn, item[`Usages${pc.PCStats.QuickWeaponHeaders[weaponNumber]}`], true);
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

	/** SetupActionButton (ActionsWindow.py:1327–1567). */
	function setupActionButton(pc, action, btn, i, invInfo, fistDrawnIn) {
		let fistDrawn = fistDrawnIn;
		let state = ButtonState.UNPRESSED;
		const modalState = pc.Modal.State;
		// The books of IWD2 are types of their own, and its castable ones are all the bits below INNATE;
		// with BG2's two, its sorcerers and wizards had a dead Cast button (IWD2BOOK-1).
		const iwd2 = isIWD2(svc);
		if (action === ACT.INNATE) {
			const spellType = iwd2
				? (1 << IE_IWD2_SPELL_INNATE) | (1 << IE_IWD2_SPELL_SHAPE)
				: 1 << IE_SPELL_TYPE_INNATE; // :1447–1450
			// GUICommon.GetClassRowName (GUICommon.py:342–356): clerics/thieves keep turning
			const clastext = gs.gameData.loadTable("clastext");
			const classRow = clastext?.findTableValue("CLASSID", pc.getStat(IE.IE_CLASS)) ?? -1;
			const extraTurning =
				!iwd2 && classRow >= 0 && clastext.getRowName(classRow) === "CLERIC_THIEF";
			if (!pc.spellbook?.getSpellInfoSize(spellType) && !extraTurning) state = ButtonState.DISABLED;
		} else if (action === ACT.CAST) {
			const spellType = (1 << (iwd2 ? IE_IWD2_SPELL_INNATE : IE_SPELL_TYPE_INNATE)) - 1; // :1457–1460
			if (!pc.spellbook?.getSpellInfoSize(spellType) || !hasAnyActiveCasterLevel(pc)) {
				state = ButtonState.DISABLED;
			}
		} else if (action >= ACT.BARD && action <= ACT.DOMAIN) {
			// :1465–1477 — BARD … WIZARD, DOMAIN; the bg engine only has the cleric or wizard switch
			const oldType = action === ACT.WIZARD ? IE_SPELL_TYPE_WIZARD : IE_SPELL_TYPE_PRIEST;
			const spellType = 1 << (iwd2 ? action - ACT.BARD : oldType);
			if (!pc.spellbook?.getSpellInfoSize(spellType)) state = ButtonState.DISABLED;
		} else if (action === ACT.WILDSHAPE || action === ACT.SHAPE) {
			// :1478–1486 — no separate shapes in the old spellbook
			const spellType = iwd2 ? 1 << IE_IWD2_SPELL_SHAPE : 0;
			if (!pc.spellbook?.getSpellInfoSize(spellType)) state = ButtonState.DISABLED;
		} else if (action === ACT.NONE) {
			// :1487–1489 — EmptiedButtonRightPress: an empty slot's right-press starts the
			// IWD2 bar configuration (a no-op elsewhere, StartBarConfiguration's "oops").
			btn.setAction(ControlAction.RightClick, () => startBarConfiguration());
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
			if (!canUseActionButton(pc, action, svc)) state = ButtonState.DISABLED;
			else if (modalState === Modal.Stealth) state = ButtonState.SELECTED;
		} else if (action === ACT.SEARCH) {
			if (!canUseActionButton(pc, action, svc)) state = ButtonState.DISABLED;
			else if (modalState === Modal.DetectTraps) state = ButtonState.SELECTED;
		} else if (action === ACT.THIEVING) {
			// ActionsWindow.py:1514–1517 — only the disabled check; no Pick-mode SELECTED.
			if (!canUseActionButton(pc, action, svc)) state = ButtonState.DISABLED;
		} else if (action === ACT.DANCE) {
			if (modalState === Modal.ShamanDance) state = ButtonState.SELECTED;
		} else if (action === ACT.TAMING) {
			// :1522 — `GemRB.GetPlayerStat (pc, IE_ANIMALS) <= 0`: the skill, signed (RV59-1)
			if (getPlayerStat(pc, IE.IE_ANIMALS, 0, svc.hasFeature ?? null) <= 0)
				state = ButtonState.DISABLED;
		} else if (action >= ACT.WEAPON1 && action <= ACT.WEAPON4) {
			// :1520–1524 — IWD2 shows the selected weapon set instead, unless the magic slot is
			// in use (CHU-77).
			let realAction = action;
			const qws = pc.PCStats?.QuickWeaponSlots;
			if (isIWD2(svc) && qws?.includes(invInfo.UsedSlot))
				realAction = ACT.WEAPON1 + qws.indexOf(invInfo.UsedSlot);
			const res = setWeaponButton(btn, realAction, pc, invInfo, fistDrawn);
			state = res.state;
			fistDrawn = res.fistDrawn;
		} else if (action === ACT.OFFHAND) {
			// :1525–1526 "only used in iwd2"; SetOffHandButton was ported but never reached.
			state = setOffHandButton(
				btn,
				pc,
				pc.PCStats,
				invInfo.MagicSlot,
				invInfo.UsedSlot,
				invInfo.FistSlot,
			);
		} else if (action >= ACT.IWDQSPELL && action <= ACT.IWDQSPELL + 9) {
			// :1527–1538 — IWD2's ten-wide quick spell, song and special-ability rows.
			setBAM(gs, btn, "stonspel", 0, 0);
			state = setQSpellBtn(btn, pc, action - ACT.IWDQSPELL, i);
		} else if (action >= ACT.IWDQSONG && action <= ACT.IWDQSONG + 9) {
			setBAM(gs, btn, "stonsong", 0, 0);
			state = setQSpellBtn(btn, pc, action - ACT.IWDQSONG, i);
		} else if (action >= ACT.IWDQSPEC && action <= ACT.IWDQSPEC + 9) {
			setBAM(gs, btn, "stonspec", 0, 0);
			state = setQSpellBtn(btn, pc, action - ACT.IWDQSPEC, i);
		} else if (action >= ACT.QSPELL1 && action <= ACT.QSPELL3) {
			setBAM(gs, btn, "stonspel", 0, 0);
			state = setQSpellBtn(btn, pc, action - ACT.QSPELL1, i);
		} else if (action >= ACT.IWDQITEM && action <= ACT.IWDQITEM + 9) {
			state = setQSlotBtn(btn, pc, action - ACT.IWDQITEM, i, action); // :1543–1545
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
			state = setQSlotBtn(btn, pc, tmp, i, action);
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
			applyActionButtonState(gs, btn, state);
			// ActionsWindow.py:1315–1317 — border 1 is written only for actions below
			// ACT_IWDQSPELL (so the IWD2 custom actions 50/60/70/80 keep their own
			// artwork) and never for the quick-spell slots (SetQSpellBtn owns those).
			if (action < ACT.IWDQSPELL && !(action >= ACT.QSPELL1 && action <= ACT.QSPELL3))
				btn.enableBorder(1, state === ButtonState.DISABLED);
			if (state === ButtonState.DISABLED) shadeDisabledButton(svc, btn);
		}
		if (summons) {
			// UAW_BG2SUMMONS (ActionsWindow.py:487–503): group attack, no second
			// weapon, quick spell slots disabled.
			setActionIcon(gs, buttons[1], ACT.ATTACK, 2, handlers);
			setActionIcon(gs, buttons[2], -1, 3, handlers);
			for (let i = 0; i < 3; i++) {
				setActionIcon(gs, buttons[3 + i], ACT.QSPELL1 + i, 4 + i, handlers);
				buttons[3 + i].setState(ButtonState.DISABLED);
				shadeDisabledButton(svc, buttons[3 + i]);
			}
		}
	}

	/** SetOffHandButton (ActionsWindow.py:1641–1669). */
	function setOffHandButton(btn, pc, pcStats, magicSlot, usedSlot, fistSlot) {
		const offhandSlot = magicSlot == null ? usedSlot + 1 : magicSlot;
		const item = getSlotItem(gs, pc, offhandSlot, true); // :1647
		let state = ButtonState.LOCKED;
		if (item && usedSlot !== fistSlot && item.LauncherSlot === 0) {
			setItemIcon(gs, btn, item.ItemResRef, 4, item.Flags & IE_INV_ITEM.IDENTIFIED ? 2 : 1, 2);
			if (pcStats && pcStats.QuickWeaponSlots.includes(offhandSlot)) {
				const qwIdx = pcStats.QuickWeaponSlots.indexOf(offhandSlot);
				setItemText(btn, item[`Usages${pcStats.QuickWeaponHeaders[qwIdx]}`], true);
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

	/** SelectWeaponSet (ActionsWindow.py:299–301). */
	function selectWeaponSet(setIdx) {
		setActionLevel(UAW.STANDARD);
		const pc = firstSelected();
		if (pc) actionQWeaponPressed(svc, pc, setIdx, false); // :301 (reset = False)
		refresh();
	}

	/** SelectWeaponSetAbility (ActionsWindow.py:304–309) — right-press on a set:
	 * open the weapon ability row for the set's (possibly launcher) slot. */
	function selectWeaponSetAbility(slot, fistSlot, pc) {
		let effective = slot; // local: parameters stay readonly (biome noParameterAssign)
		const item = getSlotItem(gs, pc, slot, true); // :305 — the set's slot is a slot already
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

	// skillbar (ActionsWindow.py:359) — the IWD2 skills row's fixed buttons.
	const skillbar = [
		ACT.STEALTH,
		ACT.SEARCH,
		ACT.THIEVING,
		ACT.WILDERNESS,
		ACT.TAMING,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
	];

	/** SetupSkillSelection (ActionsWindow.py:360–372) — UAW_SKILLS is SetupControls over the
	 * fixed `skillbar`, so stealth/search/thieving/taming keep their own handlers. */
	function setupSkillSelection(pc) {
		setupControls(pc, false, skillbar);
	}

	/** SetupBookSelection (ActionsWindow.py:266–300) — the IWD2 UAW_SPELLS row: one button per
	 * book that still has a memorized spell, or straight to the spell list when there is no
	 * choice to make. Returns "direct" when it switched the level itself.
	 *
	 * Upstream's `SetActionIcon (globals(), ACT_BARD + usableBooks[i])` passes no function, and
	 * ActionsWindow.py defines no `Action*SpellPressed` for those books at all — the book
	 * buttons are inert in GemRB today. The port draws the same icons and names the gap once
	 * (rule 12) instead of inventing a handler upstream does not have. */
	function setupBookSelection(pc) {
		const usableBooks = [];
		// :272 — `for i in range (IE_IWD2_SPELL_SONG)`: songs (9) and shapes (10) are not books
		for (let i = 0; i < IE_IWD2_SPELL_SONG; i++) {
			// :273–275 — the innate book's memorized spells live under the shape stat (8 vs 10)
			const bookClass = i === IE_IWD2_SPELL_INNATE ? IE_IWD2_SPELL_SHAPE : i;
			let enabled = false;
			// :278–280 — "booktypes up to and including domain + shapes"
			if (i <= IE_IWD2_SPELL_DOMAIN + 1) {
				enabled = getUsableMemorizedSpells(gs, pc, bookClass).length > 0;
			}
			if (enabled) usableBooks.push(i);
		}
		// :286–289 — one book, or only cleric+domain: skip the chooser
		if (
			usableBooks.length === 1 ||
			(usableBooks.length === 2 && usableBooks.includes(IE_IWD2_SPELL_CLERIC))
		) {
			setActionLevel(UAW.SPELLS_DIRECT);
			return "direct";
		}
		for (let i = 0; i < GUIBT_COUNT; i++) {
			if (i >= usableBooks.length) {
				setActionIcon(gs, buttons[i], -1, 0, handlers); // :295–297
				continue;
			}
			setActionIcon(gs, buttons[i], ACT.BARD + usableBooks[i], 0, handlers); // :296
		}
		Log(
			LogLevel.DEBUG,
			"GUI",
			"Action bar: IWD2 spell books {} drawn without press handlers (ActionsWindow.py:296 has none)",
			usableBooks,
		);
		return true;
	}

	/** SetupModalFeats (Spellbook.py:404–446) — the Expertise/Power-Attack level picker
	 * (UAW_MODALFEATS). One button to switch the feat off plus five levels, capped by the
	 * actor's base attack bonus because the stat cannot go below zero. */
	function setupModalFeats(pc) {
		// :408–412 — which feat are we dealing with? `ModalFeatStat` is EXTRASETTINGS + index.
		const featStat = vars.get("ModalFeatStat") ?? 0;
		// :411 — `GemRB.LoadTable("mdfeats", False, True)`; a missing table is fatal upstream
		const table = svc.LoadTable?.("mdfeats") ?? gs.gameData.loadTable("mdfeats", true);
		const spellName = tableGetValue(table, featStat - EXTRASETTINGS, 0, GTV.STR);
		const spell = gs.gameData.getSpell(spellName, true);
		if (!spell) {
			Log(
				LogLevel.ERROR,
				"GUI",
				"Action bar: modal feat {} (mdfeats {}) has no spell",
				featStat,
				spellName,
			);
			return false;
		}
		// :416–420 — the maximum level depends on the base attack bonus, read through
		// GemRB.GetCombatDetails (GUIScript.cpp:12109–12199), the name GUIREC also uses.
		// The binding is a facade member (as GUIREC reads it); the live `gs` has none, so the
		// port's `gs.GetCombatDetails?.()` capped every picker at level 0 (CHU-90).
		const dets = svc.GetCombatDetails?.(pc, 0);
		const maxLevel = dets?.ToHitStats ? Math.min(5, dets.ToHitStats.Base) : 0;
		for (let i = 0; i < GUIBT_COUNT; i++) {
			const btn = buttons[i];
			btn.setAction(ControlAction.RightClick, null); // :422
			btn.setAction(ControlAction.ShiftClick, null); // :423
			btn.setText("");
			// :424 — SetVarAssoc("ModalFeat", i): the port's closure carries the index.
			if (i > maxLevel) {
				btn.setState(ButtonState.DISABLED); // :428–429
				btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				continue;
			}
			setSpellIcon(gs, btn, spellName, 1); // :432
			btn.setFlags(
				ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
				BitOp.SET,
			);
			// :433 — `GUICommon.SetButtonAnchor (Button)`: the ANCHOR flag plus the
			// per-game inset (GUICommon.py:813–817). Every other icon row of the port's
			// bar gets it; the feat buttons were the ones drawn without it (W19-S6-04).
			setButtonAnchor(svc, btn);
			// :435 — GetString(SpellName) + GetString(39831 + i)
			const suffix = gs.getString?.(39831 + i) ?? "";
			btn.setTooltip(`${gs.getString?.(spell.SpellName) ?? ""}${suffix}`);
			btn.setAction(ControlAction.Click, () => selectModalFeat(featStat, i));
			if (i > 0) btn.setText(String(i)); // :438
			// :439–441 — `GemRB.GetPlayerStat (actor, featStat)`: `featStat` is an
			// EXTRASETTINGS id, which GetPlayerStat reads out of PCStats->ExtraSettings
			// (GUIScript.cpp:201–221) — not out of the stat array.
			if (i > 0 && getPlayerStat(pc, featStat, 0, svc.hasFeature ?? null) === i)
				btn.setState(ButtonState.SELECTED);
			else btn.setState(ButtonState.UNPRESSED);
		}
		return true;
	}

	/** SelectModalFeat (Spellbook.py:448–461) — write the chosen level and go back to the
	 * standard row. The value is the button's index: 0 disables the feat. */
	function selectModalFeat(featStat, featLevel) {
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "Action bar: SelectModalFeat with no selected actor");
			return false;
		}
		// :455 — `GemRB.SetPlayerStat (actor, featStat, featLevel)`: same EXTRASETTINGS
		// arm (GUIScript.cpp:223–256), so the feat level lands in PCStats->ExtraSettings.
		setCreatureStat(pc, featStat, featLevel, true, svc.hasFeature ?? null);
		setActionLevel(UAW.STANDARD);
		refresh();
		return true;
	}

	/** HandleModalFeatButton (Spellbook.py:363–401) — the innates row's decoration for a
	 * feat that is a level picker. It replaces the button's press handler and, for
	 * Expertise/Power-Attack, publishes `ModalFeatStat` (the only writer of the variable
	 * SetupModalFeats reads) and points the press at the level row. `encoded` is the
	 * button's own `Spell` value — upstream's press handler is the module-level
	 * `ActionsWindow.SpellPressed ()`, which reads that script variable. */
	function handleModalFeatButton(btn, pc, modalFeat, spellRef, encoded) {
		btn.setText(""); // :364
		btn.setAction(ControlAction.RightClick, null); // :365 — OnRightPress (None)
		btn.setAction(ControlAction.ShiftClick, null); // :366 — OnShiftPress (None)

		const featStat = modalFeat | EXTRASETTINGS; // :368
		const readFeat = () => getPlayerStat(pc, featStat, 0, svc.hasFeature ?? null);
		// :369–377 — the toggle. A set feat goes back to 0; otherwise only the un-levelled
		// feats (`featStat not in [IE_EXPERTISE, IE_POWERATTACK]`, ie_stats.py:367–368)
		// switch on and cast themselves through SpellPressed — the other two are replaced
		// by onPress2 below.
		btn.setAction(ControlAction.Click, () => {
			if (readFeat()) {
				setCreatureStat(pc, featStat, 0, true, svc.hasFeature ?? null); // :367–368
			} else if (
				featStat !== EXTRASETTINGS + ModalFeat.EXPERTISE &&
				featStat !== EXTRASETTINGS + ModalFeat.POWERATTACK
			) {
				setCreatureStat(pc, featStat, 1, true, svc.hasFeature ?? null); // :369–370
			}
			// :372–373 — SpellPressed runs after either arm, switching off included; the
			// expertise/power-attack press is replaced by onPress2 below (:396–397).
			return spellPressed(pc, encoded);
		});

		// :376–381 — a levelled feat shows as selected, plus its level as the text.
		const featLevel = readFeat();
		btn.setState(featLevel ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		const spell = gs.gameData.getSpell(spellRef, true); // :382 — GemRB.GetSpell (spellRef, True)
		if (featLevel > 1) {
			btn.setText(String(featLevel));
			btn.setTooltip(
				`${gs.getString?.(spell?.SpellName) ?? ""}${gs.getString?.(39831 + featLevel) ?? ""}`,
			);
		} else {
			btn.setTooltip(gs.getString?.(spell?.SpellName) ?? "");
		}

		// :389–397 — expertise and power attack have levels (0 to disable, 1–5 for the
		// amount), so their press opens the picker instead of toggling the feat, and the
		// picker learns which stat it is configuring from `ModalFeatStat`.
		if (
			featStat === EXTRASETTINGS + ModalFeat.EXPERTISE ||
			featStat === EXTRASETTINGS + ModalFeat.POWERATTACK
		) {
			vars.set("ModalFeatStat", featStat);
			btn.setAction(ControlAction.Click, () => {
				setActionLevel(UAW.MODALFEATS); // :391–397 onPress2
				refresh();
			});
		}
	}

	/** GroupControls (ActionsWindow.py:72–125) — talk/attack/stop + formations. */
	function groupControls() {
		// :76–79 — BG2/BG2:EE lead with Talk; every other game (BG:EE, IWD2 …) with Defend. The
		// port drew Talk everywhere (CHU-80).
		setActionIcon(gs, buttons[0], isBG2OrEE(svc) ? ACT.TALK : ACT.DEFEND, 1, handlers);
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
			// :103–104 — BG1/IWD1/IWD2 keep their selected frame at 24 (CHU-80).
			const offsetSelected = isIWD1(svc) || isIWD2(svc);
			setSprites(gs, btn, "GUIBTBUT", 0, 0, 1, offsetSelected ? 24 : 2, 3);
			setBAM(gs, btn, `FORM${idx.toString(16)}`, 0, 0); // ActionsWindow.py:105 uses %x.
			btn.value = i;
			btn.setAction(ControlAction.Click, () => {
				game.whichFormation = btn.value; // GameSetFormation (GUIScript.cpp:4991–4993)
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

	/** EmptyControls (ActionsWindow.py:29–42). */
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
	 * handlers (:688–690, :719–720) and read back by UpdateActionsWindow (:456).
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
		// ActionsWindow.py's `SetActionLevel`: entering the standard level also clears
		// `SettingButtons` and resets the row (the module export in this file already does the
		// first half; this closure — the one the bar itself calls — dropped it; LC-F2, r2111).
		vars.set("SettingButtons", 0);
		setTopIndex(0);
		qSpellSlot = null;
		abilitySlot = 0xffff;
	}

	/** GetSpelldataIndex (GUIScript.cpp:8454–8467): the spell's index in the
	 * type-filtered spellinfo list, which getSpellInfo(type, index) reads back. */
	/** The canonical list's keys → the action bar's local shape. `GetUsableMemorizedSpells`
	 * (Spellbook.py:32–76) is the port's single implementation, in `Spellbook.js`; the Python
	 * dict is the same data under its own names, so the painter reads it through this map
	 * instead of keeping a second spell-list law (found-issues FM-1, closed r2122). */
	function toActionBarSpell(spell) {
		return {
			resref: spell.SpellResRef,
			name: spell.SpellName,
			memoCount: spell.MemoCount,
			// :310 — `SpellIndex` already carries `index + 1000 * (1 << BookType)`, which is
			// exactly the value `SpellPressed` decodes (`ActionsWindow.py:1143–1145`).
			encoded: spell.SpellIndex,
			type: Math.floor(spell.SpellIndex / 1000),
			index: spell.SpellIndex % 1000,
			spellType: spell.SpellType,
			// 0-based: `spellShiftPressed` asks for `spellLevel + 1` and the canonical
			// `SpellLevel` is the 1-based SPL header value (Spellbook.py:314 comment).
			spellLevel: spell.SpellLevel - 1,
			bookType: spell.BookType,
			nonHostile: spell.NonHostile,
			spellSchool: spell.SpellSchool,
			flags: spell.HeaderFlags,
		};
	}

	/** SortUsableSpells (Spellbook.py:172–188) via spldisp.2da. BG2's USE_ROW resolves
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

	/** SetupItemAbilities (ActionsWindow.py:152–263) — the item ability-header core.
	 * Ranged ammo choices precede headers. A single choice returns to standard. */
	function setupItemAbilities(pc, slot, only) {
		const slotItem = pc.inventory.getSlotItem(slot);
		// ActionsWindow.py:159–161 — GemRB.GetItem's dict: Tooltips/Locations per header,
		// the reference freed (GUIScript.cpp:9219, INV-36).
		const item = slotItem && getItemDict(gs, slotItem.ItemResRef);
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
		const headers = item.Locations.map((Location, i) => ({ Location, Tooltip: item.Tooltips[i] }));
		const itemtype = gs.gameData.loadTable("itemtype");
		// EE's itemtype.2da uses numeric row names, so fall back to the stable IE type IDs.
		const rowIdx = (n, id) => {
			const i = itemtype?.getRowIndex(n);
			return i != null && i >= 0 ? i : id;
		};
		// ranged weapons list their quiver ammo first (SetupItemAbilities:212–258)
		let ammotype = 0;
		if (item.Type === rowIdx("BOW", 15)) ammotype = rowIdx("ARROW", 5);
		else if (item.Type === rowIdx("XBOW", 27)) ammotype = rowIdx("BOLT", 31);
		else if (item.Type === rowIdx("SLING", 18)) ammotype = rowIdx("BULLET", 14);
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
				const ammoData = getItemDict(gs, ammoItem.ItemResRef); // :186
				if (!ammoData || ammoData.Type !== ammotype) continue;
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
				const tip = ammoData.Tooltips[0];
				// :198 `if Tips[0] != -1` — the strref is unsigned in the header
				if (tip != null && (tip | 0) !== -1) btn.setTooltip(svc.getString?.(tip) ?? "");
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
			if (tip != null && (tip | 0) !== -1)
				btn.setTooltip(`F${hdr} - ${svc.getString?.(tip) ?? ""}`);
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
	function spellPressed(pc, encoded) {
		// ActionsWindow.py:1142–1144 — `Type = Spell // 1000` then `Spell = Spell % 1000`:
		// the GUI variable carries the book-type *bit* in the thousands, so a spellbook with
		// gaps cannot cast the wrong index (FM-1).
		const type = Math.floor(encoded / 1000);
		const index = encoded % 1000;
		// ActionsWindow.py:1137–1140 — a song is not a spell: the song arm runs **before**
		// any decoding and turns the button into SelectBardSong + the battlesong toggle.
		// Without it an IWD1/IWD2 song button reached SpellCast(pc, 512, i).
		if (type === 1 << IE_IWD2_SPELL_SONG || (type === 1 << IE_SPELL_TYPE_SONG && !isIWD2(svc))) {
			selectBardSong(encoded);
			handlers.BardSongPressed(); // ActionBardSongPressed ()
			return true;
		}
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
			// uses GetEquipmentInfo's own range (GUIScript.cpp:10665–10667).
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
	 * so the closure carries the spell. IWD2 shows the book's own info page (:1193–1199)
	 * with a faked `ActionBar` button carrying the resref. */
	function spellRightPressed(spell) {
		if (isIWD2(svc)) {
			// :1192–1196 — `btn = lambda: None; btn.VarName = "ActionBar"; btn.SpellRef = spellRef`
			openSpellBookSpellInfoWindow(svc, {
				varName: "ActionBar",
				spellRef: spell?.resref ?? null,
			});
			return true;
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
	 * (GUIScript.cpp:11167–11188) before casting it. */
	function spellShiftPressed(pc, spell) {
		const tables = getCommonTables();
		const classRow = getClassRowName(pc, -1, tables);
		const sponCastName = tables?.ClassSkills?.queryField(classRow, "SPONCAST");
		if (!sponCastName || sponCastName === "*") {
			// :1088–1092 — no spontaneous casting for this class: as if nothing happened
			return spellPressed(pc, spell.encoded);
		}
		const sponCast = gs.gameData.loadTable(sponCastName, true);
		if (!sponCast) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"SpellShiftPressed: skipping, non-existent spontaneous casting table used! ResRef: {}",
				sponCastName,
			);
			return spellPressed(pc, spell.encoded);
		}
		// :1093–1097 — the alignment's column: evil is the harm one
		const cureOrHarm = pc.getStat(IE.IE_ALIGNMENT) % 16 === 3 ? 1 : 0;
		const level = spell.spellLevel + 1; // Spell['SpellLevel'] is 1-based in the spellinfo row
		const replacement = String(sponCast.queryField(level - 1, cureOrHarm) ?? "").toUpperCase();
		if (replacement && replacement !== spell.resref.toUpperCase()) {
			// `PrepareSpontaneousCast` takes the book-type *index* and shifts it itself
			// (GUIScript.cpp:11167–11191: `1 << type`); Python passed `Spell['BookType']`, which
			// ActionsWindow.py:1670–1671 set from UnshiftBookType(Type). The row's `type` is
			// already the mask for spellPressed, so hand this call the index (wave-14 S6-01).
			const index = svc.PrepareSpontaneousCast?.(
				pc,
				spell.resref,
				spell.bookType,
				level,
				replacement,
			);
			if (index >= 0) {
				// :1119–1120 — IWD2 announces the swap: DisplayString(39742, ColorWhite, pc),
				// "Spontaneous Casting". The port dropped the branch (CHU-72).
				if (isIWD2(svc)) svc.DisplayString?.(39742, ColorWhite, pc);
				return spellPressed(pc, spell.type * 1000 + index);
			}
			Log(
				LogLevel.ERROR,
				"GUI",
				"SpellShiftPressed: {} did not resolve to a {} spellinfo row",
				replacement,
				spell.resref,
			);
		}
		return spellPressed(pc, spell.encoded);
	}

	/** SetupSpellIcons (Spellbook.py:195–363) — the spell/organic row painter the action bar
	 * shares with the spellbook windows. The IWD2 modal-feat decorations and the cleric/thief
	 * extra turning button are still pending. */
	function setupSpellIcons(pc, bookType, start) {
		// :200–208 — "prepare for iwd2 modal feats like expertise": the mdfeats rows
		// that name a spell, by upper-cased resref. Built only for the innate row of an
		// IWD2 game, so the later `spellRef in modalFeats` test needs no game check.
		let modalFeats = null;
		if (isIWD2(svc) && (vars.get("ActionLevel") ?? UAW.STANDARD) === UAW.INNATES) {
			const table = svc.LoadTable?.("mdfeats") ?? gs.gameData.loadTable("mdfeats", true);
			if (!table) {
				Log(LogLevel.ERROR, "GUI", "SetupSpellIcons: mdfeats is missing for the innates row");
			} else {
				modalFeats = new Map();
				for (let idx = 0; idx < table.getRowCount(); idx++) {
					const spellName = tableGetValue(table, table.getRowName(idx), "SPELL", GTV.STR);
					if (spellName && spellName !== "*") modalFeats.set(String(spellName).toUpperCase(), idx);
				}
			}
		}
		let spells;
		if (bookType === -1) {
			// :224–226 — `BookType == -1` is Nahal's Reckless Dweomer: every **known** wizard
			// spell (GetKnownSpells), not the memorized list, and no SortUsableSpells (:241).
			// :313–316 — the row encodes `SpellIndex + spellIdx` because a known-spell
			// `SpellIndex` is only the book base `1000 * (1 << BookType)` (:91).
			spells = getKnownSpells(pc, IE_SPELL_TYPE_WIZARD, svc).map((spell, i) => ({
				...toActionBarSpell(spell),
				encoded: spell.SpellIndex + i,
			}));
			// :239–242 — "reset Type, so we can choose the surge spell instead of just getting a
			// redraw of the action bar": 3 is the priest+wizard mask the spell arm publishes
			// (:476), i.e. the row the chosen spell is cast from.
			vars.set("Type", 3);
		} else {
			// SetupSpellIcons:225–228 aggregates usable spells across the book-type mask.
			const allSpells = [];
			for (let t = 0; t < 16; t++) {
				if (bookType & (1 << t)) {
					allSpells.push(...getUsableMemorizedSpells(gs, pc, t).map(toActionBarSpell));
				}
			}
			spells = sortUsableSpells(allSpells);
			// :232–237 — the bail-out sits **inside** the mask arm only; an empty known-spell
			// row draws twelve disabled buttons instead (the `if not len(allSpells)` indent).
			if (!spells.length) {
				Log(
					LogLevel.DEBUG,
					"GUI",
					"Action bar: {} has no usable spells for book mask {}",
					pc.getName(),
					bookType,
				);
				return false;
			}
		}
		const more = spells.length > 12 || start > 0;
		const buttonCount = GUIBT_COUNT - (more ? 2 : 0);
		if (more) {
			const btn = buttons[0];
			btn.setText("");
			if (start) {
				setActionIcon(gs, btn, ACT.LEFT, 0, handlers); // Spellbook.py:258 index 0
				btn.setState(ButtonState.UNPRESSED);
				btn.setHotKey(GEM_KEY.LEFT, 0, true); // :260 SetHotKey(GEM_LEFT, 0, True)
			} else {
				btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				btn.setState(ButtonState.DISABLED);
			}
		}
		// IE_CASTING order: item, cleric, mage, innate, class, song (Spellbook.py:265–269)
		const disabledCasting = pc.getStat(IE.IE_CASTING);
		const spellSections = [1, 4, 2, 1, 8, 1];
		for (let i = 0; i < buttonCount; i++) {
			const btn = buttons[i + (more ? 1 : 0)];
			btn.setAction(ControlAction.RightClick, null);
			const spellIdx = i + start;
			if (spellIdx >= spells.length) {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE); // Spellbook.py:297–301
				btn.setText("");
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
				continue;
			}
			const spell = spells[spellIdx];
			const section = spell.spellType > 4 ? 1 : spellSections[spell.spellType];
			// Spellbook.py:264–269,315–333 uses the SPL header type (not the book
			// index), blocks Identify here, and leaves only HLAs under the EE class bit.
			// :315 — `(specialSpell & SP_IDENTIFY) or ((specialSpell & SP_SURGE) and
			// actionLevel == UAW_ALLMAGE)`: the surge spell itself cannot feed the surge menu.
			const specialSpell = gs.gameData.checkSpecialSpell(spell.resref.toUpperCase(), pc);
			const blocked =
				specialSpell & SpecialSpell.Identify ||
				(specialSpell & SpecialSpell.Surge &&
					(vars.get("ActionLevel") ?? UAW.STANDARD) === UAW.ALLMAGE);
			const disabled =
				blocked ||
				(disabledCasting === 16 ? !(spell.flags & SPL_FLAGS.HLA) : disabledCasting & section);
			if (disabled) {
				btn.setState(ButtonState.DISABLED);
			} else {
				btn.setState(ButtonState.UNPRESSED);
				btn.setAction(ControlAction.Click, () => spellPressed(pc, spell.encoded));
				// Spellbook.py:329–330 binds OnRightPress(SpellRightPressed) and
				// OnShiftPress(SpellShiftPressed) on the same button.
				btn.setAction(ControlAction.RightClick, () => spellRightPressed(spell));
				btn.setAction(ControlAction.ShiftClick, () => spellShiftPressed(pc, spell));
			}
			// Spellbook.py:334–335 — `if not GameCheck.IsIWD2 (): # who else doesn't need
			// it?` guards the sprite set: on IWD2 the buttons keep the CHU's own frames.
			// (The enclosing `if Spell['SpellResRef']:` is the row's own resref, which every
			// entry of getUsableMemorizedSpells/getKnownSpells carries.)
			if (!isIWD2(svc)) setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 3);
			if (disabled) shadeDisabledButton(svc, btn);
			setSpellIcon(gs, btn, spell.resref, 1);
			// Spellbook.py:335–339 keeps restricted spells disabled.
			setViewFlags(btn, ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT);
			setTooltip(btn, spell.name);
			btn.setText(spell.memoCount > 0 ? String(spell.memoCount) : "");
			// :346–349 — "handle iwd2 modal feats, presented as spells": the resref is
			// compared upper-cased, and the decoration replaces the button's OnPress.
			const spellRef = String(spell.resref ?? "").toUpperCase();
			if ((vars.get("ActionLevel") ?? UAW.STANDARD) === UAW.INNATES && modalFeats?.has(spellRef)) {
				handleModalFeatButton(btn, pc, modalFeats.get(spellRef), spellRef, spell.encoded);
			}
		}
		if (more) {
			const btn = buttons[buttonCount + 1];
			setActionIcon(gs, btn, ACT.RIGHT, buttonCount, handlers); // Spellbook.py:354 index = buttonCount
			btn.setHotKey(GEM_KEY.RIGHT, 0, true); // :356 SetHotKey(GEM_RIGHT, 0, True)
			btn.setText("");
			if (spells.length - start > 10) {
				btn.setState(ButtonState.UNPRESSED);
			} else {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE); // Spellbook.py:352–362
			}
		}
	}

	/** EquipmentPressed (ActionsWindow.py:1205–1214): use the equipped ability by
	 * its equipment index (UseItem slot -1). */
	function equipmentPressed(pc, index) {
		gc.setTargetMode(TargetMode.Cast);
		svc.UseItem?.(pc, -1, index, -1);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** Window_SetupEquipmentIcons (GUIScript.cpp:10652–10737): equipped items with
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
		// (Spellbook.py:249–263,349–362). GUIScript.cpp:10686,10732 can address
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
				// cycle 1, falling back to cycle 0 (GUIScript.cpp:10684–10689)
				picture =
					gs.gameData.getBAMSprite(item.UseIcon, 1, 0, true) ??
					gs.gameData.getBAMSprite(item.UseIcon, 0, 0, true);
			}
			if (!picture) {
				btn.setState(ButtonState.DISABLED);
				// GUIScript.cpp:10707–10710 disables an empty equipment slot.
				// Keep the bit through the image update so Window.cpp:591–594 can
				// reset the action bar when the player right-presses the slot.
				setViewFlags(btn, ButtonFlags.NO_IMAGE);
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
			} else {
				foundAny = true;
				btn.setAction(ControlAction.Click, () => equipmentPressed(pc, start + i));
				setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 3);
				btn.setPicture(fitItemIcon(btn, picture));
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
				if (btn.state === ButtonState.DISABLED) shadeDisabledButton(svc, btn);
			}
		}
		if (paged) {
			const btn = buttons[GUIBT_COUNT - 1];
			if (more) setActionIcon(gs, btn, ACT.RIGHT, GUIBT_COUNT, handlers);
			else btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			btn.setState(more ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		}
		// core->ResetActionBar (GUIScript.cpp:10742): an empty row goes back to standard.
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
			// Spellbook.py:329–331 binds Shift on spell buttons. Each JS callback
			// closes over its spell, so discard that binding when preparing any row.
			btn.setAction(ControlAction.ShiftClick, null);
			// Spellbook.py:260,356 assigns arrows only to pagers. A spell or item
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
		} else if (!isBG2OrEE(svc) && pc.getStat(IE.IE_EA) >= IE.EA_CONTROLLED) {
			// ActionsWindow.py:448–455 — "all but bg2 summons all use the group actionbar!"
			// The port gave every game BG2's summons row (CHU-80).
			for (const btn of buttons) btn.setVisible(true);
			groupControls();
		} else {
			for (const btn of buttons) btn.setVisible(true);
			// ActionsWindow.py:456 — `TopIndex = GemRB.GetVar("TopIndex") or 0`: the
			// page lives in the dictionary, so a scroll survives the redraw.
			topIndex = getTopIndex();
			let row;
			// ActionsWindow.py:458–536 — every spell row publishes its book mask as
			// GetVar("Type") for SpellPressed/SpellRightPressed/ActionRightPressed,
			// and one row (UAW_BOOK) is *driven* by that variable. IWD2 keeps its spells in
			// eleven books of its own (Spellbook.h:58–70), so its masks are 255 / 1280 /
			// 1535 (books 0–7 / innate+shape / the two together), never BG2's 3/4/7.
			if (actionLevel === UAW.SPELLS || actionLevel === UAW.SPELLS_DIRECT) {
				if (isIWD2(svc) && actionLevel === UAW.SPELLS) {
					// :465–468 — the book chooser draws its own row, or asks for the direct
					// spell list once there is nothing to choose between.
					if (setupBookSelection(pc) === "direct") return refresh();
				} else {
					spellBookType = isIWD2(svc)
						? (1 << IE_IWD2_SPELL_INNATE) - 1 // :470–471 — everything but innates/songs/shapes
						: (1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD);
					vars.set("Type", spellBookType);
					row = setupSpellIcons(pc, spellBookType, topIndex);
				}
			} else if (actionLevel === UAW.INNATES) {
				spellBookType = isIWD2(svc)
					? (1 << IE_IWD2_SPELL_INNATE) | (1 << IE_IWD2_SPELL_SHAPE) // :477–478
					: 1 << IE_SPELL_TYPE_INNATE;
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.QSPELLS) {
				if (isIWD2(svc)) {
					// :509–511 — `(1 << INNATE) - 1` then `+= (1 << INNATE) + (1 << SHAPE)`
					const withoutInnates = (1 << IE_IWD2_SPELL_INNATE) - 1;
					const innatesAndShapes = (1 << IE_IWD2_SPELL_INNATE) | (1 << IE_IWD2_SPELL_SHAPE);
					spellBookType = withoutInnates + innatesAndShapes;
				} else {
					spellBookType =
						(1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD) | (1 << IE_SPELL_TYPE_INNATE);
				}
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.ALLMAGE) {
				// :503–505 — all known mage spells, reachable through fx_select_spell
				// (FXOpcodes.cpp:6120–6128). The row itself resets Type to 3 so the surge
				// choice is not answered with a redraw of this row (:236–239); the -1 here
				// only tells SetupSpellIcons which list to read.
				spellBookType = -1;
				vars.set("Type", -1);
				row = setupSpellIcons(pc, -1, topIndex);
			} else if (actionLevel === UAW.TWODASPELLS) {
				// the 2da list a CastFromList effect staged (FXOpcodes.cpp:6131–6137)
				spellBookType = isIWD2(svc)
					? (1 << IE_IWD2_SPELL_INNATE) - 1 // :530–532
					: (1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD);
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.BOOK) {
				// the book-selection row: Type is the caller's mask (:526–528)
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
			} else if (actionLevel === UAW.QSHAPES || actionLevel === UAW.QSONGS) {
				// :516–525 — plain SetupSpellIcons calls: the shape book, and the song book
				// (IWD2's own index; IWD1 keeps songs in the BG-style slot, :522–523).
				spellBookType =
					actionLevel === UAW.QSHAPES
						? 1 << IE_IWD2_SPELL_SHAPE
						: 1 << (isIWD1(svc) ? IE_SPELL_TYPE_SONG : IE_IWD2_SPELL_SONG);
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.SKILLS) {
				// :506–507 — the IWD2 skills row is SetupControls over skillbar (:359–372)
				setupSkillSelection(pc);
			} else if (actionLevel === UAW.MODALFEATS) {
				// :541–542 — the Expertise/Power-Attack level picker (Spellbook.py:404–446)
				setupModalFeats(pc);
			} else {
				// BG2 summons use the group-style row (ActionsWindow.py:447–455): `IE_EA >= CONTROLLED`
				// (5, ie_stats.py:15). The port compared against CONTROLLABLE (15), so a
				// controlled or charmed creature (EA 5–14) got the full class row (CHU-80).
				const summons = pc.getStat(IE.IE_EA) >= IE.EA_CONTROLLED && pc.getStat(IE.IE_SEX) !== 7;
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
		// SetActionIcon registers the row's function key (GUIScript.cpp:10582–10583).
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
export const actionTamingPressed = () => pressRow("TamingPressed"); // :845
export const actionWildernessPressed = () => pressRow("WildernessPressed"); // :861
export const actionSearchPressed = () => pressRow("SearchPressed"); // :797
export const actionStopPressed = () => pressRow("StopPressed"); // :1231
export const actionAttackPressed = () => pressRow("AttackPressed"); // :1239
export const actionInnatePressed = () => pressRow("InnatePressed"); // :989
export const actionMeleePressed = () => pressRow("MeleePressed"); // :726
export const actionRangePressed = () => pressRow("RangePressed"); // :734
export const actionDancePressed = () => pressRow("DancePressed"); // :877
// The four row setters W19-S6-01 found missing: without them nothing in the tree
// could reach UAW_QSHAPES / UAW_QSONGS / UAW_SKILLS / UAW_MODALFEATS.
export const actionShapeChangePressed = () => pressRow("ShapeChangePressed"); // :742
export const actionBardSongRightPressed = () => pressRow("BardSongRightPressed"); // :768
export const actionSkillsPressed = () => pressRow("SkillsPressed"); // :1013
export const actionSkillsRightPressed = () => pressRow("SkillsRightPressed"); // :1023
/** `ActionQShape1..9RightPressed` (ActionsWindow.py:616–634) — the generated per-index
 * defs upstream execs; `which` is the 0-based index baked into the closure, and the
 * base setter they call is ActionQShapeRightPressed (:656–660). */
export const actionQShapeRightPressed = (which) => pressRow(`QShape${which + 1}RightPressed`);
/** `ActionQSong1..9RightPressed` (:616–634) → ActionQSongRightPressed (:666–675). */
export const actionQSongRightPressed = (which) => pressRow(`QSong${which + 1}RightPressed`);
// CHU-79 — the remaining module-level defs; each resolves the same handler SetActionIcon binds.
export const actionQSpecPressed = (which) => pressRow(`QSpec${which + 1}Pressed`); // :636
export const actionQSpecRightPressed = (which) => pressRow(`QSpec${which + 1}RightPressed`); // :639
export const actionQSongPressed = (which) => pressRow(`QSong${which + 1}Pressed`); // :662
export const actionQSpellRightPressed = (which) => pressRow(`QSpell${which + 1}RightPressed`); // :603
export const actionQWeaponRightPressed = (which) => pressRow(`QWeapon${which + 1}RightPressed`); // :569
export const actionStealthRightPressed = () => pressRow("StealthRightPressed"); // :830
export const actionCastRightPressed = () => pressRow("CastRightPressed"); // :919
export const actionInnateRightPressed = () => pressRow("InnateRightPressed"); // :1002
export const actionClearPressed = () => pressRow("ClearPressed"); // :1216
export const actionRestorePressed = () => pressRow("RestorePressed"); // :1220
/** ActionBardSpellPressed … ActionWildShapesSpellPressed (:1060–1072) → TypeSpellPressed. */
export const typeSpellPressed = (name) => pressRow(`${name}SpellPressed`); // :1034
export const typeSpellRightPressed = (name) => pressRow(`${name}SpellRightPressed`); // :1050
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
