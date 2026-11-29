// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/GAMImporter/GAMImporter.cpp plugins/GAMImporter/GAMImporter.h
// Purpose: GAMImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { JP_SELECT } from "../../core/Game.js";
import { GFFlags } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { clampToOrientation } from "../../core/Orientation.js";
import { PCStatsStruct } from "../../core/Scriptable/PCStatStruct.js";
import { ByteWriter, writeFixed } from "./../../core/Streams/ByteWriter.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { GAMVersion } from "../../core/versions.js";
import { putActor as putCreature } from "../CREImporter/CREImporter.js";

/** Import (GAMImporter.cpp:28–64): the GAM signatures this BG2 importer accepts. */
const SIGNATURE_VERSION = new Map([
	["GAMEV0.0", GAMVersion.GemRB],
	["GAMEV1.0", GAMVersion.BG],
	["GAMEV2.0", GAMVersion.BG2],
	["GAMEV2.1", GAMVersion.TOB],
	["GAMEV2.2", GAMVersion.IWD2],
]);

/** PutHeader signature (GAMImporter.cpp:767–773): "GAMEV" + major.minor of the version. */
function signatureOf(version) {
	const minor = version === GAMVersion.PST || version === GAMVersion.BG ? 1 : version % 10;
	return `GAMEV${Math.trunc(version / 10)}.${minor}`;
}

// BinaryReader->MemoryStream adapters (faithful semantics): checkSignature reads at
// an absolute offset without moving the cursor; readText decodes windows-1252 with no
// NUL handling; slice is a zero-copy bounded window.
const __checkSig = (ms, offset, sig) => {
	if (offset < 0 || offset + sig.length > ms.size) return false;
	for (let i = 0; i < sig.length; i++) if (ms.data[offset + i] !== sig.charCodeAt(i)) return false;
	return true;
};
const __readText = (ms, n) => {
	const b = ms.read(n);
	return b === StreamError ? "" : new TextDecoder("windows-1252").decode(b);
};

/** Apply the header, rosters, globals and journal (GAMImporter.cpp:76–225,242–301). */
function importGame(game, gam, party, npcs, { saveAsOriginal = 1 } = {}) {
	if (game.maps.length || game.pcs.length || game.npcs.length)
		throw new Error("Campaign template requires a fresh game");
	for (const [index, record] of gam.npcs.entries()) {
		if (!npcs[index]) throw new Error(`Campaign creature ${record.creResRef} is missing`);
	}
	for (const [index, record] of gam.party.entries()) {
		if (!party[index]) throw new Error(`Party creature ${record.creResRef} is missing`);
	}
	// LoadGame (GAMImporter.cpp:70–80): saving in the original version needs the loaded one.
	if (saveAsOriginal) game.version = SIGNATURE_VERSION.get(gam.version) ?? game.version;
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
	if (gam.enhancedHeader) {
		const header = gam.enhancedHeader;
		// GAMImporter.cpp:146–155. Zero represents the default zoom.
		game.zoomLevel = header.zoomLevel || 100;
		game.randomEncounterArea = header.randomEncounterArea;
		game.currentWorldMap = header.currentWorldMap;
		game.currentCampaign = header.currentCampaign;
		game.FamiliarOwner = header.familiarOwner;
		game.randomEncounterEntry = header.randomEncounterEntry;
	}
	for (const [index, record] of gam.party.entries()) {
		const actor = party[index];
		restoreGamActor(actor, record);
		actor.setPersistent(record.partyOrder + 1);
		game.joinParty(actor, record.selected ? JP_SELECT : 0);
	}
	for (const [index, record] of gam.npcs.entries()) {
		const actor = npcs[index];
		restoreGamActor(actor, record);
		actor.Selected = record.selected ?? 0;
		game.addNPC(actor);
	}
	// GAMImporter.cpp:198–200: convert relative inventory expiry only after
	// the new game's clock and persistent actor roster have been restored.
	game.resolveItemExpiry();
	// GAMImporter.cpp:202–216: defaults are used only when the GAM has no globals.
	if (gam.globals.size === 0) {
		if (game.services.loadInitialValues) game.services.loadInitialValues("GLOBAL", game.locals);
		else
			Log(LogLevel.DEBUG, "GAMImporter", "Cannot load initial GLOBAL values: service unavailable");
	}
	for (const [name, value] of gam.globals) game.locals.set(name, value);
	// GAMImporter.cpp:234–239 — BG1/IWD2 rely on an unset chapter starting at -1;
	// PST's NO_NEW_VARIABLES feature suppresses creation. ieVarsMap stores ieDword.
	if (!game.svc().hasFeature(GFFlags.NO_NEW_VARIABLES)) game.locals.createIfNew("CHAPTER", -1);
	// GAMImporter.cpp:242–246 — loaded journal entries append verbatim after globals.
	for (const entry of gam.journal) game.journal.appendLoadedEntry(entry);
	// :262–279 — saves without a familiar section use familiar.2da, when present.
	if (gam.familiar) {
		for (const [index, ref] of gam.familiar.resRefs.entries()) game.setFamiliar(ref, index);
	} else {
		const table = game.services.gameData?.loadTable?.("familiar", true);
		if (table) {
			for (let i = 0; i < FAMILIAR_COUNT; i++) game.setFamiliar(table.queryField(i, 0), i);
		} else Log(LogLevel.DEBUG, "GAMImporter", "Cannot load familiar defaults: table unavailable");
	}
	// GAMImporter.cpp:290–301 — saved and planar locations follow the familiar data.
	const locations = (entries = []) => entries.map(({ area, pos }) => ({ area, ...pos }));
	game.savedpositions = locations(gam.savedLocations);
	game.planepositions = locations(gam.planeLocations);
}

/** The fresh-template entry point expects no saved party. */
export function importCampaignTemplate(game, gam, actors) {
	if (gam.party.length) throw new Error("Campaign template contains a saved party");
	importGame(game, gam, [], actors);
}

/** Resolve the area before ARE loading (GAMImporter.cpp:158–182). */
export function resolveSavedGameArea(gam, { loadTable, getDictionary }) {
	const version = SIGNATURE_VERSION.get(gam.version) ?? gam.version;
	if (version !== GAMVersion.PST) {
		const viewed = gam.party.find((record) => record.partyOrder === gam.npcAreaViewed);
		if (viewed) return String(viewed.area ?? "").toUpperCase();
	}
	const table = loadTable("STARTARE", true);
	if (!table) {
		Log(LogLevel.ERROR, "GAMImporter", "Cannot resolve saved area: STARTARE table is missing");
		throw new Error("Cannot resolve saved area: STARTARE table is missing");
	}
	// Only BG2's nine-row table indexes normal/tutorial/extension in triples.
	const playMode = table.getRowCount() === 9 ? Number(getDictionary("PlayMode", 0) ?? 0) : 0;
	return String(table.queryField(playMode * 3, 0) ?? "").toUpperCase();
}

export function importSavedGame(game, gam, party, npcs, currentArea) {
	importGame(game, gam, party, npcs);
	// GAMImporter.cpp:158–182: the saved area's party member overrides STARTARE.
	game.currentArea = currentArea;
	game.anotherArea = currentArea;
	game.npcAreaViewed = gam.npcAreaViewed;
}

const INVALID_STRREF = 0xffffffff;

/**
 * GetStoredFileSize + PutHeader/PutActor/PutVariables/PutJournals/PutFamiliars/
 * PutSavedLocations/PutPlaneLocations (GAMImporter.cpp:568–1249) for BG2 and ToB: the
 * live game as the record serializeGam lays out. Embedded CREs come from the actor
 * manager, CREImporter::PutActor unless the caller injects another.
 * @param {import("../../core/Game.js").Game} game
 * @param {{ putActor?: (actor: object) => Uint8Array, gameData?: object,
 *   querySlot?: Function, hasFeature?: Function, hasEEEffects?: boolean,
 *   scalePercent?: number, width?: number, height?: number }} services
 */
export function exportGame(game, services) {
	const { hasEEEffects = false, width = 640, height = 480 } = services;
	const putActor = services.putActor ?? ((actor) => putCreature(actor, services));
	const actorRecord = (ac) => {
		const stats = ac.PCStats ?? new PCStatsStruct();
		const quick = new ByteWriter();
		quick.u16(stats.Happiness);
		for (const interact of stats.Interact) quick.u32(interact);
		// quick weapons, spells and items (GAMImporter.cpp:893–944), the BG2 layout
		for (let i = 0; i < 4; i++) quick.u16(stats.QuickWeaponSlots[i]);
		for (let i = 0; i < 4; i++) quick.u16(stats.QuickWeaponHeaders[i]);
		for (let i = 0; i < 3; i++) quick.resRef(stats.QuickSpells[i] ?? "");
		for (let i = 0; i < 3; i++) quick.u16(stats.QuickItemSlots[i]);
		for (let i = 0; i < 3; i++) quick.u16(stats.QuickItemHeaders[i]);
		const data = new ByteWriter();
		data.u32(stats.BestKilledName);
		for (const key of [
			"BestKilledXP",
			"AwayTime",
			"JoinDate",
			"unknown10",
			"KillsChapterXP",
			"KillsChapterCount",
			"KillsTotalXP",
			"KillsTotalCount",
		])
			data.u32(stats[key]);
		for (const entries of [stats.FavouriteSpells, stats.FavouriteWeapons]) {
			for (const entry of entries) data.resRef((entry.first ?? "").toUpperCase());
			for (const entry of entries) data.u16(entry.second);
		}
		data.resRef((stats.SoundSet ?? "").toUpperCase());
		const longStrRef = (ac.LongStrRef ?? INVALID_STRREF) >>> 0;
		return {
			selected: ac.Selected ? 1 : 0,
			partyOrder: (ac.InParty - 1) & 0xffff,
			creResRef: ac.creResRef ?? "",
			orientation: ac.getOrientation(),
			area: (ac.AreaName ?? "").toUpperCase(),
			pos: { x: ac.Pos.x, y: ac.Pos.y },
			// not UseAsLibrary: better for higher resolutions (GAMImporter.cpp:879–886)
			viewPos: { x: ac.Pos.x - Math.trunc(width / 2), y: ac.Pos.y - Math.trunc(height / 2) },
			modalState: ac.Modal.State,
			quickData: quick.build(),
			// BG1/BG2 store the name only when the CRE has none (GAMImporter.cpp:959–968)
			name: longStrRef === INVALID_STRREF ? ac.getLongName() : "",
			talkCount: ac.TalkCount,
			statistics: data.build(),
			embeddedCre: putActor(ac),
		};
	};
	const party = Array.from({ length: game.getPartySize(false) }, (_, i) =>
		actorRecord(game.getPC(i, false)),
	);
	const npcs = Array.from({ length: game.getNPCCount() }, (_, i) => actorRecord(game.getNPC(i)));
	const globals = new Map();
	for (const key of game.locals.keys()) globals.set(key, game.locals.get(key));
	const journal = Array.from({ length: game.getJournalCount() }, (_, i) => {
		const j = game.getJournalEntry(i);
		return {
			strRef: j.strRef,
			gameTime: j.gameTime,
			chapter: j.chapter,
			unknown09: j.unknown09 ?? 0,
			section: j.section,
			group: j.group,
		};
	});
	const locations = (entries) => entries.map(({ area, x, y }) => ({ area, pos: { x, y } }));
	return {
		version: signatureOf(game.version),
		gameTimeSeconds: Math.trunc(game.gameTime / game.time.defaultTicksPerSec),
		whichFormation: game.whichFormation,
		formations: [...game.formations],
		partyGold: game.partyGold,
		npcAreaViewed: game.npcAreaViewed,
		weatherBits: game.weatherBits,
		worldMapArea: (game.worldMapArea ?? "").toUpperCase(),
		currentLink: game.currentLink,
		reputation: game.reputation,
		lastMasterArea: (game.lastMasterArea ?? "").toUpperCase(),
		controlStatus: game.controlStatus,
		expansion: game.expansion,
		realTime: game.realTime,
		...(hasEEEffects && {
			enhancedHeader: {
				zoomLevel: services.scalePercent ?? game.zoomLevel,
				randomEncounterArea: game.randomEncounterArea ?? "",
				currentWorldMap: game.currentWorldMap ?? "",
				currentCampaign: game.currentCampaign ?? "",
				familiarOwner: game.FamiliarOwner,
				randomEncounterEntry: game.randomEncounterEntry ?? "",
			},
		}),
		party,
		npcs,
		globals,
		journal,
		familiar: {
			resRefs: Array.from({ length: FAMILIAR_COUNT }, (_, i) => game.getFamiliar(i) ?? ""),
		},
		savedLocations: locations(game.savedpositions),
		planeLocations: locations(game.planepositions),
	};
}

/**
 * PutGame (GAMImporter.cpp:1186–1249). The BG2/ToB layouts are ported; other game
 * families (GemRB's own extended layout, PST, IWD, IWD2) are refused like a failed write.
 * @returns {number} 0 on success, -1 on failure
 */
export function putGame(stream, game, services) {
	if (!stream || !game) return -1;
	if (game.version !== GAMVersion.BG2 && game.version !== GAMVersion.TOB) return -1;
	const bytes = serializeGam(exportGame(game, services));
	return stream.write(bytes) === bytes.length ? 0 : -1;
}

/** GetActor (GAMImporter.cpp:459–504). The caller resolves the CRE first. */
function restoreGamActor(actor, record) {
	actor.creResRef = record.creResRef;
	if (record.embeddedCre && record.name) actor.setName(record.name, 0);
	actor.setPos(record.pos, true);
	actor.Destination.x = record.pos.x;
	actor.Destination.y = record.pos.y;
	actor.AreaName = record.area;
	actor.setOrientation(clampToOrientation(record.orientation), false);
	actor.TalkCount = record.talkCount;
	actor.Modal.State = record.modalState;
	actor.setModalSpell(record.modalState, "");
	actor.reinitQuickSlots(); // GetActor reinitializes CRE quick slots before installing GAM PCStats.
	actor.PCStats = readPCStats(record);
}

/** GetActor and GetPCStats (GAMImporter.cpp:352–356,423–452,509–532). */
function readPCStats(record) {
	const stats = new PCStatsStruct();
	if (record.quickData) {
		const quick = new MemoryStream("GAM quick slots", record.quickData);
		stats.Happiness = quick.readWordSigned();
		for (let i = 0; i < stats.Interact.length; i++) stats.Interact[i] = quick.readDword();
		const readSlots = (slots, headers, count, what) => {
			for (let i = 0; i < count; i++) slots[i] = quick.readWord();
			for (let i = 0; i < count; i++) {
				const header = quick.readWord();
				// SanityCheck (:309–318): an absent slot keeps 0xffff; a 0xffff
				// header under a present slot is invalid and ERROR-logs (:316).
				if (slots[i] !== 0xffff && header === 0xffff) {
					Log(LogLevel.ERROR, "GAMImporter", "Invalid Slot Enabler caught: {}!", what);
					headers[i] = 0;
				} else {
					headers[i] = slots[i] === 0xffff ? 0xffff : header;
				}
			}
		};
		readSlots(stats.QuickWeaponSlots, stats.QuickWeaponHeaders, 4, "weapon");
		for (let i = 0; i < 3; i++) stats.QuickSpells[i] = quick.readResRef();
		readSlots(stats.QuickItemSlots, stats.QuickItemHeaders, 3, "item");
	}
	if (record.statistics) {
		const data = new MemoryStream("GAM actor statistics", record.statistics);
		stats.BestKilledName = data.readStrRef();
		for (const key of [
			"BestKilledXP",
			"AwayTime",
			"JoinDate",
			"unknown10",
			"KillsChapterXP",
			"KillsChapterCount",
			"KillsTotalXP",
			"KillsTotalCount",
		])
			stats[key] = data.readDword();
		for (const entries of [stats.FavouriteSpells, stats.FavouriteWeapons]) {
			for (const entry of entries) entry.first = data.readResRef();
			for (const entry of entries) entry.second = data.readWord();
		}
		stats.SoundSet = data.readResRef();
	}
	return stats;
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
	const reader = new MemoryStream(name, bytes);
	const verBytes = reader.read(8);
	if (verBytes === StreamError) throw new BinaryFormatError("GAM header truncated", { file: name });
	checkVersion(new TextDecoder("windows-1252").decode(verBytes), name);
	return reader;
}

const point = (r) => ({ x: r.readWordSigned(), y: r.readWordSigned() });
const writePoint = (w, p) => w.i16(p.x).i16(p.y);

function readTable(reader, offset, count, stride, label, decode) {
	if (count === 0) return [];
	if (offset < HEADER_SIZE) {
		throw new BinaryFormatError(`GAM ${label} starts inside the header`, {
			file: reader.filename,
			offset,
		});
	}
	if (offset + count * stride > reader.size) {
		throw new BinaryFormatError(`GAM ${label} exceeds file size`, {
			file: reader.filename,
			offset,
		});
	}
	const table = new MemoryStream(
		reader.filename,
		reader.data.subarray(offset, offset + count * stride),
	);
	const records = [];
	for (let i = 0; i < count; i++) {
		table.seek(i * stride, GEM_STREAM_START);
		records.push(decode(table));
	}
	return records;
}

function readActors(reader, offset, count, encoding = "windows-1252") {
	const nameDecoder = new TextDecoder(encoding);
	return readTable(reader, offset, count, ACTOR_SIZE, "actor table", (table) => {
		// GAMImporter.cpp:336–348/454–496. ReadPoint uses signed words
		// (DataStream.cpp:76–82). Modal has a word-sized underlying type
		// (Actor.h:50). Keep the remaining PCStats data in its native layout.
		const selected = table.readWord();
		const partyOrder = table.readWord();
		const creOffset = table.readDword();
		const creSize = table.readDword();
		const creResRef = table.readResRef();
		const orientation = table.readDword();
		const area = table.readResRef();
		const pos = point(table);
		const viewPos = point(table);
		const modalState = table.readWord();
		const quickData = table.read(ACTOR_NAME_OFFSET - 0x2a);
		// GetActor uses StringFromTLK for the saved display name (:470–472).
		const nameBytes = table.read(32);
		const nul = nameBytes.indexOf(0);
		const name = nameDecoder.decode(nul < 0 ? nameBytes : nameBytes.subarray(0, nul)).trimEnd();
		const talkCount = table.readDword();
		const statistics = table.read(ACTOR_SIZE - ACTOR_STATS_OFFSET);
		if (creOffset && (creOffset < HEADER_SIZE || !creSize)) {
			throw new BinaryFormatError("Invalid GAM embedded CRE", {
				file: reader.filename,
				offset: creOffset,
			});
		}
		let embeddedCre = null;
		if (creOffset) {
			if (creOffset + creSize > reader.size) {
				throw new BinaryFormatError("GAM embedded CRE exceeds file size", {
					file: reader.filename,
					offset: creOffset,
				});
			}
			reader.seek(creOffset, GEM_STREAM_START);
			embeddedCre = reader.read(creSize);
		}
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
	const r = bg2GamReader(source);
	r.seek(0x60, GEM_STREAM_START);
	return r.readDword();
}

/** Read the nonparty roster from a BG2 campaign template (GAMImporter.cpp:191–196). */
export function parseGamNpcRoster(source) {
	const reader = bg2GamReader(source);
	reader.seek(0x30, GEM_STREAM_START);
	return readActors(reader, reader.readDword(), reader.readDword()).map(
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
 * @param {{ encoding?: string, enhancedEdition?: boolean }} [options]
 */
export function parseGam(source, { encoding = "windows-1252", enhancedEdition = false } = {}) {
	const reader = bg2GamReader(source);
	const gameTimeSeconds = reader.readDword();
	const whichFormation = reader.readWord();
	const formations = Array.from({ length: 5 }, () => reader.readWord());
	const partyGold = reader.readDword();
	const npcAreaViewed = reader.readWord();
	const weatherBits = reader.readWord();
	const pcOffset = reader.readDword();
	const pcCount = reader.readDword();
	reader.seek(reader.Pos + 8, GEM_STREAM_START); // unused party inventory offset and count
	const npcOffset = reader.readDword();
	const npcCount = reader.readDword();
	const globalOffset = reader.readDword();
	const globalCount = reader.readDword();
	const worldMapArea = reader.readResRef();
	const currentLink = reader.readDword();
	const journalCount = reader.readDword();
	const journalOffset = reader.readDword();
	const reputation = reader.readDword();
	const lastMasterArea = reader.readResRef();
	const controlStatus = reader.readDword();
	const expansion = reader.readDword();
	const familiarOffset = reader.readDword();
	const savedOffset = reader.readDword();
	const savedCount = reader.readDword();
	const realTime = reader.readDword();
	const planeOffset = reader.readDword();
	const planeCount = reader.readDword();
	const headerPadding = reader.read(52);
	if (headerPadding === StreamError)
		throw new BinaryFormatError("GAM header truncated", { file: reader.filename });
	// Classic and EE saves share the V2.x signature. Only the EE feature
	// interprets the last 52 bytes (GAMImporter.cpp:146–155).
	let enhancedHeader;
	if (enhancedEdition) {
		const extra = new MemoryStream(reader.filename, headerPadding);
		enhancedHeader = {
			zoomLevel: extra.readDword(),
			randomEncounterArea: extra.readResRef(),
			currentWorldMap: extra.readResRef(),
			currentCampaign: extra.readResRef(),
			familiarOwner: extra.readDword(),
			randomEncounterEntry: extra.readRTrimString(20),
		};
	}
	const party = readActors(reader, pcOffset, pcCount, encoding);
	const npcs = readActors(reader, npcOffset, npcCount, encoding);
	const globals = new Map(
		readTable(reader, globalOffset, globalCount, GLOBAL_SIZE, "global table", (r) => {
			const name = r.readRTrimString(32);
			r.seek(r.Pos + 8, GEM_STREAM_START);
			return /** @type {[string, number]} */ ([name, r.readDword()]);
		}),
	);
	const journal = readTable(reader, journalOffset, journalCount, JOURNAL_SIZE, "journal", (r) => ({
		strRef: r.readDword(),
		gameTime: r.readDword(),
		chapter: r.readByte(),
		unknown09: r.readByte(),
		section: r.readByte(),
		group: r.readByte(),
	}));
	const [familiar] = readTable(
		reader,
		familiarOffset,
		familiarOffset ? 1 : 0,
		FAMILIAR_SIZE,
		"familiar table",
		(r) => {
			const resRefs = Array.from({ length: FAMILIAR_COUNT }, () => r.readResRef());
			r.seek(r.Pos + 4, GEM_STREAM_START);
			return { resRefs, padding: r.read(FAMILIAR_PADDING_SIZE) };
		},
	);
	const readLocation = (r) => ({ area: r.readResRef(), pos: point(r) });
	return {
		version: __readText(new MemoryStream(reader.filename, reader.data.subarray(0, 8)), 8),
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
		...(enhancedHeader && { enhancedHeader }),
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
	if (game.enhancedHeader) {
		// Layout of the EE header suffix in GAMImporter.cpp:838–844.
		const header = game.enhancedHeader;
		w.u32(header.zoomLevel ?? 100)
			.resRef(header.randomEncounterArea ?? "")
			.resRef(header.currentWorldMap ?? "")
			.resRef(header.currentCampaign ?? "")
			.u32(header.familiarOwner ?? 0);
		writeFixed(w, header.randomEncounterEntry ?? "", 20);
	} else {
		writeOpaque(w, game.headerPadding, 52);
	}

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
