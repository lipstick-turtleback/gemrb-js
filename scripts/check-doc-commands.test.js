// Pins for scripts/check-doc-commands.mjs.
//
// A page that tells the reader to run something makes a claim about the tree. Nothing checked
// it, and the tree carried one `npm run` name that no longer existed plus eight `scripts/*.mjs`
// paths named as evidence and since deleted. The gate must (a) see the real tree clean, (b)
// report a stale name with its page and line, (c) leave history alone, and (d) stay honest when
// a line marks the command as retired.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
	chainGates,
	chainSteps,
	checkDocCommands,
	checkGateTable,
	checkShellPrograms,
	checkStepClaims,
	FLOOR,
	GATE_FLOOR,
	ROOT,
	SHELL_FLOOR,
	STEP_FLOOR,
	sameStep,
	stepLabel,
	stepPath,
	tableStep,
} from "./check-doc-commands.mjs";

/** A throwaway tree with the given relative files. */
function tree(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-doccmd-"));
	for (const [path, body] of Object.entries(files)) {
		const target = join(root, path);
		mkdirSync(join(target, ".."), { recursive: true });
		writeFileSync(target, body);
	}
	return root;
}

const PACKAGE = JSON.stringify({ scripts: { check: "x", "test:docs": "y" } });
test("the real docs tree names only commands that exist", () => {
	const report = checkDocCommands();
	assert.ok(
		report.commands >= FLOOR,
		`the scan sees ${report.commands} command claims (floor ${FLOOR}) — a broken scanner must not look clean`,
	);
	assert.deepEqual(report.missing, []);
});

test("a stale npm script and a deleted scripts/ path are reported with page and line", () => {
	const root = tree({
		"package.json": PACKAGE,
		"scripts/real.mjs": "// real\n",
		"docs/page.md":
			"ok npm run check\n\nnpm run gone:away\nsee scripts/real.mjs and `scripts/gone.mjs`\n",
	});
	try {
		const report = checkDocCommands(root);
		assert.equal(report.pages, 1);
		assert.deepEqual(
			report.missing.map((m) => [m.line, m.name, m.kind]),
			[
				[3, "npm run gone:away", "npm"],
				[4, "scripts/gone.mjs", "path"],
			],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("history keeps its dead commands, and a line may mark a command retired", () => {
	const root = tree({
		"package.json": PACKAGE,
		"docs/engine/archive/old.md": "npm run test:e2e\nsee scripts/probe-gone.mjs\n",
		"docs/engine/decisions.md": "npm run test:e2e\n",
		"docs/engine/found-issues-archive.md": "see scripts/probe-gone.mjs\n",
		"docs/live.md":
			"npm run test:e2e — retired, e2e is skipped (rule 8)\nsee scripts/gone.mjs, removed in round 900\n",
	});
	try {
		assert.deepEqual(checkDocCommands(root).missing, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a command claim inside a code fence is checked too", () => {
	const root = tree({
		"package.json": PACKAGE,
		"docs/page.md": "```sh\nnpm run check\nnpm run missing:name\n```\n",
	});
	try {
		assert.deepEqual(
			checkDocCommands(root).missing.map((m) => m.name),
			["npm run missing:name"],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

// ── the gate table in docs/engine/README.md ─────────────────────────────────────────────────
// The table is the reader's map from "what is gated" to "which gate". It cannot live in
// packages/engine-docs/test/ (coverage.js refuses a test with no mechanics page), so its consistency rule lives
// here: every gate in the `check` chain has a row, and every test a row names exists.

const TABLE = "docs/engine/README.md";

// ── the program word inside a shell fence (found-issues DOC-BIN-1) ──────────────────────────
// The npm and path rules cannot see the program a fence starts with, which is how a page
// printed `grb find RNDMAGIC` for months while this gate said "0 stale". Only explicitly
// labelled shell fences are read; unlabelled ones are prose, tables and transcripts.

test("the real docs tree starts every shell command with a program a reader has", () => {
	const report = checkShellPrograms();
	assert.ok(
		report.words >= SHELL_FLOOR,
		`the fence scan sees ${report.words} program word(s) (floor ${SHELL_FLOOR}) — a broken parser must not look clean`,
	);
	assert.deepEqual(report.problems, []);
});

test("a phantom binary in a shell fence is reported with its page and line", () => {
	const root = tree({
		"package.json": PACKAGE,
		"docs/page.md": "```sh\ngrb find RNDMAGIC\n```\n",
	});
	try {
		assert.deepEqual(
			checkShellPrograms(root).problems.map((p) => `${p.page}:${p.line}:${p.word}`),
			["docs/page.md:2:grb"],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("an optional tool needs a requires line, and an unlabelled fence is prose", () => {
	const root = tree({
		"package.json": PACKAGE,
		"docs/a.md": "```sh\nrg -n foo docs/\n```\n",
		"docs/b.md": "```sh\n# requires: rg\nrg -n foo docs/\n```\n",
		"docs/c.md": "```\ngrb find x\n```\n",
	});
	try {
		assert.deepEqual(
			checkShellPrograms(root).problems.map((p) => `${p.page}:${p.line}`),
			["docs/a.md:2"],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("continuations, prompts, VAR=value prefixes and separators resolve to the real program", () => {
	const root = tree({
		"package.json": PACKAGE,
		"docs/page.md":
			'```sh\n$ GRB_DEV_GAME="/a path/game" npm run check \\\n  -- --flag\ngrep -n x f | wc -l\n```\n',
	});
	try {
		const report = checkShellPrograms(root);
		assert.equal(report.words, 3, "npm, grep and wc are the three programs");
		assert.deepEqual(report.problems, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

/** The chain a step-claim fixture resolves against: two gates, in order. */
const STEP_PACKAGE = JSON.stringify({
	scripts: {
		check:
			"node --max-old-space-size=1024 scripts/check-alpha.mjs && node --max-old-space-size=1024 scripts/check-beta.mjs",
	},
});

test("a prose `chain step N` is judged against the chain, and the nearest gate owns the claim", () => {
	// world-law's hole 2: 5 claims, 3 of them one off, because the gate table's order is checked but
	// a prose number was not. The claim belongs to the gate named nearest *before* it — a sentence may
	// name three gates and then say "`check-span-edges` (chain step 17)".
	const root = tree({
		"package.json": STEP_PACKAGE,
		"docs/guide.md": [
			"A correctly numbered claim: `check-beta` (chain step 2).",
			"A wrong one: `check-alpha` (chain step 9).",
			"Two gates on one line, and the claim is the second: `check-alpha` and `check-beta` (chain step 2).",
			"A bare algorithm step 3 names no gate and is left alone.",
		].join("\n"),
	});
	try {
		const result = checkStepClaims(root);
		assert.equal(result.claims, 3, "three claims name a gate");
		assert.deepEqual(
			result.problems.map(
				(problem) => `${problem.gate}: said ${problem.said}, is ${problem.actual}`,
			),
			["check-alpha: said 9, is 1"],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the step scan has a floor, so a broken walk cannot report a clean tree", () => {
	// Measured on the real tree: 2 claims resolve. A page set that names no gate must trip the floor
	// rather than pass silently.
	const root = tree({
		"package.json": STEP_PACKAGE,
		"docs/guide.md": "A bare algorithm step 3, and a plan's step 7.",
	});
	try {
		const result = checkStepClaims(root);
		assert.equal(result.claims, 0);
		assert.ok(result.claims < STEP_FLOOR, "the floor is what turns an empty scan red");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a parenthesised `(step N)` is judged where it follows its gate, and left alone where it does not", () => {
	// world-law's hole 3: the short shape is how half the pages write the claim, and it was not in the
	// scan at all. It is a chain claim only *after* a gate name — "the roll (step 4)" is an algorithm
	// step that happens to share a line with a gate mentioned in prose.
	const root = tree({
		"package.json": STEP_PACKAGE,
		"docs/guide.md": [
			"Judge a short claim: `check-beta` (step 2).",
			"A wrong short claim: `check-alpha` (step 7).",
			"An algorithm step near a gate: `check-alpha` runs first; the roll (step 4) comes after.",
		].join("\n"),
	});
	try {
		const result = checkStepClaims(root);
		assert.equal(result.claims, 2, "only the short shapes that follow a gate are claims");
		assert.deepEqual(
			result.problems.map(
				(problem) => `${problem.gate}: said ${problem.said}, is ${problem.actual}`,
			),
			["check-alpha: said 7, is 1"],
		);
		assert.deepEqual(
			result.unjudged.map((row) => `${row.line}: ${row.reason}`),
			["3: the parenthesised step does not follow a gate name"],
			"an unjudgeable shape is printed, never a silent pass (rule 12)",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a gate quoted inside a longer span and an npm alias both resolve to their chain step", () => {
	// world-law's holes 1 and 4: `check:decisions` names no file, so the claim was skipped instead of
	// judged, and a gate written inside a longer span (`npm run check:beta`) was not seen at all.
	const root = tree({
		"package.json": JSON.stringify({
			scripts: {
				check:
					"node --max-old-space-size=1024 scripts/check-alpha.mjs && node --max-old-space-size=1024 scripts/check-beta.mjs",
				"check:beta": "node scripts/check-beta.mjs",
			},
		}),
		"docs/guide.md": [
			"The alias judges: `npm run check:beta` (chain step 2).",
			"A wrong alias: `check:beta` (chain step 5).",
			"A wrong file name: `scripts/check-alpha.mjs` (chain step 4).",
		].join("\n"),
	});
	try {
		const result = checkStepClaims(root);
		assert.equal(result.claims, 3, "an alias and a quoted file both resolve");
		assert.deepEqual(
			result.problems.map(
				(problem) => `${problem.gate}: said ${problem.said}, is ${problem.actual}`,
			),
			["beta: said 5, is 2", "check-alpha.mjs: said 4, is 1"],
		);
		assert.deepEqual(result.unjudged, [], "nothing here is unjudgeable");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a wrong step number in the log is history, never a failure and never a silent pass", () => {
	// Rule 7: the log is append-only. `check-decisions-log` forces the archival move; rewriting a past
	// entry to satisfy a gate would destroy the evidence the gate exists to keep. So the drift is
	// reported in its own bucket, and a live page with the same drift still fails.
	const root = tree({
		"package.json": STEP_PACKAGE,
		"docs/engine/decisions.md": "An entry that said `check-alpha` (chain step 9) at the time.",
		"docs/guide.md": "A live page that says `check-alpha` (chain step 9) today.",
	});
	try {
		const result = checkStepClaims(root);
		assert.equal(result.claims, 2);
		assert.deepEqual(
			result.history.map((row) => row.file),
			["docs/engine/decisions.md"],
		);
		assert.deepEqual(
			result.problems.map((row) => row.file),
			["docs/guide.md"],
			"the same wrong number is a failure only where it is not history",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a step claim that names no gate is listed as unjudged, not counted as correct", () => {
	// The wave-32 shape: a sentence said "chain step 24" and the program it meant was never named, so
	// nothing could check it. Counting it as a pass would be the silent hole the scan exists to close.
	const root = tree({
		"package.json": STEP_PACKAGE,
		"docs/guide.md": "A doc test-name gate (chain step 24) is what the sentence meant.",
	});
	try {
		const result = checkStepClaims(root);
		assert.equal(result.claims, 0);
		assert.equal(result.unnamed, 1);
		assert.deepEqual(
			result.unjudged.map((row) => row.reason),
			["no gate named"],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
