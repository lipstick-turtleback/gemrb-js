// The drawer of the debug tools: its button, its key and its tabs. Every control inside has its own module.
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@gemrb-js/engine";
import { backToGame } from "../chrome/controls.js";

const byId = (id) => document.getElementById(id);

/**
 * The button, the ` key and the drawer are there only while "Debug tools" is on in Settings; all of it is kept in this
 * browser. The drawer stands beside the picture, which makes room for it. A tab's pane hears "shown" when it opens.
 */
export function mountDebugDrawer() {
	const drawer = byId("debug-drawer");
	const toggle = byId("debug-toggle");
	const tools = byId("debug-tools");
	if (!drawer || !toggle || !tools) {
		mainLogger.warning("Host", "debug markup missing (#debug-drawer, #debug-toggle, #debug-tools)");
		return;
	}
	const KEY = "grb.ui.debugDrawer";
	const tabs = [...drawer.querySelectorAll("[data-dtab]")];
	let st = { tools: false, open: false, tab: "world" };
	try {
		st = { ...st, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
	} catch (err) {
		// rule 12: a corrupt/unavailable drawer state resets to the defaults.
		mainLogger.event(
			LOG_LEVEL.DEBUG,
			"Host",
			{ error: String(err?.message ?? err) },
			"debug drawer state unreadable; using defaults",
		);
	}
	const apply = () => {
		if (!st.tools) st.open = false;
		tools.checked = st.tools;
		toggle.hidden = !st.tools;
		drawer.hidden = !st.open;
		toggle.setAttribute("aria-expanded", String(st.open));
		for (const b of tabs) {
			const on = b.dataset.dtab === st.tab;
			b.classList.toggle("on", on);
			b.setAttribute("aria-selected", String(on));
			b.tabIndex = on ? 0 : -1;
		}
		for (const pane of drawer.querySelectorAll("[data-dpane]")) {
			pane.hidden = pane.dataset.dpane !== st.tab;
			if (st.open && !pane.hidden) pane.dispatchEvent(new Event("shown"));
		}
		try {
			localStorage.setItem(KEY, JSON.stringify(st));
		} catch (err) {
			// rule 12: the drawer still works, the preference just does not survive a reload.
			mainLogger.event(
				LOG_LEVEL.DEBUG,
				"Host",
				{ error: String(err?.message ?? err) },
				"debug drawer state not persisted",
			);
		}
	};
	const set = (patch) => {
		st = { ...st, ...patch };
		apply();
	};
	tools.addEventListener("change", () => set({ tools: tools.checked }));
	toggle.addEventListener("click", () => {
		set({ open: !st.open });
		backToGame(toggle);
	});
	byId("debug-close")?.addEventListener("click", () => {
		set({ open: false });
		backToGame(toggle);
	});
	// A switch ticked with the mouse gives the keys back too; ticked with the keyboard it keeps them.
	drawer.addEventListener("click", (e) => {
		if (e.detail > 0 && e.target.type === "checkbox") backToGame(e.target);
	});
	for (const [i, b] of tabs.entries()) {
		b.addEventListener("click", () => set({ tab: b.dataset.dtab }));
		b.addEventListener("keydown", (e) => {
			const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
			if (!step) return;
			e.stopPropagation(); // the arrows scroll the game map
			const next = tabs[(i + step + tabs.length) % tabs.length];
			set({ tab: next.dataset.dtab });
			next.focus();
		});
	}
	window.addEventListener("keydown", (e) => {
		if (!st.tools || e.code !== "Backquote" || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
		e.preventDefault();
		set({ open: !st.open });
	});
	// keep game hotkeys from firing while typing in the drawer's fields
	drawer.addEventListener("keydown", (e) => {
		if (e.target.closest("input, select, textarea")) e.stopPropagation();
	});
	// a full screen shows the picture alone, so the drawer goes into it and lies over it there
	document.addEventListener("fullscreenchange", () =>
		(document.fullscreenElement ?? document.body).append(drawer),
	);
	apply();
}
