// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/PCStatStruct.cpp core/Scriptable/PCStatStruct.h
// Purpose: PCStatStruct implementation for world entities and their state.
// Readiness: 100% (verified)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of GemRB core/Scriptable/PCStatStruct.{h,cpp} (round 354, wave 2).
// The per-PC stats block: kill records, favourite spells/weapons, quick slots,
// portrait-icon states, and the iwd2 modal-feat presets. Pure engine state.

import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

export const MAX_QUICKITEMSLOT = 5; // pst has 5
export const MAX_QUICKWEAPONSLOT = 8; // iwd2 has 4x2
export const MAX_QSLOTS = 9; // iwd2 has 9
export const MAX_PORTRAIT_ICONS = 12;

/** The first state whose icon is a file of its own (statdesc.2da, column BAM_FILE). */
export const FIRST_FILE_STATE = 188;
const FILE_STATE_GLYPHS = 0x1000;

/**
 * The character of a state's icon in the states font: state + 66 (PCStatStruct.cpp:244).
 * Port deviation (rule 25; STATEICON-1): the Enhanced Editions have more states than that sheet
 * has room. Upstream stores the sum in a byte, so 190 ends the text and 189 is the sign for a
 * level-up. Those states get characters of their own, which loadBamFontFromFactory fills.
 */
export function stateGlyph(state) {
	return state < FIRST_FILE_STATE ? state + 66 : FILE_STATE_GLYPHS + state;
}

/** The state a character of the states font stands for. */
export function glyphState(chr) {
	return chr < FILE_STATE_GLYPHS ? chr - 66 : chr - FILE_STATE_GLYPHS;
}
export const MAX_FAVOURITES = 4;
export const MAX_INTERACT = 24;
export const GUIBT_COUNT = MAX_QSLOTS + 3;

// Action buttons (PCStatStruct.h:27–74) — order based on opcode #144.
export const ACT = Object.freeze({
	NONE: 100,
	STEALTH: 0,
	THIEVING: 1,
	CAST: 2,
	QSPELL1: 3,
	QSPELL2: 4,
	QSPELL3: 5,
	TURN: 6,
	TALK: 7,
	USE: 8,
	QSLOT1: 9,
	QSLOT4: 10, // intentionally so
	QSLOT2: 11,
	QSLOT3: 12,
	QSLOT5: 31, // intentional too
	INNATE: 13,
	DEFEND: 14,
	ATTACK: 15,
	WEAPON1: 16,
	WEAPON2: 17,
	WEAPON3: 18,
	WEAPON4: 19,
	BARDSONG: 20,
	STOP: 21,
	SEARCH: 22,
	SHAPE: 23,
	TAMING: 24,
	SKILLS: 25,
	WILDERNESS: 26,
	DANCE: 27,
	OFFHAND: 28,
	LEFT: 32,
	RIGHT: 33,
	CLEAR: 34, // ie_action.py:41
	RESTORE: 35, // ie_action.py:42
	BARD: 40,
	CLERIC: 41,
	DRUID: 42,
	PALADIN: 43,
	RANGER: 44,
	SORCERER: 45,
	WIZARD: 46,
	DOMAIN: 47,
	WILDSHAPE: 48,
	IWDQSPELL: 50,
	IWDQITEM: 60,
	IWDQSPEC: 70,
	IWDQSONG: 80,
});

// ModalFeat (PCStatStruct.h:77–96) — iwd2 modal feat presets.
export const ModalFeat = Object.freeze({
	ES_0: 0,
	ES_1: 1,
	ES_2: 2,
	EXPERTISE: 3,
	POWERATTACK: 4,
	ARTERIAL: 5,
	HAMSTRING: 6,
	RAPIDSHOT: 7,
	ES_8: 8,
	ES_9: 9,
	ES_10: 10,
	ES_11: 11,
	ES_12: 12,
	ES_13: 13,
	ES_14: 14,
	ES_15: 15,
	count: 16,
});

export const Favourite = Object.freeze({ Spell: 0, Weapon: 1 });

const INVALID_STATE = -1;

/**
 * C++ aggregate-init quirk: `std::array<T,N> a { v }` sets a[0]=v and value-
 * initializes the rest to 0 — NOT all to v. GemRB relies on this (Actor.cpp:5770
 * tests QuickWeaponSlots[0] != 0xffff). Reproduced faithfully.
 */
function arrayWithFirst(n, first) {
	const a = new Array(n).fill(0);
	a[0] = first;
	return a;
}
const favoriteList = () => Array.from({ length: MAX_FAVOURITES }, () => ({ first: "", second: 0 }));

/** PCStatsStruct::State (PCStatStruct.h:111). */
export class PCState {
	constructor() {
		this.enabled = false;
		this.state = INVALID_STATE;
	}
	equals(rhs) {
		return this.enabled === rhs.enabled && this.state === rhs.state;
	}
}

/** PCStatsStruct (PCStatStruct.h:106). */
export class PCStatsStruct {
	constructor() {
		this.BestKilledName = ieStrRef.INVALID;
		this.BestKilledXP = 0;
		this.AwayTime = 0;
		this.JoinDate = 0;
		this.unknown10 = 0;
		this.KillsChapterXP = 0;
		this.KillsChapterCount = 0;
		this.KillsTotalXP = 0;
		this.KillsTotalCount = 0;
		this.FavouriteSpells = favoriteList();
		this.FavouriteWeapons = favoriteList();
		this.SoundSet = "";
		this.SoundFolder = "";
		this.ExtraSettings = new Array(ModalFeat.count).fill(0);
		this.QuickSpells = new Array(MAX_QSLOTS).fill("");
		this.QuickWeaponSlots = arrayWithFirst(MAX_QUICKWEAPONSLOT, 0xffff);
		this.QuickWeaponHeaders = arrayWithFirst(MAX_QUICKWEAPONSLOT, 0xffff);
		this.QuickItemSlots = arrayWithFirst(MAX_QUICKITEMSLOT, 0xffff);
		this.QuickItemHeaders = arrayWithFirst(MAX_QUICKITEMSLOT, 0xffff);
		this.QSlots = arrayWithFirst(GUIBT_COUNT, 0xff);
		this.QuickSpellBookType = arrayWithFirst(MAX_QSLOTS, 0xff);
		this.States = Array.from({ length: MAX_PORTRAIT_ICONS }, () => new PCState());
		this.Interact = new Array(MAX_INTERACT).fill(0);
		this.Happiness = 0;
	}

	/** IncrementChapter (PCStatStruct.cpp:13–17). */
	incrementChapter() {
		this.KillsChapterXP = 0;
		this.KillsChapterCount = 0;
	}

	/** NotifyKill (PCStatStruct.cpp:19–30). */
	notifyKill(xp, name) {
		if (this.BestKilledXP <= xp) {
			this.BestKilledXP = xp;
			this.BestKilledName = name;
		}
		this.KillsTotalXP += xp;
		this.KillsChapterXP += xp;
		this.KillsTotalCount++;
		this.KillsChapterCount++;
	}

	/** SetQuickItemSlot (PCStatStruct.cpp:33–39). */
	setQuickItemSlot(idx, slot, headerindex) {
		if (slot >= 0) this.QuickItemSlots[idx] = slot & 0xffff;
		this.QuickItemHeaders[idx] = headerindex & 0xffff;
	}

	/** InitQuickSlot (PCStatStruct.cpp:41–128). */
	initQuickSlot(which, slot, headerIndex) {
		if (!which) {
			for (let i = 0; i < MAX_QUICKITEMSLOT; i++) {
				if (slot === this.QuickItemSlots[i]) {
					this.QuickItemHeaders[i] = headerIndex;
					return;
				}
			}
			for (let i = 0; i < MAX_QUICKWEAPONSLOT; i++) {
				if (slot === this.QuickWeaponSlots[i]) {
					this.QuickWeaponHeaders[i] = headerIndex;
					return;
				}
			}
			return;
		}

		// empty slots keep the invalid 0xffff header for binary compatibility
		let slot2;
		let header;
		if (slot === 0xffff) {
			slot2 = 0xffff;
			header = 0xffff;
		} else {
			slot2 = slot + 1;
			header = 0;
		}
		switch (which) {
			case ACT.QSLOT1:
				this.setQuickItemSlot(0, slot, headerIndex);
				break;
			case ACT.QSLOT2:
				this.setQuickItemSlot(1, slot, headerIndex);
				break;
			case ACT.QSLOT3:
				this.setQuickItemSlot(2, slot, headerIndex);
				break;
			case ACT.QSLOT4:
				this.setQuickItemSlot(3, slot, headerIndex);
				break;
			case ACT.QSLOT5:
				this.setQuickItemSlot(4, slot, headerIndex);
				break;
			case ACT.IWDQITEM:
			case ACT.IWDQITEM + 1:
			case ACT.IWDQITEM + 2:
			case ACT.IWDQITEM + 3:
			case ACT.IWDQITEM + 4:
				this.setQuickItemSlot(which - ACT.IWDQITEM, slot, headerIndex);
				break;
			case ACT.WEAPON1:
				this.QuickWeaponSlots[0] = slot;
				this.QuickWeaponHeaders[0] = header;
				this.QuickWeaponSlots[4] = slot2;
				this.QuickWeaponHeaders[4] = header;
				break;
			case ACT.WEAPON2:
				this.QuickWeaponSlots[1] = slot;
				this.QuickWeaponHeaders[1] = header;
				this.QuickWeaponSlots[5] = slot2;
				this.QuickWeaponHeaders[5] = header;
				break;
			case ACT.WEAPON3:
				this.QuickWeaponSlots[2] = slot;
				this.QuickWeaponHeaders[2] = header;
				this.QuickWeaponSlots[6] = slot2;
				this.QuickWeaponHeaders[6] = header;
				break;
			case ACT.WEAPON4:
				this.QuickWeaponSlots[3] = slot;
				this.QuickWeaponHeaders[3] = header;
				this.QuickWeaponSlots[7] = slot2;
				this.QuickWeaponHeaders[7] = header;
				break;
			default:
				// PCStatStruct.cpp:125–126 — an unknown quickslot id is not fatal here, but it
				// must be visible (rule 12): "InitQuickSlot: unknown which/slot {}/{}".
				Log(LogLevel.DEBUG, "PCSS", "InitQuickSlot: unknown which/slot {}/{}", which, slot);
		}
	}

	/** GetSlotAndIndex (PCStatStruct.cpp:131–168) — returns {slot, headerindex}. */
	getSlotAndIndex(which) {
		let idx;
		switch (which) {
			case ACT.QSLOT1:
				idx = 0;
				break;
			case ACT.QSLOT2:
				idx = 1;
				break;
			case ACT.QSLOT3:
				idx = 2;
				break;
			case ACT.QSLOT4:
				idx = 3;
				break;
			case ACT.QSLOT5:
				idx = 4;
				break;
			case ACT.IWDQITEM:
			case ACT.IWDQITEM + 1:
			case ACT.IWDQITEM + 2:
			case ACT.IWDQITEM + 3:
			case ACT.IWDQITEM + 4:
				idx = which - ACT.IWDQITEM;
				break;
			default:
				// PCStatStruct.cpp:164 — error("Core", "Unknown Quickslot accessed '{}'.",
				// which): a FATAL log and a [[noreturn]] exit(1) (Logging.h:39–43). The
				// port threw a bare Error, so the refusal never reached the console (r1500).
				error("Core", "Unknown Quickslot accessed '{}'.", which);
		}
		return { slot: this.QuickItemSlots[idx], headerindex: this.QuickItemHeaders[idx] };
	}

	/** GetHeaderForSlot (PCStatStruct.cpp:172–182). */
	getHeaderForSlot(slot) {
		// PCStatStruct.cpp:172–182 — the header is ieWordSigned, so a stored
		// 0xffff sign-extends to -1 (not 65535).
		const se16 = (x) => (x << 16) >> 16;
		for (let i = 0; i < MAX_QUICKITEMSLOT; i++) {
			if (this.QuickItemSlots[i] === slot) return se16(this.QuickItemHeaders[i]);
		}
		for (let i = 0; i < MAX_QUICKWEAPONSLOT; i++) {
			if (this.QuickWeaponSlots[i] === slot) return se16(this.QuickWeaponHeaders[i]);
		}
		return -1;
	}

	/** RegisterFavourite (PCStatStruct.cpp:225–236). */
	registerFavourite(fav, what) {
		switch (what) {
			case Favourite.Spell:
				registerFavorite(this.FavouriteSpells, fav);
				return;
			case Favourite.Weapon:
				registerFavorite(this.FavouriteWeapons, fav);
				return;
			default:
				Log(LogLevel.ERROR, "PCStatsStruct", "Illegal RegisterFavourite call: {}", what); // PCStatStruct.cpp:233
				return;
		}
	}

	/** GetStateString (PCStatStruct.cpp:238–248) — enabled icons as chars, see stateGlyph. */
	getStateString() {
		let str = "";
		for (const state of this.States) {
			if (state.enabled) str += String.fromCharCode(stateGlyph(state.state));
		}
		return str;
	}

	/** EnableState (PCStatStruct.cpp:250–262). */
	enableState(icon) {
		for (const state of this.States) {
			if (state.state === INVALID_STATE) {
				state.state = icon;
				state.enabled = true;
				return;
			} else if (state.state === icon) {
				state.enabled = true;
				return;
			}
		}
	}

	/** DisableState (PCStatStruct.cpp:264–272). */
	disableState(icon) {
		for (const state of this.States) {
			if (state.state === icon) {
				state.enabled = false;
				return;
			}
		}
	}
}

/**
 * `ResRef == ResRef` is strnicmp (ie_types.h:104 — FixedSizeString<8, strnicmp>), so
 * favourite matching is case-insensitive; comparing raw strings missed every entry a
 * differently-cased resref produced (w11-SCRIPTABLE-4).
 */
const sameResRef = (a, b) =>
	String(a ?? "")
		.toUpperCase()
		.slice(0, 8) ===
	String(b ?? "")
		.toUpperCase()
		.slice(0, 8);

/** RegisterFavorite (PCStatStruct.cpp:192–223) — the least-favourite swap logic. */
function registerFavorite(favorites, fav) {
	let minpos = 0;
	const mincnt = favorites[0].second;
	for (let i = 0; i < favorites.length; i++) {
		const pair = favorites[i];
		if (sameResRef(fav, pair.first)) {
			// old favourite: bump usage, swap forward if it beat the running min
			if (pair.second === 0xffff) return;
			pair.second++;
			if (pair.second > mincnt) {
				const tmp = favorites[minpos];
				favorites[minpos] = pair;
				favorites[i] = tmp;
			}
			return;
		}
		// PCStatStruct.cpp:196–216 — mincnt is never reassigned (fixed at
		// favorites[0].second), so minpos is the LAST slot below that bound.
		if (pair.second < mincnt) {
			minpos = i;
		}
	}
	if (!sameResRef(fav, favorites[favorites.length - 1].first)) {
		// new candidate replaces the weakest (last) slot
		favorites[favorites.length - 1] = { first: fav, second: 1 };
	}
}
