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
	stripErrorSubclasses,
	structDeclarations,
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
	assert.deepEqual(parse(), { missing: [], mismatch: [], extra: [], unset: [] });
});

test("a drifted default is a mismatch", () => {
	const { mismatch } = parse(undefined, PORT.replace("this.Width = 640;", "this.Width = 800;"));
	assert.deepEqual(mismatch, [{ field: "Width", oracle: "640", port: "800" }]);
});

test("a field the constructor forgot is missing", () => {
	const { missing } = parse(undefined, PORT.replace(/\t\tthis\.CheatFlag = true;\n/, ""));
	assert.deepEqual(missing, ["CheatFlag"]);
});

test("a member the struct declares without an initialiser is not port-only", () => {
	// `path_t SavePath;` has no default to compare (GemRB assigns it from gemrb.cfg), so the
	// parser must see the declaration and stop calling the port's own value an invention.
	const header = HEADER.replace("\tvariables_t vars;\n", "").replace(
		"\tint Width = 640;",
		"\tint Width = 640;\n\tpath_t SavePath;",
	);
	const declared = structDeclarations(header);
	assert.ok(declared.has("SavePath"));
	assert.ok(!structDefaults(header).has("SavePath"));
	const port = PORT.replace("\t}\n}", '\t\tthis.SavePath = "";\n\t}\n}');
	const { extra, unset } = compareDefaults(
		structDefaults(header),
		constructorDefaults(port),
		declared,
	);
	assert.deepEqual(extra, []);
	assert.deepEqual(unset, []);
	// and a declared member the constructor never sets is reported, not ignored
	const bare = compareDefaults(structDefaults(header), constructorDefaults(PORT), declared);
	assert.deepEqual(bare.unset, ["SavePath"]);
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

test("an array member is a declaration, not a port-only field", () => {
	// `std::vector<path_t> CD[MAX_CD];` (InterfaceConfig.h:49) has no initialiser and its
	// brackets sit between the name and the semicolon: the declaration pattern must still see it,
	// or the port's `this.CD` reads as an invented field.
	const header = HEADER.replace(
		"\tvariables_t vars;\n",
		"\tvariables_t vars;\n\tstd::vector<path_t> CD[MAX_CD];\n",
	);
	const declared = structDeclarations(header);
	assert.ok(declared.has("CD"), "the array member must be declared");
	const port = PORT.replace("\t}\n}", "\t\tthis.CD = [];\n\t\tthis.vars = {};\n\t}\n}");
	const { extra, unset } = compareDefaults(
		structDefaults(header),
		constructorDefaults(port),
		declared,
	);
	assert.deepEqual(extra, []);
	assert.deepEqual(unset, [], "the constructor sets the declared member");
});

test("this.name inside an Error subclass is not a config field", () => {
	// InterfaceConfig.js declares CoreInitializationException in the same module; its `this.name`
	// is an Error property and was counted as a port-only CoreSettings field.
	const port = `export class CoreInitializationException extends Error {
	constructor(message) {
		super(message);
		this.name = "CoreInitializationException";
	}
}

export class CoreSettings {
	constructor() {
		this.Width = 640;
	}
}
`;
	assert.ok(!stripErrorSubclasses(port).includes("this.name"));
	assert.ok(!constructorDefaults(port).has("name"));
	assert.ok(constructorDefaults(port).has("Width"));
});

test("the real tree has no unexplained port-only field either", () => {
	const header = readFileSync(join(ROOT, ORACLE_FILE), "utf8");
	const oracle = structDefaults(header);
	const port = constructorDefaults(readFileSync(join(ROOT, PORT_FILE), "utf8"));
	const { extra, unset } = compareDefaults(oracle, port, structDeclarations(header));
	assert.deepEqual(extra, [], "a field the port sets and the struct never declares");
	assert.deepEqual(unset, [], "a declared field the constructor forgets");
});
