// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@gemrb-js/engine";
import {
	commitSave,
	findRecipe,
	SAVE_RECIPE_GROUPS,
	SAVE_RECIPES,
	snapshotGame,
} from "@gemrb-js/scenarios";
import { goTo } from "../boot/session.js";
import { setStatus } from "../chrome/page-chrome.js";

/** The page's own address, for a prepared moment. */
function addressOf(id) {
	const url = new URL(location.href);
	for (const key of ["save", "saveWorldMap", "area", "debug", "hero", "campaign"])
		url.searchParams.delete(key);
	url.searchParams.set("scenario", findRecipe(id).id);
	return url.toString();
}

function make(tag, props, ...inside) {
	const node = Object.assign(document.createElement(tag), props);
	node.append(...inside);
	return node;
}

/** Another number for each opening: the address names the fight, so it can be opened again. */
function randomFightLink() {
	const about = "a new one each time; its number is in the address";
	const link = make(
		"a",
		{ href: "#", title: "random armour, weapons, spells and enemies" },
		"Random fight",
		make("small", {}, about),
	);
	link.onclick = (event) => {
		event.preventDefault();
		const fight = `fight-${Math.floor(Math.random() * 100_000)}`;
		window.open(addressOf(fight), "_blank", "noopener");
	};
	return link;
}

function recipeLink({ id, about }) {
	const name = id[0].toUpperCase() + id.slice(1).replaceAll("-", " ");
	const link = { href: addressOf(id), target: "_blank", rel: "noopener", title: about };
	return make("a", link, name, make("small", {}, about));
}

/**
 * Debug tools › Test saves, and the same on the console as `__grbSaves`.
 * @param {object} eng boot result
 * @param {ReturnType<typeof import("../saves/saving.js").createSaving>} saving
 */
export function bindDebugMoments(eng, { saves, unavailable, gate }) {
	const capture = async (name = `Debug ${eng.game.currentArea} ${eng.game.gameTime}`) => {
		if (!saves) throw new Error(unavailable);
		const slot = await gate(() => commitSave(eng, saves, name)); // null: the gate logged why
		if (slot) setStatus(`Saved as ${name}`);
		return slot && name;
	};
	window.__grbSaves = {
		list: () => SAVE_RECIPES.map(({ id, about }) => `${id}: ${about}`),
		open: (id) => goTo(addressOf(id)),
		capture,
		snapshot: () => snapshotGame(eng),
	};
	const button = document.getElementById("debug-capture-save");
	button.disabled = !saves;
	button.onclick = () =>
		capture().catch((error) => {
			mainLogger.error("SaveGame", "Debug save failed: {}", error.message);
			setStatus(`Could not save: ${error.message}`);
		});
	const list = document.getElementById("debug-scenes");
	if (!saves) return list.replaceChildren(unavailable);
	const groups = Object.entries(SAVE_RECIPE_GROUPS).map(([group, recipes]) =>
		make(
			"details",
			{},
			make("summary", {}, group, make("small", {}, String(recipes.length))),
			...recipes.map(recipeLink),
		),
	);
	list.replaceChildren(randomFightLink(), ...groups);
}
