// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/GUIScript/GUIScript.cpp plugins/GUIScript/GUIScript.h
// Purpose: GUIScript implementation for resource or engine plugin behavior.
// Readiness: replaced
// Priority: wave 8, wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// The GemRB Python module's action-bar entry points, as plain functions the host GUI
// calls (there is no Python GUI: the interim host action bar plays the GUIScripts' part,
// decisions.md 2026-11-20). `gs` carries what the C++ reaches through `core`:
// { gameControl, hasFeature, displaymsg, applySpell, log }; the inventory entry points
// (DragItem … SetItemIcon) also read { gameData, getGame, itemTypes, setEventFlag }.

import {
	ANI_DEFAULT_FRAMERATE,
	Animation,
	AnimationFlags,
} from "@gemrb-js/formats/core/Animation.js";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { BitOp, GFFlags, validSignedNumber } from "@gemrb-js/formats/core/globals.js";
import { DiffMode, ieStrRef, RESREF_SIZE } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { RAND, roll } from "@gemrb-js/formats/core/RNG.js";
import { resolveSpellNameFromNumber } from "@gemrb-js/formats/core/Spell.js";
import { EndsWithFilter } from "@gemrb-js/formats/core/System/FileFilters.js";
import { DirectoryIterator } from "@gemrb-js/formats/core/System/VFS.js";
import { WMPAreaEntry, WMPAreaLink, WMPDirection } from "@gemrb-js/formats/core/WorldMap.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	getPaperdollImages,
	setupPaperdollColours,
	WeaponType,
} from "../../core/CharAnimations.js";
import { getCombatDetailsReport } from "../../core/CombatDetails.js";
import { ScriptableType, squaredPersonalDistanceScriptables } from "../../core/Core.js";
import { GUIColors } from "../../core/DisplayMessage.js";
import { isLive } from "../../core/EffectQueue.js";
import {
	GAME_TOB,
	MAZE_ENTRY_COUNT,
	MAZE_ENTRY_SIZE,
	MAZE_MAX_DIM,
	RestChecks,
} from "../../core/Game.js";
import { translateStat } from "../../core/GameData.js";
import { createItemCore, diffCore, getReaction } from "../../core/GameScript/GSUtils.js";
import { Button, ButtonFlags, ButtonImage, ButtonState } from "../../core/GUI/Button.js";
import {
	Control,
	ControlAction,
	ControlType,
	controlActionKey,
	INVALID_VALUE,
} from "../../core/GUI/Control.js";
import { GEM_MB } from "../../core/GUI/EventMgr.js";
import { TargetMode } from "../../core/GUI/GameControl.js";
import { SpriteAnimation } from "../../core/GUI/GUIAnimation.js";
import { getGuiDictionary, registerScriptableControl } from "../../core/GUI/GUIScriptInterface.js";
import { LabelFlags } from "../../core/GUI/Label.js";
import { COLOR_TYPE } from "../../core/GUI/TextArea.js";
import { ViewFlags } from "../../core/GUI/View.js";
import { Window, WindowFlags } from "../../core/GUI/Window.js";
import {
	applyTooltipDelay,
	canMoveItem,
	changeMouseScrollSpeed,
	closeCurrentStore,
	dragItem as coreDragItem,
	EventFlags,
	enableCheatKeys,
	getBeastsIni,
	getConfig,
	getCurrentStore,
	getDraggedItem,
	getMessageLabel,
	getPartyIni,
	getQuestsIni,
	getWorldMap,
	RESOURCE_DIRECTORY,
	releaseDraggedItem,
	resetEventFlag,
	setCurrentStore,
	setEventFlag,
	setTimer,
} from "../../core/Interface.js";
import {
	ASI,
	CREItem,
	IE_INV_ITEM,
	Inventory,
	ItemExtHeader,
	SLOT,
	SLOT_EFFECT,
	SLOT_ONLYINVENTORY,
} from "../../core/Inventory.js";
import {
	Actor,
	Modal,
	UI_FAKE,
	UI_NOAURA,
	UI_SILENT,
	Verbal,
} from "../../core/Scriptable/Actor.js";
import { IE_CONTAINER_PILE } from "../../core/Scriptable/Container.js";
import { ACT, GUIBT_COUNT, PCStatsStruct } from "../../core/Scriptable/PCStatStruct.js";
import {
	CT,
	IF,
	SCR,
	Scriptable,
	TRAP,
	TRIGGER,
	TriggerEntry,
} from "../../core/Scriptable/Scriptable.js";
import { IE_IWD2_SPELL_INNATE, IE_SPELL_TYPE_INNATE } from "../../core/Spellbook.js";
import { StoreActionFlags, StoreActionType, StoreType } from "../../core/Store.js";
import { StoreSession } from "../../core/StoreSession.js";
import { TABLE_NPOS } from "../../core/Table.js";
import { VideoDriver } from "../../core/Video/Video.js";
import { createView as createGuiView } from "../../GUIScripts/GUIClasses.js";
import { HCStrings } from "../../includes/strrefs.js";
import { colorFromPy } from "./PythonConversions.js";

/**
 * GemRB_CreatePlayer (GUIScript.cpp:5323–5363). `playerSlot` is zero based; the
 * 0x8000 bit overwrites the slot: the PC holding that party id leaves its area and
 * the party first (GetPC / RemoveActor / DelPC). Without the bit an occupied slot
 * is refused. A non-empty resref loads through GameData::LoadCreature; an empty one
 * only frees the slot and returns 0. RuntimeErrors become logged -1 returns.
 */
export function createPlayer(
	game,
	gameData,
	creResRef,
	playerSlot,
	importChar = 0,
	versionOverride = 0,
) {
	if (!game || !gameData) {
		Log(LogLevel.ERROR, "GUIScript", "CreatePlayer: no game or game data loaded");
		return -1;
	}
	const slot = playerSlot & 0x7fff;
	let result;
	// overwriting original slot?
	if (playerSlot & 0x8000) {
		result = game.findPlayer(slot);
		if (result >= 0) {
			const map = game.getCurrentArea();
			if (map) map.removeActor(game.getPC(result, false));
			game.delPC(result, true);
		}
	} else {
		result = game.findPlayer(playerSlot);
		if (result >= 0) {
			Log(LogLevel.ERROR, "GUIScript", "CreatePlayer: Slot is already filled! ({})", playerSlot);
			return -1;
		}
	}
	if (creResRef) {
		result = gameData.loadCreature(creResRef, slot, Boolean(importChar), versionOverride);
	} else {
		// just destroyed the previous actor, not going to create one
		result = 0;
	}
	if (result < 0) {
		Log(LogLevel.ERROR, "GUIScript", "CreatePlayer: File not found! ({})", creResRef);
		return -1;
	}
	return result;
}

/** GUIDefines.py GTV_* — Table.GetValue result types (-1 = number when valid, else string). */
export const GTV = Object.freeze({ STR: 0, INT: 1, STAT: 2, REF: 3 });

/**
 * GemRB_Table_GetValue (GUIScript.cpp:622–671). Rows and columns are names or
 * indices; an unknown name reads the table default (:645). GTV_STR returns the
 * cell text, GTV_REF the TLK string of its number, GTV_INT the number (0 when
 * invalid), and the default type a number when the cell parses as one, else the
 * text. GTV_STAT resolves the cell through core->TranslateStat (Interface.cpp:4152–4168,
 * ported in GameData.js since r1455; unknown names → -1 like PyLong_FromLong(~0)). Upstream's
 * core has the names of stats.ids at hand; here `gs` brings them, for the feats have no other source (IWD2STAT-1).
 */
export function tableGetValue(table, row, col, type = -1, getString = null, gs = null) {
	if (!table) {
		Log(LogLevel.ERROR, "GUIScript", "Table_GetValue: no table");
		return null;
	}
	const index = (key, isRow) => {
		if (typeof key === "string") {
			const i = isRow ? table.getRowIndex(key) : table.getColumnIndex(key);
			return i >= 0 && i !== Number.MAX_SAFE_INTEGER ? i : -1;
		}
		return key;
	};
	const ret = String(table.queryField(index(row, true), index(col, false)));
	switch (type) {
		case GTV.STR:
			return ret;
		case GTV.STAT:
			// GUIScript.cpp:651 — PyLong_FromLong(core->TranslateStat(ret)); the | 0
			// mirrors the long cast, so an unknown name's ~0 comes back as -1.
			return translateStat(ret, gs) | 0;
		default: {
			const { ok, val } = validSignedNumber(ret);
			if (type === GTV.REF) return getString ? getString(val >>> 0) : "";
			if (ok || type === GTV.INT) return val;
			return ret; // else return string
		}
	}
}

// GUIScript.cpp:74–75 — the stat-id bit that addresses PCStats->ExtraSettings.
export const EXTRASETTINGS = 0x1000;

/**
 * StatIsASkill (GUIScript.cpp:186–198) — the IWD2/3ED stat ids that are skills:
 * traps/lore/stealth/lockpicking/pickpocket, the 8 skill block, and
 * hide-in-shadows/tracking.
 */
function StatIsASkill(statID) {
	if (statID >= IE.IE_LORE && statID <= IE.IE_PICKPOCKET) return true;
	if (statID >= IE.IE_ALCHEMY && statID <= IE.IE_MAGICDEVICE) return true;
	return statID === IE.IE_HIDEINSHADOWS || statID === IE.IE_TRACKING;
}

/**
 * GetCreatureStat (GUIScript.cpp:201–221) — the read half of the stat pair:
 * EXTRASETTINGS ids read PCStats->ExtraSettings, `mod` reads the modified stat
 * (RULES_3ED skills through GetSkill), otherwise the base stat.
 */
export function getCreatureStat(actor, statID, mod, hasFeature = null) {
	if (!actor) {
		Log(LogLevel.ERROR, "GUIScript", "GetCreatureStat: no actor for stat {}", statID);
		return 0;
	}
	if (statID & EXTRASETTINGS) {
		const ps = actor.PCStats;
		if (!ps) {
			// Port addition (rule 12): upstream raises "Creature does not have the
			// PCStats struct!" and returns 0.
			Log(
				LogLevel.ERROR,
				"GUIScript",
				"GetCreatureStat: {} has no PCStats",
				actor.scriptName ?? "",
			);
			return 0;
		}
		return ps.ExtraSettings[statID & 15];
	}
	if (mod) {
		if (hasFeature?.(GFFlags.RULES_3ED) && StatIsASkill(statID)) {
			return actor.getSkill?.(statID) ?? 0;
		}
		return actor.getStat(statID);
	}
	return actor.getBase(statID);
}

/**
 * GemRB.GetPlayerStat (GUIScript.cpp:6140–6169) — GetCreatureStat plus the two
 * conversions the binding performs: a value above INT32_MAX is reported as its
 * signed form (wild mages' stats), and a hidden HP total reads "?".
 */
export function getPlayerStat(actor, statID, base = 0, hasFeature = null) {
	const value = getCreatureStat(actor, statID, !base, hasFeature);
	if (value > 0x80000000) return value | 0;
	// Actor::HasVisibleHP (GUIScript.cpp:6163–6165) — only an actor that *reports*
	// hidden HP gets "?"; a bare object without the method is not a claim of hiding.
	if (statID === IE.IE_HITPOINTS && actor?.hasVisibleHP?.() === false) return "?";
	return value;
}

/**
 * SetCreatureStat (GUIScript.cpp:223–256) — the GemRB.SetPlayerStat body:
 * natural AC and base THAC0 go to their combat-info owners, EXTRASETTINGS ids
 * write PCStats->ExtraSettings, PST's fighter level resets the voodoo visual
 * range, and every other stat goes through SetBase (or SetBaseNoPCF without
 * pcf) followed by CreateDerivedStats. Returns 1 on success, 0 on refusal.
 */
export function setCreatureStat(actor, statID, statValue, pcf = true, hasFeature = null) {
	if (!actor) {
		Log(LogLevel.ERROR, "GUIScript", "SetCreatureStat: no actor for stat {}", statID);
		return 0;
	}
	// special AC handling
	if (statID === IE.IE_ARMORCLASS) {
		actor.AC.SetNatural(statValue);
		return 1;
	}
	if (statID === IE.IE_TOHIT) {
		actor.ToHit.SetBase(statValue);
		return 1;
	}
	// this is a hack, if more PCStats fields are needed, improve it
	if (statID & EXTRASETTINGS) {
		const ps = actor.PCStats;
		if (!ps) {
			// Port addition (rule 12): upstream returns 0 silently.
			Log(
				LogLevel.WARNING,
				"GUIScript",
				"SetCreatureStat: {} has no PCStats",
				actor.scriptName ?? "",
			);
			return 0;
		}
		ps.ExtraSettings[statID & 15] = statValue;
		actor.applyExtraSettings();
		return 1;
	}
	// handle pst's weird visual range
	if (
		statID === IE.IE_LEVELFIGHTER &&
		hasFeature?.(GFFlags.PST_STATE_FLAGS) &&
		actor.getStat(IE.IE_SPECIFIC) === 2
	) {
		Scriptable.VOODOO_VISUAL_RANGE = (14 + statValue) * 2;
	}
	if (pcf) actor.setBase(statID, statValue);
	else actor.setBaseNoPCF(statID, statValue);
	actor.createDerivedStats();
	return 1;
}

/** GemRB.ApplyEffect (GUIScript.cpp:11810–11845), with the script defaults.
 * resref2/resref3/source map to Resource2/Resource3/SourceRef (:11835–11838) —
 * needed by the contingency/sequencer commit (GUIMG.ContingencyOk). */
export function applyNamedEffect(
	actor,
	name,
	param1,
	param2,
	resource = "",
	resref2 = "",
	resref3 = "",
	source = "",
) {
	const effect = actor.fxqueue?.createEffect(
		{ name, opcode: -1 },
		param1,
		param2,
		FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
	);
	if (!effect || !actor.services?.applyEffect) {
		Log(LogLevel.WARNING, "GUIScript", "ApplyEffect: {} unavailable ({})", name, resource);
		return false;
	}
	effect.Parameter3 = 1;
	effect.Resource = resource;
	effect.Resource2 = resref2;
	effect.Resource3 = resref3;
	effect.SourceRef = source;
	actor.services.applyEffect(effect, actor, actor);
	return true;
}

/** GemRB.GetEffects (GUIScript.cpp:11952–12010) — the matching effects as dicts:
 * Param1/Param2, Resource1–3, and Spell1Icon–3 (the spells' SpellbookIcon). */
export function getEffects(gs, globalID, name) {
	return collectEffects(gs, globalID, name, false);
}

/** Port deviation (owner directive, CH62-2): the stored-spell list needs
 * a per-instance removal action. DispelEffect removes every effect with
 * the same parameter (GUIScript.cpp:8566–8579). Keep GetEffects unchanged. */
export function getStoredSpellRows(gs, globalID, name) {
	return collectEffects(gs, globalID, name, true);
}

function collectEffects(gs, globalID, name, stored) {
	const game = gs.getGame();
	if (!game) return scriptError("GetEffects", "No game loaded");
	const actor = globalID > 1000 ? game.getActorByGlobalID(globalID) : game.findPC(globalID);
	if (!actor) return scriptError("GetEffects", "Actor not found", String(globalID));
	if (!actor.fxqueue)
		return scriptError("GetEffects", "Actor has no effect queue", String(globalID));
	const opcode = actor.fxqueue.resolveEffect({ name, opcode: -1 });
	if (opcode < 0) {
		Log(LogLevel.WARNING, "GUIScript", "GetEffects: unknown effect {}", name);
		return [];
	}
	const iconOf = (ref) => gs.gameData?.getSpell(ref, true)?.SpellbookIcon ?? "";
	const out = [];
	for (const fx of actor.fxqueue.effects) {
		if (fx.Opcode >>> 0 !== opcode >>> 0) continue;
		if (stored && !isLive(fx.TimingMode)) continue;
		const row = {
			Param1: fx.Parameter1,
			Param2: fx.Parameter2,
			Resource1: fx.Resource ?? "",
			Resource2: fx.Resource2 ?? "",
			Resource3: fx.Resource3 ?? "",
			Spell1Icon: iconOf(fx.Resource),
			Spell2Icon: iconOf(fx.Resource2),
			Spell3Icon: iconOf(fx.Resource3),
		};
		if (stored) {
			row.disarm = () => {
				// The queue retains expired effects until cleanup. A delayed click
				// must never select a replacement with an identical parameter.
				if (!actor.fxqueue.effects.includes(fx) || !isLive(fx.TimingMode)) return false;
				fx.TimingMode = FX_DURATION.JUST_EXPIRED;
				// GUIMG.py:662–666 also taught the release innate on creation.
				const source = fx.SourceRef;
				if (source && !actor.fxqueue.hasEffectWithSource(name, source)) {
					for (const release of ["d", "p"]) actor.spellbook.removeSpell(source + release);
				}
				return true;
			};
		}
		out.push(row);
	}
	return out;
}

/** GemRB.DispelEffect (GUIScript.cpp:8566–8579) — RemoveAllEffectsWithParam. */
export function dispelEffect(gs, globalID, name, param2) {
	const game = gs.getGame();
	if (!game) return scriptError("DispelEffect", "No game loaded");
	const actor = globalID > 1000 ? game.getActorByGlobalID(globalID) : game.findPC(globalID);
	if (!actor) return scriptError("DispelEffect", "Actor not found", String(globalID));
	if (!actor.fxqueue) return false;
	actor.fxqueue.removeAllEffectsWithParam({ name, opcode: -1 }, param2);
	return true;
}

/** GemRB.GetSpellCastOn (GUIScript.cpp:12354–12367) — objects.LastSpellOnMe resolved
 * to a resref (0xffffffff → ""). */
export function getSpellCastOn(gs, globalID) {
	const game = gs.getGame();
	if (!game) return scriptError("GetSpellCastOn", "No game loaded");
	const actor = globalID > 1000 ? game.getActorByGlobalID(globalID) : game.findPC(globalID);
	if (!actor) return scriptError("GetSpellCastOn", "Actor not found", String(globalID));
	const id = actor.objects?.LastSpellOnMe ?? 0xffffffff;
	if (id === 0xffffffff || id === -1) return "";
	return resolveSpellNameFromNumber(id) ?? "";
}

/** Control_SetFont (GUIScript.cpp:2553–2573) — resolve the resref through the font
 * cache and dispatch on ControlType: Button/Label get SetFont(font), TextArea gets
 * SetFont(font, which). Never stores the raw resref string (Button.font is a Font). */
export function controlSetFont(gs, control, fontResref, which = 0) {
	if (!control) return scriptError("SetFont", "no control");
	// Interface::GetFont (Interface.cpp:1670–1687) is the one font home; the facade carries it
	// (wave 18 W18-S5-03 — the invented `gs.cache.peekBamFont` second hop was dead).
	const font = gs?.getFont?.(fontResref) ?? null;
	if (!font) {
		Log(LogLevel.ERROR, "GUIScript", "SetFont: font {} not found", fontResref);
		return false;
	}
	if (control.ControlType === ControlType.BUTTON) control.setFont?.(font);
	else if (control.ControlType === ControlType.LABEL) control.setFont?.(font);
	else if (control.ControlType === ControlType.TEXTAREA) control.setFont?.(font, which);
	else {
		Log(LogLevel.ERROR, "GUIScript", "SetFont: unsupported control type {}", control.ControlType);
		return false;
	}
	return true;
}

/** GemRB.CountEffects (GUIScript.cpp:11877–11891; EffectQueue.cpp:326–335). */
export function countEffects(gs, globalID, name, param1, param2, resource = "", source = "") {
	const game = gs.getGame();
	if (!game) return scriptError("CountEffects", "No game loaded");
	const actor = globalID > 1000 ? game.getActorByGlobalID(globalID) : game.findPC(globalID);
	if (!actor) return scriptError("CountEffects", "Actor not found", String(globalID));
	if (!actor.fxqueue)
		return scriptError("CountEffects", "Actor has no effect queue", String(globalID));
	// An empty EffectRef name leaves opcode -1, the unsigned wildcard (:328–334).
	const opcode = name ? actor.fxqueue.resolveEffect({ name, opcode: -1 }) : 0xffffffff;
	if (opcode < 0) {
		// Port addition: upstream returns zero; log the failed lookup (rule 12).
		Log(LogLevel.WARNING, "GUIScript", "CountEffects: unknown effect {}", name);
		return 0;
	}
	return actor.fxqueue.countEffects(opcode, param1 >>> 0, param2 >>> 0, resource, source);
}

// Item/spell ext header target types (Item.h:80–87).
export const TARGET = Object.freeze({
	INVALID: 0,
	CREA: 1,
	INV: 2,
	DEAD: 3,
	AREA: 4,
	SELF: 5,
	UNKNOWN: 6,
	NONE: 7,
});

/** ActionsWindow.py:1591–1607 checks the quickslot before reading the inventory. */
export function getQuickWeapon(actor, index) {
	const slot = actor.getQuickSlot(index);
	const inventory = actor.inventory;
	return { slot, item: inventory.isSlotEmpty(slot) ? null : inventory.getSlotItem(slot) };
}

/** GemRB.SetupQuickSlot (GUIScript.cpp:10869–10889) — assign an action-bar action
 * id to a quick-slot button (0–11); -1 reverts the bar to class defaults.
 * Upstream notes this is only used in IWD2; ported for the configure-bar row (G2). */
export function setupQuickSlot(gs, actor, qslotID, actionIdx) {
	if (!actor.PCStats) {
		Log(
			LogLevel.ERROR,
			"GUIScript",
			"SetupQuickSlot: {} has no custom action bar",
			actor.getName?.() ?? actor.getGlobalID?.(),
		);
		return false;
	}
	if (qslotID === -1) {
		actor.initButtons(actor.getActiveClass(), true);
		return true;
	}
	if (qslotID < 0 || qslotID > 11) {
		Log(LogLevel.ERROR, "GUIScript", "SetupQuickSlot: quick slot ID {} outside 0-11", qslotID);
		return false;
	}
	actor.PCStats.QSlots[qslotID] = actor.gemrb2IWD2Qslot(actionIdx, qslotID);
	return true;
}

/** GemRB.SetEquippedQuickSlot (GUIScript.cpp:10958–11003). */
export function setEquippedQuickSlot(gs, actor, slot, ability = -1) {
	const inventory = actor.inventory;
	const { item } = inventory.getUsedWeapon(false);
	if (item && item.Flags & IE_INV_ITEM.CURSED) {
		gs.displaymsg.displayConstantString(HCStrings.Cursed, GUIColors.WHITE);
		return false;
	}
	const paired = gs.hasFeature(GFFlags.HAS_WEAPON_SETS) && actor.PCStats;
	if (paired) {
		const shield = inventory.getShieldSlot();
		// GUIScript.cpp:10985–10989 skips an empty or unassigned offhand.
		if (!inventory.isSlotEmpty(shield) && inventory.unEquipItem(shield, false)) {
			actor.setUsedShield("", WeaponType.WEAPON_INVALID);
		}
	}
	const feedback = actor.setEquippedQuickSlot(slot, ability);
	if (feedback !== HCStrings.count) {
		gs.displaymsg.displayConstantString(feedback, GUIColors.WHITE);
		return false;
	}
	if (paired) {
		const shield = inventory.getShieldSlot();
		if (shield !== -1) inventory.equipItem(shield);
	}
	return true;
}

/**
 * GemRB.SpellCast (GUIScript.cpp:11213–11298): positive types filter the
 * spellbook by bitmask. -1 reinitialises the spell list, -2 looks up a
 * quick spell, and -3 casts a resource directly. Self and no-target spells
 * cast at once; the rest arm GameControl's cast target mode.
 */
export function spellCast(gs, actor, type, spell, resRef = "") {
	const gc = gs.gameControl;
	// don't cast anything, just reinit the spell list
	if (type === -1) {
		actor.spellbook.clearSpellInfo();
		return true;
	}
	let spelldata = null;
	if (type === -3) {
		actor.spellbook.setCustomSpellInfo([resRef], "", 0);
		spelldata = actor.spellbook.getSpellInfo(255, 0);
	} else if (type === -2) {
		// GUIScript.cpp:11236–11247 — quick-slot index is separate from the
		// spell list. Resolve the saved resource and book against ready spells.
		const stats = actor.PCStats;
		const quickSpell = stats?.QuickSpells[spell];
		if (!quickSpell) {
			Log(LogLevel.DEBUG, "GUIScript", "SpellCast: empty quick spell slot {}", spell);
			return false;
		}
		spelldata = actor.spellbook.findSpellInfoByName(
			quickSpell,
			stats.QuickSpellBookType[spell],
		).header;
		if (!spelldata || spelldata.Target === TARGET.INVALID) {
			Log(
				LogLevel.DEBUG,
				"GUIScript",
				"SpellCast: quick spell {} is unavailable in slot {}",
				quickSpell,
				spell,
			);
			return false;
		}
	} else {
		spelldata = actor.spellbook.getSpellInfo(type, spell);
	}
	if (!spelldata) return false;
	gs.log(`Cast spell: ${spelldata.spellName} (target ${spelldata.Target})`);
	if (type > 0 && !((1 << spelldata.type) & type)) {
		gs.log("Wrong type of spell!");
		return false;
	}
	const setup = (targetTypes) =>
		gc.setupCasting(
			spelldata.spellName,
			spelldata.type,
			spelldata.level,
			spelldata.slot,
			targetTypes,
			spelldata.TargetNumber,
		);
	switch (spelldata.Target) {
		case TARGET.SELF:
			setup(GA.NO_DEAD);
			gc.tryToCast(actor, actor);
			break;
		case TARGET.NONE:
			gc.resetTargetMode(); // reset the cursor
			// this is always instant casting without spending the spell
			gs.applySpell?.(spelldata.spellName, actor, actor, 0);
			break;
		case TARGET.AREA:
			setup(GA.POINT | GA.NO_DEAD);
			break;
		case TARGET.CREA:
			setup(GA.NO_DEAD);
			break;
		case TARGET.DEAD:
			setup(0);
			break;
		default:
			gs.log(`Unhandled target type: ${spelldata.Target}`);
			return false;
	}
	return true;
}

/**
 * GemRB.UseItem (GUIScript.cpp:11366–11442): use the `header` ability of the item in
 * inventory `slot` (-1: the equipment list entry `header`; -2: quick slot `header`).
 * `forcetarget` overrides the header's target type.
 * A normal slot is the **GUI** slot number, mapped through `core->QuerySlot` exactly as
 * `:11394` does (the two differ wherever `slottype.2da` has an alias row: BG2:EE 21→17,
 * PST:EE 15→12). The port used to treat it as the engine index, so PST's float-menu
 * "use quick item" (`FloatMenuWindow.py:65` passes `21 + selected`) read a plain IVSLOT
 * row (ITEM23-F1).
 */
export function useItem(gs, actor, slot, header, forcetarget = -1) {
	const gc = gs.gameControl;
	let itemdata = new ItemExtHeader();
	let flags = 0;
	switch (slot) {
		case -1: {
			// some equipment
			const list = [];
			actor.inventory.getEquipmentInfo(list, header, 1);
			itemdata = list[0] ?? itemdata;
			break;
		}
		case -2:
			// quickslot
			actor.getItemSlotInfo(itemdata, header, -1);
			if (!itemdata.Charges) {
				gs.log("QuickItem has no charges.");
				return false;
			}
			break;
		default:
			// any normal slot — the GUI number goes through QuerySlot (:11379)
			actor.getItemSlotInfo(itemdata, gs.getGame().slotTable.querySlot(slot), header);
			flags = UI_SILENT;
			break;
	}
	let target = forcetarget;
	if (target === -1) target = itemdata.Target;
	// is there any better check for a non existent item?
	if (!itemdata.itemName) {
		gs.log("Empty slot used?");
		return false;
	}
	gs.log(`Use item: ${itemdata.itemName} header ${itemdata.headerindex} (target ${target})`);
	let count = 1;
	switch (target) {
		case TARGET.SELF:
			// pst inventory workaround to avoid another parameter
			if (gs.hasFeature?.(GFFlags.TEAM_MOVEMENT)) count += 1000;
			gc.setupItemUse(itemdata.slot, itemdata.headerindex, GA.NO_DEAD, count);
			gc.tryToCast(actor, actor);
			break;
		case TARGET.NONE:
			gc.resetTargetMode();
			actor.useItem(itemdata.slot, itemdata.headerindex, null, flags);
			break;
		case TARGET.AREA:
			gc.setupItemUse(
				itemdata.slot,
				itemdata.headerindex,
				GA.POINT | GA.NO_DEAD,
				itemdata.TargetNumber,
			);
			break;
		case TARGET.CREA:
			gc.setupItemUse(itemdata.slot, itemdata.headerindex, GA.NO_DEAD, itemdata.TargetNumber);
			break;
		case TARGET.DEAD:
			gc.setupItemUse(itemdata.slot, itemdata.headerindex, 0, itemdata.TargetNumber);
			break;
		default:
			gs.log("Unhandled target type!");
			return false;
	}
	return true;
}

// ---------------------------------------------------------------- inventory (drag & drop)

const EF_SELECTION = 128; // Interface.h:163

/** RuntimeError / AttributeError (PythonErrors.cpp): the script call fails, and says why. */
function scriptError(fn, message, data = "") {
	Log(LogLevel.ERROR, "GUIScript", "{}: {}{}", fn, message, data ? ` (${data})` : "");
	return null;
}

/** GemRB.AddNewArea (GUIScript.cpp:2643–2752). */
export function addNewArea(gs, worldmap, ref) {
	const areas = gs.gameData.loadTable(ref);
	if (!areas || !worldmap)
		return scriptError("AddNewArea", "Area table or world map unavailable", ref);
	const linkColumns = [9, 12, 11, 10]; // serialized order in WMPAreaEntry
	for (let i = 0; i < areas.getRowCount(); i++) {
		const area = areas.queryField(i, 0);
		const entry = new WMPAreaEntry();
		entry.AreaName = area;
		entry.AreaResRef = area;
		entry.ScriptName = areas.queryField(i, 1);
		entry.setAreaStatus(areas.queryFieldSigned(i, 2), BitOp.SET);
		entry.IconSeq = areas.queryFieldSigned(i, 3);
		entry.pos = new Point(areas.queryFieldSigned(i, 4), areas.queryFieldSigned(i, 5));
		entry.LocCaptionName = areas.queryFieldAsStrRef(i, 6);
		entry.LocTooltipName = areas.queryFieldAsStrRef(i, 7);
		let index = worldmap.getLinkCount();
		// The table names these columns N/E/S/W; the enum iterates N/W/S/E.
		entry.AreaLinksCount = linkColumns.map((col) => areas.queryFieldUnsigned(i, col));
		entry.AreaLinksIndex = entry.AreaLinksCount.map((count) => {
			const start = index;
			index += count;
			return start;
		});
		const local = index - worldmap.getLinkCount();
		const total = local + areas.queryFieldSigned(i, 13);
		const links = gs.gameData.loadTable(areas.queryField(i, 8));
		if (!links || links.getRowCount() !== total)
			return scriptError("AddNewArea", "Invalid links table", area);
		const areaIndex = worldmap.getEntryCount();
		worldmap.addAreaEntry(entry);
		for (let j = 0; j < total; j++) {
			const dest = worldmap.getArea(links.queryField(j, 0));
			const dir = links.queryFieldUnsigned(j, 10, 8);
			if (!dest || dir >= WMPDirection.count)
				return scriptError("AddNewArea", "Cannot establish area link", area);
			const destIndex = worldmap.area_entries.indexOf(dest);
			const link = new WMPAreaLink();
			link.DirectionFlags = links.queryFieldSigned(j, 1);
			link.DestEntryPoint = links.queryField(j, 2);
			link.DistanceScale = links.queryFieldSigned(j, 3);
			link.EncounterChance = links.queryFieldSigned(j, 4);
			// The source uses the area row for all encounter resrefs.
			link.EncounterAreaResRef = link.EncounterAreaResRef.map((_, k) => {
				const encounter = links.queryField(i, 5 + k);
				return encounter === "*" ? "" : encounter;
			});
			if (j < local && dir !== WMPDirection.NONE) {
				link.AreaIndex = areaIndex;
				worldmap.insertAreaLink(destIndex, dir, link);
			} else {
				link.AreaIndex = destIndex;
				worldmap.addAreaLink(link);
			}
		}
	}
}

/** ConsolidateLoot (GUIScript.cpp:8007–8029). */
export function consolidateLoot(gs) {
	const game = gs.getGame();
	const pc = game?.getFirstSelectedPC(true);
	const map = game?.getCurrentArea();
	if (!pc || !map)
		return scriptError("ConsolidateLoot", "No selected party member or current area");
	// GUIScript.cpp:8018–8030 — upstream's order is Merge → GetPile → SetCurrentContainer →
	// GenerateAction("UseContainer()") → CommandActor; the action is built last, so a
	// resolution failure cannot leave the piles unmerged. The port generated it first and
	// returned early, which scattered the loot (LANEA/B-F2, r2108).
	map.moveVisibleGroundPiles(pc.Pos);
	const pile = map.getPile(pc.Pos);
	if (!pile)
		return scriptError("ConsolidateLoot", "Could not create ground pile", map.getScriptName());
	gs.setCurrentContainer(pc, pile);
	const action = gs.generateAction("UseContainer()");
	if (!action) return scriptError("ConsolidateLoot", "UseContainer action unavailable");
	pc.commandActor(action);
	return true;
}

/** Feedback for CanUseItemType: HCStrings, or a custom strref when `custom` (Interface.cpp:2929–3015). */
function sayTo(gs) {
	return (str, custom = false) => {
		if (custom) gs.displaymsg?.displayStringRef(str, gs.displaymsg.getColor(GUIColors.WHITE));
		else gs.displaymsg?.displayConstantString(str, GUIColors.WHITE);
	};
}

/** UsedItemType (GUIScript.cpp:77–83) rows from item_use.2da, read once (ReadUsedItems, :7776–7802). */
const usedItemsByGameData = new WeakMap();
function readUsedItems(gs) {
	const usedItems = [];
	usedItemsByGameData.set(gs.gameData, usedItems);
	const table = gs.gameData.loadTable("item_use", true);
	if (!table) return usedItems;
	for (let i = 0; i < table.getRowCount(); i++) {
		const username = table.queryField(i, 0);
		usedItems.push({
			itemname: table.getRowName(i).toUpperCase(),
			username: username === "*" ? "" : username,
			// this is an strref, potentially more than one
			feedback: String(table.queryField(i, 1))
				.split(",")
				.map((ref) => Number.parseInt(ref, 10) >>> 0),
			// 1 named actor cannot remove it, 2 anyone else cannot equip it, 4 can only swap it,
			// 8/16 (pst) eye/ear slots only
			flags: table.queryFieldSigned(i, 2),
		});
	}
	return usedItems;
}

/** CRI (GUIScript.cpp CheckRemoveItem actions). */
export const CRI = Object.freeze({ Remove: 0, Equip: 1, Swap: 2, RemoveForSwap: 3 });

/** CheckRemoveItem (GUIScript.cpp:9239–9292): 1 when the actor's liking keeps the item put. */
export function checkRemoveItem(gs, actor, si, action) {
	const usedItems = usedItemsByGameData.get(gs.gameData) ?? readUsedItems(gs);
	for (const used of usedItems) {
		if (!used.itemname || used.itemname !== si.ItemResRef.toUpperCase()) continue;
		// true if names don't match
		const nomatch =
			used.username !== "" &&
			used.username.toLowerCase() !== String(actor.getScriptName()).toLowerCase();
		switch (action) {
			case CRI.Remove: // the named actor cannot remove it
				if (!(used.flags & 1) || nomatch) continue;
				break;
			case CRI.Equip: // the named actor can equip it
				if (!(used.flags & 2) || !nomatch) continue;
				break;
			case CRI.Swap: // the named actor can swap it
				if (!(used.flags & 4) || !nomatch) continue;
				break;
			case CRI.RemoveForSwap:
				// cannot remove it except when initiating a swap (plain inventory slots)
				if (!(used.flags & 1) || used.flags & 4) continue;
				break;
		}
		const feedback = used.feedback[RAND(0, used.feedback.length - 1)];
		// DisplayString(strref, GUIColors::WHITE, STRING_FLAGS::SOUND): the sound flag is a no-op seam
		gs.displaymsg?.displayStringRef(feedback, gs.displaymsg.getColor(GUIColors.WHITE));
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"{} refuses to give up {}",
			actor.getScriptName(),
			si.ItemResRef,
		);
		return 1;
	}
	return 0;
}

/** CheckEyeEarMatch (GUIScript.cpp:9294–9316): pst's eye and ear slots share one type. */
function checkEyeEarMatch(gs, newItem, slot) {
	const usedItems = usedItemsByGameData.get(gs.gameData) ?? readUsedItems(gs);
	for (const used of usedItems) {
		if (used.itemname && used.itemname !== newItem.ItemResRef.toUpperCase()) continue;
		if (used.flags & 8) return slot === 1; // eye/left ear/helmet
		if (used.flags & 16) return slot === 7; // right ear/caleidoscope
		return true;
	}
	return true;
}

/** TryToUnequip (GUIScript.cpp:9318–9351): take an item out of a slot unless it is stuck. */
function tryToUnequip(gs, actor, slot, count) {
	// we should use getslotitem, because getitem would remove the item from the inventory!
	const si = actor.inventory.getSlotItem(slot);
	if (!si) return null;
	// it is always possible to put these items into the inventory
	const isdragging = getDraggedItem(gs.gameData) !== null;
	const slots = gs.getGame().slotTable;
	if (slots.querySlotType(slot) & SLOT.INVENTORY) {
		if (checkRemoveItem(gs, actor, si, CRI.RemoveForSwap)) return null;
	} else if (checkRemoveItem(gs, actor, si, isdragging ? CRI.Swap : CRI.Remove)) {
		return null;
	}
	if (!actor.inventory.unEquipItem(slot, false)) {
		// Item is currently undroppable/cursed
		const why = si.Flags & IE_INV_ITEM.CURSED ? HCStrings.Cursed : HCStrings.CantDropItem;
		gs.displaymsg?.displayConstantString(why, GUIColors.WHITE);
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"{} can't unequip {} from slot {}",
			actor.getScriptName(),
			si.ItemResRef,
			slot,
		);
		return null;
	}
	return actor.inventory.removeItem(slot, count);
}

/** The file-static DragItem (GUIScript.cpp:9226–9238). */
function dragCREItem(gs, si) {
	if (!si) return;
	coreDragItem(si, gs.gameData);
}

/** GemRB.IsDraggingItem (GUIScript.cpp:9648–9651). */
export function isDraggingItem(gs) {
	return getDraggedItem(gs.gameData) !== null;
}

/**
 * GemRB.DragItem (GUIScript.cpp:9370–9434): lift `slot` (GUI slot number, or a pile index
 * with `type`) onto the cursor. Gold is banked instead. Item sounds are skipped (sound is a
 * no-op seam for now).
 */
export function dragItem(gs, actor, slot, count = 0, type = 0) {
	// FIXME upstream: we should drop the dragged item in place of the current item
	if (getDraggedItem(gs.gameData)) {
		Log(LogLevel.DEBUG, "GUIScript", "DragItem ignored: an item is already on the cursor");
		return;
	}
	if (!actor) return scriptError("DragItem", "Actor not found!");
	const game = gs.getGame();
	let si;
	if (type) {
		const map = actor.getCurrentArea();
		if (!map) return scriptError("DragItem", "No current area!", actor.getScriptName());
		const cc = map.getPile(actor.Pos);
		if (!cc) return scriptError("DragItem", "No current container!", actor.getScriptName());
		si = cc.removeItem(slot, count);
	} else {
		const slots = game.slotTable;
		if (slot >>> 0 > slots.slots.length - 1) return scriptError("DragItem", "Invalid slot", slot);
		si = tryToUnequip(gs, actor, slots.querySlot(slot), count);
		actor.refreshEffects();
		actor.reinitQuickSlots();
		gs.setEventFlag(EF_SELECTION);
	}
	if (!si) {
		Log(LogLevel.DEBUG, "GUIScript", "DragItem: nothing could be lifted from slot {}", slot);
		return;
	}
	// if res is positive, it is gold!
	const res = canMoveItem(si, { hasFeature: gs.hasFeature, goldResRef: gs.gameData.GoldResRef });
	if (res > 0) {
		game.addGold(res);
		return;
	}
	coreDragItem(si, gs.gameData);
}

/**
 * GemRB.DropDraggedItem (GUIScript.cpp:9462–9634): put the cursor item into `slot` (GUI slot
 * number), or -1 any equippable slot, -2 the ground pile, -3 any inventory slot.
 * @returns {number|null} ASI result (0 failed, 1 partial, 2 success, 3 swapped), or `null`
 *   when nothing is on the cursor — `Py_RETURN_NONE` at GUIScript.cpp:9469–9471.
 */
export function dropDraggedItem(gs, actor, slot) {
	const dragged = getDraggedItem(gs.gameData);
	if (!dragged) {
		// :9469–9471 — `if (!core->GetDraggedItem()) { Py_RETURN_NONE; }`: the binding
		// answers None, not 0 (the log is a rule-12 port addition).
		Log(LogLevel.DEBUG, "GUIScript", "DropDraggedItem: nothing is being dragged");
		return null;
	}
	// GUIScript.cpp:9473–9477 — Label* l = core->GetMessageLabel(); if (l) l->SetText("")
	// clears the temporary contents, not the whole MSGWIN history. The port called an
	// unsupplied `gs.clearMessageLabel` seam, so the label kept its text (r1499).
	getMessageLabel()?.setText("");
	const game = gs.getGame();
	if (!actor) {
		scriptError("DropDraggedItem", "Actor not found!");
		return ASI.FAILED;
	}
	if (slot === -2) {
		const map = actor.getCurrentArea();
		if (!map) return scriptError("DropDraggedItem", "No current area!") ?? ASI.FAILED;
		const cc = map.getPile(actor.Pos);
		if (!cc) return scriptError("DropDraggedItem", "No current container!") ?? ASI.FAILED;
		const res = cc.addItem(dragged.item);
		// Whole amount was placed
		if (res === ASI.SUCCESS) releaseDraggedItem(gs.gameData);
		return res;
	}
	const slots = game.slotTable;
	let Slot = slot;
	let slottype;
	let effect;
	switch (slot) {
		case -1: // anything but inventory
			slottype = ~SLOT.INVENTORY;
			effect = 1;
			break;
		case -3: // only inventory
			slottype = -1;
			effect = 0;
			break;
		default:
			Slot = slots.querySlot(slot);
			// GUIScript.cpp:9504 `int Slottype, Effect;` → :9518 assigns the ieDword
			// QuerySlotType answer to an int, so the shipped slottype.2da's `-1` (every
			// backpack row) stays **-1**. Kept as `0xFFFFFFFF` it reads as "an equip slot
			// with every bit set": the cursed gate at :9549 stopped being skipped and
			// CanUseItemType lost its `-1 → SLOT_INVENTORY` shortcut, so potions and misc
			// items could not be dragged between backpack slots at all (r2112 DRAG22-F1).
			slottype = slots.querySlotType(Slot) | 0;
			effect = slots.querySlotEffects(Slot);
	}
	// too far away?
	const maxPassingDistance = gs.gameData.getMiscRule("MAX_DRAGGING_DISTANCE");
	// FindPC(GetSelectedPCSingle()): the port's GetSelectedPCSingle already returns the actor
	const current = game.getSelectedPCSingle();
	if (
		current &&
		current !== actor &&
		(actor.getCurrentArea() !== current.getCurrentArea() ||
			squaredPersonalDistanceScriptables(actor, current) > maxPassingDistance * maxPassingDistance)
	) {
		gs.displaymsg?.displayConstantString(HCStrings.TooFarAway, GUIColors.WHITE);
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"DropDraggedItem: {} is too far away",
			actor.getScriptName(),
		);
		return ASI.FAILED;
	}
	const slotitem = dragged.item;
	const item = gs.gameData.getItem(slotitem.ItemResRef);
	if (!item) {
		scriptError("DropDraggedItem", "no ITM for the dragged item", slotitem.ItemResRef);
		return ASI.FAILED;
	}
	const ranged = item.getWeaponHeader(true) != null;
	// GUIScript.cpp:9533→:9582 — `getItem` hands out a reference-counted Item and *every*
	// exit owes it a FreeItem (GameData.cpp:174–177): the four refusals free on their own
	// path, and :9554 frees once for everything after CanUseItemType. The closure keeps it
	// to exactly one release however many branches run (INV-30).
	let released = false;
	const releaseItem = () => {
		if (released) return;
		released = true;
		gs.gameData.freeItem(item, slotitem.ItemResRef, false);
	};
	const refuse = (hc, why) => {
		releaseItem();
		gs.displaymsg?.displayConstantString(hc, GUIColors.WHITE);
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"DropDraggedItem {} into slot {}: {}",
			slotitem.ItemResRef,
			Slot,
			why,
		);
		return ASI.FAILED;
	};
	// can't equip item because of similar already equipped
	if (effect && item.ItemExcl & actor.inventory.getEquipExclusion(Slot)) {
		return refuse(HCStrings.ItemExclusion, "an exclusive item is equipped");
	}
	if (slottype !== -1 && slottype & SLOT.WEAPON) {
		// upstream passes Effect as GetUsedWeapon's slot out-param; nothing reads it afterwards
		const { item: weapon } = actor.inventory.getUsedWeapon(false);
		if (weapon && weapon.Flags & IE_INV_ITEM.CURSED)
			return refuse(HCStrings.Cursed, "the weapon is cursed");
	}
	// can't equip item because it is not identified
	if (slottype === SLOT.ITEM && !(slotitem.Flags & IE_INV_ITEM.IDENTIFIED)) {
		const eh = item.getExtHeader(0);
		if (eh?.IDReq) return refuse(HCStrings.ItemNeedsId, "it needs identifying");
	}
	// it is always possible to put these items into the inventory
	if (!(slottype & SLOT.INVENTORY) && checkRemoveItem(gs, actor, slotitem, CRI.Equip)) {
		releaseItem();
		return ASI.FAILED;
	}
	// CanUseItemType will check actor's class bits too
	slottype =
		gs.itemTypes.canUseItemType(slottype, item, actor, true, false, sayTo(gs)) & SLOT.UMD_MASK;
	// the drop sound needs the item, so resolve it before the release (:9560)
	const dropSound = slottype ? overrideSound(gs, slotitem.ItemResRef, IS_DROP) : "";
	// :9554 — "freeing the item before returning", the one release for every later exit
	releaseItem();
	if (!slottype) {
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"DropDraggedItem {}: {} can't use it in slot {}",
			slotitem.ItemResRef,
			actor.getScriptName(),
			Slot,
		);
		return ASI.FAILED;
	}
	let res = actor.inventory.addSlotItem(slotitem, Slot, slottype, ranged);
	if (res) {
		// release it only when fully placed
		if (res === ASI.SUCCESS) releaseDraggedItem(gs.gameData);
		// EquipItem (in AddSlotItem) already called RefreshEffects
		actor.reinitQuickSlots();
	} else if (Slot >= 0) {
		// couldn't place item there, try swapping (only if slot is explicit); swapping won't cure this
		const msg = actor.inventory.whyCantEquip(Slot, slotitem.Flags & IE_INV_ITEM.TWOHANDED, ranged);
		if (msg !== HCStrings.count) return refuse(msg, "WhyCantEquip");
		// pst: also check TNO earing/eye silliness: both share the same slot type
		if (slottype === 1 && !checkEyeEarMatch(gs, slotitem, Slot)) {
			return refuse(HCStrings.WrongItemType, "eye/ear mismatch");
		}
		const tmp = tryToUnequip(gs, actor, Slot, 0);
		if (tmp) {
			// GemRB expects the newly emptied slot to accept the replacement.
			if (actor.inventory.addSlotItem(slotitem, Slot, slottype, ranged) !== ASI.SUCCESS) {
				actor.inventory.addSlotItem(tmp, Slot);
				actor.refreshEffects();
				actor.reinitQuickSlots();
				return refuse(HCStrings.WrongItemType, "replacement failed after unequipping");
			}
			releaseDraggedItem(gs.gameData);
			dragCREItem(gs, tmp);
			// switched items, not returned by normal AddSlotItem
			res = ASI.SWAPPED;
			actor.refreshEffects();
			actor.reinitQuickSlots();
			gs.setEventFlag(EF_SELECTION);
		} else {
			res = ASI.FAILED;
		}
	} else {
		// :9605–9607 — the message only; the failure is `res` itself, and the drop sound
		// still plays below (upstream does not return here)
		gs.displaymsg?.displayConstantString(HCStrings.InventoryFull, GUIColors.WHITE);
		res = ASI.FAILED;
	}
	if (dropSound) {
		if (gs.playSound) gs.playSound(dropSound);
		else
			Log(LogLevel.DEBUG, "GUIScript", "drop sound {} skipped (audio is a host seam)", dropSound);
	}
	return res;
}

/** GemRB.GetSlotType (GUIScript.cpp:5667–5715); `actor` hides unassigned quick weapon slots. */
export function getSlotType(gs, idx, actor = null) {
	const slots = gs.getGame().slotTable;
	if (idx === -1) return { Count: slots.slots.length - 1 };
	let tmp = slots.querySlot(idx);
	if (slots.querySlotEffects(idx) === SLOT_EFFECT.ALIAS) tmp = idx;
	const dict = {
		Slot: tmp,
		Type: slots.querySlotType(tmp) | 0,
		ID: slots.querySlotID(tmp) | 0,
		Tip: slots.querySlotTip(tmp) | 0,
		Flags: slots.querySlotFlags(tmp) | 0,
		ResRef: slots.querySlotResRef(tmp),
		Effects: slots.querySlotEffects(tmp),
	};
	// see if the actor shouldn't have some slots displayed
	if (actor?.PCStats) {
		const weaponSlot = Inventory.getWeaponSlot();
		if (
			tmp >= weaponSlot &&
			tmp <= weaponSlot + 3 &&
			actor.getQuickSlot(tmp - weaponSlot) === 0xffff
		) {
			dict.ResRef = "";
		}
	}
	return dict;
}

/** The CREItem dict of GetSlotItem (GUIScript.cpp:8856–8899) and GetContainerItem (GUIScript.cpp:6833–6880). */
function itemDict(ci) {
	return {
		ItemResRef: ci.ItemResRef,
		Usages0: ci.Usages[0],
		Usages1: ci.Usages[1],
		Usages2: ci.Usages[2],
		Flags: ci.Flags,
	};
}

/**
 * GemRB.GetSlotItem(globalID, idx[, translated]) (GUIScript.cpp:8856–8899).
 *
 * The two index spaces are the whole law: `GemRB.GetSlots` answers slot-TABLE ROWS
 * (`:9048` pushes the loop index) while the inventory is keyed by slot ID, so the
 * binding translates through `core->QuerySlot` unless the caller says the index is
 * already translated (`:8870`). The dict carries `Slot` (the index as passed),
 * `Header` (`PCStats->GetHeaderForSlot`, :8872) and `LauncherSlot` (:8874–8877, reset
 * to 0 when it is the fist slot). `globalID` 0 reads the dragged item (:8867–8869).
 */
export function getSlotItem(gs, actor, idx, translated = false) {
	if (!actor) {
		const dragged = getDraggedItem(gs.gameData);
		return dragged ? { ...itemDict(dragged.item), Slot: idx, LauncherSlot: 0 } : null;
	}
	const slot = translated ? idx : gs.getGame().slotTable.querySlot(idx);
	const si = actor.inventory.getSlotItem(slot);
	if (!si) return null;
	let launcherSlot = actor.inventory.findSlotRangedWeapon?.(slot) ?? 0;
	if (launcherSlot === Inventory.getFistSlot()) launcherSlot = 0;
	const header = actor.PCStats?.getHeaderForSlot?.(slot) ?? -1;
	return { ...itemDict(si), Slot: idx, Header: header, LauncherSlot: launcherSlot };
}

/** GetContainer (GUIScript.cpp:6771–6805) — the current container, or the pile
 * at the actor's feet when autoselect is set. PartyID 0 resolves the first
 * selected PC first, so the no-actor call still has an owner for the pile. */
export function getContainer(gs, actor = null, autoselect = 0) {
	const pc = actor ?? gs.getGame()?.getFirstSelectedPC(false) ?? null;
	if (!pc) return scriptError("GetContainer", "Actor not found!");
	let container;
	if (autoselect) {
		// autoselect works only with piles
		const map = pc.getCurrentArea();
		if (!map) return scriptError("GetContainer", "No current area!", pc.getScriptName());
		container = map.getPile(pc.Pos);
	} else {
		container = gs.getCurrentContainer() ?? null;
	}
	if (!container) return scriptError("GetContainer", "No current container!");
	return { Type: container.containerType, ItemCount: container.inventory.getSlotCount() };
}

/** GemRB.GetContainerItem(pc, index) (GUIScript.cpp:6833–6873) from the pile at
 * the actor's feet, or from the current container when no actor is given. */
export function getContainerItem(gs, actor, index) {
	let container;
	if (actor) {
		const map = actor.getCurrentArea();
		if (!map) return scriptError("GetContainerItem", "No current area!", actor.getScriptName());
		container = map.getPile(actor.Pos);
	} else {
		container = gs.getCurrentContainer() ?? null;
	}
	if (!container) return scriptError("GetContainerItem", "No current container!");
	if (index >= container.inventory.getSlotCount()) return null; // GUIScript.cpp:6854
	// GUIScript.cpp:6854 guards the upper bound only, and a negative `index` reaches
	// Inventory::GetSlotItem(ieDword) → InvalidSlot, which is fatal upstream. The port must
	// answer `None` (a GUI script cannot be crashed by a bad index) and name the caller's bug
	// instead of folding it into the silent `None` arm (rule 12, C-R25-1, r2115).
	if (index < 0) {
		Log(
			LogLevel.WARNING,
			"GUIScript",
			"GetContainerItem: negative index {} (upstream InvalidSlot is fatal)",
			index,
		);
		return null;
	}
	const ci = container.inventory.getSlotItem(index);
	const item = gs.gameData.getItem(ci.ItemResRef, true);
	if (!item) {
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"Cannot find container ({}) item {}!",
			container.getScriptName(),
			ci.ItemResRef,
		);
		return null;
	}
	const identified = Boolean(ci.Flags & IE_INV_ITEM.IDENTIFIED);
	const dict = {
		...itemDict(ci),
		ItemName: item.getItemName(identified),
		ItemDesc: item.getItemDesc(identified),
	};
	// GUIScript.cpp:6878 — the projection is plain data, so the Item reference is released
	// before it returns (INV-33)
	gs.gameData.freeItem(item, ci.ItemResRef, false);
	return dict;
}

/**
 * GemRB.GetSlots(pc, SlotType, Flag) (GUIScript.cpp:9012–9069) — the member
 * slots matching the type mask; Flag <0 empty, 0 all, >0 filled (default).
 * Returns the slot-table ROW indices (GetSlotItem's untranslated form).
 */
export function getSlots(gs, actor, slotType, flag = 1) {
	const slots = gs.getGame().slotTable;
	const indices = [];
	const maxCount = slots.slots.length; // core->SlotTypes
	for (let i = 0; i < maxCount; i++) {
		const id = slots.querySlot(i);
		if ((slots.querySlotType(id) & slotType) !== slotType) continue;
		const slot = actor.inventory.getSlotItem(id);
		if (flag) {
			if (flag < 0 && slot) continue;
			if (flag > 0 && !slot) continue;
		}
		indices.push(i);
	}
	return indices;
}

/** GemRB.CreateItem (GUIScript.cpp:9732–9770). The input is a slot-table row. */
export function createItem(gs, actor, ref, row = -1, count = 1, charge1 = 0, charge2 = 0) {
	const inventory = actor.inventory;
	const slot =
		row === -1
			? inventory.findCandidateSlot(SLOT.INVENTORY, 0)
			: gs.getGame().slotTable.querySlot(row);
	if (slot === -1) {
		const map = actor.getCurrentArea();
		if (!map) return scriptError("CreateItem", "No free inventory slot or area for item", ref);
		const item = new CREItem();
		if (createItemCore(item, ref, count, charge1, charge2, 0, inventory.svc())) {
			map.addItemToLocation(actor.Pos, item);
		}
		return;
	}
	inventory.setSlotItemRes(ref, slot, count, charge1, charge2);
	inventory.equipItem(slot);
	actor.reinitQuickSlots();
}

/**
 * GemRB.ChangeContainerItem(PartyID, slot, action) (GUIScript.cpp:6924–7028) —
 * action 0 moves the PC's slot item into the container, 1 takes it back.
 * Sound playback is the host seam (the boot plan skips sounds).
 */
export function changeContainerItem(gs, globalId, slot, action) {
	const game = gs.getGame();
	let actor;
	let container;
	if (globalId) {
		actor = globalId > 1000 ? game.getActorByGlobalID(globalId) : game.findPC(globalId);
		if (!actor) return scriptError("ChangeContainerItem", "Actor not found!");
		const map = actor.getCurrentArea();
		if (!map) return scriptError("ChangeContainerItem", "No current area!", actor.getScriptName());
		// GUIScript.cpp:6947 — `map->TMap->GetContainer(actor->Pos, IE_CONTAINER_PILE)` is a
		// *lookup*, not `Map::GetPile` (:3238–3255), which creates the pile on a miss: through
		// getPile the "No current container!" refusal below (:6955–6957) was unreachable and a
		// miss silently materialised an empty `heap_x.y` and moved the PC's item into it
		// (found-issues INV-5).
		container = map.tileMap?.getContainer(actor.Pos, IE_CONTAINER_PILE) ?? null;
	} else {
		actor = game.getFirstSelectedPC(false);
		container = gs.getCurrentContainer() ?? null;
	}
	if (!actor) return scriptError("ChangeContainerItem", "Actor not found!");
	if (!container) return scriptError("ChangeContainerItem", "No current container!");

	const moveOpts = { hasFeature: gs.hasFeature, goldResRef: gs.gameData.GoldResRef };
	let si;
	let sound = "";
	if (action) {
		// get stuff from the container
		if (slot < 0 || slot >= container.inventory.getSlotCount())
			return scriptError("ChangeContainerItem", "Invalid Container slot!");
		si = container.inventory.getSlotItem(slot);
		const res = canMoveItem(si, moveOpts);
		if (!res) {
			Log(LogLevel.MESSAGE, "GUIScript", "Cannot move item, it is undroppable!");
			return null;
		}
		// check for full inventory up front to prevent unnecessary shuffling
		if (res === -1 && actor.inventory.findCandidateSlot(SLOT.INVENTORY, 0, si.ItemResRef) === -1) {
			return null;
		}
		// Container::RemoveItem refreshes the pile's ground icons (Container.cpp:93–101)
		si = container.removeItem(slot, 0);
		if (!si) {
			Log(LogLevel.WARNING, "GUIScript", "Cannot move item, there is something weird!");
			return null;
		}
		sound = overrideSound(gs, si.ItemResRef, IS_DROP);
		if (res !== -1) {
			// `game->PartyGold += res` on an ieDword (GUIScript.cpp:6991) — no narrow, no feedback
			// message (unlike AddGold) and the sum wraps at 32 bits (rule 26).
			game.partyGold = (game.partyGold + res) >>> 0; // it is gold!
		} else {
			const added = actor.inventory.addSlotItem(si, SLOT_ONLYINVENTORY);
			if (added !== ASI.SUCCESS) container.addItem(si); // put it back
		}
	} else {
		// put stuff in the container
		const pcSlot = gs.getGame().slotTable.querySlot(slot);
		const pcItem = actor.inventory.getSlotItem(pcSlot);
		if (!pcItem) {
			// upstream would dereference the empty slot; rule 12 names it instead
			Log(LogLevel.WARNING, "GUIScript", "Cannot move item, slot {} is empty!", slot);
			return null;
		}
		const res = canMoveItem(pcItem, moveOpts);
		if (!res) {
			Log(LogLevel.MESSAGE, "GUIScript", "Cannot move item, it is undroppable!");
			return null;
		}
		si = actor.inventory.removeItem(pcSlot);
		if (!si) {
			Log(LogLevel.WARNING, "GUIScript", "Cannot move item, there is something weird!");
			return null;
		}
		sound = overrideSound(gs, si.ItemResRef, IS_GET);
		actor.reinitQuickSlots();
		if (res !== -1) {
			// GUIScript.cpp:7015 — same ieDword sum as the withdraw arm above.
			game.partyGold = (game.partyGold + res) >>> 0; // it is gold!
		} else {
			container.addItem(si); // Container::AddItem refreshes pile ground icons
		}
	}
	if (sound) {
		if (gs.playSound) gs.playSound(sound);
		else Log(LogLevel.DEBUG, "GUIScript", "item sound {} skipped (audio is a host seam)", sound);
	}
	return null;
}

/** IS_DROP / IS_GET (GUIScript.cpp:86–87) — the GetItemSound direction. */
const IS_DROP = 0;
const IS_GET = 1;

/** OverrideSound (GUIScript.cpp:6883–6900): the PST pick/drop sound override
 * columns win on builds with HAS_PICK_SOUND, otherwise item sounds.2da decides. */
function overrideSound(gs, itemRef, col) {
	const item = gs.gameData.getItem(itemRef);
	if (!item) return "";
	const candidate = col === IS_DROP ? item.ReplacementItem : item.DescriptionIcon;
	let sound = "";
	if (gs.hasFeature?.(GFFlags.HAS_PICK_SOUND) && candidate) sound = candidate;
	else sound = gs.gameData.getItemSound(item.ItemType, item.AnimationType, col)?.sound ?? "";
	// GUIScript.cpp:6897 — OverrideSound releases before returning the ResRef (INV-34)
	gs.gameData.freeItem(item, itemRef, false);
	return sound;
}

/** GemRB.LeaveContainer (GUIScript.cpp:6744–6748) — close the current container. */
export function leaveContainer(gs) {
	gs.closeCurrentContainer?.();
}

/** Pixels an icon leaves free in its button: 49 wide in the original's 54-pixel action button. */
const ICON_MARGIN = 5;

/**
 * An item icon with the original's room around it. Port deviation (rule 25; ICONHALF-1):
 * the EE icons are up to 62 pixels wide and taller than the slot; the original scales those down
 * smoothly, measured on tests/pictures/originals/bg2-ee, and leaves smaller ones as they are.
 */
export function fitItemIcon(btn, icon) {
	const { w, h } = btn.frame ?? {};
	if (!icon?.Frame || !VideoDriver || !(w > ICON_MARGIN && h > ICON_MARGIN)) return icon;
	return VideoDriver.spriteFit(icon, w - ICON_MARGIN, h - ICON_MARGIN);
}

/**
 * SetItemIcon (GUIScript.cpp:6531–6608), the Which 0/1 inventory-icon cases and the
 * extended-header use icons. Tooltip and F-key binding are left to the caller.
 */
/** GetUsedWeaponIcon (GUIScript.cpp:6480–6490) — melee/ranged ability icon. */
function getUsedWeaponIcon(gs, item, which) {
	const ieh = item.getWeaponHeader(false) ?? item.getWeaponHeader(true);
	return gs.gameData.getAnySprite(ieh ? ieh.UseIcon : item.ItemIcon, -1, which, true);
}

/** GemRB_Button_SetItemIcon (GUIScript.cpp:6610–6626) — the item icon in its cycle
 * (`which`), optional tooltip/hotkey and the stacked second/third icons.
 * — verified, unit-tested (r1882-inventory-icons.test.js) for the `bam3ResRef`
 * third icon (:6585–6588); the `which` cycles are pinned by the GUI window suites. */
export function setItemIcon(
	gs,
	btn,
	itemResRef,
	which = 0,
	tooltip = 0,
	functionKey = 0,
	item2ResRef = "",
	bam3ResRef = "",
) {
	if (!btn) return scriptError("SetItemIcon", "no button");
	if (!itemResRef) {
		btn.setPicture(null);
		return null;
	}
	const item = gs.gameData.getItem(itemResRef, true);
	if (!item) {
		Log(LogLevel.WARNING, "GUIScript", "SetItemIcon: no ITM {}", itemResRef);
		btn.setPicture(null);
		return null;
	}
	btn.setFlags(ButtonFlags.PICTURE, BitOp.OR);
	let picture = null;
	let setpicture = true;
	if (which === 0 || which === 1) {
		picture = gs.gameData.getAnySprite(item.ItemIcon, -1, which, true);
	} else if (which === 2) {
		btn.setPicture(null);
		for (let i = 0; i < 4; i++) {
			const part = gs.gameData.getAnySprite(item.DescriptionIcon, -1, i, true);
			if (part) btn.stackPicture(part);
		}
		setpicture = false;
	} else if (which === 4 || which === 5) {
		// GUIScript.cpp:6568–6586 — weapon icon, projectile stacked beneath
		picture = getUsedWeaponIcon(gs, item, which - 4);
		if (item2ResRef) {
			btn.setPicture(null);
			const item2 = gs.gameData.getItem(item2ResRef, true);
			if (item2) {
				const picture2 = gs.gameData.getAnySprite(item2.ItemIcon, -1, which - 4, true);
				if (picture2) btn.stackPicture(fitItemIcon(btn, picture2));
				// GUIScript.cpp:6581 — the second item's reference is released right here
				gs.gameData.freeItem(item2, item2ResRef, false);
			}
			if (picture) btn.stackPicture(fitItemIcon(btn, picture));
			setpicture = false;
		}
	} else if (which === 3) {
		// GUIScript.cpp:6553–6557 — `case 2` falls through to `case 3`, whose whole job is
		// `setpicture = false`: the stacked description icons stay on the button. Treating 3
		// as unported fell through to `btn.setPicture(null)` and wiped them.
		setpicture = false;
		picture = null;
	} else if (which >= 6) {
		const eh = item.getExtHeader(which - 6);
		if (eh) picture = gs.gameData.getAnySprite(eh.UseIcon, -1, 0, true);
	} else {
		Log(LogLevel.WARNING, "GUIScript", "SetItemIcon: icon type {} not ported", which);
	}
	if (setpicture) btn.setPicture(fitItemIcon(btn, picture));
	if (tooltip) {
		// GUIScript.cpp:6596 — resolve the item name strref before setting the tooltip.
		setViewTooltip(gs, btn, item.getItemName(tooltip === 2));
		// GUIScript.cpp:6597 — SetHotKey(GEM_FUNCTIONX(Function), 0, true), only
		// with a tooltip (w8 V3).
		btn.setHotKey?.(0x8f + functionKey, 0, true);
	}
	// GUIScript.cpp:6603–6606 — the optional third icon stacked over the item icon
	// (the IWD2 magical shimmer, "STORTIN3" in UpdateInventorySlot).
	if (bam3ResRef) {
		const picture3 = gs.gameData.getAnySprite(bam3ResRef, -1, 0, true);
		if (picture3) btn.stackPicture(picture3);
	}
	// GUIScript.cpp:6605 — one FreeItem for every SetItemIcon exit (INV-32); no caller uses
	// the returned object, and the icon sprites above are already resolved.
	gs.gameData.freeItem(item, itemResRef, false);
	return item;
}

/** GemRB.Button_SetSprites (GUIScript.cpp:2387–2420): one BAM cycle's four state frames. */
export function setSprites(gs, btn, resref, cycle, unpressed, pressed, selected, disabled) {
	if (!btn) return scriptError("Button_SetSprites", "no button");
	if (!resref) {
		btn.setImage(ButtonImage.None, null);
		return null;
	}
	const af = gs.gameData.getFactoryResource(resref, SClassID.IE_BAM_CLASS_ID, false);
	if (!af) return scriptError("Button_SetSprites", `${resref} BAM not found!`);
	btn.setImage(ButtonImage.Unpressed, af.getFrame(unpressed, cycle));
	btn.setImage(ButtonImage.Pressed, af.getFrame(pressed, cycle));
	btn.setImage(ButtonImage.Selected, af.getFrame(selected, cycle));
	btn.setImage(ButtonImage.Disabled, af.getFrame(disabled, cycle));
	return btn;
}

/** Button_SetPLT (GUIScript.cpp:3433–3500): prefer PLT, then the two-frame BAM. */
export function setPlt(gs, button, ref, colors, type) {
	if (!ref || ref === "*") {
		button.setPicture(null);
		return;
	}
	const plt = gs.getPlt(ref);
	let sprites;
	if (plt && gs.getPalette256(0)) {
		// PLT branch (GUIScript.cpp:3482–3488)
		const pic = plt.getSprite2D(type, colors, gs.getPalette256);
		if (!pic) Log(LogLevel.ERROR, "Button_SetPLT", "Picture is null ({})", ref); // GUIScript.cpp:3485
		sprites = pic ? [pic] : [];
	} else {
		// BAM fallback (GUIScript.cpp:3475–3480): GetPaperdollImage logs a missing factory
		// once (CharAnimations.cpp:3100–3102) — the port keeps that single site (w9 MG-4).
		const factory = gs.gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true);
		sprites = getPaperdollImages(
			factory,
			colors[0] === -1 ? null : colors,
			type,
			gs.getPalette16,
			gs.getTranslucentShadows(),
			ref,
		);
		if (!sprites.length)
			Log(LogLevel.ERROR, "Button_SetPLT", "Paperdoll picture is null ({})", ref); // GUIScript.cpp:3478
	}
	if (!sprites.length) return;
	if (type === 0) button.clearPictureList();
	for (const sprite of sprites) button.stackPicture(sprite);
	if (sprites.length === 2) button.setFlags(ButtonFlags.BG1_PAPERDOLL, BitOp.OR);
	else if (type === 0) button.setFlags(ButtonFlags.BG1_PAPERDOLL, BitOp.NAND);
}

/** ReadActionButtons (GUIScript.cpp:10481–10500) — guibtact.2da: four BAM
 * cycles, tooltip strref, BAM resref and the row name (the action event).
 * Cached on the gs instance (upstream keeps process-global arrays). */
export function readActionButtons(gs) {
	if (gs._actionButtons) return gs._actionButtons;
	const tab = gs.gameData.loadTable("guibtact");
	if (!tab) {
		Log(LogLevel.ERROR, "GUIScript", "ReadActionButtons: guibtact.2da not found");
		return null;
	}
	const rows = [];
	for (let i = 0; i < tab.getRowCount(); i++) {
		rows.push({
			cycles: [0, 1, 2, 3].map((c) => tab.queryFieldUnsigned(i, c, 8)),
			tooltip: tab.queryFieldAsStrRef(i, 4),
			resref: tab.queryField(i, 5),
			event: tab.getRowName(i),
		});
	}
	gs._actionButtons = rows;
	return rows;
}

/** Button_SetActionIcon (GUIScript.cpp:10588–10601) — image, tooltip and the
 * Click/RightClick handlers from the guibtact row. `handlers` maps
 * `${event}Pressed` / `${event}RightPressed` (the Python dict lookup). */
export function setActionIcon(gs, btn, index, functionKey, handlers = {}) {
	if (!btn) return scriptError("SetActionIcon", "no button");
	const rows = readActionButtons(gs);
	if (!rows || index >= rows.length)
		return scriptError("SetActionIcon", `bad action index ${index}`);
	// GUIScript.cpp:10534–10540 — BindDictVariable runs first: with SettingButtons
	// unset the quickslot slot is Function-1; while customizing, the button's
	// current place moves to SecondLevelActionButton (w8 V3).
	const settingButtons = gs.getVar?.("SettingButtons") ?? 0;
	if (settingButtons === 0) btn.bindDictVariable?.("QuickSlotButton", functionKey - 1);
	else btn.bindDictVariable?.("SecondLevelActionButton", btn.value ?? btn.getValue?.() ?? 0);
	// No explicit SetValue here: BindDictVariable already does SetValue(val)
	// (Control.cpp:188), and in the customizing branch upstream keeps the
	// button's original value — overwriting it would diverge (w8 V3).
	if (index < 0) {
		btn.setImage(ButtonImage.None, null);
		btn.setAction(ControlAction.Click, null);
		btn.setAction(ControlAction.RightClick, null);
		btn.setTooltip("");
		return null;
	}
	const row = rows[index];
	const bam = gs.gameData.getFactoryResource(row.resref, SClassID.IE_BAM_CLASS_ID, false);
	if (!bam) return scriptError("SetActionIcon", `${row.resref} BAM not found`);
	btn.setImage(ButtonImage.Unpressed, bam.getFrame(row.cycles[0], 0));
	btn.setImage(ButtonImage.Pressed, bam.getFrame(row.cycles[1], 0));
	btn.setImage(ButtonImage.Selected, bam.getFrame(row.cycles[2], 0));
	btn.setImage(ButtonImage.Disabled, bam.getFrame(row.cycles[3], 0));
	btn.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.NAND);
	// The engine's 2DA parser uppercases row names (2DAImporter.js parse2da);
	// GemRB preserves file case for the Action%sPressed dict lookup
	// (GUIScript.cpp:10562–10569), so match the handlers case-insensitively.
	const findHandler = (suffix) => {
		const want = `${row.event}${suffix}`.toLowerCase();
		for (const [name, fn] of Object.entries(handlers)) {
			if (name.toLowerCase() === want) return fn;
		}
		return null;
	};
	btn.setAction(ControlAction.Click, findHandler("Pressed"));
	btn.setAction(ControlAction.RightClick, findHandler("RightPressed"));
	// SetViewTooltipFromRef (GUIScript.cpp:1397–1403, called at :10579): the 2DA
	// tooltip column is a StrRef, not text.
	if (row.tooltip !== ieStrRef.INVALID) {
		if (typeof gs.getString === "function") btn.setTooltip(gs.getString(row.tooltip));
		else scriptError("SetActionIcon", "gs.getString missing for tooltip StrRef");
	}
	// SetHotKey (GUIScript.cpp:10582) — GEM_FUNCTIONX(Function) = 0x8F + Function
	// (EventMgr.h:48–49), a global EventMgr binding (w8 V3: was never installed).
	btn.setHotKey?.(0x8f + functionKey, 0, true);
	return null;
}

/** GemRB_View_SetFlags (GUIScript.cpp:2291–2309) preserves a script button's Disabled state. */
export function setViewFlags(view, flags, operation = BitOp.SET) {
	const disabled = view instanceof Button && operation === BitOp.SET && view.isDisabled();
	const changed = view.setFlags(flags, operation);
	if (disabled) view.setDisabled(true);
	return changed;
}

/** GemRB_View_SetTooltip (GUIScript.cpp:1429–1445) — the Python binding law the
 * GUI scripts' `Button.SetTooltip(x)` calls relied on: a string is literal text,
 * an integer is a StrRef resolved through Interface::GetString
 * (SetViewTooltipFromRef, :1397–1403). */
export function setViewTooltip(gs, view, value) {
	if (!view) return null;
	if (typeof value === "number") view.setTooltip(gs.getString ? gs.getString(value) : "");
	else view.setTooltip(value ?? "");
	return null;
}

/** GemRB_Button_SetHotKey (GUIScript.cpp:2951–3006) — the keymap.2da row-name
 * form the GUIScripts pass (`Button.SetHotKey("Inventory", True)`): resolve the
 * row, repoint OnPress at the keymap function (GUIScript.cpp:2987–2997 import +
 * SetAction) and bind the row's key (:3001 SetHotKey). */
export function setKeymapHotKey(gs, btn, name, global = false) {
	const func = gs.keyMap?.lookupFunction?.(String(name).toLowerCase());
	if (!func) {
		// GUIScript.cpp:2978–2981 logs a missing entry at DEBUG and returns None.
		Log(LogLevel.DEBUG, "GUIScript", "SetHotKey: no keymap entry for {}", name);
		return null;
	}
	btn.setAction(ControlAction.Click, () =>
		gs.runKeymapFunction?.(func.moduleName, func.function, btn),
	);
	btn.setHotKey(func.key, 0, global);
	btn.keymapRow = { name, global }; // Port addition (ASSIGNKEYS-1): for refreshKeymapHotKeys
	return btn;
}

/** Port addition (ASSIGNKEYS-1): give every button under `view` its keymap row's key of now. */
export function refreshKeymapHotKeys(gs, view) {
	if (view.keymapRow) {
		const { name, global } = view.keymapRow;
		view.setHotKey(gs.keyMap.lookupFunction(String(name).toLowerCase())?.key ?? 0, 0, global);
	}
	for (const child of view.subViews) refreshKeymapHotKeys(gs, child);
}

/** GemRB_Button_SetAnimation (GUIScript.cpp:3584–3651) string form: the BAM
 * cycle becomes a SpriteAnimation; the GAMEANIM flag (Animation::Flags::Unused
 * repurposed) selects game-clock playback, which is why it is masked back out
 * of the stored flags (:3637–3641). */
export function setAnimation(gs, btn, resref, cycle = 0, flags = 0, cols = null) {
	if (!btn) return scriptError("SetAnimation", "no button");
	if (resref === null || resref === undefined) {
		btn.setAnimation(null);
		return null;
	}
	// GUIScript.cpp:3611–3620 — the *list* form: the sprites become an Animation whose fps is
	// derived from the requested duration (`fps = frames.size() / (cycle / 1000.0)`), so `cycle`
	// is a duration in milliseconds here, not a cycle number. PST's portrait animation is the
	// only caller (`pst/PortraitWindow.py:125`).
	if (Array.isArray(resref)) {
		const frames = resref.filter(Boolean);
		if (frames.length === 0) return scriptError("Button_SetAnimation", "empty sprite list");
		const fps = cycle > 0 ? frames.length / (cycle / 1000) : ANI_DEFAULT_FRAMERATE;
		const anim = new Animation(frames, fps);
		anim.fps = fps;
		anim.flags = (flags | AnimationFlags.Active) & ~AnimationFlags.Unused;
		anim.gameAnimation = Boolean(flags & AnimationFlags.Unused);
		btn.setAnimation(new SpriteAnimation(anim));
		return btn;
	}
	const af = gs.gameData.getFactoryResource(resref, SClassID.IE_BAM_CLASS_ID, false);
	if (!af) return scriptError("Button_SetAnimation", `${resref} BAM not found!`);
	const anim = af.getCycle?.(cycle);
	if (!anim) return scriptError("Button_SetAnimation", `${resref} cycle ${cycle} missing`);
	anim.fps = af.fps;
	anim.flags = (flags | AnimationFlags.Active) & ~AnimationFlags.Unused;
	anim.gameAnimation = Boolean(flags & AnimationFlags.Unused);
	if (cols) {
		// Button_SetAnimation (GUIScript.cpp:3622–3630): the paperdoll palette from
		// the colour stats, shared across the cycle's sprites.
		const indices = cols.slice(0, 8).map(Number);
		const palette = setupPaperdollColours(indices, 0, gs.getPalette16);
		const frame = anim.getFrame?.(0);
		if (palette && frame?.getPalette?.()) frame.getPalette().copyColors(palette.colors);
	}
	btn.setAnimation(new SpriteAnimation(anim));
	return btn;
}

/**
 * GemRB.GameGetFormation (GUIScript.cpp:4949–4971) — with no index it answers the selected
 * formation index (`WhichFormation`), with one it answers `Game::Formations[which]`; only five
 * slots exist, so anything past four reads as None (`pst/GUIWORLD.py:89` asks for index 0).
 */
export function gameGetFormation(gs, which = -1) {
	if (!gs.game) return scriptError("GameGetFormation", "no game", String(which));
	if (which < 0) return gs.game.whichFormation ?? 0;
	if (which > 4) return null;
	return gs.game.formations?.[which] ?? 0;
}

/**
 * GemRB.GameGetPartyGold (GUIScript.cpp:4895–4905) — `int Gold = game->PartyGold;`: the binding
 * **narrows** the ieDword purse to `int`, which is why every GUI page prints a negative purse for
 * a pattern above 2^31. It equally reads as 0 before a game exists
 * (`pst/MessageWindow.py:109` prints it into the dialog pane).
 */
export function gameGetPartyGold(gs) {
	return (gs.game?.partyGold ?? 0) | 0;
}

/**
 * GemRB.GameSetPartyGold (GUIScript.cpp:4918–4933) — `PARSE_ARGS("i|i")` narrows the argument to
 * `int`, then either `AddGold(Gold)` or `PartyGold = Gold`, which is an int→ieDword conversion:
 * the field keeps the bit pattern (rule 26).
 */
export function gameSetPartyGold(gs, gold, flag = 0) {
	if (!gs.game) return scriptError("GameSetPartyGold", "no game");
	if (flag) gs.game.addGold?.(gold | 0);
	else gs.game.partyGold = gold >>> 0;
	return null;
}

/**
 * GemRB.GameControlLocateActor (GUIScript.cpp:3250–3267) — `-1` clears the last actor, anything
 * else makes that party slot the sender for the next SetGlobal. The portrait pane's hover actions
 * are the negative form (`pst/PortraitWindow.py:55`).
 */
export function gameControlLocateActor(gs, globalID = -1) {
	const gc = gs.gameControl;
	if (!gc?.setLastActor) return scriptError("GameControlLocateActor", "no game control");
	if (globalID === -1) {
		gc.setLastActor(null);
		return null;
	}
	const actor = actorOf(gs, globalID);
	if (!actor) return scriptError("GameControlLocateActor", "actor not found", String(globalID));
	gc.setLastActor(actor);
	return null;
}

/**
 * GemRB.GetSprite (GUIScript.cpp:3520–3564) — a resref (a BAM is tried first, then any
 * ImageMgr: MOS/BMP/PNG) or an already-made sprite, plus the gradient/cycle/frame
 * arguments. The fifth argument is upstream's `size` flag: it answers the picture's
 * **dimensions** instead of the picture (`:3534–3542`), which is what
 * `MessageWindow.py:118` reads as `["h"]` to size the message pane. Resolution order is
 * upstream's exactly: the BAM factory (`:3526–3531`), then `SpriteFromPy` (`:3533`), and
 * the size dictionary only on that second branch — a BAM that resolved ignores `size`.
 * A missing resource answers None (`:3547–3549`); a gradient index >= 0 recolours palette
 * entries 4..15 of a copy (`:3555–3562`, `applyGradient`).
 */
export function getSprite(gs, source, palidx = -1, cycle = 0, frame = 0, size = 0) {
	let sprite = null;
	if (typeof source === "string") {
		// :3526–3531 — GetFactoryResourceAs<const AnimationFactory>(resref); a MOS ref is
		// not a BAM, so the fallback below is what makes a background a picture.
		sprite = gs.gameData?.getBAMSprite?.(source, cycle, frame, true) ?? null;
	}
	if (!sprite) {
		const dims = { w: 0, h: 0 };
		sprite = spriteFromPy(gs, source, dims); // :3533 SpriteFromPy
		if (size) return { w: dims.w, h: dims.h }; // :3534–3541 — the size dict
	}
	if (!sprite) return null; // :3547–3549
	if (palidx >= 0) sprite = applyGradient(gs, sprite, palidx) ?? null; // :3555–3562
	return sprite;
}

/** GControl.SetBAM (GUIClasses.py:343–344) — SetPicture(GetSprite(...)). */
export function setBAM(gs, btn, resref, cycle, frame, pal = -1) {
	if (!btn) return scriptError("SetBAM", "no button");
	// Button::SetBAM (GUIClasses.py:343–344) — GetSprite(resref, pal, cycle, frame)
	let sprite = gs.gameData.getAnySprite(resref, cycle, frame, true);
	// GetSprite (GUIScript.cpp:3556–3563): replace colors 4..15 with the gradient palette
	if (sprite && pal >= 0) {
		const { plain } = sprite;
		sprite = applyGradient(gs, sprite, pal) ?? sprite;
		if (plain) sprite.plain = true; // Port addition (ICONRULE-1): the colored copy is the same kind of picture
	}
	btn.setPicture(sprite);
	return btn;
}

/** GemRB.SetChapterText / TextArea_SetChapterText (GUIScript.cpp:383–440) — push
 * the chapter text offscreen below, then scroll it out of the top; the pacing is
 * scaled by the line height, the width and gamedata's text speed. */
export function textAreaSetChapterText(gs, ta, text) {
	if (!ta) return scriptError("TextArea_SetChapterText", "no text area");
	ta.clearText();

	const margins = ta.getMargins();
	const rowHeight = ta.lineHeight();
	if (!(rowHeight > 0)) return scriptError("TextArea_SetChapterText", "zero line height");
	const h = ta.frame.h - (margins.top + margins.bottom);
	const w = ta.frame.w - (margins.left + margins.right);
	if (!(w > 0)) return scriptError("TextArea_SetChapterText", "no text width");
	// insert enough newlines to push the text offscreen
	const newlines = Math.ceil(h / rowHeight);
	ta.appendText("\n".repeat(Math.max(0, newlines - 1)));
	ta.appendText(String(text ?? ""));
	// append again (+1 since there may not be a trailing newline) so it scrolls off
	ta.appendText("\n".repeat(newlines + 1));

	ta.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	const lines = Math.floor(ta.contentHeight() / rowHeight);
	const heightScale = 12.0 / rowHeight; // smaller text scrolls more slowly
	const widthScale = 640.0 / w; // wider areas scroll more slowly
	const textSpeed = gs?.gameData?.getTextSpeed?.() ?? 0;
	const ticksPerLine = Math.trunc(11.0 * heightScale * widthScale * textSpeed);
	ta.scrollToY(-ta.contentHeight(), lines * ticksPerLine);
	return null;
}

/** GemRB.TextArea_SetOptions (GUIScript.cpp:4725–4756) — a Python list of strings
 * or strrefs becomes the TextArea's selectable options (value = list index). */
export function textAreaSetOptions(gs, ta, list) {
	if (!ta) return scriptError("TextArea_SetOptions", "no text area");
	if (!Array.isArray(list)) return scriptError("TextArea_SetOptions", "options are not a list");
	const options = [];
	for (const [i, item] of list.entries()) {
		let text;
		if (typeof item === "number") text = gs?.getString?.(item) ?? "";
		else if (typeof item === "string") text = item;
		else return scriptError("TextArea_SetOptions", `option ${i} is neither a string nor a strref`);
		options.push({ value: i, text });
	}
	ta.setSelectOptions(options, false);
	return null;
}

/**
 * SpriteFromPy (PythonConversions.cpp:94–107) — a **string** is a resource reference:
 * `gamedata->GetResourceHolder<ImageMgr>` hands back the image's sprite (MOS included:
 * `MOSImporter : ImageMgr`), while anything else is already a sprite and passes through.
 * A missing resource yields null; every caller says so with a log line (rule 12), which
 * is what upstream's `RuntimeError("Failed to acquire the picture!")` amounts to for the
 * GUI scripts that ignore the exception.
 *
 * The optional `dims` object is upstream's `Size* size` out-parameter: `GetSize()` is only
 * filled on the ImageMgr branch, so a sprite handed straight in leaves it untouched
 * (`PythonConversions.cpp:97–105`) — `GemRB.GetSprite(sprite, …)` therefore answers a
 * zero size dictionary, which is upstream's own behaviour.
 * @param {object} gs the GUI-script facade (its `getImage` is the ImageMgr lookup)
 * @param {*} value a resref string, a sprite, or null
 * @param {{w?: number, h?: number}|null} [dims] out-parameter: the image's own size
 * @returns {object|null} the sprite, or null when a resref did not resolve
 */
export function spriteFromPy(gs, value, dims = null) {
	if (value == null) return null;
	if (typeof value !== "string") return value;
	const sprite = gs?.getImage?.(value) ?? gs?.getMosaic?.(value) ?? gs?.getPicture?.(value) ?? null;
	if (!sprite) {
		Log(LogLevel.ERROR, "GUIScript", "SpriteFromPy: no image resource '{}'", value);
		return null;
	}
	if (dims && sprite.Frame) {
		dims.w = sprite.Frame.w;
		dims.h = sprite.Frame.h;
	}
	return sprite;
}

/**
 * `GemRB_Button_SetPicture` (GUIScript.cpp:3372–3400), the one home for GUI scripts
 * that call `Button.SetPicture`: a null picture (Python `None`) clears the button outright;
 * otherwise both arguments go through SpriteFromPy (:3386, :3390)
 * — a resref is looked up, a sprite passes through — then the first picture, else the
 * default one, else a cleared picture plus the logged refusal (:3392–3396).
 * @param {object} gs the GUI-script facade
 * @param {object} btn
 * @param {string|object|null} picture
 * @param {string|object|null} [defaultPicture]
 * @returns {null}
 */
export function buttonSetPicture(gs, btn, picture, defaultPicture = null) {
	if (!btn) return scriptError("Button_SetPicture", "no button");
	// :3381–3383 — `None` (null here) clears the picture and the default is never tried: a
	// portraitless PC's GetPlayerPortrait()["Sprite"] is None (PythonConversions.h:53–60,
	// :88), so its button goes blank rather than showing NOPORT* (CHU-51). Only a picture
	// that fails to load (a missing resref, "") falls back to the default.
	if (picture === null || picture === undefined) {
		btn.setPicture(null);
		return null;
	}
	const pic = spriteFromPy(gs, picture) ?? spriteFromPy(gs, defaultPicture) ?? null;
	if (!pic) Log(LogLevel.ERROR, "GUIScript", "Button_SetPicture: neither picture resource found");
	btn.setPicture(pic);
	return null;
}

/**
 * The gradient half of `GemRB.GetSprite` (GUIScript.cpp:3556–3563): the picture is copied
 * and palette entries 4..15 are replaced with `core->GetPalette16(palidx)`'s first twelve
 * colours (`Palette::CopyColors`). A picture without a palette aborts the call upstream —
 * `ABORT_IF_NULL(pal)` (:3559) — so the answer here is null, logged (rule 12).
 * @param {object} gs the GUI-script facade (`getPalette16` is core->GetPalette16)
 * @param {object} sprite
 * @param {number} palidx the gradient index
 * @returns {object|null}
 */
function applyGradient(gs, sprite, palidx) {
	const copy = sprite.copy?.() ?? null;
	const palette = copy?.getPalette?.()?.copy?.() ?? null;
	if (!palette) {
		Log(
			LogLevel.ERROR,
			"GUIScript",
			"GetSprite: gradient {} on a picture without a palette",
			palidx,
		);
		return null; // ABORT_IF_NULL(pal)
	}
	// GUIScript.cpp:3558 — static_cast<uint8_t>(palidx): a creature file stores a colour as its
	// byte four times (0x63636363), and only the low byte is the gradient (SWATCH-1). Port
	// deviation: from gradient 128 up the packed number is negative in C++, which skips the
	// recolouring there (:3551); a stat is unsigned here, so those swatches are coloured too.
	const pal16 = gs?.getPalette16?.(palidx & 0xff) ?? null;
	if (!pal16) {
		Log(LogLevel.ERROR, "GUIScript", "GetSprite: no gradient palette {}", palidx);
		return null;
	}
	palette.copyColors(4, pal16.slice(0, 12));
	copy.setPalette(palette);
	return copy;
}

/** GemRB.View_SetBackground (GUIScript.cpp:2243–2267): None clears the background,
 * a colour dict (PyDict_Check, :2255) becomes `SetBackground(nullptr, &color)` — a flat
 * fill with no sprite — and anything else goes through SpriteFromPy (:2258–2264):
 * a resref resolves to its ImageMgr sprite, a sprite is used as it is. A colour handed
 * to View::setBackground as the sprite would be blitted (its missing Frame threw while
 * drawing GUIOPTExtra's full-screen window). A colour carries r/g/b and no Frame; a
 * Sprite2D always has a Frame. */
export function viewSetBackground(view, background, gs = null) {
	if (background == null) {
		view.setBackground(null); // :2253–2254
		return;
	}
	if (typeof background !== "string" && typeof background.r === "number" && !background.Frame) {
		view.setBackground(null, background); // :2255–2257 ColorFromPy
		return;
	}
	const sprite = spriteFromPy(gs, background); // :2258–2264
	if (sprite) view.setBackground(sprite);
	// a string that did not resolve leaves the background as it was, with the
	// SpriteFromPy log naming the resource (rule 12); upstream raised out of the call
}

/** GemRB.Control_SetVarAssoc (GUIScript.cpp:1855–1886) — bind a GUI dictionary
 * variable (and optionally a value range) to the control; SetValue then mirrors
 * the value into the dictionary. Sliders keep the variable as a multiplier. */
export function controlSetVarAssoc(
	gs,
	control,
	varName,
	value,
	min = INVALID_VALUE,
	max = INVALID_VALUE,
) {
	if (!control) return scriptError("Control_SetVarAssoc", "no control");
	let val = INVALID_VALUE;
	if (typeof value === "number") val = value >>> 0;
	const name = String(varName ?? "");
	const dict = getGuiDictionary();
	const realVal = dict.get(name) ?? 0;
	// The binding takes unsigned ints for the range (GUIScript.cpp:1859–1862 `PARSE_ARGS(… "OOO|II" …)`),
	// so a negative range end wraps — GUISPL's `SetVarAssoc("SpellTopIndex", v, 0, known - 8)` on a
	// three-spell page passes max = 0xfffffffb, and Control::SetValue's Clamp then leaves the scroll
	// position alone instead of collapsing it to the min. Keep the wrap: it is upstream's behaviour.
	const clamp = (v) => (typeof v === "number" ? v >>> 0 : v);
	control.bindDictVariable(name, val, min !== INVALID_VALUE ? [clamp(min), clamp(max)] : null);
	// restore variable for sliders, since it is only a multiplier for them
	if (control.ControlType === ControlType.SLIDER) {
		control.updateState(realVal);
		dict.set(name, (val * control.getPosition()) >>> 0);
	}
	return null;
}

/** GemRB.Control_SetColor (GUIScript.cpp:1225–1250) — per-type text color law:
 * a button's text (or background on COLOR_BACKGROUND), a label's text plus the
 * UseColor flag, a text area's per-index palette slot. */
export function controlSetColor(_gs, control, pyColor, colorType = COLOR_TYPE.NORMAL) {
	if (!control) return scriptError("Control_SetColor", "no control");
	// :1233 — a script hands over a dict; unconverted, the font drawing threw on it (IWD2COLOR-1)
	const color = colorFromPy(pyColor);
	if (control.ControlType === ControlType.BUTTON) {
		control.setTextColor(color, colorType === COLOR_TYPE.BACKGROUND);
	} else if (control.ControlType === ControlType.LABEL) {
		control.setColors(color, ColorBlack);
		control.setFlags(LabelFlags.UseColor, BitOp.OR);
	} else if (control.ControlType === ControlType.TEXTAREA) {
		control.setColor(color, colorType);
	}
	return null;
}

/** GemRB.GetPlayerPortrait (GUIScript.cpp:6066–6087) — { Sprite, ResRef } for a
 * party slot, or null when the slot has no actor. `which` is SmallOrLarge. */
export function getPlayerPortrait(gs, partyID, which = 0) {
	// GUIScript.cpp's GemRB_GetPlayerPortrait parses an int PartyID and calls
	// game->FindPC(partyID). Port addition: a GUI script written against the port may hand the
	// actor itself (the port's actor-object convention, the same bridge `actorOf` makes), so an
	// Actor argument is used directly instead of being looked up as a slot.
	const actor =
		partyID && typeof partyID === "object" && typeof partyID.copyPortrait === "function"
			? partyID
			: (gs.getGame()?.findPC(partyID) ?? null);
	if (!actor) return null;
	return {
		Sprite: actor.copyPortrait(which) ?? null,
		ResRef: which ? actor.SmallPortrait : actor.LargePortrait,
	};
}

/** GemRB.FillPlayerInfo (GUIScript.cpp:6342–6395) — apply the chosen portraits,
 * rebuild the animation id (avprefix chain), optionally clear the chargen PCStats
 * (keeping away-time, happiness, sound folder/set and portrait states), drop the
 * hover flag, and force-reinit the action bar. */
export function fillPlayerInfo(gs, actor, portrait1 = null, portrait2 = null, clear = 0) {
	if (!actor) {
		scriptError("FillPlayerInfo", "no actor for the party slot");
		return false;
	}
	if (portrait1) actor.setPortrait(portrait1, 1);
	if (portrait2) actor.setPortrait(portrait2, 2);

	const code = actor.updateAnimationID(false);
	if (code === -1) {
		scriptError("FillPlayerInfo", "avprefix table contains no entries.");
	} else if (code === -2) {
		scriptError("FillPlayerInfo", "Couldn't load avprefix table.");
	} else if (code === -3) {
		scriptError("FillPlayerInfo", "Couldn't load an avprefix subtable.");
	}

	// clear several fields (only useful for chargen; upstream notes it matters in
	// iwd2 today) — fixes random action-bar mess, kill stats, join time (:6375–6390)
	if (clear) {
		const old = actor.PCStats;
		if (old) {
			const fresh = new PCStatsStruct();
			fresh.AwayTime = old.AwayTime;
			fresh.unknown10 = old.unknown10;
			fresh.Happiness = old.Happiness;
			fresh.SoundFolder = old.SoundFolder;
			fresh.States = old.States;
			fresh.SoundSet = old.SoundSet;
			actor.PCStats = fresh;
		}
	}

	actor.setOver(false);
	actor.initButtons(actor.getActiveClass?.() ?? 0, true);

	// what about multiplayer? (:6393–6396)
	if (actor.InParty === 1 && gs.hasFeature?.(GFFlags.HAS_DPLAYER)) {
		actor.setScript("DPLAYER3", SCR.DEFAULT, false);
	}
	return true;
}

/** SetLeavePartyDialogFile (Actions.cpp:3679–3698) — swap the dialog to the
 * pdialog POST row before the leave dialog starts. */
function setLeavePartyDialogFile(gs, actor) {
	const game = gs.getGame();
	const gameData = gs.gameData ?? game?.services?.gameData ?? null;
	const pdtable = gameData?.loadTable("pdialog", true);
	if (!pdtable) {
		scriptError("LeaveParty", "pdialog table missing", actor.getScriptName());
		return;
	}
	const scriptname = actor.getScriptName();
	if (pdtable.getRowIndex(scriptname) === -1) return;
	const resRef =
		game?.expansion === 5
			? pdtable.queryField(scriptname, "25POST_DIALOG_FILE")
			: pdtable.queryField(scriptname, "POST_DIALOG_FILE");
	actor.setDialog(resRef);
}

/** GemRB.LeaveParty (GUIScript.cpp:10455–10474) — optionally start the leave
 * dialog, then remove the member without returning critical items. */
export function leaveParty(gs, globalId, initDialog = 0) {
	const game = gs.getGame();
	// GUIScript.cpp:10460,123–132 — GET_ACTOR_GLOBAL accepts party slots as well.
	const actor = globalId > 1000 ? game?.getActorByGlobalID(globalId) : game?.findPC(globalId);
	if (!actor) return scriptError("LeaveParty", "actor not found", globalId);
	if (initDialog) {
		if (initDialog === 2) setLeavePartyDialogFile(gs, actor);
		// GUIScript.cpp:10466 — GetBase returns ieDword, so a dead member (stored
		// below zero here) still counts as > 0 upstream and gets Stop() + the leave
		// dialogue; without the fold the farewell never ran (SIGN-5).
		if (actor.getBase(IE.IE_HITPOINTS) >>> 0 > 0) {
			actor.stop();
			const action = gs.generateAction?.("Dialogue([PC])");
			if (action) actor.addAction(action);
		}
	}
	game.leaveParty(actor, false);
	return null;
}

/** RunRestScripts (GUIScript.cpp:11552–11594): run the living party's pre-rest scripts. */
export function runRestScripts(gs) {
	const game = gs.getGame();
	const runtime = game?.services.scriptRuntime;
	const pdialog = gs.gameData.loadTable("pdialog", true);
	if (!runtime || !pdialog) {
		Log(LogLevel.DEBUG, "GUIScript", "RunRestScripts: script runtime or pdialog table unavailable");
		return false;
	}
	if (pdialog.getColumnIndex("DREAM_SCRIPT_FILE") < 0) return false;
	const column = game.expansion === GAME_TOB ? "25DREAM_SCRIPT_FILE" : "DREAM_SCRIPT_FILE";
	let handled = false;
	// GUIScript.cpp:11574–11578 walks the living backward.
	for (let i = game.getPartySize(true) - 1; i >= 0; i--) {
		const actor = game.getPC(i, true);
		const row = pdialog.getRowIndex(actor.getScriptName());
		if (row < 0) continue;
		const resource = pdialog.queryField(row, column);
		if (!resource || resource.startsWith("*") || resource.toLowerCase() === "none") continue;
		const script = runtime.createScript(resource, actor);
		try {
			if (script.update()) handled = true;
		} finally {
			script.dispose();
		}
	}
	return handled;
}

/** GemRB.SetupQuickItemSlot (GUIScript.cpp:10918–10938): set a quick slot's item
 * and ability header, recaching weapon info. */
export function setupQuickItemSlot(gs, actor, qslotID, slot, headerIndex = 0, translation = 1) {
	const realSlot = translation ? gs.getGame().slotTable.querySlot(slot) : slot;
	const inv = actor.inventory;
	inv.setEquipped(inv.getEquipped(), headerIndex); // reset EquippedHeader
	actor.setupQuickSlot(qslotID, realSlot, headerIndex);
	inv.cacheAllWeaponInfo(); // after SetupQuickSlot so QuickWeaponHeaders is updated
}

/** GemRB.SetupQuickSpell (GUIScript.cpp:10824–10848): bind a memorized spell to a
 * quick-spell slot; returns the spell's target type. */
export function setupQuickSpell(gs, actor, slot, which, type) {
	if (!actor.PCStats) return null; // no quick slots, not fatal
	const spelldata = actor.spellbook.getSpellInfo(type, which);
	if (!spelldata?.spellName) return scriptError("SetupQuickSpell", "Spell not found");
	actor.PCStats.QuickSpells[slot] = spelldata.spellName;
	actor.PCStats.QuickSpellBookType[slot] = type & 0xff; // GUIScript.cpp:10845 static_cast<ieByte> (QSLOT50-4)
	return spelldata.Target;
}

/**
 * RestParty (GUIScript.cpp:11617–11655): ask CanPartyRest, then rest with only
 * Area|NoRepeats left in the flags (:11651). `ErrorMsg` is a **StrRef** — the
 * rest-error windows and MenuWindow's DisplayString consume it directly.
 *
 * Deviation (port, documented here): `Game.canPartyRest` reports the
 * `strings.2da` **row name** it refused on (plus a raw StrRef for the EE
 * no-rest opcode, Game.cpp:1781), where upstream writes the StrRef straight
 * through `*err`. This binding owns the row-name → StrRef step, so every caller
 * — the GUI scripts, the boot facade's own `restParty` seam — gets upstream's
 * value shape from one place (rule 4), and an unresolvable row falls back to the
 * generic MayNotRest exactly like GUIScript.cpp:11631–11637.
 */
export function restParty(gs, flags, dream, hp) {
	const game = gs.getGame?.() ?? gs.game;
	if (!game?.canPartyRest) return scriptError("RestParty", "no game");
	const error = {};
	if (game.canPartyRest(flags, error)) {
		const remaining = flags & (RestChecks.Area | RestChecks.NoRepeats);
		return {
			Error: false,
			ErrorMsg: -1,
			Cutscene: Boolean(game.restParty?.(remaining, dream, hp)),
		};
	}
	return { Error: true, ErrorMsg: restErrorStrRef(gs, game, error.reason), Cutscene: false };
}

/** The row-name → StrRef half of the deviation above. A numeric reason is
 * already a StrRef (`ieStrRef(fx->Parameter1)`, Game.cpp:1781). */
function restErrorStrRef(gs, game, reason) {
	if (typeof reason === "number" || typeof reason === "bigint") return Number(reason);
	const displaymsg = game.services?.displaymsg ?? gs.displaymsg ?? null;
	const row = typeof reason === "string" ? HCStrings[reason] : undefined;
	const ref = row === undefined ? -1 : (displaymsg?.getStringReference?.(row) ?? -1);
	if (ref !== -1) return ref;
	Log(
		LogLevel.WARNING,
		"GUIScript",
		"RestParty: rest refusal '{}' has no resolveable StrRef; using MayNotRest",
		reason,
	);
	const fallback = displaymsg?.getStringReference?.(HCStrings.MayNotRest) ?? -1;
	if (fallback === -1) {
		Log(
			LogLevel.ERROR,
			"GUIScript",
			"RestParty: strings.2da is unavailable; the refusal cannot be displayed",
		);
	}
	return fallback;
}

/** Button_SetSpellIcon (GUIScript.cpp:6398–6443) — memorized or spellbook icon. */
export function setSpellIcon(gs, btn, spellResRef, type, tooltip = 0, functionKey = 0) {
	if (!btn) return scriptError("SetSpellIcon", "no button");
	if (!spellResRef) {
		btn.setPicture(null);
		return null;
	}
	const spell = gs.gameData.getSpell(spellResRef, true);
	if (!spell) {
		btn.setPicture(null);
		Log(LogLevel.ERROR, "GUIScript", "SetSpellIcon: spell not found: {}", spellResRef);
		return null;
	}
	const iconResRef = type ? spell.ext_headers?.[0]?.memorisedIcon : spell.SpellbookIcon;
	const af = gs.gameData.getFactoryResource(iconResRef, SClassID.IE_BAM_CLASS_ID, true);
	if (!af) return scriptError("SetSpellIcon", `${iconResRef} BAM not found`);
	// PST packs four states in cycle 0; others overlay one picture (GUIScript.cpp:6426–6435)
	if ((af.cycles[0]?.FramesCount ?? 0) === 4) {
		btn.setImage(ButtonImage.Unpressed, af.getFrame(0, 0));
		btn.setImage(ButtonImage.Pressed, af.getFrame(1, 0));
		btn.setImage(ButtonImage.Selected, af.getFrame(2, 0));
		btn.setImage(ButtonImage.Disabled, af.getFrame(3, 0));
	} else {
		btn.setPicture(af.getFrame(0, 0));
	}
	// SetViewTooltipFromRef (GUIScript.cpp:1397–1403, called at :6456): resolve
	// the spell-name StrRef to text. The hotkey rides along only with a tooltip
	// (:6457 SetHotKey(GEM_FUNCTIONX(Function), 0, true) — w8 V3).
	if (tooltip) {
		if (typeof gs.getString === "function") btn.setTooltip(gs.getString(spell.SpellName));
		else scriptError("SetSpellIcon", "gs.getString missing for tooltip StrRef");
		btn.setHotKey?.(0x8f + functionKey, 0, true);
	}
	return null;
}

/** GemRB.GetInventoryInfo (GUIScript.cpp:8797–8819). */
export function getInventoryInfo(gs, actor) {
	const magicSlot = Inventory.getMagicSlot();
	return {
		MagicSlot: actor.inventory.isSlotEmpty(magicSlot) ? null : magicSlot,
		FistSlot: Inventory.getFistSlot(),
		WeaponSlot: Inventory.getWeaponSlot(),
		UsedSlot: actor.inventory.getEquippedSlot(),
		HasEquippedAbilities: actor.inventory.getEquipmentInfo([], 0, 0),
	};
}

/** GemRB.GetJournalSize (GUIScript.cpp:5022–5045) — entries of one chapter, in
 * one section (section -1 counts every section). */
export function getJournalSize(game, chapter, section = -1) {
	if (!game?.journal) {
		Log(LogLevel.ERROR, "GUIScript", "GetJournalSize: no game loaded");
		return 0;
	}
	let count = 0;
	for (let i = 0; i < game.getJournalCount(); i++) {
		const je = game.getJournalEntry(i);
		if ((section === -1 || section === je.section) && chapter === je.chapter) count++;
	}
	return count;
}

/** GemRB.GetJournalEntry (GUIScript.cpp:5061–5088) — the chapter/section-local
 * entry index as the Python dict {Text, GameTime, Section, Chapter}, or null. */
export function getJournalEntry(game, chapter, index, section = -1) {
	if (!game?.journal) {
		Log(LogLevel.ERROR, "GUIScript", "GetJournalEntry: no game loaded");
		return null;
	}
	let count = 0;
	for (let i = 0; i < game.getJournalCount(); i++) {
		const je = game.getJournalEntry(i);
		if ((section === -1 || section === je.section) && chapter === je.chapter) {
			if (index === count) {
				return {
					// GUIScript.cpp:5073–5075 — `"Text", (signed) je->Text` and a `"i"` vararg
					// read back as an int, so both fields reach the window signed
					// (JRNL-DICT-SIGN-1); Section/Chapter are ieByte cells.
					Text: je.strRef | 0,
					GameTime: je.gameTime | 0,
					Section: je.section,
					Chapter: je.chapter,
				};
			}
			count++;
		}
	}
	return null;
}

/** GemRB.SetJournalEntry (GUIScript.cpp:5105–5143). A numeric ref with section
 * -1 deletes (INVALID clears the whole journal); a non-numeric argument is new
 * text, allocated through `updateString(text)` (core->GetNextStrRef +
 * UpdateString). Chapter -1 means the current GLOBAL CHAPTER. */
export function setJournalEntry(
	game,
	refOrText,
	section = -1,
	chapter = -1,
	feedback = ieStrRef.INVALID,
	updateString = null,
) {
	if (!game?.journal) {
		Log(LogLevel.ERROR, "GUIScript", "SetJournalEntry: no game loaded");
		return;
	}
	let strRef;
	let dest = section;
	const fromText = typeof refOrText !== "number" && typeof refOrText !== "bigint";
	if (!fromText) {
		strRef = Number(refOrText) >>> 0;
		if (strRef === ieStrRef.INVALID) dest = -1; // delete the whole journal
	} else {
		if (!updateString) {
			Log(LogLevel.ERROR, "GUIScript", "SetJournalEntry: no string table for new text");
			return;
		}
		strRef = updateString(String(refOrText));
		if (strRef === undefined || Number(strRef) >>> 0 === ieStrRef.INVALID) {
			Log(LogLevel.ERROR, "GUIScript", "SetJournalEntry: could not allocate a StrRef");
			return;
		}
	}
	if (dest === -1) {
		game.journal.deleteJournalEntry(strRef);
		return;
	}
	let group = chapter;
	// GUIScript.cpp:5108/5118 — `chapter` is an ieDword starting at -1, so the "current chapter"
	// sentinel is all-ones and both spellings fire it (JRN30-2).
	if (group >>> 0 === 0xffffffff) group = game.getGlobal("CHAPTER", -1);
	// GUIJRNL.py:118–122 passes the page's chapter for a new note. Upstream
	// GUIScript.cpp:5136–5139 passes it as the GROUP only — the entry's own chapter keeps
	// coming from the CHAPTER global inside AddJournalEntry (Game.cpp:1046–1049).
	game.journal.addJournalEntry(strRef, dest, group, feedback);
}

/** Update the selected user note in place. The text uses the same TLK override
 * as SetJournalEntry (GUIScript.cpp:5122–5126), and the journal keeps its date
 * and chapter. GUIJRNL.py:220–222 leaves the edit action for the UI to wire. */
export function updateJournalNote(game, ref, chapter, text, updateString) {
	const entry = game?.journal?.findJournalEntry(ref);
	if (ref >>> 0 === ieStrRef.INVALID || entry?.section !== 0 || entry.chapter !== chapter) {
		Log(
			LogLevel.ERROR,
			"GUIScript",
			"UpdateJournalNote: note {} not found in chapter {}",
			ref,
			chapter,
		);
		return false;
	}
	const updatedRef = updateString(ref >= ieStrRef.OVERRIDE_START ? ref : ieStrRef.INVALID, text);
	if (updatedRef === ieStrRef.INVALID) {
		Log(LogLevel.ERROR, "GUIScript", "UpdateJournalNote: could not store note {}", ref);
		return false;
	}
	entry.strRef = updatedRef;
	return true;
}

/* Spellbook window bindings — the data path GUIMG/GUIPR read and write through:
 * GemRB.GetKnownSpell / GetKnownSpellsCount / GetMemorizedSpell /
 * GetMemorizedSpellsCount / MemorizeSpell / UnmemorizeSpell / RemoveSpell. */

/** GemRB.GetMemorizableSpellsCount (GUIScript.cpp:8112–8123) — "this isn't in the
 * actor's spellbook, handles Wisdom"; Bonus defaults to 1. */
export function getMemorizableSpellsCount(gs, actor, spellType, level, bonus = 1) {
	return actor.spellbook.getMemorizableSpellsCount(spellType, level, Boolean(bonus));
}

/** GemRB.GetKnownSpellsCount (GUIScript.cpp:8208–8223): Level < 0 sums the nine levels. */
export function getKnownSpellsCount(gs, actor, spellType, level = -1) {
	if (level < 0) {
		let tmp = 0;
		for (let i = 0; i < 9; i++) tmp += actor.spellbook.getKnownSpellsCount(spellType, i);
		return tmp;
	}
	return actor.spellbook.getKnownSpellsCount(spellType, level);
}

/** GemRB.GetKnownSpell (GUIScript.cpp:8245–8256) — { SpellResRef }. */
export function getKnownSpell(gs, actor, spellType, level, index) {
	const ks = actor.spellbook.getKnownSpell(spellType, level, index);
	if (!ks) return scriptError("GetKnownSpell", "Spell not found!");
	return { SpellResRef: ks.SpellResRef };
}

/** GemRB.GetMemorizedSpellsCount (GUIScript.cpp:8280–8297): Level < 0 asks the
 * castable-spell cache size when castable, else the whole-book count. */
export function getMemorizedSpellsCount(gs, actor, spellType, level, castable) {
	const book = actor.spellbook;
	if (level < 0) {
		return castable
			? book.getSpellInfoSize(spellType)
			: book.getMemorizedSpellsCount(spellType, false);
	}
	return book.getMemorizedSpellsCount(spellType, level, castable);
}

/** GemRB.GetMemorizedSpell (GUIScript.cpp:8319–8331) — { SpellResRef, Flags };
 * Flags is "castable" (0 = spent). */
export function getMemorizedSpell(gs, actor, spellType, level, index) {
	const ms = actor.spellbook.getMemorizedSpell(spellType, level, index);
	if (!ms) return scriptError("GetMemorizedSpell", "Spell not found!");
	return { SpellResRef: ms.SpellResRef, Flags: ms.Flags };
}

/** GemRB.RemoveSpell (GUIScript.cpp:8632–8654). Two forms, exactly as upstream
 * probes the argument tuple: (actor, resref) → whether it was known, then it is
 * removed from every book; (actor, type, level, index) → removes that one known
 * entry and its memorizations, returning success. */
export function removeSpell(gs, actor, ...rest) {
	if (rest.length === 1) {
		const [resRef] = rest;
		const ret = actor.spellbook.knowSpell(resRef);
		actor.spellbook.removeSpell(resRef);
		return ret;
	}
	const [spellType, level, index] = rest;
	const ks = actor.spellbook.getKnownSpell(spellType, level, index);
	if (!ks) return scriptError("RemoveSpell", "Spell not known!");
	return actor.spellbook.removeKnownSpell(ks);
}

/** GemRB.MemorizeSpell (GUIScript.cpp:8717–8737) — memorize the known spell at
 * `index`; innate books auto-refresh ("memorisation defaults to depleted"). */
export function memorizeSpell(gs, actor, spellType, level, index, enabled = 0) {
	const ks = actor.spellbook.getKnownSpell(spellType, level, index);
	if (!ks) return scriptError("MemorizeSpell", "Spell not found!");
	let usable = enabled;
	if (gs.hasFeature(GFFlags.HAS_SPELLLIST)) {
		if (spellType === IE_IWD2_SPELL_INNATE) usable = 1;
	} else if (spellType === IE_SPELL_TYPE_INNATE) {
		usable = 1;
	}
	return actor.spellbook.memorizeSpell(ks, usable);
}

/** GemRB.UnmemorizeSpell (GUIScript.cpp:8760–8779) — drop the memorized spell at
 * `index`; `onlyDepleted` limits removal to a spent (1) or unspent (2) copy. */
export function unmemorizeSpell(gs, actor, spellType, level, index, onlyDepleted = 0) {
	const ms = actor.spellbook.getMemorizedSpell(spellType, level, index);
	if (!ms) return scriptError("UnmemorizeSpell", "Spell not found!");
	return onlyDepleted
		? actor.spellbook.unmemorizeSpell(ms.SpellResRef, false, onlyDepleted)
		: actor.spellbook.unmemorizeKnownSpell(ms);
}

/** GemRB.PrepareSpontaneousCast (GUIScript.cpp:11167–11188) — deplete the memorized
 * copy (`UnmemorizeSpell(resref, true, 2)`: only the non-depleted one, flagged spent),
 * rebuild `spellinfo` from every known spell of `type`, and return the replacement's
 * spellinfo index minus one — `ActionsWindow.py:1117–1122` then casts that index.
 * Useful only immediately before a cast, exactly as upstream documents. */
export function prepareSpontaneousCast(gs, actor, spellRef, type, level, replacementSpell) {
	actor.spellbook.unmemorizeSpell(spellRef, true, 2);
	actor.spellbook.setCustomSpellInfo([], "", 1 << type);
	// FindSpellInfo(header, name, 1 << type) is 1-based; the binding reports index - 1
	return actor.spellbook.findSpellInfoByName(replacementSpell, 1 << type).index - 1;
}

/** GemRB.HasSpecialSpell (GUIScript.cpp:11749–11772) — memorized spell whose splspec.2da
 * row carries the requested flag bit (`useup` rides into Spellbook::HaveSpell as flags). */
export function hasSpecialSpell(gs, actor, specialType, useup = 0) {
	const special = gs.gameData.getSpecialSpells();
	if (special.length === 0) {
		return scriptError("HasSpecialSpell", "Game has no splspec.2da table!");
	}
	for (let i = special.length; i-- > 0; ) {
		if (specialType & special[i].flags && actor.spellbook?.haveSpell(special[i].resref, useup)) {
			return true;
		}
	}
	return false;
}

// ReadSpecialItems (GUIScript.cpp:7804–7816) — itemspec.2da: row name = resref,
// column 0 = the special-use bitfield (1 = identify). Cached like the C++ statics.
let specialItems = null;
// Port addition (NEXTGAME-1): upstream keeps it until the process ends. Here the next game may be another one.
PluginMgr.Get().registerCleanup(() => {
	specialItems = null;
	rhStore = null;
});

function readSpecialItems(gs) {
	const table = gs.gameData.loadTable?.("itemspec") ?? null;
	if (!table) {
		Log(LogLevel.WARNING, "GUIScript", "ReadSpecialItems: itemspec.2da failed to load");
		specialItems = [];
		return specialItems;
	}
	const rows = table.getRowCount?.() ?? 0;
	specialItems = Array.from({ length: rows }, (_unused, i) => ({
		resref: table.getRowName?.(i) ?? "",
		value: table.queryFieldSigned?.(i, 0) ?? 0,
	}));
	return specialItems;
}

/** GemRB.HasSpecialItem (GUIScript.cpp:11693–11732) — itemtype 1 = identify. The
 * candidate must still have charges (Usages[0]); `useup` spends one use through
 * UseItem with the silent/fake/no-aura flags. */
export function hasSpecialItem(gs, actor, itemtype, useup = 0) {
	if (!specialItems) readSpecialItems(gs);
	let slot = -1;
	for (let i = specialItems.length; i-- > 0; ) {
		if (!(itemtype & specialItems[i].value)) continue;
		slot = actor.inventory.findItem(specialItems[i].resref, 0);
		if (slot === -1) continue;
		const si = actor.inventory.getSlotItem(slot);
		// "check if candidate is good enough — not depleted" (:11712). The `continue` leaves
		// `slot` set, exactly as upstream does, so a depleted candidate still reaches the
		// `UseItem` call below (:11725–11729) and its result is what the binding answers —
		// the port used to answer 0 without ever calling it (ITEM23-F2).
		if (!si?.Usages[0]) continue;
		if (useup) break;
		return 1;
	}
	if (slot < 0) return 0; // :11721–11723 — nothing matched at all
	if (useup) return actor.useItem(slot, 0, actor, UI_SILENT | UI_FAKE | UI_NOAURA) ? 1 : 0;
	return useup;
}

// ExtractPaths (GUIScript.cpp:4600–4626) — collect directory entry names without
// their extension; CHR_SOUNDS also drops the trailing soundset letter.
function extractPaths(strings, dirIt, type, dirs) {
	if (!dirIt.valid()) return;
	do {
		const name = dirIt.getName();
		if (name[0] === "." || dirIt.isDirectory() !== dirs) continue;
		if (dirs) {
			strings.push(name); // :4609–4612 — each voice set of Icewind Dale is a folder
			continue;
		}
		let pos = name.lastIndexOf(".");
		if (pos === -1) continue;
		if (type === RESOURCE_DIRECTORY.CHR_SOUNDS) {
			if (pos === 0) continue;
			pos -= 1;
		}
		strings.push(name.slice(0, pos));
	} while (dirIt.next().valid());
}

/** TextArea::ListResources (GUIScript.cpp:4644–4719) — list the resources of a type
 * as selectable options in the TextArea, from the game dir and the (empty on this
 * host) profile dir, sorted. Returns the option strings. `gs.getResourceDirectory`
 * is the Interface::GetResourceDirectory seam. */
export function textAreaListResources(gs, textArea, type, flags = 0) {
	const getDir = gs.getResourceDirectory;
	if (!getDir) {
		scriptError("TextArea_ListResources", "resource directory seam is unavailable");
		return [];
	}
	let dirs = false;
	let nameFilter = null;
	if (type === RESOURCE_DIRECTORY.CHR_PORTRAITS) {
		let suffix = "S";
		if (flags & 1) suffix = "M";
		if (flags & 2) suffix = "L";
		nameFilter = new EndsWithFilter(suffix);
	} else if (type === RESOURCE_DIRECTORY.CHR_SOUNDS) {
		if (gs.hasFeature?.(GFFlags.SOUNDFOLDERS)) {
			dirs = true;
		} else {
			nameFilter = new EndsWithFilter("A");
		}
	}
	const itflags = DirectoryIterator.Files | (dirs ? DirectoryIterator.Directories : 0);
	const directories = [getDir(type, false), getDir(type, true)];
	if (type === RESOURCE_DIRECTORY.CHR_SOUNDS) {
		const localized = gs.getLocalizedSoundDirectory?.(type);
		if (localized) directories.unshift(localized);
	}
	const strings = [];
	// The same format filters apply to each directory (GUIScript.cpp:4655–4703).
	for (const dirIt of directories) {
		if (nameFilter) dirIt.setFilterPredicate(nameFilter, true);
		dirIt.setFlags(itflags, true);
		extractPaths(strings, dirIt, type, dirs);
	}
	const seen = new Set();
	const choices =
		type === RESOURCE_DIRECTORY.CHR_SOUNDS
			? strings.filter((name) => {
					const key = name.toLowerCase();
					if (seen.has(key)) return false;
					seen.add(key);
					return true;
				})
			: strings;
	choices.sort();
	textArea.setSelectOptions(
		choices.map((text, i) => ({ value: i, text })),
		false,
	);
	return choices;
}

/**
 * GetSystemVariable's index values (GUIScript.cpp:9653–9674 doc block; the
 * `SV_*` constants GemRB.h defines for the binding). The GUIScript-side copies
 * (GameCheck.js, GUIOPTExtra.js) mirror GUIDefines.py's own imports; this table
 * is the binding's list, which is what the boot service needs.
 */
export const SV = Object.freeze({
	Bpp: 0,
	Width: 1,
	Height: 2,
	GamePath: 3,
	Touch: 4,
	SavePath: 5,
	INIConfig: 6,
	UnhardcodedPath: 7,
});

/**
 * GemRB.GetSystemVariable (GUIScript.cpp:9676–9716): report `core->config`'s
 * screen/path attributes, the static `EventMgr::TouchInputEnabled`, and
 * `core->INIConfig`. Paths come back as strings, numbers as numbers, and an
 * index outside the list as -1 (`:9710`).
 * @param {number} index the SV_* index
 * @param {{config: object, getINIConfig: () => string, touchInput: () => boolean}} services
 *   the `core->` reads: InterfaceConfig (Width/Height/Bpp/GamePath/SavePath/
 *   GemRBUnhardcodedPath), Interface::INIConfig, and the EventMgr static
 * @returns {number|string} the value, or -1 when the index is unknown
 */
export function getSystemVariable(index, services) {
	// GUIScript.cpp:9676–9716. `int value = 0; path_t path;` and the tail is
	// `if (path.length()) return PyString(path); else return PyLong(value);` — so the four PATH ids
	// answer the path when it is set and the **int 0** when it is not (never ""), while the numeric
	// ids answer InterfaceConfig's own defaults: Bpp 32, Width 640, Height 480 (InterfaceConfig.h:83,
	// :70–72) and GamePath "." (:38). The port answered `config.Bpp ?? 0`, `?? 0` for the size and
	// `""` for every unset path, which made `GameCheck.hasMod` build "/weidu.log" (an absolute path
	// that cannot resolve), so `HasWideScreenMod` was hard false and the whole wide-screen branch of
	// `GetWindowPack` was unreachable (WP28-6/7/8/9, r2118).
	const config = services.config ?? {};
	const int = (value, fallback) => (Number.isFinite(value) ? value | 0 : fallback);
	const path = (value) => {
		const text = typeof value === "string" ? value : "";
		return text.length ? text : 0;
	};
	switch (index) {
		case SV.Bpp:
			return int(config.Bpp, 32);
		case SV.Width:
			return int(config.Width, 640);
		case SV.Height:
			return int(config.Height, 480);
		case SV.GamePath:
			return path(config.GamePath ?? ".");
		case SV.Touch:
			return services.touchInput?.() ? 1 : 0;
		case SV.SavePath:
			return path(config.SavePath);
		case SV.INIConfig:
			return path(services.getINIConfig?.());
		case SV.UnhardcodedPath:
			return path(config.GemRBUnhardcodedPath);
		default:
			return -1;
	}
}

/**
 * GemRB.GetGameString (GUIScript.cpp:275–297): the three Game resrefs the scripts
 * ask for by index — `Index & 0xf0` selects the family (only 0 exists) and
 * `Index & 15` the member: 0 = STR_LOADMOS (the authored loading picture set by
 * LeaveAreaLUA's second resref), 1 = STR_AREANAME (CurrentArea), 2 =
 * STR_TEXTSCREEN (the dream/end 2DA). A missing game answers "" (:284), an index
 * outside the list answers None (:296) — `null` here, which the scripts' `?? ""`
 * reads exactly as Python's falsy None.
 * @param {number} index GUIDefines.py's STR_* value
 * @param {object|null} game the Game whose LoadMos/CurrentArea/TextScreen is read
 * @returns {string|null} a lowercase resref, "" without a game, or null
 */
export function getGameString(index, game) {
	if ((index & 0xf0) !== 0) return null;
	if (!game) return "";
	const resref = (value = "") => String(value).slice(0, RESREF_SIZE).toLowerCase();
	switch (index & 15) {
		case 0:
			return resref(game.loadMos);
		case 1:
			return resref(game.currentArea);
		case 2:
			return resref(game.textScreen);
		default:
			return null;
	}
}

/* ==========================================================================
 * The GemRB Python module surface (GUIScript.cpp:12831–13157 method table).
 *
 * The port has no Python interpreter: GUI scripts are JS modules that import the
 * engine classes, and the host drives the game through `guiScriptSvc` (the free
 * standing entry point at the end of this section). What upstream still owns is
 * the *contract* — the methods those Python scripts could call — so the port
 * keeps every one, name for name, in PY_BINDINGS: a ported script calls the same
 * entry points, and the coverage is checkable against the oracle's own table
 * (pinned by r1720-python-bindings-gui.test.js over the whole table). Entries are either an
 * implementation `(gs, ...args)` or the name of an existing `guiScriptSvc` seam
 * (the port's camelCase spelling) that already implements it.
 * ========================================================================== */

/** Store.cpp:59 — the trigger's shopper is the game's selected PC, a global upstream. The
 * binding reads the facade's `getGame` (GUIScript.cpp's own GetGame) so every store call site
 * hands the store a shopper (wave 18 W18-S4-02). */
const storeServices = (gs) => ({ game: gs?.getGame?.() ?? null });

/** GemRB.GemRB_LoadSymbol (GUIScript.cpp:921–933) — LoadSymbol(.ids) → Symbol. */
function loadSymbol(gs, resref) {
	const table = gs.loadSymbol?.(resref);
	if (!table) {
		Log(LogLevel.ERROR, "GUIScript", "LoadSymbol: no IDS {}", resref);
		return null;
	}
	return table;
}

/** GET_ACTOR_GLOBAL (GUIScript.cpp:123–132): ids above the PC range are global
 * actor ids, the rest are party slots. */
/**
 * GetActor (GUIScript.cpp's `GetActor<Actor>` helper): an id above 1000 is any
 * actor, below it a party slot. Exported for the script-layer ports that need the
 * object behind an id (IDLUCommon's Spellbook calls).
 *
 * Port addition: a live actor passes through unchanged. Upstream's binding layer only
 * ever sees ids, because Python hands it ints; the port's own script modules already
 * hold actors and pass them to the same seams (CharGenCommon's `setPlayerStat(svc, pc,
 * …)`), so the facade accepts both and never mis-reads an object as a slot number —
 * `undefined > 1000` is false, which used to send an actor into `game.findPC(actor)` and
 * come back `null` (a silent no-stat, rule 12).
 *
 * @param {object} gs the GUI-script facade
 * @param {number|object} globalID a party slot, a global actor id, or a live actor
 * @returns {object|null} the actor
 */
export function actorOf(gs, globalID) {
	if (globalID && typeof globalID === "object" && typeof globalID.getStat === "function")
		return globalID;
	const game = gs.game ?? gs.getGame?.();
	if (!game) return null;
	return globalID > 1000
		? (game.getActorByGlobalID?.(globalID) ?? null)
		: (game.findPC?.(globalID) ?? null);
}

/** The area's info point by name (GUIScript.cpp's `map->TMap->GetInfoPoint(ieVariable)`). */
function findInfoPoint(gs, name) {
	const wanted = String(name ?? "").toLowerCase();
	// GET_MAP() — `game.currentArea` is the resref string, `getCurrentArea()` the Map.
	for (const ip of gs.game?.getCurrentArea?.()?.tileMap?.getInfoPoints?.() ?? []) {
		const ipName = String(ip.Name ?? ip.getScriptName?.() ?? "").toLowerCase();
		if (ipName === wanted) return ip;
	}
	return null;
}

/** StoreActionType::Optional (Store.h:39) — the button table's "only if the store
 * allows it" marker. */
/** storebuttons (GUIScript.cpp:7065–7107) — the per-store-type button order, before
 * the Optional filtering. Values are StoreActionType. */
const storeButtonTable = [
	// Store
	[
		StoreActionType.BuySell,
		StoreActionType.Identify | StoreActionType.Optional,
		StoreActionType.Steal | StoreActionType.Optional,
		StoreActionType.Donate | StoreActionType.Optional,
		StoreActionType.Cure | StoreActionType.Optional,
		StoreActionType.Drink | StoreActionType.Optional,
		StoreActionType.RoomRent | StoreActionType.Optional,
	],
	// Tavern
	[
		StoreActionType.Drink,
		StoreActionType.BuySell | StoreActionType.Optional,
		StoreActionType.Identify | StoreActionType.Optional,
		StoreActionType.Steal | StoreActionType.Optional,
		StoreActionType.Donate | StoreActionType.Optional,
		StoreActionType.Cure | StoreActionType.Optional,
		StoreActionType.RoomRent | StoreActionType.Optional,
	],
	// Inn
	[
		StoreActionType.RoomRent,
		StoreActionType.BuySell | StoreActionType.Optional,
		StoreActionType.Drink | StoreActionType.Optional,
		StoreActionType.Steal | StoreActionType.Optional,
		StoreActionType.Identify | StoreActionType.Optional,
		StoreActionType.Donate | StoreActionType.Optional,
		StoreActionType.Cure | StoreActionType.Optional,
	],
	// Temple
	[
		StoreActionType.Cure,
		StoreActionType.Donate | StoreActionType.Optional,
		StoreActionType.BuySell | StoreActionType.Optional,
		StoreActionType.Identify | StoreActionType.Optional,
		StoreActionType.Steal | StoreActionType.Optional,
		StoreActionType.Drink | StoreActionType.Optional,
		StoreActionType.RoomRent | StoreActionType.Optional,
	],
	// BG2 container
	[
		StoreActionType.BuySell,
		StoreActionType.None,
		StoreActionType.None,
		StoreActionType.None,
		StoreActionType.None,
		StoreActionType.None,
		StoreActionType.None,
	],
	// IWD2 container
	[
		StoreActionType.BuySell,
		StoreActionType.Identify | StoreActionType.Optional,
		StoreActionType.Drink | StoreActionType.Optional,
		StoreActionType.Cure | StoreActionType.Optional,
		StoreActionType.None,
		StoreActionType.None,
		StoreActionType.None,
	],
	// Bag / GemRB temple2 (steal instead of identify)
	[
		StoreActionType.BuySell,
		StoreActionType.Steal | StoreActionType.Optional,
		StoreActionType.Donate | StoreActionType.Optional,
		StoreActionType.Cure | StoreActionType.Optional,
		StoreActionType.None,
		StoreActionType.None,
		StoreActionType.None,
	],
];
/** storeBits (GUIScript.cpp:7116–7117) — the Flag each optional button needs. */
const storeActionBits = {
	[StoreActionType.BuySell]: StoreActionFlags.Buy | StoreActionFlags.Sell,
	[StoreActionType.Identify]: StoreActionFlags.ID,
	[StoreActionType.Steal]: StoreActionFlags.Steal,
	[StoreActionType.Cure]: StoreActionFlags.Cure,
	[StoreActionType.Donate]: StoreActionFlags.Donate,
	[StoreActionType.Drink]: StoreActionFlags.Drink,
	[StoreActionType.RoomRent]: StoreActionFlags.Rent,
};

/** GUIScript.cpp's `rhstore` static (the two-window container view's second store). */
let rhStore = null;

/** GemRB_LoadRighthandStore (GUIScript.cpp:6695–6708) — the *argument* is the store to load;
 * a different store already open is saved to the cache first. The one home for upstream's
 * `rhstore`: the GUI scripts read it through `getRighthandStore` (round 38, STORE17-F10). */
export function loadRighthandStore(gs, resref) {
	const store = gs.gameData?.getStore?.(String(resref ?? "")) ?? null;
	if (!store) {
		// Port addition (rule 12): `gamedata->GetStore` logs its own miss upstream; the binding
		// itself is silent. Say which store the right-hand pane lost.
		Log(LogLevel.ERROR, "GUIScript", "LoadRighthandStore: store '{}' is unavailable", resref);
	}
	if (rhStore && rhStore !== store) gs.gameData?.saveStore?.(rhStore);
	// GUIScript.cpp:6706 — `rhstore = newrhstore;`, null included. Keeping the old store here
	// (`store ?? rhStore`) held one that `SaveStore` had just written back to the cache (RV58-1).
	rhStore = store;
	return rhStore;
}

/** GemRB_CloseRighthandStore (GUIScript.cpp:6723–6728): save it to the cache, then unload.
 * The save is upstream's (`gamedata->SaveStore(rhstore)`), and the port skipped it until
 * round 38. */
export function closeRighthandStore(gs) {
	if (rhStore) gs?.gameData?.saveStore?.(rhStore); // SaveStore(nullptr) is a no-op
	rhStore = null;
}

/** The open right-hand store, or null — `GemRB.GetStore(STORE_BAG)` (GUISTORE.py:441). */
export function getRighthandStore() {
	return rhStore;
}

/** RectFromPy (GUIScript.cpp) — a (x, y, w, h) tuple or {x,y,w,h} record. */
function regionFromRect(r) {
	if (Array.isArray(r)) return new Region(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, r[3] ?? 0);
	if (r && typeof r === "object")
		return new Region(r.x ?? 0, r.y ?? 0, r.w ?? r.width ?? 0, r.h ?? r.height ?? 0);
	return new Region();
}

/** GetView (GUIScript.cpp:1985's GetView<…>): a scripting ref resolves to its object. */
function scriptingViewOf(pyView) {
	if (!pyView) return null;
	const view = pyView.getObject?.() ?? pyView;
	return typeof view?.removeScriptingRef === "function" ? view : null;
}

/** RemoveView's `PyObject_SetAttrString(pyView, "ID", -1)` — invalidate the handle. */
function invalidateViewRef(ref) {
	if (ref && typeof ref === "object" && "Id" in ref) ref.Id = -1;
}

/** A StoreSession over `store` with the services the GUIScript bindings use
 * (ChangeStoreItem / IsValidStoreItem) — the host's own transaction session
 * (boot's openStoreSession) stays the one the shop window drives. */
function storeSessionFor(gs, store) {
	return new StoreSession(store, {
		game: gs.getGame?.() ?? gs.game,
		services: {
			getItem: (ref) => gs.gameData?.getItem?.(ref, true) ?? null,
			freeItem: (itm, ref, free) => gs.gameData?.freeItem?.(itm, ref, free),
			getStore: (name) => gs.gameData?.getStore?.(name) ?? null,
			hasFeature: gs.hasFeature,
			querySlot: (slot) => gs.getGame?.()?.slotTable?.querySlot?.(slot) ?? slot,
		},
	});
}

/** A DataView over the game's maze buffer (Game.h:138–179), or null when no maze
 * has been set up (SetupMaze / the GAM importer allocate it). */
function mazeView(gs) {
	const data = gs.game?.mazedata;
	if (!data) return null;
	return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

/** GameTypeHint state (GUIScript.cpp:344–357) — the heaviest hint wins; the host
 * reads it through `getGameTypeHint()`. */
let gameTypeHint = "";
let gameTypeHintWeight = 0;

/**
 * AddGameTypeHint (GUIScript.cpp:12692–12705) — the highest weight wins and a tie keeps the
 * first hint (a plain `>`, `:12699`). Exported so the autodetect runner can be given a
 * facade that only carries this one binding.
 * @param {string} type the game type, e.g. "bg2" | "iwd2"
 * @param {number} weight the confidence; standard games stay at or below 100
 */
export function addGameTypeHint(type, weight) {
	const w = Number(weight) | 0;
	if (w > gameTypeHintWeight) {
		gameTypeHintWeight = w;
		gameTypeHint = String(type ?? "");
	}
}

/** The winning game-type hint (GUIScript.cpp:344–357). */
export function getGameTypeHint() {
	return gameTypeHint;
}

/** Reset the hint globals — test isolation only (upstream keeps them forever). */
export function resetGameTypeHint() {
	gameTypeHint = "";
	gameTypeHintWeight = 0;
}

/**
 * GUIScript::Autodetect (GUIScript.cpp:13277–13304) — run every game's `Autodetect` module
 * and answer the winning hint. Upstream walks the `GUIScripts/` directory and executes each
 * `<game>/Autodetect.py` (`:13267`); the port has its modules in a registry passed in (there
 * is no scripts tree on disk). That is the only deviation, and it cannot change the answer:
 * the hint keeps the maximum weight, so walk order is irrelevant.
 *
 * @param {object} svc the facade the modules call (`AddGameTypeHint`)
 * @param {Iterable<{detect: (svc: object) => void}>} [modules] the registry, in any order
 * @returns {string} the detected game type, or "" when nothing hinted
 */
export function autodetectGameType(svc, modules) {
	Log(LogLevel.MESSAGE, "GUIScript", "Detecting GameType."); // :13258
	for (const mod of modules ?? []) {
		if (typeof mod?.detect !== "function") {
			Log(LogLevel.ERROR, "GUIScript", "Autodetect module without detect()");
			continue;
		}
		mod.detect(svc);
	}
	const type = getGameTypeHint();
	if (type)
		Log(LogLevel.MESSAGE, "GUIScript", "Detected GameType: {}", type); // :13275
	else Log(LogLevel.ERROR, "GUIScript", "Failed to detect game type."); // :13279
	return type;
}

/** Window::ShowModal shadow enum (Window.h) — DisplayModal's argument. */
const ModalShadow = Object.freeze({ None: 0, Grey: 1, Black: 2 });

/**
 * GemRB.CreateMovement (GUIScript.cpp:2774–2790) — `Map::MoveToNewArea` with the
 * feature-selected travel mode (TEAM_MOVEMENT sends the whole party, `CT_WHOLE`;
 * every other game only the members coming closer, `CT_GO_CLOSER`). Upstream returns
 * None after a synchronous load; a platform whose filesystem is asynchronous
 * prepares the destination first (`game.services.prepareArea`), and the port hands
 * that promise back so the GUI's travel feedback can still wait for the move
 * (GUIMACommon.py:34–40). Module level so the boot API reuses this one copy of the
 * law (rule 11) instead of keeping its own.
 *
 * @param {object} gs the GemRB facade
 * @param {string} area destination resref
 * @param {string} entrance entrance name (GUIMACommon falls back to FROMMAP)
 * @param {number} [direction] the travel direction
 * @returns {true|false|Promise<true|false>} false when the move was refused
 */
export function createMovement(gs, area, entrance, direction = 0) {
	const getGame = () => gs.getGame?.() ?? gs.game ?? null;
	const game = getGame();
	// `Game::currentArea` is the MAP (`Game::GetCurrentArea`, Game.h); `game.currentArea`
	// is only the area-name string (Game.js:225/468), so ask the accessor.
	const map = game?.getCurrentArea?.() ?? null;
	if (!map?.moveToNewArea) {
		scriptError("CreateMovement", "no map");
		return false;
	}
	const everyone = gs.hasFeature?.(GFFlags.TEAM_MOVEMENT) ? CT.WHOLE : CT.GO_CLOSER;
	const move = () =>
		map.moveToNewArea(String(area), String(entrance), direction >>> 0, everyone, null, game);
	if (game.getMap?.(String(area), false)) return move();
	// Map.cpp:263 loads the destination synchronously upstream; the port's platform
	// seam may need to prepare it first, so the move resumes on the promise.
	let preparation;
	try {
		preparation = game.services?.prepareArea?.(String(area));
	} catch (err) {
		Log(LogLevel.ERROR, "GUIScript", "CreateMovement: could not prepare {}: {}", area, err);
		return false;
	}
	if (!preparation) {
		Log(
			LogLevel.ERROR,
			"GUIScript",
			"CreateMovement: destination {} is not loaded and the host cannot prepare it",
			area,
		);
		return false;
	}
	return Promise.resolve(preparation)
		.then(() => {
			if (
				getGame() !== game ||
				game.getCurrentArea?.() !== map ||
				!game.getMap?.(String(area), false)
			) {
				Log(
					LogLevel.WARNING,
					"GUIScript",
					"CreateMovement: {} unavailable or the game or source area changed",
					area,
				);
				return false;
			}
			return move();
		})
		.catch((err) => {
			Log(LogLevel.ERROR, "GUIScript", "CreateMovement: could not travel to {}: {}", area, err);
			return false;
		});
}

export const PY_BINDINGS = Object.freeze({
	/* ---- Button (GUIScript.cpp:2387–3638) ---- */
	/** Button_EnableBorder (GUIScript.cpp:2525–2535). */
	Button_EnableBorder: (_gs, btn, index, enabled) => {
		if (!btn) return scriptError("Button_EnableBorder", "no button");
		btn.enableBorder(index, enabled !== 0);
		return null;
	},
	/** Button_SetAnchor (GUIScript.cpp:2590–2600). */
	Button_SetAnchor: (_gs, btn, x, y) => {
		if (!btn) return scriptError("Button_SetAnchor", "no button");
		btn.setAnchor(x, y);
		return null;
	},
	/** Button_SetBorder (GUIScript.cpp:2492–2523) — the C++ signature is
	 * SetBorder(BorderIndex, rgn, color, enabled, filled); the port's own
	 * setBorder takes (index, color, enabled, filled, rect) and defaults the region
	 * to the button's frame, which is upstream's `Region(Point(), Dimensions())`. */
	Button_SetBorder: (_gs, btn, index, color, enabled = 0, filled = 0, rect = null) => {
		if (!btn) return scriptError("Button_SetBorder", "no button");
		btn.setBorder(index, color, enabled !== 0, filled !== 0, rect ?? null);
		return null;
	},
	/** Button_SetHotKey (GUIScript.cpp:2951–3006): three forms — None clears, a
	 * one-character string is a literal key, a longer string names a keymap. */
	Button_SetHotKey: (gs, btn, key, mods = 0, global = 0) => {
		if (!btn) return scriptError("Button_SetHotKey", "no button");
		if (key === null || key === undefined) btn.setHotKey(0, 0, false);
		else if (typeof key === "string" && key.length === 1)
			btn.setHotKey(key.charCodeAt(0), mods, global !== 0);
		else setKeymapHotKey(gs, btn, String(key), global !== 0);
		return null;
	},
	/** Button_SetItemIcon (GUIScript.cpp:6610–6622) → SetItemIcon (:6568). */
	Button_SetItemIcon: (
		gs,
		btn,
		resref,
		which = 0,
		tooltip = 0,
		functionKey = 0,
		item2 = null,
		bam3 = null,
	) => setItemIcon(gs, btn, resref, which, tooltip, functionKey, item2 ?? ""),
	/** Button_SetOverlay (GUIScript.cpp:2440–2462) — SetHorizontalOverlay with the
	 * ratio clamped (the comment says clipping cannot be used: changing the ratio
	 * is what starts the colour animation). */
	Button_SetOverlay: (_gs, btn, clipping, src, dest) => {
		if (!btn) return scriptError("Button_SetOverlay", "no button");
		btn.setHorizontalOverlay(Math.min(1, Math.max(0, clipping)), src, dest);
		return null;
	},
	/** Button_SetPictureClipping (GUIScript.cpp:3340–3350). */
	Button_SetPictureClipping: (_gs, btn, clip) => {
		btn.setPictureClipping(clip);
		return null;
	},
	/** Button_SetPushOffset (GUIScript.cpp:2617–2627). */
	Button_SetPushOffset: (_gs, btn, x, y) => {
		if (!btn) return scriptError("Button_SetPushOffset", "no button");
		btn.setPushOffset(x, y);
		return null;
	},
	/** Button_SetState (GUIScript.cpp:3311–3321). */
	Button_SetState: (_gs, btn, state) => {
		if (!btn) return scriptError("Button_SetState", "no button");
		btn.setState(state);
		return null;
	},
	/** Button_SetActionIcon (GUIScript.cpp:10588–10600) → SetActionIcon (:10519):
	 * Python passes (btn, dict, Index[, Function]); the port's setActionIcon takes
	 * the handlers map last. */
	Button_SetActionIcon: (gs, btn, handlers, index, functionKey = 0) =>
		setActionIcon(gs, btn, index, functionKey, handlers ?? {}),
	/** Button_SetAnimation (GUIScript.cpp:3584–3638). */
	Button_SetAnimation: (gs, btn, resref, cycle = 0, flags = 0, cols = null) =>
		setAnimation(gs, btn, resref, cycle, flags, cols),
	/** Button_SetPLT (GUIScript.cpp:3433–3500). */
	Button_SetPLT: (gs, btn, ref, colors, type = 0) => setPlt(gs, btn, ref, colors, type),
	/** Button_SetPicture (GUIScript.cpp:3372–3400): both arguments go through
	 * SpriteFromPy (:3386, :3390) — a resref is looked up, a sprite passes through —
	 * then the first picture, else the default one, else a cleared picture plus the
	 * logged refusal (:3392–3396). */
	Button_SetPicture: (gs, btn, picture, defaultPicture = null) =>
		buttonSetPicture(gs, btn, picture, defaultPicture),
	/** Button_SetSpellIcon (GUIScript.cpp:6464–6476) → SetSpellIcon (:6418). */
	Button_SetSpellIcon: (gs, btn, resref, type, tooltip = 0, functionKey = 0) =>
		setSpellIcon(gs, btn, resref, type, tooltip, functionKey),
	/** Button_SetSprites (GUIScript.cpp:2387–2421). */
	Button_SetSprites: (gs, btn, resref, cycle, unpressed, pressed, selected, disabled) =>
		setSprites(gs, btn, resref, cycle, unpressed, pressed, selected, disabled),

	/* ---- Control (GUIScript.cpp:1222–1855) ---- */
	/** Control_QueryText (GUIScript.cpp:1276–1286) → Control::QueryText. */
	Control_QueryText: (_gs, ctrl) => {
		if (!ctrl) return scriptError("Control_QueryText", "no control");
		return ctrl.queryText();
	},
	/** Control_SetAction (GUIScript.cpp:1659–1675) → Control::SetAction(handler,
	 * Action, button, mod, count); controlActionKey packs (type, mod, button, count). */
	Control_SetAction: (
		_gs,
		ctrl,
		handler,
		type = ControlAction.Click,
		button = 0,
		mod = 0,
		count = 0,
	) => {
		if (!ctrl) return scriptError("Control_SetAction", "no control");
		ctrl.setAction(controlActionKey(type, mod, button, count), handler ?? null);
		return null;
	},
	/** Control_SetActionInterval (GUIScript.cpp:1696–1708). */
	Control_SetActionInterval: (_gs, ctrl, interval = Control.ActionRepeatDelay) => {
		if (!ctrl) return scriptError("Control_SetActionInterval", "no control");
		ctrl.setActionInterval(interval);
		return null;
	},
	/** Control_SetColor (GUIScript.cpp:1225–1247). */
	Control_SetColor: (gs, ctrl, color, colorType = COLOR_TYPE.NORMAL) =>
		controlSetColor(gs, ctrl, color, colorType),
	/** Control_SetFont (GUIScript.cpp:2553–2571). */
	Control_SetFont: (gs, ctrl, resref, which = 0) => controlSetFont(gs, ctrl, resref, which),
	/** Control_SetStatus (GUIScript.cpp:1773–1796) — a button takes the state, a
	 * world map ignores it, everything else takes it as its value. */
	Control_SetStatus: (_gs, ctrl, status) => {
		if (!ctrl) return scriptError("Control_SetStatus", "no control");
		if (ctrl.ControlType === ControlType.BUTTON) ctrl.setState(status);
		else if (ctrl.ControlType !== ControlType.WORLDMAP) ctrl.setValue(status);
		return null;
	},
	/** Control_SetText (GUIScript.cpp:1330–1350) — a number is a StrRef, None
	 * clears, anything else is the text itself. */
	Control_SetText: (gs, ctrl, text) => {
		if (!ctrl) return scriptError("Control_SetText", "no control");
		if (typeof text === "number") ctrl.setText(gs.getString(text));
		else if (text === null || text === undefined) ctrl.setText("");
		else ctrl.setText(String(text));
		return null;
	},
	/** Control_SetValue (GUIScript.cpp:1815–1834). */
	Control_SetValue: (_gs, ctrl, value) => {
		if (!ctrl) return scriptError("Control_SetValue", "no control");
		ctrl.setValue(typeof value === "number" ? value >>> 0 : INVALID_VALUE);
		return null;
	},
	/** Control_SetVarAssoc (GUIScript.cpp:1855–1881). */
	Control_SetVarAssoc: (gs, ctrl, varName, value, min = INVALID_VALUE, max = INVALID_VALUE) =>
		controlSetVarAssoc(gs, ctrl, varName, value, min, max),

	/* ---- View / Window / Scrollable (GUIScript.cpp:1007–2353, 1184) ---- */
	/** View_AddAlias (GUIScript.cpp:1085–1109) → View::AssignScriptingRef. */
	View_AddAlias: (_gs, view, group, controlId = 0, overwrite = 0) => {
		if (!view) return scriptError("View_AddAlias", "no view");
		if (overwrite) {
			const old = view.getScriptingRef?.(controlId, group);
			if (old) view.removeScriptingRef?.(old);
		}
		view.assignScriptingRef(controlId, group);
		return null;
	},
	/** View_AddSubview (GUIScript.cpp:1007–1083): AddSubviewInFrontOfView(sub,
	 * sibling), and when an `id` is passed the subview takes a new scripting ref under it —
	 * upstream's optional third argument, which `GView.ReparentSubview` and IWD2's HUD use
	 * to move a control into another window without keeping its old id
	 * (`GUIClasses.py:221–231`; `iwd2/MessageWindow.py:116`).
	 *
	 * Deviation, stated: upstream leaves the old ref registered (it lives in the previous
	 * window's group and Python objects may still hold it, GUIScript.cpp:1052–1064). The port
	 * has no such holders, and a stale twin turns the new registration into an alias refusal
	 * (`registerScriptableControl` -> assignScriptingRef, View.js:997–1000), so the ref is
	 * *replaced*: one ref per view, the new id. */
	View_AddSubview: (_gs, superView, subView, sibling = null, id = null) => {
		if (!superView || !subView) return scriptError("View_AddSubview", "no view");
		superView.addSubviewInFrontOfView(subView, sibling);
		const numeric = id === null || id === undefined ? null : Number(id);
		if (numeric !== null && numeric !== -1) {
			registerScriptableControl(subView, numeric, subView.firstScriptingRef?.() ?? null);
		}
		return null;
	},
	/** View_Focus (GUIScript.cpp:2353–2366). */
	View_Focus: (_gs, view) => {
		if (!view) return scriptError("View_Focus", "no view");
		const win = view.getWindow?.();
		if (!win) return scriptError("View_Focus", "view has no window");
		win.setFocused(view);
		return null;
	},
	/** View_GetFrame (GUIScript.cpp:2175–2183) — Python gets {x, y, w, h}. */
	View_GetFrame: (_gs, view) => {
		if (!view) return scriptError("View_GetFrame", "no view");
		const frame = view.Frame();
		return { x: frame.x, y: frame.y, w: frame.w, h: frame.h };
	},
	/** View_SetBackground (GUIScript.cpp:2243–2267) — None clears, a colour dict
	 * paints a flat colour, a resref resolves through SpriteFromPy, anything else is
	 * already a sprite. */
	View_SetBackground: (gs, view, background) => {
		if (!view) return scriptError("View_SetBackground", "no view");
		viewSetBackground(view, background, gs);
		return null;
	},
	/** View_SetEventProxy (GUIScript.cpp:2138–2153). */
	View_SetEventProxy: (_gs, view, proxy) => {
		if (!view) return scriptError("View_SetEventProxy", "no view");
		view.setEventProxy(proxy ?? null);
		return null;
	},
	/** View_SetFlags (GUIScript.cpp:2291–2309). */
	View_SetFlags: (_gs, view, flags, operation = BitOp.SET) => setViewFlags(view, flags, operation),
	/** View_SetFrame (GUIScript.cpp:2206–2219). */
	View_SetFrame: (_gs, view, rect) => {
		if (!view) return scriptError("View_SetFrame", "no view");
		view.setFrame(rect);
		return null;
	},
	/** View_SetResizeFlags (GUIScript.cpp:2331–2341). */
	View_SetResizeFlags: (_gs, view, flags, operation = BitOp.SET) => {
		if (!view) return scriptError("View_SetResizeFlags", "no view");
		view.setAutoResizeFlags(flags, operation);
		return null;
	},
	/** View_SetTooltip (GUIScript.cpp:1429–1445). */
	View_SetTooltip: (gs, view, value) => setViewTooltip(gs, view, value),
	/** Window_Focus (GUIScript.cpp:1462–1481) — a subview must belong to the
	 * window; no argument focuses the window itself. */
	Window_Focus: (_gs, win, view = null) => {
		if (!win) return scriptError("Window_Focus", "no window");
		if (view) {
			if (view.getWindow?.() !== win) return scriptError("Window_Focus", "view is not a subview");
			win.setFocused(view);
		} else win.focus();
		return null;
	},
	/** Window_SetAction (GUIScript.cpp:1611–1626) → Window::SetAction(handler, Action). */
	Window_SetAction: (_gs, win, handler, action = 0) => {
		if (!win) return scriptError("Window_SetAction", "no window");
		win.setEventHandler(action, handler ?? null);
		return null;
	},
	/** Window_ShowModal (GUIScript.cpp:1535–1551). */
	Window_ShowModal: (_gs, win, shadow = ModalShadow.None) => {
		if (!win) return scriptError("Window_ShowModal", "no window");
		if (!win.displayModal(shadow))
			return scriptError("Window_ShowModal", "window is already closed");
		return null;
	},
	/** Scrollable_Scroll (GUIScript.cpp:1182–1198) — a relative delta or an absolute
	 * position; ScrollBar/flat-list views are the Scrollable implementors. */
	Scrollable_Scroll: (_gs, view, x, y, relative = 0) => {
		if (!view) return scriptError("Scrollable_Scroll", "no view");
		if (relative) view.scrollDelta?.({ x, y });
		else view.scrollTo?.({ x, y });
		return null;
	},
	/** TextArea_Append (GUIScript.cpp:1379–1395) — a number is a StrRef. */
	TextArea_Append: (gs, ta, text, flags = 0) => {
		if (!ta) return scriptError("TextArea_Append", "no text area");
		if (typeof text === "number") ta.appendText(gs.getString(text, flags));
		else ta.appendText(String(text));
		return null;
	},
	/** TextEdit_SetBufferLength (GUIScript.cpp:1298–1308). */
	TextEdit_SetBufferLength: (_gs, edit, length) => {
		if (!edit) return scriptError("TextEdit_SetBufferLength", "no text edit");
		edit.setBufferLength(length);
		return null;
	},

	/* ---- Table / Symbol sections — GUIScript.cpp:693–894 (table), 923–1005 (symbol) ---- */
	/** Table_FindValue (GUIScript.cpp:693–733) — npos reads as None. */
	Table_FindValue: (_gs, table, column, value, start = 0) => {
		const found = table.findTableValue(column, value, start);
		return found === TABLE_NPOS ? null : found;
	},
	/** Table_GetValue (GUIScript.cpp:622–671) — row and column must be the same
	 * kind (:639–641 AttributeError); GTV_REF resolves the cell through the string
	 * table, which is what `getString` supplies here. */
	Table_GetValue: (gs, table, row, col, type = -1) => {
		if (row !== null && col !== null && typeof row !== typeof col) {
			return scriptError("Table_GetValue", "row and column must be the same kind");
		}
		return tableGetValue(table, row, col, type, gs.getString ? (ref) => gs.getString(ref) : null);
	},
	/** Table_GetColumnCount (GUIScript.cpp:894–905). */
	Table_GetColumnCount: (_gs, table, row = 0) => table.getColumnCount(row),
	/** Table_GetColumnIndex (GUIScript.cpp:806–824) — npos reads as None. */
	Table_GetColumnIndex: (_gs, table, name) => {
		const index = table.getColumnIndex(name);
		return index === TABLE_NPOS ? null : index;
	},
	/** Table_GetColumnName (GUIScript.cpp:838–853). */
	Table_GetColumnName: (_gs, table, column) => table.getColumnName(column),
	/** Table_GetRowCount (GUIScript.cpp:867–878). */
	Table_GetRowCount: (_gs, table) => table.getRowCount(),
	/** Table_GetRowIndex (GUIScript.cpp:745–763) — npos reads as None. */
	Table_GetRowIndex: (_gs, table, name) => {
		const index = table.getRowIndex(name);
		return index === TABLE_NPOS ? null : index;
	},
	/** Table_GetRowName (GUIScript.cpp:777–789). */
	Table_GetRowName: (_gs, table, row) => table.getRowName(row),
	/** Symbol_GetValue (GUIScript.cpp:962–1003) — a string looks up its value, a
	 * number looks up its string (SymbolMgr.h:31–32's overload pair). */
	Symbol_GetValue: (_gs, symbols, key) => {
		if (!symbols) return scriptError("Symbol_GetValue", "no symbol table");
		return symbols.getValue(key);
	},
	/** LoadSymbol (GUIScript.cpp:921–933) — an unknown .IDS reads as None. */
	LoadSymbol: (gs, resref) => loadSymbol(gs, resref),

	ChangeContainerItem: changeContainerItem,
	ConsolidateLoot: consolidateLoot,
	DispelEffect: dispelEffect,
	DragItem: dragItem,
	DropDraggedItem: dropDraggedItem,
	GetContainer: getContainer,
	GetContainerItem: getContainerItem,
	GetEffects: getEffects,
	GetInventoryInfo: getInventoryInfo,
	GetKnownSpell: getKnownSpell,
	GetKnownSpellsCount: getKnownSpellsCount,
	GetMemorizableSpellsCount: getMemorizableSpellsCount,
	GetMemorizedSpell: getMemorizedSpell,
	GetMemorizedSpellsCount: getMemorizedSpellsCount,
	GetPlayerPortrait: getPlayerPortrait,
	GetSlotType: getSlotType,
	// GetSlots (GUIScript.cpp:9012–9069) reads the slot table through `gs.getGame()`
	// and asks the actor for each slot, and upstream's GET_ACTOR_GLOBAL (:123–132) is the
	// id law, so the binding resolves a party slot / global id as well as a live actor.
	GetSlots: (gs, globalID, ...rest) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.inventory) return scriptError("GetSlots", "actor not found", String(globalID));
		return getSlots(gs, actor, ...rest);
	},
	GetSpellCastOn: getSpellCastOn,
	HasSpecialItem: hasSpecialItem,
	HasSpecialSpell: hasSpecialSpell,
	IsDraggingItem: isDraggingItem,
	LeaveContainer: leaveContainer,
	LeaveParty: leaveParty,
	MemorizeSpell: memorizeSpell,
	PrepareSpontaneousCast: prepareSpontaneousCast,
	// RemoveSpell (GUIScript.cpp:8632–8654) — a global id, like every binding here; the
	// script layer calls it with `GemRB.GetVar("Slot")` (`IDLUCommon.setSpell`).
	RemoveSpell: (gs, globalID, ...rest) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.spellbook) return scriptError("RemoveSpell", "no spellbook", String(globalID));
		return removeSpell(gs, actor, ...rest);
	},
	RunRestScripts: runRestScripts,
	// SetEquippedQuickSlot (GUIScript.cpp:10958–11028) — takes the actor's global id.
	SetEquippedQuickSlot: (gs, globalID, slot, ability = -1) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetEquippedQuickSlot", "actor not found", String(globalID));
		return setEquippedQuickSlot(gs, actor, slot, ability);
	},
	SetupQuickItemSlot: setupQuickItemSlot,
	SetupQuickSlot: setupQuickSlot,
	SetupQuickSpell: setupQuickSpell,
	TextArea_ListResources: textAreaListResources,
	TextArea_SetChapterText: textAreaSetChapterText,
	TextArea_SetOptions: textAreaSetOptions,
	UnmemorizeSpell: unmemorizeSpell,
	UseItem: useItem,
	/** GetJournalSize (GUIScript.cpp:5022–5031) / GetJournalEntry (GUIScript.cpp:5061–5082) — the
	 * facade's game replaces upstream's `GET_GAME()` here. */
	GetJournalSize: (gs, chapter, section = -1) => getJournalSize(gs.getGame?.(), chapter, section),
	GetJournalEntry: (gs, chapter, index, section = -1) =>
		getJournalEntry(gs.getGame?.(), chapter, index, section),
	/** SetJournalEntry (GUIScript.cpp:5084–5139) — game comes from the facade, and new
	 * text is allocated through `core->UpdateString` (`:5122–5126`), which the facade's
	 * `CreateString` is (`:5543–5552` → Interface.cpp:1345–1352). Passing no allocator
	 * made every user note a logged refusal ("no string table for new text"), so a
	 * binding-only bag (no host member over it) dropped the text GUIJRNL.py:118–122
	 * stores. */
	SetJournalEntry: (gs, refOrText, section = -1, chapter = -1, feedback = ieStrRef.INVALID) => {
		const allocate =
			typeof gs.createString === "function"
				? (text) => gs.createString(ieStrRef.INVALID, text)
				: null;
		return setJournalEntry(gs.getGame?.() ?? gs, refOrText, section, chapter, feedback, allocate);
	},

	/* ---- the player / party readouts (GUIScript.cpp:4793–6279, 9769–12310) ---- */
	/** GetPlayerLevel (GUIScript.cpp:5440–5450). */
	GetPlayerLevel: (gs, globalID, classis) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetPlayerLevel", "actor not found", String(globalID));
		return actor.getClassLevel(classis);
	},
	/** GetPlayerName (GUIScript.cpp:5470–5495) — 0 short, 1 long, 2 script, else
	 * the default name (the one the records/death windows show). */
	GetPlayerName: (gs, globalID, which = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetPlayerName", "actor not found", String(globalID));
		if (which === 1) return actor.getLongName();
		if (which === 2) return actor.getScriptName();
		if (which === 0) return actor.getShortName();
		return actor.getDefaultName();
	},
	/** GetPlayerScript (GUIScript.cpp:6221–6233) — an empty slot reads as None. */
	GetPlayerScript: (gs, globalID, index = SCR.CLASS) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetPlayerScript", "actor not found", String(globalID));
		const script = actor.getScript(index);
		return script ? script : null;
	},
	/** GetPlayerSound (GUIScript.cpp:5630–5641). */
	GetPlayerSound: (gs, globalID, flag = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetPlayerSound", "actor not found", String(globalID));
		return actor.getSoundFolder(flag !== 0);
	},
	/** GetPlayerStates (GUIScript.cpp:5385–5395) — PCStats::GetStateString. */
	GetPlayerStates: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.PCStats) return scriptError("GetPlayerStates", "actor has no PCStats");
		return actor.PCStats.getStateString();
	},
	/** GetPlayerString (GUIScript.cpp:6108–6122) — the verbal-constant StrRef. */
	GetPlayerString: (gs, globalID, index) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetPlayerString", "actor not found", String(globalID));
		if (!(index < Verbal.count))
			return scriptError("GetPlayerString", "string slot out of range", String(index));
		return actor.StrRefs[index] ?? 0;
	},
	/** SetPlayerName (GUIScript.cpp:5515–5530) — upstream also sets MC_EXPORTABLE. */
	SetPlayerName: (gs, globalID, name, which = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetPlayerName", "actor not found", String(globalID));
		actor.setName(String(name ?? ""), which);
		actor.setBase?.(IE.IE_MC_FLAGS, (actor.getBase?.(IE.IE_MC_FLAGS) ?? 0) | IE.MC_EXPORTABLE);
		return null;
	},
	/** SetPlayerScript (GUIScript.cpp:6253–6266) — SetScript(ref, Index, true). */
	SetPlayerScript: (gs, globalID, resref, index = SCR.CLASS) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetPlayerScript", "actor not found", String(globalID));
		actor.setScript(String(resref ?? ""), index, true);
		return null;
	},
	/** SetPlayerSound (GUIScript.cpp:5603–5616). */
	SetPlayerSound: (gs, globalID, sound) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetPlayerSound", "actor not found", String(globalID));
		actor.setSoundFolder(String(sound ?? ""));
		return null;
	},
	/** SetPlayerString (GUIScript.cpp:5570–5588). */
	SetPlayerString: (gs, globalID, index, ref) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetPlayerString", "actor not found", String(globalID));
		if (!(index < Verbal.count))
			return scriptError("SetPlayerString", "string slot out of range", String(index));
		actor.StrRefs[index] = ref >>> 0;
		return null;
	},
	/** SetPlayerDialog (GUIScript.cpp:6279–6290). */
	SetPlayerDialog: (gs, globalID, resref) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetPlayerDialog", "actor not found", String(globalID));
		actor.setDialog(String(resref ?? ""));
		return null;
	},
	/** GetSelectedActors (GUIScript.cpp:12330–12344) — global ids, in order. */
	GetSelectedActors: (gs) => (gs.game?.selected ?? []).map((actor) => actor.getGlobalID()),
	/** GetSelectedSize (GUIScript.cpp:12312–12320). */
	GetSelectedSize: (gs) => gs.game?.selected?.length ?? 0,
	/** GameGetPartyGold (GUIScript.cpp:4895–4905) — see the exported helper. */
	GameGetPartyGold: gameGetPartyGold,
	/** GameSetPartyGold (GUIScript.cpp:4918–4933) — see the exported helper. */
	GameSetPartyGold: (gs, gold, flag = 0) => gameSetPartyGold(gs, gold, flag),
	/** GameGetFormation (GUIScript.cpp:4949–4971) — see the exported helper. */
	GameGetFormation: gameGetFormation,
	/** GameSetFormation (GUIScript.cpp:4984–5008). */
	GameSetFormation: (gs, formation, which = -1) => {
		if (!gs.game) return scriptError("GameSetFormation", "no game");
		if (which < 0) gs.game.whichFormation = formation & 0xffff;
		else if (which <= 4) gs.game.formations[which] = formation & 0xffff;
		return null;
	},
	/** GameGetExpansion (GUIScript.cpp:3077–3087). */
	GameGetExpansion: (gs) => gs.game?.expansion ?? 0,
	/** GameGetFirstSelectedActor (GUIScript.cpp:5979–5995) — the party slot when the
	 * actor is a PC, else its global id; 0 with nothing selected. */
	GameGetFirstSelectedActor: (gs) => {
		const actor = gs.game?.selected?.[0];
		if (!actor) return 0;
		return actor.InParty ? actor.InParty : actor.getGlobalID();
	},
	/** GetCurrentArea (GUIScript.cpp:8045–8055). */
	GetCurrentArea: (gs) => gs.game?.currentArea ?? "",
	/** GetGameTime (GUIScript.cpp:4793–4805) — game time in seconds. */
	GetGameTime: (gs) => {
		const game = gs.game;
		if (!game) return 0;
		return Math.trunc(game.gameTime / (game.time?.defaultTicksPerSec ?? 15));
	},
	/** GemRB.GetGameVar (GUIScript.cpp:4176–4188) — an unknown variable reads 0. */
	GetGameVar: (gs, name) => (gs.game ? gs.game.getGlobal(String(name ?? ""), 0) >>> 0 : 0),
	/** GetMaxEncumbrance (GUIScript.cpp:10356–10366). */
	GetMaxEncumbrance: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetMaxEncumbrance", "actor not found", String(globalID));
		return actor.getMaxEncumbrance();
	},
	/** GetDamageReduction (GUIScript.cpp:12221–12244) — missile or crushing. */
	GetDamageReduction: (gs, globalID, enchantment, missile = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetDamageReduction", "actor not found", String(globalID));
		return actor.getDamageReduction(
			missile ? IE.IE_RESISTMISSILE : IE.IE_RESISTCRUSHING,
			enchantment,
		);
	},
	/** GetAvatarsValue (GUIScript.cpp:9788–9804) — the armour-level resref. */
	GetAvatarsValue: (gs, globalID, col) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetAvatarsValue", "actor not found", String(globalID));
		return actor.getAnims().getArmourLevel(col);
	},
	/** IsDualWielding (GUIScript.cpp:12289–12300). */
	IsDualWielding: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("IsDualWielding", "actor not found", String(globalID));
		return actor.isDualWielding();
	},
	/** GetSpellFailure (GUIScript.cpp:12253–12278) — `cleric` flips the arcane flag
	 * (the C++ passes !cleric), plus the separate armour/shield penalties. */
	GetSpellFailure: (gs, globalID, cleric = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetSpellFailure", "actor not found", String(globalID));
		const penalties = actor.getArmorFailure() ?? { armor: 0, shield: 0 };
		return {
			Total: actor.getSpellFailure(!cleric),
			Armor: penalties.armor ?? 0,
			Shield: penalties.shield ?? 0,
		};
	},
	/** GameControlGetTargetMode (GUIScript.cpp:3232–3242). */
	GameControlGetTargetMode: "gameControlGetTargetMode",

	/* ---- flow / modal / debug controls (GUIScript.cpp:3137–12020) ---- */
	/** ClearActions (GUIScript.cpp:10759–10779) — IF_NOINT refuses to break, and an
	 * actor with nothing pending has nothing to break (:3158–3163). */
	ClearActions: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("ClearActions", "actor not found", String(globalID));
		if (actor.getInternalFlag() & IF.NOINT) {
			Log(LogLevel.MESSAGE, "GUIScript", "ClearActions: cannot break action");
			return null;
		}
		const lastPos = actor.objects?.LastTargetPos;
		const idle =
			!actor.hasMovementInProgress?.() &&
			!actor.Modal?.State && // Actor.h:487 — capital `Modal` (r2208, R20-S5-02)
			!actor.objects?.LastTarget &&
			(!lastPos || lastPos.isInvalid?.()) &&
			!actor.objects?.LastSpellTarget;
		if (idle) {
			Log(LogLevel.MESSAGE, "GUIScript", "ClearActions: no breakable action");
			return null;
		}
		actor.stop?.();
		actor.setModal(Modal.None);
		return null;
	},
	/** SetDefaultActions (GUIScript.cpp:10797–10804) — Actor::SetDefaultActions is a
	 * static upstream, so the module-level default-button table is written here. */
	SetDefaultActions: (_gs, qslot, slot1, slot2, slot3) => {
		Actor.prototype.setDefaultActions.call(
			null,
			qslot !== 0,
			slot1 & 0xff,
			slot2 & 0xff,
			slot3 & 0xff,
		);
		return null;
	},
	/** GetModalState (GUIScript.cpp:11097–11105). */
	GetModalState: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetModalState", "actor not found", String(globalID));
		// Actor.h:487 — the field is `Modal` (capital); a lowercase read answered 0 for
		// every state and made SetModalState throw on a real actor (r2208, R20-S5-02).
		return actor.Modal?.State ?? 0;
	},
	/** SetModalState (GUIScript.cpp:11132–11148) — the skill-checked modal applies
	 * immediately (:11937–11939). */
	SetModalState: (gs, globalID, state, spell = "") => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetModalState", "actor not found", String(globalID));
		actor.setModal(state, false);
		actor.setModalSpell?.(state, spell ?? "");
		if (actor.modalSpellSkillCheck?.()) actor.applyModal(actor.Modal.Spell);
		return null;
	},
	/** DumpActor (GUIScript.cpp:4237–4247) — Actor::dump writes the debug block. */
	DumpActor: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("DumpActor", "actor not found", String(globalID));
		actor.dump();
		return null;
	},
	/** Log (GUIScript.cpp:12754–12766) — the Python level, owner and message are
	 * passed through unchanged. */
	Log: (_gs, level, owner, message) => {
		Log(level, owner, "{0}", String(message ?? ""));
		return null;
	},
	/** Roll (GUIScript.cpp:4590–4595) — `core->Roll` itself, so the four arms of
	 * `Interface.cpp:2255–2270` hold here too: `dice < 1` and `size < 1` answer `Add`,
	 * `dice > 100` answers `Add + dice*size/2`, else one RAND(1, Size) per die. This
	 * binding used to re-implement only the looping arm, so a scripted `Roll(0, 6, 3)`
	 * returned 3+noise instead of 3 (R17-TH-03, r2107 — one law, `core/RNG.js`). */
	Roll: (_gs, dice, size, add) => roll(dice, size, add),
	/** SetTimer (GUIScript.cpp:12382–12397) — Interface::SetTimer (Interface.cpp:4230). */
	SetTimer: (_gs, handler, interval = 0, repeats = -1) => {
		if (typeof handler !== "function")
			return scriptError("SetTimer", "the handler is not callable");
		setTimer(handler, interval, repeats);
		return null;
	},
	/** EnableCheatKeys (GUIScript.cpp:545–551) — the Interface config flag. */
	EnableCheatKeys: (_gs, flag) => {
		enableCheatKeys(getConfig(), flag);
		return null;
	},
	/** AddGameTypeHint (GUIScript.cpp:12692–12705) — the heaviest hint wins, so the
	 * facade can report one game-type guess to the host. */
	AddGameTypeHint: (_gs, type, weight, _flags = 0) => {
		addGameTypeHint(type, weight);
		return null;
	},
	/** SetGlobal (GUIScript.cpp:4128–4155) — MYAREA/LOCALS resolve against the last
	 * actor (or the current area), everything else is the game variable. */
	SetGlobal: (gs, variable, context, value) => {
		const name = String(variable ?? "");
		const ctx = String(context ?? "");
		const vars = gs.getGame?.()?.variables ?? gs.variables;
		if (!vars?.setVariable) return scriptError("SetGlobal", "no variable store");
		let sender = null;
		if (ctx === "MYAREA" || ctx === "LOCALS") {
			sender = gs.gameControl?.getLastActor?.() ?? gs.game?.getCurrentArea?.() ?? null;
			if (!sender) return scriptError("SetGlobal", "no sender for MYAREA");
		}
		vars.setVariable(sender, name, value, ctx);
		return null;
	},
	/** UpdateTooltipDelay (GUIScript.cpp:1307? Interface::ApplyTooltipDelay) — the
	 * tooltip delay the GUIOPT window sets from its slider. */
	UpdateTooltipDelay: () => {
		applyTooltipDelay();
		return null;
	},
	/** SetMouseScrollSpeed (GUIScript.cpp:11490–11496); the step is derived as at the start
	 * (EDGESPEED-1). */
	SetMouseScrollSpeed: (_gs, speed) => {
		changeMouseScrollSpeed(speed);
		return null;
	},
	/** SetGamma (GUIScript.cpp:11459–11474) — brightness 0–40, contrast 0–5. */
	SetGamma: (_gs, brightness, contrast) => {
		if (brightness < 0 || brightness > 40)
			return scriptError("SetGamma", "brightness must be 0-40");
		if (contrast < 0 || contrast > 5) return scriptError("SetGamma", "contrast must be 0-5");
		if (!VideoDriver) return scriptError("SetGamma", "no video driver");
		VideoDriver.setGamma(brightness, contrast);
		return null;
	},
	/** GetGamePreview (GUIScript.cpp:4555–4566) — the window manager's scaled
	 * screenshot; no manager (headless) reads as None. */
	GetGamePreview: (gs) => {
		const wm = gs.windowManager;
		if (!wm?.getScreenshotPreview) return null;
		if (!VideoDriver) return null;
		return wm.getScreenshotPreview(VideoDriver);
	},
	/** VerbalConstant (GUIScript.cpp:3690–3713) — the sound-set entry to speak;
	 * out-of-range slots are refused (:6068–6070). */
	VerbalConstant: (gs, globalID, index) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("VerbalConstant", "actor not found", String(globalID));
		if (!(index < Verbal.count)) return scriptError("VerbalConstant", "sound-set entry too large");
		actor.verbalConstant(index);
		return null;
	},

	/* ---- game state, slots and exploration (GUIScript.cpp:4001–11515) ---- */
	/** GameSetReputation (GUIScript.cpp:4836–4845). */
	GameSetReputation: (gs, reputation) => {
		if (!gs.game) return scriptError("GameSetReputation", "no game");
		gs.game.setReputation(reputation >>> 0);
		return null;
	},
	/** IncreaseReputation (GUIScript.cpp:4863–4880) — a donation below the
	 * reputation table's threshold buys nothing (:10732–10735). */
	IncreaseReputation: (gs, donation) => {
		const game = gs.game;
		const data = gs.gameData;
		if (!game || !data) return scriptError("IncreaseReputation", "no game");
		const limit = data.getReputationMod(8);
		if (limit > donation) return 0;
		const increase = data.getReputationMod(4);
		if (increase) game.setReputation(game.reputation + increase);
		return increase;
	},
	/** GameSetPartySize (GUIScript.cpp:3022–3032). */
	GameSetPartySize: (gs, flags) => {
		if (!gs.game) return scriptError("GameSetPartySize", "no game");
		gs.game.setPartySize(flags);
		return null;
	},
	/** GameSetProtagonistMode (GUIScript.cpp:3053–3063). */
	GameSetProtagonistMode: (gs, mode) => {
		if (!gs.game) return scriptError("GameSetProtagonistMode", "no game");
		gs.game.setProtagonistMode(mode & 0xff);
		return null;
	},
	/** GameSetScreenFlags (GUIScript.cpp:3137–3144) — Game::SetControlStatus returns the
	 * changed flag. */
	GameSetScreenFlags: (gs, flags, operation) => {
		if (!gs.game) return scriptError("GameSetScreenFlags", "no game");
		return gs.game.setControlStatus(flags, operation);
	},
	/** GameControlLocateActor (GUIScript.cpp:3250–3267) — see the exported helper. */
	GameControlLocateActor: gameControlLocateActor,
	/** GetEquippedAmmunition (GUIScript.cpp:11064–11079) — the inventory slot index of
	 * the equipped missile, or -1 when the equipped slot is not a missile. */
	GetEquippedAmmunition: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.inventory)
			return scriptError("GetEquippedAmmunition", "actor not found", String(globalID));
		const slots = gs.game?.slotTable;
		if (!slots) return scriptError("GetEquippedAmmunition", "no slot table");
		const equipped = actor.inventory.getEquippedSlot();
		return slots.querySlotEffects(equipped) === SLOT_EFFECT.MISSILE ? slots.findSlot(equipped) : -1;
	},
	/** CanUseItemType (GUIScript.cpp:8954–8988) — the slot type law; a missing item
	 * reads 0 with the logged refusal (:3301–3304). */
	CanUseItemType: (gs, slotType, resref, globalID = 0, equipped = 0) => {
		if (!resref) return 0;
		const item = gs.gameData?.getItem?.(resref, true);
		if (!item) {
			Log(LogLevel.MESSAGE, "GUIScript", "CanUseItemType: no ITM {}", resref);
			return 0;
		}
		let actor = null;
		if (globalID) {
			actor = actorOf(gs, globalID);
			if (!actor) return scriptError("CanUseItemType", "actor not found", String(globalID));
		}
		if (!gs.itemTypes?.canUseItemType) return scriptError("CanUseItemType", "no slot-type law");
		const ret = gs.itemTypes.canUseItemType(slotType, item, actor, false, equipped !== 0);
		gs.gameData.freeItem(item, resref, false); // :8986 — the GetItem reference is released
		return ret;
	},
	/** ChangeItemFlag (GUIScript.cpp:5724?) — Inventory::ChangeItemFlag at the resolved
	 * Interface slot. */
	ChangeItemFlag: (gs, globalID, slot, flags, mode) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.inventory)
			return scriptError("ChangeItemFlag", "actor not found", String(globalID));
		const slots = gs.game?.slotTable;
		if (!slots) return scriptError("ChangeItemFlag", "no slot table");
		return actor.inventory.changeItemFlag(slots.querySlot(slot), flags, mode) ? 1 : 0;
	},
	/** CheckSpecialSpell (GUIScript.cpp:8427–8437) — GameData::CheckSpecialSpell. */
	CheckSpecialSpell: (gs, globalID, resref) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("CheckSpecialSpell", "actor not found", String(globalID));
		return gs.gameData?.checkSpecialSpell?.(resref, actor) ?? 0;
	},
	/** ValidTarget (GUIScript.cpp:3665–3674) — the actor against itself. */
	ValidTarget: (gs, globalID, flags) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("ValidTarget", "actor not found", String(globalID));
		return actor.validTarget(flags, actor);
	},
	/** RevealArea (GUIScript.cpp:10061–10074) — ExploreMapChunk at the searchmap point. */
	RevealArea: (gs, x, y, radius, value) => {
		const map = gs.game?.getCurrentArea?.();
		if (!map?.exploreMapChunk) return scriptError("RevealArea", "no map");
		map.exploreMapChunk({ x, y }, radius, value);
		return null;
	},
	/** ExploreArea (GUIScript.cpp:10093–10104) — FillExplored(true|false). */
	ExploreArea: (gs, explored = false) => {
		const map = gs.game?.getCurrentArea?.();
		if (!map?.fillExplored) return scriptError("ExploreArea", "no map");
		map.fillExplored(Boolean(explored));
		return null;
	},

	/* ---- effects and the spellbook (GUIScript.cpp:8465–12400) ---- */
	/** ApplyEffect (GUIScript.cpp:11810–11845) — name+params+3 resrefs+source, with
	 * the timing word the C++ appends to the signature. */
	ApplyEffect: (
		gs,
		globalID,
		name,
		param1,
		param2,
		r1 = null,
		r2 = null,
		r3 = null,
		source = null,
		timing = FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
	) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("ApplyEffect", "actor not found", String(globalID));
		return applyNamedEffect(
			actor,
			name,
			param1,
			param2,
			r1 ?? "",
			r2 ?? "",
			r3 ?? "",
			source ?? "",
			timing,
		);
	},
	/** RemoveEffects (GUIScript.cpp:8599–8610) — EffectQueue::RemoveAllEffects. */
	RemoveEffects: (gs, globalID, resref) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.fxqueue) return scriptError("RemoveEffects", "actor not found", String(globalID));
		actor.fxqueue.removeAllEffects(resref);
		return null;
	},
	/** ModifyEffect (GUIScript.cpp:11913–11926) — EffectQueue::ModifyEffectPoint. */
	ModifyEffect: (gs, globalID, name, px, py) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.fxqueue) return scriptError("ModifyEffect", "actor not found", String(globalID));
		actor.fxqueue.modifyEffectPoint({ name, opcode: -1 }, px, py);
		return null;
	},
	/** CountSpells (GUIScript.cpp:8177–8187) — Spellbook::CountSpells(name, type, flag). */
	CountSpells: (gs, globalID, resref, spellType = -1, flag = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.spellbook) return scriptError("CountSpells", "actor not found", String(globalID));
		return actor.spellbook.countSpells(resref, spellType === -1 ? 0xffffffff : spellType, flag);
	},
	/** GetSpelldata (GUIScript.cpp:8483–8501) — the known spell names for a type
	 * mask, upper-cased like `StringToUpper(spelldata.spellName)`. */
	GetSpelldata: (gs, globalID, type = 2047) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.spellbook) return scriptError("GetSpelldata", "actor not found", String(globalID));
		const book = actor.spellbook;
		const count = book.getSpellInfoSize(type);
		const list = [];
		for (let i = 0; i < count; i++) {
			const entry = book.getSpellInfo(type, i);
			if (entry?.spellName) list.push(String(entry.spellName).toUpperCase());
		}
		return list;
	},
	/** GetSpelldataIndex (GUIScript.cpp:8454–8467) — the 1-based FindSpellInfo
	 * index minus one, so an absent spell reads -1. */
	GetSpelldataIndex: (gs, globalID, resref, type) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.spellbook)
			return scriptError("GetSpelldataIndex", "actor not found", String(globalID));
		const { index } = actor.spellbook.findSpellInfoByName(resref, type);
		return index - 1;
	},
	/** LearnSpell (GUIScript.cpp:8528–8547) — Booktype is a bit index, and a success
	 * sets EF_ACTION like the C++ (:6040–6041). */
	LearnSpell: (gs, globalID, spell, flags = 0, booktype = -1, level = -1) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.learnSpell) return scriptError("LearnSpell", "actor not found", String(globalID));
		const bookmask = booktype !== -1 ? 1 << booktype : -1;
		const ret = actor.learnSpell(spell, flags, bookmask, level);
		if (!ret) setEventFlag(EventFlags.ACTION);
		return ret;
	},
	/** SetMemorizableSpellsCount (GUIScript.cpp:8142–8153) — the wisdom bonus is
	 * the core's job, so `bonus` is false here. */
	SetMemorizableSpellsCount: (gs, globalID, value, spellType, level) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.spellbook)
			return scriptError("SetMemorizableSpellsCount", "actor not found", String(globalID));
		actor.spellbook.setMemorizableSpellsCount(value, spellType, level, false);
		return null;
	},

	/* ---- the IWD2 party/beasts/quests INI tables (GUIScript.cpp:5118–5248) ---- */
	/** GetINIBeastsKey (GUIScript.cpp:5228–5246) — no beasts.ini reads as None. */
	GetINIBeastsKey: (_gs, tag, key, def = "") => {
		const ini = getBeastsIni();
		if (!ini) return null;
		return ini.getKeyAsString(String(tag), String(key), String(def));
	},
	/** GetINIPartyCount (GUIScript.cpp:5185–5192) — the party.ini tag count. */
	GetINIPartyCount: () => {
		const ini = getPartyIni();
		if (!ini) return scriptError("GetINIPartyCount", "party.ini not loaded");
		return ini.getTagsCount();
	},
	/** GetINIPartyKey (GUIScript.cpp:5273–5284). */
	GetINIPartyKey: (_gs, tag, key, def = "") => {
		const ini = getPartyIni();
		if (!ini) return scriptError("GetINIPartyKey", "party.ini not loaded");
		return ini.getKeyAsString(String(tag), String(key), String(def));
	},
	/** GetINIQuestsKey (GUIScript.cpp:5212–5224). */
	GetINIQuestsKey: (_gs, tag, key, def = "") => {
		const ini = getQuestsIni();
		if (!ini) return scriptError("GetINIQuestsKey", "quests.ini not loaded");
		return ini.getKeyAsString(String(tag), String(key), String(def));
	},

	/* ---- the PST maze buffer (GUIScript.cpp:4201–4718, Game.h:138–193) ----
	 * Layout: 64 entries of 28 bytes (me_override@0, valid@4, accessible@8,
	 * trapped@12, traptype@16, walls@20 as an ieWord, visited@24), then the 56-byte
	 * header (Game.h:148–179 — the same strides the GAM importer packs in
	 * GAMImporter.js installMazeData). */
	GetMazeEntry: (gs, entry) => {
		if (entry < 0 || entry >= MAZE_ENTRY_COUNT) return null;
		const view = mazeView(gs);
		if (!view) return scriptError("GetMazeEntry", "no maze set up");
		const base = entry * MAZE_ENTRY_SIZE;
		return {
			Override: view.getUint32(base, true),
			Accessible: view.getUint32(base + 8, true),
			Valid: view.getUint32(base + 4, true),
			Trapped: view.getUint32(base + 12, true) ? view.getUint32(base + 16, true) : -1,
			Walls: view.getUint16(base + 20, true),
			Visited: view.getUint32(base + 24, true),
		};
	},
	/** GetMazeHeader (GUIScript.cpp:12606–12629) — no maze reads as None. */
	GetMazeHeader: (gs) => {
		const view = mazeView(gs);
		if (!view) return null;
		const h = MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE;
		const word = (i) => view.getUint32(h + i * 4, true);
		return {
			MazeX: word(0),
			MazeY: word(1),
			Pos1X: word(2),
			Pos1Y: word(3),
			Pos2X: word(4),
			Pos2Y: word(5),
			Pos3X: word(6),
			Pos3Y: word(7),
			Pos4X: word(8),
			Pos4Y: word(9),
			TrapCount: word(10),
			Inited: word(11),
		};
	},
	/** SetMazeData (GUIScript.cpp:12540–12595) — MH_POS1X (0) is header word 2. */
	SetMazeData: (gs, entry, value) => {
		const view = mazeView(gs);
		if (!view) return scriptError("SetMazeData", "no maze set up");
		if (!(entry >= 0 && entry <= 11)) return null;
		const h = MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE;
		view.setUint32(h + (entry + 2) * 4, value >>> 0, true);
		return null;
	},
	/** SetMazeEntry (GUIScript.cpp:12454–12525) — ME_OVERRIDE/TRAP/WALLS/VISITED write;
	 * VALID and ACCESSIBLE are refused, and a wall also marks the neighbour (:4678). */
	SetMazeEntry: (gs, entry, index, value) => {
		if (entry < 0 || entry > MAZE_ENTRY_COUNT - 1) return null;
		const view = mazeView(gs);
		if (!view) return scriptError("SetMazeEntry", "no maze set up");
		const base = entry * MAZE_ENTRY_SIZE;
		const setWalls = (at, bits) =>
			view.setUint16(
				at * MAZE_ENTRY_SIZE + 20,
				view.getUint16(at * MAZE_ENTRY_SIZE + 20, true) | bits,
				true,
			);
		switch (index) {
			case 0: // ME_OVERRIDE
				view.setUint32(base, value >>> 0, true);
				break;
			case 3: // ME_TRAP — -1 clears the trap, anything else sets its type
				if (value === -1) {
					view.setUint32(base + 12, 0, true);
					view.setUint32(base + 16, 0, true);
				} else {
					view.setUint32(base + 12, 1, true);
					view.setUint32(base + 16, value >>> 0, true);
				}
				break;
			case 4: // ME_WALLS — the bit pair is mirrored into the neighbour
				setWalls(entry, value & 0xffff);
				if (value & 1 /* WALL_SOUTH */ && entry % MAZE_MAX_DIM !== MAZE_MAX_DIM - 1)
					setWalls(entry + 1, 2 /* WALL_NORTH */);
				if (value & 2 /* WALL_NORTH */ && entry % MAZE_MAX_DIM)
					setWalls(entry - 1, 1 /* WALL_SOUTH */);
				if (value & 4 /* WALL_EAST */ && entry + MAZE_MAX_DIM < MAZE_ENTRY_COUNT)
					setWalls(entry + MAZE_MAX_DIM, 8 /* WALL_WEST */);
				if (value & 8 /* WALL_WEST */ && entry - MAZE_MAX_DIM >= 0)
					setWalls(entry - MAZE_MAX_DIM, 4 /* WALL_EAST */);
				break;
			case 5: // ME_VISITED
				view.setUint32(base + 24, value >>> 0, true);
				break;
			default: // ME_VALID / ME_ACCESSIBLE / unknown
				return null;
		}
		return null;
	},
	/** SetupMaze (GUIScript.cpp:12412–12435) — sizes clamped to MAZE_MAX_DIM, every
	 * in-range cell valid and accessible. */
	SetupMaze: (gs, xsize, ysize) => {
		const game = gs.game;
		if (!game) return scriptError("SetupMaze", "no game");
		if (xsize > MAZE_MAX_DIM || ysize > MAZE_MAX_DIM || xsize < 0 || ysize < 0) return null;
		const data = game.allocateMazeData();
		const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
		const h = MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE;
		view.setUint32(h, xsize, true);
		view.setUint32(h + 4, ysize, true);
		for (let i = 0; i < MAZE_ENTRY_COUNT; i++) {
			const used = Math.floor(i / MAZE_MAX_DIM) < ysize && i % MAZE_MAX_DIM < xsize;
			view.setUint32(i * MAZE_ENTRY_SIZE + 4, used ? 1 : 0, true); // valid
			view.setUint32(i * MAZE_ENTRY_SIZE + 8, used ? 1 : 0, true); // accessible
		}
		return null;
	},

	/* ---- the store window's store access (GUIScript.cpp:6818–7618) ---- */
	/** GetStoreCure (GUIScript.cpp:7845–7859) — the cure plus its TLK description. */
	GetStoreCure: (gs, index) => {
		const store = getCurrentStore();
		if (!store) return scriptError("GetStoreCure", "no current store");
		if (index >= store.CuresCount) return null;
		const cure = store.getCure(index);
		if (!cure) return null;
		const desc = gs.gameData?.getSpell?.(cure.CureResRef, true)?.SpellDesc ?? -1;
		return { CureResRef: cure.CureResRef, Price: cure.Price, Description: desc };
	},
	/** GetStoreDrink (GUIScript.cpp:7759–7774). */
	GetStoreDrink: (_gs, index) => {
		const store = getCurrentStore();
		if (!store) return scriptError("GetStoreDrink", "no current store");
		if (index >= store.DrinksCount) return null;
		const drink = store.getDrink(index);
		if (!drink) return null;
		return { DrinkName: drink.DrinkName, Price: drink.Price, Strength: drink.Strength };
	},
	/** GetStoreItem (GUIScript.cpp:7673–7738) — the STO record plus the item's
	 * name/description and the sell price with the store's markup. */
	GetStoreItem: (gs, index, rh = 0, rhstore = null) => {
		const store = rh ? rhstore : getCurrentStore();
		if (!store) return scriptError("GetStoreItem", "no current store");
		if (index >= store.getRealStockSize(storeServices(gs))) {
			Log(LogLevel.WARNING, "GUIScript", "GetStoreItem: item {} is not available", index);
			return null;
		}
		const si = store.getItem(index, true, storeServices(gs));
		if (!si) {
			Log(LogLevel.WARNING, "GUIScript", "GetStoreItem: item {} is not available", index);
			return null;
		}
		const item = gs.gameData?.getItem?.(si.ItemResRef, true);
		if (!item) {
			Log(LogLevel.WARNING, "GUIScript", "GetStoreItem: no ITM {}", si.ItemResRef);
			return null;
		}
		const identified = (si.Flags & IE_INV_ITEM.IDENTIFIED) !== 0;
		// :7725 — `int price = item->Price * store->SellMarkup / 100;`: both factors
		// are `ieDword`, so the product wraps mod 2^32 before the division (UI-INT-8).
		// `int price = item->Price * store->SellMarkup / 100;` — the ieDword product wraps, the
		// division is unsigned, and the result narrows into an `int` (GUIScript.cpp:7725).
		let price = Math.trunc((Math.imul(item.Price, store.SellMarkup) >>> 0) / 100) | 0;
		// `price *= si->Usages[0];` — int arithmetic, so the product wraps at 32 bits too.
		price = Math.imul(price, si.Usages[0]) | 0;
		if (price < 1) price = 1; // :7020 "is this correct?"
		return {
			ItemResRef: si.ItemResRef,
			Usages0: si.Usages[0],
			Usages1: si.Usages[1],
			Usages2: si.Usages[2],
			Flags: si.Flags,
			Purchased: si.PurchasedAmount,
			Amount: si.InfiniteSupply === -1 ? -1 : si.AmountInStock,
			ItemName: item.getItemName?.(identified) ?? ieStrRef.INVALID,
			ItemDesc: item.getItemDesc?.(identified) ?? ieStrRef.INVALID,
			Price: price,
		};
	},
	/** FindStoreItem (GUIScript.cpp:7319–7345) — 0 when absent, infinite or gone. */
	FindStoreItem: (gs, resref) => {
		const store = getCurrentStore();
		if (!store) return scriptError("FindStoreItem", "no current store");
		const slot = store.findItem(resref, false, storeServices(gs));
		if (slot === -1) return 0;
		const si = store.getItem(slot, true, storeServices(gs));
		if (!si) return 0;
		return si.InfiniteSupply === -1 ? 0 : si.AmountInStock;
	},
	/** EnterStore (GUIScript.cpp:6643–6655) — SetCurrentStore + EF_OPENSTORE. */
	EnterStore: (gs, resref) => {
		setCurrentStore(resref, 0, { gamedata: gs.gameData, game: gs.game });
		setEventFlag(EventFlags.OPENSTORE);
		return null;
	},
	/** LeaveStore (GUIScript.cpp:6671–6677) — CloseCurrentStore, then the portrait
	 * update the store window leaves behind. */
	LeaveStore: (gs) => {
		closeCurrentStore({ saveStore: (store) => gs.gameData?.saveStore?.(store) });
		resetEventFlag(EventFlags.OPENSTORE);
		setEventFlag(EventFlags.PORTRAIT);
		return null;
	},
	/** LoadRighthandStore (GUIScript.cpp:6695–6708) — the two-window container view's
	 * second store (upstream's `rhstore` static). The work lives in `loadRighthandStore`
	 * so the GUI scripts can drive the same one store (round 38, STORE17-F10). */
	LoadRighthandStore: (gs, resref) => {
		loadRighthandStore(gs, resref);
		return null;
	},
	/** CloseRighthandStore (GUIScript.cpp:6723–6728): save it, then unload. */
	CloseRighthandStore: (gs) => {
		closeRighthandStore(gs);
		return null;
	},
	/** SetPurchasedAmount (GUIScript.cpp:7366–7403) — clamped to the stock, and the
	 * SELECTED flag follows a non-zero amount. */
	SetPurchasedAmount: (gs, slot, tmp, type = 0) => {
		const store = type ? rhStore : getCurrentStore();
		if (!store) return scriptError("SetPurchasedAmount", "no current store");
		const si = store.getItem(slot, true, storeServices(gs));
		if (!si) return scriptError("SetPurchasedAmount", "store item not found", String(slot));
		let amount = tmp >>> 0;
		if (si.InfiniteSupply !== -1 && si.AmountInStock < amount) amount = si.AmountInStock;
		si.PurchasedAmount = amount & 0xffff;
		if (amount) si.Flags |= IE_INV_ITEM.SELECTED;
		else si.Flags &= ~IE_INV_ITEM.SELECTED;
		return null;
	},

	/** ChangeStoreItem (GUIScript.cpp:7511–7621) — the Select bit toggles a stock/slot
	 * entry, everything else is a store transaction (StoreSession.changeStoreItem).
	 * `rhstore` is the container view's second store, as upstream's static. */
	ChangeStoreItem: (gs, globalID, slot, actint) => {
		const store = getCurrentStore();
		if (!store) return scriptError("ChangeStoreItem", "No current store!");
		const game = gs.getGame?.() ?? gs.game;
		const actor = globalID > 1000 ? game?.getActorByGlobalID(globalID) : game?.findPC(globalID);
		if (!actor) return scriptError("ChangeStoreItem", "Actor not found", String(globalID));
		const action = actint >>> 0;
		const session = storeSessionFor(gs, store);
		const isSelect = (action & StoreActionFlags.Select) !== 0;
		// GUIScript.cpp:7536–7549 — the resref is copied *before* the transfer frees the
		// item, and the inventory DROP sound plays after a successful buy/steal taken from
		// the store pane (a sell or a bag transfer is silent). Omitting it left every
		// purchase silent while the code claimed "needs the audio seam; skipped with
		// movies/sounds" — both are ported (STORE17-F3, r2107).
		const buying =
			!isSelect &&
			!rhStore &&
			(action === StoreActionFlags.Buy || action === StoreActionFlags.Steal);
		const boughtRef = buying
			? (store.getItem(slot, true, storeServices(gs))?.ItemResRef ?? "")
			: "";
		const res = isSelect
			? session.changeSelectedStoreItem(actor, slot, action ^ StoreActionFlags.Select, rhStore)
			: session.changeStoreItem(actor, slot, action, rhStore);
		if (boughtRef && res === ASI.SUCCESS) {
			const sound = overrideSound(gs, boughtRef, IS_DROP);
			if (sound) {
				if (gs.playSound) gs.playSound(sound);
				else
					Log(
						LogLevel.DEBUG,
						"GUIScript",
						"purchase sound {} skipped (audio is a host seam)",
						sound,
					);
			}
		}
		return res; // null = upstream's RuntimeError, already logged by the session
	},
	/** IsValidStoreItem (GUIScript.cpp:7224–7303) — the action bitfield for slot `Slot`
	 * of the PC ("type" 0), the store (1) or the rhstore (2). */
	IsValidStoreItem: (gs, globalID, slot, type = 0) => {
		const store = getCurrentStore();
		if (!store) return scriptError("IsValidStoreItem", "No current store!");
		const game = gs.getGame?.() ?? gs.game;
		const actor = globalID > 1000 ? game?.getActorByGlobalID(globalID) : game?.findPC(globalID);
		if (!actor) return scriptError("IsValidStoreItem", "Actor not found", String(globalID));
		let si = null;
		if (type) {
			// Store.cpp:162–180's trigger walk needs game->GetSelectedPCSingle (:59) — the
			// same bag every other store read here hands in (W19-S4-04: these two were the
			// only ones still passing nothing, so a conditional stock entry was skipped on
			// every pane refresh and the action bitfield described the wrong item).
			if (type !== 2) si = store.getItem(slot, true, storeServices(gs));
			else if (rhStore) si = rhStore.getItem(slot, true, storeServices(gs));
		} else {
			si = actor.inventory.getSlotItem(game.slotTable.querySlot(slot));
		}
		if (!si) return 0;
		const session = storeSessionFor(gs, store);
		return session.isValidStoreItem(actor, si, type, rhStore) | 0;
	},
	/** StealFailed (GUIScript.cpp:12016–12051) — the reputation hit, the owner's
	 * StealFailed trigger and (bg2) the owner turning on the thief. */
	StealFailed: (gs) => {
		const store = getCurrentStore();
		if (!store) return scriptError("StealFailed", "No store loaded!");
		const game = gs.getGame?.() ?? gs.game;
		const map = game?.getCurrentArea?.();
		const ownerId = store.getOwnerID();
		const owner = map?.getActorByGlobalID?.(ownerId) ?? game?.getActorByGlobalID?.(ownerId);
		if (!owner) {
			Log(LogLevel.WARNING, "GUIScript", "No owner found!"); // :12028–12030
			return null;
		}
		const attacker = game?.findPC?.(game.getSelectedPCSingle?.());
		if (!attacker) {
			Log(LogLevel.WARNING, "GUIScript", "No thief found!"); // :12032–12034
			return null;
		}
		const repmod = gs.gameData?.getReputationMod?.(2) ?? 0;
		if (repmod) game.setReputation(game.reputation + repmod);
		if (gs.hasFeature?.(GFFlags.STEAL_IS_ATTACK)) owner.attackedBy?.(attacker);
		owner.addTrigger(new TriggerEntry(TRIGGER.stealfailed, attacker.getGlobalID()));
		return null;
	},

	/** WorldMap_GetDestinationArea (GUIScript.cpp:2850–2930) — the WorldMap control's
	 * pointed entry as the travel dictionary; the law lives on the control. */
	WorldMap_GetDestinationArea: (_gs, wmc, evalEncounter = 0) => {
		if (!wmc?.getDestinationArea) {
			Log(LogLevel.ERROR, "GUIScript", "WorldMap_GetDestinationArea: not a WorldMapControl");
			return null;
		}
		return wmc.getDestinationArea(Boolean(evalEncounter));
	},
	/** CheckFeatCondition (GUIScript.cpp:10208–10286) — stat pairs against the PC, or
	 * the "Feats" module's Check_<callback> when a callback name is given. */
	CheckFeatCondition: (gs, pc, callback, ...rest) => {
		const game = gs.getGame?.() ?? gs.game;
		const actor = pc > 1000 ? game?.getActorByGlobalID(pc) : game?.findPC(pc);
		if (!actor) return scriptError("CheckFeatCondition", "Actor not found!");
		if (typeof callback === "string" && callback) {
			// GUIScript.cpp:13127–13140: params are p0 then p3..p12
			const fn = gs.feats?.[`Check_${callback}`];
			if (!fn) return scriptError("CheckFeatCondition", "Callback failed", callback);
			return fn(pc, ...rest.slice(1, 11));
		}
		const num = (v) => Number(v) | 0;
		// GUIScript.cpp:10257 (and :10262, :10271, :10276) test the PyObject *pointer*: an
		// absent op means GREATER_OR_EQUALS, but a present 0 is `DiffMode::LESS_OR_EQUALS`. The
		// port's `num(v) || GREATER_OR_EQUALS` collapsed the two, so an iwd2 "stat <= value"
		// requirement was read as "stat >= value" (GS-2, r2116). Shipped featreq.2da uses only
		// `*`/1/2 today, which is why nothing caught it.
		const mode = (v) => (v === undefined || v === null ? DiffMode.GREATER_OR_EQUALS : num(v));
		const s1 = Number(callback) | 0;
		const [v1, s2, v2, s3, v3, s4, v4] = rest.slice(0, 7).map(num);
		const op1 = mode(rest[7]);
		const op2 = mode(rest[8]);
		const op3 = mode(rest[9]);
		const op4 = mode(rest[10]);
		let ret = true;
		if (s1 || v1) ret = diffCore(actor.getBase(s1), v1, op1);
		if (s2 || v2) ret = ret || diffCore(actor.getBase(s2), v2, op2);
		if (!ret) return 0;
		if (s3 || v3) ret = diffCore(actor.getBase(s3), v3, op3);
		if (s4 || v4) ret = ret || diffCore(actor.getBase(s4), v4, op4);
		return ret ? 1 : 0;
	},

	/** CreateView (GUIScript.cpp:1985–2117) — build a control/window at runtime and
	 * alias it under `id`; returns its scripting ref (the port's view handle). The
	 * per-type constructors are GUIClasses.createView's, as the window scripts use. */
	CreateView: (gs, id, type, rect, constructArgs = null) => {
		if (type > ControlType.INVALID) return scriptError("CreateView", "type is out of range.");
		const frame = regionFromRect(rect);
		const services = {
			getFont: (ref) => gs.getFont?.(ref) ?? null,
			getButtonFont: () => gs.getButtonFont?.() ?? null,
			// ScrollView.cpp:114–118 needs the template and Button needs a BAM factory at
			// construction; both are facade seams (wave 18 W18-S5-03 — the `gs.cache` hop
			// existed on no bag, so a runtime View was built image-less).
			getAnimationFactory: (ref) => gs.getAnimationFactory?.(ref) ?? null,
			getScrollbarTemplate: () => gs.getScrollbarTemplate?.() ?? null,
			getGame: () => gs.getGame?.() ?? gs.game,
			getWorldMap: (area) => gs.getWorldMap?.(area) ?? null,
		};
		const a = Array.isArray(constructArgs) ? constructArgs : (constructArgs ?? []);
		let view = null;
		if (type === ControlType.INVALID) {
			// :2100–2102 — IE_GUI_INVALID creates a real managed window
			view = gs.windowManager?.createWindow(id, frame) ?? null;
			if (!view) return scriptError("CreateView", "no window manager");
		} else if (type === ControlType.LABEL) {
			view = createGuiView(id, type, frame, services, {
				font: services.getFont(a[0]),
				text: a[1] ?? "",
				alignment: a[2] ?? 0,
			});
		} else if (type === ControlType.SCROLLBAR) {
			view = createGuiView(id, type, frame, services, { bam: a[0], frames: a[1] ?? [] });
			if (!view) return scriptError("CreateView", `${a[0]} BAM not found!`);
		} else if (type === ControlType.MAP) {
			view = createGuiView(id, type, frame, services, { label: a[0] ?? null });
		} else if (type === ControlType.WORLDMAP) {
			view = createGuiView(id, type, frame, services, {
				font: services.getFont(a[0]),
				anim: a[1] ?? null,
				normal: a[2],
				selected: a[3],
				notVisited: a[4],
			});
		} else if (type === ControlType.CONSOLE) {
			view = createGuiView(id, type, frame, services, { textArea: a[0] ?? null });
		} else {
			view = createGuiView(id, type, frame, services, { font: services.getFont(a[0]) });
		}
		if (!view) return scriptError("CreateView", "no view", String(type));
		// :2106–2114 — controls go into their window's group, windows under "VIEW"
		if (type < ControlType.VIEW) registerScriptableControl(view, id);
		else view.assignScriptingRef(id, "VIEW");
		return view.scriptingRefs?.[view.scriptingRefs.length - 1] ?? null;
	},
	/** RemoveView (GUIScript.cpp:1906–1950) — close a window, or delete a control
	 * (del) / detach its alias and return the tombstone ref (the group-delete path). */
	RemoveView: (gs, pyView, del = 1) => {
		const view = scriptingViewOf(pyView);
		if (!view) return scriptError("RemoveView", "Invalid view");
		if (view instanceof Window) {
			view.close();
			if (view.flags & WindowFlags.DestroyOnClose) invalidateViewRef(pyView);
			return null;
		}
		if (del) {
			invalidateViewRef(pyView);
			view.removeFromSuperview?.();
			view.clearScriptingRefs?.(); // ~View (View.cpp:35–47)
			return null;
		}
		// return a new ref for a deleted group
		const delref = view.removeScriptingRef(pyView);
		if (!delref) return scriptError("RemoveView", "no scripting ref");
		view.removeFromSuperview?.();
		return delref;
	},
	/** RemoveScriptingRef (GUIScript.cpp:1952–1964) — tombstone one alias. */
	RemoveScriptingRef: (_gs, ref) => {
		if (!ref?.getObject) return scriptError("RemoveScriptingRef", "Invalid scripting ref");
		const delref = ref.getObject().removeScriptingRef(ref);
		if (!delref) return scriptError("RemoveScriptingRef", "no scripting ref");
		return null;
	},

	/* ---- the area setters the GUIScripts drive (GUIScript.cpp:4718–4918) ---- */
	/** SetMapDoor (GUIScript.cpp:9899–9919) — the door looks the name up in the area. */
	SetMapDoor: (gs, name, state) => {
		const map = gs.game?.getCurrentArea?.();
		const door =
			map?.tileMap
				?.getDoors?.()
				.find(
					(d) =>
						String(d.DoorName ?? d.getScriptName?.() ?? "").toLowerCase() ===
						String(name).toLowerCase(),
				) ?? null;
		if (!door) return scriptError("SetMapDoor", "no such door", String(name));
		door.setDoorOpen(state, 0, 0);
		return null;
	},
	/** SetMapExit (GUIScript.cpp:9936–9967) — an exit is a ST_TRAVEL info point; no
	 * area deactivates it, an area re-points it and optionally its entrance. */
	SetMapExit: (gs, name, newArea = null, newEntrance = null) => {
		const ip = findInfoPoint(gs, name);
		if (!ip || ip.Type !== ScriptableType.ST_TRAVEL)
			return scriptError("SetMapExit", "no such exit", String(name));
		if (newArea === null) {
			ip.Flags |= TRAP.DEACTIVATED;
		} else {
			ip.Flags &= ~TRAP.DEACTIVATED;
			ip.Destination = String(newArea);
			if (newEntrance !== null) ip.EntranceName = String(newEntrance);
		}
		return null;
	},
	/** SetMapRegion (GUIScript.cpp:9983–10003) — a region's trap script; no script
	 * deactivates it. */
	SetMapRegion: (gs, name, trapScript = null) => {
		const ip = findInfoPoint(gs, name);
		if (!ip) return null; // upstream ignores an unknown region (:9993)
		if (trapScript === null) ip.Flags |= TRAP.DEACTIVATED;
		else {
			ip.Flags &= ~TRAP.DEACTIVATED;
			ip.setScript(String(trapScript), 0);
		}
		return null;
	},
	/** SetMapnote (GUIScript.cpp:9861–9883) — empty text removes the note at the
	 * point, anything else adds it. */
	SetMapnote: (gs, x, y, color = 0, text = null) => {
		const map = gs.game?.getCurrentArea?.();
		if (!map?.addMapNote) return scriptError("SetMapnote", "no map");
		const point = { x, y };
		if (text) map.addMapNote(point, color, String(text));
		else map.removeMapNote(point);
		return null;
	},
	/** SetMapAnimation (GUIScript.cpp:9818–9842) — the defaults are the C++'s own
	 * (flags 0x19, height 0x1e, appearance "every hour"). */
	SetMapAnimation: (gs, x, y, resref, flags = 0x19, cycle = 0, height = 0x1e) => {
		const map = gs.game?.getCurrentArea?.();
		if (!map?.addAnimation) return scriptError("SetMapAnimation", "no map");
		map.addAnimation({
			Pos: { x, y },
			appearance: 0xffffffff,
			Name: String(resref),
			BAM: String(resref),
			flags,
			sequence: cycle,
			height,
		});
		return null;
	},

	/* ---- IWD2 feats, ability tables and the record windows (GUIScript.cpp:9719–12220) ---- */
	/** HasFeat (GUIScript.cpp:10305–10313) — Actor::GetFeat. */
	HasFeat: (gs, globalID, feat) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("HasFeat", "actor not found", String(globalID));
		return actor.getFeat(feat);
	},
	/** SetFeat (GUIScript.cpp:10331–10341) — SetFeatValue(feat, value, false). */
	SetFeat: (gs, globalID, feat, value) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.setFeatValue) return scriptError("SetFeat", "actor not found", String(globalID));
		actor.setFeatValue(feat, value, false);
		return null;
	},
	/** GameIsBeastKnown (GUIScript.cpp:5161–5168) — Game::IsBeastKnown. */
	GameIsBeastKnown: (gs, index) => gs.game?.isBeastKnown?.(index) ?? 0,
	/** GetAbilityBonus (GUIScript.cpp:10392–10434) — the ability table's bonus column
	 * for the single selected PC. */
	GetAbilityBonus: (gs, stat, column, value, ex = 0) => {
		const actor = gs.game?.findPC?.(gs.game.getSelectedPCSingle?.() ?? 0);
		if (!actor) return scriptError("GetAbilityBonus", "actor not found");
		const data = gs.gameData;
		switch (stat) {
			case IE.IE_STR:
				return data?.getStrengthBonus?.(column, value, ex) ?? 0;
			case IE.IE_INT:
				return data?.getIntelligenceBonus?.(column, value) ?? 0;
			case IE.IE_DEX:
				return data?.getDexterityBonus?.(column, value) ?? 0;
			case IE.IE_CON:
				return data?.getConstitutionBonus?.(column, value) ?? 0;
			case IE.IE_CHR:
				return data?.getCharismaBonus?.(column, value) ?? 0;
			case IE.IE_LORE:
				return data.getLoreBonus(column, value);
			case IE.IE_REPUTATION:
				return getReaction(actor, null, data, gs.game, gs.hasFeature);
			case IE.IE_WIS:
				return data.getWisdomBonus(column, value);
			default:
				return scriptError("GetAbilityBonus", "Invalid ability!", String(stat));
		}
	},
	/** GetCombatDetails (GUIScript.cpp:12109–12199) — the report the record and
	 * inventory windows show (ported in core/CombatDetails.js). */
	GetCombatDetails: (gs, globalID, leftOrRight) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetCombatDetails", "actor not found", String(globalID));
		return getCombatDetailsReport(actor, leftOrRight);
	},
	/** GetRumour (GUIScript.cpp:10123–10134) — `percent` gates the lookup, -1 when the
	 * roll fails. */
	GetRumour: (gs, percent, rumourRef) => {
		if (RAND(0, 99) >= percent) return -1;
		// core->GetRumour, bound to the running game by the boot (STORE-RUMOUR-1)
		if (!gs.rumourOf) return scriptError("GetRumour", "no rumour lookup", String(rumourRef)) ?? -1;
		return gs.rumourOf(rumourRef) ?? -1;
	},
	/** GetPlayerActionRow (GUIScript.cpp:5408–5424) — GUIBT_COUNT action buttons. */
	GetPlayerActionRow: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.getActionButtonRow)
			return scriptError("GetPlayerActionRow", "actor not found", String(globalID));
		const row = actor.getActionButtonRow(new Array(GUIBT_COUNT));
		return Array.from({ length: GUIBT_COUNT }, (_, i) => row?.[i] ?? 0);
	},

	/* ---- items and resting (GUIScript.cpp:5118–5618, 10100–10180) ---- */
	/** FindItem (GUIScript.cpp:9069–9083) — Inventory::FindItem with the
	 * UNDROPPABLE mask upstream passes. */
	FindItem: (gs, globalID, resref) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.inventory) return scriptError("FindItem", "actor not found", String(globalID));
		return actor.inventory.findItem(resref, IE_INV_ITEM.UNDROPPABLE);
	},
	/** RemoveItem (GUIScript.cpp:8676–8696) — unequip, then remove; the boolean is
	 * "an item was there". */
	RemoveItem: (gs, globalID, slot, count = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.inventory) return scriptError("RemoveItem", "actor not found", String(globalID));
		const slots = (gs.getGame?.() ?? gs.game)?.slotTable;
		if (!slots) return scriptError("RemoveItem", "no slot table");
		const real = slots.querySlot(slot);
		actor.inventory.unEquipItem(real, false);
		return actor.inventory.removeItem(real, count) ? 1 : 0;
	},
	/** GetSprite (GUIScript.cpp:3520–3564) — see the exported helper. */
	GetSprite: getSprite,
	/** RestParty (GUIScript.cpp:11617–11655) — see the exported helper. */
	RestParty: restParty,

	/* ---- the load/save window's slot readers (GUIScript.cpp:2001–2401) ---- */
	/** SaveGame_GetDate (GUIScript.cpp:4450–4458) — the real-world save date. */
	SaveGame_GetDate: (_gs, slot) => slot?.getDate?.() ?? "",
	/** SaveGame_GetGameDate (GUIScript.cpp:4471–4479) — the in-game date string. */
	SaveGame_GetGameDate: (_gs, slot) => slot?.getGameDate?.() ?? "",
	/** SaveGame_GetName (GUIScript.cpp:4428–4437) — the save's display name. */
	SaveGame_GetName: (_gs, slot) => slot?.getName?.() ?? "",
	/** SaveGame_GetPortrait (GUIScript.cpp:4536–4544) — the party member's portrait. */
	SaveGame_GetPortrait: (_gs, slot, index) => slot?.getPortrait?.(index) ?? null,
	/** SaveGame_GetPreview (GUIScript.cpp:4512–4519) — the screenshot preview. */
	SaveGame_GetPreview: (_gs, slot) => slot?.getPreview?.() ?? null,
	/** SaveGame_GetSaveID (GUIScript.cpp:4492–4499) — the slot's numeric id. */
	SaveGame_GetSaveID: (_gs, slot) => slot?.getSaveID?.() ?? 0,
	/** GetMultiClassPenalty (GUIScript.cpp:12817–12828) — Actor::GetFavoredPenalties
	 * (the IWD2 third-edition xp penalty). */
	GetMultiClassPenalty: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.getFavoredPenalties)
			return scriptError("GetMultiClassPenalty", "actor not found", String(globalID));
		return actor.getFavoredPenalties();
	},

	/** GetPCStats (GUIScript.cpp:5739–5820) — the record window's PCStats dict:
	 * the kill counters, the favourite spell/weapon names, and the quick-slot
	 * tables (the C++ spells a few keys "QuickSpellsBookType" — kept verbatim). */
	GetPCStats: (gs, partyID) => {
		// Port convention (r2040): a GUI script may hand over the actor it already holds;
		// upstream's Python carries the party slot, which still resolves through FindPC.
		const actor = partyID?.PCStats ? partyID : gs.game?.findPC?.(partyID);
		if (!actor?.PCStats) return null;
		const ps = actor.PCStats;
		const data = gs.gameData;
		const favourite = (list) => {
			let best = list?.[0] ?? { first: "", second: 0 };
			for (const entry of list ?? []) if ((entry.second ?? 0) > (best.second ?? 0)) best = entry;
			return best.first ?? "";
		};
		const favSpell = data?.getSpell?.(favourite(ps.FavouriteSpells), true) ?? null;
		const favWeapon = data?.getItem?.(favourite(ps.FavouriteWeapons), true) ?? null;
		return {
			BestKilledName: ps.BestKilledName,
			BestKilledXP: ps.BestKilledXP,
			AwayTime: ps.AwayTime,
			JoinDate: ps.JoinDate,
			KillsChapterXP: ps.KillsChapterXP,
			KillsChapterCount: ps.KillsChapterCount,
			KillsTotalXP: ps.KillsTotalXP,
			KillsTotalCount: ps.KillsTotalCount,
			FavouriteSpell: favSpell?.SpellName ?? -1,
			FavouriteWeapon: favWeapon?.getItemName?.(true) ?? -1,
			QuickSpells: [...ps.QuickSpells],
			QuickSpellsBookType: [...ps.QuickSpellBookType],
			QuickItemSlots: [...ps.QuickItemSlots],
			QuickItemHeaders: [...ps.QuickItemHeaders],
			QuickWeaponSlots: [...ps.QuickWeaponSlots],
			QuickWeaponHeaders: [...ps.QuickWeaponHeaders],
		};
	},

	/** GetStore (GUIScript.cpp:7119–7193) — the whole STO record the store window
	 * reads. `rh` selects the righthand store (the container view). The button tuple
	 * follows the C++'s per-type table (`storebuttons`, :7065–7107) and drops the
	 * optional actions the store's Flags do not allow. */
	GetStore: (gs, rh = 0) => {
		const store = rh ? rhStore : getCurrentStore();
		if (!store) return null;
		// :7133–7135 — an out-of-range type is clamped to the bag
		if (store.Type > StoreType.Bag) store.Type = StoreType.Bag;
		const buttons = [
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
		];
		let n = 0;
		for (const bit of storeButtonTable[store.Type] ?? []) {
			const type = bit & ~StoreActionType.Optional;
			if (bit & StoreActionType.Optional) {
				if (!(store.Flags & (storeActionBits[type] ?? 0))) continue;
			} else if (type === StoreActionType.None) continue;
			buttons[n++] = type;
		}
		const rooms = [0, 1, 2, 3].map((i) =>
			store.AvailableRooms & (1 << i) ? store.RoomPrices[i] : null,
		);
		return {
			StoreType: store.Type,
			StoreName: store.StoreName,
			StoreDrinkCount: store.DrinksCount,
			StoreCureCount: store.CuresCount,
			StoreItemCount: store.getRealStockSize(storeServices(gs)),
			StoreCapacity: store.Capacity,
			StoreOwner: store.getOwnerID?.() ?? 0,
			StoreRoomPrices: rooms,
			StoreButtons: buttons,
			StoreFlags: store.Flags,
			TavernRumour: store.RumoursTavern,
			TempleRumour: store.RumoursTemple,
			IDPrice: store.IDPrice,
			Lore: store.Lore,
			// GUIScript.cpp:7188–7191 — the four service rates the dict publishes; the FAQ
			// and player mods read them, and the ported GUI scripts price through the same
			// fields (STORE17-F9, r2107).
			Depreciation: store.DepreciationRate,
			SellMarkup: store.SellMarkup,
			BuyMarkup: store.BuyMarkup,
			StealFailure: store.StealFailureChance,
		};
	},
	// CreateMovement (GUIScript.cpp:2774–2790) — the law is module level below, so the
	// boot API reuses the one copy (rule 11).
	CreateMovement: createMovement,
	/** UpdateWorldMap (GUIScript.cpp:2811–2826) — with a second resref, the update is
	 * skipped when the current world map already knows that area. The action itself is
	 * `core->UpdateWorldMap`, so the facade owns the plugin seam (wave 18 W18-S5-03: the
	 * binding used to pass an empty `worldMapSeams` bag and the law refused every time). */
	UpdateWorldMap: (gs, wmResRef, areaResRef = null) => {
		const wm = getWorldMap();
		let update = true;
		if (areaResRef !== null) update = !wm?.getWorldMap?.(0)?.getArea?.(String(areaResRef));
		if (!update) return null;
		if (typeof gs.updateWorldMap !== "function") {
			Log(LogLevel.ERROR, "GUIScript", "UpdateWorldMap: the facade carries no core seam");
			return null;
		}
		gs.updateWorldMap(String(wmResRef));
		return null;
	},

	/** Window_SetupEquipmentIcons (GUIScript.cpp:10652–10745) — the inventory's
	 * use-item bar: one button per equipment header, the left/right pages, the
	 * guibtact icon BAM for the button frames, the item's UseIcon as the picture, and
	 * the charges text (`SetItemText` at :10627–10634). */
	Window_SetupEquipmentIcons: (gs, win, handlers, globalID, start = 0, offset = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.inventory)
			return scriptError("Window_SetupEquipmentIcons", "actor not found", String(globalID));
		const items = Array.from({ length: GUIBT_COUNT }, () => new ItemExtHeader());
		const more = actor.inventory.getEquipmentInfo(items, start, GUIBT_COUNT - (start ? 1 : 0));
		const button = (id) => {
			const ctl = win?.getControl?.(id) ?? null;
			return ctl && ctl.ControlType === ControlType.BUTTON ? ctl : null;
		};
		if (start || more) {
			const btn = button(offset);
			if (!btn)
				return scriptError("Window_SetupEquipmentIcons", "cannot set the left scroll button");
			setActionIcon(gs, btn, ACT.LEFT, 0, handlers ?? {});
		}
		// "pst doesn't have a file, but uses the float window instead any way" (:10724)
		const packs = gs.gameData?.loadTable?.("guibtact", true);
		const bamRef = packs?.queryField?.(9, 5) ?? "";
		const bam = bamRef
			? gs.gameData.getFactoryResource(bamRef, SClassID.IE_BAM_CLASS_ID, false)
			: null;
		if (!bam) return scriptError("Window_SetupEquipmentIcons", "guibtact BAM not found");
		const setCycle = (btn, cycle, which) => btn.setImage(which, bam.getFrame(0, cycle));
		const pressed = controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 1);
		let foundAny = false;
		let i = 0;
		for (; i < GUIBT_COUNT - (more ? 1 : 0); i++) {
			const btn = button(i + offset + (start ? 1 : 0));
			if (!btn) {
				Log(
					LogLevel.ERROR,
					"GUIScript",
					"Window_SetupEquipmentIcons: button {} not found",
					i + offset + (start ? 1 : 0),
				);
				continue;
			}
			btn.setAction(pressed, handlers?.EquipmentPressed ?? null);
			btn.bindDictVariable("Equipment", start + i);
			const item = items[i];
			let picture = null;
			if (item.UseIcon) {
				// cycle 1 first: cycle 0 is the fallback (e.g. Daystar's Sunray)
				picture = gs.gameData.getBAMSprite(item.UseIcon, 1, 0, true);
				if (!picture) picture = gs.gameData.getBAMSprite(item.UseIcon, 0, 0, true);
			}
			if (!picture) {
				btn.setState(ButtonState.DISABLED);
				btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				btn.setTooltip("");
				continue;
			}
			foundAny = true;
			setCycle(btn, 0, ButtonImage.Unpressed);
			setCycle(btn, 1, ButtonImage.Pressed);
			setCycle(btn, 2, ButtonImage.Selected);
			setCycle(btn, 3, ButtonImage.Disabled);
			btn.setPicture(picture);
			btn.setState(ButtonState.UNPRESSED);
			btn.setFlags(
				ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
				BitOp.SET,
			);
			setViewTooltip(gs, btn, item.Tooltip);
			if (item.Charges && item.Charges !== 0xffff) btn.setText(String(item.Charges));
			else if (!item.Charges && item.ChargeDepletion === 0 /* CHG_NONE */)
				btn.setState(ButtonState.DISABLED);
		}
		if (more) {
			const btn = button(i + offset + 1);
			if (!btn)
				return scriptError("Window_SetupEquipmentIcons", "cannot set the right scroll button");
			setActionIcon(gs, btn, ACT.RIGHT, i + 1, handlers ?? {});
		}
		if (!foundAny) gs.resetActionBar?.(); // GUIScript.cpp:10742 — supplied by the boot facade
		return null;
	},

	/* ---- the svc seams this table aliases (port camelCase spellings) ---- */
	LoadWindow: "loadWindow",
	GetView: "getView",
	/* ---- the engine-facing half of the table (GUIScript.cpp:12831–13157) ----
	 * Every upstream name below resolves to the camelCase seam `guiScriptSvc()` already exposes,
	 * so a script written against the real module (`GemRB.DisplayString`, `GemRB.GetVar`,
	 * `GemRB.ExecuteString`, …) works unchanged. The port carried 211 of the 278 names — these
	 * 67 were reachable only under the port's own spelling (wave-14 S5-02/S6-02). */
	ActOnPC: "actOnPC",
	AddNewArea: "addNewArea",
	// ApplySpell (GUIScript.cpp:11301–11339) — upstream's argument order is
	// `(globalID, resref[, casterID])`, and both ids go through GET_ACTOR_GLOBAL: the
	// port's actorOf accepts the live Actor a script here holds, or a global/party id.
	// The caster chain is upstream's: casterID < 1000 → FindPC, else the current area's
	// actor, then the game's, and the target itself when none resolves (:11329–11337).
	ApplySpell: (gs, globalID, ref, casterID = 0) => {
		const target = actorOf(gs, globalID);
		if (!target) return scriptError("ApplySpell", "actor not found", String(globalID));
		if (!ref) return scriptError("ApplySpell", "no spell resref", String(globalID));
		let caster = null;
		if (casterID) {
			caster =
				casterID < 1000
					? (gs.game?.findPC?.(casterID) ?? null)
					: (gs.game?.getCurrentArea?.()?.getActorByGlobalID?.(casterID) ??
						gs.game?.getActorByGlobalID?.(casterID) ??
						null);
		}
		if (!caster) caster = target;
		// core->ApplySpell returns nothing (Interface.cpp:3646), so only its absence is an error.
		if (!gs.applySpell) return scriptError("ApplySpell", "no spell service", String(ref));
		gs.applySpell(String(ref), target, caster, 0);
		return null;
	},
	// ChargeSpells (GUIScript.cpp:11665–11676) — a global id, like every binding here.
	ChargeSpells: (gs, globalID) => {
		const actor = actorOf(gs, globalID);
		if (!actor?.spellbook) return scriptError("ChargeSpells", "no spellbook", String(globalID));
		return actor.spellbook.chargeAllSpells();
	},
	CheckVar: "checkVar",
	ConsoleWindowLog: "consoleWindowLog",
	CountEffects: "countEffects",
	CreateCreature: "createCreature",
	// CreateItem (GUIScript.cpp:9732–9771) — takes the actor's global id.
	CreateItem: (gs, globalID, ref, row = -1, count = 1, charge1 = 0, charge2 = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("CreateItem", "actor not found", String(globalID));
		return createItem(gs, actor, ref, row, count, charge1, charge2);
	},
	CreatePlayer: "createPlayer",
	CreateString: "createString",
	/** GUIScript.cpp:4310–4313 — the iterator returns zero for success. */
	CanSave: (gs) => gs.canSave() === 0,
	DeleteSaveGame: "deleteSaveGame",
	DisplayString: "displayString",
	EndCutSceneMode: "endCutSceneMode",
	EnterGame: "enterGame",
	EvaluateString: "evaluateString",
	ExecuteString: "executeString",
	// FillPlayerInfo (GUIScript.cpp:6053–6087) — takes the actor's global id.
	FillPlayerInfo: (gs, globalID, portrait1 = null, portrait2 = null, clear = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("FillPlayerInfo", "actor not found", String(globalID));
		return fillPlayerInfo(gs, actor, portrait1, portrait2, clear);
	},
	GameControlSetScreenFlags: "gameControlSetScreenFlags",
	GameControlSetTargetMode: "gameControlSetTargetMode",
	GameControlToggleAlwaysRun: "gameControlToggleAlwaysRun",
	GameGetFirstSelectedPC: "gameGetFirstSelectedPC",
	GameGetReputation: "gameGetReputation",
	GameGetSelectedPCSingle: "gameGetSelectedPCSingle",
	GameIsPCSelected: "gameIsPCSelected",
	GamePause: "gamePause",
	GameSelectPC: "gameSelectPC",
	GameSelectPCSingle: "gameSelectPCSingle",
	GameSetExpansion: "gameSetExpansion",
	GameSwapPCs: "gameSwapPCs",
	GetAreaInfo: "getAreaInfo",
	GetEquippedQuickSlot: "getEquippedQuickSlot",
	GetGUIFlags: "getGUIFlags",
	GetGameString: "getGameString",
	GetItem: "getItem",
	GetPartySize: "getPartySize",
	// GetPlayerStat (GUIScript.cpp:6140–6169) — upstream takes a *global id*, so this
	// resolves the id to its actor first. The camelCase seam takes an actor, which is what
	// the port's own module code holds (`CharGenCommon.setPlayerStat`); aliasing it raw sent
	// every `GemRB.GetPlayerStat(slot, …)` in the iwd2 chargen windows a slot number where an
	// actor was expected, and the read came back as a phantom 0.
	GetPlayerStat: (gs, globalID, statID, base = 0) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("GetPlayerStat", "actor not found", String(globalID));
		return getPlayerStat(actor, statID, base, gs.hasFeature ?? null);
	},
	GetSaveGames: "getSaveGames",
	GetSlotItem: "getSlotItem",
	GetSpell: "getSpell",
	GetString: "getString",
	GetSystemVariable: "getSystemVariable",
	GetToken: "getToken",
	GetVar: "getVar",
	HardEndPL: "hardEndPL",
	HasResource: "hasResource",
	LoadGame: "loadGame",
	LoadMusicPL: "loadMusicPL",
	SoftEndPL: "softEndPL",
	LoadTable: "loadTable",
	MoveToArea: "moveToArea",
	PlayMovie: "playMovie",
	PlaySound: "playSound",
	Quit: "quit",
	QuitGame: "quitGame",
	SaveCharacter: "saveCharacter",
	SaveConfig: "saveConfig",
	SaveGame: "saveGame",
	SetFeature: "setFeature",
	SetFullScreen: "setFullScreen",
	SetMasterScript: "setMasterScript",
	SetNextScript: "setNextScript",
	// SetPlayerStat (GUIScript.cpp:5294–5363) — same global-id contract as the read above.
	SetPlayerStat: (gs, globalID, statID, value, pcf = 1) => {
		const actor = actorOf(gs, globalID);
		if (!actor) return scriptError("SetPlayerStat", "actor not found", String(globalID));
		return setCreatureStat(actor, statID, value, Boolean(pcf), gs.hasFeature ?? null);
	},
	SetTimedEvent: "setTimedEvent",
	SetToken: "setToken",
	SetVar: "setVar",
	SpellCast: "spellCast",
	UpdateVolume: "updateVolume",
});

/**
 * Install the Python module surface onto the port's facade
 * (GUIScript.cpp:12831–13157). Every table entry becomes a member under its
 * upstream name; an entry that is a string aliases an existing camelCase seam,
 * an entry that is a function gets the facade as its first argument (the port's
 * `(gs, ...)` convention), so `svc.Button_SetState(btn, 1)` behaves like
 * `GemRB.Button_SetState(btn, 1)` did for a Python script.
 *
 * @param {object} svc the facade `guiScriptSvc()` built
 * @returns {object} the same object, with the bindings added
 */
export function installPythonBindings(svc) {
	for (const [name, impl] of Object.entries(PY_BINDINGS)) {
		svc[name] =
			typeof impl === "string"
				? (...args) => callAlias(svc, name, impl, args)
				: (...args) => impl(svc, ...args);
	}
	return svc;
}

/**
 * Call the camelCase seam an alias names. Upstream an uncallable entry point is
 * reported, never silently skipped (`Missing function: {} from {}`,
 * GUIScript.cpp:13440–13444); the port resolves the seam at call time so a facade
 * that gains it later still works, and an unresolved one is logged instead of
 * becoming a silent no-op (rule 12, wave-15 W15-07).
 *
 * @param {object} svc
 * @param {string} name the upstream binding name
 * @param {string} impl the facade member it aliases
 * @param {unknown[]} args
 */
function callAlias(svc, name, impl, args) {
	const fn = svc[impl];
	if (typeof fn !== "function") {
		Log(
			LogLevel.ERROR,
			"GUIScript",
			"{}: the facade has no '{}' seam; the call does nothing",
			name,
			impl,
		);
		return undefined;
	}
	return fn.apply(svc, args);
}

/** ITMActions (GUIScript.cpp:9182–9187) — the special-use bits of `GemRB.GetItem()`'s
 * `Function`. Moved out of `GUIScripts/InventoryCommon.js` in round 39 so the dict builder
 * and the scripts share one table (INV-36). */
export const ITM_ACTIONS = Object.freeze({
	DRINK: 1, // potions
	READ: 2, // scrolls
	STUFF: 4, // containers
	SELECT: 8, // items with more abilities
});

/** GemRB.GetItem()['Function'] (GUIScript.cpp:9183–9221): CAN_DRINK (potion itemtype),
 * CAN_READ (copyable scroll: 2nd header's 1st feature is Spell:Learn, with its spell
 * resref), CAN_STUFF (bag itemtype + a store file exists), CAN_SELECT (more headers).
 * `gameData.services.resolveEffect` mirrors EffectQueue::ResolveEffect(fx_learn_spell_ref)
 * (GUIScript.cpp:9200, wired from the opcode registry at boot); an unresolved ref keeps
 * opcode -1, so the scroll stays unread — upstream's own behavior before the table binds. */
export function itemFunction(seams, item, resref = item?.Name ?? "") {
	// `seams` is whichever object holds the two laws this needs: the engine-side GUIScript
	// bag (boot's `guiScript`, which carries `resolveEffect` directly) or the script facade
	// (`svc`, which reaches the same resolver through `gameData.services`). Both are real
	// seams; the Gamedata one is the resolver's own home (boot wires it at
	// `setEffectRefResolver`).
	const resolveRef = (ref) =>
		seams.resolveEffect?.(ref) ?? seams.gameData?.services?.resolveEffect?.(ref) ?? -1;
	let function_ = 0;
	let spell = null;
	if (seams.itemTypes.checkItemType(item, SLOT.SCROLL)) {
		// determining if this is a copyable scroll (GUIScript.cpp:9189–9206)
		const headers = item.extHeaders;
		if (headers.length >= 2 && (headers[1].features?.length ?? 0) >= 1) {
			const learn = resolveRef("Spell:Learn");
			const feature = headers[1].features[0];
			if (feature.Opcode === learn) {
				function_ |= ITM_ACTIONS.READ;
				spell = feature.Resource;
			}
		}
	} else if (item.extHeaders.length > 1) {
		function_ |= ITM_ACTIONS.SELECT;
	}
	if (seams.itemTypes.checkItemType(item, SLOT.POTION)) function_ |= ITM_ACTIONS.DRINK;
	if (
		seams.itemTypes.checkItemType(item, SLOT.BAG) &&
		// upstream asks for the resref the caller passed to GemRB.GetItem (`gamedata->Exists
		// (resref, IE_STO_CLASS_ID)`, GUIScript.cpp:9218–9219); an engine Item carries it as
		// `Name` (Item.js:195), while `ItemResRef` is the slot-side field — reading that one
		// left CAN_STUFF off for every real item (FA-58).
		seams.gameData.exists(resref, SClassID.IE_STO_CLASS_ID, true)
	) {
		function_ |= ITM_ACTIONS.STUFF;
	}
	return { function: function_, spell };
}

/**
 * GemRB.GetItem (GUIScript.cpp:9134–9220) — the **dict** the scripts read, not the engine's
 * live `Item`. Upstream builds a `PyDict` of the fields below, takes the `Function` bits,
 * and then frees the reference (`gamedata->FreeItem(item, resref, false)`); a script can
 * never hold the item itself. The port handed the cached `Item` out instead, so every GUI
 * window kept engine objects alive (the ledger's `INV-36`) and could see fields the oracle
 * never publishes.
 *
 * `Tooltips`/`Locations` are the per-header tuples; `MaxCharge` is the last header's charge
 * count (the loop overwrites it per header, `:9176–9178`).
 *
 * @param {object} gs the GUIScript facade
 * @param {string} resRef
 * @returns {object|null} the dict, or null when the item is missing (upstream logs
 *   "Cannot get item {}!" at MESSAGE and returns None)
 */
export function getItemDict(gs, resRef) {
	const ref = String(resRef ?? "").toUpperCase();
	const item = gs.gameData?.getItem?.(ref, true) ?? null;
	if (!item) {
		Log(LogLevel.MESSAGE, "GUIScript", "Cannot get item {}!", ref);
		return null;
	}
	const signed = (value) => value | 0; // (signed) casts on the strref/desc fields
	const tooltips = [];
	const locations = [];
	let maxCharge = 0;
	for (const header of item.extHeaders ?? []) {
		tooltips.push(header.Tooltip);
		locations.push(header.Location);
		maxCharge = header.Charges;
	}
	// The facade that reaches `GemRB.GetItem` carries `gameData`/`itemTypes` but no
	// effect-ref resolver, and the Function bits need one (`EffectQueue::ResolveEffect`,
	// GUIScript.cpp:9200). `gameData.services.resolveEffect` is that resolver's one home
	// (boot wires it from the opcode registry), so the dict works from any facade.
	const { function: functionBits, spell } = itemFunction(
		{ itemTypes: gs.itemTypes, gameData: gs.gameData },
		item,
		ref,
	);
	const dict = {
		ItemName: signed(item.getItemName?.(false) ?? item.ItemName ?? -1),
		ItemNameIdentified: signed(item.getItemName?.(true) ?? item.ItemNameIdentified ?? -1),
		ItemDesc: signed(item.getItemDesc?.(false) ?? item.ItemDesc ?? -1),
		ItemDescIdentified: signed(item.getItemDesc?.(true) ?? item.ItemDescIdentified ?? -1),
		ItemIcon: item.ItemIcon ?? "",
		DescIcon: item.DescriptionIcon ?? "",
		BrokenItem: item.ReplacementItem ?? "",
		MaxStackAmount: item.MaxStackAmount ?? 0,
		Dialog: item.Dialog ?? "",
		DialogName: signed(item.DialogName ?? -1),
		Price: item.Price ?? 0,
		Type: item.ItemType ?? 0,
		AnimationType: item.AnimationType ?? "",
		Exclusion: item.ItemExcl ?? 0,
		LoreToID: item.LoreToID ?? 0,
		Enchantment: item.Enchantment ?? 0,
		MaxCharge: maxCharge,
		UsabilityBitmask: item.UsabilityBitmask ?? 0,
		KitUsability: item.KitUsability ?? 0,
		Tooltips: tooltips,
		Locations: locations,
		Function: functionBits,
	};
	if (spell != null) dict.Spell = spell;
	// gamedata->FreeItem(item, resref, false) (:9219) — the dict owns nothing of the cache.
	gs.gameData?.freeItem?.(item, ref, false);
	return dict;
}
