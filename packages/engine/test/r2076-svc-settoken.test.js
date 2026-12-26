// r2076 pins: FA-23 slice 10 — the token writes go through `GemRB.SetToken`.
//
// GUI scripts write TLK tokens with `GemRB.SetToken(name, value)` (GUIScript.cpp:3909–3922): a None
// value ERASES the entry (:3915–3917), anything else is stored as its string form (:3918). The port
// had no `GetTokenDictionary` binding at all, so the four scripts that write tokens read
// `svc.getTokenDictionary?.()` — `undefined` on a real boot, which turned every CLASS/LEVEL/
// EXPERIENCE/NEXTLEVEL/SPELLLEVEL/`number` write into a silent no-op behind the `?.`.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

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

test("SETTOKEN-1: SetToken writes the dictionary GetToken reads", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.SetToken, "function", "GemRBMethods[] carries SetToken");
	assert.equal(typeof svc.GetToken, "function");
	svc.SetToken("CLASS", "Berserker"); // GUIREC.py:291
	assert.equal(svc.GetToken("CLASS"), "Berserker");
	// the engine's own dictionary — the one Interface::GetString substitutes from
	assert.equal(eng.getTokenDictionary().get("CLASS"), "Berserker");
});

test("SETTOKEN-2: a None value erases the token (GUIScript.cpp:3915–3917)", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	svc.SetToken("LEVEL", "4");
	assert.equal(svc.GetToken("LEVEL"), "4");
	svc.SetToken("LEVEL", null);
	assert.equal(svc.GetToken("LEVEL"), null, "GetToken answers None for a missing key");
	assert.equal(eng.getTokenDictionary().has("LEVEL"), false, 'the entry is gone, not "null"');
});

test("SETTOKEN-3: a number keeps its printed form (PyString_AsStringObj, :3918)", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	svc.SetToken("EXPERIENCE", 7001); // GUIREC.py:318 passes str(); a JS caller may not
	assert.equal(eng.getTokenDictionary().get("EXPERIENCE"), "7001");
	assert.equal(typeof eng.getTokenDictionary().get("EXPERIENCE"), "string");
});

test("SETTOKEN-4: no GUI script reads a token dictionary any more", async () => {
	const offenders = [];
	let writes = 0;
	for (const dir of ["", "iwd2", "pst"]) {
		const path = new URL(`../src/GUIScripts/${dir ? `${dir}/` : ""}`, import.meta.url);
		for (const file of readdirSync(path)) {
			if (!file.endsWith(".js")) continue;
			const source = readFileSync(new URL(file, path), "utf8")
				.replaceAll(/\/\*[\s\S]*?\*\//g, "")
				.replaceAll(/\/\/.*$/gm, "");
			const where = `${dir ? `${dir}/` : ""}${file}`;
			// `game.services.getTokenDictionary()` is the port's `core->GetTokenDictionary`
			// (Interface.cpp:2016–2019) reached from engine-side helpers; the defect was the
			// *facade* accessor, which no upstream binding provides.
			for (const m of source.matchAll(/svc\.getTokenDictionary\b/g)) {
				offenders.push(`${where}:${source.slice(0, m.index).split("\n").length}`);
			}
			writes += [...source.matchAll(/\.SetToken\b/g)].length;
		}
	}
	assert.deepEqual(offenders, [], "upstream scripts call SetToken, never the dictionary");
	// GUIREC (15 writes), GUIRECCommon (1), bg2/LUHLASelection (1), LUSpellSelection (2)
	assert.ok(writes >= 19, `the four token writers call svc.SetToken (found ${writes})`);
});
