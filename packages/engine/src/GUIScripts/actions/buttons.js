// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// What each button of the bar shows: for one of the party, for a group, for nobody.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { IE_INV_ITEM } from "../../core/Inventory.js";
import { Modal } from "../../core/Scriptable/Actor.js";
import { ACT, GUIBT_COUNT } from "../../core/Scriptable/PCStatStruct.js";
import {
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_SHAPE,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
} from "../../core/Spellbook.js";
import {
	getInventoryInfo,
	getPlayerStat,
	setActionIcon,
	setBAM,
	setItemIcon,
	setSprites,
} from "../../plugins/GUIScript/GUIScript.js";
import { isBG2OrEE, isIWD1, isIWD2 } from "../GameCheck.js";
import {
	applyActionButtonState,
	canUseActionButton,
	hasAnyActiveCasterLevel,
	IS,
	quickSpellButton,
	setItemText,
	shadeDisabledButton,
	unshiftBookType,
} from "./common.js";

/** @param {object} bar the action bar as `bindActionsWindow` has built it by then; what comes or changes later is read from it at each use */
export function createActionButtons(bar) {
	const { gs, svc, buttons, handlers, game, refresh, setTooltip, vars } = bar;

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
			btn.setAction(ControlAction.RightClick, () => bar.startBarConfiguration());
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
			const res = bar.setWeaponButton(btn, realAction, pc, invInfo, fistDrawn);
			state = res.state;
			fistDrawn = res.fistDrawn;
		} else if (action === ACT.OFFHAND) {
			// :1525–1526 "only used in iwd2"; SetOffHandButton was ported but never reached.
			state = bar.setOffHandButton(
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
	return { setupControls, groupControls, setupFormation, emptyControls };
}
