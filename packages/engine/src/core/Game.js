// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Game.cpp core/Game.h
// Purpose: Party state, area orchestration, time, scripted events, and rest.
// Readiness: 99% (partial)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Game.cpp world, registry and current-area slices.

import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags, setBits, TIMEOFDAY, timeOfDay } from "@gemrb-js/formats/core/globals.js";
import { ieVarsMap, RESREF_SIZE, scriptNameEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import { clampToOrientation } from "@gemrb-js/formats/core/Orientation.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { shaderTint } from "@gemrb-js/formats/core/Video/Pixels.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { HCStrings } from "../includes/strrefs.js";
import { AREA_TYPE } from "./../plugins/AREImporter/AREFormat.js";
import { defaultTimeStruct, distance, ScriptableType } from "./Core.js";
import { FT, GUIColors, isInvalidStrRef } from "./DisplayMessage.js";
import { moveBetweenAreasCore } from "./GameScript/GSUtils.js";
import { DF_FREEZE_SCRIPTS, DF_IN_CONTAINER, DF_IN_DIALOG } from "./GUI/GameControlDefs.js";
import {
	EventFlags,
	getAudioPlayback,
	getConfig,
	getDictionary,
	getFirstSelectedPC as interfaceGetFirstSelectedPC,
	SlotTable,
} from "./Interface.js";
import { IE_INV_ITEM } from "./Inventory.js";
import { Journal } from "./Journal.js";
import { P_FADE, P_GROW, Particles, SP_PATH, SP_SPAWN, SP_TYPE, SPARK_COLOR } from "./Particles.js";
import { PathFinderScheduler } from "./PathFinderScheduler.js";
import { castOnRest, missingHP } from "./Rest.js";
import { MAX_LEVEL, Verbal } from "./Scriptable/Actor.js";
import {
	IF,
	MAX_TRAVELING_DISTANCE,
	SCR,
	Scriptable,
	TRIGGER,
	TriggerEntry,
} from "./Scriptable/Scriptable.js";
import { GAMVersion } from "./versions.js";

const EF_TEXTSCREEN = 8192; // Interface.h:169
const EF_CONTROL = 1; // Interface.h:156
export const EF_SELECTION = 128; // Interface.h:163
const MAX_MAPS_LOADED = 1; // Game.cpp:67
const FAMILIAR_SLOTS = 9; // Game.h:228 — `ResRef Familiars[9]`
const WB_HASWEATHER = 0x200; // Game.h:97
const WB_LIGHTNINGMASK = 0xc0; // Game.h:95
const WB_INCREASESTORM = 0x100; // Game.h:96
// defsounds.h:32–36
const DS_RAIN = 20;
const DS_SNOW = 21;
const DS_LIGHTNING1 = 22;
const DS_LIGHTNING2 = 23;
const DS_LIGHTNING3 = 24;
const regeneration = { name: "State:Regenerating", opcode: -1 };
export const ProtagonistMode = Object.freeze({ No: 0, Yes: 1, Team: 2 }); // Game.h:48–52
export const GAME_TOB = 5; // Game.h:198 (expansion types)
export const ENP = Object.freeze({ CanMove: 1, OnlySelect: 2, Familiars: 4 }); // Game.h:61–65
export const SX = Object.freeze({ DIVIDE: 1, CR: 2, COMBAT: 4 }); // ShareXP flags (Game.h:38–40)
export const BESTIARY_SIZE = 260; // Game.h:35
/** RestChecks (Game.h:100–107). */
export const RestChecks = Object.freeze({
	NoCheck: 0,
	Area: 1,
	Scattered: 2,
	InControl: 4,
	Enemies: 8,
	NoRepeats: 16,
});
const restMovieAreaMask = AREA_TYPE.CITY | AREA_TYPE.FOREST | AREA_TYPE.DUNGEON;
// Global tint colors (Game.cpp:2277–2279).
const DREAM_TINT = new Color(0xf0, 0xe0, 0xd0, 0x10); // light brown scale
const NIGHT_TINT = new Color(0x80, 0x80, 0xe0, 0x40); // dark, bluish
const DUSK_TINT = new Color(0xe0, 0x80, 0x80, 0x40); // dark, reddish
// The light outdoors, as the original engine has it (DAYLIGHT-1): it changes within the hours of dawn and dusk.
const DAWN_HOUR = 6;
const DUSK_HOUR = 21;
const DAY_LIGHT = [255, 255, 255];
const DAWN_LIGHT = [180, 200, 255];
const DUSK_LIGHT = [255, 200, 200];
const NIGHT_LIGHT = [128, 128, 224]; // upstream's NightTint: the original's 100, 100, 200 is hard to see in
const LIGHT_STEPS = 64; // in an hour of the game; each new light shades every picture anew
const AF_DREAM = 8; // Map.h:60
const AT_PST_DAYNIGHT = 0x400; // Map.h:77
const WB_RAIN = 1; // Game.h:79
const WB_SNOW = 2; // Game.h:80

/** A light between two others. */
function lightBetween(from, to, share) {
	const [r, g, b] = from.map((value, i) => Math.round(value + (to[i] - value) * share));
	return new Color(r, g, b, 0x40);
}

/** Has this area a light that follows the clock? (Game.cpp:2287–2291) */
function followsTheClock(game, map) {
	const outdoorDayNight = AREA_TYPE.OUTDOOR | AREA_TYPE.DAYNIGHT;
	if ((map.AreaType & (outdoorDayNight | AREA_TYPE.EXTENDED_NIGHT)) === outdoorDayNight)
		return true;
	return Boolean(map.AreaType & AT_PST_DAYNIGHT && game.svc().hasFeature(GFFlags.PST_STATE_FLAGS));
}

const learnedAndMemorized = 2 | 8; // LS_LEARN | LS_MEMO (Spellbook.h:34–36).
const healedMessage = { name: "Protection:String", opcode: -1 };
const disableRest = { name: "DisableRest", opcode: -1 };
const AF_TUTORIAL = 2; // Map.h:57–58
const AF_DEADMAGIC = 4;
const PST_REST_PERM = 38587; // ie_types.h:53–54
const PST_REST_NOT_HERE = 34601;
const resref = (name) => name.slice(0, RESREF_SIZE).toLowerCase();
/** IsAlive (Game.cpp:145–151) — not dead (petrified counts as alive). */
const isAlive = (actor) => !(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);

/**
 * FindPC / FindNPC (Game.cpp:171–205). Party positions are one-based. A selector that is
 * already a roster member is returned as-is: upstream has two `GetSelectedPCSingle`
 * overloads — the party index (`Game.cpp:550–553`) and the Actor (`:555–564`) — and this
 * port's getter mirrors the second, so the upstream-shaped call
 * `game->FindPC(game->GetSelectedPCSingle())` (GUIScript.cpp:10392) hands this function an
 * Actor. Without the branch it threw `selector.toLowerCase is not a function`
 * (r2208, R20-MAGIC-06).
 */
function findRosterActor(actors, selector) {
	if (selector && typeof selector === "object") return actors.includes(selector) ? selector : null;
	const matches =
		typeof selector === "number"
			? (actor) => Number(actor.InParty) === selector
			: (actor) => scriptNameEquals(actor.getScriptName(), String(selector));
	return actors.find(matches) ?? null;
}

// PST maze layout (Game.h:138–165). sizeof(maze_entry) is 28: five ieDwords, an ieWord, two
// alignment bytes, then the trailing ieDword. sizeof(maze_header) is 14 ieDwords = 56.
export const MAZE_MAX_DIM = 8;
export const MAZE_ENTRY_COUNT = MAZE_MAX_DIM * MAZE_MAX_DIM;
export const MAZE_ENTRY_SIZE = 28;
export const MAZE_HEADER_SIZE = 56;
export const MAZE_DATA_SIZE = MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE + MAZE_HEADER_SIZE;
export const MAZE_DATA_SIZE_HARDCODED = 1720;

export class Game extends Scriptable {
	/**
	 * The rest-until-healed marker. Upstream writes 99 into the shared dictionary and
	 * restores it after the loop (`Game.cpp:1981`, `:1986`), so AdvanceTime's
	 * `healOnly` (:1440) reads it from there. The port's `getDictionary` service is a
	 * getter seam (key, default) with no writer, so the marker lives in this flag and
	 * `advanceTime` consults both. Nothing else reads the key (only `:1440` does).
	 */
	#restHealOnly = false;
	#dreamWithoutAreaWarned = false;

	constructor(services = {}) {
		super(ScriptableType.ST_GLOBAL, services);
		this.#initGame(services);
	}

	/**
	 * A fresh Game's field set (Game.cpp:69–130). One method because {@link Game#reset} builds the same state in the same
	 * object, where upstream makes a new one (Interface.cpp:2613; `game.reset()`, :2496): decisions.md 2026-12-16.
	 * `isOver` (port addition, GAMEGONE-1): the player has left the game, where upstream has no Game object any more.
	 *
	 * One instance, since every service, actor and the script runtime hold it by reference.
	 */
	#initGame(services) {
		this.isOver = false;
		// Interface.cpp:2735–2805. Resource-free games may configure inventory manually.
		const slots = services.gameData?.loadTable?.("slottype", true);
		this.slotTable =
			typeof slots?.getRowCount === "function" ? new SlotTable(slots, this.svc().hasFeature) : null;
		this.pathFinderScheduler = services.pathFinderScheduler ?? new PathFinderScheduler();
		this.gameTime = 0;
		this.weatherBits = 0; // Game.h:259
		// Game.cpp:73–74: the screen-wide weather particle system
		const config = getConfig();
		this.weather = new Particles(200, {
			game: this,
			loadTable: (name) => services.gameData?.loadTable?.(name, true) ?? null,
		});
		this.weather.setRegion(0, 0, config?.Width ?? 640, config?.Height ?? 480);
		this.realTime = 0;
		this.controlStatus = 0;
		this.expansion = 0;
		// Game.h:276,284 — familiar ownership/block (IWDEE).
		this.FamiliarOwner = 0;
		this.familiarBlock = false;
		// Game.h:238–261 — recent combat, party limits and reputation (×10).
		this.combatCounter = 0;
		this.partyAttack = false;
		// Port addition (debugging aid): who last set PartyAttack ({ attacker, target, time }).
		this.lastPartyAttack = null;
		this.stateOverrideFlag = 0;
		this.stateOverrideTime = 0;
		this.protagonistMode = ProtagonistMode.Yes;
		// Port addition: an area whose own script handles a fallen party (set by EnterGame, "" = none).
		this.scriptedDefeatArea = "";
		this.partySizeLimit = 6;
		this.silentTicks = 0;
		this.eventHandler = null;
		this.eventTimer = 0;
		this.keepTimedEvent = false;
		this.timestopper = null;
		this.timestopEnd = 0;
		this.beasts = new Array(BESTIARY_SIZE).fill(0); // Game.h:236 — bestiary flags
		this.formations = new Array(5).fill(0); // Game.h:256 — Formations[5]
		this.whichFormation = 0; // Game.h:255 — 0-4 index into formations
		this.hasInfra = false; // Game.h:283 — party infravision
		this.reputation = 0;
		// Game.h — the party's shared gold pool.
		this.partyGold = 0;
		// "Difficulty Level" config. Upstream has no Game field: every reader goes through
		// `GetDictionary()["Difficulty Level"]` (Actor.cpp:1603–1604) and a load never touches
		// that dictionary (Interface.cpp:2512–2629). The port keeps a field for the trigger and
		// config readers, so it is seeded from the same store on every (re)construction —
		// otherwise a load zeroed the player's setting (R15-2, r2105).
		this.difficulty = Number(services.getDifficulty?.() ?? services.difficulty ?? 0);
		this.banterBlockFlag = 0;
		this.banterBlockTime = 0;
		this.nextBored = 0;
		this.kaputz = new ieVarsMap();
		this.pcs = [];
		this.selected = []; // Game.h — selected actors
		this.selectedSingle = 1; // Game.h:246 — SelectedSingle defaults to 1 (the first PC)
		this.crtable = null; // Game.h — moncrate.2da
		// Game.cpp:86–97 — restmov.2da fills three eight-entry tables at construction:
		// restmovies (column 0), daymovies (1) and nightmovies (2). Every slot starts
		// as "********" (upstream's std::fill), so a game without the table keeps the
		// law well-formed instead of returning undefined.
		this.restmovies = new Array(8).fill("********");
		this.daymovies = new Array(8).fill("********");
		this.nightmovies = new Array(8).fill("********");
		{
			const restmov =
				services.gameData?.loadTable?.("restmov", true) ?? services.loadTable?.("restmov");
			if (restmov) {
				// Marked port decision: upstream loops all eight rows unconditionally, so a
				// short table would write its `*` default into the remaining slots. Real
				// restmov.2da always has eight rows; for a short or absent table the port
				// keeps the inert "********" fill instead of the importer's placeholder.
				const rows = Math.min(8, restmov.getRowCount());
				for (let i = 0; i < rows; i++) {
					this.restmovies[i] = restmov.queryField(i, 0);
					this.daymovies[i] = restmov.queryField(i, 1);
					this.nightmovies[i] = restmov.queryField(i, 2);
				}
			}
		}
		this.planepositions = []; // Game.h — plane location entries (GAMLocationEntry)
		this.savedpositions = []; // Game.h:219 — saved location entries (GAMLocationEntry)
		this.npcs = [];
		this.familiars = new Array(9).fill(""); // Game.h:228 — ResRef Familiars[9]
		this.maps = [];
		this.mapIndex = -1;
		this.currentArea = "";
		this.worldMapArea = "";
		this.loadMos = "";
		this.anotherArea = "";
		this.lastMasterArea = "";
		this.masterAreas = new Set();
		this.currentWorldMap = ""; // Game.h:274 — ResRef CurrentWorldMap
		this.currentCampaign = ""; // Game.h:275 — ResRef CurrentCampaign (eg. "SOD")
		this.randomEncounterArea = ""; // Game.h:273 — ResRef RandomEncounterArea
		this.randomEncounterEntry = ""; // Game.h:277 — set by script, read by world-map travel
		this.version = GAMVersion.GemRB; // Game.h:234 — the GAM version (IWD/IWD2 difficulty triggers)
		this.currentLink = 0; // Game.h:260 — CurrentLink
		this.npcAreaViewed = 0; // Game.h:258 — NPCAreaViewed
		this.npclevels = []; // Game.h:222 — vector<vector<ResRef>> npclevels
		this.zoomLevel = 100; // Game.h:264 — ee-style zoom (100 = default)
		this.hofMode = false; // Game.h:286 — HOFMode (read by Actor/Map spawn logic)
		this.time = services.time ?? defaultTimeStruct();
		this.journal = new Journal(this, {
			...services.journalOptions,
			hasFeature: this.svc().hasFeature,
		});

		this.readCampaignTables();
		this.loadCRTable(); // Game.cpp:118 — without it no kill of IWD2 gave experience (CRTABLE-2)
	}

	/** What the constructor reads from tables; again when a script moves the party to another campaign (CAMPAIGN-1). */
	readCampaignTables() {
		const { services } = this;
		// Game.cpp:76–84 reads area names from the rows of mastarea.2da.
		const table = services.loadTable?.("mastarea");
		for (let i = (table?.getRowCount() ?? 0) - 1; i >= 0; i--)
			this.setMasterArea(table.getRowName(i));

		// Game.cpp:99–115 — loading npc starting levels. Rows keep the row name at
		// index 0 followed by the table cells. (The ToB "npclvl25" swap keys off
		// Expansion, which is still 0 while the Game is constructed, as upstream.)
		this.npclevels = [];
		const levels = services.loadTable?.("npclevel");
		if (levels) {
			const cols = levels.getColumnCount();
			for (let i = 0; i < levels.getRowCount(); i++) {
				const row = [levels.getRowName(i)];
				for (let j = 0; j < cols; j++) row.push(levels.queryField(i, j));
				this.npclevels.push(row);
			}
		}
	}

	/**
	 * Interface::QuitGame's `game.reset()` (Interface.cpp:2496) and Interface::LoadGame's
	 * `game = std::move(newGame)` (:2613), as an in-place re-initialization: every holder of
	 * `game` (the boot services, each actor's `services.game`, the script runtime, the save
	 * manager) keeps its reference, so a quit or a second load can never leave half the
	 * engine pointing at a discarded object. `resetScriptableState()` restores the Scriptable
	 * half (scripts, locals, action queue, position) exactly as a freshly constructed Game
	 * would have it. The time *table* stays injected (`services.time`, the gametime.2da
	 * struct) — LoadGame keeps it too; it replaces the calendar object instead, which boot's
	 * `resetForLoad` does.
	 */
	reset() {
		// Port addition (STENCILFREE-1): the maps' picture buffers go with them (Game.cpp:126–128).
		for (const map of this.maps) map.releaseBuffers?.();
		this.resetScriptableState();
		this.#initGame(this.services);
		// Game.cpp:69–72 — a freshly constructed Game arms `core->GlobalScript`
		// (`SetScript(core->GlobalScript, 0)`), and the in-place reset is what stands in for that
		// constructor on a load. Without the re-arm `updateScripts` walks an empty script array
		// and the global BCS (chapter, quest, banter, autosave logic) never runs again after the
		// first load (R15-1, r2105).
		const master = this.services.getMasterScript?.();
		if (master) this.setScript(master, SCR.OVERRIDE);
	}

	/** FindPlayer / InStore / InParty (Game.cpp:161–169,242–261). */
	findPlayer(partyID) {
		return this.pcs.findIndex((actor) => Number(actor.InParty) === partyID);
	}

	/** InStore (Game.cpp:242–250) — the NPC roster index, or -1. */
	inStore(actor) {
		return this.npcs.indexOf(actor);
	}

	/** AddNPC (Game.cpp:959–982) / DelNPC (:279–293). */
	addNPC(actor) {
		const existing = this.inStore(actor);
		if (existing >= 0) return existing;
		if (
			this.inParty(actor) >= 0 ||
			// :970–973 — core->config.SaveAsOriginal ("iwd2 gimped all this code"). The port read
			// `services.saveAsOriginal`, which nothing sets, so IWD2 kept its NPCs (CHU-97).
			(this.svc().hasFeature(GFFlags.RULES_3ED) && getConfig()?.SaveAsOriginal)
		)
			return -1;
		actor.setPersistent(0);
		const index = this.npcs.push(actor) - 1;
		if (actor.Selected) {
			actor.Selected = 0; // don't confuse SelectActor!
			this.selectActor(actor, true, SELECT_NORMAL);
		}
		return index;
	}

	/** DelNPC (Game.cpp:279–293) — no selection pass, unlike DelPC. The bounds test folds into
	 * the slot test (`!npcs[index]` covers `index >= size`), which is why this body is three
	 * lines against upstream's twelve. Upstream's second parameter `autoFree` only chooses
	 * whether to `delete` the Actor; JS has no delete, so `delPC` keeps it as `_autoFree` and
	 * this one takes none. */
	delNPC(index) {
		if (!this.npcs[index]) return -1;
		this.npcs.splice(index, 1);
		return 0;
	}

	/** AddGold (Game.cpp:1418–1433) — `ieDword PartyGold = std::max(0, signed(PartyGold) + add)`
	 * with an `int add`: the parameter narrows at entry, the sum wraps in int32, the clamp is at 0
	 * and the field keeps the bit pattern (rule 26 — the purse is an `ieDword`, Game.h:257). */
	addGold(add) {
		const add32 = add | 0; // void Game::AddGold(int add)
		if (!add32) return;
		const old = this.partyGold;
		const sum = ((old | 0) + add32) | 0; // signed(PartyGold) + add, in int
		this.partyGold = Math.max(0, sum) >>> 0; // std::max(0, …) into the ieDword field
		this.services.setEventFlag?.(EF_CONTROL); // TALKGOLD-1: the talk window of IWD2 shows it
		const displaymsg = this.services.displaymsg;
		if (old < this.partyGold) {
			displaymsg?.displayConstantStringValue(
				HCStrings.GotGold,
				GUIColors.GOLD,
				this.partyGold - old,
			);
		} else {
			displaymsg?.displayConstantStringValue(
				HCStrings.LostGold,
				GUIColors.GOLD,
				old - this.partyGold,
			);
		}
	}

	/** InParty (Game.cpp:252–260) — the party index, or -1. */
	inParty(actor) {
		return this.pcs.indexOf(actor);
	}

	findPC(selector) {
		return findRosterActor(this.pcs, selector);
	}

	findNPC(selector) {
		return findRosterActor(this.npcs, selector);
	}

	/**
	 * GetPC (Game.cpp:222–240). With `onlyAlive` the slot counts the living only, so that loops up to
	 * `getPartySize(true)` meet every one of them. Upstream counted the dead too until b005405cc
	 * (2026-12), and the last living member was missed by every such loop (LIVING-1).
	 */
	getPC(slot, onlyAlive = false) {
		if (!(slot >= 0) || slot >= this.pcs.length) return null;
		if (!onlyAlive) return this.pcs[slot];
		return this.pcs.filter(isAlive)[slot] ?? null;
	}

	/** GetPartySize (Game.cpp:513–526). */
	getPartySize(onlyAlive = false) {
		return onlyAlive ? this.pcs.filter(isAlive).length : this.pcs.length;
	}

	/** GetNPC (Game.cpp:985–991). */
	getNPC(index) {
		return this.npcs[index] ?? null;
	}

	/** GetNPCCount (Game.h:313). */
	getNPCCount() {
		return this.npcs.length;
	}

	/** GetTotalPartyLevel (Game.cpp:653–665), using base experience levels. */
	getTotalPartyLevel(onlyAlive = false) {
		let total = 0;
		for (const pc of this.pcs) {
			if (!onlyAlive || isAlive(pc)) total += pc.getXPLevel(false, this.services.gameData);
		}
		return total;
	}

	/** MoveFamiliars (Game.cpp:2681–2688). */
	moveFamiliars(area, position, face) {
		for (const npc of this.npcs) {
			if (npc.getBase(IE.IE_EA) === IE.EA_FAMILIAR && npc.getCurrentArea())
				moveBetweenAreasCore(this, npc, area, position, face, true);
		}
	}

	/** EveryoneStopped / EveryoneNearPoint (Game.cpp:1286–1340). */
	everyoneStopped() {
		return this.pcs.every((actor) => !actor.inMove());
	}

	everyoneNearPoint(area, point, flags) {
		const nearPoint = (actor) => {
			if (flags & ENP.OnlySelect && !actor.Selected) return true;
			// Port deviation (rule 25; ELSEWHERE-1): upstream waits for a selected member who is in another
			// area (Game.cpp:1306–1308), so with everybody selected no click on a way out did anything.
			const there = actor.getCurrentArea();
			if (flags & ENP.OnlySelect && there && there !== area) return true;
			const state = actor.getStat(IE.IE_STATE_ID);
			if (state & IE.STATE_DEAD) return true;
			if (
				flags & ENP.CanMove &&
				(actor.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF || state & IE.STATE_CANTMOVE)
			)
				return false;
			const map = actor.getCurrentArea();
			if (!map) return true; // ok for familiars
			if (map !== area) return false;
			if (distance(point, actor) > MAX_TRAVELING_DISTANCE) {
				Log(LogLevel.MESSAGE, "Game", "Actor {} is not near!", actor.getName?.() ?? "?"); // Game.cpp:1318
				return false;
			}
			return true;
		};
		if (!this.pcs.every(nearPoint)) return false;
		return (
			!(flags & ENP.Familiars) ||
			this.npcs.every((actor) => actor.getBase(IE.IE_EA) !== IE.EA_FAMILIAR || nearPoint(actor))
		);
	}

	/** GetGlobalActorByGlobalID (Game.cpp:207–220) / GetActorByGlobalID (:2497–2504). The `>>> 0`
	 * is the ieDword parameter: a JS caller can hand in a negative id and upstream's unsigned
	 * compare would have wrapped it. */
	getGlobalActorByGlobalID(id) {
		const globalID = id >>> 0;
		const matches = (actor) => actor.getGlobalID() === globalID;
		return this.pcs.find(matches) ?? this.npcs.find(matches) ?? null;
	}

	/** GetActorByGlobalID (Game.cpp:2497–2504) — area actors first, then the rosters. */
	getActorByGlobalID(id) {
		const globalID = id >>> 0;
		for (const map of this.maps) {
			const actor = map.getActorByGlobalID(globalID);
			if (actor) return actor;
		}
		return this.getGlobalActorByGlobalID(globalID);
	}

	/** FindMap and GetMap(index) (Game.cpp:668–686). */
	findMap(name) {
		const key = resref(name);
		return this.maps.findLastIndex((map) => resref(map.getScriptRef()) === key);
	}

	/** GetMap(resref, change) (Game.cpp:688–718), LoadMap cache check (847–854). */
	getMap(indexOrName, change = false) {
		if (typeof indexOrName === "number") return this.maps[indexOrName] ?? null;
		const name = indexOrName;
		let index = this.findMap(name);
		if (index < 0) {
			index = this.loadMap(name, change);
			if (index < 0) return null;
		}
		const map = this.maps[index];
		if (!change) return map;
		this.mapIndex = index;
		this.setMap(map);
		this.currentArea = name;
		// Port deviation (rule 25, UE-WR-2): upstream's GetMap places no actors on a LoadMap cache
		// hit (Game.cpp:688–702, :854–856). An NPC that fx_move_to_area sent to an area that is
		// resident but not current is then on no map (FXOpcodes.cpp:5531–5541), so nothing runs
		// the effect that would finish the move (:5545–5558) until the area is evicted and loaded
		// again (Game.cpp:835–845): the creature is lost. Placing the off-map roster here
		// attaches it; actors already on a map are skipped. Pinned by movement-effect.test.js.
		this.placePersistents(map, name);
		if (map.masterArea) this.lastMasterArea = name;
		// Game.cpp:703–707: the tileset for the time of day, ambients, area song, infravision
		map.changeMap(this.isDay());
		map.setupAmbients();
		// Port deviation (rule 25; ECHO-1): upstream sets the echo where an area loads (Game.cpp:903),
		// so an area that is still in memory kept the echo of the last one that was not.
		this.services.getAudioDrv?.()?.setReverbProperties?.(map.getReverbProperties?.());
		this.changeSong(false, true);
		this.infravision();
		// Game.cpp:708–717 — call the area customization script (PST); moved here
		// upstream because the current area is set above, and the area ResRef is
		// reachable through GetGameString(STR_AREANAME). r1707: the call was missing,
		// so an AREA_OVERRIDE game entered every area without its customization pass.
		if (this.svc().hasFeature(GFFlags.AREA_OVERRIDE)) {
			this.#runGUIFunction("Maze", "CustomizeArea");
		}
		return map;
	}

	/** MasterArea / SetMasterArea / AddMap (Game.cpp:720–746). */
	masterArea(name) {
		return this.masterAreas.has(resref(name));
	}

	/** SetMasterArea (Game.cpp:730–734). */
	setMasterArea(name) {
		this.masterAreas.add(resref(name));
	}

	/** AddMap (Game.cpp:736–746) — a master area goes first and shifts the index. */
	addMap(map) {
		map.game = this;
		if (this.masterArea(map.getScriptRef())) {
			this.maps.unshift(map);
			this.mapIndex++;
			return 0;
		}
		return this.maps.push(map) - 1;
	}

	/** Roster placement (Game.cpp:831–847,886–893). NPC level replacement remains separate. */
	placePersistents(map, name, loading = false) {
		const key = resref(name);
		for (const actor of this.pcs) {
			if (!actor.getCurrentArea() && resref(actor.AreaName) === key) map.addActor(actor, true);
		}
		// Game.cpp:831–847: count the replaced actors so they are not rechecked; a
		// replacement is appended, so only the original tail is walked. Replacement
		// only happens when the area is freshly loaded (LoadMap), not on re-entry.
		let last = this.npcs.length - 1;
		for (let i = 0; i < this.npcs.length; i++) {
			const actor = this.npcs[i];
			if (actor.getCurrentArea() || resref(actor.AreaName) !== key) continue;
			if (loading && i <= last && this.checkForReplacementActor(i)) {
				i--;
				last--;
				continue;
			}
			map.addActor(actor, true);
		}
	}

	/** DelMap (Game.cpp:750–827). Area-specific eviction work is supplied by the area services. */
	delMap(index, forced = false) {
		const map = this.maps[index];
		if (!map) return -1;
		const name = map.getScriptRef();
		if (this.mapIndex === index) {
			this.anotherArea = name;
			return -1;
		}
		// this was not used in the originals and may be in the wrong place (Game.cpp:764–766)
		map.INISpawn?.exitSpawn();
		if (!forced && this.maps.length <= MAX_MAPS_LOADED) return 0;
		if (this.masterArea(name) && !this.anotherArea) {
			this.anotherArea = name;
			if (!forced) return -1;
		}
		if (!map.canFree(this)) return 1;
		const protagonist = this.pcs[0];
		for (const npc of this.npcs) {
			if (
				protagonist &&
				npc.getCurrentArea() &&
				npc.getBase(IE.IE_EA) === IE.EA_FAMILIAR &&
				npc.getCurrentAction()?.actionID !== 108
			)
				// Game.cpp:791–795
				npc.setPosition(protagonist.Pos, true);
		}
		if (this.svc().hasFeature(GFFlags.PST_STATE_FLAGS)) map.processActions();
		map.purgeArea(false); // Map.cpp:2028–2073
		// Game.cpp:806–814: unselect non-party actors (e.g. summons) before they get axed
		for (let i = 0; i < this.selected.length; ) {
			const sel = this.selected[i];
			if (!sel.InParty && resref(sel.AreaName) === resref(name)) this.selected.splice(i, 1);
			else i++;
		}
		this.services.swapOutArea?.(map);
		// Game.cpp:820 — `delete map` destroys the Map and, with it, its TileMap (WED + TIS).
		// The port's resource cache outlives one map, so the teardown is named explicitly
		// (r1703: without it, every area visited kept its decoded tilesets resident).
		this.services.forgetMapResources?.(map);
		map.releaseBuffers?.();
		this.pathFinderScheduler.onMapDeletion?.(map);
		// PurgeArea clears backlinks before destruction (Map.cpp:2028–2039).
		// Keep each GAM actor's area name so it can attach to a fresh map later.
		for (const actor of [...map.actors]) {
			if (!actor.persistent()) continue; // PurgeArea already cleared the map backlinks
			const areaName = actor.AreaName;
			map.removeActor(actor);
			actor.AreaName = areaName;
		}
		this.maps.splice(index, 1);
		if (this.mapIndex > index) this.mapIndex--;
		return 1;
	}

	/** PartyOverflow (Game.cpp:1521–1535). */
	partyOverflow() {
		const control = this.services.gameControl;
		return Boolean(
			control &&
				!(control.getDialogueFlags() & (DF_IN_DIALOG | DF_IN_CONTAINER | DF_FREEZE_SCRIPTS)) &&
				this.partySizeLimit &&
				this.pcs.length > this.partySizeLimit,
		);
	}

	/** EveryoneDead (Game.cpp:1547–1577) — verified, unit-tested (r1602-game-death-cluster.test.js). */
	everyoneDead() {
		const pc = this.pcs[0];
		if (!pc) return true;
		const noSave = (actor) => Boolean(actor.getStat(IE.IE_STATE_ID) & IE.STATE_NOSAVE);
		if (this.protagonistMode === ProtagonistMode.No) {
			if (noSave(pc) && this.svc().hasFeature(GFFlags.PST_STATE_FLAGS))
				this.getCurrentArea()?.INISpawn?.respawnNameless(); // Game.cpp:1557–1559
			return false;
		}
		if (this.protagonistMode === ProtagonistMode.Yes)
			return noSave(pc) || Boolean(pc.getInternalFlag() & IF.JUSTDIED);
		return this.pcs.every(noSave);
	}

	/** ShouldChangeSong (Game.cpp:1580–1600) — verified, unit-tested (r1602-game-death-cluster.test.js). The silence counter belongs to this Game. */
	shouldChangeSong(combatChange) {
		if (combatChange) return true;
		// core->GetMusicMgr()->IsPlaying() (Game.cpp:1585)
		if (this.services.getMusicMgr?.()?.isPlaying()) return false;
		if (++this.silentTicks < this.time.round_size) return false;
		this.silentTicks = 0;
		return true;
	}

	/** dump (Game.cpp:2469–2492) — debug buffer: loaded areas, area refs, the
	 * global script, game time in days/hours, combat counter, party roster and NPCs. */
	dump() {
		const lines = ["Currently loaded areas:\n"];
		for (const map of this.maps) {
			lines.push(`${map.getScriptName()}\n`);
		}
		lines.push(`Current area: ${this.currentArea}   Worldmap area: ${this.worldMapArea}\n\n`);
		if (this.Scripts[0]) {
			lines.push(`Global script: ${this.Scripts[0].getName?.() ?? this.scriptName}\n`);
		}
		const hours = Math.trunc(this.gameTime / this.time.hour_size); // Game.cpp:2478 int division
		lines.push(
			`Game time: ${this.gameTime} (${Math.trunc(hours / 24)} days, ${hours % 24} hours)\n`,
		);
		lines.push(`CombatCounter: ${this.combatCounter}\n`);
		lines.push(`Party size: ${this.pcs.length}\n`);
		for (const actor of this.pcs) {
			lines.push(
				`Name: ${actor.getShortName()} Order ${actor.InParty} ${actor.Selected ? "x" : "-"}\n`,
			);
		}
		lines.push(`\nNPC count: ${this.npcs.length}\n`);
		for (const actor of this.npcs) {
			lines.push(`Name: ${actor.getShortName()}\tSelected: ${actor.Selected ? "x " : "-"}\n`);
		}
		return lines.join("");
	}

	/** UpdateScripts (Game.cpp:1603–1676). */
	updateScripts() {
		this.update();
		const { pathFinderScheduler } = this;
		pathFinderScheduler?.drainCompletedPathsEarly?.();
		this.partyAttack = false;
		for (let index = 0; index < this.maps.length; index++) {
			this.maps[index].updateScripts(this);
		}

		let combatEnded = false;
		const combatStarted = this.partyAttack && !this.combatCounter;
		if (this.partyAttack) this.combatCounter = 150;
		else if (this.combatCounter) combatEnded = --this.combatCounter === 0;
		// Port addition (debugging aid): GemRB does not log combat transitions.
		if (combatStarted || combatEnded)
			logData(
				LogLevel.MESSAGE,
				"Game",
				{ lastPartyAttack: this.lastPartyAttack },
				combatStarted ? "Combat started: {} attacks {}" : "Combat ended (last: {} attacks {})",
				this.lastPartyAttack?.attacker ?? "?",
				this.lastPartyAttack?.target ?? "?",
			);
		if (this.shouldChangeSong(this.partyAttack || combatEnded))
			this.changeSong(false, this.partyAttack); // Game.cpp:1631–1633

		if (this.stateOverrideTime) this.stateOverrideTime--;
		if (this.banterBlockTime) this.banterBlockTime = (this.banterBlockTime - 1) >>> 0; // Game.cpp:1637–1638
		const mapCount = this.maps.length;
		if (mapCount > MAX_MAPS_LOADED) {
			for (let index = 0; index < mapCount; index++) this.delMap(index);
		}
		pathFinderScheduler?.sync?.(this.maps);

		if (this.eventHandler) {
			if (!this.eventTimer) {
				this.keepTimedEvent = false;
				this.eventHandler();
				this.eventHandler = null;
			}
			this.eventTimer--;
		}

		if (this.everyoneDead() && !this.defeatIsScripted()) {
			this.gameOver(); // Game.cpp:1663–1669
		} else if (this.partyOverflow()) {
			this.setPartySize(0);
			this.#runGUIFunction("PartyReform", "OpenReformPartyWindow"); // Game.cpp:1671–1675
		}
	}

	/** Port addition: the current area's script takes over when the party falls (GUIScripts/Game.js). */
	defeatIsScripted() {
		return (
			this.scriptedDefeatArea !== "" &&
			String(this.currentArea ?? "").toUpperCase() === this.scriptedDefeatArea
		);
	}

	/**
	 * End the game (Game.cpp:1663–1669). Split out of UpdateScripts so the EE GameOver action shares
	 * it; `reason` is the strref that action names, and without one the script picks the usual text.
	 */
	gameOver(reason) {
		this.setProtagonistMode(ProtagonistMode.No);
		this.#runGUIFunction("GUIWORLD", "DeathWindow", reason === undefined ? [] : [reason]);
		this.services.toggleViewsEnabled?.(false, "NOT_DLG");
	}

	/** core->GetGUIScriptEngine()->RunFunction(module, fn) — a missing engine is logged. */
	#runGUIFunction(module, fn, args = []) {
		const engine = this.services.guiScriptEngine;
		if (!engine) {
			Log(LogLevel.ERROR, "Game", "RunFunction({}, {}): no GUI script engine", module, fn);
			return null;
		}
		return engine.runFunction(module, fn, args);
	}

	/** SetTimedEvent / SetProtagonistMode / SetPartySize (Game.cpp:1678–1706). */
	timedEventKept() {
		return this.keepTimedEvent && Boolean(this.eventHandler);
	}
	// Game.cpp:1678–1693
	setTimedEvent(handler, count, keep = false) {
		if (this.timedEventKept()) {
			// A note: the end of a lost game is asked for twice, by the script and by the rule that nobody lives.
			Log(LogLevel.MESSAGE, "Game", "A kept timed event is pending, ignoring the new one.");
			return;
		}
		this.keepTimedEvent = Boolean(keep);
		this.eventTimer = count;
		this.eventHandler = handler;
	}

	/** SetProtagonistMode (Game.cpp:1695–1698). */
	setProtagonistMode(mode) {
		this.protagonistMode = mode;
	}

	/** SetPartySize (Game.cpp:1700–1707) — a negative size is ignored. */
	setPartySize(size) {
		if (size >= 0) this.partySizeLimit = size;
	}

	/** TimeStop (Game.cpp:2221–2227). The map clears the expired owner. */
	timeStop(owner, end) {
		this.timestopper = owner;
		this.timestopEnd = end >>> 0;
	}

	/** TimeStoppedFor (Game.cpp:2228–2237) — a null owner is no timestop at all. */
	timeStoppedFor(target) {
		return Boolean(
			this.timestopper && target !== this.timestopper && !target.getStat(IE.IE_DISABLETIMESTOP),
		);
	}

	/** RemainingTimestop / IsTimestopActive (Game.cpp:2521–2530). */
	remainingTimestop() {
		return Math.max(0, (this.timestopEnd - this.gameTime) | 0);
	}

	/** IsTimestopActive (Game.cpp:2521–2524) — the end tick is live until time passes it. */
	isTimestopActive() {
		return this.timestopEnd > this.gameTime;
	}

	/** SetControlStatus (Game.cpp:1409–1416). A recognized mode signals even on a no-op. */
	setControlStatus(value, mode) {
		const status = setBits(this.controlStatus, value, mode);
		if (status === null) return false;
		this.controlStatus = status >>> 0;
		this.services.setEventFlag?.(EF_CONTROL);
		return true;
	}

	/** IsDay (Game.cpp:2325–2333). */
	isDay(hour = -1) {
		const daynight = hour === -1 ? this.time.getHour(this.gameTime) : hour % 24;
		return daynight >= 6 && daynight <= 20;
	}

	/** CanPartyRest (Game.cpp:1767–1870) — verified, unit-tested (r1594-game-rest-cluster.test.js). The optional error records the string key or strref. */
	canPartyRest(checks, error = {}) {
		if (!checks) return true;
		const deny = (reason) => {
			error.reason = reason;
			return false;
		};
		for (const pc of this.pcs) {
			const effect = pc.fxqueue?.hasEffect(disableRest);
			if (effect && effect.Parameter2 !== 1) return deny(effect.Parameter1);
		}
		if (
			checks & RestChecks.InControl &&
			this.pcs.some(
				(pc) => pc.getStat(IE.IE_STATE_ID) & IE.STATE_MINDLESS || pc.getStat(IE.IE_CHECKFORBERSERK),
			)
		)
			return deny("CantRestNoControl");

		const leader = this.getPC(0, true);
		const map = leader?.getCurrentArea();
		if (!map) return deny("MayNotRest");
		if (checks & RestChecks.Scattered && !this.everyoneNearPoint(map, leader.Pos, 0))
			return deny("Scattered");
		if (
			checks & RestChecks.Enemies &&
			(this.combatCounter || map.anyEnemyNearPoint(leader.Pos, this))
		)
			return deny("CantRestMonsters");
		if (!(checks & RestChecks.Area)) return true;

		if (map.isNoSave()) return deny("MayNotRest");
		const { hasFeature } = this.svc();
		const allowed = AREA_TYPE.DUNGEON | AREA_TYPE.CAN_REST_INDOORS;
		if (hasFeature(GFFlags.AREA_OVERRIDE)) {
			const flags = map.AreaFlags & (AF_TUTORIAL | AF_DEADMAGIC);
			if (flags === (AF_TUTORIAL | AF_DEADMAGIC)) return deny(PST_REST_PERM);
			if (flags & AF_TUTORIAL) return deny(PST_REST_NOT_HERE);
			if (flags & AF_DEADMAGIC) return deny("MayNotRest");
		} else if (!(map.AreaType & (allowed | AREA_TYPE.FOREST))) {
			if (map.AreaType & AREA_TYPE.OUTDOOR && !hasFeature(GFFlags.AREA_VISITED_VAR)) return true;
			return deny("MayNotRest");
		}
		for (const npc of this.npcs) {
			if (npc.getBase(IE.IE_EA) !== IE.EA_FAMILIAR) continue;
			const area = npc.getCurrentArea();
			if (area && !(area.AreaType & (allowed | AREA_TYPE.OUTDOOR))) return deny("MayNotRest");
		}
		return true;
	}

	/** RestPartyInternal (Game.cpp:1887–1950) — verified, unit-tested (r1594-game-rest-cluster.test.js). */
	#restPartyInternal(checks, hp, untilHealed = false) {
		const hours = 8;
		const leader = this.getPC(0, true);
		const map = this.getCurrentArea() ?? leader?.getCurrentArea();
		let left = 0;
		if (checks & RestChecks.Area) {
			// Game.cpp:1895–1897 — TIMEOFDAY_DAY (int0Parameter = 0) through the shared band law.
			const hour = this.time.getHour(this.gameTime);
			left = map.checkRestInterruptsAndPassTime(
				leader.Pos,
				hours,
				timeOfDay(hour, TIMEOFDAY.DAY) === 1,
				this,
			);
		} else {
			this.advanceTime(hours * this.time.hour_size);
		}
		const slept = hours - left;
		if (!slept) return { slept, repeat: false };
		// Game.cpp:1903 — int*int product wraps as signed int32 before the /hours
		const amount = left && hp ? Math.max(1, Math.trunc(Math.imul(hp, slept) / hours)) : hp;
		const count = this.getPartySize(true);
		let repeat = false;
		const prepare = (actor) => {
			actor.clearPath(true);
			actor.setModal(0 /* Modal::None */, false); // Game.cpp:1920 — force == false
			actor.heal(amount);
		};
		const recover = (actor) => {
			actor.rest(slept, this);
			if (!left) actor.partyRested();
		};
		for (let index = count - 1; index >= 0; index--) {
			const actor = this.getPC(index, true);
			prepare(actor);
			if (index === count - 1) {
				if (untilHealed) this.silenceHealing();
				repeat = this.castOnRest(untilHealed);
			}
			recover(actor);
		}
		for (const npc of this.npcs) {
			if (npc.getBase(IE.IE_EA) !== IE.EA_FAMILIAR) continue;
			prepare(npc);
			recover(npc);
		}
		return { slept, repeat: !left && repeat };
	}

	/**
	 * The "You have rested for <DURATION>" message (Game.cpp:2025–2038): HOUR and DURATION go
	 * into the token dictionary first. It was an unset `displayRested` service.
	 */
	#displayRested(hours) {
		const displaymsg = this.services.displaymsg;
		if (!displaymsg) return;
		const restedMsg = displaymsg.getStringReference(HCStrings.Rested);
		const hoursMsg = displaymsg.getStringReference(HCStrings.Hours);
		const tokens = this.services.getTokenDictionary?.(); // core->GetTokenDictionary()
		tokens?.set("HOUR", String(hours));
		// this would be bad
		if (isInvalidStrRef(hoursMsg) || isInvalidStrRef(restedMsg)) return;
		tokens?.set("DURATION", displaymsg.services.getString?.(hoursMsg, 0) ?? "");
		displaymsg.displayString(
			displaymsg.services.getString?.(restedMsg, 0) ?? "",
			displaymsg.getColor(GUIColors.WHITE),
			null,
		);
	}

	/** CastOnRest (Game.cpp:2075–2218). `immediate`: heal at once, for a rest until healed (f58734dea). */
	castOnRest(immediate = false) {
		const { castRestSpell, applyRestSpell, castOnRest: legacy, gameData } = this.services;
		if (castRestSpell) {
			return castOnRest(this, gameData, castRestSpell, immediate ? applyRestSpell : null);
		}
		return Boolean(legacy?.(this));
	}

	/** The rest movie for one dream value (Game.cpp:2009–2015). Upstream holds the
	 * three restmov columns as arrays on the Game and picks between them; an area
	 * split (`dream == 0 || dream > 7`) goes through GetDream, everything else is a
	 * direct `restmovies[dream]` read. */
	getRestMovie(dream, map) {
		if (dream < 0) return "";
		if (dream === 0 || dream > 7) return this.getDream(map);
		return this.restmovies[dream] ?? "********";
	}

	/** Day/night transition movie (Game.cpp:86–97,1508–1515) — restmov cols 1/2.
	 * Upstream picks nightmovies (col 2) when it IS day and daymovies (col 1) at
	 * night (Game.cpp:1512–1514) — kept verbatim, inversion included. */
	getDayNightMovie(map, day) {
		const areatype = ((map?.AreaType ?? 0) & restMovieAreaMask) >> 3;
		// Game.cpp:1511–1515 reads the constructor's arrays, not the table.
		return (day ? this.nightmovies[areatype] : this.daymovies[areatype]) ?? "********";
	}

	/** HasTextDreams (Game.cpp:1760–1764) — some games ship an empty placeholder. */
	hasTextDreams() {
		const stream = this.services.gameData?.getResourceStream?.(
			"drmtxt2",
			SClassID.IE_2DA_CLASS_ID,
			true,
		);
		return (stream?.size ?? 0) > 0;
	}
	/** The dream block of RestParty (Game.cpp:1998–2017): a player1d.bcs cutscene
	 * (PlayerDream), else the BG2 drmtxt text dream (TextDream), then the movie. */
	playRestDream(dream, map) {
		if (dream < 0) return false;
		const { gameData, playMovie } = this.services;
		let cutscene = false;
		// cutscene dreams
		if (gameData?.exists?.("player1d", SClassID.IE_BCS_CLASS_ID, true)) {
			cutscene = true;
			this.playerDream();
			// all games have these bg1 leftovers, but only bg2 replaced the content
		} else if (this.hasTextDreams()) {
			cutscene = true;
			this.textDream();
		}
		playMovie?.(this.getRestMovie(dream, map));
		return cutscene;
	}

	/** What the living members lack altogether. */
	#missingHitPoints() {
		return this.pcs.filter(isAlive).reduce((sum, pc) => sum + Math.max(0, missingHP(pc)), 0);
	}

	/** SilenceHealing (Game.cpp:1872–1884): keep the "healed" messages of recovery spells quiet. */
	silenceHealing() {
		for (let index = 0; index < this.getPartySize(true); index++) {
			const queue = this.getPC(index, true)?.fxqueue;
			const opcode = queue?.svc().resolveEffect(healedMessage) ?? -1;
			if (opcode < 0) continue;
			const effect = queue.createEffect(opcode, 14022, 0, FX_DURATION.INSTANT_LIMITED);
			effect.Duration = (this.time.round_size + this.gameTime) >>> 0;
			queue.addEffect(effect);
		}
	}

	/** RestParty (Game.cpp:1959–2039) — verified, unit-tested (r1594-game-rest-cluster.test.js). Returns whether presentation started a dream cutscene. */
	restParty(checks = RestChecks.NoCheck, dream = 0, hp = 0) {
		if (!this.canPartyRest(checks)) return false;
		// core->GetDictionary().Get("Heal Party on Rest", 0) (Game.cpp:1966); was an unset service
		const repeat = Boolean(
			hp &&
				this.services.getDictionary?.("Heal Party on Rest", 0) &&
				!(checks & RestChecks.NoRepeats),
		);
		const first = this.#restPartyInternal(checks, hp, repeat);
		if (first.slept !== 8) return false;
		let hours = first.slept;
		if (first.repeat && repeat) {
			this.#restHealOnly = true;
			try {
				// Port addition (rule 21): upstream trusts that every rest heals somebody. A night after
				// which nobody is better off than before would be repeated for ever, so it is the last one.
				let missing = this.#missingHitPoints();
				while (this.#restPartyInternal(RestChecks.NoCheck, hp, true).repeat) {
					hours += 8;
					const now = this.#missingHitPoints();
					if (now >= missing) {
						Log(LogLevel.WARNING, "Game", "RestParty: resting no longer heals, {} short", now);
						break;
					}
					missing = now;
				}
			} finally {
				this.#restHealOnly = false;
			}
			// Replay the last time transition with presentation enabled (Game.cpp:1987–1989).
			const ticks = 8 * this.time.hour_size;
			this.gameTime = (this.gameTime - ticks) >>> 0;
			this.advanceTime(ticks);
		}
		const map = this.getCurrentArea();
		// "Healing spells cast on rest[ until fully healed]" (Game.cpp:1975–1992); an unset service before
		if (!repeat || first.repeat) {
			const idx = repeat ? HCStrings.HealingRestFull : HCStrings.HealingRest;
			// Game.cpp:1976–1977/1952–1953 — `displaymsg->DisplayString(GetStringReference(idx),
			// WHITE, STRING_FLAGS::NONE)`: the *ieStrRef* overload, whose INVALID guard
			// (DisplayMessage.cpp:203) drops the message. BG2:EE's strings.2da stores both rows
			// as -1 (BG2:EE strings.2da 193/194), so upstream prints nothing there; the
			// HCStrings overload (`DisplayConstantString`) has no such guard and adds the SOUND
			// flag, which printed a blank line on every rest in this port (R-02).
			const displaymsg = this.services.displaymsg;
			if (displaymsg) {
				// the flags argument is STRING_FLAGS::NONE (0) — no sound, as upstream
				displaymsg.displayStringRef?.(displaymsg.getStringReference(idx), GUIColors.WHITE, 0);
			}
		}
		this.silenceHealing();
		const cutscene = this.playRestDream(dream, map);
		this.partyRested();
		map?.partyRested();
		this.services.setEventFlag?.(EventFlags.ACTION);
		this.#displayRested(hours);
		return cutscene;
	}

	/** AdvanceTime (Game.cpp:1433–1517) — incl. door closing + day/night tileset transition. */
	advanceTime(ticks, fatigue = true) {
		const elapsed = ticks >>> 0; // Game.cpp:1433 — ieDword add
		const hourSize = this.time.hour_size;
		const before = Math.trunc(this.gameTime / hourSize);
		this.gameTime = (this.gameTime + elapsed) >>> 0;
		const after = Math.trunc(this.gameTime / hourSize);
		const map = this.getCurrentArea();
		const healOnly =
			this.#restHealOnly || this.services.getDictionary?.("Heal Party on Rest", 0) === 99;
		// Rest-until-healed suppresses clock transitions during the extra passes.
		if (before !== after && !healOnly) {
			this.weatherBits &= ~WB_HASWEATHER;
			this.#runGUIFunction("Clock", "UpdateClock"); // update clock display (Game.cpp:1448)
			for (const actor of map?.actors ?? []) {
				actor.inventory?.checkExpiry(after);
			}
			if (this.isDay(before) !== this.isDay(after)) this.changeSong(false, true); // Game.cpp:1456–1458
		}
		if (elapsed >= hourSize) {
			for (const pc of this.pcs) {
				pc.resetCommentTime();
				const conRate = pc.getConHealAmount(this);
				if (pc.fxqueue?.hasEffect(regeneration)) pc.heal(0);
				else if (conRate) pc.heal(Math.trunc(elapsed / (conRate >>> 0)) | 0); // Game.cpp:1477 — unsigned quotient passed to Heal(int)
			}
			if (healOnly) return;
			// bg1 also closed doors
			map?.autoLockDoors(this.svc());
			// teleport the familiar to the protagonist, sometimes
			if (map?.AreaType & AREA_TYPE.DAYNIGHT && this.pcs[0]) {
				this.moveFamiliars(map.getScriptRef(), this.pcs[0].Pos, -1);
			}
		}
		// Game.cpp:1492–1498. A scripted time change shifts the tick_t timers (Actor.h:319–320).
		if (!fatigue) {
			for (const pc of this.pcs) {
				pc.Timers.lastRested = (pc.Timers.lastRested ?? 0) + elapsed;
				pc.Timers.lastFatigueCheck = (pc.Timers.lastFatigueCheck ?? 0) + elapsed;
			}
		}
		// change the tileset if needed; play the daylight transition movie only
		// when the area truly changed its tileset (not for scripted DayNight)
		if (map?.changeMap(this.isDay())) {
			if (!fatigue) return;
			this.services.playMovie?.(this.getDayNightMovie(map, this.isDay()));
		}
	}

	/** Game.h:492. */
	getGlobal(key, fallback) {
		return this.getLocal(key, fallback);
	}

	/** GetSelectedPCSingle (Game.cpp:555–569) — the selected actor. Upstream has two overloads:
	 * `int GetSelectedPCSingle()` returning `SelectedSingle` (:550–553) and the Actor* one taking
	 * `onlyAlive` (:555–564). The census sees the OVERLOAD merge and it is one: the index form is
	 * the `selectedSingle` field itself, so the port keeps only the lookup. */
	getSelectedPCSingle(onlyAlive = false) {
		const pc = this.findPC(this.selectedSingle);
		if (!pc) return null;
		if (onlyAlive && !isAlive(pc)) return null;
		return pc;
	}

	/**
	 * GetFirstSelectedPC (Interface.cpp:3571–3592). The canonical law lives on
	 * Interface (core-> home); Game delegates with itself as the roster.
	 * Returns the selected PC with the lowest InParty slot; `forced` falls back
	 * to FindPC(1) when nothing is selected.
	 */
	getFirstSelectedPC(forced = false) {
		return interfaceGetFirstSelectedPC(this, forced);
	}

	/** OnlyNPCsSelected (Game.cpp:2662–2672). */
	onlyNPCsSelected() {
		let hasPC = false;
		for (const selectee of this.selected) {
			if (selectee.getStat(IE.IE_SEX) < IE.SEX_BOTH) {
				hasPC = true;
				break;
			}
		}
		return !hasPC;
	}

	/** AnyPCInCombat (Game.cpp:1537–1544). */
	anyPCInCombat() {
		return this.combatCounter !== 0;
	}

	/** SetReputation (Game.cpp:1395–1407) — r is ieDword (negative wraps unsigned)
	 * and the default min is 10 (Game.h:427), so a negative r wraps to ~4G and
	 * clamps to 200 upstream. */
	setReputation(r, min = 10) {
		const clamped = Math.min(Math.max(r >>> 0, min >>> 0), 200) >>> 0;
		// LostRep/GotRep feedback under HasFeedback(FT_MISC) — Game.cpp:1398–1402,
		// value is (delta)/10 with C++ trunc division
		if (this.svc().hasFeedback?.(FT.MISC)) {
			const displaymsg = this.services.displaymsg;
			if (this.reputation > clamped) {
				displaymsg?.displayConstantStringValue?.(
					HCStrings.LostRep,
					GUIColors.GOLD,
					Math.trunc((this.reputation - clamped) / 10),
				);
			} else if (this.reputation < clamped) {
				displaymsg?.displayConstantStringValue?.(
					HCStrings.GotRep,
					GUIColors.GOLD,
					Math.trunc((clamped - this.reputation) / 10),
				);
			}
		}
		this.reputation = clamped;
		for (const pc of this.pcs) pc.setBase(IE.IE_REPUTATION, this.reputation);
	}

	/** GetXPFromCR (Game.cpp:1213–1230) — moncrate.2da lookup. */
	getXPFromCR(cr) {
		if (!this.crtable) {
			Log(LogLevel.ERROR, "Game", "Cannot find moncrate.2da!"); // Game.cpp:1215–1218
			return 0;
		}
		const size = this.getPartySize(true);
		if (!size) return 0;
		const level = Math.floor(this.getTotalPartyLevel(true) / size);
		const c = Math.min(Math.max(cr, 1), MAX_CRLEVEL);
		Log(LogLevel.MESSAGE, "Game", "Challenge Rating: {}, party level: {}", c, level); // Game.cpp:1226
		// average of averages; the original halved as a rebalancing tweak.
		// `crtable[level - 1][c - 1]` (Game.cpp:1229) is a raw array read upstream: a party level past the
		// table's own rows, or level 0, is UB there. JS throws instead, so the port clamps into
		// the table it built (MatchCRTable already clamps every row/col, Game.cpp:1203–1209) and
		// says so (rule 12, r1705).
		const row = Math.min(Math.max(level - 1, 0), this.crtable.length - 1);
		const columns = this.crtable[row]?.length ?? 0;
		if (level - 1 !== row || !columns) {
			Log(
				LogLevel.WARNING,
				"Game",
				"moncrate.2da has no row for party level {} (rows {}); using row {}",
				level,
				this.crtable.length,
				row + 1,
			);
		}
		const col = Math.min(Math.max(c - 1, 0), Math.max(columns - 1, 0));
		// C++ `crtable[level-1][cr-1] / 2` is int division: it truncates toward zero,
		// so a negative cell halves to a smaller magnitude (-7 → -3), not down (-4).
		// The shipped moncrate tables are non-negative, so this only matters for a
		// synthetic cell; Math.trunc is the exact C++ result for every int32 (CRTABLE-1).
		const half = Math.trunc((this.crtable[row]?.[col] ?? 0) / 2);
		// Math.trunc(-1 / 2) is -0; C++ int division has no negative zero.
		return half === 0 ? 0 : half;
	}

	/** ShareXP (Game.cpp:1232–1274) — divide/CR xp among the living party, with the
	 * FT_MISC GotXP/LostXP feedback on the TOTAL (post-CR) amount. */
	shareXP(xp, flags = 0) {
		let amount = xp;
		if (flags & SX.CR) amount = this.getXPFromCR(amount);
		let individual;
		if (flags & SX.DIVIDE) {
			const partySize = this.getPartySize(true);
			if (partySize < 1) return;
			// C++ int division truncates toward zero (Game.cpp:1244) — negative xp scripts
			individual = Math.trunc(amount / partySize);
		} else {
			individual = amount;
		}
		if (!individual) return;
		// FT_MISC feedback (Game.cpp:1254–1265), skipped entirely when the share is 0
		// HasFeedback(FT_MISC) — the FEEDBACK namespace, not the GFFlags feature enum (Game.cpp:1254;
		// Interface.h:245–255: FT_MISC=32 is a bit of FeedbackLevel, while GFFlags bit 32
		// is DEATH_ON_ZERO_STAT — a different concept)
		if (this.svc().hasFeedback?.(FT.MISC)) {
			let shown = amount;
			let strIdx = HCStrings.GotXP;
			if (amount < 0) {
				shown = -amount;
				strIdx = HCStrings.LostXP;
			}
			const displaymsg = this.services.displaymsg;
			if (this.svc().hasFeature?.(GFFlags.ONSCREEN_TEXT)) {
				const complaint = displaymsg?.getStringReference?.(strIdx);
				const text =
					complaint != null
						? `${displaymsg?.resolveStringRef?.(complaint) ?? ""}: ${shown}`
						: `${shown}`;
				this.services.gameControl?.setDisplayText?.(text, 120);
			} else {
				displaymsg?.displayConstantStringValue?.(strIdx, GUIColors.XPCHANGE, shown >>> 0);
			}
		}
		for (const pc of this.pcs) {
			if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) continue;
			pc.addExperience?.(individual, flags & SX.COMBAT);
		}
	}

	/** DelPC (Game.cpp:262–277) — remove a party member by slot. */
	delPC(slot, _autoFree = false) {
		if (slot >= this.pcs.length || !this.pcs[slot]) return -1;
		this.selectActor(this.pcs[slot], false, SELECT_NORMAL);
		this.pcs.splice(slot, 1);
		return 0;
	}

	/** ReversePCs (Game.cpp:153–160) — invert the party order. */
	reversePCs() {
		for (const pc of this.pcs) {
			// static_cast<ieByte>(PCs.size()) - InParty + 1 (Game.cpp:156) — ieByte store
			pc.InParty = (this.pcs.length - pc.InParty + 1) & 0xff;
		}
		// Game.cpp:159 — signal a change of the portrait window
		this.services.setEventFlag?.(EventFlags.PORTRAIT | EF_SELECTION);
	}

	/** SwapPCs (Game.cpp:993–1011) — swap two members' party slots. */
	swapPCs(pc1, pc2) {
		const idx1 = this.findPlayer(pc1);
		const idx2 = this.findPlayer(pc2);
		if (idx1 < 0 || idx2 < 0) return;
		const tmp = this.pcs[idx1].InParty;
		this.pcs[idx1].InParty = this.pcs[idx2].InParty;
		this.pcs[idx2].InParty = tmp;
		// Game.cpp:1004 — signal a change of the portrait window
		this.services.setEventFlag?.(EventFlags.PORTRAIT | EF_SELECTION);
		if (idx1 === 0 || idx2 === 0) {
			// Game.cpp:1006–1009 — leader changed
			this.findPC(1)?.verbalConstant?.(
				Verbal.Leader,
				this.services.gameData?.getVBData?.("SPECIAL_COUNT") ?? 0,
			);
		}
	}

	/** SelectPCSingle (Game.cpp:538–548). */
	selectPCSingle(index) {
		const actor = this.findPC(index);
		if (!actor) return false;
		this.selectedSingle = index;
		this.services.setEventFlag?.(EF_SELECTION);
		return true;
	}

	/** MovePCs (Game.cpp:2674–2679) — move the whole party to a new area. */
	movePCs(targetArea, targetPoint, orientation) {
		for (const pc of this.pcs) {
			moveBetweenAreasCore(this, pc, targetArea, targetPoint, orientation, true);
		}
	}

	/** JoinParty (Game.cpp:436–511) — add an actor to the party. */
	joinParty(actor, join = JP_JOIN) {
		this.services.setEventFlag?.(EventFlags.PORTRAIT);
		actor.createStats(); // create stats if they didn't exist yet
		actor.initButtons(actor.getActiveClass(), false); // init actor's action bar
		actor.setBase(IE.IE_EXPLORE, 1);
		if (join & JP_INITPOS) this.initActorPos(actor);
		let slot = this.inParty(actor);
		if (slot !== -1) return slot;
		const size = this.pcs.length;
		if (join & JP_JOIN) {
			// update kit abilities of actor
			let baseclass = 0;
			if (this.svc().hasFeature(GFFlags.LEVELSLOT_PER_CLASS)) {
				// iwd2: everyone joins at level 1, so multi-kit annoyances can be ignored
				baseclass = actor.getBase(IE.IE_CLASS);
			}
			actor.applyKit(false, baseclass);
			// update the quickslots
			actor.reinitQuickSlots();
			// set the joining date
			actor.PCStats.JoinDate = this.gameTime;
			// if the protagonist has the same portrait replace it
			const prot = this.getPC(0, false);
			if (
				prot &&
				(actor.SmallPortrait === prot.SmallPortrait || actor.LargePortrait === prot.LargePortrait)
			) {
				const ptab = this.services.gameData?.loadTable("portrait");
				if (ptab) {
					actor.SmallPortrait = ptab.queryField(actor.SmallPortrait, "REPLACEMENT");
					actor.LargePortrait = ptab.queryField(actor.LargePortrait, "REPLACEMENT");
				}
			}
			if (!size) this.reputation = actor.getStat(IE.IE_REPUTATION);
			this.addTrigger(new TriggerEntry(TRIGGER.joins, actor.getGlobalID()));
		}
		if (join & JP_OVERRIDE) {
			let actor2 = null;
			// FindNPC but also checks it's not us
			for (const npc of this.npcs) {
				if (npc !== actor && npc.getScriptName() === actor.getScriptName()) actor2 = npc;
			}
			if (actor2) {
				this.delNPC(this.inStore(actor2));
				actor2.setPersistent(-1);
			}
		}
		slot = this.inStore(actor);
		if (slot >= 0) this.npcs.splice(slot, 1);
		this.pcs.push(actor);
		if (!actor.InParty) actor.InParty = (size + 1) & 0xff;
		if (join & (JP_INITPOS | JP_SELECT)) {
			actor.Selected = 0; // don't confuse SelectActor!
			this.selectActor(actor, true, SELECT_NORMAL | SELECT_QUIET);
		}
		this.services.onDebugEvent?.({ type: "party-joined", actor, slot: actor.InParty });
		return size;
	}

	/** LeaveParty (Game.cpp:338–391) — verified, unit-tested (r1600-game-leaveparty-deep.test.js). Move a party member to the NPC roster. */
	leaveParty(actor, returnCriticalItems = true) {
		this.services.setEventFlag?.(EventFlags.PORTRAIT);
		actor.createStats(); // create or update stats for leaving
		actor.setBase(IE.IE_EXPLORE, 0);
		this.selectActor(actor, false, SELECT_NORMAL);
		let slot = this.inParty(actor);
		if (slot < 0) return slot;
		this.pcs.splice(slot, 1);
		// if it was the last selected creature, select someone else
		// fixes training with Obe.dlg in Candlekeep not moving the viewport to outside
		if (this.selected.length === 0) this.selectActor(this.pcs[0], true, SELECT_NORMAL);
		// same for the screens
		if (!this.getSelectedPCSingle(false)) this.selectPCSingle(1);
		for (const pc of this.pcs) {
			if (pc.InParty > actor.InParty) pc.InParty--;
		}
		// removing from party, but actor remains in 'game'
		actor.setPersistent(0);
		this.npcs.push(actor);
		const hasFeature = (f) => this.svc().hasFeature(f);
		if (hasFeature(GFFlags.HAS_DPLAYER)) {
			// we must reset various existing scripts
			actor.setScript("", SCR.DEFAULT);
			actor.setScript("", SCR.CLASS, false);
			actor.setScript("", SCR.RACE, false);
			actor.setScript("WTASIGHT", SCR.GENERAL, false);
			if (actor.getBase(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) actor.setDialog("MULTIJ");
		}
		actor.setBase(IE.IE_EA, IE.EA_NEUTRAL);
		// bgs also gave away any IE_ITEM_CRITICAL items, but not if the actor was kicked out?!
		if (returnCriticalItems && hasFeature(GFFlags.SELLABLE_CRITS_NO_CONV)) {
			slot = actor.inventory.findItem("", IE_INV_ITEM.CRITICAL);
			while (slot !== -1) {
				const si = actor.inventory.getSlotItem(slot);
				// MoveItemCore (GSUtils.cpp), handed in by the script runtime
				this.services.moveItemCore?.(actor, this.pcs[0], si.ItemResRef, 0, 0);
				slot = actor.inventory.findItem("", IE_INV_ITEM.CRITICAL);
			}
		}
		this.addTrigger(new TriggerEntry(TRIGGER.leaves, actor.getGlobalID()));
		this.services.onDebugEvent?.({ type: "party-left", actor });
		return this.npcs.length - 1;
	}

	/** GetDream (Game.cpp:1710–1719) — the rest dream movie for an area. */
	getDream(area) {
		if (!area) {
			// Port addition (rule 12): upstream dereferences the Map unconditionally, so a
			// rest with no current area would crash there. Say what is missing and play no
			// movie instead of throwing from `isDay()`/`dreams`.
			if (!this.#dreamWithoutAreaWarned) {
				this.#dreamWithoutAreaWarned = true;
				Log(
					LogLevel.WARNING,
					"Game",
					"GetDream: no current area to pick a rest dream (Game.cpp:1710)",
				);
			}
			return "";
		}
		const daynight = Number(this.isDay());
		if (area.dreams?.[daynight]) return area.dreams[daynight];
		const dream = (area.AreaType & restMovieAreaMask) >> 3;
		return this.restmovies[dream] ?? "********";
	}

	/**
	 * GetGlobalTint (Game.cpp:2281–2308) — the light of the hour, as it is drawn.
	 * Port deviation (rule 25; DAYLIGHT-1): upstream has full day from 4 to 20, a hard red at 21–22 and at 2–3, and night
	 * between. The original engine fades: dawn from 6 to 7, dusk from 21 to 22, night until 6. Upstream's rain has
	 * those hours already (Game.cpp:2431–2437).
	 */
	getGlobalTint() {
		const map = this.getCurrentArea();
		if (!map) return null;
		if (map.AreaFlags & AF_DREAM) return DREAM_TINT;
		if (!followsTheClock(this, map)) return null; // rain has no tint either (:2300–2306)
		const hour = this.time?.getHour?.(this.gameTime) ?? 0;
		if (hour > DAWN_HOUR && hour < DUSK_HOUR) return null;
		if (hour !== DAWN_HOUR && hour !== DUSK_HOUR) return lightBetween(NIGHT_LIGHT, NIGHT_LIGHT, 0);
		const size = this.time.hour_size || 1;
		const passed = Math.trunc(((this.gameTime % size) * LIGHT_STEPS) / size) / LIGHT_STEPS;
		const [from, middle, to] =
			hour === DAWN_HOUR
				? [NIGHT_LIGHT, DAWN_LIGHT, DAY_LIGHT]
				: [DAY_LIGHT, DUSK_LIGHT, NIGHT_LIGHT];
		return passed < 0.5
			? lightBetween(from, middle, passed * 2)
			: lightBetween(middle, to, passed * 2 - 1);
	}

	/** The tint that upstream's stealth law subtracts (Game.cpp:2292–2297, Map.cpp:3429–3438): its own table of hours. */
	getStealthTint() {
		const map = this.getCurrentArea();
		if (!map) return null;
		if (map.AreaFlags & AF_DREAM) return DREAM_TINT;
		if (!followsTheClock(this, map)) return null;
		const daynight = this.time?.getHour?.(this.gameTime) ?? 0;
		if (daynight < 2 || daynight > 22) return NIGHT_TINT;
		if (daynight > 20 || daynight < 4) return DUSK_TINT;
		return null;
	}

	/** GetPlaneLocationCount (Game.cpp:1158–1161). */
	getPlaneLocationCount() {
		return this.planepositions.length;
	}

	/** GetPlaneLocationEntry (Game.cpp:1168–1181) — grows up to the party size. */
	getPlaneLocationEntry(i) {
		let current = this.planepositions.length;
		if (i >= current) {
			if (i > this.pcs.length) return null;
			while (current <= i) {
				this.planepositions[current++] = { area: "", x: 0, y: 0 };
			}
		}
		return this.planepositions[i];
	}

	/** GetSavedLocationCount (Game.cpp:1133). */
	getSavedLocationCount() {
		return this.savedpositions.length;
	}

	/** ClearSavedLocations (Game.cpp:1138). */
	clearSavedLocations() {
		this.savedpositions = [];
	}

	/** GetSavedLocationEntry (Game.cpp:1143–1161) — grows up to the party size. */
	getSavedLocationEntry(i) {
		let current = this.savedpositions.length;
		if (i >= current) {
			if (i > this.pcs.length) return null;
			while (current <= i) {
				this.savedpositions[current++] = { area: "", x: 0, y: 0 };
			}
		}
		return this.savedpositions[i];
	}

	/** ClearPlaneLocations (Game.cpp:1163). */
	clearPlaneLocations() {
		this.planepositions = [];
	}

	/** SetExpansion (Game.cpp:2444–2467) — only upgrades, fires EF_EXPANSION, and the
	 * `value == 0` hack moves the party to the EXPANSION start rows. */
	setExpansion(value) {
		if (value) {
			if (this.expansion >= value) return;
			this.expansion = value;
		}
		this.services.setEventFlag?.(512 /* EF_EXPANSION */);
		// Game.cpp:2456–2466 (TODO upstream: move this hardcoded hack to the scripts)
		switch (value) {
			default:
				break;
			case 0: {
				// core->GetDictionary() is Interface::vars — one process-wide store
				getDictionary().set("PlayMode", 2);
				// `while (i--)` visits indices size-1 … 0
				let i = this.getPartySize(false);
				while (i--) {
					const pc = this.getPC(i, false);
					// port addition (rule 12): upstream would dereference null here
					if (!pc) {
						Log(LogLevel.ERROR, "Game", `SetExpansion: no PC at party index ${i}`);
						continue;
					}
					this.initActorPos(pc);
				}
				break;
			}
		}
	}

	/** IsTargeted (Game.cpp:2690–2703) — any PC or controllable NPC targets gid. */
	isTargeted(gid) {
		for (const pc of this.pcs) {
			if (pc.objects.LastTarget === gid) return true;
			if (pc.objects.LastSpellTarget === gid) return true;
		}
		// check also familiars and summons
		for (const npc of this.npcs) {
			if (npc.getStat(IE.IE_EA) > IE.EA_CONTROLLABLE) continue;
			if (npc.objects.LastTarget === gid) return true;
			if (npc.objects.LastSpellTarget === gid) return true;
		}
		return false;
	}

	/** ResetPartyCommentTimes (Game.cpp:2540–2545). */
	resetPartyCommentTimes() {
		for (const pc of this.pcs) pc.resetCommentTime(); // Game.cpp:2540–2545
	}

	/** StartRainOrSnow (Game.cpp:2395–2442) — sets the weather type: the lightning,
	 * snow and rain sounds and the weather particles' type, phase and colour. */
	startRainOrSnow(conditional, w) {
		if (conditional && w & (WB_RAIN | WB_SNOW)) {
			if (this.weatherBits & (WB_RAIN | WB_SNOW)) return;
		}
		const playback = getAudioPlayback();
		const play = (ds) => {
			if (playback) playback.playDefaultSound(ds, SFXChannel.MAIN_AMBIENT);
			else Log(LogLevel.DEBUG, "Game", "StartRainOrSnow: no audio playback for sound {}", ds);
		};
		// whatever was responsible for calling this, we now have some set weather
		this.weatherBits = w | WB_HASWEATHER;
		if (w & WB_LIGHTNINGMASK) {
			if (this.weatherBits & WB_INCREASESTORM) {
				// already raining
				play(this.gameTime & 1 ? DS_LIGHTNING1 : DS_LIGHTNING2);
			} else {
				// start raining (far)
				play(DS_LIGHTNING3);
			}
		}
		if (w & WB_SNOW) {
			play(DS_SNOW);
			this.weather.setType(SP_TYPE.POINT, SP_PATH.FLIT, SP_SPAWN.SOME);
			this.weather.setPhase(P_GROW);
			this.weather.setColorIndex(SPARK_COLOR.WHITE);
			return;
		}
		if (w & WB_RAIN) {
			play(DS_RAIN);
			this.weather.setType(SP_TYPE.LINE, SP_PATH.RAIN, SP_SPAWN.SOME);
			this.weather.setPhase(P_GROW);
			// colors re-d from iwd2; during lightning it's pure white
			let rainColor = new Color(110, 110, 110, 0xff); // default and day, 7-20
			const hour = this.time.getHour(this.gameTime);
			if (hour === 6 || hour === 21) {
				rainColor = new Color(90, 90, 100, 0xff); // same for dusk and dawn
			} else if (hour < 6 || hour > 21) {
				rainColor = new Color(70, 70, 90, 0xff);
			}
			this.weather.setColor(rainColor);
			return;
		}
		this.weather.setPhase(P_FADE);
	}

	/** AddJournalEntry (Game.cpp:1033–1102) — delegates to the Journal. */
	addJournalEntry(strRef, section, group, feedback) {
		return this.journal.addJournalEntry(strRef, section, group, feedback);
	}

	/** GetJournalCount (Game.cpp:1109–1112). */
	getJournalCount() {
		return this.journal.getJournalCount();
	}

	/** FindJournalEntry (Game.cpp:1114–1123). */
	findJournalEntry(strRef) {
		return this.journal.findJournalEntry(strRef);
	}

	/** GetJournalEntry (Game.cpp:1125–1131). */
	getJournalEntry(index) {
		return this.journal.getJournalEntry(index);
	}

	/** DeleteJournalEntry (Game.cpp:1013–1021). */
	deleteJournalEntry(strRef) {
		this.journal.deleteJournalEntry(strRef);
	}

	/** DeleteJournalGroup (Game.cpp:1023–1031). */
	deleteJournalGroup(group) {
		this.journal.deleteJournalGroup(group);
	}

	// --- Game.h inline accessors (round 665, Batch 288) ---

	/** IsBeastKnown (Game.h:387–393) — bestiary flag, bounds-checked. */
	isBeastKnown(index) {
		// Game.h:387–393 — the parameter is unsigned int; a negative index
		// wraps huge and fails the bound check.
		if (index >>> 0 >= BESTIARY_SIZE) return false;
		return this.beasts[index] !== 0;
	}

	/** SetBeastKnown (Game.h:394–400) — mark a bestiary entry known. */
	setBeastKnown(index) {
		if (index >>> 0 >= BESTIARY_SIZE) return;
		this.beasts[index] = 1;
	}

	/** GetFormation (Game.h:401–407) — the selected formation's value. */
	getFormation() {
		// Game.h:401–407 — WhichFormation is ieWord (unsigned); a negative
		// index becomes 65535 and fails the > 4 check.
		if (this.whichFormation >>> 0 > 4) return 0;
		return this.formations[this.whichFormation];
	}

	/** GetLoadedMapCount (Game.h:438). */
	getLoadedMapCount() {
		return this.maps.length;
	}

	/** PartyHasInfravision (Game.h:464). */
	partyHasInfravision() {
		return this.hasInfra;
	}

	/** GetTimestopOwner (Game.h:480). */
	getTimestopOwner() {
		return this.timestopper;
	}

	/** SetTimestopOwner (Game.h:481). */
	setTimestopOwner(owner) {
		this.timestopper = owner;
	}

	/** AllocateMazeData (Game.cpp:2506–2513) — a fresh MAZE_DATA_SIZE buffer; JS GC replaces
	 * free/malloc. Upstream sizes it by the in-memory structs (Game.h:160–164), which the GAM
	 * importer and the maze bindings index by MAZE_ENTRY_SIZE; 1720 is only the packed GAM
	 * record (MAZE_DATA_SIZE_HARDCODED, GAMImporter.cpp:623,1155). — verified, unit-tested (r1518-gam-pst-maze.test.js). */
	allocateMazeData() {
		this.mazedata = new Uint8Array(MAZE_DATA_SIZE);
		return this.mazedata;
	}

	/**
	 * ApplyGlobalTint (Game.cpp:2311–2323) — fold the area's global tint into a
	 * blit tint/flags. With COLOR_MOD already set, modulate via ShaderTint;
	 * otherwise set COLOR_MOD and take the global tint at full alpha. The
	 * upstream `Color&`/`BlitFlags&` out-params become the returned
	 * `{ tint, flags }`.
	 */
	applyGlobalTint(tint, flags) {
		const globalTint = this.getGlobalTint();
		let outTint = tint;
		let outFlags = flags;
		if (globalTint) {
			if (outFlags & BlitFlags.COLOR_MOD) {
				shaderTint(globalTint, outTint);
			} else {
				outFlags |= BlitFlags.COLOR_MOD;
				outTint = new Color(globalTint.r, globalTint.g, globalTint.b, 255);
			}
		}
		return { tint: outTint, flags: outFlags };
	}

	/** ChangeSong (Game.cpp:2335–2358) — combat plays AreaSong::Battle once per
	 * battle (the function-static BattleSong counter; called once per party
	 * member), peace resets it and lets the area pick day/night. Verified. */
	changeSong(always, force) {
		const area = this.getCurrentArea();
		if (!area) return;
		let song;
		if (this.combatCounter) {
			song = 3; // AreaSong::Battle
			this.battleSongCount = (this.battleSongCount ?? 0) + 1;
		} else {
			song = 0xffff; // AreaSong::Invalid → selects Day/Night
			this.battleSongCount = 0;
		}
		// only start one battle song at a time (called once per party member)
		if ((this.battleSongCount ?? 0) < 2) {
			area.playAreaSong?.(song, always, force);
		}
	}

	/** CheckAreaComment (Game.cpp:2630–2660) — verified, unit-tested (game-banter.test.js, r1569-game-banter-branches.test.js). */
	checkAreaComment() {
		const rand = this.services.rand ?? RAND;
		if (this.combatCounter) return;
		if (this.services.inCutSceneMode?.()) return;
		if (this.gameTime % 600 !== 0) return;
		if (!this.pcs.length) return; // port safety: upstream Roll(1,0) asserts
		if (rand(1, 100) > 16) return; // yep, the original used 16%
		const offset = rand(1, this.pcs.length);
		const pc = this.pcs[offset - 1];
		if (!pc) return;
		if (pc === this._prevCommentPC && rand(1, 10) !== 1) return;
		this._prevCommentPC = pc;
		const tm =
			this.services.gameData?.loadTable?.("comment", true) ??
			this.services.loadTable?.("comment", true);
		if (!tm) return;
		let rows = tm.getRowCount();
		while (rows--) {
			const areaType = tm.queryFieldSigned(rows, 0);
			if (!(pc.getCurrentArea()?.AreaType & areaType)) continue;
			let vc = tm.queryFieldUnsigned(rows, 1);
			if (tm.queryFieldSigned(rows, 2) && !this.isDay()) vc++;
			pc.verbalConstant?.(vc);
			break;
		}
	}

	/** CheckBored (Game.cpp:2549–2577) — verified, unit-tested (game-banter.test.js, r1569-game-banter-branches.test.js). */
	checkBored() {
		const rand = this.services.rand ?? RAND;
		// Game.cpp:2551 — `static int boredTimeout = Get("Bored Timeout", 3000)`: read once.
		this._boredTimeout ??= this.services.getDictionary?.("Bored Timeout", 3000) ?? 3000;
		const boredTimeout = this._boredTimeout;
		if (!boredTimeout) return;
		if (this.services.inCutSceneMode?.()) return;
		this.nextBored++;
		if (this.nextBored < ((boredTimeout / 2) | 0)) return; // Game.cpp:2557, C++ int division
		// randomly pick a pc, make sure he's "orderable"
		let complained = false;
		const size = this.pcs.length;
		const offset = rand(1, size);
		for (let idx = offset; idx < offset + size; idx++) {
			const pc = this.pcs[idx % size];
			if (!pc.validTarget?.(GA.SELECT)) continue;
			pc.verbalConstant?.(
				8 /* Verbal::Bored */,
				this.services.gameData?.getVBData?.("SPECIAL_COUNT"),
			);
			complained = true;
			break;
		}
		// reset, otherwise try again in a round
		if (complained) {
			this.nextBored = 0;
		} else {
			this.nextBored -= this.time.round_size;
		}
	}

	/** CheckForReplacementActor (Game.cpp:910–955) — a never-recruited NPC below the
	 * party's average level is swapped for its npclevel.2da variant, loaded
	 * through GameData::LoadCreature with the original's CRE version. Verified. */
	checkForReplacementActor(i) {
		if (this.services.inCutSceneMode?.() || this.npclevels.length === 0) return false;
		const act = this.npcs[i];
		// upstream divides by the party size unguarded (UB with an empty party); a
		// partyless world has no level to scale to, so keep the authored creature.
		const size = this.getPartySize(false);
		if (!size) return false;
		const level = Math.floor(this.getTotalPartyLevel(false) / size);
		if (act.Modified[IE.IE_MC_FLAGS] & IE.MC_BEENINPARTY) return false;
		if (act.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD) return false;
		if (level === 1 || act.getXPLevel(false) >= level) return false;
		let newcre = "****"; // default table value
		for (const nl of this.npclevels) {
			// ieVariable is FixedSizeString<32, strnicmp>: BeginsWith is case-insensitive
			if (act.getScriptName().toLowerCase().startsWith(nl[0].toLowerCase())) {
				// tables have entries up to level 24, starting at 2, row name at index 0
				let safeLevel = this.npclevels[0].length;
				if (level < safeLevel) safeLevel = level;
				newcre = nl[safeLevel - 1];
				break;
			}
		}
		if (newcre !== "****") {
			const gameData = this.services.gameData;
			const pos = gameData?.loadCreature?.(newcre, 0, false, act.creVersion) ?? -1;
			if (pos < 0) {
				// Game.cpp:941 error() is fatal upstream; the port logs and keeps the old NPC.
				Log(
					LogLevel.ERROR,
					"Game::CheckForReplacementActor",
					"LoadCreature failed: pos is negative!",
				);
				return false;
			}
			const newact = this.getNPC(pos);
			if (!newact) {
				Log(LogLevel.ERROR, "Game::CheckForReplacementActor", "GetNPC failed: cannot find act!");
				return false;
			}
			newact.setPos(act.Pos); // the map is not loaded yet, so no SetPosition
			newact.TalkCount = act.TalkCount;
			newact.InteractCount = act.InteractCount;
			newact.AreaName = act.AreaName;
			this.delNPC(this.inStore(act), true);
			return true;
		}
		return false;
	}

	/** CheckPartyBanter (Game.cpp:2580–2627) — verified, unit-tested (game-banter.test.js, r1569-game-banter-branches.test.js). */
	checkPartyBanter() {
		const rand = this.services.rand ?? RAND;
		const size = this.pcs.length;
		if (size < 2) return false;
		// did scripts disable us
		if (this.banterBlockFlag || this.banterBlockTime >>> 0 > this.gameTime >>> 0) return false; // Game.cpp:2587, unsigned
		if (this.services.inCutSceneMode?.()) return false;
		if (this.combatCounter) return false;
		const bantTiming =
			this.services.gameData?.loadTable?.("banttimg", true) ??
			this.services.loadTable?.("banttimg", true);
		if (!bantTiming) {
			// Game.cpp:2594 asserts the table; the port refuses instead and says why (rule 12,
			// UE-WR-4). This runs every tick, so it logs once per Game (one boolean, bounded).
			if (!this._bantTimingMissingLogged) {
				this._bantTimingMissingLogged = true;
				Log(
					LogLevel.ERROR,
					"Game",
					"CheckPartyBanter: banttimg.2da cannot be loaded; party banter is disabled (Game.cpp:2594 asserts)",
				);
			}
			return false;
		}
		if (this.gameTime % bantTiming.queryFieldSigned("FREQUENCY", "VALUE") !== 0) return false;
		if (rand(1, 100) > bantTiming.queryFieldSigned("PROBABILITY", "VALUE")) return false;
		// randomly pick a pc
		const offset = rand(1, size);
		const originator = this.pcs[offset - 1];
		const oMap = originator.getCurrentArea();
		if (oMap !== this.getCurrentArea()) return false;
		if (
			originator === this._prevBanterPC &&
			rand(1, 100) > bantTiming.queryFieldSigned("SPECIALPROBABILITY", "VALUE")
		) {
			return false;
		}
		this._prevBanterPC = originator;
		// find target
		let bantered = false;
		for (let idx = offset; idx < offset + size; idx++) {
			const pc = this.pcs[idx % size];
			if (pc === originator) continue;
			if (pc.getBase(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) continue; // not an NPC
			if (pc.getCurrentArea() !== oMap) continue;
			if (!pc.validTarget?.(GA.SELECT)) continue;
			bantered = originator.getPartyComment?.(pc) ?? false;
			break;
		}
		return bantered;
	}

	/** ConsolidateParty (Game.cpp:307–336) — close the InParty numbering gaps,
	 * refresh effects and restore each PC's modal (bard song) spell. Verified. */
	consolidateParty() {
		// Game.cpp:309–320 closes gaps without changing the PCs vector. Rank a
		// copy so even a large gap costs only a roster sort. Port deviation
		// (rule 21, PR57-3): duplicate or zero orders stall the upstream loop.
		// Break ties in roster order and place unnumbered members last.
		const order = (pc) =>
			Number.isSafeInteger(pc.InParty) && pc.InParty > 0 ? pc.InParty : Number.MAX_SAFE_INTEGER;
		const ranked = this.pcs.slice().sort((a, b) => order(a) - order(b));
		let previous = 0;
		for (const [index, pc] of ranked.entries()) {
			const slot = order(pc);
			if (slot === Number.MAX_SAFE_INTEGER || slot === previous) {
				Log(
					LogLevel.WARNING,
					"Game",
					"ConsolidateParty: invalid or duplicate slot {}, assigning {}",
					pc.InParty,
					index + 1,
				);
			}
			previous = slot;
			if (pc.InParty !== index + 1) pc.InParty = index + 1;
		}
		for (const pc of this.pcs) {
			pc.refreshEffects?.();
			// restore modal spell, including the main bardsong (iwds: first quickspell)
			const spellRef = pc.PCStats?.QuickSpells[0];
			const spell = this.services.gameData?.getSpell?.(spellRef);
			if (spell && spell.SpellType === 5 /* IE_SPL_SONG */) {
				pc.setModalSpell?.(pc.Modal.State, spell.Name);
				// Game.cpp:331 — the paired DecRef: GetSpell above bumped the SpellCache
				// refCount and nothing released it (r1707).
				this.services.gameData?.freeSpell?.(spell, spellRef, false);
			} else {
				pc.setModalSpell?.(pc.Modal.State, "");
			}
		}
	}

	/** DrawWeather (Game.cpp:2362–2392) — redraws the weather; when `update` is
	 * false (game paused) the particles don't change. Verified. */
	drawWeather(viewport, update) {
		if (!this.weather) return;
		const area = this.getCurrentArea();
		if (!area?.hasWeather()) return;
		this.weather.setRegion(0, 0, viewport.w, viewport.h);
		// weather just needs to occur on screen, no real coordinates
		this.weather.draw(new Point());
		if (!update) return;
		if (!(this.weatherBits & (WB_RAIN | WB_SNOW))) {
			if (this.weather.getPhase() === P_GROW) this.weather.setPhase(P_FADE);
		}
		const drawn = this.weather.update();
		if (drawn) this.weatherBits &= ~WB_INCREASESTORM;
		if (this.weatherBits & WB_HASWEATHER) return;
		this.startRainOrSnow(true, area.getWeather());
	}

	/** GetFamiliar (Game.cpp:1183–1186) — the familiar resref at a slot.
	 * `ResRef Familiars[9]` upstream: an out-of-range index is an out-of-bounds read there, so
	 * the port answers undefined (the JS equivalent of "no slot") and logs, rather than letting
	 * a caller mistake a slot for one that exists (r1705). */
	getFamiliar(index) {
		if (index < 0 || index >= FAMILIAR_SLOTS) {
			Log(
				LogLevel.WARNING,
				"Game",
				"GetFamiliar({}) is outside the {} familiar slots",
				index,
				FAMILIAR_SLOTS,
			);
			return undefined;
		}
		return this.familiars[index];
	}

	/**
	 * IncrementChapter (Game.cpp:1382–1392) — bump the CHAPTER global (created at
	 * -1 by the GAM importer when absent) and clear each PC's per-chapter kill statistics.
	 */
	incrementChapter() {
		this.locals.incrementOrCreate("CHAPTER", 1, this.svc().hasFeature(GFFlags.NO_NEW_VARIABLES));
		for (const pc of this.pcs) {
			pc.PCStats?.incrementChapter();
		}
	}

	/**
	 * Infravision (Game.cpp:2240–2272) — set hasInfra from the party's infravision.
	 * With the "infravision" dictionary option on, one selected member with (state-bit or
	 * racial) infravision suffices; with it off, every selected member must have it (and at
	 * least one be selected).
	 * Port deviation (rule 25; INFRAOPT-1): with the option on, upstream asks the whole party in
	 * the area. The game's own help says "any of the selected characters" (string 11797).
	 */
	infravision() {
		this.hasInfra = false;
		const map = this.getCurrentArea();
		if (!map) return;
		const tmp = this.services.getDictionary?.("infravision", 0) ?? 0;
		let someoneWithInfravision = false;
		let allSelectedWithInfravision = true;
		let someoneSelected = false;
		for (const actor of this.pcs) {
			if (!isAlive(actor)) continue;
			if (actor.getCurrentArea() !== map) continue;
			let hasInfravision = Boolean(actor.getStat(IE.IE_STATE_ID) & IE.STATE_INFRA);
			// sigh, racial infravision wasn't stored as the state bit
			hasInfravision =
				hasInfravision || Boolean(this.services.gameData?.hasInfravision(actor.getRaceName()));
			someoneSelected = someoneSelected || Boolean(actor.Selected);
			if (actor.Selected) {
				someoneWithInfravision = someoneWithInfravision || hasInfravision;
				allSelectedWithInfravision = allSelectedWithInfravision && hasInfravision;
			}
			if ((someoneWithInfravision && tmp) || (!tmp && !allSelectedWithInfravision)) {
				break;
			}
		}
		this.hasInfra = Boolean(
			(tmp && someoneWithInfravision) || (allSelectedWithInfravision && someoneSelected),
		);
	}

	/** InitActorPos (Game.cpp:396–434) — the START row for the play mode picks
	 * the STARTPOS position/facing columns of this party slot and the STARTARE
	 * area. Verified. */
	initActorPos(actor) {
		const ip = actor.InParty - 1;
		const gd = this.services.gameData;
		const start = gd?.loadTable?.("start");
		const strta = gd?.loadTable?.("startpos");
		if (!start || !strta) {
			// Game.cpp:402–404 error() is fatal upstream; the port logs and leaves the actor.
			Log(LogLevel.ERROR, "Game", "Game is missing character start data.");
			return;
		}
		// 0 - single player, 1 - tutorial, 2 - expansion; an unsigned ieDword, so the
		// -1 pregenerate sometimes leaves behind falls back to 0 (Game.cpp:406–413)
		let playmode = (this.services.getDictionary?.("PlayMode", 0) ?? 0) >>> 0;
		if (playmode >= 3 /* PMODE_COUNT */) playmode = 0;
		const mode = ["NORMAL", "TUTORIAL", "EXPANSION"];
		const xpos = start.queryField(mode[playmode], "XPOS");
		const ypos = start.queryField(mode[playmode], "YPOS");
		const area = start.queryField(mode[playmode], "AREA");
		const rot = start.queryField(mode[playmode], "ROT");
		actor.Destination.x = strta.queryFieldSigned(strta.getRowIndex(xpos), ip);
		actor.Destination.y = strta.queryFieldSigned(strta.getRowIndex(ypos), ip);
		actor.setPos(actor.Destination);
		actor.HomeLocation = actor.Pos;
		actor.setOrientation(
			clampToOrientation(strta.queryFieldSigned(strta.getRowIndex(rot), ip)),
			false,
		);
		// Port addition (owner request 2026-12-23): BG2:EE's The Black Pits II starts from STARTBP.2DA,
		// which has STARTARE's rows. STARTPOS places slots in the main campaign's first area only, so
		// the party stands at STARTBP's own point; the area's opening script moves it.
		const blackPits = (this.services.getDictionary?.("BlackPits", 0) ?? 0) === 1;
		const startare = gd?.loadTable?.(blackPits ? "startbp" : "startare");
		if (blackPits && startare) {
			actor.Destination.x = startare.queryFieldSigned(startare.getRowIndex(xpos), 0);
			actor.Destination.y = startare.queryFieldSigned(startare.getRowIndex(ypos), 0);
			actor.setPos(actor.Destination);
			actor.HomeLocation = actor.Pos;
		}
		if (startare) {
			actor.AreaName = startare.queryField(startare.getRowIndex(area), 0);
		} else {
			actor.AreaName = this.currentArea;
		}
	}

	/** Port addition (rule 25; CAMPAIGN-2): the whole party goes to where a new party would begin. The place comes from
	 * initActorPos; it is taken by the move between areas, for initActorPos alone does not take anybody off a map. */
	moveToStart() {
		for (const pc of [...this.pcs]) {
			const from = { area: pc.AreaName, x: pc.Pos.x, y: pc.Pos.y, face: pc.getOrientation() };
			this.initActorPos(pc);
			const to = { area: pc.AreaName, x: pc.Pos.x, y: pc.Pos.y };
			pc.AreaName = from.area;
			pc.setPos(new Point(from.x, from.y));
			pc.setOrientation(from.face, false);
			moveBetweenAreasCore(this, pc, to.area, new Point(to.x, to.y), -1, true);
		}
	}

	/**
	 * LoadCRTable (Game.cpp:1194–1211) — moncrate.2da into the MAX_LEVEL ×
	 * MAX_CRLEVEL challenge-rating XP table, clamping row/column lookups to the
	 * table's actual size (the last row/column extends to fill the grid).
	 */
	loadCRTable() {
		const table =
			this.services.gameData?.loadTable?.("moncrate", true) ??
			this.services.loadTable?.("moncrate", true);
		if (!table) return;
		const maxrow = table.getRowCount() - 1;
		this.crtable = [];
		for (let i = 0; i < MAX_LEVEL; i++) {
			// row shouldn't be larger than maxrow
			const row = i < maxrow ? i : maxrow;
			const maxcol = table.getColumnCount(row) - 1;
			const crRow = [];
			for (let j = 0; j < MAX_CRLEVEL; j++) {
				// col shouldn't be larger than maxcol
				const col = j < maxcol ? j : maxcol;
				crRow.push(table.queryFieldSigned(row, col));
			}
			this.crtable.push(crRow);
		}
	}

	/** LoadMap (Game.cpp:850–906). Resource reads and load-screen presentation are injected. */
	loadMap(resRef, loadscreen) {
		const index = this.findMap(resRef);
		if (index >= 0) return index;
		const sE = this.services.guiScriptEngine;
		if (loadscreen && sE) {
			sE.runFunction?.("LoadScreen", "StartLoadScreen");
			sE.runFunction?.("LoadScreen", "SetLoadScreen");
		}
		// Interface owns an empty extractor for a new game; stripped-down test
		// harnesses may omit the service and have no retained areas to extract.
		const extracted = this.services.saveGameAREExtractor?.extractARE?.(resref(resRef)) ?? 0;
		if (extracted !== 0 /* GEM_OK */) {
			this.services.loadProgress?.(100);
			return -1; // GEM_ERROR
		}
		const newMap = this.services.loadMapResource?.(resRef, this.isDay());
		if (!newMap) {
			this.services.loadProgress?.(100);
			return -1;
		}
		const ret = this.addMap(newMap);
		newMap.removeExpiredCorpses?.(); // Game.cpp:883
		// spawn creatures on a map already in the game
		for (const pc of this.pcs) {
			if (resref(pc.AreaName) === resref(resRef)) newMap.addActor(pc, false);
		}
		this.placePersistents(newMap, resRef, true);
		newMap.initActors?.();
		// blackisle feature: after other actors so UpdateFog filters spawns
		if (this.svc().hasFeature(GFFlags.SPAWN_INI)) {
			newMap.updateFog?.();
			newMap.loadIniSpawn?.();
		}
		this.services.loadProgress?.(100);
		return ret;
	}

	/** HasSpecialDeathReaction (Game.cpp:1334–1340): death.2da, row = the reacting PC's
	 * script name, column = the dead one's; any value not starting with '0' reacts. */
	hasSpecialDeathReaction(scriptName, deadName) {
		const tm = this.services.gameData?.loadTable?.("death", true);
		if (!tm) return false;
		// QueryField(rowName, colName): a missing row or column gives the table default
		const value = tm.queryField(scriptName, deadName);
		return String(value ?? "0")[0] !== "0";
	}

	/** PartyMemberDied (Game.cpp:1343–1378) — from a random start, the first living,
	 * non-exportable PC in the same area reacts, a death.2da special reaction
	 * winning; the reaction length becomes its wait. — verified, unit-tested (r1602-game-death-cluster.test.js). */
	partyMemberDied(actor) {
		const area = actor.getCurrentArea(); // may be null in extreme cases
		const size = this.pcs.length;
		let react = null;
		const offset = RAND(1, size);
		for (let idx = offset; idx < offset + size; idx++) {
			const pc = this.pcs[idx % size];
			if (pc === actor) continue;
			if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) continue;
			if (pc.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) continue;
			if (pc.getCurrentArea() !== area) continue;
			if (this.hasSpecialDeathReaction(pc.getScriptName(), actor.getScriptName())) {
				react = pc;
				break;
			} else if (react === null) {
				react = pc;
			}
		}
		if (react) {
			const len = react.reactToDeath?.(actor.getScriptName()) ?? 0;
			const counter = Math.floor((this.time.defaultTicksPerSec * len) / 1000);
			if (counter > (react.getWait?.() ?? 0)) {
				react.setWait?.(counter); // don't nullify an existing wait
			}
		}
	}

	/** PlayerDream (Game.cpp:1722–1729) — run player1d.bcs once on the protagonist;
	 * the script holder is released afterwards. Verified. */
	playerDream() {
		const sender = this.getPC(0, true);
		if (!sender) return;
		const runtime = this.services.scriptRuntime ?? sender.services?.scriptRuntime;
		const gs = runtime?.createScript?.("player1d", sender, 0);
		if (!gs) {
			Log(LogLevel.ERROR, "Game", "PlayerDream: no script runtime for player1d");
			return;
		}
		try {
			gs.update();
		} finally {
			gs.dispose?.();
		}
	}

	/** RandomEncounter (Game.cpp:2526–2537) — the bounty chance by reputation band
	 * (bntychnc.2da). `BaseArea` is a ResRef& upstream: pass a `{ value }` holder,
	 * which is rewritten to the "XXXX10" encounter area before the existence check.
	 * Verified. */
	randomEncounter(baseArea) {
		const table = this.services.gameData?.loadTable?.("bntychnc");
		if (!table) return false;
		const rep = Math.floor(this.reputation / 10);
		if (rep >= table.getRowCount()) return false;
		if (RAND(1, 100) > table.queryFieldSigned(rep, 0)) return false;
		// there are non-encounter areas matching the pattern, but they are
		// not reachable via the worldmap
		baseArea.value = `${String(baseArea.value).slice(0, 4)}10`;
		return this.services.gameData?.exists?.(baseArea.value, SClassID.IE_ARE_CLASS_ID) ?? false;
	}

	/**
	 * ResolveItemExpiry (Game.cpp:295–303) — convert relative item-expiry delays
	 * to absolute hours across every PC and NPC inventory, at the current hour.
	 */
	resolveItemExpiry() {
		const hour = Math.trunc(this.gameTime / this.time.hour_size);
		for (const pc of this.pcs) pc.inventory?.resolveItemExpiry(hour);
		for (const npc of this.npcs) npc.inventory?.resolveItemExpiry(hour);
	}

	// RestPartyInternal is ported as the private #restPartyInternal above
	// (private upstream); the round-650 public duplicate stub was removed (r659).

	/**
	 * SelectActor (Game.cpp:578–643) — (de)select an actor, or all selectables
	 * when `actor` is null. SELECT_REPLACE deselects the rest first; SELECT_QUIET
	 * suppresses the selection event / sound. Updates the NPC-area viewer and
	 * re-runs Infravision. Returns false only when the target is invalid.
	 */
	selectActor(actor, select, flags = SELECT_NORMAL) {
		// actor not specified → (de)select all selectables
		if (!actor) {
			for (const selectee of this.selected) {
				selectee.select(0);
				selectee.setOver(false);
			}
			this.selected.length = 0;
			if (select) {
				this.getCurrentArea()?.selectActors();
			}
			if (!(flags & SELECT_QUIET)) {
				this.services.setEventFlag?.(EF_SELECTION);
			}
			this.infravision();
			return true;
		}
		if (select) {
			if (!actor.validTarget(GA.SELECT | GA.NO_DEAD)) return false;
			// deselect all actors first when exclusive
			if (flags & SELECT_REPLACE) {
				if (this.selected.length === 1 && actor.isSelected()) {
					// already the only selected actor
					return true;
				}
				this.selectActor(null, false, SELECT_QUIET);
			} else if (actor.isSelected()) {
				// already selected
				return true;
			}
			actor.select(1);
			this.selected.push(actor);
			// potentially update the npc area index
			const areaViewer = this.findPC(this.npcAreaViewed - 1);
			if (areaViewer && !areaViewer.Selected) {
				this.npcAreaViewed = actor.InParty - 1;
			}
			if (!(flags & SELECT_QUIET) && this.selected.length === 1) {
				actor.playSelectionSound();
			}
		} else {
			if (!actor.isSelected()) {
				// already not selected
				return true;
			}
			const i = this.selected.indexOf(actor);
			if (i !== -1) this.selected.splice(i, 1);
			actor.select(0);
		}
		if (!(flags & SELECT_QUIET)) {
			this.services.setEventFlag?.(EF_SELECTION);
		}
		this.infravision();
		return true;
	}

	/** SendHotKey (Game.cpp:529–536) — queue a hotkey trigger on every selected actor. */
	sendHotKey(key) {
		for (const actor of this.selected) {
			if (actor.isSelected()) {
				actor.addTrigger(new TriggerEntry(TRIGGER.hotkey, key));
			}
		}
	}

	/** SetFamiliar (Game.cpp:1188–1191) — store the familiar resref at a slot.
	 * `Familiars` is a fixed 9-entry array upstream; writing past it is UB, while a JS array
	 * would silently grow, so the write is refused with a log (rule 21, r1705). */
	setFamiliar(familiar, index) {
		if (index < 0 || index >= FAMILIAR_SLOTS) {
			Log(
				LogLevel.WARNING,
				"Game",
				"SetFamiliar({}) is outside the {} familiar slots; ignored",
				index,
				FAMILIAR_SLOTS,
			);
			return;
		}
		this.familiars[index] = familiar;
	}

	/** TextDream (Game.cpp:1732–1757) — after the chapter passes the dream counter,
	 * a 33% roll shows drmtxt<DREAM+1> (the TextScreen member) and grants its
	 * reputation-dependent innate power. The `TextScreen` name is formatted before
	 * the test (`:1736`), and the test's three limbs short-circuit left to right
	 * (`:1738`): `chapter > dream`, then `Roll(1,100,0) <= 33`, then `Exists`. A
	 * chapter that has not passed therefore consumes **no** random draw — the
	 * stream stays where the caller left it. Verified. */
	textDream() {
		const chapter = this.getGlobal("CHAPTER", 0);
		const dream = this.getGlobal("DREAM", 1);
		this.textScreen = `drmtxt${dream + 1}`;
		if (chapter <= dream) return; // :1738's first limb — no roll, no exists()
		// core->Roll(1, 100, 0) is RAND(1, 100) for a single die
		const roll = (this.services.rand ?? RAND)(1, 100);
		if (roll <= 33 && this.services.gameData?.exists?.(this.textScreen, SClassID.IE_2DA_CLASS_ID)) {
			// give innate spell to protagonist
			const drm = this.services.gameData?.loadTable?.(this.textScreen);
			if (drm) {
				const row = drm.getRowIndex(this.reputation >= 100 ? "GOOD_POWER" : "BAD_POWER");
				if (row !== -1 /* TableMgr::npos */) {
					const actor = this.getPC(0, false);
					actor?.learnSpell?.(drm.queryField(row, 0), learnedAndMemorized);
				}
			}
			this.locals.set("DREAM", dream + 1);
			this.services.setEventFlag?.(EF_TEXTSCREEN);
		}
	}
}

// moncrate cap (Game.h:195).
export const MAX_CRLEVEL = 32;
// JoinParty flags (Game.h:43–46).
export const JP_JOIN = 1;
export const JP_INITPOS = 2;
export const JP_SELECT = 4;
export const JP_OVERRIDE = 8;
// SelectActor flags (Game.h:56–58).
export const SELECT_NORMAL = 0x00;
export const SELECT_REPLACE = 0x01; // deselect all others when selecting
export const SELECT_QUIET = 0x02; // do not run the handler on selection change
