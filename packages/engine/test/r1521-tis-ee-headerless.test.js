// r1521 — TISImporter's EE hack for headerless tilesets.
//
// A TIS inside a BIF arrives as a bare tile array: KEY archives store the tiles without the 24-byte
// header, and TISImporter::Open's non-"TIS V1" branch is what handles it (`:44–50`). Upstream decides
// the tile kind from the game flag, not from the byte count: with HAS_EE_EFFECTS it sets
// `hasPVRData = true` and `TilesSectionLen = 0xc` ("hack!"), so the array is 12-byte {page,x,y} refs;
// otherwise it seeks back and the paletted 5120-byte stride applies. The port guessed from the length
// instead ("we have no GF flag here"); now it takes the gemrb.ini feature table and only guesses when
// no predicate is supplied, which is a marked port inference rather than upstream law.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseTis } from "@gemrb-js/formats/plugins/TISImporter/TISImporter.js";
import { GFFlags } from "../src/index.js";

const PALLETED = 5120; // one palette tile: 1024 index bytes + 4096 palette bytes
const EE = (flag) => flag === GFFlags.HAS_EE_EFFECTS;
const CLASSIC = () => false;

// 15360 bytes is both 3 palette tiles and 1280 PVR refs, so the two rules disagree — the flag, not
// the length, must decide.
const ambiguous = () => new Uint8Array(3 * PALLETED);

test("r1521: an EE game reads a headerless tileset as PVRZ references", () => {
	const tis = parseTis({ name: "AR0601", bytes: ambiguous() }, { hasFeature: EE });
	assert.ok(tis.pvr, "HAS_EE_EFFECTS ⇒ 12-byte {page,x,y} refs (TilesSectionLen = 0xc)");
	assert.equal(tis.tileCount, (3 * PALLETED) / 12);
	assert.equal(tis.headerShift, 0);
});

test("r1521: without the feature the same bytes stay paletted", () => {
	const tis = parseTis({ name: "AR0601", bytes: ambiguous() }, { hasFeature: CLASSIC });
	assert.equal(tis.pvr, null, "classic games keep the 5120-byte palette stride");
	assert.equal(tis.tileCount, 3);
});

test("r1521: no feature predicate keeps the port's length inference", () => {
	// 15360 is a whole number of palette tiles, so the guess stays paletted…
	assert.equal(parseTis({ name: "AR0601", bytes: ambiguous() }).pvr, null);
	// …while a length that cannot be palette tiles is read as PVR refs.
	const refs = new Uint8Array(12 * 5);
	const guessed = parseTis({ name: "AR0601", bytes: refs });
	assert.ok(guessed.pvr);
	assert.equal(guessed.tileCount, 5);
	// A caller can still override the whole decision (hasPVRData / pvr).
	assert.equal(parseTis({ name: "AR0601", bytes: ambiguous() }, { pvr: false }).pvr, null);
	assert.ok(
		parseTis({ name: "AR0601", bytes: ambiguous() }, { hasFeature: CLASSIC, pvr: true }).pvr,
	);
	// And too few bytes to be tiles at all still refuses, naming the file.
	assert.throws(
		() => parseTis({ name: "AR0601", bytes: new Uint8Array(4) }, { hasFeature: CLASSIC }),
		/Not a TIS file/,
	);
});
