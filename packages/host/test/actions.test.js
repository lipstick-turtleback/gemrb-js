// SPDX-License-Identifier: GPL-2.0-or-later
// What the bars around the game may do, and when.
import assert from "node:assert/strict";
import test from "node:test";
import { TargetMode } from "@gemrb-js/engine";
import { createActions } from "../src/actions.js";

function bars({ commands = true, modal = false, page = null, target = TargetMode.None } = {}) {
	const calls = [];
	const note =
		(name, answer) =>
		(...args) => {
			calls.push([name, ...args]);
			return answer;
		};
	const windows = {
		hasModal: () => modal,
		hasTopWindow: () => page !== null,
		getTopPage: () => page,
		giveItem: note("give", false),
		selectPC: note("show"),
		toggleInventory: note("inventory"),
		closeTop: note("close"),
	};
	const eng = {
		canIssuePlayerCommand: () => commands,
		togglePause: note("pause"),
		restParty: note("rest"),
		control: {
			overMe: "door",
			getTargetMode: () => target,
			performActionOn: note("act on"),
			selectActor: note("select"),
		},
		game: { selected: [], selectActor: note("add"), selectPCSingle: note("single") },
	};
	const state = { windows };
	const actions = createActions(eng, () => state.windows, {
		focus: note("focus"),
		changed: note("changed"),
	});
	return { actions, calls, state };
}
const pc = { InParty: 3 };

test("a button of the bar opens its window", () => {
	const { actions, calls } = bars();
	actions.invoke("inventory");
	assert.deepEqual(calls, [["inventory"], ["changed"]]);
	assert.ok(actions.actions.has("map"));
});

test("nothing works in a cutscene or under a modal window", () => {
	for (const state of [{ commands: false }, { modal: true }]) {
		const { actions, calls } = bars(state);
		actions.invoke("rest");
		actions.pick(pc, false);
		actions.openInventory(pc);
		actions.selectAll();
		assert.deepEqual(calls, [], JSON.stringify(state));
	}
});

test("before the windows are open a button does nothing, and says so in the log", () => {
	const { actions, calls, state } = bars();
	state.windows = null;
	actions.invoke("inventory");
	actions.invoke("no such action");
	actions.closeTop();
	assert.deepEqual(calls, [["changed"]]);
});

test("a click on a portrait means what the screen is about", () => {
	const click = (state, add = false) => {
		const { actions, calls } = bars(state);
		actions.pick(pc, add);
		return calls;
	};
	assert.deepEqual(click({}), [["select", 3]]);
	assert.deepEqual(click({}, true), [["add", pc, true]], "with Shift");
	assert.deepEqual(click({ target: TargetMode.Cast }), [["act on", pc]], "a spell");
	assert.deepEqual(click({ page: "inventory" }), [["give", pc], ["show", pc], ["changed"]]);
	assert.deepEqual(click({ page: "journal" }), [["single", 3]]);
});

test("a second click on a portrait opens the inventory, or turns its page", () => {
	const closed = bars();
	closed.actions.openInventory(pc);
	assert.deepEqual(closed.calls, [["add", pc, true, 1], ["inventory"], ["changed"]]);
	const open = bars({ page: "inventory" });
	open.actions.openInventory(pc);
	assert.deepEqual(open.calls, [["show", pc]]);
});
