// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp core/GameScript/Triggers.cpp
// Purpose: BCS dialog initiation and dialog-state queries.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp, setBits } from "@gemrb-js/formats/core/globals.js";
import { RESREF_SIZE } from "@gemrb-js/formats/core/ie_types.js";
import { stringFromTLK } from "@gemrb-js/formats/core/Strings/StringConversion.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../Core.js";
import { GD_CHECK } from "../Scriptable/Actor.js";
import { beginDialog, canSee } from "./GSUtils.js";
import { AF_ALIVE, AF_BLOCKING, AF_DIALOG, AF_DIRECT, BD } from "./ScriptFlags.js";
import { noAction } from "./ScriptLinks.js";

const { ST_ACTOR } = ScriptableType;
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);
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
	// numberoftimestalkedto → NumTimesTalkedTo (GameScript.cpp:310) — verified, unit-tested (dialog-links.test.js).
	["numberoftimestalkedto", talkedTo, 0],
	["numtimestalkedtogt", talkCount((count, value) => count > value), 0],
	["numtimestalkedtolt", talkCount((count, value) => count < value), 0],
	// NearbyDialog (GameScript.cpp:301) — verified, unit-tested (dialog-links.test.js).
	["nearbydialog", nearbyDialog, 0],
	// nearbydialogue → NearbyDialog (GameScript.cpp:302) — verified, unit-tested (dialog-links.test.js).
	["nearbydialogue", nearbyDialog, 0],
	// ifvalidforpartydialog → IsValidForPartyDialog (GameScript.cpp:222) — verified, unit-tested (dialog-links.test.js).
	["ifvalidforpartydialog", validForPartyDialog, 0],
	// ifvalidforpartydialogue → IsValidForPartyDialog (GameScript.cpp:223) — verified, unit-tested (dialog-links.test.js).
	["ifvalidforpartydialogue", validForPartyDialog, 0],
	// IsValidForPartyDialog (GameScript.cpp:265) — verified, unit-tested (dialog-links.test.js).
	["isvalidforpartydialog", validForPartyDialog, 0],
	// isvalidforpartydialogue → IsValidForPartyDialog (GameScript.cpp:266) — verified, unit-tested (dialog-links.test.js).
	["isvalidforpartydialogue", validForPartyDialog, 0],
	// NullDialog (GameScript.cpp:308) — verified, unit-tested (dialog-links.test.js).
	["nulldialog", nullDialog, 0],
	// nulldialogue → NullDialog (GameScript.cpp:309) — verified, unit-tested (dialog-links.test.js).
	["nulldialogue", nullDialog, 0],
	// InteractingWith (Triggers.cpp:3312–3329) — verified, unit-tested (dialog-links.test.js).
	[
		"interactingwith",
		(sender, trigger, { matching, dialogHandler }) => {
			if (!asActor(sender)) return 0;
			const target = matching.getScriptableFromObject(sender, trigger);
			return target && dialogHandler?.inDialog(sender) && dialogHandler.inDialog(target) ? 1 : 0;
		},
		0,
	],
	// LastPersonTalkedTo (Triggers.cpp:3331–3346) — verified, unit-tested (dialog-links.test.js).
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
	// CharName (Triggers.cpp:3225–3234) — verified, unit-tested (dialog-links.test.js).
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
