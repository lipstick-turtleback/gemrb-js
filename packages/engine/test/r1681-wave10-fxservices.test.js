// SPDX-License-Identifier: GPL-2.0-or-later
// r1681 pin — W10-FXA-2: the shared `fxServices` literal every EffectQueue is built from
// supplies the Globals::Init latches and the three table/game accessors the queue reads.
//
// Oracle: EffectQueue.cpp:67–68 (`Globals::Init`: `pstflags = HasFeature(PST_STATE_FLAGS)`,
// `iwd2fx = HasFeature(ENHANCED_EFFECTS)`), :2382 (`gamedata->GetSpellProt` in
// CheckIWDTargeting), :2425 (`Time.GetHour` for STI_DAYTIME), :2444 (`game->GetGlobal` for
// STI_CHAPTER_CHECK). None of them was supplied by the literal, so `checkIWDTargeting`
// returned false on its first line (the whole IWD/EE splprot matcher dead) and every
// `svc().pstflags`/`svc().iwd2fx` branch read `undefined` → false, running the 2ed law on
// IWD2/PST as well.
import assert from "node:assert/strict";
import test from "node:test";
import { EffectQueue } from "../src/core/EffectQueue.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to boot against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

/** Boot the engine against the local BG2:EE install. */
async function boot() {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
}

test("W10-FXA-2: fxServices supplies the Globals::Init latches and the queue's accessors", {
	skip,
}, async () => {
	const eng = await boot();
	const fx = eng.fxServices;
	for (const key of ["pstflags", "iwd2fx", "getSpellProt", "getHour", "getGlobal"]) {
		assert.ok(key in fx, `fxServices must supply ${key}`);
	}
	// BG2:EE: neither the PST state flags nor the IWD2 special features are on
	// (includes/globals.h:70), and the latches must be real booleans, not undefined.
	assert.equal(fx.pstflags, false, "BG2:EE: PST_STATE_FLAGS off");
	assert.equal(fx.iwd2fx, false, "BG2:EE: ENHANCED_EFFECTS off");
	// gamedata->GetSpellProt (GameData.cpp:660–668): row 0 of splprot.2da, or the
	// zeroed badEntry — either way an object, never null/undefined (a null made
	// checkIWDTargeting's first line bail).
	const entry = fx.getSpellProt(0);
	assert.equal(typeof entry, "object");
	assert.ok("stat" in entry && "value" in entry && "relation" in entry);
	// core->Time.GetHour / game->GetGlobal return numbers over the live clock/game.
	assert.equal(typeof fx.getHour(0), "number");
	assert.equal(typeof fx.getGlobal("CHAPTER", 0), "number");

	// and the queue built from that literal answers the same way
	const q = new EffectQueue(fx);
	const svc = q.svc();
	assert.equal(svc.pstflags, false);
	assert.equal(svc.iwd2fx, false);
	assert.equal(typeof svc.getSpellProt, "function");
});
