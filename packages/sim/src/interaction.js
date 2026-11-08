// Interaction law: what you can do to what is under the cursor.
// The GemRB source of truth is the cursor/action selection in
// GameControl::SetCursor (GameControl.cpp:1423–1490) and the left-click
// dispatch (GameControl.cpp:2260–2350): hovered actor → ATTACK cursor when
// `EA >= EA_EVILCUTOFF || EA == EA_GOODBUTRED` (:1435), TALK when
// `EA > EA_CHARMED` (:1462); containers/doors get the PICK cursor; the click
// then converts the hovered cursor into a target mode (:2282 Talk,
// :2285 Attack, :2294 Pick) and moves the actor first (:2313 "let one actor
// handle doors, loot and containers"). The action bodies are
// GameControl::TryToPick (:1826–1841), GameControl::HandleContainer
// (:1993–2023), AttackCore (GSUtils.cpp:1512–1560) and Pickpockets
// (Actions.cpp:4680–4712).
//
// This module encodes that as data: given actor + target it answers which
// actions are legal and why the rest are not. The host draws the list
// however it likes (BG2 drew it nowhere — the popup menu itself is a
// documented deviation, see docs/engine/specs/interaction.md).
// SPDX-License-Identifier: GPL-2.0-or-later

import { containerAt } from "./containers.js";
import { thievingOf } from "./thieving.js";

// Enemy-Ally values (includes/ie_stats.h:20–40, EA.IDS).
export const EA = {
	INANIMATE: 1,
	PC: 2,
	ALLY: 4,
	CHARMED: 6,
	GOODBUTRED: 28,
	NEUTRAL: 128,
	EVILCUTOFF: 200,
	ENEMY: 255,
};

/** GameControl.cpp:1435 — the ATTACK-cursor test. */
export function isHostileTo(allegiance) {
	return allegiance >= EA.EVILCUTOFF || allegiance === EA.GOODBUTRED;
}

/** GameControl.cpp:1462 — the TALK-cursor test (hostiles were already claimed by :1435). */
export function isTalkable(allegiance) {
	return allegiance > EA.CHARMED;
}

// CRE skills block (cre_v1.txt 0x64–0x6d): [3]=lockpicking, [6]=pickpocket.
export const SKILL_LOCKPICKING = 3;
export const SKILL_PICKPOCKET = 6;

/**
 * Deviation: GemRB has no range constants at all — the engine queues
 * "walk to the object, then act" (:2313) instead of validating distance,
 * and combat closes inside the attack action. We keep the same walk-first
 * law but give the host a concrete arrive-and-act radius for the web view.
 */
export const INTERACT_RANGE_PX = 48; // 3 searchmap tiles

export function inInteractRange(from, to) {
	const dx = from.x - to.x;
	const dy = from.y - to.y;
	return dx * dx + dy * dy <= INTERACT_RANGE_PX * INTERACT_RANGE_PX;
}

/**
 * What is under the cursor — GemRB GetOverMe projected: actors win over
 * containers (they are drawn above and picked first in the GUI loop).
 * @param {{ map: object, pos: {x:number,y:number}, pickActor: (pos: {x:number,y:number}) => object|null }} opts
 */
export function hoverTarget({ map, pos, pickActor }) {
	const actor = pickActor(pos);
	if (actor) return { kind: "actor", actor, pos };
	const container = containerAt(map.containers, pos);
	if (container) return { kind: "container", container, pos };
	return { kind: "point", pos };
}

/**
 * GemRB reads skills off the Actor (GetSkill(SKILL_…)); our model carries
 * explicit stats on `actor.thieving` (thievingOf — CRE skill bytes are the
 * unused legacy ×10 encoding, so hosts set them explicitly for PCs). When
 * the seam is absent, a host-attached CRE `skills` array is the fallback.
 */
function skillOf(actor, index) {
	if (actor?.thieving) {
		const t = thievingOf(actor);
		if (index === SKILL_LOCKPICKING) return t.lockpicking;
		if (index === SKILL_PICKPOCKET) return t.pickpocket;
	}
	return actor?.cre?.skills?.[index] ?? 0;
}

function isReal(resRef) {
	return typeof resRef === "string" && resRef.length > 0 && !resRef.startsWith("\0");
}

/**
 * The action list for one actor vs one target — the cursor law as data.
 * Each entry: { id, label, enabled, reason }. Disabled entries keep their
 * GemRB refusal reason so the host can gray them out (IE_CURSOR_GRAY).
 * @param {{ actor: object, target: object }} opts
 */
export function availableActions({ actor, target }) {
	if (target.kind === "container") return containerActions(actor, target.container);
	if (target.kind === "actor") return actorActions(actor, target.actor);
	return [{ id: "move", label: "Move here", enabled: true }];
}

function actorActions(actor, target) {
	const ea = target.allegiance ?? 0;
	const hostile = isHostileTo(ea);
	const self = actor === target;
	const actions = [];
	actions.push({ id: "move", label: "Move here", enabled: true });
	if (hostile && !self) {
		actions.push({ id: "attack", label: `Attack ${describe(target)}`, enabled: true });
	} else if (!hostile && isTalkable(ea)) {
		const hasDialog = isReal(target.dialogResRef);
		actions.push({
			id: "talk",
			label: `Talk to ${describe(target)}`,
			enabled: hasDialog && !self,
			reason: self ? "not from yourself" : hasDialog ? undefined : "nothing to say",
		});
	}
	// Steal law (Actions.cpp:4692): victim EA > EVILCUTOFF is refused.
	const stealEnabled = !self && ea <= EA.EVILCUTOFF && skillOf(actor, SKILL_PICKPOCKET) > 0;
	actions.push({
		id: "steal",
		label: `Steal from ${describe(target)}`,
		enabled: stealEnabled,
		reason: stealEnabled
			? undefined
			: self
				? "not from yourself"
				: ea > EA.EVILCUTOFF
					? "You cannot steal from that"
					: "You have no pickpocket skill",
	});
	return actions;
}

function containerActions(actor, container) {
	if (container.disabled) {
		return [
			{ id: "move", label: "Move here", enabled: true },
			{ id: "open", label: "Broken", enabled: false, reason: "it is broken apart" },
		];
	}
	// GameControl.cpp:1993 HandleContainer + :1826 TryToPick.
	const open = {
		id: "open",
		label: `Open ${describe(container)}`,
		enabled: !container.locked,
		reason: container.locked ? "it is locked" : undefined,
	};
	const lockpick = {
		id: "lockpick",
		label: `Pick lock (difficulty ${container.lockDifficulty || "?"})`,
		// TryToPick only reaches PickLock through the Pick cursor; ours is the
		// menu. GemRB lets anyone queue PickLock, whose roll then fails on
		// skill 0 (Actions.cpp TryPickLock); we gray it out up front.
		enabled: container.locked && skillOf(actor, SKILL_LOCKPICKING) > 0,
		reason: !container.locked ? "it is not locked" : "You have no lockpicking skill",
	};
	const disarm = {
		id: "disarm",
		label: "Remove traps",
		// GameControl.cpp:1833: RemoveTraps only where trapped AND detected.
		enabled: Boolean(container.trapped) && Boolean(container.trapDetected),
		reason: !container.trapped ? "no trap" : "trap undetected",
	};
	const bash = {
		id: "bash",
		label: "Bash open",
		// GameControl.cpp:2013: Attack mode over a container issues BashDoor.
		enabled: true,
	};
	return [{ id: "move", label: "Move here", enabled: true }, open, lockpick, disarm, bash];
}

function describe(entity) {
	// Mirrors the host's own labeling (orderAttack): name → long → short →
	// script, so menu labels never render a bare verb.
	return entity.name || entity.cre?.longName || entity.shortName || entity.scriptName || "";
}

/**
 * Left-click default (GemRB: hovered cursor → that action after the walk,
 * :2282–2294 + :2313). Deviation: hostiles default to plain walk — an
 * accidental left click must not start a crime on a touch-first web UI, so
 * attack and steal are menu-only. Everything else keeps GemRB's default.
 * (_actor is unused: GemRB's default action depends only on the cursor
 * target — GameControl.cpp:2282–2294; kept for API symmetry.)
 * @returns {{id: string}|null} null = plain walk to pos
 */
export function defaultActionFor(_actor, target) {
	if (target.kind === "container" && !target.container.disabled) {
		return target.container.locked ? { id: "move" } : { id: "open" };
	}
	if (target.kind === "actor") {
		const ea = target.actor.allegiance ?? 0;
		if (isHostileTo(ea)) return null; // walk only — attack is menu-driven (deviation)
		if (isTalkable(ea) && isReal(target.actor.dialogResRef)) return { id: "talk" };
	}
	return null;
}
