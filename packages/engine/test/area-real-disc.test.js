// SPDX-License-Identifier: GPL-2.0-or-later
// Real-disc spot checks for the ARE decoder. Skipped unless the (gitignored,
// never-committed) BG2 demo data is present and explicitly enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// Strides and cross-section references on original-engine AREs are the one
// thing the synthetic fixtures cannot prove, so they get a dedicated test.

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

for (const [name, counts] of [
	["AR0601", { actors: 9, infoPoints: 6, containers: 1 }],
	["AR0500", { actors: 80, infoPoints: 45, containers: 7 }],
]) {
	test(`ARE ${name} (real disc): entities decode coherently`, { skip }, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { createGameSources } = await import("../src/core/Resources/game-sources.js");
		const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
		const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");

		const { scheduler } = await createGameSources(new NodeFilesystem(GAME), {
			gamePath: GAME,
		});
		const bytes = await scheduler.getBytes(name, TYPE_BY_EXT.are);
		const are = parseAre({ name: `${name}.ARE`, bytes });
		const ents = parseAreEntities(bytes, are);

		assert.equal(ents.actors.length, counts.actors);
		assert.equal(ents.infoPoints.length, counts.infoPoints);
		assert.equal(ents.containers.length, counts.containers);

		// Original BG2 never embeds CREs — every stub carries AF_CRE_NOT_LOADED.
		for (const actor of ents.actors) {
			assert.ok(actor.flags & 1, `actor ${actor.name} missing AF_CRE_NOT_LOADED`);
			assert.ok(actor.creResRef.length > 0 && actor.creResRef.length <= 8);
		}

		// Polygon pools: every reference must stay inside the vertex section.
		for (const ip of ents.infoPoints) {
			if (!ip.polygon) continue;
			assert.ok(ip.firstVertex + ip.vertexCount <= ents.vertices.length);
			assert.ok(ip.bbox.w > 0 && ip.bbox.h > 0, `degenerate bbox on ip ${ip.name}`);
		}
		for (const cont of ents.containers) {
			assert.ok(cont.firstIndex + cont.vertexCount <= ents.vertices.length);
			assert.ok(cont.itemIndex + cont.itemCount <= ents.items.length);
		}
		for (const ent of ents.entrances) assert.equal(ent.ignoredGarbage.length, 66);
	});
}
