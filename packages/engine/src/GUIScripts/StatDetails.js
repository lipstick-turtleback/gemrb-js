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

import { damageRange } from "../core/CombatDetails.js";
import { COLOR_TYPE } from "../core/GUI/TextArea.js";
import { View, ViewFlags } from "../core/GUI/View.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Point, Region } from "../core/Region.js";
import { Color } from "../core/RGBAColor.js";
import { IE } from "../includes/ie_stats.js";
import { getPlayerStat, spriteFromPy } from "../plugins/GUIScript/GUIScript.js";
import { getACStyleBonus } from "./GUICommon.js";

/** Control ids in the order AC, HP, THAC0, damage; the first two values are upstream's labels. */
export const INVENTORY_DETAILS = {
	areas: [77, 78, 79, 80],
	thac0: 0x10000055,
	damage: 0x10000056,
	insets: { left: 3, tops: [5, 5, 8, 8] },
};
export const RECORD_DETAILS = {
	areas: [53, 54, 55, 56],
	thac0: 0x10000040,
	damage: 0x10000041,
	insets: { left: 7, tops: [5, 5, 5, 5] },
};

const INVSTATS = { name: "INVSTATS", x: 512, y: 44, w: 349, h: 376 };
/** AC, both hit points, THAC0, damage: the CHU centres them 4 px right of their emblems. */
const EMBLEM_LABELS = [0x10000038, 0x10000039, 0x1000003a, 0x10000055, 0x10000056];
const EMBLEM_SHIFT = -4;
const DETAILS_COLOR = new Color(215, 215, 215, 255);
const IE_INV_ITEM_IDENTIFIED = 1;

/** Put INVSTATS over the window's background, under all controls, and line the texts up with it. */
export function addInventoryStatsPicture(window, svc) {
	if (!svc.isEE || !window.getControl(INVENTORY_DETAILS.areas[0])) return;
	const sprite = spriteFromPy(svc, INVSTATS.name);
	if (!sprite) {
		Log(LogLevel.WARNING, "GUIINV", "Missing picture {} of the statistics boxes", INVSTATS.name);
		return;
	}
	const view = new View(new Region(INVSTATS.x, INVSTATS.y, INVSTATS.w, INVSTATS.h));
	view.setBackground(sprite);
	view.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	window.addSubviewInFrontOfView(view, null);
	for (const id of EMBLEM_LABELS) {
		const label = window.getControl(id);
		if (label) label.setFrameOrigin(new Point(label.frame.x + EMBLEM_SHIFT, label.frame.y));
	}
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
	const caption = (ref) => svc.getString(ref);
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
	// A dead character has no report (GUIScript.cpp:12103): its equipment is on the ground.
	if (!main.AC) return { thac0: "", damage: "", boxes: ["", hp, "", ""] };

	const { AC } = main;
	const ac = lines([
		// Worn armour is kept as a "deflection" from the natural 10 (FXOpcodes.cpp:1012–1015).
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

/** Fill the boxes and the THAC0 and damage labels of one window. */
export function updateStatDetails(window, pc, svc, ids) {
	if (!svc.isEE || !window.getControl(ids.areas[0])) return;
	const details = statDetails(pc, svc);
	const font = svc.getFont?.("NORMAL"); // UI.MENU: `text style "normal"`
	window.getControl(ids.thac0)?.setText(details.thac0);
	window.getControl(ids.damage)?.setText(details.damage);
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
 * Port deviation (rule 25; TEXTTOP-1): the Enhanced Editions author some text areas flush with
 * their painted frame, so the first line touched it. It starts 6 px lower.
 */
export function clearOfTop(area) {
	area?.setMargins?.({ ...area.getMargins(), top: 6 });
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
