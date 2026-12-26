// SPDX-License-Identifier: GPL-2.0-or-later
// What `scripts/check-borders.mjs` lets through between packages, and what it does not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowsRefused, bordersCrossed, compare, MAY_USE, named } from "./check-borders.mjs";

const PROJECTS = [
	{ name: "@gemrb-js/engine", folder: "packages/engine", needs: [] },
	{ name: "@gemrb-js/sdl", folder: "packages/sdl", needs: [] },
	{ name: "@gemrb-js/game", folder: "apps/game", needs: ["@gemrb-js/engine"] },
	{ name: "root", folder: "", needs: [] },
];
const MANIFESTS = {
	"packages/engine": { dependencies: { vorbis: "1" }, devDependencies: { "@gemrb-js/sdl": "*" } },
	"apps/game": { dependencies: { "@gemrb-js/engine": "*" } },
};
const crossed = (file, text) =>
	bordersCrossed(PROJECTS, file, text, (folder) => MANIFESTS[folder] ?? {});

test("imports are found in every form, and not in comments or quoted code", () => {
	const text = `import a from "a";\nexport * from './b.js';\nimport "c";\nawait import("d/e");
		// import f from "f";\n/* from "g" */\nconst fixture = 'import h from "h"';\nArray.from("i");`;
	assert.deepEqual(named(text), ["a", "./b.js", "c", "d/e"]);
});

test("the code of a package may import what it declares, and its tests what they declare", () => {
	assert.deepEqual(
		crossed("packages/engine/src/a.js", 'import "vorbis"; import "node:fs"; import "./b.js";'),
		[],
	);
	assert.deepEqual(crossed("packages/engine/test/a.test.js", 'import "@gemrb-js/sdl/webgl";'), []);
	assert.deepEqual(crossed("packages/engine/src/a.js", 'import "@gemrb-js/sdl/webgl";'), [
		"packages/engine/src/a.js → @gemrb-js/sdl (not declared)",
	]);
});

test("a path into another package is refused, for code also as a URL", () => {
	const url = 'new URL("../../sdl/src/x.js", import.meta.url)';
	assert.deepEqual(crossed("packages/engine/src/a.js", url), [
		"packages/engine/src/a.js → packages/sdl/src/x.js",
	]);
	assert.deepEqual(crossed("packages/engine/test/a.test.js", url), []);
	assert.deepEqual(crossed("apps/game/a.js", 'import "../../packages/sdl/src/x.js";'), [
		"apps/game/a.js → packages/sdl/src/x.js",
	]);
	assert.deepEqual(crossed("apps/game/a.js", 'import "../../scripts/x.mjs";'), []);
});

test("an arrow that the plan does not have is refused", () => {
	const projects = [{ name: "@gemrb-js/sdl", needs: ["@gemrb-js/engine"] }, ...PROJECTS.slice(2)];
	assert.deepEqual(arrowsRefused(projects), [
		"@gemrb-js/sdl → @gemrb-js/engine (the plan has no such arrow)",
	]);
});

test("the arrows of the plan make no circle", () => {
	const done = new Set();
	// each round has to finish one package at least, so this ends
	for (let left = Object.keys(MAY_USE); left.length; ) {
		const ready = left.filter((name) => MAY_USE[name].every((other) => done.has(other)));
		assert.ok(ready.length, `a circle among ${left.join(", ")}`);
		for (const name of ready) done.add(name);
		left = left.filter((name) => !done.has(name));
	}
});

test("a new crossing and one that is gone are both told apart from the known ones", () => {
	assert.deepEqual(compare(["a", "b"], ["b", "c"]), { fresh: ["a"], gone: ["c"] });
});
