// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Dialog.cpp core/Dialog.h
// Purpose: Dialog implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB core/Dialog.{h,cpp}. DialogHandler owns the conversation lifecycle.

import { RAND } from "./RNG.js";

/** Dialog (Dialog.h:54–70). The state and transition records are plain objects. */
export class Dialog {
	constructor(resRef, flags, order, states) {
		this.resRef = resRef;
		this.Flags = flags;
		this.TopLevelCount = states.length;
		this.Order = order;
		this.initialStates = states;
	}

	/** GetState (Dialog.cpp:17–22). */
	getState(index) {
		return this.initialStates[index >>> 0] ?? null;
	}

	/** FindFirstState (Dialog.cpp:24–33). Only states with a condition can open. */
	findFirstState(target, runtime) {
		for (const index of this.Order) {
			const { condition } = this.getState(index);
			if (condition && runtime.evaluateCondition(condition, target)) return index;
		}
		return -1;
	}

	/** FindRandomState (Dialog.cpp:35–53). Start randomly, then wrap in file order. */
	findRandomState(target, runtime) {
		const count = this.TopLevelCount;
		if (!count) return -1;
		const rand = runtime.rand ?? RAND;
		const start = rand(0, count - 1);
		for (let i = 0; i < count; i++) {
			const index = (start + i) % count;
			const { condition } = this.getState(index);
			if (condition && runtime.evaluateCondition(condition, target)) return index;
		}
		return -1;
	}
}
