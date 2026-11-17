// Compiled-script coverage sweep against real disc data. Skipped unless the
// (gitignored, never-committed) BG2 demo data is present and enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// The synthetic fixtures prove the tag grammar; this proves it survives the
// whole demo corpus — hundreds of original-engine scripts, zero hand-written.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url);
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";
const SAMPLE = 300;

test("every sampled compiled script parses to coherent blocks (real disc)", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources } = await import("../../engine/src/core/Resources/game-sources.js");
	const { TYPE_BY_EXT } = await import("../../engine/src/core/Resources/resource-types.js");
	const { parseBcs } = await import("../../engine/src/core/GameScript/BCS.js");

	const { scheduler, key } = await createGameSources(
		new NodeFilesystem(GAME.pathname),
		{ gamePath: GAME.pathname },
		{ compression: nodeCompression },
	);
	const refs = [...key.resources.values()]
		.filter((e) => e.type === TYPE_BY_EXT.bcs)
		.slice(0, SAMPLE);
	assert.ok(refs.length >= 100, `expected a large script corpus, got ${refs.length}`);

	let blocks = 0;
	let empties = 0;
	let triggers = 0;
	let actions = 0;
	let maxActionId = 0;
	for (const e of refs) {
		const bytes = await scheduler.getBytes(e.resRef, TYPE_BY_EXT.bcs);
		const { blocks: bs } = parseBcs({ name: e.resRef, bytes });
		if (bytes.length === 0) {
			assert.equal(bs.length, 0, `${e.resRef}: empty script must be inert`);
			empties++;
			continue;
		}
		assert.ok(bs.length > 0, `${e.resRef}: no response blocks`);
		blocks += bs.length;
		for (const b of bs) {
			for (const c of b.conditions) triggers += c.triggers.length;
			for (const r of b.responses) {
				assert.ok(r.weight <= 100, `${e.resRef}: weight ${r.weight} out of range`);
				for (const a of r.actions) {
					actions++;
					if (a.id > maxActionId) maxActionId = a.id;
					for (const o of a.objects) {
						if (o) assert.equal(o.fields.length, 13, `${e.resRef}: selector arity`);
					}
				}
			}
		}
	}
	assert.ok(triggers > 1000, `expected a rich trigger corpus, got ${triggers}`);
	assert.ok(actions > 1000, `expected a rich action corpus, got ${actions}`);
	// BG2 uses the same opcode table as GemRB's ActionNums — sanity bound.
	assert.ok(maxActionId < 400, `action id ${maxActionId} beyond the BG2 table`);
	console.log(
		`bcs sweep: ${refs.length} scripts (${empties} empty), ${blocks} blocks, ${triggers} triggers, ${actions} actions (max id ${maxActionId})`,
	);
});
