// Interface::LoadEncoding (Interface.cpp:1607–1662) and the canonical
// Interface::TLKEncoding struct (Interface.h:361): EE short-circuit, INI charset
// + wide/multibyte lists, NoSpaces, and the logged refusal on a missing stream.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { getTLKEncoding, loadEncoding, setConfig } from "../src/core/Interface.js";

test("EE games short-circuit to UTF-8 multibyte (:3047–3051)", () => {
	const enc = getTLKEncoding();
	assert.equal(loadEncoding({ config: { GameType: "bg2ee" } }), true);
	assert.equal(enc.encoding, "UTF-8");
	assert.equal(enc.multibyte, true);
	assert.equal(enc.widechar, false);
});

test("classic INI selects encoding, widechar, and NoSpaces (:3053–3088)", () => {
	const gamedata = {
		getResourceStream: () => "[encoding]\nTLKEncoding = GBK\nNoSpaces = 1\n",
	};
	const enc = getTLKEncoding();
	setConfig({ GameType: "bg2", Encoding: "chinese" });
	try {
		assert.equal(loadEncoding({ gamedata }), true);
		assert.equal(enc.encoding, "GBK");
		assert.equal(enc.widechar, true);
		assert.equal(enc.zerospace, true);
		// UTF-8 resets widechar expectation? flags are additive across runs (kept verbatim)
		assert.equal(
			loadEncoding({ gamedata: { getResourceStream: () => "[encoding]\nTLKEncoding = UTF-8\n" } }),
			true,
		);
		assert.equal(enc.multibyte, true);
	} finally {
		setConfig(null);
		// restore the struct to its default state for other tests
		enc.encoding = "ISO-8859-1";
		enc.widechar = false;
		enc.multibyte = false;
		enc.zerospace = false;
	}
});

test("a missing encoding INI refuses silently in LoadEncoding; the caller logs (:493, r1450)", () => {
	const logs = [];
	toggleLogging(false, true);
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => logs.push(typeof m === "string" ? m : (m.message ?? "")),
		flush: () => {},
	});
	try {
		assert.equal(
			loadEncoding({ config: { GameType: "bg2", Encoding: "missing" }, gamedata: {} }),
			false,
		);
		// r1450: upstream LoadEncoding is silent on a missing stream (Interface.cpp:1620);
		// Interface::Init logs "Cannot load encoding from {}." at :493 (wired in boot.js)
		assert.ok(!logs.some((l) => l.includes("encoding")), `silent: ${JSON.stringify(logs)}`);
	} finally {
		toggleLogging(false, true);
	}
});

test("unknown encodings stay ASCII-family flags (:3063–3085 lists)", () => {
	const enc = getTLKEncoding();
	assert.equal(
		loadEncoding({
			config: { GameType: "bg2", Encoding: "x" },
			gamedata: { getResourceStream: () => "[encoding]\nTLKEncoding = windows-1252\n" },
		}),
		true,
	);
	assert.equal(enc.encoding, "windows-1252");
	assert.equal(enc.widechar, false);
	assert.equal(enc.multibyte, false);
	assert.equal(LogLevel.ERROR > 0, true);
});
