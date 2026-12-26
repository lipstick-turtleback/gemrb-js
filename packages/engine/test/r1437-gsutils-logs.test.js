// r1437 — rule-12: GSUtils.cpp guard logs that were missing or rephrased are now
// verbatim (owner "GameScript"): AddXP core "Can't perform AddXP2DA/AddXPVar!"
// (GSUtils.cpp:2533), SetupWishCore "Cannot find wish.2da." (:2078), GetItemDistance
// "Item couldn't be found: {}." (:2054, re-pinned in move-item.test.js), GetVVCEffect
// "Failed to create effect." (:941, re-pinned in gsutils-cores.test.js).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { addXPCore, setupWishCore } from "../src/core/GameScript/GSUtils.js";

function capture(fn) {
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
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("r1437 addXPCore logs Can't perform AddXP2DA/AddXPVar! without the xp table (GSUtils.cpp:2533)", () => {
	const runtime = {
		matching: { game: {} },
		gameData: { loadTable: () => null },
		hasFeature: () => false,
		hasFeedback: () => false,
	};
	const { lines } = capture(() =>
		addXPCore({ int0Parameter: 0, string0Parameter: "1" }, runtime, false),
	);
	assert.deepEqual(lines, ["ERROR [GameScript] Can't perform AddXP2DA/AddXPVar!"]);
});

test("r1437 setupWishCore logs Cannot find wish.2da. (GSUtils.cpp:2078)", () => {
	const runtime = {
		matching: { game: {} },
		gameData: { loadTable: () => null },
	};
	const { lines } = capture(() => setupWishCore({}, 0, 5, runtime));
	assert.deepEqual(lines, ["ERROR [GameScript] Cannot find wish.2da."]);
});
