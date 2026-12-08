// SPDX-License-Identifier: GPL-2.0-or-later
// check-config-defaults.test.js — pins the CoreSettings default guard.
//
// The guard exists because a default is the value that holds when the user's config says
// nothing: a drift changes behaviour on every boot that does not override it, and nothing
// fails. The r2162 read found all 54 oracle fields present with matching values (one
// allowlisted host-boundary field: `GemRBPath`), so the cases below build the fixtures
// that would have caught a drift instead.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
	ALLOWED,
	compareDefaults,
	constructorDefaults,
	FLOOR,
	normalise,
	ORACLE_FILE,
	PORT_FILE,
	structDefaults,
} from "./check-config-defaults.mjs";

const ROOT = join(import.meta.dirname, "..");

const HEADER = `struct CoreSettings {
	path_t GamePath = ".";
	int Width = 640;
	bool CheatFlag = true;
	std::string VideoDriverName = "sdl";
	variables_t vars;
};
`;

const PORT = `export class CoreSettings {
	constructor() {
		this.GamePath = ".";
		this.Width = 640;
		this.CheatFlag = true;
		this.VideoDriverName = "sdl";
	}
}
`;

/** Run the two parsers over a header and a JS source. */
function parse(header = HEADER, port = PORT) {
	return compareDefaults(structDefaults(header), constructorDefaults(port));
}

test("the parsers read the struct body and the constructor assignments", () => {
	const oracle = structDefaults(HEADER);
	assert.deepEqual([...oracle.keys()], ["GamePath", "Width", "CheatFlag", "VideoDriverName"]);
	const port = constructorDefaults(PORT);
	assert.equal(port.get("Width"), "640");
});

test("matching defaults compare clean", () => {
	assert.deepEqual(parse(), { missing: [], mismatch: [], extra: [] });
});

test("a drifted default is a mismatch", () => {
	const { mismatch } = parse(undefined, PORT.replace("this.Width = 640;", "this.Width = 800;"));
	assert.deepEqual(mismatch, [{ field: "Width", oracle: "640", port: "800" }]);
});

test("a field the constructor forgot is missing", () => {
	const { missing } = parse(undefined, PORT.replace(/\t\tthis\.CheatFlag = true;\n/, ""));
	assert.deepEqual(missing, ["CheatFlag"]);
});

test("a port-only field is info, not an error", () => {
	const { extra } = parse(undefined, PORT.replace("\t}\n}", "\t\tthis.HostSeam = true;\n\t}\n}"));
	assert.deepEqual(extra, ["HostSeam"]);
});

test("booleans and quote styles normalise to the same value", () => {
	assert.equal(normalise("true"), normalise("1"));
	assert.equal(normalise("false"), normalise("0"));
	assert.equal(normalise('"sdl"'), normalise("'sdl'"));
	assert.equal(normalise("640"), normalise(" 640 "));
});

test("the allowlist carries a reason, not just a name", () => {
	for (const [field, reason] of ALLOWED) {
		assert.match(field, /^[A-Z]/u);
		assert.ok(reason.length > 30, `${field}'s allowlist entry needs its reason`);
	}
});

test("the real tree agrees, field for field", () => {
	const oracle = structDefaults(readFileSync(join(ROOT, ORACLE_FILE), "utf8"));
	const port = constructorDefaults(readFileSync(join(ROOT, PORT_FILE), "utf8"));
	const { missing, mismatch } = compareDefaults(oracle, port);
	assert.deepEqual(missing, [], "every struct field has a constructor default");
	assert.deepEqual(mismatch, [], "every default matches the struct's");
	assert.ok(oracle.size >= FLOOR, `only ${oracle.size} fields parsed`);
});
