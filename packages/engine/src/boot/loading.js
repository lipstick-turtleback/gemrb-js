// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Opening a saved game and beginning a new one (Interface::LoadGame, Interface.cpp:2505–2680).

import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import {
	createSavedResourceSource,
	parseSav,
} from "@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js";
import { readCampaign } from "../core/Campaign.js";
import { getAmbientManager, getWorldMapNames } from "../core/Interface.js";
import { GAMVersion } from "../core/versions.js";
import * as MessageWindowGui from "../GUIScripts/MessageWindow.js";
import { corrects } from "../games/index.js";
import {
	importCampaignTemplate,
	importSavedGame,
	parseGam,
} from "../plugins/GAMImporter/GAMImporter.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createLoading(boot) {
	const {
		config,
		gamOptions,
		game,
		gameType,
		loadGamActors,
		loadedGameArea,
		logger,
		prepareNpcReplacements,
		publishWorldMap,
		readCampaignWorldMap,
		requireActiveLoad,
		resetForLoad,
		scheduler,
		worldMapRef,
		cache,
		compression,
		enterCampaign,
		gameData,
		readSaveAux,
	} = boot;

	/** Load the unmodified campaign from the game resource path (Interface.cpp:2544–2550). */
	async function loadCampaignTemplate(
		ref = "BALDUR",
		mapRef = worldMapRef,
		mapRef2 = "",
		versionOverride = GAMVersion.GemRB,
	) {
		// Interface::LoadGame is all-or-none (`Interface.cpp:2528–2625`: the new Game is built in a
		// `unique_ptr` and published only at `:2612–2613`; `cleanup:` keeps the old one). The port
		// keeps one Game in place, so it reads everything that can fail *first* and resets at the
		// end — a missing GAM, a bad CRE or a missing WMP now costs the load, not the running
		// session (PR57-1, rule 27).
		const bytes = await scheduler.getBytes(ref, extToType("gam"));
		if (!bytes) throw new Error(`Campaign template ${ref}.gam not found`);
		const gam = parseGam({ name: `${ref}.gam`, bytes }, gamOptions);
		// The GAM decoded, so the campaign exists; the actor reads below go through the cache
		// and need the reset first (PR57-1).
		resetForLoad();
		const [party, actors] = await Promise.all([
			loadGamActors(gam.party, "Party", true),
			loadGamActors(gam.npcs, "Campaign", false),
		]);
		await prepareNpcReplacements(actors);
		// Interface.cpp:2512–2516,2578–2594,2612–2614 stages GAM and WMP
		// before publishing the replacement world. The fresh-game bridge already
		// owns its empty Game, so defer applying GAM state until both are ready.
		const wmpBytes = await scheduler.getBytes(mapRef, extToType("wmp"));
		const wmpBytes2 = mapRef2 ? await scheduler.getBytes(mapRef2, extToType("wmp")) : null;
		if (!wmpBytes && !wmpBytes2) throw new Error(`Campaign world map ${mapRef}.wmp not found`);
		const newWorldMap = wmpBytes
			? readCampaignWorldMap(wmpBytes, mapRef, wmpBytes2, mapRef2)
			: readCampaignWorldMap(wmpBytes2, mapRef2);
		game.services.loadProgress?.(20); // Interface.cpp:2598 — the WMP is open, the SAV unpack starts
		const options = { saveAsOriginal: config.SaveAsOriginal, versionOverride };
		const currentArea = party.length ? loadedGameArea(gam) : null;
		requireActiveLoad("campaign");
		// Interface.cpp:2609–2610 — "rarely caused crashes while loading, so stop the
		// ambients" right before the objects are swapped (found-issues M3, r2092).
		getAmbientManager()?.reset?.();
		// GAMImporter.cpp:172–192 — a base GAM may contain an authored party.
		if (party.length) importSavedGame(game, gam, party, actors, currentArea, options);
		else importCampaignTemplate(game, gam, actors, options);
		game.currentCampaign = boot.campaign?.name ?? ""; // CAMPAIGN-1: the template is the game's own
		if (corrects({ gameType }, "LOGOPEN-1")) MessageWindowGui.openLogOfNewGame(game);
		++boot.auxLoad;
		boot.tlkImporter.closeAux();
		logger.message(
			"Boot",
			"campaign {}.gam loaded: {} NPCs imported, {} party slots, {} globals",
			ref,
			actors.filter(Boolean).length,
			gam.party?.length ?? 0,
			gam.globals?.length ?? 0,
		);
		publishWorldMap(newWorldMap);
		game.services.loadProgress?.(70); // Interface.cpp:2617 — the swap is complete
		return gam;
	}

	async function loadSavedGame(
		{ gam: gamBytes, sav: savBytes, wmp: wmpBytes },
		versionOverride = GAMVersion.GemRB,
	) {
		// Interface::LoadGame is all-or-none: the replacement is built in a `unique_ptr` and
		// published only at `Interface.cpp:2612–2613`, and `cleanup:` (`:2623–2625`) leaves the
		// old game alive. The port keeps one Game in place, so the destructive prologue
		// (`resetForLoad`) waits until every read that can fail has succeeded — otherwise a
		// truncated GAM, a missing WMP or a missing area cost the player the whole party
		// (PR57-1). A second load still replaces the running game (found-issues RELOAD-1…3).
		const gam = parseGam({ name: "saved game.gam", bytes: gamBytes }, gamOptions);
		// No party-slot validation: GAMImporter.cpp:341,460 imports what the data holds and
		// Game::ConsolidateParty (Game.cpp:307–321) repairs the numbering on EnterGame. The
		// port's hard refusal rejected saves GemRB loads (R15-5, r2105) — and an empty `PCs`
		// is not a refusal either: `GAMImporter.cpp:174–189` imports nothing and
		// `ConsolidateParty`'s loop is a no-op at size 0 (`Game.cpp:308`), so a GAM with no PC
		// records loads as the NPC roster it carries (PR57-2).
		// Port addition (debugging aid): what is being restored.
		logger.message(
			"SaveGame",
			"Loading saved game: {} party, {} NPCs, SAV {} bytes",
			gam.party.length,
			gam.npcs.length,
			savBytes?.length ?? 0,
		);
		// Interface.cpp:2535's cache purge runs in resetForLoad, for both load arms (R15-4, r2105).
		const archive = parseSav({ name: "saved game.sav", bytes: savBytes });
		const extractor = archive.createAREExtractor();
		const source = createSavedResourceSource(archive, compression, extractor);
		// Interface.cpp:2552–2569: EE stores the WMP in SAV. Classic uses the loose slot WMP.
		// CAMPAIGN-1: a save names its campaign (Game.h:275), and with that its map.
		const saved = readCampaign(
			gameData.loadTable("campaign", true),
			gam.enhancedHeader?.currentCampaign,
		);
		const mapRef =
			saved?.worldMap ?? (boot.campaign ? boot.homeCampaign.maps : getWorldMapNames())[0];
		const mapBytes = gamOptions.enhancedEdition
			? (archive.getBytesSync(`${mapRef}.wmp`, compression) ??
				scheduler.getBytesSync(mapRef, extToType("wmp")))
			: wmpBytes;
		if (!mapBytes) throw new Error(`Saved world map ${mapRef}.wmp not found`);
		const newWorldMap = readCampaignWorldMap(mapBytes, mapRef);
		game.services.loadProgress?.(20); // Interface.cpp:2598 — the WMP is open, the SAV unpack starts
		const currentArea = loadedGameArea(gam);
		const areaType = extToType("are");
		const areaBytes =
			source.getResource(currentArea, areaType)?.data ??
			scheduler.getBytesSync(currentArea, areaType);
		if (!areaBytes) throw new Error(`Saved area ${currentArea}.are not found`);
		// No area decode here: `Interface::LoadGame` (:2512–2625) opens GAM, SAV and WMP and
		// decodes the *roster*; the active ARE is first read by `Game::ChangeMap` when the
		// game control enters (:847–854). A bare `parseAreEntities(...)` used to sit here and
		// threw its result away — 0.71 ms of a 210 ms load on AR0602 (LI57-1, rule 21).
		// Every read above is archive-local and cannot be poisoned by the outgoing session;
		// from here on the reads go through the cache/search path, so the prologue must run
		// first — it drops the previous SAV source and clears the saved lookups (PR57-1).
		if (!gam.party.length) {
			// Not a refusal: the roster is the NPC list (PR57-2).
			logger.message("SaveGame", "Saved game carries no PC records; loading its NPC roster");
		}
		enterCampaign(saved?.name ?? "");
		resetForLoad();
		const [party, actors, auxiliary] = await Promise.all([
			loadGamActors(gam.party, "Party", true),
			loadGamActors(gam.npcs, "Campaign", false),
			readSaveAux(archive),
		]);

		requireActiveLoad("save");
		// Interface.cpp:2609–2610 — stop every ambient before the new game is published; the
		// previous game's bed otherwise plays under the loading screen (found-issues M3, r2092).
		getAmbientManager()?.reset?.();
		importSavedGame(game, gam, party, actors, currentArea, {
			saveAsOriginal: config.SaveAsOriginal,
			versionOverride,
		});
		// GemRB extracts the save into CachePath, so files written there later (SwapoutArea,
		// SaveStore) replace the saved ones. The SAV source sits right behind the cache.
		const searchPath = scheduler.rm.searchPath;
		searchPath.splice(searchPath.findIndex((s) => s.getDescription() === "Cache") + 1, 0, source);
		boot.saveSource = source;
		boot.runningSave = archive;
		game.services.saveGameAREExtractor = extractor;
		cache.clearSavedResourceLookups();
		gameData.stores.clear();
		++boot.auxLoad;
		boot.tlkImporter.overrideTlk = auxiliary;
		publishWorldMap(newWorldMap);
		game.services.loadProgress?.(70); // Interface.cpp:2617 — strings->OpenAux() done
		return gam;
	}
	return { loadSavedGame, loadCampaignTemplate };
}
