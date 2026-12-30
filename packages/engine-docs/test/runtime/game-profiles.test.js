// SPDX-License-Identifier: GPL-2.0-or-later
// Conformance cases for packages/engine-docs/mechanics/runtime/game-profiles.md: the detection
// branch order (GUIScript.cpp:13236–13239, :13256–13279), the engine_mode scanner, the
// named override/unhardcoded sets (Interface.cpp:342–347, :395–402) and the GameCheck
// predicate table (GameCheck.py:15–89) with the page's counterexamples.
import assert from "node:assert/strict";
import test from "node:test";
import { initializeSearchPath } from "@gemrb-js/engine/core/Interface.js";
import { CoreSettings } from "@gemrb-js/engine/core/InterfaceConfig.js";
import {
	detectGameType,
	OVERRIDE_BY_TYPE,
	readEngineMode,
	UNHARDCODED_BY_TYPE,
} from "@gemrb-js/engine/core/Resources/game-sources.js";
import { OVERRIDE_BG1 } from "@gemrb-js/engine/data/override/index.js";
import { UNHARDCODED_BG2EE } from "@gemrb-js/engine/data/unhardcoded/bg2ee.js";
import { UNHARDCODED_HOW } from "@gemrb-js/engine/data/unhardcoded/how.js";
import { UNHARDCODED_IWDEE } from "@gemrb-js/engine/data/unhardcoded/index.js";
import { UNHARDCODED_IWD } from "@gemrb-js/engine/data/unhardcoded/iwd.js";
import { UNHARDCODED_IWDEE_PATCH } from "@gemrb-js/engine/data/unhardcoded/iwdee-patch.js";
import {
	blackPitsStartArea,
	hasHOW,
	hasTOB,
	hasTOTL,
	hasTOTSC,
	isAnyEE,
	isBG1OrEE,
	isBG2EE,
	isBG2OrEE,
	isBlackPits,
	isIWD1,
	isPST,
	isPSTEE,
	isTOB,
	usesBG2GUI,
} from "@gemrb-js/engine/GUIScripts/GameCheck.js";
import { gameProfile } from "@gemrb-js/engine/games/index.js";
import { mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";

const bytes = (text) => new TextEncoder().encode(text);

/** An install whose only readable file is `engine.lua` (the EE marker Interface.cpp:224 reads). */
function install(text) {
	const data = text === null ? null : bytes(text);
	return {
		existsSync: (path) => data !== null && path === "engine.lua",
		openSync: () => ({ size: data.length, readSync: () => data, close() {} }),
	};
}

test("readEngineMode scans top to bottom for the first engine_mode line (r2275)", () => {
	assert.equal(readEngineMode('engine_name = "x"\nengine_mode = 2 -- 0 = BGEE, 1 = BG2EE'), 2);
	assert.equal(readEngineMode("engine_mode=1"), 1, "whitespace around the equals is optional");
	// The first candidate wins even when a later line would parse.
	assert.equal(readEngineMode("engine_mode = 1\nengine_mode = 2"), 1);
	// It is a line scanner, so a commented assignment can win (page, step 3).
	assert.equal(readEngineMode("-- engine_mode = 0\nengine_mode = 2"), 0);
	// The substring is case sensitive, and a missing mode is not an error.
	assert.equal(readEngineMode("ENGINE_MODE = 2"), null);
	assert.equal(readEngineMode('engine_name = "x"'), null);
	assert.equal(readEngineMode(null), null);
	// A malformed FIRST candidate warns and ends the search (no fallback to line 2).
	const seen = [];
	const off = mainLogger.subscribe((entry) => seen.push(`${entry.levelName} ${entry.message}`));
	try {
		assert.equal(readEngineMode("engine_mode = soon\nengine_mode = 2"), null);
	} finally {
		off();
	}
	assert.match(seen.join("\n"), /warning engine\.lua engine_mode line has no number/i);
});

test("detectGameType keeps the configuration table's answers (page, step 1–4)", () => {
	const lua0 = install('engine_name = "Baldur\'s Gate - Enhanced Edition"\nengine_mode = 0');
	// 1. An explicit type is returned unchanged: no membership test, no case normalising.
	assert.equal(detectGameType(lua0, { gameType: "bg1" }), "bg1");
	assert.equal(detectGameType(lua0, { gameType: "BG2" }), "BG2");
	// 2. An engine.lua answers before the vote: every EE install would vote bg2 (UE-UA-2).
	assert.equal(
		detectGameType(lua0, { gameType: "auto" }, () => "bg2"),
		"bgee",
	);
	// Without one the vote decides, and an unset type is auto.
	const classic = install(null);
	assert.equal(
		detectGameType(classic, { gameType: "auto" }, () => "iwd"),
		"iwd",
	);
	assert.equal(
		detectGameType(classic, {}, () => "pst"),
		"pst",
	);
	assert.equal(
		detectGameType(classic, {}, () => ""),
		"bg2",
		"no winner falls back",
	);
	let calls = 0;
	const counted = () => {
		calls++;
		return "bg2";
	};
	assert.equal(detectGameType(install("engine_mode = 2"), {}, counted), "iwdee");
	assert.equal(calls, 0, "no vote with an engine.lua");
	// 3./4. The mode decides; 0 and 2 are the only special cases.
	assert.equal(detectGameType(lua0), "bgee");
	assert.equal(detectGameType(install("engine_mode = 2")), "iwdee");
	assert.equal(detectGameType(install("engine_mode = 1")), "bg2ee");
	assert.equal(detectGameType(install("engine_mode = 7")), "bg2ee", "an unknown mode keeps bg2ee");
	assert.equal(detectGameType(install('engine_name = "x"')), "bg2ee", "no mode line keeps bg2ee");
	// No engine.lua at all: the classic default.
	assert.equal(detectGameType(install(null)), "bg2");
	assert.equal(detectGameType(undefined), "bg2");
});

test("the hint keeps the maximum and a tie keeps the first (GUIScript.cpp:12674–12704)", async () => {
	const { addGameTypeHint, autodetectGameType, getGameTypeHint, resetGameTypeHint } = await import(
		"@gemrb-js/engine/plugins/GUIScript/GUIScript.js"
	);
	resetGameTypeHint();
	assert.equal(getGameTypeHint(), "", "a fresh process starts empty");
	const svc = { AddGameTypeHint: addGameTypeHint };
	const ran = [];
	// Enumeration does not stop at the first match: every module runs, the heaviest wins.
	const winner = autodetectGameType(svc, [
		{
			detect: () => {
				ran.push("bg1");
				addGameTypeHint("bg1", 80);
			},
		},
		{
			detect: () => {
				ran.push("iwd");
				addGameTypeHint("iwd", 90);
			},
		},
		{
			detect: () => {
				ran.push("bg2");
				addGameTypeHint("bg2", 80);
				addGameTypeHint("bg2", 90);
			},
		},
	]);
	assert.deepEqual(ran, ["bg1", "iwd", "bg2"]);
	assert.equal(winner, "iwd", "iwd was hinted first at the winning weight");
	assert.equal(getGameTypeHint(), "iwd", "the equal weight kept the earlier result");
	// No hint at all is a reported failure, not a silent default.
	resetGameTypeHint();
	assert.equal(autodetectGameType(svc, [{ detect: () => {} }]), "");
	// A module without detect() is skipped, not executed.
	resetGameTypeHint();
	assert.equal(
		autodetectGameType(svc, [{}, { detect: (s) => s.AddGameTypeHint("bg1", 80) }]),
		"bg1",
	);
	resetGameTypeHint();
});

test("the GameCheck predicate table is what the page says (GameCheck.py:15–89)", () => {
	const svc = (gameType, resources = [], vars = {}, bg2Demo = false) => ({
		gameType,
		hasResource: (name) => resources.includes(name),
		getVar: (name) => vars[name],
		bg2Demo,
	});
	const rows = [
		// [query, gameType, expected]
		[isIWD1, "how", true],
		[isIWD1, "iwd", true],
		[isIWD1, "iwd2", false],
		[isBG1OrEE, "bgee", true],
		[isBG1OrEE, "bg2", false],
		[isBG2OrEE, "bg2ee", true],
		[isBG2OrEE, "bgee", false],
		[isBG2EE, "bg2ee", true],
		[isBG2EE, "bg2", false],
		[isAnyEE, "pstee", true],
		[isPST, "pstee", true],
		[isPSTEE, "pst", false],
		[isAnyEE, "bg2", false],
		[usesBG2GUI, "bg2", true],
		[usesBG2GUI, "bg1", false],
	];
	for (const [query, gameType, expected] of rows) {
		assert.equal(query(svc(gameType)), expected, `${query.name}(${gameType})`);
	}
	// The marker probes are independent of the type (page, §Campaign predicates).
	assert.equal(hasTOTSC(svc("bg2", ["toscst"])), true);
	assert.equal(hasTOTSC(svc("bg2")), false);
	// The demo flag is a GUI fact, not a GameType.
	assert.equal(usesBG2GUI(svc("bg2", [], {}, true)), true);
	assert.equal(usesBG2GUI(svc("demo")), false, "a demo GameType alone does not pick the BG2 GUI");
});

test("the counterexamples: HasTOB ≠ IsTOB, and HOW/TOTL are independent probes (page, §Campaign)", () => {
	const svc = (gameType, resources = [], vars = {}) => ({
		gameType,
		hasResource: (name) => resources.includes(name),
		getVar: (name) => vars[name],
	});
	// BG:EE with the ToB world map and oldgame 0: HasTOB false, IsTOB true.
	assert.equal(hasTOB(svc("bgee", ["worldm25"])), false);
	assert.equal(isTOB(svc("bgee", ["worldm25"], { oldgame: 0 })), true);
	// BG2:EE with that map and oldgame 1: HasTOB true, IsTOB false.
	assert.equal(hasTOB(svc("bg2ee", ["worldm25"])), true);
	assert.equal(isTOB(svc("bg2ee", ["worldm25"], { oldgame: 1 })), false);
	// A shared GUI and matching resource names do not enable campaigns.
	assert.equal(isBG2EE(svc("iwdee")), false);
	for (const gameType of ["iwd", "how", "iwdee", "iwd2"]) {
		const game = svc(gameType, ["worldm25"], { oldgame: 0, BlackPits: 1 });
		game.loadTable = () => assert.fail("unexpected campaign lookup");
		assert.equal(isBlackPits(game), false);
		assert.equal(blackPitsStartArea(game), "");
		assert.equal(hasTOB(game), false);
		assert.equal(isTOB(game), false);
	}
	assert.equal(usesBG2GUI(svc("iwdee")), true);
	assert.equal(isBG2OrEE(svc("iwdee")), false);
	assert.equal(isIWD1(svc("iwdee")), false);
	// Only AR9700.ARE: HasTOTL true, HasHOW false.
	assert.equal(hasTOTL(svc("bg2", ["ar9700"])), true);
	assert.equal(hasHOW(svc("bg2", ["ar9700"])), false);
	assert.equal(hasTOTL(svc("bg2", ["expmap"])), false);
	assert.equal(hasHOW(svc("bg2", ["expmap"])), true);
});

test("the named sets follow the type, and shared sets exist for the types without one (page table)", () => {
	// The high-priority column: ten entries — bg1 since OVR-BG1-1 (wave 18), iwd and how in
	// wave 22 and pst in wave 23 (OVR-HOW-1), pstee's composition (2026-12-14), the other four
	// from before.
	assert.deepEqual(Object.keys(OVERRIDE_BY_TYPE).sort(), [
		"bg1",
		"bg2",
		"bg2ee",
		"bgee",
		"how",
		"iwd",
		"iwd2",
		"iwdee",
		"pst",
		"pstee",
	]);
	// Every upstream override directory is keyed (OVR-BG1-1 wave 18, OVR-HOW-1 waves 22–23);
	// `iwdee` is the port's composition, so no type is left without a named set.
	for (const type of [
		"bg1",
		"bg2",
		"bgee",
		"bg2ee",
		"iwd",
		"how",
		"iwd2",
		"iwdee",
		"pst",
		"pstee",
	]) {
		assert.ok(OVERRIDE_BY_TYPE[type], `${type} has a named override set`);
	}
	// bg1's set is upstream's own two files, and both are byte-identical to bg2's copies — the
	// key buys presence, not a distinct table (objects/strings, so compare through the JSON form).
	assert.equal(OVERRIDE_BY_TYPE.bg1, OVERRIDE_BG1);
	assert.deepEqual(Object.keys(OVERRIDE_BY_TYPE.bg1).sort(), ["efftext.2da", "minorglb.vvc"]);
	// The low-priority column: ten named sets (pstee since 2026-12-14). `iwd` joined in IWD-PROF-1 (wave 19); `how` in
	// UNHARDCODED-HOW-1 (wave 22), which is every upstream `unhardcoded/<type>` directory.
	assert.deepEqual(Object.keys(UNHARDCODED_BY_TYPE).sort(), [
		"bg1",
		"bg2",
		"bg2ee",
		"bgee",
		"how",
		"iwd",
		"iwd2",
		"iwdee",
		"pst",
		"pstee",
	]);
	assert.equal(UNHARDCODED_BY_TYPE.how, UNHARDCODED_HOW, "how mounts its own pack");
	// bgee and iwdee carry the EE itemtype fix; bg2 does not.
	for (const type of ["bgee", "iwdee"]) {
		assert.equal(
			OVERRIDE_BY_TYPE[type]["itemtype.2da"],
			OVERRIDE_BY_TYPE.bg2ee["itemtype.2da"],
			`${type} takes bg2ee's itemtype.2da`,
		);
	}
	// The low-priority column for iwdee: iwd, overlaid with bg2ee, then the adaptations.
	const shared = Object.keys(UNHARDCODED_IWD).find(
		(key) => key in UNHARDCODED_BG2EE && UNHARDCODED_IWD[key] !== UNHARDCODED_BG2EE[key],
	);
	assert.ok(shared, "the two layers really overlap");
	assert.equal(UNHARDCODED_IWDEE[shared], UNHARDCODED_BG2EE[shared], "bg2ee wins an overlap");
	assert.equal(
		UNHARDCODED_IWDEE["randitem.2da"],
		UNHARDCODED_IWD["randitem.2da"],
		"the adaptation layer pins randitem back to IWD",
	);
	const patched = Object.keys(UNHARDCODED_IWDEE_PATCH)[0];
	assert.equal(UNHARDCODED_IWDEE[patched], UNHARDCODED_IWDEE_PATCH[patched]);
});

test("a type without a named set still mounts the shared one (Interface.cpp:349–350, :401–402)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	setPlatformFilesystem({
		existsSync: (path) => path === "",
		isDirectorySync: (path) => path === "",
		listSync: () => [],
		makeDirectorySync: () => true,
	});
	/** Search-path descriptions for one type; the key mount fails, as on a harness. */
	const describe = (gameType, options) => {
		const settings = new CoreSettings();
		settings.GamePath = "";
		settings.GameType = gameType;
		const rm = new ResourceManager({ log: () => {} });
		initializeSearchPath(rm, settings, {
			...options,
			userProfilePath: "",
			engineLuaText: null,
			dirExists: () => false,
			makeDirectory: () => true,
		});
		return rm.searchPath.map((source) => source.getDescription());
	};
	const shared = { "itemtype.2da": "shared copy" };
	// bg1 has no named set: the shared override is still mounted, and nothing takes its slot.
	const bg1 = describe("bg1", { sharedOverride: shared });
	assert.ok(bg1.includes("shared GemRB Override"));
	assert.equal(bg1.includes("GemRB Override"), false, "no named set, no empty source");
	// bg2's named set comes first, the shared one after it (Interface.cpp:342–350).
	const bg2 = describe("bg2", {
		gemrbOverride: { "itemtype.2da": "bg2 copy" },
		sharedOverride: shared,
	});
	assert.ok(bg2.indexOf("GemRB Override") < bg2.indexOf("shared GemRB Override"));
});

test("IWDEE-LOAD-1/DEATHMOVIE-1: the iwdee profile carries its load-screen controls and death movie", () => {
	const ice = gameProfile({ gameType: "iwdee" });
	// IWDEE-LOAD-1: the GUILS window is BG1:EE's EE-style window (controls 0/1/3/4),
	// not bg2ee's (0/1/2/3). The LoadScreen script reads these ids from the profile.
	assert.deepEqual(ice.loadScreenControls, { progress: 0, hint: 1, picture: 4 });
	// BG2:EE keeps upstream's control ids; no profile override means the script defaults.
	assert.equal(gameProfile({ gameType: "bg2ee" }).loadScreenControls, undefined);
	// DEATHMOVIE-1: EE games renamed upstream's "deathand" movie to "death".
	assert.equal(ice.deathMovie, "death");
	assert.equal(gameProfile({ gameType: "bg2ee" }).deathMovie, "death");
	assert.equal(gameProfile({ gameType: "bgee" }).deathMovie, "death");
	// Classic games keep upstream's "deathand" (no profile override).
	assert.equal(gameProfile({ gameType: "bg2" }).deathMovie, undefined);
});

test("IWD-GAME-1: the iwdee profile carries its game-entry behavior (iwd/Game.py)", () => {
	const ice = gameProfile({ gameType: "iwdee" });
	// iwd/Game.py:16 — protagonist mode Team (2), not bg2's Yes (1).
	assert.equal(ice.protagonistMode, "team");
	// iwd/Game.py:17 — SetSaveDir before the message window.
	assert.equal(ice.enterGameSaveDir, true);
	// iwd/Game.py:19 — GamePause(0, 0) after loading the message window.
	assert.equal(ice.enterGameUnpause, true);
	// iwd/Game.py:24 — saves upgrade straight to expansion 3 (no ToB chain).
	assert.equal(ice.expansionLevel, 3);
	// BG2:EE keeps bg2's Game.py behavior: no profile overrides.
	const bg2 = gameProfile({ gameType: "bg2ee" });
	assert.equal(bg2.protagonistMode, undefined);
	assert.equal(bg2.enterGameSaveDir, undefined);
	assert.equal(bg2.enterGameUnpause, undefined);
	assert.equal(bg2.expansionLevel, undefined);
	// BG1:EE also uses bg2's Game.py (GUI_SCRIPT_GAME_DIR bgee → bg2).
	const bg1 = gameProfile({ gameType: "bgee" });
	assert.equal(bg1.protagonistMode, undefined);
	assert.equal(bg1.expansionLevel, undefined);
});
