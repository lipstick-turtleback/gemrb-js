// SPDX-License-Identifier: GPL-2.0-or-later
// r1963 — the CRE version is derived from the stored signature, and a signature the decoder does
// not carry is refused by name. Pins the invariant that packages/engine-docs/mechanics/resources/cre-v2-2.md depends on:
// the writer switches layout on `Actor.creVersion`, so a future V2.2 (IWD2) or V9.0 (IWD) body must
// never be reported as V1.0/V1.1.

import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { CREVersion } from "../src/core/versions.js";
import {
	creVersionFromSignature,
	importCreature,
	parseCre,
} from "../src/plugins/CREImporter/CREImporter.js";

/** Collect the engine log lines a case produces. */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			if (typeof m === "string") lines.push({ level: null, channel: null, message: m });
			else lines.push({ level: m.level, channel: m.owner ?? m.channel, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

test("r1963 a V1.0 signature maps to V1.0, and TotSCEFF promotes it to BG2's V1.1 (:861–868)", () => {
	assert.equal(creVersionFromSignature("CRE V1.0", 0), CREVersion.V1_0);
	assert.equal(creVersionFromSignature("CRE V1.0", 1), CREVersion.V1_1);
	// the flag defaults to 0, so a caller that omits it gets BG1's layout
	assert.equal(creVersionFromSignature("CRE V1.0"), CREVersion.V1_0);
});

test("r1963 an undecoded signature is refused by name, not silently claimed as V1.0", () => {
	// V1.2 (and PST:EE's V1.1) now map to CREVersion.V1_2 (EE-RES-1, pinned in cre-v1-2.test.js)
	// V2.2 maps to CREVersion.V2_2 since PST-SAVE-2 (r2188-cre-v2-2-reader.test.js)
	assert.equal(creVersionFromSignature("CRE V2.2"), CREVersion.V2_2);
	for (const signature of ["CRE V9.0", "CRE V0.0"]) {
		const lines = captureLogs(() => {
			assert.throws(
				() => creVersionFromSignature(signature, 1),
				(error) => {
					assert.ok(error instanceof UnsupportedFormatError, `${signature} throws the port's type`);
					assert.match(error.message, /No decoded CRE layout/);
					return true;
				},
			);
		});
		assert.equal(lines.length, 1, `${signature} logs exactly one line (rule 12)`);
		assert.equal(lines[0].level, LogLevel.ERROR);
		assert.match(lines[0].message, /has no decoded layout/);
	}
});

test("r1963 parseCre still refuses an undecoded body with a logged, named error", () => {
	// a CRE V9.0 signature and nothing else: the refusal must happen on the signature, before any
	// field is read (IWD's layout is not decoded yet)
	const bytes = new TextEncoder().encode("CRE V9.0");
	const lines = captureLogs(() => {
		assert.throws(
			() => parseCre({ name: "IWDTEST", bytes }),
			(error) => error instanceof UnsupportedFormatError && /CRE V9\.0/.test(error.message),
		);
	});
	assert.equal(lines.length, 1);
	assert.match(lines[0].message, /only 'CRE V1\.0', 'CRE V1\.2' and 'CRE V2\.2' are decoded/);
});

test("PST-SAVE-2: a truncated CRE V2.2 is refused by name, with one log line", () => {
	const bytes = new TextEncoder().encode("CRE V2.2");
	const lines = captureLogs(() => {
		assert.throws(
			() => parseCre({ name: "IWDTEST", bytes }),
			(error) =>
				error instanceof BinaryFormatError && /CRE V2\.2 IWDTEST is 8 bytes/.test(error.message),
		);
	});
	assert.equal(lines.length, 1);
	assert.match(lines[0].message, /its fixed part needs 1582/);
});

test("r1963 importCreature reports the parsed body's own version (writer layout input)", () => {
	const actor = importCreature({
		version: "CRE V1.0",
		totSceff: 0,
		strength: 10,
		hp: 5,
		maxHp: 5,
		ea: 128,
		animId: 0x6000,
		scripts: [],
	});
	assert.equal(actor.creVersion, CREVersion.V1_0);
	const ee = importCreature({
		version: "CRE V1.0",
		totSceff: 1,
		strength: 10,
		hp: 5,
		maxHp: 5,
		ea: 128,
		animId: 0x6000,
		scripts: [],
	});
	assert.equal(ee.creVersion, CREVersion.V1_1, "BG2's fake V1.1 keeps its large-effect layout");
});
