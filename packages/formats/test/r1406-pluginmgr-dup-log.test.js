// r1406 — rule-12: PluginMgr::RegisterPlugin's duplicate branch now logs the upstream
// WARNING (the PluginLoader logs the failed Register at PluginLoader.cpp:128–129;
// with dlopen replaced by ES module imports the port keeps the log at the registry).
// The dlopen failure paths ("Cannot Load", "Skipping invalid plugin", version
// mismatch) are statically dead in the port — plugins are compiled in.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { PluginMgr } from "../src/core/PluginMgr.js";

test("r1406 registerPlugin duplicate logs WARNING and returns false (PluginLoader.cpp:128–129)", () => {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const mgr = new PluginMgr();
		assert.equal(
			mgr.registerPlugin(0x3f4, () => ({})),
			true,
			"first registration succeeds",
		);
		assert.equal(
			mgr.registerPlugin(0x3f4, () => ({})),
			false,
			"duplicate rejected",
		);
		assert.ok(
			lines.some(
				(l) =>
					l.startsWith("WARNING [PluginLoader]") &&
					l.includes("Plugin Registration Failed! Perhaps a duplicate?"),
			),
			`got: ${JSON.stringify(lines)}`,
		);
		// control: the first registration logged nothing
		const fresh = new PluginMgr();
		lines.length = 0;
		fresh.registerPlugin(0x3f4, () => ({}));
		assert.equal(lines.length, 0, "no warning on first registration");
	} finally {
		setMainLogLevel(previous);
	}
});
