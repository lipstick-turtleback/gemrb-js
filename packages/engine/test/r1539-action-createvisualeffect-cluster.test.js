// r1539 — verify CreateVisualEffect/CreateVisualEffectObject (ActionLinks.js) against
// upstream Actions.cpp:1962–1989, and the point overload CreateVisualEffectCore
// (GSUtils.cpp:960–979): missing area → WARNING + return (:965–968); effect exists as
// IE_VEF_CLASS_ID → GetVEFObject, vef->Pos = position, area->AddVVCell (:971–974);
// else GetVVCEffect(effect, iterations) → SetPos + AddVVCell (:975–979).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Point } from "../src/index.js";

const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	pointParameter: new Point(0, 0),
	objects: [],
	...o,
});

function mkArea() {
	const cells = [];
	return {
		cells,
		addVVCell(c) {
			cells.push(c);
		},
	};
}

function rt({ tar = null, vef = null } = {}) {
	const logs = [];
	const gameData = {
		exists: (ref, cls) => ref === "VEF1" && cls === SClassID.IE_VEF_CLASS_ID,
		getVEFObject: (ref) => (ref === "VEF1" ? vef : null),
		getVVC: () => null,
	};
	return {
		logs,
		gameData,
		matching: {
			getScriptableFromObject: () => tar,
			game: { services: { gameData }, time: { defaultTicksPerSec: 15 } },
		},
		log: (lvl, msg) => logs.push([lvl, msg]),
	};
}

test("r1539: CreateVisualEffect — VEF branch places the VEF object at pointParameter on the area (:1986–1989, GSUtils.cpp:971–974)", () => {
	const area = mkArea();
	const sender = { getCurrentArea: () => area };
	const vef = { Pos: null };
	const r = rt({ vef });
	h.createvisualeffect(
		sender,
		act({ resref0Parameter: "VEF1", pointParameter: new Point(11, 22), int0Parameter: 3 }),
		r,
	);
	assert.equal(vef.Pos.x, 11);
	assert.equal(vef.Pos.y, 22, "vef->Pos = position (:972)");
	assert.deepEqual(area.cells, [vef], "area->AddVVCell(vef) (:973)");
});

test("r1539: CreateVisualEffect — missing area warns and returns (GSUtils.cpp:965–968)", () => {
	const sender = { getCurrentArea: () => null };
	const r = rt({ vef: { Pos: null } });
	h.createvisualeffect(
		sender,
		act({ resref0Parameter: "VEF1", pointParameter: new Point(1, 1) }),
		r,
	);
	assert.deepEqual(r.logs, [
		["warning", "Skipping visual effect positioning due to missing area!"],
	]);
});

test("r1539: CreateVisualEffectObject — resolves target, effect at tar.Pos; null target warns (:1962–1969)", () => {
	const area = mkArea();
	const tar = { Pos: new Point(7, 8), getCurrentArea: () => area };
	const vef = { Pos: null };
	const r = rt({ tar, vef });
	h.createvisualeffectobject(
		{},
		act({ resref0Parameter: "VEF1", int0Parameter: 1, objects: [null, {}] }),
		r,
	);
	assert.equal(vef.Pos.x, 7);
	assert.equal(vef.Pos.y, 8, "CreateVisualEffectCore(tar, tar->Pos, resref, int0) (:1967)");
	assert.deepEqual(area.cells, [vef]);

	// null target → logged warning, no effect (port addition over upstream's silent return, rule 12)
	const vef2 = { Pos: null };
	const r2 = rt({ tar: null, vef: vef2 });
	h.createvisualeffectobject({}, act({ resref0Parameter: "VEF1", objects: [null, {}] }), r2);
	assert.equal(r2.logs.length, 1);
	assert.match(r2.logs[0][1], /target object not found/);
	assert.equal(vef2.Pos, null, "null target → no VEF created");
});
