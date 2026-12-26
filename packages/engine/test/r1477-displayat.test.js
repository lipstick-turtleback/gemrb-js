// DisplayMsgAtLocation: the payload is (strIdx, FT type, owner, trigger, colour).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// DisplayMessage.cpp:374–388 — upstream:
//
//	void DisplayMessage::DisplayMsgAtLocation(HCStrings strIdx, int type, Scriptable* owner,
//	                                          const Scriptable* trigger, GUIColors color) const
//	{
//		if (!core->HasFeedback(type)) return;
//		if (core->HasFeature(GFFlags::ONSCREEN_TEXT)) { owner->overHead.SetText(...); }
//		else { if (owner == trigger) DisplayConstantStringName(strIdx, color, owner);
//		       else DisplayConstantString(strIdx, color, owner); }
//	}
//
// The engine method (core/DisplayMessage.js) was already faithful, but the boot seams the
// callers reached through it were transposed one-argument stand-ins:
//
//	displayMsgAtLocation: (idx, _ft, actor) => emitString(hcString(idx, actor), actor)   // boot.js
//	displayMsgAtLocation: (idx, _container, actor) => emitString(hcString(idx, actor) || …) // boot.js
//
// so the FT gate, the colour and the owner/trigger distinction were dropped, and the
// container seam even re-formatted the string by hand (a hardcoded "Container locked"
// fallback that upstream never had). Callers now go `displaymsg->DisplayMsgAtLocation`
// exactly like Actions.cpp:2634, 4684, 4729, 4762, 4778, 4786, 5846 and Actor.cpp:7615, 7657.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ScriptableType } from "../src/core/Core.js";
import { DisplayMessage, FT, GUIColors } from "../src/core/DisplayMessage.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { HCStrings } from "../src/includes/strrefs.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([n, f]) => [n, f]));

// --- DisplayMessage::DisplayMsgAtLocation dispatch (DisplayMessage.cpp:374–388) -----------

function messageService({ hasFeedback = () => true, onScreen = false } = {}) {
	const calls = [];
	const dm = new DisplayMessage({
		hasFeedback,
		hasFeature: (f) => (onScreen ? f === GFFlags.ONSCREEN_TEXT : false),
		getString: (ref) => `str:${ref}`,
		getHCString: (idx) => 1000 + Number(idx),
	});
	// the dispatch targets (DisplayMessage.cpp:383–387): spy the two limbs
	dm.displayConstantString = (strIdx, color, target) =>
		calls.push(["plain", strIdx, color, target]);
	dm.displayConstantStringName = (strIdx, color, speaker) =>
		calls.push(["named", strIdx, color, speaker]);
	return { dm, calls };
}

test("owner === trigger shows the named form, a different owner the plain form (:383–387)", () => {
	const { dm, calls } = messageService();
	const speaker = { overHead: { setText() {} } };
	dm.displayMsgAtLocation(HCStrings.DoorLocked, FT.MISC, speaker, speaker, GUIColors.WHITE);
	assert.equal(calls.length, 1);
	assert.equal(calls[0][0], "named", "owner == trigger → DisplayConstantStringName");
	assert.equal(calls[0][1], HCStrings.DoorLocked);
	assert.equal(calls[0][2], GUIColors.WHITE, "the colour reaches the display call");

	// DisplayMessage.cpp:383–388 shape: the door is the owner, the actor the trigger. (The
	// cite this comment used to carry pointed past the end of the door source; the
	// owner/trigger split is the DisplayMessage law, not a door-specific one.)
	const door = { overHead: { setText() {} } };
	const actor = { overHead: { setText() {} } };
	calls.length = 0;
	dm.displayMsgAtLocation(HCStrings.DoorLocked, FT.MISC, door, actor);
	assert.equal(calls.length, 1);
	assert.equal(calls[0][0], "plain", "owner != trigger → DisplayConstantString");
	assert.equal(calls[0][3], door, "the owner is the display target, not the trigger");
});

test("the FT type gates the message through core->HasFeedback (:376)", () => {
	const asked = [];
	const { dm, calls } = messageService({ hasFeedback: (t) => (asked.push(t), false) });
	dm.displayMsgAtLocation(HCStrings.DoorLocked, FT.MISC, {}, {});
	assert.deepEqual(asked, [FT.MISC]);
	assert.deepEqual(calls, [], "no feedback channel → no display");
});

test("ONSCREEN_TEXT routes to the owner's overhead and nothing else (:379–381)", () => {
	const { dm, calls } = messageService({ onScreen: true });
	const shown = [];
	const owner = { overHead: { setText: (...a) => shown.push(a) } };
	dm.displayMsgAtLocation(HCStrings.CriticalHit, FT.COMBAT, owner, owner, GUIColors.WHITE);
	assert.equal(shown.length, 1, "the overhead limb received the text");
	assert.equal(shown[0][1], true);
	assert.equal(shown[0][2], true);
	assert.deepEqual(calls, []);
});

// --- the call sites pass upstream's argument tuple --------------------------------------

test("ToggleDoor reports DoorLocked as (FT_MISC, door, actor) (Actions.cpp:2634)", () => {
	const reported = [];
	const door = {
		Flags: 0, // no DOOR_LOCKEDINFOTEXT → the overhead-text branch
		LockedStrRef: -1,
		isOpen: () => true,
		getClosestApproach: (actor) => ({ point: { x: 10, y: 10 }, distance: 5 }),
		tryUnlock: () => false,
		addTrigger: () => {},
	};
	const actor = {
		Type: ScriptableType.ST_ACTOR,
		Pos: { x: 0, y: 0 },
		getGlobalID: () => 42,
		getCurrentArea: () => ({ getDoorByGlobalID: (id) => (id === 42 ? door : null) }),
		setModal: () => {},
		setOrientationFromPoints: () => {},
		releaseCurrentAction: () => {},
	};
	const runtime = {
		maxOperatingDistance: 40,
		displaymsg: {
			displayMsgAtLocation: (...args) => reported.push(args),
			displayStringRef: () => assert.fail("LockedStrRef path not taken"),
		},
		playDefaultSound: () => {},
	};
	handlers.nidspecial9(actor, { int0Parameter: 42 }, runtime);
	assert.equal(reported.length, 1, "one failure message");
	const [strIdx, type, owner, trigger, color] = reported[0];
	assert.equal(strIdx, HCStrings.DoorLocked);
	assert.equal(type, FT.MISC, "FT_MISC, not the old positional actor slot");
	assert.equal(owner, door, "the door owns the text");
	assert.equal(trigger, actor, "the acting actor is the trigger");
	assert.equal(color, undefined, "upstream leaves the default LIGHTGREY colour");
});

// --- Actor::PerformAttack crit feedback (Actor.cpp:7615, 7657) --------------------------

test("PerformAttack's crit messages pass (FT_COMBAT, this, this, WHITE) (Actor.cpp:7657)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const reported = [];
	const target = {
		getStat: () => 0,
		getDefense: () => 10,
		immobile: () => false,
		isInExtendedParty: () => false,
		attackedBy() {},
		getCurrentArea: () => "area",
		getScriptName: () => "TGT",
		getShortName: () => "Tgt",
	};
	const ctx = {
		Modified: {},
		BaseStats: {},
		InParty: 1,
		objects: { LastTarget: 7 },
		area: { getActorByGlobalID: (id) => (id === 7 ? target : null) },
		third: false,
		attackcount: 1,
		attacksperround: 1,
		usedLeftHand: false,
		weaponInfo: [
			{
				extHeader: { Speed: 0, DamageType: 0, DiceThrown: 1, DiceSides: 8, DamageBonus: 0 },
				wflags: 0,
				slot: 0,
			},
			{ extHeader: null },
		],
		Timers: { nextAttack: 0, roundStart: 0, lastAttack: 0 },
		AttackStance: 6,
		fxqueue: {
			hasEffectWithParam: () => false,
			hasEffect: () => false,
			removeAllEffects: () => {},
		},
		PCStats: null,
		getStat: (s) => (s === IE.IE_ETHEREALNESS ? 0 : 0),
		getShortName: () => "atk",
		getScriptName: () => "ATK",
		isDualWielding: () => false,
		getCombatDetails: () => ({ ok: true, toHit: 10, damageBonus: 0, speed: 0, criticalBonus: 0 }),
		luckyRoll: (min, size) => (size === 6 ? 1 : size), // 1d6 → 1, 1d20 → 20 (critical)
		setStance() {},
		playSwingSound() {},
		initRound() {},
		getCurrentArea: () => "area",
		getWeaponRange: () => 100,
		hasSpellState: () => false,
		hasFeat: () => false,
		verbalConstant() {},
		resetState() {},
		svc: () => ({ getTime: () => ({ round_size: 6 }) }),
		useItem() {},
		modifyWeaponDamage: () => ({ damage: 12, critical: true }),
		services: {
			game: {},
			gameData: { getMiscRule: () => 20, getVBData: () => 0 },
			attackRoundSize: 6,
			withinPersonalRange: () => true,
			fxPuppetmarkerRef: -1,
			fxSmiteEvilRef: -1,
			getTokenDictionary: () => new Map(),
			hasFeedback: () => true,
			displayConstantStringName: () => {},
			displaymsg: {
				displayMsgAtLocation: (...args) => reported.push(args),
				displayStringName: () => {}, // the to-hit roll line (Actor.cpp:7601)
			},
		},
	};
	Actor.prototype.performAttack.call(ctx, 1);
	assert.equal(reported.length, 1);
	const [strIdx, type, owner, trigger, color] = reported[0];
	assert.equal(strIdx, HCStrings.CriticalHit);
	assert.equal(type, FT.COMBAT);
	assert.equal(owner, ctx, "the attacker owns its crit text");
	assert.equal(trigger, ctx);
	assert.equal(color, GUIColors.WHITE);
});

// --- boot: no transposed stand-in survives ---------------------------------------------

const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

test("a booted engine reaches DisplayMsgAtLocation through the engine DisplayMessage", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = gameFolder("bg2-demo/game/");
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const services = eng.game.services;
	assert.equal(typeof services.displaymsg.displayMsgAtLocation, "function");
	assert.equal(
		services.displayMsgAtLocation,
		undefined,
		"the transposed actor-services stand-in is gone",
	);
	const runtime = eng.scriptRuntime;
	assert.ok(runtime, "the script runtime is reachable");
	assert.equal(
		runtime.displayMsgAtLocation,
		undefined,
		"the transposed action-services stand-in is gone",
	);
	assert.equal(typeof runtime.displaymsg.displayMsgAtLocation, "function");
	// the engine method runs, not a formatter: owner == trigger picks the named limb
	// (DisplayMessage.cpp:383–384) and the text reaches the host sink.
	const said = [];
	eng.onDisplayString = (text) => said.push(text);
	const dm = services.displaymsg;
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TESTY" });
	dm.displayMsgAtLocation(HCStrings.DoorLocked, FT.MISC, pc, pc, GUIColors.WHITE);
	assert.equal(said.length, 1, "the engine's DisplayMsgAtLocation displayed the line");
});
