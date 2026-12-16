// SPDX-License-Identifier: GPL-2.0-or-later
// r2142 — the party purse has one representation (round-48 audit, MONEY48-2…6).
//
// `ieDword PartyGold` (Game.h:257) is a **bit pattern**, not a JS number: `Triggers.cpp:3044–3060`
// compares it against `(ieDword) parameters->int0Parameter`, while the GUIScript bindings narrow it
// on the way out (`int Gold = game->PartyGold;`, GUIScript.cpp:4880) and on the way in
// (`PARSE_ARGS("i")`, :4906). `AddGold` narrows its `int add`, sums in int and clamps at 0
// (`Game.cpp:1416–1429`); the two `PartyGold += res` arms (`GUIScript.cpp:6973/6997`,
// `Actions.cpp:6388`) are plain ieDword sums that wrap; `DestroyPartyGold` reads the **signed**
// value (`Actions.cpp:2901`). This pins the whole family plus the "one access path" invariant the
// GUI pages now obey.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { Game } from "../src/index.js";
import {
	gameGetPartyGold,
	gameSetPartyGold,
	PY_BINDINGS,
} from "../src/plugins/GUIScript/GUIScript.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const U32 = (n) => n >>> 0;
const I32 = (n) => n | 0;

const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));
const triggers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));
const runtime = (game) => ({ matching: { game } });
const action = (o = {}) => ({ int0Parameter: 0, objects: [null, null, null], flags: 0, ...o });

/** Transcript of `void Game::AddGold(int add)` (Game.cpp:1416–1429). */
const oracleAddGold = (partyGold, add) => {
	const a = I32(add);
	if (!a) return U32(partyGold);
	const sum = I32(I32(partyGold) + a); // signed(PartyGold) + add
	return U32(Math.max(0, sum)); // std::max(0, …) into the ieDword field
};

test("addGold = std::max(0, signed(PartyGold) + add) over the whole purse grid (Game.cpp:1419)", () => {
	const purses = [0, 1, 100, 0x7fffffff, 0x80000000, 0xfffffffb, 0xfffffffe, 0xffffffff];
	const adds = [0, 1, -1, 5, -5, 100, -100, 0x7fffffff, -0x80000000, 0x7ffffff0, -0x7ffffff0];
	let points = 0;
	for (const purse of purses) {
		for (const add of adds) {
			const g = new Game({});
			g.partyGold = purse;
			g.addGold(add);
			assert.equal(g.partyGold, oracleAddGold(purse, add), `purse ${purse} + ${add}`);
			points++;
		}
	}
	assert.equal(points, purses.length * adds.length);
});

test("addGold's named edges: the 2^31 wrap and the clamp (MONEY48-4)", () => {
	// a purse of -5 is the int -5: +4 is -1, which the clamp pulls to 0 (no float growth to 2^32)
	const g = new Game({});
	g.partyGold = 0xfffffffb; // -5
	g.addGold(4);
	assert.equal(g.partyGold, 0, "-5 + 4 clamps at 0, it does not become 4 294 967 295");
	g.partyGold = 0xfffffffb; // -5
	g.addGold(10); // -5 + 10 = 5
	assert.equal(g.partyGold, 5, "the signed sum is what is clamped, not the bit pattern");
	g.partyGold = 0xfffffffb; // -5
	g.addGold(-1); // signed(-5) + -1 = -6 -> clamped to 0
	assert.equal(g.partyGold, 0, "a sum below zero clamps at 0");
	// an add above int32 narrows before the sum (void AddGold(int add))
	g.partyGold = 0;
	g.addGold(0x1_0000_0005);
	assert.equal(g.partyGold, 5, "the parameter narrows to int like PARSE_ARGS/getarg do");
	g.partyGold = 0;
	g.addGold(0x8000_0000); // narrows to INT_MIN
	assert.equal(g.partyGold, 0, "INT_MIN clamps at 0");
});

test("GameGetPartyGold narrows like `int Gold = game->PartyGold;` (GUIScript.cpp:4880)", () => {
	assert.equal(gameGetPartyGold({ game: { partyGold: 0xfffffffb } }), -5);
	assert.equal(gameGetPartyGold({ game: { partyGold: 0x80000000 } }), -2147483648);
	assert.equal(gameGetPartyGold({ game: { partyGold: 0x7fffffff } }), 2147483647);
	assert.equal(gameGetPartyGold({ game: { partyGold: 12 } }), 12);
	assert.equal(
		gameGetPartyGold({ game: null }),
		0,
		"no game reads as 0 (pst/MessageWindow.py:109)",
	);
	assert.equal(
		PY_BINDINGS.GameGetPartyGold({ game: { partyGold: 0xffffffff } }),
		-1,
		"registry arm",
	);
});

test("GameSetPartyGold stores the pattern; the flag arm is AddGold (GUIScript.cpp:4906–4912)", () => {
	const g = new Game({});
	gameSetPartyGold({ game: g }, -5);
	assert.equal(g.partyGold, 0xfffffffb, "int → ieDword keeps the bit pattern");
	gameSetPartyGold({ game: g }, 0x80000000);
	assert.equal(g.partyGold, 0x80000000);
	PY_BINDINGS.GameSetPartyGold({ game: g }, 3);
	assert.equal(g.partyGold, 3, "the registry narrows through the same helper");
	// a > int32 argument narrows before the store, exactly as PARSE_ARGS "i" does
	gameSetPartyGold({ game: g }, 0x1_0000_0002);
	assert.equal(g.partyGold, 2);
	// flag = 1 -> game->AddGold(Gold), i.e. clamp at 0 and the GotGold feedback
	const events = [];
	const g2 = new Game({ displaymsg: { displayConstantStringValue: (...a) => events.push(a) } });
	g2.partyGold = 100;
	gameSetPartyGold({ game: g2 }, -30, 1);
	assert.equal(g2.partyGold, 70);
	assert.equal(events.length, 1, "the feedback rides on AddGold");
});

test("the trigger family compares the ieDword, not a JS number (Triggers.cpp:3047–3060)", () => {
	const g = new Game({});
	g.partyGold = 0xfffffffb; // -5, as a signed writer would store it
	const eq = (game, t) => triggers.partygold(null, { int0Parameter: t }, runtime(game));
	assert.equal(eq(g, 0xfffffffb), 1, "PartyGold(4294967291) is true");
	assert.equal(eq(g, -5), 1, "the parameter narrows too: (ieDword) -5");
	assert.equal(eq(g, 0), 0);
	const gt = (t) => triggers.partygoldgt(null, { int0Parameter: t }, runtime(g));
	assert.equal(gt(10), 1, "0xFFFFFFFB > 10");
	const lt = (t) => triggers.partygoldlt(null, { int0Parameter: t }, runtime(g));
	assert.equal(lt(10), 0);
	// the exact bug MONEY48-2 measured: a signed store made PartyGold EQ answer 0
	const g2 = new Game({});
	g2.partyGold = U32(-5);
	assert.equal(eq(g2, 0xfffffffb), 1, "a wrapped store still answers true");
	assert.equal(eq(g2, -5), 1);
});

test("DestroyPartyGold reads the signed purse (Actions.cpp:2901)", () => {
	const g = new Game({});
	const give = handlers.destroypartygold;
	// purse 0xFFFFFFFB (-5): int gold = -5; -5 > 3 is false, so gold stays -5 and AddGold(-(-5))
	g.partyGold = 0xfffffffb;
	give(null, action({ int0Parameter: 3 }), runtime(g));
	assert.equal(g.partyGold, 0, "the signed read turns the subtraction into a credit");
	// a normal purse still clamps to the requested amount
	g.partyGold = 100;
	give(null, action({ int0Parameter: 30 }), runtime(g));
	assert.equal(g.partyGold, 70);
	// a request above the purse removes everything
	g.partyGold = 40;
	give(null, action({ int0Parameter: 999 }), runtime(g));
	assert.equal(g.partyGold, 0);
});

test("every writing arm keeps the pattern (no third spelling)", () => {
	// the container-transfer gold arms are plain ieDword sums (GUIScript.cpp:6973/6997)
	const src = readFileSync(join(SRC, "plugins/GUIScript/GUIScript.js"), "utf8");
	assert.equal(
		src.match(/game\.partyGold = \(game\.partyGold \+ res\) >>> 0; \/\/ it is gold!/g)?.length,
		2,
		"both container gold arms wrap at 32 bits",
	);
	assert.ok(
		!/partyGold = gold \| 0/.test(src),
		"GameSetPartyGold no longer stores the signed value",
	);
	// GetStoreItem's `int price` and `price *= si->Usages[0]` (GUIScript.cpp:7707)
	assert.ok(
		src.includes(
			"let price = Math.trunc((Math.imul(item.Price, store.SellMarkup) >>> 0) / 100) | 0;",
		),
	);
	assert.ok(src.includes("price = Math.imul(price, si.Usages[0]) | 0;"));
	// the action arm (Actions.cpp:6388)
	const actions = readFileSync(join(SRC, "core/GameScript/ActionLinks.js"), "utf8");
	assert.ok(
		actions.includes(
			"runtime.matching.game.partyGold = (runtime.matching.game.partyGold + res) >>> 0;",
		),
	);
	// RestPartyEx's fee debit is an ieDword subtraction (Actions.cpp:5534)
	assert.ok(actions.includes("game.partyGold = (game.partyGold - fee) >>> 0;"));
});

test("the GUI pages read the purse only through the binding (one access path)", () => {
	// The oracle's GUI code has no other reader: every label, compare and debit is
	// `GemRB.GameGetPartyGold ()` / `GemRB.GameSetPartyGold (…)` (GUISTORE.py, GUIINV.py,
	// Container.py). A raw `game.partyGold` in a page is therefore a second law.
	const dir = join(SRC, "GUIScripts");
	const offenders = [];
	const walk = (path) => {
		for (const entry of readdirSync(path, { withFileTypes: true })) {
			const full = join(path, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (entry.name.endsWith(".js")) {
				const text = readFileSync(full, "utf8");
				if (/partyGold/.test(text)) offenders.push(full.slice(dir.length + 1));
			}
		}
	};
	walk(dir);
	assert.deepEqual(offenders, [], "GUIScripts must not touch the field directly");
});
