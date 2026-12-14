// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/fog-of-war.md §"The current-area timer drives fog updates" and the
// SetVisualRange paragraph: the visual range fog adds is the actor's IE_VISUALRANGE, except on a
// PST game, where Scriptable::GetVisualRange returns the shared VOODOO_VISUAL_RANGE instead
// (Scriptable/Scriptable.cpp:1644–1652). The value is therefore per game — 28 by default, 34 once
// PST_STATE_FLAGS loads the config (Interface.cpp:1594–1596), (14 + fighter level) * 2 after a PST
// GAM load (GAMImporter.cpp:186–188) — and SetVisualRange's int0 == 0 branch resets to the shared
// constant, not to a literal (Actions.cpp:3780–3799). The engine suite pins the config half
// (interface-gemrbini.test.js); this pins what the fog pass then reads.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import { Scriptable } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** Run `fn` with the module-level voodoo constant set to `value`, restoring it afterwards. */
function withVoodoo(value, fn) {
	const saved = Scriptable.VOODOO_VISUAL_RANGE;
	Scriptable.VOODOO_VISUAL_RANGE = value;
	try {
		return fn();
	} finally {
		Scriptable.VOODOO_VISUAL_RANGE = saved;
	}
}

/** The two fields GetVisualRange reads, without constructing a full Actor. */
function rangeReader({ pst, visualRange }) {
	return {
		Type: ScriptableType.ST_ACTOR,
		pst_flags: pst,
		getStat: (stat) => (stat === IE.IE_VISUALRANGE ? visualRange : 0),
	};
}

test("a PST actor's visual range is the shared voodoo value, not IE_VISUALRANGE", () => {
	withVoodoo(34, () => {
		assert.equal(
			Scriptable.prototype.getVisualRange.call(rangeReader({ pst: true, visualRange: 7 })),
			34,
			"pst_flags: the stat is ignored (Scriptable.cpp:1647–1650)",
		);
		assert.equal(
			Scriptable.prototype.getVisualRange.call(rangeReader({ pst: false, visualRange: 7 })),
			7,
			"every other game reads IE_VISUALRANGE (:1651–1652)",
		);
	});
	withVoodoo(28, () => {
		assert.equal(
			Scriptable.prototype.getVisualRange.call(rangeReader({ pst: true, visualRange: 7 })),
			28,
			"the default constant, not a table lookup",
		);
	});
});

test("a non-actor scriptable reads the shared range on any game (Type != ST_ACTOR)", () => {
	// Scriptable.cpp:1646 — `pst_flags || Type != ST_ACTOR`: the override is not PST-only, it is
	// also what every non-actor object gets, so a door or an info point never owns a stat range.
	withVoodoo(28, () => {
		const stat = 99;
		for (const Type of [
			ScriptableType.ST_PROXIMITY,
			ScriptableType.ST_TRIGGER,
			ScriptableType.ST_TRAVEL,
			ScriptableType.ST_DOOR,
			ScriptableType.ST_CONTAINER,
			ScriptableType.ST_AREA,
		]) {
			assert.equal(
				Scriptable.prototype.getVisualRange.call({ Type, pst_flags: false, getStat: () => stat }),
				28,
				`ScriptableType ${Type} must not read IE_VISUALRANGE`,
			);
		}
		assert.equal(
			Scriptable.prototype.getVisualRange.call({
				Type: ScriptableType.ST_ACTOR,
				pst_flags: false,
				getStat: () => stat,
			}),
			stat,
			"an ordinary actor still reads its stat",
		);
	});
});

test("SetVisualRange(0) resets to the shared constant, which a PST game makes invisible", () => {
	const handler = actionLinksBatch.find(([name]) => name === "setvisualrange")?.[1];
	assert.equal(typeof handler, "function", "the action is bound");
	const actor = () => ({
		Type: ScriptableType.ST_ACTOR,
		stats: {},
		getStat(stat) {
			return this.stats[stat] ?? 0;
		},
		setBase(stat, value) {
			this.stats[stat] = value;
		},
		getCurrentArea: () => ({ updateFog: () => {} }),
	});

	// The reset writes whatever the constant currently is: 34 after a PST config or GAM load.
	withVoodoo(34, () => {
		const pc = actor();
		handler(pc, { int0Parameter: 0 }, {});
		assert.equal(pc.stats[IE.IE_VISUALRANGE], 34, "Actions.cpp:3789 reads the static");
		// And the PST reader above then ignores that written stat entirely.
		pc.pst_flags = true;
		assert.equal(Scriptable.prototype.getVisualRange.call(pc), 34);
	});

	// On a non-PST game the same action is the only thing that moves the fog radius.
	withVoodoo(28, () => {
		const pc = actor();
		handler(pc, { int0Parameter: 11 }, {});
		assert.equal(pc.stats[IE.IE_VISUALRANGE], 11, "a nonzero int0 is the range");
		pc.pst_flags = false;
		assert.equal(Scriptable.prototype.getVisualRange.call(pc), 11);
	});
});
