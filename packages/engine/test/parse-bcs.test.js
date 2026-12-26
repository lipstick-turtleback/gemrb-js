// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	ACF_MISSING_OBJECT,
	ACF_PRECOMPILED,
	AF_HAS_OBJECT,
	AF_SCRIPTLEVEL,
	TF_HAS_OBJECT,
	TF_MISSING_OBJECT,
	TF_PRECOMPILED,
} from "../src/core/GameScript/ScriptFlags.js";
import {
	Matching,
	MemoryStream,
	ParseBCS,
	Point,
	Region,
	Scriptable,
	ScriptableType,
} from "../src/index.js";

// A stub area must point to itself like GemRB's real Map (Map.cpp:201);
// SetMap guards on GetCurrentArea (Scriptable.cpp:102–106).
const stubMap = (o = {}) => {
	o.getCurrentArea = () => o;
	return o;
};

const stream = (...lines) =>
	new MemoryStream("test.bcs", new TextEncoder().encode(lines.join("\r\n")));
const selector = (name = "", first = 0, filters = [0, 0, 0, 0, 0]) =>
	`${first} ${"0 ".repeat(6)}${filters.join(" ")} "${name}"OB`;
const trigger = (id, object = selector(), params = '11 1 12 -13 "FiRsT" "SeCoNd" OB') => [
	"TR",
	`${id} ${params}`,
	object,
	"TR",
];
const action = (
	id,
	objects = [selector(), selector(), selector()],
	params = '7 8 9 10 11"ONE" "TWO" AC',
) => [`${id}OB`, objects[0], "OB", objects[1], "OB", objects[2], params];
const scriptStream = (triggers, responses) =>
	stream("SC", "CR", "CO", ...triggers, "CO", "RS", ...responses, "RS", "CR", "SC");
const warnings = () => {
	const messages = [];
	return { messages, log: (level, message) => messages.push([level, message]) };
};

test("decodes fixed BG2 IDS and filter arrays, preserving object name and variable width", () => {
	const parser = new ParseBCS();
	const objectName = "MiXeD".repeat(10);
	const object = parser.decodeObject(selector(objectName, 32, [-1, 3, 0, 0, 0]));
	assert.deepEqual(object.objectFields, [32, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
	assert.deepEqual(object.objectFilters, [-1, 3, 0, 0, 0]);
	assert.equal(object.objectName, objectName);
	assert.equal(object.objectNameVar, objectName.slice(0, 32));
	assert.deepEqual(object.objectRect, new Region());
	assert.equal(parser.decodeObject(selector()), null);
	assert.equal(parser.decodeObject(selector("", 0, [0, 5, 0, 0, 0])), null);
});

test("decodes IWD2 rectangles, appended IDS fields and the optional object rectangle", () => {
	const { log, messages } = warnings();
	const parser = new ParseBCS({
		objectIDSCount: 10,
		extraParametersCount: 2,
		hasAdditionalRect: true,
		log,
	});
	const front = "0 0 0 0 0 0 0 3 1 0 0 0 0 ";
	const object = parser.decodeObject(`${front}[2.3.20.30] "Bane" 11 23 OB`);
	assert.deepEqual(object.objectFields, [0, 0, 0, 0, 0, 0, 0, 3, 11, 23]);
	assert.deepEqual(object.objectFilters, [1, 0, 0, 0, 0]);
	assert.deepEqual(object.objectRect, new Region(2, 3, 18, 27));
	assert.equal(object.objectName, "Bane");
	assert.deepEqual(parser.decodeObject(`${front}"" 11 23 OB`).objectRect, new Region());
	assert.equal(parser.decodeObject(`${"0 ".repeat(13)}[2.3.20.30] "" 11 23 OB`), null);
	assert.equal(parser.decodeObject(`${"0 ".repeat(13)}"0.0.0.0 " 0 0 OB`), null);
	assert.deepEqual(messages, [["debug", "overriding: ++"]]);
});

test("object integers consume a single separator and diagnose oversized or unclosed records", () => {
	const { log, messages } = warnings();
	const parser = new ParseBCS({ objectIDSCount: 2, maxObjectNesting: 0, log });
	assert.deepEqual(parser.decodeObject('1  2 "Name"OB').objectFields.slice(0, 2), [1, 0]);
	assert.deepEqual(
		parser.decodeObject(`${"0".repeat(33)}5 "Name"OB`).objectFields.slice(0, 2),
		[0, 5],
	);
	assert.equal(parser.decodeObject('1 2 "Name"').objectName, "Name");
	assert.deepEqual(messages, [
		["warning", 'Got confused parsing object line: 1  2 "Name"OB'],
		["error", "Truncating too big integer!"],
		["warning", 'Got confused parsing object line: 1 2 "Name"'],
	]);
	assert.throws(() => new ParseBCS({ objectIDSCount: 11 }), RangeError);
	assert.throws(() => new ParseBCS({ maxObjectNesting: -1 }), RangeError);
	assert.throws(() => new ParseBCS({ objectIDSCount: 7, extraParametersCount: 8 }), RangeError);
});

test("reads trigger ID, operand order, PST point and missing-object metadata", () => {
	const parser = new ParseBCS({ hasTriggerPoint: true, triggerFlags: { 17: TF_HAS_OBJECT } });
	const t = parser.readTrigger(
		stream(...trigger(0x4011, selector(), '11 1 12 -13 [-3,5] "MiXeD" "Case" OB')),
	);
	assert.deepEqual(t, {
		triggerID: 17,
		int0Parameter: 11,
		flags: 1 | TF_MISSING_OBJECT | TF_PRECOMPILED,
		int1Parameter: 12,
		int2Parameter: -13,
		pointParameter: new Point(-3, 5),
		string0Parameter: "mixed",
		string1Parameter: "case",
		objectParameter: null,
	});
	const malformed = parser.readTrigger(
		stream(...trigger(17, selector("NPC"), '11 0 12 13 [1:2] "x" "y" OB')),
	);
	assert.deepEqual(malformed.pointParameter, new Point(1, 0));
	assert.equal(malformed.string0Parameter, "");
	assert.equal(malformed.flags, TF_PRECOMPILED);

	const invalid = stream(...trigger(0x4000 + 300), "CO");
	assert.equal(parser.readTrigger(invalid), null);
	assert.equal(invalid.readLine(), "CO");
});

test("NextTriggerObject applies first when consecutive overrides occur and keeps decoded flags", () => {
	const parser = new ParseBCS({ nextTriggerObjectID: 224, triggerFlags: { 17: TF_HAS_OBJECT } });
	const condition = parser.readCondition(
		stream(
			"CO",
			...trigger(224, selector("First")),
			...trigger(224, selector("Second")),
			...trigger(224),
			...trigger(224, selector("Third")),
			...trigger(17),
			"CO",
		),
	);
	assert.deepEqual(
		condition.triggers.map((t) => [t.triggerID, t.objectParameter?.objectName]),
		[
			[224, "First"],
			[17, "Third"],
		],
	);
	assert.equal(condition.triggers[1].flags, 1 | TF_MISSING_OBJECT | TF_PRECOMPILED);
});

test("EE: NextTriggerObject redirects who evaluates the trigger and keeps its own object", () => {
	const read = (redirectsSender) =>
		new ParseBCS({
			nextTriggerObjectID: 224,
			redirectsSender,
			triggerFlags: { 17: TF_HAS_OBJECT },
		}).readCondition(
			stream("CO", ...trigger(224, selector("Who")), ...trigger(17, selector("Target")), "CO"),
		).triggers[0];
	const ee = read(true);
	assert.deepEqual([ee.senderObject.objectName, ee.objectParameter.objectName], ["Who", "Target"]);
	const upstream = read(false);
	assert.deepEqual(
		[upstream.senderObject, upstream.objectParameter.objectName],
		[undefined, "Who"],
	);
});

test("reads response weights and action slots, including both script-level and missing-object flags", () => {
	const { log, messages } = warnings();
	const parser = new ParseBCS({
		actionFlags: { 0: AF_SCRIPTLEVEL, 17: AF_SCRIPTLEVEL | AF_HAS_OBJECT },
		log,
	});
	const response = parser.readResponse(
		stream(
			"RE",
			"999AC",
			...action("0017", [selector(), selector(), selector("Third")]),
			"AC",
			...action(17, [selector("Override"), selector(), selector()], '7 -8 9 10 11"ONE" "TWO" AC'),
			"AC",
			...action(500),
			"RE",
		),
	);
	assert.equal(response.weight, 255);
	const [first, second, third] = response.actions;
	assert.equal(first.actionID, 17);
	assert.equal(first.int0Parameter, -1);
	assert.equal(first.flags, ACF_PRECOMPILED | ACF_MISSING_OBJECT);
	assert.equal(first.objects[2].objectName, "Third");
	assert.equal(second.flags, ACF_PRECOMPILED);
	assert.deepEqual(second.pointParameter, new Point(-8, 9));
	assert.deepEqual(
		[second.int1Parameter, second.int2Parameter, second.string0Parameter, second.string1Parameter],
		[10, 11, "one", "two"],
	);
	assert.equal(third.actionID, 0);
	assert.equal(third.int0Parameter, 7);
	assert.deepEqual(messages, [["error", "Invalid script action ID!"]]);
	assert.deepEqual(parser.readResponse(stream("RE", "08 AC")), { weight: 8, actions: [] });
	assert.deepEqual(parser.readResponse(stream("RE", "-1")), { weight: 255, actions: [] });
});

test("scanf scanset failure for an empty first string leaves the second string empty", () => {
	const parser = new ParseBCS();
	const t = parser.readTrigger(stream(...trigger(17, selector(), '11 0 12 13 "" "Skipped" OB')));
	assert.equal(t.string1Parameter, "");
	const response = parser.readResponse(
		stream("RE", "100AC", ...action(17, undefined, '7 8 9 10 11"" "Skipped" AC'), "RE"),
	);
	assert.equal(response.actions[0].string1Parameter, "");
});

test("handles full script block delimiters, zero-action responses and truncated responses", () => {
	const { log, messages } = warnings();
	const parser = new ParseBCS({ log });
	assert.equal(parser.readScript(stream("BAD")), null);
	assert.equal(parser.readScript(stream()), null);
	assert.deepEqual(messages, [
		["warning", "Not a Compiled Script file"],
		["warning", "Not a Compiled Script file"],
	]);
	assert.deepEqual(parser.readScript(stream("SC", "SC")), { responseBlocks: [] });
	const script = parser.readScript(
		stream(
			"SC",
			"CR",
			"CO",
			"CO",
			"RS",
			"RE",
			"25",
			"RS",
			"CR",
			"CR",
			"CO",
			"CO",
			"RS",
			"RS",
			"CR",
			"SC",
		),
	);
	assert.equal(script.responseBlocks.length, 2);
	assert.deepEqual(script.responseBlocks[0].responseSet.responses, [{ weight: 25, actions: [] }]);
	assert.deepEqual(script.responseBlocks[1].responseSet.responses, []);
	assert.deepEqual(parser.readResponse(stream("RE", "100AC")), { weight: 100, actions: [] });
	assert.equal(parser.readResponse(stream("RE", "100AC", ...action(17))).actions.length, 1);
});

test("compiled action and trigger selectors feed the existing Matching overloads", () => {
	const parser = new ParseBCS();
	const script = parser.readScript(
		scriptStream(trigger(17, selector("TARGET")), [
			"RE",
			"100AC",
			...action(7, [selector(), selector("TARGET"), selector("OTHER")]),
			"RE",
		]),
	);
	const { condition, responseSet } = script.responseBlocks[0];
	const sender = new Scriptable(ScriptableType.ST_AREA);
	const target = new Scriptable(ScriptableType.ST_DOOR);
	const other = new Scriptable(ScriptableType.ST_CONTAINER);
	sender.setMap(
		stubMap({
			getActor: () => null,
			getTileMap: () => ({
				getDoor: (name) => (name === "TARGET" ? target : null),
				getContainer: (name) => (name === "OTHER" ? other : null),
				getInfoPoint: () => null,
			}),
		}),
	);
	const matching = new Matching();
	assert.equal(matching.getScriptableFromObject(sender, condition.triggers[0]), target);
	assert.equal(
		matching.getScriptableFromObject(sender, responseSet.responses[0].actions[0]),
		target,
	);
	assert.equal(
		matching.getScriptableFromObject2(sender, responseSet.responses[0].actions[0]),
		other,
	);
});

test("direct stream reader decodes every compiled script on the BG2 demo disc", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { parseBcs } = await import("./helpers/ParseBcsReference.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler, key } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const refs = [...key.resources.values()].filter((e) => e.type === TYPE_BY_EXT.bcs);
	assert.ok(refs.length >= 300);

	let actions = 0;
	let triggers = 0;
	for (const { resRef } of refs) {
		const parser = new ParseBCS({
			nextTriggerObjectID: 224, // shared/gemtrig.ids, first definition
			log: (level, message) => assert.fail(`${resRef} ${level}: ${message}`),
		});
		const bytes = await scheduler.getBytes(resRef, TYPE_BY_EXT.bcs);
		if (!bytes.length) continue;
		const direct = parser.readScript(new MemoryStream(resRef, bytes));
		const behavioral = parseBcs({ name: resRef, bytes });
		assert.equal(direct.responseBlocks.length, behavioral.blocks.length, resRef);
		for (const [i, block] of direct.responseBlocks.entries()) {
			const expected = behavioral.blocks[i];
			const expectedTriggers = expected.conditions.flatMap((condition) => condition.triggers);
			assert.deepEqual(
				block.condition.triggers.map((t) => [t.triggerID, t.int0Parameter]),
				expectedTriggers.map((t) => [t.id, t.int0]),
				resRef,
			);
			triggers += block.condition.triggers.length;
			assert.equal(block.responseSet.responses.length, expected.responses.length, resRef);
			for (const [j, response] of block.responseSet.responses.entries()) {
				assert.equal(response.weight, expected.responses[j].weight, resRef);
				assert.deepEqual(
					response.actions.map((a) => [
						a.actionID,
						a.int0Parameter,
						a.pointParameter.x,
						a.pointParameter.y,
						a.int1Parameter,
						a.int2Parameter,
					]),
					expected.responses[j].actions.map((a) => [a.id, a.int0, a.x, a.y, a.int1, a.int2]),
					resRef,
				);
				actions += response.actions.length;
			}
		}
	}
	assert.ok(triggers > 1000);
	assert.ok(actions > 1000);
});
