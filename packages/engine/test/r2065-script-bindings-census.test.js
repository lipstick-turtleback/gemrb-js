// r2065 pins: the real-data action/trigger binding census on stock BG2:EE IDS tables.
//
// SetupActions / SetupTriggers (GameScript.cpp:1383–1553) walk the AG_IDS row list and
// fill a fixed dispatch array (MAX_ACTIONS / MAX_TRIGGERS); a row whose symbol has no
// registered link stays a hole and upstream logs it (GameScript.cpp:1443,1498,1550
// "Couldn't assign function to {}"). SetupOverrideActions / SetupOverrideTriggers
// (GameScript.cpp:1555–1635) repeat the walk for the override table. r1336 pinned the
// *symbol* census (every upstream GameScript.cpp link name resolves to an engine link);
// this test pins the other side — how those links bind against the *shipped* EE data.
//
// The four unbound rows are upstream parity, not port gaps: FindLink
// (GameScript.cpp:1285–1297) matches when the *link* name starts with the IDS symbol
// name up to its "(", so a row can only bind to a link at least as long as its symbol.
//   • 37 FollowPath(P:*)            — no upstream link contains "followpath".
//   • 93 LeaveAreaName(O:Target*,P:Point*) — upstream registers "leavearea" (:779),
//     which is *shorter* than the symbol, so the prefix compare fails upstream too.
//   • 399 ApplySpellPointRes(...)   — no upstream link contains "applyspellpointres";
//     the row exists in both Action.IDS and the override table, hence two diagnostics.
// Local-only, gitignored data; enabled by packages/test-kit/src/env.js (GRB_TEST_EE=1 default).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

/** Boot BG2:EE headlessly and keep every diagnostics line the script setup emits.
 * `message` matters: CheckSynonym (GameScript.cpp:1373–1381) and the EE RestPartyEx
 * supersede both log at that level, so a warning/error-only capture would silently
 * "pass" the synonym clause below. */
async function bootCapture() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const lines = [];
	const record =
		(level) =>
		(...args) =>
			lines.push(`${level} ${args.join(" ")}`);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: record("warning"),
			error: record("error"),
			message: record("message"),
			debug() {},
			once() {},
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	return { rt: eng.game.services.scriptRuntime, lines };
}

/** `action:37:followpath` / `override action:93:leaveareaname` — kind, id, symbol. */
function unboundRows(lines) {
	const rows = [];
	for (const line of lines) {
		const m = /Couldn't assign function to (override )?(action|trigger): (\d+) (\S+)$/.exec(line);
		if (m) rows.push(`${m[1] ? "override " : ""}${m[2]}:${m[3]}:${m[4]}`);
	}
	return rows.sort();
}

test("stock BG2:EE leaves exactly the upstream-unbindable rows unbound", {
	skip,
}, async () => {
	const { rt, lines } = await bootCapture();
	// Both dispatch arrays are sized MAX_ACTIONS / MAX_TRIGGERS and indexed by the IDS
	// opcode, so their length is the highest bound id + 1, not the row count.
	assert.ok(rt.actions.length > 400, `action dispatch array is allocated (${rt.actions.length})`);
	assert.ok(
		rt.triggers.length > 200,
		`trigger dispatch array is allocated (${rt.triggers.length})`,
	);

	// Ratchet floors: the measured stock-EE binding counts. A new link raises them; a
	// lost handler family (a dropped registration, a broken template expansion) trips.
	const actions = rt.actions.filter(Boolean).length;
	const triggers = rt.triggers.filter(Boolean).length;
	// r2126: 392, not 395 — `continuegame` (406), `disableai` (390) and `waitforvoicechannel` (470)
	// are unbound again, so the dispatcher's unknown-action arm answers them as upstream does
	// (PARTY-AI-ACTIONS-2). The floor only falls when a binding is deliberately retired.
	assert.ok(actions >= 392, `bound actions ${actions} (>= 392)`);
	assert.ok(triggers >= 244, `bound triggers ${triggers} (>= 244)`);

	// W17-S6-09: printFunction prints the symbol whole — fmt's width equals the paren index,
	// so it never truncates and the parameter list stays (GameScript.cpp:1323–1331).
	assert.deepEqual(unboundRows(lines), [
		"action:37:followpath()",
		// r2126: the three names BG2:EE declares and the oracle's table lacks are unbound again,
		// so the loader reports them exactly as upstream does (PARTY-AI-ACTIONS-2).
		"action:390:disableai(o:object*,i:disable*boolean)",
		"action:406:continuegame(i:state*boolean)",
		"action:470:waitforvoicechannel()",
		"override action:399:applyspellpointres(p:target*,s:spellname*)",
		"override action:399:applyspellpointres(p:target*,s:spellname*)",
		"override action:93:leaveareaname(o:target*)",
	]);
});

test("stock BG2:EE binds without collisions, synonyms or out-of-range rows", { skip }, async () => {
	const { rt, lines } = await bootCapture();
	// GameScript.cpp:1402,1463,1518 "is in collision", :1441,1495,1547 CheckSynonym,
	// :1395,1456,1511 "is too high, ignoring". Stock data must produce none of them:
	// a collision means the alias table (actionAliases) lost an EE synonym, a synonym
	// line means a row bound to the wrong id, "too high" means the opcode decode broke.
	const bad = lines.filter((line) =>
		/is in collision|is a synonym|is too high, ignoring/.test(line),
	);
	assert.deepEqual(bad, []);
});

test("action 230 binds the EE RestPartyEx handler, the port's one recorded override", {
	skip,
}, async () => {
	const { rt, lines } = await bootCapture();
	// Action.IDS lists RestParty() *then* RestPartyEx(I:Gold*,I:HPBonus*,I:DisableMovie*)
	// at id 230. GemRB's first-wins order (GameScript.cpp:1383–1553) would leave the
	// classic RestParty handler reading RestPartyEx's parameter layout; the port prefers
	// the Ex handler and says so (ScriptTables.js "supersedes", decisions.md r1766 GE-1).
	// Pin both halves: the one supersede line, and the handler object actually bound.
	const supersede = lines.filter((line) => /supersedes/.test(line));
	assert.equal(supersede.length, 1, supersede.join("\n"));
	assert.match(supersede[0], /restpartyex\(.*\) supersedes RestParty at action 230 \(EE\)$/);

	const { actionLinksBatch } = await import("../src/core/GameScript/ActionLinks.js");
	const find = (name) => actionLinksBatch.find(([n]) => n === name)[1];
	assert.equal(rt.actions[230], find("restpartyex"));
	assert.notEqual(rt.actions[230], find("restparty"));
});
