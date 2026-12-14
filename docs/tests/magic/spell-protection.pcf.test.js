// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spell-protection.md §"Overlays": the globe overlays are raised by
// the **post-change-function table**, and that table is the law the page's stat numbers hang on.
//   static const PostChangeFunctionType post_change_functions[MAX_STATS] (Actor.cpp:1525–1558) —
//   a 256-slot stat-indexed table with 51 named slots; slots 64/65/66/67 are
//   pcf_minorglobe / pcf_shieldglobe / pcf_grease / pcf_web and slot 253 is pcf_bounce
//   (ie_stats.h:286–287 puts IE_MINORGLOBE at 64 and IE_SHIELDGLOBE at 65).
// Two dispatch sites run it, and both are pinned here on the real Actor:
//   - Actor::SetStat runs the slot only when the clamped value differs *and* the caller asked
//     (Actor.cpp:2524–2543), so a repeated write never re-raises an overlay;
//   - the RefreshEffects tail runs every slot whose stat changed, or *all* of them on the first
//     pass (Actor.cpp:2858–2865) — that is how op 102's `1 << value` bit write reaches the globe
//     PCF at all.
// The port keeps the table as `PCF_NAMES` (stat index → function name) and binds it through
// `PCF_FUNCTIONS` + `registerDefaultPCFs` (Actor.js:983–1035, 4983–5002); a slot without a
// binding would be skipped silently by `if (fn)`, so test 2 asserts every one of the 51 slots.
import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { OV } from "../../../packages/engine/src/includes/overlays.js";
import { Actor, PCF_NAMES } from "../../../packages/engine/src/index.js";

/**
 * post_change_functions, slot by slot, as literals read off Actor.cpp:1525–1558 — the 51 named
 * slots and nothing else. The three level triplets and the seven colour slots are separate
 * entries here on purpose: the oracle repeats `pcf_color` seven times.
 */
const TABLE = {
	0: "pcf_hitpoint",
	1: "pcf_maxhitpoint",
	31: "pcf_intoxication",
	34: "pcf_level_fighter",
	36: "pcf_stat_str",
	38: "pcf_stat_int",
	39: "pcf_stat_wis",
	40: "pcf_stat_dex",
	41: "pcf_stat_con",
	42: "pcf_stat_cha",
	44: "pcf_xp",
	45: "pcf_gold",
	46: "pcf_morale_break",
	48: "pcf_reputation",
	62: "pcf_entangle",
	63: "pcf_sanctuary",
	64: "pcf_minorglobe",
	65: "pcf_shieldglobe",
	66: "pcf_grease",
	67: "pcf_web",
	68: "pcf_level_mage",
	69: "pcf_level_thief",
	83: "pcf_minhitpoint",
	142: "pcf_berserk",
	201: "pcf_avatarremoval",
	204: "pcf_dbutton",
	205: "pcf_animid",
	206: "pcf_state",
	207: "pcf_extstate",
	208: "pcf_color",
	209: "pcf_color",
	210: "pcf_color",
	211: "pcf_color",
	212: "pcf_color",
	213: "pcf_color",
	214: "pcf_color",
	217: "pcf_alignment",
	218: "pcf_dbutton",
	219: "pcf_armorlevel",
	232: "pcf_class",
	234: "pcf_ea",
	240: "pcf_level_barbarian",
	241: "pcf_level_bard",
	242: "pcf_level_cleric",
	243: "pcf_level_druid",
	244: "pcf_level_monk",
	245: "pcf_level_paladin",
	246: "pcf_level_ranger",
	247: "pcf_level_sorcerer",
	252: "pcf_morale",
	253: "pcf_bounce",
};

/** The stat numbers the page prints, as literals — 64 and 65 are the globe marker stats. */
const IE_MINORGLOBE = 64; // ie_stats.h:286
const IE_SHIELDGLOBE = 65; // ie_stats.h:287

/** An actor whose overlay cells are observable; the PCFs read `svc().hcOverlays`. */
function scene() {
	const added = [];
	const removed = [];
	const overlays = Array.from({ length: 32 }, (_, i) => ({ bam: `OVL${i}` }));
	const services = {
		hcOverlays: overlays,
		hcLocations: 0,
		gameData: { getScriptedAnimation: (ref) => ({ ref, ZOffset: 0, setBlend() {} }) },
		roll: () => 1,
		getGameTime: () => 0,
	};
	const actor = new Actor(services);
	actor.addVVCell = (sca) => added.push(sca.ref);
	actor.removeVVCells = (idx) => removed.push(idx);
	actor.findOverlay = () => false;
	return { actor, added, removed };
}

test("the PCF table is the oracle's: 51 named slots at their exact stat indices (Actor.cpp:1525–1558)", () => {
	assert.equal(Object.keys(PCF_NAMES).length, 51);
	assert.equal(Object.keys(TABLE).length, 51);
	// the whole map, not a sample: a slot that moves or swaps function goes red here
	assert.deepEqual({ ...PCF_NAMES }, TABLE);
	// the globe quartet and the bounce slot, spelled out because the page's overlay law hangs on them
	assert.equal(PCF_NAMES[IE_MINORGLOBE], "pcf_minorglobe");
	assert.equal(PCF_NAMES[IE_SHIELDGLOBE], "pcf_shieldglobe");
	assert.equal(PCF_NAMES[66], "pcf_grease");
	assert.equal(PCF_NAMES[67], "pcf_web");
	assert.equal(PCF_NAMES[253], "pcf_bounce");
	assert.equal(PCF_NAMES[0x40], "pcf_minorglobe", "0x40 is 64 — the two must never drift apart");
});

test("every named slot is bound on a real Actor: no slot is skipped silently (registerDefaultPCFs)", () => {
	const { actor } = scene();
	// `if (fn) this.registerPCF(...)` in Actor.js:4997–4999 drops an unbound name without a word,
	// so the law is the *registry*, not the table text.
	for (const [stat, name] of Object.entries(TABLE)) {
		assert.equal(
			typeof actor.pcfRegistry.get(Number(stat)),
			"function",
			`slot ${stat} (${name}) has no registered function`,
		);
	}
	// and nothing is bound outside the table + the 13 slots the port wires by hand
	const extra = [...actor.pcfRegistry.keys()].filter((k) => !(k in TABLE));
	assert.deepEqual(
		extra.sort((a, b) => a - b),
		[],
		"the hand-wired slots are a subset of TABLE",
	);
});

test("SetStat runs the slot only on a change, and only when the caller asks (Actor.cpp:2536–2540)", () => {
	const { actor } = scene();
	const calls = [];
	actor.registerPCF(17, (_a, oldValue, newValue) => calls.push([oldValue, newValue]));
	actor.setStat(17, 5, 1);
	assert.deepEqual(calls, [[0, 5]], "the first write changes 0 → 5");
	actor.setStat(17, 5, 1);
	assert.deepEqual(calls, [[0, 5]], "a repeated write is not a change");
	actor.setStat(17, 6, 0);
	assert.deepEqual(calls, [[0, 5]], "pcf = 0 suppresses the call even on a change");
	assert.equal(actor.Modified[17], 6, "…but the write itself still lands");
	actor.setStat(17, 7, 1);
	assert.deepEqual(
		calls,
		[
			[0, 5],
			[6, 7],
		],
		"the next flagged change compares against the 6",
	);
});

test("the RefreshEffects tail runs every changed slot, and all of them on the first pass (Actor.cpp:2858–2865)", () => {
	const { actor } = scene();
	const calls = [];
	actor.pcfRegistry.clear();
	actor.registerPCF(17, (_a, o, n) => calls.push([17, o, n]));
	actor.registerPCF(18, (_a, o, n) => calls.push([18, o, n]));
	const previous = actor.Modified.slice();
	actor.Modified[17] = 7;
	previous[17] = 5;
	actor.dispatchPCFs(false, previous);
	assert.deepEqual(calls, [[17, 5, 7]], "only the changed stat");
	calls.length = 0;
	actor.dispatchPCFs(true, previous);
	assert.deepEqual(
		calls,
		[
			[17, 5, 7],
			[18, 0, 0],
		],
		"the first pass runs unchanged slots too",
	);
});

test("a stat 64 / 65 write reaches the overlay through the table: 0b1000 raises nothing, bit 0 does", () => {
	const { actor, added, removed } = scene();
	// op 102 writes `1 << value`; the table is what turns that write into a cell
	actor.setStat(IE_MINORGLOBE, 0b1000, 1);
	assert.deepEqual(added, [], "a lone high bit is not the globe marker");
	actor.setStat(IE_MINORGLOBE, 0b1001, 1);
	assert.deepEqual(added, ["OVL6"], "bit 0 raises OV_MINORGLOBE (6, not 64)");
	actor.setStat(IE_MINORGLOBE, 0, 1);
	assert.deepEqual(removed, [OV.OV_MINORGLOBE]);

	const shield = scene();
	shield.actor.setStat(IE_SHIELDGLOBE, 1, 1);
	assert.deepEqual(shield.added, ["OVL3"], "the shield globe is OV_SHIELDGLOBE (3, not 65)");
	// pcf_bounce (Actor.cpp:1434–1443) is the odd one: any non-zero value raises OV_BOUNCE
	const bounce = scene();
	bounce.actor.setStat(253, 7, 1);
	assert.deepEqual(bounce.added, [`OVL${OV.OV_BOUNCE}`], "the bounce slot reads the whole word");
});
