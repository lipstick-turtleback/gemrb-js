// Debug Panel controller (docs/web/ui-overhaul.md §6): the retired top row
// lives on as a movable, resizable, open/close <details id="devtools">
// rectangle. Open by default in dev/debug builds; the collapsed summary pill
// stays visible in release and F9 toggles it everywhere (web-native
// deviation, documented). Controls themselves stay static HTML in
// index.html so every existing main.js binding and e2e id keeps working.
// SPDX-License-Identifier: GPL-2.0-or-later

import { bindPanelGeometry, loadGeom, persist } from "./geometry.js";
import { isFieldKeyTarget } from "./shell.js";
import { nextZ } from "./windows.jsx";

/** Dev/debug build law: __GRB_DEV__ (dev server define) or URL opt-ins. */
export function debugDefaultOpen() {
	const p = new URLSearchParams(location.search);
	return (
		(typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) ||
		/debug|verbose/i.test(p.get("grbLog") ?? "") ||
		p.get("grbDebug") === "1"
	);
}

export function initDebugPanel() {
	const panel = document.getElementById("devtools");
	if (!panel) return;
	// x=56 keeps the left nav rail (8…44px) clear of the open rectangle.
	const saved = loadGeom("devtools", { x: 56, y: 52, w: 384, h: 460 });
	panel.open = typeof saved.open === "boolean" ? saved.open : debugDefaultOpen();
	// Dev-only groups (spec §6.1) exist only in dev/debug builds.
	if (!debugDefaultOpen()) {
		for (const dev of panel.querySelectorAll(".grb-dbg-dev")) dev.remove();
	}
	const geo = bindPanelGeometry(panel, "devtools", saved, (g) =>
		persist("devtools", { ...g, open: panel.open }),
	);
	// Join the window focus-raise order on any press (spec §5/§6).
	panel.addEventListener("pointerdown", () => {
		panel.style.zIndex = String(nextZ());
	});
	const summary = panel.querySelector("summary");
	summary.addEventListener("pointerdown", (e) => geo.begin(e, "move", []));
	// A real drag must not also toggle the native details open/close.
	summary.addEventListener("click", (e) => {
		if (panel.dataset.dragged === "1") {
			e.preventDefault();
			panel.dataset.dragged = "";
		}
	});
	panel.querySelector(".grb-dbg-close")?.addEventListener("click", (e) => {
		e.preventDefault();
		e.stopPropagation();
		panel.open = false;
	});
	panel.addEventListener("toggle", () => persist("devtools", { ...geo.get(), open: panel.open }));
	for (const h of panel.querySelectorAll(".grb-rz")) {
		h.addEventListener("pointerdown", (e) => geo.begin(e, "size", h.dataset.edge.split("")));
	}
	// F9: web-native toggle, every build (spec §6/§19 deviation register).
	window.addEventListener("keydown", (e) => {
		if (e.key === "F9" && !isFieldKeyTarget(e.target)) {
			e.preventDefault();
			panel.open = !panel.open;
		}
	});
}
