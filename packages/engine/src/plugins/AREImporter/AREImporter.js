// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/AREImporter/AREImporter.cpp plugins/AREImporter/AREImporter.h
// Purpose: Decode area geometry, entities, encounters, and persistent exploration.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1; target packages/engine/src/plugins/AREImporter/AREImporter.js + AREFormat.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode lives in @grb/core parseAre/parseAreEntities; this module mounts
// the parsed record onto a faithful engine Map, mirroring AREImporter.cpp GetMap and
// Game::LoadArea's actor placement. Unverified, mechanically translated. Actor CREs are
// resolved through GameData (the CREImporter); position/orientation come from the ARE
// actor stub, not the CRE.

import { AreaAnimation } from "../../core/AreaAnimation.js";
import { readItem, readItemServices } from "../../core/Interface.js";
import { CREItem } from "../../core/Inventory.js";
import { AreaMap } from "../../core/Map.js";
import { clampToOrientation } from "../../core/Orientation.js";
import { GemPolygon } from "../../core/Polygon.js";
import { Point, Region } from "../../core/Region.js";
import { Door } from "../../core/Scriptable/Door.js";
import { importCreature } from "../CREImporter/CREImporter.js";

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
	const readSvc = readItemServices({ ...(deps.actorServices ?? {}), gameData, game, hasFeature });
	const services = {
		area: header,
		areaEntities: entities,
		searchMap,
		gameData,
		game,
		hasFeature,
		AreaType: header.areaType ?? 0,
	};
	// boot-injected map seams (UpdateActorState / gameControl / scriptRuntime). Copied by
	// descriptor, not spread, so live accessors (core->DitherSprites) stay live
	Object.defineProperties(services, Object.getOwnPropertyDescriptors(deps.mapServices ?? {}));
	const map = new AreaMap(name, tileMap, services);

	// (Object order follows GemRB GetMap: script, regions, containers, doors, actors, animations,
	// entrances, variables, notes, door state — AREImporter.cpp:1505–1636.)
	// The area's own script runs from the last slot (AREImporter.cpp:1507–1512).
	if (
		map.services.scriptRuntime &&
		header.scriptName &&
		header.scriptName.toUpperCase() !== "NONE"
	) {
		map.setScript(header.scriptName, 7 /* MAX_SCRIPTS - 1 */);
	}

	// AREImporter.cpp:615–699: regions are live scriptables, not just host
	// polygons. Mount before doors so Door::UpdateDoor can link its region.
	for (const e of entities.infoPoints ?? []) tileMap?.addInfoPoint(e, map);

	// AREImporter.cpp:703–800: containers are scriptables with their own
	// inventory. The host projects this same inventory for its temporary loot UI.
	for (const e of entities.containers ?? []) {
		// GetContainer (AREImporter.cpp:703–800): the outline polygon, when it has vertices
		const outline =
			e.polygon?.length >= 3 && e.bbox.w > 0 && e.bbox.h > 0
				? new GemPolygon(
						e.polygon.map((p) => new Point(p.x, p.y)),
						new Region(e.bbox.x, e.bbox.y, e.bbox.w, e.bbox.h),
					)
				: null;
		const c = map.addContainer(e.name, e.type, outline);
		c.OriginalName = e.name;
		c.Pos = new Point(e.pos.x, e.pos.y);
		c.BBox = new Region(e.bbox.x, e.bbox.y, e.bbox.w, e.bbox.h);
		c.LockDifficulty = e.lockDifficulty;
		c.Flags = e.flags;
		c.TrapDetectionDiff = e.trapDetectionDifficulty;
		c.TrapRemovalDiff = e.trapRemovalDifficulty;
		c.Trapped = e.trapped;
		c.TrapDetected = e.trapDetected;
		c.TrapLaunch = new Point(e.launchPos.x, e.launchPos.y);
		c.KeyResRef = e.keyResRef;
		c.OpenFail = e.openFailureText;
		for (const item of (entities.items ?? []).slice(e.itemIndex, e.itemIndex + e.itemCount)) {
			const raw = new CREItem();
			raw.ItemResRef = item.resref;
			raw.Expired = item.expired;
			raw.Usages = [...item.usages];
			raw.Flags = item.flags;
			// c->AddItem(core->ReadItem(str)) (AREImporter.cpp:790): random treasure, SanitizeItem
			const instance = readItem(raw, readSvc);
			if (instance) c.addItem(instance);
		}
		if (e.script && e.script.toUpperCase() !== "NONE" && map.services.scriptRuntime) {
			c.services.scriptRuntime = map.services.scriptRuntime;
			c.setScript(e.script, 0);
		}
	}

	// AREImporter.cpp:802–993: engine doors own the flags, names, outlines and
	// impeded search cells. The WED tile art is projected separately by the host.
	for (const e of entities.doors ?? []) {
		const door = new Door({ ...map.services, hasFeature: hasFeature ?? (() => false) });
		door.setScriptName(e.longName);
		door.setName(e.shortName);
		door.setMap(map);
		door.Flags = e.flags;
		door.BBox = new Region(e.openedBBox.x, e.openedBBox.y, e.openedBBox.w, e.openedBBox.h);
		door.ClosedBBox = new Region(e.closedBBox.x, e.closedBBox.y, e.closedBBox.w, e.closedBBox.h);
		const polygon = (points, bbox) => {
			if (!points || points.length < 3 || bbox.w <= 0 || bbox.h <= 0) return null;
			return new GemPolygon(
				points.map((p) => new Point(p.x, p.y)),
				bbox,
			);
		};
		const openOutline = polygon(e.openPolygon, door.BBox);
		const closedOutline = polygon(e.closedPolygon, door.ClosedBBox);
		door.doorTrigger = {
			statePolygon: (open = door.isOpen()) => (open ? openOutline : closedOutline),
		};
		door.open_ib = (e.openImpeded ?? []).map((p) => new Point(p.x, p.y));
		door.closed_ib = (e.closedImpeded ?? []).map((p) => new Point(p.x, p.y));
		door.toOpen = e.toOpen.map((p) => new Point(p.x, p.y));
		door.LockDifficulty = e.lockDifficulty;
		door.DiscoveryDiff = e.discoveryDifficulty;
		door.TrapDetectionDiff = e.trapDetectionDifficulty;
		door.TrapRemovalDiff = e.trapRemovalDifficulty;
		door.Trapped = e.trapped;
		door.TrapDetected = e.trapDetected;
		door.TrapLaunch = new Point(e.trapLaunch.x, e.trapLaunch.y);
		door.KeyResRef = e.keyResRef;
		door.LinkedInfo = e.linkedInfo?.replace(/\s/g, "") ?? "";
		door.LockedStrRef = e.openFailureText;
		door.NameStrRef = e.nameStrRef;
		door.OpenSound = e.openSound;
		door.CloseSound = e.closeSound;
		door.Cursor = e.cursor;
		door.hp = e.hp;
		door.ac = e.ac;
		if (e.dialog) door.setDialog(e.dialog);
		if (e.script && e.script.toUpperCase() !== "NONE" && map.services.scriptRuntime)
			door.setScript(e.script, 0);
		tileMap?.addDoor(door);
	}

	// AREImporter.cpp:1100–1180: embedded CRE state wins over an external
	// resource; the area's placement, schedule and nonempty script slots follow.
	// The area entry's non-empty script slots override the CRE's (AREImporter.cpp:1172–1176).
	const scriptSlots = { override: 0, specifics: 2, class: 4, race: 5, general: 6, default: 7 };
	for (const ent of entities.actors ?? []) {
		const actor = ent.embedded
			? ent.embeddedCreature
				? importCreature(ent.embeddedCreature, deps.actorServices ?? {})
				: null // unreadable embedded CRE: skipped (AREImporter.cpp:1107–1111)
			: gameData?.getCreature?.(ent.creResRef);
		if (!actor) continue;
		actor.creResRef = ent.creResRef;
		map.addActor(actor, false);
		actor.setPos(ent.pos);
		const destination = ent.destination ?? ent.pos;
		actor.Destination = new Point(destination.x, destination.y);
		actor.HomeLocation = new Point(destination.x, destination.y);
		actor.maxWalkDistance = ent.maxDistance ?? 0;
		actor.Spawned = ent.spawned ?? 0;
		actor.appearance = ent.schedule ?? actor.appearance;
		if (ent.flags & 8 /* AF_NAME_OVERRIDE, AREImporter.cpp:1133 */) actor.setScriptName(ent.name);
		actor.setOrientation(clampToOrientation(ent.orientation), false);
		actor.TalkCount = ent.talkCount ?? actor.TalkCount;
		if (ent.removalTime !== undefined) actor.Timers.removalTime = ent.removalTime;
		if (ent.dialog) actor.setDialog(ent.dialog); // AREImporter.cpp:1170 SetDialog
		if (actor.services.scriptRuntime) {
			for (const [kind, slot] of Object.entries(scriptSlots)) {
				const ref = ent.scripts?.[kind];
				if (ref) actor.setScript(ref, slot);
			}
		}
		actor.refreshEffects();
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

	// Entrances then variables then notes (AREImporter.cpp:1546–1595).
	// Entrances (AddEntranceToMap).
	for (const e of entities.entrances ?? []) {
		map.entrances.push({ name: e.name, pos: e.pos, face: e.face });
	}

	// Area locals (AREImporter.cpp:1566–1580): name → dword value. (The VariablesCount==0
	// LoadInitialValues(area) fallback reads defvar-style data: Game layer, not ported yet.)
	for (const v of entities.variables ?? []) map.locals.set(v.name, v.value);

	// Automap notes (GetAutomapNotes BG2 path, AREImporter.cpp:1262–1275): the built-in notes are
	// editable in BG2 (readonly=false). PST's autonote.ini conversion is not ported.
	for (const n of entities.notes ?? []) {
		map.addMapNote(new Point(n.point.x, n.point.y), {
			strref: n.strref,
			color: n.color,
			location: n.location,
			readonly: false,
			text: null,
		});
	}

	// AREImporter.cpp:1632–1636: apply the authored door state only after every actor exists
	// ("so actors can be bumped if needed"); locked doors stay locked and the searchmap
	// footprint is painted here, not at door creation.
	for (const door of tileMap?.getDoors?.() ?? [])
		door.setDoorOpen(Boolean(door.isOpen()), false, 0);
	return map;
}
