// r2060 — `core->config.UseAsLibrary` is a bool, not a callable.
//
// One flag had two shapes and five homes: `fxServices.useAsLibrary` was
// `() => Boolean(config.UseAsLibrary)` (a function object, so truthy for every value reader),
// while `actorServices`/`mapServices`/game-data services never carried the key at all — so the
// `FXOpcodes` handlers that test the value (`FXOpcodes.cpp:3682, 5707–5708`) always took the
// library-mode arm, and the library-mode skips that read the key (`Interface.cpp:3262, 3246,
// 3409`, `Map.cpp:1718–1728`) never fired. Upstream reads a bool member everywhere
// (`InterfaceConfig.js:175` is the port's one home).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { buildTlk } from "@gemrb-js/formats/testing/fixtures";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { FX_RESULT, IE } from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** Boot the smallest engine that still builds every service bag. */
async function bootTiny(useAsLibrary) {
	const filesystem = new MemoryFilesystem()
		.addFile(
			"dialog.tlk",
			buildTlk({ strings: [{ text: "" }, { text: "" }], encode: () => Uint8Array.of(0x41) }),
		)
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n");
	return bootEngine({
		filesystem,
		config: { gameType: "bg2", UseAsLibrary: useAsLibrary ? 1 : 0 },
		logger: quiet,
	});
}

test("boot hands every service bag a boolean, matching config.UseAsLibrary", async () => {
	for (const setting of [false, true]) {
		const engine = await bootTiny(setting);
		// InterfaceConfig.cpp:172 — the flag is a bool member, so both readers agree on it.
		assert.equal(engine.fxServices.useAsLibrary, setting, "fxServices");
		assert.equal(typeof engine.fxServices.useAsLibrary, "boolean");
		// GameData::ResolveRandomItem's early return (Interface.cpp:3409) reads its own bag.
		assert.equal(engine.gameData.services.useAsLibrary, setting, "gameData.services");
		// Map/TileMap/AREImporter read their own bag (Map.cpp:1718–1728).
		assert.equal(engine.game.services.useAsLibrary ?? "absent", "absent", "game.services");
	}
});

/** A target stub good enough for the two value-reading handlers. */
function holdTarget() {
	const held = { spellState: null, states: new Set(), stats: new Map() };
	const target = {
		stateGet: (stat) => (stat === IE.IE_STATE_ID ? 0 : target.getStat(stat)),
		getStat: (stat) => held.stats.get(stat) ?? 0,
		setStat: (stat, value) => held.stats.set(stat, value),
		stateSet: (state) => held.states.add(state),
		stateClear: (state) => held.states.delete(state),
		setSpellState: (state) => {
			held.spellState = state;
		},
		fxqueue: { checkIWDTargeting: () => true },
	};
	return { target, held };
}

const desc = (ctx, name) => buildFxOpcodes(ctx).find((d) => d.name === name);

test("Protection:Spell2 aborts a same-resref re-apply, and only library mode extends it", () => {
	// FXOpcodes.cpp:5901–5911 — `Resource != SourceRef || UseAsLibrary` extends the lifetime;
	// otherwise FX_ABORT stops the protection from re-applying the same spell forever.
	const fx = { Resource: "SPWI114", SourceRef: "SPWI114", Parameter1: 0, Parameter2: 0 };
	const { target } = holdTarget();
	const normal = desc({}, "Protection:Spell2");
	assert.equal(normal.fn(null, target, { ...fx }), FX_RESULT.ABORT, "equal resrefs abort");
	assert.equal(
		normal.fn(null, target, { ...fx, Resource: "SPWI200" }),
		FX_RESULT.APPLIED,
		"a different resref extends",
	);
	const library = desc({ useAsLibrary: true }, "Protection:Spell2");
	assert.equal(
		library.fn(null, target, { ...fx }),
		FX_RESULT.APPLIED,
		"library mode keeps the effect alive for the resave",
	);
});

test("State:HoldNoIcon refuses a non-matching IDS, but sticks harmlessly in library mode", () => {
	// FXOpcodes.cpp:5319–5341: `!matchIDS && !UseAsLibrary` → FX_NOT_APPLIED; `!matchIDS &&
	// UseAsLibrary` → FX_APPLIED without holding; a matching target is held either way.
	const { target, held } = holdTarget();
	held.stats.set(IE.IE_FACTION, 1);
	const fx = { Parameter1: 9, Parameter2: 0 }; // FACTION 9 vs the target's 1
	assert.equal(desc({}, "State:HoldNoIcon").fn(null, target, { ...fx }), FX_RESULT.NOT_APPLIED);
	assert.equal(held.spellState, null, "no hold applied");
	assert.equal(held.states.size, 0);

	const library = desc({ useAsLibrary: true }, "State:HoldNoIcon");
	assert.equal(library.fn(null, target, { ...fx }), FX_RESULT.APPLIED);
	assert.equal(held.spellState, null, "library mode still does not hold");

	// A matching target holds in both modes.
	const match = holdTarget();
	match.held.stats.set(IE.IE_FACTION, 9);
	assert.equal(desc({}, "State:HoldNoIcon").fn(null, match.target, { ...fx }), FX_RESULT.APPLIED);
	assert.notEqual(match.held.spellState, null, "matching IDS holds");
});

test("AvatarRemoval reads the flag as a value (IWDOpcodes.cpp:1071–1076)", async () => {
	const { buildIwdOpcodes } = await import("../src/plugins/IWDOpcodes/IWDOpcodes.js");
	const target = () => ({ setBase() {}, getBase: () => 0 });
	const normal = buildIwdOpcodes({}).find((d) => d.name === "AvatarRemoval");
	assert.equal(normal.fn(null, target(), {}), FX_RESULT.NOT_APPLIED);
	const library = buildIwdOpcodes({ useAsLibrary: true }).find((d) => d.name === "AvatarRemoval");
	assert.equal(library.fn(null, target(), {}), FX_RESULT.APPLIED);
});

test("no engine source calls the flag as a function (one shape, r2060)", () => {
	const root = fileURLToPath(new URL("../src/", import.meta.url));
	const files = globSync("**/*.js", { cwd: root });
	const offenders = [];
	for (const rel of files) {
		const src = readFileSync(new URL(rel, `file://${root}`), "utf8");
		if (/\buseAsLibrary\s*\(/.test(src)) offenders.push(rel);
	}
	assert.deepEqual(offenders, [], "useAsLibrary is a bool; a call form means a second shape");
});

const DEMO = gameFolder("bg2-demo/game/");

test("a real boot's actor and map bags carry the flag too", {
	skip:
		process.env.GRB_TEST_DATA !== "1"
			? "demo data runs only under `npm run test:demo` (GRB_TEST_DATA=1)"
			: existsSync(DEMO)
				? false
				: "no demo data",
}, async () => {
	// The three bags are built as separate literals in boot.js, which is how the flag grew five
	// homes; a real boot proves the actor-facing ones (Inventory.svc reads them) and the map one.
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(DEMO),
		compression: nodeCompression,
		config: { gamePath: DEMO },
		logger: quiet,
	});
	await engine.loadCampaignTemplate();
	const pc = engine.createPartyMember();
	assert.equal(pc.services.useAsLibrary, false, "actorServices");
	// SanitizeCharges (:3262) and readItem's gold roll (:3246) read through this bag.
	assert.equal(pc.inventory.svc().useAsLibrary, false, "Inventory.svc()");
	pc.AreaName = "AR0602";
	engine.game.joinParty(pc, 3);
	const map = engine.game.getMap("AR0602", true);
	assert.equal(map.services.useAsLibrary, false, "mapServices");
	assert.equal(typeof map.services.useAsLibrary, "boolean");
});
