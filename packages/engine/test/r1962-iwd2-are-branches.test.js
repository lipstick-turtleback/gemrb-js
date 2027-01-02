// SPDX-License-Identifier: GPL-2.0-or-later
// Phase 7 item 2 (r1962) — the IWD2 feature branches of the ARE path, pinned on synthetic
// fixtures because there is no IWD2 data in `_blobs_` (rule 2 forbids shipping any). Four laws:
//
//  - `IWD2_SCRIPTNAME` changes the InfoPoint record: AlternatePoint is two scalars and the tail
//    shrink to 26 bytes (AREImporter.cpp:583–591), and PutInfoPoint writes the point back plus
//    28 bytes of fill (:2150–2153);
//  - `FORCE_AREA_SCRIPT` gives an area with an empty Script field its own resref as the script
//    name, except in library mode (:1499–1505), and that script runs in the last slot (:1507–1512);
//  - `IWD2_SCRIPTNAME` makes the actor entry's variable the scripting name while the CRE's own
//    name survives in `ignoredFields.origScriptName` (:1131–1136);
//  - `RULES_3ED` turns the actor entry's area flags into MC flags, EA_EVILCUTOFF, the difficulty
//    margin and the ar6104 Troll_11 hack (:1137–1161).
//
// Every branch gets its BG2:EE counterpart pin showing the branch is NOT taken (rule 15).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { CREVersion } from "../src/core/versions.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";
import { exportArea, importArea } from "../src/plugins/AREImporter/AREImporter.js";
import { importCreature } from "../src/plugins/CREImporter/CREImporter.js";

/** @param {...number} flags */
const features = (...flags) => {
	const set = new Set(flags);
	return (flag) => set.has(flag);
};
const noFeatures = () => false;

/** A script runtime that records the slots the map asked for instead of loading BCS. */
function spyRuntime() {
	const created = [];
	return {
		created,
		isSavedTrigger: () => false,
		createScript: (name, owner, index) => {
			const script = {
				name,
				owner,
				index,
				running: false,
				dead: false,
				dispose() {},
				getName: () => name,
			};
			created.push(script);
			return script;
		},
	};
}

/** The services an AreaMap needs to stand up without a booted game. */
function mapServices(runtime, extra = {}) {
	return { mapServices: { scriptRuntime: runtime, masterArea: 0, ...extra } };
}

/** A live actor from a minimal synthetic CRE record (no data files involved). */
function mkActor(overrides = {}) {
	return importCreature({
		strength: 10,
		hp: 5,
		maxHp: 5,
		ea: 128,
		animId: 0x6000,
		scripts: [],
		...overrides,
	});
}

/** The 0xC4 InfoPoint record `serializeAre` writes for one entry. */
function infopointEntities(altPoint) {
	return {
		infoPoints: [
			{
				name: "IPTEST",
				type: 0,
				bbox: { x: 10, y: 20, w: 30, h: 40 },
				vertexCount: 0,
				firstVertex: 0,
				triggerValue: 0,
				cursor: 0,
				destination: "",
				entrance: "",
				flags: 0,
				overheadText: 0,
				trapDetectionDifficulty: 0,
				trapRemovalDifficulty: 0,
				trapped: 0,
				trapDetected: 0,
				infoLaunchPoint: { x: 1, y: 2 },
				keyResRef: "",
				script: "",
				usePoint: { x: 100, y: 200 },
				...(altPoint ? { altPoint } : {}),
			},
		],
		actors: [],
		spawns: [],
		entrances: [],
		containers: [],
		doors: [],
		animations: [],
		tiles: [],
		items: [],
		variables: [],
		notes: [],
		ambients: [],
		traps: [],
		vertices: [],
	};
}

/** Serialize one ARE and parse it back with the given feature decode. */
function roundTripInfoPoint(altPoint, { iwd2 }) {
	const bytes = serializeAre({
		wedResRef: "ARTEST",
		entities: infopointEntities(altPoint),
		hasIwd2Scriptname: iwd2,
	});
	// decode the writer's own header, so the section offsets are the real ones
	const header = parseAre({ name: "ARTEST", bytes });
	return parseAreEntities(bytes, header, {
		hasFeature: iwd2 ? features(GFFlags.IWD2_SCRIPTNAME) : noFeatures,
	}).infoPoints[0];
}

test("r1962 IWD2_SCRIPTNAME: the InfoPoint tail carries AlternatePoint and the writer emits it", () => {
	const iwd2 = roundTripInfoPoint({ x: 301, y: 402 }, { iwd2: true });
	assert.deepEqual(iwd2.usePoint, { x: 100, y: 200 }, "UsePoint is still the first point");
	assert.deepEqual(iwd2.altPoint, { x: 301, y: 402 }, "AlternatePoint round-trips (:594–597)");
	// A BG2 area has no such field: the 36-byte fill is skipped whole (:603–606).
	const bg2 = roundTripInfoPoint(null, { iwd2: false });
	assert.deepEqual(bg2.usePoint, { x: 100, y: 200 });
	assert.equal(bg2.altPoint, undefined, "BG2 keeps the plain 36-byte tail");
	// mutant killer: an IWD2 file written without the flag would decode the alt point as zero,
	// and a BG2 file written with the flag would decode UsePoint's tail as the alt point.
	const wrong = roundTripInfoPoint({ x: 301, y: 402 }, { iwd2: false });
	assert.equal(wrong.altPoint, undefined);
});

test("r1962 FORCE_AREA_SCRIPT gives an empty area script the area's own resref (:1499–1505)", () => {
	const runtime = spyRuntime();
	const map = importArea(
		{ name: "AR9000", header: { scriptName: "" }, entities: { actors: [] } },
		{ hasFeature: features(GFFlags.FORCE_AREA_SCRIPT), ...mapServices(runtime) },
	);
	assert.equal(runtime.created.length, 1, "the area script is built");
	assert.equal(runtime.created[0].name, "AR9000", "the resref becomes the script name");
	assert.equal(runtime.created[0].index, 7, "the area script runs from the last slot (:1507–1512)");
	assert.equal(map.Scripts[7]?.name, "AR9000");
});

test("r1962 FORCE_AREA_SCRIPT stays out of library mode and off BG2:EE (rule 15)", () => {
	// UseAsLibrary: GemRB's `!core->config.UseAsLibrary` guard (:1503).
	const library = spyRuntime();
	importArea(
		{ name: "AR9000", header: { scriptName: "" }, entities: { actors: [] } },
		{
			hasFeature: features(GFFlags.FORCE_AREA_SCRIPT),
			...mapServices(library, { useAsLibrary: true }),
		},
	);
	assert.equal(library.created.length, 0, "a library area keeps its empty script");
	// BG2:EE does not set the feature, so an empty Script field stays empty.
	const bg2 = spyRuntime();
	importArea(
		{ name: "AR9000", header: { scriptName: "" }, entities: { actors: [] } },
		{ hasFeature: noFeatures, ...mapServices(bg2) },
	);
	assert.equal(bg2.created.length, 0, "BG2:EE never forces the area script");
	// a non-empty Script field wins over the forced resref
	const given = spyRuntime();
	importArea(
		{ name: "AR9000", header: { scriptName: "ARSCRIPT" }, entities: { actors: [] } },
		{ hasFeature: features(GFFlags.FORCE_AREA_SCRIPT), ...mapServices(given) },
	);
	assert.equal(given.created[0].name, "ARSCRIPT", "the authored resref is not overwritten");
});

test("r1962 IWD2_SCRIPTNAME makes the entry's variable the scripting name (:1131–1136)", () => {
	const withName = (hasFeature) => {
		const actor = mkActor();
		actor.setScriptName("CRENAME");
		const map = importArea(
			{
				name: "AR9000",
				header: { scriptName: "" },
				entities: {
					actors: [
						{ creResRef: "CRE1", name: "EntryName", flags: 0, pos: { x: 5, y: 6 }, orientation: 0 },
					],
				},
			},
			{ hasFeature, gameData: { getCreature: () => actor } },
		);
		return map.actors[0];
	};
	const iwd2 = withName(features(GFFlags.IWD2_SCRIPTNAME));
	assert.equal(iwd2.getScriptName(), "EntryName", "the area entry names the actor");
	assert.equal(iwd2.ignoredFields.origScriptName, "EntryName", "kept for the save writer");
	// BG2:EE without AF_NAME_OVERRIDE keeps the CRE's own name (rule 15 regression).
	const bg2 = withName(noFeatures);
	assert.equal(bg2.getScriptName(), "CRENAME", "BG2 keeps the CRE's scripting name");
});

test("r1962 RULES_3ED maps the entry's area flags onto MC flags and EA (:1137–1148)", () => {
	const flags = 2 /* AF_SEEN_PARTY */ | 4 /* AF_INVULNERABLE */ | 8 /* AF_ENABLED */;
	const map = importArea(
		{
			name: "AR9000",
			header: { scriptName: "" },
			entities: {
				actors: [{ creResRef: "CRE1", name: "X", flags, pos: { x: 1, y: 2 }, orientation: 0 }],
			},
		},
		{ hasFeature: features(GFFlags.RULES_3ED), gameData: { getCreature: () => mkActor() } },
	);
	const actor = map.actors[0];
	const mc = actor.BaseStats[IE.IE_MC_FLAGS];
	assert.ok(mc & IE.MC_SEENPARTY, "AF_SEEN_PARTY → MC_SEENPARTY");
	assert.ok(mc & IE.MC_INVULNERABLE, "AF_INVULNERABLE → MC_INVULNERABLE");
	assert.ok(mc & IE.MC_ENABLED, "AF_ENABLED → MC_ENABLED");
	assert.equal(actor.BaseStats[IE.IE_EA], IE.EA_EVILCUTOFF, "an enabled IWD2 actor is red");

	// BG2:EE sets no RULES_3ED, so the same entry leaves the actor untouched (rule 15).
	const bg2 = importArea(
		{
			name: "AR9000",
			header: { scriptName: "" },
			entities: {
				actors: [{ creResRef: "CRE1", name: "X", flags, pos: { x: 1, y: 2 }, orientation: 0 }],
			},
		},
		{ hasFeature: noFeatures, gameData: { getCreature: () => mkActor() } },
	);
	const plain = bg2.actors[0];
	assert.equal(plain.BaseStats[IE.IE_MC_FLAGS], 0, "no MC flags without RULES_3ED");
	assert.equal(plain.BaseStats[IE.IE_EA], 128, "EA stays the CRE's");
});

test("r1962 RULES_3ED difficulty margin destroys the variants the area does not select (:1148–1156)", () => {
	const spawnVariant = (difficultyMargin, areaDifficulty) => {
		const map = importArea(
			{
				name: "AR9000",
				header: { scriptName: "" },
				entities: {
					actors: [
						{
							creResRef: "CRE1",
							name: "X",
							flags: 0,
							difficultyMargin,
							pos: { x: 1, y: 2 },
							orientation: 0,
						},
					],
				},
			},
			{
				hasFeature: features(GFFlags.RULES_3ED),
				gameData: { getCreature: () => mkActor() },
				// the V9.1 header path resolves AreaDifficulty from the party level
				game: { getPartySize: () => 1, getTotalPartyLevel: () => areaDifficulty },
				// origAreaDifficulty was already resolved by the importer's caller; the map
				// service carries it (AREImporter.cpp:292–311)
				...mapServices(spyRuntime(), { AreaDifficulty: areaDifficulty }),
			},
		);
		return map;
	};
	// margin 1 matches difficulty 1 only; margin 2 matches difficulty 2 only
	const matches = spawnVariant(1, 1).actors[0];
	assert.equal(matches.InternalFlags & IF.CLEANUP, 0, "a matching variant stays");
	const notSelected = spawnVariant(2, 1).actors[0];
	assert.ok(notSelected.InternalFlags & IF.CLEANUP, "a non-matching variant is destroyed");
	// margin 0 means "always spawn" (`difficultyMargin &&` short-circuits)
	assert.equal(
		spawnVariant(0, 1).actors[0].InternalFlags & IF.CLEANUP,
		0,
		"a zero margin never filters",
	);
});

test("r1962 RULES_3ED keeps the ar6104 Troll_11 hack, and only there (:1157–1160)", () => {
	const spawn = (areaName, scriptName) => {
		const actor = mkActor();
		actor.setScriptName(scriptName);
		const map = importArea(
			{
				name: areaName,
				header: { scriptName: "" },
				entities: {
					actors: [
						{ creResRef: "CRE1", name: scriptName, flags: 0, pos: { x: 1, y: 2 }, orientation: 0 },
					],
				},
			},
			{ hasFeature: features(GFFlags.RULES_3ED), gameData: { getCreature: () => actor } },
		);
		return map.actors[0];
	};
	// the entry's name overrides the CRE name under IWD2_SCRIPTNAME, but not under RULES_3ED
	// alone — the hack compares the actor's scripting name, so pin the entry name here.
	const hack = spawn("ar6104", "troll_11");
	assert.ok(hack.InternalFlags & IF.CLEANUP, "Troll_11 in ar6104 is banished");
	const otherArea = spawn("ar6105", "troll_11");
	assert.equal(otherArea.InternalFlags & IF.CLEANUP, 0, "the hack is area-specific");
	const otherActor = spawn("ar6104", "troll_12");
	assert.equal(otherActor.InternalFlags & IF.CLEANUP, 0, "and actor-specific");
});

test("r1962 a nameless CRE gets an empty script name, never undefined (Scriptable.cpp:86–88)", () => {
	// Regression for the crash the RULES_3ED branch exposed: `Actor::scriptName` is an
	// ieVariable (a char buffer, always present) upstream, so a nameless monster reads as ""
	// and every `.toLowerCase()` on it is safe. The port used to store `undefined`.
	const actor = mkActor();
	assert.equal(actor.getScriptName(), "");
	assert.equal(actor.getScriptName().toLowerCase(), "");
	// the ARE branch that reads it runs the comparison on a nameless actor without throwing
	const map = importArea(
		{
			name: "AR9000",
			header: { scriptName: "" },
			entities: {
				actors: [{ creResRef: "CRE1", name: "", flags: 0, pos: { x: 1, y: 2 }, orientation: 0 }],
			},
		},
		{ hasFeature: features(GFFlags.RULES_3ED), gameData: { getCreature: () => mkActor() } },
	);
	assert.equal(map.actors[0].InternalFlags & IF.CLEANUP, 0, "an empty name is not Troll_11");
});

test("a creature of IWD2 gets all seven scripts of its area record, the one of the tail too (AREASCRIPT-1)", () => {
	const runtime = spyRuntime();
	const creature = importCreature(
		{ strength: 10, hp: 5, maxHp: 5, ea: 255, animId: 0x6000, scripts: [] },
		{ scriptRuntime: runtime },
	);
	const scripts = { override: "S0", general: "S6", class: "S4", race: "S5", default: "S7" };
	const map = importArea(
		{
			name: "AR9000",
			header: { scriptName: "" },
			entities: {
				actors: [
					{
						name: "Hidden",
						pos: { x: 10, y: 10 },
						destination: { x: 10, y: 10 },
						flags: 1,
						orientation: 0,
						creResRef: "FOO",
						embedded: false,
						scripts: { ...scripts, specifics: "S2" },
						areaScript: "S1",
					},
				],
			},
		},
		{
			hasFeature: noFeatures,
			gameData: { getCreature: () => creature },
			...mapServices(runtime),
		},
	);
	// Scriptable.h:33–40; slot 3 is the player's own
	assert.deepEqual(
		[0, 1, 2, 4, 5, 6, 7].map((slot) => creature.Scripts[slot]?.name),
		["S0", "S1", "S2", "S4", "S5", "S6", "S7"],
	);
	// and a save keeps them: IWD2 all seven, the other games only what the script page of the area holds
	const saved = (version) => {
		creature.creVersion = version;
		const [actor] = exportArea(map, { putActor: () => new Uint8Array() }).entities.actors;
		return [...Object.values(actor.scripts), actor.areaScript];
	};
	assert.deepEqual(saved(CREVersion.V2_2), ["S0", "S6", "S4", "S5", "S7", "S2", "S1"]);
	assert.deepEqual(saved(CREVersion.V1_0), ["", "", "", "", "", "S2", "S1"]);
});
