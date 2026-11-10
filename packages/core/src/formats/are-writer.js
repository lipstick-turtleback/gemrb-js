// ARE V1.0 writer — the mirror of parseAre/parseAreEntities. Round-tripping
// decoded entities byte-for-byte is what lets the savegame exporter (phase
// 9) re-emit ARE files and what makes the entity decoder testable against a
// synthetic fixture. Only V1.0/BG2 is supported; original layout quirks
// (garbage fields, max-corner bboxes, dword enums) are re-encoded exactly.
//
// Unused-by-decode fields (variable types, note ids, tile objects, explored
// bitmap, traps) are emitted as zeros with zero counts; a later phase that
// decodes them will extend this writer in lockstep with the reader so
// decode(encode(x)) == x keeps holding. Doors (0xC8 records) landed in
// lockstep with their reader (round 69).
// SPDX-License-Identifier: GPL-2.0-or-later

import { BinaryFormatError } from "../binary/errors.js";
import { ByteWriter, writeFixed as fixed } from "../binary/writer.js";
import { MAX_RESCOUNT } from "./are.js";

const ARE_V1_0 = "AREAV1.0";

/** Max-corner bbox → the stored (x, y, maxX, maxY) region form. */
const region = (w, bbox) => {
	w.i16(bbox.x)
		.i16(bbox.y)
		.i16(bbox.x + bbox.w)
		.i16(bbox.y + bbox.h);
};

/**
 * Serialize a minimal but legal V1.0 ARE (zero explored/doors/tiles/traps).
 *
 * @param {object} input
 * @param {string} [input.name] logical resource name
 * @param {string} input.wedResRef
 * @param {number} [input.areaFlags]
 * @param {number} [input.areaType] MapEnv bitmask
 * @param {number} [input.rainProbability]
 * @param {number} [input.snowProbability]
 * @param {number} [input.fogProbability]
 * @param {number} [input.lightningProbability]
 * @param {string} [input.scriptName]
 * @param {string} [input.dream1]
 * @param {string} [input.dream2]
 * @param {object} input.entities sections as produced by parseAreEntities
 * @returns {Uint8Array}
 */
export function serializeAre(input) {
	const e = input.entities;
	for (const [k, arr] of Object.entries({
		actors: e.actors,
		infoPoints: e.infoPoints,
		spawns: e.spawns,
		entrances: e.entrances,
		containers: e.containers,
		doors: e.doors,
		items: e.items,
		animations: e.animations,
		ambients: e.ambients,
		notes: e.notes,
		variables: e.variables,
	})) {
		if (!Array.isArray(arr)) throw new BinaryFormatError(`entities.${k} missing`);
	}
	if (e.vertices.some((v) => !Number.isInteger(v.x) || !Number.isInteger(v.y))) {
		throw new BinaryFormatError("vertex pool must be integer points");
	}

	// Layout: header (0x11c, incl. 56 B reserved tail), then sections in
	// order; section offsets computed here and patched into the header after.
	const HEADER = 0x11c; // 0xe4 offset table + 56 reserved = observed actorStubOffset
	const off = {};
	let p = HEADER;
	const place = (size) => {
		const at = p;
		p += size;
		return at;
	};
	off.actor = place(e.actors.length * 272);
	off.infoPoint = place(e.infoPoints.length * 0xc4);
	off.spawn = place(e.spawns.length * 0xc8);
	off.entrance = place(e.entrances.length * 104);
	off.container = place(e.containers.length * 0xc0);
	off.item = place(e.items.length * 20);
	off.vertex = place(e.vertices.length * 4);
	off.ambient = place(e.ambients.length * 212);
	off.variable = place(e.variables.length * 44);
	off.explored = p; // empty bitmap
	off.doors = place(e.doors.length * 0xc8);
	off.anim = place(e.animations.length * 76);
	off.tiles = p;
	off.song = place(e.songs ? 80 : 0);
	off.rest = place(e.restHeader ? 196 : 0);
	off.note = place(e.notes.length * 52);
	off.trap = p;

	const w = new ByteWriter();
	w.bytes(new TextEncoder().encode(ARE_V1_0));
	fixed(w, input.wedResRef ?? "", 8);
	w.u32(input.lastSave ?? 0);
	w.u32(input.areaFlags ?? 0);
	w.pad(0x48 - w.size); // BG1 link fields: zeros
	w.u16(input.areaType ?? 0);
	w.u16(input.rainProbability ?? 0);
	w.u16(input.snowProbability ?? 0);
	w.u16(input.fogProbability ?? 0);
	w.u16(input.lightningProbability ?? 0);
	w.u16(0); // wind speed
	if (w.size !== 0x54) throw new Error(`header cursor drift at ${w.size}`);
	w.u32(off.actor).u16(e.actors.length);
	w.u16(e.infoPoints.length).u32(off.infoPoint);
	w.u32(off.spawn).u32(e.spawns.length);
	w.u32(off.entrance).u32(e.entrances.length);
	w.u32(off.container).u16(e.containers.length);
	w.u16(e.items.length).u32(off.item);
	w.u32(off.vertex).u16(e.vertices.length);
	w.u16(e.ambients.length).u32(off.ambient);
	w.u32(off.variable).u32(e.variables.length);
	w.u32(0); // unused TiledObjectFlagCount/Offset (reader consumes one dword)
	fixed(w, input.scriptName ?? "", 8);
	w.u32(0).u32(off.explored); // explored size 0
	w.u32(e.doors.length).u32(off.doors); // doors
	w.u32(e.animations.length).u32(off.anim);
	w.u32(0).u32(off.tiles); // tiles (count 0, offset kept for tidiness)
	w.u32(e.songs ? off.song : 0).u32(e.restHeader ? off.rest : 0);
	w.u32(off.note).u32(e.notes.length);
	w.u32(off.trap).u32(0);
	fixed(w, input.dream1 ?? "", 8);
	fixed(w, input.dream2 ?? "", 8);
	w.pad(HEADER - w.size); // 56 B reserved tail → sections start at HEADER
	if (w.size !== HEADER) throw new Error(`header is ${w.size}, expected ${HEADER}`);
	/** @param {string} name @param {number} expected */
	const at = (name, expected) => {
		if (w.size !== expected) {
			throw new Error(`section ${name}: writer at ${w.size}, layout says ${expected}`);
		}
	};

	at("actors", off.actor);
	for (const a of e.actors) {
		fixed(w, a.name, 32);
		w.i16(a.pos.x).i16(a.pos.y).i16(a.destination.x).i16(a.destination.y);
		w.u32(a.flags).u16(a.spawned);
		w.u8(a.maybeStar ? a.maybeStar.charCodeAt(0) : 0);
		// "actor animation" dword (AREImporter.cpp:1041): GemRB ignores it
		// ("unused", AREImporter.cpp:1066), but the parser keeps it, so the
		// writer must echo it for exact round-trips.
		w.u8(a.difficultyMargin ?? 0).u32(a.animationID ?? 0);
		w.u32(a.orientation).u32(a.removalTime).u16(a.maxDistance).pad(2);
		w.u32(a.schedule).u32(a.talkCount);
		w.resRef(a.dialog);
		for (const slot of ["override", "general", "class", "race", "default", "specifics"]) {
			w.resRef(a.scripts[slot] ?? "");
		}
		w.resRef(a.creResRef).u32(a.creOffset).u32(a.creSize);
		fixed(w, a.altName ?? "", 32);
		w.pad(96);
	}
	at("infoPoints", off.infoPoint);
	for (const ip of e.infoPoints) {
		fixed(w, ip.name, 32);
		w.u16(ip.type);
		region(w, ip.bbox);
		w.u16(ip.vertexCount)
			.u32(ip.firstVertex)
			.u32(ip.triggerValue ?? 0);
		w.u32(ip.cursor ?? 0);
		w.resRef(ip.destination ?? "");
		fixed(w, ip.entrance ?? "", 32); // EntranceName is varchar32
		w.u32(ip.flags ?? 0).u32(ip.overheadText ?? 0);
		w.u16(ip.trapDetectionDifficulty ?? 0).u16(ip.trapRemovalDifficulty ?? 0);
		w.u16(ip.trapped ?? 0).u16(ip.trapDetected ?? 0);
		w.i16(ip.infoLaunchPoint?.x ?? 0).i16(ip.infoLaunchPoint?.y ?? 0);
		w.resRef(ip.keyResRef ?? "").resRef(ip.script ?? "");
		w.i16(ip.usePoint?.x ?? 0).i16(ip.usePoint?.y ?? 0);
		w.pad(60); // 0xc4 stride tail, unread by the decoder
	}
	at("spawns", off.spawn);
	for (const s of e.spawns) {
		fixed(w, s.name, 32);
		w.i16(s.pos.x).i16(s.pos.y);
		for (let i = 0; i < MAX_RESCOUNT; i++) w.resRef(s.creatures[i] ?? "");
		w.u16(s.creatures.length).u16(s.difficulty ?? 0);
		w.u16(s.frequency ?? 1).u16(s.method ?? 0);
		w.u32(s.spawnDuration ?? 0);
		w.u16(s.randomWalkDistance ?? 0).u16(s.otherWalkDistance ?? 0);
		w.u16(s.maximum ?? 0).u16(s.enabled ?? 0);
		w.u32(s.appearance ?? 0)
			.u16(s.dayChance ?? 0)
			.u16(s.nightChance ?? 0);
		w.pad(56);
	}
	at("entrances", off.entrance);
	for (const en of e.entrances) {
		fixed(w, en.name, 32);
		w.i16(en.pos.x)
			.i16(en.pos.y)
			.u16(en.face ?? 0);
		const g = en.ignoredGarbage ?? new Uint8Array(66);
		if (g.length !== 66) throw new BinaryFormatError("entrance garbage must be 66 B");
		w.bytes(g);
	}
	at("containers", off.container);
	for (const c of e.containers) {
		fixed(w, c.name, 32);
		w.i16(c.pos.x).i16(c.pos.y);
		w.u16(c.type).u16(c.lockDifficulty ?? 0);
		w.u32(c.flags ?? 0);
		w.u16(c.trapDetectionDifficulty ?? 0).u16(c.trapRemovalDifficulty ?? 0);
		w.u16(c.trapped ?? 0).u16(c.trapDetected ?? 0);
		w.i16(c.launchPos?.x ?? 0).i16(c.launchPos?.y ?? 0);
		region(w, c.bbox);
		w.u32(c.itemIndex ?? 0).u32(c.itemCount ?? 0);
		w.resRef(c.script ?? "");
		w.u32(c.firstIndex ?? 0)
			.u16(c.vertexCount ?? 0)
			.u16(c.triggerRange ?? 0);
		w.pad(32); // owner name: unused
		w.resRef(c.keyResRef ?? "");
		w.pad(4); // break difficulty: unused
		w.u32(c.openFailureText ?? 0);
		w.pad(56);
	}
	at("items", off.item);
	for (const it of e.items) {
		w.resRef(it.resref);
		w.u16(it.expired ?? 0);
		for (const u of it.usages ?? [0, 0, 0]) w.u16(u);
		w.u32(it.flags ?? 0);
	}
	at("vertices", off.vertex);
	for (const v of e.vertices) w.i16(v.x).i16(v.y);
	at("ambients", off.ambient);
	for (const a of e.ambients) {
		fixed(w, a.name, 32);
		w.i16(a.origin.x)
			.i16(a.origin.y)
			.u16(a.radius ?? 0)
			.pad(2);
		w.u32(a.pitchVariance ?? 0)
			.u16(a.gainVariance ?? 0)
			.u16(a.gain ?? 0);
		for (let i = 0; i < MAX_RESCOUNT; i++) w.resRef(a.sounds[i] ?? "");
		w.u16(Math.min(a.sounds.length, MAX_RESCOUNT)).pad(2);
		w.u32(Math.round((a.interval ?? 0) / 1000));
		w.u32(Math.round((a.intervalVariance ?? 0) / 1000));
		w.u32(a.appearance ?? 0).u32(a.flags ?? 0);
		w.pad(64);
	}
	at("variables", off.variable);
	for (const v of e.variables) {
		fixed(w, v.name, 32);
		w.pad(8); // type + resreftype
		w.u32(v.value ?? 0);
	}
	at("doors", off.doors);
	for (const d of e.doors) {
		// 0xC8 record, the exact mirror of GetDoor (AREImporter.cpp:802–993).
		fixed(w, d.longName ?? "", 32); // ieVariable longName
		w.resRef(d.shortName ?? "").u32(d.flags ?? 0);
		w.u32(d.openFirstVertex ?? 0)
			.u16(d.openVerticesCount ?? 0)
			.u16(d.closedVerticesCount ?? 0)
			.u32(d.closedFirstVertex ?? 0);
		region(w, d.openedBBox ?? { x: 0, y: 0, w: 0, h: 0 });
		region(w, d.closedBBox ?? { x: 0, y: 0, w: 0, h: 0 });
		w.u32(d.openFirstImpeded ?? 0)
			.u16(d.openImpededCount ?? 0)
			.u16(d.closedImpededCount ?? 0)
			.u32(d.closedFirstImpeded ?? 0);
		w.u16(d.hp ?? 0).u16(d.ac ?? 0);
		w.resRef(d.openSound ?? "").resRef(d.closeSound ?? "");
		w.u32(d.cursor ?? 0);
		w.u16(d.trapDetectionDifficulty ?? 0)
			.u16(d.trapRemovalDifficulty ?? 0)
			.u16(d.trapped ?? 0)
			.u16(d.trapDetected ?? 0);
		w.i16(d.trapLaunch?.x ?? 0).i16(d.trapLaunch?.y ?? 0);
		w.resRef(d.keyResRef ?? "").resRef(d.script ?? "");
		w.u32(d.discoveryDifficulty ?? 0).u32(d.lockDifficulty ?? 0);
		w.i16(d.toOpen?.[0]?.x ?? 0)
			.i16(d.toOpen?.[0]?.y ?? 0)
			.i16(d.toOpen?.[1]?.x ?? 0)
			.i16(d.toOpen?.[1]?.y ?? 0);
		w.u32(d.openFailureText ?? 0);
		fixed(w, d.linkedInfo ?? "", 24); // linkedInfo (automap 24 B variant)
		w.u32(d.nameStrRef ?? 0);
		w.resRef(d.dialog ?? "");
		w.pad(8); // AUTOMAP_INI tail seek
	}
	at("animations", off.anim);
	for (const an of e.animations) {
		fixed(w, an.name, 32);
		w.i16(an.pos.x).i16(an.pos.y);
		w.u32(an.appearance ?? 0);
		w.resRef(an.bamResRef);
		w.u16(an.sequence ?? 0)
			.u16(an.frame ?? 0)
			.u32(an.flags ?? 0);
		w.i16(an.height ?? 0)
			.u16(an.transparency ?? 0)
			.u16(an.startFrameRange ?? 0);
		w.u8(an.startChance ?? 0).u8(an.skipCycle ?? 0);
		w.resRef(an.paletteRef ?? "").u32(an.unknown48 ?? 0);
	}
	at("songs", off.song);
	if (e.songs) {
		for (let i = 0; i < MAX_RESCOUNT; i++) w.u32(e.songs.songList[i] ?? 0xffffffff);
		for (const amb of [e.songs.dayAmbients, e.songs.nightAmbients]) {
			w.resRef(amb.ambient1 ?? "")
				.resRef(amb.ambient2 ?? "")
				.u32(amb.volume ?? 0);
		}
	}
	at("restHeader", off.rest);
	if (e.restHeader) {
		for (let i = 0; i < MAX_RESCOUNT; i++) w.u32(e.restHeader.strrefs[i] ?? 0xffffffff);
		for (let i = 0; i < MAX_RESCOUNT; i++) w.resRef(e.restHeader.creatureRefs[i] ?? "");
		w.u16(e.restHeader.creatureNum ?? 0).u16(e.restHeader.difficulty ?? 0);
		w.u32(e.restHeader.duration ?? 0);
		w.u16(e.restHeader.randomWalkDistance ?? 0).u16(e.restHeader.followDistance ?? 0);
		w.u16(e.restHeader.maximum ?? 0).u16(e.restHeader.enabled ?? 0);
		w.u16(e.restHeader.dayChance ?? 0).u16(e.restHeader.nightChance ?? 0);
		w.pad(56); // reserved
	}
	at("notes", off.note);
	for (const n of e.notes) {
		w.i16(n.point.x)
			.i16(n.point.y)
			.u32(n.strref ?? 0);
		w.u16(n.location ?? 0).u16(n.color ?? 0);
		w.pad(40);
	}
	return w.build();
}
