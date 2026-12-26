// SPDX-License-Identifier: GPL-2.0-or-later
// The projects of this repository: every folder with a `package.json`, and the root for all that is left. What a
// project uses is what its `package.json` says, that of its tests included.

import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SCOPE = "@gemrb-js/";
const PLACES = ["{packages,apps,tests}/*/package.json", "{gallery,training}/package.json"];
/** Folders inside a project that hold no tests of its own. */
const NOT_OURS = /(?:^|\/)(?:node_modules|dist|output|_blobs_|_refs_|_tmp_|grb-tmp)(?:\/|$)/;

/**
 * @typedef {object} Project
 * @property {string} name as others import it
 * @property {string} folder from the root, "" for the root itself
 * @property {string[]} needs the projects its own code imports
 * @property {string[]} uses these and the ones its tests import
 * @property {Record<string, string>} [exports]
 */

/** @returns {Project[]} the root is the last one */
export function readProjects(root) {
	const read = (folder) => {
		const pkg = JSON.parse(readFileSync(join(root, folder, "package.json"), "utf8"));
		const ours = (...groups) => [
			...new Set(
				groups.flatMap((group) => Object.keys(pkg[group] ?? {}).filter((n) => n.startsWith(SCOPE))),
			),
		];
		const needs = ours("dependencies", "peerDependencies");
		const uses = [...new Set([...needs, ...ours("devDependencies")])];
		return { name: pkg.name, folder, needs, uses, exports: pkg.exports };
	};
	const folders = globSync(PLACES, { cwd: root }).map((path) =>
		path.replaceAll("\\", "/").replace(/\/package\.json$/, ""),
	);
	return [...folders.sort(), ""].map(read);
}

/** The project that a file belongs to: the deepest folder around it. */
export function packageOf(projects, file) {
	const around = projects.filter(({ folder }) => folder === "" || file.startsWith(`${folder}/`));
	return around.sort((a, b) => b.folder.length - a.folder.length)[0];
}

/** The file that a name such as `@gemrb-js/engine/core/Region.js` stands for, or null. */
export function fileOfName(projects, name) {
	const owner = projects.find((project) => `${name}/`.startsWith(`${project.name}/`));
	if (!owner?.exports) return null;
	const sub = `.${name.slice(owner.name.length)}`;
	const inside = (path) => join(owner.folder, path).replaceAll("\\", "/");
	if (typeof owner.exports[sub] === "string") return inside(owner.exports[sub]);
	for (const [pattern, path] of Object.entries(owner.exports)) {
		const [head, tail] = pattern.split("*");
		if (tail !== undefined && sub.startsWith(head) && sub.endsWith(tail))
			return inside(path.replace("*", sub.slice(head.length, sub.length - tail.length)));
	}
	return null;
}

/** `start` and all that can be reached from it. */
function reach(projects, start, next) {
	const found = new Set(start);
	for (const project of found) for (const other of next(project)) found.add(other); // a set visits what is added
	return projects.filter((project) => found.has(project));
}

/** The given projects and everything that is built on them, directly or not. */
export const withUsers = (projects, start) =>
	reach(projects, start, ({ name }) => projects.filter(({ uses }) => uses.includes(name)));

/** The given projects and everything that they are built on. */
export const withUsed = (projects, start) =>
	reach(projects, start, ({ uses }) => projects.filter(({ name }) => uses.includes(name)));

/** The test files of a project, from the root. */
export function testsOf(projects, { folder }, root) {
	return globSync(folder ? `${folder}/**/*.test.js` : "*/**/*.test.js", {
		cwd: root,
		exclude: (path) => NOT_OURS.test(String(path).replaceAll("\\", "/")),
	})
		.map((path) => path.replaceAll("\\", "/"))
		.filter((path) => packageOf(projects, path).folder === folder)
		.sort();
}

/**
 * What a project sets up before each of its test files, and what the projects do that it uses:
 * the engine's fixed dice, for example.
 */
export const setupsOf = (projects, chosen, root) =>
	withUsed(projects, chosen)
		.map(({ folder }) => join(folder, "test/setup.js"))
		.filter((path) => existsSync(join(root, path)));
