#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * mem-guard.js — hard memory ceiling for every test/tooling run (AGENTS.md rule 22).
 *
 * Owner hard rule (2026-12-01): **no Node process (or process tree) may ever exceed
 * 4 GB of RAM.** A JS heap flag alone does not cap RSS — Buffers, ArrayBuffers, WASM
 * memory, native handles and child workers all escape `--max-old-space-size`, and this
 * port has repeatedly produced exactly such leaks. So the ceiling is enforced at the
 * **process-tree / cgroup** level by this wrapper, and a breach kills the tree loudly.
 *
 * Usage:
 *   node packages/test-kit/src/mem-guard.js [--limit 4G] [--label test] [--interval 250] -- <cmd...>
 *
 * The `--limit` can only be lowered. 4 GiB is the absolute ceiling (HARD_CEILING);
 * asking for more is refused with exit 64 — "never allow more than 4 GB" is enforced
 * by the tool, not by discipline. The Node heap flag (rule 19, 1 GB) still applies on
 * top; this is the outer, non-bypassable bound.
 *
 * Exit codes:
 *   0..255  the child's exit code
 *   137     the guard killed the tree for exceeding the ceiling (SIGKILL; OOMPolicy=kill)
 *   130/143 guard forwarded SIGINT/SIGTERM
 *   64      usage error, or a --limit above the 4 GiB hard ceiling
 *   70      the guard could not start the child or enforce the ceiling
 *
 * It says nothing while all goes well, and one sentence when it stops something. GRB_MEM_GUARD_LOG=1 also tells the ceiling, the peak
 * and the processes.
 *
 * Escape hatch (logged, never silent — rule 12): GRB_MEM_GUARD=off. It exists for a
 * debugged single run; it never becomes how a commit is verified.
 *
 * Termination (rule 21): the watchdog loop is one setInterval whose only exits are the
 * child's 'exit'/'error' events, a breach kill, or the GRB_MEM_GUARD_MAX_MS backstop
 * (default 6 h), so it cannot spin forever if a child is reparented. Each tick does one
 * bounded `ps` sample and walks each discovered process at most once.
 */

import { spawn, spawnSync } from "node:child_process";
import { constants as osConstants } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The owner's absolute ceiling: Node must never eat more than 4 GB of RAM. */
export const HARD_CEILING_BYTES = 4 * 1024 ** 3;

const DEFAULT_LIMIT_BYTES = HARD_CEILING_BYTES; // 4 GB — matches MemoryMax=4G
const DEFAULT_INTERVAL_MS = 250;
const DEFAULT_MAX_MS = 6 * 60 * 60 * 1000; // hard stop if the child never reports exit
const WORKER_EXIT_GRACE_MS = 100;

const log = (line) => process.stderr.write(`mem-guard: ${line}\n`);
/** What nobody has to know while all goes well: said only with GRB_MEM_GUARD_LOG=1 (owner request 2026-12-26). */
const detail = (line) => process.env.GRB_MEM_GUARD_LOG === "1" && log(line);
/** Why it stopped, in one sentence for people. */
const say = (sentence) => process.stderr.write(`\n${sentence}\n`);
const size = (bytes) =>
	bytes < 1024 ** 3
		? `${Math.round(bytes / 1024 ** 2)} MB`
		: `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** Parse "4G", "512M", "1024", "1.5G" into bytes. Returns null when invalid. */
export function parseLimitBytes(text) {
	if (text == null) return null;
	const m = /^\s*(\d+(?:\.\d+)?)\s*([KMGT])?i?B?\s*$/i.exec(String(text));
	if (!m) return null;
	const n = Number(m[1]);
	if (!Number.isFinite(n) || n <= 0) return null;
	const mult = { B: 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 }[
		(m[2] || "B").toUpperCase()
	];
	return Number.isFinite(mult) ? Math.round(n * mult) : null;
}

export function formatBytes(bytes) {
	const units = ["B", "KiB", "MiB", "GiB", "TiB"];
	let v = bytes;
	let u = 0;
	while (v >= 1024 && u < units.length - 1) {
		v /= 1024;
		u++;
	}
	return u === 0 ? `${v}${units[u]}` : `${v.toFixed(2)}${units[u]}`;
}

function usage(problem) {
	log(problem);
	log("usage: mem-guard.js [--limit 4G] [--label test] [--interval 250] -- <command...>");
	process.exit(64);
}

function parseArgs(argv) {
	const out = {
		limit: DEFAULT_LIMIT_BYTES,
		label: "run",
		interval: DEFAULT_INTERVAL_MS,
		command: [],
	};
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--") {
			out.command = argv.slice(i + 1);
			break;
		}
		if (a === "--limit") {
			const bytes = parseLimitBytes(argv[++i]);
			if (bytes == null) usage(`bad --limit value: ${argv[i]}`);
			if (bytes > HARD_CEILING_BYTES) {
				usage(
					`refusing --limit ${formatBytes(bytes)}: 4 GiB is the hard ceiling (AGENTS.md rule 22) — ` +
						"no Node process or tree may exceed 4 GB of RAM",
				);
			}
			out.limit = bytes;
			continue;
		}
		if (a === "--label") {
			out.label = argv[++i] ?? out.label;
			continue;
		}
		if (a === "--interval") {
			const v = Number(argv[++i]);
			if (!Number.isFinite(v) || v <= 0) usage(`bad --interval value: ${argv[i]}`);
			out.interval = v;
			continue;
		}
		if (a === "--help" || a === "-h") usage("requested help");
		usage(`unknown argument: ${a}`);
	}
	if (out.command.length === 0) usage("no command given after --");
	return out;
}

/** True when a *user* systemd manager is reachable, so --scope with MemoryMax works. */
function systemdUserAvailable() {
	if (process.platform !== "linux") return false;
	const which = spawnSync("sh", ["-c", "command -v systemd-run"], { encoding: "utf8" });
	if (which.status !== 0 || !which.stdout.trim()) return false;
	const manager = spawnSync("systemctl", ["--user", "show-environment"], { stdio: "ignore" });
	if (manager.status !== 0) {
		log("systemd-run present but no user manager (systemctl --user failed) — using RSS watchdog");
		return false;
	}
	return true;
}

/* ──────────────────────────── cgroup path (Linux) ──────────────────────────── */

function runUnderSystemd({ command, limit, label }) {
	detail(
		`${label}: MemoryMax=${limit}B MemorySwapMax=0 OOMPolicy=kill (systemd --user --scope) — ` +
			`hard ceiling ${formatBytes(HARD_CEILING_BYTES)}`,
	);
	const args = [
		"--user",
		"--scope",
		"--quiet",
		`--unit=grb-memguard-${label.replace(/[^a-zA-Z0-9_.-]/g, "-")}-${process.pid}`,
		"-p",
		`MemoryMax=${limit}`,
		"-p",
		"MemorySwapMax=0",
		"-p",
		"OOMPolicy=kill",
		// The scope does not necessarily inherit the caller's environment, and the
		// in-process caps refuse to run unguarded (packages/test-kit/src/env.js). Say it
		// explicitly so the child always sees it.
		"--setenv=GRB_MEM_GUARDED=1",
		"--",
		...command,
	];
	const child = spawn("systemd-run", args, { stdio: "inherit" });
	child.on("error", (err) => {
		log(`failed to exec systemd-run: ${err.message}`);
		process.exit(70);
	});
	child.on("exit", (code, signal) => {
		if (signal) {
			log(`${label}: terminated by ${signal}`);
			process.exit(128 + (signal === "SIGKILL" ? 9 : 15));
		}
		process.exit(code ?? 70);
	});
}

/* ────────────────────── RSS watchdog path (macOS / no cgroups) ────────────────────── */

/** Fast sampling cadence (ms) once the tree is near the ceiling; see `tick`. */
const FAST_INTERVAL_MS = 40;

/**
 * First sample (ms) after spawn, then the cadence doubles while the tree is calm.
 * A synchronous spin can allocate ~GBs per 250 ms window (measured 1.80 GiB on the
 * first sample), so the first look must come much sooner than the steady cadence.
 */
const FIRST_SAMPLE_MS = 60;

/** `ps` snapshot timeout (ms); see sampleTree. */
const PS_TIMEOUT_MS = 5000;

/**
 * Sample the child's whole descendant tree: [pid, rssBytes] rows, closest-first.
 *
 * Descendants are resolved from pid→ppid edges rather than the process group, so a
 * nested mem-guard (which re-detaches its own group) cannot hide its subtree from an
 * outer guard, and a worker that escapes its group is still counted.
 */
function sampleTree(rootPid, includeProcessGroup = false) {
	const res = spawnSync("/bin/ps", ["-A", "-o", "pid=,ppid=,pgid=,rss=,stat="], {
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
		// A failed snapshot still kills the tree (AGENTS.md rule 22), so the timeout bounds a
		// hung `ps`, not a slow one: at 1 s a merely loaded machine (six parallel audit
		// agents) timed out and the guard SIGKILLed a healthy run three times (wave-16 §3.1).
		timeout: PS_TIMEOUT_MS,
	});
	if (res.status !== 0 || !res.stdout) {
		throw new Error(res.error?.message ?? (res.stderr?.trim() || `ps exited ${res.status}`));
	}
	const byParent = new Map();
	const rssOf = new Map();
	const group = [];
	for (const line of res.stdout.split("\n")) {
		const parts = line.trim().split(/\s+/);
		if (parts.length !== 5) continue;
		const [pid, ppid, pgid, rssKb] = parts.slice(0, 4).map(Number);
		if (![pid, ppid, pgid, rssKb].every(Number.isFinite)) continue;
		if (!parts[4].startsWith("Z")) rssOf.set(pid, rssKb * 1024);
		if (includeProcessGroup && pgid === rootPid) group.push(pid);
		const bucket = byParent.get(ppid);
		if (bucket) bucket.push(pid);
		else byParent.set(ppid, [pid]);
	}
	if (!rssOf.has(process.pid)) throw new Error("ps sample does not include the guard");
	const rows = [];
	const seen = new Set();
	const queue = [rootPid, ...group];
	for (let i = 0; i < queue.length; i++) {
		const pid = queue[i];
		if (seen.has(pid)) continue;
		seen.add(pid);
		const rss = rssOf.get(pid);
		if (rss != null) rows.push([pid, rss]);
		for (const child of byParent.get(pid) ?? []) queue.push(child);
	}
	return rows;
}

function runUnderWatchdog({ command, limit, label, interval }) {
	try {
		sampleTree(process.pid);
	} catch (err) {
		log(`${label}: cannot enforce RSS ceiling, command did not start (${err.message})`);
		process.exit(70);
	}
	detail(
		`${label}: RSS watchdog ceiling ${formatBytes(limit)} (no cgroup on ${process.platform}) — ` +
			`whole descendant tree SIGKILLed on breach, sampling every ${interval}ms`,
	);
	const child = spawn(command[0], command.slice(1), { stdio: "inherit", detached: true });
	let settled = false;
	let peak = 0;
	let timer = null;
	let hardStop = null;

	const finish = (code) => {
		if (settled) return;
		settled = true;
		if (timer) clearTimeout(timer);
		if (hardStop) clearTimeout(hardStop);
		if (peak > 0)
			detail(`${label}: peak tree RSS ${formatBytes(peak)} (ceiling ${formatBytes(limit)})`);
		process.exit(code);
	};

	const killTree = (reason, exitCode, rows = []) => {
		if (settled) return;
		let signaled = 0;
		for (const [pid] of [...rows].reverse()) {
			try {
				process.kill(pid, "SIGKILL");
				signaled++;
			} catch (err) {
				if (err.code !== "ESRCH") log(`${label}: SIGKILL pid ${pid} failed: ${err.message}`);
			}
		}
		if (child.pid) {
			try {
				process.kill(-child.pid, "SIGKILL"); // group sweep catches anything spawned meanwhile
				signaled++;
			} catch (err) {
				// macOS answers EPERM for a group whose last processes, stopped just above, are not yet collected
				if (err.code === "EPERM" && signaled > 0)
					detail(`${label}: group ${child.pid} is already gone`);
				else if (err.code !== "ESRCH")
					log(`${label}: SIGKILL of group ${child.pid} failed: ${err.message}`);
			}
		}
		say(`Stopped: ${reason}.`);
		detail(`${label}: successful SIGKILL calls: ${signaled} (group ${child.pid})`);
		finish(exitCode);
	};

	const sampleChild = () => {
		try {
			return sampleTree(child.pid, true);
		} catch (err) {
			// rule 12: exempt, killTree says why
			killTree(`the memory of ${label} could not be measured (${err.message})`, 70);
			return [];
		}
	};

	child.on("error", (err) => {
		log(`failed to exec ${command[0]}: ${err.message}`);
		finish(70);
	});

	child.on("exit", (code, signal) => {
		const finishChild = () => {
			if (signal) {
				say(`Stopped: ${label} was ended by ${signal}.`);
				finish(128 + (osConstants.signals[signal] ?? 15));
				return;
			}
			finish(code ?? 70);
		};
		// Native helpers can be winding down after the leader closes their input.
		// Give them a short grace period with RSS monitoring still active.
		if (!sampleChild().length) {
			finishChild();
			return;
		}
		setTimeout(() => {
			const survivors = sampleChild();
			if (survivors.length)
				killTree(`${label} ended but left programs running, which were closed too`, 70, survivors);
			else finishChild();
		}, WORKER_EXIT_GRACE_MS);
	});

	// Forward terminal signals to the whole tree so Ctrl-C cannot orphan test workers.
	for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
		process.on(sig, () =>
			killTree(
				sig === "SIGINT" ? `${label}, by Ctrl+C` : `${label}, by ${sig}`,
				128 + osConstants.signals[sig],
				sampleChild(),
			),
		);
	}

	// Adaptive cadence (round of 2026-12-08): a synchronous leak can allocate GBs
	// inside one sampling window — an external-only spin measured 1.80 GiB against a
	// 400 MiB ceiling at 250 ms cadence. So: look early, sample hard while the tree is
	// near the ceiling, and settle back to the configured cadence when it is calm.
	const FAST_AT = 0.6;
	const CALM_AT = 0.3;
	const fastInterval = Math.max(FAST_INTERVAL_MS, Math.floor(interval / 6));
	let current = Math.min(interval, FIRST_SAMPLE_MS);

	const tick = () => {
		if (settled) return;
		const rows = sampleChild();
		let next = current;
		if (rows.length) {
			let total = 0;
			for (const [, rss] of rows) total += rss;
			if (total > peak) peak = total;
			if (total > limit) {
				const worst = [...rows]
					.sort((a, b) => b[1] - a[1])
					.slice(0, 5)
					.map(([pid, rss]) => `pid ${pid}=${formatBytes(rss)}`)
					.join(", ");
				detail(`${label}: ${rows.length} processes; largest: ${worst}`);
				const [pid, most] = rows.reduce((a, b) => (b[1] > a[1] ? b : a));
				killTree(
					`${label} used ${size(total)} of memory and may use ${size(limit)}; most of it, ${size(most)}, was in process ${pid}`,
					137,
					rows,
				);
				return;
			}
			if (total >= limit * FAST_AT) next = fastInterval;
			else if (total < limit * CALM_AT)
				next = Math.min(interval, Math.max(FIRST_SAMPLE_MS, next * 2));
			else next = Math.max(fastInterval, Math.floor(next / 2));
		}
		current = next;
		timer = setTimeout(tick, next);
	};
	timer = setTimeout(tick, current);

	const maxMs = Number(process.env.GRB_MEM_GUARD_MAX_MS ?? DEFAULT_MAX_MS);
	if (Number.isFinite(maxMs) && maxMs > 0) {
		hardStop = setTimeout(
			() => killTree(`${label} took longer than ${maxMs / 1000} seconds`, 124, sampleChild()),
			maxMs,
		);
	}
}

/* ──────────────────────────────────── main ──────────────────────────────────── */

function main() {
	const opts = parseArgs(process.argv.slice(2));
	// Every guarded child sees this and may refuse to run without it (rule 22:
	// packages/test-kit/src/env.js exits 70 when a bare `node --test` bypasses the guard).
	// Inherited by the detached-scope and plain spawn paths; the systemd path also
	// passes it explicitly.
	process.env.GRB_MEM_GUARDED = "1";
	if (process.env.GRB_MEM_GUARD === "off") {
		log(
			`!! GUARD DISABLED by GRB_MEM_GUARD=off for ${opts.label}: ${opts.command.join(" ")} ` +
				"(rule 22 violation unless justified)",
		);
		const child = spawn(opts.command[0], opts.command.slice(1), { stdio: "inherit" });
		child.on("error", (err) => {
			log(`failed to exec ${opts.command[0]}: ${err.message}`);
			process.exit(70);
		});
		child.on("exit", (code, signal) => process.exit(signal ? 128 + 9 : (code ?? 70)));
		return;
	}
	if (systemdUserAvailable()) {
		runUnderSystemd(opts);
		return;
	}
	runUnderWatchdog(opts);
}

// Run only when invoked as a script: the guard is also imported by its unit test
// for the `--limit` parser (AGENTS.md rule 8 — every ported piece gets a pin), and
// importing it must not hijack the importing process' argv.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main();
}
