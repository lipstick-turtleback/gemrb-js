// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * mem-guard.test.js — pins the rule-22 memory guard (packages/test-kit/src/mem-guard.js).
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

import { formatBytes, HARD_CEILING_BYTES, parseLimitBytes } from "../src/mem-guard.js";

const GUARD = fileURLToPath(new URL("../src/mem-guard.js", import.meta.url));
const NODE = process.execPath;
// Exercise RSS using retained Buffers. Even a disabled guard can only leave
// 320 MiB of fixture allocations alive for five seconds.
// Allocate in one tick, not on a timer: under a loaded machine (two suites, four
// workers) a 10 ms interval stretched far enough that the breach test was killed
// by its own wall-clock bound before the guard ever saw 300 MiB (r2059 flake).
const HOG =
	"const a=[]; for (let i=0;i<40;i++) a.push(Buffer.alloc(8*1024*1024,1)); setTimeout(()=>process.exit(0),5000);";

/** Run the guard with `args` and a hard wall-clock bound (rule 21: no hanging test). */
function guard(args, env = process.env) {
	const res = spawnSync(NODE, [GUARD, ...args], { encoding: "utf8", timeout: 30000, env });
	return { code: res.status, stderr: res.stderr ?? "", signal: res.signal };
}

/** Spawn a nested guard that ignores its own ceiling, to prove the outer one sees it. */
function nestedGuardSource() {
	const script = [
		`const {spawn}=require("node:child_process");`,
		`const child=spawn(${JSON.stringify(NODE)},${JSON.stringify([GUARD, "--limit", "4G", "--label", "inner", "--", NODE, "-e", HOG])},{stdio:"ignore"});`,
		`child.on("exit",()=>{});`,
		`setTimeout(()=>process.exit(0),7000);`,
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
	const { code, stderr } = guard(
		["--limit", "512M", "--label", "pin", "--", NODE, "-e", "process.exit(0)"],
		{ ...process.env, GRB_MEM_GUARD_LOG: "1" },
	);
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
	assert.equal(stderr, "", "nobody has to read about a guard that had nothing to do");
});

test("guard kills the whole tree on a ceiling breach and exits 137", () => {
	// Retained Buffers count toward RSS even though they are outside the JS heap.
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
	assert.match(
		stderr,
		/^\nStopped: pin used [\d.]+ [MG]B of memory and may use 200 MB; most of it, [\d.]+ [MG]B, was in process \d+\.\n$/,
	);
});

test("guard kills worker-shaped grandchildren too, leaving no survivors", () => {
	// The hog allocates its 320 MiB in one tick, so the 300M ceiling is breached as
	// soon as the guard's next snapshot runs. The leader still has to outlive that
	// snapshot: 10 s is comfortably longer than a loaded machine needs for one 50 ms
	// sampling pass, and the guard's own kill ends the run, so the worst case is the
	// test failing after 30 s (the helper's bound) rather than passing wrongly.
	const outer = `const {spawn}=require("node:child_process");spawn(${JSON.stringify(NODE)},["-e",${JSON.stringify(HOG)}],{stdio:"ignore"});setTimeout(()=>process.exit(0),10000);`;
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

test("guard cleans up same-group workers after the leader exits", {
	skip: process.platform === "linux" && "Linux systemd uses a separate scope",
}, () => {
	const command = `const {spawn}=require("node:child_process");spawn(${JSON.stringify(NODE)},["-e","setTimeout(()=>{},3000)"],{stdio:"ignore"}).unref();`;
	const { code, stderr } = guard(["--", NODE, "-e", command]);
	assert.equal(code, 70);
	assert.match(
		stderr,
		/^\nStopped: run ended but left programs running, which were closed too\.\n$/,
	);
});

test("the RSS guard stops a stalled command at its wall-clock deadline", {
	skip: process.platform === "linux" && "Linux systemd uses a separate scope",
}, () => {
	const { code, stderr } = guard(["--", NODE, "-e", "setTimeout(()=>{},3000)"], {
		...process.env,
		GRB_MEM_GUARD_MAX_MS: "100",
	});
	assert.equal(code, 124);
	assert.match(stderr, /^\nStopped: run took longer than 0\.1 seconds\.\n$/);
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
	assert.match(stderr, /Stopped: pin used .* may use 250 MB/);
});
