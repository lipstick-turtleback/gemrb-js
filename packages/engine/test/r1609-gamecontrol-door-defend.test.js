// SPDX-License-Identifier: GPL-2.0-or-later
// r1609 — GameControl door/defend command laws, audited 1:1 this round and pinned
// (ported but untested):
//   - HandleDoor (GameControl.cpp:2036–2067): SEX_ILLUSION early-out; Cast+
//     spellCount → TryToCast at the closest approach point; else EF_RESETTARGET
//     + Attack → BashDoor("<scriptname>"), Pick → TryToPick, default →
//     trigger_clicked with the actor's global ID + NIDSpecial9() toggle with
//     the door's global ID as int0Parameter.
//   - TryToDefend (GameControl.cpp:1810–1814): Modal::None + NIDSpecial4() at tgt.
//   - TryToPick on a door (GameControl.cpp:1857–1870): RemoveTraps([-1]) when
//     trapped+detected, else PickLock([-1]).

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ScriptableType } from "../src/core/Core.js";
import { GameControl, TargetMode } from "../src/core/GUI/GameControl.js";
import { TRIGGER } from "../src/core/Scriptable/Scriptable.js";
import { IE } from "../src/index.js";

const mk = () => {
	const generated = [];
	const events = [];
	const gc = new GameControl(new Region(0, 0, 200, 100), {
		generateAction: (text) => {
			const a = { text };
			generated.push(a);
			return a;
		},
		generateActionDirect: (text, target) => {
			const a = { text, target };
			generated.push(a);
			return a;
		},
		setEventFlag: (f) => events.push(["flag", f]),
	});
	const commands = [];
	const actor = {
		Pos: new Point(10, 10),
		getStat: (s) => (s === IE.IE_SEX ? 1 : 0),
		getGlobalID: () => "ACTOR1",
		setModal: (m) => commands.push(["modal", m]),
		commandActor: (a) => commands.push(["cmd", a?.text, a?.target ?? a?.int0Parameter]),
	};
	const triggers = [];
	const door = {
		getScriptName: () => "DOOR1",
		getGlobalID: () => "DOOR9",
		getClosestApproach: () => ({ point: new Point(50, 50) }),
		addTrigger: (t) => triggers.push(t),
		Type: ScriptableType.ST_DOOR,
		Trapped: false,
		TrapDetected: false,
	};
	const casts = [];
	gc.tryToCast = (a, p) => casts.push([a, p]);
	const picks = [];
	gc.tryToPick = (a, t) => picks.push([a, t]);
	return { gc, generated, events, actor, door, commands, triggers, casts, picks };
};

test("r1609 HandleDoor: illusion sex early-out; Cast+spellCount → TryToCast at closest approach (GameControl.cpp:2036–2046)", () => {
	const { gc, actor, door, events, casts } = mk();
	actor.getStat = () => 7; // SEX_ILLUSION
	gc.handleDoor(door, actor);
	assert.equal(events.length + casts.length, 0, "illusion → nothing");

	const m = mk();
	m.actor.getStat = () => 1;
	m.gc.targetMode = TargetMode.Cast;
	m.gc.spellCount = 1;
	m.gc.handleDoor(m.door, m.actor);
	assert.equal(m.casts.length, 1);
	assert.deepEqual(
		[m.casts[0][1].x, m.casts[0][1].y],
		[50, 50],
		"cast at the closest approach point",
	);
	assert.equal(m.events.length, 0, "early return before EF_RESETTARGET");
});

test("r1609 HandleDoor: EF_RESETTARGET + Attack → BashDoor; Pick → TryToPick; default → clicked trigger + NIDSpecial9 toggle (GameControl.cpp:2048–2067)", () => {
	const m = mk();
	m.gc.targetMode = TargetMode.Attack;
	m.gc.handleDoor(m.door, m.actor);
	assert.deepEqual(m.events, [["flag", 2048]], "EF_RESETTARGET");
	assert.deepEqual(m.commands, [["cmd", 'BashDoor("DOOR1")', undefined]]);

	const p = mk();
	p.gc.targetMode = TargetMode.Pick;
	p.gc.handleDoor(p.door, p.actor);
	assert.deepEqual(p.events, [["flag", 2048]]);
	assert.deepEqual(p.picks, [[p.actor, p.door]], "Pick mode delegates to TryToPick");

	const d = mk();
	d.gc.targetMode = TargetMode.None;
	d.gc.handleDoor(d.door, d.actor);
	assert.deepEqual(d.events, [["flag", 2048]]);
	assert.equal(d.triggers.length, 1);
	assert.equal(d.triggers[0].triggerID, TRIGGER.clicked);
	assert.equal(d.triggers[0].param1, "ACTOR1", "clicked trigger carries the actor's global ID");
	assert.equal(d.commands.length, 1);
	assert.equal(d.commands[0][1], "NIDSpecial9()");
	assert.equal(d.commands[0][2], "DOOR9", "toggle int0Parameter = door global ID");
});

test("r1609 TryToDefend: Modal::None + NIDSpecial4() at the target (GameControl.cpp:2030–2034)", () => {
	const { gc, actor, commands } = mk();
	const tgt = { tag: "tgt" };
	gc.tryToDefend(actor, tgt);
	assert.deepEqual(commands, [
		["modal", 0],
		["cmd", "NIDSpecial4()", tgt],
	]);
});

test("r1609 TryToPick (GameControl.cpp:1819–1841) on doors: trapped+detected → RemoveTraps, else PickLock", () => {
	const { gc, actor, door, generated, commands } = mk();
	delete gc.tryToPick; // mk stubbed it for the HandleDoor Pick branch — restore the real one
	gc.tryToPick(actor, door);
	assert.equal(generated.at(-1).text, "PickLock([-1])");
	assert.deepEqual(commands.at(-1), ["cmd", "PickLock([-1])", door]);
	door.Trapped = true;
	door.TrapDetected = true;
	gc.tryToPick(actor, door);
	assert.equal(generated.at(-1).text, "RemoveTraps([-1])", "trapped + detected → RemoveTraps");
	// actor target → PickPockets
	const { gc: gc2, actor: a2, generated: gen2, commands: cmd2 } = mk();
	delete gc2.tryToPick;
	gc2.tryToPick(a2, { Type: ScriptableType.ST_ACTOR });
	assert.equal(gen2.at(-1).text, "PickPockets([-1])");
	assert.deepEqual(cmd2.at(-1)[0], "cmd");
});
