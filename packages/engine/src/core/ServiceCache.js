// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the memoised `svc()` seam that stands in for
// GemRB's `core->` globals (docs/engine/platform-interface.md), one cached layer per instance.
// Memoised `svc()` for Scriptable/Movable/Actor. Each svc() used to rebuild ~25 closures and spread
// three service layers on EVERY call — ~40 % of an engine tick in the profile. The closures only
// capture `this`, so one copy per instance is enough; the cache is rebuilt whenever the injected
// `services` object, a value inside it, or the layer below changes (checked without allocating).

/** Service lists that can no longer change: frozen, and without a getter that could answer anew. */
const settled = new WeakSet();
function isSettled(src) {
	if (settled.has(src)) return true;
	if (!src || !Object.isFrozen(src)) return false;
	if (Object.values(Object.getOwnPropertyDescriptors(src)).some(({ get }) => get)) return false;
	settled.add(src);
	return true;
}

/**
 * Closes a list that is complete, so that no call compares it again.
 * @template {object} T
 * @param {T} services
 * @returns {T}
 */
export function settleServices(services) {
	Object.freeze(services);
	if (isSettled(services)) return services;
	const getters = Object.entries(Object.getOwnPropertyDescriptors(services))
		.filter(([, { get }]) => get)
		.map(([name]) => name);
	// two getters here once took more than half of every frame, and nothing said so (SVCSETTLE-1)
	throw new TypeError(`services read by every actor must be functions, not getters: ${getters}`);
}

/**
 * The comparison takes about 6 µs for the 230 services of an actor. So the boot closes that list
 * when it is complete (`settleServices`), and a closed list is not compared again.
 * @param {object} owner the instance holding `services` and the cache slot
 * @param {string} slot property name for this layer's cache entry
 * @param {object|null} base the layer below as its own `memoSvc` returned it a moment ago, or null.
 *   That call compared every value of the same `services`, and answers a new object after any
 *   change, so a layer on top only compares the object: Actor.svc() reads the list once, not
 *   three times (it was a fifth of a frame in a large fight).
 * @param {() => object} build builds the layer (called only on a miss)
 */
export function memoSvc(owner, slot, base, build) {
	const src = owner.services;
	const c = owner[slot];
	if (c && c.base === base && c.src === src) {
		if (base || c.settled) return c.out;
		let i = 0;
		let ok = true;
		for (const k in src) {
			if (i >= c.keys.length || c.keys[i] !== k || c.vals[i] !== src[k]) {
				ok = false;
				break;
			}
			i++;
		}
		if (ok && i === c.keys.length) {
			c.settled = isSettled(src); // frozen since this layer was built
			return c.out;
		}
	}
	const keys = [];
	const vals = [];
	for (const k in src) {
		keys.push(k);
		vals.push(src[k]);
	}
	const out = build();
	owner[slot] = { base, src, keys, vals, out, settled: isSettled(src) };
	return out;
}
