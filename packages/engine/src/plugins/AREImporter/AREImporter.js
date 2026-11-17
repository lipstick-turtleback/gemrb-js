// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/AREImporter/AREImporter.cpp plugins/AREImporter/AREImporter.h
// Purpose: Decode area geometry, entities, encounters, and persistent exploration.
// Readiness: 100% (ported)
// Priority: wave 1; target packages/core/src/formats/are.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode lives in @grb/core parseAre/parseAreEntities; this module mounts
// the parsed record onto a faithful engine Map, mirroring AREImporter.cpp GetMap and
// Game::LoadArea's actor placement. Unverified, mechanically translated. Actor CREs are
// resolved through GameData (the CREImporter); position/orientation come from the ARE
// actor stub, not the CRE.

import { AreaAnimation } from "../../core/AreaAnimation.js";
import { AreaMap } from "../../core/Map.js";
import { Point } from "../../core/Region.js";

/**
 * GetMap (AREImporter.cpp) — build an engine Map from a parsed ARE record
 * `{ name, header, entities }`. Actors are resolved via gameData.getCreature and placed
 * at their ARE stub position/orientation. tileMap/searchMap may be null until the WED
 * boot step (fog/searchmap degrade gracefully).
 */
export function importArea(record, deps = {}) {
	if (!record) return null;
	const { name, header, entities } = record;
	const { gameData, game, tileMap = null, searchMap = null, hasFeature } = deps;
	const map = new AreaMap(name, tileMap, {
		area: header,
		areaEntities: entities,
		searchMap,
		gameData,
		game,
		hasFeature,
		AreaType: header.areaType ?? 0,
		// boot-injected map seams (UpdateActorState / gameControl / scriptRuntime)
		...(deps.mapServices ?? {}),
	});

	// ARE-placed actors (AREImporter.cpp GetActor; Game::LoadArea). Embedded-CRE and
	// schedule/difficulty filtering are later boot steps; load every stub's CRE now.
	// The area entry's non-empty script slots override the CRE's (AREImporter.cpp:1172–1176).
	const scriptSlots = { override: 0, specifics: 2, class: 4, race: 5, general: 6, default: 7 };
	for (const ent of entities.actors ?? []) {
		if (!ent.creResRef) continue;
		const actor = gameData?.getCreature?.(ent.creResRef);
		if (!actor) continue;
		actor.creResRef = ent.creResRef;
		actor.setPos(ent.pos);
		actor.setOrientation(ent.orientation, false);
		actor.HomeLocation = { x: ent.pos.x, y: ent.pos.y };
		if (ent.dialog) actor.setDialog(ent.dialog); // AREImporter.cpp:1170 SetDialog
		if (actor.services.scriptRuntime) {
			for (const [kind, slot] of Object.entries(scriptSlots)) {
				const ref = ent.scripts?.[kind];
				if (ref && ref.toUpperCase() !== "NONE") actor.setScript(ref, slot);
			}
		}
		map.addActor(actor, false);
	}

	// The area's own script runs from the last slot (AREImporter.cpp:1507–1512).
	if (
		map.services.scriptRuntime &&
		header.scriptName &&
		header.scriptName.toUpperCase() !== "NONE"
	) {
		map.setScript(header.scriptName, 7 /* MAX_SCRIPTS - 1 */);
	}

	// Entrances (AddEntranceToMap).
	for (const e of entities.entrances ?? []) {
		map.entrances.push({ name: e.name, pos: e.pos, face: e.face });
	}

	// Area animations (AREImporter.cpp:1184 GetAreaAnimation → Map.AddAnimation,
	// height-ordered). The BAM frame pipeline (InitAnimation/AnimationFactory) is
	// the render-fidelity milestone; the host renders the BAM cycle directly from
	// these records meanwhile.
	for (const a of entities.animations ?? []) {
		const anim = new AreaAnimation();
		anim.Name = a.name;
		anim.BAM = a.bamResRef;
		anim.PaletteRef = a.paletteRef;
		anim.Pos = new Point(a.pos.x, a.pos.y);
		anim.appearance = a.appearance;
		anim.sequence = a.sequence;
		anim.frame = a.frame;
		anim.flags = a.flags;
		anim.originalFlags = a.flags;
		anim.height = a.height;
		anim.transparency = a.transparency;
		anim.startFrameRange = a.startFrameRange;
		anim.skipcycle = a.skipCycle;
		anim.startchance = a.startChance;
		map.addAnimation(anim);
	}
	return map;
}
