#!/usr/bin/env node
/**
 * mem-guard.mjs — hard memory ceiling for every test/tooling run (AGENTS.md rule 22).
 *
 * Owner hard rule (2026-12-01): **no Node process (or process tree) may ever exceed
 * 4 GB of RAM.** A JS heap flag alone does not cap RSS — Buffers, ArrayBuffers, WASM
 * memory, native handles and child workers all escape `--max-old-space-size`, and this
 * port has repeatedly produced exactly such leaks. So the ceiling is enforced at the
 * **process-tree / cgroup** level by this wrapper, and a breach kills the tree loudly.
 *
 * Usage:
 *   node scripts/mem-guard.mjs [--limit 4G] [--label test] [--interval 250] -- <cmd...>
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
 *   70      the guard itself could not start the child
 *
 * Escape hatch (logged, never silent — rule 12): GRB_MEM_GUARD=off. It exists for a
 * debugged single run; it never becomes how a commit is verified.
 *
 * Termination (rule 21): the watchdog loop is one setInterval whose only exits are the
 * child's 'exit'/'error' events, a breach kill, or the GRB_MEM_GUARD_MAX_MS backstop
 * (default 6 h), so it cannot spin forever if a child is reparented. Each tick does one
 * bounded `ps` sample and walks a tree of at most a few dozen pids.
 */

import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The owner's absolute ceiling: Node must never eat more than 4 GB of RAM. */
export const HARD_CEILING_BYTES = 4 * 1024 ** 3;

const DEFAULT_LIMIT_BYTES = HARD_CEILING_BYTES; // 4 GB — matches MemoryMax=4G
const DEFAULT_INTERVAL_MS = 250;
const DEFAULT_MAX_MS = 6 * 60 * 60 * 1000; // hard stop if the child never reports exit

const log = (line) => process.stderr.write(`mem-guard: ${line}\n`);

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
	log("usage: mem-guard.mjs [--limit 4G] [--label test] [--interval 250] -- <command...>");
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
	log(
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

/**
 * Sample the child's whole descendant tree: [pid, rssBytes] rows, closest-first.
 *
 * Descendants are resolved from pid→ppid edges rather than the process group, so a
 * nested mem-guard (which re-detaches its own group) cannot hide its subtree from an
 * outer guard, and a worker that escapes its group is still counted.
 */
function sampleTree(rootPid) {
	const res = spawnSync("ps", ["-A", "-o", "pid=,ppid=,rss="], {
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
	});
	if (res.status !== 0 || !res.stdout) return [];
	const byParent = new Map();
	const rssOf = new Map();
	for (const line of res.stdout.split("\n")) {
		const parts = line.trim().split(/\s+/);
		if (parts.length < 3) continue;
		const pid = Number(parts[0]);
		const ppid = Number(parts[1]);
		const rssKb = Number(parts[2]);
		if (!Number.isFinite(pid) || !Number.isFinite(ppid) || !Number.isFinite(rssKb)) continue;
		rssOf.set(pid, rssKb * 1024);
		const bucket = byParent.get(ppid);
		if (bucket) bucket.push(pid);
		else byParent.set(ppid, [pid]);
	}
	const rows = [];
	const seen = new Set();
	const queue = [rootPid];
	while (queue.length) {
		const pid = queue.shift();
		if (seen.has(pid)) continue;
		seen.add(pid);
		const rss = rssOf.get(pid);
		if (rss != null) rows.push([pid, rss]);
		for (const child of byParent.get(pid) ?? []) queue.push(child);
	}
	return rows;
}

function runUnderWatchdog({ command, limit, label, interval }) {
	log(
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
		if (timer) clearInterval(timer);
		if (hardStop) clearTimeout(hardStop);
		if (peak > 0)
			log(`${label}: peak tree RSS ${formatBytes(peak)} (ceiling ${formatBytes(limit)})`);
		process.exit(code);
	};

	const killTree = (reason) => {
		if (settled) return;
		// Snapshot first: once the leader dies its children reparent to init and the
		// pid→ppid edges are lost, so killing in reverse order matters.
		const rows = sampleTree(child.pid);
		for (const [pid] of [...rows].reverse()) {
			try {
				process.kill(pid, "SIGKILL");
			} catch (err) {
				if (err.code !== "ESRCH") log(`${label}: SIGKILL pid ${pid} failed: ${err.message}`);
			}
		}
		try {
			process.kill(-child.pid, "SIGKILL"); // group sweep catches anything spawned meanwhile
		} catch (err) {
			if (err.code !== "ESRCH")
				log(`${label}: SIGKILL of group ${child.pid} failed: ${err.message}`);
		}
		log(
			`!! ${label}: ${reason} — LIMIT EXCEEDED, killed ${rows.length} process(es) under ${child.pid}`,
		);
		finish(137);
	};

	child.on("error", (err) => {
		log(`failed to exec ${command[0]}: ${err.message}`);
		finish(70);
	});

	child.on("exit", (code, signal) => {
		if (signal) {
			log(`${label}: child terminated by ${signal}`);
			finish(128 + (signal === "SIGKILL" ? 9 : 15));
			return;
		}
		finish(code ?? 70);
	});

	// Forward terminal signals to the whole tree so Ctrl-C cannot orphan test workers.
	for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
		process.on(sig, () => killTree(`received ${sig}`));
	}

	timer = setInterval(() => {
		if (settled) return;
		const rows = sampleTree(child.pid);
		if (rows.length === 0) return; // ptrace-less race with exit, or the tree is gone
		let total = 0;
		for (const [, rss] of rows) total += rss;
		if (total > peak) peak = total;
		if (total <= limit) return;
		const worst = [...rows]
			.sort((a, b) => b[1] - a[1])
			.slice(0, 5)
			.map(([pid, rss]) => `pid ${pid}=${formatBytes(rss)}`)
			.join(", ");
		log(
			`${label}: tree RSS ${formatBytes(total)} > ceiling ${formatBytes(limit)} ` +
				`(${rows.length} procs; top: ${worst})`,
		);
		killTree("RSS ceiling breach");
	}, interval);

	const maxMs = Number(process.env.GRB_MEM_GUARD_MAX_MS ?? DEFAULT_MAX_MS);
	if (Number.isFinite(maxMs) && maxMs > 0) {
		hardStop = setTimeout(() => killTree(`no exit reported within ${maxMs}ms`), maxMs);
	}
}

/* ──────────────────────────────────── main ──────────────────────────────────── */

function main() {
	const opts = parseArgs(process.argv.slice(2));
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
