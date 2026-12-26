// SPDX-License-Identifier: GPL-2.0-or-later
// r1949 — LB-1's fifth file (GameData.cpp:378–403) and the one defect the read found (GD-1):
// SaveStore erases the cached Store so the next GetStore re-reads the STO it just wrote
// (:400–402). The parsed-STO cache lives host-side, so that eviction is the `forgetStore`
// seam — and a host without it used to lose the eviction silently (the r1946 rule-12 class).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GameData } from "../src/core/GameData.js";
import { Store } from "../src/core/Store.js";

let logs = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "GameData" && msg.level === LogLevel.WARNING) logs.push(msg.message);
	},
	flush() {},
});

const mk = (services) =>
	new GameData({
		loadStore: (ref) => Object.assign(new Store(), { Name: ref }),
		...services,
	});

test("r1949 SaveStore forgets the parsed store through the seam (GameData.cpp:400–402)", () => {
	const forgotten = [];
	const gd = mk({ forgetStore: (ref) => forgotten.push(ref) });
	const store = gd.getStore("STORE1");
	logs = [];
	gd.saveStore(store);
	assert.deepEqual(
		forgotten,
		["STORE1"],
		"the seam is what makes the next GetStore re-read the file",
	);
	assert.deepEqual(logs, [], "a wired seam says nothing");
	assert.equal(gd.stores.size, 0, "upstream also erases its own map entry");
});

test("r1949 a missing forgetStore seam is logged, not skipped (rule 12)", () => {
	const gd = mk({});
	const store = gd.getStore("STORE1");
	logs = [];
	gd.saveStore(store);
	assert.equal(gd.stores.size, 0, "the save still happens; only the host cache is left stale");
	assert.equal(logs.length, 1);
	assert.match(logs[0], /no forgetStore seam/);
	assert.match(logs[0], /STORE1/, "the log names the store");
});

test("r1949 SaveStore keeps upstream's null early return and the uncached-store error", () => {
	const gd = mk({ forgetStore: () => {} });
	gd.saveStore(null);
	assert.equal(gd.stores.size, 0);
	assert.throws(
		() => gd.saveStore(Object.assign(new Store(), { Name: "UNCACHED" })),
		/wasn't cached/,
	);
});
