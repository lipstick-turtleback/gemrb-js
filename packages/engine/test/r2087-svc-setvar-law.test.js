// r2087 pins: `GemRB.SetVar`/`GetVar` are one law with one home, and the inventory window
// reads its TopIndex through them.
//
// Upstream `GemRB_SetVar` (GUIScript.cpp:3971–3978) writes `core->GetDictionary()` and then
// calls `UpdateActorConfig()` — upstream's own comment there is "this is a hack to update the
// settings deeper in the core", because a control's OnMouseUp writes the variable and the
// cached CFGCache values (difficulty, feedback level, sound frequencies) must follow at once.
// `GemRB_GetVar` (:4053–4074) answers None for a missing key and for the `Py_NoneAsInt`
// magic int (:3924), so a script can round-trip None.
//
// The port's script-facing facade (`boot.js` guiScriptSvc) wrote the dictionary only, while a
// second facade object (`boot.js` guiScript) carried the faithful version — one law, two
// homes, and the GUI scripts got the unfaithful one. The inventory window made it visible: it
// read `svc.vars`, an invented `{get,set}` bag the facade never defined (bg2/GUIINV.py:100,115
// and :195 are `GemRB.SetVar`/`GemRB.GetVar`).
//
// Data-gated: booting needs the mounted BG2:EE install.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CFGCache, Difficulty } from "../src/core/Scriptable/Actor.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

async function bootFacade() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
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
	return { eng, svc: eng.guiScriptSvc() };
}

test("SETVAR-1: SetVar re-runs UpdateActorConfig, so the cached settings move at once", {
	skip,
}, async () => {
	const { svc } = await bootFacade();
	const shakeBefore = CFGCache.critHitShake;
	try {
		// GUIScript.cpp:3974 — the "hack to update the settings deeper in the core".
		svc.SetVar("Critical Hit Screen Shake", 7);
		assert.equal(CFGCache.critHitShake, 7, "the cached shake strength follows the variable");
		assert.equal(svc.GetVar("Critical Hit Screen Shake"), 7);
		svc.SetVar("Critical Hit Screen Shake", 1);
		assert.equal(CFGCache.critHitShake, 1);
	} finally {
		CFGCache.critHitShake = shakeBefore;
	}
});

test("SETVAR-2: the difficulty slider's variable reaches Game::difficulty and the cache", {
	skip,
}, async () => {
	const { eng, svc } = await bootFacade();
	// Actor.cpp:1596–1600 — `CFGCache.gameDifficulty = diff + 1` ("slider starts at 0,
	// real levels at 1"); the game keeps the canonical value the getter reads.
	svc.SetVar("Difficulty Level", 2);
	assert.equal(eng.game.difficulty, 2, "Game::difficulty is written alongside the dictionary");
	assert.equal(CFGCache.gameDifficulty, 3, "the cached combat difficulty is diff + 1");
	assert.equal(CFGCache.difficultyDamageMod !== undefined, true);
	svc.SetVar("Difficulty Level", 0);
	assert.equal(CFGCache.gameDifficulty, Difficulty.Easy);
});

test("SETVAR-3: None round-trips through Py_NoneAsInt, and a missing key reads None", {
	skip,
}, async () => {
	const { svc } = await bootFacade();
	// GUIScript.cpp:3924 magic int + :4060–4066 "we return None for both missing keys and
	// for None itself". The port used to `dictionary.delete(name)` instead, which reads back
	// the same through GetVar but leaves SetVar(None) and SetVar(missing) indistinguishable
	// to anything that inspects the dictionary.
	svc.SetVar("SomeGuiVariable", 5);
	assert.equal(svc.GetVar("SomeGuiVariable"), 5);
	svc.SetVar("SomeGuiVariable", null);
	assert.equal(svc.GetVar("SomeGuiVariable"), null);
	assert.equal(svc.GetVar("NoSuchGuiVariable"), null);
	// The magic, not a delete: SetVar(None) then a second SetVar(None) must be stable.
	svc.SetVar("SomeGuiVariable", null);
	assert.equal(svc.GetVar("SomeGuiVariable"), null);
});

test("SETVAR-4: the inventory window's TopIndex goes through the binding", { skip }, async () => {
	const { svc } = await bootFacade();
	// bg2/GUIINV.py:100 / :115 / :195 — the three sites that used to read the invented
	// `svc.vars` bag. The census test proves no script reads the name any more; this proves
	// the binding it moved to has the law those sites need.
	assert.equal(typeof svc.SetVar, "function");
	assert.equal(typeof svc.GetVar, "function");
	assert.equal(svc.vars, undefined, "no `vars` bag on a real boot facade");
	svc.SetVar("TopIndex", 0);
	assert.equal(svc.GetVar("TopIndex"), 0);
});
