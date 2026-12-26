// r2078 pins: FA-23 slice 12 — every token read in the GUI scripts names the upstream binding.
//
// Upstream writes and reads TLK tokens through two bindings only: `GemRB.SetToken(name, value)`
// (GUIScript.cpp:3909–3922, `Py_None` erases) and `GemRB.GetToken(name)` (`:4023–4034`, None when the
// key is missing). The port's scripts had drifted to the camelCase spellings on five different
// receivers — `svc.setToken` (48), `services.setToken` (11), `svc.gs.setToken` (3),
// `svcInner.setToken` (1), `svc.getToken` (16) — and the three `svc.gs.*` ones wrote into the
// engine-side `guiScript` object rather than the facade. r2078 moved all 79 to the binding.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

/** Every GUI-script source, comments stripped. */
function* sources() {
	for (const dir of ["", "iwd2", "pst"]) {
		const path = new URL(`../src/GUIScripts/${dir ? `${dir}/` : ""}`, import.meta.url);
		for (const file of readdirSync(path)) {
			if (!file.endsWith(".js")) continue;
			const source = readFileSync(new URL(file, path), "utf8")
				.replaceAll(/\/\*[\s\S]*?\*\//g, "")
				.replaceAll(/\/\/.*$/gm, "");
			yield { where: `${dir ? `${dir}/` : ""}${file}`, source };
		}
	}
}

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
}

test("TOKENSPELL-1: no camelCase token read is left in the GUI scripts", async () => {
	const offenders = [];
	let bindingWrites = 0;
	let bindingReads = 0;
	for (const { where, source } of sources()) {
		bindingWrites += [...source.matchAll(/\.SetToken\b/g)].length;
		bindingReads += [...source.matchAll(/\.GetToken\b/g)].length;
		for (const m of source.matchAll(/\.(setToken|getToken)\b/g)) {
			offenders.push(`${where}:${source.slice(0, m.index).split("\n").length} .${m[1]}`);
		}
	}
	assert.deepEqual(offenders, [], "GemRB.SetToken / GemRB.GetToken are the only spellings");
	assert.ok(bindingWrites >= 63, `every write names the binding (found ${bindingWrites})`);
	assert.ok(bindingReads >= 16, `every read names the binding (found ${bindingReads})`);
});

test("TOKENSPELL-2: the facade answers both bindings, and they share the dictionary", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.SetToken, "function");
	assert.equal(typeof svc.GetToken, "function");
	svc.SetToken("ITEMNAME", "Long Sword");
	svc.SetToken("ITEMCOST", 15);
	assert.equal(svc.GetToken("ITEMNAME"), "Long Sword");
	assert.equal(svc.GetToken("ITEMCOST"), "15", "PyString_AsStringObj stringifies (:3918)");
	assert.equal(eng.getTokenDictionary().get("ITEMNAME"), "Long Sword");
	assert.equal(svc.GetToken("missing"), null, "GetToken answers None (:4031–4034)");
});

test("TOKENSPELL-3: the store rows write through the facade, not the engine-side guiScript", async () => {
	const { readFileSync } = await import("node:fs");
	const source = readFileSync(new URL("../src/GUIScripts/GUISTORE.js", import.meta.url), "utf8");
	assert.ok(source.includes('svc.SetToken("ITEMNAME"'), "the shopping rows publish ITEMNAME");
	assert.ok(source.includes('svc.SetToken("ITEMCOST"'), "…and ITEMCOST (GUISTORE.py:784)");
	assert.equal(source.includes("svc.gs.setToken"), false, "the gs object is not the GemRB global");
});

test("TOKENSPELL-4: the string-keyed capability dispatch names the binding too", async () => {
	const { readFileSync } = await import("node:fs");
	const source = readFileSync(
		new URL("../src/GUIScripts/iwd2/SPPartyFormation.js", import.meta.url),
		"utf8",
	);
	assert.ok(
		source.includes('call(svc, "SetToken", "SaveDir", SAVE_DIR)'),
		"SPPartyFormation.py:125",
	);
});
