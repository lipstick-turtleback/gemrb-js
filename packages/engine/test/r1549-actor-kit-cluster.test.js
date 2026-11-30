// r1549 — verify ApplyKit/ApplyClab in Actor.js against upstream Actor.cpp:
// ApplyClab (:814–826, remove!=2 → internal remove=true with diff; remove!=1 →
// remove=false with diff 0; empty/star clab or max==0 → nothing),
// ApplyKit (:762–812, kit row → GetClab clab+kitclass, empty clab → ERROR log + false,
// diff<0 → 0, multiclass → ApplyClab2MC, cls >= classcount → false, kitclass==cls →
// kit clab else class2kits[cls].clab, V2_2 → GetClabIWD2 path).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, CREVersion, IE } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1549: ApplyClab — remove-mode law 2/1/0 with diff threading (:814–826)", () => {
	const loads = [];
	const gameData = {
		loadTable: (clab) => {
			loads.push(clab);
			return {
				getRowCount: () => 2,
				queryField: (j, i) => (loads.push(["cell", j, i]), "*"), // star → skipped
			};
		},
	};
	const a = mkActor({ gameData });

	// empty / star clab or max 0 → nothing
	a.applyClab("", 5, 0);
	a.applyClab("*", 5, 0);
	a.applyClab("CLAB01", 0, 0);
	assert.equal(loads.length, 0, "clab empty/star or max==0 → no table load (:815)");

	// remove=0 → both internals: remove=true with diff, remove=false with diff 0
	loads.length = 0;
	a.applyClab("CLAB01", 5, 0, 2);
	assert.deepEqual(
		loads.filter((x) => typeof x === "string"),
		["CLAB01", "CLAB01"],
		"remove=0 → two internal passes (:817–821)",
	);
	const cells = loads.filter(Array.isArray);
	// first pass remove=true: maxLevel = 5-2 = 3 → i 0..2; second pass remove=false: i 0..4
	const firstPass = cells.slice(0, 6).map((c) => (c[2] === "cell" ? c[3] : c[2]));
	const secondPass = cells.slice(6).map((c) => (c[2] === "cell" ? c[3] : c[2]));
	assert.deepEqual(
		[...new Set(firstPass)],
		[0, 1, 2],
		"remove=true pass: maxLevel = max - diff (:1055)",
	);
	assert.deepEqual(
		[...new Set(secondPass)],
		[0, 1, 2, 3, 4],
		"remove=false pass: full max, diff 0 (:820)",
	);

	// remove=1 → only the internal remove=true pass (carries diff); remove=2 → only the apply pass
	loads.length = 0;
	a.applyClab("CLAB01", 5, 1, 2);
	assert.equal(
		loads.filter((x) => typeof x === "string").length,
		1,
		"remove=1 → skip the remove=false pass (:819)",
	);
	assert.deepEqual(
		[...new Set(loads.filter(Array.isArray).map((c) => (c[2] === "cell" ? c[3] : c[2])))],
		[0, 1, 2],
		"remove=1 pass: maxLevel = max - diff (:817)",
	);
	loads.length = 0;
	a.applyClab("CLAB01", 5, 2, 2);
	assert.equal(
		loads.filter((x) => typeof x === "string").length,
		1,
		"remove=2 → skip the remove=true pass (:817)",
	);
	assert.deepEqual(
		[...new Set(loads.filter(Array.isArray).map((c) => (c[2] === "cell" ? c[3] : c[2])))],
		[0, 1, 2, 3, 4],
		"remove=2 pass: full max, diff 0 (:820)",
	);
});

test("r1549: ApplyKit — BG path row→GetClab, multiclass, classcount, clab pick (:762–812)", () => {
	const mk = (over = {}, stats = { [IE.IE_KIT]: 0x4001, [IE.IE_CLASS]: 1 }) => {
		const a = mkActor(
			{
				classcount: 11,
				getClab: (row, kc) => ({ clab: "CLAB01", kitclass: 1 }),
				class2kits: { 1: { clab: "CLABCLS1" } },
				...over,
			},
			stats,
		);
		a.getKitIndex = () => 2;
		a.getLevelInClass = (cls) => 7;
		const clabCalls = [];
		a.applyClab = (...args) => clabCalls.push(args);
		a._clabCalls = clabCalls;
		return a;
	};

	// kitclass == cls → kit clab, diff clamped, single class
	let a = mk();
	a.multiclass = 0;
	assert.equal(a.applyKit(false, 0, -3), true);
	assert.deepEqual(
		a._clabCalls,
		[["CLAB01", 7, false, 0]],
		"kitclass==cls → kit clab, diff -3 → 0 (:809–811)",
	);

	// kitclass != cls → class2kits[cls].clab
	a = mk({ getClab: () => ({ clab: "CLABKIT", kitclass: 3 }) });
	a.multiclass = 0;
	a.applyKit(false, 0, 2);
	assert.deepEqual(
		a._clabCalls,
		[["CLABCLS1", 7, false, 2]],
		"kitclass 3 != cls 1 → class clab (:812)",
	);

	// empty clab → false (and ERROR log per rule 12)
	a = mk({ getClab: () => ({ clab: "", kitclass: 0 }) });
	a.multiclass = 0;
	assert.equal(a.applyKit(false, 0, 0), false, "empty clab → false (:789)");
	assert.equal(a._clabCalls.length, 0);

	// multiclass → ApplyClab2MC, returns true
	a = mk();
	a.multiclass = 0x3;
	const mc = [];
	a.applyClab2MC = (...args) => mc.push(args);
	a.applyKit(true, 0, 1);
	assert.deepEqual(
		mc,
		[["CLAB01", 1, true, 1]],
		"multiclass → ApplyClab2MC(clab, diff, remove, kitclass) (:797–799)",
	);

	// cls >= classcount → false
	a = mk({}, { [IE.IE_KIT]: 0x4001, [IE.IE_CLASS]: 20 });
	a.multiclass = 0;
	assert.equal(a.applyKit(false, 0, 0), false, "cls >= classcount → false (:804–805)");

	// V2_2 → GetClabIWD2 path, cls = baseclass
	a = mk(
		{
			class2kits: { 5: { clab: "CLABFALL", clabs: ["CLABK5", "CLABX"], indices: [0, 1] } },
			getIWD2KitIndex: (kit, bc, exact) => (exact ? 1 : 4),
		},
		{ [IE.IE_KIT]: 0x8005, [IE.IE_CLASS]: 9 },
	);
	a.creVersion = CREVersion.V2_2;
	a.getKitIndex = () => 4;
	a.multiclass = 0;
	a.getLevelInClass = (cls) => (cls === 5 ? 6 : 0);
	assert.equal(a.applyKit(false, 5, 0), true);
	assert.deepEqual(
		a._clabCalls,
		[["CLABX", 6, false, 0]],
		"V2_2: clabs[indices.indexOf(match)] with match=1 → CLABX, cls=baseclass=5 (:772–774)",
	);
});
