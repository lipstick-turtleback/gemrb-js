// window.__grbLog host control (log-console.js): live filter changes reach the
// engine logger, persist to storage, and restore on the next page load.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createLogger, getDebugModes, setDebugMode } from "@grb/engine";
import { createLogControl, DEFAULT_LOG_CONFIG, LOG_STORAGE_KEY } from "./log-console.js";

const memoryStorage = () => {
	const m = new Map();
	return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
};
const quietOut = { table() {}, log() {} };

test("defaults apply when storage is empty; ?grbLog overrides the level without saving it", () => {
	const saved = getDebugModes();
	try {
		const logger = createLogger({ sink: () => {} });
		const storage = memoryStorage();
		const ctl = createLogControl(logger, { storage, urlLevel: "debug", out: quietOut });
		assert.equal(ctl.level(), "debug");
		assert.deepEqual(ctl.config().categories, DEFAULT_LOG_CONFIG.categories);
		assert.equal(storage.m.has(LOG_STORAGE_KEY), false);
	} finally {
		setDebugMode(saved, 0);
	}
});

test("enable/disable/only/set change the live filter and persist", () => {
	const saved = getDebugModes();
	try {
		const lines = [];
		const logger = createLogger({ sink: (e) => lines.push(e) });
		const storage = memoryStorage();
		const ctl = createLogControl(logger, { storage, out: quietOut });
		ctl.disable("combat");
		logger.combat("Attack", "muted");
		ctl.enable("combat");
		logger.combat("Attack", "shown");
		assert.deepEqual(
			lines.map((e) => e.message),
			["shown"],
		);
		ctl.only("dialog");
		assert.equal(ctl.config().categories.combat, "off");
		assert.equal(ctl.config().categories.dialog, "debug");
		ctl.set("dialog", "warning");
		assert.equal(JSON.parse(storage.m.get(LOG_STORAGE_KEY)).categories.dialog, "warning");

		// a fresh page load restores the saved filter
		const next = createLogger({ sink: () => {} });
		createLogControl(next, { storage, out: quietOut });
		assert.equal(next.getConfig().categories.dialog, "warning");
		assert.equal(next.getConfig().categories.combat, "off");

		ctl.reset();
		assert.deepEqual(ctl.config().categories, DEFAULT_LOG_CONFIG.categories);
	} finally {
		setDebugMode(saved, 0);
	}
});

test("list() reports every category; debugMode() flips raw GemRB bits; storage failures are harmless", () => {
	const saved = getDebugModes();
	try {
		const broken = {
			getItem() {
				throw new Error("blocked");
			},
			setItem() {
				throw new Error("blocked");
			},
		};
		const ctl = createLogControl(createLogger({ sink: () => {} }), {
			storage: broken,
			out: quietOut,
		});
		const rows = ctl.list();
		assert.equal(rows.length, Object.keys(ctl.categories()).length);
		assert.ok(rows.some((r) => r.category === "loop" && r.level === "warning"));
		assert.equal(ctl.debugMode("PATHFINDER", true).PATHFINDER, true);
		assert.equal(ctl.debugMode("PATHFINDER", false).PATHFINDER, false);
		assert.throws(() => ctl.debugMode("nope", true), /unknown DebugMode/);
		ctl.disable("loop"); // setItem throws inside; the filter still applies
		assert.equal(ctl.config().categories.loop, "off");
	} finally {
		setDebugMode(saved, 0);
	}
});
