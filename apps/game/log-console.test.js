// window.__grbLog host control (log-console.js): live filter changes reach the
// engine logger, persist to storage, and restore on the next page load.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	createLogger,
	DebugMode,
	getDebugModes,
	Region,
	setDebugMode,
	TextContainer,
} from "@gemrb-js/engine";
import {
	createLogControl,
	DEFAULT_LOG_CONFIG,
	LOG_STORAGE_KEY,
	mountDebugGeometry,
} from "./log-console.js";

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

test("game log filters leave layout overlays off until explicitly enabled", () => {
	const saved = getDebugModes();
	try {
		setDebugMode(DebugMode.NONE);
		const storage = memoryStorage();
		// Older filters saved a snapshot that included auto-enabled GUI bits.
		storage.setItem(
			LOG_STORAGE_KEY,
			JSON.stringify({ level: "message", debugMode: DebugMode.TEXT }),
		);
		const ctl = createLogControl(createLogger({ sink: () => {} }), { storage, out: quietOut });
		const clip = new Region(0, 0, 100, 100);
		const container = new TextContainer(clip);
		const debugRects = [];
		const video = { drawRect: (...args) => debugRects.push(args) };
		ctl.enable("gui");
		ctl.level("debug");
		for (const mode of ["TEXT", "VIEWS", "WINDOWS", "FONTS"])
			assert.equal(ctl.debugMode()[mode], false, mode);
		container.drawSelf(video, clip, clip);
		assert.equal(debugRects.length, 0);
		ctl.debugMode("TEXT", true);
		ctl.disable("gui");
		container.drawSelf(video, clip, clip);
		assert.equal(debugRects.length, 2, "explicit text debugging still draws layout bounds");
	} finally {
		setDebugMode(saved);
	}
});

test("GUI geometry accepts a URL override and the drawer checkbox controls the same flags", () => {
	const saved = getDebugModes();
	try {
		setDebugMode(DebugMode.NONE);
		let invalidations = 0;
		const logger = createLogger({ sink: () => {} });
		const storage = memoryStorage();
		const ctl = createLogControl(logger, {
			storage,
			urlGeometry: "1",
			onGeometryChange: () => invalidations++,
		});
		let change;
		const checkbox = {
			checked: false,
			addEventListener: (_type, listener) => {
				change = listener;
			},
		};
		mountDebugGeometry(checkbox, ctl);
		assert.equal(checkbox.checked, true);
		assert.equal(ctl.debugMode().TEXT, true);
		assert.equal(invalidations, 1);
		checkbox.checked = false;
		change();
		assert.equal(ctl.debugMode().TEXT, false);
		assert.equal(invalidations, 2);
		ctl.debugMode("WINDOWS", true);
		assert.equal(checkbox.checked, true);
		assert.equal(storage.m.has(LOG_STORAGE_KEY), false);
		assert.equal(createLogControl(logger, { urlGeometry: "0" }).geometry(), false);
	} finally {
		setDebugMode(saved);
	}
});
