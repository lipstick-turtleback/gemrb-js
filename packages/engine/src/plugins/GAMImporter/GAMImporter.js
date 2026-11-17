// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/GAMImporter/GAMImporter.cpp plugins/GAMImporter/GAMImporter.h
// Purpose: GAMImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1; target packages/core/src/formats/gam.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { clampToOrientation } from "../../core/Orientation.js";

/**
 * Apply a new-game GAM template to a fresh Game. GAMImporter.cpp:76–225,
 * 459–503. The caller resolves each CRE before calling: loading a saved party
 * needs the separate PCStats/embedded-CRE restore path and is deliberately
 * rejected here, not mistaken for a new game.
 */
export function importCampaignTemplate(game, gam, actors) {
	if (game.maps.length || game.pcs.length || game.npcs.length)
		throw new Error("Campaign template requires a fresh game");
	if (gam.party.length) throw new Error("Campaign template contains a saved party");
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
	game.anotherArea = gam.lastMasterArea;
	game.controlStatus = gam.controlStatus;
	game.expansion = gam.expansion;
	game.realTime = gam.realTime;
	for (const [name, value] of gam.globals) game.locals.set(name, value);
	for (const entry of gam.journal) game.journal.appendLoadedEntry(entry);
	for (const [index, record] of gam.npcs.entries()) {
		const actor = actors[index];
		if (!actor) continue; // missing CRE is reported by the resource loader
		actor.creResRef = record.creResRef;
		actor.setPos(record.pos, true);
		actor.Destination.x = record.pos.x;
		actor.Destination.y = record.pos.y;
		actor.AreaName = record.area;
		actor.setOrientation(clampToOrientation(record.orientation), false);
		actor.TalkCount = record.talkCount;
		actor.Modal.State = record.modalState;
		actor.createStats(); // GAMImporter.cpp:500 PCStats; quick-slot restore remains pending.
		game.addNPC(actor);
	}
}
