// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp
// Purpose: BCS area travel and exit actions.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ScriptableType } from "../Core.js";
import { RESREF_SIZE } from "../ie_types.js";
import { Point } from "../Region.js";
import { createMovementEffect, moveBetweenAreasCore } from "./GSUtils.js";
import { ACTION_DEFERRED, AF_BLOCKING } from "./ScriptFlags.js";

const asActor = (sender) => (sender?.Type === ScriptableType.ST_ACTOR ? sender : null);
const resref = (value = "") => value.slice(0, RESREF_SIZE).toLowerCase();
const getGame = (sender, runtime) => runtime.variables?.game ?? sender.services.game;

// GSUtils.cpp:1382–1389 loads synchronously. Browser hosts can request an
// uncached destination asynchronously; retain the action (and its followers)
// until ready. A failed preparation falls through to the ordinary failure path.
function deferTravel(game, actor, action) {
	const area = resref(action.string0Parameter);
	// Nonpersistent actors normally travel through MoveToArea's persistent
	// effect, which must not eagerly load their destination (GSUtils.cpp:1363).
	if (!actor.persistent() || !game.services.prepareScriptTravel) return false;
	if (!area || area === resref(actor.getCurrentArea()?.getScriptRef() ?? "")) return false;
	if (game.getMap(area, false)) return false;
	return game.services.prepareScriptTravel?.(area, actor) === "pending";
}

function moveActor(game, actor, area, point, face) {
	if (!actor.persistent() && createMovementEffect(game, actor, area, point, face)) return false;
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
	if (actor && game) {
		if (deferTravel(game, actor, action)) return ACTION_DEFERRED;
		leaveArea(actor, action, game);
	}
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
	if (deferTravel(game, actor, action)) return ACTION_DEFERRED;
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
			if (actor && game) {
				if (deferTravel(game, actor, action)) return ACTION_DEFERRED;
				leaveArea(actor, action, game);
			}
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
				if (deferTravel(game, actor, action)) return ACTION_DEFERRED;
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
