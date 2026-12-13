// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	DF_FREEZE_SCRIPTS,
	DF_IN_DIALOG,
	DF_OPENCONTINUEWINDOW,
	DF_OPENENDWINDOW,
	DF_TALKCOUNT,
} from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import {
	Actor,
	AreaMap,
	Dialog,
	DialogHandler,
	GFFlags,
	Journal,
	Region,
	ScriptRuntime,
	setBits,
} from "../../../packages/engine/src/index.js";
import {
	importDialog,
	parseDlg,
} from "../../../packages/engine/src/plugins/DLGImporter/DLGImporter.js";

function header(flags, indices = []) {
	const offset = flags === null ? 48 : 52;
	const b = Buffer.alloc(offset + 16 * indices.length);
	b.write("DLG V1.0");
	b.writeUInt32LE(indices.length, 8);
	b.writeUInt32LE(offset, 12);
	if (flags !== null) b.writeUInt32LE(flags, 48);
	for (const [i, v] of indices.entries()) b.writeUInt32LE(v, offset + 16 * i + 12);
	return { bytes: b };
}
test("short headers use the profile default and long headers override it", () => {
	for (const forced of [false, true])
		for (const flags of [null, 0, 1, 2, 4, 8, 9]) {
			const runtime = { hasFeature: (f) => forced && f === GFFlags.FORCE_DIALOGPAUSE };
			assert.equal(importDialog(header(flags), runtime).Flags, flags ?? Number(!forced));
		}
});
test("duplicate weights overwrite, empty order slots revisit state zero", () => {
	const { order } = parseDlg(header(0, [2, 0, 0, 0xffffffff]));
	assert.deepEqual(order, [2, 0, 0, 0]);
	const d = new Dialog(
		"A",
		0,
		order,
		[0, 1, 2, 3].map((id) => ({ condition: { id } })),
	);
	const seen = [];
	assert.equal(
		d.findFirstState(null, {
			evaluateCondition: ({ id }) => {
				seen.push(id);
				return seen.length === 4;
			},
		}),
		0,
	);
	assert.deepEqual(seen, [2, 0, 0, 0]);
});
test("rumours sample a starting index and wrap once in physical order", () => {
	const d = new Dialog(
		"B",
		0,
		[2, 1, 0, 0, 0],
		[true, false, true, false, false].map((ok) => ({ condition: ok ? {} : null })),
	);
	const outcomes = [];
	for (let i = 0; i < 5; i++) {
		outcomes.push(
			d.findRandomState(null, {
				rand: (a, b) => {
					assert.deepEqual([a, b], [0, 4]);
					return i;
				},
				evaluateCondition: () => true,
			}),
		);
	}
	assert.deepEqual(outcomes, [0, 2, 2, 0, 0]);
	assert.equal(new Dialog("C", 0, [], []).findRandomState(null, { rand: () => assert.fail() }), -1);
});

const reply = (Flags, textStrRef = 0xffffffff, condition = null) => ({
	Flags,
	textStrRef,
	condition,
	actions: [],
	Dialog: "",
	stateIndex: 0,
	journalStrRef: 73,
});
function open(transitions, word = 0, sections = true) {
	const area = new AreaMap("AR0001");
	const target = new Actor(),
		speaker = new Actor({ InParty: 1 });
	for (const a of [speaker, target]) area.addActor(a, true);
	const game = { gameTime: 23, getCurrentArea: () => area, setControlStatus() {} };
	const journal = new Journal(game);
	let flags = DF_TALKCOUNT;
	const gameControl = {
		viewport: () => new Region(0, 0, 100, 100),
		moveViewportTo() {},
		getDialogueFlags: () => flags,
		setDialogueFlags: (v, op) => {
			flags = setBits(flags, v, op);
		},
	};
	const runtime = new ScriptRuntime({
		matching: { game },
		hasFeature: (f) => sections && f === GFFlags.JOURNAL_HAS_SECTIONS,
		log() {},
	});
	runtime.evaluateCondition = (condition, actor) => condition(actor);
	const events = [];
	const initial = {
		StrRef: 23,
		transitions,
		transitionsCount: transitions.length,
		condition: (actor) => actor.TalkCount === 0,
	};
	const handler = new DialogHandler({
		game,
		gameControl,
		runtime,
		journal,
		loadDialog: () => new Dialog("A", word, [0], [initial]),
		emit: (event) => events.push(event),
	});
	assert.equal(handler.initDialog(speaker, target, "A"), true);
	assert.equal(handler.dialogChoose(-1), true);
	assert.equal(target.TalkCount, 1);
	return {
		handler,
		events,
		journal,
		flags: () => flags,
		options: events.find((e) => e.type === "options").options.map((o) => o.index),
	};
}
test("Continue suppresses earlier replies, evaluates twice and retains higher indices", () => {
	for (const word of [0, 1, 2, 4, 8, 9]) {
		let calls = 0;
		const { handler, options, flags } = open(
			[
				reply(1, 11),
				reply(2, undefined, () => {
					calls++;
					return true;
				}),
				reply(1, 13),
				reply(1, 14),
			],
			word,
		);
		assert.deepEqual(options, [2, 3]);
		assert.equal(handler.dictionary.get("DialogOption"), 1);
		assert.equal(calls, 2);
		assert.equal(
			flags(),
			DF_IN_DIALOG | DF_OPENCONTINUEWINDOW | (word & 7 ? 0 : DF_FREEZE_SCRIPTS),
		);
		handler.endDialog();
		assert.equal(flags(), 0);
	}
});
test("a failed second Continue evaluation leaves the count and dictionary write intact", () => {
	let count = 0;
	const { handler, flags, options } = open([reply(2, undefined, () => ++count === 1)]);
	assert.equal(count, 2);
	assert.deepEqual(options, []);
	assert.equal(handler.dictionary.get("DialogOption"), 0);
	assert.equal(flags() & (DF_OPENCONTINUEWINDOW | DF_OPENENDWINDOW), 0);
	const rejected = open([reply(2, undefined, () => false)]);
	assert.ok(rejected.flags() & DF_OPENENDWINDOW);
});
test("final textless reply visits journal exactly once at dispatch across section profiles", () => {
	for (const sections of [true, false])
		for (const [mask, section] of [
			[0, 4],
			[64, 1],
			[256, 2],
			[320, 0],
		]) {
			let calls = 0;
			const { handler, journal, flags } = open(
				[reply(0xab07001a | mask, undefined, () => ++calls === 1)],
				1,
				sections,
			);
			assert.equal(calls, 1);
			assert.ok(flags() & DF_OPENENDWINDOW);
			assert.equal(journal.entries.length, 0);
			assert.equal(handler.dialogChoose(0), false);
			assert.equal(calls, 1);
			assert.deepEqual(journal.entries, [
				{
					strRef: 73,
					group: 7,
					section: sections ? section : 0,
					gameTime: 23,
					chapter: 0,
					unknown09: 0,
				},
			]);
			assert.equal(flags(), 0);
		}
});
test("an external link can display state one despite selecting state zero on re-entry", () => {
	const { handler, events } = open([{ ...reply(1, 11), Dialog: "B", stateIndex: 1 }]);
	const original = handler.getTarget();
	original.getDialog = () => "B";
	const makeState = (StrRef, condition) => ({
		StrRef,
		condition,
		transitions: [reply(8)],
		transitionsCount: 1,
	});
	let visits = 0;
	handler.loadDialog = (ref) =>
		new Dialog(
			ref,
			0,
			[0, 1],
			[makeState(40, () => ++visits === 1), makeState(41, () => assert.fail())],
		);
	assert.equal(handler.dialogChoose(0), true);
	assert.equal(handler.initialState, 0);
	assert.equal(handler.ds.StrRef, 41);
	assert.equal(visits, 1);
	assert.equal(original.TalkCount, 1);
	assert.deepEqual(
		events.filter((e) => e.type === "state").map((e) => e.index),
		[0, 1],
	);
});
