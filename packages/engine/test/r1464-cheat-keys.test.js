// SPDX-License-Identifier: GPL-2.0-or-later
// GameControl::OnCheatKeyRelease (GameControl.cpp:886–1151, round 1464). The whole
// ctrl debug-key family used to be a host-injected stub (`services.onCheatKeyRelease`)
// that boot never supplied, so every cheat key silently did nothing and `Interface::
// CheatEnabled` had no caller at all. Now the engine owns the law, gated by
// `config.CheatFlag` (`EnableCheatKeys`, InterfaceConfig.cpp:169) and always
// consuming the event (:1148–1150).

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { GameControl, ScreenFlags } from "../src/core/GUI/GameControl.js";
import { setConfig } from "../src/core/Interface.js";
import { MOD_TYPE } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";

const effect = (name) => ({ name, applied: 0 });

function makeArea() {
	const actors = [];
	const area = {
		Type: 0,
		locals: new Map(),
		explored: [],
		consolidated: [],
		actors,
		getActorByGlobalID: (id) => actors.find((a) => a.globalID === id) ?? null,
		getActor: (pos) => actors.find((a) => a.at === pos) ?? null,
		getActorCount: () => actors.length,
		getActorByIndex: (i) => actors[i],
		getScriptName: () => "AR0601",
		getScriptRef: () => "AR0601",
		dump: () => {},
		exploreMapChunk(pos, range) {
			area.explored.push({ pos, range });
		},
		moveVisibleGroundPiles(pos) {
			area.consolidated.push(pos);
		},
	};
	area.getActor = (pos) => actors.find((a) => a.at === pos) ?? area.fallbackActor ?? null;
	return area;
}

function makeActor(over = {}) {
	const actor = {
		Type: 0,
		globalID: 1,
		InParty: true,
		locals: new Map([["X", 1]]),
		stats: {},
		acts: [],
		fx: [],
		animations: [],
		...over,
		getStat(stat) {
			return actor.stats[stat] ?? 0;
		},
		newStat(stat, value, mode) {
			actor.stats[stat] = { value, mode };
		},
		getInternalFlag() {
			return actor.internal ?? 0;
		},
		getCurrentArea() {
			return actor.area;
		},
		stop() {
			actor.acts.push("Stop");
		},
		// MoveBetweenAreasCore's same-area tail (GSUtils.cpp MoveBetweenAreasCore)
		setPosition(pos, adjust) {
			actor.acts.push(`Position:${pos.x}.${pos.y}.${adjust ? 1 : 0}`);
		},
		setStance() {},
		setOrientation() {},
		clearActions() {
			actor.acts.push("ClearActions");
		},
		// GameControl.cpp:990/1033 call the STRING overload (`AddAction("LeaveParty()")`),
		// i.e. Scriptable.cpp:371–375 — compiled before it reaches the queue. Stubbing the
		// record limb here is what let a raw command string crash the tick loop (2026-12-07).
		addActionString(text) {
			actor.acts.push(text);
		},
		getNextAnimation() {
			actor.animations.push("next");
		},
		getPrevAnimation() {
			actor.animations.push("prev");
		},
		getNextStance() {
			actor.animations.push("stance");
		},
		addAnimation(ref) {
			actor.animations.push(ref);
		},
		handleInteractV1(target) {
			actor.acts.push(`Interact:${target.globalID}`);
		},
		fxqueue: {
			createEffect(ref, p1, p2, timing) {
				const fx = effect(ref.name);
				fx.p1 = p1;
				fx.p2 = p2;
				fx.timing = timing;
				return fx;
			},
			addEffect(fx) {
				actor.fx.push(fx);
			},
		},
	};
	return actor;
}

function makeControl(area, game = {}) {
	const gameRef = {
		selected: [],
		currentArea: "AR0601",
		locals: new Map([["GLOBAL", 7]]),
		kaputz: new Map([["DIED", 1]]),
		gameTime: 0,
		getCurrentArea: () => area,
		reversePCs() {
			gameRef.reversed = true;
		},
		advanceTime(ms) {
			gameRef.gameTime += ms;
		},
		getPartySize: () => 2,
		getPC: (i) => gameRef.party?.[i] ?? null,
		services: {},
		dump: () => "game dump",
		...game,
	};
	const gc = new GameControl(new Region(0, 0, 640, 480), {
		game: gameRef,
		time: { hour_size: 300 },
	});
	gc.lastActorID = 1;
	gc.overMe = null;
	return { gc, gameRef, area };
}

const key = (character) => ({ character, keycode: character.charCodeAt(0), mod: 0 });

test("the cheat keys are gated by CheatEnabled and inert when disabled", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: false });
	const area = makeArea();
	const actor = makeActor();
	actor.area = area;
	area.actors.push(actor);
	const { gc, gameRef } = makeControl(area);
	assert.equal(gc.onCheatKeyRelease(key("e"), 0), false, ":888 — no cheat key without CheatFlag");
	assert.equal(gameRef.reversed, undefined);
});

test("a matched or unmatched cheat key always consumes the event (:1148–1150)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const { gc } = makeControl(area);
	assert.equal(gc.onCheatKeyRelease(key("e"), 0), true);
	assert.equal(gc.onCheatKeyRelease(key("?"), 0), true, "unknown keys are still consumed");
});

test("ctrl-e reverses the party, ctrl-t advances an hour, ctrl-v explores the map", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const { gc, gameRef } = makeControl(area);

	gc.onCheatKeyRelease(key("e"), 0); // :936 ReversePCs
	assert.equal(gameRef.reversed, true);

	gc.onCheatKeyRelease(key("t"), 0); // :1052–1054 AdvanceTime(Time.hour_size)
	assert.equal(gameRef.gameTime, 300);

	gc.onCheatKeyRelease(key("v"), 0); // :1065–1067 ExploreMapChunk(SearchmapPoint(mouse), RAND(0, 29), 1)
	assert.equal(area.explored.length, 1);
	assert.ok(area.explored[0].range >= 0 && area.explored[0].range <= 29);
});

test("ctrl-j teleports the selected actors to the pointer inside the same area (:983–987)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const { gc, gameRef } = makeControl(area);
	const selectee = makeActor();
	selectee.area = area;
	area.actors.push(selectee);
	gameRef.selected = [selectee];
	// a second party member so MoveBetweenAreasCore finds a partner to account for
	gameRef.party = [selectee, makeActor({ globalID: 2 })];

	gc.gameMousePos = () => new Point(1200, 900);
	gc.onCheatKeyRelease(key("j"), 0);
	// ClearActions (clearActions) then MoveBetweenAreasCore's same-area tail
	// (:984) — the actor lands on the pointer with the adjust flag set
	assert.deepEqual(selectee.acts, ["ClearActions", "Position:1200.900.1"]);
});

test("ctrl-k kicks a party member out and ctrl-q recruits a bystander (:989–994, :1029–1034)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const member = makeActor({ globalID: 1, InParty: true });
	member.area = area;
	const bystander = makeActor({ globalID: 2, InParty: false });
	bystander.area = area;
	area.actors.push(member, bystander);
	const { gc } = makeControl(area);

	gc.onCheatKeyRelease(key("k"), 0);
	assert.deepEqual(member.acts, ["Stop", "LeaveParty()"]);

	gc.lastActorID = 2;
	gc.onCheatKeyRelease(key("q"), 0);
	assert.deepEqual(bystander.acts, ["Stop", "JoinParty()"]);
});

test("ctrl-r resurrects through a CurrentHPModifier effect (:1036–1044)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const actor = makeActor({ stats: { 1: 42 } }); // IE_MAXHITPOINTS = 1
	actor.area = area;
	area.actors.push(actor);
	const { gc } = makeControl(area);

	gc.onCheatKeyRelease(key("r"), 0);
	assert.equal(actor.fx.length, 1);
	assert.equal(actor.fx[0].name, "CurrentHPModifier");
	assert.equal(actor.fx[0].p1, 42, "heals by IE_MAXHITPOINTS");
	assert.equal(actor.fx[0].p2, 0x30001);
});

test("ctrl-y kills the pointed actor with magic, then acid and crushing if it survived (:1087–1101)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const actor = makeActor();
	actor.area = area;
	area.actors.push(actor);
	const { gc } = makeControl(area);

	gc.onCheatKeyRelease(key("y"), 0);
	assert.equal(actor.fx.length, 3, "magic, acid and crushing all apply while not REALLYDIED");
	assert.deepEqual(
		actor.fx.map((f) => f.p2),
		[0x40 << 16, 0x1 << 16, 0x0 << 16],
		"DAMAGE_MAGIC/ACID/CRUSHING in the high word",
	);

	// a corpse stops at the magic pass
	actor.fx.length = 0;
	actor.internal = IF.REALLYDIED;
	gc.onCheatKeyRelease(key("y"), 0);
	assert.equal(actor.fx.length, 1);
	actor.internal = 0;
});

test("ctrl-y over an unlocked container or door un-locks it instead (:1102–1109)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const { gc } = makeControl(area);
	gc.lastActorID = 0;

	const container = {
		Type: 5, // ST_CONTAINER
		locked: true,
		setContainerLocked(value) {
			container.locked = value;
		},
	};
	gc.overMe = container;
	gc.onCheatKeyRelease(key("y"), 0);
	assert.equal(container.locked, false);

	const door = {
		Type: 4, // ST_DOOR
		lockArgs: null,
		setDoorLocked(v1, v2) {
			door.lockArgs = [v1, v2];
		},
	};
	gc.overMe = door;
	gc.onCheatKeyRelease(key("y"), 0);
	assert.deepEqual(door.lockArgs, [0, 0]);
});

test("ctrl-1 bumps the paperdoll armour level additively (:1116–1119)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const actor = makeActor();
	actor.area = area;
	area.actors.push(actor);
	const { gc } = makeControl(area);

	gc.onCheatKeyRelease(key("1"), 0);
	assert.deepEqual(actor.stats[219 /* IE_ARMOR_TYPE */], { value: 1, mode: MOD_TYPE.ADDITIVE });
});

test("ctrl-4/5/6/7 cycle the debug overlay flags (:1121–1150)", (t) => {
	t.after(() => {
		setConfig(null);
		GameControl.DebugFlags = 0;
	});
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const { gc } = makeControl(area);
	const press = (chr, times = 1) => {
		for (let i = 0; i < times; i++) gc.onCheatKeyRelease(key(chr), 0);
	};
	GameControl.DebugFlags = 0;

	press("4"); // XOR DEBUG_SHOW_INFOPOINTS
	assert.equal(GameControl.DebugFlags & 0x01, 0x01);

	// every cycler array starts at 0 (off), so the first press is a no-op and the
	// second one selects the first real overlay — exactly upstream's static indices.
	press("7"); // fogFlags[0] = 0
	assert.equal(GameControl.DebugFlags & 0x1800, 0);
	press("7"); // fogFlags[1] = DEBUG_SHOW_FOG_ALL
	assert.equal(GameControl.DebugFlags & 0x1800, 0x1800);

	press("5", 2); // wallFlags[1] = DEBUG_SHOW_WALLS_ALL
	assert.equal(GameControl.DebugFlags & 0x600, 0x600);

	press("6", 2); // mapFlags[1] = DEBUG_SHOW_SEARCHMAP, and a map overlay forces fog on
	assert.equal(GameControl.DebugFlags & 0x20, 0x20);
	assert.equal(GameControl.DebugFlags & 0x1800, 0x1800, "a map overlay forces the fog display on");

	// cycling the map family back to none clears the map flags and the forced fog
	gc.debugPropVal = 5;
	for (let i = 0; i < 5 && GameControl.DebugFlags & 0x1e0; i++) press("6");
	assert.equal(GameControl.DebugFlags & 0x1e0, 0, "DEBUG_SHOW_MAPS_ALL back to 0");
	assert.equal(GameControl.DebugFlags & 0x1800, 0, ":1142 clear the forced fog");
	assert.equal(gc.debugPropVal, 0);
});

test("ctrl-p flips both centering screen flags (:1026–1027)", (t) => {
	t.after(() => setConfig(null));
	setConfig({ CheatFlag: true });
	const area = makeArea();
	const { gc } = makeControl(area);
	const before = gc.getScreenFlags();
	assert.ok(before & (1 << ScreenFlags.CenterOnActor), "CenterOnActor starts on");
	gc.onCheatKeyRelease(key("p"), 0);
	assert.equal(gc.getScreenFlags() & (1 << ScreenFlags.CenterOnActor), 0, "flipped off");
	assert.ok(gc.getScreenFlags() & (1 << ScreenFlags.AlwaysCenter), "AlwaysCenter flipped on");
});

// --- boot wiring (real demo disc): the ported GameControl owns the law, and the
// boot service bag supplies the game/time the cheat keys read ---

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

test("the live GameControl runs the ported ctrl-key law, gated by config.CheatFlag (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { enableCheatKeys, getConfig } = await import("../src/core/Interface.js");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	const gc = eng.control;
	assert.equal(typeof gc.onCheatKeyRelease, "function");

	await eng.cache.prefetchArea("AR0601");
	const area = eng.game.getMap("AR0601", true);
	const pc1 = eng.createPartyMember({ classId: 2, level: 7, name: "AAA" });
	const pc2 = eng.createPartyMember({ classId: 1, level: 7, name: "BBB" });
	for (const pc of [pc1, pc2]) {
		eng.game.joinParty(pc);
		area.addActor(pc, true);
	}
	// ReversePCs (Game.cpp:153–159) renumbers InParty: pc.InParty = size - InParty + 1
	const slots = () => eng.game.pcs.map((pc) => `${pc.getShortName()}:${pc.InParty}`);
	const order = slots();
	assert.equal(order.length, 2);

	// EnableCheatKeys=0 → the whole family is inert (:888)
	enableCheatKeys(getConfig(), 0);
	assert.equal(gc.onCheatKeyRelease(key("e"), 0), false);
	assert.deepEqual(slots(), order, "no cheat without CheatFlag");

	// EnableCheatKeys=1 → Ctrl+E reverses the party order (:936) and the key is consumed
	enableCheatKeys(getConfig(), 1);
	assert.equal(gc.onCheatKeyRelease(key("e"), 0), true);
	const [a, b] = order.map((s) => Number(s.split(":")[1]));
	assert.deepEqual(
		eng.game.pcs.map((pc) => pc.InParty),
		[a, b].map((slot) => 2 - slot + 1),
		"every party slot is mirrored",
	);
});
