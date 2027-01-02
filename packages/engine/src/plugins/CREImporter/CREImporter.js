// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/CREImporter/CREImporter.cpp plugins/CREImporter/CREImporter.h
// Purpose: CREImporter implementation for resource or engine plugin behavior.
// Readiness: 60% (partial)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode is parseCre below; importCreature maps the parsed record onto a
// faithful engine Actor, mirroring CREImporter.cpp GetActor: BaseStats, TLK name warm-up,
// saved effects before inventory (:919–927), ReadInventory and the spellbooks (ledger:
// verified). Position comes from the ARE entity (Game::LoadArea), not the CRE.
//
// SCOPE of that "verified": the decoder reads CRE V1.0 (BG/BG2/classic EE), V1.2 (PST, plus
// PST:EE's V1.1) and V2.2 (IWD2, GetActorIWD2/PutActorIWD2). Upstream's Open accepts five
// signatures — those three, V9.0 and GemRB's own V0.0 (CREImporter.cpp:452–471) — and the port
// refuses the other two with a logged UnsupportedFormatError naming the versions it does read,
// instead of half-decoding them (wave-14 S4-03: the header used to imply all five were covered).

import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { isStar, makeVariable, resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { ByteWriter, writeFixed } from "@gemrb-js/formats/core/Streams/ByteWriter.js";
import { GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { tlkStringFromString } from "@gemrb-js/formats/core/Strings/StringConversion.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
	importEffect,
	putEffectV2,
} from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { EffectQueue } from "../../core/EffectQueue.js";
// Interface::HasFeature (Interface.cpp:1398–1401) — the canonical store, the default for an unset seam (UE-UA-5)
import { hasFeature as coreHasFeature, readItem, readItemServices } from "../../core/Interface.js";
import { CREItem, IE_INV_ITEM } from "../../core/Inventory.js";
import { Actor } from "../../core/Scriptable/Actor.js";
import { SCR, Scriptable } from "../../core/Scriptable/Scriptable.js";
import {
	CREKnownSpell,
	CREMemorizedSpell,
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_PRIEST,
	MAX_SPELL_LEVEL,
	setFindSpellTypeResolver,
} from "../../core/Spellbook.js";
import { CREVersion } from "../../core/versions.js";
import { VOODOO_DIALOG_RANGE } from "../../includes/voodooconst.js";

/** ReadSpellbook (CREImporter.cpp:1151–1211,1151–1210). Restore saved stock, not LearnSpell. */
function readSpellbook(actor, parsed, log = () => {}) {
	const known = (parsed.knownSpells ?? []).map(
		(spell) => new CREKnownSpell(spell.resRef, spell.level, spell.type),
	);
	const memorized = (parsed.memorizedSpells ?? []).map(
		(spell) => new CREMemorizedSpell(spell.resRef, spell.flags),
	);
	for (const page of parsed.spellPages ?? []) {
		const sm = actor.spellbook.getSpellMemorization(page.type, page.level);
		if (!sm || sm.SlotCount || sm.SlotCountWithBonus)
			throw new BinaryFormatError(`Invalid or duplicate CRE spell page ${page.type}:${page.level}`);
		sm.SlotCount = page.slotCount;
		sm.SlotCountWithBonus = page.slotCount; // :755–756 deliberately ignores Number2
		for (let j = known.length - 1; j >= 0; j--) {
			const spell = known[j];
			if (spell && spell.Type === sm.Type && spell.Level === sm.Level) {
				sm.knownSpells.push(spell);
				known[j] = null;
			}
		}
		for (let idx = 0; idx < page.memorizedCount; idx++) {
			const k = page.memorizedIndex + idx;
			if (k >= memorized.length)
				throw new BinaryFormatError(`CRE memorized spell index ${k} is out of bounds`);
			if (memorized[k]) {
				sm.memorizedSpells.push(memorized[k]);
				memorized[k] = null;
			} else log("warning", `Duplicate memorized spell(${k}) in creature!`);
		}
	}
	for (const spell of known)
		if (spell) log("warning", `Dangling known spell in creature: ${spell.SpellResRef}!`);
	for (const spell of memorized)
		if (spell) log("warning", `Dangling spell in creature: ${spell.SpellResRef}!`);
}

/** GetActor (CREImporter.cpp) — core base stats + identity from a parsed CRE. */

// SetupColor (CREImporter.cpp:761–799): random color indices (randcolr.2da row 0,
// cols 1..N) remap to a random gradient from that column; unknown indices fall back
// to the first column (browns). Cached like the upstream static randcolors map.
let randColorsCache = null;
function getRandColors(gameData) {
	if (randColorsCache !== null) return randColorsCache;
	const t = gameData?.loadTable?.("randcolr", true);
	if (!t || t.getRowCount() <= 1 || t.getColumnCount() === 0) {
		randColorsCache = false;
		return false;
	}
	const cols = t.getColumnCount();
	const rows = t.getRowCount();
	const map = new Map();
	for (let c = cols - 1; c !== 0; c--) {
		const index = t.queryFieldSigned(0, c);
		const grads = [];
		for (let r = 1; r < rows; r++) grads.push(t.queryFieldUnsigned(r, c));
		map.set(index, grads);
	}
	randColorsCache = map;
	return map;
}
function setupColor(stat, gameData) {
	const map = getRandColors(gameData);
	if (!map || map.size === 0) return stat;
	const firstIndex = Math.min(...map.keys());
	if (stat < firstIndex) return stat;
	let grads = map.get(stat);
	if (!grads) {
		Log(LogLevel.ERROR, "CREImporter", "Missing random color index in randcolr.2da: {}", stat); // CREImporter.cpp:792
		grads = map.get(firstIndex); // fall back to browns
	}
	return grads[RAND(0, grads.length - 1)];
}

// ── The IWD2 spell-book resolver: the list statics (CREImporter.cpp:27–31), the
// ── SpellEntry record (:35–99), the list helpers (:101–152, :342–436) and
// ── CREImporter::FindSpellType (:166–208).
//
// `Spellbook::LearnSpell` fetches this from the CRE importer itself —
// `GetImporter<ActorMgr>(IE_CRE_CLASS_ID)` (Spellbook.cpp:468–477, ActorMgr.h:19) — so the
// plugin is the owner of the law and the book asks for it by class id. The port's PluginMgr
// is not populated by boot, so this module registers `findSpellType` with
// `setFindSpellTypeResolver` at load and Spellbook reads it back by that one name (wave 19,
// W19-S3-01; the registry lives in Spellbook.js because importing this file from core would
// close a TDZ cycle — see the comment there).
//
// Everything below is process-wide state upstream, cleared only by ReleaseMemoryCRE at
// shutdown; `initSpellbook` fills it once and every reader runs off the same tables.

/** SpellEntry (CREImporter.cpp:35–99) — one spell's resref and its level per kit/book column. */
export class SpellEntry {
	constructor() {
		this.spell = "";
		/** kit/column → 0-based level (`AddLevel` stores level - 1). */
		this.kitAndLevel = new Map();
	}

	getSpell() {
		return this.spell;
	}

	/** FindSpell(level, kit) (:52–63) — the resref only for that exact level, else "". */
	findSpell(level, kit) {
		if (!this.kitAndLevel.has(kit)) return "";
		return this.kitAndLevel.get(kit) === level ? this.spell : "";
	}

	/** FindSpell(kit) (:66–73) — the 0-based level, or -1 when the kit has no entry. */
	findSpellLevel(kit) {
		return this.kitAndLevel.has(kit) ? this.kitAndLevel.get(kit) : -1;
	}

	/** Equals (:81–84). */
	equals(spl) {
		return resRefEquals(this.spell, spl);
	}

	setSpell(spl) {
		this.spell = spl;
	}

	/** AddLevel (:91–99) — level 0 means "not for this kit"; the stored level is 0-based. */
	addLevel(level, kit) {
		if (!level) return;
		this.kitAndLevel.set(kit, level - 1);
	}
}

/** innlist/snglist/shplist (`GetSpellTable`) and splList/domList/magList (`GetKitSpell`). */
let innlist = [];
let snglist = [];
let shplist = [];
let splList = [];
let domList = [];
let magList = [];

/** ReleaseMemoryCRE (CREImporter.cpp:331–340) — the statics' only reset, at shutdown. */
export function releaseMemoryCRE() {
	randColorsCache = null; // randcolors.clear()
	splList = [];
	domList = [];
	magList = [];
	innlist = [];
	snglist = [];
	shplist = [];
}
PluginMgr.Get().registerCleanup(releaseMemoryCRE); // PLUGIN_CLEANUP (CREImporter.cpp:2797); it was never registered

/** GetSpellTable (CREImporter.cpp:342–355) — the last column of a one-column resref list. */
function getSpellTable(tableRef, services) {
	const tab = services?.gameData?.loadTable?.(tableRef, true);
	if (!tab) return [];
	// `GetColumnCount() - 1` is uint32 and npos is 0xffffffff, so a table with no columns
	// returns from the `== npos` check (:347–348).
	const column = tab.getColumnCount() - 1;
	if (column < 0) return [];
	const count = tab.getRowCount();
	const list = new Array(count);
	for (let i = 0; i < count; i++) list[i] = tab.queryField(i, column);
	return list;
}

/** FindSpell (CREImporter.cpp:74–84) — the LAST matching entry in splList, or -1. */
function findSpellIndex(spellref) {
	let i = splList.length;
	while (i--) {
		if (splList[i]?.equals(spellref)) return i;
	}
	return -1;
}

/** GetKitSpell (CREImporter.cpp:358–403) — the level columns plus the resref in the last one.
 * `listspll` is indexed by its own row order; listmage/listdomn are aligned to `splList` by
 * resref lookup, so those two lists are always as long as `splList` (`:371–375`). */
function getKitSpell(tableRef, services) {
	const tab = services?.gameData?.loadTable?.(tableRef, true);
	if (!tab) return [];
	const lastCol = tab.getColumnCount() - 1; // the last column is not numeric (:364)
	// `lastCol < 1` covers the npos wrap too: `index_t` is uint32 and npos is 0xffffffff, so
	// upstream's `lastCol < 1` does NOT catch a table with no columns — it then queries column
	// 0xffffffff and gets the default (W19-S3-01 rule-21 guard: no unbounded column walk).
	if (lastCol < 1) {
		Log(LogLevel.ERROR, "CREImporter", "GetKitSpell: {} has no level columns — skipped", tableRef);
		return [];
	}
	const count = tab.getRowCount();
	const indexlist = tableRef === "listspll";
	// "needs to be the same size for the simple index lookup we do!" (:374)
	const list = new Array(indexlist ? count : splList.length).fill(null);
	for (let i = 0; i < count; i++) {
		const spellRef = tab.queryField(i, lastCol);
		let index;
		if (indexlist) {
			index = i;
		} else {
			// the table has disabled spells in it, with the first two chars replaced by '*'
			if (isStar(spellRef)) continue;
			index = findSpellIndex(spellRef);
			// upstream asserts here; -1 would write the array's last slot silently (rule 12)
			if (index === -1) {
				Log(
					LogLevel.ERROR,
					"CREImporter",
					"GetKitSpell: {} lists '{}', which is not in listspll — skipped",
					tableRef,
					spellRef,
				);
				continue;
			}
		}
		// IWD2's listdomn has SPWI903 twice (:390) — the first occurrence owns the entry
		let listItem = list[index];
		if (listItem === null || listItem === undefined) {
			listItem = new SpellEntry();
			listItem.setSpell(spellRef);
			list[index] = listItem;
		}
		for (let col = 0; col < lastCol; col++) {
			listItem.addLevel(tab.queryFieldSigned(i, col), col);
		}
	}
	return list;
}

/** InitSpellbook (CREImporter.cpp:406–422) — IWD2 only (`HAS_SPELLLIST`), and once. */
export function initSpellbook(services) {
	if (splList.length) return;
	if (!services?.hasFeature?.(GFFlags.HAS_SPELLLIST)) return;
	innlist = getSpellTable("listinnt", services);
	snglist = getSpellTable("listsong", services);
	shplist = getSpellTable("listshap", services);
	// listspll first: the other two are indexed by its rows (:417)
	splList = getKitSpell("listspll", services);
	magList = getKitSpell("listmage", services);
	domList = getKitSpell("listdomn", services);
}

/** IsInnate/IsSong/IsShape (CREImporter.cpp:101–136) — the index in the list, or -1. */
const listIndex = (list, name) => list.findIndex((ref) => resRefEquals(name, ref));

/** IsDomain (CREImporter.cpp:142–152) — the strict check: the domain column must hold this
 * exact level, or the spell is not a domain spell for that kit. */
function isDomain(name, level, kit) {
	for (let i = 0; i < splList.length; i++) {
		const dom = domList[i];
		if (dom?.equals(name)) {
			const lev = dom.findSpellLevel(kit);
			if (lev === -1 || lev !== level) return -1;
			return i;
		}
	}
	return -1;
}

/**
 * CREImporter::FindSpellType (CREImporter.cpp:166–208) — which IWD2 book a spell belongs to.
 *
 * `level` is an out-parameter upstream (`unsigned short&`, ActorMgr.h:19): the resolver may
 * overwrite it — with 0 while probing, with the table's level when it matches — and the
 * caller writes the answer back (`Spellbook.cpp:475` reads `spl->Level` afterwards). JS has
 * no references, so the pair travels as `{ type, level }`.
 *
 * @param {string} name the spell resref
 * @param {number} level the caller's 0-based level
 * @param {number} clsMask the book mask (one bit per book)
 * @param {number} kit the IE_KIT stat
 * @param {{gameData?: object, hasFeature?: (f: number) => boolean}} [services]
 * @returns {{type: number, level: number}}
 */
export function findSpellType(name, level, clsMask, kit, services) {
	initSpellbook(services);
	if (listIndex(snglist, name) >= 0) return { type: IE_IWD2_SPELL_SONG, level };
	if (listIndex(shplist, name) >= 0) return { type: IE_IWD2_SPELL_SHAPE, level };
	if (listIndex(innlist, name) >= 0) return { type: IE_IWD2_SPELL_INNATE, level };
	// no gui page for specialist spells, so they are skipped here (:172–177)
	// strict domain check first, or the laxer check below misclassifies (:179–187)
	// `std::log2(kit / 0x8000)`: an integer division, then the double log, then a cast to int.
	// kit < 0x8000 (no kit) divides to 0 and log2(0) is -inf, whose cast is UB upstream; every
	// sane result lands outside the table's columns, so no column matches — modelled as -1.
	const column = Math.trunc(kit / 0x8000);
	const kit2 = column > 0 ? Math.trunc(Math.log2(column)) : -1;
	if (isDomain(name, level, kit2) >= 0) return { type: IE_IWD2_SPELL_DOMAIN, level };

	// try harder for the rest (:190–206)
	let outLevel = 0;
	for (const spell of splList) {
		if (!spell?.equals(name)) continue;
		// iterate over table columns ("kits" — book types)
		for (let type = IE_IWD2_SPELL_BARD; type < IE_IWD2_SPELL_DOMAIN; type++) {
			if (!(clsMask & (1 << type))) continue;
			let level2 = spell.findSpellLevel(type);
			if (level2 === -1) {
				Log(
					LogLevel.ERROR,
					"CREImporter",
					"Spell ({} of type {}) found without a level set! Using 1!",
					name,
					type,
				);
				level2 = 0; // internal 0-indexed level
			}
			outLevel = level2 & 0xffff; // ieWord
			// FIXME (upstream :204): returning the first will misplace spells for multiclasses
			return { type, level: outLevel };
		}
	}

	Log(
		LogLevel.ERROR,
		"CREImporter",
		"Could not find spell ({}) booktype! {}, {}!",
		name,
		clsMask,
		kit,
	);
	return { type: IE_IWD2_SPELL_WIZARD, level: outLevel }; // pseudorandom fallback (:207)
}

// The ActorMgr the engine fetches by class id (`GetImporter<ActorMgr>(IE_CRE_CLASS_ID)`,
// Spellbook.cpp:469) is this module. Spellbook cannot import it (see the registry's comment
// there), so the plugin registers its law when it loads — CREImporter::CREImporter's
// InitSpellbook call (:423–425) has the same "the importer installs the resolver" shape.
setFindSpellTypeResolver(findSpellType);

/** The quick weapon slots as a character file lists them. */
const WEAPON_SLOTS_IN_FILE = [0, 1, 2, 3];
/**
 * Port deviation (rule 25; CHRSETS-1): Icewind Dale II writes its four weapon sets as pairs, main hand and off hand.
 * Upstream reads its saved games so (GAMImporter.cpp:360–369), but the eight slots of a character file in a row, and
 * each set but the first lands in the place of another.
 */
const WEAPON_SETS_IN_FILE = [0, 4, 1, 5, 2, 6, 3, 7];

const BG_CHR_HEADER_SIZE = 0x64;
/**
 * Port deviation: upstream declares 0x21c (CREImporter.cpp:533) but WriteChrHeader then writes
 * 0x224 bytes, so its CRE offset points 8 bytes short, into the reserved block, and its own
 * reader refuses the export. IESDP's CHR V2.2 page puts the CRE at 0x224 too.
 */
const IWD2_CHR_HEADER_SIZE = 0x224;

/** log2 as std::log2 then a static_cast<int> truncation (CREImporter.cpp:275, :291). */
const kitColumn = (kit, first) => Math.trunc(Math.log2(Math.trunc(kit / first)));

/**
 * ResolveSpellIndex (CREImporter.cpp:241–328) — an IWD2 spell-page index to its resref through
 * the six lists InitSpellbook loads. Returns "" when the index cannot be resolved.
 */
export function resolveSpellIndex(index, level, type, kit) {
	let limit = 1000000;
	switch (type) {
		case IE_IWD2_SPELL_INNATE:
			limit = innlist.length;
			break;
		case IE_IWD2_SPELL_SONG:
			limit = snglist.length;
			break;
		case IE_IWD2_SPELL_SHAPE:
			limit = shplist.length;
			break;
		case IE_IWD2_SPELL_DOMAIN:
			limit = splList.length;
			break;
		default:
			break;
	}
	if (level >= MAX_SPELL_LEVEL || index >= limit) return ""; // :261–263
	let useType = type;
	let useKit = kit;
	switch (type) {
		case IE_IWD2_SPELL_INNATE:
			return innlist[index] ?? "";
		case IE_IWD2_SPELL_SONG:
			return snglist[index] ?? "";
		case IE_IWD2_SPELL_SHAPE:
			return shplist[index] ?? "";
		case IE_IWD2_SPELL_DOMAIN: {
			useKit = kitColumn(kit, 0x8000); // :275 — 0x8000 is the first cleric kit
			const ret = domList[index]?.findSpell(level, useKit) ?? "";
			if (ret) return ret;
			// :282–284 — retry with wizard spells
			useKit = -1;
			useType = IE_IWD2_SPELL_WIZARD;
			break;
		}
		case IE_IWD2_SPELL_WIZARD: {
			if (index >= splList.length) break; // :287–289
			useKit = kitColumn(kit, 0x40); // :291 — 0x40 is the first mage kit
			const ret = magList[index]?.findSpell(level, useKit) ?? "";
			if (ret) return ret;
			break; // :297 fall through to the shared lookup
		}
		default:
			useKit = -1; // :300–302
			break;
	}
	// :306 — the type matches the table columns (0 bard … 6 wizard)
	const entry = splList[index];
	const ret = entry?.findSpell(level, useType) ?? "";
	if (!ret && entry) {
		// Port deviation (QUIETLOG-4): upstream calls it an error. The creatures of the game are made so, and the spell
		// is found below; one that is not found is told of by the caller.
		Log(
			LogLevel.DEBUG,
			"CREImporter",
			"Spell ({} of type {}) found at unexpected level ({})!",
			index,
			useType,
			level,
		); // :311
		const level2 = entry.findSpellLevel(useType);
		if (level2 === -1) {
			Log(LogLevel.DEBUG, "CREImporter", "Spell entry ({}) without any levels set!", index);
			return entry.getSpell(); // :314–316
		}
		const ret2 = entry.findSpell(level2, useType);
		if (ret2) {
			Log(LogLevel.DEBUG, "CREImporter", "The spell was found at level {}!", level2);
			return ret2;
		}
	}
	if (ret || useKit === -1) return ret; // :324–326
	// :328 error("Doing extra mage spell lookups!") is FATAL upstream; the port logs and
	// returns empty, which the caller reports as an unresolved index (rule 12).
	Log(LogLevel.FATAL, "CREImporter", "Doing extra mage spell lookups!");
	return "";
}

/**
 * GetIWD2Spellpage (CREImporter.cpp:1405–1465), applied: each record resolves through
 * resolveSpellIndex against the actor's kit, becomes a known spell, and `total` memorised
 * slots of which the first `memorized` are ready (Flags 1).
 * @param {Actor} actor
 * @param {{type:number, level:number, count:number, entries:Array<{index:number,total:number,memorized:number}>, slotCount:number, slotCountWithBonus:number}} page
 */
function getIWD2Spellpage(actor, page) {
	const { type, level, count } = page;
	const sm = actor.spellbook.getSpellMemorization(type, level);
	if (!sm || sm.SlotCount || sm.SlotCountWithBonus) {
		// :1413 asserts an unused page; the port refuses the page and says so (rule 12)
		Log(LogLevel.ERROR, "CREImporter", "GetIWD2Spellpage: page {}:{} already in use", type, level);
		return;
	}
	for (const entry of page.entries) {
		const resRef = resolveSpellIndex(entry.index, level, type, actor.BaseStats[IE.IE_KIT]);
		if (!resRef) {
			Log(
				LogLevel.ERROR,
				"CREImporter",
				"Unresolved spell index: {} level:{}, type: {}",
				entry.index,
				level + 1,
				type,
			); // :1420–1423
			continue;
		}
		sm.knownSpells.push(new CREKnownSpell(resRef, level, type));
		let total = entry.total;
		let memo = entry.memorized;
		// bound: memo and total only fall
		while (memo-- > 0) {
			if (total) total--;
			else {
				// :1435. Port deviation (QUIETLOG-9): an error upstream. A creature of the game's is made so.
				Log(LogLevel.MESSAGE, "CREImporter", "More spells still known than memorised.");
				break;
			}
			sm.memorizedSpells.push(new CREMemorizedSpell(resRef, 1));
		}
		// bound: total only falls
		while (total-- > 0) sm.memorizedSpells.push(new CREMemorizedSpell(resRef, 0));
	}
	// :1450–1464 — the domain book always has one slot when it lists anything
	const domain = type === IE_IWD2_SPELL_DOMAIN && count > 0;
	sm.SlotCount = domain ? 1 : page.slotCount & 0xffff;
	sm.SlotCountWithBonus = domain ? 1 : page.slotCountWithBonus & 0xffff;
}

/** Import/SeekCreHeader and ReadChrHeader (CREImporter.cpp:619–709). The embedded CRE's version
 * determines the quick-slot layout (SetupSlotCounts, :477–501). */
export function importCharacter({ name, bytes }, services, inParty, encoding = "windows-1252") {
	const header = new MemoryStream(name, bytes);
	if (!header.readRTrimString(8).startsWith("CHR ")) {
		return importCreature(parseCre({ name, bytes }), services, { inParty });
	}
	const actorName = new TextDecoder(encoding).decode(header.read(32)).split("\0", 1)[0];
	const offset = header.readDword();
	header.readDword(); // CRE size
	if (offset < BG_CHR_HEADER_SIZE || offset > bytes.length - 8) {
		throw new BinaryFormatError("Invalid embedded CRE offset", { file: name, offset });
	}
	const creature = parseCre({ name, bytes: bytes.subarray(offset) });
	return importCreature(creature, services, {
		inParty,
		character: { actorName, header, encoding },
	});
}

/** ReadChrHeader's V2_2 arm (CREImporter.cpp:659–695): innates and songs share the spell slots. */
function readIwd2ChrTail(stats, header, encoding) {
	for (const bookType of [0xff, 0xfe]) {
		for (let i = 0; i < 9; i++) {
			const spell = header.readResRef();
			if (!spell) continue;
			stats.QuickSpellBookType[i] = bookType;
			stats.QuickSpells[i] = spell;
		}
	}
	for (let i = 0; i < 9; i++) stats.QSlots[i + 3] = header.readDword() & 0xff;
	header.read(26);
	// Port deviation (data over GemRB, CREImporter.cpp:685–690; VOICECHR-1): the files of Icewind Dale II have the name of
	// the voice first ("HFM_") and its folder after it. Read the other way round, no ready-made hero had a voice.
	stats.SoundSet = header.readResRef();
	stats.SoundFolder = new TextDecoder(encoding).decode(header.read(32)).split("\0", 1)[0];
	for (let i = 0; i < stats.ExtraSettings.length; i++) stats.ExtraSettings[i] = header.readDword();
	header.read(64); // reserved
}

export function importCreature(
	parsed,
	services = {},
	{ deferItemExpiry = false, inParty = 0, character = null } = {},
) {
	if (!parsed) return null;
	const actor = new Actor(services);
	// GetActor(is_in_party) (CREImporter.cpp:813–816): the party slot is set before
	// the scripts bind (:277 reads it).
	actor.InParty = inParty & 0xff;
	const base = actor.BaseStats;

	// Ability scores (CREImporter.cpp:998–1004)
	base[IE.IE_STR] = parsed.strength;
	base[IE.IE_STREXTRA] = parsed.strengthExtra;
	base[IE.IE_INT] = parsed.intelligence;
	base[IE.IE_WIS] = parsed.wisdom;
	base[IE.IE_DEX] = parsed.dexterity;
	base[IE.IE_CON] = parsed.constitution;
	base[IE.IE_CHR] = parsed.charisma;

	// Identity / alignment (CREImporter.cpp:1059–1066)
	base[IE.IE_EA] = parsed.ea;
	base[IE.IE_GENERAL] = parsed.general;
	base[IE.IE_RACE] = parsed.race;
	base[IE.IE_CLASS] = parsed.class;
	base[IE.IE_SPECIFIC] = parsed.specific;
	base[IE.IE_SEX] = parsed.sex;
	base[IE.IE_ALIGNMENT] = parsed.alignment;
	base[IE.IE_KIT] = parsed.kit;

	// Vitals / level / appearance
	// CREImporter.cpp:829–848: initial state is authoritative even with
	// positive HP (eg. AR0602's DSTHIEF corpses). Preserve the signed XP-value
	// death sentinel as well; InitStatsOnLoad then selects TWITCH and deactivates.
	base[IE.IE_MC_FLAGS] = parsed.flags ?? 0;
	// CREImporter.cpp:830–836 — V2.2 keeps the dword aside (ignoredFields.iwd2XPValue) and
	// never sets IE_XPVALUE: IWD2 answers XP with IE_CR.
	const iwd2 = parsed.version === CRE_V2_2 ? parsed.iwd2 : null;
	if (!iwd2) base[IE.IE_XPVALUE] = parsed.xpValue ?? 0;
	base[IE.IE_XP] = parsed.xp ?? 0;
	base[IE.IE_GOLD] = parsed.gold ?? 0;
	base[IE.IE_STATE_ID] = parsed.state ?? 0;
	if (parsed.hp <= 0 && (base[IE.IE_XPVALUE] | 0) < 0) base[IE.IE_STATE_ID] |= IE.STATE_DEAD;
	base[IE.IE_HITPOINTS] = parsed.hp;
	base[IE.IE_MAXHITPOINTS] = parsed.maxHp;
	base[IE.IE_LEVEL] = parsed.level;
	base[IE.IE_LEVEL2] = parsed.level2 ?? 0; // GetActorBG (CREImporter.cpp:1354–1356)
	base[IE.IE_LEVEL3] = parsed.level3 ?? 0;
	base[IE.IE_MORALE] = parsed.morale;
	base[IE.IE_MORALEBREAK] = parsed.moraleBreak ?? 0; // :1365–1367
	base[IE.IE_HATEDRACE] = parsed.racialEnemy ?? 0;
	base[IE.IE_MORALERECOVERYTIME] = parsed.moraleRecovery ?? 0;
	// CREImporter.cpp:865–872: a V1.0 body with TotSCEFF set is BG2's "fake" V1.1. The version is
	// derived from the parsed signature, not from the flag alone, so V2.2 (or a later V9.0) can
	// never masquerade as V1.0 in the writer's layout switch (see packages/engine-docs/mechanics/resources/cre-v2-2.md).
	// A record built by hand (unit fixtures, `importCreature({strength, hp, …})`) carries no
	// signature; the only layout such a body can be is the decoded one, so it takes V1.0's rule.
	actor.creVersion = creVersionFromSignature(parsed.version ?? CRE_V1_0, parsed.totSceff);
	// fields GemRB keeps only to write them back (CREImporter.cpp:1358,1388–1393)
	actor.ignoredFields = {
		IgnoredGender: parsed.sexByte ?? 0,
		saveGlobalID: parsed.globalId ?? 0,
		savelocalID: parsed.localId ?? 0,
		origScriptName: parsed.scriptName ?? "",
	};
	if (parsed.version === CRE_V2_2 && parsed.iwd2) {
		// kept only to write them back (Actor.h:339–359; CREImporter.cpp:830–836, :1524, :1586,
		// :1595, :1599)
		Object.assign(actor.ignoredFields, {
			iwd2XPValue: parsed.xpValue ?? 0,
			iwd2DRLevel: parsed.iwd2.drLevel,
			unknownIWDByte1: parsed.iwd2.unknownIWDByte1,
			IWDAutoSaveLoc: parsed.iwd2.autoSaveLoc,
			IWDUnknowns: parsed.iwd2.unknowns,
		});
	}
	const pst = actor.creVersion === CREVersion.V1_2 ? parsed.pst : null;
	if (pst) {
		// GetActorPST keeps these only to write them back (Actor.h:343–349; CREImporter.cpp:1018–1054)
		Object.assign(actor.ignoredFields, {
			pstBG1colors: [...(parsed.colors ?? [0, 0, 0, 0, 0, 0, 0])],
			pstDwords: pst.dwords,
			pstOverlayOffset: pst.overlayOffset,
			pstPersonalSpace: pst.personalSpace,
			pstColorBytes: pst.colorBytes,
			pstWord1: pst.word1,
			pstWord2: pst.word2,
			// Port addition: the signature and item-table size a PST:EE "CRE V1.1" was read with,
			// so it is written back in the form it came in (see CRE_V1_1_PSTEE, EE-RES-1).
			pstSignature: parsed.version,
		});
	}
	base[IE.IE_ANIMATION_ID] = parsed.animId;

	// Body colors → the IE_COLORS stat range (CREImporter.cpp:853–862): the 7
	// gradient bytes (metal/minor/major/skin/leather/armor/hair) feed the paperdoll
	// palette (CharAnimations SetupPaperdollColours). The hair byte lands in
	// IE_COLORS+6, the stat IE_COLORCOUNT shares; only PST keeps a colour count there.
	// V1.2 keeps these bytes aside (:854) and reads its colours from 0x2e4 below.
	for (let i = 0; i < 7 && !pst; i++) {
		let t = setupColor(parsed.colors?.[i] ?? 0, services.gameData);
		t |= t << 8;
		t |= t << 16;
		base[IE.IE_COLORS + i] = t;
	}

	// Combat stats (GetActorBG, CREImporter.cpp:1290–1339). The 0x46 word is
	// skipped upstream ("last computed value"); the 0x48 word feeds AC.SetNatural.
	base[IE.IE_REPUTATION] = parsed.reputation ?? 0;
	base[IE.IE_HIDEINSHADOWS] = parsed.hideInShadows ?? 0;
	actor.AC.SetNatural(parsed.naturalAc ?? 0);
	base[IE.IE_ACCRUSHINGMOD] = parsed.acMods?.[0] ?? 0;
	base[IE.IE_ACMISSILEMOD] = parsed.acMods?.[1] ?? 0;
	base[IE.IE_ACPIERCINGMOD] = parsed.acMods?.[2] ?? 0;
	base[IE.IE_ACSLASHINGMOD] = parsed.acMods?.[3] ?? 0;
	actor.ToHit.SetBase(parsed.thac0 ?? 0); // ieByteSigned, stored raw (CombatInfo.cpp:228)
	// APR: the stored byte ×2, >10 → −11 fold, kept as an unsigned byte
	// (CREImporter.cpp:1306–1309) — the ×2 encoding InitRound halves.
	let apr = (parsed.numAttacks ?? 0) * 2;
	if (apr > 10) apr -= 11;
	base[IE.IE_NUMBEROFATTACKS] = apr & 0xff;
	const saveStats = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	(parsed.saves ?? []).forEach((v, i) => {
		if (saveStats[i] !== undefined) base[saveStats[i]] = v;
	});
	const resistStats = [
		IE.IE_RESISTFIRE,
		IE.IE_RESISTCOLD,
		IE.IE_RESISTELECTRICITY,
		IE.IE_RESISTACID,
		IE.IE_RESISTMAGIC,
		IE.IE_RESISTMAGICFIRE,
		IE.IE_RESISTMAGICCOLD,
		IE.IE_RESISTSLASHING,
		IE.IE_RESISTCRUSHING,
		IE.IE_RESISTPIERCING,
		IE.IE_RESISTMISSILE,
	];
	(parsed.resistances ?? []).forEach((v, i) => {
		if (resistStats[i] !== undefined) base[resistStats[i]] = v;
	});
	const skillStats = [
		// PST's first skill byte counts unused proficiency points (CREImporter.cpp:974)
		pst ? IE.IE_FREESLOTS : IE.IE_DETECTILLUSIONS,
		IE.IE_SETTRAPS,
		IE.IE_LORE,
		IE.IE_LOCKPICKING,
		IE.IE_STEALTH,
		IE.IE_TRAPS,
		IE.IE_PICKPOCKET,
		IE.IE_FATIGUE,
		IE.IE_INTOXICATION,
		IE.IE_LUCK,
	];
	(parsed.skills ?? []).forEach((v, i) => {
		if (skillStats[i] !== undefined) base[skillStats[i]] = v;
	});
	// 21 proficiency bytes (CREImporter.cpp:1349–1351). The record keeps the 21st apart
	// as turnUndead; GemRB stores it in IE_UNDEADLEVEL, the 21st proficiency stat
	// (ie_stats.h:360), while the turn-undead level is derived from class levels.
	(parsed.proficiencies ?? []).forEach((v, i) => {
		base[IE.IE_PROFICIENCYBASTARDSWORD + i] = v;
	});
	base[IE.IE_UNDEADLEVEL] = parsed.turnUndead ?? 0;
	base[IE.IE_TRACKING] = parsed.tracking ?? 0;
	// GetActorBG (CREImporter.cpp:1343–1346) restores all 100 verbal slots.
	// Actor's verbal methods use signed -1 for ieStrRef::INVALID.
	// V2.2 stores 64 (CREImporter.cpp:1519–1521); the rest keep the actor's default.
	const strrefCount = iwd2 ? CRE_V2_2_STRREF_COUNT : CRE_STRREF_COUNT;
	parsed.strrefs?.forEach((ref, index) => {
		if (index < strrefCount) actor.StrRefs[index] = ref === 0xffffffff ? -1 : ref;
	});

	// CREImporter.cpp:827–828 — the voodoo ranges are not stored in the CRE.
	base[IE.IE_VISUALRANGE] = Scriptable.VOODOO_VISUAL_RANGE;
	base[IE.IE_DIALOGRANGE] = VOODOO_DIALOG_RANGE;

	if (pst) {
		// GetActorPST (CREImporter.cpp:1025–1073), after the voodoo ranges (:827–828), so PST's dialog range wins
		base[IE.IE_XP_MAGE] = pst.xpMage;
		base[IE.IE_XP_THIEF] = pst.xpThief;
		for (let i = 0; i < 10; i++) base[IE.IE_INTERNAL_0 + i] = pst.internals[i];
		actor.DeathCounters = [...pst.deathCounters];
		base[IE.IE_DIALOGRANGE] = pst.dialogRange;
		base[IE.IE_COLORCOUNT] = pst.colorCount;
		actor.AppearanceFlags = pst.appearanceFlags;
		// the seven colour words overwrite the BG1 colour range, but not IE_COLORCOUNT (:1041–1050)
		for (let i = 0; i < 7; i++) base[IE.IE_COLORS + i] = pst.colors[i];
		base[IE.IE_COLORCOUNT] = pst.colorCount;
		base[IE.IE_SPECIES] = pst.species;
		base[IE.IE_TEAM] = pst.team;
		base[IE.IE_FACTION] = pst.faction;
		actor.KillVar = makeVariable(pst.killVar); // :1073
		actor.IncKillVar = "";
	}

	if (iwd2) {
		// GetActorIWD2 (CREImporter.cpp:1467–1685), after GetActor's shared part. The BG combat
		// block above wrote zeros from the unset V1 fields; these writes replace them in the
		// oracle's order, so a stat the oracle reads twice (IE_HIDEINSHADOWS) keeps the second.
		actor.AC.SetNatural(iwd2.naturalAc);
		actor.ToHit.SetBase(iwd2.toHit);
		for (const [stat, value] of iwd2.stats) base[stat] = value;
		actor.SetDeathVar = iwd2.setDeathVar; // :1584
		actor.IncKillCount = iwd2.incKillCount; // :1585
		actor.KillVar = makeVariable(iwd2.killVar); // :1590–1592
		actor.IncKillVar = makeVariable(iwd2.incKillVar); // :1593–1594
	}

	// Identity carried for the later TLK / script / dialog wiring (CREImporter.cpp:817–826).
	actor.LongStrRef = parsed.longStrRef === 0xffffffff ? -1 : parsed.longStrRef;
	actor.ShortStrRef = actor.LongStrRef;
	if (parsed.shortStrRef !== 0xffffffff) actor.ShortStrRef = parsed.shortStrRef;
	// GetActor portrait transforms (CREImporter.cpp:876–889): EE rewrites the small
	// portrait's last byte to 'S'; non-EE defaults empty portraits to "NONE".
	const ee = (services.hasFeature ?? coreHasFeature)(GFFlags.HAS_EE_EFFECTS);
	actor.SmallPortrait = parsed.smallPortrait ?? "";
	actor.LargePortrait = parsed.largePortrait ?? "";
	if (ee) {
		if (actor.SmallPortrait !== "" && actor.SmallPortrait.toUpperCase() !== "NONE") {
			actor.SmallPortrait = actor.SmallPortrait.slice(0, -1) + "S";
		}
	} else {
		// CREImporter.cpp:883–888 — V2.2 leaves an empty portrait empty
		if (actor.SmallPortrait === "" && !iwd2) actor.SmallPortrait = "NONE";
		if (actor.LargePortrait === "" && !iwd2) actor.LargePortrait = "NONE";
	}
	// Warm the TLK name cache so the sync getName seam resolves the display name
	// (e.g. "Irenicus") rather than falling back to the script name ("CSJon").
	// Fire-and-forget: dynamically created creatures (CreateCreature) resolve next frame.
	// r1684 W10-PLG-16: the rejections were swallowed (`?.catch?.(() => {})`), so a
	// failing TLK warm-up was invisible (rule 12); log it with the strref instead.
	const warmStringCache = (strRef) => {
		services.prefetchString?.(strRef)?.catch?.((err) => {
			Log(
				LogLevel.WARNING,
				"CREImporter",
				"TLK prefetch failed for strref {}: {}",
				strRef,
				err?.message ?? err,
			);
		});
	};
	warmStringCache(actor.LongStrRef);
	warmStringCache(actor.ShortStrRef);
	// ReadDialog (CREImporter.cpp:802–810): "NONE" (case-insensitive) resets empty.
	actor.setDialog((parsed.dialogResRef ?? "").toUpperCase() === "NONE" ? "" : parsed.dialogResRef);
	// Scriptable::SetScriptName (Scriptable.cpp:83–87) copies an ieVariable, which is never
	// absent: a CRE with an all-NUL scripting-name block stores the empty string, not
	// undefined. Assigning `undefined` here left every nameless creature (most monsters) with
	// a null name, and the first `.toLowerCase()` on it — AREImporter.cpp:1150's Troll_11 hack,
	// Game.cpp's FindNPC(name) and Matching.cpp's checks — threw (found-issues 2026-12-07).
	actor.scriptName = parsed.scriptName ?? "";
	actor.creScripts = parsed.scripts;
	actor.XP = parsed.xp;
	actor.Gold = parsed.gold;

	// ReadScript ×5 (CREImporter.cpp:1012–1016): override/class/race/general/default
	// land in the SCR_* slots (Scriptable.h:33–40). The BCS bytes must already be
	// cached (boot prefetchCreature); without a script runtime the slots stay empty.
	if (services.scriptRuntime) {
		const slots = [
			0 /* SCR_OVERRIDE */, 4 /* SCR_CLASS */, 5 /* SCR_RACE */, 6 /* SCR_GENERAL */,
			7 /* SCR_DEFAULT */,
		];
		// V2.2 also reads SCR_SPECIFICS and SCR_AREA first (CREImporter.cpp:1522–1523)
		if (iwd2) {
			actor.setScript(iwd2.specificsScript, SCR.SPECIFICS, actor.InParty !== 0);
			actor.setScript(iwd2.areaScript, SCR.AREA, actor.InParty !== 0);
		}
		parsed.scripts.forEach((ref, i) => {
			actor.setScript(ref, slots[i], actor.InParty !== 0);
		});
	}

	// CREImporter.cpp:919–927: saved effects precede inventory and spellbooks.
	// Append directly to the owned queue, preserving saved timing and order;
	// these are not newly cast effects and must not pass through AddAllEffects.
	// Upstream guards ReadEffects on core->IsAvailable(IE_EFF_CLASS_ID) and logs
	// an ERROR otherwise (:922–924); the EFF importer is compiled into the engine,
	// so the services seam defaults to available.
	if (services.isAvailable ? services.isAvailable(SClassID.IE_EFF_CLASS_ID) : true) {
		if (parsed.effects?.length) {
			actor.fxqueue ??= new EffectQueue();
			actor.fxqueue.setOwner(actor);
			// Port deviation (owner directive 2026-12-16, SL39-F1): registered as restored,
			// so the first-area equipping block that SetMap re-applies (Actor.cpp:5138–5172)
			// can recognise the copy the save already carries instead of appending a
			// duplicate — see EffectQueue.claimSavedEffects and Effect.savedSignature.
			for (const entry of parsed.effects) {
				const fx = importEffect(decodeCreEffect(entry.bytes), services);
				// LOCALS-1: revive the variables an older save stored as spent (see isSpentVariable).
				if (isSpentVariable(fx)) fx.TimingMode = FX_DURATION.INSTANT_PERMANENT;
				actor.fxqueue.addSavedEffect(fx);
			}
		}
	} else {
		services.log?.("ERROR", "CREImporter: Effect importer is unavailable!"); // CREImporter.cpp:923
	}

	// ReadInventory (CREImporter.cpp:1092–1149) fills the actor's own creature inventory
	// (Actor.cpp:267–270 value member) and sizes the slot array: BG2/BG1 CRE V1_0 uses
	// inventorySize 38 (CREImporter.cpp:902), PST's V1.2 46 (:896–898), +1 for the fist slot.
	// PST:EE's "CRE V1.1" stores 38 (see CRE_V1_1_PSTEE).
	const inventorySize = creItemSlotCount(parsed.version ?? CRE_V1_0);
	actor.inventory.setSlotCount(inventorySize + 1);

	// ReadInventory: the slot→item indices, then the equipped slot/header words
	// (parseCre carries them after the slots). The fist slot isn't saved —
	// slot i maps to QuerySlot(i+1) (CREImporter.cpp:1132).
	const slotIndices = parsed.itemSlots ?? [];
	const rawEq = slotIndices[inventorySize] ?? 0xffff;
	let eqslot = rawEq > 0x7fff ? rawEq - 0x10000 : rawEq; // ieWordSigned
	// CREImporter.cpp:1114–1117 — IWD2 stores the weapon-set slot doubled; translate it back
	if (iwd2 && eqslot > 0 && eqslot <= 6) eqslot = Math.trunc(eqslot / 2);
	const eqheader = slotIndices[inventorySize + 1] ?? 0;
	actor.inventory.setEquipped(eqslot, eqheader);
	const readSvc = readItemServices(services);
	// Interface.cpp:3235–3239, GAMImporter.cpp:198–200. GAM actors are staged before
	// the saved clock is installed; Game::ResolveItemExpiry runs after roster import.
	if (deferItemExpiry) readSvc.game = null;
	const items = parsed.items ?? [];
	for (let i = 0; i < inventorySize; i++) {
		const idx = slotIndices[i];
		if (idx === undefined || idx === 0xffff) continue;
		if (idx >= items.length) {
			// A creature without any item loses none: two dead acolytes of IWD:EE have such a leftover (QUIETLOG-1).
			services.log?.(
				items.length ? "ERROR" : "MESSAGE",
				`CREImporter: Invalid item index (${idx}) in ${actor.getScriptName() || "creature"}!`,
			); // CREImporter.cpp:1123–1126
			continue;
		}
		const it = items[idx];
		const raw = new CREItem();
		raw.ItemResRef = it.resRef;
		raw.Expired = it.expiredDays ?? 0;
		raw.Usages = [it.charge1 ?? 0, it.charge2 ?? 0, it.charge3 ?? 0];
		raw.Flags = it.flags ?? 0;
		// core->ReadItem (CREImporter.cpp:1132): random treasure, gold roll, SanitizeItem
		const creItem = readItem(raw, readSvc);
		// CREImporter.cpp:1137 repeats the index error on null. The resolver owns missing-item
		// errors, and an authored no_drop also returns null, so only the bounds check logs here.
		if (!creItem) continue;
		const slot = services.querySlot ? services.querySlot(i + 1) : i + 1;
		actor.inventory.setSlotItem(creItem, slot);
	}
	// CREImporter.cpp:1143–1148 — creatures with no equipped slot get the best melee
	// weapon equipped (which also caches weaponInfo); the first AttackCore pass does
	// the same lazily for the rest (GetWeapon null → EquipBestWeapon).
	if (eqslot === -1) {
		actor.inventory.setEquipped(0, eqheader);
		if (services.game) actor.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
	}

	readSpellbook(actor, parsed, services.log);
	if (iwd2) {
		initSpellbook(services); // the importer's constructor (:424–426) loads the lists first
		for (const page of iwd2.pages) getIWD2Spellpage(actor, page);
	}
	if (character) {
		const { actorName, header, encoding } = character;
		actor.createStats();
		if (actorName) actor.setName(actorName, 0);
		const stats = actor.PCStats;
		// SetupSlotCounts (:477–501): IWD2 has 8 weapon and 9 spell quick slots
		const weapons = iwd2 ? WEAPON_SETS_IN_FILE : WEAPON_SLOTS_IN_FILE;
		const spells = iwd2 ? 9 : 3;
		for (const i of weapons) stats.QuickWeaponSlots[i] = header.readWord();
		for (const i of weapons) stats.QuickWeaponHeaders[i] = header.readWord();
		for (let i = 0; i < spells; i++) stats.QuickSpells[i] = header.readResRef();
		if (iwd2) {
			for (let i = 0; i < spells; i++) stats.QuickSpellBookType[i] = header.readByte();
			header.read(1); // null terminator (:647)
		}
		for (let i = 0; i < 3; i++) stats.QuickItemSlots[i] = header.readWord();
		for (let i = 0; i < 3; i++) stats.QuickItemHeaders[i] = header.readWord();
		if (iwd2) readIwd2ChrTail(stats, header, encoding);
	}

	// InitStatsOnLoad (CREImporter.cpp:933 -> Actor.cpp:6217): SetAnimationID derives the
	// movement rate + walkScale, sets the spawn stance, builds derived stats and mirrors
	// base -> modified. Needs createCharAnimations + gameData services (boot wiring).
	actor.initStatsOnLoad();
	return actor;
}

const FAKE_VARIABLE_OPCODE = 187;
const FAKE_VARIABLE_MARKER = 1;
const INVALID_STRREF = 0xffffffff;
const byte = (v) => v & 0xff;
const signedByte = (v) => (v << 24) >> 24;
const signedWord = (v) => (v << 16) >> 16;

/** WriteVariable: a 32-byte, NUL-padded name. */
function variableBytes(name, upper = false) {
	const w = new ByteWriter();
	writeFixed(w, upper ? name.toUpperCase() : name, 32);
	return w.build();
}

/** PutEffects, the V1 (TotSCEFF 0) branch (CREImporter.cpp:2521–2540). */
function putEffectV1(fx) {
	const w = new ByteWriter();
	w.u16(fx.Opcode).u8(fx.Target).u8(fx.Power);
	w.u32(fx.Parameter1).u32(fx.Parameter2);
	w.u8(fx.TimingMode).u8(fx.Resistance).u32(fx.Duration);
	w.u8(fx.ProbabilityRangeMax).u8(fx.ProbabilityRangeMin);
	w.resRef(fx.Resource ?? "");
	w.u32(fx.DiceThrown).u32(fx.DiceSides).u32(fx.SavingThrowType).u32(fx.SavingThrowBonus);
	w.pad(4); // isvariable
	return w.build();
}

/**
 * A variable record that has already been copied into the creature's locals. Port deviation (owner
 * directive 2026-12-23, LOCALS-1): `Effect::Persistent` keeps it (Effect.cpp:152–158) and PutEffects
 * writes it with its spent timing, which the next load refuses to apply (EffectQueue.cpp:1132). A
 * creature saved twice before its map's clean-up ran (Map.cpp:502, 570) therefore lost every local.
 * The locals table is the truth once the record ran, so the writer drops it and writes the local.
 */
function isSpentVariable(fx) {
	return fx.Opcode === FAKE_VARIABLE_OPCODE && fx.TimingMode === FX_DURATION.JUST_EXPIRED;
}

/** PutVariables (CREImporter.cpp:2546–2593): a local as a FAKE_VARIABLE_OPCODE effect. */
function putVariable(name, value) {
	const w = new ByteWriter();
	w.pad(8).u32(FAKE_VARIABLE_OPCODE).pad(8); // type, power
	w.u32(value).pad(4); // param #1, #2
	w.u32(1); // timing: HoW asserts it is nonzero, even for variables
	w.pad(32); // duration, chance, resource, dices, saves
	w.u32(FAKE_VARIABLE_MARKER).pad(92);
	w.bytes(variableBytes(name, true)).pad(72);
	return w.build();
}

/**
 * GetStoredFileSize + PutActor for BG1/BG2 creatures (CREImporter.cpp:1821–2317,2438–2593,
 * 2625–2786): the live actor as the record serializeCre lays out, so the CRE layout
 * stays in one writer.
 * @param {import("../../core/Scriptable/Actor.js").Actor} actor
 * @param {{ gameData?: object, querySlot?: (row: number) => number,
 *   hasFeature?: (flag: number) => boolean }} [services]
 * @returns {Cre}
 */
export function exportCreature(actor, services = {}) {
	const version = actor.creVersion;
	const isIwd2 = version === CREVersion.V2_2;
	if (
		version !== CREVersion.V1_0 &&
		version !== CREVersion.V1_1 &&
		version !== CREVersion.V1_2 &&
		!isIwd2
	) {
		Log(LogLevel.ERROR, "CREImporter", "exportCreature: no writer for CREVersion {}", version);
		throw new UnsupportedFormatError(`Cannot write CRE version ${version}`);
	}
	const isPst = version === CREVersion.V1_2;
	const hasFeature = services.hasFeature ?? coreHasFeature;
	const base = actor.BaseStats;
	const cre = new Cre();
	const ignoredPst = actor.ignoredFields ?? {};
	// PutHeader's signature (CREImporter.cpp:2020–2025); a PST:EE "CRE V1.1" keeps its own.
	if (isIwd2) cre.version = CRE_V2_2;
	if (isPst) cre.version = ignoredPst.pstSignature === CRE_V1_1_PSTEE ? CRE_V1_1_PSTEE : CRE_V1_2;

	// effects and locals decide the effect format (GetStoredFileSize, :1900–1941)
	// the port creates an actor's queue with its first effect; GemRB's always exists
	const queue = actor.fxqueue;
	const saved = [];
	for (let it = queue?.getNextSavedEffect(0); it; it = queue.getNextSavedEffect(it.next))
		if (!isSpentVariable(it.effect)) saved.push(it.effect);
	const varEffects = (queue?.effects ?? []).filter(
		(fx) => fx.Opcode === FAKE_VARIABLE_OPCODE && !isSpentVariable(fx),
	);
	let variablesCount = actor.locals.size;
	// dead actors will have the effect, but since it was never executed, no var in locals
	if (variablesCount > 0) variablesCount -= varEffects.length;
	// GetStoredFileSize (CREImporter.cpp:1834–1848): V1.1 writes V2 effects, V1.0 and V1.2 V1 ones
	let totSceff = version === CREVersion.V1_1 || isIwd2 ? 1 : 0; // V2.2: :1853
	if (variablesCount || varEffects.length) totSceff = 1;

	// PutHeader (:2016–2284)
	cre.longStrRef = (actor.LongStrRef ?? INVALID_STRREF) >>> 0;
	cre.shortStrRef = (actor.ShortStrRef ?? INVALID_STRREF) >>> 0;
	cre.flags = base[IE.IE_MC_FLAGS] >>> 0;
	// V2.2 writes back the dword it kept aside; IE_XPVALUE holds the CR there (:2029–2033)
	cre.xpValue = (isIwd2 ? (ignoredPst.iwd2XPValue ?? 0) : base[IE.IE_XPVALUE]) >>> 0;
	cre.xp = base[IE.IE_XP] >>> 0;
	cre.gold = base[IE.IE_GOLD] >>> 0;
	cre.state = base[IE.IE_STATE_ID] >>> 0;
	// decrease the hp back to the one without constitution bonus
	cre.hp = signedWord(base[IE.IE_HITPOINTS] - actor.conHitPoints(false));
	cre.maxHp = base[IE.IE_MAXHITPOINTS] & 0xffff;
	cre.animId = base[IE.IE_ANIMATION_ID] >>> 0;
	// PST writes back the bytes it kept aside (CREImporter.cpp:2044–2049)
	cre.colors = Array.from({ length: 7 }, (_, i) =>
		byte(isPst ? (ignoredPst.pstBG1colors?.[i] ?? 0) : base[IE.IE_COLORS + i]),
	);
	cre.totSceff = totSceff;
	// see the read: this just ensures save compatibility
	let smallPortrait = actor.SmallPortrait ?? "";
	const largePortrait = actor.LargePortrait ?? "";
	// CREImporter.cpp:2058 — `*LargePortrait.rbegin() != 'M'` is a raw byte
	// compare (case-sensitive); `SmallPortrait != "NONE"` is a ResRef strnicmp.
	if (
		hasFeature(GFFlags.HAS_EE_EFFECTS) &&
		!largePortrait.endsWith("M") &&
		smallPortrait.toUpperCase() !== "NONE" &&
		smallPortrait // guards upstream's UB on an empty SmallPortrait
	)
		smallPortrait = `${smallPortrait.slice(0, -1)}M`;
	cre.smallPortrait = smallPortrait;
	cre.largePortrait = largePortrait;
	cre.reputation = byte(base[IE.IE_REPUTATION]);
	cre.hideInShadows = byte(base[IE.IE_HIDEINSHADOWS]);
	cre.naturalAc = signedWord(actor.AC.GetNatural());
	cre.effectiveAc = cre.naturalAc;
	cre.acMods = [
		IE.IE_ACCRUSHINGMOD,
		IE.IE_ACMISSILEMOD,
		IE.IE_ACPIERCINGMOD,
		IE.IE_ACSLASHINGMOD,
	].map((stat) => signedWord(base[stat]));
	cre.thac0 = signedByte(actor.ToHit.GetBase());
	let apr = byte(base[IE.IE_NUMBEROFATTACKS]);
	// CREImporter.cpp:2083
	if (!isIwd2 && actor.InParty && actor.hasPlayerClass()) {
		// not setting to 2 just in case they got a permanent APR change applied
		const extra = actor.getStyleExtraAPR().apr;
		apr = byte(apr - (2 * (actor.isDualWielding() ? 1 : 0) + extra));
		// CREImporter.cpp:2088–2090 — upstream reports the value it had to normalise, on the
		// path that writes the CRE (`PutActor` via Interface::WriteCharacter), with the
		// halved figure it is about to store.
		if (apr !== 2)
			Log(
				LogLevel.DEBUG,
				"CREImporter",
				"Detected creature '{}' with uncommon APR: {}",
				actor.getName(),
				Math.trunc(apr / 2),
			);
	}
	cre.numAttacks = apr & 1 ? Math.trunc(apr / 2) + 6 : Math.trunc(apr / 2);
	cre.saves = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	].map((stat) => signedByte(base[stat]));
	cre.resistances = [
		IE.IE_RESISTFIRE,
		IE.IE_RESISTCOLD,
		IE.IE_RESISTELECTRICITY,
		IE.IE_RESISTACID,
		IE.IE_RESISTMAGIC,
		IE.IE_RESISTMAGICFIRE,
		IE.IE_RESISTMAGICCOLD,
		IE.IE_RESISTSLASHING,
		IE.IE_RESISTCRUSHING,
		IE.IE_RESISTPIERCING,
		IE.IE_RESISTMISSILE,
	].map((stat) => signedByte(base[stat]));
	cre.skills = [
		isPst ? IE.IE_FREESLOTS : IE.IE_DETECTILLUSIONS, // CREImporter.cpp:2127–2131
		IE.IE_SETTRAPS,
		IE.IE_LORE,
		IE.IE_LOCKPICKING,
		IE.IE_STEALTH,
		IE.IE_TRAPS,
		IE.IE_PICKPOCKET,
		IE.IE_FATIGUE,
		IE.IE_INTOXICATION,
	].map((stat) => byte(base[stat]));
	cre.skills.push(signedByte(base[IE.IE_LUCK]));
	cre.proficiencies = Array.from({ length: 20 }, (_, i) =>
		byte(base[IE.IE_PROFICIENCYBASTARDSWORD + i]),
	);
	cre.turnUndead = byte(base[IE.IE_UNDEADLEVEL]); // the 21st proficiency byte
	cre.tracking = byte(base[IE.IE_TRACKING]);
	cre.strrefs = Uint32Array.from(
		{ length: CRE_STRREF_COUNT },
		(_, i) => (actor.StrRefs[i] ?? -1) >>> 0,
	);
	cre.level = byte(base[IE.IE_LEVEL]);
	cre.level2 = byte(base[IE.IE_LEVEL2]);
	cre.level3 = byte(base[IE.IE_LEVEL3]);
	const ignored = actor.ignoredFields ?? {};
	cre.sexByte = byte(ignored.IgnoredGender ?? 0);
	cre.strength = byte(base[IE.IE_STR]);
	cre.strengthExtra = byte(base[IE.IE_STREXTRA]);
	cre.intelligence = byte(base[IE.IE_INT]);
	cre.wisdom = byte(base[IE.IE_WIS]);
	cre.dexterity = byte(base[IE.IE_DEX]);
	cre.constitution = byte(base[IE.IE_CON]);
	cre.charisma = byte(base[IE.IE_CHR]);
	cre.morale = byte(base[IE.IE_MORALE]);
	cre.moraleBreak = byte(base[IE.IE_MORALEBREAK]);
	cre.racialEnemy = byte(base[IE.IE_HATEDRACE]);
	cre.moraleRecovery = byte(base[IE.IE_MORALERECOVERYTIME]);
	cre.kit = base[IE.IE_KIT] >>> 0; // serializeCre swaps the words back (not for PST, :2268)
	// GemRB always holds the CRE's script names; without a script runtime the loaded names stand in.
	// A slot whose name is `None` is *not* held: `Scriptable::SetScript` skips it
	// (Scriptable.cpp:133–138, "NONE is an 'invalid' script name, seldom used to reset the slot"),
	// so `Actor::GetScript(idx, true)` answers "" for it and `PutHeader` writes eight NULs
	// (CREImporter.cpp:2276–2280). The `creScripts` fallback used to restore the literal name and the
	// port wrote `None` where the oracle writes blanks — 799/810 BG2:EE, 375/400 BG1:EE,
	// 348/400 IWD:EE creatures (CRE-27-2, r2118).
	const heldScript = (ref) => (ref && String(ref).toUpperCase() !== "NONE" ? ref : "");
	cre.scripts = [SCR.OVERRIDE, SCR.CLASS, SCR.RACE, SCR.GENERAL, SCR.DEFAULT].map((slot, i) =>
		heldScript(actor.getScript(slot, true) || (actor.creScripts?.[i] ?? "")),
	);

	if (isPst) {
		// PutActorPST (:2319–2350). OverlayMemorySize is a fresh writer's member, so 0; the 0x2fc
		// block and the single bytes are WriteFilling.
		cre.pst = {
			dwords: ignoredPst.pstDwords ?? new Uint8Array(36),
			overlayOffset: (ignoredPst.pstOverlayOffset ?? 0) >>> 0,
			overlaySize: 0,
			xpMage: base[IE.IE_XP_MAGE] >>> 0,
			xpThief: base[IE.IE_XP_THIEF] >>> 0,
			internals: Array.from({ length: 10 }, (_, i) => base[IE.IE_INTERNAL_0 + i] & 0xffff),
			deathCounters: (actor.DeathCounters ?? [0, 0, 0, 0]).map(signedByte),
			killVarRaw: variableBytes(actor.KillVar ?? ""),
			killVar: actor.KillVar ?? "",
			dialogRange: byte(base[IE.IE_DIALOGRANGE]),
			personalSpace: byte(ignoredPst.pstPersonalSpace ?? 0),
			unknown2de: 0,
			colorCount: byte(base[IE.IE_COLORCOUNT]),
			appearanceFlags: (actor.AppearanceFlags ?? 0) >>> 0,
			// IE_COLORCOUNT shares IE_HAIR_COLOR, so the seventh word is written as 0 (:2339–2342)
			colors: Array.from({ length: 7 }, (_, i) => (i < 6 ? base[IE.IE_COLORS + i] & 0xffff : 0)),
			colorBytes: ignoredPst.pstColorBytes ?? new Uint8Array(10),
			unknown2fc: new Uint8Array(16),
			word1: (ignoredPst.pstWord1 ?? 0) & 0xffff,
			word2: (ignoredPst.pstWord2 ?? 0) & 0xffff,
			unknown310: 0,
			species: byte(base[IE.IE_SPECIES]),
			team: byte(base[IE.IE_TEAM]),
			faction: byte(base[IE.IE_FACTION]),
		};
	}

	// PutActorBG (:2302–2317); PutActorPST ends the same way (:2351–2362)
	cre.ea = byte(base[IE.IE_EA]);
	cre.general = byte(base[IE.IE_GENERAL]);
	cre.race = byte(base[IE.IE_RACE]);
	cre.class = byte(base[IE.IE_CLASS]);
	cre.specific = byte(base[IE.IE_SPECIFIC]);
	cre.sex = byte(base[IE.IE_SEX]);
	cre.alignment = byte(base[IE.IE_ALIGNMENT]);
	cre.globalId = (ignored.saveGlobalID ?? 0) & 0xffff;
	cre.localId = (ignored.savelocalID ?? 0) & 0xffff;
	cre.scriptNameRaw = variableBytes(ignored.origScriptName ?? "");
	cre.scriptName = ignored.origScriptName ?? "";
	const dialog = actor.getDialog(0) ?? "";
	cre.dialogResRef = !dialog && version === CREVersion.V1_0 ? "NONE" : dialog;

	if (isIwd2) {
		initSpellbook(services.gameData ? services : actor.services); // ResolveSpellName's lists
		cre.iwd2 = { fixed: putIwd2Fixed(actor, cre.scripts), pages: putIwd2Spellpages(actor) };
	}

	// PutKnownSpells, PutSpellPages, PutMemorizedSpells (:2438–2506)
	const book = actor.spellbook;
	const bonuses =
		(services.gameData ?? actor.services.gameData)?.getBonusSpells?.(actor.getStat(IE.IE_WIS)) ??
		[];
	let spellIndex = 0;
	for (let i = 0; i < book.getTypes() && !isIwd2; i++) {
		for (let j = 0; j < book.getSpellLevelCount(i); j++) {
			for (let k = book.getKnownSpellsCount(i, j) - 1; k >= 0; k--) {
				const ck = book.getKnownSpell(i, j, k);
				cre.knownSpells.push({ resRef: ck.SpellResRef, level: ck.Level, type: ck.Type });
			}
			const memorized = book.getMemorizedSpellsCount(i, j, false);
			const slots = book.getMemorizableSpellsCount(i, j, false);
			// BG2 (V1_1) and PST (V1_2) skip the wisdom bonus; BG1 counted it for priests (:2473)
			let afterEffects = slots;
			if (
				version !== CREVersion.V1_1 &&
				version !== CREVersion.V1_2 &&
				slots &&
				i === IE_SPELL_TYPE_PRIEST &&
				bonuses.length &&
				(actor.getClericLevel() || actor.getDruidLevel())
			)
				afterEffects += bonuses[j] ?? 0;
			cre.spellPages.push({
				level: j,
				slotCount: slots & 0xffff,
				afterEffects: afterEffects & 0xffff,
				type: i,
				memorizedIndex: spellIndex,
				memorizedCount: memorized,
			});
			for (let k = 0; k < memorized; k++) {
				const cm = book.getMemorizedSpell(i, j, k);
				cre.memorizedSpells.push({ resRef: cm.SpellResRef, flags: cm.Flags >>> 0 });
			}
			spellIndex += memorized;
		}
	}

	// PutInventory (:1945–2014): items in slottype SAVEORDER, so the cloak moves.
	// Inventory_Size is 46 for V1.2 (:2659–2661); a PST:EE "CRE V1.1" keeps its 38.
	const inventorySize = creItemSlotCount(cre.version);
	// core->QuerySlot and the slottype table: the same seams ReadInventory used for this actor
	const gameData = services.gameData ?? actor.services.gameData;
	const slotTypes = gameData?.loadTable?.("slottype", true);
	const querySlot = services.querySlot ?? actor.services.querySlot ?? ((row) => row);
	const order = [];
	for (let i = 0; i < inventorySize; i++) {
		const row = slotTypes ? slotTypes.findTableValue("SAVEORDER", i) : i + 1;
		if (row === -1 || row == null) continue;
		const item = actor.inventory.getSlotItem(querySlot(row));
		if (item) order.push({ row, item });
	}
	cre.itemSlots = new Array(inventorySize + 2).fill(CRE_EMPTY_SLOT);
	for (const [index, { row }] of order.entries()) cre.itemSlots[row - 1] = index;
	let equipped = actor.inventory.getEquipped() & 0xffff;
	// translate index back to weapon set stored format (:1969–1973)
	if (isIwd2 && equipped > 0 && equipped <= 3) equipped *= 2;
	cre.itemSlots[inventorySize] = equipped;
	cre.itemSlots[inventorySize + 1] = actor.inventory.getEquippedHeader() & 0xffff;
	// bg1 saved only the first 3 bits; Cespenar keeps all of his (HACK upstream)
	// V2.2 always keeps the four bits below ACQUIRED (:2007–2008)
	const force = !isIwd2 && actor.getLongName() !== "Cespenar";
	cre.items = order.map(({ item }) => {
		let flags = item.Flags >>> 0;
		// IWD uses this bit differently
		if (hasFeature(GFFlags.MAGICBIT)) {
			if (flags & IE_INV_ITEM.MAGICAL) flags |= IE_INV_ITEM.UNDROPPABLE;
			else flags &= ~IE_INV_ITEM.UNDROPPABLE;
		}
		return {
			resRef: item.ItemResRef,
			expiredDays: item.Expired & 0xffff,
			charge1: item.Usages[0] & 0xffff,
			charge2: item.Usages[1] & 0xffff,
			charge3: item.Usages[2] & 0xffff,
			flags:
				(force ? flags & (IE_INV_ITEM.UNDROPPABLE - 1) : flags & (IE_INV_ITEM.ACQUIRED - 1)) >>> 0,
		};
	});

	// PutEffects + PutVariables (:2508–2593)
	cre.effects = saved.map((fx) => ({
		version: totSceff ? 2 : 1,
		bytes: totSceff ? putEffectV2(fx, { hasFeature }) : putEffectV1(fx),
	}));
	for (const key of actor.locals.keys()) {
		const value = actor.locals.get(key) >>> 0;
		// make sure such an effect doesn't already exist
		const name = key.toUpperCase();
		if (
			varEffects.some(
				(fx) => fx.Parameter1 >>> 0 === value && (fx.VariableName ?? "").toUpperCase() === name,
			)
		)
			continue;
		cre.effects.push({ version: 2, bytes: putVariable(key, value) });
	}
	// empty sections are written with a zero offset (:2711–2721)
	cre.emptyOffsets = { known: 0, memorization: 0, memorized: 0, items: 0, effects: 0 };
	return cre;
}

/**
 * ResolveSpellName (CREImporter.cpp:210–238) — a resref's index in its IWD2 list, or -1. The
 * class and domain books take the FIRST match in listspll, unlike GetKitSpell's FindSpell.
 */
export function resolveSpellName(name, level, type) {
	if (level >= MAX_SPELL_LEVEL) return -1;
	const inList = (list) => list.findIndex((entry) => resRefEquals(entry, name));
	if (type === IE_IWD2_SPELL_INNATE) return inList(innlist);
	if (type === IE_IWD2_SPELL_SONG) return inList(snglist);
	if (type === IE_IWD2_SPELL_SHAPE) return inList(shplist);
	return splList.findIndex((entry) => entry?.equals(name));
}

/** The 75 pages in file order (PutActor :2684–2711): 8 books of 9 levels, innate, song, shape. */
const IWD2_PAGE_ORDER = [
	...Array.from({ length: 72 }, (_, i) => [Math.trunc(i / 9), i % 9]),
	[IE_IWD2_SPELL_INNATE, 0],
	[IE_IWD2_SPELL_SONG, 0],
	[IE_IWD2_SPELL_SHAPE, 0],
];

/** PutIWD2Spellpage (CREImporter.cpp:2595–2627) for every page. */
function putIwd2Spellpages(actor) {
	const book = actor.spellbook;
	return IWD2_PAGE_ORDER.map(([type, level]) => {
		const count = book.getKnownSpellsCount(type, level);
		const entries = Array.from({ length: count }, (_, i) => {
			const name = book.getKnownSpell(type, level, i).SpellResRef;
			const index = resolveSpellName(name, level, type);
			if (index === -1)
				// port addition (rule 12): upstream writes 0xffffffff silently
				Log(LogLevel.ERROR, "CREImporter", "No IWD2 list entry for {} in book {}", name, type);
			return {
				index: index >>> 0,
				total: book.countSpells(name, type, 1),
				memorized: book.countSpells(name, type, 0),
				unknown: 0,
			};
		});
		let slotCount = book.getMemorizableSpellsCount(type, level, false);
		// "looks like we're double counting the stat bonus" (:2616)
		let bonus = Math.min(book.getMemorizableSpellsCount(type, level, true), slotCount);
		if (type === IE_IWD2_SPELL_DOMAIN) {
			slotCount = 0; // these don't get stored (:2617–2619)
			bonus = 0;
		} else if (
			type !== IE_IWD2_SPELL_SORCERER &&
			type !== IE_IWD2_SPELL_BARD &&
			type !== IE_IWD2_SPELL_SHAPE
		) {
			bonus = 0; // sorcerer-style books only (:2620–2623)
		}
		return { type, level, count, entries, slotCount, slotCountWithBonus: bonus };
	});
}

/**
 * PutHeader's V2_2 arms from reputation on (CREImporter.cpp:2063–2241) and PutActorIWD2
 * (:2398–2436): body 60..946.
 * @param {Actor} actor
 * @param {string[]} scripts override, class, race, general, default
 */
function putIwd2Fixed(actor, scripts) {
	const base = actor.BaseStats;
	const ignored = actor.ignoredFields ?? {};
	const w = new ByteWriter();
	const u8 = (...stats) => {
		for (const stat of stats) w.u8(base[stat] & 0xff);
	};
	const u16 = (...stats) => {
		for (const stat of stats) w.u16(base[stat] & 0xffff);
	};
	u8(IE.IE_REPUTATION);
	w.pad(1); // :2064–2065
	w.u16(actor.AC.GetNatural() & 0xffff); // once (:2071–2075)
	u16(IE.IE_ACCRUSHINGMOD, IE.IE_ACMISSILEMOD, IE.IE_ACPIERCINGMOD, IE.IE_ACSLASHINGMOD);
	w.u8(actor.ToHit.GetBase() & 0xff);
	u8(IE.IE_NUMBEROFATTACKS, IE.IE_SAVEFORTITUDE, IE.IE_SAVEREFLEX, IE.IE_SAVEWILL); // :2093–2097
	u8(...IWD2_RESIST_STATS);
	w.pad(4); // :2125
	u8(IE.IE_FATIGUE, IE.IE_INTOXICATION, IE.IE_LUCK);
	w.pad(34); // turn undead + 33 bytes (:2146)
	u8(IE.IE_CLASSLEVELSUM, ...IWD2_LEVEL_STATS);
	w.pad(22);
	for (let i = 0; i < CRE_V2_2_STRREF_COUNT; i++) w.u32((actor.StrRefs[i] ?? -1) >>> 0);
	// GetScript without `empty`: an unset slot is written as "None" (:2166–2167)
	w.resRef(actor.getScript(SCR.SPECIFICS));
	w.resRef(actor.getScript(SCR.AREA));
	w.u8((ignored.iwd2DRLevel ?? 0) & 0xff);
	w.pad(3);
	for (const stat of [IE.IE_FEATS1, IE.IE_FEATS2, IE.IE_FEATS3]) w.u32(base[stat] >>> 0);
	w.pad(12);
	for (let i = 0; i < 26; i++) u8(IE.IE_PROFICIENCYBASTARDSWORD + i);
	w.pad(38);
	u8(...IWD2_SKILL_STATS);
	w.pad(50);
	u8(IE.IE_CR, IE.IE_HATEDRACE);
	for (let i = 0; i < 7; i++) u8(IE.IE_HATEDRACE2 + i);
	u8(IE.IE_SUBRACE);
	w.pad(1);
	w.u8((ignored.IgnoredGender ?? 0) & 0xff);
	u8(IE.IE_STR, IE.IE_INT, IE.IE_WIS, IE.IE_DEX, IE.IE_CON, IE.IE_CHR);
	u8(IE.IE_MORALE, IE.IE_MORALEBREAK);
	w.u8(Math.trunc((base[IE.IE_MORALERECOVERYTIME] & 0xff) / 60)); // cut to a byte first (:2230–2232)
	w.pad(1);
	w.u32(base[IE.IE_KIT] >>> 0); // no kit word order magic (:2235–2236)
	for (const script of scripts) w.resRef(script);
	// PutActorIWD2 (:2398–2436)
	u8(IE.IE_AVATARREMOVAL);
	w.u8((actor.SetDeathVar ?? 0) & 0xff);
	w.u8((actor.IncKillCount ?? 0) & 0xff);
	w.u8((ignored.unknownIWDByte1 ?? 0) & 0xff);
	for (let i = 0; i < 5; i++) u16(IE.IE_INTERNAL_0 + i);
	w.bytes(variableBytes(actor.KillVar ?? ""));
	w.bytes(variableBytes(actor.IncKillVar ?? ""));
	w.u16((ignored.IWDAutoSaveLoc ?? 0) & 0xffff);
	u16(IE.IE_SAVEDXPOS, IE.IE_SAVEDYPOS, IE.IE_SAVEDFACE);
	for (let i = 0; i < 15; i++) w.u8((ignored.IWDUnknowns?.[i] ?? 0) & 0xff);
	u8(IE.IE_TRANSLUCENT);
	w.pad(1); // fade speed
	u8(IE.IE_SPECFLAGS);
	w.pad(3); // invisible, 2 unknowns
	u8(IE.IE_UNUSED_SKILLPTS);
	w.pad(124);
	u8(IE.IE_EA, IE.IE_GENERAL, IE.IE_RACE, IE.IE_CLASS, IE.IE_SPECIFIC, IE.IE_SEX);
	w.pad(5);
	u8(IE.IE_ALIGNMENT);
	w.u16((ignored.saveGlobalID ?? 0) & 0xffff);
	w.u16((ignored.savelocalID ?? 0) & 0xffff);
	w.bytes(variableBytes(ignored.origScriptName ?? ""));
	u8(IE.IE_CLASS);
	w.pad(1);
	w.u32(actor.getClassMask() >>> 0);
	return w.build();
}

/** PutActor (CREImporter.cpp:2630–2791) — the live actor as CRE bytes. */
export function putActor(actor, services = {}) {
	return serializeCre(exportCreature(actor, services));
}

/** WriteChrHeader's V2_2 arm (CREImporter.cpp:581–613). */
function writeIwd2ChrTail(stats, header, encoding) {
	for (const bookType of [0xff, 0xfe]) {
		for (let i = 0; i < 9; i++)
			header.resRef(stats.QuickSpellBookType[i] === bookType ? (stats.QuickSpells[i] ?? "") : "");
	}
	for (let i = 0; i < 9; i++) header.u32(stats.QSlots[i + 3]);
	header.pad(26);
	header.resRef(stats.SoundSet ?? ""); // before the folder, as the reader has it (VOICECHR-1)
	// WriteStringLC (:605): the folder name is stored lowercase
	const folder = tlkStringFromString((stats.SoundFolder ?? "").toLowerCase(), { encoding });
	header.bytes(folder.subarray(0, 32)).pad(32 - Math.min(folder.length, 32));
	for (const setting of stats.ExtraSettings) header.u32(setting);
	header.pad(64); // reserved
}

/** WriteChrHeader and PutActor(chr=true) (CREImporter.cpp:503–579,2630–2648), BG1/BG2. */
export function putCharacter(actor, services = {}, encoding = "windows-1252") {
	const cre = putActor(actor, services);
	const iwd2 = actor.creVersion === CREVersion.V2_2;
	let signature = actor.creVersion === CREVersion.V1_1 ? "CHR V2.0" : "CHR V1.0";
	if (iwd2) signature = "CHR V2.2";
	const stats = actor.PCStats;
	if (!stats) throw new BinaryFormatError("Cannot write character without PC statistics");
	const name = tlkStringFromString(actor.getShortName(), { encoding }).subarray(0, 32);
	const headerSize = iwd2 ? IWD2_CHR_HEADER_SIZE : BG_CHR_HEADER_SIZE;
	const weapons = iwd2 ? WEAPON_SETS_IN_FILE : WEAPON_SLOTS_IN_FILE; // SetupSlotCounts (:477–501)
	const spells = iwd2 ? 9 : 3;
	const header = new ByteWriter();
	writeFixed(header, signature, 8);
	header.bytes(name).pad(32 - name.length);
	header.u32(headerSize).u32(cre.length);
	for (const i of weapons) header.u16(stats.QuickWeaponSlots[i]);
	for (const i of weapons) header.u16(stats.QuickWeaponHeaders[i]);
	for (let i = 0; i < spells; i++) header.resRef(stats.QuickSpells[i] ?? "");
	if (iwd2) {
		// innates (0xff) and songs (0xfe) are stored as book 0 here (:565–572)
		for (let i = 0; i < spells; i++) {
			const type = stats.QuickSpellBookType[i];
			header.u8(type >= 0xfe ? 0 : type);
		}
		header.pad(1);
	}
	for (let i = 0; i < 3; i++) header.u16(stats.QuickItemSlots[i]);
	for (let i = 0; i < 3; i++) header.u16(stats.QuickItemHeaders[i]);
	if (iwd2) writeIwd2ChrTail(stats, header, encoding);
	const bytes = new Uint8Array(headerSize + cre.length);
	bytes.set(header.build());
	bytes.set(cre, headerSize);
	return bytes;
}

// --- Phase 2 (core-mirror-gemrb): CRE byte decode folded into this engine plugin ---
// Moved verbatim from @grb/core formats/cre.js (GemRB single-file importer
// location). Transport conversion to core/Streams DataStream is the next step; the
// decode logic + record shape are unchanged so the boot cache + engine mount are unaffected.
// CRE V1.0 (BG2 "classic") reader/writer — the mirror of GemRB's
// CREImporter::GetActorBG (plugins/CREImporter/CREImporter.cpp:1290).
//
// Layout-preserving: parse decodes the fixed header, the eleven section
// table entries and the six section arrays, keeping every uninterpreted
// byte (reserved blocks, string-ref table, script-name block, opaque effect
// entries) verbatim, so serializeCre(parseCre(x)) is byte-identical for every
// classic CRE whose resref fields hold no bytes after their NUL. Verified on all 3154 CREs of the
// BG2 demo's Creature.bif (GRB_TEST_DATA=1) and on 810 BG2:EE + 400 IWD:EE creatures; **not** on
// BG1:EE, where 30 of 400 differ for exactly that reason — a resref like `02 00 08 00 … ` decodes
// to the same name and the trailing junk is dropped, as upstream's WriteResRef does
// (DataStream.h:42; CRE-27-4, r2117).
//
// Engine-side transforms are deliberately NOT applied here (they belong to
// the actor/fx layer and would break byte-identical round-trips):
//   - SetupColor / RANDCOLR.2DA colour remap (GetActorBG colours loop)
//   - numAttacks ×2/>10→−11 fold (CREImporter.cpp:1306–1309; ported at
//     ARE boot — see sim/area-boot.js — not in the decoder, to keep the
//     raw byte for byte-identical round-trips)
//   - STATE_DEAD derivation from HP<=0 && xpValue<0 (CREImporter.cpp:855)
//   - shortStrRef == -1 → longStrRef fallback (CREImporter.cpp:821)
//   - gold loot roll / ResolveRandomItem / SanitizeCharges (Interface.cpp)
//   - opcode ≥ 396 legacy fix (EFFImporter.cpp:192)
// The one GemRB read/write quirk we DO port is the KIT dword's high/low
// word swap: it is applied when reading and reversed (same self-inverse
// swap) when writing, so the on-disk bytes never change.
// SPDX-License-Identifier: GPL-2.0-or-later

export const CRE_V1_0 = "CRE V1.0";
/** PST's layout (CREImporter.cpp:457, GetActorPST :938–1090). */
export const CRE_V1_2 = "CRE V1.2";
/**
 * Four PST:EE creatures are signed `CRE V1.1` (3PLANEA, ARMOIRE, SPLINT, THORNCO). GemRB refuses
 * the signature (CREImporter.cpp:452–474). NearInfinity reads it as V1.2's header with the 38-slot
 * item table PST:EE's own V1.0 creatures use (CreResource.java:568, :759, :1647, :1977 vs :2010).
 */
export const CRE_V1_1_PSTEE = "CRE V1.1";
/** IWD2's layout (CREImporter.cpp:460–462, GetActorIWD2 :1467–1685; spec: mechanics/resources/cre-v2-2.md). */
export const CRE_V2_2 = "CRE V2.2";
/** V2.2 stores 50 inventory slots (CREImporter.cpp:906). */
export const CRE_V2_2_ITEM_SLOTS = 50;
/** V2.2's fixed part, signature through the dialog resref at body 1566 (cre-v2-2.md §2). */
export const CRE_V2_2_FIXED_SIZE = 8 + 1566 + 8;
/** Where V2.2's own fields start (after the portraits), and its spell-page table. */
const CRE_V2_2_SHARED = 8 + 60;
const CRE_V2_2_TABLE = 8 + 946;
/** V2.2's 12 resistance bytes, in file order (CREImporter.cpp:1488–1499). */
const IWD2_RESIST_STATS = [
	IE.IE_RESISTFIRE,
	IE.IE_RESISTCOLD,
	IE.IE_RESISTELECTRICITY,
	IE.IE_RESISTACID,
	IE.IE_RESISTMAGIC,
	IE.IE_RESISTMAGICFIRE,
	IE.IE_RESISTMAGICCOLD,
	IE.IE_RESISTSLASHING,
	IE.IE_RESISTCRUSHING,
	IE.IE_RESISTPIERCING,
	IE.IE_RESISTMISSILE,
	IE.IE_MAGICDAMAGERESISTANCE,
];
/** The 11 class-level bytes (:1507–1517); the stats are not contiguous (ie_stats.h). */
const IWD2_LEVEL_STATS = [
	IE.IE_LEVELBARBARIAN,
	IE.IE_LEVELBARD,
	IE.IE_LEVELCLERIC,
	IE.IE_LEVELDRUID,
	IE.IE_LEVELFIGHTER,
	IE.IE_LEVELMONK,
	IE.IE_LEVELPALADIN,
	IE.IE_LEVELRANGER,
	IE.IE_LEVELTHIEF,
	IE.IE_LEVELSORCERER,
	IE.IE_LEVELMAGE,
];
/** The 16 skill bytes (:1532–1547). */
const IWD2_SKILL_STATS = [
	IE.IE_ALCHEMY,
	IE.IE_ANIMALS,
	IE.IE_BLUFF,
	IE.IE_CONCENTRATION,
	IE.IE_DIPLOMACY,
	IE.IE_TRAPS,
	IE.IE_HIDEINSHADOWS,
	IE.IE_INTIMIDATE,
	IE.IE_LORE,
	IE.IE_STEALTH,
	IE.IE_LOCKPICKING,
	IE.IE_PICKPOCKET,
	IE.IE_SEARCH,
	IE.IE_SPELLCRAFT,
	IE.IE_MAGICDEVICE,
	IE.IE_TRACKING,
];
/** V2.2 keeps 64 sound strrefs, not 100 (CREImporter.cpp:1519–1521). */
export const CRE_V2_2_STRREF_COUNT = 64;
/** V1.2's fixed header, signature through dialog resref (GetStoredFileSize, CREImporter.cpp:1845–1848). */
export const CRE_V1_2_FIXED_SIZE = 0x378;
/** V1.2's item slots (CREImporter.cpp:896–898). */
export const CRE_V1_2_ITEM_SLOTS = 46;

/** Fixed header (signature … section table … dialog resref) size. */
export const CRE_FIXED_SIZE = 0x2d4;

/** String-ref block: 100 dwords at 0xa4; 0xffffffff means "unset". */
export const CRE_STRREF_COUNT = 100;
export const CRE_STRREF_OFFSET = 0xa4;
export const CRE_STRREF_UNSET = 0xffffffff;

/** Classic BG2 has 38 item slots (CREImporter.cpp:913 inventorySize). */
export const CRE_ITEM_SLOTS = 38;
/** Slot region: 38 slot-index words + equipped slot + equipped header. */
export const CRE_SLOT_REGION_SIZE = 80;

/** True for the signatures read and written with PST's header (V1.2, and PST:EE's V1.1). */
export function isPstLayout(version) {
	return version === CRE_V1_2 || version === CRE_V1_1_PSTEE;
}

/** Item slots stored in a record: 46 for V1.2, 38 for everything else decoded here. */
export function creItemSlotCount(version) {
	if (version === CRE_V2_2) return CRE_V2_2_ITEM_SLOTS; // CREImporter.cpp:906
	return version === CRE_V1_2 ? CRE_V1_2_ITEM_SLOTS : CRE_ITEM_SLOTS;
}

/** The fixed header size of a record's layout. */
function creFixedSize(version) {
	return isPstLayout(version) ? CRE_V1_2_FIXED_SIZE : CRE_FIXED_SIZE;
}
export const CRE_EMPTY_SLOT = 0xffff;

export {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
	encodeCreEffectV2,
} from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";

/** @typedef {"known"|"memorization"|"memorized"|"itemSlots"|"items"|"effects"} CreSectionKind */

/** KIT dwords are stored with the two words swapped (IESDP + CREImporter.cpp:1379). */
export function swapKitWords(kit) {
	return (((kit & 0xffff) << 16) | ((kit & 0xffff0000) >>> 16)) >>> 0;
}

/**
 * Decode a NUL-terminated fixed char array (windows-1252), mirroring
 * BinaryReader.readFixed without re-advancing the reader (raw bytes are
 * preserved separately).
 * @param {Uint8Array} raw
 */
function decodeFixed(raw) {
	// ReadResRef = ReadRTrimString (DataStream.h:149): NUL-cut then rtrim " \t\r\n"
	// (String.h:89–98 RTRIM set), so "NONE    " compares equal to "NONE".
	const text = new TextDecoder("windows-1252", { fatal: false }).decode(raw);
	const nul = text.indexOf("\0");
	const str = nul === -1 ? text : text.slice(0, nul);
	let end = str.length;
	while (
		end > 0 &&
		(str[end - 1] === " " ||
			str[end - 1] === "\t" ||
			str[end - 1] === "\r" ||
			str[end - 1] === "\n")
	)
		end--;
	return str.slice(0, end);
}

/**
 * @typedef {object} CreKnownSpell 12 B — GetKnownSpell (CREImporter.cpp:721–730)
 * @property {string} resRef
 * @property {number} level stored spell level (spell level − 1)
 * @property {number} type 0 = priority (priest), 1 = mage, 2 = innate
 */

/**
 * @typedef {object} CreSpellPage 16 B — GetSpellMemorization (CREImporter.cpp:745)
 * @property {number} level spell level − 1
 * @property {number} slotCount memorizable slots at this level
 * @property {number} afterEffects slots after spell-slot bonuses (unused by GemRB)
 * @property {number} type spellbook type (0 priest, 1 mage, 2 innate)
 * @property {number} memorizedIndex index into the memorized-spells array
 * @property {number} memorizedCount number of entries for this page
 */

/**
 * @typedef {object} CreMemorizedSpell 12 B — GetMemorizedSpell (CREImporter.cpp:711–719)
 * @property {string} resRef
 * @property {number} flags
 */

/**
 * @typedef {object} CreItem 20 B — Interface::ReadItem (Interface.cpp:3231)
 * @property {string} resRef
 * @property {number} expiredDays
 * @property {number} charge1
 * @property {number} charge2
 * @property {number} charge3
 * @property {number} flags bit0 Identified, bit1 Unstealable, bit2 Stolen, bit3 Undroppable
 */

/**
 * @typedef {object} CreEffect raw-preserving entry; see decodeCreEffect.
 * @property {1|2} version
 * @property {Uint8Array} bytes exact entry bytes (48 or 264 B)
 */

export class Cre {
	constructor() {
		/** @type {"CRE V1.0"} */
		this.version = CRE_V1_0;
		this.longStrRef = 0;
		this.shortStrRef = 0;
		this.flags = 0; // MC_FLAGS / miscellaneous flags dword
		this.xpValue = 0;
		this.xp = 0;
		this.gold = 0;
		this.state = 0; // STATE.IDS bitmask
		/** @type {number} signed as stored */
		this.hp = 0;
		this.maxHp = 0;
		this.animId = 0;
		/** @type {number[]} metal, minor, major, skin, leather, armor, hair */
		this.colors = [0, 0, 0, 0, 0, 0, 0];
		/** @type {0|1} effect entry format: 0 = V1 (48 B), 1 = V2 (264 B) */
		this.totSceff = 0;
		this.smallPortrait = "";
		this.largePortrait = "";
		this.reputation = 0; // signed byte
		this.hideInShadows = 0;
		/** @type {number} natural AC, signed (0x46) */
		this.naturalAc = 0;
		/** @type {number} effective/last-computed AC, signed (0x48) */
		this.effectiveAc = 0;
		/** @type {number[]} crushing, missile, piercing, slashing AC modifiers */
		this.acMods = [0, 0, 0, 0];
		this.thac0 = 0;
		/** stored attacks/round value; the engine applies ×2 (CREImporter.cpp:1312) */
		this.numAttacks = 0;
		/** @type {number[]} vs death, wands, polymorph, breath, spells */
		this.saves = [0, 0, 0, 0, 0];
		/** @type {number[]} 11 resistances: fire, cold, elec, acid, magic, magfire, magcold, slash, crush, pierce, missile */
		this.resistances = new Array(11).fill(0);
		/** @type {number[]} detect illusions … luck (luck is signed) */
		this.skills = new Array(10).fill(0);
		/** @type {number[]} 20 weapon-proficiency bytes (0x6e–0x81).
		 * Note: GemRB reads 21 bytes here; its 21st "proficiency" is actually
		 * the turn-undead byte at 0x82, then tracking lands correctly at 0x83
		 * again (CREImporter.cpp:1353). We model the real layout instead. */
		this.proficiencies = new Array(20).fill(0);
		this.turnUndead = 0;
		this.tracking = 0;
		/** @type {Uint8Array} 32 B at 0x84 (BG1 tracking target / BGEE split XP) */
		this.reserved84 = new Uint8Array(32);
		/** @type {Uint32Array} 100 strrefs at 0xa4; 0xffffffff = unset */
		this.strrefs = new Uint32Array(CRE_STRREF_COUNT);
		this.level = 0; // first class
		this.level2 = 0;
		this.level3 = 0;
		/** @type {number} byte at 0x237; GemRB ignores it (uses the 0x275 field as SEX) */
		this.sexByte = 0;
		this.strength = 0;
		this.strengthExtra = 0;
		this.intelligence = 0;
		this.wisdom = 0;
		this.dexterity = 0;
		this.constitution = 0;
		this.charisma = 0;
		this.morale = 0;
		this.moraleBreak = 0;
		this.racialEnemy = 0;
		this.moraleRecovery = 0; // byte at 0x242 (GemRB's form; IESDP tables it as a word)
		/** @type {number} reserved byte at 0x243 ("MageSpecUpperWorld") */
		this.mageSpecByte = 0;
		/** @type {number} kit, word-swapped to engine form (swapKitWords reverses) */
		this.kit = 0;
		/** @type {string[]} override, class, race, general, default scripts (0x248) */
		this.scripts = ["", "", "", "", ""];
		this.ea = 0;
		this.general = 0;
		this.race = 0;
		this.class = 0;
		this.specific = 0;
		this.sex = 0;
		/** @type {Uint8Array} 5 B at 0x276 (BG2 "SpecialCase" bytes) */
		this.specialCases = new Uint8Array(5);
		this.alignment = 0;
		this.globalId = 0;
		this.localId = 0;
		/** @type {string} area-script name at 0x280, NUL-truncated (raw kept in scriptNameRaw) */
		this.scriptName = "";
		/** @type {Uint8Array} exact 32 B at 0x280 */
		this.scriptNameRaw = new Uint8Array(32);
		this.dialogResRef = "";
		/** @type {CreKnownSpell[]} */
		this.knownSpells = [];
		/** @type {CreSpellPage[]} */
		this.spellPages = [];
		/** @type {CreMemorizedSpell[]} */
		this.memorizedSpells = [];
		/** @type {number[]} 38 slot→item indices (0xffff = empty) + equipped slot + equipped header */
		this.itemSlots = new Array(CRE_ITEM_SLOTS + 2).fill(CRE_EMPTY_SLOT);
		/** @type {CreItem[]} */
		this.items = [];
		/** @type {CreEffect[]} */
		this.effects = [];
		/**
		 * PST's fields between the scripts and the EA byte (GetActorPST,
		 * CREImporter.cpp:1018–1058), present only for the V1.2 layout.
		 * @type {CrePst | null}
		 */
		this.pst = null;
		/** @type {CreSectionKind[]} on-disk order. New records use the
		 * classic write order (CREImporter.cpp:2754–2780). */
		this.layout = ["known", "memorization", "memorized", "itemSlots", "items", "effects"];
	}
}

/** @param {CreSectionKind} kind @param {Cre} cre */
function sectionCount(kind, cre) {
	switch (kind) {
		case "known":
			return cre.knownSpells.length;
		case "memorization":
			return cre.spellPages.length;
		case "memorized":
			return cre.memorizedSpells.length;
		case "itemSlots":
			return 1;
		case "items":
			return cre.items.length;
		case "effects":
			return cre.effects.length;
		default:
			throw new BinaryFormatError(`unknown CRE section ${kind}`);
	}
}

/**
 * @typedef {object} CrePst
 * @property {Uint8Array} dwords 36 bytes kept for the writer (pstDwords, Actor.h:349)
 * @property {number} overlayOffset
 * @property {number} overlaySize
 * @property {number} xpMage IE_XP_MAGE
 * @property {number} xpThief IE_XP_THIEF
 * @property {number[]} internals IE_INTERNAL_0…9, words
 * @property {number[]} deathCounters good, law, lady, murder (signed bytes)
 * @property {Uint8Array} killVarRaw the 32-byte death variable block
 * @property {string} killVar
 * @property {number} dialogRange IE_DIALOGRANGE
 * @property {number} personalSpace
 * @property {number} unknown2de
 * @property {number} colorCount IE_COLORCOUNT
 * @property {number} appearanceFlags
 * @property {number[]} colors seven words, IE_COLORS+i
 * @property {Uint8Array} colorBytes 10 palette bytes
 * @property {Uint8Array} unknown2fc 16 bytes
 * @property {number} word1
 * @property {number} word2
 * @property {number} unknown310
 * @property {number} species IE_SPECIES (0x311)
 * @property {number} team IE_TEAM
 * @property {number} faction IE_FACTION
 */

/** @param {CreSectionKind} kind @param {Cre} cre */
function sectionSize(kind, cre) {
	if (kind === "itemSlots") return (creItemSlotCount(cre.version) + 2) * 2;
	if (kind === "effects") {
		return cre.effects.reduce((n, e) => n + e.bytes.length, 0);
	}
	const stride =
		kind === "known" ? 12 : kind === "memorization" ? 16 : kind === "memorized" ? 12 : 20;
	return sectionCount(kind, cre) * stride;
}

/**
 * Parse a classic BG2/BG1 CRE file.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {Cre}
 */
/**
 * CREVersion from the stored signature (CREImporter.cpp:452–471, 861–868).
 *
 * Upstream keeps one `version` field: the signature decode sets it, and a V1.0 file whose TotSCEFF
 * byte is set is promoted to the fake V1.1 (`:865–867`). The writer switches on this value
 * (`exportCreature`). Any signature this decoder does not produce is a programming
 * error, so it is logged and thrown rather than guessed (rule 12).
 *
 * @param {string} signature the eight-byte CRE signature, e.g. `"CRE V1.0"`
 * @param {number} [totSceff] the TotSCEFF byte (1 selects BG2's V1.1)
 * @returns {number} a `CREVersion` value
 */
export function creVersionFromSignature(signature, totSceff = 0) {
	if (signature === CRE_V1_0) return totSceff ? CREVersion.V1_1 : CREVersion.V1_0;
	// CREImporter.cpp:457; PST:EE's V1.1 is read as V1.2 (see CRE_V1_1_PSTEE)
	if (isPstLayout(signature)) return CREVersion.V1_2;
	if (signature === CRE_V2_2) return CREVersion.V2_2; // CREImporter.cpp:460–462
	Log(
		LogLevel.ERROR,
		"CREImporter",
		"creVersionFromSignature: signature '{}' has no decoded layout (only '{}' and '{}' are decoded)",
		signature,
		CRE_V1_0,
		CRE_V1_2,
	);
	throw new UnsupportedFormatError(
		`No decoded CRE layout for signature ${JSON.stringify(signature)}`,
	);
}

/**
 * GetActorIWD2 (CREImporter.cpp:1467–1685) — the V2.2 body from byte 60, read in the oracle's
 * order. The oracle writes straight into BaseStats; the record keeps each `[stat, value]` pair
 * in that order (`cre.iwd2.stats`) so importCreature applies them exactly, and leaves the BG
 * fields (APR fold, STREXTRA, kit word swap, "NONE" portrait fill) unset (spec §5).
 * @param {MemoryStream} ms positioned after the small/large portraits
 * @param {Cre} cre
 */
function parseIwd2Body(ms, cre) {
	/** @type {Array<[number, number]>} */
	const stats = [];
	const put = (stat, value) => stats.push([stat, value]);
	const u8 = () => ms.readByte();
	const s8 = () => ms.readByteSigned();
	const skip = (n) => ms.read(n);
	const iwd2 = { stats };
	cre.iwd2 = iwd2;
	// Body 60..946, verbatim: serializeCre writes it back, so an unedited record keeps the
	// bytes the oracle skips.
	iwd2.fixed = new Uint8Array(ms.read(CRE_V2_2_TABLE - CRE_V2_2_SHARED));
	ms.seek(CRE_V2_2_SHARED, GEM_STREAM_START);
	put(IE.IE_REPUTATION, u8()); // :1469
	put(IE.IE_HIDEINSHADOWS, u8());
	iwd2.naturalAc = ms.readWordSigned(); // :1472–1474 AC.SetNatural
	put(IE.IE_ACCRUSHINGMOD, ms.readWordSigned());
	put(IE.IE_ACMISSILEMOD, ms.readWordSigned());
	put(IE.IE_ACPIERCINGMOD, ms.readWordSigned());
	put(IE.IE_ACSLASHINGMOD, ms.readWordSigned());
	iwd2.toHit = s8(); // :1481–1483 ToHit.SetBase
	put(IE.IE_NUMBEROFATTACKS, u8()); // :1484 — no BG ×2 fold
	put(IE.IE_SAVEVSDEATH, s8()); // Fortitude
	put(IE.IE_SAVEVSWANDS, s8()); // Reflex
	put(IE.IE_SAVEVSPOLY, s8()); // Will
	for (const stat of IWD2_RESIST_STATS) put(stat, s8()); // :1488–1499
	skip(4); // :1500
	put(IE.IE_FATIGUE, u8());
	put(IE.IE_INTOXICATION, u8());
	put(IE.IE_LUCK, s8());
	skip(34); // :1505 turn undead (recalculated) + unknowns
	put(IE.IE_CLASSLEVELSUM, u8()); // :1506
	// :1507–1517 — the stats are not contiguous (fighter 34, mage 68, thief 69: ie_stats.h)
	for (const stat of IWD2_LEVEL_STATS) put(stat, u8());
	skip(22); // :1514
	for (let i = 0; i < CRE_V2_2_STRREF_COUNT; i++) cre.strrefs[i] = ms.readDword(); // :1515–1517
	iwd2.specificsScript = decodeFixed(ms.read(8)); // :1518 SCR_SPECIFICS
	iwd2.areaScript = decodeFixed(ms.read(8)); // :1519 SCR_AREA
	iwd2.drLevel = u8(); // :1520 ignoredFields.iwd2DRLevel
	skip(3);
	put(IE.IE_FEATS1, ms.readDword()); // :1522–1524
	put(IE.IE_FEATS2, ms.readDword());
	put(IE.IE_FEATS3, ms.readDword());
	skip(12); // :1525
	for (let i = 0; i < 26; i++) put(IE.IE_PROFICIENCYBASTARDSWORD + i, u8()); // :1527–1529
	skip(38); // :1531
	for (const stat of IWD2_SKILL_STATS) put(stat, u8()); // :1532–1547
	skip(50); // :1548
	put(IE.IE_CR, u8());
	put(IE.IE_HATEDRACE, u8());
	for (let i = 0; i < 7; i++) put(IE.IE_HATEDRACE2 + i, u8()); // :1552–1554
	put(IE.IE_SUBRACE, u8());
	skip(1); // :1557 "skipping byte"
	cre.sexByte = u8(); // :1558 ignoredFields.IgnoredGender
	for (const stat of [IE.IE_STR, IE.IE_INT, IE.IE_WIS, IE.IE_DEX, IE.IE_CON, IE.IE_CHR])
		put(stat, u8()); // :1560–1565 — no STREXTRA in V2.2
	put(IE.IE_MORALE, u8());
	put(IE.IE_MORALEBREAK, u8());
	put(IE.IE_MORALERECOVERYTIME, u8() * 60); // :1568–1569 "guess since IWD2 uses 1 here"
	skip(1); // :1570
	cre.kit = ms.readDword(); // :1572 — no kit word-order swap for IWD2
	for (let i = 0; i < 5; i++) cre.scripts[i] = decodeFixed(ms.read(8)); // :1573–1577
	put(IE.IE_AVATARREMOVAL, u8()); // :1579
	iwd2.setDeathVar = u8(); // :1580
	iwd2.incKillCount = u8(); // :1581
	iwd2.unknownIWDByte1 = u8(); // :1582
	for (let i = 0; i < 5; i++) put(IE.IE_INTERNAL_0 + i, ms.readWord()); // :1583–1585
	iwd2.killVar = decodeFixed(ms.read(32)); // :1586–1588
	iwd2.incKillVar = decodeFixed(ms.read(32)); // :1589–1590
	iwd2.autoSaveLoc = ms.readWord(); // :1591 ignoredFields.IWDAutoSaveLoc
	put(IE.IE_SAVEDXPOS, ms.readWord());
	put(IE.IE_SAVEDYPOS, ms.readWord());
	put(IE.IE_SAVEDFACE, ms.readWord());
	iwd2.unknowns = new Uint8Array(ms.read(15)); // :1595 ignoredFields.IWDUnknowns
	put(IE.IE_TRANSLUCENT, u8());
	skip(1); // fade speed, :1597, discarded upstream
	put(IE.IE_SPECFLAGS, u8());
	skip(3); // :1599–1600 invisible and one unknown word, discarded upstream
	put(IE.IE_UNUSED_SKILLPTS, u8()); // :1601
	skip(124); // :1602
	cre.ea = u8(); // :1603–1608
	cre.general = u8();
	cre.race = u8();
	cre.class = u8();
	cre.specific = u8();
	cre.sex = u8();
	cre.specialCases = new Uint8Array(ms.read(5)); // :1609 object.ids references
	cre.alignment = u8();
	cre.globalId = ms.readWord(); // :1611–1612 (ieWord, Actor.h:350)
	cre.localId = ms.readWord();
	cre.scriptNameRaw = new Uint8Array(ms.read(32)); // :1613–1616
	cre.scriptName = decodeFixed(cre.scriptNameRaw);
	skip(6); // :1625 class, class mask, 2 unknown
	// :1626–1643 — four runs: 63 classic offsets, 63 counts, then the domain book's 9 + 9.
	const offsets = new Array(72);
	const counts = new Array(72);
	for (let i = 0; i < 63; i++) offsets[i] = ms.readDword();
	for (let i = 0; i < 63; i++) counts[i] = ms.readDword();
	for (let i = 63; i < 72; i++) offsets[i] = ms.readDword();
	for (let i = 63; i < 72; i++) counts[i] = ms.readDword();
	const innate = [ms.readDword(), ms.readDword()]; // :1651–1656 offset, count
	const song = [ms.readDword(), ms.readDword()];
	const shape = [ms.readDword(), ms.readDword()];
	const itemSlotsOffset = ms.readDword(); // :1658–1662
	const itemsOffset = ms.readDword();
	const itemsCount = ms.readDword();
	const effectsOffset = ms.readDword();
	const effectsCount = ms.readDword();
	cre.dialogResRef = decodeFixed(ms.read(8)); // :1664 ReadDialog

	// GetIWD2Spellpage (:1401–1461): `count` 16-byte records, then the two slot-count dwords.
	// The oracle reads the 72 class pages back to back and asserts each starts at its stored
	// offset (:1668–1673); the port seeks to the stored offset, which is the same read when the
	// assert holds.
	const readPage = (type, level, offset, count) => {
		ms.seek(offset, GEM_STREAM_START);
		const entries = [];
		for (let i = 0; i < count; i++) {
			const index = ms.readDword();
			const total = ms.readDword();
			const memorized = ms.readDword();
			entries.push({ index, total, memorized, unknown: ms.readDword() }); // :1414 skips the last
		}
		const slotCount = ms.readDword();
		const slotCountWithBonus = ms.readDword();
		return { type, level, count, entries, slotCount, slotCountWithBonus };
	};
	cre.emptyOffsets = { items: itemsOffset, effects: effectsOffset };
	iwd2.pages = [];
	for (let type = 0; type < 8; type++)
		for (let level = 0; level < 9; level++)
			iwd2.pages.push(readPage(type, level, offsets[type * 9 + level], counts[type * 9 + level]));
	iwd2.pages.push(readPage(IE_IWD2_SPELL_INNATE, 0, innate[0], innate[1])); // :1675–1676
	iwd2.pages.push(readPage(IE_IWD2_SPELL_SONG, 0, song[0], song[1])); // :1678–1679
	iwd2.pages.push(readPage(IE_IWD2_SPELL_SHAPE, 0, shape[0], shape[1])); // :1681–1682

	// ReadInventory(act, 50) (:903, :1088–1145): 50 slot indices, the equipped slot and header.
	const slotCount = CRE_V2_2_ITEM_SLOTS;
	ms.seek(itemSlotsOffset, GEM_STREAM_START);
	cre.itemSlots = new Array(slotCount + 2);
	for (let i = 0; i < slotCount + 2; i++) cre.itemSlots[i] = ms.readWord();
	// 20 bytes on disc (8 + 2 + 3×2 + 4, :1125–1128), the same record as V1.0's
	ms.seek(itemsOffset, GEM_STREAM_START);
	for (let i = 0; i < itemsCount; i++) {
		cre.items.push({
			resRef: decodeFixed(ms.read(8)),
			expiredDays: ms.readWord(),
			charge1: ms.readWord(),
			charge2: ms.readWord(),
			charge3: ms.readWord(),
			flags: ms.readDword(),
		});
	}
	// ReadEffects (:915–923): the generic V1/V2 blocks, sized by TotSCEFF.
	const effStride = cre.totSceff === 1 ? CRE_EFFECT_V2_SIZE : CRE_EFFECT_V1_SIZE;
	ms.seek(effectsOffset, GEM_STREAM_START);
	for (let i = 0; i < effectsCount; i++)
		cre.effects.push({
			version: cre.totSceff === 1 ? 2 : 1,
			bytes: new Uint8Array(ms.read(effStride)),
		});
	return cre;
}

/** Parse a CRE V1.0 (BG1/BG2/BG2:EE), V1.2 (PST) or V2.2 (IWD2) body. Signatures this decoder does
 * not carry (V9.0, V0.0) are refused with a logged, named error (see packages/engine-docs/mechanics/resources/cre-v2-2.md). */
export function parseCre({ name, bytes }) {
	const ms = new MemoryStream(name, bytes);
	const version = ms.readRTrimString(8);
	const pstLayout = isPstLayout(version);
	if (version === CRE_V2_2 && bytes.length < CRE_V2_2_FIXED_SIZE) {
		// Port addition (rule 12): upstream's short reads leave zeros and then trip the page-offset
		// assert (:1670); the port refuses a body that ends before the dialog resref by name.
		Log(
			LogLevel.ERROR,
			"CREImporter",
			"parseCre: {} is a CRE V2.2 of {} bytes; its fixed part needs {}",
			name,
			bytes.length,
			CRE_V2_2_FIXED_SIZE,
		);
		throw new BinaryFormatError(
			`CRE V2.2 ${name} is ${bytes.length} bytes, shorter than its ${CRE_V2_2_FIXED_SIZE}-byte fixed part`,
		);
	}
	if (version !== CRE_V1_0 && !pstLayout && version !== CRE_V2_2) {
		// Upstream's signature table (CREImporter.cpp:452–471) also knows V9.0/V0.0;
		// this decoder reads V1.0, V1.2 and V2.2, so say which versions it WANTS (rule 12).
		Log(
			LogLevel.ERROR,
			"CREImporter",
			"parseCre: {} carries CRE '{}'; only '{}', '{}' and '{}' are decoded (CREImporter.cpp:452–471)",
			name,
			version,
			CRE_V1_0,
			CRE_V1_2,
			CRE_V2_2,
		); // port addition
		throw new UnsupportedFormatError(
			`Unsupported CRE version ${JSON.stringify(version)} (only ${JSON.stringify(CRE_V1_0)}, ${JSON.stringify(CRE_V1_2)} and ${JSON.stringify(CRE_V2_2)} are decoded)`,
			{ file: name },
		);
	}
	if (version === CRE_V1_1_PSTEE) {
		// Port deviation (owner directive 2026-12-14, AGENTS.md rule 25; NearInfinity
		// CreResource.java:568, :759, :1647, :2010): GemRB refuses "CRE V1.1" (CREImporter.cpp:
		// 452–474), so four PST:EE creatures placed in AR0601/AR0603/AR0605 never appear. Their
		// header is V1.2's (section table at 0x344, 888-byte header) and their item table is the
		// 38-slot one, as NearInfinity reads them. EE-RES-1.
		Log(
			LogLevel.WARNING,
			"CREImporter",
			"parseCre: {} is signed '{}'; read with the '{}' header and 38 item slots (NearInfinity)",
			name,
			version,
			CRE_V1_2,
		);
	}
	const cre = new Cre();
	cre.version = version;
	cre.longStrRef = ms.readDword();
	cre.shortStrRef = ms.readDword();
	cre.flags = ms.readDword();
	cre.xpValue = ms.readDword();
	cre.xp = ms.readDword();
	cre.gold = ms.readDword();
	cre.state = ms.readDword();
	cre.hp = ms.readWordSigned(); // signed as GemRB treats HP
	cre.maxHp = ms.readWord();
	cre.animId = ms.readDword();
	for (let i = 0; i < 7; i++) cre.colors[i] = ms.readByte();
	cre.totSceff = ms.readByte() ? 1 : 0;
	cre.smallPortrait = decodeFixed(ms.read(8));
	cre.largePortrait = decodeFixed(ms.read(8));
	// CREImporter.cpp:891–908 — everything after the shared 60 bytes is GetActorIWD2's.
	if (version === CRE_V2_2) return parseIwd2Body(ms, cre);
	cre.reputation = ms.readByte(); // ieByte, unsigned (CREImporter.cpp:1292)
	cre.hideInShadows = ms.readByte();
	// CREImporter.cpp:1295–1298 — the FIRST word (0x46) is discarded ("last computed
	// value"); SetNatural gets the SECOND word (0x48).
	cre.effectiveAc = ms.readWordSigned(); // 0x46, discarded upstream
	cre.naturalAc = ms.readWordSigned(); // 0x48 → AC.SetNatural
	for (let i = 0; i < 4; i++) cre.acMods[i] = ms.readWordSigned();
	// ToHit and APR are SIGNED upstream (`ieByteSigned tmpByte` reads,
	// CREImporter.cpp:1303–1309 GetActorBG): the ToHit byte feeds
	// `ToHit.SetBase(tmpByte)` verbatim (ToHitStats::SetBase stores raw,
	// CombatInfo.cpp:228–235), so a ≥128 byte is a *negative* threshold —
	// a hit `d20 + AC > thac0` then always lands (except nat 1). APR keeps
	// the raw byte here; the ×2/>10→−11 fold is the importer's job
	// (:1302–1305), applied at area boot.
	cre.thac0 = ms.readByteSigned();
	cre.numAttacks = ms.readByteSigned();
	// The save + resist block is SIGNED upstream (ieByteSigned —
	// CREImporter.cpp:1310–1314 saves, :1315–1325 resistances; negative
	// saves/resists are real in shipped data, so a 0xCE byte reads as −50,
	// not 206 — damageActor's resistance guard must see the sign). Skills
	// are ieByte except luck, ieByteSigned (:1326–1335).
	for (let i = 0; i < 5; i++) cre.saves[i] = ms.readByteSigned();
	for (let i = 0; i < 11; i++) cre.resistances[i] = ms.readByteSigned();
	for (let i = 0; i < 9; i++) cre.skills[i] = ms.readByte();
	cre.skills[9] = ms.readByteSigned(); // luck
	for (let i = 0; i < 20; i++) cre.proficiencies[i] = ms.readByte(); // 0x6e–0x81
	cre.turnUndead = ms.readByte();
	cre.tracking = ms.readByte();
	cre.reserved84 = new Uint8Array(ms.read(32)); // 0x84
	// 0xa4: the per-creature strref block (sounds, death variable, etc.)
	for (let i = 0; i < CRE_STRREF_COUNT; i++) cre.strrefs[i] = ms.readDword();
	// 0x234: levels, gender byte, ability scores, morale, kit
	cre.level = ms.readByte();
	cre.level2 = ms.readByte();
	cre.level3 = ms.readByte();
	cre.sexByte = ms.readByte();
	cre.strength = ms.readByte();
	cre.strengthExtra = ms.readByte();
	cre.intelligence = ms.readByte();
	cre.wisdom = ms.readByte();
	cre.dexterity = ms.readByte();
	cre.constitution = ms.readByte();
	cre.charisma = ms.readByte();
	cre.morale = ms.readByte();
	cre.moraleBreak = ms.readByte();
	cre.racialEnemy = ms.readByte();
	// GemRB reads morale recovery as a byte then skips the 0x243 byte
	// ("MageSpecUpperWorld") before the kit dword (CREImporter.cpp:1376).
	cre.moraleRecovery = ms.readByte();
	cre.mageSpecByte = ms.readByte(); // 0x243, reserved
	// PST reads the kit dword as stored (CREImporter.cpp:1011); BG swaps its words (:1378–1380).
	const kitRaw = ms.readDword();
	cre.kit = pstLayout ? kitRaw : swapKitWords(kitRaw);
	for (let i = 0; i < 5; i++) cre.scripts[i] = decodeFixed(ms.read(8));
	if (pstLayout) {
		// GetActorPST (CREImporter.cpp:1018–1058), 0x270–0x313
		const dwords = new Uint8Array(ms.read(36));
		const overlayOffset = ms.readDword();
		const overlaySize = ms.readDword();
		const xpMage = ms.readDword();
		const xpThief = ms.readDword();
		const internals = Array.from({ length: 10 }, () => ms.readWord());
		const deathCounters = Array.from({ length: 4 }, () => ms.readByteSigned());
		const killVarRaw = new Uint8Array(ms.read(32));
		cre.pst = {
			dwords,
			overlayOffset,
			overlaySize,
			xpMage,
			xpThief,
			internals,
			deathCounters,
			killVarRaw,
			killVar: decodeFixed(killVarRaw),
			dialogRange: ms.readByte(),
			personalSpace: ms.readByte(),
			unknown2de: ms.readByte(),
			colorCount: ms.readByte(),
			appearanceFlags: ms.readDword(),
			colors: Array.from({ length: 7 }, () => ms.readWord()),
			colorBytes: new Uint8Array(ms.read(10)),
			unknown2fc: new Uint8Array(ms.read(16)),
			word1: ms.readWord(),
			word2: ms.readWord(),
			unknown310: ms.readByte(),
			species: ms.readByte(), // 0x311
			team: ms.readByte(),
			faction: ms.readByte(),
		};
	}
	cre.ea = ms.readByte();
	cre.general = ms.readByte();
	cre.race = ms.readByte();
	cre.class = ms.readByte();
	cre.specific = ms.readByte();
	cre.sex = ms.readByte();
	cre.specialCases = new Uint8Array(ms.read(5)); // 0x276
	cre.alignment = ms.readByte();
	cre.globalId = ms.readWord();
	cre.localId = ms.readWord();
	cre.scriptNameRaw = new Uint8Array(ms.read(32)); // 0x280
	cre.scriptName = decodeFixed(cre.scriptNameRaw); // reader is now at 0x2a0 (V1.2: 0x344)
	cre.dialogResRef = ""; // set below after section table (0x2cc)

	// Section table 0x2a0 … 0x2cb, dialog resref 0x2cc, fixed block ends 0x2d4.
	/** @type {Record<CreSectionKind, number>} */
	const off = {};
	const counts = {};
	off.known = ms.readDword();
	counts.known = ms.readDword();
	off.memorization = ms.readDword();
	counts.memorization = ms.readDword();
	off.memorized = ms.readDword();
	counts.memorized = ms.readDword();
	off.itemSlots = ms.readDword();
	off.items = ms.readDword();
	counts.items = ms.readDword();
	off.effects = ms.readDword();
	counts.effects = ms.readDword();
	cre.dialogResRef = decodeFixed(ms.read(8));

	// Upstream never validates the layout: it seeks to each section's stored offset
	// and reads only non-zero counts (CREImporter.cpp seeks per section). Gaps,
	// reordering or trailing bytes load fine upstream, so no contiguity/EOF throws.
	const effStride = cre.totSceff === 1 ? CRE_EFFECT_V2_SIZE : CRE_EFFECT_V1_SIZE;
	const sizes = {
		known: counts.known * 12,
		memorization: counts.memorization * 16,
		memorized: counts.memorized * 12,
		itemSlots: (creItemSlotCount(version) + 2) * 2,
		items: counts.items * 20,
		effects: counts.effects * effStride,
	};
	const layout = Object.keys(sizes)
		.map((kind) => ({
			kind: /** @type {CreSectionKind} */ (kind),
			offset: off[/** @type {CreSectionKind} */ (kind)],
			size: sizes[kind],
		}))
		.sort((a, b) => a.offset - b.offset || a.size - b.size);
	for (const s of layout) {
		if (s.size === 0) {
			// GemRB reads a section only when its count is non-zero, so the offset of an empty one is
			// never dereferenced (a few EE CREs, e.g. OHHGHST1, carry garbage there). Keep the raw
			// value so serializeCre stays byte-identical.
			cre.emptyOffsets ??= {};
			cre.emptyOffsets[s.kind] = s.offset;
		}
	}
	cre.layout = layout.map((s) => s.kind);

	for (const s of layout) {
		ms.seek(s.offset, GEM_STREAM_START);
		switch (s.kind) {
			case "known":
				for (let i = 0; i < counts.known; i++) {
					cre.knownSpells.push({
						resRef: decodeFixed(ms.read(8)),
						level: ms.readWord(),
						type: ms.readWord(),
					});
				}
				break;
			case "memorization":
				for (let i = 0; i < counts.memorization; i++) {
					cre.spellPages.push({
						level: ms.readWord(),
						slotCount: ms.readWord(),
						afterEffects: ms.readWord(),
						type: ms.readWord(),
						memorizedIndex: ms.readDword(),
						memorizedCount: ms.readDword(),
					});
				}
				break;
			case "memorized":
				for (let i = 0; i < counts.memorized; i++) {
					cre.memorizedSpells.push({
						resRef: decodeFixed(ms.read(8)),
						flags: ms.readDword(),
					});
				}
				break;
			case "itemSlots":
				for (let i = 0; i < creItemSlotCount(version) + 2; i++) cre.itemSlots[i] = ms.readWord();
				break;
			case "items":
				for (let i = 0; i < counts.items; i++) {
					cre.items.push({
						resRef: decodeFixed(ms.read(8)),
						expiredDays: ms.readWord(),
						charge1: ms.readWord(),
						charge2: ms.readWord(),
						charge3: ms.readWord(),
						flags: ms.readDword(),
					});
				}
				break;
			case "effects":
				for (let i = 0; i < counts.effects; i++) {
					cre.effects.push({
						version: cre.totSceff === 1 ? 2 : 1,
						bytes: new Uint8Array(ms.read(effStride)),
					});
				}
				break;
			default:
				break;
		}
	}
	return cre;
}

/** The 20-byte item entries (PutInventory, CREImporter.cpp:1977–2011). */
function writeItems(w, cre) {
	for (const it of cre.items) {
		w.resRef(it.resRef);
		w.u16(it.expiredDays);
		w.u16(it.charge1);
		w.u16(it.charge2);
		w.u16(it.charge3);
		w.u32(it.flags);
	}
}

/** PutActor's V2_2 tail (CREImporter.cpp:2683–2791): the fixed part, the page table, the sections. */
function serializeIwd2Body(w, cre) {
	const { fixed, pages } = cre.iwd2;
	w.bytes(fixed);
	if (w.size !== CRE_V2_2_TABLE) {
		throw new BinaryFormatError(`CRE V2.2 fixed block drift: wrote 0x${w.size.toString(16)}`);
	}
	// GetStoredFileSize (:1862–1894): the pages follow the header back to back
	let cursor = CRE_V2_2_FIXED_SIZE;
	const offsets = pages.map((page) => {
		const start = cursor;
		cursor += page.entries.length * 16 + 8;
		return start;
	});
	const range = (from, to, value) => {
		for (let i = from; i < to; i++) w.u32(value(i));
	};
	const count = (i) => pages[i].entries.length;
	range(0, 63, (i) => offsets[i]); // seven class books
	range(0, 63, count);
	range(63, 72, (i) => offsets[i]); // domain
	range(63, 72, count);
	for (let i = 72; i < 75; i++) w.u32(offsets[i]).u32(count(i)); // innate, song, shape
	const itemsOffset = cursor + CRE_V2_2_ITEM_SLOTS * 2 + 4;
	const effectsOffset = itemsOffset + cre.items.length * 20;
	w.u32(cursor);
	// :2724–2727 writes 0 for an empty section; an unedited record keeps its stored offset
	w.u32(cre.items.length ? itemsOffset : (cre.emptyOffsets?.items ?? 0));
	w.u32(cre.items.length);
	w.u32(cre.effects.length ? effectsOffset : (cre.emptyOffsets?.effects ?? 0));
	w.u32(cre.effects.length);
	writeFixed(w, cre.dialogResRef, 8);
	for (const page of pages) {
		for (const e of page.entries) w.u32(e.index).u32(e.total).u32(e.memorized).u32(e.unknown);
		w.u32(page.slotCount).u32(page.slotCountWithBonus);
	}
	for (let i = 0; i < CRE_V2_2_ITEM_SLOTS + 2; i++) w.u16(cre.itemSlots[i] ?? CRE_EMPTY_SLOT);
	writeItems(w, cre);
	for (const e of cre.effects) w.bytes(e.bytes);
	return w.build();
}

/**
 * Serialize a CRE; with no edits this is byte-identical to the input when every resref field
 * terminates cleanly (BG1:EE has 30/400 records that do not — see the module header, CRE-27-4).
 *
 * @param {Cre} cre
 * @returns {Uint8Array}
 */
export function serializeCre(cre) {
	const pstLayout = isPstLayout(cre.version);
	const iwd2Layout = cre.version === CRE_V2_2;
	if (cre.version !== CRE_V1_0 && !pstLayout && !iwd2Layout) {
		Log(LogLevel.ERROR, "CREImporter", "serializeCre: no writer for CRE '{}'", cre.version);
		throw new UnsupportedFormatError(`Cannot serialize CRE version ${cre.version}`);
	}
	if (pstLayout && !cre.pst) {
		Log(
			LogLevel.ERROR,
			"CREImporter",
			"serializeCre: a '{}' record has no PST fields",
			cre.version,
		);
		throw new BinaryFormatError(`CRE ${cre.version} record without its PST fields`);
	}
	if (iwd2Layout && !cre.iwd2) {
		Log(LogLevel.ERROR, "CREImporter", "serializeCre: a '{}' record has no IWD2 fields", CRE_V2_2);
		throw new BinaryFormatError(`CRE ${CRE_V2_2} record without its IWD2 fields`);
	}
	const fixedSize = creFixedSize(cre.version);
	const slotCount = creItemSlotCount(cre.version);
	const w = new ByteWriter();
	writeFixed(w, cre.version, 8);
	w.u32(cre.longStrRef);
	w.u32(cre.shortStrRef);
	w.u32(cre.flags);
	w.u32(cre.xpValue);
	w.u32(cre.xp);
	w.u32(cre.gold);
	w.u32(cre.state);
	w.i16(cre.hp);
	w.u16(cre.maxHp);
	w.u32(cre.animId);
	for (const c of cre.colors) w.u8(c);
	w.u8(cre.totSceff ? 1 : 0);
	w.resRef(cre.smallPortrait);
	w.resRef(cre.largePortrait);
	if (iwd2Layout) return serializeIwd2Body(w, cre);
	w.u8(cre.reputation);
	w.u8(cre.hideInShadows);
	// byte order 0x46 then 0x48 (labels follow the swapped parse: effectiveAc@0x46,
	// naturalAc@0x48); export sets both to AC.GetNatural() (:503–504) as upstream
	w.i16(cre.effectiveAc);
	w.i16(cre.naturalAc);
	for (const m of cre.acMods) w.i16(m);
	w.i8(cre.thac0); // signed symmetric read, see decoder @0x52 comment
	w.i8(cre.numAttacks); // raw pre-fold byte (fold lives in sim/area-boot)
	for (const s of cre.saves) w.i8(s); // signed, see decoder :1310–1335
	for (const r of cre.resistances) w.i8(r);
	for (let i = 0; i < 9; i++) w.u8(cre.skills[i]);
	w.i8(cre.skills[9]); // luck
	for (const p of cre.proficiencies) w.u8(p);
	w.u8(cre.turnUndead);
	w.u8(cre.tracking);
	w.bytes(cre.reserved84); // 32 B reserved
	for (let i = 0; i < CRE_STRREF_COUNT; i++) w.u32(cre.strrefs[i]);
	w.u8(cre.level);
	w.u8(cre.level2);
	w.u8(cre.level3);
	w.u8(cre.sexByte);
	w.u8(cre.strength);
	w.u8(cre.strengthExtra);
	w.u8(cre.intelligence);
	w.u8(cre.wisdom);
	w.u8(cre.dexterity);
	w.u8(cre.constitution);
	w.u8(cre.charisma);
	w.u8(cre.morale);
	w.u8(cre.moraleBreak);
	w.u8(cre.racialEnemy);
	w.u8(cre.moraleRecovery);
	w.u8(cre.mageSpecByte); // reserved byte at 0x243 ("MageSpecUpperWorld")
	// PST stores the kit as is (CREImporter.cpp:2268–2270); BG swaps its words (:2271–2274).
	w.u32(pstLayout ? cre.kit >>> 0 : swapKitWords(cre.kit));
	for (const s of cre.scripts) w.resRef(s);
	if (pstLayout) {
		// PutActorPST (CREImporter.cpp:2319–2350)
		const t = cre.pst;
		w.bytes(t.dwords);
		w.u32(t.overlayOffset);
		w.u32(t.overlaySize);
		w.u32(t.xpMage);
		w.u32(t.xpThief);
		for (const v of t.internals) w.u16(v);
		for (const v of t.deathCounters) w.i8(v);
		w.bytes(t.killVarRaw);
		w.u8(t.dialogRange);
		w.u8(t.personalSpace);
		w.u8(t.unknown2de);
		w.u8(t.colorCount);
		w.u32(t.appearanceFlags);
		for (const v of t.colors) w.u16(v);
		w.bytes(t.colorBytes);
		w.bytes(t.unknown2fc);
		w.u16(t.word1);
		w.u16(t.word2);
		w.u8(t.unknown310);
		w.u8(t.species);
		w.u8(t.team);
		w.u8(t.faction);
	}
	w.u8(cre.ea);
	w.u8(cre.general);
	w.u8(cre.race);
	w.u8(cre.class);
	w.u8(cre.specific);
	w.u8(cre.sex);
	w.bytes(cre.specialCases); // 5 B
	w.u8(cre.alignment);
	w.u16(cre.globalId);
	w.u16(cre.localId);
	w.bytes(cre.scriptNameRaw); // exact 32 B script-name block
	if (w.size !== fixedSize - 52) {
		// -52 = 11 table dwords (44) + dialog resref (8)
		throw new BinaryFormatError(`CRE fixed block drift: wrote 0x${w.size.toString(16)}`);
	}

	// Patch section table + dialog resref against the layout order.
	const offsets = {};
	let cursor = fixedSize;
	for (const kind of cre.layout) {
		offsets[kind] = cursor;
		cursor += sectionSize(kind, cre);
	}
	const rawOff = (kind) => (sectionSize(kind, cre) === 0 ? cre.emptyOffsets?.[kind] : undefined);
	for (const kind of ["known", "memorization", "memorized"]) {
		w.u32(rawOff(kind) ?? offsets[kind]);
		w.u32(sectionCount(kind, cre));
	}
	w.u32(offsets.itemSlots);
	w.u32(rawOff("items") ?? offsets.items);
	w.u32(cre.items.length);
	w.u32(rawOff("effects") ?? offsets.effects);
	w.u32(cre.effects.length);
	writeFixed(w, cre.dialogResRef, 8);
	if (w.size !== fixedSize) {
		throw new BinaryFormatError(`CRE fixed block drift: wrote 0x${w.size.toString(16)}`);
	}

	for (const kind of cre.layout) {
		switch (kind) {
			case "known":
				for (const s of cre.knownSpells) {
					w.resRef(s.resRef);
					w.u16(s.level);
					w.u16(s.type);
				}
				break;
			case "memorization":
				for (const p of cre.spellPages) {
					w.u16(p.level);
					w.u16(p.slotCount);
					w.u16(p.afterEffects);
					w.u16(p.type);
					w.u32(p.memorizedIndex);
					w.u32(p.memorizedCount);
				}
				break;
			case "memorized":
				for (const s of cre.memorizedSpells) {
					w.resRef(s.resRef);
					w.u32(s.flags);
				}
				break;
			case "itemSlots":
				for (let i = 0; i < slotCount + 2; i++) w.u16(cre.itemSlots[i] ?? CRE_EMPTY_SLOT);
				break;
			case "items":
				writeItems(w, cre);
				break;
			case "effects":
				for (const e of cre.effects) w.bytes(e.bytes);
				break;
			default:
				break;
		}
	}
	return w.build();
}
