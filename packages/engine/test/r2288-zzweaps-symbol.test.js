// SPDX-License-Identifier: GPL-2.0-or-later
// r2288 (SOAK-17): ITMImporter's zz-weapon map resolves zzweaps.2da's non-numeric rows
// through core->LoadSymbol("race") (ITMImporter.cpp:43–58). The boot's GameData services
// bag never carried `loadSymbol`, so every IWD ZZ bonus against a race silently vanished.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createGameDataServices } from "../src/boot.js";

test("the GameData services bag hands the item loader its symbol seam", () => {
	const cache = new Proxy({}, { get: () => () => null }); // every peek misses
	const loadSymbol = (name) => (name === "race" ? { getValue: () => 151 } : null);
	const services = createGameDataServices(cache, { loadSymbol });
	assert.equal(services.loadSymbol, loadSymbol);
	assert.equal(createGameDataServices(cache, {}).loadSymbol, null);
});

const path = decodeURIComponent(
	new URL("../../../_blobs_/Icewind Dale Enhanced Edition/", import.meta.url).pathname,
);
const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";

test("IWD:EE boot resolves zzweaps race rows through RACE.IDS", { skip }, async (t) => {
	const { bootEngine, resetCommonTables } = await import("../src/index.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { existsSync } = await import("node:fs");
	if (!existsSync(`${path}chitin.key`)) return t.skip("no IWD:EE install");
	t.after(() => resetCommonTables());
	resetCommonTables();
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	const race = eng.gameData.services.loadSymbol("race");
	assert.ok(race, "RACE.IDS is reachable through the item loader's seam");
	assert.ok(race.getValue("GOLEM") > 0, "zzweaps row A (GOLEM) resolves to a race value");
});
