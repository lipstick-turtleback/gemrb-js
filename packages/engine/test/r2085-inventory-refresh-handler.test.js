// r2085 pins: FA-46 — the inventory drop handlers' repaint is a host seam, not a facade member.
//
// Upstream has no `GemRB.Refresh`: the engine redraws every window from `Interface::DrawWindows`
// each frame, so `InventoryCommon.py`'s drop handlers (`:45–62`, `:64–78`, `:161–171`) end with
// nothing but `return`. The port's interim CHU/DOM layer cannot see a frame, so it has to be told
// when a drop changed the page it came from; that telling used to be `svc.refresh`, a facade name
// no script owner defines. It is now a module-level host seam, `setInventoryRefreshHandler`, the
// same shape as `GUICommonWindows`' `setSelectionChangeHandler`.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { onDropItemToPC, setInventoryRefreshHandler } from "@gemrb-js/engine";

/** The smallest service bag OnDropItemToPC reads (InventoryCommon.py:161–171). */
function facade({ partySize = 1 } = {}) {
	const calls = { refresh: 0, partySize: 0 };
	return {
		calls,
		svc: {
			gs: {},
			getPartySize: () => {
				calls.partySize++;
				return partySize;
			},
		},
	};
}

test("REFRESH-1: a drop onto a party member runs the installed repaint", () => {
	let repaints = 0;
	setInventoryRefreshHandler(() => repaints++);
	const { svc } = facade();
	onDropItemToPC(svc, { InParty: 1 });
	assert.equal(repaints, 1, ":171's drop ends with the host's repaint");
});

test("REFRESH-2: a non-party target returns before the repaint (:164–165)", () => {
	let repaints = 0;
	setInventoryRefreshHandler(() => repaints++);
	const { svc } = facade({ partySize: 1 });
	onDropItemToPC(svc, { InParty: 3 });
	assert.equal(repaints, 0, "the party-size guard runs first");
});

test("REFRESH-3: no installed handler is a logged no-op, not a crash", () => {
	setInventoryRefreshHandler(null);
	const { svc } = facade();
	assert.doesNotThrow(() => onDropItemToPC(svc, { InParty: 1 }));
	// installing again re-arms it, and the once-guard is reset with it
	let repaints = 0;
	setInventoryRefreshHandler(() => repaints++);
	onDropItemToPC(svc, { InParty: 1 });
	assert.equal(repaints, 1);
});

test("REFRESH-4: the handlers never read a facade `refresh` member", () => {
	// The name was undefined on a real boot, so the old code was a silent no-op; a throwing getter
	// proves the drop path no longer touches it at all.
	let touched = false;
	const trap = {
		gs: {},
		getPartySize: () => 1,
		get refresh() {
			touched = true;
			throw new Error("svc.refresh must not be read");
		},
	};
	setInventoryRefreshHandler(() => {});
	onDropItemToPC(trap, { InParty: 1 });
	assert.equal(touched, false);
	setInventoryRefreshHandler(null);
});
