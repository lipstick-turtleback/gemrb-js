// Boot wiring — connects the ported GemRB engine to the platform proxies and the
// resource pipeline so the game can actually start (docs/engine/boot-plan.md,
// docs/engine/platform-interface.md). The engine stays platform-free: this module
// receives injected services (filesystem/compression/video/audio/input/time/ui) and
// assembles a bootable engine. Movies are skipped; audio is a no-op proxy for now.
//
// Central bridge: GemRB importers are synchronous, file reads are async. The host
// await-prefetches resources into a cache; the engine's sync loaders peek it. Boot
// pre-fetches the critical path; the host pre-fetches more before the engine asks.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	avatarTablesFromUnhardcoded,
	createGameSources,
	extToType,
	mainLogger,
	parse2da,
	parseAre,
	parseAreEntities,
	parseCre,
	parseEff,
	parseItm,
	parseSpl,
	parseSto,
} from "@grb/core";
import { AvatarStruct, CharAnimations } from "./core/CharAnimations.js";
import { Game } from "./core/Game.js";
import { GameData } from "./core/GameData.js";
import { Inventory, ieInventoryType } from "./core/Inventory.js";
import {
	ColorCyan,
	ColorGreen,
	ColorMagenta,
	ColorRed,
	ColorWhite,
	ColorYellow,
} from "./core/RGBAColor.js";
import { Actor } from "./core/Scriptable/Actor.js";
import { Table } from "./core/Table.js";
import { IE } from "./includes/ie_stats.js";
import { importArea } from "./plugins/AREImporter/AREImporter.js";
import { importCreature } from "./plugins/CREImporter/CREImporter.js";
import { importItem } from "./plugins/ITMImporter/ITMImporter.js";

const upper = (ref) => String(ref ?? "").toUpperCase();

/**
 * Prefetch + peek resource cache over a ResourceScheduler. `prefetch*` are async (the
 * host awaits them); `peek*` are sync (the engine importers call them). A missing or
 * failed resource caches null so repeated peeks stay cheap and silent.
 */
export function createResourceCache(scheduler, { logger = mainLogger } = {}) {
	const tables = new Map();
	const parsed = new Map(); // `${type}:${REF}` -> parsed object | null
	const areas = new Map(); // REF -> { name, header, entities } | null
	const searchmaps = new Map(); // REF -> parsed searchmap | null (host-supplied)
	const type2da = extToType("2da");

	async function prefetchTable(ref) {
		const key = upper(ref);
		if (tables.has(key)) return tables.get(key);
		let entry = null;
		try {
			const text = await scheduler.getText(key, type2da);
			if (text) entry = parse2da(text, key);
		} catch (err) {
			logger.warning("Boot", "table {} could not be loaded: {}", key, err?.message ?? err);
		}
		tables.set(key, entry);
		return entry;
	}

	async function prefetchParsed(ref, ext, parser) {
		const key = `${ext}:${upper(ref)}`;
		if (parsed.has(key)) return parsed.get(key);
		let entry = null;
		try {
			const bytes = await scheduler.getBytes(upper(ref), extToType(ext));
			if (bytes) entry = parser(bytes, upper(ref));
		} catch (err) {
			logger.warning("Boot", "{} {} could not be loaded: {}", ext, ref, err?.message ?? err);
		}
		parsed.set(key, entry);
		return entry;
	}

	const objParser = (fn) => (bytes, name) => fn({ bytes, name });

	async function prefetchArea(ref) {
		const key = upper(ref);
		if (areas.has(key)) return areas.get(key);
		let record = null;
		try {
			const bytes = await scheduler.getBytes(key, extToType("are"));
			if (bytes) {
				const header = parseAre({ name: key, bytes });
				const entities = parseAreEntities(bytes, header);
				// Pre-fetch every ARE-placed actor's CRE so importArea stays sync.
				await Promise.all(
					(entities.actors ?? []).map((e) =>
						e.creResRef ? prefetchParsed(e.creResRef, "cre", objParser(parseCre)) : null,
					),
				);
				record = { name: key, header, entities };
			}
		} catch (err) {
			logger.warning("Boot", "area {} could not be loaded: {}", key, err?.message ?? err);
		}
		areas.set(key, record);
		return record;
	}

	// avatars/stances/bloodclr ladder (CharAnimations.cpp:58 LoadTable("avatars")):
	// game overrides via the scheduler, else GemRB's vendored unhardcoded tables.
	let avatarRows = null;
	async function prefetchAvatarTables() {
		if (avatarRows) return avatarRows;
		const texts = {};
		for (const [prop, ref] of [
			["avatarsText", "AVATARS"],
			["stancesText", "STANCES"],
			["bloodclrText", "BLOODCLR"],
		]) {
			const text = await scheduler.getText(ref, type2da).catch(() => null);
			if (text) texts[prop] = text;
		}
		avatarRows = avatarTablesFromUnhardcoded(texts);
		return avatarRows;
	}

	return {
		scheduler,
		prefetchTable,
		peekTable: (ref) => tables.get(upper(ref)) ?? null,
		prefetchAvatarTables,
		peekAvatarRows: () => avatarRows ?? [],
		prefetchArea,
		peekArea: (ref) => areas.get(upper(ref)) ?? null,
		setSearchmap: (ref, sm) => searchmaps.set(upper(ref), sm ?? null),
		peekSearchmap: (ref) => searchmaps.get(upper(ref)) ?? null,
		prefetchItem: (ref) => prefetchParsed(ref, "itm", objParser(parseItm)),
		peekItem: (ref) => parsed.get(`itm:${upper(ref)}`) ?? null,
		prefetchSpell: (ref) => prefetchParsed(ref, "spl", objParser(parseSpl)),
		peekSpell: (ref) => parsed.get(`spl:${upper(ref)}`) ?? null,
		prefetchStore: (ref) => prefetchParsed(ref, "sto", objParser(parseSto)),
		peekStore: (ref) => parsed.get(`sto:${upper(ref)}`) ?? null,
		prefetchEffect: (ref) => prefetchParsed(ref, "eff", (bytes, name) => parseEff(bytes, name)),
		peekEffect: (ref) => parsed.get(`eff:${upper(ref)}`) ?? null,
		prefetchCreature: (ref) => prefetchParsed(ref, "cre", objParser(parseCre)),
		peekCreature: (ref) => parsed.get(`cre:${upper(ref)}`) ?? null,
		/** Pre-fetch many tables at once (boot critical path). */
		async prefetchTables(refs) {
			return Promise.all(refs.map((r) => prefetchTable(r)));
		},
	};
}

/**
 * The injected GameData services, reading synchronously from the cache. loadItem builds
 * an engine Item (importItem) and loadCreature an engine Actor (importCreature); spell /
 * store / effect loaders currently return the parsed resource objects (engine-class
 * importers are the next wiring step).
 */
export function createGameDataServices(cache, opts = {}) {
	const wrapped = new Map();
	return {
		// Engine subsystems expect the engine Table wrapper (getRowCount/queryFieldUnsigned/
		// findTableValue…), not the raw core Table2da — e.g. Game's SlotTable slot config.
		loadTable: (ref) => {
			const key = upper(ref);
			if (wrapped.has(key)) return wrapped.get(key);
			const t = cache.peekTable(key);
			const w = t ? new Table(t, key) : null;
			wrapped.set(key, w);
			return w;
		},
		loadItem: (ref) => importItem(cache.peekItem(ref)),
		loadSpell: (ref) => cache.peekSpell(ref),
		loadStore: (ref) => cache.peekStore(ref),
		loadEffect: (ref) => cache.peekEffect(ref),
		loadCreature: (ref) => importCreature(cache.peekCreature(ref), opts.actorServices ?? {}),
		hasFeature: opts.hasFeature ?? (() => false),
		getDictionaryValue: opts.getDictionaryValue ?? ((_name, def) => def),
		getReputation: opts.getReputation ?? (() => 0),
		getMaximumAbility: opts.getMaximumAbility ?? (() => 25),
		useAsLibrary: opts.useAsLibrary ?? false,
	};
}

/** Tables the boot path reads before anything else (best-effort; missing ones cache null). */
export const BOOT_TABLES = [
	"mastarea",
	"startare",
	"classes",
	"clastext",
	"clskills",
	"spawngrp",
	"race",
	"gender",
	"align",
	"kit",
	"hpcon",
	"thac0",
	"thac0m",
	"savecrc",
	"saves",
	"skill",
	"skills",
	"item",
	"itemtype",
	"slottype",
	"invtype",
	"effects",
	"opcode",
	"spell",
	"spells",
	"mxsplbon",
	"bonus",
	"moverate",
];

/**
 * CharAnimations factory (CharAnimations.cpp ctor): scan the avatar table back-to-front
 * for the last row with AnimID <= animID, then SetArmourLevel fixes ResRefBase. Core
 * avatar rows map onto the engine AvatarStruct slice the accessor methods read.
 */
export function createCharAnimationsFactory(avatarRows) {
	const table = avatarRows.map((row) => {
		const s = new AvatarStruct();
		s.AnimID = row.animId;
		s.Prefixes = [...row.prefixes];
		s.AnimationType = row.animType;
		s.CircleSize = row.circleSize;
		s.PaletteType = row.paletteType;
		s.Size = row.size;
		s.BloodColor = row.bloodColor;
		s.StanceOverride = Array.from(row.stanceOverride);
		return s;
	});
	return (animID, armorType = 0) => {
		const anims = new CharAnimations({});
		anims.AvatarTable = table;
		let n = table.length;
		while (n--) {
			if (table[n].AnimID <= (animID & 0xffff)) {
				anims.AvatarsRowNum = n;
				anims.setArmourLevel(armorType);
				return anims;
			}
		}
		return anims; // no row: ResRefBase stays "" and SetAnimationID bails (GemRB parity)
	};
}

/**
 * Assemble a bootable engine from injected platform services. Returns the resource
 * pipeline, cache, GameData and Game plus the platform proxies. `config` is the
 * GameConfig (dataPath/overridePath/cdPaths). Audio may be a no-op proxy; movies skipped.
 *
 * @param {{ filesystem: object, compression?: object, config?: object,
 *   video?: object, audio?: object, input?: object, time?: object, ui?: object,
 *   hasFeature?: (flag:number)=>boolean, logger?: object }} deps
 */
export async function bootEngine({
	filesystem,
	compression,
	config = {},
	video,
	audio,
	input,
	time,
	ui,
	hasFeature,
	logger = mainLogger,
}) {
	const { scheduler, key } = await createGameSources(filesystem, config, {
		compression,
		logger,
	});
	const cache = createResourceCache(scheduler, { logger });
	await cache.prefetchTables(BOOT_TABLES);
	await cache.prefetchAvatarTables();

	const hf = hasFeature ?? (() => false);
	// Actor services for the CRE importer: SetAnimationID needs createCharAnimations
	// (Actor.cpp:347) and InitStatsOnLoad's moverate lookup needs gameData (set below).
	const actorServices = {
		hasFeature: hf,
		createCharAnimations: createCharAnimationsFactory(cache.peekAvatarRows()),
		gameData: null,
		// Inventory.CacheWeaponInfo resolves the equipped item's resource via getItem.
		getItem: (ref) => actorServices.gameData?.getItem(ref, true),
		// SetCircleSize (Actor.cpp) selection-circle colors + EA ladder (RGBAColor.h:95–106).
		colorMagenta: ColorMagenta,
		colorYellow: ColorYellow,
		colorWhite: ColorWhite,
		colorGreen: ColorGreen,
		colorRed: ColorRed,
		colorCyan: ColorCyan,
		maxCircleSize: 3, // MAX_CIRCLE_SIZE (Interface.h:194)
		groundCircles: [], // circle BAMs are the host raster seam (null slots for now)
		ea: {
			PC: IE.EA_PC,
			FAMILIAR: IE.EA_FAMILIAR,
			ALLY: IE.EA_ALLY,
			CONTROLLED: IE.EA_CONTROLLED,
			CHARMED: IE.EA_CHARMED,
			GOODBUTRED: IE.EA_GOODBUTRED,
			GOODCUTOFF: IE.EA_GOODCUTOFF,
			EVILCUTOFF: IE.EA_EVILCUTOFF,
			EVILBUTGREEN: IE.EA_EVILBUTGREEN,
			CHARMEDPC: IE.EA_CHARMEDPC,
			ENEMY: IE.EA_ENEMY,
		},
	};
	const gameData = new GameData(createGameDataServices(cache, { hasFeature, actorServices }));
	actorServices.gameData = gameData;
	// StepTime (Interface.cpp:1558, gemrb.ini "resources/StepTime", BG2 default 566) — the
	// per-step time denominator DoStep uses to scale movement (Movable.cpp:499).
	gameData.setStepTime(566);
	// GetMap -> services.loadMap builds the engine Map from the pre-fetched ARE record.
	const game = new Game({
		gameData,
		hasFeature: hf,
		loadMap: (name) =>
			importArea(cache.peekArea(name), {
				gameData,
				game,
				hasFeature: hf,
				searchMap: cache.peekSearchmap(name),
			}),
	});

	/**
	 * Create a player-character actor (demo party until the full char-gen/GAM path lands).
	 * Sets base stats + a creature inventory and runs InitStatsOnLoad so SetAnimationID
	 * derives the movement rate/stance, using the same wired services as CRE import.
	 */
	function createPartyMember({
		classId = 2,
		level = 7,
		sex = 1,
		race = 1,
		animId = 0x6000,
		hp = 60,
		abilities = {},
		name = "",
	} = {}) {
		const actor = new Actor(actorServices);
		const b = actor.BaseStats;
		b[IE.IE_STR] = abilities.str ?? 16;
		b[IE.IE_STREXTRA] = abilities.strextra ?? 0;
		b[IE.IE_DEX] = abilities.dex ?? 14;
		b[IE.IE_CON] = abilities.con ?? 15;
		b[IE.IE_INT] = abilities.int ?? 10;
		b[IE.IE_WIS] = abilities.wis ?? 10;
		b[IE.IE_CHR] = abilities.chr ?? 10;
		b[IE.IE_EA] = IE.EA_PC;
		b[IE.IE_RACE] = race;
		b[IE.IE_CLASS] = classId;
		b[IE.IE_SEX] = sex;
		b[IE.IE_LEVEL] = level;
		b[IE.IE_ANIMATION_ID] = animId;
		b[IE.IE_HITPOINTS] = hp;
		b[IE.IE_MAXHITPOINTS] = hp;
		actor.scriptName = name;
		actor.inventory = new Inventory(actorServices);
		actor.inventory.setInventoryType(ieInventoryType.CREATURE);
		actor.inventory.setOwner(actor);
		actor.inventory.setSlotCount(38 + 1);
		actor.initStatsOnLoad();
		return actor;
	}

	return {
		scheduler,
		key,
		cache,
		gameData,
		game,
		createPartyMember,
		platform: { video, audio, input, time, ui },
		config,
	};
}
