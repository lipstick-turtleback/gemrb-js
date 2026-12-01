/**
 * mem-guard.test.js — pins the rule-22 memory guard (scripts/mem-guard.mjs).
 *
 * The guard is what makes `npm test` safe: **no Node process or tree may exceed
 * 4 GB of RAM**, and a breach must kill the whole tree loudly (exit 137) instead of
 * letting a leak swap the machine. It must also never corrupt a run's argv or exit
 * status, and it must refuse to be told a bigger ceiling.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { formatBytes, HARD_CEILING_BYTES, parseLimitBytes } from "./mem-guard.mjs";

const GUARD = fileURLToPath(new URL("./mem-guard.mjs", import.meta.url));
const NODE = process.execPath;
const HOG = "const a=[];for(;;)a.push(Buffer.alloc(8*1024*1024,1));";

/** Run the guard with `args` and a hard wall-clock bound (rule 21: no hanging test). */
function guard(args, timeoutMs = 30000) {
	const res = spawnSync(NODE, [GUARD, ...args], { encoding: "utf8", timeout: timeoutMs });
	return { code: res.status, stderr: res.stderr ?? "", signal: res.signal };
}

/** Spawn a nested guard that ignores its own ceiling, to prove the outer one sees it. */
function nestedGuardSource() {
	const script = [
		`const {spawn}=require("node:child_process");`,
		`const child=spawn(${JSON.stringify(NODE)},${JSON.stringify([GUARD, "--limit", "4G", "--label", "inner", "--", NODE, "-e", HOG])},{stdio:"ignore"});`,
		`child.on("exit",()=>{});`,
		`setTimeout(()=>process.exit(0),60000);`,
	].join("");
	return script;
}

test("parseLimitBytes accepts the sizes we pass to systemd-run", () => {
	assert.equal(parseLimitBytes("4G"), 4 * 1024 ** 3);
	assert.equal(parseLimitBytes("4GiB"), 4 * 1024 ** 3);
	assert.equal(parseLimitBytes("512M"), 512 * 1024 ** 2);
	assert.equal(parseLimitBytes("1024"), 1024);
	assert.equal(parseLimitBytes("1.5G"), Math.round(1.5 * 1024 ** 3));
	assert.equal(parseLimitBytes("2T"), 2 * 1024 ** 4);
});

test("parseLimitBytes rejects garbage instead of silently defaulting", () => {
	for (const bad of ["", "G", "-4G", "0", "4GB!", undefined, null, "four"]) {
		assert.equal(parseLimitBytes(bad), null, `expected null for ${String(bad)}`);
	}
});

test("formatBytes reports readable ceilings", () => {
	assert.equal(formatBytes(4 * 1024 ** 3), "4.00GiB");
	assert.equal(formatBytes(512 * 1024 ** 2), "512.00MiB");
	assert.equal(formatBytes(999), "999B");
});

test("4 GiB is the hard ceiling — the guard refuses to be told otherwise", () => {
	// "never allow Node to eat more than 4 GB" is enforced by the tool, not by memory.
	assert.equal(HARD_CEILING_BYTES, 4 * 1024 ** 3);
	for (const tooBig of ["5G", "8G", "4097M", "1T"]) {
		const { code, stderr } = guard([
			"--limit",
			tooBig,
			"--label",
			"pin",
			"--",
			NODE,
			"-e",
			"process.exit(0)",
		]);
		assert.equal(code, 64, `${tooBig} must be refused`);
		assert.match(stderr, /4 GiB is the hard ceiling/);
	}
});

test("a ceiling may still be lowered (probes need small ones)", () => {
	const { code, stderr } = guard([
		"--limit",
		"512M",
		"--label",
		"pin",
		"--",
		NODE,
		"-e",
		"process.exit(0)",
	]);
	assert.equal(code, 0);
	assert.match(stderr, /ceiling 512\.00MiB/);
});

test("guard refuses to run without a command", () => {
	const { code, stderr } = guard(["--limit", "4G", "--label", "pin"]);
	assert.equal(code, 64);
	assert.match(stderr, /no command given after --/);
});

test("guard passes the child's exit code through untouched", () => {
	const { code, stderr } = guard([
		"--limit",
		"4G",
		"--label",
		"pin",
		"--",
		NODE,
		"-e",
		"process.exit(3)",
	]);
	assert.equal(code, 3);
	assert.match(
		stderr,
		/RSS watchdog ceiling|MemoryMax=/,
		"the guard announces which mechanism enforces the ceiling",
	);
});

test("guard kills the whole tree on a ceiling breach and exits 137", () => {
	// Unbounded Buffer growth escapes --max-old-space-size entirely (that is the whole
	// point of the guard), so this is the real leak shape, not a heap OOM.
	const { code, stderr } = guard([
		"--limit",
		"200M",
		"--interval",
		"50",
		"--label",
		"pin",
		"--",
		NODE,
		"-e",
		HOG,
	]);
	assert.equal(code, 137, "breach must exit with the cgroup OOM/SIGKILL status");
	assert.match(stderr, /LIMIT EXCEEDED/);
	assert.match(stderr, /ceiling 200\.00MiB/);
});

test("guard kills worker-shaped grandchildren too, leaving no survivors", () => {
	const outer = `const {spawn}=require("node:child_process");spawn(${JSON.stringify(NODE)},["-e",${JSON.stringify(HOG)}],{stdio:"ignore"});setTimeout(()=>process.exit(0),60000);`;
	const { code } = guard([
		"--limit",
		"300M",
		"--interval",
		"50",
		"--label",
		"pin",
		"--",
		NODE,
		"-e",
		outer,
	]);
	assert.equal(code, 137);
});

test("a nested guard cannot hide its subtree from the outer guard", () => {
	// `npm run test:data` -> `npm test` nests guards, and the inner one re-detaches its
	// own process group; counting by group alone would miss the leak. Walk ppid edges.
	const { code, stderr } = guard([
		"--limit",
		"250M",
		"--interval",
		"50",
		"--label",
		"pin",
		"--",
		NODE,
		"-e",
		nestedGuardSource(),
	]);
	assert.equal(code, 137, `expected the outer guard to kill the nested tree; stderr: ${stderr}`);
	assert.match(stderr, /LIMIT EXCEEDED/);
});
