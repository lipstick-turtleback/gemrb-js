// r1754 (wave-14 batch B6) — pins for the "stale cite / deviation record" rows, where the
// remaining law is behavioural and must not be lost when the comment is corrected:
//
//   S2-11  the short-read tail of a small SliceStream is a *documented deviation*: upstream
//          malloc()s `size` bytes and leaves the unread tail uninitialized (SlicedStream.cpp:86–95),
//          the port zero-fills it and logs. Both halves are pinned — a silent short read or a
//          garbage tail would each break a caller.
//   S3-07  FindPath reuses one generation-stamped searchState "so a search allocates nothing"
//          (PathFinder.cpp:100–131, :347–366): no per-call arrays, no clearing, a gen bump.
//   S4-06  the three opcode plugins register *every* active EffectDesc row (census in
//          docs/engine/archive/audits/audit-parity-wave14-2026-12-05/04-rules-effects-items.md §4.1), which is
//          what the corrected headers now claim. A dropped registration makes an opcode
//          unreachable, so the table size is the law.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { sliceStream } from "@gemrb-js/formats/core/Streams/SlicedStream.js";
import { findPath, getSearchState } from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { Point, SEARCHMAP_TILE_DIAGONAL, SearchmapPoint, Size } from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

const { IMPASSABLE, PASSABLE, SIDEWALL } = F;
const TILE_W = 16;
const TILE_H = 12;

function capture(fn) {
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

// --- S2-11 ------------------------------------------------------------------------------

test("r1754 S2-11: a short SliceStream returns a full-size zero-filled body and logs", () => {
	// 8 real bytes, 32 requested: MemoryStream::Read fails the whole read, so upstream hands back
	// malloc'd-but-unfilled bytes (SlicedStream.cpp:86–95). The port zero-fills and logs.
	const parent = new MemoryStream("tiny", new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
	const { lines, result } = capture(() => sliceStream(parent, 0, 32));
	assert.equal(result.size, 32, "MemoryStream still claims the requested size, like upstream");
	const body = result.read(32);
	assert.equal(body.length, 32);
	assert.deepEqual(
		Array.from(body),
		new Array(32).fill(0),
		"the unread tail is deterministically zero-filled (documented deviation)",
	);
	assert.ok(
		lines.some((l) => l.includes("SliceStream") && l.includes("are not available")),
		`rule 12: the short read must be logged — ${lines.join(" | ")}`,
	);
});

test("r1754 S2-11: a SliceStream that fits keeps the parent's bytes (no zero-fill path)", () => {
	const parent = new MemoryStream("ok", new Uint8Array([9, 8, 7, 6, 5, 4]));
	const { lines, result } = capture(() => sliceStream(parent, 1, 3));
	const body = result.read(3);
	assert.deepEqual(Array.from(body), [8, 7, 6]);
	assert.deepEqual(lines, [], "a complete read must stay silent");
});

// --- S3-07 ------------------------------------------------------------------------------

function glyphFlags(c) {
	switch (c) {
		case ".":
			return PASSABLE;
		default:
			return IMPASSABLE;
	}
}

/** A TileProps-shaped read-only stub over an ASCII drawing (SearchMapBuilder.h glyphs). */
function drawn(rows) {
	const w = Math.max(...rows.map((r) => r.length));
	const grid = rows.map((r) =>
		r
			.padEnd(w, "#")
			.split("")
			.map((c) => (c === "#" ? SIDEWALL : glyphFlags(c))),
	);
	return {
		rows,
		width: w,
		height: rows.length,
		size: new Size(w, grid.length),
		querySearchMap(p) {
			if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= grid.length) return SIDEWALL;
			return grid[p.y][p.x];
		},
	};
}

function pixelOf(rows, glyph) {
	for (let y = 0; y < rows.length; y++) {
		const x = rows[y].indexOf(glyph);
		if (x >= 0) return new Point(x * TILE_W + TILE_W / 2, y * TILE_H + TILE_H / 2);
	}
	throw new Error(`drawn map has no ${glyph}`);
}

test("r1754 S3-07: FindPath reuses one generation-stamped searchState (PathFinder.cpp:347–366)", () => {
	const rows = ["S..#", "...#", "#..E", "####"];
	const props = drawn(rows);
	const noActors = new Uint8Array(props.width * props.height);
	const search = () =>
		findPath(noActors, props, pixelOf(rows, "S"), pixelOf(rows, "E"), {
			circleSize: 2,
			selfBumpable: true,
		});

	const first = search();
	assert.ok(first.length > 0, "the route must exist so the arrays are really used");
	const state = getSearchState();
	const { isClosed, parents, distFromStart, genOf, open } = state;
	const gen = state.searchGen;

	const second = search();
	assert.ok(second.length > 0);
	assert.equal(
		getSearchState(),
		state,
		"GetSearchState() (:128–132) returns the one scratch object",
	);
	assert.equal(state.isClosed, isClosed, "the closed-set array is reused, not reallocated");
	assert.equal(state.parents, parents, "the parent array is reused, not reallocated");
	assert.equal(state.distFromStart, distFromStart, "the distance array is reused, not reallocated");
	assert.equal(state.genOf, genOf, "the generation stamps are reused, not reallocated");
	assert.equal(state.open, open, "the open set is reused, not reallocated");
	assert.equal(
		state.searchGen,
		(gen + 1) >>> 0,
		"each search bumps the generation instead of clearing the arrays",
	);
});

// --- S4-06 ------------------------------------------------------------------------------

test("r1754 S4-06: every active EffectDesc row of the three opcode plugins is registered", () => {
	const tables = [
		["FXOpcodes", buildFxOpcodes(), 376] /* upstream's 375 and SEQUENCER-1 */,
		["IWDOpcodes", buildIwdOpcodes(), 113],
		["PSTOpcodes", buildPstOpcodes(), 25],
	];
	for (const [name, descs, expected] of tables) {
		assert.ok(Array.isArray(descs), `${name}: the builder returns the EffectDesc list`);
		assert.equal(
			descs.length,
			expected,
			`${name}: the wave-14 census counts ${expected} active rows (none may be dropped)`,
		);
		for (const desc of descs) {
			assert.equal(typeof desc.name, "string", `${name}: every row carries its upstream name`);
			assert.equal(
				typeof desc.fn,
				"function",
				`${name}/${desc.name}: the handler must be callable`,
			);
		}
	}
});

// Keep the diagonal constant referenced so an import-order change cannot silently drop the
// searchmap dependency this file's map stub mirrors.
assert.equal(typeof SEARCHMAP_TILE_DIAGONAL, "number");
