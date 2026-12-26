// SPDX-License-Identifier: GPL-2.0-or-later
// What `scripts/move-files.mjs` puts right when a file moves.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileOfName } from "@gemrb-js/test-kit/projects";
import { byHand, exportName, follow, planMoves, rewrite } from "./move-files.mjs";

const TRACKED = [
	"apps/game/scale.js",
	"apps/game/shaders/a.js",
	"apps/game/shaders/b.js",
	"apps/game/scale-client.js",
];
const PAIRS = [
	["apps/game/scale.js", "packages/up/src/scale.js"],
	["apps/game/shaders", "packages/filters/src/shaders"],
];
const plan = { moves: planMoves(PAIRS, TRACKED), folders: [PAIRS[1]] };

test("a folder takes its files with it, and an unknown path is refused", () => {
	assert.equal(plan.moves.get("apps/game/shaders/b.js"), "packages/filters/src/shaders/b.js");
	assert.equal(plan.moves.size, 3);
	assert.throws(() => planMoves([["apps/none", "x"]], TRACKED), /git knows no/);
});

test("imports of a moved file, and its own, lead to the same files as before", () => {
	assert.equal(
		rewrite(
			'import { a } from "./scale.js";\nawait import("./shaders/a.js");',
			"apps/game/main.js",
			plan,
		),
		'import { a } from "../../packages/up/src/scale.js";\nawait import("../../packages/filters/src/shaders/a.js");',
	);
	assert.equal(
		rewrite(
			'import a from "./shaders/a.js";\nimport b from "./main.js";',
			"apps/game/scale.js",
			plan,
		),
		'import a from "../../filters/src/shaders/a.js";\nimport b from "../../../apps/game/main.js";',
	);
	// two that move together keep their import
	assert.equal(rewrite('import "./b.js";', "apps/game/shaders/a.js", plan), 'import "./b.js";');
});

test("URLs beside a module follow, those with a name put in later too", () => {
	assert.equal(
		rewrite("new URL(`./shaders/${name}.js`, import.meta.url)", "apps/game/main.js", plan),
		"new URL(`../../packages/filters/src/shaders/${name}.js`, import.meta.url)",
	);
	assert.equal(
		rewrite('new URL("../../docs/", import.meta.url)', "apps/game/scale.js", plan),
		'new URL("../../../docs/", import.meta.url)',
	);
});

test("another package is imported by its name when it exports the file", () => {
	const projects = [
		{ name: "@gemrb-js/up", folder: "packages/up", exports: { ".": "./src/scale.js" } },
		{
			name: "@gemrb-js/filters",
			folder: "packages/filters",
			exports: { "./shaders/*": "./src/shaders/*.js" },
		},
		{ name: "root", folder: "" },
	];
	const byName = (target, file) => exportName(projects, target, file);
	assert.equal(
		rewrite('import "./scale.js";\nimport "./shaders/a.js";', "apps/game/main.js", {
			...plan,
			byName,
		}),
		'import "@gemrb-js/up";\nimport "@gemrb-js/filters/shaders/a";',
	);
	assert.equal(byName("packages/up/src/secret.js", "apps/game/main.js"), null);
	assert.equal(byName("packages/up/src/scale.js", "packages/up/test/x.js"), null);
});

test("links and whole paths in prose follow, other names that look alike stay", () => {
	assert.equal(
		rewrite(
			"[s](../apps/game/scale.js#L3) in `apps/game/scale.js:7` and apps/game/scale-client.js",
			"docs/a.md",
			plan,
		),
		"[s](../packages/up/src/scale.js#L3) in `packages/up/src/scale.js:7` and apps/game/scale-client.js",
	);
	assert.equal(
		rewrite('"node ./apps/game/scale.js"', "package.json", plan),
		'"node ./packages/up/src/scale.js"',
	);
	assert.equal(
		rewrite('"../apps/game/scale.js"', "training/x.json", plan),
		'"../apps/game/scale.js"',
	);
});

test("history keeps its words, only its links follow", () => {
	assert.equal(
		rewrite(
			"`apps/game/scale.js` is [here](../../apps/game/scale.js)",
			"docs/engine/decisions.md",
			plan,
		),
		"`apps/game/scale.js` is [here](../../packages/up/src/scale.js)",
	);
});

test("paths that a file puts together itself are named", () => {
	assert.deepEqual(byHand('a\nconst root = join(import.meta.dirname, "..");'), [
		'2: const root = join(import.meta.dirname, "..");',
	]);
});

test("a folder inside a moved folder moves with it", () => {
	const folders = [["docs/book", "packages/book"]];
	assert.equal(follow("docs/book/magic/", new Map(), folders), "packages/book/magic/");
	assert.equal(follow("docs/bookshelf/", new Map(), folders), "docs/bookshelf/");
});

test("code in a page is no link, though it can look like one", () => {
	const plan = { moves: new Map([["docs/a.md", "book/deep/a.md"]]), folders: [] };
	const text = "`list[i](x.js)` and [b](b.md)\n```\nlist[i](...)\n```\n";
	const now = "`list[i](x.js)` and [b](../../docs/b.md)\n```\nlist[i](...)\n```\n";
	assert.equal(rewrite(text, "docs/a.md", plan), now);
});

test("an import by name follows its file to another package", () => {
	const projects = [
		{ name: "@a/engine", folder: "packages/engine", exports: { "./*": "./src/*" } },
		{
			name: "@a/formats",
			folder: "packages/formats",
			exports: { ".": "./src/index.js", "./*": "./src/*" },
		},
		{ name: "root", folder: "" },
	];
	assert.equal(fileOfName(projects, "@a/engine/core/A.js"), "packages/engine/src/core/A.js");
	assert.equal(fileOfName(projects, "@a/formats"), "packages/formats/src/index.js");
	assert.equal(fileOfName(projects, "@b/engine/core/A.js"), null);
	const plan = {
		moves: new Map([["packages/engine/src/core/A.js", "packages/formats/src/core/A.js"]]),
		folders: [],
		byName: (target, file) => exportName(projects, target, file),
		named: (name) => fileOfName(projects, name),
	};
	const text = 'import { a } from "@a/engine/core/A.js";\nawait import("@a/engine/core/B.js");\n';
	assert.equal(
		rewrite(text, "apps/page.js", plan),
		'import { a } from "@a/formats/core/A.js";\nawait import("@a/engine/core/B.js");\n',
	);
	const inside = 'import { a } from "./A.js";\n';
	assert.equal(
		rewrite(inside, "packages/engine/src/core/B.js", plan),
		'import { a } from "@a/formats/core/A.js";\n',
	);
});
