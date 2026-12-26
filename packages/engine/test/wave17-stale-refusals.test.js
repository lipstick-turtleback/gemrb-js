// SPDX-License-Identifier: GPL-2.0-or-later
// wave 17 S6 — five refusals whose target was already ported, and the loader shape that made two
// of the "ported" pages unreachable anyway.
//
// The wave-17 GUI-script auditor read the tree against the oracle and found five places where a
// function logs "not ported yet" and returns while the module it names sits in the same directory,
// ported and (in one case) imported by the refusing file. A refusal is worse than a missing branch:
// it looks like a deliberate gap, so nothing downstream treats the step as broken.
//
//   * `iwd2/GUIREC.LUNextPress` (:1429) refused the racial-enemy picker; `iwd2/Enemy.js` is a
//     289-line port. Every IWD2 level-up that granted no ability point dead-ended there.
//   * `pst/FloatMenuWindow.DoSingleAction` (:83) refused PST's records page and never called the
//     `openRecordsWindow` it imports at the top of the file.
//   * `LUCommon._SetupLevels` (:160–162) refused `IDLUCommon.Levels` and fell back to the BG2
//     `IE_LEVEL`/`IE_LEVEL2`/`IE_LEVEL3` triple, so IWD2 level-ups read the wrong level stats.
//   * `GUIPortraitCommon.OnLoad` (:80–82) refused `CharOverview.PositionCharGenWin`, leaving IWD2's
//     appearance page unpositioned.
//   * `ActionsWindow.SpellRightPressed` (:1193–1199) refused `GUISPL.OpenSpellBookSpellInfoWindow`.
//
// Fixing the second one exposed the round's bigger bug: PST's four top-window openers were written
// as `return createTopWinLoader(...)` **without invoking the closure the factory returns**, so
// `OpenRecordsWindow()` and `OpenOptionsWindow()` answered a function object and opened nothing —
// `pst/GUISAVE.js:473`'s Options press and the wheel's records press were both dead. Every one of
// the other 44 call sites in the tree ends in `)(button)`. The census at the bottom pins the shape.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { lunetPress } from "../src/GUIScripts/iwd2/GUIREC.js";
import { openSpellBookSpellInfoWindow } from "../src/GUIScripts/iwd2/GUISPL.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { setupLevels } from "../src/GUIScripts/LUCommon.js";
import { LUPROFS_TYPE_CHARGEN, profsColumnOf } from "../src/GUIScripts/LUProfsSelection.js";
import { doSingleAction } from "../src/GUIScripts/pst/FloatMenuWindow.js";
import { openOptionsWindow } from "../src/GUIScripts/pst/GUIOPT.js";
import { openRecordsWindow } from "../src/GUIScripts/pst/GUIREC.js";

/* ---------------------------------------------------------------- fixtures */

/** Collect the engine's log lines while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: String(m.message ?? "") });
		},
		flush() {},
	};
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const value = fn();
		return { lines, value };
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false);
	}
}

/** A CHU window stand-in: every control lookup misses, which is all these paths need. */
const fakeWindow = () => ({
	getControl: () => null,
	close() {},
	displayModal() {},
	setFlags() {},
	setFrame() {},
	Frame: () => ({ x: 0, y: 0, w: 100, h: 100 }),
});

/** A window-loading fake that records every `(id, pack)` a page asks for. `win: null` makes every
 * load answer nothing, which keeps a page's own initer out of the way when the test only wants to
 * see *that* the window was asked for. */
function loadingSvc(over = {}) {
	const { win = fakeWindow(), ...rest } = over;
	const loads = [];
	const vars = new Map();
	const svc = {
		loadWindow: (id, pack) => {
			loads.push([id, pack]);
			return win;
		},
		LoadWindow: (id, pack) => {
			loads.push([id, pack]);
			return win;
		},
		getVar: (k) => vars.get(k) ?? 0,
		setVar: (k, v) => vars.set(k, v),
		GetVar: (k) => vars.get(k) ?? 0,
		SetVar: (k, v) => vars.set(k, v),
		getView: () => null,
		LoadTable: () => null,
		loadTable: () => null,
		getSystemVariable: () => 600,
		gamePause() {},
		gameControlSetTargetMode() {},
		gameGetFirstSelectedPC: () => ({ getStat: () => 0 }),
		GameGetSelectedPCSingle: () => ({ getStat: () => 0 }),
		getPlayerStat: () => 0,
		// the GemRB.GetPlayerStat binding the iwd2 pages call; here it reads the same stub
		GetPlayerStat(pc, stat, base = 0) {
			return this.getPlayerStat(pc, stat, base);
		},
		setVarRaw: vars,
		...rest,
	};
	return { svc, loads, vars };
}

/* ------------------------------------------------------------------- tests */

test("iwd2 LUNextPress reaches the racial-enemy picker instead of refusing it", () => {
	// rankDiff: class level sum 4, LevelDiff 0 → (4+0)//4 − 4//4 = 0, so upstream's else-branch
	// (`import Enemy; Enemy.OpenEnemyWindow ()`, GUIREC.py:1429) is the one that runs.
	const { svc, loads } = loadingSvc({
		getPlayerStat: (_pc, stat) => (stat === IE.IE_CLASSLEVELSUM ? 4 : 0),
	});

	const { lines } = captureLogs(() => lunetPress(svc));

	assert.deepEqual(loads[0], [16, "GUIREC"], "the enemy picker asked for its own window");
	assert.ok(!lines.some((l) => /not ported/.test(l.message)), "no refusal: the picker is ported");
	// The picker's own skip path (ranger level 0 → no rank due) runs and hands over to Skills,
	// which is what closes the chain when there is nothing to pick.
	assert.ok(
		lines.some((l) => /Skipping Racial enemies: iwd2 gives them every 5th level!/.test(l.message)),
		"Enemy's own skip line proves the ported module ran",
	);
});

test("pst wheel's records press opens GUIREC:3", () => {
	const { svc, loads } = loadingSvc({ isPST: true, win: null });
	const pressed = { getValue: () => 3 };
	captureLogs(() => doSingleAction(svc, pressed));
	assert.ok(
		loads.some(([id, pack]) => id === 3 && pack === "GUIREC"),
		`expected a GUIREC:3 load, saw ${JSON.stringify(loads)}`,
	);
});

test("pst page openers open their window instead of returning the loader", () => {
	// The factory's contract is `...(...)(btn)`; a `return createTopWinLoader(...)` alone answers a
	// function object. `pst/GUISAVE.js:473` (the Options button) calls openOptionsWindow for effect.
	const { svc, loads } = loadingSvc({ isPST: true, win: null });
	captureLogs(() => {
		const a = openRecordsWindow(svc);
		assert.notEqual(typeof a, "function", "OpenRecordsWindow must load, not hand back a closure");
		const b = openOptionsWindow(svc);
		assert.notEqual(typeof b, "function", "OpenOptionsWindow must load, not hand back a closure");
	});
	assert.deepEqual(loads[0], [3, "GUIREC"]);
	assert.deepEqual(loads[1], [0, "GUIOPT"]);
});

test("LUCommon._SetupLevels reads IDLUCommon.Levels on IWD2", () => {
	// Every stat answers its own id, so the returned levels name exactly the stats that were read.
	const pc = { getStat: (stat) => stat };
	const iwd2 = { isIWD2: true, gameType: "iwd2" };
	const [levels] = setupLevels(pc, null, { ...iwd2, isIWD2: () => true }, 0, 1);
	assert.equal(levels.length, LEVELS.length, "eleven per-class level stats, not three");
	assert.deepEqual(levels, [...LEVELS]);

	// The BG2/EE path keeps the shared triple (LUCommon.py:158).
	const [bg2] = setupLevels(pc, null, { isIWD2: () => false }, 0, 1);
	assert.deepEqual(bg2, [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3]);
});

test("iwd2 spell right-click feeds GUISPL's info window an ActionBar button", () => {
	// ActionsWindow.py:1192–1196 fakes a button so the book's page can read `SpellRef` where it
	// would otherwise read a memorised slot. The port passes `{ varName, spellRef }`.
	const { svc, loads } = loadingSvc({
		gameGetSelectedPCSingle: () => ({ getStat: () => 0 }),
		getSpell: (ref) => ({ SpellName: 100, SpellDesc: 200, ResRef: ref }),
		getString: () => "",
		gs: {},
	});
	const { lines } = captureLogs(() =>
		openSpellBookSpellInfoWindow(svc, {
			varName: "ActionBar",
			spellRef: "SPWI101",
		}),
	);
	assert.deepEqual(loads[0], [3, "GUISPL"], "the book's info page is GUISPL:3");
	assert.ok(
		!lines.some((l) => /no spell to show/.test(l.message)),
		"the ActionBar arm resolved the resref",
	);
});

test("the clasweap column is IWD1/BG1-only, and it is clasweap's row ordinal (wave-17 S6-13)", () => {
	// `SetupProfsWindow` loads clasweap only for IWD1/BG1 (LUProfsSelection.py:167–173), and then
	// uses the class's clasweap **row** as the weapprof column (:231–232). The port gated on the
	// table existing in the game data instead, so a BG2/EE install carrying one lost the kit column.
	const kitlist = { queryFieldSigned: (_kit, col) => (col === "PROFICIENCY" ? 7 : -1) };
	const weapprof = { getColumnIndex: () => 3, getColumnCount: () => 20 };
	const clasweap = { getRowIndex: (cls) => (cls === "FIGHTER" ? 5 : -1) };
	const gameData = (table) => ({ loadTable: (name) => (name === "clasweap" ? table : null) });
	// A kitted fighter: IE_KIT carries 0x4000, which GetKitIndex decodes without any table.
	const pc = { getStat: (stat) => (stat === IE.IE_KIT ? (0x4000 | 1) >>> 0 : 0) };
	const tables = { KitList: kitlist };
	const columnOf = (svc, table = clasweap) =>
		profsColumnOf(pc, gameData(table), "FIGHTER", LUPROFS_TYPE_CHARGEN, tables, weapprof, svc);

	assert.equal(columnOf({ gameType: "bg2ee" }), 7, "BG2/EE: the kit's own column");
	assert.equal(
		columnOf({ gameType: "bg2" }),
		7,
		"BG2 with a clasweap.2da still takes the kit branch",
	);
	assert.equal(columnOf({ gameType: "iwd" }), 5, "IWD1: clasweap's row ordinal");
	assert.equal(columnOf({ gameType: "how" }), 5, "HOW shares IWD1's branch (GameCheck.IsIWD1)");
	assert.equal(columnOf({ gameType: "iwd" }, null), 7, "no clasweap: the kit column again");
});

test("census: every CreateTopWinLoader call site invokes the closure it is handed", () => {
	// The bug class this round found twice: the factory returns `ret` and the caller must call it.
	// A bare `return createTopWinLoader(...)` answers a function and opens nothing, silently.
	const root = fileURLToPath(new URL("../src/GUIScripts/", import.meta.url));
	const files = [];
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = `${dir}/${entry.name}`;
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".js")) files.push(path);
		}
	};
	walk(root);
	assert.ok(files.length > 50, `expected the GUI-script tree, found ${files.length} files`);

	const offenders = [];
	let sites = 0;
	for (const path of files) {
		const source = readFileSync(path, "utf8");
		let index = 0;
		for (;;) {
			const at = source.indexOf("createTopWinLoader(", index);
			if (at < 0) break;
			// Match the call's closing paren, then look at what follows.
			let cursor = at + "createTopWinLoader".length;
			let depth = 0;
			for (; cursor < source.length; cursor++) {
				const ch = source[cursor];
				if (ch === "(") depth++;
				else if (ch === ")" && --depth === 0) break;
			}
			const after = source.slice(cursor + 1, cursor + 9).replace(/\s+/g, " ");
			const index0 = at;
			index = cursor;
			if (after.trimStart().startsWith("{")) continue; // the factory's own definition, a function body
			sites++;
			if (!/^\(\s*[A-Za-z(]/.test(after)) {
				offenders.push(`${path.slice(root.length)}:${source.slice(0, index0).split("\n").length}`);
			}
		}
	}
	assert.deepEqual(offenders, [], "uninvoked loader(s) — call `)(btn)` like upstream's closure");
	assert.ok(sites >= 40, `expected the tree's loader call sites, found ${sites}`);
});

test("census: the remaining `not ported` refusals are the known ones only", () => {
	// A shrink-only allowlist, in the style of the repo's other censuses: a new refusal fails the
	// test, and so does deleting one of these without removing its allowlist row. Everything here
	// names a target that genuinely has no port (BG1/IWD1's chargen heritage and one service seam).
	const allowed = new Set([
		'GUICG13.js: "BackPress: the BG1 CharGenCommon is not ported"',
		'GUICG13.js: "NextPress: the BG1 CharGenCommon is not ported"',
		'GUICG4.js: "NextPress: the BG1/IWD1 chargen continuation is not ported"',
		'GUIPortraitCommon.js: "BackPress: the BG1 CharGenCommon is not ported"',
		'GUIPortraitCommon.js: "PortraitApplyName: the BG1/IWD1 chargen is not ported"',
		'LUSpellSelection.js: "OpenSpellsWindow: bg1\'s CharGenCommon.next is not ported; the spells step stops here"',
		'LUSpellSelection.js: "SpellsCancelPress: bg1\'s CharGenCommon.back is not ported; chargen stays here"',
		'LUProfsSelection.js: "SetupProfsWindow: type {} is not ported for this game or the window is missing"',
		"GUISTORE.js: \"OpenStoreWindow: service '{}' is not ported yet; staying on '{}'\"",
	]);
	const root = fileURLToPath(new URL("../src/GUIScripts/", import.meta.url));
	const found = new Set();
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = `${dir}/${entry.name}`;
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".js")) {
				for (const line of readFileSync(path, "utf8").split("\n")) {
					const hit = /"([^"]*not ported[^"]*)"/.exec(line);
					if (hit) found.add(`${entry.name}: ${JSON.stringify(hit[1])}`);
				}
			}
		}
	};
	walk(root);
	assert.deepEqual([...found].sort(), [...allowed].sort());
});
