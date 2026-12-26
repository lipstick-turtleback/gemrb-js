// SPDX-License-Identifier: GPL-2.0-or-later
// Host projection of the engine log (packages/engine-docs/mechanics/runtime/logging.md): a live
// category/level filter for the browser dev console (`window.__grbLog`), saved
// in localStorage, plus a small "Log filter" panel under Debug tools. The
// engine owns the events and their shape; this file only filters and shows them.

import {
	BitOp,
	DebugMode,
	getDebugModes,
	LOG_CATEGORIES,
	LOG_LEVEL,
	LogCategory,
	logLevelName,
	setDebugMode,
} from "@gemrb-js/engine";

export const LOG_STORAGE_KEY = "grb.log.v1";
const GUI_GEOMETRY = DebugMode.VIEWS | DebugMode.WINDOWS | DebugMode.TEXT;

/** Levels a category can be set to, chattiest last ("inherit" follows the global level). */
export const LEVEL_CHOICES = [
	"inherit",
	"off",
	"fatal",
	"error",
	"warning",
	"message",
	"combat",
	"debug",
];

/** Out-of-the-box filter: the boot flow + gameplay at MESSAGE, the per-tick loop only on problems. */
export const DEFAULT_LOG_CONFIG = Object.freeze({
	level: "message",
	categories: { loop: "warning" },
});

function readStored(storage) {
	try {
		const raw = storage?.getItem(LOG_STORAGE_KEY);
		return raw ? JSON.parse(raw) : null;
	} catch {
		// rule 12: exempt — this *is* the log console reading its own persisted filter;
		// private mode / blocked storage / corrupt JSON means "no saved filter", which
		// falls back to DEFAULT_LOG_CONFIG below.
		return null;
	}
}

/**
 * Build the console control for `logger` (a createLogger instance).
 * @param {ReturnType<typeof import("@gemrb-js/engine").createLogger>} logger
 * @param {{ storage?: Storage|null, urlLevel?: string|null, urlGeometry?: string|null,
 *   onGeometryChange?: () => void, out?: Console }} [opts]
 */
export function createLogControl(
	logger,
	{ storage = null, urlLevel = null, urlGeometry = null, onGeometryChange, out = console } = {},
) {
	const listeners = new Set();
	const save = () => {
		try {
			storage?.setItem(LOG_STORAGE_KEY, JSON.stringify(logger.getConfig()));
		} catch {
			// rule 12: exempt — persistence of the filter is optional; the console itself is
			// up and the filter still applies for this page load.
		}
		for (const fn of listeners) fn();
	};
	logger.setConfig(readStored(storage) ?? DEFAULT_LOG_CONFIG);
	// ?grbLog=<level> overrides the global level for this page load only (not saved).
	if (urlLevel) logger.setLevel(urlLevel);
	const setGeometryBits = (bits, on) => {
		const previous = getDebugModes() & GUI_GEOMETRY;
		setDebugMode(bits, on ? BitOp.OR : BitOp.NAND);
		if (previous !== (getDebugModes() & GUI_GEOMETRY)) {
			onGeometryChange?.();
			for (const fn of listeners) fn();
		}
	};
	if (urlGeometry === "1" || urlGeometry === "0")
		setGeometryBits(GUI_GEOMETRY, urlGeometry === "1");

	const control = {
		/** The fixed categories and what each covers. */
		categories: () => ({ ...LogCategory }),
		/** Table of every category with its effective level (also printed with console.table). */
		list() {
			const rows = LOG_CATEGORIES.map((category) => {
				const cfg = logger.getConfig().categories[category];
				return {
					category,
					level: cfg ?? `inherit (${logger.getConfig().level})`,
					covers: LogCategory[category],
				};
			});
			out.table?.(rows);
			return rows;
		},
		/** Global threshold: "error" | "warning" | "message" | "combat" | "debug" (or a number). */
		level(next) {
			if (next !== undefined) {
				logger.setLevel(next);
				save();
			}
			return logLevelName(logger.getLevel());
		},
		/** Set one category: a level name, "off", or "inherit". */
		set(category, next) {
			const lvl = logger.setCategoryLevel(category, next);
			save();
			return lvl === -2 ? "off" : logLevelName(lvl);
		},
		/** Show a category (default: everything, i.e. debug). */
		enable(category, next = "debug") {
			return control.set(category, next);
		},
		/** Mute a category. */
		disable(category) {
			return control.set(category, "off");
		},
		/** Show only these categories (others off; problems from every category still need a category on). */
		only(...categories) {
			for (const c of LOG_CATEGORIES)
				logger.setCategoryLevel(c, categories.includes(c) ? "debug" : "off");
			save();
			return control.config();
		},
		/** Every category back to "inherit". */
		all() {
			for (const c of LOG_CATEGORIES) logger.setCategoryLevel(c, "inherit");
			save();
			return control.config();
		},
		/** Factory defaults (and clears the saved filter). */
		reset() {
			logger.setConfig(DEFAULT_LOG_CONFIG);
			save();
			return control.config();
		},
		/** Current filter as a plain object (what localStorage holds). */
		config: () => logger.getConfig(),
		/** The last emitted events, e.g. recent({ category: "combat", limit: 20 }). */
		recent: (opts) => logger.recent(opts),
		/** Toggle the layout overlays for this page. */
		geometry(on) {
			if (on !== undefined) setGeometryBits(GUI_GEOMETRY, on);
			return Boolean(getDebugModes() & GUI_GEOMETRY);
		},
		/**
		 * Raw GemRB DebugMode bits (Debug.h:14): debugMode() lists them, debugMode("TRIGGERS", true)
		 * flips one. The category filter re-syncs ACTIONS/TRIGGERS/CUTSCENE/VARIABLES/… on change.
		 */
		debugMode(name, on) {
			if (name !== undefined) {
				const bit = DebugMode[String(name).toUpperCase()];
				if (!bit)
					throw new Error(`unknown DebugMode "${name}" (${Object.keys(DebugMode).join(", ")})`);
				setGeometryBits(bit, on !== false);
			}
			const bits = getDebugModes();
			return Object.fromEntries(
				Object.entries(DebugMode)
					.filter(([, v]) => v)
					.map(([k, v]) => [k, Boolean(bits & v)]),
			);
		},
		levels: LEVEL_CHOICES,
		LOG_LEVEL,
		/** Panel hook: called after every change. */
		onChange(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		help() {
			out.log(
				[
					"__grbLog — live engine log filter (saved in localStorage)",
					"  __grbLog.list()                    categories + their levels",
					'  __grbLog.level("debug")            global threshold',
					'  __grbLog.enable("combat")          show a category (default: debug)',
					'  __grbLog.set("script", "warning")  per-category level / "off" / "inherit"',
					'  __grbLog.disable("loop")           mute a category',
					'  __grbLog.only("combat", "spell")   just these',
					"  __grbLog.all() / reset()           inherit everything / factory defaults",
					'  __grbLog.recent({ category: "dialog", limit: 20 })',
					'  __grbLog.debugMode("TRIGGERS", true)  raw GemRB DebugMode bits',
					"  __grbLog.geometry(true)            GUI debug geometry (also ?debugGeometry=1)",
				].join("\n"),
			);
		},
	};
	return control;
}

export function mountDebugGeometry(checkbox, control) {
	if (!checkbox) return;
	const sync = () => {
		checkbox.checked = control.geometry();
	};
	control.onChange(sync);
	checkbox.addEventListener("change", () => control.geometry(checkbox.checked));
	sync();
}

/** Geometry spans can cover translucent controls, so erase the old pixels
 * before invalidating the windows and letting their normal draw path repaint. */
export function redrawDebugGeometry(manager) {
	if (!manager) return;
	for (const win of manager.windows) {
		win.backBuffer?.clear();
		win.scaleBuffer?.clear();
	}
	manager.markAllDirty();
}

/** Render the filter as a small form (one <select> per category) inside `root`. */
export function mountLogPanel(root, control, logger) {
	if (!root) return;
	const doc = root.ownerDocument;
	const render = () => {
		const cfg = logger.getConfig();
		const rows = [];
		const mk = (label, value, choices, onChange, title) => {
			const wrap = doc.createElement("label");
			wrap.className = "log-row";
			if (title) wrap.title = title;
			const sel = doc.createElement("select");
			for (const c of choices) {
				const o = doc.createElement("option");
				o.value = c;
				o.textContent = c;
				sel.append(o);
			}
			sel.value = value;
			sel.addEventListener("change", () => onChange(sel.value));
			wrap.append(doc.createTextNode(label), sel);
			return wrap;
		};
		rows.push(
			mk("all", cfg.level, LEVEL_CHOICES.slice(2), (v) => control.level(v), "global level"),
		);
		for (const cat of LOG_CATEGORIES)
			rows.push(
				mk(
					cat,
					cfg.categories[cat] ?? "inherit",
					LEVEL_CHOICES,
					(v) => control.set(cat, v),
					LogCategory[cat],
				),
			);
		const reset = doc.createElement("button");
		reset.type = "button";
		reset.className = "button";
		reset.textContent = "Back to the usual filter";
		reset.addEventListener("click", () => control.reset());
		root.replaceChildren(...rows, reset);
	};
	control.onChange(render);
	render();
}
