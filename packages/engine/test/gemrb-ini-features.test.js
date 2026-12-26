// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::LoadGemRBINI's feature loop (Interface.cpp:1402–1494 game_flags, :1584–1591) and the
// GameType choice that picks the gemrb.ini (InterfaceConfig.cpp:249; EE marker engine.lua,
// Interface.cpp:219–225). Before this, boot hard-coded two flags and every other GFFlags was off
// (EE Irenicus resisted his own Dimension Door: SELECTIVE_MAGIC_RES, EffectQueue.cpp:951–957).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { game_flags, loadGemRBFeatures } from "../src/core/Interface.js";
import { detectGameType } from "../src/core/Resources/game-sources.js";
import { UNHARDCODED_BG2, UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

test("game_flags names every GFFlags value in enum order (Interface.cpp:1402–1494)", () => {
	assert.equal(game_flags.length, GFFlags.COUNT);
	assert.equal(game_flags[GFFlags.HAS_KAPUTZ], "HasKaputz");
	assert.equal(game_flags[GFFlags.RULES_3ED], "3EdRules");
	assert.equal(game_flags[GFFlags.SELECTIVE_MAGIC_RES], "SelectiveMagicRes");
	assert.equal(game_flags[GFFlags.ORDERED_KNOWN_SPELLS], "OrderedKnownSpells");
});

test("LoadGemRBINI: [resources] keys set or clear each flag, absent = off (Interface.cpp:1584–1591)", () => {
	const ini = parseIni("[resources]\nSelectiveMagicRes = 1\nReverseToHit = 0\nHasKaputz = 1\n");
	const f = loadGemRBFeatures(ini);
	assert.ok(f.has(GFFlags.SELECTIVE_MAGIC_RES));
	assert.ok(f.has(GFFlags.HAS_KAPUTZ));
	assert.ok(!f.has(GFFlags.REVERSE_TOHIT), "explicit 0 clears");
	assert.ok(!f.has(GFFlags.START_ACTIVE), "absent key defaults off");
	assert.equal(loadGemRBFeatures(parseIni("[other]\nHasKaputz = 1\n")).size, 0, "only [resources]");
});

test("vendored bg2 / bg2ee gemrb.ini feature sets", () => {
	const bg2 = loadGemRBFeatures(parseIni(UNHARDCODED_BG2["gemrb.ini"]));
	const ee = loadGemRBFeatures(parseIni(UNHARDCODED_BG2EE["gemrb.ini"]));
	for (const flag of [
		GFFlags.SELECTIVE_MAGIC_RES,
		GFFlags.REVERSE_TOHIT,
		GFFlags.START_ACTIVE,
		GFFlags.STEAL_IS_ATTACK,
		GFFlags.PROPER_BACKSTAB,
	]) {
		assert.ok(bg2.has(flag) && ee.has(flag), game_flags[flag]);
	}
	assert.ok(!bg2.has(GFFlags.HAS_EE_EFFECTS), "classic bg2 has no EE effects");
	assert.ok(ee.has(GFFlags.HAS_EE_EFFECTS));
	assert.ok(ee.has(GFFlags.NAME_EVERYONE_ON_TAB) && !bg2.has(GFFlags.NAME_EVERYONE_ON_TAB));
	assert.ok(!bg2.has(GFFlags.RULES_3ED) && !ee.has(GFFlags.RULES_3ED));
	// the two files differ only in HasEEEffects / NameEveryoneOnTab among the flags
	const diff = [...ee].filter((f) => !bg2.has(f)).concat([...bg2].filter((f) => !ee.has(f)));
	assert.deepEqual(
		diff.sort((a, b) => a - b),
		[GFFlags.HAS_EE_EFFECTS, GFFlags.NAME_EVERYONE_ON_TAB],
	);
});

test("GameType: config wins, else engine.lua marks an EE install, else bg2", () => {
	const fs = (files) => ({ existsSync: (p) => files.includes(p) });
	assert.equal(detectGameType(fs(["engine.lua", "chitin.key"])), "bg2ee");
	assert.equal(detectGameType(fs(["chitin.key"])), "bg2");
	assert.equal(detectGameType(fs(["engine.lua"]), { gameType: "bg2" }), "bg2");
});

test("boot loads the classic bg2 gemrb.ini for the demo disc (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "F" });
	const hf = pc.services.hasFeature;
	assert.equal(hf(GFFlags.SELECTIVE_MAGIC_RES), true, "own spells skip magic resistance");
	assert.equal(hf(GFFlags.REVERSE_TOHIT), true);
	assert.equal(hf(GFFlags.START_ACTIVE), true);
	assert.equal(hf(GFFlags.HAS_EE_EFFECTS), false, "the demo is classic bg2");
});
