// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What every actor, door and container reaches of the game (`core->` and its members in GemRB).

import { LOG_LEVEL, logTo, parseLogLevel } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import {
	ColorCyan,
	ColorGreen,
	ColorMagenta,
	ColorRed,
	ColorWhite,
	ColorYellow,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { upper } from "../boot/resource-cache.js";
import { createAnimationRateLookup } from "../boot/settings.js";
import { withinPersonalRange } from "../core/Core.js";
import { EffectQueue } from "../core/EffectQueue.js";
import { storeCountItems as gsStoreCountItems } from "../core/GameScript/GSUtils.js";
import {
	getPalette16,
	getAudioDrv as interfaceGetAudioDrv,
	querySlot as interfaceQuerySlot,
	querySlotEffects as interfaceQuerySlotEffects,
	querySlotFlags as interfaceQuerySlotFlags,
	querySlotType as interfaceQuerySlotType,
	roll as interfaceRoll,
} from "../core/Interface.js";
import { ScriptedAnimation } from "../core/ScriptedAnimation.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createActorServices(boot) {
	const {
		applyEffectQueueCore,
		audioSvc,
		cache,
		charAnimationsFactory,
		config,
		displayScriptString,
		displayStringCoreVC,
		emitDebugEvent,
		fxServices,
		gameRef,
		gameType,
		getMilliseconds,
		getString,
		prefetchString,
		hcString,
		hf,
		logger,
		playDefaultSoundIdx,
		playSoundRes,
		projectileServer,
		registry,
		scheduler,
		timeStruct,
		tokenDictionary,
	} = boot;

	const actorServices = {
		gameType, // for the corrections of this game
		onDebugEvent: emitDebugEvent,
		log: (level, message) =>
			logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), "Actor", message),
		hasFeature: hf,
		// core->config.UseAsLibrary (InterfaceConfig.js:177) is a bool every reader tests
		// as a value: Inventory's SanitizeCharges early return (Interface.cpp:3264),
		// readItem's IWD gold roll (:3248), Actor's party regrouping (Actor.js:11477),
		// Scriptable's "None" script slot (r2060, one-law sweep).
		useAsLibrary: Boolean(config.UseAsLibrary),
		// Actor.cpp:284 — projectileImmunity.resize(GetHighestProjectileNumber())
		projectileServer,
		// CharAnimations services: GetAnimation loads parts through the BAM factory
		// (CharAnimations.cpp:1059), SetupColors reads core->GetPalette16 and named palettes.
		createCharAnimations: charAnimationsFactory,
		getAnimationMovementRate: createAnimationRateLookup(gameType, scheduler),
		gameData: null,
		game: null, // filled below
		// core->LoadSymbol + GetSymbol (Interface.cpp): the racial kill counter (KILL_<RACE>_CNT,
		// Actor.cpp:5911), death variables, the stat dump. A SymbolMgr view over the IDS table:
		// GetValue(int) is IDSImporter's forward scan, GetValue(string) the symbol's value.
		loadSymbol: (name) => {
			const ids = cache.peekIds(name);
			if (!ids) return -1;
			return {
				getValue: (key) =>
					typeof key === "number" ? (ids.symbolOf(key) ?? "") : (ids.valueOf(key) ?? -1),
			};
		},
		// core->GetTokenDictionary() — DisplayCombatFeedback / damage strings set tokens first
		getTokenDictionary: () => tokenDictionary,
		// CalculateSpeedFromINI (Actor.cpp:5397) / GetNextAnimation (Actor.cpp:6383–6391) — Actor members
		getAvatarsCount: () => charAnimationsFactory.getAvatarsCount(),
		getAvatarStruct: (row) => charAnimationsFactory.getAvatarStruct(row),
		// Opcodes[].Flags — Item.getEffectBlock's EFFECT_PRESET_TARGET override
		// (Item.cpp:76 → EffectQueue.cpp:2335) and the actor-side spell block.
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
		// StoreCountItems (GSUtils.cpp:203–213) — Inventory::CountItems' bag recursion
		// (Inventory.cpp:291–292). Without it PartyHasItem is false for bagged loot.
		storeCountItems: (storeRef, itemRef) =>
			gsStoreCountItems(storeRef, itemRef, boot.gameData, (level, message) =>
				logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), "Store", message),
			),
		// Inventory.CacheWeaponInfo resolves the equipped item's resource via getItem.
		getItem: (ref) => actorServices.gameData?.getItem(ref, true),
		freeItem: (item, ref, free) => actorServices.gameData?.freeItem(item, ref, free),
		// GameData::GetXPBonus (GameData.cpp:1023–1042) — numeric bonus row index
		// (XP_LOCKPICK=0/XP_DISARM=1/…, Scriptable.h:98–101); lockpick/disarm XP.
		getXPBonus: (bonusType, level) => actorServices.gameData?.getXPBonus?.(bonusType, level) ?? 0,
		// Inventory::FindStealableItem (Inventory.cpp:2122) randomizes its start slot.
		roll: interfaceRoll,
		// Actor.CheckUsability translates class/race/kit stats to usability bits.
		resolveTableValue: (t, s, m, v) => actorServices.gameData?.resolveTableValue(t, s, m, v) ?? 0,
		// Interface.cpp:2818–2855 QuerySlot* canonical in Interface.js — the slottype.2da
		// row → slot/effects mapping (Interface::slotTypes store); SetupFist/ReadInventory/
		// EquipItem consult it.
		querySlot: (idx) => interfaceQuerySlot(idx),
		querySlotEffects: (idx) => interfaceQuerySlotEffects(idx),
		// Interface.cpp:2825/2848 QuerySlotType / QuerySlotFlags — AddSlotItem filters by slot type
		querySlotType: (idx) => interfaceQuerySlotType(idx),
		querySlotFlags: (idx) => interfaceQuerySlotFlags(idx),
		// one EffectQueue per actor, wired to the shared opcode registry
		createFxqueue: () => new EffectQueue(fxServices),
		// spellCast's effect-block factory (Scriptable.cpp:1304–1347)
		makeEffectQueue: () => new EffectQueue(fxServices),
		// Spell.getEffectBlock's queue/application seams (Spell.cpp:295–340) —
		// getProjectile passes the raw actor services, so these live here too.
		makeQueue: () => new EffectQueue(fxServices),
		applyEffectQueue: applyEffectQueueCore,
		resolveEffect: (name) => fxServices.resolveEffect(name),
		// PCStats (favourite spells/weapons, quickslots) — CreateStats ensures it
		// ResetStats cleanup (Actor.cpp:2672–2687): boni reset before effects
		// re-apply each refresh — without it ToHit/AC fx boni accumulate forever.
		resetCleanup: (actor) => {
			actor.spellbook?.clearBonus();
			actor.projectileImmunity.length = 0;
			actor.spellStates.fill(0);
			actor.AC?.ResetAll();
			actor.ToHit?.ResetAll();
			if (actor.PCStats?.States) {
				for (const st of actor.PCStats.States) {
					st.enabled = false;
					st.state = -1; // INVALID_STATE
				}
			}
		},
		// SetCircleSize (Actor.cpp) selection-circle colors + EA ladder (RGBAColor.h:95–106).
		colorMagenta: ColorMagenta,
		colorYellow: ColorYellow,
		colorWhite: ColorWhite,
		colorGreen: ColorGreen,
		colorRed: ColorRed,
		colorCyan: ColorCyan,
		ea: {
			PC: IE.EA_PC,
			FAMILIAR: IE.EA_FAMILIAR,
			ALLY: IE.EA_ALLY,
			CONTROLLED: IE.EA_CONTROLLED,
			CHARMED: IE.EA_CHARMED,
			GOODBUTRED: IE.EA_GOODBUTRED,
			GOODCUTOFF: IE.EA_GOODCUTOFF,
			EVILCUTOFF: IE.EA_EVILCUTOFF,
			EVILBUTGREEN: IE.EA_EVILBUTGREEN,
			CHARMEDPC: IE.EA_CHARMEDPC,
			ENEMY: IE.EA_ENEMY,
		},
		// --- combat round / clock (core->Time) ---
		roundSize: timeStruct.round_size,
		attackRoundSize: timeStruct.attack_round_size,
		defaultTicksPerSec: timeStruct.defaultTicksPerSec,
		turnSec: timeStruct.turn_sec,
		startingTicks: timeStruct.starting_time * timeStruct.defaultTicksPerSec,
		getMilliseconds,
		// --- RefreshEffects seams (Actor.cpp:2743–2898) ---
		hasPlayerClass: (actor) => actor.hasPlayerClass(),
		refreshPCStats: (actor) => actor.refreshPCStats(),
		gameActorByGlobalID: (id) => gameRef.game?.getActorByGlobalID(id) ?? null,
		// --- PerformAttack / hit chain ---
		withinPersonalRange: (a, b, dist) => withinPersonalRange(a, b, dist),
		getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
		itemServices: {
			getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
			casterLevel: 10, // miscrule ITEM_CASTERLEVEL (read below once gameData exists)
			makeQueue: () => new EffectQueue(fxServices),
			applyEffectQueue: applyEffectQueueCore,
			// `EffectQueue::OverrideTarget` (`Item.cpp:79–82` → `EffectQueue.cpp:2335–2342`) reads the
			// process-wide opcode table, so every caller has it. The equipping (`Inventory.js:1435`)
			// and spell (`Scriptable.js:1377`) paths already pass the seam; the item path did not,
			// which left an `EFFECT_PRESET_TARGET` effect on the user instead of the target
			// (round-52 USE52-3).
			opcodeFlags: (op) => registry.getOpcodeFlags(op),
		},
		// --- feedback (DisplayMessage seams; the FT_* types are Interface.h:245–254, FT in DisplayMessage.js) ---
		hasFeedback: () => true, // the harness wants all combat feedback
		getString,
		prefetchString,
		getHCString: hcString, // HCStrings index → resolved TLK text (strings.2da)
		// VVC visual effects (GameData::GetScriptedAnimation, GameData.cpp:239–257):
		// VVC resource → ScriptedAnimation.loadVVC, else a BAM animation factory.
		getScriptedAnimation: (effect, doublehint) => {
			const key = upper(effect);
			if (!key || key === "NONE") return null;
			const sca = new ScriptedAnimation({
				getFactoryResource: (ref) => cache.peekBamFactory(ref),
				game: boot.game,
				getMilliseconds,
				// ScriptedAnimation.cpp:365–382 (SetPalette → core->GetPalette16),
				// :515–538 (UpdateSound → GetAudioSettings/GetAudioPlayback) and :310
				// (TranslucentShadows → core->GetDictionary). r1648 W10-FXA-1: all
				// three were absent here and in GameData's own factory, so every VVC
				// was silent and Projectile::AddTrail recoloured from an empty palette.
				getPalette16: (idx) => getPalette16(idx)?.colors ?? [],
				audio: audioSvc,
				getDictionary: () => boot.dictionary,
			});
			const vvcBytes = cache.peekVvc(key);
			let loaded = false;
			if (vvcBytes) {
				loaded = sca.loadVVC(new MemoryStream(key, vvcBytes));
			} else {
				const factory = cache.peekBamFactory(key);
				if (factory) {
					sca.loadAnimationFactory(factory, doublehint ? 2 : 0);
					loaded = true;
				}
			}
			if (!loaded) {
				logger.warning("VVC", "visual effect {} not loaded (VVC/BAM missing)", effect);
				return null;
			}
			sca.ResName = effect;
			return sca;
		},
		// the cast pipeline's spell lookup (Scriptable.svc default returns null)
		getSpell: (ref, silent) => boot.gameData.getSpell(ref, silent),
		// gamedata->FreeSpell (Spellbook.cpp:1054) — the release half Spellbook.addSpellInfo
		// was missing, so the spell cache's refcount only ever rose (wave-18 W18-S4-03).
		freeSpell: (spell, ref, free) => boot.gameData.freeSpell(spell, ref, free),
		displaymsg: null, // the engine DisplayMessage, assigned once it is built below
		hasStringReference: (idx) => hcString(idx) !== "",
		// verbal constants (Verbal enum, Actor.h:421–422) — sound is a no-op seam
		playSound: (ref, pos, preset, channel) => playSoundRes(ref, { pos, preset, channel }),
		// PlayExistenceSounds (Actor.cpp:3914–3915): core->GetAudioDrv()->GetListenerPosition().
		// The range test itself is Core.js's WithinAudibleRange (Actor.js imports it).
		getListenerPosition: () => interfaceGetAudioDrv()?.getListenerPosition?.() ?? { x: 0, y: 0 },
		// PlayExistenceSounds (Actor.cpp:3945): core->strings->GetStringBlock(strref), default
		// flags. Unsupplied, no townsperson ever made an ambient comment (EXIST-SND-1, r2197).
		getStringBlock: (strref) => boot.tlkImporter?.getStringBlock(strref) ?? null,
		// Playback::PlayDirectional(Resource, channel, point, orientation)
		// (Playback.cpp:89–92) — Spell::AddCastingGlow plays the cast sound on
		// SFXChannel::Casting and stores the handle on the caster (Spell.cpp:126–127).
		// The seam was absent, so no spell ever made a casting sound (w9-EFFECTS-1).
		playDirectional: (ref, channel, point, orientation) =>
			boot.audioPlaybackRef?.playDirectional?.(ref, channel, point, orientation) ?? null,
		playDefaultSound: (index, channel = 0) => playDefaultSoundIdx(index, channel),
		displayStringCoreVC: (sender, vc, flags) => displayStringCoreVC(sender, vc, flags),
		displayStringCore: (actor, strref, flags = 0) => displayScriptString(actor, strref, flags),
		// EffectRef seams the combat path resolves by name (Actor.cpp static refs);
		// the registry binds them to opcodes from effects.ids at boot.
		fxDamageRef: { name: "Damage", opcode: -1 },
		fxMeleeRef: { name: "SetMeleeEffect", opcode: -1 },
		fxRangedRef: { name: "SetRangedEffect", opcode: -1 },
		fxPuppetmarkerRef: { name: "PuppetMarker", opcode: -1 },
		fxAttacksPerRoundModifierRef: { name: "AttacksPerRoundModifier", opcode: -1 },
		fxCriticalMissRef: { name: "CriticalMissModifier", opcode: -1 },
		fxCureSleepRef: { name: "Cure:Sleep", opcode: -1 },
		fxSmiteEvilRef: { name: "SmiteEvil", opcode: -1 },
		fxCleaveRef: { name: "Cleave", opcode: -1 },
		fxAnimationOverrideDataRef: { name: "AnimationOverrideData", opcode: -1 },
		// Interface.cpp:3677–3687 ApplyEffect — a one-effect queue through the
		// immunity/bounce gauntlet (Die's cure effects ride this).
		applyEffect: (fx, actor, caster) => {
			if (!fx) return 0;
			const q = new EffectQueue(fxServices);
			q.addEffect(fx);
			return applyEffectQueueCore(q, actor, caster);
		},
	};
	return actorServices;
}
