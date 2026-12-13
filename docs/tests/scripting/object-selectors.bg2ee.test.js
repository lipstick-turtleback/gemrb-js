// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { objectLinks } from "../../../packages/engine/src/core/GameScript/ScriptLinks.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { initializeIEScript, Table } from "../../../packages/engine/src/index.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;
test("stock OBJECT.IDS binds the documented slots and retains both spellings of eighth", {
	skip,
}, async () => {
	const decode = new TextDecoder();
	const records = [];
	for await (const file of indexedBG2EE(
		(e) => e.type === 0x3f0 && e.resRef.toLowerCase() === "object",
	))
		records.push(parseIds(decode.decode(file.bytes)));
	assert.equal(records.length, 1);
	const [symbols] = records;
	assert.equal(symbols.entries.length, 117);
	assert.equal(new Set(symbols.entries.map((e) => e.value)).size, 115);
	for (const [id, suffix] of [
		[57, "nearestenemyoftype"],
		[67, "nearestmygroupoftype"],
	]) {
		assert.deepEqual(
			symbols.entries.filter((e) => e.value === id).map((e) => e.symbol),
			[`eigth${suffix}`, `eighth${suffix}`],
		);
	}
	const blank = parseIds("IDS V1.0\n");
	const { matching } = initializeIEScript({
		loadSymbol: (name) =>
			name === "object" ? symbols : ["action", "trigger", "instant"].includes(name) ? blank : null,
		loadTable: () => new Table(UNHARDCODED_BG2EE["script.2da"]),
	});
	const links = new Map(objectLinks);
	for (const [slot, name] of [
		[1, "myself"],
		[12, "nearestenemyof"],
		[18, "lastseenby"],
		[76, "nearestdoor"],
		[95, "nearestallyof"],
		[105, "farthestenemyof"],
		[106, "secondfarthestenemyof"],
	]) {
		assert.equal(symbols.symbolOf(slot), name);
		assert.equal(typeof matching.objects[slot], "function");
		assert.equal(matching.objects[slot], links.get(name));
	}
});

test("stock indexed BCS operand depth histogram, names and identifiers", { skip }, async () => {
	const depth = [0, 0, 0, 0, 0, 0];
	let files = 0,
		seen = 0,
		enemy = 0,
		named = 0,
		qualified = 0;
	for await (const { bytes, name } of indexedBG2EE((e) => e.type === 0x3ef)) {
		files++;
		for (const line of Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
			.toString("latin1")
			.split(/\r?\n/)) {
			if (!line.endsWith('"OB')) continue;
			const fields = line.slice(0, line.indexOf('"')).trim().split(/\s+/).map(Number);
			if (fields.length !== 12 || !fields.every(Number.isInteger)) assert.fail(name);
			const filters = fields.slice(7).filter(Boolean);
			depth[filters.length]++;
			if (filters.length === 2 && filters[0] === 1) {
				if (filters[1] === 18) seen++;
				if (filters[1] === 12) enemy++;
			}
			const hasName = !line.endsWith('""OB');
			const hasIDS = fields.slice(0, 7).some(Boolean);
			if (hasName) named++;
			if (hasIDS) qualified++;
			if (hasName && hasIDS) assert.fail(name);
		}
	}
	assert.deepEqual(
		{ files, depth, seen, enemy, named, qualified },
		{
			files: 4358,
			depth: [334056, 61505, 71509, 314, 0, 0],
			seen: 54506,
			enemy: 9268,
			named: 13284,
			qualified: 16592,
		},
	);
});
