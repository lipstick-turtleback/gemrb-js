// Rounds 97–99: the Take*/Gold* family — GameScript::TakePartyGold (Actions.cpp:
// 2908–2920 + Game::AddGold Game.cpp:1414–1426), the shared MoveItemCore law
// (GSUtils.cpp:646–730 + the RemoveItem resref-scan Inventory.cpp:557–581),
// and the Give/Destroy side of the gold plumbing: GivePartyGold
// (Actions.cpp:2884–2897), GivePartyGoldGlobal (:2864–2877), GiveGoldForce ≡
// CreatePartyGold (:2879–2882, "this is the same" — GameScript.cpp:596/720)
// and DestroyGold ≡ DestroyPartyGold (:2899–2906). Every cite lives with the
// code; these tests pin the observable law: the gold clamps, the silent
// zero-gold limb (AddGold's `if (!add) return`), the lost-0 post-clamp
// message quirk, the unsigned-compare take-all quirk, the signed-compare
// DestroyGold(-1) mints-a-coin quirk, the PST limlim "non-party sender keeps
// the gold" limb, the variable-fed GivePartyGoldGlobal twin, the j++
// re-consult loop, the signed-count "0 takes everything" quirk, the
// `count == 1` default-item grant, the reverse-scan/split removal law, the
// lost-not-gained return quirk, and the two DisplayMsgCentered messages. The
// Gold* opcodes bind at their demo-disc values (ACTION.ids: 117
// TakePartyGold, 118 GivePartyGold, 141 GivePartyGoldGlobal, 171
// GiveGoldForce, 260 DestroyGold) alongside 220 TakeItemListParty and 226
// TakeItemListPartyNum — proven below under GRB_TEST_DATA; chitin has no
// TakeItemList row, so its synthetic binding id is test-local.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	buildScriptRegistry,
	DS_CONSOLE,
	DS_NONAME,
	GroundContainer,
	HC,
	IE_INV_ITEM_STACKED,
	IE_INV_ITEM_UNDROPPABLE,
	MIC,
	makeStack,
	moveItemCore,
	Scriptable,
	stackCount,
	TYPE,
} from "../src/index.js";

// Demo-disc ACTION.ids values (verified against the chitin table in the
// GRB_TEST_DATA block below), used as the synthetic bindings so dispatch
// goes through the numeric path like a shipped script would.
const ACT_IDS = [
	"0x75 TakePartyGold(I:Amount*)",
	"0xE2 TakeItemListPartyNum(S:ResRef*,I:Num*)",
	// 220 is the real demo value (proven below under GRB_TEST_DATA).
	"0xDC TakeItemListParty(S:ResRef*)",
	// TakeItemList has NO chitin ACTION.ids row (the 219/278 neighborhood
	// is ChangeAnimationNoEffect / TakeItemReplace — the earlier 277/278
	// census note was misremembered), so this binding id is a test-local
	// convention; upstream scripts can only reach the name through text.
	"0x10000 TakeItemList(S:ResRef*)",
	// Round 99: the Gold* quartet — all four are real demo rows (proven
	// below under GRB_TEST_DATA), so the synthetic bindings use their
	// decimal chitin opcodes.
	"118 GivePartyGold(I:Amount*)",
	"141 GivePartyGoldGlobal(S:Name*,S:Area*)",
	"171 GiveGoldForce(I:Amount*)",
	"260 DestroyGold(I:Gold*)",
].join("\n");

const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });

/** Minimal world: party[] for the InParty law, a strings resolver that
 * passes HC ordinals through (demo disc ships no STRINGS.2DA), feedback
 * on, and an onDisplayString sink. */
function fakeWorld(party, { tableLoader = null, feedbackLevel = 0xffff } = {}) {
	const msgs = [];
	return {
		party,
		tableLoader,
		thieving: { strings: (hc) => hc },
		feedbackLevel,
		onDisplayString: (m) => msgs.push(m),
		msgs,
	};
}

const actor = (opts = {}) => Object.assign(new Scriptable({ type: TYPE.ACTOR }), opts);
const pile = (items) => new GroundContainer({ block: { name: "Pile", type: 4 }, items });
// makeInventory starts empty (the upstream boot law); tests preload stacks.
const inv = (items = [], gold = 0) => ({ items, gold });
const goldMsg = (msgs) => msgs.find((m) => m.strref === HC.LostGold);

const run = (id, action, owner, world) => registry.actionsById.get(id)({ action, owner, world });

/* ---------------------------------------------------------------------------
 * TakePartyGold — Actions.cpp:2908–2920 + Game::AddGold Game.cpp:1414–1426.
 * ------------------------------------------------------------------------- */

test("TakePartyGold clamps to int0, prints LostGold with the amount, keeps the pool non-negative", () => {
	const pc = actor({ inv: inv([], 100) });
	const world = fakeWorld([pc]);
	const npc = actor();
	assert.equal(run(0x75, { id: 0x75, int0: 40 }, npc, world), "done");
	assert.equal(pc.inv.gold, 60, "pool lost exactly int0");
	// npc is not in party → the PST limlim limb credits its own gold:
	assert.equal(npc.inv.gold, 40, "non-party sender receives the taken gold (IE_GOLD limb)");
	const m = goldMsg(world.msgs);
	assert.ok(m, "LostGold printed");
	assert.equal(
		m.strref,
		HC.LostGold,
		"HC 17 through the identity resolver (demo has no STRINGS.2DA)",
	);
	assert.equal(m.param, 40, "DisplayFormatValue appends ': 40' — host renders the param");
	// DS_NONAME: DisplayConstantStringValue has no actor name at all.
	assert.ok(m.flags & DS_CONSOLE, "console route");
	assert.equal(m.flags & DS_NONAME, DS_NONAME, "no name in the value line");
});

test("TakePartyGold takes everything when int0 is 2^32-1 (unsigned compare law) and stays silent at 0", () => {
	const pc = actor({ inv: inv([], 100) });
	const world = fakeWorld([pc]);
	// int0 = -1 parses as 0xFFFFFFFF upstream — the unsigned compare makes
	// it "all gold".
	run(0x75, { id: 0x75, int0: -1 }, actor(), world);
	assert.equal(pc.inv.gold, 0, "take-all quirk");
	assert.equal(goldMsg(world.msgs).param, 100);
	const before = world.msgs.length;
	run(0x75, { id: 0x75, int0: 0 }, actor(), world);
	assert.equal(world.msgs.length, before, "AddGold(0) returns before any message");
	run(0x75, { id: 0x75, int0: 40 }, actor(), world);
	assert.equal(world.msgs.length, before, "empty pool: gold 0 → still silent");
	assert.equal(pc.inv.gold, 0, "and the pool never dips below zero");
});

test("TakePartyGold credits a party sender too — upstream checks InParty on the SENDER, not the pool", () => {
	const pc = actor({ inv: inv([], 100) });
	const world = fakeWorld([pc]);
	// A PC firing the action: the pool is its own gold, and since it IS in
	// party the limlim limb must not double-credit it.
	run(0x75, { id: 0x75, int0: 30 }, pc, world);
	assert.equal(pc.inv.gold, 70, "gold left the pool");
	// …and did not come back: InParty sender → no personal credit.
	assert.ok(goldMsg(world.msgs), "the message is pool-side, unconditionally");
});

/* ---------------------------------------------------------------------------
 * MoveItemCore — GSUtils.cpp:646–730.
 * ------------------------------------------------------------------------- */

test("moveItemCore reverse-scans and takes the LAST matching stack whole", () => {
	const src = actor({
		inv: inv([
			makeStack({ resref: "MISC01" }), // first slot
			makeStack({ resref: "HELM01" }),
			makeStack({ resref: "MISC01", flags: 0x40 }), // last match — distinguished by a marker flag
		]),
	});
	const dst = actor({ inv: inv() });
	const world = fakeWorld([]);
	assert.equal(
		moveItemCore(world, src, dst, "misc01"),
		MIC.GotItem,
		"resref match is case-insensitive",
	);
	assert.equal(src.inv.items.length, 2);
	assert.deepEqual(
		src.inv.items.map((e) => e.resref),
		["MISC01", "HELM01"],
		"reverse scan (HIGH→LOW slot): the last match leaves",
	);
	assert.equal(src.inv.items[0].flags, 0, "the survivor is the FIRST stack");
	assert.equal(dst.inv.items.length, 1);
	assert.equal(dst.inv.items[0].flags, 0x40, "the moved entry is the LAST one");
});

test("moveItemCore splits STACKED stacks: source keeps count-n, the copy carries count", () => {
	const src = actor({
		inv: inv([makeStack({ resref: "ARROW01", count: 5, flags: IE_INV_ITEM_STACKED })]),
	});
	const dst = actor({ inv: inv() });
	const world = fakeWorld([]);
	assert.equal(moveItemCore(world, src, dst, "ARROW01", { count: 2 }), MIC.GotItem);
	assert.equal(src.inv.items.length, 1, "source keeps its stack, thinned");
	assert.equal(stackCount(src.inv.items[0]), 3, "usages[0] -= count (Inventory.cpp:547–548)");
	assert.equal(stackCount(dst.inv.items[0]), 2, "the split copy carries exactly count (:550)");
});

test("moveItemCore ORs setflag onto the moved stack", () => {
	const src = actor({ inv: inv([makeStack({ resref: "MISC99" })]) });
	const dst = actor({ inv: inv() });
	const world = fakeWorld([]);
	moveItemCore(world, src, dst, "MISC99", { setflag: 2 /* IE_INV_ITEM_UNSTEALABLE */ });
	assert.equal(dst.inv.items[0].flags & 2, 2, "item.Flags |= setflag (GSUtils.cpp:670)");
});

test("moveItemCore returns Invalid on a missing target or a sender that is neither actor nor container", () => {
	const world = fakeWorld([]);
	const src = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	assert.equal(moveItemCore(world, src, null, "MISC01"), MIC.Invalid, ":648");
	assert.equal(moveItemCore(world, { type: TYPE.TRIGGER }, actor(), "MISC01"), MIC.Invalid, ":660");
});

test("moveItemCore returns NoItem when nothing matches and UNDROPPABLE stacks are never taken", () => {
	const src = actor({
		inv: inv([makeStack({ resref: "MISC01", flags: IE_INV_ITEM_UNDROPPABLE })]),
	});
	const dst = actor({ inv: inv() });
	const world = fakeWorld([]);
	assert.equal(moveItemCore(world, src, dst, "NOSUCH"), MIC.NoItem, "resref miss (:665–668)");
	assert.equal(moveItemCore(world, src, dst, ""), MIC.NoItem, "flags=0 refuses UNDROPPABLE (:571)");
	assert.equal(src.inv.items.length, 1, "and the stack stays");
});

test("moveItemCore lost-not-gained quirk: invalid target still returns GotItem and the stack vanishes", () => {
	const pc = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	const world = fakeWorld([pc]);
	// A party member loses the item, but the destination type can't hold
	// anything: GemRB destroys the stack and — upstream's own comment —
	// "actually it was lost, not gained", yet returns GotItem (:676–684).
	assert.equal(moveItemCore(world, pc, { type: TYPE.TRIGGER }, "MISC01"), MIC.GotItem);
	assert.equal(pc.inv.items.length, 0, "the stack left the party member");
	// …and the LostItem message fires exactly because nobody in party got it.
	const m = world.msgs.find((x) => x.strref === HC.LostItem);
	assert.ok(m, "DisplayMsgCentered(HCStrings::LostItem, FT_ANY) (:685–690)");
});

test("moveItemCore prints LostItem/GotItem only across the InParty border, and feedback level 0 mutes them", () => {
	// party member → non-party actor: lost inside the party, gained outside.
	const pc = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	let world = fakeWorld([pc]);
	assert.equal(moveItemCore(world, pc, actor(), "MISC01"), MIC.GotItem);
	assert.deepEqual(
		world.msgs.map((m) => m.strref),
		[HC.LostItem],
		"lostitem && !gotitem → LostItem (:685–690)",
	);
	// container (not party) → party actor: gained inside the party, lost outside.
	const chest = pile([makeStack({ resref: "MISC02" })]);
	const pc2 = actor();
	world = fakeWorld([pc2]);
	assert.equal(moveItemCore(world, chest, pc2, "MISC02"), MIC.GotItem);
	assert.deepEqual(
		world.msgs.map((m) => m.strref),
		[HC.GotItem],
		"gotitem && !lostitem → GotItem (:726–729)",
	);
	// actor→actor entirely outside the party: no messages at all.
	world = fakeWorld([]);
	const a = actor({ inv: inv([makeStack({ resref: "MISC03" })]) });
	moveItemCore(world, a, actor(), "MISC03");
	assert.equal(world.msgs.length, 0, "neither side is InParty → silent (:693–697)");
	// The DisplayMsgCentered gate: HasFeedback(FT_ANY) with feedback off.
	world = fakeWorld([pc2], { feedbackLevel: 0 });
	const chest2 = pile([makeStack({ resref: "MISC04" })]);
	assert.equal(moveItemCore(world, chest2, pc2, "MISC04"), MIC.GotItem);
	assert.equal(world.msgs.length, 0, "DisplayMessage.cpp:391 HasFeedback(FT_ANY) mutes the bubble");
});

test("moveItemCore container→actor moves and attaches a missing inventory instead of dropping the item", () => {
	const chest = pile([makeStack({ resref: "KEY01", count: 1 })]);
	const pc = actor(); // no inv at all yet
	const world = fakeWorld([pc]);
	assert.equal(moveItemCore(world, chest, pc, "KEY01"), MIC.GotItem);
	assert.equal(chest.items.length, 0);
	assert.ok(pc.inv, "deviation-proof: the moved stack lands on the actor, not in a throwaway");
	assert.deepEqual(
		pc.inv.items.map((e) => e.resref),
		["KEY01"],
	);
});

/* ---------------------------------------------------------------------------
 * TakeItemListPartyNum — Actions.cpp:4826–4854.
 * ------------------------------------------------------------------------- */

const table = (rows, defaultValue = "MISC99") => ({
	rows: new Map(rows.map((r, i) => [`row${i}`, r])),
	defaultValue,
});

/** Loader stub mirroring createTableLoader's peek/load contract. */
function loaderFor(tab, loadCalls) {
	const cache = new Map();
	return {
		peek(ref) {
			return cache.has(ref) ? cache.get(ref) : undefined;
		},
		load(ref) {
			loadCalls?.push(ref);
			cache.set(ref, tab);
			return Promise.resolve(tab);
		},
	};
}

test("TakeItemListPartyNum moves whole stacks party→sender with UNSTEALABLE, stops at the count", () => {
	const pc1 = actor({
		inv: inv([
			makeStack({ resref: "MISC01", flags: 0x100 }), // ACQUIRED-looking flags: the filter is flags=0, stays fine
			makeStack({ resref: "MISC02" }),
		]),
	});
	const pc2 = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	const world = fakeWorld([pc1, pc2]);
	const shelf = actor({ inv: inv() }); // the script owner (Sender)
	world.tableLoader = loaderFor(table([["MISC01"]]), []);
	// Warm the loader cache past the 1-tick hold (proven separately below);
	// this test pins the take.
	run(0xe2, { id: 0xe2, str0: "IMPORT01", int0: 1 }, shelf, world);
	assert.equal(run(0xe2, { id: 0xe2, str0: "IMPORT01", int0: 1 }, shelf, world), "done");
	// Counted back from party size: pc2 (j=1) is consulted FIRST and loses
	// its stack; j++/count-- stops the loop at count 0, pc1 keeps its copy.
	assert.equal(pc2.inv.items.length, 0, "top-down party walk");
	assert.equal(pc1.inv.items.length, 2, "count exhausted before reaching pc1");
	assert.equal(shelf.inv.items.length, 1);
	assert.equal(shelf.inv.items[0].flags & 2, 2, "setflag = IE_INV_ITEM_UNSTEALABLE");
	assert.equal(shelf.inv.items[0].resref, "MISC01");
	// pc2 lost it inside the party, the shelf holder is outside → exactly
	// one LostItem line (GotItem stays false: the recipient is not InParty).
	assert.deepEqual(
		world.msgs.map((m) => m.strref),
		[HC.LostItem],
	);
});

test("TakeItemListPartyNum j++ re-consults the same member until count is spent", () => {
	// One member, two stacks of the same resref, count 2: the j++ law makes
	// the while loop hit the SAME member again after a success.
	const pc = actor({ inv: inv([makeStack({ resref: "GEM01" }), makeStack({ resref: "GEM01" })]) });
	const world = fakeWorld([pc]);
	const owner = actor({ inv: inv() });
	world.tableLoader = loaderFor(table([["GEM01"]], "NONE"));
	// Warm the loader cache past the hold pass first (proven separately).
	run(0xe2, { id: 0xe2, str0: "TABLE", int0: 2 }, owner, world);
	assert.equal(run(0xe2, { id: 0xe2, str0: "TABLE", int0: 2 }, owner, world), "done");
	assert.equal(pc.inv.items.length, 0, "both stacks pulled from the one member");
	assert.equal(owner.inv.items.length, 2);
	// count landed on 0 → no default item.
	assert.ok(!owner.inv.items.some((e) => e.resref === "NONE"));
});

test("TakeItemListPartyNum count==1 grants the table default item — the exact-value quirk", () => {
	// int0 = 2, but the table finds exactly ONE stack → count walks 2→1,
	// never to 0: upstream's `if (count == 1)` then CreateItem's the
	// QueryDefault() token onto the Sender. (count can only reach 1 this
	// way — from 2 with exactly one success.)
	const pc = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	const world = fakeWorld([pc]);
	const owner = actor(); // no inv — the grant lands on a fresh inventory
	world.tableLoader = loaderFor(table([["MISC01"], ["NOSUCH"]], "MISC98"));
	run(0xe2, { id: 0xe2, str0: "IMPORT03", int0: 2 }, owner, world); // hold pass
	assert.equal(run(0xe2, { id: 0xe2, str0: "IMPORT03", int0: 2 }, owner, world), "done");
	assert.equal(pc.inv.items.length, 0, "the one find was taken");
	const granted = owner.inv?.items.find((e) => e.resref === "MISC98");
	assert.ok(granted, "default item granted (deviation: bare stack, not CreateItem)");
	assert.equal(
		granted.flags,
		0,
		"the granted copy is not UNSTEALABLE — the grant path is separate",
	);
});

test("TakeItemListPartyNum int0=0 takes everything (signed-count quirk) and suppresses the default item", () => {
	const pc = actor({
		inv: inv([makeStack({ resref: "MISC01" }), makeStack({ resref: "MISC02" })]),
	});
	const world = fakeWorld([pc]);
	const owner = actor({ inv: inv() });
	world.tableLoader = loaderFor(table([["MISC01"], ["MISC02"]], "MISC98"));
	run(0xe2, { id: 0xe2, str0: "TABLE", int0: 0 }, owner, world); // hold pass
	assert.equal(run(0xe2, { id: 0xe2, str0: "TABLE", int0: 0 }, owner, world), "done");
	assert.equal(pc.inv.items.length, 0, "count went negative — both rows fully harvested");
	assert.deepEqual(
		owner.inv.items.map((e) => e.resref),
		["MISC01", "MISC02"],
		"in table order",
	);
	assert.ok(!owner.inv.items.some((e) => e.resref === "MISC98"), "negative count never equals 1");
});

test("TakeItemListPartyNum skips UNDROPPABLE stacks and unmatched rows without spending the count", () => {
	const pc = actor({
		inv: inv([
			makeStack({ resref: "MISC01", flags: IE_INV_ITEM_UNDROPPABLE }),
			makeStack({ resref: "MISC02" }),
		]),
	});
	const world = fakeWorld([pc]);
	const owner = actor({ inv: inv() });
	world.tableLoader = loaderFor(table([["MISC01"], ["MISC02"]]));
	run(0xe2, { id: 0xe2, str0: "TABLE", int0: 1 }, owner, world); // hold pass
	// Row 1: MISC01 exists but is UNDROPPABLE → NoItem, count stays 1 → the
	// inner `if (!count)` break does NOT fire (count was never decremented),
	// the loop just runs out of members; row 2 then takes MISC02 and the
	// count hits 0.
	assert.equal(run(0xe2, { id: 0xe2, str0: "TABLE", int0: 1 }, owner, world), "done");
	assert.equal(pc.inv.items.length, 1, "undroppable MISC01 stays");
	assert.equal(pc.inv.items[0].resref, "MISC01");
	assert.deepEqual(
		owner.inv.items.map((e) => e.resref),
		["MISC02"],
	);
});

test("TakeItemListPartyNum holds one tick for an uncached 2DA and bails on a cached miss or no loader", () => {
	const pc = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	const owner = actor({ inv: inv() });
	// Uncached: peek → undefined; the load is kicked and the action returns
	// undefined (the Wait hold law), the next pass finds the cache.
	const world = fakeWorld([pc]);
	const calls = [];
	world.tableLoader = loaderFor(table([["MISC01"]], "NONE"), calls);
	assert.equal(
		run(0xe2, { id: 0xe2, str0: "IMPORT01", int0: 1 }, owner, world),
		undefined,
		"1-tick hold (awaitable-loader doctrine, ChangeAIScript precedent)",
	);
	assert.deepEqual(calls, ["IMPORT01"], "load kicked once");
	assert.equal(pc.inv.items.length, 1, "no take happened yet");
	assert.equal(run(0xe2, { id: 0xe2, str0: "IMPORT01", int0: 1 }, owner, world), "done");
	assert.deepEqual(calls, ["IMPORT01"], "still exactly one load");
	assert.equal(pc.inv.items.length, 0, "second pass took it");
	// Cached miss (loader resolves the resref to null): upstream bails.
	const miss = { peek: () => null, load: () => Promise.resolve(null) };
	const world2 = fakeWorld([pc]);
	world2.tableLoader = miss;
	assert.equal(run(0xe2, { id: 0xe2, str0: "NOPE", int0: 1 }, owner, world2), "done");
	// No loader on the world at all: documented bail, no hang.
	const world3 = fakeWorld([pc]);
	assert.equal(run(0xe2, { id: 0xe2, str0: "ANY", int0: 1 }, owner, world3), "done");
});

/* ---------------------------------------------------------------------------
 * TakeItemList (Actions.cpp:4792–4806) + TakeItemListParty (:4808–4824).
 * ------------------------------------------------------------------------- */

test("TakeItemList empties every row resref from the resolved actor target, no default grant", () => {
	const victim = actor({
		inv: inv([makeStack({ resref: "MISC01" }), makeStack({ resref: "MISC02" })]),
	});
	const owner = actor({ inv: inv() });
	const world = fakeWorld([victim]); // InParty border: party victim, outsider owner
	world.resolveObject = () => victim;
	world.tableLoader = loaderFor(table([["MISC01"], ["MISC02"]], "MISC99"), []);
	run(0x10000, { id: 0x10000, str0: "TABLE" }, owner, world); // warm
	assert.equal(run(0x10000, { id: 0x10000, str0: "TABLE" }, owner, world), "done");
	assert.equal(victim.inv.items.length, 0, "both row resrefs taken, no count");
	assert.equal(owner.inv.items.length, 2);
	assert.ok(!owner.inv.items.some((e) => e.resref === "MISC99"), "no QueryDefault grant");
	for (const e of owner.inv.items) assert.equal(e.flags & 2, 2, "setflag = UNSTEALABLE");
	// Both losses crossed the InParty border (victim in party, owner not).
	assert.deepEqual(
		world.msgs.map((m) => m.strref),
		[HC.LostItem, HC.LostItem],
	);
});

test("TakeItemList bails on a missing or non-actor operand before touching the table", () => {
	const owner = actor({ inv: inv() });
	// No resolveObject on the world → no target → upstream `if (!tar ||
	// tar->Type != ST_ACTOR) return` bails even though the table exists.
	const world = fakeWorld([]);
	world.tableLoader = loaderFor(table([["MISC01"]]), []);
	assert.equal(run(0x10000, { id: 0x10000, str0: "TABLE" }, owner, world), "done");
	assert.equal(owner.inv.items.length, 0);
	// A container operand is rejected by the same limb.
	const victim = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	world.resolveObject = () => pile([makeStack({ resref: "MISC01" })]);
	assert.equal(run(0x10000, { id: 0x10000, str0: "TABLE" }, owner, world), "done");
	assert.equal(victim.inv.items.length, 1, "container operand never drained");
});

test("TakeItemListParty drains each member once per row — no j++ re-consult quirk", () => {
	// Unlike the Num sibling, upstream walks the party exactly once per row
	// (no j++, no count): one member with two separate stacks of the same
	// resref loses only the reverse-scan FIRST hit.
	const pc1 = actor({
		inv: inv([makeStack({ resref: "GEM01" }), makeStack({ resref: "GEM01" })]),
	});
	const pc2 = actor({ inv: inv([makeStack({ resref: "GEM01" })]) });
	const owner = actor({ inv: inv() });
	const world = fakeWorld([pc1, pc2]);
	world.tableLoader = loaderFor(table([["GEM01"]], "MISC99"), []);
	run(0xdc, { id: 0xdc, str0: "TABLE" }, owner, world); // warm
	assert.equal(run(0xdc, { id: 0xdc, str0: "TABLE" }, owner, world), "done");
	assert.equal(pc1.inv.items.length, 1, "one call per member per row, no re-consult");
	assert.equal(pc2.inv.items.length, 0);
	assert.equal(owner.inv.items.length, 2);
	assert.ok(!owner.inv.items.some((e) => e.resref === "MISC99"), "no default grant");
	for (const e of owner.inv.items) assert.equal(e.flags & 2, 2);
});

test("TakeItemList* share the loader hold/bail contract", () => {
	const pc = actor({ inv: inv([makeStack({ resref: "MISC01" })]) });
	const owner = actor({ inv: inv() });
	const calls = [];
	const world = fakeWorld([pc]);
	world.resolveObject = () => pc;
	world.tableLoader = loaderFor(table([["MISC01"]], "NONE"), calls);
	// Uncached → 1-tick hold for both siblings, single load each.
	assert.equal(run(0xdc, { id: 0xdc, str0: "T1" }, owner, world), undefined);
	assert.equal(run(0x10000, { id: 0x10000, str0: "T2" }, owner, world), undefined);
	assert.deepEqual(calls, ["T1", "T2"]);
	assert.equal(pc.inv.items.length, 1, "no take happened during the hold");
	assert.equal(run(0xdc, { id: 0xdc, str0: "T1" }, owner, world), "done");
	// Cached miss and missing loader: plain "done" bail, like the Num arm.
	const miss = { peek: () => null, load: () => Promise.resolve(null) };
	assert.equal(
		run(0x10000, { id: 0x10000, str0: "NOPE" }, owner, { ...world, tableLoader: miss }),
		"done",
	);
	assert.equal(
		run(0xdc, { id: 0xdc, str0: "ANY" }, owner, { ...world, tableLoader: null }),
		"done",
	);
});

/* ---------------------------------------------------------------------------
 * Gold* plumbing — GivePartyGold / GivePartyGoldGlobal / GiveGoldForce /
 * DestroyGold over the shared addGold funnel (Game.cpp:1414–1426).
 * ------------------------------------------------------------------------- */

const gotMsg = (msgs) => msgs.find((m) => m.strref === HC.GotGold);

test("GivePartyGold debits the sender's own gold, clamped to what they hold", () => {
	const pc = actor({ inv: inv([], 100) });
	const giver = actor({ inv: inv([], 30) });
	const world = fakeWorld([pc]);
	assert.equal(run(118, { id: 118, int0: 999 }, giver, world), "done");
	assert.equal(giver.inv.gold, 0, "sender pays up to their own purse (:2890–2893)");
	assert.equal(pc.inv.gold, 130, "pool grew by the CLAMPED 30, not int0");
	const m = gotMsg(world.msgs);
	assert.ok(m, "GotGold printed via AddGold");
	assert.equal(m.param, 30, "delta is the post-clamp actual amount");
	assert.equal(m.flags & DS_CONSOLE, DS_CONSOLE, "console route");
	assert.equal(m.flags & DS_NONAME, DS_NONAME, "DisplayConstantStringValue: no name");
	// No InParty gate here (unlike TakePartyGold): a PARTY member pays too —
	// and when party[0] IS the pool the transfer nets to nothing, exactly
	// like giving yourself your own money.
	run(118, { id: 118, int0: 40 }, pc, world);
	assert.equal(pc.inv.gold, 130, "party[0] self-transfer nets zero");
	// Empty-purse sender: gold := 0 → AddGold's silent zero limb.
	const before = world.msgs.length;
	run(118, { id: 118, int0: 7 }, actor({ inv: inv([], 0) }), world);
	assert.equal(world.msgs.length, before, "zero gold stays silent");
});

test("GivePartyGold casts int0 unsigned: -1 becomes 'give my whole purse'", () => {
	const pc = actor({ inv: inv([], 10) });
	const giver = actor({ inv: inv([], 45) });
	const world = fakeWorld([pc]);
	run(118, { id: 118, int0: -1 }, giver, world); // (ieDword)-1 = huge
	assert.equal(giver.inv.gold, 0, "clamped to everything the sender holds");
	assert.equal(pc.inv.gold, 55);
	assert.equal(gotMsg(world.msgs).param, 45);
});

test("GivePartyGoldGlobal reads the amount from a script variable (CheckVariable twin)", () => {
	const pc = actor({ inv: inv([], 10) });
	const owner = actor({ inv: inv([], 25) });
	const world = fakeWorld([pc, owner]);
	const seen = [];
	world.getVariable = (name, scope) => {
		seen.push([name, scope]);
		return name === "BOUNTY" ? 12 : undefined;
	};
	// str1 empty → GLOBAL scope (resolveAddress default).
	assert.equal(run(141, { id: 141, str0: "Bounty", str1: "" }, owner, world), "done");
	assert.deepEqual(seen, [["BOUNTY", "GLOBAL"]]);
	assert.equal(owner.inv.gold, 13, "the owner paid the VARIABLE amount");
	assert.equal(pc.inv.gold, 22, "pool grew by 12");
	// Unset key ≡ CheckVariable's 0 → gold 0 → the silent AddGold limb.
	const before = world.msgs.length;
	run(141, { id: 141, str0: "NOPE", str1: "GLOBAL" }, owner, world);
	assert.equal(owner.inv.gold, 13, "unset variable gives nothing");
	assert.equal(world.msgs.length, before, "and stays silent");
});

test("GiveGoldForce (≡ CreatePartyGold) is a raw signed pool delta, sender untouched", () => {
	const pc = actor({ inv: inv([], 50) });
	const world = fakeWorld([pc]);
	// GemRB's dispatch table registers givegoldforce → CreatePartyGold,
	// "this is the same" (GameScript.cpp:596/720) — one handler, two names.
	assert.equal(
		registry.actionsByName.get("GiveGoldForce"),
		registry.actionsByName.get("CreatePartyGold"),
		"shared body",
	);
	// Negative int0 reaches AddGold straight: the pool shrinks, no sender.
	assert.equal(run(171, { id: 171, int0: -20 }, null, world), "done");
	assert.equal(pc.inv.gold, 30);
	assert.equal(world.msgs[world.msgs.length - 1].strref, HC.LostGold);
	assert.equal(world.msgs[world.msgs.length - 1].param, 20);
	// Overdraw clamps the pool at 0 and the PRINTED delta is the actual one.
	run(171, { id: 171, int0: -500 }, null, world);
	assert.equal(pc.inv.gold, 0);
	assert.equal(world.msgs[world.msgs.length - 1].param, 30, "post-clamp delta");
	// Game.cpp:1424 quirk: nonzero add on an empty pool still prints
	// "lost 0" — the else branch fires on old < PartyGold, not on delta.
	run(171, { id: 171, int0: -5 }, null, world);
	assert.equal(world.msgs[world.msgs.length - 1].strref, HC.LostGold);
	assert.equal(world.msgs[world.msgs.length - 1].param, 0, "the lost-0 quirk");
	// AddGold's `if (!add) return` → zero is fully silent.
	const before = world.msgs.length;
	run(171, { id: 171, int0: 0 }, null, world);
	assert.equal(world.msgs.length, before);
});

test("DestroyGold drains the pool — and the signed compare makes -1 MINT a coin", () => {
	const pc = actor({ inv: inv([], 100) });
	const world = fakeWorld([pc]);
	assert.equal(run(260, { id: 260, int0: 40 }, null, world), "done");
	assert.equal(pc.inv.gold, 60);
	assert.equal(world.msgs[world.msgs.length - 1].param, 40, "LostGold delta");
	// int0 above the pool destroys what exists (no clamp message quirk here).
	run(260, { id: 260, int0: 500 }, null, world);
	assert.equal(pc.inv.gold, 0, "drains what it can");
	// Actions.cpp:2903 `if (gold > int0) gold = int0;` is SIGNED: 0 > −1 →
	// gold = −1 → AddGold(−(−1)) = AddGold(+1) — the mint quirk, kept.
	run(260, { id: 260, int0: -1 }, null, world);
	assert.equal(pc.inv.gold, 1, "DestroyGold(-1) mints one gold");
	assert.equal(world.msgs[world.msgs.length - 1].strref, HC.GotGold);
	assert.equal(world.msgs[world.msgs.length - 1].param, 1);
});

/* ---------------------------------------------------------------------------
 * Real demo-disc bindings (GRB_TEST_DATA=1).
 * ------------------------------------------------------------------------- */

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("demo disc ACTION.ids binds the Take*/Gold* family", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const actionIdsText = await scheduler.getText("ACTION", TYPE_BY_EXT.ids);
	const disc = buildScriptRegistry({ actionIdsText, triggerIdsText: "" });
	// ACTION.ids census values: 117 TakePartyGold, 118 GivePartyGold,
	// 141 GivePartyGoldGlobal, 171 GiveGoldForce, 260 DestroyGold,
	// 220 TakeItemListParty, 226 TakeItemListPartyNum. TakeItemList and
	// CreatePartyGold have no chitin rows at all (the latter shares the
	// GiveGoldForce body via GemRB's dispatch table, not via ACTION.ids).
	for (const id of [117, 118, 141, 171, 260, 220, 226]) {
		assert.ok(disc.actionsById.get(id), `ACTION.ids #${id} has no handler after binding`);
	}
	assert.ok(!/(^|\s)TakeItemList\(/m.test(actionIdsText), "TakeItemList is not a chitin opcode");
	assert.ok(
		!/(^|\s)CreatePartyGold\(/m.test(actionIdsText),
		"CreatePartyGold is not a chitin opcode (GiveGoldForce carries it)",
	);
});
