// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the memoised `svc()` seam that stands in for
// GemRB's `core->` globals (docs/engine/platform-interface.md), one cached layer per instance.
// Memoised `svc()` for Scriptable/Movable/Actor. Each svc() used to rebuild ~25 closures and spread
// three service layers on EVERY call — ~40 % of an engine tick in the profile. The closures only
// capture `this`, so one copy per instance is enough; the cache is rebuilt whenever the injected
// `services` object, a value inside it, or the layer below changes (checked without allocating).

/**
 * @param {object} owner the instance holding `services` and the cache slot
 * @param {string} slot property name for this layer's cache entry
 * @param {object|null} base the already-memoised layer below (identity-checked), or null
 * @param {() => object} build builds the layer (called only on a miss)
 */
export function memoSvc(owner, slot, base, build) {
	const src = owner.services;
	const c = owner[slot];
	if (c && c.base === base && c.src === src) {
		let i = 0;
		let ok = true;
		for (const k in src) {
			if (i >= c.keys.length || c.keys[i] !== k || c.vals[i] !== src[k]) {
				ok = false;
				break;
			}
			i++;
		}
		if (ok && i === c.keys.length) return c.out;
	}
	const keys = [];
	const vals = [];
	for (const k in src) {
		keys.push(k);
		vals.push(src[k]);
	}
	const out = build();
	owner[slot] = { base, src, keys, vals, out };
	return out;
}
