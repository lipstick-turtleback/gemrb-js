// SPDX-License-Identifier: GPL-2.0-or-later
// Which tests a change runs: the graph of projects, what git says, and the command line.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { affected, changedFiles } from "../src/affected.js";
import {
	packageOf,
	readProjects,
	setupsOf,
	testsOf,
	withUsed,
	withUsers,
} from "../src/projects.js";
import { choose, commandFor, Refusal } from "../src/run.js";

let root;
let projects;
const write = (path, text = "") => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), text);
};
const manifest = (name, dependencies = {}, devDependencies = {}) =>
	JSON.stringify({ name: `@gemrb-js/${name}`, dependencies, devDependencies });
const git = (...args) => {
	const run = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...args], {
		cwd: root,
		encoding: "utf8",
	});
	assert.equal(run.status, 0, run.stderr);
};
const names = (list) => list.map(({ name }) => name.replace("@gemrb-js/", ""));

before(() => {
	root = mkdtempSync(join(tmpdir(), "projects-"));
	write(
		"package.json",
		JSON.stringify({ name: "root", devDependencies: { "@gemrb-js/game": "*" } }),
	);
	write("packages/scale/package.json", manifest("scale"));
	write("packages/scale/src/index.js");
	write("packages/scale/test/index.test.js");
	write("packages/engine/package.json", manifest("engine", {}, { "@gemrb-js/node": "*" }));
	write("packages/engine/test/setup.js");
	write("packages/engine/test/deep/actor.test.js", "// GRB_TEST_DATA");
	write("packages/engine/node_modules/other/x.test.js");
	write("packages/node/package.json", manifest("node", { "@gemrb-js/engine": "*" }));
	write("packages/node/test/files.test.js");
	write(
		"apps/game/package.json",
		manifest("game", { "@gemrb-js/engine": "*", "@gemrb-js/scale": "*" }),
	);
	write("apps/game/main.test.js");
	write("scripts/gate.test.js");
	projects = readProjects(root);
	git("init", "-q", "-b", "main");
	git("add", ".");
	git("commit", "-qm", "first");
	git("switch", "-qc", "work");
});
after(() => rmSync(root, { recursive: true, force: true }));

test("a file belongs to the deepest project around it, and the rest to the root", () => {
	assert.equal(packageOf(projects, "packages/scale/src/index.js").folder, "packages/scale");
	assert.equal(packageOf(projects, "packages/scaleless/x.js").folder, "");
	assert.equal(packageOf(projects, "scripts/gate.test.js").folder, "");
});

test("users are found through other users, and two that need each other end", () => {
	const only = (name) => projects.filter((p) => p.name === `@gemrb-js/${name}`);
	assert.deepEqual(names(withUsers(projects, only("scale"))), ["game", "scale", "root"]);
	assert.deepEqual(names(withUsers(projects, only("node"))), ["game", "engine", "node", "root"]);
	assert.deepEqual(names(withUsed(projects, only("game"))), ["game", "engine", "node", "scale"]);
});

test("each test file belongs to one project, and none of node_modules to any", () => {
	assert.deepEqual(projects.flatMap((project) => testsOf(projects, project, root)).sort(), [
		"apps/game/main.test.js",
		"packages/engine/test/deep/actor.test.js",
		"packages/node/test/files.test.js",
		"packages/scale/test/index.test.js",
		"scripts/gate.test.js",
	]);
});

test("the setup of a project runs for its users as well, and for nobody else", () => {
	const setups = (name) =>
		setupsOf(
			projects,
			projects.filter((p) => p.folder === name),
			root,
		);
	assert.deepEqual(setups("packages/node"), [join("packages/engine", "test/setup.js")]);
	assert.deepEqual(setups("packages/scale"), []);
});

test("a change of one package runs it and its users, and the lock file runs everything", () => {
	const one = affected(projects, ["packages/scale/src/index.js"]);
	assert.deepEqual(names(one.chosen), ["game", "scale", "root"]);
	assert.deepEqual(names(one.skipped), ["engine", "node"]);
	assert.deepEqual(names(affected(projects, ["packages/scale/README.md"], { only: true }).chosen), [
		"scale",
	]);
	const all = affected(projects, ["packages/scale/src/index.js", "package-lock.json"]);
	assert.equal(all.skipped.length, 0);
	assert.equal(all.why, "package-lock.json");
});

test("committed, uncommitted, new and moved files all count as changed", () => {
	write("packages/scale/src/index.js", "export const a = 1;");
	git("mv", "scripts/gate.test.js", "packages/scale/test/gate.test.js");
	git("commit", "-qam", "second");
	write("packages/node/test/files.test.js", "// not committed");
	write("apps/game/new.js");
	assert.deepEqual(changedFiles(root, "main"), [
		"apps/game/new.js",
		"packages/node/test/files.test.js",
		"packages/scale/src/index.js",
		"packages/scale/test/gate.test.js",
		"scripts/gate.test.js",
	]);
});

test("the command line: what runs is said, and so is what does not", () => {
	const { files, says } = choose(["--changed"], root, ["packages/scale/src/index.js"]);
	assert.deepEqual(files, [
		"apps/game/main.test.js",
		"packages/scale/test/gate.test.js",
		"packages/scale/test/index.test.js",
	]);
	assert.match(says.join("\n"), /skipped: engine, node/);
	assert.deepEqual(choose(["--changed"], root, []).files, []);
	assert.deepEqual(choose(["--project", "scale", "--only"], root).files.length, 2);
	assert.deepEqual(choose(["a.test.js"], root).files, ["a.test.js"]);
	assert.throws(() => choose(["--project", "nothing"], root), Refusal);
	assert.throws(() => choose(["--only"], root), Refusal);
});

test("every run goes through the guard, with the limits and the setups", () => {
	const command = commandFor(choose(["--project", "node"], root), root).join(" ");
	assert.match(command, /mem-guard\.js --label test --limit 4G -- /);
	assert.match(command, /--max-old-space-size=1024 --test --test-concurrency=4/);
	assert.match(command, /--import \S*env\.js --import \.\/packages\/engine\/test\/setup\.js/);
});
