// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Browser TimeService — the clock seam of the strict platform interface
 * (docs/engine/platform-interface.md, contracts.js TimeService). Wraps
 * performance.now + setTimeout so the portable engine asks the platform for time
 * and scheduling instead of touching globals. The sim also exposes
 * advanceTicks(n) for headless drive; a non-browser host supplies its own clock.
 */

/**
 * @param {{ now?: () => number, setTimeout?: Function, clearTimeout?: Function }} [deps]
 *   injectable for tests; defaults to the browser globals
 * @returns {import("@gemrb-js/formats/core/Resources/contracts.js").TimeService}
 */
export function createTimeService(deps = {}) {
	const now = deps.now ?? (() => performance.now());
	const setTimeoutFn = deps.setTimeout ?? ((cb, ms) => setTimeout(cb, ms));
	const clearTimeoutFn = deps.clearTimeout ?? ((id) => clearTimeout(id));
	return {
		now,
		schedule(cb, ms) {
			return setTimeoutFn(cb, ms);
		},
		cancel(id) {
			clearTimeoutFn(id);
		},
	};
}
