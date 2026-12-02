// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp
// Purpose: Action parameter decoding for authored BCS actions.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Upstream Action/Trigger store the string parameter three ways in a union
// (GameScript.h:155–163,196–204): string0Parameter / variable0Parameter /
// resref0Parameter are the SAME field. The port's records carry
// string0Parameter as the own property; the other two names are accessors, so
// text-compiled actions (which fill string0Parameter) satisfy handlers that
// read resref0Parameter (UseItem, Spell, ...) exactly as upstream does.

/** Install the union aliases on an action/trigger record. */
export function defineStringUnion(record) {
	for (const n of [0, 1]) {
		const own = `string${n}Parameter`;
		for (const alias of [`resref${n}Parameter`, `variable${n}Parameter`]) {
			Object.defineProperty(record, alias, {
				get() {
					return this[own];
				},
				set(v) {
					this[own] = v;
				},
				enumerable: false,
				configurable: true,
			});
		}
	}
	return record;
}
