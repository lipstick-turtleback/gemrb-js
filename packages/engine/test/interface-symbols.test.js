// Interface symbol-table registry (Interface.cpp:2037–2103): LoadSymbol slot reuse,
// GetSymbolIndex dedupe, GetSymbol/DelSymbol error paths, and the rule-12 refusals.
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
import { delSymbol, getSymbol, getSymbolIndex, loadSymbol } from "../src/core/Interface.js";

class StreamStub {
	constructor(text) {
		this.bytes = new TextEncoder().encode(text);
		this.size = this.bytes.length;
	}
	read() {
		return this.bytes;
	}
}

function mkGamedata(files) {
	return { getResourceStream: (ref) => (files[ref] ? new StreamStub(files[ref]) : null) };
}

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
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

test("LoadSymbol loads once and dedupes by name (:2039–2042)", () => {
	const gd = mkGamedata({ DLGINST: "IDS V1.0\n0 TOOLTIP\n1 SEE\n" });
	const i = loadSymbol("DLGINST", gd);
	assert.equal(i, 0);
	assert.equal(loadSymbol("DLGINST", gd), 0, "already loaded → same index");
	assert.equal(getSymbolIndex("DLGINST"), 0);
	assert.equal(getSymbol(i).valueOf("SEE"), 1);
});

test("DelSymbol frees the slot and LoadSymbol reuses it (:2056–2062)", () => {
	const gd = mkGamedata({ A: "0 ONE\n", B: "0 TWO\n" });
	const ia = loadSymbol("A", gd);
	const ib = loadSymbol("B", gd);
	assert.notEqual(ia, ib);
	assert.equal(delSymbol(ia), true);
	assert.equal(getSymbol(ia), null, "freed slot reads null");
	assert.equal(delSymbol(ia), false, "double delete is an error (:2099)");
	assert.equal(loadSymbol("A", gd), ia, "freed slot reused before appending");
	assert.equal(getSymbolIndex("A"), ia);
	assert.notEqual(getSymbolIndex("B"), ia, "B keeps its own slot");
});

test("GetSymbol rejects out-of-range indexes (:2085–2087)", () => {
	assert.equal(getSymbol(99), null);
	assert.equal(delSymbol(99), false);
});

test("a missing IDS resource logs the rule-12 ERROR and returns -1", () => {
	const { lines, result } = captureLogs(() => loadSymbol("NOPE", mkGamedata({})));
	assert.equal(result, -1);
	assert.ok(lines.some((l) => l.includes("LoadSymbol: 'NOPE' IDS resource not found")));
});
