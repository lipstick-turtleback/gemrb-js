// SPDX-License-Identifier: GPL-2.0-or-later
// What @gemrb-js/zone-check is for: asking, of any install, whether each of its zones loads and
// draws — with nothing in the question that names a game.
//
//   import { areaRefs, auditZones, table } from "@gemrb-js/zone-check";
//   import { sheetPng, zoneSheet } from "@gemrb-js/zone-check"; // one picture of every floor
//   import { bootInstall } from "@gemrb-js/zone-check/boot";

export { areaRefs, DAYNIGHT, EXTENDED_NIGHT, zonesWithType } from "./areas.js";
export {
	auditNight,
	auditZone,
	auditZones,
	checkFloor,
	collectorLogger,
	QUIET_LOGGER,
	sameSurface,
} from "./audit.js";
export { bootInstall, resolveInstall } from "./boot.js";
export { json, scriptSummary, scriptTable, summary, table } from "./report.js";
export {
	auditScripts,
	auditZoneScripts,
	measureScript,
	namesAScript,
	scriptRuntimeOf,
	slotsOf,
} from "./scripts.js";
export {
	blankGrid,
	drawInto,
	EMPTY_CELL,
	layout,
	sheetLegend,
	sheetPng,
	zoneSheet,
} from "./sheet.js";
