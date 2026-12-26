// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * mem-watchdog.test.js — pins the standing rule-22 enforcer (packages/test-kit/src/mem-watchdog.js).
 *
 * The guard only covers runs it starts. The watchdog is what catches everything else:
 * an orphaned worker, a raw `node --test`, a probe whose parent died. It is the
 * backstop for "**no Node process may ever exceed 4 GB of RAM**".
 */

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const WATCHDOG = fileURLToPath(new URL("../src/mem-watchdog.js", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const NODE = process.execPath;

function watchdog(args, timeoutMs = 30000) {
	const res = spawnSync(NODE, [WATCHDOG, ...args], { encoding: "utf8", timeout: timeoutMs });
	return { code: res.status, stderr: res.stderr ?? "" };
}

/**
 * A Node process that climbs to ~320 MB and keeps those pages RESIDENT, so a scan
 * can catch it. The keep-alive part matters: macOS compresses/discards idle anonymous
 * pages, and `ps rss` then reports ~30 MB for a process whose own `process.memoryUsage()`
 * says 330 MB — which made this pin fail intermittently (r1654). Touching one byte per
 * 4 KiB page every 100 ms keeps the footprint visible to the ps-based scan.
 */
function startBoundedHog() {
	const code = [
		"const a=[];",
		"for(let i=0;i<5;i++)a.push(Buffer.allocUnsafe(64*1024*1024));",
		"const touch=()=>{for(const b of a)for(let o=0;o<b.length;o+=4096)b[o]=(o|1)&255};",
		"touch();setInterval(touch,100);setTimeout(()=>process.exit(0),10000);",
	].join("");
	// The repo path in argv keeps the process inside `--repo-only` scope on any machine.
	return spawn(NODE, ["-e", code, REPO_ROOT], { stdio: "ignore", detached: true });
}

function waitForExit(child, ms) {
	if (child.signalCode !== null || child.exitCode !== null)
		return Promise.resolve(child.signalCode ?? child.exitCode);
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve("timeout"), ms);
		child.on("exit", (code, signal) => {
			clearTimeout(timer);
			resolve(signal ?? code);
		});
	});
}

test("the watchdog refuses any ceiling above 4 GiB", () => {
	for (const tooBig of ["5G", "9G", "1T"]) {
		const { code, stderr } = watchdog(["--once", "--limit", tooBig]);
		assert.equal(code, 64, `${tooBig} must be refused`);
		assert.match(stderr, /4 GiB is the hard ceiling/);
	}
});

test("a clean scope scans green (nothing over the ceiling)", () => {
	const { code, stderr } = watchdog(["--once", "--pid", String(process.pid)]);
	assert.equal(code, 0, `nothing should be killed on a clean scan; got: ${stderr}`);
	assert.match(stderr, /ceiling 4\.00GiB/);
});

test("the watchdog SIGKILLs a Node process over the ceiling", async () => {
	const hog = startBoundedHog();
	try {
		// Wait for the hog to actually climb past the probe ceiling.
		const deadline = Date.now() + 5000;
		let over = false;
		while (Date.now() < deadline && !over) {
			const ps = spawnSync("/bin/ps", ["-A", "-o", "pid=,rss="], {
				encoding: "utf8",
				timeout: 1000,
			});
			const row = (ps.stdout ?? "")
				.split("\n")
				.map((l) => l.trim().split(/\s+/))
				.find((parts) => Number(parts[0]) === hog.pid);
			over = row ? Number(row[1]) > 200 * 1024 : false;
			if (!over) await new Promise((r) => setTimeout(r, 100));
		}
		assert.ok(over, "the hog process should exceed the probe ceiling before the scan");

		const { code, stderr } = watchdog([
			"--once",
			"--limit",
			"200M",
			"--repo-only",
			"--pid",
			String(hog.pid),
		]);
		assert.equal(code, 66, `expected a kill; got stderr: ${stderr}`);
		assert.match(stderr, /KILLING pid \d+ at .* > ceiling 200\.00MiB/);
		assert.equal(await waitForExit(hog, 5000), "SIGKILL", "the hog must be dead");
	} finally {
		try {
			process.kill(-hog.pid, "SIGKILL");
		} catch {
			/* already gone */
		}
	}
});

test("the watchdog never kills its own ancestors", () => {
	// This test process (an ancestor of the watchdog) is small, so prove the guard
	// differently: a clean global scan must not touch this process, which is alive at
	// the end of the run — asserted by the suite itself passing.
	const { code } = watchdog(["--once", "--pid", String(process.pid), "--limit", "1M"]);
	assert.equal(code, 0);
	assert.doesNotThrow(() => process.kill(process.pid, 0), "the ancestor is still alive");
});

test("isNodeProcess matches the checkout as a path prefix, not a substring", async () => {
	// The predicate decides who gets SIGKILLed, so a substring match is a footgun: a
	// `grep grb-js` or a path inside a *different* tree with the same name used to look like
	// "our" Node process.
	const { isNodeProcess } = await import("../src/mem-watchdog.js");
	const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
	assert.equal(isNodeProcess(`/usr/local/bin/node ${root}/scripts/build-web.mjs`, false), true);
	assert.equal(isNodeProcess(`node --test ${root}/packages/engine/test/x.test.js`, false), true);
	assert.equal(isNodeProcess(`node ${root}-old/scripts/build-web.mjs`, false), false);
	assert.equal(isNodeProcess(`grep -r ${root}/packages/engine`, false), false);
	assert.equal(isNodeProcess(`node ${root}`, false), true);
	assert.equal(isNodeProcess("python3 -m http.server", false), false);
});
