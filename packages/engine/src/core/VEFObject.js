// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/VEFObject.cpp core/VEFObject.h
// Purpose: VEFObject implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { clampToOrientation } from "@gemrb-js/formats/core/Orientation.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { GEM_CURRENT_POS, GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";

/** VEFTypes (VEFObject.h:18–23). */
export const VEFTypes = Object.freeze({
	INVALID: -1,
	BAM: 0,
	VVC: 1,
	VEF: 2,
	_2DA: 3,
});

/** The component types a VEF file stores (IESDP vef_v1.htm, offset 0x0c). They are not VEFTypes:
 * VEFObject.cpp:226 casts the number straight across, which turns a sound into a BAM. */
const FILE_SOUND = 0;

/** SFXChannel::Hits — the channel ScriptedAnimation::UpdateSound plays an effect's sounds on. */
const SFX_CHANNEL_HITS = 18; // AudioSettings.h:14–35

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
		// Port addition (VEFPLAY-1): the parts of a VEF file.
		this.component = false; // read from a file, so placed at the effect's own position
		this.playOnce = false; // "ticks until loop" is 0: play to the end, then stop
		this.sound = false; // a sound, not a picture
		this.done = false; // this part has ended; the effect ends with its last part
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
		// Port deviation (rule 25; VEFPLAY-1): upstream never places the parts of a composite, so
		// they would all play at the map's corner.
		if (entry.component && entry.sptr) {
			entry.sptr.setPos(new Point(this.Pos.x + entry.offset.x, this.Pos.y + entry.offset.y));
			if (entry.playOnce) entry.sptr.playOnce();
		}
		if (entry.component && entry.vptr) entry.vptr.Pos = new Point(this.Pos.x, this.Pos.y);
	}

	/** Play a sound part once, where the effect is (VEFPLAY-1). */
	#playSound(entry) {
		const audio = this.services.audio;
		if (!audio?.settings?.configPresetByChannel || !audio.playback?.play) {
			Log(
				LogLevel.WARNING,
				"VEFObject",
				`${this.ResName}: no audio service, sound ${entry.resourceName} is not played`,
			);
			return;
		}
		const config = audio.settings.configPresetByChannel(SFX_CHANNEL_HITS, this.Pos);
		config.loop = false;
		audio.playback.play(entry.resourceName, config);
	}

	/**
	 * Port deviation (rule 25; VEFPLAY-1) — a VEF file's parts, each on its own schedule. Upstream
	 * ends the whole effect with the first part that ends or cannot be created (VEFObject.cpp:153),
	 * and False Dawn's second part is a sound.
	 */
	#updateComponents(orientation) {
		const now = this.game.gameTime;
		for (const entry of this.entries) {
			if (entry.done || entry.start > now) continue;
			if (entry.length < now) {
				entry.done = true;
				continue;
			}
			if (entry.sound) {
				this.#playSound(entry);
				entry.done = true;
				continue;
			}
			if (!entry.vptr && !entry.sptr) this.createObjectFromEntry(entry);
			const part = entry.vptr ?? entry.sptr;
			if (!part) {
				Log(
					LogLevel.WARNING,
					"VEFObject",
					`${this.ResName}: component ${entry.resourceName} could not be loaded`,
				);
				entry.done = true;
				continue;
			}
			const facing = orientation === -1 && entry.sptr ? entry.sptr.Orientation : orientation;
			entry.done = part.updateDrawingState(facing);
			if (!entry.done) this.drawQueue.push(entry);
		}
		return this.entries.every((entry) => entry.done);
	}

	/** The area the drawn parts cover — what the map's wall cover test asks of an effect. Port
	 * addition: Map.cpp:1093 passes a composite's missing single object, a null pointer. */
	drawingRegion() {
		const region = new Region(this.Pos.x, this.Pos.y, 0, 0);
		for (const entry of this.drawQueue) {
			region.expandToRegion((entry.sptr ?? entry.vptr).drawingRegion());
		}
		return region;
	}

	/** UpdateDrawingState (VEFObject.cpp:122–158). */
	updateDrawingState(orientation) {
		this.drawQueue = [];
		if (this.entries.some((entry) => entry.component)) return this.#updateComponents(orientation);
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
		const playOnce = !continuous && length === 0;
		if (continuous || playOnce) length = 0xffffffff; // ieDword(-1)
		this.addEntry(resource, start, length, new Point(0, 0), type, this.game.gameTime);
		const entry = this.entries.at(-1);
		entry.component = true;
		entry.playOnce = playOnce;
		entry.sound = type === FILE_SOUND;
	}

	/** LoadVEF (VEFObject.cpp:229–259). */
	loadVEF(stream) {
		this.init();
		if (!stream) return;
		const sig = stream.read(8);
		// Port deviation (rule 25; VEFSIG-1): VEFObject.cpp:241 wants "VEF V1.0", but the only two
		// files BG2:EE ships (SPCOMEX, FDAWNX) leave the version zero.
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

	/** GetSingleObjectUptr (legacy cf82209b, VEFObject.cpp lines 263–275) — moves the sptr out. */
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

	/** GetSingleObject (VEFObject.cpp:263–273). */
	getSingleObject() {
		if (!this.SingleObject || this.entries.length === 0) return null;
		const entry = this.entries[0];
		if (entry.type === VEFTypes.VVC || entry.type === VEFTypes.BAM) return entry.sptr;
		return null;
	}
}
