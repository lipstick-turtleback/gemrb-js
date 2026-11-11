// Round 102: the web Game Log warning census — every opcode whose absence
// generated a "no handler for action" WARNING during the AR0602–AR0607
// scripted boot, now ported in script-actions.js. GemRB law is cited with
// the code; these tests pin the observable sim contract: the PlayDead raw
// int0-tick countdown with the DIE→GET_UP stance flip, the EscapeAreaCore
// walk-then-escape hold with the 100-tick escape hatch and the BG2
// 40-px MAX_OPERATING_DISTANCE gate (GameScript.cpp:53 — AreaOverride=0
// on BG2, unhardcoded/bg2/gemrb.ini), the TriggerActivation
// deactivate/re-arm flag law plus the verbatim "No Trigger Named" warning,
// DestroyAllEquipment's empty-hands + LostItem console line, MoveBetweenAreas'
// loaded/unloaded split, MoveGlobalsTo's retarget limb, the RandomWalk
// one-step-per-hold release, HideGUI/UnhideGUI controlStatus (Game.h:73),
// the PlaySound seam, and CreateVisualEffectObject's silent miss
// (Actions.cpp:1970). The numeric bindings below use the real demo
// ACTION.ids values (26/40/49/85/108/176/177/200/202/203/223/225/272/273/
// 276/277/286/287/290/310) — the GRB_TEST_DATA block at the tail proves
// them against the chitin table and re-runs the full AR0602 boot with its
// real script targets, treasure repair and spell presentation cues.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LOG_LEVEL, mainLogger, parse2da } from "@grb/core";
import {
	ANI,
	CS_HIDEGUI,
	IF_REALLYDIED,
	TRAP_RESET,
	TRAVEL_DEACTIVATED,
} from "../src/constants.js";
import {
	bindTriggerIds,
	buildScriptRegistry,
	DS_CONSOLE,
	DS_NONAME,
	Game,
	HC,
	makeItemProbe,
	RandomTreasure,
	registerTrigger,
	Scriptable,
	STAT,
	StatTable,
	TYPE,
} from "../src/index.js";

// Real demo-disc ACTION.ids values (proven in the GRB_TEST_DATA block at
// the tail), used as the synthetic bindings so dispatch goes through the
// numeric path like a shipped script. RandomRun, FadeToAndFromColor and
// EscapeAreaObjectNoSee ship no chitin rows (name-only via the shared
// handlers); MoveBetweenAreasEffect shares id 225 with MoveBetweenAreas.
const ACT_IDS = [
	"26 PlaySound(S:ResRef*,I:Type*)",
	"40 PlayDead(I:Time*)",
	"49 MoveViewPoint(R:Position*,I:Time*)",
	"85 RandomWalk(I:Radius*)",
	"108 EscapeArea(S:Area*,P:Destination*,I:Wait*)",
	"110 LeaveAreaLUA(S:Area*,S:Parchment*,P:Point*,I:Face*)",
	"114 ForceSpellPoint(P:Target,I:Spell*Spell)",
	"164 AddExperienceParty(I:XP*)",
	"176 EscapeAreaDestroy(I:Wait*)",
	"177 TriggerActivation(O:Object*,I:State*Boolean)",
	"183 MultiPlayerSync()",
	"189 LeaveAreaLUAPanic(S:Area*,S:Parchment*,P:Point*,I:Face*)",
	"190 SaveGame(I:Slot*)",
	"200 RandomWalkContinuous(I:Radius*)",
	"202 FadeToColor(R:Color*,I:Time*)",
	"203 FadeFromColor(R:Color*,I:Time*)",
	"223 DestroyAllEquipment",
	"225 MoveBetweenAreas(S:Area*,P:Location*,I:Face*)",
	"254 ScreenShake(P:Point*,I:Duration*)",
	"272 CreateVisualEffect(S:VEF*,I:Duration*,R:Position*)",
	"273 CreateVisualEffectObject(S:VEF*,O:Target*)",
	"276 EscapeAreaNoSee(S:Area*,P:Destination*,I:Wait*)",
	"277 EscapeAreaObject(S:Area*,P:Destination*,I:Wait*)",
	"286 HideGUI",
	"287 UnhideGUI",
	"290 PlayDeadInterruptible(I:Time*)",
	"310 MoveGlobalsTo(S:Area*,S:Area*,P:Location*)",
	"319 ForceSpellPointRange(P:Target,I:Spell*Spell)",
];

const registry = buildScriptRegistry({
	actionIdsText: ACT_IDS.join("\n"),
	triggerIdsText: "0 True()\n42 Reset()",
});

/** Dispatch an action by numeric id through the bound handler. */
const run = (id, action, owner, world, entry = { action }) =>
	registry.actionsById.get(id)({ action: { id, ...action }, owner, world, entry });

/** Capture every mainLogger line at ≥ MESSAGE for the duration of fn. */
function captureLogs(fn, level = LOG_LEVEL.WARNING) {
	const sink0 = mainLogger.sink;
	const level0 = mainLogger.getLevel();
	const lines = [];
	mainLogger.sink = (entry) => lines.push({ level: entry.level, text: entry.text });
	mainLogger.setLevel(level);
	try {
		fn();
	} finally {
		mainLogger.sink = sink0;
		mainLogger.setLevel(level0);
	}
	return lines;
}

const fakeMovable = () => ({
	inMove: false,
	destination: null,
	walks: [],
	stops: [],
	walkTo(goal) {
		this.inMove = true;
		this.destination = { ...goal };
		this.walks.push({ ...goal });
		return true;
	},
	stop(reason) {
		this.inMove = false;
		this.stops.push(reason);
	},
	unstamp() {
		this.unstamped = (this.unstamped ?? 0) + 1;
	},
});

const actor = (opts = {}) =>
	Object.assign(new Scriptable({ type: TYPE.ACTOR }), { pos: { x: 0, y: 0 }, ...opts });

const fakeWorld = (opts = {}) => ({
	scriptRegistry: registry,
	party: [],
	maps: [],
	rng: () => 0.5,
	thieving: { strings: (hc) => hc },
	msgs: [],
	sounds: [],
	onDisplayString: (m) => opts.msgs.push(m),
	onPlaySound: (s) => opts.sounds.push(s),
	...opts,
});

test("AddExperienceParty divides signed XP among living members and honors the class cap", () => {
	const game = new Game();
	const actor = new Scriptable();
	actor.classId = 4;
	actor.stats = new StatTable();
	const dead = new Scriptable();
	dead.internalFlags |= IF_REALLYDIED;
	game.party = [actor, dead];
	const tables = {
		clastext: parse2da("2DA V1.0\n0\nCLASSID\nTHIEF 4"),
		xpcap: parse2da("2DA V1.0\n0\nVALUE\nTHIEF 10"),
	};
	game.tableLoader = { peek: (name) => tables[name] };
	const award = (int0) => run(164, { int0 }, actor, game);
	award(-20);
	assert.equal(actor.stats.getBase(STAT.XP), -20 >>> 0);
	award(25);
	assert.equal(actor.stats.getBase(STAT.XP), 5);
	award(25);
	assert.equal(actor.stats.getBase(STAT.XP), 10);
	assert.equal(dead.xp, undefined);
});

/* ---------------------------------------------------------------------------
 * TriggerActivation — Actions.cpp:535–559
 * ------------------------------------------------------------------------- */

test("TriggerActivation deactivates and re-arms the named travel region on both flag views", () => {
	const ip = { name: "Exit01", flags: 0, globalId: 7 };
	const region = { name: "exit01", flags: 0 };
	const owner = actor({
		map: { infoPoints: [ip], travelRegions: [region] },
		added: [],
		addTrigger(id, param) {
			this.added.push({ id, param });
		},
	});
	const world = fakeWorld();
	// Deactivate limb (Actions.cpp:555–557): int0 0 → TRAP_DEACTIVATED set.
	assert.equal(run(177, { int0: 0, objects: [null, { name: "Exit01" }] }, owner, world), "done");
	assert.equal(ip.flags & TRAVEL_DEACTIVATED, TRAVEL_DEACTIVATED);
	assert.equal(region.flags, ip.flags); // area-boot keeps the copies in sync
	// Re-arm limb (:549–554): clear TRAP_DEACTIVATED; no TRAP_RESET bit →
	// no re-trap, so no trigger_reset entry.
	assert.equal(run(177, { int0: 1, objects: [null, { name: "EXIT01" }] }, owner, world), "done");
	assert.equal(ip.flags & TRAVEL_DEACTIVATED, 0);
	assert.deepEqual(owner.added, []);
	// TRAP_RESET (Scriptable.h:49) re-traps unconditionally, but the
	// trigger_reset event is only posted when "Reset" is a bound opcode —
	// the documented sim deviation (the base registry has no Reset handler,
	// so the event never arrives and addTrigger is skipped).
	ip.flags |= TRAP_RESET;
	assert.equal(run(177, { int0: 1, objects: [null, { name: "Exit01" }] }, owner, world), "done");
	assert.deepEqual(owner.added, []);
	assert.equal(ip.trapped, 1);
	// With a Reset binding (as bindTriggerIds would make from TRIGGER.ids),
	// the re-arm posts trigger_reset on the region's globalId.
	const rearm = buildScriptRegistry({ actionIdsText: ACT_IDS.join("\n"), triggerIdsText: "" });
	registerTrigger(rearm, "Reset", () => true);
	bindTriggerIds(rearm, { symbolToValue: new Map([["Reset()", 42]]) });
	assert.equal(
		run(
			177,
			{ int0: 1, objects: [null, { name: "Exit01" }] },
			owner,
			fakeWorld({ scriptRegistry: rearm }),
		),
		"done",
	);
	assert.deepEqual(owner.added, [{ id: 42, param: 7 }]);
});

test("TriggerActivation on a missing trigger warns with GemRB's verbatim line", () => {
	const owner = actor({ map: { infoPoints: [], travelRegions: [] } });
	const lines = captureLogs(() =>
		run(177, { int0: 1, objects: [null, { name: "Nowhere" }] }, owner, fakeWorld()),
	);
	assert.equal(lines.length, 1);
	assert.equal(lines[0].level, LOG_LEVEL.WARNING);
	assert.ok(lines[0].text.includes('Script error: No Trigger Named "Nowhere"'), lines[0].text);
	// Actions.cpp:538–542: an unresolvable object falls back to
	// string0Parameter as the warned name.
	const fallback = captureLogs(() =>
		run(177, { int0: 1, str0: "Rielevdeadtrigger" }, owner, fakeWorld()),
	);
	assert.ok(fallback[0].text.includes('No Trigger Named "Rielevdeadtrigger"'), fallback[0].text);
});

/* ---------------------------------------------------------------------------
 * DestroyAllEquipment — Actions.cpp:3913–3917 + Inventory.cpp:479–527
 * ------------------------------------------------------------------------- */

test("DestroyAllEquipment empties the pack and prints the ownerless LostItem console line for party members", () => {
	const pc = actor({
		isPC: true,
		inv: {
			items: [
				{ resref: "SW1H01", flags: 0 },
				{ resref: "POTN02", flags: 0 },
			],
		},
	});
	const world = fakeWorld({ party: [pc], msgs: [] });
	assert.equal(run(223, {}, pc, world), "done");
	assert.deepEqual(pc.inv.items, []);
	// HC.LostItem (21) via DisplayMsgCentered → console + nameless (flags 20).
	assert.deepEqual(world.msgs, [
		{
			owner: null,
			strref: HC.LostItem,
			text: undefined,
			param: undefined,
			flags: DS_CONSOLE | DS_NONAME,
		},
	]);
	// An empty pack loses nothing → no message (Inventory.cpp:522–524).
	assert.equal(run(223, {}, pc, world), "done");
	assert.deepEqual(world.msgs.length, 1);
	// A non-party actor's loss stays silent (the `Owner->InParty` limb).
	const thief = actor({ inv: { items: [{ resref: "ARROW01", flags: 0 }] } });
	const world2 = fakeWorld({ msgs: [] });
	assert.equal(run(223, {}, thief, world2), "done");
	assert.deepEqual(thief.inv.items, []);
	assert.deepEqual(world2.msgs, []);
	// No inventory at all (container-shaped owner) → silent release.
	assert.equal(run(223, {}, actor({ inv: undefined }), fakeWorld({ msgs: [] })), "done");
});

/* ---------------------------------------------------------------------------
 * PlayDead — Actions.cpp:3304–3346
 * ------------------------------------------------------------------------- */

test("PlayDead holds int0 raw ticks per action re-execution, then GET_UP and release", () => {
	const pc = actor();
	const world = fakeWorld();
	const action = { id: 40, int0: 3 };
	const entry = { action };
	// Pass 1 arms CurrentActionTicks = int0 raw (Actions.cpp:3315) and the
	// DIE stance, then this same pass decrements — GemRB's order.
	assert.equal(run(40, action, pc, world, entry), undefined);
	assert.equal(pc.stance, ANI.DIE);
	assert.equal(pc.actionState, 2);
	// Passes 2–3 keep holding with one decrement each.
	assert.equal(run(40, action, pc, world, entry), undefined);
	assert.equal(pc.actionState, 1);
	assert.equal(run(40, action, pc, world, entry), undefined);
	assert.equal(pc.actionState, 0);
	// Pass 4 (state zero): GET_UP + release (Actions.cpp:3316–3321).
	assert.equal(run(40, action, pc, world, entry), "done");
	assert.equal(pc.stance, ANI.GET_UP);
	assert.equal(pc.actionState, undefined);
	// A second PlayDead re-arms from scratch on the same shared entry.
	assert.equal(run(40, action, pc, world, entry), undefined);
	assert.equal(pc.stance, ANI.DIE);
	assert.equal(pc.actionState, 2);
	// int0 = 0 never arms → immediate release with the GET_UP stance.
	const idle = actor({ stance: ANI.READY });
	assert.equal(run(40, { id: 40, int0: 0 }, idle, world), "done");
	assert.equal(idle.stance, ANI.GET_UP);
	// PlayDeadInterruptible shares the body (the pair's only diff is the
	// interruptibility flag, which our permissive model already matches).
	const shared = actor();
	assert.equal(run(290, { id: 290, int0: 2 }, shared, world), undefined);
	assert.equal(shared.actionState, 1);
	// Non-Actor owner: cast guard releases (Actions.cpp:3308).
	const chest = new Scriptable({ type: TYPE.CONTAINER });
	chest.released = 0;
	chest.releaseCurrentAction = () => {
		chest.released++;
	};
	assert.equal(run(40, { id: 40, int0: 3 }, chest, world), "done");
	assert.equal(chest.released, 1);
	assert.equal(chest.actionState, undefined);
});

/* ---------------------------------------------------------------------------
 * MoveBetweenAreas + MoveBetweenAreasEffect — Actions.cpp:2671–2686,
 * GSUtils.cpp:1382–1418
 * ------------------------------------------------------------------------- */

test("MoveBetweenAreas moves to a loaded destination or stages the transfer", () => {
	const dest = { id: "AR0700", moves: [] };
	const src = {
		id: "AR0602",
		moves: [],
		moveActorTo(actor2, destMap, opts) {
			this.moves.push({ actor: actor2, dest: destMap, opts });
		},
	};
	const pc = actor({ map: src, movable: fakeMovable(), stance: ANI.DIE });
	const pending = [];
	const world = fakeWorld({
		maps: [src, dest],
		msgs: [],
		deferAreaTransfer: (...args) => pending.push(args),
	});
	assert.equal(run(225, { str0: "ar0700", x: 100, y: 200, int0: 5 }, pc, world), "done");
	assert.deepEqual(src.moves, [{ actor: pc, dest, opts: { pos: { x: 100, y: 200 }, face: 5 } }]);
	// GSUtils.cpp:1411 SetStance(IE_ANI_READY) on the loaded limb.
	assert.equal(pc.stance, ANI.READY);
	const lost = actor({ map: src, areaId: "AR0602", movable: fakeMovable() });
	assert.equal(run(225, { str0: "NOWHERE", x: 1, y: 2 }, lost, world), "done");
	assert.deepEqual(pending, [[lost, "NOWHERE", { x: 1, y: 2 }, -1]]);
	// MoveBetweenAreasEffect (the disc's id-225 twin) travels identically;
	// the str1 visual is the op-215-class presentation skip.
	const twin = actor({ map: src });
	assert.equal(run(225, { str0: "ar0700", str1: "efx0004", x: 0, y: 0 }, twin, world), "done");
	assert.equal(src.moves.length, 2);
});

test("LeaveAreaLUA stages party travel and Panic only records the loading artwork", () => {
	const pc = actor({ map: { id: "AR0602" } });
	const requests = [];
	const world = fakeWorld({
		party: [pc],
		onScriptedAreaTransfer: (request) => requests.push(request),
	});
	const action = { str0: "ar0603", str1: "load0603", x: 516, y: 2929, int0: 12 };
	assert.equal(run(189, action, pc, world), "done");
	assert.equal(world.loadMos, "load0603");
	assert.deepEqual(requests, []);
	assert.equal(run(110, { ...action, str1: "" }, pc, world), "done");
	assert.deepEqual(requests, [
		{ actor: pc, dest: "AR0603", pos: { x: 516, y: 2929 }, face: 12, adjust: true },
	]);
	assert.equal(pc.map.id, "AR0602");
});

test("MoveGlobalsTo moves party members and retargets or retires other loaded actors", () => {
	const ar1 = {
		id: "AR0602",
		moves: [],
		actors: [],
		moveActorTo(a, d, opts) {
			this.moves.push({ a, d, opts });
		},
	};
	const ar2 = { id: "AR0700", moves: [], actors: [] };
	const pc = actor({ areaId: "ar0602", isPC: true, map: ar1 });
	const guest = actor({ areaId: "AR0602", map: ar1, movable: fakeMovable() });
	const far = actor({ areaId: "AR0606", map: { id: "AR0606", actors: [] } });
	ar1.actors.push(pc, guest);
	const world = fakeWorld({ party: [pc], maps: [ar1, ar2] });
	assert.equal(run(310, { str0: "AR0602", str1: "AR0700", x: 7, y: 9 }, null, world), "done");
	// Party member → the GSUtils MoveBetweenAreasCore limb.
	assert.equal(ar1.moves[0].a, pc);
	// A non-party actor with a loaded destination also travels.
	assert.equal(ar1.moves[1].a, guest);
	assert.deepEqual(ar1.moves[0].opts, { pos: { x: 7, y: 9 }, face: -1 });
	// An actor whose AreaName does not match is untouched.
	assert.equal(far.destroyed, undefined);
	// Retarget limb (:716–719): destination absent → retarget + retire.
	const ar3 = { id: "AR0606", moves: [], actors: [], moveActorTo() {} };
	const stranded = actor({ areaId: "AR0606", map: ar3, movable: fakeMovable() });
	ar3.actors.push(stranded);
	assert.equal(
		run(310, { str0: "ar0606", str1: "NOWHERE", x: 0, y: 0 }, null, fakeWorld({ maps: [ar3] })),
		"done",
	);
	assert.equal(stranded.areaName, "NOWHERE");
	assert.equal(stranded.destroyed, true);
});

/* ---------------------------------------------------------------------------
 * EscapeArea family — Actions.cpp:6234–6338 + GSUtils.cpp:1007–1042
 * ------------------------------------------------------------------------- */

const escapeWorld = (opts = {}) => {
	const dest = { id: "AR0700", moves: [] };
	const map = {
		id: "AR0602",
		travelRegions: [
			{
				name: "Door05",
				polygon: [
					{ x: 100, y: 90 },
					{ x: 140, y: 90 },
					{ x: 140, y: 110 },
				],
			},
		],
		moves: [],
		moveActorTo(a, d, o) {
			this.moves.push({ a, d, o });
		},
	};
	return { map, dest, world: fakeWorld({ maps: [map, dest], ...opts }) };
};

test("EscapeArea walks to the nearest travel-region centroid, then escapes", () => {
	const { map, world } = escapeWorld();
	// Centroid of the triangle above: (126.67, 96.67).
	const npc = actor({ map, pos: { x: 900, y: 900 }, movable: fakeMovable() });
	const entry = {};
	assert.equal(run(108, {}, npc, world, entry), undefined);
	assert.equal(npc.movable.walks.length, 1);
	assert.ok(Math.abs(npc.movable.walks[0].x - 380 / 3) < 1e-9);
	// Re-consult while still walking toward the same point: no re-issue,
	// still held (GSUtils.cpp:1009–1026 walking limb).
	npc.movable.inMove = true;
	npc.ticks = 10;
	assert.equal(run(108, {}, npc, world, entry), undefined);
	assert.equal(npc.movable.walks.length, 1);
	// Arrive (within MAX_OPERATING_DISTANCE = 40 px, GameScript.cpp:53) →
	// the inline DestroySelf follow-up (:1038): retired, queue wiped.
	npc.movable.inMove = false;
	npc.pos = { x: 126, y: 96 };
	assert.equal(run(108, {}, npc, world, entry), "done");
	assert.equal(npc.destroyed, true);
	assert.deepEqual(npc.movable.stops, ["destroyed"]);
	assert.equal(npc.actionQueue.length, 0);
	assert.equal(entry.escapeStartTick, undefined);
});

test("EscapeArea moves instead of destroying with an area operand, arming Wait from int2", () => {
	const { map, dest, world } = escapeWorld();
	const npc = actor({ map, pos: { x: 900, y: 900 }, movable: fakeMovable(), waitCounter: 0 });
	const entry = {};
	assert.equal(
		run(108, { str0: "AR0700", int0: 5, int1: 6, int2: 12 }, npc, world, entry),
		undefined,
	);
	// Arrive immediately this time.
	npc.pos = { x: 126, y: 96 };
	assert.equal(run(108, { str0: "AR0700", int0: 5, int1: 6, int2: 12 }, npc, world, entry), "done");
	// EscapeAreaMove limb (Actions.cpp:6252): destination from int0/int1,
	// wait from int2 → SetWait → waitCounter armed, then the move limb.
	assert.equal(npc.waitCounter, 12);
	assert.deepEqual(map.moves[0], { a: npc, d: dest, o: { pos: { x: 5, y: 6 }, face: 0 } });
	assert.equal(npc.stance, ANI.READY);
	assert.equal(npc.destroyed, undefined);
});

test("EscapeAreaCore escapes regardless of position after 100 action ticks", () => {
	const { map, world } = escapeWorld();
	const npc = actor({ map, pos: { x: 900, y: 900 }, movable: fakeMovable() });
	const entry = {};
	assert.equal(run(176, {}, npc, world, entry), undefined); // arms escapeStartTick
	assert.equal(entry.escapeStartTick, 0);
	// Still 10 px short of the escape hatch, still far: one more hold.
	npc.ticks = 99;
	assert.equal(run(176, {}, npc, world, entry), undefined);
	// GSUtils.cpp:1009 — CurrentActionTicks ≥ 100 escapes regardless.
	npc.ticks = 100;
	assert.equal(run(176, {}, npc, world, entry), "done");
	assert.equal(npc.destroyed, true); // EscapeAreaDestroy forces the limb
});

test("EscapeAreaObject walks the owner toward the target while escaping silently on a miss", () => {
	const { map, world } = escapeWorld();
	world.resolveObject = (sel) => (sel?.name === "foe" ? foe : null);
	const foe = actor({ pos: { x: 126, y: 96 } });
	// Unresolvable target → silent release (Actions.cpp:6305).
	const miss = captureLogs(
		() => run(277, { objects: [null, { name: "ghost" }] }, actor({ map }), world),
		LOG_LEVEL.MESSAGE,
	);
	assert.deepEqual(miss, []); // nothing logged — not even the dbg trace survives MESSAGE
	// The *owner* walks; the escape point is the target's position.
	const npc = actor({ map, pos: { x: 900, y: 900 }, movable: fakeMovable() });
	const entry = {};
	assert.equal(run(277, { objects: [null, { name: "foe" }] }, npc, world, entry), undefined);
	assert.deepEqual(npc.movable.walks[0], { x: 126, y: 96 });
	// Within the gate already → escape immediately, no area → destroy.
	const near = actor({ map, pos: { x: 126, y: 96 }, movable: fakeMovable() });
	assert.equal(run(277, { objects: [null, { name: "foe" }] }, near, world, {}), "done");
	assert.equal(near.destroyed, true);
});

/* ---------------------------------------------------------------------------
 * RandomWalk family — Movable.cpp:855–935 + Actions.cpp:5729–5780
 * ------------------------------------------------------------------------- */

test("RandomWalk issues one random step and releases on arrival; continuous never blocks", () => {
	// rng 0.5 → angle π, radius 48 + 36 = 84 px → step (-84, 0).
	const npc = actor({ pos: { x: 500, y: 500 }, movable: fakeMovable() });
	const world = fakeWorld({ rng: () => 0.5 });
	const entry = {};
	assert.equal(run(85, {}, npc, world, entry), undefined);
	assert.deepEqual(npc.movable.walks[0], { x: 500 - 84, y: 500 });
	npc.movable.inMove = true;
	assert.equal(run(85, {}, npc, world, entry), undefined);
	assert.equal(npc.movable.walks.length, 1); // one step per action (entry.walked)
	npc.movable.inMove = false;
	assert.equal(run(85, {}, npc, world, entry), "done");
	// RandomWalkContinuous never blocks: steps when idle, holds while a
	// step is live, but never returns "done" for an Actor.
	const cont = actor({ pos: { x: 100, y: 100 }, movable: fakeMovable() });
	const world2 = fakeWorld({ rng: () => 0 });
	assert.equal(run(200, {}, cont, world2), undefined);
	assert.deepEqual(cont.movable.walks[0], { x: 148, y: 100 }); // ang 0, r 48
	assert.equal(run(200, {}, cont, world2), undefined);
	assert.equal(cont.movable.walks.length, 1);
});

/* ---------------------------------------------------------------------------
 * Presentation actions — Game.h:69–77, Actions.cpp:562–580/1152–1160/
 * 1933–1951/1962–2000
 * ------------------------------------------------------------------------- */

test("HideGUI and UnhideGUI flip CS_HIDEGUI on the game's controlStatus", () => {
	const world = fakeWorld({ controlStatus: 0 });
	assert.equal(run(286, {}, actor(), world), "done");
	assert.equal(world.controlStatus, CS_HIDEGUI); // Game.h:73, OR limb
	assert.equal(run(286, {}, actor(), world), "done"); // idempotent OR
	assert.equal(world.controlStatus, CS_HIDEGUI);
	assert.equal(run(287, {}, actor(), world), "done");
	assert.equal(world.controlStatus, 0); // NAND limb clears the bit
});

test("Fade/MoveViewPoint presentation actions release immediately without logs", () => {
	const lines = captureLogs(() => {
		assert.equal(run(202, { x: 0x000000 }, actor(), fakeWorld()), "done");
		assert.equal(run(203, { x: 5, y: 0 }, actor(), fakeWorld()), "done");
		assert.equal(run(49, { x: 300, y: 200, int0: 4 }, actor(), fakeWorld()), "done");
	}, LOG_LEVEL.MESSAGE);
	// dbg-level traces only — the MESSAGE threshold sees nothing.
	assert.deepEqual(lines, []);
});

test("PlaySound logs GemRB's verbatim trace and reaches the host audio seam", () => {
	const world = fakeWorld({ sounds: [] });
	const lines = captureLogs(
		() => assert.equal(run(26, { str0: "ambark", int0: 1 }, actor(), world), "done"),
		LOG_LEVEL.MESSAGE,
	);
	// Actions.cpp:1936 Log(MESSAGE, "Actions", "PlaySound({})").
	assert.ok(
		lines.some((l) => l.level === LOG_LEVEL.MESSAGE && l.text.includes("PlaySound(ambark)")),
		JSON.stringify(lines),
	);
	assert.deepEqual(world.sounds, [{ resref: "ambark", speech: true }]);
	// int0 0 → the effect channel, not the speech one.
	assert.equal(run(26, { str0: "hit01", int0: 0 }, actor(), world), "done");
	assert.deepEqual(world.sounds[1], { resref: "hit01", speech: false });
});

test("SaveGame passes the numbered slot to its backend and releases the action", async (t) => {
	const warning = t.mock.method(mainLogger, "warning", () => {});
	const backend = t.mock.fn(() => Promise.reject(new Error("disk full")));
	const world = fakeWorld({ onSaveGame: backend });
	assert.equal(run(190, { int0: 4 }, actor(), world), "done");
	assert.deepEqual(backend.mock.calls[0].arguments, [4, world]);
	await new Promise(setImmediate);
	assert.equal(warning.mock.calls.length, 1);
	assert.equal(warning.mock.calls[0].arguments[2], 4);
	assert.match(String(warning.mock.calls[0].arguments[3]), /disk full/);

	assert.equal(run(190, { int0: 0 }, actor(), fakeWorld()), "done");
	assert.match(warning.mock.calls[1].arguments[1], /no save backend/);
});

test("CreateVisualEffect point form and CreateVisualEffectObject trace presentation-only misses silently", () => {
	const lines = captureLogs(() => {
		assert.equal(run(272, { str0: "efx0004", int0: 20, x: 5, y: 6 }, actor(), fakeWorld()), "done");
		// Unresolvable target → release without any log (Actions.cpp:1970).
		assert.equal(
			run(273, { str0: "efx0004", objects: [null, { name: "ghost" }] }, actor(), fakeWorld()),
			"done",
		);
	}, LOG_LEVEL.MESSAGE);
	assert.deepEqual(lines, []); // dbg-level only
	// A resolved target relocates the effect point (still dbg-only).
	const target = actor({ pos: { x: 33, y: 44 } });
	const world = fakeWorld({ resolveObject: () => target });
	const lines2 = captureLogs(
		() =>
			assert.equal(
				run(273, { str0: "efx0004", objects: [null, { name: "t" }] }, actor(), world),
				"done",
			),
		LOG_LEVEL.MESSAGE,
	);
	assert.deepEqual(lines2, []);
});

/* ---------------------------------------------------------------------------
 * ForceSpellPoint / MultiPlayerSync / ScreenShake — the AR0602 cutscene
 * census trio (CSJON#1096), Actions.cpp:2731 / :7743 / :2004.
 * ------------------------------------------------------------------------- */

/** Minimal SPIN938-shaped spell: castingTime 1 → 6 ticks, one 4-damage op. */
const pointSpell = () => ({
	flags: 0,
	spellType: 4,
	extHeaders: [
		{
			requiredLevel: 0,
			castingTime: 1,
			featureCount: 1,
			range: 40,
			target: 2, // FX_TARGET_PRESET → the passed target
			effects: [
				{
					opcode: 12,
					target: 2,
					power: 0,
					parameter1: 4,
					parameter2: 0x80000, // MOD_ADDITIVE | MAGICAL
					timingMode: 1, // INSTANT_PERMANENT
					resistance: 1, // NOT_RESISTABLE
					duration: 0,
					probabilityRangeMax: 100,
					probabilityRangeMin: 0,
					resource: "",
					diceThrown: 0,
					diceSides: 4,
					savingThrowType: 0,
					savingThrowBonus: 0,
					isVariable: 0,
					isSaveForHalfDamage: 0,
				},
			],
		},
	],
});

const pointWorld = (spells) =>
	fakeWorld({
		spellLoader: {
			peek: (r) => spells[r.toUpperCase()],
			load: async (r) => spells[r.toUpperCase()] ?? null,
		},
	});

test("ForceSpellPoint runs the point-cast machine: number form, SETLEVEL inversion, caster-fallback payload", () => {
	const owner = actor({ hp: 20, hpMax: 20 });
	const world = pointWorld({ SPIN938: pointSpell() });
	// Number form (GSUtils.cpp:151–164): int0 3938 → SPIN + 938 → SPIN938.
	// EE compiled layout: the P: point rides the action's x/y slots
	// (ParseBCS.cpp:241), not int0/int1.
	const entry = { action: { id: 114 } };
	assert.equal(
		run(114, { int0: 3938, str0: "", x: 120, y: 200 }, owner, world, entry),
		undefined,
		"pass 1 arms the cast",
	);
	// SpellPointCore's SETLEVEL limb reads the level from **int0** — the
	// inverted asymmetry vs SpellCore's int1, kept verbatim
	// (GSUtils.cpp:2429–2435 vs :2271–2275): level = the spell number.
	assert.equal(owner.currentSpell.level, 3938, "SETLEVEL inverted for the point form");
	// Scriptable.cpp:1266/1284: LastSpellTarget resets, LastTargetPos = point.
	assert.equal(owner.lastSpellTarget, 0);
	assert.deepEqual(owner.lastTargetPos, { x: 120, y: 200 });
	assert.equal(owner.currentSpell.state, 6, "countdown armed (castingTime 1 → 6 ticks)");
	// Passes 2..7 hold the countdown (`duration = CurrentActionState--`).
	for (let pass = 2; pass <= 7; pass++) {
		assert.equal(
			run(114, { int0: 3938, str0: "", x: 120, y: 200 }, owner, world, entry),
			undefined,
			`pass ${pass}: still counting down`,
		);
		assert.equal(owner.hp, 20, `pass ${pass}: no damage before cast end`);
	}
	// Pass 8: CastSpellPointEnd + release. No projectile server and no AoE
	// target picking, so the payload follows Projectile::Payload()'s
	// caster-fallback ("the target will be the original caster",
	// Projectile.cpp:436–441): the effect lands on the **caster**.
	assert.equal(run(114, { int0: 3938, str0: "", x: 120, y: 200 }, owner, world, entry), "done");
	assert.equal(
		owner.hp,
		16,
		"point-cast damage reached the **caster** (Projectile.cpp:436–441 payload fallback)",
	);
	assert.equal(owner.currentSpell, null, "casting state cleared");
});

test("ForceSpellPoint str0 form reads SETLEVEL level from int1, and the cold .pro cache holds the cast", () => {
	const owner = actor({ hp: 20, hpMax: 20 });
	const world = pointWorld({ SPIW110: pointSpell() });
	const ensured = [];
	world.projectiles = {
		// Cold cache first: continueCastPoint must hold and kick the load.
		get: () => undefined,
		ensure: (r) => ensured.push(r),
	};
	assert.equal(
		run(114, { str0: "SPIW110", int1: 7, x: 3, y: 4 }, owner, world),
		undefined,
		"projectile cache miss holds the cast",
	);
	assert.ok(ensured.length > 0, "cold .pro ensured");
	// str0 form of the SETLEVEL limb reads **int1** (GSUtils.cpp:2429–2435).
	assert.equal(owner.currentSpell.level, 7);
	// Warm cache: the effect block's .pro is cold in GemRB terms too — with
	// an extension-style def the cast applies directly (no flight). Pass 2
	// arms (state 6), passes 3..8 hold the countdown, pass 9 releases.
	world.projectiles.get = () => ({ extension: true });
	for (let pass = 2; pass <= 9; pass++) {
		const r = run(114, { str0: "SPIW110", int1: 7, x: 3, y: 4 }, owner, world);
		if (pass < 9) assert.equal(r, undefined, `pass ${pass}`);
		else assert.equal(r, "done");
	}
	assert.equal(owner.currentSpell, null);
});

test("ForceSpellPointRange walks to the point before casting", () => {
	const movable = fakeMovable();
	const owner = actor({ pos: { x: 0, y: 0 }, movable });
	const world = pointWorld({ SPIN938: pointSpell() });
	// PersonalDistance(120,0 → owner) = 120 − 12 = 108 px > GetSpellDistance
	// (min(range 40 ft, VISUALRANGE 0 → 0 px) = 0 px) → walk leg, action
	// holds (GSUtils.cpp:2447–2464).
	assert.equal(run(319, { int0: 3938, str0: "", x: 120, y: 0 }, owner, world), undefined);
	assert.deepEqual(movable.walks, [{ x: 120, y: 0 }], "walked toward the point");
	assert.equal(owner.currentSpell.state, -1, "cast not armed while walking");
	// Arrive: set the point at the feet, clear the move, then run the
	// normal cast machine to completion.
	owner.pos = { x: 120, y: 0 };
	movable.inMove = false;
	for (let pass = 2; pass <= 9; pass++) {
		const r = run(319, { int0: 3938, str0: "", x: 120, y: 0 }, owner, world);
		if (pass < 9) assert.equal(r, undefined, `pass ${pass}`);
		else assert.equal(r, "done");
	}
});

test("MultiPlayerSync arms a two-tick wait and ignores its operands", () => {
	const owner = actor();
	// Actions.cpp:7743–7746: the entire body is Sender->SetWait(2).
	assert.equal(run(183, { int0: 99, str0: "x" }, owner, fakeWorld()), "done");
	assert.equal(owner.waitCounter, 2);
});

test("ScreenShake releases immediately without logs (presentation)", () => {
	const owner = actor();
	const lines = captureLogs(
		() => assert.equal(run(254, { x: 3, y: 4, int0: 20, int1: 0 }, owner, fakeWorld()), "done"),
		LOG_LEVEL.MESSAGE,
	);
	assert.deepEqual(lines, []); // dbg-level trace only
});

/* ---------------------------------------------------------------------------
 * Real demo disc (GRB_TEST_DATA=1): the AR0602 boot with every census
 * opcode bound must produce zero "no handler" warnings and zero dropped
 * ActionOverride targets.
 * ------------------------------------------------------------------------- */

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("demo disc ACTION.ids binds the whole census at the ids pinned above", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const actionIdsText = await scheduler.getText("ACTION", TYPE_BY_EXT.ids);
	const disc = buildScriptRegistry({ actionIdsText, triggerIdsText: "" });
	for (const id of [
		26, 40, 49, 85, 108, 114, 176, 177, 183, 190, 200, 202, 203, 223, 225, 254, 272, 273, 276, 277,
		286, 287, 290, 310, 319,
	]) {
		assert.ok(disc.actionsById.get(id), `ACTION.ids #${id} has no handler after binding`);
	}
	// The disc binds several census handlers through **duplicate ids** —
	// EE-style rows sharing one opcode number (probe of the demo ACTION.ids,
	// in file order): 108 = EscapeArea then EscapeAreaMove, 225 =
	// MoveBetweenAreas then …Effect, 277 = EscapeAreaObject then
	// …ObjectMove, and 290 ships both spellings of the PlayDead interruptible
	// variant (GemRB's "Interruptable" typo row first, the ids-corrected
	// "Interruptible" row second — bindActionIds' last-row-wins lands on the
	// latter; GemRB itself dispatches by id so the collision never bites).
	for (const [id, prefix] of [
		[108, "EscapeArea"],
		[225, "MoveBetweenAreas"],
		[277, "EscapeAreaObject"],
		[290, "PlayDeadInterrupt"],
	]) {
		assert.equal(
			(actionIdsText.match(new RegExp(`^${id}\\s+${prefix}`, "gm")) ?? []).length,
			2,
			`ACTION.ids #${id} should ship two ${prefix}* rows`,
		);
	}
	// These have no chitin rows at all — they ride the shared handlers and
	// are reachable only through text/presentation names.
	for (const name of ["RandomRun", "FadeToAndFromColor", "EscapeAreaObjectNoSee"]) {
		assert.ok(
			!new RegExp(`(^|\\s)${name}\\(`, "m").test(actionIdsText),
			`${name} unexpectedly shipped a chitin row`,
		);
	}
});

test("the AR0602 scripted boot emits no missing-handler warnings for the ported census opcodes", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parseGamNpcRoster, parseSearchmap, TYPE_BY_EXT } = await import(
		"@grb/core"
	);
	const {
		AreaMap,
		Game,
		Scriptable,
		Movable,
		Searchmap,
		EA,
		bootArea,
		buildScriptRegistry,
		makeInventory,
	} = await import("@grb/sim");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const ids = (ref) => scheduler.getText(ref, TYPE_BY_EXT.ids);
	const registry = buildScriptRegistry({
		triggerIdsText: await ids("TRIGGER"),
		actionIdsText: await ids("ACTION"),
		objectIdsText: await ids("OBJECT"),
		instantIdsText: await ids("INSTANT"),
		actSleepIdsText: await ids("ACTSLEEP"),
	});
	const campaignRoster = parseGamNpcRoster({
		name: "BALDUR.GAM",
		bytes: await scheduler.getBytes("BALDUR", TYPE_BY_EXT.gam),
	});
	const game = new Game({ scriptRegistry: registry, campaignRoster, rng: () => 0.5 });
	const searchmap = new Searchmap(
		parseSearchmap({
			name: "AR0602SR",
			bytes: await scheduler.getBytes("AR0602SR", TYPE_BY_EXT.bmp),
		}),
	);
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0602", searchmap });
	const malaaq = game.findActorByScriptName("MALAAQ");
	assert.equal(malaaq.creResRef, "IDJINNI");
	assert.equal(game.findActorByScriptName("DUEGARCLANCHIEF").creResRef, "DUECLA01");
	const skeleton = map.actors.find((a) => a.creResRef === "SKELDED");
	assert.ok(skeleton.inv.items.length);
	assert.ok(skeleton.inv.items.every((item) => item.resref !== "RNDMAG03"));
	const hits = [];
	const sounds = [];
	game.onSpellHit = (event) => hits.push(event);
	game.onPlaySound = (event) => sounds.push(event);
	const pc = new Scriptable({ scriptName: "pc" });
	pc.pos = { x: 3741, y: 2801 };
	pc.isPC = true;
	pc.hp = pc.hpMax = 500;
	pc.allegiance = EA.PC;
	pc.inv = makeInventory();
	const importedItem = { resref: "HELM07", usages: [1, 0, 0], flags: 0 };
	pc.inv.items.push(importedItem);
	pc.movable = new Movable({ actor: pc, map });
	map.addActor(pc, game);
	game.party.push(pc);
	// Boot + the scripted cutscene: the PlayDead/TriggerActivation/
	// MoveViewPoint/HideGUI/PlaySound/CreateVisualEffect census lines all
	// fire inside the first ~1800 ticks (debug census of round 101/102).
	const sink0 = mainLogger.sink;
	const level0 = mainLogger.getLevel();
	const lines = [];
	mainLogger.sink = (entry) => lines.push(entry);
	mainLogger.setLevel(LOG_LEVEL.WARNING);
	let jonTeleported = false;
	let thiefDisintegrated = false;
	try {
		for (let i = 0; i < 2000 && !game.activeDialog; i++) {
			game.worldTick();
			await new Promise(setImmediate);
			const jon = game.findActorByScriptName("CSJON");
			jonTeleported ||= jon?.x === 3036 && jon.y === 3443;
			const thief = game.findActorByScriptName("ISHADDUD");
			thiefDisintegrated ||= thief?.dead === true && thief.lastHitByType === 0x10000;
		}
	} finally {
		mainLogger.sink = sink0;
		mainLogger.setLevel(level0);
	}
	assert.ok(
		game.activeDialog?.resRef.toUpperCase() === "IMOEN10",
		"boot did not reach the Imoen dialog",
	);
	assert.ok(jonTeleported, "Dimension Door did not deliver Irenicus to the scripted point");
	assert.ok(thiefDisintegrated, "Disintegrate did not kill the scripted shadow thief");
	const dropped = lines.filter((l) => l.text.includes("no handler for action"));
	assert.deepEqual(
		dropped.map((l) => l.text),
		[],
		"census opcodes still unbound on the disc boot",
	);
	assert.deepEqual(
		lines.filter((l) => l.text.includes("ActionOverride failed for object")),
		[],
	);
	assert.equal(malaaq.map, null);
	assert.equal(malaaq.areaId, "AR0601");
	assert.deepEqual(malaaq.pos, { x: 345, y: 591 });
	assert.equal(malaaq.facing, 14);
	const destination = game.addMap(new AreaMap({ id: "AR0601" }));
	assert.ok(destination.actors.includes(malaaq));
	assert.equal(malaaq.map, destination);
	assert.equal(hits.filter((event) => event.resref === "SPDIMNDR").length, 2);
	assert.equal(sounds.filter((event) => event.resref === "EFF_M09").length, 1);
	assert.ok(!lines.some((line) => /opcode (141|174) unported/.test(line.text)));
	const trigger = map.infoPoints.find((point) => point.name === "Rielev dead trigger");
	assert.ok(trigger.flags & TRAVEL_DEACTIVATED);
	assert.ok(!lines.some((line) => line.text.includes('No Trigger Named "Rielevdeadtrigger"')));
	const shelf = map.containers.find((container) => container.scriptName === "Shelf1");
	assert.ok(shelf.items.includes(importedItem));
	assert.ok(!pc.inv.items.includes(importedItem));
	// Outside the specific SKELDED repair, an unresolved table entry
	// still drops and reports the bad reference (Interface.cpp:3427).
	{
		const msgs = [];
		const rt = new RandomTreasure({
			tableLoader: game.tableLoader,
			rng: () => 0.5,
			hasItem: makeItemProbe(scheduler),
			log: (m) => msgs.push(m),
		});
		await rt.load();
		assert.equal(await rt.resolve({ resref: "RNDMAG03", usages: [0, 0, 0] }), null);
		assert.deepEqual(msgs, ["Nonexistent random item (bad table entry) detected: RNDMAG03"]);
	}
});

test("StartStore forwards resref0 + sender id to the host seam (Actions.cpp:5428)", () => {
	const registry = buildScriptRegistry({ actionIdsText: "", triggerIdsText: "" });
	const fn = registry.actionsByName.get("startstore");
	assert.ok(fn, "StartStore registered");
	const seen = [];
	const world = { onStartStore: (resref, id) => seen.push([resref, id]) };
	const out = fn({ action: { str0: "ribald3" }, owner: { globalId: 7 }, world });
	assert.equal(out, "done");
	assert.deepEqual(seen, [["ribald3", 7]]);
});
