// Wave 18 W18-S2-04 — the `Name (X.h:N)` family: 22 cites that were not on the declaration they name.
//
// One family across the slice, two mechanisms:
//   * a cite landing on the type's `@class`/`@struct` doc comment, or on a line from an older
//     snapshot — a cite of `IniSpawn` at `IniSpawn.h:77` pointed at `int SpecVarValue = 0;` where
//     the class is at `:113`, and one of `WorldMapArray` at `WorldMap.h:165` at a member function
//     where the class is at `:179`;
//   * a cite landing on a CONSTRUCTOR that shares its type's name — `VariableSpec
//     (IniSpawn.h:108–115)` is the ctor body, the struct is `:104`.
//
// Both are invisible to the gate for the same reason W18-S2-03 was: `definitionSpans` needs a line
// containing `Name(`, so `struct X {` never matches and the ctor at the top of the type becomes
// "the definition". The pins below therefore state the rule on the declaration itself:
//   * the cited START is the line the type/function is declared on;
//   * the cited END is that declaration's own closing brace.
// Four rows also get a behavioural half, so the cite cannot be satisfied by a moved line alone:
// the records still carry the header's field set, and the two `Center()` overloads still halve
// their own members.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { DiffMode } from "@gemrb-js/formats/core/ie_types.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { WMPAreaEntry, WMPAreaLink } from "@gemrb-js/formats/core/WorldMap.js";
import { AreaAnimation } from "../src/core/AreaAnimation.js";
import { CritterEntry, IniSpawn, VariableSpec } from "../src/core/IniSpawn.js";
import { ActorSearchMapData } from "../src/core/PathFinder.js";
import { SaveGame } from "../src/core/SaveGame.js";
import { assertCiteOnDeclaration, hasOracle, oracleLine, portText } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent";

const STRUCT = "};";

/** @type {Parameters<typeof assertCiteOnDeclaration>[0][]} */
const CITES = [
	{
		row: "W18-S2-04",
		port: "core/IniSpawn.js",
		name: "CritterEntry",
		oracle: "core/IniSpawn.h",
		ranges: [[52, 86]],
		needles: ["struct CritterEntry {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/IniSpawn.js",
		name: "VariableSpec",
		oracle: "core/IniSpawn.h",
		ranges: [[104, 111]],
		needles: ["struct VariableSpec {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/IniSpawn.js",
		name: "IniSpawn",
		oracle: "core/IniSpawn.h",
		ranges: [[113, 149]],
		needles: ["class GEM_EXPORT IniSpawn {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/OccupancyBitmap.js",
		name: "OccupancyBitmap",
		oracle: "core/OccupancyBitmap.h",
		ranges: [[28, 179]],
		needles: ["class OccupancyBitmap {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/OccupancyBitmap.js",
		name: "NextSetFrom",
		oracle: "core/OccupancyBitmap.h",
		ranges: [[98, 118]],
		needles: ["uint32_t NextSetFrom(const uint32_t from) const noexcept"],
	},
	{
		row: "W18-S2-04",
		port: "core/WorldMap.js",
		name: "WMPAreaEntry",
		oracle: "core/WorldMap.h",
		ranges: [[55, 86]],
		needles: ["class GEM_EXPORT WMPAreaEntry {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/WorldMap.js",
		name: "WMPAreaLink",
		oracle: "core/WorldMap.h",
		ranges: [[93, 100]],
		needles: ["struct WMPAreaLink {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/WorldMap.js",
		name: "WorldMap",
		oracle: "core/WorldMap.h",
		ranges: [[108, 177]],
		needles: ["class GEM_EXPORT WorldMap {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/WorldMap.js",
		name: "WorldMapArray",
		oracle: "core/WorldMap.h",
		ranges: [[179, 198]],
		needles: ["class GEM_EXPORT WorldMapArray {"],
		tail: STRUCT,
	},
	{
		// The copy constructor, which the port calls from its own constructor (`if (src) …`).
		row: "W18-S2-04",
		port: "core/AreaAnimation.js",
		name: "AreaAnimation::AreaAnimation",
		oracle: "core/AreaAnimation.cpp",
		ranges: [[46, 49]],
		needles: ["AreaAnimation::AreaAnimation(const AreaAnimation& src) noexcept"],
	},
	{
		row: "W18-S2-04",
		port: "core/AreaAnimation.js",
		name: "operator=",
		oracle: "core/AreaAnimation.cpp",
		ranges: [[17, 44]],
		needles: ["AreaAnimation& AreaAnimation::operator=(const AreaAnimation& src) noexcept"],
	},
	{
		row: "W18-S2-04",
		port: "core/AreaAnimation.js",
		name: "DrawingRegion",
		oracle: "core/AreaAnimation.cpp",
		ranges: [[129, 142]],
		needles: ["Region AreaAnimation::DrawingRegion() const"],
	},
	{
		row: "W18-S2-04",
		port: "core/AreaAnimation.js",
		name: "Draw",
		oracle: "core/AreaAnimation.cpp",
		ranges: [[144, 162]],
		needles: ["void AreaAnimation::Draw(const Region& viewport, Color tint, BlitFlags bf) const"],
	},
	{
		// `Size::Center` — the first of the two same-named overloads, one line each.
		row: "W18-S2-04",
		port: "core/Region.js",
		name: "Center",
		oracle: "core/Region.h",
		ranges: [[134, 134]],
		needles: ["Point Center() const noexcept { return Point(w / 2, h / 2); }"],
	},
	{
		row: "W18-S2-04",
		port: "core/Region.js",
		name: "Center",
		oracle: "core/Region.h",
		ranges: [[176, 176]],
		needles: ["Point Center() const noexcept { return Point(x + w / 2, y + h / 2); }"],
	},
	{
		row: "W18-S2-04",
		port: "core/Calendar.js",
		name: "Calendar",
		oracle: "core/Calendar.h",
		ranges: [[15, 27]],
		needles: ["class GEM_EXPORT Calendar {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/Geometry.js",
		name: "Distance",
		oracle: "core/Geometry.h",
		ranges: [[22, 37]],
		needles: ["inline unsigned int Distance(const BasePoint& p, const BasePoint& q)"],
	},
	{
		row: "W18-S2-04",
		port: "core/TileOverlay.js",
		name: "TileOverlay",
		oracle: "core/TileOverlay.h",
		ranges: [[16, 36]],
		needles: ["class GEM_EXPORT TileOverlay {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/SaveGame.js",
		name: "SaveGame",
		oracle: "core/SaveGame.h",
		ranges: [[19, 72]],
		needles: ["class GEM_EXPORT SaveGame {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/SaveGameAREExtractor.js",
		name: "SaveGameAREExtractor",
		oracle: "core/SaveGameAREExtractor.h",
		ranges: [[19, 39]],
		needles: ["class GEM_EXPORT SaveGameAREExtractor {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/PathFinder.js",
		name: "GridRayCast",
		// The cite names the walk loop in the .cpp as well; that half is checked by its own test.
		text: "PathFinder.h:370–434",
		oracle: "core/PathFinder.h",
		ranges: [[370, 434]],
		needles: ["class GridRayCast {"],
		tail: STRUCT,
	},
	{
		row: "W18-S2-04",
		port: "core/PathFinder.js",
		name: "ActorSearchMapData",
		oracle: "core/PathFinder.h",
		ranges: [[44, 51]],
		needles: ["struct ActorSearchMapData {"],
		tail: STRUCT,
	},
];

for (const cite of CITES) {
	test(`${cite.name} (${cite.oracle}) sits on its declaration — ${cite.port}`, {
		skip: SKIP,
	}, () => {
		assertCiteOnDeclaration(cite);
	});
}

test("the table still covers all 22 sites the row lists", () => {
	const perFile = new Map();
	for (const cite of CITES) perFile.set(cite.port, (perFile.get(cite.port) ?? 0) + 1);
	assert.deepEqual(Object.fromEntries([...perFile].sort()), {
		"core/AreaAnimation.js": 4,
		"core/Calendar.js": 1,
		"core/Geometry.js": 1,
		"core/IniSpawn.js": 3,
		"core/OccupancyBitmap.js": 2,
		"core/PathFinder.js": 2,
		"core/Region.js": 2,
		"core/SaveGame.js": 1,
		"core/SaveGameAREExtractor.js": 1,
		"core/TileOverlay.js": 1,
		"core/WorldMap.js": 4,
	});
});

test("GridRayCast's second cite names the walk it is about (PathFinder.cpp:766–794)", {
	skip: SKIP,
}, () => {
	// The .cpp half of the same parenthetical pointed at `:774–795` — lines inside
	// `AccumulateAlongTheLine`, which names no GridRayCast at all.
	const text = portText("core/PathFinder.js");
	assert.ok(
		text.includes("PathFinder.h:370–434"),
		"the .h half names the class, not its first ctor",
	);
	assert.ok(text.includes("PathFinder.cpp:766–794"), "the .cpp half names the walk");
	assert.match(
		oracleLine("core/PathFinder.cpp", 766),
		/AccumulateAlongTheLine\(/,
		":766 starts the walk that consumes GridRayCast",
	);
});

test("CritterEntry carries the struct's fields and defaults (IniSpawn.h:52–86)", () => {
	const critter = new CritterEntry();
	assert.equal(critter.Spec.length, 9, "ieByte Spec[9] (:54)");
	assert.equal(critter.SetSpec.length, 9, "ieByte SetSpec[9] (:55)");
	assert.equal(critter.SaveSelectedPointContext, "GLOBAL", "the header default (:69)");
	assert.equal(critter.SaveSelectedFacingContext, "GLOBAL", ":71");
	assert.equal(critter.SpecVarOperator, DiffMode.LESS_OR_EQUALS, ":76");
	assert.deepEqual(critter.DeathCounters, [0, 0, 0, 0], "std::array<ieByte, 4> (:85)");
	assert.deepEqual(critter.CreFile, [], "std::vector<ResRef> CreFile (:53)");
	const spec = new VariableSpec("name", 3);
	assert.deepEqual([spec.Name, spec.Value], ["name", 3], "VariableSpec's two fields (:105–106)");
	assert.ok(IniSpawn, "the class the :113 cite names");
});

test("the world-map records carry the header's public members (WorldMap.h:55–100)", () => {
	const entry = new WMPAreaEntry();
	assert.equal(entry.AreaStatus, 0, ":69");
	assert.equal(entry.SingleFrame, false, ":73");
	assert.deepEqual([entry.AreaName, entry.AreaResRef], ["", ""], ":76–77");
	assert.deepEqual([entry.AreaLinksIndex.length, entry.AreaLinksCount.length], [4, 4], ":84–85");
	const link = new WMPAreaLink();
	assert.deepEqual(Object.keys(link).sort(), [
		"AreaIndex",
		"DestEntryPoint",
		"DirectionFlags",
		"DistanceScale",
		"EncounterAreaResRef",
		"EncounterChance",
	]);
	assert.equal(link.EncounterAreaResRef.length, 5, "ResRef EncounterAreaResRef[5] (:98)");
});

test("the two Center() overloads halve their own members (Region.h:134, :176)", () => {
	assert.deepEqual(new Size(10, 7).center(), new Point(5, 3), "Size::Center is w/2, h/2 (:134)");
	assert.deepEqual(
		new Region(100, 200, 10, 7).center(),
		new Point(105, 203),
		"Region::Center adds the origin first (:176)",
	);
});

test("SaveGame's accessors answer the ctor arguments (SaveGame.h:26–54)", () => {
	const save = new SaveGame("/saves", "000000001-Quick", "Quick", "Quick Save", 6, 42);
	assert.equal(save.getPortraitCount(), 6, "GetPortraitCount (:26–29)");
	assert.equal(save.getSaveID(), 42, "GetSaveID (:30–33)");
	assert.equal(save.getName(), "000000001-Quick", "GetName (:34–37)");
	assert.equal(save.getPrefix(), "Quick", "GetPrefix (:38–41)");
	assert.equal(save.getPath(), "/saves", "GetPath (:42–45)");
	assert.equal(save.getSlotName(), "Quick Save", "GetSlotName (:51–54)");
});

test("ActorSearchMapData is the six-field snapshot (PathFinder.h:44–51)", () => {
	assert.deepEqual(Object.keys(new ActorSearchMapData()).sort(), [
		"blocksSearchMap",
		"circleSize",
		"identity",
		"isPC",
		"pos",
		"smPos",
	]);
	assert.ok(AreaAnimation, "the class the 17–44/129–142/144–162 cites name");
});
