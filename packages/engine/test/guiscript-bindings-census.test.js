// SPDX-License-Identifier: GPL-2.0-or-later
// The GUI-script binding surface (r2122), pinned in both directions on a real boot's facade.
//
// A ported GUI script talks to the engine through the facade object it is handed (`svc`), and the
// Python-style module names upstream (`GemRB.GetVar(…)`) are served through `PY_BINDINGS`
// (`GUIScript.cpp`'s table): an entry is either a function or a *string alias* that
// `installPythonBindings` resolves at call time, logging "the facade has no '<x>' seam; the call does
// nothing" when the alias is missing. Two silent-no-op classes live here and neither is visible to a
// type checker — FA-39 and FA-40 were both the first one:
//
// 1. an alias whose camelCase seam does not exist on the facade,
// 2. a `svc.<Name>` call in a script whose member does not exist on the facade.
//
// Measured on 2026-12-19: 65 aliases over 278 bindings and **223 distinct `svc.*` names across 150
// scripts**, both with 0 missing. A doc comment that names a binding is not a call, so the scan drops
// comments first.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

const scriptRoot = join(dirname(fileURLToPath(import.meta.url)), "../src/GUIScripts");

/** Every `.js` under `src/GUIScripts`. */
function scriptFiles(dir = scriptRoot, out = []) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) scriptFiles(path, out);
		else if (entry.name.endsWith(".js")) out.push(path);
	}
	return out;
}

// Drop line and block comments: a doc comment that names a binding is not a call.
function stripComments(text) {
	return text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

const quietLogger = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** A host-less boot's GUI-script facade — the object every script is called with. */
async function bootedFacade() {
	return bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		logger: quietLogger,
	});
}

test("every alias in PY_BINDINGS resolves to a real facade seam", async () => {
	const eng = await bootedFacade();
	const svc = eng.guiScriptSvc();
	const aliases = Object.entries(PY_BINDINGS).filter(([, impl]) => typeof impl === "string");
	assert.ok(aliases.length > 50, `the table still carries aliases (${aliases.length})`);
	const missing = aliases
		.filter(([, impl]) => typeof svc[impl] !== "function")
		.map(([name, impl]) => `${name} -> svc.${impl}`);
	assert.deepEqual(missing, [], "an alias without a seam is a silent no-op (FA-39/FA-40)");
	eng.dispose();
});

test("every svc.<Name> a ported GUI script uses exists on the facade", async () => {
	const files = scriptFiles();
	assert.ok(files.length > 100, `the script tree is still there (${files.length} files)`);
	const used = new Map();
	for (const file of files) {
		const text = stripComments(readFileSync(file, "utf8"));
		for (const match of text.matchAll(/\bsvc\.([A-Za-z_]\w*)/g)) {
			if (!used.has(match[1])) used.set(match[1], file.slice(scriptRoot.length + 1));
		}
	}
	assert.ok(used.size > 150, `the parser found the facade uses (${used.size})`);
	const eng = await bootedFacade();
	const svc = eng.guiScriptSvc();
	const missing = [...used].filter(([name]) => svc[name] === undefined);
	assert.deepEqual(
		missing.map(([name, file]) => `${name} (${file})`),
		[],
		"a facade member a script reads must exist, or the window that uses it throws",
	);
	eng.dispose();
});
