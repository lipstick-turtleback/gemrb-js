// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { insidePort, PORT_ROOTS, portFile, portFiles } from "./port-roots.mjs";

test("a module of the port is found in whichever package has it", () => {
	assert.equal(portFile("core/Map.js"), "packages/engine/src/core/Map.js");
	assert.equal(portFile("core/RNG.js"), "packages/formats/src/core/RNG.js");
	assert.equal(portFile("core/NotThere.js"), "packages/engine/src/core/NotThere.js");
	assert.equal(insidePort("packages/formats/src/core/RNG.js"), "core/RNG.js");
	assert.equal(insidePort("apps/game/main.js"), "apps/game/main.js");
});

test("no path of upstream has a module in both packages", () => {
	const files = portFiles();
	for (const folder of PORT_ROOTS) assert.ok(files.some((file) => file.startsWith(folder)));
	const inside = files.map(insidePort).filter((path) => path !== "index.js");
	const twice = inside.filter((path, at) => inside.indexOf(path) !== at);
	assert.deepEqual(twice, []);
});
