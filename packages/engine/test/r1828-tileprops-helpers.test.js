// SPDX-License-Identifier: GPL-2.0-or-later
// r1828 (plan §7.1 step 2): QueryMaterial (TileProps.cpp:97–100) and the private RebindPropPtr
// (TileProps.h:153–155) had `verified, unit-tested` markers with no suite naming them.
//
// QueryMaterial is the MATERIAL channel read; RebindPropPtr is the "propPtr follows the owned
// storage" invariant — it must leave propPtr null when the storage is empty, or an owning copy
// would expose a zero-length buffer as if it were a map.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Size } from "@gemrb-js/formats/core/Region.js";
import { OwningTileProps, TileProperty, TileProps } from "../src/core/TileProps.js";

test("QueryMaterial reads the packed MATERIAL channel and defaults outside the prop image (TileProps.cpp:97–100)", () => {
	const props = OwningTileProps.makeEmpty(new Size(4, 4));
	props.setTileProp(new Point(1, 2), TileProperty.MATERIAL, 7);
	assert.equal(props.queryMaterial(new Point(1, 2)), 7);
	assert.equal(props.queryMaterial(new Point(2, 2)), 0, "an unpacked neighbour has material 0");
	assert.equal(
		props.queryMaterial(new Point(9, 9)),
		TileProps.defaultMaterial,
		"out of bounds answers the default, not a wrapped pixel",
	);

	const noImage = new TileProps({ width: 4, height: 4 });
	assert.equal(noImage.getPropPtr(), null);
	assert.equal(noImage.queryMaterial(new Point(0, 0)), TileProps.defaultMaterial);
});

test("RebindPropPtr points propPtr at the owned storage, or null when it is empty (TileProps.h:153–155)", () => {
	const valid = OwningTileProps.makeEmpty(new Size(3, 2));
	assert.equal(valid.getPropPtr(), valid.ownedProps, "a non-empty copy points at its own buffer");
	assert.equal(valid.getPropPtr().length, 6, "the buffer is width × height");

	const invalid = OwningTileProps.makeEmpty(new Size());
	assert.equal(
		invalid.getPropPtr(),
		null,
		"an empty storage leaves propPtr null, not a 0-length view",
	);

	// CopyFrom takes pixels, not the source's buffer: mutating the source must not leak through.
	const source = OwningTileProps.makeEmpty(new Size(2, 2));
	source.setTileProp(new Point(0, 0), TileProperty.MATERIAL, 3);
	const copy = OwningTileProps.copyFrom(source);
	source.setTileProp(new Point(0, 0), TileProperty.MATERIAL, 9);
	assert.equal(copy.queryMaterial(new Point(0, 0)), 3, "the copy owns an independent buffer");
	assert.notEqual(copy.getPropPtr(), source.getPropPtr());
});
