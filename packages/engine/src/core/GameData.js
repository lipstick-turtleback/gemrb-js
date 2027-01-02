// GemRB port metadata (generated)
// Upstream: core/GameData.cpp core/GameData.h
// Purpose: Cached game resource access and table-driven engine rules.
// Readiness: 99% (partial)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/GameData.h + the caching/table slice of
// core/GameData.cpp (round 320, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// GameData is the central data-access facade: resource caches (RCCache for
// items/spells, Maps for effects/tables/stores) + the 2DA-driven rule helpers.
// The resource transport (GetResourceStream + importers) is the platform/core
// pipeline, injected here as services {loadTable, loadItem, loadSpell,
// loadEffect, loadStore, saveStore, getReputation, hasFeature,
// getMaximumAbility}. The "static ignore" latches upstream become per-instance
// fields. The animation/sprite/factory methods are host presentation (later
// waves); this slice is the data + rules core.

import { ANI_DEFAULT_FRAMERATE } from "@gemrb-js/formats/core/Animation.js";
import {
	GFFlags,
	SpecialSpell,
	strtounsigned,
	validUnsignedNumber,
} from "@gemrb-js/formats/core/globals.js";
import { ieStrRef, isStar, RESREF_SIZE, resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { parseBamSync } from "@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js";
import { putStore } from "@gemrb-js/formats/plugins/STOImporter/STOImporter.js";
import {
	readAnimationLook,
	readAnimationSounds,
	readFall,
	readFootsteps,
	readSoundFrames,
} from "./AnimationFile.js";
import { RCCache } from "./Cache.js";
import { IE_ANI } from "./CharAnimations.js";
import { ScriptableType } from "./Core.js";
import { Factory } from "./Factory.js";
import { memoSvc } from "./ServiceCache.js";

/**
 * The `CstrHashCI` equivalent for the ResRef-keyed caches (Cache.h:100–101): a ResRef is
 * `FixedSizeString<8, strnicmp>` (includes/ie_types.h:104), so its hash and equality are
 * case-insensitive. Folding the key is what makes `GetItem("sword01")` and
 * `GetItem("SWORD01")` share one cache entry and one refCount.
 */
const resRefCacheKey = (key) => String(key ?? "").toUpperCase();

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { typeExt } from "@gemrb-js/formats/core/ResourceSource.js";
import { Color, ColorRed } from "@gemrb-js/formats/core/RGBAColor.js";
import { RAND, roll } from "@gemrb-js/formats/core/RNG.js";
import { CacheFileStream, CachePath } from "@gemrb-js/formats/core/Streams/FileCache.js";
import { fileExists, pathJoin, pathJoinExt } from "@gemrb-js/formats/core/System/VFS.js";
import { ScriptedAnimation } from "./ScriptedAnimation.js";
import { readSpawnGroups } from "./Spawn.js";
import { SrcMgr } from "./SrcMgr.js";
import { Table } from "./Table.js";
import { VEFObject } from "./VEFObject.js";
import { CREVersion } from "./versions.js";

/** SevenEyes spell resrefs (GameData.h:38). */
export const SevenEyes = [
	"spin126",
	"spin127",
	"spin128",
	"spin129",
	"spin130",
	"spin131",
	"spin132",
];

/** WS — weapon styles (GameData.h:62–70). */
export const WS = Object.freeze({
	None: 0,
	TwoHanded: 1,
	SingleWeapon: 2,
	SwordAndShield: 3,
	TwoWeapons: 4,
	count: 5,
});
/** WSB — weapon-style bonus types (GameData.h:71–81). */
export const WSB = Object.freeze({
	DamageRight: 0,
	DamageLeft: 1,
	// Port deviation (owner directive, rule 25; TWOWEAPON-1): GameData.h:82–83 has Left before Right,
	// but the column names (GameData.cpp:872) do not, so each hand read the other's penalty.
	THAC0Right: 2,
	THAC0Left: 3,
	ACBase: 4,
	ACMissile: 5,
	Speed: 6,
	CriticalRoll: 7,
	count: 8,
});
export { SpecialSpell };

const STYLE_NAMES = ["", "TWOHANDED", "SINGLEWEAPON", "SWORDANDSHIELD", "TWOWEAPON"];
const BONUS_NAMES = [
	"DAMAGE_RIGHT",
	"DAMAGE_LEFT",
	"THAC0_RIGHT",
	"THAC0_LEFT",
	"AC_BASE",
	"AC_MISSILE",
	"SPEED",
	"CRITICALROLL",
];
const NO_BONUS = new Array(9).fill(0);
// GameData.h:43 — badEntry = {} value-initializes stat to USHRT_MAX (0xffff), not 0;
// checkIWDTargeting's STI.INVALID guard relies on that (W6-1).
const badSpellProtEntry = Object.freeze({ value: 0, stat: 0xffff, relation: 0 }); // GameData.cpp:659 badEntry = {}

// Explore::MaxVisibility (GameData.h:104) — "iwds supported also much higher
// values than 30, but there is no known need for that".
export const MAX_VISIBILITY = 30;

/** Explore (GameData.h:101–121) — the visibility rays shared by every map:
 * VisibilityMasks[distance][ray], built lazily by Get() so the game's feature
 * flags (SMALL_FOG) are loaded first. Verified. */
export class Explore {
	static MaxVisibility = MAX_VISIBILITY;

	constructor(hasFeature = () => false) {
		this.hasFeature = hasFeature;
		this.LargeFog = 0;
		this.VisibilityPerimeter = 0; // calculated from MaxVisibility
		this.VisibilityMasks = Array.from({ length: MAX_VISIBILITY }, () => []);
		this.inited = false;
	}

	/** Init (GameData.cpp:1052–1101) — the midpoint circle twice: once to size the
	 * perimeter, once to add the eight octant rays per step. */
	init() {
		this.LargeFog = this.hasFeature(GFFlags.SMALL_FOG) ? 0 : 1;
		// circle perimeter size for MaxVisibility
		let x = MAX_VISIBILITY;
		let y = 0;
		let xc = 1 - 2 * MAX_VISIBILITY;
		let yc = 1;
		let re = 0;
		this.VisibilityPerimeter = 0;
		while (x >= y) {
			this.VisibilityPerimeter += 8;
			y++;
			re += yc;
			yc += 2;
			if (2 * re + xc > 0) {
				x--;
				re += xc;
				xc += 2;
			}
		}
		for (let i = 0; i < MAX_VISIBILITY; i++) {
			this.VisibilityMasks[i] = Array.from(
				{ length: this.VisibilityPerimeter },
				() => new SearchmapPoint(0, 0),
			);
		}
		x = MAX_VISIBILITY;
		y = 0;
		xc = 1 - 2 * MAX_VISIBILITY;
		yc = 1;
		re = 0;
		this.VisibilityPerimeter = 0;
		while (x >= y) {
			this.addLOS(x, y, this.VisibilityPerimeter++);
			this.addLOS(-x, y, this.VisibilityPerimeter++);
			this.addLOS(-x, -y, this.VisibilityPerimeter++);
			this.addLOS(x, -y, this.VisibilityPerimeter++);
			this.addLOS(y, x, this.VisibilityPerimeter++);
			this.addLOS(-y, x, this.VisibilityPerimeter++);
			this.addLOS(-y, -x, this.VisibilityPerimeter++);
			this.addLOS(y, -x, this.VisibilityPerimeter++);
			y++;
			re += yc;
			yc += 2;
			if (2 * re + xc > 0) {
				x--;
				re += xc;
				xc += 2;
			}
		}
	}

	/** AddLOS (GameData.cpp:1104–1116) — one ray, C++ integer division. */
	addLOS(destx, desty, slot) {
		for (let i = 0; i < MAX_VISIBILITY; i++) {
			// C++ int division truncates toward zero (| 0 also avoids a -0)
			let x = ((destx * i + MAX_VISIBILITY / 2) / MAX_VISIBILITY) | 0;
			let y = ((desty * i + MAX_VISIBILITY / 2) / MAX_VISIBILITY) | 0;
			if (this.LargeFog) {
				x++;
				y++;
			}
			this.VisibilityMasks[i][slot].x = x;
			this.VisibilityMasks[i][slot].y = y;
		}
	}

	/** Get (GameData.h:110–117) — used to delay init until GFFlags are loaded. */
	get() {
		if (!this.inited) {
			this.init();
			this.inited = true;
		}
		return this;
	}
}

// GetXPBonus's static ignore flag (GameData.cpp:1025): once xpbonus is missing,
// never try to load it again.
let xpBonusIgnore = false;
/** The rows of xpbonus.2da by XP_LOCKPICK, XP_DISARM, XP_LEARNSPELL (Scriptable.h:98–100). */
const XP_BONUS_ROWS = Object.freeze(["PICK_LOCK", "DISARM_TRAP", "LEARN_SPELL"]);
// GameData.cpp:1007–1021 — the ignore-latch is a function-local static (process
// lifetime); mirror it module-level like xpBonusIgnore.
let difficultyIgnore = false;
// Port addition (NEXTGAME-1): upstream keeps it until the process ends. Here the next game may be another one.
PluginMgr.Get().registerCleanup(() => {
	xpBonusIgnore = false;
	difficultyIgnore = false;
});

/**
 * TranslateStat (Interface.cpp:4152–4168) — resolve a 2DA stat cell. A numeric
 * cell is the index; a name resolves against the transcribed IE registry (bare
 * then IE_-prefixed key). The compiled `stats` symbol is not shipped as a table,
 * so this is the documented deviation shared by readDamageTypeTable /
 * readSpellProtTable / getItemUse. An unknown name now logs the verbatim
 * upstream warning and returns ~0 (0xFFFFFFFF) exactly like upstream
 * (Interface.cpp:4165–4167); callers' `>= MAX_STATS` guards (Actor.cpp:1886,
 * getSafeStat) then report it as an invalid stat, as upstream does.
 * Exported for boot.js's InitActorTables passes (featreq/skillsta, Actor.cpp:1877/2168).
 */
// Interface.cpp:4158–4162 loads the "stats" IDS once and error()s (FATAL) when the
// symbol file itself is missing. Port deviation: log FATAL once (no throw — synthetic
// harnesses boot without stats.ids) and fall back to the IE enum, which covers the
// same names for every supported game.
let statsSymbolWarned = false;
let statsSymbolLoadErrorLogged = false;
function statsSymbol(svc) {
	try {
		return svc?.loadSymbol?.("stats") ?? null;
	} catch (err) {
		// rule 12: a thrown loadSymbol is not "no stats.ids" — it hides an IDS parse
		// failure behind the generic FATAL below, so name it once (w9 L-4).
		if (!statsSymbolLoadErrorLogged) {
			statsSymbolLoadErrorLogged = true;
			Log(LogLevel.ERROR, "Core", "loading the stats symbol table failed: {}", err?.message ?? err);
		}
		return null;
	}
}

export function translateStat(raw, svc = null) {
	const name = String(raw).trim();
	// Interface.cpp:4155 valid_unsignednumber → strtoul(base 0): hex (`0x10a` in
	// SPLPROT.2da), octal and any numeric prefix count. A decimal-only test sent the
	// hex rows to the symbol table and logged the FATAL below (r2284).
	const num = validUnsignedNumber(name);
	if (num.ok) return num.val;
	const upper = name.toUpperCase();
	const v = IE[upper] ?? IE[`IE_${upper}`];
	if (typeof v === "number") return v;
	const sym = statsSymbol(svc);
	if (!sym && !statsSymbolWarned) {
		statsSymbolWarned = true;
		// Interface.cpp:4161 error("Core","Cannot load statistic name mappings.") —
		// marked deviation: FATAL log without the abort (see above)
		Log(LogLevel.FATAL, "Core", "Cannot load statistic name mappings.");
	}
	const fromSymbol = sym?.getValue?.(upper) ?? sym?.getValue?.(name);
	if (typeof fromSymbol === "number" && fromSymbol !== 0xffffffff) return fromSymbol;
	Log(LogLevel.WARNING, "Core", "Cannot translate symbol: {}", name); // Interface.cpp:4166
	return 0xffffffff; // ieDword ~0 on miss (Interface.cpp:4167)
}

/**
 * UpgradeRandomItem (Interface.cpp:3357–3398) — special IWD logic for random loot
 * "UP" entries: advance the work resref's last character along the tier
 * progression "lmrvvvvv" by an amount read from the picked entry's last char.
 * verified, unit-tested (r1848-gamedata-creature-upgrade.test.js).
 */
// Exported for the headless pin (rule 8): the IWD tier maths is unreachable from a
// BG2:EE table fixture, so the function is called directly.
export function upgradeRandomItem(pickedItem, workResRef) {
	const progression = "lmrvvvvv";
	const input = workResRef.toLowerCase();
	const nameLength = input.length;
	const lastCharInInput = input[nameLength - 1];
	const currentTierIndex = progression.indexOf(lastCharInInput);
	if (currentTierIndex === -1) return input; // invalid tier
	const lastCharInSelected = pickedItem[pickedItem.length - 1];
	let upgradeAmount;
	switch (lastCharInSelected) {
		case "1":
		case "2":
		case "3":
			upgradeAmount = lastCharInSelected.charCodeAt(0) - "3".charCodeAt(0) + 3;
			break;
		case "P":
		case "p":
			if (pickedItem.length === 2) {
				// was just "up"
				upgradeAmount = 1;
				break;
			}
			return input; // intentional fallthrough → invalid input
		default:
			return input;
	}
	const targetUpgradeTier = progression[currentTierIndex + upgradeAmount];
	if (targetUpgradeTier !== undefined && lastCharInInput !== targetUpgradeTier) {
		return input.slice(0, nameLength - 1) + targetUpgradeTier;
	}
	return input;
}

/**
 * Explode<ResRef, ResRef>(s, '*', 1) (Strings/String.h:121) for the random-item
 * single-delimiter case: split at the first '*'. Upstream skips leading
 * whitespace on both parts and trims trailing whitespace on the last part only;
 * this port trims both parts fully — a robustness deviation that is inert on
 * real randitem cells (which carry no surrounding whitespace).
 */
// Exported for the headless Explode trailing-'*' pin (r1626, String.h:121–157).
export function explodeStar(s) {
	const trimmed = s.trim();
	const idx = trimmed.indexOf("*");
	if (idx === -1) return [trimmed];
	// String.h:121–157 Explode(s,'*',1): a trailing '*' yields ONE element (the empty
	// tail is dropped), not two — otherwise callers roll RAND(1,0) (W6-2).
	if (idx === trimmed.length - 1) return [trimmed.slice(0, idx).trim()];
	return [trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim()];
}

/** GameData (GameData.h:130–271). */
export class GameData {
	/**
	 * GameData's importer/rules errors (`Interface.cpp:3425,3471`, `SPLImporter`).
	 * Upstream logs through the global logger, so the injected `services.log` must not be
	 * the only path: a harness that omits it lost every line silently (r1683 W10-SVC-21 —
	 * the three call sites were `this.services.log?.(...)`). The fallback is the engine log
	 * itself, so the message always lands somewhere the dev console shows.
	 */
	#log(level, owner, message) {
		const sink = this.services.log;
		if (typeof sink === "function") {
			sink(level, owner, message);
			return;
		}
		Log(
			level === "error" ? LogLevel.ERROR : LogLevel.WARNING,
			owner,
			`${message} (GameData has no log service; the engine log carries it instead)`,
		);
	}

	constructor(services = {}) {
		this.services = services;
		// GameData.h/cpp: ItemCache/SpellCache are ResRefRCCache (Cache.h:101) — the
		// ResRef key hashes/comparses case-insensitively (CstrHashCI), so the same resource
		// under two spellings is ONE entry with one refCount (r1707).
		this.ItemCache = new RCCache(resRefCacheKey);
		this.SpellCache = new RCCache(resRefCacheKey);
		// GameData.h:237,240 — EffectCache and `tables` are ResRefMaps (Resource.h:28, CstrHashCI):
		// one entry per resource whatever its spelling, keyed through resRefCacheKey (UE-RES-4).
		this.EffectCache = new Map();
		this.PaletteCache = new Map(); // GameData.h:238
		this.factory = new Factory(); // GameData.h:239
		this.Visibility = new Explore((flag) => this.svc().hasFeature(flag)); // GameData.h:264
		this.tables = new Map();
		// random-treasure state (Interface.h:699–700): case-insensitive ResRefMap
		// keys are lowercased here; GoldResRef is MISC07-style gold.
		this.RtRows = new Map();
		// GameData.h:263 SrcMgr SrcManager — SRC string lists (FloatMessageRnd & co.); it reads
		// through GameData's own resource access, as upstream's does
		this.SrcManager = new SrcMgr({
			getResourceStream: (ref, type, silent) => this.getResourceStream(ref, type, silent),
		});
		this.GoldResRef = "";
		this.animationFiles = new Map(); // ANIMSOUND-1: animation number → sounds, at most one entry for each
		this.DamageInfoMap = null; // ReadDamageTypeTable (Interface.cpp:938)
		this.colors = new Map(); // PreloadColors (GameData.cpp) — name → Color
		this.stores = new Map();
		this.SpecialSpells = [];
		this.SurgeSpells = [];
		this.bonusSpells = [];
		this.itemAnims = new Map();
		this.weaponStyleAPRBonus = [];
		this.weaponStyleAPRBonusMax = { w: 0, h: 0 };
		this.stepTime = 0;
		this.TextScreenSpeed = 0;
		// per-instance "static ignore" latches
		this._ignoreSpecial = false;
		this._ignoreStyle = false;
		this._ignoreWSpecial = false;
		this._ignoreBonus = false;
		this._ignoreItemAnim = false;
		this._ignoreRacialTHAC0 = false;
		// difficultyIgnore is a module-level latch (GameData.cpp:1007–1021 static)
		this._ignoreFist = false;
		this._ignoreMonkBonus = false;
		this._ignoreAreaAlias = false;
		this._ignoreItemUse = false;
		this.spellProt = []; // ReadSpellProtTable (GameData.cpp:643)
		this.AreaAliasTable = new Map(); // GetAreaAlias (GameData.cpp:689)
		this.ItemSounds = new Map(); // ReadItemSounds (GameData.cpp:412)
		this.itemUse = []; // GetItemUse (GameData.cpp:966)
		// public presentation tables (host-filled)
		this.defaultSounds = [];
		this.castingGlows = [];
		this.castingHits = [];
		this.castingSounds = [];
		this.spellHits = [];
	}

	svc() {
		return memoSvc(this, "_svcGameData", null, () => ({
			loadTable: () => null,
			loadItem: () => null,
			loadSpell: () => null,
			loadEffect: () => null,
			loadStore: () => null,
			saveStore: () => {},
			getReputation: () => 0,
			hasFeature: () => false,
			getMaximumAbility: () => 25,
			useAsLibrary: false,
			getDictionaryValue: (_name, def) => def, // Interface `vars` (ReadRandomItems)
			...this.services,
		}));
	}

	/** GetCreature (GameData.cpp:49–58) — verified, unit-tested (r1848-gamedata-creature-upgrade.test.js). */
	getCreature(ref, partySlot = 0) {
		if (!ref) {
			Log(LogLevel.WARNING, "GameData", "GetCreature refused an empty resref");
			return null;
		}
		const actor = this.services.loadCreature?.(ref, partySlot) ?? null;
		if (!actor)
			Log(LogLevel.WARNING, "GameData", "GetCreature could not load {} (slot {})", ref, partySlot);
		return actor;
	}

	/** Spawns::Get (Map.cpp:52–87), cached per game data instance. */
	getSpawnGroup(ref) {
		this.spawnGroups ??= readSpawnGroups(this.loadTable("spawngrp", true));
		return this.spawnGroups.get(ref.toLowerCase());
	}

	/** Class IDs and MULTI masks (Actor.cpp:1681–1686,1978–2017,10644–10655). */
	getClassLevelInfo(classId) {
		if (!this.classLevels) {
			const classes = this.loadTable("classes", true);
			const classIds = this.loadTable("clastext", true);
			const count = this.loadTable("clskills", true)?.getRowCount() ?? 0;
			const masks = new Map();
			for (let row = 0; classes && row < count; row++) {
				const name = classes.getRowName(row);
				const id = classIds?.queryFieldUnsigned(name, "CLASSID");
				if (id && !masks.has(id)) masks.set(id, classes.queryFieldUnsigned(name, "MULTI"));
			}
			this.classLevels = { count, masks };
		}
		const { count, masks } = this.classLevels;
		return { playerClass: classId > 0 && classId < count, multiclass: masks.get(classId) ?? 0 };
	}

	/** LoadTable (GameData.cpp:108–129) — cached 2DA access. */
	loadTable(tableRef, silent = false) {
		const { loadTable, campaignTable } = this.svc();
		// Port addition (rule 25; CAMPAIGN-1): a campaign's own table stands in for the game's.
		const name = campaignTable?.(tableRef) ?? tableRef;
		const key = resRefCacheKey(name);
		if (this.tables.has(key)) return this.tables.get(key);
		const raw = loadTable(name, silent);
		if (!raw) return null;
		const tm = raw instanceof Table ? raw : new Table(raw, name);
		this.tables.set(key, tm);
		return tm;
	}

	/**
	 * GetListFrom2DA / GetListFrom2DAInternal (Interface.cpp:4126–4148) — the
	 * canonical law and the `lists` cache (Interface.h:297) live on Interface;
	 * GameData delegates through the boot-injected impl (GameData must not
	 * import Interface.js — lesson r1148 TDZ). Without it an empty list answers
	 * with an ERROR log (rule 12).
	 */
	getListFrom2DA(resref) {
		const impl = this.getListFrom2DAImpl;
		if (!impl) {
			Log(LogLevel.ERROR, "GameData", `GetListFrom2DA '${resref}': no Interface delegate injected`);
			return [];
		}
		return impl(resref);
	}

	/**
	 * GetAnimationFPS (Interface.cpp:4242–4255) — the canonical law lives in
	 * Interface::GetAnimationFPS; GameData must not import Interface.js (lesson
	 * r1148 TDZ), so boot injects `getAnimationFPSImpl` as the delegate. Without
	 * it the default framerate answers (rule 12 logs the missing wiring).
	 */
	getAnimationFPS(anim) {
		const impl = this.getAnimationFPSImpl;
		if (!impl) {
			Log(LogLevel.ERROR, "GameData", "GetAnimationFPS: no Interface delegate injected");
			return ANI_DEFAULT_FRAMERATE;
		}
		return impl(anim);
	}

	/** SavedExtension/ProtectedExtension (Interface.cpp:3057–3086) live in the
	 * canonical Interface.js home (r1148); GameData no longer mirrors them. */

	/**
	 * IsBlobSaveItem (Interface.cpp:3886–3891) — true when the path's first ".blb"
	 * occurrence is its final 4 characters (an area-blob save). verified, unit-tested (gamedata-cores.test.js).
	 */
	isBlobSaveItem(path) {
		const idx = path.indexOf(".blb");
		return idx !== -1 && idx === path.length - 4;
	}

	/**
	 * ReadItemTable (Interface.cpp:3160–3185) — load one random-treasure 2DA into
	 * RtRows. Row names (or Prefix+NN) key a list of the row's cell resrefs; the
	 * WeightOdds flag is set when the list length is odd and the first column
	 * title parses to 2 (ItemList, Interface.h:128–142). Keys are lowercased for
	 * the case-insensitive ResRefMap. verified, unit-tested (gamedata-cores.test.js).
	 */
	readItemTable(tableName, prefix) {
		const tab = this.loadTable(tableName);
		if (!tab) return false;
		const rows = tab.getRowCount();
		for (let j = 0; j < rows; j++) {
			// ItemName and refs are ResRefs, FixedSizeString<8> (ie_types.h:104): an
			// over-long row name or cell is cut to 8 characters (IRT-2, r2279)
			const itemName = (
				prefix ? `${prefix}${String((j + 1) % 100).padStart(2, "0")}` : tab.getRowName(j)
			).slice(0, RESREF_SIZE);
			const l = tab.getColumnCount(j);
			if (l < 1) continue;
			const cl = Number.parseInt(tab.getColumnName(0), 10) || 0; // atoi
			const refs = [];
			for (let k = 0; k < l; k++) refs.push(tab.queryField(j, k).slice(0, RESREF_SIZE));
			const key = itemName.toLowerCase();
			// emplace: keep the first entry for a repeated key
			if (!this.RtRows.has(key)) {
				this.RtRows.set(key, { ResRefs: refs, WeightOdds: (refs.length & 1) === 1 && cl === 2 });
			}
		}
		return true;
	}

	/**
	 * ReadRandomItems (Interface.cpp:3188–3222) — load randitem.2da (rt norm / rt
	 * fury column selected by the Nightmare Mode dictionary value), set the gold
	 * resref, then load the referenced treasure table(s). verified, unit-tested (gamedata-cores.test.js).
	 */
	readRandomItems() {
		let difflev = this.svc().getDictionaryValue("Nightmare Mode", 0);
		this.RtRows.clear();
		const tab = this.loadTable("randitem");
		if (!tab) return false;
		const cols = tab.getColumnCount();
		if (difflev >= cols) difflev = cols - 1;
		// the gold item
		this.GoldResRef = tab.queryField(0, 0);
		if (isStar(this.GoldResRef)) return false;
		let randTreasureRef = tab.queryField(1, difflev);
		let i = Number.parseInt(randTreasureRef, 10) || 0; // atoi
		if (i < 1) {
			this.readItemTable(randTreasureRef, ""); // reading the table itself
			return true;
		}
		if (i > 5) i = 5;
		while (i--) {
			randTreasureRef = tab.queryField(2 + i, difflev);
			this.readItemTable(randTreasureRef, tab.getRowName(2 + i));
		}
		return true;
	}

	/**
	 * ResolveRandomItem (Interface.cpp:3405–3472) — generate a random item from the
	 * randitem tables: pick from a row (weighted 2dN when WeightOdds), follow "UP"
	 * upgrades, explode "*N" stacks, treat pure numbers as gold, and resolve table
	 * references up to 10 hops. Returns false for no_drop / bad entries / loops.
	 * verified, unit-tested (gamedata-cores.test.js).
	 */
	resolveRandomItem(itm) {
		if (this.RtRows.size === 0 || this.svc().useAsLibrary) return true;
		const pickFromRow = (itemRef) => {
			const itemList = this.RtRows.get(itemRef.toLowerCase());
			let idx;
			if (itemList.WeightOdds) {
				// instead of 1d19 we calculate with 2d10 (also 19 possible values)
				idx = roll(2, Math.trunc((itemList.ResRefs.length + 1) / 2), -2);
			} else {
				idx = roll(1, itemList.ResRefs.length, -1);
			}
			return itemList.ResRefs[idx];
		};
		for (let loop = 0; loop < 10; loop++) {
			if (!this.RtRows.has(itm.ItemResRef.toLowerCase())) {
				const item = this.getItem(itm.ItemResRef, true);
				if (!item) {
					// Interface.cpp:3425. Port deviation (QUIETLOG-7): an error upstream, but the games were shipped so. In
					// Icewind Dale II the slimes carry such an item, and RNDTRES.2DA names 00CIShiC, which nobody made.
					this.#log(
						"message",
						"Interface",
						`Item ${itm.ItemResRef}, named by a ${loop ? "treasure table" : "creature"}, is not in the game: left out`,
					);
					return false;
				}
				// try detecting malformed / placeholder items, present in iwd2
				this.freeItem(item, itm.ItemResRef, false);
				return (
					item.ItemName !== ieStrRef.INVALID ||
					item.ItemNameIdentified !== ieStrRef.INVALID ||
					!!item.ItemType ||
					!!item.getExtHeader(0)
				);
			}
			let pickedItem = pickFromRow(itm.ItemResRef);
			const nameLength = itm.ItemResRef.length;
			// Interface.cpp:3435 — `pickedItem == "UP"` on a ResRef (FixedSizeString<8,
			// strnicmp>, includes/ie_types.h:104), i.e. a case-insensitive compare; lowercase
			// `up` cells exist (Interface.cpp:3376–3382 handles them), so `===` spawned a
			// literal "up" item instead of advancing the tier (r1707).
			if (
				resRefEquals(pickedItem, "UP") &&
				nameLength > 2 &&
				itm.ItemResRef[nameLength - 2] === "_"
			) {
				const newItem = upgradeRandomItem(pickedItem, itm.ItemResRef);
				if (newItem === pickedItem) return false;
				pickedItem = pickFromRow(newItem);
			}
			const parts = explodeStar(pickedItem);
			let diceSides;
			let isGold = false;
			let stacked = false;
			if (parts.length > 1) {
				// create a stack
				stacked = true;
				diceSides = strtounsigned(parts[1], 16, 10).val;
			} else {
				// gold or regular item (can have leading digits)
				const { val, end } = strtounsigned(parts[0], 16, 10);
				diceSides = val;
				if (end === parts[0].length) isGold = true;
			}
			if (isGold) {
				itm.ItemResRef = this.GoldResRef;
				itm.Usages[0] = diceSides;
			} else if (resRefEquals(parts[0], "no_drop")) {
				return false;
			} else {
				itm.ItemResRef = parts[0];
				if (stacked) {
					// at minimum iwd2 needs us to not overwrite the charges set in the creitem
					itm.Usages[0] = RAND(1, diceSides);
				}
			}
		}
		this.#log(
			"error",
			"Interface",
			`Loop detected while generating random item: ${itm.ItemResRef}`,
		); // Interface.cpp:3471
		return false;
	}

	/**
	 * ReadAbilityTable (Interface.cpp:140–163) — a 2DA into a column-major
	 * ieWordSigned array, with the row-name offset hack for tables whose first
	 * row is not labelled 0.
	 */
	readAbilityTable(tablename, columns, rows) {
		const tab = this.loadTable(tablename, true);
		if (!tab) return null;
		const table = new Array(columns * rows).fill(0);
		let fix = 0;
		const tmp = tab.getRowName(0);
		if (tmp && tmp[0] !== "0") {
			fix = Number.parseInt(tmp, 10) || 0;
			for (let i = 0; i < fix; i++) {
				for (let j = 0; j < columns; j++) {
					table[rows * j + i] = tab.queryFieldSigned(0, j, 16);
				}
			}
		}
		for (let j = 0; j < columns; j++) {
			for (let i = 0; i < rows - fix; i++) {
				table[rows * j + i + fix] = tab.queryFieldSigned(i, j, 16);
			}
		}
		return table;
	}

	/** AbilityTables (Interface.cpp:75–138) — the bonus .dat tables, lazily loaded.
	 * A failed read keeps the zero fallback (JS safety, C++ keeps its zero-filled
	 * vector) but logs the upstream ERROR naming the table (:88–136). */
	getAbilityTables() {
		if (this.abilityTables) return this.abilityTables;
		const { hasFeature, getMaximumAbility } = this.svc();
		const size = getMaximumAbility() + 1;
		const zeros = (n) => new Array(n).fill(0);
		const read = (name, columns, rows) => {
			const table = this.readAbilityTable(name, columns, rows);
			if (!table) Log(LogLevel.ERROR, "Interface", `unable to read '${name}' ability table!`);
			return table ?? zeros(columns * rows);
		};
		const t = {
			strmod: read("strmod", 4, size),
			// 3rd ed doesn't have strmodex, but has a maximum of 40 (:94–97)
			strmodex: (() => {
				const table = this.readAbilityTable("strmodex", 4, 101);
				if (!table && size - 1 <= 25) {
					Log(LogLevel.ERROR, "Interface", "unable to read 'strmodex' ability table!");
				}
				return table ?? zeros(101 * 4);
			})(),
			intmod: read("intmod", 5, size),
			conmod: read("hpconbon", 5, size),
			// chrmodst is a single ROW, not a single column (:127–130)
			chrmod: read("chrmodst", size, 1),
			lorebon: zeros(size),
			dexmod: zeros(size * 3),
			wisbon: [],
		};
		if (!hasFeature(GFFlags.RULES_3ED)) {
			// no lorebon/dexmod in iwd2
			t.lorebon = read("lorebon", 1, size);
			t.dexmod = read("dexmod", 3, size);
		}
		// wisxpbon is optional: GemRB probes Exists first (:132–136)
		if (this.exists("wisxpbon", SClassID.IE_2DA_CLASS_ID, true)) {
			const table = this.readAbilityTable("wisxpbon", 1, size);
			if (!table) Log(LogLevel.ERROR, "Interface", "unable to read 'wisxpbon' ability table!");
			t.wisbon = table ?? [];
		}
		this.abilityTables = t;
		return t;
	}

	/** GetStrengthBonus (Interface.cpp:3953–3969) — to hit/damage/open doors/weight. */
	getStrengthBonus(column, value, ex = 0) {
		if (column < 0 || column > 3) return -9999;
		const { hasFeature, getMaximumAbility } = this.svc();
		const max = getMaximumAbility();
		const val = Math.min(Math.max(value, 0), max);
		let bonus = 0;
		const t = this.getAbilityTables();
		// only 18 (human max) has the differentiating extension
		if (val === 18 && !hasFeature(GFFlags.RULES_3ED)) {
			const ext = Math.min(Math.max(ex, 0), 100);
			bonus += t.strmodex[column * 101 + ext];
		}
		return t.strmod[column * (max + 1) + val] + bonus;
	}

	/** GetIntelligenceBonus (Interface.cpp:3972–3978) — learn spell/max level/etc. */
	getIntelligenceBonus(column, value) {
		if (column < 0 || column > 4) return -9999;
		const max = this.svc().getMaximumAbility();
		return this.getAbilityTables().intmod[column * (max + 1) + value];
	}

	/** GetDexterityBonus (Interface.cpp:3980–3992) — reaction/missile/ac. */
	getDexterityBonus(column, value) {
		// no dexmod in iwd2, only one modifier type
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) return Math.trunc(value / 2) - 5;
		if (column < 0 || column > 2) return -9999;
		const max = this.svc().getMaximumAbility();
		return this.getAbilityTables().dexmod[column * (max + 1) + value];
	}

	/**
	 * ResolveStatBonus (Interface.cpp:4175–4210) — an arbitrary stat bonus from a
	 * master table whose row names are subtable names and whose columns give the
	 * stat (0), check column (1) and read column (2). Each subtable maps a stat
	 * value to a bonus; checkcol -1 selects by row name, else FindTableValue.
	 * flags&1 keeps the caller-supplied value, otherwise the actor's safe stat is
	 * re-read per row. npos is -1 here. verified, unit-tested (gamedata-cores.test.js).
	 */
	resolveStatBonus(actor, tableName, flags = 0, value = 0) {
		const mtm = this.loadTable(tableName, true);
		if (!mtm) return 0;
		const count = mtm.getRowCount();
		if (count < 1) return 0;
		let ret = 0;
		// C++ mutates its by-value `value` param per row; a local keeps that law
		// without a parameter assignment.
		let val = value;
		for (let i = 0; i < count; i++) {
			const subTableName = mtm.getRowName(i);
			const checkcol = mtm.queryFieldSigned(i, 1);
			const readcol = mtm.queryFieldUnsigned(i, 2);
			const stat = translateStat(mtm.queryField(i, 0), this.services);
			if (!(flags & 1)) {
				val = actor.getSafeStat(stat);
			}
			const tm = this.loadTable(subTableName);
			if (!tm) continue;
			const row =
				checkcol === -1 ? tm.getRowIndex(String(val)) : tm.findTableValue(checkcol, val, 0);
			if (row !== -1) {
				ret += tm.queryFieldSigned(row, readcol);
			}
		}
		return ret;
	}

	/** GetConstitutionBonus (Interface.cpp:3994–4009) — normal/warrior/min/regen. */
	getConstitutionBonus(column, value) {
		const { hasFeature, getMaximumAbility } = this.svc();
		if (hasFeature(GFFlags.RULES_3ED)) {
			if (column === 3) return 0; // STAT_CON_HP_REGEN
			return Math.trunc(value / 2) - 5;
		}
		if (column < 0 || column > 4) return -9999;
		const max = getMaximumAbility();
		return this.getAbilityTables().conmod[column * (max + 1) + value];
	}

	/** GetCharismaBonus (Interface.cpp:4011–4018) — store price reduction. */
	getCharismaBonus(column, _value) {
		const max = this.svc().getMaximumAbility();
		if (column < 0 || column > max - 1) return -9999;
		return this.getAbilityTables().chrmod[column];
	}

	/** GetLoreBonus (Interface.cpp:4020–4028) — lore is a skill in iwd2. */
	getLoreBonus(column, value) {
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) return 0;
		if (column !== 0) return -9999;
		return this.getAbilityTables().lorebon[value];
	}

	/** GetWisdomBonus (Interface.cpp:4030–4039) — xp bonus, optional table. */
	getWisdomBonus(column, value) {
		const t = this.getAbilityTables();
		if (!t.wisbon.length) return 0;
		if (column !== 0) return -9999;
		return t.wisbon[value];
	}

	/** GetItem (GameData.cpp:150–172) — RCCache + loader. */
	getItem(resname, silent = false) {
		if (resname === "") return null;
		const cached = this.ItemCache.getResource(resname);
		if (cached) return cached;
		const { loadItem } = this.svc();
		const loaded = loadItem(resname, silent);
		if (!loaded) return null;
		const { value: newItem } = this.ItemCache.setAt(resname, loaded);
		newItem.Name = resname;
		return newItem;
	}

	/** FreeItem (GameData.cpp:174–177). */
	freeItem(_itm, name, free = false) {
		this.ItemCache.decRef(name, free);
	}

	/** GetSpell (GameData.cpp:179–204). */
	getSpell(resname, silent = false) {
		if (resname === "") return null;
		const cached = this.SpellCache.getResource(resname);
		if (cached) return cached;
		const { loadSpell } = this.svc();
		const loaded = loadSpell(resname, silent);
		if (!loaded) return null;
		const { value: newSpell } = this.SpellCache.setAt(resname, loaded);
		newSpell.Name = resname;
		return newSpell;
	}

	/** FreeSpell (GameData.cpp:206–209). */
	freeSpell(_spl, name, free = false) {
		this.SpellCache.decRef(name, free);
	}

	/** GetEffect (GameData.cpp:211–235) — returns a fresh copy of a cached effect. The
	 * stream/`EffectMgr` plumbing (`GetResourceStream` + `Open` + `GetEffect`) is the
	 * `loadEffect` seam; the cache stores the original and every caller gets a clone,
	 * exactly as upstream copies before caching (`:232–234`). */
	getEffect(resname) {
		const key = resRefCacheKey(resname);
		if (this.EffectCache.has(key)) return this.EffectCache.get(key).clone();
		const { loadEffect } = this.svc();
		const fx = loadEffect(resname);
		if (!fx) return null;
		this.EffectCache.set(key, fx);
		return fx.clone();
	}

	/** GetStore (GameData.cpp:351–376). */
	getStore(resRef) {
		const key = String(resRef ?? "").toUpperCase(); // ResRef keys compare without case
		if (this.stores.has(key)) return this.stores.get(key);
		const { loadStore } = this.svc();
		// sm->GetStore(new Store()) (GameData.cpp:368): the StoreMgr seam returns a Store built
		// from the STO. Boot's seam returned the raw parsed record, so RemoveStoreItem & co.
		// crashed (no removeItemByName)
		const store = loadStore(resRef);
		if (!store) return null;
		store.Name = key;
		this.stores.set(store.Name, store);
		return store;
	}

	/**
	 * SaveStore (GameData.cpp:378–400) — write the cached store into CachePath and evict it;
	 * the next GetStore reads the saved file back.
	 */
	saveStore(store) {
		if (!store) return;
		// GameData.cpp:382–400 — each failure limb is upstream error() (FATAL+abort;
		// JS throws). The "Can't save store to cache." plugin-holder limb (:388–390)
		// is dead in the port: putStore is a direct function, always available.
		if (!this.stores.has(store.Name)) error("GameData", "Saving a store that wasn't cached.");
		let str;
		try {
			str = new CacheFileStream(pathJoinExt(CachePath, store.Name, "sto"));
		} catch {
			error("GameData", "Can't create file while saving store."); // :394–396
		}
		try {
			str.write(putStore(store));
		} catch {
			str.close();
			error("GameData", "Error saving store."); // :397–399
		}
		str.close();
		// Port addition (rule 12): upstream erases the Store object and lets the next
		// GetStore re-read the file it just wrote (:400–402). The parsed-STO cache lives
		// host-side, so the invalidation is a seam — and a missing seam used to be skipped
		// silently, leaving the host to serve the pre-save copy. GD-1 (r1949).
		const { forgetStore } = this.svc();
		if (forgetStore) {
			forgetStore(store.Name);
		} else {
			Log(
				LogLevel.WARNING,
				"GameData",
				"SaveStore: no forgetStore seam — a later GetStore may serve the pre-save {}",
				store.Name,
			);
		}
		this.stores.delete(store.Name);
	}

	/** SaveAllStores (GameData.cpp:405–410) — drain the store map, saving each; `SaveStore`
	 * erases its own entry, so the loop advances toward empty (rule-21 progress bound). */
	saveAllStores() {
		while (this.stores.size) this.saveStore(this.stores.values().next().value);
	}

	/** GetXPBonus (GameData.cpp:1023–1042) — xpbonus table lookup; levels past
	 * the table use the highest column. A missing table is ignored forever. */
	getXPBonus(bonusType, level) {
		if (xpBonusIgnore) return 0;
		const xpBonus = this.loadTable("xpbonus", true); // QUIETLOG-1: IWD2 has none
		if (!xpBonus) {
			xpBonusIgnore = true;
			return 0;
		}
		const col = Math.min(level, xpBonus.getColumnCount());
		// Port deviation (rule 25; XPROW-1): upstream takes the row by its number (GameData.cpp:1041), but BG1:EE lists
		// the traps before the locks, so a picked lock paid as a trap. The rows have names.
		const named = xpBonus.getRowIndex(XP_BONUS_ROWS[bonusType] ?? "");
		return xpBonus.queryFieldSigned(named >= 0 ? named : bonusType, col - 1);
	}

	/** GetMiscRule (GameData.cpp:999–1005). */
	getMiscRule(rowName) {
		const miscRule = this.loadTable("miscrule", true);
		if (!miscRule) {
			Log(LogLevel.ERROR, "GameData", "GetMiscRule requires missing table miscrule.2da");
			return 0;
		}
		return miscRule.queryFieldSigned(rowName, "VALUE");
	}

	/** GetReputationMod (GameData.cpp:672–686). */
	getReputationMod(column) {
		const reputationMod = this.loadTable("reputati", true);
		if (!reputationMod) {
			// rule-12 marked port addition: GameData.cpp:672–686 returns false silently
			Log(LogLevel.DEBUG, "GameData", "reputati.2da missing; reputation modifier 0");
			return 0;
		}
		let reputation = Math.trunc(this.svc().getReputation() / 10) - 1;
		if (reputation > 19) reputation = 19;
		else if (reputation < 0) reputation = 0;
		return reputationMod.queryFieldSigned(reputation, column);
	}

	/** GetRacialTHAC0Bonus (GameData.cpp:466–481) — racethac.2da, optional. */
	getRacialTHAC0Bonus(proficiency, raceName) {
		if (this._ignoreRacialTHAC0) return 0;
		const raceTHAC0Bonus = this.loadTable("racethac", true);
		if (!raceTHAC0Bonus) {
			this._ignoreRacialTHAC0 = true; // not all games have the table
			return 0;
		}
		return raceTHAC0Bonus.queryFieldSigned(String(proficiency), raceName);
	}

	/** HasInfravision (GameData.cpp:483–489) — racedata.2da HASINFRA bit 0. */
	hasInfravision(raceName) {
		const racialInfravision = this.loadTable("racedata", true);
		if (!racialInfravision) return false;
		return Boolean(racialInfravision.queryFieldSigned(raceName, "HASINFRA") & 1);
	}

	/**
	 * GetSpellAbilityDie (GameData.cpp:491–501) — clssplab.2da, default d6.
	 * GetActiveClass arrives via services until the actor class system lands;
	 * the fallback is its non-dual branch (Actor.cpp:11731–11734).
	 */
	getSpellAbilityDie(target, which) {
		const spellAbilityDie = this.loadTable("clssplab", true);
		if (!spellAbilityDie) return 6;
		let cls =
			this.svc().getActiveClass?.(target) ??
			(target.Modified[IE.IE_CLASS] || target.BaseStats[IE.IE_CLASS]);
		if (cls >= spellAbilityDie.getRowCount()) cls = 0;
		return spellAbilityDie.queryFieldSigned(cls, which);
	}

	/** GetTrapSaveBonus (GameData.cpp:503–510) — 3ed only, trapsave.2da. */
	getTrapSaveBonus(level, cls) {
		if (!this.svc().hasFeature(GFFlags.RULES_3ED)) return 0;
		const trapSaveBonus = this.loadTable("trapsave", true);
		if (!trapSaveBonus) return 0;
		return trapSaveBonus.queryFieldSigned(level - 1, cls - 1);
	}

	/**
	 * GetTrapLimit (GameData.cpp:512–531) — traplimt.2da LIMIT by kit/class
	 * name. Non-actors and missing tables default to 6 (NOT the table default:
	 * the EE file ships 0 there).
	 */
	getTrapLimit(trapper) {
		const trapLimit = this.loadTable("traplimt", true);
		if (trapper.Type !== ScriptableType.ST_ACTOR || !trapLimit) return 6;
		// Port deviation (KIT-1): the kit's row if the table has one, else the class's. Upstream
		// asks for the kit alone, so an illusionist-thief, or a companion whose file says 0 and
		// not 0x4000 for "no kit", could set no snares at all.
		const kitName = trapper.getKitName(trapper.getStat(IE.IE_KIT));
		const cls =
			this.svc().getActiveClass?.(trapper) ??
			(trapper.Modified[IE.IE_CLASS] || trapper.BaseStats[IE.IE_CLASS]);
		const rowName =
			kitName && trapLimit.getRowIndex(kitName) >= 0 ? kitName : trapper.getClassName(cls);
		return trapLimit.queryFieldSigned(rowName, "LIMIT");
	}

	/** GetSummoningLimit (GameData.cpp:533–552) — summlimt.2da by sex. */
	getSummoningLimit(sex) {
		const summoningLimit = this.loadTable("summlimt", true);
		if (!summoningLimit) return 6;
		let row = 1000; // out of range → table default for non-summon sex
		switch (sex) {
			case IE.SEX_SUMMON:
			case IE.SEX_SUMMON_DEMON:
				row = 0;
				break;
			case IE.SEX_BOTH:
				row = 1;
				break;
			default:
				break;
		}
		return summoningLimit.queryFieldSigned(row, 0);
	}

	/** GetDifficultyMod (GameData.cpp:1007–1021) — difflvls.2da, optional. */
	getDifficultyMod(mod, difficulty) {
		if (difficultyIgnore) return 0;
		const difficultyLevels = this.loadTable("difflvls");
		if (!difficultyLevels) {
			difficultyIgnore = true;
			return 0;
		}
		return difficultyLevels.queryFieldSigned(mod, difficulty);
	}

	/**
	 * The SPLImporter Initializer (SPLImporter.cpp:17–41): cgtable.2da's casting glow, sound
	 * and hit columns, read once on first use; `*` marks an empty resource.
	 */
	initCastingGraphics() {
		if (this.castingGlows.length) return;
		const tm = this.loadTable("cgtable");
		if (!tm) {
			this.#log("error", "SPLImporter", "Cannot find cgtable.2da.");
			return;
		}
		const star = (v) => (String(v)[0] === "*" ? "" : String(v));
		for (let i = 0; i < tm.getRowCount(); i++) {
			this.castingGlows[i] = star(tm.queryField(i, 0));
			// Port deviation (rule 25; NOCASTSOUND-1): a star is no sound, as it is no picture beside it.
			// Upstream reads it as sound 0 (SPLImporter.cpp:31) and asks for CHA_MM00, which no game has.
			this.castingSounds[i] = star(tm.queryField(i, 1))
				? Number.parseInt(tm.queryField(i, 1), 10) || 0
				: -1;
			this.castingHits[i] = star(tm.queryField(i, 2));
		}
	}

	/**
	 * PolymorphStats::Get (FXOpcodes.cpp:4387–4415) — the polystat.2da column-0 stat list,
	 * translated once and kept for the session.
	 */
	getPolymorphStats() {
		if (!this.polymorphStats) {
			const tab = this.loadTable("polystat", true);
			this.polymorphStats = [];
			if (tab) {
				for (let i = 0; i < tab.getRowCount(); i++) {
					this.polymorphStats.push(translateStat(tab.queryField(i, 0), this.services));
				}
			}
		}
		return this.polymorphStats;
	}

	/**
	 * GetVBData (GameData.cpp:1044–1050) — vcdetail.2da VALUE. Upstream loads it silently
	 * (it ships in unhardcoded/) and asserts it exists; the port degrades to 0 like GetMiscRule.
	 */
	getVBData(rowName) {
		const vbDetails = this.loadTable("vcdetail", true);
		if (!vbDetails) {
			Log(LogLevel.ERROR, "GameData", "GetVBData requires missing table vcdetail.2da");
			return 0;
		}
		return vbDetails.queryFieldSigned(rowName, "VALUE");
	}

	/**
	 * ReadDamageTypeTable (Interface.cpp:938–956) — build the DamageInfoMap from
	 * dmginfo.2da, keyed by the damage-bit VALUE (a multimap upstream, but the
	 * keys are unique so a Map is equivalent). VALUE is base-16 (`strtounsigned`
	 * with base 16, :947).
	 *
	 * Column 1 is a stat NAME resolved by TranslateStat (Interface.cpp:4152),
	 * which looks it up in GemRB's generated `stats` symbol. Deviation (same one
	 * the sim documents in dmginfo.js): that symbol is compiled from ie_stats.h
	 * and is not shipped as a table, so we resolve against the transcribed `IE`
	 * registry — trying the bare name the 2da writes (`RESISTACID`) and the
	 * registry's `IE_`-prefixed key. Anything unresolved → 0, which is exactly
	 * what TranslateStat's unknown-name path yields, and handleDamageTypeMods's
	 * `if (!resist_stat) return 0` (Actor.cpp:7865) then skips the row. Same
	 * outcome, and it covers the 4 shipped rows that name no stat.
	 */
	readDamageTypeTable() {
		if (this.DamageInfoMap) return this.DamageInfoMap;
		const tm = this.loadTable("dmginfo");
		const map = new Map();
		if (!tm) {
			this.DamageInfoMap = map;
			return map;
		}
		const rows = tm.getRowCount();
		for (let i = 0; i < rows; i++) {
			const value = Number.parseInt(tm.queryField(i, 2), 16);
			if (Number.isNaN(value)) continue;
			map.set(value, {
				strref: tm.queryFieldUnsigned(i, 0),
				resistStat: translateStat(tm.queryField(i, 1), this.services),
				value,
				iwdModType: tm.queryFieldSigned(i, 3),
				reduction: tm.queryFieldSigned(i, 4),
				chunking: tm.queryFieldSigned(i, 5),
			});
		}
		this.DamageInfoMap = map;
		return map;
	}

	/** GetSpecialSpells (GameData.h:208; the table is read in GetSpecialSpell, GameData.cpp:717–747). */
	getSpecialSpells() {
		if (this._ignoreSpecial || this.SpecialSpells.length) return this.SpecialSpells;
		const table = this.loadTable("splspec");
		if (!table) {
			this._ignoreSpecial = true;
			return this.SpecialSpells;
		}
		for (let i = 0; i < table.getRowCount(); i++) {
			this.SpecialSpells.push({
				resref: table.getRowName(i),
				flags: table.queryFieldSigned(i, 0),
				amount: table.queryFieldSigned(i, 1),
				bonus_limit: table.queryFieldSigned(i, 2),
			});
		}
		return this.SpecialSpells;
	}

	/** GetSpecialSpell (GameData.cpp:717–747) — the `splspec` load is folded into
	 * `getSpecialSpells()` (`:721–733`: row name + the three signed columns, and the
	 * missing-table `ignore` latch that makes every later call answer -1). */
	getSpecialSpell(resref) {
		if (this._ignoreSpecial) return -1;
		// ResRef operator== is case-insensitive (strnicmp, GameData.cpp:741)
		return this.getSpecialSpells().find((spell) => resRefEquals(spell.resref, resref))?.flags ?? 0;
	}

	/** CheckSpecialSpell (GameData.cpp:750–770). */
	checkSpecialSpell(resRef, actor) {
		const sp = this.getSpecialSpell(resRef);
		if (sp & SpecialSpell.Identify) return SpecialSpell.Identify;
		if (!(sp & SpecialSpell.Silence) && actor.checkSilenced()) return SpecialSpell.Silence;
		if (sp & SpecialSpell.Surge) return SpecialSpell.Surge;
		return 0;
	}

	/** GetSurgeSpell (GameData.cpp:772–790) — wildmag.2da. */
	getSurgeSpell(idx) {
		if (this.SurgeSpells.length === 0) {
			const table = this.loadTable("wildmag");
			if (!table) {
				Log(LogLevel.ERROR, "GameData", "GetSurgeSpell requires missing table wildmag.2da");
				return null;
			}
			for (let i = 0; i < table.getRowCount(); i++) {
				this.SurgeSpells.push({
					spell: table.queryField(i, 0),
					message: table.queryFieldAsStrRef(i, 1),
				});
			}
		}
		const spell = this.SurgeSpells[idx] ?? null;
		if (!spell) Log(LogLevel.WARNING, "GameData", "GetSurgeSpell index {} is out of range", idx);
		return spell;
	}

	/** GetWeaponStyleBonus (GameData.cpp:858–875) — stylbonu.2da. */
	getWeaponStyleBonus(style, stars, bonusType) {
		if (this._ignoreStyle || style === WS.None) return 0;
		const styleTable = this.loadTable("stylbonu", true);
		if (!styleTable) {
			this._ignoreStyle = true;
			return 0;
		}
		const rowName = `${STYLE_NAMES[style]}-${stars}`;
		return styleTable.queryFieldSigned(rowName, BONUS_NAMES[bonusType]);
	}

	/** GetWSpecialBonus (GameData.cpp:877–894) — wspecial.2da. */
	getWSpecialBonus(bonusType, stars) {
		if (this._ignoreWSpecial) return 0;
		const wSpecial = this.loadTable("wspecial", true);
		if (!wSpecial) {
			this._ignoreWSpecial = true;
			return 0;
		}
		const rows = wSpecial.getRowCount();
		let s = stars;
		if (s >= rows) s = rows - 1;
		return wSpecial.queryFieldSigned(s, bonusType);
	}

	/** GetBonusSpells (GameData.cpp:896–937) — mxsplwis/mxsplbon.2da. */
	getBonusSpells(ability) {
		if (this._ignoreBonus || !ability) return NO_BONUS;
		if (this.bonusSpells.length === 0) {
			const { hasFeature, getMaximumAbility } = this.svc();
			const mxSplBon = hasFeature(GFFlags.RULES_3ED)
				? this.loadTable("mxsplbon")
				: this.loadTable("mxsplwis");
			if (!mxSplBon) {
				this._ignoreBonus = true;
				return NO_BONUS;
			}
			const splLevels = mxSplBon.getColumnCount();
			const maxStat = getMaximumAbility();
			this.bonusSpells = new Array(maxStat);
			for (let row = 0; row < mxSplBon.getRowCount(); row++) {
				const statValue = (parseInt(mxSplBon.getRowName(row), 10) || 0) - 1;
				const bonuses = new Array(splLevels);
				for (let i = 0; i < splLevels; i++) bonuses[i] = mxSplBon.queryFieldSigned(row, i);
				this.bonusSpells[statValue] = bonuses;
			}
		}
		return this.bonusSpells[ability - 1] ?? NO_BONUS;
	}

	/** GetWeaponStyleAPRBonus (GameData.cpp:579–617) — wspatck.2da, ×2 encoding. */
	getWeaponStyleAPRBonus(row, col) {
		if (this.weaponStyleAPRBonusMax.w === 0) {
			const bonusTable = this.loadTable("wspatck", true);
			if (!bonusTable) {
				this.weaponStyleAPRBonusMax.w = -1;
				return 0;
			}
			const rows = bonusTable.getRowCount();
			const cols = bonusTable.getColumnCount();
			this.weaponStyleAPRBonusMax.h = rows;
			this.weaponStyleAPRBonusMax.w = cols;
			this.weaponStyleAPRBonus = new Array(rows * cols);
			for (let i = 0; i < rows; i++) {
				for (let j = 0; j < cols; j++) {
					let tmp = bonusTable.queryFieldSigned(i, j);
					// negative → x/2 encoding; positive → x (times 2)
					tmp = tmp < 0 ? -2 * tmp - 1 : tmp * 2;
					this.weaponStyleAPRBonus[i * cols + j] = tmp;
				}
			}
		} else if (this.weaponStyleAPRBonusMax.w === -1) {
			return 0;
		}
		let r = row;
		let c = col;
		if (r >= this.weaponStyleAPRBonusMax.h) r = this.weaponStyleAPRBonusMax.h - 1;
		if (c >= this.weaponStyleAPRBonusMax.w) c = this.weaponStyleAPRBonusMax.w - 1;
		return this.weaponStyleAPRBonus[r * this.weaponStyleAPRBonusMax.w + c];
	}

	/** GetItemAnimation (GameData.cpp:939–962) — itemanim.2da. */
	getItemAnimation(itemRef) {
		if (this._ignoreItemAnim) return 0;
		if (this.itemAnims.size === 0) {
			const table = this.loadTable("itemanim", true); // QUIETLOG-1: only some games have it
			if (!table) {
				this._ignoreItemAnim = true;
				return 0;
			}
			for (let i = 0; i < table.getRowCount(); i++) {
				this.itemAnims.set(resRefCacheKey(table.getRowName(i)), table.queryFieldUnsigned(i, 0, 8));
			}
		}
		// itemAnims is a ResRefMap (GameData.h:254): case-insensitive keys
		return this.itemAnims.get(resRefCacheKey(itemRef)) ?? 0;
	}

	getStepTime() {
		return this.stepTime;
	}
	setStepTime(st) {
		this.stepTime = st;
	}
	getTextSpeed() {
		return this.TextScreenSpeed;
	}
	setTextSpeed(speed) {
		this.TextScreenSpeed = speed;
	}

	/** GetAnySprite (GameData.cpp:296–308) — a BAM frame, else for frame 0 the
	 * static image of the same name (PNG/BMP through ImageMgr). Verified.
	 * Port addition (ICONRULE-1): the sprite says when it is a part of the panel (`plain`), and no thing that lies on it. */
	getAnySprite(resRef, cycle, frame, silent = true) {
		const img = this.getBAMSprite(resRef, cycle, frame, silent);
		if (img) {
			if (this.services.isPlainIcon?.(resRef)) img.plain = true;
			return img;
		}
		if (frame > 0) return null;
		// try static image formats to support PNG
		const im = this.services.getImageMgr?.(resRef);
		return im?.getSprite2D?.() ?? null;
	}

	/**
	 * GetAreaAlias (GameData.cpp:689–714) — PST worldmap area-name mapping from
	 * wmaplay.2da (row name → column-0 value), cached; -1 when absent. The
	 * upstream `static ignore` latch becomes the per-instance _ignoreAreaAlias.
	 */
	getAreaAlias(areaName) {
		if (this._ignoreAreaAlias) return -1;
		if (this.AreaAliasTable.size === 0) {
			const table = this.loadTable("wmaplay", true);
			if (!table) {
				this._ignoreAreaAlias = true;
				return -1;
			}
			let idx = table.getRowCount();
			while (idx--) {
				const key = resRefCacheKey(table.getRowName(idx));
				this.AreaAliasTable.set(key, table.queryFieldUnsigned(idx, 0));
			}
		}
		// AreaAliasTable is a ResRefMap (GameData.h:244): case-insensitive keys
		const key = resRefCacheKey(areaName);
		return this.AreaAliasTable.has(key) ? this.AreaAliasTable.get(key) : -1;
	}

	/** GetBAMSprite (GameData.cpp:284–294) — cycle -1 reads the flat frame list;
	 * frame and cycle pass through the upstream (unsigned short)/(unsigned char)
	 * casts. Verified. */
	getBAMSprite(resRef, cycle, frame, silent) {
		const af = this.getFactoryResource(resRef, SClassID.IE_BAM_CLASS_ID, silent);
		if (!af) return null;
		if (cycle === -1) return af.getFrameWithoutCycle?.(frame & 0xffff) ?? null;
		return af.getFrame?.(frame & 0xffff, cycle & 0xff) ?? null;
	}

	/** GetColor (GameData.cpp:564–571) — the named color, defaulting to red. */
	getColor(row) {
		return this.colors.get(row) ?? ColorRed;
	}

	/** GetFactoryResource (GameData.cpp:310–360) — verified, unit-tested (gamedata.test.js). */
	getFactoryResource(resName, type, silent = false) {
		if (!resName) {
			Log(LogLevel.MESSAGE, "GameData", "GetFactoryResource refused an empty resref");
			return null;
		}
		const objectIndex = this.factory.isLoaded(resName, type);
		if (objectIndex !== -1) return this.factory.getFactoryObject(objectIndex);
		switch (type) {
			case SClassID.IE_BAM_CLASS_ID: {
				const stream = this.getResourceStream(resName, type, silent);
				if (!stream) return null;
				if (!(stream.data instanceof Uint8Array)) {
					// Port addition (rule 12): GameData.cpp:321–328 requires a byte-readable BAM stream.
					Log(LogLevel.WARNING, "GameData", "BAM factory stream is not byte-readable: {}", resName);
					return null;
				}
				try {
					const bam = parseBamSync(
						{ name: resName, bytes: stream.data },
						{ compression: this.services.compression, scheduler: this.services.scheduler },
					);
					const animationFactory = bam.getAnimationFactory({
						logger: this.services.logger,
						getMilliseconds: this.services.getMilliseconds,
						getAnimationFPS: (ref) => this.getAnimationFPS(ref),
					});
					this.factory.addFactoryObject(animationFactory);
					return animationFactory;
				} catch (error) {
					Log(
						LogLevel.WARNING,
						"GameData",
						"BAM factory {} could not be loaded: {}",
						resName,
						error.message,
					);
					return null;
				}
			}
			case SClassID.IE_BMP_CLASS_ID: {
				const imageMgr = this.services.getImageMgr?.(resName, silent);
				if (!imageMgr) return null;
				const imageFactory = imageMgr.getImageFactory(resName);
				this.factory.addFactoryObject(imageFactory);
				return imageFactory;
			}
			default:
				Log(LogLevel.MESSAGE, "KEYImporter", "{} files are not supported!", typeExt(type));
				return null;
		}
	}

	/** GetFactoryResourceAs (GameData.h:169–174) — verified, unit-tested (gamedata.test.js). */
	getFactoryResourceAs(resName, type, silent = false) {
		return this.getFactoryResource(resName, type, silent);
	}

	/** AddFactoryResource (GameData.h:176–183) — verified, unit-tested (gamedata.test.js). */
	addFactoryResource(FactoryClass, ...args) {
		const object = new FactoryClass(...args);
		this.factory.addFactoryObject(object);
		return object;
	}

	/**
	 * GetFist (GameData.cpp:791–818) — the class/level fist weapon from
	 * fistweap.2da (row = class, column = level, last level extended to
	 * infinity). EEs use a transposed monk-only table (monkfist.2da) keyed by
	 * level row / RESREF column. Defaults to "FIST"; the upstream `static
	 * ignore` latch becomes _ignoreFist.
	 */
	getFist(cls, level) {
		const defaultFist = "FIST";
		if (this._ignoreFist) return defaultFist;
		let fistWeap = this.loadTable("fistweap", true);
		// ees added their own table that is transposed and only for monks
		if (!fistWeap && this.svc().hasFeature(GFFlags.HAS_EE_EFFECTS)) {
			if (cls !== 20) return defaultFist;
			fistWeap = this.loadTable("monkfist", true);
			if (!fistWeap) {
				Log(LogLevel.ERROR, "GameData", "GetFist requires missing monkfist.2da");
				return defaultFist;
			}
			return fistWeap.queryField(String(level), "RESREF");
		}
		if (!fistWeap) {
			this._ignoreFist = true;
			return defaultFist;
		}
		// extend the last level value to infinity
		const cols = fistWeap.getColumnCount();
		const lvl = level >= cols ? cols - 1 : level;
		const row = fistWeap.getRowIndex(String(cls));
		return fistWeap.queryField(row, lvl);
	}

	/**
	 * GetItemSound (GameData.cpp:431–454) — the item sound at (itemType, col),
	 * lazily loading itemsnd. The upstream `ResRef& Sound` out-param + bool
	 * become a returned `{ sound, ok }`. PST item-animation types '1A'..'4A'
	 * remap itemType to the last four rows (size−4 + digit). The col bound is
	 * checked against the ORIGINAL itemType (upstream quirk kept).
	 */
	getItemSound(itemType, id, col) {
		if (this.ItemSounds.size === 0) this.readItemSounds();
		const original = this.ItemSounds.get(itemType) ?? [];
		if (col >= original.length) return { sound: "", ok: false };
		let type = itemType;
		if (id && id.length >= 2 && id[1] === "A") {
			// the last 4 item sounds are used for '1A','2A','3A','4A' (pst)
			type = this.ItemSounds.size - 4 + (id.charCodeAt(0) - 49); // '1'
		}
		if (type < 0 || type >= this.ItemSounds.size) return { sound: "", ok: false };
		const sound = (this.ItemSounds.get(type) ?? [])[col] ?? "";
		return { sound, ok: true };
	}

	/** ResolveTableValue (Actor.cpp:10191–10240) — translate a stat through a 2da to
	 * its usability bit. classes/racetext split the lookup across clastext/racedata. */
	resolveTableValue(resref, stat, mcol, vcol) {
		const tm = this.loadTable(resref, true);
		if (!tm) return 0;
		let row;
		let rowName = "";
		let rowKnown = false;
		if (mcol === 0xff) {
			row = stat;
			rowKnown = true;
		} else {
			if (resref === "classes" || resref === "racetext") {
				const t = this.loadTable(resref === "classes" ? "clastext" : "racedata", true);
				if (!t) return 0;
				row = t.findTableValue(mcol, stat);
				rowName = t.getRowName(row) ?? "";
			} else {
				row = tm.findTableValue(mcol, stat);
				rowKnown = true;
			}
			if (row == null || row < 0) return 0;
		}
		if (!rowKnown) {
			if (!rowName) return 0;
			row = tm.getRowIndex(rowName);
			if (row == null || row < 0) return 0;
		}
		return tm.queryFieldUnsigned(row, vcol) || 0;
	}

	/**
	 * GetItemUse (GameData.cpp:966–997) — itemuse.2da into {stat, table, mcol,
	 * vcol, which} usability rows, cached; `which` is clamped to 0/1 (1 = kit).
	 * Column 0 is a stat name via TranslateStat. Missing table → [] + latch.
	 */
	getItemUse() {
		if (this._ignoreItemUse) return [];
		if (this.itemUse.length === 0) {
			const table = this.loadTable("itemuse");
			if (!table) {
				this._ignoreItemUse = true;
				return [];
			}
			const count = table.getRowCount();
			this.itemUse = [];
			for (let i = 0; i < count; i++) {
				// `QueryFieldUnsigned<ieByte>` (`GameData.cpp:986–988`) → `strtounsigned<ieByte>`
				// (`globals.h:195–207`), which **clamps** — so a `-1` cell is 255, not 4 294 967 295.
				// 255 is load-bearing: `ResolveTableValue`'s `if (mcol == 0xff) row = stat`
				// (`Actor.cpp:10201–10205`) is how PST's faction/specific rows index the table by the
				// stat value itself (round-52 USE52-1). The STAT column is a `static_cast<ieByte>` of
				// TranslateStat (`:983`), so a name that does not resolve is stat 255, not 0xffffffff
				// — which `getStat` answers 0 for, letting every actor through (USE52-2).
				let which = table.queryFieldUnsigned(i, 4, 8);
				if (which !== 1) which = 0; // limiting to 0 or 1 to avoid crashes
				this.itemUse.push({
					stat: translateStat(table.queryField(i, 0), this.services) & 0xff,
					table: table.queryField(i, 1),
					mcol: table.queryFieldUnsigned(i, 2, 8),
					vcol: table.queryFieldUnsigned(i, 3, 8),
					which,
				});
			}
		}
		return this.itemUse;
	}

	/** GetMonkBonus (GameData.cpp:820–858) — 0 for non-monks; type 0 (APR) is
	 * level / (class + kit UNARMED_DIVISOR) capped at 6; other types read monkbon
	 * at level-1, the last column extending to every higher level. Verified. */
	getMonkBonus(bonusType, level, actor = null) {
		if (level === 0) return 0; // not a monk
		if (this._ignoreMonkBonus) return 0;
		const monkBon = this.loadTable("monkbon", true);
		if (!monkBon) {
			this._ignoreMonkBonus = true;
			return 0;
		}
		// ees externalized just APR, linear: bonus = class levels / value (floor)
		if (bonusType === 0) {
			const weaponMisc = this.loadTable("clswpbon", true);
			if (!weaponMisc) {
				Log(LogLevel.ERROR, "GameData", "GetMonkBonus requires missing clswpbon.2da");
				return 0;
			}
			if (!actor) {
				Log(LogLevel.ERROR, "GameData", "GetMonkBonus APR requires an actor");
				return 0;
			}
			const className = actor.getClassName(actor.getActiveClass());
			const kitName = actor.getKitName(actor.getBase(IE.IE_KIT));
			// Port deviation (KIT-1): the kit's divisor or the class's, not their sum. The table
			// gives 3 to the monk and to both monk kits; upstream adds them, which would halve the
			// extra attacks of the kits (it does not show there, because the kit name is wrong).
			const bonus =
				weaponMisc.queryFieldSigned(kitName, "UNARMED_DIVISOR") ||
				weaponMisc.queryFieldSigned(className, "UNARMED_DIVISOR");
			if (bonus === 0) return 0;
			return Math.min(6, Math.trunc(level / bonus));
		}
		// extend the last level value to infinity; `static int cols` (:851) is read once
		this._monkBonCols ??= monkBon.getColumnCount();
		const cols = this._monkBonCols;
		const lvl = level >= cols ? cols : level;
		return monkBon.queryFieldSigned(bonusType, lvl - 1);
	}

	/** GetPalette (GameData.cpp:132–150) — verified (2026-11-20 sweep). */
	getPalette(resname) {
		const key = String(resname ?? "").toUpperCase(); // ResRef keys compare without case
		if (this.PaletteCache.has(key)) return this.PaletteCache.get(key);
		const im = this.services.getImageMgr?.(resname);
		if (!im) {
			this.PaletteCache.set(key, null);
			return null;
		}
		// :145–146 MakeHolder<Palette>(true); im->GetPalette(256, *palette). This used to call
		// GetPalette() with no arguments and keep its return code (-1) as the palette
		const palette = new Palette(true);
		im.getPalette(256, palette);
		this.PaletteCache.set(key, palette);
		return palette;
	}

	/** GetScriptedAnimation (GameData.cpp:239–257) — the VVC when it exists, else a
	 * ScriptedAnimation over the BAM factory (doublehint → part 2). Verified. */
	getScriptedAnimation(effect, doublehint) {
		const options = {
			getFactoryResource: (ref, type = SClassID.IE_BAM_CLASS_ID, silent = false) =>
				this.getFactoryResource(ref, type, silent),
			getPalette: (ref) => this.getPalette(ref),
			getPalette16: this.services.getPalette16 ?? (() => []),
			game: this.services.getGame?.() ?? null,
			getMilliseconds: this.services.getMilliseconds,
			audio: this.services.audio ?? null,
			getDictionary: this.services.getDictionary ?? null,
		};
		let ret = null;
		if (this.exists(effect, SClassID.IE_VVC_CLASS_ID, true)) {
			ret = new ScriptedAnimation(options);
			const stream = this.getResourceStream(effect, SClassID.IE_VVC_CLASS_ID);
			if (!stream) {
				Log(LogLevel.ERROR, "GameData", "VVC resource {} could not be opened", effect);
			} else if (!ret.loadVVC(stream)) {
				// ScriptedAnimation.cpp:201–204,280–284 logs and returns the partially built object.
				Log(LogLevel.ERROR, "GameData", "VVC {} is invalid or its BAM is missing", effect);
			}
		} else {
			const animationFactory = this.getFactoryResourceAs(effect, SClassID.IE_BAM_CLASS_ID);
			if (animationFactory) {
				ret = new ScriptedAnimation(options);
				ret.loadAnimationFactory(animationFactory, doublehint ? 2 : 0);
			}
		}
		if (ret) ret.ResName = effect;
		return ret;
	}

	/**
	 * GetSpellProt (GameData.cpp:660–668) — the idx-th splprot entry, lazily
	 * loading the table; the sentinel `badEntry = {}` (GameData.cpp:659) when out of
	 * range (idx is unsigned upstream, so negatives also miss). NOT all-zero:
	 * IWDIDSEntry's default member initialiser sets `stat = USHRT_MAX`
	 * (GameData.h:41–45), which is the value EffectQueue.checkIWDTargeting's
	 * STI.INVALID guard depends on (see badSpellProtEntry above).
	 */
	getSpellProt(idx) {
		if (this.spellProt.length === 0) this.readSpellProtTable();
		if (idx < 0 || idx >= this.spellProt.length) return badSpellProtEntry;
		return this.spellProt[idx];
	}

	/**
	 * GetSwingCount (GameData.cpp:456–464) — number of swing sounds for an item
	 * type: the row's sound count minus the 2 preceding non-swing columns
	 * (TAKE/DROP, the IS_SWINGOFFSET columns). Lazily loads itemsnd.
	 */
	getSwingCount(itemType) {
		if (this.ItemSounds.size === 0) this.readItemSounds();
		return (this.ItemSounds.get(itemType) ?? []).length - 2;
	}

	/**
	 * Port addition (rule 25; ANIMSOUND-1, FOOTSTEP-1, ANIMLOOK-1): what the INI file of an animation says.
	 * @param {number} id the animation, IE_ANIMATION_ID
	 * @returns {{sounds: Map<string, string[]> | null, steps: {sound: string | null, count: number, ticks: number},
	 * fall: string[], frames: Map<string, number>, look: import("./AnimationFile.js").AnimationLook} | null}
	 * null when the game has no such file
	 */
	getAnimationFile(id) {
		let known = this.animationFiles.get(id);
		if (known !== undefined) return known;
		known = null;
		const name = id.toString(16).toUpperCase().padStart(4, "0");
		if (this.exists(name, SClassID.IE_INI_CLASS_ID, true)) {
			const stream = this.getResourceStream(name, SClassID.IE_INI_CLASS_ID, true);
			if (stream) {
				// every name in it is plain ASCII
				const bytes = stream.read(stream.size);
				const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
				const exists = (ref) => this.exists(ref, SClassID.IE_WAV_CLASS_ID, true);
				known = {
					sounds: readAnimationSounds(text, exists),
					steps: readFootsteps(text, exists),
					fall: readFall(text, exists),
					frames: readSoundFrames(text, exists),
					look: readAnimationLook(text),
				};
			} else
				Log(
					LogLevel.ERROR,
					"GameData",
					"Cannot read {}.ini, the description of an animation",
					name,
				);
		}
		this.animationFiles.set(id, known);
		return known;
	}

	/** GetVEFObject (GameData.cpp:259–280) — verified (2026-11-20 sweep). */
	getVEFObject(vefRef, doublehint) {
		// a VEF resource, else a 2DA composition, else a lone VVC/BAM. This used to ask a
		// `getVEFObject` service nothing set, so projectile trails (AddTrail) never spawned
		const options = {
			game: this.services.getGame?.() ?? null,
			gamedata: this,
			time: this.services.time ?? undefined,
			audio: this.services.audio ?? null, // the sound parts of a VEF file
		};
		let ret = null;
		if (this.exists(vefRef, SClassID.IE_VEF_CLASS_ID, true)) {
			const ds = this.getResourceStream(vefRef, SClassID.IE_VEF_CLASS_ID);
			ret = new VEFObject(null, options);
			ret.ResName = vefRef;
			ret.loadVEF(ds);
		} else if (this.exists(vefRef, SClassID.IE_2DA_CLASS_ID, true)) {
			ret = new VEFObject(null, options);
			ret.load2DA(vefRef);
		} else {
			const sca = this.getScriptedAnimation(vefRef, doublehint);
			if (sca) ret = new VEFObject(sca, options);
		}
		return ret;
	}

	/** Exists (ResourceManager.cpp:128–171) — GameData is a ResourceManager upstream. */
	exists(resRef, type, silent = false) {
		return this.services.exists?.(resRef, type, silent) ?? false;
	}

	/** GetResourceStream (ResourceManager.cpp:166–183). */
	getResourceStream(resRef, type, silent = false) {
		return this.services.getResourceStream?.(resRef, type, silent) ?? null;
	}

	/** LoadCreature (GameData.cpp:60–105). */
	loadCreature(creature, partySlot, character = false, versionOverride = CREVersion.GemRB) {
		let actor;
		if (character) {
			const { config, userProfilePath, loadCharacter } = this.services;
			if (!config || !loadCharacter) {
				Log(
					LogLevel.ERROR,
					"GameData",
					"LoadCreature character path is unavailable for {}",
					creature,
				);
				return -1;
			}
			const file = `${creature}.chr`;
			const profile = pathJoin(
				userProfilePath ?? "",
				config.GameProfile,
				config.GameCharactersPath,
				file,
			);
			const path = fileExists(profile)
				? profile
				: pathJoin(config.GamePath, config.GameCharactersPath, file);
			actor = loadCharacter(path, partySlot);
		} else {
			actor = this.getCreature(creature, partySlot);
		}
		if (!actor) return -1;
		if (versionOverride !== CREVersion.GemRB) actor.creVersion = versionOverride;
		const game = this.services.getGame?.() ?? null;
		actor.AreaName = game?.currentArea ?? "";
		actor.setStance?.(
			actor.BaseStats?.[IE.IE_STATE_ID] & IE.STATE_DEAD ? IE_ANI.TWITCH : IE_ANI.AWAKE,
		);
		actor.setOrientation?.(Orient.S, false);
		if (!game) {
			Log(LogLevel.ERROR, "GameData", "LoadCreature requires the Game seam for {}", creature);
			return -1;
		}
		return partySlot === 0 ? game.addNPC(actor) : game.joinParty(actor, 3); // JP_JOIN | JP_INITPOS
	}

	/**
	 * ModifyColor (GameData.cpp:573–577) — override a GUI color by index; the
	 * name comes from DisplayMessage.GetColorName (injected as getColorName).
	 */
	modifyColor(idx, newColor) {
		const name = this.services.getColorName?.(idx) ?? "";
		this.colors.set(name, newColor);
	}

	/**
	 * PreloadColors (GameData.cpp:554–562) — colors.2da into the name → Color
	 * map (column 0 is the packed RGBA value).
	 */
	preloadColors() {
		const colorTable = this.loadTable("colors", true);
		if (!colorTable) {
			Log(LogLevel.ERROR, "GameData", "PreloadColors requires missing table colors.2da");
			return;
		}
		for (let r = 0; r < colorTable.getRowCount(); r++) {
			const c = colorTable.queryFieldUnsigned(r, 0);
			this.colors.set(colorTable.getRowName(r), new Color(c));
		}
	}

	/**
	 * ReadItemSounds (GameData.cpp:412–429) — itemsnd.2da into ItemSounds
	 * (row index → sound resrefs), stopping each row at the first `*` cell
	 * (which QueryField resolves to the table's `*` default).
	 */
	readItemSounds() {
		const itemsnd = this.loadTable("itemsnd");
		if (!itemsnd) return;
		const rowCount = itemsnd.getRowCount();
		const colCount = itemsnd.getColumnCount();
		for (let i = 0; i < rowCount; i++) {
			const sounds = [];
			for (let j = 0; j < colCount; j++) {
				const snd = itemsnd.queryField(i, j);
				if (snd === "*") break;
				sounds.push(snd);
			}
			this.ItemSounds.set(i, sounds);
		}
	}

	/**
	 * ReadResRefTable (GameData.cpp:620–641) — fill `data` with column 0 of a
	 * 2DA, one resref per row; `*` marks an empty resource (reset to ""). The
	 * array is cleared first; returns false when the table is missing.
	 */
	readResRefTable(tableName, data) {
		data.length = 0;
		const tm = this.loadTable(tableName);
		if (!tm) {
			Log(LogLevel.ERROR, "GameData", "Cannot find {}.2da.", tableName); // GameData.cpp:627
			return false;
		}
		const count = tm.getRowCount();
		for (let i = 0; i < count; i++) {
			let ref = tm.queryField(i, 0);
			if (isStar(ref)) ref = "";
			data.push(ref);
		}
		return true;
	}

	/**
	 * ReadSpellProtTable (GameData.cpp:643–658) — splprot.2da into {stat, value,
	 * relation} entries. Column 0 is a stat NAME resolved by TranslateStat
	 * (Interface.cpp:4152); as in readDamageTypeTable we resolve against the
	 * transcribed IE registry (numeric cell = index, unknown name → 0).
	 */
	readSpellProtTable() {
		const tab = this.loadTable("splprot");
		if (!tab) return;
		const rowCount = tab.getRowCount();
		this.spellProt = [];
		for (let i = 0; i < rowCount; i++) {
			this.spellProt.push({
				// GameData.cpp:643–658 — stat and relation are cast to ieWord (16-bit)
				stat: translateStat(tab.queryField(i, 0), this.services) & 0xffff,
				value: tab.queryFieldUnsigned(i, 1),
				relation: tab.queryFieldUnsigned(i, 2, 16),
			});
		}
	}
}
