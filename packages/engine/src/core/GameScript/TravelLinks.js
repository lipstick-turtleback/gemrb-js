// SPDX-License-Identifier: GPL-2.0-or-later

import { ScriptableType } from "../Core.js";
import { GFFlags } from "../globals.js";
import { RESREF_SIZE } from "../ie_types.js";
import { Point } from "../Region.js";
import { moveBetweenAreasCore } from "./GSUtils.js";
import { AF_BLOCKING } from "./ScriptFlags.js";

const asActor = (sender) => (sender?.Type === ScriptableType.ST_ACTOR ? sender : null);
const resref = (value = "") => value.slice(0, RESREF_SIZE).toLowerCase();
const getGame = (sender, runtime) => runtime.variables?.game ?? sender.services.game;

/** CreateMovementEffect (GSUtils.cpp:1365–1379). Effect creation is injected pending MoveToArea. */
function moveActor(game, actor, area, point, face) {
	if (!actor.persistent() && actor.AreaName.toLowerCase() !== area) {
		if (game.svc().hasFeature(GFFlags.RULES_3ED) && game.services.saveAsOriginal && !actor.InParty)
			return false;
		if (game.services.createMovementEffect?.(actor, area, point, face)) return false;
	}
	return moveBetweenAreasCore(game, actor, area, point, face, true);
}

/** LeaveAreaLUA / ForceLeaveAreaLUA (Actions.cpp:3194–3235). */
function leaveArea(actor, action, game) {
	const area = resref(action.string0Parameter);
	const loadingArt = resref(action.string1Parameter);
	if (loadingArt) game.loadMos = loadingArt;
	if (
		moveActor(game, actor, area, action.pointParameter, action.int0Parameter) &&
		actor === game.getPC(0)
	)
		game.moveFamiliars(area, action.pointParameter, action.int0Parameter);
}

const leaveSender = (sender, action, runtime) => {
	const actor = asActor(sender);
	const game = getGame(sender, runtime);
	if (actor && game) leaveArea(actor, action, game);
};

/** GetEntryPoint (GSUtils.cpp:2005–2016), including sscanf's partial conversion. */
function getEntryPoint(game, area, entry) {
	const value = game.services.loadTable?.("entries")?.queryField(area, entry) ?? "";
	const match = /^\s*([+-]?\d+)(?:\.\s*([+-]?\d+))?/.exec(value);
	return new Point(Number(match?.[1] ?? 0) | 0, Number(match?.[2] ?? 0) | 0);
}

function setLoadingArt(sender, action, runtime) {
	const game = getGame(sender, runtime);
	const loadingArt = resref(action.string1Parameter);
	if (asActor(sender) && game && loadingArt) game.loadMos = loadingArt;
}

/** MoveBetweenAreas / MoveBetweenAreasEffect (Actions.cpp:2671–2684). */
function moveBetweenAreas(sender, action, runtime) {
	const actor = asActor(sender);
	const game = getGame(sender, runtime);
	if (!actor || !game) return;
	const visual = resref(action.string1Parameter);
	if (visual) game.services.createTravelVisual?.(actor, actor.Pos, visual);
	moveActor(
		game,
		actor,
		resref(action.string0Parameter),
		action.pointParameter,
		action.int0Parameter,
	);
}

export const travelActionLinks = [
	["leavearea", leaveSender, 0],
	["leavearealua", leaveSender, 0],
	[
		"forceleavearealua",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			const game = getGame(sender, runtime);
			if (actor && game) leaveArea(actor, action, game);
		},
		0,
	],
	// Actions.cpp:3237–3255. The second operand first sets LoadMos, then names the entries.2da column.
	[
		"leavearealuaentry",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			const game = getGame(sender, runtime);
			if (actor && game) {
				setLoadingArt(actor, action, runtime);
				const point = getEntryPoint(
					game,
					resref(action.string0Parameter),
					resref(action.string1Parameter),
				);
				if (!point.isInvalid()) {
					action.string1Parameter = "";
					action.pointParameter = point;
					leaveArea(actor, action, game);
				}
			}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	["leavearealuapanic", setLoadingArt, 0], // Actions.cpp:3263–3275
	["leavearealuapanicentry", setLoadingArt, 0],
	["movebetweenareas", moveBetweenAreas, 0],
	["movebetweenareaseffect", moveBetweenAreas, 0],
];
