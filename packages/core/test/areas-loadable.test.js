// Area picker census (audit P10): keyAreaNames is the KEY-membership census,
// loadableAreas is the byte-resolvable floor census. Proven here with the
// GPL demo's AR0100 fixture through a stub scheduler — no real disc needed;
// the full-disc numbers are pinned in areas-loadable-real-disc.test.js.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { TYPE_BY_EXT } from "../../engine/src/core/Resources/resource-types.js";
import { keyAreaNames, loadableAreas } from "../../engine/src/core/Video/AreaCensus.js";

const fixture = (name) =>
	readFileSync(new URL(`./fixtures/gemrb-demo/override/${name}`, import.meta.url));

// KEY membership: two ARE entries (one duplicated) + a non-ARE entry.
const key = {
	resources: new Map([
		["1", { type: TYPE_BY_EXT.are, resRef: "AR0100" }],
		["2", { type: TYPE_BY_EXT.are, resRef: "ARBADWED" }],
		["3", { type: TYPE_BY_EXT.are, resRef: "AR0100" }], // duplicate TOC row
		["4", { type: TYPE_BY_EXT.wed, resRef: "AR0100" }], // not an area
	]),
};

// Stub scheduler: AR0100's floor chain resolves from the fixture; ARBADWED
// has ARE bytes (the fixture with its WED ref patched to point at itself)
// but no WED — the audit's AR0700 case = missing archive.
const badAre = new Uint8Array(fixture("ar0100.are"));
badAre.set([0x41, 0x52, 0x42, 0x41, 0x44, 0x57, 0x45, 0x44], 0x8); // wedResRef at 0x08
const scheduler = {
	async getBytes(name, type) {
		if (name === "AR0100" && type === TYPE_BY_EXT.are) return fixture("ar0100.are");
		if (name === "AR0100" && type === TYPE_BY_EXT.wed) return fixture("AR0100.WED");
		if (name === "AR0100" && type === TYPE_BY_EXT.tis) return fixture("ar0100.tis");
		if (name === "ARBADWED" && type === TYPE_BY_EXT.are) return badAre;
		return null;
	},
};

test("keyAreaNames: membership census, sorted and de-duplicated", () => {
	assert.deepEqual(keyAreaNames(key), ["AR0100", "ARBADWED"]);
});

test("loadableAreas: only floors whose resource chain resolves to bytes", async () => {
	const logs = [];
	const logger = { message: (cat, msg, ...args) => logs.push([cat, msg, ...args]) };
	const loadable = await loadableAreas({ scheduler, key, logger });

	// AR0100: ARE→WED→overlay-0 tileset TIS all resolve (fixture bytes).
	// ARBADWED: ARE present, WED bytes missing → missing archive, filtered.
	assert.deepEqual(loadable, ["AR0100"]);

	assert.equal(logs.length, 1);
	const [cat, msg, ...counts] = logs[0];
	assert.equal(cat, "ARE");
	let i = 0;
	const filled = msg.replaceAll("{}", () => counts[i++]);
	assert.match(filled, /1 loadable of 2 KEY-named areas \(1 without resolvable floor bytes/);
	assert.deepEqual(counts, [1, 2, 1, 0]);
});
