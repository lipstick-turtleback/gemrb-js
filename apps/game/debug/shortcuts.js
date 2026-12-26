// SPDX-License-Identifier: GPL-2.0-or-later
// The ways into a game without its menus, in the debug tools. Each one is an address, opened on a new page.
import { mainLogger, TYPE_BY_EXT } from "@gemrb-js/engine";
import { listAreaRefs } from "../boot/area-list.js";
import { goTo } from "../boot/session.js";

const byId = (id) => document.getElementById(id);

/** This page's address without `drop`, and with `set`. */
function open(drop, set = {}) {
	const url = new URL(location.href);
	for (const key of drop) url.searchParams.delete(key);
	for (const [key, value] of Object.entries(set)) url.searchParams.set(key, value);
	goTo(url);
}

/**
 * The list of places, and the random hero. Both work from the menus on.
 * @param {object} eng boot result
 * @param {URLSearchParams} params
 */
export function bindShortcuts(eng, params) {
	const areas = byId("areas");
	const refs = listAreaRefs(eng.key.resources.values(), TYPE_BY_EXT.are);
	if (!refs.length)
		mainLogger.warning(
			"Host",
			"Area picker: no ARE resources in the KEY index ({} entries)",
			eng.key.resources.size,
		);
	areas.replaceChildren(
		...refs.map((ref) =>
			Object.assign(document.createElement("option"), { value: ref, textContent: ref }),
		),
	);
	const asked = params.get("area")?.toUpperCase();
	if (refs.includes(asked)) areas.value = asked;
	areas.disabled = refs.length === 0;
	areas.onchange = () => open(["save", "hero"], { debug: "1", area: areas.value });

	const hero = byId("random-hero");
	hero.hidden = false;
	hero.onclick = () => open(["save", "debug", "area"], { hero: "random" });
	return {
		/** @param {string} area where the party is */
		showArea(area) {
			areas.value = area;
		},
		/** The test party goes to the place of the running game; from there, and from a save, a way leads back. */
		inGame({ area, canLeave }) {
			const party = byId("debug-party");
			party.disabled = false;
			party.onclick = () => open(["save"], { debug: "1", area: area() });
			const campaign = byId("campaign");
			campaign.hidden = !canLeave;
			campaign.onclick = () => open(["debug", "area", "save", "saveWorldMap", "hero"]);
		},
	};
}
