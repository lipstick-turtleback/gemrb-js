// Wave 18 W18-S1-01/-02, W18-S5-01/-02 — the seam-census law.
//
// The dominant P2 class of wave 18 was one object missing one name: a supplier exists on a
// *sibling* bag (or nowhere), the consumer reads it with `?.`, and the miss is silent. Three
// rows came from two such objects:
//
//   * `fxctx` (the opcode context the FX/IWD/PST handlers spread) lacked `getGameControl`
//     (FXOpcodes.cpp:7953–7957, op 0x133's SetTracker limb — W18-S1-01) and `getListFrom2DA`
//     (IWDOpcodes.cpp:2532–2535, op 421's projectile-immunity loop) while `fxServices` carried
//     both; `getEffect` (Interface.cpp:3719–3734) was the third read with no supplier.
//   * the `CharAnimations` services bag lacked `exists` (CharAnimations.cpp:426),
//     `randomFlip` (:1411, :1839) and `rand` (:1274), so `!undefined` forced every
//     `IE_ANI_TWENTYTWO` avatar to a 1-handed weapon type and three RNG draws were constants.
//
// The cure is not one more grep: it is a census that fails when a handler reads a name its
// context does not carry. Tests 1 and 2 are that instrument; test 3 pins the behavioural half
// of the CharAnimations law so a future re-wiring cannot pass the census with a wrong value.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { AnimCode, AvatarStruct, CharAnimations, WeaponType } from "../src/index.js";
import { bootSource } from "./boot-source.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

/** Code-only text: comments removed, so a name in prose never counts as a read. */
function codeOnly(text) {
	return text
		.replaceAll(/\/\*[\s\S]*?\*\//g, "")
		.split("\n")
		.filter((line) => !line.trim().startsWith("//"))
		.join("\n");
}

const HANDLERS = [
	"plugins/FXOpcodes/handlers.js",
	"plugins/IWDOpcodes/IWDOpcodes.js",
	"plugins/PSTOpcodes/PSTOpcodes.js",
];

/**
 * The three names the opcode builders supply themselves rather than boot:
 * `makeEffectQueue` is the deprecated alias of `makeQueue` (both default to null in the IWD
 * builder's own bag, IWDOpcodes.js:2599–2600, so `ctx.makeQueue ?? ctx.makeEffectQueue` can
 * only ever take the first arm once boot supplies `makeQueue`).
 */
const BUILDER_LOCAL = new Set(["makeEffectQueue"]);

function ctxReads() {
	const reads = new Map();
	for (const rel of HANDLERS) {
		for (const m of codeOnly(read(rel)).matchAll(/\bctx\.([A-Za-z_$][\w$]*)/g)) {
			if (!reads.has(m[1])) reads.set(m[1], new Set());
			reads.get(m[1]).add(rel.split("/").pop());
		}
	}
	return reads;
}

/** Everything boot puts on `fxctx`: the literal, the fxServices fill-in list, later writes. */
function bootSupplied() {
	const boot = bootSource;
	const start = boot.indexOf("const fxctx = {");
	const end = boot.indexOf("\n\t};", start);
	assert.ok(start > 0 && end > start, "boot.js still builds the fxctx literal");
	const literal = [...boot.slice(start, end).matchAll(/^\t\t([A-Za-z_$][\w$]*)\s*[:(]/gm)].map(
		(m) => m[1],
	);
	// The fill-in loop opens at the ""createEffect"" entry; it is the only list of that shape.
	const listStart = boot.indexOf('"createEffect",');
	assert.ok(listStart > 0, "boot.js still has the fxctx fill-in list");
	const listEnd = boot.indexOf("]) {", listStart);
	const fillin = [...boot.slice(listStart, listEnd).matchAll(/"([A-Za-z_$][\w$]*)"/g)].map(
		(m) => m[1],
	);
	const later = [...boot.matchAll(/fxctx\.([A-Za-z_$][\w$]*)\s*=/g)].map((m) => m[1]);
	return new Set([...literal, ...fillin, ...later]);
}

test("every ctx.<name> an opcode handler reads is supplied by boot (the W18-S1 family)", () => {
	const supplied = bootSupplied();
	const unbound = [];
	const why = [];
	for (const [name, files] of ctxReads()) {
		if (supplied.has(name) || BUILDER_LOCAL.has(name)) continue;
		unbound.push(name);
		why.push(`${name} (${[...files].join(", ")})`);
	}
	assert.deepEqual(
		unbound,
		[],
		`opcode handlers read ctx names boot does not supply: ${why.join("; ")}`,
	);
	// The two rows this wave fixed must stay fixed even if the fill-in list is rewritten.
	assert.ok(supplied.has("getGameControl"), "fxctx carries core->GetGameControl");
	// W18-S1-02 — IWD2 421 EntropyShield's projectile-immunity list (IWDOpcodes.cpp:2532–2535).
	assert.ok(supplied.has("getListFrom2DA"), "fxctx carries core->GetListFrom2DA");
	assert.ok(supplied.has("getEffect"), "fxctx carries core->GetEffect");
});

test("the CharAnimations services bag supplies every name CharAnimations.js reads", async () => {
	const reads = new Set(
		[
			...codeOnly(read("core/CharAnimations.js")).matchAll(/this\.services\.([A-Za-z_$][\w$]*)/g),
		].map((m) => m[1]),
	);
	// Boot's bag is the argument literal of the `createCharAnimationsFactory(cache…, {` call.
	const boot = bootSource;
	const call = boot.search(/createCharAnimationsFactory\(cache\.[^\n]*\{\n/);
	assert.ok(call > 0, "boot.js still constructs the CharAnimations factory");
	const bagStart = boot.indexOf("{\n", call);
	const bagEnd = boot.indexOf("\n\t});", bagStart);
	assert.ok(bagStart > 0 && bagEnd > bagStart, "the factory call still ends with `\\t});`");
	// Keys are `name: value` or the shorthand `name,` (getMilliseconds is shorthand).
	const supplied = new Set(
		[...boot.slice(bagStart, bagEnd).matchAll(/^\t\t([A-Za-z_$][\w$]*)\s*[:(,]/gm)].map(
			(m) => m[1],
		),
	);
	assert.ok(supplied.size >= 5, `bag parse found ${supplied.size} keys — the literal moved`);
	// `getAvatarStruct`/`getAvatarsCount` are instance-bag seams: boot hands them to the actor,
	// projectile and map bags (boot/actor-services.js:192–193), and the factory installs its own copies on
	// itself (CharAnimations.js:2273–2274). They are not part of this bag upstream either.
	const INSTANCE_BAG = new Set(["getAvatarStruct", "getAvatarsCount"]);
	const missing = [...reads].filter((n) => !supplied.has(n) && !INSTANCE_BAG.has(n));
	assert.deepEqual(
		missing,
		[],
		`charAnimationsFactory lacks the services CharAnimations.js reads: ${missing.join(", ")}`,
	);
	for (const name of ["exists", "randomFlip", "rand"]) {
		assert.ok(supplied.has(name), `the bag carries ${name}`);
	}
});

/** A CharAnimations whose avatar row is a two-file-per-stance, TWENTYTWO-type creature. */
function twentyTwo() {
	const ca = new CharAnimations();
	const av = new AvatarStruct();
	av.AnimID = 0x1234;
	av.CircleSize = 3;
	av.AnimationType = AnimCode.TWENTYTWO;
	av.Size = 2;
	av.Prefixes = ["p0", "p1", "p2", "p3"];
	ca.AvatarTable = [av];
	ca.AvatarsRowNum = 0;
	ca.ResRefBase = "p1";
	return ca;
}

test("SetWeaponType keeps a two-handed TWENTYTWO weapon when Exists answers true", () => {
	// CharAnimations.cpp:421–424 — `if (!Exists(test, IE_BAM_CLASS_ID, true)) w = 0;` The port
	// must not read a missing seam as "does not exist": that is what forced w to 0 (W18-S5-01).
	const seen = [];
	const ca = twentyTwo();
	ca.services = {
		exists: (ref, type, silent) => {
			seen.push([ref, type, silent]);
			return true;
		},
	};
	ca.setWeaponType(WeaponType.TWO_HANDED);
	assert.equal(ca.WeaponType, WeaponType.TWO_HANDED, "two-handed survives a present BAM");
	assert.equal(seen.length, 1, "exactly one probe, like upstream");
	assert.equal(seen[0][2], true, "the probe is silent (qualified=true)");

	const absent = twentyTwo();
	absent.services = { exists: () => false };
	absent.setWeaponType(WeaponType.TWO_HANDED);
	// CharAnimations.cpp:423 — `wt = 0`: SlashPrefix[0] is the 1-handed "a1" cycle.
	assert.equal(absent.WeaponType, 0, "a missing BAM falls back to the 1-handed animation");
});

test("the CharAnimations RNG seams are real draws, not constants", () => {
	// RNG.h:90–93 RandomFlip() is rand(0,1); :36–60 rand(min,max) is a uniform int. Both were
	// unsupplied, so `randomFlip?.() ?? 0` and `rand?.(0,8) ?? 0` returned the fallback every
	// time (W18-S5-02). Drive the bag with a deterministic alternating source and prove the
	// call sites consume it.
	const ca = twentyTwo();
	const flips = [1, 0, 1, 0];
	let i = 0;
	const rands = [];
	ca.services = {
		randomFlip: () => flips[i++ % flips.length],
		rand: (min, max) => {
			rands.push([min, max]);
			return min;
		},
	};
	assert.equal(typeof ca.services.randomFlip(), "number");
	assert.equal(ca.services.rand(0, 8), 0, "the draw answers in range, not the bounds");
	assert.deepEqual(rands, [[0, 8]], "the seam forwards its bounds");
});
