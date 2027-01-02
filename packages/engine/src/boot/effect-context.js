// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What the opcodes of effects reach of the game (FXOpcodes.cpp).

import { GFFlags, timeOfDay } from "@gemrb-js/formats/core/globals.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { personalDistanceScriptables } from "../core/Core.js";
import { EffectQueue } from "../core/EffectQueue.js";
import { DSF } from "../core/GameScript/ScriptFlags.js";
import {
	querySlot as interfaceQuerySlot,
	querySlotEffects as interfaceQuerySlotEffects,
	roll as interfaceRoll,
	setCutSceneMode as interfaceSetCutSceneMode,
	setEventFlag,
	summonCreature,
} from "../core/Interface.js";
import { applyHitterExtension } from "../plugins/FXOpcodes/handlers.js";
import { panicFleeCore } from "./flight.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createEffectContext(boot) {
	const {
		displayScriptString,
		emitString,
		gameRef,
		gameType,
		getString,
		hcString,
		hf,
		registry,
		runGUIScript,
		timeStruct,
	} = boot;

	const fxctx = {
		gameType, // for the corrections of this game
		hasFeature: hf,
		roll: interfaceRoll, // core->Roll(dice,sides,add) — NOT uniform RAND
		resolveEffect: (ref) => registry.resolveEffect(ref),
		// Opcodes[].Flags (EffectQueue.cpp:1239) — Item/Spell.getEffectBlock's
		// EFFECT_PRESET_TARGET target override (Item.cpp:76, Spell.cpp:269) reads it
		// through the services it is handed, and the opcode handlers spread this ctx.
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
		game: null, // assigned once the Game is constructed
		gameData: null,
		time: timeStruct,
		getCasterObject: (fx) => gameRef.game?.getActorByGlobalID(fx.CasterID) ?? null,
		// FXOpcodes.cpp:1402–1412 — the gemrb hitter extension (Parameter3)
		addHitterTrigger: (target, caster) => applyHitterExtension(target, caster),
		// --- the `core->`/`displaymsg->` reach of the opcode handlers. Every one was unset
		// until 2026-11-20, so the handlers' `ctx.x?.()` calls silently did nothing. ---
		// Interface::SummonCreature (Interface.cpp:1696–1833): ops 67, 127, 151, 331
		summonCreature: (...args) =>
			summonCreature(
				{
					get game() {
						return gameRef.game;
					},
					get gameData() {
						return boot.gameData;
					},
					applyEffect: (fx, target, caster) => boot.actorServices.applyEffect(fx, target, caster),
					createEffect: (ref, p1, p2, timing) =>
						new EffectQueue(boot.fxServices).createEffect(ref, p1, p2, timing),
					displayConstantString: (idx) => emitString(hcString(idx), null),
					defaultTicksPerSec: timeStruct.defaultTicksPerSec,
				},
				...args,
			),
		// Interface::ApplySpell / ApplySpellPoint / ApplyEffect (Interface.cpp:3646–3687)
		applySpell: (ref, target, caster, level) =>
			boot.spellCore.applySpell(ref, target, caster, level),
		applySpellPoint: (ref, map, pos, caster, level) =>
			boot.spellCore.applySpellPoint(ref, map, pos, caster, level),
		applyEffect: (fx, target, caster) => boot.actorServices.applyEffect(fx, target, caster),
		// the audio player's Play (sounds are a no-op seam for now; a strref's sound is skipped)
		playSound: (ref, pos, preset, channel) => {
			if (typeof ref === "string") boot.playSoundRes(ref, { pos, preset, channel });
		},
		getString: (strref) => getString(strref),
		personalDistance: (a, b) => personalDistanceScriptables(a, b),
		// DisplayStringCore(target, str, flags) (GSUtils.cpp:470–559): the flags decide the limb
		// (console vs head/area), so the seam takes them from the call site like upstream does —
		// a hardcoded DS_HEAD here silently ignored every caller's flags (r1476).
		displayStringCore: (target, strref, flags = 0) => displayScriptString(target, strref, flags),
		// displaymsg->DisplayStringName(ref, color, speaker, flags) (DisplayMessage.cpp:343–348)
		displayStringName: (ref, color, target, flags = 0) =>
			boot.displaymsg.displayStringNameRef(ref, color, target, flags),
		// displaymsg->DisplayConstantStringName(stridx, color, speaker) (DisplayMessage.cpp:302–316):
		// upstream's own signature, so the opcode handlers pass exactly what their C++ call sites
		// pass and the text goes through the real DisplayMessage — speaker name, colour and the
		// personalized SRefs.Get(stridx, speaker) resolution. The old name-keyed
		// `(target, "Charmed")` seam was a home-grown stand-in: it skipped DisplayMessage entirely
		// and it silently mis-read every IWD handler, which already passes (ref, color, target).
		displayConstantStringName: (ref, color, target) =>
			boot.displaymsg.displayConstantStringName(ref, color, target),
		// DisplayConstantStringNameString(stridx, color, stridx2, speaker) (:277–290):
		// "<name>: <a> <b>"
		displayConstantStringNameString: (ref, color, ref2, target) =>
			boot.displaymsg.displayConstantStringNameString(ref, color, ref2, target),
		// DisplayStringCoreVC(target, vc, DS_HEAD) (GSUtils.cpp:436–468)
		displayStringCoreVC: (target, vc) => boot.displayStringCoreVC(target, vc, DSF.HEAD),
		// GameScript::EvaluateString (GameScript.cpp:2015–2048)
		evaluateString: (sender, text) => boot.script?.runtime.evaluateString(sender, text) ?? 0,
		// GameScript::TimeOfDay's band law over core->Time.GetHour(core->GetGame()->GameTime)
		// (Triggers.cpp:3975–3991) — the COND_TIMEOFDAY conditional passes
		// `fx->IsVariable` as int0Parameter and nothing else (FXOpcodes.cpp:6619–6624).
		timeOfDay: (which) => timeOfDay(timeStruct.getHour(boot.game?.gameTime ?? 0), which),
		// GlobalTimer::SetScreenShake (GlobalTimer.cpp:268–280)
		setScreenShake: (x, y, count) => boot.timer.setScreenShake(new Point(x, y), count),
		// fx_sparkle → Map::Sparkle (FXOpcodes.cpp:2298): Parameter3 is the FragAnimID,
		// Zpos keeps its default
		sparkle: (map, duration, color, type, pos, fragAnimID) =>
			map.sparkle(duration, color, type, pos, fragAnimID),
		// Interface::SetEventFlag and the dictionary the GUI scripts read
		setEventFlag: (flag) => {
			setEventFlag(flag);
		},
		setDictionary: (entries) => {
			for (const [k, v] of Object.entries(entries)) boot.dictionary.set(k, v);
		},
		// ProjectileServer::GetProjectileByIndex (fx_alter_animation's spell hit)
		getProjectileByIndex: (idx) => boot.projectileServer.getProjectileByIndex(idx),
		getProjectileByName: (name) => boot.projectileServer.getProjectileByName(name),
		// core->SetCutSceneMode and a GameScript(resRef, game)->EvaluateAllBlocks() (fx_cutscene2)
		setCutSceneMode: (mode) =>
			interfaceSetCutSceneMode(mode, {
				gameControl: boot.coreGameControl,
				runGUI: (m, f) => runGUIScript(m, f),
				game: gameRef.game, // CS_HIDEGUI (Interface.cpp:1846–1848)
			}), // Interface.cpp:2440–2453
		runScript: (ref) => boot.script?.runtime.startCutScene(ref, gameRef.game, 0),
		// fx_teleport_to_target's GetAllObjects(map, target, [ENEMY], GA_NO_DEAD) (FXOpcodes.cpp:7561–7564)
		getEnemies: (map, target) => {
			const object = boot.script?.textCompiler.generateAction("Attack([ENEMY])")?.objects[1];
			if (!object) return [];
			const tgts = boot.script.runtime.matching.getAllObjects(
				map,
				target,
				object,
				GA.NO_DEAD,
				false,
			);
			const out = [];
			for (let i = 0; i < (tgts?.Count() ?? 0); i++) {
				const t = tgts.GetTarget(i, 0 /* ST_ACTOR */);
				if (t) out.push(t);
			}
			return out;
		},
		// Actor::CopySelf (Actor.cpp:10738–10794): Mislead / Project Image / Simulacrum
		copySelf: (target, mislead) => target.copySelf(mislead),
		querySlot: (idx) => interfaceQuerySlot(idx),
		querySlotEffects: (idx) => interfaceQuerySlotEffects(idx),
		// fx_set_panic_state's flight (FXOpcodes.cpp:1903–1923): "a simplified Actor::Panic"
		panicFlee: (_owner, target, fx) =>
			panicFleeCore(target, fxctx.getCasterObject(fx), {
				game: gameRef.game,
				vbSpecialCount: boot.gameData.getVBData("SPECIAL_COUNT"),
				compiler: boot.script?.textCompiler ?? null,
				iwdMapDimensions: hf(GFFlags.IWD_MAP_DIMENSIONS),
				roundSize: timeStruct.round_size,
			}),
	};
	return fxctx;
}
