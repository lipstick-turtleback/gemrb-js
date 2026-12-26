// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: the "GetEffectBlock returns a real EffectQueue by value" seam.
//
// `Spell::GetEffectBlock` returns an `EffectQueue` (Spell.cpp:189) and defaults its
// parameters — so `Spell.js` needs a way to *construct* one. It cannot import
// EffectQueue.js directly: EffectQueue.js imports Scriptable/Actor.js, and Spell.js is
// itself imported by Scriptable.js, so that edge closes a cycle which leaves
// `class Selectable extends Scriptable` evaluating before Scriptable is initialized
// (r1686 W10-FXA-10 — the TDZ failure surfaced as a module-level ReferenceError).
//
// So EffectQueue.js registers its constructor here when it loads, and Spell.js reads
// the registered factory. Same shape as the other injected engine seams
// (`setVideoDriver`, `setPlatformFilesystem`): one leaf module both sides can import.

/** @type {null | (() => import("@gemrb-js/engine/core/EffectQueue.js").EffectQueue)} */
let factory = null;

/** Register the EffectQueue constructor (called by EffectQueue.js at load). */
export function setEffectQueueFactory(fn) {
	factory = fn;
}

/** A fresh EffectQueue, or null when EffectQueue.js has not been loaded. */
export function makeDefaultEffectQueue() {
	return factory ? factory() : null;
}
