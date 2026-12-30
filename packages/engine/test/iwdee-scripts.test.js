// SPDX-License-Identifier: GPL-2.0-or-later
// IWD:EE script verification (local-only, gitignored game data).
// Enable with GRB_TEST_IWDEE=1.
//
// `iwdee-zones.test.js` proves every zone of the game draws. This proves the code behind those
// maps is there: every script name any zone mentions — the area's own, every door, region, chest
// and trigger's, and each actor's six ARE slots plus five CRE slots — is read through the game's
// own ScriptRuntime, which is the same call that fills the engine's script cache at run time
// (GameScript::CacheScript, GameScript.cpp:1816–1857). A missing file is silent in GemRB until
// the moment the script would have run, so it is asked up front here.
//
// The sweep is @gemrb-js/zone-check's (it names no game); this file only says what IWD:EE must
// find. An empty script is not a failure: several games ship six-byte placeholders on purpose.

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_IWDEE === "1";
const skip = ENABLED ? false : "set GRB_TEST_IWDEE=1 to check against IWD:EE data";
const GAME = gameFolder("Icewind Dale Enhanced Edition/");

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

async function bootIwdee() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
}

/** All ARE resrefs in the mounted KEY (IE_ARE_CLASS_ID = 0x3F2 = 1010). */
function allAreaRefs(eng) {
	const refs = [];
	for (const [, entry] of eng.key?.resources ?? []) {
		if (entry.type === 0x3f2) refs.push(entry.resRef);
	}
	return [...new Set(refs)].sort();
}

test("IWD:EE: every script a zone names compiles, and an empty one is a placeholder", {
	skip,
}, async () => {
	const { auditScripts } = await import("@gemrb-js/zone-check");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const eng = await bootIwdee();
	const refs = allAreaRefs(eng);
	assert.ok(refs.length >= 170, `expected 170+ zones, got ${refs.length}`);

	const sweep = await auditScripts({ engine: eng, refs, logger: quiet });
	assert.deepEqual(
		sweep.failed.map(
			(area) => `${area.ref}: ${area.problems.map((problem) => problem.why).join("; ")}`,
		),
		[],
		"no zone may name a script that does not compile",
	);
	// Ratchets, so a resource tree that lost files cannot pass quietly: the numbers only rise.
	assert.ok(sweep.distinct >= 950, `expected 950+ different scripts, got ${sweep.distinct}`);
	assert.ok(sweep.blocks >= 10_000, `expected 10,000+ response blocks, got ${sweep.blocks}`);

	// Which scripts are empty, and why that is not a defect: the game ships them that way. A
	// placeholder is a BCS with a signature and nothing else, so anything bigger that parses to no
	// block is a file the port mis-read, and it fails here.
	assert.ok(
		sweep.empty.length > 0,
		"IWD:EE ships placeholders; none found means the sweep is not looking",
	);
	for (const stub of sweep.empty) {
		const name = stub.split(" ")[0];
		const bytes = await eng.scheduler.getBytes(name, TYPE_BY_EXT.bcs);
		assert.ok(bytes, `${name} is named by a zone but the install has no such file`);
		assert.ok(
			bytes.length <= 8,
			`${name} compiles to no block but is ${bytes.length} bytes: not a placeholder`,
		);
	}
});
