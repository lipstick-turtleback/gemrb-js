// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-placement.md §"New-game placement" — `Game::InitActorPos`
// (`Game.cpp:393–429`) as the port implements it in `Game.initActorPos` (`core/Game.js:1940`).
// The oracle:
//   :403–410  `ieDword playmode` from the dictionary, `>= PMODE_COUNT` → 0 (the -1 pregenerate
//             value is unsigned, so it clamps to NORMAL)
//   :412–417  the row is `NORMAL`/`TUTORIAL`/`EXPANSION`; XPOS/YPOS/AREA/ROT are row NAMES
//   :419–423  `QueryFieldSigned(GetRowIndex(row), ip)` with `ip = InParty - 1`; `SetPos` absolute,
//             then `SetOrientation(ClampToOrientation(...))`
//   :427–429  `startare` row → AreaName, else the current area
//   :399–401  a missing `start`/`startpos` is `error()` upstream
// No shipped install carries `START.2DA` (measured in the sibling census test), so this law only
// runs on a hand-built table — which is exactly what the fixtures below are.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	setConsoleSink,
	setConsoleWindowLogLevel,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Table } from "../../../packages/engine/src/core/Table.js";

const START = `2DA V1.0
*
XPOS YPOS AREA ROT
NORMAL XN YN A_NORMAL RN
TUTORIAL XT YT A_TUT RN
EXPANSION XE YE A_EXP *`;

const STARTPOS = `2DA V1.0
*
1 2
XN 3741 3585
YN 2801 2917
RN 3 20
XT 607 607
YT 660 607
XE 1300 1300
YE 1840 1840`;

const STARTARE = `2DA V1.0
*
VALUE
A_NORMAL AR0602
A_TUT AR0015
A_EXP AR4000`;

/** A Game whose table loader serves only the three campaign-start tables. */
function game(tables, playmode = 0) {
	const loadTable = (name) => {
		const t = tables[name.toLowerCase()];
		return t ? new Table(t, name) : null;
	};
	const g = new Game({
		gameData: { loadTable },
		getDictionary: (n, d) => (n === "PlayMode" ? playmode : d),
	});
	g.currentArea = "AR9999";
	return g;
}

function pc(slot = 1) {
	const a = new Actor();
	a.InParty = slot;
	a.setPos({ x: 7, y: 7 });
	return a;
}

const TABLES = { start: START, startpos: STARTPOS, startare: STARTARE };

test("the party slot is the STARTPOS column and the AREA cell is a STARTARE row (Game.cpp:419–429)", () => {
	const g = game(TABLES);
	const a = pc(1);
	g.initActorPos(a);
	assert.deepEqual([a.Pos.x, a.Pos.y], [3741, 2801], "slot 1 → column 1 (ip = InParty - 1)");
	assert.equal(a.AreaName, "AR0602");
	assert.deepEqual([a.HomeLocation.x, a.HomeLocation.y], [3741, 2801], "HomeLocation = Pos (:422)");

	const second = pc(2);
	g.initActorPos(second);
	assert.deepEqual([second.Pos.x, second.Pos.y], [3585, 2917], "slot 2 → column 2");
});

test("play mode picks the row, and an out-of-range mode falls back to NORMAL (Game.cpp:402–413)", () => {
	const tutorial = pc();
	game(TABLES, 1).initActorPos(tutorial);
	assert.deepEqual([tutorial.Pos.x, tutorial.Pos.y], [607, 660]);
	assert.equal(tutorial.AreaName, "AR0015");

	const expansion = pc();
	game(TABLES, 2).initActorPos(expansion);
	assert.deepEqual([expansion.Pos.x, expansion.Pos.y], [1300, 1840]);

	// 3 and 0xffffffff (the -1 a pregenerate can leave behind) are both >= PMODE_COUNT → NORMAL
	for (const mode of [3, 0xffffffff]) {
		const fallback = pc();
		game(TABLES, mode).initActorPos(fallback);
		assert.deepEqual([fallback.Pos.x, fallback.Pos.y], [3741, 2801], `mode ${mode} → NORMAL`);
	}
});

test("orientation comes from the ROT row and is clamped; a `*` cell reads as 0 (Game.cpp:423)", () => {
	const a = pc(1);
	game(TABLES).initActorPos(a);
	assert.equal(a.Orientation, 3, "RN column 1 = 3");

	const clamped = pc(2);
	game(TABLES).initActorPos(clamped);
	assert.equal(clamped.Orientation, 4, "20 & 15 — ClampToOrientation");

	// EXPANSION's ROT cell is `*`: GetRowIndex("*") is -1, QueryFieldSigned returns the default 0
	const star = pc();
	game(TABLES, 2).initActorPos(star);
	assert.equal(star.Orientation, 0);
});

test("no STARTARE leaves the current area in place (Game.cpp:427–429)", () => {
	const { startare, ...without } = TABLES;
	const g = game(without);
	const a = pc();
	g.initActorPos(a);
	assert.deepEqual([a.Pos.x, a.Pos.y], [3741, 2801], "the position half still runs");
	assert.equal(a.AreaName, "AR9999", "the current area, not a STARTARE row");
});

test("a missing START leaves the actor untouched and logs the missing-data error (Game.cpp:399–401)", () => {
	const lines = [];
	setConsoleWindowLogLevel(LogLevel.ERROR);
	setConsoleSink((msg) => lines.push(msg));
	try {
		const g = game({ startare: STARTARE });
		const a = pc();
		a.setPos({ x: 7, y: 7 });
		g.initActorPos(a);
		assert.deepEqual([a.Pos.x, a.Pos.y], [7, 7], "no position write");
		assert.equal(a.AreaName, "", "no area write");
	} finally {
		setConsoleSink(null);
	}
	assert.ok(
		lines.some((l) => String(l.message ?? l).includes("Game is missing character start data.")),
		`the port logs the oracle's error(); got ${JSON.stringify(lines)}`,
	);
});
