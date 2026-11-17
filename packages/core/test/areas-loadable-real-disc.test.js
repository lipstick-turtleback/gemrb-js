// Area picker census on the real BG2 demo (audit P10 acceptance): the KEY
// declares 358 ARE resources, but only 8 floors are byte-resolvable in this
// trimmed install (the six Waukeen's Promenade areas + one cave; every other
// area's floor WED/TIS lives in a BIF the demo lacks). The picker must show
// exactly these 8, and each one must actually load its floor.
//
//   GRB_TEST_DATA=1 npm test
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url);
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

const LOADABLE = ["AR0601", "AR0602", "AR0603", "AR0604", "AR0605", "AR0606", "AR0607", "AR0714"];

test("BG2 demo: picker census — KEY declares 358 areas, 8 floors resolve", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { keyAreaNames, loadableAreas, composeAreaView } = await import("../src/index.js");
	const { createGameSources } = await import("@grb/engine");

	const { scheduler, key } = await createGameSources(
		new NodeFilesystem(GAME.pathname),
		{
			gamePath: GAME.pathname,
		},
		{ compression: nodeCompression },
	);

	const declared = keyAreaNames(key);
	assert.equal(declared.length, 358, "KEY-named ARE census drifted");

	const logs = [];
	const logger = { message: (cat, msg, ...args) => logs.push([cat, msg, ...args]) };
	const loadable = await loadableAreas({ scheduler, key, logger });

	// The acceptance line: advertised == loadable, misses reported.
	assert.deepEqual(loadable, LOADABLE);
	assert.ok(loadable.length < declared.length / 40, "picker must dramatically shrink the list");
	assert.equal(logs.length, 1);
	assert.deepEqual(logs[0].slice(2), [8, 358, 350, 0]); // loadable, declared, missing-archive, runtime-gap

	// Acceptance also demands proof the advertised areas load their floor.
	for (const name of loadable) {
		const view = await composeAreaView({ scheduler, name, logger });
		assert.ok(view.canvas?.width > 0 && view.canvas?.height > 0, `${name} floor empty`);
	}
	// And that a famously declared-but-absent floor stays out (audit example).
	assert.ok(!loadable.includes("AR0700"));
});
