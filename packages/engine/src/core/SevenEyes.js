// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: (rule 25; SEVENEYES-1) the spell Seven Eyes, one place for how an eye goes out.
//
// The older games have one effect for each eye, and GemRB clears the eye wherever one is used up
// (FXOpcodes.cpp:1425, :1880, :2200 …). The Enhanced Editions have a single effect (op 335) and say in
// 7EYES.2DA what each eye blocks. Upstream takes the eye from the field `special`, where the game keeps
// the group of the picture (always 0), so every eye was the Eye of the Mind, and none ever went out.

import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";

import { GUIColors } from "./DisplayMessage.js";
import { isLive } from "./EffectQueue.js";
import { SevenEyes } from "./GameData.js";

/** The effects of the older games, in the order of the rows of 7EYES.2DA (opcode_params.h:68–74). */
const EYE_EFFECTS = [
	"EyeOfTheMind",
	"EyeOfTheSword",
	"EyeOfTheMage",
	"EyeOfVenom",
	"EyeOfTheSpirit",
	"EyeOfFortitude",
	"EyeOfStone",
];
const DAMAGE_OPCODE = 12;
/** The columns before the blocked effects: the spell state and the message. */
const FIRST_BLOCKED = 2;

const idOf = (services, name) => services.resolveEffect({ name, opcode: -1 });

/** Does this cell of 7EYES.2DA name the effect? An opcode, `12*<damage type>`, or the spell it comes from. */
function blocks(cell, fx) {
	const damage = /^(\d+)\*(\w+)$/.exec(cell);
	if (damage) {
		if (Number(damage[1]) !== DAMAGE_OPCODE || fx.Opcode !== DAMAGE_OPCODE) return false;
		return (fx.Parameter2 & 0xffff0000) >>> 0 === Number(damage[2]) >>> 0;
	}
	if (/^\d+$/.test(cell)) return fx.Opcode === Number(cell);
	return Boolean(cell) && cell.toUpperCase() === String(fx.SourceRef ?? "").toUpperCase();
}

/** The live effects of op 335 on a creature. */
function liveEyes(target, services) {
	const opcode = idOf(services, "SevenEyes");
	if (opcode < 0) return [];
	return target.fxqueue.effects.filter((fx) => fx.Opcode === opcode && isLive(fx.TimingMode));
}

/** How many eyes of a group are still there: what the picture shows (op 336). */
export const eyesLeft = (target, group, services) =>
	liveEyes(target, services).filter((fx) => fx.IsVariable === group).length;

/** One eye has blocked something: its effect ends, and EffectQueue.cleanup takes the spell it granted. */
export function spendEye(target, eye) {
	const services = target.fxqueue.svc?.() ?? {};
	target.fxqueue.removeAllEffects({ name: EYE_EFFECTS[eye], opcode: -1 });
	target.spellbook?.removeSpell?.(SevenEyes[eye]);
	target.setBaseBit(IE.IE_EXTSTATE_ID, IE.EXTSTATE_EYE_MIND << eye, false);
	if (!services.resolveEffect) return;
	const spent = liveEyes(target, services).filter((fx) => fx.Parameter2 === eye);
	if (!spent.length) return;
	for (const fx of spent) fx.TimingMode = FX_DURATION.JUST_EXPIRED;
	const message = services.loadTable?.("7eyes", true)?.queryFieldAsStrRef(eye, 1);
	if (message !== undefined) services.displayStringName?.(message, GUIColors.WHITE, target);
}

/**
 * The spell of an eye goes with it, however it ends: blocked something, ran out, dispelled, or was cast
 * (SPIN107–113 remove their own eye with op 337). IESDP op 335: "as if through opcode #172".
 */
export function forgetEyes(owner, expired, services) {
	const opcode = idOf(services, "SevenEyes");
	if (opcode < 0) return;
	for (const fx of expired)
		if (fx.Opcode === opcode && fx.Parameter3) owner.spellbook.removeSpell(fx.Resource);
}

/** Does an eye of the target stop this effect, as 7EYES.2DA says? The eye is used up by it. */
export function eyeStops(target, fx, services) {
	const eyes = liveEyes(target, services);
	if (!eyes.length) return false;
	const table = services.loadTable?.("7eyes", true);
	if (!table) return false;
	for (let row = 0; row < table.getRowCount(); row++) {
		const state = Number(table.queryField(row, 0));
		if (!eyes.some((fx) => fx.Parameter1 === state)) continue;
		for (let col = FIRST_BLOCKED; col < table.getColumnCount(row); col++) {
			if (!blocks(table.queryField(row, col), fx)) continue;
			spendEye(target, row);
			return true;
		}
	}
	return false;
}
