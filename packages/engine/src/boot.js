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

import { AnimationFactory, CycleEntry } from "./core/AnimationFactory.js";
import { avatarTablesFromUnhardcoded } from "./core/Avatars.js";
import { Calendar } from "./core/Calendar.js";
import { AvatarStruct, CharAnimations } from "./core/CharAnimations.js";
import {
	finishChargen,
	getClabForKitRow,
	getClassProgress,
	getConstitutionBonus,
	getIWD2KitIndex,
	getNextLevelExp,
	ISCLASS,
	initActorTables,
	STAT_CON_HP_NORMAL,
	STAT_CON_HP_WARRIOR,
} from "./core/CharGen.js";
import { damageRange, getCombatDetailsReport } from "./core/CombatDetails.js";
import {
	bg2TimeStruct,
	personalDistanceScriptables,
	ScriptableType,
	TimeStruct,
	withinPersonalRange,
} from "./core/Core.js";
import {
	DF_FREEZE_SCRIPTS,
	DF_IN_DIALOG,
	DF_OPENCONTINUEWINDOW,
	DF_OPENENDWINDOW,
} from "./core/DialogFlags.js";
import { DialogHandler } from "./core/DialogHandler.js";
import { StrRefs } from "./core/DisplayMessage.js";
import { canDualClass, dualClass } from "./core/DualClass.js";
import { EffectQueue, FX_RESULT } from "./core/EffectQueue.js";
import { Game, RestChecks } from "./core/Game.js";
import { GameData } from "./core/GameData.js";
import { ParseBCS } from "./core/GameScript/ParseBCS.js";
import { DSF } from "./core/GameScript/ScriptFlags.js";
import { initializeIEScript } from "./core/GameScript/ScriptTables.js";
import { GlobalTimer } from "./core/GlobalTimer.js";
import { GameControl, ScreenFlags } from "./core/GUI/GameControl.js";
import { BitOp, GFFlags } from "./core/globals.js";
import { ItemTypeTable } from "./core/Interface.js";
import {
	ASI,
	CREItem,
	IE_INV_ITEM,
	Inventory,
	IW_NO_EQUIPPED,
	ieInventoryType,
	SLOT,
	SLOT_EFFECT,
} from "./core/Inventory.js";
import { canLevelUp, levelUpActor } from "./core/LevelUp.js";
import { mainLogger } from "./core/Logging/MainLogger.js";
import { OpcodeRegistry } from "./core/OpcodeRegistry.js";
import { Projectile, ProjectileExtension } from "./core/Projectile.js";
import { ProjectileServer } from "./core/ProjectileServer.js";
import { Point, Region } from "./core/Region.js";
import { createGameSources } from "./core/Resources/game-sources.js";
import { extToType } from "./core/Resources/resource-types.js";
import {
	ColorCyan,
	ColorGreen,
	ColorMagenta,
	ColorRed,
	ColorWhite,
	ColorYellow,
} from "./core/RGBAColor.js";
import { RAND, roll } from "./core/RNG.js";
import { Actor, updateActorConfig } from "./core/Scriptable/Actor.js";
import { CONT_DISABLED } from "./core/Scriptable/Container.js";
import { PCStatsStruct } from "./core/Scriptable/PCStatStruct.js";
import { TRAP, TRIGGER, TriggerEntry } from "./core/Scriptable/Scriptable.js";
import { ScriptedAnimation } from "./core/ScriptedAnimation.js";
import { resolveSpellNameFromNumber, resolveSpellNumber } from "./core/Spell.js";
import { Spellbook } from "./core/Spellbook.js";
import { Sprite2D } from "./core/Sprite2D.js";
import { StoreSession, storeFromRecord } from "./core/StoreSession.js";
import { GEM_STREAM_START } from "./core/Streams/DataStream.js";
import { MemoryStream } from "./core/Streams/MemoryStream.js";
import { Table } from "./core/Table.js";
import { TileMap } from "./core/TileMap.js";
import { UNHARDCODED_BG2, UNHARDCODED_SHARED } from "./data/unhardcoded/index.js";
import { IE } from "./includes/ie_stats.js";
import { SClassID } from "./includes/SClassID.js";
import { HCStrings } from "./includes/strrefs.js";
import { parse2da } from "./plugins/2DAImporter/2DAImporter.js";
import { actorCreBytes, parseAre, parseAreEntities } from "./plugins/AREImporter/AREFormat.js";
import { importArea } from "./plugins/AREImporter/AREImporter.js";
import { parseBam } from "./plugins/BAMImporter/BAMImporter.js";
// CRE/EFF/ITM/SPL decode lives in the engine plugins (Phase 2 core-mirror-gemrb).
import { importCreature, parseCre } from "./plugins/CREImporter/CREImporter.js";
import { importDialog } from "./plugins/DLGImporter/DLGImporter.js";
import { decodeCreEffect, parseEff } from "./plugins/EFFImporter/EFFImporter.js";
import { buildFxOpcodes } from "./plugins/FXOpcodes/handlers.js";
import { importCampaignTemplate, parseGam } from "./plugins/GAMImporter/GAMImporter.js";
// IDS decode lives in the engine plugin (Phase 2 core-mirror-gemrb), not @grb/core.
import { parseIds } from "./plugins/IDSImporter/IDSImporter.js";
import { importItem, parseItm } from "./plugins/ITMImporter/ITMImporter.js";
import { PROImporter } from "./plugins/PROImporter/PROImporter.js";
import { importSpell, parseSpl } from "./plugins/SPLImporter/SPLImporter.js";
// STO decode lives in the engine plugin (Phase 2 core-mirror-gemrb), not @grb/core.
import { parseSto } from "./plugins/STOImporter/STOImporter.js";
import { parseTlk } from "./plugins/TLKImporter/TLKImporter.js";
import { buildWorldMapArray, parseWmp } from "./plugins/WMPImporter/WMPImporter.js";

const upper = (ref) => String(ref ?? "").toUpperCase();
const resref = (name) =>
	String(name ?? "")
		.slice(0, 8)
		.toLowerCase();

/** Async TLK access with sync cache reads; each uncached lookup closes its file. */
export function createTlkStringCache(filesystem, { logger = mainLogger } = {}) {
	const strings = new Map();
	const soundRefs = new Map();
	const pending = new Map();
	// GemRB Interface.cpp:502–507: try <root>/dialog.tlk, then the language dir
	// (<root>/lang/en_US/dialog.tlk) which the Enhanced Editions use. LoadEncoding
	// (Interface.cpp:1606–1612) decodes EE TLKs as UTF-8, classic as windows-1252.
	// The TLK is opened/parsed once and shared across all strref reads.
	let tlkTask = null;
	function loadTlk() {
		tlkTask ??= (async () => {
			for (const [path, encoding] of [
				["dialog.tlk", "windows-1252"],
				["lang/en_US/dialog.tlk", "UTF-8"],
			]) {
				let file;
				try {
					file = await filesystem.open(path);
				} catch {
					continue; // classic root TLK absent → EE language layout
				}
				try {
					return await parseTlk(file, { encoding });
				} catch {
					await file.close(); // invalid TLK: don't leak the handle
				}
			}
			return null; // missing/invalid TLK degrades to empty strings
		})();
		return tlkTask;
	}
	async function prefetchString(strref) {
		if (strings.has(strref)) return strings.get(strref);
		if (pending.has(strref)) return pending.get(strref);
		const task = (async () => {
			let text = "";
			let soundRef = "";
			const tlk = await loadTlk();
			if (tlk) {
				const entry = await tlk.getEntry(strref);
				if (entry) soundRef = entry.soundRef ?? "";
				text = (await tlk.getString(strref)) ?? "";
			}
			if (!text && strref > 0 && strref < 0xffffffff) {
				logger.warning("TLK", "missing text strref {} (dialog.tlk)", strref);
			}
			strings.set(strref, text);
			soundRefs.set(strref, soundRef);
			return text;
		})();
		pending.set(strref, task);
		try {
			return await task;
		} finally {
			pending.delete(strref);
		}
	}
	return {
		prefetchString,
		getString: (strref) => strings.get(strref) ?? "",
		getSoundRef: (strref) => soundRefs.get(strref) ?? "",
	};
}

/**
 * Prefetch + peek resource cache over a ResourceScheduler. `prefetch*` are async (the
 * host awaits them); `peek*` are sync (the engine importers call them). A missing or
 * failed resource caches null so repeated peeks stay cheap and silent.
 */
export function createResourceCache(scheduler, { logger = mainLogger, compression } = {}) {
	const tables = new Map();
	const parsed = new Map(); // `${type}:${REF}` -> parsed object | null
	const areas = new Map(); // REF -> { name, header, entities } | null
	const searchmaps = new Map(); // REF -> parsed searchmap | null (host-supplied)
	const ids = new Map(); // REF -> parsed IdsTable | null
	const pros = new Map(); // REF -> { bytes, name } | null (raw PRO for the sync importer)
	const type2da = extToType("2da");
	const typeIds = extToType("ids");
	const typePro = extToType("pro");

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
		if (entry && (ext === "cre" || ext === "itm" || ext === "spl")) {
			await prefetchEffectVisuals(ext, entry);
		}
		return entry;
	}

	// fx_play_visual_effect (opcode 215, FXOpcodes.cpp:6125) resolves its VVC/BAM synchronously via
	// GameData::GetScriptedAnimation when an effect applies, so its resource must already be cached.
	// Scan every effect record the parsed CRE (saved effects) / ITM / SPL carries.
	const FX_PLAY_VISUAL_EFFECT = 215;
	// fx_cast_spell 0x92, fx_cast_spell_point 0x94, fx_cast_spell_on_condition 0xe8 (FXOpcodes.cpp:195–284)
	const FX_CAST_SPELL_OPCODES = new Set([146, 148, 232]);
	async function prefetchEffectVisuals(kind, entry) {
		const records = [];
		if (kind === "cre") {
			for (const e of entry.effects ?? []) {
				try {
					records.push(decodeCreEffect(e.bytes));
				} catch {
					/* malformed saved effect: importCreature reports it */
				}
			}
		} else if (kind === "itm") {
			records.push(...(entry.equippingEffects ?? []));
			for (const h of entry.extHeaders ?? []) records.push(...(h.effects ?? []));
		} else {
			records.push(...(entry.castingFeatures ?? []));
			for (const h of entry.extHeaders ?? []) records.push(...(h.effects ?? []));
		}
		const refs = new Set();
		const spellRefs = new Set();
		for (const fx of records) {
			if (!fx) continue;
			if (fx.opcode === FX_PLAY_VISUAL_EFFECT && fx.resource) refs.add(upper(fx.resource));
			// effects that cast/apply another spell resolve it synchronously (Interface::ApplySpell /
			// Scriptable::CastSpell → gamedata->GetSpell). GemRB loads lazily; we must have it cached.
			if (FX_CAST_SPELL_OPCODES.has(fx.opcode)) {
				for (const r of [fx.resource, fx.resource2, fx.resource3, fx.resource4]) {
					if (r && r !== "None" && r !== "*") spellRefs.add(upper(r));
				}
			}
		}
		await Promise.all([
			...[...refs].map(prefetchVvcEffect),
			...[...spellRefs].map((r) => prefetchParsed(r, "spl", objParser(parseSpl)).catch(() => null)),
		]);
	}

	const objParser = (fn) => (bytes, name) => fn({ bytes, name });

	// BCS compiled scripts: raw bytes for the sync readScriptStream seam
	// (GameScript.cpp:1816–1849 CacheScript reads through the parser).
	const bcs = new Map(); // REF -> Uint8Array | null
	const typeBcs = extToType("bcs");
	async function prefetchBcs(ref) {
		const key = upper(ref);
		if (!key || key === "NONE") return null;
		if (bcs.has(key)) return bcs.get(key);
		let entry = null;
		try {
			entry = await scheduler.getBytes(key, typeBcs);
		} catch (err) {
			logger.warning("Boot", "BCS {} could not be loaded: {}", key, err?.message ?? err);
		}
		bcs.set(key, entry ?? null);
		return entry ?? null;
	}
	const prefetchScriptList = (scripts) => Promise.all((scripts ?? []).map((s) => prefetchBcs(s)));

	// DLG dialog trees: raw records for the sync importDialog (DialogHandler's
	// loadDialog seam). "None"/empty refs are skipped.
	const dlgs = new Map(); // REF -> { bytes, name } | null
	const typeDlg = extToType("dlg");
	async function prefetchDlg(ref) {
		const key = upper(ref);
		if (!key || key === "NONE") return null;
		if (dlgs.has(key)) return dlgs.get(key);
		let entry = null;
		try {
			const bytes = await scheduler.getBytes(key, typeDlg);
			if (bytes) entry = { bytes, name: key };
		} catch (err) {
			logger.warning("Boot", "DLG {} could not be loaded: {}", key, err?.message ?? err);
		}
		dlgs.set(key, entry);
		return entry;
	}

	// VVC visual effects + their BAM animation factories (GameData::GetScriptedAnimation,
	// GameData.cpp:239–257). VVC bytes parse via ScriptedAnimation.loadVVC; the BAM
	// factory expands the referenced animation cycles.
	const vvcs = new Map(); // REF -> Uint8Array | null
	const typeVvc = extToType("vvc");
	async function prefetchVvc(ref) {
		const key = upper(ref);
		if (!key || key === "NONE") return null;
		if (vvcs.has(key)) return vvcs.get(key);
		let bytes = null;
		try {
			bytes = await scheduler.getBytes(key, typeVvc);
		} catch {
			bytes = null;
		}
		vvcs.set(key, bytes ?? null);
		return bytes ?? null;
	}
	const bamFactories = new Map(); // REF -> AnimationFactory | null
	async function prefetchBamFactory(ref) {
		const key = upper(ref);
		if (!key || key === "NONE") return null;
		if (bamFactories.has(key)) return bamFactories.get(key);
		let factory = null;
		try {
			const bytes = await scheduler.getBytes(key, extToType("bam"));
			if (bytes) {
				const bam = await parseBam({ name: key, bytes }, { compression });
				const cycles = bam.cycles.map((c) => new CycleEntry(c.framesCount, c.firstFrame));
				// AnimationFactory frames are Sprite2D (Animation.cpp mirrorAnimation reads
				// Frame.x/y). Decode each logical BAM frame to an rgba Sprite2D.
				const frames = [];
				for (let i = 0; i < bam.logicalFrameCount; i++) {
					try {
						const d = bam.decodeFrame(i, bam.palette);
						frames.push(new Sprite2D(new Region(d.x, d.y, d.w, d.h), d.rgba, null, d.w * 4));
					} catch {
						frames.push(null);
					}
				}
				const flt = Array.from({ length: bam.logicalFrameCount }, (_, i) => i);
				factory = new AnimationFactory(key, frames, cycles, flt);
				factory.bam = bam; // host renders pixels through this
			}
		} catch (err) {
			logger.warning("Boot", "BAM {} could not be loaded: {}", ref, err?.message ?? err);
		}
		bamFactories.set(key, factory);
		return factory;
	}

	// A CreateVisualEffect ref is a VVC (whose header names its BAM at offset 8) or,
	// failing that, a BAM factory of the same name (GameData.cpp:243–251).
	async function prefetchVvcEffect(ref) {
		const key = upper(ref);
		if (!key || key === "NONE") return;
		const bytes = await prefetchVvc(key);
		if (bytes && bytes.length >= 16) {
			const animRef = String.fromCharCode(...bytes.slice(8, 16))
				.replace(/\0.*$/, "")
				.trim();
			if (animRef && upper(animRef) !== "NONE") await prefetchBamFactory(animRef);
		} else {
			await prefetchBamFactory(key);
		}
	}

	async function prefetchCreatureDependencies(parsed) {
		if (parsed) {
			// Actions.cpp:3097–3139 selects a joined dialog from PDIALOG. Keep
			// the post/join variants ready for synchronous dialog loading after
			// recruitment (browser prefetch deviation, no actor state changes).
			const pdialog = tables.get("PDIALOG");
			const partyDialogs = [
				"POST_DIALOG_FILE",
				"JOIN_DIALOG_FILE",
				"25POST_DIALOG_FILE",
				"25JOIN_DIALOG_FILE",
			]
				.map((column) => pdialog?.getField(parsed.scriptName ?? "", column))
				.filter((ref) => ref && ref !== "*");
			// the CRE's five script slots (CREImporter.cpp:1008–1012), its items
			// (ReadInventory) and its dialog tree must be cached before
			// importCreature / dialog start run synchronously.
			await Promise.all([
				prefetchScriptList(parsed.scripts),
				prefetchDlg(parsed.dialogResRef),
				...partyDialogs.map(prefetchDlg),
				...(parsed.items ?? []).map((it) => prefetchParsed(it.resRef, "itm", objParser(parseItm))),
				// ReadSpellbook restores the CRE's saved pages. Their SPL resources
				// must be ready when an authored script casts synchronously.
				...[
					...new Set(
						[...(parsed.knownSpells ?? []), ...(parsed.memorizedSpells ?? [])].map((spell) =>
							upper(spell.resRef),
						),
					),
				].map((ref) => prefetchParsed(ref, "spl", objParser(parseSpl))),
			]);
		}
		return parsed;
	}

	async function prefetchCreature(ref) {
		const parsed = await prefetchParsed(ref, "cre", objParser(parseCre));
		await prefetchCreatureDependencies(parsed);
		return parsed;
	}

	async function prefetchScriptDependencies(ref) {
		// CacheScript and CreateCreatureCore are synchronous. Follow explicit
		// BCS resource operands before the area starts (GameScript.cpp:1816–1849,
		// Actions.cpp:757–760,851–855). Dynamic references remain a host seam.
		const visited = new Set();
		// Faithful ParseBCS reader for the dependency scan (GemRB has one BCS parser).
		const bcsScanParser = new ParseBCS({ log: () => {} });
		const prepareScript = async (scriptRef) => {
			const scriptKey = upper(scriptRef);
			if (!scriptKey || scriptKey === "NONE" || visited.has(scriptKey)) return;
			visited.add(scriptKey);
			const scriptBytes = await prefetchBcs(scriptKey);
			if (!scriptBytes) return;
			let responseBlocks;
			try {
				responseBlocks =
					bcsScanParser.readScript(new MemoryStream(scriptKey, scriptBytes))?.responseBlocks ?? [];
			} catch (err) {
				logger.warning("Boot", "BCS {} dependency scan failed: {}", scriptKey, err?.message ?? err);
				return;
			}
			const dependencies = [];
			for (const block of responseBlocks)
				for (const response of block.responseSet?.responses ?? [])
					for (const action of response.actions) {
						const symbol = ids
							.get("ACTION")
							?.symbolOf(action.actionID)
							?.split("(")[0]
							?.toLowerCase();
						// Spell/ForceSpell carry the spell in int0 (type*1000+id) or resref0,
						// not string0 - prefetch so resolveSpellName existence check passes.
						if (
							symbol &&
							(symbol.startsWith("forcespell") ||
								symbol.startsWith("spell") ||
								symbol === "reallyforcespell")
						) {
							const int0 = action.int0Parameter >>> 0;
							const res =
								action.resref0Parameter ||
								(Math.trunc(int0 / 1000) <= 4 ? resolveSpellNameFromNumber(int0) : "");
							if (res)
								dependencies.push(
									prefetchParsed(res, "spl", objParser(parseSpl)).catch(() => null),
								);
						}
						if (!action.string0Parameter) continue;
						if (symbol === "startcutscene" || symbol === "startcutsceneex")
							dependencies.push(prepareScript(action.string0Parameter));
						else if (
							symbol?.startsWith("createcreature") &&
							!symbol.includes("copy") &&
							!symbol.includes("location")
						)
							dependencies.push(prefetchCreature(action.string0Parameter));
						else if (symbol?.startsWith("createvisualeffect"))
							dependencies.push(prefetchVvcEffect(action.string0Parameter));
						// gamedata->LoadTable(parameters->resref0Parameter) is synchronous in
						// TakeItemList/TakeItemListParty/TakeItemListPartyNum (Actions.cpp:4798,4811,4828)
						// and SetToken2DA (Actions.cpp:7667) — e.g. AR0602's IMPORT01–03 tables.
						else if (SCRIPT_TABLE_ACTIONS.has(symbol))
							dependencies.push(prefetchTable(action.string0Parameter).catch(() => null));
					}
			await Promise.all(dependencies);
		};
		await prepareScript(ref);
	}

	async function prefetchArea(ref) {
		const key = upper(ref);
		if (areas.has(key)) return areas.get(key);
		let record = null;
		try {
			const bytes = await scheduler.getBytes(key, extToType("are"));
			if (bytes) {
				const header = parseAre({ name: key, bytes });
				const entities = parseAreEntities(bytes, header);
				// Pre-fetch every ARE-placed actor's CRE (+ its scripts) so importArea
				// stays sync; the area's own script runs from slot 7 (AREImporter.cpp:1507).
				await Promise.all([
					prefetchBcs(header.scriptName),
					...(entities.containers ?? []).map((e) => prefetchBcs(e.script)),
					...(entities.infoPoints ?? []).flatMap((e) => [
						prefetchBcs(e.script),
						prefetchDlg(e.dialog),
					]),
					...(entities.doors ?? []).flatMap((e) => [prefetchBcs(e.script), prefetchDlg(e.dialog)]),
					...(entities.items ?? []).map((e) =>
						prefetchParsed(e.resref, "itm", objParser(parseItm)),
					),
					...(entities.actors ?? []).flatMap((e) => [
						e.embedded
							? (async () => {
									// AREImporter::GetActor:1107–1111: an unreadable embedded CRE (e.g. OH8100's
									// "Lounge Guard 1": offset set, size 0) logs an error and skips that actor;
									// it must not fail the whole area.
									try {
										e.embeddedCreature = await prefetchCreatureDependencies(
											parseCre({ name: `${key}:${e.name}`, bytes: actorCreBytes(bytes, e) }),
										);
									} catch (err) {
										e.embeddedCreature = null;
										logger.error(
											"AREImporter",
											"Couldn't read actor: {}! ({})",
											e.creResRef,
											err?.message ?? err,
										);
									}
								})()
							: e.creResRef
								? prefetchCreature(e.creResRef)
								: null,
						prefetchScriptList(Object.values(e.scripts ?? {})),
						prefetchDlg(e.dialog),
					]),
				]);

				await Promise.all([
					prefetchScriptDependencies(header.scriptName),
					...(entities.infoPoints ?? []).map((e) => prefetchScriptDependencies(e.script)),
				]);
				record = { name: key, header, entities };
				logger.message(
					"Boot",
					"area {} parsed: {} actors, {} doors, {} containers, {} regions, {} spawn points; scripts prepared",
					key,
					entities.actors?.length ?? 0,
					entities.doors?.length ?? 0,
					entities.containers?.length ?? 0,
					entities.infoPoints?.length ?? 0,
					entities.spawnPoints?.length ?? 0,
				);
			}
		} catch (err) {
			logger.warning("Boot", "area {} could not be loaded: {}", key, err?.message ?? err);
		}
		areas.set(key, record);
		return record;
	}

	async function prefetchIds(ref) {
		const key = upper(ref);
		if (ids.has(key)) return ids.get(key);
		let entry = null;
		try {
			const text = await scheduler.getText(key, typeIds);
			if (text) entry = parseIds(text, key);
		} catch (err) {
			logger.warning("Boot", "IDS {} could not be loaded: {}", key, err?.message ?? err);
		}
		ids.set(key, entry);
		return entry;
	}

	async function prefetchPro(ref) {
		const key = upper(ref);
		if (pros.has(key)) return pros.get(key);
		let entry = null;
		try {
			const bytes = await scheduler.getBytes(key, typePro);
			if (bytes) entry = { bytes, name: key };
		} catch (err) {
			logger.warning("Boot", "PRO {} could not be loaded: {}", key, err?.message ?? err);
		}
		pros.set(key, entry);
		return entry;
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
		prefetchCreature,
		prefetchCreatureDependencies,
		peekCreature: (ref) => parsed.get(`cre:${upper(ref)}`) ?? null,
		prefetchIds,
		peekIds: (ref) => ids.get(upper(ref)) ?? null,
		prefetchPro,
		peekPro: (ref) => pros.get(upper(ref)) ?? null,
		prefetchBcs,
		prefetchScriptDependencies,
		peekBcs: (ref) => bcs.get(upper(ref)) ?? null,
		prefetchVvc,
		peekVvc: (ref) => vvcs.get(upper(ref)) ?? null,
		prefetchBamFactory,
		peekBamFactory: (ref) => bamFactories.get(upper(ref)) ?? null,
		prefetchDlg,
		peekDlg: (ref) => dlgs.get(upper(ref)) ?? null,
		/** Pre-fetch many tables at once (boot critical path). */
		async prefetchTables(refs) {
			return Promise.all(refs.map((r) => prefetchTable(r)));
		},
		async prefetchIdsMany(refs) {
			return Promise.all(refs.map((r) => prefetchIds(r)));
		},
		async prefetchPros(refs) {
			return Promise.all(refs.map((r) => prefetchPro(r)));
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
	const warnedTables = new Set();
	const logger = opts.logger ?? mainLogger;
	return {
		// Engine subsystems expect the engine Table wrapper (getRowCount/queryFieldUnsigned/
		// findTableValue…), not the raw core Table2da — e.g. Game's SlotTable slot config.
		loadTable: (ref, silent = false) => {
			const key = upper(ref);
			if (wrapped.has(key)) return wrapped.get(key);
			let t = cache.peekTable(key);
			// GemRB mounts unhardcoded/<game> as the lowest-priority source
			// (Interface.cpp:328–401); the demo lacks clastext, so the vendored
			// GemRB bg2 table fills in (class IDs for InitActorTables).
			// Generalised: every missing table falls back to GemRB's vendored unhardcoded/<game> then
			// unhardcoded/shared (lowest-priority sources, Interface.cpp:328–401) — e.g. clastext, vcdetail.
			if (!t) {
				const text =
					UNHARDCODED_BG2[`${key.toLowerCase()}.2da`] ??
					UNHARDCODED_SHARED[`${key.toLowerCase()}.2da`];
				if (typeof text === "string") t = parse2da(text, key);
			}
			const w = t ? new Table(t, key) : null;
			if (!w && !silent && key && !warnedTables.has(key)) {
				warnedTables.add(key);
				// name the caller so a log line like "CHMB1.2da" can be traced without a debugger
				const caller = (new Error().stack ?? "")
					.split("\n")
					.slice(2, 6)
					.map((l) =>
						l
							.trim()
							.replace(/^at /, "")
							.replace(/\(?file:\/\/.*\/src\//, "("),
					)
					.join(" <- ");
				logger.warning("2DA", "missing stats table {}.2da (requested by {})", key, caller);
			}
			wrapped.set(key, w);
			return w;
		},
		loadItem: (ref) => importItem(cache.peekItem(ref)),
		loadSpell: (ref) => importSpell(cache.peekSpell(ref), opts.actorServices?.gameData ?? null),
		loadStore: (ref) => cache.peekStore(ref),
		loadEffect: (ref) => cache.peekEffect(ref),
		loadCreature: (ref) => {
			const parsed = cache.peekCreature(ref);
			return parsed ? importCreature(parsed, opts.actorServices ?? {}) : null;
		},
		getScriptedAnimation: (effect, doublehint) =>
			opts.actorServices?.getScriptedAnimation?.(effect, doublehint) ?? null,
		hasFeature: opts.hasFeature ?? (() => false),
		getDictionaryValue: opts.getDictionaryValue ?? ((_name, def) => def),
		getReputation: opts.getReputation ?? (() => 0),
		getMaximumAbility: opts.getMaximumAbility ?? (() => 25),
		useAsLibrary: opts.useAsLibrary ?? false,
	};
}

/** Tables the boot path reads before anything else (best-effort; missing ones cache null). */
/** Script actions whose resref operand names a 2DA read synchronously (Actions.cpp:4798,4811,4828,7667). */
export const SCRIPT_TABLE_ACTIONS = new Set([
	"takeitemlist",
	"takeitemlistparty",
	"takeitemlistpartynum",
	"settoken2da",
]);

export const BOOT_TABLES = [
	"strings",
	"pdialog",
	"randcolr",
	"itemuse",
	"mastarea",
	"racetext", // GUICommon.GetRaceRowName (vendored GemRB table)
	"dualclas", // GUICommon.CanDualClass
	"abdcscrq",
	"abdcdsrq",
	"alignmnt",
	"aligns",
	"racedata",
	"xplevel", // LUCommon.GetNextLevelExp
	"repmodst", // barter reputation modifier (GUISTORE.py:208)
	"months", // Calendar.cpp:14–30
	"formatio", // GameControl.cpp:50–73 formation offsets
	"npclevel", // Game.cpp:99–115 NPC starting levels (CheckForReplacementActor)
	"startare",
	"start",
	"startpos",
	"classes",
	"clastext",
	"clskills",
	"kitlist", // Actor.cpp:2113 kit usability/clab/name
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

/** Combat/scripting tables the boot path reads on top of BOOT_TABLES (best-effort). */
export const COMBAT_TABLES = [
	"gametime", // TimeStruct (Interface.cpp:895–914)
	"miscrule", // GetMiscRule (ATTACK_ROLL_DICE_SIDES, ITEM_CASTERLEVEL…)
	"wspatck", // GetWeaponStyleAPRBonus (GameData.cpp:579–617)
	"clswpbon", // GetStyleExtraAPR GETS_PROF_APR (Actor.cpp:3011)
	"areapro", // ProjectileServer explosion resources
	"script", // object IDS layout (InitializeObjectIDS)
	"intoxmod", // RefreshPCStats intoxication
	"intoxcon",
	"hpwarrior", // GetHpAdjustment warrior CON table (statConHpWarrior)
	"sneakatt", // ModifyWeaponDamage sneak dice
	"crippstr",
	"racethac", // GetRacialTHAC0Bonus
	"reputati",
	"fistweap", // GetFist (GameData.cpp:1094) — the innate fist weapon ladder
	"defsound", // GameData::defaultSounds (Interface.cpp:543): DS_* index → WAV resref
];

/** Chargen tables (CharGenEnd.py / LUCommon.py laws; best-effort). The per-class
 * save/HP/CLAB tables are fetched dynamically from classes/hpclass/clskills. */
export const CHARGEN_TABLES = [
	"lore", // SetupLore RATE
	"hpclass", // SetupHP class → table
	"hpconbon", // CON bonus + MIN_ROLL (Interface.cpp:3996)
	"strtgold", // starting gold
	"racedata", // racial save bonuses
	"xpcap", // InitActorTables XP caps
	"clastext", // class IDs (vendored fallback when the install lacks it)
];

/** IDS symbol tables for the script runtime + projectile server (BG2 names). */
export const SCRIPT_IDS = [
	"action",
	"trigger",
	"object",
	"boolean", // True()/False() dialog/script conditions (0 FALSE, 1 TRUE)
	"gemact",
	"gemtrig",
	"instant", // BG2 has no scrinst/dlginst — the instant.ids fallback path
	"chase",
	"svtriobj",
	"projectl",
	"gemprjtl",
	"effects",
	"ea",
	"general",
	"race",
	"class",
	"specific",
	"gender",
	"alignmen",
	"kit",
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
	getMilliseconds = () => Date.now(),
}) {
	const { scheduler, key } = await createGameSources(filesystem, config, {
		compression,
		logger,
	});
	logger.message(
		"Boot",
		"game sources opened: {} resources keyed (chitin.key)",
		key.resourceCount ?? 0,
	);
	const cache = createResourceCache(scheduler, { logger, compression });
	await cache.prefetchTables(BOOT_TABLES);
	await cache.prefetchTables(COMBAT_TABLES);
	await cache.prefetchTables(CHARGEN_TABLES);
	await cache.prefetchIdsMany(SCRIPT_IDS);
	// Script parameters name their symbol table after the `*` (e.g. `Wait(I:Time*GTimes)`,
	// `Face(I:Dir*Dir)`); GemRB opens those IDS lazily (ParseText.cpp GetIdsValue), our compile
	// path is synchronous, so load every table the action/trigger signatures reference.
	{
		const referenced = new Set();
		for (const table of ["ACTION", "TRIGGER", "OBJECT"]) {
			const text = await scheduler.getText(table, extToType("ids")).catch(() => null);
			for (const m of text?.matchAll(/\*([A-Za-z][A-Za-z0-9_]*)/g) ?? [])
				referenced.add(m[1].toUpperCase());
		}
		await cache.prefetchIdsMany(
			[...referenced].filter((n) => !SCRIPT_IDS.includes(n.toLowerCase())),
		);
	}
	await cache.prefetchAvatarTables();
	logger.message(
		"Boot",
		"boot tables loaded: {} boot / {} combat / {} chargen 2DA + {} IDS",
		BOOT_TABLES.length,
		COMBAT_TABLES.length,
		CHARGEN_TABLES.length,
		SCRIPT_IDS.length,
	);
	// SetupFist (Actor.cpp:10098) gives every actor the FIST innate weapon.
	await cache.prefetchItem("FIST");
	// the protagonist dialog tree (party-member talks; GAM/char-gen supply it later)
	await cache.prefetchDlg("PLAYER1");
	// the PC template (CharGen.py:20 CreatePlayer("charbase")) — THAC0 20 / saves 20
	await cache.prefetchCreature("CHARBASE");
	// the starting kit (demo-verified resrefs; createPartyMember equips them)
	await Promise.all(["SW1H01", "LEAT01", "POTN08", "SCRL03"].map((r) => cache.prefetchItem(r)));
	// the demo party's starting spells (mage offense/defense, cleric party/heal)
	await Promise.all(
		["SPWI112", "SPWI114", "SPPR101", "SPPR103"].map((r) => cache.prefetchSpell(r)),
	);
	// the spell-slot tables the chargen slot setup reads
	await cache.prefetchTables(["mxsplwiz", "mxsplprs", "splspec"]);
	// per-class save/HP/CLAB tables referenced by classes/hpclass/clskills
	{
		const wrapped = (ref) => {
			const t = cache.peekTable(ref);
			return t ? new Table(t, ref) : null;
		};
		const refs = new Set();
		const classes = wrapped("classes");
		const clskills = wrapped("clskills");
		const hpclass = wrapped("hpclass");
		for (let i = 0; i < (classes?.getRowCount() ?? 0); i++) {
			const name = classes.getRowName(i);
			const save = classes.queryField(name, "SAVE");
			if (save && save !== "*") refs.add(save);
			const ab = clskills?.queryField(name, "ABILITIES");
			if (ab && ab !== "*") refs.add(ab);
			const hp = hpclass?.queryField(name, "TABLE");
			if (hp && hp !== "*") refs.add(hp);
		}
		await cache.prefetchTables([...refs]);
	}

	// BG2 feature default: REVERSE_TOHIT=1 (gemrb.ini:146, Actor.cpp:122/1673 —
	// "for every game except IWD2 we need to reverse TOHIT"). Hosts may inject a
	// fuller gemrb.ini feature set; the combat-critical flag defaults on.
	// BG2 gemrb.ini defaults: ReverseToHit=1 (:146), StartActive=1 (:155) —
	// actors spawn IF.ACTIVE|IF.VISIBLE (Scriptable.cpp:273/318).
	const hf =
		hasFeature ?? ((flag) => flag === GFFlags.REVERSE_TOHIT || flag === GFFlags.START_ACTIVE);
	Spellbook.initializeSpellbook(hf); // static book-type init (Spellbook.cpp:42–55)

	// --- game clock (Interface.cpp:895–914 ReadGameTimeTable) ---
	const timeStruct = new TimeStruct();
	const gametime = cache.peekTable("gametime");
	if (gametime) {
		const gt = new Table(gametime, "gametime");
		timeStruct.readGameTimeTable((row, col) => gt.queryFieldUnsigned(row, col));
	} else {
		Object.assign(timeStruct, bg2TimeStruct());
	}

	// --- TLK string cache: async dialog.tlk reads bridged to the sync getString seam ---
	const { prefetchString, getString, getSoundRef } = createTlkStringCache(filesystem, { logger });
	// HCStrings → TLK strref mapping (DisplayMessage::StrRefs, strings.2da; DisplayMessage.cpp:112–118).
	// HCStrings enum values are indices into this table, NOT direct TLK strrefs. strRefs is loaded
	// once gameData exists; until then hcString falls back to the raw index.
	const strRefs = new StrRefs();
	const hcString = (idx, speaker = null) =>
		getString(strRefs.loadedTable ? strRefs.get(idx, speaker) : idx);

	/** HCStrings index → text, fetching the TLK entry first (UI feedback for refusals). */
	const getHCStringAsync = async (idx) => {
		const ref = strRefs.loadedTable ? strRefs.get(idx, null) : idx;
		await prefetchString(ref).catch(() => "");
		return hcString(idx);
	};

	// --- feedback seams (DisplayMessage) — the host subscribes via eng.onDisplayString ---
	const feedback = { onString: null };
	const diagnostics = { onEvent: null };
	const emitDebugEvent = (event) => diagnostics.onEvent?.(event);
	const emitString = (text, actor, presentation) => {
		if (text) feedback.onString?.(text, actor, presentation);
	};
	let scriptTextQueue = Promise.resolve();
	// Actions.cpp:1656–1671/1750–1788 pass (target, strref, flags), not
	// (text, actor). Resolve TLK asynchronously in dispatch order and carry
	// DS_HEAD to the host so scripted speech can be anchored to its speaker.
	const displayScriptString = (target, strref, flags = 0) => {
		if (typeof target === "number" && strref === undefined) {
			emitString(`Experience: ${target}`, null);
			return;
		}
		if (!Number.isInteger(strref) || strref < 0 || strref === 0xffffffff) return;
		scriptTextQueue = scriptTextQueue.then(async () => {
			const text = await prefetchString(strref);
			emitString(text || `#${strref}`, target, {
				overhead: Boolean(flags & DSF.HEAD),
				area: Boolean(flags & DSF.AREA),
				noName: Boolean(flags & DSF.NONAME),
			});
		});
	};

	// --- effect opcode registry (Globals::Init + EffectQueue.cpp:34–136) ---
	// Registration happens after the Game exists: buildFxOpcodes spreads ctx into
	// each handler closure, so ctx.game must already be the live Game.
	const registry = new OpcodeRegistry();
	const gameRef = { game: null }; // filled below; service closures read it lazily
	let worldMapArray = null; // WMP array loaded with the campaign (Interface::LoadGame)
	const fxctx = {
		hasFeature: hf,
		roll, // core->Roll(dice,sides,add) — NOT uniform RAND
		resolveEffect: (ref) => registry.resolveEffect(ref),
		game: null, // assigned once the Game is constructed
		gameData: null,
		time: timeStruct,
		getCasterObject: (fx) => gameRef.game?.getActorByGlobalID(fx.CasterID) ?? null,
		// FXOpcodes.cpp:1395–1400 — the gemrb hitter extension (Parameter3)
		addHitterTrigger: (target, caster) => {
			if (caster?.Type === 0 /* ST_ACTOR */) {
				target.addTrigger?.(new TriggerEntry(0x20 /* TRIGGER.hitby */, caster.getGlobalID()));
				target.objects.LastHitter = caster.getGlobalID();
			}
		},
	};

	// EffectQueue dispatch services shared by every actor/projectile queue.
	const fxServices = {
		resolveEffect: (ref) => registry.resolveEffect(ref),
		getOpcodeDesc: (op) => registry.getOpcodeDesc(op),
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
		getGameTime: () => gameRef.game?.gameTime ?? 0,
		defaultTicksPerSec: timeStruct.defaultTicksPerSec,
		roll, // dice semantics (checkLevel DICED, RandomValue, MR rolls)
		hasFeature: hf,
		getCasterObject: (fx) => gameRef.game?.getActorByGlobalID(fx.CasterID) ?? null,
		getActors: (party) => {
			const map = gameRef.game?.getCurrentArea();
			if (!map) return [];
			return party ? map.actors : map.actors.filter((a) => !a.InParty);
		},
		getParty: () => gameRef.game?.pcs ?? [],
		attackedBy: (target, attacker) => target.attackedBy?.(attacker),
		displayString: (strref, target) => emitString(getString(strref), target),
		getSpell: (ref) => gameData.getSpell(ref, true),
		gameData: null, // filled below
	};

	// Interface.cpp:3691–3719 ApplyEffectQueue — immunity check, bounce redirect,
	// then AddAllEffects at the effect's own coordinates (-1,-1 sentinel).
	const applyEffectQueueCore = (queue, actor, caster, p = { x: -1, y: -1 }) => {
		let res = queue.checkImmunity(actor);
		if (res) {
			let target = actor;
			if (res === -1 && caster) {
				if (caster.Type !== 0 /* ST_ACTOR */) return 0; // bounced at a nonliving caster
				target = caster;
			}
			queue.setOwner(caster);
			if (queue.addAllEffects(target, p) === FX_RESULT.NOT_APPLIED) res = 0;
		}
		return res;
	};

	// Sound seam: resolve the WAV/ACM resource and hand bytes to the platform audio
	// service (fire-and-forget; the contract returns a handle synchronously).
	const playSoundRes = (ref) => {
		if (!audio?.playSound || !ref) return 0;
		scheduler
			.getBytes(upper(ref), extToType("wav"))
			.then((b) => {
				if (b) audio.playSound(b);
			})
			.catch(() => {});
		return 0;
	};

	// PlayDefaultSound(index) (Audio.cpp): defsound.2da column 0 at row `index`; '*' = none.
	const playDefaultSoundIdx = (index) => {
		const ref = cache.peekTable("DEFSOUND")?.queryField(index, 0);
		if (ref && ref !== "*") playSoundRes(ref);
	};

	// DisplayStringCoreVC (GSUtils.cpp:434–466): a verbal constant is the actor's strref when it has one,
	// else the soundset WAV. Text goes through the string seam; the WAV through the audio seam. (TLK
	// entries' attached sound is not exposed by the string cache — a documented gap.)
	const displayStringCoreVC = (sender, vc, flags = 0) => {
		if (!sender || sender.Type !== 0 /* ST_ACTOR */ || !sender.getCurrentArea?.()) return;
		const strref = sender.getVerbalConstant?.(vc) ?? -1;
		if (
			strref === -1 ||
			strref === 0xffffffff ||
			sender.getStat?.(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE
		) {
			const soundRef = { ref: "" };
			sender.getVerbalConstantSound?.(soundRef, vc, flags & 32 /* DS_RESOLVED (actor namespace) */);
			if (soundRef.ref) playSoundRes(soundRef.ref);
			return;
		}
		displayScriptString(sender, strref, flags & 2 ? DSF.HEAD : 0);
	};

	// Speech duration from the ACM/WAV header (no full decode) — GSUtils.cpp:524–557
	// sets the speaker's wait to the audio length so voiced lines pause for the voice,
	// not a full round. Returns milliseconds (0 when undeterminable).
	const soundDurationMs = (bytes) => {
		try {
			const r = new MemoryStream("sfx", bytes);
			const sig4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
			if (sig4 === "WAVC") r.seek(28, GEM_STREAM_START);
			else r.seek(0, GEM_STREAM_START);
			const marker = r.readDword();
			if (marker === 0x01032897) {
				// ACM: sampleCount / channels / sampleRate
				const sampleCount = r.readDword();
				r.readWord(); // channels
				const sampleRate = r.readWord();
				return sampleRate ? Math.round((sampleCount / sampleRate) * 1000) : 0;
			}
			// WAV (RIFF): sampleRate at byte 24, data chunk size for the byte count.
			if (sig4 === "RIFF") {
				const rate = bytes[24] | (bytes[25] << 8) | (bytes[26] << 16) | (bytes[27] << 24);
				const channels = bytes[22] | (bytes[23] << 8);
				const bits = bytes[34] | (bytes[35] << 8);
				let dataSize = 0;
				for (let i = 12; i + 8 <= bytes.length; ) {
					const id = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
					const sz =
						bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24);
					if (id === "data") {
						dataSize = sz;
						break;
					}
					i += 8 + sz + (sz & 1);
				}
				const byteRate = rate * channels * (bits / 8);
				return byteRate ? Math.round((dataSize / byteRate) * 1000) : 0;
			}
		} catch {
			/* undeterminable */
		}
		return 0;
	};

	// DisplayStringCore speech limb (GSUtils.cpp:513–557): resolve the TLK sound, play
	// it, and set the speaker's wait (DS_WAIT) + talking animation (DS_CIRCLE) from the
	// audio length. Async — the wait lands a tick later; DisplayStringWait re-reads it.
	const resolveSpeech = async (target, strref, flags) => {
		await prefetchString(strref).catch(() => {});
		const soundRef = getSoundRef(strref);
		if (!soundRef || upper(soundRef) === "NONE") return;
		const bytes = await scheduler.getBytes(upper(soundRef), extToType("wav")).catch(() => null);
		if (!bytes) return;
		const ms = soundDurationMs(bytes);
		if (ms > 0 && target?.setWait) {
			const ticks = Math.round((timeStruct.defaultTicksPerSec * ms) / 1000);
			if (flags & DSF.WAIT) target.setWait(ticks);
			if (flags & DSF.CIRCLE) target.setAnimatedTalking?.(ms);
		}
		if (!(flags & DSF.SILENT)) audio?.playSound?.(bytes);
	};
	// --- projectile services (clock/spell/audio/raster seams; rule 5) ---
	const projectileServices = {
		...fxServices,
		time: timeStruct,
		getMilliseconds,
		getGame: () => gameRef.game,
		getGameTime: () => gameRef.game?.gameTime ?? 0,
		// SecondaryTarget spawns child projectiles by index (Projectile.cpp:1246)
		getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
		applySpell: (ref, target, owner, level) => {
			// Interface.cpp:3648–3660 ApplySpell. The engine Spell importer is a later
			// wiring step (loadSpell currently returns the parsed SPL); guard until then.
			const spell = gameData.getSpell(ref, true);
			if (!spell?.getEffectBlock) return;
			const header = spell.getHeaderIndexFromLevel?.(level) ?? 0;
			// Spell.getEffectBlock needs a real queue factory (its default is a bare array without
			// checkImmunity → ApplySpell/ApplySpellRES crashed on every call) and the apply seam.
			const block = spell.getEffectBlock(owner, target.Pos, header, level, 0, {
				...fxServices,
				makeQueue: () => new EffectQueue(fxServices),
				applyEffectQueue: (queue, actor, self) => {
					queue.setOwner(self);
					queue.addAllEffects(actor, actor?.Pos);
				},
			});
			// ApplyEffectQueue(&block, actor, caster, actor->Pos): immunity/bounce gauntlet
			applyEffectQueueCore(block, target, owner, target.Pos);
		},
		applyEffectQueue: (queue, target, owner) =>
			applyEffectQueueCore(queue, target, owner, target.Pos),
		setScreenShake: (vec, count) => timer.setScreenShake(vec, count),
		displayStringName: (strref, actor) => emitString(getString(strref), actor),
		// raster/audio limbs are no-op seams for now (movies/sounds skipped, owner)
		createAnimations: () => [],
		getPalette: () => null,
		getPalette32: () => null,
		createLight: () => null,
		playSound: (ref) => playSoundRes(ref),
		playAreaSound: () => null,
		// explosion spread/fragment children + center VVC (Projectile.cpp:1560,1491)
		createDefaultProjectile: (idx) => projectileServer.createDefaultProjectile(idx),
		getScriptedAnimation: (ref, dh) => gameData.getScriptedAnimation(ref, dh),
		randomFlip: () => roll(1, 2, 0) === 1,
	};

	// --- ProjectileServer (ProjectileServer.cpp ctor) over the cached IDS/PRO ---
	const idsAdapter = (t) =>
		t && {
			getSize: () => t.pairCount,
			getValueIndex: (i) => t.valueAt(i),
			getStringIndex: (i) => t.symbolAt(i),
		};
	const copyProjectile = (src) => {
		// Projectile copy ctor is = default (Projectile.h:220): the stored prototype
		// is fresh (NEW state, empty effects), so copy the .pro fields + travel data
		// and give the copy its own empty queue/state.
		const pro = new Projectile({ services: projectileServices });
		for (const key of [
			"Speed",
			"SFlags",
			"FiringSound",
			"ArrivalSound",
			"SparkColor",
			"ExtFlags",
			"StrRef",
			"ColorSpeed",
			"Shake",
			"IDSType",
			"IDSValue",
			"IDSType2",
			"IDSValue2",
			"failureSpell",
			"successSpell",
			"BAMRes1",
			"BAMRes2",
			"Seq1",
			"Seq2",
			"LightX",
			"LightY",
			"LightZ",
			"PaletteRes",
			"SmokeSpeed",
			"Aim",
			"SmokeAnimID",
		]) {
			pro[key] = src[key];
		}
		pro.RGB = src.RGB;
		pro.Gradients = [...src.Gradients];
		pro.SmokeGrad = [...src.SmokeGrad];
		pro.travelData.flags = src.travelData.flags;
		pro.travelData.VVC = src.travelData.VVC;
		pro.travelData.trailBAM = [...src.travelData.trailBAM];
		pro.travelData.trailSpeed = [...src.travelData.trailSpeed];
		if (src.Extension) {
			pro.Extension = Object.assign(new ProjectileExtension(), src.Extension);
			pro.Extension.tileCoord = { x: src.Extension.tileCoord.x, y: src.Extension.tileCoord.y };
		}
		return pro;
	};
	const projectileServer = new ProjectileServer({
		loadSymbol: (name) => idsAdapter(cache.peekIds(name)),
		// the ctor reads areapro immediately — peek the cache (gameData is built below)
		loadTable: (ref) => {
			const t = cache.peekTable(ref);
			return t ? new Table(t, ref) : null;
		},
		isAvailable: (classId) => classId === SClassID.IE_PRO_CLASS_ID,
		getResourceStream: (ref) => cache.peekPro(ref),
		makeProjectileMgr: () => new PROImporter(),
		makeProjectile: () => new Projectile({ services: projectileServices }),
		copyProjectile,
	});
	// Pre-fetch every PRO the projectile lists name (best-effort; missing ones
	// fall back to CreateDefaultProjectile exactly like upstream).
	const proRefs = new Set();
	for (const name of ["projectl", "gemprjtl"]) {
		const t = cache.peekIds(name);
		for (const { symbol } of t?.entries ?? []) {
			if (symbol && symbol !== "*") proRefs.add(symbol.toUpperCase());
		}
	}
	await cache.prefetchPros([...proRefs]);

	// Actor services for the CRE importer: SetAnimationID needs createCharAnimations
	// (Actor.cpp:347) and InitStatsOnLoad's moverate lookup needs gameData (set below).
	const actorServices = {
		onDebugEvent: emitDebugEvent,
		log: (level, message) => logger[level]?.("Actor", message),
		hasFeature: hf,
		createCharAnimations: createCharAnimationsFactory(cache.peekAvatarRows()),
		gameData: null,
		game: null, // filled below
		// Inventory.CacheWeaponInfo resolves the equipped item's resource via getItem.
		getItem: (ref) => actorServices.gameData?.getItem(ref, true),
		// Actor.CheckUsability translates class/race/kit stats to usability bits.
		resolveTableValue: (t, s, m, v) => actorServices.gameData?.resolveTableValue(t, s, m, v) ?? 0,
		// Interface.cpp:2813–2850 QuerySlot* — the slottype.2da row → slot/effects
		// mapping (Game's SlotTable); SetupFist/ReadInventory/EquipItem consult it.
		querySlot: (idx) => gameRef.game?.slotTable?.slots[idx]?.slot ?? 0,
		querySlotEffects: (idx) => gameRef.game?.slotTable?.slots[idx]?.effects ?? 0,
		// Interface.cpp:2813 QuerySlotType / QuerySlotFlags — AddSlotItem filters by slot type
		querySlotType: (idx) => gameRef.game?.slotTable?.slots[idx]?.type ?? 0,
		querySlotFlags: (idx) => gameRef.game?.slotTable?.slots[idx]?.flags ?? 0,
		// Interface.cpp:1530 — gemrb.ini resources/FistStat, BG2 default IE_CLASS.
		fistStat: IE.IE_CLASS,
		// one EffectQueue per actor, wired to the shared opcode registry
		createFxqueue: () => new EffectQueue(fxServices),
		// spellCast's effect-block factory (Scriptable.cpp:1301–1344)
		makeEffectQueue: () => new EffectQueue(fxServices),
		// Spell.getEffectBlock's queue/application seams (Spell.cpp:295–340) —
		// getProjectile passes the raw actor services, so these live here too.
		makeQueue: () => new EffectQueue(fxServices),
		applyEffectQueue: (queue, target, self) => {
			queue.setOwner(self);
			queue.addAllEffects(target, target?.Pos);
		},
		resolveEffect: (name) => fxServices.resolveEffect(name),
		// PCStats (favourite spells/weapons, quickslots) — CreateStats ensures it
		createPCStats: () => new PCStatsStruct(),
		// ResetStats cleanup (Actor.cpp:2669–2684): boni reset before effects
		// re-apply each refresh — without it ToHit/AC fx boni accumulate forever.
		resetCleanup: (actor) => {
			actor.spellbook?.clearBonus();
			actor.projectileImmunity.length = 0;
			actor.spellStates.fill(0);
			actor.AC?.ResetAll();
			actor.ToHit?.ResetAll();
			if (actor.PCStats?.States) {
				for (const st of actor.PCStats.States) {
					st.enabled = false;
					st.state = -1; // INVALID_STATE
				}
			}
		},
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
		// --- combat round / clock (core->Time) ---
		roundSize: timeStruct.round_size,
		attackRoundSize: timeStruct.attack_round_size,
		defaultTicksPerSec: timeStruct.defaultTicksPerSec,
		turnSec: timeStruct.turn_sec,
		getMilliseconds,
		// --- RefreshEffects seams (Actor.cpp:2740–2888) ---
		hasPlayerClass: (actor) => actor.hasPlayerClass(),
		refreshPCStats: (actor) => actor.refreshPCStats(),
		gameActorByGlobalID: (id) => gameRef.game?.getActorByGlobalID(id) ?? null,
		// --- PerformAttack / hit chain ---
		withinPersonalRange: (a, b, dist) => withinPersonalRange(a, b, dist),
		getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
		itemServices: {
			getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
			casterLevel: 10, // miscrule ITEM_CASTERLEVEL (read below once gameData exists)
			makeQueue: () => new EffectQueue(fxServices),
			applyEffectQueue: (queue, target, self) => {
				queue.setOwner(self);
				queue.addAllEffects(target, target.Pos);
			},
		},
		// --- feedback (DisplayMessage seams; FT_* feedback types) ---
		ftCombat: 2, // FT_COMBAT (DisplayMessage.h)
		ftToHit: 4, // FT_TOHIT
		ftStates: 8, // FT_STATES
		hasFeedback: () => true, // the harness wants all combat feedback
		getString,
		prefetchString,
		getHCString: hcString, // HCStrings index → resolved TLK text (strings.2da)
		// VVC visual effects (GameData::GetScriptedAnimation, GameData.cpp:239–257):
		// VVC resource → ScriptedAnimation.loadVVC, else a BAM animation factory.
		getScriptedAnimation: (effect, doublehint) => {
			const key = upper(effect);
			if (!key || key === "NONE") return null;
			const sca = new ScriptedAnimation({
				getFactoryResource: (ref) => cache.peekBamFactory(ref),
				game,
				getMilliseconds,
			});
			const vvcBytes = cache.peekVvc(key);
			let loaded = false;
			if (vvcBytes) {
				loaded = sca.loadVVC(new MemoryStream(key, vvcBytes));
			} else {
				const factory = cache.peekBamFactory(key);
				if (factory) {
					sca.loadAnimationFactory(factory, doublehint ? 2 : 0);
					loaded = true;
				}
			}
			if (!loaded) {
				logger.warning("VVC", "visual effect {} not loaded (VVC/BAM missing)", effect);
				return null;
			}
			sca.ResName = effect;
			return sca;
		},
		// the cast pipeline's spell lookup (Scriptable.svc default returns null)
		getSpell: (ref, silent) => gameData.getSpell(ref, silent),
		// DisplayMessage facade over the host string seam (cast feedback etc.).
		// These take HCStrings indices, resolved through StrRefs (not raw strrefs).
		displaymsg: {
			displayConstantStringName: (idx, _color, actor) => emitString(hcString(idx, actor), actor),
			displayStringName: (text, _color, actor) => emitString(text, actor),
			displayRollStringName: (idx, _color, actor) => emitString(hcString(idx, actor), actor),
		},
		hasStringReference: (idx) => hcString(idx) !== "",
		displayStringName: (text, actor, presentation) => emitString(text, actor, presentation),
		displayConstantStringName: (idx, actor) => emitString(hcString(idx, actor), actor),
		displayMsgAtLocation: (idx, _ft, actor) => emitString(hcString(idx, actor), actor),
		// verbal constants (Verbal enum, Actor.h:422–423) — sound is a no-op seam
		verbalCritHit: 65,
		verbalCritMiss: 66,
		playSound: (ref) => playSoundRes(ref),
		playDefaultSound: (index) => playDefaultSoundIdx(index),
		displayStringCoreVC: (sender, vc, flags) => displayStringCoreVC(sender, vc, flags),
		displayStringCore: (actor, strref) => displayScriptString(actor, strref, 0),
		autopause: () => {},
		// EffectRef seams the combat path resolves by name (Actor.cpp static refs);
		// the registry binds them to opcodes from effects.ids at boot.
		fxDamageRef: { name: "Damage", opcode: -1 },
		fxMeleeRef: { name: "SetMeleeEffect", opcode: -1 },
		fxRangedRef: { name: "SetRangedEffect", opcode: -1 },
		fxPuppetmarkerRef: { name: "PuppetMarker", opcode: -1 },
		fxAttacksPerRoundModifierRef: { name: "AttacksPerRoundModifier", opcode: -1 },
		fxCriticalMissRef: { name: "CriticalMissModifier", opcode: -1 },
		fxEyeSwordRef: { name: "EyeOfTheSword", opcode: -1 },
		fxCureSleepRef: { name: "Cure:Sleep", opcode: -1 },
		fxSmiteEvilRef: { name: "SmiteEvil", opcode: -1 },
		fxCleaveRef: { name: "Cleave", opcode: -1 },
		fxAnimationOverrideDataRef: { name: "AnimationOverrideData", opcode: -1 },
		// Interface.cpp:3679–3689 ApplyEffect — a one-effect queue through the
		// immunity/bounce gauntlet (Die's cure effects ride this).
		applyEffect: (fx, actor, caster) => {
			if (!fx) return 0;
			const q = new EffectQueue(fxServices);
			q.addEffect(fx);
			return applyEffectQueueCore(q, actor, caster);
		},
	};
	const gameData = new GameData(
		createGameDataServices(cache, { hasFeature: hf, actorServices, logger }),
	);
	actorServices.gameData = gameData;
	fxServices.gameData = gameData;
	// Interface::ApplySpell (Interface.cpp:3648–3660) for Actor-side callers (CLAB
	// abilities, feat/modal spells, opcode 146 …); it was never installed here.
	actorServices.applySpell = projectileServices.applySpell;
	// Load the HCStrings → TLK strref map now that gameData exists (strings.2da).
	strRefs.loadTable("strings", (name) => gameData.loadTable(name, true));
	// Prefetch the resolved HCStrings strrefs so the sync getString seam resolves the
	// combat labels (raw HCStrings indices are not TLK strrefs; strings.2da maps them).
	await Promise.all(
		Array.from({ length: HCStrings.count }, (_, i) => strRefs.get(i))
			.filter((r) => Number.isInteger(r) && r >= 0 && r !== 0xffffffff)
			.map((r) => prefetchString(r).catch(() => {})),
	);
	actorServices.itemServices.casterLevel = gameData.getMiscRule("ITEM_CASTERLEVEL") || 10;
	// StepTime (Interface.cpp:1558, gemrb.ini "resources/StepTime", BG2 default 566) — the
	// per-step time denominator DoStep uses to scale movement (Movable.cpp:499).
	gameData.setStepTime(566);

	// --- class system (InitActorTables, Actor.cpp:1977–2060) + derived-stat services ---
	const classTables = initActorTables(gameData);
	actorServices.classcount = classTables.classcount;
	// class/kit tables (Actor.cpp:1689–1761, 2113–2131) feeding GetKitIndex/ApplyKit/GetClab —
	// without them kit lookups were always row 0 and level-up CLABs were never applied
	actorServices.class2kits = classTables.class2kits;
	actorServices.id2ClassName = classTables.id2ClassName; // class id -> clastext row (host UI)
	actorServices.getIWD2KitIndex = (kit, baseclass, strict) =>
		getIWD2KitIndex(classTables.class2kits, kit, baseclass, strict);
	actorServices.getClab = (row) => getClabForKitRow(classTables.class2kits, row);
	// CLAB tables (class/kit ability progression) are tiny; load them all so ApplyClab can
	// read them synchronously. The spells they grant (GA_/AP_ cells) are fetched on demand by
	// prefetchClassAbilities (hosts call it before a level-up / kit change).
	const clabNames = new Set();
	for (const e of Object.values(classTables.class2kits))
		for (const n of [e.clab, ...e.clabs]) if (n && n !== "*") clabNames.add(n);
	await cache.prefetchTables([...clabNames]);
	/** Prefetch the spells a CLAB grants up to `level` (GA_<spell>/AP_<spell> cells). */
	const prefetchClassAbilities = async (clab, level = 99) => {
		const tab = clab && gameData.loadTable(clab, true);
		if (!tab) return [];
		const refs = new Set();
		for (let r = 0; r < tab.getRowCount(); r++)
			for (let c = 0; c < Math.min(level, tab.getColumnCount()); c++) {
				const m = /^(?:GA|AP)_(.+)$/i.exec(tab.queryField(r, c));
				if (m) refs.add(m[1].toUpperCase());
			}
		await Promise.all([...refs].map((ref) => cache.prefetchSpell(ref).catch(() => null)));
		return [...refs];
	};
	actorServices.levelStats = classTables.levelStats;
	actorServices.multiclassIDs = classTables.multiclassIDs;
	actorServices.maxLevelForHpRoll = classTables.maxLevelForHpRoll;
	actorServices.classesiwd2 = classTables.classesiwd2;
	actorServices.className2ID = classTables.className2ID;
	// GetFighterLevel et al. (Actor.h:1010–1024) = GetClassLevel(ISCLASS).
	const classLevel = (is) => (actor) => actor.getClassLevel(is);
	actorServices.getFighterLevel = classLevel(ISCLASS.FIGHTER);
	actorServices.getMageLevel = classLevel(ISCLASS.MAGE);
	actorServices.getThiefLevel = classLevel(ISCLASS.THIEF);
	actorServices.getBarbarianLevel = classLevel(ISCLASS.BARBARIAN);
	actorServices.getBardLevel = classLevel(ISCLASS.BARD);
	actorServices.getClericLevel = classLevel(ISCLASS.CLERIC);
	actorServices.getDruidLevel = classLevel(ISCLASS.DRUID);
	actorServices.getMonkLevel = classLevel(ISCLASS.MONK);
	actorServices.getPaladinLevel = classLevel(ISCLASS.PALADIN);
	actorServices.getRangerLevel = classLevel(ISCLASS.RANGER);
	actorServices.getSorcererLevel = classLevel(ISCLASS.SORCERER);
	actorServices.getShamanLevel = classLevel(ISCLASS.SHAMAN);
	// GetHpAdjustment's CON bonus (Interface.cpp:3996, hpconbon columns).
	actorServices.getConstitutionBonus = (column, value) =>
		getConstitutionBonus(gameData, column, value);
	actorServices.statConHpNormal = STAT_CON_HP_NORMAL;
	actorServices.statConHpWarrior = STAT_CON_HP_WARRIOR;

	// Thieving-skill bonus tables (Actor.cpp:2192–2235): rows become
	// [lookupValue, col0, col1, ...] for GetSkillBonus. skilldex rows are named by
	// DEX value; skillrac rows by race name (resolved via race.ids). Absent on the
	// demo disc → empty arrays → GetSkillBonus returns 0 there (faithful).
	const loadSkillTable = (ref, nameToValue) => {
		const tm = gameData.loadTable(ref, true);
		if (!tm) return [];
		const cols = tm.getColumnCount();
		const rows = [];
		for (let i = 0; i < tm.getRowCount(); i++) {
			const row = [nameToValue(tm.getRowName(i))];
			for (let j = 0; j < cols; j++) row.push(tm.queryFieldSigned(i, j));
			rows.push(row);
		}
		return rows;
	};
	actorServices.skilldex = loadSkillTable("skilldex", (n) => Number.parseInt(n, 10) || 0);
	const raceIds = cache.peekIds("race");
	actorServices.skillrac = loadSkillTable(
		"skillrac",
		(n) => raceIds?.symbolToValue?.get(String(n).toUpperCase()) ?? 0,
	);

	// --- GameControl stub: the viewport/dialog state the engine consults. The host
	// owns the camera: moveViewportTo is an assignable seam (default no-op) the host
	// wires to its centerOn. The viewport defaults to "everything" (the interim host
	// renders the whole visible area with no fog culling); the host may swap in its
	// real camera region. Dialogue flags are real storage (DialogHandler drives them). ---
	let dialogueFlags = 0;
	// GameControl.h state slice the engine consults (screenFlags, scale, target mode…)
	// is owned by the ported GameControl; this host object adds the viewport, dialog
	// and ChangeMap seams around it and delegates the rest (so script actions that
	// call runtime.gameControl.* — LockScroll, Formation, ZoomLock… — are live).
	const formationTable = () => gameData.loadTable("formatio", true);
	const FORMATION_SIZE = 10; // GameControl.cpp:41
	const formationsCache = [];
	/** Formations::GetFormation (GameControl.cpp:50–73): clamp to the last row. */
	const getFormation = (formation) => {
		if (!formationsCache.length) {
			const tab = formationTable();
			const zero = () => Array.from({ length: FORMATION_SIZE }, () => new Point(0, 0));
			if (!tab)
				formationsCache.push(zero()); // fallback
			else
				for (let i = 0; i < tab.getRowCount(); i++) {
					const row = zero();
					for (let j = 0; j < FORMATION_SIZE; j++)
						row[j] = new Point(tab.queryFieldSigned(i, j * 2), tab.queryFieldSigned(i, j * 2 + 1));
					formationsCache.push(row);
				}
		}
		return formationsCache[Math.min(formation, formationsCache.length - 1)];
	};
	const coreGameControl = new GameControl(new Region(), {
		get game() {
			return gameRef.game;
		},
		getFormation,
		getCurrentArea: () => gameRef.game?.getCurrentArea() ?? null,
	});
	coreGameControl.screenFlags = 1 << 0; // ScreenFlags::CenterOnActor (GameControl.h)
	const hasScreenFlag = (flag) => Boolean(coreGameControl.getScreenFlags() & (1 << flag));
	let cutSceneRunner = null; // Interface::CutSceneRunner (Interface.h:348)
	let containerAccess = null;
	const containerEvents = { onOpen: null };
	const setCurrentContainer = (actor, container, open = false) => {
		containerAccess = { actor, container, open };
		if (open) containerEvents.onOpen?.(actor, container);
	};
	const getCurrentContainer = (actor) => {
		if (containerAccess?.actor !== actor) return null;
		const { container } = containerAccess;
		const area = gameRef.game?.getCurrentArea();
		return area &&
			actor.getCurrentArea() === area &&
			!(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) &&
			!(container.Flags & CONT_DISABLED) &&
			area.tileMap?.getContainers().includes(container)
			? container
			: null;
	};
	let dialogHandler = null; // assigned after the script runtime exists
	const unavailableAreas = new Set(); // changeMap cache-miss dedup (async deviation)
	const viewportEvents = { onMove: null }; // host camera follows the script viewport
	const gameControl = {
		inDialog: () => Boolean(dialogueFlags & DF_IN_DIALOG),
		getDialogueFlags: () => dialogueFlags,
		setDialogueFlags: (flags, op) => {
			switch (op) {
				case BitOp.AND:
					dialogueFlags &= flags;
					break;
				case BitOp.OR:
					dialogueFlags |= flags;
					break;
				case BitOp.XOR:
					dialogueFlags ^= flags;
					break;
				case BitOp.NAND:
					dialogueFlags &= ~flags;
					break;
				default:
					dialogueFlags = flags;
			}
		},
		hasDialogParticipant: (entity) => dialogHandler?.inDialog(entity) ?? false,
		// ScreenFlags::Cutscene only (GameControl.cpp:2699–2703; Scriptable.cpp:282)
		inCutscene: () => hasScreenFlag(ScreenFlags.Cutscene),
		// Interface::InCutSceneMode(checkDialog = true) (Interface.cpp:2452–2463):
		// flag OR in-dialog; what every `core->InCutSceneMode()` caller sees.
		inCutSceneMode: (checkDialog = true) =>
			hasScreenFlag(ScreenFlags.Cutscene) || (checkDialog && Boolean(dialogueFlags & DF_IN_DIALOG)),
		// Interface::GetCutSceneRunner / SetCutSceneRunner (Interface.h:451–453)
		getCutSceneRunner: () => cutSceneRunner,
		setCutSceneRunner: (actor) => {
			cutSceneRunner = actor ?? null;
		},
		// Interface::SetCutSceneMode (Interface.cpp:2435–2449): the runner is only
		// cleared on exit (the GUI-visibility/CloseTopWindow half is host-owned).
		setCutSceneMode: (mode) => {
			coreGameControl.setCutSceneMode(Boolean(mode)); // GameControl.cpp:2695–2707
			if (!mode) cutSceneRunner = null;
		},
		viewport: () => gcViewport,
		// GlobalTimer.doStep drives these to pan/shake the camera. Update the engine
		// viewport and let the host camera follow (GameControl.cpp:1727–1795).
		moveViewportTo: (p, center) => {
			const pp = new Point(p.x, p.y);
			if (center) {
				pp.x -= Math.floor(gcViewport.w / 2);
				pp.y -= Math.floor(gcViewport.h / 2);
			}
			gcViewport.origin.x = pp.x;
			gcViewport.origin.y = pp.y;
			viewportEvents.onMove?.(gcViewport.origin);
			return true;
		},
		moveViewportUnlockedTo: (p, center) => {
			const pp = new Point(p.x, p.y);
			if (center) {
				pp.x -= Math.floor(gcViewport.w / 2);
				pp.y -= Math.floor(gcViewport.h / 2);
			}
			gcViewport.origin.x = pp.x;
			gcViewport.origin.y = pp.y;
			viewportEvents.onMove?.(gcViewport.origin);
			return true;
		},
		/** MoveBetweenAreasCore sets ScreenFlags::CenterOnActor (GSUtils.cpp:1413). */
		requestCenterOnActor() {
			coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.OR);
		},
		// --- delegates to the ported GameControl (script-action surface) ---
		getScreenFlags: () => coreGameControl.getScreenFlags(),
		setScreenFlags: (flag, op) => coreGameControl.setScreenFlags(flag, op),
		getViewport: () => gcViewport,
		getScalePercent: () => coreGameControl.getScalePercent(),
		setScalePercent: (level, force) => coreGameControl.setScalePercent(level, force),
		getFormationOffset: (formation, pos) => coreGameControl.getFormationOffset(formation, pos),
		selectActor: (whom, type) => coreGameControl.selectActor(whom, type),
		resetTargetMode: () => coreGameControl.resetTargetMode(),
		shouldRun: (actor) => coreGameControl.shouldRun(actor),
		onMouseDown: (me, mod) => coreGameControl.onMouseDown(me, mod),
		onMouseUp: (me, mod) => coreGameControl.onMouseUp(me, mod),
		get dialogHandler() {
			return dialogHandler;
		},
		get debugFlags() {
			return coreGameControl.debugFlags;
		},
		set debugFlags(v) {
			coreGameControl.debugFlags = v;
		},
		/**
		 * ChangeMap (GameControl.cpp:2726–2764). Swap the displayed map to the
		 * actor's area when it differs from Game.currentArea (or forced): end any
		 * dialog, enter the destination through Game.getMap(change=true), then
		 * center the viewport on the actor unless a cutscene owns it. Called once
		 * per tick from the game loop (Interface.cpp:1903–1906) before UpdateScripts.
		 * Async deviation: GemRB loads the destination synchronously inside GetMap;
		 * here a cache miss returns null, so surface travel-unavailable once per
		 * destination and retry next tick (the host prefetches on that event).
		 */
		changeMap(pc, forced = false) {
			const g = gameRef.game;
			if (!g) return false;
			if (forced || (pc && resref(pc.AreaName) !== resref(g.currentArea))) {
				// SetDisabled(true)/ClearMouseState() — the host swaps its view
				// synchronously once the area is prepared, so no disabled window.
				dialogHandler?.endDialog();
				// overMe = nullptr — the host clears its hover state on the swap.
				let map;
				if (pc) {
					map = g.getMap(pc.AreaName, true);
				} else {
					const oldMaster = g.lastMasterArea;
					map = g.getMap(g.currentArea, true);
					g.lastMasterArea = oldMaster;
				}
				const area = pc ? pc.AreaName : g.currentArea;
				if (!map) {
					const key = upper(area);
					if (!unavailableAreas.has(key)) {
						unavailableAreas.add(key);
						emitDebugEvent({ type: "travel-unavailable", area, actor: pc ?? null });
					}
					return false;
				}
				unavailableAreas.delete(upper(area));
				if (!gameControl.inCutSceneMode())
					coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.OR);
				// SetDisabled(false)/window.Focus() — host seam.
			}
			if (pc && hasScreenFlag(ScreenFlags.CenterOnActor)) {
				gameControl.moveViewportTo(pc.Pos, true);
				coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.NAND);
			}
			return true;
		},
	};
	const gcViewport = new Region(0, 0, 0x7fff, 0x7fff);
	actorServices.gameControl = gameControl;
	// core->InCutSceneMode()/GetCutSceneRunner() as the injected service seam that
	// Actor/Game/Map read (Interface.cpp:2452, Interface.h:453).
	actorServices.inCutSceneMode = () => gameControl.inCutSceneMode();
	actorServices.getCutsceneRunner = () => gameControl.getCutSceneRunner();
	actorServices.getFirstSelectedPC = (forced) => gameRef.game?.getFirstSelectedPC(forced) ?? null;

	// GetMap -> Game.LoadMap -> the ARE importer over prefetched resources.
	const game = new Game({
		gameData,
		onDebugEvent: emitDebugEvent,
		// Game.cpp:76–84 classifies master areas during Game construction.
		loadTable: (ref) => gameData.loadTable(ref, true),
		hasFeature: hf,
		time: timeStruct,
		gameControl,
		inCutSceneMode: () => gameControl.inCutSceneMode(),
		getCutsceneRunner: () => gameControl.getCutSceneRunner(),
		// GSUtils.cpp:1413 — MoveBetweenAreasCore flags the viewport to center on
		// the traveling party member; ChangeMap consumes it (GameControl.cpp:2758).
		centerOnActor: () => gameControl.requestCenterOnActor(),
		getFirstSelectedPC: (forced) => game.getFirstSelectedPC(forced),
		// Interface::GetWorldMap (Interface.cpp:1292–1302) — FindAndSetCurrentMap then
		// GetWorldMap(index); the WMP array is loaded with the campaign (LoadGame).
		getWorldMap: (area) => {
			if (!worldMapArray) return null;
			const idx = worldMapArray.findAndSetCurrentMap(area ?? game.currentArea);
			return worldMapArray.getWorldMap(idx);
		},
		loadMapResource: (name) =>
			importArea(cache.peekArea(name), {
				gameData,
				actorServices,
				game,
				hasFeature: hf,
				searchMap: cache.peekSearchmap(name),
				// container/door registry — ground piles (Map.GetPile) add their own
				// heap containers here; fog/pathfinding use the searchmap, not this.
				tileMap: new TileMap({}),
				mapServices: {
					gameControl,
					inCutSceneMode: () => gameControl.inCutSceneMode(),
					getCutsceneRunner: () => gameControl.getCutSceneRunner(),
					onDebugEvent: emitDebugEvent,
					scriptRuntime: script?.runtime ?? null,
					// Map.cpp:424–646 UpdateScripts calls UpdateActorState per actor —
					// this is where the attack projectile launches at swing frame 8.
					updateActorState: (actor) => actor.updateActorState?.(),
					// Map.cpp:2452 GenerateQueues finalizes deaths (STATE_DEAD lands
					// in CheckOnDeath once the dying action/animation clears).
					checkOnDeath: (actor) => actor.checkOnDeath(),
				},
			}),
	});
	gameRef.game = game;
	actorServices.game = game;
	// bind the opcode handlers now that the Game/GameData exist (ctx is spread)
	fxctx.game = game;
	fxctx.gameData = gameData;
	registry.registerOpcodes(buildFxOpcodes(fxctx));
	const effectsIds = cache.peekIds("effects");
	if (effectsIds) registry.init(effectsIds.valueToSymbol, { hasFeature: hf });

	// --- script runtime (InitializeIEScript, GameScript.cpp:1736–1801) ---
	// Actions/triggers/objects dispatch from the game's IDS tables; the host commands
	// actors via runtime.generateActionDirect("Attack", target) → addAction.
	let script = null;
	try {
		script = initializeIEScript({
			loadSymbol: (name) => {
				const ids = cache.peekIds(name);
				// GemRB mounts unhardcoded/shared as a fallback resource source
				// (Interface.cpp:328–401). The demo's gemact.ids is partial (no
				// ForceSpellRES — needed by scroll/cast-spell effects); fill absent
				// entries from the vendored shared table, game entries winning.
				if (name === "gemact" || name === "gemtrig") {
					const fallbackText = UNHARDCODED_SHARED[`${name}.ids`];
					if (!fallbackText) return ids;
					if (!ids?.entries?.length) return parseIds(fallbackText, name);
					// IdsTable.findString scans backward (last match wins), so append
					// the game's entries after the shared fallback — game wins.
					const gameText = ids.entries.map((e) => `${e.value} ${e.symbol}`).join("\n");
					return parseIds(`${fallbackText}\n${gameText}`, name);
				}
				return ids;
			},
			loadTable: (ref) => gameData.loadTable(ref, true),
			game,
			hasFeature: hf,
			log: (level, msg) => logger[level]?.("Script", msg),
			runtimeOptions: {
				getMilliseconds,
				timeStruct,
				onDebugEvent: emitDebugEvent,
				setCutSceneMode: (mode) => gameControl.setCutSceneMode(mode),
				inCutSceneMode: () => gameControl.inCutSceneMode(),
				setCutSceneRunner: (actor) => gameControl.setCutSceneRunner(actor),
				getCutSceneRunner: () => gameControl.getCutSceneRunner(),
				displayString: displayScriptString,
				resolveSpeech,
				getCurrentContainer,
				setCurrentContainer,
				displayMsgAtLocation: (idx, _container, actor) =>
					emitString(
						hcString(idx, actor) || (idx === HCStrings.ContLocked ? "Container locked" : ""),
						actor,
					),
				// CacheScript (GameScript.cpp:1816–1849): the BCS bytes were prefetched
				// with the CRE/area; the parser reads them synchronously here.
				readScriptStream: (name) => {
					const bytes = cache.peekBcs(name);
					if (!bytes) {
						if (name && upper(name) !== "NONE")
							logger.warning("Script", "missing BCS script {} (referenced by an actor/area)", name);
						return null;
					}
					return new MemoryStream(name, bytes);
				},
			},
		});
	} catch (err) {
		logger.warning("Boot", "script runtime unavailable: {}", err?.message ?? err);
	}
	if (script) {
		actorServices.scriptRuntime = script.runtime;
		// runtime.gameControl backs the Lock/UnlockScroll, MoveViewPoint centering,
		// Formation, ZoomLock, PauseGame… actions (they no-op without it).
		script.runtime.gameControl = gameControl;
		// Script-runtime message seams the actions call with `?.` — previously unwired, so these
		// actions silently showed nothing. Plain-text projection of GemRB's DisplayMessage
		// (DisplayMessage.cpp:186–349; markup/colour are the host's concern, rule 5).
		const rt = script.runtime;
		rt.displayMsgCentered = (idx) => emitString(hcString(idx), null); // :343
		rt.displayConstantString = (idx) => emitString(hcString(idx), null); // :186–192
		rt.displayConstantStringName = (idx, actor) => emitString(hcString(idx, actor), actor); // :292–299
		rt.hasStringReference = (idx) => hcString(idx) !== ""; // DisplayMessage::HasStringReference
		rt.hasFeedback = () => true; // the harness wants all feedback types (same as actor services)
		rt.displayStringCore = (target, strref, flags) => displayScriptString(target, strref, flags);
		rt.displayConstantStringValue = (idx, value) => emitString(`${hcString(idx)}: ${value}`, null); // :269–275 formatValue
		rt.displayConstantStringAction = (idx, attacker, target) =>
			// :300–307 formatAction — "<attacker> <text> <target>"
			emitString(
				`${attacker?.getName?.() ?? ""} ${hcString(idx, attacker)} ${target?.getName?.() ?? ""}`.trim(),
				attacker,
			);
		rt.playDefaultSound = playDefaultSoundIdx;
		rt.displayStringCoreVC = displayStringCoreVC;
		rt.setTokenAsString = (name, value) => rt.tokenDictionary.set(name, String(value)); // Interface::SetTokenAsString
		// Interface::SetCurrentStore/GetCurrentStore/CloseCurrentStore (Interface.cpp) and the
		// EF_OPENSTORE event flag: the engine tracks which store a script opened; the host
		// presents it (barter window) via eng.onStoreOpen. STO data is read by the host from
		// the prefetched record, so the handle is just {Name, owner}.
		let currentStore = null;
		script.runtime.getCurrentStore = () => currentStore;
		script.runtime.setCurrentStore = (ref, owner) => {
			currentStore = { Name: ref, owner, getOwnerID: () => owner };
			return currentStore;
		};
		script.runtime.closeCurrentStore = () => {
			currentStore = null;
			storeEvents.onClose?.();
		};
		script.runtime.setEventFlag = (flag) => {
			if (flag === 256 /* EF_OPENSTORE */ && currentStore) storeEvents.onOpen?.(currentStore.Name);
		};
		// Interface seams the action/trigger tables read off the runtime (all were
		// unset, so ApplySpell*, ReallyForce-style effects, worldmap flag actions
		// and GetCalendarDay were silent no-ops).
		// ActionLinks passes the C++ (PauseState, PF_* bits); PF_QUIET = 1, PF_FORCED = 2
		script.runtime.setPause = (state, flags = 0) =>
			setPauseImpl(state === 1 /* PauseState::On */, {
				quiet: Boolean(flags & 1),
				forced: Boolean(flags & 2),
			});
		script.runtime.roll = roll; // core->Roll
		script.runtime.applySpell = actorServices.applySpell; // Interface.cpp:3648–3660
		script.runtime.applyEffect = actorServices.applyEffect; // Interface.cpp:3679
		// Interface::ApplySpellPoint (Interface.cpp:3662–3674)
		script.runtime.applySpellPoint = (ref, area, pos, caster, level) => {
			const spell = gameData.getSpell(ref, true);
			if (!spell || !area) return;
			const header = spell.getHeaderIndexFromLevel?.(level) ?? 0;
			const pro = spell.getProjectile(caster, header, level, pos, caster.services);
			if (!pro) return;
			pro.setCaster(caster.getGlobalID(), level);
			area.addProjectile(pro, caster.Pos, pos);
		};
		// core->GetWorldMap() (Interface.cpp:1292–1296): the map holding the current area
		Object.defineProperty(script.runtime, "worldmap", {
			configurable: true,
			get: () => {
				if (!worldMapArray || !game.currentArea) return null;
				return worldMapArray.getWorldMap(worldMapArray.findAndSetCurrentMap(game.currentArea));
			},
		});
		// Interface::calendar (Interface.cpp:2511, Calendar.cpp:14–30), over months.2da
		const months = gameData.loadTable("months", true);
		script.runtime.calendar = new Calendar({
			loadTable: () =>
				months
					? Array.from({ length: months.getRowCount() }, (_, i) => ({
							days: months.queryFieldSigned(i, 0),
							name: months.queryFieldAsStrRef?.(i, 1) ?? 0,
						}))
					: null,
		});
		game.services.scriptRuntime = script.runtime;
		// Game.cpp:69–72 installs Interface::GlobalScript (default BALDUR,
		// Interface.h:370). Runtime construction needs the Game first, so this
		// injected boot defers the constructor's SetScript until the runtime exists.
		const globalScript = config.globalScript ?? "BALDUR";
		await cache.prefetchScriptDependencies(globalScript);
		game.setScript(globalScript, 0);
		// Actions.cpp:851–855: instantiate the named BCS for its sender and run
		// EvaluateAllBlocks; dispose releases CacheScript's reference.
		script.runtime.startCutScene = (ref, sender, testConditions) => {
			const scene = script.runtime.createScript(ref, sender, 0);
			if (!scene.script) logger.error("Script", "Cutscene {} is not loaded", ref);
			else scene.evaluateAllBlocks(Boolean(testConditions));
			scene.dispose();
		};
	}

	// --- dialog (DialogHandler + the Interface.cpp:1915–1955 GUI-behaviour pump) ---
	// Presentation crosses the emit seam as events; the host projects them to its
	// DOM dialog panel (the interim GUI — the real CHU dialog window is a later
	// milestone). The GUI-script callbacks upstream (DialogStarted/NextDialogState/
	// Open*MessageWindow) become {type:"continue"|"end"} events here.
	const dialogEvents = { onEvent: null };
	const storeEvents = { onOpen: null, onClose: null };
	const dialogDictionary = new Map(); // core->GetDictionary() slice for dialog vars
	if (script) {
		dialogHandler = new DialogHandler({
			game,
			gameControl,
			runtime: script.runtime,
			loadDialog: (ref) => {
				const rec = cache.peekDlg(ref);
				return rec ? importDialog(rec, script.runtime) : null;
			},
			loadTable: (ref) => gameData.loadTable(ref, true),
			dictionary: dialogDictionary,
			emit: (ev) => dialogEvents.onEvent?.(ev),
			setCircleSize: (actor) => actor?.setCircleSize?.(),
			toggleViewsEnabled: () => {}, // host view seam (no-op interim)
			setCutSceneMode: (mode) => gameControl.setCutSceneMode(mode),
			setEventFlag: () => {},
			hasMessageArea: () => true,
		});
		script.runtime.dialogHandler = dialogHandler;
	}

	// --- inventory moves (the GUIScript DropDraggedItem role, GUIScript.cpp) ---
	const itemTypes = new ItemTypeTable(gameData.loadTable("itemtype", true));
	actorServices.canUseItemType = (slottype, item, actor, feedback, equipped, say) =>
		itemTypes.canUseItemType(slottype, item, actor, feedback, equipped, say);
	/**
	 * Inventory slot layout derived from slottype.2da (Interface::InitSlotTypes), so hosts never
	 * hardcode CRE slot numbers: single slots by type, groups in table order.
	 */
	const slotLayout = () => {
		const slots = gameRef.game?.slotTable?.slots ?? [];
		const of = (type) => slots.flatMap((s, i) => (s.type === type ? [i] : []));
		const first = (type) => of(type)[0] ?? -1;
		const effect = (e) => slots.flatMap((s, i) => (s.effects === e ? [i] : []));
		return {
			helm: first(SLOT.HELM),
			armor: first(SLOT.ARMOUR),
			shield: Inventory.getShieldSlotStatic?.() ?? -1,
			gloves: first(SLOT.GLOVE),
			rings: of(SLOT.RING),
			amulet: first(SLOT.AMULET),
			belt: first(SLOT.BELT),
			boots: first(SLOT.BOOT),
			cloak: first(SLOT.CLOAK),
			weapons: effect(SLOT_EFFECT.MELEE),
			quiver: of(SLOT.QUIVER),
			quick: of(SLOT.ITEM),
			backpack: slots.flatMap((s, i) => (s.type === 0xffffffff ? [i] : [])),
			magic: Inventory.getMagicSlot?.() ?? -1,
			fist: Inventory.getFistSlot?.() ?? -1,
		};
	};

	/**
	 * Move an inventory item between slots with GemRB's rules: slot type + usability
	 * (CanUseItemType), hand-slot exclusions (WhyCantEquip via AddSlotItem), stack merging,
	 * and a swap when the destination is occupied. Nothing changes on failure.
	 * `count` moves only part of a stack. @returns {{ok: boolean, hc?: number}} hc = reason when refused
	 */
	function moveInventoryItem(pc, from, to, count = 0) {
		const inv = pc.inventory;
		const src = inv.getSlotItem(from);
		if (!src || from === to) return { ok: false };
		const itm = gameData.getItem(src.ItemResRef.toUpperCase(), true);
		if (!itm) return { ok: false };
		let why;
		const say = (hc) => {
			why ??= hc;
		};
		const slotType = gameRef.game?.slotTable?.slots[to]?.type ?? 0;
		if (!itemTypes.canUseItemType(slotType, itm, pc, true, false, say))
			return { ok: false, hc: why };
		// a swap must also be legal in the slot the displaced item lands in
		const dst = inv.getSlotItem(to);
		if (dst) {
			const other = gameData.getItem(dst.ItemResRef.toUpperCase(), true);
			const backType = gameRef.game?.slotTable?.slots[from]?.type ?? 0;
			if (other && !itemTypes.canUseItemType(backType, other, pc, true, true, say))
				return { ok: false, hc: why };
		}
		// a partial count splits the stack (Inventory::RemoveItem(slot, count)); the rest stays
		const partial = count > 0 && src.Flags & IE_INV_ITEM.STACKED && count < src.Usages[0];
		const taken = inv.removeItem(from, count);
		const dstBefore = inv.getSlotItem(to);
		const res = inv.addSlotItem(taken, to);
		if (res === ASI.SUCCESS || res === ASI.SWAPPED) return { ok: true };
		if (res === ASI.PARTIAL) {
			inv.addSlotItem(taken, from); // the remainder of a merged stack goes back
			return { ok: true };
		}
		if (!dstBefore) why ??= inv.whyCantEquip(to, taken.Flags & IE_INV_ITEM.TWOHANDED, false);
		if (dstBefore && !partial) {
			// occupied and not mergeable: swap
			const displaced = inv.removeItem(to);
			if (inv.addSlotItem(taken, to) === ASI.SUCCESS) {
				if (inv.addSlotItem(displaced, from) === ASI.SUCCESS) return { ok: true };
				inv.removeItem(to);
			}
			inv.addSlotItem(displaced, to);
		}
		inv.addSlotItem(taken, from); // restore
		return { ok: false, hc: why === HCStrings.count ? undefined : why };
	}

	/** HandleGUIBehaviour's dialog pump (Interface.cpp:1924–1955), once per tick. */
	function updateDialogBehaviour() {
		if (!dialogHandler) return;
		const flg = gameControl.getDialogueFlags();
		if (!(flg & DF_IN_DIALOG)) return;
		// -3 noaction, -2 close, -1 open, >=0 choose option
		const v = dialogDictionary.get("DialogChoose") ?? -3;
		if (v === -2) {
			dialogHandler.endDialog();
		} else if (v !== -3) {
			dialogHandler.dialogChoose(v);
			// the last node of a dialog can have a new-dialog action; don't interfere
			const newvar = dialogDictionary.get("DialogChoose") ?? 0;
			if (v === -1 || newvar !== -1) dialogDictionary.set("DialogChoose", -3);
		}
		if (flg & DF_OPENCONTINUEWINDOW) {
			dialogEvents.onEvent?.({ type: "continue" });
			gameControl.setDialogueFlags(DF_OPENCONTINUEWINDOW | DF_OPENENDWINDOW, BitOp.NAND);
		} else if (flg & DF_OPENENDWINDOW) {
			dialogEvents.onEvent?.({ type: "end" });
			gameControl.setDialogueFlags(DF_OPENCONTINUEWINDOW | DF_OPENENDWINDOW, BitOp.NAND);
		}
	}

	// GameControl.cpp:2695–2706 — suppress player orders during a cutscene.
	const canIssuePlayerCommand = () => !gameControl.inCutscene() && !gameControl.inDialog();

	/**
	 * Cast-command helper (the GUI's spell-target-mode role): build the Spell
	 * action with the numeric spell id (resolveSpellNumber, GSUtils.cpp:178) and
	 * a global-ID target placeholder — the same object shape NIDSpecial3 carries
	 * (Spell's "Myself" default object would filter the target out).
	 */
	function castSpellCommand(caster, spellRef, target) {
		if (!canIssuePlayerCommand() || !script) return false;
		const num = resolveSpellNumber(spellRef);
		if (num === 0xffffffff) return false;
		const action = script.textCompiler.generateAction(`Spell(Myself,${num})`);
		if (!action) return false;
		const placeholder = script.textCompiler.generateAction("NIDSpecial3()")?.objects[1];
		if (placeholder) {
			action.objects[1] = placeholder;
			placeholder.objectFields[1] = target.getGlobalID();
		}
		caster.commandActor(action);
		return true;
	}

	/**
	 * UseItem command (the GUI's quick-item role): UseItem("<ref>",target) with a
	 * clean global-ID target object (the "Myself" default object carries filters
	 * that would reject a clicked target). Defaults to self-use (potions, buffs).
	 */
	function useItemCommand(caster, itemRef, target = null) {
		if (!script || !canIssuePlayerCommand()) return false;
		const action = script.textCompiler.generateAction(`UseItem("${itemRef}",Myself)`);
		if (!action) return false;
		const placeholder = script.textCompiler.generateAction("NIDSpecial3()")?.objects[1];
		if (placeholder) {
			action.objects[1] = placeholder;
			placeholder.objectFields[1] = (target ?? caster).getGlobalID();
		}
		caster.commandActor(action);
		return true;
	}

	/** TryToTalk (GameControl.cpp:1978–1990): the talk-target-mode command. */
	function tryToTalk(source, target) {
		if (!dialogHandler || !script || !canIssuePlayerCommand()) return;
		if (source.getStat(IE.IE_SEX) === IE.SEX_ILLUSION) return;
		if (source.fxqueue?.hasEffectWithParam?.({ name: "PuppetMarker", opcode: -1 }, 3)) return;
		source.setModal(0 /* Modal::None */);
		dialogHandler.setTarget(target); // the upstream "hack, but not so deadly"
		const action = script.textCompiler.generateActionDirect("NIDSpecial1()", target);
		if (action) source.commandActor(action);
	}

	// --- the real-time tick (GlobalTimer.cpp:119–184): fog → effects → projectiles
	// → advanceTime, the faithful order the host loop drives. ---
	const timer = new GlobalTimer({
		getMilliseconds,
		gameControl,
		game,
		time: {
			ticksPerSec: timeStruct.defaultTicksPerSec,
			fade_default: timeStruct.fade_default,
			fade_reset: timeStruct.fade_reset,
		},
		windowManager: { fadeColor: { a: 0 } },
	});
	// Actions.cpp:562–572,1152–1158,2004–2012 — MoveViewPoint/Fade/ScreenShake send
	// their effects to the global timer. The script runtime must share the same timer
	// the host drives, otherwise those authored camera/fade/shake actions are no-ops.
	if (script) script.runtime.timer = timer;

	/** Interface::SetPause (Interface.cpp:2480–2504) — shared by the host API and the script runtime. */
	function setPauseImpl(on, { quiet = false, forced = false } = {}) {
		if (!forced && gameControl.inCutSceneMode()) return false;
		const paused = Boolean(gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS);
		if (paused === Boolean(on)) return false;
		gameControl.setDialogueFlags(DF_FREEZE_SCRIPTS, on ? BitOp.OR : BitOp.NAND);
		if (!quiet) {
			const idx = on ? HCStrings.Paused : HCStrings.Unpaused;
			prefetchString(strRefs.loadedTable ? strRefs.get(idx, null) : idx)
				.catch(() => "")
				.then(() => emitString(hcString(idx), null, { color: "red" }));
		}
		return true;
	}

	/** Interface.cpp:1892–1911,2466–2474 — timer permission precedes game scripts. */
	function updateGameLoop() {
		let advance = false;
		if (gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS) timer.freeze();
		else advance = timer.update();
		if (game.selected.length && !gameControl.changeMap(game.getFirstSelectedPC(true), false))
			return false;
		if (advance) game.updateScripts();
		updateDialogBehaviour();
		return advance;
	}

	/**
	 * Create a player-character actor via the ported chargen numeric laws: the
	 * charbase.cre template (CharGen.py:20 CreatePlayer) + class/level/abilities,
	 * then CharGenEnd.py's stat setup (THAC0/saves/HP/lore/gold/APR from the real
	 * tables) + class abilities + a starting kit. InitStatsOnLoad afterwards adds
	 * the CON HP adjustment (GetHpAdjustment) and derives the movement rate.
	 * `hp` is an optional override for harnesses; the host lets the rules derive it.
	 */
	function createPartyMember({
		classId = 2,
		level = 7,
		sex = 1,
		race = 1,
		animId = 0x6000,
		hp = null,
		abilities = {},
		name = "",
	} = {}) {
		// the charbase template carries THAC0 20 / saves 20 / the voodoo ranges
		const actor =
			importCreature(cache.peekCreature("CHARBASE"), actorServices) ?? new Actor(actorServices);
		const b = actor.BaseStats;
		b[IE.IE_STR] = abilities.str ?? 16;
		b[IE.IE_STREXTRA] = abilities.strextra ?? 0;
		b[IE.IE_DEX] = abilities.dex ?? 14;
		b[IE.IE_CON] = abilities.con ?? 15;
		b[IE.IE_INT] = abilities.int ?? 10;
		b[IE.IE_WIS] = abilities.wis ?? 10;
		b[IE.IE_CHR] = abilities.chr ?? 10;
		b[IE.IE_RACE] = race;
		b[IE.IE_CLASS] = classId;
		b[IE.IE_SEX] = sex;
		b[IE.IE_LEVEL] = level;
		b[IE.IE_ANIMATION_ID] = animId;
		actor.Modified = [...b];
		actor.scriptName = name;
		// the protagonist dialog (GAM/char-gen supply the real one later)
		actor.setDialog("PLAYER1");
		// the spellbook comes from the Actor ctor (Actor.h:479 by-value member);
		// chargen sets the caster slots below.
		// CharGenEnd.py:34–77 — the rule-derived stats (APR/saves/THAC0/lore/HP/gold/CLAB)
		finishChargen(actor, gameData, classTables);
		// starting spells — demo-verified resrefs (the CLAB GA_ cells / priest
		// auto-learn list are the upstream source; documented deviation, like sim)
		const startSpells =
			classId === 1 ? ["SPWI112", "SPWI114"] : classId === 3 ? ["SPPR101", "SPPR103"] : [];
		for (const ref of startSpells) {
			const spl = gameData.getSpell(ref, true);
			if (spl) actor.spellbook.learnSpell(spl, 1 /* memorize usable */);
		}
		if (hp != null) {
			b[IE.IE_HITPOINTS] = hp;
			b[IE.IE_MAXHITPOINTS] = hp;
		}
		// starting kit — demo-verified resrefs (the CLAB starting-items column is
		// not on the demo disc; documented deviation, same kit as sim/chargen.js).
		// charbase's eqslot points at an empty weapon slot; reset to unequipped so
		// AddSlotItem→EquipItem actually equips (and applies equipping effects).
		actor.inventory.setEquipped(IW_NO_EQUIPPED, 0);
		const kit = classId === 1 ? ["SW1H01", "POTN08"] : ["SW1H01", "LEAT01", "POTN08"];
		for (const ref of kit) {
			const slot =
				ref === "SW1H01"
					? Inventory.getWeaponSlot()
					: ref === "LEAT01"
						? Inventory.getArmorSlot()
						: Inventory.getInventorySlot();
			// -1 charges → the item's default (potions/scrolls need their 1 charge;
			// weapons/armor carry 0). POTN54 (the old kit potion) has no ability
			// headers on the demo disc — POTN08 is the usable Potion of Healing.
			actor.inventory.addSlotItemRes(ref, slot, ref.startsWith("POTN") ? -1 : 0, 0, 0);
		}
		// the fighter also carries a Scroll of Acid Resistance (self-use demo item)
		if (classId === 2)
			actor.inventory.addSlotItemRes("SCRL03", Inventory.getInventorySlot() + 1, -1, 0, 0);
		actor.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
		actor.initStatsOnLoad();
		actor.refreshEffectsNow();
		return actor;
	}

	// GameControl.cpp:1993–2033, Actions.cpp:5799–5862. The panel opens
	// only when UseContainer finishes its approach and lock/trap checks.
	const containerControl = new GameControl(undefined, {
		generateAction: (text) => script.textCompiler.generateAction(text),
		setCurrentContainer,
		displayConstantString: (idx, actor) => emitString(hcString(idx, actor), actor),
	});
	function clickContainer(container, actor) {
		if (
			!script ||
			!actor ||
			!game.pcs.includes(actor) ||
			!canIssuePlayerCommand() ||
			!game.getCurrentArea()?.tileMap?.getContainers().includes(container)
		)
			return;
		containerControl.handleContainer(container, actor);
	}

	function canAccessContainer(actor, container) {
		return Boolean(
			containerAccess?.open &&
				getCurrentContainer(actor) === container &&
				canIssuePlayerCommand() &&
				personalDistanceScriptables(actor, container) <= script.runtime.maxOperatingDistance,
		);
	}

	/** GameControl.cpp:2068–2135: execute a clicked ST_TRIGGER's script. */
	function clickInfoPoint(info, actor) {
		if (!script || !info || !actor || info.Type !== ScriptableType.ST_TRIGGER) return false;
		if (actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return false;
		// GameControl.cpp:2094: show the region's authored text on click.
		displayScriptString(info, info.StrRef);
		if (
			info.Scripts[0] &&
			!(info.Flags & TRAP.DEACTIVATED) &&
			!(gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS)
		) {
			info.addTrigger(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
			actor.objects.LastMarked = info.getGlobalID();
			info.executeScript(1);
			info.processActions(script.runtime);
		}
		if (info.getUsePoint()) {
			const action = script.textCompiler.generateAction(
				`TriggerWalkTo(${JSON.stringify(info.getScriptName())})`,
			);
			if (action) actor.commandActor(action);
		}
		emitDebugEvent({ type: "region-click", region: info, actor });
		return true;
	}

	/** Load the unmodified campaign template before entering its first area. */
	async function loadCampaignTemplate(ref = "BALDUR") {
		if (game.maps.length || game.pcs.length || game.npcs.length)
			throw new Error("Campaign template requires a fresh game");
		const bytes = await scheduler.getBytes(ref, extToType("gam"));
		if (!bytes) throw new Error(`Campaign template ${ref}.gam not found`);
		const gam = parseGam({ name: `${ref}.gam`, bytes });
		if (gam.party.length) throw new Error("A saved party requires save-game loading");
		const actors = await Promise.all(
			gam.npcs.map(async (record) => {
				try {
					const parsed = record.embeddedCre
						? await cache.prefetchCreatureDependencies(
								parseCre({ name: record.creResRef || "GAM creature", bytes: record.embeddedCre }),
							)
						: await cache.prefetchCreature(record.creResRef);
					const actor = parsed && importCreature(parsed, actorServices);
					if (!actor) throw new Error("CRE resource missing or invalid");
					return actor;
				} catch (err) {
					throw new Error(
						`Campaign creature ${record.creResRef} could not be loaded: ${err?.message ?? err}`,
						{ cause: err },
					);
				}
			}),
		);
		// CheckForReplacementActor (Game.cpp:906–951) swaps a low-level NPC for the
		// npclevel.2da row entry when its area is first loaded. Creature reads are
		// synchronous there, so prefetch each matching NPC's candidate resources.
		const replacements = new Set();
		for (const actor of actors) {
			const name = actor?.getScriptName?.() ?? "";
			const row = game.npclevels.find((nl) => name.toLowerCase().startsWith(nl[0].toLowerCase()));
			for (const ref of row?.slice(1) ?? []) if (ref && ref !== "****") replacements.add(ref);
		}
		await Promise.allSettled([...replacements].map((ref) => cache.prefetchCreature(ref)));
		// Interface.cpp:2507–2511,2573–2589,2607–2609 stages GAM and WMP
		// before publishing the replacement world. The fresh-game bridge already
		// owns its empty Game, so defer applying GAM state until both are ready.
		const worldMapRef = config.worldMap ?? "worldmap";
		const wmpBytes = await scheduler.getBytes(worldMapRef, extToType("wmp"));
		if (!wmpBytes) throw new Error(`Campaign world map ${worldMapRef}.wmp not found`);
		const newWorldMap = buildWorldMapArray(
			parseWmp({ name: `${worldMapRef}.wmp`, bytes: wmpBytes }),
			{
				getString,
				hasFeature: hf,
				loadTable: (ref) => gameData.loadTable(ref, true),
			},
		);
		importCampaignTemplate(game, gam, actors);
		worldMapArray = newWorldMap;
		logger.message(
			"Boot",
			"campaign {}.gam loaded: {} NPCs imported, {} party slots, {} globals",
			ref,
			actors.filter(Boolean).length,
			gam.party?.length ?? 0,
			gam.globals?.length ?? 0,
		);
		const wm0 = worldMapArray.getWorldMap(0);
		logger.message(
			"Boot",
			"worldmap loaded: {} areas, {} links",
			wm0?.getEntryCount?.() ?? 0,
			wm0?.getLinkCount?.() ?? 0,
		);
		// Interface::LoadGame:2583 — UpdateActorConfig so Game-dependent config reruns.
		updateActorConfig({
			game,
			gameData,
			applySpell: actorServices.applySpell,
			getDictionaryValue: (name, def) => (name === "Difficulty Level" ? game.difficulty : def),
			setDictionaryValue: (name, val) => {
				if (name === "Difficulty Level") game.difficulty = val;
			},
		});
		return gam;
	}

	return {
		scheduler,
		key,
		cache,
		gameData,
		game,
		createPartyMember,
		loadCampaignTemplate,
		prefetchClassAbilities,
		moveInventoryItem,
		slotLayout,
		/**
		 * Interface::SetPause (Interface.cpp:4051–4074): freeze/unfreeze scripts through
		 * DF_FREEZE_SCRIPTS. Soft pauses are ignored in cutscenes/dialogue unless `forced`
		 * (PF_FORCED). @returns {boolean} whether the state changed
		 */
		setPause: (on, opts) => setPauseImpl(on, opts),
		isPaused: () => Boolean(gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS),
		/** GameSetFormation(Which): choose one of the 5 preset formations (Game.WhichFormation). */
		setFormation: (which) => {
			if (!Number.isInteger(which) || which < 0 || which > 4) return false;
			// a game without saved presets (all zero) gets the table order 0..4
			if (game.formations.every((f) => f === 0)) game.formations = [0, 1, 2, 3, 4];
			game.whichFormation = which;
			return true;
		},
		/** Preset formation index and the 5 preset names (formatio.2da row names). */
		getFormationInfo: () => {
			const tab = gameData.loadTable("formatio", true);
			if (game.formations.every((f) => f === 0)) game.formations = [0, 1, 2, 3, 4];
			return {
				selected: game.whichFormation,
				names: game.formations.map((f) => tab?.getRowName(f) ?? `Formation ${f}`),
			};
		},
		/** GemRB.GetCombatDetails for the PC's main/off hand (AC, to-hit and damage breakdowns). */
		combatDetails: (pc, hand = 0) => getCombatDetailsReport(pc, hand),
		damageRange,
		/**
		 * Open a transaction session for a store resref (prefetches the STO and its items). Pricing
		 * uses the party's best charisma and the reputation table (GUISTORE.GetRealPrice).
		 */
		openStoreSession: async (ref) => {
			await cache.prefetchStore(ref);
			const rec = cache.peekStore(ref);
			if (!rec) return null;
			await Promise.all(
				rec.saleItems.map((i) => cache.prefetchItem(i.resref.toUpperCase()).catch(() => null)),
			);
			const store = storeFromRecord(rec, ref);
			const jewel = ["GEM", "RING", "AMULET"].map((n) =>
				gameData.loadTable("itemtype", true)?.getRowIndex(n),
			);
			return new StoreSession(store, {
				game,
				services: {
					getItem: (r) => gameData.getItem(r.toUpperCase(), true),
					makeItem: (si, pc) => {
						const item = new CREItem(si);
						pc.inventory.sanitizeItem?.(item);
						return item;
					},
					chrBonus: () =>
						gameData.getCharismaBonus(
							Math.max(...game.pcs.map((p) => p.getStat(IE.IE_CHR))) - 1,
							0,
						),
					repMod: () => {
						const rep = gameData.loadTable("repmodst", true);
						if (!rep) return null;
						const col = Math.max(
							0,
							Math.min(Math.floor(game.reputation / 10) - 1, rep.getColumnCount() - 1),
						);
						return rep.queryFieldSigned(0, col);
					},
					isJewelry: (it) => jewel.includes(it.ItemType),
					roll,
					pickpocket: (pc) => pc.getStat(IE.IE_PICKPOCKET),
					// GemRB.StealFailed (GUIScript.cpp:11996–12031): reputation hit, the owner's StealFailed
					// trigger and (bg2) an attack on the thief
					stealFailed: (pc) => {
						const repmod = gameData.getReputationMod(2);
						if (repmod) game.setReputation(game.reputation + repmod);
						const ownerId = script?.runtime.getCurrentStore?.()?.owner;
						const owner = ownerId && (game.getActorByGlobalID?.(ownerId) ?? null);
						if (!owner) return;
						if (hf(GFFlags.STEAL_IS_ATTACK)) owner.attackedBy?.(pc);
						owner.addTrigger(new TriggerEntry(TRIGGER.stealfailed, pc.getGlobalID()));
					},
					hasFeature: hf,
					applySpell: (r, target, owner, level) =>
						actorServices.applySpell?.(r, target, owner, level),
				},
			});
		},
		/**
		 * Memorize a known spell into a free slot of its level (Spellbook::MemorizeSpell). The copy is
		 * not ready until the party rests (`usable` false), matching the original's prepare-then-rest
		 * flow. @returns {boolean} false when the level has no free slot or the spell is not known
		 */
		memorizeSpell: (pc, type, level, ref, usable = false) => {
			const book = pc.spellbook;
			const known = book?.spells[type]?.[level]?.knownSpells.find(
				(k) => k.SpellResRef.toUpperCase() === ref.toUpperCase(),
			);
			return known ? book.memorizeSpell(known, usable) : false;
		},
		/** Remove one memorized copy of `ref` at (type, level); depleted copies go first. */
		unmemorizeSpell: (pc, type, level, ref) => {
			const sm = pc.spellbook?.spells[type]?.[level];
			if (!sm) return false;
			const same = (m) => m.SpellResRef.toUpperCase() === ref.toUpperCase();
			let idx = sm.memorizedSpells.findLastIndex((m) => same(m) && !m.Flags);
			if (idx < 0) idx = sm.memorizedSpells.findLastIndex(same);
			if (idx < 0) return false;
			sm.memorizedSpells.splice(idx, 1);
			pc.spellbook.clearSpellInfo();
			return true;
		},
		/**
		 * The Stop button (GUIClasses "Stop" / ACT_STOP): clear actions and the path of every selected
		 * PC (or `pcs`). Refused while commands are blocked. @returns {number} actors stopped
		 */
		stopParty: (pcs = null) => {
			if (!canIssuePlayerCommand()) return 0;
			const who = pcs ?? game.selected.filter((a) => game.pcs.includes(a));
			for (const a of who) a.stop();
			return who.length;
		},
		/**
		 * The Rest button (GameControl RestParty). Runs Game.CanPartyRest with the given checks (default:
		 * area type, scattered party, mind control, nearby enemies); a refusal returns the reason text
		 * (e.g. "You may not rest here"). On success the party rests 8 hours (heal, recharge, memorize).
		 * @returns {Promise<{ok: boolean, text: string}>}
		 */
		restParty: async ({
			checks = RestChecks.Area | RestChecks.Scattered | RestChecks.InControl | RestChecks.Enemies,
			hp = 0,
		} = {}) => {
			const err = {};
			if (!game.canPartyRest(checks, err)) {
				const reason = err.reason;
				const idx = typeof reason === "string" ? HCStrings[reason] : undefined;
				let text = "You can't rest right now.";
				if (typeof reason === "number") {
					text = (await prefetchString(reason).catch(() => "")) || text;
				} else if (idx !== undefined) {
					text = (await getHCStringAsync(idx).catch(() => "")) || text;
				}
				emitString(text, null);
				return { ok: false, text };
			}
			const before = game.gameTime;
			game.restParty(checks, 0, hp);
			const hours = Math.round((game.gameTime - before) / timeStruct.hour_size);
			const text = `Rested for ${hours} hour${hours === 1 ? "" : "s"}.`;
			emitString(text, null);
			return { ok: true, text };
		},
		/**
		 * Level up a single-class PC with all the levels its XP allows (LUCommon / LevelUp numeric core).
		 * Prefetches the CLAB spells for the new level first. @returns {Promise<{ok:boolean, from?, to?, hp?, reason?}>}
		 */
		levelUp: async (pc) => {
			const check = canLevelUp(pc, gameData, classTables);
			if (!check.can) return { ok: false, reason: check.reason };
			for (const c of check.classes) {
				if (c.newLevel === c.level) continue;
				const entry = Object.values(classTables.class2kits).find((e) => e.className === c.name);
				if (entry?.clab) await prefetchClassAbilities(entry.clab, c.newLevel);
			}
			const result = levelUpActor(pc, gameData, classTables, {
				difficulty: game.difficulty,
				maximumHP: true,
			});
			pc.refreshEffects?.();
			return result;
		},
		/** CanDualClass (GUICommon.py:545): eligibility and the classes the character may switch to. */
		canDualClass: (pc) => canDualClass(pc, gameData, classTables),
		/** Dual-class the PC into `newClassName` (the numeric core of DCMainDonePress; no pick screens). */
		dualClass: async (pc, newClassName) => {
			const entry = Object.values(classTables.class2kits).find((e) => e.className === newClassName);
			if (entry?.clab) await prefetchClassAbilities(entry.clab, 1);
			const r = dualClass(pc, gameData, classTables, newClassName);
			if (r.ok) pc.refreshEffects?.();
			return r;
		},
		canLevelUp: (pc) => canLevelUp(pc, gameData, classTables),
		/** Per-class level, XP share and XP for the next level (multiclass aware, no dual-class). */
		classProgress: (pc) => {
			const row = classTables.id2ClassName[pc.getStat(IE.IE_CLASS)];
			if (!row) return [];
			const levels = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((s) => pc.getStat(s));
			return getClassProgress(gameData, row, levels, pc.getStat(IE.IE_XP));
		},
		/** XP needed for the next level of the PC's primary class (0 when capped/unknown). */
		nextLevelXP: (pc) => {
			const name = classTables.id2ClassName[pc.getStat(IE.IE_CLASS)]?.split("_")[0];
			return name ? getNextLevelExp(gameData, name, pc.getStat(IE.IE_LEVEL)) : 0;
		},
		getHCStringAsync,
		canUseItemType: (slottype, item, actor, feedback, equipped, say) =>
			itemTypes.canUseItemType(slottype, item, actor, feedback, equipped, say),
		clickInfoPoint,
		clickContainer,
		canAccessContainer,
		closeContainer: () => {
			containerAccess = null;
		},
		set onContainerOpen(fn) {
			containerEvents.onOpen = fn;
		},
		registry,
		projectileServer,
		scriptRuntime: script?.runtime ?? null,
		textCompiler: script?.textCompiler ?? null,
		timer,
		gameControl,
		dialogHandler,
		updateDialogBehaviour,
		updateGameLoop,
		tryToTalk,
		castSpellCommand,
		useItemCommand,
		canIssuePlayerCommand,
		/** Host dialog-panel subscription: ({type:"line"|"options"|"continue"|"end"|…}). */
		/** Host barter-window subscription (EF_OPENSTORE): (storeResRef) => void. */
		set onStoreOpen(fn) {
			storeEvents.onOpen = fn;
		},
		set onStoreClose(fn) {
			storeEvents.onClose = fn;
		},
		set onDialogEvent(fn) {
			dialogEvents.onEvent = fn;
		},
		get onDialogEvent() {
			return dialogEvents.onEvent;
		},
		/** Dialog panel responses (the GUIWORLD.py DialogChoose variable writes). */
		chooseDialogOption: (index) => dialogDictionary.set("DialogChoose", index),
		continueDialog: () =>
			dialogDictionary.set("DialogChoose", dialogDictionary.get("DialogOption") ?? -2),
		// GUIWORLD.py:69–103: both End and Continue select DialogOption.
		// A final transition can carry actions (eg. Imoen's JoinParty), so
		// closing the window directly would discard authored state changes.
		closeDialogChoice: () =>
			dialogDictionary.set("DialogChoose", dialogDictionary.get("DialogOption") ?? -2),
		/** Host camera sync for the script viewport gate (Scriptable.cpp:221–235).
		 * Update in place so the GlobalTimer's captured viewport reference stays live. */
		setViewportRegion: (r) => {
			gcViewport.origin.x = r.x;
			gcViewport.origin.y = r.y;
			gcViewport.size.w = r.w;
			gcViewport.size.h = r.h;
		},
		set onViewportMove(fn) {
			viewportEvents.onMove = fn;
		},
		time: timeStruct,
		prefetchString,
		getString,
		flushScriptText: () => scriptTextQueue,
		/** Host feedback subscription: (text, actor) => … (combat log / overhead). */
		set onDisplayString(fn) {
			feedback.onString = fn;
		},
		get onDisplayString() {
			return feedback.onString;
		},
		/** Observational script and combat events; never called for idle ticks. */
		set onDebugEvent(fn) {
			diagnostics.onEvent = fn;
		},
		get onDebugEvent() {
			return diagnostics.onEvent;
		},
		platform: { video, audio, input, time, ui },
		config,
	};
}
