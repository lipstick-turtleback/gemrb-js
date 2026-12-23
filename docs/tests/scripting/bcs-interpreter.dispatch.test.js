// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/bcs-interpreter.md §11 "Warning naming" and
// §4 "Action dispatch and queue" — the unknown-action law as the page now states
// it: upstream names the record from the linked ACTION.ids table and installs
// the empty `NoAction` in that dispatch slot (GameScript.cpp:2175–2177 `PrintAction`,
// :2283–2290 the `Unknown ` warning, Actions.cpp:98–101 the empty body), so one
// unbound id warns once and its next dispatch runs the no-op and releases.
// Port anchors: GameScript.js:643–647 (slot write + warning), :647 (the release
// the installed no-op reaches), ScriptTables.js:432 (`getActionName` is
// `IDSImporter symbolOf`, IDSImporter.js:66–68). The line carries the numeric id
// *and* the linked table's name, as upstream's `Action: <id> <symbol>` does
// (ledger BCS-WARN-1): a bound id prints both, an unbound one prints the id with
// an empty name.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptRuntime } from "../../../packages/engine/src/index.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

/** A one-line ACTION.ids: the two ids every assertion below uses. */
const actionSymbols = parseIds("174 EQUIPRANGED\n400 TALKTO\n", "ACTION.ids");

/** The dispatch services `executeAction` touches, plus the log sink. */
function runtime() {
	const logs = [];
	const rt = new ScriptRuntime({
		log: (level, message) => logs.push(`${level}: ${message}`),
		actions: [],
		actionFlags: [],
		hasFeature: () => false,
		// ScriptTables.js:432 wires exactly this shape.
		getActionName: (id) => actionSymbols.symbolOf(id),
	});
	rt.logs = logs;
	return rt;
}

/** A sender that is not an actor (Type 0 skips the sleep/death gates). */
function sender() {
	return {
		Type: 0,
		scriptName: "TEST",
		CurrentAction: null,
		CurrentActionTicks: 0,
		released: 0,
		releaseCurrentAction() {
			this.released++;
			this.CurrentAction = null;
		},
		activate() {},
		getStat: () => 0,
	};
}

const record = (actionID) => ({ actionID, flags: 0, objects: [] });

test("an unbound action id warns once, names itself from the linked table, and poisons the slot", () => {
	const rt = runtime();
	const s = sender();
	// A bound id: the warning carries the numeric id and the ACTION.ids symbol
	// (:2175–2177, :2283–2290); the table stores symbols lower-case
	// (IDSImporter.cpp:36–43, page §30).
	rt.executeAction(s, record(400));
	assert.deepEqual(rt.logs, ["warning: Unknown Action: 400 talkto"]);
	assert.equal(s.released, 1);
	// The slot is now poisoned with the empty NoAction (Actions.cpp:98–101): the
	// second dispatch finds a handler, so it neither warns nor names anything,
	// and the ordinary non-blocking release still runs (:2308–2312).
	rt.executeAction(s, record(400));
	assert.deepEqual(rt.logs, ["warning: Unknown Action: 400 talkto"]);
	assert.equal(s.released, 2);
	assert.equal(typeof rt.actions[400], "function");
});

test("an id absent from ACTION.ids still poisons the slot; only its name is missing", () => {
	const rt = runtime();
	const s = sender();
	assert.equal(actionSymbols.symbolOf(999), undefined);
	rt.executeAction(s, record(999));
	assert.equal(rt.logs.length, 1);
	// The id is printed even though the table has no name for it (BCS-WARN-1);
	// upstream's `PrintAction` leaves the symbol slot empty, hence the trailing space.
	assert.match(rt.logs[0], /^warning: Unknown Action: 999 ?$/);
	assert.equal(typeof rt.actions[999], "function");
	// Once per id, not once per dispatch.
	rt.executeAction(s, record(999));
	assert.equal(rt.logs.length, 1);
	assert.equal(s.released, 2);
});
