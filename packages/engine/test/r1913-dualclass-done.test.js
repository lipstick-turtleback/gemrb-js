// r1913 — DCMainDonePress's window tail (DualClass.py:144–245), hoisted to
// `dcMainDonePressIn` with every effect injected. The round's fix: `:240`'s
// `GUIREC.UpdateActorDescription (GemRB.GetView ("WIN_TOP"))` was missing entirely, so a
// dual-classed character kept its old class description on the record sheet.
// The pins are the *order*: validate → profs save → priest grant → skills save → dump → refresh →
// close, and that a refused switch stops before any of the later steps.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE_SPELL_TYPE_PRIEST } from "../src/core/Spellbook.js";
import { dcMainDonePressIn } from "../src/GUIScripts/DualClass.js";

let sink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level > LogLevel.WARNING) return;
		sink?.push([msg.owner, msg.message]);
	},
	flush() {},
});

function harness({
	switchOk = true,
	priestMask = 0x4000,
	topWindow = true,
	className = "CLERIC",
} = {}) {
	const log = [];
	const state = {
		className,
		newMageSpells: 1,
		newPriestMask: priestMask,
		window: { close: () => log.push("window.close") },
		pc: { spellbook: { setMemorizableSpellsCount: (...a) => log.push(["memorizable", ...a]) } },
		svc: { name: "svc" },
		profsSel: { save: (pc) => log.push(["profs.save", pc === state.pc]) },
		skillsSel: { save: (pc) => log.push(["skills.save", pc === state.pc]) },
	};
	const deps = {
		dualClass: (pc, name, opts) => {
			log.push(["dualClass", name, opts.newMageSpells]);
			if (switchOk) {
				opts.saveProfs(pc);
				opts.grantSpells(pc, name);
				opts.saveSkills(pc);
				opts.dumpItems(pc);
			}
			return { ok: switchOk, reason: switchOk ? undefined : "bad-choice" };
		},
		learnPriest: (...a) => log.push(["learnPriest", ...a.slice(1)]),
		dumpItems: (pc) => log.push(["dump", pc === state.pc]),
		updateRecord: (records, pc) => log.push(["record", records, pc === state.pc]),
		topWindow: () => (topWindow ? "WIN_TOP" : null),
	};
	return { state, deps, log };
}

/** Awaits the work *inside* the capture window — the tail is async, so a sync wrapper would
 * tear the sink down before any log line is written. */
async function withLogs(fn) {
	const saved = getMainLogLevel();
	const logs = [];
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	sink = logs;
	try {
		await fn();
		return logs;
	} finally {
		sink = null;
		setMainLogLevel(saved);
	}
}

test("the tail runs in upstream's order and refreshes the record sheet (:148–240)", async () => {
	const h = harness();

	const completed = await dcMainDonePressIn(h.state, h.deps);

	assert.equal(completed, true, "a completed switch reports completion (so the flow resets)");
	assert.deepEqual(h.log, [
		["dualClass", "CLERIC", true],
		["profs.save", true],
		["learnPriest", 1, 0x4000, h.state.svc],
		["memorizable", 1, IE_SPELL_TYPE_PRIEST, 0],
		["skills.save", true],
		["dump", true],
		["record", "WIN_TOP", true],
		"window.close",
	]);
});

test("no priest table means no grant and no priest slot (:179–182)", async () => {
	const h = harness({ priestMask: 0 });

	await dcMainDonePressIn(h.state, h.deps);

	assert.equal(
		h.log.some((e) => Array.isArray(e) && e[0] === "learnPriest"),
		false,
	);
	assert.equal(
		h.log.some((e) => Array.isArray(e) && e[0] === "memorizable"),
		false,
	);
	assert.equal(h.log.at(-1), "window.close", "the rest still runs");
});

test("a refused switch stops before the dump, the refresh and the close (:156)", async () => {
	const h = harness({ switchOk: false });

	let completed;
	const logs = await withLogs(async () => {
		completed = await dcMainDonePressIn(h.state, h.deps);
	});

	assert.equal(completed, false, "a refusal must NOT reset the flow — the window stays open");
	assert.deepEqual(h.log, [["dualClass", "CLERIC", true]], "nothing after the refusal");
	assert.ok(
		logs.some(([, msg]) => /class switch refused \(bad-choice\)/.test(msg)),
		"the refusal is logged (rule 12)",
	);
});

test("no class picked is refused before anything is saved or switched (:145–147)", async () => {
	const h = harness({ className: "" });

	assert.equal(await dcMainDonePressIn(h.state, h.deps), false, "nothing was done");
	assert.deepEqual(h.log, []);
});

test("a missing WIN_TOP skips only the refresh and says so (rule 12)", async () => {
	const h = harness({ topWindow: false });

	const logs = await withLogs(() => dcMainDonePressIn(h.state, h.deps));

	assert.equal(
		h.log.some((e) => Array.isArray(e) && e[0] === "record"),
		false,
	);
	assert.equal(h.log.at(-1), "window.close", "the window still closes");
	assert.ok(
		logs.some(([, msg]) => /WIN_TOP is unavailable/.test(msg)),
		"the stale sheet is reported, not silent",
	);
});

test("a missing flow is a no-op", async () => {
	await assert.doesNotReject(() => dcMainDonePressIn(null));
});
