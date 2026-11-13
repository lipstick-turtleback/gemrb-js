// SPDX-License-Identifier: GPL-2.0-or-later
// Game.cpp registry and current-area slice. ARE loading and area-entry
// side effects are injected until their respective engine ports land.

import { IE } from "../includes/ie_stats.js";
import { bg2TimeStruct, ScriptableType } from "./Core.js";
import { setBits } from "./globals.js";
import { ieVarsMap, RESREF_SIZE } from "./ie_types.js";
import { Journal } from "./Journal.js";
import { Scriptable } from "./Scriptable/Scriptable.js";

const EF_CONTROL = 1; // Interface.h:154
const resref = (name) => name.slice(0, RESREF_SIZE).toLowerCase();
const isAlive = (actor) => !(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD); // Game.cpp:145–151

/** FindPC / FindNPC (Game.cpp:171–205). Party positions are one-based. */
function findRosterActor(actors, selector) {
	const matches =
		typeof selector === "number"
			? (actor) => Number(actor.InParty) === selector
			: (actor) => actor.getScriptName().toLowerCase() === selector.toLowerCase();
	return actors.find(matches) ?? null;
}

export class Game extends Scriptable {
	constructor(services = {}) {
		super(ScriptableType.ST_GLOBAL, services);
		this.gameTime = 0;
		this.realTime = 0;
		this.controlStatus = 0;
		this.expansion = 0;
		// Game.h:238,261 — combat rounds elapsed and the party reputation (×10).
		this.combatCounter = 0;
		this.reputation = 0;
		// Game.h — the party's shared gold pool.
		this.partyGold = 0;
		// "Difficulty Level" config (Interface dictionary); the host sets it.
		this.difficulty = services.difficulty ?? 0;
		this.banterBlockFlag = 0;
		this.banterBlockTime = 0;
		this.nextBored = 0;
		this.kaputz = new ieVarsMap();
		this.pcs = [];
		this.npcs = [];
		this.maps = [];
		this.mapIndex = -1;
		this.currentArea = "";
		this.lastMasterArea = "";
		this.masterAreas = new Set();
		this.time = services.time ?? bg2TimeStruct();
		this.journal = new Journal(this, {
			...services.journalOptions,
			hasFeature: this.svc().hasFeature,
		});

		// Game.cpp:76–84 reads area names from the rows of mastarea.2da.
		const table = services.loadTable?.("mastarea");
		for (let i = (table?.getRowCount() ?? 0) - 1; i >= 0; i--)
			this.setMasterArea(table.getRowName(i));
	}

	/** FindPlayer / InStore / InParty (Game.cpp:161–169,239–258). */
	findPlayer(partyID) {
		return this.pcs.findIndex((actor) => Number(actor.InParty) === partyID);
	}

	inStore(actor) {
		return this.npcs.indexOf(actor);
	}

	/** AddGold (Game.cpp:1414–1427) — clamp at 0; gain/loss feedback is a host seam. */
	addGold(add) {
		if (!add) return;
		const old = this.partyGold;
		this.partyGold = Math.max(0, (this.partyGold | 0) + add);
		if (old < this.partyGold) this.services.goldFeedback?.(this.partyGold - old, true);
		else this.services.goldFeedback?.(old - this.partyGold, false);
	}

	inParty(actor) {
		return this.pcs.indexOf(actor);
	}

	findPC(selector) {
		return findRosterActor(this.pcs, selector);
	}

	findNPC(selector) {
		return findRosterActor(this.npcs, selector);
	}

	/** GetPC (Game.cpp:222–237). A dead actor consumes its array slot too. */
	getPC(slot, onlyAlive = false) {
		const actor = this.pcs[slot];
		return actor && (!onlyAlive || isAlive(actor)) ? actor : null;
	}

	/** GetPartySize (Game.cpp:510–523), GetNPC (Game.cpp:981–987). */
	getPartySize(onlyAlive = false) {
		return onlyAlive ? this.pcs.filter(isAlive).length : this.pcs.length;
	}

	getNPC(index) {
		return this.npcs[index] ?? null;
	}

	/** GetGlobalActorByGlobalID / GetActorByGlobalID (Game.cpp:207–220,2413–2420). */
	getGlobalActorByGlobalID(id) {
		const globalID = id >>> 0;
		const matches = (actor) => actor.getGlobalID() === globalID;
		return this.pcs.find(matches) ?? this.npcs.find(matches) ?? null;
	}

	getActorByGlobalID(id) {
		const globalID = id >>> 0;
		for (const map of this.maps) {
			const actor = map.getActorByGlobalID(globalID);
			if (actor) return actor;
		}
		return this.getGlobalActorByGlobalID(globalID);
	}

	/** FindMap and GetMap(index) (Game.cpp:665–683). */
	findMap(name) {
		const key = resref(name);
		return this.maps.findLastIndex((map) => resref(map.getScriptRef()) === key);
	}

	/** GetMap(resref, change) (Game.cpp:685–715), LoadMap cache check (847–854). */
	getMap(indexOrName, change = false) {
		if (typeof indexOrName === "number") return this.maps[indexOrName] ?? null;
		const name = indexOrName;
		let index = this.findMap(name);
		if (index < 0) {
			const map = this.services.loadMap?.(name, change, this);
			if (!map) return null;
			index = this.addMap(map);
		}
		const map = this.maps[index];
		if (!change) return map;
		this.mapIndex = index;
		this.setMap(map);
		this.currentArea = name;
		if (map.masterArea) this.lastMasterArea = name;
		this.services.enterArea?.(map, this.isDay(), this);
		return map;
	}

	/** MasterArea / SetMasterArea / AddMap (Game.cpp:717–743). */
	masterArea(name) {
		return this.masterAreas.has(resref(name));
	}

	setMasterArea(name) {
		this.masterAreas.add(resref(name));
	}

	addMap(map) {
		if (this.masterArea(map.getScriptRef())) {
			this.maps.unshift(map);
			this.mapIndex++;
			return 0;
		}
		return this.maps.push(map) - 1;
	}

	/** SetControlStatus (Game.cpp:1405–1412). A recognized mode signals even on a no-op. */
	setControlStatus(value, mode) {
		const status = setBits(this.controlStatus, value, mode);
		if (status === null) return false;
		this.controlStatus = status >>> 0;
		this.services.setEventFlag?.(EF_CONTROL);
		return true;
	}

	/** IsDay (Game.cpp:2241–2249). */
	isDay(hour = -1) {
		const daynight = hour === -1 ? this.time.getHour(this.gameTime) : hour % 24;
		return daynight >= 6 && daynight <= 20;
	}

	/** Game.h:490. */
	getGlobal(key, fallback) {
		return this.getLocal(key, fallback);
	}
}
