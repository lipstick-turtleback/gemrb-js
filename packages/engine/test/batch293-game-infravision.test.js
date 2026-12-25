// Round 670 (Batch 293): Game Infravision.
// Faithful pin for Infravision (Game.cpp:2156–2188): party infravision from the
// state bit + racial infravision, gated by the "infravision" dictionary option
// and the selection logic.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, IE } from "../src/index.js";

const map = {};
const mkActor = ({ state = 0, selected = 0, area = map, race = "HUMAN" } = {}) => ({
	getStat: (stat) => (stat === IE.IE_STATE_ID ? state : 0),
	getCurrentArea: () => area,
	getRaceName: () => race,
	Selected: selected,
});

function setup({ infra = 0, actors = [], racial = () => false } = {}) {
	const g = new Game({
		getDictionary: (key, fb) => (key === "infravision" ? infra : fb),
		gameData: { hasInfravision: racial },
	});
	g.area = map;
	g.pcs = actors;
	return g;
}

test("Infravision: no current area → hasInfra stays false (Game.cpp:2159–2160)", () => {
	const g = setup({ infra: 1, actors: [mkActor({ state: IE.STATE_INFRA })] });
	g.area = null;
	g.infravision();
	assert.equal(g.hasInfra, false);
});

test("Infravision: option on, one selected member with the state bit suffices (INFRAOPT-1)", () => {
	const elf = mkActor({ state: IE.STATE_INFRA, selected: 1 });
	const g = setup({ infra: 1, actors: [mkActor({ selected: 1 }), elf] });
	g.infravision();
	assert.equal(g.hasInfra, true);
	elf.Selected = 0;
	g.infravision();
	assert.equal(g.hasInfra, false, "the one with infravision is not selected");
});

test("Infravision: option on, racial infravision counts (Game.cpp:2172–2173)", () => {
	const g = setup({
		infra: 1,
		actors: [mkActor({ race: "ELF", selected: 1 })],
		racial: (r) => r === "ELF",
	});
	g.infravision();
	assert.equal(g.hasInfra, true);
});

test("Infravision: option on, nobody with infravision → false (Game.cpp:2187)", () => {
	const g = setup({ infra: 1, actors: [mkActor({ selected: 1 })] });
	g.infravision();
	assert.equal(g.hasInfra, false);
});

test("Infravision: option off, all selected have it → true (Game.cpp:2176–2187)", () => {
	const g = setup({
		infra: 0,
		actors: [
			mkActor({ state: IE.STATE_INFRA, selected: 1 }),
			mkActor({ state: IE.STATE_INFRA, selected: 1 }),
		],
	});
	g.infravision();
	assert.equal(g.hasInfra, true);
});

test("Infravision: option off, a selected member lacks it → false (Game.cpp:2176–2180)", () => {
	const g = setup({
		infra: 0,
		actors: [mkActor({ state: IE.STATE_INFRA, selected: 1 }), mkActor({ selected: 1 })],
	});
	g.infravision();
	assert.equal(g.hasInfra, false);
});

test("Infravision: option off, nobody selected → false (Game.cpp:2187)", () => {
	const g = setup({ infra: 0, actors: [mkActor({ state: IE.STATE_INFRA })] });
	g.infravision();
	assert.equal(g.hasInfra, false);
});

test("Infravision: dead and out-of-area members are skipped (Game.cpp:2166–2167)", () => {
	const other = {};
	const g = setup({
		infra: 1,
		actors: [
			mkActor({ state: IE.STATE_INFRA | IE.STATE_DEAD, selected: 1 }), // dead, skipped
			mkActor({ state: IE.STATE_INFRA, area: other, selected: 1 }), // elsewhere, skipped
		],
	});
	g.infravision();
	assert.equal(g.hasInfra, false);
});
