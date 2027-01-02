// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/PaperDoll.py — the paperdoll preview window and the colour picker.
// PaperDoll.py port: the paperdoll preview window and the colour picker.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../core/GUI/Window.js";
import { SLOT } from "../core/Inventory.js";
import {
	GTV,
	getItemDict,
	getSlotItem,
	PY_BINDINGS,
	setAnimation,
	setBAM,
	setCreatureStat,
	setPlt,
	tableGetValue,
} from "../plugins/GUIScript/GUIScript.js";
import { positionStepWin } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { isAnyEE, isIWD1, isIWD2 } from "./GameCheck.js";
import { getClassRowName, getKitRowName, getRaceRowName } from "./GUICommon.js";
import { getEquippedQuickSlot } from "./InventoryCommon.js";

// ColorTable (PaperDoll.py:16) — the BG2/EE colour bands.
const colorTableOf = (svc) => svc.gs.gameData?.loadTable?.("clowncol", true) ?? null;

/** GUIDefines.py — A_ANI_ACTIVE: the animation runs. */
const A_ANI_ACTIVE = 1;

const COLOR_STATS = [
	IE.IE_METAL_COLOR,
	IE.IE_MINOR_COLOR,
	IE.IE_MAJOR_COLOR,
	IE.IE_SKIN_COLOR,
	IE.IE_LEATHER_COLOR,
	IE.IE_ARMOR_COLOR,
	IE.IE_HAIR_COLOR,
];

/**
 * `StanceAnim` (PaperDoll.py:17, `"" until set`) — the paperdoll resref suffix the
 * **game's** GUIINV.py installs on import: `"G11"` for bg1/bg2/iwd/iwd2 and `"WK"` for
 * the GemRB demo (`bg2/GUIINV.py:22`, `demo/GUIINV.py:22`). Only `GetActorPaperDoll`'s
 * demo and IWD2 arms append it — `GetActorPaperDoll0` never does (`:117–141`), so setting
 * it must stay inert for the BG2 path.
 */
let stanceAnim = "";
export function setStanceAnim(value) {
	stanceAnim = String(value ?? "");
}
export function getStanceAnim() {
	return stanceAnim;
}

/** ColorStatsFromPC (:65–74): the seven colour stats of an actor. */
export function colorStatsFromPC(pc) {
	const stats = {};
	for (const stat of COLOR_STATS) stats[stat] = pc.getStat(stat);
	return stats;
}

/** A GUI-script table read: the facade first, then the game data directly. */
const loadColorTable = (svc, name) =>
	svc.loadTable?.(name) ?? svc.gameData?.loadTable?.(name, true) ?? null;

/**
 * ColorStatsFromEETables (PaperDoll.py:44–63) — the EE games colour a character by race
 * and class instead of by portrait: `racecolr`/`clascolr` are keyed by those row names.
 */
function colorStatsFromEETables(svc, pc) {
	const raceColorTable = loadColorTable(svc, "racecolr");
	const classColorTable = loadColorTable(svc, "clascolr");
	if (!raceColorTable || !classColorTable) {
		Log(LogLevel.ERROR, "PaperDoll", "ColorStatsFromEETables: racecolr or clascolr is missing");
		return null;
	}
	let raceName = getRaceRowName(pc);
	if (raceName === "HALF_ORC") raceName = "HALFORC"; // why be consistent?
	const className = getKitRowName(pc); // class or kit name
	const cls = (row) => tableGetValue(classColorTable, row, className, GTV.INT);
	const race = (row) => tableGetValue(raceColorTable, row, raceName, GTV.INT);
	return {
		[IE.IE_METAL_COLOR]: cls("METAL"),
		[IE.IE_MINOR_COLOR]: cls("MINOR_CLOTH"),
		[IE.IE_MAJOR_COLOR]: cls("MAIN_CLOTH"),
		[IE.IE_SKIN_COLOR]: race("SKIN"),
		[IE.IE_LEATHER_COLOR]: cls("LEATHER"),
		[IE.IE_ARMOR_COLOR]: cls("ARMOR"),
		[IE.IE_HAIR_COLOR]: race("HAIR"),
	};
}

/**
 * ColorStatsFromPortrait (PaperDoll.py:19–42) — the seven colour stats a portrait implies.
 * IWD1 keys `PORTCOLR` by row *index*, the EE games go through the race/class tables, and
 * every other game reads `pictures` by the portrait row name. Metal/leather/armour are
 * fixed: part of the SetPLT payload, not editable in the GUI (`:35–40`).
 */
export function colorStatsFromPortrait(svc, pc, portraitName) {
	let table;
	let name = portraitName;
	if (isIWD1(svc)) {
		table = loadColorTable(svc, "PORTCOLR");
		name = table?.getRowName(portraitName);
	} else if (isAnyEE(svc)) {
		return colorStatsFromEETables(svc, pc);
	} else {
		table = loadColorTable(svc, "pictures");
	}
	if (!table) {
		Log(LogLevel.ERROR, "PaperDoll", "ColorStatsFromPortrait: the portrait table is missing");
		return null;
	}
	const getColorForStat = (color) => {
		let rgb = color & 0xff;
		rgb |= rgb << 8;
		rgb |= rgb << 16;
		return rgb;
	};
	const get = (col) => tableGetValue(table, name, col, GTV.INT);
	if (svc.isIWD2 ?? isIWD2(svc)) {
		// Port deviation (rule 25; DOLLCOLOR-1): unhardcoded/iwd2/pictures.2da of GemRB has the colours of the skin under HAIR and
		// those of the hair under SKIN: SKINNORM.2DA of the game lists 12, 84 and 85, HAIRNORM.2DA 0, 2 and 3, and the same
		// numbers stand under the right names in its PORTCOLR.2DA. The metal, the leather and the armour are those of the original.
		return {
			[IE.IE_METAL_COLOR]: getColorForStat(30),
			[IE.IE_MINOR_COLOR]: get("MINOR"),
			[IE.IE_MAJOR_COLOR]: get("MAJOR"),
			[IE.IE_SKIN_COLOR]: get("HAIR"),
			[IE.IE_LEATHER_COLOR]: getColorForStat(23),
			[IE.IE_ARMOR_COLOR]: getColorForStat(30),
			[IE.IE_HAIR_COLOR]: get("SKIN"),
		};
	}
	return {
		[IE.IE_METAL_COLOR]: getColorForStat(0x17), // not editable in GUI, but part of the SetPLT payload
		[IE.IE_MINOR_COLOR]: get("MINOR"),
		[IE.IE_MAJOR_COLOR]: get("MAJOR"),
		[IE.IE_SKIN_COLOR]: get("SKIN"),
		[IE.IE_LEATHER_COLOR]: getColorForStat(0x1b),
		[IE.IE_ARMOR_COLOR]: getColorForStat(0x16),
		[IE.IE_HAIR_COLOR]: get("HAIR"),
	};
}

/** SaveStats (:219–221) / ResetStats (:223–229). */
export function saveStats(stats, pc, hasFeature = null) {
	// GemRB.SetPlayerStat (GUIScript.cpp:6189–6204): base stat with PCFs.
	for (const [stat, color] of Object.entries(stats))
		setCreatureStat(pc, Number(stat), color, true, hasFeature);
}

/**
 * GetActorPaperDoll (:76–84): the three-way dispatch — IWD2's table walk (:85–115, a
 * logged pending branch), the GemRB demo's armour-level resref plus `StanceAnim` (:80–83),
 * and GetActorPaperDoll0 (:117–141) for every other game. Note that only the demo and
 * IWD2 arms append `StanceAnim`; the BG2 path must not.
 * — verified, unit-tested (r1893-guiinv-refresh.test.js) for the demo and BG2 arms.
 */
/**
 * GetActorPaperDollIWD2 (PaperDoll.py:85–115): IWD2 names the doll from a *derived*
 * animation id — 0x6000 + the race prefix (`avprefr` RACE) + the class prefix (`avprefc`
 * PREFIX) + the gender row (`avprefg`), optionally re-based through `racetext`'s ID when
 * the race packs a subrace above 1000 — then looks it up in `avatars`' AT_1 column and
 * appends `StanceAnim`. A missing row falls back to the elven "CEMB1" doll, which upstream
 * prints rather than raises; the port logs it (rule 12).
 * — ported (r2016), unit-tested (r2016-iwd2-guiinv-window.test.js).
 */
function getActorPaperDollIWD2(svc, pc) {
	const avatarTable = svc.gs.gameData.loadTable("avatars", true);
	const raceTable = svc.gs.gameData.loadTable("avprefr", true);
	const tables = getCommonTables();
	if (!tables?.Races) {
		// Upstream would raise AttributeError on the None global; the port names it and
		// keeps the elf fallback so a window that opens before chargen's Load still paints.
		Log(LogLevel.ERROR, "PaperDoll", "GetActorPaperDollIWD2: CommonTables is not loaded");
		return `CEMB1${stanceAnim}`;
	}
	let raceName = getRaceRowName(pc, -1, tables, true, svc); // :91, IWD2's subrace id
	let raceId = Number(tableGetValue(tables?.Races ?? null, raceName, "ID", GTV.INT) ?? 0);
	if (raceId > 1000) {
		// :93–97 — a packed subrace: the base race id is the high half, and the *name*
		// has to be re-read from it before the prefix lookup.
		raceId >>= 16;
		raceName = tables?.Races?.getRowName?.(tables.Races.findTableValue("ID", raceId)) ?? raceName;
	}
	let animId = 0x6000 + Number(tableGetValue(raceTable, raceName, "RACE", GTV.INT) ?? 0); // :98–99
	// :101–104 — GetClassRowName(IE_CLASS - 1, "index") reads classes.2da *backwards* from
	// the class id, which is what `"index"` means (GUICommon.py:313).
	const className = getClassRowName(pc.getStat(IE.IE_CLASS) - 1, "index", tables);
	animId += Number(
		tableGetValue(svc.gs.gameData.loadTable("avprefc", true), className, "PREFIX", GTV.INT) ?? 0,
	);
	animId += Number(
		tableGetValue(svc.gs.gameData.loadTable("avprefg", true), pc.getStat(IE.IE_SEX), 0, GTV.INT) ??
			0,
	);
	let doll = tableGetValue(avatarTable, hexString(animId), "AT_1", GTV.STR); // :106
	if (!doll || doll === "*") {
		// :107–110 — upstream prints this and falls back to an elven doll.
		Log(
			LogLevel.ERROR,
			"PaperDoll",
			"GetActorPaperDollIWD2: no paperdoll for {} ({}), using CEMB1",
			hexString(animId),
			raceName,
		);
		doll = "CEMB1";
	}
	return `${doll}${stanceAnim}`; // :111
}

export function getActorPaperDoll(svc, pc) {
	if (svc.isIWD2) return getActorPaperDollIWD2(svc, pc); // :80–81
	if (svc.isGemRBDemo) {
		// :80–83 — the demo has no pdolls table: the armour level alone names the doll.
		const level = pc.getStat(IE.IE_ARMOR_TYPE) || 0;
		return `${pc.services?.getAvatarStruct?.(pc.getStat(IE.IE_ANIMATION_ID))?.getArmourLevel?.(level) ?? ""}${stanceAnim}`;
	}
	let animId = pc.getStat(IE.IE_ANIMATION_ID);
	if (animId === 0x2000) {
		// still in chargen (:120–130)
		animId = 0x6000;
		const raceTable = svc.gs.gameData.loadTable("avprefr", true);
		animId += raceTable?.queryFieldSigned?.(pc.getStat(IE.IE_RACE), 0) ?? 0;
		const classTable = svc.gs.gameData.loadTable("avprefc", true);
		const classRow = getClassRowName(pc, -1, svc.gs.tables);
		const cIdx = classTable?.getColumnIndex?.("CLASS") ?? 0;
		animId += classTable?.queryFieldSigned?.(classTable?.getRowIndex?.(classRow) ?? -1, cIdx) ?? 0;
		const genderTable = svc.gs.gameData.loadTable("avprefg", true);
		animId += genderTable?.queryFieldSigned?.(pc.getStat(IE.IE_SEX), 0) ?? 0;
	}
	const level = pc.getStat(IE.IE_ARMOR_TYPE) || 0;
	const pdolls = svc.gs.gameData.loadTable("pdolls", true);
	if (!pdolls) {
		Log(LogLevel.WARNING, "PaperDoll", "GetActorPaperDoll0: pdolls table missing");
		return "";
	}
	const row = pdolls.getRowIndex(hexString(animId));
	const col = pdolls.getColumnIndex(`LEVEL${level + 1}`);
	let doll = row >= 0 && col >= 0 ? pdolls.queryField(row, col) : "*";
	if (doll === "*") {
		// guess a name (:134–139)
		const prefix = pc.services?.getAvatarStruct?.(animId)?.getArmourLevel?.(level) ?? "";
		doll = `${prefix}INV`;
		if (!svc.hasResource?.(doll, SClassID.IE_BAM_CLASS_ID /* RES_BAM, ie_restype.py:12 */)) {
			Log(
				LogLevel.WARNING,
				"PaperDoll",
				"GetActorPaperDoll: missing paper doll for {} / LEVEL{}",
				hexString(animId),
				level + 1,
			);
		}
	}
	// Read as written: GetActorPaperDoll0 never appends `StanceAnim` (:117–141) — only the
	// demo (:82) and IWD2 (:113) arms do. Appending it here would break every BG2 doll.
	return doll;
}

const hexString = (n) => `0x${n.toString(16)}`;

/** OpenPaperDollWindow (:143–217): GUIREC window 21 — the doll preview recoloured
 * live, four colour buttons opening the picker, Done saving the stats. */
export function openPaperDollWindow(svc, pc, pack = "GUIREC", stats = colorStatsFromPC(pc)) {
	// only GUIREC remains valid upstream (:147–156)
	const guiRec = pack !== "GUICG";
	const winID = guiRec ? 21 : 13;
	const controlIDs = guiRec
		? { DOLL: 0, HAIR: 3, SKIN: 4, MAJOR: 5, MINOR: 6, DONE: 12, CANCEL: 13 }
		: { DOLL: 1, HAIR: 2, SKIN: 3, MAJOR: 4, MINOR: 5, DONE: 0, CANCEL: 13 };
	const window = svc.loadWindow(winID, guiRec ? "GUIREC" : "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "PaperDoll", "OpenPaperDollWindow: window {} failed", winID);
		return null;
	}
	for (const [alias, cid] of Object.entries(controlIDs)) {
		const control = window.getControl(cid);
		if (control) viewAddAlias(control, alias, window.windowId);
		else Log(LogLevel.WARNING, "PaperDoll", "no control with id={}", cid);
	}
	const aliasOf = (alias) =>
		getScriptingView(alias, window.windowId) ?? window.getControl(controlIDs[alias]);

	const dollButton = aliasOf("DOLL");
	// PaperDoll.py:158–160 — `pDollFlags = IE_GUI_BUTTON_CENTER_PICTURES if
	// GameCheck.IsIWD2() else 0`, so only IWD2 centres the picture (the port ORed it
	// unconditionally, shifting the doll on BG2) (r1702 H5).
	const dollFlags = ButtonFlags.PICTURE | (svc.isIWD2 ? ButtonFlags.CENTER_PICTURES : 0);
	dollButton?.setFlags(dollFlags, BitOp.OR);
	dollButton?.setState(ButtonState.LOCKED);

	const updatePaperDoll = () => {
		const pdoll = getActorPaperDoll(svc, pc);
		if (svc.isIWD2) {
			// PaperDoll.py:172–176 — the figure as it stands in the game, moving; only four colours can be chosen
			const [, minor, major, skin, , , hair] = COLOR_STATS.map((stat) => stats[stat] ?? 0);
			setAnimation(svc.gs, dollButton, null);
			setAnimation(svc.gs, dollButton, pdoll, 1, A_ANI_ACTIVE, [
				0,
				minor,
				major,
				skin,
				0,
				0,
				hair,
				0,
			]);
			setBAM(svc.gs, dollButton, "", 0, 0, 0);
		} else {
			const palette = COLOR_STATS.map((stat) => stats[stat] ?? -1).concat(0);
			setPlt(svc.gs, dollButton, pdoll, palette, 0);
		}
		const cycle = svc.isIWD2 ? 1 : 0; // PaperDoll.py:180
		for (const stat of [IE.IE_MINOR_COLOR, IE.IE_MAJOR_COLOR, IE.IE_SKIN_COLOR, IE.IE_HAIR_COLOR]) {
			const button = aliasOf(
				stat === IE.IE_MINOR_COLOR
					? "MINOR"
					: stat === IE.IE_MAJOR_COLOR
						? "MAJOR"
						: stat === IE.IE_SKIN_COLOR
							? "SKIN"
							: "HAIR",
			);
			setBAM(svc.gs, button, "COLGRAD", cycle, 0, stats[stat]);
		}
	};

	const selectColor = (stat) => {
		const picker = selectColorForPC(svc, stat, pc, guiRec ? "GUIREC" : "GUICG");
		// Picker.SetAction(SaveStat, ACTION_WINDOW_CLOSED) (:188–196)
		picker?.setEventHandler?.(WindowAction.Closed, () => {
			stats[stat] = svc.gs.getVar("PickedColor") ?? 0;
			updatePaperDoll();
		});
	};
	for (const [alias, stat] of [
		["HAIR", IE.IE_HAIR_COLOR],
		["SKIN", IE.IE_SKIN_COLOR],
		["MAJOR", IE.IE_MAJOR_COLOR],
		["MINOR", IE.IE_MINOR_COLOR],
	]) {
		aliasOf(alias)?.setAction(ControlAction.Click, () => selectColor(stat));
	}

	const cancel = aliasOf("CANCEL");
	cancel?.setText(svc.getString(svc.isIWD2 ? 15416 : 13727)); // PaperDoll.py:203 — "Back" on a page of the creation
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	cancel?.setAction(ControlAction.Click, () => window.close());

	const done = aliasOf("DONE");
	done?.setText(svc.getString(11973));
	done?.setHotKey?.(GEM_KEY.RETURN, 0, false); // MakeDefault
	done?.setAction(ControlAction.Click, () => {
		saveStats(stats, pc);
		window.close();
	});

	updatePaperDoll();
	if (!svc.isBG2) window.displayModal(ModalShadow.Gray); // :214–215 (BG2 shows none)
	return window;
}

/** SelectColorForPC (PaperDoll.py:231–246) — the clowncol band row for this stat,
 * opened in GUICG 14 / GUIINV 3 / GUIREC 22; closing the picker picks the colour. */
export function selectColorForPC(svc, stat, pc, pack = "GUICG") {
	const stats = colorStatsFromPC(pc);
	let row = 0; // hair
	if (stat === IE.IE_SKIN_COLOR) row = 1;
	else if (stat === IE.IE_MAJOR_COLOR) row = 2;
	else if (stat === IE.IE_MINOR_COLOR) row = 3;
	const picker = openColorPicker(svc, row, pc, stats[stat], pack);
	if (!svc.isBG2) picker?.displayModal(ModalShadow.Gray);
	return picker;
}

/** GetMyColor (PaperDoll.py:248–255) — clowncol everywhere but IWD2's race hair/skin rows. */
function getMyColor(svc, row, i, offset, table) {
	const colorTable = colorTableOf(svc);
	if (!svc.isIWD2) return colorTable?.queryField(row, i - offset);
	if (row < 2) return table?.queryField(i, 0);
	return colorTable?.queryField(row, i);
}

/** OpenColorPicker (PaperDoll.py:257–328). */
function openColorPicker(svc, row, pc, pickedColor, requestedPack) {
	let pack = requestedPack;
	let winID;
	let btnIDs;
	let offset;
	if (pack === "GUICG") {
		winID = 14;
		btnIDs = range(0, 34);
		offset = 0;
	} else if (pack === "GUIINV") {
		winID = 3;
		btnIDs = range(0, 34);
		offset = 0;
	} else {
		// :268–272 — only GUIREC remains valid, so everything else is treated as GUIREC
		pack = "GUIREC";
		winID = 22;
		btnIDs = range(1, 35);
		offset = 1;
	}

	// LoadWindow registers the pack alias itself (WindowManager.cpp:87–101 via
	// GUIFactory::CreateWindow → RegisterScriptableWindow); a second registration
	// here was refused as "id already taken" on every open (CHU-2).
	const window = svc.loadWindow(winID, pack);
	if (!window) {
		Log(LogLevel.ERROR, "PaperDoll", "OpenColorPicker: window {} of {} failed", winID, pack);
		return null;
	}
	// reset to single color (band) to match table values (:275–278)
	const picked = pickedColor & 0xff;
	svc.gs.setVar("PickedColor", picked);

	// :280–283 — every authored swatch is locked first, so the ones past the
	// table's "*" terminator stay locked (unclickable) below
	for (const i of btnIDs) {
		const button = window.getControl(i);
		if (!button) {
			Log(LogLevel.ERROR, "PaperDoll", "OpenColorPicker: {} {} has no control {}", pack, winID, i);
			continue;
		}
		button.setState(ButtonState.LOCKED);
		button.setFlags(ButtonFlags.PICTURE | ButtonFlags.RADIOBUTTON, BitOp.OR);
	}

	let table = colorTableOf(svc);
	if (svc.isIWD2) {
		// :286–297 — IWD2 reads hair and skin from the subrace's own colour tables
		const gameData = svc.gs.gameData;
		const srTable = gameData?.loadTable?.("srlist", true);
		const raceName = getRaceRowName(pc, -1, null, true, svc);
		const raceIdx = srTable?.findTableValue("ROWNAME", raceName) ?? -1;
		const raceRow = raceIdx >= 0 ? srTable.getRowName(raceIdx) : null;
		if (raceRow === null) {
			Log(LogLevel.ERROR, "PaperDoll", "OpenColorPicker: no srlist row for race {}", raceName);
		} else if (row === 0 || row === 1) {
			const column = row === 0 ? "HAIRCLRFILE" : "SKINCLRFILE";
			const raceTable = gameData.loadTable(tableGetValue(srTable, raceRow, column, GTV.STR), true);
			if (!raceTable) {
				Log(
					LogLevel.ERROR,
					"PaperDoll",
					"OpenColorPicker: {} table for {} is missing",
					column,
					raceRow,
				);
			} else {
				btnIDs = range(0, raceTable.getRowCount());
				table = raceTable;
			}
		}
	}

	let selectedButton = null; // radiobutton hack (:299)
	for (const i of btnIDs) {
		const myColor = getMyColor(svc, row, i, offset, table);
		if (myColor === "*") break;
		const color = Number(myColor);
		const button = window.getControl(i);
		if (!button) continue; // logged in the lock pass above
		setBAM(svc.gs, button, "COLGRAD", 2, 0, color);
		button.setState(ButtonState.ENABLED);
		button.bindDictVariable("PickedColor", color);
		if (picked === color) selectedButton = button;
		button.setAction(ControlAction.Click, () => window.close());
	}

	// restore the value after SetVarAssoc (:313–316)
	svc.gs.setVar("PickedColor", picked);
	if (selectedButton) selectedButton.setState(ButtonState.SELECTED);

	if (pack === "GUICG") positionStepWin(window, svc, -2); // :318–320

	if (svc.isIWD2) {
		const cancelButton = window.getControl(35);
		cancelButton?.setText(svc.getString(13727));
		cancelButton?.setAction(ControlAction.Click, () => window.close());
		cancelButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);
	}
	return window;
}

/** Python's range(start, stop). */
const range = (start, stop) =>
	Array.from({ length: Math.max(0, stop - start) }, (_u, i) => start + i);

/** SelectPickerColor (:330–335): the inventory-side colour change. */
export function selectPickerColor(svc, stat, pc) {
	if (!pc) {
		Log(LogLevel.ERROR, "PaperDoll", "SelectPickerColor: no selected PC for stat {}", stat);
		return null;
	}
	const picker = selectColorForPC(svc, stat, pc, "GUIINV");
	picker?.setEventHandler?.(WindowAction.Closed, () => {
		// GemRB.SetPlayerStat (GUIScript.cpp:6189–6204) → SetCreatureStat: the BASE stat
		// plus CreateDerivedStats. A bare setStat wrote only the modified copy, which the
		// next stat rebuild threw away (CHU-3).
		setCreatureStat(pc, stat, svc.gs.getVar("PickedColor") ?? 0, true, svc.gs.hasFeature ?? null);
	});
	return picker;
}

/** PaperDoll.py:338–373 — overlays for the active weapon, off hand and helmet. */
function setupEquipment(svc, pc, button, size, palette) {
	const { gs } = svc;
	const equippedItem = (slot) => {
		const entry = getSlotItem(gs, pc, slot);
		// PaperDoll.py:344,366,373 — GemRB.GetItem's dict (the reference is freed, GUIScript.cpp:9219)
		return entry ? { ...getItemDict(gs, entry.ItemResRef), ref: entry.ItemResRef } : null;
	};
	// Port addition (rule 25; DOLLART-1): the small set lacks short bows, bastard swords and more; then the next size
	const overlay = (name) => {
		const small = `WP${size}${name}`;
		const missing = size === "H" && svc.hasResource?.(small, SClassID.IE_BAM_CLASS_ID) === false;
		return missing ? `WPS${name}` : small;
	};
	const weapon = equippedItem(getEquippedQuickSlot(svc, pc));
	if (weapon?.AnimationType) setPlt(gs, button, overlay(`${weapon.AnimationType}INV`), palette, 1);
	const offHand = equippedItem(3);
	if (offHand?.AnimationType) {
		// PaperDoll.py:368 — GemRB.CanUseItemType(SLOT_WEAPON, itemname)
		const suffix = PY_BINDINGS.CanUseItemType(gs, SLOT.WEAPON, offHand.ref) ? "OIN" : "INV";
		setPlt(gs, button, overlay(`${offHand.AnimationType}${suffix}`), palette, 2);
	}
	const helmet = equippedItem(1);
	if (helmet?.AnimationType) {
		const helmetSize = size === "H" ? "S" : size;
		setPlt(gs, button, `WP${helmetSize}${helmet.AnimationType}INV`, palette, 3);
	}
}

/** bg2/GUIINV.py:140–158 — the base paper doll and equipment are stacked pictures. */
export function updatePaperDoll(svc, pc, button) {
	const animId = pc.getStat(IE.IE_ANIMATION_ID);
	const palette = COLOR_STATS.map((stat) => pc.getStat(stat)).concat(0);
	const oversizedHumanoid = animId === 0x8000 || animId === 0x9000;
	if (!oversizedHumanoid && (animId < 0x5000 || animId >= 0x7000 || animId === 0x6404)) {
		palette[0] = -1;
	}
	setPlt(svc.gs, button, getActorPaperDoll(svc, pc), palette, 0);
	if (palette[0] === -1 || oversizedHumanoid) return;
	const table = svc.gs.gameData.loadTable("pdolls", true);
	const size = table?.queryField(
		table.getRowIndex(hexString(animId)),
		table.getColumnIndex("SIZE"),
	);
	if (size) setupEquipment(svc, pc, button, size, palette);
}
