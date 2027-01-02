// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What a queue of effects needs to work on an actor (EffectQueue.cpp).

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LOG_LEVEL, logTo, parseLogLevel } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { withinPersonalRange } from "../core/Core.js";
import { EffectQueue } from "../core/EffectQueue.js";
import { getSpellDistance, seeCore } from "../core/GameScript/GSUtils.js";
import {
	getEffect as interfaceGetEffect,
	getListFrom2DA as interfaceGetListFrom2DA,
	getResRefFrom2DA as interfaceGetResRefFrom2DA,
	roll as interfaceRoll,
} from "../core/Interface.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createEffectServices(boot) {
	const { applyEffectQueueCore, config, gameRef, getString, hf, logger, registry, timeStruct } =
		boot;

	// EffectQueue dispatch services shared by every actor/projectile queue.
	const fxServices = {
		// rule-12 seam for handler-side warnings (e.g. the iwd2-only
		// powerWordStunIwd2 delegate drop in fxSetStun).
		log: (level, category, message) =>
			logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), category, message),
		resolveEffect: (ref) => registry.resolveEffect(ref),
		getOpcodeDesc: (op) => registry.getOpcodeDesc(op),
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
		getGameTime: () => gameRef.game?.gameTime ?? 0,
		defaultTicksPerSec: timeStruct.defaultTicksPerSec,
		// Globals::Init latches (EffectQueue.cpp:67–68) — the queue-side twins of the
		// per-actor svc pair (Actor.js svc(): `third`/`iwd2fx`/`pstflags`). They were
		// supplied NOWHERE here, so every `svc().pstflags`/`svc().iwd2fx` branch inside
		// applyEffect (PST duration override), checkResistances (antimagic), the 3ed MR
		// roll and checkSaves (evasion) read `undefined` → false, i.e. the 2ed law ran on
		// IWD2/PST too. Latent on BG2:EE (iwd2fx is IWD2-only, includes/globals.h:70).
		pstflags: hf(GFFlags.PST_STATE_FLAGS),
		iwd2fx: hf(GFFlags.ENHANCED_EFFECTS),
		// gamedata->GetSpellProt (EffectQueue.cpp:2385) — without it
		// checkIWDTargeting bailed on its first line and the whole IWD/EE splprot ids
		// matcher was dead (the queue logs the miss once; this is the supplier).
		getSpellProt: (idx) => boot.gameData.getSpellProt?.(idx) ?? null,
		// EffectQueue.cpp:2408 — core->Time.GetHour, the DAYTIME targeting row
		getHour: (time) => timeStruct.getHour?.(time) ?? 0,
		// EffectQueue.cpp:2454 — game->GetGlobal("CHAPTER", 0), the CHAPTER_CHECK row
		getGlobal: (key, fallback) => gameRef.game?.getGlobal?.(key, fallback) ?? fallback ?? 0,
		roll: interfaceRoll, // dice semantics (checkLevel DICED, RandomValue, MR rolls)
		hasFeature: hf,
		getCasterObject: (fx) => gameRef.game?.getActorByGlobalID(fx.CasterID) ?? null,
		// core->GetGameControl() (Interface.h) — fx_reveal_tracks' SetTracker call (FXOpcodes.cpp:7952–7957)
		getGameControl: () => boot.coreGameControl,
		getActors: (party) => {
			const map = gameRef.game?.getCurrentArea();
			if (!map) return [];
			return party ? map.actors : map.actors.filter((a) => !a.InParty);
		},
		getParty: () => gameRef.game?.pcs ?? [],
		attackedBy: (target, attacker) => target.attackedBy?.(attacker),
		// EffectQueue.cpp:1246 — displaymsg->DisplayStringName(ed.Strref, WHITE, target, SOUND)
		displayStringName: (ref, color, speaker, flags) =>
			boot.displaymsg.displayStringNameRef(ref, color, speaker, flags),
		// EffectQueue.cpp:989,1055,1060 — displaymsg->DisplayConstantStringName(ref, color, actor);
		// the seam keeps upstream's argument order so a call site cannot drop one silently.
		displayConstantStringName: (ref, color, actor) =>
			boot.displaymsg.displayConstantStringName(ref, color, actor),
		// (EffectQueue.cpp:1682–1694's removal feedback uses the loadTable /
		// displayRollStringName seams defined further down this same object — w9-EFFECTS-2.)
		getSpell: (ref) => boot.gameData.getSpell(ref, true),
		// RemoveAllEffects by source releases the lookup (EffectQueue.cpp:1472).
		freeSpell: (spell, ref, free) => boot.gameData.freeSpell(spell, ref, free),
		// core->GetString for the RESOURCE token (FXOpcodes.cpp:8288)
		getString: (strref) => getString(strref),
		// core->GetEffect (Interface.cpp:3719–3734) — AddWeaponEffects (EffectQueue.cpp:2037)
		getEffect: (ref, level, p) =>
			interfaceGetEffect(String(ref), level, p ?? new Point(), { gamedata: boot.gameData }),
		// Spell::GetEffectBlock's queue factory + application seam (Spell.cpp:295–340) —
		// the IWD opcode handlers read these from the fx context and were falling into
		// their logged NOT_APPLIED path (IWDOpcodes.cpp:2473–2476,2693; wired r1455).
		getProjectileByIndex: (idx) => boot.projectileServer.getProjectileByIndex(idx),
		makeQueue: () => new EffectQueue(fxServices),
		applyEffectQueue: applyEffectQueueCore,
		// EffectQueue::CreateUnsummonEffect (EffectQueue.cpp:390–405) and
		// Interface::GetListFrom2DA (Interface.cpp:4141–4148) — the IWD summon /
		// entropy-shield handlers reach them through the fx context (r1455).
		createUnsummonEffect: (fx) => new EffectQueue(fxServices).createUnsummonEffect(fx),
		getListFrom2DA: (ref) => interfaceGetListFrom2DA(boot.gameData, ref),
		// r1456: the remaining ctx.* reach of the IWD opcode handlers, all previously
		// undefined on fxctx (direct ctx.x() calls would throw; ctx.x?.() silently
		// no-oped — rule 12): SeeCore/GetSpellDistance (GSUtils.cpp), WithinPersonalRange
		// (GSUtils.cpp), TimeStruct.round_sec, the dictionary Get/Set (Interface.cpp:
		// 2012–2019), EffectQueue::CreateEffectCopy/:CheckIWDTargeting (:405/:2380–2470),
		// DisplayMessage::DisplayRollStringName, and core->GetGame.
		seeCore: (sender, trigger, flags) => seeCore(sender, trigger, flags, boot.script?.runtime),
		getSpellDistance: (res, sender, pos) => getSpellDistance(res, sender, pos),
		withinPersonalRange: (a, b, dist) => withinPersonalRange(a, b, dist),
		roundSec: () => timeStruct.round_sec,
		getGame: () => gameRef.game,
		getDictionaryValue: (key, def = 0) => boot.dictionary.get(key) ?? def,
		setDictionaryValue: (key, value) => boot.dictionary.set(key, value),
		createEffectCopy: (fx, op, p1, p2) =>
			new EffectQueue(fxServices).createEffectCopy(fx, op, p1, p2),
		checkIWDTargeting: (owner, target, value, type, fx) =>
			new EffectQueue(fxServices).checkIWDTargeting(owner, target, value, type, fx),
		displayRollStringName: (stridx, color, speaker, ...args) =>
			boot.displaymsg.displayRollStringName(stridx, color, speaker, ...args),
		// r1456 tail: EffectQueue::CreateEffect (:356–363), Interface::GetResRefFrom2DA
		// (Interface.cpp:4106), GameData::LoadTable, TimeStruct.turn_sec, config UseAsLibrary.
		createEffect: (op, p1, p2, timing) =>
			new EffectQueue(fxServices).createEffect(op, p1, p2, timing),
		getResRefFrom2DA: (ref) =>
			interfaceGetResRefFrom2DA(ref, { loadTable: (name) => boot.gameData.loadTable(name) }),
		loadTable: (name) => boot.gameData.loadTable(name, true),
		turnSec: () => timeStruct.turn_sec,
		// core->config.UseAsLibrary is a bool member (InterfaceConfig.js:177 reads it from
		// the INI); one shape for every reader — handlers and Importers test the value,
		// IWDOpcodes.cpp:1083 included (r2060, one-law sweep).
		useAsLibrary: Boolean(config.UseAsLibrary),
		gameData: null, // filled below
	};
	return fxServices;
}
