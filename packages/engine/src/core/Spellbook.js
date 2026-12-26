// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Spellbook.cpp core/Spellbook.h
// Purpose: Known and memorized spells, level slots, charging, and casting stock.
// Readiness: 99% (partial)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

/**
 * Spellbook — port of GemRB `core/Spellbook.cpp` / `core/Spellbook.h`.
 *
 * Known and memorized spells organized as spells[type][level] pages
 * (CRESpellMemorization), with slot counts, sorcerer-style depletion, and
 * innate handling. The spellid→type lookup (GetType/alltypes) is a later stage;
 * the resref-based queries, page/slot bookkeeping and the ORDERED_KNOWN_SPELLS
 * descending-name insert (Spellbook.cpp:527–541, r1457) are ported here.
 */

// Interface::HasFeature (Interface.cpp:1397–1400) — the canonical store, the default for an unset seam (UE-UA-5)
import {
	hasFeature as coreHasFeature,
	GFFlags,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_SONG,
	IE_SPELL_TYPE_WIZARD,
	NUM_SPELLTYPES,
} from "@gemrb-js/formats/core/globals.js";
import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { SpecialSpell } from "./GameData.js";

export const MAX_SPELL_LEVEL = 16; // Spellbook.h:27
export const HS_DEPLETE = 1; // Spellbook.h:30
// LearnSpell flags (Spellbook.h:32–37).
export const LS_ADDXP = 1;
export const LS_LEARN = 2;
export const LS_STATS = 4;
export const LS_MEMO = 8;
export const LS_NOXP = 16;
// LearnSpell results (Spellbook.h:39–46).
export const LSR_OK = 0;
export const LSR_KNOWN = 1;
export const LSR_INVALID = 2;
export const LSR_FAILED = 3;
export const LSR_STAT = 4;
export const LSR_LEVEL = 5;
export const LSR_FULL = 6;

export {
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_SONG,
	IE_SPELL_TYPE_WIZARD,
	NUM_SPELLTYPES,
};
// ieIWD2SpellType (Spellbook.h:58–70).
export const IE_IWD2_SPELL_BARD = 0;
export const IE_IWD2_SPELL_CLERIC = 1;
export const IE_IWD2_SPELL_DRUID = 2;
export const IE_IWD2_SPELL_PALADIN = 3;
export const IE_IWD2_SPELL_RANGER = 4;
export const IE_IWD2_SPELL_SORCERER = 5;
export const IE_IWD2_SPELL_WIZARD = 6;
export const IE_IWD2_SPELL_DOMAIN = 7;
export const IE_IWD2_SPELL_INNATE = 8;
export const IE_IWD2_SPELL_SONG = 9;
export const IE_IWD2_SPELL_SHAPE = 10;
export const NUM_IWD2_SPELLTYPES = 11; // Spellbook.h:72

// spellid→book-type tables (Spellbook.cpp:105–113).
const SECTIONS = [3, 0, 1, 2, 2];
const ARCANETYPES = [
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
	IE_IWD2_SPELL_DOMAIN,
];
const DIVINETYPES = [
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DRUID,
	IE_IWD2_SPELL_PALADIN,
	IE_IWD2_SPELL_RANGER,
	IE_IWD2_SPELL_DOMAIN,
];
const ALLTYPES = [DIVINETYPES, ARCANETYPES];

/** GetType (Spellbook.cpp:115–141) — spellid → book type / multi-book lookup. */
export function getSpellType(spellid, iwd2Style = IWD2Style) {
	let type = Math.floor(spellid / 1000);
	if (type > 4) return { type: -1, bookcount: 0, idx: -1 };
	let idx = -1;
	let bookcount = 0;
	if (iwd2Style) {
		if (type === 1) {
			idx = 0;
			bookcount = DIVINETYPES.length;
		} else if (type === 2) {
			idx = 1;
			bookcount = ARCANETYPES.length;
		} else if (type === 3) {
			type = IE_IWD2_SPELL_INNATE;
		}
	} else {
		type = SECTIONS[type];
		if (type >= NUM_BOOK_TYPES) return { type: -1, bookcount: 0, idx: -1 };
	}
	return { type, bookcount, idx };
}

// Module-level book configuration (Spellbook.cpp statics).
let NUM_BOOK_TYPES = NUM_SPELLTYPES;
let IWD2Style = false;
let SBInitialized = false;

/** CREKnownSpell (Spellbook.h:74–78). */
export class CREKnownSpell {
	constructor(resref = "", level = 0, type = 0) {
		this.SpellResRef = resref;
		this.Level = level;
		this.Type = type;
	}
}

/** CREMemorizedSpell (Spellbook.h:80–83). */
export class CREMemorizedSpell {
	constructor(resref = "", flags = 0) {
		this.SpellResRef = resref;
		this.Flags = flags;
	}
}

/** CRESpellMemorization (Spellbook.h:85–94) — one spell page. */
export class CRESpellMemorization {
	constructor(type = 0, level = 0) {
		this.Level = level;
		this.SlotCount = 0;
		this.SlotCountWithBonus = 0;
		this.Type = type;
		/** @type {CREKnownSpell[]} */
		this.knownSpells = [];
		/** @type {CREMemorizedSpell[]} */
		this.memorizedSpells = [];
	}
}

/** SpellExtHeader (Spellbook.h:95–112) — a resolved memorized-spell entry. */
export class SpellExtHeader {
	constructor() {
		this.level = 0;
		this.count = 0;
		this.type = 0;
		this.headerindex = 0;
		this.slot = 0;
		this.SpellForm = 0;
		this.memorisedIcon = "";
		this.Target = 0;
		this.TargetNumber = 0;
		this.Range = 0;
		this.Projectile = 0;
		this.CastingTime = 0;
		this.spellName = "";
		this.strref = 0;
	}
}

/**
 * The `GetImporter<ActorMgr>(IE_CRE_CLASS_ID)` seam (Spellbook.cpp:470).
 *
 * Upstream fetches the CRE importer from PluginMgr by class id and asks it for the IWD2 book
 * type. The port cannot import `plugins/CREImporter/CREImporter.js` from here: that module
 * imports `Scriptable/Actor.js`, which builds its `booksiwd2` table out of this file's
 * `IE_IWD2_SPELL_*` constants at module scope, so the edge closes a cycle that leaves those
 * constants in their TDZ. Same shape as EffectQueueFactory.js ("one leaf module both sides can
 * import", r1686 W10-FXA-10): the importer registers its resolver here when it loads, and this
 * file reads the registered one — W19-S3-01.
 */
let findSpellTypeResolver = null;

/** Register the ActorMgr spell-book resolver (called by CREImporter.js at load). */
export function setFindSpellTypeResolver(fn) {
	findSpellTypeResolver = fn;
}

/** The registered resolver, or null when the CRE importer has not been loaded. */
export function getFindSpellTypeResolver() {
	return findSpellTypeResolver;
}

export class Spellbook {
	/** @param {{hasFeature?: (f:number)=>boolean, innate?: number, getSpell?: Function}} [services] */
	constructor(services = {}) {
		// Spellbook.cpp:29–31 — the constructor itself runs InitializeSpellbook() when
		// the statics are unset, so a book built outside boot() still gets the game's
		// book count and IWD2 flag. r1686 W10-FXA-12: only boot.js called it, so a
		// `new Spellbook()` made earlier (tests, tools, an embedding host) silently kept
		// 3 book types and IWD2Style=false.
		if (!SBInitialized) Spellbook.initializeSpellbook(services.hasFeature ?? coreHasFeature);
		this.services = services;
		/** @type {CRESpellMemorization[][]} */
		this.spells = Array.from({ length: NUM_BOOK_TYPES }, () => []);
		/** @type {SpellExtHeader[]} */
		this.spellinfo = [];
		this.sorcerer = 0;
		// Spellbook.cpp:28–40 — each book has the innate mask for its game rules.
		this.innate = services.innate ?? 1 << (IWD2Style ? IE_IWD2_SPELL_INNATE : IE_SPELL_TYPE_INNATE);
	}

	/** InitializeSpellbook (Spellbook.cpp:42–55). */
	static initializeSpellbook(hasFeature = () => false) {
		if (!SBInitialized) {
			SBInitialized = true;
			if (hasFeature(GFFlags.HAS_SPELLLIST)) {
				NUM_BOOK_TYPES = NUM_IWD2_SPELLTYPES;
				IWD2Style = true;
			} else {
				NUM_BOOK_TYPES = NUM_SPELLTYPES;
				if (hasFeature(GFFlags.IWD_MAP_DIMENSIONS)) NUM_BOOK_TYPES++; // iwd songs full members
				IWD2Style = false;
			}
		}
	}

	/** ReleaseMemory (Spellbook.cpp:57–60) — reset the static init latch. */
	static releaseMemory() {
		SBInitialized = false;
	}

	/** GetTypes (Spellbook.cpp:303–306). */
	getTypes() {
		return NUM_BOOK_TYPES;
	}

	/** IsIWDSpellBook (Spellbook.cpp:308–311) — the book-type style latch. */
	isIWDSpellBook() {
		return IWD2Style;
	}

	/** GetSpellLevelCount (Spellbook.cpp:313–317). */
	getSpellLevelCount(type) {
		return this.spells[type]?.length ?? 0;
	}

	/** GetTotalPageCount (Spellbook.cpp:319–326). */
	getTotalPageCount() {
		let total = 0;
		for (let type = 0; type < NUM_BOOK_TYPES; type++) total += this.getSpellLevelCount(type);
		return total;
	}

	/** GetKnownSpellsCount (Spellbook.cpp:353–360). */
	getKnownSpellsCount(type, level) {
		// the oracle's `unsigned int level` (Spellbook.cpp:353, 552, 579, 619, 736) folds a
		// negative level to 0xFFFFFFFF and answers 0/null; a signed compare fell through to
		// spells[type][-1] and threw (found-issues MAG-1)
		if (type >= NUM_BOOK_TYPES || level >>> 0 >= this.getSpellLevelCount(type)) return 0;
		return this.spells[type][level].knownSpells.length;
	}

	/** GetTotalKnownSpellsCount (Spellbook.cpp:328–338). */
	getTotalKnownSpellsCount() {
		let total = 0;
		for (let type = 0; type < NUM_BOOK_TYPES; type++) {
			let level = this.getSpellLevelCount(type);
			while (level--) total += this.getKnownSpellsCount(type, level);
		}
		return total;
	}

	/** GetMemorizedSpellsCount — the three overloads share one body: (type, real)
	 * (Spellbook.cpp:563–577), (type, page) `Spellbook.cpp:579–592` and
	 * (type, page, slot) `Spellbook.cpp:594–617`. */
	getMemorizedSpellsCount(type, levelOrReal, maybeReal) {
		// (type, real) overload
		if (typeof levelOrReal === "boolean" || levelOrReal === undefined) {
			const real = levelOrReal ?? false;
			let count = 0;
			for (const sm of this.spells[type] ?? []) {
				if (!real) {
					count += sm.memorizedSpells.length;
					continue;
				}
				for (const m of sm.memorizedSpells) if (m.Flags) count++;
			}
			return count;
		}
		// (type, level, real) overload
		const level = levelOrReal;
		const real = maybeReal ?? false;
		// the oracle's `unsigned int level` (Spellbook.cpp:353, 552, 579, 619, 736) folds a
		// negative level to 0xFFFFFFFF and answers 0/null; a signed compare fell through to
		// spells[type][-1] and threw (found-issues MAG-1)
		if (type >= NUM_BOOK_TYPES || level >>> 0 >= this.getSpellLevelCount(type)) return 0;
		if (real) {
			let count = 0;
			for (const m of this.spells[type][level].memorizedSpells) if (m.Flags) count++;
			return count;
		}
		return this.spells[type][level].memorizedSpells.length;
	}

	/** GetTotalMemorizedSpellsCount (Spellbook.cpp:340–351). */
	getTotalMemorizedSpellsCount() {
		let total = 0;
		for (let type = 0; type < NUM_BOOK_TYPES; type++) {
			let level = this.getSpellLevelCount(type);
			while (level--) total += this.getMemorizedSpellsCount(type, level, false);
		}
		return total;
	}

	/** GetKnownSpell (Spellbook.cpp:552–561). */
	getKnownSpell(type, level, index) {
		// the oracle's `unsigned int level` (Spellbook.cpp:353, 552, 579, 619, 736) folds a
		// negative level to 0xFFFFFFFF and answers 0/null; a signed compare fell through to
		// spells[type][-1] and threw (found-issues MAG-1)
		if (type >= NUM_BOOK_TYPES || level >>> 0 >= this.getSpellLevelCount(type)) return null;
		return this.spells[type][level].knownSpells[index] ?? null;
	}

	/** GetMemorizedSpell (Spellbook.cpp:619–629). */
	getMemorizedSpell(type, level, index) {
		// the oracle's `unsigned int level` (Spellbook.cpp:353, 552, 579, 619, 736) folds a
		// negative level to 0xFFFFFFFF and answers 0/null; a signed compare fell through to
		// spells[type][-1] and threw (found-issues MAG-1)
		if (type >= NUM_BOOK_TYPES || level >>> 0 >= this.getSpellLevelCount(type)) return null;
		return this.spells[type][level].memorizedSpells[index] ?? null;
	}

	/** AddSpellMemorization (Spellbook.cpp:631–658) — append a page, filling gaps. */
	addSpellMemorization(sm) {
		if (sm.Type >= NUM_BOOK_TYPES) return false;
		const s = this.spells[sm.Type];
		const level = sm.Level;
		if (level > MAX_SPELL_LEVEL) return false;
		while (s.length < level) {
			const newsm = new CRESpellMemorization(sm.Type, s.length);
			s.push(newsm);
		}
		s.push(sm);
		return true;
	}

	/** GetSpellMemorization (Spellbook.cpp:689–712) — get or create a page. */
	getSpellMemorization(type, level) {
		if (type >= NUM_BOOK_TYPES) return null;
		if (level >= this.getSpellLevelCount(type)) {
			const sm = new CRESpellMemorization(type, level);
			if (!this.addSpellMemorization(sm)) return null;
			return sm;
		}
		return this.spells[type][level];
	}

	/** AddKnownSpell (Spellbook.cpp:503–550) — the non-ordered path. */
	addKnownSpell(spl, flg = 0) {
		const type = spl.Type;
		if (type >= NUM_BOOK_TYPES) return false;
		const level = spl.Level;
		if (level >= this.getSpellLevelCount(type)) {
			const sm = new CRESpellMemorization(type, level);
			if (!this.addSpellMemorization(sm)) return false;
		}
		// Spellbook.cpp:525–541 — ORDERED_KNOWN_SPELLS (bg2/ees): insert in descending
		// spell-name order (newName.compare(curName) > 0 → insert before curName);
		// otherwise append. Name = core->GetString(gamedata->GetSpell(ref)->SpellName).
		if (this.services.hasFeature?.(GFFlags.ORDERED_KNOWN_SPELLS)) {
			const known = this.spells[type][level].knownSpells;
			const getName = (ref) =>
				this.services.getString?.(this.services.getSpell?.(ref, true)?.SpellName ?? 0) ?? "";
			const newName = getName(spl.SpellResRef);
			let pos = 0;
			while (pos < known.length && !(newName > getName(known[pos].SpellResRef))) pos++;
			known.splice(pos, 0, spl);
		} else {
			this.spells[type][level].knownSpells.push(spl);
		}
		if (1 << type === this.innate || type === IE_IWD2_SPELL_SONG || type === IE_SPELL_TYPE_SONG) {
			// Spellbook.cpp:543–544 — SlotCount/SlotCountWithBonus are ieWord (Spellbook.h:87–88): ++ wraps mod 2^16
			this.spells[type][level].SlotCount = (this.spells[type][level].SlotCount + 1) & 0xffff;
			this.spells[type][level].SlotCountWithBonus =
				(this.spells[type][level].SlotCountWithBonus + 1) & 0xffff;
		}
		if (flg) this.memorizeSpell(spl, true);
		return true;
	}

	/** KnowSpell(resref, type, level) (Spellbook.cpp:253–279). */
	knowSpell(resref, type = -1, level = -1) {
		if (typeof resref !== "string") return false;
		const ref = resref.toLowerCase();
		const subKnow = (i) => {
			for (const sm of this.spells[i] ?? []) {
				for (const ks of sm.knownSpells) {
					if (level !== -1 && ks.Level !== level) continue;
					if (ks.SpellResRef.toLowerCase() !== ref) continue;
					return true;
				}
			}
			return false;
		};
		if (type === -1) {
			for (let i = 0; i < NUM_BOOK_TYPES; i++) if (subKnow(i)) return true;
		} else if (subKnow(type)) return true;
		return false;
	}

	/** HaveSpell(resref, flags) (Spellbook.cpp:281–301). */
	haveSpell(resref, flags = 0) {
		if (typeof resref !== "string") return false;
		const ref = resref.toLowerCase();
		for (let i = 0; i < NUM_BOOK_TYPES; i++) {
			for (const sm of this.spells[i]) {
				for (const ms of sm.memorizedSpells) {
					if (!ms.Flags) continue;
					if (ms.SpellResRef.toLowerCase() !== ref) continue;
					if (!(flags & HS_DEPLETE)) return true;
					if (this.depleteSpell(ms) && this.sorcerer & (1 << i)) {
						this.depleteLevel(sm, ms.SpellResRef);
					}
					return true;
				}
			}
		}
		return false;
	}

	/** CountSpells (Spellbook.cpp:187–215). */
	countSpells(resref, type = 0xffffffff, flag = 0) {
		if (!resref) return 0;
		let i = type;
		let max = i + 1;
		let count = 0;
		if (type === 0xffffffff) {
			i = 0;
			max = NUM_BOOK_TYPES;
		}
		while (i < max) {
			for (const sm of this.spells[i] ?? []) {
				for (const spell of sm.memorizedSpells) {
					if (!resRefEquals(spell.SpellResRef, resref)) continue;
					if (flag || spell.Flags) count++;
				}
			}
			i++;
		}
		return count;
	}

	/** MemorizeSpell (Spellbook.cpp:746–763). */
	memorizeSpell(spell, usable) {
		const spellType = spell.Type;
		const sm = this.spells[spellType][spell.Level];
		if (sm.SlotCountWithBonus <= sm.memorizedSpells.length && !(this.innate & (1 << spellType))) {
			if (!(this.sorcerer & (1 << spellType))) {
				// Spellbook.cpp:750–753 refuses silently; the caller (GUIMG.js:491 /
				// GUIPR.js:349) only acts on true, so the refusal is invisible on screen
				// *and* in the dev console. Rule 12 marked port addition (MEMO24-F1).
				Log(
					LogLevel.DEBUG,
					"Spellbook",
					"MemorizeSpell: {} has no free level-{} slot ({} of {})",
					spell.SpellResRef,
					spell.Level,
					sm.memorizedSpells.length,
					sm.SlotCountWithBonus,
				);
				return false;
			}
		}
		const memSpl = new CREMemorizedSpell(spell.SpellResRef, usable ? 1 : 0);
		sm.memorizedSpells.push(memSpl);
		this.clearSpellInfo(); // Spellbook.cpp:761
		return true;
	}

	/** UnmemorizeSpell(const CREMemorizedSpell*) (Spellbook.cpp:765–780) — drop one
	 * memorized entry by identity; the GemRB.UnmemorizeSpell binding resolves the
	 * object from the type/level/index first. */
	unmemorizeKnownSpell(spell) {
		for (let i = 0; i < NUM_BOOK_TYPES; i++) {
			for (const sm of this.spells[i]) {
				const at = sm.memorizedSpells.indexOf(spell);
				if (at === -1) continue;
				sm.memorizedSpells.splice(at, 1);
				this.clearSpellInfo();
				return true;
			}
		}
		return false;
	}

	/** UnmemorizeSpell(resref, deplete, flags) (Spellbook.cpp:782–813). */
	unmemorizeSpell(spellRef, deplete = false, flags = 0) {
		for (let type = 0; type < NUM_BOOK_TYPES; type++) {
			for (const sm of this.spells[type]) {
				for (let s = 0; s < sm.memorizedSpells.length; s++) {
					const ms = sm.memorizedSpells[s];
					if (!resRefEquals(spellRef, ms.SpellResRef)) continue;
					if (flags === 1 && ms.Flags !== 0) continue; // only depleted
					if (flags === 2 && ms.Flags === 0) continue; // only non-depleted
					if (deplete) ms.Flags = 0;
					else sm.memorizedSpells.splice(s, 1);
					this.clearSpellInfo(); // Spellbook.cpp:804
					return true;
				}
			}
		}
		return false;
	}

	/**
	 * DepleteSpell (Spellbook.cpp:873–892, Spellbook.cpp:950–958) — record and type overloads
	 * merged by first-arg type. The record form depletes a charged spell
	 * (Flags→0, clearSpellInfo). The type form depletes the highest-level charged
	 * spell of that book type (scanning levels downward), and for sorcerer types
	 * also runs DepleteLevel. Returns true when a spell was depleted. Caller:
	 * fx_drain_spells (FXOpcodes.cpp:6989–6999, op 0xf4).
	 * The unused (type,page,slot) overload (Spellbook.cpp:907–929) is deferred — it indexes
	 * spells[page][type], swapped vs its own bounds check (see spec).
	 */
	depleteSpell(splOrType) {
		if (typeof splOrType !== "number") {
			if (splOrType.Flags) {
				splOrType.Flags = 0;
				this.clearSpellInfo();
				return true;
			}
			return false;
		}
		const type = splOrType;
		if (type >= NUM_BOOK_TYPES) return false;
		let j = this.getSpellLevelCount(type);
		while (j--) {
			const sm = this.spells[type][j];
			for (const spell of sm.memorizedSpells) {
				if (!this.depleteSpell(spell)) continue;
				if (this.sorcerer & (1 << type)) {
					this.depleteLevel(sm, spell.SpellResRef);
				}
				return true;
			}
		}
		return false;
	}

	/** DepleteLevel (Spellbook.cpp:894–905) — sorcerer page depletion. */
	depleteLevel(sm, except) {
		let last = "";
		for (const cms of sm.memorizedSpells) {
			if (
				cms.Flags &&
				!resRefEquals(last, cms.SpellResRef) &&
				!resRefEquals(except, cms.SpellResRef)
			) {
				last = cms.SpellResRef;
				cms.Flags = 0;
			}
		}
	}

	// --- charging / sorcerer memory (round 656, Batch 279) ---

	/**
	 * ChargeSpell (Spellbook.cpp:938–943, Spellbook.cpp:938–948) — both overloads merged by first-arg
	 * type. A CREMemorizedSpell is marked usable (Flags=1) and the spellinfo
	 * cache cleared; a resref+type charges the first matching memorized spell
	 * on each page of that type (the inner break leaves other pages scanned).
	 */
	chargeSpell(splOrRef, type) {
		if (typeof splOrRef === "string") {
			for (const sm of this.spells[type]) {
				for (const ms of sm.memorizedSpells) {
					if (resRefEquals(ms.SpellResRef, splOrRef)) {
						this.chargeSpell(ms);
						break;
					}
				}
			}
			return;
		}
		splOrRef.Flags = 1;
		this.clearSpellInfo();
		return true;
	}

	/**
	 * CreateSorcererMemory (Spellbook.cpp:840–851) — rebuild a sorcerer-style
	 * page: clear the memorized list, then memorize each known spell
	 * SlotCountWithBonus times (usable). The sorcerer bit lets memorizeSpell
	 * exceed the normal slot cap.
	 */
	createSorcererMemory(type) {
		for (const sm of this.spells[type]) {
			sm.memorizedSpells.length = 0;
			for (const ck of sm.knownSpells) {
				let cnt = sm.SlotCountWithBonus;
				while (cnt--) {
					this.memorizeSpell(ck, true);
				}
			}
		}
	}

	/**
	 * ChargeAllSpells (Spellbook.cpp:853–869) — restock every book type: a
	 * sorcerer-like page is rebuilt via CreateSorcererMemory, otherwise each
	 * memorized spell is charged. `j` walks the sorcerer bitmask (1,2,4,…).
	 */
	chargeAllSpells() {
		let j = 1;
		for (let i = 0; i < NUM_BOOK_TYPES; j += j, i++) {
			if (this.sorcerer & j) {
				this.createSorcererMemory(i);
				continue;
			}
			for (const sm of this.spells[i]) {
				for (const ms of sm.memorizedSpells) {
					this.chargeSpell(ms);
				}
			}
		}
	}

	/**
	 * FindUnchargedSpell (Spellbook.cpp:815–837) — first memorized spell with
	 * Flags==0 (depleted). `type` is an EXCLUSION bitmask (set bits skip that
	 * book type); `level` is 1-based (0 = any level). Returns the record or null.
	 */
	findUnchargedSpell(type, level) {
		let mask = 1;
		for (let i = 0; i < NUM_BOOK_TYPES; i++) {
			if (type & mask) {
				mask <<= 1;
				continue;
			}
			mask <<= 1;
			for (const sm of this.spells[i]) {
				if (level && sm.Level !== level - 1) continue;
				for (const ms of sm.memorizedSpells) {
					if (ms.Flags !== 0) continue;
					return ms;
				}
			}
		}
		return null;
	}

	// --- book type / memorization cleanup (round 657, Batch 280) ---

	/** SetBookType (Spellbook.cpp:446–449) — mark book types sorcerer-style. */
	setBookType(bt) {
		this.sorcerer |= bt;
	}

	/**
	 * RemoveMemorization (Spellbook.cpp:362–371) — erase every memorized copy of
	 * a resref from one page (known spells are untouched).
	 */
	removeMemorization(sm, resRef) {
		sm.memorizedSpells = sm.memorizedSpells.filter((ms) => !resRefEquals(ms.SpellResRef, resRef));
	}

	/** RemoveSpell(resref, onlyknown) (Spellbook.cpp:429–444). */
	removeSpell(resRef, onlyknown = false) {
		for (let i = 0; i < NUM_BOOK_TYPES; i++) {
			for (const sm of this.spells[i]) {
				const remaining = sm.knownSpells.filter((ks) => !resRefEquals(ks.SpellResRef, resRef));
				if (remaining.length === sm.knownSpells.length) continue;
				sm.knownSpells = remaining;
				if (!onlyknown) this.removeMemorization(sm, resRef);
				this.clearSpellInfo();
			}
		}
	}

	/** RemoveSpell(const CREKnownSpell*) (Spellbook.cpp:374–387) — drop one known
	 * spell by identity (the index-based GemRB.RemoveSpell binding resolves the
	 * object first, so only that entry and its memorizations go, not every book
	 * holding the same resref). */
	removeKnownSpell(spell) {
		for (let i = 0; i < NUM_BOOK_TYPES; i++) {
			for (const sm of this.spells[i]) {
				const at = sm.knownSpells.indexOf(spell);
				if (at === -1) continue;
				sm.knownSpells.splice(at, 1);
				this.removeMemorization(sm, spell.SpellResRef);
				this.clearSpellInfo();
				return true;
			}
		}
		return false;
	}

	/**
	 * LearnSpell (Spellbook.cpp:459–501). The IWD2 book type comes from the CRE importer's
	 * `FindSpellType` — `GetImporter<ActorMgr>(IE_CRE_CLASS_ID)` (:470), which the port asks
	 * for through the resolver the CRE importer registers (PluginMgr itself is not populated
	 * by boot; see the registry above). A services `findSpellType` still wins, so a host/test
	 * can inject the resolver.
	 *
	 * W19-S3-01: the miss used to be `?? 0`, and 0 is `IE_IWD2_SPELL_BARD` — a *valid*
	 * answer, so every multi-bit learn landed on the bard page with nothing reported. Now a
	 * resolver that cannot answer logs and the book keeps a class-derived type instead.
	 */
	learnSpell(spell, memo = 0, clsmsk = 0, kit = 0, level = -1) {
		const spl = new CREKnownSpell(spell.Name, 0, 0);
		if (IWD2Style) {
			let lvl = level;
			if (lvl === -1) lvl = spell.SpellLevel - 1;
			spl.Level = lvl;
			// a single-bit clsmsk is used directly as the book type.
			if (clsmsk !== 0 && (clsmsk & (clsmsk - 1)) === 0) {
				spl.Type = Math.log2(clsmsk);
			} else {
				// ActorMgr.h:19 — `FindSpellType(name, level, clsMask, kit)`, with `level` an
				// out-parameter (Spellbook.cpp:476 passes `spl->Level` by reference and reads it
				// back), so the answer travels as { type, level }.
				const finder =
					typeof this.services.findSpellType === "function"
						? this.services.findSpellType
						: getFindSpellTypeResolver();
				let resolved = null;
				if (typeof finder === "function") {
					const answer = finder(spell.Name, spl.Level, clsmsk, kit, this.services);
					// the injected form answers the type alone, the registered ActorMgr the pair
					resolved = typeof answer === "number" ? { type: answer, level: spl.Level } : answer;
				}
				if (resolved && Number.isInteger(resolved.type) && resolved.type >= 0) {
					spl.Type = resolved.type;
					spl.Level = resolved.level;
				} else {
					// The lowest set book bit is the caster's first book in mask order — derived
					// from the class, not from the bard page's default (rule 12: say it out loud).
					spl.Type = clsmsk ? Math.log2(clsmsk & -clsmsk) : spl.Type;
					Log(
						LogLevel.ERROR,
						"Spellbook",
						"LearnSpell: no FindSpellType resolver for {} (mask {}, kit {}) — keeping book type {}",
						spell.Name,
						clsmsk,
						kit,
						spl.Type,
					);
				}
			}
			// idempotent: only memo if already known at this level/type.
			if (this.knowSpell(spl.SpellResRef, spl.Type, lvl)) {
				const ret = this.memorizeSpell(spl, memo);
				return ret ? spell.SpellLevel : 0;
			}
		} else if (spell.SpellType < 6) {
			spl.Type = SPELLTYPES[spell.SpellType];
			spl.Level = Math.max(1, spell.SpellLevel) - 1;
		} else {
			spl.Type = IE_SPELL_TYPE_INNATE;
		}
		const ret = this.addKnownSpell(spl, memo);
		if (!ret) return 0;
		return spell.SpellLevel;
	}

	/** BonusSpells (Spellbook.cpp:660–676) — priest mxsplwis-style boni. */
	bonusSpells(type, abilityLevel) {
		const bonuses = this.services.gameData?.getBonusSpells(abilityLevel) ?? []; // gamedata->GetBonusSpells
		if (bonuses.length === 0 || bonuses[0] === 0) return;
		const level = this.getSpellLevelCount(type);
		// :666 asserts `level <= bonuses.size()` in debug builds only; a narrower mxsplwis row
		// would read past its end and poison SlotCountWithBonus with undefined → NaN, which then
		// answers false to every later comparison silently. Fail loudly and stop instead (rule 12).
		if (level > bonuses.length) {
			Log(
				LogLevel.WARNING,
				"Spellbook",
				"BonusSpells: type {} has {} levels but the wisdom row has only {} columns",
				type,
				level,
				bonuses.length,
			);
			return;
		}
		for (let i = 0; i < level; i++) {
			const sm = this.getSpellMemorization(type, i);
			// don't grant access to new spell levels through these boni.
			// Spellbook.h:85–89 stores the result in an ieWord.
			if (sm.SlotCountWithBonus)
				sm.SlotCountWithBonus = (sm.SlotCountWithBonus + bonuses[i]) & 0xffff;
		}
	}

	/** ClearBonus (Spellbook.cpp:678–687). */
	clearBonus() {
		for (let type = 0; type < NUM_BOOK_TYPES; type++) {
			const level = this.getSpellLevelCount(type);
			for (let i = 0; i < level; i++) {
				const sm = this.getSpellMemorization(type, i);
				sm.SlotCountWithBonus = sm.SlotCount;
			}
		}
	}

	/** SetMemorizableSpellsCount (Spellbook.cpp:714–734). */
	setMemorizableSpellsCount(value, type, level, bonus = false) {
		if (type >= NUM_BOOK_TYPES) return;
		const sm = this.getSpellMemorization(type, level);
		// SlotCount/SlotCountWithBonus are ieWord (Spellbook.h:87–88) and upstream casts
		// every store back to 16 bits (Spellbook.cpp:726, :731–732). r1686 W10-FXA-11:
		// the port stored the un-narrowed sum, so an over-range bonus diverged from the
		// register width `addKnownSpell` already honours (Spellbook.js:315–320).
		if (bonus) {
			let v = value;
			if (!v) v = sm.SlotCountWithBonus;
			// if can't cast w/o a bonus then can't cast at all!
			if (sm.SlotCount) sm.SlotCountWithBonus = (sm.SlotCountWithBonus + v) & 0xffff;
		} else {
			const oldBonus = sm.SlotCountWithBonus - sm.SlotCount;
			sm.SlotCount = value & 0xffff;
			sm.SlotCountWithBonus = (value + oldBonus) & 0xffff;
		}
	}

	/** GetMemorizableSpellsCount (Spellbook.cpp:736–744). */
	getMemorizableSpellsCount(type, level, bonus = false) {
		// the oracle's `unsigned int level` (Spellbook.cpp:353, 552, 579, 619, 736) folds a
		// negative level to 0xFFFFFFFF and answers 0/null; a signed compare fell through to
		// spells[type][-1] and threw (found-issues MAG-1)
		if (type >= NUM_BOOK_TYPES || level >>> 0 >= this.getSpellLevelCount(type)) return 0;
		const sm = this.spells[type][level];
		return bonus ? sm.SlotCountWithBonus : sm.SlotCount;
	}

	/** KnowSpell(spellid) (Spellbook.cpp:217–237). */
	knowSpellById(spellid) {
		const { type, bookcount, idx } = getSpellType(spellid);
		if (type === -1) return false;
		const id = spellid % 1000;
		if (idx === -1) return this.knowSpellIdType(id, type);
		for (let book = 0; book < bookcount; book++) {
			if (this.knowSpellIdType(id, ALLTYPES[idx][book])) return true;
		}
		return false;
	}

	/** KnowSpell(spellid, type) (Spellbook.cpp:239–251). */
	knowSpellIdType(spellid, type) {
		for (let j = 0; j < this.getSpellLevelCount(type); j++) {
			for (const ks of this.spells[type][j].knownSpells) {
				if (Number.parseInt(ks.SpellResRef.slice(4), 10) === spellid) return true;
			}
		}
		return false;
	}

	/** HaveSpell(spellid, flags) (Spellbook.cpp:144–164). */
	haveSpellById(spellid, flags = 0) {
		const { type, bookcount, idx } = getSpellType(spellid);
		if (type === -1) return false;
		const id = spellid % 1000;
		if (idx === -1) return this.haveSpellIdType(id, type, flags);
		for (let book = 0; book < bookcount; book++) {
			if (this.haveSpellIdType(id, ALLTYPES[idx][book], flags)) return true;
		}
		return false;
	}

	/** HaveSpell(spellid, type, flags) (Spellbook.cpp:166–184). */
	haveSpellIdType(spellid, type, flags) {
		const count = this.getSpellLevelCount(type);
		for (let j = 0; j < count; j++) {
			const sm = this.spells[type][j];
			for (const ms of sm.memorizedSpells) {
				if (!ms.Flags) continue;
				if (Number.parseInt(ms.SpellResRef.slice(4), 10) !== spellid) continue;
				if (!(flags & HS_DEPLETE)) return true;
				if (this.depleteSpell(ms) && this.sorcerer & (1 << type)) {
					this.depleteLevel(sm, ms.SpellResRef);
				}
				return true;
			}
		}
		return false;
	}

	/** RemoveSpell(spellid) (Spellbook.cpp:394–411). */
	removeSpellById(spellid) {
		const { type, bookcount, idx } = getSpellType(spellid);
		if (type === -1) return;
		const id = spellid % 1000;
		if (idx === -1) {
			this.removeSpellIdType(id, type);
			return;
		}
		for (let book = 0; book < bookcount; book++) this.removeSpellIdType(id, ALLTYPES[idx][book]);
	}

	/**
	 * RemoveSpell(spellid, type) (Spellbook.cpp:413–426) — drop every known spell
	 * of the book type whose resref parses to `spellid` (`atoi(resref + 4)`), and
	 * for each hit the memorized copies **of that same resref**, then clear the
	 * spellinfo cache (`:418–422`). Keying the memorization sweep by the parsed id
	 * instead would also erase a different spell that shares the number
	 * (`SPWI304` vs `SPPR304`), and skipping the cache clear would leave
	 * `GetSpellInfoSize`/`FindSpellInfo` answering from a stale vector.
	 */
	removeSpellIdType(spellid, type) {
		for (let j = 0; j < this.getSpellLevelCount(type); j++) {
			const sm = this.spells[type][j];
			// C `atoi("")` is 0, so a resref shorter than 5 chars reads as id 0
			const matched = sm.knownSpells.filter(
				(ks) => (Number.parseInt(ks.SpellResRef.slice(4), 10) || 0) === spellid,
			);
			for (const ks of matched) {
				sm.knownSpells = sm.knownSpells.filter((k) => k !== ks);
				this.removeMemorization(sm, ks.SpellResRef); // :420
				this.clearSpellInfo(); // :421
			}
		}
	}

	/** ClearSpellInfo (Spellbook.cpp:960–963). */
	clearSpellInfo() {
		this.spellinfo.length = 0;
	}

	/** FindSpellInfo(level, type, name) (Spellbook.cpp:1025–1036). */
	findSpellInfo(level, type, spellname) {
		for (let i = this.spellinfo.length - 1; i >= 0; i--) {
			const seh = this.spellinfo[i];
			if (seh.level !== level || seh.type !== type || seh.spellName !== spellname) continue;
			return seh;
		}
		return null;
	}

	/**
	 * FindSpellInfo(SpellExtHeader& array, const ResRef& spellName, unsigned int type)
	 * (Spellbook.cpp:1004–1023) — the resref+type overload, the one `GemRB.GetSpelldataIndex`
	 * binds (GUIScript.cpp:8446, also :11166 SpellCast -3/-2 and :11224). `type` is a
	 * spellbook-type BITMASK (0 = any); the returned index is 1-BASED and counts only the
	 * rows of the requested types (`i - offset + 1`), which is why GetSpelldataIndex reports
	 * `ret - 1` and why a level/gap-skipping copy computes the wrong slot (r1648 W10-FXA-4).
	 * `header` is upstream's output reference parameter.
	 * @returns {{index: number, header: object|null}} index 0 = not found (upstream's `return 0`)
	 */
	findSpellInfoByName(spellName, type = 0) {
		if (this.spellinfo.length === 0) this.generateSpellInfo(); // Spellbook.cpp:1006
		let offset = 0;
		for (let i = 0; i < this.spellinfo.length; i++) {
			const seh = this.spellinfo[i];
			// take the offset into account, since we need per-type indices
			if (type && !((1 << seh.type) & type)) {
				offset++;
				continue;
			}
			if (!resRefEquals(spellName, seh.spellName)) continue; // ResRef operator!=
			return { index: i - offset + 1, header: seh };
		}
		return { index: 0, header: null };
	}

	/** AddSpellInfo (Spellbook.cpp:1038–1075) — resolve a spell's ext header. */
	addSpellInfo(smLevel, smType, spellname, idx) {
		const spl = this.services.getSpell?.(spellname, true);
		if (!spl || spl.ext_headers.length < 1) return;
		const existing = this.findSpellInfo(smLevel, smType, spellname);
		if (existing) {
			existing.count++;
			return;
		}
		const seh = new SpellExtHeader();
		this.spellinfo.push(seh);
		seh.spellName = spellname;
		// pick the highest ext header whose RequiredLevel is met.
		let ehc = 0;
		for (; ehc < spl.ext_headers.length - 1; ehc++) {
			if (0 < spl.ext_headers[ehc + 1].RequiredLevel) break;
		}
		const eh = spl.ext_headers[ehc];
		seh.headerindex = ehc;
		seh.level = smLevel;
		seh.type = smType;
		seh.slot = idx;
		seh.count = 1;
		seh.SpellForm = eh.SpellForm;
		seh.memorisedIcon = eh.memorisedIcon;
		seh.Target = eh.Target;
		seh.TargetNumber = eh.TargetNumber;
		seh.Range = eh.Range;
		seh.Projectile = eh.ProjectileAnimation;
		seh.CastingTime = eh.CastingTime & 0xffff; // ieWord (Spellbook.cpp:1071)
		seh.strref = spl.SpellName;
		// gamedata->FreeSpell(spl, spellname, false) (Spellbook.cpp:1079) — release the
		// reference GetSpell took at :1040. Upstream frees only on this creating path:
		// the two early returns and the `seh->count++` return above leak there, so the
		// port matches it line for line rather than "fixing" upstream. `false` keeps the
		// resource resident and drops the count, exactly like Inventory's #releaseItem
		// (r2196). Two limbs: the bag's own freeSpell is the twin of its getSpell, and
		// the actor bag's gameData carries one today (Actor.js's GetClabSpellType spells
		// the same upstream call this way).
		if (this.services.freeSpell) this.services.freeSpell(spl, spellname, false);
		else this.services.gameData?.freeSpell?.(spl, spellname, false);
	}

	/** GenerateSpellInfo (Spellbook.cpp:1109–1124) — from memorized spells. */
	generateSpellInfo() {
		this.clearSpellInfo();
		for (let i = 0; i < NUM_BOOK_TYPES; i++) {
			for (const sm of this.spells[i]) {
				for (let k = 0; k < sm.memorizedSpells.length; k++) {
					const slot = sm.memorizedSpells[k];
					if (!slot?.Flags) continue;
					this.addSpellInfo(sm.Level, sm.Type, slot.SpellResRef, k);
				}
			}
		}
	}

	/** GetSpellInfo (Spellbook.cpp:965–982) — iterate by type mask. */
	getSpellInfo(type, startindex = 0) {
		if (this.spellinfo.length === 0) this.generateSpellInfo();
		let skip = startindex;
		for (const seh of this.spellinfo) {
			if (!(type & (1 << seh.type))) continue;
			if (skip > 0) {
				skip--;
				continue;
			}
			return seh;
		}
		return null;
	}

	/** GetSpellInfoSize (Spellbook.cpp:986–1003). */
	getSpellInfoSize(type = 0) {
		if (this.spellinfo.length === 0) this.generateSpellInfo();
		if (!type) return this.spellinfo.length;
		let count = 0;
		for (const seh of this.spellinfo) if ((1 << seh.type) & type) count++;
		return count;
	}

	/** CopyFrom (Spellbook.cpp:67–104) — clone a source spellbook (simulacra). */
	copyFrom(source) {
		if (!source) return;
		this.spells = Array.from({ length: NUM_BOOK_TYPES }, () => []);
		this.clearSpellInfo();
		const cannotCopy = (ref) =>
			(this.services.gameData?.getSpecialSpell(ref) ?? 0) & SpecialSpell.NoClone; // Spellbook.cpp:80
		const wikipedia = source.spellbook;
		for (let t = 0; t < NUM_BOOK_TYPES; t++) {
			for (const wm of wikipedia.spells[t]) {
				const sm = new CRESpellMemorization(wm.Type, wm.Level);
				this.spells[t].push(sm);
				sm.SlotCount = wm.SlotCount;
				sm.SlotCountWithBonus = wm.SlotCountWithBonus;
				for (const ks of wm.knownSpells) {
					if (cannotCopy(ks.SpellResRef)) continue;
					sm.knownSpells.push(ks);
				}
				for (const ms of wm.memorizedSpells) {
					if (cannotCopy(ms.SpellResRef)) continue;
					sm.memorizedSpells.push(ms);
				}
			}
		}
		this.sorcerer = wikipedia.sorcerer;
	}

	/** SetCustomSpellInfo (Spellbook.cpp:1082–1106) — custom or known-spell list. */
	setCustomSpellInfo(data, spell, type) {
		this.clearSpellInfo();
		if (data.length > 0) {
			for (const datum of data) this.addSpellInfo(0, 0, datum, -1);
			return;
		}
		// use the known spells list to set up the spellinfo list.
		for (let i = 0; i < NUM_BOOK_TYPES; i++) {
			if (!((1 << i) & type)) continue;
			for (const sm of this.spells[i]) {
				for (const slot of sm.knownSpells) {
					if (!slot || resRefEquals(slot.SpellResRef, spell)) continue;
					this.addSpellInfo(sm.Level, sm.Type, slot.SpellResRef, -1);
				}
			}
		}
	}

	/** dump (Spellbook.cpp:1126–1154) — verified, unit-tested (spellbook-dump.test.js). */
	dump(print = true) {
		let buffer = "SPELLBOOK:\n";
		for (let type = 0; type < NUM_BOOK_TYPES; type++) {
			for (const spellMemo of this.spells[type]) {
				if (spellMemo.knownSpells.length) buffer += " Known spells:\n";
				let index = 0;
				for (const knownSpell of spellMemo.knownSpells) {
					if (!knownSpell) continue;
					buffer += ` ${String(index).padStart(2)}: ${knownSpell.SpellResRef} L: ${knownSpell.Level} T: ${knownSpell.Type}\n`;
					index++;
				}
				if (spellMemo.memorizedSpells.length) buffer += " Memorized spells:\n";
				index = 0;
				for (const memorizedSpell of spellMemo.memorizedSpells) {
					if (!memorizedSpell) continue;
					buffer += ` ${String(index).padStart(2)}: ${memorizedSpell.SpellResRef} 0x${(memorizedSpell.Flags >>> 0).toString(16)}\n`;
					index++;
				}
			}
		}
		if (print) Log(LogLevel.DEBUG, "Spellbook", "{}", buffer);
		return buffer;
	}
}

// spelltypes mapping (Spellbook.cpp:23–26).
const SPELLTYPES = [
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_WIZARD,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_SONG,
];
