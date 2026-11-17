// DisplayString family: DS_* flag routing through displayStringCore, the
// overhead bubble slot on Scriptable, and the DisplayStringWait hold.
// Ground truth: all 2 725 compiled .bcs in the BG2 demo store the strref in
// int0 and leave the object operand empty — Actions.cpp then falls back to
// the sender (Actions.cpp:1749–1764).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	buildScriptRegistry,
	DS_AREA,
	DS_CONSOLE,
	DS_HEAD,
	DS_NONAME,
	DS_SPEECH,
	displayStringCore,
	Scriptable,
	TYPE,
} from "@grb/sim";

const IDS = ["2", "0X4023 TRUE()"].join("\n");
// The numeric ids are the real ACTION.ids ones; the registry binds by name.
const ACT_IDS = [
	"31 DISPLAYSTRING(O:I:*)",
	"109 DISPLAYSTRINGHEAD(O:I:*)",
	"192 DISPLAYSTRINGWAIT(O:I:*)",
	"313 DISPLAYSTRINGNONAME(O:I:*)",
].join("\n");

const registry = buildScriptRegistry({ triggerIdsText: IDS, actionIdsText: ACT_IDS });

function makeWorld(gameTime = 100) {
	const seen = [];
	return {
		gameTime,
		seen,
		onDisplayString: (m) => seen.push(m),
	};
}

function actor() {
	return new Scriptable({ type: TYPE.ACTOR });
}

test("DisplayString: actor sender gets DS_CONSOLE only, target falls back to sender", () => {
	const world = makeWorld();
	const owner = actor();
	registry.actionsByName.get("displaystring")({
		action: { int0: 151, str0: "" },
		owner,
		world,
	});
	assert.deepEqual(world.seen[0], {
		owner,
		strref: 151,
		flags: DS_CONSOLE,
		text: undefined,
		param: undefined,
	});
	assert.equal(owner.overHead, null, "plain DisplayString never writes the bubble");
});

test("DisplayString: non-actor sender adds DS_AREA (Actions.cpp:1757)", () => {
	const world = makeWorld();
	const owner = new Scriptable({ type: TYPE.AREA });
	registry.actionsByName.get("displaystring")({ action: { int0: 1 }, owner, world });
	assert.equal(world.seen[0].flags, DS_CONSOLE | DS_AREA);
});

test("DisplayString: resolved object operand owns the message", () => {
	const world = makeWorld();
	const owner = actor();
	const target = actor();
	world.resolveObject = () => target;
	registry.actionsByName.get("displaystring")({
		action: { int0: 1, str0: "", objects: [target] },
		owner,
		world,
	});
	assert.equal(world.seen[0].owner, target);
});

test("DisplayStringHead writes the overhead bubble, never the console", () => {
	const world = makeWorld();
	const owner = actor();
	owner.setOverHeadText({ strref: 1, text: "old", since: 1 }); // BG2 replaces slot 0
	registry.actionsByName.get("displaystringhead")({
		action: { int0: 42, str0: "" },
		owner,
		world,
	});
	assert.deepEqual(world.seen, [], "DS_HEAD route skips the console");
	assert.deepEqual(owner.overHead, { strref: 42, text: null, since: 100 });
});

test("DisplayStringNoName: actor → DS_CONSOLE|DS_NONAME; area adds DS_AREA", () => {
	const world = makeWorld();
	registry.actionsByName.get("displaystringnoname")({
		action: { int0: 7, str0: "" },
		owner: actor(),
		world,
	});
	assert.equal(world.seen[0].flags, DS_CONSOLE | DS_NONAME);
	registry.actionsByName.get("displaystringnoname")({
		action: { int0: 7, str0: "" },
		owner: new Scriptable({ type: TYPE.AREA }),
		world,
	});
	assert.equal(world.seen[1].flags, DS_CONSOLE | DS_NONAME | DS_AREA);
});

test("DisplayStringWait displays once, holds one combat round, then releases", () => {
	const world = makeWorld();
	const owner = actor();
	const fn = registry.actionsByName.get("displaystringwait");

	assert.equal(fn({ action: { int0: 120, str0: "" }, owner, world }), undefined);
	assert.equal(world.seen.length, 1);
	assert.equal(owner.overHead.strref, 120, "DS_HEAD part of the flags");

	world.gameTime = 100 + 59; // one tick before the 60-tick round ends
	assert.equal(fn({ action: { int0: 120, str0: "" }, owner, world }), undefined);
	assert.equal(world.seen.length, 1, "no second display while held");

	world.gameTime = 100 + 60;
	assert.equal(fn({ action: { int0: 120, str0: "" }, owner, world }), "done");
	assert.equal(world.seen.length, 1);
	assert.equal(owner.displayStringWaitUntil, undefined);
});

test("Scriptable.setOverHeadText mirrors OverHeadText::SetText (OverHeadText.cpp:21–28)", () => {
	const s = actor();
	s.setOverHeadText({ strref: 5, text: "", since: 9 });
	assert.deepEqual(s.overHead, { strref: 5, text: null, since: 9 });
	s.setOverHeadText({ strref: -1, text: "" }); // empty → invalidate + hide
	assert.equal(s.overHead, null);
	s.setOverHeadText(null); // null entry hides too
	assert.equal(s.overHead, null);
});

test("displayStringCore: nothing real drops silently; flags decide both routes", () => {
	const world = makeWorld();
	const target = actor();
	displayStringCore(world, target, { strref: -1, flags: DS_CONSOLE | DS_HEAD });
	assert.deepEqual(world.seen, []);
	assert.equal(target.overHead, null);

	displayStringCore(world, target, { strref: 9, text: "nine", flags: 0 });
	assert.deepEqual(world.seen, []);
	assert.equal(target.overHead, null);

	displayStringCore(world, target, { strref: 9, flags: DS_CONSOLE | DS_HEAD | DS_SPEECH });
	assert.deepEqual(world.seen[0], {
		owner: target,
		strref: 9,
		flags: 4 | 2 | 64,
		text: undefined,
		param: undefined,
	});
	assert.deepEqual(target.overHead, { strref: 9, text: null, since: 100 });
});
