// GemRB port metadata (generated)
// Upstream: core/WorldMap.cpp core/WorldMap.h
// Purpose: WorldMap implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 5, wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/WorldMap.h + core/WorldMap.cpp (round 319, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The top-level world map: area entries + directional links, the travel
// distance graph (CalculateDistances BFS relaxation), encounter resolution,
// and area visibility. The WMP decode is in @grb/core (wmp.js); this is the
// runtime data model. Host reads (GetString, HasFeature, worlde.2da + game
// globals, the icon BAM, the encounter RNG) arrive via injected services.

// Interface::HasFeature (Interface.cpp:1398–1401) — the canonical store, the default for an unset seam (UE-UA-5)
import { BitOp, hasFeature as coreHasFeature, GFFlags, setBits } from "./globals.js";
import { ieStrRef, RESREF_SIZE, resRefEquals } from "./ie_types.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { Point } from "./Region.js";
import { RAND } from "./RNG.js";

/** WMPDirection (WorldMap.h:27–34) — physical link order in WMPAreaEntry. */
export const WMPDirection = Object.freeze({
	NONE: 0xff,
	NORTH: 0,
	WEST: 1,
	SOUTH: 2,
	EAST: 3,
	count: 4,
});
const DIRECTIONS = [WMPDirection.NORTH, WMPDirection.WEST, WMPDirection.SOUTH, WMPDirection.EAST];

/** Area status flags (WorldMap.h:37–46). */
export const WMP_ENTRY = Object.freeze({
	VISIBLE: 0x1,
	ADJACENT: 0x2,
	ACCESSIBLE: 0x4,
	VISITED: 0x8,
	WALKABLE: 0x1 | 0x4,
	PASSABLE: 0x1 | 0x4 | 0x8,
});

/** WMPAreaEntry (WorldMap.h:55–86). */
export class WMPAreaEntry {
	constructor() {
		this.AreaStatus = 0;
		this.MapIcon = null;
		this.StrCaption = "";
		this.StrTooltip = "";
		this.SingleFrame = false;
		this.AreaName = "";
		this.AreaResRef = "";
		this.ScriptName = "";
		this.IconSeq = 0;
		this.pos = new Point(0, 0);
		this.LocCaptionName = ieStrRef.INVALID;
		this.LocTooltipName = ieStrRef.INVALID;
		this.LoadScreenResRef = "";
		this.AreaLinksIndex = [0, 0, 0, 0];
		this.AreaLinksCount = [0, 0, 0, 0];
	}

	/** SetAreaStatus (WorldMap.cpp:20–24) — clears the cached icon. */
	setAreaStatus(arg, op) {
		this.AreaStatus = setBits(this.AreaStatus, arg, op);
		this.MapIcon = null;
	}

	/** GetCaption (WorldMap.cpp:26–32). */
	getCaption(services = {}) {
		const getString = services.getString ?? ((s) => String(s));
		if (this.StrCaption === "") this.StrCaption = getString(this.LocCaptionName);
		return this.StrCaption;
	}

	/** GetTooltip (WorldMap.cpp:34–40). */
	getTooltip(services = {}) {
		const getString = services.getString ?? ((s) => String(s));
		if (this.StrTooltip === "") this.StrTooltip = getString(this.LocTooltipName);
		return this.StrTooltip;
	}

	/**
	 * GetMapIcon (WorldMap.cpp:42–76) — the frame-selection law: accessible→0,
	 * visited→4, both→1, neither→2; cycles <5 frames → single-frame 0.
	 * `bam` = { getCycleSize(seq), getFrame(frame, seq) } (host AnimationFactory).
	 */
	getMapIcon(bam) {
		if (!bam || this.IconSeq === 0xffffffff) return null;
		if (!this.MapIcon) {
			let frame = 0;
			switch (this.AreaStatus & (WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED)) {
				case WMP_ENTRY.ACCESSIBLE:
					frame = 0;
					break;
				case WMP_ENTRY.VISITED:
					frame = 4;
					break;
				case WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED:
					frame = 1;
					break;
				case 0:
					frame = 2;
					break;
				default:
					break;
			}
			if (bam.getCycleSize(this.IconSeq) < 5) {
				this.SingleFrame = true;
				frame = 0;
			}
			this.MapIcon = bam.getFrame(frame, this.IconSeq);
			if (!this.MapIcon) {
				// WorldMap.cpp:70–72
				Log(
					LogLevel.ERROR,
					"WMPAreaEntry",
					"GetMapIcon failed for frame {}, seq {}",
					frame,
					this.IconSeq,
				);
				return null;
			}
		}
		return this.MapIcon;
	}

	highlightSelected() {
		return this.SingleFrame;
	}

	/** GetAreaStatus (WorldMap.cpp:78–86) — KNOW_WORLD reveals all. */
	getAreaStatus(saving = false, services = {}) {
		const hasFeature = services.hasFeature ?? coreHasFeature;
		let tmp = this.AreaStatus;
		if (!saving && hasFeature(GFFlags.KNOW_WORLD)) tmp |= WMP_ENTRY.VISITED;
		return tmp;
	}
}

/** WMPAreaLink (WorldMap.h:93–100). */
export class WMPAreaLink {
	constructor() {
		this.AreaIndex = 0;
		this.DestEntryPoint = "";
		this.DistanceScale = 0;
		this.DirectionFlags = 0;
		this.EncounterAreaResRef = ["", "", "", "", ""];
		this.EncounterChance = 0;
	}
}

/** WorldMap (WorldMap.h:108–177). */
export class WorldMap {
	constructor(services = {}) {
		this.services = services;
		this.MapResRef = "";
		this.Width = 0;
		this.Height = 0;
		this.MapNumber = 0;
		this.AreaName = ieStrRef.INVALID;
		this.unknown1 = 0;
		this.unknown2 = 0;
		this.MapIconResRef = "";
		this.Flags = 0;
		this.endGarbage = new Uint8Array(124);
		this.bam = null;
		this.MapMOS = null;
		this.area_entries = [];
		this.area_links = [];
		this.Distances = [];
		this.GotHereFrom = [];
		this.encounterArea = -1;
	}

	svc() {
		return {
			getString: (s) => String(s),
			hasFeature: () => false,
			loadTable: () => null,
			getGlobal: () => 0,
			rand: (min, max) => RAND(min, max),
			...this.services,
		};
	}

	setMapIcons(bam) {
		this.bam = bam;
	}
	getMapMOS() {
		return this.MapMOS;
	}
	setMapMOS(mos) {
		this.MapMOS = mos;
	}
	getEntryCount() {
		return this.area_entries.length;
	}
	getEntry(index) {
		return this.area_entries[index];
	}
	getLinkCount() {
		return this.area_links.length;
	}
	getLinkByIndex(index) {
		return this.area_links[index];
	}

	/** AddAreaEntry / AddAreaLink (WorldMap.cpp:94–102). */
	addAreaEntry(ae) {
		this.area_entries.push(ae);
	}
	addAreaLink(al) {
		this.area_links.push(al);
	}

	/** SetAreaEntry (WorldMap.cpp:99–112) — an out-of-range index logs and then still pushes. */
	setAreaEntry(x, ae) {
		// :103–105 — `if (x > size) error(...)`, and the code keeps going.
		if (x > this.area_entries.length)
			Log(
				LogLevel.ERROR,
				"WorldMap",
				"Trying to set invalid entry ({}/{})",
				x,
				this.area_entries.length,
			);
		if (x < this.area_entries.length) this.area_entries[x] = ae;
		else this.area_entries.push(ae);
	}

	/** InsertAreaLink (WorldMap.cpp:114–132) — shifts link indices globally. */
	insertAreaLink(areaIdx, dir, arealink) {
		const idx = this.area_entries[areaIdx].AreaLinksIndex[dir];
		this.area_links.splice(idx, 0, arealink);
		for (let pos = 0; pos < this.area_entries.length; pos++) {
			const ae = this.area_entries[pos];
			for (const k of DIRECTIONS) {
				if (pos === areaIdx && k === dir) {
					ae.AreaLinksCount[k]++;
					continue;
				}
				if (ae.AreaLinksIndex[k] >= idx) ae.AreaLinksIndex[k]++;
			}
		}
	}

	/** SetAreaLink (WorldMap.cpp:134–147) — same warn-and-append law as SetAreaEntry (:138–140). */
	setAreaLink(x, arealink) {
		if (x > this.area_links.length)
			Log(
				LogLevel.ERROR,
				"WorldMap",
				"Trying to set invalid link ({}/{})",
				x,
				this.area_links.length,
			);
		if (x < this.area_links.length) this.area_links[x] = arealink;
		else this.area_links.push(arealink);
	}

	/** GetArea (WorldMap.cpp:171–215) — AreaName, AreaResRef, FLEXIBLE_WMAP rounded. */
	getArea(areaName) {
		return this.getAreaIndexFlexible(areaName).entry;
	}

	/** Const GetArea with index out (WorldMap.cpp:201–221). */
	getAreaIndex(areaName) {
		const n = this.area_entries.length;
		for (let i = n - 1; i >= 0; i--) {
			const entry = this.area_entries[i];
			if (resRefEquals(areaName, entry.AreaName)) return { entry, index: i };
		}
		for (let i = n - 1; i >= 0; i--) {
			const entry = this.area_entries[i];
			if (resRefEquals(areaName, entry.AreaResRef)) return { entry, index: i };
		}
		return { entry: null, index: n };
	}

	/** FindNearestEntry (WorldMap.cpp:228–246) — decrement to the 1000 boundary. */
	findNearestEntry(areaName) {
		// WorldMap.cpp:233–236 — scanf skips leading whitespace before its
		// four-character field; fmt pads numeric digits after a negative sign.
		let value = Number.parseInt(areaName.slice(2, RESREF_SIZE).trimStart().slice(0, 4), 10) || 0;
		const prefix = areaName.slice(0, 2);
		// bound: value decreases and the sweep stops at the first multiple of 1000 (GetArea's name walk).
		for (;;) {
			const number =
				value < 0 ? `-${String(-value).padStart(3, "0")}` : String(value).padStart(4, "0");
			const { entry } = this.getAreaIndex(prefix + number);
			if (entry) return entry;
			if (value % 1000 === 0) break;
			value--;
		}
		return null;
	}

	/** CalculateDistances (WorldMap.cpp:248–317) — BFS relaxation, ×4 scale. */
	calculateDistances(areaName, direction) {
		this.updateReachableAreas();
		this.updateAreaVisibility(areaName, direction);
		if (direction === WMPDirection.NONE) return 0;
		const { entry, index } = this.getAreaIndexFlexible(areaName); // WorldMap.cpp:258 — non-const GetArea
		if (!entry) {
			Log(LogLevel.ERROR, "WorldMap", "CalculateDistances for invalid Area: {}", areaName); // WorldMap.cpp:259
			return -1;
		}
		Log(LogLevel.MESSAGE, "WorldMap", "CalculateDistances for Area: {}", areaName); // :263

		const n = this.area_entries.length;
		this.Distances = new Array(n).fill(-1);
		this.GotHereFrom = new Array(n).fill(-1);
		this.Distances[index] = 0;
		this.GotHereFrom[index] = -1;
		const seen_entry = new Array(n);
		const pending = [index];
		while (pending.length) {
			const i = pending.shift();
			const ae = this.area_entries[i];
			seen_entry.fill(-1);
			for (const d of DIRECTIONS) {
				let j = ae.AreaLinksIndex[d];
				const k = j + ae.AreaLinksCount[d];
				if (k > this.area_links.length) {
					// WorldMap.cpp:284–286
					Log(
						LogLevel.ERROR,
						"WorldMap",
						"The worldmap file is corrupted... and it would crash right now! Entry #: {} Direction: {}",
						i,
						d,
					);
					break;
				}
				for (; j < k; j++) {
					const al = this.area_links[j];
					const ae2 = this.area_entries[al.AreaIndex];
					let mydistance = this.Distances[i] >>> 0;
					// only the FIRST seen link to each area from this one
					if (seen_entry[al.AreaIndex] !== -1) continue;
					seen_entry[al.AreaIndex] = 0;
					if ((ae2.getAreaStatus(false, this.svc()) & WMP_ENTRY.WALKABLE) === WMP_ENTRY.WALKABLE) {
						mydistance = (mydistance + al.DistanceScale * 4) >>> 0; // unsigned int wrap (WorldMap.cpp:296–297)
						if (this.Distances[al.AreaIndex] >>> 0 > mydistance) {
							this.Distances[al.AreaIndex] = mydistance | 0; // signed int storage (WorldMap.cpp:265,304)
							this.GotHereFrom[al.AreaIndex] = j;
							pending.push(al.AreaIndex);
						}
					}
				}
			}
		}
		return 0;
	}

	/** WhoseLinkAmI (WorldMap.cpp:319–335). */
	whoseLinkAmI(linkIndex) {
		for (let i = 0; i < this.area_entries.length; i++) {
			const ae = this.area_entries[i];
			for (const dir of DIRECTIONS) {
				let j = ae.AreaLinksIndex[dir];
				if (linkIndex < j) continue;
				j += ae.AreaLinksCount[dir];
				if (linkIndex < j) return i;
			}
		}
		return -1;
	}

	/** GetLink(A, B) (WorldMap.cpp:337–359). */
	getLink(A, B) {
		const ae = this.getArea(A);
		if (!ae) return null;
		for (const dir of DIRECTIONS) {
			let count = ae.AreaLinksCount[dir];
			let k = ae.AreaLinksIndex[dir];
			while (count--) {
				const al = this.area_links[k++];
				if (resRefEquals(this.area_entries[al.AreaIndex].AreaName, B)) return al;
			}
		}
		return null;
	}

	/** Non-const GetArea with index out (WorldMap.cpp:171–199). */
	getAreaIndexFlexible(areaName) {
		const hit = this.getAreaIndex(areaName);
		if (hit.entry || !this.svc().hasFeature(GFFlags.FLEXIBLE_WMAP)) return hit;
		const areaID = Number.parseInt(areaName.slice(2, RESREF_SIZE), 10) || 0;
		for (let i = this.area_entries.length - 1; i >= 0; i--) {
			const entry = this.area_entries[i];
			const candidateID = Number.parseInt(entry.AreaName.slice(2, RESREF_SIZE), 10) || 0;
			if (areaID > candidateID && areaID - candidateID < 100) return { entry, index: i };
		}
		return hit;
	}

	/** GetEncounterLink (WorldMap.cpp:361–399) — walk the path, roll encounters. */
	getEncounterLink(areaName) {
		const { rand } = this.svc();
		const { entry, index } = this.getAreaIndexFlexible(areaName); // WorldMap.cpp:361–366 non-const GetArea
		if (!entry) {
			Log(LogLevel.ERROR, "WorldMap", "No such area: {}", areaName); // WorldMap.cpp:366
			return { link: null, encounter: false };
		}
		const walkpath = [];
		let i = index;
		// WorldMap.cpp:369–383 — follow the predecessor chain. The port refuses
		// malformed chains. Bound: a route across n areas takes at most n - 1 hops.
		Log(LogLevel.DEBUG, "WorldMap", "Gathering path information for: {}", areaName);
		while (this.GotHereFrom[i] !== -1) {
			Log(LogLevel.DEBUG, "WorldMap", "Adding path to {}", i);
			const linkIndex = this.GotHereFrom[i];
			const link = this.area_links[linkIndex];
			const parent = link ? this.whoseLinkAmI(linkIndex) : -1;
			if (
				walkpath.length >= this.area_entries.length - 1 ||
				link?.AreaIndex !== i ||
				parent === -1
			) {
				Log(
					LogLevel.ERROR,
					"WorldMap",
					"Something has been screwed up here (incorrect path)! Target {}, area index {}, link index {}",
					areaName,
					i,
					linkIndex,
				);
				return { link: null, encounter: false };
			}
			walkpath.push(link);
			i = parent;
		}
		Log(LogLevel.DEBUG, "WorldMap", "Walkpath size is: {}", walkpath.length);
		if (walkpath.length === 0) return { link: null, encounter: false };
		let encounter = false;
		let lastpath = null;
		for (let p = walkpath.length - 1; p >= 0; p--) {
			lastpath = walkpath[p];
			if (lastpath.EncounterChance > rand(0, 99)) {
				encounter = true;
				break;
			}
		}
		return { link: lastpath, encounter };
	}

	/** SetEncounterArea (WorldMap.cpp:401–460) — temporary midpoint area. */
	setEncounterArea(area, link) {
		if (this.getArea(area)) return;
		let j = 0;
		const cnt = this.getLinkCount();
		for (; j < cnt; j++) {
			if (link === this.area_links[j]) break;
		}
		const i = this.whoseLinkAmI(j);
		if (i === -1) {
			Log(LogLevel.ERROR, "WorldMap", "Could not add encounter area"); // WorldMap.cpp:416–418
			return;
		}

		const ae = new WMPAreaEntry();
		ae.setAreaStatus(WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED, BitOp.SET);
		ae.AreaName = area;
		ae.AreaResRef = area;
		ae.LocCaptionName = ieStrRef.INVALID;
		ae.LocTooltipName = ieStrRef.INVALID;
		// WorldMap.cpp:431 stores -1 into an `ieDword` field (WorldMap.h:79), so the pattern is
		// 0xFFFFFFFF — which is exactly what GetMapIcon compares against (`:44`,
		// `IconSeq == (ieDword) -1`). A JS -1 slipped past that guard, indexed `cycles[-1]` and
		// threw on every draw after the first random encounter (WMT-1, r2103).
		ae.IconSeq = 0xffffffff;
		ae.LoadScreenResRef = "";
		const src = this.area_entries[i];
		const dest = this.area_entries[link.AreaIndex];
		ae.pos.x = src.pos.x + Math.trunc((dest.pos.x - src.pos.x) / 2);
		ae.pos.y = src.pos.y + Math.trunc((dest.pos.y - src.pos.y) / 2);

		const backLink = this.getLink(dest.AreaName, src.AreaName);
		if (!backLink) {
			// REF096-3: WorldMap.cpp:443–451 now allows a missing return link.
			Log(
				LogLevel.ERROR,
				"WorldMap",
				"Could not find link from {} to {}",
				dest.AreaName,
				src.AreaName,
			);
			return;
		}
		// `WMPAreaLink ldest = *link; ldest.DistanceScale /= 2;` (WorldMap.cpp:439–451) is a
		// **value** copy: every field, including the `std::array<Ref,5> EncounterAreaResRef`,
		// is copied. `Object.assign` copies the array by reference, so the synthetic ambush
		// links, the real table link and each other would share one array — a spread of the
		// array restores the C++ copy (WALK-1). Nothing mutates it today, which is why the
		// row is P4, but the shared value would surface the moment anything rewrites it.
		const copyLink = () =>
			Object.assign(new WMPAreaLink(), backLink, {
				DistanceScale: Math.trunc(backLink.DistanceScale / 2),
				EncounterChance: 0,
				EncounterAreaResRef: [...(backLink.EncounterAreaResRef ?? [])],
			});
		const ldest = copyLink();
		const lsrc = copyLink();
		const idx = this.area_links.length >>> 0;
		this.addAreaLink(ldest);
		this.addAreaLink(lsrc);
		for (const dir of DIRECTIONS) {
			ae.AreaLinksCount[dir] = 2;
			ae.AreaLinksIndex[dir] = idx;
		}
		this.encounterArea = this.area_entries.length;
		this.addAreaEntry(ae);
	}

	/** ClearEncounterArea (WorldMap.cpp:462–478). */
	clearEncounterArea() {
		// encounterArea is size_t upstream (WorldMap.h:129): -1 wraps to SIZE_MAX, so the
		// guard also catches the "no encounter area" sentinel — compare unsigned (r1339).
		if (this.encounterArea >>> 0 >= this.area_entries.length) return;
		const ea = this.area_entries[this.encounterArea];
		const begin = ea.AreaLinksIndex[WMPDirection.NORTH];
		this.area_links.splice(begin, ea.AreaLinksCount[WMPDirection.NORTH]);
		this.area_entries.splice(this.encounterArea, 1);
		this.encounterArea = -1;
	}

	/** GetDistance (WorldMap.cpp:480–487).
	 *
	 * `Distances` is sized by `calculateDistances` only for a non-`NONE` direction
	 * (`:252–256`, `:265`), so an unsized table upstream is an out-of-bounds read with no defined
	 * answer to copy. The port answered a JS `undefined`, which `GUIMACommon` then multiplied into
	 * `AdvanceTime(NaN)` (round-52 WMT52-2), so an unsized table answers the `-1` sentinel here:
	 * every caller already reads "blocked" for that value. */
	getDistance(areaName) {
		const { entry, index } = this.getAreaIndex(areaName);
		if (!entry) return -1;
		if (this.Distances.length === 0) return -1;
		return this.Distances[index];
	}

	/** UpdateAreaVisibility (WorldMap.cpp:489–508). */
	updateAreaVisibility(areaName, direction) {
		const ae = this.getArea(areaName);
		if (!ae) return;
		// :494–495 — "we are here, so we visited and it is visible too (i guess)"
		Log(
			LogLevel.DEBUG,
			"WorldMap",
			"Updated Area visibility: {} (visited, accessible and visible)",
			areaName,
		);
		ae.setAreaStatus(WMP_ENTRY.VISITED | WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE, BitOp.OR);
		if (direction === WMPDirection.NONE) return;
		let i = ae.AreaLinksCount[direction];
		while (i--) {
			const al = this.area_links[ae.AreaLinksIndex[direction] + i];
			const ae2 = this.area_entries[al.AreaIndex];
			if (ae2.getAreaStatus(false, this.svc()) & WMP_ENTRY.ADJACENT) {
				// :504 — the adjacent neighbour joins the visible set, and says so.
				Log(
					LogLevel.DEBUG,
					"WorldMap",
					"Updated Area visibility: {} (accessible and visible)",
					ae2.AreaName,
				);
				ae2.setAreaStatus(WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE, BitOp.OR);
			}
		}
	}

	/** SetAreaStatus (WorldMap.cpp:510–515). */
	setAreaStatus(areaName, bits, op) {
		const ae = this.getArea(areaName);
		if (!ae) return;
		ae.setAreaStatus(bits, op);
	}

	/** UpdateReachableAreas (WorldMap.cpp:517–538) — worlde.2da globals. */
	updateReachableAreas() {
		const { loadTable, getGlobal } = this.svc();
		const tab = loadTable("worlde", true);
		if (!tab) return;
		for (let idx = tab.getRowCount() - 1; idx >= 0; idx--) {
			const varname = tab.queryField(idx, 0);
			if (getGlobal(varname, 0)) {
				const areaname = tab.queryField(idx, 1);
				this.setAreaStatus(
					areaname,
					WMP_ENTRY.VISIBLE | WMP_ENTRY.ADJACENT | WMP_ENTRY.ACCESSIBLE,
					BitOp.OR,
				);
			}
		}
	}
}

/** WorldMapArray (WorldMap.h:179–198). */
export class WorldMapArray {
	constructor(count, services = {}) {
		this.maps = Array.from({ length: count }, () => new WorldMap(services));
		this.CurrentMap = 0;
		this.single = true;
	}

	isSingle() {
		return this.single;
	}
	setSingle(arg) {
		this.single = arg;
	}
	getMapCount() {
		return this.maps.length;
	}
	getCurrentMapIndex() {
		return this.CurrentMap;
	}
	newWorldMap(index) {
		return this.maps[index];
	}
	getWorldMap(index) {
		return this.maps[index];
	}
	getCurrentMap() {
		return this.maps[this.CurrentMap];
	}
	setCurrentMap(index) {
		this.CurrentMap = index;
	}

	/** FindAndSetCurrentMap (WorldMap.cpp:545–554). */
	findAndSetCurrentMap(area) {
		for (let i = 0; i < this.maps.length; i++) {
			if (this.maps[i].getArea(area)) {
				this.CurrentMap = i;
				return i;
			}
		}
		return this.CurrentMap;
	}
}
