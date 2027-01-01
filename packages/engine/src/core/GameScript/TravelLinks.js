// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp
// Purpose: BCS area travel and exit actions.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { RESREF_SIZE } from "@gemrb-js/formats/core/ie_types.js";
import { defaultRuntimeLog } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ScriptableType } from "../Core.js";
import {
	createVisualEffectCorePoint,
	getEntryPoint,
	moveActorWithTravelEffect,
} from "./GSUtils.js";
import { ACTION_DEFERRED, AF_BLOCKING } from "./ScriptFlags.js";

const asActor = (sender) => (sender?.Type === ScriptableType.ST_ACTOR ? sender : null);
const resref = (value = "") => value.slice(0, RESREF_SIZE).toLowerCase();
const getGame = (sender, runtime) => runtime.variables?.game ?? sender.services.game;

function setLoadingArt(game, name) {
	const loadingArt = resref(name);
	if (loadingArt) game.loadMos = loadingArt;
}

/** LeaveAreaLUA / ForceLeaveAreaLUA / LeaveAreaLUAEntry (Actions.cpp:3197–3258). */
function leaveArea(actor, action, game, runtime, atEntry = false) {
	const area = resref(action.string0Parameter);
	const point = atEntry
		? getEntryPoint(area, resref(action.string1Parameter), game.services)
		: action.pointParameter;
	if (atEntry && point.isInvalid()) {
		setLoadingArt(game, action.string1Parameter);
		(runtime.log ?? defaultRuntimeLog)(
			"warning",
			`LeaveAreaLUAEntry: invalid entry ${area} / ${action.string1Parameter}`,
		);
		return;
	}
	const result = moveActorWithTravelEffect(game, actor, area, point, action.int0Parameter, {
		beforeMove() {
			setLoadingArt(game, action.string1Parameter);
			if (atEntry) {
				action.pointParameter = point;
				action.string1Parameter = "";
			}
		},
	});
	if (result === true && actor === game.getPC(0))
		game.moveFamiliars(area, point, action.int0Parameter);
	return result;
}

const leaveSender = (sender, action, runtime) => {
	const actor = asActor(sender);
	const game = getGame(sender, runtime);
	if (actor && game) return leaveArea(actor, action, game, runtime);
	(runtime.log ?? defaultRuntimeLog)("warning", "LeaveArea: missing actor or game");
};

function leaveAreaPanic(sender, action, runtime) {
	const game = getGame(sender, runtime);
	if (asActor(sender) && game) setLoadingArt(game, action.string1Parameter);
	// An area's own script says it too; only a figure's counts (Actions.cpp:3268–3270).
	else (runtime.log ?? defaultRuntimeLog)("message", "LeaveAreaLUAPanic: the sender is no actor");
}

/** MoveBetweenAreas (Actions.cpp:2674–2687) — the port's effect form. */
function moveBetweenAreas(sender, action, runtime) {
	const actor = asActor(sender);
	const game = getGame(sender, runtime);
	if (!actor || !game) {
		(runtime.log ?? defaultRuntimeLog)("warning", "MoveBetweenAreas: missing actor or game");
		return;
	}
	const visual = resref(action.string1Parameter);
	return moveActorWithTravelEffect(
		game,
		actor,
		resref(action.string0Parameter),
		action.pointParameter,
		action.int0Parameter,
		{
			beforeMove() {
				if (visual) createVisualEffectCorePoint(actor, actor.Pos, visual, 0, runtime);
			},
		},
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
			if (actor && game) return leaveArea(actor, action, game, runtime);
			(runtime.log ?? defaultRuntimeLog)(
				"warning",
				"ForceLeaveAreaLUA: missing target actor or game",
			);
		},
		0,
	],
	// Actions.cpp:3240–3258. The second operand first sets LoadMos, then names the entries.2da column.
	[
		"leavearealuaentry",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			const game = getGame(sender, runtime);
			if (actor && game) {
				const result = leaveArea(actor, action, game, runtime, true);
				if (result === ACTION_DEFERRED) return result;
			} else {
				(runtime.log ?? defaultRuntimeLog)("warning", "LeaveAreaLUAEntry: missing actor or game");
			}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	["leavearealuapanic", leaveAreaPanic, 0], // Actions.cpp:3266–3278
	["leavearealuapanicentry", leaveAreaPanic, 0],
	["movebetweenareas", moveBetweenAreas, 0],
	["movebetweenareaseffect", moveBetweenAreas, 0],
];
