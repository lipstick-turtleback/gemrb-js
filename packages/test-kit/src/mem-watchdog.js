#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * mem-watchdog.js — standing enforcer for AGENTS.md rule 22.
 *
 * **No Node process may ever exceed 4 GB of RAM.** `mem-guard.js` enforces that on
 * runs we launch through it, but the guard cannot cover what it did not start: an
 * orphaned test worker, a raw `node --test`, a probe whose parent was killed, a
 * `timeout 60 node …` whose child outlives it. That is exactly how this repo
 * produced a 45 GB Node process. So this watchdog walks every Node process on the
 * machine and SIGKILLs any that crosses the ceiling, then says so loudly (rule 12).
 *
 * Usage:
 *   node packages/test-kit/src/mem-watchdog.js [--limit 4G] [--interval 2000] [--global] [--once]
 *
 *   --limit     ceiling; 4 GiB is the hard ceiling and can only be lowered.
 *   --interval  scan period in ms (default 2000).
 *   --repo-only watch only Node processes whose command line mentions this repo.
 *   --pid       watch only the specified Node process.
 *   --once      single scan (for tests / CI), then exit.
 *
 * Scope: **every Node process on the machine by default** — that is what the owner
 * rule says, and it is the only scope that catches the real failure: an orphaned
 * worker whose command line (`node -e …`, bare `node --test`) names no path at all.
 * `--repo-only` narrows it to this repository's command lines.
 *
 * Never kills: itself, its own ancestors (the editor/agent hosting it), or pids
 * below 100. Termination (rule 21): one interval, exits only on SIGINT/SIGTERM or
 * `--once`, so it cannot spin down a growing structure.
 *
 * Exit codes: 0 clean, 66 a kill signal was sent, 70 monitoring or cleanup failed.
 */

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { formatBytes, HARD_CEILING_BYTES, parseLimitBytes } from "./mem-guard.js";

const log = (line) => process.stderr.write(`mem-watchdog: ${line}\n`);
const REPO_ROOT = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

function usage(problem) {
	log(problem);
	log("usage: mem-watchdog.js [--limit 4G] [--interval 2000] [--repo-only] [--pid PID] [--once]");
	process.exit(64);
}

function parseArgs(argv) {
	const out = { limit: HARD_CEILING_BYTES, interval: 2000, global: true, once: false, pid: null };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--limit") {
			const bytes = parseLimitBytes(argv[++i]);
			if (bytes == null) usage(`bad --limit value: ${argv[i]}`);
			if (bytes > HARD_CEILING_BYTES) {
				usage(
					`refusing --limit ${formatBytes(bytes)}: 4 GiB is the hard ceiling (AGENTS.md rule 22) — ` +
						"no Node process may exceed 4 GB of RAM",
				);
			}
			out.limit = bytes;
			continue;
		}
		if (a === "--interval") {
			const v = Number(argv[++i]);
			if (!Number.isFinite(v) || v <= 0) usage(`bad --interval value: ${argv[i]}`);
			out.interval = v;
			continue;
		}
		if (a === "--repo-only") {
			out.global = false;
			continue;
		}
		if (a === "--pid") {
			const pid = Number(argv[++i]);
			if (!Number.isSafeInteger(pid) || pid < 100) usage(`bad --pid value: ${argv[i]}`);
			out.pid = pid;
			continue;
		}
		if (a === "--once") {
			out.once = true;
			continue;
		}
		if (a === "--help" || a === "-h") usage("requested help");
		usage(`unknown argument: ${a}`);
	}
	return out;
}

/** Pids we must never kill: this process and its whole ancestor chain. */
function protectedPids(parentOf) {
	const guard = new Set([process.pid]);
	let pid = process.pid;
	while (parentOf.has(pid) && !guard.has(parentOf.get(pid))) {
		pid = parentOf.get(pid);
		guard.add(pid);
	}
	return guard;
}

/** True when this command line belongs to a Node runtime we are responsible for. */
export function isNodeProcess(command, global) {
	if (!/(^|[/\s])node(\.exe)?(\s|$)/.test(command) && !command.includes("mem-guard.js"))
		return false;
	if (global) return true;
	// Match the checkout as a PATH PREFIX, not a substring: a substring test also fired for
	// any process whose arguments merely mention the checkout (a `grep grb-js`, an editor
	// argument, a path inside a *different* tree under the same name) — and this function
	// decides who gets SIGKILLed.
	return command.split(/\s+/u).some((arg) => arg === REPO_ROOT || arg.startsWith(`${REPO_ROOT}/`));
}

/** One scan: returns [{pid, rss, command}] over the ceiling. */
export function scan({ limit, global, pid: targetPid = null }) {
	const res = spawnSync("/bin/ps", ["-Aww", "-o", "pid=,ppid=,rss=,command="], {
		encoding: "utf8",
		maxBuffer: 32 * 1024 * 1024,
		timeout: 1000,
	});
	if (res.status !== 0 || !res.stdout) {
		throw new Error(res.error?.message ?? (res.stderr?.trim() || `ps exited ${res.status}`));
	}
	const parentOf = new Map();
	const candidates = [];
	for (const line of res.stdout.split("\n")) {
		const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
		if (!m) continue;
		const pid = Number(m[1]);
		parentOf.set(pid, Number(m[2]));
		const rss = Number(m[3]) * 1024;
		if (pid < 100 || (targetPid !== null && targetPid !== pid)) continue;
		if (rss <= limit) continue;
		const command = m[4];
		const executable = command.split(/\s+/, 1)[0].split("/").at(-1);
		if (!/^node(?:\.exe)?$/.test(executable) || !isNodeProcess(command, global)) continue;
		candidates.push({ pid, rss, command });
	}
	if (!parentOf.has(process.pid)) throw new Error("ps sample does not include the watchdog");
	const skip = protectedPids(parentOf);
	return candidates.filter(({ pid }) => !skip.has(pid)).sort((a, b) => b.rss - a.rss);
}

function enforceOnce(opts) {
	const offenders = scan(opts);
	let killed = 0;
	let failed = false;
	for (const { pid, rss, command } of offenders) {
		log(
			`!! KILLING pid ${pid} at ${formatBytes(rss)} > ceiling ${formatBytes(opts.limit)} ` +
				`(rule 22: no Node process may exceed 4 GB) :: ${command.slice(0, 160)}`,
		);
		try {
			process.kill(pid, "SIGKILL");
			killed++;
		} catch (err) {
			if (err.code !== "ESRCH") {
				log(`SIGKILL pid ${pid} failed: ${err.message}`);
				failed = true;
			}
		}
	}
	return failed ? 70 : killed ? 66 : 0;
}

function main() {
	const opts = parseArgs(process.argv.slice(2));
	const scope = opts.pid
		? `Node pid ${opts.pid}`
		: opts.global
			? "ALL Node processes on this machine"
			: `Node processes under ${REPO_ROOT}`;
	log(`watching ${scope} — ceiling ${formatBytes(opts.limit)}, every ${opts.interval}ms`);
	const tick = () => {
		try {
			return enforceOnce(opts);
		} catch (err) {
			log(`cannot enforce the ceiling: ${err.message}`);
			return 70;
		}
	};
	const first = tick();
	if (opts.once || first === 70) process.exit(first);
	const timer = setInterval(() => {
		if (tick() === 70) process.exit(70);
	}, opts.interval);
	for (const sig of ["SIGINT", "SIGTERM"]) {
		process.on(sig, () => {
			clearInterval(timer);
			log(`stopped on ${sig}`);
			process.exit(0);
		});
	}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main();
}
