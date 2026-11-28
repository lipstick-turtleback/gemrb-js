// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp core/GameScript/Triggers.cpp
// Purpose: BCS dialog initiation and dialog-state queries.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { GA, IE } from "../../includes/ie_stats.js";
import { HCStrings } from "../../includes/strrefs.js";
import { personalDistance, personalDistanceScriptables, ScriptableType } from "../Core.js";
import { DF_IN_DIALOG, DF_INTERACT, DF_TALKCOUNT } from "../DialogFlags.js";
import { BitOp, GFFlags, setBits } from "../globals.js";
import { RESREF_SIZE } from "../ie_types.js";
import { GD_CHECK, GD_FEEDBACK } from "../Scriptable/Actor.js";
import { IE_ANI } from "../Scriptable/Movable.js";
import { IF } from "../Scriptable/Scriptable.js";
import { stringFromTLK } from "../Strings/StringConversion.js";
import { canSee } from "./GSUtils.js";
import { AF_ALIVE, AF_BLOCKING, AF_DIALOG, AF_DIRECT } from "./ScriptFlags.js";
import { noAction } from "./ScriptLinks.js";

const { ST_ACTOR, ST_DOOR, ST_CONTAINER, ST_PROXIMITY, ST_TRIGGER, ST_TRAVEL } = ScriptableType;
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);
// GameScript.h:277–290. BD_ITEM is passed by the override wrappers but BeginDialog never reads it.
const BD = {
	STRING0: 0,
	TARGET: 1,
	SOURCE: 2,
	RESERVED: 3,
	INTERACT: 4,
	LOCMASK: 7,
	TALKCOUNT: 8,
	SETDIALOG: 16,
	CHECKDIST: 32,
	OWN: 64,
	INTERRUPT: 128,
	NUMERIC: 256, // GameScript.h:288 — unverified, mechanically translated; upstream's only use is commented out
	ITEM: 512,
	NOEMPTY: 1024,
};
const APP_NOTURN = 0x4000; // Actor.h:210
const GAME_TOB = 5; // Game.h:198

/** GetTalkPositionFromScriptable (GSUtils.cpp:1044–1073). */
function talkPosition(source) {
	switch (source.Type) {
		case ST_ACTOR:
			return source.getMostLikelyPosition();
		case ST_TRIGGER:
		case ST_PROXIMITY:
		case ST_TRAVEL:
			return source.getUsePoint() ? source.UsePoint : source.TalkPos;
		case ST_DOOR:
		case ST_CONTAINER:
			return source.TrapLaunch;
		default:
			return source.Pos;
	}
}

/** MoveNearerTo point overload (GSUtils.cpp:1650–1682). */
function approachPoint(actor, point, range, keepAction, runtime, gameControl) {
	if (!actor.inMove() || !actor.Destination.equals(point)) {
		const flags = IF.NORETICLE | (gameControl?.shouldRun?.(actor) ? IF.RUNNING : 0);
		runtime.dialogMovement.walkTo(actor, point, flags, range);
	}
	if (actor.inMove()) return false;
	if (!keepAction) actor.releaseCurrentAction();
	return keepAction;
}

/** MoveNearerTo's FinalDistance arm (GSUtils.cpp:1606–1645). */
function approachTarget(sender, target, range, runtime, gameControl) {
	const mover = asActor(sender);
	if (!mover) {
		runtime.log("error", "MoveNearerTo only works with actors");
		sender.releaseCurrentAction();
		return;
	}
	const myArea = sender.getCurrentArea();
	const otherArea = target.getCurrentArea();
	let destination = target;
	let exit = 0;
	if (otherArea && otherArea !== myArea) {
		destination = myArea?.getTileMap().getTravelTo(otherArea.getScriptRef());
		if (!destination) {
			runtime.log("warning", "MoveNearerTo failed to find an exit");
			sender.releaseCurrentAction();
			return;
		}
		exit = destination.getGlobalID();
	}
	runtime.dialogMovement.useExit(mover, exit);
	approachPoint(mover, destination.Pos, range, false, runtime, gameControl);
}

function face(actor, other) {
	if (
		!actor ||
		actor.svc().immobile(actor) ||
		actor.getStat(IE.IE_STATE_ID) & IE.STATE_SLEEP ||
		actor.AppearanceFlags & APP_NOTURN
	)
		return false;
	actor.setOrientationFromPoints(actor.Pos, other.Pos, true);
	if (actor.InParty) actor.setStance(IE_ANI.READY);
	return true;
}

/** BeginDialog (GSUtils.cpp:1109–1361). Approach branches retain the blocking action. */
export function beginDialog(sender, action, flags, runtime) {
	const handler = runtime.dialogHandler;
	const gameControl = handler?.gameControl;
	const game = handler?.game ?? runtime.matching?.game;
	let target = runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD);
	let source = flags & BD.OWN ? target : sender;
	if (!source) {
		runtime.log("error", "Speaker for dialog couldn't be found");
		sender.releaseCurrentAction();
		return;
	}
	if (!(source.getInternalFlag() & IF.VISIBLE)) {
		sender.releaseCurrentAction();
		return;
	}
	if (!asActor(target)) {
		runtime.log("error", "Target for dialog couldn't be found");
		sender.releaseCurrentAction();
		return;
	}

	const speaker = asActor(source);
	if (speaker && speaker.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) {
		runtime.log("error", "Speaker is dead, cannot start dialogue");
		sender.releaseCurrentAction();
		return;
	}
	const protagonist = speaker ? game?.getPC(0, false) : null;
	const swap = !speaker || target === protagonist || (speaker !== protagonist && target.InParty);
	const range = runtime.maxOperatingDistance;
	if (flags & BD.CHECKDIST) {
		if (speaker) {
			const pstBonus = runtime.hasFeature(GFFlags.PST_STATE_FLAGS) ? 160 : 0;
			const max = (range + speaker.getBase(IE.IE_DIALOGRANGE) + pstBonus) >>> 0;
			if (
				source.getCurrentArea() !== target.getCurrentArea() ||
				personalDistanceScriptables(source, target) > max
			) {
				approachTarget(sender, target, range, runtime, gameControl);
				return;
			}
		} else {
			if (target.inMove()) return;
			const point = talkPosition(source);
			if (
				personalDistance(point, target) > range &&
				!approachPoint(target, point, range, true, runtime, gameControl)
			)
				return;
		}
	}

	if (!gameControl) {
		runtime.log("warning", "Dialog cannot be initiated because there is no GameControl");
		sender.releaseCurrentAction();
		return;
	}
	const inDialog = () => Boolean(gameControl.getDialogueFlags() & DF_IN_DIALOG);
	if (inDialog() && flags & BD.INTERRUPT) handler.endDialog(true);
	if (inDialog()) {
		runtime.log("warning", "Dialog cannot be initiated because there is already one");
		sender.releaseCurrentAction();
		return;
	}
	handler.setCutSceneMode(false);

	const busy = (name, entity) => {
		runtime.dialogTokens.set("TARGET", name);
		handler.emit({ type: "feedback", constant: HCStrings.TargetBusy, entity });
	};
	const feedbackDialog = (actor) => actor.getDialog(GD_FEEDBACK, (name) => busy(name, actor));
	const location = flags & BD.LOCMASK;
	let ref = "";
	switch (location) {
		case BD.STRING0:
			ref = action.string0Parameter.slice(0, RESREF_SIZE);
			if (flags & BD.SETDIALOG) source.setDialog(ref);
			break;
		case BD.SOURCE:
			ref = speaker && !swap ? feedbackDialog(speaker) : source.getDialog();
			break;
		case BD.TARGET:
			ref = swap || speaker === target ? source.getDialog() : feedbackDialog(target);
			break;
		case BD.RESERVED:
			ref = "PLAYER1";
			break;
		case BD.INTERACT: {
			if (game.banterBlockFlag || game.banterBlockTime) {
				runtime.log("message", "Banterblock disabled interaction");
				sender.releaseCurrentAction();
				return;
			}
			const table = handler.loadTable("interdia");
			const column = game.expansion === GAME_TOB ? "25FILE" : "FILE";
			ref = table?.queryField(source.getScriptName(), column).slice(0, RESREF_SIZE) ?? "";
			break;
		}
		default:
			break;
	}
	if (speaker !== target) {
		const queued = target.getNextAction();
		const current = target.getCurrentAction();
		if (
			(target.getInternalFlag() & IF.NOINT && !current && queued) ||
			(!swap && !(flags & BD.INTERRUPT) && (current || queued))
		) {
			busy(target.getName(), target);
			sender.releaseCurrentAction();
			return;
		}
		if (swap) [source, target] = [target, source];
	}
	if (runtime.hasFeature(GFFlags.RULES_3ED)) {
		for (let i = game.getPartySize(false) - 1; i >= 0; i--)
			game.getPC(i, false).clearActions(2, runtime);
	}
	if (source !== target) {
		face(asActor(source), target);
		const listener = asActor(target);
		if (face(listener, source) && !gameControl.inCutscene?.()) {
			gameControl.setDialogueFlags(DF_IN_DIALOG, BitOp.OR);
			try {
				listener.dialogInterrupt((kind) =>
					handler.emit({ type: "verbal", entity: listener, kind }),
				);
			} finally {
				gameControl.setDialogueFlags(DF_IN_DIALOG, BitOp.NAND);
			}
		}
	}
	if (flags & BD.TALKCOUNT) gameControl.setDialogueFlags(DF_TALKCOUNT, BitOp.OR);
	else if (location === BD.INTERACT) gameControl.setDialogueFlags(DF_INTERACT, BitOp.OR);
	handler.dictionary.set("DialogChoose", -1);
	if (!handler.initDialog(source, target, ref) && !(flags & BD.NOEMPTY)) {
		handler.emit({ type: "feedback", constant: HCStrings.NothingToSay, entity: target });
	}
	sender.releaseCurrentAction();
}

const begin =
	(flags, item = false) =>
	(sender, action, runtime) =>
		beginDialog(sender, action, flags | (item && action.int2Parameter ? BD.ITEM : 0), runtime);
const dialogue = begin(BD.SOURCE | BD.TALKCOUNT | BD.CHECKDIST); // Actions.cpp:2045
const noSet = begin(BD.SOURCE | BD.TALKCOUNT); // Actions.cpp:2317
const forceInterrupt = begin(BD.SOURCE | BD.TALKCOUNT | BD.INTERRUPT); // Actions.cpp:2050,2322
const start = begin(BD.STRING0 | BD.TALKCOUNT | BD.SETDIALOG); // Actions.cpp:2199
const interrupt = begin(BD.STRING0 | BD.TALKCOUNT | BD.SETDIALOG | BD.INTERRUPT); // Actions.cpp:2310
const override = begin(BD.STRING0 | BD.TALKCOUNT, true); // Actions.cpp:2206
const overrideInterrupt = begin(BD.STRING0 | BD.TALKCOUNT | BD.INTERRUPT, true); // Actions.cpp:2218
const player = begin(BD.RESERVED | BD.OWN); // Actions.cpp:2230
const blocking = AF_BLOCKING | AF_DIALOG;
function toggleTalk(sender, action) {
	const actor = asActor(sender);
	if (!actor) return;
	actor.setBase(
		IE.IE_MC_FLAGS,
		setBits(
			actor.getBase(IE.IE_MC_FLAGS),
			IE.MC_NO_TALK,
			action.int0Parameter ? BitOp.NAND : BitOp.OR,
		),
	);
} // Actions.cpp:6705–6716

export const dialogActionLinks = [
	["dialog", dialogue, blocking],
	["dialogforceinterrupt", forceInterrupt, blocking],
	["dialoginterrupt", toggleTalk, AF_DIALOG],
	["dialogue", dialogue, blocking],
	["dialogueforceinterrupt", forceInterrupt, blocking],
	["dialogueinterrupt", toggleTalk, AF_DIALOG],
	["interact", begin(BD.INTERACT | BD.NOEMPTY), 0], // Actions.cpp:2331
	[
		"nidspecial1",
		begin(BD.INTERRUPT | BD.TARGET | BD.TALKCOUNT | BD.CHECKDIST),
		AF_BLOCKING | AF_DIRECT | AF_ALIVE,
	], // Actions.cpp:2236
	// NIDSpecial10/11/12 share NoAction (GameScript.cpp:835–837; Actions.cpp:98–101).
	// Keep them after nidspecial1 so findLink's prefix fallback cannot shadow it.
	["nidspecial10", noAction, 0],
	["nidspecial11", noAction, 0],
	["nidspecial12", noAction, 0],
	["playerdialog", player, blocking],
	["playerdialogue", player, blocking],
	[
		"setnumtimestalkedto",
		(sender, action) => {
			if (asActor(sender)) sender.TalkCount = action.int0Parameter >>> 0;
		},
		0,
	], // Actions.cpp:3661–3668
	["startdialog", start, blocking],
	["startdialoginterrupt", interrupt, blocking],
	["startdialogue", start, blocking],
	["startdialogueinterrupt", interrupt, blocking],
	["startdialognoname", start, blocking],
	["startdialognoset", noSet, blocking],
	["startdialognosetinterrupt", forceInterrupt, blocking],
	["startdialogoverride", override, blocking],
	["startdialogoverrideinterrupt", overrideInterrupt, blocking],
	["startdialoguenoname", start, blocking],
	["startdialoguenoset", noSet, blocking],
	["startdialoguenosetinterrupt", forceInterrupt, blocking],
	["startdialogueoverride", override, blocking],
	["startdialogueoverrideinterrupt", overrideInterrupt, blocking],
];

/** NumTimesTalkedTo and its inequalities (Triggers.cpp:1347–1388). */
function talkCount(compare) {
	return (sender, trigger, { matching }) => {
		const actor = asActor(matching.getScriptableFromObject(sender, trigger) ?? sender);
		return actor ? compare(actor.TalkCount, trigger.int0Parameter >>> 0) : false;
	};
}

const talkedTo = talkCount((count, value) => count === value);

/** NearbyDialog (Triggers.cpp:259–266) finds the first matching dialog in the area. */
function nearbyDialog(sender, trigger, runtime) {
	const ref = (trigger.resref0Parameter ?? trigger.string0Parameter ?? "").slice(0, RESREF_SIZE);
	const target = sender.getCurrentArea()?.getScriptableByDialog(ref);
	return target
		? canSee(
				sender,
				target,
				true,
				GA.NO_DEAD | GA.NO_HIDDEN | GA.NO_UNSCHEDULED,
				runtime.hasFeature,
			)
		: 0;
}

/** IsValidForPartyDialog (Triggers.cpp:269–298) shares its four IDS spellings. */
function validForPartyDialog(sender, trigger, runtime) {
	const { matching, dialogHandler, hasFeature } = runtime;
	const target = asActor(matching.getScriptableFromObject(sender, trigger) ?? sender);
	if (!target || (matching.game?.inParty(target) ?? -1) === -1) return 0;
	if (dialogHandler?.inDialog(target) || !target.getDialog(GD_CHECK)) return 0;
	return canSee(sender, target, false, GA.NO_DEAD | GA.NO_UNSCHEDULED, hasFeature);
}

/** NullDialog (Triggers.cpp:3191–3205) tests participation in the active dialog. */
function nullDialog(sender, trigger, { matching, dialogHandler }) {
	const target = asActor(matching.getScriptableFromObject(sender, trigger));
	return target && !dialogHandler?.inDialog(target) ? 1 : 0;
}

export const dialogTriggerLinks = [
	["numtimestalkedto", talkedTo, 0],
	// NumberOfTimesTalkedTo (GameScript.cpp:310) — verified, unit-tested.
	["numberoftimestalkedto", talkedTo, 0],
	["numtimestalkedtogt", talkCount((count, value) => count > value), 0],
	["numtimestalkedtolt", talkCount((count, value) => count < value), 0],
	// NearbyDialog (GameScript.cpp:301) — verified, unit-tested.
	["nearbydialog", nearbyDialog, 0],
	// NearbyDialogue (GameScript.cpp:302) — verified, unit-tested.
	["nearbydialogue", nearbyDialog, 0],
	// IfValidForPartyDialog (GameScript.cpp:222) — verified, unit-tested.
	["ifvalidforpartydialog", validForPartyDialog, 0],
	// IfValidForPartyDialogue (GameScript.cpp:223) — verified, unit-tested.
	["ifvalidforpartydialogue", validForPartyDialog, 0],
	// IsValidForPartyDialog (GameScript.cpp:265) — verified, unit-tested.
	["isvalidforpartydialog", validForPartyDialog, 0],
	// IsValidForPartyDialogue (GameScript.cpp:266) — verified, unit-tested.
	["isvalidforpartydialogue", validForPartyDialog, 0],
	// NullDialog (GameScript.cpp:308) — verified, unit-tested.
	["nulldialog", nullDialog, 0],
	// NullDialogue (GameScript.cpp:309) — verified, unit-tested.
	["nulldialogue", nullDialog, 0],
	// InteractingWith (Triggers.cpp:3312–3329) — verified, unit-tested.
	[
		"interactingwith",
		(sender, trigger, { matching, dialogHandler }) => {
			if (!asActor(sender)) return 0;
			const target = matching.getScriptableFromObject(sender, trigger);
			return target && dialogHandler?.inDialog(sender) && dialogHandler.inDialog(target) ? 1 : 0;
		},
		0,
	],
	// LastPersonTalkedTo (Triggers.cpp:3331–3346) — verified, unit-tested.
	[
		"lastpersontalkedto",
		(sender, trigger, { matching }) => {
			if (!asActor(sender) || !asActor(matching.getScriptableFromObject(sender, trigger))) return 0;
			return Number(
				matching.matchActor(sender, sender.objects.LastTalker, trigger.objectParameter),
			);
		},
		0,
	],
	// CharName (Triggers.cpp:3225–3234) — verified, unit-tested.
	[
		"charname",
		(sender, trigger, { matching, tlkEncoding }) => {
			const actor = asActor(matching.getScriptableFromObject(sender, trigger));
			if (!actor) return 0;
			const raw = trigger.string0Parameter ?? "";
			// BCS and DLG script strings retain the original bytes as code units.
			const name = stringFromTLK(
				Uint8Array.from(raw, (byte) => byte.charCodeAt(0)),
				tlkEncoding,
			);
			return Number(actor.getShortName() === name);
		},
		0,
	],
];
