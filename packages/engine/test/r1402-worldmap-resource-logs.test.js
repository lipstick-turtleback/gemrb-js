// r1402 — rule-12: WorldMap's four upstream ERRORs restored (WorldMap.cpp) plus
// ResourceSource::TypeExt's unknown-class-ID ERROR (ResourceManager.cpp:66):
//  - GetMapIcon frame failure: "GetMapIcon failed for frame {}, seq {}" (:70–72)
//  - CalculateDistances link overflow: "The worldmap file is corrupted..." (:284–286)
//  - SetEncounterArea unresolvable link: "Could not add encounter area" (:416–418)
//  - SetEncounterArea missing back-link: "Could not find link from {} to {}" (:437–440)
//  - TypeExt: "No extension associated to class ID: {}" (:66) returns ""
// SaveGameIterator's "Couldn't create the BMPWriter!" (SaveGameIterator.cpp:423–425)
// is statically dead in the port — `new BMPWriter()` cannot fail — noted in decisions.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { typeExt } from "@gemrb-js/formats/core/ResourceSource.js";
import {
	Point,
	WMP_ENTRY,
	WMPAreaEntry,
	WMPAreaLink,
	WMPDirection,
	WorldMap,
} from "../src/index.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

function buildMap() {
	const wm = new WorldMap({});
	const mk = (name, x) => {
		const ae = new WMPAreaEntry();
		ae.AreaName = name;
		ae.AreaResRef = name;
		ae.pos = new Point(x, 0);
		ae.AreaStatus = WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE;
		return ae;
	};
	wm.addAreaEntry(mk("AR0100", 0));
	wm.addAreaEntry(mk("AR0200", 100));
	const link = (areaIndex, scale) =>
		Object.assign(new WMPAreaLink(), { AreaIndex: areaIndex, DistanceScale: scale });
	wm.addAreaLink(link(1, 2)); // 0: AR0100 east -> AR0200
	wm.addAreaLink(link(0, 2)); // 1: AR0200 west -> AR0100
	wm.area_entries[0].AreaLinksIndex[WMPDirection.EAST] = 0;
	wm.area_entries[0].AreaLinksCount[WMPDirection.EAST] = 1;
	wm.area_entries[1].AreaLinksIndex[WMPDirection.WEST] = 1;
	wm.area_entries[1].AreaLinksCount[WMPDirection.WEST] = 1;
	return wm;
}

test("r1402 getMapIcon: frame load failure logs 'GetMapIcon failed' (WorldMap.cpp:70–72)", () => {
	const ae = new WMPAreaEntry();
	ae.IconSeq = 3;
	ae.AreaStatus = WMP_ENTRY.ACCESSIBLE;
	const bam = { getCycleSize: () => 8, getFrame: () => null };
	const { lines, result } = capture(() => ae.getMapIcon(bam));
	assert.equal(result, null);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [WMPAreaEntry]") && l.includes("GetMapIcon failed for frame 0, seq 3"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1402 calculateDistances: link-table overflow logs 'worldmap file is corrupted' (WorldMap.cpp:284–286)", () => {
	const wm = buildMap();
	// corrupt a NON-source entry: updateAreaVisibility only walks the source's links
	wm.area_entries[1].AreaLinksCount[WMPDirection.WEST] = 99; // past area_links.length
	const { lines } = capture(() => wm.calculateDistances("AR0100", WMPDirection.EAST));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [WorldMap]") &&
				l.includes("The worldmap file is corrupted... and it would crash right now! Entry #: 1"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1402 setEncounterArea: reject unknown links, accept one-way routes (WorldMap.cpp:416/443–456)", () => {
	const wm = buildMap();
	const bad = capture(() => wm.setEncounterArea("AR9999", {})); // {} is no area_links entry
	assert.ok(
		bad.lines.some(
			(l) => l.startsWith("ERROR [WorldMap]") && l.includes("Could not add encounter area"),
		),
		`got: ${JSON.stringify(bad.lines)}`,
	);

	const wm2 = buildMap();
	wm2.area_entries[1].AreaLinksCount[WMPDirection.WEST] = 0; // remove the back-link
	const back = capture(() => wm2.setEncounterArea("AR9999", wm2.area_links[0]));
	assert.equal(
		back.lines.some((l) => l.startsWith("ERROR [WorldMap]")),
		false,
	);
	const encounter = wm2.getArea("AR9999");
	assert.equal(encounter.AreaLinksCount[WMPDirection.NORTH], 1);
	assert.equal(wm2.getLink("AR9999", "AR0100"), null);
	assert.equal(wm2.getLink("AR9999", "AR0200").AreaIndex, 1);
	const count = wm2.area_links.length;
	wm2.clearEncounterArea();
	assert.equal(wm2.area_links.length, count - 1);
	assert.equal(wm2.getArea("AR9999"), null);
});

test("r1402 typeExt: unknown class ID logs ERROR and returns '' (ResourceManager.cpp:64–68)", () => {
	const { lines, result } = capture(() => typeExt(0xdeadbeef));
	assert.equal(result, "");
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [Interface]") &&
				l.includes("No extension associated to class ID: 3735928559"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// control: known type stays silent
	const ok = capture(() => typeExt(0x3f4)); // IE_2DA_CLASS_ID
	assert.equal(ok.result, "2da");
	assert.equal(ok.lines.length, 0);
});
