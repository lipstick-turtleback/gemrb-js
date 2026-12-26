// GemRB port metadata (generated)
// Upstream: core/GameScript/Targets.cpp core/GameScript/Targets.h
// Purpose: Targets implementation for game script evaluation and dispatch.
// Readiness: 100% (verified)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/GameScript/Targets.{h,cpp} (round 337, wave 4).
// The distance-sorted target list every targeting script action builds and then
// iterates/filters.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream keeps a std::list<targettype> and hands *iterators* back to callers
// through reference params so a walk can erase in place
// (GetFirstTarget/GetNextTarget/RemoveTargetAt, Targets.cpp:38–62). JS has no
// list iterators, so the cursor is a mutable { index } box into the array — the
// caller passes the same box to each step, exactly like the C++ `m`. Because
// erase shifts later elements down, the cursor stays put across a removal, which
// reproduces upstream's `m = objects.erase(m)` semantics.

import { ScriptableType } from "../Core.js";

const { ST_ACTOR, ST_GLOBAL, ST_ANY } = ScriptableType;

/**
 * Targets (Targets.h:23–42 / Targets.cpp:13–139).
 */
export class Targets {
	constructor() {
		/** @type {{actor: import("../Scriptable/Scriptable.js").Scriptable, distance: number}[]} */
		this.objects = [];
	}

	/** Count (Targets.cpp:13–16). */
	Count() {
		return this.objects.length;
	}

	/** Pop (Targets.h:30) — drop the nearest target. */
	Pop() {
		this.objects.shift();
	}

	/**
	 * A cursor box standing in for upstream's `targetlist::iterator&`.
	 * `index` is the position of the last returned entry; -1 means end().
	 */
	static cursor() {
		return { index: -1 };
	}

	/** RemoveTargetAt (Targets.cpp:18–25) — erase at the cursor, return the next. */
	RemoveTargetAt(cursor) {
		this.objects.splice(cursor.index, 1);
		if (cursor.index < this.objects.length) {
			return this.objects[cursor.index];
		}
		return null;
	}

	/**
	 * GetLastTarget (Targets.cpp:27–36) — the FURTHEST entry of `type` (walks
	 * backwards from end()).
	 */
	GetLastTarget(type) {
		for (let i = this.objects.length - 1; i >= 0; i--) {
			if (type === ST_ANY || this.objects[i].actor.Type === type) return this.objects[i];
		}
		return null;
	}

	/** GetFirstTarget (Targets.cpp:38–49) — prime the cursor, return the first match. */
	GetFirstTarget(cursor, type) {
		cursor.index = 0;
		while (cursor.index < this.objects.length) {
			if (type !== ST_ANY && this.objects[cursor.index].actor.Type !== type) {
				cursor.index++;
				continue;
			}
			return this.objects[cursor.index];
		}
		cursor.index = -1;
		return null;
	}

	/** GetNextTarget (Targets.cpp:51–62) — advance the cursor to the next match. */
	GetNextTarget(cursor, type) {
		cursor.index++;
		while (cursor.index < this.objects.length) {
			if (type !== ST_ANY && this.objects[cursor.index].actor.Type !== type) {
				cursor.index++;
				continue;
			}
			return this.objects[cursor.index];
		}
		cursor.index = -1;
		return null;
	}

	/**
	 * GetTarget (Targets.cpp:64–77) — the `index`-th entry of `type` (0-based,
	 * counting only matching types).
	 */
	GetTarget(index, type) {
		let i = index;
		for (const entry of this.objects) {
			if (type === ST_ANY || entry.actor.Type === type) {
				if (i === 0) return entry.actor;
				i--;
			}
		}
		return null;
	}

	/**
	 * AddTarget (Targets.cpp:79–109) — reject nulls, gate actors through
	 * ValidTarget (upstream passes no checker), refuse GLOBAL/ANY targets, then
	 * insert sorted by ascending distance (before the first entry strictly
	 * farther than this one).
	 */
	AddTarget(target, distance, flags) {
		if (!target) return;

		switch (target.Type) {
			case ST_ACTOR:
				// I don't know if unselectable actors are targetable by script
				// if yes, then remove GA_SELECT
				if (flags && !target.validTarget(flags, null)) return;
				break;
			case ST_GLOBAL:
			case ST_ANY:
				// this doesn't seem a good idea to allow
				return;
			default:
				break;
		}

		const newTarget = { actor: target, distance };
		for (let i = 0; i < this.objects.length; i++) {
			if (this.objects[i].distance > distance) {
				this.objects.splice(i, 0, newTarget);
				return;
			}
		}
		this.objects.push(newTarget);
	}

	/** Clear (Targets.cpp:111–114). */
	Clear() {
		this.objects.length = 0;
	}

	/**
	 * FilterObjectRect (Targets.cpp:126–138) — drop everything outside an
	 * InfoPoint/Trigger's rect. A rect with no extent (or unset coords) matches
	 * nothing, so the list is left alone; `isInObjectRect` is the GSUtils law
	 * (IsInObjectRect, GSUtils.cpp:1690) injected because GSUtils is a later slice.
	 */
	FilterObjectRect(object, isInObjectRect) {
		const rect = object?.objectRect;
		// can't match anything if the second pair of coordinates are unset
		if (!rect || rect.w <= 0 || rect.h <= 0) return;
		if (!isInObjectRect) return;

		for (let i = 0; i < this.objects.length; ) {
			if (!isInObjectRect(this.objects[i].actor.Pos, rect)) {
				this.objects.splice(i, 1);
			} else {
				i++;
			}
		}
	}

	/** dump (Targets.cpp:116–124) — the actor names, debug only. */
	dump(log = () => {}) {
		log("Target dump (actors only):");
		for (const object of this.objects) {
			if (object.actor.Type === ST_ACTOR) log(String(object.actor.getName?.() ?? object.actor));
		}
	}
}

export { ScriptableType };
