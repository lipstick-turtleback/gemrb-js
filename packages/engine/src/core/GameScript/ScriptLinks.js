// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Objects.cpp core/GameScript/Actions.cpp core/GameScript/Triggers.cpp
// Purpose: Shared BCS object, target and parameter helpers for the action/trigger links.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Ported entries from the ordered link tables in GameScript.cpp.

import { GFFlags, setBits } from "@gemrb-js/formats/core/globals.js";
import { signedStat } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { distance, ScriptableType } from "../Core.js";
import { TRIGGER } from "../Scriptable/Scriptable.js";
import { setMarkedSpell } from "./GSUtils.js";
import { getMyTarget, xthNearestDoor, xthNearestMyGroupOfType, xthNearestOf } from "./Matching.js";
import {
	AF_BLOCKING,
	AF_CONTINUE,
	AF_IMMEDIATE,
	AF_INSTANT,
	AF_INVALID,
	TF_MERGESTRINGS,
} from "./ScriptFlags.js";
import { idAlignment, idAllegiance, idClass, idClassMask } from "./StatTriggerLinks.js";

// Actions.cpp:1076–1122 (Wait/WaitSync/SmallWait). The count lives in
// CurrentActionState; a zero count releases the action and a non-zero one keeps it
// pending. A negative count (Wait(-1)) never reaches zero, so upstream simply blocks
// that action forever — the `assert(CurrentActionState >= 0)` after the release branch
// is inert in release builds. The port used to throw a RangeError out of the script
// tick (killing the frame, no log); it keeps upstream's blocking behaviour and logs the
// first negative tick instead (w10 GS-2 — port addition, rule 12).
function wait(sender, ticks) {
	const starting = !sender.CurrentActionState;
	sender.CurrentActionState = sender.CurrentActionState ? sender.CurrentActionState - 1 : ticks;
	if (!sender.CurrentActionState) {
		sender.releaseCurrentAction();
		return;
	}
	// Logged once, when the wait starts with a negative duration — not on every one of the
	// endless following ticks this action will sit through.
	if (starting && sender.CurrentActionState < 0) {
		log(
			LogLevel.WARNING,
			"GameScript",
			"Negative wait ({} ticks) — the action never completes (Actions.cpp:1090 assert)",
			ticks,
		);
	}
}

export const noAction = () => {}; // Actions.cpp:98–101
const falseTrigger = () => 0; // Triggers.cpp:1516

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
			// Actions.cpp:1093–1105 scales by `core->Time.ticksPerSec` — the *global* clock, half
			// the maximum frame rate (Interface.cpp:478) — not by the actor's
			// `defaultTicksPerSec`. The actor services bag carries only the latter, so reading
			// the seam alone made WaitSync identical to Wait in a live boot (WSYNC-1). The
			// global Time struct wins; the seam stays as a harness override, then the default.
			const s = sender.svc();
			const ticksPerSec = s.getTime?.()?.ticksPerSec ?? s.ticksPerSec ?? s.defaultTicksPerSec;
			wait(sender, Math.imul(action.int0Parameter, ticksPerSec));
		},
		AF_BLOCKING,
	],
];

export const triggerLinks = [
	["false", falseTrigger, 0],
	// Said uses False (GameScript.cpp:418) — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	["said", falseTrigger, 0],
	["oncreation", (sender) => Number(sender.matchTrigger(TRIGGER.oncreation)), 0], // Triggers.cpp:854
	["or", (_sender, trigger) => trigger.int0Parameter, 0], // Triggers.cpp:1689
	["true", () => 1, 0], // Triggers.cpp:1341
	// GemRB binds NextTriggerObject to NULL and handles it inline via
	// NextTriggerObjectID (GameScript.cpp:1592, 1604); the entry exists so the IDS
	// row resolves without a "couldn't assign" warning.
	["nexttriggerobject", null, 0],
	// Bit-family triggers (Triggers.cpp:530–604; registered GameScript.cpp:80,
	// 161–163). Unlike the actions, they never SetVariable — HandleBitMod works
	// on the local copy and the trigger tests the result against zero. An
	// invalid variable scope (checkVariable null) fails the trigger.
	// — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	[
		"bitglobal",
		(sender, trigger, runtime) => {
			let value = runtime.variables.checkVariable(sender, trigger.string0Parameter);
			if (value === null) return 0; // Triggers.cpp:534–535
			const mod = setBits(value, trigger.int0Parameter, trigger.int1Parameter);
			if (mod !== null) value = mod;
			return value !== 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	// GlobalBAndGlobal_Trigger (Triggers.cpp:567–577): AND of two variables is
	// nonzero. — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	[
		"globalbandglobal",
		(sender, trigger, runtime) => {
			const value1 = runtime.variables.checkVariable(sender, trigger.string0Parameter);
			if (value1 === null) return 0;
			const value2 = runtime.variables.checkVariable(sender, trigger.string1Parameter);
			if (value2 === null) return 0;
			return (value1 & value2) !== 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	// GlobalBAndGlobalExact (Triggers.cpp:579–589): value2's bits are all set in value1.
	// The variables are ieDword, so the comparison is unsigned — bit 31 has to match
	// (`(v1 & v2) >>> 0 === v2 >>> 0`); the shadowed second copy in VariableLinks.js did
	// it that way and this canonical one used a signed compare (w10 GS-11 merged the two
	// copies and kept the unsigned law). — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	[
		"globalbandglobalexact",
		(sender, trigger, runtime) => {
			const value1 = runtime.variables.checkVariable(sender, trigger.string0Parameter, "");
			if (value1 === null) return 0;
			const value2 = runtime.variables.checkVariable(sender, trigger.string1Parameter, "");
			if (value2 === null) return 0;
			return (value1 & value2) >>> 0 === value2 >>> 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	// GlobalBitGlobal_Trigger (Triggers.cpp:591–604): BitOp(value1, value2) is
	// nonzero; value1 is never written back. — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	[
		"globalbitglobal",
		(sender, trigger, runtime) => {
			const value1 = runtime.variables.checkVariable(sender, trigger.string0Parameter);
			if (value1 === null) return 0;
			const value2 = runtime.variables.checkVariable(sender, trigger.string1Parameter);
			if (value2 === null) return 0;
			const mod = setBits(value1, value2, trigger.int1Parameter);
			return (mod !== null ? mod : value1) !== 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	// MarkedSpell trigger family (Triggers.cpp:2343–2370; registered
	// GameScript.cpp:151,256,424). SetMarkedSpell_Trigger delegates to the same
	// GSUtils.setMarkedSpell as the action and always returns true.
	// — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	[
		"setmarkedspell",
		(sender, trigger) => {
			setMarkedSpell(sender, trigger.int0Parameter);
			return 1;
		},
		0,
	],
	// ForceMarkedSpell_Trigger (Triggers.cpp:2351–2360): unconditional stamp,
	// 0 for non-actors. — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	[
		"forcemarkedspell",
		(sender, trigger) => {
			const actor = sender?.Type === ScriptableType.ST_ACTOR ? sender : null;
			if (!actor) return 0;
			actor.objects.LastMarkedSpell = trigger.int0Parameter;
			return 1;
		},
		0,
	],
	// IsMarkedSpell (Triggers.cpp:2362–2370): equality test, actor-only.
	// — verified, unit-tested (r1829-scriptlinks-triggers.test.js).
	[
		"ismarkedspell",
		(sender, trigger) => {
			const actor = sender?.Type === ScriptableType.ST_ACTOR ? sender : null;
			if (!actor) return 0;
			return Number(actor.objects.LastMarkedSpell === trigger.int0Parameter);
		},
		0,
	],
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
		// Objects.cpp:805–853: the *un-prefixed* FarthestEnemyOf passes count -1 with the default
		// `farthest = false`, so XthNearestOf takes the LAST target of a plain ascending list;
		// Second…Tenth pass 1…9 with `farthest = true` and rank the wrapped negatives instead.
		// Reading the first row as (0, true) made FarthestEnemyOf return the closest actor
		// (found-issues SOBJ-1).
		[
			`${ord}farthestenemyof`,
			(_s, t, f, m) =>
				i === 0 ? m.xthNearestEnemyOf(t, -1, f) : m.xthNearestEnemyOf(t, i, f, true),
		],
		[`${ord}nearestenemyoftype`, (s, t, f, m) => m.xthNearestEnemyOfType(s, t, i, f)], // :910–958
		// Upstream binds the three "mygroupoftype" rows of the fourth/fifth/eighth families to
		// *EnemyOfType helpers — FourthNearestEnemyOfType (GameScript.cpp:1152),
		// FifthNearestEnemyOfType (:1145) and EighthNearestEnemyOfType (:1131), each with its own
		// ordinal — while every other family uses the real MyGroupOfType helper. The port passes
		// `i`, so it reproduces the binding; the earlier comment's "all map to Eighth" was wrong
		// and hid which function each row names (R26-T3, r2116).
		[
			`${ord}nearestmygroupoftype`,
			(s, t, f, m) =>
				i === 3 || i === 4 || i === 7
					? m.xthNearestEnemyOfType(s, t, i, f)
					: xthNearestMyGroupOfType(s, t, i, f),
		], // :960–1008
	);
}
// The typo aliases must reuse the *same* handler instance as the "eighth" row
// (GemRB binds both names to one function pointer, GameScript.cpp:1132–1134);
// distinct closures with identical behavior would report a false IDS collision.
const eighthHandler = (n) => selectorLinks.find(([name]) => name === `eighth${n}`)[1];
selectorLinks.push(
	["farthest", (_s, t, f) => xthNearestOf(t, -1, f)], // Objects.cpp:795–803
	["nearestenemysummoned", (s, t, f, m) => m.closestEnemySummoned(s, t, f)], // Objects.cpp:905–908
	// iwd/bg2 typo aliases (GameScript.cpp:1132–1134)
	["eigthnearestenemyof", eighthHandler("nearestenemyof")],
	["eigthnearestenemyoftype", eighthHandler("nearestenemyoftype")],
	["eigthnearestmygroupoftype", eighthHandler("nearestmygroupoftype")],
);

// Stored-object selectors (Objects.cpp:156–458): resolve a StoredObjects
// global ID in the operand's (or actor sender's) area.
const { ST_ACTOR, ST_ANY, ST_PROXIMITY } = ScriptableType;
const storedSelector = (field) => (sender, targets, flags) => {
	let actor = targets.GetTarget(0, ST_ACTOR);
	if (!actor && sender.Type === ST_ACTOR) actor = sender;
	targets.Clear();
	if (actor) {
		const target = actor.getCurrentArea()?.getActorByGlobalID(actor.objects[field]);
		if (target) targets.AddTarget(target, 0, flags);
	}
	return targets;
};
const storedSelectorAny = (field) => (sender, targets, flags) => {
	const actor = targets.GetTarget(0, ST_ANY) ?? sender;
	targets.Clear();
	if (actor) {
		const target = actor.getCurrentArea()?.getActorByGlobalID(actor.objects[field]);
		if (target) targets.AddTarget(target, 0, flags);
	}
	return targets;
};
selectorLinks.push(
	["spelltarget", storedSelector("LastSpellTarget")], // Objects.cpp:187–202
	["lasthelp", storedSelector("LastHelp")], // :231–245
	["lastheardby", storedSelector("LastHeard")], // :247–263
	["protectorof", storedSelector("LastProtector")], // :287–302
	["protectedby", storedSelector("LastProtectee")], // :304–318
	["lastcommandedby", storedSelector("LastCommander")], // :320–334
	["lastattackerof", storedSelector("LastAttacker")], // :376–390
	["lasthitter", storedSelector("LastHitter")], // :392–406
	["leaderof", storedSelector("LastFollowed")], // :408–422
	["lasttalkedtoby", storedSelector("LastTalker")], // :424–438
	["lastsummonerof", storedSelector("LastSummoner")], // :440–456
	["lastkilled", storedSelectorAny("LastKilled")], // :336–352
	["mytarget", storedSelectorAny("MyTarget")], // :354–368
	["lasttargetedby", (s, t, f) => getMyTarget(s, t.GetTarget(0, ST_ACTOR), t, f)], // :370–374
	[
		"lasttrigger", // Objects.cpp:156–168 — operand's LastTrigger, else sender's
		(sender, targets, flags) => {
			let target = targets.GetTarget(0, ST_ANY);
			targets.Clear();
			if (target) {
				target = sender.getCurrentArea()?.getActorByGlobalID(target.objects.LastTrigger);
				targets.AddTarget(target, 0, flags);
			} else if (sender.objects.LastTrigger) {
				target = sender.getCurrentArea()?.getActorByGlobalID(sender.objects.LastTrigger);
				targets.AddTarget(target, 0, flags);
			}
			return targets;
		},
	],
	[
		"lastmarkedobject", // Objects.cpp:170–185 — operand or sender of any type
		(sender, targets, flags) => {
			const src = targets.GetTarget(0, ST_ACTOR) ?? sender;
			targets.Clear();
			if (src) {
				const target = src.getCurrentArea()?.getActorByGlobalID(src.objects.LastMarked);
				if (target) targets.AddTarget(target, 0, flags);
			}
			return targets;
		},
	],
	[
		"lastseenby", // Objects.cpp:204–229 — actor, else iwd2 proximity fallback
		(sender, targets, flags) => {
			let actor = targets.GetTarget(0, ST_ACTOR);
			if (!actor && sender.Type === ST_ACTOR) actor = sender;
			if (actor) {
				const target = actor.getCurrentArea()?.getActorByGlobalID(actor.objects.LastSeen);
				targets.Clear();
				if (target) targets.AddTarget(target, 0, flags);
			} else {
				const ip = targets.GetTarget(0, ST_PROXIMITY);
				targets.Clear();
				if (ip) {
					const target = ip.getCurrentArea()?.getActorByGlobalID(ip.objects.LastSeen);
					if (target) targets.AddTarget(target, 0, flags);
				}
			}
			return targets;
		},
	],
	[
		"groupof", // Objects.cpp:265–285 — everyone with the same IE_SPECIFIC
		(sender, targets, flags) => {
			let actor = targets.GetTarget(0, ST_ACTOR);
			if (!actor && sender.Type === ST_ACTOR) actor = sender;
			targets.Clear();
			if (actor) {
				const specific = actor.getStat(IE.IE_SPECIFIC);
				const map = sender.getCurrentArea();
				for (let i = map.getActorCount(true) - 1; i >= 0; i--) {
					const target = map.getActor(i, true);
					if (target && target.getStat(IE.IE_SPECIFIC) === specific) {
						targets.AddTarget(target, 0, flags);
					}
				}
			}
			return targets;
		},
	],
);

// Party ranking selectors (Objects.cpp:633–793) — "silly restriction, but
// the dataset expects this": only party members in the sender's area count.
// metric(actor) → value; better(value, best) decides the replacement.
const partyRankSelector =
	(metric, better, maleOnly = false) =>
	(sender, targets, flags, matching) => {
		const area = sender.getCurrentArea();
		const game = matching.game;
		let scr = null;
		let best = 0;
		let i = game.getPartySize(false);
		while (i--) {
			const actor = game.getPC(i, false);
			if (!actor) continue;
			if (maleOnly && actor.getStat(IE.IE_SEX) !== IE.SEX_MALE) continue;
			if (actor.getCurrentArea() !== area) continue;
			const value = metric(actor);
			if (!scr || better(value, best)) {
				best = value;
				scr = actor;
			}
		}
		targets.Clear();
		targets.AddTarget(scr, 0, flags);
		return targets;
	};
const hpOf = (a) => signedStat(a.getStat(IE.IE_HITPOINTS)); // Objects.cpp:644 — `int hp`
const acOf = (a) => a.AC.GetTotal();
// Objects.cpp:759 — `int hp = GetStat(IE_MAXHITPOINTS) - GetBase(IE_HITPOINTS)`: the
// subtraction is ieDword (wraps), then the result is read as an int.
const damageOf = (a) =>
	signedStat((a.getStat(IE.IE_MAXHITPOINTS) - a.getBase(IE.IE_HITPOINTS)) >>> 0);
selectorLinks.push(
	["strongestofmale", partyRankSelector(hpOf, (v, b) => b < v, true)], // Objects.cpp:633–655
	["strongestof", partyRankSelector(hpOf, (v, b) => b < v)], // :657–678
	["weakestof", partyRankSelector(hpOf, (v, b) => b > v)], // :680–701
	["bestac", partyRankSelector(acOf, (v, b) => b > v)], // :703–724
	["worstac", partyRankSelector(acOf, (v, b) => b < v)], // :726–747
	["mostdamagedof", partyRankSelector(damageOf, (v, b) => v > b)], // :749–771
	["leastdamagedof", partyRankSelector(damageOf, (v, b) => b < v)], // :773–793
);

// PlayerN / PlayerNFill / PartySlotN (Objects.cpp:460–631) — the PlayerX
// helper: PlayerN indexes the portrait array, Fill/PartySlot look up by
// 1-based party ID (FindPC). The two are usually the same; the engine keeps
// the distinction faithful.
const playerX = (slot, mode) => (_sender, targets, flags, matching) => {
	targets.Clear();
	const game = matching.game;
	const pc = mode === 0 ? game.getPC(slot, false) : game.findPC(slot + 1);
	targets.AddTarget(pc, 0, flags);
	return targets;
};
for (let i = 0; i < 10; i++) {
	selectorLinks.push(
		[`player${i + 1}`, playerX(i, 0)],
		[`player${i + 1}fill`, playerX(i, 1)],
		[`partyslot${i + 1}`, playerX(i, 2)],
	);
}
// Map-scan selectors (Objects.cpp:1144–1192): every mustSave actor in the
// sender's area matching a predicate, distance-sorted.
const mapScanSelector = (predicate) => (sender, targets, flags) => {
	const map = sender.getCurrentArea();
	targets.Clear();
	if (!map) return targets;
	for (let i = map.getActorCount(true) - 1; i >= 0; i--) {
		const ac = map.getActor(i, true);
		if (!ac || ac.getCurrentArea() !== map) continue;
		if (predicate(ac)) targets.AddTarget(ac, distance(sender, ac), flags);
	}
	return targets;
};
selectorLinks.push(
	["selectedcharacter", mapScanSelector((ac) => ac.isSelected())], // Objects.cpp:1144–1159
	["familiar", mapScanSelector((ac) => ac.getStat(IE.IE_EA) === IE.EA_FAMILIAR)], // :1161–1176
	["familiarsummoner", mapScanSelector((ac) => ac.fxqueue?.hasEffect("FamiliarMarker"))], // :1178–1192
	[
		"gabber", // Objects.cpp:146–154 — the current dialog speaker
		(sender, targets, flags) => {
			targets.Clear();
			const gc = sender.services.gameControl;
			if (gc) targets.AddTarget(gc.dialogHandler?.getSpeaker(), 0, flags);
			return targets;
		},
	],
	[
		"protagonist", // Objects.cpp:99–144
		(sender, targets, flags, matching) => {
			targets.Clear();
			const game = matching.game;
			// upstream caches HasFeature in a static; the flag is constant per game
			if (!matching.hasFeature(GFFlags.CHARNAMEISGABBER)) {
				targets.AddTarget(game.getPC(0, false), 0, flags);
				return targets;
			}
			const gc = sender.services.gameControl;
			if (gc) targets.AddTarget(gc.dialogHandler?.getSpeaker(), 0, flags);
			if (targets.Count()) return targets;
			if (matching.hasFeature(GFFlags.RULES_3ED)) {
				// grab the selected pc with the lowest party ID
				let minPID = 100;
				let target = null;
				for (const act of game.selected) {
					if (act.InParty < minPID) {
						minPID = act.InParty;
						target = act;
					}
				}
				if (target) targets.AddTarget(target, distance(sender, target), flags);
				else targets.AddTarget(game.getPC(0, false), 0, flags); // original didn't handle this
			} else {
				// this will return the nearest PC in the first slot
				let i = game.getPartySize(false);
				while (i--) {
					const target = game.getPC(i, false);
					targets.AddTarget(target, distance(sender, target), flags);
				}
			}
			return targets;
		},
	],
	[
		"nothing",
		(_s, t) => {
			t.Clear();
			return t;
		},
	], // Objects.cpp:1194–1198
	[
		"nearestpc", // Objects.cpp:1011–1039 — nearest living PC, never self
		(sender, targets, flags, matching) => {
			targets.Clear();
			const map = sender.getCurrentArea();
			const game = matching.game;
			let i = game.getPartySize(true);
			let mindist = -1;
			let ac = null;
			while (i--) {
				const newactor = game.getPC(i, true);
				if (!newactor) continue;
				// NearestPC for PCs will not give themselves as a result
				if (sender.Type === ST_ACTOR && newactor === sender) continue;
				if (newactor.getCurrentArea() !== map) continue;
				const dist = distance(sender, newactor);
				if (mindist === -1 || dist < mindist) {
					ac = newactor;
					mindist = dist;
				}
			}
			if (ac) targets.AddTarget(ac, 0, flags);
			return targets;
		},
	],
);
// "marked" is a PST alias of LastMarkedObject (GameScript.cpp:1161,1169) — verified,
// unit-tested (object-alias.test.js).
selectorLinks.push(["marked", selectorLinks.find(([n]) => n === "lastmarkedobject")[1]]);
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
			// you are always visible to yourself (upstream 6ec14ad38; MYSELF-1)
			targets.AddTarget(target, 0, flags & ~(GA.NO_UNSCHEDULED | GA.NO_HIDDEN));
			return targets;
		},
	], // Objects.cpp:27–42
].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

// Objects.cpp:1339–1386. The inactive AVClass selector always succeeds.
// IDS targeting functions (Objects.cpp:1204–1386, idsnames table
// GameScript.cpp:1266–1281).
export const idsLinks = [
	["align", idAlignment],
	["alignmen", idAlignment],
	["alignmnt", idAlignment],
	["avclass", () => true], // defunct in IWD2, always succeeds
	["class", idClass],
	["classmsk", (actor, parameter) => idClassMask(actor, parameter) !== 0], // Objects.cpp:1326
	["ea", idAllegiance],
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
