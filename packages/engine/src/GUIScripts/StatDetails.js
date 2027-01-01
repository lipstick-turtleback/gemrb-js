// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: the statistics boxes of GUIINV.CHU and GUIREC.CHU (RECBOX-1)
/**
 * Owner directive, rule 25: the four statistics boxes of the BG2:EE
 * Inventory and Record windows. GUIINV.CHU and GUIREC.CHU declare them, and GemRB's scripts
 * (bg2/GUIINV.py, GUIREC.py) never fill them. The game's own UI.MENU names their contents, in this
 * order: `AC`, `HP`, `THAC0` and `damage`, each with a value and its `details`
 * (`INVENTORY` screen, "stat details begin"). It also lays the picture INVSTATS over that part of
 * the inventory. The CHU's areas begin right under the painted frames; `insets` puts every first
 * line 7 px below its frame and 10 px from its side (RECBOX-2).
 * How the executable words the details is not recorded in any file. The lines here
 * are the parts GemRB.GetCombatDetails reports, under captions of the game's own TLK.
 */

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { damageRange } from "../core/CombatDetails.js";
import { COLOR_TYPE } from "../core/GUI/TextArea.js";
import { View, ViewFlags } from "../core/GUI/View.js";
import { gameProfile, textRef } from "../games/index.js";
import { getPlayerStat, spriteFromPy } from "../plugins/GUIScript/GUIScript.js";
import { getACStyleBonus } from "./GUICommon.js";

/**
 * Control ids in the order AC, HP, THAC0, damage; the first two values are upstream's labels.
 * `holes` are the middles of the four painted emblems, measured in the drawn windows (EMBLEM-1).
 */
export const INVENTORY_DETAILS = {
	areas: [77, 78, 79, 80],
	ac: 0x10000038,
	hp: [0x10000039, 0x1000003a],
	thac0: 0x10000055,
	damage: 0x10000056,
	holes: { ac: [558, 91], hp: [556, 179.5], thac0: [556, 275], damage: [557, 366] },
	sink: 0,
	insets: { left: 3, tops: [5, 5, 8, 8] },
};
export const RECORD_DETAILS = {
	areas: [53, 54, 55, 56],
	ac: 0x10000028,
	hp: [0x10000029, 0x1000002a],
	thac0: 0x10000040,
	damage: 0x10000041,
	holes: { ac: [45, 428.5], hp: [45, 519.5], thac0: [557, 433], damage: [557.5, 524.5] },
	sink: 2, // the larger lettering of the page stands higher in its line
	insets: { left: 7, tops: [5, 5, 5, 5] },
};

const INVSTATS = { name: "INVSTATS", x: 512, y: 44, w: 349, h: 376 };
/** The two hit points stand this far apart, line to line. */
const HP_LINES = 17;
const DETAILS_COLOR = new Color(215, 215, 215, 255);
const IE_INV_ITEM_IDENTIFIED = 1;
const EXAMPLE_AC = 5;

/** Put INVSTATS over the window's background, under all controls, and line the texts up with it. */
export function addInventoryStatsPicture(window, svc) {
	if (!svc.isEE || !window.getControl(INVENTORY_DETAILS.areas[0])) return;
	// IWDINV-1: some backgrounds already contain all four emblems.
	if (gameProfile(svc).inventoryEmblems) return;
	const sprite = spriteFromPy(svc, INVSTATS.name);
	if (!sprite) {
		Log(LogLevel.WARNING, "GUIINV", "Missing picture {} of the statistics boxes", INVSTATS.name);
		return;
	}
	const view = new View(new Region(INVSTATS.x, INVSTATS.y, INVSTATS.w, INVSTATS.h));
	view.setBackground(sprite);
	view.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	window.addSubviewInFrontOfView(view, null);
}

/**
 * Port deviation (rule 25; EMBLEM-1): the CHU puts the numbers up to 4 px beside the middle of their
 * emblems, and the two hit points far apart. Every number goes to the middle of its own.
 */
export function centreEmblems(window, { ac, hp, thac0, damage, holes, sink }) {
	const put = (id, [x, y]) => {
		const label = window.getControl(id);
		if (!label) return;
		const { w, h } = label.frame;
		// digits stand half a pixel above the middle of their line
		label.setFrameOrigin(new Point(Math.round(x + 0.5 - w / 2), Math.round(y + sink + 1 - h / 2)));
	};
	put(ac, holes.ac);
	put(hp[0], [holes.hp[0], holes.hp[1] - HP_LINES / 2]);
	put(hp[1], [holes.hp[0], holes.hp[1] + HP_LINES / 2]);
	put(thac0, holes.thac0);
	put(damage, holes.damage);
}

const signed = (value) => (value > 0 ? `+${value}` : String(value));

function weaponName(pc, report, svc) {
	const slot = pc.inventory?.getSlotItem?.(report.Slot);
	const item = slot ? svc.gameData?.getItem?.(slot.ItemResRef) : null;
	const ref = item?.getItemName?.(Boolean(slot.Flags & IE_INV_ITEM_IDENTIFIED)) ?? -1;
	return (ref >= 0 && svc.getString(ref)) || svc.getString(10332); // To Hit
}

/** The four boxes: the text of the two values upstream lacks, and the lines of each box. */
export function statDetails(pc, svc) {
	// The text of IWD:EE has "miscellaneous" in small letters, among lines that begin with a capital.
	const caption = (ref) =>
		svc.getString(textRef(svc, ref)).replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
	const lines = (rows) =>
		rows
			.filter(([, value]) => value !== 0 && value !== undefined)
			.map(([label, value]) => `${label}: ${typeof value === "number" ? signed(value) : value}`)
			.join("\n");
	const main = svc.GetCombatDetails?.(pc, 0) ?? {};
	const stat = (id) => getPlayerStat(pc, id);

	const con = pc.Timers?.lastConBonus ?? 0;
	const maxHP = stat(IE.IE_MAXHITPOINTS);
	const baseHP = pc.getBase(IE.IE_MAXHITPOINTS) | 0;
	const hp = lines([
		[caption(17378), String(maxHP)], // Maximum Hit Points
		[caption(1178), con], // Constitution
		[caption(77517), maxHP - baseHP - con], // Miscellaneous
	]);
	// A dead character has no report (GUIScript.cpp:12123): its equipment is on the ground.
	if (!main.AC) return { thac0: "", damage: "", boxes: ["", hp, "", ""] };

	const { AC } = main;
	const ac = lines([
		// Worn armour is kept as a "deflection" from the natural 10 (FXOpcodes.cpp:1019–1022).
		[caption(12031), String(AC.Natural + AC.Armor + AC.Deflection)], // Armor (ARMORLINE-1)
		[caption(6347), AC.Shield],
		[caption(1151), AC.Dexterity],
		[caption(9466), getACStyleBonus(pc, svc.gameData, svc.GetCombatDetails)], // Weapon Proficiencies
		[caption(77517), AC.Generic + AC.Wisdom],
		[caption(11770), stat(IE.IE_ACCRUSHINGMOD)],
		[caption(11767), stat(IE.IE_ACMISSILEMOD)],
		[caption(11769), stat(IE.IE_ACPIERCINGMOD)],
		[caption(11768), stat(IE.IE_ACSLASHINGMOD)],
	]);

	const thac0 = [];
	const damage = [];
	const thac0Boxes = [];
	const damageBoxes = [];
	for (const hand of pc.isDualWielding?.() ? [0, 1] : [0]) {
		// the report shares the actor's to-hit record, so each hand is read before the next
		const report = svc.GetCombatDetails(pc, hand);
		if (!report.ToHitStats) continue; // logged by GetCombatDetails
		const hit = report.ToHitStats;
		const weapon = weaponName(pc, report, svc);
		thac0.push(hit.Total);
		thac0Boxes.push(
			lines([
				[caption(61932), String(hit.Base)], // Base THAC0
				[caption(1145), hit.Ability], // Strength
				[caption(8442), hit.Proficiency], // Proficiencies
				[weapon, hit.Weapon],
				[caption(12031), hit.Armor],
				[caption(6347), hit.Shield],
				[caption(77517), hit.Generic],
			]),
		);
		const range = damageRange(report);
		if (!range) continue;
		damage.push(range.min === range.max ? `${range.min}` : `${range.min}-${range.max}`);
		const dice = report.HitHeaderNumDice
			? `${report.HitHeaderNumDice}d${report.HitHeaderDiceSides}`
			: "0";
		const bonus = report.HitHeaderDiceBonus;
		damageBoxes.push(
			lines([
				[weapon, bonus ? `${dice}${signed(bonus)}` : dice],
				[caption(1145), report.WeaponStrBonus],
				[caption(8442), report.ProfDmgBon],
				[caption(77517), report.DamageBonus - bonus - report.ProfDmgBon],
			]),
		);
	}
	return {
		thac0: thac0.join("\n"),
		damage: damage.join("\n"),
		boxes: [ac, hp, thac0Boxes.join("\n\n"), damageBoxes.join("\n\n")],
	};
}

/**
 * Port addition (owner request; STATWHY-1): how each of the four numbers adds up and what it means,
 * for the hints of the emblems. A line "Miscellaneous" holds whatever the report does not name, so
 * the lines always add up to the number shown.
 */
export function statHints(pc, svc) {
	const caption = (ref) => svc.getString(textRef(svc, ref));
	const stat = (id) => getPlayerStat(pc, id);
	const adds = (total, rows) => {
		const other = total - rows.reduce((sum, [, value]) => sum + value, 0);
		return [...rows, [caption(77517), other]]
			.filter(([, value], i) => i === 0 || value !== 0)
			.map(([label, value], i) => `${i === 0 ? value : signed(value)}  ${label}`);
	};
	const maxHP = stat(IE.IE_MAXHITPOINTS);
	const hp = [
		`${caption(17184)}: ${stat(IE.IE_HITPOINTS)}`,
		`${caption(17378)}: ${maxHP}`,
		...adds(maxHP, [
			["from class and levels", pc.getBase(IE.IE_MAXHITPOINTS) | 0],
			[caption(1178), pc.Timers?.lastConBonus ?? 0], // Constitution
		]),
		"\nA character without hit points dies.",
	].join("\n");
	const main = svc.GetCombatDetails?.(pc, 0) ?? {};
	if (!main.AC) return { ac: caption(17183), hp, thac0: "", damage: "" }; // dead, as in statDetails

	const { AC } = main;
	const style = getACStyleBonus(pc, svc.gameData, svc.GetCombatDetails);
	const armorClass = stat(IE.IE_ARMORCLASS) + style;
	const ac = [
		`${caption(17183)}: ${armorClass}`,
		...adds(armorClass, [
			["without armor", AC.Natural],
			[caption(12031), AC.Armor + AC.Deflection], // Armor
			[caption(6347), AC.Shield],
			[caption(1151), AC.Dexterity],
			[caption(9466), style], // Weapon Proficiencies
		]),
		"\nLower is better: an enemy hits when a roll of 1 to 20 plus this number reaches its THAC0.",
	].join("\n");

	const thac0 = [];
	const damage = [];
	for (const hand of pc.isDualWielding?.() ? [0, 1] : [0]) {
		const report = svc.GetCombatDetails(pc, hand);
		if (!report.ToHitStats) continue; // logged by GetCombatDetails
		const hit = report.ToHitStats;
		const weapon = weaponName(pc, report, svc);
		const need = hit.Total - EXAMPLE_AC; // roll + AC >= THAC0 (TIEHITS-1); a 1 misses, a 20 hits
		let rolls = `${need} or more`;
		if (need <= 2) rolls = "anything but a 1";
		else if (need >= 20) rolls = "a 20";
		thac0.push(
			[
				`${caption(9457)}, ${weapon}: ${hit.Total}`,
				...adds(hit.Total, [
					["from class and level", hit.Base],
					[caption(1145), hit.Ability], // Strength
					[caption(8442), hit.Proficiency], // Proficiencies
					[weapon, hit.Weapon],
					[caption(12031), hit.Armor],
					[caption(6347), hit.Shield],
				]),
				`\nLower is better: to hit Armor Class ${EXAMPLE_AC} takes ${rolls} on a roll of 1 to 20.`,
			].join("\n"),
		);
		const range = damageRange(report);
		if (!range) continue;
		const dice = report.HitHeaderNumDice
			? `${report.HitHeaderNumDice}d${report.HitHeaderDiceSides}`
			: "0";
		const bonus = report.HitHeaderDiceBonus;
		const more = [
			[caption(1145), report.WeaponStrBonus],
			[caption(8442), report.ProfDmgBon],
			[caption(77517), report.DamageBonus - bonus - report.ProfDmgBon],
		].filter(([, value]) => value !== 0);
		damage.push(
			[
				`Damage, ${weapon}: ${range.min === range.max ? range.min : `${range.min}-${range.max}`}`,
				`${bonus ? `${dice}${signed(bonus)}` : dice}  ${weapon}`,
				...more.map(([label, value]) => `${signed(value)}  ${label}`),
				`\n${(range.min + range.max) / 2} on average for each hit.`,
			].join("\n"),
		);
	}
	return { ac, hp, thac0: thac0.join("\n\n"), damage: damage.join("\n\n") };
}

/** Fill the boxes, the THAC0 and damage labels of one window, and the hints of all four numbers. */
export function updateStatDetails(window, pc, svc, ids) {
	if (!svc.isEE || !window.getControl(ids.areas[0])) return;
	const details = statDetails(pc, svc);
	const font = svc.getFont?.("NORMAL"); // UI.MENU: `text style "normal"`
	window.getControl(ids.thac0)?.setText(details.thac0);
	window.getControl(ids.damage)?.setText(details.damage);
	const holes = ids === INVENTORY_DETAILS && gameProfile(svc).inventoryEmblems;
	centreEmblems(window, holes ? { ...ids, holes } : ids);
	const hints = statHints(pc, svc);
	for (const key of ["ac", "hp", "thac0", "damage"])
		for (const id of [ids[key]].flat()) {
			const label = window.getControl(id);
			// A label lets the mouse through (Label.cpp:20), so upstream's own hints here never show
			label?.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
			label?.setTooltip(hints[key]);
		}
	ids.areas.forEach((id, i) => {
		const area = window.getControl(id);
		if (font) for (const which of [0, 1]) area?.setFont?.(font, which);
		area?.setColor?.(DETAILS_COLOR, COLOR_TYPE.NORMAL);
		const { left, tops } = ids.insets;
		area?.setMargins?.({ ...area.getMargins(), left, top: tops[i] });
		area?.setText(details.boxes[i]);
	});
}

/**
 * Port deviation (rule 25; STOREPARCH-1): the shop's parchment for items and cures is authored with
 * the text area right up to the painted border, so a description ran along the metal frame.
 */
export function insetParchment(area) {
	area?.setMargins?.({ top: 12, right: 10, bottom: 6, left: 10 });
}

/** Centre the label `id` on the line of its neighbour `neighbour`; the CHUs miss by some pixels. */
export function levelLabels(window, id, neighbour) {
	const label = window.getControl(id);
	const to = window.getControl(neighbour);
	if (!label || !to) return;
	const y = to.frame.y + Math.trunc((to.frame.h - label.frame.h) / 2);
	label.setFrameOrigin(new Point(label.frame.x, y));
}
