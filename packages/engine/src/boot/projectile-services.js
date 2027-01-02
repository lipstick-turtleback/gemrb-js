// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What a projectile in flight needs (Projectile.cpp).

import { isFreezed as interfaceIsFreezed } from "../core/Interface.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createProjectileServices(boot) {
	const {
		applyEffectQueueCore,
		audioSvc,
		cache,
		fxServices,
		gameRef,
		gameType,
		getMilliseconds,
		playSoundRes,
		timeStruct,
	} = boot;

	// --- projectile services (clock/spell/audio/raster seams; rule 5) ---
	const projectileServices = {
		gameType, // for what this game\'s areas may strike (STRIKELIMIT-1)
		...fxServices,
		time: timeStruct,
		getMilliseconds,
		getGame: () => gameRef.game,
		getGameTime: () => gameRef.game?.gameTime ?? 0,
		// Projectile::Update's core->IsFreezed() gate (Projectile.cpp:1318–1321) — it covers the
		// Update calls outside the timer (:194, :1449, :1650); audit-pause-2026-12-12 PAU-2.
		isFreezed: interfaceIsFreezed,
		// MissileSound/ExplosionSound canonical path (Projectile.cpp:327–332,
		// 1492, 1787): AudioSettings preset + AudioPlayback::Play.
		audio: audioSvc,
		// SecondaryTarget spawns child projectiles by index (Projectile.cpp:1249)
		getProjectileByIndex: (idx) => boot.projectileServer.getProjectileByIndex(idx),
		applySpell: (ref, target, caster, level) =>
			boot.spellCore.applySpell(ref, target, caster, level),
		// Projectile.cpp:514 calls the 3-argument Interface::ApplyEffectQueue: the effects
		// keep their own coordinates (-1,-1 sentinel, Interface.cpp:3689–3693), and the
		// target may be null (SecondaryTarget's self part).
		applyEffectQueue: (queue, target, owner) => applyEffectQueueCore(queue, target, owner),
		setScreenShake: (vec, count) => boot.timer.setScreenShake(vec, count),
		displaymsg: null, // the engine DisplayMessage seam (:222, Projectile.cpp), assigned below
		// Projectile::CreateAnimations (Projectile.cpp:45–70) → gamedata->GetFactoryResource
		getFactoryResource: (ref) => cache.peekBamFactory(ref),
		// GameData::GetPalette (Projectile.cpp:320); getPalette32 is set with the palettes below
		getPalette: (ref) => fxServices.gameData?.getPalette?.(ref) ?? null,
		getPalette32: () => null,
		playSound: (ref, pos, preset, channel) => playSoundRes(ref, { pos, preset, channel }),
		// explosion spread/fragment children + the center VVC — Projectile.cpp:1550,1494
		createDefaultProjectile: (idx) => boot.projectileServer.createDefaultProjectile(idx),
		getScriptedAnimation: (ref, dh) => boot.gameData.getScriptedAnimation(ref, dh),
		// AddTrail's gamedata->GetVEFObject (Projectile.cpp:652)
		getVEFObject: (ref, doublehint) => boot.gameData.getVEFObject(ref, doublehint),
		// (Projectile.cpp:1554's RandomFlip is the RNG global, imported directly by
		// core/Projectile.js:2295 — it needs no seam here.)
	};
	return projectileServices;
}
