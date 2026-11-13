// Game port: the world-tick orchestration of core/Game.cpp — per-map side
// of the tick, the script pass, combat counter, day/night, and LRU area
// eviction (Game.cpp:1636). Pure simulation: no renderer, no host APIs, no
// wall clock (the host feeds ticks through advanceTicks()/step()).
// SPDX-License-Identifier: GPL-2.0-or-later

import { AREA_TYPE, mainLogger } from "@grb/core";

import { banterTick, isDay, resetCommentTime } from "./banter.js";
import { isInvisibleTo, withinRangeFeet } from "./combat.js";
import {
	COMBAT_COUNTER,
	DS_CONSOLE,
	DS_NONAME,
	EA,
	FT_MISC,
	IF_JUSTDIED,
	IF_REALLYDIED,
	MAX_MAPS_LOADED,
	MC_BEENINPARTY,
	STATE_CANTMOVE,
	TRIGGER_JOINS,
	WB_HASWEATHER,
	WB_RAIN,
	WB_SNOW,
} from "./constants.js";
import { describeActor } from "./debug-label.js";
import { displayStringCore } from "./display.js";
import { JOURNAL_SECTION_MAIN, JOURNAL_SECTION_SOLVED } from "./journal.js";
import { hpTableName, maxHpAtLevel, thac0AtLevel } from "./levelup.js";
import { info } from "./log.js";
import { createRng } from "./rng.js";
import { Scriptable, TYPE } from "./scriptable.js";
import { getConHealAmount, OPCODE_REGENERATION } from "./spells.js";
import { STAT, STATE } from "./stats.js";
import { getHour, timeStruct } from "./time.js";

// GemRB Game.h GAMEID_MIN: real actors live at/above this, so the special
// selectors (-1, 0..9, 12..14) can never collide with them.
const GAMEID_MIN = 1000;

export class Game extends Scriptable {
	/**
	 * @param {{
	 *   rng?: () => number,
	 *   time?: ReturnType<typeof timeStruct>,
	 *   maxMapsLoaded?: number,
	 *   saveHook?: (map: import("./map.js").AreaMap) => void,
	 *   onSaveGame?: (slot: number, game: Game) => void | Promise<void>,
	 *   campaignRoster?: ReturnType<typeof import("@grb/core").parseGamNpcRoster>,
	 *   controlStatus?: number,
	 *   cutscenesEnabled?: boolean,
	 * }} [opts]
	 */
	constructor({
		rng = createRng(),
		time = timeStruct(),
		maxMapsLoaded = MAX_MAPS_LOADED,
		saveHook,
		onSaveGame,
		campaignRoster = [],
		controlStatus = 0, // Game.h:262
		cutscenesEnabled = true,
		scriptRegistry = null,
	} = {}) {
		super({ type: TYPE.GLOBAL }); // Game.cpp:70 : Scriptable(ST_GLOBAL)
		/** @type {() => number} deterministic RNG; hosts inject (mock rule). */
		this.rng = rng;
		this.time = time;
		/** World tick counter — all timing in the sim hangs off this. */
		this.gameTime = 0;
		/** Party reputation, stored ×10 (Game.h Reputation; 100 = rep 10). */
		this.reputation = 100;
		/** Party gold pool (Game.h PartyGold) — pcf_gold auto-donates member gold here. */
		this.partyGold = 0;
		/** Weather bitfield (Game.h WeatherBits) — ChangeWeather (op 320) sets it. */
		this.weatherBits = 0;
		/**
		 * Game::GameControlStatus (Game.h:69–77) — bitset fed by script
		 * actions: HideGUI/UnhideGUI toggle CS_HIDEGUI (0x10, Game.h:73)
		 * via SetControlStatus (Game.cpp:605). Model state the host reads
		 * (rule 5); the sim never renders.
		 * @type {number}
		 */
		this.controlStatus = controlStatus;
		/**
		 * Game::RealTime (Game.h:254) — ticks spent *inside the engine*,
		 * incremented once per GlobalTimer pass **regardless of pauses,
		 * fades and frozen dialogs** (GlobalTimer.cpp:30/161/186 —
		 * "measures time spent in the game (including pauses)"). Written
		 * by RealSetGlobalTimer (Actions.cpp:176–182), read by the
		 * RealGlobalTimer* triggers (Triggers.cpp:778–805). Deviation:
		 * one increment per worldTick(), so on BG2-style data it only
		 * diverges from gameTime during modeled dialog freezes; fades,
		 * shakes and menu pauses don't run worldTick() in the sim yet.
		 */
		this.realTime = 0;
		/** Pure flight-recorder counter for log lines ("tick N"). Not engine state. */
		this.worldTicks = 0;
		/** @type {Array<import("./map.js").AreaMap>} load order; MRU last. */
		this.maps = [];
		// GSUtils.cpp:1390–1397 loads the destination immediately. Hosts
		// load areas asynchronously, so keep incoming actors until mount.
		this.pendingAreaActors = new Map();
		this.maxMapsLoaded = maxMapsLoaded;
		/** Called on area swap-out (Game.cpp:1636 DelMap loop); a mock hook. */
		this.saveHook = saveHook ?? (() => {});
		// Actions.cpp:6210 hands off to the save iterator synchronously.
		// Capture the requested tick before starting any async storage I/O.
		this.onSaveGame = onSaveGame;
		/** Ticks of "recent combat" (Game.cpp:1619-1622). */
		this.combatCounter = 0;
		this.partyAttack = false;
		/** Banter gate: flag mutes banters outright; time is an absolute-ish
		 * GameTime stamp set raw by the BanterBlock* script actions
		 * (Game.h:241–242, Actions.cpp:7701–7709) and self-decremented per
		 * tick (Game.cpp:1632–1634). CheckPartyBanter compares
		 * `BanterBlockTime > GameTime`; BD_INTERACT just checks truthiness.
		 * Law: docs/engine/specs/banter.md. */
		this.banterBlockFlag = 0;
		this.banterBlockTime = 0;
		// StateOverrideFlag / StateOverrideTime (Actions.cpp:7691/7696): while
		// active they override the HELPLESS script-skip (Map.cpp:505). Time
		// self-decrements per world tick (Game.cpp:1631–1632); Flag never ticks.
		this.stateOverrideFlag = 0;
		this.stateOverrideTime = 0;
		/** upstream uses two file-static prevPC counters in Game.cpp
		 * (batter :2521, comment :2555); per-game fields keep tests pure. */
		this.banterState = { prevOriginator: null, prevCommenter: null };
		/** Scripted cutscene input and script gate (Actions.cpp:840–848). */
		this.cutSceneMode = false;
		this.cutscenesEnabled = cutscenesEnabled;
		/** The one open DialogSession (sim mirror of GemRB's single active
		 * conversation — DialogHandler::DialogChoose + the interface's
		 * dialog proxy; GemRB::InDialogue / DF_IN_DIALOG while set), or
		 * null when none is open. beginConversation refuses a second one
		 * (GSUtils.cpp:1245 "already in dialog"), DialogSession.end() and
		 * ChangeMap clear it. */
		this.activeDialog = null;
		this.lastHour = 0;
		/**
		 * GemRB Interface::FeedbackLevel (Interface.h:697) — engine default
		 * 0, so a headless world suppresses every DisplayMsgAtLocation
		 * message (DisplayMessage.cpp:374–387 `if (!HasFeedback(type))
		 * return;`). GemRB exposes it as the "Effect Text Level" GUI option
		 * (Actor.cpp:1571–1576); hosts raise it (the web host sets
		 * FT_ACTIONS|FT_MISC — documented deviation, docs/engine/decisions.md).
		 */
		this.feedbackLevel = 0;
		/** Opcode handlers shared by every Scriptable here; built from the
		 * game's TRIGGER.ids/ACTION.ids by the host (buildScriptRegistry). */
		this.scriptRegistry = scriptRegistry;
		/** Script-facing world log (DisplayString, area boot). */
		this.log = [];
		this.party = [];
		// GAMImporter.cpp:191–196, Game.cpp:828–842. Keep placements for
		// unloaded areas; bootArea mounts the matching CREs when needed.
		this.campaignRoster = campaignRoster;
		/** objects.LastTalker — the last GlobalID talked to game-wide
		 * (Actor.cpp:3653/3724 sets it; banter path). */
		this.lastTalker = 0;
		/** Banter/comment tables (Table2da or null), lazily preloaded by
		 * ensureBanterTables() from tableLoader, or injected for tests
		 * (docs/engine/specs/banter.md "Banter tables"). */
		this.banterTables = null;
		this._banterLoading = false;
		/** DamageInfoMap port: damage bit → {strref, resistStat}, lazily
		 * built by ensureDmgInfo() (area-boot kick + damageActor fallback,
		 * dmginfo.js ≙ Interface::ReadDamageTypeTable Interface.cpp:
		 * 937–952) from GemRB's dmginfo.2da, or injected for tests
		 * (docs/engine/specs/stat-mods.md "dmginfo"). null ⇒ hits take no
		 * reduction and one logOnce line. */
		this.dmgInfo = null;
		this._dmgInfoLoading = false;
		/** "Subtitles" GUI dictionary var (GSUtils.cpp:472): with it off,
		 * an actor's verbal constant is audio-only — the sim has no audio,
		 * so off means genuinely invisible chatter (BG2 default off; the
		 * web host turns it on). */
		this.subtitles = false;
		/** RANDOM_BANTER_DIALOGS engine feature — BG1-style whole scripted
		 * banter dialogs. gemrb.ini:143 bg1=1, :144 bg2=0. */
		this.randomBanterDialogs = false;
		/**
		 * Script variables by scope (GemRB VariableScope): key is
		 * `SCOPE:NAME`, game scope spelled "GLOBAL"; area scripts pass
		 * their own area resref for area-scoped globals.
		 * @type {Map<string, number>}
		 */
		this.variables = new Map();
		/**
		 * Journal entries — GemRB Game::Journals (Game.h:218) of
		 * GAMJournalEntry (Game.h:122–131); the reserved unknown09 field
		 * (save-game padding) is not modeled.
		 * @type {Array<{strRef: number, gameTime: number, chapter: number, section: number, group: number}>}
		 */
		this.journal = [];
		// Scriptable script ctx arrives as the Game itself; CompiledScript and
		// the opcode handlers read their world off ctx.world.
		Object.defineProperty(this, "world", { get: () => this, enumerable: false });
		/**
		 * Async pathfinding drain (GemRB master deviation, Game.cpp:1606
		 * DrainCompletedPathsEarly). Movement is phase 4; hook kept for
		 * ordering fidelity so tests pin the position in the pass.
		 */
		this.drainCompletedPaths = () => {};
		/** @private */
		this.#globalIdCounter = GAMEID_MIN;
	}

	#globalIdCounter = GAMEID_MIN;

	/** GlobalIDs are assigned in creation/load order (stagger-phase pin). */
	nextGlobalId() {
		return this.#globalIdCounter++;
	}

	/** Interface::HasFeedback — `FeedbackLevel & type` (Interface.cpp:3040–3042). */
	hasFeedback(type) {
		return (this.feedbackLevel & type) !== 0;
	}

	/** Game.cpp:1228–1270, ShareXP(SX_DIVIDE) for authored party rewards. */
	shareExperience(amount) {
		const recipients = this.party.filter(
			(actor) =>
				!(actor.internalFlags & IF_REALLYDIED) &&
				!((actor.stats?.getStat(STAT.STATE_ID) ?? actor.state) & STATE.DEAD),
		);
		if (!recipients.length) return;
		const individual = Math.trunc(amount / recipients.length);
		if (!individual) return;
		if (this.hasFeedback(FT_MISC)) {
			// strrefs.h:40–41 and BG2 strings.2da.
			const row = amount > 0 ? "GOTXP" : "LOSTXP";
			const configured = this.tableLoader?.peek("strings")?.getRow(row)?.[0];
			const parsed = Number.parseInt(configured, 10);
			const strref = Number.isNaN(parsed) ? (amount > 0 ? 17574 : 17575) : parsed;
			displayStringCore(this, null, {
				strref,
				flags: DS_CONSOLE | DS_NONAME,
				param: Math.abs(amount),
			});
		}
		const tables = {
			classes: this.tableLoader?.peek("clastext"),
			caps: this.tableLoader?.peek("xpcap"),
			wisdom: this.tableLoader?.peek("wisxpbon"),
		};
		for (const actor of recipients) this.grantXP(actor, individual, tables);
	}

	/** Actor::AddExperience (Actor.cpp:8172–8207) for a single actor — the
	 * AddXPObject script action (Actions.cpp:2944). Applies the wisdom bonus
	 * and class XP cap exactly like the party-share path. */
	addExperience(actor, amount) {
		if (!actor || !amount) return;
		this.grantXP(actor, amount, {
			classes: this.tableLoader?.peek("clastext"),
			caps: this.tableLoader?.peek("xpcap"),
			wisdom: this.tableLoader?.peek("wisxpbon"),
		});
	}

	/** Game::SetReputation (Game.cpp:1391): clamp to [min,200] (×10 scale). */
	setReputation(r, min = 0) {
		this.reputation = Math.max(min, Math.min(200, r));
	}

	/** Game::AddGold (Game.cpp) — add to the party pool, clamped at 0; the
	 * GotGold/LostGold display rides the onDisplayString host seam (rule 5). */
	addGold(add) {
		if (!add) return;
		const old = this.partyGold;
		this.partyGold = Math.max(0, old + add);
		if (old < this.partyGold) {
			this.onDisplayString?.({ kind: "gotGold", amount: this.partyGold - old });
		} else {
			this.onDisplayString?.({ kind: "lostGold", amount: old - this.partyGold });
		}
	}

	/** Game::StartRainOrSnow (Game.cpp) — set the weather bitfield. The conditional
	 * arm skips a rain/snow request when it is already raining/snowing. The
	 * lightning/audio playback is presentation — the onWeatherChange host seam
	 * carries the new weather (rule 5). */
	startRainOrSnow(conditional, w) {
		if (conditional && w & (WB_RAIN | WB_SNOW)) {
			if (this.weatherBits & (WB_RAIN | WB_SNOW)) return;
		}
		this.weatherBits = w | WB_HASWEATHER;
		this.onWeatherChange?.({ weather: w, weatherBits: this.weatherBits });
	}

	/** Game::GetTotalPartyLevel (Game.cpp) — the sum of the party's character
	 * levels (the `true` arg counts only the active class; the sim reads
	 * actor.level, the single-level model). Used by the rest-spawn difficulty
	 * budget (r286). */
	getTotalPartyLevel() {
		let total = 0;
		for (const a of this.party) total += a.level ?? 1;
		return total;
	}

	/** Rest (Game.cpp Rest / GUICommon RestParty): heal + revive the party and
	 * recharge every memorized spell copy (Spellbook.cpp:931 ChargeSpell).
	 * Round 286: the rest now runs the area's rest-interrupt loop
	 * (CheckRestInterruptsAndPassTime) — a spawn interrupt cuts the sleep short.
	 * Deviation: the sim heals the full amount up front (the upstream heals per
	 * slept hour); the interrupt still shortens the time skip. */
	restParty(hours = 8) {
		const map = this.currentMap;
		const leader = this.party.find((a) => a.pos && !a.dead) ?? this.party[0];
		let slept = hours;
		if (map && leader?.pos) {
			const day = isDay(this);
			// RestPartyInternal returns the hours NOT slept on an interrupt.
			const left = map.checkRestInterruptsAndPassTime(leader.pos, hours, day, this);
			slept = hours - left;
		} else {
			this.advanceTime(hours * (this.time?.hourSize ?? 0));
		}
		for (const actor of this.party) {
			actor.hp = actor.hpMax ?? actor.hp;
			actor.internalFlags = (actor.internalFlags ?? 0) & ~(IF_REALLYDIED | IF_JUSTDIED);
			const list = actor.cre?.memorizedSpells ?? actor.memorizedSpells;
			for (const m of list ?? []) m.flags = (m.flags ?? 0) | 1;
		}
		this.onRest?.({ hours: slept });
	}

	/**
	 * Game::MoveFamiliars (Game.cpp:2597): teleport familiars to the protagonist
	 * on a rest time-skip. The sim has no NPCs list, so it scans every loaded
	 * map's actors for EA_FAMILIAR (the upstream reads GetBase(IE_EA); the sim's
	 * EA store is actor.allegiance). Each familiar with a current area is moved
	 * via MoveBetweenAreasCore (moveActorTo). Deviation: a familiar in an evicted
	 * map is out of this.maps and not reached (the upstream NPCs list is global).
	 */
	moveFamiliars(targetArea, targetPoint, orientation = -1) {
		const dest = this.maps.find((m) => m.id.toUpperCase() === String(targetArea).toUpperCase());
		if (!dest) return;
		const familiars = [];
		for (const map of this.maps) {
			for (const actor of map.actors) {
				if (actor.map && actor.allegiance === EA.FAMILIAR) familiars.push(actor);
			}
		}
		for (const familiar of familiars) {
			familiar.map.moveActorTo(familiar, dest, { pos: targetPoint, face: orientation });
		}
	}

	/** Per-actor XP grant: wisdom bonus (Interface.cpp:4032–4039) + CLASTEXT cap. */
	grantXP(actor, individual, { classes, caps, wisdom } = {}) {
		const firstScore = Number(wisdom?.rowNames[0]) || 0; // Interface.cpp:140–164
		const score = actor.stats?.getStat(STAT.WIS) ?? actor.wisdom ?? 0;
		const bonus = Number(wisdom?.queryField(Math.max(0, score - firstScore), 0)) || 0;
		const className =
			classes?.rowNames.find((name) => classes.getFieldInt(name, "CLASSID") === actor.classId) ??
			this.classIds?.symbolOf(actor.classId);
		const cap = className ? caps?.getFieldInt(className, "VALUE") : 0;
		const base = actor.stats?.getBase(STAT.XP) ?? actor.xp ?? actor.cre?.xp ?? 0;
		const total = (base + Math.trunc((individual * (100 + bonus)) / 100)) | 0;
		const xp = cap > 0 ? Math.min(total, cap) : total;
		actor.stats?.setBase(STAT.XP, xp);
		actor.xp = actor.stats?.getBase(STAT.XP) ?? xp >>> 0;
		this.checkLevelUp(actor);
	}

	/** Automatic advancement (LUCommon.py / LevelUp.py): while XP meets the
	 * XPLEVEL threshold for the next level, advance and recalc THAC0 + max HP.
	 * No-op without the XPLEVEL table (the demo ships none — synthetic-proven). */
	checkLevelUp(actor) {
		const xplevel = this.tableLoader?.peek("xplevel");
		if (!xplevel || !actor.stats) return;
		const classes = this.tableLoader?.peek("clastext");
		const className =
			classes?.rowNames.find((name) => classes.getFieldInt(name, "CLASSID") === actor.classId) ??
			this.classIds?.symbolOf(actor.classId);
		const row = className ? xplevel.rows.get(className) : null;
		if (!row) return;
		let level = actor.stats.getBase(STAT.LEVEL) || 1;
		const xp = actor.xp ?? 0;
		const start = level;
		while (level < row.length && Number(row[level]) <= xp) level++;
		if (level === start) return;
		actor.stats.setBase(STAT.LEVEL, level);
		actor.level = level;
		const thac0 = thac0AtLevel(this.tableLoader?.peek("thac0"), className, level);
		if (thac0 != null) {
			actor.thac0 = thac0;
			actor.stats.setBase(STAT.TOHIT, thac0);
		}
		const hpName = hpTableName(this.tableLoader?.peek("hpclass"), className);
		const newMax = hpName
			? maxHpAtLevel(this.tableLoader?.peek(hpName.toLowerCase()), level)
			: null;
		if (newMax != null) {
			const gain = Math.max(0, newMax - (actor.hpMax ?? 0));
			actor.hpMax = newMax;
			actor.hp = Math.min(newMax, (actor.hp ?? 0) + gain);
		}
		info("Level", "{} reaches level {}", actor.scriptName ?? actor.name ?? "?", level);
		this.onLevelUp?.({ actor, level });
	}

	/** Actions.cpp:3097–3139 and Game.cpp:433–507, BG2 scripted join.
	 * The campaign roster contains placements only. The live actor stays
	 * in its map, and the party list takes the same actor in slot order. */
	joinParty(actor) {
		if (actor?.type !== TYPE.ACTOR || !this.currentMap || actor.map !== this.currentMap) return -1;
		const stats = actor.stats;
		if (stats) stats.setBase(STAT.MC_FLAGS, stats.getBase(STAT.MC_FLAGS) | MC_BEENINPARTY);
		actor.allegiance = EA.PC;
		const dialogs = this.tableLoader?.peek?.("pdialog");
		if (dialogs?.getRow(actor.scriptName)) {
			actor.dialogResRef = dialogs.getField(actor.scriptName, "JOIN_DIALOG_FILE");
		}
		stats?.setBase(STAT.EXPLORE, 1);

		const slot = this.party.indexOf(actor);
		if (slot !== -1) return slot;
		actor.isPC = true;
		this.party.push(actor);
		actor.movable?.stamp(); // refresh the searchmap footprint as PC
		this.addTrigger(TRIGGER_JOINS, actor.globalId);
		info("Game", "{} joined the party (slot {})", describeActor(actor), this.party.length);
		this.onPartyJoin?.(actor);
		return this.party.length - 1;
	}

	/** Game.cpp:1282–1317, the BG2 whole-party exit's CanMove check.
	 * Familiars are pending. No-area members are ignored per the same law. */
	canTravelTogether(map, pos) {
		return this.party.every((actor) => {
			if (actor.state & STATE.DEAD || actor.internalFlags & IF_REALLYDIED) return true;
			if (actor.deactivated || actor.state & STATE_CANTMOVE || actor.allegiance > EA.GOODCUTOFF)
				return false;
			return (
				!actor.map || (actor.map === map && Math.hypot(pos.x - actor.x, pos.y - actor.y) <= 400)
			); // MAX_TRAVELING_DISTANCE, Scriptable.h:30
		});
	}

	/**
	 * Load a map (Game::AddMap). Beyond maxMapsLoaded the LRU areas get
	 * swapped out through saveHook (Game.cpp:1636 loop semantics: evict
	 * from oldest until only the limit remains).
	 */
	addMap(map) {
		// A previously loaded or prepared map keeps its identity when it is
		// made current (Game.cpp:685–699).
		map.globalId ??= this.nextGlobalId();
		this.currentMap = map;
		const incoming = this.pendingAreaActors.get(map.id.toUpperCase());
		if (incoming) {
			for (const actor of incoming) map.attachTransferredActor(actor, { pos: actor.pos });
			this.pendingAreaActors.delete(map.id.toUpperCase());
		}
		this.#evict();
		mainLogger.debug(
			"Engine",
			"map {} mounted (globalId {}, {} loaded)",
			map.id,
			map.globalId,
			this.maps.length,
		);
		return map;
	}

	deferAreaTransfer(actor, area, pos, face) {
		const name = area.toUpperCase();
		actor.map.detachActor(actor);
		actor.areaId = name;
		actor.pos = pos;
		if (face >= 0) actor.facing = face;
		let incoming = this.pendingAreaActors.get(name);
		if (!incoming) {
			incoming = [];
			this.pendingAreaActors.set(name, incoming);
		}
		incoming.push(actor);
	}

	get currentMap() {
		return this.maps[this.maps.length - 1];
	}

	set currentMap(map) {
		const i = this.maps.indexOf(map);
		if (i >= 0) this.maps.splice(i, 1);
		this.maps.push(map);
	}

	#evict() {
		// Game::DelMap (Game.cpp, MapIndex guard): the current map can NEVER
		// be removed, so evict the oldest non-current CanFree() maps over the
		// limit. CanFree (Map.cpp:2607) blocks eviction of maps holding extended-
		// party / IF_USEEXIT / MC_LIMBO_CREATURE actors (AF_CHASE + cutscene limbs
		// unported). Deviation: INISpawn.ExitSpawn is unported — the saveHook
		// stands in for the save+purge tail.
		while (this.maps.length > this.maxMapsLoaded) {
			const idx = this.maps.findIndex((m) => m !== this.currentMap && m.canFree(this));
			if (idx < 0) break;
			const [oldest] = this.maps.splice(idx, 1);
			mainLogger.message(
				"Engine",
				"unloading area {} (LRU: over {} loaded)",
				oldest.id,
				this.maxMapsLoaded,
			);
			this.saveHook(oldest);
		}
	}

	/**
	 * GameScript::GetGameScriptObject (ScriptObject.cpp) for the common
	 * selectors, keyed by the demo KEY's own OBJECT.ids table (0=Nothing,
	 * 1=Myself, 2=LeaderOf, … 21=Player1 …). Unknown refs resolve to null
	 * (the original's TF_MISSING_OBJECT path makes dependant triggers
	 * evaluate false).
	 * @param {import("@grb/core").ScriptObject | number | string | null} ref
	 * @param {Scriptable} [owner]
	 */
	resolveObject(ref, owner = null) {
		if (ref === null || ref === undefined) return null;
		if (typeof ref === "string") {
			const key = ref.toUpperCase();
			if (key === "MYSELF") return owner;
			if (key === "PLAYER1") return this.party[0] ?? null;
			return this.findScriptableByName(key);
		}
		const fields = typeof ref === "object" && Array.isArray(ref.fields) ? ref.fields : null;
		// ParseText.cpp ParseObject case '"': a quoted "ScriptableName"
		// stored on the object, matched case-insensitively at runtime.
		// Matching.cpp:151–160: the name lookup also applies to compiled
		// selectors, whose parser always attaches numeric fields.
		if (typeof ref === "object" && typeof ref.name === "string" && ref.name) {
			const area = owner?.map ?? (owner && this.maps.find((map) => map.script === owner));
			return this.findScriptableByName(ref.name, area);
		}
		// ParseBCS.cpp:53–58 reads IDS fields before the filter chain. BG2's
		// script.2da sets seven IDS fields, so a simple compiled selector is at
		// index 7 (e.g. DOOREXIT's HasItem(...,Player1)); index 8 holds the
		// outer selector for a two-filter chain. Keep the sim's legacy compact
		// selectors at indices 0/1 for script-text and synthetic callers.
		const compiledLayout = fields !== null && fields.length > 8 && fields[0] === 0;
		const outer = compiledLayout ? fields[8] : 0;
		const id = fields ? outer || (compiledLayout ? fields[7] : fields[0]) : ref;
		if (id === -1) return owner; // SPECIAL_SELF
		if (Number.isInteger(id) && id >= GAMEID_MIN) {
			// GetAllObjects (Matching.cpp:348–391 first leg) spans every
			// Scriptable — round 69 extends the scan to doors/containers.
			for (const map of this.maps) {
				const hit =
					map.actors.find((a) => a.globalId === id) ??
					map.doors?.find((d) => d.globalId === id) ??
					map.containers?.find((c) => c.globalId === id);
				if (hit) return hit;
			}
		}
		if (!Number.isInteger(id)) return null;
		// Chain subjects: GemRB ObjectFields serialize the parameter as the
		// next token; a 0 there (Nothing) means "implicit Myself" in EE
		// compiled scripts (e.g. LeaderOf() == LeaderOf(Myself)).
		const subjectOf = () => {
			if (!fields) return owner;
			const subj = outer ? fields[7] : compiledLayout ? 0 : fields[1];
			if (!subj) return owner;
			return this.resolveObject({ fields: outer ? [subj] : fields.slice(1) }, owner);
		};
		const nearest = (subject, rank, hostileOnly) => {
			if (!subject) return null;
			const map = this.#mapOfActor(subject);
			if (!map) return null;
			const cands = map.actors
				.filter(
					(a) =>
						a !== subject &&
						!((a.internalFlags ?? 0) & IF_REALLYDIED) &&
						!a.dead &&
						!this.isProtectedFromCreature(a, subject) &&
						(!hostileOnly || this.#isVisibleEnemyOf(a, subject, map)),
				)
				.sort(
					(a, b) =>
						Math.hypot(a.x - subject.x, a.y - subject.y) -
						Math.hypot(b.x - subject.x, b.y - subject.y),
				);
			return cands[rank] ?? null;
		};
		switch (id) {
			case 0: // Nothing
				return null;
			case 1: // Myself
				return owner;
			case 2: {
				// LeaderOf is NOT the party/group leader: GemRB resolves it
				// as the subject's `objects.LastFollowed` globalId looked up
				// in the subject's current area (Objects.cpp:408–421), a
				// "gemrb extension" (Scriptable.h:223) written only by the
				// follow-action family — Follow / RunFollow / ProtectObject /
				// FollowObjectFormation (Actions.cpp:7156/7178/7215/7249) and
				// MoveToObjectFollow via Actor::SetLeader (Actor.cpp:8156).
				// Game::JoinParty never sets it, so for every plain town NPC
				// (and for the party) LeaderOf resolves to Nothing and the
				// EE greeting triggers gated by See/Detect(LeaderOf(…))
				// evaluate false — exactly why real GemRB never runs the
				// AR0602 NPC↔NPC greeting chatter (empty chains return
				// nullptr, Matching.cpp:348–360 → SeeCore/DetectCore "null ⇒
				// 0"). Our previous group-leader fallback was the deviation
				// that fabricated the phantom boot dialog.
				const subject = subjectOf();
				if (!subject?.lastFollowed) return null;
				const area = subject.map ?? this.#mapOfActor(subject);
				return area?.actors.find((a) => a.globalId === subject.lastFollowed) ?? null;
			}
			case 3: // GroupOf(…): single-object actions take a group member.
				return this.#groupOf(subjectOf())[0] ?? null;
			case 4: // WeakestOf
			case 5: // StrongestOf
			case 6: // MostDamagedOf
			case 7: {
				// LeastDamagedOf
				// All four rank by hit points, which CRE stats parsing does
				// not provide yet; until then fall back to the group leader
				// (documented approximation, not a GemRB value).
				return this.#groupLeader(subjectOf());
			}
			case 10: // LastAttackerOf
			case 15: {
				// LastHitter — GemRB stores it on the victim
				const subject = subjectOf() ?? owner;
				return subject?.lastAttacker ?? null;
			}
			// Disc OBJECT.ids (dumped from the demo KEY): 16 = LastHelp,
			// 19 = LastTalkedToBy, 20 = LastHeardBy. Objects.cpp:231/:424/
			// :247: resolve the actor recorded in the subject's
			// objects.LastHelp/LastTalker/LastHeard (a globalId written by
			// Map::Shout, Map.cpp:1636/1639, and DialogHandler::StartDialog,
			// DialogHandler.cpp:80–81) through the subject's current area; an
			// empty record (0) or an off-area subject resolves to Nothing.
			case 16: // LastHelp
			case 19: // LastTalkedToBy
			case 20: {
				// LastHeardBy
				const subject = subjectOf() ?? owner;
				const lastId =
					id === 16 ? subject?.lastHelp : id === 19 ? subject?.lastTalker : subject?.lastHeard;
				if (!lastId) return null;
				const area = subject?.map ?? this.#mapOfActor(subject);
				return area?.actors.find((a) => a.globalId === lastId) ?? null;
			}
			// Selector ids are the demo disc's own OBJECT.ids, verified by
			// dumping it: 12 = NearestEnemyOf, 29–37 = Second…TenthNearest
			// EnemyOf (hostile, rank id−28), 14 = Nearest, 38–46 = Second…
			// TenthNearest (any actor, rank id−37).
			case 14: // Nearest
				return nearest(owner, 0, false);
			case 12: // NearestEnemyOf
				return nearest(subjectOf() ?? owner, 0, true);
			case 38: // SecondNearest … 46 = TenthNearest (not hostile-filtered)
			case 39:
			case 40:
			case 41:
			case 42:
			case 43:
			case 44:
			case 45:
			case 46:
				return nearest(owner, id - 37, false);
			case 29: // SecondNearestEnemyOf … 37 = TenthNearestEnemyOf
			case 30:
			case 31:
			case 32:
			case 33:
			case 34:
			case 35:
			case 36:
			case 37:
				return nearest(subjectOf() ?? owner, id - 28, true);
			case 17: {
				// LastTrigger, Objects.cpp:156–165
				const subject = subjectOf() ?? owner;
				return subject?.map?.actors.find((actor) => actor.globalId === subject.lastTrigger) ?? null;
			}
			case 21: // Player1 … 26 = Player6
			case 22:
			case 23:
			case 24:
			case 25:
			case 26:
				return this.party[id - 21] ?? null;
			case 27: // Protagonist
				return this.party[0] ?? null;
			default:
				return null;
		}
	}

	#mapOfActor(actor) {
		for (const map of this.maps) {
			if (map.actors.includes(actor)) return map;
		}
		return null;
	}

	/**
	 * GemRB groups actors by allegiance (Actor::GetGroupID); allegiance is
	 * not parsed yet, so locally: the party is its own group, everyone
	 * else on the same map shares one (serves the GroupOf operand and
	 * the HP-ranking family — see #groupLeader).
	 */
	#groupOf(subject) {
		if (!subject) return [];
		if (subject.isPC || this.party.includes(subject)) {
			return this.party.filter((p) => !p.dead && !((p.internalFlags ?? 0) & IF_REALLYDIED));
		}
		const map = this.#mapOfActor(subject);
		if (!map) return [];
		return map.actors
			.filter(
				(a) =>
					!a.isPC &&
					!this.party.includes(a) &&
					!a.dead &&
					!((a.internalFlags ?? 0) & IF_REALLYDIED),
			)
			.sort((a, b) => a.globalId - b.globalId);
	}

	/**
	 * Fallback leader for the WeakestOf/StrongestOf/MostDamagedOf/
	 * LeastDamagedOf family (case 4–7), which ranks by HP the sim does
	 * not model. NOTE: upstream GroupOf keys on IE_SPECIFIC equality
	 * within the sender's area (Objects.cpp:265–284), not allegiance;
	 * LeaderOf never uses this (its law is objects.LastFollowed, case 2).
	 */
	#groupLeader(subject) {
		return this.#groupOf(subject)[0] ?? null;
	}

	// Matching.cpp:721–769, GSUtils.cpp:1920–1928: the two EA groups are
	// enemies to each other. DoObjectChecks (Matching.cpp:96–137) gates
	// visibility. Creature-protection effects and schedules are unmodeled.
	/**
	 * Protection:Creature (op 100) — Matching.cpp:125-137 (DoObjectChecks). A
	 * target carrying a live op-100 record is un-matchable by a source whose IDS
	 * stats (EA/GENERAL/RACE/CLASS/SPECIFIC/SEX/ALIGNMENT) match the record's
	 * Parameter1 (value) + Parameter2 (IDS-type index i+2). param1=0 is a
	 * wildcard (HasOpcodeWithParamPair, EffectQueue.cpp). EA reads
	 * actor.allegiance (the sim's EA store); CLASS approximates GetActiveClass.
	 * @returns {boolean} true when the target is protected from the source
	 */
	isProtectedFromCreature(target, source) {
		if (!target?.fxqueue || !source) return false;
		const stats = source.stats;
		const idsValues = [
			source.allegiance ?? stats?.getStat?.(STAT.EA) ?? 0, // IE_EA
			stats?.getStat?.(STAT.GENERAL) ?? 0,
			stats?.getStat?.(STAT.RACE) ?? 0,
			stats?.getStat?.(STAT.CLASS) ?? 0,
			stats?.getStat?.(STAT.SPECIFIC) ?? 0,
			stats?.getStat?.(STAT.SEX) ?? 0,
			stats?.getStat?.(STAT.ALIGNMENT) ?? 0,
		];
		for (let i = 0; i < idsValues.length; i++) {
			if (target.fxqueue.hasOpcodeWithParamPair(100, idsValues[i], i + 2)) return true;
		}
		return false;
	}

	#isVisibleEnemyOf(candidate, subject, map) {
		const originEA = subject.allegiance ?? EA.NEUTRAL;
		const targetEA = candidate.allegiance ?? EA.NEUTRAL;
		const opposed =
			(originEA <= EA.GOODCUTOFF && targetEA >= EA.EVILCUTOFF) ||
			(originEA >= EA.EVILCUTOFF && targetEA <= EA.GOODCUTOFF);
		return (
			opposed &&
			!candidate.deactivated &&
			!isInvisibleTo(candidate, subject) &&
			withinRangeFeet(subject, candidate, subject.stats?.getStat?.(STAT.VISUALRANGE) ?? 28) &&
			map.isVisibleLOS(subject.pos, candidate.pos)
		);
	}

	/** GemRB Game::GetScriptableVariable / SetScriptableVariable (Game.cpp). */
	variableKey(name, area = "GLOBAL") {
		const a = area?.toUpperCase?.() ?? "GLOBAL";
		const scope = !a || a === "0" || a === "GLOBAL" ? "GLOBAL" : a;
		return `${scope}:${String(name).toUpperCase()}`;
	}

	getVariable(name, area) {
		return this.variables.get(this.variableKey(name, area));
	}

	setVariable(name, area, value) {
		const key = this.variableKey(name, area);
		const prev = this.variables.get(key);
		this.variables.set(key, value);
		// Quest/flag writes are world-state changes the user asked to see
		// (MESSAGE tier): "qdlad01 = 1 (was unset)" reads like a quest trace.
		mainLogger.message("Vars", "{} = {} (was {})", key, value, prev === undefined ? "unset" : prev);
	}

	/**
	 * GemRB Game::AddJournalEntry (Game.cpp:1029–1100). Returns true when the
	 * journal was modified or extended (dedupe rules inline). The
	 * "Journal changed" feedback markup (Game.cpp:1077–1099) belongs to the
	 * message-window subsystem, not wired yet; dialog.js keeps reporting the
	 * entry through its display hook.
	 * @param {number} strRef
	 * @param {number} [section] JOURNAL_SECTION_* from ./journal.js
	 * @param {number} [group] quest group (GemRB extension, Game.h:130)
	 */
	addJournalEntry(strRef, section = JOURNAL_SECTION_MAIN, group = 0) {
		const je = this.findJournalEntry(strRef);
		if (je) {
			// don't set this entry again in the same section (Game.cpp:1033)
			if (je.section === section) return false;
			if (section === JOURNAL_SECTION_SOLVED && group !== 0) {
				// removing all of this group and adding a new entry (:1037)
				this.deleteJournalGroup(group);
			} else {
				// modifying existing entry (:1042–1049)
				je.section = section;
				je.group = group;
				je.chapter = this.journalChapter();
				je.gameTime = this.gameTime;
				info("Journal", "entry {} → section {} group {}", strRef, section, group);
				this.onJournal?.();
				return true;
			}
		}
		this.journal.push({
			strRef,
			gameTime: this.gameTime,
			chapter: this.journalChapter(),
			section,
			group,
		});
		info("Journal", "entry {} added (section {} group {})", strRef, section, group);
		this.onJournal?.();
		return true;
	}

	/** Game::FindJournalEntry (Game.cpp:1110–1119). */
	findJournalEntry(strRef) {
		return this.journal.find((e) => e.strRef === strRef) ?? null;
	}

	/**
	 * Game::DeleteJournalEntry (Game.cpp:1009–1017). The strRef -1/INVALID
	 * sentinel clears the whole journal.
	 */
	deleteJournalEntry(strRef) {
		const del = strRef >>> 0;
		this.journal = this.journal.filter((e) => !(e.strRef === strRef || del === 0xffffffff));
		info("Journal", "entry {} deleted{}", strRef, del === 0xffffffff ? " (all)" : "");
	}

	/** Game::DeleteJournalGroup (Game.cpp:1019–1027). */
	deleteJournalGroup(group) {
		this.journal = this.journal.filter((e) => e.group !== group);
		info("Journal", "entries of group {} deleted", group);
	}

	/** CHAPTER global at write time (Game.cpp:1044–1046; BG2 has no PST's NO_NEW_VARIABLES). */
	journalChapter() {
		return this.getVariable("CHAPTER", "GLOBAL") ?? 0;
	}

	/**
	 * Scriptable-name lookup across maps in the GetActorObject order
	 * (Matching.cpp:281–302): door → container → INFOPOINT. Info points are
	 * not Scriptables in the sim (unported), so the chain ends at actors.
	 * Upstream TileMap::GetDoor/GetContainer match scriptName exactly, case
	 * sensitive (TileMap.cpp:96–102 / :162–168; MakeVariable preserves case,
	 * ie_types.h:198–209). Deviation: our comparison is case-insensitive —
	 * the established host convenience the actor path has always used
	 * (decisions.md 2026-11-09 round 69).
	 */
	findScriptableByName(name, area = null) {
		const key = String(name).toUpperCase();
		// Matching.cpp:151–160/370–388: local actor first, then local door
		// or container. Our loaded actor scan substitutes for FindPC/FindNPC.
		const localActor = area?.actors.find((a) => a.scriptName.toUpperCase() === key);
		if (localActor) return localActor;
		const areas = area ? [area] : this.maps;
		for (const map of areas) {
			const door = (map.doors ?? []).find((d) => (d.scriptName ?? "").toUpperCase() === key);
			if (door) return door;
		}
		for (const map of areas) {
			const cont = (map.containers ?? []).find((c) => (c.scriptName ?? "").toUpperCase() === key);
			if (cont) return cont;
		}
		return this.findActorByScriptName(key);
	}

	/** Script-name lookup like Game::FindActor's by-name pass. */
	findActorByScriptName(name) {
		for (const map of this.maps) {
			const hit = map.actors.find((a) => a.scriptName.toUpperCase() === name);
			if (hit) return hit;
		}
		return null;
	}

	/** Game::GetActorByGlobalID — the actor with this global id across loaded maps. */
	getActorByGlobalId(id) {
		if (!id) return null;
		for (const map of this.maps) {
			const hit = map.actors.find((a) => a.globalId === id);
			if (hit) return hit;
		}
		return null;
	}

	/**
	 * Map::GetScriptableByDialog (Map.cpp:2098–2110) for BG2-style discs:
	 * first actor whose CRE dialog field matches, checked across loaded maps
	 * (GemRB only searches the current area; we keep the game-wide scan our
	 * findActorByScriptName already does).
	 */
	findActorByDialogResRef(resRef) {
		const key = String(resRef ?? "").toUpperCase();
		if (!key || key === "*") return null;
		for (const map of this.maps) {
			const hit = map.actors.find((a) => String(a.dialogResRef ?? "").toUpperCase() === key);
			if (hit) return hit;
		}
		return null;
	}

	/**
	 * Game::AdvanceTime (Game.cpp:1429) — GameTime++ plus day/night
	 * rollover detection (hosts reload area visuals on isDayNightChange).
	 */
	advanceTime(ticks = 1) {
		this.gameTime += ticks;
		this.dayNightChange =
			getHour(this.gameTime, this.time) !== getHour(this.gameTime - ticks, this.time);
		this.lastHour = getHour(this.gameTime, this.time);
		if (this.dayNightChange)
			info("Game", "hour rolls over to {} (gameTime {})", this.lastHour, this.gameTime);
		// Game.cpp:1459-1476: a skip of at least an hour fast-forward-heals the
		// party — a regeneration effect heals-to-full (Heal(0), Actor.cpp:8162),
		// else CON regen heals ticks/rate HP. ResetCommentTime (r278) runs per PC
		// first (Game.cpp:1462); AutoLockDoors (BG1) and MoveFamiliars (AT_DAYNIGHT)
		// landed r273/r274. Deviation: dead PCs are skipped for the heal (the
		// applyConRegen convention — rest revival is separate); ResetCommentTime
		// runs for every PC, faithful to the upstream loop.
		if (ticks >= (this.time?.hourSize ?? 0)) {
			for (const pc of this.party) resetCommentTime(pc, this);
			for (const pc of this.party) {
				if ((pc.hp ?? 0) <= 0) continue;
				if ((pc.fxqueue?.countEffects(OPCODE_REGENERATION) ?? 0) > 0) {
					pc.hp = pc.hpMax ?? pc.hp;
				} else {
					const rate = getConHealAmount(pc, this);
					const amount = rate ? Math.floor(ticks / rate) : 0;
					if (amount > 0) pc.hp = Math.min((pc.hp ?? 0) + amount, pc.hpMax ?? pc.hp);
				}
			}
			// Game.cpp:1478 AutoLockDoors (the !healOnly branch; the sim has no
			// healOnly parameter). A no-op on BG2 (RANDOM_BANTER_DIALOGS off).
			this.currentMap?.autoLockDoors(this);
			// Game.cpp:1481-1484: on AT_DAYNIGHT areas, teleport the familiar to
			// the protagonist (rest already gathers the party in one area).
			if (this.currentMap && this.currentMap.areaType & AREA_TYPE.DAYNIGHT && this.party[0]) {
				this.moveFamiliars(this.currentMap.id, this.party[0].pos, -1);
			}
		}
		return this.dayNightChange;
	}

	/** One world tick, GemRB's exact order (GlobalTimer.cpp:122 → §3). */
	worldTick() {
		// Game::RealTime++ precedes every decision below (GlobalTimer.cpp:30
		// /161/186): the clock runs during frozen dialogs too — that is the
		// whole point of the RealGlobalTimer family.
		this.realTime++;
		// DF_FREEZE_SCRIPTS port: a conversation whose DLG header doesn't opt
		// out of pausing (pause bits 0–2 unset, DialogHandler.cpp:118–124)
		// skips the whole map/timer update — no time, fog, effects,
		// projectiles, or scripts (GlobalTimer.cpp:168–177; Map.cpp:472 and
		// Interface.cpp:1898 gate the same condition). BG2 dialog freezes.
		const dlg = this.activeDialog;
		if (dlg && !dlg.ended && dlg.freezeScripts) {
			this.worldTicks++;
			mainLogger.debug(
				"Engine",
				"tick {} frozen (dialog {} holds the world)",
				this.worldTicks,
				dlg.resRef ?? "?",
			);
			return;
		}
		this.worldTicks++;
		// GlobalTimer.cpp:151/169–171: the fog/effects/projectiles pass runs
		// on the CURRENT area only (`map = game->GetCurrentArea()`). Actors on
		// other loaded maps hibernate — their scripts are separately gated by
		// Map::UpdateScripts' has_pcs check, and their effects do NOT refresh
		// until the party returns (projectiles in flight freeze the same way).
		const map = this.currentMap;
		if (map) {
			map.updateFog(this);
			map.updateEffects(this);
			map.updateProjectiles(this);
		}
		this.advanceTime(1);
		// Party banter has priority over the area comment
		// (GlobalTimer.cpp:175–177, the tick block after AdvanceTime(1)).
		// Law: docs/engine/specs/banter.md.
		banterTick(this);
		this.updateScripts();
		mainLogger.debug(
			"Engine",
			"tick {} gameTime {} map {} maps {} actors {}",
			this.worldTicks,
			this.gameTime,
			this.currentMap?.id ?? "-",
			this.maps.length,
			this.currentMap?.actors?.length ?? 0,
		);
	}

	/**
	 * Game::UpdateScripts (Game.cpp:1599). The global script (inherited
	 * Scriptable.update, Game inherits Scriptable) runs before the per-map
	 * passes; drain goes between; then per-map UpdateScripts; combat
	 * counter; eviction.
	 */
	updateScripts() {
		this.update({ game: this, world: this }); // game script (inherited Scriptable::update)
		this.drainCompletedPaths(this);
		this.partyAttack = false;
		for (const map of this.maps) map.updateScripts(this);
		if (this.partyAttack) {
			this.combatCounter = COMBAT_COUNTER;
		} else if (this.combatCounter) {
			this.combatCounter--;
		}
		// BanterBlockTime self-decrements once per world tick
		// (Game.cpp:1633–1634). BanterBlockFlag never ticks.
		// StateOverrideTime self-decrements once per world tick (Game.cpp:1631–1632);
		// StateOverrideFlag never ticks. While active they override the HELPLESS
		// script-skip (Map.cpp:505). The Actor.cpp:840/4004 morale/charm gates are
		// unported (the sim has no morale-break / charm-override system).
		if (this.stateOverrideTime) this.stateOverrideTime--;
		if (this.banterBlockTime) this.banterBlockTime--;
		this.#evict();
	}

	/**
	 * Advance the simulation headlessly by n world ticks.
	 * @param {number} n
	 */
	advanceTicks(n) {
		if (!Number.isInteger(n) || n < 0) throw new RangeError(`advanceTicks(${n})`);
		for (let i = 0; i < n; i++) this.worldTick();
		return this;
	}
}
