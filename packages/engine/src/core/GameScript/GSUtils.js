// SPDX-License-Identifier: GPL-2.0-or-later
// Object matching helpers from GemRB core/GameScript/GSUtils.cpp.

import { IE } from "../../includes/ie_stats.js";
import { squaredDistance } from "../Core.js";

export const GroupType = Object.freeze({ Enemy: 0, PC: 1, Neutral: 2 }); // Matching.h:24–28

/** IsInObjectRect (GSUtils.cpp:1684–1708). */
export function isInObjectRect(pos, rect, hasAdditionalRect, third) {
	if (!hasAdditionalRect || !rect || rect.x < 0 || rect.y < 0 || rect.w <= 0) return true;
	if (third && !rect.origin.isZero()) return false;
	if (rect.h <= 0) return squaredDistance(pos, rect.origin) <= Math.imul(rect.w, rect.w) >>> 0;
	return rect.pointInside(pos);
}

/** GetGroup (GSUtils.cpp:1920–1929). */
export function getGroup(actor) {
	const allegiance = actor.getStat(IE.IE_EA);
	if (allegiance <= IE.EA_GOODCUTOFF) return GroupType.PC;
	if (allegiance >= IE.EA_EVILCUTOFF) return GroupType.Enemy;
	return GroupType.Neutral;
}
