// r1749 — wave-14 batch B2 pins: the GemRB Python module surface is complete.
//  S5-02 / S6-02: PY_BINDINGS carries all 279 names of the oracle's method table
//                 (GUIScript.cpp:12831–13157); the missing 67 are aliases onto the
//                 camelCase seams `guiScriptSvc()` already exposes.
//  S5-03 / S6-07: the oracle-gated census asserts the whole table (no family filter).
// The authoritative check needs a booted engine (the facade is built at boot), so it is
// EE-gated; the fast half is the source census that fails on any absent name.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check the booted facade";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

/** The oracle's method table (GUIScript.cpp:12831–13157) as a name set, or null without the
 * read-only checkout. */
function oracleNames() {
	let cpp;
	try {
		cpp = readFileSync(
			new URL(
				"../../../_refs_/gemrb-master/gemrb/plugins/GUIScript/GUIScript.cpp",
				import.meta.url,
			),
			"utf8",
		);
	} catch {
		return null;
	}
	const table = cpp.slice(cpp.indexOf("static PyMethodDef GemRBMethods[]"));
	const names = new Set();
	for (const m of table.matchAll(/METHOD\(\s*([A-Za-z_]\w*)\s*,/g)) names.add(m[1]);
	return names;
}

test("r1749/S5-02: PY_BINDINGS covers every name of the oracle table", (t) => {
	const oracle = oracleNames();
	if (!oracle) {
		t.skip("_refs_/gemrb-master is absent");
		return;
	}
	assert.ok(oracle.size >= 279, `parsed only ${oracle.size} oracle names`);
	const missing = [...oracle].filter((name) => !(name in PY_BINDINGS));
	assert.deepEqual(missing, [], "every upstream name is bound");
	assert.ok(Object.keys(PY_BINDINGS).length >= oracle.size);
});

test("r1749/S6-02: the 67 engine-facing aliases point at a boot seam, not at nothing", () => {
	// each alias is a string seam name; the booted check below proves the facade answers them
	const aliases = Object.entries(PY_BINDINGS).filter(([, impl]) => typeof impl === "string");
	assert.ok(aliases.length >= 60, `only ${aliases.length} aliases`);
	const bootSrc = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	// wave-15 W15-37: scan only the two functions that build the facade — guiScriptSvc and the
	// dialogGuiSvc it spreads — so a seam name that merely appears in an unrelated literal
	// elsewhere in boot.js no longer satisfies the check.
	const fnBody = (name) => {
		const start = bootSrc.indexOf(`\tfunction ${name}() {`);
		assert.ok(start >= 0, `boot.js has no ${name}()`);
		return bootSrc.slice(start, bootSrc.indexOf("\n\t}\n", start));
	};
	const facadeSrc = fnBody("guiScriptSvc") + fnBody("dialogGuiSvc");
	assert.ok(facadeSrc.includes("installPythonBindings(svc)"), "the scan covers the facade builder");
	for (const [name, seam] of aliases) {
		assert.ok(
			new RegExp(`^\\t+(?:get |async )?${seam}\\s*[:(,]`, "m").test(facadeSrc),
			`${name} aliases ${seam}, which the facade (guiScriptSvc/dialogGuiSvc) never defines`,
		);
	}
});

test("r1749/S5-03: the booted facade answers all 279 upstream names", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME },
		logger: { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 },
	});
	const svc = eng.guiScriptSvc();
	const oracle = oracleNames();
	assert.ok(oracle, "_refs_/gemrb-master is required for this check");
	const broken = [...oracle].filter((name) => typeof svc[name] !== "function");
	assert.deepEqual(broken, [], "every upstream name is callable on the facade");
	// the alias machinery forwards, not just installs: a bind-time-safe alias answers from
	// the game it was booted for
	assert.equal(typeof svc.GetPartySize(), "number");
	assert.equal(svc.GetPartySize(), eng.game.party?.length ?? 0);
});

test("CanSave converts the iterator's zero result to script success (GUIScript.cpp:4310–4313)", () => {
	for (const result of [0, 1, -1]) {
		assert.equal(PY_BINDINGS.CanSave({ canSave: () => result }), result === 0);
	}
});
