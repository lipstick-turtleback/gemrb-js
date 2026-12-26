// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/GAMImporter/GAMImporter.cpp plugins/GAMImporter/GAMImporter.h
// Purpose: GAMImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { clampToOrientation } from "@gemrb-js/formats/core/Orientation.js";
import { ByteWriter, writeFixed } from "@gemrb-js/formats/core/Streams/ByteWriter.js";
import { GEM_STREAM_START, StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	BESTIARY_SIZE,
	JP_SELECT,
	MAZE_DATA_SIZE,
	MAZE_DATA_SIZE_HARDCODED,
	MAZE_ENTRY_COUNT,
	MAZE_ENTRY_SIZE,
} from "../../core/Game.js";
// Interface::HasFeature (Interface.cpp:1397–1400) — the canonical store, the default for an unset seam (UE-UA-5)
import { hasFeature as coreHasFeature, getBeastsIni } from "../../core/Interface.js";
import { MAX_QSLOTS, PCStatsStruct } from "../../core/Scriptable/PCStatStruct.js";
import { Scriptable } from "../../core/Scriptable/Scriptable.js";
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

/**
 * The GAM signature dispatch, Import (GAMImporter.cpp:29–65) — "GAMEV1.1" is shared by IWD, PST and ToTSC and is told
 * apart by game features: HAS_KAPUTZ means PST, SOUNDFOLDERS means IWD, otherwise plain BG.
 * Returns null for a signature this importer does not know.
 */
function resolveGamVersion(signature, hasFeature = () => false) {
	if (signature === "GAMEV0.0") return GAMVersion.GemRB;
	if (signature === "GAMEV2.0") return GAMVersion.BG2;
	if (signature === "GAMEV2.1") return GAMVersion.TOB;
	if (signature === "GAMEV2.2") return GAMVersion.IWD2;
	if (signature === "GAMEV1.0") return GAMVersion.BG;
	if (signature === "GAMEV1.1") {
		if (hasFeature(GFFlags.HAS_KAPUTZ)) return GAMVersion.PST;
		if (hasFeature(GFFlags.SOUNDFOLDERS)) return GAMVersion.IWD;
		return GAMVersion.BG;
	}
	return null;
}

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

/**
 * Load the PST maze into the in-memory buffer the GUI/script bindings index
 * (GAMImporter.cpp:249–262 + Game.h:138–158). The packed GAM record is 26 bytes and the in-memory
 * `maze_entry` is 28 (five ieDwords, an ieWord, two alignment bytes, the trailing ieDword), so this
 * is a field-by-field copy into MAZE_ENTRY_SIZE strides, with the header after MAZE_ENTRY_COUNT.
 */
export function installMazeData(game, maze) {
	const data = game.allocateMazeData();
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	maze.entries.forEach((entry, index) => {
		const base = index * MAZE_ENTRY_SIZE;
		view.setUint32(base, entry.me_override, true);
		view.setUint32(base + 4, entry.valid, true);
		view.setUint32(base + 8, entry.accessible, true);
		view.setUint32(base + 12, entry.trapped, true);
		view.setUint32(base + 16, entry.traptype, true);
		view.setUint16(base + 20, entry.walls, true);
		// bytes 22–23 are the struct's alignment padding (Game.h:138–146)
		view.setUint32(base + 24, entry.visited, true);
	});
	const h = MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE;
	const header = maze.header;
	[
		header.mazeSizex,
		header.mazeSizey,
		header.pos1x,
		header.pos1y,
		header.pos2x,
		header.pos2y,
		header.pos3x,
		header.pos3y,
		header.pos4x,
		header.pos4y,
		header.trapcount,
		header.initialized,
		header.unknown2c,
		header.unknown30,
	].forEach((value, index) => {
		view.setUint32(h + index * 4, value, true);
	});
	return data;
}

/** Apply the header, rosters, globals and journal (GAMImporter.cpp:76–225,242–301). */
function importGame(
	game,
	gam,
	party,
	npcs,
	{ saveAsOriginal = 1, versionOverride = GAMVersion.GemRB } = {},
) {
	if (game.maps.length || game.pcs.length || game.npcs.length)
		throw new Error("Campaign template requires a fresh game");
	for (const [index, record] of gam.npcs.entries()) {
		if (!npcs[index]) throw new Error(`Campaign creature ${record.creResRef} is missing`);
	}
	for (const [index, record] of gam.party.entries()) {
		if (!party[index]) throw new Error(`Party creature ${record.creResRef} is missing`);
	}
	// LoadGame (GAMImporter.cpp:70–80): saving in the original version needs the loaded one.
	// The record's own version is what upstream compares against throughout (`newGame->version`),
	// so resolve it once here rather than reading the mutable saved-as field.
	const loadedVersion =
		versionOverride !== GAMVersion.GemRB
			? versionOverride
			: (gam.gamVersion ?? SIGNATURE_VERSION.get(gam.version) ?? game.version);
	if (saveAsOriginal) game.version = loadedVersion;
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
	game.anotherArea = gam.lastMasterArea ?? gam.anotherArea;
	// GAMImporter.cpp:249–262 — the PST maze lands in the buffer the maze bindings index.
	if (gam.maze) installMazeData(game, gam.maze);
	game.controlStatus = gam.controlStatus;
	game.expansion = gam.expansion;
	if (gam.hofMode !== undefined) game.hofMode = gam.hofMode; // GAMImporter.cpp:137–140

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
		// GAMImporter.cpp:184–188 — PST's "weird visual range": the protagonist (SPECIFIC 2)
		// resets the *global* scan range from his fighter level, the same expression
		// `GemRB.SetCreatureStat(IE_LEVELFIGHTER)` writes (GUIScript.cpp:…). Without it the
		// range keeps the PST default 34 (Interface.cpp:1593–1596) instead of 30+.
		if (loadedVersion === GAMVersion.PST && actor.getStat(IE.IE_SPECIFIC) === 2) {
			Scriptable.VOODOO_VISUAL_RANGE = (14 + actor.getStat(IE.IE_LEVELFIGHTER)) * 2;
		}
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
	// GAMImporter.cpp:218–231 — the same "defaults only when the table is empty" rule for KAPUTZ.
	if (gam.gamVersion === GAMVersion.PST) {
		if (gam.kaputz.size === 0) {
			if (game.services.loadInitialValues) game.services.loadInitialValues("KAPUTZ", game.kaputz);
			else
				Log(
					LogLevel.DEBUG,
					"GAMImporter",
					"Cannot load initial KAPUTZ values: service unavailable",
				);
		}
		for (const [name, value] of gam.kaputz) game.kaputz.set(name, value);
	}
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
	// GAMImporter.cpp:281–288 — load the bestiary into Game.beasts
	if (gam.beasts) game.beasts = gam.beasts;
	// GAMImporter.cpp:290–301 — saved and planar locations follow the familiar data.
	const locations = (entries = []) => entries.map(({ area, pos }) => ({ area, ...pos }));
	game.savedpositions = locations(gam.savedLocations);
	game.planepositions = locations(gam.planeLocations);
}

/** The fresh-template entry point expects no saved party. */
export function importCampaignTemplate(game, gam, actors, options) {
	if (gam.party.length) throw new Error("Campaign template contains a saved party");
	importGame(game, gam, [], actors, options);
}

/**
 * The party record whose joined slot is the viewed one (GAMImporter.cpp:173–182). A record's slot is
 * `PartyOrder + 1` in a byte (:460), and one that comes out as 0 takes the next free slot when it
 * joins (Game.cpp:497–500). The last match wins, because upstream overwrites as it reads.
 */
function viewedPartyRecord(gam) {
	return gam.party.findLast((record, index) => {
		const inParty = (record.partyOrder + 1) & 0xff || index + 1;
		return ((inParty - 1) & 0xffff) === gam.npcAreaViewed;
	});
}

/** Resolve the area before ARE loading (GAMImporter.cpp:158–182). */
export function resolveSavedGameArea(gam, { loadTable, getDictionary }) {
	// GAMImporter.cpp:176–180 — "GAMEV1.1" resolves to PST only through the feature table, which
	// the importer already did, so use its answer rather than re-deriving from the signature.
	const version = gam.gamVersion ?? SIGNATURE_VERSION.get(gam.version) ?? gam.version;
	if (version !== GAMVersion.PST) {
		const viewed = viewedPartyRecord(gam);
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

export function importSavedGame(game, gam, party, npcs, currentArea, options) {
	importGame(game, gam, party, npcs, options);
	// GAMImporter.cpp:158–182: the saved area's party member overrides STARTARE, and
	// AnotherArea follows CurrentArea only in that case — never for PST (SL-3).
	game.currentArea = currentArea;
	if (game.version !== GAMVersion.PST) {
		const viewed = viewedPartyRecord(gam);
		if (viewed) game.anotherArea = currentArea;
	}
	game.npcAreaViewed = gam.npcAreaViewed;
}

const INVALID_STRREF = 0xffffffff;

/**
 * GetStoredFileSize + PutHeader/PutActor/PutVariables/PutJournals/PutFamiliars/
 * PutSavedLocations/PutPlaneLocations (GAMImporter.cpp:568–1249) for BG, BG2, ToB and PST: the
 * live game as the record serializeGam lays out. Embedded CREs come from the actor
 * manager, CREImporter::PutActor unless the caller injects another.
 * @param {import("../../core/Game.js").Game} game
 * @param {{ putActor?: (actor: object) => Uint8Array, gameData?: object,
 *   querySlot?: Function, hasFeature?: Function, hasEEEffects?: boolean,
 *   scalePercent?: number, width?: number, height?: number }} services
 */
export function exportGame(game, services) {
	const { hasEEEffects = false, width = 640, height = 480, useAsLibrary = false } = services;
	// Upstream has one global `core->HasFeature` (CREImporter.cpp:1988–1994 MAGICBIT,
	// :2052–2055 the EE portrait, EFFImporter.cpp:54–64 FixSaveFlags), so the writer answers it
	// from the game when the caller injects no bag — the same resolution `exportArea` does
	// (AREImporter.js:655). Without it `exportCreature` fell back to `() => false` and a
	// GAM-embedded CRE came out with the EE-off feature set: 31/810 BG2:EE creatures differed
	// from the ARE/CHR path at `0x3B` (small portrait), the IWD magical⇄undroppable remap was
	// skipped and FixSaveFlags took the non-EE branch (CRE-27-1, r2117).
	const hasFeature = services.hasFeature ?? game.svc?.().hasFeature ?? coreHasFeature;
	// ... and the CRE writer needs the resolved one, not just the injected one.
	const putActor =
		services.putActor ?? ((actor) => putCreature(actor, { ...services, hasFeature }));
	const newVersion = game.version;
	// PutActor (GAMImporter.cpp:887, :906, :957, :1015) — IWD2 and GemRB write the extended PCStats.
	const extended = newVersion === GAMVersion.IWD2 || newVersion === GAMVersion.GemRB;
	const soundFolders = hasFeature(GFFlags.SOUNDFOLDERS);
	const actorRecord = (ac) => {
		const stats = ac.PCStats ?? new PCStatsStruct();
		const quick = new ByteWriter();
		quick.u16(stats.Happiness);
		for (const interact of stats.Interact) quick.u32(interact);
		if (extended) {
			// GAMImporter.cpp:887–895 — four interleaved pairs of weapon slots, then their headers.
			for (let i = 0; i < 4; i++)
				quick.u16(stats.QuickWeaponSlots[i]).u16(stats.QuickWeaponSlots[4 + i]);
			for (let i = 0; i < 4; i++)
				quick.u16(stats.QuickWeaponHeaders[i]).u16(stats.QuickWeaponHeaders[4 + i]);
			// :906–913 — nine quick spells; an innate or bard-song slot (book type >= 0xfe) is blank.
			for (let i = 0; i < MAX_QSLOTS; i++) {
				if (stats.QuickSpellBookType[i] >= 0xfe) quick.pad(8);
				else quick.resRef(stats.QuickSpells[i] ?? "");
			}
			if (newVersion === GAMVersion.IWD2) {
				// :915–925 — the book types, cleared for bard song/innate slots, plus a null terminator.
				for (const type of stats.QuickSpellBookType) quick.u8(type >= 0xfe ? 0 : type);
				quick.u8(0);
			} else {
				quick.pad(10); // :926–927
			}
		} else {
			// quick weapons and spells (GAMImporter.cpp:896–903, :929–932), the BG2 layout
			for (let i = 0; i < 4; i++) quick.u16(stats.QuickWeaponSlots[i]);
			for (let i = 0; i < 4; i++) quick.u16(stats.QuickWeaponHeaders[i]);
			for (let i = 0; i < 3; i++) quick.resRef(stats.QuickSpells[i] ?? "");
		}
		// quick items (GAMImporter.cpp:936–953): PST/GemRB write all MAX_QSLOTS slots
		// and headers, every other version only three (SL-1).
		const itemSlots = newVersion === GAMVersion.PST || newVersion === GAMVersion.GemRB ? 5 : 3;
		for (let i = 0; i < itemSlots; i++) quick.u16(stats.QuickItemSlots[i]);
		for (let i = 0; i < itemSlots; i++) quick.u16(stats.QuickItemHeaders[i]);
		if (extended) {
			// :957–975 — "innates, bard songs and quick slots are saved only in iwd2".
			for (const bookType of [0xff, 0xfe]) {
				for (let i = 0; i < MAX_QSLOTS; i++) {
					if (stats.QuickSpellBookType[i] === bookType) quick.resRef(stats.QuickSpells[i] ?? "");
					else quick.pad(8);
				}
			}
			for (let i = 0; i < MAX_QSLOTS; i++) quick.u32(stats.QSlots[i + 3] ?? 0);
		}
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
		// GAMImporter.cpp:1010–1014 — SOUNDFOLDERS games store the sound folder (ieVariable, uppercase).
		if (soundFolders) writeFixed(data, (stats.SoundFolder ?? "").toUpperCase(), 32);
		if (extended) {
			// :1015–1022 — the iwd2 modal-feat presets, then 130 bytes of filling.
			for (const setting of stats.ExtraSettings) data.u32(setting);
			data.pad(130);
		}
		const longStrRef = (ac.LongStrRef ?? INVALID_STRREF) >>> 0;
		return {
			selected: ac.Selected ? 1 : 0,
			partyOrder: (ac.InParty - 1) & 0xffff,
			creResRef: ac.creResRef ?? "",
			orientation: ac.getOrientation(),
			area: (ac.AreaName ?? "").toUpperCase(),
			pos: { x: ac.Pos.x, y: ac.Pos.y },
			// not UseAsLibrary: better for higher resolutions (GAMImporter.cpp:879–886)
			// `if (config.UseAsLibrary) WritePoint(ignoredFields.viewPos) else Pos − config/2`
			// (GAMImporter.cpp:872–878).
			viewPos: useAsLibrary
				? (ac.ignoredFields?.viewPos ?? { x: 0, y: 0 })
				: { x: ac.Pos.x - Math.trunc(width / 2), y: ac.Pos.y - Math.trunc(height / 2) },
			modalState: ac.Modal.State,
			quickData: quick.build(),
			// GAMImporter.cpp:977–985 — BG1/BG2/PST store the name only when the CRE has none;
			// IWD and IWD2 always store it, resolving the strref without its "Strref On" tag.
			name:
				longStrRef === INVALID_STRREF
					? ac.getLongName()
					: newVersion === GAMVersion.IWD || newVersion === GAMVersion.IWD2
						? savedLongName(longStrRef, services)
						: "",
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
		// The signature cannot tell BG from PST ("GAMEV1.1" is shared, :29–65), so the numeric
		// version — what every GetStoredFileSize/PutGame branch switches on — travels with it.
		gamVersion: game.version,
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
		// GAMImporter.cpp:1161–1172 — the PST bestiary rides inside the familiar block.
		// `exportGame` used to drop it, so every save wrote 260 zero bytes and the journal's
		// Beasts page emptied on reload (found-issues PST-SAVE-4).
		beasts: game.beasts ? Array.from(game.beasts) : null,
		savedLocations: locations(game.savedpositions),
		planeLocations: locations(game.planepositions),
		// PST-only blocks (GAMImporter.cpp:218–231, 813–822, 1146–1161). `currentArea` is what PST
		// stores twice in place of LastMasterArea.
		currentArea: (game.currentArea ?? "").toUpperCase(),
		// ieVarsMap iterates {key, value} entries, not pairs, so read it through keys().
		kaputz: new Map(
			(game.kaputz?.keys?.() ?? []).map((key) => [key, game.kaputz.find(key)?.value ?? 0]),
		),
		maze: mazeFromData(game.mazedata),
	};
}

/**
 * PutActor's IWD/IWD2 name limb (GAMImporter.cpp:983–985): `core->GetMBString(LongStrRef,
 * STRREFOFF)`. The string manager arrives as the `getMBString` writer service.
 */
function savedLongName(strref, services) {
	if (services.getMBString) return services.getMBString(strref);
	// PORT ADDITION (rule 12): upstream's `core` always has a string manager; a writer built
	// without the seam stores an empty name, and says so.
	Log(
		LogLevel.WARNING,
		"GAMImporter",
		`PutActor: no getMBString service; the saved name of strref ${strref} is left empty`,
	);
	return "";
}

/**
 * The layouts this writer emits. GetStoredFileSize (GAMImporter.cpp:578–600) sizes IWD, BG, BG2,
 * ToB, GemRB, IWD2 and PST; the port writes all of them but GemRB's own GAMEV0.0.
 *
 * Port deviation (UE-RES-1, 2026-12-14): upstream's GemRB arm is not self-consistent — it sizes a
 * 0x160 actor record (:587–590) while PutActor writes the extended PCStats plus five quick items,
 * the innate/song tables and the modal-feat block for it (:887–1022, 0x308 bytes), so every CRE
 * offset in the file is wrong, and its own reader (:358–407) reads a different record. Writing that
 * file would corrupt the save, so the GemRB arm is still refused, with the reason logged.
 */
function writableGamVersion(version) {
	if (version === GAMVersion.GemRB) {
		Log(
			LogLevel.ERROR,
			"GAMImporter",
			"GetStoredFileSize: the GemRB (GAMEV0.0) layout is not written — upstream sizes 0x160-byte actor records but PutActor writes 0x308 (GAMImporter.cpp:587–590, :887–1022)",
		);
		return false;
	}
	if (
		version === GAMVersion.BG ||
		version === GAMVersion.IWD ||
		version === GAMVersion.PST ||
		version === GAMVersion.BG2 ||
		version === GAMVersion.TOB ||
		version === GAMVersion.IWD2
	)
		return true;
	// GAMImporter.cpp:598–599 — `default: return -1`.
	Log(LogLevel.ERROR, "GAMImporter", `GetStoredFileSize: unknown game version ${version}`);
	return false;
}

/**
 * PutGame (GAMImporter.cpp:1186–1249) for the BG, IWD, PST, BG2, ToB and IWD2 layouts. A version
 * `writableGamVersion` refuses is the -1 `Interface::WriteGame` turns into "Internal error, game
 * cannot be saved" before a file is created (Interface.cpp:3826–3841).
 * @returns {number} 0 on success, -1 on failure
 */
export function putGame(stream, game, services) {
	if (!stream || !game) return -1;
	if (!writableGamVersion(game.version)) return -1;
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
	// GetActor (:872–873) keeps the record's ViewPos in `ignoredFields.viewPos` so a
	// `UseAsLibrary` re-save writes it back; the port parsed the field and dropped it
	// (SV-3, r2116). The writer reads it in the `UseAsLibrary` arm below.
	actor.ignoredFields ??= {};
	actor.ignoredFields.viewPos = record.viewPos ?? { x: 0, y: 0 };
	actor.reinitQuickSlots(); // GetActor reinitializes CRE quick slots before installing GAM PCStats.
	actor.PCStats = readPCStats(record);
}

/** GetActor (GAMImporter.cpp:352–356,423–452) + GetPCStats (GAMImporter.cpp:509–532). */
export function readPCStats(record) {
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
		if (record.extended) {
			// GAMImporter.cpp:358–407 — the extended PCStats block. Weapon slots are read as two
			// interleaved groups of four (:361–369), all nine quick spells and their book types
			// follow (:370–375), then three item slots with enablers (:377–387); the fourth and
			// fifth item headers are reset to "absent" (:388–389).
			for (let i = 0; i < 4; i++) {
				stats.QuickWeaponSlots[i] = quick.readWord();
				stats.QuickWeaponSlots[i + 4] = quick.readWord();
			}
			for (let i = 0; i < 4; i++) {
				for (const slot of [i, i + 4]) {
					const header = quick.readWord();
					// SanityCheck (:309–318)
					if (stats.QuickWeaponSlots[slot] !== 0xffff && header === 0xffff) {
						Log(LogLevel.ERROR, "GAMImporter", "Invalid Slot Enabler caught: {}!", "weapon");
						stats.QuickWeaponHeaders[slot] = 0;
					} else {
						stats.QuickWeaponHeaders[slot] =
							stats.QuickWeaponSlots[slot] === 0xffff ? 0xffff : header;
					}
				}
			}
			for (let i = 0; i < MAX_QSLOTS; i++) stats.QuickSpells[i] = quick.readResRef();
			// QuickSpellBookType, 9 bytes (:373 — `str->Read(&ps.QuickSpellBookType, MAX_QSLOTS)`).
			// UE-RES-1 found this read discarded, so an IWD2/GemRB save lost every spell's book.
			const bookTypes = quick.read(MAX_QSLOTS);
			for (let i = 0; i < MAX_QSLOTS; i++) stats.QuickSpellBookType[i] = bookTypes[i];
			quick.read(1); // the padding byte (:375)
			for (let i = 0; i < 3; i++) stats.QuickItemSlots[i] = quick.readWord();
			for (let i = 0; i < 3; i++) {
				const header = quick.readWord();
				if (stats.QuickItemSlots[i] !== 0xffff && header === 0xffff) {
					Log(LogLevel.ERROR, "GAMImporter", "Invalid Slot Enabler caught: {}!", "item");
					stats.QuickItemHeaders[i] = 0;
				} else {
					stats.QuickItemHeaders[i] = stats.QuickItemSlots[i] === 0xffff ? 0xffff : header;
				}
			}
			stats.QuickItemHeaders[3] = 0xffff;
			stats.QuickItemHeaders[4] = 0xffff;
			if (record.extended === "iwd2") {
				// quick innates, then bard songs: a filled slot only lands where the spell list is
				// still empty, tagged 0xff / 0xfe in QuickSpellBookType (:391–411).
				for (const bookType of [0xff, 0xfe]) {
					for (let i = 0; i < MAX_QSLOTS; i++) {
						const tmp = quick.readResRef();
						if (tmp && !stats.QuickSpells[i]) {
							stats.QuickSpells[i] = tmp;
							stats.QuickSpellBookType[i] = bookType;
						}
					}
				}
			}
			// QSlots: the first three are fixed, the rest come from MAX_QSLOTS dwords (:415–425).
			stats.QSlots[0] = 14; // ACT_DEFEND (PCStatStruct.h:44)
			stats.QSlots[1] = 16; // ACT_WEAPON1 (:46)
			stats.QSlots[2] = 17; // ACT_WEAPON2 (:47)
			for (let i = 0; i < MAX_QSLOTS; i++) stats.QSlots[i + 3] = quick.readDword() & 0xff;
		} else {
			readSlots(stats.QuickWeaponSlots, stats.QuickWeaponHeaders, 4, "weapon");
			for (let i = 0; i < 3; i++) stats.QuickSpells[i] = quick.readResRef();
			// PST keeps five quick-item slots and headers, everything else three (:425–433).
			readSlots(stats.QuickItemSlots, stats.QuickItemHeaders, record.itemSlots ?? 3, "item");
		}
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
		// GetPCStats (GAMImporter.cpp:534–538) — SOUNDFOLDERS games store the folder as an ieVariable.
		if (record.soundFolders) {
			const folder = data.read(32);
			const nul = folder.indexOf(0);
			stats.SoundFolder = new TextDecoder("windows-1252")
				.decode(nul < 0 ? folder : folder.subarray(0, nul))
				.trimEnd();
		}
		// :541–550 — the iwd2 modal-feat presets of an extended (IWD2/GemRB) record.
		if (record.extended) {
			for (let i = 0; i < stats.ExtraSettings.length; i++)
				stats.ExtraSettings[i] = data.readDword();
		}
	}
	return stats;
}

// --- Phase 2 (core-mirror-gemrb): GAM byte decode folded into this engine plugin ---
// Moved from @grb/core formats/gam.js (GemRB single-file importer location).
// Core primitives (BinaryReader/ByteWriter/errors) imported transitionally; transport
// conversion to core/Streams DataStream follows. Record shape unchanged.
// SPDX-License-Identifier: GPL-2.0-or-later

const HEADER_SIZE = 0xb4; // GAMImporter.cpp:568–599
const HEADER_SIZE_PST = 0xb8; // GAMImporter.cpp:596 — the PST header is 4 bytes longer
const ACTOR_SIZE = 0x160; // GAMImporter.cpp:32–39
const ACTOR_SIZE_PST = 0x168; // GAMImporter.cpp:51
const ACTOR_SIZE_IWD = 0x180; // GAMImporter.cpp:56
const ACTOR_SIZE_IWD2 = 0x340; // GAMImporter.cpp:47
const ACTOR_NAME_OFFSET = 0xc0; // IESDP GAM V2.0, verified by GAMImporter.cpp:336–454
const ACTOR_STATS_OFFSET = 0xe4; // immediately after TalkCount
const ACTOR_NAME_OFFSET_PST = 0xc8; // five quick-item slots instead of three (:425–433)
const ACTOR_STATS_OFFSET_PST = 0xec;
// The extended PCStats block (:361–407): happiness + 24 interact counters, then 8 weapon
// slots with their enablers, 9 quick spells, 9 spell-book types, a padding byte, 3 quick
// items with enablers, and MAX_QSLOTS dwords of QSlots — 260 bytes after the 0x2a-byte
// actor header. IWD2 adds its quick innates and bard songs (2 * 9 resrefs) in between.
const PCSTATS_HEAD = 0x2a; // selected…modalState
// 2 happiness + 24*4 interact + 8*2 weapon slots + 8*2 enablers + 9*8 spells + 9 book types
// + 1 padding + 3*2 item slots + 3*2 enablers + 9*4 QSlots
const PCSTATS_EXTENDED = 2 + 96 + 16 + 16 + 72 + 9 + 1 + 6 + 6 + 36; // 260
const ACTOR_NAME_OFFSET_EXT = PCSTATS_HEAD + PCSTATS_EXTENDED; // 0x12e, GAMVersion::GemRB
const ACTOR_STATS_OFFSET_EXT = ACTOR_NAME_OFFSET_EXT + 36;
const ACTOR_NAME_OFFSET_IWD2 = ACTOR_NAME_OFFSET_EXT + 144; // innates + bard songs (2*9 resrefs)
const ACTOR_STATS_OFFSET_IWD2 = ACTOR_NAME_OFFSET_IWD2 + 36;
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
	// The signatures this writer emits: GAMEV1.1 is the classic BG envelope (GAMEV1.0 also reads
	// as BG, GAMImporter.cpp:33–54), GAMEV2.0 is BG2 and GAMEV2.1 is ToB. PST shares GAMEV1.1 and
	// its own layout, which is chosen by the numeric version instead (:578–600).
	// GAMEV2.2 is IWD2 (:44–47); IWD writes GAMEV1.1 like BG and PST (:767–773).
	if (
		version !== "GAMEV2.0" &&
		version !== "GAMEV2.1" &&
		version !== "GAMEV1.1" &&
		version !== "GAMEV2.2"
	) {
		throw new UnsupportedFormatError(`Unsupported GAM version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
}

/**
 * The numeric `Game::version` behind an envelope's signature, for callers that hand `serializeGam`
 * only a signature. "GAMEV1.1" is shared by BG, PST and IWD (GAMImporter.cpp:29–65); the writer has
 * always meant PST by it, so that stays the default and a BG envelope says so explicitly.
 */
function gamVersionOf(version) {
	if (version === "GAMEV1.0") return GAMVersion.BG;
	if (version === "GAMEV1.1") return GAMVersion.PST;
	if (version === "GAMEV2.1") return GAMVersion.TOB;
	if (version === "GAMEV2.2") return GAMVersion.IWD2;
	if (version === "GAMEV0.0") return GAMVersion.GemRB;
	return GAMVersion.BG2;
}

/**
 * Open a GAM and consume the signature (GAMImporter.cpp:28–64). The signature alone does not pick
 * the version — "GAMEV1.1" is shared — so callers that need one resolve it themselves.
 */
function gamReader({ name, bytes }) {
	const reader = new MemoryStream(name, bytes);
	const verBytes = reader.read(8);
	if (verBytes === StreamError) throw new BinaryFormatError("GAM header truncated", { file: name });
	return { reader, signature: new TextDecoder("windows-1252").decode(verBytes) };
}

/**
 * Reader for the BG2-only field offsets (control status at 0x60, the roster pointers at 0x30):
 * those constants are GAMEV2.x-specific, so this path still refuses anything else.
 */
function bg2GamReader(source) {
	const { reader, signature } = gamReader(source);
	checkVersion(signature, reader.filename);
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

/**
 * The PCStats variant inside a GAM actor record (GAMImporter.cpp:335–455). The 0x2a-byte header
 * through the modal state is shared; then come Interact[24] dwords and the quick slots, whose width
 * is what moves the name and statistics offsets: BG/ToB/IWD keep 3 quick-item slots, PST keeps 5
 * (`MAX_QUICKITEMSLOT`, PCStatStruct.h:19 — `:425–433`). The stride is the same difference, which is
 * why PST packs 0x168 records (:51).
 */
function actorLayout(gamVersion) {
	if (gamVersion === GAMVersion.PST)
		return {
			stride: ACTOR_SIZE_PST,
			nameOffset: ACTOR_NAME_OFFSET_PST,
			statsOffset: ACTOR_STATS_OFFSET_PST,
			itemSlots: 5,
		};
	// IWD2 (GAMEV2.2) and the GemRB-native GAMEV0.0 use the extended PCStats block; the name
	// and the statistics follow its extra fields (:347–409).
	if (gamVersion === GAMVersion.IWD2)
		return {
			stride: ACTOR_SIZE_IWD2,
			nameOffset: ACTOR_NAME_OFFSET_IWD2,
			statsOffset: ACTOR_STATS_OFFSET_IWD2,
			itemSlots: 3,
			extended: "iwd2",
		};
	if (gamVersion === GAMVersion.GemRB)
		return {
			stride: ACTOR_SIZE,
			nameOffset: ACTOR_NAME_OFFSET_EXT,
			statsOffset: ACTOR_STATS_OFFSET_EXT,
			itemSlots: 3,
			extended: "gemrb",
		};
	// IWD's extra 0x20 bytes are the SoundFolder variable inside the statistics block (:56), which
	// this importer keeps opaque, so only the stride changes.
	if (gamVersion === GAMVersion.IWD)
		return {
			stride: ACTOR_SIZE_IWD,
			nameOffset: ACTOR_NAME_OFFSET,
			statsOffset: ACTOR_STATS_OFFSET,
			itemSlots: 3,
		};
	return {
		stride: ACTOR_SIZE,
		nameOffset: ACTOR_NAME_OFFSET,
		statsOffset: ACTOR_STATS_OFFSET,
		itemSlots: 3,
	};
}

function readActors(
	reader,
	offset,
	count,
	encoding = "windows-1252",
	layout = actorLayout(),
	soundFolders = false,
) {
	const nameDecoder = new TextDecoder(encoding);
	return readTable(reader, offset, count, layout.stride, "actor table", (table) => {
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
		const quickData = table.read(layout.nameOffset - 0x2a);
		// GetActor uses StringFromTLK for the saved display name (:470–472).
		const nameBytes = table.read(32);
		const nul = nameBytes.indexOf(0);
		const name = nameDecoder.decode(nul < 0 ? nameBytes : nameBytes.subarray(0, nul)).trimEnd();
		const talkCount = table.readDword();
		const statistics = table.read(layout.stride - layout.statsOffset);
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
			// 3 for BG/ToB/IWD, 5 for PST (:425–433) — readPCStats needs it.
			itemSlots: layout.itemSlots,
			// "gemrb"/"iwd2" select GetPCStats' extended branch (:358–425).
			extended: layout.extended,
			// GetPCStats reads the sound folder only under SOUNDFOLDERS (:534–538).
			soundFolders,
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
/**
 * The PST maze block (GAMImporter.cpp:1084–1114) — 64 packed `maze_entry` records followed by one
 * `maze_header`. In memory a `maze_entry` is 28 bytes (five ieDwords, an ieWord, two alignment
 * bytes, the trailing ieDword, Game.h:138–146) while the packed GAM record is 26, which is why the
 * GAM writes MAZE_DATA_SIZE_HARDCODED (1720) rather than MAZE_DATA_SIZE.
 */
function readMaze(reader) {
	const entries = [];
	for (let i = 0; i < MAZE_ENTRY_COUNT; i++) {
		const me_override = reader.readDword();
		const valid = reader.readDword();
		const accessible = reader.readDword();
		const trapped = reader.readDword();
		const traptype = reader.readDword();
		const walls = reader.readWord();
		const visited = reader.readDword();
		entries.push({ me_override, valid, accessible, trapped, traptype, walls, visited });
	}
	const header = {
		mazeSizex: reader.readDword(),
		mazeSizey: reader.readDword(),
		pos1x: reader.readDword(),
		pos1y: reader.readDword(),
		pos2x: reader.readDword(),
		pos2y: reader.readDword(),
		pos3x: reader.readDword(),
		pos3y: reader.readDword(),
		pos4x: reader.readDword(),
		pos4y: reader.readDword(),
		trapcount: reader.readDword(),
		initialized: reader.readDword(),
		unknown2c: reader.readDword(),
		unknown30: reader.readDword(),
	};
	return { entries, header };
}

/**
 * Import (GAMImporter.cpp:25–68).
 * @param {object} options
 * @param {string} [options.encoding]
 * @param {boolean} [options.enhancedEdition] interpret the trailing EE header block
 * @param {(flag: number) => boolean} [options.hasFeature] disambiguates the shared "GAMEV1.1"
 *   signature (HAS_KAPUTZ → PST, SOUNDFOLDERS → IWD, else BG — GAMImporter.cpp:53–64)
 */
export function parseGam(
	source,
	{ encoding = "windows-1252", enhancedEdition = false, hasFeature = () => false } = {},
) {
	const { reader, signature } = gamReader(source);
	const gamVersion = resolveGamVersion(signature, hasFeature);
	if (gamVersion === null) {
		// GAMImporter.cpp:62 — rule 12: the refusal must reach the log, not just the throw
		Log(
			LogLevel.ERROR,
			"GAMImporter",
			"This file is not a valid GAM File! Actual signature: {}",
			signature,
		);
		throw new BinaryFormatError(`Not a valid GAM signature: ${signature}`, {
			file: reader.filename,
		});
	}
	const gameTimeSeconds = reader.readDword();
	let whichFormation = reader.readWord();
	const formations = Array.from({ length: 5 }, () => reader.readWord());
	// GAMImporter.cpp:96–99 — "hack for PST": the PST save keeps the party formation in Formations[0]
	// and leaves WhichFormation zeroed, so upstream swaps them here.
	if (gamVersion === GAMVersion.PST) {
		formations[0] = whichFormation;
		whichFormation = 0;
	}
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
	// GAMImporter.cpp:111–157 — one function, two header layouts. PST has no LastMasterArea /
	// ControlStatus / Expansion / RealTime; it stores the maze offset, the kill-variable table and
	// the bestiary, a second area resref, and 64 bytes of padding instead.
	let reputation;
	let lastMasterArea;
	let controlStatus = 0;
	let expansion = 0;
	let familiarOffset;
	let savedOffset = 0;
	let savedCount = 0;
	let realTime = 0;
	let planeOffset = 0;
	let planeCount = 0;
	let headerPadding = null;
	let enhancedHeader;
	let mazeOffset = 0;
	let killVarsOffset = 0;
	let killVarsCount = 0;
	let anotherAreaByVersion = "";
	if (gamVersion === GAMVersion.PST) {
		mazeOffset = reader.readDword();
		reputation = reader.readDword();
		anotherAreaByVersion = reader.readResRef();
		killVarsOffset = reader.readDword();
		killVarsCount = reader.readDword();
		familiarOffset = reader.readDword(); // bestiary
		anotherAreaByVersion = reader.readResRef(); // "yet another area"
		// upstream forces these to zero for PST (:120–123)
		savedOffset = 0;
		savedCount = 0;
		planeOffset = 0;
		planeCount = 0;
		const padding = reader.read(64);
		if (padding === StreamError)
			throw new BinaryFormatError("GAM header truncated", { file: reader.filename });
	} else {
		reputation = reader.readDword();
		lastMasterArea = reader.readResRef();
		controlStatus = reader.readDword();
		expansion = reader.readDword();
		familiarOffset = reader.readDword();
		savedOffset = reader.readDword();
		savedCount = reader.readDword();
		realTime = reader.readDword();
		planeOffset = reader.readDword();
		planeCount = reader.readDword();
		headerPadding = reader.read(52);
		if (headerPadding === StreamError)
			throw new BinaryFormatError("GAM header truncated", { file: reader.filename });
		// Classic and EE saves share the V2.x signature. Only the EE feature
		// interprets the last 52 bytes (GAMImporter.cpp:146–155).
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
	}
	enhancedHeader ??= undefined;
	// GAMImporter.cpp:32–60/175–193 — the actor record (stride and PCStats variant) is
	// version-dependent.
	const layout = actorLayout(gamVersion);
	const soundFolders = hasFeature(GFFlags.SOUNDFOLDERS);
	const party = readActors(reader, pcOffset, pcCount, encoding, layout, soundFolders);
	const npcs = readActors(reader, npcOffset, npcCount, encoding, layout, soundFolders);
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
	// GAMImporter.cpp:218–231 — PST's kill-variable (KAPUTZ) table: the same 84-byte variable record
	// as the global table, read into its own scope. Without it every dead creature's kill counter
	// starts at zero, which is what the death-variable decrements in Actor.cpp operate on.
	const kaputz =
		gamVersion === GAMVersion.PST
			? new Map(
					readTable(
						reader,
						killVarsOffset,
						killVarsCount,
						GLOBAL_SIZE,
						"kill-variable table",
						(r) => {
							const name = r.readRTrimString(32);
							r.seek(r.Pos + 8, GEM_STREAM_START);
							return /** @type {[string, number]} */ ([name, r.readDword()]);
						},
					),
				)
			: new Map();
	// GAMImporter.cpp:249–262 — the PST maze is a table read like any other, but its packed record
	// (26 bytes) differs from the in-memory struct (28), so it is read field by field.
	let maze = null;
	if (mazeOffset) {
		reader.seek(mazeOffset, GEM_STREAM_START);
		maze = readMaze(reader);
	}
	// GAMImporter.cpp:262–277 — PST reads no familiar table at all: its FamiliarsOffset points at
	// the bestiary instead.
	const [familiar] =
		gamVersion === GAMVersion.PST
			? []
			: readTable(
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
	// GAMImporter.cpp:262–288 — the bestiary (known-creatures flags) is read from the
	// familiar block itself, not from wherever the previous record ended:
	//   * PST seeks FamiliarsOffset in its own branch (:262–263) and reads the bestiary
	//     there (:284–286 — no familiar resrefs are read at all, PutFamiliars writes the
	//     beasts at the offset, :1164–1170);
	//   * every other version seeks FamiliarsOffset, reads the nine familiar resrefs and
	//     then reads the bestiary straight after them (:266–279, :284–286). FIXME kept:
	//     that is `familiars + 72` while PutFamiliars puts the FamiliarsOffset2 dword
	//     first (:1179), so upstream's own read path is four bytes early — reproduced
	//     verbatim rather than corrected.
	let beasts = null;
	if (getBeastsIni() && familiarOffset) {
		reader.seek(
			gamVersion === GAMVersion.PST ? familiarOffset : familiarOffset + FAMILIAR_COUNT * 8,
			GEM_STREAM_START,
		);
		const raw = reader.read(BESTIARY_SIZE);
		beasts = raw instanceof Uint8Array ? Array.from(raw) : null;
	}
	const readLocation = (r) => ({ area: r.readResRef(), pos: point(r) });
	return {
		version: signature,
		gamVersion,
		mazeOffset,
		killVarsOffset,
		killVarsCount,
		anotherArea: anotherAreaByVersion,
		kaputz,
		maze,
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
		// GAMImporter.cpp:137–140 — "iwd2 HoF mode was stored at the bg2 location of SavedLocOffset".
		...(gamVersion === GAMVersion.IWD2 && { hofMode: savedOffset === 1 }),
		headerPadding,
		...(enhancedHeader && { enhancedHeader }),
		party,
		npcs,
		globals,
		journal,
		familiar: familiar ?? null,
		beasts,
		// GAMImporter.cpp:287–296 — only BG2/ToB carry the saved-location table; every other
		// version reads none (the offsets are zero there, but the guard is upstream's law).
		savedLocations:
			gamVersion === GAMVersion.BG2 || gamVersion === GAMVersion.TOB
				? readTable(reader, savedOffset, savedCount, LOCATION_SIZE, "saved locations", readLocation)
				: [],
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

/**
 * PutMaze (GAMImporter.cpp:1147–1162) — the packed GAM maze: 64 `maze_entry` records of 26 bytes
 * then the 56-byte `maze_header`, which is MAZE_DATA_SIZE_HARDCODED (1720) rather than the 28-byte
 * in-memory stride's MAZE_DATA_SIZE. An absent maze is 1720 zero bytes.
 */
function writeMaze(w, maze) {
	if (!maze) {
		w.pad(MAZE_DATA_SIZE_HARDCODED);
		return;
	}
	for (const entry of maze.entries) {
		w.u32(entry.me_override ?? 0)
			.u32(entry.valid ?? 0)
			.u32(entry.accessible ?? 0)
			.u32(entry.trapped ?? 0)
			.u32(entry.traptype ?? 0)
			.u16(entry.walls ?? 0)
			.u32(entry.visited ?? 0);
	}
	const header = maze.header ?? {};
	for (const value of [
		header.mazeSizex,
		header.mazeSizey,
		header.pos1x,
		header.pos1y,
		header.pos2x,
		header.pos2y,
		header.pos3x,
		header.pos3y,
		header.pos4x,
		header.pos4y,
		header.trapcount,
		header.initialized,
		header.unknown2c,
		header.unknown30,
	])
		w.u32(value ?? 0);
}

/**
 * The inverse of `installMazeData`: unpack the 28-byte in-memory strides back into the record shape
 * `writeMaze` expects (Game.h:138–165). Returns null for a buffer that is not a maze block.
 */
export function mazeFromData(data) {
	if (!data || data.length !== MAZE_DATA_SIZE) return null;
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const entries = [];
	for (let i = 0; i < MAZE_ENTRY_COUNT; i++) {
		const base = i * MAZE_ENTRY_SIZE;
		entries.push({
			me_override: view.getUint32(base, true),
			valid: view.getUint32(base + 4, true),
			accessible: view.getUint32(base + 8, true),
			trapped: view.getUint32(base + 12, true),
			traptype: view.getUint32(base + 16, true),
			walls: view.getUint16(base + 20, true),
			visited: view.getUint32(base + 24, true),
		});
	}
	const h = MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE;
	const [mazeSizex, mazeSizey, pos1x, pos1y, pos2x, pos2y, pos3x, pos3y, pos4x, pos4y] = Array.from(
		{ length: 10 },
		(_, i) => view.getUint32(h + i * 4, true),
	);
	const [trapcount, initialized, unknown2c, unknown30] = Array.from({ length: 4 }, (_, i) =>
		view.getUint32(h + 40 + i * 4, true),
	);
	return {
		entries,
		header: {
			mazeSizex,
			mazeSizey,
			pos1x,
			pos1y,
			pos2x,
			pos2y,
			pos3x,
			pos3y,
			pos4x,
			pos4y,
			trapcount,
			initialized,
			unknown2c,
			unknown30,
		},
	};
}

/** Encode fixed text as the same Windows-1252 bytes read by BinaryReader. */
/** MakeVariable (ie_types.h:198–213): keep every non-space byte, counting SOURCE bytes against
 * the 32-byte ieVariable limit (a space costs limit but is not stored). */
function makeVariable(name) {
	let out = "";
	let count = 32;
	for (const ch of String(name)) {
		if (count-- === 0) break;
		if (!/\s/u.test(ch)) out += ch;
	}
	return out;
}

/** MakeVariable + the PST anomaly (GAMImporter.cpp:748–756): the githzerai
 * dictionary variable must keep its injected space ("PST crashes otherwise"). */
function gamVariableName(name) {
	const tmp = makeVariable(name).toUpperCase();
	return tmp === "DICTIONARY_GITHZERAI_HJACKNIR" ? "DICTIONARY_GITHZERAI_ HJACKNIR" : tmp;
}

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

function actorSectionSize(actors, layout = actorLayout()) {
	return actors.reduce((size, actor) => size + layout.stride + (actor.embeddedCre?.length ?? 0), 0);
}

/** @typedef {ReturnType<typeof readActors>[number]} GamActor */
/** @typedef {Partial<GamActor> & Pick<GamActor, "pos">} GamActorInput */

/**
 * PutPCs/PutNPCs (GAMImporter.cpp:1026–1080 + PutActor :860–997). Each table is followed by its
 * embedded CREs.
 * @param {ByteWriter} w @param {GamActorInput[]} actors @param {boolean} isParty
 * @param {ReturnType<typeof actorLayout>} layout
 */
function writeActors(w, actors, isParty, layout) {
	let creOffset = w.size + actors.length * layout.stride;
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
			writeOpaque(w, actor.quickData, layout.nameOffset - 0x2a);
		} else {
			// IESDP GAM V2.0: empty quick weapon/item slots and headers are -1. PST keeps five
			// quick-item slots and headers (_:425–433), the others three.
			w.pad(0x8c - 0x2a)
				.pad(16, 0xff)
				.pad(24)
				.pad(layout.itemSlots * 4, 0xff);
		}
		writeVariable(w, actor.name ?? "");
		w.u32(actor.talkCount ?? 0);
		writeOpaque(w, actor.statistics, layout.stride - layout.statsOffset);
		creOffset += creSize;
	}
	for (const actor of actors) {
		if (actor.embeddedCre) w.bytes(actor.embeddedCre);
	}
}

/**
 * GetStoredFileSize (GAMImporter.cpp:568–677): the byte count `PutGame` writes, or -1 where the
 * switch answers `default: return -1`. The port's envelope is built by `serializeGam`, so the
 * size is that envelope's length; a version `writableGamVersion` refuses (GemRB's own layout, see
 * there) is refused here rather than sized into a file `putGame` would then reject.
 * @param {object} game the live Game
 * @param {object} [services] the writer services `exportGame`/`putGame` use
 * @returns {number} the serialized size, or -1 when the game cannot be sized
 */
export function gamStoredFileSize(game, services = {}) {
	if (!game) return -1;
	if (!writableGamVersion(game.version)) return -1;
	try {
		return serializeGam(exportGame(game, services)).length;
	} catch (error) {
		// PORT ADDITION (rule 12): upstream's GetStoredFileSize never throws (it is all arithmetic);
		// a serialization failure here must still read as "cannot size", with the reason named.
		Log(
			LogLevel.ERROR,
			"GAMImporter",
			`gamStoredFileSize: cannot size the game: ${error?.message ?? error}`,
		);
		return -1;
	}
}

/**
 * Write a classic GAM envelope (BG, BG2, ToB or PST) from campaign fields and already-encoded
 * CREs. This layer neither resolves external CREs nor reads live simulation state.
 * Offsets follow GAMImporter.cpp:568–677/765–850/1186–1249.
 * @param {Partial<Omit<ReturnType<typeof parseGam>, "party" | "npcs">> &
 * { party?: GamActorInput[], npcs?: GamActorInput[] }} game
 */
export function serializeGam(game) {
	const {
		version = "GAMEV2.0",
		gamVersion,
		party = [],
		npcs = [],
		globals = new Map(),
		journal = [],
		familiar = null,
		beasts = null,
		savedLocations = [],
		planeLocations = [],
		kaputz = new Map(),
		maze = null,
	} = game;
	// Every GetStoredFileSize/PutGame branch switches on the numeric `Game::version` (:578–600);
	// the envelope carries it beside the signature `PutHeader` writes (:767–773).
	const layoutVersion = gamVersion ?? gamVersionOf(version);
	const pst = layoutVersion === GAMVersion.PST;
	// GAMImporter.cpp:586–590 — BG shares BG2's header (0xb4) and 0x160 actor stride; what makes
	// it its own layout is what it omits, below.
	const bg = layoutVersion === GAMVersion.BG;
	const iwd2 = layoutVersion === GAMVersion.IWD2;
	// :651–656 — BG2, ToB and IWD address a saved-location table; IWD2 has one trailing dword.
	const hasSavedLocations =
		layoutVersion === GAMVersion.BG2 ||
		layoutVersion === GAMVersion.TOB ||
		layoutVersion === GAMVersion.IWD;
	if (!pst) checkVersion(version);
	const layout = actorLayout(layoutVersion);
	// GetStoredFileSize (GAMImporter.cpp:568–664). The PST header is 0xb8 and a PST file carries the
	// packed 1720-byte maze between the actor tables and the globals.
	const headerSize = pst ? HEADER_SIZE_PST : HEADER_SIZE;
	const pcOffset = headerSize;
	const npcOffset = pcOffset + actorSectionSize(party, layout);
	let cursor = npcOffset + actorSectionSize(npcs, layout);
	const mazeOffset = pst ? cursor : 0;
	if (pst) cursor += MAZE_DATA_SIZE_HARDCODED;
	const globalOffset = cursor;
	cursor += globals.size * GLOBAL_SIZE;
	const killVars = pst ? kaputz : new Map();
	const killVarsOffset = killVars.size ? cursor : 0;
	cursor += killVars.size * GLOBAL_SIZE;
	const journalOffset = cursor;
	cursor += journal.length * JOURNAL_SIZE;
	// :645–646 — "if (game->version == GAMVersion::BG) FamiliarsOffset = 0;": a BG save carries no
	// familiar block at all, so the journal table ends the file's addressable sections and
	// PutGame's `if (FamiliarsOffset) PutFamiliars` (:1217) skips it.
	const familiarOffset = bg ? 0 : cursor;
	if (!bg) {
		// :645–654 — the size runs bestiary first, then the 400-byte familiar table, and PST
		// takes **neither** the table nor its fill: PutFamiliars returns right after the
		// bestiary for PST (:1164–1171), so accounting 400 there over-reports the envelope.
		if (getBeastsIni()) cursor += BESTIARY_SIZE;
		if (layoutVersion !== GAMVersion.PST) cursor += FAMILIAR_SIZE;
	}
	// :649–660 — FamiliarsOffset2 is the cursor after the familiar block. BG2/ToB/IWD put their
	// saved-location table there; IWD2 puts one unknown dword there instead ("the original engine
	// cannot load this saved game" without it, :692–696) and stores HOFMode in SavedLocOffset,
	// which PutHeader then never writes because SavedLocCount is 0 (:824–828) — reproduced. PST,
	// BG and GemRB fall into the `else` limb, which zeroes FamiliarsOffset2 and SavedLocCount.
	const familiarsOffset2 = hasSavedLocations || iwd2 ? cursor : 0;
	const savedOffset = hasSavedLocations ? cursor : 0;
	const savedLocCount = hasSavedLocations ? savedLocations.length : 0;
	cursor += savedLocCount * LOCATION_SIZE;
	if (iwd2) cursor += 4;
	// :824–828 — the header carries SavedLocOffset only when there are entries or for BG2/ToB.
	const headerSavedOffset =
		savedLocCount || layoutVersion === GAMVersion.BG2 || layoutVersion === GAMVersion.TOB
			? savedOffset
			: 0;
	// :662–667 — PPLocOffset is only non-zero for BG2/TOB; the other layouts (BG, IWD, IWD2, PST)
	// still append the entries and still count them, so the size includes a table nothing addresses.
	// Reproduced: the port's size is the envelope it writes, and callers that would lose data log it.
	const planeOffset =
		planeLocations.length && (layoutVersion === GAMVersion.BG2 || layoutVersion === GAMVersion.TOB)
			? cursor
			: 0;

	const w = new ByteWriter();
	writeFixed(w, version, 8);
	w.u32(game.gameTimeSeconds ?? 0);
	if (pst) {
		// GAMImporter.cpp:778–782 — "pst has a single preset of formations": Formations[0] goes into
		// the WhichFormation slot and the five formation words are written as zero filling.
		w.u16(game.formations?.[0] ?? 0).pad(10);
	} else {
		w.u16(game.whichFormation ?? 0);
		for (let i = 0; i < 5; i++) w.u16(game.formations?.[i] ?? 0);
	}
	w.u32(game.partyGold ?? 0)
		.u16(game.npcAreaViewed ?? 0)
		.u16(game.weatherBits ?? 0);
	w.u32(pcOffset).u32(party.length).pad(8);
	w.u32(npcOffset).u32(npcs.length).u32(globalOffset).u32(globals.size);
	w.resRef(game.worldMapArea ?? "").u32(game.currentLink ?? 0xffffffff);
	w.u32(journal.length).u32(journalOffset);
	if (pst) {
		// GAMImporter.cpp:813–822 — PST's block: maze offset, reputation, the current area (written
		// twice, the second time into what other layouts call "last master area").
		const currentArea = (game.currentArea ?? "").toUpperCase();
		w.u32(mazeOffset)
			.u32(game.reputation ?? 0)
			.resRef(currentArea)
			.u32(killVarsOffset)
			.u32(killVars.size)
			.u32(familiarOffset)
			.resRef(currentArea);
	} else {
		w.u32(game.reputation ?? 0).resRef(game.lastMasterArea ?? "");
		w.u32(game.controlStatus ?? 0).u32(game.expansion ?? 0);
		// :824–830 — the header carries the offsets/count the size switch decided on, which is how
		// a BG save says "no familiar block, no saved locations" to the reader.
		w.u32(familiarOffset).u32(headerSavedOffset).u32(savedLocCount);
	}
	w.u32(game.realTime ?? 0)
		.u32(planeOffset)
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

	writeActors(w, party, true, layout);
	writeActors(w, npcs, false, layout);
	// PutGame (GAMImporter.cpp:1214–1226): the maze sits between the actor tables and the variables.
	if (pst) writeMaze(w, maze);
	for (const [name, value] of globals) {
		writeVariable(w, gamVariableName(name)); // GAMImporter.cpp:742–760
		w.pad(8).u32(value).pad(40);
	}
	// PutKillVars (:728–739) — WriteVariableUC alone: uppercase, no MakeVariable, no anomaly
	// (the anomaly is PutVariables' rule, GAMImporter.cpp:748–756).
	for (const [name, value] of killVars) {
		writeVariable(w, [...String(name).toUpperCase()].slice(0, 32).join(""));
		w.pad(8).u32(value).pad(40);
	}
	for (const entry of journal) {
		w.u32(entry.strRef).u32(entry.gameTime);
		w.u8(entry.chapter)
			.u8(entry.unknown09 ?? 0)
			.u8(entry.section)
			.u8(entry.group);
	}
	// GAMImporter.cpp:1164–1182 — PST with BeastsINI writes the bestiary at the
	// familiar offset and nothing else; otherwise 9 familiar resrefs +
	// FamiliarsOffset2, then the bestiary, then fill to 324 bytes. PutGame only calls this when
	// FamiliarsOffset is set (:1217), i.e. never for BG.
	const beastsLen = getBeastsIni() ? BESTIARY_SIZE : 0;
	if (familiarOffset && pst && beastsLen) {
		w.bytes(beasts ?? new Array(BESTIARY_SIZE).fill(0));
	} else if (familiarOffset) {
		for (let i = 0; i < FAMILIAR_COUNT; i++) w.resRef(familiar?.resRefs[i] ?? "");
		w.u32(familiarsOffset2);
		if (beastsLen) w.bytes(beasts ?? new Array(BESTIARY_SIZE).fill(0));
		const rem = FAMILIAR_PADDING_SIZE - beastsLen;
		writeOpaque(w, familiar?.padding?.slice(0, rem) ?? null, rem);
	}
	// PutSavedLocations (:1239) runs only when SavedLocOffset is set (or for IWD2); BG and PST fall
	// into the `else` limb at :657–660, so they write no table even when the live game has saved
	// positions.
	for (const location of hasSavedLocations ? savedLocations : [])
		writePoint(w.resRef(location.area), location.pos);
	// PutSavedLocations (:686–697) — "iwd2 has a single 0 dword here (at the end of the file)".
	if (iwd2) w.u32(0);
	// PutPlaneLocations (:716–725) runs only `if (PPLocOffset)`, and PutGame sets that offset only
	// for BG2/ToB (:669–674) — the header still carries the count (:834–835). Writing the table
	// unconditionally made a BG/IWD/IWD2/PST save 12 bytes per entry longer than upstream's
	// (SV-2, r2116). No reader reaches the table without the offset (`:298`).
	if (planeOffset) {
		for (const location of planeLocations) writePoint(w.resRef(location.area), location.pos);
	}
	return w.build();
}
