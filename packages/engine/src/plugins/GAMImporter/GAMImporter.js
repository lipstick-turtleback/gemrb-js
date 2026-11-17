// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/GAMImporter/GAMImporter.cpp plugins/GAMImporter/GAMImporter.h
// Purpose: GAMImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { clampToOrientation } from "../../core/Orientation.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";
import { ByteWriter, writeFixed } from "./../../core/Streams/ByteWriter.js";

/**
 * Apply a new-game GAM template to a fresh Game. GAMImporter.cpp:76–225,
 * 459–503. The caller resolves each CRE before calling: loading a saved party
 * needs the separate PCStats/embedded-CRE restore path and is deliberately
 * rejected here, not mistaken for a new game.
 */
export function importCampaignTemplate(game, gam, actors) {
	if (game.maps.length || game.pcs.length || game.npcs.length)
		throw new Error("Campaign template requires a fresh game");
	if (gam.party.length) throw new Error("Campaign template contains a saved party");
	game.gameTime = (gam.gameTimeSeconds * game.time.defaultTicksPerSec) >>> 0;
	game.whichFormation = gam.whichFormation;
	game.formations = [...gam.formations];
	game.partyGold = gam.partyGold;
	game.npcAreaViewed = gam.npcAreaViewed;
	game.weatherBits = gam.weatherBits;
	game.worldMapArea = gam.worldMapArea;
	game.currentLink = gam.currentLink;
	game.reputation = gam.reputation;
	game.lastMasterArea = gam.lastMasterArea;
	game.anotherArea = gam.lastMasterArea;
	game.controlStatus = gam.controlStatus;
	game.expansion = gam.expansion;
	game.realTime = gam.realTime;
	for (const [name, value] of gam.globals) game.locals.set(name, value);
	for (const entry of gam.journal) game.journal.appendLoadedEntry(entry);
	for (const [index, record] of gam.npcs.entries()) {
		const actor = actors[index];
		if (!actor) continue; // missing CRE is reported by the resource loader
		actor.creResRef = record.creResRef;
		actor.setPos(record.pos, true);
		actor.Destination.x = record.pos.x;
		actor.Destination.y = record.pos.y;
		actor.AreaName = record.area;
		actor.setOrientation(clampToOrientation(record.orientation), false);
		actor.TalkCount = record.talkCount;
		actor.Modal.State = record.modalState;
		actor.createStats(); // GAMImporter.cpp:500 PCStats; quick-slot restore remains pending.
		game.addNPC(actor);
	}
}

// --- Phase 2 (core-mirror-gemrb): GAM byte decode folded into this engine plugin ---
// Moved from @grb/core formats/gam.js (GemRB single-file importer location).
// Core primitives (BinaryReader/ByteWriter/errors) imported transitionally; transport
// conversion to core/Streams DataStream follows. Record shape unchanged.
// SPDX-License-Identifier: GPL-2.0-or-later

const HEADER_SIZE = 0xb4; // GAMImporter.cpp:568–599
const ACTOR_SIZE = 0x160; // GAMImporter.cpp:32–39
const ACTOR_NAME_OFFSET = 0xc0; // IESDP GAM V2.0, verified by GAMImporter.cpp:336–454
const ACTOR_STATS_OFFSET = 0xe4; // immediately after TalkCount
const GLOBAL_SIZE = 84; // GAMImporter.cpp:208–217
const JOURNAL_SIZE = 12; // GAMImporter.cpp:679–693
const LOCATION_SIZE = 12; // GAMImporter.cpp:707–723
const FAMILIAR_COUNT = 9;
const FAMILIAR_PADDING_SIZE = 324; // GAMImporter.cpp:1177–1182
const FAMILIAR_SIZE = FAMILIAR_COUNT * 8 + 4 + FAMILIAR_PADDING_SIZE;
const WINDOWS_1252_EXTENDED = new TextDecoder("windows-1252").decode(
	Uint8Array.from({ length: 32 }, (_, i) => 0x80 + i),
);

function checkVersion(version, name) {
	if (version !== "GAMEV2.0" && version !== "GAMEV2.1") {
		throw new UnsupportedFormatError(`Unsupported GAM version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
}

function bg2GamReader({ name, bytes }) {
	const reader = new BinaryReader(bytes, name);
	checkVersion(reader.readText(8), name);
	return reader;
}

const point = (r) => ({ x: r.readI16(), y: r.readI16() });
const writePoint = (w, p) => w.i16(p.x).i16(p.y);

function readTable(reader, offset, count, stride, label, decode) {
	if (count === 0) return [];
	if (offset < HEADER_SIZE) {
		throw new BinaryFormatError(`GAM ${label} starts inside the header`, {
			file: reader.label,
			offset,
		});
	}
	const table = reader.slice(offset, count * stride);
	const records = [];
	for (let i = 0; i < count; i++) records.push(decode(table.seek(i * stride)));
	return records;
}

function readActors(reader, offset, count) {
	return readTable(reader, offset, count, ACTOR_SIZE, "actor table", (table) => {
		// GAMImporter.cpp:336–348/454–496. ReadPoint uses signed words
		// (DataStream.cpp:76–82). Modal has a word-sized underlying type
		// (Actor.h:50). Keep the remaining PCStats data in its native layout.
		const selected = table.readU16();
		const partyOrder = table.readU16();
		const creOffset = table.readU32();
		const creSize = table.readU32();
		const creResRef = table.readResRef();
		const orientation = table.readU32();
		const area = table.readResRef();
		const pos = point(table);
		const viewPos = point(table);
		const modalState = table.readU16();
		const quickData = table.readBytes(ACTOR_NAME_OFFSET - 0x2a);
		const name = table.readFixed(32);
		const talkCount = table.readU32();
		const statistics = table.readBytes(ACTOR_SIZE - ACTOR_STATS_OFFSET);
		if (creOffset && (creOffset < HEADER_SIZE || !creSize)) {
			throw new BinaryFormatError("Invalid GAM embedded CRE", {
				file: reader.label,
				offset: creOffset,
			});
		}
		const embeddedCre = creOffset ? reader.seek(creOffset).readBytes(creSize) : null;
		return {
			selected,
			partyOrder,
			creResRef,
			orientation,
			area,
			pos,
			viewPos,
			modalState,
			quickData,
			name,
			talkCount,
			statistics,
			embeddedCre,
		};
	});
}

/** Read BG2's persisted game control flags (GAMImporter.cpp:131). */
export function parseGamControlStatus(source) {
	return bg2GamReader(source).seek(0x60).readU32();
}

/** Read the nonparty roster from a BG2 campaign template (GAMImporter.cpp:191–196). */
export function parseGamNpcRoster(source) {
	const reader = bg2GamReader(source).seek(0x30);
	return readActors(reader, reader.readU32(), reader.readU32()).map(
		({ creResRef, orientation, area, pos, talkCount, embeddedCre }) => ({
			creResRef,
			orientation,
			area,
			pos,
			talkCount,
			embeddedCre,
		}),
	);
}

/**
 * Parse classic BG2 SoA/ToB GAM records (GAMImporter.cpp:84–305).
 * Time in the file is expressed as whole game seconds and raw RealTime.
 * Opaque PCStats blocks and embedded CREs are views over the source bytes.
 * @param {{ name: string, bytes: Uint8Array }} source
 */
export function parseGam(source) {
	const reader = bg2GamReader(source);
	const gameTimeSeconds = reader.readU32();
	const whichFormation = reader.readU16();
	const formations = Array.from({ length: 5 }, () => reader.readU16());
	const partyGold = reader.readU32();
	const npcAreaViewed = reader.readU16();
	const weatherBits = reader.readU16();
	const pcOffset = reader.readU32();
	const pcCount = reader.readU32();
	reader.skip(8); // unused party inventory offset and count
	const npcOffset = reader.readU32();
	const npcCount = reader.readU32();
	const globalOffset = reader.readU32();
	const globalCount = reader.readU32();
	const worldMapArea = reader.readResRef();
	const currentLink = reader.readU32();
	const journalCount = reader.readU32();
	const journalOffset = reader.readU32();
	const reputation = reader.readU32();
	const lastMasterArea = reader.readResRef();
	const controlStatus = reader.readU32();
	const expansion = reader.readU32();
	const familiarOffset = reader.readU32();
	const savedOffset = reader.readU32();
	const savedCount = reader.readU32();
	const realTime = reader.readU32();
	const planeOffset = reader.readU32();
	const planeCount = reader.readU32();
	const headerPadding = reader.readBytes(52);
	const party = readActors(reader, pcOffset, pcCount);
	const npcs = readActors(reader, npcOffset, npcCount);
	const globals = new Map(
		readTable(reader, globalOffset, globalCount, GLOBAL_SIZE, "global table", (r) => {
			const name = r.readFixed(32);
			return /** @type {[string, number]} */ ([name, r.skip(8).readU32()]);
		}),
	);
	const journal = readTable(reader, journalOffset, journalCount, JOURNAL_SIZE, "journal", (r) => ({
		strRef: r.readU32(),
		gameTime: r.readU32(),
		chapter: r.readU8(),
		unknown09: r.readU8(),
		section: r.readU8(),
		group: r.readU8(),
	}));
	const [familiar] = readTable(
		reader,
		familiarOffset,
		familiarOffset ? 1 : 0,
		FAMILIAR_SIZE,
		"familiar table",
		(r) => ({
			resRefs: Array.from({ length: FAMILIAR_COUNT }, () => r.readResRef()),
			padding: r.skip(4).readBytes(FAMILIAR_PADDING_SIZE),
		}),
	);
	const readLocation = (r) => ({ area: r.readResRef(), pos: point(r) });
	return {
		version: reader.slice(0, 8).readText(8),
		gameTimeSeconds,
		whichFormation,
		formations,
		partyGold,
		npcAreaViewed,
		weatherBits,
		worldMapArea,
		currentLink,
		reputation,
		lastMasterArea,
		controlStatus,
		expansion,
		realTime,
		headerPadding,
		party,
		npcs,
		globals,
		journal,
		familiar: familiar ?? null,
		savedLocations: readTable(
			reader,
			savedOffset,
			savedCount,
			LOCATION_SIZE,
			"saved locations",
			readLocation,
		),
		planeLocations: readTable(
			reader,
			planeOffset,
			planeCount,
			LOCATION_SIZE,
			"plane locations",
			readLocation,
		),
	};
}

/** Encode fixed text as the same Windows-1252 bytes read by BinaryReader. */
function writeVariable(w, value) {
	let encoded = "";
	for (const char of value) {
		const index = WINDOWS_1252_EXTENDED.indexOf(char);
		if (index !== -1) {
			encoded += String.fromCharCode(0x80 + index);
		} else {
			const code = char.charCodeAt(0);
			if (code === 0 || code > 0xff || (code >= 0x80 && code <= 0x9f)) {
				throw new BinaryFormatError(`Character cannot be stored in a GAM name: ${char}`);
			}
			encoded += char;
		}
	}
	writeFixed(w, encoded, 32);
}

function writeOpaque(w, bytes, length) {
	if (bytes == null) w.pad(length);
	else if (bytes.length === length) w.bytes(bytes);
	else throw new BinaryFormatError(`Invalid GAM block length ${bytes.length}, expected ${length}`);
}

function actorSectionSize(actors) {
	return actors.reduce((size, actor) => size + ACTOR_SIZE + (actor.embeddedCre?.length ?? 0), 0);
}

/** @typedef {ReturnType<typeof readActors>[number]} GamActor */
/** @typedef {Partial<GamActor> & Pick<GamActor, "pos">} GamActorInput */

/** @param {ByteWriter} w @param {GamActorInput[]} actors @param {boolean} isParty */
function writeActors(w, actors, isParty) {
	// GAMImporter.cpp:1026–1080. Each table is followed by its embedded CREs.
	let creOffset = w.size + actors.length * ACTOR_SIZE;
	for (const [index, actor] of actors.entries()) {
		const creSize = actor.embeddedCre?.length ?? 0;
		w.u16(actor.selected ?? 0).u16(actor.partyOrder ?? (isParty ? index : 0xffff));
		w.u32(creSize ? creOffset : 0).u32(creSize);
		w.resRef(actor.creResRef ?? "")
			.u32(actor.orientation ?? 0)
			.resRef(actor.area ?? "");
		writePoint(w, actor.pos);
		writePoint(w, actor.viewPos ?? { x: 0, y: 0 });
		w.u16(actor.modalState ?? 0);
		if (actor.quickData) {
			writeOpaque(w, actor.quickData, ACTOR_NAME_OFFSET - 0x2a);
		} else {
			// IESDP GAM V2.0: empty quick weapon/item slots and headers are -1.
			w.pad(0x8c - 0x2a)
				.pad(16, 0xff)
				.pad(24)
				.pad(12, 0xff);
		}
		writeVariable(w, actor.name ?? "");
		w.u32(actor.talkCount ?? 0);
		writeOpaque(w, actor.statistics, ACTOR_SIZE - ACTOR_STATS_OFFSET);
		creOffset += creSize;
	}
	for (const actor of actors) {
		if (actor.embeddedCre) w.bytes(actor.embeddedCre);
	}
}

/**
 * Write a BG2 GAM envelope from campaign fields and already-encoded CREs.
 * This layer neither resolves external CREs nor reads live simulation state.
 * Offsets follow GAMImporter.cpp:568–677/765–850/1186–1249.
 * @param {Partial<Omit<ReturnType<typeof parseGam>, "party" | "npcs">> &
 * { party?: GamActorInput[], npcs?: GamActorInput[] }} game
 */
export function serializeGam(game) {
	const {
		version = "GAMEV2.0",
		party = [],
		npcs = [],
		globals = new Map(),
		journal = [],
		familiar = null,
		savedLocations = [],
		planeLocations = [],
	} = game;
	checkVersion(version);
	const pcOffset = HEADER_SIZE;
	const npcOffset = pcOffset + actorSectionSize(party);
	const globalOffset = npcOffset + actorSectionSize(npcs);
	const journalOffset = globalOffset + globals.size * GLOBAL_SIZE;
	const familiarOffset = journalOffset + journal.length * JOURNAL_SIZE;
	const savedOffset = familiarOffset + FAMILIAR_SIZE;
	const planeOffset = savedOffset + savedLocations.length * LOCATION_SIZE;

	const w = new ByteWriter();
	writeFixed(w, version, 8);
	w.u32(game.gameTimeSeconds ?? 0).u16(game.whichFormation ?? 0);
	for (let i = 0; i < 5; i++) w.u16(game.formations?.[i] ?? 0);
	w.u32(game.partyGold ?? 0)
		.u16(game.npcAreaViewed ?? 0)
		.u16(game.weatherBits ?? 0);
	w.u32(pcOffset).u32(party.length).pad(8);
	w.u32(npcOffset).u32(npcs.length).u32(globalOffset).u32(globals.size);
	w.resRef(game.worldMapArea ?? "").u32(game.currentLink ?? 0xffffffff);
	w.u32(journal.length).u32(journalOffset);
	w.u32(game.reputation ?? 0).resRef(game.lastMasterArea ?? "");
	w.u32(game.controlStatus ?? 0).u32(game.expansion ?? 0);
	w.u32(familiarOffset).u32(savedOffset).u32(savedLocations.length);
	w.u32(game.realTime ?? 0)
		.u32(planeLocations.length ? planeOffset : 0)
		.u32(planeLocations.length);
	writeOpaque(w, game.headerPadding, 52);

	writeActors(w, party, true);
	writeActors(w, npcs, false);
	for (const [name, value] of globals) {
		writeVariable(w, name.toUpperCase()); // GAMImporter.cpp:742–760
		w.pad(8).u32(value).pad(40);
	}
	for (const entry of journal) {
		w.u32(entry.strRef).u32(entry.gameTime);
		w.u8(entry.chapter)
			.u8(entry.unknown09 ?? 0)
			.u8(entry.section)
			.u8(entry.group);
	}
	for (let i = 0; i < FAMILIAR_COUNT; i++) w.resRef(familiar?.resRefs[i] ?? "");
	w.u32(savedOffset); // GAMImporter.cpp:1177, FamiliarsOffset2
	writeOpaque(w, familiar?.padding, FAMILIAR_PADDING_SIZE);
	for (const location of savedLocations) writePoint(w.resRef(location.area), location.pos);
	for (const location of planeLocations) writePoint(w.resRef(location.area), location.pos);
	return w.build();
}
