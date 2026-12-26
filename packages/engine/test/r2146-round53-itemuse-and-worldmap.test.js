// SPDX-License-Identifier: GPL-2.0-or-later
// r2146 — round-52 audit pins (use-item and worldmap-travel lanes).
//
// Four laws, all of them a value read at the wrong width or at the wrong moment:
//
//   USE52-1/2  `itemuse.2da`'s WHICH/MCOL/VCOL are `ieByte` reads that *clamp* (`GameData.cpp:982–984`
//              → `globals.h:195–207`), and the STAT column is a `static_cast<ieByte>` of
//              TranslateStat (`:981`). A `-1` cell is therefore **255**, which is the sentinel
//              `ResolveTableValue` tests for (`Actor.cpp:10127–10131`) — not 4 294 967 295.
//   USE52-4    `core->Time.attack_round_size` has no upstream default (`Interface.cpp:907` fills it
//              from a 2DA cell); the port's `6` is a fallback that used to be taken silently.
//   WMT52-2    `WorldMap::GetDistance` (`WorldMap.cpp:483–490`) reads an array that is only sized for
//              a non-`NONE` direction, so the port answers the `-1` sentinel instead of `undefined`
//              reaching `AdvanceTime(NaN)`.
//   WMT52-3    `Map::MoveToNewArea`'s `CT_GO_CLOSER` block (`Map.cpp:266–278`) runs before the roster
//              walk, so the world-map position and the autosave happen even when nobody is eligible.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { WorldMap } from "@gemrb-js/formats/core/WorldMap.js";
import { translateStat } from "../src/core/GameData.js";
import { AreaMap } from "../src/core/Map.js";
import { CT } from "../src/core/Scriptable/Scriptable.js";
import { Table } from "../src/core/Table.js";
import { Actor, GameData } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

// Two PST-shaped rows: a `-1` mcol (the "row = stat" sentinel) and a stat name that does not resolve.
// Column order is the real one (`unhardcoded/bg2ee/itemuse.2da`): label, STAT, FILE, MCOL, VCOL, WHICH.
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const ITEMUSE_2DA = [
	"2DA V1.0",
	"0",
	"\tSTAT\tFILE\tMCOL\tVCOL\tWHICH",
	"0\tFACTION\tfactions\t-1\t2\t0",
	"1\tNOT_A_STAT\tavslots\t3\t-1\t1",
	"2\tSPECIFIC\tspecific\t4\t5\t7",
	"",
].join("\n");

const itemUseGameData = () =>
	new GameData({
		loadTable: (name) => (name === "itemuse" ? new Table(ITEMUSE_2DA) : null),
	});

test("USE52-1: itemuse.2da's byte columns clamp a -1 cell to 255, not 4 294 967 295 (GameData.cpp:982–984)", () => {
	const gd = itemUseGameData();
	const rows = gd.getItemUse();
	assert.equal(rows.length, 3);
	assert.equal(rows[0].mcol, 255, "mcol -1 clamps to 255 — the ResolveTableValue sentinel");
	assert.equal(rows[0].vcol, 2);
	assert.equal(rows[0].which, 0);
	assert.equal(rows[1].vcol, 255, "vcol -1 clamps too");
	assert.equal(rows[1].which, 1, "which 1 is the kit arm");
	assert.equal(rows[2].which, 0, "which 7 is limited to 0 (GameData.cpp:989–991)");
	assert.equal(rows[2].mcol, 4);
	assert.equal(rows[2].vcol, 5);
});

test("USE52-2: the STAT column is the ieByte cast of TranslateStat (GameData.cpp:981)", () => {
	const rows = itemUseGameData().getItemUse();
	// The names the engine's own symbol table resolves keep their value.
	assert.equal(rows[0].stat, translateStat("FACTION") & 0xff);
	assert.equal(rows[2].stat, translateStat("SPECIFIC") & 0xff);
	// A name it cannot resolve is `ieDword ~0` (`Interface.cpp:4169`) cast to a byte: stat 255,
	// which `getStat` reads, instead of 0xffffffff, which it logs and answers 0 for.
	const { lines } = captureLogs(() => rows[1]);
	assert.equal(rows[1].stat, 255, "an unresolvable name is stat 255, not 0xffffffff");
	assert.deepEqual(lines, []);
});

test("USE52-4: the combat round comes from the seam, and a missing one is reported (Actor.cpp:9513)", () => {
	const a = new Actor({ attackRoundSize: 100 });
	assert.equal(a.attackRoundSize(), 100);

	// The port's fallback is a marked constant, not a silent one: one line per actor (rule 12).
	const bare = new Actor({});
	const { lines, result } = captureLogs(() => [bare.attackRoundSize(), bare.attackRoundSize()]);
	assert.equal(result[0], 6, "the port's fallback");
	assert.equal(result[1], 6);
	assert.equal(
		lines.filter((l) => l.includes("attackRoundSize")).length,
		1,
		"reported once, not per read",
	);

	// `core->Time.attack_round_size` is the same number through the Time struct.
	const viaTime = new Actor({ getTime: () => ({ attack_round_size: 100 }) });
	assert.equal(viaTime.attackRoundSize(), 100);
});

test("WMT52-2: an unsized Distances table answers -1, never undefined (WorldMap.cpp:483–490)", () => {
	const wm = new WorldMap({});
	wm.area_entries = [{ AreaName: "AR0600" }];
	wm.Distances = [];
	assert.equal(wm.getDistance("AR0600"), -1, "no NaN arithmetic downstream");

	wm.Distances = [8];
	assert.equal(wm.getDistance("AR0600"), 8);
	assert.equal(wm.getDistance("AR9999"), -1, "an unknown area is -1 either way");
});

test("WMT52-3: the CT_GO_CLOSER side effects happen even with no eligible actor (Map.cpp:266–278)", () => {
	const calls = { autosave: 0, commands: 0 };
	const map = Object.create(AreaMap.prototype);
	map.getScriptRef = () => "AR1000";
	map.services = {
		getWorldMap: () => ({ findNearestEntry: () => ({ AreaName: "AR2000" }) }),
		autosaveTravel: () => calls.autosave++,
		scriptRuntime: {},
	};
	const elsewhere = { getCurrentArea: () => ({ id: "other" }), isSelected: () => true };
	const game = {
		pcs: [elsewhere],
		npcs: [],
		services: map.services,
		getMap: () => ({
			isNoSave: () => false,
			resolveEntrance: () => ({ pos: { x: 1, y: 2 }, face: 0 }),
		}),
	};
	const actor = { movementCommand: () => calls.commands++ };

	const { lines, result } = captureLogs(() =>
		map.moveToNewArea("AR2000", "", 0, CT.GO_CLOSER, actor, game),
	);
	assert.equal(result, false, "nothing was dispatched");
	assert.equal(game.worldMapArea, "AR2000", "the world-map position still moved");
	assert.equal(calls.autosave, 1, "and the autosave still ran");
	assert.equal(calls.commands, 0);
	assert.ok(
		lines.some((l) => l.includes("No eligible actors")),
		"the refusal is reported at the end of the walk, not instead of it",
	);
});

test("USE52-3: the item-services bag carries the opcode table, like the equipping and spell paths (Item.cpp:79–82)", () => {
	// `EffectQueue::OverrideTarget` reads a process-wide table upstream, so *every* caller has it.
	// The EquipItem path (`Inventory.js`) and the spell path (`Scriptable.js`) already pass the
	// seam; the item-use path did not, so an `EFFECT_PRESET_TARGET` effect stayed SELF. The bag is
	// built inline in `bootEngine`, so this guards the wiring itself: a refactor that drops the name
	// turns this red before the target override silently stops running again.
	const boot = readFileSync(join(SRC, "boot.js"), "utf8");
	const bag = boot.match(/itemServices:\s*\{[\s\S]*?\n\t\t\},/);
	assert.ok(bag, "the itemServices literal is still in boot.js");
	assert.match(bag[0], /opcodeFlags:\s*\(op\)\s*=>\s*registry\.getOpcodeFlags\(op\)/);
});
