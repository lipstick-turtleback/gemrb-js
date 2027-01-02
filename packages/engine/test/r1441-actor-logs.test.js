// r1441 — rule-12: seven Actor.cpp guard logs that were silent `return`s/defaults in
// Actor.js are restored verbatim (owner "Actor"): Unhandled SPL type (Actor.cpp:5277),
// Unknown attack stance (playSwingSound, :4958), Cannot determine 2DA rowcount
// (getSoundFrom2DA, :8954), Cannot determine INI entry (getSoundFromINI, :9021),
// Modal Spell Effect was not set (updateModalState, :8035), Missing or invalid wielded
// weapon item (isDualWielding, :6377), Failed to create effect copy (applyEffectCopy,
// :11634). boot.js's featreq log now passes the translated stat (Actor.cpp:1886).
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
import { IE_SPL } from "@gemrb-js/formats/core/Spell.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { Actor } from "../src/index.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("r1441 getBaseCasterLevel logs Unhandled SPL type for non-innate unknowns (Actor.cpp:5277)", () => {
	const a = new Actor({});
	const { lines } = capture(() => a.getBaseCasterLevel(99));
	assert.ok(
		lines.some((l) => l === "WARNING [Actor] Unhandled SPL type 99, using average casting level!"),
		JSON.stringify(lines),
	);
	// innate (IE_SPL.INNATE) stays silent upstream
	const quiet = capture(() => a.getBaseCasterLevel(IE_SPL.INNATE));
	assert.ok(
		!quiet.lines.some((l) => l.includes("Unhandled SPL type")),
		JSON.stringify(quiet.lines),
	);
});

test("r1441 getSoundFrom2DA default logs Cannot determine 2DA rowcount (Actor.cpp:9012)", () => {
	const a = new Actor({
		gameData: {
			loadTable: () => ({ getColumnCount: () => 1, queryField: () => "*" }),
		},
	});
	a.getAnims = () => ({ ResRefBase: "XXXX" });
	a.Modified[146] = 0x1234; // IE_ANIMATION_ID slot value is irrelevant to the default arm
	const sound = { ref: "" };
	const { lines, result } = capture(() => a.getSoundFrom2DA(sound, 9999));
	assert.equal(result, false);
	assert.ok(
		lines.some((l) =>
			l.startsWith("WARNING [Actor] Cannot determine 2DA rowcount for index 0 for"),
		),
		JSON.stringify(lines),
	);
});

test("r1441 getSoundFromINI default logs Cannot determine INI entry (Actor.cpp:9093)", () => {
	const a = new Actor({});
	const sound = { ref: "" };
	const { lines, result } = capture(() => a.getSoundFromINI(sound, 9999));
	assert.equal(result, false);
	assert.ok(
		lines.some(
			(l) => l === "WARNING [Actor] Cannot determine INI entry for index 9999 for , let us know!",
		),
		JSON.stringify(lines),
	);
});

test("r1441 updateModalState logs Modal Spell Effect was not set! (Actor.cpp:8075)", () => {
	const a = new Actor({ game: {}, attackRoundSize: 6 });
	a.setScriptName("Bard");
	a.Modal.State = Modal.BattleSong;
	a.Modal.LastApplyTime = 0;
	a.Modal.Spell = "";
	const { lines } = capture(() => a.updateModalState(6));
	assert.ok(
		lines.some((l) => l === "WARNING [Actor] Modal Spell Effect was not set! Bard, state 1"),
		JSON.stringify(lines),
	);
	assert.equal(a.Modal.Spell, "*");
});

test("r1441 isDualWielding logs Missing or invalid wielded weapon item (Actor.cpp:6417)", () => {
	const a = new Actor({ gameData: { getItem: () => null } });
	a.inventory.getUsedWeapon = () => ({ item: { ItemResRef: "SWORD99" }, slot: 3 });
	const { lines, result } = capture(() => a.isDualWielding());
	assert.equal(result, 0);
	assert.deepEqual(lines, ["WARNING [Actor] Missing or invalid wielded weapon item: SWORD99!"]);
});

test("r1441 playSwingSound default logs Unknown attack stance (Actor.cpp:4996)", () => {
	const a = new Actor({
		gameData: {
			loadTable: () => ({ getColumnCount: () => 1, queryField: () => "*" }),
		},
		playSound: () => {},
	});
	a.getAnims = () => ({ ResRefBase: "XXXX" });
	a.getStance = () => 99; // unknown stance
	const { lines } = capture(() => a.playSwingSound({}));
	assert.ok(
		lines.some((l) => l.startsWith("WARNING [Actor] Unknown attack stance detected (99) for")),
		JSON.stringify(lines),
	);
});

test("r1441 applyEffectCopy else logs Failed to create effect copy (Actor.cpp:11708)", () => {
	const a = new Actor({});
	a.fxqueue = {
		svc: () => ({ resolveEffect: () => 0 }),
		createEffectCopy: () => null,
		applyEffect() {},
	};
	const { lines } = capture(() =>
		a.applyEffectCopy({}, { Name: "FX99" }, { getName: () => "OWNER" }, 0, 0),
	);
	assert.ok(
		lines.some(
			(l) => l === "ERROR [Actor] Failed to create effect copy for FX99! Target: , Owner: OWNER",
		),
		JSON.stringify(lines),
	);
});
