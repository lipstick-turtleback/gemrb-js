// SPDX-License-Identifier: GPL-2.0-or-later
// Object matching helpers from GemRB core/GameScript/GSUtils.cpp.

import { IE } from "../../includes/ie_stats.js";
import { squaredDistance } from "../Core.js";
import { DiffMode } from "../ie_types.js";
import { Point, Region } from "../Region.js";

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

/**
 * DiffCore (GSUtils.cpp:1890–1917) — the comparison/binary-mode switch the
 * Difficulty/Range/CheckStat-style triggers use. The default arm is LESS_OR_EQUALS
 * (DiffMode 0), matching upstream's `default: //less or equals`.
 */
export function diffCore(a, b, mode) {
	switch (mode) {
		case DiffMode.LESS_THAN:
			return a < b;
		case DiffMode.EQUALS:
			return a === b;
		case DiffMode.GREATER_THAN:
			return a > b;
		case DiffMode.GREATER_OR_EQUALS:
			return a >= b;
		case DiffMode.NOT_EQUALS:
			return a !== b;
		case DiffMode.BINARY_LESS_OR_EQUALS:
			return (a & b) === a;
		case DiffMode.BINARY_MORE:
			return (a & b) !== a;
		case DiffMode.BINARY_MORE_OR_EQUALS:
			return (a & b) === b;
		case DiffMode.BINARY_LESS:
			return (a & b) !== b;
		case DiffMode.BINARY_INTERSECT:
			return Boolean(a & b);
		case DiffMode.BINARY_NOT_INTERSECT:
			return !(a & b);
		default: // LESS_OR_EQUALS
			return a <= b;
	}
}

/** ParamCopyNoOverride (GSUtils.cpp:1737–1751). A new action starts with zero flags. */
export function paramCopyNoOverride(action) {
	const {
		actionID,
		int0Parameter,
		int1Parameter,
		int2Parameter,
		pointParameter,
		string0Parameter,
		string1Parameter,
	} = action;
	const objects = [
		null,
		...action.objects.slice(1).map(
			(object) =>
				object && {
					...object,
					objectFields: [...object.objectFields],
					objectFilters: [...object.objectFilters],
					objectRect: new Region(object.objectRect),
				},
		),
	];
	return {
		actionID,
		int0Parameter,
		int1Parameter,
		int2Parameter,
		pointParameter: new Point(pointParameter.x, pointParameter.y),
		string0Parameter,
		string1Parameter,
		objects,
		flags: 0,
	};
}
