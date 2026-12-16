// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-16 batches B2 (IWD2 / Python surface) and B3 (records with behaviour) pins —
// docs/engine/archive/audits/audit-parity-wave16-2026-12-06.md §10. Each test names its row.

import assert from "node:assert/strict";
import test from "node:test";

import { setupHP } from "../src/core/CharGen.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";
import { variableActionLinks } from "../src/core/GameScript/VariableLinks.js";
import { Tooltip } from "../src/core/GUI/Tooltip.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { Size } from "../src/core/Region.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { MemoryStream } from "../src/core/Streams/MemoryStream.js";
import { Actor, GFFlags, IE } from "../src/index.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import { parseTis } from "../src/plugins/TISImporter/TISImporter.js";

function captureLog(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	const previous = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
		setMainLogLevel(previous);
	}
	return lines;
}

// --- B2 ---------------------------------------------------------------------------------

function areaWith(actors, features, origAreaDifficulty) {
	return importArea(
		{
			name: "AR6104",
			header: { origAreaDifficulty },
			entities: { actors, entrances: [] },
		},
		{
			game: { getPartySize: () => 1, getTotalPartyLevel: () => 1, masterArea: () => null },
			gameData: { getCreature: () => new Actor({}) },
			hasFeature: (f) => features.includes(f),
		},
	);
}

const ent = (o) => ({ creResRef: "CRE", pos: { x: 10, y: 10 }, orientation: 0, name: "", ...o });

test("W16-S2-01 GetActor's RULES_3ED block (AREImporter.cpp:1137–1161)", () => {
	const map = areaWith(
		[
			ent({ flags: 2 | 4 }), // AF_SEEN_PARTY | AF_INVULNERABLE
			ent({ flags: 8 }), // AF_ENABLED
			ent({ flags: 0, difficultyMargin: 2 }), // area difficulty 1 → not difficult enough
			ent({ flags: 0, difficultyMargin: 1 }),
		],
		[GFFlags.RULES_3ED],
		0, // V9.1 header with no thresholds → AreaDifficulty 1
	);
	const [seen, enabled, tooHard, kept] = map.actors;
	const mc = (a) => a.BaseStats[IE.IE_MC_FLAGS];
	assert.ok(mc(seen) & IE.MC_SEENPARTY);
	assert.ok(mc(seen) & IE.MC_INVULNERABLE);
	assert.equal(enabled.BaseStats[IE.IE_EA], IE.EA_EVILCUTOFF);
	assert.ok(mc(enabled) & IE.MC_ENABLED);
	assert.ok(
		tooHard.InternalFlags & IF.CLEANUP,
		"difficultyMargin 2 vs AreaDifficulty 1 → DestroySelf",
	);
	assert.equal(kept.InternalFlags & IF.CLEANUP, 0, "difficultyMargin 1 matches → kept");

	// without RULES_3ED nothing of this applies
	const bg = areaWith([ent({ flags: 2 }), ent({ flags: 0, difficultyMargin: 2 })], [], 0);
	assert.equal(bg.actors[0].BaseStats[IE.IE_MC_FLAGS] & IE.MC_SEENPARTY, 0);
	assert.equal(bg.actors[1].InternalFlags & IF.CLEANUP, 0, "no difficulty filter outside 3ed");
});

test("W16-S5-03/04/05 the GUIScript facade carries getGame, feats and resetActionBar", async () => {
	const { readFileSync } = await import("node:fs");
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const facade = boot.slice(
		boot.indexOf("function guiScriptSvc()"),
		boot.indexOf("return installPythonBindings(svc);"),
	);
	assert.match(facade, /\n\t\t\tgetGame: \(\) => gameRef\.game,/);
	// r1992 (FA-8): the callback lookup must be game-aware — IWD2's Feats lives in its own
	// directory — and the resolved function takes the facade first, which the proxy supplies
	assert.match(facade, /resolveGUIScriptFunction\("Feats", name, gameType\)/);
	assert.match(facade, /\(\.\.\.args\) => fn\(svc, \.\.\.args\)/);
	assert.match(facade, /\n\t\t\tresetActionBar,\n/);
});

// --- B3 ---------------------------------------------------------------------------------

test("W16-S2-03 a missing song-list entry is written as 0 (Map.h:470 SongList {})", () => {
	const entities = { songs: { songList: [7] }, vertices: [] };
	for (const k of ["actors", "infoPoints", "spawns", "entrances", "containers", "doors"])
		entities[k] = [];
	for (const k of ["items", "animations", "ambients", "notes", "variables"]) entities[k] = [];
	const bytes = serializeAre({ wedResRef: "AR9000", entities });
	const are = parseAre({ name: "songs", bytes });
	const back = parseAreEntities(bytes, are);
	assert.deepEqual(back.songs.songList.slice(0, 3), [7, 0, 0], "not 0xffffffff");
});

test("W16-S2-05 a paletted TIS with an odd TilesSectionLen loads and is named (TISImporter.cpp:39–41)", () => {
	const TILE = 1024 + 4096;
	const bytes = new Uint8Array(24 + TILE);
	bytes.set(new TextEncoder().encode("TIS V1  "), 0);
	const view = new DataView(bytes.buffer);
	view.setUint32(8, 1, true); // TilesCount
	view.setUint32(12, 0x1000, true); // TilesSectionLen — not 0x1400, not 0xc
	view.setUint32(16, 24, true); // headerShift
	let tis;
	const lines = captureLog(() => {
		tis = parseTis({ name: "ODD.TIS", bytes });
	});
	assert.equal(tis.tileCount, 1);
	assert.equal(tis.headerShift, 24);
	assert.ok(
		lines.some((l) => /TilesSectionLen/.test(l)),
		lines.join("\n"),
	);
});

test("W16-S3-03/04 SetupHP reads hpconbon row CON-1 and never rolls at BG1 chargen", () => {
	const reads = [];
	const table = (rows) => ({
		queryField: (r, c) => String(rows?.[r]?.[c] ?? ""),
		queryFieldSigned: (r, c) => {
			reads.push([r, c]);
			return rows?.[r]?.[c] ?? 0;
		},
		getRowCount: () => rows.length,
		getRowIndex: () => -1,
	});
	const hpTable = table([
		[10, 1, 0],
		[10, 1, 0],
	]); // levels 0..1: 1d10 (MaxLevel = rowCount-1)
	const tables = {
		hpclass: { queryField: () => "HPFIGHT", getRowIndex: () => -1 },
		hpconbon: table([]),
		HPFIGHT: hpTable,
		classes: { getRowIndex: () => -1 },
	};
	const gameData = { loadTable: (n) => tables[n] ?? tables[n.toUpperCase()] ?? null };
	const actor = new Actor({});
	actor.BaseStats[IE.IE_CON] = actor.Modified[IE.IE_CON] = 16;
	const classes = [{ name: "FIGHTER", level: 1, diff: 1 }];
	reads.length = 0;
	setupHP(actor, gameData, {}, { classes, difficulty: 3, maximumHP: false, isBG1: true });
	assert.ok(
		reads.some(([r, c]) => r === 15 && c === 2),
		`MIN_ROLL read at (CON-1, 2): ${JSON.stringify(reads)}`,
	);
	assert.equal(actor.getBase(IE.IE_MAXHITPOINTS), 10, "BG1 LowLevel 0 → maximum, no roll");
});

test("W16-S3-06 resurrect names an over-long death variable (Actor.cpp:5480–5486,5494–5499)", () => {
	const a = new Actor({
		hasFeature: () => false,
		game: { locals: { find: () => null, set() {} } },
	});
	a.getScriptName = () => "A_VERY_LONG_SCRIPT_NAME_THAT_OVERFLOWS";
	a.BaseStats[IE.IE_STATE_ID] = a.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	const lines = captureLog(() => a.resurrect());
	assert.ok(
		lines.some((l) => /too long for generating death globals/.test(l)),
		lines.join("\n"),
	);
});

test("W16-S6-04 every action name is registered once", () => {
	const names = [...actionLinksBatch, ...variableActionLinks].map(([n]) => n);
	for (const dup of ["incrementglobal", "setfaction", "setteam", "sethp"])
		assert.equal(names.filter((n) => n === dup).length, 1, dup);
});

test("W16-S6-05 a nullptr-bound name warns once, then runs NoAction (GameScript.cpp:2285–2290)", () => {
	const nulls = actionLinksBatch.filter(([, fn]) => fn === null).map(([n]) => n);
	assert.deepEqual(nulls.toSorted(), [
		"deathmatchpositionarea",
		"deathmatchpositionglobal",
		"deathmatchpositionlocal",
		"reserved",
		"resetjoinrequests",
	]);
	const logs = [];
	const rt = new ScriptRuntime({ log: (level, message) => logs.push([level, message]) });
	rt.actions = [null];
	rt.getActionName = () => "Reserved()";
	const sender = new Actor({});
	let released = 0;
	sender.releaseCurrentAction = () => released++;
	rt.executeAction(sender, { actionID: 0, objects: [] });
	assert.equal(released, 1);
	// GameScript.cpp:2285–2290 prints the id *then* the symbol (`Unknown Action: %d %s`),
	// and GameScript.js:641 was fixed in wave 14 to match: the lookup result is gone.
	assert.ok(
		logs.some(([, m]) => /Unknown Action: 0 Reserved/.test(m)),
		JSON.stringify(logs),
	);
	assert.equal(typeof rt.actions[0], "function", "replaced by NoAction");
});

test("W16-S1-08 DataStream.writePoint is ReadPoint's symmetric writer (DataStream.cpp:84–90)", () => {
	const out = new MemoryStream("p", new Uint8Array(4));
	assert.equal(out.writePoint({ x: -2, y: 300 }), 4);
	const back = new MemoryStream("p", out.data);
	const p = back.readPoint();
	assert.deepEqual([p.x, p.y], [-2, 300]);
});

test("W16-S5-06 Tooltip::TextSize returns the text size (Tooltip.cpp:102–105)", () => {
	const tip = Object.create(Tooltip.prototype);
	tip.textSize = new Size(12, 7);
	assert.deepEqual(tip.TextSize(), new Size(12, 7));
});

test("W16-S1-03/05/06 the Interface-ctor laws have a live call site in boot", async () => {
	const { readFileSync } = await import("node:fs");
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	assert.match(boot, /\n\t\tsetVFSConfig\(\{/, "Interface.cpp:281 — VFS gets the config");
	assert.match(
		boot,
		/pathFinderScheduler: new PathFinderScheduler\(\{\n\t\t\tmode: config\.PathfinderMainThreadMode/,
		"Interface.cpp:673 — the scheduler starts with the configured mode",
	);
	// Interface.cpp:665–671 — Ctrl+Space toggles the console. Since r2150 the registration
	// itself lives in core/Interface.js (`registerInterfaceHotKeys`, one per EventMgr
	// instance so a re-attach cannot append a second callback), and boot's facade hands it
	// the GUI-script runner. Both halves are asserted; the behavioural pin is
	// `r2150-round57-load-idempotence.test.js`.
	assert.match(
		boot,
		/return interfaceRegisterHotKeys\(events, \(module, fn\) => runGUIScript\(module, fn\)\);/,
		"Interface.cpp:665–671 — boot's facade reaches the ctor's console hotkey",
	);
	const coreInterfaceLaw = readFileSync(
		new URL("../src/core/Interface.js", import.meta.url),
		"utf8",
	);
	assert.match(
		coreInterfaceLaw,
		/events\.registerHotKeyCallback\(toggleConsole, 0x20 \/\* ' ' \*\/, GEM_MOD\.CTRL\)/,
		"Interface.cpp:665–671 — Ctrl+Space toggles the console",
	);
	const host = readFileSync(new URL("../../../apps/game/gui-window.js", import.meta.url), "utf8");
	assert.match(host, /eng\.registerInterfaceHotKeys\?\.\(events\)/, "the host attaches it");
});
