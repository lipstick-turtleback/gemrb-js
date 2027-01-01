// UE-UA-4 (universal-engine review, 2026-12-14) — a full `bootEngine` per supported game type.
//
// Every full-engine boot test ran BG2's profile; nothing proved that classic `iwd2` or `pst`
// (or any other type) actually mounts its own setup. This matrix boots a synthetic install
// (no game data — the engine must still come up, as upstream does with its "missing data"
// logs) once per type GemRB documents (GemRB.cfg.sample.in:20–31) plus the port's r2275
// `iwdee` extension, and asserts the three things a type selects:
//   1. LoadGemRBINI read that type's own gemrb.ini (Interface.cpp:1498–1609): four flags that
//      tell the profiles apart — 3EdRules, HasKaputz, SoundFolders, HasEEEffects (values from
//      unhardcoded/<type>/gemrb.ini, e.g. iwd2/gemrb.ini:76,104,109,152, pst/gemrb.ini:74,101,
//      106,149);
//   2. the search path mounted unhardcoded/<type> (Interface.cpp:418–421): a table only that
//      profile ships loads;
//   3. the GUI scripts resolve through the type's own directory (GUIScript.cpp:13248–13254).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { hasFeature } from "../src/core/Interface.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

// [3EdRules, HasKaputz, SoundFolders, HasEEEffects] from each unhardcoded/<type>/gemrb.ini.
const PROFILES = {
	bg1: { flags: [0, 0, 0, 0], unique: "kittable" },
	bg2: { flags: [0, 0, 0, 0], unique: "hpbarb" },
	bgee: { flags: [0, 0, 0, 1] },
	bg2ee: { flags: [0, 0, 0, 1] },
	how: { flags: [0, 0, 1, 0] },
	iwd: { flags: [0, 0, 1, 0] },
	iwd2: { flags: [1, 0, 1, 0], unique: "aligstan" },
	pst: { flags: [0, 1, 0, 0], unique: "abcomm" },
	// r2275 composed profile (port extension): its gemrb.ini is bg2ee's with WindowTitle and
	// SpawnIni changed (iwdee-patch.js), so it inherits bg2ee's SoundFolders = 0 — which is also
	// why an IWD:EE save writes BG's layout rather than IWD's (UE-RES-1's scope note).
	iwdee: { flags: [0, 0, 0, 1] },
	// 2026-12-14 composed profile (port extension): classic pst's tables and ini.
	pstee: { flags: [0, 1, 0, 1], unique: "abcomm" },
};
const FLAGS = [GFFlags.RULES_3ED, GFFlags.HAS_KAPUTZ, GFFlags.SOUNDFOLDERS, GFFlags.HAS_EE_EFFECTS];

async function boot(gameType) {
	const warnings = [];
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({
		filesystem,
		config: { gameType },
		logger: {
			warning: (...args) => warnings.push(args.map(String).join(" ")),
			error() {},
			debug() {},
			message() {},
			getLevel: () => 0,
		},
	});
	return { eng, warnings };
}

for (const [gameType, profile] of Object.entries(PROFILES)) {
	test(`UE-UA-4: ${gameType} boots on its own gemrb.ini, unhardcoded set and GUI scripts`, async () => {
		const { eng, warnings } = await boot(gameType);
		assert.equal(eng.gameType, gameType);
		assert.deepEqual(
			FLAGS.map((flag) => Number(hasFeature(flag))),
			profile.flags,
			"3EdRules, HasKaputz, SoundFolders, HasEEEffects",
		);
		assert.ok(
			!warnings.some((w) => w.includes("No vendored unhardcoded")),
			"the type has its own vendored setup",
		);
		if (profile.unique) {
			assert.ok(
				eng.gameData.loadTable(profile.unique, true),
				`${profile.unique}.2da comes from unhardcoded/${gameType}`,
			);
		}
	});
}

test("UE-UA-4: the classic iwd2 and pst types resolve their own GUI scripts (GUIScript.cpp:13248–13254)", () => {
	for (const module of ["Start", "QuitGame", "Game"]) {
		const bg2 = resolveGuiScriptModule("bg2", module);
		assert.notEqual(resolveGuiScriptModule("iwd2", module), bg2, `iwd2/${module}`);
		assert.notEqual(resolveGuiScriptModule("pst", module), bg2, `pst/${module}`);
	}
	// how → iwd, bg2ee/bgee → bg2 (the upstream aliases); bg2ee shares bg2's Start.
	assert.equal(resolveGuiScriptModule("bg2ee", "Start"), resolveGuiScriptModule("bg2", "Start"));
});

test("UE-UA-4: a profile's unique table does not leak into another type", async () => {
	const { eng } = await boot("bg2");
	assert.equal(
		eng.gameData.loadTable("abcomm", true),
		null,
		"pst's abcomm.2da is not mounted for bg2",
	);
	assert.equal(
		eng.gameData.loadTable("aligstan", true),
		null,
		"iwd2's aligstan.2da is not mounted for bg2",
	);
});

test("UE-UA-3: a gemrb.ini in the game's override/ beats the mounted unhardcoded set (Interface.cpp:1500)", async () => {
	// GetResourceStream("gemrb", IE_INI_CLASS_ID) walks the search path, override first, so a mod
	// that ships its own gemrb.ini changes the game's features. The port read a static map.
	const stock = (await boot("bg2")).eng;
	assert.equal(stock.gameType, "bg2");
	assert.equal(Number(hasFeature(GFFlags.HAS_KAPUTZ)), 0, "bg2's own gemrb.ini:109");
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/gemrb.ini", "[resources]\nHasKaputz = 1\n");
	const eng = await bootEngine({
		filesystem,
		config: { gameType: "bg2" },
		logger: { warning() {}, error() {}, debug() {}, message() {}, getLevel: () => 0 },
	});
	assert.equal(eng.gameType, "bg2");
	assert.equal(Number(hasFeature(GFFlags.HAS_KAPUTZ)), 1, "the override's gemrb.ini answered");
});

test("UE-UA-8: detectGameType's comment names exactly the ported Autodetect modules", async () => {
	const { readFileSync } = await import("node:fs");
	const { AUTODETECT_MODULES } = await import("../src/GUIScripts/modules.js");
	const src = readFileSync(
		new URL("../src/core/Resources/game-sources.js", import.meta.url),
		"utf8",
	);
	const doc = /boot injects the ported ([\w ,]+) bodies/u.exec(src.replace(/\n \* {0,3}/gu, " "));
	assert.ok(doc, "the doc comment names the injected modules");
	const named = doc[1]
		.split(/,\s*|\s+and\s+/u)
		.filter(Boolean)
		.sort();
	assert.deepEqual(named, Object.keys(AUTODETECT_MODULES).sort());
});
