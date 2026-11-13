// SPDX-License-Identifier: GPL-2.0-or-later
// Map.cpp actor and scriptable registry slice.

import { ScriptableType } from "./Core.js";
import { GFFlags } from "./globals.js";
import { RESREF_SIZE } from "./ie_types.js";
import { IF, Scriptable } from "./Scriptable/Scriptable.js";

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const mustSave = (actor) => !actor.InParty && !(actor.getInternalFlag() & IF.FROMGAME); // Map.cpp:178–186, Actor.cpp:6332–6337

export class AreaMap extends Scriptable {
	constructor(name, tileMap, services = {}) {
		super(ScriptableType.ST_AREA, services);
		this.setScriptName(name);
		this.setMap(this);
		this.tileMap = tileMap;
		this.actors = [];
		this.masterArea = services.masterArea ?? false;
		// Map.h — the area type flags (AT_*), loaded from the ARE header.
		this.AreaType = services.AreaType ?? 0;
	}

	/** GetScriptRef (Map.h:434). */
	getScriptRef() {
		return this.getScriptName().slice(0, RESREF_SIZE);
	}

	getTileMap() {
		return this.tileMap;
	}

	/** AddActor (Map.cpp:1742–1753). */
	addActor(actor, init) {
		actor.AreaName = this.getScriptName();
		if (!this.actors.includes(actor)) this.actors.push(actor);
		if (init) {
			actor.setMap(this);
			this.services.markVisited?.(actor, this);
		}
	}

	/** GetActor name and index overloads (Map.cpp:1969–1985,2084–2096). */
	getActor(indexOrName, flagsOrAny) {
		if (typeof indexOrName === "string") {
			return (
				this.actors.findLast(
					(actor) => sameName(actor.getScriptName(), indexOrName) && actor.validTarget(flagsOrAny),
				) ?? null
			);
		}
		return (flagsOrAny ? this.actors : this.actors.filter(mustSave))[indexOrName] ?? null;
	}

	/** GetActorCount (Map.cpp:1987–1999). */
	getActorCount(any) {
		return any ? this.actors.length : this.actors.filter(mustSave).length;
	}

	/** GetActorByScriptName (Map.cpp:2184–2192). This lookup scans forwards. */
	getActorByScriptName(name) {
		return this.actors.find((actor) => sameName(actor.getScriptName(), name)) ?? null;
	}

	/** GetActorByGlobalID (Map.cpp:1859–1870). */
	getActorByGlobalID(id) {
		return id ? (this.actors.find((actor) => actor.getGlobalID() === id) ?? null) : null;
	}

	/** GetScriptableByGlobalID (Map.cpp:1797–1857). */
	getScriptableByGlobalID(id) {
		if (!id) return null;
		const matches = (entity) => entity.getGlobalID() === id;
		return (
			this.getActorByGlobalID(id) ??
			this.tileMap?.getInfoPoints().find(matches) ??
			this.tileMap?.getContainers().find(matches) ??
			this.tileMap?.getDoors().find(matches) ??
			(this.getGlobalID() === id ? this : null)
		);
	}

	/** GetScriptableByDialog (Map.cpp:2098–2126). */
	getScriptableByDialog(name) {
		const matches = (entity) => sameName(entity.getDialog(), name);
		const actor = this.actors.find(matches);
		if (actor || !this.svc().hasFeature(GFFlags.INFOPOINT_DIALOGS)) return actor ?? null;
		return (
			this.tileMap?.getInfoPoints().find(matches) ?? this.tileMap?.getDoors().find(matches) ?? null
		);
	}

	// Map.cpp fog, search map, and PST item-dialog implementations land separately.
	isExplored(pos) {
		return this.services.isExplored?.(pos) ?? false;
	}

	isVisibleLOS(from, to) {
		return this.services.isVisibleLOS?.(from, to) ?? false;
	}

	getItemByDialog(name) {
		return this.services.getItemByDialog?.(name) ?? null;
	}
}
