// r1336 pins: the GameScript.h residue census. Every link symbol in upstream
// GameScript.cpp's trigger/action/object/IDS tables (1189 names) must resolve to an
// engine-registered link (template-generated entries like `${ord}nearest` expand at
// module load; EE synonyms resolve through actionAliases). Reads the oracle checkout
// like the other _blobs_-backed tests; see decisions.md r1336.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { dialogActionLinks, dialogTriggerLinks } from "../src/core/GameScript/DialogLinks.js";
import { journalActionLinks } from "../src/core/GameScript/JournalLinks.js";
import {
	actionLinks,
	idsLinks,
	objectLinks,
	triggerLinks,
} from "../src/core/GameScript/ScriptLinks.js";
import { actionAliases } from "../src/core/GameScript/ScriptTables.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { travelActionLinks } from "../src/core/GameScript/TravelLinks.js";
import { variableActionLinks, variableTriggerLinks } from "../src/core/GameScript/VariableLinks.js";

const ORACLE = new URL(
	"../../../_blobs_/gemrb-master/gemrb/core/GameScript/GameScript.cpp",
	import.meta.url,
).pathname;

function engineLinkNames() {
	const names = new Set();
	for (const arr of [
		triggerLinks,
		statTriggerLinks,
		variableTriggerLinks,
		dialogTriggerLinks,
		actionLinks,
		actionLinksBatch,
		variableActionLinks,
		dialogActionLinks,
		journalActionLinks,
		travelActionLinks,
		objectLinks,
		idsLinks,
	]) {
		for (const e of arr) names.add(String(e[0]).toLowerCase());
	}
	for (const alias of actionAliases.keys()) names.add(alias);
	return names;
}

function upstreamLinkNames() {
	const cpp = readFileSync(ORACLE, "utf8");
	// Case-insensitive: the actionnames table carries mixed-case oddities like
	// "createvisualeffectobjectSticky" (GameScript.cpp:599) that a lowercase-only
	// pattern silently skipped (round 1461). FindLink compares case-insensitively
	// (GameScript.cpp:1284–1298), so the engine registers the lowercased symbol.
	return new Set([...cpp.matchAll(/\{\s*"([A-Za-z0-9_]+)"/g)].map((m) => m[1].toLowerCase()));
}

test("every upstream GameScript.cpp link symbol resolves to an engine link (r1336 census)", () => {
	const upstream = upstreamLinkNames();
	const engine = engineLinkNames();
	const missing = [...upstream].filter((n) => !engine.has(n));
	assert.ok(upstream.size > 1100, `oracle table parsed (${upstream.size} names)`);
	assert.deepEqual(missing, [], `unregistered upstream symbols: ${missing.join(" ")}`);
});

// Port-only action names, each a recorded deviation (docs/engine/decisions.md r1744 S6-02):
// GemRB leaves these EE actions unbound (Actions.cpp:7884–7890,7947–7952 print "Couldn't
// assign function"); the port binds them so BG2:EE scripts load without that warning.
const PORT_ONLY_LINKS = new Set([
	"continuegame", // IESDP: clears the Last Save in baldur.lua — host menu state
	"disableai", // IESDP: toggles creature scripts; cutscenes already suppress them
	"waitforvoicechannel", // no voice channel is modelled (audio is a host seam)
	"playsoundthroughvoice", // through the speaker's voice channel = speech playback
	"playdeadinterruptible", // upstream registers only the "playdeadinterruptable" spelling
	// PSTEE-5 (decisions.md 2026-12-14): PST:EE's names for handlers GemRB already has.
	"nearsavedlocationpst", // classic PST's NearSavedLocation(I:Range*) (Triggers.cpp:1660)
	"startcutscenepst", // IESDP 459-pstee: works like StartCutSceneEx → StartCutScene
	// PST:EE-only actions and trigger with no GemRB handler (PSTEE-16, rule-25 port deviations;
	// audit-pstee-only-actions-2026-12-14.md): built from IESDP + the nearest GemRB mechanism.
	"destroyitemobject", // IESDP 455-pstee: DestroyPartyItem's All rule on one target
	"partyscriptsactive", // PST:EE trigger 0x40FC: the CS_PARTY_AI toggle (Game.h:68)
	"randomface", // IESDP 415-pstee: Face's -1 branch (Actions.cpp:1800)
	"randomruncontinuous", // IESDP 402-pstee: RandomWalkContinuous with RunToPoint
	"runtoobjectfollow", // IESDP 397-pstee: FollowCreature with IF_RUNNING
	"runtosavedplace", // IESDP 460-pstee: RunToSavedLocation with no object
	"setportalcursor", // IESDP 393-pstee: PORTAL_CURSOR/PORTAL_TRAVEL bits (Actions.cpp:6642–6685)
	"setrenderable", // IESDP 467-pstee: draw-only hide (Actor.renderable)
	"showfirsttimehelp", // IESDP 468-pstee: undocumented tutorial popup, logged no-op
]);

test("no port-only link names beyond the documented allow-list (S6-09 reverse census)", () => {
	const upstream = upstreamLinkNames();
	const engine = engineLinkNames();
	const extra = [...engine].filter((n) => !upstream.has(n) && !PORT_ONLY_LINKS.has(n)).sort();
	assert.deepEqual(extra, [], `port-only symbols: ${extra.join(" ")}`);
	// and the allow-list stays honest: each entry must still be registered
	for (const name of PORT_ONLY_LINKS) assert.ok(engine.has(name), `${name} still registered`);
});

test("engine registers the ordinal/Player template families the header declares (GameScript.h)", () => {
	const engine = engineLinkNames();
	for (const ord of [
		"second",
		"third",
		"fourth",
		"fifth",
		"sixth",
		"seventh",
		"eighth",
		"ninth",
		"tenth",
	]) {
		for (const suffix of [
			"nearest",
			"nearestdoor",
			"nearestenemyof",
			"farthestenemyof",
			"nearestenemyoftype",
			"nearestmygroupoftype",
			"nearestallyof",
		]) {
			assert.ok(engine.has(`${ord}${suffix}`), `${ord}${suffix}`);
		}
	}
	for (let i = 1; i <= 10; i++) {
		assert.ok(engine.has(`player${i}`), `player${i}`);
		assert.ok(engine.has(`player${i}fill`), `player${i}fill`);
		assert.ok(engine.has(`partyslot${i}`), `partyslot${i}`);
	}
});

test("GameScript class methods live in GameScript.js (ScriptRuntime) / ParseBCS.js", () => {
	const gs = readFileSync(
		new URL("../src/core/GameScript/GameScript.js", import.meta.url).pathname,
		"utf8",
	);
	const parse = readFileSync(
		new URL("../src/core/GameScript/ParseBCS.js", import.meta.url).pathname,
		"utf8",
	);
	for (const m of [
		"update",
		"evaluateAllBlocks",
		"executeString",
		"evaluateString",
		"executeAction",
		"cacheScript",
		"getName",
	]) {
		assert.match(gs, new RegExp(`\\b${m}\\b`, "i"), `GameScript.js: ${m}`);
	}
	for (const m of ["readResponseBlock", "readResponseSet", "readResponse"]) {
		assert.match(parse, new RegExp(`\\b${m}\\b`), `ParseBCS.js: ${m}`);
	}
});

test("a fresh ScriptRuntime rolls for StartRandomTimer / SetGlobalRandom (S6-04)", async () => {
	const { ScriptRuntime } = await import("../src/core/GameScript/GameScript.js");
	const { roll: coreRoll } = await import("../src/core/RNG.js");
	const runtime = new ScriptRuntime({});
	// core->Roll is a constructor default now (Interface.cpp:2250–2265), so a runtime
	// built outside boot still has the dice limb instead of silently producing 0.
	assert.equal(runtime.roll, coreRoll);
	const timers = [];
	const sender = { startTimer: (id, value) => timers.push([id, value]) };
	const actions = new Map(
		[...actionLinks, ...actionLinksBatch].map((entry) => [entry[0], entry[1]]),
	);
	// StartRandomTimer(1, 3, 7) → Roll(1, 7 - 3, 7 - 1) ∈ [1..4] + 6
	for (let i = 0; i < 24; i++) {
		actions.get("startrandomtimer")(
			sender,
			{ int0Parameter: 1, int1Parameter: 3, int2Parameter: 7 },
			runtime,
		);
	}
	assert.equal(timers.length, 24);
	for (const [id, value] of timers) {
		assert.equal(id, 1);
		assert.ok(value >= 7 && value <= 10, `StartRandomTimer rolled ${value}`);
	}
	const values = new Set(timers.map(([, value]) => value));
	assert.ok(values.size > 1, "the roll is not a constant");
});

test("SetGlobalRandom picks the dice limb or the randomNumValue residue (Actions.cpp:113–125)", () => {
	const handler = Object.fromEntries(variableActionLinks).setglobalrandom;
	const calls = [];
	const runtime = (extra) => ({
		variables: {
			setVariable(...args) {
				calls.push(args);
			},
		},
		...extra,
	});
	const act = (o) => ({ string0Parameter: "v", resref1Parameter: "R", ...o });

	// int2 != 0 → Roll(int0, int1, int2) ("dice" limb).
	const rolled = runtime({ roll: (a, b, c) => 1000 + a * 100 + b * 10 + c });
	handler(null, act({ int0Parameter: 1, int1Parameter: 6, int2Parameter: 3 }), rolled);
	assert.deepEqual(calls.pop(), [null, "v", 1163, "R"], "roll args in (dice, size, add) order");

	// int2 == 0 → (randomNumValue % max) + int0.
	const residue = runtime({ randomNumValue: 7, roll: () => assert.fail("no dice limb") });
	handler(null, act({ int0Parameter: 1, int1Parameter: 6, int2Parameter: 0 }), residue);
	assert.deepEqual(calls.pop(), [null, "v", 2, "R"], "7 % 6 = 1, + 1");

	// max <= 0 with no dice limb writes 0 rather than a negative residue.
	const empty = runtime({ randomNumValue: 5, roll: () => assert.fail("no dice limb") });
	handler(null, act({ int0Parameter: 9, int1Parameter: 3, int2Parameter: 0 }), empty);
	assert.deepEqual(calls.pop(), [null, "v", 0, "R"]);
});
