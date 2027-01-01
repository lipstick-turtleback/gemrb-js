// SPDX-License-Identifier: GPL-2.0-or-later
// r2004 — `GameType=auto`: AutodetectCommon's file dictionary, the two ported game modules,
// the weighted hint and the runner. This is the mechanism GemRB reaches for before any game
// data is mounted, so every probe here goes through the *file listing*.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { detectGameType } from "../src/core/Resources/game-sources.js";
import {
	FILES as BG2_FILES,
	DEMO_FILES,
	detect as detectBg2,
	isBg2Demo,
	resetBg2Autodetect,
} from "../src/GUIScripts/Autodetect.js";
import {
	checkFiles,
	loadFileDict,
	resetAutodetectCommon,
} from "../src/GUIScripts/AutodetectCommon.js";
import { detect as detectIwd2, FILES as IWD2_FILES } from "../src/GUIScripts/iwd2/Autodetect.js";
import {
	addGameTypeHint,
	autodetectGameType,
	getGameTypeHint,
	resetGameTypeHint,
} from "../src/plugins/GUIScript/GUIScript.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

/**
 * A platform filesystem over a small tree: an array is the mount root's listing, an object maps
 * directory → listing (`{ "": [...], data: [...] }`), like the host's own `listSync`.
 */
function withFs(files, fn) {
	const tree = Array.isArray(files) ? { "": files } : files;
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: (dir) => tree[dir ?? ""] ?? [],
		isDirectorySync: () => true,
		existsSync: () => false,
	});
	try {
		return fn();
	} finally {
		setPlatformFilesystem(previous);
	}
}

/** The facade the runner gets: only the hint, because no game data is mounted yet. */
const hintFace = { AddGameTypeHint: (type, weight) => addGameTypeHint(type, weight) };

test("AutodetectCommon.py:9–19 — the dictionary is GamePath plus GamePath/data, upper-cased", () => {
	resetAutodetectCommon();
	withFs({ "": ["start.chu", "StartPos.2da", "data"], data: ["kitlist.2da"] }, () => {
		const dict = loadFileDict("");
		assert.ok(dict.has("START.CHU"), ":12–14 — names are upper-cased");
		assert.ok(dict.has("STARTPOS.2DA"));
		assert.ok(dict.has("KITLIST.2DA"), ":15–17 — the data directory's contents count too");
		assert.equal(dict.size, 3, "the `data` directory itself is not an entry (:15–17)");
	});
	// A game path that is not the mount root is used for both listings, and a root that cannot
	// be read is a warning rather than a throw (rule 12).
	resetAutodetectCommon();
	const lines = captureLogs(() => {
		withFs({ "": [], "game/src/kitlist.2da": [] }, () => {
			loadFileDict("game");
		});
	});
	assert.ok(
		lines.some(
			(line) => line.level <= LogLevel.WARNING && /cannot list game directory/.test(line.message),
		),
		"a listing that fails is named (rule 12)",
	);
	resetAutodetectCommon();
});

test("AutodetectCommon.py:28–34 — CheckFiles wants every file, listing first then HasResource", () => {
	resetAutodetectCommon();
	withFs(["START.CHU", "STARTPOS.2DA"], () => {
		loadFileDict("");
		assert.equal(
			checkFiles({}, [
				["START", "CHU", 0],
				["STARTPOS", "2DA", 0],
			]),
			true,
		);
		assert.equal(
			checkFiles({}, [
				["START", "CHU", 0],
				["KITLIST", "2DA", 0],
			]),
			false,
			"one missing file fails the whole probe",
		);
		// The fallback is GemRB.HasResource with Silent=True.
		const asked = [];
		const svc = {
			HasResource: (name, type, silent) => {
				asked.push([name, type, silent]);
				return name === "KITLIST";
			},
		};
		assert.equal(checkFiles(svc, [["KITLIST", "2DA", 0]]), true);
		assert.deepEqual(asked, [["KITLIST", 0, true]], ":30 — HasResource(name, ftype, true)");
	});
	resetAutodetectCommon();
	const lines = captureLogs(() => assert.equal(checkFiles({}, []), false));
	assert.ok(
		lines.some((line) => /CheckFiles before the game path was listed/.test(line.message)),
		"probing before the listing is refused and named",
	);
	resetAutodetectCommon();
});

test("bg2/Autodetect.py:9–29 — five files earn bg2 a 90 hint, the demo fonts set BG2Demo", () => {
	resetGameTypeHint();
	resetBg2Autodetect();
	assert.equal(BG2_FILES.length, 5, ":9–16 — five files");
	assert.deepEqual(
		BG2_FILES.map((f) => f[0]),
		["START", "STARTPOS", "STARTARE", "KITLIST", "SONGLIST"],
	);
	assert.deepEqual(
		DEMO_FILES.map((f) => f[0]),
		["benevent", "feine22"],
		":20–23",
	);

	// No files: no hint, no demo.
	const miss = [];
	detectBg2({ AddGameTypeHint: (t, w) => miss.push([t, w]) }, () => false);
	assert.deepEqual(miss, [], ":26 — the five files must be there");
	assert.equal(isBg2Demo(), false);

	// The five files, without the demo fonts.
	resetGameTypeHint();
	resetBg2Autodetect();
	const hints = [];
	detectBg2({ AddGameTypeHint: (t, w) => hints.push([t, w]) }, (files) => files === BG2_FILES);
	assert.deepEqual(hints, [["bg2", 90]], ":27 — priority 90");
	assert.equal(isBg2Demo(), false);

	// …and with them.
	hints.length = 0;
	detectBg2({ AddGameTypeHint: (t, w) => hints.push([t, w]) }, () => true);
	assert.deepEqual(hints, [["bg2", 90]]);
	assert.equal(isBg2Demo(), true, ":28–29 — BG2Demo follows the two TTFs");
});

test("iwd2/Autodetect.py:9–24 — eight files, and SUBRACES.2DA is the one BG2 lacks", () => {
	resetGameTypeHint();
	assert.equal(IWD2_FILES.length, 8, ":9–20 — eight files");
	const names = IWD2_FILES.map((f) => f[0]);
	assert.deepEqual(names, [
		"START",
		"STARTPOS",
		"STARTARE",
		"EXPTABLE",
		"MUSIC",
		"CHMB1A1",
		"TRACKING",
		"SUBRACES",
	]);
	const bg2Names = BG2_FILES.map((f) => f[0]);
	assert.ok(!bg2Names.includes("SUBRACES"), "BG2 ships no subraces.2da at all");

	const hints = [];
	const miss = [];
	detectIwd2({ AddGameTypeHint: (t, w) => miss.push([t, w]) }, () => false);
	assert.deepEqual(miss, [], ":23 — every file must be there");
	detectIwd2({ AddGameTypeHint: (t, w) => hints.push([t, w]) }, () => true);
	assert.deepEqual(hints, [["iwd2", 100]], ":24 — priority 100");
});

test("GUIScript.cpp:12672–12709 — the heaviest hint wins and a tie keeps the first", () => {
	resetGameTypeHint();
	assert.equal(getGameTypeHint(), "", "no hint before any module runs");
	addGameTypeHint("bg2", 90);
	assert.equal(getGameTypeHint(), "bg2");
	addGameTypeHint("iwd2", 100);
	assert.equal(getGameTypeHint(), "iwd2", "the heavier hint replaces it");
	addGameTypeHint("bg2", 90);
	assert.equal(getGameTypeHint(), "iwd2", ":12686 — a lighter hint changes nothing");
	addGameTypeHint("demo", 100);
	assert.equal(getGameTypeHint(), "iwd2", "a tie keeps the first hint");
	resetGameTypeHint();
	assert.equal(getGameTypeHint(), "");
});

test("GUIScript.cpp:13277–13304 — the runner walks every module and reports a failure", () => {
	resetGameTypeHint();
	resetBg2Autodetect();
	resetAutodetectCommon();
	withFs(["START.CHU", "STARTPOS.2DA", "STARTARE.2DA", "KITLIST.2DA", "SONGLIST.2DA"], () => {
		loadFileDict("");
		const lines = captureLogs(() => {
			assert.equal(autodetectGameType(hintFace, [{ detect: (svc) => detectBg2(svc) }]), "bg2");
		});
		assert.ok(
			lines.some((line) => /Detecting GameType/.test(line.message)),
			":13258 — the attempt is announced",
		);
		assert.ok(
			lines.some((line) => /Detected GameType: bg2/.test(line.message)),
			":13275 — the answer is announced",
		);
	});

	// IWD2's files present too: the heavier hint wins whatever the walk order.
	resetGameTypeHint();
	resetAutodetectCommon();
	withFs(
		[
			"START.CHU",
			"STARTPOS.2DA",
			"STARTARE.2DA",
			"EXPTABLE.2DA",
			"MUSIC.2DA",
			"CHMB1A1.BAM",
			"TRACKING.2DA",
			"SUBRACES.2DA",
		],
		() => {
			loadFileDict("");
			const mods = [{ detect: (svc) => detectIwd2(svc) }, { detect: (svc) => detectBg2(svc) }];
			assert.equal(autodetectGameType(hintFace, mods), "iwd2");
			// The other order gives the same answer.
			resetGameTypeHint();
			assert.equal(autodetectGameType(hintFace, [...mods].reverse()), "iwd2");
		},
	);

	// Nothing matches: "" and a named failure.
	resetGameTypeHint();
	resetAutodetectCommon();
	withFs([], () => {
		loadFileDict("");
		const lines = captureLogs(() => {
			assert.equal(autodetectGameType(hintFace, [{ detect: (svc) => detectBg2(svc) }]), "");
		});
		assert.ok(
			lines.some(
				(line) => line.level <= LogLevel.ERROR && /Failed to detect game type/.test(line.message),
			),
			":13279 — the failure is logged",
		);
	});
	resetGameTypeHint();
	resetAutodetectCommon();
});

test("game-sources.js — detectGameType prefers the hint for `auto` and keeps an explicit type", () => {
	// An explicit type never runs detection (GUIScript.cpp:13235).
	let ran = 0;
	const runner = () => {
		ran++;
		return "iwd2";
	};
	assert.equal(detectGameType({}, { gameType: "bg2" }, runner), "bg2");
	assert.equal(ran, 0, "an explicit GameType is not re-detected");

	assert.equal(detectGameType({}, { gameType: "auto" }, runner), "iwd2", "the hint wins");
	assert.equal(ran, 1);

	assert.equal(detectGameType({}, {}, runner), "iwd2", "unset is auto (UE-UA-2)");

	// No hint and no engine.lua: bg2, and the fallback is logged (mainLogger).
	const events = [];
	const stop = mainLogger.subscribe((entry) => events.push(entry));
	try {
		assert.equal(
			detectGameType({ existsSync: () => false }, { gameType: "auto" }, () => ""),
			"bg2",
		);
	} finally {
		stop();
	}
	assert.ok(
		events.some((entry) => /no hint and no engine.lua, falling back/.test(entry.message)),
		"the fallback is named (rule 12)",
	);
	assert.equal(detectGameType({}, {}, null), "bg2", "no config, no detector: classic bg2");
});

test("AUTODET-1: all seven Autodetect bodies run, and each game's files pick its own type", async () => {
	const { AUTODETECT_MODULES } = await import("../src/GUIScripts/modules.js");
	assert.deepEqual(Object.keys(AUTODETECT_MODULES), [
		"bg1",
		"bg2",
		"demo",
		"iwd",
		"iwd2",
		"pst",
		"test",
	]);
	const shared = ["START.CHU", "STARTPOS.2DA", "STARTARE.2DA"];
	const cases = [
		["bg1", shared], // bg1/Autodetect.py:16–17 — 80
		["bg2", [...shared, "KITLIST.2DA", "SONGLIST.2DA"]], // 90 beats bg1's 80
		["iwd", [...shared, "EXPTABLE.2DA", "MUSIC.2DA"]], // iwd/Autodetect.py:27 — 90
		["how", [...shared, "EXPTABLE.2DA", "MUSIC.2DA", "CHMB1A1.BAM", "TRACKING.2DA"]], // :25 — 95
		[
			"iwd2",
			[...shared, "EXPTABLE.2DA", "MUSIC.2DA", "CHMB1A1.BAM", "TRACKING.2DA", "SUBRACES.2DA"],
		], // 100 beats how's 95
		["pst", [...shared, "VAR.VAR", "RESDATA.INI", "BEAST.INI"]],
		["demo", ["ITINFWIN.PNG", "MAPWINBG.PNG", "WORLDMAP.PNG", "RIDDLER.DLG"]], // 110
		["test", ["PALETTE0.PNG"]], // test/Autodetect.py:15–16 — 110
	];
	for (const [expected, files] of cases) {
		resetGameTypeHint();
		resetBg2Autodetect();
		resetAutodetectCommon();
		withFs(files, () => {
			loadFileDict("");
			captureLogs(() => {
				assert.equal(
					autodetectGameType(hintFace, Object.values(AUTODETECT_MODULES)),
					expected,
					files.join(" "),
				);
			});
		});
	}
	resetGameTypeHint();
	resetAutodetectCommon();
});
