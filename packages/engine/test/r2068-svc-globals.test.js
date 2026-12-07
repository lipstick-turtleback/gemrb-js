// r2068 pins: the GLOBAL variable pair under its upstream names, case-insensitively.
//
// GemRB.SetGlobal / GemRB.GetGameVar (GUIScript.cpp:4111–4147, :4156–4192) write and read the
// Game's GLOBAL store. Upstream's store is `unordered_map<ieVariable, ieDword, CstrHashCI>`
// (includes/ie_types.h:108), i.e. **case-insensitive**, and the binding passes the name through
// unchanged — so `GetGameVar("appearance")` and `GetGameVar("APPEARANCE")` are the same variable.
// The port's ieVarsMap folds keys to upper case for the same reason; the old camel seam's own
// `.toUpperCase()` was redundant. FA-23 slice 2 renamed the GUI scripts to the upstream names; this
// test holds the law on a real boot facade.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

async function boot() {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@grb/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return await bootEngine({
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
}

test("SetGlobal writes and GetGameVar reads the same GLOBAL, case-insensitively", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.SetGlobal, "function");
	assert.equal(typeof svc.GetGameVar, "function");

	svc.SetGlobal("APPEARANCE", "GLOBAL", 2);
	// CstrHashCI (`ie_types.h:108`): the case of the name does not matter upstream.
	assert.equal(svc.GetGameVar("appearance"), 2);
	assert.equal(svc.GetGameVar("APPEARANCE"), 2);
	// The engine's own seam reads the same store.
	assert.equal(eng.guiScript.getGameVar("ApPeArAnCe"), 2);

	// An unknown variable reads 0 (GemRB_GetGameVar passes 0 as the fallback, :4175–4182).
	assert.equal(svc.GetGameVar("NO_SUCH_VARIABLE_R2068"), 0);

	// Overwrite through the engine seam, read through the binding: one store, not two.
	eng.guiScript.setGlobal("APPEARANCE", "GLOBAL", 5);
	assert.equal(svc.GetGameVar("APPEARANCE"), 5);
});

test("the camel spellings are not facade members (the census's shrink-only law)", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(svc.setGlobal, undefined);
	assert.equal(svc.getGameVar, undefined);
	assert.equal(typeof svc.SetGlobal, "function");
	assert.equal(typeof svc.GetGameVar, "function");
});
