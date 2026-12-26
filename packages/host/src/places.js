// SPDX-License-Identifier: GPL-2.0-or-later
import { composeAreaView, LOG_LEVEL, mainLogger } from "@gemrb-js/engine";

/**
 * Reads places before the party gets there. The engine enters an area at once, from what is already read
 * (GameControl::ChangeMap, Map::MoveToNewArea), so its scripts and its world map ask here first.
 * @param {object} eng boot result
 * @param {{ compression: object, failed?: (ref: string, error: Error) => void }} options
 */
export function createPlaces(eng, { compression, failed = () => {} }) {
	const ready = new Set(); // the place the party is in, and those asked for; `forget` takes out the ones left
	const loading = new Map();
	const broken = new Set(); // a script asks at every tick; a failed place is not read again

	async function read(name) {
		// Game::GetMap(..., change) → area->ChangeMap(IsDay()): a place with a night of its own loads those tiles
		// on entry. They are not changed when dusk falls while the party is there.
		const view = await composeAreaView({
			scheduler: eng.scheduler,
			name,
			night: !eng.game.isDay(),
			compression,
			floor: false, // the engine draws the ground (TileMap)
			loadTable: (table) => eng.gameData.loadTable(table),
		});
		eng.cache.setSearchmap(name, view.searchmap);
		if (!(await eng.cache.prefetchArea(name))) throw new Error(`missing area ${name}`);
		ready.add(name);
	}

	/** Reads a place, or waits for the reading that has begun. */
	function prepare(ref) {
		const name = ref.toUpperCase();
		if (ready.has(name)) return Promise.resolve();
		if (!loading.has(name))
			loading.set(
				name,
				read(name).finally(() => loading.delete(name)),
			);
		return loading.get(name);
	}

	/** @returns {"ready" | "pending" | "failed"} what the engine's scripts ask, tick by tick */
	function request(ref) {
		const name = ref.toUpperCase();
		if (broken.has(name)) return "failed";
		if (ready.has(name)) return "ready";
		if (!loading.has(name)) {
			mainLogger.event(LOG_LEVEL.MESSAGE, "Map", { area: name }, "loading area {}", name);
			prepare(name).catch((error) => {
				broken.add(name);
				mainLogger.event(
					LOG_LEVEL.ERROR,
					"Map",
					{ area: name, error: String(error?.stack ?? error) },
					"area {} failed to load: {}",
					name,
					error?.message ?? error,
				);
				failed(name, error);
			});
		}
		return "pending";
	}

	eng.game.services.prepareScriptTravel = request;
	// GUIWMAP issues CreateMovement once, so it gets the end of the reading instead of a word to ask again.
	eng.game.services.prepareArea = (ref) => {
		const state = request(ref);
		return state === "pending" ? loading.get(ref.toUpperCase()) : state === "ready";
	};
	return {
		prepare,
		request,
		/** GemRB keeps one map (MAX_MAPS_LOADED 1, Game.cpp:67). */
		forget: (ref) => ready.delete(ref.toUpperCase()),
		get loading() {
			return loading.size > 0;
		},
	};
}
