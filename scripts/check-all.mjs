// SPDX-License-Identifier: GPL-2.0-or-later
// Everything rule 8 asks for before a commit, in about four minutes: formats, moves the line cites of edited files,
// then runs the gates, the tests and the web build side by side. Each part keeps its own memory guard.
//
//   npm run check:all
//   npm run check:changed     the same, with only the tests that the changes since `main` can break
//
// When the engine or anything else that the picture check stands on has changed, thirteen moments of a real game are drawn
// and compared at the end. They take a browser, `cwebp` and the game's files; without those it says so.
//
// The full output goes into `_tmp_/<date>/check-all/`; only what failed is printed.

import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { affected, changedFiles } from "@gemrb-js/test-kit/affected";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { readProjects } from "@gemrb-js/test-kit/projects";

const PARTS = { check: ["run", "check"], test: ["test"], build: ["run", "build:web"] };
if (process.argv.includes("--changed")) PARTS.test = ["run", "test:changed"];

PARTS.pictures = ["run", "release:check", "--", "--short"];
if (process.argv.includes("--staged-pictures")) {
	console.log("check: comparing fresh drawings with reviewed pictures in the Git index");
	PARTS.pictures.push("--staged-pictures");
}

/** Why the pictures are not drawn; null when they are. */
function noPictures() {
	if (process.argv.includes("--changed")) {
		const root = fileURLToPath(new URL("..", import.meta.url));
		const { chosen } = affected(readProjects(root), changedFiles(root, "main"));
		if (!chosen.some(({ name }) => name === "@gemrb-js/picture-check"))
			return "nothing changed that they show";
	}
	if (!existsSync(gameFolder("Baldur's Gate II Enhanced Edition/chitin.key")))
		return "Baldur's Gate II is not here";
	if (spawnSync("cwebp", ["-version"]).error) return "cwebp is not installed";
	return null;
}

/** The lines of a failed part worth reading: the tests that failed, or the end of anything else. */
export function whatFailed(part, text) {
	const all = text.trimEnd().split("\n");
	const failing = all.findIndex((line) => line.startsWith("✖ failing tests"));
	if (part === "test" && failing >= 0) return all.slice(failing, failing + 80);
	return all.slice(-25);
}

function run(part, folder) {
	return new Promise((done) => {
		const path = join(folder, `${part}.log`);
		const log = createWriteStream(path);
		const child = spawn("npm", PARTS[part], { stdio: ["ignore", "pipe", "pipe"] });
		child.stdout.pipe(log, { end: false });
		child.stderr.pipe(log, { end: false });
		child.on("error", (error) => log.write(`${error.message}\n`));
		child.on("close", (code) => log.end(() => done({ part, code, path })));
	});
}

async function main() {
	const folder = join("_tmp_", new Date().toISOString().slice(0, 10), "check-all");
	mkdirSync(folder, { recursive: true });
	const step = (...args) => {
		const { status, stdout, stderr } = spawnSync("npm", ["run", "-s", ...args], {
			encoding: "utf8",
		});
		if (status) console.error(`${args[0]} failed:\n${`${stdout}${stderr}`.slice(-3000)}`);
		return { ok: status === 0, stdout };
	};
	step("check:fix"); // what it cannot fix is reported by the gates
	const shifted = step("cites:shift");
	if (!shifted.ok) process.exitCode = 1;
	console.log(shifted.stdout.trimEnd());
	step("check:fix");
	const { pictures: _last, ...together } = PARTS;
	const results = await Promise.all(Object.keys(together).map((part) => run(part, folder)));
	// a browser with a game needs the memory that the tests have given back
	const why = noPictures();
	if (why) console.log(`pictures: not drawn, ${why}`);
	else results.push(await run("pictures", folder));
	for (const result of results) show(result);
}

/** Says how a part went, and why it failed. */
function show({ part, code, path }) {
	console.log(`${part}: ${code === 0 ? "passed" : `FAILED (${code})`}  ${path}`);
	const text = readFileSync(path, "utf8");
	if (part === "test")
		for (const line of text.match(/^(?:gemrb-test|Tests):.*$/gm) ?? ["no totals"])
			console.log(`  ${line}`);
	if (code === 0) return;
	process.exitCode = 1;
	console.log(whatFailed(part, text).join("\n"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
