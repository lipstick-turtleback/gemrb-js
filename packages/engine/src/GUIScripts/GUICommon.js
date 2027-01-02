// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUICommon.py — the shared window-pack picker, the
// class/kit/race row helpers over CommonTables and the date tokens.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { initActorTables } from "../core/CharGen.js";
import { canDualClass as coreCanDualClass } from "../core/DualClass.js";
import { ButtonFlags } from "../core/GUI/Button.js";
import { TargetMode } from "../core/GUI/GameControl.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { IE_SPELL_TYPE_INNATE, LS_MEMO } from "../core/Spellbook.js";
import { corrects, hasBG2Pages } from "../games/index.js";
import { GTV, getPlayerStat, SV, tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "./CommonTables.js";
import {
	hasWideScreenMod,
	isAnyEE,
	isBG1,
	isBG2OrEE,
	isHOW,
	isIWD1,
	isIWD2,
	isPST,
} from "./GameCheck.js";
import { RES } from "./ieRestype.js";
import { getRace as getIwd2RaceRow } from "./iwd2/IDLUCommon.js";
import { learnSpellCopies } from "./Spellbook.js";

/** MC_WAS_ANY_CLASS (GUIScripts/ie_stats.py:45) — engine flag MC_WAS_ANY. */
export const MC_WAS_ANY_CLASS = IE.MC_WAS_ANY;

function resolveTables(tables) {
	const resolved = tables ?? getCommonTables();
	if (!resolved) {
		// Upstream would AttributeError; rule 12 names the missing Load().
		Log(LogLevel.ERROR, "GUICommon", "CommonTables is not loaded");
	}
	return resolved ?? null;
}

/**
 * SetSaveDir (GUICommon.py:723–729) — choose the `SaveDir` token the save/load windows and
 * `SaveGame` use. Both IWD games always save to `mpsave` (they are multiplayer-first), BG1 does
 * the same in its multiplayer play mode (`PlayMode == 1`), and every other game uses `save`.
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 */
export function setSaveDir(svc) {
	if (isIWD1(svc) || isIWD2(svc)) {
		svc.SetToken("SaveDir", "mpsave");
	} else if (isBG1(svc) && svc.getVar("PlayMode") === 1) {
		svc.SetToken("SaveDir", "mpsave");
	} else {
		svc.SetToken("SaveDir", "save");
	}
}

/**
 * Port addition (rule 25, DEADOPT-1): BG2:EE's switch "Enable Confirmation" (string 102477). Off, no
 * window asks before a memorized spell is removed or a room is rented. A game without it always asks.
 */
export const asksToConfirm = (svc) =>
	!corrects(svc, "DEADOPT-1") || (svc.getVar?.("Enable Confirmation") ?? 1) !== 0;

/**
 * GetWindowPack's pure core (GUICommon.py:21–71) — pick the GUIW* CHU window pack from a screen
 * size, the game family and the packs the install ships. `windowPack(svc)` below is the law as the
 * scripts call it; this form exists so the branch table can be driven directly by a test.
 * @param {{width: number, height: number, isPST?: boolean, isBG1?: boolean, isAnyEE?: boolean,
 *   hasWideScreenMod?: boolean, withoutEnds?: boolean, hasChu: (ref: string) => boolean}} args
 * @returns {string} the pack resref
 */
/**
 * GetAbilityBonus (GUICommon.py:95–97) — the AD&D ability modifier: `Ability // 2 - 5`.
 * Called by IWD2's feat innates (IDLUCommon.py:254) and the level-up paths.
 * @param {object} svc the GUI-script facade
 * @param {number} actor the actor global id
 * @param {number} stat the IE_* ability stat
 * @returns {number} the modifier, negative below 10
 */
export function getAbilityBonus(svc, actor, stat) {
	const ability = svc.GetPlayerStat?.(actor, stat) ?? 0;
	return Math.trunc(ability / 2) - 5; // integer division upstream
}

export function getWindowPack({
	width,
	height,
	isPST = false,
	isBG1 = false,
	isAnyEE = false,
	hasWideScreenMod = false,
	withoutEnds = false,
	hasChu,
}) {
	const defaultPack = isPST ? "GUIWORLD" : "GUIW"; // GUICommon.py:25–28
	// GUICommon.py:42–46: the widescreen mod only ever modifies guiw08/guiw10.
	if (hasWideScreenMod) {
		if (isBG1 || isPST) return defaultPack;
		return "GUIW10";
	}
	if (isAnyEE) {
		// GUICommon.py:48–71 climbs 20 → 19 → 13 → 10 with the screen size.
		// Port deviation (rule 25; HUDPACK-1, first for GUIW13 by owner directive 2026-12-23): GUIW10
		// is taken at every size where it is installed. It is the look of the original game
		// (tests/pictures/originals/bg2-ee), and the only pack BG2:EE finished: in GUIW19 and
		// GUIW20 the log stands away from its buttons, a second clock shows, and buttons of the
		// Reform Party and death windows lie outside their window.
		if (hasChu("GUIW10")) return "GUIW10";
		if (height >= 1500 && hasChu("GUIW20")) return "GUIW20";
		if (height >= 768 && width >= 1920 && hasChu("GUIW19")) return "GUIW19";
		if (height >= 768 && width > 1200 && hasChu("GUIW13")) return "GUIW13";
		// Port deviation (owner directive 2026-12-12, rule 25; WP28-2, r2118). Upstream returns
		// "GUIW10" unconditionally here (GUICommon.py:58–59), but PST:EE ships no GUIW10 — its packs
		// are GUIWORLD and GUIW08 (chitin.key; GemRB's own unhardcoded/pst/guiw08.chu) — so
		// `GameCheck.IsAnyEE()` sends PST:EE to a pack that does not exist and the HUD load fails
		// outright. Guarding the fallback with the same HasResource probe the two branches above use
		// answers GUIWORLD for PST:EE and is unchanged for every BG:EE/BG2:EE install.
		return defaultPack;
	}
	// Port deviation (owner request, rule 25; HUDENDS-1): GUIW10 of Icewind Dale II is GUIW08 with an ornament of
	// 112 pixels at each end, which only filled the width of a screen of 1024.
	const narrow = withoutEnds && hasChu("GUIW08");
	if (height >= 768 && !narrow && hasChu("GUIW10")) return "GUIW10"; // GUICommon.py:62–63
	if (height >= 600 && hasChu("GUIW08")) return "GUIW08"; // GUICommon.py:64–65
	// fallback to the smallest resolution (GUICommon.py:68)
	return defaultPack;
}

/**
 * GetWindowPack (GUICommon.py:21–53) as the GUIScripts call it: `GemRB.GetSystemVariable(SV_WIDTH/
 * SV_HEIGHT)`, `GameCheck.IsPST/IsBG1/IsAnyEE`, `GameCheck.HasWideScreenMod` and
 * `GemRB.HasResource(pack, RES_CHU, 1)`. The Python reads these globals directly; the port reads
 * them off the facade (`svc`), so a host-less boot answers the same pack a hosted one does — the
 * `guiHooks.windowPack ?? ""` seam it used to read answered `""` whenever no host was attached,
 * which is not nullish, so the `?? "GUIW"` fallback could never fire and GUIWORLD's window 17 (the
 * death screen) failed to load (WP28-1, r2118).
 * @param {object} svc the GUIScript facade
 * @returns {string} the pack resref
 */
export function windowPack(svc) {
	// GUIScript.cpp:9676–9716 — SV_WIDTH/SV_HEIGHT are the ints in InterfaceConfig; a value the port
	// cannot answer stays on the InterfaceConfig default (640×480), and `| 0` is the C int.
	const sv = (index, fallback) => {
		const value = svc?.getSystemVariable?.(index);
		return Number.isFinite(value) ? value | 0 : fallback;
	};
	return getWindowPack({
		width: sv(SV.Width, 640),
		height: sv(SV.Height, 480),
		isPST: isPST(svc),
		isBG1: isBG1(svc),
		isAnyEE: isAnyEE(svc),
		hasWideScreenMod: hasWideScreenMod(svc),
		withoutEnds: corrects(svc, "HUDENDS-1"),
		hasChu: (ref) => Boolean(svc?.hasResource?.(ref, SClassID.IE_CHU_CLASS_ID, 1)),
	});
}

/**
 * LocationPressed (GUICommon.py:73–83) — the `Location` keymap row (`X`, "where am I"):
 * append the mouse position and the current area to the message window, or log the same
 * three values when no MsgSys TextArea exists yet (upstream's `print`).
 * `GemRB.GetAreaInfo` (GUIScript.cpp:12719–12731) supplies CurrentArea + GameControl's
 * GameMousePos; when the facade cannot answer, the call names the miss (rule 12).
 * @param {object} svc the GUIScript facade
 */
export function locationPressed(svc) {
	const info = svc?.getAreaInfo?.() ?? null;
	if (!info) {
		Log(LogLevel.ERROR, "GUICommon", "LocationPressed: GemRB.GetAreaInfo is unavailable");
		return;
	}
	// GUICommon.py:77–78 — the markup tags are the message window's own colour syntax.
	const message = `[color=ff0000]Mouse:[/color] x=${info.PositionX}, y=${info.PositionY}\n[color=ff0000]Area:[/color] ${info.CurrentArea}\n`;
	const ta = svc.getView?.("MsgSys", 0) ?? null;
	if (ta) ta.appendText?.(message);
	else
		Log(LogLevel.MESSAGE, "GUICommon", `${info.CurrentArea} [${info.PositionX}.${info.PositionY}]`); // upstream's print() (GUICommon.py:81)
}

/**
 * OpenFloatMenuWindow (GUICommon.py:88–92) — PST's radial float menu; every other game
 * only clears the target mode. GameControl.cpp:2209 calls it on a right click when
 * `HAS_FLOAT_MENU` is set (a PST feature), so BG2/IWD2 reach the else branch.
 * @param {{x: number, y: number}} _point the click point (PST's `**point` keywords)
 * @param {object} svc the GUIScript facade
 */
export function openFloatMenuWindow(_point, svc) {
	if (isPST(svc)) {
		// GUICommon.py:87 — `FloatMenuWindow.OpenFloatMenuWindow(**point)`. The module is
		// PST-only (HAS_FLOAT_MENU), so the facade carries the hook the pst module registers
		// itself on; a facade without it names the refusal (rule 12) instead of silently
		// doing nothing.
		const open = svc.openFloatMenuWindow;
		if (typeof open !== "function") {
			Log(
				LogLevel.WARNING,
				"GUICommon",
				"OpenFloatMenuWindow: no FloatMenuWindow hook on the facade",
			);
			return;
		}
		open(_point?.x ?? 0, _point?.y ?? 0);
		return;
	}
	// GemRB.GameControlSetTargetMode (TARGET_MODE_NONE) — clears the armed mode with the
	// binding's default object filter (GUIScript.cpp:3206–3222).
	svc.gameControlSetTargetMode?.(TargetMode.None);
}

/** GetRaceRowName (GUICommon.py:249–261) — racetext row for an actor/race id. */
export function getRaceRowName(actor, race = -1, tables = null, isIWD2Game = false, svc = null) {
	const t = resolveTables(tables);
	if (!t?.Races) return null;
	if (race === -1 && isIWD2Game) {
		// GUICommon.py:256 — the IWD2 branch asks IDLUCommon.GetRace, which packs the subrace
		// into the id (`iwd2/IDLUCommon.py:41–46`, ported r1976). The import is static and
		// therefore circular (IDLUCommon imports GetClassRowName from here), which is safe
		// because both sides only touch the binding inside a function body — the same shape
		// as upstream's function-local `import IDLUCommon`.
		if (!svc) {
			Log(LogLevel.ERROR, "GUICommon", "IWD2 race lookup needs the GemRB facade");
			return null;
		}
		const raceIndex = getIwd2RaceRow(svc, actor, t);
		return raceIndex === null ? null : (t.Races.getRowName(raceIndex) ?? null);
	}
	// GUICommon.py:256 — GetPlayerStat(actor, IE_RACE, 1): the BASE stat, not modified
	const raceId = race !== -1 ? race : (actor.getBase?.(IE.IE_RACE) ?? actor.getStat(IE.IE_RACE)); // UI-INT-10 — the field is BaseStats
	const raceIndex = t.Races.findTableValue("ID", raceId);
	if (raceIndex < 0) return null;
	return t.Races.getRowName(raceIndex);
}

/**
 * CanDualClass (GUICommon.py:545–642) — a GUICommon _module_ function, not a `GemRB.*`
 * binding, so the port keeps it here and lets the rule live once in `core/DualClass.js`
 * (the Actor/GUICommon shared home). It needs the actor table set `initActorTables` builds
 * (`id2ClassName`, the same map `Actor.cpp` reads); that set is expensive and upstream
 * builds its `CommonTables` globals once, so build it once per game data.
 * @param {object} actor the Scriptable
 * @param {object} gameData GameData (the tables + the feature-set questions)
 * @param {object} [tables] a prebuilt actor table set (tests, boot's own `classTables`)
 * @returns {{can: boolean, choices?: string[], reason?: string}}
 */
const classTablesCache = new WeakMap();
export function classTablesFor(gameData) {
	if (classTablesCache.has(gameData)) return classTablesCache.get(gameData);
	// Asset.cpp: a missing classes.2da is FATAL upstream; a host that hands the records
	// window no game data gets a logged refusal instead of taking the boot down (rule 12).
	if (!gameData?.loadTable?.("classes", true)) {
		Log(LogLevel.WARNING, "GUICommon", "classTablesFor: no classes.2da for this game data");
		classTablesCache.set(gameData, null);
		return null;
	}
	const tables = initActorTables(gameData);
	classTablesCache.set(gameData, tables);
	return tables;
}

export function canDualClass(actor, gameData, tables = null) {
	if (!actor || !gameData) {
		Log(LogLevel.ERROR, "GUICommon", "CanDualClass: no actor or game data");
		return { can: false, reason: "no-data" };
	}
	const set = tables ?? classTablesFor(gameData);
	if (!set) return { can: false, reason: "no-tables" };
	return coreCanDualClass(actor, gameData, set);
}

/** GetACStyleBonus (GUICommon.py:778–793): the stylbonu.2da AC bonus for the
 * current combat style. The combat-details seam comes from the host-facing
 * report, mirroring GemRB's GetCombatDetails(pc, 0) (GUIScript.cpp:12109–12199). */
const W_STYLE_ROWS = {
	[IE.IE_PROFICIENCY2WEAPON]: "TWOWEAPON",
	[IE.IE_PROFICIENCY2HANDED]: "TWOHANDED",
	[IE.IE_PROFICIENCYSINGLEWEAPON]: "SINGLEWEAPON",
	[IE.IE_PROFICIENCYSWORDANDSHIELD]: "SWORDANDSHIELD",
};

export function getACStyleBonus(actor, gameData, getCombatDetails) {
	const cd = getCombatDetails?.(actor, 0) ?? null;
	// GetCombatDetails returns an empty report for dead actors (CombatDetails.js).
	if (!cd || Object.keys(cd).length === 0) return 0;
	const stat = cd.Style % 1000;
	const stars = Math.floor(cd.Style / 1000);
	if (stat === 0) return 0;
	const rowName = W_STYLE_ROWS[stat];
	if (!rowName) return 0;
	const styleTable = gameData.loadTable("stylbonu", true);
	if (!styleTable) return 0;
	// Port deviation (owner directive, rule 25; STYLEAC-1): GUICommon.py reads "AC" only. The table
	// of BG2:EE calls the column AC_BASE, so a single-weapon fighter's bonus was not shown.
	const column = styleTable.getColumnIndex("AC_BASE") >= 0 ? "AC_BASE" : "AC";
	return styleTable.queryFieldSigned(`${rowName}-${stars}`, column);
}

/** DisplayAC (GUICommon.py:772–777): AC + style bonus on the record label. */
export function displayAC(actor, window, labelId, svc) {
	const label = window.getControl(labelId);
	if (!label) return;
	label.setText(
		String(
			getPlayerStat(actor, IE.IE_ARMORCLASS) +
				getACStyleBonus(actor, svc.gameData, svc.GetCombatDetails),
		),
	);
	label.setTooltip(svc.getString(17183));
}

/** GetClassRowName (GUICommon.py:342–357) — (base) class row from clastext. */
export function getClassRowName(value, which = -1, tables = null) {
	const t = resolveTables(tables);
	// only the "index" method is iwd2-ready (GUICommon.py:313)
	if (which === "index") return t?.Classes?.getRowName(value) ?? "";

	let classId;
	if (which === -1) classId = value.getStat(IE.IE_CLASS);
	else if (which === "class") classId = value;
	else {
		Log(LogLevel.ERROR, "GUICommon", "bad type parameter for GetClassRowName: {}", which);
		throw new Error(`Bad type parameter for GetClassRowName: ${which}`);
	}
	const classIndex = t?.ClassText?.findTableValue("CLASSID", classId) ?? -1;
	if (classIndex < 0) return "";
	return t.ClassText.getRowName(classIndex);
}

/** HasMultiClassBits (GUICommon.py:359–367) — classes.2da MULTI mask. */
export function hasMultiClassBits(actor, tables = null) {
	const t = resolveTables(tables);
	if (!t?.Classes) return 0;
	const multiBits = t.Classes.queryField(getClassRowName(actor, -1, t), "MULTI");
	// npc creature classes have no entries; treat them as single-classed
	if (multiBits === "*" || multiBits === "" || multiBits === t.Classes.queryDefault()) return 0;
	const bits = Number.parseInt(multiBits, 10);
	if (Number.isNaN(bits)) {
		Log(LogLevel.ERROR, "GUICommon", "non-numeric MULTI '{}' for class", multiBits);
		return 0;
	}
	return bits;
}

/** GetKitIndex (GUICommon.py:305–314) — kitlist.2da row index, 0 = unkitted. */
export function getKitIndex(actor, tables = null) {
	const kit = actor.getStat(IE.IE_KIT) >>> 0;
	// make sure original saves get translated properly
	let kitIndex = (kit & 0xc000) === 0x4000 ? kit & 0xfff : 0;
	// the barbarian kit id clashes with the no-kit value
	if (kitIndex === 0 && kit !== 0x4000) {
		const t = resolveTables(tables);
		if (!t?.KitList) return 0;
		const found = t.KitList.findTableValue("UNUSABLE", kit);
		kitIndex = Math.max(0, found);
	}
	return kitIndex;
}

/** GetKitRowName (GUICommon.py:327–339) — plaintext kit name, class row when unkitted. */
export function getKitRowName(pc, extraCheck = true, idx = -1, tables = null) {
	const t = resolveTables(tables);
	const kitIndex = idx === -1 ? getKitIndex(pc, t) : idx;
	if (kitIndex && extraCheck) {
		if (!t?.KitList) return "";
		return t.KitList.queryField(t.KitList.getRowName(kitIndex), "ROWNAME");
	}
	return getClassRowName(pc, -1, t);
}

/** UpdateMageSchool (GUICommon.py:674–681) — select the TLK MAGESCHOOL row. */
export function updateMageSchool(pc, svc) {
	svc.setVar?.("MAGESCHOOL", 0);
	if (!pc) return;
	const kit = getKitIndex(pc);
	if (!kit || pc.getStat(IE.IE_CLASS) !== 1) return;
	const table = svc.gameData?.loadTable?.("magesch", true);
	if (!table) {
		Log(LogLevel.WARNING, "GUICommon", "UpdateMageSchool: magesch table missing");
		return;
	}
	svc.setVar?.("MAGESCHOOL", table.getRowIndex(getKitRowName(pc, true, kit)));
}

/** IsDualClassed (GUICommon.py:368–370). */
export function isDualClassed(actor, tables = null) {
	return isDualClassedDetailed(actor, false, tables)[0] > 0;
}

/**
 * IsDualClassedDetailed (GUICommon.py:371–430) — [status, oldClass, newClass,
 * kitName, null, kitRowName]; status 1 = old class kitted, 3 = new class
 * kitted, 2 otherwise, 0 = not dual-classed.
 */
export function isDualClassedDetailed(actor, verbose = true, tables = null) {
	const t = resolveTables(tables);
	const multi = hasMultiClassBits(actor, t);
	if (!multi) return [0, -1, -1, -1, -1, -1]; // also catches iwd2
	const dualedFrom = actor.getStat(IE.IE_MC_FLAGS) & MC_WAS_ANY_CLASS;
	if (!dualedFrom) return [0, -1, -1, -1, -1, -1];
	if (!verbose) return [1, -1, -1, -1, -1, -1];

	const kitIndex = getKitIndex(actor, t);
	let kitName = "";
	let kittedClassName = "";
	if (kitIndex) {
		kitName = getKitRowName(actor, true, kitIndex, t);
		const kittedClass = t?.KitList?.queryField(String(kitIndex), "CLASS") ?? "";
		const kittedClassIndex = t?.ClassText?.findTableValue("CLASSID", kittedClass) ?? -1;
		kittedClassName = kittedClassIndex < 0 ? "" : t.ClassText.getRowName(kittedClassIndex);
	}

	// first (previous) class of the dual class
	const firstClassIndex = t?.Classes?.findTableValue("MC_WAS_ID", dualedFrom) ?? -1;
	const firstClassName = t?.Classes ? t.Classes.getRowName(firstClassIndex) : "";

	// first class of the multiclass bunch that isn't the same as the first class
	let secondClassName;
	let found = false;
	for (let i = 1; i < 16; i++) {
		if ((multi & (1 << (i - 1))) === 0) continue;
		const classIndex = t?.ClassText?.findTableValue("CLASSID", i) ?? -1;
		const className = t?.ClassText ? t.ClassText.getRowName(classIndex) : "";
		if (className === firstClassName) continue;
		secondClassName = className;
		found = true;
		break;
	}
	if (!found) {
		Log(
			LogLevel.WARNING,
			"IsDualClassed",
			"invalid dualclass combination (dual from {}, multi {}, kit {}), treating as a single class",
			dualedFrom,
			multi,
			kitIndex,
		);
		return [0, -1, -1, -1, -1, -1];
	}

	let status;
	if (kittedClassName === firstClassName && kitIndex) status = 1;
	else if (kittedClassName === secondClassName) status = 3;
	else status = 2;
	return [status, firstClassName, secondClassName, kitName, null, String(kitIndex)];
}

/** IsDualSwap (GUICommon.py:433–467) — 1 when the old class is stored first. */
export function isDualSwap(actor, override = null, tables = null) {
	const t = resolveTables(tables);
	let dual = isDualClassedDetailed(actor, true, t);
	if (override) {
		const ci1 = t?.ClassText?.getRowName(t.ClassText.findTableValue("CLASSID", override.old)) ?? "";
		const ci2 = t?.ClassText?.getRowName(t.ClassText.findTableValue("CLASSID", override.new)) ?? "";
		dual = [2, ci1, ci2]; // TODO: mode 3 once a gui for it is added
	}
	if (!dual[0]) return 0; // not dual classed

	// FIGHTER_MAGE becomes [FIGHTER, MAGE]
	let classNames = getClassRowName(actor, -1, t).split("_");
	if (override) classNames = getClassRowName(override.mc, "class", t).split("_");

	const baseClass = dual[1];
	if (baseClass === "*") return 0; // mod boilerplate
	return classNames[0] === baseClass ? 1 : 0;
}

/**
 * IsMultiClassed (GUICommon.py:471–524) — [numClasses, id1, id2, id3];
 * verbose 0 leaves only [0]. IWD2 has its own class model, so nothing here.
 */
export function isMultiClassed(actor, verbose = 1, tables = null, isIWD2Game = false) {
	if (isIWD2Game) return [0, -1, -1, -1];
	const t = resolveTables(tables);
	const multi = hasMultiClassBits(actor, t);
	const dual = isDualClassed(actor, t);
	// dual-class chars look like multi-class chars
	if (!multi || dual) return [0, -1, -1, -1];
	if (verbose === 0) return [multi, -1, -1, -1];

	const classes = [0, 0, 0];
	let numClasses = 0;
	let mask = 1;
	const classNames = getClassRowName(actor, -1, t).split("_");
	const rowCount = t?.Classes?.getRowCount() ?? 0;
	for (let i = 1; i < rowCount; i++) {
		if ((multi & mask) === 0) {
			mask = 1 << i;
			continue;
		}
		// place classes by their order in the name, not by detection order
		const currentName = getClassRowName(i, "class", t);
		if (currentName === "*") break; // read past the single-class range
		for (let j = 0; j < classNames.length; j++) {
			if (classNames[j] === currentName) classes[j] = i;
		}
		numClasses++;
		mask = 1 << i;
	}
	if (numClasses < 2) {
		Log(
			LogLevel.ERROR,
			"IsMultiClassed",
			"couldn't figure out the individual classes of multiclass ({})",
			classNames.join(","),
		);
		return [0, -1, -1, -1];
	}
	return [numClasses, classes[0], classes[1], classes[2]];
}

/** IsNamelessOne (GUICommon.py:526–535) — PST TNO detection. */
export function isNamelessOne(actor, isPST = false) {
	if (!isPST) return false;
	return actor.getStat(IE.IE_SPECIFIC) === 2;
}

/** NamelessOneClass (GUICommon.py:537–543) — TNO's class row, else null. */
export function namelessOneClass(actor, isPST = false, tables = null) {
	if (!isNamelessOne(actor, isPST)) return null;
	return getClassRowName(actor, -1, tables);
}

/** GetActorClassTitle (GUICommon.py:263–303) for the BG2 class tables. */
/**
 * The actor arm of `GemRB.GetPlayerName` (`GUIScript.cpp:5479–5489`): `which` 0 is the **short**
 * name, 1 the long one, 2 the scripting name, anything else the default name.
 *
 * The GUI scripts hold an `Actor`, not the party slot the Python binding takes, and
 * `Scriptable::GetName` — the port's `actor.getName()` — is *not* this function: for an actor it
 * answers `GetLongName` (`Scriptable.cpp:1603–1627`). Eight pages asked it for the short name
 * (REC-1, r2148), so "the name the oracle asks for" now has one home here.
 * @param {object} actor the party member
 * @param {number} [which] 0 short (default), 1 long, 2 scripting, anything else default
 * @returns {string} the name
 */
export function getPlayerName(actor, which = 0) {
	if (!actor) return "";
	if (which === 1) return actor.getLongName?.() ?? "";
	if (which === 2) return actor.getScriptName?.() ?? "";
	// A partial test double may lack the accessor; it must not silently answer the long name.
	if (which === 0) return actor.getShortName?.() ?? "";
	return actor.getDefaultName?.() ?? actor.getShortName?.() ?? "";
}

export function getActorClassTitle(actor, gameData, getString, tables = null) {
	const title = actor.getStat(IE.IE_TITLE1);
	if (title) return getString(title);

	// upstream reads the CommonTables globals; the gameData fallback keeps the
	// older boot hosts working (CommonTables is the faithful path).
	const t = tables ??
		getCommonTables() ?? {
			Classes: gameData?.loadTable?.("classes", true) ?? null,
			ClassText: gameData?.loadTable?.("clastext", true) ?? null,
			KitList: gameData?.loadTable?.("kitlist", true) ?? null,
		};
	const className = getClassRowName(actor, -1, t);
	const kitIndex = getKitIndex(actor, t);
	const multi = hasMultiClassBits(actor, t);
	const dual = isDualClassedDetailed(actor, true, t);
	const mcFlags = actor.getStat(IE.IE_MC_FLAGS);
	const classTextRef = (row) => t?.ClassText?.queryFieldSigned(row, "MIXED") ?? 0;

	if (multi && dual[0] === 0) {
		// true multi class
		return getString(classTextRef(className));
	}

	if (dual[0]) {
		// first (previous) kit or class of the dual class
		const first =
			dual[0] === 1 ? t?.KitList?.queryFieldSigned(dual[5], "MIXED") : classTextRef(dual[1]);
		const second =
			dual[0] === 3 ? (t?.KitList?.queryFieldSigned(dual[5], "MIXED") ?? 0) : classTextRef(dual[2]);
		return `${getString(first ?? 0)} / ${getString(second)}`;
	}

	if (mcFlags & (IE.MC_FALLEN_PALADIN | IE.MC_FALLEN_RANGER)) {
		return getString(mcFlags & IE.MC_FALLEN_PALADIN ? 10371 : 10369);
	}

	if (kitIndex) return getString(t?.KitList?.queryFieldSigned(kitIndex, 2) ?? 0);
	return getString(classTextRef(className));
}

/**
 * SetCurrentDateTokens (GUICommon.py:682–700) — `stat`'s party-time day/hour, published
 * as GAMEDAYS/HOUR and returned as the composed label; `plural` sets the tokens alone.
 *
 * `svc` is the `GemRB` global the Python original reaches for: `GetGameTime()` is SECONDS
 * (`GUIScript.cpp:4793–4800`), while `JoinDate`/`AwayTime` are in script ticks, which is why
 * upstream divides them by 15 (:687–689) and counts 7200 seconds a day with five minutes an
 * hour (:681–685).
 *
 * @param {object} svc the GUI-script facade
 * @param {object} stats the PC's PCStats (`JoinDate`/`AwayTime`)
 * @param {boolean} [plural] set the tokens only, return nothing
 * @returns {string|undefined} the label, or undefined in the plural arm
 */
export function setCurrentDateTokens(svc, stats, plural = false) {
	if (typeof svc?.GetGameTime !== "function" || typeof svc?.SetToken !== "function") {
		// Port addition (rule 12): upstream would raise on the missing `GemRB` global.
		Log(
			LogLevel.ERROR,
			"GUICommon",
			"SetCurrentDateTokens: the facade has no GetGameTime/SetToken",
		);
		return plural ? undefined : "";
	}
	const currentTime = Math.floor(Number(svc.GetGameTime() ?? 0));
	const joinTime = (stats?.JoinDate ?? 0) - (stats?.AwayTime ?? 0);
	const partyTime = currentTime - Math.floor(joinTime / 15);
	const days = Math.floor(partyTime / 7200);
	const hours = Math.floor((partyTime - days * 7200) / 300);
	svc.SetToken("GAMEDAYS", String(days));
	svc.SetToken("HOUR", String(hours));
	if (plural) return undefined; // SetCurrentDateTokens(stat, plural=True) only sets tokens
	return fullDateTokens(svc, days, hours, true);
}

/** SetFullDateTokens (GUICommon.py:703–716) — `~<GAMEDAYS> days~, ~<HOUR> hours~` through
 * the TLK (10697/10698 day forms, 10699 "and", 10700/10701 hour forms). */
function fullDateTokens(svc, days, hours, anded) {
	const getString = (ref) => svc.getString?.(ref) ?? "";
	let time = getString(days === 1 ? 10698 : 10697) + " ";
	if (anded) time += getString(10699) + " ";
	if (days === 0) time = ""; // only display hours
	time += getString(hours === 1 ? 10701 : 10700);
	return time;
}

/**
 * SetGamedaysAndHourToken (GUICommon.py:118–132) — all seven date tokens from
 * `GemRB.GetGameTime()`: GAMEDAY, GAMEDAYS, HOUR, and the three EE extras (DAY, MINUTE,
 * DURATION, DURATIONNOAND). The clock dial refreshes it before refetching its tooltip,
 * because the tokens live inside the TLK string (`Clock.py:48–51`).
 *
 * @param {object} svc the GUI-script facade
 */
export function setGamedaysAndHourToken(svc) {
	if (typeof svc?.GetGameTime !== "function" || typeof svc?.SetToken !== "function") {
		Log(
			LogLevel.ERROR,
			"GUICommon",
			"SetGamedaysAndHourToken: the facade has no GetGameTime/SetToken",
		);
		return;
	}
	const currentTime = Math.floor(Number(svc.GetGameTime() ?? 0));
	const days = Math.floor(currentTime / 7200);
	const hours = Math.floor((currentTime % 7200) / 300);
	svc.SetToken("GAMEDAY", String(days));
	svc.SetToken("GAMEDAYS", String(days));
	svc.SetToken("HOUR", String(hours));
	// ee extras
	svc.SetToken("DAY", String(days));
	svc.SetToken("MINUTE", String(Math.floor(currentTime / 60) % 60));
	svc.SetToken("DURATION", fullDateTokens(svc, days, hours, true));
	svc.SetToken("DURATIONNOAND", fullDateTokens(svc, days, hours, false));
}

/** SelectAllOnPress (GUICommon.py:92–94) — `GemRB.GameSelectPC(0, 1)`: every party
 * member selected, no single-selection. `Game.selectActor(null, true)` is that call
 * (Game.js:1964 → GameSelectPC(0, 1)), so the portrait pane's Select All button is a
 * real binding instead of the invented `svc.selectAll` seam nothing supplied
 * (W10-GUISC3-4). */
export function selectAllOnPress(svc) {
	const game = svc.game ?? svc.gs?.getGame?.() ?? null;
	if (!game) {
		Log(LogLevel.WARNING, "GUICommon", "SelectAllOnPress: no game to select the party in");
		return false;
	}
	game.selectActor(null, true);
	return true;
}

/** CantUseSpellbookWindow (GUICommon.py:99–110) — whether the class is barred from
 * this book: the CLSSKILL MAGESPELL column (or both priest columns) is "*". IWD2 has
 * per-class spell lists instead, so it never disables the book window. */
export function cantUseSpellbookWindow(pc, svc, priest = false, tables = null) {
	if (isIWD2(svc)) return false;

	const className = getClassRowName(pc, -1, tables);
	const classSkills = resolveTables(tables)?.ClassSkills;
	if (priest) {
		let cantCast = classSkills?.queryField(className, "DRUIDSPELL") === "*";
		cantCast &&= classSkills?.queryField(className, "CLERICSPELL") === "*";
		return cantCast;
	}
	return classSkills?.queryField(className, "MAGESPELL") === "*";
}

/** GetGUISpellButtonCount (GUICommon.py:112–116) — the spellbook page's spell buttons:
 * HOW and the BG2/EE winpacks carry 24, the older ones 20. */
export function getGuiSpellButtonCount(svc) {
	return isHOW(svc) || hasBG2Pages(svc) ? 24 : 20;
}

/** AdjustWindowVisibility (GUICommon.py:734–739) — the book windows are disabled
 * (kept on screen, greyed, unclickable) unless the selection is a live target and no
 * extra game rule objects. */
export function adjustWindowVisibility(window, pc, additionalCheck, svc) {
	if (!additionalCheck && pc?.validTarget?.(GA.SELECT | GA.NO_DEAD)) {
		window.setDisabled(false);
	} else {
		window.setDisabled(true);
	}
}

/** IsWarrior (GUICommon.py:644–672): a class name containing a warrior candidate;
 * a dual-classed character whose FIRST class was a warrior is not one (there are no
 * warrior-to-warrior duals, so the new class check stands). */
export function isWarrior(actor, svc, tables = null) {
	const t = resolveTables(tables);
	const className = getClassRowName(actor, -1, t);
	const hasWarriorName = (name) =>
		["FIGHTER", "PALADIN", "RANGER", "MONK", "BARBARIAN"].some((c) => name.includes(c));
	if (isPST(svc)) return className.includes("FIGHTER"); // GUICommon.py:644–648
	const warrior = hasWarriorName(className);
	if (isDualClassed(actor, t)) {
		const dualedFrom = actor.getStat(IE.IE_MC_FLAGS) & MC_WAS_ANY_CLASS;
		const firstIndex = t?.Classes?.findTableValue?.("MC_WAS_ID", dualedFrom) ?? -1;
		const firstName = t?.Classes?.getRowName?.(firstIndex) ?? "";
		if (hasWarriorName(firstName)) return 0;
	}
	return warrior;
}

/** Gain (GUICommon.py:132–134) — announce a new special ability. ColorWhite is
 * upstream's own FIXME colour, passed as a **Color** (`GemRB.DisplayString(infostr,
 * ColorWhite)`), not as a packed number: `DisplayString` has two overloads and the
 * `GUIColors` one would read `0xffffffff` as an ordinal (MWD-1). */
export function gain(infostr, ability, svc) {
	svc.SetToken?.("SPECIALABILITYNAME", svc.getString(Number.parseInt(ability, 10) >>> 0));
	if (!svc.displayString) {
		Log(LogLevel.ERROR, "GUICommon", "Gain: no DisplayString service for {}", infostr);
		return;
	}
	svc.displayString(infostr, ColorWhite);
}

/** ResolveClassAbilities (GUICommon.py:137–156) — the chargen AddClassAbilities. */
export function resolveClassAbilities(pc, className, svc) {
	const tables = getCommonTables();
	const isMulti = isMultiClassed(pc, 1, tables);
	const levels = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((l) => pc.getStat(l));
	const kitIndex = getKitIndex(pc, tables);
	const has = (ref) => ref !== "*" && svc.hasResource?.(ref, RES.RES_2DA, true);
	if (isMulti[0] > 1) {
		// get the class abilites for each class
		for (let i = 0; i < isMulti[0]; i++) {
			const tmpClassName = getClassRowName(isMulti[i + 1], "class", tables);
			const abTable = tables.ClassSkills.queryField(tmpClassName, "ABILITIES");
			if (has(abTable)) addClassAbilities(pc, abTable, levels[i], levels[i], -1, svc);
		}
		return;
	}
	const abTable = kitIndex
		? tables.KitList.queryField(String(kitIndex), "ABILITIES")
		: tables.ClassSkills.queryField(className, "ABILITIES");
	if (has(abTable)) addClassAbilities(pc, abTable, levels[0], levels[0], -1, svc);
}

/** AddClassAbilities (GUICommon.py:159–185) — rows (or one alignment row) by level columns. */
export function addClassAbilities(pc, table, level = 1, levelDiff = 1, align = -1, svc = null) {
	const tmpTable = svc?.loadTable?.(table) ?? svc?.gameData?.loadTable?.(table, true) ?? null;
	if (!tmpTable) {
		Log(LogLevel.ERROR, "GUICommon", "AddClassAbilities: table {} is missing", table);
		return;
	}
	// gotta stay positive
	if (level - levelDiff < 0) return;
	// we're doing alignment additions
	const [iMin, iMax] = align === -1 ? [0, tmpTable.getRowCount()] : [align, align + 1];
	// make sure we don't go out too far
	const jMin = level - levelDiff;
	const jMax = Math.min(level, tmpTable.getColumnCount());
	for (let i = iMin; i < iMax; i++) {
		// apply each spell from each new class
		for (let j = jMin; j < jMax; j++)
			addClassAbility(pc, tableGetValue(tmpTable, i, j, GTV.STR), svc);
	}
}

/** AddClassAbility (GUICommon.py:187–205). */
export function addClassAbility(pc, ability, svc) {
	let ab = ability;
	if (!ab || ab === "****") return;
	// seems all SPINs act like GA_*
	if (ab.slice(0, 4) === "SPIN") ab = `GA_${ab}`;
	const kind = ab.slice(0, 3);
	const ref = ab.slice(3);
	if (kind === "AP_") {
		if (svc?.ApplySpell)
			svc.ApplySpell(pc, ref); // GUICommon.py:197
		else Log(LogLevel.ERROR, "GUICommon", "AddClassAbility: no ApplySpell service for {}", ref);
	} else if (kind === "GA_") {
		learnSpellCopies(pc, ref, IE_SPELL_TYPE_INNATE, 0, 1, LS_MEMO);
	} else if (kind === "FS_") {
		gain(26320, ref, svc);
	} else if (kind === "FA_") {
		gain(10514, ref, svc);
	} else {
		Log(LogLevel.ERROR, "AddClassAbilities", "Unknown class ability (type): {}", ab);
	}
}

/** AddDefaultVoiceSet (GUICommon.py:792–799): BG1/BG2-EE list "default" first. */
export function addDefaultVoiceSet(voiceList, voices, svc) {
	if (isBG1(svc) || isBG2OrEE(svc)) {
		voiceList.setSelectOptions(
			["default", ...voices].map((text, i) => ({ value: i, text })),
			false,
		);
		return true;
	}
	return false;
}

/** OverrideDefaultVoiceSet (GUICommon.py:801–810): a gendered stand-in for the
 * missing "defaulta" wav. */
export function overrideDefaultVoiceSet(svc, gender, charSound) {
	let sound = charSound;
	if (sound === "default" && !svc.hasResource?.("defaulta", SClassID.IE_WAV_CLASS_ID)) {
		if (isBG1(svc)) sound = ["", "mainm", "mainf"][gender] ?? "";
		else if (isBG2OrEE(svc)) sound = ["", "male005", "female4"][gender] ?? "";
	}
	return sound;
}

/** SV_TOUCH (GUIScript.h:22) — is the host in touch-input mode, read through
 * GemRB.GetSystemVariable (GUIScript.cpp:9676–9715). */
const SV_TOUCH = 4;

/** UsingTouchInput (GUICommon.py:741–742) — `GetSystemVariable(SV_TOUCH) != 0`. */
export function usingTouchInput(svc) {
	return (svc?.getSystemVariable?.(SV_TOUCH) ?? 0) !== 0;
}

/**
 * SetButtonAnchor (GUICommon.py:813–817) — mark a button ANCHOR and give it the
 * bottom-right inset; PST pulls the inventory inset to y=1 (`:816`).
 * @param {object} svc the GUI-script facade (the game check needs it)
 * @param {object} button the control
 * @param {number} [x] the horizontal inset
 * @param {number} [y] the vertical inset
 */
export function setButtonAnchor(svc, button, x = 4, y = 4) {
	button.setFlags(ButtonFlags.ANCHOR, BitOp.OR);
	button.setAnchor(x, isPST(svc) ? 1 : y);
}

/**
 * GUICommon.py:770 — `GameControl = GUIClasses.GView (ID=0, SCRIPT_GROUP="GC")`. The Python
 * module builds that wrapper once at import; the port resolves the same view through the
 * scripting registry, where `Interface::StartGameControl` aliases the control as "GC"
 * (Interface.cpp:707). Container.py:128 hands it to the window as the event proxy.
 */
export function gameControlView() {
	return getScriptingView("GC", 0);
}

/**
 * Port deviation (rule 25; NAMEFONT-1): on several pages of BG2:EE a character's name is in another font than
 * the class beside it. The Record page has both in the small-caps one, and so do these.
 */
export function shareFont(name, klass) {
	if (name && klass?.font) name.setFont(klass.font);
}
