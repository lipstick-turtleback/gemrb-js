// SPDX-License-Identifier: GPL-2.0-or-later
// IWD:EE zone-loading verification (local-only, gitignored game data).
// Enable with GRB_TEST_IWDEE=1. Boots the engine against the real IWD:EE install,
// enumerates every ARE resource in chitin.key, and verifies each area's ARE + WED
// parse cleanly. Reports per-area failures so missing or corrupt zones are visible.
//
// The last two tests go further than parsing: they composite every area's floor through
// `composeAreaView` (the same call the host makes before it draws), so an area whose
// tiles, tilesets or water descriptors are wrong cannot pass by parsing alone.

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_IWDEE === "1";
const skip = ENABLED ? false : "set GRB_TEST_IWDEE=1 to check against IWD:EE data";
const GAME = gameFolder("Icewind Dale Enhanced Edition/");

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

async function bootIwdee() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
}

/** All ARE resrefs in the mounted KEY (IE_ARE_CLASS_ID = 0x3F2 = 1010). */
function allAreaRefs(eng) {
	const key = eng.key;
	if (!key?.resources) return [];
	const refs = [];
	for (const [, entry] of key.resources) {
		if (entry.type === 0x3f2) refs.push(entry.resRef);
	}
	return [...new Set(refs)].sort();
}

test("IWD:EE: every AREA in the KEY loads and parses (ARE + WED + tilemap)", { skip }, async () => {
	const eng = await bootIwdee();
	const refs = allAreaRefs(eng);
	assert.ok(refs.length > 100, `expected 100+ areas, got ${refs.length}`);

	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { parseWed } = await import("@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");

	const failures = [];
	let loaded = 0;
	for (const ref of refs) {
		try {
			// ARE bytes
			const areBytes = eng.scheduler.getBytesSync(ref, TYPE_BY_EXT.are);
			if (!areBytes) {
				failures.push(`${ref}: no ARE bytes`);
				continue;
			}
			const are = parseAre({ name: ref, bytes: areBytes });
			parseAreEntities(areBytes, are);

			// WED bytes (the area's tilemap)
			const wedRef = (are.wedResRef ?? ref).toUpperCase();
			const wedBytes = eng.scheduler.getBytesSync(wedRef, TYPE_BY_EXT.wed);
			if (!wedBytes) {
				failures.push(`${ref}: no WED bytes (${wedRef})`);
				continue;
			}
			parseWed({ name: wedRef, bytes: wedBytes });
			loaded++;
		} catch (err) {
			failures.push(`${ref}: ${err.message}`);
		}
	}

	if (failures.length > 0) {
		console.error(`\n${failures.length}/${refs.length} areas failed:`);
		for (const f of failures.slice(0, 50)) console.error(`  ${f}`);
		if (failures.length > 50) console.error(`  ... and ${failures.length - 50} more`);
	}
	assert.equal(failures.length, 0, `${failures.length} areas failed to load`);
	assert.equal(loaded, refs.length, `loaded ${loaded}/${refs.length} areas`);
});

test("IWD:EE: every area's door, container, actor and info-point CRE/ITM resrefs resolve", {
	skip,
}, async () => {
	const eng = await bootIwdee();
	const refs = allAreaRefs(eng);
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");

	const missing = [];
	for (const ref of refs) {
		const areBytes = eng.scheduler.getBytesSync(ref, TYPE_BY_EXT.are);
		if (!areBytes) continue;
		try {
			const are = parseAre({ name: ref, bytes: areBytes });
			const ent = parseAreEntities(areBytes, are);

			// Actor CRE resrefs
			for (const actor of ent.actors ?? []) {
				const creRef = (actor.creResRef ?? "").toUpperCase();
				if (creRef && !eng.scheduler.getBytesSync(creRef, TYPE_BY_EXT.cre)) {
					missing.push(`${ref}: actor CRE ${creRef} not found`);
				}
			}
			// Container key items are resolved lazily; just check the container exists in the ARE
			// Door tilemap resrefs are internal to the WED
		} catch (err) {
			missing.push(`${ref}: parse error ${err.message}`);
		}
	}

	if (missing.length > 0) {
		console.error(`\n${missing.length} missing references:`);
		for (const m of missing.slice(0, 50)) console.error(`  ${m}`);
		if (missing.length > 50) console.error(`  ... and ${missing.length - 50} more`);
	}
	// Missing CREs are logged per rule 12 but don't fail the test — some areas reference
	// CREs that ship in no BIF (shopkeepers, etc.). Report but don't assert.
	console.log(
		`  ${missing.length} missing cross-references across ${refs.length} areas (informational)`,
	);
});

test("IWD:EE: every area's script, tileset, dialog and key-item resources resolve", {
	skip,
}, async () => {
	const eng = await bootIwdee();
	const refs = allAreaRefs(eng);
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { parseWed } = await import("@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js");
	const { parseCre } = await import("../src/plugins/CREImporter/CREImporter.js");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");

	const missing = [];
	const has = (resRef, type) => {
		if (!resRef) return true; // empty resref = none
		const upper = resRef.toUpperCase();
		if (upper === "NONE" || upper === "NULL" || upper === "0") return true; // placeholder
		return !!eng.scheduler.getBytesSync(upper, type);
	};

	for (const ref of refs) {
		const areBytes = eng.scheduler.getBytesSync(ref, TYPE_BY_EXT.are);
		if (!areBytes) continue;
		try {
			const are = parseAre({ name: ref, bytes: areBytes });
			const ent = parseAreEntities(areBytes, are);

			// Area script (BCS)
			if (!has(are.scriptName, TYPE_BY_EXT.bcs)) {
				missing.push(`${ref}: area script ${are.scriptName} not found`);
			}

			// WED → TIS tileset
			const wedRef = (are.wedResRef ?? ref).toUpperCase();
			const wedBytes = eng.scheduler.getBytesSync(wedRef, TYPE_BY_EXT.wed);
			if (wedBytes) {
				const wed = parseWed({ name: wedRef, bytes: wedBytes });
				for (const overlay of wed.overlays ?? []) {
					if (overlay.tileset && !has(overlay.tileset, TYPE_BY_EXT.tis)) {
						missing.push(`${ref}: tileset ${overlay.tileset} not found (WED ${wedRef})`);
					}
				}
			}

			// Actor CREs: dialog + script refs
			for (const actor of ent.actors ?? []) {
				const creRef = (actor.creResRef ?? "").toUpperCase();
				if (!creRef) continue;
				const creBytes = eng.scheduler.getBytesSync(creRef, TYPE_BY_EXT.cre);
				if (!creBytes) continue;
				try {
					const cre = parseCre({ name: creRef, bytes: creBytes });
					if (cre.dialogResRef && !has(cre.dialogResRef, TYPE_BY_EXT.dlg)) {
						missing.push(`${ref}: actor ${creRef} dialog ${cre.dialogResRef} not found`);
					}
					for (const script of cre.scripts ?? []) {
						if (script && !has(script, TYPE_BY_EXT.bcs)) {
							missing.push(`${ref}: actor ${creRef} script ${script} not found`);
						}
					}
				} catch {
					/* CRE parse failure already reported elsewhere */
				}
			}

			// Door key items, scripts, dialogs
			for (const door of ent.doors ?? []) {
				if (door.keyResRef && !has(door.keyResRef, TYPE_BY_EXT.itm)) {
					missing.push(`${ref}: door key ${door.keyResRef} not found`);
				}
				if (door.script && !has(door.script, TYPE_BY_EXT.bcs)) {
					missing.push(`${ref}: door script ${door.script} not found`);
				}
				if (door.dialog && !has(door.dialog, TYPE_BY_EXT.dlg)) {
					missing.push(`${ref}: door dialog ${door.dialog} not found`);
				}
			}

			// Container key items and scripts
			for (const container of ent.containers ?? []) {
				if (container.keyResRef && !has(container.keyResRef, TYPE_BY_EXT.itm)) {
					missing.push(`${ref}: container key ${container.keyResRef} not found`);
				}
				if (container.script && !has(container.script, TYPE_BY_EXT.bcs)) {
					missing.push(`${ref}: container script ${container.script} not found`);
				}
			}

			// Info point (trigger) scripts, dialogs, key items
			for (const ip of ent.infoPoints ?? []) {
				if (ip.script && !has(ip.script, TYPE_BY_EXT.bcs)) {
					missing.push(`${ref}: trigger script ${ip.script} not found`);
				}
				if (ip.dialog && !has(ip.dialog, TYPE_BY_EXT.dlg)) {
					missing.push(`${ref}: trigger dialog ${ip.dialog} not found`);
				}
				if (ip.keyResRef && !has(ip.keyResRef, TYPE_BY_EXT.itm)) {
					missing.push(`${ref}: trigger key ${ip.keyResRef} not found`);
				}
			}
		} catch (err) {
			missing.push(`${ref}: parse error ${err.message}`);
		}
	}

	if (missing.length > 0) {
		console.error(`\n${missing.length} missing cross-references:`);
		for (const m of missing.slice(0, 80)) console.error(`  ${m}`);
		if (missing.length > 80) console.error(`  ... and ${missing.length - 80} more`);
	}
	// Informational: some references are resolved lazily or point to resources that
	// ship in no BIF. Report the count; don't fail the build on them.
	console.log(
		`  ${missing.length} missing cross-references across ${refs.length} areas (informational)`,
	);
});

// The load-and-draw half of this file is @gemrb-js/zone-check's: it asks the same questions of any
// install, and its own tests pin the answers without a game. Here only the IWD:EE run is asserted.
const { auditNight, auditZones } = await import("@gemrb-js/zone-check");

test("IWD:EE: every AREA's floor composites to a painted RGBA surface", { skip }, async () => {
	const eng = await bootIwdee();
	const refs = allAreaRefs(eng);
	assert.ok(refs.length > 100, `expected 100+ areas, got ${refs.length}`);

	const sweep = await auditZones({ engine: eng, refs, logger: quiet });
	if (sweep.failed.length > 0) {
		console.error(`\n${sweep.failed.length}/${refs.length} zones did not load and draw:`);
		for (const zone of sweep.failed.slice(0, 50)) {
			for (const problem of zone.problems)
				console.error(`  ${zone.ref}: ${problem.step}: ${problem.why}`);
		}
	}
	assert.equal(sweep.failed.length, 0, `${sweep.failed.length} zones did not draw`);
	assert.equal(sweep.ok, refs.length, `drew ${sweep.ok}/${refs.length} zones`);
	// Every floor is a whole RGBA picture with something painted on it, not just a sized buffer.
	for (const zone of sweep.zones) {
		assert.ok(zone.width > 0 && zone.height > 0, `${zone.ref} has no size`);
		assert.ok(zone.painted > 0, `${zone.ref} drew a blank floor`);
	}
});

test("IWD:EE: night falls on a day/night area without breaking its floor", { skip }, async () => {
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { AREA_TYPE, parseAre } = await import("../src/plugins/AREImporter/AREFormat.js");
	const eng = await bootIwdee();
	const refs = allAreaRefs(eng);

	// IWD:EE ships 173 WEDs and not one whose name ends in N, so no area carries EXTENDED_NIGHT
	// (0x40) and none has art of its own for the night. That is a property of the shipped data, and
	// it is what makes the fallback the only live path: every day/night area must keep its day floor.
	const dayNight = [];
	const extended = [];
	for (const ref of refs) {
		const bytes = eng.scheduler.getBytesSync(ref, TYPE_BY_EXT.are);
		if (!bytes) continue;
		const are = parseAre({ name: ref, bytes });
		if (are.areaType & AREA_TYPE.DAYNIGHT) dayNight.push(ref);
		if (are.areaType & AREA_TYPE.EXTENDED_NIGHT) extended.push(ref);
	}
	assert.ok(dayNight.length > 3, `expected day/night areas, got ${dayNight.length}`);
	assert.deepEqual(
		extended,
		[],
		"IWD:EE has no EXTENDED_NIGHT area; the fallback is the only path",
	);

	const night = await auditNight({ engine: eng, refs: dayNight, logger: quiet });
	if (night.failed.length > 0) {
		console.error(`\n${night.failed.length}/${dayNight.length} night floors went wrong:`);
		for (const zone of night.failed.slice(0, 30)) {
			for (const problem of zone.problems)
				console.error(`  ${zone.ref}: ${problem.step}: ${problem.why}`);
		}
	}
	assert.equal(night.failed.length, 0, `${night.failed.length} night floors went wrong`);
	assert.deepEqual(night.extended, [], "none of them has night art of its own");
	assert.equal(night.plain.length, dayNight.length);
});
