#!/usr/bin/env node
/**
 * mem-watchdog.mjs — standing enforcer for AGENTS.md rule 22.
 *
 * **No Node process may ever exceed 4 GB of RAM.** `mem-guard.mjs` enforces that on
 * runs we launch through it, but the guard cannot cover what it did not start: an
 * orphaned test worker, a raw `node --test`, a probe whose parent was killed, a
 * `timeout 60 node …` whose child outlives it. That is exactly how this repo
 * produced a 45 GB Node process. So this watchdog walks every Node process on the
 * machine and SIGKILLs any that crosses the ceiling, then says so loudly (rule 12).
 *
 * Usage:
 *   node scripts/mem-watchdog.mjs [--limit 4G] [--interval 2000] [--global] [--once]
 *
 *   --limit     ceiling; 4 GiB is the hard ceiling and can only be lowered.
 *   --interval  scan period in ms (default 2000).
 *   --repo-only watch only Node processes whose command line mentions this repo.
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
 * Exit codes: 0 clean (or --once with nothing killed), 66 something was killed.
 */

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { formatBytes, HARD_CEILING_BYTES, parseLimitBytes } from "./mem-guard.mjs";

const log = (line) => process.stderr.write(`mem-watchdog: ${line}\n`);
const REPO_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

function usage(problem) {
	log(problem);
	log("usage: mem-watchdog.mjs [--limit 4G] [--interval 2000] [--global] [--once]");
	process.exit(64);
}

function parseArgs(argv) {
	const out = { limit: HARD_CEILING_BYTES, interval: 2000, global: true, once: false };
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
function protectedPids() {
	const guard = new Set([process.pid, process.ppid]);
	const res = spawnSync("ps", ["-A", "-o", "pid=,ppid="], {
		encoding: "utf8",
		maxBuffer: 8 * 1024 * 1024,
	});
	if (res.status !== 0 || !res.stdout) return guard;
	const parentOf = new Map();
	for (const line of res.stdout.split("\n")) {
		const [pid, ppid] = line.trim().split(/\s+/).map(Number);
		if (Number.isFinite(pid) && Number.isFinite(ppid)) parentOf.set(pid, ppid);
	}
	let pid = process.pid;
	while (parentOf.has(pid) && !guard.has(parentOf.get(pid))) {
		pid = parentOf.get(pid);
		guard.add(pid);
		if (guard.size > 4096) break; // defensive bound: never walk forever
	}
	return guard;
}

/** True when this command line belongs to a Node runtime we are responsible for. */
export function isNodeProcess(command, global) {
	if (!/(^|[/\s])node(\.exe)?(\s|$)/.test(command) && !command.includes("mem-guard.mjs"))
		return false;
	if (global) return true;
	// Match the checkout as a PATH PREFIX, not a substring: a substring test also fired for
	// any process whose arguments merely mention the checkout (a `grep grb-js`, an editor
	// argument, a path inside a *different* tree under the same name) — and this function
	// decides who gets SIGKILLed.
	return command.split(/\s+/u).some((arg) => arg === REPO_ROOT || arg.startsWith(`${REPO_ROOT}/`));
}

/** One scan: returns [{pid, rss, command}] over the ceiling. */
export function scan({ limit, global }) {
	const res = spawnSync("ps", ["-A", "-o", "pid=,rss=,command="], {
		encoding: "utf8",
		maxBuffer: 32 * 1024 * 1024,
	});
	if (res.status !== 0 || !res.stdout) {
		log(`ps scan failed (status ${res.status}) — cannot enforce the ceiling this tick`);
		return [];
	}
	const skip = protectedPids();
	const offenders = [];
	for (const line of res.stdout.split("\n")) {
		const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
		if (!m) continue;
		const pid = Number(m[1]);
		const rss = Number(m[2]) * 1024;
		const command = m[3] ?? "";
		if (!Number.isFinite(pid) || !Number.isFinite(rss)) continue;
		if (pid < 100 || skip.has(pid)) continue;
		if (rss <= limit) continue;
		if (!isNodeProcess(command, global)) continue;
		offenders.push({ pid, rss, command });
	}
	return offenders.sort((a, b) => b.rss - a.rss);
}

function enforceOnce(opts) {
	const offenders = scan(opts);
	for (const { pid, rss, command } of offenders) {
		log(
			`!! KILLING pid ${pid} at ${formatBytes(rss)} > ceiling ${formatBytes(opts.limit)} ` +
				`(rule 22: no Node process may exceed 4 GB) :: ${command.slice(0, 160)}`,
		);
		try {
			process.kill(pid, "SIGKILL");
		} catch (err) {
			if (err.code !== "ESRCH") log(`SIGKILL pid ${pid} failed: ${err.message}`);
		}
	}
	return offenders.length;
}

function main() {
	const opts = parseArgs(process.argv.slice(2));
	log(
		`watching ${opts.global ? "ALL Node processes on this machine" : `Node processes under ${REPO_ROOT}`} ` +
			`— ceiling ${formatBytes(opts.limit)}, every ${opts.interval}ms`,
	);
	if (opts.once) {
		const killed = enforceOnce(opts);
		process.exit(killed > 0 ? 66 : 0);
	}
	let stop = false;
	const tick = () => {
		if (stop) return;
		try {
			enforceOnce(opts);
		} catch (err) {
			log(`scan threw (continuing): ${err.message}`);
		}
	};
	tick();
	const timer = setInterval(tick, opts.interval);
	for (const sig of ["SIGINT", "SIGTERM"]) {
		process.on(sig, () => {
			stop = true;
			clearInterval(timer);
			log(`stopped on ${sig}`);
			process.exit(0);
		});
	}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main();
}
