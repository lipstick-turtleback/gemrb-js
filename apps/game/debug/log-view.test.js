// SPDX-License-Identifier: GPL-2.0-or-later
// The live log of the debug drawer.
import assert from "node:assert/strict";
import test from "node:test";
import { createLogger, LOG_LEVEL } from "@gemrb-js/engine";
import { fakePage } from "../testing/fake-page.js";
import { LINES, mountLogView } from "./log-view.js";

/** The Log pane, open, with a logger of its own; `run` is the pause between two updates. */
function openLog(t) {
	const { byId } = fakePage(t, { phase: "playing" });
	const logger = createLogger({ level: LOG_LEVEL.DEBUG, sink: () => {} });
	const pauses = [];
	byId("log-level").value = "debug";
	mountLogView(logger, (work) => pauses.push(work));
	const send = (id, type) => byId(id).dispatchEvent(new Event(type));
	const lines = () => byId("log-list").children.map((line) => line.children[2].children[0]);
	send("pane-log", "shown");
	return {
		byId,
		logger,
		pauses,
		send,
		lines,
		run() {
			for (const work of pauses.splice(0)) work();
		},
	};
}

test("the log follows what happens, in one update for many lines, and stays short", (t) => {
	const { byId, logger, pauses, lines, run } = openLog(t);
	assert.equal(byId("log-empty").hidden, false, "it says that there is nothing");
	logger.message("Core", "first");
	logger.message("Core", "second");
	assert.equal(pauses.length, 1);
	run();
	assert.deepEqual(lines(), ["first", "second"]);
	assert.equal(byId("log-empty").hidden, true);
	for (let i = 0; i < 2 * LINES; i++) logger.message("Core", `line ${i}`);
	assert.equal(pauses.length, 1);
	run();
	assert.equal(lines().length, LINES);
	assert.equal(lines().at(-1), `line ${2 * LINES - 1}`, "the oldest go");
});

test("the level, the search and the button sift what is shown", (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1000 });
	const { byId, logger, send, lines, run } = openLog(t);
	logger.error("Core", "no such area");
	logger.warning("Audio", "no such sound");
	logger.message("Core", "area loaded");
	run();
	assert.equal(lines().length, 3);
	byId("log-search").value = "NO such";
	send("log-search", "input");
	assert.deepEqual(lines(), ["no such area", "no such sound"]);
	byId("log-search").value = "";
	byId("log-level").value = "error";
	send("log-level", "change");
	assert.deepEqual(lines(), ["no such area"]);
	logger.warning("Core", "another");
	run();
	assert.deepEqual(lines(), ["no such area"], "new lines are sifted too");
	byId("log-level").value = "debug";
	send("log-clear", "click");
	assert.deepEqual(lines(), []);
	t.mock.timers.tick(5);
	logger.message("Core", "after");
	run();
	assert.deepEqual(lines(), ["after"]);
});

test("a closed log does no work, and is up to date when it opens", (t) => {
	const { byId, logger, pauses, send, lines } = openLog(t);
	byId("debug-drawer").hidden = true;
	logger.message("Core", "unseen");
	assert.deepEqual([pauses.length, lines().length], [0, 0]);
	byId("debug-drawer").hidden = false;
	send("pane-log", "shown");
	assert.deepEqual(lines(), ["unseen"]);
});
