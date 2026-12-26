// SPDX-License-Identifier: GPL-2.0-or-later
// The borders between the packages (docs/engine/plans/package-split-plan.md). It refuses
//
//   - an import of a package that the importing one does not declare in its `package.json`;
//   - a relative path that leads into another package: packages meet by name;
//   - an arrow that is not in MAY_USE, and with it every circle;
//
// What was wrong when this gate came is in `check-borders.known.json`. That list may only shrink: a new line has no
// place there, and one that is no longer true has to go (`--shrink` takes those out).
//
// Usage: node --max-old-space-size=1024 scripts/check-borders.mjs [--shrink] [--list]

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { packageOf, readProjects } from "@gemrb-js/test-kit/projects";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const KNOWN = new URL("./check-borders.known.json", import.meta.url);

/**
 * What the code of each package may import of ours. Its tests may use more, as long as `devDependencies` says so.
 * A project that is not named here is on top of all: nobody imports it, so it may use any other.
 * @type {Record<string, string[]>}
 */
export const MAY_USE = {
	engine: [],
	"finer-pictures": ["engine", "sdl", "shadow-finder", "upscalers"],
	host: ["engine", "sdl"],
	"platform-node": ["engine"],
	"platform-web": ["engine"],
	scenarios: ["engine", "platform-node", "test-kit"],
	"screen-filters": [],
	"shadow-finder": ["upscalers"],
	sdl: [],
	upscalers: [],
	"test-kit": [],
};

const CODE = /\.(?:m?js|jsx)$/;
const TEST = /(?:^|\/)tests?\/|\.test\.js$/;
const IMPORT = /(?:^|[^\w$.])(?:from\s*|import\s*\(\s*|import\s+)(["'])([^"'\n]+)\1/g;
const URL_PATH = /new URL\(\s*(["'`])(\.\.?\/[^"'`$]*)/g;

/** The code without its comments, and without strings that hold a quotation themselves: those are code for a test. */
export const withoutComments = (text) =>
	text.replace(
		/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\/\*[\s\S]*?\*\/|(?<![:\\])\/\/[^\n]*/g,
		(_, string) => (!string ? " " : /["'`]/.test(string.slice(1, -1)) ? '""' : string),
	);

/** Every module that a source text names, and, on request, every path beside it that it opens. */
export function named(text, { urls = false } = {}) {
	const code = withoutComments(text);
	const found = [...code.matchAll(IMPORT)].map((match) => match[2]);
	if (urls) found.push(...[...code.matchAll(URL_PATH)].map((match) => match[2]));
	return [...new Set(found)];
}

const short = (name) => name.replace("@gemrb-js/", "");
const PACKAGE = /^(?:@[a-z0-9-]+\/)?[a-z0-9][\w.-]*(?:\/|$)/;
const packageName = (path) => path.split("/", path.startsWith("@") ? 2 : 1).join("/");

/**
 * What is wrong with one file.
 * @param {import("@gemrb-js/test-kit/projects").Project[]} projects
 * @param {string} file
 * @param {string} text
 * @param {(folder: string) => object} manifest the `package.json` of a folder
 * @returns {string[]} such as "a/b.js → c/d.js"
 */
export function bordersCrossed(projects, file, text, manifest) {
	const own = packageOf(projects, file);
	const { dependencies, peerDependencies, devDependencies } = manifest(own.folder);
	const inTests = TEST.test(file) || !(short(own.name) in MAY_USE);
	const declared = { ...dependencies, ...peerDependencies, ...(inTests ? devDependencies : null) };
	const wrong = [];
	for (const path of named(text, { urls: !inTests })) {
		if (path.startsWith(".")) {
			const target = posix.join(posix.dirname(file), path);
			const other = packageOf(projects, target);
			if (other !== own && other.folder) wrong.push(`${file} → ${target}`);
		} else if (PACKAGE.test(path) && !isBuiltin(path)) {
			const name = packageName(path);
			if (name !== own.name && !declared[name]) wrong.push(`${file} → ${name} (not declared)`);
		}
	}
	return wrong;
}

/** The arrows between packages that MAY_USE does not have. */
export const arrowsRefused = (projects, mayUse = MAY_USE) =>
	projects.flatMap(({ name, needs }) =>
		needs
			.filter((other) => mayUse[short(name)] && !mayUse[short(name)].includes(short(other)))
			.map((other) => `${name} → ${other} (the plan has no such arrow)`),
	);

/** Compares what is wrong with what is known to be. */
export const compare = (wrong, known) => ({
	fresh: wrong.filter((line) => !known.includes(line)),
	gone: known.filter((line) => !wrong.includes(line)),
});

function main(argv) {
	const projects = readProjects(ROOT);
	const manifests = new Map();
	const manifest = (folder) => {
		if (!manifests.has(folder))
			manifests.set(
				folder,
				JSON.parse(readFileSync(posix.join(ROOT, folder, "package.json"), "utf8")),
			);
		return manifests.get(folder);
	};
	const files = execFileSync(
		"git",
		["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"],
		{
			cwd: ROOT,
			encoding: "utf8",
			maxBuffer: 2 ** 28,
		},
	)
		.split("\0")
		.filter((file) => CODE.test(file));
	const wrong = arrowsRefused(projects);
	for (const file of files) {
		let text;
		try {
			text = readFileSync(posix.join(ROOT, file), "utf8");
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
			console.log(`check-borders: ${file} is gone, but git still lists it`);
			continue;
		}
		wrong.push(...bordersCrossed(projects, file, text, manifest));
	}
	wrong.sort();
	if (argv.includes("--list")) for (const line of wrong) console.log(line);
	const known = JSON.parse(readFileSync(KNOWN, "utf8"));
	const { fresh, gone } = compare(wrong, known);
	if (argv.includes("--shrink"))
		writeFileSync(
			KNOWN,
			`${JSON.stringify(
				known.filter((line) => !gone.includes(line)),
				null,
				"\t",
			)}\n`,
		);
	else
		for (const line of gone)
			console.error(`no longer so, take it off the list with --shrink: ${line}`);
	for (const line of fresh) console.error(`crosses a border: ${line}`);
	console.log(
		`check-borders: ${files.length} files in ${projects.length} projects, ${known.length} known crossings, ${fresh.length} new, ${gone.length} gone`,
	);
	return fresh.length || (gone.length && !argv.includes("--shrink")) ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
	process.exitCode = main(process.argv.slice(2));
