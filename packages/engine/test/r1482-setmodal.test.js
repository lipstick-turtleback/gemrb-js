// SetModal's `force` default, and the two call sites that reached it through a seam nothing set.
// SPDX-License-Identifier: GPL-2.0-or-later
//
//	// Actor.h:826
//	void SetModal(enum Modal newstate, bool force = true);
//
//	// Game.cpp:1882 (RestParty)      tar->SetModal(Modal::None, false);
//	// Movable.cpp:416–419            if (actor && actor->fxqueue.HasEffect(fx_modal_movement_check_ref))
//	//	                                  actor->SetModal(Modal::None);
//
// The port's `Actor.setModal(newstate, force)` had **no** default, so every one-argument call
// behaved like `force == false`: re-selecting a modal the actor is already in *toggled it off*
// (upstream keeps it and reserves the toggle for the explicit `false`). And both non-Actor call
// sites went through `services.setModal?.()` — an actorServices member nothing ever assigned, so
// resting never cleared a modal (a detecting-traps PC kept detecting across a rest) and moving
// never broke a `ModalStateCheck` modal, both silently.

import assert from "node:assert/strict";
import test from "node:test";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	EffectQueue,
	Game,
	IE,
	IE_ANI,
	Modal,
	MovementState,
	Orient,
	Point,
	SearchmapPoint,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

// --- the default (Actor.h:826) ---------------------------------------------------------

function modalCtx(state, { selected = false } = {}) {
	const shown = [];
	return {
		Modal: { State: state, FirstApply: false, LingeringCount: 0, LingeringSpell: "" },
		BardSong: "",
		fxqueue: { hasEffect: () => null, removeAllEffects: () => {} },
		isSelected: () => selected,
		hasFeat: () => false,
		services: {
			modalStates: [],
			hasFeature: () => false,
			hasFeedback: () => true,
			setEventFlag: () => {},
			displaymsg: { displayStringNameRef: (...a) => shown.push(a), displayStringName: () => {} },
		},
	};
}

test("a one-argument SetModal forces the state instead of toggling it off (Actor.h:826)", () => {
	// the toggle branch only runs for a selected actor (Actor.cpp:6592), so select it
	const ctx = modalCtx(Modal.DetectTraps, { selected: true });
	Actor.prototype.setModal.call(ctx, Modal.DetectTraps);
	assert.equal(ctx.Modal.State, Modal.DetectTraps, "upstream keeps the state (force == true)");

	const fresh = modalCtx(Modal.None, { selected: true });
	Actor.prototype.setModal.call(fresh, Modal.Stealth);
	assert.equal(fresh.Modal.State, Modal.Stealth);
	Actor.prototype.setModal.call(fresh, Modal.Stealth);
	assert.equal(fresh.Modal.State, Modal.Stealth, "no implicit toggle on a repeat call");
});

test("an explicit force == false still toggles the state off (Actor.cpp:6605–6610)", () => {
	// the toggle lives inside SetModal's `if (IsSelected())` block (Actor.cpp:6592–6610)
	const ctx = modalCtx(Modal.Stealth, { selected: true });
	Actor.prototype.setModal.call(ctx, Modal.Stealth, false);
	assert.equal(ctx.Modal.State, Modal.None, "force false + same state → MS_NONE");
});

// --- Game::RestParty clears the modal (Game.cpp:1882) ---------------------------------

test("RestParty clears a party member's modal state (Game.cpp:1882)", () => {
	const game = new Game();
	const actor = new Actor({ InParty: 1 });
	actor.setBase(IE.IE_MAXHITPOINTS, 40);
	actor.setBase(IE.IE_HITPOINTS, 20);
	actor.Modal.State = Modal.DetectTraps;
	actor.fxqueue = new EffectQueue({ resolveEffect: () => -1 });
	actor.getAnyActiveCasterLevel = () => 0;
	actor.clearPath = () => {};
	actor.heal = () => {};
	actor.rest = () => {};
	actor.partyRested = () => {};
	game.pcs.push(actor);
	assert.equal(game.restParty(undefined, -1), false); // no rest dream on this roll
	assert.equal(actor.Modal.State, Modal.None, "the rest cleared the modal (was a silent no-op)");
});

// --- Movable::DoStep breaks a ModalStateCheck modal (Movable.cpp:416–419) -------------

const cell = (x, y) => new SearchmapPoint(x, y);
const pixel = (x, y) => cell(x, y).toNavmapCenter();

function walkingActor({ modalCheck }) {
	const game = new Game();
	const map = new AreaMap("test", null, {
		tileProps: makeTileProps({
			width: 20,
			height: 12,
			flags: new Uint8Array(240).fill(F.PASSABLE),
		}),
		stepTime: 15,
		randomFlip: () => true,
	});
	game.addMap(map);
	game.getMap("test", true);
	const actor = new Actor({ InParty: 1 });
	actor.setBase(IE.IE_EA, IE.EA_PC);
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	actor.circleSize = 2;
	actor.setPos(pixel(2, 3));
	actor.activate();
	map.addActor(actor, true);
	// the fxqueue is the only thing the modal-movement check reads (Movable.cpp:416–418)
	actor.fxqueue = {
		hasEffect: (ref) => (ref?.name === "ModalStateCheck" && modalCheck ? {} : null),
	};
	actor.Modal.State = Modal.DetectTraps;
	const start = actor.Pos;
	actor.path = [
		{ point: start, orient: Orient.E, waypoint: false },
		{ point: new Point(start.x + 1, start.y), orient: Orient.E, waypoint: false },
	];
	actor.setMovementState(MovementState.Moving);
	return { actor, game };
}

test("moving breaks a ModalStateCheck modal (Movable.cpp:416–419)", () => {
	const on = walkingActor({ modalCheck: true });
	on.actor.doStep(100, 1, on.game);
	assert.equal(on.actor.Modal.State, Modal.None, "the step cleared DetectTraps");

	const off = walkingActor({ modalCheck: false });
	off.actor.doStep(100, 1, off.game);
	assert.equal(off.actor.Modal.State, Modal.DetectTraps, "no effect → the modal stays");

	// both actors actually walked (the check sits inside the step, not instead of it)
	assert.ok(on.actor.stepFractionX > 0 || on.actor.currentStep > 0);
	assert.equal(on.actor.getStance(), IE_ANI.WALK);
});
