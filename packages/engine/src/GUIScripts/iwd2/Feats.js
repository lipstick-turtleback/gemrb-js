// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Feats.py — the feat window (GUICG:55 in chargen, GUIREC:56 on a
// level-up). Ten or nine rows, five "star" buttons per row that show how many levels of the feat the
// character already has, and a point pool built from `featlvl` (per character level), `featclas` (per
// class) and, in chargen, the race's `FEATBONUS`.
//
// The seven `Check_*` functions at the bottom are upstream's custom requirement callbacks: the
// requirement tables name them in `A_STAT` and GemRB calls them back through
// `GemRB.CheckFeatCondition` (GUIScript.cpp:10235–10243 runs `Check_<cb>` in the Feats module), so the
// facade resolves them here by that exact name.
//
// Faithful quirk kept: `GetBaseValue` assigns `KitColumn` without declaring it global (:91), so it is a
// *local* and the module global stays 0 — which makes `OpenFeatsWindow`'s cleric-kit column adjustment
// (`:260–263`, guarded by `if KitColumn:`) dead code upstream. The port keeps both halves as they are.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { FEAT } from "../../includes/ie_feats.js";
import { actorOf, GTV, setBAM, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { deleteControl } from "../GUIClasses.js";
import { getClassRowName, getRaceRowName } from "../GUICommon.js";
import { placeOverPage } from "../GUICommonWindows.js";
import { positionCharGenWin } from "./CharOverview.js";
import { LEVELS, learnFeatInnates } from "./IDLUCommon.js";
import { setupSpellsWindow } from "./Spells.js";

/** MODAL_SHADOW_GRAY (GUIDefines.py) — the level-up mode's shadow (`:335`). */
const MODAL_SHADOW_GRAY = 1;

/** Feats.py:15–27 — the module globals. `KitColumn` is only ever read (`:260`), see the header. */
let featWindow = null;
let textAreaControl = null;
let doneButton = null;
let featTable = null;
let featReqTable = null;
let topIndex = 0;
let kitName = "";
let kitColumn = 0;
let raceColumn = 0;
let featsClassColumn = 0;
let pointsLeft = 0;
let charGen = 0;
let buttonCount = 0;
let luStat = 0;

const COLOR_WHITE = Object.freeze({ r: 255, g: 255, b: 255 });
const COLOR_YELLOW = Object.freeze({ r: 255, g: 255, b: 0 });
const COLOR_GREY = Object.freeze({ r: 150, g: 150, b: 150 });

/** The state the tests and the chain read (`Feats.py:15–27`). */
export function getFeatState() {
	return {
		window: featWindow,
		textArea: textAreaControl,
		doneButton,
		topIndex,
		kitName,
		kitColumn,
		raceColumn,
		featsClassColumn,
		pointsLeft,
		charGen,
		buttonCount,
		luStat,
	};
}

/** Drop the module state — a test seam and the window's own teardown. */
export function resetFeatState() {
	featWindow = null;
	textAreaControl = null;
	doneButton = null;
	featTable = null;
	featReqTable = null;
	topIndex = 0;
	kitName = "";
	kitColumn = 0;
	raceColumn = 0;
	featsClassColumn = 0;
	pointsLeft = 0;
	charGen = 0;
	buttonCount = 0;
	luStat = 0;
}

/** MultiLevelFeat (Feats.py:30–32) — how many times a feat can be taken (`featreq.MAX_LEVEL`). */
export function multiLevelFeat(feat) {
	return tableGetValue(featReqTable, feat, "MAX_LEVEL", GTV.INT); // :32
}

/**
 * Port deviation (rule 25; FEATREQ-1): what the texts of these feats ask for and upstream's featreq.2da gets
 * wrong. It gives the feats of the elements to wizards and sorcerers only, Armored Arcana not to
 * bards, Heretic's Bane not to druids and rangers, and Combat Casting to everybody. The levels for
 * "able to cast 4th level spells" are those at which each class gets its first one.
 */
const FOURTH_LEVEL_SPELLS = Object.freeze([
	[IE.IE_LEVELBARD, 11],
	[IE.IE_LEVELCLERIC, 7],
	[IE.IE_LEVELDRUID, 7],
	[IE.IE_LEVELPALADIN, 15],
	[IE.IE_LEVELRANGER, 15],
	[IE.IE_LEVELSORCERER, 8],
	[IE.IE_LEVEL2, 7], // wizard
]);
const ARCANE = Object.freeze(
	[IE.IE_LEVELBARD, IE.IE_LEVELSORCERER, IE.IE_LEVEL2].map((l) => [l, 1]),
);
const DIVINE = Object.freeze(
	[IE.IE_LEVELCLERIC, IE.IE_LEVELDRUID, IE.IE_LEVELPALADIN, IE.IE_LEVELRANGER].map((l) => [l, 1]),
);
const ELEMENTS = Object.freeze({ classes: FOURTH_LEVEL_SPELLS, stat: IE.IE_SPELLCRAFT, value: 10 });
const CASTER_FEATS = Object.freeze({
	AEGIS_OF_RIME: ELEMENTS,
	AQUA_MORTIS: ELEMENTS,
	SCION_OF_STORMS: ELEMENTS,
	SPIRIT_OF_FLAME: ELEMENTS,
	ARMORED_ARCANA: { classes: ARCANE },
	COMBAT_CASTING: { classes: [...ARCANE, ...DIVINE] },
	HERETICS_BANE: { classes: DIVINE, stat: IE.IE_TOHIT, value: 4 },
});

function isCasterFeatUsable(svc, pc, { classes, stat, value }) {
	if (stat && svc.GetPlayerStat(pc, stat) < value) return false;
	const gained = (id) => (luStat > 0 && id === luStat ? svc.GetVar("LevelDiff") || 0 : 0);
	return classes.some(([id, level]) => svc.GetPlayerStat(pc, id) + gained(id) >= level);
}

/**
 * IsFeatUsable (Feats.py:34–76) — the requirement check for one feat.
 *
 * `A_STAT` is either a stat id or, when `A_VALUE` is negative, the *name* of a custom callback
 * (`:38–43`); the other three pairs are always stats. The level-up mode feigns the level it is about
 * to grant: if one of the four stats is the class-advancement stat, its required value drops by
 * `LevelDiff` and is floored at zero (`:63–75`) — that is how "this feat needs level 5" passes while
 * the actor is still level 4.
 */
export function isFeatUsable(svc, feat) {
	const caster = Object.hasOwn(CASTER_FEATS, feat) ? CASTER_FEATS[feat] : null;
	if (caster) {
		const pc = charGen ? svc.GetVar("Slot") : (svc.GameGetSelectedPCSingle?.() ?? null);
		return isCasterFeatUsable(svc, pc, caster);
	}
	let aValue = tableGetValue(featReqTable, feat, "A_VALUE", GTV.INT); // :37
	const aStat =
		aValue < 0
			? tableGetValue(featReqTable, feat, "A_STAT", GTV.STR) // :40 — the callback name
			: tableGetValue(featReqTable, feat, "A_STAT", GTV.STAT, null, svc); // :43 — a stat id
	const bStat = tableGetValue(featReqTable, feat, "B_STAT", GTV.STAT, null, svc);
	const cStat = tableGetValue(featReqTable, feat, "C_STAT", GTV.STAT, null, svc);
	const dStat = tableGetValue(featReqTable, feat, "D_STAT", GTV.STAT, null, svc);
	let bValue = tableGetValue(featReqTable, feat, "B_VALUE", GTV.INT);
	let cValue = tableGetValue(featReqTable, feat, "C_VALUE", GTV.INT);
	let dValue = tableGetValue(featReqTable, feat, "D_VALUE", GTV.INT);
	const aOp = tableGetValue(featReqTable, feat, "A_OP", GTV.INT);
	const bOp = tableGetValue(featReqTable, feat, "B_OP", GTV.INT);
	const cOp = tableGetValue(featReqTable, feat, "C_OP", GTV.INT);
	const dOp = tableGetValue(featReqTable, feat, "D_OP", GTV.INT);

	const slot = charGen
		? svc.GetVar("Slot") // :56 — a global id
		: (svc.GameGetSelectedPCSingle?.() ?? null); // :58

	// :60–73 — feign the level increase
	if (luStat > 0) {
		const stats = [aStat, bStat, cStat, dStat];
		const vals = [aValue, bValue, cValue, dValue];
		for (let i = 0; i < stats.length; i++) {
			if (stats[i] === luStat) {
				vals[i] -= svc.GetVar("LevelDiff") || 0;
				vals[i] = Math.max(0, vals[i]);
				// :69–72 — the Python copies the four values back into the scalars because its list
				// aliasing would not do it; the port writes them back the same way
				[aValue, bValue, cValue, dValue] = vals;
				break;
			}
		}
	}

	return svc.CheckFeatCondition(
		slot,
		aStat,
		aValue,
		bStat,
		bValue,
		cStat,
		cValue,
		dStat,
		dValue,
		aOp,
		bOp,
		cOp,
		dOp,
	); // :75
}

/**
 * GetBaseValue (Feats.py:79–101) — the feat levels the character was *given* (class, race or kit).
 *
 * Chargen takes the larger of the class column and the race column, then the kit's column if the kit
 * has one (`:84–100`). A level-up asks `HasFeat`, which answers the count (`:93`). The bonuses are not
 * cumulative — the maximum wins.
 */
export function getBaseValue(svc, feat) {
	let val = 0;
	if (charGen) {
		const val1 = tableGetValue(featTable, feat, featsClassColumn, GTV.INT); // :84
		const val2 = tableGetValue(featTable, feat, raceColumn, GTV.INT); // :85
		val = val2 < val1 ? val1 : val2; // :86–89
	} else {
		const pc = svc.GameGetSelectedPCSingle?.() ?? null; // :91
		val = pc ? svc.HasFeat(pc, feat) : 0; // :92 — actually returns the count
	}

	// :95–101 — only cleric kits carry feat bonuses, so the column names are shortened
	kitName = kitName.replace("CLERIC_", "C_");
	// :97 — upstream assigns a LOCAL `KitColumn` here (no `global`), so the module global stays 0;
	// the port mirrors that by keeping this local and never touching `kitColumn`
	const kitCol = featTable?.getColumnIndex?.(kitName) ?? -1;
	if (kitCol >= 0) {
		const val3 = tableGetValue(featTable, feat, kitCol, GTV.INT);
		if (val3 > val) val = val3;
	}

	return val;
}

/**
 * RedrawFeats (Feats.py:105–180) — paint the pool label, the ten rows and their five stars.
 *
 * Three states per row: no levels yet (the minus is dead and the plus depends on `IsFeatUsable`),
 * some levels (the plus reopens only while `MAX_LEVEL` allows another and the requirements still hold,
 * and the minus reopens only above the granted base), and an empty pool, which shuts every plus. The
 * stars are counted backwards because the controls run right-to-left while the BAMs are filled
 * left-to-right (`:158–179`).
 */
export function redrawFeats(svc) {
	const window = featWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/Feats", "RedrawFeats: the window is gone");
		return;
	}

	// :108–116 — Done opens exactly when the pool is empty
	const sumLabel = window.getControl(0x1000000c);
	if (pointsLeft === 0) {
		svc.Button_SetState?.(doneButton, ButtonState.ENABLED);
		svc.Control_SetColor?.(sumLabel, COLOR_WHITE);
	} else {
		svc.Button_SetState?.(doneButton, ButtonState.DISABLED);
		svc.Control_SetColor?.(sumLabel, COLOR_YELLOW);
	}
	svc.Control_SetText?.(sumLabel, String(pointsLeft));

	for (let i = 0; i < buttonCount; i++) {
		const pos = topIndex + i; // :119
		const featNameRef = tableGetValue(featTable, pos, 1); // :120 — a strref
		const label = window.getControl(0x10000001 + i); // :121
		svc.Control_SetText?.(label, featNameRef); // :122

		const featName = featTable.getRowName(pos); // :124 — the row name
		const featValue = svc.GetVar(`Feat ${pos}`) ?? 0; // :125

		const plus = window.getControl(i * 2 + 14); // :127
		const minus = window.getControl(i * 2 + 15); // :128
		if (featValue === 0) {
			// :129–137 — nothing taken yet: the minus is dead, the plus asks the requirements
			svc.Button_SetState?.(minus, ButtonState.DISABLED);
			if (isFeatUsable(svc, featName)) {
				svc.Button_SetState?.(plus, ButtonState.ENABLED);
				svc.Control_SetColor?.(label, COLOR_WHITE);
			} else {
				svc.Button_SetState?.(plus, ButtonState.DISABLED);
				svc.Control_SetColor?.(label, COLOR_GREY);
			}
		} else {
			// :138–150 — some levels: the plus reopens only while MAX_LEVEL allows and the
			// requirements still hold, the minus only above the granted base
			svc.Button_SetState?.(plus, ButtonState.DISABLED);
			svc.Control_SetColor?.(label, COLOR_GREY);
			if (multiLevelFeat(featName) > featValue && isFeatUsable(svc, featName)) {
				svc.Button_SetState?.(plus, ButtonState.ENABLED);
				svc.Control_SetColor?.(label, COLOR_WHITE);
			}

			const baseValue = svc.GetVar(`BaseFeatValue ${pos}`) ?? 0; // :146
			if (featValue > baseValue)
				svc.Button_SetState?.(minus, ButtonState.ENABLED); // :147–148
			else svc.Button_SetState?.(minus, ButtonState.DISABLED); // :149–150
		}

		// :152–154 — an empty pool shuts every plus, whatever the row says
		if (pointsLeft === 0) {
			svc.Button_SetState?.(plus, ButtonState.DISABLED);
			svc.Control_SetColor?.(label, COLOR_GREY);
		}

		// :156–179 — the five stars
		const levels = tableGetValue(featReqTable, featName, "MAX_LEVEL", GTV.INT); // :156
		let featValueCounter = featValue; // :157
		for (let j = 4; j >= 0; j--) {
			const star = window.getControl(i * 5 + j + 36); // :161
			if (5 - j - 1 < levels) {
				svc.Button_SetState?.(star, ButtonState.LOCKED); // :166
				if (featValueCounter > 0) {
					// :167–169 — the full star: a level of this feat has been taken
					setBAM(svc, star, "GUIPFC", 0, 0); // :167 — SetBAM("GUIPFC", 0, 0, -1)
					featValueCounter -= 1;
				} else {
					// :172–174 — the empty star
					setBAM(svc, star, "GUIPFC", 0, 1); // :173
				}
				svc.View_SetFlags?.(star, ButtonFlags.PICTURE, BitOp.OR); // :168, :174
			} else {
				// :175–179 — no star at all
				svc.Button_SetState?.(star, ButtonState.DISABLED);
				svc.View_SetFlags?.(star, ButtonFlags.NO_IMAGE, BitOp.OR);
				svc.View_SetFlags?.(star, ButtonFlags.PICTURE, BitOp.NAND);
			}
		}
	}
}

/** ScrollBarPress (Feats.py:182–187) — adopt the dictionary's top index and repaint. */
export function scrollBarPress(svc) {
	topIndex = svc.GetVar("TopIndex") ?? 0; // :185
	redrawFeats(svc); // :186
}

/** OnLoad (Feats.py:189–190) — the chargen hook. */
export function onLoad(svc) {
	openFeatsWindow(svc, 1);
}

/**
 * OpenFeatsWindow (Feats.py:192–338) — build the window and its pool.
 *
 * The column arithmetic is the subtle half: `classes.2da`'s `CLASS` column names the base class of a
 * kit (`:243–252`), `feats.2da` is transposed with the same ordering (`+ 3` for its three intro
 * columns), and the race's feat bonus column comes from `SKILL_COLUMN` in `racetext`. A monk that
 * crosses level 9 gets `FEAT_IMPROVED_EVASION` for free, detected through the `BAATMKU` to-hit table
 * so kits are covered (`:224–229`) — upstream's way of avoiding a feat-granting opcode.
 */
export function openFeatsWindow(svc, chargen = 0) {
	charGen = chargen; // :198

	let pc;
	let level;
	let levelDiff;
	let raceName;
	let classIndex;
	if (chargen) {
		pc = svc.GetVar("Slot"); // :201 — a global id
		// :202 — the slot's *global id* upstream; GetRaceRowName is a port helper taking the actor
		const actor = actorOf(svc, pc);
		if (!actor) Log(LogLevel.ERROR, "iwd2/Feats", "OpenFeatsWindow: no actor for slot {}", pc);
		raceName = actor ? getRaceRowName(actor, svc.GetVar("Race"), getCommonTables()) : null;
		classIndex = (svc.GetVar("Class") ?? 0) - 1; // :203
		level = levelDiff = 1; // :204
		buttonCount = 10; // :205
		luStat = 0; // :206
	} else {
		pc = svc.GameGetSelectedPCSingle?.() ?? null; // :208
		raceName = getRaceRowName(pc, -1, getCommonTables(), true, svc); // :209
		// :212 — the kit's row if there is one, otherwise the class
		classIndex = svc.GetVar("LUClass") || 0;
		const kitId = svc.GetVar("LUKit") || 0; // :213
		luStat = LEVELS[classIndex] ?? 0; // :215 — the class-advancement stat (faking the level-up)
		if (kitId !== 0) {
			const kitIndex = getCommonTables()?.ClassText?.findTableValue?.("CLASSID", kitId) ?? -1; // :217
			if (kitIndex < 0) {
				// upstream would carry None into the table reads below
				Log(LogLevel.ERROR, "iwd2/Feats", "OpenFeatsWindow: no class row for kit {}", kitId);
			} else {
				classIndex = kitIndex;
			}
		}
		level = svc.GetPlayerStat(pc, IE.IE_CLASSLEVELSUM) + 1; // :219
		levelDiff = svc.GetVar("LevelDiff") || 0; // :220
		buttonCount = 9; // :221
		// :222–227 — the monk's free improved evasion when this level-up crosses 9
		const classes = getCommonTables()?.Classes;
		const monkName = classes?.getRowName(classIndex) ?? null;
		if (tableGetValue(classes, monkName, "TOHIT") === "BAATMKU") {
			if (level <= 9 && level + levelDiff >= 9) svc.SetFeat(pc, FEAT.FEAT_IMPROVED_EVASION, 1);
		}
	}

	// :229 — "could use column ID as well, but they tend to change"
	raceColumn = tableGetValue(getCommonTables()?.RaceData, raceName, "SKILL_COLUMN", GTV.INT); //

	const classes = getCommonTables()?.Classes;
	kitName = getClassRowName(classIndex, "index", getCommonTables()) ?? ""; // :232
	const className = kitName;
	let classColumn = tableGetValue(classes, className, "CLASS", GTV.INT) - 1; // :234
	if (classColumn < 0) {
		classColumn = classIndex; // :235–236 — it was already a base class
		featsClassColumn = classIndex + 3; // :238 — feats.2da is transposed, same ordering
	} else {
		featsClassColumn = classColumn + 3; // :240
	}

	featTable = svc.LoadTable("feats"); // :242
	featReqTable = svc.LoadTable("featreq"); // :244
	if (!featTable || !featReqTable) {
		Log(
			LogLevel.ERROR,
			"iwd2/Feats",
			"OpenFeatsWindow: {} is missing",
			!featTable ? "feats" : "featreq",
		);
		return null;
	}
	const rowCount = featTable.getRowCount(); // :243

	for (let i = 0; i < rowCount; i++) {
		const featBase = getBaseValue(svc, i); // :247
		svc.SetVar(`Feat ${i}`, featBase); // :248
		svc.SetVar(`BaseFeatValue ${i}`, featBase); // :249
		// :250–252 — chargen nullifies every feat, in case the player went back
		if (chargen) svc.SetFeat(pc, i, 0);
	}

	const featLevelTable = svc.LoadTable("featlvl"); // :254
	const featClassTable = svc.LoadTable("featclas"); // :255
	if (!featLevelTable || !featClassTable) {
		Log(
			LogLevel.ERROR,
			"iwd2/Feats",
			"OpenFeatsWindow: {} is missing",
			!featLevelTable ? "featlvl" : "featclas",
		);
		return null;
	}

	// :262 — this one exists only for clerics (and, see the header, is dead upstream)
	if (
		tableGetValue(classes, className, "CLASS", GTV.INT) ===
		tableGetValue(getCommonTables()?.ClassText, "CLERIC", "CLASSID", GTV.INT)
	) {
		if (kitColumn) kitColumn = 3 + kitColumn + 11; // :263–265
	}

	// :267–270 — one level at a time
	pointsLeft = 0;
	for (let i = 0; i < levelDiff; i++) {
		pointsLeft += tableGetValue(featLevelTable, String(level + i), "FEATS", GTV.INT); // :269
		pointsLeft += tableGetValue(featClassTable, level - 1 + i, classColumn, GTV.INT); // :270
	}

	if (chargen)
		pointsLeft += tableGetValue(getCommonTables()?.RaceData, raceName, "FEATBONUS", GTV.INT); // :275

	// :278–280 — a pool of zero skips the window entirely, and does not save
	if (pointsLeft === 0) {
		nextPress(svc, 0);
		return null;
	}
	svc.SetToken("number", String(pointsLeft)); // :281

	if (chargen) {
		featWindow = svc.LoadWindow?.(55, "GUICG") ?? null; // :284
		if (featWindow) positionCharGenWin(featWindow); // :285
	} else {
		featWindow = svc.LoadWindow?.(56, "GUIREC") ?? null; // :287
		placeOverPage(featWindow, svc);
	}
	const window = featWindow;
	if (!window) {
		Log(
			LogLevel.ERROR,
			"iwd2/Feats",
			"OpenFeatsWindow: the {} window is missing",
			chargen ? "GUICG:55" : "GUIREC:56",
		);
		return null;
	}

	for (let i = 0; i < buttonCount; i++) {
		// :289–306 — a row button, its plus/minus pair, and the five stars (blanked here)
		const row = window.getControl(i + 93);
		svc.Control_SetVarAssoc?.(row, "Feat", i); // :291
		svc.Control_SetAction?.(row, () => justPress(svc)); // :292

		const plus = window.getControl(i * 2 + 14);
		svc.Control_SetVarAssoc?.(plus, "Feat", i); // :295
		svc.Control_SetAction?.(plus, () => leftPress(svc)); // :296
		plus?.setActionInterval?.(200); // :297

		const minus = window.getControl(i * 2 + 15);
		svc.Control_SetVarAssoc?.(minus, "Feat", i); // :300
		svc.Control_SetAction?.(minus, () => rightPress(svc)); // :301
		minus?.setActionInterval?.(200); // :302

		for (let j = 0; j < 5; j++) {
			const star = window.getControl(i * 5 + j + 36); // :304
			svc.Button_SetState?.(star, ButtonState.DISABLED); // :305
			svc.View_SetFlags?.(star, ButtonFlags.NO_IMAGE, BitOp.OR); // :306
		}
	}

	if (chargen) {
		const backButton = window.getControl(105); // :309
		svc.Control_SetText?.(backButton, 15416);
		backButton?.makeEscape?.();
		svc.Control_SetAction?.(backButton, () => backPress(svc)); // :312
	} else {
		deleteControl(window, 105, "iwd2/Feats"); // :314
	}

	doneButton = window.getControl(0); // :316
	svc.Control_SetText?.(doneButton, 36789);
	doneButton?.makeDefault?.();

	textAreaControl = window.getControl(92); // :320
	svc.Control_SetText?.(textAreaControl, 36476); // :321

	// :323–329 — the scrollbar owns TopIndex, is the event proxy, and clamps to the row count
	const scrollBar = window.getControl(104); // :323
	svc.Control_SetAction?.(scrollBar, () => scrollBarPress(svc), ControlAction.ValueChange); // :324
	topIndex = 0; // :326
	svc.SetVar("TopIndex", 0); // :327
	svc.Control_SetVarAssoc?.(scrollBar, "TopIndex", 0, 0, Math.max(0, rowCount - buttonCount)); // :328, LASTROW-1
	window.setEventProxy?.(scrollBar); // :329

	svc.Control_SetAction?.(doneButton, () => nextPress(svc)); // :331
	redrawFeats(svc); // :332

	if (!chargen)
		svc.Window_ShowModal?.(window, MODAL_SHADOW_GRAY); // :334–337
	else window.focus?.();

	return window;
}

/** JustPress (Feats.py:340–343) — show the feature's description. */
export function justPress(svc) {
	const pos = (svc.GetVar("Feat") ?? 0) + topIndex; // :341
	svc.Control_SetText?.(textAreaControl, tableGetValue(featTable, pos, 2)); // :342
}

/** RightPress (Feats.py:345–358) — give a feat level back, refunding a point. */
export function rightPress(svc) {
	const pos = (svc.GetVar("Feat") ?? 0) + topIndex; // :348
	svc.Control_SetText?.(textAreaControl, tableGetValue(featTable, pos, 2)); // :350
	const actPoint = svc.GetVar(`Feat ${pos}`) ?? 0; // :351
	const baseValue = svc.GetVar(`BaseFeatValue ${pos}`) ?? 0; // :352
	if (actPoint <= 0 || actPoint <= baseValue) return; // :353–354

	svc.SetVar(`Feat ${pos}`, actPoint - 1); // :355
	pointsLeft = pointsLeft + 1; // :356
	redrawFeats(svc); // :357
}

/** LeftPress (Feats.py:360–372) — take a feat level, spending a point. */
export function leftPress(svc) {
	const pos = (svc.GetVar("Feat") ?? 0) + topIndex; // :363
	svc.Control_SetText?.(textAreaControl, tableGetValue(featTable, pos, 2)); // :365
	if (pointsLeft < 1) return; // :366–367
	const actPoint = svc.GetVar(`Feat ${pos}`) ?? 0; // :368
	svc.SetVar(`Feat ${pos}`, actPoint + 1); // :369
	pointsLeft = pointsLeft - 1; // :370
	redrawFeats(svc); // :371
}

/** BackPress (Feats.py:374–381) — chargen only: close, zero the picks, back to the skills page. */
export function backPress(svc) {
	if (featWindow) featWindow.close?.(); // :375–376
	const rows = featTable?.getRowCount?.() ?? 0;
	for (let i = 0; i < rows; i++) svc.SetVar(`Feat ${i}`, 0); // :378–379
	svc.SetNextScript("Skills"); // :380
}

/**
 * NextPress (Feats.py:383–415) — write the picks, then continue.
 *
 * Chargen goes on to the spells page. A level-up first pays out Toughness (feat 69, three hit points
 * per extra level — hardcoded upstream because hit points are tricky, `:401–406`), then hands the feat
 * spells to `IDLUCommon.LearnFeatInnates` with `setup = 2` so that function leaves the area-entry half
 * to the game, then opens the spells step (`:412–413`, `iwd2/Spells.py` — a dispatcher that goes
 * straight on to the record sheet when there is nothing to pick).
 */
export function nextPress(svc, save = 1) {
	if (featWindow) featWindow.close?.(); // :384–385

	if (save) {
		// :387–395 — resave the feats
		const featCount = featReqTable?.getRowCount?.() ?? 0; // :389
		const pc = charGen ? svc.GetVar("Slot") : (svc.GameGetSelectedPCSingle?.() ?? null); // :390–393
		for (let i = 0; i < featCount; i++) {
			svc.SetFeat(pc, i, svc.GetVar(`Feat ${i}`) ?? 0); // :395
		}
	}

	if (charGen) {
		svc.SetNextScript("Spells"); // :397–398
		return;
	}

	// :401–406 — Toughness first, because hit points are tricky
	const toughnessDiff = (svc.GetVar("Feat 69") ?? 0) - (svc.GetVar("BaseFeatValue 69") ?? 0);
	const pc = svc.GameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.ERROR, "iwd2/Feats", "NextPress: no selected PC");
		return;
	}
	if (toughnessDiff > 0) {
		svc.SetPlayerStat(
			pc,
			IE.IE_MAXHITPOINTS,
			svc.GetPlayerStat(pc, IE.IE_MAXHITPOINTS, 1) + toughnessDiff * 3,
			0,
		); // :404
		svc.SetPlayerStat(
			pc,
			IE.IE_HITPOINTS,
			svc.GetPlayerStat(pc, IE.IE_HITPOINTS, 1) + toughnessDiff * 3,
			0,
		); // :405
	}

	// :408–409 — "for chargen we do it at the last phase instead", so setup = 2 here
	learnFeatInnates(svc, pc, pc, 2);

	// :412–413 — open the next level-up window, iwd2/Spells.py's spell step
	setupSpellsWindow(svc, 0);
}

/* ------------------------------------------------ upstream's custom callbacks */
// GemRB.CheckFeatCondition resolves `Check_<name>` in this module (GUIScript.cpp:10235–10243): the
// parameters are `pl` followed by p[3..12], so the three stat pairs are B/C/D — upstream's own
// parameter names say a/b/c but `A_STAT` holds the callback *name*, not a stat. The facade comes
// first because every ported GUI-script function takes it (the boot proxy supplies it, standing in
// for Python's module-global `GemRB`).

/** Check_AnyOfThree (Feats.py:417–423) — any of the three stats equal to its value. */
export function Check_AnyOfThree(svc, pl, ass, a, bs, b, cs, c, ..._garbage) {
	if (svc.GetPlayerStat(pl, ass) === a) return true;
	if (svc.GetPlayerStat(pl, bs) === b) return true;
	if (svc.GetPlayerStat(pl, cs) === c) return true;
	return false;
}

/** Check_AnyOfThreeGE (Feats.py:425–430) — any of the three at least its value. */
export function Check_AnyOfThreeGE(svc, pl, ass, a, bs, b, cs, c, ..._garbage) {
	if (svc.GetPlayerStat(pl, ass) >= a) return true;
	if (svc.GetPlayerStat(pl, bs) >= b) return true;
	if (svc.GetPlayerStat(pl, cs) >= c) return true;
	return false;
}

/** Check_AllOfThreeGE (Feats.py:432–437) — all three at least their values. */
export function Check_AllOfThreeGE(svc, pl, ass, a, bs, b, cs, c, ..._garbage) {
	if (svc.GetPlayerStat(pl, ass) < a) return false;
	if (svc.GetPlayerStat(pl, bs) < b) return false;
	if (svc.GetPlayerStat(pl, cs) < c) return false;
	return true;
}

/**
 * Check_IsCaster (Feats.py:439–452) — any spellcasting class level.
 *
 * Paladins and rangers count even before they get spells (`:440–441`); `IE_LEVEL2` is the mage's
 * class level on PST, where the stat id differs (`:442`).
 */
export function Check_IsCaster(svc, pl, ..._garbage) {
	const possibleCasters = [
		IE.IE_LEVEL2,
		IE.IE_LEVELCLERIC,
		IE.IE_LEVELDRUID,
		IE.IE_LEVELSORCERER,
		IE.IE_LEVELPALADIN,
		IE.IE_LEVELRANGER,
		IE.IE_LEVELBARD,
	];
	for (const stat of possibleCasters) {
		if (svc.GetPlayerStat(pl, stat) >= 1) return true; // :446–448
	}
	return false;
}

/**
 * Check_MaximizedAttacks (Feats.py:454–466) — Weapon Specialisation in two weapon types.
 *
 * The stat check comes first, then the count of proficiencies at exactly 3 (`:461–463`).
 */
export function Check_MaximizedAttacks(svc, pl, a, ass, ..._garbage) {
	if (svc.GetPlayerStat(pl, ass) < a) return false; // :455
	const proficiencies = [
		IE.IE_FEAT_BASTARDSWORD,
		IE.IE_FEAT_AXE,
		IE.IE_FEAT_BOW,
		IE.IE_FEAT_FLAIL,
		IE.IE_FEAT_GREAT_SWORD,
		IE.IE_FEAT_HAMMER,
		IE.IE_FEAT_LARGE_SWORD,
		IE.IE_FEAT_POLEARM,
	]; // :457–458
	let specializationCount = 0;
	for (const proficiency of proficiencies) {
		if (svc.GetPlayerStat(pl, proficiency) === 3) specializationCount += 1; // :461–463
	}
	return specializationCount >= 2; // :465
}

/**
 * Check_Cleave (Feats.py:468–482) — two levels of one feat.
 *
 * Level 1 (nothing taken yet) needs STR 13 and Power Attack, which may already be learned or may be
 * selected in *this* window (`Feat 47`); level 2 (Great Cleave) needs a base THAC0 of 4. "Cleave has
 * been taken" is `IE_FEAT_CLEAVE` as a base stat, or `Feat 8` being non-zero (`:471–473`).
 */
export function Check_Cleave(svc, pl, ..._garbage) {
	const cleave = svc.GetPlayerStat(pl, IE.IE_FEAT_CLEAVE, 1); // :469
	const selectedCleave = svc.GetVar("Feat 8"); // :471
	if (cleave === 0 && !selectedCleave) {
		// :474–480 — level 1
		if (svc.GetPlayerStat(pl, IE.IE_STR, 1) < 13) return false;
		const learned = svc.HasFeat(pl, FEAT.FEAT_POWER_ATTACK);
		const selected = svc.GetVar("Feat 47");
		return Boolean(learned || selected);
	}
	// :481–482 — level 2
	return svc.GetPlayerStat(pl, IE.IE_TOHIT, 1) >= 4;
}
