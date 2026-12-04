// SPDX-License-Identifier: GPL-2.0-or-later
// Per-actor state update pins (round 936 verification): Actor.UpdateActorState
// (Actor.cpp:7877–7973), Actor.UpdateModalState (Actor.cpp:7975–8060),
// Map.UpdateProjectiles (Map.cpp:1610–1621). The walk-sound dialogue mask is
// DF_IN_DIALOG|DF_FREEZE_SCRIPTS = 9 (GameControlDefs.h:9,12), not 8.
import assert from "node:assert/strict";
import test from "node:test";
import { DF_FREEZE_SCRIPTS, DF_IN_DIALOG } from "../src/core/GUI/GameControlDefs.js";
import { AreaMap } from "../src/core/Map.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { IE_ANI } from "../src/core/Scriptable/Movable.js";
import { Actor, IE } from "../src/index.js";

const mkActor = (services = {}) =>
	new Actor({
		game: { gameTime: 1, selectActor() {}, resetPartyCommentTimes() {} },
		getDictionary: () => 0,
		...services,
	});

test("UpdateActorState: walk sounds suppressed in dialog AND frozen scripts (Actor.cpp:7959)", () => {
	const mk = (flags) => {
		const a = mkActor({ gameControl: { getDialogueFlags: () => flags }, footstepSnds: true });
		a.currentStance = { anim: [{ first: { endReached: false } }], shadow: [] };
		a.getStance = () => IE_ANI.WALK;
		let walks = 0;
		a.playWalkSound = () => walks++;
		a.updateActorState();
		return walks;
	};
	assert.equal(mk(0), 1, "no flags -> footstep plays");
	assert.equal(mk(DF_IN_DIALOG), 0, "DF_IN_DIALOG (1) suppresses — the fixed bit");
	assert.equal(mk(DF_FREEZE_SCRIPTS), 0, "DF_FREEZE_SCRIPTS (8) suppresses");
	assert.equal(mk(DF_IN_DIALOG | DF_FREEZE_SCRIPTS), 0, "both suppress");
});

test("UpdateActorState: dead/unselectable actor is deselected (Actor.cpp:7886)", () => {
	let deselected = null;
	const a = mkActor({
		game: {
			gameTime: 1,
			selectActor: (act, sel) => (deselected = { act, sel }),
			resetPartyCommentTimes() {},
		},
	});
	a.currentStance = { anim: [], shadow: [] };
	a.getStat = (s) => (s === IE.IE_CASTERHOLD ? 0 : 0);
	a.validTarget = () => false; // dead/petrified/etc
	a.updateActorState();
	assert.equal(deselected?.sel, false);
	assert.equal(deselected?.act, a);
});

test("UpdateModalState: round boundary stamps LastApplyTime + resets banter (Actor.cpp:8013–8058)", () => {
	let reset = 0;
	const a = mkActor({
		attackRoundSize: 6,
		game: { gameTime: 6, resetPartyCommentTimes: () => reset++ },
	});
	a.Modal = { State: 1, Spell: "*", FirstApply: true }; // "*" modal, no skill check
	a.updateModalState(6); // (6 - 0) % 6 == 0 -> round boundary
	assert.equal(a.Modal.LastApplyTime, 6);
	assert.equal(reset, 1, "ResetPartyCommentTimes called");
	// same tick is a no-op
	a.updateModalState(6);
	assert.equal(reset, 1);
});

test("UpdateModalState: no modal state returns early; immobile blocks apply (Actor.cpp:8008–8024)", () => {
	const a = mkActor({ attackRoundSize: 6, game: { gameTime: 6, resetPartyCommentTimes() {} } });
	a.Modal = { State: Modal.None };
	a.updateModalState(6);
	assert.notEqual(a.Modal.LastApplyTime, 6, "None state does not stamp");
	// dead actor with a modal: round boundary reached but state blocks the apply
	const b = mkActor({ attackRoundSize: 6, game: { gameTime: 6, resetPartyCommentTimes() {} } });
	b.Modal = { State: 1, Spell: "*" };
	b.immobile = () => true;
	b.updateModalState(6);
	assert.notEqual(b.Modal.LastApplyTime, 6, "immobile blocks the modal apply");
});

test("UpdateProjectiles: advances all, removes expired (Map.cpp:1610–1621)", () => {
	const map = new AreaMap("test");
	const updated = [];
	const intact = { update: () => updated.push("intact"), isStillIntact: () => true };
	const expired = { update: () => updated.push("expired"), isStillIntact: () => false };
	map.projectiles = [
		intact,
		expired,
		{ update: () => updated.push("intact2"), isStillIntact: () => true },
	];
	map.updateProjectiles();
	assert.deepEqual(updated, ["intact", "expired", "intact2"], "every projectile updated");
	assert.equal(map.projectiles.length, 2, "expired removed");
	assert.ok(map.projectiles.includes(intact));
	assert.ok(!map.projectiles.includes(expired));
});

test("UpdateActorState without animation data holds CAST and times CONJURE (cutscene spells showed no cast pose)", () => {
	const a = mkActor();
	a.currentStance = { anim: [], shadow: [] }; // engine runs headless: the host owns sprites
	let stance = IE_ANI.CAST;
	a.getStance = () => stance;
	a.setStance = (s) => {
		stance = s;
	};
	for (let i = 0; i < 40; i++) a.updateActorState();
	assert.equal(stance, IE_ANI.CAST, "CAST loops until CastSpellEnd switches stance");
	stance = IE_ANI.CONJURE;
	for (let i = 0; i < 8; i++) a.updateActorState();
	assert.equal(stance, IE_ANI.CONJURE, "CONJURE plays as a one-shot (~9 frames)");
	a.updateActorState();
	assert.equal(stance, IE_ANI.READY, "then falls back to READY");
	stance = IE_ANI.WALK;
	a.updateActorState();
	assert.equal(stance, IE_ANI.AWAKE, "other animation-less stances keep the old fallback");
});
