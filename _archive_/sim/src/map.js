// Map port: the per-area update pass of core/Map.cpp (UpdateScripts is
// Map.cpp:424). Owns actors and area entities; decides which actors
// *evaluate scripts* this tick vs. only animate. The sim never reads a
// renderer: visibility/explore rules arrive through injected hooks, so
// headless runs are deterministic and hosts supply the real rules later.
// SPDX-License-Identifier: GPL-2.0-or-later

import { PATH_MAP_FLAGS } from "@grb/core";

import { CON_FATIGUE_COLUMN, ensureLoreMod, loreBonus } from "./ability-bonuses.js";
import { applyHasteApr, die, FIST, reevaluateTargets, refreshDexterityAc } from "./combat.js";
import {
	EA,
	IF_INTRAP,
	IF_JUSTDIED,
	IF_USEEXIT,
	MC_LIMBO_CREATURE,
	STATE_HELPLESS,
	TRAP_NPC,
	TRAVEL_DEACTIVATED,
	TRIGGER_CLICKED,
	TYPE,
} from "./constants.js";
import { containerAt as containerAtLaw } from "./containers.js";
import { describeActor } from "./debug-label.js";
import { DOOR_CANTCLOSE, DOOR_LOCKED } from "./doors.js";
import { monsterAiTick } from "./encounters.js";
import { info } from "./log.js";
import { updateModalState } from "./modal.js";
import { doStepForActor, Movable } from "./movable.js";
import { isVisibleLOS, isVisibleLOSFromCells } from "./pathfinder.js";
import { pcfSanctuary } from "./pcf.js";
import { roll } from "./rng.js";
import { Scriptable } from "./scriptable.js";
import { applyConRegen, OPCODE_CHARM } from "./spells.js";
import { STAT, STATE, StatTable } from "./stats.js";
import { triggerTrap } from "./thieving.js";

// Party sight radius in searchmap cells (≈ GemRB Explore::MaxVisibility on
// the 16×12 nav grid). Cells beyond this are fogged until approached.
const FOG_RADIUS = 22;
// Re-explore sight every N world ticks (≈300 ms at 10 Hz) or when a party
// member changes cell — keeps the per-tick cost low while the fog overlay
// and actor culling stay responsive (Map::UpdateFog cadence).
const FOG_EVERY = 3;

/**
 * The per-actor stat-refresh pass — Map::UpdateEffects → Actor::RefreshEffects
 * (Map.cpp:1602–1609, Actor.cpp:2890–2894): the recompute law in three lines —
 * ResetStats (Modified = BaseStats, PrevStats snapshot), every live
 * effect re-applies onto the clean base, endPass() clears PrevStats
 * (Actor.cpp:2669–2699, 2740+, 2775) — plus the haste APR block that
 * RefreshEffects runs after ALL modifiers (:2837–2855; order mirrors the
 * upstream PrevStats=null tail at :2775 preceding it at :2837). Tests drive
 * this exact function, so the map tick and the unit tests cannot drift.
 *
 * @param {import("./scriptable.js").Scriptable} actor
 * @param {import("./game.js").Game} game
 */
/**
 * Actor::GetSkillBonus (Actor.cpp) — the thieving-skill race + dex bonus for a
 * skillrac/skilldex column. skilldex empty → 0; the race row (GetSubRace, which
 * is IE_RACE on BG2 — the 3ed subrace mangle is dead) sets the base, the dex row
 * (IE_DEX) adds. The skillrac/skilldex tables are retail data — injected via
 * game.skillRac / game.skillDex (arrays of rows, row[0] = race/dex key).
 */
export function getSkillBonus(actor, col, game) {
	const skilldex = game?.skillDex;
	if (!skilldex?.length) return 0; // skilldex.empty() → 0
	let bonus = 0;
	const race = actor.stats?.getStat(STAT.RACE) ?? 0; // GetSubRace (BG2 = IE_RACE)
	for (const row of game?.skillRac ?? []) {
		if (row[0] === race && col < row.length) {
			bonus = row[col] ?? 0;
			break;
		}
	}
	const dex = actor.stats?.getStat(STAT.DEX) ?? 0;
	for (const row of skilldex) {
		if (row[0] === dex && col < row.length) {
			bonus += row[col] ?? 0;
			break;
		}
	}
	return bonus;
}

export function refreshActorEffects(actor, game) {
	actor.stats?.resetStats();
	// Capture the pre-recompute Modified snapshot before endPass() clears it — the
	// PCF post-change loop (Actor.cpp:2858) compares against it after ALL modifiers.
	const previous = actor.stats?.prevStats ?? null;
	actor.fxqueue?.refresh(game);
	actor.stats?.endPass();
	// RefreshEffects charm-break (Actor.cpp:2780–2801): the charmer hurt us
	// (attackedBy recorded LastAttacker) — snap out of a plain charm. EA_CHARMED +
	// a good attacker → ENEMY; EA_CHARMEDPC + an evil attacker → PC; remove the
	// plain charm effect (Parameter2 1, or its no-message twin 1001). Deviation:
	// the sim reads actor.lastAttacker (the attacker reference attackedBy stores)
	// instead of iterating the attackedby trigger list + GetActorByGlobalID.
	const attacker = actor.lastAttacker;
	if (attacker && actor.fxqueue) {
		const ea = actor.stats?.getStat(STAT.EA) ?? actor.allegiance ?? 0;
		const attackerEA = attacker.stats?.getStat(STAT.EA) ?? attacker.allegiance ?? 0;
		let revertToEA = 0;
		if (ea === EA.CHARMED && attackerEA <= EA.GOODCUTOFF)
			revertToEA = EA.ENEMY; // :2785
		else if (ea === EA.CHARMEDPC && attackerEA >= EA.EVILCUTOFF) revertToEA = EA.PC; // :2787
		if (revertToEA) {
			let charmfx = actor.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1); // :2792
			if (!charmfx) charmfx = actor.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1001); // :2793
			if (charmfx) {
				actor.stats?.setBase(STAT.EA, revertToEA); // :2795 SetStat(IE_EA)
				actor.allegiance = revertToEA;
				actor.fxqueue.removeEffect(charmfx); // :2796
			}
		}
	}
	// DEX→AC bucket (combat.js refreshDexterityAc — SetDexterityBonus at
	// Actor.cpp:2806, before the haste tail; wisdom :2803 is dead-0 on BG2).
	refreshDexterityAc(actor, game);
	// RefreshPCStats lore limb (Actor.cpp:3108): Modified[LORE] += INT/WIS lore
	// bonuses. Only player-class actors get RefreshPCStats upstream.
	if (actor.stats && actor.isPC) {
		ensureLoreMod(game);
		// RefreshPCStats thieving-skill dex/race bonuses (Actor.cpp:3128–3143):
		// each skill += GetSkillBonus(col). BG2 (non-3ed) also adjusts traps /
		// detect illusion / set traps; tieflings (race 153) get +20 pickpocket.
		const addSkill = (stat, col) =>
			actor.stats.setModifiedRaw?.(
				stat,
				actor.stats.getStat(stat) + getSkillBonus(actor, col, game),
			);
		addSkill(STAT.PICKPOCKET, 1); // :3131
		if ((actor.stats.getStat(STAT.RACE) ?? 0) === 153) {
			actor.stats.setModifiedRaw?.(STAT.PICKPOCKET, actor.stats.getStat(STAT.PICKPOCKET) + 20); // :3132
		}
		addSkill(STAT.LOCKPICKING, 2); // :3135
		addSkill(STAT.TRAPS, 3); // :3138
		addSkill(STAT.DETECTILLUSIONS, 6); // :3139
		addSkill(STAT.SETTRAPS, 7); // :3140
		addSkill(STAT.STEALTH, 4); // :3142
		addSkill(STAT.HIDEINSHADOWS, 5); // :3143
		// RefreshPCStats intoxication (Actor.cpp:3035–3055): recover 1 point per
		// RECOVERY_RATE seconds (intoxcon, by CON); intoxmod gives the luck/morale
		// offsets at the current intoxication level. Both tables are absent on the
		// demo → recovery/modifiers silent (injectable for tests).
		let intoxLuck = 0;
		let intoxMorale = 0;
		const intox = actor.stats.getBase(STAT.INTOXICATION) | 0;
		if (intox > 0 && game.intoxCon) {
			const con = actor.stats.getStat(STAT.CON);
			const rate = Math.min(100, game.intoxCon[con]?.RECOVERY_RATE ?? 0);
			const tps = game.time?.ticksPerSec ?? 15;
			if (rate && game.gameTime % (tps * rate) === 0) {
				actor.stats.setBase(STAT.INTOXICATION, intox - 1);
			}
		}
		const intoxNow = actor.stats.getBase(STAT.INTOXICATION) | 0;
		if (intoxNow > 0 && game.intoxMod) {
			intoxLuck = game.intoxMod[intoxNow]?.LUCK ?? 0;
			intoxMorale = game.intoxMod[intoxNow]?.MORALE ?? 0;
		}
		const int = actor.stats.getStat(STAT.INT);
		const wis = actor.stats.getStat(STAT.WIS);
		const bonus = loreBonus(game.loreMod, 0, int) + loreBonus(game.loreMod, 0, wis);
		actor.stats.setModifiedRaw?.(STAT.LORE, actor.stats.getStat(STAT.LORE) + bonus);
		// RefreshPCStats morale recovery (Actor.cpp:3066–3080): every
		// MORALERECOVERYTIME ticks morale drifts toward 10 + intoxMorale; no
		// recovery time pins it at 10. ShouldModifyMorale is true on BG2.
		const mrec = actor.stats.getStat(STAT.MORALERECOVERYTIME);
		if (mrec) {
			if (game.gameTime % mrec === 0) {
				const morale = actor.stats.getBase(STAT.MORALE) | 0;
				if (morale < 10) actor.stats.setBase(STAT.MORALE, morale + 1 + intoxMorale);
				else if (morale > 10 + intoxMorale) actor.stats.setBase(STAT.MORALE, morale - 1);
			}
		} else {
			actor.stats.setBase(STAT.MORALE, 10);
		}
		// UpdateFatigue (Actor.cpp:3174–3210): fatigue accrues every 4 in-game
		// hours since last rest, then the CON fatigue bonus reduces it. The
		// fatigmod.2da luck modifier is unported (table absent on the demo).
		if (game.gameTime && !game.activeDialog?.freezeScripts && !game.cutSceneMode) {
			const hourSize = game.time?.hourSize ?? 4500;
			actor.timers = actor.timers ?? {};
			const fatigue = actor.stats.getBase(STAT.FATIGUE) | 0;
			if (!actor.timers.lastRested) {
				// just loaded: approximate last rest (:3184)
				actor.timers.lastRested = game.gameTime - 2 * hourSize * (2 * fatigue + 1);
			} else if (actor.timers.lastFatigueCheck) {
				const diff =
					Math.floor((game.gameTime - actor.timers.lastRested) / (4 * hourSize)) -
					Math.floor((actor.timers.lastFatigueCheck - actor.timers.lastRested) / (4 * hourSize));
				if (diff) actor.stats.setBase(STAT.FATIGUE, fatigue + diff);
			}
			actor.timers.lastFatigueCheck = game.gameTime;
			const conmod = game.hpConMod;
			const max = game.maximumAbility ?? 25;
			const con = Math.max(0, Math.min(actor.stats.getStat(STAT.CON), max));
			const fatigueBonus = conmod ? (conmod[CON_FATIGUE_COLUMN * (max + 1) + con] ?? 0) : 0;
			const cur = actor.stats.getBase(STAT.FATIGUE) | 0;
			actor.stats.setBase(STAT.FATIGUE, cur >= fatigueBonus ? cur - fatigueBonus : 0);
		}
		// RefreshPCStats luck tail (Actor.cpp:3112): Modified[LUCK] += difficulty
		// luck mod + intoxication luck. difficultyLuckMod is a game config var.
		const luckMod = (game.difficultyLuckMod ?? 0) + intoxLuck;
		if (luckMod) actor.stats.setModifiedRaw?.(STAT.LUCK, actor.stats.getStat(STAT.LUCK) + luckMod);
		// CON regen (Actor.cpp:3118–3127) lives INSIDE RefreshPCStats, which only
		// runs for HasPlayerClass() actors (:2808) — so it is PC-only, after the
		// luck tail and before the haste APR tail (:2839). Round 234: it used to
		// run for every actor outside this gate; monsters must not CON-regen.
		// (isPC approximates HasPlayerClass, the same deviation as the limbs above.)
		applyConRegen(actor, game);
	}
	if (actor.stats) applyHasteApr(actor.stats); // :2839, after everything
	// checkHP delayed-HP hack (Actor.cpp:2822–2836): a max-HP change arms
	// Timers.checkHP (pcf_maxhitpoint :1177); on the NEXT tick re-assert the
	// current HP through the pcf_hitpoint clamp (:1145) — clamp to the new max,
	// die if it lands at 0. Deviation: the chargen RealTime<1000 lastConBonus
	// limb (:2830) is unported (no chargen RealTime context); the sim reads
	// actor.hp (the base-HP stand-in) rather than BaseStats[IE_HITPOINTS].
	const timers = actor.timers;
	if (timers?.checkHP && timers.checkHPTime !== game.gameTime) {
		timers.checkHP = 0; // :2828
		let newHP = actor.hp ?? 0;
		const maxhp = actor.hpMax ?? 0;
		if (maxhp && newHP > maxhp) newHP = maxhp; // :1152
		const state = actor.stats?.getStat(STAT.STATE_ID) ?? 0;
		if (!(state & STATE.DEAD)) {
			// :2833
			if (newHP <= 0) die(actor);
			else actor.hp = newHP;
		}
	}
	// PCF post-change loop (Actor.cpp:2858–2864): after ALL modifiers (including
	// RefreshPCStats), dispatch the post-change function for each stat whose
	// Modified value changed from the pre-recompute snapshot. game.pcfRegistry
	// (a Map stat → handler(actor, old, new, game)) stands in for the
	// post_change_functions table — only registered PCFs fire. Deviation: the
	// `first` all-PCF-fire on actor creation is unported (changed-stat only).
	if (actor.stats && previous && game?.pcfRegistry) {
		for (const [stat, handler] of game.pcfRegistry) {
			const prev = previous[stat] ?? 0;
			const cur = actor.stats.getStat(stat);
			if (cur !== prev) handler(actor, prev, cur, game);
		}
	}
	// RefreshEffects sanctuary re-assert (Actor.cpp:2869–2870): the overlay bitfield
	// (IE_SANCTUARY) changed from base → re-assert the overlay VVCs (presentation seam).
	if (actor.stats) {
		const base = actor.stats.getBase(STAT.SANCTUARY);
		const mod = actor.stats.getStat(STAT.SANCTUARY);
		if (mod !== base) pcfSanctuary(actor, base, mod, game);
	}
}

export class AreaMap {
	/** @param {{ id?: string, script?: Scriptable, searchmap?: import("./searchmap.js").Searchmap }} [opts] */
	constructor({ id = "", script = null, searchmap = null } = {}) {
		this.id = id;
		/** area script (ST_AREA); may be absent. */
		this.script = script;
		/** ARE MapEnv area-type mask (core/are.js header.areaType) — the
		 * comment.2DA matcher key (Game.cpp:2566, banter.js). 0 = no
		 * comment rows ever match. */
		this.areaType = 0;
		/** nav grid for this area; null until the host attaches it (searchmap.js). */
		this.searchmap = searchmap;
		/** exposed so movable.js/tests reference the same constants (@grb/core). */
		this.searchmapFlags = PATH_MAP_FLAGS;
		// Fog of war (Map.h:293–295, Map.cpp:2711–2719): `visibleCells` is a
		// per-tick sight cache, `exploredCells` persistent. Off by default (the
		// viewer is a debug surface); the dev-panel toggle enables it, mirroring
		// DEBUG_SHOW_FOG_* when disabled.
		this.fogEnabled = false;
		this.visibleCells = new Set();
		this.exploredCells = new Set();
		this._fogKey = "";
		this._fogTick = 0;
		// Bumped whenever the visible set is re-explored; the host rebuilds its
		// terrain-fog overlay only when this changes.
		this.fogVersion = 0;
		/** @type {Scriptable[]} actors, in insertion order. */
		this.actors = [];
		/** @type {import("./doors.js").Door[]} ARE doors, in record order (round 69). */
		this.doors = [];
		this.containers = [];
		this.infoPoints = [];
		/** @type {{ flags?: number }[]} spawn points (phase 10 rest/spawn work). */
		this.spawnPoints = [];
		/** ARE rest-encounter header (GetRestHeader, AREImporter.cpp:522); null
		 * when the area has no rest spawns. Mounted at area boot (r286). */
		this.restHeader = null;
		/**
		 * Live projectiles (GemRB Map::projectiles, Map.h) — drained each
		 * tick by updateProjectiles (Map.cpp:1610–1620).
		 * @type {import("./projectiles.js").Projectile[]}
		 */
		this.projectiles = [];
		/**
		 * ARE Entrance records { name, pos, face } (GemRB Map::entrances) —
		 * where the party materializes when a travel region names this area.
		 */
		this.entrances = [];
		/**
		 * ARE travel regions (infoPoints type 2, GemRB AreaImporter):
		 * { name, dest, entrance, polygon: {x,y}[] }. Stepping inside one
		 * transfers the actor to `dest`, at its entrance named `entrance`.
		 */
		this.travelRegions = [];
		/**
		 * Actor scheduling partition — returns "run" (scripts + movement),
		 * "display" (animation only; GemRB: visible-but-unexplored or
		 * off-screen neutral), or "ignore". Hook so hosts can wire real
		 * viewport/explored rules (Map.cpp:424 queue partition).
		 * @type {(actor: Scriptable) => "run" | "display" | "ignore"}
		 */
		this.runModeFor = () => "run";
	}

	/**
	 * Which travel region (if any) contains this world point. GemRB checks
	 * travel regions against the moving actor each tick; the host performs
	 * the actual area swap (loading ARE/WED/TIS is I/O, above the sim).
	 * Ray-casting point-in-polygon, standard even-odd rule.
	 * @param {{ x: number, y: number }} pos
	 * @returns {{ name: string, dest: string, entrance: string, flags?: number } | null}
	 */
	findTravelTarget(pos) {
		for (const t of this.travelRegions) {
			if (t.flags & TRAVEL_DEACTIVATED) continue; // InfoPoint.cpp:62–64
			let inside = false;
			for (let i = 0, j = t.polygon.length - 1; i < t.polygon.length; j = i++) {
				const a = t.polygon[i];
				const b = t.polygon[j];
				if (
					a.y > pos.y !== b.y > pos.y &&
					pos.x < ((b.x - a.x) * (pos.y - a.y)) / (b.y - a.y) + a.x
				) {
					inside = !inside;
				}
			}
			if (inside) return t;
		}
		return null;
	}

	/** Point-in-region test: the polygon (even-odd ray cast) when present, else
	 * the bounding box (the small clickable-radius regions, are.js:301–308). */
	pointInRegion(pos, ip) {
		const poly = ip.polygon;
		if (poly && poly.length >= 3) {
			let inside = false;
			for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
				const a = poly[i];
				const b = poly[j];
				if (
					a.y > pos.y !== b.y > pos.y &&
					pos.x < ((b.x - a.x) * (pos.y - a.y)) / (b.y - a.y) + a.x
				) {
					inside = !inside;
				}
			}
			return inside;
		}
		const b = ip.bbox;
		return b && pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h;
	}

	/**
	 * Walk-triggered traps — InfoPoint::Entered (InfoPoint.cpp:185–211), the
	 * ST_PROXIMITY trap-region arm. Each tick, an actor standing in a trapped
	 * region springs it unless it is already in a trap (IF_INTRAP, :191), is
	 * disarming this very trap (:196), or the TRAP_NPC flag XOR its
	 * extended-party membership says the trap is not for it (:201). The trap's
	 * triggers land on its scriptable (the BCS script fires the trap spell).
	 * IF_INTRAP is cleared once the actor leaves every trap region. Deviations:
	 * the travel-region / TRAP_USEPOINT distance arms (:171–184) are travel-only
	 * and unported here; the trap spell itself is script-driven (the sim fires
	 * the triggers, the script casts).
	 */
	checkTrapRegions(actor, game) {
		if (!actor.pos || actor.dead) return;
		let inTrap = false;
		for (const ip of this.infoPoints) {
			if (ip.type !== 1 || ip.bogus) continue; // ST_PROXIMITY only
			if (!this.pointInRegion(actor.pos, ip)) continue;
			inTrap = true;
			if (!ip.trapped) continue;
			if ((actor.internalFlags ?? 0) & IF_INTRAP) continue; // :191
			if (actor.disarmingTrap != null && actor.disarmingTrap === ip.globalId) continue; // :196
			const ea = actor.allegiance ?? actor.stats?.getStat(STAT.EA) ?? 0;
			const inExtParty = ea <= EA.FAMILIAR || actor.isPC || game.party?.includes(actor);
			// :201 (Flags & TRAP_NPC) ^ IsInExtendedParty (verbatim bitwise XOR).
			if (!((ip.flags & TRAP_NPC) ^ (inExtParty ? 1 : 0))) continue;
			const res = triggerTrap(ip, actor.globalId); // :205
			if (res.triggered) {
				for (const t of res.triggers) ip.scriptable?.addTrigger?.(t.id, t.param);
				actor.internalFlags = (actor.internalFlags ?? 0) | IF_INTRAP;
			}
		}
		if (!inTrap) actor.internalFlags = (actor.internalFlags ?? 0) & ~IF_INTRAP;
	}

	/**
	 * Map::CheckRestInterruptsAndPassTime (Map.cpp:2943–3005) — the rest-spawn
	 * interrupt loop, called per rest hour-block by Game::RestPartyInternal
	 * (Game.cpp:1849). No rest header → advance the full time, return 0. Else roll
	 * the day/night chance; on an interrupt, spawn CREs under the difficulty
	 * budget `partyLevel * Difficulty` (each spawn costs the creature's XP level,
	 * SpawnCreature :2844/:2855) up to Maximum, and return the hours NOT slept.
	 * Deviations: the IWD_REST_SPAWNS branch (:2962) is dead on BG2; the spawn
	 * itself rides the spawnRestCreature seam (the actual CRE load is a follow-up).
	 * @returns {number} hours not slept (0 = the full rest passed)
	 */
	checkRestInterruptsAndPassTime(pos, hours, day, game) {
		const rh = this.restHeader;
		const hourSize = game.time?.hourSize ?? 0;
		if (!rh?.creatureNum || !rh?.enabled || !rh?.maximum) {
			game.advanceTime(hours * hourSize); // :2947
			return 0;
		}
		const chance = day ? rh.dayChance : rh.nightChance; // :2952
		if (roll(game.rng, 1, 100, -1) >= chance) {
			// :2953 RAND(0,99) < chance interrupts; no interrupt → full time.
			game.advanceTime(hours * hourSize);
			return 0;
		}
		let spawnamount = Math.max(1, game.getTotalPartyLevel() * rh.difficulty); // :2985
		let spawncount = 0;
		for (let i = 0; i < hours; i++) {
			const idx = roll(game.rng, 1, rh.creatureNum, -1); // :2989
			const creResRef = rh.creatureRefs[idx];
			if (!creResRef || creResRef === "*") {
				game.advanceTime(hourSize); // :2992 missing creature
				continue;
			}
			game.onRestInterrupt?.({ strref: rh.strrefs[idx], creResRef }); // :2996
			while (spawnamount > 0 && spawncount < rh.maximum) {
				// :2998 SpawnCreature decrements the budget by the creature's level.
				const cost = this.spawnRestCreature(
					pos,
					creResRef,
					rh,
					game,
					spawnamount,
					spawncount === 0,
				);
				if (!cost) break;
				spawnamount -= cost;
				spawncount++;
			}
			return hours - i; // :3002 interrupted — the hours not slept
		}
		return 0;
	}

	/**
	 * Map::SpawnCreature (Map.cpp:2819) rest-spawn seam. Spawns one rest creature
	 * near pos and returns its XP-level budget cost (0 = no spawn). The host/test
	 * may override via map.onSpawnRestCreature. Default: a synthetic hostile
	 * creature (the spawnAmbush pattern, cost 1) — deviation: the actual CRE load
	 * from restHeader.creatureRefs (gamedata->GetCreature + AddActor) is a
	 * follow-up; SpawnGroups (spawns.2da) are unported.
	 */
	spawnRestCreature(pos, creResRef, rh, game, budget, first) {
		if (this.onSpawnRestCreature) {
			return this.onSpawnRestCreature(pos, creResRef, rh, game, budget, first);
		}
		const cpl = 1; // the synthetic creature's power level (IE_XP stand-in)
		if (!first && budget < cpl) return 0; // :2848 level >= cpl || first
		const a = new Scriptable({ type: TYPE.ACTOR, scriptName: creResRef });
		a.stats = new StatTable();
		a.stats.seedBase(STAT.VISUALRANGE, 28);
		a.stats.seedBase(STAT.APR, 2);
		a.hp = a.hpMax = 12;
		a.allegiance = EA.EVILCUTOFF + 1;
		a.ac = 6;
		a.thac0 = 15;
		a.weapon = { ...FIST };
		a.monsterAi = true;
		a.pos = { x: pos.x, y: pos.y };
		a.movable = new Movable({ actor: a, map: this });
		this.addActor(a, game);
		return cpl;
	}

	/**
	 * Which container covers this world point — TileMap::GetContainer
	 * (TileMap.cpp:175–197) verbatim, see containers.js.
	 * @param {{ x: number, y: number }} pos
	 * @param {number} [type] -1 = any; empty piles invisible (type 4 still finds them)
	 */
	containerAt(pos, type = -1) {
		return containerAtLaw(this.containers, pos, type);
	}

	/** Actors must be added through the game so GlobalID order is global. */
	addActor(actor, game) {
		if (!game) throw new Error("Map.addActor requires the owning Game (GlobalID assignment)");
		actor.globalId = game.nextGlobalId();
		return this.#attachActor(actor);
	}

	/**
	 * Map::CanFree (Map.cpp:2607): a map with protected actors cannot be evicted.
	 * IsInExtendedParty (Actor.cpp:11353: IE_EA <= EA_FAMILIAR || InParty),
	 * IF_USEEXIT, and MC_LIMBO_CREATURE each block eviction. Deviations: the
	 * AF_CHASE-action-targeting-a-PC and cutscene-runner limbs are unported (no
	 * action flags / CurrentActionTarget / cutscene runner in the sim).
	 */
	canFree(game) {
		for (const actor of this.actors) {
			const ea = actor.allegiance ?? actor.stats?.getStat(STAT.EA) ?? EA.NEUTRAL;
			if (ea <= EA.FAMILIAR || game.party.includes(actor)) return false;
			if ((actor.internalFlags ?? 0) & IF_USEEXIT) return false;
			if ((actor.stats?.getStat(STAT.MC_FLAGS) ?? 0) & MC_LIMBO_CREATURE) return false;
		}
		return true;
	}

	/**
	 * Map::AutoLockDoors (Map.cpp:253 → TileMap.cpp:113): on a rest time-skip,
	 * randomly close doors — but only with RANDOM_BANTER_DIALOGS (BG1; BG2 has
	 * it off, gemrb.ini:144, so this is a no-op on the demo). Each door that can
	 * auto-close (not DOOR_CANTCLOSE|DOOR_LOCKED, Door.h:110 CantAutoClose) has a
	 * 50% chance (Roll(1,2,-1)) of being closed.
	 */
	autoLockDoors(game) {
		if (!game.randomBanterDialogs) return; // TileMap.cpp:115 feature gate
		for (const door of this.doors) {
			if (door.flags & (DOOR_CANTCLOSE | DOOR_LOCKED)) continue; // CantAutoClose
			if (game.rng() < 0.5) continue; // Roll(1,2,-1) — 50% skip
			door.setDoorOpen(false, { playsound: false, openerId: 0 });
		}
	}

	/** MoveBetweenAreasCore (GSUtils.cpp:1382–1413): move the existing actor.
	 * Map::RemoveActor (Map.cpp:2588–2600) clears its old path and stamp.
	 * The action queue can contain valid work for the destination. */
	moveActorTo(actor, destination, { pos, face = -1 }) {
		this.detachActor(actor);
		return destination.attachTransferredActor(actor, { pos, face });
	}

	detachActor(actor) {
		const index = this.actors.indexOf(actor);
		if (index < 0) throw new Error(`Actor is not in area ${this.id}`);
		const movable = actor.movable;
		movable?.unstamp();
		movable?.stop("area travel");
		this.actors.splice(index, 1);
		actor.map = null;
	}

	attachTransferredActor(actor, { pos, face = -1 }) {
		actor.pos = { ...pos };
		actor.oldPos = { ...pos };
		if (face >= 0) actor.facing = face;
		if (actor.movable)
			actor.movable = new Movable({ actor, map: this, stepTime: actor.movable.stepTime });
		return this.#attachActor(actor);
	}

	#attachActor(actor) {
		this.actors.push(actor);
		// Scriptable::GetCurrentArea() backlink — Map::AddActor calls
		// actor->SetMap(this) (Map.cpp:1751), and Shout() broadcasts to the
		// shouter's area only (Map.cpp:1623).
		actor.map = this;
		actor.areaId = this.id;
		if (actor.movable) actor.movable.stamp(); // GemRB Map::AddActor → BlockSearchMapFor
		info("Map", "{} entered area {}", describeActor(actor), this.id || "(unnamed)");
		return actor;
	}

	/**
	 * GemRB Map::GetBlocked(px, py) — PathMapFlags at a nav pixel.
	 */
	blockedFlagsAt(px, py) {
		if (!this.searchmap) return 0;
		const { cx, cy } = this.searchmap.cellFromPixels(px, py);
		return this.searchmap.cellFlags(cx, cy);
	}

	/**
	 * GemRB Map::IsVisibleLOS (Map.cpp:2314–2317): SIDEWALL (and via the
	 * GetBlockedTile fixup, DOOR_OPAQUE) obstructs LOS between two world px;
	 * IMPASSABLE terrain and stamped actors do not. Without a searchmap the
	 * area is fully visible (the law has no terrain to consult).
	 */
	isVisibleLOS(s, d) {
		if (!this.searchmap) return true;
		return isVisibleLOS(this.searchmap, s, d);
	}

	/**
	 * Map::IsVisible (Map.cpp:2711–2714): the point is within a living party
	 * member's sight radius AND has line-of-sight (NO_SEE/SIDEWALL block).
	 * Evaluated on demand (one short ray per party member) so idle ticks stay
	 * cheap; a positive answer also marks the cell explored. With fog disabled
	 * (dev toggle ≈ DEBUG_SHOW_FOG_INVISIBLE) or no searchmap, all is visible.
	 * @param {{x:number,y:number}} pos world px
	 */
	isVisible(pos) {
		if (!this.fogEnabled || !this.searchmap || !pos) return true;
		const sm = this.searchmap;
		const c = sm.cellFromPixels(pos.x, pos.y);
		const idx = c.cy * sm.width + c.cx;
		if (this.visibleCells.has(idx)) return true;
		for (const a of this._fogParty ?? []) {
			const p = sm.cellFromPixels(a.pos.x, a.pos.y);
			const dx = p.cx - c.cx;
			const dy = p.cy - c.cy;
			if (dx * dx + dy * dy > FOG_RADIUS * FOG_RADIUS) continue;
			// fromCells wants {x,y} cell coords, not the {cx,cy} pick shape.
			if (isVisibleLOSFromCells(sm, { x: p.cx, y: p.cy }, { x: c.cx, y: c.cy })) {
				this.visibleCells.add(idx);
				this.exploredCells.add(idx);
				return true;
			}
		}
		return false;
	}

	/** Map::IsExplored (Map.cpp:2716–2719): the persistent explored set. */
	isExplored(pos) {
		if (!this.fogEnabled || !this.searchmap || !pos) return true;
		const { cx, cy } = this.searchmap.cellFromPixels(pos.x, pos.y);
		return this.exploredCells.has(cy * this.searchmap.width + cx);
	}

	/** GemRB wall-face query used by the four-corner DoStep probe. */
	wallFaceAt(px, py, sideWallBit) {
		return (this.blockedFlagsAt(px, py) & sideWallBit) !== 0;
	}

	/**
	 * GemRB Map::GetActor(point, flags): the actor whose circle covers the
	 * point (radius: GemRB CircleSize2Radius ≈ 12 px per circle unit on the
	 * 16×12 nav grid — approximation until CIRCLES.2DA templates land).
	 */
	blockingActorAt(px, py, self) {
		for (const a of this.actors) {
			if (a === self || a.blocksSearchMap === false || a.dead) continue;
			if (!a.pos) continue;
			const r = (a.circleSize ?? 1) * 12;
			const dx = px - a.pos.x;
			const dy = py - a.pos.y;
			if (dx * dx + dy * dy <= r * r) return a;
		}
		return null;
	}

	/**
	 * Fog-of-war tick (Map::UpdateFog, Map.cpp:3086): refresh the living-party
	 * sight sources and re-explore sight on a throttled cadence (or when a
	 * party member changes cell). `exploredCells` persists; `visibleCells` is
	 * the current sight set used by culling and the terrain-fog overlay.
	 * @param {import("./game.js").Game} game
	 */
	updateFog(game) {
		this._fogParty = (game?.party ?? []).filter((a) => a && a.pos && !a.dead && a.map === this);
		if (!this.fogEnabled || !this.searchmap) return;
		this._fogTick++;
		const sm = this.searchmap;
		const key = this._fogParty
			.map((a) => {
				const c = sm.cellFromPixels(a.pos.x, a.pos.y);
				return `${c.cx},${c.cy}`;
			})
			.join("|");
		if (key === this._fogKey && this._fogTick % FOG_EVERY !== 0) return;
		this._fogKey = key;
		this.exploreSight();
	}

	/**
	 * Map::ExploreMapChunk (Map.cpp:3032–3084): each living party member
	 * uncovers a radius of cells with line-of-sight (NO_SEE/SIDEWALL block),
	 * writing the current `visibleCells` and the persistent `exploredCells`.
	 */
	exploreSight() {
		const sm = this.searchmap;
		if (!sm) return;
		this.visibleCells.clear();
		const R = FOG_RADIUS;
		for (const a of this._fogParty ?? []) {
			const c = sm.cellFromPixels(a.pos.x, a.pos.y);
			for (let dy = -R; dy <= R; dy++) {
				for (let dx = -R; dx <= R; dx++) {
					if (dx * dx + dy * dy > R * R) continue;
					const cx = c.cx + dx;
					const cy = c.cy + dy;
					if (!sm.inBounds(cx, cy)) continue;
					const idx = cy * sm.width + cx;
					if (this.visibleCells.has(idx)) continue;
					// fromCells wants {x,y} cell coords, not the {cx,cy} pick shape.
					if (isVisibleLOSFromCells(sm, { x: c.cx, y: c.cy }, { x: cx, y: cy })) {
						this.visibleCells.add(idx);
						this.exploredCells.add(idx);
					}
				}
			}
		}
		this.fogVersion++;
	}

	/** GameControl.cpp:2090–2112, clicked ST_TRIGGER. */
	clickRegion(region, actor, game) {
		const owner = region.scriptable;
		if (owner?.map !== this || actor.map !== this || region.flags & TRAVEL_DEACTIVATED) return;
		if (game.activeDialog?.freezeScripts) return;
		owner.addTrigger(TRIGGER_CLICKED, actor.globalId);
		owner.scripts[0].update(owner, { game, map: this, world: game });
		owner.clearTriggers();
		owner.processActions();
	}

	/** Effects expire/refresh here (phase 6 lands the EffectQueue).
	 * Map::UpdateEffects (Map.cpp:1602–1608) iterates actors in REVERSE
	 * (`while (i--)`) — the order is load-bearing for the shared RNG stream
	 * when several actors' effects roll dice in the same tick. */
	updateEffects(game) {
		for (let i = this.actors.length - 1; i >= 0; i--) {
			refreshActorEffects(this.actors[i], game);
		}
	}

	/** Map::AddProjectile append (see body; GemRB Map.cpp:2485–2501). */
	addProjectile(pro) {
		// GemRB Map::AddProjectile (Map.cpp:2485–2501) chains
		// MoveTo(this, source) + SetupZPos + SetTarget(actorID) before
		// appending; our Projectile ctor performs the MoveTo/SetTarget work
		// (SetupZPos is display-only, unmodeled), so this is just the append.
		this.projectiles.push(pro);
		return pro;
	}

	/** Projectile::Update equivalents (phase 7). */
	updateProjectiles(game) {
		for (const p of this.projectiles ?? []) {
			p.update?.(game);
			if (p.intact === false) this.projectiles.splice(this.projectiles.indexOf(p), 1);
		}
	}

	/**
	 * Map::UpdateScripts (Map.cpp:424). Order-sensitive:
	 * area script first (scripts can add actors → snapshot), then per
	 * actor: fx cleanup → HELPLESS skip → scripts → state bookkeeping →
	 * movement; then display-only actors; then doors/containers/points;
	 * then spawn points.
	 * @param {import("./game.js").Game} game
	 */
	updateScripts(game) {
		const ctx = { game, map: this, world: game };
		// Area-activation law (Map::UpdateScripts, Map.cpp:428-449): with no
		// party member on the map the whole update returns early — area and
		// actor scripts alike freeze (upstream's else-branch runs only
		// ProcessActions(), but our Scriptable.update fuses script tick and
		// action drain, so the whole pass is skipped). DEV: the `MasterArea`
		// exemption in the guard is unported (BG2 areas are never master
		// areas). This is the map-level counterpart to the per-script
		// See/Range content gates: scripted events only ever happen "around"
		// the party because the party anchors the map.
		// Map.cpp:2447–2455 and Actor.cpp:5788–5792 remove actors marked
		// for cleanup before building the script queues.
		for (let i = this.actors.length - 1; i >= 0; i--) {
			const actor = this.actors[i];
			if (!actor.destroyed) continue;
			const partySlot = game.party?.indexOf(actor) ?? -1;
			if (partySlot >= 0) game.party.splice(partySlot, 1);
			actor.isPC = false;
			actor.map = null;
			actor.areaId = "";
			this.actors.splice(i, 1);
		}
		let hasPCs = false;
		for (const a of this.actors) {
			// upstream tests the InParty flag (Map.cpp:430) — set on joined
			// PCs; our actor model carries isPC, and Game.party is the
			// joined-party list (both mark the same actors in the web host;
			// synthetic PCs may live only in game.party).
			if (a.isPC || game.party?.includes(a)) {
				hasPCs = true;
				break;
			}
		}
		if (!hasPCs) return;
		this.script?.update(ctx);
		// DF_FREEZE_SCRIPTS abort (Map.cpp:472) — a dialog holding the
		// world also aborts the map update (game.advanceTicks gates the same
		// condition one level up; a non-freezing dialog still lets this pass
		// through, matching the per-dialog DialogHandler.cpp:118-124 law).
		if (game.activeDialog?.freezeScripts) return;
		// Scripts may have added actors; iterate a snapshot (Map.cpp:424).
		const snapshot = [...this.actors];
		const run = [];
		const display = [];
		for (const a of snapshot) {
			const mode = this.runModeFor(a);
			if (mode === "run") run.push(a);
			else if (mode === "display") display.push(a);
		}
		// Map::SortQueues (Map.cpp:2465–2472): both queues run in descending
		// screen-Y order (`b->Pos.y < a->Pos.y`). Upstream std::sort is
		// unstable; we keep a stable sort (deviation: equal-Y ties resolve in
		// snapshot order — deterministic where upstream is unspecified).
		const byYDesc = (a, b) => (b.pos?.y ?? 0) - (a.pos?.y ?? 0);
		run.sort(byYDesc);
		display.sort(byYDesc);
		reevaluateTargets(this); // release attackers whose target died
		for (const a of run) {
			// Map.cpp:489–491: an actor that moved to another area mid-pass
			// (area script ran first) no longer scripts from this side.
			if (a.map !== this) continue;
			a.fxqueue?.cleanup(); // expire effects first (Map.cpp:501)
			if (
				((a.state ?? 0) & STATE_HELPLESS) !== 0 &&
				!game.stateOverrideFlag &&
				!game.stateOverrideTime
			) {
				// frozen/stoned/pacified: no scripts, no movement — but the
				// death flag still burns down (Map.cpp:510). StateOverrideFlag/Time
				// override the skip (Map.cpp:505).
				a.internalFlags = (a.internalFlags ?? 0) & ~IF_JUSTDIED;
				continue;
			}
			monsterAiTick(a, game); // spawned ambush creatures acquire + attack
			a.update(ctx); // → TickScripting → script slots
			a.updateActorState?.(game);
			// Actor.cpp:7942/7972 UpdateModalState runs at the end of the actor's
			// animation/state update, once per tick (round 283).
			updateModalState(a, game.gameTime, game);
			doStepForActor(a, game.gameTime); // DoStepForActor (Map.cpp:678)
			this.checkTrapRegions(a, game); // InfoPoint::Entered walk-triggered traps (r285)
		}
		// Map.cpp:566–571: display-only (dead/twitching) actors still get
		// their effect queues cleaned up — "clean up effects on dead actors too".
		for (const a of display) {
			a.fxqueue?.cleanup();
			a.animate?.(game);
		}
		for (const d of this.doors) d.update?.(game);
		// Map.cpp:573–576 runs container actions alongside doors and regions.
		for (const c of this.containers) c.update?.(ctx);
		for (const ip of this.infoPoints) {
			ip.update?.(game);
			// Map.cpp:595–604: enabled regions update their personal clock and
			// action queue just like other scriptables. TRAP_DEACTIVATED
			// (0x100) silences traps/triggers, but ST_TRAVEL regions are
			// exempt (`wasActive = !(Flags & TRAP_DEACTIVATED) || Type ==
			// ST_TRAVEL`) — travel keeps working while deactivated. Raw ARE
			// region type 2 = travel (≡ ST_TRAVEL 3, AREImporter.cpp:2118).
			if (!(ip.flags & TRAVEL_DEACTIVATED) || ip.type === 2) ip.scriptable?.update(ctx);
		}
		this.updateSpawns(game);
	}

	/**
	 * Map::UpdateSpawns (Map.cpp:2915): reactivate SPF_WAIT points only
	 * when no live spawns, party can't see the point, and no PC within
	 * SPAWN_RANGE*2. Needs party + explored data → phase 10; kept explicit
	 * so the hook contract is stable now.
	 */
	updateSpawns(game) {
		// default: no spawn logic (a host hook may implement it)
		this.spawnHook?.(game);
	}
}
