// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp
// Purpose: Action parameter decoding for authored BCS actions.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Upstream Action/Trigger store the string parameter three ways in a union
// (GameScript.h:155–163,196–204): string0Parameter / variable0Parameter /
// resref0Parameter are the SAME field. The port's records carry
// string0Parameter as the own property; the other two names are accessors, so
// text-compiled actions (which fill string0Parameter) satisfy handlers that
// read resref0Parameter (UseItem, Spell, ...) exactly as upstream does.

/** The accessor pair of one string field, reached through its other names. */
const alias = (own) => ({
	get() {
		return this[own];
	},
	set(v) {
		this[own] = v;
	},
	enumerable: false,
	configurable: true,
});
const STRING0 = alias("string0Parameter");
const STRING1 = alias("string1Parameter");
/** One set for all records: a place's scripts hold tens of thousands of them (SCRIPTMEM-1). */
const STRING_UNION = {
	resref0Parameter: STRING0,
	variable0Parameter: STRING0,
	resref1Parameter: STRING1,
	variable1Parameter: STRING1,
};

/** Install the union aliases on an action/trigger record. */
export function defineStringUnion(record) {
	return Object.defineProperties(record, STRING_UNION);
}
