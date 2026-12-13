// SPDX-License-Identifier: GPL-2.0-or-later
// Specs: persistence/save-files.md and scripting/variables.md
import assert from "node:assert/strict";
import test from "node:test";
import {
	parseAre,
	parseAreEntities,
	serializeAre,
} from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";
import {
	parseGam,
	serializeGam,
} from "../../../packages/engine/src/plugins/GAMImporter/GAMImporter.js";

test("GAM and ARE use the same 84-byte records for five boundary words", () => {
	const pairs = [0, 1, 0x7fffffff, 0x80000000, 0xffffffff].map((v, i) => [`KEY${i}`, v]);
	const gam = Buffer.from(serializeGam({ version: "GAMEV2.0", globals: new Map(pairs) }));
	const off = gam.readUInt32LE(0x38);
	assert.equal(gam.readUInt32LE(0x3c), 5);
	const entities = {
		actors: [],
		infoPoints: [],
		spawns: [],
		entrances: [],
		containers: [],
		doors: [],
		items: [],
		vertices: [],
		animations: [],
		ambients: [],
		notes: [],
		traps: [],
		tiles: [],
		songs: {},
		restHeader: null,
		variables: pairs.map(([name, value]) => ({ name, value })),
	};
	const bytes = serializeAre({ name: "AR1234", wedResRef: "WED", entities });
	const area = parseAre({ name: "AR1234", bytes });
	const expected = Buffer.alloc(420);
	for (const [i, [key, value]] of pairs.entries()) {
		expected.write(key, i * 84);
		expected.writeUInt32LE(value, i * 84 + 40);
	}
	assert.deepEqual(gam.subarray(off, off + 420), expected);
	assert.deepEqual(
		Buffer.from(bytes.subarray(area.variablesOffset, area.variablesOffset + 420)),
		expected,
	);
	assert.deepEqual([...parseGam({ name: "test", bytes: gam }).globals], pairs);
	assert.deepEqual(parseAreEntities(bytes, area).variables, entities.variables);
	assert.throws(
		() => parseGam({ name: "short", bytes: gam.subarray(0, off + 419) }),
		/global table/i,
	);
});
