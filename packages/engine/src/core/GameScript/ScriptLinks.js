// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp core/GameScript/Objects.cpp core/GameScript/Triggers.cpp
// Purpose: Actions implementation for game script evaluation and dispatch.
// Readiness: partial, unmeasured / 35% (partial)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Ported entries from the ordered link tables in GameScript.cpp.

import { GA, IE } from "../../includes/ie_stats.js";
import { TRIGGER } from "../Scriptable/Scriptable.js";
import { xthNearestDoor, xthNearestMyGroupOfType, xthNearestOf } from "./Matching.js";
import { AF_BLOCKING, AF_CONTINUE, AF_IMMEDIATE, AF_INSTANT, AF_INVALID } from "./ScriptFlags.js";

// Actions.cpp:1076–1122. The count lives in CurrentActionState.
function wait(sender, ticks) {
	sender.CurrentActionState = sender.CurrentActionState ? sender.CurrentActionState - 1 : ticks;
	if (!sender.CurrentActionState) sender.releaseCurrentAction();
	if (sender.CurrentActionState < 0) throw new RangeError("Negative script wait");
}

const noAction = () => {}; // Actions.cpp:98–101

export const actionLinks = [
	["actionoverride", noAction, AF_INVALID], // GameScript.cpp:488
	["breakinstants", (sender) => sender.releaseCurrentAction(), AF_BLOCKING], // Actions.cpp:6531–6537
	["continue", () => {}, AF_IMMEDIATE | AF_CONTINUE], // Actions.cpp:1957
	["noaction", noAction, 0],
	[
		"setinterrupt",
		(sender, action) => {
			if (action.int0Parameter) sender.interrupt();
			else sender.noInterrupt();
		},
		AF_INSTANT,
	], // Actions.cpp:6777
	["smallwait", (sender, action) => wait(sender, action.int0Parameter), AF_BLOCKING],
	[
		"wait",
		(sender, action) =>
			wait(sender, Math.imul(action.int0Parameter, sender.svc().defaultTicksPerSec)),
		AF_BLOCKING,
	],
	[
		"waitsync",
		(sender, action) => {
			const { defaultTicksPerSec, ticksPerSec = defaultTicksPerSec } = sender.svc();
			wait(sender, Math.imul(action.int0Parameter, ticksPerSec));
		},
		AF_BLOCKING,
	],
];

export const triggerLinks = [
	["false", () => 0, 0], // Triggers.cpp:1516
	["oncreation", (sender) => Number(sender.matchTrigger(TRIGGER.oncreation)), 0], // Triggers.cpp:854
	["or", (_sender, trigger) => trigger.int0Parameter, 0], // Triggers.cpp:1689
	["true", () => 1, 0], // Triggers.cpp:1341
];

// Objects.cpp selector families — thin wrappers over the ported Matching
// helpers (GameScript.cpp:1090–1280 link table). Ordinal prefixes index the
// xth-nearest helpers; the table is alphabetical because FindLink matches
// by prefix (GameScript.cpp:1284–1298), so a name must precede its extensions.
const ordinals = [
	"",
	"second",
	"third",
	"fourth",
	"fifth",
	"sixth",
	"seventh",
	"eighth",
	"ninth",
	"tenth",
];
const selectorLinks = [];
for (let i = 0; i < 10; i++) {
	const ord = ordinals[i];
	selectorLinks.push(
		[`${ord}nearest`, (_s, t, f) => xthNearestOf(t, i, f)], // Objects.cpp:1041–1091
		[`${ord}nearestallyof`, (_s, t, f) => xthNearestOf(t, i, f | GA.NO_ENEMY | GA.NO_NEUTRAL)], // :1094–1141
		[`${ord}nearestdoor`, (_s, t) => xthNearestDoor(t, i)], // :44–94
		[`${ord}nearestenemyof`, (_s, t, f, m) => m.xthNearestEnemyOf(t, i, f)], // :855–903
		[`${ord}farthestenemyof`, (_s, t, f, m) => m.xthNearestEnemyOf(t, i, f, true)], // :805–853
		[`${ord}nearestenemyoftype`, (s, t, f, m) => m.xthNearestEnemyOfType(s, t, i, f)], // :910–958
		// upstream quirk kept: fourth/fifth/eighth "mygroupoftype" rows map to
		// EnemyOfType (GameScript.cpp:1111,1121,1131 copy-paste); the rest use
		// the real MyGroupOfType helper.
		[
			`${ord}nearestmygroupoftype`,
			(s, t, f, m) =>
				i === 3 || i === 4 || i === 7
					? m.xthNearestEnemyOfType(s, t, i, f)
					: xthNearestMyGroupOfType(s, t, i, f),
		], // :960–1008
	);
}
selectorLinks.push(
	["farthest", (_s, t, f) => xthNearestOf(t, -1, f)], // Objects.cpp:795–803
	["nearestenemysummoned", (s, t, f, m) => m.closestEnemySummoned(s, t, f)], // Objects.cpp:905–908
	// iwd/bg2 typo aliases (GameScript.cpp:1132–1134)
	["eigthnearestenemyof", (_s, t, f, m) => m.xthNearestEnemyOf(t, 7, f)],
	["eigthnearestenemyoftype", (s, t, f, m) => m.xthNearestEnemyOfType(s, t, 7, f)],
	["eigthnearestmygroupoftype", (s, t, f, m) => m.xthNearestEnemyOfType(s, t, 7, f)],
);
export const objectLinks = [
	...selectorLinks,
	[
		"myself",
		(sender, targets, flags, matching) => {
			targets.Clear();
			const area = sender.getCurrentArea();
			const id = sender.getGlobalID();
			const target = area
				? area.getScriptableByGlobalID(id)
				: matching.game?.getActorByGlobalID(id);
			targets.AddTarget(target, 0, flags & ~GA.NO_UNSCHEDULED);
			return targets;
		},
	], // Objects.cpp:27–42
].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

// Objects.cpp:1339–1386. The inactive AVClass selector always succeeds.
export const idsLinks = [
	["avclass", () => true],
	...[
		["faction", IE.IE_FACTION],
		["gender", IE.IE_SEX],
		["general", IE.IE_GENERAL],
		["race", IE.IE_RACE],
		["specific", IE.IE_SPECIFIC],
		["subrace", IE.IE_SUBRACE],
		["team", IE.IE_TEAM],
	].map(([name, stat]) => [name, (actor, value) => actor.getStat(stat) === value]),
];
