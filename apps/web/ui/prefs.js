// UI preferences (P8, docs/web/ui-overhaul.md §20): load/apply/persist.
// Applied as root custom properties + a body data-attribute so every token
// consumer reacts without re-rendering the tree.
// SPDX-License-Identifier: GPL-2.0-or-later

import { prefs } from "./store.js";

const KEY = "grb-prefs";

export function applyPrefs(p) {
	const root = document.documentElement;
	root.style.fontSize = `${(14 * p.scale) / 100}px`;
	root.style.setProperty("--blur", p.blur ? "saturate(1.2) blur(12px)" : "none");
	document.body.dataset.density = p.density;
}

export function loadPrefs() {
	let p = { ...prefs.get() };
	try {
		const raw = localStorage.getItem(KEY);
		if (raw) p = { ...p, ...JSON.parse(raw), open: false };
	} catch {
		/* corrupted → defaults */
	}
	prefs.set(p);
	applyPrefs(p);
}

export function setPref(patch) {
	const p = { ...prefs.get(), ...patch };
	prefs.set(p);
	applyPrefs(p);
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...p, open: false }));
	} catch {
		/* private mode */
	}
}
