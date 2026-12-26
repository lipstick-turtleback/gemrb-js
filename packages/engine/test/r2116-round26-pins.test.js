// SPDX-License-Identifier: GPL-2.0-or-later
// r2116 / round 26 pins — one case per fixed finding of
// docs/engine/archive/audits/audit-round26-dialog-stores-gamespecific-portraits-triggers-savefile-2026-12-17.md.
// Every behavioural case here failed before its fix (measured by stashing packages/engine/src).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { DiffMode } from "@gemrb-js/formats/core/ie_types.js";

const root = new URL("../../../", import.meta.url);
/** @param {string} rel repo-relative path */
const source = (rel) => readFileSync(new URL(rel, root), "utf8");

test("GS-1: DIALOGUE_SCROLLS is read from the feature set, as core->HasFeature does", async () => {
	const { TextArea } = await import("../src/core/GUI/TextArea.js");
	const { Font } = await import("@gemrb-js/formats/core/GUI/TextSystem/Font.js");
	const { Region } = await import("@gemrb-js/formats/core/Region.js");
	const { GFFlags } = await import("@gemrb-js/formats/core/globals.js");
	const { setGameFeatures } = await import("../src/core/Interface.js");
	const { setGameFeatures: set_ } = await import("../src/core/Interface.js");
	void set_;

	const ta = new TextArea(new Region(0, 0, 50, 50), new Font(null, 13, 8));
	ta.updateTextFrame = () => {};
	setGameFeatures([]);
	assert.equal(ta.dialogueScrolls, false, "BG2 takes the portrait arm");
	ta.setSpeakerPicture("PIC");
	assert.equal(ta.speakerPic, "PIC");
	// PST/PST:EE: `DialogueScrolls = 1` (unhardcoded/pst/gemrb.ini) ⇒ no speaker picture.
	setGameFeatures([GFFlags.DIALOGUE_SCROLLS]);
	assert.equal(ta.dialogueScrolls, true);
	ta.setSpeakerPicture("PIC2");
	assert.equal(ta.speakerPic, "PIC", "TextArea.cpp:254 returns early under DIALOGUE_SCROLLS");
	setGameFeatures([]);
});

test("GS-2: a present op 0 means LESS_OR_EQUALS; only an absent op defaults", () => {
	// GUIScript.cpp:10238 tests `p[9]`, the PyObject pointer.
	const num = (v) => Number(v) | 0;
	const mode = (v) => (v === undefined || v === null ? DiffMode.GREATER_OR_EQUALS : num(v));
	assert.equal(mode(0), DiffMode.LESS_OR_EQUALS, "an explicit 0 must survive");
	assert.equal(mode(undefined), DiffMode.GREATER_OR_EQUALS);
	assert.equal(mode(2), DiffMode.LESS_THAN);
	assert.notEqual(DiffMode.LESS_OR_EQUALS, DiffMode.GREATER_OR_EQUALS);
	const guiscript = source("packages/engine/src/plugins/GUIScript/GUIScript.js");
	assert.match(
		guiscript,
		/const mode = \(v\) =>\s*\(v === undefined \|\| v === null \? DiffMode\.GREATER_OR_EQUALS : num\(v\)\)/u,
	);
});

test("GS-3: ModalFeat names every preset the enum declares", async () => {
	const { ModalFeat } = await import("../src/core/Scriptable/PCStatStruct.js");
	assert.equal(ModalFeat.count, 16);
	// PCStatStruct.h:78–97 — 0..2 and 8..15 are ES_n, 3..7 carry their feat's name.
	for (const i of [0, 1, 2, 8, 9, 10, 11, 12, 13, 14, 15]) {
		assert.equal(ModalFeat[`ES_${i}`], i, `ModalFeat.ES_${i}`);
	}
	assert.equal(ModalFeat.EXPERTISE, 3);
	assert.equal(ModalFeat.POWERATTACK, 4);
	assert.equal(ModalFeat.ARTERIAL, 5);
	assert.equal(ModalFeat.HAMSTRING, 6);
	assert.equal(ModalFeat.RAPIDSHOT, 7);
	// every preset in 0..15 must be reachable by *some* name
	const named = new Set(
		Object.entries(ModalFeat)
			.filter(([k]) => k !== "count")
			.map(([, v]) => v),
	);
	for (let i = 0; i < 16; i++) assert.ok(named.has(i), `preset ${i} has no name`);
});

test("ST26-1: a container store answers AcceptableItemType's whole mask", async () => {
	const { Store } = await import("../src/core/Store.js");
	const { StoreSession } = await import("../src/core/StoreSession.js");
	const { StoreActionFlags } = await import("../src/core/Store.js");
	const { StoreType } = await import("../src/core/Store.js");
	const bag = new Store();
	bag.Name = "BAG06";
	bag.Type = StoreType.BG2Cont;
	bag.Flags = StoreActionFlags.Buy | StoreActionFlags.Sell;
	bag.purchased_categories = [5];
	bag.items = [];
	const session = new StoreSession(bag, {
		services: { getItem: () => ({ ItemType: 5 }), getStore: () => bag, hasFeature: () => false },
	});
	// an UNIDENTIFIED, pickable item: upstream answers Buy|Sell|Steal|ID (0x0F)
	const mask = session.isValidStoreItem(
		null,
		{ ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: 0 },
		0,
	);
	assert.ok(mask & StoreActionFlags.ID, "the ID bit survives for a bag (GUIScript.cpp:7248)");
	assert.ok(mask & StoreActionFlags.Steal, "so does Steal");
	assert.ok(mask & StoreActionFlags.Buy, "and Buy");
});

test("R26-T1: Range's bound is an int product that wraps", () => {
	const reach = 65535 + 1;
	assert.equal(Math.imul(reach, reach) | 0, 0, "65536² wraps to 0, as Triggers.cpp:1576 does");
	assert.equal(reach * reach, 4294967296, "exact arithmetic would not");
	const src = source("packages/engine/src/core/GameScript/StatTriggerLinks.js");
	assert.match(src, /const bound = Math\.imul\(reach, reach\) \| 0;/u);
});

test("R26-T2: the Difficulty triggers add in ieDword", () => {
	const src = source("packages/engine/src/core/GameScript/StatTriggerLinks.js");
	assert.ok(
		src.includes("const diff = ((runtime.matching.game?.difficulty ?? 0) + 1) >>> 0;"),
		"Difficulty (:3581)",
	);
	const wrapped = src.split("\n").filter((l) => l.includes("?? 0) + 1) >>> 0"));
	assert.equal(
		wrapped.length,
		3,
		"Difficulty, DifficultyGT and DifficultyLT (:3581, :3592, :3599)",
	);
	assert.equal(((0xffffffff + 1) >>> 0) | 0, 0, "the oracle compares 0 at the wrap");
});

test("SV-1: writeGame is given the engine's screen size, not the 640×480 default", () => {
	const src = source("packages/engine/src/boot.js");
	const bag = src.slice(src.indexOf("writeGame: (folder) => {"));
	const body = bag.slice(0, bag.indexOf("Object.assign(saveGames.services"));
	assert.match(body, /const screen = engineScreenSize\(\);/u);
	assert.match(body, /width: screen\.width,/u);
	assert.match(body, /height: screen\.height,/u);
	// GAMImporter.cpp:876–877 — Pos − config.Width/2
	const importer = source("packages/engine/src/plugins/GAMImporter/GAMImporter.js");
	assert.match(importer, /x: ac\.Pos\.x - Math\.trunc\(width \/ 2\)/u);
	// SV-3: the same field survives a load when `UseAsLibrary` is set (GAMImporter.cpp:872–873)
	assert.match(importer, /actor\.ignoredFields\.viewPos = record\.viewPos/u);
	assert.match(importer, /useAsLibrary\s*\n?\s*\? \(ac\.ignoredFields\?\.viewPos/u);
});

test("SV-2: the plane-location table is written only when its offset is set", () => {
	const src = source("packages/engine/src/plugins/GAMImporter/GAMImporter.js");
	assert.match(src, /if \(planeOffset\) \{\s*\n\s*for \(const location of planeLocations\)/u);
});

test("PORT26-PT-1: the portrait pane re-derives its slots on every refresh", () => {
	const src = source("packages/engine/src/GUIScripts/PortraitWindow.js");
	assert.match(src, /const currentButtons = \(\) => \{/u);
	assert.match(src, /for \(const button of currentButtons\(\)\) \{/u);
	// setup must not re-run per frame: a WeakSet remembers the bound controls
	assert.match(src, /if \(boundButtons\.has\(button\)\) continue;/u);
});

test("PORT26-PT-2: the blood overlay is clamped before the button sees it", () => {
	const src = source("packages/engine/src/GUIScripts/PortraitWindow.js");
	assert.match(src, /const clip = Math\.min\(1, Math\.max\(0, ratio\)\);/u);
	assert.match(src, /button\.setHorizontalOverlay\(clip,/u);
});

test("DLG26-3: both dialog seams go through CloseContinueWindow", () => {
	const src = source("packages/engine/src/boot.js");
	assert.match(
		src,
		/continueDialog: \(\) => GUIWORLDGui\.CloseContinueWindow\(\{ dictionary: dialogDictionary \}\),/u,
	);
	assert.match(
		src,
		/closeDialogChoice: \(\) => GUIWORLDGui\.CloseContinueWindow\(\{ dictionary: dialogDictionary \}\),/u,
	);
});

test("DLG26-1/DLG26-2: the corrected oracle names and span starts are in place", () => {
	const world = source("packages/engine/src/GUIScripts/GUIWORLD.js");
	assert.match(
		world,
		/`DialogHandler::InitDialog`/u,
		"the block is InitDialog (DialogHandler.cpp:111–126)",
	);
	assert.match(world, /`BeginDialog` is the free function in `GSUtils\.cpp:1109`/u);
	const handler = source("packages/engine/src/core/DialogHandler.js");
	assert.match(
		handler,
		/DialogHandler\.cpp:420–431/u,
		"the span starts on MarkDialogStart, not the blank",
	);
});
