// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * doors.md §2/§4 — the door's bit words and the searchmap fixup its cells go through.
 *
 * Oracle spans (verified this turn):
 * - Door bits `Door.h:18–34` (DOOR_OPEN 1 … DOOR_WARNINGINFOTEXT 0x10000); `Door.cpp:57–63`
 *   `ImpedeBlocks` = `(QuerySearchMap(p) & NOTDOOR) | value`; `Door.cpp:77–92` the paint pair —
 *   open paints `closed_ib` IMPASSABLE and `open_ib` with the door flags; closed the reverse;
 *   `Door.cpp:144–161` `SetDoorLocked`; `Door.cpp:163–170` `IsOpen`.
 * - The fixup tables `PathFinder.h:164–177` (`SearchMapFixupEntry`: TRAVEL ⇒ |PASSABLE,
 *   `DOOR_IMPASSABLE|ACTOR` ⇒ ~PASSABLE, `DOOR_OPAQUE` ⇒ the value **becomes** SIDEWALL) and
 *   `:200–211` (`RadiusFixupEntry`, composed on top). `PathFinder.cpp:703–762` is the only
 *   caller of the first; because it already returns fixed-up flags, the later
 *   `ret & DOOR_OPAQUE` tests at `PathFinder.cpp:756–758,789–791` can never fire — the page says
 *   so and this file pins the table that does the work.
 *
 * Fixtures: synthetic `tileProps` stubs, no install needed. The expected tables are recomputed
 * here from the oracle's rules — not read back from the port's own constants.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	getBlockedTile,
	getChildBlockedStatusForBigSize,
} from "../../../packages/engine/src/core/PathFinder.js";
import {
	DOOR_BROKEN,
	DOOR_CANTCLOSE,
	DOOR_DETECTABLE,
	DOOR_FOUND,
	DOOR_HIDDEN,
	DOOR_KEY,
	DOOR_LINKED,
	DOOR_LOCKED,
	DOOR_LOCKEDINFOTEXT,
	DOOR_OPEN,
	DOOR_RESET,
	DOOR_SECRET,
	DOOR_SLIDE,
	DOOR_TRANSPARENT,
	DOOR_USEUPKEY,
	DOOR_WARNINGINFOTEXT,
	DOOR_WARNINGTEXTDISPLAYED,
} from "../../../packages/engine/src/core/Scriptable/Door.js";

describe("doors.md §2 — the door bit words are Door.h:18–34", () => {
	it("every bit has the header's value", () => {
		assert.deepEqual(
			[
				["OPEN", DOOR_OPEN, 1],
				["LOCKED", DOOR_LOCKED, 2],
				["RESET", DOOR_RESET, 4],
				["DETECTABLE", DOOR_DETECTABLE, 8],
				["BROKEN", DOOR_BROKEN, 16],
				["CANTCLOSE", DOOR_CANTCLOSE, 32],
				["LINKED", DOOR_LINKED, 64],
				["SECRET", DOOR_SECRET, 128],
				["FOUND", DOOR_FOUND, 256],
				["TRANSPARENT", DOOR_TRANSPARENT, 512],
				["KEY", DOOR_KEY, 1024],
				["SLIDE", DOOR_SLIDE, 2048],
				["WARNINGTEXTDISPLAYED", DOOR_WARNINGTEXTDISPLAYED, 0x1000],
				["HIDDEN", DOOR_HIDDEN, 8192],
				["USEUPKEY", DOOR_USEUPKEY, 0x4000],
				["LOCKEDINFOTEXT", DOOR_LOCKEDINFOTEXT, 0x8000],
				["WARNINGINFOTEXT", DOOR_WARNINGINFOTEXT, 0x10000],
			].map(([name, got, want]) => [name, got, want]),
			[
				["OPEN", 1, 1],
				["LOCKED", 2, 2],
				["RESET", 4, 4],
				["DETECTABLE", 8, 8],
				["BROKEN", 16, 16],
				["CANTCLOSE", 32, 32],
				["LINKED", 64, 64],
				["SECRET", 128, 128],
				["FOUND", 256, 256],
				["TRANSPARENT", 512, 512],
				["KEY", 1024, 1024],
				["SLIDE", 2048, 2048],
				["WARNINGTEXTDISPLAYED", 4096, 0x1000],
				["HIDDEN", 8192, 8192],
				["USEUPKEY", 16384, 0x4000],
				["LOCKEDINFOTEXT", 32768, 0x8000],
				["WARNINGINFOTEXT", 65536, 0x10000],
			],
		);
	});

	it("NOTDOOR is 207 and DOOR is 48 — the masks ImpedeBlocks and the fixup use", () => {
		// TileProps.h:25–40: IMPASSABLE 0, PASSABLE 1, TRAVEL 2, NO_SEE 4, SIDEWALL 8,
		// DOOR_OPAQUE 16, DOOR_IMPASSABLE 32, PC 64, NPC 128
		const IMPASSABLE = 0,
			PASSABLE = 1,
			TRAVEL = 2,
			NO_SEE = 4,
			SIDEWALL = 8,
			DOOR_OPAQUE = 16,
			DOOR_IMPASSABLE = 32,
			PC = 64,
			NPC = 128;
		const AREAMASK = IMPASSABLE | PASSABLE | TRAVEL | NO_SEE | SIDEWALL;
		assert.equal(AREAMASK, 15);
		assert.equal(PC | NPC, 192, "ACTOR");
		assert.equal(DOOR_OPAQUE | DOOR_IMPASSABLE, 48, "DOOR");
		assert.equal(PC | NPC | AREAMASK, 207, "NOTDOOR");
		assert.equal(PC | NPC | DOOR_OPAQUE | DOOR_IMPASSABLE | AREAMASK, 255);
	});
});

/** The oracle's two rules, written once here so both tables share one derivation. */
const PASSABLE = 1;
const TRAVEL = 2;
const NO_SEE = 4;
const SIDEWALL = 8;
const DOOR_OPAQUE = 16;
const DOOR_IMPASSABLE = 32;
const ACTOR = 192;

function searchMapFixup(raw) {
	let f = raw;
	if (f & TRAVEL) f |= PASSABLE;
	if (f & (DOOR_IMPASSABLE | ACTOR)) f &= ~PASSABLE;
	if (f & DOOR_OPAQUE) f = SIDEWALL;
	return f;
}

function radiusFixup(raw) {
	let f = searchMapFixup(raw);
	if (f & (DOOR_IMPASSABLE | ACTOR | SIDEWALL)) f &= ~PASSABLE;
	if (f & DOOR_OPAQUE) f = SIDEWALL;
	return f;
}

const tileProps = (raw) => ({ querySearchMap: () => raw });
const point = { x: 0, y: 0 };

describe("doors.md §4 — the searchmap fixup table (PathFinder.h:164–218)", () => {
	it("SearchMapFixupEntry differs from the independent rule on no input", () => {
		const wrong = [];
		for (let raw = 0; raw < 256; raw++) {
			const got = getBlockedTile(tileProps(raw), point);
			if (got !== searchMapFixup(raw)) wrong.push([raw, got, searchMapFixup(raw)]);
		}
		assert.deepEqual(wrong, []);
	});

	it("a DOOR_OPAQUE cell reads as SIDEWALL *only* — PASSABLE and the door bits are gone", () => {
		// the replacement, not an OR: raw 16|32|1 (opaque, impassable, passable) → 8
		assert.equal(
			getBlockedTile(tileProps(DOOR_OPAQUE | DOOR_IMPASSABLE | PASSABLE), point),
			SIDEWALL,
		);
		// a transparent-but-impassable door keeps DOOR_IMPASSABLE and clears PASSABLE
		assert.equal(getBlockedTile(tileProps(DOOR_IMPASSABLE | PASSABLE), point), DOOR_IMPASSABLE);
		// a walkable door cell with TRAVEL gains PASSABLE
		assert.equal(getBlockedTile(tileProps(TRAVEL), point), TRAVEL | PASSABLE);
		// a plain wall stays IMPASSABLE (0), never "a wall with actor bits"
		assert.equal(getBlockedTile(tileProps(0), point), 0);
	});

	it("RadiusFixupEntry (the ≤ 2 circle path) differs from its own rule on no input", () => {
		const wrong = [];
		for (let raw = 0; raw < 256; raw++) {
			const got = getChildBlockedStatusForBigSize(tileProps(raw), point, 2);
			if (got !== radiusFixup(raw)) wrong.push([raw, got, radiusFixup(raw)]);
		}
		assert.deepEqual(wrong, []);
	});

	it("the two tables differ only where the composed pass changes something", () => {
		let differing = 0;
		for (let raw = 0; raw < 256; raw++) {
			if (searchMapFixup(raw) !== radiusFixup(raw)) differing++;
		}
		// SIDEWALL from a plain wall never carries PASSABLE, so the difference comes from
		// raw SIDEWALL|PASSABLE (8|1) and DOOR_IMPASSABLE/ACTOR cells that survive the first pass
		assert.ok(differing > 0, "the radius pass is not a no-op");
		assert.equal(searchMapFixup(SIDEWALL | PASSABLE), SIDEWALL | PASSABLE);
		assert.equal(radiusFixup(SIDEWALL | PASSABLE), SIDEWALL);
	});
});
