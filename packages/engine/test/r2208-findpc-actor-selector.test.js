// Round 2208 (R20-MAGIC-06): FindPC/FindNPC must accept an already-resolved roster actor.
//
// Upstream has two `GetSelectedPCSingle` overloads — the party index (Game.cpp:547–550) and
// the Actor (:552–561) — and `GemRB_GetAbilityBonus` calls the upstream-shaped
// `game->FindPC(game->GetSelectedPCSingle())` (GUIScript.cpp:10373). This port's getter
// mirrors the Actor overload, so that call shape handed `findRosterActor` an object; the
// string branch then ran `selector.toLowerCase` and threw a TypeError instead of answering
// (a hard crash on every `GemRB.GetAbilityBonus` call, i.e. the scroll-scribing path).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/index.js";

/** A roster entry: FindPC only reads InParty and GetScriptName. */
const pc = (party, name) => ({ InParty: party, getScriptName: () => name });

test("findPC: party index (Game.cpp:171–177) and scripting name (:179–187)", () => {
	const g = new Game();
	const [a, b] = [pc(1, "Jaheira"), pc(2, "Minsc")];
	g.pcs = [a, b];
	assert.equal(g.findPC(1), a);
	assert.equal(g.findPC(2), b);
	assert.equal(g.findPC(3), null); // no such party slot
	assert.equal(g.findPC("minsc"), b); // case-insensitive, like ieVariable
	assert.equal(g.findPC("Imoen"), null);
});

test("findPC: an already-resolved roster actor is returned as-is (r2208)", () => {
	const g = new Game();
	const [a, b] = [pc(1, "Jaheira"), pc(2, "Minsc")];
	const stranger = pc(3, "Edwin");
	g.pcs = [a, b];
	assert.equal(g.findPC(a), a);
	assert.equal(g.findPC(b), b);
	// not a party member → upstream's nullptr, never a throw
	assert.equal(g.findPC(stranger), null);
});

test("findPC(findPC.getSelectedPCSingle()) does not throw (GUIScript.cpp:10373)", () => {
	const g = new Game();
	const [a, b] = [pc(1, "Jaheira"), pc(2, "Minsc")];
	g.pcs = [a, b];
	g.selectedSingle = 2;
	const selected = g.getSelectedPCSingle();
	assert.equal(selected, b, "the port's getter answers the Actor overload (Game.cpp:552–561)");
	assert.doesNotThrow(() => g.findPC(selected));
	assert.equal(g.findPC(selected), b);
});

test("findPC: a missing selection answers null instead of throwing", () => {
	const g = new Game();
	g.pcs = [pc(1, "Jaheira")];
	g.selectedSingle = 0; // nothing single-selected
	assert.equal(g.getSelectedPCSingle(), null);
	assert.doesNotThrow(() => g.findPC(g.getSelectedPCSingle()));
	assert.equal(g.findPC(g.getSelectedPCSingle()), null);
	assert.doesNotThrow(() => g.findPC(undefined));
	assert.equal(g.findPC(undefined), null);
	assert.equal(g.findPC(null), null);
});

test("findNPC follows the same law", () => {
	const g = new Game();
	const npc = pc(0, "Drizzt");
	g.npcs = [npc];
	assert.equal(g.findNPC(npc), npc);
	assert.equal(g.findNPC("drizzt"), npc);
	assert.equal(g.findNPC(0), npc);
});
