// GameControl::TryToTalk (GameControl.cpp:1978–1991) and UpdateTargetMode (:2667–2670) — the two
// doc-blocks the prose-marker scan found with no test naming them at all (r1860). Both are small and
// both are load-bearing: TryToTalk's two early returns are the "an illusion or a puppeted actor cannot
// start a dialogue" rule, and UpdateTargetMode is what re-applies the mode after the cursor changes.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import * as geometry from "@gemrb-js/formats/core/Geometry.js";
import { Point } from "@gemrb-js/formats/core/Geometry.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { GameControl, TargetMode } from "../src/core/GUI/GameControl.js";

/**
 * A `this` for TryToTalk: the service bag it reaches for, plus a recorder for the three side effects
 * upstream performs in order (modal reset, dialog target, the NIDSpecial1 command).
 */
const talkCtx = () => {
	const seen = { modal: [], targets: [], commands: [] };
	return {
		seen,
		services: {
			puppetRef: 3,
			dialogHandler: { setTarget: (t) => seen.targets.push(t) },
			generateActionDirect: (str, tgt) => ({ str, tgt }),
		},
	};
};

const source = (sex, puppet = false) => {
	const seen = { modal: [], commands: [] };
	return {
		seen,
		getStat: () => sex,
		fxqueue: { hasEffectWithParam: (ref, param) => puppet && ref === 3 && param === 3 },
		setModal: (m) => seen.modal.push(m),
		commandActor: (a) => seen.commands.push(a),
	};
};

test("TryToTalk: a SEX_ILLUSION speaker never starts a dialogue (:1980)", () => {
	const ctx = talkCtx();
	const src = source(7 /* SEX_ILLUSION */);
	GameControl.prototype.tryToTalk.call(ctx, src, "TGT");
	assert.deepEqual(src.seen.modal, [], "no SetModal(Modal::None)");
	assert.deepEqual(src.seen.commands, [], "no command");
	assert.deepEqual(ctx.seen.targets, [], "the dialog handler is not touched");
});

test("TryToTalk: a puppet effect (param 3) also blocks it (:1980)", () => {
	const ctx = talkCtx();
	const src = source(1, true);
	GameControl.prototype.tryToTalk.call(ctx, src, "TGT");
	assert.deepEqual(src.seen.commands, []);
	assert.deepEqual(ctx.seen.targets, []);
});

test("TryToTalk: otherwise modal None, then dialog target, then NIDSpecial1 (:1984–1990)", () => {
	const ctx = talkCtx();
	const src = source(1);
	const tgt = { name: "TGT" };
	GameControl.prototype.tryToTalk.call(ctx, src, tgt);
	assert.deepEqual(src.seen.modal, [0], "Modal::None");
	assert.deepEqual(ctx.seen.targets, [tgt], "dialoghandler->SetTarget(tgt)");
	assert.equal(src.seen.commands.length, 1);
	assert.deepEqual(
		src.seen.commands[0],
		{ str: "NIDSpecial1()", tgt },
		"the unused-but-universal action upstream picked instead of a talk action",
	);
});

test("UpdateTargetMode re-applies the CURRENT mode through setTargetMode (:2669)", () => {
	const calls = [];
	const ctx = {
		targetMode: 4,
		setTargetMode(m) {
			calls.push(m);
		},
	};
	GameControl.prototype.updateTargetMode.call(ctx);
	assert.deepEqual(calls, [4], "the stored mode, not a fresh default");
	ctx.targetMode = 0;
	GameControl.prototype.updateTargetMode.call(ctx);
	assert.deepEqual(calls, [4, 0]);
});

// ── the three methods the suite reaches only through a caller ────────────────
// GetFormationPoints, InitFormation and PerformActionOn are exercised indirectly (GetFormationPoints
// through CommandSelectedMovement, InitFormation through OnMouseDown/Up, PerformActionOn through
// OnMouseUp), but nothing names them, so a divergence in their own laws had no pin.

test("GetFormationPoints accumulates: point i is computed against the points already placed (:231–239)", () => {
	const seen = [];
	const ctx = {
		getFormationPoint(origin, i, angle, formation) {
			seen.push({ origin, i, angle, len: formation.length });
			return { x: i, y: i * 2 };
		},
	};
	const out = GameControl.prototype.getFormationPoints.call(ctx, "O", ["a", "b", "c"], 1.5);
	assert.deepEqual(out, [
		{ x: 0, y: 0 },
		{ x: 1, y: 2 },
		{ x: 2, y: 4 },
	]);
	// the growing vector is the point of the loop: later slots dodge earlier ones
	assert.deepEqual(
		seen.map((s) => s.len),
		[0, 1, 2],
		"GetFormationPoint receives `formation` itself, not an empty vector",
	);
	assert.deepEqual(
		seen.map((s) => s.i),
		[0, 1, 2],
	);
	assert.equal(seen[0].angle, 1.5, "the caller's angle is passed through unchanged");
	assert.deepEqual(
		GameControl.prototype.getFormationPoints.call(ctx, "O", [], 0),
		[],
		"an empty selection makes no points",
	);
});

test("InitFormation: guarded by an open rotation or an empty selection, else sets the three fields (:2139–2152)", () => {
	const { angleFromPoints } = geometry;
	const mk = (over = {}) => {
		const ctx = {
			isFormationRotation: false,
			services: { game: { selected: [{}] } },
			getMainSelectedActor: () => ({ Pos: new Point(100, 50) }),
			...over,
		};
		return ctx;
	};
	const click = new Point(50, 50);
	const ctx = mk();
	GameControl.prototype.initFormation.call(ctx, click, true);
	assert.equal(ctx.isFormationRotation, true);
	assert.equal(ctx.cursorIndex, 8, "IE_CURSOR_USE (:2150)");
	assert.equal(
		ctx.formationBaseAngle,
		angleFromPoints(click, new Point(100, 50)),
		"AngleFromPoints(clickPoint, selected->Pos)",
	);

	// already rotating → untouched
	const busy = mk({ isFormationRotation: true });
	GameControl.prototype.initFormation.call(busy, click, false);
	assert.equal(busy.formationBaseAngle, undefined);
	assert.equal(busy.cursorIndex, undefined);

	// nobody selected → untouched (the C++ guard's second half)
	const empty = mk({ services: { game: { selected: [] } } });
	GameControl.prototype.initFormation.call(empty, click, true);
	assert.equal(empty.isFormationRotation, false);
	assert.equal(empty.cursorIndex, undefined);
});

test("PerformActionOn derives ACT_* from IE_EA, and the target mode overrides it (:2557–2575)", () => {
	const run = (ea, targetMode, over = {}) => {
		const log = [];
		const ctx = {
			services: { game: { selected: [{}], selectActor() {} } },
			targetMode,
			targetTypes: 0,
			resetTargetMode() {
				log.push("reset");
			},
			tryToTalk: () => log.push("talk"),
			tryToAttack: () => log.push("attack"),
			getTalkInitiator: () => "TALKER",
			...over,
		};
		const actor = {
			getStat: () => ea,
			validTarget: () => true,
			InParty: 0,
		};
		GameControl.prototype.performActionOn.call(ctx, actor);
		return log;
	};
	// EA_EVILCUTOFF (200) and above, and EA_GOODBUTRED → attack
	assert.deepEqual(
		run(200, TargetMode.None).filter((l) => l !== "reset"),
		["attack"],
	);
	assert.deepEqual(
		run(201, TargetMode.None).filter((l) => l !== "reset"),
		["attack"],
	);
	// EA_CHARMED (2) and below → party → nothing dispatched, but the mode is reset
	assert.deepEqual(run(2, TargetMode.None), ["reset"]);
	// between EA_CHARMED and EA_EVILCUTOFF → talk, and with nobody selected nothing is dispatched
	assert.deepEqual(run(7, TargetMode.None), ["reset", "talk"]);
	assert.deepEqual(
		run(7, TargetMode.None, { services: { game: { selected: [], selectActor() {} } } }),
		["reset"],
		"the ACT_TALK arm needs a selected party member (:2589)",
	);
	// TargetMode.Talk overrides a hostile EA; TargetMode.Attack overrides a friendly one
	assert.deepEqual(run(200, TargetMode.Talk), ["reset", "talk"]);
	assert.deepEqual(run(2, TargetMode.Attack), ["reset", "attack"]);
});

// ── CreateMovement (:259–286) ────────────────────────────────────────────────

test("CreateMovement: append → AddWayPoint; else RunToPoint, falling back to MoveToPoint (:259–286)", () => {
	const mk = (over = {}) => {
		const sent = [];
		const ctx = {
			AlwaysRun: false,
			overMe: null,
			services: { generateAction: (s) => ({ s }) },
			canRun: () => true,
			...over,
		};
		return { ctx, sent, actor: { commandActor: (a, t) => sent.push([a, t]) } };
	};

	// append: a waypoint, and the actor is NOT told this is a fresh order
	{
		const { ctx, sent, actor } = mk();
		GameControl.prototype.createMovement.call(ctx, actor, { x: 10, y: 20 }, true, false);
		assert.deepEqual(sent, [[{ s: "AddWayPoint([10.20])" }, false]]);
		assert.deepEqual(actor.Destination, { x: 10, y: 20 }, "Destination forces reticle drawing");
	}
	// run-capable: RunToPoint, and this IS a fresh order (the `true` argument)
	{
		const { ctx, sent, actor } = mk({ AlwaysRun: true });
		GameControl.prototype.createMovement.call(ctx, actor, { x: 1, y: 2 }, false, false);
		assert.deepEqual(sent[0], [{ s: "RunToPoint([1.2])" }, true]);
	}
	// generateAction refuses RunToPoint (non-PST) → MoveToPoint
	{
		const { ctx, sent, actor } = mk();
		ctx.services.generateAction = (s) => (s.startsWith("RunToPoint") ? null : { s });
		GameControl.prototype.createMovement.call(ctx, actor, { x: 3, y: 4 }, false, true);
		assert.equal(sent[0][0].s, "MoveToPoint([3.4])");
	}
	// a travel cursor extends the tolerated distance (the gemrb MAX_TRAVELING_DISTANCE/10 hack)
	{
		const { ctx, sent, actor } = mk();
		ctx.services.generateAction = (s) =>
			s.startsWith("RunToPoint") ? null : { s, int0Parameter: 0 };
		ctx.overMe = { Type: 3 /* ST_TRAVEL */ };
		GameControl.prototype.createMovement.call(ctx, actor, { x: 0, y: 0 }, false, true);
		assert.equal(sent[0][0].int0Parameter, 40, "Math.floor(400 / 10)");
	}
	// a non-travel object leaves int0Parameter alone
	{
		const { ctx, sent, actor } = mk();
		ctx.services.generateAction = (s) =>
			s.startsWith("RunToPoint") ? null : { s, int0Parameter: 0 };
		ctx.overMe = { Type: 4 /* ST_DOOR */ };
		GameControl.prototype.createMovement.call(ctx, actor, { x: 0, y: 0 }, false, true);
		assert.equal(sent[0][0].int0Parameter, 0);
	}
});

// ── TooltipText ──────────────────────────────────────────────────────────────

test("TooltipText: the four skip arms hand back the view's own tooltip", () => {
	const mk = (over = {}) => ({
		tooltip: "FALLBACK",
		currentArea: () => over.area ?? null,
		gameMousePos: () => ({ x: 0, y: 0 }),
		...over,
	});
	// no area at all
	assert.equal(GameControl.prototype.tooltipText.call(mk()), "FALLBACK");
	// the click is on unexplored ground
	assert.equal(
		GameControl.prototype.tooltipText.call(
			mk({ area: { isVisible: () => false, getActorAt: () => null } }),
		),
		"FALLBACK",
	);
	// nothing under the pointer
	assert.equal(
		GameControl.prototype.tooltipText.call(
			mk({ area: { isVisible: () => true, getActorAt: () => null } }),
		),
		"FALLBACK",
	);
});

test("TooltipText: MC_NO_TOOLTIPS and an invisible non-party actor are both silent (:1203)", () => {
	const actor = (stat, extra = {}) => ({
		getStat: (s) => (s === IE.IE_MC_FLAGS ? stat : 0),
		InParty: false,
		isInvisibleTo: () => true,
		...extra,
	});
	const ctxFor = (a) => ({
		tooltip: "FALLBACK",
		currentArea: () => ({ isVisible: () => true, getActorAt: () => a }),
		gameMousePos: () => ({ x: 0, y: 0 }),
	});
	assert.equal(
		GameControl.prototype.tooltipText.call(ctxFor(actor(IE.MC_NO_TOOLTIPS))),
		"FALLBACK",
	);
	assert.equal(GameControl.prototype.tooltipText.call(ctxFor(actor(0))), "FALLBACK");
});

test("TooltipText: a party member shows name + hp/maxhp, or '?' when the HP is hidden (:1220)", () => {
	const area = { isVisible: () => true, getActorAt: () => actor };
	// hasFeature takes a FEATURE ID (GFFlags.*), not a bit mask
	const partyCtx = (ids = []) => ({
		currentArea: () => area,
		services: { hasFeature: (f) => ids.includes(f) },
		gameMousePos: () => ({ x: 0, y: 0 }),
	});
	const actor = {
		InParty: true,
		getStat: (s) => {
			if (s === IE.IE_MC_FLAGS) return 0;
			if (s === IE.IE_HITPOINTS) return 12;
			if (s === IE.IE_MAXHITPOINTS) return 34;
			return 0;
		},
		getDefaultName: () => "Minsc",
		getName: () => "PST-NASM",
		hasVisibleHP: () => true,
	};
	assert.equal(
		GameControl.prototype.tooltipText.call(partyCtx()),
		"Minsc\n12/34",
		"no ONSCREEN_TEXT feature → newline",
	);
	assert.equal(
		GameControl.prototype.tooltipText.call(partyCtx([GFFlags.ONSCREEN_TEXT])),
		"Minsc: 12/34",
		"with the ONSCREEN_TEXT feature the separator is a colon",
	);
	// PST swaps the name source (getName, the tooltip string) — a different feature id, not the same bit
	assert.equal(
		GameControl.prototype.tooltipText.call(partyCtx([GFFlags.PST_STATE_FLAGS])),
		"PST-NASM\n12/34",
	);
	assert.equal(
		GameControl.prototype.tooltipText.call(
			partyCtx([GFFlags.PST_STATE_FLAGS, GFFlags.ONSCREEN_TEXT]),
		),
		"PST-NASM: 12/34",
	);
	const hidden = { ...actor, hasVisibleHP: () => false };
	const hiddenCtx = {
		currentArea: () => ({ isVisible: () => true, getActorAt: () => hidden }),
		services: { hasFeature: () => false },
		gameMousePos: () => ({ x: 0, y: 0 }),
	};
	assert.equal(
		GameControl.prototype.tooltipText.call(hiddenCtx),
		"Minsc\n?",
		"an unseen HP is a question mark",
	);
});
