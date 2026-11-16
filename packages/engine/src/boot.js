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
import { Game } from "./core/Game.js";
import { GameData } from "./core/GameData.js";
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

	return {
		scheduler,
		prefetchTable,
		peekTable: (ref) => tables.get(upper(ref)) ?? null,
		prefetchArea,
		peekArea: (ref) => areas.get(upper(ref)) ?? null,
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
	return {
		loadTable: (ref) => cache.peekTable(ref),
		loadItem: (ref) => importItem(cache.peekItem(ref)),
		loadSpell: (ref) => cache.peekSpell(ref),
		loadStore: (ref) => cache.peekStore(ref),
		loadEffect: (ref) => cache.peekEffect(ref),
		loadCreature: (ref) => importCreature(cache.peekCreature(ref)),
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
];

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

	const gameData = new GameData(createGameDataServices(cache, { hasFeature }));
	const hf = hasFeature ?? (() => false);
	// GetMap -> services.loadMap builds the engine Map from the pre-fetched ARE record.
	const game = new Game({
		gameData,
		hasFeature: hf,
		loadMap: (name) => importArea(cache.peekArea(name), { gameData, game, hasFeature: hf }),
	});

	return {
		scheduler,
		key,
		cache,
		gameData,
		game,
		platform: { video, audio, input, time, ui },
		config,
	};
}
