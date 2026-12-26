// SPDX-License-Identifier: GPL-2.0-or-later
// The filter over the picture of the game (@gemrb-js/screen-filters). It reads the finished picture of the game's canvas
// and draws on one of its own above it.
import { LOG_LEVEL, mainLogger } from "@gemrb-js/engine";
import {
	createFilterChain,
	DEFAULT_FILTER,
	loadFilter,
	parseParams,
} from "@gemrb-js/screen-filters";
import { pageFilters } from "./filters/index.js";

const OFF = "The picture as the browser enlarges it";
const KEY = "grb.filter";
/** The first pages stored the filter at every start, chosen or not. Theirs was this one. */
const OLD_KEY = "grb.shader";
const OLD_FIRST = "sharp-bilinear-simple";

/** The filter the player chose last ("off" for none), or "" when they never did. */
function keptChoice(storage) {
	try {
		const old = storage().getItem(OLD_KEY) ?? "";
		return storage().getItem(KEY) ?? (old === OLD_FIRST ? "" : old);
	} catch (error) {
		mainLogger.debug("Host", "The filter chosen last cannot be read: {}", error?.message ?? error);
		return "";
	}
}

/**
 * The filter to begin with: that of the address, then the one the player chose, then the usual one. The usual one also
 * stands in for a filter that is no longer there.
 * @param {URLSearchParams} params
 */
export function firstFilter(params, storage = () => localStorage) {
	const asked = params.get("shader");
	if (asked !== null) return asked;
	const kept = keptChoice(storage);
	if (!kept) return DEFAULT_FILTER;
	if (kept === "off" || pageFilters.some(({ name }) => name === kept)) return kept;
	mainLogger.warning("Config", "The filter {} is no longer there; using {}", kept, DEFAULT_FILTER);
	return DEFAULT_FILTER;
}

/**
 * Binds the list of filters. Only what the player picks there is kept.
 * @param {HTMLSelectElement} list
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {URLSearchParams} options.params `?shader=` and `?shaderParam=`
 * @param {() => number} options.density pixels of the canvas for one of the game
 * @param {() => number} options.presented counts the finished pictures
 */
export function bindFilterChoice(list, { canvas, params, density, presented }) {
	const warn = (text) => mainLogger.event(LOG_LEVEL.WARNING, "ShaderPost", {}, "{}", text);
	let chain = null;

	/** @param {string} value a filter's name, the address of a shader, or "off" */
	async function apply(value) {
		if (!value || value === "off") {
			chain?.setEnabled(false); // hides the canvas above, so that no old picture stays
			mainLogger.message("ShaderPost", "post-processing off");
			return;
		}
		try {
			const filter = await loadFilter(value, pageFilters);
			const numbers = parseParams(params.getAll("shaderParam"));
			if (chain) chain.setFilter(filter, numbers);
			else
				chain = createFilterChain({
					source: canvas,
					filter,
					params: numbers,
					density,
					presented,
					log: warn,
				});
			chain.setEnabled(true);
			if (chain.error) warn(chain.error);
			else mainLogger.message("ShaderPost", "post-processing on: {}", chain.names.join(", "));
			window.__grbShader = chain; // __grbShader.setParam("MASK_STRENGTH", 0.5)
		} catch (error) {
			warn(`shader "${value}" failed to load: ${error.message}`);
			choose("off");
		}
	}

	// the cheapest first
	for (const { name, label, url } of pageFilters)
		list.append(
			Object.assign(document.createElement("option"), {
				value: name,
				textContent: label,
				title: url ?? "",
			}),
		);
	const about = document.getElementById("filter-about");
	const choose = (value) => {
		list.value = value;
		about.textContent =
			pageFilters.find(({ name }) => name === value)?.about ?? (value === "off" ? OFF : "");
	};
	choose(firstFilter(params)); // the settings tell the truth before a game is open
	list.onchange = () => {
		choose(list.value);
		try {
			localStorage.setItem(KEY, list.value);
		} catch (error) {
			mainLogger.warning("Config", "Could not save shader choice: {}", error.message);
		}
		void apply(list.value);
	};
	return {
		/** Turns the first filter on, once there is a picture: menus and loading screens have it too. */
		async start() {
			const first = firstFilter(params);
			if (!chain && first !== "off") await apply(first);
		},
		/** Draws now, after a picture of the game. Between those it draws by itself. */
		render: () => chain?.render(),
	};
}
