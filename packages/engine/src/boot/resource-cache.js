// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What has been read of the game and decoded, kept within limits.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { LOG_LEVEL, logTo, mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { loadBamFontFromFactory } from "@gemrb-js/formats/plugins/BAMImporter/BAMFontManager.js";
import { parseBamSync } from "@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js";
import { BMPImporter } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";
import { parseEff } from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { parseItm } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { parseMosSync } from "@gemrb-js/formats/plugins/MOSImporter/MOSImporter.js";
import { parsePlt } from "@gemrb-js/formats/plugins/PLTImporter/PLTImporter.js";
import { PngImporter } from "@gemrb-js/formats/plugins/PNGImporter/PNGImporter.js";
import { parseSpl } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { parseSto } from "@gemrb-js/formats/plugins/STOImporter/STOImporter.js";
import { parseWed } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { avatarTablesFromUnhardcoded } from "../core/Avatars.js";
import { hasFeature as interfaceHasFeature } from "../core/Interface.js";
import { UNHARDCODED_BY_TYPE } from "../core/Resources/game-sources.js";
import { decodeTileset } from "../core/Resources/tilesets.js";
import { FIRST_FILE_STATE, stateGlyph } from "../core/Scriptable/PCStatStruct.js";
import { loadAreaSearchmap } from "../core/Video/AreaView.js";
import { VideoDriver } from "../core/Video/Video.js";
import { GUI_ART_SCALE_BY_TYPE } from "../data/installations.js";
import { UNHARDCODED_SHARED } from "../data/unhardcoded/index.js";
import { createScrollbarTemplate } from "../GUIScripts/GUIClasses.js";
import { actorCreBytes, parseAre, parseAreEntities } from "../plugins/AREImporter/AREFormat.js";
import { parseCre } from "../plugins/CREImporter/CREImporter.js";

/** GUIScript resource extensions map to ResourceManager's SClass_ID values. */
export function guiHasResource(gameData, ref, type, silent = false) {
	const resourceType = typeof type === "string" ? extToType(type.toLowerCase()) : type;
	if (resourceType == null) {
		Log(LogLevel.WARNING, "GUIScript", "HasResource: unknown type {} for {}", type, ref);
		return false;
	}
	return gameData.exists(ref, resourceType, !!silent);
}

export const upper = (ref) => String(ref ?? "").toUpperCase();

export const resref = (name) =>
	String(name ?? "")
		.slice(0, 8)
		.toLowerCase();

/**
 * The one text encoding (Interface::LoadEncoding, Interface.cpp:1611–1634): every EE game type
 * is UTF-8 by game-type suffix (:1613–1617), a classic install reads `config.Encoding`'s table
 * — the same vendored `unhardcoded/shared` INI LoadEncoding opens through the mount
 * (`unhardcoded/shared/{chinese,japanese,korean}.ini`) — and otherwise keeps `EncodingStruct`'s
 * ISO-8859-1 default (StringConversion.h:13–18). Boot's TLK cache and every importer ask this
 * one function, so a bg2ee-shaped guess and a TLK-path heuristic cannot disagree again (r2055).
 * A missing table is LoadEncoding's own silent `false` (:1620–1622); boot logs that at the
 * caller (:492–494) when a non-default encoding was requested.
 * @param {string} gameType `bg2`, `bg2ee`, `iwd2`, `pst`, `bgee`, `iwdee`, …
 * @param {string} [encoding] `config.Encoding` (`default` when unset)
 * @returns {string} a decoder label (`UTF-8`, `ISO-8859-1`, `EUCKR`, `GBK`, `SJIS`, `BIG5`)
 */
export function textEncodingLabelFor(gameType, encoding = "default") {
	if (String(gameType).slice(-2) === "ee") return "UTF-8"; // Interface.cpp:1614–1618
	const table = UNHARDCODED_SHARED[`${String(encoding ?? "default")}.ini`];
	if (typeof table === "string") {
		return parseIni(table).getKeyAsString("encoding", "TLKEncoding", "ISO-8859-1");
	}
	return "ISO-8859-1"; // EncodingStruct default
}

export function createResourceCache(
	scheduler,
	{
		logger = mainLogger,
		compression,
		getMilliseconds = null,
		// gemrb.ini feature table (Interface::HasFeature). The ARE decode needs it for the info
		// points' INFOPOINT_DIALOGS tail (AREImporter.cpp:598–603); default to the canonical store,
		// which bootEngine fills after the cache exists.
		hasFeature = interfaceHasFeature,
		// GameCheck's game type (bg2/bg2ee/iwd2/pst/…): the SBGLOB scrollbar template picks its
		// BAM and frame order per game (GUIClasses.py:15–39, r2208 R20-S6-02).
		gameType = "",
	} = {},
) {
	const tables = new Map();
	const parsed = new Map(); // `${type}:${REF}` -> parsed object | null
	const areas = new Map(); // REF -> { name, header, entities } | null
	const searchmaps = new Map(); // REF -> parsed searchmap | null (host-supplied)
	const ids = new Map(); // REF -> parsed IdsTable | null
	const pros = new Map(); // REF -> { bytes, name } | null (raw PRO for the sync importer)
	const bcs = new Map(); // REF + script format -> Uint8Array | null
	const dlgs = new Map(); // REF -> { bytes, name } | null
	const vvcs = new Map(); // REF -> Uint8Array | null
	const bamFactories = new Map(); // REF -> AnimationFactory | null
	let bamFactoryResolver = null;
	const type2da = extToType("2da");
	const typeIds = extToType("ids");
	const typePro = extToType("pro");
	const typeBcs = extToType("bcs");
	const typeDlg = extToType("dlg");
	const typeVvc = extToType("vvc");

	/**
	 * Port addition (memory law, decisions.md r1622/r1739): every memo map is bounded.
	 * GemRB keeps one Interface per process with no eviction; a long session here would
	 * hold every area's parsed objects forever. Each map evicts its oldest key past the
	 * cap — the same object is simply re-read on the next miss (the loaders are pure
	 * over the resource bytes, so an eviction costs one read, never correctness).
	 */
	const MEMO_LIMIT = 512;
	function remember(map, key, value, limit = MEMO_LIMIT) {
		map.set(key, value);
		if (map.size <= limit) return value;
		const oldest = map.keys().next().value;
		map.delete(oldest);
		logger.debug("Boot", "memo: evicted {} (limit {})", String(oldest), limit);
		return value;
	}

	/** Memoised sync load; a throwing loader logs once and caches null. */
	function memo(map, key, what, load, silent = false) {
		if (map.has(key)) return map.get(key);
		let entry = null;
		let threw = false;
		try {
			entry = load() ?? null;
		} catch (err) {
			threw = true;
			logger.warning("Boot", "{} {} could not be loaded: {}", what, key, err?.message ?? err);
		}
		// A resource the engine asked for and did not get is never silent
		// (ResourceManager.cpp:161 "Couldn't find '{}.{}'." when not silent). Tables
		// and IDS are often optional probes (GameData::LoadTable(silent)), so they
		// report at MESSAGE; content (BAM/VVC/ITM/SPL/CRE/DLG/BCS/…) at WARNING.
		// memo caches, so each key reports once.
		// a silent probe (GetResourceStream(…, silent), e.g. ResolveRandomItem's GetItem) logs nothing
		if (entry === null && !threw && !silent) {
			const optional = what === "table" || what === "IDS";
			logTo(
				logger,
				optional ? LOG_LEVEL.MESSAGE : LOG_LEVEL.WARNING,
				"ResourceManager",
				`Couldn't find ${what} '${String(key).replace(/^[a-z0-9]+:/, "")}'.`,
			);
		}
		remember(map, key, entry, what === "table" || what === "IDS" ? 256 : MEMO_LIMIT);
		return entry;
	}
	const isNone = (key) => !key || key === "NONE";
	const objParser = (fn) => (bytes, name) => fn({ bytes, name });

	function loadTable(ref) {
		const key = upper(ref);
		return memo(tables, key, "table", () => {
			const text = scheduler.getTextSync(key, type2da);
			return text ? parse2da(text, key) : null;
		});
	}

	function loadParsed(ref, ext, parser, silent = false) {
		const key = upper(ref);
		if (isNone(key)) return null;
		return memo(
			parsed,
			`${ext}:${key}`,
			ext,
			() => {
				const bytes = scheduler.getBytesSync(key, extToType(ext));
				return bytes ? parser(bytes, key) : null;
			},
			silent,
		);
	}
	const loadItem = (ref, silent) => loadParsed(ref, "itm", objParser(parseItm), silent);
	const loadSpell = (ref) => loadParsed(ref, "spl", objParser(parseSpl));
	const loadStore = (ref) => loadParsed(ref, "sto", objParser(parseSto));
	const loadEffect = (ref) => loadParsed(ref, "eff", (bytes, name) => parseEff(bytes, name));
	const loadCreature = (ref) => loadParsed(ref, "cre", objParser(parseCre));

	// GameScript.cpp:1816–1857 — CacheScript reads BS for player AI, BCS otherwise.
	function loadBcs(ref, type = typeBcs) {
		const key = upper(ref);
		if (isNone(key)) return null;
		const format = type === SClassID.IE_BS_CLASS_ID ? "BS" : "BCS";
		return memo(bcs, `${key}.${format}`, format, () => scheduler.getBytesSync(key, type));
	}

	// DLG dialog trees: raw records for the sync importDialog (DialogHandler's loadDialog seam).
	function loadDlg(ref) {
		const key = upper(ref);
		if (isNone(key)) return null;
		return memo(dlgs, key, "DLG", () => {
			const bytes = scheduler.getBytesSync(key, typeDlg);
			return bytes ? { bytes, name: key } : null;
		});
	}

	// VVC visual effects + their BAM animation factories (GameData::GetScriptedAnimation,
	// GameData.cpp:239–257). VVC bytes parse via ScriptedAnimation.loadVVC; the BAM
	// factory expands the referenced animation cycles.
	function loadVvc(ref) {
		const key = upper(ref);
		if (isNone(key)) return null;
		return memo(vvcs, key, "VVC", () => scheduler.getBytesSync(key, typeVvc));
	}

	// WED/TIS for the TileMap (AREImporter::GetMap → WEDImporter::GetTileMap). Read on
	// first use like every resource (ResourceManager::GetResourceStream).
	const weds = new Map();
	const tilesets = new Map();
	function loadWed(ref) {
		const key = upper(ref);
		return memo(weds, key, "WED", () => {
			const bytes = scheduler.getBytesSync(key, extToType("wed"));
			return bytes ? parseWed({ name: key, bytes }) : null;
		});
	}
	function existsTis(ref) {
		const key = upper(ref);
		if (tilesets.has(key)) return tilesets.get(key) !== null;
		return Boolean(scheduler.getBytesSync(key, extToType("tis")));
	}
	function loadTis(ref) {
		const key = upper(ref);
		return memo(tilesets, key, "TIS", () => {
			const bytes = scheduler.getBytesSync(key, extToType("tis"));
			if (!bytes) return null;
			// One decoder for both caches (r1702 J5): TISImporter::Open:44–48 reads an EE
			// game's headerless (BIF-sliced) tilesets as PVRZ refs, and GetTilePVR's page
			// rules — including the missing-page log and its dedup key — live in
			// core/Resources/tilesets.js, not a second copy here.
			return decodeTileset({
				name: key,
				bytes,
				getPage: (pageName) => scheduler.getBytesSync(pageName, extToType("pvrz")),
				hasFeature,
				logger,
				compression,
			});
		});
	}

	// r2303 (IWE-2, port addition): the game's oversized GUI art (GUI_ART_SCALE_BY_TYPE).
	const guiArtScale = GUI_ART_SCALE_BY_TYPE[gameType] ?? null;
	const scaledGuiArt = new WeakSet(); // factories already scaled; weak, so never a leak
	const guiArtWarned = new Set(); // bounded by the scale table's few keys
	function scaleGuiArt(key, factory) {
		const ratio = guiArtScale?.[key];
		if (!ratio || !factory || scaledGuiArt.has(factory)) return factory;
		if (!VideoDriver) {
			// Headless consumers without a video driver keep the native frames.
			if (!guiArtWarned.has(key)) {
				guiArtWarned.add(key);
				Log(
					LogLevel.WARNING,
					"ResourceCache",
					"{}: no video driver, GUI art stays at native size",
					key,
				);
			}
			return factory;
		}
		if (factory.scaleFramesDown(ratio, VideoDriver)) scaledGuiArt.add(factory);
		return factory;
	}

	function loadBamFactory(ref) {
		const key = upper(ref);
		if (isNone(key)) return null;
		// Once GameData exists, its Factory is the canonical BAM registry
		// (GameData.cpp:310–328). The fallback serves standalone cache consumers.
		if (bamFactoryResolver) return scaleGuiArt(key, bamFactoryResolver(key));
		return scaleGuiArt(key, loadBamFactoryUncached(key));
	}

	function loadBamFactoryUncached(key) {
		return memo(bamFactories, key, "BAM", () => {
			const bytes = scheduler.getBytesSync(key, extToType("bam"));
			if (!bytes) return null;
			const bam = parseBamSync({ name: key, bytes }, { compression, scheduler });
			const factory = bam.getAnimationFactory({
				logger,
				getMilliseconds: getMilliseconds ?? undefined,
			});
			factory.bam = bam; // host renders pixels through this
			return factory;
		});
	}

	function loadMosSprite(ref, silent = false) {
		const key = upper(ref);
		if (isNone(key)) return null;
		const load = () => {
			const bytes = scheduler.getBytesSync(key, extToType("mos"));
			if (!bytes) return null;
			return parseMosSync({ name: key, bytes }, { compression, scheduler }).getSprite2D();
		};
		return memo(parsed, `mos:${key}`, "MOS", load, silent);
	}

	function loadBamFont(ref, background = false) {
		const key = upper(ref);
		if (isNone(key)) return null;
		// BAMFontManager.cpp:34–100: resolve the font through its animation factory.
		return memo(
			parsed,
			`font:${key}:${background}`,
			"font",
			() =>
				loadBamFontFromFactory(
					loadBamFactory(key),
					key,
					background,
					key.startsWith("STATES") ? stateIconSprites() : null,
				),
			true,
		);
	}

	/** The effect icons the Enhanced Editions keep as files, by their character (STATEICON-1). */
	function stateIconSprites() {
		const table = gameDataRef?.loadTable("statdesc", true);
		const icons = new Map();
		const column = table?.getColumnIndex("BAM_FILE") ?? -1;
		if (column < 0) return icons; // the classic games: every icon is in the sheet
		for (let row = 0; row < table.getRowCount(); row++) {
			const state = Number(table.getRowName(row));
			const ref = table.queryField(row, column);
			if (state < FIRST_FILE_STATE || /^\**$/.test(ref)) continue;
			if (table.queryFieldSigned(row, 0) < 0) continue; // 193: no text, and BDMAREK is not shipped
			const sprite = loadBamFactory(ref)?.getFrame(0, 0);
			if (sprite) icons.set(stateGlyph(state), sprite);
			else logger.debug("Boot", "effect {} has no icon: {} is missing", state, ref);
		}
		return icons;
	}

	// A CreateVisualEffect ref is a VVC (whose header names its BAM at offset 8) or,
	// failing that, a BAM factory of the same name (GameData.cpp:243–251).
	function loadVvcEffect(ref) {
		const key = upper(ref);
		if (isNone(key)) return;
		const bytes = loadVvc(key);
		if (bytes && bytes.length >= 16) {
			const animRef = String.fromCharCode(...bytes.slice(8, 16))
				.replace(/\0.*$/, "")
				.trim();
			if (animRef && upper(animRef) !== "NONE") loadBamFactory(animRef);
		} else {
			loadBamFactory(key);
		}
	}

	function loadArea(ref) {
		const key = upper(ref);
		return memo(areas, key, "area", () => {
			const bytes = scheduler.getBytesSync(key, extToType("are"));
			if (!bytes) return null;
			// AREImporter.cpp:346–348 — AUTOMAP_INI (PST) adds one header dword
			const header = parseAre({ name: key, bytes }, { hasFeature });
			// AREImporter.cpp:598–603 — INFOPOINT_DIALOGS (PST, BG2:EE) adds the info points' talk
			// position and dialog fields.
			const entities = parseAreEntities(bytes, header, { hasFeature });
			for (const e of entities.actors ?? []) {
				if (!e.embedded) continue;
				// AREImporter::GetActor:1107–1111: an unreadable embedded CRE (e.g. OH8100's
				// "Lounge Guard 1": offset set, size 0) logs an error and skips that actor;
				// it must not fail the whole area.
				try {
					e.embeddedCreature = parseCre({
						name: `${key}:${e.name}`,
						bytes: actorCreBytes(bytes, e),
					});
				} catch (err) {
					e.embeddedCreature = null;
					logger.error(
						"AREImporter",
						"Couldn't read actor: {}! ({})",
						e.creResRef,
						err?.message ?? err,
					);
				}
			}
			logger.message(
				"Boot",
				"area {} parsed: {} actors, {} doors, {} containers, {} regions, {} spawn points",
				key,
				entities.actors?.length ?? 0,
				entities.doors?.length ?? 0,
				entities.containers?.length ?? 0,
				entities.infoPoints?.length ?? 0,
				entities.spawnPoints?.length ?? 0,
			);
			return { name: key, header, entities };
		});
	}

	const IDS_TEXT = new TextDecoder("windows-1252", { fatal: false });
	function loadIds(ref) {
		const key = upper(ref);
		return memo(ids, key, "IDS", () => {
			// IDSImporter::Open (IDSImporter.cpp) reads an empty stream as an empty table,
			// so only a missing resource is null (BG2EE ships an empty gemtrig.ids).
			const bytes = scheduler.getBytesSync(key, typeIds);
			return bytes ? parseIds(IDS_TEXT.decode(bytes), key) : null;
		});
	}

	function loadPro(ref) {
		const key = upper(ref);
		return memo(pros, key, "PRO", () => {
			const bytes = scheduler.getBytesSync(key, typePro);
			return bytes ? { bytes, name: key } : null;
		});
	}

	// avatars/stances/bloodclr ladder (CharAnimations.cpp:70 LoadTable("avatars")):
	// game overrides first, else GemRB's vendored unhardcoded tables (search path order).
	let avatarRows = null;
	// The GameData this cache serves (attached right after it is constructed). `dispose()`
	// runs on the *next* boot from `activeResourceCache`, where no boot-local reaches the
	// previous GameData, so the cache holds it (CACHE-27-F2, r2117).
	let gameDataRef = null;
	function loadAvatarRows() {
		if (avatarRows) return avatarRows;
		const texts = {};
		for (const [prop, ref] of [
			["avatarsText", "AVATARS"],
			["stancesText", "STANCES"],
			["bloodclrText", "BLOODCLR"],
			["walksndText", "WALKSND"],
			["shadowsText", "SHADOWS"],
			["wingbuffText", "WINGBUFF"],
		]) {
			const text = scheduler.getTextSync(ref, type2da);
			if (text) texts[prop] = text;
		}
		// CharAnimations.cpp:96–108 — resdata.ini (PST) / sounds.ini (IWD family) supplies
		// per-row walkscale/runscale/bestiary, keyed by the pre-sort avatars.2da row
		// index; parse it here like Interface.cpp:1128–1137 does (w9 A2).
		let resdata = null;
		if (hasFeature(GFFlags.RESDATA_INI) || hasFeature(GFFlags.SOUNDS_INI)) {
			const resName = hasFeature(GFFlags.RESDATA_INI) ? "resdata" : "sounds";
			const resText = scheduler.getTextSync(`${resName}.ini`, extToType("ini"));
			if (resText) resdata = parseIni(resText);
		}
		avatarRows = avatarTablesFromUnhardcoded(
			{ ...texts, resdata },
			UNHARDCODED_BY_TYPE[gameType] ?? UNHARDCODED_SHARED,
		);
		return avatarRows;
	}

	return {
		scheduler,
		compression,
		prefetchTable: async (ref) => loadTable(ref),
		peekTable: loadTable,
		prefetchAvatarTables: async () => loadAvatarRows(),
		peekAvatarRows: loadAvatarRows,
		prefetchArea: async (ref) => {
			const key = upper(ref);
			// ResourceManager.cpp:166 reads again on a new request. An explicit
			// preparation can follow a transient miss on the platform filesystem.
			if (areas.get(key) === null) areas.delete(key);
			return loadArea(key);
		},
		peekArea: loadArea,
		/** Forget a parsed resource so the next read sees the file written to CachePath. */
		forgetParsed(ref, ext) {
			const key = upper(ref);
			if (ext === "are") {
				areas.delete(key);
				searchmaps.delete(key);
			} else {
				parsed.delete(`${ext}:${key}`);
			}
		},
		/** `delete map` (Game.cpp:820) — DelMap destroys the Map and, with it, its TileMap: the
		 * WED and every TIS it references (the TileMap overlays hold the decoded tilesets).
		 * This cache outlives one map, so the Map's terrain has to be released by name; the
		 * item/spell/BAM memos stay, because upstream's GameData caches persist too. No log:
		 * a successful teardown is not a refusal (rule 12 covers failures). */
		forgetMapTerrain(map) {
			const wedName = upper(map?.WEDResRef ?? "");
			if (!wedName) return;
			const wed = weds.get(wedName) ?? null;
			// Night terrain is read under `{wed:.7}N` (AREImporter.cpp:361–422).
			for (const ref of [wedName, `${wedName.slice(0, 7)}N`]) weds.delete(upper(ref));
			for (const overlay of wed?.overlays ?? []) {
				if (overlay.tileset) tilesets.delete(upper(overlay.tileset));
			}
		},
		clearSavedResourceLookups() {
			areas.clear();
			searchmaps.clear();
			for (const key of parsed.keys()) if (key.startsWith("sto:")) parsed.delete(key);
		},
		/** Port addition (rule 12/16 support): drop every memoized resource of this boot.
		 * Hosts/tests that boot repeatedly in one process call this on teardown so the
		 * decoded bytes (BCS/DLG/PRO/VVC raw, TIS/PVRZ pages, parsed tables) are
		 * collectable; upstream's process-per-run model never needs it. */
		dispose() {
			for (const m of [
				tables,
				parsed,
				areas,
				searchmaps,
				ids,
				pros,
				bcs,
				dlgs,
				vvcs,
				bamFactories,
				weds,
				tilesets,
			])
				m.clear();
			avatarRows = null;
			// GameData::factory (Factory.h:24,29, `AddFactoryObject`/`GetFactoryObject` over `fobjects`) memoises one
			// object per distinct BAM/BMP, and upstream never releases it because the process ends.
			// The port re-boots in one page, so the teardown must let go: measured on BG2:EE after
			// a 40-area sweep, 182 AnimationFactory objects were still reachable here holding 55 MB
			// heap + 115 MB of ArrayBuffers, and `dispose()` did not touch them
			// (CACHE-27-F2, r2117). The `bamFactories` memo above only bounds the layer in front.
			if (gameDataRef?.factory?.fobjects?.length) gameDataRef.factory.fobjects.length = 0;
			gameDataRef = null;
		},
		/** Port addition (rule 12/16 support): hand `dispose()` the GameData whose Factory
		 * (`GameData.h:239`) holds every BAM/BMP factory object of this boot. */
		attachGameData(gd) {
			gameDataRef = gd ?? null;
		},
		setSearchmap: (ref, sm) => remember(searchmaps, upper(ref), sm ?? null),
		// The host may install the searchmap it composed with the floor (night variant);
		// otherwise it is read on first use like AREImporter::GetMap does (day map).
		peekSearchmap: (ref) => {
			const key = upper(ref);
			if (searchmaps.has(key)) return searchmaps.get(key);
			const record = loadArea(key);
			const sm = record
				? loadAreaSearchmap({
						scheduler,
						ref: key,
						wedName: record.header.wedResRef || key,
						logger,
						// PathFinderCosts (AREImporter.cpp:60–102): terrain.2da through the boot's
						// own table cache. `gameData` is constructed later in boot (const TDZ) and
						// this cache populates the starting area before that line runs.
						loadTable: (name) => loadTable(name),
					})
				: null;
			remember(searchmaps, key, sm);
			return sm;
		},
		/** Port addition (rule 21 observability, CACHE-27-F5): the memo caps this boot enforces,
		 * so a test can prove the bound instead of counting reads. `MEMO_LIMIT` is the per-map
		 * cap above (`remember`); the returned sizes are live. */
		memoSizes: () => ({
			tables: tables.size,
			parsed: parsed.size,
			areas: areas.size,
			searchmaps: searchmaps.size,
			ids: ids.size,
			pros: pros.size,
			bcs: bcs.size,
			dlgs: dlgs.size,
			vvcs: vvcs.size,
			bamFactories: bamFactories.size,
			weds: weds.size,
			tilesets: tilesets.size,
			limit: MEMO_LIMIT,
		}),
		prefetchItem: async (ref) => loadItem(ref),
		peekItem: loadItem,
		prefetchSpell: async (ref) => loadSpell(ref),
		peekSpell: loadSpell,
		prefetchStore: async (ref) => loadStore(ref),
		peekStore: loadStore,
		prefetchEffect: async (ref) => loadEffect(ref),
		peekEffect: loadEffect,
		prefetchCreature: async (ref) => loadCreature(ref),
		// creature dependencies (scripts, dialog, items, spells) load on first use now
		prefetchCreatureDependencies: async (parsedCre) => parsedCre,
		peekCreature: loadCreature,
		prefetchIds: async (ref) => loadIds(ref),
		peekIds: loadIds,
		prefetchPro: async (ref) => loadPro(ref),
		peekPro: loadPro,
		prefetchBcs: async (ref) => loadBcs(ref),
		peekBcs: loadBcs,
		prefetchVvc: async (ref) => loadVvc(ref),
		peekVvc: loadVvc,
		prefetchVvcEffect: async (ref) => loadVvcEffect(ref),
		prefetchBamFactory: async (ref) => loadBamFactory(ref),
		peekBamFactory: loadBamFactory,
		setBamFactoryResolver: (resolver) => {
			bamFactoryResolver = resolver;
		},
		peekScrollbarTemplate: () =>
			memo(
				parsed,
				"SBGLOB",
				"scrollbar template",
				() => createScrollbarTemplate(loadBamFactory, { gameType }),
				true,
			),
		peekBamFont: loadBamFont,
		// one argument only: the callers pass it on as a plain function
		peekMosSprite: (ref) => loadMosSprite(ref),
		/** A picture of any kind, as ImageMgr finds it: a MOS, else a BMP or PNG. Only a name without any of them is news. */
		peekPicture(ref) {
			const key = upper(ref);
			if (isNone(key)) return null;
			const found = loadMosSprite(key, true) ?? this.peekImageMgr(key)?.getSprite2D() ?? null;
			if (!found) memo(parsed, `picture:${key}`, "picture", () => null);
			return found;
		},
		peekPlt: (ref) =>
			memo(
				parsed,
				`plt:${upper(ref)}`,
				"PLT",
				() => {
					const bytes = scheduler.getBytesSync(ref, extToType("plt"));
					// Port addition (QUIETLOG-1): the Enhanced Editions keep the same empty picture under every PLT
					// name, and the figure itself as a BAM. GameData::GetAnySprite goes on to that one.
					if (bytes && String.fromCharCode(...bytes.subarray(0, 3)) === "BAM") {
						logger.message("Boot", "{}.PLT holds a BAM, no figure", ref);
						return null;
					}
					return bytes ? parsePlt({ name: ref, bytes }) : null;
				},
				true,
			),
		peekWed: loadWed,
		// GetResourceHolder<ImageMgr> (ResourceManager.cpp:185–226): try the
		// image formats and return a fresh importer for the first successful read.
		peekImageMgr: (ref) => {
			const key = upper(ref);
			if (isNone(key)) return null;
			for (const [extension, Importer] of [
				["bmp", BMPImporter],
				["png", PngImporter],
			]) {
				const bytes = scheduler.getBytesSync(key, extToType(extension));
				if (!bytes) continue;
				const importer = new Importer({ compression });
				if (importer.import({ name: key, bytes })) return importer;
			}
			return null;
		},
		peekTis: loadTis,
		existsTis,
		prefetchDlg: async (ref) => loadDlg(ref),
		peekDlg: loadDlg,
		prefetchParsed: async (ref, ext) =>
			({ itm: loadItem, spl: loadSpell, sto: loadStore, eff: loadEffect, cre: loadCreature })[
				ext
			]?.(ref) ?? null,
		prefetchTables: async (refs) => refs.map(loadTable),
		prefetchIdsMany: async (refs) => refs.map(loadIds),
		prefetchPros: async (refs) => refs.map(loadPro),
	};
}

/**
 * Port addition (memory law, decisions.md r1622/r1739/r1750): the memo maps that live
 * outside `createResourceCache` get the same bound as its own `remember` — oldest key out
 * past the cap, and the value is simply recomputed on the next miss (every loader here is
 * pure over the resource bytes, so an eviction costs one read, never correctness).
 */
export function rememberBounded(map, key, value, limit) {
	map.set(key, value);
	if (map.size <= limit) return value;
	const oldest = map.keys().next().value;
	map.delete(oldest);
	return value;
}
