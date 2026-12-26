// The script actions talk to displaymsg directly — upstream's own object and argument order.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream actions never go through an intermediate "runtime message" helper: they hold the
// message object and call it (Actions.cpp:2955, 4088, 4254, 5100, 6545, 6877; GSUtils.cpp:708,
// 1576, 2199, 2314):
//
//	displaymsg->DisplayConstantStringName(HCStrings::GotQuestXP, GUIColors::XPCHANGE, actor);
//	displaymsg->DisplayMsgCentered(HCStrings::GotItem, FT_MISC, GUIColors::XPCHANGE);
//
// Until r1475 the engine exposed transposed, hand-formatting runtime seams instead
// (`rt.displayConstantStringName(idx, actor)`, `rt.displayMsgCentered(idx)`, …) and the action
// bodies matched those private shapes, dropping upstream's colour, the FT_* feedback gate and
// the SRefs personalization. These pins hold the upstream shape: they fail on the old seams
// because the second/third argument was a target or a value, not a GUIColors.

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { ScriptableType } from "../src/core/Core.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import * as Links from "../src/core/GameScript/ActionLinks.js";
import { HCStrings } from "../src/includes/strrefs.js";

const all = () =>
	Object.values(Links)
		.filter(Array.isArray)
		.flat()
		.filter((e) => Array.isArray(e) && typeof e[0] === "string");
const handler = (name) => all().find(([n]) => n === name)?.[1];

/** A displaymsg spy: records every upstream call as (method, ...args). */
const spyDisplaymsg = (calls, { hasRef = true } = {}) => ({
	hasStringReference: (ref) => (calls.push(["hasStringReference", ref]), hasRef),
	displayConstantStringName: (...args) => calls.push(["displayConstantStringName", ...args]),
	displayConstantStringValue: (...args) => calls.push(["displayConstantStringValue", ...args]),
	displayConstantString: (...args) => calls.push(["displayConstantString", ...args]),
	displayConstantStringAction: (...args) => calls.push(["displayConstantStringAction", ...args]),
	displayMsgCentered: (...args) => calls.push(["displayMsgCentered", ...args]),
});

test("AddXPObject prints GotQuestXP / GotXP with XPCHANGE (Actions.cpp:2953–2957)", () => {
	const actor = { addExperience: () => {}, InParty: true, Type: ScriptableType.ST_ACTOR };
	const base = {
		matching: { getScriptableFromObject: () => actor },
		setTokenAsString: () => {},
		playDefaultSound: () => {},
	};
	const quest = [];
	handler("addxpobject")({}, { int0Parameter: 500 }, { ...base, displaymsg: spyDisplaymsg(quest) });
	assert.deepEqual(quest, [
		["hasStringReference", HCStrings.GotQuestXP],
		["displayConstantStringName", HCStrings.GotQuestXP, GUIColors.XPCHANGE, actor],
	]);
	// no quest-XP string in this TLK → the numeric GotXP value branch
	const plain = [];
	handler("addxpobject")(
		{},
		{ int0Parameter: 500 },
		{ ...base, displaymsg: spyDisplaymsg(plain, { hasRef: false }) },
	);
	assert.deepEqual(plain, [
		["hasStringReference", HCStrings.GotQuestXP],
		["displayConstantStringValue", HCStrings.GotXP, GUIColors.XPCHANGE, 500],
	]);
});

test("RevealAreaOnMap prints WorldmapChange with XPCHANGE (:5100)", () => {
	const calls = [];
	const runtime = {
		worldmap: { getArea: () => ({ setAreaStatus: () => {} }) },
		displaymsg: spyDisplaymsg(calls),
	};
	handler("hideareaonmap")({}, { resref0Parameter: "AR1000" }, runtime);
	assert.deepEqual(calls, [], "HideAreaOnMap does not print");
	handler("revealareaonmap")({}, { resref0Parameter: "AR1000" }, runtime);
	assert.deepEqual(calls, [
		["displayConstantString", HCStrings.WorldmapChange, GUIColors.XPCHANGE],
	]);
});

test("PauseGame prints ScriptPaused with RED (:6545)", () => {
	const calls = [];
	const sender = { setWait: () => {}, releaseCurrentAction: () => {} };
	const runtime = {
		gameControl: { setDialogueFlags: () => {} },
		displaymsg: spyDisplaymsg(calls),
	};
	handler("pausegame")(sender, {}, runtime);
	assert.deepEqual(calls, [["displayConstantString", HCStrings.ScriptPaused, GUIColors.RED]]);
});

// Needs the BG2 demo disc, so it runs in the GRB_TEST_DATA gate like the other boot probes.
const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

test("a real boot exposes displaymsg on the script runtime and no transposed message seams", {
	skip,
}, async () => {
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
	const rt = eng.scriptRuntime;
	assert.ok(rt, "the script runtime exists");
	assert.equal(
		typeof rt.displaymsg?.displayConstantStringName,
		"function",
		"displaymsg is reachable",
	);
	for (const gone of [
		"displayMsgCentered",
		"displayConstantString",
		"displayConstantStringName",
		"displayConstantStringValue",
		"displayConstantStringAction",
		"hasStringReference",
	]) {
		assert.equal(rt[gone], undefined, `${gone} is displaymsg's job, not a runtime stand-in`);
	}
	// the seams that are NOT DisplayMessage stay (GSUtils' own DisplayStringCore + the audio cue)
	assert.equal(typeof rt.displayStringCore, "function");
	assert.equal(typeof rt.playDefaultSound, "function");
	// FT is reachable for the centered messages the actions pass through
	assert.equal(FT.ANY, 0xffff);
});
