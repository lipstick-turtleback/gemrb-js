// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/VEFObject.cpp core/VEFObject.h
// Purpose: VEFObject implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/VEFObject.h + VEFObject.cpp (round 393,
// wave 6). A composite video effect: a schedule of entries (BAM / VVC / VEF /
// 2DA) created lazily, updated and drawn together. A VEF resource is a binary
// schedule; a 2DA resource is the GemRB composite-effect table; a single VVC
// can be wrapped directly (SingleObject).
//
// Deviations: gamedata (GetScriptedAnimation/Exists/GetResourceStream/
// LoadTable), the Game (GameTime, our Game.gameTime) and core->Time (defaultTicksPerSec) are
// injected via options. The ERROR Log calls are presentation (omitted).

import { SClassID } from "../includes/SClassID.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { clampToOrientation } from "./Orientation.js";
import { Point } from "./Region.js";
import { GEM_CURRENT_POS, GEM_STREAM_START } from "./Streams/DataStream.js";

/** VEFTypes (VEFObject.h:18–23). */
export const VEFTypes = Object.freeze({
	INVALID: -1,
	BAM: 0,
	VVC: 1,
	VEF: 2,
	_2DA: 3,
});

/** ScheduleEntry (VEFObject.h:30). */
class ScheduleEntry {
	constructor() {
		this.resourceName = "";
		this.start = 0;
		this.length = 0;
		this.offset = new Point(0, 0);
		this.type = VEFTypes.INVALID;
		this.sptr = null; // ScriptedAnimation
		this.vptr = null; // VEFObject
	}
}

/** VEFObject (VEFObject.h:40). */
export class VEFObject {
	constructor(sca = null, options = {}) {
		this.services = options;
		this.game = options.game ?? null;
		this.time = options.time ?? { defaultTicksPerSec: 15 };
		this.gamedata = options.gamedata ?? null;
		this.ResName = ""; // VEFObject.h:38
		this.Pos = new Point(0, 0); // VEFObject.h:39
		this.entries = []; // VEFObject.h:53
		this.drawQueue = []; // VEFObject.h:54
		this.SingleObject = false; // VEFObject.h:55

		// VEFObject(single ScriptedAnimation) ctor (VEFObject.cpp:11–28).
		if (sca) {
			this.Pos = sca.Pos;
			this.SingleObject = true;
			this.ResName = sca.ResName;
			const entry = new ScheduleEntry();
			// VEFObject.cpp:29–32 — the schedule starts at the game clock. r1686
			// W10-FXA-15: `this.game` defaults to null, so a bare `new VEFObject(sca)`
			// threw an unlogged TypeError; report the missing seam and start at 0.
			if (this.game) {
				entry.start = this.game.gameTime;
			} else {
				Log(
					LogLevel.WARNING,
					"VEFObject",
					"no game service: the single-object schedule starts at time 0 (VEFObject.cpp:31)",
				);
				entry.start = 0;
			}
			entry.length = sca.Duration === 0xffffffff ? 0xffffffff : (sca.Duration + entry.start) >>> 0; // VEFObject.cpp:32, length is ieDword
			entry.offset = new Point(0, 0);
			entry.type = VEFTypes.VVC;
			entry.resourceName = sca.ResName;
			entry.sptr = sca;
			this.entries.push(entry);
		}
	}

	/** Init (VEFObject.cpp:40–56) — clear the schedule's objects. */
	init() {
		for (const entry of this.entries) {
			if (!entry.vptr && !entry.sptr) continue;
			switch (entry.type) {
				case VEFTypes.BAM:
				case VEFTypes.VVC:
					entry.sptr = null;
					break;
				case VEFTypes.VEF:
				case VEFTypes._2DA:
					entry.vptr = null;
					break;
			}
		}
	}

	/** AddEntry (VEFObject.cpp:58–69). */
	addEntry(res, st, len, pos, type, gtime) {
		const entry = new ScheduleEntry();
		entry.resourceName = res;
		entry.start = (gtime + st) >>> 0; // VEFObject.cpp:63, start is ieDword
		entry.length = len !== 0xffffffff ? (len + entry.start) >>> 0 : len; // VEFObject.cpp:64, length is ieDword
		entry.offset = pos;
		entry.type = type;
		this.entries.push(entry);
	}

	/** CreateCell (VEFObject.cpp:71–78). */
	createCell(res, start, end) {
		const sca = this.gamedata?.getScriptedAnimation?.(res, false) ?? null;
		if (sca && end !== 0xffffffff) {
			sca.setDefaultDuration(this.time.defaultTicksPerSec * (end - start));
		}
		return sca;
	}

	/** CreateObject (VEFObject.cpp:80–95). */
	createObject(res, id) {
		if (this.gamedata?.exists?.(res, id, true)) {
			const obj = new VEFObject(null, this.services);
			if (id === SClassID.IE_2DA_CLASS_ID) {
				obj.load2DA(res);
			} else {
				const stream = this.gamedata.getResourceStream(res, id);
				obj.ResName = res;
				obj.loadVEF(stream);
			}
			return obj;
		}
		return null;
	}

	/** CreateObjectFromEntry (VEFObject.cpp:97–120) — reproduces the upstream
	 * intentional fallthrough chain (2DA → VEF → BAM/VVC) as an if-chain. */
	createObjectFromEntry(entry) {
		if (entry.type === VEFTypes._2DA) {
			entry.vptr = this.createObject(entry.resourceName, SClassID.IE_2DA_CLASS_ID);
			if (entry.vptr) return;
		}
		if (entry.type === VEFTypes._2DA || entry.type === VEFTypes.VEF) {
			entry.vptr = this.createObject(entry.resourceName, SClassID.IE_VEF_CLASS_ID);
			if (entry.vptr) return;
		}
		if (
			entry.type === VEFTypes._2DA ||
			entry.type === VEFTypes.VEF ||
			entry.type === VEFTypes.BAM ||
			entry.type === VEFTypes.VVC
		) {
			entry.sptr = this.createCell(entry.resourceName, entry.length, entry.start);
		}
	}

	/** UpdateDrawingState (VEFObject.cpp:122–158). */
	updateDrawingState(orientation) {
		this.drawQueue = [];
		const GameTime = this.game.gameTime;
		for (const entry of this.entries) {
			if (entry.start > GameTime) continue; // outside the cycle
			if (entry.length < GameTime) continue;
			if (!entry.vptr && !entry.sptr) this.createObjectFromEntry(entry);
			if (!entry.vptr && !entry.sptr) entry.type = VEFTypes.INVALID;

			let ended = true;
			switch (entry.type) {
				case VEFTypes.BAM:
				case VEFTypes.VVC: {
					const orient =
						orientation === -1 ? entry.sptr.Orientation : clampToOrientation(orientation);
					ended = entry.sptr.updateDrawingState(orient);
					break;
				}
				case VEFTypes._2DA:
				case VEFTypes.VEF:
					ended = entry.vptr.updateDrawingState(orientation);
					break;
			}
			if (ended) return true;
			this.drawQueue.push(entry);
		}
		return false;
	}

	/** Draw (VEFObject.cpp:160–176). */
	draw(vp, tint, height, flags) {
		for (const entry of this.drawQueue) {
			switch (entry.type) {
				case VEFTypes.BAM:
				case VEFTypes.VVC:
					entry.sptr.draw(vp, tint, height, flags);
					break;
				case VEFTypes._2DA:
				case VEFTypes.VEF:
					entry.vptr.draw(vp, tint, height, flags);
					break;
			}
		}
	}

	/** Load2DA (VEFObject.cpp:178–208). */
	load2DA(resource) {
		this.init();
		const tab = this.gamedata?.loadTable?.(resource);
		if (!tab) return;
		this.SingleObject = false;
		this.ResName = resource;
		const GameTime = this.game.gameTime;
		let rows = tab.getRowCount();
		while (rows--) {
			const offset = new Point(tab.queryFieldSigned(rows, 0), tab.queryFieldSigned(rows, 1));
			const delay = tab.queryFieldSigned(rows, 3);
			const duration = tab.queryFieldSigned(rows, 4);
			const subResource = tab.queryField(rows, 2);
			this.addEntry(subResource, delay, duration, offset, VEFTypes.VVC, GameTime);
		}
	}

	/** ReadEntry (VEFObject.cpp:204–227). */
	readEntry(stream) {
		const start = stream.readDword();
		stream.readDword(); // unknown field
		let length = stream.readDword();
		const type = stream.readDword();
		const resource = stream.readResRef();
		const continuous = stream.readDword();
		stream.seek(49 * 4, GEM_CURRENT_POS); // skip empty fields
		if (continuous) length = 0xffffffff; // ieDword(-1)
		this.addEntry(resource, start, length, new Point(0, 0), type, this.game.gameTime);
	}

	/** LoadVEF (VEFObject.cpp:229–259). */
	loadVEF(stream) {
		this.init();
		if (!stream) return;
		const sig = stream.read(8);
		// Port deviation (rule 25; VEFSIG-1): VEFObject.cpp:241 wants "VEF V1.0", but the only two
		// files BG2:EE ships (SPCOMEX, FDAWNX) leave the version zero, so neither effect ever played.
		// Their header and entries are the documented ones (IESDP vef_v1.htm).
		if (!["VEF V1.0", "VEF \0\0\0\0"].includes(String.fromCharCode(...sig))) {
			Log(LogLevel.ERROR, "VEFObject", "Not a valid VEF File: {}", this.ResName); // VEFObject.cpp:242
			return;
		}
		this.SingleObject = false;
		const offset1 = stream.readDword();
		const count1 = stream.readDword();
		const offset2 = stream.readDword();
		const count2 = stream.readDword();
		stream.seek(offset1, GEM_STREAM_START);
		for (let i = 0; i < count1; i++) this.readEntry(stream);
		stream.seek(offset2, GEM_STREAM_START);
		for (let i = 0; i < count2; i++) this.readEntry(stream);
	}

	/** GetSingleObjectUptr (VEFObject.cpp:263–275) — moves the sptr out. */
	getSingleObjectUptr() {
		if (this.SingleObject && this.entries.length > 0) {
			const entry = this.entries[0];
			if (entry.type === VEFTypes.VVC || entry.type === VEFTypes.BAM) {
				const sca = entry.sptr;
				entry.sptr = null;
				return sca;
			}
		}
		return null;
	}

	/** GetSingleObject (VEFObject.cpp:277–287). */
	getSingleObject() {
		if (!this.SingleObject || this.entries.length === 0) return null;
		const entry = this.entries[0];
		if (entry.type === VEFTypes.VVC || entry.type === VEFTypes.BAM) return entry.sptr;
		return null;
	}
}
