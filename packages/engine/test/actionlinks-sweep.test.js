// ActionLinks drifts found by the 2026-11-20 verification sweep (each was wrong before).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { WMP_ENTRY } from "@gemrb-js/formats/core/WorldMap.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import * as Links from "../src/core/GameScript/ActionLinks.js";
import { setGuiScriptEngine } from "../src/core/Interface.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { TRIGGER } from "../src/core/Scriptable/Scriptable.js";

function captureLogs(fn) {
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

const all = () =>
	Object.values(Links)
		.filter(Array.isArray)
		.flat()
		.filter((e) => Array.isArray(e) && typeof e[0] === "string");
const handler = (name) => all().find(([n]) => n === name)?.[1];

const vars = (init = {}) => {
	const m = new Map(Object.entries(init));
	return {
		map: m,
		checkVariable: (_s, k) => m.get(k) ?? 0,
		setVariable: (_s, k, v) => m.set(k, v),
	};
};

test("GlobalShL: ieDword shift count — a negative count clears the value (Actions.cpp:3554–3565)", () => {
	const variables = vars({ X: 5 });
	handler("globalshl")({}, { string0Parameter: "X", int0Parameter: -1 }, { variables });
	assert.equal(variables.map.get("X"), 0);
	variables.map.set("X", 5);
	handler("globalshl")({}, { string0Parameter: "X", int0Parameter: 2 }, { variables });
	assert.equal(variables.map.get("X"), 20);
});

test("GlobalMaxGlobal / GlobalMinGlobal compare as ieDword (Actions.cpp:3580–3596)", () => {
	const variables = vars({ A: 5, B: -1 });
	handler("globalmaxglobal")({}, { string0Parameter: "A", string1Parameter: "B" }, { variables });
	assert.equal(variables.map.get("A"), -1, "-1 is 0xffffffff: the larger");
	const v2 = vars({ A: -1, B: 5 });
	handler("globalminglobal")(
		{},
		{ string0Parameter: "A", string1Parameter: "B" },
		{ variables: v2 },
	);
	assert.equal(v2.map.get("A"), 5);
});

test("AddMapnote clamps the colour as ieWord: -1 is 8, not 0 (Map.cpp:155)", () => {
	const notes = [];
	const sender = { getCurrentArea: () => ({ addMapNote: (p, n) => notes.push(n) }) };
	handler("addmapnote")(sender, {
		pointParameter: { x: 1, y: 2 },
		int0Parameter: 7,
		int1Parameter: -1,
	});
	assert.equal(notes[0].color, 8);
});

test("SetEncounterProbability looks up the world map holding the area (Actions.cpp:6465–6477)", () => {
	const link = { EncounterChance: 0 };
	let asked = null;
	const wmap = { getLink: (a, b) => (a === "AR1000" && b === "AR2000" ? link : null) };
	const runtime = {
		matching: {
			game: {
				services: {
					getWorldMap: (a) => {
						asked = a;
						return wmap;
					},
				},
			},
		},
	};
	handler("setencounterprobability")(
		{},
		{
			resref0Parameter: "AR1000",
			resref1Parameter: "AR2000",
			int0Parameter: 40,
		},
		runtime,
	);
	assert.equal(asked, "AR1000");
	assert.equal(link.EncounterChance, 40);
});

test("SaveLocation defaults its variable to LOCALSsavedlocation (Actions.cpp:979–986)", async () => {
	const { defineStringUnion } = await import("../src/core/GameScript/ActionParams.js");
	const saved = [];
	const runtime = { variables: { setPointVariable: (_s, k, p) => saved.push([k, p]) } };
	const action = defineStringUnion({ string0Parameter: "", pointParameter: { x: 3, y: 4 } });
	handler("savelocation")({}, action, runtime);
	assert.deepEqual(saved, [["LOCALSsavedlocation", { x: 3, y: 4 }]]);
});

test("IncrementProficiency / SetInternal / IncInternal reject a negative index (unsigned idx)", () => {
	let touched = false;
	const target = {
		getBase: () => 0,
		setBase: () => (touched = true),
		newBase: () => (touched = true),
	};
	const runtime = { matching: { getScriptableFromObject: () => target }, log() {} };
	handler("incrementproficiency")({}, { int0Parameter: -1, int1Parameter: 1 }, runtime);
	handler("setinternal")({}, { int0Parameter: -2, int1Parameter: 1 }, runtime);
	handler("incinternal")({}, { int0Parameter: -3, int1Parameter: 1 }, runtime);
	assert.equal(touched, false);
});

test("SetStartPos copies the point (Actions.cpp:1020–1027)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const a = new Actor({});
	const p = { x: 10, y: 20 };
	handler("setstartpos")(a, { pointParameter: p });
	p.x = 99;
	assert.equal(a.HomeLocation.x, 10);
});

// ---------------------------------------------------------------------------
// The 2026-11-20 sweep covered 110 handlers; these pin the law of each group
// against upstream so the next refactor cannot silently regress them.
// ---------------------------------------------------------------------------

const actor = (extra = {}) => ({ Type: 0 /* ScriptableType.ST_ACTOR */, ...extra });

const stat = (base, target) => {
	const rec = { get: [], set: [], newBase: [] };
	target.getBase = (s) => (rec.get.push(s), base.get(s) ?? 0);
	target.setBase = (s, v) => {
		rec.set.push([s, v]);
		base.set(s, v);
	};
	target.newBase = (s, v, m) => {
		rec.newBase.push([s, v, m]);
		base.set(s, v);
	};
	return rec;
};

test("Area flag handlers keep Map's word widths and ops (Actions.cpp:45–96)", () => {
	const map = { AreaFlags: 0, AreaType: 0 };
	const sender = { getCurrentArea: () => map };
	handler("addareaflag")(sender, { int0Parameter: 0x1000 });
	assert.equal(map.AreaFlags, 0x1000);
	handler("removeareaflag")(sender, { int0Parameter: 0x1000 });
	assert.equal(map.AreaFlags, 0);
	handler("addareatype")(sender, { int0Parameter: 0x40 });
	assert.equal(map.AreaType, 0x40);
	handler("removeareatype")(sender, { int0Parameter: 0x40 });
	assert.equal(map.AreaType, 0);
	handler("setareaflags")(sender, { int0Parameter: 0x8, int1Parameter: BitOp.OR });
	assert.equal(map.AreaFlags, 0x8);
	handler("setareaflags")(sender, { int0Parameter: 0x8, int1Parameter: BitOp.NAND });
	assert.equal(map.AreaFlags, 0);
	handler("allowarearesting")(sender, { int0Parameter: 1 });
	assert.equal(map.AreaType, 0x80, "AT_CAN_REST_INDOORS (Map.h:76)");
	handler("allowarearesting")(sender, { int0Parameter: 0 });
	assert.equal(map.AreaType, 0);
	handler("setextendednight")(sender, { int0Parameter: 1 });
	assert.equal(map.AreaType, 0x40, "EXTENDED_NIGHT (AREFormat.js:57)");
	handler("setextendednight")(sender, { int0Parameter: 0 });
	assert.equal(map.AreaType, 0);
});

test("Global bit ops and sums are 32-bit and scope-aware (Actions.cpp:3245–3323, 3410–3415, 3494–3541)", () => {
	handler("globalbor")(
		{},
		{ string0Parameter: "A", int0Parameter: 0b110000 },
		{ variables: vars({ A: 0b1111 }) },
	);
	const b = vars({ A: 0b1111 });
	handler("globalbor")({}, { string0Parameter: "A", int0Parameter: 0b110000 }, { variables: b });
	assert.equal(b.map.get("A"), 0b111111);
	const x = vars({ A: 0b1111 });
	handler("globalxor")({}, { string0Parameter: "A", int0Parameter: 0b0110 }, { variables: x });
	assert.equal(x.map.get("A"), 0b1001);
	const bo = vars({ A: 0b1111, B: 0b10 });
	handler("globalborglobal")(
		{},
		{ string0Parameter: "A", string1Parameter: "B" },
		{ variables: bo },
	);
	assert.equal(bo.map.get("A"), 0b1111);
	const xo = vars({ A: 0b1111, B: 0b0110 });
	handler("globalxorglobal")(
		{},
		{ string0Parameter: "A", string1Parameter: "B" },
		{ variables: xo },
	);
	assert.equal(xo.map.get("A"), 0b1001);
	// Upstream quirk (Actions.cpp:3530–3544): GlobalMax/GlobalMin only re-write the
	// CURRENT value when the comparison holds — they never clamp toward int0Parameter.
	const mx = vars({ A: 5 });
	handler("globalmax")({}, { string0Parameter: "A", int0Parameter: 3 }, { variables: mx });
	assert.equal(mx.map.get("A"), 5, "already the larger");
	handler("globalmin")({}, { string0Parameter: "A", int0Parameter: 3 }, { variables: mx });
	assert.equal(mx.map.get("A"), 5, "5 < 3 is false: GlobalMin never lowers the value");
	const writes = [];
	const counting = {
		checkVariable: (_s, k) => mx.map.get(k) ?? 0,
		setVariable: (_s, k, v) => writes.push([k, v]),
	};
	handler("globalmax")({}, { string0Parameter: "A", int0Parameter: 9 }, { variables: counting });
	assert.deepEqual(writes, [], "5 > 9 is false: no write at all");
	handler("globalmin")({}, { string0Parameter: "A", int0Parameter: 9 }, { variables: counting });
	assert.deepEqual(writes, [["A", 5]], "5 < 9: re-writes the same value, not 9");
	const bc = vars({ A: 0b1111 });
	handler("bitclear")({}, { string0Parameter: "A", int0Parameter: 0b0010 }, { variables: bc });
	assert.equal(bc.map.get("A"), 0b1101);
	const ag = vars({ A: 2, B: 3 });
	handler("addglobals")({}, { string0Parameter: "A", string1Parameter: "B" }, { variables: ag });
	assert.equal(ag.map.get("A"), 5);
	handler("globaladdglobal")(
		{},
		{ string0Parameter: "A", string1Parameter: "B" },
		{ variables: ag },
	);
	assert.equal(ag.map.get("A"), 8, "second call uses the updated B");
});

test("XP handlers divide, clear XPValue and add the sound (Actions.cpp:2979–3008)", () => {
	const shares = [];
	const sounds = [];
	const target = actor({
		getStat: () => 1000,
		setBase: (s, v) => shares.push(["set", s, v]),
	});
	const runtime = {
		matching: {
			getScriptableFromObject: () => target,
			game: { shareXP: (n, m) => shares.push(["xp", n, m]) },
		},
		playDefaultSound: (d) => sounds.push(d),
	};
	handler("addxpworth")({}, { int0Parameter: 1 }, runtime);
	assert.deepEqual(shares, [
		["set", IE.IE_XPVALUE, 0],
		["xp", 1000, 1],
	]);
	assert.equal(shares.length, 2);
	assert.deepEqual(sounds, [31 /* DS_GOTXP */]);

	const shares2 = [];
	handler("addexperiencepartycr")(
		{},
		{ int0Parameter: 100 },
		{ matching: { game: { shareXP: (n, m) => shares2.push([n, m]) } }, playDefaultSound: () => {} },
	);
	assert.deepEqual(shares2, [[100, 3]]);

	const shares3 = [];
	handler("addexperiencepartyglobal")(
		{},
		{ string0Parameter: "XP" },
		{
			variables: vars({ XP: 500 }),
			matching: { game: { shareXP: (n, m) => shares3.push([n, m]) } },
			playDefaultSound: () => {},
		},
	);
	assert.deepEqual(shares3, [[500, 1]]);
});

test("Morale handlers set/add/subtract and hook PST's Karach upgrade (Actions.cpp:3012–3097)", (ctx) => {
	const runs = [];
	const mk = () => {
		const base = new Map([[IE.IE_MORALE, 5]]);
		const t = actor({ getGlobalID: () => 77 });
		const rec = stat(base, t);
		return { t, rec, base };
	};
	const pst = {
		hasFeature: () => true,
		matching: { getScriptableFromObject: () => null },
	};
	// core->GetGUIScriptEngine() (Actions.cpp:3046): the Interface store, not a runtime
	// member — the field this test used to set is one nothing in the engine sets (CHU-92).
	setGuiScriptEngine({ runFunction: (...a) => runs.push(a) });
	ctx.after(() => setGuiScriptEngine(null));

	const a = mk();
	pst.matching.getScriptableFromObject = () => a.t;
	handler("moraleset")({}, { int0Parameter: 10 }, pst);
	assert.equal(a.rec.set.at(-1)[1], 10);
	assert.deepEqual(
		runs.at(-1),
		["Game", "CheckKarachUpgrade", [77, 5, 0]],
		"delta from the old morale",
	);

	const b = mk();
	pst.matching.getScriptableFromObject = () => b.t;
	handler("moraleinc")({}, { int0Parameter: 3 }, pst);
	assert.equal(b.base.get(IE.IE_MORALE), 8);
	assert.deepEqual(runs.at(-1), ["Game", "CheckKarachUpgrade", [77, 3, 0]]);

	const c = mk();
	pst.matching.getScriptableFromObject = () => c.t;
	handler("moraledec")({}, { int0Parameter: 3 }, pst);
	assert.equal(c.base.get(IE.IE_MORALE), 2);
	assert.deepEqual(runs.at(-1), ["Game", "CheckKarachUpgrade", [77, -3, 0]]);

	const d = mk();
	handler("resetmorale")(d.t, { int0Parameter: 1 }, {});
	assert.equal(d.base.get(IE.IE_MORALEBREAK), 1);
	assert.equal(d.base.get(IE.IE_MORALE), 0);
	handler("resetmorale")(d.t, { int0Parameter: 0 }, {});
	assert.equal(d.base.get(IE.IE_MORALE), 10);

	const e = mk();
	handler("setmoraleai")(e.t, { int0Parameter: 7 }, {});
	assert.equal(e.base.get(IE.IE_MORALE), 7);
	handler("incmoraleai")(e.t, { int0Parameter: 3 }, {});
	assert.equal(e.base.get(IE.IE_MORALE), 10);
});

test("Gold handlers cap the loss and pay into the party pool (Actions.cpp:2882–2885, 3945–3955)", () => {
	let gold = 0;
	const runtime = { matching: { game: { addGold: (n) => (gold += n) } } };
	handler("createpartygold")({}, { int0Parameter: 50 }, runtime);
	assert.equal(gold, 50);

	const goldBase = new Map([[IE.IE_GOLD, 100]]);
	const act = actor({ getStat: (s) => goldBase.get(s) ?? 0 });
	const rec = stat(goldBase, act);
	handler("destroygold")(act, { int0Parameter: 30 }, {});
	assert.equal(rec.set.at(-1)[1], 70);
	handler("destroygold")(act, { int0Parameter: 0 }, {});
	assert.equal(rec.set.at(-1)[1], 0, "amount 0 means lose everything");
});

test("Game-flag handlers write their fields and reputation is tens (Actions.cpp:7729–7737, 5033–5036, 4054–4058)", () => {
	const game = { banterBlockFlag: 0, banterBlockTime: 0, reputation: 20 }; // Game's fields
	const setRep = (v) => (game.reputation = v);
	game.setReputation = setRep;
	const runtime = { matching: { game } };
	handler("banterblockflag")({}, { int0Parameter: 7 }, runtime);
	assert.equal(game.banterBlockFlag, 7);
	handler("banterblocktime")({}, { int0Parameter: 9 }, runtime);
	assert.equal(game.banterBlockTime, 9);

	let master = null;
	handler("setmasterarea")(
		{},
		{ resref0Parameter: "AR0001" },
		{ matching: { game: { setMasterArea: (r) => (master = r) } } },
	);
	assert.equal(master, "AR0001");

	handler("reputationinc")({}, { int0Parameter: 2 }, runtime);
	assert.equal(game.reputation, 40, "2 * 10");
});

test("Dialogue, movement and selection handlers reach their targets (Actions.cpp:2182–2199, 3802–3812, 7058–7066, 2817–2824, 5484–5491)", () => {
	const dialogs = [];
	const sender = actor({ setDialog: (r) => dialogs.push(r) });
	handler("setdialogue")(sender, { resref0Parameter: "A" }, {});
	assert.deepEqual(dialogs, ["A"]);

	const target = actor({ setDialog: (r) => dialogs.push(r) });
	handler("changedialogue")(
		{},
		{ resref0Parameter: "B" },
		{ matching: { getScriptableFromObject: () => target } },
	);
	assert.deepEqual(dialogs, ["A", "B"]);

	let cleared = 0;
	handler("stopmoving")(actor({ clearPath: () => cleared++ }), {}, {});
	assert.equal(cleared, 1);

	let selected = null;
	handler("setselection")(
		{},
		{ int0Parameter: 3, int1Parameter: 1 },
		{ gameControl: { selectActor: (i, r) => (selected = [i, r]) } },
	);
	assert.deepEqual(selected, [3, 1]);

	let added = null;
	const me = actor({});
	handler("makeglobal")(me, {}, { matching: { game: { addNPC: (a) => (added = a) } } });
	assert.equal(added, me);

	const sn = actor({ setScriptName: (v) => dialogs.push(v) });
	handler("setscriptname")(
		{},
		{ variable0Parameter: "MyName" },
		{ matching: { getScriptableFromObject: () => sn } },
	);
	assert.deepEqual(dialogs.at(-1), "MyName");
});

test("World map area flags reveal/hide with the right bits (Actions.cpp:5120–5157)", () => {
	const calls = [];
	const area = { setAreaStatus: (m, op) => calls.push([m, op]) };
	const runtime = {
		worldmap: { getArea: (r) => (r === "AR1000" ? area : null) },
		// the actions talk to displaymsg directly (displaymsg->DisplayConstantString, :5100)
		displaymsg: { displayConstantString: () => calls.push(["msg"]) },
	};
	handler("hideareaonmap")({}, { resref0Parameter: "AR1000" }, runtime);
	handler("revealareaonmap")({}, { resref0Parameter: "AR1000" }, runtime);
	handler("addworldmapareaflag")({}, { resref0Parameter: "AR1000", int0Parameter: 4 }, runtime);
	handler("removeworldmapareaflag")({}, { resref0Parameter: "AR1000", int0Parameter: 4 }, runtime);
	assert.deepEqual(calls, [
		[WMP_ENTRY.VISIBLE | WMP_ENTRY.ADJACENT, BitOp.NAND],
		[WMP_ENTRY.VISIBLE | WMP_ENTRY.ADJACENT, BitOp.OR],
		["msg"],
		[4, BitOp.OR],
		[4, BitOp.NAND],
	]);
});

test("VerbalConstant only speaks on actors (Actions.cpp:969–976)", () => {
	const said = [];
	const t = actor({});
	const runtime = {
		matching: { getScriptableFromObject: () => t },
		displayStringCoreVC: (a, v, f) => said.push([a, v, f]),
	};
	handler("verbalconstant")({}, { int0Parameter: 123 }, runtime);
	assert.equal(said.length, 1);
	assert.equal(said[0][1], 123);
	handler("verbalconstant")(
		{},
		{ int0Parameter: 5 },
		{ ...runtime, matching: { getScriptableFromObject: () => ({ Type: 4 }) } },
	);
	assert.equal(said.length, 1, "a door is silent");
});

test("StorePartyLocation writes each party member's position (Actions.cpp:1525–1536)", () => {
	const pcs = [
		{ Pos: { x: 1, y: 2 }, AreaName: "AR0001" },
		{ Pos: { x: 3, y: 4 }, AreaName: "AR0002" },
	];
	const entries = [{}, {}];
	const game = {
		getPartySize: () => 2,
		getPC: (i) => pcs[i],
		getSavedLocationEntry: (i) => entries[i],
	};
	handler("storepartylocations")({}, {}, { matching: { game } });
	assert.deepEqual(entries, [
		{ x: 1, y: 2, area: "AR0001" },
		{ x: 3, y: 4, area: "AR0002" },
	]);
});

test("Extra proficiency lands in freeslots and clears sprite/party effects (Actions.cpp:3845–3853, 5574–5594)", () => {
	const t = actor({});
	const rec = stat(new Map([[IE.IE_FREESLOTS, 2]]), t);
	handler("incrementextraproficiency")(
		{},
		{ int0Parameter: 3 },
		{ matching: { getScriptableFromObject: () => t } },
	);
	assert.equal(rec.set.at(-1)[1], 5);

	let removed = 0;
	const fx = actor({});
	fx.fxqueue = { removeExpiredEffects: () => removed++ };
	handler("clearspriteeffects")({}, {}, { matching: { getScriptableFromObject: () => fx } });
	assert.equal(removed, 1);

	let party = 0;
	const game = {
		getPartySize: () => 2,
		getPC: () => ({ fxqueue: { removeExpiredEffects: () => party++ } }),
	};
	handler("clearpartyeffects")({}, {}, { matching: { game } });
	assert.equal(party, 2);
});

test("SendTrigger attaches a trigger to the target only (Actions.cpp:5159–5166)", () => {
	const t = actor({});
	const got = [];
	t.addTrigger = (tr) => got.push(tr);
	handler("sendtrigger")(
		{},
		{ int0Parameter: 42 },
		{ matching: { getScriptableFromObject: () => t } },
	);
	assert.equal(got.length, 1);
	assert.equal(got[0].triggerID, TRIGGER.trigger);
	assert.equal(got[0].param1, 42);
});

test("BattleSong/FindTraps set their modal (Actions.cpp:6043–6059)", () => {
	const set = [];
	const a = actor({ setModal: (m) => set.push(m) });
	handler("battlesong")(a, {}, {});
	handler("findtraps")(a, {}, {});
	assert.deepEqual(set, [Modal.BattleSong, Modal.DetectTraps]);
});

test("GlobalShR shifts as ieDword: logical, and a negative count clears (Actions.cpp:3567–3578)", () => {
	const variables = vars({ X: -8 });
	handler("globalshr")({}, { string0Parameter: "X", int0Parameter: 1 }, { variables });
	assert.equal(variables.map.get("X"), 0x7ffffffc, "0xfffffff8 >> 1 with no sign fill");
	variables.map.set("X", 8);
	handler("globalshr")({}, { string0Parameter: "X", int0Parameter: -1 }, { variables });
	assert.equal(variables.map.get("X"), 0);
});

test("DropItem measures centre-to-point Distance, not the personal distance (Actions.cpp:4552)", () => {
	let moved = false;
	let dropped = null;
	const sender = {
		Type: 0,
		Pos: { x: 100, y: 100 },
		getCurrentArea: () => ({}),
		releaseCurrentAction() {},
		inventory: { dropItemAtLocation: (r) => (dropped = r) },
		services: {},
		size: 3, // a big circle used to make the personal distance 0
		addAction: () => (moved = true),
	};
	Object.setPrototypeOf(sender, { getCircleSize: () => 3 });
	handler("dropitem")(
		sender,
		{ resref0Parameter: "POTN08", pointParameter: { x: 105, y: 100 } },
		{},
	);
	assert.equal(dropped, "POTN08");
	assert.equal(moved, false);
});

test("BanterBlockFlag / BanterBlockTime reach the fields CheckPartyBanter reads (Game.cpp:2587)", async () => {
	const { Game } = await import("../src/core/Game.js");
	const game = new Game({});
	const runtime = { matching: { game } };
	handler("banterblockflag")({}, { int0Parameter: 1 }, runtime);
	handler("banterblocktime")({}, { int0Parameter: 500 }, runtime);
	assert.equal(game.banterBlockFlag, 1, "wrote BanterBlockFlag, which nothing read");
	assert.equal(game.banterBlockTime, 500);
});

test("GivePartyGoldGlobal: an ieDword amount — a negative variable caps at the actor's gold (Actions.cpp:2867–2880)", () => {
	const set = [];
	const act = { Type: 0, getStat: () => 50, getBase: () => 50, setBase: (s, v) => set.push(v) };
	let added = 0;
	const runtime = {
		variables: { checkVariable: () => -10 },
		matching: { game: { addGold: (g) => (added = g) } },
	};
	handler("givepartygoldglobal")(
		act,
		{ string0Parameter: "G", string1Parameter: "GLOBAL" },
		runtime,
	);
	assert.deepEqual(set, [0], "took all 50, not -(-10)");
	assert.equal(added, 50);
});

test("PickLock faces the lock with the from/to overload and measures containers by Distance (Actions.cpp:2523–2572)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { Point } = await import("@gemrb-js/formats/core/Region.js");
	const a = new Actor({});
	a.Pos = new Point(100, 100);
	let picked = false;
	const cont = {
		Type: 5, // ST_CONTAINER
		Pos: new Point(130, 100),
		isLocked: () => true,
		tryPickLock: () => (picked = true),
	};
	const runtime = { matching: { getScriptableFromObject: () => cont }, maxOperatingDistance: 40 };
	handler("picklock")(a, {}, runtime);
	assert.equal(typeof a.Orientation, "number", "was set to the actor's Point");
	assert.equal(picked, true, "30 px away: within MAX_OPERATING_DISTANCE by centre distance");
});

test("FloatMessageFixed floats over the area at a fixed point (Actions.cpp:1696–1709)", () => {
	const shown = [];
	const map = { overHead: { setText: (t) => shown.push(t), fixPos: (p) => shown.push(p) } };
	const sender = { getCurrentArea: () => map };
	handler("floatmessagefixed")(
		sender,
		{ pointParameter: { x: 5, y: 6 }, int0Parameter: 42 },
		{
			getString: (r) => `str${r}`,
		},
	);
	assert.deepEqual(shown, ["str42", { x: 5, y: 6 }], "the runtime hook it called was never set");
});

test("GameData owns the SrcManager that FloatMessageRnd reads (GameData.h:263)", async () => {
	const { GameData } = await import("../src/core/GameData.js");
	const { MemoryStream } = await import("@gemrb-js/formats/core/Streams/MemoryStream.js");
	const bytes = new Uint8Array(4 + 8);
	const dv = new DataView(bytes.buffer);
	dv.setUint32(0, 1, true);
	dv.setUint32(4, 777, true); // strref
	dv.setUint32(8, 1, true); // weight
	const gd = new GameData({
		getResourceStream: (ref) =>
			ref.toUpperCase() === "RATS" ? new MemoryStream("RATS", bytes) : null,
	});
	const shown = [];
	const target = { Type: 0 };
	handler("floatmessagernd")(
		target,
		{ resref0Parameter: "RATS" },
		{
			gameData: gd,
			matching: { getScriptableFromObject: () => target },
			displayStringCore: (t, ref) => shown.push(ref),
		},
	);
	assert.deepEqual(shown, [777]);
});

test("CopyGroundPilesTo: only (-1,-1) means 'keep each pile's position' (Region.h:44)", () => {
	const asked = [];
	const other = { getPile: (p) => (asked.push([p.x, p.y]), { addItem() {} }) };
	const pile = {
		containerType: 4, // IE_CONTAINER_PILE
		Pos: { x: 7, y: 8 },
		inventory: { getSlotCount: () => 0 },
	};
	const sender = {
		getCurrentArea: () => ({ getTileMap: () => ({ getContainers: () => [pile] }) }),
	};
	const runtime = { matching: { game: { getMap: () => other } } };
	handler("copygroundpilesto")(
		sender,
		{ resref0Parameter: "AR0001", pointParameter: { x: 0, y: 0 } },
		runtime,
	);
	handler("copygroundpilesto")(
		sender,
		{ resref0Parameter: "AR0001", pointParameter: { x: -1, y: -1 } },
		runtime,
	);
	assert.deepEqual(asked, [
		[0, 0],
		[7, 8],
	]);
});

test("UseContainer refuses without an armed container or a close approach and says why (Actions.cpp:5845, 5822)", () => {
	const runtime = {
		maxOperatingDistance: 40,
	};
	const sender = {
		Type: 0 /* ST_ACTOR */,
		getScriptName: () => "PC1",
		released: 0,
		releaseCurrentAction() {
			this.released++;
		},
	};
	// Interface::SetCurrentContainer (Interface.cpp:3492–3499) never armed this actor's
	// container (an unselected actor, or the selection moved on): the action must not
	// die silently (rule 12). r1436: messages are upstream-verbatim via the Log seam.
	const none = captureLogs(() => handler("usecontainer")(sender, {}, runtime));
	assert.equal(sender.released, 1, "the blocking action is released");
	assert.deepEqual(none.lines, ["MESSAGE [GameScript] No container selected!"]);
	// 21 retries from the same spot (int2Parameter) is the upstream give-up threshold.
	runtime.getCurrentContainer = () => ({ getScriptName: () => "Shelf1" });
	const far = captureLogs(() => handler("usecontainer")(sender, { int2Parameter: 21 }, runtime));
	assert.equal(sender.released, 2);
	assert.deepEqual(far.lines, ["WARNING [GameScript] Could not get close enough to container!"]);
});

test("IWD2JOIN-1: the script that lets others join again finds an action", () => {
	assert.equal(typeof handler("resetjoinrequests"), "function");
});
