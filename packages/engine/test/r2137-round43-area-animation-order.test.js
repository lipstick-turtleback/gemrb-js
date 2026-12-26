// r2137 — SL39-F3 disproven: the area-animation order permutes on a load→save→load
// cycle because that is GemRB's own law, not a port defect.
//
// Oracle: `Map::AddAnimation` (`core/Map.cpp:1588–1598`) scans from the front and stops at
// the first element whose `GetHeight()` is *not* `< Height` — so a record with an already
// present height is inserted before its equals and a run of equal heights comes out
// reversed. `UseAsLibrary` (`Map.cpp:1588`, only for the test/library arm) is a plain
// push_back. `AreaAnimation::GetHeight` (`core/AreaAnimation.cpp:124–127`) answers the
// constant `ANI_PRI_BACKGROUND` (`core/AreaAnimation.h:18`, -9999) for a `Background`
// record (`AreaAnimation.h:41`, 0x100), so every background layer is one equal bucket below
// even the negative real heights. The reader calls it per record
// (`plugins/AREImporter/AREImporter.cpp:1226`) and the writer re-emits the live order
// (`:2282–2314`), so the shipped AR0602 — whose file order is *not* height-sorted — is
// re-sorted on every load and its equal-height runs flip on every reload (period 2).
// The draw walk consumes the same list (`Map.cpp:987–1019`), so there is nothing to fix.
// Measured: `docs/engine/archive/audits/audit-round43-area-animation-order-2026-12-16.md`.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ANI_PRI_BACKGROUND, AreaAnimationFlags } from "../src/core/AreaAnimation.js";
import { AreaMap } from "../src/core/Map.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const EE = gameFolder("Baldur's Gate II Enhanced Edition");

/** A synthetic record with the oracle's GetHeight (AreaAnimation.cpp:124–127). */
function record(name, height, flags = 0) {
	const r = { name, height, flags };
	r.getHeight = () => (flags & AreaAnimationFlags.Background ? ANI_PRI_BACKGROUND : height);
	return r;
}

const names = (map) => (map.animations ?? []).map((a) => a.name);

/** What the oracle compares: GetHeight (AreaAnimation.cpp:124–127). */
const height = (r) => (r.flags & AreaAnimationFlags.Background ? ANI_PRI_BACKGROUND : r.height);

/**
 * The oracle loop, transcribed (Map.cpp:1588–1598): insert before the first element whose
 * GetHeight() is not `< Height`, else append. Used to predict the loaded order.
 */
function oracleAddAnimation(list, rec) {
	const h = height(rec);
	let i = 0;
	while (i < list.length && height(list[i]) < h) i++;
	list.splice(i, 0, rec);
	return list;
}

test("r2137 Map.addAnimation keeps the list ascending by height (Map.cpp:1588–1598)", () => {
	const map = new AreaMap("AR0000", null, {});
	for (const [name, h] of [
		["a", 30],
		["b", 0],
		["c", 50],
		["d", 10],
	])
		map.addAnimation(record(name, h));
	assert.deepEqual(names(map), ["b", "d", "a", "c"], "ascending, whatever the read order");
	assert.deepEqual(
		map.animations.map((a) => a.getHeight()),
		[0, 10, 30, 50],
	);
});

test("r2137 an equal height is inserted BEFORE its equals — runs reverse", () => {
	const map = new AreaMap("AR0000", null, {});
	for (const name of ["a", "b", "c"]) map.addAnimation(record(name, 30));
	assert.deepEqual(names(map), ["c", "b", "a"], "the insertion tie-break is a reversal");
	// …and a reload of what a save wrote flips it back (the period-2 law on 3 records)
	const saved = map.animations.map((a) => record(a.name, a.height));
	const reloaded = new AreaMap("AR0000", null, {});
	for (const r of saved) reloaded.addAnimation(r);
	assert.deepEqual(names(reloaded), ["a", "b", "c"], "second pass returns to the original run");
});

test("r2137 a Background record (GetHeight -9999) sorts ahead of negative heights", () => {
	const map = new AreaMap("AR0000", null, {});
	// the real AR0602 shape: a background layer, a 40/46 pair, a 0 and a -196
	for (const [name, h, flags] of [
		["bubbles", 5, AreaAnimationFlags.Background],
		["port40", 40, 0],
		["port46", 46, 0],
		["zero", 0, 0],
		["deep", -196, 0],
	])
		map.addAnimation(record(name, h, flags));
	assert.deepEqual(names(map), ["bubbles", "deep", "zero", "port40", "port46"]);
	assert.equal(map.animations[0].getHeight(), ANI_PRI_BACKGROUND);
	assert.equal(ANI_PRI_BACKGROUND, -9999, "AreaAnimation.h:18");
	assert.equal(AreaAnimationFlags.Background, 0x100, "AreaAnimation.h:41");
});

test("r2137 UseAsLibrary keeps the read order — no sort (Map.cpp:1588)", () => {
	const map = new AreaMap("AR0000", null, { useAsLibrary: true });
	for (const [name, h] of [
		["a", 30],
		["b", 0],
		["c", 30],
	])
		map.addAnimation(record(name, h));
	assert.deepEqual(names(map), ["a", "b", "c"], "push_back, not insert");
});

/** GemRB.GetGame()'s live list, keyed so any field difference fails. */
const key = (r) => {
	const pos = r.Pos ?? r.pos ?? { x: 0, y: 0 };
	return `${r.BAM ?? r.bamResRef}|${r.height}|${(r.flags >>> 0).toString(16)}|${pos.x},${pos.y}`;
};

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

async function bootEE(root, errors) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root, MultipleQuickSaves: true },
		logger: makeLogger(errors),
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	return eng;
}

/** The ARE's own record order, before any AddAnimation pass (AREImporter.cpp:1184–1228). */
async function areFileOrder(bytes) {
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const header = parseAre({ name: "AR0602.are", bytes }, { hasFeature: () => false });
	return parseAreEntities(bytes, header, { hasFeature: () => false }).animations ?? [];
}

/** The current area's animation list as the engine holds it. */
const liveOrder = (eng) => eng.game.getMap(eng.game.currentArea, true).animations ?? [];

test("r2137 EE: the loaded AR0602 order is Map::AddAnimation over the file order", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-r2137-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { parseSav } = await import("@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js");
	const { extToType } = await import("@gemrb-js/formats/core/Resources/resource-types.js");

	// cycle 0 — the shipped ARE
	const eng = await bootEE(root, errors);
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = eng.createPartyMember({ name: "HERO" });
	hero.AreaName = "AR0602";
	eng.game.joinParty(hero, 1 | 2);
	eng.game.currentArea = "AR0602";
	eng.game.getMap("AR0602", true).addActor(hero);

	const shipped = await areFileOrder(eng.scheduler.getBytesSync("AR0602", extToType("are")));
	assert.equal(shipped.length, 30, "AR0602 carries 30 area animations");
	const predicted = [];
	for (const r of shipped) oracleAddAnimation(predicted, r);
	const port0 = liveOrder(eng);
	assert.deepEqual(port0.map(key), predicted.map(key), "addAnimation == the oracle loop");
	const shippedHeights = shipped.map(height);
	assert.ok(
		!shippedHeights.every((h, i) => i === 0 || shippedHeights[i - 1] <= h),
		"the shipped file order is NOT height-sorted (so the load must re-sort it)",
	);
	const live0 = port0.map(height);
	assert.ok(
		live0.every((h, i) => i === 0 || live0[i - 1] <= h),
		"the loaded order is ascending by GetHeight",
	);

	// the save writes the live order (PutAnimations :2282–2314)
	assert.equal(eng.saveGame("A0"), 0, "cycle-0 save succeeds");
	const slotAre = () => {
		const dir = readdirSync(join(root, "save")).find((d) => d.endsWith("-A0"));
		const bytes = new Uint8Array(readFileSync(join(root, "save", dir, "BALDUR.sav")));
		return parseSav({ name: "x", bytes }).getBytesSync("ar0602.are", nodeCompression);
	};
	const s0 = await areFileOrder(slotAre());
	assert.deepEqual(s0.map(key), port0.map(key), "the saved ARE keeps the live order");

	// cycle 1 — a fresh engine loads the slot: the equal-height runs flip, nothing else
	const eng1 = await bootEE(root, errors);
	eng1.queueLoadGame(eng1.getSaveGames().find((s) => s.getName() === "A0"));
	for (let i = 0; i < 6; i++) await eng1.pumpFlags();
	const port1 = liveOrder(eng1);
	const predicted1 = [];
	for (const r of s0) oracleAddAnimation(predicted1, r);
	assert.deepEqual(port1.map(key), predicted1.map(key), "cycle 1 == the oracle loop again");
	assert.deepEqual(
		port1.map(key).sort(),
		port0.map(key).sort(),
		"the record multiset is unchanged",
	);
	assert.deepEqual(port1.map(height).sort(), port0.map(height).sort(), "heights unchanged");
	assert.notDeepEqual(port1.map(key), port0.map(key), "the equal-height runs flipped");

	// cycle 2 — save again, load again: back to the cycle-0 order (period 2)
	assert.equal(eng1.saveGame("A1"), 0, "cycle-1 save succeeds");
	const eng2 = await bootEE(root, errors);
	eng2.queueLoadGame(eng2.getSaveGames().find((s) => s.getName() === "A1"));
	for (let i = 0; i < 6; i++) await eng2.pumpFlags();
	assert.deepEqual(liveOrder(eng2).map(key), port0.map(key), "cycle 2 == cycle 0");
});
