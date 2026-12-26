// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createPlaces } from "../src/places.js";

/** An engine whose files are not there: every place fails, after it was asked for. */
function withoutFiles() {
	const reads = [];
	const eng = {
		game: { services: {}, isDay: () => true },
		scheduler: {
			getBytes: async (name) => {
				reads.push(name);
				throw new Error("not found");
			},
		},
		cache: {},
		gameData: { loadTable: () => null },
	};
	const failed = [];
	const places = createPlaces(eng, {
		compression: {},
		failed: (area, error) => failed.push([area, error instanceof Error]),
	});
	return { eng, places, reads, failed };
}
const settled = () => new Promise(setImmediate);

test("a place that cannot be read is reported once, however often a script asks", async () => {
	const { eng, places, failed } = withoutFiles();
	const ask = eng.game.services.prepareScriptTravel;
	assert.equal(ask("ar0300"), "pending");
	assert.equal(places.loading, true);
	assert.equal(ask("AR0300"), "pending", "the same reading");
	await settled();
	await settled();
	assert.equal(places.loading, false);
	assert.equal(ask("AR0300"), "failed");
	assert.deepEqual(failed, [["AR0300", true]]);
});

test("the world map gets the end of the reading, and an answer at once after that", async () => {
	const { eng } = withoutFiles();
	const travel = eng.game.services.prepareArea;
	await assert.rejects(travel("AR0700"));
	assert.equal(travel("AR0700"), false);
});
