// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { BinaryFormatError, GEM_ERROR, UnsupportedFormatError } from "../src/core/errors.js";
import { extToType } from "../src/core/Resources/resource-types.js";
import { CachePath, cacheDirectory } from "../src/core/Streams/FileCache.js";
import {
	createSavedResourceSource,
	parseSav,
	serializeSav,
} from "../src/plugins/SAVImporter/SAVImporter.js";
import { setZLibCodec } from "../src/plugins/ZLibManager/ZLibManager.js";

const source = (bytes) => ({ name: "synthetic.sav", bytes });

test("SAV round-trips ordered zlib entries and inflates only the requested file", async () => {
	const area = new Uint8Array(4096).fill(42);
	const strings = new Uint8Array([0, 1, 2, 3]);
	const bytes = await serializeSav(
		[
			{ name: "AR0602.ARE", bytes: area },
			{ name: "default.tot", bytes: strings },
		],
		nodeCompression,
	);
	// Independently check the record framing and zlib payload.
	const view = new DataView(bytes.buffer);
	assert.equal(new TextDecoder().decode(bytes.subarray(0, 8)), "SAV V1.0");
	assert.equal(view.getUint32(8, true), 11);
	assert.equal(new TextDecoder().decode(bytes.subarray(12, 23)), "AR0602.ARE\0");
	assert.equal(view.getUint32(23, true), area.length);
	assert.deepEqual(
		inflateSync(bytes.subarray(31, 31 + view.getUint32(27, true))),
		Buffer.from(area),
	);

	const archive = parseSav(source(bytes));
	assert.deepEqual(archive.names, ["ar0602.are", "default.tot"]);
	let inflates = 0;
	const compression = {
		inflate: (data) => {
			inflates++;
			return nodeCompression.inflate(data);
		},
	};
	assert.equal(await archive.getBytes("ar0601.are", compression), null);
	assert.equal(inflates, 0);
	assert.deepEqual(await archive.getBytes("DEFAULT.TOT", compression), strings);
	assert.equal(inflates, 1);
	assert.deepEqual(await archive.getBytes("ar0602.are", compression), area);
	assert.equal(inflates, 2);
});

test("Saved resource lookup lazily exposes only ARE, STO and WMP cache entries", async () => {
	const files = ["AR0602.ARE", "STORE.STO", "WORLDMAP.WMP", "CHAR.CRE"];
	const bytes = await serializeSav(
		files.map((name, index) => ({ name, bytes: Uint8Array.of(index) })),
		nodeCompression,
	);
	let reads = 0;
	const cache = createSavedResourceSource(parseSav(source(bytes)), {
		inflateSync(data) {
			reads++;
			return nodeCompression.inflateSync(data);
		},
	});
	assert.equal(cache.hasResource("ar0602", extToType("are")), true);
	assert.equal(cache.getResource("ar0000", extToType("are")), null);
	assert.equal(cache.getResource("char", extToType("cre")), null);
	assert.equal(reads, 0);
	for (const [index, file] of files.slice(0, 3).entries()) {
		const [ref, ext] = file.toLowerCase().split(".");
		assert.deepEqual(cache.getResource(ref, extToType(ext)).data, Uint8Array.of(index));
	}
	assert.equal(reads, 3);
});

test("SAV rejects malformed record boundaries and false decompressed lengths", async (t) => {
	const bytes = await serializeSav(
		[{ name: "ar0602.are", bytes: new Uint8Array(11) }],
		nodeCompression,
	);
	const view = new DataView(bytes.buffer);
	// A valid zlib stream can be exactly as long as the uncompressed data.
	assert.equal(view.getUint32(23, true), view.getUint32(27, true));
	assert.deepEqual(
		await parseSav(source(bytes)).getBytes("AR0602.ARE", nodeCompression),
		new Uint8Array(11),
	);
	assert.throws(() => parseSav(source(bytes.subarray(0, 8))), BinaryFormatError);
	assert.throws(() => parseSav(source(bytes.subarray(0, -1))), BinaryFormatError);
	const badSig = bytes.slice();
	badSig[0] = 0;
	assert.throws(() => parseSav(source(badSig)), UnsupportedFormatError);
	const badName = bytes.slice();
	badName[22] = 1;
	assert.throws(() => parseSav(source(badName)), BinaryFormatError);
	view.setUint32(23, 12, true);
	await assert.rejects(
		parseSav(source(bytes)).getBytes("ar0602.are", nodeCompression),
		BinaryFormatError,
	);
	setZLibCodec(nodeCompression);
	t.after(() => setZLibCodec(null));
	const archive = parseSav(source(bytes));
	const extractor = archive.createAREExtractor();
	assert.equal(extractor.extractARE("ar0602"), GEM_ERROR);
	assert.equal(cacheDirectory.has(`${CachePath}/ar0602.are`), false);
	assert.equal(
		createSavedResourceSource(archive, nodeCompression, extractor).hasResource(
			"ar0602",
			extToType("are"),
		),
		false,
	);
	await assert.rejects(
		serializeSav([{ name: "../ar0602.are", bytes }], nodeCompression),
		BinaryFormatError,
	);
	await assert.rejects(
		serializeSav(
			[
				{ name: "AR0602.are", bytes },
				{ name: "ar0602.ARE", bytes },
			],
			nodeCompression,
		),
		BinaryFormatError,
	);
});
