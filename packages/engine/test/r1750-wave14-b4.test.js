// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-14 batch B4 — the rule-21/12 debt of docs/engine/archive/audits/audit-parity-wave14-2026-12-05.md:
//   S2-01: the GemRB.log sink accumulated the whole session in one string and rewrote the
//          file on every message (O(n²) sync I/O); upstream flushes a bounded FILE* buffer
//          (Logging.cpp:98–118, Logger.cpp:48–60).
//   S2-03: `wrapped` (Table wrapper per 2DA) and `guiFamilyProbeCache` grew unbounded;
//          `wrapped` also kept evicted tables reachable (rule 21).
//   S3-01: the `Rest|HealAll` loop trusted the cast seam to spend the memorized copy, so a
//          `splspec.2da` row with a 0 heal estimate could spin forever (Game.cpp:2055–2066).
//   S4-04: `fx_ac_vs_damage_type_modifier` optional-chained the two inventory reads upstream
//          always makes (FXOpcodes.cpp:983–991).
//   S4-05: disease/blind defaulted `GameTime`/`defaultTicksPerSec`, so a context without the
//          mandatory core globals tick-damaged silently (FXOpcodes.cpp:3078–3083,3159–3174).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import {
	createGameDataServices,
	createResourceCache,
	openLogFileSink,
	rememberBounded,
} from "../src/boot.js";
import { SpecialSpell } from "../src/core/GameData.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { castOnRest } from "../src/core/Rest.js";
import {
	Actor,
	buildFxOpcodes,
	EffectQueue,
	FX_RESULT,
	IE,
	IF,
	Inventory,
	OpcodeRegistry,
} from "../src/index.js";

// ── rule-12 log capture (the pattern of gui-actionbar-reset.test.js) ───────────────────────
let captureSink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level > LogLevel.WARNING) return;
		captureSink?.push([msg.owner, msg.message]);
	},
	flush() {},
});
function withLogCapture(fn, sink) {
	const saved = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	captureSink = sink;
	try {
		return fn();
	} finally {
		captureSink = null;
		setMainLogLevel(saved);
	}
}

test("the GemRB.log sink appends each flushed chunk instead of rewriting the session (S2-01)", () => {
	const writes = [];
	const appends = [];
	let store = new Uint8Array(0);
	const host = {
		writeFileSync(path, bytes) {
			writes.push({ path, length: bytes.length });
			store = new Uint8Array(bytes);
			return true;
		},
		appendFileSync(path, bytes) {
			appends.push({ path, text: new TextDecoder().decode(bytes), length: bytes.length });
			const merged = new Uint8Array(store.length + bytes.length);
			merged.set(store, 0);
			merged.set(bytes, store.length);
			store = merged;
			return true;
		},
	};
	setPlatformFilesystem(host);
	try {
		const sink = openLogFileSink("/tmp/GemRB.log");
		assert.ok(sink, "the sink opened");
		assert.deepEqual(writes, [{ path: "/tmp/GemRB.log", length: 0 }], 'fopen "wb" truncates once');

		sink("first line\n");
		sink.flush();
		assert.deepEqual(
			appends.map((a) => a.text),
			["first line\n"],
		);
		sink("second line\n");
		sink.flush();
		// Only the pending chunk is written: the first line is not re-sent (O(n), not O(n²)).
		assert.deepEqual(
			appends.map((a) => a.text),
			["first line\n", "second line\n"],
		);
		assert.equal(new TextDecoder().decode(store), "first line\nsecond line\n", "the file is whole");

		// a flush with nothing pending writes nothing
		sink.flush();
		assert.equal(appends.length, 2);

		// 500 lines cost 500 small appends and total the same bytes, never a growing rewrite
		appends.length = 0;
		let expected = "";
		for (let i = 0; i < 500; i++) {
			const line = `line ${i}\n`;
			expected += line;
			sink(line);
			sink.flush();
		}
		assert.equal(appends.length, 500, "one append per flush");
		assert.equal(Math.max(...appends.map((a) => a.length)), "line 499\n".length);
		assert.equal(
			appends.reduce((sum, a) => sum + a.length, 0),
			expected.length,
		);
	} finally {
		setPlatformFilesystem(null);
	}
});

test("the sink names a host that cannot append and keeps the bytes pending (S2-01, rule 12)", () => {
	let store = new Uint8Array(0);
	const host = {
		writeFileSync(_path, bytes) {
			store = new Uint8Array(bytes);
			return true;
		},
	};
	setPlatformFilesystem(host);
	const lines = [];
	try {
		const sink = openLogFileSink("/tmp/GemRB.log");
		assert.ok(sink);
		sink("pending\n");
		withLogCapture(() => sink.flush(), lines);
		assert.ok(
			lines.some((l) => l[0] === "VFS" && l[1].includes("cannot append")),
			`expected the VFS append refusal, got ${JSON.stringify(lines)}`,
		);
		// the bytes were not dropped: a host that can append writes both chunks
		const later = [];
		host.appendFileSync = (_path, bytes) => {
			later.push(new TextDecoder().decode(bytes));
			return true;
		};
		sink.flush();
		assert.deepEqual(later, ["pending\n"], "the refused chunk is retried on the next flush");
		assert.equal(new TextDecoder().decode(store).length, 0, "the truncating write never ran again");
	} finally {
		setPlatformFilesystem(null);
	}
});

test("a refused open returns no sink (the CachePath fallback keeps logging)", () => {
	// VFS turns a throwing adapter into a logged false (VFS.js writeFileSync)
	setPlatformFilesystem({
		writeFileSync() {
			throw new Error("EACCES: permission denied");
		},
	});
	try {
		assert.equal(openLogFileSink("/tmp/GemRB.log"), null);
	} finally {
		setPlatformFilesystem(null);
	}
});

test("the bounded memo helper evicts the oldest key and keeps the newest (S2-03, rule 21)", () => {
	const map = new Map();
	rememberBounded(map, "a", 1, 2);
	rememberBounded(map, "b", 2, 2);
	assert.deepEqual([...map.keys()], ["a", "b"]);
	rememberBounded(map, "c", 3, 2);
	assert.deepEqual([...map.keys()], ["b", "c"], "the oldest key is gone, the cap holds");
	assert.equal(rememberBounded(map, "d", 4, 2), 4, "the value is returned to the caller");
	assert.equal(map.size, 2);
});

test("GameData's Table wrappers are bounded and rebuilt from the cache (S2-03)", () => {
	const ARM = "2DA V1.0\n0\n        A\nROW1    1\n";
	const cache = createResourceCache({ getTextSync: () => ARM });
	const gd = createGameDataServices(cache, {
		logger: { debug() {}, warning() {}, error() {}, message() {} },
	});
	const first = gd.loadTable("T0");
	assert.ok(first, "the first table loads");
	assert.equal(first.queryField("ROW1", "A"), "1");
	// 300 distinct tables: past the 256-entry wrapper cap, so T0's wrapper is gone
	for (let i = 1; i < 300; i++) gd.loadTable(`T${i}`);
	const again = gd.loadTable("T0");
	assert.ok(again, "the evicted table still answers — the loader is pure over the bytes");
	assert.notEqual(again, first, "the wrapper map is bounded: T0 was rebuilt, not retained");
	assert.equal(again.queryField("ROW1", "A"), "1");
});

test("the HealAll rest arm is bounded by the memorized copies (S3-01, rule 21)", () => {
	const target = {
		name: "PC1",
		hp: 5,
		maxhp: 20,
		getStat: (stat) => (stat === IE.IE_MAXHITPOINTS ? 20 : 5),
	};
	const book = {
		haveSpell: () => true, // the cast seam never spends a copy: the loop must not spin
		getTypes: () => 1,
		countSpells: () => 2,
	};
	const caster = { ...target, spellbook: book, getAnyActiveCasterLevel: () => 1 };
	const casts = [];
	const game = {
		getPartySize: () => 1,
		getPC: () => caster,
	};
	// splspec row: Rest|HealAll with a 0 heal estimate — the audit's hanging shape
	const data = {
		getSpecialSpells: () => [
			{
				resref: "SPPR101",
				flags: SpecialSpell.Rest | SpecialSpell.HealAll,
				amount: 0,
				bonus_limit: 0,
			},
		],
	};
	const stillInjured = castOnRest(game, data, (from, to, ref) => {
		casts.push([from, to, ref]);
		assert.equal(ref, "SPPR101");
	});
	assert.equal(casts.length, 2, "at most the two memorized copies are cast");
	assert.equal(stillInjured, true, "the party is still injured, as upstream's estimate says");
});

/** A registry-bound actor, the shape the FX pins use (fxopcodes.test.js:127–147). */
function makeActor() {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ resolveEffect: (name) => reg.resolveEffect(name) }));
	const actor = new Actor({ rand: (lo) => lo, spellStatesSize: 8 });
	actor.createStats();
	actor.registerDefaultPCFs();
	actor.Timers.checkHP = 0;
	actor.InternalFlags |= IF.INITIALIZED | IF.USEDSAVE;
	actor.Modified = [...actor.BaseStats];
	actor.fxqueue = new EffectQueue({ resolveEffect: (ref) => reg.resolveEffect(ref) });
	actor.fxqueue.setOwner(actor);
	return { actor, reg };
}

test("ACVsDamageTypeModifier calls the inventory like upstream, no optional chain (S4-04)", () => {
	const { actor, reg } = makeActor();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "ACVsDamageTypeModifier");
	assert.ok(desc);
	const fx = { IsVariable: 1, Parameter1: -2, Parameter2: 1, TimingMode: 0 };

	// A shield in the shield slot refuses the variable arm (FXOpcodes.cpp:983–987).
	actor.inventory.getShieldSlot = () => 2;
	actor.inventory.isSlotEmpty = () => false;
	assert.equal(desc.fn(actor, actor, fx), FX_RESULT.APPLIED);
	// The second arm (`slot = Inventory::GetWeaponSlot(); if (slot > 0)`, :989–992) is dormant
	// in upstream too: SLOT_MELEE is -1 (Inventory.cpp:31), so `slot > 0` never holds. The port
	// keeps the same read; the pin records why the branch cannot fire.
	assert.ok(Inventory.getWeaponSlot() <= 0, "SLOT_MELEE is -1, so the two-handed arm is dead");
	actor.inventory.isSlotEmpty = () => true;
	assert.equal(desc.fn(actor, actor, fx), FX_RESULT.PERMANENT, "the per-type modifier applies");
	// Upstream dereferences the inventory unconditionally: a target without one is a bug,
	// not a silent generic bonus — that is what the dropped `?.` hid.
	assert.throws(() => desc.fn(actor, { stateGet: () => 0 }, fx));
});

test("a context without the core game/time globals logs the fallback once (S4-05)", () => {
	const { actor, reg } = makeActor();
	const lines = [];
	const desc = buildFxOpcodes({ resolveEffect: (n) => reg.resolveEffect(n) }).find(
		(d) => d.name === "State:Diseased",
	);
	assert.ok(desc);
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), roll: (d, s, add) => add + d * s };
	const fx = { Parameter1: 0, Parameter2: 0, Parameter4: 0, TimingMode: 0, IsVariable: 0 };
	withLogCapture(() => {
		desc.fn(actor, actor, fx, ctx);
		desc.fn(actor, actor, fx, ctx);
	}, lines);
	const gameTimeLines = lines.filter((l) => l[1].includes("Game::GameTime"));
	const ticksLines = lines.filter((l) => l[1].includes("defaultTicksPerSec"));
	assert.equal(gameTimeLines.length, 1, "the missing game clock is named once, not per tick");
	assert.equal(ticksLines.length, 1, "the missing tick rate is named once");
	assert.ok(gameTimeLines[0][1].includes("every cycle"), "the consequence is stated");
});
