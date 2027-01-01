// SPDX-License-Identifier: GPL-2.0-or-later
// What the runner starts: Node's own test runner, inside the memory guard (AGENTS.md rule 22).

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { affected, changedFiles } from "./affected.js";
import { gameFolder } from "./game-folder.js";
import { readProjects, setupsOf, testsOf, withUsers } from "./projects.js";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));

/** The classic demo's checks stay out of the usual run; these words tell that a test file has some. */
const DEMO_TEST = /bg2-demo|GRB_TEST_DATA/;
const DEMO_FILE = "bg2-demo/game/chitin.key";

const OPTIONS = /** @type {const} */ ({
	changed: { type: "boolean" },
	since: { type: "string", default: "main" },
	only: { type: "boolean" },
	project: { type: "string", multiple: true, default: [] },
	demo: { type: "boolean" },
	public: { type: "boolean" },
	verbose: { type: "boolean" },
	list: { type: "boolean" },
});

/** A request that cannot be met, said in one line. */
export class Refusal extends Error {}

const names = (projects) =>
	projects.map(({ name }) => name.replace("@gemrb-js/", "")).join(", ") || "none";

/** The project called so, with or without the scope. */
function projectNamed(projects, name) {
	const found = projects.find((p) => p.name === name || p.name === `@gemrb-js/${name}`);
	if (!found) throw new Refusal(`no project '${name}'; there are: ${names(projects)}`);
	return found;
}

/**
 * Which test files a command line asks for.
 * @param {string[]} argv
 * @param {string} root
 * @param {string[]} [changes] what changed; asked from git when left out
 * @returns {{ files: string[], setups: string[], env: Record<string, string>, says: string[], options: object }}
 */
export function choose(argv, root, changes) {
	const { values: options, positionals } = parseArgs({
		args: argv,
		options: OPTIONS,
		allowPositionals: true,
	});
	if (options.only && !options.changed && !options.project.length)
		throw new Refusal("--only goes with --changed or --project");
	const projects = readProjects(root);
	const says = [];
	let chosen = projects;
	if (options.changed) {
		const files = changes ?? changedFiles(root, options.since);
		const result = affected(projects, files, options);
		chosen = files.length ? result.chosen : [];
		says.push(
			`${files.length} files changed since ${options.since}, in: ${names(files.length ? result.changed : [])}`,
		);
		if (result.why && !options.only) says.push(`everything runs, because of ${result.why}`);
	} else if (options.project.length) {
		const asked = options.project.map((name) => projectNamed(projects, name));
		chosen = options.only ? asked : withUsers(projects, asked);
	}
	if (chosen !== projects) {
		says.push(`tests of: ${names(chosen)}`);
		says.push(`skipped: ${names(projects.filter((p) => !chosen.includes(p)))}`);
	}
	let files = positionals.length ? positionals : chosen.flatMap((p) => testsOf(projects, p, root));
	const env = {};
	if (options.public)
		Object.assign(env, { GRB_TEST_EE: "0", GRB_TEST_IWDEE: "0", GRB_TEST_DATA: "0" });
	if (options.demo) {
		if (!existsSync(gameFolder(DEMO_FILE)))
			throw new Refusal(
				`${gameFolder(DEMO_FILE)} is missing: restore the BG2 demo to run its tests`,
			);
		env.GRB_TEST_DATA = "1";
		files = files.filter((file) => DEMO_TEST.test(readFileSync(join(root, file), "utf8")));
	}
	return { files, setups: setupsOf(projects, chosen, root), env, says, options };
}

/** The arguments for `node` that run these files with the guard, the limits and our reporter. */
export function commandFor({ files, setups, options }, root) {
	const local = (path) => `./${relative(root, path).replaceAll("\\", "/")}`;
	return [
		"--max-old-space-size=64",
		here("mem-guard.js"),
		...["--label", "test", "--limit", "4G", "--"],
		process.execPath,
		...["--max-old-space-size=1024", "--test", "--test-concurrency=4", "--test-timeout=180000"],
		...[here("env.js"), ...setups.map((path) => join(root, path))].flatMap((path) => [
			"--import",
			local(path),
		]),
		`--test-reporter=${options.verbose ? "spec" : local(here("reporter.js"))}`,
		...files,
	];
}
