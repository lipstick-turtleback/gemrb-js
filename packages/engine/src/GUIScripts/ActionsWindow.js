// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py — the bottom BG2 action bar (GUIW 3).
// The single-PC and group rows, spell and equipment sub-rows, and quick slots.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { TargetMode } from "../core/GUI/GameControl.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { Modal } from "../core/Scriptable/Actor.js";
import { ACT, GUIBT_COUNT } from "../core/Scriptable/PCStatStruct.js";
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
	getKnownSpellsCount,
	getMemorizedSpellsCount,
	setupQuickSlot,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";
import { createActionButtons } from "./actions/buttons.js";
import { createChoices } from "./actions/choices.js";
import {
	ACTION_BAR_CONTROL_OFFSET,
	actionQWeaponPressed,
	CHAN_HITS,
	CONFIGURABLE_ACTION_HANDLERS,
	DISABLED_SHADE_EE,
	DISABLED_TINT,
} from "./actions/common.js";
import { createItemAbilities } from "./actions/item-abilities.js";
import { createModalFeats } from "./actions/modal-feats.js";
import { createSongsAndShapes } from "./actions/songs-and-shapes.js";
import { createSpellRow } from "./actions/spells.js";
import { createWeaponRow } from "./actions/weapons.js";
import { createClockButton } from "./Clock.js";
import { isAnyEE, isBG2OrEE, isIWD1, isIWD2 } from "./GameCheck.js";
import { getKnownSpells } from "./Spellbook.js";

export {
	actionQWeaponPressed,
	applyActionButtonState,
	CONFIGURABLE_ACTION_HANDLERS,
	canUseActionButton,
	quickSpellButton,
	shadeDisabledButton,
	unshiftBookType,
} from "./actions/common.js";

let boundActionsWindow = null;
let boundVars = null;
/** The bound bar's handler table plus the service object it closed over. Upstream
 * the `Action*Pressed` defs are module level and reach `GemRB`/`CurrentWindow`
 * globals; the port keeps the same module-level surface over the binding. */
let boundBar = null;

export function bindActionsWindow(win, svc) {
	const { gs, game, getFont, gc, vars = new Map() } = svc;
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
	const { spellPressed, setupSpellIcons, typeSpellShow } = createSpellRow({
		refresh,
		setActionLevel,
		setTopIndex,
		vars,
		gs,
		gc,
		handlers,
		svc,
		buttons,
		setTooltip,
		get qSpellSlot() {
			return qSpellSlot;
		},
		set qSpellSlot(value) {
			qSpellSlot = value;
		},
		get selectBardSong() {
			return selectBardSong;
		},
		get handleModalFeatButton() {
			return handleModalFeatButton;
		},
	});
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

	const {
		setupButtonChoices,
		setupSkillSelection,
		setupBookSelection,
		saveActionButton,
		startBarConfiguration,
	} = createChoices({
		firstSelected,
		gs,
		refresh,
		setActionLevel,
		vars,
		svc,
		buttons,
		handlers,
		get setupControls() {
			return setupControls;
		},
	});

	const {
		actionQShapeRightPressed,
		actionQSongRightPressed,
		actionShapeChangePressed,
		selectBardSong,
		actionBardSongRightPressed,
	} = createSongsAndShapes({
		refresh,
		setActionLevel,
		setTopIndex,
		vars,
		firstSelected,
		gs,
		svc,
		get startBarConfiguration() {
			return startBarConfiguration;
		},
		get saveActionButton() {
			return saveActionButton;
		},
	});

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

	const { setupControls, groupControls, setupFormation, emptyControls } = createActionButtons({
		gs,
		svc,
		buttons,
		handlers,
		game,
		refresh,
		setTooltip,
		vars,
		get setOffHandButton() {
			return setOffHandButton;
		},
		get setWeaponButton() {
			return setWeaponButton;
		},
		get startBarConfiguration() {
			return startBarConfiguration;
		},
	});

	const { setWeaponButton, setOffHandButton, setupWeaponSets } = createWeaponRow({
		gc,
		gs,
		firstSelected,
		refresh,
		setActionLevel,
		svc,
		vars,
		buttons,
		handlers,
	});

	const { setupModalFeats, handleModalFeatButton } = createModalFeats({
		buttons,
		gs,
		svc,
		vars,
		firstSelected,
		refresh,
		setActionLevel,
		get spellPressed() {
			return spellPressed;
		},
	});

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

	const { setupItemAbilities, setupEquipmentIcons } = createItemAbilities({
		gs,
		refresh,
		setActionLevel,
		buttons,
		svc,
		gc,
		handlers,
		setTooltip,
	});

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
