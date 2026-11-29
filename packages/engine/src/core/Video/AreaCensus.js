// packages/core/src/world/areas.js
// The area picker law (web host; audit P10): the picker must advertise only
// areas whose FLOOR can actually be built from this install. The BG2 demo's
// KEY indexes 358 ARE resources and all 249 of its dropdown candidates
// "have" ARE+WED+TIS by membership — yet the viewer loads a floor in only a
// handful: the KEY's TOC claims resources whose BIF archive the trimmed
// install simply lacks. A KEY membership test (KeySource.has is the same
// TOC lookup) therefore proves nothing; only READING BYTES distinguishes the
// two cases:
//
//   • missing archive  — bytes unreadable (BIF absent) → filtered out here;
//   • missing runtime support — bytes read fine but the floor is not
//     composable (e.g. a WED with no overlay layers) → left in the list and
//     surfaced as the load-time composeAreaView error, which is the law.
//
// The probe mirrors composeAreaView's throw chain exactly, stopping before
// any heavy work: ARE bytes → parse (header only) → WED bytes for
// are.wedResRef||name → parse → overlay 0 exists → overlay 0's tileset TIS
// (wed.overlays[0].tileset || wedName, area.js "not composable" law)
// parses (PVR-paged tilesets parse metadata-only and count). It is cheap:
// WED/TIS parses are header walks; tile pixels are never touched.
//
// GemRB has no area picker (it loads whatever ARE the game asks for and the
// importer throws), so this census is a documented host convenience.

import { parseAre } from "../../plugins/AREImporter/AREFormat.js";
import { parseTis } from "../../plugins/TISImporter/TISImporter.js";
import { parseWed } from "../../plugins/WEDImporter/WEDImporter.js";
import { TYPE_BY_EXT } from "../Resources/resource-types.js";

/**
 * Every ARE resRef the KEY lists — membership only, no byte check. The
 * "what this install declares" census; `loadableAreas` narrows it to what
 * it can actually resolve.
 * @param {import("../../plugins/KEYImporter/KEYImporter.js").ChitinKey} key
 * @returns {string[]} sorted upper-case resrefs, de-duplicated
 */
export function keyAreaNames(key) {
	const areType = TYPE_BY_EXT.are;
	const seen = new Set();
	for (const entry of key.resources.values()) {
		if (entry.type === areType) seen.add(entry.resRef);
	}
	return [...seen].sort();
}

/**
 * One area's floor probe: why `composeAreaView` would get past its first
 * throw — exactly the resource chain it consumes, stopping before any heavy
 * work. Returns "ok", "bytes" (a resource in the chain returned no bytes =
 * missing archive), or "runtime" (bytes present, layout unsupported = the
 * load would throw with composeAreaView's own law message).
 * @param {import("../resources/scheduler.js").ResourceScheduler} scheduler
 * @param {string} name upper-case area resref
 * @param {(flag: number) => boolean} [hasFeature] gemrb.ini feature table (EE tileset detection)
 * @returns {Promise<"ok" | "bytes" | "runtime">}
 */
async function floorProbe(scheduler, name, hasFeature) {
	const areBytes = await scheduler.getBytes(name, TYPE_BY_EXT.are, { logMiss: false });
	if (!areBytes) return "bytes";
	let are;
	try {
		are = parseAre({ name, bytes: areBytes });
	} catch {
		return "runtime"; // unreadable ARE — load throws with its own message
	}
	const wedName = are.wedResRef || name;
	const wedBytes = await scheduler.getBytes(wedName, TYPE_BY_EXT.wed, { logMiss: false });
	if (!wedBytes) return "bytes"; // the audit's AR0700: ARE+scripts present, floor WED absent
	let wed;
	try {
		wed = parseWed({ name: wedName, bytes: wedBytes });
	} catch {
		return "runtime"; // unsupported WED layout
	}
	if (wed.overlays.length === 0) return "runtime"; // composeAreaView: "not composable"
	const baseTisName = wed.overlays[0].tileset || wedName;
	const tisBytes = await scheduler.getBytes(baseTisName, TYPE_BY_EXT.tis, { logMiss: false });
	if (!tisBytes) return "bytes";
	try {
		// A PVR-paged tileset parses metadata-only here and still fails at
		// tile read (runtime gap) — count it ok; the load-time error names it.
		parseTis({ name: baseTisName, bytes: tisBytes, hasFeature });
		return "ok";
	} catch {
		return "runtime";
	}
}

/**
 * The areas this install can really draw — see the file header for the law.
 * Costs one header-parse per area (milliseconds); callers boot once per game
 * root.
 * @param {object} options
 * @param {import("../resources/scheduler.js").ResourceScheduler} options.scheduler
 * @param {import("../../plugins/KEYImporter/KEYImporter.js").ChitinKey} options.key
 * @param {{ message: (cat: string, msg: string, ...args: unknown[]) => void }} [options.logger]
 * @returns {Promise<string[]>} sorted upper-case resrefs
 */
export async function loadableAreas({ scheduler, key, logger, hasFeature = () => false }) {
	const names = keyAreaNames(key);
	const out = [];
	let byteMisses = 0;
	let runtimeMisses = 0;
	for (const name of names) {
		const why = await floorProbe(scheduler, name, hasFeature);
		if (why === "ok") {
			out.push(name);
		} else if (why === "bytes") {
			byteMisses++; // missing archive
		} else {
			runtimeMisses++; // unsupported layout
		}
	}
	logger?.message(
		"ARE",
		"picker: {} loadable of {} KEY-named areas ({} without resolvable floor bytes = missing archives, {} floor bytes present but layout unsupported = runtime gap)",
		out.length,
		names.length,
		byteMisses,
		runtimeMisses,
	);
	return out;
}
