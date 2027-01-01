// r1853 — the GSUtils tail that no test named (Phase 4 §7.2 item 2):
//   PlaySequenceCore (GSUtils.cpp:292–351), AmbientActivateCore (:2130–2152),
//   InterruptSpellcasting (:2191–2233) and the MoveNearerTo point overload (:1648–1682).
// The other four untested exports (findOffScreenPoint, scriptTravelPending,
// moveActorWithTravelEffect, beginDialog) are pinned in r1854.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, getDebugModes, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE_ANI } from "../src/core/CharAnimations.js";
import {
	ambientActivateCore,
	interruptSpellcasting,
	MNT,
	moveNearerToPoint,
	playSequenceCore,
} from "../src/core/GameScript/GSUtils.js";
import { setAmbientManager } from "../src/core/Interface.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import {
	AnimationFlags,
	AreaAnimationFlags,
	GFFlags,
	GUIColors,
	HCStrings,
	IE,
	IF,
	ScriptableType,
	setBits,
} from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	const writer = {
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

const ST_ACTOR = ScriptableType.ST_ACTOR;

function seqActor(stanceFrames) {
	const calls = { stances: [], waits: [] };
	const actor = {
		Type: ST_ACTOR,
		Name: "Tester",
		setStance(value) {
			calls.stances.push(value);
		},
		setWait(value) {
			calls.waits.push(value);
		},
		getOrientation: () => 8,
		getAnims: () => ({
			getAnimation: () => (stanceFrames ? [stanceFrames] : []),
		}),
	};
	return { actor, calls };
}

function seqRuntime(actor, { oneByteAnimid = false, log } = {}) {
	return {
		matching: { getScriptableFromObject: () => actor },
		hasFeature: (f) => oneByteAnimid && f === GFFlags.ONE_BYTE_ANIMID,
		timeStruct: { defaultTicksPerSec: 15 },
		log,
	};
}

test("PlaySequenceCore swaps AWAKE/EMERGE in iwd2 and waits one cycle (GSUtils.cpp:292–351)", () => {
	const frames = { getFrameCount: () => 8, fps: 10 };
	const { actor, calls } = seqActor(frames);
	playSequenceCore(
		{ Type: ST_ACTOR },
		{ objects: [null, { objectNameVar: "anyone" }] },
		IE_ANI.AWAKE,
		seqRuntime(actor),
	);
	assert.deepEqual(calls.stances, [IE_ANI.EMERGE], "AWAKE and EMERGE are reversed upstream");
	assert.deepEqual(calls.waits, [Math.trunc((8 * 15) / 10)], "frames * ticksPerSec / fps");

	const second = seqActor(frames);
	playSequenceCore(
		{ Type: ST_ACTOR },
		{ objects: [null, { objectNameVar: "anyone" }] },
		IE_ANI.EMERGE,
		seqRuntime(second.actor),
	);
	assert.deepEqual(second.calls.stances, [IE_ANI.AWAKE]);

	const third = seqActor(frames);
	playSequenceCore(
		{ Type: ST_ACTOR },
		{ objects: [null, { objectNameVar: "anyone" }] },
		IE_ANI.READY,
		seqRuntime(third.actor),
	);
	assert.deepEqual(third.calls.stances, [IE_ANI.READY], "every other stance passes through");
});

test("PlaySequenceCore keeps PST non-blocking and logs a missing stance animation (GSUtils.cpp:336–351)", () => {
	const { actor, calls } = seqActor(null);
	const logs = [];
	playSequenceCore(
		{ Type: ST_ACTOR },
		{ objects: [null, { objectNameVar: "anyone" }] },
		IE_ANI.READY,
		seqRuntime(actor, { log: (level, message) => logs.push(`${level} ${message}`) }),
	);
	assert.deepEqual(calls.stances, [IE_ANI.READY]);
	assert.deepEqual(calls.waits, [], "a missing stance animation must not set a wait");
	assert.equal(logs.length, 1);
	assert.match(logs[0], /warning .*stance animation .* missing for Tester/);

	const pst = seqActor({ getFrameCount: () => 8, fps: 10 });
	playSequenceCore(
		{ Type: ST_ACTOR },
		{ objects: [null, { objectNameVar: "anyone" }] },
		IE_ANI.READY,
		seqRuntime(pst.actor, { oneByteAnimid: true }),
	);
	assert.deepEqual(pst.calls.stances, [IE_ANI.READY]);
	assert.deepEqual(pst.calls.waits, [], "ONE_BYTE_ANIMID keeps the action non-blocking");
});

test("PlaySequenceCore falls back to an area animation when the object resolves to nothing", () => {
	const seen = {};
	const anim = {
		sequence: null,
		frame: 5,
		animation: { length: 4 },
		initAnimation() {
			seen.inited = true;
		},
	};
	const sender = {
		Type: ST_ACTOR,
		getCurrentArea: () => ({ getAnimation: (name) => (name === "anim1" ? anim : null) }),
	};
	const runtime = { matching: { getScriptableFromObject: () => null } };
	playSequenceCore(sender, { objects: [null, { objectNameVar: "anim1" }] }, 7, runtime);
	assert.deepEqual([anim.sequence, anim.frame, anim.animation.length], [7, 0, 0]);
	assert.equal(seen.inited, true);

	// A non-actor target resolves but does nothing.
	const area = { Type: ScriptableType.ST_AREA };
	playSequenceCore(sender, { objects: [null, { objectNameVar: "x" }] }, IE_ANI.READY, {
		matching: { getScriptableFromObject: () => area },
	});
});

test("AmbientActivateCore flips the area-animation flags or falls back to the ambient manager (GSUtils.cpp:2162–2184)", () => {
	const frames = [{ flags: 0 }, { flags: AnimationFlags.Once }];
	const anim = { flags: 0, animation: frames };
	const sender = { getCurrentArea: () => ({ getAnimation: () => anim }) };
	ambientActivateCore(
		sender,
		{ variable0Parameter: "a", objects: [null, { objectName: "sound_portal" }] },
		true,
		{},
	);
	assert.equal(anim.flags & AreaAnimationFlags.Active, AreaAnimationFlags.Active);
	assert.deepEqual(
		frames.map((f) => f.flags & AnimationFlags.Active),
		[AnimationFlags.Active, AnimationFlags.Active],
	);
	ambientActivateCore(
		sender,
		{ variable0Parameter: "a", objects: [null, { objectName: "sound_portal" }] },
		false,
		{},
	);
	assert.equal(anim.flags & AreaAnimationFlags.Active, 0);
	assert.deepEqual(
		frames.map((f) => f.flags & AnimationFlags.Active),
		[0, 0],
	);

	// No matching animation: the iwd2 sound_portal path goes to the ambient manager.
	const calls = [];
	const empty = { getCurrentArea: () => ({ getAnimation: () => null }) };
	// core->GetAmbientManager() (GSUtils.cpp:2170) is the Interface store; the runtime member
	// this test used to set was one nothing in the engine sets (CHU-96).
	const runtime = {};
	setAmbientManager({
		activateName: (name) => calls.push(["activate", name]),
		deactivateName: (name) => calls.push(["deactivate", name]),
	});
	const act = { variable0Parameter: "a", objects: [null, { objectName: "sound_portal" }] };
	try {
		ambientActivateCore(empty, act, true, runtime);
		ambientActivateCore(empty, act, false, runtime);
	} finally {
		setAmbientManager(null);
	}
	assert.deepEqual(calls, [
		["activate", "sound_portal"],
		["deactivate", "sound_portal"],
	]);
});

function caster(over) {
	return {
		Type: ST_ACTOR,
		InParty: false,
		InterruptCasting: false,
		objects: { LastSpellTarget: 0 },
		SpellResRef: "SPWI110",
		stances: [],
		setStance(v) {
			this.stances.push(v);
		},
		...over,
	};
}

test("InterruptSpellcasting reports the disruption and never touches a valid target (GSUtils.cpp:2220–2238)", () => {
	const messages = [];
	const runtime = {
		displaymsg: {
			displayConstantString: (...a) => messages.push(["plain", ...a]),
			displayConstantStringName: (...a) => messages.push(["named", ...a]),
		},
		displayStringCoreVC: (...a) => messages.push(["vc", ...a]),
	};
	const hit = caster({ InterruptCasting: true, InParty: true });
	assert.equal(interruptSpellcasting(hit, runtime), true);
	assert.deepEqual(messages[0], ["plain", HCStrings.SpellDisrupted, GUIColors.WHITE, hit]);
	assert.equal(messages[1][0], "vc");
	const npc = caster({ InterruptCasting: true });
	assert.equal(interruptSpellcasting(npc, runtime), true);
	assert.deepEqual(messages[2], ["named", HCStrings.SpellFailed, GUIColors.WHITE, npc]);
	assert.equal(interruptSpellcasting({ Type: ScriptableType.ST_AREA }, runtime), false);
	// No LastSpellTarget at all: nothing to abort.
	assert.equal(interruptSpellcasting(caster({ InterruptCasting: false }), runtime), false);
});

test("InterruptSpellcasting aborts only a dead, unfrozen-or-petrified target whose spell targets the dead (GSUtils.cpp:2240–2262)", () => {
	const freed = [];
	const make = ({ state, target = 3, ext = true, spl = true, inParty = false }) => {
		const actor = caster({ objects: { LastSpellTarget: 77 }, InParty: inParty });
		const gameData = {
			getSpell: () =>
				spl
					? {
							getExtHeader: () => (ext ? { Target: target } : null),
						}
					: null,
			freeSpell: (s, name) => freed.push(name),
		};
		actor.getStat = (stat) => state;
		return {
			runtime: {
				matching: { game: { getActorByGlobalID: () => ({ getStat: (s) => state }) } },
				gameData,
				autopause: () => freed.push("autopause"),
			},
			actor,
		};
	};

	// Alive target → no interruption.
	assert.equal(interruptSpellcasting(make({ state: 0 }).actor, make({ state: 0 }).runtime), false);
	// Dead but also confused (bit outside the petrified|frozen mask) → no interruption.
	const confused = make({ state: IE.STATE_DEAD | IE.STATE_CONFUSED });
	assert.equal(interruptSpellcasting(confused.actor, confused.runtime), false);
	// No spell resource → warning, false.
	const noSpell = make({ state: IE.STATE_DEAD, spl: false });
	const logs = [];
	noSpell.runtime.log = (level, message) => logs.push(`${level} ${message}`);
	assert.equal(interruptSpellcasting(noSpell.actor, noSpell.runtime), false);
	assert.match(logs[0], /warning Cast spell SPWI110 not found/);
	// Upstream's `invalidTarget` means "this cast would be wasted on a dead target":
	// the ext header's Target is NOT TARGET_DEAD, so the cast is aborted — released,
	// autopaused and the caster is put back to READY.
	freed.length = 0;
	const wasted = make({ state: IE.STATE_DEAD, target: 1, inParty: true });
	assert.equal(interruptSpellcasting(wasted.actor, wasted.runtime), true);
	assert.deepEqual(freed, ["SPWI110", "autopause"], "the cache ref is released (GSUtils.cpp:2255)");
	assert.deepEqual(wasted.actor.stances, [IE_ANI.READY]);
	// A spell that legitimately targets the dead (TARGET_DEAD = 3) is released and left
	// alone: still false, no autopause, no stance change.
	freed.length = 0;
	const intended = make({ state: IE.STATE_DEAD, target: 3 });
	assert.equal(interruptSpellcasting(intended.actor, intended.runtime), false);
	assert.deepEqual(freed, ["SPWI110"]);
	assert.deepEqual(intended.actor.stances, []);
});

test("MoveNearerTo point overload: not an actor, unreachable with NoRelease, or release (GSUtils.cpp:1682–1716)", () => {
	const logs = [];
	const notActor = {
		Type: ScriptableType.ST_AREA,
		released: false,
		releaseCurrentAction() {
			this.released = true;
		},
	};
	const none = {
		log: (level, message) => logs.push(`${level} ${message}`),
		gameControl: { shouldRun: () => false },
	};
	assert.equal(moveNearerToPoint(notActor, { x: 1, y: 1 }, 4, 0, none), 0);
	assert.equal(notActor.released, true);
	assert.match(logs[0], /error MoveNearerTo only works with actors/);

	const makeActor = (walkOk) => ({
		Type: ST_ACTOR,
		Destination: { equals: () => false },
		moved: 0,
		released: false,
		inMove() {
			return walkOk && this.moved > 0;
		},
		walkTo(p, flags, distance) {
			this.moved++;
			this.walkArgs = [p, flags, distance];
		},
		releaseCurrentAction() {
			this.released = true;
		},
	});
	// Reachable: walkTo with NORETICLE|RUNNING, no release, MNT.None.
	const ok = makeActor(true);
	assert.equal(
		moveNearerToPoint(ok, { x: 5, y: 6 }, 7, 0, { gameControl: { shouldRun: () => true } }),
		0,
	);
	assert.deepEqual(ok.walkArgs, [{ x: 5, y: 6 }, IF.NORETICLE | IF.RUNNING, 7]);
	assert.equal(ok.released, false);
	// Unreachable with NoRelease: the caller gets the flags back and nothing is released.
	const stuck = makeActor(false);
	assert.equal(moveNearerToPoint(stuck, { x: 5, y: 6 }, 7, MNT.NoRelease, none), MNT.NoRelease);
	assert.equal(stuck.released, false);
	// Unreachable without NoRelease: give up.
	const giveUp = makeActor(false);
	assert.equal(moveNearerToPoint(giveUp, { x: 5, y: 6 }, 7, 0, none), 0);
	assert.equal(giveUp.released, true);
});

test("MoveNearerTo logs only when the pathfinder channel is on and the action is released", () => {
	const actor = new Actor();
	actor.setScriptName("approacher");
	actor.setPos(new Point(10, 20));
	actor.walkScale = 0;
	const destination = new Point(40, 60);
	const previous = getDebugModes();
	try {
		setDebugMode(DebugMode.PATHFINDER, BitOp.SET);
		actor.CurrentAction = { actionID: 42 };
		const held = captureLogs(() => moveNearerToPoint(actor, destination, 7, MNT.NoRelease, {}));
		assert.equal(held.result, MNT.NoRelease);
		assert.equal(actor.CurrentAction.actionID, 42);
		assert.doesNotMatch(held.lines.join("\n"), /ACTION ABANDON/);

		const released = captureLogs(() => moveNearerToPoint(actor, destination, 7, 0, {}));
		assert.equal(actor.CurrentAction, null);
		assert.match(
			released.lines.join("\n"),
			/approacher: ACTION ABANDON, not moving after WalkTo, releasing actionID=42 \(at \(10,20\), dest=\(40,60\), dist=50, wanted=7, state=0\)/,
		);

		setDebugMode(0, BitOp.SET);
		actor.CurrentAction = { actionID: 43 };
		const silent = captureLogs(() => moveNearerToPoint(actor, destination, 7, 0, {}));
		assert.equal(actor.CurrentAction, null);
		assert.doesNotMatch(silent.lines.join("\n"), /ACTION ABANDON/);
	} finally {
		setDebugMode(previous, BitOp.SET);
	}
});
