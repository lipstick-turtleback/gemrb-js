// SPDX-License-Identifier: GPL-2.0-or-later
// r2152 — round-58 review pins (RV58-1, RV58-2).
//
// Audit: docs/engine/archive/audits/audit-recent-30-commits-2026-12-17.md
//
// RV58-1: `GemRB_LoadRighthandStore` assigns `rhstore = newrhstore` unconditionally
// (GUIScript.cpp:6684–6688); the port kept the old store when the new one failed to load, after
// `SaveStore` had already written it back.
// RV58-2: `GemRB_SaveConfig` runs `UpdateActorConfig()` before the dump (GUIScript.cpp:4294–4298)
// whoever persists — the round-54 fix covered only the facade's no-host fallback.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import {
	closeRighthandStore,
	getRighthandStore,
	loadRighthandStore,
} from "../src/plugins/GUIScript/GUIScript.js";

const EE = "_blobs_/Baldur's Gate II Enhanced Edition/";
const SKIP = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

async function eeBoot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(new URL(`../../../${EE}`, import.meta.url).pathname);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	return eng;
}

test("RV58-1: a failed LoadRighthandStore leaves no right-hand store (GUIScript.cpp:6688)", () => {
	const saved = [];
	const bag = { Name: "BAG01" };
	const gs = {
		gameData: {
			getStore: (ref) => (ref === "BAG01" ? bag : null),
			saveStore: (store) => saved.push(store.Name),
		},
	};
	assert.equal(loadRighthandStore(gs, "BAG01"), bag);
	assert.equal(loadRighthandStore(gs, "MISSING"), null, "rhstore = newrhstore, null included");
	assert.equal(getRighthandStore(), null, "the store written back to the cache is not kept");
	assert.deepEqual(saved, ["BAG01"], "the replaced store is still saved once");
	closeRighthandStore(gs);
	assert.deepEqual(saved, ["BAG01"], "closing an empty pane saves nothing");
});

test("RV58-2: the facade's SaveConfig refreshes before a host sink persists (GUIScript.cpp:4294–4298)", {
	skip: SKIP,
}, async () => {
	const eng = await eeBoot();
	let seen = null;
	// The live host owns persistence; the refresh must run before its writer reads the dictionary.
	eng.guiHooks.windowServices = {
		...(eng.guiHooks.windowServices ?? {}),
		saveConfig: () => {
			seen = eng.dictionary.get("Difficulty Level");
			return true;
		},
	};
	eng.dictionary.set("Nightmare Mode", 1);
	eng.dictionary.set("Difficulty Level", 0);
	assert.equal(eng.guiScriptSvc().saveConfig(), true, "the host sink's result comes back");
	assert.equal(seen, 4, "the sink saw the value UpdateActorConfig derived");
});

test("RV58-2: the engine seam refreshes too, with or without a sink", {
	skip: SKIP,
}, async () => {
	const eng = await eeBoot();
	let seen = null;
	eng.dictionary.set("Nightmare Mode", 1);
	eng.dictionary.set("Difficulty Level", 0);
	eng.saveConfig(() => {
		seen = eng.dictionary.get("Difficulty Level");
		return true;
	});
	assert.equal(seen, 4, "the host-supplied writer sees the refreshed dictionary");
});
