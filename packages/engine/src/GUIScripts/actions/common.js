// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// What several rows of the action bar share: the looks of a button, and who may use it.

import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonImage, ButtonState } from "../../core/GUI/Button.js";
import { TargetMode } from "../../core/GUI/GameControl.js";
import { Inventory } from "../../core/Inventory.js";
import { Modal } from "../../core/Scriptable/Actor.js";
import { ACT } from "../../core/Scriptable/PCStatStruct.js";
import { IE_IWD2_SPELL_INNATE } from "../../core/Spellbook.js";
import { getPlayerStat, setSpellIcon } from "../../plugins/GUIScript/GUIScript.js";
import { isAnyEE, isBG1, isIWD2 } from "../GameCheck.js";

// ie_stats.py:375–386 — class-level indices for GetPlayerLevel.
export const IS = {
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
export const CHAN_HITS = "HITS";

/** ActionBarControlOffset (ActionsWindow.py:22–24): IWD2's merged portrait+action
 * window puts the twelve slots at control ids 6–17; every other game starts at 0. */
export const ACTION_BAR_CONTROL_OFFSET = 6;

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
export const DISABLED_TINT = new Color(50, 30, 10, 120);

export const DISABLED_SHADE_EE = new Color(0, 0, 0, 195);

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
export function setItemText(btn, charges, oneIsNone) {
	if (oneIsNone === -1) btn.setText(String(charges));
	else if (charges && (charges > 1 || !oneIsNone)) btn.setText(String(charges));
	else btn.setText("");
}

/** HasAnyActiveCasterLevel (ActionsWindow.py:1429–1439). */
export function hasAnyActiveCasterLevel(pc) {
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
